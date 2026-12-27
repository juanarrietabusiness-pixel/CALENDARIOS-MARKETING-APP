// ============================================================
// CÓMO SE HACE cada pieza (puro; entrega 4 de docs/auditoria-plataforma-2026-12.md)
//
// La publicación no decía qué tipo de video era ni con qué estilo: se decidía al producirla y se perdía. Ahora lo lleva
// escrito desde el plan: `post.produccion = { como, estiloId }`.
//   · como: ugc (lo graba una persona), codigo (animado: lo arma Claude con código) o ia (escenas hechas con IA).
//   · estiloId: el estilo de la marca que le toca (src/lib/estilosMarca.js) o uno de fábrica.
// `rostro: true` sigue siendo la verdad de un UGC (lo lee todo lo de antes): `produccionDe` los reconcilia.
// ============================================================

export const COMOS = Object.freeze({
  ugc: { nombre: "Lo grabo yo", corto: "Lo grabas tú", ayuda: "Te escribimos el guion y tú lo grabas con el teléfono." },
  codigo: { nombre: "Animado", corto: "Animado", ayuda: "Lo arma tu Claude con tus fotos, tus colores y texto en movimiento." },
  ia: { nombre: "Escenas con IA", corto: "Con IA", ayuda: "Escenas de video creadas con IA. Gasta créditos." },
});
export const IDS_COMO = Object.freeze(Object.keys(COMOS));
const ID_ESTILO = /^(em|ef|kit:plantilla|kit:ev|kit:ee)-[\w-]{1,60}$/;

/** Lo guardado, limpio: { como?, estiloId? } o null. Pura. */
export function limpiarProduccion(x) {
  if (!x || typeof x !== "object") return null;
  const como = IDS_COMO.includes(x.como) ? x.como : "";
  const estiloId = ID_ESTILO.test(String(x.estiloId ?? "")) ? String(x.estiloId) : "";
  return como || estiloId ? { ...(como ? { como } : {}), ...(estiloId ? { estiloId } : {}) } : null;
}

/** Cómo se hace una publicación: { como, estiloId } (vacíos si no se decidió). Sólo un reel tiene «como». Pura. */
export function produccionDe(post) {
  const p = limpiarProduccion(post?.produccion) ?? {};
  const como = post?.format !== "reel" ? "" : post.rostro ? "ugc" : p.como === "ugc" ? "" : p.como ?? "";
  return { como, estiloId: p.estiloId ?? "" };
}

/** Los cambios que deja una publicación al decidir cómo se hace: `rostro` y `produccion` van siempre juntos. Pura. */
export function conComo(post, como) {
  const limpio = limpiarProduccion({ ...(post?.produccion ?? {}), como });
  return { rostro: como === "ugc" ? true : undefined, produccion: limpio ?? undefined };
}

/** El tipo de pieza del catálogo de estilos (PIEZAS_ESTILO) de una publicación, o "" si no lleva estilo. Pura. */
export function piezaDePost(post) {
  if (post?.format === "reel") return { ugc: "grabado", ia: "reel-ia" }[produccionDe(post).como] ?? "video-animado";
  if (post?.format === "historia" || post?.format === "carrusel") return post.format;
  if (post?.format === "post") return post.pauta ? "anuncio" : "post";
  return "";
}
