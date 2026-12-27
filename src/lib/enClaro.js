// ============================================================
// Los avisos, en palabras de quien vende y no de quien programa (modo negocio; puro)
//
// Al servidor le falta una llave, a Meta le caducó un permiso… A la agencia se le dice tal cual, porque lo arregla ella.
// Un negocio no puede: se le dice qué hacer. `pedir` (db.js) pasa por aquí todo error; el texto de antes queda en
// `e.tecnico` para el diagnóstico.
// ============================================================

/** Lo que delata un fallo de la CONFIGURACIÓN del servidor: nada que un negocio pueda arreglar. */
const DE_CONFIGURACION = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z]\b|en el (Worker|servidor)\b|llaves? de |sin llave|falta la llave|wrangler|Cloudflare|D1_|SQLITE/i;
/** Fallos sin nombre: lo que devuelve la red o el borde. */
const SIN_NOMBRE = /falló con estado|Failed to fetch|NetworkError|Load failed|is not a function|undefined|Unexpected token/i;

export const NO_ES_TUYO = "Ahora no se pudo. No es por algo que hayas hecho: prueba en unos minutos y, si sigue igual, escríbenos.";

/** El texto para un negocio. Pura. */
export function enClaro(texto) {
  const t = String(texto ?? "").trim();
  if (!t || SIN_NOMBRE.test(t)) return NO_ES_TUYO;
  if (DE_CONFIGURACION.test(t)) return NO_ES_TUYO;
  return t
    .replace(/(El administrador lo conecta|Pide al administrador que lo conecte|Conéctal[oa]s?|conéctal[oa]s?|Asígnalas?|asígnalas?) en Ajustes → Integraciones/g, "Conecta tus redes en Ajustes → Tus redes")
    .replace(/Ajustes → Integraciones( → [A-Z][\w ]+)?/g, "Ajustes → Tus redes")
    .replace(/\b[Ee]ste cliente no tiene\b/g, (m) => (m[0] === "E" ? "No tienes" : "no tienes"))
    .replace(/\bdel cliente\b/g, "tuyo")
    .replace(/\bel token de Meta\b/gi, "el permiso de Facebook")
    .replace(/\bMeta\b(?! Ads)/g, "Facebook e Instagram");
}
