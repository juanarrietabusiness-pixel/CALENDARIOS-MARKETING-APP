// ============================================================
// Volver a intentar una publicación que FALLÓ (la pantalla y `reintentar_publicacion` de Claude)
//
//   · `reintentarFila`: lo que hace el botón «Reintentar» de la pantalla. Pregunta a PostPeer si ya la tenía y, si no,
//     deja la fila lista para salir ahora. Lo usan los dos caminos.
//   · `comprobarSalida`: SÓLO LEE. ¿Salió de verdad? En la pantalla lo mira la persona en el perfil antes de darle al
//     botón; Claude no tiene perfil que mirar, así que se le pregunta a cada red lo que la red sabe contestar. Lo que no
//     se puede saber («sin_saber») NO se manda: no hay un «mándala igual» por MCP, eso se decide en la pantalla.
//   · `revisarReintento`: además, si la publicación ya está bien HOY (un reel sin video falla otra vez igual).
//
// Lo que sale es lo que hay en el calendario en ese momento: la cola relee la publicación antes del primer paso.
// ============================================================

import { ahora } from "./ids.js";
import { graph, descifrarMeta, mensajeMeta } from "./meta.js";
import { tokenYouTube, consultarSubidaYouTube, enlaceYouTube, mensajeYouTube, ErrorYouTube } from "./youtube.js";
import { comprobarEnPostPeer, esDePostPeer, buscarEnFacebook, enviosDe, VENTANA_FB_VIDEO_MS, VENTANA_FB_FEED_MS } from "./publicador.js";
import {
  REDES, revisarPublicacion, publicacionDeVariante, mediosParaRed, esJPEG, textoPara, conHistoria,
} from "../../src/lib/publicacion.js";

const leerJSON = (t, d) => { if (t && typeof t === "object") return t; try { return JSON.parse(t) ?? d; } catch { return d; } };
const nombreRed = (red) => REDES[red]?.nombre ?? red;

/** No se pudo reintentar, con su estado HTTP. */
export class ErrorReintento extends Error {
  constructor(mensaje, estado = 409) {
    super(mensaje);
    this.estado = estado;
  }
}

const juntarAvisos = (...a) => a.filter(Boolean).join(" ");

/** Escribe la fila sólo si nadie la tocó desde que se leyó: dos reintentos a la vez no la mandan dos veces. */
async function escribir(acceso, fila, cambios) {
  const n = await acceso.actualizar("publicaciones_programadas", { id: fila.id, updated_at: fila.updated_at }, { ...cambios, updated_at: ahora() });
  if (!n) throw new ErrorReintento("Otra persona la está moviendo en este momento. Mira cómo quedó en la cola.");
}

/**
 * Deja una fila fallida lista para salir AHORA (quien llama despierta la cola y avisa). → { yaPublicada, enCurso, enlace }.
 * `limpiarAvance`: suelta también lo que Meta tuviera a medias, para que se arme con la publicación corregida.
 */
export async function reintentarFila(env, acceso, fila, { limpiarAvance = false } = {}) {
  if (fila.estado !== "error") throw new ErrorReintento("Sólo se reintenta una publicación que falló.");
  // Reintentar es la decisión de una persona: lo apuntado del envío anterior a PostPeer (la guarda contra publicar dos
  // veces) se suelta.
  const carga = leerJSON(fila.carga, {});
  // PostPeer: ANTES de volver a mandar, se pregunta qué hay en la cuenta (publicador.js, `comprobarEnPostPeer`). Lo que
  // se dio por fallido muchas veces SÍ salió, y reintentarlo lo publicaba dos veces. Si PostPeer no contesta, no se manda.
  let comprobada;
  try {
    comprobada = await comprobarEnPostPeer(env, acceso, fila);
  } catch (e) {
    throw new ErrorReintento(
      `No se pudo comprobar en PostPeer si ya había salido (${e?.message ?? e}). No se volvió a mandar, para no publicarla dos veces: ` +
      "mira el perfil y, si no está, dale otra vez a Reintentar en unos minutos.", 502,
    );
  }
  const yaEsta = comprobada?.lectura;
  if (yaEsta && yaEsta.estado !== "fallida" && yaEsta.postId) {
    const publicada = yaEsta.estado === "publicada";
    carga.postpeer = { ...(carga.postpeer ?? {}), enviadoAt: carga.postpeer?.enviadoAt ?? ahora(), desde: ahora(), estado: yaEsta.estadoPostPeer };
    carga.aviso = juntarAvisos(carga.aviso, publicada
      ? "Al reintentar se vio que ya había salido (PostPeer la tenía publicada): no se volvió a mandar."
      : "Al reintentar se vio que PostPeer ya la tenía en camino: no se volvió a mandar, se sigue esa.");
    await escribir(acceso, fila, publicada
      ? { estado: "publicada", externo_id: yaEsta.postId, contenedor_id: yaEsta.postId, enlace: yaEsta.enlace, error: null, siguiente_intento: null, publicada_at: ahora(), carga: JSON.stringify(carga) }
      : { estado: "programada", intentos: 0, error: null, siguiente_intento: null, contenedor_id: yaEsta.postId, programada_para: ahora(), carga: JSON.stringify(carga) });
    return { yaPublicada: publicada, enCurso: !publicada, enlace: yaEsta.enlace || "" };
  }
  // PostPeer: si se mandó y nunca llegó respuesta, NO se sabe si la tiene → se vuelve a mandar con LA MISMA clave
  // contra duplicados (si la tenía, PostPeer devuelve la original y no publica otra). Sólo tras un fallo CLARO
  // (PostPeer dijo que falló) va con clave nueva: con la misma devolvería ese fallo para siempre.
  // Si PostPeer la tiene como FALLIDA, con la misma clave devolvería ese fallo: va con clave nueva.
  const sinSaber = Boolean(carga.postpeer?.enviadoAt) && !fila.contenedor_id && yaEsta?.estado !== "fallida";
  delete carga.postpeer;
  if (!sinSaber) carga.reintento = (Number(carga.reintento) || 0) + 1;
  // Facebook: la persona revisó la página (el error se lo pedía), o lo comprobó `comprobarSalida`: se suelta el candado.
  delete carga.facebook;
  delete carga.facebookReenviada;
  if (limpiarAvance) {
    // Con lo que Meta tenía a medias (los hijos de un carrusel) saldría lo de ANTES de corregirla.
    delete carga.hijos;
    delete carga.tanda;
  }
  await escribir(acceso, fila, {
    estado: "programada", intentos: 0, error: null, siguiente_intento: null, contenedor_id: null,
    programada_para: ahora(), carga: JSON.stringify(carga),
  });
  return { yaPublicada: false, enCurso: false, enlace: "" };
}

/** Se comprobó que ya había salido: la cola lo dice, sin mandar nada. */
export async function marcarPublicada(acceso, fila, { externoId, enlace = "" }) {
  const carga = leerJSON(fila.carga, {});
  carga.aviso = juntarAvisos(carga.aviso, "Al reintentar se vio que ya había salido: no se volvió a mandar.");
  await escribir(acceso, fila, {
    estado: "publicada", externo_id: String(externoId), enlace: enlace || fila.enlace || "", error: null, siguiente_intento: null, publicada_at: ahora(), carga: JSON.stringify(carga),
  });
}

/**
 * ¿Salió de verdad lo que la cola da por fallido? No escribe nada.
 *   { estado: "no_salio" } · { estado: "publicada", externoId?, enlace } · { estado: "en_camino" } · { estado: "sin_saber", motivo }
 * `porPostPeer`: lo encontrado lo registra `reintentarFila`, que sigue esa misma publicación.
 */
export async function comprobarSalida(env, acceso, fila, cuenta) {
  if (fila.externo_id) return { estado: "publicada", externoId: fila.externo_id, enlace: fila.enlace ?? "" };
  const carga = leerJSON(fila.carga, {});
  const sinSaber = (motivo) => ({ estado: "sin_saber", motivo });
  try {
    if (fila.red === "tiktok" || esDePostPeer(cuenta)) {
      const l = (await comprobarEnPostPeer(env, acceso, fila))?.lectura;
      if (l?.postId && l.estado === "publicada") return { estado: "publicada", porPostPeer: true, enlace: l.enlace || "" };
      if (l?.postId && l.estado === "en-curso") return { estado: "en_camino", porPostPeer: true };
      return { estado: "no_salio" };
    }
    if (fila.red === "youtube") {
      const yt = carga.youtube ?? {};
      if (!fila.contenedor_id || !yt.tamano) return { estado: "no_salio" };
      const r = await consultarSubidaYouTube(await tokenYouTube(env, acceso, cuenta), fila.contenedor_id, yt.tamano);
      if (!r.hecho) return { estado: "no_salio" };
      const id = String(r.video?.id ?? "");
      return id ? { estado: "publicada", externoId: id, enlace: enlaceYouTube(id, yt.short) } : sinSaber("YouTube terminó la subida sin decir qué video es");
    }
    const token = await descifrarMeta(env, cuenta.token_cifrado);
    const tanda = carga.tanda;
    if (tanda?.ids?.length) return sinSaber("salió una parte de sus historias");
    if (fila.red === "facebook") {
      if (tanda?.publicando) return sinSaber("se mandó la historia y Facebook no contestó");
      if (!carga.facebook?.enviadoAt) return { estado: "no_salio" };
      const [una] = await buscarEnFacebook(env, {
        token, pagina: cuenta.externo_id, texto: textoPara(publicacionDeVariante(carga.post ?? {}, fila.variante), "facebook"), ...carga.facebook,
      });
      if (una) return { estado: "publicada", externoId: una.id, enlace: una.enlace };
      const espera = carga.facebook.tipo === "video" ? VENTANA_FB_VIDEO_MS : VENTANA_FB_FEED_MS;
      return Date.now() - Date.parse(carga.facebook.enviadoAt) < espera ? sinSaber("se mandó hace muy poco y puede tardar en aparecer en la página") : { estado: "no_salio" };
    }
    // Instagram: el contenedor dice si ya se publicó. Sin contenedor no se llegó a mandar a publicar.
    const contenedor = tanda?.publicando || fila.contenedor_id;
    if (!contenedor) return enviosDe(carga) ? sinSaber("se mandó a publicar y no quedó con qué comprobarlo") : { estado: "no_salio" };
    const c = await graph(env, token, `/${contenedor}`, { params: { fields: "status_code" } });
    if (c.status_code === "PUBLISHED") return { estado: "publicada", externoId: contenedor, enlace: "" };
    // Uno que Meta sigue procesando no se publica solo: se deja atrás y se arma otro.
    return c.status_code ? { estado: "no_salio" } : sinSaber("Instagram no dice cómo quedó");
  } catch (e) {
    return sinSaber(e instanceof ErrorYouTube ? mensajeYouTube(e) : e?.name === "ErrorMeta" ? mensajeMeta(e) : e?.message ?? String(e));
  }
}

/** Lo que Instagram no acepta y el servidor convierte antes de mandar. */
export const imagenesPorConvertir = (post, fila, cuenta) => fila.red === "instagram" && !esDePostPeer(cuenta)
  && mediosParaRed(post, "instagram", fila.variante ?? "post").some((m) => m.tipo === "imagen" && !esJPEG(m.src));

/**
 * Todo lo que se mira antes de reintentar una fila, sin escribir. `post`: como está HOY en el calendario; `hermanas`: las
 * demás filas de la publicación. → { que: "lista" | "publicada" | "en_camino" | "corregir" | "sin_saber", motivo, salida, cuenta }.
 */
export async function revisarReintento(env, acceso, { fila, post, hermanas = [] }) {
  const variante = fila.variante ?? "post";
  const viva = hermanas.find((f) => f.id !== fila.id && f.red === fila.red && (f.variante ?? "post") === variante && ["programada", "procesando", "publicada"].includes(f.estado));
  if (viva) return { que: "corregir", motivo: viva.estado === "publicada" ? "ya salió después de ese fallo: no se repite" : "ya está otra vez en la cola" };
  const cuenta = fila.cuenta_id ? await acceso.leerUno("cuentas_sociales", { id: fila.cuenta_id }) : null;
  if (!cuenta || (fila.red === "tiktok" ? !esDePostPeer(cuenta) : !esDePostPeer(cuenta) && !cuenta.token_cifrado)) {
    return { que: "corregir", motivo: `la cuenta de ${nombreRed(fila.red)} ya no está conectada (Ajustes → Integraciones)` };
  }
  // Primero, si salió: corregir algo que ya está publicado no serviría de nada.
  const salida = await comprobarSalida(env, acceso, fila, cuenta);
  if (salida.estado !== "no_salio") return { que: salida.estado, motivo: salida.motivo ?? "", salida, cuenta };
  if (post.asistida) return { que: "corregir", motivo: "está marcada para publicarla a mano desde el teléfono", cuenta };
  if (variante === "historia" && !conHistoria(post)) return { que: "corregir", motivo: "ya no lleva historia", cuenta };
  const { errores } = revisarPublicacion(publicacionDeVariante(post, variante), [fila.red]);
  if (errores.length) return { que: "corregir", motivo: errores.join(" "), cuenta };
  return { que: "lista", motivo: "", cuenta };
}
