// ============================================================
// ¿Hasta cuándo sirve COMO ANUNCIO lo que dice una publicación? (el plan de campañas)
//
// Parte de las reglas de las historias (`vigenciaPorReglas`) y las APRIETA, porque un anuncio corre semanas y ahí se
// escapaban cosas que ya habían pasado (28-dic: el plan proponía «regalo de Día de las Madres», «por ser su mes», «¿ya
// cayó el décimo?» y la Súper Feria del 26):
//
//   · Se lee también lo que dirán sus TEXTOS DE ANUNCIO (`post.anuncio`): a veces la fiesta sólo está ahí.
//   · Un día escrito («sábado 26 de diciembre») manda sobre lo suelto («diciembre», «fin de año»): sirve hasta el
//     ÚLTIMO día que nombra, salvo que diga que vale todo el mes.
//   · Sin día escrito, manda la fiesta que nombra (la última, si son varias), no un mes suelto («no lo dejes para enero»).
//   · El mes o el día de mamá dicho sin nombrarlo («por ser su mes», «regálale a mamá») es el Día de la Madre.
//   · «El décimo» caduca unos días después de su pago (Panamá: 15 de abril, de agosto y de diciembre).
//
// Sólo aprieta (salvo «desde el 1 de diciembre», que es cuándo empieza, no cuándo acaba), y una oferta con su fecha de fin por delante se queda.
// Las historias automáticas no pasan por aquí: tienen sus reglas y su IA. Todo puro.
// ============================================================

import { EVENTOS, cuandoDelEvento, normalizar, sumarDias, vigenciaPorReglas } from "./vigenciaHistorias.js";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MES = `(${MESES.join("|")}|setiembre)`;
const dos = (n) => String(n).padStart(2, "0");
const ultimoDelMes = (anio, mes) => new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();

/** Los textos de anuncio de una publicación, juntos (el principal en sus versiones, los títulos y la descripción). */
function textosDeAnuncio(anuncio) {
  const a = anuncio && typeof anuncio === "object" ? anuncio : {};
  return Object.values(a).flat().filter((x) => typeof x === "string").join(" \n ");
}

/** Lo que VE la gente, normalizado y sin hashtags: ni la idea ni el título, que son notas internas. */
const loQueSeVe = (post, anuncio) => normalizar([post.textoPieza, post.descripcion || post.script, post.guion, anuncio]
  .filter((x) => typeof x === "string").join(" \n ").replace(/#[\p{L}\p{N}_]+/gu, " "));

/** El último día escrito («26 de diciembre», «26 diciembre», «7 y 8 de diciembre», «hasta el 31»), o "". */
function ultimoDiaEscrito(texto, fecha) {
  const anio = +fecha.slice(0, 4);
  const mesPub = +fecha.slice(5, 7) - 1;
  const dias = [];
  const re = new RegExp(`(\\b(?:desde|a partir)(?:\\s+(?:el|del|de))*\\s+)?\\b(\\d{1,2})\\s+(?:de\\s+)?${MES}\\b(?:\\s+(?:de\\s+|del\\s+)?(20\\d\\d))?`, "g");
  for (const m of texto.matchAll(re)) {
    if (m[1]) continue; // «desde el 1 de diciembre» dice cuándo empieza, no cuándo acaba
    const mes = m[3] === "setiembre" ? 8 : MESES.indexOf(m[3]);
    const a = m[4] ? +m[4] : mes - mesPub > 6 ? anio - 1 : mesPub - mes > 6 ? anio + 1 : anio;
    const d = Math.min(+m[2], ultimoDelMes(a, mes));
    if (d >= 1) dias.push(`${a}-${dos(mes + 1)}-${dos(d)}`);
  }
  if (!dias.length) return "";
  // «Hasta el 31» sin mes también es un día escrito: puede ser el que manda.
  for (const m of texto.matchAll(new RegExp(`\\bhasta (?:el )?(\\d{1,2})\\b(?!\\s*(?:%|(?:de )?${MES}|horas|h\\b|am\\b|pm\\b|a\\.|p\\.|unidades|personas|anos|meses|cuotas))`, "g"))) {
    const d = +m[1];
    if (d < +fecha.slice(8, 10) || d > ultimoDelMes(anio, mesPub)) continue;
    dias.push(`${fecha.slice(0, 8)}${dos(d)}`);
  }
  return dias.sort().at(-1);
}

/**
 * Dice que VALE todo el mes («vigente todo el mes», «todo diciembre», «hasta fin de mes»). «Wipes para todo el mes» habla
 * de cuánto dura el producto: no cuenta.
 */
const TODO_EL_MES = new RegExp(`\\b(?:vigentes?|valid[oa]s?|disponibles?|promo\\w*|ofertas?|precios?|aprovecha\\w*)(?: \\w+){0,3} todo el mes\\b|\\btodo ${MES}\\b|\\bdurante (?:todo )?(?:el mes|${MES})\\b|\\bhasta (?:el )?fin(?:al)?(?:es)? de(?:l)? (?:mes|ano|${MES})\\b`);

/** Mamá en su mes o su día, dicho sin nombrar la fecha. */
const MAMA = /\bmamas?\b|\bmadres?\b/;
const SU_MES = /\b(?:por ser|es|en|llego|celebra\w*) su (?:mes|dia)\b|\b(?:mes|dia) de mama\b|\bregal(?:a|ale|as|o|os|ar|arle|en|enle)\b(?: \w+){0,3} (?:a|para|de) (?:tu |su |la )?(?:mama|madre)\b/;
const DIA_DE_LA_MADRE = (anio) => `${anio}-12-08`;
const DIAS_ANTES_DE_MAMA = 45;

/** El décimo tercer mes: «el/tu décimo», no «el décimo piso». */
const DECIMO = /\b(?:el|tu|su|del|al) decimo\b(?! (?:piso|grado|aniversario|ano|lugar|dia|capitulo|episodio|cliente|puesto|mandamiento))|\bdecimo ?tercer mes\b/;
const PAGOS_DEL_DECIMO = ["04-15", "08-15", "12-15"];
const DIAS_DEL_DECIMO = 7;

/** El día en que deja de tener sentido una fiesta nombrada en un texto del día `fecha`; "" si ya había pasado o no nombra ninguna. */
function finDeLaFiesta(texto, fecha) {
  const topes = [];
  // «Año nuevo» no acaba el 31: el propósito de año nuevo se anuncia en enero.
  const sinAnioNuevo = texto.replace(ANIO_NUEVO, " ");
  for (const ev of EVENTOS) {
    if (!ev.cuando || !ev.patron.test(sinAnioNuevo)) continue;
    const f = cuandoDelEvento(ev, fecha);
    if (f >= fecha) topes.push([f, `Habla de ${ev.nombre}`]);
  }
  const madre = DIA_DE_LA_MADRE(fecha.slice(0, 4));
  if (MAMA.test(texto) && SU_MES.test(texto) && fecha <= madre && fecha >= sumarDias(madre, -DIAS_ANTES_DE_MAMA)) {
    topes.push([madre, "Habla del mes de mamá"]);
  }
  if (DECIMO.test(texto)) {
    const anio = +fecha.slice(0, 4);
    const pago = [anio, anio + 1].flatMap((a) => PAGOS_DEL_DECIMO.map((d) => `${a}-${d}`)).find((d) => sumarDias(d, DIAS_DEL_DECIMO) >= fecha);
    topes.push([sumarDias(pago, DIAS_DEL_DECIMO), "Habla del pago del décimo"]);
  }
  return topes.sort((a, b) => (a[0] < b[0] ? -1 : 1)).at(-1) ?? null;
}

const DESDE_EL_DIA = new RegExp(`\\b(?:desde|a partir del?)(?:\\s+el)?\\s+\\d{1,2}\\s+de\\s+${MES}\\b(?!\\s+(?:del?\\s+)?20\\d\\d)`, "gi");
const ANIO_NUEVO = /\ba[nñ]o nuevo\b/gi;
const enTexto = (f) => `${+f.slice(8, 10)} de ${MESES[+f.slice(5, 7) - 1]}`;

/**
 * Hasta cuándo sirve como anuncio lo que dice una publicación del día `fecha`. → { vigencia, hasta?, motivo }, con la
 * forma de `vigenciaPorReglas`. `oferta`: { offers, promoCode } del mes de su calendario. Pura.
 */
export function vigenciaComoAnuncio({ post = {}, fecha = "", oferta = {} } = {}) {
  const p = post && typeof post === "object" ? post : {};
  const anuncio = textosDeAnuncio(p.anuncio).replace(ANIO_NUEVO, "enero");
  // «Desde el 1 de diciembre» dice cuándo EMPIEZA: leído como fecha de fin, una oferta vigente caducaba ese mismo día.
  const sinInicios = (t) => (typeof t === "string" ? t.replace(DESDE_EL_DIA, "$1") : t);
  const base = vigenciaPorReglas({
    post: { ...p, textoPieza: sinInicios(p.textoPieza), guion: sinInicios(p.guion), descripcion: sinInicios([p.descripcion || p.script || "", anuncio].filter(Boolean).join(" \n ")) },
    publicada: fecha, oferta,
  });
  if (!FECHA.test(String(fecha)) || base.vigencia === "nunca") return base;
  const texto = loQueSeVe(p, anuncio);
  const escrito = TODO_EL_MES.test(texto) ? "" : ultimoDiaEscrito(texto, fecha);
  const [tope, motivo] = escrito ? [escrito, `El último día que nombra es el ${enTexto(escrito)}`] : TODO_EL_MES.test(texto) ? [""] : finDeLaFiesta(texto, fecha) ?? [""];
  if (!tope || (base.vigencia === "hasta" && base.hasta <= tope)) return base;
  return { vigencia: "hasta", hasta: tope, motivo: `${motivo}.` };
}

/**
 * La oferta del mes sin las frases que ya vencieron el día `hoy` («Kit Mamá (7 y 8 de diciembre)…» el 28): el plan la
 * cita y la manda a quien escribe los textos. Una frase sin fecha se queda. `mes`: "AAAA-MM" de la oferta. Pura.
 */
export function ofertasVigentes(ofertas, { mes = "", hoy = "" } = {}) {
  const t = String(ofertas ?? "").trim();
  if (!t || !FECHA.test(String(hoy)) || !/^\d{4}-\d{2}$/.test(String(mes))) return t;
  const primero = `${mes}-01`;
  if (hoy <= primero) return t;
  return t.split(/(?<=\.)\s+(?=[\p{Lu}¿¡])|\n+/u).filter((frase) => {
    const x = normalizar(frase);
    if (TODO_EL_MES.test(x)) return true;
    const hasta = ultimoDiaEscrito(x, primero) || finDeLaFiesta(x, primero)?.[0] || "";
    return !hasta || hasta >= hoy;
  }).join(" ").trim();
}
