// ============================================================
// «COMPARAR ANUNCIOS» (pestaña Anuncios → Campañas): todos los anuncios encendidos de la cuenta en una tabla plana, uno
// por fila, para ver de un vistazo cuál rinde y en qué paso se le va la gente a cada uno.
//
// No pide nada a Meta: sale de la REVISIÓN 3Q que ya se leyó (cada anuncio con sus cifras de 30, 14 y 7 días, su
// veredicto y su muestra; la campaña con su etapa, su tipo de resultado y su número mágico) o del ÁRBOL ya armado
// (`armarArbol`, que lleva lo mismo con los anuncios dentro de sus conjuntos, lo pausado desde aquí y la pieza de cada uno).
//
// Dos cosas que esta tabla NO hace, a propósito:
//   · NO juzga. «Qué hacer» es el veredicto 3Q del anuncio dicho en una palabra (`QUE_HACER`): si la tabla y el panel
//     3Q dijeran cosas distintas, nadie sabría a cuál creerle.
//   · NO inventa. Una tasa que Meta no dio es «sin dato», y con poca muestra (los mínimos de tresQ.js) no se señala nada.
//
// «Dónde pierde» compara cada paso del anuncio con la MEDIANA de los demás anuncios de la cuenta que se pueden comparar
// (los videos, con videos; lo de después del clic, con los del mismo tipo de resultado) y señala el paso con la mayor
// caída. Con menos de dos con qué comparar, contra el umbral del Manual de campañas (el mismo de la Q2), si lo hay.
// Perder DESPUÉS del clic (la página, el chat, la compra) es del destino, no de la pieza: la fila lo dice y no cambia
// lo que hay que hacer con el anuncio.
//
// Puro: lo comparten la pantalla (CompararAnuncios.jsx) y sus tests.
// ============================================================

import { formatoDeAnuncio } from "./alertas3q.js";
import { canalDeTipo, tonoDelCosto, vecesElNumero } from "./arbolCampanas.js";
import { MIN_IMPRESIONES, MIN_CLICS, VEREDICTOS, UMBRALES_3Q, nombreEtapaRevision } from "./tresQ.js";

/** Los pasos por los que pasa quien ve un anuncio, en orden. */
export const PASOS_DEL_ANUNCIO = Object.freeze(["inicio", "mitad", "clic", "pagina", "compra"]);
/** Frente a la mediana de los demás, un paso se señala desde esta caída (0,2 = un 20 % por debajo). */
export const CAIDA_MINIMA = 0.2;
/** Con menos anuncios que éstos para comparar no hay mediana que valga: se mira el umbral del Manual. */
export const MIN_COMPARABLES = 2;

/** El veredicto 3Q dicho en una palabra. Es una TRADUCCIÓN: aquí no se decide nada. */
export const QUE_HACER = Object.freeze({
  apagar: "pausar", renovar: "renovar", mejorar: "renovar", sano: "mantener", vigilar: "mantener",
  escalar: "subir", duplicar: "subir", pronto: "esperar", espera: "esperar", revisar: "revisar", completar: "revisar",
});
export const NOMBRE_QUE_HACER = Object.freeze({
  subir: "Subir", mantener: "Mantener", renovar: "Renovar", pausar: "Pausar", esperar: "Esperar", revisar: "Revisar",
});
const TONO_QUE_HACER = { subir: "ok", mantener: "ok", renovar: "espera", pausar: "mal", esperar: "pausa" };

export const NOMBRE_FORMATO = Object.freeze({ video: "Video", carrusel: "Carrusel", imagen: "Imagen" });
const SIN_ETAPA = "sin-etapa";

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const coma = (n) => String(n).replace(".", ",");
const pct = (v) => `${coma(r1(v))} %`;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** El día (AAAA-MM-DD) de una fecha de Meta, sin pasar por `Date` (no se corre de día por la zona). */
const dia = (f) => (/^\d{4}-\d{2}-\d{2}/.test(String(f ?? "")) ? String(f).slice(0, 10) : "");
/** «12 dic» (y el año si no es el de la otra fecha con la que se enseña). Pura. */
export const diaCorto = (f) => (dia(f) ? `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}` : "");
const recortar = (t, n = 160) => { const s = String(t ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

function mediana(valores) {
  const o = [...valores].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Los anuncios de una campaña, venga de la revisión (`anuncios`) o del árbol (dentro de sus conjuntos, y los sueltos). */
const anunciosDe = (c) => (Array.isArray(c?.anuncios)
  ? c.anuncios
  : [...(c?.conjuntos ?? []).flatMap((s) => s.anuncios ?? []), ...(c?.sueltos ?? [])]);

/**
 * Las tasas de cada paso de un anuncio en una ventana. Un paso que no le toca (el video en una imagen, la compra en
 * WhatsApp) no sale; `valor: null` es que le toca y Meta no dio con qué calcularlo; `suficiente`, que la muestra alcanza.
 * Todas van de 0 a 100. Pura.
 */
export function tasasDelAnuncio(c, { formato = "imagen", tipo = "" } = {}) {
  const t = {};
  if (!c) return t;
  const impresiones = c.impresiones >= MIN_IMPRESIONES;
  const clics = c.clicsUnicos >= MIN_CLICS;
  if (formato === "video") {
    // De cada 100 veces que se muestra, cuántas se quedan 3 segundos.
    t.inicio = c.tasa3s != null ? { valor: c.tasa3s, suficiente: impresiones } : { valor: null };
    // De quienes pasaron los 3 segundos, cuántos siguieron (ThruPlay: 15 segundos o el video entero).
    t.mitad = c.thruplays != null && c.reproducciones3s > 0
      ? { valor: r1(Math.min(100, (c.thruplays / c.reproducciones3s) * 100)), suficiente: impresiones && c.reproducciones3s >= MIN_CLICS }
      : { valor: null };
  }
  t.clic = c.ctrUnico != null ? { valor: c.ctrUnico, suficiente: impresiones } : { valor: null };
  if (tipo === "conversacion") {
    t.pagina = c.pctMensajes != null ? { valor: Math.min(100, c.pctMensajes), suficiente: clics } : { valor: null };
  } else if (tipo === "compra") {
    t.pagina = c.pctVisitas != null ? { valor: Math.min(100, c.pctVisitas), suficiente: clics } : { valor: null };
    // Meta omite las acciones en cero: sin visitas contadas no se sabe cuántas compran.
    t.compra = c.visitasPagina > 0
      ? { valor: r2(Math.min(100, ((c.compras ?? 0) / c.visitasPagina) * 100)), suficiente: c.visitasPagina >= MIN_CLICS }
      : { valor: null };
  }
  return t;
}

/** Con quién se compara un paso: el de la página no es la misma cuenta en WhatsApp (escribir) que en la web (llegar). */
const grupoDe = (paso, tipo) => (paso === "pagina" ? `pagina|${tipo}` : paso);

/** El umbral del Manual para un paso (el mismo que usa la Q2), o null si el Manual no tiene uno. */
function umbralDelManual(paso, tipo, u) {
  if (paso === "inicio") return u.tasa3s;
  if (paso === "clic") return u.ctrUnico;
  if (paso === "pagina" && tipo === "conversacion") return u.pctMensajes;
  return null;
}

/** Cómo se dice dónde pierde, en palabras llanas. */
export function textoDePierde(pierde, { tipo = "", porque = "" } = {}) {
  switch (pierde) {
    case "inicio": return "Al inicio del video";
    case "mitad": return "A mitad del video";
    case "clic": return "No hacen clic";
    case "pagina": return tipo === "conversacion" ? "No escriben tras el clic (no es el anuncio)" : "En la página (no es el anuncio)";
    case "compra": return "No compran (no es el anuncio)";
    case "ninguno": return "En ningún paso";
    default: return porque === "poco-gasto" || porque === "muestra" ? "Todavía no se sabe" : "—";
  }
}

/** La frase con los números del paso que se señala. */
function detalleDe({ paso, valor, ref, frente }, tipo) {
  const n = (v) => coma(r1(v));
  const resto = (unidad, otros) => (frente === "mediana" ? `en ${otros}, ${unidad(ref)}` : `lo esperado es al menos ${unidad(ref)}`);
  const el = (v) => `el ${pct(v)}`;
  switch (paso) {
    case "inicio": return `Se queda los primeros 3 segundos ${el(valor)} de las veces que se muestra; ${resto(el, "los demás videos")}.`;
    case "mitad": return `De quienes pasan de los 3 segundos, sigue viéndolo ${el(valor)}; ${resto(el, "los demás videos")}.`;
    case "clic": return `Hace clic ${el(valor)} de quienes lo ven; ${resto(el, "los demás anuncios")}.`;
    case "pagina": return tipo === "conversacion"
      ? `De cada 100 que hacen clic, escriben ${n(valor)}; ${resto(n, "los demás anuncios")}. Eso pasa después del anuncio (el paso al chat), no en la pieza.`
      : `De cada 100 que hacen clic, llegan a ver la página ${n(valor)}; ${resto(n, "los demás anuncios")}. Eso es de la página (tarda en abrir o el enlace falla), no de la pieza.`;
    case "compra": return `De cada 100 visitas a la página, compran ${coma(r2(valor))}; ${resto((v) => coma(r2(v)), "los demás anuncios")}. Eso es de la página, el precio o la oferta, no de la pieza.`;
    default: return "";
  }
}

const DETALLE_SIN_DATO = {
  "poco-gasto": "Ha gastado poco para sacar conclusiones: se mira cuando junte más resultados.",
  muestra: `Le faltan impresiones o clics para compararlo (hacen falta unas ${MIN_IMPRESIONES} impresiones o ${MIN_CLICS} clics).`,
  solo: "No hay otros anuncios parecidos con qué compararlo.",
  meta: "Meta no dio las cifras de este anuncio para saberlo.",
};

/** En qué paso pierde más gente un anuncio frente a los demás. `grupos`: paso → [{ id, valor }] con muestra suficiente. */
function dondePierde(e, grupos, u) {
  if (!Object.values(e.tasas).some((t) => t.valor != null)) return { pierde: "sin-dato", porque: "meta" };
  let peor = null;
  let juzgados = 0;
  let cortos = 0;
  for (const paso of PASOS_DEL_ANUNCIO) {
    const t = e.tasas[paso];
    if (!t || t.valor == null) continue;
    if (!t.suficiente) { cortos += 1; continue; }
    const otros = (grupos.get(grupoDe(paso, e.tipo)) ?? []).filter((x) => x.id !== e.id).map((x) => x.valor);
    const manual = umbralDelManual(paso, e.tipo, u);
    const frente = otros.length >= MIN_COMPARABLES ? "mediana" : manual > 0 ? "manual" : "";
    if (!frente) continue;
    juzgados += 1;
    const ref = frente === "mediana" ? mediana(otros) : manual;
    if (!(ref > 0)) continue;
    const caida = (ref - t.valor) / ref;
    // Frente a los demás hace falta una caída clara; frente al Manual basta con quedar por debajo (como la Q2).
    const avisa = frente === "mediana" ? caida >= CAIDA_MINIMA : caida > 0;
    if (avisa && (!peor || caida > peor.caida)) peor = { paso, caida, valor: t.valor, ref: r2(ref), frente };
  }
  if (peor) return { pierde: peor.paso, porque: "", caida: r2(peor.caida), valor: peor.valor, referencia: peor.ref, frente: peor.frente, detalle: detalleDe(peor, e.tipo) };
  if (juzgados) return { pierde: "ninguno", porque: "" };
  return { pierde: "sin-dato", porque: cortos ? "muestra" : "solo" };
}

/**
 * Una fila por anuncio encendido y revisado. `revision`: lo de /revision ({ campanas, umbrales }) o el árbol ya armado
 * (un arreglo de campañas). Opciones: `ventana` (30, 14 o 7), `canal` ("" = todos; se filtra DESPUÉS de comparar, para
 * que la mediana sea la de la cuenta entera), `numeroMagico` (para la campaña que no traiga el suyo), `piezas` (id de
 * anuncio → pieza, de `piezasDeLosAnuncios`), `umbrales` (los del Manual) y `orden` (ver `ordenarFilas`).
 * → [{ id, nombre, miniatura, campana, campanaId, etapa, nombreEtapa, canal, tipoResultado, nombreResultado, formato,
 *      gasto, resultados, costo, veces, tono, pierde, pierdeTexto, pierdeDetalle, noEsElAnuncio, nota, pocoGasto,
 *      queHacer, queHacerTexto, queHacerTono, motivo, veredicto, pieza, tasas }]. Pura.
 */
export function filasParaComparar(revision, { ventana = 30, numeroMagico = 0, canal = "", piezas = {}, umbrales = null, orden = "costo" } = {}) {
  const campanas = Array.isArray(revision) ? revision : revision?.campanas ?? [];
  const u = { ...UMBRALES_3Q, ...(umbrales ?? revision?.umbrales ?? {}) };
  const entradas = [];
  for (const c of campanas) {
    const tipo = c.tipoResultado ?? "";
    const referencia = c.referencia?.ref > 0 ? c.referencia : Number(numeroMagico) > 0 ? { ref: Number(numeroMagico) } : c.referencia ?? null;
    for (const a of anunciosDe(c)) {
      // Sólo lo encendido y con su revisión: lo que está en pausa (o se pausó desde aquí) no se compara.
      if (!a?.ventanas || !a.veredicto || a.encendido === false) continue;
      const formato = formatoDeAnuncio(a);
      const cifras = a.ventanas[ventana] ?? null;
      entradas.push({ a, c, id: String(a.id), tipo, referencia, formato, cifras, tasas: tasasDelAnuncio(cifras, { formato, tipo }) });
    }
  }
  // Con quién se compara cada paso: sólo los que tienen muestra suficiente.
  const grupos = new Map();
  for (const e of entradas) {
    for (const [paso, t] of Object.entries(e.tasas)) {
      if (t.valor == null || !t.suficiente) continue;
      const g = grupoDe(paso, e.tipo);
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push({ id: e.id, valor: t.valor });
    }
  }
  const filas = entradas.map((e) => {
    const { a, c, tipo, referencia, cifras } = e;
    const v = a.veredicto;
    const queHacer = QUE_HACER[v.id] ?? "revisar";
    // Poco gasto: todavía es pronto (lo dice su veredicto), o no trajo ni un resultado y tampoco ha gastado un número
    // mágico entero. Sin resultados pero con el número mágico ya gastado no es poco: ahí sí se mira dónde pierde.
    const gastado = a.ventanas[30]?.gasto ?? cifras?.gasto ?? 0;
    const yaGastoUnNumero = referencia?.ref > 0 && gastado >= referencia.ref;
    const pocoGasto = v.id === "pronto" || Boolean(a.muestra?.pocos && !(a.muestra?.resultados > 0) && !yaGastoUnNumero);
    const p = pocoGasto ? { pierde: "sin-dato", porque: "poco-gasto" } : dondePierde(e, grupos, u);
    const noEsElAnuncio = p.pierde === "pagina" || p.pierde === "compra";
    const conNumero = { ventanas: a.ventanas, referencia };
    return {
      id: e.id, nombre: a.nombre || a.titulo || e.id, titulo: a.titulo ?? "", miniatura: a.miniatura ?? "",
      // Lo que DICE el anuncio (su texto principal) y sus fechas: cuándo se creó y cuándo se tocó por última vez.
      texto: recortar(a.texto), creada: dia(a.creada), actualizada: dia(a.actualizada),
      campana: c.nombre ?? "", campanaId: String(c.id ?? ""), conjuntoId: String(a.conjuntoId ?? ""),
      etapa: c.etapa || "", nombreEtapa: c.nombreEtapa || nombreEtapaRevision(c.etapa) || "",
      canal: c.canal ?? canalDeTipo(tipo), tipoResultado: tipo, nombreResultado: c.nombreResultado || a.nombreResultado || "resultados",
      formato: e.formato,
      gasto: cifras?.gasto ?? null, resultados: cifras?.resultados ?? null,
      costo: cifras?.costoPorResultado > 0 ? cifras.costoPorResultado : null,
      veces: vecesElNumero(conNumero, ventana), tono: tonoDelCosto(conNumero, ventana),
      pierde: p.pierde, pierdeTexto: textoDePierde(p.pierde, { tipo, porque: p.porque }),
      pierdeDetalle: p.detalle ?? DETALLE_SIN_DATO[p.porque] ?? "",
      pierdeCaida: p.caida ?? null, pierdeFrente: p.frente ?? "", noEsElAnuncio,
      nota: noEsElAnuncio ? `Pierde ${tipo === "conversacion" ? "después del clic" : p.pierde === "compra" ? "en la compra" : "en la página"}: no es el anuncio.` : "",
      pocoGasto, tasas: e.tasas,
      queHacer, queHacerTexto: v.id === "completar" ? "Faltan tus números" : v.id === "revisar" ? "Revisar la entrega" : NOMBRE_QUE_HACER[queHacer],
      queHacerTono: TONO_QUE_HACER[queHacer] ?? VEREDICTOS[v.id]?.tono ?? "pausa",
      motivo: v.motivo ?? "", veredicto: v.id ?? "", semaforo: a.semaforo?.id ?? "",
      pieza: a.pieza ?? piezas?.[e.id] ?? null,
    };
  });
  return ordenarFilas(canal ? filas.filter((f) => f.canal === canal) : filas, orden);
}

/** Por dónde se ordena y hacia dónde va cada orden si no se dice. */
export const ORDENES = Object.freeze({
  costo: { nombre: "Costo por resultado (el más barato primero)", sentido: "asc" },
  gasto: { nombre: "Gasto (el que más gastó primero)", sentido: "desc" },
  resultados: { nombre: "Resultados (el que más trajo primero)", sentido: "desc" },
  creada: { nombre: "Fecha de creación (el más nuevo primero)", sentido: "desc" },
});

/**
 * Las filas ordenadas (una copia). «costo»: de menor a mayor, y los que no tienen resultados al final, por lo que
 * gastaron (el que más, primero), vaya hacia donde vaya el orden: sin resultados no hay costo que comparar. Pura.
 */
export function ordenarFilas(filas = [], por = "costo", sentido = "") {
  const orden = ORDENES[por] ? por : "costo";
  const signo = (sentido || ORDENES[orden].sentido) === "asc" ? 1 : -1;
  const desempate = (x, y) => (y.gasto ?? 0) - (x.gasto ?? 0) || String(x.nombre).localeCompare(String(y.nombre), "es");
  return [...filas].sort((x, y) => {
    if (orden === "costo") {
      if (x.costo == null || y.costo == null) return x.costo == null && y.costo == null ? desempate(x, y) : x.costo == null ? 1 : -1;
      return signo * (x.costo - y.costo) || desempate(x, y);
    }
    // Las fechas son texto (AAAA-MM-DD): los que no la traen, al final.
    if (orden === "creada") {
      if (!x.creada || !y.creada) return !x.creada && !y.creada ? desempate(x, y) : !x.creada ? 1 : -1;
      return signo * String(x.creada).localeCompare(String(y.creada)) || desempate(x, y);
    }
    return signo * ((x[orden] ?? 0) - (y[orden] ?? 0)) || desempate(x, y);
  });
}

/** Con menos anuncios con gasto que éstos, decir «unos pocos se llevan casi todo» no dice nada. */
export const MIN_PARA_CONCENTRACION = 4;

/**
 * Cuánto del gasto y de los resultados está en MUY POCOS anuncios: los que más gastan (la quinta parte de los que
 * tienen gasto, al menos uno) → { cuantos, de, gasto, resultados, tono, texto } (porcentajes enteros) o null si hay
 * menos de `MIN_PARA_CONCENTRACION` anuncios con gasto. `tono`: «mal» si esos pocos gastan bastante más de lo que
 * traen (15 puntos o más), «ok» si traen más de lo que gastan, "" si van parejos. Sin resultados en la cuenta no se
 * compara: sólo se dice el gasto. Pura.
 */
export function concentracionDeAnuncios(filas = []) {
  const conGasto = filas.filter((f) => (f.gasto ?? 0) > 0);
  if (conGasto.length < MIN_PARA_CONCENTRACION) return null;
  const gastoTotal = conGasto.reduce((n, f) => n + f.gasto, 0);
  const resultadosTotal = conGasto.reduce((n, f) => n + (f.resultados ?? 0), 0);
  const cuantos = Math.max(1, Math.round(conGasto.length / 5));
  const pocos = [...conGasto].sort((x, y) => y.gasto - x.gasto).slice(0, cuantos);
  const gasto = Math.round((pocos.reduce((n, f) => n + f.gasto, 0) / gastoTotal) * 100);
  const resultados = resultadosTotal > 0 ? Math.round((pocos.reduce((n, f) => n + (f.resultados ?? 0), 0) / resultadosTotal) * 100) : null;
  const quienes = cuantos === 1 ? "El anuncio que más gasta se lleva" : `Los ${cuantos} anuncios que más gastan se llevan`;
  const traen = cuantos === 1 ? "trae" : "traen";
  let tono = "";
  let cierre = "";
  if (resultados != null) {
    if (gasto - resultados >= 15) { tono = "mal"; cierre = ` y ${traen} sólo el ${resultados} % de los resultados: ${cuantos === 1 ? "gasta" : "gastan"} más de lo que ${traen}. Mira si conviene renovarlo${cuantos === 1 ? "" : "s"} o pasar dinero a los que rinden.`; }
    else if (resultados - gasto >= 15) { tono = "ok"; cierre = ` y ${traen} el ${resultados} % de los resultados: ahí está lo que funciona. Ten listos anuncios parecidos por si se ${cuantos === 1 ? "cansa" : "cansan"}.`; }
    else cierre = ` y ${traen} el ${resultados} % de los resultados: ${gasto >= 60 ? "la cuenta depende de muy pocos anuncios. Ten listos otros por si se cansan." : "va parejo."}`;
  } else cierre = ", y todavía no hay resultados para comparar.";
  return { cuantos, de: conGasto.length, gasto, resultados, tono, texto: `${quienes} el ${gasto} % del gasto (de ${conGasto.length} anuncios)${cierre}` };
}

/** Las filas de un formato y una etapa ("" = todos; «sin-etapa»: las de campañas sin etapa). Pura. */
export function filtrarFilas(filas = [], { formato = "", etapa = "" } = {}) {
  return filas.filter((f) => (!formato || f.formato === formato) && (!etapa || (etapa === SIN_ETAPA ? !f.etapa : f.etapa === etapa)));
}

/** Lo que se puede escoger en los filtros: sólo los formatos y las etapas que hay. → { formatos, etapas }: [{ id, nombre, n }] */
export function opcionesDeFiltro(filas = []) {
  const formatos = new Map();
  const etapas = new Map();
  for (const f of filas) {
    formatos.set(f.formato, { id: f.formato, nombre: NOMBRE_FORMATO[f.formato] ?? f.formato, n: (formatos.get(f.formato)?.n ?? 0) + 1 });
    const id = f.etapa || SIN_ETAPA;
    etapas.set(id, { id, nombre: f.etapa ? f.nombreEtapa || f.etapa : "Sin etapa", n: (etapas.get(id)?.n ?? 0) + 1 });
  }
  return { formatos: [...formatos.values()], etapas: [...etapas.values()] };
}

const DONDE_EN_EL_RESUMEN = {
  inicio: "al inicio del video", mitad: "a mitad del video", clic: "antes del clic (lo ven y no lo tocan)",
  chat: "después del clic, antes de escribir", pagina: "en la página", compra: "en la compra",
};

/**
 * La tabla en una frase: cuántos van bien, cuántos hay que renovar o pausar y en qué paso se pierde más gente. Pura.
 */
export function resumenDeComparacion(filas = []) {
  if (!filas.length) return "No hay anuncios encendidos para comparar.";
  const n = { bien: 0, renovar: 0, pausar: 0, esperar: 0, revisar: 0 };
  for (const f of filas) n[f.queHacer === "subir" || f.queHacer === "mantener" ? "bien" : f.queHacer] += 1;
  const uno = filas.length === 1;
  const partes = [
    n.bien && (uno ? "va bien" : n.bien === 1 ? "1 va bien" : `${n.bien} van bien`),
    n.renovar && (uno ? "hay que renovarlo" : n.renovar === 1 ? "1 hay que renovarlo" : `${n.renovar} hay que renovarlos`),
    n.pausar && (uno ? "hay que pausarlo" : n.pausar === 1 ? "1 hay que pausarlo" : `${n.pausar} hay que pausarlos`),
    n.revisar && (uno ? "hay que revisarlo" : n.revisar === 1 ? "1 hay que revisarlo" : `${n.revisar} hay que revisarlos`),
    n.esperar && (uno ? "todavía no se puede juzgar" : `de ${n.esperar} todavía no se sabe`),
  ].filter(Boolean);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
  const primera = uno ? `El único anuncio encendido ${lista}.` : `De ${filas.length} anuncios, ${lista}.`;

  // Dónde se pierde más gente: el paso que más anuncios señalan. Con dos empatados se dicen los dos; con más, que no
  // hay un paso que se repita (decir uno sería escogerlo al azar).
  const pasos = new Map();
  for (const f of filas) {
    if (!PASOS_DEL_ANUNCIO.includes(f.pierde)) continue;
    const clave = f.pierde === "pagina" && f.tipoResultado === "conversacion" ? "chat" : f.pierde;
    pasos.set(clave, (pasos.get(clave) ?? 0) + 1);
  }
  if (!pasos.size) {
    if (filas.every((f) => f.pierde === "sin-dato")) return `${primera} Todavía no hay datos para saber dónde se pierde la gente.`;
    return `${primera} ${uno ? "No pierde gente en ningún paso." : "Ninguno pierde gente en un paso más que los demás."}`;
  }
  const enOrden = Object.keys(DONDE_EN_EL_RESUMEN).filter((p) => pasos.has(p));
  const tope = Math.max(...pasos.values());
  const primeros = enOrden.filter((p) => pasos.get(p) === tope);
  if (primeros.length > 2) return `${primera} Los que pierden gente lo hacen cada uno en un paso distinto: no hay uno que se repita.`;
  const donde = primeros.map((p) => DONDE_EN_EL_RESUMEN[p]).join(" y ");
  const delDestino = primeros.every((p) => p === "chat" || p === "pagina" || p === "compra");
  const cuenta = uno ? "" : primeros.length > 1 ? ` (${tope} cada uno)` : ` (${tope} de ${filas.length})`;
  const empieza = uno ? "Pierde gente" : primeros.length === 1 && tope * 2 > filas.length ? "La mayoría pierde gente" : "Donde más gente se pierde es";
  return `${primera} ${empieza} ${donde}${cuenta}${delDestino ? ": eso no es de los anuncios, es de lo que pasa después." : "."}`;
}
