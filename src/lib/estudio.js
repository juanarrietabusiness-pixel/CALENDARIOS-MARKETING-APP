// ============================================================
// El Estudio, desde el navegador
//
// Llama a /api/estudio por `pedir()` (db.js): la misma cookie, la misma
// cabecera de pestaña y el mismo error con el motivo del servidor en
// español. Nada aquí habla con Google ni con ningún otro motor: eso es del
// Worker, y `connect-src` sigue en `'self'`.
//
// Lo PURO (filtrar la galería, agrupar los trabajos, la frase de cada
// estado) está abajo y tiene sus casos; lo que llama a la red, arriba.
// ============================================================

import { pedir } from "./db";
import { fechaEnZona } from "./agenda";
import { imagenParaModelo } from "./medios";
import { estaVivo, diasQueQuedan, modeloPorId, modeloPorDefecto, modeloQueRespeta, VOCES_OMNI, ajustesDe, nombreDelModelo } from "./estudioCatalogo";
// `composicionDe` de pilares.js y no de loteAnuncios.js: este archivo lo carga el panel de cada publicación.
import { productosDelPost, composicionDe } from "./pilares";
import { piezasDeGrupo, textoDeLaPieza, fotosDeVariosProductos } from "./galeriaPura.js";
import { coincideConBusqueda, formaDe, enFecha, esDelProducto, esCarpetaCompetencia } from "./galeriaVistas.js";
import { zonaDelEspacio } from "./zona.js";
export { coincideConBusqueda, formaDe, esCarpetaAutomatica, esCarpetaCompetencia, porSemanas, FORMAS_GALERIA, FECHAS_GALERIA, palabrasDeBusqueda } from "./galeriaVistas.js";
export { piezasDeGrupo, textoDeLaPieza, fotosDelProducto, fotosDeVariosProductos, esVideoReal, medioDeArchivo, IGUALAR_TEXTO, ejemploParaIgualar } from "./galeriaPura.js";
// Lo de editar una imagen vive en un módulo puro: también lo usa el Worker (los encargos del servidor).
export { proporcionDeMedidas, promptDeEdicion, pedidoDeCorreccion, modeloParaEditar, modeloDeEdicion } from "./edicion";

const base = (clienteId) => `/estudio/${encodeURIComponent(clienteId)}`;
const post = (cuerpo) => ({ method: "POST", body: JSON.stringify(cuerpo ?? {}) });

/** Qué motores tienen llave en el servidor (nunca la llave). */
export const leerMotores = () => pedir("/estudio/motores");

/**
 * La galería (la primera página; con `hasta`, todo desde esa fecha: lo ya cargado con «Cargar más»), la papelera, las
 * carpetas y los trabajos de un cliente. `siguiente`: el cursor de la página siguiente, o null.
 */
export const leerEstudio = (clienteId, { hasta = null } = {}) => pedir(`${base(clienteId)}${hasta ? `?hasta=${encodeURIComponent(hasta)}` : ""}`);
/** «Cargar más»: la página que va antes de `antes` → { archivos, siguiente }. */
export const leerPaginaGaleria = (clienteId, antes) => pedir(`${base(clienteId)}/galeria?antes=${encodeURIComponent(antes)}`);
/** Buscar en TODA la galería (en el servidor, con la misma regla) → { archivos, total, buscadas, completa }. */
export const buscarEnGaleria = (clienteId, q) => pedir(`${base(clienteId)}/galeria?q=${encodeURIComponent(q)}`);

/** Pide imágenes. Lanza con `e.datos.codigo === "confirmar"` si cuesta 0,50 $ o más y falta la confirmación. */
export const pedirImagenes = (clienteId, datos) => pedir(`${base(clienteId)}/trabajos`, post(datos));

/** UN paso de un trabajo: una imagen. Devuelve `{ trabajo, ocupado }`. */
export const avanzarTrabajo = (clienteId, id) => pedir(`${base(clienteId)}/trabajos/${encodeURIComponent(id)}/avanzar`, post());
export const cancelarTrabajo = (clienteId, id) => pedir(`${base(clienteId)}/trabajos/${encodeURIComponent(id)}/cancelar`, post());
export const reintentarTrabajo = (clienteId, id) => pedir(`${base(clienteId)}/trabajos/${encodeURIComponent(id)}/reintentar`, post());

/**
 * «Mejorar idea»: la IA devuelve la idea más clara y sencilla, para que el
 * motor la entienda. `{ idea, modelo, aviso }`. Es texto: no pide nada al motor.
 */
export const mejorarIdea = async (clienteId, datos) => pedir(`${base(clienteId)}/mejorar`, post(datos?.tipo === "video" ? datos : await conVistas(clienteId, datos)));
/** «Guardar como plantilla»: { archivoId, nombre?, uso? } → { kit, plantilla }. */
export const guardarPlantilla = (clienteId, datos) => pedir(`${base(clienteId)}/kit/plantillas`, post(datos));
export const quitarPlantilla = (clienteId, id) => pedir(`${base(clienteId)}/kit/plantillas/${encodeURIComponent(id)}`, { method: "DELETE" });
/** El director de arte: { piezas: [{ n, formato, tipo, idea, escena, texto, productoId, indicacion, sinTexto, plantilla }], concepto? } → { concepto, fichas }. */
export const fichasDeDiseno = async (clienteId, datos) => pedir(`${base(clienteId)}/fichas`, post(await conVistas(clienteId, datos)));
/** El carrusel: la contrapropuesta del director de arte → { hilo, laminas: [{ n, rol, escena, texto, composicion }] } (texto). */
export const proponerCarrusel = async (clienteId, datos) => pedir(`${base(clienteId)}/carrusel/propuesta`, post(await conVistas(clienteId, datos)));

/**
 * Lo que el director VE de este cliente antes de diseñar: hasta 4 imágenes pequeñas (512 px, JPEG) de sus plantillas
 * del kit y de las que le gustaron a la agencia. El director del chat las veía y el del lote no: era una de las
 * razones por las que el chat daba un 8 y el lote menos. Se recuerdan 10 minutos por cliente (una tanda pide varias
 * veces). Sin galería o si falla, ninguna: el director diseña igual, sólo con texto.
 */
const VISTAS = new Map();
export async function vistasDelCliente(clienteId) {
  const guardada = VISTAS.get(clienteId);
  if (guardada && Date.now() - guardada.t < 10 * 60_000) return guardada.v;
  try {
    const g = await leerEstudio(clienteId);
    const archivos = g?.archivos ?? [];
    const plantillas = (g?.kit?.plantillas ?? []).map((p) => archivos.find((a) => a.clave === p.clave)).filter(Boolean);
    const gustos = archivos.filter((a) => a.favorito && a.tipo === "imagen" && !plantillas.includes(a));
    const v = (await Promise.all([...plantillas, ...gustos].slice(0, 4)
      .map((a) => imagenParaModelo(a.src, 512).then((data) => ({ media_type: "image/jpeg", data })).catch(() => null)))).filter(Boolean);
    VISTAS.set(clienteId, { t: Date.now(), v });
    return v;
  } catch {
    return [];
  }
}
/**
 * Las imágenes ESPECIALES que el director mira antes que nada ({ papel, src }: la original de «Otra versión», la pieza
 * de otra marca de «Recrear con mi marca»), como copias de 768 px en JPEG. La que no se pueda leer se queda fuera.
 */
async function conEspeciales(datos = {}) {
  const lista = Array.isArray(datos.especiales) ? datos.especiales : [];
  if (!lista.length) return datos;
  const especiales = (await Promise.all(lista.slice(0, 2).map((e) => (e?.data ? Promise.resolve(e) : e?.src
    ? imagenParaModelo(e.src, 768).then((data) => ({ papel: e.papel, media_type: "image/jpeg", data })).catch(() => null)
    : Promise.resolve(null))))).filter(Boolean);
  return { ...datos, especiales };
}
const conVistas = async (clienteId, datos = {}) => conEspeciales(datos.vistas ? datos : { ...datos, vistas: await vistasDelCliente(clienteId) });
/** El reel: el guion por planos → { hilo, planos: [{ n, desde, hasta, escena, texto, camara }], sonido, descripcion } (texto). */
export const guionDeReel = (clienteId, datos) => pedir(`${base(clienteId)}/reel/guion`, post(datos));
/** La receta «Video del producto»: el guion (texto). → { guion, producto, prompt, aviso? } */
export const guionDeVideoProducto = (clienteId, datos) => pedir(`${base(clienteId)}/video-producto/guion`, post(datos));
/** «Revisar como director comercial»: `{ idea, cambios }` (no guarda). */
export const revisarComoDirector = (clienteId, datos) => pedir(`${base(clienteId)}/director`, post(datos));

/** «Dame ideas» de carrusel o de reel IA: { preset?, tema?, productoId?, n?, usados? } → `{ ideas }` (texto). */
export const ideasDeFormato = (clienteId, formato, datos) => pedir(`${base(clienteId)}/${formato === "reel" ? "reel" : "carrusel"}/ideas`, post(datos));
/** «Otra versión distinta»: { idea, n, tipo, original?, texto? } → { versiones: [escena o ficha] } (texto: no gasta en el motor). */
export const versionesDeIdea = async (clienteId, { original, ...datos } = {}) => {
  // Con la imagen original (su ruta), el director la mira para hacer la versión: la misma información, el mismo texto.
  const conOriginal = original && datos.tipo !== "video"
    ? await imagenParaModelo(original, 768).then((data) => ({ ...datos, original: { media_type: "image/jpeg", data } })).catch(() => datos)
    : datos;
  return pedir(`${base(clienteId)}/versiones`, post(conOriginal));
};
/** El guion de un video corto (8 o 10 s): `{ guion, prompt }`. Texto: no pide nada al motor. */
export const escribirGuionCorto = (clienteId, datos) => pedir(`${base(clienteId)}/guion-corto`, post(datos));

/** Guarda el kit de marca (paleta, tipografía, estilo, presets, logo). Devuelve `{ kit }`. */
export const guardarKit = (clienteId, kit) => pedir(`${base(clienteId)}/kit`, { method: "PUT", body: JSON.stringify({ kit }) });
/** El léxico de la marca (src/lib/lexico.js), por su ruta: el PUT del kit entero lo conserva. */
export const guardarLexico = (clienteId, lexico) => pedir(`${base(clienteId)}/kit/lexico`, { method: "PUT", body: JSON.stringify({ lexico }) });

/** La IA PROPONE el kit desde el cerebro del cliente: `{ kit, dudas, conCerebro }`. No guarda. */
export const prepararKit = (clienteId) => pedir(`${base(clienteId)}/kit/preparar`, post());
/** «Preparar desde imágenes»: la IA MIRA 3–10 imágenes de la galería y propone lo visual: `{ kit, dudas, vistas }`. No guarda. */
export const prepararKitDesdeImagenes = (clienteId, archivoIds) => pedir(`${base(clienteId)}/kit/moodboard`, post({ archivoIds }));

/** La IA mira una imagen de la galería contra el kit: `{ puntaje, cumple, falla, sugerencia }`. */
export const revisarMarca = (clienteId, archivoId) => pedir(`${base(clienteId)}/revisar`, post({ archivoId }));
/** Lo mismo para la imagen de una publicación, por su ruta (`/api/media/…`): no hace falta que esté en la galería. */
export const revisarMarcaDeRuta = (clienteId, clave) => pedir(`${base(clienteId)}/revisar`, post({ clave }));

/**
 * Sube una imagen a mano (la foto del producto, el logo) a la galería del cliente. Una pieza con el texto de la
 * plantilla puesto encima sube con `origenId` (la cruda de la que sale) y `plantilla` ({ texto, plantilla }).
 */
/** Devuelve `{ archivo, repetido? }`: con `repetido`, esa imagen ya estaba en la galería y no se guardó otra copia. */
export function subirImagen(clienteId, archivo, { carpetaId = null, origenId = null, plantilla = null } = {}) {
  const form = new FormData();
  form.set("archivo", archivo);
  if (carpetaId) form.set("carpetaId", carpetaId);
  if (origenId) form.set("origenId", origenId);
  if (plantilla) form.set("plantilla", JSON.stringify(plantilla));
  return pedir(`${base(clienteId)}/archivos`, { method: "POST", body: form });
}

const delArchivo = (clienteId, id, accion) => `${base(clienteId)}/archivos/${encodeURIComponent(id)}/${accion}`;
export const cambiarArchivo = (clienteId, id, cambios) => pedir(delArchivo(clienteId, id, "cambiar"), post(cambios));
export const apuntarUso = (clienteId, id, { calendarId, postId }) => pedir(delArchivo(clienteId, id, "uso"), post({ calendarId, postId }));
export const mandarAPapelera = (clienteId, id) => pedir(delArchivo(clienteId, id, "papelera"), post());
/** El control de calidad de una pieza (la IA la mira; queda en `ajustes.control`): `{ control, archivo }`. */
export const controlarArchivo = (clienteId, id, { texto = null, sistema = null, ficha = null } = {}) =>
  pedir(delArchivo(clienteId, id, "control"), post({ ...(texto === null ? {} : { texto }), ...(sistema ? { sistema } : {}), ...(ficha ? { ficha } : {}) }));
/** El sistema de diseño de la portada de un carrusel (la IA la mira; queda en su ficha) → { sistema }. */
export const sistemaDeArchivo = (clienteId, id, { texto = "" } = {}) => pedir(delArchivo(clienteId, id, "sistema"), post({ texto }));
/** Sube la fuente de la marca (TTF, OTF, WOFF, WOFF2): `{ clave, nombre }`. No guarda el kit. */
export function subirFuente(clienteId, archivo) {
  const form = new FormData();
  form.set("archivo", archivo);
  return pedir(`${base(clienteId)}/kit/fuente`, { method: "POST", body: form });
}
export const recuperarArchivo = (clienteId, id) => pedir(delArchivo(clienteId, id, "recuperar"), post());
export const quitarPerdido = (clienteId, id) => pedir(delArchivo(clienteId, id, "perdido"), post());
export const borrarDelTodo = (clienteId, id, { forzar = false } = {}) =>
  pedir(`${base(clienteId)}/archivos/${encodeURIComponent(id)}${forzar ? "?forzar=1" : ""}`, { method: "DELETE" });
export const vaciarPapelera = (clienteId) => pedir(`${base(clienteId)}/papelera/vaciar`, post());
/** Quita del kit y del catálogo lo de la marca que ya no existe (el aviso «Falta una imagen de la marca»). */
export const quitarPerdidasDelKit = (clienteId) => pedir(`${base(clienteId)}/kit/perdidas`, post());

/** «Vaciar la papelera» entera (el servidor borra 500 por llamada y dice si quedan más) → lo que hay que decir. */
export async function vaciarDelTodo(clienteId) {
  let borrados = 0;
  let r;
  do { r = await vaciarPapelera(clienteId); borrados += r.borrados ?? 0; } while (r.mas);
  return textoDeVaciar(borrados, r.quedan ?? []);
}

/**
 * Varias piezas a la papelera en UNA llamada (antes era una petición por pieza: 60 imágenes tardaban y un fallo a la
 * mitad dejaba el lote partido). Las de la marca las deja el SERVIDOR, que es quien sabe cuáles son; aquí se quitan
 * antes sólo para decirlo sin esperar. → lo que hay que decir.
 */
export async function variasALaPapelera(clienteId, ids, archivos = []) {
  const { lista, nota } = sinLasDeLaMarca(ids, archivos);
  if (!lista.length) return `Nada a la papelera.${nota}`;
  const r = await pedir(`${base(clienteId)}/papelera`, post({ ids: lista }));
  const marca = (r.quedan ?? []).length;
  const suyas = marca ? ` ${marca === 1 ? "Una se queda: es" : `${marca} se quedan: son`} de la marca (kit o catálogo).` : "";
  return `${r.hechas ?? 0} a la papelera. Puedes recuperarlas 30 días.${nota || suyas}${r.mas ? " Hay más: repite para las que falten." : ""}`;
}

/** De unas piezas para la papelera, las que no son de la marca y lo que se dice de las que se quedan. Pura. */
export function sinLasDeLaMarca(ids, archivos = []) {
  const lista = ids.filter((id) => !archivos.find((x) => x.id === id)?.deLaMarca);
  const n = ids.length - lista.length;
  return { lista, nota: n ? ` ${n === 1 ? "Una se queda: es" : `${n} se quedan: son`} de la marca (kit o catálogo).` : "" };
}

/**
 * Lo que dice «Vaciar la papelera»: cuántas se borraron y qué se queda y POR QUÉ (antes, «no había nada que borrar» con
 * la papelera llena). `quedan`: [{ motivo: "marca" | "publicacion", que?, fecha? }]. Pura.
 */
export function textoDeVaciar(borrados, quedan = []) {
  const hecho = borrados ? `${borrados} borrada${borrados === 1 ? "" : "s"} del todo.` : "No se borró nada.";
  if (!quedan.length) return hecho;
  const enUso = quedan.filter((q) => q.motivo === "publicacion").length;
  const deMarca = quedan.filter((q) => q.motivo === "marca");
  const partes = [
    enUso ? `${enUso} ${enUso === 1 ? "la usa" : "las usan"} una publicación (quítala de ahí primero)` : "",
    deMarca.length ? `${deMarca.length} ${deMarca.length === 1 ? "es" : "son"} de la marca (${[...new Set(deMarca.map((q) => q.que))].slice(0, 3).join(", ")}): cámbiala en el kit o el catálogo` : "",
  ].filter(Boolean);
  return `${hecho} Se ${quedan.length === 1 ? "queda 1" : `quedan ${quedan.length}`}: ${partes.join("; ")}.`;
}

/**
 * `tipo` «carrusel» | «reel»: la galería la enseña como UNA tarjeta con sus piezas en orden; «auto»: la pone la aplicación
 * (el lote, las variaciones) y no gasta las 30 de la persona. `reusar`: si ya hay una con ese nombre, ésa.
 */
export const crearCarpeta = (clienteId, nombre, { tipo = "", reusar = false } = {}) =>
  pedir(`${base(clienteId)}/carpetas`, post({ nombre, ...(tipo ? { tipo } : {}), ...(reusar ? { reusar } : {}) }));
/** Las piezas de un carrusel o un reel, en orden (ids de la galería que están en esa carpeta). */
export const ordenarCarpeta = (clienteId, id, orden) => pedir(`${base(clienteId)}/carpetas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ orden }) });

/**
 * La carpeta propia de un carrusel o un reel («Carrusel · tema · 14 oct»). Si ya hay una con ese nombre, ésa. Sin
 * carpeta (falla la red), las piezas van a la galería igual: devuelve null.
 */
export async function carpetaDeGrupo(clienteId, tipo, titulo) {
  const dia = new Date().toLocaleDateString("es-PA", { day: "numeric", month: "short", timeZone: zonaDelEspacio() }).replace(/\./g, "");
  const nombre = `${tipo === "reel" ? "Reel" : "Carrusel"} · ${String(titulo ?? "").split("\n")[0].slice(0, 18).trim()} · ${dia}`.slice(0, 40);
  try {
    return (await crearCarpeta(clienteId, nombre, { tipo }))?.carpeta?.id ?? null;
  } catch {
    const g = await leerEstudio(clienteId).catch(() => null);
    return (g?.carpetas ?? []).find((c) => c.nombre.toLowerCase() === nombre.toLowerCase())?.id ?? null;
  }
}
/**
 * «Agrupar como carrusel»: las imágenes escogidas (en el orden en que se tocaron) pasan a una carpeta de carrusel con
 * ese orden, y la galería las enseña como UNA tarjeta (y «De la galería» las pone juntas en una publicación). Las
 * que estaban en otra carpeta salen de ella. → el id de la carpeta.
 */
export async function agruparComoCarrusel(clienteId, ids = [], titulo = "Agrupado") {
  const carpetaId = await carpetaDeGrupo(clienteId, "carrusel", titulo);
  if (!carpetaId) throw new Error("No se pudo crear el carrusel. Prueba otra vez.");
  for (const id of ids) await cambiarArchivo(clienteId, id, { carpetaId });
  await ordenarCarpeta(clienteId, carpetaId, ids);
  return carpetaId;
}

/** «Desagrupar»: se borra la carpeta del carrusel y sus piezas vuelven a la galería sueltas (lo hace el servidor). */
export const desagrupar = (clienteId, carpetaId) => borrarCarpeta(clienteId, carpetaId);

/** Una pieza movida un sitio antes (-1) o después (+1) en el orden de un grupo. Pura. */
export function moverEnOrden(ids = [], id, paso) {
  const i = ids.indexOf(id);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const nuevo = [...ids];
  [nuevo[i], nuevo[j]] = [nuevo[j], nuevo[i]];
  return nuevo;
}
/** Mete un carrusel o un reel en un proyecto (`proyectoId` null lo saca). */
export const ponerEnProyecto = (clienteId, id, proyectoId) =>
  pedir(`${base(clienteId)}/carpetas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ proyectoId: proyectoId || null }) });
export const renombrarCarpeta = (clienteId, id, nombre) => pedir(`${base(clienteId)}/carpetas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ nombre }) });
/** Quitar la carpeta. Con `conArchivos`, sus piezas van ANTES a la papelera (30 días para recuperarlas). */
export const borrarCarpeta = (clienteId, id, { conArchivos = false } = {}) =>
  pedir(`${base(clienteId)}/carpetas/${encodeURIComponent(id)}${conArchivos ? "?con_archivos=1" : ""}`, { method: "DELETE" });

// ------------------------------------------------------------
// El modelo FIJADO de un cliente: el que se usa casi siempre con él
// ------------------------------------------------------------

/**
 * El modelo con que se arranca: el fijado del CLIENTE (`kit.modelos`, lo comparte el equipo) si existe, es de ese tipo
 * y su motor tiene llave; si no, el predeterminado del catálogo. Lo usan el compositor, el lote y «Producir el mes».
 */
export function modeloPreferido(activos = {}, tipo = "imagen", fijado = "") {
  const m = fijado ? modeloPorId(fijado) : null;
  return m && m.tipo === tipo && (m.motor === "prueba" || activos[m.motor]) ? m : modeloPorDefecto(activos, tipo);
}

// ------------------------------------------------------------
// Puro
// ------------------------------------------------------------

/** Lo que se dice al subir `n` archivos de los que `repetidas` ya estaban en la galería. Pura. */
export function fraseDeSubida(n, repetidas = 0, video = false) {
  if (repetidas && repetidas >= n) return n === 1 ? "Ya estaba en la galería: se usa la que había, sin guardar otra copia." : "Ya estaban en la galería: se usan las que había.";
  const subida = video ? "Video subido a la galería." : n === 1 ? "Imagen subida a la galería." : `${n} imágenes subidas.`;
  return repetidas ? `${subida} ${repetidas} ya estaba${repetidas === 1 ? "" : "n"} en la galería (no se guardó otra copia).` : subida;
}

/**
 * «Subir a la galería» (cabecera de la galería): imágenes o videos sueltos, sin pasar por el pedido, a la carpeta que se
 * está mirando (si es una carpeta). Uno a uno; lo repetido no se guarda dos veces. → la frase para la pantalla.
 */
export async function subirALaGaleria(clienteId, archivos = [], { carpetaId = null } = {}) {
  const lista = [...archivos].filter((f) => /^(image|video)\//.test(f.type || "")).slice(0, 20);
  if (!lista.length) throw new Error("Escoge imágenes o videos (JPG, PNG, WEBP, MP4, MOV…).");
  let repetidas = 0;
  let hechas = 0;
  try {
    for (const f of lista) { const r = await subirImagen(clienteId, f, { carpetaId }); hechas += 1; if (r.repetido) repetidas += 1; }
  } catch (e) {
    throw new Error(hechas ? `Se subieron ${hechas} de ${lista.length}: ${e.message}` : e.message);
  }
  const fuera = archivos.length - lista.length;
  return fraseDeSubida(lista.length, repetidas, lista.every((f) => f.type.startsWith("video/"))) + (fuera > 0 ? ` ${fuera} no se subieron (sólo imágenes y videos, hasta 20).` : "");
}

/**
 * Las VISTAS de la galería y los filtros que no son una carpeta («subidas», «usadas» y «sin-usar» eran chips; siguen
 * valiendo como filtro). «todas» se llama «Lo último»: una tarjeta por pieza, sin la competencia ni lo de la marca.
 */
export const FILTROS_GALERIA = ["todas", "favoritas", "subidas", "usadas", "sin-usar", "sin-carpeta", "grupos", "marca", "competencia"];
export const VISTAS_GALERIA = [
  ["todas", "Lo último"], ["grupos", "Proyectos, carruseles y reels"], ["favoritas", "Me gusta"], ["marca", "Marca"], ["competencia", "Competencia"], ["sin-carpeta", "Sin carpeta"],
];
/** Los filtros del panel «Filtros» sin nada puesto (components/FiltrosGaleria.jsx). */
export const FILTROS_VACIOS = Object.freeze({ texto: "", modelo: "", tipo: "", forma: "", producto: "", uso: "", fecha: "" });
/** Cuántos filtros del panel están puestos (la búsqueda va aparte). Pura. */
export const cuantosFiltros = (f) => ["modelo", "tipo", "forma", "producto", "uso", "fecha"].filter((k) => f?.[k]).length;
/** ¿Lo usa alguna publicación? (De verdad: el servidor manda sólo los usos vivos, `usosVivos`.) */
export const estaUsado = (a) => (a?.usadoEn?.length ?? 0) > 0;

// ------------------------------------------------------------
// CUÁNDO se usó (Juan, 3-dic: «ver la fecha en que se publicó ese contenido, para no repetirlo»)
// ------------------------------------------------------------

const MESES_USO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** El día de un uso en Panamá («AAAA-MM-DD»): el de verdad si salió (de la cola), si no el del calendario. */
export function diaDelUso(u) {
  if (u?.publicadaAt) return fechaEnZona(new Date(u.publicadaAt));
  if (u?.programadaPara) return fechaEnZona(new Date(u.programadaPara));
  return /^\d{4}-\d{2}-\d{2}$/.test(String(u?.fecha ?? "")) ? u.fecha : "";
}

/** «15 dic» (con el año si no es el de `hoy`: «15 dic 2025»; `conAno` lo pone siempre). Pura. */
export function diaCortoDeUso(dia, hoy = fechaEnZona(), { conAno = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia ?? ""))) return "";
  const [a, m, d] = dia.split("-").map(Number);
  return `${d} ${MESES_USO[m - 1]}${conAno || String(a) !== String(hoy).slice(0, 4) ? ` ${a}` : ""}`;
}

/**
 * En qué punto está un uso: «publicada» (salió: la cola lo apuntó o la publicación está marcada), «programada» (en la
 * cola o con su día por venir) o «paso» (su día ya pasó y no consta que saliera: a mano, o se cayó). Pura.
 */
export function estadoDelUso(u, hoy = fechaEnZona()) {
  if (u?.publicadaAt || u?.publicada) return "publicada";
  const dia = diaDelUso(u);
  return u?.programadaPara || (dia && dia >= hoy) ? "programada" : "paso";
}

/** Los usos de una pieza (o de las piezas de un grupo), del más reciente al más viejo. Pura. */
export function usosPorFecha(x) {
  const usos = x?.grupo ? x.grupo.piezas.flatMap((a) => a.usadoEn ?? []) : (x?.usadoEn ?? []);
  return [...usos].sort((a, b) => diaDelUso(b).localeCompare(diaDelUso(a)));
}

/** «Usada · 15 dic» / «Sale 20 dic»: lo que dice la insignia de la tarjeta (el uso más reciente). Pura. */
export function insigniaDeUso(x, hoy = fechaEnZona()) {
  const [u] = usosPorFecha(x);
  if (!u) return "";
  const dia = diaCortoDeUso(diaDelUso(u), hoy);
  const usada = x?.grupo ? "Usado" : "Usada";
  if (!dia) return usada;
  return estadoDelUso(u, hoy) === "programada" ? `Sale ${dia}` : `${usada} · ${dia}`;
}

/** Una línea por uso para el visor: «Publicada el 15 dic 2026, 9:00 a. m. · Instagram y Facebook». Pura. */
export function textoDelUso(u, hoy = fechaEnZona()) {
  const dia = diaCortoDeUso(diaDelUso(u), hoy, { conAno: true });
  const estado = estadoDelUso(u, hoy);
  const momento = u?.publicadaAt || u?.programadaPara;
  const hora = momento
    ? new Date(momento).toLocaleTimeString("es-PA", { timeZone: zonaDelEspacio(), hour: "numeric", minute: "2-digit" })
    : u?.hora ? horaLegible(u.hora) : "";
  const cuando = [dia && `el ${dia}`, hora].filter(Boolean).join(", ");
  const redes = (u?.redes ?? []).map((r) => NOMBRE_RED_USO[r] ?? r);
  const enRedes = redes.length ? ` · ${redes.length > 1 ? `${redes.slice(0, -1).join(", ")} y ${redes.at(-1)}` : redes[0]}` : "";
  if (estado === "publicada") return `Publicada ${cuando || "(sin fecha)"}${enRedes}`;
  if (estado === "programada") return `Sale ${cuando || "pronto"}`;
  return `Era para ${cuando || "un día pasado"} (no consta que saliera)`;
}

const NOMBRE_RED_USO = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube" };

/** «09:00» → «9:00 a. m.» */
function horaLegible(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** Una página más sumada a lo que había, sin repetir (y del más nuevo al más viejo). Pura. */
export function conPagina(datos, pagina) {
  if (!datos) return datos;
  const ya = new Set((datos.archivos ?? []).map((a) => a.id));
  return { ...datos, archivos: [...(datos.archivos ?? []), ...(pagina?.archivos ?? []).filter((a) => !ya.has(a.id))], siguiente: pagina?.siguiente ?? null };
}

/** La fecha de una tarjeta (una pieza, su pila de versiones o un carrusel): la más nueva, que es donde va en la lista. Pura. */
export function fechaDeTarjeta(x) {
  const todas = x?.grupo ? x.grupo.piezas : [x, ...(x?.anteriores ?? [])];
  return todas.reduce((m, a) => (String(a?.creado ?? "") > m ? String(a.creado) : m), "");
}

/**
 * Lo que se marca con «Seleccionar», como ids de la galería: una tarjeta de carrusel o reel (`grupo-<carpeta>`) son
 * TODAS las piezas de su carpeta (como «Mandar el carrusel a la papelera»), y una pila de versiones, sólo la que se ve
 * (antes, «Todas las que se ven» marcaba también lo que no se veía y la papelera se lo llevaba). `todos`: la galería
 * cargada. Pura.
 */
export function idsDeLaSeleccion(seleccion, todos = [], carpetas = []) {
  const ids = [];
  for (const id of seleccion ?? []) {
    if (String(id).startsWith("grupo-")) {
      const carpeta = String(id).slice(6);
      // Un proyecto lleva también lo de sus carruseles y reels.
      const dentro = new Set([carpeta, ...carpetas.filter((c) => c.proyectoId === carpeta).map((c) => c.id)]);
      ids.push(...todos.filter((a) => dentro.has(a.carpetaId)).map((a) => a.id));
    } else ids.push(id);
  }
  return [...new Set(ids)];
}

/**
 * Lo que se pinta encima de una miniatura, como mucho tres y sin pisarse (antes eran seis sueltas en las mismas
 * esquinas): video, versiones o carrusel, «Usada», y lo que dijo el control. → [{ clave, texto, tono }]. Pura.
 */
export function insigniasDe(x, { enPedido = false } = {}) {
  const lista = [];
  if (enPedido) lista.push({ clave: "pedido", texto: "En el pedido", tono: "acento" });
  // Un proyecto dice sólo «Proyecto» (lo que lleva va debajo, en la tarjeta: en la insignia no cabía y se cortaba).
  if (x?.grupo) lista.push({ clave: "grupo", texto: x.grupo.carpeta?.tipo === "proyecto" ? "Proyecto" : textoDeGrupo(x.grupo.carpeta, x.grupo.piezas), tono: "" });
  else {
    if (x?.tipo === "video") lista.push({ clave: "video", texto: "Video", tono: "" });
    const { versiones, portadas } = cuentaDeVersiones(x);
    // En UNA insignia (son tres como mucho y «Usada» no debe caerse): «3 versiones · portada».
    const conPortada = portadas ? (portadas === 1 ? "portada" : `${portadas} portadas`) : "";
    const texto = [versiones > 1 ? `${versiones} versiones` : "", conPortada].filter(Boolean).join(" · ");
    if (texto) lista.push({ clave: "versiones", texto: texto[0].toUpperCase() + texto.slice(1), tono: "" });
  }
  // Con el día (el más reciente): para no repetir una pieza que ya salió hace poco.
  if (x?.grupo ? x.grupo.piezas.some(estaUsado) : estaUsado(x)) lista.push({ clave: "usada", texto: insigniaDeUso(x), tono: "bien" });
  const control = x?.ajustes?.control?.estado;
  if (control === "ok") lista.push({ clave: "control", texto: "Revisada", tono: "bien" });
  else if (control === "revisar") lista.push({ clave: "control", texto: "Revisar", tono: "aviso" });
  return lista.slice(0, 3);
}

/**
 * El modelo escogido en el visor para «Otra igual» u «Otra versión distinta» de la pieza `a` (sólo esa vez): del mismo
 * tipo y con llave; si no hace la proporción de la pieza con sus `refs` imágenes de apoyo, el que lo releva (lo mismo que
 * avisa «Con qué modelo»). null si no sirve: se usa el de la pieza. Pura.
 */
export function modeloParaOtra(activos = {}, id = "", a = {}, refs = 0) {
  const o = id ? modeloPorId(id) : null;
  if (!o || o.tipo !== a.tipo || !(o.motor === "prueba" || activos[o.motor])) return null;
  return modeloQueRespeta(o, activos, a.ajustes?.aspectRatio ?? "", Math.min(refs, o.referencias ?? 0));
}

/** Con qué se hizo una pieza, como se lee en la pantalla: «Subida» o el nombre del modelo. Pura. */
export const modeloDeLaPieza = (a) => (a?.subido ? "Subida" : nombreDelModelo(a?.modelo) || "Aplicación");

/** Los modelos que hay en la galería, el más usado primero: [{ nombre, n }]. Para el filtro «Modelo». Pura. */
export function modelosDeLaGaleria(archivos = []) {
  const cuentas = new Map();
  for (const a of archivos) cuentas.set(modeloDeLaPieza(a), (cuentas.get(modeloDeLaPieza(a)) ?? 0) + 1);
  return [...cuentas].map(([nombre, n]) => ({ nombre, n })).sort((x, y) => y.n - x.n || x.nombre.localeCompare(y.nombre));
}

/** Los ids de las carpetas de la competencia y de los carruseles y reels. Pura. */
const idsDeCarpetas = (carpetas = []) => ({
  competencia: new Set(carpetas.filter(esCarpetaCompetencia).map((c) => c.id)),
  grupos: new Set(carpetas.filter(esGrupo).map((c) => c.id)),
});

/**
 * Filtros de la galería: `filtro`, una vista de `FILTROS_GALERIA` o el id de una carpeta; `modelo`, el NOMBRE de uno de
 * `modelosDeLaGaleria` («Nano Banana» junta lo del Estudio y lo de «Ampliar con IA», que se apunta con otro id); `texto`,
 * la búsqueda (src/lib/galeriaVistas.js: la escena, el título, el producto, la publicación, el modelo y la fecha, sin
 * tildes). Lo del panel de filtros: `tipo` (imagen | video | subida), `forma` (`FORMAS_GALERIA`), `producto` ({ id,
 * nombre, fotos }), `uso` (sin-usar | usadas) y `fecha` (`FECHAS_GALERIA`). «Lo último» (`todas`) deja fuera la
 * competencia y lo de la marca, que tienen su vista; con `carpetas` sin pasar, todo. Pura.
 */
export function filtrarArchivos(archivos = [], {
  filtro = "todas", texto = "", modelo = "", tipo = "", forma = "", producto = null, uso = "", fecha = "", carpetas = [], productos = [], ahora = Date.now(),
} = {}) {
  const ids = idsDeCarpetas(carpetas);
  const vista = (a) => {
    if (filtro === "todas") return !a.deLaMarca && !ids.competencia.has(a.carpetaId);
    if (filtro === "favoritas") return a.favorito;
    if (filtro === "subidas") return a.subido;
    if (filtro === "usadas") return estaUsado(a);
    if (filtro === "sin-usar") return !estaUsado(a);
    if (filtro === "sin-carpeta") return !a.carpetaId;
    if (filtro === "grupos") return ids.grupos.has(a.carpetaId);
    if (filtro === "marca") return Boolean(a.deLaMarca);
    if (filtro === "competencia") return ids.competencia.has(a.carpetaId);
    return a.carpetaId === filtro;
  };
  return archivos.filter((a) => {
    if (!vista(a)) return false;
    if (modelo && modeloDeLaPieza(a) !== modelo) return false;
    if (tipo === "subida" ? !a.subido : tipo && a.tipo !== tipo) return false;
    if (forma && formaDe(a) !== forma) return false;
    if (uso === "sin-usar" && estaUsado(a)) return false;
    if (uso === "usadas" && !estaUsado(a)) return false;
    if (fecha && !enFecha(a, fecha, ahora)) return false;
    if (producto && !esDelProducto(a, producto)) return false;
    return coincideConBusqueda(a, texto, { productos });
  });
}

/**
 * Lo que dice cada chip de las vistas: «Lo último» y «Carruseles y reels» cuentan TARJETAS (antes «Todas» contaba
 * archivos: 3 versiones de una pieza eran 3); las demás enseñan pieza a pieza, así que piezas. `vistaDeTodas`: las
 * tarjetas de «Lo último» ya armadas. Pura.
 */
export function contarVistas(archivos = [], carpetas = [], vistaDeTodas = null) {
  const ids = idsDeCarpetas(carpetas);
  const cuentas = { todas: 0, grupos: 0, favoritas: 0, marca: 0, competencia: 0, "sin-carpeta": 0 };
  for (const c of carpetas) cuentas[c.id] = 0;
  const grupos = new Set();
  for (const a of archivos) {
    if (a.favorito) cuentas.favoritas++;
    if (a.deLaMarca) cuentas.marca++;
    if (ids.competencia.has(a.carpetaId)) cuentas.competencia++;
    if (ids.grupos.has(a.carpetaId)) grupos.add(grupoDeArriba(a.carpetaId, carpetas));
    if (!a.carpetaId) cuentas["sin-carpeta"]++;
    else if (a.carpetaId in cuentas) cuentas[a.carpetaId]++;
  }
  cuentas.grupos = grupos.size;
  cuentas.todas = vistaDeTodas ? vistaDeTodas.length : filtrarArchivos(archivos, { carpetas }).length;
  return cuentas;
}

/** Cuántos archivos hay en cada filtro, para los números de los chips. */
export function contarFiltros(archivos = [], carpetas = []) {
  const cuentas = { todas: archivos.length, favoritas: 0, subidas: 0, usadas: 0, "sin-usar": 0, "sin-carpeta": 0 };
  for (const c of carpetas) cuentas[c.id] = 0;
  for (const a of archivos) {
    if (a.favorito) cuentas.favoritas++;
    if (a.subido) cuentas.subidas++;
    cuentas[estaUsado(a) ? "usadas" : "sin-usar"]++;
    if (!a.carpetaId) cuentas["sin-carpeta"]++;
    else if (a.carpetaId in cuentas) cuentas[a.carpetaId]++;
  }
  return cuentas;
}

// ------------------------------------------------------------
// Carruseles y reels: UNA tarjeta en la galería
// ------------------------------------------------------------

/** ¿Es la carpeta de un carrusel, un reel o un proyecto (la galería la agrupa en una tarjeta)? */
export const esGrupo = (c) => c?.tipo === "carrusel" || c?.tipo === "reel" || c?.tipo === "proyecto";

/** ¿Es la carpeta de un PROYECTO (un video con sus versiones, sus portadas y sus reels; o lo que la persona junte)? */
export const esProyecto = (c) => c?.tipo === "proyecto";

/**
 * La carpeta que se ve en la galería para `carpetaId`: la de su proyecto si el carrusel o el reel está dentro de uno
 * (`proyectoId`), y si no, ella misma. Pura.
 */
export function grupoDeArriba(carpetaId, carpetas = []) {
  const c = carpetas.find((x) => x.id === carpetaId);
  const p = c?.proyectoId ? carpetas.find((x) => x.id === c.proyectoId && esProyecto(x)) : null;
  return p ? p.id : carpetaId;
}

/**
 * Lo que hay dentro de un proyecto, ya ordenado para enseñarlo: sus videos (cada uno con sus versiones apiladas y su
 * portada dentro), las imágenes sueltas (portadas que no se sabe de qué video son, miniaturas), y sus carruseles y reels
 * (cada uno su tarjeta, como en la galería). `todos`: la galería entera. Pura.
 * → { videos, imagenes, grupos: [{ carpeta, piezas, portada }], todas (cada archivo, para la papelera), final }
 */
export function contenidoDeProyecto(carpeta, carpetas = [], todos = [], trabajos = []) {
  const hijas = carpetas.filter((c) => c.proyectoId === carpeta?.id && esGrupo(c) && !esProyecto(c));
  // Del más nuevo al más viejo, como la galería (a igualdad de puntos, la versión que se ve es la más nueva).
  const propias = todos.filter((a) => a.carpetaId === carpeta?.id && !a.borradoAt).sort((x, y) => String(y.creado).localeCompare(String(x.creado)));
  const apiladas = apilarVersiones(propias, [], trabajos);
  const grupos = hijas.map((c) => {
    const piezas = piezasDeGrupo(c, todos);
    return { carpeta: c, piezas, portada: c.tipo === "reel" ? piezas.find((p) => p.tipo === "video") ?? piezas[0] : piezas[0] };
  }).filter((g) => g.piezas.length);
  const videos = apiladas.filter((a) => a.tipo === "video");
  const imagenes = apiladas.filter((a) => a.tipo !== "video");
  const todas = [...propias, ...hijas.flatMap((c) => todos.filter((a) => a.carpetaId === c.id && !a.borradoAt))];
  // La FINAL del proyecto (la que enseña su tarjeta): el video marcado como final; si no, el que usa una publicación;
  // si no, el más nuevo. Sin videos propios, el de su reel; sin nada de eso, la primera imagen.
  const final = videos.find((v) => v.ajustes?.principalAt) ?? videos.find(estaUsado)
    ?? grupos.map((g) => g.portada).find((p) => p?.tipo === "video" && estaUsado(p)) ?? videos[0]
    ?? grupos.map((g) => g.portada).find((p) => p?.tipo === "video") ?? imagenes[0] ?? grupos[0]?.portada ?? null;
  return { videos, imagenes, grupos, todas, final };
}

/**
 * De qué pieza sale este archivo, si sale de otra de la galería: `deArchivo` (una edición: la letra que corrigió el
 * control, la recompuesta en su proporción, «Corregir esta»; la del logo estampado; lo que Claude sube como «versión de»)
 * o la cruda de la que lleva el texto de la plantilla. Las ediciones de antes, sin `deArchivo`, por su trabajo
 * (`ediciones`: clave original por trabajo). Pura.
 */
function padreDe(a, ediciones) {
  return a?.ajustes?.deArchivo ?? a?.ajustes?.plantilla?.origenId ?? ediciones.get(a?.trabajoId) ?? null;
}

/**
 * Las PORTADAS de los videos: imagen → video. Una imagen es portada de un video si lo dice (`ajustes.portadaDe`: la
 * subió Claude como «portada de», o se juntó en la galería) o si está puesta en la MISMA publicación que un video y es la
 * única imagen de esa publicación (la portada de un reel o la miniatura de YouTube). Con dos imágenes o más, la
 * publicación es un carrusel mixto y no se adivina nada. Pura.
 */
export function portadasDeVideos(archivos = [], fuera = new Set()) {
  const porId = new Map(archivos.map((a) => [a.id, a]));
  const portadas = new Map();
  for (const a of archivos) {
    const v = porId.get(a?.ajustes?.portadaDe);
    if (a.tipo === "imagen" && v?.tipo === "video" && !fuera.has(a.id)) portadas.set(a.id, v.id);
  }
  const porPost = new Map();
  for (const a of archivos) {
    if (fuera.has(a.id)) continue;
    for (const u of a.usadoEn ?? []) {
      const clave = u?.clave ?? (u?.postId ? `${u.calendarId ?? ""}:${u.postId}` : "");
      if (clave) porPost.set(clave, [...(porPost.get(clave) ?? []), a]);
    }
  }
  for (const lista of porPost.values()) {
    const videos = lista.filter((a) => a.tipo === "video");
    const imagenes = [...new Set(lista.filter((a) => a.tipo === "imagen"))];
    if (videos.length && imagenes.length === 1 && !portadas.has(imagenes[0].id)) portadas.set(imagenes[0].id, videos[0].id);
  }
  return portadas;
}

/**
 * Las VERSIONES de una pieza en una sola tarjeta. Cada pieza deja de 2 a 4 archivos (la cruda y la que lleva el texto, la
 * corrección del control, la recompuesta a 4:5, la del logo estampado, lo que se corrigió desde el chat) y la galería se
 * llenaba de casi-iguales. Se ve UNA por pieza —la que alguien marcó como la final; si no, la que usa una publicación;
 * si no, la que gusta; si no, la que pasó el control; si no, la más nueva— con las demás en `anteriores` (la tarjeta dice
 * «N versiones» y el visor las enseña). Lo de un carrusel, un reel o un proyecto se queda como está (su carpeta ya lo
 * agrupa). `archivos`, del más nuevo al más viejo. Pura.
 *
 * Los VIDEOS también: los renders de un mismo video animado (`ajustes.videoId`) son versiones aunque no lleven
 * `deArchivo` (los de antes no lo llevaban), y la PORTADA de un video (`portadasDeVideos`) va en su pila marcada
 * `esPortada`: nunca es la que se ve si hay video, y no cuenta como versión.
 */
export function apilarVersiones(archivos = [], carpetas = [], trabajos = []) {
  const grupos = new Set(carpetas.filter(esGrupo).map((c) => c.id));
  const enGrupo = (a) => Boolean(a?.carpetaId && grupos.has(a.carpetaId));
  const porClave = new Map(archivos.map((a) => [a.clave, a.id]));
  const ediciones = new Map(trabajos
    .filter((t) => /^Edita la imagen de referencia/.test(t.prompt ?? "") && porClave.has(t.medios?.reference?.[0]))
    .map((t) => [t.id, porClave.get(t.medios.reference[0])]));
  const porId = new Map(archivos.map((a) => [a.id, a]));
  const portadas = portadasDeVideos(archivos, new Set(archivos.filter(enGrupo).map((a) => a.id)));
  // Hasta dónde sube una pieza: su padre, o el video del que es portada; nunca a algo que vive en un grupo (se perdería
  // dentro de su tarjeta). Arriba del todo, un render de un video animado se junta con los demás renders de ese video.
  const raiz = (a) => {
    let r = a;
    for (let i = 0; i < 12; i++) {
      const p = porId.get(padreDe(r, ediciones) ?? portadas.get(r.id));
      if (!p || p === r || enGrupo(p)) break;
      r = p;
    }
    return r.modelo === "video-animado" && r.ajustes?.videoId && !padreDe(r, ediciones) ? `video:${r.ajustes.videoId}` : r.id;
  };
  const pilas = new Map();
  const claveDe = (a) => (enGrupo(a) ? a.id : raiz(a));
  for (const a of archivos) {
    const k = claveDe(a);
    pilas.set(k, [...(pilas.get(k) ?? []), a]);
  }
  // La que alguien escogió como la final (`principalAt`, la más reciente) manda; si no, la que usa una publicación, la que gusta…
  const puntos = (a) => (a.ajustes?.principalAt ? 16 : 0) + (estaUsado(a) ? 8 : 0) + (a.favorito ? 4 : 0) + (a.ajustes?.control?.estado === "ok" ? 2 : 0);
  const mejor = (x, m) => puntos(x) > puntos(m) || (puntos(x) === puntos(m) && x.ajustes?.principalAt && String(x.ajustes.principalAt) > String(m.ajustes?.principalAt ?? ""));
  const salida = [];
  const puestas = new Set();
  for (const a of archivos) {
    const pila = pilas.get(claveDe(a));
    if (puestas.has(pila)) continue;
    puestas.add(pila);
    const esPortada = (x) => portadas.has(x.id) && pila.some((y) => y.id === portadas.get(x.id) || (y.tipo === "video" && !portadas.has(y.id)));
    const candidatas = pila.filter((x) => !esPortada(x));
    const elegibles = candidatas.length ? candidatas : pila;
    // La primera de las que más puntúan: a igualdad, la más nueva (vienen de la más nueva a la más vieja).
    const vista = elegibles.reduce((m, x) => (mejor(x, m) ? x : m), elegibles[0]);
    const anteriores = pila.filter((x) => x !== vista).map((x) => (esPortada(x) ? { ...x, esPortada: true } : x));
    salida.push(anteriores.length ? { ...vista, anteriores } : vista);
  }
  return salida;
}

/** Cuántas versiones tiene una tarjeta (ella y las anteriores que no son portada) y cuántas portadas. Pura. */
export function cuentaDeVersiones(x) {
  const otras = x?.anteriores ?? [];
  const portadas = otras.filter((v) => v.esPortada).length;
  return { versiones: otras.length - portadas + 1, portadas };
}

/**
 * El visor pasa a OTRA versión de la misma pieza sin perder las demás ni cuál es la principal (la que enseña la tarjeta:
 * `vistaId`). Antes, tocar una versión la abría sola y ya no se podía volver a las otras, ni borrarlas, ni escoger cuál
 * se queda. Pura.
 */
export function verVersion(actual, v) {
  const limpia = ({ anteriores: _a, vistaId: _v, ...x }) => x;
  const pila = actual?.anteriores?.length ? [actual, ...actual.anteriores] : [];
  if (!v || !pila.some((x) => x.id === v.id)) return v;
  return { ...limpia(v), anteriores: pila.filter((x) => x.id !== v.id).map(limpia), vistaId: actual.vistaId ?? actual.id };
}

/** Tras mandar a la papelera la versión que se veía: la principal (si no era ésa) o la siguiente; null si no quedan. Pura. */
export function trasQuitarVersion(actual) {
  const resto = actual?.anteriores ?? [];
  if (!resto.length) return null;
  const sigue = resto.find((x) => x.id === actual.vistaId) ?? resto[0];
  const v = verVersion(actual, sigue);
  const anteriores = v.anteriores.filter((x) => x.id !== actual.id);
  const vistaId = actual.vistaId && actual.vistaId !== actual.id ? actual.vistaId : sigue.id;
  return anteriores.length ? { ...v, anteriores, vistaId } : { ...v, anteriores: undefined, vistaId: undefined };
}

/** El archivo que vuelve del servidor (tras «Me gusta», mover…) puesto en el visor sin perder sus versiones. Pura. */
export const conVersiones = (v, archivo) => (v?.id === archivo?.id ? { ...archivo, ...(v.anteriores ? { anteriores: v.anteriores } : {}), ...(v.vistaId ? { vistaId: v.vistaId } : {}) } : v);

/** «Carrusel · 6 láminas» · «Reel · 1 video y 5 fotogramas». */
export function textoDeGrupo(carpeta, piezas = []) {
  if (carpeta?.tipo === "proyecto") {
    const v = piezas.filter((a) => a.tipo === "video").length;
    const f = piezas.length - v;
    return `Proyecto · ${[v ? `${v} video${v === 1 ? "" : "s"}` : "", f ? `${f} ${f === 1 ? "imagen" : "imágenes"}` : ""].filter(Boolean).join(" y ") || "vacío"}`;
  }
  if (carpeta?.tipo === "reel") {
    const v = piezas.filter((a) => a.tipo === "video").length;
    const f = piezas.length - v;
    return `Reel · ${[v ? `${v} video${v === 1 ? "" : "s"}` : "", f ? `${f} fotograma${f === 1 ? "" : "s"}` : ""].filter(Boolean).join(" y ") || "vacío"}`;
  }
  return `Carrusel · ${piezas.length} lámina${piezas.length === 1 ? "" : "s"}`;
}

/**
 * La galería con cada carrusel, cada reel y cada PROYECTO en UNA tarjeta: `{ grupo: { carpeta, piezas, portada } }` donde
 * aparece su pieza más reciente, y lo demás tal cual. Un carrusel o un reel que está dentro de un proyecto no sale
 * aparte: va en la tarjeta del proyecto. `archivos` ya viene filtrado y del más nuevo al más viejo; `todos` es la galería
 * entera (las piezas de un grupo salen de ahí, también las que el filtro dejó fuera).
 */
export function agruparGaleria(archivos = [], carpetas = [], todos = archivos, trabajos = []) {
  const grupos = new Map(carpetas.filter(esGrupo).map((c) => [c.id, c]));
  if (!grupos.size) return archivos;
  const puestos = new Set();
  const salida = [];
  for (const a of archivos) {
    const c = a.carpetaId ? grupos.get(grupoDeArriba(a.carpetaId, carpetas)) : null;
    if (!c) { salida.push(a); continue; }
    if (puestos.has(c.id)) continue;
    puestos.add(c.id);
    if (esProyecto(c)) {
      const dentro = contenidoDeProyecto(c, carpetas, todos, trabajos);
      if (!dentro.todas.length) continue;
      const piezas = [...dentro.videos, ...dentro.grupos.map((g) => g.portada), ...dentro.imagenes].filter(Boolean);
      salida.push({ id: `grupo-${c.id}`, grupo: { carpeta: c, piezas, portada: dentro.final ?? piezas[0], contenido: dentro } });
      continue;
    }
    const piezas = piezasDeGrupo(c, todos);
    if (!piezas.length) continue;
    const portada = c.tipo === "reel" ? piezas.find((p) => p.tipo === "video") ?? piezas[0] : piezas[0];
    salida.push({ id: `grupo-${c.id}`, grupo: { carpeta: c, piezas, portada } });
  }
  return salida;
}

/** El nombre de cada pieza dentro del ZIP: «01.png», «02.jpg»… (el reel: «video-1.mp4», «fotograma-01.png»). */
export function nombresParaZip(carpeta, piezas = []) {
  const ext = (a) => ({ "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" }[a.mime] ?? (a.tipo === "video" ? "mp4" : "png"));
  let v = 0;
  let f = 0;
  return piezas.map((a) => {
    if (carpeta?.tipo === "reel") return a.tipo === "video" ? `video-${++v}.${ext(a)}` : `fotograma-${String(++f).padStart(2, "0")}.${ext(a)}`;
    return `${String(++f).padStart(2, "0")}.${ext(a)}`;
  });
}

/**
 * Qué trabajos se enseñan arriba: los que siguen vivos, y lo que falló o se
 * canceló en la última hora y la persona no ha descartado. Lo terminado bien
 * ya está en la galería.
 */
export function trabajosVisibles(trabajos = [], { descartados = new Set(), ahora = Date.now() } = {}) {
  return trabajos.filter((t) => {
    if (estaVivo(t.estado)) return true;
    if (descartados.has(t.id)) return false;
    if (t.estado === "fallido" || t.estado === "cancelado") return ahora - Date.parse(t.actualizado || t.creado) < 3_600_000;
    // Un trabajo que terminó con menos de lo pedido lleva su nota: que se vea.
    return t.estado === "hecho" && Boolean(t.nota) && ahora - Date.parse(t.terminado || t.actualizado) < 3_600_000;
  });
}

/** Lo que dice una tarjeta de trabajo en curso. */
export function fraseDeTrabajo(t) {
  const hechos = t.archivos?.length ?? 0;
  if (t.estado === "en_cola") return t.nota || (hechos ? `Van ${hechos} de ${t.n}. Sigue en cola…` : "En cola…");
  if (t.estado === "en_marcha") {
    // Un video se envía y luego se espera: lo que el servidor dice («Enviado…», «Generando…») es más útil que un «Creando».
    if (t.nota) return t.nota;
    const cosa = t.tipo === "video" ? "el video" : "la imagen";
    return t.n > 1 ? `Creando ${t.tipo === "video" ? "el" : "la"} ${hechos + 1} de ${t.n}…` : `Creando ${cosa}…`;
  }
  if (t.estado === "fallido") return t.error || "No salió.";
  if (t.estado === "cancelado") return hechos ? `Cancelado. Llegaron ${hechos} de ${t.n}.` : "Cancelado.";
  return t.nota || "";
}

/** «hace 3 min», «hace 2 h», «ayer», o la fecha. */
export function hace(iso, ahora = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((ahora - t) / 1000));
  if (s < 45) return "ahora";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86_400) return `hace ${Math.round(s / 3600)} h`;
  if (s < 172_800) return "ayer";
  return new Date(t).toLocaleDateString("es-PA", { day: "numeric", month: "short" });
}

/** «Se borra en 12 días», «Se borra hoy». */
export function textoPapelera(borradoAt, ahora = Date.now()) {
  const d = diasQueQuedan(borradoAt, ahora);
  return d <= 0 ? "Se borra hoy" : d === 1 ? "Se borra mañana" : `Se borra en ${d} días`;
}

/** Nombre del archivo al descargar: el prompt, corto y sin símbolos. */
export function nombreDeDescarga(archivo) {
  const ext = { "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg", "video/mp4": "mp4", "video/webm": "webm" }[archivo.mime] ?? "png";
  const base = String(archivo.prompt || "imagen").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "imagen";
  return `${base}.${ext}`;
}

// ------------------------------------------------------------
// Puro: de una publicación al Estudio y del Estudio a una publicación
// ------------------------------------------------------------

/** La proporción con que conviene crear la imagen o el video de una publicación. */
export function proporcionParaFormato(formato, tipo = "imagen") {
  if (formato === "reel" || formato === "historia") return "9:16";
  if (formato === "live") return "16:9";
  // Un post o un carrusel: 4:5 es lo más alto que admite el feed de Instagram. Un video de post, cuadrado no lo hacen los motores: vertical.
  return tipo === "video" ? "9:16" : "4:5";
}

/**
 * Lo que entra al compositor con «Usar» una idea de «Dame ideas»: la escena y, si la idea trae texto, la orden de
 * escribirlo EXACTO (igual que desde una publicación). Pura.
 */
export function ideaAlPedido(idea) {
  const pieza = textoDeLaPieza(idea?.texto);
  return [String(idea?.escena ?? "").trim(), pieza ? `Texto en la imagen, exacto y legible: ${pieza}` : ""].filter(Boolean).join("\n\n");
}

/** Un archivo escogido en Drive (BancoSelector) como `File`, para subirlo a la galería como cualquier otro. */
export async function archivoDeDrive(it) {
  const res = await fetch(it.url, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`No se pudo traer «${it.nombre}» de Drive.`);
  const blob = await res.blob();
  return new File([blob], it.nombre || (it.tipo === "video" ? "drive.mp4" : "drive.jpg"), { type: blob.type });
}

/**
 * La escena de una pieza partida en lo que se VE y lo que manda sobre el texto («NO escribas ningún texto…», «Texto en
 * la imagen, EXACTO…»): a «Otra versión» sólo se le da a reescribir lo primero, y lo segundo se vuelve a poner tal cual.
 * Pura.
 */
export function partirEscena(escena) {
  const t = String(escena ?? "").trim();
  const m = t.match(/\s*(NO escribas ningún texto|Texto en la imagen)/);
  if (!m || m.index === 0) return { escena: t, cola: "" };
  return { escena: t.slice(0, m.index).trim(), cola: t.slice(m.index).trim() };
}

/** El texto con que arranca el compositor desde una publicación: su idea y, si hay, lo que dice. */
export function promptDePublicacion(post = {}, { conTexto = true } = {}) {
  // «Qué se ve» (`escena`, del lote o escrito a mano) manda sobre la idea: es lo que se pensó para la imagen; la
  // idea (el brief) pasa entonces a contexto.
  const escena = String(post.escena ?? "").trim();
  const idea = escena || String(post.idea ?? "").trim();
  const titulo = String(post.title ?? "").trim();
  const texto = escena
    ? [String(post.idea ?? "").trim(), String(post.descripcion ?? post.script ?? "").trim()].filter(Boolean).join(" — ")
    : String(post.descripcion ?? post.script ?? "").trim();
  // El producto de la publicación (tipo de contenido), si la idea no lo nombra.
  const producto = String(post.producto ?? "").trim();
  const conProducto = producto && !idea.toLowerCase().includes(producto.toLowerCase()) ? `Producto: ${producto}.` : "";
  // Lo que va escrito encima (`textoPieza`): EXACTO, para que el motor no lo reescriba. En un carrusel va por
  // lámina, y en un video no (los modelos de video escriben mal: `conTexto: false`).
  const pieza = !conTexto || post.format === "carrusel" ? "" : textoDeLaPieza(post.textoPieza);
  // La composición que decidió el plan (el lote o «Planificar mes»): sugerida, la escena manda si dice otra.
  const comp = composicionDe(post.composicion);
  const partes = [
    [idea || titulo, conProducto].filter(Boolean).join(" "),
    comp ? `Composición sugerida: ${comp.linea.replace(/^Composición[^:]*:\s*/i, "")}` : "",
    pieza ? `Texto en la imagen, exacto y legible: ${pieza}` : "",
    idea && texto ? `Contexto de la publicación: ${texto.slice(0, 300)}` : "",
  ].filter(Boolean);
  return partes.join("\n\n").slice(0, 1500);
}

/**
 * Una imagen que ya está en una publicación (`/api/media/clientes/<cliente>/…`) vista como
 * un archivo del Estudio, para usarla de imagen inicial sin pasar por la galería. `null` si
 * no es una ruta del propio cliente: el servidor tampoco la aceptaría.
 */
export function archivoDesdeSrc(src, clienteId, prompt = "") {
  const ruta = String(src ?? "");
  const prefijo = "/api/media/";
  if (!ruta.startsWith(prefijo)) return null;
  let clave;
  try { clave = decodeURIComponent(ruta.slice(prefijo.length).split("?")[0]); } catch { return null; }
  if (!clave.startsWith(`clientes/${clienteId}/`) || clave.includes("..")) return null;
  return { id: `ext:${clave}`, src: ruta, clave, prompt: String(prompt ?? "").slice(0, 200) };
}

/**
 * La ficha de la galería de una imagen puesta en una publicación, para abrirla en el visor del Estudio («Corregir
 * esta», «Otra versión», «Recrear con mi marca»): la que ya está, por su ruta o su clave; si se subió directo al post o
 * vino de Drive, se sube ahora a la galería (si los bytes ya estaban, la galería devuelve la que había y no guarda otra
 * copia). Lanza si la imagen no es de ESTE cliente.
 */
export async function archivoEnGaleria(clienteId, src) {
  const ref = archivoDesdeSrc(src, clienteId);
  if (!ref) throw new Error("Esa imagen no está en el almacén de este cliente: súbela de nuevo a la publicación.");
  const g = await leerEstudio(clienteId);
  const ya = (g?.archivos ?? []).find((a) => a.src === src || a.clave === ref.clave);
  if (ya) return ya;
  const r = await fetch(src, { credentials: "same-origin" });
  if (!r.ok) throw new Error("No se pudo leer la imagen para abrirla en el Estudio.");
  const blob = await r.blob();
  const { archivo } = await subirImagen(clienteId, new File([blob], ref.clave.split("/").pop() || "imagen.jpg", { type: blob.type || "image/jpeg" }));
  return archivo;
}

/** El nombre de cada ajuste en la pantalla. */
export const ETIQUETA_AJUSTE = Object.freeze({
  aspectRatio: "Formato", imageSize: "Tamaño", resolution: "Resolución", duration: "Duración", calidad: "Calidad", formato: "Archivo",
  modo: "Calidad del video", sonido: "Sonido", voz: "Voz de la locución", factor: "Ampliar",
});

/** «4 s», «720p», «1K» según el ajuste. */
const VALORES = Object.freeze({
  calidad: { high: "Alta (pule en varias pasadas)", low: "Rápida" }, formato: { webp: "WebP (ligero)", png: "PNG", jpeg: "JPEG" },
  modo: { std: "Estándar (720p)", pro: "Pro (1080p)", "4K": "4K" }, sonido: { si: "Con sonido", no: "Sin sonido" },
  voz: { "": "La que escoja el modelo", ...VOCES_OMNI },
  factor: { 1: "Igual (sólo limpiar)", 2: "× 2", 4: "× 4" },
});

export function valorDeAjuste(nombre, valor) {
  if (nombre === "duration") return `${valor} s`;
  return VALORES[nombre]?.[valor] ?? valor;
}

// ------------------------------------------------------------
// Editar una imagen con una indicación sencilla
// ------------------------------------------------------------

/** Atajos de «¿Qué cambio?»: lo que más se pide. */
/**
 * Los ajustes del TEXTO de un toque: donde más se equivoca el diseño no es la ortografía sino dónde va el texto y de qué
 * tamaño. Cada uno es una edición precisa de la misma imagen (con medidas), sin escribir nada.
 */
export const AJUSTES_DE_TEXTO = Object.freeze([
  { id: "arriba", etiqueta: "Texto más arriba", instruccion: "Sube el bloque de texto completo (titular, apoyo y botón, juntos) unos 10 puntos porcentuales de la altura, sin cambiar su tamaño, su letra ni sus palabras, y sin que se salga de los márgenes" },
  { id: "abajo", etiqueta: "Texto más abajo", instruccion: "Baja el bloque de texto completo (titular, apoyo y botón, juntos) unos 10 puntos porcentuales de la altura, sin cambiar su tamaño, su letra ni sus palabras, y sin que se salga de los márgenes" },
  { id: "pequeno", etiqueta: "Texto más pequeño", instruccion: "Reduce el tamaño de todo el texto un 20 % manteniendo su posición, su alineación, su letra y sus palabras" },
  { id: "grande", etiqueta: "Texto más grande", instruccion: "Aumenta el tamaño del titular un 25 % (y el apoyo en proporción) manteniendo su posición y su alineación, sin que se salga de los márgenes ni tape el sujeto" },
  { id: "centrar", etiqueta: "Centrar el texto", instruccion: "Centra el bloque de texto en horizontal, con el mismo margen a cada lado, sin cambiar su tamaño ni su altura" },
]);

/**
 * «Igualar a otra lámina»: el texto de esta imagen con la MISMA posición, tamaño, peso y alineación que en otra de la
 * misma serie (va de referencia 2, sólo por la composición y la tipografía). Para el carrusel perfecto con una lámina
 * que quedó con el texto muy arriba. Pura.
 */

export const ATAJOS_EDICION = Object.freeze([
  "Quita el texto",
  "Cambia el fondo por uno liso y claro",
  "Más luz, más brillante",
  "Acerca más el producto",
  "Quita los objetos que distraen",
  "Hazla más cálida",
]);

/** Cómo se llama cada sitio de una imagen de apoyo, y qué hace ahí. */
export const RANURAS = Object.freeze({
  start: { nombre: "Imagen inicial", ayuda: "el video empieza en esta imagen" },
  end: { nombre: "Imagen final", ayuda: "el video termina en esta imagen" },
  reference: { nombre: "Referencia", ayuda: "el modelo toma de ella lo que le digas: personaje, producto, estilo…" },
  video: { nombre: "Video de referencia", ayuda: "el modelo sigue este video" },
});

/**
 * Los sitios LIBRES donde puede ir un archivo de la galería con este modelo, en orden: inicial, final, referencia (un
 * video, sólo video de referencia). Si hay más de uno, la pantalla pregunta: antes iba siempre al primero libre y en
 * video eso era la imagen inicial, así que una referencia nunca llegaba a referencias. Pura.
 */
export function ranurasLibres(medios = {}, modelo = {}, archivo = {}) {
  const lista = (rol) => medios[rol] ?? [];
  if (archivo.tipo === "video") return modelo.video && !lista("video").length ? ["video"] : [];
  const puesta = (rol) => lista(rol).some((x) => x.id === archivo.id);
  const libres = [];
  if (modelo.inicial && !lista("start").length) libres.push("start");
  if (modelo.final && lista("start").length && !lista("end").length && !puesta("start")) libres.push("end");
  if (modelo.referencias && lista("reference").length < modelo.referencias) libres.push("reference");
  return libres;
}

/** ¿De qué imagen sale esta edición? El id del archivo original, si se sabe por su trabajo. Pura. */
export function originalDe(archivo, trabajos = [], archivos = []) {
  const t = trabajos.find((x) => x.id === archivo?.trabajoId);
  const clave = t?.medios?.reference?.[0];
  if (!clave || !/^Edita la imagen de referencia:/.test(t.prompt ?? "")) return null;
  return archivos.find((a) => a.clave === clave) ?? null;
}

/** El lote de anuncios: la IA escribe las ideas por nivel → `{ ideas, producto, conEstudio }` (texto: no gasta en el motor). */
export const ideasDeLote = (clienteId, datos) => pedir(`${base(clienteId)}/lote/ideas`, post(datos));

/** «Dame ideas»: { tipo?, n?, video?, tema?, semilla? } → `{ ideas, productos }` (texto: no gasta en el motor). */
export const ideasDelEstudio = (clienteId, datos) => pedir(`${base(clienteId)}/ideas`, post(datos));

/** El lote del mes completo: { mes, dias, formato, semilla?, usados? } → `{ ideas, productos }` (texto). */
export const ideasDelMes = (clienteId, datos) => pedir(`${base(clienteId)}/lote/mes`, post(datos));

/** «Guardar como regla»: suma una frase a las reglas que no se rompen del kit del cliente. Devuelve `{ kit }`. */
export const guardarRegla = (clienteId, regla) => pedir(`${base(clienteId)}/kit/reglas`, post({ regla }));

// ------------------------------------------------------------
// El formulario del compositor (fuera de Estudio.jsx: la pestaña tiene tope de 20 kB comprimidos)
// ------------------------------------------------------------

export const MEDIOS_VACIOS = () => ({ reference: [], start: [], end: [], video: [] });
/** Lo que cabe de cada papel en un modelo (al cambiar de modelo o de tipo, lo que no cabe se cae). */
export const recortarMedios = (medios, m) => ({
  reference: medios.reference.slice(0, m.referencias || 0), start: medios.start.slice(0, m.inicial || 0),
  end: medios.end.slice(0, m.final || 0), video: (medios.video ?? []).slice(0, m.video || 0),
});
/** Las claves de R2 de cada papel de los medios. */
export const clavesDe = (medios) => Object.fromEntries(Object.entries(medios).map(([rol, lista]) => [rol, lista.map((a) => a.clave)]));

/** El formulario con que arranca el compositor. */
export function formularioInicial(motores, inicial, productos = [], fijados = {}) {
  const activos = Object.fromEntries(Object.entries(motores).map(([k, v]) => [k, v.activo]));
  const tipo = inicial?.tipo ?? "imagen";
  // Un modelo pedido de fuera sólo se respeta si tiene llave: uno sin llave no se puede pedir, y la lista ya no
  // enseña los que no tienen (el recreador escoge entre los que hay: lib/recrear.js).
  const pedido = inicial?.modelo ? modeloPorId(inicial.modelo) : null;
  const m = pedido?.tipo === tipo && (pedido.motor === "prueba" || activos[pedido.motor]) ? pedido : modeloPreferido(activos, tipo, fijados[tipo]);
  const medios = MEDIOS_VACIOS();
  if (inicial?.inicio) medios.start = [inicial.inicio];
  // Desde una publicación de un producto con fotos en el catálogo, sus fotos van de referencia: sale el producto REAL.
  const delProducto = tipo === "imagen" && !inicial?.inicio ? fotosDelPost(productos, inicial?.post ?? {}) : [];
  // Lo que llega de fuera (la pieza de la que se pide otra versión, una referencia de la competencia) y las fotos del producto.
  const referencias = [...(inicial?.referencias ?? []), ...delProducto.filter((f) => !(inicial?.referencias ?? []).some((r) => r.clave === f.clave))];
  if (referencias.length) medios.reference = referencias.slice(0, m.referencias || 0);
  if (inicial?.video && m.video) medios.video = [inicial.video];
  return {
    tipo, modelo: m.id, prompt: inicial?.prompt ?? "", n: 1, medios,
    // Los ajustes que trae (la duración y el sonido del recreador) y la proporción; `ajustesDe` descarta lo que el modelo no admite.
    ajustes: ajustesDe(m, { ...(inicial?.ajustes ?? {}), ...(inicial?.proporcion ? { aspectRatio: inicial.proporcion } : {}) }, clavesDe(medios)),
  };
}

/**
 * Las fotos REALES de todos los productos de una publicación (el principal y los que salen con él), una de cada uno
 * antes que la segunda de ninguno (`fotosDeVariosProductos`). Quien arma la pieza recorta a lo que cabe en el modelo.
 */
export const fotosDelPost = (productos = [], post = {}, huecos = 8) => fotosDeVariosProductos(productos, productosDelPost(post), huecos);
