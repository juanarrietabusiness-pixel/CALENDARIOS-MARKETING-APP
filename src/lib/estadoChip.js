// ============================================================
// Qué dice de un vistazo el chip de una publicación en el mes (puro)
//
// Antes, un punto de color y una barrita: no se distinguía lo que tenía
// contenido subido de lo que era sólo una idea, ni lo aprobado de lo
// programado o lo publicado. Ahora:
//   · con contenido, su MINIATURA; sin él, borde punteado (es una idea);
//   · UN icono de estado, el más importante que le toque (lo que falló
//     manda sobre todo: es lo que hay que arreglar);
//   · la barrita de avance, sólo en las ideas, que es donde dice algo.
// La leyenda de debajo del mes sale de `ESTADOS_CHIP`: un sitio.
// ============================================================

import { mediosDe } from "./publicacion.js";

// La copia reducida de la miniatura (~480 px): lo que PINTA el chip (MonthGrid). `miniaturaDe` sigue dando el original:
// lo guardan otros (lo que está en pauta) y lo comparan con lo de la publicación.
import { reducida } from "./reducida.js";
export { reducida };
import { porProducir } from "./aprobacion.js";

/** Cada estado, con su icono (de Icon.jsx) y su nombre. En orden de la leyenda. */
export const ESTADOS_CHIP = Object.freeze({
  fallo: { etiqueta: "No se publicó", icono: "alert" },
  publicada: { etiqueta: "Publicada", icono: "check" },
  programada: { etiqueta: "Programada", icono: "clock" },
  cambios: { etiqueta: "El cliente pidió cambios", icono: "pencil" },
  aprobada: { etiqueta: "Aprobada", icono: "thumbsUp" },
  "idea-aprobada": { etiqueta: "Idea aprobada, falta la pieza", icono: "bulb" },
  pendiente: { etiqueta: "Pendiente de aprobar", icono: null },
});

/**
 * El estado que se enseña. `enCola` es lo de `resumenCola()` (o null).
 * La cola va primero: lo que salió o falló en redes es un hecho, y el
 * `status` del calendario puede ir por detrás.
 */
export function estadoDelChip(post, enCola = null) {
  if (enCola?.estado === "error") return "fallo";
  if (post?.status === "published" || enCola?.estado === "publicada") return "publicada";
  if (enCola?.estado === "programada") return "programada";
  if (post?.status === "rejected") return "cambios";
  if (post?.status === "approved") return porProducir(post) ? "idea-aprobada" : "aprobada";
  return "pendiente";
}

/**
 * ¿Va a pauta? La MISMA regla que `vaAPauta` de lib/pauta.js (un test lo compara), en una línea: aquel arrastra la
 * regla del anuncio y el estudio de mercado, y esto va en la carga inicial.
 */
export const enPauta = (post) => Boolean(post?.pauta) && typeof post.pauta === "object" && !Array.isArray(post.pauta);

/**
 * La miniatura del chip: la primera imagen o, de un video, su portada.
 * Un video sin portada da `{ video: true }` sin imagen: se pinta su icono.
 * null si no tiene nada subido (es una idea).
 */
export function miniaturaDe(post) {
  const medios = mediosDe(post);
  if (!medios.length) return null;
  const imagen = medios.find((m) => m.tipo === "imagen");
  if (imagen) return { src: imagen.src, video: false };
  const portada = typeof post?.portada === "string" ? post.portada : post?.portada?.src;
  return { src: portada || null, video: true };
}

/**
 * Lo que se PINTA de una publicación en el mes: { src, video } con la copia ligera, o null si no tiene nada subido. De un
 * video sin portada, el cuadro nítido que saca el servidor (`?mini=1` de su propia ruta, worker/lib/estudio/miniaturas.js):
 * mientras no exista contesta 404 y la pantalla deja su icono.
 */
export function vistaDelChip(post) {
  const m = miniaturaDe(post);
  if (!m) return null;
  return { src: reducida(m.src ?? mediosDe(post)[0].src), video: m.video };
}

/** Lo que se está mirando en el mes: todo, sólo el feed o sólo las historias. */
export const TIPOS_DEL_MES = Object.freeze([["todo", "Todo"], ["feed", "Sólo feed"], ["historias", "Sólo historias"]]);
export const esDelTipo = (post, tipo) => tipo === "todo" || (tipo === "historias") === (post?.format === "historia");
