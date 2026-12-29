// ============================================================
// El kit de marca del Estudio: guardarlo, prepararlo con la IA desde el
// cerebro y revisar una pieza contra él
//
// Lo puro (limpiar, presets, pedidos y lecturas) vive en
// src/lib/kitMarca.js, que también usa la pantalla. Aquí lo que toca la
// base, R2 y la IA:
//
//   · GUARDAR: sólo lo que entiende `limpiarKit`, y el logo tiene que ser una
//     imagen de ESTE cliente que exista (la clave llega del navegador).
//   · PREPARAR: la guía visual sale del cerebro con `para: "imagen"` —nunca
//     las notas internas— más la ficha del cliente (rubro, colores, estilo).
//     Devuelve una PROPUESTA; no guarda nada: la persona la revisa y guarda.
//   · REVISAR: la IA MIRA la imagen (de la galería del cliente) con el kit
//     delante y dice qué respeta, qué no y qué añadir al pedido.
// ============================================================

import { llamarIA } from "../cerebro/ia.js";
import { buscar as buscarCerebro } from "../cerebro/cerebro.js";
import { pack } from "../cerebro/memoria.js";
import { claveDelCliente } from "./archivos.js";
import { modeloPorId, VOCES_OMNI } from "../../../src/lib/estudioCatalogo.js";
import { RECOMENDADO } from "../../../src/lib/motorDeVideo.js";
import { ErrorEstudio } from "./trabajos.js";
import { aBase64 } from "./gemini.js";
import { limpiarKit, kitVacio, pedidoDeKit, leerKit, pedidoDeRevision, leerRevision } from "../../../src/lib/kitMarca.js";
import { estudioParaElKit } from "../../../src/lib/estudioMercado.js";
import { pedidoDeKitDesdeImagenes, leerKitDesdeImagenes, MIN_MOODBOARD, MAX_MOODBOARD } from "../../../src/lib/kitDesdeImagenes.js";

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
const CONSULTA_VISUAL = "estilo visual identidad paleta colores hex fotografía iluminación composición tipografía logo evitar negativos";
const MAX_GUIA = 4_000;
/** Lo que Anthropic admite por imagen (5 MB en base64): con margen. */
const MAX_BYTES_REVISION = 3_600_000;

/** Lo que el kit necesita del estudio de mercado aprobado (vacío si no hay). No puede tumbar la preparación. */
async function estudioAprobado(acceso, clienteId) {
  try {
    const f = await acceso.leerUno("mercado_clientes", { client_id: clienteId });
    return estudioParaElKit(leerJSON(f?.estudio, null));
  } catch {
    return "";
  }
}

/** El kit guardado de un cliente (fila de `clients`). */
export const kitDe = (cliente) => limpiarKit(leerJSON(cliente?.kit_marca, {}));

/**
 * El LÉXICO de la marca (src/lib/lexico.js), sobre el kit GUARDADO. → el kit guardado (con `lexico` limpio).
 */
export async function guardarLexico(env, acceso, cliente, lexico) {
  return guardarKit(env, acceso, cliente, { ...kitDe(cliente), lexico }, { conLexico: true });
}

/**
 * Guarda el kit. El logo, si viene, tiene que ser una imagen de este cliente que exista. Los ESTILOS DE VIDEO guardados
 * (`estilosVideo`) sólo los cambian sus rutas (`conEstilos`, worker/lib/estudio/estilosVideo.js) y la identidad de video,
 * la suya (`conIdentidad`, worker/lib/estudio/identidadVideo.js) y los estilos de edición, la suya (`conEdicion`,
 * worker/lib/estudio/estilosEdicion.js): en lo demás se
 * conservan los guardados, así el kit abierto en otra pestaña antes de guardar un estilo no se lo lleva al guardarse.
 */
export async function guardarKit(env, acceso, cliente, entrada, { conEstilos = false, conLexico = false, conIdentidad = false, conEdicion = false, conCatalogo = false } = {}) {
  const kit = limpiarKit(entrada);
  // Los estilos de la marca y las temporadas, igual: sólo los cambian sus rutas (worker/lib/marca/manual.js, rutas/marca.js).
  if (!conCatalogo) {
    const k = kitDe(cliente);
    for (const campo of ["estilosMarca", "temporadas"]) {
      if (k[campo]?.length) kit[campo] = k[campo];
      else delete kit[campo];
    }
  } else if (kit.estilosMarca?.length) {
    // Los archivos de un estilo, sólo de ESTE cliente.
    kit.estilosMarca = kit.estilosMarca.map((e) => ({ ...e, archivos: (e.archivos ?? []).filter((a) => a.clave.startsWith(`clientes/${cliente.id}/estilos/`)) }));
  }
  if (!conEstilos) {
    const guardados = kitDe(cliente).estilosVideo;
    if (guardados?.length) kit.estilosVideo = guardados;
    else delete kit.estilosVideo;
  }
  // La identidad de video, igual: sólo la cambia su ruta (worker/lib/estudio/identidadVideo.js).
  if (!conIdentidad) {
    const guardada = kitDe(cliente).identidadVideo;
    if (guardada) kit.identidadVideo = guardada;
    else delete kit.identidadVideo;
  }
  // Los estilos de edición de los videos grabados, igual: sólo los cambia su ruta (worker/lib/estudio/estilosEdicion.js).
  if (!conEdicion) {
    const guardados = kitDe(cliente).estilosEdicion;
    if (guardados?.length) kit.estilosEdicion = guardados;
    else delete kit.estilosEdicion;
  }
  // El léxico de la marca, igual: sólo lo cambia su ruta (`guardarLexico`).
  if (!conLexico) {
    const guardado = kitDe(cliente).lexico;
    if (guardado?.length) kit.lexico = guardado;
    else delete kit.lexico;
  }
  // La voz, sólo una de las fijas de Google (la pantalla no ofrece otras; el servidor no se lo cree).
  if (kit.voz && !Object.hasOwn(VOCES_OMNI, kit.voz)) kit.voz = "";
  // Las referencias de cada tipo las manda el navegador: sólo claves de ESTE cliente (una ajena no llega a un motor).
  kit.referencias = Object.fromEntries(Object.entries(kit.referencias)
    .map(([id, claves]) => [id, claves.filter((c) => claveDelCliente(c, cliente.id))])
    .filter(([, claves]) => claves.length));
  // Las imágenes de los personajes, igual: sólo de ESTE cliente; un personaje sin ninguna, fuera.
  kit.personajes = kit.personajes
    .map((p) => ({ ...p, imagenes: p.imagenes.filter((c) => claveDelCliente(c, cliente.id)) }))
    .filter((p) => p.imagenes.length);
  // Las plantillas: su imagen tiene que ser de ESTE cliente.
  kit.plantillas = kit.plantillas.filter((p) => claveDelCliente(p.clave, cliente.id));
  // Las referencias del ESTILO DEL VIDEO: también sólo de ESTE cliente (las mira la IA que escribe el guion).
  if (kit.referenciasVideo) {
    kit.referenciasVideo = kit.referenciasVideo.filter((c) => claveDelCliente(c, cliente.id));
    if (!kit.referenciasVideo.length) delete kit.referenciasVideo;
  }
  // El modelo fijado del cliente: sólo uno que exista en el catálogo y sea de ese tipo.
  // (el de las historias es una imagen)
  // «recomendado» en video: este cliente no sigue el motor único de la agencia (src/lib/motorDeVideo.js).
  kit.modelos = Object.fromEntries(Object.entries(kit.modelos).filter(([tipo, id]) => (tipo === "video" && id === RECOMENDADO) || modeloPorId(id)?.tipo === (tipo === "historias" ? "imagen" : tipo)));
  // La fuente: el archivo tiene que estar en `fuentes/` de ESTE cliente y la muestra ser una imagen suya; si no, fuera.
  if (kit.fuente) {
    const f = kit.fuente;
    const ok = claveDelCliente(f.clave, cliente.id) && claveDelCliente(f.muestra, cliente.id)
      && (await env.MEDIA.head(f.clave)) && (await env.MEDIA.head(f.muestra));
    if (!ok) throw new ErrorEstudio("La fuente o su muestra no son de este cliente (o ya no existen). Súbela otra vez.", 400);
  }
  if (entrada?.logo) {
    const clave = claveDelCliente(entrada.logo, cliente.id);
    if (!clave) throw new ErrorEstudio("El logo tiene que ser una imagen de este cliente.", 400);
    const cabeza = await env.MEDIA.head(clave);
    if (!cabeza) throw new ErrorEstudio("La imagen del logo ya no existe.", 404);
    // Va de referencia a los motores: un SVG o un video no les sirven.
    const tipo = cabeza.httpMetadata?.contentType ?? "";
    if (tipo && !/^image\/(png|jpeg|webp)$/.test(tipo)) throw new ErrorEstudio("El logo tiene que ser una imagen PNG, JPG o WEBP.", 400);
    kit.logo = clave;
  }
  await acceso.actualizar("clients", { id: cliente.id }, { kit_marca: JSON.stringify(kit) });
  return kit;
}

/** Los tipos de fuente que se aceptan, por sus primeros bytes: → [tipo MIME, extensión]. */
export function tipoDeFuente(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const t = String.fromCharCode(...b.slice(0, 4));
  if (t === "wOF2") return ["font/woff2", "woff2"];
  if (t === "wOFF") return ["font/woff", "woff"];
  if (t === "OTTO") return ["font/otf", "otf"];
  if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || t === "true") return ["font/ttf", "ttf"];
  return null;
}
export const MAX_FUENTE = 3_000_000;

/** Sube la fuente de la marca a `clientes/<c>/fuentes/` (reconocida por sus bytes, ≤ 3 MB). → { clave, nombre }. */
export async function subirFuente(env, cliente, archivo) {
  if (!archivo || typeof archivo.arrayBuffer !== "function") throw new ErrorEstudio("Falta el archivo de la fuente.", 400);
  if (archivo.size > MAX_FUENTE) throw new ErrorEstudio("La fuente pesa más de 3 MB.", 413);
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const tipo = tipoDeFuente(bytes);
  if (!tipo) throw new ErrorEstudio("Eso no es una fuente: sube un archivo TTF, OTF, WOFF o WOFF2.", 415);
  const clave = `clientes/${cliente.id}/fuentes/${crypto.randomUUID()}.${tipo[1]}`;
  await env.MEDIA.put(clave, bytes, { httpMetadata: { contentType: tipo[0] } });
  const nombre = String(archivo.name ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 60);
  return { clave, nombre };
}

/** Lo que se sabe del cliente por su ficha (sin el cerebro): lo comparten «Preparar con IA» y el moodboard. */
const fichaDelCliente = (cliente) => [
  cliente.industry && `Rubro: ${cliente.industry}`,
  cliente.descripcion && `Descripción: ${String(cliente.descripcion).slice(0, 800)}`,
  cliente.audiencia && `Público: ${String(cliente.audiencia).slice(0, 400)}`,
].filter(Boolean).join("\n");

/** El lado de las copias que mira la IA en el moodboard: como las vistas del director (512 px). */
const LADO_MOODBOARD = 512;

/**
 * «Preparar desde imágenes»: la IA MIRA de 3 a 10 imágenes de la galería de ESTE cliente (su moodboard: las que le
 * gustan a la marca, suyas o subidas de otras cuentas) y PROPONE lo visual del kit —estilo, luz, paleta con su papel,
 * referencias de estilo genéricas y lo que nunca—. No guarda nada: la pantalla lo funde en el formulario
 * (`fundirMoodboard`) y una persona lo revisa. Va una copia reducida de cada una (miniaturas.js).
 */
export async function prepararKitDesdeImagenes(env, acceso, cliente, archivoIds) {
  const ids = [...new Set((Array.isArray(archivoIds) ? archivoIds : []).map((x) => String(x ?? "").slice(0, 80)).filter((x) => /^[\w-]{1,80}$/.test(x)))];
  if (ids.length < MIN_MOODBOARD) throw new ErrorEstudio(`Escoge al menos ${MIN_MOODBOARD} imágenes.`, 400);
  if (ids.length > MAX_MOODBOARD) throw new ErrorEstudio(`Como mucho ${MAX_MOODBOARD} imágenes.`, 400);
  // Sólo de ESTE cliente (la capa acota por dueño y aquí por cliente), imágenes de verdad y fuera de la papelera.
  const filas = await acceso.leerVarios("estudio_archivos", ["id", "clave", "mime", "tipo", "borrado_at"], "id", ids, { client_id: cliente.id });
  const validas = ids.map((id) => filas.find((f) => f.id === id))
    .filter((f) => f && !f.borrado_at && f.tipo === "imagen" && /^image\/(png|jpeg|webp)$/.test(String(f.mime ?? "")));
  if (validas.length < ids.length) throw new ErrorEstudio("Alguna de las imágenes no es de la galería de este cliente (o no es una foto: PNG, JPG o WEBP).", 400);
  // En el momento: miniaturas.js lee cuadros.js, que lee este archivo (estático sería un ciclo).
  const { miniaturaDe } = await import("./miniaturas.js");
  const bloques = [];
  for (const f of validas) {
    const m = await miniaturaDe(env, f.clave, { mime: f.mime, lado: LADO_MOODBOARD }).catch(() => null);
    if (m?.datos) bloques.push({ type: "image", source: { type: "base64", media_type: m.mime || "image/jpeg", data: m.datos } });
  }
  if (bloques.length < MIN_MOODBOARD) {
    throw new ErrorEstudio(`No se pudieron preparar las imágenes para mirarlas (salieron ${bloques.length} de ${validas.length}). Prueba otra vez en un momento, o con imágenes más ligeras.`, 503);
  }
  return proponerDesdeBloques(env, acceso, cliente, bloques);
}

/** Cuántas publicaciones de un Instagram se miran, y lo que pesa cada una como mucho. */
const FOTOS_INSTAGRAM = 8;
const MAX_BYTES_FOTO = 1_500_000;

/**
 * El mismo moodboard, con lo último de un INSTAGRAM (el de la marca): se leen sus publicaciones con la cuenta conectada
 * (`contenidoDe`), se miran las que mejor funcionaron y no se guarda nada en la galería. Sin probar contra Meta real.
 */
export async function prepararKitDesdeInstagram(env, acceso, cliente, usuario) {
  const { contenidoDe } = await import("../competencia.js");
  const { publicaciones } = await contenidoDe(env, acceso, cliente, usuario);
  const bloques = (await Promise.all(publicaciones.slice(0, FOTOS_INSTAGRAM + 2).map(async (p) => {
    const u = new URL(p.miniatura || "/", "https://x.invalid").searchParams.get("u");
    if (!u || !/^https:\/\/[^/]+\.(cdninstagram\.com|fbcdn\.net)\//.test(u)) return null;
    const res = await fetch(u).catch(() => null);
    const tipo = (res?.headers.get("content-type") ?? "").split(";")[0];
    if (!res?.ok || !/^image\/(jpeg|png|webp)$/.test(tipo)) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.byteLength && bytes.byteLength <= MAX_BYTES_FOTO ? { type: "image", source: { type: "base64", media_type: tipo, data: aBase64(bytes) } } : null;
  }))).filter(Boolean).slice(0, FOTOS_INSTAGRAM);
  if (bloques.length < MIN_MOODBOARD) throw new ErrorEstudio("Ese Instagram tiene muy pocas fotos que mirar. Sube entre 3 y 10 imágenes que te gusten.", 409);
  return proponerDesdeBloques(env, acceso, cliente, bloques);
}

/** La IA mira las imágenes y propone lo visual del kit. No guarda. */
async function proponerDesdeBloques(env, acceso, cliente, bloques) {
  const r = await llamarIA(env, acceso, cliente, {
    prompt: [...bloques, { type: "text", text: pedidoDeKitDesdeImagenes({ marca: cliente.name, rubro: cliente.industry ?? "", n: bloques.length, actual: kitDe(cliente), ficha: fichaDelCliente(cliente) }) }],
    salida: 1600,
    funcion: "kit desde imágenes",
  });
  const leido = leerKitDesdeImagenes(r.texto);
  if (!leido) throw new ErrorEstudio("La IA no devolvió un estilo que se pueda leer. Inténtalo otra vez.", 502);
  return { ...leido, vistas: bloques.length, modelo: r.modelo, aviso: r.aviso };
}

/** La IA propone el kit y un preset por tipo de contenido a partir del cerebro y la ficha. No guarda nada. */
export async function prepararKit(env, acceso, cliente) {
  let guia = "";
  try {
    const hits = await buscarCerebro(env, acceso, cliente.id, CONSULTA_VISUAL, { para: "imagen", n: 6, per: 2 });
    const bloques = hits.filter((h) => !h.interna).map((h) => ({ head: `· ${h.titulo}`, body: h.pasajes.join(" … ") }));
    guia = bloques.length ? pack(bloques, MAX_GUIA) : "";
  } catch (e) {
    console.warn("kit: el cerebro no respondió, se usa sólo la ficha", e?.message);
  }
  const ficha = [
    cliente.industry && `Rubro: ${cliente.industry}`,
    cliente.descripcion && `Descripción: ${String(cliente.descripcion).slice(0, 800)}`,
    cliente.audiencia && `Público: ${String(cliente.audiencia).slice(0, 400)}`,
    cliente.visual_style && `Estilo visual de la ficha: ${String(cliente.visual_style).slice(0, 800)}`,
    [cliente.primary_color, cliente.secondary_color, cliente.accent_color].some(Boolean) &&
      `Colores de la ficha: principal ${cliente.primary_color ?? "—"}, secundario ${cliente.secondary_color ?? "—"}, acento ${cliente.accent_color ?? "—"}`,
    // El estudio de mercado aprobado: a quién le habla y qué la mueve, para el preset de anuncio.
    await estudioAprobado(acceso, cliente.id),
  ].filter(Boolean).join("\n");
  const r = await llamarIA(env, acceso, cliente, {
    prompt: pedidoDeKit({ marca: cliente.name, rubro: cliente.industry ?? "", guia, ficha }),
    salida: 4000,
    funcion: "kit de marca",
  });
  const leido = leerKit(r.texto);
  if (!leido) throw new ErrorEstudio("La IA no devolvió un kit que se pueda leer. Inténtalo otra vez.", 502);
  return { ...leido, conCerebro: Boolean(guia), modelo: r.modelo, aviso: r.aviso };
}

/**
 * La IA mira una imagen con el kit delante: una de la galería (`archivoId`) o, por su clave de R2, la imagen de una
 * publicación de ESTE cliente (`clave`, o la ruta `/api/media/…`), que no siempre está en la galería.
 */
export async function revisarPieza(env, acceso, cliente, archivoId, { clave = null } = {}) {
  let archivo = archivoId ? await acceso.leerUno("estudio_archivos", { id: String(archivoId), client_id: cliente.id }) : null;
  if (!archivo && clave) {
    const limpia = claveDelCliente(clave, cliente.id);
    if (!limpia) throw new ErrorEstudio("Esa imagen no es de este cliente.", 400);
    const obj = await env.MEDIA.get(limpia);
    if (!obj) throw new ErrorEstudio("La imagen ya no está en el almacenamiento.", 404);
    const mime = obj.httpMetadata?.contentType || "";
    archivo = { clave: limpia, mime, tipo: mime.startsWith("image/") ? "imagen" : "otro", prompt: "" };
  }
  if (!archivo) throw new ErrorEstudio("Esa imagen no está en la galería de este cliente.", 404);
  if (archivo.tipo !== "imagen" || !/^image\/(png|jpeg|webp|gif)$/.test(archivo.mime)) {
    throw new ErrorEstudio("Por ahora sólo se revisan imágenes (no videos ni SVG).", 400);
  }
  const kit = kitDe(cliente);
  if (kitVacio(kit)) {
    throw new ErrorEstudio("Este cliente todavía no tiene kit de marca: prepáralo primero.", 409);
  }
  const obj = await env.MEDIA.get(archivo.clave);
  if (!obj) throw new ErrorEstudio("La imagen ya no está en el almacenamiento.", 404);
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES_REVISION) throw new ErrorEstudio("La imagen es demasiado grande para revisarla (más de 3,5 MB).", 413);
  const r = await llamarIA(env, acceso, cliente, {
    prompt: [
      { type: "image", source: { type: "base64", media_type: archivo.mime, data: aBase64(bytes) } },
      { type: "text", text: pedidoDeRevision({ marca: cliente.name, kit, prompt: archivo.prompt }) },
    ],
    salida: 1200,
    funcion: "revisión de marca",
  });
  const revision = leerRevision(r.texto);
  if (!revision) throw new ErrorEstudio("La IA no devolvió una revisión que se pueda leer. Inténtalo otra vez.", 502);
  return { ...revision, modelo: r.modelo };
}
