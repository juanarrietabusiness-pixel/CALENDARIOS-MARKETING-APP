// ============================================================
// «MEJORAR MI VIDEO» y «VARIOS ÁNGULOS DE UNA TOMA»: lo puro (lo usan el Worker, la pantalla y el MCP)
//
// Sobre un video que YA está en la galería del cliente (grabado por la persona o hecho con IA):
//
//   escalar   Topaz por Kie: el mismo video, ampliado (×2 o ×4) y limpio. Cualquier duración, hasta 50 MB.
//   look      Cambiar SÓLO la luz y el color con uno de nuestros looks escritos (no los de Higgsfield): Omni 1.2 edita
//             hasta 15 s (en pausa: va MiniMax H3); de 15 a 30 s, Muse Video 2. Los dos SIGUEN el video: pueden cambiar algo más.
//   cambiar   Lo mismo con una instrucción libre y, si se quiere, fotos de referencia (el producto exacto).
//   angulos   De 3 a 5 cámaras nuevas de la MISMA toma, una por ángulo, y un montaje que va saltando entre el original
//             y los ángulos con el AUDIO ORIGINAL debajo.
//
// SIEMPRE se conserva el audio original: lo que sale del modelo se une en el Container con el sonido del video de la
// persona (container/unir.mjs). Y SIEMPRE se pregunta el costo antes (video pregunta siempre: regla de oro 9).
// Nada de esto se ha probado contra Kie todavía (sólo la unión, con ffmpeg).
// ============================================================

import { MODELOS, modeloPorId, porPrecio, estimar, costoUnitario, textoCosto } from "./estudioCatalogo.js";
import { motorValido, porQueNo, avisoDeMotor, nombreCorto, porqueDe } from "./motorDeVideo.js";
import { SIN_TEXTO_VIDEO } from "./videoLimpio.js";
import { colorPorId } from "./coloresVideo.js";

export const MODOS_MEJORA = Object.freeze(["color", "escalar", "look", "cambiar", "angulos", "alargar", "ganchos", "gancho-ia", "cierre-ia"]);
export const NOMBRE_MODO = Object.freeze({
  color: "Color", escalar: "Escalar", look: "Look y luz", cambiar: "Cambiar algo", angulos: "Varios ángulos", alargar: "Alargar",
  ganchos: "Ganchos con el momento fuerte", "gancho-ia": "Entrada nueva con IA", "cierre-ia": "Cierre nuevo con IA",
});
/** Los modos de «Mejorar mi video» (los de los ganchos van en su propia pantalla, «Nuevos ganchos»). */
export const MODOS_DE_MEJORAR = Object.freeze(["color", "escalar", "look", "cambiar", "angulos", "alargar"]);
/** Los que se ofrecen: sin el que depende de un modelo en pausa (escalar, Topaz). */
export const modosOfrecidos = () => MODOS_DE_MEJORAR.filter((m) => m !== "escalar" || !modeloPorId("topaz-video-kie")?.enPausa);
export const MODOS_DE_GANCHOS = Object.freeze(["ganchos", "gancho-ia", "cierre-ia"]);

/** Lo más que dura un video que Omni 1.2 edita o MiniMax H3 sigue; hasta `HASTA_LARGO`, Muse Video 2. */
export const HASTA_OMNI = 15;
export const HASTA_LARGO = 30;
/** Topaz admite hasta 50 MB. */
export const TOPE_ESCALAR = 50 * 1024 * 1024;
export const MIN_ANGULOS = 3;
export const MAX_ANGULOS = 5;
/** Cada cuánto salta de cámara el montaje de ángulos (s). */
export const CORTE_ANGULOS = 2;
/** Fotos de referencia para «cambiar algo». */
export const MAX_REFERENCIAS_MEJORA = 3;

/** Nuestros LOOKS: sólo la luz y el color, escritos por la agencia. */
export const LOOKS = Object.freeze([
  { id: "dorada", nombre: "Hora dorada", texto: "luz cálida y baja de atardecer (hora dorada) entrando de lado, sombras largas y suaves, piel con tono dorado natural y un brillo cálido en los bordes" },
  { id: "estudio", nombre: "Luz de estudio", texto: "luz de estudio suave y envolvente, como con una caja de luz grande al frente y un relleno blanco, sombras muy suaves, colores fieles y limpios, aspecto de anuncio profesional" },
  { id: "limpio", nombre: "Blanco y luminoso", texto: "imagen luminosa y aireada (high key), blancos limpios sin quemar, colores suaves y naturales, sensación de frescura y orden, aspecto de marca premium" },
  { id: "cine", nombre: "Cine cálido", texto: "gradación de color cinematográfica cálida: sombras profundas con un toque azul verdoso, pieles cálidas, contraste suave tipo película, ligero viñeteado" },
  { id: "noche", nombre: "Noche con neón", texto: "ambiente nocturno con luces de neón de colores (magenta y cian) reflejándose en las superficies, contraste alto, negros profundos, aspecto urbano y moderno" },
  { id: "contraluz", nombre: "Contraluz", texto: "contraluz suave detrás del sujeto que dibuja un borde de luz en el pelo y los hombros, cara bien expuesta con un relleno suave, fondo un poco más oscuro" },
  { id: "pelicula", nombre: "Película de 35 mm", texto: "aspecto de película de 35 mm: grano fino, colores algo desaturados y cálidos, negros levemente lavados, halo suave en las luces" },
  { id: "frio", nombre: "Frío y moderno", texto: "luz neutra a fría, blancos limpios con un toque azul, contraste medio, colores sobrios, aspecto tecnológico y moderno" },
]);

/** Los ÁNGULOS de cámara que se pueden pedir. */
export const ANGULOS = Object.freeze([
  { id: "cerca", nombre: "Plano cercano", texto: "plano cercano (close-up) de la cara o del producto, más cerca que el original" },
  { id: "general", nombre: "Plano general", texto: "plano general más abierto que muestra todo el espacio alrededor" },
  { id: "lateral", nombre: "De lado", texto: "cámara de lado, a 90 grados del original, a la altura de los ojos" },
  { id: "tres-cuartos", nombre: "Tres cuartos", texto: "cámara en diagonal, a tres cuartos (unos 45 grados del original)" },
  { id: "picado", nombre: "Desde arriba", texto: "cámara alta mirando hacia abajo (picado)" },
  { id: "contrapicado", nombre: "Desde abajo", texto: "cámara baja mirando hacia arriba (contrapicado)" },
  { id: "hombro", nombre: "Sobre el hombro", texto: "cámara detrás del hombro de la persona, mirando lo que ella mira" },
  { id: "detalle", nombre: "Detalle", texto: "plano detalle muy cerrado de las manos, el producto o la acción principal" },
]);

const lookPorId = (id) => LOOKS.find((l) => l.id === id) ?? null;
const anguloPorId = (id) => ANGULOS.find((a) => a.id === id) ?? null;

/** Lo que se pide igual en todo lo que edita: que no cambie lo que no se pidió. */
const CONSERVA = "Conserva EXACTAMENTE las personas (sus caras, cuerpos y ropa), los objetos, el lugar, el encuadre, los movimientos, los cortes y el tiempo de cada acción.";

/** La proporción que mejor se parece al video entre las que admite el modelo. Pura. */
export function proporcionPara(modelo, ancho = 0, alto = 0) {
  const valores = modelo?.ajustes?.aspectRatio?.valores ?? [];
  if (!valores.length) return null;
  if (!(ancho > 0 && alto > 0)) return valores.includes("9:16") ? "9:16" : valores[0];
  const r = ancho / alto;
  const valor = (p) => { const [a, b] = p.split(":").map(Number); return a / b; };
  return [...valores].sort((a, b) => Math.abs(Math.log(valor(a) / r)) - Math.abs(Math.log(valor(b) / r)))[0];
}

/** La duración que admite el modelo para cubrir `segundos` (la primera que llega; si ninguna, la más larga). Pura. */
export function duracionPara(modelo, segundos) {
  const lista = (modelo?.ajustes?.duration?.valores ?? []).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (!lista.length) return 0;
  const quiero = Math.max(1, Math.ceil(Number(segundos) || 0));
  return lista.find((d) => d >= quiero) ?? lista.at(-1);
}

/** ¿Se puede pedir con estas llaves? */
const usable = (m, activos) => motorValido(m.id) && Boolean(activos[m.motor]);

/**
 * Los motores que pueden EDITAR un video de `segundos` con `referencias` fotos, el recomendado primero: hasta 15 s,
 * Omni 1.2 (si no está en pausa) o MiniMax H3; hasta 30 s, Muse Video 2; los demás, del más barato al más caro. Pura.
 */
export function motoresQueEditan(segundos, activos = { kie: true }, referencias = 0) {
  const lista = porPrecio(MODELOS.filter((m) => usable(m, activos) && !porQueNo(m.id, { video: true, referencias, segundos: Math.floor(segundos) })), activos);
  const largo = segundos > HASTA_OMNI;
  const primero = ["gemini-omni-1-2-kie", "minimax-h3-kie", "muse-video-2-kie"].map((id) => lista.find((m) => m.id === id))
    .filter((m) => m && !(largo && m.id !== "muse-video-2-kie"));
  return segundos > HASTA_LARGO ? [] : [...primero, ...lista.filter((m) => !primero.includes(m) && !(largo && duracionPara(m, segundos) < segundos))];
}

/** El que se recomienda para editar un video de `segundos`. → modelo | null. Pura. */
export const modeloQueEdita = (segundos, activos = { kie: true }) => motoresQueEditan(segundos, activos)[0] ?? null;

/** Los que hacen un trozo nuevo desde un cuadro del video (`rol` start) o que termina en él (`rol` end), MiniMax H3 primero. Pura. */
export function motoresDeCuadro(rol, activos = { kie: true }) {
  const lista = porPrecio(MODELOS.filter((m) => usable(m, activos) && !porQueNo(m.id, rol === "end" ? { soloFinal: true } : { inicial: true })), activos);
  const primero = lista.filter((m) => m.id === "minimax-h3-kie");
  return [...primero, ...lista.filter((m) => !primero.includes(m))];
}

/** La resolución con que edita: buena y sin pagar de más (Omni a 1080p cuesta casi lo mismo; MiniMax en 2K, un 60 % más). */
function resolucionPara(modelo) {
  const valores = modelo.ajustes?.resolution?.valores ?? [];
  const quiero = [...(modelo.id === "gemini-omni-1-2-kie" ? ["1080p"] : []), "720p", "720P", "768P", "1080p"].find((v) => valores.includes(v));
  return quiero ? { resolution: quiero } : {};
}

/** Los ajustes de un motor para `segundos` de este video. Pura. */
function ajustesDeEdicion(modelo, video, segundos = video.duracion, { conSonido = false } = {}) {
  const proporcion = proporcionPara(modelo, video.ancho, video.alto);
  return {
    ...(proporcion ? { aspectRatio: proporcion } : {}),
    duration: String(duracionPara(modelo, segundos)),
    ...resolucionPara(modelo),
    // El sonido lo pone el ORIGINAL al unir: el del modelo no se usa (salvo en un trozo nuevo, que lleva el suyo).
    ...(modelo.ajustes?.sonido && !conSonido ? { sonido: "no" } : {}),
  };
}

/**
 * Con qué motor va: el escogido para ESTE video (`pedido`), el motor para todo (`motor`) o el recomendado (el primero de
 * `lista`). → { modelo, aviso, motores: [{ id, nombre, costo, recomendado, porque }] } o { error }. `necesita`: lo que
 * hay que poder hacer (para decir por qué uno no puede). `veces`: cuántos videos se piden. Pura.
 */
function escogerMotor(lista, { pedido = "", motor = "", necesita = {}, ajustesDe, veces = 1 }) {
  if (pedido && !lista.some((m) => m.id === pedido)) {
    return { error: `${nombreCorto(modeloPorId(pedido)) || pedido} no puede con esto: ${porQueNo(pedido, necesita) || "no sirve para este video"}. Escoge otro motor.` };
  }
  const modelo = lista.find((m) => m.id === pedido) ?? lista.find((m) => m.id === motor) ?? lista[0];
  return {
    modelo, aviso: pedido ? "" : avisoDeMotor(motor, modelo, necesita),
    motores: lista.map((m, i) => ({
      id: m.id, nombre: nombreCorto(m), costo: Math.round(estimar(m, 1, ajustesDe(m)) * veces * 1000) / 1000,
      recomendado: i === 0, porque: i === 0 ? porqueDe(m.id) : "",
    })),
  };
}
const juntar = (...avisos) => avisos.filter(Boolean).join(" ") || undefined;

/** El prompt de un LOOK. Pura. */
export const promptDeLook = (look) => [
  "Edita el video de referencia cambiando SOLO la luz y el color.", CONSERVA,
  `La luz y el color nuevos: ${look.texto}.`, "No añadas ni quites nada de la escena.", SIN_TEXTO_VIDEO,
].join(" ");

/** El prompt de «cambiar algo». Pura. */
export const promptDeCambio = (instruccion, conFotos = false) => [
  "Edita el video de referencia.", CONSERVA, `Cambia SOLO esto: ${String(instruccion).trim().replace(/\.$/, "")}.`,
  conFotos ? "Lo nuevo es EXACTAMENTE lo de las imágenes de referencia (su forma, su color, su marca): no lo inventes." : "",
  "Todo lo demás queda igual.", SIN_TEXTO_VIDEO,
].filter(Boolean).join(" ");

/** El prompt de UN ángulo nuevo de la misma toma. Pura. */
export const promptDeAngulo = (angulo) => [
  "Recrea EXACTAMENTE la misma toma del video de referencia vista desde otra cámara, como si una segunda cámara la hubiera grabado a la vez.",
  `La cámara nueva: ${angulo.texto}.`,
  "Las mismas personas con la misma cara, el mismo cuerpo y la misma ropa; el mismo lugar, la misma luz y los mismos objetos; las mismas acciones en el mismo momento, segundo a segundo. Una sola toma continua, sin cortes.",
  SIN_TEXTO_VIDEO,
].join(" ");

/** El prompt de lo que sigue DESDE el último cuadro (alargar al final). Pura. */
export const promptDeSeguir = (idea = "") => [
  "Continúa EXACTAMENTE esta escena desde la imagen inicial, como si la cámara no hubiera dejado de grabar: las mismas personas, la misma ropa, el mismo lugar, la misma luz y el mismo estilo de cámara.",
  idea ? `Lo que pasa: ${idea.replace(/\.$/, "")}.` : "La acción sigue de forma natural y tranquila; el movimiento de cámara, suave.",
  "Una sola toma continua, sin cortes.", SIN_TEXTO_VIDEO,
].join(" ");

/** El prompt de lo que va ANTES del primer cuadro (alargar al principio). Pura. */
export const promptDeAntes = (idea = "") => [
  "Haz los segundos que van JUSTO ANTES de la imagen final y termina exactamente en ella: las mismas personas, la misma ropa, el mismo lugar, la misma luz.",
  idea ? `Lo que pasa: ${idea.replace(/\.$/, "")}.` : "La acción llega a ese momento de forma natural.",
  "Una sola toma continua, sin cortes.", SIN_TEXTO_VIDEO,
].join(" ");

/** El prompt de una ENTRADA nueva de anuncio que termina en el cuadro donde sigue el video. Pura. */
export const promptDeEntrada = (idea) => [
  "La ENTRADA de un anuncio vertical: en el primer segundo pasa algo que detiene el dedo (movimiento, contraste, una acción clara) y termina EXACTAMENTE en la imagen final, para que el video siga desde ahí sin que se note el corte.",
  `Lo que pasa: ${String(idea).replace(/\.$/, "")}.`,
  "Las mismas personas, el mismo producto y el mismo lugar de la imagen final; nada inventado del producto.", SIN_TEXTO_VIDEO,
].join(" ");

/** El prompt de un CIERRE nuevo que sale del cuadro donde se corta el video. Pura. */
export const promptDeCierre = (idea) => [
  "El CIERRE de un anuncio vertical que sigue desde la imagen inicial sin que se note el corte: termina en el producto o en el resultado, claro y quieto al final (ahí irá el llamado).",
  `Lo que pasa: ${String(idea).replace(/\.$/, "")}.`,
  "Las mismas personas, el mismo producto y el mismo lugar de la imagen inicial; nada inventado del producto.", SIN_TEXTO_VIDEO,
].join(" ");

/**
 * Los tramos del montaje de ángulos: salta de cámara cada `CORTE_ANGULOS` s, empezando por el original y pasando por cada
 * ángulo en orden. `fuente`: "original" o el índice del ángulo. Pura.
 */
export function tramosDeAngulos(duracion, n) {
  const total = Math.max(0.5, Number(duracion) || 0);
  const camaras = ["original", ...Array.from({ length: n }, (_, i) => i)];
  const cortes = Math.max(camaras.length, Math.round(total / CORTE_ANGULOS));
  const largo = total / cortes;
  return Array.from({ length: cortes }, (_, i) => ({
    fuente: camaras[i % camaras.length], desde: Math.round(i * largo * 1000) / 1000, hasta: Math.round(Math.min(total, (i + 1) * largo) * 1000) / 1000,
  }));
}

const enSegundos = (s) => `${Math.round(s * 10) / 10} s`.replace(".", ",");

/** El FOTOGRAMA de un segundo del original que va de imagen inicial o final: la marca que el servidor cambia por su clave. */
export const fotogramaEn = (t) => `fotograma:${Math.round(Number(t) * 1000) / 1000}`;
export const esFotograma = (v) => /^fotograma:-?\d+(\.\d+)?$/.test(String(v ?? ""));

/** Lo que dura una entrada o un cierre nuevo, y lo que se puede alargar (s). */
export const SEGUNDOS_GANCHO = 5;
export const ALARGAR = Object.freeze([5, 6, 8, 10]);
export const MAX_GANCHOS = 3;
/** Lo que dura como mucho el «momento fuerte» que abre un gancho sin IA. */
export const MAX_MOMENTO = 4;

/** El estilo del texto del gancho con el kit: placa del color de acento y letra clara. Pura. */
export function estiloDeTexto(paleta = []) {
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(String(c ?? "")) ? c : null);
  const fondo = hex(paleta[0]) ?? "#111111";
  return { fondo, color: hex(paleta[1]) && paleta[1].toLowerCase() !== fondo.toLowerCase() ? paleta[1] : "#FFFFFF" };
}

const unaVersion = (tramos, extra = {}) => ({ tramos, copiar: false, ...extra });
const original = (desde, hasta) => ({ fuente: "original", desde, hasta });
const delPaso = (i, hasta) => ({ fuente: i, desde: 0, hasta, audio: { fuente: i, desde: 0 } });

/** Los textos de gancho limpios (1 a 3, ≤ 90 cada uno). Pura. */
const textosDe = (lista) => [...new Set((Array.isArray(lista) ? lista : [lista]).map((t) => String(t ?? "").replace(/\s+/g, " ").trim()).filter((t) => t.length >= 3))]
  .slice(0, MAX_GANCHOS).map((t) => t.slice(0, 90));

/**
 * El PLAN de una mejora → { ok, error } | { ok: true, modo, titulo, pasos: [{ id, titulo, pedido }], costo, modelo,
 * resumen, aviso, union: { versiones: [{ tramos, copiar, color?, texto? }] } }. `video`: { clave, ancho, alto, duracion,
 * bytes }; `activos`: { motor: bool }; `paleta`: los colores del kit (para el texto del gancho). Pura: el Worker la usa
 * para crear el encargo (con la clave ya comprobada) y la pantalla para enseñar el costo antes.
 *
 * `motor`: el motor para todo del cliente o de la agencia (lib/motorDeVideo.js); `modelo`: el escogido para ESTE video.
 * El plan trae `motores`: los que pueden con esto, con el costo de cada uno, para poder cambiarlo antes de pagar.
 *
 * Un tramo es un trozo de UN clip: `fuente` "original" o el índice del paso (lo que hizo el modelo), con `audio` si no
 * es el del original en ese segundo. Un fotograma (`fotograma:<s>`) en los medios lo cambia el servidor por su clave.
 */
export function planDeMejora({
  modo, video = {}, look = "", instruccion = "", angulos = [], referencias = [], factor = "2", activos = {},
  color = "", textos = [], momento = null, saltar = 0, segundos = 6, hacia = "final", idea = "", paleta = [],
  motor = "", modelo: pedido = "",
} = {}) {
  if (!MODOS_MEJORA.includes(modo)) return { ok: false, error: "Escoge qué hacer con el video." };
  const duracion = Number(video.duracion) || 0;
  if (!(duracion > 0)) return { ok: false, error: "No pude medir lo que dura el video: vuelve a subirlo en MP4." };
  const medios = { video: [video.clave] };
  const estilo = estiloDeTexto(paleta);

  // ---- Lo que NO usa IA: el color y el gancho con el momento fuerte. Gratis (cómputo del Container).
  if (modo === "color") {
    const c = colorPorId(color);
    if (!c) return { ok: false, error: "Escoge un color." };
    return {
      ok: true, modo, modelo: null, costo: 0, titulo: `Color: ${c.nombre}`, pasos: [],
      resumen: `El color «${c.nombre}» en todo el video (${enSegundos(duracion)}), sin IA: no cuesta nada y no cambia la escena. Conserva el audio original.`,
      union: { versiones: [unaVersion([original(0, duracion)], { color: c.id, titulo: c.nombre })] },
    };
  }
  if (modo === "ganchos") {
    const lista = textosDe(textos);
    if (!lista.length) return { ok: false, error: "Escribe al menos un texto de gancho." };
    const desde = Math.max(0, Math.min(Number(momento?.desde) || 0, duracion - 0.5));
    const hasta = Math.max(desde + 0.5, Math.min(Number(momento?.hasta) || desde + 2, desde + MAX_MOMENTO, duracion));
    const corte = Math.max(0, Math.min(Number(saltar) || 0, duracion - 1));
    return {
      ok: true, modo, modelo: null, costo: 0, titulo: `${lista.length} ${lista.length === 1 ? "gancho" : "ganchos"} con el momento fuerte`, pasos: [],
      resumen: `${lista.length === 1 ? "Una versión" : `${lista.length} versiones`} del anuncio que abren con el momento fuerte (${enSegundos(desde)}–${enSegundos(hasta)}) y el texto del gancho encima, y siguen con el video${corte ? ` desde el segundo ${enSegundos(corte)}` : ""}. Sin IA: no cuesta nada.`,
      union: { versiones: lista.map((t) => unaVersion([original(desde, hasta), original(corte, duracion)], { texto: { texto: t, hasta: hasta - desde + 1.2, ...estilo }, titulo: t })) },
    };
  }

  if (!activos.kie) return { ok: false, error: "Esto va por Kie.ai, y este servidor no tiene su llave (KIE_API_KEY)." };

  if (modo === "escalar") {
    if (modeloPorId("topaz-video-kie").enPausa) return { ok: false, error: "Ampliar un video está en pausa: el servicio que lo hace no contesta." };
    if (Number(video.bytes) > TOPE_ESCALAR) return { ok: false, error: "Para escalar, el video tiene que pesar 50 MB o menos." };
    const modelo = modeloPorId("topaz-video-kie");
    const f = ["1", "2", "4"].includes(String(factor)) ? String(factor) : "2";
    const costo = Math.round(costoUnitario(modelo, { factor: f }) * Math.ceil(duracion) * 1000) / 1000;
    return {
      ok: true, modo, modelo, costo, titulo: `Escalado ×${f}`,
      resumen: `Topaz amplía tu video ×${f} y lo limpia (${enSegundos(duracion)}): ${textoCosto(costo)}. Conserva el audio original.`,
      pasos: [{ id: "escalar", titulo: `Escalado ×${f}`, pedido: { modelo: modelo.id, prompt: "Ampliar y limpiar el video.", n: 1, ajustes: { factor: f }, medios } }],
      union: { versiones: [{ tramos: [{ fuente: 0, desde: 0, hasta: duracion }], copiar: true }] },
    };
  }

  // ---- Lo que se hace desde un FOTOGRAMA (los que terminan en un cuadro sin partir de otro: hoy, sólo MiniMax H3) del original: alargar, una entrada nueva, un cierre nuevo.
  if (["alargar", "gancho-ia", "cierre-ia"].includes(modo)) {
    const alInicio = modo === "gancho-ia" || (modo === "alargar" && hacia === "inicio");
    const rol = alInicio ? "end" : "start";
    const necesita = alInicio ? { soloFinal: true } : { inicial: true };
    const pedidos = modo === "alargar" ? (ALARGAR.includes(Number(segundos)) ? Number(segundos) : 6) : SEGUNDOS_GANCHO;
    const ajustesPara = (m) => ajustesDeEdicion(m, video, pedidos, { conSonido: true });
    const extra = String(idea ?? "").trim().slice(0, 500);
    const posibles = motoresDeCuadro(rol, activos);
    if (!posibles.length) return { ok: false, error: "Ningún motor con llave puede hacer esto." };
    if (modo === "alargar") {
      const e = escogerMotor(posibles, { pedido, motor, necesita, ajustesDe: ajustesPara });
      if (e.error) return { ok: false, error: e.error };
      const { modelo } = e;
      const ajustes = ajustesPara(modelo);
      const s = Number(ajustes.duration);
      const costo = estimar(modelo, 1, ajustes);
      const prompt = alInicio ? promptDeAntes(extra) : promptDeSeguir(extra);
      return {
        ok: true, modo, modelo, motores: e.motores, costo, titulo: `Alargado ${s} s ${alInicio ? "al principio" : "al final"}`,
        resumen: `${nombreCorto(modelo)} hace ${s} s más ${alInicio ? "ANTES del principio, terminando en su primer cuadro" : "desde el último cuadro, siguiendo la escena"}: ${textoCosto(costo)}. Tu audio suena donde estaba; en lo nuevo, el ambiente de la escena.`,
        aviso: juntar(e.aviso),
        pasos: [{ id: "alargar", titulo: `${s} s más`, pedido: { modelo: modelo.id, prompt, n: 1, ajustes, medios: alInicio ? { end: [fotogramaEn(0)] } : { start: [fotogramaEn(-0.05)] } } }],
        union: { versiones: [unaVersion(alInicio ? [delPaso(0, s), original(0, duracion)] : [original(0, duracion), delPaso(0, s)])] },
      };
    }
    const ideas = textosDe(textos.length ? textos : extra);
    if (!ideas.length) return { ok: false, error: modo === "cierre-ia" ? "Escribe qué pasa en el cierre nuevo." : "Escribe qué pasa en la entrada nueva (una idea por gancho)." };
    const e = escogerMotor(posibles, { pedido, motor, necesita, ajustesDe: ajustesPara, veces: ideas.length });
    if (e.error) return { ok: false, error: e.error };
    const { modelo } = e;
    const ajustes = ajustesPara(modelo);
    const largoNuevo = Number(ajustes.duration);
    const unidad = estimar(modelo, 1, ajustes);
    const costo = Math.round(unidad * ideas.length * 1000) / 1000;
    if (modo === "gancho-ia") {
      const corte = Math.max(0, Math.min(Number(saltar) || 0, duracion - 1));
      return {
        ok: true, modo, modelo, motores: e.motores, costo, titulo: `${ideas.length} ${ideas.length === 1 ? "entrada nueva" : "entradas nuevas"} con IA`,
        resumen: `${nombreCorto(modelo)} hace ${ideas.length === 1 ? "una entrada nueva" : `${ideas.length} entradas nuevas`} de ${largoNuevo} s que ${ideas.length === 1 ? "termina" : "terminan"} justo en el cuadro donde sigue tu video${corte ? ` (segundo ${enSegundos(corte)})` : ""}: ${textoCosto(costo)}. Desde ahí, tu audio original.`,
        aviso: juntar(e.aviso, "Si tu video empieza con alguien hablando a cámara, la voz de la entrada nueva no será la suya: mejor un gancho sin IA (el momento fuerte con texto)."),
        pasos: ideas.map((t, i) => ({ id: `gancho-${i + 1}`, titulo: `Entrada ${i + 1}`, pedido: { modelo: modelo.id, prompt: promptDeEntrada(t), n: 1, ajustes, medios: { end: [fotogramaEn(corte)] } } })),
        union: { versiones: ideas.map((t, i) => unaVersion([delPaso(i, largoNuevo), original(corte, duracion)], { requiere: [i], titulo: t })) },
      };
    }
    const fin = Math.max(1, duracion - Math.max(0, Math.min(Number(saltar) || 0, duracion - 1)));
    return {
      ok: true, modo, modelo, motores: e.motores, costo, titulo: `${ideas.length} ${ideas.length === 1 ? "cierre nuevo" : "cierres nuevos"} con IA`,
      resumen: `${nombreCorto(modelo)} hace ${ideas.length === 1 ? "un cierre nuevo" : `${ideas.length} cierres nuevos`} de ${largoNuevo} s que ${ideas.length === 1 ? "sale" : "salen"} del cuadro del segundo ${enSegundos(fin)}: ${textoCosto(costo)}. Hasta ahí, tu video con su audio.`,
      aviso: juntar(e.aviso),
      pasos: ideas.map((t, i) => ({ id: `cierre-${i + 1}`, titulo: `Cierre ${i + 1}`, pedido: { modelo: modelo.id, prompt: promptDeCierre(t), n: 1, ajustes, medios: { start: [fotogramaEn(fin)] } } })),
      union: { versiones: ideas.map((t, i) => unaVersion([original(0, fin), delPaso(i, largoNuevo)], { requiere: [i], titulo: t })) },
    };
  }

  const fotos = modo === "cambiar" ? [...new Set((referencias ?? []).filter(Boolean))].slice(0, MAX_REFERENCIAS_MEJORA) : [];
  const elegidos = modo === "angulos" ? [...new Set(angulos ?? [])].map(anguloPorId).filter(Boolean) : [];
  const posibles = motoresQueEditan(duracion, activos, fotos.length);
  if (!posibles.length) return { ok: false, error: `El video dura ${enSegundos(duracion)}: para cambiar la luz, algo de la escena o los ángulos, hasta ${HASTA_LARGO} s (recórtalo antes). Escalar y color sí admiten videos largos.` };
  const ajustesPara = (m) => ajustesDeEdicion(m, { ...video, duracion });
  const e = escogerMotor(posibles, {
    pedido, motor, necesita: { video: true, referencias: fotos.length, segundos: Math.ceil(duracion) }, ajustesDe: ajustesPara, veces: Math.max(1, elegidos.length),
  });
  if (e.error) return { ok: false, error: e.error };
  const { modelo } = e;
  const ajustes = ajustesPara(modelo);
  const unidad = estimar(modelo, 1, ajustes);
  const nombreModelo = nombreCorto(modelo);
  const cubre = Number(ajustes.duration);
  const recorte = cubre < duracion ? ` El modelo hace ${cubre} s: lo que pase de ahí queda fuera.` : "";
  const uno = { versiones: [{ tramos: [{ fuente: 0, desde: 0, hasta: Math.min(duracion, cubre) }], copiar: true }] };

  if (modo === "look") {
    const l = lookPorId(look);
    if (!l) return { ok: false, error: "Escoge un look." };
    return {
      ok: true, modo, modelo, motores: e.motores, aviso: juntar(e.aviso), costo: unidad, titulo: `Look: ${l.nombre}`,
      resumen: `${nombreModelo} cambia la luz y el color («${l.nombre}», ${cubre} s): ${textoCosto(unidad)}. Conserva el audio original.${recorte}`,
      pasos: [{ id: "look", titulo: l.nombre, pedido: { modelo: modelo.id, prompt: promptDeLook(l), n: 1, ajustes, medios } }],
      union: uno,
    };
  }

  if (modo === "cambiar") {
    const que = String(instruccion ?? "").trim();
    if (que.length < 3) return { ok: false, error: "Escribe qué quieres cambiar del video." };
    if (que.length > 600) return { ok: false, error: "La instrucción es demasiado larga (600 caracteres como mucho)." };
    return {
      ok: true, modo, modelo, motores: e.motores, aviso: juntar(e.aviso), costo: unidad, titulo: "Cambio en el video",
      resumen: `${nombreModelo} cambia «${que.slice(0, 80)}»${fotos.length ? ` con ${fotos.length === 1 ? "tu foto" : `${fotos.length} fotos`} de referencia` : ""} (${cubre} s): ${textoCosto(unidad)}. Conserva el audio original.${recorte}`,
      pasos: [{ id: "cambiar", titulo: "Cambio", pedido: { modelo: modelo.id, prompt: promptDeCambio(que, fotos.length > 0), n: 1, ajustes, medios: { ...medios, ...(fotos.length ? { reference: fotos } : {}) } } }],
      union: uno,
    };
  }

  // Varios ángulos.
  if (elegidos.length < MIN_ANGULOS || elegidos.length > MAX_ANGULOS) return { ok: false, error: `Escoge de ${MIN_ANGULOS} a ${MAX_ANGULOS} ángulos.` };
  const costo = Math.round(unidad * elegidos.length * 1000) / 1000;
  const largo = Math.min(duracion, cubre);
  return {
    ok: true, modo, modelo, motores: e.motores, costo, titulo: `${elegidos.length} ángulos de la toma`,
    resumen: `${nombreModelo} graba ${elegidos.length} cámaras nuevas de la misma toma (${cubre} s cada una): ${textoCosto(costo)}. Después se monta solo, saltando de cámara cada ${CORTE_ANGULOS} s, con el audio original.${recorte}`,
    aviso: juntar(e.aviso, "Si en el video alguien habla a cámara, en los ángulos nuevos la boca no coincidirá con la voz: funciona mejor con tomas sin habla (producto, ambiente, acción) o con la voz en off."),
    pasos: elegidos.map((a) => ({ id: `angulo-${a.id}`, titulo: a.nombre, pedido: { modelo: modelo.id, prompt: promptDeAngulo(a), n: 1, ajustes, medios } })),
    union: { versiones: [unaVersion(tramosDeAngulos(largo, elegidos.length))] },
  };
}

/** Cómo va la mejora, en palabras, para la pantalla. Pura. */
export function textoDeMejora(m = {}) {
  const u = m.union ?? {};
  if (u.fase === "uniendo") return m.modo === "color" ? "Poniendo el color…" : "Uniendo con el audio original…";
  if (u.fase === "hecho") {
    const n = u.archivoIds?.length ?? 1;
    return `${n > 1 ? `Listas ${n} versiones` : "Listo"}, con el audio original.${u.error ? ` ${u.error}` : ""}`;
  }
  if (u.fase === "fallido") return u.error || "No se pudo unir con el audio original.";
  return "";
}
