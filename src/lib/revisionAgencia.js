// ============================================================
// La revisión de la AGENCIA por su enlace: qué deja en cada publicación (puro)
//
// Quien lleva la agencia abre el mes en la misma página del cliente, con otro testigo, y responde igual. Lo que responde
// NO es del cliente: no va a `approvals`, no programa nada, no avisa ni enseña al cerebro. Queda en la publicación:
//
//   post.revisionAgencia = { estado: "aprobado" | "cambios", texto, por, at, huella }
//
//   · «cambios» en una que el cliente no ha respondido ni está en la cola: además, la corrección de siempre de la agencia
//     (`correccionDeLaAgencia`): Claude la lee en ver_calendario y el panel la enseña con «Cambio realizado».
//   · En una que el cliente ya respondió, o en la cola, SÓLO la marca: su respuesta y su programación no se tocan (y se dice).
//   · Si la publicación cambió después de responder (su texto, sus archivos, su día en el panel), vuelve a salir por revisar.
// ============================================================

import { mediosDe } from "./publicacion.js";
import { correccionDeLaAgencia, pedirAprobacion, huellaPieza } from "./aprobacion.js";

const SIN_TEXTO = "Pidió un cambio en la revisión, sin decir cuál: pregúntale.";

/** ¿Cambió la publicación después de que la agencia la revisara? Pura. */
export function cambioTrasRevisar(post) {
  const r = post?.revisionAgencia;
  if (!r?.at) return false;
  return [post.actualizadaAt, post.mediosCambiadosAt].some((t) => t && t > r.at) || (Boolean(r.huella) && r.huella !== huellaPieza(post));
}

/** La publicación con la respuesta de la agencia. `intacta`: respondida por el cliente o en la cola, sólo la marca. Pura. */
export function conRevisionDeAgencia(post, { estado, texto = "", por = "", ahora, intacta = false }) {
  if (!post || post.status === "published") return post;
  const nota = String(texto ?? "").trim().slice(0, 1000);
  let base = post;
  if (!intacta && estado === "cambios") base = correccionDeLaAgencia(post, nota || SIN_TEXTO, ahora);
  // Aprobarla quita la corrección que la agencia misma dejó antes; la del CLIENTE, nunca.
  else if (!intacta && post.correccionInterna) base = pedirAprobacion(post, ahora, post.aprobacion || "pieza");
  return { ...base, revisionAgencia: { estado, texto: estado === "cambios" ? nota || SIN_TEXTO : nota, por: String(por ?? "").slice(0, 120), at: ahora, huella: huellaPieza(base) } };
}

/** Lo que la página pinta como respuesta de esta publicación, o null si está por revisar. Pura. */
export function respuestaDeAgencia(post) {
  // Lo que ya salió no está por revisar.
  if (post?.status === "published") return { tipo: null, estado: "aprobado", comentario: "", revisor: "", timestamp: "", suggestedDescripcion: null, suggestedGuion: null };
  const r = post?.revisionAgencia;
  if (r?.estado) {
    // Aprobada y luego cambiada: hay que verla otra vez.
    if (r.estado === "aprobado" && cambioTrasRevisar(post)) return null;
    return { tipo: null, estado: r.estado, comentario: r.texto || "", revisor: r.por || "", timestamp: r.at, suggestedDescripcion: null, suggestedGuion: null };
  }
  // La corrección que dejó en la aplicación (Ver el mes → Feed), sin pasar por el enlace.
  if (post?.correccionInterna && post.cambiosPedidos) {
    return { tipo: null, estado: "cambios", comentario: post.cambiosPedidos, revisor: "", timestamp: post.cambiosAt || "", suggestedDescripcion: null, suggestedGuion: null };
  }
  return null;
}

/**
 * Lo que aprueba un «sí» al mes entero (Telegram): lo que falta por revisar y lo corregido después de pedir un cambio.
 * Lo que tiene un cambio pedido y sin hacer, no. → { piezas: [{ id, fecha, formato, titulo, conPieza }], conCambios }. Pura.
 */
export function porAprobarDelMes(days = []) {
  const piezas = [];
  let conCambios = 0;
  for (const d of days ?? []) for (const p of d?.posts ?? []) {
    if (!p || p.status === "published") continue;
    const r = respuestaDeAgencia(p);
    if (r?.estado === "aprobado") continue;
    if (r && !cambioTrasRevisar(p)) { conCambios += 1; continue; }
    piezas.push({ id: p.id, fecha: String(d.date ?? ""), formato: p.format ?? "post", titulo: String(p.title || p.idea || "Sin título").replace(/\s+/g, " ").slice(0, 70), conPieza: mediosDe(p).length > 0 });
  }
  return { piezas, conCambios };
}

/** Lo que identifica esa versión: si cambia el texto, un archivo, el día o la hora de una pieza, ya no es la que se enseñó. Pura. */
export function versionDelMes(days = []) {
  const ids = new Set(porAprobarDelMes(days).piezas.map((p) => p.id));
  return (days ?? []).flatMap((d) => (d?.posts ?? []).filter((p) => ids.has(p?.id)).map((p) => [
    p.id, d.date, p.publishTime ?? "", p.format ?? "", p.title ?? "", p.idea ?? "", huellaPieza(p), mediosDe(p).map((m) => m.src),
  ]));
}

/** Cómo va la revisión de la agencia en un mes → { total, aprobadas, cambios, corregidas, faltan }. Lo publicado no cuenta. Pura. */
export function resumenDeRevision(days = []) {
  const r = { total: 0, aprobadas: 0, cambios: 0, corregidas: 0, faltan: 0 };
  for (const d of days ?? []) for (const p of d?.posts ?? []) {
    if (!p || p.status === "published") continue;
    r.total += 1;
    const x = respuestaDeAgencia(p);
    if (!x) r.faltan += 1;
    else if (x.estado === "aprobado") r.aprobadas += 1;
    else if (cambioTrasRevisar(p)) r.corregidas += 1;
    else r.cambios += 1;
  }
  return r;
}
