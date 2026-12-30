import { CAIDA_MINIMA } from "./compararAnuncios.js";

// ============================================================
// Por qué ganó el mejor anuncio y qué duda del cliente responde (decisión de Juan, 2026-12-30)
//
// La tabla de «Comparar anuncios» decía quién es el más barato y dónde pierden los demás. Aquí, lo contrario: en qué
// paso le gana el mejor a los otros, y qué DUDA de su cliente responde, para repetirlo a propósito y no por suerte.
//
//   · El ganador se escoge entre los del MISMO resultado (una conversación y una compra no se comparan) y con muestra:
//     al menos `MIN_RESULTADOS` resultados y otro anuncio con el que comparar. Si no, se dice que todavía no se sabe.
//   · El porqué sale de las mismas tasas de la tabla, frente a la mediana de los otros. Si no destaca en ningún paso, se
//     dice eso: no se inventa una razón.
//   · La duda sale del ÁNGULO del anuncio en el estudio de mercado (worker/lib/dudasAnuncios.js), nunca se adivina del
//     texto. Sin ángulo, se dice cómo ponérselo.
//
// Puro: la pantalla y `revisar_campanas` usan lo mismo.
// ============================================================

/** Con menos resultados que éstos, el más barato puede serlo por suerte. */
export const MIN_RESULTADOS = 5;
/** Con menos resultados que éstos el ganador se dice, pero avisando de que puede cambiar. */
const POCOS = 50;
/** Hasta esta diferencia de costo con el segundo, van parejos. */
const PAREJOS = 0.1;

const coma = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
const mediana = (v) => { const o = [...v].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

/** Cómo se dice que gana en cada paso. */
const GANA_EN = {
  inicio: (v, r) => `Engancha más al empezar: el ${v} % se queda los primeros 3 segundos (los otros, el ${r} %).`,
  mitad: (v, r) => `Lo ven más tiempo: de quienes se quedan, el ${v} % sigue viendo (los otros, el ${r} %).`,
  clic: (v, r) => `Lo tocan más: el ${v} % de quienes lo ven hace clic (los otros, el ${r} %).`,
  chat: (v, r) => `Quien lo toca sí escribe: el ${v} % manda el mensaje (los otros, el ${r} %). Llega gente que ya entendió la oferta.`,
  pagina: (v, r) => `Quien lo toca sí llega a la página: el ${v} % (los otros, el ${r} %).`,
  compra: (v, r) => `Quien llega compra más: el ${v} % (los otros, el ${r} %). Atrae a la gente correcta.`,
};

/** Los pasos en que un anuncio supera con claridad a los otros, el de más ventaja primero. */
function dondeGana(fila, otros) {
  const salida = [];
  for (const [paso, t] of Object.entries(fila.tasas ?? {})) {
    if (t?.valor == null || !t.suficiente) continue;
    const suyos = otros.map((o) => o.tasas?.[paso]).filter((x) => x?.valor != null && x.suficiente).map((x) => x.valor);
    if (!suyos.length) continue;
    const ref = mediana(suyos);
    if (!(ref > 0) || (t.valor - ref) / ref < CAIDA_MINIMA) continue;
    const clave = paso === "pagina" && fila.tipoResultado === "conversacion" ? "chat" : paso;
    salida.push({ paso: clave, ventaja: (t.valor - ref) / ref, texto: GANA_EN[clave](coma(t.valor), coma(ref)) });
  }
  return salida.sort((a, b) => b.ventaja - a.ventaja);
}

/** La duda que responde un anuncio, por su ángulo del estudio: { duda, respuesta, angulo, producto } o null. Pura. */
export function dudaDe(mensaje) {
  const duda = mensaje?.objecion || mensaje?.falsaCreencia || "";
  if (!duda) return null;
  return { duda, respuesta: mensaje.garantia || mensaje.diferencial || mensaje.solucion || "", angulo: mensaje.nombre ?? "", producto: mensaje.producto ?? "" };
}

/**
 * El ganador de cada tipo de resultado. `filas`: las de `filasParaComparar`; `mensajes`: id de anuncio → el ángulo del
 * estudio que lleva; `moneda`: cómo escribir un costo.
 * → [{ id, nombre, nombreResultado, ganador, segundo, razones, duda, sinDuda, aviso, titulo }], el de más gasto primero.
 * `ganador: false` cuando todavía no se puede decir (`titulo` lo explica). Pura.
 */
export function porQueGano(filas = [], { mensajes = {}, dinero = (n) => `$${n}` } = {}) {
  const grupos = new Map();
  for (const f of filas) {
    if (!grupos.has(f.tipoResultado)) grupos.set(f.tipoResultado, []);
    grupos.get(f.tipoResultado).push(f);
  }
  return [...grupos.values()]
    .sort((a, b) => b.reduce((n, f) => n + (f.gasto ?? 0), 0) - a.reduce((n, f) => n + (f.gasto ?? 0), 0))
    .map((g) => ganadorDe(g, { mensajes, dinero }))
    .filter(Boolean);
}

function ganadorDe(grupo, { mensajes, dinero }) {
  if (grupo.length < 2) return null;
  const nombreResultado = grupo[0].nombreResultado;
  const conMuestra = grupo.filter((f) => !f.pocoGasto && f.gasto > 0);
  const conCosto = conMuestra.filter((f) => f.costo > 0).sort((a, b) => a.costo - b.costo || (b.resultados ?? 0) - (a.resultados ?? 0));
  const mejor = conCosto.find((f) => f.resultados >= MIN_RESULTADOS);
  // Uno más barato con dos o tres resultados no le quita el puesto, pero tampoco sirve para compararse.
  const otros = mejor ? conMuestra.filter((f) => f.id !== mejor.id && !(f.costo > 0 && f.costo < mejor.costo)) : [];
  if (!otros.length) {
    return { ganador: false, nombreResultado, titulo: `En ${nombreResultado} todavía no hay un ganador: hacen falta dos anuncios con suficiente gasto, y uno con ${MIN_RESULTADOS} resultados o más.` };
  }
  const segundo = conCosto.find((f) => otros.includes(f));
  if (segundo && (segundo.costo - mejor.costo) / segundo.costo < PAREJOS) {
    return { ganador: false, nombreResultado, titulo: `En ${nombreResultado}, «${mejor.nombre}» y «${segundo.nombre}» van parejos (${dinero(mejor.costo)} y ${dinero(segundo.costo)}): todavía no hay un ganador claro.` };
  }
  const razones = dondeGana(mejor, otros).slice(0, 3).map((r) => r.texto);
  const duda = dudaDe(mensajes[mejor.id]);
  return {
    ganador: true, id: mejor.id, nombre: mejor.nombre, nombreResultado, segundo: segundo?.nombre ?? "",
    titulo: `El mejor en ${nombreResultado} es «${mejor.nombre}»: ${dinero(mejor.costo)} cada resultado${segundo ? `, frente a ${dinero(segundo.costo)} del segundo` : "; los otros todavía no traen"}.`,
    razones: razones.length ? razones : ["No destaca en un paso concreto: gana por poco en varios, o porque a Meta le cuesta menos enseñarlo."],
    duda,
    sinDuda: duda ? "" : mensajes[mejor.id]
      ? `Su ángulo («${mensajes[mejor.id].nombre}») no tiene escrita la duda que responde: complétala en el estudio de mercado.`
      : "No se sabe qué duda responde: el anuncio no tiene un ángulo del estudio. Se le pone en Anuncios → Crear, en «¿A quién no le estás hablando?».",
    aviso: [
      (mejor.resultados ?? 0) < POCOS && `Lleva ${mejor.resultados} resultados: es una señal, no una certeza.`,
      segundo && segundo.etapa !== mejor.etapa && "El segundo es de otra etapa: a quien ya te conoce siempre cuesta menos convencerlo.",
    ].filter(Boolean).join(" "),
  };
}

/** Lo mismo en texto, para Claude y el asistente. Vacío si no hay nada que decir. Pura. */
export function textoDePorQueGano(ganadores = [], { textos = {}, dudas = [] } = {}) {
  if (!ganadores.length) return "";
  const lineas = ["POR QUÉ GANÓ EL MEJOR ANUNCIO"];
  for (const g of ganadores) {
    lineas.push(`· ${g.titulo}`);
    if (!g.ganador) continue;
    for (const r of g.razones) lineas.push(`  - ${r}`);
    if (g.duda) lineas.push(`  - La duda que responde: «${g.duda.duda}»${g.duda.respuesta ? ` → ${g.duda.respuesta}` : ""} (ángulo «${g.duda.angulo}»). El siguiente anuncio puede responder la misma duda con otra prueba.`);
    else {
      lineas.push(`  - ${g.sinDuda}`);
      if (textos[g.id]) lineas.push(`    Lo que dice el anuncio: «${textos[g.id]}». Compáralo con las dudas del estudio y PROPÓN cuál responde, diciendo que es tu lectura; no lo des por dato.`);
    }
    if (g.aviso) lineas.push(`  - ${g.aviso}`);
  }
  if (dudas.length && ganadores.some((g) => g.ganador)) lineas.push(`Las dudas de su cliente en el estudio: ${dudas.slice(0, 8).map((d) => `«${d}»`).join("; ")}.`);
  return lineas.join("\n");
}
