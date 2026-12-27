// ============================================================
// Cómo se LLAMA cada tipo de video, en un solo sitio (C7 de docs/auditoria-plataforma-2026-12.md)
//
// El mismo video se llamaba «Por planos», «Con guion por planos», «Reel por planos con IA» y «Escenas con IA» según la
// pantalla. Las claves son las de FlujoReel; quien pinte uno lo toma de aquí.
// ============================================================

export const TIPOS_DE_VIDEO = Object.freeze({
  guion: { nombre: "Escenas con IA", detalle: "La idea, el storyboard, el video y el montaje con voz, texto y logo" },
  clip: { nombre: "Clip rápido", detalle: "Una frase, un clip: anima una foto o una escena corta" },
  producto: { nombre: "Del producto", detalle: "10–15 s que terminan en su foto real y el logo" },
  animado: { nombre: "Video animado", detalle: "Escenas dibujadas, una locución y subtítulos: 30 s a 2 min" },
  cancion: { nombre: "Con tu canción", detalle: "Tu canción ya grabada con su letra sincronizada" },
  grabado: { nombre: "Grabado por una persona", detalle: "Alguien lo graba con el teléfono, con su guion" },
});

/** [[id, nombre, detalle], …] de los que se pidan. Pura. */
export const tiposDeVideo = (ids) => ids.map((id) => [id, TIPOS_DE_VIDEO[id].nombre, TIPOS_DE_VIDEO[id].detalle]);
