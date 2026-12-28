// ============================================================
// «Un plan que se completa»: lo que le FALTA al plan de un mes, en una sola lista, y el SIMULADOR dentro del plan.
//
// · loQueFalta(plan)        — qué textos faltan por escribir, qué piezas faltan por producir y qué hay en rojo. Lo usan
//                             el botón «Completar lo que falta» del plan y el recorrido de Anuncios (su paso 3).
// · simulacionDelPlan(...)  — qué daría el presupuesto DEL PLAN con las métricas de la cuenta (o las que se escriban):
//                             tres escenarios moviendo el CTR, la conversión y el CPM, y cada uno frente al número
//                             mágico (cumple, casi cumple —hasta un 20 % más caro— o no cumple) y a la meta de
//                             ventas. Son los mismos `escenarios` de los números del negocio (lib/numerosNegocio.js):
//                             aquí sólo cambia el dinero (el del plan) y la comparación.
// · AYUDA_SIMULADOR         — qué es cada dato del simulador, en una frase, y dónde se ve en el Ads Manager de Meta.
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

/**
 * «Casi cumple»: hasta este porcentaje MÁS CARO que el número mágico. No es una cifra del negocio: sólo separa «por
 * poco» de «lejos» al comparar un escenario con el número mágico.
 */
export const CASI_MAGICO = 20;

/**
 * Cómo queda un costo frente al número mágico: "dentro" (cumple), "casi" (hasta CASI_MAGICO % más caro) o "fuera" (no
 * cumple); null si falta alguno de los dos. Pura.
 */
export function frenteAlMagico(costo, magico) {
  if (!(magico > 0) || !(costo > 0)) return null;
  if (costo <= magico) return "dentro";
  return costo <= magico * (1 + CASI_MAGICO / 100) ? "casi" : "fuera";
}

/** Los tres estados, dichos en la tabla del simulador. */
export const NOMBRE_FRENTE = Object.freeze({
  dentro: "cumple el número mágico",
  casi: `casi cumple (hasta ${CASI_MAGICO} % más caro)`,
  fuera: "no cumple: más caro que el número mágico",
});

/**
 * Qué es cada dato del simulador (`que`, una frase) y dónde se ve en Meta (`donde`: la columna del Ads Manager o la
 * cuenta con dos columnas). Los nombres de las columnas son los del Ads Manager en español a la fecha de escribirlo y
 * NO se comprobaron contra la pantalla real de Meta, que los cambia: si no aparece con ese nombre, se busca en
 * «Columnas → Personalizar columnas».
 */
export const AYUDA_SIMULADOR = Object.freeze({
  gasto: { que: "El dinero que este plan le pone a los anuncios en el mes.", donde: "En el Ads Manager, la columna «Importe gastado»." },
  cpm: { que: "Lo que cuesta que tus anuncios se muestren mil veces.", donde: "En el Ads Manager, la columna «CPM (costo por mil impresiones)»." },
  frecuencia: { que: "Cuántas veces, en promedio, ve tus anuncios cada persona.", donde: "En el Ads Manager, la columna «Frecuencia»." },
  ctrUnico: { que: "De cada 100 veces que se muestra un anuncio, cuántas personas distintas tocan su enlace.", donde: "No es una columna: divide «Clics únicos en el enlace» entre «Impresiones» y multiplica por 100. (No es el «CTR único» de Meta, que se calcula sobre las personas alcanzadas.)" },
  pctConversion: { que: "De cada 100 personas que tocan el anuncio, cuántas te escriben.", donde: "Divide «Conversaciones con mensajes iniciadas» entre «Clics únicos en el enlace» y multiplica por 100." },
  ctrSaliente: { que: "De cada 100 veces que se muestra un anuncio, cuántas acaban en un clic que saca a la persona de Facebook o Instagram hacia tu página.", donde: "En el Ads Manager, la columna «CTR saliente (porcentaje de clics salientes)»." },
  pctVisitas: { que: "De cada 100 clics hacia tu página, cuántos esperan a que la página cargue.", donde: "Divide «Visitas a la página de destino» entre «Clics salientes» y multiplica por 100." },
  pctCompras: { que: "De cada 100 visitas a tu página, cuántas acaban en una compra.", donde: "Divide «Compras» entre «Visitas a la página de destino» y multiplica por 100 (las compras las cuenta el píxel)." },
  valorPromedio: { que: "Cuánto deja, en promedio, cada compra.", donde: "Divide «Valor de conversión de compras» entre «Compras»." },
});

/** Qué es cada columna del resultado, por modo. */
const AYUDA_RESULTADO = Object.freeze({
  conversaciones: [
    { id: "resultados", nombre: "Conversaciones", que: "Las personas que te escribirían en el mes con ese dinero.", donde: "En el Ads Manager, la columna «Conversaciones con mensajes iniciadas»." },
    { id: "costo", nombre: "Costo de cada una", que: "Lo que costaría cada conversación; se compara con tu número mágico (lo más que puedes pagar por una sin perder).", donde: "En el Ads Manager, la columna «Costo por conversación con mensajes iniciada»." },
    { id: "ventas", nombre: "Ventas estimadas", que: "Lo que se vendería: las conversaciones, por las que acaban comprando, por lo que deja una venta (los dos últimos son los números del negocio).", donde: "No se ve en Meta: las ventas por WhatsApp las sabe el negocio." },
  ],
  compras: [
    { id: "resultados", nombre: "Compras", que: "Las compras que habría en la web en el mes con ese dinero.", donde: "En el Ads Manager, la columna «Compras»." },
    { id: "costo", nombre: "Costo de cada una", que: "Lo que costaría cada compra; se compara con tu número mágico (lo más que puedes pagar por una sin perder).", donde: "En el Ads Manager, la columna «Costo por compra»." },
    { id: "ventas", nombre: "Ventas estimadas", que: "Lo que dejarían esas compras: las compras por el valor promedio de una.", donde: "En el Ads Manager, la columna «Valor de conversión de compras»." },
  ],
});

/** Cómo se llama el resultado de cada modo, en palabras llanas. */
const RESULTADO = {
  conversaciones: { clave: "conversaciones", costo: "costoConversacion", uno: "conversación", muchos: "conversaciones" },
  compras: { clave: "compras", costo: "costoCompra", uno: "compra", muchos: "compras" },
};

/**
 * La simulación del plan. `gasto`: el dinero del plan (el total del mes si lleva temporada; si no, la inversión).
 * `entradas`: lo que la persona escribió encima de lo prellenado ({ cpm, ctrUnico, … }; vacío = lo de la cuenta).
 * → { modo, campos: [{ id, valor, origen, que, donde }], faltan: [id…], gasto,
 *     filas: [{ id, nombre, como, resultados, costo, ventas, frente: "dentro"|"casi"|"fuera"|null, llega: bool|null }] | [],
 *     meta, magico, ayuda: [{ id, nombre, que, donde }] (las columnas del resultado),
 *     veredicto: { tono: "ok"|"aviso"|"mal"|"", texto } }
 * `frente`: el costo frente al número mágico, en tres estados (`frenteAlMagico`): cumple, casi cumple o no cumple.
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
    return { id: c, valor: tiene ? escrito : pre.valores[c] ?? null, origen: tiene ? "escrito" : pre.origen[c] ?? "", que: AYUDA_SIMULADOR[c]?.que ?? "", donde: AYUDA_SIMULADOR[c]?.donde ?? "" };
  });
  const faltan = campos.filter((c) => !(c.valor > 0)).map((c) => c.id);
  const v = valoresDe(negocio ?? {}, { tasaDefecto });
  const meta = v.metaVentas > 0 ? v.metaVentas : null;
  const magico = numeroMagico?.valor > 0 ? numeroMagico.valor : null;
  const base = { modo, campos, faltan, gasto, meta, magico, ayuda: AYUDA_RESULTADO[modo] ?? AYUDA_RESULTADO.conversaciones };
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
      frente: frenteAlMagico(costo, magico),
      llega: meta && ventas !== null ? ventas >= meta : null,
    };
  });
  const [conservador, esperado] = filas;
  let veredicto = { tono: "", texto: `Con estas métricas, lo esperado son unas ${Math.round(esperado.resultados)} ${r.muchos} en el mes.` };
  if (esperado.frente === "fuera") {
    veredicto = { tono: "mal", texto: `Con estas métricas cada ${r.uno} saldría más cara que el número mágico: antes de gastar el mes entero, mejora los anuncios o el destino, o revisa los números del negocio.` };
  } else if (esperado.frente === "casi") {
    veredicto = { tono: "aviso", texto: `Con estas métricas cada ${r.uno} saldría un poco más cara que el número mágico (hasta un ${CASI_MAGICO} % más): casi cumple. Se puede empezar, pero vigílalo la primera semana y mejora el anuncio o la atención antes de subir el presupuesto.` };
  } else if (esperado.llega === false) {
    veredicto = { tono: "aviso", texto: "Con este presupuesto, lo esperado no llega a la meta de ventas: o la meta es alta para este dinero, o hay que mejorar lo que convierte (el anuncio, la atención por WhatsApp o la página)." };
  } else if (esperado.frente === "dentro" && conservador.frente === "fuera") {
    veredicto = { tono: "aviso", texto: `Lo esperado queda dentro del número mágico, pero si el mes sale flojo cada ${r.uno} saldría más cara de lo que aguanta el negocio: vigílalo las primeras dos semanas.` };
  } else if (esperado.frente === "dentro" && conservador.frente === "casi") {
    veredicto = { tono: "ok", texto: `Lo esperado cumple el número mágico y, si el mes sale flojo, cada ${r.uno} quedaría por poco encima (casi cumple)${esperado.llega ? "; lo esperado llega a la meta de ventas" : ""}.` };
  } else if (esperado.frente === "dentro") {
    veredicto = { tono: "ok", texto: `Hasta en el escenario flojo cada ${r.uno} queda dentro del número mágico${esperado.llega ? ", y lo esperado llega a la meta de ventas" : ""}.` };
  }
  return { ...base, filas, veredicto };
}
