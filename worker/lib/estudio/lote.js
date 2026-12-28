// ============================================================
// La producción en lote: la IA escribe las piezas (texto)
//
// Lo puro (las casillas, la forma de cada pieza, el pedido, la lectura) en
// src/lib/loteAnuncios.js y src/lib/loteMes.js. Aquí se junta lo que vive en
// la base: el catálogo (con su precio EXACTO y su inventario), el estudio de
// mercado aprobado (los deseos y perfiles de la matriz, y lo de cada
// producto), el ritmo y las fechas especiales del cliente (el mes) y el
// cerebro para escribir (nunca lo interno).
//
// Cuatro modos, el mismo camino:
//   · niveles  { productoId?, cuantas: { nivel: n }, pauta?, angulo?, perfil? } (pauta: { etapa } del plan de campañas:
//                cada pieza va a pauta; angulo y perfil: «Crear estos anuncios» del cuadro persona × mensaje, todas las
//                piezas con ESE ángulo de su producto y para ESE perfil, los dos del estudio aprobado; si no son, se ignoran)
//   · matriz   { productoId?, deseos: [..], perfiles: [..], niveles: [..] } (los del estudio aprobado)
//   · tipos    { tipos: { educativo: 3, … } }
//   · mes      { mes: "AAAA-MM", dias: [0–6], omitir?: ["AAAA-MM-DD"] } (omitir: los días que ya tienen publicación)
//   · plan     { casillas: [{ clave, fecha, formato, pilar, pilarSub?, productoId?, nivel?, deseo?, perfil?, semana?, idea? }],
//                estrategia?: { objetivo, campana, foco, ofertas, codigo, semanas: [..] } }: el plan del mes YA decidido por la
//                pantalla («Planificar mes» y «Mes completo» con la plantilla del cliente): formatos MEZCLADOS (post,
//                carrusel, reel, historia), varias por día, la campaña y el concepto de cada semana. Cada idea vuelve con
//                su `clave` para ponerla en su sitio.
//   · publicacion { publicacion: { fecha?, pilar?, pilarSub?, productoId?, nivel?, deseo?, perfil?, rostro?, pauta? }, nota? }: UNA pieza,
//     la de una publicación del calendario («Generar» de su Idea / Brief), con lo que ya trae y la misma calidad del lote
//   · campos     { publicaciones: [casilla + { escrito, campos, antes, formulaUgc?, duracionUgc? }] }: lo que LE FALTA a
//     publicaciones que ya están en el calendario (los botones «IA» de cada campo, «Completar los textos que faltan»,
//     «Generar con IA» de la lista, el banco de ideas, «Escribir guiones y descripciones» de «Planificar mes»): sólo los
//     campos pedidos, con lo ya escrito delante (src/lib/camposTexto.js). Vuelve `textos` en vez de `ideas`.
// En TODOS los modos van la ficha del cliente (sus instrucciones obligatorias, su estilo, sus hashtags y su contacto:
// `textoDelCliente`) y la estrategia del mes: la que manda la pantalla o, si no la manda, la guardada en el calendario
// de ese mes (`estrategiaDelCalendario`).
// Comunes: { formato, semilla?, usados?, composiciones? } (las que funcionan con este cliente).
//
// EL GANCHO Y EL ÁNGULO (lib/formasGancho.js, el estudio de mercado): `darForma` escoge además la FORMA del gancho de
// cada pieza (sin repetir las que el cliente usó en sus últimos meses —se leen en la MISMA consulta que las estructuras
// de carrusel— y, si hay muestra, prefiriendo las que le rinden: `formasQueRinden`, dos lecturas más y sólo con piezas
// medidas suficientes) y el ÁNGULO de venta del producto de la casilla (del estudio APROBADO, sin repetir el de la
// vecina; los de público frío en los niveles fríos). Las formas que piden un dato real sólo salen si el cliente lo tiene
// (`hayDatos`: un precio en el catálogo o pruebas en el estudio). Y el LENGUAJE DEL CLIENTE (la nota del cerebro con sus
// frases exactas, `RUTA_LENGUAJE`) va en TODOS los modos, entera hasta MAX_LENGUAJE, si existe y no es interna.
// Por TANDAS: { desde, tamano } escribe sólo esas piezas del plan (el plan sale igual con la misma semilla), y la
// pantalla las pide una tras otra pasando lo que ya salió en `usados`. Escribir 30 en una sola llamada daba ideas
// planas: cada pieza recibía muy poca atención. Sin tanda, todas (como antes).
//
// LO QUE VA A PAUTA (lib/pauta.js): una casilla con `pauta` (modos «plan», «campos» y «publicacion») lleva su etapa y su caption se
// escribe como ANUNCIO, con el tipo de negocio y el destino del cliente (sus números del negocio, worker/lib/negocio.js:
// una lectura, sólo si alguna va a pauta); en «campos», además, el campo «anuncio» (los textos aparte) cuando se pide,
// y en «plan» y «publicacion» lo trae cada una que va a pauta. 3 hashtags como mucho. Y lo que se aprendió de sus
// anuncios (worker/lib/enPauta.js, `preferenciasDelCliente`: qué tipo de arte, nivel y composición salen más baratos),
// en una línea y sólo si hay muestra: otra lectura, sólo si alguna va a pauta.
//
// No pide nada al motor de imagen: eso lo hace la pantalla, pieza a pieza,
// después de que una persona revisa las ideas y ve el costo.
// ============================================================

import { hoyDe, localDe } from "../configIA.js";
import { llamarIA } from "../cerebro/ia.js";
import { partesDeCampos, crudasDeCampos, leerCamposDe, pideCampo, FORMATOS_CAMPOS, ORDEN_CAMPOS, MAX_ESCRITO, MAX_PUBLICACIONES_CAMPOS } from "../../../src/lib/camposTexto.js";
import { limpiarPauta, bloqueDeAnuncio, lineaDePauta, anunciosDeRespuesta, recortarHashtags } from "../../../src/lib/pauta.js";
import { leerNegocio } from "../negocio.js";
import { preferenciasDelCliente } from "../enPauta.js";
import { estrategiaDelCalendario } from "../../../src/lib/estrategiaMes.js";
import {
  bloqueDeEjemplos, ejemplosDelCliente, sePlanifica, planificadoVigente, conPlanificado, pedidoDelPlanificador, leerPlanificador,
  planificadoParaGuardar, lineaPlanificada, choquesDeVariedad, pedidoDeCritica, leerCritica, claveDeCasilla, MAX_PLANIFICAR, MIN_REVISAR,
} from "../../../src/lib/motorTextos.js";
import { duracionUgc } from "../../../src/lib/ugc.js";
import { aprenderComposiciones } from "../../../src/lib/loteAnuncios.js";
import { contexto as contextoCerebro, buscar as buscarCerebro, leerNota as leerNotaCerebro } from "../cerebro/cerebro.js";
import { consultaDelPlan, materialDelPlan, conEducativo, lineaDeLoQueFalta, MATERIAL, RUTA_RUBRO, TITULO_RUBRO } from "../../../src/lib/materialTipo.js";
import { leerMercado } from "../mercado.js";
import { vozUgcDe } from "../cerebro/vozUgc.js";
import { lineaDeVozUgc } from "../../../src/lib/ugc.js";
import { bloqueDeFormulas, formulaUsada, lineaDeFormula } from "../../../src/lib/formulasUgc.js";
import { leerEstructuras } from "../estructurasGuion.js";
import { productosActivos, productosParaPlan, lineaDeProducto, notaDeProducto, resumenGeneral, limpiarEstudio, angulosDeProducto, lineaDeAngulo } from "../../../src/lib/estudioMercado.js";
import { RUTA_LENGUAJE, TITULO_LENGUAJE, MAX_LENGUAJE } from "../../../src/lib/lenguajeCliente.js";
import {
  formaDe, formasDeCalendarios, piezasConForma, piezasConRinde, aprenderFormas, MIN_SENALES_FORMA, DIAS_MADURAR,
} from "../../../src/lib/formasGancho.js";
import { rindesDePropias } from "../../../src/lib/loMejor.js";
import { CAMPOS_GANCHO, CAMPOS_ANGULO } from "../../../src/lib/camposTexto.js";
import {
  partesDeProduccion, crudasDe, leerIdeas, escogidoDe, lineaDePieza, textoDelContexto, textoEstrategiaDelMes, limpiarCuantas, totalDeCuantas,
  celdasPorNiveles, celdasMatriz, celdasPorTipos, darForma, estructurasDeCalendarios, textoDeIdea, FORMATOS_LOTE, COMPOSICIONES, TACTICAS, estructuraDe,
  textoDelCliente,
} from "../../../src/lib/loteAnuncios.js";
import { asignarMatriz, pilarDe, idDePilar } from "../../../src/lib/pilares.js";
import { diasDelLote, planDelMes, mesDe, textoMes } from "../../../src/lib/loteMes.js";
import { fechasDelMes } from "../../../src/lib/fechasEspeciales.js";
import { sumarDias } from "../../../src/lib/agenda.js";
import { conNotasDelDia, notaDelDia, productoDeNota } from "../../../src/lib/notasSemana.js";
import { planSemanalDeFila } from "../../../src/lib/planSemanal.js";
import { CLAVES_NIVEL } from "../../../src/lib/consciencia.js";
import { tipoParaNivel } from "../../../src/lib/textosNivel.js";
import { bloqueDeMarca, kitVacio } from "../../../src/lib/kitMarca.js";
import { lineaDeTiposArte, nombresDeSesgos } from "../../../src/lib/tiposArte.js";
import { lineaDePlantilla, bloqueDeDisenoPorTipo } from "../../../src/lib/director.js";
import { manualDelEspacio } from "./fichas.js";
import { kitDe } from "./kit.js";

const fallo = (mensaje, estado = 400) => Object.assign(new Error(mensaje), { estado });
const leerJSON = (t) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t); } catch { return null; }
};
const MODOS = ["niveles", "matriz", "tipos", "mes", "publicacion", "plan", "campos"];
/** Cuántas casillas puede traer un plan como mucho (un mes de cuatro por día). */
export const MAX_CASILLAS = 124;
const corto = (t, max = 80) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Las casillas del plan que manda la pantalla, limpias: sólo fechas, formatos, tipos, niveles y productos que existen;
 * el producto, sólo si está activo. Pura salvo por `activos`.
 */
export function limpiarCasillas(lista, activos = [], { formatos = null } = {}) {
  return (Array.isArray(lista) ? lista : []).slice(0, MAX_CASILLAS).flatMap((c) => {
    if (!c || typeof c !== "object") return [];
    const formato = (formatos ? formatos.includes(c.formato) : FORMATOS_LOTE[c.formato]) ? c.formato : "";
    if (!formato) return [];
    const fecha = FECHA.test(String(c.fecha ?? "")) ? String(c.fecha) : "";
    const pilar = pilarDe(c.pilar) ? idDePilar(c.pilar) : "";
    const prod = c.productoId ? activos.find((x) => x.id === c.productoId) : null;
    return [{
      clave: corto(c.clave, 40) || `${fecha}|${formato}`,
      formato,
      ...(fecha ? { fecha } : {}),
      ...(pilar ? { tipo: pilar, pilar } : {}),
      ...(pilar === "maletas" && c.pilarSub ? { pilarSub: corto(c.pilarSub) } : {}),
      ...(CLAVES_NIVEL.includes(c.nivel) ? { nivel: c.nivel } : {}),
      ...(corto(c.deseo) ? { deseo: corto(c.deseo) } : {}),
      ...(corto(c.perfil) ? { perfil: corto(c.perfil) } : {}),
      ...(prod ? { productoId: prod.id } : {}),
      ...(corto(c.semana, 160) ? { semana: corto(c.semana, 160) } : {}),
      ...(corto(c.especial, 120) ? { especial: corto(c.especial, 120) } : {}),
      ...(corto(c.idea, 400) ? { ideaPersona: corto(c.idea, 400) } : {}),
      // La estructura de un video de la competencia que sigue su guion («Planificar mes»: «Estructura del guion»).
      ...((formato === "reel" || formato === "carrusel" || formato === "live") && corto(c.estructuraRef, 900) ? { estructuraRef: corto(c.estructuraRef, 900) } : {}),
      // «Otra»: lo que pide la agencia para esta (y la que había, para no repetirla).
      ...(corto(c.pide, 300) ? { pide: corto(c.pide, 300) } : {}),
      ...(corto(c.antes, 200) ? { antes: corto(c.antes, 200) } : {}),
      ...(corto(c.cambio, 160) ? { cambio: corto(c.cambio, 160) } : {}),
      // Un video con rostro (UGC): lo graba una persona; el guion es para grabarlo.
      ...(formato === "reel" && c.rostro === true ? { rostro: true } : {}),
      // Va a pauta: su caption se escribe como anuncio (lib/pauta.js). Un directo no se pauta.
      ...(formato !== "live" && limpiarPauta(c.pauta) ? { pauta: limpiarPauta(c.pauta) } : {}),
      // La forma del gancho y el ángulo que ya tiene (lib/formasGancho.js): se respetan (darForma).
      ...(formaDe(c.formaGancho) ? { formaGancho: c.formaGancho } : {}),
      ...(/^[\w-]{1,60}$/.test(String(c.angulo ?? "")) ? { angulo: String(c.angulo) } : {}),
    }];
  });
}

/** Un objeto de textos { campo → texto } limpio: sólo campos que existen, en texto y con tope. Pura. */
const textosLimpios = (o, campos = ORDEN_CAMPOS) => Object.fromEntries((o && typeof o === "object" ? Object.entries(o) : [])
  .filter(([k, v]) => campos.includes(k) && typeof v === "string" && v.trim())
  .map(([k, v]) => [k, v.trim().slice(0, MAX_ESCRITO)]));

/**
 * Las publicaciones del modo «campos», limpias: la casilla de siempre (limpiarCasillas, también un directo) más lo ya
 * escrito, los campos que se piden (sólo los que su formato lleva: lib/reglasFormato.js), lo que había en ellos, su
 * forma (estructura, composición y gancho, si ya la tiene) y, en una UGC, su duración y su fórmula. Fuera las que no
 * piden nada. Pura salvo por `activos`.
 */
export function limpiarParaCampos(lista, activos = []) {
  const crudas = (Array.isArray(lista) ? lista : []).slice(0, MAX_CASILLAS).filter((c) => c && typeof c === "object");
  const limpias = limpiarCasillas(crudas, activos, { formatos: FORMATOS_CAMPOS });
  return limpias.flatMap((c) => {
    const o = crudas.find((x) => corto(x.clave, 40) === c.clave) ?? {};
    const campos = ORDEN_CAMPOS.filter((k) => Array.isArray(o.campos) && o.campos.includes(k) && pideCampo(c.formato, k, c.pauta));
    if (!campos.length) return [];
    return [{
      ...c, campos,
      escrito: textosLimpios(o.escrito, [...ORDEN_CAMPOS, "escena"]),
      antes: textosLimpios(o.antes, campos),
      ...(estructuraDe(o.estructura) ? { estructura: estructuraDe(o.estructura).id } : {}),
      ...(COMPOSICIONES.some((x) => x.id === o.composicion) ? { composicionPost: o.composicion } : {}),
      ...(TACTICAS.some(([x]) => x === o.tactica) ? { tacticaPost: o.tactica } : {}),
      ...(formaDe(o.formaGancho) ? { formaGancho: o.formaGancho } : {}),
      ...(/^[\w-]{1,60}$/.test(String(o.angulo ?? "")) ? { angulo: String(o.angulo) } : {}),
      ...(c.rostro ? { duracionUgc: duracionUgc(o.duracionUgc), ...(corto(o.formulaUgc, 80) ? { formulaUgc: corto(o.formulaUgc, 80) } : {}) } : {}),
    }];
  });
}

/**
 * La estrategia guardada del mes (`AAAA-MM`) de este cliente, para el motor, cuando la pantalla no la manda (el lote del
 * mes del Estudio, una publicación suelta): la campaña, las ofertas, el código, el concepto de cada semana con su etapa,
 * el objetivo y el foco. Una consulta sin los días. Null si no hay mes o falla.
 */
async function estrategiaGuardada(acceso, clientId, mes) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(mes ?? ""));
  if (!m) return null;
  try {
    const [fila] = await acceso.leerColumnas("calendars", ["campaign", "week_concepts", "offers", "promo_code", "opciones"],
      { client_id: clientId, year: Number(m[1]), month: Number(m[2]) - 1 }, null, 1);
    if (!fila) return null;
    return estrategiaDelCalendario({
      campaign: fila.campaign, weekConcepts: leerJSON(fila.week_concepts) ?? [], offers: fila.offers, promoCode: fila.promo_code,
      opciones: leerJSON(fila.opciones) ?? {},
    });
  } catch {
    return null;
  }
}

/** Qué composiciones funcionan con este cliente, leído de su galería (una consulta): para quien no lo manda. */
async function composicionesAprendidas(acceso, clientId) {
  try {
    const filas = await acceso.leerColumnas("estudio_archivos", ["prompt", "favorito", "usado_en", "subido", "borrado_at"], { client_id: clientId });
    const a = (f) => ({ prompt: f.prompt, favorito: Boolean(f.favorito), subido: Boolean(f.subido), usadoEn: leerJSON(f.usado_en) ?? [] });
    return aprenderComposiciones(filas.filter((f) => !f.borrado_at).map(a), filas.filter((f) => f.borrado_at).map(a)).orden;
  } catch {
    return [];
  }
}
/**
 * Lo que este cliente ya usó en sus últimos meses, en UNA consulta: las estructuras de carrusel (sus tres últimos meses,
 * para no repetirlas) y las formas de gancho (los cuatro, para no repetirlas y para aprender cuál rinde). Los
 * calendarios se devuelven también (con su id: la cola los nombra así).
 */
export async function recientesDelCliente(acceso, clientId) {
  try {
    const filas = await acceso.leerColumnas("calendars", ["id", "days"], { client_id: clientId }, "year desc, month desc", 4);
    const calendarios = filas.reverse().map((f) => ({ id: f.id, days: leerJSON(f.days) ?? [] }));
    return { estructuras: estructurasDeCalendarios(calendarios.slice(-3)), formas: formasDeCalendarios(calendarios), calendarios };
  } catch {
    return { estructuras: [], formas: [], calendarios: [] };
  }
}

/** Las estructuras de carrusel que este cliente ya usó (sus tres últimos meses), para no repetirlas. */
export async function estructurasRecientes(acceso, clientId) {
  return (await recientesDelCliente(acceso, clientId)).estructuras;
}

/**
 * Qué FORMAS DE GANCHO le rinden a este cliente (lib/formasGancho.js `aprenderFormas`): sus publicaciones con forma ya
 * maduras (DIAS_MADURAR), casadas con la cola PUBLICADA y con el «rinde» de sus métricas (la MISMA cuenta de «Lo mejor»,
 * `rindesDePropias`, corregida por la muestra). Dos lecturas, y sólo si hay al menos MIN_SENALES_FORMA publicaciones con
 * forma: hasta entonces (las de antes no la tienen), nada. Null si no hay con qué o falla.
 */
export async function formasQueRinden(acceso, clientId, calendarios = [], hoy = "") {
  hoy ||= await hoyDe(acceso);
  const hasta = sumarDias(hoy, -DIAS_MADURAR);
  const piezas = piezasConForma(calendarios, { hasta });
  if (piezas.length < MIN_SENALES_FORMA) return null;
  try {
    const [cola, metricas] = await Promise.all([
      acceso.leerColumnas("publicaciones_programadas", ["calendar_id", "post_id", "red", "estado", "variante", "externo_id"], { client_id: clientId, estado: "publicada" }),
      acceso.leerColumnas("metricas_publicacion", ["cuenta_id", "red", "externo_id", "publicada_at", "interacciones", "guardados", "compartidos"],
        { client_id: clientId }, "publicada_at desc", 3000),
    ]);
    const rindes = rindesDePropias(metricas);
    const porExterno = new Map(metricas
      .filter((f) => String(f.publicada_at ?? "").slice(0, 10) <= hasta)
      .map((f) => [`${f.red}:${f.externo_id}`, rindes.get(f)?.senal ?? null]));
    const aprendido = aprenderFormas(piezasConRinde(piezas, { cola, rindes: porExterno }));
    return aprendido.buenas.length || aprendido.malas.length ? aprendido : null;
  } catch {
    return null;
  }
}

/** Los ángulos de venta de los productos (del estudio APROBADO), para darForma: { productoId → [{ id, nombre, publico, linea }] }. */
function angulosDelEstudio(estudio, productos = []) {
  const fuera = {};
  for (const p of productos) {
    const lista = angulosDeProducto(estudio, p.id);
    if (lista.length) fuera[p.id] = lista.map((a) => ({ id: a.id, nombre: a.nombre, publico: a.publico ?? "", linea: lineaDeAngulo(a) }));
  }
  return fuera;
}

/** ¿Tiene el cliente datos REALES con que abrir un gancho (un precio en el catálogo o pruebas en su estudio)? */
function hayDatosReales(productos = [], estudio = null) {
  if (productos.some((p) => String(p?.precio ?? "").trim())) return true;
  return Object.values(limpiarEstudio(estudio)?.productos ?? {}).some((x) => x?.pruebas?.length || String(x?.elementos?.testimonios ?? "").trim());
}
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Cuántas piezas por llamada como mucho (lo que pide la pantalla es 6). */
export const TANDA_MAX = 10;

/**
 * ARMA el pedido del motor (todo lo de antes de llamar a la IA): lee el catálogo, el estudio, el cerebro, el lenguaje
 * del cliente, la estrategia, las fórmulas UGC y los números del negocio, decide la forma de cada pieza (darForma) y
 * escribe el pedido. No llama a la IA ni escribe nada: lo usan `produccionDeLote` (que después lo manda y lee la
 * respuesta) y el conector de Claude (`ficha_de_textos`, worker/lib/herramientasTextos.js: Claude escribe con el MISMO
 * método). → { vacio } (la respuesta sin piezas, cuando la tanda no trae ninguna) o { modo, prompt, salida, funcion,
 * plan, formato, total, tamano, faltan, formulas, negocio, enPauta, rotan, producto, general }.
 */
export async function pedidoDelLote(env, acceso, cliente, datos = {}) {
  const modo = MODOS.includes(datos.modo) ? datos.modo : "niveles";
  const formato = FORMATOS_LOTE[datos.formato] ? datos.formato : "post";
  let orden = (Array.isArray(datos.composiciones) ? datos.composiciones : []).map(String).filter((id) => COMPOSICIONES.some((c) => c.id === id)).slice(0, 30);

  // Lo que no cuesta nada se comprueba antes de leer nada más.
  if (modo === "niveles" && !totalDeCuantas(datos.cuantas)) throw fallo("Escoge al menos un nivel con una idea.");
  if (modo === "tipos" && !celdasPorTipos(datos.tipos).length) throw fallo("Escoge al menos un tipo de pieza con una idea.");
  if (modo === "plan" && !(Array.isArray(datos.casillas) && datos.casillas.length)) throw fallo("El plan no trae publicaciones.");
  if (modo === "campos" && !(Array.isArray(datos.publicaciones) && datos.publicaciones.length)) throw fallo("No hay publicaciones que escribir.");
  const mes = modo === "mes" ? mesDe(datos.mes) : null;
  const hoy = await hoyDe(acceso);
  const local = await localDe(acceso);
  if (modo === "mes") {
    if (!mes) throw fallo("Escoge el mes.");
    if (textoMes(mes.year, mes.month) < hoy.slice(0, 7)) throw fallo("Ese mes ya pasó.");
  }

  const { catalogo, estudio, inventario } = await leerMercado(acceso, cliente.id);
  const general = limpiarEstudio(estudio)?.general ?? null;
  const producto = datos.productoId ? productosActivos(catalogo).find((p) => p.id === datos.productoId) : null;
  if (datos.productoId && !producto) throw fallo("Ese producto no está activo en el catálogo.", 404);
  // Con «la marca en general», rotan los del plan: primero los que tienen fotos (así sale el producto REAL).
  const delPlan = productosParaPlan(catalogo, inventario);
  const rotan = producto ? [producto] : [...delPlan.filter((p) => p.fotos?.length), ...delPlan.filter((p) => !p.fotos?.length)];
  const deseos = general?.deseos ?? [];
  // Las notas fijas de cada día de la semana («los lunes, muebles y camas»): el tema del día y, si nombran un producto
  // del plan, ese día va con él (lib/notasSemana.js). No cambian ni el formato ni el tipo.
  const semana = planSemanalDeFila(cliente);
  const notas = semana.notas;
  const perfiles = general?.perfiles ?? [];
  // Sin las composiciones aprendidas de la pantalla, se leen de la galería (lo hace también «Planificar mes»).
  if (!Array.isArray(datos.composiciones)) orden = await composicionesAprendidas(acceso, cliente.id);
  // Los carruseles rotan de estructura sin repetir las últimas de ese tipo (errores, mitos, paso a paso…), y todas las
  // piezas de forma de gancho sin repetir las de los últimos meses: las dos salen de la MISMA lectura.
  const recientes = await recientesDelCliente(acceso, cliente.id);
  const estructuras = recientes.estructuras;
  // Lo que más le rinde (sólo con muestra), los ángulos del estudio aprobado y si hay datos reales para las formas que
  // los piden: todo lo que darForma necesita para el gancho y el ángulo.
  const forma = {
    formas: recientes.formas,
    formasAprendidas: await formasQueRinden(acceso, cliente.id, recientes.calendarios, hoy),
    angulos: angulosDelEstudio(estudio, productosActivos(catalogo)),
    hayDatos: hayDatosReales(productosActivos(catalogo), estudio),
  };

  let plan;
  let fechas = [];
  if (modo === "mes") {
    fechas = fechasDelMes(mes.year, mes.month, leerJSON(cliente.fechas_especiales), local);
    // Los días que ya tienen publicación no se vuelven a llenar (los manda la pantalla, que mira el calendario).
    const omitir = new Set((Array.isArray(datos.omitir) ? datos.omitir : []).map(String).filter((f) => FECHA.test(f)));
    const dias = diasDelLote({
      ...mes, ritmo: semana.ritmo, fechas,
      dias: (Array.isArray(datos.dias) ? datos.dias : []).map(Number).filter((d) => d >= 0 && d <= 6),
      desde: textoMes(mes.year, mes.month) === hoy.slice(0, 7) ? hoy : "",
    }).filter((d) => !omitir.has(d.fecha));
    const conNotas = producto ? conNotasDelDia(dias, notas, []) : conNotasDelDia(dias, notas, rotan);
    if (!dias.length) {
      throw fallo(omitir.size
        ? "Todos los días que escogiste ya tienen publicación. Para diseñarlas, usa «Diseñar las que ya hay»."
        : "Ese mes no tiene días con tipo de contenido en los días escogidos (revisa el ritmo del cliente).");
    }
    plan = planDelMes(conNotas, { productos: rotan, deseos, perfiles, semilla: datos.semilla, formato, orden, estructuras, ...forma });
  } else if (modo === "plan") {
    // El plan ya viene decidido (formato, tipo, producto, nivel…): la forma de cada pieza la pone darForma.
    const celdas = conNotasDelDia(limpiarCasillas(datos.casillas, productosActivos(catalogo)), notas, rotan);
    if (!celdas.length) throw fallo("El plan no trae publicaciones de un formato que se pueda escribir (post, historia, carrusel o reel).");
    const meses = [...new Set(celdas.map((c) => c.fecha?.slice(0, 7)).filter(Boolean))];
    for (const m of meses) {
      const [y, mm] = m.split("-").map(Number);
      fechas.push(...fechasDelMes(y, mm - 1, leerJSON(cliente.fechas_especiales), local));
    }
    // Lo que el plan no trae (producto, nivel, deseo, perfil, la maleta) lo pone la matriz, sobre el plan ENTERO: así
    // la rotación es la misma en cada tanda. Lo que ya trae (lo decidió «Planificar mes» o una persona) se respeta.
    // El producto foco de la estrategia del mes pesa la mitad de la rotación.
    const foco = typeof datos.estrategia?.focoId === "string" ? datos.estrategia.focoId : "";
    const conMatriz = asignarMatriz(celdas, { productos: rotan, deseos, perfiles, foco }).map((c) => (c.pilar ? { ...c, tipo: c.pilar } : c));
    plan = darForma(conMatriz, { productos: rotan, semilla: datos.semilla, formato, orden, estructuras, ...forma });
  } else if (modo === "campos") {
    // Lo que le falta a publicaciones que ya están en el calendario: la misma forma que el plan (la matriz y darForma
    // completan lo que no traen, para el pedido), y lo que ya traen se respeta: su estructura, su composición y su gancho.
    const celdas = conNotasDelDia(limpiarParaCampos(datos.publicaciones, productosActivos(catalogo)).slice(0, MAX_PUBLICACIONES_CAMPOS), notas, rotan);
    if (!celdas.length) throw fallo("No hay nada que escribir: esas publicaciones ya tienen sus textos o su formato no los lleva.");
    const meses = [...new Set(celdas.map((c) => c.fecha?.slice(0, 7)).filter(Boolean))];
    for (const m of meses) {
      const [y, mm] = m.split("-").map(Number);
      fechas.push(...fechasDelMes(y, mm - 1, leerJSON(cliente.fechas_especiales), local));
    }
    const foco = typeof datos.estrategia?.focoId === "string" ? datos.estrategia.focoId : "";
    const conMatriz = asignarMatriz(celdas, { productos: rotan, deseos, perfiles, foco }).map((c) => (c.pilar ? { ...c, tipo: c.pilar } : c));
    plan = darForma(conMatriz, { productos: rotan, semilla: datos.semilla, formato, orden, estructuras, ...forma })
      .map(({ composicionPost, tacticaPost, ...r }) => ({ ...r, ...(composicionPost ? { composicion: composicionPost } : {}), ...(tacticaPost ? { tactica: tacticaPost } : {}) }))
      // La forma del gancho sólo donde vive el gancho (el titular, el caption, el guion), los 3 ganchos sólo si se pide el
      // guion de la UGC y el ángulo sólo si se escribe lo que la pieza dice: si no, el pedido lleva líneas que nadie usa.
      .map(({ formaGancho, formasGanchos, angulo, anguloNombre, anguloLinea, opciones, ...r }) => {
        const gancho = r.campos.some((k) => CAMPOS_GANCHO.includes(k));
        const conAngulo = Boolean(angulo) && r.campos.some((k) => CAMPOS_ANGULO.includes(k));
        // Las opciones que la IA puede escoger, sólo donde se escribe (la táctica no vuelve en este modo: no se ofrece).
        const op = { ...(gancho && opciones?.formas ? { formas: opciones.formas } : {}), ...(conAngulo && opciones?.angulos ? { angulos: opciones.angulos } : {}) };
        return {
          ...r,
          ...(gancho ? { formaGancho } : {}),
          ...(formasGanchos && r.rostro && r.campos.includes("guion") ? { formasGanchos } : {}),
          ...(conAngulo ? { angulo, anguloNombre, anguloLinea } : {}),
          ...(Object.keys(op).length ? { opciones: op } : {}),
        };
      });
  } else if (modo === "publicacion") {
    // Una sola pieza con lo que la publicación ya decidió (su tipo, producto, nivel, deseo y perfil); lo que falte, lo
    // pone la forma del lote. La fecha especial del día también va.
    const p = datos.publicacion && typeof datos.publicacion === "object" ? datos.publicacion : {};
    const fecha = FECHA.test(String(p.fecha ?? "")) ? String(p.fecha) : "";
    const pilar = pilarDe(p.pilar) ? idDePilar(p.pilar) : "";
    const corto = (t) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const celda = {
      ...(pilar ? { tipo: pilar, pilar } : {}),
      ...(pilar === "maletas" && p.pilarSub ? { pilarSub: corto(p.pilarSub) } : {}),
      ...(CLAVES_NIVEL.includes(p.nivel) ? { nivel: p.nivel } : {}),
      ...(corto(p.deseo) ? { deseo: corto(p.deseo) } : {}),
      ...(corto(p.perfil) ? { perfil: corto(p.perfil) } : {}),
      ...(fecha ? { fecha } : {}),
      // Un UGC: la idea trae su guion para grabar (lib/ugc.js), no uno de reel hecho con IA.
      ...(formato === "reel" && p.rostro === true ? { rostro: true } : {}),
      // Va a pauta: se escribe como anuncio, con sus textos aparte (lib/pauta.js).
      ...(limpiarPauta(p.pauta) ? { pauta: limpiarPauta(p.pauta) } : {}),
    };
    const delPost = p.productoId ? productosActivos(catalogo).find((x) => x.id === p.productoId) : null;
    if (delPost) celda.productoId = delPost.id;
    if (fecha) {
      const [y, m] = fecha.split("-").map(Number);
      fechas = fechasDelMes(y, m - 1, leerJSON(cliente.fechas_especiales), local).filter((f) => f.fecha === fecha);
    }
    const nota = fecha ? notaDelDia(notas, fecha) : "";
    if (nota) {
      celda.notaDia = nota;
      const delaNota = delPost ? null : productoDeNota(nota, rotan);
      if (delaNota) { celda.productoId = delaNota.id; celda.producto = delaNota.nombre; }
    }
    plan = darForma([celda], { productos: delPost ? [delPost, ...rotan.filter((x) => x.id !== delPost.id)] : rotan, semilla: datos.semilla, formato, orden, estructuras, ...forma });
  } else {
    let celdas;
    if (modo === "matriz") {
      // Sólo los deseos y perfiles del estudio aprobado: la matriz no se inventa a quién le habla.
      const ds = (Array.isArray(datos.deseos) ? datos.deseos : []).filter((d) => deseos.some((x) => x.deseo === d));
      const ps = (Array.isArray(datos.perfiles) ? datos.perfiles : []).filter((n) => perfiles.some((x) => x.nombre === n));
      const ns = (Array.isArray(datos.niveles) ? datos.niveles : []).filter((n) => CLAVES_NIVEL.includes(n));
      if (!ds.length || !ps.length) throw fallo("La matriz necesita los deseos y los perfiles del estudio de mercado aprobado.");
      if (!ns.length) throw fallo("Marca al menos un nivel de consciencia.");
      celdas = celdasMatriz({ deseos: ds, perfiles: ps, niveles: ns });
    } else if (modo === "tipos") {
      celdas = asignarMatriz(celdasPorTipos(datos.tipos).map((c) => ({ pilar: c.tipo })), { productos: rotan, deseos, perfiles })
        .map((p) => ({ ...p, tipo: p.pilar }));
    } else {
      celdas = celdasPorNiveles(limpiarCuantas(datos.cuantas));
      // «Producir los anuncios que faltan» del plan de campañas: todas van a pauta en esa etapa, cada una con su nivel.
      // Y cada una con el TIPO que pide su nivel (lib/textosNivel.js): en los fríos (inconsciente, problema), un
      // educativo, nunca un «Anuncio» de venta directa con precio, que choca con un producto que todavía no se ve.
      if (limpiarPauta(datos.pauta)) celdas = celdas.map((c) => ({ ...c, tipo: tipoParaNivel(c.nivel), pauta: limpiarPauta({ ...datos.pauta, nivel: c.nivel }) }));
    }
    // Con un producto escogido, también las piezas frías saben de qué producto es el problema (aunque no salga).
    if (producto) celdas = celdas.map((c) => ({ ...c, productoId: producto.id }));
    // Del cuadro persona × mensaje (Anuncios → Crear): un ángulo PEDIDO (de ese producto, del estudio aprobado; así
    // `anguloPara` no escoge otro) y un perfil PEDIDO (del estudio aprobado). Lo que no es del estudio no entra.
    if (modo === "niveles") {
      const anguloPedido = producto && typeof datos.angulo === "string" ? (forma.angulos[producto.id] ?? []).find((a) => a.id === datos.angulo) : null;
      const perfilPedido = typeof datos.perfil === "string" ? perfiles.find((x) => x.nombre === corto(datos.perfil, 60))?.nombre ?? "" : "";
      if (anguloPedido || perfilPedido) {
        celdas = celdas.map((c) => ({ ...c, ...(anguloPedido ? { angulo: anguloPedido.id } : {}), ...(perfilPedido ? { perfil: perfilPedido } : {}) }));
      }
    }
    plan = darForma(celdas, { productos: rotan, semilla: datos.semilla, formato, orden, estructuras, ...forma });
  }

  const total = plan.length;
  const desde = Math.max(0, Math.floor(Number(datos.desde) || 0));
  const tamano = Math.floor(Number(datos.tamano) || 0);
  // El plan ENTERO (todas las tandas): lo mira el planificador del mes antes de escribir la tanda.
  let planEntero = plan;
  if (tamano > 0) plan = plan.slice(desde, desde + Math.min(tamano, TANDA_MAX));
  if (!plan.length) return { vacio: { ideas: [], ...(modo === "campos" ? { textos: [] } : {}), total, productos: rotan.map((p) => ({ id: p.id, nombre: p.nombre })), conEstudio: Boolean(general) } };

  // Lo que el PLANIFICADOR del mes ya decidió en una tanda anterior (guardado en R2): se aplica sin volver a pagarlo.
  // Lo lee también el conector de Claude (ficha_de_textos), que no llama a ninguna IA.
  const planificable = sePlanifica(modo, datos, total);
  let arco = "";
  let guardadoPlan = null;
  if (planificable) {
    guardadoPlan = await leerPlanGuardado(env, acceso, cliente, planEntero);
    const vigente = planificadoVigente(guardadoPlan, planEntero);
    if (vigente.porClave.size) {
      arco = vigente.arco;
      const aplicar = (r) => (vigente.porClave.has(claveDeCasilla(r)) ? conPlanificado(r, vigente.porClave.get(claveDeCasilla(r))) : r);
      planEntero = planEntero.map(aplicar);
      plan = plan.map(aplicar);
    }
  }

  const usadosProd = new Set(plan.map((r) => r.productoId).filter(Boolean));
  const textoEstudio = [
    general ? resumenGeneral(general) : "",
    ...rotan.filter((p) => usadosProd.has(p.id) && estudio?.productos?.[p.id]).slice(0, 3).map((p) => notaDeProducto(estudio.productos[p.id], p)),
  ].filter(Boolean).join("\n\n");

  // La estrategia del mes: la que manda la pantalla («Planificar mes» la tiene a medias, sin guardar) o, si no la manda,
  // la guardada en el calendario de ese mes. Así la lee TODO modo, también el lote del Estudio y una publicación suelta.
  const mesDelPlan = mes ? textoMes(mes.year, mes.month) : (plan.find((r) => r.fecha)?.fecha ?? "").slice(0, 7);
  const estrategia = datos.estrategia && typeof datos.estrategia === "object" ? datos.estrategia : await estrategiaGuardada(acceso, cliente.id, mesDelPlan);

  // El cerebro, buscado con las palabras de los TIPOS de esta tanda (lib/materialTipo.js): un educativo y un testimonio
  // no necesitan los mismos pasajes. Lo que un tipo necesita de verdad (testimonios, garantía, equipo…) se busca aparte:
  // si no hay nada, se le dice a la IA que no lo invente y a la persona qué falta (`faltan`).
  // Va por BLOQUES (la ficha técnica, las pautas, los pasajes, el rubro), cada uno con su tope (TOPES_CONTEXTO): antes se
  // juntaba todo y se cortaba a 6.000 caracteres, y lo último (los pasajes, el rubro) a veces no llegaba.
  const bloques = { ficha: "", pautas: "", pasajes: "", rubro: "" };
  let hayCerebro = false;
  const faltan = [];
  try {
    const c = await contextoCerebro(env, acceso, cliente.id, consultaDelPlan(plan, { producto: producto?.nombre ?? "" }), { para: "texto", presupuesto: 6000 });
    Object.assign(bloques, { ficha: c?.ficha ?? "", pautas: c?.pautas ?? "", pasajes: c?.pasajes ?? "" });
    hayCerebro = Boolean(c?.ficha || c?.pautas || c?.pasajes);
    for (const k of materialDelPlan(plan)) {
      if (!MATERIAL[k]?.buscar) continue;
      const hits = c?.notas ? await buscarCerebro(env, acceso, cliente.id, MATERIAL[k].buscar, { para: "texto", n: 1, per: 1 }) : [];
      if (!hits.length) faltan.push(k);
    }
  } catch { /* sin cerebro, con el catálogo y el estudio */ }
  // El educativo lee entera la nota «Saber del rubro» (la propone la IA y la aprueba una persona en Cerebro).
  if (conEducativo(plan)) {
    // Por su ruta o, si alguien la creó a mano, por su título.
    let rubro = await acceso.leerUno("cerebro_notas", { client_id: cliente.id, ruta: RUTA_RUBRO }).catch(() => null);
    if (!rubro) rubro = await leerNotaCerebro(env, acceso, cliente.id, TITULO_RUBRO, { para: "texto" }).catch(() => null);
    if (rubro?.texto && !rubro.interna) bloques.rubro = String(rubro.texto).slice(0, 4000);
    else faltan.push("rubro");
  }

  // El LENGUAJE DEL CLIENTE (lib/lenguajeCliente.js): las frases exactas de sus clientes, en TODOS los modos. Por su ruta
  // o, si alguien la escribió a mano, por su título (sólo si el cerebro tiene notas). Una nota interna no cuenta.
  let lenguaje = "";
  try {
    let nota = await acceso.leerUno("cerebro_notas", { client_id: cliente.id, ruta: RUTA_LENGUAJE }).catch(() => null);
    if (!nota && hayCerebro) nota = await leerNotaCerebro(env, acceso, cliente.id, TITULO_LENGUAJE, { para: "texto" }).catch(() => null);
    if (nota?.texto && !nota.interna) lenguaje = String(nota.texto).slice(0, MAX_LENGUAJE);
  } catch { /* sin la nota, como siempre */ }

  // EJEMPLOS del propio cliente (lib/motorTextos.js): lo que aprobó y lo que mejor le rindió, como referencia del TONO.
  // Dos lecturas (las aprobaciones de sus últimos meses y sus métricas), y sólo si hay.
  const ejemplos = bloqueDeEjemplos(await ejemplosDe(acceso, cliente.id, recientes.calendarios, hoy));

  // Las UGC: la voz de ESTA marca en sus videos (nota «Voz UGC») y las estructuras de guion de la agencia, para que la
  // IA escoja ENTRE LAS DE UGC (`para`, lib/formulasUgc.js; las de sólo voz en off no se ofrecen aquí). La que escogió
  // una persona en la publicación se busca entre todas: la escogió ella.
  let ugc = "";
  let formulas = [];
  const conUgc = modo === "campos" ? plan.filter((c) => c.rostro && c.campos.includes("guion")) : plan.filter((c) => c.rostro);
  if (conUgc.length) {
    formulas = await leerEstructuras(acceso).catch(() => []);
    const voz = await vozUgcDe(env, acceso, cliente.id);
    // La fórmula que la agencia escogió en la publicación (`formulaUgc`) manda: va en su línea, en su duración.
    if (modo === "campos") {
      plan = plan.map((r) => {
        const f = r.rostro && r.formulaUgc ? formulas.find((x) => x.id === r.formulaUgc) : null;
        return f ? { ...r, formulaLinea: lineaDeFormula(f, r.duracionUgc) } : r;
      });
    }
    const escoge = modo !== "campos" || plan.some((r) => r.rostro && r.campos.includes("guion") && !r.formulaLinea);
    const d = modo === "campos" ? conUgc[0].duracionUgc ?? 30 : 30;
    ugc = [lineaDeVozUgc(voz?.texto), escoge ? bloqueDeFormulas(formulas, d, { uso: "ugc" }).replace(/\nEmpieza tu respuesta[^\n]*$/, "") : ""].filter(Boolean).join("\n\n");
  }

  // Lo que va a pauta: el tipo de negocio y el destino del cliente (sus números del negocio), una lectura y sólo si hace
  // falta. Si falla, la regla va sin ellos (con WhatsApp de destino, el de casi toda la agencia).
  let negocio = null;
  let aprendido = null;
  const enPauta = plan.filter((r) => r.pauta);
  if (enPauta.length) {
    [negocio, aprendido] = await Promise.all([leerNegocio(acceso, cliente.id).catch(() => null), preferenciasDelCliente(acceso, cliente.id)]);
    plan = plan.map((r) => (r.pauta ? { ...r, lineaPauta: lineaDePauta(r.pauta, r) } : r));
  }
  const bloquePauta = (opciones) => (enPauta.length
    ? [bloqueDeAnuncio({ tipo: negocio?.tipo ?? "", destino: negocio?.destino ?? "", etapas: enPauta.map((r) => r.pauta.etapa), ...opciones }), aprendido?.linea ?? ""].filter(Boolean).join("\n")
    : "");

  const usados = (Array.isArray(datos.usados) ? datos.usados : []).map((t) => String(t ?? "").slice(0, 80)).filter(Boolean).slice(0, 30);
  const productos = Object.fromEntries(rotan.filter((p) => usadosProd.has(p.id)).map((p) => [p.id, lineaDeProducto(p, { inventario }).slice(2)]));
  const perfilesTexto = Object.fromEntries(perfiles.map((p) => [p.nombre, lineaDePerfil(p)]));
  const fechasTexto = fechas.map((f) => `${f.fecha} · ${f.nombre}${f.delicada ? " (delicada: sin promociones)" : ""}`);
  const kit = (() => { try { return kitDe(cliente); } catch { return null; } })();
  // La ficha de diseño «imagen» ya NO se pide por defecto: la escribe el director de arte al diseñar cada pieza
  // (worker/lib/estudio/fichas.js), y aquí se comía la mitad de la salida. Quien la necesite la pide con `conFicha`.
  const conFicha = datos.conFicha === true && modo !== "campos";
  const comunArgs = {
    marca: cliente.name, productos, perfiles: perfilesTexto, estudio: textoEstudio, bloques, fechasEspeciales: fechasTexto, estrategia,
    falta: lineaDeLoQueFalta(faltan), ugc, cliente: textoDelCliente(cliente), lenguaje, ejemplos,
  };
  const prodArgs = {
    ...comunArgs, formato, mes: modo === "mes", nota: modo === "publicacion" ? String(datos.nota ?? "").slice(0, 600) : "",
    pauta: bloquePauta({ conCampo: true, enJson: true }), conFicha,
    // Los tipos de arte de la marca (de cuál sale cada pieza: sirve para la escena) y, sólo con la ficha, la identidad.
    identidad: conFicha ? identidadParaFichas(cliente, plan, await manualDelEspacio(acceso).catch(() => null)) : "",
    artes: lineaDeTiposArte(kit?.tiposArte),
  };
  const camposArgs = { ...comunArgs, pauta: bloquePauta({ conCampo: false }) };

  /**
   * El pedido de UN grupo de piezas de la tanda: lo FIJO sale de la tanda entera (`plan`) y es igual en todas las
   * llamadas; lo de estas piezas, de `grupo`. `masUsados`: los titulares que ya escribieron las llamadas anteriores.
   */
  const armar = (grupo, { masUsados = [], arco: elArco = arco, planTodo = plan } = {}) => (modo === "campos"
    ? partesDeCampos({ ...camposArgs, plan: grupo, planTodo, usados: [...masUsados, ...usados].slice(0, 30) })
    : partesDeProduccion({ ...prodArgs, plan: grupo, planTodo, usados: [...masUsados, ...usados].slice(0, 30), arco: elArco }));
  /** La salida de un grupo: lo que escribe cada pieza (el razonamiento va aparte). */
  const salidaDe = (grupo) => (modo === "campos"
    ? grupo.reduce((t, r) => t + r.campos.reduce((u, c) => u + ({ guion: 700, descripcion: 350, idea: 150, textoPieza: 80, hashtags: 80, titulo: 30, anuncio: 650 }[c] ?? 100), 0), 0) + 600
    // Lo que va a pauta escribe además sus textos de anuncio; una UGC, sus 3 ganchos; con la ficha, unas 350 palabras más.
    : grupo.reduce((t, r) => t + (FORMATOS_LOTE[r.formato ?? formato]?.guiado ? 850 : 450) + (conFicha && !FORMATOS_LOTE[r.formato ?? formato]?.guiado ? 500 : 0) + (r.pauta ? 650 : 0) + 60 + (r.rostro ? 120 : 0), 0) + 800);
  const pidenGuion = plan.some((r) => r.campos?.includes("guion"));
  const funcion = modo === "campos" ? (pidenGuion ? "guiones" : plan.length === 1 ? "publicación" : "descripciones")
    : modo === "mes" || modo === "plan" ? "lote del mes" : modo === "publicacion" ? "publicación" : "ideas de anuncios";
  const { fijo, variable } = armar(plan);
  return {
    modo, plan, formato, total, tamano, faltan, formulas, negocio, enPauta, rotan, producto, general,
    prompt: `${fijo}\n\n${variable}`,
    salida: salidaDe(plan),
    funcion,
    armar, salidaDe, arco, planificable, planEntero, guardadoPlan,
    // Lo que el planificador necesita (sólo en el mes): todo lo de la marca, la ficha del cliente y la estrategia.
    paraPlanificar: planificable ? {
      contexto: textoDelContexto({ estudio: textoEstudio, bloques, lenguaje, ejemplos }),
      cliente: textoDelCliente(cliente), estrategia: textoEstrategiaDelMes(estrategia), fechas: fechasTexto,
      perfiles: perfiles.map((p) => `- ${p.nombre}: ${lineaDePerfil(p)}`),
      productos: Object.fromEntries(rotan.map((p) => [p.id, lineaDeProducto(p, { inventario }).slice(2)])), usados,
    } : null,
  };
}

// ------------------------------------------------------------
// Escribir como lo haría Claude: planificar, de pocas en pocas y revisar
// ------------------------------------------------------------

/** Cuántas piezas escribe cada llamada (antes, 6 con 9 campos cada una: cada pieza recibía muy poca atención). */
export const PIEZAS_POR_LLAMADA = 2;
/** En el modo «campos» (piezas que ya tienen idea: menos que escribir), 3. */
export const PIEZAS_POR_LLAMADA_CAMPOS = 3;
/** Cuántas llamadas a la vez (como el director de arte: más, y la cuenta empieza a decir 429). */
export const LLAMADAS_A_LA_VEZ = 3;

/** La tanda partida en grupos de `n` (el último, con lo que quede). Pura. */
export const enGrupos = (plan = [], n = PIEZAS_POR_LLAMADA) => Array.from({ length: Math.ceil(plan.length / n) }, (_, i) => plan.slice(i * n, i * n + n));

/** Dónde se guarda lo planificado del mes de un cliente (fuera de `clientes/`: /api/media no lo sirve). */
const clavePlan = (acceso, clienteId, mes) => `planificador/${acceso.ownerId}/${clienteId}/${mes}.json`;
const mesDeLasCasillas = (plan = []) => (plan.find((r) => r.fecha)?.fecha ?? "").slice(0, 7) || "sin-mes";

async function leerPlanGuardado(env, acceso, cliente, plan) {
  try {
    const obj = await env.MEDIA?.get?.(clavePlan(acceso, cliente.id, mesDeLasCasillas(plan)));
    return obj ? JSON.parse(await obj.text()) : null;
  } catch {
    return null;
  }
}

/**
 * EL PLANIFICADOR DEL MES (lib/motorTextos.js): una llamada (función «planificador del mes», hueco del asistente: el
 * modelo del chat) mira las casillas del mes que aún no tienen plan —hasta MAX_PLANIFICAR desde la tanda— con todo lo
 * de la marca y decide por casilla la idea en una línea, el gancho y el ángulo (entre sus opciones) y el porqué, con un
 * arco del mes. Se guarda en R2 por casilla (con su firma) para las tandas siguientes. → { plan (la tanda, con lo
 * decidido), arco } o null si no hacía falta o falló (la tanda sigue sin él: el redactor escoge entre las opciones).
 */
async function planificarMes(env, acceso, cliente, pedido) {
  const { plan, planEntero, paraPlanificar, guardadoPlan, formato } = pedido;
  const vigente = planificadoVigente(guardadoPlan, planEntero);
  const k = claveDeCasilla;
  if (plan.every((r) => vigente.porClave.has(k(r)))) return null;
  const desde = Math.max(0, planEntero.findIndex((r) => k(r) === k(plan[0] ?? {})));
  const pendientes = [...planEntero.slice(desde), ...planEntero.slice(0, desde)].filter((r) => !vigente.porClave.has(k(r))).slice(0, MAX_PLANIFICAR);
  const yaPlanificadas = planEntero.filter((r) => vigente.porClave.has(k(r))).map((r) => lineaPlanificada(r, vigente.porClave.get(k(r))));
  const r = await llamarIA(env, acceso, cliente, {
    prompt: pedidoDelPlanificador({
      marca: cliente.name, lineas: pendientes.map((x) => lineaDePieza(x, paraPlanificar.productos, formato)), contexto: paraPlanificar.contexto,
      cliente: paraPlanificar.cliente, estrategia: paraPlanificar.estrategia, fechas: paraPlanificar.fechas, perfiles: paraPlanificar.perfiles,
      planificadas: yaPlanificadas, arco: vigente.arco, usados: paraPlanificar.usados,
    }),
    salida: Math.min(12_000, 400 + pendientes.length * 140),
    funcion: "planificador del mes",
  });
  const leido = leerPlanificador(r.texto, pendientes);
  if (!leido?.piezas.size) return null;
  // Se guarda junto a lo de antes (las otras tandas del mes), cada casilla con su firma.
  const piezas = { ...(guardadoPlan && planificadoVigente(guardadoPlan, planEntero).porClave.size ? guardadoPlan.piezas : {}) };
  for (const x of pendientes) if (leido.piezas.has(x.n)) piezas[k(x)] = planificadoParaGuardar(x, leido.piezas.get(x.n));
  const arco = leido.arco || vigente.arco;
  try {
    await env.MEDIA?.put?.(clavePlan(acceso, cliente.id, mesDeLasCasillas(planEntero)), JSON.stringify({ v: 1, at: new Date().toISOString(), arco, piezas }));
  } catch { /* sin guardar, esta tanda lo usa igual */ }
  const porClave = new Map(Object.entries(piezas));
  return { plan: plan.map((x) => (porClave.has(k(x)) && !x.planificada ? conPlanificado(x, porClave.get(k(x))) : x)), arco, modelo: r.modelo };
}

/** Las aprobaciones de sus últimos meses y sus métricas → los ejemplos (lib/motorTextos.js). Vacío si falla o no hay. */
async function ejemplosDe(acceso, clientId, calendarios = [], hoy = "") {
  hoy ||= await hoyDe(acceso);
  try {
    const ids = calendarios.map((c) => c.id).filter(Boolean);
    const [aprobadas, metricas] = await Promise.all([
      ids.length ? acceso.leerVarios("approvals", ["calendar_id", "post_id"], "calendar_id", ids, { estado: "aprobado" }).catch(() => []) : [],
      acceso.leerColumnas("metricas_publicacion", ["cuenta_id", "red", "texto", "publicada_at", "interacciones", "guardados", "compartidos"],
        { client_id: clientId }, "publicada_at desc", 300).catch(() => []),
    ]);
    return ejemplosDelCliente({ calendarios, aprobadas: new Set(aprobadas.map((a) => `${a.calendar_id}|${a.post_id}`)), metricas, hoy });
  } catch {
    return [];
  }
}

/** El pedido de una llamada: en dos bloques con lo fijo en caché si se va a reusar (más de una llamada), o en un texto. */
const comoPrompt = ({ fijo, variable }, reusa) => (reusa
  ? [{ type: "text", text: `${fijo}\n`, cache_control: { type: "ephemeral" } }, { type: "text", text: variable }]
  : `${fijo}\n\n${variable}`);

/**
 * El REVISOR (lib/motorTextos.js, función «crítica de textos», hueco de redacción): una llamada por tanda con lo fijo del
 * redactor delante (lo lee de la caché) que reescribe SÓLO lo flojo, y las piezas que repiten con su vecina con la opción
 * que les dio el código. → Map n → { cambios, motivo } (vacío si todo pasa). Si falla, vacío: la tanda sale igual.
 */
async function revisarTanda(env, acceso, cliente, pedido, { plan, crudas, ideasLeidas, variedad, reusa, arco = "" }) {
  // Lo fijo EXACTO de las llamadas del redactor (la misma tanda y el mismo arco): así lo lee de la caché.
  const { fijo } = pedido.armar(plan, { planTodo: plan, arco });
  const productos = Object.fromEntries(pedido.rotan.map((p) => [p.id, p.nombre]));
  const porN = new Map(ideasLeidas.map((i) => [i.n, i]));
  const piezas = plan.filter((r) => crudas.has(r.n)).map((r) => ({ r: { ...r, ...escogidoDe(r, crudas.get(r.n)), ...(porN.get(r.n) ? { formaGancho: porN.get(r.n).formaGancho, angulo: porN.get(r.n).angulo, anguloLinea: porN.get(r.n).anguloLinea ?? r.anguloLinea } : {}) }, escrito: crudas.get(r.n) }));
  const variable = pedidoDeCritica({ modo: pedido.modo === "campos" ? "campos" : "ideas", piezas, productos, formato: pedido.formato, variedad });
  try {
    const r = await llamarIA(env, acceso, cliente, { prompt: comoPrompt({ fijo, variable }, reusa), salida: 600 + piezas.length * 350, funcion: "crítica de textos" });
    return leerCritica(r.texto, plan, pedido.modo === "campos" ? "campos" : "ideas");
  } catch (e) {
    console.error("motor: el revisor falló (la tanda sale sin revisar)", e?.message ?? e);
    return new Map();
  }
}

/**
 * Escribe la tanda como lo haría Claude: (1) en el mes, el PLANIFICADOR decide antes el mes entero; (2) de
 * PIEZAS_POR_LLAMADA en PIEZAS_POR_LLAMADA (la primera llamada sola: deja lo fijo en la caché y sus titulares van a las
 * demás, que salen de LLAMADAS_A_LA_VEZ en LLAMADAS_A_LA_VEZ); (3) la VARIEDAD (vecinas que escogieron lo mismo) y (4)
 * el REVISOR. Lo que falla en (1) o (4) no tumba la tanda. → { crudas: Map n → lo escrito, plan, modelo, aviso,
 * revisadas }.
 */
async function escribirTanda(env, acceso, cliente, pedido, datos = {}) {
  let { plan } = pedido;
  let arco = pedido.arco;
  if (pedido.planificable) {
    try {
      const p = await planificarMes(env, acceso, cliente, pedido);
      if (p) { plan = p.plan; arco = p.arco; }
    } catch (e) {
      console.error("motor: el planificador falló (se escribe sin él)", e?.message ?? e);
    }
  }
  const grupos = enGrupos(plan, pedido.modo === "campos" ? PIEZAS_POR_LLAMADA_CAMPOS : PIEZAS_POR_LLAMADA);
  const revisar = datos.revisar !== false && plan.length >= MIN_REVISAR;
  const reusa = grupos.length > 1 || revisar;
  const crudas = new Map();
  const errores = [];
  let modelo = "";
  let aviso = null;
  const leerCrudas = pedido.modo === "campos" ? crudasDeCampos : (t, g) => crudasDe(t, g);
  const escribir = async (grupo, masUsados) => {
    const r = await llamarIA(env, acceso, cliente, { prompt: comoPrompt(pedido.armar(grupo, { masUsados, arco, planTodo: plan }), reusa), salida: pedido.salidaDe(grupo), funcion: pedido.funcion });
    // Sólo las de SU grupo: una llamada que devuelva otros números no pisa lo que escribió otra.
    const suyas = new Set(grupo.map((x) => x.n));
    return { r, crudas: new Map([...leerCrudas(r.texto, grupo)].filter(([n]) => suyas.has(n))) };
  };
  const apuntar = (res) => {
    if (res.status === "rejected") { errores.push(res.reason); return; }
    modelo ||= res.value.r.modelo;
    aviso ||= res.value.r.aviso ?? null;
    for (const [n, x] of res.value.crudas) if (!crudas.has(n)) crudas.set(n, x);
  };
  apuntar(...(await Promise.allSettled([escribir(grupos[0], [])])));
  // Sin presupuesto, las demás llamadas tampoco saldrían: se dice ya.
  if (!crudas.size && errores[0]?.estado === 402) throw errores[0];
  const titulares = [...crudas.values()].map((x) => String(x?.titular || x?.titulo || "").slice(0, 80)).filter(Boolean);
  const resto = grupos.slice(1);
  for (let k = 0; k < resto.length; k += LLAMADAS_A_LA_VEZ) {
    (await Promise.allSettled(resto.slice(k, k + LLAMADAS_A_LA_VEZ).map((g) => escribir(g, titulares)))).forEach(apuntar);
  }
  if (!crudas.size) {
    // Sin presupuesto, o la IA caída: el motivo de verdad, no uno genérico.
    const e = errores.find((x) => x?.estado === 402) ?? errores[0];
    if (e) throw e;
    return { crudas, plan, modelo, aviso, revisadas: 0 };
  }
  let revisadas = 0;
  if (revisar) {
    // Lo leído antes de revisar (para ver qué vecinas repiten lo que escogieron).
    const leidas = pedido.modo === "campos"
      ? leerCamposDe(crudas, plan).map((t) => ({ ...t, productoId: plan.find((r) => r.n === t.n)?.productoId ?? "" }))
      : leerIdeas(crudas, plan, pedido.formato);
    const variedad = choquesDeVariedad(leidas, plan);
    const criticas = await revisarTanda(env, acceso, cliente, { ...pedido, plan }, { plan, crudas, ideasLeidas: leidas, variedad, reusa, arco });
    for (const [n, { cambios }] of criticas) {
      // Lo reescrito por el revisor sobre lo de antes; si era una de las que repetían, con la opción que le dio el código.
      const v = variedad.find((x) => x.n === n);
      crudas.set(n, {
        ...crudas.get(n), ...cambios,
        ...(v?.formaGancho ? { forma: v.formaGancho } : {}), ...(v?.angulo ? { angulo: v.angulo } : {}), ...(v?.tactica ? { tactica: v.tactica } : {}),
      });
      revisadas += 1;
    }
  }
  return { crudas, plan, modelo, aviso, revisadas, arco };
}

/** → { ideas, producto, productos, conEstudio, modelo, aviso, revisadas } (en el modo «campos», { textos, total, faltan?, modelo, aviso, revisadas }) */
export async function produccionDeLote(env, acceso, cliente, datos = {}) {
  const pedido = await pedidoDelLote(env, acceso, cliente, datos);
  if (pedido.vacio) return pedido.vacio;
  const { modo, formato, total, tamano, faltan, formulas, negocio, enPauta, rotan, producto, general } = pedido;
  const { crudas, plan, modelo, aviso, revisadas } = await escribirTanda(env, acceso, cliente, pedido, datos);
  if (modo === "campos") {
    const textos = leerCamposDe(crudas, plan, { destino: negocio?.destino ?? "" }).map(({ formula, ...t }) => {
      const id = formula ? formulaUsada(`FÓRMULA: ${formula}`, formulas) : "";
      return id ? { ...t, formulaUgc: id } : t;
    });
    if (!textos.length && !tamano) throw fallo("La IA no devolvió textos que se puedan leer. Inténtalo otra vez.", 502);
    return { textos, total, ...(faltan.length ? { faltan } : {}), modelo, aviso, ...(revisadas ? { revisadas } : {}) };
  }
  const nombres = new Map(rotan.map((p) => [p.id, p.nombre]));
  // Lo que va a pauta: sus textos de anuncio (vienen en la misma respuesta) y 3 hashtags como mucho.
  const anuncios = enPauta.length ? anunciosDeCrudas(crudas, { destino: negocio?.destino ?? "" }) : new Map();
  const ideas = leerIdeas(crudas, plan, formato)
    // Lo que sólo era para el pedido (la línea de la pauta, la del ángulo, las formas de los 3 ganchos, las opciones y
    // lo del planificador) no vuelve.
    .map(({ lineaPauta: _l, anguloLinea: _a, formasGanchos: _f, opciones: _o, planificada: _p, ...i }) => (i.pauta
      ? { ...i, ...(i.hashtags ? { hashtags: recortarHashtags(i.hashtags) } : {}), ...(anuncios.get(i.n) ? { anuncio: anuncios.get(i.n) } : {}) }
      : i))
    .map((i) => (i.productoId ? { ...i, producto: nombres.get(i.productoId) ?? i.producto ?? "" } : i))
    // «Titular\nApoyo»: lo que va escrito en la pieza (el textoPieza de la publicación).
    .map((i) => ({ ...i, textoPieza: textoDeIdea(i) }))
    // La fórmula UGC por su nombre → su id (`formulaUgc`, lo que recuerda la publicación).
    .map(({ formula, ...i }) => {
      const id = formula ? formulaUsada(`FÓRMULA: ${formula}`, formulas) : "";
      return id ? { ...i, formulaUgc: id } : i;
    });
  if (!ideas.length && !tamano) throw fallo("La IA no devolvió ideas que se puedan leer. Inténtalo otra vez.", 502);
  return {
    ideas, total, ...(faltan.length ? { faltan } : {}),
    producto: producto ? { id: producto.id, nombre: producto.nombre, precio: producto.precio } : null,
    productos: rotan.map((p) => ({ id: p.id, nombre: p.nombre })),
    conEstudio: Boolean(general),
    modelo, aviso, ...(revisadas ? { revisadas } : {}),
  };
}

/** Los textos de anuncio de lo que va a pauta, de las crudas (lib/pauta.js `anunciosDeRespuesta` lee un texto). */
const anunciosDeCrudas = (crudas, opciones) => anunciosDeRespuesta(JSON.stringify({ ideas: [...crudas].map(([n, x]) => ({ ...x, n })) }), opciones);

/** Compatibilidad con el nombre de antes (anuncios por nivel). */
export const ideasDeLote = (env, acceso, cliente, datos = {}) => produccionDeLote(env, acceso, cliente, { modo: "niveles", ...datos });

/** Un perfil del estudio de mercado en una línea para el motor, con los sesgos que más lo mueven (curso de campañas). */
const lineaDePerfil = (p) => [
  p.quien, p.dolor && `le duele: ${p.dolor}`, p.aspiracion && `quiere: ${p.aspiracion}`,
  p.sesgos?.length && `lo mueve: ${nombresDeSesgos(p.sesgos).toLowerCase()}`,
].filter(Boolean).join("; ");

/**
 * Lo que la ficha de diseño del motor de ideas necesita de la marca: su kit, sus plantillas y cómo se diseña cada tipo
 * del plan (el manual de la agencia o el de la casa). Sin kit, sólo lo de los tipos.
 */
function identidadParaFichas(cliente, plan = [], manual = null) {
  try {
    const kit = kitDe(cliente);
    const porTipo = bloqueDeDisenoPorTipo(plan.map((r) => r.tipo ?? r.pilar), manual);
    // Los tipos de arte de la marca (curso de campañas): de cuál sale cada pieza; van aunque el kit esté sin preparar.
    const artes = lineaDeTiposArte(kit.tiposArte);
    if (kitVacio(kit)) return [artes, porTipo].filter(Boolean).join("\n");
    return [bloqueDeMarca(kit), artes, kit.plantillas.length ? `Plantillas de la marca (si una encaja, la ficha la nombra; la que «ES LA DE» un tipo va en las de ese tipo):\n${kit.plantillas.map(lineaDePlantilla).join("\n")}` : "", porTipo].filter(Boolean).join("\n");
  } catch {
    return "";
  }
}
