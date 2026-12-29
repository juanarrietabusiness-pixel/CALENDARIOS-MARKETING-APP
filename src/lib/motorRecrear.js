// ============================================================
// Qué motor conviene para recrear un video, y por qué (puro)
//
// La IA no escoge el modelo: con lo que el análisis ya sabe (cuánto dura la
// referencia) y el modo, una REGLA recorre una lista de preferencia y se queda
// con el primero que TIENE LLAVE y admite lo que hace falta. Así no puede
// proponer un modelo que no existe o que está sin llave. La frase de «por qué»
// es fija por modelo: dice lo que el modelo hace de verdad (su catálogo).
//
//   mismo     editar el MISMO video con nuestro producto: hace falta un modelo
//             que reciba el video de referencia (`video`).
//   version   un video NUEVO que transmita lo mismo: el que llegue a la duración
//             de la referencia, con referencias para las fotos del producto.
// ============================================================

import { modeloPorId } from "./estudioCatalogo";
import { porQueNo, avisoDeMotor } from "./motorDeVideo";

// Lo recomendado por la agencia (29-12-2026): MiniMax H3 y, para lo largo, Muse Video 2. Kling queda detrás, para
// escogerlo a mano. Omni 1.2 (el único cuyo pedido con video se comprobó contra Kie) está en pausa: si vuelve, edita él.
const PREFERENCIA = Object.freeze({
  mismo: [
    ["gemini-omni-1-2-kie", "Gemini Omni 1.2 edita el video original (hasta 15 s): conserva el escenario, la cámara y la música, y cambia sólo lo que se le pide."],
    ["minimax-h3-kie", "MiniMax H3 sigue el video de referencia (hasta 15 s) con las fotos del producto, que cuida bien."],
    ["muse-video-2-kie", "Muse Video 2 sigue el video de referencia y es el que llega a 30 s, con las fotos del producto (en 720p)."],
    ["gemini-omni-video-kie", "Gemini Omni en calidad alta: edita el video original conservando el escenario, con la física más creíble."],
    ["wan-3-kie", "Wan 3.0 sigue el video de referencia a 1080p."],
    ["kling-3-omni-kie", "Kling 3.0 Omni sigue el video de referencia con las fotos del producto, con voz y labios en español."],
    ["gemini-omni-kie", "Gemini Omni edita el video original: conserva el escenario, la cámara y la música, y cambia sólo lo que se le pide."],
  ],
  version: [
    ["minimax-h3-kie", "MiniMax H3: hasta 15 s con las fotos del producto, que cuida bien, y cuesta poco."],
    ["muse-video-2-kie", "Muse Video 2 hace hasta 30 s en un solo pedido, con voz en español y las fotos del producto de referencia (en 720p)."],
    ["gemini-omni-video-kie", "Gemini Omni en calidad alta: hasta 10 s con la física más creíble y las fotos del producto."],
    ["wan-3-kie", "Wan 3.0: 1080p con las fotos del producto de referencia."],
    ["kling-3-omni-kie", "Kling 3.0 Omni hace hasta 15 s con varios planos, voz y labios en español y las fotos del producto."],
    ["gemini-omni-1-2-kie", "Gemini Omni 1.2: hasta 15 s con varios planos y las fotos del producto."],
    ["gemini-omni-kie", "Gemini Omni: hasta 10 s con varios planos y las fotos del producto."],
  ],
});

const disponible = (m, activos) => Boolean(m) && !m.enPausa && (m.motor === "prueba" || activos[m.motor]);
const duraciones = (m) => (m?.ajustes?.duration?.valores ?? []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);

/** La duración que admite el modelo más cercana a la que se quiere (la primera que llega; si ninguna, la más larga). Pura. */
export function duracionAdmitida(modelo, segundos = 10) {
  const lista = duraciones(modelo);
  if (!lista.length) return 0;
  const quiero = Math.max(1, Math.round(Number(segundos) || 10));
  return lista.find((d) => d >= quiero) ?? lista.at(-1);
}

/**
 * El motor para recrear: `{ modelo, segundos, porque, aviso }` o null si no hay ninguno con llave que sirva.
 * `activos`: { motor: bool }; `segundos`: lo que dura la referencia (del análisis); `motor`: el motor para
 * todo (lib/motorDeVideo.js), que va si puede con esto; si no, `aviso` dice por qué va otro. Pura.
 */
export function motorParaRecrear(activos = {}, { modo = "version", segundos = 10, motor = "" } = {}) {
  const lista = (PREFERENCIA[modo] ?? PREFERENCIA.version)
    .map(([id, porque]) => ({ modelo: modeloPorId(id), porque }))
    .filter(({ modelo }) => disponible(modelo, activos) && (modo !== "mismo" || modelo.video));
  if (!lista.length) return null;
  const quiero = Math.max(4, Math.round(Number(segundos) || 10));
  const necesita = { video: modo === "mismo", referencias: 1, segundos: Math.min(quiero, 30) };
  if (motor && !porQueNo(motor, necesita, activos)) {
    const modelo = modeloPorId(motor);
    return { modelo, segundos: duracionAdmitida(modelo, quiero), porque: "Es tu motor para todo.", aviso: "" };
  }
  // El primero que llegue a la duración de la referencia; si ninguno llega, el primero de la lista.
  const elegido = lista.find(({ modelo }) => (duraciones(modelo).at(-1) ?? 0) >= quiero) ?? lista[0];
  return { modelo: elegido.modelo, segundos: duracionAdmitida(elegido.modelo, quiero), porque: elegido.porque, aviso: avisoDeMotor(motor, elegido.modelo, necesita, activos) };
}
