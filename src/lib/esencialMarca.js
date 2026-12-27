// ============================================================
// LO ESENCIAL de una marca (puro)
//
// Una ficha corta, de un paso a la vez, con lo que hace falta para que lo que se crea sea fiel: contacto y redes, qué
// vende, qué busca, tú o usted, qué no se dice nunca, si se graba, la imagen y la competencia. Es por cliente y vale
// igual en la agencia que en un negocio. El formulario largo (formularioCliente.js) sigue siendo el de la agencia para
// un cliente nuevo; esto es lo mínimo que TODA empresa debe tener, y es lo único de aquí que entra en cada pieza:
// `pautaEsencial` es el texto que el servidor guarda como pauta del cerebro (worker/lib/esencial.js).
//
// Lo importa la pantalla (EsencialMarca.jsx), el Worker y el plan (qué objetivo, si hay video grabado).
// ============================================================

const corto = (v, n = 160) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const largo = (v, n = 1200) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, n);
const una = (v, validas) => (validas.includes(v) ? v : "");

export const OBJETIVOS = Object.freeze([
  ["ventas", "Vender más", "Casi todo lo que sale vende o prepara la venta."],
  ["seguidores", "Ganar seguidores", "Contenido para que te conozcan y te compartan; se vende poco y suave."],
  ["ambos", "Las dos cosas", "Se vende, y entre medias va contenido humano para que lleguen seguidores nuevos."],
]);
export const TRATOS = Object.freeze([
  ["tu", "De tú", "«Escríbenos», «mira lo que llegó»."],
  ["usted", "De usted", "«Escríbanos», «mire lo que llegó»."],
]);
export const GRABACION = Object.freeze([
  ["si", "Sí, me grabo", "Habrá reels donde sales tú o tu equipo: recibes el guion."],
  ["a-veces", "A veces", "Uno de vez en cuando; lo demás, sin salir nadie."],
  ["no", "No, prefiero no salir", "Todo con fotos, animación o video hecho con IA."],
]);
export const PAUTAS = Object.freeze([
  ["si", "Sí, o quiero empezar", "Lo que vende sale escrito como anuncio y marcado para pauta."],
  ["no", "No por ahora", "Todo se piensa para tus redes, sin anuncios."],
]);
export const RITMOS = Object.freeze([
  ["semana", "Una semana a la vez", "Se planea y se produce semana por semana: se ajusta sobre la marcha."],
  ["mes", "El mes completo", "Todo el mes de una vez; después sólo se revisa."],
]);
export const IMAGENES = Object.freeze([
  ["propia", "Uso la que ya tengo", "Tu logo y tus colores, tal cual."],
  ["nueva", "Quiero una imagen nueva", "Se te propone logo, colores y letras antes de crear."],
]);

/** Los pasos, en orden. Cada campo: [id, etiqueta, tipo, ayuda o ejemplo]. `tipo`: texto, telefono, parrafo u opciones. */
export const PASOS_ESENCIAL = Object.freeze([
  { id: "contacto", titulo: "Cómo te encuentran", texto: "Lo que se pone al final de cada publicación.", campos: [
    ["whatsapp", "WhatsApp de ventas", "telefono", "Con el código del país"],
    ["instagram", "Instagram", "texto", "@tunegocio"],
    ["facebook", "Facebook", "texto", "El nombre o el enlace de la página"],
    ["tiktok", "TikTok", "texto", "@tunegocio"],
    ["web", "Sitio web o catálogo", "texto", "tunegocio.com"],
    ["ubicacion", "Dónde estás o hasta dónde llegas", "texto", "Ciudad, local o «envíos a todo el país»"],
  ] },
  { id: "vende", titulo: "Qué vendes", texto: "En tus palabras, como se lo dirías a un cliente.", campos: [
    ["queVende", "¿Qué vendes y para quién?", "parrafo", "Pañales y cosas de bebé para mamás primerizas, con entrega el mismo día."],
    ["estrella", "Lo que más se vende", "texto", "El producto o servicio por el que más te escriben"],
  ] },
  { id: "objetivo", titulo: "Qué buscas", texto: "De esto sale cuánto se vende y cuánto se conecta en tu calendario.", campos: [
    ["objetivo", "Con tus redes quieres…", OBJETIVOS, ""],
    ["pauta", "¿Pagas anuncios en Facebook o Instagram?", PAUTAS, ""],
  ] },
  { id: "voz", titulo: "Cómo hablas", texto: "Siempre en español neutro, sin modismos de otro país.", campos: [
    ["trato", "¿Cómo tratas a tus clientes?", TRATOS, ""],
    ["noDecir", "Lo que nunca se dice ni se promete", "parrafo", "No decir «el más barato». No prometer entrega en una hora. No hablar de la competencia."],
  ] },
  { id: "grabar", titulo: "Tus videos", texto: "Para saber qué tipo de reels planear.", campos: [
    ["seGraba", "¿Te grabas tú o alguien de tu equipo?", GRABACION, ""],
    ["material", "¿Tienes fotos o videos reales de tu negocio?", "parrafo", "Tengo fotos de todos los productos y videos del local en mi Drive."],
  ] },
  { id: "imagen", titulo: "Tu imagen", texto: "El logo, los colores y las letras de todo lo que se crea.", campos: [
    ["imagen", "¿Con qué imagen trabajamos?", IMAGENES, ""],
  ] },
  { id: "planear", titulo: "Cómo planeamos", texto: "Se puede cambiar cuando quieras.", campos: [
    ["ritmo", "¿Cómo prefieres tu contenido?", RITMOS, ""],
  ] },
  { id: "competencia", titulo: "A quién miras", texto: "Cuentas de tu rubro: tu competencia o las que te inspiran. De ahí sale lo que mejor funciona para recrearlo.", campos: [
    ["cuentas", "Cuentas de Instagram o TikTok, una por línea", "parrafo", "@tiendadebebes\n@otracuenta"],
  ] },
]);

const CAMPOS = PASOS_ESENCIAL.flatMap((p) => p.campos);

/** Las cuentas escritas a mano, en limpio: sin @ ni enlace, sin repetir, veinte como mucho. */
export function cuentasDe(texto) {
  const vistas = new Set();
  for (const trozo of String(texto ?? "").split(/[\n,;]+/)) {
    const m = trozo.trim().replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\//i, "").replace(/^@/, "").split(/[/?\s]/)[0].toLowerCase();
    if (/^[a-z0-9._]{2,40}$/.test(m)) vistas.add(m);
    if (vistas.size >= 20) break;
  }
  return [...vistas];
}

/** Lo que llega de la pantalla o de Claude, en limpio. Sólo lo conocido; lo vacío no se guarda. */
export function limpiarEsencial(entrada = {}) {
  const e = entrada && typeof entrada === "object" ? entrada : {};
  const s = {};
  for (const [id, , tipo] of CAMPOS) {
    const v = Array.isArray(tipo) ? una(e[id], tipo.map(([k]) => k)) : tipo === "parrafo" ? largo(e[id]) : corto(e[id]);
    if (v) s[id] = v;
  }
  return s;
}

/** ¿Está contestado ese paso? Basta un campo: nadie tiene todas las redes. */
export const pasoHecho = (paso, e = {}) => paso.campos.some(([id]) => Boolean(e?.[id]));

/** { hechos, total, falta: el primer paso sin contestar o null, completo }. */
export function progresoEsencial(e = {}) {
  const falta = PASOS_ESENCIAL.find((p) => !pasoHecho(p, e)) ?? null;
  const hechos = PASOS_ESENCIAL.filter((p) => pasoHecho(p, e)).length;
  return { hechos, total: PASOS_ESENCIAL.length, falta: falta?.id ?? null, completo: !falta };
}

const nombreDe = (lista, id) => lista.find(([k]) => k === id)?.[1] ?? "";

/**
 * El texto de la PAUTA: lo que se cumple siempre al escribir o crear para esta marca. Vacío si no hay nada que decir.
 * Sin adornos y en imperativo: lo lee un modelo, no una persona.
 */
export function pautaEsencial(e = {}, { nombre = "la marca" } = {}) {
  const l = [];
  if (e.queVende) l.push(`Qué vende ${nombre}: ${e.queVende}`);
  if (e.estrella) l.push(`Lo que más se vende: ${e.estrella}.`);
  if (e.objetivo === "ventas") l.push("OBJETIVO: vender. Cada pieza vende o prepara la venta, con una llamada a la acción clara.");
  if (e.objetivo === "seguidores") l.push("OBJETIVO: ganar seguidores. Contenido que se guarda y se comparte; la venta va poco y suave, nunca en todas las piezas.");
  if (e.objetivo === "ambos") l.push("OBJETIVO: vender y ganar seguidores. Las piezas de contenido humano no venden; las demás sí.");
  if (e.pauta === "si") l.push("ANUNCIOS: paga (o va a pagar) anuncios en Meta. Lo que vende nace escrito como anuncio y marcado «Va a pauta»; para una campaña de un producto, sus tres piezas (gente nueva, quien compara, quien decide).");
  if (e.pauta === "no") l.push("ANUNCIOS: no paga anuncios por ahora. No marques nada «Va a pauta» ni propongas campañas sin que lo pida.");
  if (e.trato === "usted") l.push("TRATO: de USTED siempre («escríbanos», «mire»). Nunca de tú.");
  if (e.trato === "tu") l.push("TRATO: de TÚ siempre («escríbenos», «mira»). Nunca de usted.");
  if (e.noDecir) l.push(`NUNCA se dice ni se promete: ${e.noDecir}`);
  if (e.seGraba === "no") l.push("VIDEO: nadie de la marca sale a cámara. No propongas reels grabados por la persona: fotos, animación o video con IA.");
  if (e.seGraba === "a-veces") l.push("VIDEO: la persona se graba sólo de vez en cuando: como mucho un reel grabado por semana, con su guion.");
  if (e.seGraba === "si") l.push("VIDEO: la persona se graba: los reels a cámara llevan su guion listo para leer.");
  if (e.material) l.push(`Material real que tiene: ${e.material}`);
  if (e.ritmo === "semana") l.push("PLANEAR: una semana a la vez. No prepares el mes entero sin que lo pida.");
  if (e.ritmo === "mes") l.push("PLANEAR: el mes completo de una vez.");
  if (e.imagen === "nueva") l.push("IMAGEN: quiere una imagen nueva. Antes de producir piezas, propónle logo, colores y letras y espera su sí.");
  const contacto = [
    e.whatsapp && `WhatsApp ${e.whatsapp}`, e.instagram && `Instagram ${e.instagram}`, e.facebook && `Facebook ${e.facebook}`,
    e.tiktok && `TikTok ${e.tiktok}`, e.web && `web ${e.web}`, e.ubicacion && `ubicación: ${e.ubicacion}`,
  ].filter(Boolean);
  if (contacto.length) l.push(`CONTACTO (el único que se escribe; no inventes otro): ${contacto.join(" · ")}.`);
  const cuentas = cuentasDe(e.cuentas);
  if (cuentas.length) l.push(`Cuentas de su rubro que mira (para inspirarse, nunca para nombrarlas): ${cuentas.map((c) => `@${c}`).join(", ")}.`);
  return l.join("\n");
}

/** Una línea para la pantalla: «Vender más · de tú · no se graba». */
export function resumenEsencial(e = {}) {
  return [nombreDe(OBJETIVOS, e.objetivo), nombreDe(TRATOS, e.trato), nombreDe(GRABACION, e.seGraba)].filter(Boolean).join(" · ");
}

/** El título de la nota del cerebro donde vive la pauta: fijo, es por donde se la reconoce. */
export const TITULO_PAUTA_ESENCIAL = "Lo esencial de la marca";
