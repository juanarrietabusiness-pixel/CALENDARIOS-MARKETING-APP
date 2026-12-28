// ============================================================
// «Un plan que se completa»: lo que le FALTA al plan de un mes, en una sola lista, y el SIMULADOR dentro del plan.
//
// · loQueFalta(plan)        — qué textos faltan por escribir, qué piezas faltan por producir y qué hay en rojo. Lo usan
//                             el botón «Completar lo que falta» del plan y el recorrido de Anuncios (su paso 3).
// · simulacionDelPlan(...)  — qué daría el presupuesto DEL PLAN con las métricas de la cuenta (o las que se escriban):
//                             tres escenarios moviendo el CTR, la conversión y el CPM, y cada uno frente al número
//                             mágico y a la meta de ventas. Son los mismos `escenarios` de los números del negocio
//                             (lib/numerosNegocio.js): aquí sólo cambia el dinero (el del plan) y la comparación.
//
// Todo puro: el servidor no interviene y la IA tampoco.
// ============================================================

import { faltanTextos } from "./anunciosPlan.js";
import { escenarios, entradasDelSimulador, modoSimuladorDe, valoresDe, numero, MODOS_SIMULADOR } from "./numerosNegocio.js";

/**
 * Lo que le falta al plan para poder montarse.
 * → { textos: [slot…], porCampana: [{ id, nombre, textos: [slot…], piezas: n }], piezas: n, graves: [aviso…],
 *     listo: bool, resumen: "…" }
 * `textos`: los anuncios que tienen pieza y no tienen sus textos (los que la IA puede escribir). `piezas`: los huecos
 * sin pieza (se producen en el Estudio o se escoge una publicación). `graves`: los avisos en rojo del plan.
 */
export function loQueFalta(plan) {
  const vacio = { textos: [], porCampana: [], piezas: 0, graves: [], listo: false, resumen: "" };
  if (!plan || !Array.isArray(plan.campanas)) return vacio;
  const porCampana = [];
  for (const c of plan.campanas) {
    const textos = (c.anuncios ?? []).filter((a) => a.pieza && faltanTextos(a)).map((a) => a.slot);
    const piezas = c.faltan?.n ?? 0;
    if (textos.length || piezas) porCampana.push({ id: c.id, nombre: c.nombreEtapa || c.id, textos, piezas });
  }
  const textos = porCampana.flatMap((c) => c.textos);
  const piezas = porCampana.reduce((s, c) => s + c.piezas, 0);
  const graves = (plan.avisos ?? []).filter((a) => a.grave);
  const partes = [
    textos.length ? `${textos.length === 1 ? "1 anuncio sin textos" : `${textos.length} anuncios sin textos`}` : "",
    piezas ? `${piezas === 1 ? "1 pieza por producir" : `${piezas} piezas por producir`}` : "",
    graves.length ? `${graves.length === 1 ? "1 cosa en rojo por arreglar" : `${graves.length} cosas en rojo por arreglar`}` : "",
  ].filter(Boolean);
  return {
    textos, porCampana, piezas, graves,
    listo: !partes.length && plan.campanas.length > 0,
    resumen: partes.length ? `Al plan le falta: ${partes.join(", ")}.` : plan.campanas.length ? "El plan está completo: cada anuncio tiene su pieza y sus textos." : "",
  };
}

/** Cómo se llama el resultado de cada modo, en palabras llanas. */
const RESULTADO = {
  conversaciones: { clave: "conversaciones", costo: "costoConversacion", uno: "conversación", muchos: "conversaciones" },
  compras: { clave: "compras", costo: "costoCompra", uno: "compra", muchos: "compras" },
};

/**
 * La simulación del plan. `gasto`: el dinero del plan (el total del mes si lleva temporada; si no, la inversión).
 * `entradas`: lo que la persona escribió encima de lo prellenado ({ cpm, ctrUnico, … }; vacío = lo de la cuenta).
 * → { modo, campos: [{ id, valor, origen }], faltan: [id…], gasto,
 *     filas: [{ id, nombre, como, resultados, costo, ventas, frente: "dentro"|"fuera"|null, llega: bool|null }] | [],
 *     meta, magico, veredicto: { tono: "ok"|"aviso"|"mal"|"", texto } }
 * `ventas`: lo que se vendería (WhatsApp: conversaciones × tasa de cierre × ticket; web: el valor de las compras).
 * Sin CPM, CTR o conversión no hay simulación: `faltan` dice qué escribir. Nada se inventa.
 */
export function simulacionDelPlan({ plan, lectura = null, negocio = null, tasaDefecto, numeroMagico = null, entradas = {} } = {}) {
  const modo = modoSimuladorDe(plan?.destino);
  const def = MODOS_SIMULADOR.find((m) => m.id === modo);
  const gasto = numero(plan?.total?.mes) > 0 ? numero(plan.total.mes) : numero(plan?.inversion) > 0 ? numero(plan.inversion) : 0;
  const pre = entradasDelSimulador(modo, lectura, negocio ?? {});
  const campos = def.campos.filter((c) => c !== "gasto").map((c) => {
    const escrito = numero(entradas?.[c]);
    const tiene = entradas?.[c] !== undefined && entradas[c] !== "" && Number.isFinite(escrito) && escrito > 0;
    return { id: c, valor: tiene ? escrito : pre.valores[c] ?? null, origen: tiene ? "escrito" : pre.origen[c] ?? "" };
  });
  const faltan = campos.filter((c) => !(c.valor > 0)).map((c) => c.id);
  const v = valoresDe(negocio ?? {}, { tasaDefecto });
  const meta = v.metaVentas > 0 ? v.metaVentas : null;
  const magico = numeroMagico?.valor > 0 ? numeroMagico.valor : null;
  const base = { modo, campos, faltan, gasto, meta, magico };
  if (!gasto) return { ...base, filas: [], veredicto: { tono: "", texto: "El plan no tiene presupuesto todavía: sin dinero no hay qué simular." } };
  if (faltan.length) return { ...base, filas: [], veredicto: { tono: "", texto: "Faltan métricas para simular: escríbelas (las de su cuenta o las de un cliente parecido)." } };
  const r = RESULTADO[modo] ?? RESULTADO.conversaciones;
  const valores = Object.fromEntries([["gasto", gasto], ...campos.map((c) => [c.id, c.valor])]);
  const cierre = Math.min(1, Math.max(0, (v.tasaCierre ?? 0) / 100));
  const filas = escenarios(modo, valores).map((e) => {
    const resultados = e[r.clave] ?? 0;
    const costo = e[r.costo] ?? null;
    const ventas = modo === "compras" ? e.valor ?? null : v.ticket > 0 ? resultados * cierre * v.ticket : null;
    return {
      id: e.id, nombre: e.nombre, como: e.como, resultados, costo, ventas,
      frente: magico && costo > 0 ? (costo <= magico ? "dentro" : "fuera") : null,
      llega: meta && ventas !== null ? ventas >= meta : null,
    };
  });
  const [conservador, esperado] = filas;
  let veredicto = { tono: "", texto: `Con estas métricas, lo esperado son unas ${Math.round(esperado.resultados)} ${r.muchos} en el mes.` };
  if (esperado.frente === "fuera") {
    veredicto = { tono: "mal", texto: `Con estas métricas cada ${r.uno} saldría más cara que el número mágico: antes de gastar el mes entero, mejora los anuncios o el destino, o revisa los números del negocio.` };
  } else if (esperado.llega === false) {
    veredicto = { tono: "aviso", texto: "Con este presupuesto, lo esperado no llega a la meta de ventas: o la meta es alta para este dinero, o hay que mejorar lo que convierte (el anuncio, la atención por WhatsApp o la página)." };
  } else if (esperado.frente === "dentro" && conservador.frente === "fuera") {
    veredicto = { tono: "aviso", texto: `Lo esperado queda dentro del número mágico, pero si el mes sale flojo cada ${r.uno} saldría más cara de lo que aguanta el negocio: vigílalo las primeras dos semanas.` };
  } else if (esperado.frente === "dentro") {
    veredicto = { tono: "ok", texto: `Hasta en el escenario flojo cada ${r.uno} queda dentro del número mágico${esperado.llega ? ", y lo esperado llega a la meta de ventas" : ""}.` };
  }
  return { ...base, filas, veredicto };
}
