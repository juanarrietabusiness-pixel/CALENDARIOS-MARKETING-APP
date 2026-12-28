// ============================================================
// «Lo mejor» por RUBRO: lo puro (0103)
//
// Lo que hace falta para descubrir lo que está en tendencia del rubro de un
// cliente sin que nadie escoja cuentas: sus palabras y hashtags, la palabra
// que toca en cada vuelta (rota), cada cuánto se busca, la VARA de lo viral
// (sólo lo destacado entra en «Lo mejor»: lo demás ensucia), cómo se lee una
// pieza de Instagram de Meta o de Scrape Creators, los GRUPOS de la pantalla
// (Imágenes, Carruseles, Reels con código, Reels UGC, Anuncios) y lo que se
// aprende de lo que se recrea y de «No me sirve».
//
// Lo importan el Worker y la pantalla. Sin país a propósito: el objetivo es ver
// lo más creativo para recrearlo; las cuentas locales van en Inspiración.
// ============================================================

/** Cada cuánto se busca. `dias` es lo que espera el cron entre una vuelta y la siguiente. */
export const CADA_RUBRO = Object.freeze([
  { id: "semana", nombre: "Cada semana", dias: 7, corto: "semanal" },
  { id: "quincena", nombre: "Cada 15 días", dias: 14, corto: "quincenal" },
  { id: "mes", nombre: "Cada mes", dias: 30, corto: "mensual" },
]);
export const CADA_POR_DEFECTO = "mes";
export const cadaDe = (id, general = CADA_POR_DEFECTO) =>
  CADA_RUBRO.find((c) => c.id === id) ?? CADA_RUBRO.find((c) => c.id === general) ?? CADA_RUBRO[2];

/** En qué se puede gastar cada vuelta. Cada una es UNA búsqueda. */
export const FUENTES_RUBRO = Object.freeze([
  { id: "tiktok", nombre: "TikTok", detalle: "Los videos con más me gusta de la palabra que toca.", creditos: 1 },
  { id: "anuncios", nombre: "Anuncios", detalle: "Los anuncios activos con más alcance de esa palabra, de cualquier país.", creditos: 1 },
  { id: "instagram", nombre: "Instagram", detalle: "Lo más destacado de tus hashtags. Gratis por Meta; si Meta no da el permiso, un crédito.", creditos: 0 },
]);

export const MAX_PALABRAS_RUBRO = 8;
export const MAX_HASHTAGS_RUBRO = 10;
/** Cuántos hashtags se leen de Meta en cada vuelta (Meta deja 30 distintos por semana y por cuenta de Instagram). */
export const HASHTAGS_POR_VUELTA = 2;
/** Cuánto se guarda de cada búsqueda, como mucho. */
export const POR_BUSQUEDA = 12;
/** Lo que lleva más que esto sin salir en su búsqueda ya no es «del momento». */
export const DIAS_RUBRO = 45;

const limpio = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const lista = (v) => {
  let x = v;
  if (typeof v === "string") { try { x = JSON.parse(v); } catch { x = v.split(/[,\n]/); } }
  return Array.isArray(x) ? x : [];
};

/** Las palabras del rubro: de 2 a 60 letras, sin #, sin repetir. Pura. */
export function limpiarPalabrasRubro(v) {
  const vistas = new Set();
  const salida = [];
  for (const cruda of lista(v)) {
    const p = limpio(String(cruda ?? "").replace(/^#+/, ""), 60);
    const clave = p.toLowerCase();
    if (p.length < 2 || vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push(p);
    if (salida.length >= MAX_PALABRAS_RUBRO) break;
  }
  return salida;
}

/** Un hashtag como lo quiere Meta: sin #, sin espacios ni signos, en minúsculas. Pura. */
export const hashtagLimpio = (t) => String(t ?? "").normalize("NFC").toLowerCase().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 60);

export function limpiarHashtagsRubro(v) {
  const salida = [];
  for (const crudo of lista(v)) {
    const h = hashtagLimpio(crudo);
    if (h.length < 2 || salida.includes(h)) continue;
    salida.push(h);
    if (salida.length >= MAX_HASHTAGS_RUBRO) break;
  }
  return salida;
}

/** Lo que toca en esta vuelta: `n` elementos de la lista empezando por el turno (rota). Pura. */
export function losQueTocan(listaDe = [], turno = 0, n = 1) {
  if (!listaDe.length) return [];
  const salida = [];
  for (let i = 0; i < Math.min(n, listaDe.length); i++) salida.push(listaDe[(Math.max(0, turno) + i) % listaDe.length]);
  return salida;
}

/** Lo guardado de un cliente → lo que usa todo lo demás. Pura. */
export function ajustesDeRubro(fila = null, general = CADA_POR_DEFECTO) {
  const f = fila ?? {};
  const palabras = limpiarPalabrasRubro(f.palabras);
  const hashtags = limpiarHashtagsRubro(f.hashtags);
  return {
    activo: f.activo === 1 || f.activo === true,
    cada: CADA_RUBRO.some((c) => c.id === f.cada) ? f.cada : "",
    cadaEfectivo: cadaDe(f.cada, general).id,
    tiktok: f.tiktok === undefined ? true : Boolean(f.tiktok),
    anuncios: f.anuncios === undefined ? true : Boolean(f.anuncios),
    instagram: f.instagram === undefined ? true : Boolean(f.instagram),
    palabras, hashtags,
    turno: Math.max(0, Number(f.turno) || 0),
    leidoAt: f.leido_at ?? f.leidoAt ?? null,
    error: String(f.error ?? ""),
  };
}

/** La palabra que toca en la próxima vuelta, o "". Pura. */
export const palabraQueToca = (a) => losQueTocan(a?.palabras ?? [], a?.turno ?? 0, 1)[0] ?? "";

/**
 * Cuántos créditos cuesta una vuelta con estos ajustes, COMO MUCHO. Instagram sólo es gratis cuando ya se comprobó que
 * Meta deja buscar por hashtag (`hashtagsMeta` "si"): sin probar ("") o negado ("no…") se cuenta el crédito de Scrape
 * Creators, que es por donde iría. Así el tope de la semana no se pasa nunca. Pura.
 */
export function creditosPorVuelta(a, hashtagsMeta = "") {
  const igDePago = String(hashtagsMeta) !== "si";
  return (a?.tiktok ? 1 : 0) + (a?.anuncios ? 1 : 0) + (a?.instagram && igDePago ? 1 : 0);
}

// ------------------------------------------------------------
// La vara: sólo lo destacado
// ------------------------------------------------------------

/** Por debajo de esto no es viral aunque sea lo mejor de su búsqueda. */
export const MINIMO_VIRAL = Object.freeze({ instagram: 300, tiktok: 10_000 });
/** De lo que devuelve una búsqueda, se queda este tramo de arriba. */
export const TRAMO_VIRAL = 0.2;

/**
 * De una lista ya «destacada» por su red, lo que de verdad lo es: lo que no esconde sus cifras, pasa el mínimo y está
 * en el tramo alto de ESA búsqueda (el 20 % de arriba, y al menos 3 si pasan el mínimo). `valor` da la señal. Pura.
 */
export function soloVirales(piezas = [], { valor = (p) => p.interacciones, minimo = 0, tramo = TRAMO_VIRAL, max = POR_BUSQUEDA } = {}) {
  const conCifra = piezas.filter((p) => Number.isFinite(valor(p)) && valor(p) >= minimo).sort((a, b) => valor(b) - valor(a));
  const cuantas = Math.min(max, Math.max(3, Math.ceil(piezas.length * tramo)));
  return conCifra.slice(0, cuantas);
}

// ------------------------------------------------------------
// Leer una pieza de Instagram
// ------------------------------------------------------------

const https = (v) => {
  try {
    const u = new URL(String(v ?? ""));
    return u.protocol === "https:" ? u.href : "";
  } catch { return ""; }
};
const entero = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(0, Math.round(Number(v))) : null);
/** El código de una publicación de Instagram de su enlace (`/p/<código>/`, `/reel/<código>/`). Pura. */
export const codigoDeInstagram = (enlace) => /instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([\w-]{5,40})/.exec(String(enlace ?? ""))?.[1] ?? "";
const fechaDe = (v) => {
  const t = typeof v === "number" ? v * (v < 1e12 ? 1000 : 1) : Date.parse(String(v ?? ""));
  return Number.isFinite(t) && t > 0 ? new Date(t).toJSON() : null;
};

/**
 * Una pieza de `top_media` de un hashtag (Graph API). Meta NO dice de quién es, no da miniatura de un video y esconde
 * el archivo de un reel con música de su biblioteca; `like_count` falta si la cuenta lo oculta. Pura.
 */
export function piezaDeHashtagMeta(m = {}, hashtag = "") {
  const enlace = https(m.permalink);
  const codigo = codigoDeInstagram(enlace);
  if (!m.id || !codigo) return null;
  const tipo = String(m.media_type ?? "");
  const hijos = Array.isArray(m.children?.data) ? m.children.data : [];
  const primera = hijos.find((h) => h?.media_type === "IMAGE" && h.media_url) ?? null;
  const video = tipo === "VIDEO" ? https(m.media_url) : "";
  const meGusta = entero(m.like_count);
  const comentarios = entero(m.comments_count) ?? 0;
  return {
    id: codigo, red: "instagram", usuario: "", formato: tipo === "VIDEO" ? "reel" : tipo === "CAROUSEL_ALBUM" ? "carrusel" : "imagen",
    enlace, texto: limpio(m.caption, 2200), miniatura: tipo === "IMAGE" ? https(m.media_url) : https(primera?.media_url), video,
    publicada: fechaDe(m.timestamp), vistas: 0, meGusta, comentarios, compartidos: 0,
    interacciones: meGusta === null ? null : meGusta + comentarios, palabra: `#${hashtagLimpio(hashtag)}`, origen: "meta",
  };
}

/** Un reel o una publicación de la búsqueda de Instagram de Scrape Creators (lo que indexó Google: lo mejor que hay). Pura. */
export function piezaDeInstagramSC(r = {}, palabra = "") {
  const codigo = String(r.shortcode ?? r.code ?? "").slice(0, 40) || codigoDeInstagram(r.url);
  if (!codigo) return null;
  const esVideo = r.is_video === true || /video/i.test(String(r.__typename ?? "")) || r.product_type === "clips";
  const meGusta = entero(r.like_count ?? r.edge_media_preview_like?.count);
  const comentarios = entero(r.comment_count ?? r.edge_media_to_comment?.count) ?? 0;
  const carrusel = /sidecar/i.test(String(r.__typename ?? ""));
  return {
    id: codigo, red: "instagram", usuario: String(r.owner?.username ?? "").replace(/^@+/, "").toLowerCase().slice(0, 40),
    formato: esVideo ? "reel" : carrusel ? "carrusel" : "imagen",
    enlace: https(r.url) || `https://www.instagram.com/${esVideo ? "reel" : "p"}/${codigo}/`, texto: limpio(r.caption ?? r.edge_media_to_caption?.edges?.[0]?.node?.text, 2200),
    miniatura: https(r.thumbnail_src) || https(r.display_url), video: esVideo ? https(r.video_url) : "",
    publicada: fechaDe(r.taken_at ?? r.taken_at_timestamp), vistas: entero(r.video_play_count ?? r.video_view_count) ?? 0, meGusta, comentarios, compartidos: 0,
    interacciones: meGusta === null ? null : meGusta + comentarios, palabra: limpio(palabra, 60), origen: "sc",
  };
}

/** Los pedidos a Scrape Creators de una vuelta. Puros. */
export const RUTAS_RUBRO = Object.freeze({
  tiktok: "/v1/tiktok/search/keyword",
  reels: "/v2/instagram/reels/search",
  hashtag: "/v1/instagram/search/hashtag",
});
/** TikTok: lo de más me gusta de la palabra, del periodo de la vuelta. Sin `region`: no filtra de dónde es el video. */
export function pedidoTikTokRubro(palabra, cada = CADA_POR_DEFECTO, { sinFiltros = false } = {}) {
  const query = limpio(palabra, 60);
  if (!query) return null;
  return { ruta: RUTAS_RUBRO.tiktok, params: sinFiltros ? { query, trim: "true" } : { query, date_posted: cada === "semana" ? "this-week" : "this-month", sort_by: "most-liked", trim: "true" } };
}
/** Instagram por Scrape Creators: los reels de la palabra del último mes. */
export function pedidoInstagramRubro(palabra) {
  const query = limpio(palabra, 60);
  return query ? { ruta: RUTAS_RUBRO.reels, params: { query, date_posted: "last-month" } } : null;
}
/** Los anuncios activos con más alcance de la palabra, de cualquier país. Lo entiende `consultaSC`. */
export const consultaAnunciosRubro = (palabra) => ({ modo: "palabra", q: limpio(palabra, 60), pais: "ALL", estado: "ACTIVE", medio: "ALL", orden: "total_impressions" });

// ------------------------------------------------------------
// Los grupos de la pantalla
// ------------------------------------------------------------

/** Los tipos donde una persona da la cara: van a «Reels UGC». */
const CON_ROSTRO = new Set(["ugc", "marca-personal", "pov", "testimonio", "reaccion", "humor", "reto", "historia", "tutorial", "detras", "transicion", "viral"]);

/**
 * Las pestañas de «Lo mejor», por lo que se va a HACER con la pieza. Un anuncio es anuncio tenga el formato que tenga;
 * un video va a «con código» (motion, producto, sin nadie hablando: se arma con código) o a «UGC» (alguien a cámara: se
 * graba). Un video sin clasificar todavía sólo sale en «Todo».
 */
export const GRUPOS_LO_MEJOR = Object.freeze([
  { id: "", nombre: "Todo" },
  { id: "imagenes", nombre: "Imágenes" },
  { id: "carruseles", nombre: "Carruseles" },
  { id: "codigo", nombre: "Reels con código" },
  { id: "ugc", nombre: "Reels UGC" },
  { id: "anuncios", nombre: "Anuncios" },
]);

/** El grupo de una pieza, o "" (sólo en «Todo»). Pura. */
export function grupoDe(p) {
  if (p?.fuente === "anuncio") return "anuncios";
  if (p?.formato === "imagen") return "imagenes";
  if (p?.formato === "carrusel") return "carruseles";
  if (p?.formato !== "video") return "";
  if (p.persona || CON_ROSTRO.has(p.tipo)) return "ugc";
  return p.tipo ? "codigo" : "";
}

// ------------------------------------------------------------
// Lo que se aprende
// ------------------------------------------------------------

const TOPE_GUSTO = 6;
const gustosLimpios = (g) => {
  let x = g;
  if (typeof g === "string") { try { x = JSON.parse(g); } catch { x = {}; } }
  const mapa = (m) => Object.fromEntries(Object.entries(m && typeof m === "object" ? m : {})
    .filter(([k, v]) => k && Number.isFinite(Number(v)) && Number(v) !== 0).slice(0, 200).map(([k, v]) => [String(k).slice(0, 80), Math.max(-TOPE_GUSTO, Math.min(TOPE_GUSTO, Math.round(Number(v))))]));
  return { tipos: mapa(x?.tipos), cuentas: mapa(x?.cuentas) };
};
export { gustosLimpios };

/** Suma (o resta) a lo aprendido de un cliente lo que dice una pieza: su tipo y su cuenta. `cuanto`: +1 recrear, -1 «No me sirve». Pura. */
export function aprender(gustos, pieza, cuanto) {
  const g = gustosLimpios(gustos);
  const sumar = (m, k) => {
    if (!k) return;
    const n = Math.max(-TOPE_GUSTO, Math.min(TOPE_GUSTO, (m[k] ?? 0) + cuanto));
    if (n) m[k] = n; else delete m[k];
  };
  sumar(g.tipos, pieza?.tipo || "");
  // La cuenta sólo cuenta en contra: que algo guste de una cuenta no hace buenas todas las suyas.
  if (cuanto < 0 || g.cuentas[pieza?.cuenta]) sumar(g.cuentas, String(pieza?.cuenta ?? "").startsWith("@") ? pieza.cuenta : "");
  return g;
}

/**
 * El orden con lo aprendido: cada pieza sube o baja hasta 24 puntos de percentil según lo que cada cliente suyo recreó
 * o descartó de ese tipo, y una cuenta descartada tres veces deja de salir. `gustosPorCliente`: Map(clienteId → gustos).
 * No toca «Nuevo» (va por fecha). Pura.
 */
export function conGustos(piezas = [], gustosPorCliente = new Map(), ventana = "semana") {
  if (!gustosPorCliente.size) return piezas;
  const salida = [];
  for (const p of piezas) {
    let puntos = 0;
    let fuera = false;
    for (const c of p.clientes ?? []) {
      const g = gustosPorCliente.get(c);
      if (!g) continue;
      puntos += (g.tipos?.[p.tipo] ?? 0) * 6;
      const cuenta = g.cuentas?.[p.cuenta] ?? 0;
      if (cuenta <= -3) fuera = true;
      puntos += cuenta * 6;
    }
    if (fuera) continue;
    const gusto = Math.max(-24, Math.min(24, puntos));
    salida.push(gusto ? { ...p, gusto } : p);
  }
  if (ventana === "nuevo") return salida;
  const nota = (p) => (p.percentil ?? -1) + (p.gusto ?? 0);
  // Orden estable: sin gustos, queda como venía.
  return salida.map((p, i) => [p, i]).sort((a, b) => nota(b[0]) - nota(a[0]) || a[1] - b[1]).map(([p]) => p);
}

// ------------------------------------------------------------
// Las palabras que propone la IA
// ------------------------------------------------------------

/** El pedido a la IA: las palabras y los hashtags con los que se busca lo viral de un rubro, en cualquier país. Pura. */
export function pedidoDePalabras({ nombre = "", rubro = "", estrella = "", vende = "" } = {}) {
  return [
    "Eres estratega de contenido. Vas a escoger con qué palabras se busca en TikTok, en Instagram y en la biblioteca de anuncios de Meta el contenido MÁS VIRAL y más creativo del rubro de un negocio, de CUALQUIER país, para inspirarse y recrearlo.",
    `Negocio: ${limpio(nombre, 80) || "(sin nombre)"}. Rubro: ${limpio(rubro, 120) || "(sin decir)"}.${estrella ? ` Producto estrella: ${limpio(estrella, 120)}.` : ""}${vende ? ` Vende: ${limpio(vende, 300)}.` : ""}`,
    "Reglas: palabras como las escribe la gente al buscar (2 a 4 palabras, en español; añade 1 o 2 en inglés si el rubro mueve mucho contenido en inglés). Nada de ciudades ni países. Nada de marcas. Van del producto o del tema, no del negocio. Los hashtags, sin # ni espacios, los que de verdad usa ese contenido (no genéricos como #viral o #fyp).",
    'Contesta SÓLO con JSON: {"palabras": ["…", 5 a 6], "hashtags": ["…", 6 a 8]}',
  ].join("\n");
}

/** Lee la respuesta de la IA → { palabras, hashtags } limpios, o null. Pura. */
export function leerPalabrasIA(textoIA) {
  const m = /\{[\s\S]*\}/.exec(String(textoIA ?? ""));
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const palabras = limpiarPalabrasRubro(j.palabras);
    const hashtags = limpiarHashtagsRubro(j.hashtags);
    return palabras.length ? { palabras, hashtags } : null;
  } catch { return null; }
}
