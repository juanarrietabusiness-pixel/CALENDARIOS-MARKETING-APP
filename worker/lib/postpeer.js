// ============================================================
// TikTok, YouTube e Instagram por PostPeer (postpeer.dev)
//
// INSTAGRAM (3-dic-2026, decisión de Juan): la EXCEPCIÓN para una cuenta sin página de Facebook (COMUNIDAD,
// @comunidad_cec). Meta sólo deja publicar un Instagram vinculado a una página; PostPeer entra con el inicio de sesión
// DIRECTO de Instagram, que no la pide (cuenta profesional: Empresa o Creador; las historias, sólo Empresa). La cuenta
// es `cuentas_sociales` red «instagram» con `datos.via` = «postpeer» y sin token; las demás siguen por Meta. Por
// PostPeer sale el feed (una imagen o un video), el carrusel (hasta 10, JPG/PNG/MP4/MOV), el reel (con su portada, el
// nombre del audio y colaboradores) y la historia (UNA por envío). No hay primer comentario ni métricas ni Bandeja
// para esa cuenta: eso es de Meta. Documentado en https://www.postpeer.dev/docs/platforms/instagram (leído el
// 3-dic-2026); SIN probar contra PostPeer de verdad.
//
// YOUTUBE (26-nov-2026, decisión de Juan): desde que conectó su canal en
// PostPeer, YouTube también sale por ahí (la app propia de Google, sin
// auditar, deja PRIVADO todo lo que sube). Igual que TikTok: la cuenta es
// `cuentas_sociales` red «youtube» con `datos.via` = «postpeer»; a su hora
// el cron la manda con `publishNow`, con el título, la descripción, las
// etiquetas, la privacidad, la categoría, «hecho para niños: no» y la
// miniatura (`mediaItems[].thumbnail`). Un vertical o cuadrado de hasta 3
// minutos lo cuenta YouTube como Short. Documentado en
// https://www.postpeer.dev/docs/platforms/youtube y /docs/posts/create-post
// (leído el 26-nov-2026); SIN probar contra PostPeer de verdad.
//
// La app propia de TikTok nunca pasó la auditoría: en Sandbox todo caía
// en el BORRADOR del cliente (o salía en «solo yo»), y alguien tenía que
// entrar a publicarlo. PostPeer publica con SU app, ya auditada, así que
// el video sale público. La integración de TikTok de antes (OAuth propio,
// subida por trozos, carrusel de fotos por dominio verificado) se quitó.
//
// LA CUENTA
//
// Cada cliente conecta su TikTok en PostPeer: se le crea un perfil con su
// nombre (`/profiles`), PostPeer da la dirección del permiso
// (`/connect/tiktok`) y, ya autorizado, la cuenta sale en
// `/connect/integrations`. Su id (`accountId`) se guarda como una cuenta
// más de `cuentas_sociales` (red «tiktok», `externo_id` = accountId,
// `datos.via` = «postpeer», SIN token: la llave es una sola, del Worker).
// Así el resto de la aplicación —redes por defecto, «¿Qué sale y dónde?»,
// la cola— no tiene que saber nada de PostPeer.
//
// PUBLICAR
//
// La hora la sigue cumpliendo el cron, como en las demás redes: a su hora
// se manda con `publishNow`. No se usa `scheduledFor` de PostPeer a
// propósito: mover o cancelar en el calendario ya mueve o cancela la fila
// de la cola, y una publicación programada DENTRO de PostPeer habría que
// moverla o cancelarla también allí, o saldría igual.
//
// PostPeer DESCARGA el video —o las fotos: una, o un carrusel de hasta 32—
// de una dirección pública: la firmada de `/api/medio-publico/`, la misma
// que descarga Meta.
//
// Todo lo que se lee de PostPeer se lee con tolerancia (`datosDe`,
// `idDelPost`…): la documentación da los campos, no siempre el sobre en
// que llegan. Un campo que no llega no se inventa: se deja vacío.
// ============================================================

export const API_POSTPEER = "https://api.postpeer.dev/v1";

/** La privacidad que se pide: pública. La prueba es mirar el perfil. */
export const PRIVACIDAD_PUBLICA = "PUBLIC_TO_EVERYONE";

export const postpeerConfigurado = (env) => Boolean(env?.POSTPEER_API_KEY);

export class ErrorPostPeer extends Error {
  constructor(mensaje, estado = 0, { red = false } = {}) {
    super(mensaje || `PostPeer respondió ${estado}`);
    this.name = "ErrorPostPeer";
    this.estado = estado;
    // `red`: la petición no llegó a tener respuesta. Al CREAR una
    // publicación eso no es reintentable: no se sabe si PostPeer la recibió.
    this.sinRespuesta = red;
    this.transitorio = red || estado >= 500 || estado === 429;
  }
}

/** Lo que se le enseña a la agencia. */
export function mensajePostPeer(e) {
  if (!(e instanceof ErrorPostPeer)) return e?.message || "No se pudo completar la operación con PostPeer.";
  if (e.estado === 401 || e.estado === 403) return "PostPeer no aceptó la llave (POSTPEER_API_KEY). Revísala en Cloudflare.";
  if (e.estado === 402) return `PostPeer no tiene créditos para publicar: ${e.message}`;
  if (e.estado === 429) return "PostPeer limitó las peticiones. Se reintentará en unos minutos.";
  if (e.sinRespuesta) return e.message;
  return `PostPeer: ${e.message}`;
}

/** El motivo de un error de PostPeer, sea cual sea su forma. */
function motivoDe(datos, estado) {
  const e = datos?.error;
  if (typeof e === "string" && e) return datos?.message ? `${e}: ${datos.message}` : e;
  if (e && typeof e === "object") return e.message || e.code || JSON.stringify(e).slice(0, 300);
  if (datos?.message) return String(datos.message);
  return `respondió ${estado}`;
}

/** Una llamada a PostPeer. La llave va en la cabecera y en ningún otro sitio (ni en los errores). */
export async function postpeer(env, ruta, { metodo = "GET", cuerpo = null, params = null } = {}) {
  if (!postpeerConfigurado(env)) throw new ErrorPostPeer("Falta POSTPEER_API_KEY en el Worker.", 503);
  const u = new URL(`${API_POSTPEER}${ruta}`);
  for (const [k, v] of Object.entries(params ?? {})) if (v != null && v !== "") u.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetch(u.toString(), {
      method: metodo,
      headers: {
        "x-access-key": env.POSTPEER_API_KEY,
        ...(cuerpo ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch (e) {
    throw new ErrorPostPeer(`No se pudo contactar con PostPeer (${e.message}).`, 0, { red: true });
  }
  const datos = await res.json().catch(() => ({}));
  if (!res.ok || rechazoEnElCuerpo(datos, res.status)) throw new ErrorPostPeer(motivoDe(datos, res.status), res.status || 500);
  return datos;
}

/**
 * ¿Un 2xx que en realidad es un rechazo? Sólo si dice `success: false` CON
 * un motivo. Un 202 («aceptada, se está procesando») nunca lo es: un
 * carrusel de fotos llegaba con 202 y `success: false` sin motivo, se leía
 * como error —«PostPeer: respondió 202»— y la publicación sí había entrado.
 */
function rechazoEnElCuerpo(datos, estado) {
  if (datos?.success !== false || estado === 202) return false;
  return Boolean(datos?.error || datos?.message);
}

/** El contenido de una respuesta: dentro de `data` o suelto. */
export const datosDe = (r) => (r && typeof r === "object" && r.data && typeof r.data === "object" ? r.data : r ?? {});

// ------------------------------------------------------------
// La llave y las cuentas
// ------------------------------------------------------------

/** GET /health/auth: ¿vale la llave? */
export const comprobarLlave = (env) => postpeer(env, "/health/auth");

/** POST /profiles: un perfil por cliente, con su nombre. Devuelve su id. */
export async function crearPerfil(env, nombre) {
  const r = datosDe(await postpeer(env, "/profiles", { metodo: "POST", cuerpo: { name: String(nombre || "Cliente").slice(0, 100) } }));
  const id = r?.profile?.id ?? r?.id ?? "";
  if (!id) throw new ErrorPostPeer("PostPeer creó el perfil pero no devolvió su id.", 502);
  return String(id);
}

/** Las redes que van por PostPeer, con su nombre. */
export const REDES_POSTPEER = Object.freeze({ tiktok: "TikTok", youtube: "YouTube", instagram: "Instagram" });

/** La red de PostPeer que se pide (TikTok si no es una de las suyas). */
export const redPostPeer = (red) => (Object.hasOwn(REDES_POSTPEER, String(red)) ? red : "tiktok");

/** GET /connect/{red}: la dirección donde se autoriza la cuenta (TikTok, YouTube o Instagram, éste sin página de Facebook). */
export async function urlConexion(env, profileId, red = "tiktok") {
  const r = datosDe(await postpeer(env, `/connect/${redPostPeer(red)}`, { params: { profileId } }));
  const url = r?.url ?? r?.authUrl ?? "";
  if (!/^https:\/\//.test(String(url))) throw new ErrorPostPeer(`PostPeer no devolvió la dirección para conectar ${REDES_POSTPEER[red] ?? "la cuenta"}.`, 502);
  return String(url);
}
export const urlConexionTikTok = (env, profileId) => urlConexion(env, profileId, "tiktok");

/** Lo que se sabe de una integración, con los nombres que traiga. */
export function cuentaDeIntegracion(i = {}) {
  return {
    id: String(i.id ?? i.accountId ?? ""),
    plataforma: String(i.platform ?? i.provider ?? i.type ?? "").toLowerCase(),
    // Instagram no trae `username`: el usuario va en `displayName` (si parece un usuario, sin espacios).
    usuario: String(i.username ?? i.handle ?? i.platformUsername ?? (/^@?[\w.]{1,30}$/.test(String(i.displayName ?? "")) ? i.displayName : "")).replace(/^@/, ""),
    nombre: String(i.name ?? i.displayName ?? i.accountName ?? i.username ?? ""),
    avatar: String(i.avatar ?? i.avatarUrl ?? i.picture ?? i.profilePicture ?? i.imageUrl ?? ""),
  };
}

/** GET /connect/integrations: las cuentas de una red conectadas (de un perfil, si se da). */
export async function cuentasDeRed(env, profileId = null, red = "tiktok") {
  const r = datosDe(await postpeer(env, "/connect/integrations", { params: { profileId, ...(red === "tiktok" ? {} : { platform: red }), limit: 100 } }));
  const lista = Array.isArray(r) ? r : r?.integrations ?? [];
  // Una integración sin plataforma dicha cuenta como TikTok (lo único que había antes).
  return lista.map(cuentaDeIntegracion).filter((c) => c.id && (c.plataforma === red || (!c.plataforma && red === "tiktok")));
}
export const cuentasTikTok = (env, profileId = null) => cuentasDeRed(env, profileId, "tiktok");

/**
 * GET /youtube/accounts/{accountId}/playlists: las LISTAS DE REPRODUCCIÓN del canal → [{ id, titulo, privacidad }].
 * Se lee con tolerancia (sin probar contra un canal con listas el 26-nov-2026: los nombres salen de su documentación).
 */
export async function listasYouTube(env, accountId) {
  const r = datosDe(await postpeer(env, `/youtube/accounts/${encodeURIComponent(String(accountId))}/playlists`));
  const lista = Array.isArray(r) ? r : r?.playlists ?? r?.items ?? [];
  return lista.map((p) => ({
    id: String(p?.id ?? p?.playlistId ?? ""),
    titulo: String(p?.title ?? p?.name ?? p?.snippet?.title ?? "").slice(0, 150),
    privacidad: String(p?.privacy ?? p?.privacyStatus ?? p?.status?.privacyStatus ?? ""),
  })).filter((p) => p.id);
}

/** GET /tiktok/creator-info: qué deja hacer la cuenta (privacidad, duración, comentarios…). */
export async function infoCreador(env, accountId) {
  const r = datosDe(await postpeer(env, "/tiktok/creator-info", { params: { accountId } }));
  const info = r?.creatorInfo ?? r?.creator ?? r;
  return {
    privacidades: Array.isArray(info?.privacyLevelOptions) ? info.privacyLevelOptions.map(String) : null,
    sinComentarios: Boolean(info?.commentDisabled),
    sinDuo: Boolean(info?.duetDisabled),
    sinStitch: Boolean(info?.stitchDisabled),
    maxSegundos: Number.isFinite(Number(info?.maxVideoPostDurationSec)) && info?.maxVideoPostDurationSec != null ? Number(info.maxVideoPostDurationSec) : null,
    usuario: String(info?.creatorUsername ?? info?.username ?? "").replace(/^@/, ""),
    nombre: String(info?.creatorNickname ?? info?.nickname ?? ""),
  };
}

// ------------------------------------------------------------
// Publicar
// ------------------------------------------------------------

/**
 * Lo que la cuenta no deja, ANTES de gastar un crédito: si no admite
 * publicar en público (una cuenta privada no lo ofrece) o si el video pasa
 * de lo que admite. Devuelve el motivo, o null. Pura.
 */
export function problemaConCreador(info, { segundos = null } = {}) {
  if (info?.privacidades && !info.privacidades.includes(PRIVACIDAD_PUBLICA)) {
    return `La cuenta de TikTok no deja publicar en público (admite: ${info.privacidades.join(", ") || "nada"}). ¿Es una cuenta privada? Cámbiala a pública en TikTok.`;
  }
  if (info?.maxSegundos && Number.isFinite(segundos) && segundos > info.maxSegundos) {
    return `El video dura ${Math.round(segundos)} s y esta cuenta de TikTok admite hasta ${info.maxSegundos} s.`;
  }
  return null;
}

/**
 * El cuerpo de POST /posts para un video a TikTok, publicado en el acto y
 * en público. Pura: es lo que se enseña antes de la prueba. Los
 * interruptores de comentarios, dúos y stitch siguen lo que la cuenta
 * tiene apagado (si el creador los apagó, no se pueden encender).
 */
export function cuerpoPublicacion({ texto, accountId, urlVideo, info = {}, clave = "" }) {
  return {
    content: String(texto ?? ""),
    platforms: [{
      platform: "tiktok",
      accountId: String(accountId),
      platformSpecificData: {
        privacyLevel: PRIVACIDAD_PUBLICA,
        disableComment: Boolean(info.sinComentarios),
        disableDuet: Boolean(info.sinDuo),
        disableStitch: Boolean(info.sinStitch),
        draft: false,
      },
    }],
    mediaItems: [{ type: "video", url: String(urlVideo) }],
    publishNow: true,
    ...(clave ? { idempotencyKey: String(clave).slice(0, 200) } : {}),
  };
}

/**
 * El cuerpo de POST /posts para FOTOS en TikTok (una, o de 2 a 32 en
 * carrusel), en el acto y en público. En fotos `content` es el TÍTULO (90
 * caracteres) y el texto entero va en `description` (4.000). La música la
 * pone TikTok (`autoAddMusic`) y la portada es la primera foto. PostPeer
 * descarga cada imagen, la pasa a JPEG y la aloja él. Pura.
 */
export function cuerpoFotos({ titulo, descripcion, accountId, urls = [], info = {}, clave = "" }) {
  return {
    content: String(titulo ?? ""),
    platforms: [{
      platform: "tiktok",
      accountId: String(accountId),
      platformSpecificData: {
        description: String(descripcion ?? ""),
        privacyLevel: PRIVACIDAD_PUBLICA,
        disableComment: Boolean(info.sinComentarios),
        autoAddMusic: true,
        photoCoverIndex: 0,
        draft: false,
      },
    }],
    mediaItems: urls.map((url) => ({ type: "image", url: String(url) })),
    publishNow: true,
    ...(clave ? { idempotencyKey: String(clave).slice(0, 200) } : {}),
  };
}

/** Las privacidades de YouTube en PostPeer (`visibility`). */
export const VISIBILIDADES_YOUTUBE = Object.freeze(["public", "unlisted", "private"]);

/**
 * El cuerpo de POST /posts para un video a YOUTUBE, en el acto. `content` es la DESCRIPCIÓN; el título, las etiquetas,
 * la privacidad (`visibility`), la categoría («10» Música, «22» por defecto), `madeForKids` (siempre false: la agencia
 * publica para marcas) y la miniatura (`mediaItems[].thumbnail`, JPG o PNG de hasta 2 MB), en lo suyo. `clave`: la de
 * idempotencia (la fila de la cola: un reintento no la sube dos veces). Pura.
 */
export function cuerpoYouTube({ descripcion, titulo, etiquetas = [], visibilidad = "public", categoria = "22", accountId, urlVideo, urlMiniatura = "", clave = "", playlistId = "", primerComentario = "", ia = false }) {
  const tags = [];
  let total = 0;
  for (const t of (Array.isArray(etiquetas) ? etiquetas : []).map((x) => String(x).replace(/^#/, "").trim()).filter(Boolean)) {
    if (total + t.length + (tags.length ? 1 : 0) > 500) break;
    tags.push(t);
    total += t.length + (tags.length > 1 ? 1 : 0);
  }
  return {
    content: String(descripcion ?? ""),
    platforms: [{
      platform: "youtube",
      accountId: String(accountId),
      platformSpecificData: {
        title: String(titulo ?? "").replace(/[<>]/g, "").slice(0, 100),
        ...(tags.length ? { tags } : {}),
        visibility: VISIBILIDADES_YOUTUBE.includes(visibilidad) ? visibilidad : "public",
        categoryId: /^\d{1,3}$/.test(String(categoria)) ? String(categoria) : "22",
        madeForKids: false,
        // Contenido sintético REALISTA (lo pide YouTube); una letra animada no lo es.
        ...(ia === true ? { containsSyntheticMedia: true } : {}),
        ...(/^[\w-]{1,100}$/.test(String(playlistId ?? "")) ? { playlistId: String(playlistId) } : {}),
        ...(String(primerComentario ?? "").trim() ? { firstComment: String(primerComentario).trim().slice(0, 10000) } : {}),
      },
    }],
    mediaItems: [{ type: "video", url: String(urlVideo), ...(urlMiniatura ? { thumbnail: String(urlMiniatura) } : {}) }],
    publishNow: true,
    ...(clave ? { idempotencyKey: String(clave).slice(0, 200) } : {}),
  };
}

/**
 * El cuerpo de POST /posts para INSTAGRAM, en el acto. `destino`: «imagen» (feed, una imagen o un video), «carrusel»
 * (hasta 10), «reel» o «historia» (UNA: PostPeer publica una historia por envío). `content` es el texto (en una historia
 * Instagram no lo enseña y va vacío); la portada del reel (`coverUrl`, JPEG o PNG) manda sobre el fotograma
 * (`thumbOffset`); hasta 3 colaboradores, no en historias; el texto alternativo sólo en imágenes del feed. Pura.
 */
export function cuerpoInstagram({ texto = "", accountId, destino = "imagen", medios = [], colaboradores = [], portadaUrl = "", portadaMs = null, audio = "", alt = "", clave = "" }) {
  const historia = destino === "historia";
  const lista = (historia ? medios.slice(0, 1) : destino === "carrusel" ? medios.slice(0, 10) : medios.slice(0, 1))
    .map((m) => ({
      type: m.tipo === "video" ? "video" : "image", url: String(m.url),
      ...(m.tipo !== "video" && !historia && destino !== "reel" && String(alt).trim() ? { altText: String(alt).trim().slice(0, 1000) } : {}),
    }));
  const esVideo = lista.length === 1 && lista[0].type === "video";
  const colab = historia ? [] : (Array.isArray(colaboradores) ? colaboradores : []).map((u) => String(u).replace(/^@/, "").trim()).filter(Boolean).slice(0, 3);
  const datos = {
    ...(historia ? { contentType: "story" } : {}),
    ...(destino === "reel" ? { shareToFeed: true } : {}),
    ...(colab.length ? { collaborators: colab } : {}),
    ...(esVideo && !historia && /^https:\/\//.test(String(portadaUrl)) ? { coverUrl: String(portadaUrl) }
      : esVideo && !historia && Number.isFinite(portadaMs) && portadaMs >= 0 ? { thumbOffset: Math.round(portadaMs) } : {}),
    ...(destino === "reel" && String(audio).trim() ? { audioName: String(audio).trim().slice(0, 100) } : {}),
  };
  return {
    content: historia ? "" : String(texto ?? ""),
    platforms: [{ platform: "instagram", accountId: String(accountId), ...(Object.keys(datos).length ? { platformSpecificData: datos } : {}) }],
    mediaItems: lista,
    publishNow: true,
    ...(clave ? { idempotencyKey: String(clave).slice(0, 200) } : {}),
  };
}

/** POST /posts. Devuelve la respuesta tal cual: el id y el estado se leen con `leerPublicacion`. */
export const crearPublicacion = (env, cuerpo) => postpeer(env, "/posts", { metodo: "POST", cuerpo });

/** GET /posts/{postId}. */
export const consultarPublicacion = (env, postId) => postpeer(env, `/posts/${encodeURIComponent(postId)}`);

/**
 * GET /posts/ de UNA cuenta desde una fecha, las más nuevas primero (www.postpeer.dev/docs/api/posts/listPosts:
 * `accountId`, `createdAfter`, `limit` hasta 100, `offset`, `sort`; responde `{ success, total, posts }`). Hasta
 * `paginas` páginas de 100. Lo usa «Reintentar» para saber si lo que se da por fallido ya salió.
 */
export async function publicacionesDeCuenta(env, { accountId, desde, paginas = 3 }) {
  const todas = [];
  for (let p = 0; p < paginas; p++) {
    const r = await postpeer(env, "/posts/", { params: { accountId, createdAfter: desde, limit: 100, offset: p * 100, sort: "desc" } });
    const d = datosDe(r);
    const lista = [r?.posts, d?.posts, d?.items, Array.isArray(r?.data) ? r.data : null].find(Array.isArray) ?? [];
    todas.push(...lista);
    if (lista.length < 100) break;
  }
  return todas;
}

const textoComparable = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
const urlsDePublicacion = (p) => [...(Array.isArray(p?.mediaItems) ? p.mediaItems : []), ...(Array.isArray(p?.rawRequestBody?.mediaItems) ? p.rawRequestBody.mediaItems : [])]
  .flatMap((m) => [m?.url, m?.thumbnail]).filter(Boolean).map((u) => String(u).split("?")[0]);

/**
 * ¿Está ya en PostPeer lo que se va a reintentar? Entre las publicaciones de la cuenta, la que sea de la misma red y:
 * lleve la clave contra duplicados de la fila (la suya o la de un reintento, `<fila>-rN`), o el mismo archivo (la
 * dirección firmada termina en el nombre del archivo de R2, que lleva su huella), o el mismo texto (los 80 primeros
 * caracteres, de al menos 20). Una historia de Instagram sólo casa con una historia, y un post con un post.
 * → la lectura (`leerPublicacion`) de la mejor: publicada antes que en curso, y en curso antes que fallida; o null. Pura.
 */
export function yaEnPostPeer(posts, { red, clave = "", archivos = [], textos = [], historia = false }) {
  const finales = [...new Set(archivos.filter(Boolean).map((n) => `/${encodeURIComponent(String(n))}`))];
  const buscados = [...new Set(textos.map(textoComparable).filter((t) => t.length >= 20))];
  const casa = (p) => {
    const plataformas = Array.isArray(p?.platforms) ? p.platforms : [];
    const crudas = Array.isArray(p?.rawRequestBody?.platforms) ? p.rawRequestBody.platforms : [];
    const deLaRed = [...plataformas, ...crudas].some((x) => String(x?.platform ?? "").toLowerCase() === red);
    if ((plataformas.length || crudas.length) && !deLaRed) return false;
    if (red === "instagram") {
      const esHistoria = crudas.some((x) => x?.platformSpecificData?.contentType === "story");
      if (esHistoria !== Boolean(historia)) return false;
    }
    const k = String(p?.rawRequestBody?.idempotencyKey ?? p?.idempotencyKey ?? "");
    if (clave && k && (k === clave || k.startsWith(`${clave}-r`))) return true;
    if (finales.length && urlsDePublicacion(p).some((u) => finales.some((f) => u.endsWith(f)))) return true;
    return buscados.length > 0 && [p?.content, ...plataformas.map((x) => x?.content)].some((c) => buscados.includes(textoComparable(c)));
  };
  const lecturas = (Array.isArray(posts) ? posts : []).filter(casa).map((p) => leerPublicacion({ post: p }, red));
  return lecturas.find((l) => l.estado === "publicada") ?? lecturas.find((l) => l.estado === "en-curso") ?? lecturas.find((l) => l.estado === "fallida") ?? null;
}

const ESTADOS_HECHOS = new Set(["published", "success", "completed", "complete", "posted"]);
const ESTADOS_FALLIDOS = new Set(["failed", "error", "rejected", "cancelled", "canceled"]);

/**
 * Lo que dice una respuesta de PostPeer —la de crear, la de consultar o el
 * cuerpo de un webhook— sobre la publicación en TikTok. Pura.
 *
 *   { postId, estado: "publicada" | "fallida" | "en-curso", enlace, error, aviso, crudo }
 *
 * Manda lo de la PLATAFORMA (`platforms[]` de TikTok) sobre lo del post:
 * «partial» del post no dice nada si sólo va a una red.
 */
export function leerPublicacion(r, red = "tiktok") {
  const d = datosDe(r);
  const post = d?.post && typeof d.post === "object" ? d.post : d;
  const primero = [d?.posts, d?.items].find(Array.isArray)?.[0];
  const postId = String(post?.id ?? post?.postId ?? post?._id ?? d?.postId ?? d?.post_id ?? r?.postId ?? r?.id ?? primero?.id ?? primero?.postId ?? "") || null;
  const plataformas = [d?.platforms, post?.platforms, d?.results, post?.results].find(Array.isArray) ?? [];
  const tiktok = plataformas.find((p) => String(p?.platform ?? "").toLowerCase() === red) ?? plataformas[0] ?? null;
  const estadoPost = String(post?.status ?? d?.status ?? "").toLowerCase();
  // Instagram (y lo que no traiga `status` por red) dice `success` y, si falló, `error`.
  const estadoRed = String(tiktok?.status ?? (tiktok?.success === true && tiktok?.platformPostUrl ? "published" : tiktok?.success === false && tiktok?.error ? "failed" : "")).toLowerCase();
  const estado = estadoRed || estadoPost;
  const enlace = String(tiktok?.platformPostUrl ?? tiktok?.postUrl ?? tiktok?.url ?? post?.platformPostUrl ?? "");
  const error = String(tiktok?.errorMessage ?? post?.errorMessage ?? tiktok?.error ?? "") || null;
  const aviso = String(tiktok?.warningMessage ?? post?.warningMessage ?? "") || null;
  const privacidad = String(tiktok?.privacyLevel ?? tiktok?.platformSpecificData?.privacyLevel ?? "") || null;
  return {
    postId,
    estado: ESTADOS_HECHOS.has(estado) ? "publicada" : ESTADOS_FALLIDOS.has(estado) ? "fallida" : "en-curso",
    estadoPostPeer: estado || null,
    enlace: /^https:\/\//.test(enlace) ? enlace : "",
    error, aviso, privacidad,
  };
}

// ------------------------------------------------------------
// El webhook
// ------------------------------------------------------------

/** Cuánto puede estar desfasada la marca de tiempo de un aviso. */
export const DESFASE_MAX_MS = 5 * 60_000;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 de «<timestamp>.<cuerpo crudo>», como lo firma PostPeer: «sha256=<hex>». */
export async function firmaWebhook(secreto, marca, crudo) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `sha256=${hex(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(`${marca}.${crudo}`)))}`;
}

/** La marca de tiempo en milisegundos: PostPeer puede mandarla en segundos o en milisegundos. */
export function marcaEnMs(marca) {
  const n = Number(marca);
  if (!Number.isFinite(n) || n <= 0) {
    const t = Date.parse(String(marca ?? ""));
    return Number.isFinite(t) ? t : null;
  }
  return n < 1e12 ? n * 1000 : n;
}
