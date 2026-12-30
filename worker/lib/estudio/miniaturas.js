// ============================================================
// Lo que Claude VE de una pieza del Estudio por MCP (y el asistente por sus herramientas de servidor)
//
// El Worker no tiene lienzo; el Container del video animado sí (worker/contenedor.js, container/servidor.mjs →
// POST /miniatura). Una pieza de 2K en PNG pesa de 4 a 8 MB: mandarla entera en el resultado de una herramienta gasta
// tokens y puede pasarse del tope de imagen de quien la recibe. Por eso va una COPIA reducida en JPEG (768 de lado
// mayor), que alcanza para juzgar el diseño, el texto y la marca.
//
// Sin Container (en local, o si falla) se manda la ORIGINAL sólo si es pequeña; si no, nada: el texto dice que no se
// pudo enseñar, y la pieza sigue en la galería. Nunca tumba la herramienta: ver una pieza es un extra.
// No gasta IA: es cómputo del Container (céntimos de céntimo).
// ============================================================

import { alContenedor, aBase64, subirClips, pedirAlContenedor } from "./cuadros.js";
import { claveDelCliente } from "./archivos.js";
import { sha256 } from "../ids.js";
import { mesSinCopias, apuntarCopias } from "../acceso.js";
import { mejorCuadro } from "../../../src/lib/portadaNitida.js";
import { rutasDeMedios } from "../../../src/lib/publicacion.js";

/** El lado mayor de la copia: lo mismo que usa el director de la aplicación (`paraElModelo`). */
export const LADO_MINIATURA = 768;
/** Cuántas piezas se enseñan de una vez como mucho (cada una son ~1.000 tokens de imagen). */
export const MAX_PIEZAS_VISTAS = 6;
/** Más que esto no se lee de R2 para reducirlo (una pieza de 4K en PNG ronda los 20 MB; no es lo normal). */
const TOPE_LEER = 24 * 1024 * 1024;
/** Sin Container, la original sólo si pesa menos que esto. */
const TOPE_ORIGINAL = 1_200_000;
const MIMES_ORIGINAL = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * La copia reducida de una imagen de R2 → { datos (base64), mime, ancho?, alto?, original? } o null.
 * `mime` es el de la ficha de la galería (el de R2 puede no estar).
 */
export async function miniaturaDe(env, clave, { mime = "", lado = LADO_MINIATURA } = {}) {
  if (!clave || !env?.MEDIA) return null;
  const obj = await env.MEDIA.get(clave).catch(() => null);
  if (!obj || obj.size > TOPE_LEER) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (env.VIDEO) {
    try {
      const r = await alContenedor(env, "/miniatura", { imagen: aBase64(bytes), lado });
      const j = await r.json();
      if (j?.datos) return { datos: j.datos, mime: j.mime || "image/jpeg", ancho: j.ancho, alto: j.alto, original: j.original };
    } catch (e) {
      console.error("miniatura:", e?.message ?? e);
    }
  }
  const tipo = mime || obj.httpMetadata?.contentType || "";
  if (bytes.length <= TOPE_ORIGINAL && MIMES_ORIGINAL.has(tipo)) return { datos: aBase64(bytes), mime: tipo };
  return null;
}

/** Varias fichas de la galería → sus copias, en orden, una a una (el Worker no carga varias de 2K a la vez). */
export async function miniaturasDe(env, fichas, opciones = {}) {
  const salida = [];
  for (const f of fichas.slice(0, MAX_PIEZAS_VISTAS)) {
    if (!String(f?.mime ?? "").startsWith("image/")) { salida.push(null); continue; }
    salida.push(await miniaturaDe(env, f.clave, { ...opciones, mime: f.mime }).catch(() => null));
  }
  return salida;
}

// ============================================================
// La COPIA REDUCIDA de una imagen de publicación (lo que pintan el chip del mes, la cuadrícula del perfil y la
// página del cliente)
//
// Esas vistas pintaban el ORIGINAL: piezas de 2K de 4 a 8 MB por chip, y un mes en el teléfono pasaba de 100 MB. La
// pantalla pide `/api/media/<clave>?mini=1` (o la ruta pública con `?mini=1`): el permiso se comprueba sobre el
// ORIGINAL, como siempre, y se sirve su copia de `LADO_REDUCIDA` en JPEG. La copia se hace al subir la imagen y, para
// todo lo demás (lo del Estudio, lo de antes), la primera vez que alguien la pide: mientras no existe se redirige al
// original y se encarga detrás de la respuesta. Sin Container (en local) no hay copia y se ve el original, como antes.
// Vive bajo `reducidas/`, fuera de `clientes/`: /api/media no la sirve por su cuenta, sólo por la ruta de su original.
//
// DOS TAMAÑOS (docs/auditoria-vista-cliente-2026-12.md): `?mini=1` (480 px, la de los chips) y `?mini=2`, la DE PANTALLA
// (1600 px de lado mayor): lo que ve el cliente a todo el ancho del teléfono, unos 250 kB en vez de los 2 a 8 MB del
// original.
//
// Y LOS VIDEOS TAMBIÉN: su copia es un CUADRO NÍTIDO del video (el que escogería `mejorCuadro`, src/lib/portadaNitida.js:
// ni negro, ni borroso, ni a mitad de una transición), sacado con el Container. Un video sin portada salía como un
// rectángulo negro en el teléfono del cliente y como un icono en el mes. Mientras no existe se contesta 404 (nunca el
// video: quien lo pide es un <img>) y la pantalla pinta su icono.
//
// Las hace al subir, la primera vez que se piden y, para lo que ya estaba, la tarea «copias» del cron
// (`copiasPendientes`), un mes a la vez.
// ============================================================

/** El lado mayor de la copia: un chip ocupa como mucho ~150 px de ancho, una celda del perfil ~130 a 3× de densidad. */
export const LADO_REDUCIDA = 480;
/** El de la copia de pantalla: un 9:16 da 900 px de ancho, de sobra para un teléfono a 2× o 3×. */
export const LADO_PANTALLA = 1600;
const TOPE_REDUCIR = 16 * 1024 * 1024;
const REDUCIBLES = /^image\/(jpeg|png|webp|gif)$/i;
const ES_VIDEO = /\.(mp4|mov|m4v|webm)$/i;
/** Más que esto no lo admite el Container (container/clips.mjs, TOPE_CLIP). */
const TOPE_VIDEO = 300 * 1024 * 1024;
/** Cuántas veces se intenta sacar el cuadro de un video antes de darlo por imposible. */
const INTENTOS_VIDEO = 3;
/** A la vez por instancia: cada una lee su original entero (hasta 16 MB) y lo manda en base64; con 30 chips a la vez
 *  se pasaría de la memoria del Worker. Las que no entran se hacen la próxima vez que alguien las pida. */
const A_LA_VEZ = 2;
let enCurso = 0;
const haciendo = new Set();

/** Dónde vive la copia reducida de un archivo de R2. */
export const claveReducida = (clave) => `reducidas/${clave}.jpg`;
/** Y la de pantalla. */
export const clavePantalla = (clave) => `reducidas/${clave}.p.jpg`;
/** Todo lo que cuelga de un original (para borrarlo con él). */
export const copiasDe = (clave) => [claveReducida(clave), clavePantalla(clave)];
export const esClaveDeVideo = (clave) => ES_VIDEO.test(String(clave ?? ""));

const deBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const JPEG = { httpMetadata: { contentType: "image/jpeg" } };
const VACIO = new Uint8Array(0);
/** La marca de «este archivo no tiene copia». La de un video lleva su propio valor: antes un video se marcaba siempre. */
const marcaSin = (clave) => (esClaveDeVideo(clave) ? "video" : "1");
const esMarcaSin = (clave, meta) => Boolean(meta?.sin) && meta.sin === marcaSin(clave);

/** Apunta que ese archivo NO tiene copia (no se puede reducir): no se vuelve a intentar. */
const sinCopia = (env, clave, destino = claveReducida(clave)) => env.MEDIA.put(destino, VACIO, { customMetadata: { sin: marcaSin(clave) } }).catch(() => {});

/** Hace algo con `clave` si hay sitio y nadie lo está haciendo ya. → lo que devuelva, o false. No lanza. */
async function enTurno(env, clave, hacer) {
  if (!env?.MEDIA || !env?.VIDEO || !clave || haciendo.has(clave) || enCurso >= A_LA_VEZ) return false;
  haciendo.add(clave);
  enCurso++;
  try {
    return await hacer();
  } catch (e) {
    console.error("copia reducida:", clave, e?.message ?? e);
    return false;
  } finally {
    enCurso--;
    haciendo.delete(clave);
  }
}

/**
 * Hace y guarda la copia de `clave` con el Container: la reducida o, con `pantalla`, la de pantalla. De un video salen
 * las dos de una vez (sacar el cuadro es lo caro). → true si la dejó. No lanza.
 */
export async function crearReducida(env, clave, { pantalla = false } = {}) {
  if (esClaveDeVideo(clave)) return crearCuadro(env, clave);
  return enTurno(env, clave, async () => {
    const destino = pantalla ? clavePantalla(clave) : claveReducida(clave);
    const obj = await env.MEDIA.get(clave);
    if (!obj) return false;
    if (!REDUCIBLES.test(obj.httpMetadata?.contentType ?? "") || obj.size > TOPE_REDUCIR) {
      await obj.body?.cancel?.();
      await sinCopia(env, clave, destino);
      return false;
    }
    const bytes = new Uint8Array(await obj.arrayBuffer());
    let r;
    try {
      r = await alContenedor(env, "/miniatura", { imagen: aBase64(bytes), lado: pantalla ? LADO_PANTALLA : LADO_REDUCIDA });
    } catch (e) {
      // 400: no es una imagen que se pueda leer. Lo demás (el Container dormido o caído) se reintenta la próxima vez.
      if (e?.estado === 400) await sinCopia(env, clave, destino);
      return false;
    }
    const j = await r.json().catch(() => null);
    if (!j?.datos) return false;
    await env.MEDIA.put(destino, deBase64(j.datos), JPEG);
    return true;
  });
}

/** El cuadro nítido de un video, en sus dos tamaños. → true si lo dejó. No lanza. */
async function crearCuadro(env, clave) {
  return enTurno(env, clave, async () => {
    const cabeza = await env.MEDIA.head(clave);
    if (!cabeza) return false;
    if (cabeza.size > TOPE_VIDEO) { await sinCopia(env, clave); return false; }
    try {
      const clip = `portada-${(await sha256(clave)).slice(0, 40)}`;
      if ((await subirClips(env, [{ id: clip, clave }], pedirAlContenedor(env))).length) throw new Error("no se pudo cargar el video");
      const medidas = await (await alContenedor(env, "/portada", { clip, segundo: null, imagen: null })).json();
      const cuadro = mejorCuadro((medidas.cuadros ?? []).filter((c) => c?.medida));
      if (!cuadro) throw new Error("el video no dio ningún cuadro");
      const entero = aBase64(new Uint8Array(await (await alContenedor(env, "/fotograma", { clip, t: cuadro.segundo })).arrayBuffer()));
      for (const [destino, lado] of [[clavePantalla(clave), LADO_PANTALLA], [claveReducida(clave), LADO_REDUCIDA]]) {
        const j = await (await alContenedor(env, "/miniatura", { imagen: entero, lado })).json();
        if (!j?.datos) throw new Error("no se pudo reducir el cuadro");
        await env.MEDIA.put(destino, deBase64(j.datos), JPEG);
      }
      return true;
    } catch (e) {
      console.error("cuadro del video:", clave, e?.message ?? e);
      // Sólo cuenta como intento si el Container está vivo: con él caído, ningún video tiene la culpa.
      if (!(await contenedorVivo(env))) return false;
      const antes = Number((await env.MEDIA.head(claveReducida(clave)).catch(() => null))?.customMetadata?.intentos) || 0;
      if (antes + 1 >= INTENTOS_VIDEO) await sinCopia(env, clave);
      else await env.MEDIA.put(claveReducida(clave), VACIO, { customMetadata: { intentos: String(antes + 1) } }).catch(() => {});
      return false;
    }
  });
}

/** ¿Contesta el Container? */
async function contenedorVivo(env) {
  try {
    const r = await pedirAlContenedor(env)("/salud", { method: "GET" });
    await r.body?.cancel?.();
    return r.ok;
  } catch { return false; }
}

/** Las dos copias de un archivo recién subido, una detrás de otra. No lanza. */
export async function crearCopias(env, clave) {
  const uno = await crearReducida(env, clave);
  return esClaveDeVideo(clave) ? uno : (await crearReducida(env, clave, { pantalla: true })) || uno;
}

/**
 * Sirve la copia de `clave` (el permiso sobre el original ya se comprobó): la reducida o, con `tamano: "2"`, la de
 * pantalla. Si aún no existe se encarga detrás de la respuesta (con Container) y, mientras, sin caché —así la próxima vez
 * se vuelve a preguntar—: una imagen redirige a `original` (la misma ruta sin `?mini`) y un video contesta 404.
 */
export async function sirveReducida(env, clave, { original, exec = null, tamano = "1" } = {}) {
  const pantalla = tamano === "2";
  const video = esClaveDeVideo(clave);
  const obj = await env.MEDIA.get(pantalla ? clavePantalla(clave) : claveReducida(clave)).catch(() => null);
  if (obj && obj.size > 0 && !obj.customMetadata?.sin) {
    const cabeceras = { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" };
    if (obj.httpEtag) cabeceras.etag = obj.httpEtag;
    return new Response(obj.body, { headers: cabeceras });
  }
  if (env.VIDEO && !esMarcaSin(clave, obj?.customMetadata)) {
    const tarea = crearReducida(env, clave, { pantalla });
    if (exec?.waitUntil) exec.waitUntil(tarea);
    else await tarea;
  }
  if (video) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(null, { status: 302, headers: { Location: original, "Cache-Control": "no-store" } });
}

// ------------------------------------------------------------
// Las copias de lo que ya estaba (la tarea «copias» del cron)
// ------------------------------------------------------------

/** Cuántos archivos por vuelta: cada uno son varias peticiones (R2 y Container) y la invocación tiene 50. */
export const COPIAS_POR_VUELTA = 4;

/** Las copias que faltan de una lista de claves, mirando R2 por carpeta. → [{ clave, pantalla }]. */
export async function copiasQueFaltan(env, clienteId, claves) {
  const hay = new Map();
  let cursor;
  // Un cliente con años de contenido tiene miles de copias; 8 páginas (8.000) sobran para un mes y no agotan la vuelta.
  for (let i = 0; i < 8; i++) {
    const r = await env.MEDIA.list({ prefix: `reducidas/clientes/${clienteId}/`, include: ["customMetadata"], cursor });
    for (const o of r.objects) hay.set(o.key, o);
    if (!r.truncated) break;
    cursor = r.cursor;
  }
  const lista = (destino, clave) => {
    const o = hay.get(destino);
    return Boolean(o) && (o.size > 0 ? !o.customMetadata?.sin : esMarcaSin(clave, o.customMetadata));
  };
  const faltan = [];
  for (const clave of new Set(claves)) {
    const mini = lista(claveReducida(clave), clave);
    if (!mini) faltan.push({ clave, pantalla: false });
    // De un video salen las dos a la vez: con la reducida basta para saberlo.
    if (!esClaveDeVideo(clave) && !lista(clavePantalla(clave), clave)) faltan.push({ clave, pantalla: true });
  }
  return faltan;
}

/**
 * Una vuelta: el mes (de éste en adelante, o el anterior) que cambió desde la última vez que se miró; hasta
 * `COPIAS_POR_VUELTA` copias de lo que lleva. Con todo hecho se apunta su `updated_at` (`copias_de`) y no se vuelve a leer
 * hasta que alguien lo cambie. → true si hizo alguna.
 */
export async function copiasPendientes(env, cuando = new Date()) {
  if (!env?.VIDEO || !env?.MEDIA) return false;
  // Uno de cada tres minutos queda libre: ponerse al día con miles de archivos son horas, y en la cascada del cron lo de
  // abajo («Lo mejor», el cerebro, la 3Q; las suscripciones a los :47 y la limpieza a los :23) no correría en todo ese rato.
  if (cuando.getUTCMinutes() % 3 === 2) return false;
  const mes = await mesSinCopias(env.DB, cuando.getUTCFullYear() * 12 + cuando.getUTCMonth() - 1);
  if (!mes) return false;
  let dias = [];
  try { dias = JSON.parse(mes.days || "[]"); } catch { /* un mes ilegible: se da por mirado */ }
  const claves = [];
  for (const d of dias ?? []) {
    for (const p of d?.posts ?? []) {
      for (const r of rutasDeMedios(p)) {
        const clave = claveDelCliente(r, mes.client_id);
        if (clave) claves.push(clave);
      }
    }
  }
  const faltan = claves.length ? await copiasQueFaltan(env, mes.client_id, claves) : [];
  let hechas = 0;
  for (const f of faltan.slice(0, COPIAS_POR_VUELTA)) if (await crearReducida(env, f.clave, { pantalla: f.pantalla })) hechas++;
  // Un archivo que ya no está en R2 no se puede copiar ni marcar: con lo demás hecho, el mes se da por mirado igual.
  if (faltan.length <= COPIAS_POR_VUELTA && (hechas === faltan.length || !(await algunaPosible(env, faltan)))) {
    await apuntarCopias(env.DB, mes.id, mes.updated_at);
    return hechas > 0;
  }
  if (!hechas && !(await contenedorVivo(env))) throw new Error("El Container no contesta: las copias de las piezas esperan.");
  return hechas > 0;
}

/** ¿Queda alguna copia que se pueda hacer? (el original existe y no se dio por imposible). */
async function algunaPosible(env, faltan) {
  for (const f of faltan) {
    if (!(await env.MEDIA.head(f.clave).catch(() => null))) continue;
    const c = await env.MEDIA.head(f.pantalla ? clavePantalla(f.clave) : claveReducida(f.clave)).catch(() => null);
    if (!c || (c.size === 0 && !esMarcaSin(f.clave, c.customMetadata))) return true;
  }
  return false;
}
