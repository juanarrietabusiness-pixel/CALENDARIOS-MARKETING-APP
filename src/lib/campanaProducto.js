// ============================================================
// LA CAMPAÑA DE UN PRODUCTO (puro): tres piezas hechas para pautar y la guía para montarlas en Meta
// (entrega 5 de docs/propuesta-empresas-contenido-fiel.md)
//
// Hay DOS entradas a «contenido para pauta» y un solo mecanismo, `post.pauta` (src/lib/pauta.js):
//   · al PLANEAR la semana o el mes, las piezas de venta salen marcadas solas (`pautaDelPlan`);
//   · aquí, la campaña de UN producto: una pieza por etapa del ciclo de ventas (cicloVentas.js), en los próximos días
//     libres del calendario. Nacen vacías, marcadas «Va a pauta» y con su producto: los textos los escribe Claude o la
//     IA del calendario con la regla del anuncio, como cualquier otra.
//
// Sin IA y gratis. La guía de montaje va con palabras propias (la licencia del curso no deja copiar su texto) y NO
// promete resultados ni dice cuánto gastar: eso sale de los números del negocio. El calendario no monta nada en Meta
// desde aquí: se monta en el Ads Manager, a mano.
// ============================================================

import { etapaCiclo } from "./cicloVentas.js";
import { publicacionDeCasilla } from "./asistenteMes.js";
import { limpiarPauta } from "./pauta.js";
import { IDS_COMO } from "./comoSeHace.js";
import { sumarDias } from "./agenda.js";

/** Cada cuántos días va una pieza de la campaña (para que el calendario respire y dé tiempo a producirla). */
export const DIAS_ENTRE_PIEZAS = 2;

/** Una pieza por etapa: a quién le habla y con qué formato. La de ascensión no: es para quien ya compró. */
export const PIEZAS_CAMPANA = Object.freeze([
  { etapa: "presentacion", format: "reel", pilar: "educativo", nivel: "problema", para: "Gente que no conoce la marca", que: "El problema o la necesidad que resuelve, en video corto." },
  { etapa: "evaluacion", format: "carrusel", pilar: "servicios", nivel: "producto", para: "Quien ya la vio y compara", que: "Detalles, beneficios y dudas respondidas, lámina por lámina." },
  { etapa: "conversion", format: "post", pilar: "anuncio", nivel: "decision", para: "Quien ya casi decide", que: "La oferta o la razón para escribir hoy, con un llamado claro." },
]);

const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * Las piezas de la campaña de un producto. `producto`: { id?, nombre }; `video`: cómo se hacen sus reels (ugc: lo graba
 * la persona · codigo: animado · ia); con `oferta`, la de conversión es de promoción. → [] sin nombre de producto.
 */
export function piezasDeCampana({ producto = {}, video = "ugc", oferta = "" } = {}) {
  const nombre = corto(producto?.nombre, 120);
  if (!nombre) return [];
  const como = IDS_COMO.includes(video) ? video : "ugc";
  return PIEZAS_CAMPANA.map((p) => ({
    ...p,
    pilar: p.etapa === "conversion" && corto(oferta, 300) ? "beneficios" : p.pilar,
    ...(p.format === "reel" ? (como === "ugc" ? { rostro: true } : { como }) : {}),
    productoId: corto(producto?.id, 80), producto: nombre,
    etapaNombre: etapaCiclo(p.etapa)?.nombre ?? "",
  }));
}

/** Suma días a una fecha AAAA-MM-DD (el ayudante de siempre: no pasa por la hora local). */
export const diaMas = sumarDias;

/**
 * Los días de la campaña: desde mañana, el primer día LIBRE para cada pieza, con `DIAS_ENTRE_PIEZAS` entre una y otra.
 * `ocupados`: las fechas que ya tienen algo; `tope`: el último día donde se puede poner (lo leído del calendario).
 * → fechas (menos que `cuantas` si no caben).
 */
export function fechasDeCampana({ hoy, ocupados = [], cuantas = PIEZAS_CAMPANA.length, tope = "" } = {}) {
  const llenos = new Set(ocupados);
  const fechas = [];
  let f = diaMas(hoy, 1);
  const fin = tope || diaMas(hoy, 60);
  while (fechas.length < cuantas && f <= fin) {
    if (llenos.has(f)) { f = diaMas(f, 1); continue; }
    fechas.push(f);
    f = diaMas(f, DIAS_ENTRE_PIEZAS);
  }
  return fechas;
}

/**
 * Las publicaciones de la campaña, listas para `conCasillas`: [{ fecha, post }]. Vacías de texto, con su producto, su
 * etapa en `pauta` (como «las dos»: sirve escogiendo la publicación y subiendo la pieza) y `campana` con el nombre.
 */
export function publicacionesDeCampana(piezas = [], { fechas = [], nuevoId, hora = "" } = {}) {
  return piezas.slice(0, fechas.length).map((p, i) => {
    const { delPlan: _d, ...post } = publicacionDeCasilla(
      { format: p.format, pilar: p.pilar, rostro: p.rostro, como: p.como, hora },
      { id: nuevoId(), matriz: { productoId: p.productoId, producto: p.producto, nivel: p.nivel } },
    );
    return {
      fecha: fechas[i],
      post: { ...post, title: corto(`${p.producto} · ${p.etapaNombre}`, 120), campana: p.producto, pauta: limpiarPauta({ etapa: p.etapa, como: "" }) },
    };
  });
}

/** Lo que se enseña de cada pieza antes de ponerla. */
export const resumenDeCampana = (piezas = [], fechas = []) => piezas.slice(0, fechas.length).map((p, i) => ({
  fecha: fechas[i], format: p.format, como: p.rostro ? "ugc" : p.como ?? "", etapa: p.etapa, etapaNombre: p.etapaNombre, para: p.para, que: p.que,
}));

export { guiaDeMontaje, guiaEnTexto } from "./guiaMontaje.js";
