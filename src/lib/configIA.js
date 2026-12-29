// ============================================================
// La IA del espacio, vista desde el navegador (puro)
//
// El navegador no elige el modelo: muestra lo que eligió el
// administrador y le deja cambiarlo en Ajustes. Lo que se manda al
// servidor es «sonnet»/«opus»/«haiku» y un nivel; el id del modelo lo decide el
// servidor, que es quien sabe qué tiene la cuenta.
// ============================================================

export const MODELOS_IA = Object.freeze([
  { id: "sonnet", nombre: "Sonnet 5", nota: "Recomendado. Excelente para guiones y copies." },
  { id: "opus", nombre: "Opus", nota: "El más potente de tu cuenta. Más lento y unas 2,5 veces más caro." },
  { id: "haiku", nombre: "Haiku 4.5", nota: "El más barato: la mitad que Sonnet y muy rápido. Para ideas y textos cortos; en guiones largos y en el asistente se nota la diferencia." },
]);

/** Lo que se elige por función: los de Anthropic y los dos de Meta. */
export const MODELOS_FUNCION = Object.freeze([
  ...MODELOS_IA,
  { id: "muse-contribuidor", nombre: "Muse Spark Contributor (Meta)", nota: "El más barato con diferencia (≈ 0,10 $ / 0,20 $ por millón de tokens). A cambio, Meta puede usar lo que se le manda para entrenar sus modelos, y no está en todas las regiones: si Meta lo rechaza, escribe Sonnet." },
  { id: "muse", nombre: "Muse Spark 1.3 (Meta)", nota: "El de Meta sin entrenar con tus datos. Lee imagen, video y PDF; ≈ 1,25 $ / 4,25 $ por millón de tokens." },
]);

/** Cada función de la IA de texto, con lo que abarca. Las claves son las del servidor (FUNCIONES_IA). */
export const FUNCIONES_IA = Object.freeze([
  { id: "redaccion", nombre: "Redacción", nota: "Ideas del mes, descripciones y captions" },
  { id: "guiones", nombre: "Guiones", nota: "Guiones de reels y videos, y la música que propone el director musical" },
  { id: "lectura", nombre: "Escribir mirando el contenido", nota: "Lo que la IA escribe a partir de las imágenes subidas" },
  { id: "asistente", nombre: "Asistente y director creativo", nota: "El chat y el diseño de cada pieza (el lote, el mes, el post, los carruseles): el mismo modelo en todo. Mejor con Opus o Sonnet alto (con Meta no hay búsqueda web)" },
  { id: "prompts", nombre: "Escenas de imagen", nota: "«Otra versión distinta» del visor y la mejora corta de un video" },
  { id: "analisis", nombre: "Análisis", nota: "Informes, auditorías, cerebro y ADN de marca" },
]);

/** Quién hace las imágenes de la aplicación (adaptar a 4:5 o 9:16). */
export const MOTORES_IMAGEN = Object.freeze([
  { id: "auto", nombre: "Automático", nota: "Muse Image si hay llave de Meta (≈ 0,01 $); si no, Nano Banana (≈ 0,04 $)." },
  { id: "meta", nombre: "Muse Image (Meta)", nota: "≈ 0,01 $ por imagen. Si Meta falla, la hace Nano Banana." },
  { id: "gemini", nombre: "Nano Banana (Google)", nota: "≈ 0,04 $ por imagen." },
]);

/** Quién VE los videos: el análisis del asistente y las referencias de la competencia. */
export const MOTORES_VIDEO = Object.freeze([
  { id: "gemini", nombre: "Gemini (Google, de pago)", llave: "GOOGLE_AI_KEY", nota: "Ve y oye el video entero: transcripción, escenas y estructura. Se cobra por tokens (unos céntimos por video)." },
  { id: "gemini-gratis", nombre: "Gemini (llave gratuita)", llave: "GOOGLE_AI_KEY_GRATIS", nota: "Lo mismo, con una llave de Google AI Studio SIN facturación: no se cobra. A cambio, Google puede usar lo que se le manda para mejorar sus productos, y tiene topes por minuto y por día: si se pasa, avisa." },
  { id: "meta", nombre: "Muse Spark (Meta)", llave: "META_API_KEY", nota: "Por si no queda crédito en Google: mira fotogramas del video (los saca tu navegador), sin el audio. Sirve para la estructura y lo que se ve; no transcribe." },
]);

export const NIVELES_IA = Object.freeze([
  { id: "bajo", nombre: "Bajo", nota: "Responde casi directo. El más rápido y barato." },
  { id: "medio", nombre: "Medio", nota: "Planifica la estructura antes de escribir." },
  { id: "alto", nombre: "Alto", nota: "Recomendado. Cuida gancho, ritmo, tono y las reglas del ADN." },
  { id: "maximo", nombre: "Máximo", nota: "Revisa a fondo. Para campañas clave: más lento y más caro." },
]);

export const CONFIG_IA_POR_DEFECTO = Object.freeze({
  ia_modelo: "sonnet",
  ia_razonamiento: "alto",
  ia_razonamiento_chat: null,
  ia_modelos: {},
  presupuesto_usd: 30,
  al_limite: "avisar",
  // «Crear imágenes sin preguntar»: el tope por pedido (0 = apagado; src/lib/sinPreguntar.js).
  sin_preguntar_usd: 0,
  // El motor de los videos: null = el recomendado; un id = uno para todo (src/lib/motorDeVideo.js).
  motor_video: null,
});

/** Qué pasa al llegar al presupuesto del mes. */
export const ACCIONES_LIMITE = Object.freeze([
  { id: "avisar", nombre: "Sólo avisar", nota: "La IA sigue igual; el medidor se pone en rojo." },
  { id: "bajar", nombre: "Bajar a nivel Bajo", nota: "Sigue funcionando con Sonnet en nivel Bajo, el más barato." },
  { id: "detener", nombre: "Detener la IA", nota: "Nada de IA (texto, imágenes ni video) hasta el mes siguiente o hasta subir el presupuesto." },
]);

/** Lo que redacción y guiones escriben por defecto en cuanto hay llave de Meta (el servidor: MUSE_POR_DEFECTO_EN). */
const MUSE_POR_DEFECTO_EN = ["redaccion", "guiones"];

/**
 * El modelo que usa DE VERDAD una función: el suyo, o con llave de Meta Muse Spark Contributor en redacción y guiones,
 * o el general (que puede ser de Meta). La misma regla que `modeloParaHueco` del servidor; `config.meta` lo manda el
 * servidor con los ajustes.
 */
export function modeloDeFuncion(config, hueco) {
  const c = { ...CONFIG_IA_POR_DEFECTO, ...(config ?? {}) };
  const propio = c.ia_modelos?.[hueco];
  if (propio) return propio;
  if (c.meta && MUSE_POR_DEFECTO_EN.includes(hueco)) return "muse-contribuidor";
  return c.ia_modelo;
}

/** Nombre corto de un modelo para una etiqueta. */
export const nombreCortoModelo = (id) => (MODELOS_FUNCION.find((m) => m.id === id)?.nombre ?? "Sonnet 5").replace(/ \(Meta\)$/, "");

/**
 * «Muse Spark Contributor · Alto». Antes decía siempre el modelo GENERAL de Anthropic, aunque la función escribiera con
 * Muse: la agencia veía «Sonnet 5» sin usar Claude. Con `para: "chat"`, el del asistente y su nivel.
 */
export function etiquetaIA(config, { para = "texto" } = {}) {
  const c = { ...CONFIG_IA_POR_DEFECTO, ...(config ?? {}) };
  const modelo = nombreCortoModelo(modeloDeFuncion(c, para === "chat" ? "asistente" : "redaccion"));
  const idNivel = para === "chat" && c.ia_razonamiento_chat ? c.ia_razonamiento_chat : c.ia_razonamiento;
  const nivel = NIVELES_IA.find((n) => n.id === idNivel)?.nombre ?? "Alto";
  return `${modelo} · ${nivel}`;
}

/** Dólares con los decimales que hacen falta para que un centavo se vea: «$0.043», «$12.40». */
export function formatoUSD(n) {
  const v = Number(n) || 0;
  // Tres decimales sólo si hacen falta: «$0.043», pero «$0.60» y no «$0.600».
  const centavos = v * 100;
  const conMilesimas = v > 0 && v < 1 && Math.abs(centavos - Math.round(centavos)) > 1e-9;
  return `$${conMilesimas ? v.toFixed(3) : v.toFixed(2)}`;
}
