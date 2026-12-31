// ============================================================
// Anuncios de Meta: lo que habla con la Marketing API
//
// QUIÉN ENTRA
//
// El token de la PERSONA que conectó Meta (`integracion_meta`), el mismo
// que lista las páginas. Las cuentas publicitarias salen de
// /me/adaccounts y se asignan a un cliente en /campanas. Hace falta que el
// token lleve `ads_read` y `ads_management`, que tienen App Review y por
// eso NO van en PERMISOS_META: se piden aparte con «Conceder permisos de
// anuncios» (`?para=anuncios`, PERMISOS_EXTRA_META en meta.js), que abre el mismo OAuth.
//
// EL DINERO
//
// Todo se crea en pausa (los cuerpos salen de src/lib/anuncios.js, que
// fija `PAUSED` y no admite otro valor). Activar es de administrador y con
// `confirmado: true`, en la ruta; aquí sólo se hace la llamada. Si la
// creación falla a medias, se borra la campaña creada (en pausa no gasta,
// pero una campaña huérfana en la cuenta del cliente confunde).
//
// EL PLAN GRATUITO
//
// Crear es una campaña, un conjunto por público (hasta 3), un creativo por
// anuncio (hasta 6, que se REUSAN en cada conjunto) y un anuncio por cada
// conjunto × creativo (hasta 18): 28 llamadas en el peor caso, más una por
// video para su miniatura. Los medios se suben antes, al escogerlos. La lista
// de campañas es una llamada (las estadísticas van expandidas dentro); el
// detalle, cuatro. Todo dentro de las 50 por invocación.
//
// LO QUE NO SE HA PROBADO CONTRA META: nada de esto ha hablado con la
// Marketing API de verdad —no hay cuenta publicitaria de pruebas—. Los
// tests usan un `fetch` de mentira que contesta como la documentación.
// ============================================================

import { cuentaDelCliente } from "./cuentasAnuncios.js";
import { graph, urlGraph, urlGraphVideo, ErrorMeta, mensajeMeta, descifrarMeta, urlMedioPublico } from "./meta.js";
import {
  permisosAnunciosQueFaltan, CAMPOS_INSIGHTS, modificadorInsights, validarBorrador,
  cuerpoCampana, cuerpoConjunto, cuerpoCreativo, cuerpoAnuncio, normalizarBorrador, presupuestoDelBorrador,
  MAX_CONJUNTOS, MAX_ANUNCIOS, RETOQUE_TEXTOS_IA, conCiudadSola, anunciosDelConjunto, variantesDe, destinoDe, deMenores, aMenores, formatoMoneda, resumenPresupuesto,
} from "../../src/lib/anuncios.js";
import { publicoDeMeta } from "../../src/lib/publicosMeta.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { claveDelCliente } from "./estudio/archivos.js";
import { mediosDe } from "../../src/lib/publicacion.js";
import { ahora, uuid } from "./ids.js";
import { NULO } from "./acceso.js";
import { sinTildes } from "../../src/lib/politicasAnuncio.js";
import { conexionEfectiva, DELEGADA } from "./plataforma.js";
import { hechosGuardados } from "./revisionPrevia.js";
import { explicarErrorDeAnuncios, dondeFallo } from "../../src/lib/erroresMeta.js";
import { comprobarLoCreado, CAMPOS_COMPROBAR } from "../../src/lib/despuesDeCrear.js";
import { conCampanaExistente, leerConjuntosNuevos } from "./campanaExistente.js";
import { crearConjunto, nivelConjunto, apuntarRechazo } from "./conjuntoEnMeta.js";
import { guardarWhatsapp } from "./whatsappAnuncios.js";
import { campanaDelBorrador, reparteDe } from "../../src/lib/enCampana.js";
import { revisionPrevia, rojosDeRevision } from "../../src/lib/revisionPrevia.js";

export class ErrorAnuncios extends Error {
  constructor(mensaje, estado = 400, datos = null) {
    super(mensaje);
    this.name = "ErrorAnuncios";
    this.estado = estado;
    this.datos = datos;
  }
}

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
const ID_META = /^\d{1,30}$/;
const MAX_IMAGEN = 30 * 1024 * 1024;

/** Lo que se le enseña a la agencia cuando Meta dice que no. */
export function mensajeAnuncios(e) {
  if (e instanceof ErrorAnuncios) return e.message;
  if (e instanceof ErrorMeta && (e.codigo === 10 || e.codigo === 200 || e.codigo === 294 || (e.codigo >= 200 && e.codigo < 300))) {
    return `Meta no dio permiso para los anuncios: ${e.detalle || e.message}. El administrador lo arregla en Anuncios → Cuentas y campañas, con «Conceder permisos de anuncios», y necesita un rol en la cuenta publicitaria.`;
  }
  // Al crear una campaña: en qué nivel dijo Meta que no (y que no quedó nada a medias).
  const donde = e instanceof ErrorMeta ? dondeFallo(e.pasoAlCrear) : "";
  // Los que más salen al publicar, con qué hacer (src/lib/erroresMeta.js); la frase de Meta va al final.
  if (e instanceof ErrorMeta && e.codigo !== 190) {
    const explicado = explicarErrorDeAnuncios({ codigo: e.codigo, subcodigo: e.subcodigo, mensaje: e.message, titulo: e.titulo, detalle: e.detalle });
    if (explicado) return `${donde}${explicado}`;
  }
  if (e instanceof ErrorMeta && e.titulo) return `${donde}${e.titulo}: ${e.detalle || e.message}`;
  return `${donde}${mensajeMeta(e)}`;
}

// ------------------------------------------------------------
// El token y las cuentas
// ------------------------------------------------------------

/** La conexión con Meta del espacio: el token y lo concedido. */
export async function conexionMeta(env, acceso) {
  const propia = await acceso.leerUno("integracion_meta", { id: acceso.ownerId });
  if (!propia) throw new ErrorAnuncios("Meta no está conectado. El administrador lo conecta en Ajustes → Integraciones.", 409);
  // Una empresa con las redes por el PORTAFOLIO de la agencia (0091) usa el token de la agencia, pedido en el momento,
  // y sólo con SUS cuentas publicitarias: todo lo de aquí abajo lee la cuenta asignada al cliente y comprueba que cada
  // campaña, conjunto o anuncio sea de ella (`campanaDeLaCuenta`, `objetoDeLaCuenta`). Lo que lista /me se niega.
  const fila = await conexionEfectiva(env.DB, propia);
  if (!fila) throw new ErrorAnuncios("La conexión de Meta de la agencia no está activa: pídele que la vuelva a conectar.", 409);
  const permisos = fila.permisos ? leerJSON(fila.permisos, null) : null;
  return {
    fila, permisos, faltan: permisosAnunciosQueFaltan(permisos), delegada: Boolean(propia.delegada_de),
    token: () => descifrarMeta(env, fila.token_cifrado),
  };
}

export const cuentaPublica = (c) => c && ({
  id: c.id, externoId: c.externo_id, nombre: c.nombre, moneda: c.moneda, zona: c.zona_horaria,
  estado: c.estado, negocio: c.negocio, minimoDiario: c.minimo_diario, clientId: c.client_id, actualizada: c.updated_at,
  clave: c.clave ?? "", creada: c.created_at,
});

const CAMPOS_CUENTA = "id,account_id,name,currency,account_status,timezone_name,min_daily_budget,business{name}";

/**
 * Relee las cuentas publicitarias de Meta y las guarda, conservando a qué
 * cliente iba cada una. Las que ya no llegan se borran: el token ya no
 * las ve, y una asignada a un cliente le enseñaría campañas que no puede
 * leer.
 */
export async function sincronizarCuentasAnuncios(env, acceso, token) {
  // Segunda puerta (la primera, en la ruta): en un espacio con las cuentas del portafolio, /me/adaccounts traería las de
  // TODA la agencia y borraría las asignadas.
  if ((await acceso.leerUno("integracion_meta", { id: acceso.ownerId }))?.delegada_de) throw new ErrorAnuncios(DELEGADA, 409);
  const lista = [];
  let datos = await graph(env, token, "/me/adaccounts", { params: { fields: CAMPOS_CUENTA, limit: 100 } });
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    lista.push(...(datos?.data ?? []));
    const siguiente = datos?.paging?.next;
    if (!siguiente || !String(siguiente).startsWith(urlGraph(env).replace(/\/v[\d.]+$/, ""))) break;
    const res = await fetch(siguiente);
    datos = await res.json().catch(() => ({}));
    if (datos?.error) throw new ErrorMeta(datos.error, res.status);
  }
  const previas = await acceso.leer("cuentas_anuncios", {});
  const porId = new Map(previas.map((p) => [p.id, p]));
  const filas = lista.filter((c) => c?.id).map((c) => {
    const externo = String(c.id).startsWith("act_") ? String(c.id) : `act_${c.account_id ?? c.id}`;
    const id = `${acceso.ownerId}:${externo}`;
    const previa = porId.get(id);
    return {
      id, externo_id: externo, nombre: c.name ?? "", moneda: c.currency ?? "USD", zona_horaria: c.timezone_name ?? "",
      estado: Number(c.account_status ?? 1), negocio: c.business?.name ?? "",
      minimo_diario: c.min_daily_budget != null ? Number(c.min_daily_budget) : null,
      client_id: previa?.client_id ?? null, created_at: previa?.created_at ?? ahora(), updated_at: ahora(),
    };
  });
  await acceso.guardarVarios("cuentas_anuncios", filas);
  const vivas = new Set(filas.map((f) => f.id));
  const fuera = previas.filter((p) => !vivas.has(p.id)).map((p) => p.id);
  if (fuera.length) await acceso.borrarVarios("cuentas_anuncios", fuera);
  return filas.length;
}

const MAX_BORRADOR = 100_000;
/** Un borrador de campaña listo para su fila (la ruta y las herramientas de Claude guardan con lo mismo). */
export function datosDeBorrador(b) {
  const borrador = b?.borrador && typeof b.borrador === "object" && !Array.isArray(b.borrador) ? b.borrador : null;
  if (!borrador) throw new ErrorAnuncios("Falta el borrador.", 400);
  const texto = JSON.stringify(borrador);
  if (texto.length > MAX_BORRADOR) throw new ErrorAnuncios("El borrador es demasiado grande para guardarlo.", 400);
  const nombre = String(b.nombre ?? borrador.nombre ?? "").trim().slice(0, 200) || "Campaña sin nombre";
  const origen = String(b.origen ?? "").trim().slice(0, 60);
  return { nombre, texto, origen };
}

/** El cliente (del espacio, y de los de este colaborador) y su cuenta publicitaria. */
export async function clienteYCuenta(acceso, clientId, { exigirCuenta = true } = {}) {
  const cliente = await acceso.leerUno("clients", { id: clientId });
  if (!cliente) throw new ErrorAnuncios("Cliente no encontrado", 404);
  // Con varias cuentas (0111): la escogida (`conCuenta`) o, si nadie escogió, la primera.
  const cuenta = await cuentaDelCliente(acceso, clientId);
  if (!cuenta && exigirCuenta) throw new ErrorAnuncios("Este cliente no tiene cuenta publicitaria asignada. Se asigna en Anuncios → Cuentas y campañas.", 409);
  return { cliente, cuenta };
}

// ------------------------------------------------------------
// Leer: campañas, conjuntos, anuncios y estadísticas
// ------------------------------------------------------------

const CAMPOS_CAMPANA = "id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time,created_time";
const CAMPOS_CONJUNTO = "id,name,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal";
const CAMPOS_ANUNCIO = "id,name,status,effective_status,adset_id,creative{id,title,body,thumbnail_url,call_to_action_type}";

const conInsights = (campos, rango) => `${campos},insights${modificadorInsights(rango)}{${CAMPOS_INSIGHTS}}`;
const primeraFila = (x) => x?.insights?.data?.[0] ?? null;

/** Meta contesta #100 tanto a un id que no existe o no se ve como a un campo que ese objeto no tiene: esto es lo segundo. */
export const esCampoQueNoExiste = (e) => e instanceof ErrorMeta && e.codigo === 100 && /nonexist\w* field/i.test(e.message);
/** El `catch` de leer un id: si Meta no lo da, null (no es de aquí). Un campo mal pedido es un fallo nuestro y se lanza. */
export const noEsDeAqui = (e) => { if (e instanceof ErrorMeta && e.codigo === 100 && !esCampoQueNoExiste(e)) return null; throw e; };

const MAX_PAGINAS = 4;
/** Una lista de Meta con sus páginas siguientes (hasta MAX_PAGINAS): sin esto, lo que pasaba de la primera no existía. */
async function leerPaginas(env, token, ruta, params) {
  const filas = [];
  let after = "";
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const r = await graph(env, token, ruta, { params: { ...params, ...(after ? { after } : {}) } });
    filas.push(...(r?.data ?? []));
    after = r?.paging?.next ? r.paging.cursors?.after ?? "" : "";
    if (!after) break;
  }
  return filas;
}

/** Las campañas de la cuenta, con sus cifras del rango en la MISMA llamada. */
export async function listarCampanas(env, token, cuenta, rango) {
  const filas = await leerPaginas(env, token, `/${cuenta.externo_id}/campaigns`, { fields: conInsights(CAMPOS_CAMPANA, rango), limit: 100 });
  return filas.map((c) => ({ ...c, insights: primeraFila(c) }));
}

/** Una campaña leída de Meta, sólo si es de ESTA cuenta (si no, null). */
export async function campanaDeLaCuenta(env, token, cuenta, campanaId) {
  if (!ID_META.test(String(campanaId ?? ""))) return null;
  const c = await graph(env, token, `/${campanaId}`, {
    params: { fields: `${CAMPOS_CAMPANA},account_id,adsets{id,status,daily_budget,lifetime_budget,start_time,end_time}` },
  }).catch(noEsDeAqui);
  if (!c || `act_${c.account_id}` !== cuenta.externo_id) return null;
  return c;
}

/** Conjuntos, anuncios y la serie diaria de una campaña. */
export async function detalleCampana(env, token, campanaId, rango) {
  const [conjuntos, anuncios, dias] = await Promise.all([
    leerPaginas(env, token, `/${campanaId}/adsets`, { fields: conInsights(CAMPOS_CONJUNTO, rango), limit: 50 }),
    leerPaginas(env, token, `/${campanaId}/ads`, { fields: conInsights(CAMPOS_ANUNCIO, rango), limit: 50 }),
    graph(env, token, `/${campanaId}/insights`, { params: { fields: `${CAMPOS_INSIGHTS},date_start`, time_increment: 1, ...rango, limit: 100 } }),
  ]);
  return {
    conjuntos: conjuntos.map((x) => ({ ...x, insights: primeraFila(x) })),
    anuncios: anuncios.map((x) => ({ ...x, insights: primeraFila(x) })),
    dias: dias?.data ?? [],
  };
}

/**
 * Las cifras de la cuenta: el total del rango y día a día. Son dos
 * llamadas porque el alcance NO se suma: diez días de 1.000 personas no
 * son 10.000 personas. `camposTotal`: el informe de anuncios pide además
 * los del curso (clics únicos) en el total, sin una llamada más.
 */
export async function estadisticasCuenta(env, token, cuenta, rango, { camposTotal = CAMPOS_INSIGHTS } = {}) {
  const [total, dias] = await Promise.all([
    graph(env, token, `/${cuenta.externo_id}/insights`, { params: { fields: camposTotal, ...rango } }),
    graph(env, token, `/${cuenta.externo_id}/insights`, { params: { fields: `${CAMPOS_INSIGHTS},date_start`, time_increment: 1, ...rango, limit: 100 } }),
  ]);
  return { total: total?.data?.[0] ?? null, dias: dias?.data ?? [] };
}

// ------------------------------------------------------------
// El diagnóstico de las campañas activas es ahora la revisión 3Q (worker/lib/revision3q.js), que lee la cuenta por
// nivel y no campaña a campaña. Aquí quedan lo que cambia algo y se confirma: apagar y el presupuesto.
// ------------------------------------------------------------

/**
 * Un conjunto o un anuncio leído de Meta, sólo si es de ESTA cuenta (si no, null): el id lo manda el navegador o Claude.
 * El presupuesto se pide aparte (`conPresupuesto`, sólo conjuntos): un ANUNCIO no tiene esos campos y pedírselos es un
 * #100 de Meta, que se leía como «no es de esta cuenta» y no dejaba pausar ningún anuncio.
 */
export async function objetoDeLaCuenta(env, token, cuenta, id, { conPresupuesto = false } = {}) {
  if (!ID_META.test(String(id ?? ""))) return null;
  const o = await graph(env, token, `/${id}`, { params: { fields: `id,name,account_id,effective_status${conPresupuesto ? ",daily_budget,lifetime_budget" : ""}` } })
    .catch((e) => { if (esCampoQueNoExiste(e)) throw new ErrorAnuncios("Ese id no es de un conjunto: el presupuesto diario se cambia en el conjunto o en la campaña.", 400); return noEsDeAqui(e); });
  if (!o || `act_${o.account_id}` !== cuenta.externo_id) return null;
  return o;
}

/** Pausa un conjunto o un anuncio (no gasta: sólo deja de salir). */
export const pausarObjeto = (env, token, id) => graph(env, token, `/${id}`, { metodo: "POST", params: { status: "PAUSED" } });

/** Enciende un conjunto o un anuncio. Gasta (dentro del presupuesto de su conjunto o campaña): se confirma antes. */
export const activarObjeto = (env, token, id) => graph(env, token, `/${id}`, { metodo: "POST", params: { status: "ACTIVE" } });

const PRESUPUESTO_PADRE = "id,name,status,daily_budget,lifetime_budget";

/**
 * Un conjunto o un anuncio con lo que hace falta para decir qué se va a gastar al encenderlo: su presupuesto o el de
 * quien lo lleva (el conjunto del anuncio, o la campaña si reparte ella) y si lo de arriba está en pausa. Sólo si es de
 * ESTA cuenta (si no, null). Los campos dependen del nivel: pedirle `adset` a un conjunto es un #100 de Meta.
 */
export async function objetoParaActivar(env, token, cuenta, id, nivel) {
  if (!ID_META.test(String(id ?? "")) || !["conjunto", "anuncio"].includes(nivel)) return null;
  const fields = nivel === "anuncio"
    ? `id,name,account_id,status,adset{${PRESUPUESTO_PADRE}},campaign{${PRESUPUESTO_PADRE}}`
    : `id,name,account_id,status,daily_budget,lifetime_budget,campaign{${PRESUPUESTO_PADRE}},ads.limit(50){id,name,status}`;
  const o = await graph(env, token, `/${id}`, { params: { fields } })
    .catch((e) => { if (esCampoQueNoExiste(e)) throw new ErrorAnuncios(`Ese id no es de un ${nivel}: mira en el árbol de campañas qué es.`, 400); return noEsDeAqui(e); });
  if (!o || `act_${o.account_id}` !== cuenta.externo_id) return null;
  return o;
}

/**
 * Los anuncios que se encienden JUNTO con su conjunto: los que están en pausa, sólo si NINGUNO está encendido (un conjunto
 * recién agregado). Si ya hay alguno encendido, los que están en pausa los pausó alguien: no se tocan.
 */
export function anunciosPorEncender(o, nivel) {
  const ads = nivel === "conjunto" && Array.isArray(o?.ads?.data) ? o.ads.data : [];
  const de = (estado) => ads.filter((a) => String(a?.status ?? "").toUpperCase() === estado);
  return de("ACTIVE").length ? [] : de("PAUSED").map((a) => ({ id: String(a.id), nombre: String(a.name ?? "") }));
}

/** Enciende los anuncios y, al final, el conjunto: si uno falla, el conjunto sigue en pausa y no gasta nada. */
export async function activarConAnuncios(env, token, id, anuncios = []) {
  for (const a of anuncios) {
    try { await activarObjeto(env, token, a.id); } catch (e) {
      throw new ErrorAnuncios(`No se pudo encender el anuncio «${a.nombre || a.id}» (${mensajeAnuncios(e)}). El conjunto sigue en pausa: no gasta.`, 502);
    }
  }
  return activarObjeto(env, token, id);
}

/** «Vuelve a salir dentro de «Intereses»: 6,67 $ al día» y, si algo de arriba está en pausa, que todavía no gasta. */
export function resumenDeActivar(o, nivel, moneda, anuncios = []) {
  const dinero = (p) => (p?.daily_budget ? `${formatoMoneda(deMenores(p.daily_budget, moneda), moneda)} al día`
    : p?.lifetime_budget ? `${formatoMoneda(deMenores(p.lifetime_budget, moneda), moneda)} en total` : "");
  const enPausa = (p) => String(p?.status ?? "").toUpperCase() === "PAUSED";
  const partes = [];
  if (nivel === "anuncio") {
    const quien = o.adset?.daily_budget || o.adset?.lifetime_budget ? o.adset : o.campaign;
    partes.push(`Vuelve a salir dentro de «${quien === o.adset ? o.adset?.name ?? "su conjunto" : o.campaign?.name ?? "su campaña"}»${dinero(quien) ? `: ${dinero(quien)}` : ""}, sin subir el presupuesto`);
    if (enPausa(o.adset)) partes.push("su conjunto está en pausa: no gasta hasta encenderlo");
  } else {
    const quien = o.daily_budget || o.lifetime_budget ? o : o.campaign;
    partes.push(dinero(quien) ? `Gasta ${dinero(quien)}${quien === o.campaign ? ` (el presupuesto de la campaña, repartido entre sus conjuntos)` : ""}` : "Gasta dentro del presupuesto de su campaña");
  }
  if (anuncios.length) partes.push(`se enciende junto con ${anuncios.length === 1 ? "su anuncio" : `sus ${anuncios.length} anuncios`}: ${anuncios.map((a) => `«${a.nombre || a.id}»`).join(", ")}`);
  if (enPausa(o.campaign)) partes.push("la campaña está en pausa: no gasta hasta encenderla");
  return partes.join("; ");
}

/** Cambia el presupuesto diario de un conjunto (en unidades MENORES). */
export const presupuestoDeConjunto = (env, token, id, menores) => graph(env, token, `/${id}`, { metodo: "POST", params: { daily_budget: String(menores) } });

/** Ciudades por nombre, para el público. */
export async function buscarCiudades(env, token, texto, pais = "") {
  const q = String(texto ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const r = await graph(env, token, "/search", {
    params: {
      type: "adgeolocation", q, location_types: JSON.stringify(["city"]), limit: 10,
      ...(/^[A-Z]{2}$/.test(pais) ? { country_code: pais } : {}),
    },
  });
  return (r?.data ?? []).map((c) => ({ key: String(c.key), nombre: c.name, region: c.region ?? "", pais: c.country_code ?? "" }));
}

/** Intereses de Meta por nombre, para los conjuntos «Intereses» y «Advantage+». */
export async function buscarIntereses(env, token, texto) {
  const q = String(texto ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const r = await graph(env, token, "/search", { params: { type: "adinterest", q, locale: "es_LA", limit: 25 } });
  return (r?.data ?? []).map((x) => ({
    id: String(x.id), nombre: x.name ?? "", tamano: Number(x.audience_size_upper_bound ?? x.audience_size ?? 0) || null,
    ruta: Array.isArray(x.path) ? x.path.join(" › ") : "",
  }));
}

/** Los públicos de la cuenta (personalizados y similares) con el rango de su tamaño y si se pueden usar. */
export async function publicosDeLaCuenta(env, token, cuenta) {
  const r = await graph(env, token, `/${cuenta.externo_id}/customaudiences`, {
    params: { fields: "id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status,operation_status", limit: 100 },
  });
  return (r?.data ?? []).map(publicoDeMeta);
}

/**
 * Crea un público similar (LOOKALIKE) a partir de uno de la cuenta. No gasta nada: es un público, no una campaña.
 * `porcentaje` va de 1 a 10 (el 1 % más parecido es lo más usado).
 */
export async function crearSimilar(env, token, cuenta, { origenId, pais = "PA", porcentaje = 1, publicos = null }) {
  if (!/^\d{1,30}$/.test(String(origenId ?? ""))) throw new ErrorAnuncios("Escoge el público de origen.", 400);
  if (!/^[A-Z]{2}$/.test(String(pais))) throw new ErrorAnuncios("País no válido.", 400);
  const ratio = Math.min(10, Math.max(1, Math.round(Number(porcentaje) || 1))) / 100;
  const origen = (publicos ?? await publicosDeLaCuenta(env, token, cuenta)).find((x) => x.id === String(origenId));
  if (!origen) throw new ErrorAnuncios("Ese público no es de esta cuenta publicitaria.", 404);
  const crear = (spec) => graph(env, token, `/${cuenta.externo_id}/customaudiences`, {
    metodo: "POST",
    params: {
      name: `Similar ${Math.round(ratio * 100)} % ${pais} · ${origen.nombre}`.slice(0, 120), subtype: "LOOKALIKE",
      origin_audience_id: origen.id, lookalike_spec: JSON.stringify(spec),
    },
  });
  // Las versiones nuevas de la API ya no aceptan el país en el similar (sale del lugar del conjunto): si lo dice, sin él.
  let r;
  try { r = await crear({ country: pais, ratio }); } catch (e) {
    if (!(e instanceof ErrorMeta) || e.transitorio || !/country/i.test(`${e.message} ${e.detalle}`)) throw e;
    r = await crear({ ratio });
  }
  if (!r?.id) throw new ErrorAnuncios("Meta no devolvió el público.", 502);
  return { id: String(r.id), nombre: `Similar ${Math.round(ratio * 100)} % ${pais} · ${origen.nombre}`, tipo: "LOOKALIKE", similar: true, tamano: null, max: null, estado: "llenando" };
}

/**
 * Los píxeles de la cuenta con cuándo avisaron por última vez (`ultimo`, ISO): para la salud del píxel de los clientes
 * que venden por la web (src/lib/alertas3q.js, `alertasDelPixel`). Una llamada.
 */
export async function pixelesConSalud(env, token, cuenta) {
  const r = await graph(env, token, `/${cuenta.externo_id}/adspixels`, { params: { fields: "id,name,last_fired_time", limit: 50 } });
  return (r?.data ?? []).map((p) => ({ id: String(p.id), nombre: p.name ?? "", ultimo: p.last_fired_time ?? null }));
}

/** Los píxeles de la cuenta (clientes potenciales y ventas en la web). */
export async function pixelesDeLaCuenta(env, token, cuenta) {
  const r = await graph(env, token, `/${cuenta.externo_id}/adspixels`, { params: { fields: "id,name", limit: 50 } });
  return (r?.data ?? []).map((p) => ({ id: String(p.id), nombre: p.name ?? "" }));
}

// ------------------------------------------------------------
// Los medios del anuncio
// ------------------------------------------------------------

/**
 * Lo que se puede poner en un anuncio de este cliente: la galería del
 * Estudio y los medios de sus publicaciones de los últimos meses (con su
 * texto, para no escribirlo dos veces). Sólo claves de R2 del cliente.
 *
 * Cada origen lleva su tope: con uno para los dos, un mes de historias y carruseles dejaba fuera las piezas sueltas de la
 * galería. Con `busca` (parte del título, o el ID exacto de la pieza o de la publicación) se mira la galería entera.
 */
export const TOPE_MEDIOS = 120;
export async function mediosDelCliente(acceso, clientId, { busca = "" } = {}) {
  const q = sinTildes(busca).trim();
  const [archivos, calendarios] = await Promise.all([
    acceso.leerColumnas("estudio_archivos", ["id", "clave", "tipo", "prompt"], { client_id: clientId, borrado_at: NULO }, "created_at desc", q ? 5000 : 500),
    acceso.leer("calendars", { client_id: clientId }, "year desc, month desc", 3),
  ]);
  const salida = [];
  const vistas = new Map();
  const poner = (m) => {
    const clave = claveDelCliente(m.clave, clientId);
    if (!clave) return;
    const ya = vistas.get(clave);
    if (ya) { ya.archivoId ??= m.archivoId; return; }
    const medio = { ...m, clave, src: `/api/media/${clave}` };
    vistas.set(clave, medio);
    salida.push(medio);
  };
  // Primero las publicaciones: una imagen del Estudio que ya está en el calendario sale con su texto y su estado
  // (Anuncios → Crear la ofrece en «Calendario» o en «Publicadas», no como suelta de la galería).
  for (const c of calendarios) {
    for (const d of leerJSON(c.days, [])) {
      for (const p of d?.posts ?? []) {
        for (const m of mediosDe(p)) {
          poner({
            origen: "publicacion", clave: m.src, tipo: m.tipo, nombre: String(p.idea ?? "").slice(0, 80) || d.date,
            texto: String(p.descripcion || p.script || "").slice(0, 2000), fecha: d.date,
            publicada: p.status === "published", postId: p.id ?? null,
          });
        }
      }
    }
  }
  for (const a of archivos) {
    if (!["imagen", "video"].includes(a.tipo)) continue;
    poner({ origen: "estudio", archivoId: a.id, clave: a.clave, tipo: a.tipo, nombre: String(a.prompt ?? "").slice(0, 80), texto: "", ...(q ? { titulo: a.prompt } : {}) });
  }
  const hallados = q ? salida.filter((m) => [m.archivoId, m.postId].some((id) => id && String(id).toLowerCase() === q) || sinTildes(`${m.titulo ?? m.nombre} ${m.texto}`).includes(q)) : salida;
  const deOrigen = (o) => hallados.filter((m) => m.origen === o).slice(0, TOPE_MEDIOS);
  return [...deOrigen("publicacion"), ...deOrigen("estudio")].map(({ titulo: _, ...m }) => m);
}

/**
 * Sube un medio del cliente a la cuenta publicitaria.
 *
 *   Imagen → /adimages, por partes (multipart) desde R2: devuelve el hash.
 *   Video  → /advideos con `file_url`: Meta lo DESCARGA de una dirección
 *            firmada (la misma que usa la cola de publicación), así que el
 *            Worker no carga el video en memoria ni lo parte en trozos.
 *            Meta lo procesa después; `estadoVideo` dice cuándo está listo.
 */
export async function prepararMedio(env, token, { cuenta, clientId, clave, origen }) {
  const limpia = claveDelCliente(clave, clientId);
  if (!limpia) throw new ErrorAnuncios("Ese archivo no es de este cliente.", 403);
  const objeto = await env.MEDIA.get(limpia);
  if (!objeto) throw new ErrorAnuncios("Archivo no encontrado", 404);
  const tipo = objeto.httpMetadata?.contentType ?? "";

  if (tipo.startsWith("video/")) {
    const r = await graph(env, token, `/${cuenta.externo_id}/advideos`, {
      metodo: "POST", host: urlGraphVideo(env),
      params: { file_url: await urlMedioPublico(env, origen, limpia), name: limpia.split("/").pop() },
    });
    if (!r?.id) throw new ErrorAnuncios("Meta no devolvió el video.", 502);
    return { tipo: "video", clave: limpia, videoId: String(r.id), listo: false };
  }

  if (!/^image\/(jpeg|png|gif|bmp|webp)$/.test(tipo)) throw new ErrorAnuncios("Meta sólo acepta imágenes JPG o PNG, o un video.", 415);
  if (objeto.size > MAX_IMAGEN) throw new ErrorAnuncios("La imagen pasa de 30 MB, el tope de Meta.", 413);
  const form = new FormData();
  form.append("access_token", token);
  form.append("filename", new Blob([await objeto.arrayBuffer()], { type: tipo }), limpia.split("/").pop());
  let res;
  try {
    res = await fetch(`${urlGraph(env)}/${cuenta.externo_id}/adimages`, { method: "POST", body: form });
  } catch (e) {
    throw new ErrorMeta({ message: `No se pudo contactar con Meta (${e.message})`, is_transient: true }, 0);
  }
  const datos = await res.json().catch(() => ({}));
  if (!res.ok || datos?.error) throw new ErrorMeta(datos?.error ?? {}, res.status);
  const imagen = Object.values(datos?.images ?? {})[0];
  if (!imagen?.hash) throw new ErrorAnuncios("Meta no devolvió la imagen.", 502);
  return { tipo: "imagen", clave: limpia, hash: String(imagen.hash), listo: true };
}

/** ¿Está listo el video en Meta? Con su miniatura, que el creativo de video exige. */
export async function estadoVideo(env, token, videoId) {
  if (!ID_META.test(String(videoId ?? ""))) throw new ErrorAnuncios("Video no válido", 400);
  const v = await graph(env, token, `/${videoId}`, { params: { fields: "status,picture,thumbnails{uri,is_preferred}" } });
  const estado = v?.status?.video_status ?? "processing";
  const miniaturas = v?.thumbnails?.data ?? [];
  const miniatura = (miniaturas.find((t) => t.is_preferred) ?? miniaturas[0])?.uri ?? v?.picture ?? "";
  return { videoId: String(videoId), listo: estado === "ready", fallo: estado === "error", estado, miniatura };
}

// ------------------------------------------------------------
// Crear (en pausa), activar y pausar
// ------------------------------------------------------------

/** ¿Vale la pena reintentar sin una parte del cuerpo? Lo que Meta rechaza, sí; un corte o el token caducado, no. */
export const reintentable = (e) => e instanceof ErrorMeta && !e.transitorio && e.codigo !== 190;

/**
 * Crea UN creativo bajando escalones si Meta lo rechaza: hay partes del cuerpo que nunca se probaron contra Meta real, y
 * no se deja a la agencia sin anuncio por un extra. `armar(opciones)` devuelve los parámetros. El orden:
 *   0. Los textos que escribe la IA de Meta: apagados → sin decir nada de ellos.
 *   1. Los retoques de Meta: todo apagado → sólo los de siempre → sin apagar nada.
 *   2. Los textos: varios por anuncio → sólo el primero (y otra vez los retoques apagados).
 *   3. «Cómo llegar» (el local) → «Más información» con el mapa.
 *   4. El saludo de WhatsApp → sin él.
 * Cada rechazo se guarda con las palabras de Meta en `nivel.rechazos`. `nivel` se queda como terminó y vale para los anuncios que siguen: así sólo el
 * primero paga los reintentos. Si el error de Meta nombra la parte, se va directo a ella.
 */
export async function crearCreativo(env, token, act, armar, nivel) {
  for (;;) {
    const params = armar({ soloBase: nivel.retoques >= 1, conRetoques: nivel.retoques >= 2, textoUnico: nivel.textoUnico, sinMapa: nivel.sinMapa, sinTextosIA: nivel.sinTextosIA, sinSaludo: nivel.sinSaludo });
    try {
      return await graph(env, token, `/${act}/adcreatives`, { metodo: "POST", params });
    } catch (e) {
      if (!reintentable(e)) throw e;
      const dicho = [e.message, e.detalle, e.titulo].filter(Boolean).join(" ");
      const varios = Boolean(params.asset_feed_spec);
      const conMapa = String(params.object_story_spec).includes("GET_DIRECTIONS");
      const conSaludo = String(params.object_story_spec).includes("page_welcome_message");
      const conTextosIA = String(params.degrees_of_freedom_spec ?? "").includes(RETOQUE_TEXTOS_IA);
      const antes = JSON.stringify(nivel);
      if (conSaludo && /welcome|greeting|autofill|saludo|VISUAL_EDITOR/i.test(dicho)) nivel.sinSaludo = true;
      else if (conTextosIA && dicho.includes(RETOQUE_TEXTOS_IA)) nivel.sinTextosIA = true;
      else if (varios && /asset_?feed|DEGREES_OF_FREEDOM/i.test(dicho)) nivel.textoUnico = true;
      else if (conMapa && /GET_DIRECTIONS|fbgeo|call_to_action/i.test(dicho)) nivel.sinMapa = true;
      else if (conTextosIA) nivel.sinTextosIA = true;
      else if (params.degrees_of_freedom_spec && nivel.retoques < 2) nivel.retoques += 1;
      else if (varios) { nivel.textoUnico = true; nivel.retoques = 0; }
      else if (conMapa) { nivel.sinMapa = true; nivel.retoques = 0; }
      else if (conSaludo) { nivel.sinSaludo = true; nivel.retoques = 0; nivel.sinTextosIA = false; }
      if (JSON.stringify(nivel) === antes) throw e;
      apuntarRechazo(nivel, e);
    }
  }
}
export const nivelCreativo = () => ({ retoques: 0, textoUnico: false, sinMapa: false, sinTextosIA: false, sinSaludo: false, rechazos: [] });

/**
 * Crea la campaña → sus conjuntos → un creativo por anuncio → un anuncio por conjunto y creativo, TODO en pausa, y
 * apunta la campaña (con todos los ids, para activarla entera) y la acción en D1. Lo que valida la pantalla se valida
 * otra vez aquí: el borrador lo manda el navegador.
 *
 * Con `borrador.enCampana` no se crea campaña: los conjuntos nacen, en pausa, DENTRO de la que ya existe. Si algo falla
 * se borran sólo los conjuntos nuevos; esa campaña no se borra ni se cambia nunca.
 */
export async function crearCampana(env, token, acceso, { cliente, cuenta, borrador: entrada, usuario }) {
  const hoy = fechaEnZona(new Date(), cuenta.zona_horaria || "America/Panama");
  const errores = validarBorrador(entrada, { moneda: cuenta.moneda, minimoDiario: cuenta.minimo_diario, hoy });
  if (errores.length) throw new ErrorAnuncios(errores[0].mensaje, 400, { errores });
  // La revisión antes de publicar, con lo que se sabe sin salir de la base: lo ROJO no se crea (una frase que habla de
  // quien lee y nadie dio por revisada, una cuenta cerrada). Lo demás (enlaces, píxel) lo enseña la pantalla.
  const { hechos } = await hechosGuardados(acceso, { cliente, cuenta });
  // La página que falta tiene su propio aviso más abajo (409, con dónde se asigna).
  const rojos = rojosDeRevision(revisionPrevia({ borrador: entrada, moneda: cuenta.moneda, minimoDiario: cuenta.minimo_diario, hoy, hechos })).filter((p) => p.id !== "pagina");
  if (rojos.length) {
    throw new ErrorAnuncios(
      `La revisión antes de publicar tiene ${rojos.length === 1 ? "un punto" : `${rojos.length} puntos`} en rojo: ${rojos[0].titulo}. ${rojos[0].texto} ${rojos[0].aceptable ? "Corrígelo, o una persona lo da por revisado en Anuncios → Crear → Revisar." : ""}`.trim(),
      400, { revision: rojos },
    );
  }
  let borrador = normalizarBorrador(entrada);
  const existente = campanaDelBorrador(borrador);
  if (existente) {
    const r = await conCampanaExistente(env, token, cuenta, borrador);
    if (r.problemas.length) throw new ErrorAnuncios(r.problemas.join(" "), 409);
    borrador = r.borrador;
  }
  const conjuntos = borrador.conjuntos.slice(0, MAX_CONJUNTOS);
  const anuncios = borrador.anuncios.slice(0, MAX_ANUNCIOS);

  const pagina = await acceso.leerUno("cuentas_sociales", { client_id: cliente.id, red: "facebook" });
  if (!pagina?.externo_id) {
    throw new ErrorAnuncios("Este cliente no tiene página de Facebook asignada: los anuncios salen a nombre de una página. Asígnala en Ajustes → Integraciones.", 409);
  }
  // Un Instagram por PostPeer (sin token de Meta) no es una identidad de anuncios: el anuncio sale sólo con la página.
  const instagram = (await acceso.leer("cuentas_sociales", { client_id: cliente.id, red: "instagram" })).find((c) => !String(c.datos ?? "").includes('"via":"postpeer"')) ?? null;

  // La miniatura de cada video (el creativo de video la exige), y que esté listo.
  const miniaturas = [];
  for (const [i, a] of anuncios.entries()) {
    if (a.formato !== "carrusel" && a.medio?.tipo === "video") {
      const v = await estadoVideo(env, token, a.medio.videoId);
      if (!v.listo) throw new ErrorAnuncios(`${anuncios.length > 1 ? `Anuncio ${i + 1}: e` : "E"}l video aún no está listo en Meta. Espera un poco y vuelve a intentarlo.`, 409);
      miniaturas[i] = v.miniatura;
    }
  }

  const act = cuenta.externo_id;
  let campanaId = existente || null;
  const idsConjuntos = [];
  // En qué nivel va la creación: si Meta dice que no, el aviso dice dónde (y que no quedó nada a medias).
  let paso = "campana";
  try {
    if (!existente) campanaId = String((await graph(env, token, `/${act}/campaigns`, { metodo: "POST", params: cuerpoCampana(borrador) })).id);
    paso = "conjunto";
    // La ciudad sola y las ubicaciones sin WhatsApp: si Meta rechaza una, se crea sin ella y se AVISA con lo que dijo.
    const nivelC = nivelConjunto();
    for (const [i, x] of conjuntos.entries()) {
      const opciones = { campanaId, moneda: cuenta.moneda, zona: cuenta.zona_horaria, hoy, paginaId: pagina.externo_id, indice: i };
      const c = await crearConjunto(env, token, act, (v) => cuerpoConjunto(borrador, { ...opciones, ...v }), nivelC, { ciudadSola: conCiudadSola(x.publico) });
      idsConjuntos.push(String(c.id));
    }
    paso = "anuncio";
    // Un creativo por anuncio, que se reusa en todos los conjuntos: así Meta compara la misma pieza en cada público.
    const idsCreativos = [];
    // Los retoques automáticos de Meta van APAGADOS (salvo `retoques: "meta"`) y cada anuncio sube todos sus textos.
    const nivel = nivelCreativo();
    for (const i of anuncios.keys()) {
      const opciones = { paginaId: pagina.externo_id, instagramId: instagram?.externo_id ?? null, miniatura: miniaturas[i] ?? "", indice: i };
      const c = await crearCreativo(env, token, act, (extra) => cuerpoCreativo(borrador, { ...opciones, ...extra }), nivel);
      idsCreativos.push(String(c.id));
    }
    const retoquesSinApagar = nivel.retoques >= 2;
    const anadidosSinApagar = nivel.retoques === 1 && borrador.retoques !== "meta";
    const textosSinSubir = nivel.textoUnico && anuncios.some((a) => variantesDe(a).varios);
    const rechazos = [...new Set([...nivelC.rechazos, ...nivel.rechazos])];
    const avisos = {
      retoquesSinApagar, anadidosSinApagar, textosSinSubir, conWhatsApp: nivelC.conWhatsApp, conRadio: nivelC.conRadio, sinMapa: nivel.sinMapa,
      textosIASinApagar: nivel.sinTextosIA && !retoquesSinApagar && borrador.retoques !== "meta", saludoSinPoner: nivel.sinSaludo, rechazos,
    };
    const ids = { conjuntos: idsConjuntos, creativos: idsCreativos };
    const idsAnuncios = [];
    const nombreBase = String(borrador.nombre).trim();
    for (const [j, conjuntoId] of idsConjuntos.entries()) {
      // Con «un conjunto por idea», cada conjunto lleva sólo los anuncios de la suya; si no, todos.
      for (const i of anunciosDelConjunto(borrador, j)) {
        const creativoId = idsCreativos[i];
        const unico = idsConjuntos.length === 1 && idsCreativos.length === 1;
        const nombre = unico ? "" : `${nombreBase} · ${String(conjuntos[j].nombre || `Conjunto ${j + 1}`).trim()} · ${String(anuncios[i].nombre || `Anuncio ${i + 1}`).trim()}`;
        const a = await graph(env, token, `/${act}/ads`, { metodo: "POST", params: cuerpoAnuncio(borrador, { conjuntoId, creativoId, nombre }) });
        idsAnuncios.push(String(a.id));
      }
    }

    // El número que se usó queda guardado para la próxima campaña de este cliente. Un fallo aquí no tumba lo creado.
    if (destinoDe(borrador) === "whatsapp") await guardarWhatsapp(acceso, cliente.id, borrador.whatsapp).catch(() => {});
    const p = presupuestoDelBorrador(borrador);
    if (existente) {
      const nombre = borrador.enCampana.nombre || nombreBase;
      await apuntar(acceso, {
        clientId: cliente.id, campanaId, accion: "crear", usuario,
        detalle: { nombre: `${idsConjuntos.length} ${idsConjuntos.length === 1 ? "conjunto" : "conjuntos"} en ${nombre}`, enCampana: true, conjuntos: idsConjuntos.length, anuncios: idsAnuncios.length, ...(rechazos.length ? { rechazos } : {}) },
      });
      const comprobacion = comprobarLoCreado({ borrador, leido: await leerConjuntosNuevos(env, token, idsConjuntos), avisos, ids, hoy });
      return { campana_id: campanaId, nombre, estado: "PAUSED", enCampana: true, conjuntos: idsConjuntos, anuncios: idsAnuncios, comprobacion, ...(retoquesSinApagar ? { retoquesSinApagar: true } : {}) };
    }
    const fila = {
      id: uuid(), client_id: cliente.id, cuenta_id: act, campana_id: campanaId, conjunto_id: idsConjuntos[0],
      creativo_id: idsCreativos[0], anuncio_id: idsAnuncios[0], nombre: nombreBase,
      objetivo: borrador.objetivo,
      presupuesto: JSON.stringify({
        tipo: p.diario != null && p.total != null ? "mixto" : p.total != null ? "total" : "diario",
        monto: (p.diario ?? 0) + (p.total ?? 0), diario: p.diario, total: p.total, moneda: cuenta.moneda,
      }),
      ids: JSON.stringify({ conjuntos: idsConjuntos, creativos: idsCreativos, anuncios: idsAnuncios }),
      inicio: borrador.inicio || null, fin: borrador.fin || null, estado: "PAUSED", borrador: JSON.stringify(borrador),
      creado_por: usuario.id, creado_nombre: usuario.nombre ?? "", created_at: ahora(), updated_at: ahora(),
    };
    await acceso.insertar("campanas_anuncios", fila);
    await apuntar(acceso, {
      clientId: cliente.id, campanaId, accion: "crear", usuario,
      detalle: {
        nombre: fila.nombre, objetivo: fila.objetivo, destino: borrador.destino, presupuesto: JSON.parse(fila.presupuesto), conjuntos: idsConjuntos.length, anuncios: idsAnuncios.length,
        ...(retoquesSinApagar ? { retoquesSinApagar: true } : {}),
        ...(anadidosSinApagar ? { anadidosSinApagar: true } : {}),
        ...(nivelC.conWhatsApp ? { conWhatsApp: true } : {}),
        ...(rechazos.length ? { rechazos } : {}),
        ...(textosSinSubir ? { textosSinSubir: true } : {}),
      },
    });
    // Se vuelve a LEER lo creado (una petición) para decir qué quedó, qué no y qué falta a mano. Si la lectura falla,
    // la campaña ya está creada: no se tumba nada, sólo se dice que no se pudo comprobar.
    const leido = await graph(env, token, `/${campanaId}`, { params: { fields: CAMPOS_COMPROBAR } }).catch(() => null);
    const comprobacion = comprobarLoCreado({ borrador, leido, avisos, ids, hoy });
    return { ...fila, comprobacion, ...(retoquesSinApagar ? { retoquesSinApagar: true } : {}) };
  } catch (e) {
    // En pausa no gasta, pero una campaña a medias en la cuenta del
    // cliente es ruido: se borra (con sus hijos). Si el borrado también
    // falla, queda en pausa, que es lo seguro.
    // Si la campaña ya existía, se borran SÓLO los conjuntos que se acaban de crear.
    for (const id of existente ? idsConjuntos : [campanaId]) if (id) await graph(env, token, `/${id}`, { metodo: "DELETE" }).catch(() => {});
    // Dónde se quedó: el aviso dice en qué nivel falló y que no quedó nada a medias (`mensajeAnuncios`).
    if (e instanceof ErrorMeta) e.pasoAlCrear = paso;
    throw e;
  }
}

/** Apunta quién hizo qué. Nunca tumba la acción: un apunte perdido no es una campaña perdida. */
export async function apuntar(acceso, { clientId, campanaId, accion, usuario, detalle = {} }) {
  try {
    await acceso.insertar("historial_anuncios", {
      id: uuid(), client_id: clientId, campana_id: String(campanaId), accion, usuario_id: usuario?.id ?? null,
      nombre: usuario?.nombre ?? "", detalle: JSON.stringify(detalle), created_at: ahora(),
    });
  } catch (e) {
    console.error("historial de anuncios:", e);
  }
}

/** El token de Meta, si el espacio concedió los permisos de anuncios (si no, 409 con lo que falta). */
export async function exigirPermisos(conexion) {
  if (conexion.faltan?.length) {
    throw new ErrorAnuncios(`Faltan los permisos de anuncios (${conexion.faltan.join(", ")}). El administrador lo arregla en Anuncios → Cuentas y campañas, con «Conceder permisos de anuncios».`, 409, { faltan: conexion.faltan });
  }
  return conexion.token();
}

const miniatura = (u) => (u ? `/api/metricas/miniatura?u=${encodeURIComponent(u)}` : "");

/** Una campaña de Meta como la pinta la pantalla (y la lee el MCP). */
export function campanaPublica(c, moneda, registro = null) {
  const p = presupuestoDe(c);
  const f = fechasDe(c);
  return {
    id: String(c.id), nombre: c.name ?? "", status: c.status ?? "", estado: c.effective_status ?? c.status ?? "",
    objetivo: c.objective ?? "", creada: c.created_time ?? null,
    presupuesto: { diario: deMenores(p.diario, moneda), total: deMenores(p.total, moneda) },
    // Sólo si el presupuesto es de la CAMPAÑA (el de arriba también suma el de los conjuntos).
    reparte: reparteDe(c, moneda),
    inicio: f.inicio, fin: f.fin, insights: c.insights ?? null,
    desdeApp: registro ? {
      creadoPor: registro.creado_nombre, creadoAt: registro.created_at, activadaAt: registro.activada_at, activadaPor: registro.activada_por,
    } : null,
  };
}

/** Los conjuntos y anuncios de `detalleCampana` como los pinta la pantalla. */
export function detallePublico(d, moneda) {
  return {
    conjuntos: (d?.conjuntos ?? []).map((s) => ({
      id: String(s.id), nombre: s.name ?? "", estado: s.effective_status ?? s.status ?? "", status: s.status ?? "", optimizacion: s.optimization_goal ?? "",
      presupuesto: { diario: deMenores(s.daily_budget, moneda), total: deMenores(s.lifetime_budget, moneda) },
      inicio: s.start_time ?? "", fin: s.end_time ?? "", insights: s.insights,
    })),
    anuncios: (d?.anuncios ?? []).map((a) => ({
      id: String(a.id), nombre: a.name ?? "", estado: a.effective_status ?? a.status ?? "", status: a.status ?? "", conjuntoId: String(a.adset_id ?? ""),
      titulo: a.creative?.title ?? "", texto: a.creative?.body ?? "", boton: a.creative?.call_to_action_type ?? "",
      miniatura: miniatura(a.creative?.thumbnail_url), insights: a.insights,
    })),
  };
}

/** Lo que se confirma al activar una campaña: su presupuesto y sus fechas. */
export function resumenDeCampana(c, moneda) {
  const p = presupuestoDe(c);
  const f = fechasDe(c);
  return resumenPresupuesto({ diario: deMenores(p.diario, moneda), total: deMenores(p.total, moneda), inicio: f.inicio, fin: f.fin, moneda });
}

/**
 * Subir o bajar el presupuesto diario de un conjunto (`o`, de objetoDeLaCuenta con su presupuesto) o de una campaña que lo
 * lleva ella (`que: "campana"`, de campanaDeLaCuenta): el nuevo en unidades menores y el
 * resumen que se confirma. Un cambio de más del 20 % reinicia el aprendizaje del conjunto (Meta lo trata como una
 * edición importante): se dice en el resumen, para que el sí no sea a ciegas. Lo usan la ruta y el MCP.
 */
export function cambioDePresupuesto(o, diario, cuenta, { que = "conjunto" } = {}) {
  if (que === "campana" && !o?.daily_budget) throw new ErrorAnuncios("Esa campaña no tiene presupuesto diario propio (lo llevan sus conjuntos o es un total).", 409);
  if (!o?.daily_budget) throw new ErrorAnuncios("Ese conjunto no tiene presupuesto diario propio (lo lleva la campaña o es un total): cámbialo en el Administrador de anuncios.", 409);
  const nuevo = Number(diario);
  if (!(nuevo > 0)) throw new ErrorAnuncios("Escribe el presupuesto diario nuevo.");
  const antes = deMenores(o.daily_budget, cuenta.moneda);
  const menores = aMenores(nuevo, cuenta.moneda);
  if (cuenta.minimo_diario && menores < cuenta.minimo_diario) {
    throw new ErrorAnuncios(`El mínimo diario de la cuenta es ${formatoMoneda(deMenores(cuenta.minimo_diario, cuenta.moneda), cuenta.moneda)}.`);
  }
  const aprendizaje = antes > 0 && Math.abs(nuevo - antes) / antes > 0.2;
  const resumen = `De ${formatoMoneda(antes, cuenta.moneda)} a ${formatoMoneda(nuevo, cuenta.moneda)} al día`
    + (aprendizaje ? ` (más del 20 %: ${que === "campana" ? "sus conjuntos vuelven" : "el conjunto vuelve"} a la fase de aprendizaje)` : "");
  return { antes, nuevo, menores, resumen, aprendizaje };
}

/** Presupuesto de una campaña leída de Meta, en unidades MENORES: el suyo o la suma de sus conjuntos. */
export function presupuestoDe(c) {
  if (c?.daily_budget) return { diario: Number(c.daily_budget), total: null };
  if (c?.lifetime_budget) return { diario: null, total: Number(c.lifetime_budget) };
  const conjuntos = c?.adsets?.data ?? [];
  const suma = (campo) => conjuntos.reduce((a, s) => a + Number(s[campo] ?? 0), 0);
  if (suma("daily_budget") > 0) return { diario: suma("daily_budget"), total: null };
  if (suma("lifetime_budget") > 0) return { diario: null, total: suma("lifetime_budget") };
  return { diario: null, total: null };
}

/** Fechas de una campaña leída de Meta: las suyas o las de su primer conjunto. */
export function fechasDe(c) {
  const s = c?.adsets?.data?.[0] ?? {};
  return { inicio: c?.start_time || s.start_time || "", fin: c?.stop_time || s.end_time || "" };
}

/**
 * Cambia el estado. Activar enciende primero lo de dentro (los anuncios y
 * los conjuntos que se crearon desde la app) y la campaña la ÚLTIMA: la
 * campaña es el interruptor, y mientras esté en pausa nada gasta. Pausar
 * sólo toca la campaña: basta para que nada salga.
 */
export async function cambiarEstado(env, token, { campanaId, registro, activar }) {
  const status = activar ? "ACTIVE" : "PAUSED";
  // Los de una campaña con varios conjuntos y anuncios van en `ids`; las de antes, en sus columnas.
  const ids = (() => { try { return JSON.parse(registro?.ids ?? "{}") ?? {}; } catch { return {}; } })();
  const anuncios = Array.isArray(ids.anuncios) && ids.anuncios.length ? ids.anuncios : [registro?.anuncio_id];
  const conjuntos = Array.isArray(ids.conjuntos) && ids.conjuntos.length ? ids.conjuntos : [registro?.conjunto_id];
  const orden = activar ? [...anuncios, ...conjuntos, campanaId] : [campanaId];
  for (const id of orden.filter(Boolean)) {
    await graph(env, token, `/${id}`, { metodo: "POST", params: { status } });
  }
  return status;
}
