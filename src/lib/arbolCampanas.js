// ============================================================
// El ÁRBOL de campañas de un cliente (pestaña Anuncios → Campañas): campaña › conjunto › anuncio, como el Ads Manager,
// con el veredicto 3Q de cada fila.
//
// Junta dos lecturas que ya existían, sin pedirle a Meta nada nuevo:
//   · la REVISIÓN 3Q (worker/lib/revision3q.js → `revisar()` de tresQ.js): lo ENCENDIDO, con sus cifras de 30, 14 y 7
//     días, su número mágico, su veredicto y su semáforo por campaña, conjunto y anuncio;
//   · la LISTA de campañas de la cuenta (/campanas): todas, también las que están en pausa, con las cifras del rango;
//   · y, al abrir una campaña, su DETALLE (/campanas/:id): los conjuntos y anuncios en pausa que la revisión no lee.
// Lo que viene de la revisión manda; lo de la lista sólo añade lo que la revisión no tiene (sin veredicto: «En pausa»).
//
// Las columnas son un registro (`COLUMNAS`): cada una dice cómo se lee de una fila y en qué unidad. La pestaña escoge
// cuáles ve; el paso de las columnas propias (preajustes y fórmulas) se apoya aquí. Puro: lo comparte la pantalla y
// sus tests.
// ============================================================

import { evaluarFormula } from "./columnasAnuncios.js";
import { nombreDeNivel } from "./consciencia.js";
import { cifras3q, tipoDeResultado, etapaDeNombre, enlaceAdsManager, referencia, NOMBRE_RESULTADO, ETAPAS_REVISION } from "./tresQ.js";

export const NIVELES_ARBOL = Object.freeze({ campana: "Campaña", conjunto: "Conjunto", anuncio: "Anuncio" });
export const VENTANAS_ARBOL = Object.freeze([30, 14, 7]);

const encendido = (status) => String(status ?? "").toUpperCase() === "ACTIVE";

/**
 * El canal de una campaña por su TIPO de resultado: la conversación es WhatsApp, la compra es la web y el cliente
 * potencial es un FORMULARIO. El formulario es un canal sólo de la TABLA (para que una campaña de formularios no se lea
 * como conversaciones de WhatsApp ni se mezcle con ellas): en los números del negocio no existe, y por eso sus filas no
 * llevan número mágico (lib/tresQ.js, `referencia`).
 */
export function canalDeTipo(tipo) {
  if (tipo === "conversacion") return "whatsapp";
  if (tipo === "compra") return "web";
  if (tipo === "cliente") return "formulario";
  return "";
}

/** Cómo se llama cada canal de la tabla, en su orden. */
export const CANALES_ARBOL = Object.freeze([["whatsapp", "WhatsApp"], ["web", "Web"], ["formulario", "Formularios"]]);
export const NOMBRE_CANAL_ARBOL = Object.freeze(Object.fromEntries(CANALES_ARBOL));

/** Los canales que hay en un árbol, en su orden (para ofrecer el selector sólo si hay más de uno). */
export const canalesDelArbol = (arbol = []) => CANALES_ARBOL.map(([id]) => id).filter((id) => arbol.some((c) => c.canal === id));

/**
 * Una columna que sólo dice algo en UN canal (el % de mensajes es de WhatsApp; el ROAS, de la web; el % que deja sus
 * datos, de los formularios): en una fila de otro canal va «—», no un 0 que parece un dato. Las filas sin canal claro
 * (tráfico, alcance, lo que está en pausa sin resultados) enseñan lo que traigan.
 */
const soloDe = (canal, leer) => (f, w) => {
  const suyo = canalDeTipo(f?.tipoResultado);
  return suyo && suyo !== canal ? null : leer(f, w);
};

const nombreEtapa = (id) => ETAPAS_REVISION.find((e) => e.id === id)?.nombre ?? "";

/** Una fila de la revisión (encendida), con lo que pinta el árbol. */
function deRevision(x, nivel, campana) {
  return {
    id: String(x.id), nivel, nombre: x.nombre || x.titulo || String(x.id), status: x.status || "ACTIVE", estado: x.estado || "ACTIVE",
    encendido: true, revisado: !x.veredicto?.heredado, ventanas: x.ventanas ?? {}, cifras: null,
    veredicto: x.veredicto ?? null, semaforo: x.semaforo ?? null, q1: x.q1 ?? "", q7: x.q7 ?? "", q2: x.q2 ?? null,
    tendencia: x.tendencia ?? null, muestra: x.muestra ?? null, anterior7: x.anterior7 ?? null,
    referencia: campana.referencia ?? null, tipoResultado: campana.tipoResultado ?? "", nombreResultado: campana.nombreResultado ?? "resultados",
    presupuestoDiario: x.presupuestoDiario ?? null, presupuestoTotal: x.presupuestoTotal ?? null, cbo: Boolean(x.cbo),
    aprendizaje: x.aprendizaje ?? "", enlace: x.enlace ?? "", miniatura: x.miniatura ?? "", titulo: x.titulo ?? "",
    publicacion: x.publicacion ?? null, sinPublicacion: x.sinPublicacion ?? null, conjuntoId: x.conjuntoId ?? "",
    // Para la tabla de comparar: lo que dice el anuncio y sus fechas (si la revisión los trae).
    texto: x.texto ?? "", creada: x.creada ?? "", actualizada: x.actualizada ?? "",
  };
}

/** Una fila de la lista o del detalle (cualquier estado, sin veredicto): sus cifras del rango pedido. */
function deLista(x, nivel, { objetivo, tipo, cuenta, referencia = null, nombreResultado = "" }) {
  const status = x.status ?? "";
  const presupuesto = x.presupuesto ?? {};
  return {
    id: String(x.id), nivel, nombre: x.nombre || x.titulo || String(x.id), status, estado: x.estado || status, encendido: encendido(status),
    revisado: false, ventanas: null, cifras: cifras3q(x.insights, objetivo, { tipo }), veredicto: null, semaforo: null, q1: "", q2: null,
    referencia, tipoResultado: tipo, nombreResultado: nombreResultado || NOMBRE_RESULTADO[tipo] || "resultados",
    presupuestoDiario: presupuesto.diario ?? null, presupuestoTotal: presupuesto.total ?? null, cbo: false, aprendizaje: "",
    enlace: enlaceAdsManager(cuenta, nivel, x.id), miniatura: x.miniatura ?? "", titulo: x.titulo ?? "", conjuntoId: String(x.conjuntoId ?? ""),
    publicacion: null, sinPublicacion: null,
  };
}

/**
 * El árbol entero. `revision`: lo que devuelve /revision (puede faltar: sin cuenta o mientras carga). `lista`: lo de
 * /campanas ({ campanas }). `detalles`: id de campaña → lo de /campanas/:id ({ conjuntos, anuncios }). `destino`: el
 * del negocio (para el canal de lo que no tiene resultados). → [campaña { …, conjuntos: [conjunto { …, anuncios }] }],
 * primero lo revisado (en el orden de la revisión: lo peor arriba) y después lo demás (encendido antes que en pausa).
 */
export function armarArbol({ revision = null, lista = null, detalles = {}, cuenta = "", destino = "" } = {}) {
  const revisadas = revision?.campanas ?? [];
  const vistas = new Set();
  const salida = [];

  for (const c of revisadas) {
    vistas.add(String(c.id));
    const fila = {
      ...deRevision(c, "campana", c), objetivo: c.objetivo ?? "", nombreObjetivo: c.nombreObjetivo ?? "",
      etapa: c.etapa || "", nombreEtapa: c.nombreEtapa || nombreEtapa(c.etapa), canal: canalDeTipo(c.tipoResultado) || canalPorDestino(destino),
      semaforoTotal: c.semaforoTotal ?? c.semaforo?.id ?? "",
    };
    const conjuntos = (c.conjuntos ?? []).map((s) => ({ ...deRevision(s, "conjunto", c), anuncios: [] }));
    const porConjunto = new Map(conjuntos.map((s) => [s.id, s]));
    const sueltos = [];
    for (const a of c.anuncios ?? []) {
      const n = deRevision(a, "anuncio", c);
      (porConjunto.get(String(a.conjuntoId)) ?? { anuncios: sueltos }).anuncios.push(n);
    }
    // Lo que está en pausa DENTRO de una campaña encendida: del detalle, si ya se abrió.
    sumarDetalle(fila, conjuntos, detalles[fila.id], { objetivo: fila.objetivo, tipo: fila.tipoResultado, cuenta, referencia: fila.referencia, nombreResultado: fila.nombreResultado });
    fila.conjuntos = conjuntos;
    fila.sueltos = sueltos;
    salida.push(fila);
  }

  const otras = (lista?.campanas ?? []).filter((c) => !vistas.has(String(c.id)));
  const ordenadas = [...otras].sort((a, b) => Number(encendido(b.status)) - Number(encendido(a.status)) || String(a.nombre).localeCompare(String(b.nombre), "es"));
  for (const c of ordenadas) {
    const tipo = tipoDeResultado(c.insights, c.objetivo, destino);
    const etapa = etapaDeNombre(c.nombre) || "";
    // El número mágico de su tipo de resultado (el mismo de la revisión), para comparar también lo que está en pausa.
    const ref = revision?.numeros ? referencia({ tipo, numeros: revision.numeros }) : null;
    const fila = {
      ...deLista(c, "campana", { objetivo: c.objetivo, tipo, cuenta, referencia: ref }), objetivo: c.objetivo ?? "", nombreObjetivo: "",
      etapa, nombreEtapa: nombreEtapa(etapa), canal: canalDeTipo(tipo) || canalPorDestino(destino), semaforoTotal: "",
      desdeApp: c.desdeApp ?? null,
    };
    const conjuntos = [];
    sumarDetalle(fila, conjuntos, detalles[fila.id], { objetivo: fila.objetivo, tipo, cuenta, referencia: ref, nombreResultado: fila.nombreResultado });
    fila.conjuntos = conjuntos;
    fila.sueltos = [];
    salida.push(fila);
  }
  return salida;
}

const canalPorDestino = (destino) => (destino === "web" ? "web" : destino === "whatsapp" ? "whatsapp" : "");

/** Mete en `conjuntos` (mutándolo) lo del detalle que la revisión no trajo: conjuntos y anuncios en pausa o nuevos. */
function sumarDetalle(campana, conjuntos, detalle, ctx) {
  if (!detalle) return;
  campana.detalleLeido = true;
  const porId = new Map(conjuntos.map((s) => [s.id, s]));
  for (const s of detalle.conjuntos ?? []) {
    if (porId.has(String(s.id))) continue;
    const n = { ...deLista(s, "conjunto", ctx), anuncios: [] };
    conjuntos.push(n);
    porId.set(n.id, n);
  }
  const ya = new Set(conjuntos.flatMap((s) => s.anuncios.map((a) => a.id)));
  for (const a of detalle.anuncios ?? []) {
    if (ya.has(String(a.id))) continue;
    const destino = porId.get(String(a.conjuntoId));
    if (destino) destino.anuncios.push(deLista(a, "anuncio", ctx));
  }
}

/** Las cifras de una fila en una ventana: las de la revisión si las tiene; si no, las del rango que se leyó. */
export const cifrasDe = (fila, ventana = 30) => (fila?.ventanas ? fila.ventanas[ventana] ?? null : fila?.cifras ?? null);

/** Las campañas de un canal ("" = todas). */
export const delCanal = (arbol, canal = "") => (canal ? arbol.filter((c) => c.canal === canal) : arbol);

/**
 * Cómo va el costo de una fila frente al número mágico de su campaña: «bien» (dentro), «caro» (por encima del número
 * mágico, sin pasar el equilibrio), «pierde» (pasa el equilibrio) o "" (sin número mágico o sin costo). En la web con
 * ROAS de equilibrio, por ROAS.
 */
export function tonoDelCosto(fila, ventana = 30) {
  const c = cifrasDe(fila, ventana);
  const r = fila?.referencia;
  if (!c || !r || !(r.ref > 0)) return "";
  if (r.porRoas && r.roasEquilibrio > 0 && c.roas > 0) return c.roas < r.roasEquilibrio ? "pierde" : r.roasObjetivo > 0 && c.roas < r.roasObjetivo ? "caro" : "bien";
  if (!(c.costoPorResultado > 0)) return c.gasto > 0 && !c.resultados ? (c.gasto >= r.ref ? "pierde" : "") : "";
  if (r.equilibrio > 0 && c.costoPorResultado > r.equilibrio) return "pierde";
  return c.costoPorResultado > r.ref ? "caro" : "bien";
}

/** Cuántas veces el número mágico cuesta una fila (1,6 = un 60 % más caro), o null. */
export function vecesElNumero(fila, ventana = 30) {
  const c = cifrasDe(fila, ventana);
  const ref = fila?.referencia?.ref;
  return c?.costoPorResultado > 0 && ref > 0 ? Math.round((c.costoPorResultado / ref) * 10) / 10 : null;
}

/** Lo que dice la columna 3Q de una fila: el semáforo si se revisó; si no, el estado de Meta. */
export function chip3q(fila) {
  if (fila?.semaforo && !fila.veredicto?.heredado) return { texto: fila.semaforo.texto, tono: fila.semaforo.tono, veredicto: fila.veredicto?.nombre ?? "" };
  if (fila?.veredicto?.heredado) return { texto: "Va con su conjunto", tono: "pausa", veredicto: "" };
  const s = String(fila?.status ?? "").toUpperCase();
  if (s === "PAUSED") return { texto: "En pausa", tono: "pausa", veredicto: "" };
  if (s === "ACTIVE") return { texto: fila?.nivel === "campana" ? "Sin revisar" : "Sin datos", tono: "pausa", veredicto: "" };
  return { texto: s ? s.toLowerCase() : "—", tono: "pausa", veredicto: "" };
}

/**
 * Las columnas que puede tener la tabla. `valor(fila, ventana)` → número o texto (null = «—»); `unidad`: «dinero»,
 * «%», «veces», «n» (número entero) o «texto». `menos`: menos es mejor (para el color).
 */
export const COLUMNAS = Object.freeze({
  // Del método
  tresq: { nombre: "Veredicto 3Q", corto: "3Q", unidad: "chip", valor: (f) => chip3q(f) },
  costo: { nombre: "Costo frente al número mágico", corto: "Costo por resultado", unidad: "dinero", valor: (f, w) => cifrasDe(f, w)?.costoPorResultado ?? null, menos: true, frenteAlNumero: true },
  etapa: { nombre: "Etapa del ciclo", corto: "Etapa", unidad: "texto", valor: (f) => (f.nivel === "campana" ? f.nombreEtapa || null : null) },
  nivel: { nombre: "Nivel de consciencia", corto: "Consciencia", unidad: "texto", valor: (f) => f.pieza?.nivel || null, dePieza: true },
  angulo: { nombre: "Ángulo de venta", corto: "Ángulo", unidad: "texto", valor: (f) => f.pieza?.angulo || null, dePieza: true },
  // Rendimiento
  resultados: { nombre: "Resultados", unidad: "n", valor: (f, w) => cifrasDe(f, w)?.resultados ?? null, conNombre: true },
  costoResultado: { nombre: "Costo por resultado", unidad: "dinero", valor: (f, w) => cifrasDe(f, w)?.costoPorResultado ?? null, menos: true },
  gasto: { nombre: "Importe gastado", corto: "Gasto", unidad: "dinero", valor: (f, w) => cifrasDe(f, w)?.gasto ?? null },
  presupuesto: { nombre: "Presupuesto", unidad: "presupuesto", valor: (f) => f.presupuestoDiario ?? f.presupuestoTotal ?? null },
  alcance: { nombre: "Alcance", unidad: "n", valor: (f, w) => cifrasDe(f, w)?.alcance ?? null },
  impresiones: { nombre: "Impresiones", unidad: "n", valor: (f, w) => cifrasDe(f, w)?.impresiones ?? null },
  frecuencia: { nombre: "Frecuencia", unidad: "veces", valor: (f, w) => cifrasDe(f, w)?.frecuencia || null, menos: true },
  cpm: { nombre: "CPM", unidad: "dinero", valor: (f, w) => cifrasDe(f, w)?.cpm ?? null, menos: true },
  // Interacción y clics
  ctrUnico: { nombre: "CTR único (enlace)", corto: "CTR único", unidad: "%", valor: (f, w) => cifrasDe(f, w)?.ctrUnico ?? null },
  costoClicUnico: { nombre: "Costo por clic único", unidad: "dinero", valor: (f, w) => cifrasDe(f, w)?.costoClicUnico ?? null, menos: true },
  // De clic a resultado: la que vale para CUALQUIER campaña (qué parte de los clics acaba en lo que busca: mensaje,
  // compra o formulario). Es la del conjunto «3Q · Todos los canales».
  pctResultado: {
    nombre: "De clic a resultado (%)", corto: "Clic → resultado", unidad: "%",
    valor: (f, w) => {
      const c = cifrasDe(f, w);
      return canalDeTipo(f?.tipoResultado) && c?.clicsUnicos > 0 && c.resultados != null ? Math.round((c.resultados / c.clicsUnicos) * 1000) / 10 : null;
    },
  },
  pctMensajes: { nombre: "% de mensajes", unidad: "%", canal: "whatsapp", valor: soloDe("whatsapp", (f, w) => cifrasDe(f, w)?.pctMensajes ?? null) },
  conversaciones: { nombre: "Conversaciones iniciadas", corto: "Conversaciones", unidad: "n", canal: "whatsapp", valor: soloDe("whatsapp", (f, w) => cifrasDe(f, w)?.conversaciones ?? null) },
  // Formularios
  clientes: { nombre: "Clientes potenciales", corto: "Clientes pot.", unidad: "n", canal: "formulario", valor: soloDe("formulario", (f, w) => cifrasDe(f, w)?.clientesPotenciales ?? null) },
  pctDatos: { nombre: "% que deja sus datos", corto: "% deja datos", unidad: "%", canal: "formulario", valor: soloDe("formulario", (f, w) => cifrasDe(f, w)?.pctDatos ?? null) },
  // Video
  tasa3s: { nombre: "Reproducciones de 3 s (%)", corto: "Repr. 3 s", unidad: "%", valor: (f, w) => cifrasDe(f, w)?.tasa3s ?? null },
  thruplays: { nombre: "ThruPlay", unidad: "n", valor: (f, w) => cifrasDe(f, w)?.thruplays ?? null },
  tiempoVideo: { nombre: "Tiempo medio de reproducción", corto: "Tiempo medio", unidad: "segundos", valor: (f, w) => cifrasDe(f, w)?.tiempoVideo ?? null },
  // Web
  compras: { nombre: "Compras", unidad: "n", canal: "web", valor: soloDe("web", (f, w) => cifrasDe(f, w)?.compras ?? null) },
  valorCompras: { nombre: "Valor de las compras", corto: "Valor", unidad: "dinero", canal: "web", valor: soloDe("web", (f, w) => cifrasDe(f, w)?.valorCompras || null) },
  // El ROAS de la tabla es el de META, tal cual: lo que el píxel le atribuye a esos anuncios (lib/origenRoas.js).
  roas: { nombre: "ROAS (de Meta, tal cual)", corto: "ROAS de Meta", unidad: "veces", canal: "web", valor: soloDe("web", (f, w) => cifrasDe(f, w)?.roas ?? null) },
  pctVisitas: { nombre: "% de visitas de la página", corto: "% visitas", unidad: "%", valor: (f, w) => cifrasDe(f, w)?.pctVisitas ?? null },
  carritos: { nombre: "Agregar al carrito", corto: "Al carrito", unidad: "n", canal: "web", valor: soloDe("web", (f, w) => cifrasDe(f, w)?.carritos ?? null) },
});

/**
 * Las de la maqueta aprobada, según lo que hace la campaña: con la web, el ROAS; con los formularios, el % que deja sus
 * datos; con WhatsApp, el % de mensajes; y con varios canales a la vez («mixto»), «de clic a resultado», que vale para
 * todas las filas.
 */
export function columnasPorDefecto(canal = "") {
  const propia = { web: "roas", formulario: "pctDatos", mixto: "pctResultado" }[canal] ?? "pctMensajes";
  return ["etapa", "tresq", "resultados", "costo", "gasto", "presupuesto", "ctrUnico", propia, "frecuencia"];
}

/**
 * Las variables de una fórmula para una fila (src/lib/columnasAnuncios.js): sus cifras de la ventana, su presupuesto
 * diario, su número mágico y la tasa de cierre del negocio (en tanto por uno: 5 % → 0,05).
 */
export function variablesDeFila(fila, ventana = 30, { tasaCierre = null } = {}) {
  const c = cifrasDe(fila, ventana) ?? {};
  return {
    ...c,
    presupuesto: fila?.presupuestoDiario ?? null,
    numeroMagico: fila?.referencia?.ref > 0 ? fila.referencia.ref : null,
    tasaCierre: Number(tasaCierre) > 0 ? Number(tasaCierre) / 100 : null,
  };
}

/**
 * La columna de un id: una de COLUMNAS o una métrica propia (`m:<id>`, con su fórmula ya compilada en `metricas`:
 * [{ id, nombre, formato, decimales, mejor, umbral, ast }]). → { nombre, corto, unidad, valor(f, w), … } o null.
 */
export function columnaDe(id, { metricas = [], tasaCierre = null } = {}) {
  if (COLUMNAS[id]) return COLUMNAS[id];
  if (!String(id).startsWith("m:")) return null;
  const m = metricas.find((x) => `m:${x.id}` === id);
  if (!m?.ast) return null;
  return {
    nombre: m.nombre, propia: true,
    unidad: m.formato === "dinero" ? "dinero" : m.formato === "porcentaje" ? "%" : "n",
    decimales: m.decimales, menos: m.mejor !== "mas", umbral: m.umbral ?? null,
    valor: (f, w) => evaluarFormula(m.ast, variablesDeFila(f, w, { tasaCierre })),
  };
}

/** El tono de una métrica propia con aviso: pasarse del umbral (o quedarse corto, si más es mejor) es «pierde». */
export function tonoDeMetrica(col, v) {
  if (!col?.umbral || v == null) return "";
  return (col.menos ? v > col.umbral : v < col.umbral) ? "pierde" : "bien";
}

/** Las filas visibles, aplanadas en orden (campaña, sus conjuntos abiertos y sus anuncios), con su profundidad. */
export function filasVisibles(arbol, abiertas = new Set()) {
  const salida = [];
  for (const c of arbol) {
    salida.push({ fila: c, nivel: 0, padre: null });
    if (!abiertas.has(c.id)) continue;
    for (const s of c.conjuntos ?? []) {
      salida.push({ fila: s, nivel: 1, padre: c });
      if (!abiertas.has(s.id)) continue;
      for (const a of s.anuncios ?? []) salida.push({ fila: a, nivel: 2, padre: s, campana: c });
    }
    for (const a of c.sueltos ?? []) salida.push({ fila: a, nivel: 1, padre: c, campana: c });
  }
  return salida;
}

/** Busca una fila del árbol por id → { fila, campana, conjunto } o null. */
export function buscarEnArbol(arbol, id) {
  for (const c of arbol) {
    if (c.id === id) return { fila: c, campana: c, conjunto: null };
    for (const s of c.conjuntos ?? []) {
      if (s.id === id) return { fila: s, campana: c, conjunto: s };
      for (const a of s.anuncios ?? []) if (a.id === id) return { fila: a, campana: c, conjunto: s };
    }
    for (const a of c.sueltos ?? []) if (a.id === id) return { fila: a, campana: c, conjunto: null };
  }
  return null;
}

/**
 * Qué pasa al pausar o activar una fila, en una frase, ANTES de tocar el interruptor. Pausar un anuncio no reinicia el
 * aprendizaje de su conjunto; pausar un conjunto o una campaña lo detiene (y al volver puede empezar de cero si pasó
 * más de una semana).
 */
export function efectoDelInterruptor(fila) {
  if (!fila) return "";
  if (fila.encendido) {
    if (fila.nivel === "anuncio") return "Pausar un anuncio no reinicia el aprendizaje del conjunto.";
    if (fila.nivel === "conjunto") return "Pausar el conjunto lo deja de mostrar; si pasa más de 7 días en pausa, al volver aprende de nuevo.";
    return "Pausar la campaña detiene todo lo de dentro al momento.";
  }
  return fila.nivel === "anuncio"
    ? "Activarlo vuelve a mostrarlo dentro del presupuesto de su conjunto."
    : "Activar empieza a gastar: se confirma con el presupuesto a la vista.";
}

/**
 * Las tarjetas de arriba de la pestaña: el número mágico de cada canal frente a lo real de 30 días, y el plan del mes
 * frente a lo gastado. Salen de la revisión (no hay otra lectura). `dinero(n)` formatea. → [{ id, titulo, valor, detalle, tono }]
 */
export function tarjetasDeArriba(revision, dinero = (n) => String(n)) {
  if (!revision) return [];
  const salida = [];
  const porCanal = revision.q1Canales ? ["whatsapp", "web"].map((c) => revision.q1Canales[c]).filter(Boolean) : [revision.q1Cuenta].filter(Boolean);
  for (const q of porCanal) {
    const web = q.canal === "web";
    const w = q.ventanas?.[30] ?? {};
    const tono = { sano: "ok", caro: "espera", pierde: "mal", "sin-resultados": "mal" }[w.estado] ?? "pausa";
    const real = web && q.roasEquilibrio && w.roas > 0
      ? `ROAS de Meta ${String(Math.round(w.roas * 10) / 10).replace(".", ",")} · equilibrio ${String(q.roasEquilibrio).replace(".", ",")}`
      : w.real > 0 ? `Real 30 días: ${dinero(w.real)}${q.equilibrio ? ` · equilibrio ${dinero(q.equilibrio)}` : ""}` : w.gasto > 0 ? "Gastó sin resultados en 30 días" : "Sin gasto en 30 días";
    salida.push({
      id: q.canal, titulo: web ? "Web" : "WhatsApp",
      valor: q.valor ? `${dinero(q.valor)} por ${web ? "compra" : "conversación"}` : "Sin número mágico",
      detalle: real, tono, etiqueta: "Número mágico",
    });
  }
  const p = revision.presupuestoMes;
  const gasto30 = revision.q1Cuenta?.ventanas?.[30]?.gastoTotal ?? null;
  if (p?.total > 0 || gasto30 != null) {
    salida.push({
      id: "plan", titulo: "Plan del mes", etiqueta: "Pauta",
      valor: p?.total > 0 ? dinero(p.total) : "Sin plan",
      detalle: gasto30 != null ? `En los últimos 30 días se gastaron ${dinero(gasto30)}` : "", tono: "pausa",
    });
  }
  return salida;
}

/**
 * El árbol con lo que se cambió desde aquí y Meta todavía no ha vuelto a contar (la revisión se lee al abrir y con
 * «Volver a leer», no a cada clic): id → "ACTIVE" | "PAUSED". Devuelve copias; el árbol de entrada no se toca.
 */
export function conEstados(arbol, estados = {}) {
  if (!Object.keys(estados).length) return arbol;
  const aplica = (x) => (estados[x.id] ? { ...x, status: estados[x.id], estado: estados[x.id], encendido: estados[x.id] === "ACTIVE" } : x);
  return arbol.map((c) => ({
    ...aplica(c),
    conjuntos: (c.conjuntos ?? []).map((s) => ({ ...aplica(s), anuncios: (s.anuncios ?? []).map(aplica) })),
    sueltos: (c.sueltos ?? []).map(aplica),
  }));
}

/**
 * Lo que está en pauta (enPautaDelCliente: cada publicación con sus anuncios) → id de anuncio → { nivel, angulo, titulo }
 * de la pieza que usa. Sólo lo guardado, ni una llamada a Meta.
 */
export function piezasDeLosAnuncios(enPauta) {
  const m = {};
  for (const p of enPauta?.publicaciones ?? []) {
    const nivel = p.post?.nivel ? nombreDeNivel(p.post.nivel) || p.post.nivel : "";
    const pieza = { nivel, angulo: p.post?.angulo ?? "", titulo: p.post?.titulo ?? "" };
    for (const a of p.anuncios ?? []) if (a?.id) m[String(a.id)] = pieza;
  }
  return m;
}

/** El árbol con la pieza de cada anuncio (copias; el de entrada no se toca). */
export function conPiezas(arbol, piezas = {}) {
  if (!Object.keys(piezas).length) return arbol;
  const pon = (a) => (piezas[a.id] ? { ...a, pieza: piezas[a.id] } : a);
  return arbol.map((c) => ({
    ...c,
    conjuntos: (c.conjuntos ?? []).map((s) => ({ ...s, anuncios: (s.anuncios ?? []).map(pon) })),
    sueltos: (c.sueltos ?? []).map(pon),
  }));
}

/**
 * Los anuncios que mejor funcionan del árbol, para «Recrear» en Anuncios → Crear: con al menos `minimo` resultados en
 * la ventana, ordenados por cuántas veces el número mágico cuesta su resultado (si la campaña lo tiene) y, si no, por
 * su costo; a igualdad, el de más resultados. Un mensaje y una compra no se comparan en dinero, por eso va primero
 * «veces el número».
 */
export function mejoresAnuncios(arbol, { ventana = 30, max = 5, minimo = 3 } = {}) {
  const salida = [];
  for (const c of arbol ?? []) {
    for (const a of [...(c.conjuntos ?? []).flatMap((s) => s.anuncios ?? []), ...(c.sueltos ?? [])]) {
      const k = cifrasDe(a, ventana);
      if (!(k?.resultados >= minimo) || !(k.costoPorResultado > 0)) continue;
      salida.push({
        id: a.id, nombre: a.nombre, titulo: a.titulo || "", miniatura: a.miniatura || "", campana: c.nombre, campanaId: c.id,
        etapa: c.etapa || "", canal: c.canal || "", resultados: k.resultados, costo: k.costoPorResultado,
        nombreResultado: a.nombreResultado || "resultados", veces: vecesElNumero(a, ventana), tono: tonoDelCosto(a, ventana),
        pieza: a.pieza ?? null,
      });
    }
  }
  return salida
    .sort((x, y) => {
      if (x.veces != null && y.veces != null) return x.veces - y.veces || y.resultados - x.resultados;
      if (x.veces != null) return -1;
      if (y.veces != null) return 1;
      return x.costo - y.costo || y.resultados - x.resultados;
    })
    .slice(0, max);
}
