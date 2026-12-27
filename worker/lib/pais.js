// ============================================================
// Lo que cambia con el PAÍS de una empresa (0097) y cómo se le dice a la IA
//
// Una empresa de Colombia recibía los feriados de Panamá, el ITBMS, «hora de Panamá» y prompts «de la agencia Juancito
// Ads». Aquí están los datos de cada país y UNA puerta para los textos: `adaptarPeticion`, por donde pasa toda llamada de
// texto (`abrirFlujo`), y `adaptarTexto` para lo que lee su Claude. Los prompts se siguen escribiendo para la agencia.
//
// La AGENCIA no tiene plan de la plataforma: `localDe` le da null y nada cambia.
//
// Las tasas y las fechas están escritas de memoria, sin contrastar con cada gobierno: la tasa se cambia en los números
// del negocio, y las de fecha variable cada año (Hot Sale, CyberDay) dicen «por confirmar».
// ============================================================

import { PAISES, PAIS_POR_DEFECTO, paisValido, zonasDe } from "../../src/lib/paises.js";
import { catalogoConFechas } from "../../src/lib/fechasEspeciales.js";

// Cada fecha: cuándo|nombre|f (feriado) o c (vende)[|d delicada][|a por confirmar]. «cuándo»: MM-DD; «nM.D.N[±k]», el
// N-ésimo día D (0 = domingo; N = -1, el último) del mes M, corrido k días; «pK», K días desde Pascua; «lMM-DD», el lunes
// de ese día o el siguiente (los festivos trasladados de Colombia).
const DATOS = Object.freeze({
  AR: {
    moneda: ["ARS", "$"], impuesto: ["IVA", 21], trato: "vos", telefono: ["549", 10], pagos: "Mercado Pago, transferencia, tarjeta",
    fechas: [
      "p-48|Lunes de Carnaval|f",
      "03-24|Día de la Memoria|f|d",
      "04-02|Veteranos y Caídos en Malvinas|f|d",
      "n5.1.2|Hot Sale|c|a",
      "05-25|Revolución de Mayo|f",
      "06-20|Día de la Bandera|f",
      "n6.0.3|Día del Padre|c",
      "07-09|Día de la Independencia|f",
      "07-20|Día del Amigo|c",
      "n8.0.3|Día de las Infancias|c",
      "n8.1.3|Paso a la Inmortalidad del Gral. San Martín|f",
      "n10.0.3|Día de la Madre|c",
      "10-12|Día del Respeto a la Diversidad Cultural|f",
      "n11.1.1|CyberMonday de Argentina|c|a",
      "11-20|Día de la Soberanía Nacional|f",
      "12-08|Inmaculada Concepción|f",
    ],
  },
  BO: {
    moneda: ["BOB", "Bs"], impuesto: ["IVA", 13], trato: "tu", telefono: ["591", 8], pagos: "QR, transferencia, efectivo",
    fechas: [
      "01-22|Día del Estado Plurinacional|f",
      "03-19|Día del Padre|c",
      "04-12|Día del Niño|c",
      "05-27|Día de la Madre|c",
      "p60|Corpus Christi|f",
      "06-21|Año Nuevo Andino|f",
      "08-06|Día de la Independencia|f",
      "09-21|Día del Amor y la Primavera|c",
      "11-02|Día de los Difuntos|f|d",
    ],
  },
  BR: {
    moneda: ["BRL", "R$"], impuesto: ["impuesto", 0], trato: "tu", telefono: ["55", 11], pagos: "Pix, tarjeta",
    fechas: [
      "04-21|Tiradentes|f",
      "n5.0.2|Día de la Madre|c",
      "p60|Corpus Christi|f",
      "06-12|Día de los Enamorados|c",
      "n8.0.2|Día del Padre|c",
      "09-07|Día de la Independencia|f",
      "10-12|Día de los Niños|c",
      "11-02|Día de los Difuntos|f|d",
      "11-15|Proclamación de la República|f",
      "11-20|Día de la Conciencia Negra|f",
    ],
  },
  CL: {
    moneda: ["CLP", "$"], impuesto: ["IVA", 19], trato: "tu", telefono: ["56", 9], pagos: "Webpay, transferencia, tarjeta",
    fechas: [
      "n5.0.2|Día de la Madre|c",
      "05-21|Día de las Glorias Navales|f",
      "n6.1.1|CyberDay|c|a",
      "n6.0.3|Día del Padre|c",
      "06-29|San Pedro y San Pablo|f",
      "07-16|Virgen del Carmen|f",
      "n8.0.2|Día del Niño|c",
      "08-15|Asunción de la Virgen|f",
      "09-18|Fiestas Patrias|f",
      "09-19|Día de las Glorias del Ejército|f",
      "11-01|Todos los Santos|f",
      "12-08|Inmaculada Concepción|f",
    ],
  },
  CO: {
    moneda: ["COP", "$"], impuesto: ["IVA", 19], trato: "tu", telefono: ["57", 10], pagos: "Nequi, Daviplata, PSE, efectivo",
    fechas: [
      "l01-06|Día de los Reyes Magos|f",
      "l03-19|Día de San José|f",
      "n4.6.-1|Día del Niño|c",
      "n5.0.2|Día de la Madre|c",
      "n6.0.3|Día del Padre|c",
      "l06-29|San Pedro y San Pablo|f",
      "07-20|Día de la Independencia|f",
      "08-07|Batalla de Boyacá|f",
      "l08-15|Asunción de la Virgen|f",
      "n9.6.3|Amor y Amistad|c",
      "l10-12|Día de la Raza|f",
      "l11-01|Todos los Santos|f",
      "l11-11|Independencia de Cartagena|f",
      "12-07|Día de las Velitas|c",
      "12-08|Inmaculada Concepción|f",
    ],
  },
  CR: {
    moneda: ["CRC", "₡"], impuesto: ["IVA", 13], trato: "tu", telefono: ["506", 8], pagos: "SINPE Móvil, tarjeta, transferencia",
    fechas: [
      "04-11|Día de Juan Santamaría|f",
      "n6.0.3|Día del Padre|c",
      "07-25|Anexión del Partido de Nicoya|f",
      "08-02|Día de la Virgen de los Ángeles|f",
      "08-15|Día de la Madre|c",
      "09-09|Día del Niño|c",
      "09-15|Día de la Independencia|f",
      "12-01|Abolición del Ejército|f",
    ],
  },
  CU: {
    moneda: ["CUP", "$"], impuesto: ["impuesto", 0], trato: "tu", telefono: ["53", 8], pagos: "efectivo, transferencia",
    fechas: [
      "n5.0.2|Día de la Madre|c",
      "n6.0.3|Día del Padre|c",
      "n7.0.3|Día de los Niños|c",
      "07-26|Día de la Rebeldía Nacional|f",
      "10-10|Inicio de las Guerras de Independencia|f",
    ],
  },
  DO: {
    moneda: ["DOP", "RD$"], impuesto: ["ITBIS", 18], trato: "tu", telefono: ["1", 10], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "01-06|Día de Reyes|c",
      "01-21|Día de la Altagracia|f",
      "01-26|Natalicio de Juan Pablo Duarte|f",
      "02-27|Día de la Independencia|f",
      "n5.0.-1|Día de las Madres|c",
      "p60|Corpus Christi|f",
      "n7.0.-1|Día de los Padres|c",
      "08-16|Día de la Restauración|f",
      "09-24|Día de las Mercedes|f",
      "09-29|Día de los Niños|c",
      "11-06|Día de la Constitución|f",
    ],
  },
  EC: {
    moneda: ["USD", "$"], impuesto: ["IVA", 15], trato: "tu", telefono: ["593", 9], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "n5.0.2|Día de la Madre|c",
      "05-24|Batalla de Pichincha|f",
      "06-01|Día del Niño|c",
      "n6.0.3|Día del Padre|c",
      "08-10|Primer Grito de Independencia|f",
      "10-09|Independencia de Guayaquil|f",
      "11-02|Día de los Difuntos|f|d",
      "11-03|Independencia de Cuenca|f",
      "12-06|Fiestas de Quito|c",
    ],
  },
  ES: {
    moneda: ["EUR", "€"], impuesto: ["IVA", 21], trato: "vosotros", telefono: ["34", 9], pagos: "Bizum, tarjeta, transferencia",
    fechas: [
      "01-06|Día de Reyes|c",
      "01-07|Rebajas de invierno|c",
      "03-19|Día del Padre|c",
      "n5.0.1|Día de la Madre|c",
      "07-01|Rebajas de verano|c",
      "08-15|Asunción de la Virgen|f",
      "10-12|Fiesta Nacional de España|f",
      "11-01|Todos los Santos|f",
      "12-06|Día de la Constitución|f",
      "12-08|Inmaculada Concepción|f",
    ],
  },
  GT: {
    moneda: ["GTQ", "Q"], impuesto: ["IVA", 12], trato: "tu", telefono: ["502", 8], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "05-10|Día de la Madre|c",
      "06-17|Día del Padre|c",
      "06-30|Día del Ejército|f",
      "09-15|Día de la Independencia|f",
      "10-01|Día del Niño|c",
      "10-20|Día de la Revolución|f",
      "11-01|Día de Todos los Santos|f",
    ],
  },
  HN: {
    moneda: ["HNL", "L"], impuesto: ["ISV", 15], trato: "tu", telefono: ["504", 8], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "03-19|Día del Padre|c",
      "04-14|Día de las Américas|f",
      "n5.0.2|Día de la Madre|c",
      "09-10|Día del Niño|c",
      "09-15|Día de la Independencia|f",
      "10-03|Natalicio de Francisco Morazán|f",
    ],
  },
  MX: {
    moneda: ["MXN", "$"], impuesto: ["IVA", 16], trato: "tu", telefono: ["52", 10], pagos: "SPEI, OXXO, tarjeta, efectivo",
    fechas: [
      "n2.1.1|Día de la Constitución|f",
      "n3.1.3|Natalicio de Benito Juárez|f",
      "01-06|Día de Reyes|c",
      "02-02|Día de la Candelaria|c",
      "04-30|Día del Niño|c",
      "05-10|Día de la Madre|c",
      "05-15|Día del Maestro|c",
      "n6.0.3|Día del Padre|c",
      "n5.1.-1|Hot Sale|c|a",
      "09-15|Grito de Independencia|c",
      "09-16|Día de la Independencia|f",
      "11-02|Día de Muertos|c",
      "n11.1.3-3|Inicio del Buen Fin|c",
      "n11.1.3|Día de la Revolución|f",
      "12-12|Día de la Virgen de Guadalupe|f",
    ],
  },
  NI: {
    moneda: ["NIO", "C$"], impuesto: ["IVA", 15], trato: "tu", telefono: ["505", 8], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "05-30|Día de la Madre|c",
      "06-01|Día del Niño|c",
      "06-23|Día del Padre|c",
      "07-19|Día de la Revolución|f",
      "09-14|Batalla de San Jacinto|f",
      "09-15|Día de la Independencia|f",
      "12-08|Inmaculada Concepción|f",
    ],
  },
  PE: {
    moneda: ["PEN", "S/"], impuesto: ["IGV", 18], trato: "tu", telefono: ["51", 9], pagos: "Yape, Plin, tarjeta, transferencia",
    fechas: [
      "n5.0.2|Día de la Madre|c",
      "06-07|Día de la Bandera|f",
      "n6.0.3|Día del Padre|c",
      "06-29|San Pedro y San Pablo|f",
      "07-28|Fiestas Patrias|f",
      "07-29|Fiestas Patrias (segundo día)|f",
      "n8.0.3|Día del Niño|c",
      "08-30|Santa Rosa de Lima|f",
      "10-08|Combate de Angamos|f",
      "10-31|Día de la Canción Criolla|c",
      "11-01|Todos los Santos|f",
      "12-08|Inmaculada Concepción|f",
      "12-09|Batalla de Ayacucho|f",
    ],
  },
  PR: {
    moneda: ["USD", "$"], impuesto: ["IVU", 11.5], trato: "tu", telefono: ["1", 10], pagos: "ATH Móvil, tarjeta, efectivo",
    fechas: [
      "01-06|Día de Reyes|c",
      "03-22|Abolición de la Esclavitud|f",
      "07-25|Día de la Constitución|f",
      "11-19|Descubrimiento de Puerto Rico|f",
      "n1.1.3|Día de Martin Luther King Jr.|f",
      "n2.1.3|Día de los Presidentes|f",
      "n5.0.2|Día de la Madre|c",
      "n5.1.-1|Memorial Day|f|d",
      "06-19|Juneteenth|f",
      "n6.0.3|Día del Padre|c",
      "07-04|Día de la Independencia|f",
      "n9.1.1|Labor Day|f",
      "n10.1.2|Día de la Raza|f",
      "11-11|Día de los Veteranos|f",
      "n11.4.4|Acción de Gracias|c",
    ],
  },
  PY: {
    moneda: ["PYG", "₲"], impuesto: ["IVA", 10], trato: "tu", telefono: ["595", 9], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "03-01|Día de los Héroes|f",
      "05-14|Independencia Nacional|f",
      "05-15|Día de la Madre|c",
      "06-12|Paz del Chaco|f",
      "n6.0.3|Día del Padre|c",
      "08-15|Fundación de Asunción|f",
      "08-16|Día del Niño|c",
      "09-29|Batalla de Boquerón|f",
      "12-08|Virgen de Caacupé|f",
    ],
  },
  SV: {
    moneda: ["USD", "$"], impuesto: ["IVA", 13], trato: "tu", telefono: ["503", 8], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "05-10|Día de la Madre|c",
      "06-17|Día del Padre|c",
      "08-06|Fiestas del Divino Salvador del Mundo|f",
      "09-15|Día de la Independencia|f",
      "10-01|Día del Niño|c",
      "11-02|Día de los Difuntos|f|d",
    ],
  },
  US: {
    moneda: ["USD", "$"], impuesto: ["impuesto de venta", 0], trato: "tu", telefono: ["1", 10], pagos: "Zelle, tarjeta, Cash App",
    fechas: [
      "n1.1.3|Día de Martin Luther King Jr.|f",
      "n2.1.3|Día de los Presidentes|f",
      "05-05|Cinco de Mayo|c",
      "n5.0.2|Día de la Madre|c",
      "n5.1.-1|Memorial Day|f|d",
      "06-19|Juneteenth|f",
      "n6.0.3|Día del Padre|c",
      "07-04|Día de la Independencia|f",
      "n9.1.1|Labor Day|f",
      "n10.1.2|Día de la Raza|f",
      "11-11|Día de los Veteranos|f",
      "n11.4.4|Acción de Gracias|c",
    ],
  },
  UY: {
    moneda: ["UYU", "$"], impuesto: ["IVA", 22], trato: "vos", telefono: ["598", 8], pagos: "transferencia, tarjeta, efectivo",
    fechas: [
      "04-19|Desembarco de los 33 Orientales|f",
      "n5.0.2|Día de la Madre|c",
      "05-18|Batalla de las Piedras|f",
      "06-19|Natalicio de Artigas|f",
      "n7.0.2|Día del Padre|c",
      "07-18|Jura de la Constitución|f",
      "n8.0.2|Día del Niño|c",
      "08-24|Noche de la Nostalgia|c",
      "08-25|Declaratoria de la Independencia|f",
      "11-02|Día de los Difuntos|f|d",
    ],
  },
  VE: {
    moneda: ["USD", "$"], impuesto: ["IVA", 16], trato: "tu", telefono: ["58", 10], pagos: "Pago Móvil, Zelle, efectivo",
    fechas: [
      "04-19|Declaración de la Independencia|f",
      "n5.0.2|Día de la Madre|c",
      "n6.0.3|Día del Padre|c",
      "06-24|Batalla de Carabobo|f",
      "07-05|Día de la Independencia|f",
      "n7.0.3|Día del Niño|c",
      "07-24|Natalicio de Simón Bolívar|f",
      "10-12|Día de la Resistencia Indígena|f",
    ],
  },
});

const locales = new Map();
/** Lo local de un país, armado una vez. Panamá va sin `fechas`: son las del catálogo de siempre. */
export function localDelPais(pais) {
  const id = paisValido(pais) ? pais : PAIS_POR_DEFECTO;
  if (!locales.has(id)) {
    const nombre = PAISES.find((p) => p.id === id).nombre;
    const d = DATOS[id];
    locales.set(id, Object.freeze(d ? {
      id, nombre, moneda: { codigo: d.moneda[0], simbolo: d.moneda[1] }, impuesto: { nombre: d.impuesto[0], tasa: d.impuesto[1] },
      trato: d.trato, telefono: { prefijo: d.telefono[0], cifras: d.telefono[1] }, pagos: d.pagos, fechas: catalogoConFechas(id, d.fechas),
    } : {
      id, nombre, moneda: { codigo: "USD", simbolo: "$" }, impuesto: { nombre: "ITBMS", tasa: 7 }, trato: "tu",
      telefono: { prefijo: "507", cifras: 8 }, pagos: "Yappy, transferencia, tarjeta, efectivo",
    }));
  }
  return locales.get(id);
}

// ------------------------------------------------------------
// Los textos
// ------------------------------------------------------------

// Frases NUESTRAS, enteras: «Panamá» suelto puede ser del contenido de la empresa («enviamos a Panamá»).
const REGLAS = [
  [/,? ?cliente de la agencia Juancito Ads(?: \(Panamá\))?/g, () => ""],
  [/Eres el asistente general de la agencia Juancito Ads/g, () => "Eres el asistente de contenido de este negocio"],
  [/ de la agencia Juancito Ads(?: \(Panamá\))?/g, () => ""],
  [/\bla agencia Juancito Ads(?: \(Panamá\))?/g, () => "este negocio"],
  [/(una agencia(?: de [^.,\n]{1,30}?)?) en Panamá/g, (l) => `$1 en ${l.nombre}`],
  [/\b([Ee])spañol de Panamá/g, (l) => `$1spañol de ${l.nombre}`],
  [/([Hh])ora de Panamá/g, () => "$1ora local"],
  [/\(Panamá\)/g, (l) => `(${l.nombre})`],
  [/personas y lugares de Panamá y Latinoamérica/g, (l) => (l.id === "ES" ? "personas y lugares de España" : `personas y lugares de ${l.nombre} y Latinoamérica`)],
  [/en rojo, azul y blanco de la bandera de Panamá/g, (l) => `en los colores de la bandera de ${l.nombre}`],
  [/la bandera de Panamá presente con respeto, rojo, azul y blanco/g, (l) => `la bandera de ${l.nombre} presente con respeto, en sus colores`],
  [/ en Panam[aá] relevantes/g, (l) => ` en ${l.nombre} relevantes`],
  [/(el rubro) en Panamá/g, (l) => `$1 en ${l.nombre}`],
  [/\bITBMS\b/g, (l) => l.impuesto.nombre],
  [/\bYappy\b/g, (l) => l.pagos.split(",")[0]],
  // Lo que pone la pantalla cuando la marca no tiene hashtags propios.
  [/(HASHTAGS: )#Panama\b/g, (l) => `$1#${l.nombre.normalize("NFD").replace(/[^A-Za-z]/g, "")}`],
  [/\b7 en Panamá\b/g, (l) => `${l.impuesto.tasa} en ${l.nombre}`],
];
/** Un texto escrito por nosotros, dicho a esa empresa. Sin `local` (la agencia), el mismo. Pura. */
export function adaptarTexto(texto, local) {
  if (!local || typeof texto !== "string" || !texto) return texto;
  return REGLAS.reduce((t, [de, a]) => t.replace(de, a(local)), texto);
}

const enBloques = (c, local) => (typeof c === "string" ? adaptarTexto(c, local)
  : Array.isArray(c) ? c.map((b) => (b?.type === "text" ? { ...b, text: adaptarTexto(b.text, local) } : b)) : c);

/** Lo que tiene que saber la IA del país de la empresa: dónde vende, en qué moneda y con qué impuesto. */
const lineaDelPais = (l) => `EL NEGOCIO ESTÁ EN ${l.nombre.toUpperCase()}: precios en ${l.moneda.codigo} (${l.moneda.simbolo}), impuesto ${l.impuesto.nombre}, formas de pago de allí (${l.pagos}). `
  + "Referencias, costumbres y fechas, las de su país; ninguna de otro.";

/** La petición de mensajes para esa empresa: el sistema y lo que dice la persona (lo del asistente va firmado). Pura. */
export function adaptarPeticion(peticion, local) {
  if (!local || !peticion) return peticion;
  const sistema = enBloques(peticion.system, local);
  const linea = { type: "text", text: lineaDelPais(local) };
  return {
    ...peticion,
    system: Array.isArray(sistema) ? [linea, ...sistema] : [linea, ...(sistema?.trim?.() ? [{ type: "text", text: sistema }] : [])],
    // La búsqueda en internet, desde su país.
    ...(peticion.tools ? { tools: peticion.tools.map((t) => (t?.user_location ? { ...t, user_location: { type: "approximate", country: local.id, timezone: zonasDe(local.id)[0] } } : t)) } : {}),
    messages: (peticion.messages ?? []).map((m) => (m.role === "user" ? { ...m, content: enBloques(m.content, local) } : m)),
  };
}
