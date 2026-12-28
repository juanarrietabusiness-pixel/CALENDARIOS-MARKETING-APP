// ============================================================
// El RECORRIDO de los anuncios de un cliente: cinco pasos, uno detrás de otro, y en cada uno qué falta y a dónde ir.
//
//   1. Números      — los números del negocio (de ahí sale el número mágico).
//   2. Presupuesto  — cuánto se invierte este mes y de dónde sale esa cifra.
//   3. Plan         — el plan de campañas del mes, con sus piezas y sus textos.
//   4. Crear        — las campañas armadas (borrador) y subidas a Meta en pausa.
//   5. Mejorar      — revisar lo que corre: qué subir, qué renovar, qué pausar.
//
// Antes cada cosa estaba en su pestaña (Números y plan, Crear, Campañas) y nada decía por dónde empezar ni qué seguía.
// El recorrido NO reemplaza esas pestañas: las abre en el punto exacto. Y no bloquea: un paso a medias deja seguir,
// avisando de que el siguiente va «con datos por confirmar».
//
// El estado sale de lo GUARDADO (D1): al abrirlo no se le pregunta nada a Meta. Todo puro; la misma forma que
// lib/primerosPasos.js.
// ============================================================

/** Hace cuántos días se revisó lo que corre para darlo por reciente. */
export const DIAS_REVISION_RECIENTE = 7;

const dias = (desde, hoy) => {
  if (!desde || !hoy) return null;
  const a = Date.parse(`${String(desde).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(hoy).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
};

const ORIGEN = {
  escrita: "escrito en el plan de este mes",
  presupuesto: "el presupuesto escrito en los números del negocio",
  meta: "lo que pide la meta de ventas",
  "meta-ads": "lo que gastó la cuenta en 30 días (sin confirmar)",
};

/**
 * Los cinco pasos con su estado. Entradas (todas de lo guardado):
 *  · numeroMagico: { valor, falta: [{ texto }] }   · plan: el plan del mes (lib/planCiclo.js) o null
 *  · guardado: lo guardado del plan ({ actualizado })   · falta: `loQueFalta(plan)` (lib/planCompleto.js)
 *  · borradores: cuántos hay   · cuenta: tiene cuenta publicitaria asignada
 *  · creadas: campañas creadas desde la app (historial)   · activos: anuncios que corren (lo último leído de Meta)
 *  · revisadaAt: la última revisión de una persona   · graves: avisos graves del último repaso diario
 * → [{ id, n, nombre, estado: "hecho"|"medias"|"pendiente", texto, aviso?, arreglo: { etiqueta, ir: [pestaña, sección] } }]
 * `medias`: se puede seguir, con datos por confirmar. Pura.
 */
export function pasosDelRecorrido({
  numeroMagico = null, plan = null, guardado = null, falta = null, borradores = 0, cuenta = false, creadas = 0, activos = 0,
  revisadaAt = null, graves = 0, hoy = "", moneda = "USD",
} = {}) {
  const dinero = (n) => `${moneda === "USD" ? "$" : `${moneda} `}${Number(n).toLocaleString("es", { maximumFractionDigits: 2 })}`;
  const pasos = [];

  // 1. Números
  const magico = numeroMagico?.valor > 0;
  const faltaNumero = numeroMagico?.falta?.[0]?.texto ?? "";
  pasos.push({
    id: "numeros", nombre: "Los números del negocio",
    estado: magico ? "hecho" : numeroMagico?.empezado ? "medias" : "pendiente",
    texto: magico
      ? `Número mágico: ${dinero(numeroMagico.valor)} por ${numeroMagico.resultado || "resultado"}. Es lo máximo que se puede pagar sin perder dinero.`
      : faltaNumero || "Con el ticket, los costos y la meta de ventas sale el número mágico: lo máximo a pagar por cada resultado sin perder dinero.",
    arreglo: { etiqueta: magico ? "Ver los números" : "Completar los números", ir: ["marca", "negocio"] },
  });

  // 2. Presupuesto
  const inversion = plan?.inversion > 0 ? plan.inversion : 0;
  const porConfirmar = plan?.inversionDe === "meta-ads";
  pasos.push({
    id: "presupuesto", nombre: "El presupuesto del mes",
    estado: inversion ? (porConfirmar ? "medias" : "hecho") : "pendiente",
    texto: inversion
      ? `${dinero(plan.total?.mes > 0 ? plan.total.mes : inversion)} este mes: ${ORIGEN[plan.inversionDe] ?? "de los números del negocio"}.${plan.inversionDeLaMeta ? ` La meta de ventas pediría ${dinero(plan.inversionDeLaMeta)}.` : ""}`
      : "Todavía no hay presupuesto: escríbelo en los números del negocio o en el plan de este mes.",
    ...(inversion && !magico ? { aviso: "Sin número mágico no se puede saber si este presupuesto alcanza." } : {}),
    arreglo: { etiqueta: inversion ? "Cambiarlo o simularlo" : "Poner el presupuesto", ir: ["anuncios", "numeros"] },
  });

  // 3. Plan
  const nCampanas = plan?.campanas?.length ?? 0;
  const abierto = Boolean(guardado?.actualizado);
  const completo = Boolean(falta?.listo);
  pasos.push({
    id: "plan", nombre: "El plan de campañas",
    estado: !nCampanas ? "pendiente" : completo && abierto ? "hecho" : "medias",
    texto: !nCampanas
      ? "El plan dice qué campañas hacer, con cuánto dinero, a quién y con qué anuncios."
      : `${nCampanas === 1 ? "1 campaña" : `${nCampanas} campañas`}${plan.pocas ? " (pocas a propósito: el presupuesto es bajo)" : ""}. ${completo ? "Cada anuncio tiene su pieza y sus textos." : falta?.resumen || "Revísalo y complétalo."}`,
    ...(nCampanas && !inversion ? { aviso: "El plan sale sin cifras hasta que haya presupuesto." } : {}),
    arreglo: { etiqueta: !nCampanas ? "Abrir el plan" : completo ? "Ver el plan" : "Completar lo que falta", ir: ["anuncios", "numeros"] },
  });

  // 4. Crear
  const corriendo = activos > 0;
  pasos.push({
    id: "crear", nombre: "Crear las campañas",
    estado: corriendo || creadas > 0 ? "hecho" : borradores > 0 ? "medias" : "pendiente",
    texto: corriendo
      ? `${activos === 1 ? "Hay 1 anuncio corriendo" : `Hay ${activos} anuncios corriendo`}${borradores ? `, y ${borradores === 1 ? "1 borrador" : `${borradores} borradores`} por terminar` : ""}.`
      : creadas > 0 ? `${creadas === 1 ? "1 campaña creada" : `${creadas} campañas creadas`} desde aquí${borradores ? `, y ${borradores === 1 ? "1 borrador" : `${borradores} borradores`} por terminar` : ""}.`
        : borradores > 0 ? `${borradores === 1 ? "Hay 1 borrador" : `Hay ${borradores} borradores`}: revísalo y súbelo a Meta en pausa.`
          : "Desde el plan, «Armar en Anuncios» deja cada campaña como borrador. Se revisa y se sube a Meta en pausa: nada gasta hasta encenderla.",
    ...(!cuenta ? { aviso: "Este cliente no tiene cuenta publicitaria asignada: se puede armar el borrador, pero no subirlo." } : {}),
    arreglo: { etiqueta: borradores > 0 ? "Seguir el borrador" : "Crear una campaña", ir: ["anuncios", borradores > 0 || corriendo || creadas > 0 || !nCampanas ? "crear" : "numeros"] },
  });

  // 5. Mejorar
  const hace = dias(revisadaAt, hoy);
  const reciente = hace !== null && hace <= DIAS_REVISION_RECIENTE;
  pasos.push({
    id: "mejorar", nombre: "Revisar y mejorar",
    estado: !corriendo ? "pendiente" : reciente && !graves ? "hecho" : "medias",
    texto: !corriendo
      ? "Cuando haya anuncios corriendo, aquí se ve qué subir, qué renovar y qué pausar."
      : graves ? `${graves === 1 ? "Hay 1 cosa grave" : `Hay ${graves} cosas graves`} del último repaso: míralas antes que nada.`
        : reciente ? `Revisado ${hace === 0 ? "hoy" : hace === 1 ? "ayer" : `hace ${hace} días`}. Conviene mirarlo una vez por semana.`
          : hace === null ? "Nadie ha revisado todavía lo que corre." : `La última revisión fue hace ${hace} días: toca mirarlo.`,
    arreglo: { etiqueta: "Ver las campañas", ir: ["anuncios", "campanas"] },
  });

  return pasos.map((p, i) => ({ ...p, n: i + 1 }));
}

/**
 * Cuántos anuncios corren según lo último que se leyó de Meta (`anuncios_clientes.en_pauta`, la forma de
 * lib/enPauta.js): los de publicaciones que siguen en pauta más los que no son una publicación del calendario. Pura.
 */
export function anunciosActivosDe(enPauta) {
  const e = enPauta && typeof enPauta === "object" ? enPauta : {};
  const sin = e.sinPublicacion && typeof e.sinPublicacion === "object" ? e.sinPublicacion : {};
  let n = (Number(sin.nuevo) || 0) + (Number(sin.otra) || 0) + (Number(sin.sinDato) || 0);
  for (const p of Object.values(e.publicaciones && typeof e.publicaciones === "object" ? e.publicaciones : {})) {
    if (p?.activo) n += Array.isArray(p.anuncios) ? Math.max(1, p.anuncios.length) : 1;
  }
  return n;
}

/** Por cuál va: el primero que no está hecho (null si están todos), y cuántos van. Pura. */
export function resumenDelRecorrido(pasos = []) {
  const hechos = pasos.filter((p) => p.estado === "hecho").length;
  const siguiente = pasos.find((p) => p.estado !== "hecho") ?? null;
  return { hechos, total: pasos.length, siguiente: siguiente?.id ?? null, completo: pasos.length > 0 && !siguiente };
}
