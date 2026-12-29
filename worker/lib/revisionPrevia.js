// ============================================================
// La revisión antes de publicar una campaña: LO QUE AVERIGUA EL SERVIDOR
//
// `src/lib/revisionPrevia.js` decide las luces (pura); aquí se juntan los HECHOS que necesita:
//
//   · de D1 (siempre):  la página y el Instagram asignados al cliente, el estado guardado de la cuenta
//                       publicitaria y los precios de sus productos (Marca → Productos).
//   · de Meta (sólo LEER, y sólo cuando lo pide la pantalla): el estado y la forma de pago de la cuenta, si la
//                       página tiene un WhatsApp conectado, cuándo registró algo el píxel y, en una campaña de
//                       VENTAS en la web, cuántas compras registró ese píxel en 28 días (`comprasDelPixel`). Tres
//                       lecturas como mucho (WhatsApp y píxel no van juntos). Si una falla, ese hecho queda en
//                       `null` y la revisión dice «revísalo tú» o, con las compras, no dice nada.
//   · de la web del cliente: que el enlace del anuncio abra (una petición por enlace, cuatro como mucho) y CUÁNTO TARDA
//                       en contestar (`ms`): el tiempo de respuesta del servidor medido desde aquí —hasta las cabeceras,
//                       con sus redirecciones—, no lo que tarda en verse entera en un teléfono. Sólo se mide en enlaces
//                       https a un nombre público, con 6 segundos de tope y sin leer el cuerpo de la página.
//
// NADA de esto escribe en Meta. SIN PROBAR contra Meta real: los campos de la página (`has_whatsapp_number`,
// `whatsapp_number`) y de la cuenta (`funding_source`) se leen como dice su documentación, y las estadísticas del
// píxel (`/<píxel>/stats`), igual: si su respuesta no tiene la forma esperada, no se afirma ningún número.
//
// Al CREAR (worker/lib/anuncios.js) se usa `hechosGuardados`: sólo D1, sin pedir nada a nadie. Lo rojo que salga de
// ahí no se crea, venga de la pantalla o de Claude.
// ============================================================

import { graph } from "./meta.js";
import { whatsappDeLaPagina } from "./whatsappAnuncios.js";
import { hechoDeCampana } from "./campanaExistente.js";
import { pixelesConSalud } from "./anuncios.js";
import { leerMercado } from "./mercado.js";
import { formulariosDelCliente } from "./publicosAnuncios.js";
import { revisionPrevia, enlacesDelBorrador } from "../../src/lib/revisionPrevia.js";
import { normalizarBorrador, destinoDe, OBJETIVOS } from "../../src/lib/anuncios.js";
import { fechaEnZona } from "../../src/lib/agenda.js";

const ESPERA_ENLACE_MS = 6000;
const MAX_ENLACES = 4;
/** Los días de compras del píxel que se miran antes de publicar una campaña de ventas. */
export const DIAS_COMPRAS_PIXEL = 28;
const EVENTO_COMPRA = "Purchase";

/** Lo que se sabe sin salir de la base: página, Instagram, estado guardado de la cuenta y precios de los productos. */
export async function hechosGuardados(acceso, { cliente, cuenta }) {
  const [paginas, instagrams, mercado] = await Promise.all([
    acceso.leer("cuentas_sociales", { client_id: cliente.id, red: "facebook" }),
    acceso.leer("cuentas_sociales", { client_id: cliente.id, red: "instagram" }),
    leerMercado(acceso, cliente.id).catch(() => ({ catalogo: [] })),
  ]);
  const pagina = paginas.find((p) => p.externo_id) ?? null;
  // Un Instagram por PostPeer (sin token de Meta) no es una identidad de anuncios.
  const instagram = instagrams.find((c) => c.externo_id && !String(c.datos ?? "").includes('"via":"postpeer"')) ?? null;
  return {
    paginaId: pagina?.externo_id ?? null,
    hechos: {
      estadoCuenta: cuenta?.estado ?? null, pago: null, whatsapp: null, pixeles: null, formularios: null, enlaces: {},
      pagina: Boolean(pagina), instagram: Boolean(instagram), catalogo: mercado.catalogo ?? [],
    },
  };
}

/** ¿Es un enlace que se puede abrir desde aquí? Sólo http(s) a un nombre público (ni IP ni nombres internos). */
function enlacePublico(enlace) {
  try {
    const u = new URL(enlace);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password || u.port) return false;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /\.(local|internal|lan|test|localhost)$/.test(h)) return false;
    return true;
  } catch { return false; }
}

/**
 * ¿Abre el enlace, y cuánto tarda en contestar? → { ok, estado, ms? } o null si no se pudo saber (no es público, la web
 * no deja). `ms`: lo que tardó el servidor en contestar (hasta las cabeceras; el cuerpo no se lee), sólo en enlaces
 * https. Si no contestó en 6 segundos → { ok: null, estado: 0, agotado: true, ms }: no se sabe si abre, pero sí que
 * desde aquí tarda demasiado. En el Worker el reloj sólo avanza con la red, que es justo lo que se mide.
 */
export async function probarEnlace(enlace) {
  if (!enlacePublico(enlace)) return null;
  const https = /^https:\/\//i.test(enlace);
  const inicio = Date.now();
  try {
    const res = await fetch(enlace, {
      method: "GET", redirect: "follow", signal: AbortSignal.timeout(ESPERA_ENLACE_MS),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; revision-de-enlaces)", Accept: "text/html,*/*" },
    });
    const ms = Date.now() - inicio;
    await res.body?.cancel?.().catch(() => {});
    // 401/403/429 son la web defendiéndose de un robot, no una página rota: no se sabe.
    if ([401, 403, 405, 406, 429].includes(res.status)) return null;
    return { ok: res.status >= 200 && res.status < 400, estado: res.status, ...(https ? { ms } : {}) };
  } catch (e) {
    return https && e?.name === "TimeoutError" ? { ok: null, estado: 0, agotado: true, ms: ESPERA_ENLACE_MS } : null;
  }
}

/**
 * Las compras que registró UN píxel en los últimos 28 días, en UNA llamada (`/<píxel>/stats`, agregado por evento:
 * Meta lo devuelve en tramos, cada uno con sus eventos y cuántos hubo). → un número, o null si no se puede afirmar:
 * Meta no contestó, la respuesta vino partida en páginas (sería un número a medias) o no trae ni un evento reconocible
 * (un píxel que no registra nada ya tiene su luz; una forma de respuesta distinta de la esperada no se lee como «cero»).
 * Cuenta lo que el PÍXEL recibió, venga o no de un anuncio: es de lo que Meta aprende.
 * SIN PROBAR contra Meta real: el borde y sus parámetros se usan como dice su documentación.
 */
export async function comprasDelPixel(env, token, pixelId, ahora = new Date()) {
  const id = String(pixelId ?? "").trim();
  if (!/^\d{1,30}$/.test(id)) return null;
  const hasta = Math.floor(ahora.getTime() / 1000);
  let r;
  try {
    r = await graph(env, token, `/${id}/stats`, { params: { aggregation: "event", start_time: hasta - DIAS_COMPRAS_PIXEL * 86400, end_time: hasta, limit: 1000 } });
  } catch { return null; }
  if (!Array.isArray(r?.data) || r?.paging?.next) return null;
  let vistos = 0;
  let compras = 0;
  const contar = (e) => {
    const n = Number(e?.count);
    if (typeof e?.value !== "string" || !Number.isFinite(n)) return;
    vistos += 1;
    if (e.value === EVENTO_COMPRA) compras += n;
  };
  // Cada tramo trae su lista (`data`); por si Meta los diera ya sumados, también se acepta la lista plana.
  for (const tramo of r.data) (Array.isArray(tramo?.data) ? tramo.data : [tramo]).forEach(contar);
  return vistos > 0 ? Math.round(compras) : null;
}

/**
 * La revisión que pide la pantalla: los hechos guardados más lo que se lee de Meta y de la web, y las luces.
 * `token` puede faltar (sin conexión con Meta): lo de Meta queda «revísalo tú».
 */
export async function revisarBorrador(env, acceso, { cliente, cuenta, borrador, token = null }) {
  const b = normalizarBorrador(borrador ?? {});
  const { hechos, paginaId } = await hechosGuardados(acceso, { cliente, cuenta });
  const whatsapp = destinoDe(b) === "whatsapp";
  const conPixel = destinoDe(b) === "web" && Boolean(OBJETIVOS[b.objetivo]?.pixel) && String(b.pixelId ?? "").trim();
  const nada = Promise.resolve(null);
  const enlaces = enlacesDelBorrador(b).slice(0, MAX_ENLACES);
  // En una campaña de VENTAS en la web, además de que el píxel esté vivo, cuántas compras registró (una lectura más).
  const conCompras = conPixel && b.objetivo === "OUTCOME_SALES";
  const [deCuenta, dePagina, pixeles, compras28, formularios, enCampana, ...abiertos] = await Promise.all([
    token && cuenta?.externo_id ? graph(env, token, `/${cuenta.externo_id}`, { params: { fields: "account_status,funding_source" } }).catch(() => null) : nada,
    whatsapp ? whatsappDeLaPagina(env, token, paginaId) : nada,
    token && conPixel ? pixelesConSalud(env, token, cuenta).catch(() => null) : nada,
    token && conCompras ? comprasDelPixel(env, token, conPixel) : nada,
    token && destinoDe(b) === "formulario" ? formulariosDelCliente(env, acceso, { cliente }).catch(() => null) : nada,
    hechoDeCampana(env, token, cuenta, b),
    ...enlaces.map((e) => probarEnlace(e)),
  ]);
  if (deCuenta) {
    if (deCuenta.account_status != null) hechos.estadoCuenta = Number(deCuenta.account_status);
    hechos.pago = Boolean(deCuenta.funding_source);
  }
  if (dePagina) { hechos.whatsapp = dePagina.conectado; hechos.whatsappNumero = dePagina.numero; }
  // Las compras, sólo en el píxel del borrador y sólo si hay número: sin el dato no se afirma nada.
  hechos.pixeles = Array.isArray(pixeles) && compras28 !== null
    ? pixeles.map((p) => (String(p.id) === String(conPixel) ? { ...p, compras28 } : p))
    : pixeles;
  hechos.formularios = formularios;
  hechos.enCampana = enCampana;
  enlaces.forEach((e, i) => { if (abiertos[i]) hechos.enlaces[e] = abiertos[i]; });
  const hoy = fechaEnZona(new Date(), cuenta?.zona_horaria || "America/Panama");
  const revision = revisionPrevia({ borrador, moneda: cuenta?.moneda || "USD", minimoDiario: cuenta?.minimo_diario ?? null, hoy, hechos, ahora: new Date() });
  // Los hechos vuelven también: con ellos la pantalla repinta las luces mientras se corrige, sin volver a preguntar.
  // Del catálogo, sólo los precios (lo demás no hace falta ahí).
  return { ...revision, hechos: { ...hechos, catalogo: hechos.catalogo.map((p) => ({ precio: p.precio, precioPrivado: p.precioPrivado, oferta: p.oferta })) } };
}
