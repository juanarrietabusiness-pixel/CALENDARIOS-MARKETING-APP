// ============================================================
// «¿A QUIÉN NO LE ESTÁS HABLANDO?»: el cuadro PERSONA × MENSAJE de los anuncios de un cliente (puro)
//
// En las filas, las PERSONAS (los perfiles del estudio de mercado APROBADO, dos como mucho); en las columnas, los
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
// Lo que se parece una frase a una persona o a un mensaje se mide por PALABRAS en común (sin tildes, sin las vacías,
// por su raíz): es una ayuda para escoger la cita, no una clasificación. Por eso nunca se dice «lo dijo esta persona».
//
// Con palabras propias: nada de esto copia el texto de ningún curso.
// ============================================================

import { limpiarEstudio, angulosDeProducto, productosActivos, jsonDe } from "./estudioMercado.js";
import { limpiarEnPauta, resolverAngulo } from "./enPauta.js";
import { respuestaDeFila } from "./vozCliente.js";
import { TEMAS_LENGUAJE, plegar } from "./lenguajeCliente.js";
import { busquedaDelCuadro } from "./lotePauta.js";

/** Cuántos mensajes (columnas) se enseñan de entrada: los más usados y, después, los primeros del estudio. */
export const MAX_MENSAJES_CUADRO = 6;
/** Con menos respuestas de la encuesta que se le parezcan, no se afirma cómo habla una persona. */
export const MIN_RESPUESTAS_PERSONA = 3;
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
 * no se pasa aquí). → [{ id, nombre, quien, dolor, aspiracion, trabajo }], dos como mucho. Pura.
 */
export function personasDelEstudio(estudio) {
  const vistos = new Set();
  return (limpiarEstudio(estudio)?.general?.perfiles ?? []).flatMap((p) => {
    const id = clavePersona(p.nombre);
    if (!id || vistos.has(id)) return [];
    vistos.add(id);
    return [{ id, nombre: p.nombre, quien: p.quien ?? "", dolor: p.dolor ?? "", aspiracion: p.aspiracion ?? "", trabajo: p.trabajo ?? "" }];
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

const textoDePersona = (p) => [p.nombre, p.quien, p.dolor, p.aspiracion, p.trabajo].join(" ");
const textoDeMensaje = (m) => [m.nombre, m.problemaExterno, m.dolor, m.solucion, m.diferencial, m.objecion, m.falsaCreencia].join(" ");

// ------------------------------------------------------------
// Lo que se guarda: a quién le habla cada anuncio, dicho a mano
// ------------------------------------------------------------

/** `anuncios_clientes.cuadro`, limpio: { v: 1, asignados: { id → { persona, mensaje, por, at, ia? } }, actualizado }. Pura. */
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
 * ese anuncio). `por`: quien lo hizo; `at`: cuándo. → { cuadro, cambiados, rechazados }. Pura.
 */
export function asignarEnCuadro(guardado, cambios, { por = "", at = "", personas = [], mensajes = [] } = {}) {
  const cuadro = limpiarCuadro(guardado);
  const idsPersona = new Set(personas.map((p) => p.id));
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
 * «Para escribir» (son reglas, no frases de clientes). Una nota escrita a mano, sin títulos, también vale: cada «…». Pura.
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
    for (const m of linea.matchAll(/«([^«»]{8,600})»/g)) salida.push({ texto: m[1].trim(), tema });
    if (salida.length >= 80) break;
  }
  return salida;
}

/**
 * Todas las frases REALES que hay de los clientes de un cliente. `voz`: las filas (o respuestas) de la encuesta «Tu
 * opinión»; `lenguaje`: el texto de la nota «Lenguaje del cliente» (vacío si no hay o si es interna).
 * → { frases: [{ texto, fuente: "encuesta" | "lenguaje", clase: "problema" | "valor" | "duda" | "", productoId,
 *     respuestaId }], respuestas (cuántas respuestas de la encuesta traen algo), hayNota }. Pura.
 */
export function frasesReales({ voz = [], lenguaje = "" } = {}) {
  const vistas = new Set();
  const frases = [];
  const entra = (texto, resto) => {
    const cita = recortarCita(texto);
    const plano = plegar(cita);
    if (plano.split(" ").length < MIN_PALABRAS_FRASE || vistas.has(plano)) return;
    vistas.add(plano);
    frases.push({ texto: cita, productoId: "", respuestaId: "", ...resto, raices: raices(cita) });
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
  for (const f of deNota) entra(f.texto, { fuente: "lenguaje", clase: CLASE_DE_TEMA[f.tema] ?? "" });
  return { frases, respuestas, hayNota: deNota.length > 0 };
}

// ------------------------------------------------------------
// Los anuncios que corren y a quién le habla cada uno
// ------------------------------------------------------------

/**
 * Los anuncios que corren según `en_pauta`: los de cada publicación activa (con su pieza) y los que no tienen
 * publicación del calendario. → [{ id, nombre, campana, gasto (30 días), publicacion (clave o ""), post, titulo }],
 * sin repetir. Pura.
 */
export function anunciosQueCorren(enPauta) {
  const g = limpiarEnPauta(enPauta);
  const vistos = new Set();
  const lista = [];
  const entra = (a) => { if (a.id && !vistos.has(a.id)) { vistos.add(a.id); lista.push(a); } };
  for (const [clave, e] of Object.entries(g.publicaciones)) {
    if (!e.activo) continue;
    for (const a of e.anuncios) {
      entra({ id: String(a?.id ?? ""), nombre: corto(a?.nombre, 120), campana: corto(a?.campana, 120), gasto: r2(num(a?.d30?.gasto)), publicacion: clave, post: esObjeto(e.post) ? e.post : null, titulo: corto(e.post?.titulo, 80) });
    }
  }
  for (const a of g.sinPublicacion.lista) {
    entra({ id: String(a?.id ?? ""), nombre: corto(a?.nombre, 120), campana: corto(a?.campana, 120), gasto: r2(num(a?.gasto30)), publicacion: "", post: null, titulo: "" });
  }
  return lista;
}

/**
 * A quién le habla un anuncio: lo asignado a mano manda, mitad por mitad; lo que falte se deduce de su pieza (el
 * `perfil` y el `angulo` que guardó la foto; si no, el ángulo de su hueco en el plan de campañas). Una asignación a
 * una persona o un mensaje que ya no están en el estudio no cuenta. → { persona, mensaje, origen: { persona, mensaje } }
 * con origen "mano" | "pieza" | "plan" | "". Pura.
 */
export function lugarDeAnuncio(anuncio, { personas = [], mensajes = [], asignados = {}, angulosDePlan = null } = {}) {
  const mano = asignados[anuncio.id] ?? null;
  const post = anuncio.post;
  const hayPersona = (id) => Boolean(id) && personas.some((p) => p.id === id);
  const hayMensaje = (clave) => Boolean(clave) && mensajes.some((m) => m.clave === clave);
  let persona = "";
  let dePersona = "";
  if (hayPersona(mano?.persona)) { persona = mano.persona; dePersona = "mano"; }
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
 * El cuadro persona × mensaje de un cliente.
 *
 * @param estudio        el estudio de mercado APROBADO (nunca el borrador)
 * @param catalogo       el catálogo (los mensajes son los de sus productos activos); sin él, los de todo el estudio
 * @param enPauta        `anuncios_clientes.en_pauta` (texto o JSON)
 * @param asignados      `anuncios_clientes.cuadro` (texto o JSON), o sólo su mapa de asignados
 * @param voz            las filas de `voz_cliente` del cliente
 * @param lenguaje       el texto de la nota «Lenguaje del cliente» ("" si no hay o es interna)
 * @param mes            AAAA-MM: el mes en curso (el cuadro es mensual: gasto de los últimos 30 días)
 * @param hoy            AAAA-MM-DD, para decir si la lectura es vieja
 * @param angulosDePlan  clave de publicación → { clave } del ángulo de su hueco en el plan de campañas (Map u objeto)
 * @param todos          enseñar TODOS los mensajes y no sólo los `MAX_MENSAJES_CUADRO` primeros
 *
 * → { mes, nombreMes, leidoAt, moneda, gastoMinimo, maxMensajes, falta ("" | "estudio" | "mensajes"), sinLectura, provisional,
 *     personas: [{ id, nombre, quien, anuncios, gasto, voz: { estado, respuestas, frases, texto, paso } }],
 *     mensajes: [{ clave, nombre, producto, productoId, publico, anuncios, gasto }], mensajesTotal, opcionesMensaje,
 *     casillas: { "<persona>|<mensaje>": { persona, mensaje, anuncios, gasto, estado, gris, motivo } },
 *     anuncios: [{ id, nombre, campana, titulo, gasto, persona, mensaje, origen }], sinAsignar: [los que no tienen las dos],
 *     huecos: [{ persona, mensaje, tipo, titulo, ideas, lote }], huecosTotal, aviso }
 *
 * Estado de una casilla: «activa» (se le habla), «poco» (hay anuncios con menos gasto que `gastoMinimo`: gris),
 * «sin-dato» (los anuncios no se han leído: gris) o «hueco». Pura.
 */
export function armarCuadro({
  estudio = null, catalogo = null, enPauta = null, asignados = null, voz = [], lenguaje = "", mes = "", hoy = "", angulosDePlan = null, todos = false,
} = {}) {
  const personas = personasDelEstudio(estudio);
  const todosLosMensajes = mensajesDelEstudio(estudio, catalogo);
  const g = limpiarEnPauta(enPauta);
  const base = {
    mes: String(mes ?? ""), nombreMes: nombreDelMes(mes), leidoAt: g.leidoAt, moneda: g.moneda,
    gastoMinimo: g.referencia > 0 ? r2(g.referencia) : GASTO_MINIMO_CASILLA,
    // Cuántos mensajes se enseñan de entrada: con más en el estudio, la pantalla ofrece «ver todos».
    maxMensajes: MAX_MENSAJES_CUADRO,
  };
  const vacio = (falta, aviso) => ({
    ...base, falta, sinLectura: !g.leidoAt, provisional: false, personas: [], mensajes: [], mensajesTotal: 0, casillas: {}, anuncios: [], sinAsignar: [], huecos: [], huecosTotal: 0, aviso,
  });
  if (!personas.length) {
    return vacio("estudio", "Falta el estudio de mercado aprobado con sus personas: de ahí sale a quién le hablan los anuncios.");
  }
  if (!todosLosMensajes.length) {
    return { ...vacio("mensajes", "El estudio aprobado todavía no tiene mensajes de venta para los productos activos: sin ellos no hay columnas."), personas: personas.map((p) => ({ id: p.id, nombre: p.nombre, quien: p.quien })) };
  }

  const guardado = limpiarCuadro(esObjeto(asignados) && !asignados.asignados ? { asignados } : asignados);
  const corren = anunciosQueCorren(g).map((a) => ({ ...a, ...lugarDeAnuncio(a, { personas, mensajes: todosLosMensajes, asignados: guardado.asignados, angulosDePlan }) }));

  // Cuánto se usa cada mensaje: las columnas, las más usadas primero y después en el orden del estudio.
  const usoMensaje = new Map();
  for (const a of corren) if (a.mensaje) usoMensaje.set(a.mensaje, (usoMensaje.get(a.mensaje) ?? 0) + 1);
  const ordenados = todosLosMensajes.map((m, i) => ({ m, i })).sort((x, y) => (usoMensaje.get(y.m.clave) ?? 0) - (usoMensaje.get(x.m.clave) ?? 0) || x.i - y.i).map((x) => x.m);
  const visibles = todos ? ordenados : ordenados.slice(0, MAX_MENSAJES_CUADRO);

  const sinLectura = !g.leidoAt;
  const casillas = {};
  for (const p of personas) {
    for (const m of visibles) {
      const suyos = corren.filter((a) => a.persona === p.id && a.mensaje === m.clave);
      const gasto = r2(suyos.reduce((s, a) => s + a.gasto, 0));
      const estado = sinLectura ? "sin-dato" : !suyos.length ? "hueco" : gasto < base.gastoMinimo ? "poco" : "activa";
      casillas[claveCasilla(p.id, m.clave)] = {
        persona: p.id, mensaje: m.clave, anuncios: suyos.length, gasto, estado, gris: estado === "poco" || estado === "sin-dato",
        ...(estado === "poco" ? { motivo: "Todavía no se sabe: ha gastado muy poco en 30 días para contar." } : {}),
        ...(estado === "sin-dato" ? { motivo: "Todavía no se sabe: los anuncios de este cliente no se han leído." } : {}),
      };
    }
  }

  // Las frases reales y cuánto se sabe de cómo habla cada persona.
  const reales = frasesReales({ voz, lenguaje });
  const filasPersonas = personas.map((p) => {
    const rp = raices(textoDePersona(p));
    const suyos = corren.filter((a) => a.persona === p.id);
    const afines = reales.frases.map((f, i) => ({ f, i, n: enComun(f.raices, rp) })).sort((a, b) => b.n - a.n || a.i - b.i);
    // Cuántas RESPUESTAS de la encuesta se le parecen (no cuántas frases: una persona responde siete preguntas).
    const porRespuesta = new Map();
    for (const f of reales.frases) {
      if (f.fuente !== "encuesta") continue;
      const junto = porRespuesta.get(f.respuestaId) ?? new Set();
      for (const x of f.raices) junto.add(x);
      porRespuesta.set(f.respuestaId, junto);
    }
    const respuestas = [...porRespuesta.values()].filter((r) => enComun(r, rp) >= MIN_PALABRAS_AFINES).length;
    const estado = !reales.frases.length ? "sin" : respuestas < MIN_RESPUESTAS_PERSONA ? "poca" : "ok";
    const texto = estado === "sin" ? "Sin frases reales todavía."
      : estado === "poca" ? `Todavía no se sabe cómo habla: ${respuestas === 0 ? "ninguna respuesta" : respuestas === 1 ? "sólo 1 respuesta" : `sólo ${respuestas} respuestas`} de la encuesta se le ${respuestas === 1 ? "parece" : "parecen"} (hacen falta ${MIN_RESPUESTAS_PERSONA}). Las frases de abajo son de sus clientes en general.`
        : `${respuestas} respuestas de la encuesta se le parecen.`;
    return {
      id: p.id, nombre: p.nombre, quien: p.quien, anuncios: suyos.length, gasto: r2(suyos.reduce((s, a) => s + a.gasto, 0)),
      voz: {
        estado, respuestas, texto,
        frases: afines.slice(0, MAX_FRASES_PERSONA).map(({ f }) => ({ texto: f.texto, fuente: f.fuente, de: NOMBRE_FUENTE[f.fuente] })),
        ...(estado === "ok" ? {} : { paso: "Envía la encuesta «Tu opinión» a 5 o 10 clientes que ya compraron (Marca → WhatsApp)." }),
      },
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

  const publicos = corren.map((a) => ({ id: a.id, nombre: a.nombre, campana: a.campana, titulo: a.titulo, gasto: a.gasto, persona: a.persona, mensaje: a.mensaje, origen: a.origen }));
  const sinAsignar = publicos.filter((a) => !a.persona || !a.mensaje);
  const dias = g.leidoAt && hoy ? diasEntre(g.leidoAt, hoy) : null;
  const noCaben = Math.max(0, g.sinPublicacion.nuevo + g.sinPublicacion.otra + g.sinPublicacion.sinDato - g.sinPublicacion.lista.length);
  const aviso = sinLectura
    ? "Todavía no se han leído los anuncios de este cliente, así que no se sabe a quién le habla. Se leen al abrir Resultados → Anuncios (hace falta su cuenta publicitaria)."
    : [
      !corren.length && "No corre ningún anuncio: todas las casillas son huecos.",
      sinAsignar.length && `${sinAsignar.length === 1 ? "Hay 1 anuncio" : `Hay ${sinAsignar.length} anuncios`} sin asignar: mientras no se asignen, algún hueco puede no serlo.`,
      noCaben > 0 && `${noCaben === 1 ? "Hay 1 anuncio más que no cabe" : `Hay ${noCaben} anuncios más que no caben`} en la lista y no se cuentan.`,
      dias != null && dias > DIAS_LECTURA_VIEJA && `Los anuncios se leyeron hace ${dias} días: puede haber cambiado. Abre Resultados → Anuncios para leerlos otra vez.`,
    ].filter(Boolean).join(" ");

  return {
    ...base, falta: "", sinLectura, provisional: sinAsignar.length > 0,
    personas: filasPersonas,
    mensajes: visibles.map((m) => {
      const suyos = corren.filter((a) => a.mensaje === m.clave);
      return { clave: m.clave, nombre: m.nombre, producto: m.producto, productoId: m.productoId, publico: m.publico, anuncios: suyos.length, gasto: r2(suyos.reduce((s, a) => s + a.gasto, 0)) };
    }),
    mensajesTotal: todosLosMensajes.length,
    // Todos los mensajes, para los desplegables de asignar (también los que no se ven como columna).
    opcionesMensaje: ordenados.map((m) => ({ clave: m.clave, nombre: m.nombre, producto: m.producto })),
    casillas, anuncios: publicos, sinAsignar, huecos, huecosTotal: todosLosHuecos.length, aviso,
  };
}

// ------------------------------------------------------------
// «Proponer con IA»: a quién le habla cada anuncio sin asignar (la IA propone; una persona acepta)
// ------------------------------------------------------------

/**
 * Lo que se le pide a la IA: de cada anuncio sin asignar (su nombre, su campaña y el título de su pieza si la tiene),
 * a qué persona y con qué mensaje habla, de las listas. Los anuncios van numerados y las personas y los mensajes con
 * un código corto (P1, M3): así la respuesta no depende de que copie bien un nombre. Pura.
 */
export function pedidoDeCuadro({ marca = "", personas = [], mensajes = [], anuncios = [] } = {}) {
  const nombrePersona = (id) => { const i = personas.findIndex((p) => p.id === id); return i >= 0 ? `P${i + 1}` : ""; };
  const nombreMensaje = (clave) => { const i = mensajes.findIndex((m) => m.clave === clave); return i >= 0 ? `M${i + 1}` : ""; };
  return [
    `Eres estratega de anuncios de ${marca || "la marca"}. Abajo están las PERSONAS a las que la marca le habla, los MENSAJES de venta que usa y unos ANUNCIOS que ya corren. Di a qué persona le habla cada anuncio y con qué mensaje, sólo por lo que dicen su nombre, su campaña y su pieza.`,
    "",
    "Reglas:",
    "- Una persona y un mensaje por anuncio, de las listas (su código: P1, M2…). No inventes otros.",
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
 * porque } } (lo PROPUESTO; nada se guarda con esto). Null si no se puede leer. Pura.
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
    const persona = a.persona || codigo(x.persona, "P", personas)?.id || "";
    const mensaje = a.mensaje || codigo(x.mensaje, "M", mensajes)?.clave || "";
    // Nada nuevo (no propuso lo que faltaba): no es una propuesta.
    if ((persona === (a.persona || "")) && (mensaje === (a.mensaje || ""))) continue;
    salida[a.id] = { persona, mensaje, porque: corto(x.porque, 200) };
  }
  return salida;
}
