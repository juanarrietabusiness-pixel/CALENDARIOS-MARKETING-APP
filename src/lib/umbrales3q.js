// ============================================================
// Los UMBRALES de la revisión 3Q (curso de campañas, entrega 5): a partir de qué número una métrica secundaria
// avisa, y cuándo se espera o se pausa. Puro y pequeño a propósito: lo leen el Manual de campañas
// (src/lib/estratega.js, `limpiarManual`) y la revisión (src/lib/tresQ.js) sin arrastrar nada más.
//
// Los valores de partida salen de los rangos del curso, con palabras propias: se avisa en el extremo bajo del rango
// («por debajo de 50-60 %» → 50) y la frecuencia distingue los públicos fríos (presentación, temporada) de los que ya
// conocen la marca (evaluación, conversión, ascensión), que son chicos por diseño y repiten más.
// Se cambian en Ajustes → Cómo trabajamos → Manual de campañas sin tocar código.
// ============================================================

/** Los umbrales de partida. Todos los % van de 0 a 100. */
export const UMBRALES_3Q = Object.freeze({
  pctMensajes: 50,
  pctMensajesPausar: 15,
  ctrUnico: 2,
  tasa3s: 20,
  tiempoVideo: 5,
  frecuencia: 3,
  frecuenciaCalida: 5,
  cpm: 30,
  diasCambio: 5,
  apagar: 1.5,
  gastoParaApagar: 2,
});

/** Cada umbral: qué es, en qué unidad y entre qué valores se acepta (lo de fuera vuelve al de partida). */
export const CAMPOS_UMBRALES_3Q = Object.freeze([
  { id: "pctMensajes", nombre: "% de mensajes por debajo de", unidad: "%", min: 1, max: 100, ayuda: "De cada 100 que dan clic, cuántos escriben. Por debajo, el llamado a escribir no es claro." },
  { id: "pctMensajesPausar", nombre: "Pausar si el % de mensajes baja de", unidad: "%", min: 1, max: 100, ayuda: "Si de cada 100 que dan clic escriben menos que esto (con 40 clics o más en 30 días), el anuncio no lleva a la conversación: se pausa aunque no haya número mágico." },
  { id: "ctrUnico", nombre: "CTR único por debajo de", unidad: "%", min: 0.1, max: 20, ayuda: "De cada 100 personas que lo ven, cuántas dan clic. Por debajo, la pieza no para el dedo." },
  { id: "tasa3s", nombre: "Reproducciones de 3 s por debajo de", unidad: "%", min: 1, max: 100, ayuda: "De cada 100 impresiones de un video, cuántas se quedan 3 segundos. Por debajo, el gancho no engancha." },
  { id: "tiempoVideo", nombre: "Tiempo de reproducción por debajo de", unidad: "s", min: 1, max: 60, ayuda: "Lo que se queda de media la gente en el video. Por debajo, el guion o la edición sueltan." },
  { id: "frecuencia", nombre: "Frecuencia (públicos nuevos) por encima de", unidad: "veces", min: 1, max: 20, ayuda: "Cuántas veces vio lo mismo cada persona en 7 días, en presentación y temporada." },
  { id: "frecuenciaCalida", nombre: "Frecuencia (quien ya conoce la marca) por encima de", unidad: "veces", min: 1, max: 30, ayuda: "Lo mismo en evaluación, conversión y ascensión: públicos chicos que repiten más." },
  { id: "cpm", nombre: "CPM por encima de su mes en", unidad: "%", min: 5, max: 300, ayuda: "Cuánto más caras las mil impresiones de esta semana frente a las de los 30 días." },
  { id: "diasCambio", nombre: "Esperar tras un cambio", unidad: "días", min: 1, max: 14, ayuda: "Tras crear o cambiar algo, cuántos días se espera antes de juzgarlo (el algoritmo aprende)." },
  { id: "apagar", nombre: "Fuera del número mágico: más de", unidad: "veces", min: 1, max: 5, ayuda: "Cuántas veces el número mágico tiene que costar un resultado (en 30 días y también en la última semana) para pausarlo. Por encima del equilibrio se pausa siempre." },
  { id: "gastoParaApagar", nombre: "Gastado antes de pausar", unidad: "veces", min: 1, max: 10, ayuda: "Cuántas veces el número mágico tiene que haber gastado para poder juzgarlo." },
]);

/** Un número de lo que llegue («2,5», 3); NaN si no hay. Pura. */
const numero = (v) => (typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".").trim() || NaN));

/** Los umbrales guardados, limpios: cada uno en su rango o el de partida. Pura. */
export function limpiarUmbrales3q(x) {
  const e = x && typeof x === "object" && !Array.isArray(x) ? x : {};
  const salida = {};
  for (const c of CAMPOS_UMBRALES_3Q) {
    const n = numero(e[c.id]);
    salida[c.id] = Number.isFinite(n) && n >= c.min && n <= c.max ? Math.round(n * 100) / 100 : UMBRALES_3Q[c.id];
  }
  return salida;
}

/**
 * EL RECORRIDO DE LA WEB (lib/recorridoWeb.js): cuánta gente tiene que haber para decir dónde se pierde, y qué parte se
 * espera que pase de cada paso al siguiente. Son REFERENCIAS DE PARTIDA de la agencia para una tienda que vende por
 * internet (cuántos de los que dan clic llegan, cuántos de los que ven un producto lo agregan, cuántos carritos llegan al
 * pago y cuántos pagos se terminan), NO medidas de este negocio: cada rubro y cada precio se mueven distinto, y sirven
 * para saber por dónde empezar a mirar. «Ver un producto» no tiene referencia de la agencia: la suya es propia y
 * prudente. No se cambian en el Manual: si se afinan, aquí.
 */
export const UMBRALES_RECORRIDO = Object.freeze({
  /** Con menos gente llegando que esto (en la ventana), aún no se sabe dónde se pierde. */
  minEntrada: 100,
  /** Un paso se compara con el siguiente sólo si lo dieron al menos tantas personas. */
  minPaso: 8,
  /** Si al paso siguiente no llega nadie, se dice sólo si se esperaban al menos tantos (con 3 carritos, cero pagos no dice nada). */
  minEsperados: 2,
  /** De cada 100 que dan un paso, cuántos se espera que den ESTE (cada uno frente al paso anterior). */
  esperado: Object.freeze({ visita: 70, producto: 25, carrito: 20, pago: 50, compra: 30 }),
});

/**
 * EL FORMULARIO (lib/recorridoWeb.js, `recorridoFormulario`): de cada 100 que dan clic, cuántos se espera que dejen sus
 * datos. Dos referencias de partida, como las del recorrido de la web: el formulario que se llena DENTRO de Meta (sin
 * salir de la aplicación) convierte más que el de una página web. `minClics`: con menos clics aún no se sabe.
 */
export const UMBRALES_FORMULARIO = Object.freeze({ minClics: 100, esperado: Object.freeze({ meta: 30, web: 20 }) });

/**
 * EL PÍXEL POR EVENTO (lib/alertas3q.js, `alertasDeEventosDelPixel`): cada evento de los últimos 7 días frente a los 7
 * anteriores. `caida`: a partir de qué % menos se avisa; `minimo`: cuántos tenía que haber la semana anterior para que
 * una BAJADA diga algo (con menos de 50, pasar de 20 a 12 es ruido, no una caída); `grave`: a partir de qué % va a la
 * campana; `desaparece`: cuántos bastan la semana anterior para decir que un evento DESAPARECIÓ (cero esta semana): que
 * algo deje de registrarse del todo se nota con mucho menos volumen que una bajada, y va siempre a la campana.
 */
export const UMBRALES_PIXEL = Object.freeze({ caida: 20, minimo: 50, grave: 60, desaparece: 10 });
