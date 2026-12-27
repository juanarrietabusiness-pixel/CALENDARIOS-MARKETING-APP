// ============================================================
// Los ESTILOS DE FÁBRICA (puro; §6 de docs/auditoria-plataforma-2026-12.md)
//
// Un espacio nuevo arrancaba sin ningún estilo: su Claude no sabía cómo hacer las piezas y preguntaba. Éstos son el punto
// de partida: la manera de hacer de la agencia (retícula, jerarquía, ritmo) SIN colores ni letras propias; se tiñen con
// los de la marca. Se escogen viéndolos (components/EstilosFabrica.jsx los dibuja con sus colores, por `dibujo`) y al
// escogerlos pasan al catálogo de la marca como un estilo suyo más, que puede cambiar. Mientras no escoja, el manual de la
// pieza usa el de `porDefecto` de ese tipo (sólo en una empresa).
// ============================================================

import { limpiarEstiloMarca, limpiarEstilosMarca, PIEZAS_ESTILO, resolverEstilo, huellaDeEstilo } from "./estilosMarca.js";

const LIENZO = "Lienzo 1080×1350. Márgenes de 72 px. Una sola idea por pieza. El color principal de la marca manda, el secundario apoya y el acento va en una cosa. Foto y logo reales, tal cual, sin redibujar.";
const VERTICAL = "Lienzo 1080×1920. Nada importante en los 250 px de arriba ni en los 340 px de abajo (los tapa Instagram).";
const CORTE = `${VERTICAL} El primer segundo ya dice de qué va. Un cambio en pantalla cada 1,5–2,5 s. Subtítulos grandes siempre.`;

const F = (id, nombre, piezas, dibujo, frase, cuando, reglas, mas = {}) => Object.freeze({ id: `ef-${id}`, nombre, piezas, dibujo, frase, cuando, reglas, metodo: "director", ...mas });

export const ESTILOS_FABRICA = Object.freeze([
  // Post y anuncio
  F("producto-limpio", "Producto limpio", ["post", "anuncio"], "producto", "Tu producto grande, un titular corto y mucho aire.", "Presentar un producto o servicio",
    `${LIENZO} El producto ocupa cerca del 55 % del alto, sobre fondo liso claro teñido con la marca. Titular de 3 a 6 palabras (92–116 px, negrita) debajo; el precio exacto en una placa del color de acento, si lo hay. Sin adornos.`, { porDefecto: true }),
  F("oferta-fuerte", "Oferta fuerte", ["anuncio", "post"], "oferta", "El precio o el descuento, enorme.", "Ofertas, descuentos, fechas de venta y días de pago",
    `${LIENZO} El número (precio o descuento reales) es lo más grande de la pieza (200 px o más). Fondo del color principal. Hasta cuándo dura, escrito. Un solo llamado. Nunca una oferta que no esté guardada.`),
  F("editorial-claro", "Editorial claro", ["post"], "editorial", "Una foto protagonista con un texto discreto.", "Detrás de cámaras, equipo, contenido humano",
    `${LIENZO} Foto real a sangre en los dos tercios de arriba; abajo, franja lisa con un titular de una o dos líneas y una línea pequeña. Tono cercano, sin precio.`),
  F("educativo-guardable", "Educativo para guardar", ["post"], "lista", "Un consejo en lista, de los que la gente guarda.", "Consejos, educativo, preguntas frecuentes",
    `${LIENZO} Titular con la promesa concreta y de 3 a 5 puntos numerados, de una línea cada uno. Números en el color de acento. Cierra con «Guárdalo».`),
  F("testimonio", "Testimonio", ["post", "anuncio"], "cita", "Las palabras de un cliente, en grande.", "Reseñas y resultados de clientes",
    `${LIENZO} La cita TEXTUAL de un cliente real entre comillas (56–72 px), su nombre debajo y la foto del producto pequeña. Sin una reseña real, este estilo no se usa.`),
  // Carrusel
  F("paso-a-paso", "Paso a paso", ["carrusel"], "pasos", "Cómo se hace algo, un paso por lámina.", "Enseñar cómo usar, escoger o comprar",
    `${LIENZO} De 5 a 7 láminas. La 1 promete el resultado; cada paso, una lámina con su número grande, una frase y su foto; la última, el llamado. Un elemento continúa de una lámina a la siguiente para invitar a deslizar.`, { porDefecto: true }),
  F("errores-comunes", "Errores comunes", ["carrusel"], "errores", "Lo que la gente hace mal y qué hacer.", "Educativo, diferenciarse",
    `${LIENZO} De 5 a 7 láminas. Portada «N errores al…». Cada lámina: el error arriba y lo correcto abajo, con una marca que los distinga sin depender sólo del color. Sin burlarse ni asustar.`),
  F("antes-y-despues", "Antes y después", ["carrusel"], "comparar", "El cambio, lado a lado.", "Resultados, transformación, comparar",
    `${LIENZO} De 3 a 5 láminas. Mitad y mitad con el mismo encuadre y la misma luz. Sólo fotos reales del mismo caso; nunca un «antes» inventado.`),
  F("que-incluye", "Qué incluye", ["carrusel"], "rejilla", "Todo lo que trae, pieza por pieza.", "Kits, combos, paquetes, servicios con varias partes",
    `${LIENZO} De 4 a 6 láminas. La 1 enseña el conjunto; luego una parte por lámina con su foto y su beneficio en una línea; al final, el total con el precio exacto y cómo pedirlo.`),
  // Historia
  F("historia-recordatorio", "Recordatorio", ["historia"], "aviso", "Un aviso corto que se lee en tres segundos.", "Ofertas, días de pago, últimos días",
    `${VERTICAL} Una frase grande al centro, el dato (hora, precio o fecha) en el acento y sitio libre para el enlace. Nada más.`, { porDefecto: true }),
  F("historia-pregunta", "Pregunta", ["historia"], "pregunta", "Una pregunta que dan ganas de contestar.", "Conversar, conocer a tu cliente",
    `${VERTICAL} Una pregunta de una o dos líneas arriba y el centro LIBRE para la pegatina de Instagram (encuesta o preguntas). Dos opciones con foto, si se compara.`),
  F("historia-detras", "Detrás de cámaras", ["historia"], "editorial", "Cómo se hace, sin maquillar.", "Equipo, pedidos, el día a día",
    `${VERTICAL} Foto o clip real a pantalla completa con una sola línea de texto pequeña sobre una placa. Natural: sin fondos de diseño.`),
  // Reel animado
  F("texto-con-voz", "Texto en movimiento con voz", ["video-animado"], "cinetico", "Una voz cuenta y las palabras saltan en pantalla.", "Presentar algo, contar una idea",
    `${CORTE} De 20 a 35 s. Voz de la marca y, en pantalla, la palabra clave de cada frase (120 px o más) en el momento en que se dice. Fotos reales del producto entre frases. Cierre con logo y llamado de 2,5 s.`, { metodo: "calendario", porDefecto: true }),
  F("cual-escogerias", "Juego: ¿cuál escogerías?", ["video-animado"], "comparar", "Dos opciones, una cuenta atrás y la respuesta.", "Comparar productos, conseguir comentarios",
    `${CORTE} De 15 a 25 s, de 3 a 4 rondas. Cada una: dos opciones reales lado a lado, tres segundos de cuenta atrás con su sonido y el resultado con el porqué en una línea. Termina pidiendo que comenten la suya.`, { metodo: "calendario" }),
  F("producto-que-salta", "Producto que salta", ["video-animado"], "producto", "El producto entra, gira y se luce al ritmo de la música.", "Lanzamientos, ofertas, un solo producto",
    `${CORTE} De 10 a 18 s al compás de la música. El producto recortado, entero y sin deformar; un beneficio por golpe; al final el precio exacto y cómo comprar.`, { metodo: "calendario" }),
  F("respondo-comentario", "Respondo tu comentario", ["video-animado"], "pregunta", "Una duda real, contestada en medio minuto.", "Preguntas frecuentes, objeciones",
    `${CORTE} De 20 a 30 s. Abre con la duda en una burbuja de comentario; respuesta en tres puntos con apoyo visual; cierra invitando a preguntar. La duda, de las que de verdad le hacen.`, { metodo: "calendario" }),
  // Reel con IA
  F("producto-en-uso", "Producto en uso", ["reel-ia"], "editorial", "Escenas de alguien usándolo en su vida.", "Mostrar cómo se usa",
    `${CORTE} De 3 a 5 planos de 3 a 5 s con la misma persona, luz y lugar. El producto igual al de la foto de referencia en todos. Texto sólo encima, nunca dentro de la imagen generada.`, { metodo: "reel-ia", porDefecto: true }),
  F("problema-solucion", "Problema y solución", ["reel-ia"], "errores", "La molestia primero y el alivio después.", "Vender algo que resuelve un problema",
    `${CORTE} Planos 1–2, la molestia de todos los días sin dramatizar; plano 3, aparece el producto; planos 4–5, el alivio y el llamado. El cambio se nota también en la luz.`, { metodo: "reel-ia" }),
  F("cierre-foto-real", "Cierre con tu foto real", ["reel-ia"], "producto", "Ambiente con IA y tu producto de verdad al final.", "Cuando el producto tiene que verse exacto",
    `${CORTE} De 2 a 3 planos de ambiente SIN el producto y un cierre de 3 s con la foto real sobre fondo de la marca, precio exacto y llamado.`, { metodo: "reel-ia" }),
  // Reel que graba la persona
  F("probe-varios", "Probé varios", ["grabado"], "persona", "Comparas de verdad y dices cuál ganó.", "Comparar, recomendar",
    `${VERTICAL} De 25 a 45 s a cámara. Gancho: «Probé N … y éste me sorprendió». Una frase por opción con el producto en la mano y el ganador con su porqué. Cortes sin silencios y subtítulos.`, { metodo: "edicion", porDefecto: true }),
  F("error-comun", "El error de casi todos", ["grabado"], "errores", "Le ahorras un error a quien te mira.", "Educar, ganar confianza",
    `${VERTICAL} De 20 a 40 s a cámara. Gancho con el error, por qué pasa en una frase, qué hacer enseñándolo con las manos y un llamado suave.`, { metodo: "edicion" }),
  F("resena", "Reseña honesta", ["grabado"], "cita", "Lo bueno, lo que hay que saber y para quién es.", "Un producto concreto",
    `${VERTICAL} De 25 a 45 s a cámara. Qué es, lo que más gusta, algo que conviene saber, para quién es y cuánto cuesta. Sin exagerar ni fingir que es un cliente.`, { metodo: "edicion" }),
  // Con canción
  F("letra-grande", "Letra grande sobre fotos", ["video-letra"], "cinetico", "La letra de tu canción sobre tus fotos.", "Con la canción de la marca",
    `${VERTICAL} La línea que suena, a dos renglones como mucho, a tiempo con la voz. Una foto real por verso con movimiento lento y una placa oscura suave debajo del texto.`, { metodo: "calendario", porDefecto: true }),
  F("letra-y-producto", "Letra y producto", ["video-letra"], "producto", "La letra y lo que vendes, juntos.", "Promoción con canción",
    `${VERTICAL} Arriba la línea que suena y abajo el producto que nombra el verso, cambiando en el golpe del compás. Precio exacto en el coro.`, { metodo: "calendario" }),
]);

// Todas reciben `lista`: los estilos que ve ESE espacio (los de fábrica y los que la plataforma publicó, 0100:
// src/lib/catalogoPlataforma.js). Sin ella, los de fábrica.
export const fabricaDe = (id, lista = ESTILOS_FABRICA) => lista.find((e) => e.id === id) ?? null;
/** Los de fábrica de un tipo de pieza, el de por defecto primero. Pura. */
export const fabricaDePieza = (pieza, lista = ESTILOS_FABRICA) => lista.filter((e) => e.piezas.includes(pieza)).sort((a, b) => Number(Boolean(b.porDefecto)) - Number(Boolean(a.porDefecto)));

/** La paleta de la marca, dicha para una regla: «#C8102E (principal), #FFB81C (secundario)». Pura. */
const paletaEnTexto = (kit) => (kit?.paleta ?? []).filter((c) => c?.hex).slice(0, 5).map((c) => `${c.hex}${c.rol ? ` (${c.rol})` : ""}`).join(", ");

/** El id que toma en el catálogo de la marca uno de fábrica (siempre el mismo: escogerlo dos veces no lo repite). Pura. */
export const idEnCatalogo = (id) => `em-${String(id).replace(/^ef-/, "").replace(/-/g, "").slice(0, 24)}`;

/** Un estilo de fábrica como estilo de ESTA marca, teñido con lo suyo. Pura. */
export function estiloDesdeFabrica(id, kit = {}, { porDefecto = false, lista = ESTILOS_FABRICA } = {}) {
  const f = fabricaDe(id, lista);
  if (!f) return null;
  return limpiarEstiloMarca({
    id: idEnCatalogo(id), nombre: f.nombre, piezas: f.piezas, cuando: { texto: f.cuando }, metodo: f.metodo, reglas: f.reglas,
    paleta: paletaEnTexto(kit), tipografia: kit?.tipografia ?? "", porDefecto, base: huellaDeEstilo(f.nombre, f.reglas),
  });
}

/** Los ids de fábrica que la marca ya tiene en su catálogo. Pura. */
export function fabricaEscogidos(kit = {}, lista = ESTILOS_FABRICA) {
  const ya = new Set(limpiarEstilosMarca(kit.estilosMarca).map((e) => e.id));
  return lista.filter((e) => ya.has(idEnCatalogo(e.id))).map((e) => e.id);
}

/**
 * El catálogo con los de fábrica `ids` puestos y los que se dejaron de escoger quitados. Los estilos PROPIOS no se tocan;
 * uno de fábrica que la marca cambió y sigue escogido se queda como lo dejó. El primero escogido de cada tipo sin estilo por defecto pasa a serlo. Pura.
 */
export function conEstilosFabrica(kit = {}, ids = [], lista0 = ESTILOS_FABRICA) {
  const quiere = [...new Set(ids)].filter((id) => fabricaDe(id, lista0));
  const deFabrica = new Set(lista0.map((e) => idEnCatalogo(e.id)));
  const lista = limpiarEstilosMarca(kit.estilosMarca).filter((e) => !deFabrica.has(e.id) || quiere.some((id) => idEnCatalogo(id) === e.id));
  const conDefecto = new Set(lista.filter((e) => e.porDefecto).flatMap((e) => e.piezas));
  for (const id of quiere) {
    if (lista.some((e) => e.id === idEnCatalogo(id))) continue;
    const porDefecto = !fabricaDe(id, lista0).piezas.some((p) => conDefecto.has(p));
    const e = estiloDesdeFabrica(id, kit, { porDefecto, lista: lista0 });
    if (porDefecto) e.piezas.forEach((p) => conDefecto.add(p));
    lista.push(e);
  }
  return limpiarEstilosMarca(lista);
}

/** El de fábrica que hace de estilo mientras la marca no escoge: { estilo, otros } o null. Pura. */
export function estiloDeRespaldo(kit, pieza, lista = ESTILOS_FABRICA) {
  const [primero, ...otros] = fabricaDePieza(pieza, lista);
  if (!primero) return null;
  return { estilo: { ...estiloDesdeFabrica(primero.id, kit, { lista }), id: primero.id }, otros };
}

/** Los tipos de pieza en el orden y con el nombre con que se enseñan a un negocio. */
export const GRUPOS_FABRICA = Object.freeze([
  { pieza: "post", nombre: "Tus posts" }, { pieza: "carrusel", nombre: "Tus carruseles" }, { pieza: "grabado", nombre: "Los videos que grabas tú" },
  { pieza: "video-animado", nombre: "Tus videos animados" }, { pieza: "reel-ia", nombre: "Tus videos con IA" }, { pieza: "historia", nombre: "Tus historias" },
  { pieza: "video-letra", nombre: "Tus videos con canción" }, { pieza: "anuncio", nombre: "Tus anuncios" },
].map((g) => Object.freeze({ ...g, tipo: PIEZAS_ESTILO[g.pieza] })));

/** Las reglas de un estilo que caben en el pedido de un creador del servidor. */
const MAX_BLOQUE_ESTILO = 1400;

/**
 * El estilo de la pieza, en una línea para los creadores del servidor (director, carrusel, reel, lote…), que sólo leían el
 * kit: el escogido (`estiloId`) o el que toca del CATÁLOGO de la marca. Los que vienen del kit ya entran por su camino
 * (plantillas, estilos de video) y aquí no se repiten. "" si no hay. Pura.
 */
export function bloqueDelEstilo(kit, { pieza, pauta = null, producto = "", tema = "", estiloId = "", fabrica = ESTILOS_FABRICA } = {}) {
  const e = fabricaDe(estiloId, fabrica) ? estiloDesdeFabrica(estiloId, kit, { lista: fabrica }) : resolverEstilo(kit, { pieza, pauta, producto, tema, estiloId }).estilo;
  if (!e || e.origen === "kit" || !e.reglas) return "";
  return `ESTILO DE LA MARCA para esta pieza («${e.nombre}», se cumple): ${e.reglas}`.slice(0, MAX_BLOQUE_ESTILO);
}

/** Los tres colores con que se tiñe: principal, secundario y acento. Pura. */
export function tresDePaleta(paleta = [], respaldo = "") {
  const hex = (rol) => paleta.find((c) => String(c.rol ?? "").toLowerCase().startsWith(rol))?.hex;
  const lista = paleta.map((c) => c.hex).filter((h) => /^#[0-9a-f]{6}$/i.test(h ?? ""));
  const uno = hex("princ") ?? lista[0] ?? (/^#[0-9a-f]{6}$/i.test(respaldo) ? respaldo : "#2F6FED");
  return [uno, hex("sec") ?? lista[1] ?? "#1B2A41", hex("ac") ?? lista[2] ?? "#FFB020"];
}
