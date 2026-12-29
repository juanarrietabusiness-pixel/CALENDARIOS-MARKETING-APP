// ============================================================
// Anuncios de Meta (Marketing API): lo puro
//
// Lo que sabe decir sin hablar con nadie: qué objetivos hay y qué pide
// cada uno, cómo se convierte un presupuesto a lo que entiende Meta, si
// lo que escribió la persona en el asistente vale, y el CUERPO de cada
// llamada que crea algo. Lo importan la página /campanas y el Worker
// (worker/lib/anuncios.js): la regla es una sola.
//
// LA REGLA DEL DINERO: todo lo que se crea sale en `PAUSED` —campaña,
// conjunto y anuncio—. Los constructores de aquí abajo lo fijan ellos y
// no admiten otro valor; activar es otra llamada, de administrador y con
// confirmación, en el servidor.
//
// Lo que NO se ha probado contra Meta: estos cuerpos siguen la
// documentación de la Marketing API (ODAX, `is_adset_budget_sharing_enabled`,
// `targeting_automation.advantage_audience`, `instagram_user_id`), pero los
// tests hablan con un `fetch` de mentira. Lo primero con una cuenta real es
// crear una campaña de tráfico con 1 $ al día y mirarla en el Administrador
// de anuncios antes de activar nada.
// ============================================================

import { localActual } from "./local.js";
import { sumarDias } from "./agenda.js";
import { desfaseZona } from "./zona.js";
import { paraMeta, faltaDelSaludo } from "./saludoAnuncio.js";

/** Los permisos de anuncios. Tienen App Review: se piden aparte, nunca en PERMISOS_META. */
export const PERMISOS_ANUNCIOS = Object.freeze(["ads_read", "ads_management"]);

/** Los que faltan de PERMISOS_ANUNCIOS en lo concedido (null si no se sabe). */
export const permisosAnunciosQueFaltan = (concedidos) =>
  (Array.isArray(concedidos) ? PERMISOS_ANUNCIOS.filter((p) => !concedidos.includes(p)) : null);

// ------------------------------------------------------------
// Objetivos (ODAX) y lo que pide cada uno
// ------------------------------------------------------------

/**
 * `optimizacion` y `destino` van al conjunto de anuncios. `pixel` dice si
 * hace falta un píxel de Meta (conversiones en la web) y con qué evento.
 * `acciones` son los `action_type` de /insights que cuentan como resultado,
 * por orden de preferencia; `alcance` cuenta personas en vez de acciones.
 */
/** Una conversación de WhatsApp (o Messenger) empezada por el anuncio, en /insights. */
export const ACCION_MENSAJE = "onsite_conversion.messaging_conversation_started_7d";

export const OBJETIVOS = Object.freeze({
  OUTCOME_AWARENESS: {
    nombre: "Reconocimiento", descripcion: "Que te vea el mayor número de personas.",
    optimizacion: "REACH", destino: null, pixel: null, resultado: "Personas alcanzadas", alcance: true, acciones: [],
  },
  OUTCOME_TRAFFIC: {
    nombre: "Tráfico", descripcion: "Llevar gente a la web, la tienda o WhatsApp.",
    optimizacion: "LINK_CLICKS", destino: "WEBSITE", pixel: null, resultado: "Clics en el enlace", acciones: ["link_click"],
  },
  OUTCOME_ENGAGEMENT: {
    nombre: "Interacción", descripcion: "Más reacciones, comentarios y compartidos.",
    optimizacion: "POST_ENGAGEMENT", destino: "ON_POST", pixel: null, resultado: "Interacciones",
    // Con destino WhatsApp, el resultado es la conversación empezada.
    acciones: [ACCION_MENSAJE, "post_engagement", "page_engagement"],
  },
  OUTCOME_LEADS: {
    nombre: "Clientes potenciales", descripcion: "Contactos: con el formulario de Meta (sin web) o con el de tu web (necesita el píxel).",
    optimizacion: "OFFSITE_CONVERSIONS", destino: "WEBSITE", pixel: "LEAD", resultado: "Clientes potenciales",
    acciones: ["lead", "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead_grouped"],
  },
  OUTCOME_SALES: {
    nombre: "Ventas", descripcion: "Compras en la web (necesita el píxel de Meta).",
    optimizacion: "OFFSITE_CONVERSIONS", destino: "WEBSITE", pixel: "PURCHASE", resultado: "Compras",
    acciones: ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", ACCION_MENSAJE],
  },
});

/**
 * Las campañas de antes de ODAX (creadas fuera de la app) siguen saliendo
 * en la lista con su objetivo viejo: se leen con el equivalente nuevo.
 */
const OBJETIVOS_VIEJOS = Object.freeze({
  BRAND_AWARENESS: "OUTCOME_AWARENESS", REACH: "OUTCOME_AWARENESS", LINK_CLICKS: "OUTCOME_TRAFFIC",
  POST_ENGAGEMENT: "OUTCOME_ENGAGEMENT", PAGE_LIKES: "OUTCOME_ENGAGEMENT", VIDEO_VIEWS: "OUTCOME_ENGAGEMENT",
  MESSAGES: "OUTCOME_ENGAGEMENT", LEAD_GENERATION: "OUTCOME_LEADS", CONVERSIONS: "OUTCOME_SALES",
  PRODUCT_CATALOG_SALES: "OUTCOME_SALES", OUTCOME_APP_PROMOTION: null,
});

export const objetivoODAX = (objetivo) => (OBJETIVOS[objetivo] ? objetivo : OBJETIVOS_VIEJOS[objetivo] ?? null);
export const nombreObjetivo = (objetivo) => OBJETIVOS[objetivoODAX(objetivo)]?.nombre ?? (objetivo ? String(objetivo) : "Sin objetivo");

/** Categorías especiales: vivienda, empleo, crédito y política tienen reglas de público propias. */
export const CATEGORIAS_ESPECIALES = Object.freeze([
  { id: "HOUSING", nombre: "Vivienda" },
  { id: "EMPLOYMENT", nombre: "Empleo" },
  { id: "FINANCIAL_PRODUCTS_SERVICES", nombre: "Productos y servicios financieros" },
  { id: "ISSUES_ELECTIONS_POLITICS", nombre: "Temas sociales, elecciones o política" },
]);

/** Los botones del anuncio (`call_to_action.type`). */
export const BOTONES = Object.freeze([
  { id: "LEARN_MORE", nombre: "Más información" },
  { id: "SHOP_NOW", nombre: "Comprar" },
  { id: "ORDER_NOW", nombre: "Pedir ahora" },
  { id: "BOOK_TRAVEL", nombre: "Reservar" },
  { id: "CONTACT_US", nombre: "Contactarnos" },
  { id: "SIGN_UP", nombre: "Registrarte" },
  { id: "GET_QUOTE", nombre: "Pedir presupuesto" },
  { id: "GET_OFFER", nombre: "Ver oferta" },
  { id: "SUBSCRIBE", nombre: "Suscribirte" },
  { id: "APPLY_NOW", nombre: "Solicitar" },
]);
/** Los botones que Meta admite en un anuncio de formulario (de los de arriba). */
export const BOTONES_FORMULARIO = Object.freeze(["SIGN_UP", "GET_QUOTE", "APPLY_NOW", "SUBSCRIBE", "LEARN_MORE"]);
/** El botón de un anuncio de formulario: el escogido si Meta lo admite ahí; si no, «Registrarte». Pura. */
export const botonDeFormulario = (boton) => (BOTONES_FORMULARIO.includes(boton) ? boton : "SIGN_UP");

/** Los países que más usa la agencia; el resto se escribe por su código ISO. */
export const PAISES = Object.freeze([
  ["PA", "Panamá"], ["CR", "Costa Rica"], ["CO", "Colombia"], ["MX", "México"], ["GT", "Guatemala"], ["SV", "El Salvador"],
  ["HN", "Honduras"], ["NI", "Nicaragua"], ["DO", "República Dominicana"], ["PR", "Puerto Rico"], ["VE", "Venezuela"],
  ["EC", "Ecuador"], ["PE", "Perú"], ["CL", "Chile"], ["AR", "Argentina"], ["UY", "Uruguay"], ["PY", "Paraguay"],
  ["BO", "Bolivia"], ["US", "Estados Unidos"], ["ES", "España"],
].map(([codigo, nombre]) => ({ codigo, nombre })));

export const nombrePais = (codigo) => PAISES.find((p) => p.codigo === codigo)?.nombre ?? codigo;

// ------------------------------------------------------------
// Rangos de fechas de las estadísticas
// ------------------------------------------------------------

export const RANGOS = Object.freeze({
  7: { preset: "last_7d", nombre: "Últimos 7 días", dias: 7 },
  30: { preset: "last_30d", nombre: "Últimos 30 días", dias: 30 },
  90: { preset: "last_90d", nombre: "Últimos 90 días", dias: 90 },
});

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lo que va a /insights: `date_preset` para los tres de siempre, o
 * `time_range` si llegan dos fechas válidas (y en orden). Un rango raro
 * cae en 30 días en vez de fallar: es una estadística, no dinero.
 */
export function rangoInsights({ rango = 30, desde = "", hasta = "" } = {}) {
  if (FECHA.test(desde) && FECHA.test(hasta) && desde <= hasta) {
    return { time_range: JSON.stringify({ since: desde, until: hasta }) };
  }
  return { date_preset: (RANGOS[rango] ?? RANGOS[30]).preset };
}

/** El mismo rango como modificador de un campo expandido: `insights.date_preset(last_30d){…}`. */
export function modificadorInsights(r) {
  if (r.time_range) return `.time_range(${r.time_range})`;
  return `.date_preset(${r.date_preset})`;
}

// ------------------------------------------------------------
// Dinero: la moneda de la cuenta y sus unidades menores
// ------------------------------------------------------------

/**
 * Meta recibe los presupuestos en la unidad MENOR de la moneda de la
 * cuenta (centavos del dólar). Las monedas sin decimales van tal cual: sus
 * presupuestos se escriben en pesos enteros, y multiplicarlos por 100
 * pediría cien veces más dinero. Lista de la tabla de monedas de Meta.
 */
const SIN_DECIMALES = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);

export const factorMoneda = (moneda) => (SIN_DECIMALES.has(String(moneda ?? "").toUpperCase()) ? 1 : 100);

/** 12.5 USD → 1250. Redondea al centavo: 12.345 no es un presupuesto. */
export const aMenores = (monto, moneda) => Math.round(Number(monto) * factorMoneda(moneda));

/** 1250 → 12.5 USD. Lo que devuelve Meta en presupuestos (cadena de unidades menores). */
export const deMenores = (menores, moneda) => (menores == null || menores === "" ? null : Number(menores) / factorMoneda(moneda));

/** «$12.50». El gasto de /insights ya viene en unidades MAYORES (cadena decimal). */
export function formatoMoneda(valor, moneda = "USD") {
  if (valor == null || Number.isNaN(Number(valor))) return "—";
  try {
    return new Intl.NumberFormat("es", { style: "currency", currency: moneda || "USD", maximumFractionDigits: factorMoneda(moneda) === 1 ? 0 : 2 }).format(Number(valor));
  } catch {
    return `${Number(valor).toFixed(2)} ${moneda}`;
  }
}

// ------------------------------------------------------------
// El asistente: el borrador y su validación
// ------------------------------------------------------------

export const EDAD_MIN = 18;
export const EDAD_MAX = 65;
/** Con categoría especial, Meta no deja radios de ciudad por debajo de 15 millas. */
export const RADIO_MIN_ESPECIAL_KM = 25;
/** El tope del texto principal: el MISMO de LIMITES_ANUNCIO (lib/estudioMercado.js) y de lib/pauta.js (un test lo vigila). */
export const MAX_TEXTO = 600;
export const MAX_TITULO = 255;

/** Días entre dos fechas YYYY-MM-DD, contando las dos. */
export function diasEntre(desde, hasta) {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return 0;
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000) + 1;
}

// ------------------------------------------------------------
// El borrador: una campaña con sus conjuntos (públicos) y sus anuncios
//
// La agencia monta las campañas de ventas con 2 o 3 conjuntos —por
// intereses, Advantage+ y similares— y de 4 a 6 anuncios que van en todos
// ellos: así Meta reparte y se ve qué público y qué pieza funcionan. Cada
// conjunto lleva su presupuesto; las fechas son de la campaña. Cada anuncio
// es una imagen o un video, o un carrusel de 2 a 10 tarjetas.
//
// El destino puede ser la web o WHATSAPP (conversaciones): con WhatsApp no
// hay enlace ni botón que escoger, y el número es el de la página.
// ------------------------------------------------------------

export const MAX_CONJUNTOS = 3;
/** Los anuncios de un borrador (con «un conjunto por idea», cada conjunto lleva los suyos) y los de un solo conjunto. */
export const MAX_ANUNCIOS = 12;
export const MAX_ANUNCIOS_CONJUNTO = 6;
/** Cuántos textos, títulos y descripciones admite Meta en UN anuncio, contando el primero. */
export const MAX_VARIANTES = 5;
export const MAX_DESCRIPCION = 255;
/** Los puntos del mapa de un conjunto («gente cerca del local») y su radio en kilómetros (lo que admite Meta). */
export const MAX_PUNTOS = 10;
export const RADIO_MIN_KM = 1;
export const RADIO_MAX_KM = 80;
/** El radio mínimo que admite Meta alrededor de una CIUDAD. */
export const RADIO_CIUDAD_MIN_KM = 17;
export const MIN_TARJETAS = 2;
export const MAX_TARJETAS = 10;
export const MAX_INTERESES = 25;
/** La dirección que lleva un anuncio a WhatsApp: el número es el de la página conectada. */
export const ENLACE_WHATSAPP = "https://api.whatsapp.com/send";

/** El enlace que pide Meta en un anuncio de formulario (no lleva a ninguna parte: el botón abre el formulario). */
export const ENLACE_FORMULARIO = "http://fb.me/";

/** A dónde lleva el anuncio, y con qué objetivos lo deja Meta (sin `objetivos`, con todos). */
export const DESTINOS = Object.freeze({
  web: { nombre: "Web o tienda", descripcion: "El botón abre un enlace." },
  whatsapp: { nombre: "WhatsApp", descripcion: "El botón abre una conversación de WhatsApp.", objetivos: ["OUTCOME_ENGAGEMENT", "OUTCOME_SALES", "OUTCOME_TRAFFIC"] },
  formulario: { nombre: "Formulario de Meta", descripcion: "El botón abre un formulario dentro de Facebook o Instagram, con los datos de la persona ya puestos. No hace falta web.", objetivos: ["OUTCOME_LEADS"] },
  local: { nombre: "Tu local", descripcion: "Lo ve la gente que está cerca y el botón le dice cómo llegar.", objetivos: ["OUTCOME_AWARENESS"] },
});

/** ¿Ese objetivo admite ese destino? Pura. */
export const admiteDestino = (objetivo, destino) => Boolean(DESTINOS[destino]) && (!DESTINOS[destino].objetivos || DESTINOS[destino].objetivos.includes(objetivo));
/** El destino que vale para este borrador: si el objetivo no admite el escogido, la web. */
export const destinoDe = (b) => (admiteDestino(b?.objetivo, b?.destino) ? b.destino : "web");

/**
 * Qué se optimiza y con qué destino, según el objetivo y a dónde lleva. Con WhatsApp: conversaciones (ventas,
 * interacción) o clics (tráfico), y nada de píxel. Con el formulario de Meta, contactos dentro de Meta; con el local,
 * alcance. `pagina`: el conjunto anuncia la PÁGINA (`promoted_object`).
 */
export function optimizacionDe(b) {
  const obj = OBJETIVOS[b?.objetivo];
  if (!obj) return null;
  const destino = destinoDe(b);
  if (destino === "formulario") return { optimizacion: "LEAD_GENERATION", destino: "ON_AD", pixel: null, conversaciones: false, pagina: true };
  if (destino === "local") return { optimizacion: "REACH", destino: null, pixel: null, conversaciones: false, pagina: true };
  if (destino === "whatsapp") {
    return b.objetivo === "OUTCOME_TRAFFIC"
      ? { optimizacion: "LINK_CLICKS", destino: "WHATSAPP", pixel: null, conversaciones: false }
      : { optimizacion: "CONVERSATIONS", destino: "WHATSAPP", pixel: null, conversaciones: true, pagina: true };
  }
  return { optimizacion: obj.optimizacion, destino: obj.destino, pixel: obj.pixel, conversaciones: false };
}

/** Las formas de público de un conjunto. */
export const TIPOS_CONJUNTO = Object.freeze({
  intereses: { nombre: "Intereses", ayuda: "Gente interesada en lo que escojas (buscados en Meta)." },
  advantage: { nombre: "Advantage+", ayuda: "Meta busca el público por su cuenta; los intereses van como sugerencia." },
  similares: { nombre: "Similares", ayuda: "Gente parecida a un público que ya existe (clientes, quien escribió…)." },
  personalizados: { nombre: "Públicos de la cuenta", ayuda: "Gente de los públicos personalizados de la cuenta: quien interactuó, quien escribió, los clientes…" },
  abierto: { nombre: "Abierto", ayuda: "Sólo lugar, edad y sexo." },
});

const publicoVacio = () => ({ paises: [localActual()?.id ?? "PA"], ciudades: [], puntos: [], edadMin: EDAD_MIN, edadMax: EDAD_MAX, sexo: "todos", intereses: [], similares: [], personalizados: [], excluidos: [] });
export const conjuntoVacio = (tipo = "intereses") => ({ nombre: "", tipo, presupuesto: { tipo: "diario", monto: "" }, publico: publicoVacio() });
export const tarjetaVacia = () => ({ medio: null, titulo: "", descripcion: "", enlace: "" });
export const anuncioVacio = () => ({ nombre: "", formato: "unico", medio: null, tarjetas: [], texto: "", titulo: "", descripcion: "", textos: [], titulos: [], descripciones: [], enlace: "", boton: "LEARN_MORE" });

/**
 * Los textos de un anuncio tal como van a Meta: el principal primero y detrás los demás, sin vacíos ni repetidos y con
 * el tope de Meta. Meta enseña a cada persona la combinación que mejor le funciona. Un CARRUSEL lleva uno (sus títulos
 * son los de las tarjetas). → { textos, titulos, descripciones, varios }. Pura.
 */
export function variantesDe(a) {
  const juntar = (primero, mas) => {
    const vistos = new Set();
    return [primero, ...(Array.isArray(mas) ? mas : [])].map((t) => String(t ?? "").trim()).filter((t) => t && !vistos.has(t) && vistos.add(t)).slice(0, MAX_VARIANTES);
  };
  const v = { textos: juntar(a?.texto, a?.textos), titulos: juntar(a?.titulo, a?.titulos), descripciones: juntar(a?.descripcion, a?.descripciones) };
  return { ...v, varios: a?.formato !== "carrusel" && (v.textos.length > 1 || v.titulos.length > 1 || v.descripciones.length > 1) };
}

/**
 * Los anuncios de UN conjunto (sus índices en el borrador). Con «un conjunto por idea», un anuncio y un conjunto llevan
 * la misma `idea` y el anuncio va sólo ahí; un anuncio sin idea va en todos, como siempre; y un conjunto sin idea
 * recibe sólo los anuncios sin idea. Pura.
 */
export function anunciosDelConjunto(b, indice) {
  const idea = b?.conjuntos?.[indice]?.idea || "";
  return (b?.anuncios ?? []).map((a, i) => (!a?.idea || a.idea === idea ? i : -1)).filter((i) => i >= 0);
}

/** Un número de WhatsApp con su código de país, sólo dígitos (como lo pide Meta), o "" si no está completo. Pura. */
export function whatsappDe(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  return d.length >= 10 && d.length <= 15 ? d : "";
}
/** El mismo número para leerlo: «+507 6123-4567» (otro país, «+» y sus dígitos). Pura. */
export function verWhatsApp(valor) {
  const d = whatsappDe(valor);
  return /^507\d{8}$/.test(d) ? `+507 ${d.slice(3, 7)}-${d.slice(7)}` : d ? `+${d}` : "";
}

/** Las coordenadas que trae un texto: «8.98, -79.52» o el enlace largo de Google Maps. → { lat, lng } o null. Pura. */
export function coordenadasDe(texto) {
  const t = decodeURIComponent(String(texto ?? "").replace(/%(?![0-9a-f]{2})/gi, "%25"));
  const n = "(-?\\d{1,3}\\.\\d+)";
  // En un enlace de Maps, `!3d…!4d…` es el punto del sitio y `@…` el centro del mapa: el primero manda.
  const m = new RegExp(`!3d${n}!4d${n}`).exec(t) ?? new RegExp(`[?&](?:q|query|ll|destination)=${n}\\s*,\\s*${n}`).exec(t)
    ?? new RegExp(`@${n},${n}`).exec(t) ?? new RegExp(`^\\s*\\(?${n}\\s*,\\s*${n}\\)?\\s*$`).exec(t);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
/** El enlace de Google Maps que lleva a un punto. Pura. */
export const enlaceDelMapa = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
/** El punto al que lleva «Cómo llegar»: el primero de los conjuntos. Pura. */
export const puntoDelLocal = (b) => (b?.conjuntos ?? []).flatMap((c) => c?.publico?.puntos ?? [])[0] ?? null;

/** `inicio` vacío: empieza cuando se enciende. */
export function borradorVacio(inicio = "") {
  return {
    nombre: "",
    objetivo: "OUTCOME_TRAFFIC",
    destino: "web",
    categorias: [],
    paisCategoria: localActual()?.id ?? "PA",
    inicio,
    fin: "",
    pixelId: "",
    formularioId: "",
    formularioNombre: "",
    // El número al que escriben (destino WhatsApp). Obligatorio con ese destino: Meta no deja cambiarlo después.
    whatsapp: "",
    // El saludo del chat y el mensaje ya escrito del cliente (src/lib/saludoAnuncio.js); cada anuncio puede llevar los suyos.
    saludo: "",
    mensajeChat: "",
    conjuntos: [conjuntoVacio("abierto")],
    anuncios: [anuncioVacio()],
  };
}

/**
 * El borrador en su forma de hoy. Los de antes (un `presupuesto`, un `publico` y un `anuncio`) se leen como un conjunto
 * y un anuncio: las campañas guardadas y quien llame con la forma vieja siguen valiendo. Pura.
 */
export function normalizarBorrador(b = {}) {
  const conjuntos = Array.isArray(b.conjuntos) && b.conjuntos.length
    ? b.conjuntos
    : [{ nombre: "", tipo: b.publico?.intereses?.length ? "intereses" : "abierto", presupuesto: b.presupuesto ?? { tipo: "diario", monto: "" }, publico: b.publico ?? publicoVacio() }];
  const anuncios = Array.isArray(b.anuncios) && b.anuncios.length ? b.anuncios : [{ ...anuncioVacio(), ...(b.anuncio ?? {}), formato: "unico" }];
  return {
    ...b,
    destino: destinoDe(b),
    // Agregar conjuntos a una campaña que ya existe (src/lib/enCampana.js); null: se crea una nueva.
    enCampana: b.enCampana?.id ? { id: String(b.enCampana.id), nombre: String(b.enCampana.nombre ?? ""), ...(reparteLaCampana(b) ? { reparte: reparteLaCampana(b) } : {}) } : null,
    conjuntos: conjuntos.map((c) => ({ ...conjuntoVacio(c?.tipo), ...c, publico: { ...publicoVacio(), ...(c?.publico ?? {}) } })),
    anuncios: anuncios.map((a) => ({
      ...anuncioVacio(), ...a, tarjetas: Array.isArray(a?.tarjetas) ? a.tarjetas : [],
      textos: Array.isArray(a?.textos) ? a.textos : [], titulos: Array.isArray(a?.titulos) ? a.titulos : [], descripciones: Array.isArray(a?.descripciones) ? a.descripciones : [],
    })),
  };
}

const esEnlace = (t) => {
  try { const u = new URL(String(t ?? "")); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
};

/** Lo que está mal de un medio ya escogido (imagen con hash, video listo en Meta). */
function faltaDelMedio(medio, { soloImagen = false } = {}) {
  if (!medio?.clave) return "Escoge una imagen o un video.";
  if (soloImagen && medio.tipo !== "imagen") return "En un carrusel, cada tarjeta es una imagen.";
  if (medio.tipo === "imagen" && !medio.hash) return "La imagen aún no está en Meta: espera a que termine de subir.";
  if (medio.tipo === "video" && !(medio.videoId && medio.listo)) return "El video aún no está listo en Meta: espera a que termine de procesarse.";
  if (!["imagen", "video"].includes(medio.tipo)) return "Ese archivo no es ni imagen ni video.";
  return "";
}

/** Los pasos del asistente. */
export const PASOS_CAMPANA = Object.freeze(["Objetivo", "Públicos", "Anuncios", "Revisar"]);

/**
 * Lo que está mal del borrador, paso a paso: [{ paso, campo, mensaje, indice? }].
 * La misma función la usan el asistente (para no dejar avanzar) y el
 * servidor (para no crear): lo que la pantalla deja pasar y el servidor
 * no, es un fallo de la pantalla, no del dinero.
 *
 *   1. Objetivo, destino, categorías, píxel y FECHAS (son de la campaña)
 *   2. Los conjuntos: presupuesto y público de cada uno
 *   3. Los anuncios
 *
 * `moneda` y `minimoDiario` (unidades menores, de la cuenta) vienen de la
 * cuenta publicitaria; `hoy` es la fecha de la zona de la cuenta.
 */
export function validarBorrador(entrada = {}, { moneda = "USD", minimoDiario = null, hoy = "" } = {}) {
  const b = normalizarBorrador(entrada);
  const e = [];
  const mal = (paso, campo, mensaje, indice) => e.push({ paso, campo, mensaje, ...(indice != null ? { indice } : {}) });
  const obj = OBJETIVOS[b.objetivo];
  const opt = optimizacionDe(b);
  const destino = destinoDe(b);
  const whatsapp = destino === "whatsapp";

  // 1. Objetivo, nombre, destino y fechas
  if (b.enCampana && !/^\d{1,30}$/.test(b.enCampana.id)) mal(1, "enCampana", "Escoge otra vez la campaña a la que van los conjuntos.");
  if (!obj) mal(1, "objetivo", "Escoge un objetivo.");
  if (!String(b.nombre ?? "").trim()) mal(1, "nombre", "Ponle un nombre a la campaña.");
  else if (String(b.nombre).length > 200) mal(1, "nombre", "El nombre es demasiado largo (máximo 200 caracteres).");
  if (entrada.destino === "whatsapp" && !whatsapp) mal(1, "destino", "WhatsApp sólo va con Ventas, Interacción o Tráfico.");
  if (entrada.destino === "formulario" && destino !== "formulario") mal(1, "destino", "El formulario de Meta sólo va con Clientes potenciales.");
  if (entrada.destino === "local" && destino !== "local") mal(1, "destino", "«Tu local» sólo va con Reconocimiento (que lo vea la gente de cerca).");
  if (destino === "formulario" && !/^\d{1,30}$/.test(String(b.formularioId ?? ""))) mal(1, "formularioId", "Escoge el formulario de Meta (o crea uno).");
  // Obligatorio: sin él lo pone Meta (una campaña salió con un número de prueba) y después no se puede cambiar.
  if (whatsapp && !String(b.whatsapp ?? "").trim()) mal(1, "whatsapp", "Escoge el número de WhatsApp al que van a escribir. Si no, lo pone Meta y después no se puede cambiar.");
  else if (whatsapp && !whatsappDe(b.whatsapp)) mal(1, "whatsapp", "El número de WhatsApp no está completo: escríbelo con su código de país (+507 6123-4567).");
  const categorias = Array.isArray(b.categorias) ? b.categorias : [];
  const validas = new Set(CATEGORIAS_ESPECIALES.map((c) => c.id));
  if (categorias.some((c) => !validas.has(c))) mal(1, "categorias", "Hay una categoría especial que no existe.");
  if (categorias.length && !/^[A-Z]{2}$/.test(String(b.paisCategoria ?? ""))) mal(1, "paisCategoria", "Di en qué país aplica la categoría especial.");
  if (opt?.pixel && !String(b.pixelId ?? "").trim()) mal(1, "pixelId", `Para «${obj.nombre}» en la web hace falta el píxel de Meta de la web del cliente (o ${b.objetivo === "OUTCOME_LEADS" ? "usa el formulario de Meta, que no necesita web" : "lleva la campaña a WhatsApp"}).`);
  // Sin fecha de inicio, empieza cuando se enciende.
  if (b.inicio && !FECHA.test(b.inicio)) mal(1, "inicio", "La fecha de inicio no es válida.");
  else if (b.inicio && hoy && b.inicio < hoy) mal(1, "inicio", "La fecha de inicio ya pasó: escoge otra o quítala para que empiece al encenderla.");
  else if (!b.inicio && hoy && FECHA.test(b.fin ?? "") && b.fin < hoy) mal(1, "fin", "La fecha de fin ya pasó.");
  if (b.fin && !FECHA.test(b.fin)) mal(1, "fin", "La fecha de fin no es válida.");
  if (FECHA.test(b.inicio ?? "") && FECHA.test(b.fin ?? "") && b.fin < b.inicio) mal(1, "fin", "La fecha de fin es anterior a la de inicio.");

  const reparte = reparteLaCampana(b);
  if (reparte?.total && !b.fin) mal(1, "fin", "Esa campaña tiene un presupuesto total: hace falta una fecha de fin.");

  // 2. Los conjuntos
  if (b.conjuntos.length > MAX_CONJUNTOS) mal(2, "conjuntos", `Como mucho ${MAX_CONJUNTOS} conjuntos por campaña.`);
  const varios = b.conjuntos.length > 1;
  b.conjuntos.slice(0, MAX_CONJUNTOS).forEach((c, i) => {
    const de = (m) => (varios ? `Conjunto ${i + 1}: ${m.charAt(0).toLowerCase()}${m.slice(1)}` : m);
    const m2 = (campo, mensaje) => mal(2, campo, de(mensaje), varios ? i : undefined);
    if (!TIPOS_CONJUNTO[c.tipo]) m2("tipo", "Escoge el tipo de público.");
    // Presupuesto
    const p = c.presupuesto ?? {};
    const monto = Number(p.monto);
    const menores = aMenores(monto, moneda);
    const minimo = Number(minimoDiario) > 0 ? Number(minimoDiario) : factorMoneda(moneda);
    // Si lo reparte la campaña, el conjunto no lleva el suyo: lo que diga el borrador no cuenta.
    if (!reparte && !["diario", "total"].includes(p.tipo)) m2("presupuesto", "Escoge presupuesto diario o total.");
    if (!reparte && !(monto > 0)) m2("monto", "Escribe cuánto quieres gastar.");
    if (!reparte && p.tipo === "total" && !b.fin) m2("fin", "Con presupuesto total hace falta una fecha de fin (en el primer paso).");
    if (!reparte && monto > 0) {
      const dias = p.tipo === "total" ? Math.max(1, diasEntre(b.inicio || hoy, b.fin)) : 1;
      if (menores / dias < minimo) {
        m2("monto", p.tipo === "total"
          ? `Con ${dias} días, el total no llega al mínimo diario de la cuenta (${formatoMoneda(deMenores(minimo, moneda), moneda)} al día).`
          : `El mínimo diario de la cuenta es ${formatoMoneda(deMenores(minimo, moneda), moneda)}.`);
      }
    }
    // Público
    const pub = c.publico ?? {};
    const paises = Array.isArray(pub.paises) ? pub.paises : [];
    const ciudades = Array.isArray(pub.ciudades) ? pub.ciudades : [];
    const puntos = Array.isArray(pub.puntos) ? pub.puntos : [];
    if (destino === "local" && !puntos.length) m2("puntos", "Di dónde está el local y a cuántos kilómetros a la redonda se muestra.");
    else if (!paises.length && !ciudades.length && !puntos.length) m2("paises", "Escoge al menos un país, una ciudad o un punto del mapa.");
    if (puntos.length > MAX_PUNTOS) m2("puntos", `Como mucho ${MAX_PUNTOS} puntos del mapa por conjunto.`);
    if (puntos.some((x) => !Number.isFinite(x?.lat) || !Number.isFinite(x?.lng) || Math.abs(x.lat) > 90 || Math.abs(x.lng) > 180)) m2("puntos", "Hay un punto del mapa sin coordenadas: pega el enlace de Google Maps o la latitud y la longitud.");
    if (puntos.some((x) => !(Number(x?.radio) >= RADIO_MIN_KM && Number(x?.radio) <= RADIO_MAX_KM))) m2("puntos", `La distancia va de ${RADIO_MIN_KM} a ${RADIO_MAX_KM} km.`);
    if (puntos.length && paises.length) m2("puntos", "Meta no admite un país entero y un punto del mapa a la vez: quita el país.");
    if (categorias.length && puntos.some((x) => Number(x?.radio) < RADIO_MIN_ESPECIAL_KM)) m2("puntos", `Con categoría especial, la distancia es de ${RADIO_MIN_ESPECIAL_KM} km o más.`);
    if (paises.some((x) => !/^[A-Z]{2}$/.test(String(x)))) m2("paises", "Hay un código de país que no es válido (dos letras, como PA).");
    if (ciudades.some((x) => !x?.key)) m2("ciudades", "Hay una ciudad sin identificador de Meta: búscala otra vez.");
    const repetidas = ciudades.filter((x) => paises.includes(x.pais)).map((x) => x.nombre);
    if (repetidas.length) m2("ciudades", `Meta no admite un país y sus ciudades a la vez: quita el país o ${repetidas.join(", ")}.`);
    const edadMin = Number(pub.edadMin);
    const edadMax = Number(pub.edadMax);
    if (!(edadMin >= EDAD_MIN && edadMin <= EDAD_MAX) || !(edadMax >= EDAD_MIN && edadMax <= EDAD_MAX)) m2("edad", `La edad va de ${EDAD_MIN} a ${EDAD_MAX}+.`);
    else if (edadMin > edadMax) m2("edad", "La edad mínima es mayor que la máxima.");
    if (!["todos", "hombres", "mujeres"].includes(pub.sexo ?? "todos")) m2("sexo", "Sexo no válido.");
    const intereses = Array.isArray(pub.intereses) ? pub.intereses : [];
    const similares = Array.isArray(pub.similares) ? pub.similares : [];
    if (intereses.some((x) => !/^\d{1,30}$/.test(String(x?.id ?? "")))) m2("intereses", "Hay un interés sin identificador de Meta: búscalo otra vez.");
    if (intereses.length > MAX_INTERESES) m2("intereses", `Como mucho ${MAX_INTERESES} intereses.`);
    if (c.tipo === "intereses" && !intereses.length) m2("intereses", "Escoge al menos un interés (o cambia el tipo a «Abierto»).");
    if (c.tipo === "similares" && !similares.length) m2("similares", "Escoge el público similar.");
    if (similares.some((x) => !/^\d{1,30}$/.test(String(x?.id ?? "")))) m2("similares", "Hay un público sin identificador de Meta.");
    const personalizados = Array.isArray(pub.personalizados) ? pub.personalizados : [];
    const excluidos = Array.isArray(pub.excluidos) ? pub.excluidos : [];
    if (c.tipo === "personalizados" && !personalizados.length) m2("personalizados", "Escoge al menos un público de la cuenta.");
    if ([...personalizados, ...excluidos].some((x) => !/^\d{1,30}$/.test(String(x?.id ?? "")))) m2("personalizados", "Hay un público sin identificador de Meta.");
    if (c.tipo === "personalizados" && personalizados.some((x) => excluidos.some((y) => String(y.id) === String(x.id)))) {
      m2("excluidos", "Un mismo público no puede estar incluido y excluido.");
    }
    if (c.tipo === "advantage" && edadMin > 25) m2("edad", "Con Advantage+, la edad mínima puede ser como mucho 25 (Meta amplía el resto).");
    if (categorias.length) {
      if (edadMin !== EDAD_MIN || edadMax !== EDAD_MAX) m2("edad", "Con categoría especial, Meta exige todas las edades (18 a 65+).");
      if ((pub.sexo ?? "todos") !== "todos") m2("sexo", "Con categoría especial, Meta no deja escoger el sexo.");
      if (ciudades.some((x) => Number(x.radio ?? RADIO_MIN_ESPECIAL_KM) < RADIO_MIN_ESPECIAL_KM)) {
        m2("ciudades", `Con categoría especial, el radio de una ciudad es de ${RADIO_MIN_ESPECIAL_KM} km o más.`);
      }
      if (c.tipo === "similares") m2("similares", "Con categoría especial, Meta no admite públicos similares.");
    }
  });

  // 3. Los anuncios
  if (b.anuncios.length > MAX_ANUNCIOS) mal(3, "anuncios", `Como mucho ${MAX_ANUNCIOS} anuncios por campaña.`);
  b.conjuntos.slice(0, MAX_CONJUNTOS).forEach((c, i) => {
    const n = anunciosDelConjunto(b, i).length;
    const cual = varios ? `El conjunto ${i + 1}${c.nombre ? ` («${String(c.nombre).slice(0, 60)}»)` : ""}` : "La campaña";
    if (!n) mal(3, "anuncios", `${cual} se queda sin anuncios: los que hay son de otra idea.`);
    else if (n > MAX_ANUNCIOS_CONJUNTO) mal(3, "anuncios", `${cual} lleva ${n} anuncios: como mucho ${MAX_ANUNCIOS_CONJUNTO} por conjunto. Reparte los anuncios por idea (cada idea, en su conjunto) o quita alguno.`);
  });
  const ideas = new Set(b.conjuntos.map((c) => c.idea).filter(Boolean));
  const variosA = b.anuncios.length > 1;
  b.anuncios.slice(0, MAX_ANUNCIOS).forEach((a, i) => {
    const m3 = (campo, mensaje) => mal(3, campo, variosA ? `Anuncio ${i + 1}: ${mensaje.charAt(0).toLowerCase()}${mensaje.slice(1)}` : mensaje, variosA ? i : undefined);
    if (a.formato === "carrusel") {
      const t = a.tarjetas ?? [];
      if (t.length < MIN_TARJETAS || t.length > MAX_TARJETAS) m3("tarjetas", `Un carrusel lleva de ${MIN_TARJETAS} a ${MAX_TARJETAS} tarjetas.`);
      t.forEach((x, j) => {
        const falta = faltaDelMedio(x.medio, { soloImagen: true });
        if (falta) m3("tarjetas", `Tarjeta ${j + 1}: ${falta.charAt(0).toLowerCase()}${falta.slice(1)}`);
        if (String(x.titulo ?? "").length > MAX_TITULO) m3("tarjetas", `Tarjeta ${j + 1}: el título pasa de ${MAX_TITULO} caracteres.`);
        if (!whatsapp && x.enlace && !esEnlace(x.enlace)) m3("tarjetas", `Tarjeta ${j + 1}: el enlace no es una dirección web.`);
      });
    } else if (a.formato === "unico") {
      const falta = faltaDelMedio(a.medio);
      if (falta) m3("medio", falta);
    } else m3("formato", "Escoge si es una imagen o video, o un carrusel.");
    if (!String(a.texto ?? "").trim()) m3("texto", "Escribe el texto del anuncio.");
    else if (String(a.texto).length > MAX_TEXTO) m3("texto", `El texto pasa de ${MAX_TEXTO} caracteres.`);
    if (String(a.titulo ?? "").length > MAX_TITULO) m3("titulo", `El título pasa de ${MAX_TITULO} caracteres.`);
    if (a.textos.some((t) => String(t ?? "").length > MAX_TEXTO)) m3("textos", `Uno de los otros textos pasa de ${MAX_TEXTO} caracteres.`);
    if (a.titulos.some((t) => String(t ?? "").length > MAX_TITULO)) m3("titulos", `Uno de los otros títulos pasa de ${MAX_TITULO} caracteres.`);
    if ([a.descripcion, ...a.descripciones].some((t) => String(t ?? "").length > MAX_DESCRIPCION)) m3("descripciones", `Una descripción pasa de ${MAX_DESCRIPCION} caracteres.`);
    const saludo = whatsapp ? faltaDelSaludo(b, a) : "";
    if (saludo) m3("saludo", saludo);
    if (a.idea && !ideas.has(a.idea)) m3("idea", "Es de una idea que no tiene conjunto: ponla en un conjunto o quítale la idea.");
    if (destino === "local") {
      if (a.enlace && !esEnlace(a.enlace)) m3("enlace", "El enlace no es una dirección web (déjalo vacío para que el botón diga cómo llegar).");
    } else if (destino === "web") {
      if (!esEnlace(a.enlace)) m3("enlace", "Escribe el enlace completo, con https://.");
      if (!BOTONES.some((x) => x.id === a.boton)) m3("boton", "Escoge el botón.");
    }
  });

  return e;
}

/** Los errores de un paso (para no dejar pasar al siguiente). */
export const erroresDelPaso = (errores, paso) => errores.filter((x) => x.paso === paso);

// ------------------------------------------------------------
// Las fechas en la zona de la cuenta
// ------------------------------------------------------------

// `desfaseZona` vive en zona.js (la usan también la programación y el «hoy» de cada espacio).
export { desfaseZona };

/** El comienzo (00:00) o el final (23:59:59) de un día en la zona de la cuenta, en ISO 8601. */
export const momentoEnZona = (fecha, zona, final = false) => `${fecha}T${final ? "23:59:59" : "00:00:00"}${desfaseZona(zona, fecha)}`;

// ------------------------------------------------------------
// Los cuerpos de cada llamada. TODOS en PAUSED.
// ------------------------------------------------------------

/**
 * El único estado con el que se crea algo. No es un parámetro: una
 * campaña creada activa gasta en cuanto Meta la revisa, sin que nadie
 * haya confirmado nada.
 */
export const ESTADO_AL_CREAR = "PAUSED";

const json = (v) => JSON.stringify(v);

/**
 * La campaña. `is_adset_budget_sharing_enabled` es obligatorio desde que
 * el presupuesto va en el conjunto y no en la campaña (Meta responde
 * 100/4834011 si falta): `false`, para que el gasto sea exactamente el
 * presupuesto que se escribió. `special_ad_categories` también es
 * obligatorio, vacío si no se declara ninguna.
 */
export function cuerpoCampana(b) {
  const categorias = Array.isArray(b.categorias) ? b.categorias : [];
  return {
    name: String(b.nombre).trim(),
    objective: b.objetivo,
    status: ESTADO_AL_CREAR,
    buying_type: "AUCTION",
    special_ad_categories: json(categorias),
    ...(categorias.length ? { special_ad_category_country: json([b.paisCategoria]) } : {}),
    is_adset_budget_sharing_enabled: "false",
  };
}

/**
 * El público, como lo quiere `targeting`. `tipo` es el del conjunto:
 *   · intereses → `flexible_spec` con los intereses; el público es exactamente ese.
 *   · advantage → `advantage_audience: 1`: Meta amplía; los intereses, los similares y los públicos de la cuenta van
 *     como sugerencia (el lugar, la edad mínima y las exclusiones sí se respetan).
 *   · similares → `custom_audiences` con el público similar.
 *   · personalizados → `custom_audiences` con los públicos de la cuenta escogidos.
 *   · con cualquiera, `excluidos` → `excluded_custom_audiences` (que no lo vean).
 *   · abierto   → lugar, edad y sexo.
 * Una ciudad sin radio va SOLA (sin alrededores). La documentación siempre la enseña con radio: si Meta la rechaza, el
 * servidor repite con `conRadio`, que le pone el mínimo de Meta.
 */
export function segmentacion(publico = {}, { especial = false, tipo = "abierto", sinWhatsApp = false, conRadio = false } = {}) {
  const paises = Array.isArray(publico.paises) ? publico.paises : [];
  const ciudades = Array.isArray(publico.ciudades) ? publico.ciudades : [];
  const puntos = Array.isArray(publico.puntos) ? publico.puntos : [];
  const geo = {
    ...(paises.length ? { countries: paises } : {}),
    ...(ciudades.length ? {
      cities: ciudades.map((c) => {
        const km = Math.max(especial ? RADIO_MIN_ESPECIAL_KM : conRadio ? RADIO_CIUDAD_MIN_KM : 0, Number(c.radio) || 0);
        return { key: String(c.key), ...(km ? { radius: km, distance_unit: "kilometer" } : {}) };
      }),
    } : {}),
    // «Gente cerca de»: un punto del mapa y su radio en kilómetros.
    ...(puntos.length ? {
      custom_locations: puntos.slice(0, MAX_PUNTOS).map((p) => ({
        latitude: Number(p.lat), longitude: Number(p.lng), radius: Math.max(especial ? RADIO_MIN_ESPECIAL_KM : RADIO_MIN_KM, Number(p.radio) || 5), distance_unit: "kilometer",
        ...(String(p.nombre ?? "").trim() ? { name: String(p.nombre).trim().slice(0, 100) } : {}),
      })),
    } : {}),
    location_types: ["home", "recent"],
  };
  const sexo = publico.sexo === "hombres" ? [1] : publico.sexo === "mujeres" ? [2] : null;
  const intereses = (Array.isArray(publico.intereses) ? publico.intereses : []).map((x) => ({ id: String(x.id), name: String(x.nombre ?? x.name ?? "") }));
  const similares = (Array.isArray(publico.similares) ? publico.similares : []).map((x) => ({ id: String(x.id) }));
  const personalizados = (Array.isArray(publico.personalizados) ? publico.personalizados : []).map((x) => ({ id: String(x.id) }));
  const excluidos = (Array.isArray(publico.excluidos) ? publico.excluidos : []).map((x) => ({ id: String(x.id) }));
  const advantage = tipo === "advantage";
  return {
    geo_locations: geo,
    age_min: Number(publico.edadMin ?? EDAD_MIN),
    // Con Advantage+ el tope de edad es una sugerencia: Meta exige 65.
    age_max: advantage ? EDAD_MAX : Number(publico.edadMax ?? EDAD_MAX),
    ...(sexo ? { genders: sexo } : {}),
    ...((tipo === "intereses" || advantage) && intereses.length ? { flexible_spec: [{ interests: intereses }] } : {}),
    ...(tipo === "similares" && similares.length ? { custom_audiences: similares } : {}),
    ...(tipo === "personalizados" && personalizados.length ? { custom_audiences: personalizados } : {}),
    ...(advantage && (similares.length || personalizados.length) ? { custom_audiences: [...similares, ...personalizados] } : {}),
    // Excluir vale con cualquier tipo: el plan de la agencia excluye a quien ya está en otra etapa.
    ...(excluidos.length ? { excluded_custom_audiences: excluidos } : {}),
    // Desde la v23 hay que decirlo al crear: 0 = el público es EXACTAMENTE
    // el que se escogió; 1 = Advantage+, Meta lo amplía.
    targeting_automation: { advantage_audience: advantage ? 1 : 0 },
    ...(sinWhatsApp ? { publisher_platforms: [...PLATAFORMAS_SIN_WHATSAPP], ...POSICIONES } : {}),
  };
}

/** El nombre de cada pieza en Meta: con un solo conjunto o anuncio, el de siempre; con varios, el suyo. */
const nombreDe = (b, que, lista, i) => {
  const base = String(b.nombre).trim();
  const propio = String(lista[i]?.nombre ?? "").trim();
  // Dentro de una campaña que ya existe, el conjunto se llama como él: el nombre de la campaña ya se ve encima.
  if (b.enCampana?.id && propio) return propio;
  if (lista.length <= 1) return `${base} · ${que}`;
  return `${base} · ${propio || `${que} ${i + 1}`}`;
};

/** ¿Hay una ciudad que se pidió sola, sin alrededores? Pura. */
export const conCiudadSola = (publico) => (publico?.ciudades ?? []).some((c) => !(Number(c?.radio) > 0));

/**
 * Un conjunto de anuncios (`indice`, el primero si no se dice): presupuesto, fechas, público, optimización. Con
 * WhatsApp y conversaciones, `promoted_object` es la página y, si se escogió, el número de WhatsApp.
 */
export function cuerpoConjunto(entrada, { campanaId, moneda = "USD", zona = "UTC", hoy = "", paginaId = null, indice = 0, conWhatsApp = false, conRadio = false }) {
  const b = normalizarBorrador(entrada);
  const c = b.conjuntos[indice];
  const opt = optimizacionDe(b);
  const monto = aMenores(c.presupuesto?.monto, moneda);
  const especial = Array.isArray(b.categorias) && b.categorias.length > 0;
  // Si empieza hoy no se manda la hora: empieza cuando se ACTIVE. Una
  // hora de inicio que ya pasó la rechaza Meta en algunos casos.
  const empiezaHoy = !b.inicio || (hoy && b.inicio <= hoy);
  const numero = destinoDe(b) === "whatsapp" ? whatsappDe(b.whatsapp) : "";
  const promovido = opt.pixel ? { pixel_id: String(b.pixelId), custom_event_type: opt.pixel }
    : (opt.pagina || numero) && paginaId ? { page_id: String(paginaId), ...(numero ? { whatsapp_phone_number: numero } : {}) } : null;
  return {
    name: nombreDe(b, "Conjunto", b.conjuntos, indice),
    campaign_id: campanaId,
    status: ESTADO_AL_CREAR,
    // Con presupuesto de campaña, Meta no admite ni presupuesto ni puja en el conjunto: los pone ella.
    ...(reparteLaCampana(b) ? {} : { ...(c.presupuesto?.tipo === "total" ? { lifetime_budget: String(monto) } : { daily_budget: String(monto) }), bid_strategy: "LOWEST_COST_WITHOUT_CAP" }),
    billing_event: "IMPRESSIONS",
    optimization_goal: opt.optimizacion,
    ...(opt.destino ? { destination_type: opt.destino } : {}),
    ...(promovido ? { promoted_object: json(promovido) } : {}),
    targeting: json(segmentacion(c.publico, { especial, tipo: c.tipo, sinWhatsApp: !conWhatsApp, conRadio })),
    ...(empiezaHoy ? {} : { start_time: momentoEnZona(b.inicio, zona) }),
    ...(b.fin ? { end_time: momentoEnZona(b.fin, zona, true) } : {}),
  };
}

/**
 * El creativo de un anuncio (`indice`). Imagen: `link_data` con el hash de /adimages. Video: `video_data` con el id de
 * /advideos y su miniatura (obligatoria; `miniaturas[indice]`). Carrusel: `link_data.child_attachments`, una tarjeta
 * por imagen, cada una con su título. Con WhatsApp, el botón es «Enviar mensaje de WhatsApp» y el enlace el de
 * WhatsApp. Con Instagram asignado al cliente, `instagram_user_id` (el nombre de antes, `instagram_actor_id`, ya no
 * se acepta).
 */
// Los retoques automáticos de Meta que se APAGAN al crear (salvo que el borrador diga `retoques: "meta"`): los que
// cambian cómo se ve o se lee la pieza. Los nombres son los de la tabla de «Advantage+ creative» de la documentación
// de Meta (desde la v22 se apagan uno por uno; el interruptor único de antes ya no vale). SIN PROBAR contra Meta real:
// si Meta rechaza el creativo con esto, el servidor lo crea sin ello y lo avisa (worker/lib/anuncios.js).
// «Mostrar los comentarios más relevantes» (`inline_comment`) NO se apaga: no cambia la pieza y da confianza.
const RETOQUES_TEXTO = ["text_optimizations", "enhance_cta", "description_automation", "text_translation"];
// Los textos que ESCRIBE la IA de Meta. La documentación dice cómo encenderlos, no cómo apagarlos: se intenta igual que
// los demás y, si lo rechaza, el servidor reintenta sin éste y avisa para apagarlos a mano.
export const RETOQUE_TEXTOS_IA = "text_generation";
const RETOQUES_IMAGEN = ["image_touchups", "image_brightness_and_contrast", "image_templates", "image_uncrop", "image_animation", "image_background_gen", "add_text_overlay"];
const RETOQUES_VIDEO = ["video_auto_crop", "video_uncrop", "video_filtering"];
// Lo que Meta AÑADE por su cuenta al anuncio: artículos del catálogo, otra clase de medio en lugar del que se subió y,
// en un carrusel, un video hecho con las tarjetas. Van en una lista aparte porque son los nombres de los que hay menos
// certeza: si Meta rechaza el creativo con ellos, el servidor reintenta sólo con la lista de arriba (`extras: false`).
const RETOQUES_ANADIDOS = ["product_extensions", "media_type_automation"];
const RETOQUES_ANADIDOS_CARRUSEL = ["carousel_to_video", "multi_photo_to_video"];

/**
 * Los retoques que se apagan en un anuncio según su formato → el `degrees_of_freedom_spec` del creativo. Con `extras`
 * (lo normal) apaga también lo que Meta añade solo (imágenes y videos que no se subieron). Pura.
 */
export function sinRetoquesDeMeta(a, { extras = true, textosIA = true } = {}) {
  const carrusel = a?.formato === "carrusel";
  const video = !carrusel && a?.medio?.tipo === "video";
  const claves = [
    ...(textosIA ? [RETOQUE_TEXTOS_IA] : []), ...RETOQUES_TEXTO, ...(video ? RETOQUES_VIDEO : RETOQUES_IMAGEN),
    ...(extras ? [...RETOQUES_ANADIDOS, ...(carrusel ? RETOQUES_ANADIDOS_CARRUSEL : [])] : []),
  ];
  return { creative_features_spec: Object.fromEntries(claves.map((k) => [k, { enroll_status: "OPT_OUT" }])) };
}

/**
 * Las UBICACIONES del conjunto: feed, historias y reels de Facebook e Instagram, y nada de WhatsApp (en sus estados y
 * canales el anuncio se ve pequeño y casi nadie compra desde ahí). Las posiciones van ESCRITAS: con sólo la plataforma,
 * el Ads Manager enseñó apagados el feed y las historias (2026-12-29). La lista es CORTA a propósito: la larga (con
 * Explorar, Marketplace, búsqueda y otras plataformas) acabó en automático en una campaña real, y Meta retiró una
 * ubicación de Explorar. Si rechaza también ésta, el servidor crea el conjunto en automático y enseña lo que dijo Meta.
 */
export const PLATAFORMAS_SIN_WHATSAPP = Object.freeze(["facebook", "instagram"]);
export const POSICIONES = Object.freeze({
  facebook_positions: Object.freeze(["feed", "story", "facebook_reels"]),
  instagram_positions: Object.freeze(["stream", "story", "reels"]),
});
/** ¿El público leído de Meta tiene encendidos el feed y las historias de Facebook y de Instagram? Pura. */
export const conFeedEHistorias = (t) => ["feed", "story"].every((x) => t?.facebook_positions?.includes?.(x)) && ["stream", "story"].every((x) => t?.instagram_positions?.includes?.(x));

/**
 * Las etiquetas de seguimiento del enlace (`url_tags`): de qué campaña y de qué anuncio vino la visita. Sólo a la web y
 * sólo si el enlace no trae ya las suyas. Van escritas (no con las variables de Meta), para que sean las mismas que se
 * ven en la revisión. Pura.
 */
export function etiquetasDelAnuncio(b, a, indice = 0) {
  const destino = destinoDe(b);
  if (destino === "whatsapp" || destino === "formulario") return "";
  const enlaces = [a?.enlace, ...(a?.tarjetas ?? []).map((t) => t?.enlace)].filter(Boolean);
  if (!enlaces.length || enlaces.some((e) => /[?&]utm_[a-z]+=/i.test(String(e)))) return "";
  const limpio = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const partes = [["utm_source", "meta"], ["utm_medium", "anuncio"], ["utm_campaign", limpio(b?.nombre)], ["utm_content", limpio(a?.nombre || `anuncio-${indice + 1}`)]];
  return partes.filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
}

/**
 * @param conRetoques  false (lo normal): apaga los retoques automáticos de Meta salvo que el borrador pida `retoques:
 *                     "meta"`. true: no manda nada de eso (el reintento del servidor si Meta lo rechaza).
 * @param soloBase     true: apaga sólo los retoques de siempre, sin «lo que Meta añade» (el primer reintento).
 * @param textoUnico   true: manda sólo el primer texto, título y descripción (el reintento si Meta rechaza varios).
 * @param sinTextosIA  true: no intenta apagar los textos que escribe la IA de Meta (el reintento si lo rechaza).
 * @param sinSaludo    true: sin el saludo de WhatsApp ni el mensaje ya escrito (el reintento si los rechaza).
 * @param sinMapa      true: en «Tu local», el botón es «Más información» con el enlace de Google Maps (el reintento si
 *                     Meta rechaza «Cómo llegar»).
 */
export function cuerpoCreativo(entrada, { paginaId, instagramId = null, miniatura = "", indice = 0, conRetoques = false, soloBase = false, textoUnico = false, sinMapa = false, sinTextosIA = false, sinSaludo = false }) {
  const b = normalizarBorrador(entrada);
  const a = b.anuncios[indice];
  const destino = destinoDe(b);
  const whatsapp = destino === "whatsapp";
  const formulario = destino === "formulario";
  // En «Tu local», sin enlace propio, el anuncio lleva al mapa: el botón «Cómo llegar» abre la ruta en el teléfono.
  const punto = destino === "local" && !a.enlace ? puntoDelLocal(b) : null;
  const mapa = punto ? enlaceDelMapa(punto) : "";
  const enlace = whatsapp ? ENLACE_WHATSAPP : formulario ? ENLACE_FORMULARIO : mapa || a.enlace;
  const botonCon = (link) => {
    if (whatsapp) return { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } };
    if (formulario) return { type: botonDeFormulario(a.boton), value: { lead_gen_form_id: String(b.formularioId), link: ENLACE_FORMULARIO } };
    if (punto && link === mapa) {
      return sinMapa ? { type: "LEARN_MORE", value: { link: mapa } }
        : { type: "GET_DIRECTIONS", value: { link: `fbgeo://${punto.lat},${punto.lng},"${String(punto.direccion || punto.nombre || "").replace(/"/g, "")}"` } };
    }
    return { type: a.boton, value: { link } };
  };
  const boton = botonCon(enlace);
  const v = variantesDe(a);
  const bienvenida = whatsapp && !sinSaludo ? paraMeta(b, a) : "";
  const chat = bienvenida ? { page_welcome_message: bienvenida } : {};
  const base = { page_id: String(paginaId), ...(instagramId ? { instagram_user_id: String(instagramId) } : {}) };
  let historia;
  if (a.formato === "carrusel") {
    historia = {
      ...base,
      link_data: {
        link: enlace, message: a.texto,
        child_attachments: a.tarjetas.map((t) => {
          const propio = !whatsapp && !formulario && t.enlace ? t.enlace : enlace;
          return {
            link: propio, image_hash: String(t.medio.hash),
            ...(t.titulo ? { name: t.titulo } : {}), ...(t.descripcion ? { description: t.descripcion } : {}),
            call_to_action: botonCon(propio),
          };
        }),
        // El orden de las tarjetas es el que se escribió (un carrusel cuenta algo: gancho, desarrollo y cierre); sólo
        // con «los retoques que Meta decida» las ordena Meta por rendimiento. Sin la tarjeta final con la foto de perfil.
        multi_share_optimized: b.retoques === "meta", multi_share_end_card: false, ...chat,
      },
    };
  } else if (a.medio.tipo === "video") {
    historia = {
      ...base,
      video_data: {
        video_id: String(a.medio.videoId), image_url: miniatura || a.medio.miniatura || "",
        message: a.texto, ...(v.titulos[0] ? { title: v.titulos[0] } : {}), ...(v.descripciones[0] ? { link_description: v.descripciones[0] } : {}), call_to_action: boton, ...chat,
      },
    };
  } else {
    historia = {
      ...base,
      link_data: {
        image_hash: String(a.medio.hash), link: enlace, message: a.texto,
        ...(v.titulos[0] ? { name: v.titulos[0] } : {}), ...(v.descripciones[0] ? { description: v.descripciones[0] } : {}), call_to_action: boton, ...chat,
      },
    };
  }
  const etiquetas = etiquetasDelAnuncio(b, a, indice);
  // Varios textos en un anuncio: el anuncio completo con su primer texto y, aparte, las opciones. Sin
  // `is_dynamic_creative` (eso es otro formato, de un anuncio por conjunto). SIN PROBAR contra Meta real: si lo
  // rechaza, el servidor sube el primero y avisa de los que no subieron.
  const opciones = v.varios && !textoUnico ? {
    optimization_type: "DEGREES_OF_FREEDOM",
    bodies: v.textos.map((text) => ({ text })),
    ...(v.titulos.length ? { titles: v.titulos.map((text) => ({ text })) } : {}),
    ...(v.descripciones.length ? { descriptions: v.descripciones.map((text) => ({ text })) } : {}),
  } : null;
  return {
    name: nombreDe(b, b.anuncios.length > 1 ? "Anuncio" : "Creativo", b.anuncios, indice), object_story_spec: json(historia),
    ...(opciones ? { asset_feed_spec: json(opciones) } : {}),
    ...(etiquetas ? { url_tags: etiquetas } : {}),
    ...(!conRetoques && b.retoques !== "meta" ? { degrees_of_freedom_spec: json(sinRetoquesDeMeta(a, { extras: !soloBase, textosIA: !sinTextosIA })) } : {}),
  };
}

/** El anuncio: un creativo dentro de un conjunto. `nombre` lo arma quien crea (conjunto × anuncio). */
export function cuerpoAnuncio(b, { conjuntoId, creativoId, nombre = "" }) {
  return {
    name: nombre || `${String(b.nombre).trim()} · Anuncio`,
    adset_id: conjuntoId,
    creative: json({ creative_id: creativoId }),
    status: ESTADO_AL_CREAR,
  };
}

/**
 * Si los conjuntos van a una campaña que ya existe y que reparte ELLA su presupuesto: { diario, total } en la moneda de
 * la cuenta (0 si no es de ese tipo); null si cada conjunto lleva el suyo. Pura.
 */
export function reparteLaCampana(b) {
  const r = b?.enCampana?.id ? b.enCampana.reparte : null;
  const diario = Number(r?.diario) || 0;
  const total = Number(r?.total) || 0;
  return diario > 0 || total > 0 ? { diario, total } : null;
}

/** «8,00 US$ al día», lo que reparte la campaña. Pura. */
export const textoReparte = (r, moneda = "USD") => (r.diario ? `${formatoMoneda(r.diario, moneda)} al día` : `${formatoMoneda(r.total, moneda)} en total`);

/** Cuánto suma el presupuesto de los conjuntos: { diario, total } (null si no hay de ese tipo, o si lo reparte la campaña). Pura. */
export function presupuestoDelBorrador(entrada) {
  const b = normalizarBorrador(entrada);
  if (reparteLaCampana(b)) return { diario: null, total: null };
  const suma = (tipo) => b.conjuntos.filter((c) => c.presupuesto?.tipo === tipo).reduce((n, c) => n + (Number(c.presupuesto?.monto) || 0), 0);
  const diario = suma("diario");
  const total = suma("total");
  return { diario: diario || null, total: total || null };
}

/**
 * Cómo se guarda lo que se arma en Anuncios → Crear. «Lanzar» sólo lo tiene quien puede lanzar (el administrador o
 * quien él dejó en Equipo), y aun así pide escribir ACTIVAR con lo que se va a gastar delante.
 */
export const MODOS_GUARDAR = Object.freeze({
  borrador: { nombre: "Borrador en el calendario", texto: "No toca Meta. Lo sigues cuando quieras, aquí o desde Claude.", boton: "Guardar el borrador" },
  pausa: { nombre: "Crear en Meta en pausa", texto: "Queda completo en el Ads Manager, sin gastar, para revisarlo o activarlo allí.", boton: "Crear en pausa" },
  lanzar: { nombre: "Lanzar ya", texto: "Se crea y se enciende: empieza a gastar en cuanto Meta apruebe los anuncios.", boton: "Lanzar" },
});

/**
 * Lo que se va a gastar al LANZAR un borrador, para el «escribe ACTIVAR»: al día, en un mes de 30 días (o hasta la
 * fecha de fin, si llega antes) y lo de los conjuntos con total. Pura: la pantalla lo enseña ANTES de crear nada.
 */
export function resumenDeLanzar(entrada, moneda = "USD") {
  const b = normalizarBorrador(entrada);
  const { diario, total } = presupuestoDelBorrador(b);
  const dias = b.fin && b.inicio ? Math.max(1, diasEntre(b.inicio, b.fin)) : null;
  const enMes = diario ? diario * Math.min(30, dias ?? 30) : 0;
  const partes = [];
  const reparte = reparteLaCampana(b);
  if (reparte) partes.push(`No suma presupuesto: comparte el de la campaña (${textoReparte(reparte, moneda)})`);
  if (diario) partes.push(`${formatoMoneda(diario, moneda)} al día`);
  if (diario) partes.push(`hasta ${formatoMoneda(enMes, moneda)} ${dias != null && dias < 30 ? `en sus ${dias} ${dias === 1 ? "día" : "días"}` : "en 30 días"}`);
  if (total) partes.push(`${formatoMoneda(total, moneda)} en total de los conjuntos con presupuesto total`);
  const cuando = !b.inicio ? `desde que se encienda${b.fin ? ` hasta el ${b.fin}` : ", sin fecha de fin"}`
    : b.fin ? `del ${b.inicio} al ${b.fin}` : `desde el ${b.inicio}, sin fecha de fin`;
  return {
    diario, total, enMes: enMes || null,
    texto: `${partes.join(" · ") || "Sin presupuesto"} · ${cuando}`,
  };
}

// ------------------------------------------------------------
// Estadísticas
// ------------------------------------------------------------

/** Los campos de /insights que se piden siempre. */
export const CAMPOS_INSIGHTS = "spend,impressions,reach,cpm,cpc,ctr,clicks,actions";

const num = (v) => (v == null || v === "" ? 0 : Number(v) || 0);

/** Los objetivos cuyo resultado, con destino WhatsApp, es la conversación empezada (y sólo eso). */
const OBJETIVOS_DE_MENSAJES = new Set(["OUTCOME_ENGAGEMENT", "OUTCOME_SALES"]);

/**
 * Los resultados de una fila de /insights según el objetivo. Con `destino: "whatsapp"`, una campaña de Interacción o
 * de Ventas cuenta SÓLO conversaciones (0 si no hay): Meta omite las acciones en cero, y sin mensajes la primera que
 * aparecía era `post_engagement` —una campaña de WhatsApp sin una conversación salía con cientos de «resultados»
 * (hallazgo 1 del 14-nov)—. Sin destino, lo de siempre (la primera acción que aparezca). Pura.
 */
export function resultadosDe(fila, objetivo, { destino = "" } = {}) {
  const odax = objetivoODAX(objetivo);
  const obj = OBJETIVOS[odax];
  if (!fila || !obj) return null;
  if (obj.alcance) return num(fila.reach);
  const acciones = Array.isArray(fila.actions) ? fila.actions : [];
  if (destino === "whatsapp" && OBJETIVOS_DE_MENSAJES.has(odax)) return num(acciones.find((x) => x.action_type === ACCION_MENSAJE)?.value);
  for (const tipo of obj.acciones) {
    const a = acciones.find((x) => x.action_type === tipo);
    if (a) return num(a.value);
  }
  return 0;
}

/**
 * Una fila de /insights como la pinta la pantalla. `objetivo` null = la cuenta entera (sin resultados). `destino`
 * (opcional) va a `resultadosDe`: con WhatsApp, sólo conversaciones.
 */
export function resumenInsights(fila, objetivo = null, { destino = "" } = {}) {
  const f = fila ?? {};
  const resultados = objetivo ? resultadosDe(f, objetivo, { destino }) : null;
  const gasto = num(f.spend);
  return {
    gasto,
    impresiones: num(f.impressions),
    alcance: num(f.reach),
    clics: num(f.clicks),
    cpm: f.cpm != null ? num(f.cpm) : null,
    cpc: f.cpc != null ? num(f.cpc) : null,
    ctr: f.ctr != null ? num(f.ctr) : null,
    resultados,
    costoPorResultado: resultados ? gasto / resultados : null,
  };
}

/** Todos los días del rango, con 0 donde Meta no devolvió fila (no gastó ese día). */
export function serieDiaria(filas = [], campo = "spend", { desde = "", hasta = "" } = {}) {
  const porDia = new Map((filas ?? []).map((f) => [f.date_start, num(f[campo])]));
  const dias = [...porDia.keys()].sort();
  const inicio = FECHA.test(desde) ? desde : dias[0];
  const fin = FECHA.test(hasta) ? hasta : dias.at(-1);
  if (!inicio || !fin) return [];
  const salida = [];
  for (let fecha = inicio; fecha <= fin && salida.length < 400; fecha = sumarDias(fecha, 1)) {
    salida.push({ fecha, valor: porDia.get(fecha) ?? 0 });
  }
  return salida;
}

/**
 * Los anuncios del mes para el informe: la cuenta entera y cada campaña
 * que gastó algo, TODAS —las creadas en la app y las del Administrador de
 * anuncios—, de mayor a menor gasto (hasta `max`). `desdeApp`: ids de las
 * campañas que se crearon aquí. Pura.
 */
export function resumenAnunciosDelMes({ cuenta, total, campanas = [], desdeApp = [] }, { max = 10 } = {}) {
  const deAqui = new Set(desdeApp.map(String));
  const lista = campanas
    .map((c) => ({
      id: String(c.id),
      nombre: c.name ?? "",
      objetivo: nombreObjetivo(c.objective),
      estado: estadoAnuncio(c.effective_status ?? c.status).texto,
      desdeApp: deAqui.has(String(c.id)),
      ...resumenInsights(c.insights, c.objective),
    }))
    .filter((c) => c.gasto > 0 || c.impresiones > 0)
    .sort((a, b) => b.gasto - a.gasto);
  return {
    cuenta: cuenta?.nombre ?? "",
    moneda: cuenta?.moneda ?? "USD",
    total: resumenInsights(total),
    campanas: lista.slice(0, max),
    otras: Math.max(0, lista.length - max),
  };
}

/** Cómo se dice el estado de algo de Meta (`effective_status`). */
export function estadoAnuncio(status) {
  const s = String(status ?? "").toUpperCase();
  if (s === "ACTIVE") return { texto: "Activa", tono: "ok" };
  if (s === "PAUSED" || s.endsWith("_PAUSED")) return { texto: s === "PAUSED" ? "En pausa" : "En pausa (por arriba)", tono: "pausa" };
  if (s === "IN_PROCESS" || s === "PENDING_REVIEW" || s === "PREAPPROVED") return { texto: "En revisión", tono: "espera" };
  if (s === "DISAPPROVED" || s === "WITH_ISSUES") return { texto: s === "DISAPPROVED" ? "Rechazada" : "Con problemas", tono: "mal" };
  if (s === "DELETED" || s === "ARCHIVED") return { texto: "Archivada", tono: "pausa" };
  if (s === "PENDING_BILLING_INFO") return { texto: "Falta el método de pago", tono: "mal" };
  return { texto: s ? s.toLowerCase() : "—", tono: "pausa" };
}

/** «10 $ al día · del 1 oct al 15 oct» para el diálogo de activar. */
export function resumenPresupuesto({ diario = null, total = null, inicio = "", fin = "", moneda = "USD" } = {}) {
  // La fecha tal como la escribe Meta, en la zona de la cuenta
  // («2026-10-15T23:59:59-0500»): pasarla a UTC la movería al día siguiente.
  const fecha = (iso) => (FECHA.test(String(iso).slice(0, 10))
    ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : "");
  const dinero = diario != null ? `${formatoMoneda(diario, moneda)} al día` : total != null ? `${formatoMoneda(total, moneda)} en total` : "Presupuesto en los conjuntos";
  const cuando = inicio && fin ? `del ${fecha(inicio)} al ${fecha(fin)}` : inicio ? `desde el ${fecha(inicio)}, sin fecha de fin` : fin ? `hasta el ${fecha(fin)}` : "sin fecha de fin";
  return `${dinero} · ${cuando}`;
}
