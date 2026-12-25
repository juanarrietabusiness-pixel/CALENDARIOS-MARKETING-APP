// ============================================================
// Una publicación, lista para enseñarse y para publicarse (puro)
//
// Lo importan el navegador (panel, página de aprobación, vista previa)
// y el Worker (enlace público, cola de publicación): las reglas de qué
// se publica y de qué ve el cliente tienen que ser UNA, o el panel dice
// «lista» y Meta la rechaza a la hora de salir.
// ============================================================

/** Límites de cada red que hacen fallar una publicación si se pasan. */
import { desfaseZona, zonaDelEspacio } from "./zona.js";

export const LIMITES = Object.freeze({
  instagram: { caracteres: 2200, hashtags: 30, menciones: 20, carruselMin: 2, carruselMax: 10, reelMaxSeg: 900, historiaMaxSeg: 60 },
  facebook: { caracteres: 63206 },
  // Las fotos (una o un carrusel) van por PostPeer: de 1 a 32, sin mezclar con video, todas con la MISMA proporción
  // y entre 1:2.13 y 2.13:1; la primera línea es el título (90) y el texto entero la descripción (4.000).
  tiktok: { caracteres: 2200, videoMaxSeg: 600, fotosMax: 32, tituloFoto: 90, descripcionFoto: 4000, proporcionMin: 1 / 2.13, proporcionMax: 2.13 },
  // El título, en caracteres; la descripción, en BYTES (YouTube cuenta
  // bytes: una tilde o un emoji ocupan más de uno); las etiquetas, 500
  // caracteres entre todas. Un Short, vertical y de hasta 3 minutos.
  // Shorts de hasta 3 minutos (YouTube los admite desde octubre de 2024).
  youtube: { titulo: 100, descripcionBytes: 5000, etiquetas: 500, shortMaxSeg: 180 },
});

export const REDES = Object.freeze({
  instagram: { nombre: "Instagram", icono: "photo" },
  facebook: { nombre: "Facebook", icono: "globe" },
  tiktok: { nombre: "TikTok", icono: "video" },
  youtube: { nombre: "YouTube", icono: "play" },
});

/** Las redes que publican historias por API: TikTok y YouTube no. */
export const conHistorias = (red) => red === "instagram" || red === "facebook";

/** Las redes que publican con la conexión de Meta (las demás, con la cuenta de cada cliente). */
export const esDeMeta = (red) => red === "instagram" || red === "facebook";

const esVideo = (src = "", tipo = "") => tipo === "video" || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(src);

/** Instagram sólo publica imágenes JPEG. */
export const esJPEG = (src = "") => /\.jpe?g(\?|$)/i.test(src);

/** El lado más largo de una imagen que se publica (Instagram reduce a 1440 de ancho y rechaza más de 8 MB). */
export const LADO_PUBLICAR = 2160;

/** El feed de Instagram acepta de 4:5 (0,8) a 1.91:1. Con un pelo de tolerancia. */
export const PROPORCION_FEED = Object.freeze({ min: 0.795, max: 1.915 });

/** Una historia es 9:16 (0,5625). Lo que se aleje se encaja para que Instagram no la amplíe y corte. */
export const PROPORCION_HISTORIA = Object.freeze({ min: 0.55, max: 0.575 });

/**
 * Cómo se adapta una imagen que no cabe: la imagen entera sobre fondo
 * difuminado, sobre el color de la marca, recortada, o GENERADA de nuevo
 * con IA en la proporción de destino, con la original de referencia
 * (ampliarla hacía que Nano Banana la acercara: parecía un zoom). «ia» es la única que no se
 * hace sola al programar: cuesta dinero y se pide con un botón; si falta
 * la copia, sale difuminada.
 */
export const AJUSTES = Object.freeze({
  difuminado: "Completa, con fondo difuminado",
  color: "Completa, con el color de la marca",
  recorte: "Recortada al centro",
  ia: "Generada de nuevo con IA",
});

/** La proporción que se le pide a la IA para llevar una imagen a su objetivo. */
export function proporcionParaIA(ancho, alto, objetivo) {
  if (objetivo === "historia") return "9:16";
  return ancho / alto > PROPORCION_FEED.max ? "16:9" : "4:5";
}

/** Minutos entre el post y su historia, por defecto. */
export const RETRASO_HISTORIA_MIN = 15;

/** Instagram admite hasta 3 colaboradores (cuentas públicas) en post, carrusel y reel. */
export const MAX_COLABORADORES = 3;

/** Los usuarios colaboradores, limpios: sin «@», sin repetidos, válidos. */
export function colaboradoresDe(post) {
  const lista = Array.isArray(post?.colaboradores) ? post.colaboradores : String(post?.colaboradores ?? "").split(/[\s,]+/);
  return [...new Set(lista.map((u) => String(u ?? "").trim().replace(/^@/, "").toLowerCase()).filter((u) => /^[\w.]{1,30}$/.test(u)))];
}

/**
 * El momento exacto en que sale una publicación: el día del calendario y
 * su hora, en la zona del ESPACIO (Panamá por defecto: UTC−5 todo el año;
 * otra zona con su horario de verano, 0093). Sin hora, a las 9:00.
 * Devuelve ISO en UTC, o null si la fecha no vale. En el Worker la zona se
 * pasa a mano (`zonaDe(acceso)`): ahí `zonaDelEspacio()` es siempre Panamá.
 */
export function momentoPublicacion(fecha, hora, zona = zonaDelEspacio()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? ""))) return null;
  const h = /^\d{2}:\d{2}$/.test(String(hora ?? "")) ? hora : "09:00";
  const d = new Date(`${fecha}T${h}:00${desfaseZona(zona, fecha)}`);
  // Un INSTANTE, no una fecha: aquí UTC es lo correcto (`toJSON` da el
  // mismo ISO; la guarda de fechas vigila `toISOString` a propósito).
  return Number.isNaN(d.getTime()) ? null : d.toJSON();
}

/** Los minutos desde la medianoche de una hora «HH:MM» (o «H:MM», como la escriba quien sea). null si no es una hora. */
export function minutosDeHora(hora) {
  const m = /^\s*(\d{1,2}):(\d{2})/.exec(String(hora ?? ""));
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

/**
 * Las publicaciones de un día en el orden en que SALEN (decisión de la agencia: en la casilla del día salía primero la
 * de las 7 de la noche y tercera la de las 5 de la mañana). Por hora; sin hora, al final; a igual hora, como estaban.
 * Compara minutos, no texto: «9:00» va antes que «19:00». Devuelve una lista nueva. Pura.
 */
export function ordenarPorHora(posts = []) {
  const lista = Array.isArray(posts) ? posts : [];
  return lista
    .map((post, i) => ({ post, i, min: minutosDeHora(post?.publishTime) }))
    .sort((a, b) => (a.min ?? Infinity) - (b.min ?? Infinity) || a.i - b.i)
    .map((x) => x.post);
}

/**
 * Los medios de una publicación, en orden. Las publicaciones de antes
 * tienen sólo `image`; las nuevas, `medios`. Siempre devuelve la misma
 * forma: [{ src, tipo: "imagen" | "video", nombre }].
 */
export function mediosDe(post) {
  if (Array.isArray(post?.medios) && post.medios.length) {
    return post.medios
      .filter((m) => m && typeof m.src === "string" && m.src)
      .map((m) => ({
        src: m.src, tipo: esVideo(m.src, m.tipo) ? "video" : "imagen", nombre: m.nombre ?? "",
        ...(m.ancho && m.alto ? { ancho: m.ancho, alto: m.alto } : {}),
        // Los segundos de un video, medidos en el navegador al programar
        // (YouTube decide con ellos si sale como Short).
        ...(Number(m.duracion) > 0 ? { duracion: Number(m.duracion) } : {}),
      }));
  }
  if (typeof post?.image === "string" && post.image) {
    return [{ src: post.image, tipo: esVideo(post.image) ? "video" : "imagen", nombre: "" }];
  }
  return [];
}

/**
 * Lo que se guarda al cambiar los medios: `medios` y, por compatibilidad,
 * `image` con la primera IMAGEN —la usan el HTML exportado, la IA y las
 * vistas de antes—.
 */
export function conMedios(post, medios) {
  const lista = (medios ?? []).filter((m) => m?.src);
  const primeraImagen = lista.find((m) => m.tipo !== "video")?.src ?? null;
  return sinPortadaDeOtro({ ...post, medios: lista, image: primeraImagen });
}

/**
 * Una imagen de la publicación cambiada por otra EN SU SITIO (la lámina N de un carrusel sigue siendo la N). La usa la
 * versión 4:5 / 9:16 hecha con IA: antes quedaba aparte, en `adaptados`, y la lámina seguía enseñando la original con la
 * medida mala. Las copias adaptadas de la vieja se van (ya no son de nada). Pura.
 */
export function reemplazarMedio(post, srcViejo, nuevo) {
  const medios = mediosDe(post);
  const i = medios.findIndex((m) => m.src === srcViejo);
  if (i < 0 || !nuevo?.src) return post;
  const lista = medios.map((m, k) => (k === i
    ? { src: nuevo.src, tipo: "imagen", nombre: nuevo.nombre ?? m.nombre ?? "", ...(nuevo.ancho && nuevo.alto ? { ancho: nuevo.ancho, alto: nuevo.alto } : {}) }
    : m));
  const adaptados = Object.fromEntries(Object.entries(post?.adaptados ?? {}).filter(([k]) => !k.endsWith(`|${srcViejo}`)));
  return { ...conMedios(post, lista), adaptados };
}

/**
 * Las copias adaptadas siguen a su imagen cuando ésta cambia de ruta (al pasarla a JPEG para programar, la PNG del
 * Estudio sube con otra dirección). Sin esto la copia 4:5 hecha con IA quedaba colgando de la ruta vieja, no se
 * encontraba, y el carrusel salía difuminado o con la medida mala. `mapa`: ruta vieja → nueva. Pura.
 */
export function renombrarAdaptados(adaptados, mapa) {
  if (!adaptados || !mapa?.size) return adaptados;
  return Object.fromEntries(Object.entries(adaptados).map(([k, v]) => {
    const corte = k.indexOf("|");
    const src = k.slice(corte + 1);
    return [mapa.has(src) ? `${k.slice(0, corte)}|${mapa.get(src)}` : k, v];
  }));
}

/** YouTube sólo publica video; TikTok, video o fotos (por PostPeer). Ninguna de las dos, historias ni directos. */
const SOLO_VIDEO = new Set(["youtube"]);
const SIN_HISTORIAS = new Set(["tiktok", "youtube"]);

/**
 * ¿Entra SOLA esta red en la publicación (redes por defecto)? Todas las conectadas, salvo lo que la red no puede llevar:
 * historias y directos no van a TikTok ni a YouTube, y YouTube necesita un video (o, si aún no se subió nada, un reel,
 * que lo tendrá). TikTok entra también con FOTOS: antes se elegía a mano y, como nadie lo marcaba, las fotos y los
 * carruseles de los clientes con TikTok conectado no salían allí (la agencia lo pidió: «que siempre estén las tres»).
 */
export function redAdmite(post, red) {
  if (SIN_HISTORIAS.has(red) && ["historia", "live"].includes(post?.format)) return false;
  if (!SOLO_VIDEO.has(red)) return true;
  const medios = mediosDe(post);
  return medios.length ? medios.some((m) => m.tipo === "video") : post?.format === "reel";
}

/** Las fotos que salen en TikTok: las de la publicación si no lleva video (sin video no hay mezcla posible). */
export function fotosTikTok(post) {
  const medios = mediosDe(post);
  return medios.some((m) => m.tipo === "video") ? [] : medios.filter((m) => m.tipo === "imagen");
}

/**
 * El título de unas fotos en TikTok: la primera línea del texto, cortada por
 * palabras a 90 caracteres. El texto entero va en la descripción.
 */
export function tituloTikTok(post) {
  const max = LIMITES.tiktok.tituloFoto;
  const primera = String(post?.descripcion || post?.script || "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (primera.length <= max) return primera;
  const corte = primera.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max / 2 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

/**
 * Las redes por defecto: TODAS las que el cliente tiene conectadas y
 * pueden llevar la publicación. Antes eran Instagram y Facebook, o sólo
 * Instagram si la publicación no decía nada, y el TikTok conectado del
 * cliente se quedaba fuera sin que nadie lo decidiera.
 */
export function redesPorDefecto(conectadas = [], post = {}) {
  const lista = Object.keys(REDES).filter((r) => conectadas.includes(r) && redAdmite(post, r));
  return lista.length ? lista : ["instagram"];
}

/** Las redes de una publicación: las elegidas o, si nadie eligió, las de por defecto. */
export function redesDe(post, conectadas = []) {
  return Array.isArray(post?.redes) && post.redes.length ? post.redes : redesPorDefecto(conectadas, post);
}

/** Las imágenes o videos de la historia que acompaña al post, con la forma de `mediosDe`. */
export function historiasDe(post) {
  return mediosDe({ medios: Array.isArray(post?.historias) ? post.historias : [] });
}

/**
 * La encajada después de que la imagen del post cambie: «rehacer» si la que se hizo sigue puesta y salió de otra imagen,
 * «crear» si es la primera imagen y aún no hay historias, null si no hay nada que hacer. `encajada`: { de, src }, de
 * qué imagen salió y cuál es. Pura.
 */
export function queHacerConLaEncajada({ antes, ahora, historias = [], encajada = null }) {
  if (!ahora || antes === ahora) return null;
  if (encajada?.src && encajada.de !== ahora && historias.some((h) => h.src === encajada.src)) return "rehacer";
  return !antes && !historias.length ? "crear" : null;
}

/** ¿Sale también como historia? Sólo un post (no una historia ni un directo) con historias preparadas. */
export const conHistoria = (post) =>
  Boolean(post?.historiaTambien) && !["historia", "live"].includes(post?.format) && historiasDe(post).length > 0;

/**
 * Lo que se publica de una publicación en cada red: la publicación y, si
 * se pidió, su historia. TikTok y YouTube no tienen historias por API.
 */
export function piezasDe(post, redes = post?.redes ?? ["instagram"]) {
  const salida = [];
  for (const red of redes) {
    salida.push({ red, variante: "post" });
    if (conHistorias(red) && conHistoria(post)) salida.push({ red, variante: "historia" });
  }
  return salida;
}

/** La publicación tal como sale en una variante: la historia es otra publicación con los medios de la historia. */
export function publicacionDeVariante(post, variante = "post") {
  if (variante !== "historia") return post;
  return { ...post, format: "historia", medios: historiasDe(post), image: null, colaboradores: [] };
}

/** A qué hora sale una variante: la historia, unos minutos después del post. */
export function momentoDeVariante(fecha, hora, post, variante = "post", zona = zonaDelEspacio()) {
  const base = momentoPublicacion(fecha, hora, zona);
  if (!base || variante !== "historia") return base;
  const retraso = Number.isFinite(Number(post?.historiaRetraso)) ? Math.min(Math.max(Number(post.historiaRetraso), 0), 240) : RETRASO_HISTORIA_MIN;
  return new Date(Date.parse(base) + retraso * 60_000).toJSON();
}

/**
 * A qué forma hay que llevar las imágenes en una red: «feed» (4:5 a
 * 1.91:1) o «historia» (9:16). null si esa red las acepta como vengan.
 */
export function objetivoDe(post, red) {
  if (red === "instagram") {
    const d = destinoInstagram(post);
    if (d === "historia") return "historia";
    if (d === "imagen" || d === "carrusel") return "feed";
    return null;
  }
  if (red === "facebook" && post?.format === "historia") return "historia";
  return null;
}

/** ¿Esta imagen hay que encajarla para ese objetivo? Sin medidas no se sabe: se mide al programar. */
export function necesitaAjuste(medio, objetivo) {
  if (medio?.tipo !== "imagen" || !objetivo || !medio.ancho || !medio.alto) return false;
  const r = medio.ancho / medio.alto;
  const P = objetivo === "historia" ? PROPORCION_HISTORIA : PROPORCION_FEED;
  return r < P.min || r > P.max;
}

/**
 * El tamaño al que se lleva una imagen que no cabe (puro, para probarlo):
 * historia 1080×1920; feed, 1080×1350 si es demasiado alta y 1080×566 si
 * es demasiado ancha. Lo que ya cabe se queda como está.
 */
export function medidasAjuste(ancho, alto, objetivo) {
  if (objetivo === "historia") return { ancho: 1080, alto: 1920 };
  const r = ancho / alto;
  if (r < PROPORCION_FEED.min) return { ancho: 1080, alto: 1350 };
  if (r > PROPORCION_FEED.max) return { ancho: 1080, alto: 566 };
  return { ancho, alto };
}

/** La clave de una copia adaptada: por objetivo y por imagen original. */
export const claveAdaptado = (objetivo, src) => `${objetivo}|${src}`;

/**
 * Los medios que salen en una red, con las copias adaptadas en lugar de
 * los originales cuando las hay. El original no se toca: la página de
 * aprobación, el cliente y las demás redes lo ven tal cual.
 */
export function mediosParaRed(post, red, variante = "post") {
  const p = publicacionDeVariante(post, variante);
  const medios = mediosDe(p);
  const objetivo = objetivoDe(p, red);
  if (!objetivo) return medios;
  return medios.map((m) => {
    const a = post?.adaptados?.[claveAdaptado(objetivo, m.src)];
    return a?.src && m.tipo === "imagen" ? { ...m, src: a.src, ancho: a.ancho, alto: a.alto, original: m.src } : m;
  });
}

export const contarHashtags = (texto) => (String(texto ?? "").match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
export const contarMenciones = (texto) => (String(texto ?? "").match(/(^|\s)@[\w.]+/g) ?? []).length;

/**
 * El texto que sale en una red: la descripción, más los hashtags si no
 * van en el primer comentario. Facebook puede llevar su propio texto.
 */
export function textoPara(post, red = "instagram") {
  const base = red === "facebook" && post?.textoFacebook?.trim()
    ? post.textoFacebook
    : String(post?.descripcion || post?.script || "");
  const hashtags = String(post?.hashtagsFinales ?? "").trim();
  if (!hashtags || post?.hashtagsEnComentario) return base.trim();
  // No se duplican si la descripción ya los trae al final.
  if (base.includes(hashtags)) return base.trim();
  return `${base.trim()}\n\n${hashtags}`.trim();
}

/** El primer comentario que se publica tras el post (Instagram). */
export function primerComentario(post) {
  const partes = [];
  if (post?.primerComentario?.trim()) partes.push(post.primerComentario.trim());
  if (post?.hashtagsEnComentario && post?.hashtagsFinales?.trim()) partes.push(post.hashtagsFinales.trim());
  return partes.join("\n\n");
}

// ------------------------------------------------------------
// YouTube
// ------------------------------------------------------------

/** YouTube rechaza «<» y «>» en el título y la descripción: se cambian por comillas angulares. */
const sinAngulos = (t) => String(t ?? "").replace(/</g, "‹").replace(/>/g, "›");

/** Los bytes de un texto en UTF-8: es como cuenta YouTube la descripción. */
export const bytesDe = (texto) => new TextEncoder().encode(String(texto ?? "")).length;

/**
 * ¿Sale como Short? Un reel o una historia, vertical (o cuadrado) y de 60
 * segundos o menos. Lo que no se sabe no lo impide: un reel es vertical
 * por definición, y la duración sólo se conoce si el navegador la midió
 * al programar. YouTube decide al final; `#Shorts` es la pista.
 */
export function esShortYouTube(post) {
  if (!["reel", "historia"].includes(post?.format)) return false;
  const video = mediosDe(post).find((m) => m.tipo === "video");
  if (!video) return false;
  if (video.ancho && video.alto && video.ancho > video.alto) return false;
  return !(video.duracion > LIMITES.youtube.shortMaxSeg);
}

/**
 * El título del video: la primera línea del texto (lo que engancha), o el
 * título de la publicación, o la idea. Hasta 100 caracteres, cortado en
 * una palabra entera, y sin «<» ni «>».
 */
export function tituloYouTube(post) {
  // Lo que preparó preparar_youtube (el video de una canción: su título) manda.
  if (String(post?.youtube?.titulo ?? "").trim()) return sinAngulos(post.youtube.titulo).replace(/\s+/g, " ").trim().slice(0, LIMITES.youtube.titulo);
  const primera = String(post?.descripcion || post?.script || "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const base = sinAngulos(primera || post?.title || post?.idea || "").replace(/\s+/g, " ").trim();
  const max = LIMITES.youtube.titulo;
  if (base.length <= max) return base;
  const corte = base.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max * 0.6 ? corte.slice(0, espacio) : corte).trim()}…`;
}

/** La descripción: el texto con sus hashtags y, si es un Short, `#Shorts` si no lo lleva ya. */
export function descripcionYouTube(post) {
  const preparada = String(post?.youtube?.descripcion ?? "").trim();
  const texto = sinAngulos(preparada || textoPara(post, "youtube"));
  if (!esShortYouTube(post) || /#shorts\b/i.test(`${texto} ${tituloYouTube(post)}`)) return texto;
  return `${texto}\n\n#Shorts`.trim();
}

/**
 * Las etiquetas del video: los hashtags, sin «#», sin repetir, hasta 500
 * caracteres entre todas (YouTube cuenta la coma que las separa).
 */
export function etiquetasYouTube(post) {
  // Las etiquetas propias de YouTube («Configuración de YouTube» o preparar_youtube) mandan; sin ellas, los hashtags.
  const propias = Array.isArray(post?.youtube?.etiquetas) ? post.youtube.etiquetas.map((t) => String(t).replace(/^#/, "").trim()).filter(Boolean) : [];
  const tags = [...new Set(propias.length ? propias : (String(post?.hashtagsFinales ?? "").match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.slice(1)))];
  const salida = [];
  let total = 0;
  for (const t of tags) {
    const costo = t.length + (salida.length ? 1 : 0);
    if (total + costo > LIMITES.youtube.etiquetas) break;
    salida.push(t);
    total += costo;
  }
  return salida;
}

// ------------------------------------------------------------
// La «Configuración de YouTube» de una publicación (`post.youtube`)
// ------------------------------------------------------------

/** Las categorías de YouTube que tienen sentido para la agencia (su id y su nombre). */
export const CATEGORIAS_YOUTUBE = Object.freeze([
  ["10", "Música"], ["22", "Gente y blogs"], ["24", "Entretenimiento"], ["27", "Educación"], ["26", "Consejos y estilo"],
  ["19", "Viajes y eventos"], ["17", "Deportes"], ["2", "Autos y vehículos"], ["28", "Ciencia y tecnología"], ["29", "ONG y activismo"],
  ["1", "Cine y animación"], ["23", "Comedia"], ["25", "Noticias y política"], ["15", "Mascotas y animales"], ["20", "Videojuegos"],
]);
export const PRIVACIDADES_YOUTUBE_POST = Object.freeze([["public", "Público"], ["unlisted", "No listado"], ["private", "Privado"]]);

/**
 * Lo que guarda una publicación de YouTube, limpio: { titulo, descripcion (propia; vacía = el mismo texto), etiquetas,
 * categoria, privacidad, miniatura (/api/media/clientes/…), playlistId, playlist (su nombre), primerComentario, ia
 * (contenido sintético realista), publicarEl }. Lo vacío no se escribe. Pura.
 */
export function limpiarYouTube(y) {
  if (!y || typeof y !== "object" || Array.isArray(y)) return undefined;
  const t = (v, max) => String(v ?? "").replace(/\r/g, "").slice(0, max);
  const etiquetas = (Array.isArray(y.etiquetas) ? y.etiquetas : String(y.etiquetas ?? "").split(","))
    .map((x) => String(x).replace(/^#/, "").trim()).filter(Boolean).slice(0, 60).map((x) => x.slice(0, 100));
  const miniatura = /^\/api\/media\/clientes\/[^\s"'<>]{1,300}$/.test(String(y.miniatura ?? "")) && !String(y.miniatura).includes("..") ? String(y.miniatura) : "";
  const salida = {
    titulo: t(y.titulo, LIMITES.youtube.titulo).replace(/\s+/g, " ").trim(),
    descripcion: t(y.descripcion, 10000).trim(),
    ...(etiquetas.length ? { etiquetas: [...new Set(etiquetas)] } : {}),
    categoria: CATEGORIAS_YOUTUBE.some(([id]) => id === String(y.categoria)) ? String(y.categoria) : "",
    privacidad: PRIVACIDADES_YOUTUBE_POST.some(([id]) => id === y.privacidad) ? y.privacidad : "",
    miniatura,
    playlistId: /^[\w-]{1,100}$/.test(String(y.playlistId ?? "")) ? String(y.playlistId) : "",
    playlist: t(y.playlist, 150).trim(),
    primerComentario: t(y.primerComentario, 10000).trim(),
    ...(y.ia === true ? { ia: true } : {}),
    publicarEl: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(String(y.publicarEl ?? "")) ? String(y.publicarEl) : "",
  };
  const limpio = Object.fromEntries(Object.entries(salida).filter(([, v]) => v !== "" && v !== undefined));
  return Object.keys(limpio).length ? limpio : undefined;
}

/**
 * Los HUECOS sin llenar de un texto: «[COMPLETAR …]», «[PEGAR …]», «[PENDIENTE]», «[ENLACE …]», «[AÑADIR …]»… (lo que deja
 * quien lo escribió para que otro lo complete). Una publicación con alguno no se programa. → [textos]. Pura.
 */
export function huecosSinLlenar(texto) {
  return [...String(texto ?? "").matchAll(/\[(?:COMPLETAR|PEGAR|PENDIENTE|ENLACE|AÑADIR|AGREGAR|PONER|ESCRIBIR|FALTA|TODO)\b[^\]\n]{0,120}\]/gi)].map((m) => m[0]);
}

/** Los hashtags que YouTube enseña ENCIMA del título: los tres primeros de la descripción (o del título). Pura. */
export function hashtagsSobreTitulo(post) {
  const texto = `${tituloYouTube(post)} ${descripcionYouTube(post)}`;
  return [...new Set(texto.match(/#[\p{L}\p{N}_]+/gu) ?? [])].filter((h) => h.toLowerCase() !== "#shorts").slice(0, 3);
}

/** La miniatura del video en YouTube: la de su configuración o la portada de la publicación (una imagen subida). Pura. */
export function miniaturaYouTube(post) {
  const m = String(post?.youtube?.miniatura || post?.portada || "");
  // La portada que escogió la aplicación para el feed no va a YouTube: allí se escoge aparte, o la pone YouTube.
  if (!post?.youtube?.miniatura && esPortadaAuto(post)) return "";
  return m.startsWith("/api/media/clientes/") && !/\.(mp4|mov|m4v|webm)(\?|$)/i.test(m) ? m : "";
}

/** El resumen de la cabecera del plegable: lo que cambia respecto a lo de siempre. Pura. */
export function resumenYouTube(post) {
  const y = post?.youtube ?? {};
  const cat = CATEGORIAS_YOUTUBE.find(([id]) => id === y.categoria)?.[1];
  const priv = PRIVACIDADES_YOUTUBE_POST.find(([id]) => id === y.privacidad)?.[1];
  return [
    esShortYouTube(post) ? "Short" : "video",
    y.titulo ? "título propio" : null,
    y.descripcion ? "texto propio" : "mismo texto",
    cat ?? null,
    priv ?? null,
    miniaturaYouTube(post) ? "miniatura" : null,
    y.playlistId ? "en una lista" : null,
  ].filter(Boolean).join(" · ");
}

/** Qué se publica en Instagram según el formato: feed, carrusel, reel o historia. */
export function destinoInstagram(post) {
  const medios = mediosDe(post);
  if (post?.format === "historia") return "historia";
  if (post?.format === "reel") return "reel";
  if (medios.length > 1) return "carrusel";
  return medios[0]?.tipo === "video" ? "reel" : "imagen";
}

// ------------------------------------------------------------
// La PORTADA de un reel: una imagen en un reel no es un medio más
// ------------------------------------------------------------
//
// Un reel de Instagram es UN video: nunca lleva imágenes. La imagen que se le pone a un reel que ya tiene su video es
// su portada (`portada`, que va como `cover_url`). Claude puso portadas 9:16 en seis reels con `poner_en_publicacion` y
// quedaron como `medios: [video, imagen]` con `portada: null`: salieron sin portada, y uno como un carrusel. La regla
// para PONER piezas vive en galeriaPura.js (`postConPiezas`); aquí, lo que la sostiene y la red de seguridad
// (`revisarPublicacion` con su arreglo «Usar la imagen como portada»). Una historia NO lleva portada (la API no la
// admite en las historias): una imagen en una historia con video sale como otra historia.

/**
 * ¿Sale como REEL y ya tiene su video? Un reel explícito con video, o una publicación con UN solo video (Instagram la
 * publica como reel). Un carrusel, una historia o un directo no. Pura.
 */
export function esReelConVideo(post) {
  if (["carrusel", "historia", "live"].includes(post?.format)) return false;
  const medios = mediosDe(post);
  if (!medios.some((m) => m.tipo === "video")) return false;
  return post?.format === "reel" || medios.length === 1;
}

/**
 * La publicación con `src` de PORTADA (sin fotograma elegido ni encuadre: la imagen manda) y sin esa imagen entre sus
 * medios, si estaba. Trabaja sobre `post.medios` tal cual, para no perder las marcas del video (`videoAnimado`,
 * `deReel`). Pura.
 */
export function conPortada(post, src) {
  const crudos = Array.isArray(post?.medios) && post.medios.length ? post.medios.filter((m) => m?.src) : mediosDe(post);
  const medios = crudos.filter((m) => m.src !== src);
  const base = medios.length === crudos.length ? post : conMedios(post, medios);
  return { ...base, portada: src, portadaMs: null, portadaEncuadre: 0 };
}

/**
 * La imagen suelta de un REEL (formato reel con su video y UNA imagen entre los medios) pasada a su portada → la
 * publicación nueva, o la misma si no toca (ninguna imagen, varias, o sin video). Pura.
 */
export function imagenDelReelAPortada(post) {
  if (post?.format !== "reel") return post;
  const medios = mediosDe(post);
  const imagenes = medios.filter((m) => m.tipo === "imagen");
  if (imagenes.length !== 1 || !medios.some((m) => m.tipo === "video")) return post;
  return conPortada(post, imagenes[0].src);
}

/**
 * La portada que hay que pasar a JPEG antes de que salga en Instagram (`cover_url` sólo lee JPEG; las piezas del
 * Estudio suelen ser PNG o WEBP) → su src, o null si no hay, ya es JPEG, no va a Instagram o no sale como reel. Pura.
 */
export function portadaPorConvertir(post, redes = []) {
  const p = typeof post?.portada === "string" ? post.portada : "";
  if (!p || !redes.includes("instagram") || esJPEG(p) || esVideo(p)) return null;
  return destinoInstagram(post) === "reel" ? p : null;
}

// ------------------------------------------------------------
// La portada REVISADA: que en el feed nunca quede un cuadro negro o borroso
// ------------------------------------------------------------
//
// Al programar (y justo antes de publicar) se mide la portada de lo que sale como video (lib/portadaNitida.js) y se apunta
// en `portadaRevision`: { video, portada (las que se miraron: si cambia una, ya no vale), auto (la escogió la aplicación,
// porque no había o no servía), problema («negra» | «lisa» | «borrosa» | ""), inicio (lo mismo, del PRIMER cuadro: es el
// que enseña TikTok), antes (la que se sustituyó) }.

/** El video que sale con una portada en el feed de esas redes, o null (una historia o un carrusel no la llevan). Pura. */
export function videoDelFeed(post, redes = []) {
  if (!esReelConVideo(post) || !redes.some((r) => esDeMeta(r) || r === "tiktok")) return null;
  return mediosDe(post).find((m) => m.tipo === "video");
}

/** La revisión de la portada si sigue valiendo (mismo video, misma portada), o null. Pura. */
export function revisionDePortada(post) {
  const r = post?.portadaRevision;
  return r?.video && (r.portada ?? "") === (post.portada ?? "") && mediosDe(post).find((m) => m.tipo === "video")?.src === r.video ? r : null;
}

/** ¿La portada que lleva la escogió la aplicación? Pura. */
export const esPortadaAuto = (post) => Boolean(post?.portada && post.portadaRevision?.auto && post.portadaRevision.portada === post.portada);

/** Sin la portada que se sacó de OTRO video: al cambiar el video, la escogida sola ya no es suya. Pura. */
export function sinPortadaDeOtro(post) {
  if (!esPortadaAuto(post) || revisionDePortada(post)) return post;
  return { ...post, portada: null, portadaRevision: null };
}

/** El video cuya portada falta revisar para esas redes, o null si no toca o ya se revisó. Pura. */
export const portadaPorRevisar = (post, redes = []) => (revisionDePortada(post) ? null : videoDelFeed(post, redes));

const PROBLEMAS_PORTADA = Object.freeze({ negra: "negra", lisa: "vacía", borrosa: "borrosa" });

/** Lo que conviene saber de la portada ya revisada → [frases]. Pura. */
export function avisosDePortada(post, redes = []) {
  const r = videoDelFeed(post, redes) && revisionDePortada(post);
  if (!r) return [];
  const salida = [];
  if (r.auto && redes.some(esDeMeta)) {
    salida.push(r.problema ? `Ningún fotograma del video sirve de portada (el mejor se ve ${PROBLEMAS_PORTADA[r.problema]}): sube una imagen.`
      : `${r.antes ? "La portada no se veía bien" : "No tenía portada"}: se le puso un fotograma nítido del video.`);
  }
  if (r.inicio && redes.includes("tiktok")) {
    salida.push(`TikTok enseña el primer fotograma, y se ve ${PROBLEMAS_PORTADA[r.inicio]}: cambia la portada en la app de TikTok.`);
  }
  return salida;
}

/**
 * Lo que impide publicar (errores) y lo que conviene saber (avisos),
 * para cada red elegida. Sin errores, se puede programar.
 */
export function revisarPublicacion(post, redes = post?.redes ?? ["instagram"], { navegador = false } = {}) {
  const errores = [];
  const avisos = [];
  // El arreglo de cada problema que lo tiene, por su texto: el panel lo
  // pinta como botón al lado (ver `aplicarArreglo`).
  const arreglos = {};
  const con = (lista, texto, arreglo) => { lista.push(texto); if (arreglo) arreglos[texto] = arreglo; };
  const medios = mediosDe(post);
  const videos = medios.filter((m) => m.tipo === "video");

  if (post?.format === "live") {
    errores.push("Un directo no se puede publicar por API: queda sólo como planificación.");
    return { errores, avisos, arreglos };
  }

  // Un reel es UN video: en Instagram la imagen que lleva junto a su video no sale y la portada se pierde (o, con el
  // formato cambiado, lo convierte en un carrusel roto). Una sola es casi siempre su PORTADA; varias, las láminas de un
  // carrusel. Es un ERROR también en el panel: con el arreglo a un toque, mejor que no salga a que salga mal. (TikTok,
  // Facebook y YouTube ya avisan de que sólo publican el video.)
  if (redes.includes("instagram") && post?.format === "reel" && videos.length) {
    const imagenes = medios.filter((m) => m.tipo === "imagen");
    if (imagenes.length === 1) {
      con(errores, "Un reel no lleva imágenes: ¿es la portada?", { codigo: "portada-reel", etiqueta: "Usar la imagen como portada" });
    } else if (imagenes.length > 1) {
      con(errores, `Un reel no lleva imágenes y éste tiene ${imagenes.length}: quítalas (la portada va en «Portada» del video) o publícalo como carrusel.`, { codigo: "formato:carrusel", etiqueta: "Publicarlo como carrusel" });
    }
  }

  // La portada que puso una persona se ve negra o borrosa (se midió al programar): no sale así.
  const portada = videoDelFeed(post, redes.filter(esDeMeta)) ? revisionDePortada(post) : null;
  if (portada?.problema && !portada.auto) {
    con(errores, `La portada del video se ve ${PROBLEMAS_PORTADA[portada.problema]}: así quedaría en el feed.`, { codigo: "portada-nitida", etiqueta: "Usar un fotograma nítido" });
  }
  avisos.push(...avisosDePortada(post, redes));

  if (redes.includes("instagram")) {
    const L = LIMITES.instagram;
    const texto = textoPara(post, "instagram");
    const deIG = mediosParaRed(post, "instagram");
    if (!medios.length) con(errores, "Instagram necesita al menos una imagen o un video.", { codigo: "medios", etiqueta: "Añadir imagen o video" });
    if (post?.format === "reel" && !videos.length) {
      con(errores, "Un reel necesita un video.", medios.length
        ? { codigo: medios.length > 1 ? "formato:carrusel" : "formato:post", etiqueta: medios.length > 1 ? "Publicarlo como carrusel" : "Publicarlo como post" }
        : null);
    }
    if (post?.format === "carrusel" && medios.length > 0 && medios.length < L.carruselMin) {
      con(errores, "Un carrusel necesita al menos 2 imágenes o videos.", { codigo: "formato:post", etiqueta: "Publicarlo como post" });
    }
    if (medios.length > L.carruselMax) {
      con(errores, `Instagram admite hasta ${L.carruselMax} elementos por ${post?.format === "historia" ? "tanda de historias" : "carrusel"}.`, { codigo: "recortar-medios", etiqueta: `Quedarse con los ${L.carruselMax} primeros` });
    }
    if (post?.format === "historia" && medios.length > 1) avisos.push(`Salen ${medios.length} historias seguidas, en este orden.`);
    if (post?.format === "historia" && texto) avisos.push("Una historia no muestra el texto: el texto va dentro de la imagen o el video.");
    if (texto.length > L.caracteres) {
      const mover = !post?.hashtagsEnComentario && String(post?.hashtagsFinales ?? "").trim() &&
        textoPara({ ...post, hashtagsEnComentario: true }, "instagram").length <= L.caracteres;
      con(errores, `El texto de Instagram tiene ${texto.length} caracteres; el máximo es ${L.caracteres}.`,
        mover ? { codigo: "hashtags-al-comentario", etiqueta: "Mover los hashtags al primer comentario" } : null);
    }
    const h = contarHashtags(texto) + (post?.hashtagsEnComentario ? contarHashtags(post?.hashtagsFinales) : 0);
    if (h > L.hashtags) {
      con(errores, `Instagram admite ${L.hashtags} hashtags y hay ${h}.`,
        contarHashtags(post?.hashtagsFinales) ? { codigo: "recortar-hashtags", etiqueta: `Dejar ${L.hashtags} hashtags` } : null);
    }
    if (contarMenciones(texto) > L.menciones) errores.push(`Instagram admite ${L.menciones} menciones.`);
    const objetivo = objetivoDe(post, "instagram");
    const fuera = deIG.find((m) => objetivo === "feed" && necesitaAjuste(m, "feed"));
    if (fuera) {
      if (navegador) avisos.push(`Una imagen mide ${fuera.ancho}×${fuera.alto}, fuera de lo que admite el feed (de 4:5 a 1.91:1): al programar se ajusta sola (${AJUSTES[post?.ajusteIG] ?? AJUSTES.difuminado}).`);
      else errores.push(`Una imagen mide ${fuera.ancho}×${fuera.alto}: el feed de Instagram acepta de 4:5 (vertical) a 1.91:1 (horizontal). Programa desde el panel, que la ajusta sola.`);
    }
    if (deIG.some((m) => m.tipo === "imagen" && !esJPEG(m.src))) {
      avisos.push("Instagram sólo acepta JPEG: las imágenes en otro formato se convierten al programar.");
    }
    if (portadaPorConvertir(post, ["instagram"])) avisos.push("Instagram sólo lee la portada en JPEG: se convierte al programar.");
    const colab = colaboradoresDe(post);
    if (colab.length > MAX_COLABORADORES) {
      con(errores, `Instagram admite hasta ${MAX_COLABORADORES} colaboradores y hay ${colab.length}.`, { codigo: "recortar-colaboradores", etiqueta: `Dejar los ${MAX_COLABORADORES} primeros` });
    }
    if (colab.length && post?.format === "historia") {
      con(avisos, "Las historias no llevan colaboradores: sólo se invitan en posts, carruseles y reels.", { codigo: "quitar-colaboradores", etiqueta: "Quitar colaboradores" });
    }
  }

  if (redes.includes("facebook")) {
    const texto = textoPara(post, "facebook");
    if (post?.format === "historia") {
      if (!medios.length) con(errores, "Una historia de Facebook necesita una imagen o un video.", quitarRed(redes, "facebook"));
    } else {
      if (!medios.length && !texto) con(errores, "Facebook necesita texto o al menos una imagen o un video.", quitarRed(redes, "facebook"));
      if (videos.length && medios.length > 1) avisos.push("Facebook no mezcla video y fotos en una publicación: se publicará sólo el video.");
    }
    if (texto.length > LIMITES.facebook.caracteres) errores.push("El texto de Facebook es demasiado largo.");
  }

  if (redes.includes("tiktok")) {
    // Se publica por PostPeer: un video, o fotos (una o un carrusel). No mezcla las dos cosas.
    const L = LIMITES.tiktok;
    const fotos = medios.filter((m) => m.tipo !== "video");
    if (["historia", "live"].includes(post?.format)) con(errores, "TikTok no publica historias ni directos desde la API.", quitarRed(redes, "tiktok"));
    else if (!medios.length) con(errores, "TikTok necesita un video o al menos una foto.", quitarRed(redes, "tiktok"));
    else if (videos.length) {
      if (fotos.length) avisos.push("TikTok no mezcla video y fotos: publica sólo el video.");
      const texto = textoPara(post, "tiktok");
      if (texto.length > L.caracteres) errores.push(`El texto de TikTok tiene ${texto.length} caracteres; el máximo es ${L.caracteres}.`);
    } else {
      if (fotos.length > L.fotosMax) con(errores, `TikTok admite hasta ${L.fotosMax} fotos por publicación y hay ${fotos.length}.`, quitarRed(redes, "tiktok"));
      const medidas = fotos.filter((m) => m.ancho > 0 && m.alto > 0).map((m) => ({ ...m, r: m.ancho / m.alto }));
      const fuera = medidas.find((m) => m.r < L.proporcionMin * 0.99 || m.r > L.proporcionMax * 1.01);
      if (fuera) con(errores, `Una foto mide ${fuera.ancho}×${fuera.alto}: TikTok acepta de 1:2.13 (muy vertical) a 2.13:1 (muy horizontal).`, quitarRed(redes, "tiktok"));
      else if (medidas.length > 1 && medidas.some((m) => Math.abs(m.r - medidas[0].r) / medidas[0].r > 0.01)) {
        con(errores, "En TikTok todas las fotos de un carrusel tienen que tener la misma proporción (por ejemplo, todas 4:5 o todas 9:16).", quitarRed(redes, "tiktok"));
      }
      const titulo = String(post?.descripcion || post?.script || "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
      if (titulo.length > L.tituloFoto) avisos.push(`En TikTok la primera línea es el título de las fotos y se corta a ${L.tituloFoto} caracteres; el texto entero va en la descripción.`);
      const texto = textoPara(post, "tiktok");
      if (texto.length > L.descripcionFoto) errores.push(`El texto de TikTok tiene ${texto.length} caracteres; con fotos el máximo es ${L.descripcionFoto}.`);
      avisos.push(fotos.length > 1
        ? `En TikTok sale como carrusel de ${fotos.length} fotos, con música que pone TikTok (se cambia en la app).`
        : "En TikTok sale como foto, con música que pone TikTok (se cambia en la app).");
    }
  }

  if (redes.includes("youtube")) {
    const L = LIMITES.youtube;
    if (!videos.length) con(errores, "YouTube sólo publica video: esta publicación no tiene ninguno.", quitarRed(redes, "youtube"));
    else {
      if (medios.length > 1) avisos.push("YouTube publica un solo video: sale el primero.");
      if (!tituloYouTube(post)) errores.push("YouTube necesita un título: escríbelo en «Configuración de YouTube» (o la primera línea del texto lo es).");
      // Un hueco sin llenar («[COMPLETAR el productor]») no sale: se publicaría tal cual.
      const huecos = huecosSinLlenar(`${tituloYouTube(post)}\n${descripcionYouTube(post)}\n${post?.youtube?.primerComentario ?? ""}`);
      if (huecos.length) errores.push(`Hay ${huecos.length === 1 ? "un hueco" : `${huecos.length} huecos`} sin llenar en lo de YouTube (${huecos.slice(0, 3).join(", ")}): complétal${huecos.length === 1 ? "o" : "os"} antes de programarla.`);
      if (String(post?.youtube?.titulo ?? "").length > L.titulo) errores.push(`El título de YouTube pasa de ${L.titulo} caracteres.`);
      const bytes = bytesDe(descripcionYouTube(post));
      if (bytes > L.descripcionBytes) {
        errores.push(`La descripción de YouTube ocupa ${bytes} bytes; el máximo es ${L.descripcionBytes} (cada tilde o emoji cuenta más de uno).`);
      }
      const primera = String(post?.descripcion || post?.script || "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
      if (!String(post?.youtube?.titulo ?? "").trim() && primera.length > L.titulo) avisos.push(`La primera línea tiene ${primera.length} caracteres: el título de YouTube se corta a ${L.titulo}.`);
      if (/[<>]/.test(`${post?.descripcion ?? ""}${post?.hashtagsFinales ?? ""}`)) avisos.push("YouTube no admite «<» ni «>»: se cambian por ‹ y ›.");
      if (esShortYouTube(post)) avisos.push("En YouTube sale como Short (vertical y de hasta 3 minutos): se le añade #Shorts si no lo lleva.");
      else if (["reel", "historia"].includes(post?.format)) avisos.push("En YouTube sale como video normal, no como Short: es horizontal o dura más de 3 minutos.");
    }
  }

  // La historia que acompaña al post.
  if (post?.historiaTambien && !["historia", "live"].includes(post?.format)) {
    const hs = historiasDe(post);
    if (!hs.length) {
      con(errores, "Marcaste «también como historia», pero no hay ninguna imagen de historia: créala con IA o usa la del post.", { codigo: "sin-historia", etiqueta: "No publicar historia" });
    }
    else if (hs.length > LIMITES.instagram.carruselMax) errores.push(`Como mucho ${LIMITES.instagram.carruselMax} historias por publicación.`);
    else if (redes.every((r) => !conHistorias(r))) avisos.push(`${redes.map((r) => REDES[r]?.nombre ?? r).join(" y ")} no ${redes.length > 1 ? "tienen" : "tiene"} historias por API: la historia saldrá sólo en Instagram y Facebook.`);
  }

  return { errores, avisos, arreglos };
}

/** «Quitar esta red», sólo si queda otra: quitar la única no arregla nada. */
const quitarRed = (redes, red) => (redes.length > 1 ? { codigo: `quitar-red:${red}`, etiqueta: `Quitar ${REDES[red].nombre}` } : null);

/**
 * Aplica el arreglo de un problema (el `codigo` de `revisarPublicacion`)
 * y devuelve la publicación nueva. Sólo toca lo que dice el arreglo: lo
 * escrito no se reescribe. «medios» no cambia nada: lo resuelve el panel
 * abriendo la subida.
 */
export function aplicarArreglo(post, codigo) {
  const [accion, valor] = String(codigo).split(":");
  const redes = Array.isArray(post?.redes) && post.redes.length ? post.redes : ["instagram"];
  switch (accion) {
    case "formato": return { ...post, format: valor };
    case "recortar-medios": return conMedios(post, mediosDe(post).slice(0, LIMITES.instagram.carruselMax));
    case "hashtags-al-comentario": return { ...post, hashtagsEnComentario: true };
    case "recortar-hashtags": {
      const enTexto = post?.hashtagsEnComentario ? 0 : contarHashtags(post?.descripcion || post?.script);
      const libres = Math.max(0, LIMITES.instagram.hashtags - enTexto);
      const tags = String(post?.hashtagsFinales ?? "").match(/#[\p{L}\p{N}_]+/gu) ?? [];
      return { ...post, hashtagsFinales: tags.slice(0, libres).join(" ") };
    }
    case "recortar-colaboradores": return { ...post, colaboradores: colaboradoresDe(post).slice(0, MAX_COLABORADORES) };
    case "quitar-colaboradores": return { ...post, colaboradores: [] };
    case "quitar-red": return { ...post, redes: redes.filter((r) => r !== valor) };
    case "sin-historia": return { ...post, historiaTambien: false };
    // Sin portada, al programar se escoge el mejor fotograma.
    case "portada-nitida": return { ...post, portada: null, portadaMs: null, portadaEncuadre: 0, portadaRevision: null };
    // La imagen suelta de un reel, de entre sus medios a su portada (la regla de `imagenDelReelAPortada`).
    case "portada-reel": return imagenDelReelAPortada(post);
    default: return post;
  }
}

/**
 * Los campos de una publicación que puede ver el CLIENTE en su enlace.
 * Lista blanca a propósito: antes se mandaba la publicación entera, y con
 * ella el «Comentario interno» de la agencia y la idea para la IA. Un
 * campo nuevo no sale al cliente hasta que alguien lo añada aquí.
 */
const CAMPOS_PUBLICOS = [
  "id", "format", "title", "descripcion", "script", "guion", "hashtagsFinales", "hashtagsEnComentario",
  "primerComentario", "image", "medios", "portada", "publishTime", "redes", "actualizadaAt", "anterior",
  "historias", "historiaTambien",
  // El ejemplo que abre el cliente mientras no hay contenido (sólo se enseña si es un enlace http).
  "referenceLink",
  // Lo que irá escrito sobre la pieza: con sólo la idea, ayuda al cliente a imaginarla.
  "textoPieza",
];

/**
 * Qué se le pide al cliente: la IDEA o la PIEZA FINAL. Es LA regla (lib/aprobacion.js la usa como `tipoAprobacion`; vive
 * aquí para que el enlace del cliente la aplique sin importar en círculo):
 *
 *   · «pieza» puesta: pieza.
 *   · «idea» que escogió una PERSONA en «¿Qué aprueba el cliente?» (`aprobacionElegida`): idea, aunque ya tenga archivo.
 *   · cualquier otra cosa: pieza si ya hay archivo, idea si no. También la «idea» que puso el SISTEMA (el lote de «Sólo
 *     las ideas al calendario», una copia repetida, lo de antes): vale mientras no haya pieza, y deja de valer en
 *     cuanto llega, venga por donde venga (el panel, el chat, el MCP, el servidor). Si no, el cliente veía la imagen
 *     con «Idea para aprobar» y su «sí» quedaba «por producir» para siempre. Pura.
 */
export function aprobacionQueSePide(post) {
  if (post?.aprobacion === "pieza") return "pieza";
  const conArchivo = mediosDe(post).length > 0;
  if (post?.aprobacion === "idea" && (post.aprobacionElegida === true || !conArchivo)) return "idea";
  return conArchivo ? "pieza" : "idea";
}

export function publicacionParaCliente(post) {
  const salida = {};
  for (const k of CAMPOS_PUBLICOS) if (post?.[k] !== undefined) salida[k] = post[k];
  // Qué se le pide: la idea o la pieza final (la regla de arriba, la misma que la pantalla y la aprobación).
  salida.aprobacion = aprobacionQueSePide(post);
  return salida;
}

export function diaParaCliente(dia) {
  return {
    date: dia?.date,
    dayName: dia?.dayName,
    weekNumber: dia?.weekNumber,
    concept: dia?.concept,
    posts: (dia?.posts ?? []).map(publicacionParaCliente),
  };
}

/** Todas las rutas de medios de una publicación: para autorizar el enlace público. */
export const rutasDeMedios = (post) => [
  ...mediosDe(post).map((m) => m.src),
  ...historiasDe(post).map((m) => m.src),
  ...(post?.portada ? [post.portada] : []),
  ...(post?.anterior?.image ? [post.anterior.image] : []),
];

/**
 * Al guardar una publicación a la que el cliente le pidió cambios: se
 * marca como ACTUALIZADA y se guarda lo de antes, para que el cliente
 * vea qué cambió en vez de releerlo todo. Sólo si cambió algo que él ve.
 */
export function marcarActualizada(antes, despues, ahora) {
  if (antes?.status !== "rejected") return despues;
  const vistos = ["descripcion", "guion", "hashtagsFinales", "image", "publishTime"];
  const cambio = vistos.some((k) => (antes?.[k] ?? "") !== (despues?.[k] ?? "")) ||
    JSON.stringify(mediosDe(antes)) !== JSON.stringify(mediosDe(despues));
  if (!cambio) return despues;
  return {
    ...despues,
    actualizadaAt: ahora,
    anterior: {
      descripcion: antes.descripcion ?? "",
      guion: antes.guion ?? "",
      hashtagsFinales: antes.hashtagsFinales ?? "",
      image: antes.image ?? null,
      publishTime: antes.publishTime ?? "",
    },
  };
}
