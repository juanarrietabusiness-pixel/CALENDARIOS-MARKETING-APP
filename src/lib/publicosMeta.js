// ============================================================
// LOS PÚBLICOS DE LA CUENTA: cuáles se crean desde aquí, su regla para Meta y su tamaño (lo puro)
//
// Un público se crea en la cuenta publicitaria y después se usa en un conjunto (o se excluye). Crear uno no gasta. Lo
// que se puede y lo que no por la API de Meta está en `PUBLICOS_META`, dicho para la persona: la pantalla y Claude lo
// enseñan tal cual, para que nadie espere lo que Meta no da (el caso más importante: quien escribió por WHATSAPP).
//
// Los nombres con los que se crean son los del plan de campañas (`PUBLICOS_CICLO`): así el plan los encuentra solo.
//
// El TAMAÑO: Meta da un rango redondeado, no un número (y nada si el público es pequeño o se está llenando). Se guarda
// lo último leído en `anuncios_clientes.publicos` (0105) y el plan decide con eso qué campañas abrir. Lo que no se sabe
// no se supone: un público que no está en la cuenta no es «cero personas», es «todavía no existe».
//
// SIN PROBAR contra Meta real: las reglas y los campos siguen su documentación.
// ============================================================

import { publicosDeLaCuentaPorId } from "./planABorrador.js";
import { PUBLICOS_CICLO } from "./planCiclo.js";

/** Con menos personas, Meta casi no muestra un anuncio a ese público. */
export const MIN_PUBLICO = 1000;
/** Lo que Meta pide como mínimo en el público del que sale uno similar, y lo que conviene. */
export const MIN_ORIGEN_SIMILAR = 100;
export const DIAS_MAX_INTERACCION = 365;
export const DIAS_MAX_WEB = 180;
/** Cuántos contactos se suben de una vez (el tope de Meta por petición). */
export const MAX_CONTACTOS = 10000;

/**
 * Los públicos, por tipo. `crear`: se crea desde aquí. `fuente`: de dónde sale ("redes": la página y el Instagram;
 * "web": el píxel; "lista"; "similar"). `dias`: los que se proponen. `noIncluye`: lo que la API no da. `idPlan`: el
 * público del plan que cubre con esos días.
 */
export const PUBLICOS_META = Object.freeze([
  { id: "interactuaron", nombre: "Interactuaron", crear: true, fuente: "redes", dias: 90, que: "Quien reaccionó, comentó, guardó, visitó el perfil o tocó un anuncio de la página o del Instagram.", idPlan: { 30: "interaccion-30", 90: "interaccion-90" },
    noIncluye: "Quien sólo vio un video: ese público se arma video por video en el Ads Manager." },
  { id: "escribieron", nombre: "Escribieron", crear: true, fuente: "redes", dias: 30, que: "Quien le escribió a la página por Messenger o al Instagram por mensaje directo.", idPlan: { 30: "mensajes-30" },
    noIncluye: "Quien escribió por WhatsApp: Meta no lo da por su API. Súbelos como lista de clientes (sus teléfonos) o créalo en el Ads Manager si tu cuenta lo ofrece." },
  { id: "visitaron", nombre: "Visitaron la web", crear: true, fuente: "web", dias: 30, que: "Quien entró a la web (con el píxel puesto).", idPlan: { 30: "visitas-30" } },
  { id: "producto", nombre: "Vieron un producto", crear: true, fuente: "web", dias: 30, que: "Quien abrió la página de un producto.", idPlan: { 30: "producto-30" } },
  { id: "carrito", nombre: "Dejaron el carrito", crear: true, fuente: "web", dias: 30, que: "Quien agregó al carrito y no compró.", idPlan: { 30: "carrito-30" } },
  { id: "pago", nombre: "Empezaron a pagar", crear: true, fuente: "web", dias: 30, que: "Quien empezó a pagar y no terminó.", idPlan: { 30: "pago-30" } },
  { id: "compradores", nombre: "Compraron", crear: true, fuente: "web", dias: 180, que: "Quien compró en la web (el píxel tiene que registrar las compras).", idPlan: { 180: "compradores-180" },
    noIncluye: "Lo que se vende por WhatsApp o en el local: eso va con la lista de clientes." },
  { id: "lista", nombre: "Lista de clientes", crear: true, fuente: "lista", dias: null, que: "Los correos y teléfonos de tus clientes. Se cifran antes de salir hacia Meta y no se guardan aquí.", idPlan: { "": "clientes" } },
  { id: "similares", nombre: "Similares", crear: true, fuente: "similar", dias: null, que: "Gente parecida a la de un público que ya existe (con 100 personas o más; mejor con más de 1.000).", idPlan: {} },
  { id: "advantage", nombre: "Advantage+", crear: false, usar: true, fuente: "conjunto", dias: null, que: "Meta busca a quién mostrarlo. No se crea: se escoge en el conjunto. Los intereses, similares y públicos que pongas van como sugerencia; el lugar, la edad mínima y las exclusiones sí se respetan.", idPlan: {} },
  { id: "original", nombre: "Público original (manual)", crear: false, usar: true, fuente: "conjunto", dias: null, que: "Exactamente quien tú digas: lugar, edad, sexo e intereses. No se crea: se escoge en el conjunto («Intereses» o «Abierto»), con Advantage+ apagado.", idPlan: {} },
]);
const TIPO = new Map(PUBLICOS_META.map((p) => [p.id, p]));
export const tipoDePublico = (id) => TIPO.get(id) ?? null;

/** El nombre con el que se crea: el del plan si es uno de los suyos; si no, el tipo y sus días. Pura. */
export function nombreDelPublico(tipo, { dias = null, detalle = "" } = {}) {
  const t = tipoDePublico(tipo);
  const delPlan = PUBLICOS_CICLO.find((p) => p.id === t?.idPlan?.[dias ?? ""])?.nombre;
  const base = delPlan ?? `${t?.nombre ?? "Público"}${dias ? ` · ${dias} días` : ""}`;
  return [base, tipo === "escribieron" ? "sin WhatsApp" : "", detalle].filter(Boolean).join(" · ").slice(0, 120);
}

/** Los días de un público, entre 1 y lo que Meta guarda de esa fuente. Pura. */
export function diasDelPublico(tipo, dias) {
  const t = tipoDePublico(tipo);
  if (!t?.dias) return null;
  const max = t.fuente === "web" ? DIAS_MAX_WEB : DIAS_MAX_INTERACCION;
  const n = Math.round(Number(dias));
  return Math.min(max, Math.max(1, n > 0 ? n : t.dias));
}

const evento = (value, operator = "eq") => ({ field: "event", operator, value });
const regla = (tipoFuente, id, dias, filtros) => ({
  event_sources: [{ id: String(id), type: tipoFuente }], retention_seconds: dias * 86400,
  filter: { operator: "and", filters: filtros },
});
const EVENTO_WEB = Object.freeze({ producto: "ViewContent", carrito: "AddToCart", pago: "InitiateCheckout", compradores: "Purchase" });

/**
 * La regla (`rule`) del público para Meta. De redes: la página y, si la hay, el Instagram. De la web: el píxel; el
 * carrito y el pago van sin quien compró. `soloEnlace`: sólo quien abrió páginas cuya dirección lleve ese texto.
 * null si falta la fuente. Pura.
 */
export function reglaDelPublico(tipo, { paginaId = "", instagramId = "", pixelId = "", dias, soloEnlace = "" } = {}) {
  const n = diasDelPublico(tipo, dias);
  const grupo = (rules) => ({ operator: "or", rules });
  if (tipo === "interactuaron" || tipo === "escribieron") {
    const [enPagina, enInstagram] = tipo === "interactuaron" ? ["page_engaged", "ig_business_profile_all"] : ["page_messaged", "ig_user_messaged_business"];
    const rules = [
      ...(paginaId ? [regla("page", paginaId, n, [evento(enPagina)])] : []),
      ...(instagramId ? [regla("ig_business", instagramId, n, [evento(enInstagram)])] : []),
    ];
    return rules.length ? { inclusions: grupo(rules) } : null;
  }
  if (!pixelId) return null;
  if (tipo === "visitaron") return { inclusions: grupo([regla("pixel", pixelId, n, [{ field: "url", operator: "i_contains", value: String(soloEnlace ?? "").trim() }])]) };
  const nombre = EVENTO_WEB[tipo];
  if (!nombre) return null;
  return {
    inclusions: grupo([regla("pixel", pixelId, n, [evento(nombre)])]),
    ...(tipo === "carrito" || tipo === "pago" ? { exclusions: grupo([regla("pixel", pixelId, n, [evento("Purchase")])]) } : {}),
  };
}

// ------------------------------------------------------------
// La lista de clientes: se cifra ANTES de salir
// ------------------------------------------------------------

/** Un correo como lo quiere Meta (sin espacios, en minúsculas) o "". Pura. */
export function correoLimpio(t) {
  const c = String(t ?? "").trim().toLowerCase();
  return /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(c) ? c : "";
}

/**
 * Un teléfono como lo quiere Meta: sólo números, con el código del país. Un número local (hasta 8 o 10 cifras) lleva el
 * `prefijo` de la empresa («507»); uno que ya lo trae (con «+» o con más cifras) se queda igual. "" si no parece uno. Pura.
 */
export function telefonoLimpio(t, prefijo = "507", largoLocal = 8) {
  const crudo = String(t ?? "").trim();
  let n = crudo.replace(/\D/g, "").replace(/^00/, "");
  const conCodigo = /^\s*(\+|00)/.test(crudo) || (n.startsWith(prefijo) && n.length > largoLocal);
  n = n.replace(/^0+/, "");
  if (!conCodigo && n.length <= largoLocal) n = `${prefijo}${n}`;
  return n.length >= 9 && n.length <= 15 ? n : "";
}

/**
 * Los contactos de un texto pegado (una persona por línea; correo y teléfono separados por coma, punto y coma o
 * tabulador, en cualquier orden) → { contactos: [{ correo, telefono }], malos }. Sin repetidos. Pura.
 */
export function contactosDe(texto, { prefijo = "507", largoLocal = 8 } = {}) {
  const vistos = new Set();
  const contactos = [];
  let malos = 0;
  for (const linea of String(texto ?? "").split(/\r?\n/)) {
    if (!linea.trim()) continue;
    const partes = linea.split(/[,;\t]/).map((p) => p.replace(/^["'\s]+|["'\s]+$/g, "")).filter(Boolean);
    const correo = partes.map(correoLimpio).find(Boolean) ?? "";
    const telefono = partes.filter((p) => !p.includes("@") && !/[a-záéíóúñ]/i.test(p)).map((p) => telefonoLimpio(p, prefijo, largoLocal)).find(Boolean) ?? "";
    if (!correo && !telefono) { malos += 1; continue; }
    const k = `${correo}|${telefono}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    contactos.push({ correo, telefono });
  }
  // La primera línea suele ser la cabecera del Excel («correo, teléfono»): no cuenta como error.
  if (malos && /corr?eo|e-?mail|tel[eé]fono|phone|nombre/i.test(String(texto ?? "").split(/\r?\n/)[0])) malos -= 1;
  return { contactos, malos };
}

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (t) => (t ? hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))) : "");
/** Los contactos cifrados, como filas [correo, teléfono] en SHA-256 (lo único que sale hacia Meta). */
export const cifrarContactos = (contactos) => Promise.all(contactos.map(async (c) => [await sha256(c.correo), await sha256(c.telefono)]));
/** ¿Es una lista de filas ya cifradas? Pura. */
export const sonFilasCifradas = (filas) => Array.isArray(filas) && filas.length > 0 && filas.every((f) => Array.isArray(f) && f.length === 2 && f.some(Boolean) && f.every((x) => x === "" || /^[0-9a-f]{64}$/.test(x)));

// ------------------------------------------------------------
// El tamaño
// ------------------------------------------------------------

const positivo = (n) => (Number(n) > 0 ? Math.round(Number(n)) : null);

/** Un público como lo da Meta → { id, nombre, tipo, similar, tamano, max, estado }. `estado`: "listo" | "chico" | "llenando" | "mal" | "". Pura. */
export function publicoDeMeta(x = {}) {
  const min = positivo(x.approximate_count_lower_bound);
  const max = positivo(x.approximate_count_upper_bound);
  const entrega = Number(x.delivery_status?.code) || 0;
  const operacion = Number(x.operation_status?.code) || 0;
  const estado = operacion === 441 ? "llenando"
    : entrega === 300 || (max !== null && max <= MIN_PUBLICO) ? "chico"
      : entrega >= 400 || (operacion >= 400 && operacion !== 441) ? "mal"
        : entrega === 200 || min !== null ? "listo" : "";
  return { id: String(x.id ?? ""), nombre: String(x.name ?? ""), tipo: x.subtype ?? "", similar: x.subtype === "LOOKALIKE", tamano: min, max, estado };
}

const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** «entre 2.000 y 2.400 personas», «menos de 1.000 personas»… Pura. */
export function tamanoDicho(p) {
  if (!p) return "";
  if (p.estado === "llenando") return "Meta lo está llenando (tarda unas horas)";
  if (p.estado === "chico") return `menos de ${miles(MIN_PUBLICO)} personas`;
  if (p.estado === "mal") return "Meta dice que no se puede usar: míralo en el Ads Manager";
  if (p.tamano && p.max && p.max !== p.tamano) return `entre ${miles(p.tamano)} y ${miles(p.max)} personas`;
  if (p.tamano) return `unas ${miles(p.tamano)} personas`;
  return "Meta no dice su tamaño";
}

/** Lo guardado de los públicos (`anuncios_clientes.publicos`), limpio: { leidoAt, publicos, fallo }. Pura. */
export function limpiarPublicosGuardados(x) {
  const d = typeof x === "string" ? (() => { try { return JSON.parse(x); } catch { return null; } })() : x;
  const lista = Array.isArray(d?.publicos) ? d.publicos : [];
  return {
    leidoAt: typeof d?.leidoAt === "string" ? d.leidoAt.slice(0, 40) : null,
    fallo: String(d?.fallo ?? "").slice(0, 300),
    publicos: lista.filter((p) => p?.id).slice(0, 200).map((p) => ({
      id: String(p.id), nombre: String(p.nombre ?? "").slice(0, 160), tipo: String(p.tipo ?? "").slice(0, 40), similar: p.similar === true,
      tamano: positivo(p.tamano), max: positivo(p.max), estado: ["listo", "chico", "llenando", "mal"].includes(p.estado) ? p.estado : "",
    })),
  };
}

/**
 * Lo que el plan sabe de cada uno de SUS públicos: null si nunca se leyeron; si no, { leidoAt, fallo, porId: { idPlan →
 * { existe, chico, tamano, max, dicho } } }. Con varios de la cuenta para el mismo (la página y el Instagram por
 * separado), es chico sólo si lo son todos. Pura.
 */
export function tamanosDelPlan(guardado) {
  const g = limpiarPublicosGuardados(guardado);
  if (!g.leidoAt) return g.fallo ? { leidoAt: null, fallo: g.fallo, porId: {} } : null;
  const porId = {};
  for (const p of PUBLICOS_CICLO) {
    const suyos = publicosDeLaCuentaPorId(p.id, g.publicos);
    const mayor = suyos.reduce((a, b) => ((b.tamano ?? 0) > (a?.tamano ?? -1) ? b : a), null);
    porId[p.id] = suyos.length
      ? { existe: true, chico: suyos.every((x) => x.estado === "chico"), tamano: mayor?.tamano ?? null, max: mayor?.max ?? null, dicho: tamanoDicho(mayor) }
      : { existe: false, chico: false, tamano: null, max: null, dicho: "todavía no existe en la cuenta" };
  }
  return { leidoAt: g.leidoAt, fallo: g.fallo, porId };
}
