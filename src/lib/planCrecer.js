// ============================================================
// EL PLAN PARA CRECER (28 de diciembre)
//
// La revisión 3Q ya decía «súbele un 20 %» a lo que funciona, pero cada consejo era suelto: no decía cuándo toca la
// siguiente subida, hasta dónde, cuándo NO seguir ni qué hacer si al subir se estropea. Esto junta esos consejos en un
// plan de cuatro semanas por cada conjunto (o campaña con el presupuesto arriba) que está sano y con resultados de
// sobra:
//
//   · SUBIR de a 20 %, y entre una subida y la siguiente, los días que el Manual manda esperar tras un cambio
//     (`diasCambio`, 5 de partida): más de golpe o más seguido reinicia el aprendizaje.
//   · CON TECHO: como mucho el doble de donde empezó en las cuatro semanas, y sin pasarse del presupuesto del mes
//     que el cliente aprobó en su plan (si lo hay).
//   · CON FRENOS: antes de cada subida, que el resultado siga costando menos que el número mágico y que la
//     frecuencia no pase de la de su etapa.
//   · VOLVER ATRÁS: si tras una subida hecha desde aquí el resultado cuesta más que el número mágico, se propone
//     volver al presupuesto anterior (queda guardado en el historial con su número).
//   · HACIA LOS LADOS: lo que funciona pero ya cansó a su público, o llegó a su techo, no se sube: se duplica con
//     un público nuevo.
//   · NO DEPENDER DE UNO: si un solo conjunto se lleva casi todo el gasto, se dice antes de seguir subiendo.
//
// NADA SUBE SOLO: el plan sólo propone. Cada subida la pulsa una persona con permiso y la confirma (es dinero), y
// las fechas se pueden dejar como tareas del cliente. No decide quién está sano: eso es el veredicto de la revisión
// (src/lib/tresQ.js); aquí sólo se ordena en el tiempo. PURA.
// ============================================================

import { formatoMoneda } from "./anuncios.js";
import { diasEntre, sumarDias } from "./agenda.js";
import { UMBRALES_3Q } from "./umbrales3q.js";

export const CRECER = Object.freeze({
  /** Cuánto se sube cada vez. */
  subida: 0.2,
  /** El horizonte del plan. */
  semanas: 4,
  /** En ese horizonte, como mucho estas veces el presupuesto de partida. */
  topeVeces: 2,
  /** Un conjunto con esta parte del gasto de la semana: la cuenta depende de él. */
  concentracion: 0.7,
  /** Tras subir, cuántos días se le dan antes de juzgar si hay que volver. */
  diasParaVolver: 3,
  /** Cuántos «todavía no» se enseñan con su porqué. */
  maxNoListas: 6,
});

const r2 = (n) => Math.round(n * 100) / 100;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** «12 ene», para las fechas del plan. */
export const diaCorto = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f)) ? `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}` : "");

// Por qué algo todavía no está para subir, según su veredicto de la revisión.
const TODAVIA_NO = Object.freeze({
  pronto: "Aún no hay datos suficientes para saber si funciona.",
  espera: "Se cambió hace poco: está aprendiendo.",
  sano: "Va bien, pero sin margen para subir: hace falta que cada resultado cueste bastante menos que el número mágico, con 5 resultados o más en la semana.",
  vigilar: "Hay algo que vigilar antes de meterle más dinero.",
  mejorar: "Primero hay que mejorarlo (mira su panel 3Q).",
  renovar: "Sus anuncios están cansados: primero piezas nuevas.",
  revisar: "No está entregando: primero hay que ver por qué.",
  apagar: "Cuesta más que el número mágico: no se le sube.",
});

/** Las unidades con presupuesto propio: el conjunto, o la campaña si el presupuesto va arriba. */
function unidadesDe(campanas) {
  const salida = [];
  for (const c of campanas ?? []) {
    if (c.cbo && Number(c.presupuestoDiario) > 0) {
      salida.push({ x: c, c, nivel: "campana" });
      continue;
    }
    for (const s of c.conjuntos ?? []) {
      if (Number(s.presupuestoDiario) > 0) salida.push({ x: s, c, nivel: "conjunto" });
    }
  }
  return salida;
}

/** La frecuencia que aguanta su etapa: la que ya calculó la Q2 de la revisión o, si no, la de públicos nuevos. */
const topeDeFrecuencia = (x, u) => x.q2?.metricas?.find?.((m) => m.id === "frecuencia")?.tope ?? u.frecuencia;

/**
 * Las subidas de una unidad lista: [{ fecha, de, a }] desde `desde`, cada `dias`, hasta el horizonte, el techo de la
 * unidad o el del mes. → { pasos, corte } con `corte`: "" · "tope" (llegó al doble) · "mes" (no cabe en el plan).
 */
function subidasDe({ diario, desde, hoy, dias, hueco }) {
  const pasos = [];
  const fin = sumarDias(hoy, CRECER.semanas * 7);
  const tope = r2(diario * CRECER.topeVeces);
  let de = diario;
  let fecha = desde;
  let corte = "";
  while (fecha <= fin) {
    const a = r2(de * (1 + CRECER.subida));
    if (a > tope) { corte = "tope"; break; }
    if (hueco != null && a - diario > hueco + 0.005) { corte = "mes"; break; }
    pasos.push({ fecha, de, a });
    de = a;
    fecha = sumarDias(fecha, dias);
  }
  return { pasos, corte, tope };
}

/**
 * Crecer hacia los lados: QUÉ público nuevo probar, del más parecido a lo que ya funciona al más distinto. Se prueba
 * uno a la vez, con el mismo anuncio y el mismo presupuesto del conjunto que funciona: así se sabe qué fue.
 */
export const OTROS_PUBLICOS = Object.freeze([
  "Intereses parecidos a los que ya funcionan: del mismo tema, no del mismo nombre (si funciona «decoración», prueba «muebles» o «mudanzas»).",
  "El mismo público un poco más abierto: sube la edad máxima o suma otra ciudad (o el país entero).",
  "Un público similar sacado de OTRA fuente: si el de hoy sale de quienes interactuaron, uno de quienes compraron o de tu lista de clientes (y al revés).",
  "La misma gente que ya te conoce, con otras fechas: quienes interactuaron en 90 o 180 días en vez de 30.",
]);

/**
 * El plan para crecer de una cuenta. `campanas`: las de la revisión (`revisar()`), con sus veredictos; `presupuestos`:
 * el último cambio de presupuesto hecho desde la aplicación por objeto ({ id: { antes, despues, fecha } });
 * `presupuestoMes`: el total del plan del mes ({ total }) o null. →
 * { listas, lados, volver, noListas, concentracion, techoMes, frenos, resumen, hay }
 */
export function planParaCrecer({ campanas = [], umbrales = UMBRALES_3Q, hoy = "", moneda = "USD", presupuestos = {}, presupuestoMes = null } = {}) {
  const u = { ...UMBRALES_3Q, ...umbrales };
  const d = (n) => formatoMoneda(n, moneda);
  const dias = Math.max(1, Number(u.diasCambio) || 5);
  const unidades = unidadesDe(campanas);
  const totalDiario = r2(unidades.reduce((s, { x }) => s + Number(x.presupuestoDiario), 0));
  // Lo que cabe en el mes: el plan aprobado, repartido en 30 días, menos lo que ya se gasta al día.
  const techoDiario = presupuestoMes?.total > 0 ? r2(presupuestoMes.total / 30) : null;
  let hueco = techoDiario != null ? Math.max(0, r2(techoDiario - totalDiario)) : null;

  const listas = [];
  const lados = [];
  const volver = [];
  const noListas = [];
  for (const { x, c, nivel } of unidades) {
    const v = x.veredicto?.id ?? "";
    const diario = Number(x.presupuestoDiario);
    const c7 = x.ventanas?.[7] ?? null;
    const ref = Number(c.referencia?.ref) || 0;
    const ultimo = presupuestos?.[x.id] ?? null;
    const desdeCambio = ultimo?.fecha && hoy ? diasEntre(ultimo.fecha, hoy) : null;
    const base = {
      id: String(x.id), nivel, nombre: x.nombre ?? "", campana: c.nombre ?? "", diario, aqui: nivel === "conjunto",
      costo: c7?.costoPorResultado ?? null, referencia: ref || null, frecuencia: c7?.frecuencia ?? null, enlace: x.enlace ?? "",
    };
    // Se subió desde aquí y ahora cuesta más que el número mágico: volver al de antes.
    const subio = ultimo && Number(ultimo.despues) > Number(ultimo.antes) && Number(ultimo.antes) > 0;
    if (subio && desdeCambio != null && desdeCambio >= CRECER.diasParaVolver && ref > 0 && c7?.costoPorResultado > ref && Math.abs(diario - Number(ultimo.despues)) < 0.01) {
      volver.push({
        ...base, anterior: Number(ultimo.antes), fecha: ultimo.fecha,
        texto: `Se subió el ${diaCorto(ultimo.fecha)} de ${d(ultimo.antes)} a ${d(ultimo.despues)} al día y ahora cada resultado cuesta ${d(c7.costoPorResultado)}, más que tu número mágico (${d(ref)}). Vuelve a ${d(ultimo.antes)} al día y espera a que se estabilice.`,
      });
      continue;
    }
    if (v === "duplicar") {
      lados.push({
        ...base, motivo: "cansado", opciones: OTROS_PUBLICOS,
        texto: "Funciona, pero su público ya lo vio demasiadas veces. Antes de apagarlo, refréscalo: súbele dos o tres anuncios nuevos (otra pieza, otro arranque) a este mismo conjunto. Si con anuncios nuevos sigue cansado, duplícalo con un público nuevo y deja éste como está.",
      });
      continue;
    }
    if (v === "escalar") {
      const espera = desdeCambio != null && desdeCambio < dias;
      const desde = espera ? sumarDias(ultimo.fecha, dias) : hoy;
      const { pasos, corte, tope } = subidasDe({ diario, desde, hoy, dias, hueco });
      if (!pasos.length) {
        lados.push({
          ...base, motivo: corte === "mes" ? "mes" : "techo", ...(corte === "mes" ? {} : { opciones: OTROS_PUBLICOS }),
          texto: corte === "mes"
            ? `Está para subir, pero ya no cabe en el presupuesto del mes (${d(presupuestoMes.total)}). Para subirle hay que acordar con el cliente una inversión mayor y cambiarla en el plan.`
            : "Está para subir, pero ya llegó a su techo: crece hacia los lados (duplícalo con un público nuevo).",
        });
        continue;
      }
      // Lo que esta unidad se lleva del hueco del mes ya no está para la siguiente.
      if (hueco != null) hueco = Math.max(0, r2(hueco - (pasos.at(-1).a - diario)));
      listas.push({
        ...base, pasos, tope, corte, espera, frecuenciaMax: topeDeFrecuencia(x, u),
        estado: espera ? `Se cambió el ${diaCorto(ultimo.fecha)}: la próxima subida toca el ${diaCorto(desde)}.` : "Lista para la primera subida hoy.",
        final: pasos.at(-1).a,
      });
      continue;
    }
    if (TODAVIA_NO[v]) noListas.push({ id: String(x.id), nombre: x.nombre ?? "", campana: c.nombre ?? "", porque: TODAVIA_NO[v] });
  }

  // ¿La cuenta depende de un solo conjunto? (con lo gastado en 7 días, por conjunto).
  const conjuntos = (campanas ?? []).flatMap((c) => (c.conjuntos ?? []).map((s) => ({ nombre: s.nombre ?? "", gasto: Number(s.ventanas?.[7]?.gasto) || 0 })));
  const gastado = conjuntos.reduce((s, x) => s + x.gasto, 0);
  const mayor = conjuntos.slice().sort((a, b) => b.gasto - a.gasto)[0];
  const parte = gastado > 0 && mayor ? mayor.gasto / gastado : 0;
  const algoQueCrecer = listas.length + lados.length > 0;
  const concentracion = parte >= CRECER.concentracion && (conjuntos.length > 1 || algoQueCrecer)
    ? {
      nombre: mayor.nombre, parte: Math.round(parte * 100), unico: conjuntos.length === 1,
      texto: `${conjuntos.length === 1 ? "Todo el gasto" : `El ${Math.round(parte * 100)} % del gasto`} de la semana va a un solo conjunto («${mayor.nombre}»). Si se cansa, la cuenta se queda sin resultados: abre un segundo público antes de la tercera subida.`,
    }
    : null;

  const frenos = [
    "Antes de cada subida: que cada resultado siga costando menos que tu número mágico.",
    `Que la frecuencia no pase de la de su etapa (${String(u.frecuencia).replace(".", ",")} en públicos nuevos): si pasa, ya no se sube, se duplica con otro público.`,
    `Entre una subida y la siguiente, ${dias} días: más seguido o más de un 20 % reinicia el aprendizaje.`,
    "Si tras subir cuesta más que el número mágico, se vuelve al presupuesto anterior (queda guardado: es un botón).",
  ];
  const partes = [
    listas.length ? `${listas.length} ${listas.length === 1 ? "lista para subir" : "listas para subir"}` : "",
    lados.length ? `${lados.length} para crecer hacia los lados` : "",
    volver.length ? `${volver.length} para volver atrás` : "",
  ].filter(Boolean);
  return {
    listas, lados, volver, noListas: noListas.slice(0, CRECER.maxNoListas), masNoListas: Math.max(0, noListas.length - CRECER.maxNoListas),
    concentracion, frenos, dias,
    techoMes: techoDiario != null ? { total: presupuestoMes.total, diario: techoDiario, usado: totalDiario } : null,
    hay: partes.length > 0,
    resumen: partes.length ? `${partes.join(", ")}.` : unidades.length ? "Nada para subir todavía." : "",
  };
}

/** El título de la tarea de una subida del plan (la fecha va en la tarea). Pura. */
export const tareaDeSubida = (unidad, paso, moneda = "USD") =>
  `Anuncios: revisar «${unidad.nombre}» y, si sigue por debajo del número mágico, subir de ${formatoMoneda(paso.de, moneda)} a ${formatoMoneda(paso.a, moneda)} al día`.slice(0, 200);

/** El plan en texto, para el asistente y Claude (`revisar_campanas`). Pura. */
export function textoDelPlanParaCrecer(plan, moneda = "USD") {
  if (!plan?.hay) return "";
  const d = (n) => formatoMoneda(n, moneda);
  const lineas = ["PLAN PARA CRECER (nada sube solo: cada subida la confirma la persona):"];
  for (const l of plan.volver) lineas.push(`- VOLVER ATRÁS «${l.nombre}»: ${l.texto}`);
  for (const l of plan.listas) {
    lineas.push(`- SUBIR «${l.nombre}» (${l.campana}), hoy ${d(l.diario)} al día. ${l.estado} ${l.pasos.map((p) => `${diaCorto(p.fecha)}: ${d(p.a)}`).join(" · ")}. Techo: ${d(l.tope)}.`);
  }
  for (const l of plan.lados) lineas.push(`- HACIA LOS LADOS «${l.nombre}»: ${l.texto}`);
  if (plan.lados.some((l) => l.opciones?.length)) lineas.push(`  Qué público nuevo probar (uno a la vez, con el mismo anuncio y el mismo presupuesto): ${OTROS_PUBLICOS.map((o, i) => `${i + 1}) ${o}`).join(" ")}`);
  if (plan.concentracion) lineas.push(`- OJO: ${plan.concentracion.texto}`);
  lineas.push(`Frenos: ${plan.frenos.join(" ")}`);
  return lineas.join("\n");
}
