// ============================================================
// Borrar de la red lo que ya se publicó (puro: lo usan la pantalla y el Worker)
//
// Cada fila de la cola es UNA red. Lo que se puede hacer con una publicada
// depende de la red y de por dónde salió:
//
//   · Instagram por Meta  → se borra DE VERDAD desde la app (DELETE /<id> de
//                           la API de Instagram, con `instagram_manage_contents`).
//   · TikTok              → TikTok no documenta ninguna llamada para borrar
//                           (dic-2026): se ABRE el video, o el perfil, para
//                           borrarlo en su app.
//   · Instagram por PostPeer → lo mismo que TikTok: no hay token de Meta de
//                           esa cuenta con qué borrar.
//
// Facebook y YouTube no entran: no se pidió.
// ============================================================

/**
 * Cómo se borra una fila de la cola (la que ve el navegador, `filaPublica`):
 * "api" (desde la app), "abrir" (en la app de la red) o null (nada que hacer).
 */
export function formaDeBorrar(fila) {
  if (!fila || fila.estado !== "publicada") return null;
  if (fila.red === "instagram") return fila.viaPostPeer ? "abrir" : "api";
  if (fila.red === "tiktok") return "abrir";
  return null;
}

/** El enlace que se abre para borrarla a mano: el del video, y si no se tiene, el perfil de la cuenta. */
export function enlaceParaBorrar(fila) {
  if (/^https:\/\//.test(fila?.enlace ?? "")) return fila.enlace;
  const usuario = String(fila?.perfil ?? "").replace(/^@/, "").trim();
  if (!usuario) return "";
  if (fila.red === "tiktok") return `https://www.tiktok.com/@${encodeURIComponent(usuario)}`;
  if (fila.red === "instagram") return `https://www.instagram.com/${encodeURIComponent(usuario)}/`;
  return "";
}

/**
 * Los ids de Instagram que hay que borrar para quitar esa pieza: el de la
 * publicación, o los de cada historia de la tanda (una fila de historias
 * publica varias). Sin los que no se supieron («desconocida»: se perdió la
 * respuesta) ni los que ya se borraron.
 */
export function idsInstagram(fila, carga = {}) {
  const yaBorrados = new Set(carga?.borrada?.ids ?? []);
  const deTanda = (fila?.variante ?? "post") === "historia" && Array.isArray(carga?.tanda?.ids) ? carga.tanda.ids : null;
  const ids = deTanda ?? [fila?.externo_id];
  return [...new Set(ids.map((x) => String(x ?? "")).filter((x) => /^\d+$/.test(x) && !yaBorrados.has(x)))];
}
