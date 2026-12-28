// ============================================================
// El estudio de mercado de un cliente (puro)
//
// Lo que la agencia hacía a mano al recibir un cliente: organizar lo que
// sabe de él, estudiar su mercado y sacar las 7 maletas con las que se
// escriben las campañas y los posts. Aquí, por cliente y en tres piezas:
//
//   · el CATÁLOGO: sus productos y servicios con precio, oferta, para quién
//     y beneficios. Un precio no se inventa: sale de aquí, y va al cerebro
//     como nota de cifras, que la IA lee siempre. Con el INVENTARIO encendido
//     (por cliente, apagado por defecto) cada uno lleva además disponibilidad,
//     hasta cuándo vale la oferta y su diferenciador; apagado, eso no existe
//     para nadie: ni la pantalla lo enseña ni la IA lo lee;
//   · el ESTUDIO: lo general del mercado (rubro, competencia, de dos a cuatro
//     perfiles de comprador —cada uno por su SITUACIÓN de compra, no por su
//     edad— con los sesgos que más los mueven, sus tres deseos
//     principales, el nivel de consciencia) y, por cada producto, las 7
//     maletas del curso de campañas (público, problema, solución,
//     diferenciales, testimonios, objeciones y garantía), las objeciones con
//     su respuesta, un gancho por nivel de consciencia y los textos de anuncio.
//     Un estudio aprobado con los siete elementos de antes (cliente, dolor,
//     deseo, objeciones, alternativas, diferenciador, confianza) se LEE con
//     alias (`elementosConAlias`) sin reescribir la fila: «deseo» y
//     «alternativas» no son maletas y quedan aparte (`extra`), a la vista y en
//     la nota del cerebro;
//   · las REFERENCIAS: anuncios de la competencia que la agencia sube (la
//     captura) y la IA analiza.
//
// Los marcos son públicos: los cinco niveles de consciencia de Eugene
// Schwartz y los dieciséis deseos básicos de Steven Reiss. Lo usan la
// pantalla (EstudioMercado.jsx) y el Worker (worker/lib/mercado.js).
// ============================================================

import { MONTHS } from "../constants";
import { DESEOS_REISS, NIVELES_CONSCIENCIA, nombreDeNivel } from "./consciencia";
import { separarHashtags, juntarHashtags } from "./reglasFormato.js";
import { SESGOS, TIPOS_ARTE, limpiarSesgos, nombresDeSesgos, tipoArteDe, idSesgo, sesgoDe } from "./tiposArte.js";
import { quitarMarcas, fraseEnTexto, frasesDeNota } from "./lenguajeCliente.js";
import { LIMITES_ANUNCIO } from "./limitesAnuncio.js";

/**
 * Las 7 maletas del curso de campañas, por producto o servicio: lo que tiene que estar respondido antes de anunciar
 * (si falta una, no se lanza; src/lib/maletas.js). En el orden en que se decide una compra. `delCliente`: sólo lo puede
 * dar el cliente (no se inventa).
 */
export const ELEMENTOS_MERCADO = Object.freeze([
  { clave: "publico", titulo: "Público", ayuda: "Quién compra: edad, género, dónde vive, a qué se dedica, su poder de compra y en qué momento lo busca" },
  { clave: "problema", titulo: "Problema", ayuda: "El problema más importante por el que compraría (el principal, no una lista)" },
  { clave: "solucion", titulo: "Solución", ayuda: "Cómo este producto o servicio resuelve ESE problema" },
  { clave: "diferenciales", titulo: "Diferenciales", ayuda: "Por qué comprarle a esta marca y no a otra: lo que hace mejor y casi nadie dice (material, proceso, tiempo, experiencia)" },
  { clave: "testimonios", titulo: "Testimonios", ayuda: "Clientes reales o casos de éxito que dan confianza", delCliente: true },
  { clave: "objeciones", titulo: "Objeciones", ayuda: "Los «peros» antes de comprar: el pago, el envío, las dudas del momento de la compra" },
  { clave: "garantia", titulo: "Garantía", ayuda: "Lo que le quita el riesgo a la compra: qué cubre, por cuánto tiempo y cómo se pide", delCliente: true },
]);

/**
 * Lo que tenían los estudios de antes y no es una maleta: queda aparte en cada producto (`extra`), se ve y va en la
 * nota del cerebro (la IA lo sigue leyendo). En lo NUEVO, el deseo vive en lo general (los deseos de Reiss) y las
 * alternativas en la competencia.
 */
export const EXTRAS_MERCADO = Object.freeze([
  { clave: "deseo", titulo: "Deseo y resultado (del estudio de antes)" },
  { clave: "alternativas", titulo: "Alternativas y competencia (del estudio de antes)" },
]);

/** Los elementos de antes que pasan tal cual a una maleta. «confianza» se parte entre testimonios y garantía. */
const ALIAS_ELEMENTO = Object.freeze({ cliente: "publico", dolor: "problema", diferenciador: "diferenciales" });
const HABLA_DE_GARANTIA = /garant/i;
const HABLA_DE_CLIENTES = /testimoni|reseñ|opini|cliente|caso|estrella|valoraci|recomiend/i;

/**
 * «Prueba y confianza» de antes, partida: las frases que hablan de la garantía van a la garantía y las demás a los
 * testimonios (una que habla de las dos, a las dos). Si no nombra ninguna garantía, la garantía queda vacía. Pura.
 */
function partirConfianza(texto, max) {
  const t = largo(texto, max);
  if (!t) return { testimonios: "", garantia: "" };
  if (!HABLA_DE_GARANTIA.test(t)) return { testimonios: t, garantia: "" };
  const frases = (t.match(/[^.;!?\n]+[.;!?]*/g) ?? []).map((f) => f.trim()).filter(Boolean);
  const garantia = frases.filter((f) => HABLA_DE_GARANTIA.test(f));
  const testimonios = frases.filter((f) => !HABLA_DE_GARANTIA.test(f) || HABLA_DE_CLIENTES.test(f));
  return { testimonios: testimonios.join(" "), garantia: garantia.join(" ") };
}

/**
 * Las 7 maletas de un objeto de elementos, leyendo también los de antes por alias (cliente → público, dolor →
 * problema, diferenciador → diferenciales, confianza → testimonios y garantía). Lo escrito con la clave nueva manda.
 * Lo usan el estudio de cada producto y los planes del estratega. Pura.
 */
export function elementosConAlias(entrada, max = 1200) {
  const e = entrada && typeof entrada === "object" ? entrada : {};
  const salida = {};
  for (const el of ELEMENTOS_MERCADO) {
    const t = largo(e[el.clave], max);
    if (t) salida[el.clave] = t;
  }
  for (const [viejo, nuevo] of Object.entries(ALIAS_ELEMENTO)) {
    const t = largo(e[viejo], max);
    if (t && !salida[nuevo]) salida[nuevo] = t;
  }
  const confianza = partirConfianza(e.confianza, max);
  for (const k of ["testimonios", "garantia"]) if (confianza[k] && !salida[k]) salida[k] = confianza[k];
  return Object.fromEntries(ELEMENTOS_MERCADO.filter((el) => salida[el.clave]).map((el) => [el.clave, salida[el.clave]]));
}

export { DESEOS_REISS, NIVELES_CONSCIENCIA, nombreDeNivel };
const CLAVES_NIVEL = NIVELES_CONSCIENCIA.map((n) => n.clave);

/** Lo que admite Meta en un anuncio (lo que no se ve recortado en el feed). */
// Los topes de un anuncio viven en limitesAnuncio.js (pequeño: lo lee el panel de cada publicación por lib/pauta.js).
export { LIMITES_ANUNCIO };

export const MAX_PRODUCTOS = 30;

/**
 * La disponibilidad de un producto (sólo con el inventario encendido). `peso`: cuántas publicaciones le tocan
 * frente a los demás en la rotación del mes; `alInicio`: sólo en la primera mitad del mes (se puede acabar).
 */
export const NIVELES_STOCK = Object.freeze([
  { id: "alto", nombre: "Mucho", ayuda: "Hay de sobra: más publicaciones y puede ir en cualquier semana", peso: 3 },
  { id: "medio", nombre: "Normal", ayuda: "Lo de siempre", peso: 2 },
  { id: "bajo", nombre: "Poco", ayuda: "Se puede acabar: va en la primera mitad del mes", peso: 2, alInicio: true },
  { id: "agotado", nombre: "Agotado", ayuda: "No se anuncia hasta que vuelva", peso: 0 },
]);
const STOCK_IDS = NIVELES_STOCK.map((n) => n.id);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_MATERIAL = 20_000;
export const MAX_REFERENCIAS = 60;

const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const largo = (t, n) => String(t ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const lista = (v, n, max = 300) => (Array.isArray(v) ? v : []).map((x) => corto(x, max)).filter(Boolean).slice(0, n);

/** «Lavado de muebles» → «lavado-de-muebles». */
export function slugProducto(texto) {
  return String(texto ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "producto";
}

/** El JSON de una respuesta de la IA, aunque venga con texto o vallas alrededor. Null si no hay. */
export function jsonDe(texto) {
  const t = String(texto ?? "").replace(/```(?:json)?/gi, "");
  const ini = t.indexOf("{");
  const fin = t.lastIndexOf("}");
  if (ini === -1 || fin <= ini) return null;
  try { return JSON.parse(t.slice(ini, fin + 1)); } catch { return null; }
}

// ------------------------------------------------------------
// El catálogo
// ------------------------------------------------------------

export const MAX_FOTOS_PRODUCTO = 4;

/** Un producto o servicio, limpio. Null si no tiene nombre. */
export function limpiarProducto(p) {
  const nombre = corto(p?.nombre, 80);
  if (!nombre) return null;
  return {
    id: /^[\w-]{1,60}$/.test(String(p?.id ?? "")) ? String(p.id) : `p-${slugProducto(nombre)}`,
    nombre,
    tipo: p?.tipo === "servicio" ? "servicio" : "producto",
    // La marca del producto si NO es del cliente (lo revende): la imagen respeta su empaque y no le pone el logo propio.
    marca: corto(p?.marca, 60),
    precio: corto(p?.precio, 60),
    // El precio se guarda pero NO se publica (se da por mensaje): la IA lo sabe para no inventar otro y no lo escribe.
    precioPrivado: p?.precioPrivado === true,
    oferta: corto(p?.oferta, 160),
    paraQuien: corto(p?.paraQuien, 240),
    beneficios: largo(p?.beneficios, 700),
    // Lo que hace falta para hablar de él sin inventar: medidas, materiales, tallas, sabores, qué incluye.
    detalle: largo(p?.detalle, 1200),
    // Sólo para quien lleva la marca (costo, proveedor, margen): NUNCA llega a la IA ni a una pieza.
    notaPrivada: corto(p?.notaPrivada, 300),
    activo: p?.activo !== false,
    stock: STOCK_IDS.includes(p?.stock) ? p.stock : "",
    stockNota: corto(p?.stockNota, 120),
    ofertaHasta: FECHA.test(String(p?.ofertaHasta ?? "")) ? p.ofertaHasta : "",
    diferenciador: corto(p?.diferenciador, 240),
    // Fotos del producto (claves de R2 del cliente): el Estudio las usa de referencia para que salga el producto REAL.
    fotos: fotosDeProducto(p?.fotos),
  };
}

/** Las fotos de un producto: claves `clientes/<cliente>/…` sin `..`, sin repetir, hasta MAX_FOTOS_PRODUCTO. Pura. */
export function fotosDeProducto(fotos) {
  const salida = [];
  for (const f of Array.isArray(fotos) ? fotos : []) {
    const k = String(f ?? "");
    if (/^clientes\/[^/]+\/.+/.test(k) && !k.includes("..") && k.length <= 300 && !salida.includes(k)) salida.push(k);
    if (salida.length >= MAX_FOTOS_PRODUCTO) break;
  }
  return salida;
}

/** El catálogo guardado, limpio: sin repetidos (el id manda; uno repetido toma otro) y con tope. Pura. */
export function limpiarCatalogo(entrada) {
  const usados = new Set();
  const salida = [];
  for (const p of Array.isArray(entrada) ? entrada : []) {
    const limpio = limpiarProducto(p);
    if (!limpio) continue;
    let id = limpio.id;
    for (let i = 2; usados.has(id); i++) id = `${limpio.id}-${i}`;
    usados.add(id);
    salida.push({ ...limpio, id });
    if (salida.length >= MAX_PRODUCTOS) break;
  }
  return salida;
}

/** ¿Algún producto lleva lo del inventario (disponibilidad, fin de oferta o diferenciador)? Con eso se enciende solo. */
export const usaInventario = (catalogo) => limpiarCatalogo(catalogo).some((p) => p.stock || p.ofertaHasta || p.diferenciador);

export const productosActivos = (catalogo) => limpiarCatalogo(catalogo).filter((p) => p.activo);

/** Los productos activos que tienen fotos → [{ id, nombre, marca, fotos }] (lo que el Estudio pone de referencia). Pura. */
export const fotosDelCatalogo = (catalogo) =>
  productosActivos(catalogo).filter((p) => p.fotos.length).map((p) => ({ id: p.id, nombre: p.nombre, marca: p.marca, fotos: p.fotos }));

/** Sin el inventario encendido, lo del inventario no existe: se borra de cada producto. Pura. */
const sinInventario = (p) => ({ ...p, stock: "", stockNota: "", ofertaHasta: "", diferenciador: "" });

/**
 * Los productos que pueden salir en el plan del mes: los activos y, con el inventario encendido, sin los agotados
 * (con su disponibilidad, que usa la rotación de `asignarMatriz`). Pura.
 */
export function productosParaPlan(catalogo, inventario = false) {
  const activos = productosActivos(catalogo);
  return inventario ? activos.filter((p) => p.stock !== "agotado") : activos.map(sinInventario);
}

/** «2026-10-15» → «15 de octubre de 2026». */
export function fechaLarga(iso) {
  if (!FECHA.test(String(iso ?? ""))) return "";
  const [a, m, d] = iso.split("-").map(Number);
  return `${d} de ${String(MONTHS[m - 1] ?? "").toLowerCase()} de ${a}`;
}

/** Una línea por producto, como la lee la IA. `inventario`: con disponibilidad, vigencia de la oferta y diferenciador. */
export function lineaDeProducto(p, { inventario = false } = {}) {
  const partes = [`${p.nombre} (${p.tipo}${p.marca ? `, de la marca ${p.marca}` : ""})`];
  if (p.precio && p.precioPrivado) partes.push(`precio: ${p.precio} — PRIVADO: NO se escribe en ninguna pieza; se dice «escríbenos y te pasamos el precio»`);
  else partes.push(p.precio ? `precio: ${p.precio}` : "precio: sin definir");
  if (p.oferta) {
    const hasta = inventario && fechaLarga(p.ofertaHasta);
    partes.push(hasta ? `oferta: ${p.oferta} (válida hasta el ${hasta}; en publicaciones posteriores NO se menciona)` : `oferta: ${p.oferta}`);
  }
  if (p.paraQuien) partes.push(`para: ${p.paraQuien}`);
  if (p.beneficios) partes.push(`beneficios: ${p.beneficios.replace(/\n+/g, "; ")}`);
  if (p.detalle) partes.push(`detalle: ${p.detalle.replace(/\n+/g, "; ")}`);
  if (inventario && p.diferenciador) partes.push(`lo que lo hace distinto: ${p.diferenciador}`);
  // Sólo la escasez se le dice a la IA, y sin cifras: la nota del stock es de la agencia.
  if (inventario && p.stock === "bajo") partes.push("disponibilidad: poca (se puede decir «últimas unidades» o «cupos limitados», sin inventar cantidades)");
  return `- ${partes.join(" · ")}`;
}

/**
 * El catálogo como nota del cerebro (tipo cifras: la IA la lee SIEMPRE que escribe). Sólo lo activo; lo que no
 * está disponible no se nombra, para que nadie lo anuncie. Con el inventario encendido, lo agotado se nombra
 * aparte y con la orden de no anunciarlo: otra nota del cerebro puede hablar de él. Vacío si no hay nada. Pura.
 */
export function catalogoATexto(catalogo, { inventario = false } = {}) {
  const activos = productosActivos(catalogo);
  const vigentes = inventario ? activos.filter((p) => p.stock !== "agotado") : activos;
  const agotados = inventario ? activos.filter((p) => p.stock === "agotado") : [];
  if (!vigentes.length && !agotados.length) return "";
  return [
    "Productos y servicios vigentes. Los precios y ofertas son EXACTAMENTE estos: no se inventan otros ni se redondean.",
    "",
    ...vigentes.map((p) => lineaDeProducto(p, { inventario })),
    ...(agotados.length ? ["", `Agotados ahora (NO se anuncian ni se ofrecen hasta que vuelvan): ${agotados.map((p) => p.nombre).join(", ")}.`] : []),
  ].join("\n");
}

/**
 * El mensaje para pedirle al cliente lo que falta (WhatsApp): por producto, el precio que no está y, con el
 * inventario encendido, la disponibilidad y hasta cuándo va la oferta; luego lo que el estudio dejó por confirmar.
 * Pura.
 */
export function mensajePedirDatos({ marca = "", catalogo = [], inventario = false, estudio = null } = {}) {
  const activos = productosActivos(catalogo);
  const porProducto = [];
  for (const p of activos) {
    const falta = [];
    if (!p.precio) falta.push("precio");
    if (inventario && !p.stock) falta.push("¿cuánto hay disponible?");
    if (inventario && p.oferta && !p.ofertaHasta) falta.push(`¿la oferta «${p.oferta}» sigue? ¿hasta cuándo?`);
    if (falta.length) porProducto.push(`• ${p.nombre}: ${falta.join(" · ")}`);
  }
  const e = limpiarEstudio(estudio);
  const vistos = new Set();
  const pendientes = [...(e?.general?.faltan ?? []), ...Object.values(e?.productos ?? {}).flatMap((x) => x.faltan ?? [])]
    .filter((x) => { const k = x.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; })
    .slice(0, 8);
  return [
    `Hola${marca ? `, equipo de ${marca}` : ""}. Para preparar el contenido del mes necesitamos confirmar algunos datos:`,
    "",
    ...(porProducto.length ? ["*Productos y servicios*", ...porProducto, ""] : []),
    ...(pendientes.length ? ["*Para el contenido*", ...pendientes.map((x) => `• ${x}`), ""] : []),
    inventario
      ? "¿Hay productos nuevos, alguno agotado o promociones para este mes? Si hay alguno con mucho inventario que quieran mover, también nos sirve saberlo."
      : "¿Hay productos o servicios nuevos, o promociones para este mes?",
    "",
    "¡Gracias!",
  ].join("\n");
}

/** Lo que se le pide a la IA para proponer el catálogo desde el cerebro. Pura. */
export function pedidoDeCatalogo({ marca, rubro = "", contexto = "" }) {
  return [
    `Arma el catálogo de productos y servicios de ${marca}${rubro ? ` (${rubro})` : ""} a partir de lo que sabemos de la marca.`,
    "",
    "LO QUE SABEMOS:",
    contexto || "(Casi nada guardado todavía.)",
    "",
    "Reglas:",
    "- Sólo productos y servicios que aparezcan en lo que sabemos. No inventes ninguno.",
    "- El precio, EXACTAMENTE como está escrito (con su moneda). Si no aparece, déjalo vacío: no lo estimes.",
    "- La oferta, sólo si aparece una vigente.",
    "- «paraQuien»: a quién le sirve, en una frase. «beneficios»: los 2 a 4 principales, separados por punto y coma.",
    "- Si hay muchas variantes de lo mismo (tallas, colores), agrúpalas en un solo producto.",
    `- Como mucho ${MAX_PRODUCTOS}.`,
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    '{"productos":[{"nombre":"…","tipo":"producto|servicio","precio":"…","oferta":"…","paraQuien":"…","beneficios":"…"}]}',
  ].join("\n");
}

/** La respuesta de la IA → el catálogo propuesto. Null si no se puede leer. Pura. */
export function leerCatalogo(texto) {
  const d = jsonDe(texto);
  if (!d || !Array.isArray(d.productos)) return null;
  return limpiarCatalogo(d.productos.map((p) => ({ ...p, id: undefined, activo: true, fotos: [] })));
}

/** Junta lo propuesto con lo que había: lo que ya existía (mismo nombre) conserva su id y lo escrito a mano manda. Pura. */
export function fundirCatalogo(guardado, propuesto) {
  const antes = limpiarCatalogo(guardado);
  const porNombre = new Map(antes.map((p) => [slugProducto(p.nombre), p]));
  const nuevos = [];
  for (const p of limpiarCatalogo(propuesto)) {
    const previo = porNombre.get(slugProducto(p.nombre));
    if (previo) {
      // Lo que tenía escrito una persona gana; la IA sólo rellena lo vacío.
      const fundido = { ...previo };
      for (const k of ["precio", "oferta", "paraQuien", "beneficios", "diferenciador"]) if (!fundido[k] && p[k]) fundido[k] = p[k];
      porNombre.set(slugProducto(p.nombre), fundido);
    } else {
      nuevos.push(p);
    }
  }
  return limpiarCatalogo([...antes.map((p) => porNombre.get(slugProducto(p.nombre)) ?? p), ...nuevos]);
}

// ------------------------------------------------------------
// El estudio: lo general
// ------------------------------------------------------------

const REGLAS_COMUNES = [
  "- Español de Panamá, neutro, frases cortas y concretas. Nada de relleno ni frases de manual.",
  "- No inventes precios, ofertas, testimonios, cifras ni garantías de la marca: lo de la marca sale de LO QUE SABEMOS. Lo que no esté y haga falta, va en «faltan».",
  "- Lo que digas del mercado o de la competencia, que sea verificable. Si buscaste en internet, apunta las direcciones en «fuentes».",
  "- Nada interno de la agencia ni de la marca (costos, márgenes, proveedores).",
];

/** Cuánto de la nota «Lenguaje del cliente» viaja a un pedido del estudio (lo demás lo lee quien escribe). */
export const MAX_LENGUAJE_ESTUDIO = 2500;
/** Las intensidades del dolor de un perfil (cuánto le pesa el problema: lo que más empuja a comprar). */
export const INTENSIDADES = Object.freeze([
  { id: "alta", nombre: "Alta" },
  { id: "media", nombre: "Media" },
  { id: "baja", nombre: "Baja" },
]);
const IDS_INTENSIDAD = INTENSIDADES.map((x) => x.id);
/**
 * Cuántos perfiles de comprador lleva un estudio: de dos a cuatro. Antes eran siempre dos; un estudio guardado con dos
 * se lee igual (el tope sólo deja pasar más).
 */
export const MIN_PERFILES = 2;
export const MAX_PERFILES = 4;
/** Cuántos hallazgos del estudio llevan la frase de un cliente en que se apoyan, y lo que mide esa frase como mucho. */
export const MAX_EVIDENCIA = 8;
export const MAX_FRASE_EVIDENCIA = 240;
/**
 * De dónde sale la frase de un hallazgo. Lo pone el CÓDIGO según dónde la encontró, no la IA: «lenguaje» (una frase de
 * la nota «Lenguaje del cliente») o «material» (lo que pegó la agencia al pedir el estudio).
 */
export const FUENTES_EVIDENCIA = Object.freeze([
  { id: "lenguaje", nombre: "nota «Lenguaje del cliente»" },
  { id: "material", nombre: "material que aportó la agencia" },
]);
/** Qué clase de texto era, si el material lo dejaba claro (lo dice la IA al leerlo; sólo para lo del material). */
export const TIPOS_EVIDENCIA = Object.freeze([
  { id: "encuesta", nombre: "encuesta" },
  { id: "comentario", nombre: "comentario" },
  { id: "resena", nombre: "reseña" },
  { id: "conversacion", nombre: "conversación" },
]);
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Las referencias de la competencia YA analizadas, en pocas líneas y SIN el nombre del competidor: de ahí salen lo que
 * se repite en los anuncios del rubro y lo que nadie hace. Vacío si no hay ninguna analizada. Pura.
 */
export function resumenDeReferencias(referencias, max = 2500) {
  const lineas = limpiarReferencias(referencias).filter((r) => r.analisis).slice(0, 12).map((r) => {
    const a = r.analisis;
    const partes = [
      a.gancho && `gancho: ${a.gancho}`,
      a.angulo && `ángulo: ${a.angulo}`,
      a.formato && `formato: ${a.formato}`,
      a.tipoArte && `tipo de arte: ${tipoArteDe(a.tipoArte)?.nombre ?? a.tipoArte}`,
      a.nivel && `nivel: ${nombreDeNivel(a.nivel)}`,
      r.desde && fraseActivo(r.desde).replace(/\.$/, "").toLowerCase(),
    ].filter(Boolean);
    return `- ${r.medio === "video" ? "Video" : "Imagen"} (${r.origen === "organico" ? "orgánico" : "anuncio"}): ${partes.join("; ")}`;
  });
  const salida = [];
  let largoTotal = 0;
  for (const l of lineas) {
    if (largoTotal + l.length > max) break;
    salida.push(l);
    largoTotal += l.length + 1;
  }
  return salida.join("\n");
}

/** Lo que se le pide a la IA para el estudio general del mercado. Pura. */
export function pedidoGeneral({ marca, rubro = "", contexto = "", catalogo = [], material = "", conWeb = false, pais = "Panamá", referencias = [], lenguaje = "" }) {
  const activos = productosActivos(catalogo);
  const deLaCompetencia = resumenDeReferencias(referencias);
  const hayVoz = Boolean(String(material ?? "").trim() || String(lenguaje ?? "").trim());
  return [
    `Eres estratega de marketing de una agencia en ${pais}. Haz el estudio de mercado de ${marca}${rubro ? ` (${rubro})` : ""}: su rubro, su competencia y a quién le vende, para escribir sus campañas, anuncios y posts.`,
    conWeb
      ? `Tienes búsqueda en internet: úsala para conocer el rubro en ${pais}, los competidores principales (nombre, qué ofrecen, cómo comunican) y lo que dicen los clientes (reseñas, foros). Haz pocas búsquedas y bien elegidas.`
      : "No tienes búsqueda en internet: trabaja con lo que sabemos y con tu conocimiento del rubro, y di en «faltan» lo que habría que verificar.",
    "",
    "LO QUE SABEMOS DE LA MARCA:",
    contexto || "(Casi nada guardado todavía.)",
    "",
    activos.length ? `SUS PRODUCTOS Y SERVICIOS:\n${activos.map(lineaDeProducto).join("\n")}` : "SUS PRODUCTOS Y SERVICIOS: (sin catálogo todavía)",
    ...(material ? ["", "MATERIAL QUE APORTA LA AGENCIA (reseñas, conversaciones, comentarios; es voz real del cliente, úsala):", largo(material, MAX_MATERIAL)] : []),
    ...(lenguaje ? ["", "LO QUE DICEN SUS CLIENTES (frases exactas de la nota «Lenguaje del cliente»; úsalas para pensar como ellos):", largo(lenguaje, MAX_LENGUAJE_ESTUDIO)] : []),
    ...(deLaCompetencia ? ["", "ANUNCIOS Y VIDEOS DE LA COMPETENCIA YA ANALIZADOS (de aquí sale lo que se repite en el rubro):", deLaCompetencia] : []),
    "",
    "Reglas:",
    ...REGLAS_COMUNES,
    "- Piensa como el cliente, no como un vendedor: lo que le pasa, lo que siente y cómo lo diría él.",
    `- «perfiles»: de ${MIN_PERFILES} a ${MAX_PERFILES} personas compradoras, sólo las que de verdad sean distintas (ante la duda, menos). A cada una la define su SITUACIÓN DE COMPRA, no su edad, su sexo ni cuánto gana: qué le pasó o qué momento vive para ponerse a buscar esto AHORA, y qué intentó antes. Dos personas de la misma edad que compran por motivos distintos son dos perfiles; dos edades con el mismo motivo, uno solo.`,
    "- De cada perfil: «nombre», dos o tres palabras que digan su situación (no un dato demográfico); «quien», la situación que lo lleva a comprar y por qué ahora (la edad o el oficio, sólo si cambian el motivo); «probo», qué probó antes para resolverlo y por qué no le bastó (si no se sabe, vacío: no lo inventes); «trabajo», el trabajo que le encarga al producto, como lo diría él («quiero… para…»); y la «intensidad» de su dolor: alta, media o baja.",
    `- «sesgos» de cada perfil: de 3 a 5 de estos, los que más lo mueven a decidir (escritos con su id): ${SESGOS.map((x) => `${x.id} (${x.ayuda.split(":")[0].toLowerCase()})`).join("; ")}.`,
    `- «deseos»: los TRES deseos que más mueven la compra, elegidos de esta lista (escritos igual): ${DESEOS_REISS.join(", ")}. Con el porqué en una frase.`,
    `- «nivel»: el nivel de consciencia dominante del mercado, uno de: ${CLAVES_NIVEL.join(", ")}.`,
    "- «competidores»: de 3 a 6, con lo que hacen bien y su punto débil.",
    "- «problemas»: «externos», hasta 3 situaciones que SE VEN (lo que le pasa); «internos», hasta 3 cosas que SIENTE (frustración, miedo, vergüenza, cansancio); «principal», EL problema que más empuja a comprar, en una frase.",
    "- «necesidad»: «cree», lo que el cliente cree que necesita (como lo pediría él); «real», lo que de verdad necesita para resolverlo.",
    "- «transformacion»: cómo está «antes» y cómo queda «despues», concreto y sin exagerar.",
    "- «justificacion»: cómo justifica la compra ante sí mismo o ante otros (pareja, socio, familia), en una frase.",
    "- «cansados»: hasta 4 mensajes gastados del rubro que el cliente ya no se cree o está cansado de ver.",
    "- «competenciaIndirecta»: hasta 4 OTRAS FORMAS de resolver el mismo problema (hacerlo uno mismo, otro tipo de producto o servicio), cada una con por qué la escogen. Formas, no marcas.",
    "- «anunciosDelRubro»: lo que se repite en los anuncios del rubro (hasta 4 «angulos», 4 «formatos» y 4 «mensajes») y lo que casi nadie hace («nadie»: ángulos o formatos libres, la oportunidad). Sin nombrar marcas. Sácalo de los anuncios ya analizados de arriba y de lo que encuentres buscando; si no tienes de dónde, déjalo vacío y dilo en «faltan».",
    // La frase de cada hallazgo sólo se pide si hay de dónde copiarla: sin material ni nota de lenguaje, no hay evidencia.
    ...(hayVoz ? [`- «evidencia»: hasta ${MAX_EVIDENCIA} hallazgos de este estudio (un dolor, una duda, por qué compran, qué probaron antes) que se apoyen en algo que dijo un cliente. De cada uno: «hallazgo», lo que afirmas en pocas palabras; «frase», UNA frase COPIADA letra por letra del MATERIAL o de LO QUE DICEN SUS CLIENTES de arriba, sin arreglarla ni resumirla; y «tipo»: encuesta, comentario, reseña o conversación, sólo si el material lo deja claro (si no, vacío). El sistema comprueba cada frase y descarta la que no esté arriba tal cual: si no hay de dónde copiar, deja la lista vacía.`] : []),
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    `{"rubro":"…","resumen":"el panorama del mercado en 4 a 6 frases","competidores":[{"nombre":"…","queHacen":"…","fuerte":"…","debil":"…","enlace":"…"}],"perfiles":[{"nombre":"…","quien":"…","probo":"…","dolor":"…","aspiracion":"…","trabajo":"…","intensidad":"alta|media|baja","sesgos":["…"]}],"deseos":[{"deseo":"…","porque":"…"}],"nivel":{"dominante":"…","porque":"…"},"problemas":{"externos":["…"],"internos":["…"],"principal":"…"},"necesidad":{"cree":"…","real":"…"},"transformacion":{"antes":"…","despues":"…"},"justificacion":"…","cansados":["…"],"competenciaIndirecta":[{"alternativa":"…","porque":"…"}],"anunciosDelRubro":{"angulos":["…"],"formatos":["…"],"mensajes":["…"],"nadie":["…"]},"propuestaValor":"…","diferenciadores":["…"],"tendencias":["…"],"oportunidades":["…"],${hayVoz ? '"evidencia":[{"hallazgo":"…","frase":"…","tipo":"…"}],' : ""}"faltan":["…"],"fuentes":["https://…"]}`,
  ].join("\n");
}

/** Los campos de `anunciosDelRubro`, en orden (la nota, el documento y la pantalla). */
export const PARTES_ANUNCIOS_RUBRO = Object.freeze([
  { clave: "angulos", titulo: "Ángulos que se repiten" },
  { clave: "formatos", titulo: "Formatos que más se usan" },
  { clave: "mensajes", titulo: "Mensajes que se repiten" },
  { clave: "nadie", titulo: "Lo que casi nadie hace (la oportunidad)" },
]);

/**
 * Lo general que llegó con la investigación del curso (problemas por fuera y por dentro, lo que cree que necesita, la
 * transformación, cómo justifica la compra, lo que está cansado de ver, la competencia indirecta y los anuncios del
 * rubro). Todo OPCIONAL: sólo vuelve lo que trae algo, así un estudio de antes sale igual que entraba. Pura.
 */
function profundoDeGeneral(d) {
  const salida = {};
  const externos = lista(d.problemas?.externos, 3, 200);
  const internos = lista(d.problemas?.internos, 3, 200);
  const principal = corto(d.problemas?.principal, 240);
  if (externos.length || internos.length || principal) salida.problemas = { externos, internos, principal };
  const cree = corto(d.necesidad?.cree, 300);
  const real = corto(d.necesidad?.real, 300);
  if (cree || real) salida.necesidad = { cree, real };
  const antes = corto(d.transformacion?.antes, 300);
  const despues = corto(d.transformacion?.despues, 300);
  if (antes || despues) salida.transformacion = { antes, despues };
  const justificacion = corto(d.justificacion, 300);
  if (justificacion) salida.justificacion = justificacion;
  const cansados = lista(d.cansados, 4, 200);
  if (cansados.length) salida.cansados = cansados;
  const indirecta = (Array.isArray(d.competenciaIndirecta) ? d.competenciaIndirecta : [])
    .map((x) => ({ alternativa: corto(x?.alternativa, 100), porque: corto(x?.porque, 240) })).filter((x) => x.alternativa).slice(0, 4);
  if (indirecta.length) salida.competenciaIndirecta = indirecta;
  const rubro = Object.fromEntries(PARTES_ANUNCIOS_RUBRO.map((x) => [x.clave, lista(d.anunciosDelRubro?.[x.clave], 4, 200)]));
  if (Object.values(rubro).some((x) => x.length)) salida.anunciosDelRubro = rubro;
  return salida;
}

/** Un perfil de comprador, limpio. `trabajo`, `intensidad` y `probo` (lo que probó antes) sólo si vienen (uno de antes no los trae). */
function limpiarPerfil(p) {
  const perfil = {
    nombre: corto(p?.nombre, 60), quien: corto(p?.quien, 300), dolor: corto(p?.dolor, 300), aspiracion: corto(p?.aspiracion, 300),
    // Los sesgos que más lo mueven (tiposArte.js): un estudio de antes no los trae y queda vacío.
    sesgos: limpiarSesgos(p?.sesgos),
  };
  const trabajo = corto(p?.trabajo, 240);
  if (trabajo) perfil.trabajo = trabajo;
  if (IDS_INTENSIDAD.includes(p?.intensidad)) perfil.intensidad = p.intensidad;
  const probo = corto(p?.probo, 240);
  if (probo) perfil.probo = probo;
  return perfil;
}

/**
 * La evidencia YA comprobada, limpia: [{ hallazgo, frase, fuente, tipo? }]. Sólo pasa la que trae su `fuente` (la pone
 * `evidenciaComprobada` al encontrar la frase): lo que escribe la IA sin comprobar no la trae y se queda fuera. Pura.
 */
function limpiarEvidencia(lista) {
  const fuentes = FUENTES_EVIDENCIA.map((f) => f.id);
  const tipos = TIPOS_EVIDENCIA.map((t) => t.id);
  const vistas = new Set();
  return (Array.isArray(lista) ? lista : []).flatMap((x) => {
    const hallazgo = corto(x?.hallazgo, 160);
    const frase = corto(x?.frase, MAX_FRASE_EVIDENCIA);
    if (!hallazgo || !frase || !fuentes.includes(x?.fuente) || vistas.has(frase)) return [];
    vistas.add(frase);
    return [{ hallazgo, frase, fuente: x.fuente, ...(x.fuente === "material" && tipos.includes(x?.tipo) ? { tipo: x.tipo } : {}) }];
  }).slice(0, MAX_EVIDENCIA);
}

/**
 * Lo que la IA dio como evidencia, COMPROBADO: cada frase tiene que estar tal cual (sin contar mayúsculas, tildes,
 * comillas ni espacios de más) en una frase de la nota «Lenguaje del cliente» o en el material que aportó la agencia.
 * La que no está se descarta: una frase de cliente no se inventa. Lo que queda es el texto ORIGINAL de donde salió (la
 * frase entera de la nota, o el trozo del material), y
 * su `fuente` la pone el código según dónde la encontró. El `tipo` (encuesta, comentario, reseña, conversación) es lo
 * que la IA leyó en el material: sólo se guarda para lo del material y si es uno de la lista.
 * → [{ hallazgo, frase, fuente, tipo? }]. Pura.
 */
export function evidenciaComprobada(lista, { material = "", lenguaje = "" } = {}) {
  const deLaNota = frasesDeNota(lenguaje).map((f) => f.texto);
  const pegado = String(material ?? "");
  const salida = [];
  for (const x of Array.isArray(lista) ? lista : []) {
    const frase = corto(x?.frase, MAX_FRASE_EVIDENCIA);
    // Una o dos palabras («el precio») están en cualquier texto: no prueban nada.
    if (frase.split(" ").length < 3 || frase.length < 12) continue;
    let original = null;
    // De la nota queda su frase ENTERA (con sus signos): es la que guardó la agencia como dicha por un cliente.
    for (const f of deLaNota) { if (fraseEnTexto(frase, f)) { original = f; break; } }
    const fuente = original ? "lenguaje" : "material";
    if (!original) original = fraseEnTexto(frase, pegado);
    if (!original) continue;
    const tipo = TIPOS_EVIDENCIA.find((t) => t.id === sinTildes(x?.tipo))?.id ?? "";
    salida.push({ hallazgo: x?.hallazgo, frase: original, fuente, tipo });
  }
  return limpiarEvidencia(salida);
}

/**
 * La evidencia de un borrador corregido a mano: sólo la que YA estaba comprobada en el estudio guardado (misma frase).
 * Quien corrige puede quitar un hallazgo o cambiar lo que afirma, pero la frase y de dónde salió son las guardadas: por
 * esa puerta (la pantalla, o Claude por el conector) no entra una frase de cliente que el código no encontró.
 * → [{ hallazgo, frase, fuente, tipo? }]. Pura.
 */
export function evidenciaConservada(nueva, guardada) {
  const antes = new Map(limpiarEvidencia(guardada).map((x) => [x.frase, x]));
  return limpiarEvidencia((Array.isArray(nueva) ? nueva : []).flatMap((x) => {
    const suya = antes.get(corto(x?.frase, MAX_FRASE_EVIDENCIA));
    return suya ? [{ ...suya, hallazgo: corto(x?.hallazgo, 160) || suya.hallazgo }] : [];
  }));
}

const enlaceValido = (u) => (/^https?:\/\/[^\s"<>]+$/i.test(String(u ?? "").trim()) ? String(u).trim().slice(0, 300) : "");

/** Lo general, limpio. Null si no trae lo mínimo (un resumen o un perfil). Pura. */
export function limpiarGeneral(d) {
  if (!d || typeof d !== "object") return null;
  const general = {
    rubro: corto(d.rubro, 120),
    resumen: largo(d.resumen, 1500),
    competidores: (Array.isArray(d.competidores) ? d.competidores : []).map((c) => ({
      nombre: corto(c?.nombre, 80), queHacen: corto(c?.queHacen, 300), fuerte: corto(c?.fuerte, 240), debil: corto(c?.debil, 240), enlace: enlaceValido(c?.enlace),
    })).filter((c) => c.nombre).slice(0, 8),
    perfiles: (Array.isArray(d.perfiles) ? d.perfiles : []).map(limpiarPerfil).filter((p) => p.nombre).slice(0, MAX_PERFILES),
    deseos: (Array.isArray(d.deseos) ? d.deseos : []).map((x) => ({
      deseo: DESEOS_REISS.find((r) => r.toLowerCase() === String(x?.deseo ?? "").trim().toLowerCase()) ?? "", porque: corto(x?.porque, 300),
    })).filter((x) => x.deseo).filter((x, i, a) => a.findIndex((y) => y.deseo === x.deseo) === i).slice(0, 3),
    nivel: {
      dominante: CLAVES_NIVEL.includes(d.nivel?.dominante) ? d.nivel.dominante : "",
      porque: corto(d.nivel?.porque, 300),
    },
    propuestaValor: corto(d.propuestaValor, 400),
    diferenciadores: lista(d.diferenciadores, 6),
    tendencias: lista(d.tendencias, 6),
    oportunidades: lista(d.oportunidades, 6),
    faltan: lista(d.faltan, 8),
    fuentes: (Array.isArray(d.fuentes) ? d.fuentes : []).map(enlaceValido).filter(Boolean).filter((u, i, a) => a.indexOf(u) === i).slice(0, 15),
    ...profundoDeGeneral(d),
  };
  // La frase de cliente en que se apoya cada hallazgo (opcional: sólo la ya comprobada; un estudio de antes no la trae).
  const evidencia = limpiarEvidencia(d.evidencia);
  if (evidencia.length) general.evidencia = evidencia;
  return general.resumen || general.perfiles.length ? general : null;
}

/**
 * La respuesta de la IA → lo general. Null si no se puede leer. La evidencia que escribió la IA NO pasa tal cual: sólo
 * queda la frase que está de verdad en `material` (lo que pegó la agencia) o en `lenguaje` (la nota «Lenguaje del
 * cliente»), los mismos textos que se le dieron en el pedido. Sin ellos, no queda ninguna. Pura.
 */
export function leerGeneral(texto, { material = "", lenguaje = "" } = {}) {
  const d = jsonDe(texto);
  const general = limpiarGeneral(d);
  if (!general) return null;
  const evidencia = evidenciaComprobada(d?.evidencia, { material, lenguaje });
  if (evidencia.length) general.evidencia = evidencia;
  else delete general.evidencia;
  return general;
}

/** Un texto cortado a `n` caracteres en una palabra, con «…» (lo que viaja en el resumen no crece sin control). */
function breve(t, n) {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const c = s.slice(0, n - 1);
  const e = c.lastIndexOf(" ");
  return `${(e > n * 0.6 ? c.slice(0, e) : c).replace(/[\s,;:.]+$/, "")}…`;
}

/**
 * Lo profundo del estudio general en líneas CORTAS (cada una con su tope), para el resumen que leen cada producto, el
 * kit y las demás llamadas: el problema principal, lo que cree que necesita frente a lo que necesita, la
 * transformación, cómo justifica la compra, lo gastado y lo que nadie hace. Sin nombres de la competencia. Pura.
 */
function resumenProfundo(g) {
  const marcas = g.competidores.map((c) => c.nombre);
  const p = g.problemas;
  const lineas = [
    p && (p.principal || p.externos.length || p.internos.length) && `Problema principal: ${breve([
      p.principal,
      p.externos.length && `por fuera: ${p.externos.join("; ")}`,
      p.internos.length && `por dentro: ${p.internos.join("; ")}`,
    ].filter(Boolean).join(" · "), 280)}`,
    g.necesidad && `Cree que necesita: ${breve(g.necesidad.cree || "—", 110)} · necesita de verdad: ${breve(g.necesidad.real || "—", 110)}`,
    g.transformacion && `Transformación: ${breve(g.transformacion.antes || "—", 110)} → ${breve(g.transformacion.despues || "—", 110)}`,
    g.justificacion && `Cómo justifica la compra: ${breve(g.justificacion, 160)}`,
    g.cansados?.length && `Está cansado de ver: ${breve(g.cansados.join("; "), 200)}`,
    g.competenciaIndirecta?.length && `Otras formas de resolverlo: ${breve(g.competenciaIndirecta.map((x) => x.alternativa).join("; "), 160)}`,
    g.anunciosDelRubro?.nadie?.length && `En los anuncios del rubro casi nadie: ${breve(g.anunciosDelRubro.nadie.join("; "), 200)}`,
  ];
  return lineas.filter(Boolean).map((l) => quitarMarcas(l, marcas));
}

/** Lo general en pocas líneas, para lo que se le pide después (cada producto, el kit, la referencia). Pura. */
export function resumenGeneral(general) {
  const g = limpiarGeneral(general);
  if (!g) return "";
  return [
    g.rubro && `Rubro: ${g.rubro}`,
    g.propuestaValor && `Propuesta de valor: ${g.propuestaValor}`,
    g.perfiles.length && `Perfiles de comprador: ${g.perfiles.map((p) => `${p.nombre} (${p.quien}; le duele: ${p.dolor}${p.intensidad ? ` [${p.intensidad}]` : ""}; quiere: ${p.aspiracion}${p.probo ? `; antes probó: ${breve(p.probo, 120)}` : ""}${p.trabajo ? `; lo contrata para: ${breve(p.trabajo, 120)}` : ""}${p.sesgos.length ? `; lo mueve: ${nombresDeSesgos(p.sesgos).toLowerCase()}` : ""})`).join(" | ")}`,
    g.deseos.length && `Deseos que mueven la compra: ${g.deseos.map((d) => `${d.deseo} (${d.porque})`).join("; ")}`,
    g.nivel.dominante && `Nivel de consciencia dominante: ${nombreDeNivel(g.nivel.dominante)}`,
    ...resumenProfundo(g),
    g.diferenciadores.length && `Diferenciadores: ${g.diferenciadores.join("; ")}`,
    g.competidores.length && `Competencia: ${g.competidores.map((c) => c.nombre).join(", ")}`,
  ].filter(Boolean).join("\n");
}

// ------------------------------------------------------------
// El estudio: cada producto o servicio
// ------------------------------------------------------------

/**
 * La regla de los ÁNGULOS DE VENTA, la misma en el estudio de un producto y en «Proponer ángulos». Con palabras
 * propias (investigación del curso). En anuncios no se afirma nada personal de quien lee (decisión de la agencia).
 * (Una función y no una constante: `MAX_ANGULOS` y `CAMPOS_ANGULO` se definen más abajo.)
 */
export function reglaAngulos() {
  return [
    `- «angulos»: de 3 a ${MAX_ANGULOS} ÁNGULOS DE VENTA distintos y complementarios: cada uno, una razón DIFERENTE para comprar (un beneficio, una objeción que se desarma, una aspiración, un mito que se cae), que se pueda probar en anuncios por separado. Nada de dos ángulos que digan lo mismo con otras palabras.`,
    "- De cada ángulo: «nombre» (corto, como titular interno), «problemaExterno» (lo que se ve), «dolor» (lo que siente), «solucion» (cómo lo resuelve ESTE producto), «diferencial» (lo que lo distingue en ese ángulo), «garantia» (SÓLO una garantía o prueba real de lo que sabemos; si no hay, vacío y pídela en «faltan»), «objecion» (la que responde y cómo), «falsaCreencia» (el mito que desarma) y «publico»: «frio» si sirve a quien aún no conoce la marca, «tibio» si es para quien ya interactuó.",
    "- «ganchos» de cada ángulo: de 2 a 5, como hablaría el cliente (sus palabras, no las de un vendedor), que se entiendan en 3 segundos. Sin cifras ni resultados inventados, sin miedo ni sensacionalismo, y nada que afirme algo personal de quien lee («¿Sufres de…?», «tu piel…»): se cuenta como una situación o como lo dicen otros clientes.",
  ].join("\n");
}

/** El molde JSON de los ángulos (para los pedidos). */
const moldeAngulos = () => `"angulos":[{"nombre":"…",${CAMPOS_ANGULO.map((c) => `"${c.clave}":"…"`).join(",")},"ganchos":["…"],"publico":"frio|tibio"}]`;

/** Lo que se le pide a la IA para un producto o servicio. Pura. */
export function pedidoDeProducto({ marca, producto, general = null, contexto = "", material = "", conWeb = false, lenguaje = "" }) {
  const p = limpiarProducto(producto);
  const resumen = resumenGeneral(general);
  return [
    `Eres estratega de marketing y copywriter de respuesta directa. Estudia ${p.tipo === "servicio" ? "el servicio" : "el producto"} «${p.nombre}» de ${marca} para escribir sus anuncios y sus posts.`,
    conWeb
      ? "Tienes búsqueda en internet: úsala, con pocas búsquedas, para ver cómo lo venden otros y qué objeciones y reseñas tiene este tipo de producto."
      : "No tienes búsqueda en internet: trabaja con lo que sabemos y con tu conocimiento del rubro.",
    "",
    `EL ${p.tipo === "servicio" ? "SERVICIO" : "PRODUCTO"}:`,
    lineaDeProducto(p),
    ...(resumen ? ["", "EL ESTUDIO GENERAL DEL MERCADO:", resumen] : []),
    "",
    "LO QUE SABEMOS DE LA MARCA:",
    contexto || "(Casi nada guardado todavía.)",
    ...(material ? ["", "MATERIAL QUE APORTA LA AGENCIA (voz real del cliente):", largo(material, MAX_MATERIAL)] : []),
    ...(lenguaje ? ["", "LO QUE DICEN SUS CLIENTES (frases exactas de la nota «Lenguaje del cliente»: úsalas en los ganchos):", largo(lenguaje, MAX_LENGUAJE_ESTUDIO)] : []),
    "",
    "Reglas:",
    ...REGLAS_COMUNES,
    `- «elementos»: las 7 maletas, de 2 a 4 frases cada una, concretas (con las palabras del cliente, nada de «calidad» o «buen servicio» a secas): ${ELEMENTOS_MERCADO.map((e) => `${e.clave} (${e.ayuda.toLowerCase()})`).join("; ")}.`,
    "- La solución responde al MISMO problema. Testimonios y garantía, SÓLO los que estén en lo que sabemos o en el material: si no hay, déjalos vacíos y pídelos en «faltan» (son del cliente: no se inventan, y sin ellos no se anuncia).",
    "- «pruebas»: SOLO garantías, testimonios o datos que estén en lo que sabemos o en el material. Si no hay, vacío y dilo en «faltan».",
    "- «ganchos»: una frase de gancho para un anuncio por nivel de consciencia. Inconsciente y problema, por el DOLOR (lo que quiere evitar); solución, producto y decisión, por la GANANCIA (lo que logra). Empieza con un verbo o una pregunta, nunca con el nombre de la marca. Concretos.",
    `- «anuncio»: los textos de un anuncio de Meta: título (hasta ${LIMITES_ANUNCIO.titulo} caracteres), texto principal (hasta ${LIMITES_ANUNCIO.textoPrincipal}, que enganche en la primera línea) y descripción (hasta ${LIMITES_ANUNCIO.descripcion}). Con el precio sólo si está en el catálogo.`,
    reglaAngulos(),
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    `{"elementos":{${ELEMENTOS_MERCADO.map((e) => `"${e.clave}":"…"`).join(",")}},"objeciones":[{"objecion":"…","respuesta":"…"}],"pruebas":["…"],"ganchos":{${CLAVES_NIVEL.map((c) => `"${c}":"…"`).join(",")}},"anuncio":{"titulo":"…","textoPrincipal":"…","descripcion":"…"},${moldeAngulos()},"faltan":["…"],"fuentes":["https://…"]}`,
  ].join("\n");
}

/**
 * «Proponer ángulos» para un producto que YA tiene su estudio (aprobado sin ángulos, de antes de que existieran): una
 * llamada barata, sin búsqueda web, con lo que ya dice el estudio delante. Pura.
 * @param estudioProducto  el estudio del producto (sus maletas, objeciones, pruebas y ganchos)
 */
export function pedidoDeAngulos({ marca, producto, general = null, estudioProducto = null, contexto = "", lenguaje = "" }) {
  const p = limpiarProducto(producto);
  const resumen = resumenGeneral(general);
  const suyo = notaDeProducto(estudioProducto, p, { angulos: false });
  return [
    `Eres estratega de respuesta directa. Propón los ángulos de venta de ${p.tipo === "servicio" ? "el servicio" : "el producto"} «${p.nombre}» de ${marca} a partir de su estudio de mercado, que ya está hecho y revisado.`,
    "",
    `EL ${p.tipo === "servicio" ? "SERVICIO" : "PRODUCTO"}:`,
    lineaDeProducto(p),
    ...(resumen ? ["", "EL ESTUDIO GENERAL DEL MERCADO:", resumen] : []),
    ...(suyo ? ["", "SU ESTUDIO (las 7 maletas, las objeciones y las pruebas reales):", largo(suyo, 6000)] : []),
    ...(lenguaje ? ["", "LO QUE DICEN SUS CLIENTES (frases exactas: úsalas en los ganchos):", largo(lenguaje, MAX_LENGUAJE_ESTUDIO)] : []),
    ...(contexto ? ["", "LO QUE SABEMOS DE LA MARCA:", largo(contexto, 6000)] : []),
    "",
    "Reglas:",
    ...REGLAS_COMUNES,
    "- Las garantías y las pruebas, SÓLO las que dice su estudio o lo que sabemos. Lo que haga falta y no esté, en «faltan».",
    reglaAngulos(),
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    `{${moldeAngulos()},"faltan":["…"]}`,
  ].join("\n");
}

/** ¿El estudio del producto tiene alguna garantía o prueba real? (si no, un ángulo no puede traer una). Pura. */
const tienePrueba = (e) => Boolean(e?.elementos?.garantia || e?.elementos?.testimonios || (Array.isArray(e?.pruebas) && e.pruebas.length));

/**
 * Lo que propone la IA, con una guarda que pone el CÓDIGO: si el estudio del producto no tiene ni garantía, ni
 * testimonios, ni pruebas, la «garantía» de cada ángulo es inventada y se quita (y se pide en «faltan»). Sólo en lo que
 * llega de la IA: lo que escribe una persona en el borrador no se toca. Pura.
 */
export function sinGarantiaInventada(angulos, estudioProducto) {
  const lista = limpiarAngulos(angulos);
  if (tienePrueba(estudioProducto)) return { angulos: lista, quitadas: 0 };
  let quitadas = 0;
  const limpios = lista.map((a) => {
    if (!a.garantia) return a;
    quitadas++;
    const { garantia: _g, ...resto } = a;
    return resto;
  });
  return { angulos: limpios, quitadas };
}

const FALTA_PRUEBA = "Una garantía o una prueba real (testimonios, reseñas) para los ángulos";

/** La respuesta de «Proponer ángulos» → { angulos, faltan } (con la guarda de la garantía). Null si no trae ninguno. Pura. */
export function leerAngulos(texto, { estudioProducto = null } = {}) {
  const d = jsonDe(texto);
  if (!d || typeof d !== "object") return null;
  const { angulos, quitadas } = sinGarantiaInventada(d.angulos, estudioProducto);
  if (!angulos.length) return null;
  const faltan = lista(d.faltan, 8);
  return { angulos, faltan: quitadas && !faltan.includes(FALTA_PRUEBA) ? [...faltan.slice(0, 7), FALTA_PRUEBA] : faltan };
}

/** El estudio de un producto, limpio. Null si no trae los elementos. Pura. */
export function limpiarDeProducto(d, { nombre = "" } = {}) {
  if (!d || typeof d !== "object") return null;
  // Las 7 maletas; un estudio de antes trae los siete elementos viejos y se lee por alias.
  const elementos = elementosConAlias(d.elementos);
  if (Object.keys(elementos).length < 3) return null;
  // Lo de antes que no es una maleta (deseo, alternativas): aparte, para que no se pierda.
  const extra = {};
  for (const x of EXTRAS_MERCADO) {
    const t = largo(d.extra?.[x.clave] ?? d.elementos?.[x.clave], 1200);
    if (t) extra[x.clave] = t;
  }
  const ganchos = {};
  for (const c of CLAVES_NIVEL) {
    const t = corto(d.ganchos?.[c], 220);
    if (t) ganchos[c] = t;
  }
  return {
    nombre: corto(d.nombre || nombre, 80),
    elementos,
    ...(Object.keys(extra).length ? { extra } : {}),
    objeciones: (Array.isArray(d.objeciones) ? d.objeciones : []).map((o) => ({ objecion: corto(o?.objecion, 200), respuesta: corto(o?.respuesta, 400) })).filter((o) => o.objecion && o.respuesta).slice(0, 8),
    pruebas: lista(d.pruebas, 8),
    ganchos,
    anuncio: {
      titulo: corto(d.anuncio?.titulo, LIMITES_ANUNCIO.titulo),
      textoPrincipal: largo(d.anuncio?.textoPrincipal, LIMITES_ANUNCIO.textoPrincipal),
      descripcion: corto(d.anuncio?.descripcion, LIMITES_ANUNCIO.descripcion),
    },
    faltan: lista(d.faltan, 8),
    fuentes: (Array.isArray(d.fuentes) ? d.fuentes : []).map(enlaceValido).filter(Boolean).slice(0, 10),
    ...(limpiarAngulos(d.angulos).length ? { angulos: limpiarAngulos(d.angulos) } : {}),
  };
}

// ------------------------------------------------------------
// Los ÁNGULOS DE VENTA de un producto (investigación del curso, con palabras propias)
//
// Un ángulo es UNA forma de contar por qué comprar: un problema concreto, cómo se siente, cómo lo resuelve el
// producto y lo que lo distingue, con la objeción y la creencia falsa que hay que desarmar. Un producto lleva de 3 a
// 5, distintos entre sí, para probarlos en anuncios y contenido y aprender cuál vende. Viven en
// `estudio.productos[id].angulos` (un estudio de antes no los trae: lista vacía). La garantía, SÓLO la real.
// ------------------------------------------------------------

export const MAX_ANGULOS = 5;

/** Los campos de un ángulo, en orden (la pantalla y la nota del cerebro los enseñan así). */
export const CAMPOS_ANGULO = Object.freeze([
  { clave: "problemaExterno", nombre: "Problema (lo que se ve)", max: 300 },
  { clave: "dolor", nombre: "Lo que siente (el problema por dentro)", max: 300 },
  { clave: "solucion", nombre: "Cómo lo resuelve", max: 300 },
  { clave: "diferencial", nombre: "Lo que lo distingue", max: 300 },
  { clave: "garantia", nombre: "Garantía o prueba (sólo la real)", max: 300 },
  { clave: "objecion", nombre: "La objeción que hay que responder", max: 300 },
  { clave: "falsaCreencia", nombre: "La creencia falsa (el mito)", max: 300 },
]);

/** A quién le habla mejor un ángulo: a quien no conoce la marca (frío) o a quien ya interactuó (tibio). */
export const PUBLICOS_ANGULO = Object.freeze(["frio", "tibio"]);

/**
 * Los ángulos de un producto, limpios: nombre obligatorio, id estable (el slug del nombre, sin repetir), los campos
 * de `CAMPOS_ANGULO`, hasta 5 ganchos y `publico` («frio», «tibio» o vacío). Lo que no es, fuera. Pura.
 */
export function limpiarAngulos(entrada) {
  const vistos = new Set();
  const salida = [];
  for (const a of Array.isArray(entrada) ? entrada : []) {
    if (!a || typeof a !== "object") continue;
    const nombre = corto(a.nombre, 80);
    if (!nombre) continue;
    let id = /^[\w-]{1,60}$/.test(String(a.id ?? "")) ? String(a.id) : slugProducto(nombre) || "angulo";
    for (let n = 2; vistos.has(id); n++) id = `${slugProducto(nombre) || "angulo"}-${n}`;
    vistos.add(id);
    const angulo = { id, nombre };
    for (const c of CAMPOS_ANGULO) {
      const t = corto(a[c.clave], c.max);
      if (t) angulo[c.clave] = t;
    }
    angulo.ganchos = lista(a.ganchos, 5, 220);
    if (PUBLICOS_ANGULO.includes(a.publico)) angulo.publico = a.publico;
    salida.push(angulo);
    if (salida.length >= MAX_ANGULOS) break;
  }
  return salida;
}

/** Los ángulos de un producto del estudio (aprobado o borrador), o []. Pura. */
export const angulosDeProducto = (estudio, productoId) =>
  limpiarAngulos(estudio?.productos?.[productoId]?.angulos);

/** El ángulo por su id dentro de un producto, o null. Pura. */
export const anguloDe = (estudio, productoId, anguloId) =>
  angulosDeProducto(estudio, productoId).find((a) => a.id === anguloId) ?? null;

/**
 * El estudio con los ángulos de UN producto puestos (y lo que falta sumado sin repetir), como BORRADOR: sin
 * `aprobadoAt`, para revisarlo y aprobarlo como siempre. Null si ese producto no tiene estudio. Pura.
 */
export function estudioConAngulos(estudio, productoId, { angulos = [], faltan = [] } = {}) {
  const e = limpiarEstudio(estudio);
  const p = e?.productos?.[productoId];
  if (!p) return null;
  const { aprobadoAt: _aprobado, ...borrador } = e;
  const ya = new Set(p.faltan.map((x) => x.toLowerCase()));
  const juntas = [...p.faltan, ...lista(faltan, 8).filter((x) => !ya.has(x.toLowerCase()))].slice(0, 8);
  return limpiarEstudio({ ...borrador, productos: { ...e.productos, [productoId]: { ...p, angulos, faltan: juntas } } });
}

/** Un ángulo en una línea (lo que lee la IA que escribe con él). Pura. */
export function lineaDeAngulo(angulo) {
  const a = limpiarAngulos([angulo])[0];
  if (!a) return "";
  const partes = CAMPOS_ANGULO.filter((c) => a[c.clave]).map((c) => `${c.nombre.toLowerCase()}: ${a[c.clave]}`);
  return `«${a.nombre}»${partes.length ? ` — ${partes.join("; ")}` : ""}`;
}

/**
 * La respuesta de la IA → el estudio de un producto. Null si no se puede leer. Los ángulos pasan por la guarda de la
 * garantía (`sinGarantiaInventada`): sin ninguna prueba real en el estudio, la de un ángulo es inventada. Pura.
 */
export function leerDeProducto(texto, opciones) {
  const e = limpiarDeProducto(jsonDe(texto), opciones);
  if (!e?.angulos) return e;
  const { angulos, quitadas } = sinGarantiaInventada(e.angulos, e);
  const faltan = quitadas && !e.faltan.includes(FALTA_PRUEBA) ? [...e.faltan.slice(0, 7), FALTA_PRUEBA] : e.faltan;
  return { ...e, angulos, faltan };
}

// ------------------------------------------------------------
// El estudio entero: guardar, revisar, convertirlo en notas y en documento
// ------------------------------------------------------------

/** El estudio (aprobado o borrador), limpio. Pura. */
export function limpiarEstudio(e) {
  if (!e || typeof e !== "object") return null;
  const productos = {};
  for (const [id, p] of Object.entries(e.productos ?? {})) {
    if (!/^[\w-]{1,60}$/.test(id)) continue;
    const limpio = limpiarDeProducto(p, { nombre: p?.nombre });
    if (limpio) productos[id] = limpio;
  }
  const general = limpiarGeneral(e.general);
  if (!general && !Object.keys(productos).length) return null;
  return {
    general,
    productos,
    conWeb: Boolean(e.conWeb),
    hechoAt: typeof e.hechoAt === "string" ? e.hechoAt.slice(0, 40) : null,
    ...(typeof e.aprobadoAt === "string" ? { aprobadoAt: e.aprobadoAt.slice(0, 40) } : {}),
  };
}

/** Qué falta para tener el estudio completo: lo general y un estudio por cada producto activo. Pura. */
export function pasosDelEstudio(catalogo, borrador) {
  const b = limpiarEstudio(borrador);
  const pasos = [{ clave: "general", nombre: "El mercado en general", hecho: Boolean(b?.general) }];
  for (const p of productosActivos(catalogo)) pasos.push({ clave: p.id, nombre: p.nombre, hecho: Boolean(b?.productos?.[p.id]) });
  return pasos;
}

const parrafos = (titulo, items) => (items?.length ? [`## ${titulo}`, ...items.map((x) => `- ${x}`), ""] : []);

/** De dónde salió la frase de un hallazgo, como se dice: «reseña · material que aportó la agencia». Pura. */
export function textoDeFuente(x) {
  const fuente = FUENTES_EVIDENCIA.find((f) => f.id === x?.fuente)?.nombre ?? "";
  const tipo = TIPOS_EVIDENCIA.find((t) => t.id === x?.tipo)?.nombre ?? "";
  return [tipo, fuente].filter(Boolean).join(" · ");
}

/** Lo general como nota del cerebro (markdown). Pura. */
export function notaGeneral(general, { marca = "" } = {}) {
  const g = limpiarGeneral(general);
  if (!g) return "";
  return [
    `# Estudio de mercado${marca ? ` de ${marca}` : ""}`,
    "",
    ...(g.rubro ? [`Rubro: ${g.rubro}`, ""] : []),
    ...(g.resumen ? ["## Panorama", g.resumen, ""] : []),
    ...(g.propuestaValor ? ["## Propuesta de valor", g.propuestaValor, ""] : []),
    ...(g.perfiles.length ? ["## Perfiles de comprador", ...g.perfiles.map((p) => `- **${p.nombre}**: ${p.quien}. Le duele: ${p.dolor}${p.intensidad ? ` (intensidad ${p.intensidad})` : ""}. Quiere: ${p.aspiracion}.${p.probo ? ` Antes probó: ${p.probo}.` : ""}${p.trabajo ? ` Lo contrata para: ${p.trabajo}.` : ""}${p.sesgos.length ? ` Lo mueve: ${nombresDeSesgos(p.sesgos).toLowerCase()}.` : ""}`), ""] : []),
    ...(g.deseos.length ? ["## Deseos que mueven la compra", ...g.deseos.map((d) => `- **${d.deseo}**: ${d.porque}`), ""] : []),
    ...(g.nivel.dominante ? ["## Nivel de consciencia dominante", `${nombreDeNivel(g.nivel.dominante)}${g.nivel.porque ? `: ${g.nivel.porque}` : ""}`, ""] : []),
    ...notaProfunda(g),
    ...(g.evidencia?.length ? ["## En qué se apoya (frases de sus clientes)", ...g.evidencia.map((x) => `- ${x.hallazgo}: «${x.frase}» (${textoDeFuente(x)})`), ""] : []),
    ...parrafos("Diferenciadores", g.diferenciadores),
    ...parrafos("Tendencias", g.tendencias),
    ...parrafos("Oportunidades", g.oportunidades),
    ...parrafos("Falta por confirmar", g.faltan),
  ].join("\n").trim();
}

/**
 * Lo profundo del estudio general en la nota del cerebro. La nota NO es interna (la leen los textos que se publican):
 * los nombres de la competencia se cambian por «otra marca» aunque la IA los haya escrito. Pura.
 */
function notaProfunda(g) {
  const sinMarcas = (lineas) => lineas.map((l) => quitarMarcas(l, g.competidores.map((c) => c.nombre)));
  const p = g.problemas;
  return sinMarcas([
    ...(p ? [
      "## El problema",
      ...(p.principal ? [`El principal: ${p.principal}`] : []),
      ...p.externos.map((x) => `- Lo que se ve: ${x}`),
      ...p.internos.map((x) => `- Lo que siente: ${x}`),
      "",
    ] : []),
    ...(g.necesidad ? [
      "## Lo que cree que necesita y lo que necesita de verdad",
      ...(g.necesidad.cree ? [`- Cree que necesita: ${g.necesidad.cree}`] : []),
      ...(g.necesidad.real ? [`- Necesita de verdad: ${g.necesidad.real}`] : []),
      "",
    ] : []),
    ...(g.transformacion ? [
      "## La transformación",
      ...(g.transformacion.antes ? [`- Antes: ${g.transformacion.antes}`] : []),
      ...(g.transformacion.despues ? [`- Después: ${g.transformacion.despues}`] : []),
      "",
    ] : []),
    ...(g.justificacion ? ["## Cómo justifica la compra", g.justificacion, ""] : []),
    ...parrafos("Lo que está cansado de ver", g.cansados),
    ...(g.competenciaIndirecta?.length ? ["## Otras formas de resolverlo (competencia indirecta)", ...g.competenciaIndirecta.map((x) => `- **${x.alternativa}**${x.porque ? `: ${x.porque}` : ""}`), ""] : []),
    ...(g.anunciosDelRubro ? [
      "## Los anuncios del rubro",
      ...PARTES_ANUNCIOS_RUBRO.filter((x) => g.anunciosDelRubro[x.clave].length).map((x) => `- ${x.titulo}: ${g.anunciosDelRubro[x.clave].join("; ")}`),
      "",
    ] : []),
  ]);
}

/**
 * La competencia, en su propia nota. Va aparte e INTERNA a propósito: la ve el equipo y el asistente, pero no entra
 * en lo que se escribe para publicar, donde nombrar a la competencia sería un error. Pura.
 */
export function notaCompetencia(general) {
  const g = limpiarGeneral(general);
  if (!g?.competidores.length) return "";
  return [
    "# Competencia",
    "",
    ...g.competidores.map((c) => `- **${c.nombre}**: ${c.queHacen}${c.fuerte ? ` Fuerte: ${c.fuerte}.` : ""}${c.debil ? ` Débil: ${c.debil}.` : ""}${c.enlace ? ` (${c.enlace})` : ""}`),
  ].join("\n").trim();
}

const NOMBRE_PUBLICO = { frio: "para quien no conoce la marca", tibio: "para quien ya interactuó" };

/** Los ángulos de un producto en Markdown (la nota del cerebro y el documento de Drive). Vacío si no hay. Pura. */
export function angulosATexto(angulos) {
  const lista = limpiarAngulos(angulos);
  if (!lista.length) return [];
  return [
    "## Ángulos de venta",
    "",
    ...lista.flatMap((a) => [
      `### ${a.nombre}${a.publico ? ` (${NOMBRE_PUBLICO[a.publico]})` : ""}`,
      ...CAMPOS_ANGULO.filter((c) => a[c.clave]).map((c) => `- ${c.nombre}: ${a[c.clave]}`),
      ...(a.ganchos.length ? [`- Ganchos: ${a.ganchos.map((g) => `«${g}»`).join(" · ")}`] : []),
      "",
    ]),
  ];
}

/**
 * El estudio de un producto como nota del cerebro (markdown). `angulos: false` la deja sin los ángulos (lo que se le da
 * a «Proponer ángulos», y quien ya los pone aparte, como el motor de ideas). Pura.
 */
export function notaDeProducto(estudioProducto, producto, { angulos = true } = {}) {
  const e = limpiarDeProducto(estudioProducto, { nombre: producto?.nombre });
  if (!e) return "";
  const p = limpiarProducto(producto) ?? { nombre: e.nombre, tipo: "producto" };
  return [
    `# Estudio: ${p.nombre}`,
    "",
    lineaDeProducto(p).slice(2),
    "",
    ...ELEMENTOS_MERCADO.filter((x) => e.elementos[x.clave]).flatMap((x) => [`## ${x.titulo}`, e.elementos[x.clave], ""]),
    ...EXTRAS_MERCADO.filter((x) => e.extra?.[x.clave]).flatMap((x) => [`## ${x.titulo}`, e.extra[x.clave], ""]),
    ...(e.objeciones.length ? ["## Objeciones y cómo responderlas", ...e.objeciones.map((o) => `- «${o.objecion}» → ${o.respuesta}`), ""] : []),
    ...parrafos("Pruebas reales", e.pruebas),
    ...(Object.keys(e.ganchos).length ? ["## Ganchos por nivel de consciencia", ...NIVELES_CONSCIENCIA.filter((n) => e.ganchos[n.clave]).map((n) => `- ${n.nombre}: ${e.ganchos[n.clave]}`), ""] : []),
    ...(e.anuncio.titulo || e.anuncio.textoPrincipal ? [
      "## Textos de anuncio",
      ...[["Título", e.anuncio.titulo], ["Texto principal", e.anuncio.textoPrincipal], ["Descripción", e.anuncio.descripcion]]
        .filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`),
      "",
    ] : []),
    ...(angulos ? angulosATexto(e.angulos) : []),
    ...parrafos("Falta por confirmar", e.faltan),
  ].join("\n").trim();
}

/**
 * Las notas del cerebro de un estudio: una general, la competencia (interna) y una por producto (el catálogo da los
 * nombres y precios). Pura.
 */
export function notasDelEstudio(estudio, catalogo, { marca = "" } = {}) {
  const e = limpiarEstudio(estudio);
  if (!e) return [];
  const notas = [];
  const general = notaGeneral(e.general, { marca });
  if (general) notas.push({ ruta: "estudio-de-mercado", titulo: "Estudio de mercado", texto: general, interna: false });
  const competencia = notaCompetencia(e.general);
  if (competencia) notas.push({ ruta: "estudio-competencia", titulo: "Estudio de mercado: competencia", texto: competencia, interna: true });
  const porId = new Map(limpiarCatalogo(catalogo).map((p) => [p.id, p]));
  for (const [id, est] of Object.entries(e.productos)) {
    const producto = porId.get(id) ?? { nombre: est.nombre, tipo: "producto" };
    const texto = notaDeProducto(est, producto);
    if (texto) notas.push({ ruta: `estudio-${slugProducto(producto.nombre)}`, titulo: `Estudio: ${producto.nombre}`, texto, interna: false });
  }
  return notas;
}

const escapar = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Markdown sencillo (##, -, **) → HTML, para el documento de Drive. Pura. */
function markdownAHtml(md) {
  const salida = [];
  let enLista = false;
  const cerrar = () => { if (enLista) { salida.push("</ul>"); enLista = false; } };
  const enLinea = (t) => escapar(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  for (const linea of String(md ?? "").split("\n")) {
    if (/^# /.test(linea)) { cerrar(); salida.push(`<h1>${enLinea(linea.slice(2))}</h1>`); }
    else if (/^## /.test(linea)) { cerrar(); salida.push(`<h2>${enLinea(linea.slice(3))}</h2>`); }
    else if (/^### /.test(linea)) { cerrar(); salida.push(`<h3>${enLinea(linea.slice(4))}</h3>`); }
    else if (/^- /.test(linea)) { if (!enLista) { salida.push("<ul>"); enLista = true; } salida.push(`<li>${enLinea(linea.slice(2))}</li>`); }
    else if (linea.trim()) { cerrar(); salida.push(`<p>${enLinea(linea)}</p>`); }
    else cerrar();
  }
  cerrar();
  return salida.join("\n");
}

/** El estudio entero como HTML, que Drive convierte en un documento de Google. Pura. */
export function estudioADocumento(estudio, catalogo, { marca = "", fecha = new Date() } = {}) {
  const e = limpiarEstudio(estudio);
  const f = new Date(fecha);
  const cuando = `${f.getDate()} de ${MONTHS[f.getMonth()].toLowerCase()} de ${f.getFullYear()}`;
  const notas = notasDelEstudio(e, catalogo, { marca });
  const catalogoTexto = catalogoATexto(catalogo);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapar(`Estudio de mercado — ${marca}`)}</title></head><body>
<p><em>Juancito Ads · ${escapar(cuando)}${e?.conWeb ? " · con búsqueda en internet" : ""}</em></p>
${notas.map((n) => markdownAHtml(n.texto)).join("\n<hr>\n")}
${catalogoTexto ? `<hr>\n<h2>Catálogo</h2>\n${markdownAHtml(catalogoTexto)}` : ""}
${e?.general?.fuentes?.length ? `<h2>Fuentes</h2><ul>${e.general.fuentes.map((u) => `<li><a href="${escapar(u)}">${escapar(u)}</a></li>`).join("")}</ul>` : ""}
</body></html>`;
}

// ------------------------------------------------------------
// Del estudio al Estudio (imágenes) y al kit de marca
// ------------------------------------------------------------

/**
 * Los ángulos de anuncio que salen del estudio, para escoger en el Estudio: uno por producto y nivel con gancho.
 * → [{ id, productoId, producto, precio, oferta, nivel, nombreNivel, gancho }]. Pura.
 */
export function angulosDeAnuncio(estudio, catalogo) {
  const e = limpiarEstudio(estudio);
  if (!e) return [];
  const salida = [];
  for (const p of productosActivos(catalogo)) {
    const est = e.productos[p.id];
    if (!est) continue;
    for (const n of NIVELES_CONSCIENCIA) {
      const gancho = est.ganchos[n.clave];
      if (gancho) salida.push({ id: `${p.id}:${n.clave}`, productoId: p.id, producto: p.nombre, precio: p.precio, oferta: p.oferta, nivel: n.clave, nombreNivel: n.nombre, gancho });
    }
  }
  return salida;
}

/** La idea para el Estudio a partir de un ángulo: el gancho como texto de la pieza y el precio tal cual. Pura. */
export function ideaDesdeAngulo(angulo) {
  if (!angulo) return "";
  const partes = [`Anuncio de ${angulo.producto}.`, `Texto principal en la pieza: «${angulo.gancho}».`];
  if (angulo.precio) partes.push(`Precio visible, escrito exactamente así: ${angulo.precio}.`);
  if (angulo.oferta) partes.push(`Oferta: ${angulo.oferta}.`);
  return partes.join(" ");
}

/** Lo que el kit de marca necesita saber del estudio para escribir el preset de anuncio. Pura. */
export function estudioParaElKit(estudio) {
  const e = limpiarEstudio(estudio);
  if (!e?.general) return "";
  return `ESTUDIO DE MERCADO (para el tono y el mensaje de los anuncios):\n${resumenGeneral(e.general)}`;
}

// ------------------------------------------------------------
// Las referencias de la competencia
// ------------------------------------------------------------

/** Cuántos días lleva activo un anuncio (desde `desde`, AAAA-MM-DD). Null si no se sabe. Pura. */
export function diasActivo(desde, hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(desde ?? ""))) return null;
  const d = Math.floor((new Date(hoy).getTime() - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
  return d >= 0 ? d : null;
}

/** «Lleva 3 meses activo»: cuanto más tiempo, más probable que le esté funcionando a quien lo paga. Pura. */
export function fraseActivo(desde, hoy = new Date()) {
  const d = diasActivo(desde, hoy);
  if (d === null) return "";
  if (d < 14) return `Lleva ${d === 1 ? "1 día" : `${d} días`} activo: aún no dice mucho.`;
  if (d < 60) return `Lleva ${Math.round(d / 7)} semanas activo.`;
  return `Lleva ${Math.round(d / 30)} meses activo: es probable que le esté funcionando.`;
}

/** Lo que se le pide a la IA al mirar el anuncio de un competidor (la imagen va aparte). Pura. */
export function pedidoDeReferencia({ marca, competidor = "", desde = "", nota = "", estudio = null }) {
  const resumen = resumenGeneral(limpiarEstudio(estudio)?.general);
  return [
    `Esta imagen es un anuncio de la competencia${competidor ? ` (${competidor})` : ""} de ${marca}. Analízalo como estratega de respuesta directa, para aprender de él sin copiarlo.`,
    desde ? `Está activo desde ${desde}. ${fraseActivo(desde)}` : "",
    nota ? `Nota de la agencia: ${corto(nota, 400)}` : "",
    ...(resumen ? ["", `LO QUE SABEMOS DEL MERCADO DE ${marca.toUpperCase()}:`, resumen] : []),
    "",
    "Antes de nada, las preguntas de siempre ante un anuncio que funciona: qué PROBLEMA ataca, a qué NIVEL de consciencia le habla, qué TIPO DE ARTE es, qué SESGO usa para mover a decidir, qué OFERTA da (lo que recibe quien compra) y qué LLAMADO hace (qué le pide hacer). Y lo que todos repiten y lo que nadie dice, que es donde la marca puede diferenciarse.",
    `Responde SOLO con JSON, sin texto alrededor. «nivel» es uno de: ${CLAVES_NIVEL.join(", ")}. «deseo», uno de: ${DESEOS_REISS.join(", ")}. «tipoArte», uno de: ${TIPOS_ARTE.map((t) => `${t.id} (${t.nombre})`).join(", ")}. «sesgo», uno de: ${SESGOS.map((x) => `${x.id} (${x.nombre})`).join(", ")} (vacío si no usa ninguno).`,
    '{"gancho":"el gancho, tal cual o resumido","problema":"el problema que ataca, en una frase","angulo":"el ángulo (dolor, ganancia, prueba social, urgencia…)","oferta":"la oferta: lo que recibe quien compra (precio, regalo, garantía, condición), o vacío si no hay","llamado":"el llamado a la acción: qué le pide hacer (escribir, comprar, agendar…)","formato":"cómo está hecho (foto, gráfico, texto encima, antes/después…)","tipoArte":"…","sesgo":"…","nivel":"…","deseo":"…","porQueFunciona":"en 2 o 3 frases","ideaParaNosotros":"cómo adaptar lo que funciona para ' + marca.replace(/"/g, "") + ', sin copiar, en 2 o 3 frases"}',
  ].filter((x) => x !== "").join("\n");
}

/**
 * Lo que se le pide a Gemini al VER un video de la competencia (anuncio u orgánico): lo mismo que a una captura
 * y además su ESTRUCTURA, tramo a tramo, que es lo que se reutiliza para escribir guiones con la misma forma. Pura.
 */
export function pedidoDeReferenciaVideo({ marca, competidor = "", desde = "", nota = "", estudio = null, origen = "anuncio" }) {
  const base = pedidoDeReferencia({ marca, competidor, desde, nota, estudio })
    .replace(/^Esta imagen es un anuncio de la competencia/, `Este video es ${origen === "organico" ? "contenido orgánico (no pagado)" : "un anuncio"} de la competencia`);
  return [
    base.replace(/\{"gancho"[\s\S]*$/, "").trimEnd(),
    "Mira el video ENTERO (imagen y audio). Además de lo anterior, saca su ESTRUCTURA tramo a tramo con los segundos reales: qué se ve y qué se dice o se lee en cada momento. Sé fiel a lo que hay: no inventes nada que no se vea o no se oiga. Responde en español.",
    '{"gancho":"…","problema":"…","angulo":"…","oferta":"…","llamado":"…","formato":"…","tipoArte":"…","sesgo":"…","nivel":"…","deseo":"…","porQueFunciona":"…","ideaParaNosotros":"…","estructura":{"duracion":12,"tramos":[{"desde":0,"hasta":2,"que":"qué pasa (el gancho)"}],"textoPantalla":"los textos que aparecen","sonido":"voz, música o sonido","camara":"planos y movimientos","ritmo":"cortes por segundo, lento o rápido"}}',
  ].join("\n");
}

/** La estructura de un video de referencia, limpia. Null si no trae tramos. Pura. */
export function limpiarEstructura(e) {
  if (!e || typeof e !== "object") return null;
  const num = (v, max = 600) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 10) / 10, max) : null; };
  const tramos = (Array.isArray(e.tramos) ? e.tramos : [])
    .map((t) => ({ desde: num(t?.desde), hasta: num(t?.hasta), que: corto(t?.que, 300) }))
    .filter((t) => t.que && t.desde !== null && t.hasta !== null && t.hasta >= t.desde)
    .slice(0, 12);
  if (!tramos.length) return null;
  return {
    duracion: num(e.duracion) ?? tramos.at(-1).hasta,
    tramos,
    textoPantalla: corto(e.textoPantalla, 300),
    sonido: corto(e.sonido, 200),
    camara: corto(e.camara, 200),
    ritmo: corto(e.ritmo, 120),
  };
}

/** «0–2 s: … · 2–6 s: …» y lo demás, corto: lo que viaja a un guion para que siga la misma forma. Pura. */
export function estructuraATexto(estructura, max = 900) {
  const e = limpiarEstructura(estructura);
  if (!e) return "";
  return [
    `${e.duracion ? `Dura ${e.duracion} s. ` : ""}${e.tramos.map((t) => `${t.desde}–${t.hasta} s: ${t.que}`).join(" · ")}`,
    e.camara && `Cámara: ${e.camara}`,
    e.ritmo && `Ritmo: ${e.ritmo}`,
    e.textoPantalla && `Texto en pantalla: ${e.textoPantalla}`,
    e.sonido && `Sonido: ${e.sonido}`,
  ].filter(Boolean).join(". ").slice(0, max);
}

/** El análisis de una referencia, limpio. Null si no se puede leer. Pura. */
export function leerReferencia(texto) {
  const d = jsonDe(texto);
  if (!d || typeof d !== "object") return null;
  const estructura = limpiarEstructura(d.estructura);
  const r = {
    gancho: corto(d.gancho, 240),
    angulo: corto(d.angulo, 160),
    oferta: corto(d.oferta, 200),
    formato: corto(d.formato, 200),
    nivel: CLAVES_NIVEL.includes(d.nivel) ? d.nivel : "",
    deseo: DESEOS_REISS.find((x) => x.toLowerCase() === String(d.deseo ?? "").trim().toLowerCase()) ?? "",
    porQueFunciona: corto(d.porQueFunciona, 600),
    ideaParaNosotros: corto(d.ideaParaNosotros, 600),
    ...(estructura ? { estructura } : {}),
  };
  // Las preguntas del curso ante un anuncio (entrega 8): sólo si vienen, y sólo ids que existen. Un análisis de antes
  // no las trae y se ve igual que siempre.
  const problema = corto(d.problema, 240);
  const llamado = corto(d.llamado, 160);
  const tipoArte = tipoArteDe(d.tipoArte)?.id ?? TIPOS_ARTE.find((t) => t.nombre.toLowerCase() === String(d.tipoArte ?? "").trim().toLowerCase())?.id ?? "";
  const sesgo = idSesgo(d.sesgo);
  if (problema) r.problema = problema;
  if (llamado) r.llamado = llamado;
  if (tipoArte) r.tipoArte = tipoArte;
  if (sesgo) r.sesgo = sesgo;
  return r.gancho || r.porQueFunciona ? r : null;
}

/**
 * Las preguntas del curso sobre un anuncio analizado, como chips de la pantalla: qué problema ataca, el nivel, el tipo
 * de arte, el sesgo, la oferta y el llamado → [{ clave, etiqueta, valor }] (sólo lo que el análisis trae). Pura.
 */
export function chipsDeAnalisis(analisis) {
  const a = analisis && typeof analisis === "object" ? analisis : {};
  return [
    ["problema", "Problema", a.problema],
    ["nivel", "Nivel", nombreDeNivel(a.nivel)],
    ["tipoArte", "Tipo de arte", tipoArteDe(a.tipoArte)?.nombre],
    ["sesgo", "Sesgo", sesgoDe(a.sesgo)?.nombre],
    ["oferta", "Oferta", a.oferta],
    ["llamado", "Llamado", a.llamado],
  ].filter(([, , v]) => v).map(([clave, etiqueta, valor]) => ({ clave, etiqueta, valor: String(valor) }));
}

/** Una referencia guardada, limpia. Pura. */
export function limpiarReferencia(r) {
  if (!r || typeof r !== "object" || !/^[\w-]{1,60}$/.test(String(r.id ?? ""))) return null;
  return {
    id: String(r.id),
    archivoId: /^[\w-]{1,80}$/.test(String(r.archivoId ?? "")) ? String(r.archivoId) : "",
    clave: typeof r.clave === "string" && /^clientes\/[^/]+\/.+/.test(r.clave) && !r.clave.includes("..") ? r.clave : "",
    competidor: corto(r.competidor, 80),
    // Un video (anuncio u orgánico de TikTok, Reels…) o una captura; anuncio u orgánico; para qué tipo de contenido sirve.
    medio: r.medio === "video" ? "video" : "imagen",
    origen: r.origen === "organico" ? "organico" : "anuncio",
    pilar: /^[a-z]{1,20}$/.test(String(r.pilar ?? "")) ? r.pilar : "",
    enlace: enlaceValido(r.enlace),
    desde: /^\d{4}-\d{2}-\d{2}$/.test(String(r.desde ?? "")) ? r.desde : "",
    nota: corto(r.nota, 400),
    analisis: r.analisis ? (leerReferencia(JSON.stringify(r.analisis)) ?? null) : null,
    notaId: /^[\w-]{1,80}$/.test(String(r.notaId ?? "")) ? String(r.notaId) : "",
    creadaAt: typeof r.creadaAt === "string" ? r.creadaAt.slice(0, 40) : "",
  };
}

export const limpiarReferencias = (lista) =>
  (Array.isArray(lista) ? lista : []).map(limpiarReferencia).filter(Boolean).slice(0, MAX_REFERENCIAS);

/** Una referencia como nota del cerebro. Pura. */
export function notaDeReferencia(referencia) {
  const r = limpiarReferencia(referencia);
  if (!r) return "";
  const a = r.analisis;
  return [
    `# Referencia de la competencia${r.competidor ? `: ${r.competidor}` : ""}`,
    "",
    `${r.medio === "video" ? "Video" : "Imagen"} · ${r.origen === "organico" ? "contenido orgánico" : "anuncio"}`,
    r.desde ? `Activo desde ${r.desde}. ${fraseActivo(r.desde)}` : "",
    r.enlace ? `Enlace: ${r.enlace}` : "",
    r.nota ? `Nota: ${r.nota}` : "",
    ...(a ? [
      "",
      a.gancho && `- Gancho: ${a.gancho}`,
      a.problema && `- Problema que ataca: ${a.problema}`,
      a.angulo && `- Ángulo: ${a.angulo}`,
      a.oferta && `- Oferta: ${a.oferta}`,
      a.llamado && `- Llamado a la acción: ${a.llamado}`,
      a.formato && `- Formato: ${a.formato}`,
      a.tipoArte && `- Tipo de arte: ${tipoArteDe(a.tipoArte)?.nombre ?? a.tipoArte}`,
      a.sesgo && `- Sesgo: ${sesgoDe(a.sesgo)?.nombre ?? a.sesgo}`,
      a.nivel && `- Nivel de consciencia: ${nombreDeNivel(a.nivel)}`,
      a.deseo && `- Deseo: ${a.deseo}`,
      "",
      a.porQueFunciona && `## Por qué funciona\n${a.porQueFunciona}`,
      a.ideaParaNosotros && `\n## Cómo adaptarlo\n${a.ideaParaNosotros}`,
      a.estructura && `\n## Estructura del video\n${estructuraATexto(a.estructura, 1500)}`,
    ] : ["", "(Sin analizar todavía.)"]),
  ].filter((x) => x !== false && x !== undefined && x !== "").join("\n").trim();
}

// ------------------------------------------------------------
// De una referencia a algo nuestro
// ------------------------------------------------------------

/**
 * «Adaptar a la marca»: un guion con la MISMA estructura que la referencia (sus tramos, su ritmo, su tipo de
 * gancho) para un producto de la marca, con lo del estudio de mercado. Pura.
 * @param productoLinea  el producto con su precio exacto (`lineaDeProducto`), o vacío.
 */
export function pedidoDeAdaptacion({ marca, referencia, productoLinea = "", formato = "reel", contexto = "", kit = "", modo = "", antes = "", pide = "", segundos = 0, criterio = "" }) {
  const r = limpiarReferencia(referencia);
  const a = r?.analisis ?? {};
  const estructura = estructuraATexto(a.estructura, 1500);
  const video = formato === "reel";
  // En video, dos modos (lib/recrear.js): «mismo» conserva el video y cambia lo suyo por lo nuestro (Omni lo edita);
  // «version» es un video NUEVO que transmite lo mismo, por tramos con sus segundos.
  const mismo = video && modo === "mismo";
  return [
    mismo
      ? `Eres director creativo de una agencia en Panamá. Vamos a EDITAR este video de la competencia con un modelo que conserva su escenario, su cámara, su ritmo y su música, y sólo cambia lo que le digas. Escribe para ${marca} la orden de edición: qué se cambia (su producto por el nuestro, sus colores por los de la marca, lo que delate a la otra marca) y qué se conserva. Nunca copies sus frases, su marca ni sus datos.`
      : `Eres director creativo de una agencia en Panamá. Escribe ${formato === "carrusel" ? "un carrusel" : formato === "post" ? "un post" : `un video corto (reel)${segundos ? ` de ${segundos} segundos` : ""}`} para ${marca} con la MISMA estructura que esta referencia de la competencia: misma forma, mismo tipo de gancho y mismo ritmo; el contenido es de ${marca}. Nunca copies sus frases, su marca ni sus datos.`,
    "",
    "LA REFERENCIA:",
    a.gancho && `- Gancho: ${a.gancho}`,
    a.angulo && `- Ángulo: ${a.angulo}`,
    a.formato && `- Cómo está hecha: ${a.formato}`,
    a.porQueFunciona && `- Por qué funciona: ${a.porQueFunciona}`,
    estructura && `- Estructura: ${estructura}`,
    a.ideaParaNosotros && `- Cómo adaptarla (lo que ya pensamos): ${a.ideaParaNosotros}`,
    "",
    productoLinea ? `EL PRODUCTO (precio y oferta EXACTOS): ${productoLinea}` : "EL PRODUCTO: el que mejor encaje con lo que sabemos de la marca (sin inventar precios).",
    kit && `\nEL ESTILO DE LA MARCA:\n${corto(kit, 1200)}`,
    contexto && `\nLO QUE SABEMOS DE LA MARCA:\n${largo(contexto, 5000)}`,
    "",
    antes && `\nYA SE PROPUSO ESTA (no la repitas: escribe otra distinta con la misma estructura):\n${corto(antes, 1200)}`,
    pide && `\nLO QUE PIDE LA AGENCIA PARA ESTA VERSIÓN (mándalo sobre todo lo demás): ${corto(pide, 500)}`,
    video && criterio && `\n${String(criterio).trim().slice(0, 4500)}`,
    "",
    "Reglas: español latino neutro; nada de precios, garantías ni testimonios inventados, ni urgencia que la marca no haya dado (fechas límite, cupos, «últimas unidades»); la competencia no se nombra.",
    video ? `El video va LIMPIO: sin texto, subtítulos ni logos en pantalla (los modelos de video escriben mal); «textoPantalla» va vacío. Sin voz ni diálogo: música y sonido ambiente.` : "",
    formato === "carrusel"
      ? "En «guion», el texto de cada lámina separado por ---."
      : formato === "post" ? "En «guion», qué se ve en la pieza y el texto que lleva encima."
      : mismo ? "En «guion», la orden de edición en 2 a 4 frases: «Conserva … Cambia … por …». Nada de tramos." : `En «guion», escena por escena con sus segundos${segundos ? `, que sumen ${segundos} s` : ""} (como los tramos de la referencia), cada una con qué se ve y la cámara.`,
    "",
    "Responde SOLO con JSON, sin texto alrededor:",
    '{"titulo":"…","idea":"la idea en 1-2 frases","guion":"…","textoPantalla":"lo que se lee en pantalla (corto)","descripcion":"el caption, con llamada a la acción, SIN hashtags","hashtags":"de 5 a 10 hashtags, aparte"}',
  ].filter((x) => x !== "" && x !== false && x !== undefined).join("\n");
}

/** La adaptación de la IA, limpia. Null si no se puede leer. Pura. */
export function leerAdaptacion(texto) {
  const d = jsonDe(texto);
  if (!d || typeof d !== "object") return null;
  const r = {
    titulo: corto(d.titulo, 120),
    idea: corto(d.idea, 400),
    guion: largo(d.guion, 3000),
    textoPantalla: corto(d.textoPantalla, 200),
    // Los hashtags SIEMPRE aparte (lib/reglasFormato.js): los que se cuelen al final del caption pasan a su campo.
    descripcion: largo(separarHashtags(d.descripcion).texto, 2200),
    hashtags: juntarHashtags(d.hashtags, separarHashtags(d.descripcion).hashtags).slice(0, 600),
  };
  return r.guion || r.idea ? r : null;
}

/**
 * «Recrear con mi marca»: el pedido para el Estudio a partir de una captura de la competencia. La captura va de
 * imagen de referencia; el texto pide su composición con el producto y los colores de la marca, sin su texto ni su
 * logo. Sin IA: se puede pulir con «Mejorar idea» antes de crear. Pura.
 */
export function ideaParaRecrear(referencia, producto = null) {
  const r = limpiarReferencia(referencia);
  const a = r?.analisis ?? {};
  return [
    "Crea una pieza nueva con la misma composición y el mismo tipo de imagen que la de referencia",
    a.formato ? ` (${a.formato.replace(/\.$/, "")})` : "",
    producto ? `, con ${producto.nombre}` : ", con nuestro producto",
    ", en los colores de nuestra marca. No copies su texto, su logo ni su marca.",
    a.gancho ? ` El mensaje, con nuestras palabras: ${a.gancho.replace(/\.$/, "")}.` : "",
    producto?.precio ? ` Precio exacto: ${producto.precio}.` : "",
  ].join("").replace(/\s+/g, " ").trim().slice(0, 1500);
}

/** «Seguir este video con mi marca»: el pedido para un modelo que sigue un video de referencia (Kling Omni). Pura. */
export function ideaParaSeguirVideo(referencia, producto = null) {
  const r = limpiarReferencia(referencia);
  const a = r?.analisis ?? {};
  const estructura = estructuraATexto(a.estructura, 600);
  return [
    "Sigue los planos, el ritmo y el movimiento del video de referencia",
    producto ? `, con ${producto.nombre}` : ", con nuestro producto",
    " y los colores de nuestra marca. Sin su texto, su logo ni su marca; sin texto largo en pantalla.",
    estructura ? ` Estructura: ${estructura}` : "",
  ].join("").replace(/\s+/g, " ").trim().slice(0, 1500);
}
