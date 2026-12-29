// ============================================================
// Con qué motor se hace un VIDEO: el recomendado o uno para todo (puro: el Worker, la pantalla y el MCP)
//
// Decisión de la agencia (29-12-2026): el calendario sugiere, no manda. Hay dos maneras, en Ajustes → IA:
//
//   · Recomendado (de partida)   el calendario sugiere un motor según el video: MiniMax H3 para el producto y los
//                                clips; Muse Video 2 para alguien que habla y para lo largo.
//   · Un solo motor para todo    el que escoja la persona sale puesto en todas partes (reel, producto, mejorar,
//                                recrear, a mano y por Claude).
//
// Un cliente puede tener lo suyo en su kit (`kit.modelos.video`): un motor, o «recomendado» para salirse del motor
// único de la agencia. Y ANTES de crear siempre se puede cambiar: eso vale sólo para ese video.
//
// Si el motor escogido no puede con ESE video (no fija la imagen final, no sigue un video, no llega a la duración), no
// se cambia a escondidas: `porQueNo` da el motivo y `avisoDeMotor` la frase que se enseña con el costo.
// ============================================================

import { MODELOS, modeloPorId, porPrecio } from "./estudioCatalogo.js";

/** Lo que guarda el kit de un cliente que quiere la recomendación aunque la agencia tenga un motor para todo. */
export const RECOMENDADO = "recomendado";

/** Los que el calendario recomienda, en orden: el de producto y clips, y el de quien habla y lo largo. */
export const RECOMENDADOS_VIDEO = Object.freeze(["minimax-h3-kie", "muse-video-2-kie"]);
const PORQUE = Object.freeze({
  "minimax-h3-kie": "cuida el producto y la cara, y cuesta poco",
  "muse-video-2-kie": "habla bien en español y es el que llega a 30 s",
});
export const porqueDe = (id) => PORQUE[id] ?? "";

/** El nombre sin el proveedor ni la coletilla («MiniMax H3 (Kie)» → «MiniMax H3»). Pura. */
export const nombreCorto = (m) => String(m?.nombre ?? "").replace(/ \(Kie\)/, "").replace(/ · hasta .*$/, "").trim();

/** ¿Vale como motor para todo? De video, de verdad, sin pausa y que no exija un video de referencia. Pura. */
export function motorValido(id) {
  const m = id ? modeloPorId(id) : null;
  return Boolean(m && m.tipo === "video" && m.motor !== "prueba" && !m.enPausa && !m.necesitaVideo);
}

/** El motor escogido para un cliente («» = el recomendado): lo suyo manda sobre lo de la agencia. Pura. */
export function motorEfectivo(delCliente, deAgencia) {
  if (delCliente === RECOMENDADO) return "";
  if (motorValido(delCliente)) return delCliente;
  return motorValido(deAgencia) ? deAgencia : "";
}

/** Los que se pueden escoger para todo, con llave: los recomendados primero y los demás del más barato al más caro. Pura. */
export function motoresParaTodo(activos = {}) {
  const lista = porPrecio(MODELOS.filter((m) => motorValido(m.id) && activos[m.motor]), activos);
  const primero = RECOMENDADOS_VIDEO.map((id) => lista.find((m) => m.id === id)).filter(Boolean);
  return [...primero, ...lista.filter((m) => !primero.includes(m))];
}

const masLargo = (m) => Math.max(0, ...(m?.ajustes?.duration?.valores ?? []).map(Number).filter(Number.isFinite));

/**
 * Por qué ese motor NO puede con este video, en palabras («» si puede). `necesita`: { inicial, final, soloFinal,
 * video, referencias, segundos }. Pura.
 */
export function porQueNo(id, necesita = {}, activos = null) {
  const m = modeloPorId(id);
  if (!m) return "ya no se ofrece";
  if (m.enPausa) return "está en pausa";
  if (activos && m.motor !== "prueba" && !activos[m.motor]) return "no tiene llave";
  if (necesita.inicial && !m.inicial) return "no parte de una imagen inicial";
  if (necesita.final && !m.final) return "no fija la imagen final";
  if (necesita.soloFinal && !m.soloFinal) return "no puede terminar en una imagen dada sin una inicial";
  if (necesita.video && !m.video) return "no sigue un video de referencia";
  if (necesita.referencias > (m.referencias ?? 0)) return m.referencias ? `sólo lleva ${m.referencias} fotos de referencia` : "no lleva fotos de referencia";
  if (necesita.segundos > masLargo(m)) return `hace hasta ${masLargo(m)} s`;
  return "";
}

/** La frase de que el motor escogido no pudo y con cuál va («» si no hay nada que avisar). Pura. */
export function avisoDeMotor(motor, usado, necesita = {}, activos = null) {
  if (!motor || !usado || usado.id === motor) return "";
  return `Tu motor para todo es ${nombreCorto(modeloPorId(motor)) || motor}, pero ${porQueNo(motor, necesita, activos) || "no sirve para este video"}: esta vez va con ${nombreCorto(usado)}.`;
}

/**
 * El motor para un video suelto (el de `crear_en_estudio`): el escogido si puede; si no, el primero recomendado que
 * pueda y, detrás, el más barato. → { modelo | null, aviso }. Pura.
 */
export function motorPara(activos = {}, motor = "", necesita = {}) {
  if (motor && !porQueNo(motor, necesita, activos)) return { modelo: modeloPorId(motor), aviso: "" };
  const modelo = motoresParaTodo(activos).find((m) => !porQueNo(m.id, necesita, activos)) ?? null;
  return { modelo, aviso: avisoDeMotor(motor, modelo, necesita, activos) };
}
