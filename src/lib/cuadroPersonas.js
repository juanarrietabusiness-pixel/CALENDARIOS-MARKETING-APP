// ============================================================
// «¿A QUIÉN NO LE ESTÁS HABLANDO?»: el cuadro PERSONA × MENSAJE de los anuncios de un cliente (puro)
//
// En las filas, las PERSONAS (los perfiles del estudio de mercado APROBADO, de dos a cuatro); en las columnas, los
// MENSAJES (los ángulos de venta del estudio aprobado, de los productos activos). Cada casilla dice cuántos anuncios
// que corren le hablan a esa persona con ese mensaje y cuánto dinero se llevaron en 30 días. Las casillas vacías son
// los HUECOS: gente a la que no se le habla, o mensajes que no se le han probado. Para cada hueco, tres ideas de
// anuncio armadas aquí (sin IA) con el ángulo y una frase REAL de un cliente.
//
// De dónde sale cada cosa (nada se pregunta a Meta: todo es D1):
//   · Las personas y los mensajes: `mercado_clientes.estudio` (el APROBADO; nunca el borrador).
//   · Los anuncios y su gasto: `anuncios_clientes.en_pauta` (lib/enPauta.js), lo que dejó la última revisión 3Q o el
//     repaso diario del cron. Sólo lo que corre (`activo`), con su gasto de 30 días.
//   · A quién le habla cada anuncio: lo que una persona asignó a mano (`anuncios_clientes.cuadro`, 0104) o, si no, lo
//     que se DEDUCE de la pieza (su `perfil` y su `angulo`; también el ángulo de su hueco en el plan de campañas). Un
//     anuncio montado subiendo la pieza no trae nada de eso: sale en «Sin asignar».
//   · Las frases reales: las respuestas de la encuesta «Tu opinión» (`voz_cliente`) y la nota «Lenguaje del cliente»
//     del cerebro. NUNCA se inventa una frase: una idea sin frase real sale sin cita y lo dice.
//
// CUÁNDO NO SE AFIRMA NADA (gris, «todavía no se sabe»):
//   · Una casilla con anuncios pero con menos gasto que `gastoMinimo` (el número mágico del día de la lectura o, sin
//     él, `GASTO_MINIMO_CASILLA`): se le habla tan poco que no cuenta ni como hueco ni como cubierta.
//   · Todo el cuadro, si los anuncios no se han leído nunca (`en_pauta` sin `leidoAt`): no se sabe qué corre.
//   · Cómo habla una persona, con menos de `MIN_RESPUESTAS_PERSONA` respuestas de la encuesta que se le parezcan.
//
//   · Cuánto PESA cada persona en lo que dicen los clientes, con menos de `MIN_VOCES_PERSONAS` comentarios o respuestas
//     que se parezcan a alguna: las personas no se dan por definidas con menos.
//   · Si una casilla RINDE, con menos de `MIN_RESULTADOS_CASILLA` resultados o de `MIN_DIAS_CASILLA` días corriendo (o
//     si la foto de `en_pauta` no trae esos datos: una de antes no los guardaba).
//   · Que a una persona le falta o le sobra dinero, si la diferencia podría deberse a los anuncios sin asignar.
//   · Las partes del gasto, si la suma del cuadro no es igual a lo que se leyó (`cuentas.cuadra`).
//
// Lo que se parece una frase a una persona o a un mensaje se mide por PALABRAS en común (sin tildes, sin las vacías,
// por su raíz): es una ayuda para escoger la cita, no una clasificación. Por eso nunca se dice «lo dijo esta persona»,
// y el peso de cada persona se enseña siempre como una ESTIMACIÓN.
//
// TRES COSAS QUE NO SON LO MISMO:
//   · «Sin asignar»: no se sabe a quién le habla el anuncio (falta su persona o su mensaje).
//   · «Para todos» (`PARA_TODOS`): se sabe que no le habla a nadie en particular. Se marca a mano y su gasto va aparte.
//   · Un hueco: una persona y un mensaje sin ningún anuncio.
//
// Con palabras propias: nada de esto copia el texto de ningún curso.
// ============================================================

import { limpiarEstudio, angulosDeProducto, productosActivos, jsonDe } from "./estudioMercado.js";
import { limpiarEnPauta, resolverAngulo, MAX_ANUNCIOS_POR_PUBLICACION } from "./enPauta.js";
import { respuestaDeFila } from "./vozCliente.js";
import { TEMAS_LENGUAJE, plegar } from "./lenguajeCliente.js";
import { busquedaDelCuadro } from "./lotePauta.js";
import { formatoMoneda } from "./anuncios.js";

/** Cuántos mensajes (columnas) se enseñan de entrada: los más usados y, después, los primeros del estudio. */
export const MAX_MENSAJES_CUADRO = 6;
/** Con menos respuestas de la encuesta que se le parezcan, no se afirma cómo habla una persona. */
export const MIN_RESPUESTAS_PERSONA = 3;
/**
 * Con menos comentarios o respuestas de clientes no se dan por definidas las personas, y con menos que se parezcan a
 * alguna no se dice cuánto pesa cada una: sale «todavía no se sabe», nunca un porcentaje.
 */
export const MIN_VOCES_PERSONAS = 30;
/** Para decir si una casilla (o una persona) RINDE: al menos estos resultados en 30 días y estos días corriendo. */
export const MIN_RESULTADOS_CASILLA = 30;
export const MIN_DIAS_CASILLA = 7;
/** Desde cuántos puntos de diferencia entre lo que pesa una persona y la parte del gasto que recibe se avisa. */
export const PUNTOS_DE_BRECHA = 15;
/**
 * «Para todos»: el anuncio no le habla a nadie en particular. Se guarda en el sitio de la persona; no puede chocar con
 * la clave de una persona de verdad (`clavePersona` sólo deja letras, números y guiones).
 */
export const PARA_TODOS = "*";
/** El reparto de la próxima tanda de anuncios, en partes de cien, y de cuántas piezas se habla si no se dice otra cosa. */
export const REPARTO_TANDA = Object.freeze({ desatendida: 40, rinde: 40, prueba: 20 });
export const PIEZAS_TANDA = 10;
/** Una respuesta «se parece» a una persona si comparte al menos estas palabras con su descripción. */
export const MIN_PALABRAS_AFINES = 2;
/** El gasto de 30 días por debajo del cual una casilla no cuenta, cuando no hay número mágico (en la moneda de la cuenta). */
export const GASTO_MINIMO_CASILLA = 5;
/** Cuántos huecos se detallan (con sus ideas) y cuántas ideas lleva cada uno. */
export const MAX_HUECOS = 8;
export const IDEAS_POR_HUECO = 3;
/** Cuántas frases reales se enseñan por persona, y lo que mide una cita como mucho. */
export const MAX_FRASES_PERSONA = 3;
export const MAX_CITA = 220;
/** Una frase de menos palabras no sirve de cita («el precio», «todo bien»). */
export const MIN_PALABRAS_FRASE = 3;
/** Si la última lectura de los anuncios tiene más días, se avisa: puede haber cambiado. */
export const DIAS_LECTURA_VIEJA = 7;
/** Cuántas asignaciones a mano guarda un cliente y cuántas se cambian de una vez. */
export const MAX_ASIGNADOS = 400;
export const MAX_CAMBIOS_CUADRO = 100;
/** Cuántos anuncios lee la IA de una vez al proponer. */
export const MAX_ANUNCIOS_PROPUESTA = 40;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const num = (v) => (v == null || v === "" ? 0 : Number(v) || 0);
const r2 = (n) => Math.round(n * 100) / 100;
const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const esObjeto = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const ID_ANUNCIO = /^[\w-]{1,40}$/;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
/** Los días entre un día (AAAA-MM-DD, o una fecha que empiece así) y hoy; null si alguno no es una fecha. */
const diasDesde = (dia, hoy) => {
  const a = String(dia ?? "").slice(0, 10);
  const b = String(hoy ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  return Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000));
};
/** Una suma de dinero sin el ruido de los decimales: en centavos. */
const sumar = (lista, de = (x) => x) => lista.reduce((s, x) => s + Math.round(num(de(x)) * 100), 0) / 100;

/** El nombre de una persona como clave: sin tildes, en minúsculas, con guiones. Pura. */
export const clavePersona = (nombre) => plegar(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** La clave de una casilla. */
export const claveCasilla = (persona, mensaje) => `${persona}|${mensaje}`;

// ------------------------------------------------------------
// Las palabras en común
// ------------------------------------------------------------

const VACIAS = new Set(("para pero porque como cuando donde desde hasta entre sobre tiene tienen tener tenia tenian tengo esta este esto estos estas estan estaba "
  + "ellos ellas nosotros usted ustedes mucho mucha muchos muchas poco poca todo toda todos todas cada algo nada otra otro otros otras quien quienes cual cuales "
  + "tambien solo siempre nunca hace hacer hacen puede pueden poder estar haber habia aqui alli ahora antes despues bien mejor mismo misma unos unas "
  + "quiere quieren quiero busca buscan sabe saben gente persona personas cosa cosas ademas aunque mientras durante casi tanto tanta menos").split(" "));

/** Las raíces de las palabras que dicen algo de un texto (4 letras o más, sin las vacías; los cinco primeros caracteres). */
function raices(texto) {
  return new Set(plegar(texto).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)).map((w) => w.slice(0, 5)));
}
const enComun = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

// ------------------------------------------------------------
// Las personas y los mensajes (sólo del estudio APROBADO)
// ------------------------------------------------------------

/**
 * Las PERSONAS: los perfiles del estudio (`estudio` es el APROBADO, la columna `mercado_clientes.estudio`; un borrador
 * no se pasa aquí). → [{ id, nombre, quien, dolor, aspiracion, trabajo, probo }], las que traiga el estudio (de dos a
 * cuatro). Pura.
 */
export function personasDelEstudio(estudio) {
  const vistos = new Set();
  return (limpiarEstudio(estudio)?.general?.perfiles ?? []).flatMap((p) => {
    const id = clavePersona(p.nombre);
    if (!id || vistos.has(id)) return [];
    vistos.add(id);
    return [{ id, nombre: p.nombre, quien: p.quien ?? "", dolor: p.dolor ?? "", aspiracion: p.aspiracion ?? "", trabajo: p.trabajo ?? "", probo: p.probo ?? "" }];
  });
}

/**
 * Los MENSAJES: los ángulos de venta del estudio aprobado, de los productos ACTIVOS del catálogo (sin catálogo, de
 * todos los del estudio), en el orden del catálogo. → [{ clave: «producto:ángulo», id, productoId, producto, nombre,
 * publico, ganchos, problemaExterno, dolor, solucion, diferencial, garantia, objecion, falsaCreencia }]. Pura.
 */
export function mensajesDelEstudio(estudio, catalogo = null) {
  const e = limpiarEstudio(estudio);
  if (!e) return [];
  const productos = Array.isArray(catalogo)
    ? productosActivos(catalogo).map((p) => ({ id: p.id, nombre: p.nombre }))
    : Object.keys(e.productos).map((id) => ({ id, nombre: id }));
  return productos.flatMap((p) => angulosDeProducto(e, p.id).map((a) => ({
    clave: `${p.id}:${a.id}`, id: a.id, productoId: p.id, producto: p.nombre, nombre: a.nombre, publico: a.publico ?? "", ganchos: a.ganchos ?? [],
    problemaExterno: a.problemaExterno ?? "", dolor: a.dolor ?? "", solucion: a.solucion ?? "", diferencial: a.diferencial ?? "",
    garantia: a.garantia ?? "", objecion: a.objecion ?? "", falsaCreencia: a.falsaCreencia ?? "",
  })));
}

const textoDePersona = (p) => [p.nombre, p.quien, p.dolor, p.aspiracion, p.trabajo, p.probo].join(" ");
const textoDeMensaje = (m) => [m.nombre, m.problemaExterno, m.dolor, m.solucion, m.diferencial, m.objecion, m.falsaCreencia].join(" ");

// ------------------------------------------------------------
// Lo que se guarda: a quién le habla cada anuncio, dicho a mano
// ------------------------------------------------------------

/**
 * `anuncios_clientes.cuadro`, limpio: { v: 1, asignados: { id → { persona, mensaje, por, at, ia? } }, actualizado }.
 * `persona` es la clave de una persona o `PARA_TODOS` (el anuncio no le habla a nadie en particular). Pura.
 */
export function limpiarCuadro(x) {
  const d = typeof x === "string" ? (() => { try { return JSON.parse(x); } catch { return null; } })() : x;
  const asignados = {};
  for (const [id, a] of Object.entries(esObjeto(d?.asignados) ? d.asignados : {})) {
    if (!ID_ANUNCIO.test(id) || !esObjeto(a)) continue;
    const persona = corto(a.persona, 60);
    const mensaje = corto(a.mensaje, 130);
    if (!persona && !mensaje) continue;
    asignados[id] = { persona, mensaje, por: corto(a.por, 80), at: corto(a.at, 40), ...(a.ia === true ? { ia: true } : {}) };
  }
  // Si no caben, se quedan las más recientes.
  const lista = Object.entries(asignados).sort(([, a], [, b]) => String(b.at).localeCompare(String(a.at))).slice(0, MAX_ASIGNADOS);
  return { v: 1, asignados: Object.fromEntries(lista), actualizado: typeof d?.actualizado === "string" ? d.actualizado.slice(0, 40) : null };
}

/**
 * Lo guardado con unos cambios: `cambios` es { "<id del anuncio>": { persona, mensaje, ia? } | null } (null, o los dos
 * vacíos, la quita). Una persona o un mensaje que no están en el estudio aprobado se RECHAZAN (no se guarda nada de
 * ese anuncio). La persona puede ser `PARA_TODOS`. `por`: quien lo hizo; `at`: cuándo.
 * → { cuadro, cambiados, rechazados }. Pura.
 */
export function asignarEnCuadro(guardado, cambios, { por = "", at = "", personas = [], mensajes = [] } = {}) {
  const cuadro = limpiarCuadro(guardado);
  const idsPersona = new Set([...personas.map((p) => p.id), PARA_TODOS]);
  const clavesMensaje = new Set(mensajes.map((m) => m.clave));
  let cambiados = 0;
  let rechazados = 0;
  for (const [id, c] of Object.entries(esObjeto(cambios) ? cambios : {}).slice(0, MAX_CAMBIOS_CUADRO)) {
    if (!ID_ANUNCIO.test(id)) { rechazados++; continue; }
    const persona = esObjeto(c) ? corto(c.persona, 60) : "";
    const mensaje = esObjeto(c) ? corto(c.mensaje, 130) : "";
    if ((persona && !idsPersona.has(persona)) || (mensaje && !clavesMensaje.has(mensaje))) { rechazados++; continue; }
    if (!persona && !mensaje) {
      if (cuadro.asignados[id]) { delete cuadro.asignados[id]; cambiados++; }
      continue;
    }
    cuadro.asignados[id] = { persona, mensaje, por: corto(por, 80), at: corto(at, 40), ...(c.ia === true ? { ia: true } : {}) };
    cambiados++;
  }
  return { cuadro: limpiarCuadro({ ...cuadro, actualizado: cambiados ? at || cuadro.actualizado : cuadro.actualizado }), cambiados, rechazados };
}

// ------------------------------------------------------------
// Las frases reales de los clientes
// ------------------------------------------------------------

/** Para qué sirve cada frase: contar el problema, decir por qué escogen la marca o nombrar la duda que frena. */
const CLASE_DE_PREGUNTA = Object.freeze({ problema: "problema", buscaba: "problema", porque: "valor", freno: "duda", sorpresa: "valor", amigo: "valor", extranaria: "valor" });
const CLASE_DE_TEMA = Object.freeze({ dolor: "problema", deseo: "problema", duda: "duda", elogio: "valor" });

/** De dónde sale una cita, como se dice debajo de ella. */
export const NOMBRE_FUENTE = Object.freeze({ encuesta: "respuesta de la encuesta", lenguaje: "Lenguaje del cliente" });

/** Una frase larga se corta en una palabra, con «…»: lo que queda sigue siendo lo que escribió. */
function recortarCita(texto) {
  const t = corto(texto, 2000);
  if (t.length <= MAX_CITA) return t;
  const corte = t.slice(0, MAX_CITA - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > MAX_CITA * 0.6 ? corte.slice(0, espacio) : corte).replace(/[\s,;:]+$/, "")}…`;
}

/**
 * Las frases de la nota «Lenguaje del cliente» (lib/lenguajeCliente.js `notaDeLenguaje`: `## <tema>` y `- «frase» (3)`),
 * con su tema. Lo que está bajo «Lo que odian de otras opciones» NO entra (lo dicen clientes de otras marcas) ni lo de
 * «Para escribir» (son reglas, no frases de clientes). Una nota escrita a mano, sin títulos, también vale: cada «…».
 * `veces`: cuántos comentarios la dicen, si la nota lo trae («- «frase» (3)»); sólo cuando son más de una. Pura.
 */
export function frasesDeLaNota(texto) {
  const salida = [];
  let tema = "";
  let fuera = false;
  for (const linea of String(texto ?? "").split("\n")) {
    const h = /^#{1,3}\s+(.+?)\s*$/.exec(linea);
    if (h) {
      const titulo = h[1].split("·")[0].trim();
      tema = TEMAS_LENGUAJE.find((t) => t.nombre === titulo)?.id ?? "";
      fuera = tema === "competencia" || /^para escribir/i.test(titulo);
      continue;
    }
    if (fuera) continue;
    for (const m of linea.matchAll(/«([^«»]{8,600})»(?:\s*\((\d{1,3})\))?/g)) {
      const veces = Math.min(999, Number(m[2]) || 1);
      salida.push({ texto: m[1].trim(), tema, ...(veces > 1 ? { veces } : {}) });
    }
    if (salida.length >= 80) break;
  }
  return salida;
}

/**
 * Todas las frases REALES que hay de los clientes de un cliente. `voz`: las filas (o respuestas) de la encuesta «Tu
 * opinión»; `lenguaje`: el texto de la nota «Lenguaje del cliente» (vacío si no hay o si es interna).
 * → { frases: [{ texto, fuente: "encuesta" | "lenguaje", clase: "problema" | "valor" | "duda" | "", productoId,
 *     respuestaId, tema? y veces? (las de la nota) }], respuestas (cuántas respuestas de la encuesta traen algo),
 *     hayNota }. Pura.
 */
export function frasesReales({ voz = [], lenguaje = "" } = {}) {
  const vistas = new Set();
  const frases = [];
  const entra = (texto, resto) => {
    const cita = recortarCita(texto);
    const plano = plegar(cita);
    if (plano.split(" ").length < MIN_PALABRAS_FRASE || vistas.has(plano)) return;
    vistas.add(plano);
    // `entero`: lo que escribió, sin recortar y plegado (para saber si una frase de la nota es un trozo de una respuesta).
    frases.push({ texto: cita, productoId: "", respuestaId: "", ...resto, raices: raices(cita), entero: plegar(corto(texto, 2000)) });
  };
  let respuestas = 0;
  for (const fila of Array.isArray(voz) ? voz : []) {
    const r = respuestaDeFila(fila);
    if (!r || !Object.keys(r.respuestas).length) continue;
    respuestas++;
    for (const [id, texto] of Object.entries(r.respuestas)) {
      entra(texto, { fuente: "encuesta", clase: CLASE_DE_PREGUNTA[id] ?? "", productoId: r.producto, respuestaId: r.id });
    }
  }
  const deNota = frasesDeLaNota(lenguaje);
  for (const f of deNota) entra(f.texto, { fuente: "lenguaje", clase: CLASE_DE_TEMA[f.tema] ?? "", tema: f.tema, veces: f.veces ?? 1 });
  return { frases, respuestas, hayNota: deNota.length > 0 };
}

// ------------------------------------------------------------
// Cuánto pesa cada persona en lo que dicen los clientes (una ESTIMACIÓN por palabras)
// ------------------------------------------------------------

/**
 * Las VOCES de los clientes, para contarlas: cada respuesta de la encuesta es una (una persona que contestó), y cada
 * frase de la nota «Lenguaje del cliente» cuenta las veces que la nota dice que se repite. Una frase de la nota que es
 * un trozo de una respuesta de la encuesta no se cuenta otra vez. `fan`: la dijo alguien que YA compró (la encuesta se
 * manda a quien compró; lo que la nota guarda como «Lo que celebran», también).
 * → [{ raices, cuenta, fan, fuente }]. Pura.
 */
export function vocesDeClientes(reales) {
  const frases = reales?.frases ?? [];
  const porRespuesta = new Map();
  for (const f of frases) {
    if (f.fuente !== "encuesta") continue;
    const v = porRespuesta.get(f.respuestaId) ?? { raices: new Set(), enteros: [], cuenta: 1, fan: true, fuente: "encuesta" };
    for (const x of f.raices) v.raices.add(x);
    v.enteros.push(f.entero);
    porRespuesta.set(f.respuestaId, v);
  }
  const deEncuesta = [...porRespuesta.values()];
  const dichas = deEncuesta.flatMap((v) => v.enteros);
  const deNota = frases
    .filter((f) => f.fuente === "lenguaje" && !dichas.some((t) => t.includes(f.entero)))
    .map((f) => ({ raices: f.raices, cuenta: Math.max(1, Math.floor(num(f.veces)) || 1), fan: f.tema === "elogio", fuente: "lenguaje" }));
  return [...deEncuesta.map((v) => ({ raices: v.raices, cuenta: v.cuenta, fan: v.fan, fuente: v.fuente })), ...deNota];
}

/**
 * Cuánto pesa cada persona en lo que dicen los clientes: qué parte de las voces se parece a cada una. Una voz «se
 * parece» a la persona con la que comparte más palabras (al menos `MIN_PALABRAS_AFINES`); si empata entre varias, se
 * reparte entre ellas; si no llega con ninguna, no cuenta para nadie. Es una ESTIMACIÓN por palabras en común, no una
 * clasificación: por eso `parte` sólo se da con `MIN_VOCES_PERSONAS` voces que se parezcan a alguna (`conPeso`).
 *
 * → { total (las voces que hay), afines (las que se parecen a alguna persona), minimo, definidas (hay `minimo` voces),
 *     conPeso, porPersona: { "<id>": { voces, parte (0–100, o null si no se puede decir), soloFans } }, texto }.
 *   `soloFans`: todo lo que se le parece lo dijo gente que ya compró. Pura.
 */
export function pesoDePersonas(personas = [], reales = null) {
  const voces = vocesDeClientes(reales);
  const rp = personas.map((p) => raices(textoDePersona(p)));
  const cuenta = personas.map(() => ({ voces: 0, fans: 0 }));
  let total = 0;
  let afines = 0;
  for (const v of voces) {
    total += v.cuenta;
    const n = rp.map((r) => enComun(v.raices, r));
    const mejor = Math.max(0, ...n);
    if (mejor < MIN_PALABRAS_AFINES) continue;
    const empatadas = n.flatMap((x, i) => (x === mejor ? [i] : []));
    afines += v.cuenta;
    for (const i of empatadas) {
      cuenta[i].voces += v.cuenta / empatadas.length;
      if (v.fan) cuenta[i].fans += v.cuenta / empatadas.length;
    }
  }
  const definidas = total >= MIN_VOCES_PERSONAS;
  const conPeso = afines >= MIN_VOCES_PERSONAS;
  const voz = (n) => plural(n, "comentario o respuesta de clientes", "comentarios y respuestas de clientes");
  const texto = !total ? `Todavía no se sabe cuánto pesa cada persona: no hay comentarios ni respuestas de clientes (hacen falta ${MIN_VOCES_PERSONAS}).`
    : !definidas ? `Con ${voz(total)} todavía no se dan por definidas las personas ni se sabe cuánto pesa cada una (hacen falta ${MIN_VOCES_PERSONAS}).`
      : !conPeso ? `Todavía no se sabe cuánto pesa cada persona: de ${voz(total)}, ${afines === 1 ? "sólo 1 se parece" : `sólo ${afines} se parecen`} a alguna (hacen falta ${MIN_VOCES_PERSONAS}).`
        : `De ${voz(total)}, ${afines} se parecen a alguna persona. El peso de cada una es una estimación por las palabras que comparten, no una cuenta exacta.`;
  return {
    total, afines, minimo: MIN_VOCES_PERSONAS, definidas, conPeso, texto,
    porPersona: Object.fromEntries(personas.map((p, i) => [p.id, {
      voces: Math.round(cuenta[i].voces * 10) / 10,
      parte: conPeso ? Math.round((100 * cuenta[i].voces) / afines) : null,
      soloFans: cuenta[i].voces > 0 && cuenta[i].fans >= cuenta[i].voces,
    }])),
  };
}

// ------------------------------------------------------------
// Los anuncios que corren y a quién le habla cada uno
// ------------------------------------------------------------

/** Un anuncio de una publicación de `en_pauta`, como lo usa el cuadro. `e`: la entrada de su publicación. */
function anuncioDePublicacion(a, clave, e) {
  const cifras = a?.d30 ?? (e.activo ? null : a?.d7 ?? null);
  const gasto = r2(num(cifras?.gasto));
  return {
    id: String(a?.id ?? ""), nombre: corto(a?.nombre, 120), campana: corto(a?.campana, 120), gasto,
    // Sin cifras de 30 días y sin gasto, tampoco hubo resultados; con gasto y sin cifras no se sabe.
    resultados: cifras ? num(cifras.resultados) : gasto === 0 ? 0 : null,
    // Desde cuándo corre: el día en que Meta dice que se creó; si la foto no lo guardó, desde que se vio en pauta.
    creado: corto(a?.creado || e.desde, 10), tipoResultado: corto(a?.tipoResultado || e.tipoResultado, 20),
    publicacion: clave, post: esObjeto(e.post) ? e.post : null, titulo: corto(e.post?.titulo, 80),
  };
}

/**
 * Los anuncios que corren según `en_pauta`: los de cada publicación activa (con su pieza) y los que no tienen
 * publicación del calendario. → [{ id, nombre, campana, gasto (30 días), resultados (30 días; null si la foto no los
 * guardó), creado (AAAA-MM-DD o ""), tipoResultado, publicacion (clave o ""), post, titulo }], sin repetir. Pura.
 */
export function anunciosQueCorren(enPauta) {
  const g = limpiarEnPauta(enPauta);
  const vistos = new Set();
  const lista = [];
  const entra = (a) => { if (a.id && !vistos.has(a.id)) { vistos.add(a.id); lista.push(a); } };
  for (const [clave, e] of Object.entries(g.publicaciones)) {
    if (!e.activo) continue;
    for (const a of e.anuncios) entra(anuncioDePublicacion(a, clave, e));
  }
  for (const a of g.sinPublicacion.lista) {
    const gasto = r2(num(a?.gasto30));
    entra({
      id: String(a?.id ?? ""), nombre: corto(a?.nombre, 120), campana: corto(a?.campana, 120), gasto,
      // Una foto de antes no guardaba los resultados ni el día de estos anuncios: no se sabe (salvo que no gastaran).
      resultados: a?.resultados30 != null ? num(a.resultados30) : gasto === 0 ? 0 : null,
      creado: corto(a?.creado, 10), tipoResultado: corto(a?.tipoResultado, 20), publicacion: "", post: null, titulo: "",
    });
  }
  return lista;
}

/**
 * Los anuncios que YA NO corren y `en_pauta` todavía recuerda (los de una publicación del calendario que dejó de estar
 * en pauta, con sus últimas cifras): lo que ya se probó. Los que se montaron subiendo la pieza no se recuerdan al
 * apagarse. → la misma forma que `anunciosQueCorren`. Pura.
 */
export function anunciosApagados(enPauta) {
  const g = limpiarEnPauta(enPauta);
  const vistos = new Set();
  const lista = [];
  for (const [clave, e] of Object.entries(g.publicaciones)) {
    if (e.activo) continue;
    for (const a of e.anuncios) {
      const x = anuncioDePublicacion(a, clave, e);
      if (x.id && !vistos.has(x.id)) { vistos.add(x.id); lista.push(x); }
    }
  }
  return lista;
}

/**
 * A quién le habla un anuncio: lo asignado a mano manda, mitad por mitad; lo que falte se deduce de su pieza (el
 * `perfil` y el `angulo` que guardó la foto; si no, el ángulo de su hueco en el plan de campañas). Una asignación a
 * una persona o un mensaje que ya no están en el estudio no cuenta. Marcado a mano como «para todos», su persona es
 * `PARA_TODOS`. → { persona, mensaje, origen: { persona, mensaje } } con origen "mano" | "pieza" | "plan" | "". Pura.
 */
export function lugarDeAnuncio(anuncio, { personas = [], mensajes = [], asignados = {}, angulosDePlan = null } = {}) {
  const mano = asignados[anuncio.id] ?? null;
  const post = anuncio.post;
  const hayPersona = (id) => Boolean(id) && personas.some((p) => p.id === id);
  const hayMensaje = (clave) => Boolean(clave) && mensajes.some((m) => m.clave === clave);
  let persona = "";
  let dePersona = "";
  if (mano?.persona === PARA_TODOS || hayPersona(mano?.persona)) { persona = mano.persona; dePersona = "mano"; }
  else if (post?.perfil && hayPersona(clavePersona(post.perfil))) { persona = clavePersona(post.perfil); dePersona = "pieza"; }
  let mensaje = "";
  let deMensaje = "";
  if (hayMensaje(mano?.mensaje)) { mensaje = mano.mensaje; deMensaje = "mano"; }
  else {
    // La foto guarda la clave del ángulo: «producto:ángulo» (del plan) o el id que puso el lote, ya sin tildes.
    const del = post?.angulo ? resolverAngulo(post.angulo, post.productoId ?? "", mensajes) : null;
    if (del) { mensaje = del.clave; deMensaje = "pieza"; }
    else {
      const plan = anuncio.publicacion ? (angulosDePlan instanceof Map ? angulosDePlan.get(anuncio.publicacion) : angulosDePlan?.[anuncio.publicacion]) : null;
      if (hayMensaje(plan?.clave)) { mensaje = plan.clave; deMensaje = "plan"; }
    }
  }
  return { persona, mensaje, origen: { persona: dePersona, mensaje: deMensaje } };
}

// ------------------------------------------------------------
// Las ideas de un hueco (por código, sin IA)
// ------------------------------------------------------------

/** El nivel de consciencia de las piezas de un hueco: a quien nunca se le ha hablado, o con un mensaje para público frío, por el problema. */
function nivelDeHueco(mensaje, personaSinAnuncios) {
  if (mensaje.publico === "frio") return "problema";
  if (mensaje.publico === "tibio") return "producto";
  return personaSinAnuncios ? "problema" : "solucion";
}

const punto = (t) => { const s = corto(t, 400); return s && !/[.!?…]$/.test(s) ? `${s}.` : s; };

/**
 * Las frases que mejor acompañan un hueco: las del producto del mensaje y las que comparten palabras con el mensaje o
 * con la persona, primero. Es sólo el ORDEN: ninguna se cambia. Pura.
 */
function frasesParaHueco(frases, persona, mensaje) {
  const rp = raices(textoDePersona(persona));
  const rm = raices(textoDeMensaje(mensaje));
  return frases
    .map((f, i) => ({ f, i, puntos: 2 * enComun(f.raices, rm) + enComun(f.raices, rp) + (f.productoId && f.productoId === mensaje.productoId ? 2 : 0) }))
    .sort((a, b) => b.puntos - a.puntos || a.i - b.i)
    .map((x) => x.f);
}

/**
 * Las TRES ideas de anuncio de un hueco, armadas con el ángulo del estudio y una frase real de un cliente cada una
 * (distintas mientras haya): contar el problema con sus palabras, decir por qué escogen la marca y responder la duda
 * que frena. Sin frase real, la idea sale sin cita (`cita: null`) y lo dice (`sinCita`). Ninguna frase se inventa ni se
 * retoca. → [{ titulo, gancho ("" si el estudio no trae uno), texto, cita: { texto, fuente, de } | null, sinCita? }]. Pura.
 */
export function ideasDeHueco(persona, mensaje, frases = []) {
  const orden = frasesParaHueco(frases, persona, mensaje);
  const usadas = new Set();
  const tomar = (clase) => {
    const f = orden.find((x) => !usadas.has(x) && x.clase === clase) ?? orden.find((x) => !usadas.has(x) && !x.clase) ?? null;
    if (f) usadas.add(f);
    return f;
  };
  // Primero cada idea con una frase de SU clase; lo que quede sin cita toma cualquier otra frase real que sobre.
  const planes = [
    { clase: "problema", titulo: "Su problema, con sus palabras" },
    { clase: "valor", titulo: "Por qué escogerte" },
    { clase: "duda", titulo: "La duda que frena" },
  ].map((p) => ({ ...p, frase: tomar(p.clase) }));
  for (const p of planes) {
    if (!p.frase) { p.frase = orden.find((x) => !usadas.has(x)) ?? null; if (p.frase) usadas.add(p.frase); }
  }
  const g = mensaje.ganchos ?? [];
  const para = `Para ${persona.nombre}`;
  const textos = {
    problema: {
      gancho: g[0] || mensaje.problemaExterno,
      texto: [
        mensaje.problemaExterno ? `Empieza por lo que le pasa: ${punto(mensaje.problemaExterno)}` : `Empieza por el problema del mensaje «${mensaje.nombre}».`,
        mensaje.solucion ? `Sigue con cómo lo resuelve: ${punto(mensaje.solucion)}` : "",
        persona.dolor ? `${para}, que lo vive así: ${punto(persona.dolor)}` : `${para}.`,
      ],
    },
    valor: {
      gancho: g[1] || mensaje.diferencial || g[0],
      texto: [
        mensaje.diferencial ? `Cuenta lo que lo distingue: ${punto(mensaje.diferencial)}` : mensaje.solucion ? `Cuenta cómo lo resuelve: ${punto(mensaje.solucion)}` : `Cuenta el mensaje «${mensaje.nombre}» con un ejemplo concreto.`,
        persona.aspiracion ? `${para}, que quiere esto: ${punto(persona.aspiracion)}` : `${para}.`,
      ],
    },
    duda: {
      gancho: mensaje.objecion || mensaje.falsaCreencia || g[2],
      texto: [
        mensaje.objecion ? `Responde de frente la duda: ${punto(mensaje.objecion)}` : mensaje.falsaCreencia ? `Desarma lo que cree y no es así: ${punto(mensaje.falsaCreencia)}` : "Responde la duda que más frena antes de comprar.",
        mensaje.garantia ? `Con la prueba real del estudio: ${punto(mensaje.garantia)}` : "Sin prometer una garantía que el estudio no tiene.",
        `${para}.`,
      ],
    },
  };
  return planes.slice(0, IDEAS_POR_HUECO).map((p) => ({
    titulo: p.titulo,
    // El gancho sale del estudio (los `ganchos` del ángulo o su campo de esa idea); si no trae ninguno, va vacío.
    gancho: corto(textos[p.clase].gancho, 220),
    texto: textos[p.clase].texto.filter(Boolean).join(" "),
    cita: p.frase ? { texto: p.frase.texto, fuente: p.frase.fuente, de: NOMBRE_FUENTE[p.frase.fuente] } : null,
    ...(p.frase ? {} : { sinCita: "Sin frase real de un cliente todavía: esta idea sale sólo del estudio." }),
  }));
}

/** Lo que se le pide al lote del Estudio para un hueco: a quién, con qué mensaje y las frases reales en que se apoya. Pura. */
export function pideDeHueco(persona, mensaje, ideas = []) {
  const citas = [...new Set(ideas.map((i) => i.cita?.texto).filter(Boolean))];
  let pide = `Anuncios para «${persona.nombre}» con el mensaje «${mensaje.nombre}»${mensaje.producto ? ` (${mensaje.producto})` : ""}: tres ganchos distintos.`;
  // Las frases, mientras quepan enteras (la indicación del lote mide 400): una frase a medias no es lo que dijo.
  const cabecera = " Así lo dicen sus clientes (para el gancho; no es un testimonio con nombre): ";
  const caben = [];
  for (const c of citas) {
    const prueba = `${pide}${cabecera}${[...caben, c].map((x) => `«${x}»`).join(" · ")}`;
    if (prueba.length > 400) break;
    caben.push(c);
  }
  if (caben.length) pide += `${cabecera}${caben.map((x) => `«${x}»`).join(" · ")}`;
  return pide.slice(0, 400);
}

// ------------------------------------------------------------
// Si rinde: sólo con resultados y días de sobra
// ------------------------------------------------------------

/**
 * Lo que se puede decir de cómo rinden unos anuncios juntos (los de una casilla, o los de una persona). Sólo se juzga
 * con `MIN_RESULTADOS_CASILLA` resultados en 30 días y `MIN_DIAS_CASILLA` días corriendo (el anuncio más antiguo), y
 * contra el número mágico de la lectura (`referencia`: lo más que se quiere pagar por resultado). Por debajo, o si la
 * foto no guardó esos datos, «todavía no se sabe»: nunca una conclusión.
 *
 * → { estado: "rinde" | "caro" | "pronto" | "sin-dato" | "sin-referencia", gasto, resultados (o null), dias (o null),
 *     costo (o null), texto }. Pura.
 */
export function juicioDeAnuncios(anuncios = [], { referencia = null, hoy = "", moneda = "USD" } = {}) {
  const gasto = sumar(anuncios, (a) => a.gasto);
  const sinResultados = anuncios.some((a) => a.resultados == null);
  const resultados = sinResultados ? null : anuncios.reduce((s, a) => s + num(a.resultados), 0);
  const edades = anuncios.map((a) => diasDesde(a.creado, hoy)).filter((d) => d != null);
  const dias = edades.length ? Math.max(...edades) : null;
  const costo = resultados > 0 ? r2(gasto / resultados) : null;
  const base = { gasto, resultados, dias, costo };
  const noSeSabe = "Todavía no se sabe si rinde";
  if (resultados == null) return { ...base, estado: "sin-dato", texto: `${noSeSabe}: de sus anuncios no se guardaron los resultados. Se guardan la próxima vez que se lean.` };
  if (dias == null) return { ...base, estado: "sin-dato", texto: `${noSeSabe}: no se sabe cuántos días llevan corriendo. Se sabrá la próxima vez que se lean.` };
  if (new Set(anuncios.map((a) => a.tipoResultado).filter(Boolean)).size > 1) {
    return { ...base, costo: null, estado: "sin-dato", texto: `${noSeSabe}: sus anuncios buscan resultados distintos y no se pueden sumar.` };
  }
  if (resultados < MIN_RESULTADOS_CASILLA || dias < MIN_DIAS_CASILLA) {
    return { ...base, estado: "pronto", texto: `${noSeSabe}: lleva ${plural(resultados, "resultado", "resultados")} en ${plural(dias, "día", "días")} (hacen falta ${MIN_RESULTADOS_CASILLA} resultados y ${MIN_DIAS_CASILLA} días).` };
  }
  const cada = `${resultados} resultados a ${formatoMoneda(costo, moneda)} cada uno`;
  if (!(num(referencia) > 0)) return { ...base, estado: "sin-referencia", texto: `${cada}. Falta el número mágico para decir si rinde.` };
  return costo <= referencia
    ? { ...base, estado: "rinde", texto: `Rinde: ${cada} (tu número mágico es ${formatoMoneda(referencia, moneda)}).` }
    : { ...base, estado: "caro", texto: `Sale caro: ${cada}, más que tu número mágico (${formatoMoneda(referencia, moneda)}).` };
}

// ------------------------------------------------------------
// La próxima tanda: cómo repartirla
// ------------------------------------------------------------

/**
 * `piezas` repartidas según `REPARTO_TANDA` (40 % a la persona desatendida, 40 % a la que rinde y 20 % a prueba), en
 * piezas enteras que suman `piezas` (lo que sobra del redondeo va a la parte que más se quedó corta).
 * → { desatendida, rinde, prueba }. Pura.
 */
export function repartirPiezas(piezas = PIEZAS_TANDA, partes = REPARTO_TANDA) {
  const n = Math.max(0, Math.floor(num(piezas)));
  const claves = Object.keys(partes);
  const total = claves.reduce((s, k) => s + num(partes[k]), 0) || 1;
  const exacto = claves.map((k) => (n * num(partes[k])) / total);
  const salida = exacto.map(Math.floor);
  let faltan = n - salida.reduce((s, x) => s + x, 0);
  const porResto = exacto.map((x, i) => ({ i, resto: x - Math.floor(x) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const { i } of porResto) { if (faltan <= 0) break; salida[i]++; faltan--; }
  return Object.fromEntries(claves.map((k, i) => [k, salida[i]]));
}

/**
 * El reparto de la próxima tanda de anuncios, SÓLO si hay datos para decirlo: una persona desatendida confirmada (las
 * tres cosas descartadas) y una persona cuyos anuncios rinden (con resultados y días de sobra). Si falta algo, no se
 * propone y se dice qué falta.
 *
 * `filas`: las personas del cuadro ya juzgadas; `casillas` y `mensajes`: los del cuadro; `huecos`: todos, en orden.
 * → { listo, piezas, lineas: [{ para: "desatendida" | "rinde" | "prueba", piezas, parte, persona, mensaje, texto }],
 *     falta: [..], texto }. Pura.
 */
function repartoDeTanda({ filas, casillas, mensajes, huecos, cuadra, piezas = PIEZAS_TANDA }) {
  const desatendidas = filas.filter((p) => p.atencion.estado === "desatendida")
    .sort((a, b) => (b.peso.parte ?? 0) - (a.peso.parte ?? 0));
  const rinden = filas.filter((p) => p.juicio?.estado === "rinde").sort((a, b) => a.juicio.costo - b.juicio.costo);
  const falta = [
    cuadra === false && "que las cuentas del cuadro cuadren",
    !desatendidas.length && "una persona desatendida confirmada (con datos de sobra y descartado que ya se probó)",
    !rinden.length && `una persona cuyos anuncios rindan (con ${MIN_RESULTADOS_CASILLA} resultados y ${MIN_DIAS_CASILLA} días)`,
  ].filter(Boolean);
  if (falta.length) {
    return { listo: false, piezas, lineas: [], falta, texto: `Todavía no se puede proponer cómo repartir la próxima tanda. Falta: ${falta.join("; ")}.` };
  }
  const n = repartirPiezas(piezas);
  const nombreMensaje = (clave) => mensajes.find((m) => m.clave === clave)?.nombre ?? "";
  const d = desatendidas[0];
  // La que rinde: otra persona si la hay; si la única que rinde es la misma a la que le falta dinero, lo suyo se junta.
  const r = rinden.find((p) => p.id !== d.id) ?? rinden[0];
  const huecoDe = (id) => huecos.find((h) => h.p.id === id)?.m.clave ?? "";
  // El mensaje que mejor le va a la que rinde: su casilla que rinde más barato; si ninguna se puede juzgar, la de más gasto.
  const suyas = mensajes.map((m) => casillas[claveCasilla(r.id, m.clave)]).filter((c) => c?.anuncios > 0);
  const mejor = suyas.filter((c) => c.juicio?.estado === "rinde").sort((a, b) => a.costo - b.costo)[0] ?? [...suyas].sort((a, b) => b.gasto - a.gasto)[0] ?? null;
  // La prueba: un mensaje que nadie ha usado todavía; si todos se usan, uno que a la que rinde no se le ha probado.
  const sinUsar = mensajes.find((m) => m.anuncios === 0)?.clave ?? huecoDe(r.id);
  const pz = (k) => plural(k, "pieza", "piezas");
  const empieza = huecoDe(d.id);
  const lineas = d.id === r.id ? [
    { para: "desatendida", piezas: n.desatendida + n.rinde, parte: REPARTO_TANDA.desatendida + REPARTO_TANDA.rinde, persona: d.id, mensaje: mejor?.mensaje ?? "",
      texto: `${pz(n.desatendida + n.rinde)} para «${d.nombre}»: es la que rinde y la que recibe menos de lo que pesa${mejor ? `. Más de «${nombreMensaje(mejor.mensaje)}», que es lo que le funciona` : ""}.` },
  ] : [
    { para: "desatendida", piezas: n.desatendida, parte: REPARTO_TANDA.desatendida, persona: d.id, mensaje: empieza,
      texto: `${pz(n.desatendida)} para «${d.nombre}», la desatendida${empieza ? `: empieza por «${nombreMensaje(empieza)}»` : ""}.` },
    { para: "rinde", piezas: n.rinde, parte: REPARTO_TANDA.rinde, persona: r.id, mensaje: mejor?.mensaje ?? "",
      texto: `${pz(n.rinde)} para «${r.nombre}», la que rinde${mejor ? `: más de «${nombreMensaje(mejor.mensaje)}», que es lo que le funciona` : ""}.` },
  ];
  lineas.push({
    para: "prueba", piezas: n.prueba, parte: REPARTO_TANDA.prueba, persona: "", mensaje: sinUsar,
    texto: `${pz(n.prueba)} de prueba${sinUsar ? `: «${nombreMensaje(sinUsar)}», que todavía no se ha probado` : ": un mensaje o un gancho que todavía no se haya probado"}.`,
  });
  return { listo: true, piezas, lineas, falta: [], texto: `De cada ${piezas} piezas nuevas: ${lineas.map((l) => l.texto).join(" ")}` };
}

// ------------------------------------------------------------
// Qué cruces ya tienen anuncio (para el plan de campañas)
// ------------------------------------------------------------

/**
 * Los NOMBRES de las personas a las que el plan de campañas tiene que hablarles primero: las desatendidas (con datos de
 * sobra) y, si los anuncios ya se leyeron y están asignados, las que no tienen ninguno. Mientras queden anuncios sin
 * asignar no se sabe: un hueco puede no serlo. Pura.
 */
export function personasDesatendidas(cuadro) {
  if (!cuadro || cuadro.falta || cuadro.sinLectura) return [];
  const seSabe = !cuadro.provisional && (cuadro.anuncios ?? []).length > 0;
  return (cuadro.personas ?? []).filter((p) => p.atencion?.estado === "desatendida" || (seSabe && p.anuncios === 0)).map((p) => p.nombre);
}

/**
 * Los cruces persona × mensaje que YA tienen algún anuncio corriendo, para que el plan de campañas no proponga como
 * nuevo lo que ya corre. Sale de `cuadro.anuncios` (todos los que corren), no de las casillas: vale igual con el
 * cuadro de seis columnas que con el de todas. Los «para todos» y los sin asignar no son de ningún cruce.
 *
 * `mensaje` es la clave «producto:ángulo», la misma del plan de campañas (`claveAngulo` de lib/planCiclo.js).
 * `cuenta`: su gasto de 30 días llega al mínimo del cuadro (con menos, «todavía no se sabe»: hay anuncio, pero casi no
 * se le ha hablado). → [{ persona, mensaje, productoId, angulo, anuncios, gasto, cuenta }], el de más gasto primero. Pura.
 */
export function crucesCubiertos(cuadro) {
  const minimo = num(cuadro?.gastoMinimo);
  const grupos = new Map();
  for (const a of Array.isArray(cuadro?.anuncios) ? cuadro.anuncios : []) {
    if (!a?.persona || !a.mensaje || a.persona === PARA_TODOS) continue;
    const k = claveCasilla(a.persona, a.mensaje);
    const g = grupos.get(k) ?? { persona: a.persona, mensaje: a.mensaje, anuncios: 0, centavos: 0 };
    g.anuncios++;
    g.centavos += Math.round(num(a.gasto) * 100);
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .map(({ centavos, ...g }) => {
      const corte = g.mensaje.indexOf(":");
      const gasto = centavos / 100;
      return { ...g, productoId: corte > 0 ? g.mensaje.slice(0, corte) : "", angulo: corte > 0 ? g.mensaje.slice(corte + 1) : g.mensaje, gasto, cuenta: gasto >= minimo };
    })
    .sort((a, b) => b.gasto - a.gasto || a.persona.localeCompare(b.persona) || a.mensaje.localeCompare(b.mensaje));
}

/**
 * El aviso del PLAN DE CAMPAÑAS con lo que ya corre: cuáles de sus mensajes (`angulos`: los del plan, con productoId e
 * id) ya tienen anuncios con gasto que cuenta (`cruces`: lo de `crucesCubiertos`). null si ninguno o si no hay plan.
 * No cambia qué propone el plan: avisa, para no gastar lo nuevo repitiendo lo que ya se está probando. Pura.
 */
export function avisoDeLoQueYaCorre(angulos = [], cruces = []) {
  const delPlan = (Array.isArray(angulos) ? angulos : []).filter((a) => a?.productoId && a?.id);
  if (!delPlan.length) return null;
  const corriendo = new Set((Array.isArray(cruces) ? cruces : []).filter((c) => c?.cuenta).map((c) => c.mensaje));
  const nombre = (a) => `«${a.nombre || a.id}»`;
  const lista = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} y ${l.at(-1)}` : l[0]);
  const ya = delPlan.filter((a) => corriendo.has(`${a.productoId}:${a.id}`));
  if (!ya.length) return null;
  const libres = delPlan.filter((a) => !corriendo.has(`${a.productoId}:${a.id}`));
  const cabeza = ya.length === delPlan.length
    ? `Los ${delPlan.length === 1 ? "mensaje" : `${delPlan.length} mensajes`} de este plan ya tienen anuncios corriendo`
    : `${ya.length} de los ${delPlan.length} mensajes de este plan ya ${ya.length === 1 ? "tiene" : "tienen"} anuncios corriendo`;
  const cola = libres.length
    ? ` Para los anuncios nuevos, prefiere los que todavía no corren: ${lista(libres.slice(0, 3).map(nombre))}.`
    : " Lo nuevo sería repetir: mira en «¿A quién no le estás hablando?» (Anuncios → Crear) qué persona falta por atender antes de hacer más de lo mismo.";
  return {
    codigo: "ya-corren", grave: false, corren: ya.map((a) => `${a.productoId}:${a.id}`),
    texto: `${cabeza}: ${lista(ya.slice(0, 3).map(nombre))}${ya.length > 3 ? " y más" : ""}.${cola}`,
  };
}

// ------------------------------------------------------------
// El cuadro
// ------------------------------------------------------------

const diasEntre = (iso, hoy) => {
  const a = Date.parse(String(iso ?? ""));
  const b = Date.parse(`${hoy}T12:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.floor((b - a) / 86_400_000) : null;
};

/** «diciembre de 2026» de «2026-12». Pura. */
export function nombreDelMes(mes) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(mes ?? ""));
  return m && MESES[Number(m[2]) - 1] ? `${MESES[Number(m[2]) - 1]} de ${m[1]}` : "";
}

/**
 * Las cuentas del cuadro: lo que suman las casillas (todas, se vean o no), lo «para todos» y lo sin asignar, frente al
 * gasto que se LEYÓ (`leidos.gasto30` de `en_pauta`, contado antes de recortar las listas). Si no es igual, se dice
 * (`cuadra: false`) y las partes del gasto no se enseñan. Con una foto de antes (sin `leidos`) sólo se puede saber que
 * cuadra si ninguna lista está en su tope; si no, `cuadra: null` (no se pudo comprobar). Pura.
 */
function cuentasDelCuadro({ g, corren, enCasillas, genericos, sinAsignar, aLaVista, noCaben, moneda }) {
  const casillas = sumar(enCasillas, (a) => a.gasto);
  const paraTodos = sumar(genericos, (a) => a.gasto);
  const sueltos = sumar(sinAsignar, (a) => a.gasto);
  const suma = sumar([casillas, paraTodos, sueltos]);
  const m = (x) => formatoMoneda(x, moneda);
  const base = { casillas, aLaVista, fueraDeVista: r2(casillas - aLaVista), genericos: paraTodos, sinAsignar: sueltos, suma };
  if (!g.leidoAt) return { ...base, total: suma, leido: null, diferencia: 0, cuadra: null, texto: "" };
  const desglose = `${m(casillas)} en las casillas, ${m(paraTodos)} para todos y ${m(sueltos)} sin asignar`;
  if (g.leidos) {
    const diferencia = r2(g.leidos.gasto30 - suma);
    const cuadra = Math.abs(diferencia) < 0.015;
    return {
      ...base, total: cuadra ? suma : g.leidos.gasto30, leido: g.leidos.gasto30, diferencia: cuadra ? 0 : diferencia, cuadra,
      texto: cuadra
        ? `Gasto leído en 30 días: ${m(suma)} = ${desglose}.`
        : `Las cuentas no cuadran: los anuncios leídos gastaron ${m(g.leidos.gasto30)} y el cuadro suma ${m(suma)} (${desglose}). ${diferencia > 0 ? `Faltan ${m(diferencia)} de anuncios que no caben en la lista` : `Sobran ${m(-diferencia)}`}. Por eso no se dice qué parte del gasto recibe cada persona.`,
    };
  }
  // Una foto de antes: no guardó el total. Si alguna lista está en su tope, puede faltar gasto y no se puede saber.
  const alTope = noCaben > 0 || Object.values(g.publicaciones).some((e) => e.activo && e.anuncios.length >= MAX_ANUNCIOS_POR_PUBLICACION);
  return {
    ...base, total: suma, leido: null, diferencia: 0, cuadra: alTope ? null : true,
    texto: alTope
      ? `El cuadro suma ${m(suma)} (${desglose}), pero no se pudo comprobar contra el gasto leído: hay anuncios que no caben en la lista. Se comprobará la próxima vez que se lean.`
      : corren.length ? `Gasto leído en 30 días: ${m(suma)} = ${desglose}.` : "",
  };
}

/**
 * El cuadro persona × mensaje de un cliente.
 *
 * @param estudio        el estudio de mercado APROBADO (nunca el borrador)
 * @param catalogo       el catálogo (los mensajes son los de sus productos activos); sin él, los de todo el estudio
 * @param enPauta        `anuncios_clientes.en_pauta` (texto o JSON)
 * @param asignados      `anuncios_clientes.cuadro` (texto o JSON), o sólo su mapa de asignados
 * @param voz            las filas de `voz_cliente` del cliente
 * @param lenguaje       el texto de la nota «Lenguaje del cliente» ("" si no hay o es interna)
 * @param mes            AAAA-MM: el mes en curso (el cuadro es mensual: gasto de los últimos 30 días)
 * @param hoy            AAAA-MM-DD, para decir si la lectura es vieja y cuántos días lleva cada anuncio
 * @param angulosDePlan  clave de publicación → { clave } del ángulo de su hueco en el plan de campañas (Map u objeto)
 * @param todos          enseñar TODOS los mensajes y no sólo los `MAX_MENSAJES_CUADRO` primeros
 * @param piezas         de cuántas piezas es la próxima tanda (`PIEZAS_TANDA` si no se dice)
 *
 * → { mes, nombreMes, leidoAt, moneda, gastoMinimo, maxMensajes, falta ("" | "estudio" | "mensajes"), sinLectura, provisional,
 *     personas: [{ id, nombre, quien, anuncios, gasto, voz: { estado, respuestas, frases, texto, paso },
 *       peso: { parte, voces, soloFans, texto }, dinero: { parte }, brecha: { sentido, puntos, texto } | null,
 *       juicio (cómo rinden sus anuncios, o null), atencion: { estado, texto, descartes: [{ id, aplica, texto }] } }],
 *     mensajes: [{ clave, nombre, producto, productoId, publico, anuncios, gasto }], mensajesTotal, opcionesMensaje,
 *     casillas: { "<persona>|<mensaje>": { persona, mensaje, anuncios, gasto, estado, gris, motivo, resultados?, dias?,
 *       costo?, juicio?: { estado, texto } } },
 *     anuncios: [{ id, nombre, campana, titulo, gasto, persona, mensaje, origen }], sinAsignar: [los que no tienen las dos],
 *     genericos: { anuncios, gasto, parte, porMensaje, lista } (los «para todos»),
 *     voces: { total, afines, minimo, definidas, conPeso, texto }, cuentas: { total, casillas, genericos, sinAsignar,
 *       suma, leido, diferencia, cuadra, texto }, reparto: { listo, piezas, lineas, falta, texto },
 *     huecos: [{ persona, mensaje, tipo, titulo, ideas, lote }], huecosTotal, aviso }
 *
 * Estado de una casilla: «activa» (se le habla), «poco» (hay anuncios con menos gasto que `gastoMinimo`: gris),
 * «sin-dato» (los anuncios no se han leído: gris) o «hueco». Una casilla activa lleva además su `juicio` (si rinde):
 * sólo se afirma con `MIN_RESULTADOS_CASILLA` resultados y `MIN_DIAS_CASILLA` días. Pura.
 */
export function armarCuadro({
  estudio = null, catalogo = null, enPauta = null, asignados = null, voz = [], lenguaje = "", mes = "", hoy = "", angulosDePlan = null, todos = false,
  piezas = PIEZAS_TANDA,
} = {}) {
  const personas = personasDelEstudio(estudio);
  const todosLosMensajes = mensajesDelEstudio(estudio, catalogo);
  const g = limpiarEnPauta(enPauta);
  const base = {
    mes: String(mes ?? ""), nombreMes: nombreDelMes(mes), leidoAt: g.leidoAt, moneda: g.moneda,
    gastoMinimo: g.referencia > 0 ? r2(g.referencia) : GASTO_MINIMO_CASILLA,
    // Cuántos mensajes se enseñan de entrada: con más en el estudio, la pantalla ofrece «ver todos».
    maxMensajes: MAX_MENSAJES_CUADRO,
    // El valor que marca un anuncio «para todos» en la lista de personas (la pantalla no importa esta librería).
    paraTodos: PARA_TODOS,
  };
  const sinGenericos = { anuncios: 0, gasto: 0, parte: null, porMensaje: {}, lista: [] };
  const sinCuentas = { total: 0, casillas: 0, aLaVista: 0, fueraDeVista: 0, genericos: 0, sinAsignar: 0, suma: 0, leido: null, diferencia: 0, cuadra: null, texto: "" };
  const vacio = (falta, aviso) => ({
    ...base, falta, sinLectura: !g.leidoAt, provisional: false, personas: [], mensajes: [], mensajesTotal: 0, casillas: {}, anuncios: [], sinAsignar: [], huecos: [], huecosTotal: 0, aviso,
    genericos: sinGenericos, voces: null, cuentas: sinCuentas, reparto: { listo: false, piezas, lineas: [], falta: [], texto: "" },
  });
  if (!personas.length) {
    return vacio("estudio", "Falta el estudio de mercado aprobado con sus personas: de ahí sale a quién le hablan los anuncios.");
  }
  if (!todosLosMensajes.length) {
    return { ...vacio("mensajes", "El estudio aprobado todavía no tiene mensajes de venta para los productos activos: sin ellos no hay columnas."), personas: personas.map((p) => ({ id: p.id, nombre: p.nombre, quien: p.quien })) };
  }

  const guardado = limpiarCuadro(esObjeto(asignados) && !asignados.asignados ? { asignados } : asignados);
  const lugar = (a) => lugarDeAnuncio(a, { personas, mensajes: todosLosMensajes, asignados: guardado.asignados, angulosDePlan });
  const corren = anunciosQueCorren(g).map((a) => ({ ...a, ...lugar(a) }));
  // Tres grupos que no se mezclan: los que tienen su persona y su mensaje, los «para todos» y los que no se sabe.
  const genericos = corren.filter((a) => a.persona === PARA_TODOS);
  const enCasillas = corren.filter((a) => a.persona !== PARA_TODOS && a.persona && a.mensaje);
  const sueltos = corren.filter((a) => a.persona !== PARA_TODOS && (!a.persona || !a.mensaje));

  // Cuánto se usa cada mensaje: las columnas, las más usadas primero y después en el orden del estudio.
  const usoMensaje = new Map();
  for (const a of corren) if (a.mensaje) usoMensaje.set(a.mensaje, (usoMensaje.get(a.mensaje) ?? 0) + 1);
  const ordenados = todosLosMensajes.map((m, i) => ({ m, i })).sort((x, y) => (usoMensaje.get(y.m.clave) ?? 0) - (usoMensaje.get(x.m.clave) ?? 0) || x.i - y.i).map((x) => x.m);
  const visibles = todos ? ordenados : ordenados.slice(0, MAX_MENSAJES_CUADRO);

  const sinLectura = !g.leidoAt;
  const paraJuzgar = { referencia: g.referencia, hoy, moneda: g.moneda };
  const casillas = {};
  for (const p of personas) {
    for (const m of visibles) {
      const suyos = corren.filter((a) => a.persona === p.id && a.mensaje === m.clave);
      const gasto = sumar(suyos, (a) => a.gasto);
      const estado = sinLectura ? "sin-dato" : !suyos.length ? "hueco" : gasto < base.gastoMinimo ? "poco" : "activa";
      // Si rinde, sólo de las casillas a las que de verdad se les habla.
      const juicio = estado === "activa" ? juicioDeAnuncios(suyos, paraJuzgar) : null;
      casillas[claveCasilla(p.id, m.clave)] = {
        persona: p.id, mensaje: m.clave, anuncios: suyos.length, gasto, estado, gris: estado === "poco" || estado === "sin-dato",
        ...(estado === "poco" ? { motivo: "Todavía no se sabe: ha gastado muy poco en 30 días para contar." } : {}),
        ...(estado === "sin-dato" ? { motivo: "Todavía no se sabe: los anuncios de este cliente no se han leído." } : {}),
        ...(juicio ? { resultados: juicio.resultados, dias: juicio.dias, costo: juicio.costo, juicio: { estado: juicio.estado, texto: juicio.texto } } : {}),
      };
    }
  }

  // Las cuentas: lo que suma el cuadro frente a lo que se leyó.
  const noCaben = Math.max(0, g.sinPublicacion.nuevo + g.sinPublicacion.otra + g.sinPublicacion.sinDato - g.sinPublicacion.lista.length);
  const aLaVista = sumar(Object.values(casillas), (c) => c.gasto);
  const cuentas = cuentasDelCuadro({ g, corren, enCasillas, genericos, sinAsignar: sueltos, aLaVista, noCaben, moneda: g.moneda });
  // Las partes del gasto sólo se dicen si las cuentas no descuadran y hay gasto que repartir.
  const hayPartes = !sinLectura && cuentas.cuadra !== false && cuentas.total > 0;
  const parteDe = (gasto) => (hayPartes ? Math.round((100 * gasto) / cuentas.total) : null);
  const gastoSinPersona = sumar(sueltos.filter((a) => !a.persona), (a) => a.gasto);

  // Las frases reales, cuánto se sabe de cómo habla cada persona y cuánto pesa en lo que dicen los clientes.
  const reales = frasesReales({ voz, lenguaje });
  const pesos = pesoDePersonas(personas, reales);
  // Lo que ya se probó y se apagó (lo que `en_pauta` todavía recuerda), con su persona.
  const apagados = anunciosApagados(g).map((a) => ({ ...a, ...lugar(a) }));
  const dinero = (x) => formatoMoneda(x, g.moneda);
  // Cuántas RESPUESTAS de la encuesta se parecen a cada persona (no cuántas frases: una persona responde siete preguntas).
  const porRespuesta = new Map();
  for (const f of reales.frases) {
    if (f.fuente !== "encuesta") continue;
    const junto = porRespuesta.get(f.respuestaId) ?? new Set();
    for (const x of f.raices) junto.add(x);
    porRespuesta.set(f.respuestaId, junto);
  }
  const filasPersonas = personas.map((p) => {
    const rp = raices(textoDePersona(p));
    const suyos = corren.filter((a) => a.persona === p.id);
    const gasto = sumar(suyos, (a) => a.gasto);
    const afines = reales.frases.map((f, i) => ({ f, i, n: enComun(f.raices, rp) })).sort((a, b) => b.n - a.n || a.i - b.i);
    const respuestas = [...porRespuesta.values()].filter((r) => enComun(r, rp) >= MIN_PALABRAS_AFINES).length;
    const estado = !reales.frases.length ? "sin" : respuestas < MIN_RESPUESTAS_PERSONA ? "poca" : "ok";
    const texto = estado === "sin" ? "Sin frases reales todavía."
      : estado === "poca" ? `Todavía no se sabe cómo habla: ${respuestas === 0 ? "ninguna respuesta" : respuestas === 1 ? "sólo 1 respuesta" : `sólo ${respuestas} respuestas`} de la encuesta se le ${respuestas === 1 ? "parece" : "parecen"} (hacen falta ${MIN_RESPUESTAS_PERSONA}). Las frases de abajo son de sus clientes en general.`
        : `${respuestas} respuestas de la encuesta se le parecen.`;

    // Cuánto pesa y cuánto recibe; la diferencia sólo se afirma si no puede deberse a lo que está sin asignar.
    const suPeso = pesos.porPersona[p.id];
    const peso = {
      parte: suPeso.parte, voces: suPeso.voces, soloFans: suPeso.soloFans,
      texto: suPeso.parte == null ? "Todavía no se sabe cuánto pesa en lo que dicen los clientes." : `Pesa ${suPeso.parte} % en lo que dicen los clientes (estimación por palabras).`,
    };
    const parte = parteDe(gasto);
    let brecha = null;
    if (peso.parte != null && parte != null) {
      const techo = parteDe(sumar([gasto, gastoSinPersona]));
      const frase = `Pesa ${peso.parte} % en lo que dicen los clientes y recibe ${parte} % del gasto`;
      if (peso.parte - techo >= PUNTOS_DE_BRECHA) brecha = { sentido: "falta", puntos: peso.parte - parte, texto: `${frase}: recibe menos de lo que pesa.` };
      else if (parte - peso.parte >= PUNTOS_DE_BRECHA) brecha = { sentido: "sobra", puntos: parte - peso.parte, texto: `${frase}: recibe más de lo que pesa.` };
      else if (peso.parte - parte >= PUNTOS_DE_BRECHA) brecha = { sentido: "", puntos: peso.parte - parte, texto: `${frase}, pero hay anuncios sin asignar que podrían ser suyos: asígnalos para saber si de verdad recibe menos.` };
    }

    // Cómo rinden sus anuncios (si se les habla lo bastante para contar).
    const juicio = !sinLectura && suyos.length && gasto >= base.gastoMinimo ? juicioDeAnuncios(suyos, paraJuzgar) : null;

    // ¿Desatendida? Sólo es candidata si recibe menos de lo que pesa (15 puntos o más), o si no le habla ningún anuncio
    // y pesa al menos eso (o todavía no se sabe cuánto pesa). Y antes de decirlo se descartan tres cosas: que ya se
    // probó y perdió, que sólo opinan los que ya compraron y que faltan datos.
    const pesaPoco = suyos.length === 0 && peso.parte != null && peso.parte < PUNTOS_DE_BRECHA;
    const candidata = !sinLectura && ((suyos.length === 0 && !pesaPoco) || brecha?.sentido === "falta");
    let atencion = {
      estado: "", descartes: [],
      texto: !sinLectura && pesaPoco ? `No le habla ningún anuncio, pero pesa poco en lo que dicen los clientes (${peso.parte} %): la diferencia no llega a ${PUNTOS_DE_BRECHA} puntos.` : "",
    };
    if (candidata) {
      const suyosApagados = apagados.filter((a) => a.persona === p.id && a.gasto > 0);
      const gastoApagados = sumar(suyosApagados, (a) => a.gasto);
      const resultadosApagados = suyosApagados.reduce((s, a) => s + num(a.resultados), 0);
      const seProbo = suyosApagados.length > 0 && gastoApagados >= base.gastoMinimo;
      const saleCaro = juicio?.estado === "caro";
      const sinPersona = sueltos.filter((a) => !a.persona).length;
      const pocos = !pesos.conPeso || sinPersona > 0;
      const descartes = [
        {
          id: "probado", aplica: seProbo || saleCaro,
          texto: seProbo
            ? `Ya se probó: ${suyosApagados.length === 1 ? "1 anuncio suyo se apagó" : `${suyosApagados.length} anuncios suyos se apagaron`} después de gastar ${dinero(gastoApagados)}${resultadosApagados > 0 ? `, a ${dinero(r2(gastoApagados / resultadosApagados))} por resultado` : " sin resultados"}${g.referencia > 0 ? ` (tu número mágico es ${dinero(g.referencia)})` : ""}.`
            : saleCaro ? `Ya se le habla y sale caro: ${juicio.costo != null ? `${dinero(juicio.costo)} por resultado, más que tu número mágico (${dinero(g.referencia)})` : "más que tu número mágico"}.`
              : "No consta que ya se haya probado: no hay anuncios suyos apagados (sólo se recuerdan los que salieron de una publicación del calendario).",
        },
        {
          id: "fans", aplica: peso.soloFans,
          texto: peso.soloFans
            ? "Sólo opinan los que ya compraron: lo que se sabe de ella sale de la encuesta y de elogios. Dice cómo es quien ya compra, no cuánta gente así falta por llegar."
            : peso.voces > 0 ? "No opinan sólo los que ya compraron: también hay dudas o comentarios de quien todavía no compra."
              : "Ningún comentario ni respuesta se le parece todavía.",
        },
        {
          id: "pocos", aplica: pocos,
          texto: !pesos.conPeso ? `Hay pocos datos: ${pesos.texto.replace(/^Todavía no se sabe cuánto pesa cada persona: /, "").replace(/^./, (c) => c.toLowerCase())}`
            : sinPersona > 0 ? `Hay pocos datos: no se sabe a quién le ${sinPersona === 1 ? "habla 1 anuncio" : `hablan ${sinPersona} anuncios`}; alguno puede ser suyo.`
              : `Hay datos de sobra: ${pesos.afines} comentarios y respuestas se parecen a alguna persona y todos los anuncios tienen a quién le hablan.`,
        },
      ];
      const queLePasa = suyos.length === 0 ? "no le habla ningún anuncio" : `pesa ${peso.parte} % en lo que dicen los clientes y recibe ${parte} % del gasto`;
      const aplican = descartes.filter((d) => d.aplica);
      atencion = aplican.length
        ? { estado: "por-confirmar", descartes, texto: `Antes de darla por desatendida (${queLePasa}): ${aplican.map((d) => d.texto).join(" ")}` }
        : { estado: "desatendida", descartes, texto: `Desatendida: ${queLePasa}. No consta que ya se haya probado, no opinan sólo los que ya compraron y hay datos de sobra.` };
    }

    return {
      id: p.id, nombre: p.nombre, quien: p.quien, anuncios: suyos.length, gasto,
      voz: {
        estado, respuestas, texto,
        frases: afines.slice(0, MAX_FRASES_PERSONA).map(({ f }) => ({ texto: f.texto, fuente: f.fuente, de: NOMBRE_FUENTE[f.fuente] })),
        ...(estado === "ok" ? {} : { paso: "Envía la encuesta «Tu opinión» a 5 o 10 clientes que ya compraron (Marca → WhatsApp)." }),
      },
      peso, dinero: { parte }, brecha, juicio: juicio ? { estado: juicio.estado, resultados: juicio.resultados, dias: juicio.dias, costo: juicio.costo, texto: juicio.texto } : null,
      atencion,
    };
  });

  // Los huecos: primero las personas sin NINGÚN anuncio; después, los mensajes que no se le han probado a cada una.
  // Dentro de cada grupo, una persona y luego la otra (si no, la primera se llevaría toda la lista).
  const vacias = (p) => visibles.filter((m) => casillas[claveCasilla(p.id, m.clave)].estado === "hueco").map((m) => ({ p, m }));
  const intercalar = (listas) => {
    const salida = [];
    for (let i = 0; listas.some((l) => i < l.length); i++) for (const l of listas) if (i < l.length) salida.push(l[i]);
    return salida;
  };
  const sinNada = filasPersonas.filter((p) => p.anuncios === 0).map((p) => p.id);
  const todosLosHuecos = sinLectura ? [] : [
    ...intercalar(personas.filter((p) => sinNada.includes(p.id)).map(vacias)).map((x) => ({ ...x, tipo: "persona" })),
    ...intercalar(personas.filter((p) => !sinNada.includes(p.id)).map(vacias)).map((x) => ({ ...x, tipo: "mensaje" })),
  ];
  const yaDichas = new Set();
  const huecos = todosLosHuecos.slice(0, MAX_HUECOS).map(({ p, m, tipo }) => {
    const ideas = ideasDeHueco(p, m, reales.frases);
    // Que a esa persona no le habla nadie se dice una vez; sus demás huecos son otros mensajes con que empezar.
    const primero = tipo === "persona" && !yaDichas.has(p.id);
    yaDichas.add(p.id);
    return {
      persona: p.id, mensaje: m.clave, tipo,
      titulo: primero ? `A «${p.nombre}» no le habla ningún anuncio. Empieza por «${m.nombre}».`
        : tipo === "persona" ? `Otro mensaje para empezar con «${p.nombre}»: «${m.nombre}».`
          : `A «${p.nombre}» no se le ha probado «${m.nombre}».`,
      ideas,
      // La búsqueda que abre el lote del Estudio con esta persona y este mensaje (lib/lotePauta.js).
      lote: busquedaDelCuadro({ niveles: [nivelDeHueco(m, tipo === "persona")], angulo: m.clave, perfil: p.nombre, pide: pideDeHueco(p, m, ideas) }),
    };
  });

  const edad = (a) => diasDesde(a.creado, hoy);
  const publicos = corren.map((a) => ({
    id: a.id, nombre: a.nombre, campana: a.campana, titulo: a.titulo, gasto: a.gasto, persona: a.persona, mensaje: a.mensaje, origen: a.origen,
    // Sus resultados de 30 días y los días que lleva (null si la foto de `en_pauta` no los guardó).
    resultados: a.resultados, dias: edad(a),
  }));
  const idsSueltos = new Set(sueltos.map((a) => a.id));
  const idsGenericos = new Set(genericos.map((a) => a.id));
  const sinAsignar = publicos.filter((a) => idsSueltos.has(a.id));
  const mensajesDelCuadro = visibles.map((m) => {
    const suyos = corren.filter((a) => a.mensaje === m.clave);
    return { clave: m.clave, nombre: m.nombre, producto: m.producto, productoId: m.productoId, publico: m.publico, anuncios: suyos.length, gasto: sumar(suyos, (a) => a.gasto) };
  });
  const dias = g.leidoAt && hoy ? diasEntre(g.leidoAt, hoy) : null;
  const aviso = sinLectura
    ? "Todavía no se han leído los anuncios de este cliente, así que no se sabe a quién le habla. Se leen al abrir Resultados → Anuncios (hace falta su cuenta publicitaria)."
    : [
      !corren.length && "No corre ningún anuncio: todas las casillas son huecos.",
      sinAsignar.length && `${sinAsignar.length === 1 ? "Hay 1 anuncio" : `Hay ${sinAsignar.length} anuncios`} sin asignar: mientras no se asignen, algún hueco puede no serlo.`,
      noCaben > 0 && `${noCaben === 1 ? "Hay 1 anuncio más que no cabe" : `Hay ${noCaben} anuncios más que no caben`} en la lista y no se cuentan.`,
      cuentas.cuadra === false && cuentas.texto,
      dias != null && dias > DIAS_LECTURA_VIEJA && `Los anuncios se leyeron hace ${dias} días: puede haber cambiado. Abre Resultados → Anuncios para leerlos otra vez.`,
    ].filter(Boolean).join(" ");

  return {
    ...base, falta: "", sinLectura, provisional: sinAsignar.length > 0,
    personas: filasPersonas,
    mensajes: mensajesDelCuadro,
    mensajesTotal: todosLosMensajes.length,
    // Todos los mensajes, para los desplegables de asignar (también los que no se ven como columna).
    opcionesMensaje: ordenados.map((m) => ({ clave: m.clave, nombre: m.nombre, producto: m.producto })),
    casillas, anuncios: publicos, sinAsignar,
    // Los «para todos»: no le hablan a nadie en particular. Su gasto va aparte, también por mensaje (si lo tienen).
    genericos: {
      anuncios: genericos.length, gasto: cuentas.genericos, parte: parteDe(cuentas.genericos),
      porMensaje: Object.fromEntries(visibles.flatMap((m) => {
        const suyos = genericos.filter((a) => a.mensaje === m.clave);
        return suyos.length ? [[m.clave, { anuncios: suyos.length, gasto: sumar(suyos, (a) => a.gasto) }]] : [];
      })),
      lista: publicos.filter((a) => idsGenericos.has(a.id)),
    },
    voces: { total: pesos.total, afines: pesos.afines, minimo: pesos.minimo, definidas: pesos.definidas, conPeso: pesos.conPeso, texto: pesos.texto },
    cuentas,
    reparto: sinLectura
      ? { listo: false, piezas, lineas: [], falta: ["leer los anuncios"], texto: "" }
      : repartoDeTanda({ filas: filasPersonas, casillas, mensajes: mensajesDelCuadro, huecos: todosLosHuecos, cuadra: cuentas.cuadra, piezas }),
    huecos, huecosTotal: todosLosHuecos.length, aviso,
  };
}

// ------------------------------------------------------------
// «Proponer con IA»: a quién le habla cada anuncio sin asignar (la IA propone; una persona acepta)
// ------------------------------------------------------------

/**
 * Lo que se le pide a la IA: de cada anuncio sin asignar (su nombre, su campaña y el título de su pieza si la tiene),
 * a qué persona y con qué mensaje habla, de las listas. Los anuncios van numerados y las personas y los mensajes con
 * un código corto (P1, M3): así la respuesta no depende de que copie bien un nombre. Un anuncio que le habla a
 * cualquiera se dice con «TODOS» en el sitio de la persona (`PARA_TODOS`). Pura.
 */
export function pedidoDeCuadro({ marca = "", personas = [], mensajes = [], anuncios = [] } = {}) {
  const nombrePersona = (id) => { if (id === PARA_TODOS) return "TODOS"; const i = personas.findIndex((p) => p.id === id); return i >= 0 ? `P${i + 1}` : ""; };
  const nombreMensaje = (clave) => { const i = mensajes.findIndex((m) => m.clave === clave); return i >= 0 ? `M${i + 1}` : ""; };
  return [
    `Eres estratega de anuncios de ${marca || "la marca"}. Abajo están las PERSONAS a las que la marca le habla, los MENSAJES de venta que usa y unos ANUNCIOS que ya corren. Di a qué persona le habla cada anuncio y con qué mensaje, sólo por lo que dicen su nombre, su campaña y su pieza.`,
    "",
    "Reglas:",
    "- Una persona y un mensaje por anuncio, de las listas (su código: P1, M2…). No inventes otros.",
    "- Si el anuncio le habla a cualquiera y no a una persona en particular (una oferta general, la marca sin más), pon \"TODOS\" en persona. No es lo mismo que no saberlo.",
    "- Si el anuncio no deja saberlo, deja ese campo vacío (\"\"): vale más vacío que adivinado. Un nombre como «Anuncio 3» o «Copia de…» no dice nada.",
    "- Lo que ya se sabe de un anuncio (viene escrito) no lo cambies.",
    "- \"porque\": en una frase corta, qué palabra o dato del anuncio te lo dice.",
    "",
    "PERSONAS:",
    ...personas.map((p, i) => `P${i + 1}. ${p.nombre}: ${[p.quien, p.dolor && `le pasa: ${p.dolor}`, p.aspiracion && `quiere: ${p.aspiracion}`].filter(Boolean).join("; ") || "sin más datos"}`),
    "",
    "MENSAJES:",
    ...mensajes.map((m, i) => `M${i + 1}. ${m.nombre}${m.producto ? ` (${m.producto})` : ""}: ${[m.problemaExterno, m.solucion, m.diferencial].filter(Boolean).map((x) => corto(x, 160)).join("; ") || "sin más datos"}`),
    "",
    "ANUNCIOS:",
    ...anuncios.map((a, i) => [
      `${i + 1}. «${a.nombre || "sin nombre"}»`,
      a.campana && `campaña «${a.campana}»`,
      a.titulo && `pieza «${a.titulo}»`,
      nombrePersona(a.persona) && `persona ya sabida: ${nombrePersona(a.persona)}`,
      nombreMensaje(a.mensaje) && `mensaje ya sabido: ${nombreMensaje(a.mensaje)}`,
    ].filter(Boolean).join(" · ")),
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    "{\"anuncios\":[{\"n\":1,\"persona\":\"P1\",\"mensaje\":\"M2\",\"porque\":\"…\"}]}",
  ].join("\n");
}

/**
 * La respuesta de la IA, comprobada: sólo anuncios de la lista, sólo personas y mensajes de las listas, y sin cambiar
 * lo que ya se sabía de cada uno. Un anuncio del que no propone nada nuevo no sale. → { "<id>": { persona, mensaje,
 * porque } } (lo PROPUESTO; nada se guarda con esto; `persona` puede ser `PARA_TODOS`). Null si no se puede leer. Pura.
 */
export function leerPropuestaDeCuadro(texto, { personas = [], mensajes = [], anuncios = [] } = {}) {
  const d = jsonDe(texto);
  if (!d || !Array.isArray(d.anuncios)) return null;
  const codigo = (x, letra, lista) => {
    const m = new RegExp(`^${letra}(\\d{1,3})$`, "i").exec(String(x ?? "").trim());
    return m ? lista[Number(m[1]) - 1] ?? null : null;
  };
  const salida = {};
  for (const x of d.anuncios.slice(0, MAX_ANUNCIOS_PROPUESTA * 2)) {
    const a = anuncios[Math.floor(Number(x?.n)) - 1];
    if (!a || salida[a.id]) continue;
    const persona = a.persona || (/^todos$/i.test(String(x.persona ?? "").trim()) ? PARA_TODOS : codigo(x.persona, "P", personas)?.id) || "";
    const mensaje = a.mensaje || codigo(x.mensaje, "M", mensajes)?.clave || "";
    // Nada nuevo (no propuso lo que faltaba): no es una propuesta.
    if ((persona === (a.persona || "")) && (mensaje === (a.mensaje || ""))) continue;
    salida[a.id] = { persona, mensaje, porque: corto(x.porque, 200) };
  }
  return salida;
}
