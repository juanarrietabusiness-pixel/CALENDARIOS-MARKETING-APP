// ============================================================
// La revisión antes de publicar una campaña: LO QUE AVERIGUA EL SERVIDOR
//
// `src/lib/revisionPrevia.js` decide las luces (pura); aquí se juntan los HECHOS que necesita:
//
//   · de D1 (siempre):  la página y el Instagram asignados al cliente, el estado guardado de la cuenta
//                       publicitaria y los precios de sus productos (Marca → Productos).
//   · de Meta (sólo LEER, y sólo cuando lo pide la pantalla): el estado y la forma de pago de la cuenta, si la
//                       página tiene un WhatsApp conectado y cuándo registró algo el píxel. Tres lecturas como
//                       mucho. Si una falla, ese hecho queda en `null` y la revisión dice «revísalo tú».
//   · de la web del cliente: que el enlace del anuncio abra (una petición por enlace, cuatro como mucho).
//
// NADA de esto escribe en Meta. SIN PROBAR contra Meta real: los campos de la página (`has_whatsapp_number`,
// `whatsapp_number`) y de la cuenta (`funding_source`) se leen como dice su documentación.
//
// Al CREAR (worker/lib/anuncios.js) se usa `hechosGuardados`: sólo D1, sin pedir nada a nadie. Lo rojo que salga de
// ahí no se crea, venga de la pantalla o de Claude.
// ============================================================

import { graph } from "./meta.js";
import { pixelesConSalud } from "./anuncios.js";
import { leerMercado } from "./mercado.js";
import { revisionPrevia, enlacesDelBorrador } from "../../src/lib/revisionPrevia.js";
import { normalizarBorrador, destinoDe, OBJETIVOS } from "../../src/lib/anuncios.js";
import { fechaEnZona } from "../../src/lib/agenda.js";

const ESPERA_ENLACE_MS = 6000;
const MAX_ENLACES = 4;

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
      estadoCuenta: cuenta?.estado ?? null, pago: null, whatsapp: null, pixeles: null, enlaces: {},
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

/** ¿Abre el enlace? → { ok, estado } o null si no se pudo saber (tardó, no es público, la web no deja). */
export async function probarEnlace(enlace) {
  if (!enlacePublico(enlace)) return null;
  try {
    const res = await fetch(enlace, {
      method: "GET", redirect: "follow", signal: AbortSignal.timeout(ESPERA_ENLACE_MS),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; revision-de-enlaces)", Accept: "text/html,*/*" },
    });
    await res.body?.cancel?.().catch(() => {});
    // 401/403/429 son la web defendiéndose de un robot, no una página rota: no se sabe.
    if ([401, 403, 405, 406, 429].includes(res.status)) return null;
    return { ok: res.status >= 200 && res.status < 400, estado: res.status };
  } catch { return null; }
}

/**
 * La revisión que pide la pantalla: los hechos guardados más lo que se lee de Meta y de la web, y las luces.
 * `token` puede faltar (sin conexión con Meta): lo de Meta queda «revísalo tú».
 */
export async function revisarBorrador(env, acceso, { cliente, cuenta, borrador, token = null }) {
  const b = normalizarBorrador(borrador ?? {});
  const { hechos, paginaId } = await hechosGuardados(acceso, { cliente, cuenta });
  const whatsapp = destinoDe(b) === "whatsapp";
  const conPixel = !whatsapp && Boolean(OBJETIVOS[b.objetivo]?.pixel) && String(b.pixelId ?? "").trim();
  const nada = Promise.resolve(null);
  const enlaces = enlacesDelBorrador(b).slice(0, MAX_ENLACES);
  const [deCuenta, dePagina, pixeles, ...abiertos] = await Promise.all([
    token && cuenta?.externo_id ? graph(env, token, `/${cuenta.externo_id}`, { params: { fields: "account_status,funding_source" } }).catch(() => null) : nada,
    token && whatsapp && paginaId ? graph(env, token, `/${paginaId}`, { params: { fields: "has_whatsapp_number,whatsapp_number" } }).catch(() => null) : nada,
    token && conPixel ? pixelesConSalud(env, token, cuenta).catch(() => null) : nada,
    ...enlaces.map((e) => probarEnlace(e)),
  ]);
  if (deCuenta) {
    if (deCuenta.account_status != null) hechos.estadoCuenta = Number(deCuenta.account_status);
    hechos.pago = Boolean(deCuenta.funding_source);
  }
  if (dePagina && ("has_whatsapp_number" in dePagina || "whatsapp_number" in dePagina)) {
    hechos.whatsapp = Boolean(dePagina.has_whatsapp_number || dePagina.whatsapp_number);
  }
  hechos.pixeles = pixeles;
  enlaces.forEach((e, i) => { if (abiertos[i]) hechos.enlaces[e] = abiertos[i]; });
  const hoy = fechaEnZona(new Date(), cuenta?.zona_horaria || "America/Panama");
  const revision = revisionPrevia({ borrador, moneda: cuenta?.moneda || "USD", minimoDiario: cuenta?.minimo_diario ?? null, hoy, hechos, ahora: new Date() });
  // Los hechos vuelven también: con ellos la pantalla repinta las luces mientras se corrige, sin volver a preguntar.
  // Del catálogo, sólo los precios (lo demás no hace falta ahí).
  return { ...revision, hechos: { ...hechos, catalogo: hechos.catalogo.map((p) => ({ precio: p.precio, precioPrivado: p.precioPrivado, oferta: p.oferta })) } };
}
