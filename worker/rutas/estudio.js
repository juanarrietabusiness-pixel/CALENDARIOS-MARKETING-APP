// ============================================================
// /api/estudio — el Estudio de imágenes de cada cliente
//
//   GET    /motores                                Qué motores tienen llave (nunca la llave)
//   GET    /<cliente>                              La galería (la primera página; ?hasta=<fecha>: todo desde ahí), la papelera,
//                                                   las carpetas y los trabajos; `siguiente`, el cursor de «Cargar más»
//   GET    /<cliente>/galeria?antes=<fecha>        «Cargar más»: la página siguiente → { archivos, siguiente }
//   GET    /<cliente>/galeria?q=<texto>            Buscar en TODA la galería → { archivos, total, buscadas, completa }
//   POST   /<cliente>/trabajos                     Pedir { modelo, prompt, n, ajustes, medios, confirmado, calendarId?, postId? }
//   GET    /<cliente>/trabajos/<id>                Un trabajo (no lo avanza)
//   POST   /<cliente>/trabajos/<id>/avanzar        UN paso: una imagen
//   POST   /<cliente>/trabajos/<id>/cancelar
//   POST   /<cliente>/trabajos/<id>/reintentar
//   POST   /<cliente>/mejorar-video                «Mejorar mi video» { archivoId, modo: escalar|look|cambiar|angulos, look?,
//                                                    instruccion?, referencias? (ids), angulos? (ids), factor?, confirmado? }:
//                                                    sin `confirmado`, 409 con el costo y el resumen; con él, el encargo
//                                                    (color y ganchos con el momento fuerte: gratis, sin preguntar)
//   POST   /<cliente>/mejorar-video/muestra        { archivoId|clave, color, t? } → JPEG: un cuadro con ese color
//   POST   /<cliente>/mejorar-video/textos         { archivoId|clave, para: texto|entrada|cierre, cuantos?, idea? } →
//                                                    { textos, momento, formas }: la IA escribe los ganchos (no crea nada)
//   POST   /<cliente>/encargos                     { tipo: "lote", pasos, … }: una cadena de piezas que lleva el SERVIDOR
//   GET    /<cliente>/encargos                     Los de este cliente en marcha y los de las últimas 48 h
//   GET    /<cliente>/encargos/<id>                Uno, con las imágenes que ya salieron
//   POST   /<cliente>/encargos/<id>/avanzar        UN paso (lo da también la bomba del espacio, sin pantalla)
//   POST   /<cliente>/encargos/<id>/cancelar
//   POST   /<cliente>/encargos/<id>/final          { pasoId, finales }: lo que puso el navegador (texto de plantilla, logo)
//   POST   /<cliente>/encargos/<id>/continuar      Un REEL tras revisar su storyboard: { salida: "uno"|"clips", video, montaje?, finales? }
//   POST   /<cliente>/encargos/<id>/montar         Un REEL: «Montarlo aquí» { automatico?, confirmadoVoz? } (y confirmar la voz)
//   POST   /<cliente>/mejorar                      { idea, tipo, pieza? }: la IA devuelve la idea más clara (texto)
//   POST   /<cliente>/fichas                     { piezas, concepto? }: el director de arte, una ficha de diseño por pieza (texto)
//   POST   /<cliente>/versiones                    { idea, n, tipo, original?, texto? }: 1–3 escenas distintas con la misma
//                                                   información (texto; con una ficha, el director mirando la original)
//   POST   /<cliente>/lote/ideas                   { modo: niveles|matriz|tipos, desde?, tamano?, … }: la producción en lote, por tandas (texto)
//   POST   /<cliente>/lote/mes                     { mes, dias, formato, desde?, tamano? }: una pieza por día del mes, con el ritmo y la matriz (texto)
//   POST   /<cliente>/ideas                        { tipo?, n?, video?, tema? }: «Dame ideas», variadas o de un tipo (texto)
//   POST   /<cliente>/carrusel/propuesta           { guion?, tema?, preset?, estilo?, productoId?, personajes?, estructura? }: el plan por láminas (texto)
//   POST   /<cliente>/carrusel/ideas               { preset?, tema?, productoId?, n?, usados? }: ideas de carrusel con su guion (texto)
//   POST   /<cliente>/reel/ideas                   { preset?, tema?, productoId?, n?, usados?, segundos? }: ideas de reel IA (texto)
//   POST   /<cliente>/reel/guion                   { idea, segundos?, preset?, estilo?, productoId?, personajes?, estructuraId? }: el guion por planos (texto), con la estructura de guion de la agencia
//   POST   /<cliente>/reel/mes                     { calendarId, postIds | postId, confirmado? }: los reels del mes (asistente del mes)
//   POST   /<cliente>/guion-corto                  { idea, segundos, post? }: guion de un video de 8 o 10 s (texto)
//   POST   /<cliente>/video-producto/guion         { productoId, segundos?, idea?, post? }: la receta «Video del producto» (texto)
//   PUT    /<cliente>/kit                          { kit }: guarda el kit de marca (paleta, presets, logo…)
//   POST   /<cliente>/kit/preparar                 La IA PROPONE el kit desde el cerebro (no guarda)
//   POST   /<cliente>/kit/moodboard                { archivoIds: 3–10 }: la IA MIRA esas imágenes de la galería de ESTE
//                                                   cliente y PROPONE lo visual del kit (estilo, luz, paleta, referencias
//                                                   de estilo, «nunca»); no guarda
//   POST   /<cliente>/kit/aprender                 La IA MIRA los «Me gusta» y la papelera y PROPONE reglas visuales (no guarda)
//   POST   /<cliente>/revisar                      { archivoId } o { clave }: la IA mira la imagen contra el kit
//   POST   /<cliente>/revisar-video                { archivoId } o { clave }, idea?, productoId?, formato?, otraVez?, fotogramas?:
//                                                   «¿Está listo este video?» (queda en la ficha: la segunda vez no se paga)
//   POST   /<cliente>/serie                        { imagen (JPEG base64), total }: «Las piezas juntas» del mes
//   POST   /<cliente>/archivos                     Subir a mano (multipart: archivo, carpetaId?, origenId?, plantilla?);
//                                                   la misma imagen dos veces → 200 con la ficha que había y `repetido`
//   POST   /<cliente>/archivos/<id>/cambiar        { favorito?, carpetaId? }
//   POST   /<cliente>/archivos/<id>/uso            { calendarId, postId }: lo usa una publicación
//   POST   /<cliente>/archivos/<id>/papelera       A la papelera
//   POST   /<cliente>/archivos/<id>/recuperar      De la papelera
//   POST   /<cliente>/archivos/<id>/perdido        Quitar la ficha de un archivo que ya no está en R2
//   DELETE /<cliente>/archivos/<id>?forzar=1       Borrar del todo (sólo desde la papelera)
//   POST   /<cliente>/papelera                    { ids } VARIAS a la papelera de una vez (lo de la marca se queda y se dice)
//   POST   /<cliente>/papelera/vaciar           Todo lo que no se usa de verdad; dice qué se queda y por qué
//   POST   /<cliente>/kit/perdidas              Quita del kit y del catálogo lo de la marca que ya no existe
//   POST   /<cliente>/archivos/<id>/control         { texto? }: el control de calidad (la IA mira la pieza; queda en la ficha)
//   POST   /<cliente>/archivos/<id>/deconstruir     { otraVez?, fotogramas? }: «Desglosar toma por toma» un video (la IA
//                                                   lo describe sin opinar; queda en la ficha: la segunda vez no se paga)
//   POST   /<cliente>/director                     { idea, formato, segundos, productoId }: la idea mejorada como director
//                                                   comercial, con qué cambió y por qué (no guarda)
//   GET    /<cliente>/voz/<voz>                    la muestra de una voz de Google (audio/wav; se pide una vez y queda en R2)
//   POST   /<cliente>/kit/fuente                   multipart «archivo»: la fuente de la marca (TTF, OTF, WOFF, WOFF2) → { clave }
//   POST   /<cliente>/kit/reglas                   { regla } → se suma a «Reglas que no se rompen» del kit
//   PUT    /<cliente>/kit/lexico                   { lexico } → el léxico de la marca (cómo se dice algo, qué nunca)
//   POST   /<cliente>/kit/plantillas               { archivoId, nombre?, uso? }: «Guardar como plantilla» (la IA saca su sistema)
//   DELETE /<cliente>/kit/plantillas/<id>          quita una plantilla del kit (la imagen se queda en la galería)
//   POST   /<cliente>/carpetas                     { nombre, tipo?, reusar? } (tipo «carrusel» | «reel» | «proyecto»: la galería la agrupa;
//                                                   «auto»: la pone la aplicación y no gasta las 30 de la persona)
//   PUT    /<cliente>/carpetas/<id>                { nombre?, orden?, proyectoId? } (orden: ids de sus piezas, en orden;
//                                                   proyectoId: el proyecto donde va un carrusel o un reel, null lo saca)
//   DELETE /<cliente>/carpetas/<id>[?con_archivos=1]  (con la opción, sus piezas van ANTES a la papelera)
//
// Todo pasa por `clienteDe()`: el cliente tiene que ser de este espacio y, si
// quien pregunta es un colaborador, de los suyos. Uno ajeno da «no
// encontrado», igual que /api/media y /api/cerebro.
//
// Las lecturas son GET a propósito: alguien de sólo lectura puede mirar la
// galería, que es lo único que este papel hace. Pedir una imagen gasta, y
// eso ya lo corta `worker/index.js` antes de llegar aquí.
// ============================================================

import { json, error, cuerpo, noEncontrado, CABECERAS_API } from "../lib/respuesta.js";
import { muestraDeVoz } from "../lib/estudio/voz.js";
import { revisarComoDirector } from "../lib/estudio/director.js";
import { firma, difundir } from "../lib/vivo.js";
import { estadoMotores } from "../lib/estudio/motores.js";
import { mejorarIdea, versionesDeIdea } from "../lib/estudio/prompt.js";
import { fichasDeDiseno } from "../lib/estudio/fichas.js";
import { guionCorto, guionDeVideoProducto } from "../lib/estudio/guionCorto.js";
import { kitDe, guardarKit, guardarLexico, prepararKit, prepararKitDesdeImagenes, revisarPieza, subirFuente } from "../lib/estudio/kit.js";
import { guardarPlantilla, quitarPlantilla } from "../lib/estudio/plantillas.js";
import { revisarVideo } from "../lib/estudio/revisionVideo.js";
import { deconstruirVideo } from "../lib/estudio/deconstructor.js";
import { revisarSerie } from "../lib/estudio/serie.js";
import { sistemaDePortada, controlarPieza } from "../lib/estudio/control.js";
import { aprenderDeLoVisual } from "../lib/estudio/aprender.js";
import { produccionDeLote } from "../lib/estudio/lote.js";
import { ideasDelEstudio } from "../lib/estudio/ideas.js";
import { propuestaDeCarrusel } from "../lib/estudio/carrusel.js";
import { guionDeReel } from "../lib/estudio/reel.js";
import { reelsDelMes } from "../lib/estudio/reelDelMes.js";
import { ideasDeFormato } from "../lib/estudio/ideasFormato.js";
import { estrategiaDelMes } from "../lib/estudio/estrategiaMes.js";
import { leerMercado, guardarCatalogo } from "../lib/mercado.js";
import { angulosDeAnuncio, fotosDelCatalogo, productosActivos, lineaDeProducto } from "../../src/lib/estudioMercado.js";
import { MAX_REGLAS, clavesDeLaMarca, sinClavesPerdidas } from "../../src/lib/kitMarca.js";
import {
  crearTrabajo, avanzarTrabajo, cancelarTrabajo, reintentarTrabajo, trabajoPublico, ErrorEstudio,
} from "../lib/estudio/trabajos.js";
import {
  leerGaleria, subirArchivo, cambiarArchivo, marcarUso, enviarAPapelera, variasAPapelera, recuperar, borrarParaSiempre, quitarPerdido,
  vaciarPapelera, crearCarpeta, renombrarCarpeta, ordenarCarpeta, ponerEnProyecto, borrarCarpeta, archivoPublico, clavesPerdidas,
  paginaDeGaleria, buscarEnGaleria,
} from "../lib/estudio/galeria.js";
import { motorVideoDe } from "../lib/estudio/motorVideo.js";
import { crearMejora, muestraDeColor, textosDeGancho } from "../lib/estudio/mejoraVideo.js";
import { crearEncargo, avanzarEncargo, cancelarEncargo, finalesDePaso, encargoPublico, encargoConArchivos, accionDeReel } from "../lib/estudio/encargos.js";
import { ponerPiezasEnPost, ErrorPoner } from "../lib/estudio/ponerPiezas.js";
import { topeSinPreguntar, leerConfigIA } from "../lib/configIA.js";

const ID = /^[\w-]{1,80}$/;


/** Una respuesta de error de este módulo: lleva además el `codigo` y el costo, que la pantalla usa para pedir confirmación. */
const fallo = (e) => json({ error: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.costo != null ? { costo: e.costo } : {}), ...(e.usos != null ? { usos: e.usos } : {}), ...(e.que ? { que: e.que } : {}), ...(e.motivo ? { motivo: e.motivo } : {}), ...(e.resumen ? { resumen: e.resumen } : {}), ...(e.aviso ? { aviso: e.aviso } : {}), ...(e.motores ? { motores: e.motores, motor: e.motor } : {}) }, e.estado ?? 400);

export async function rutasEstudio(req, env, { acceso, usuario, partes, metodo }) {
  const [, a, b, c, d] = partes;

  if (a === "motores" && !b && metodo === "GET") {
    // `motorVideo`: el motor de la agencia para todos los videos («» = el recomendado; Ajustes → IA).
    const config = await leerConfigIA(acceso).catch(() => null);
    return json({ motores: estadoMotores(env), motorVideo: config?.motor_video ?? "" });
  }

  if (!ID.test(String(a ?? ""))) return noEncontrado("Cliente");
  const cliente = await acceso.leerUno("clients", { id: a });
  if (!cliente) return noEncontrado("Cliente");
  const por = firma(usuario, req);
  const avisar = () => difundir(env, acceso.ownerId, { tipo: "estudio", clientId: cliente.id, por });
  // Lo que la MARCA sigue usando (el kit y las fotos del catálogo): la papelera no lo borra de verdad.
  const marcaDe = async () => {
    const mercado = await leerMercado(acceso, cliente.id).catch(() => null);
    const productos = mercado ? fotosDelCatalogo(mercado.catalogo) : [];
    return { mercado, productos, protegidas: clavesDeLaMarca(kitDe(cliente), productos) };
  };

  try {
    // ---------- La galería ----------
    if (!b && metodo === "GET") {
      // Los ganchos del estudio de mercado aprobado, para escoger uno con el preset de anuncio (con su precio).
      const { mercado, productos, protegidas } = await marcaDe();
      // `?hasta=`: la pantalla ya cargó varias páginas («Cargar más») y relee todo desde la más vieja que tiene.
      const galeria = await leerGaleria(env, acceso, cliente.id, { protegidas, hasta: new URL(req.url).searchParams.get("hasta") });
      // Lo de la marca cuyo archivo ya no está (lo borró una papelera de antes) no se ofrece: si no, TODA pieza que lo
      // llevaba de referencia fallaba con «Una de las imágenes ya no existe». Lo guardado no se toca; `perdidas` lo dice.
      const perdidas = await clavesPerdidas(env, protegidas, galeria);
      const limpio = sinClavesPerdidas(kitDe(cliente), productos, perdidas);
      return json({
        ...galeria, kit: limpio.kit,
        angulos: mercado ? angulosDeAnuncio(mercado.estudio, mercado.catalogo) : [],
        // Las fotos de cada producto, para ponerlas de referencia (las de una publicación de ese producto, solas).
        productos: limpio.productos,
        // Los productos activos SIN fotos (o con todas perdidas): el semáforo del kit (fase 7) avisa de ellos, sin pedir
        // el catálogo aparte.
        sinFotos: mercado
          ? productosActivos(mercado.catalogo).filter((p) => !limpio.productos.some((x) => x.id === p.id)).slice(0, 30).map((p) => ({ id: p.id, nombre: p.nombre }))
          : [],
        ...(perdidas.size ? { perdidas: [...perdidas].map((c) => ({ clave: c, ...protegidas.get(c) })) } : {}),
        // Cuándo se aprobó el estudio de mercado: el semáforo de Marca pide revisarlo cada mes (curso, entrega 8).
        estudioMercado: { aprobadoAt: mercado?.estudio?.aprobadoAt ?? null, conBorrador: Boolean(mercado?.borrador) },
        // «Crear imágenes sin preguntar» del espacio (Ajustes → IA): el tope por pedido, 0 = apagado. El compositor lo
        // mira antes de su «¿Seguimos?» (src/lib/sinPreguntar.js).
        sinPreguntar: await topeSinPreguntar(acceso),
        // El motor escogido para los videos de este cliente («» = el recomendado; src/lib/motorDeVideo.js).
        motorVideo: await motorVideoDe(acceso, cliente),
      });
    }

    // ---------- La galería por páginas («Cargar más») y la búsqueda en TODA la galería, no sólo en lo cargado ----------
    if (b === "galeria" && !c && metodo === "GET") {
      const q = new URL(req.url).searchParams;
      const { productos, protegidas } = await marcaDe();
      const texto = String(q.get("q") ?? "").trim().slice(0, 120);
      if (texto) return json(await buscarEnGaleria(acceso, cliente.id, texto, { protegidas, productos }));
      if (!q.get("antes")) return error("Falta desde dónde («antes») o qué buscar («q»).", 400);
      return json(await paginaDeGaleria(acceso, cliente.id, q.get("antes"), { protegidas }));
    }

    // ---------- «Revisar como director comercial»: la idea de un video, mejorada y con su porqué (no guarda) ----------
    if (b === "director" && !c && metodo === "POST") {
      const datos = (await cuerpo(req)) ?? {};
      let producto = "";
      if (datos.productoId) {
        const mercado = await leerMercado(acceso, cliente.id).catch(() => null);
        const p = mercado ? productosActivos(mercado.catalogo).find((x) => x.id === String(datos.productoId)) : null;
        if (p) producto = lineaDeProducto(p, { inventario: mercado.inventario }).slice(2);
      }
      return json(await revisarComoDirector(env, acceso, cliente, {
        idea: String(datos.idea ?? "").slice(0, 2000), formato: String(datos.formato ?? "reel"), segundos: Number(datos.segundos) || 10, producto,
      }));
    }

    // ---------- Escuchar una voz de la marca (la misma para toda la agencia; se paga una vez) ----------
    if (b === "voz" && c && !d && metodo === "GET") {
      const { cuerpo: audio } = await muestraDeVoz(env, acceso, String(c));
      return new Response(audio, {
        headers: { ...CABECERAS_API, "Content-Type": "audio/wav", "Cache-Control": "private, max-age=86400" },
      });
    }

    // ---------- El kit de marca ----------
    if (b === "kit") {
      if (!c && metodo === "PUT") {
        const datos = await cuerpo(req);
        if (!datos?.kit) return error("Falta el kit");
        const kit = await guardarKit(env, acceso, cliente, datos.kit);
        avisar();
        return json({ kit });
      }
      // «Quitarlas del kit»: lo de la marca cuyo archivo ya no existe (lo borró una papelera de antes) sale del kit y del
      // catálogo GUARDADOS. Hasta ahora sólo se escondía al leer, y el aviso «Falta una imagen de la marca» no se iba nunca.
      if (c === "perdidas" && !d && metodo === "POST") {
        const { mercado, protegidas } = await marcaDe();
        const perdidas = await clavesPerdidas(env, protegidas, await leerGaleria(env, acceso, cliente.id, { protegidas }));
        if (!perdidas.size) return json({ quitadas: 0, kit: kitDe(cliente) });
        const kit = await guardarKit(env, acceso, cliente, sinClavesPerdidas(kitDe(cliente), [], perdidas).kit);
        const catalogo = (mercado?.catalogo ?? []).map((p) => ({ ...p, fotos: (p.fotos ?? []).filter((k) => !perdidas.has(k)) }));
        if (mercado && catalogo.some((p, i) => p.fotos.length !== (mercado.catalogo[i].fotos ?? []).length)) {
          await guardarCatalogo(env, acceso, cliente, catalogo);
        }
        avisar();
        return json({ quitadas: perdidas.size, kit });
      }
      // El LÉXICO de la marca (src/lib/lexico.js): sólo por aquí (el PUT del kit lo conserva), sobre el kit GUARDADO.
      if (c === "lexico" && !d && metodo === "PUT") {
        const datos = await cuerpo(req);
        if (!Array.isArray(datos?.lexico)) return error("Falta el léxico (una lista de reglas).");
        const kit = await guardarLexico(env, acceso, cliente, datos.lexico);
        avisar();
        return json({ kit });
      }
      // «Guardar como regla»: una corrección que se repite pasa a las reglas del kit (sobre el kit GUARDADO, no el que
      // tenga abierto la pantalla: así no pisa lo que otra persona cambió).
      if (c === "reglas" && metodo === "POST") {
        const datos = await cuerpo(req);
        const regla = String(datos?.regla ?? "").replace(/\s+/g, " ").trim();
        if (!regla) return error("Escribe la regla.");
        const actual = kitDe(cliente);
        if (actual.reglas.length >= MAX_REGLAS && !actual.reglas.some((r) => r.toLowerCase() === regla.toLowerCase().replace(/[.\s]+$/, ""))) {
          return error(`El kit ya tiene ${MAX_REGLAS} reglas: quita alguna en el kit de marca.`, 409);
        }
        const kit = await guardarKit(env, acceso, cliente, { ...actual, reglas: [...actual.reglas, regla] });
        avisar();
        return json({ kit });
      }
      // La fuente de la marca: se guarda el archivo (no el kit); la pantalla dibuja la muestra y guarda el kit con las dos.
      if (c === "fuente" && metodo === "POST") {
        const form = await req.formData().catch(() => null);
        return json(await subirFuente(env, cliente, form?.get("archivo")), 201);
      }
      // «Guardar como plantilla»: la pieza pasa al kit con su sistema de diseño (la IA la mira una vez).
      if (c === "plantillas" && !d && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        const r = await guardarPlantilla(env, acceso, cliente, { archivoId: datos.archivoId, nombre: datos.nombre, uso: datos.uso });
        avisar();
        return json(r, 201);
      }
      if (c === "plantillas" && d && metodo === "DELETE") {
        const r = await quitarPlantilla(env, acceso, cliente, String(d));
        avisar();
        return json(r);
      }
      if (c === "preparar" && metodo === "POST") return json(await prepararKit(env, acceso, cliente));
      if (c === "moodboard" && !d && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        return json(await prepararKitDesdeImagenes(env, acceso, cliente, datos.archivoIds));
      }
      if (c === "aprender" && metodo === "POST") return json(await aprenderDeLoVisual(env, acceso, cliente));
    }
    if (b === "revisar-video" && !c && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      const porId = ID.test(String(d.archivoId ?? ""));
      if (!porId && !String(d.clave ?? "").trim()) return error("Falta el video.");
      try {
        return json(await revisarVideo(env, acceso, cliente, {
          archivoId: porId ? String(d.archivoId) : "", clave: porId ? "" : String(d.clave).slice(0, 400), fotogramas: d.fotogramas,
          idea: String(d.idea ?? "").slice(0, 1200), productoId: String(d.productoId ?? "").slice(0, 80),
          formato: String(d.formato ?? "reel"), otraVez: d.otraVez === true,
        }));
      } catch (e) {
        if (e?.estado) return fallo(e);
        throw e;
      }
    }
    if (b === "serie" && !c && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      try {
        return json(await revisarSerie(env, acceso, cliente, { imagen: d.imagen, total: d.total }));
      } catch (e) {
        if (e?.estado) return fallo(e);
        throw e;
      }
    }
    if (b === "revisar" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      return json(await revisarPieza(env, acceso, cliente, datos?.archivoId, { clave: typeof datos?.clave === "string" ? datos.clave : null }));
    }

    // ---------- «Poner en una publicación…»: lo que ya está en la galería, a un post de cualquier mes (no cobra) ----------
    if (b === "poner" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await ponerPiezasEnPost(env, acceso, cliente, {
          postId: datos.postId, calendarId: datos.calendarId ?? null, carpetaId: datos.carpetaId ?? "",
          archivoIds: datos.archivoIds ?? [], modo: datos.modo, como: typeof datos.como === "string" ? datos.como : "",
        }));
      } catch (e) {
        if (e instanceof ErrorPoner) return fallo(e);
        throw e;
      }
    }

    // ---------- «Mejorar mi video» y «Varios ángulos» (mejoraVideo.js): un encargo que arma el servidor ----------
    // La muestra de un color (un cuadro con el grade, gratis) y los textos de los ganchos (la IA escribe, no crea nada).
    if (b === "mejorar-video" && (c === "muestra" || c === "textos") && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return c === "muestra" ? await muestraDeColor(env, acceso, cliente, datos) : json(await textosDeGancho(env, acceso, cliente, datos));
      } catch (e) {
        if (e instanceof ErrorEstudio) return fallo(e);
        if (e?.estado) return json({ error: e.message }, e.estado);
        throw e;
      }
    }
    if (b === "mejorar-video" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        const fila = await crearMejora(env, acceso, cliente, datos, { usuario, crearEncargo });
        return json(await encargoConArchivos(acceso, fila), 201);
      } catch (e) {
        if (e instanceof ErrorEstudio) return fallo(e);
        throw e;
      }
    }

    // ---------- Los encargos: la cadena de piezas que sigue en el servidor ----------
    if (b === "encargos") {
      const conArchivos = (fila) => encargoConArchivos(acceso, fila);
      if (!c && metodo === "POST") {
        const datos = await cuerpo(req);
        if (!datos) return error("JSON inválido");
        try {
          return json(await conArchivos(await crearEncargo(env, acceso, cliente, datos, { usuario })), 201);
        } catch (e) {
          if (e instanceof ErrorEstudio) return fallo(e);
          throw e;
        }
      }
      if (!c && metodo === "GET") {
        const desde = new Date(Date.now() - 48 * 3600_000).toISOString();
        const filas = (await acceso.leer("estudio_encargos", { client_id: cliente.id }, "created_at desc", 20))
          .filter((f) => f.estado === "en_marcha" || f.created_at >= desde);
        return json({ encargos: filas.map((f) => encargoPublico(f)) });
      }
      if (!ID.test(String(c ?? ""))) return noEncontrado("Encargo");
      const fila = await acceso.leerUno("estudio_encargos", { id: c, client_id: cliente.id });
      if (!fila) return noEncontrado("Encargo");
      if (!d && metodo === "GET") return json(await conArchivos(fila));
      if (d === "avanzar" && metodo === "POST") {
        const r = await avanzarEncargo(env, acceso, c);
        return json({ ...(await conArchivos(r?.encargo ?? fila)), ocupado: Boolean(r?.ocupado) });
      }
      if (d === "cancelar" && metodo === "POST") return json(await conArchivos(await cancelarEncargo(env, acceso, c)));
      // El reel: seguir tras revisar el storyboard, o montarlo (y confirmar la voz del montaje).
      if ((d === "continuar" || d === "montar") && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        try {
          const r = await accionDeReel(env, acceso, cliente, fila, d, datos);
          if (r.ocupado) return json({ ...(await conArchivos(fila)), ocupado: true }, 409);
          return json(await conArchivos(r.encargo));
        } catch (e) {
          if (e instanceof ErrorEstudio) return fallo(e);
          throw e;
        }
      }
      if (d === "final" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        const r = await finalesDePaso(env, acceso, cliente, c, String(datos.pasoId ?? ""), datos.finales);
        if (!r) return noEncontrado("Pieza");
        if (r.ocupado) return json({ ocupado: true }, 409);
        return json(await conArchivos(r.encargo));
      }
      return error(`Método ${metodo} no permitido aquí`, 405);
    }

    // ---------- Los trabajos ----------
    if (b === "trabajos") {
      if (!c && metodo === "POST") {
        const datos = await cuerpo(req);
        if (!datos) return error("JSON inválido");
        const fila = await crearTrabajo(env, acceso, cliente, datos, { usuario, por });
        return json({ trabajo: trabajoPublico(fila) }, 201);
      }
      if (!ID.test(String(c ?? ""))) return noEncontrado("Trabajo");
      const fila = await acceso.leerUno("estudio_trabajos", { id: c, client_id: cliente.id });
      if (!fila) return noEncontrado("Trabajo");

      if (!d && metodo === "GET") return json({ trabajo: trabajoPublico(fila) });
      if (d === "avanzar" && metodo === "POST") {
        const r = await avanzarTrabajo(env, acceso, c, { por });
        if (!r) return noEncontrado("Trabajo");
        return json({ trabajo: trabajoPublico(r.trabajo), ocupado: r.ocupado, espera: r.espera ?? 0 });
      }
      if (d === "cancelar" && metodo === "POST") return json({ trabajo: trabajoPublico(await cancelarTrabajo(env, acceso, c, { por })) });
      if (d === "reintentar" && metodo === "POST") return json({ trabajo: trabajoPublico(await reintentarTrabajo(env, acceso, c, { por })) });
      return error(`Método ${metodo} no permitido aquí`, 405);
    }

    // ---------- Mejorar la idea (texto: no pide nada al motor) ----------
    if (b === "mejorar" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await mejorarIdea(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- El director de arte: la ficha de diseño de cada pieza de una tanda (texto: no pide nada al motor) ----------
    if (b === "fichas" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos || !Array.isArray(datos.piezas)) return error("Faltan las piezas");
      try {
        return json(await fichasDeDiseno(env, acceso, cliente, {
          piezas: datos.piezas, concepto: String(datos.concepto ?? ""), vistas: datos.vistas, especiales: datos.especiales,
          serie: Math.min(40, Math.max(0, Math.floor(Number(datos.serie)) || 0)),
        }));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- El lote de anuncios: las ideas (texto: no pide nada al motor) ----------
    if (b === "lote" && c === "ideas" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      return json(await produccionDeLote(env, acceso, cliente, datos));
    }

    // ---------- El lote del mes completo: las ideas (texto: no pide nada al motor) ----------
    if (b === "lote" && c === "mes" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      return json(await produccionDeLote(env, acceso, cliente, { ...datos, modo: "mes" }));
    }

    // ---------- «Dame ideas» (texto: no pide nada al motor) ----------
    if (b === "ideas" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      return json(await ideasDelEstudio(env, acceso, cliente, datos));
    }

    // ---------- «Proponer la estrategia con IA» de «Planificar mes» (texto: propone, no guarda) ----------
    if (b === "estrategia" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await estrategiaDelMes(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- «Dame ideas» de carrusel o de reel IA (texto: no pide nada al motor) ----------
    if ((b === "carrusel" || b === "reel") && c === "ideas" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await ideasDeFormato(env, acceso, cliente, b, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- El carrusel: la contrapropuesta del director de arte (texto: no pide nada al motor) ----------
    if (b === "carrusel" && c === "propuesta" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await propuestaDeCarrusel(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- El reel con IA: el guion por planos (texto: no pide nada al motor) ----------
    if (b === "reel" && c === "guion" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await guionDeReel(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- Los reels de un mes (el asistente del mes): el costo sin crear nada, y con confirmado, el encargo ----------
    if (b === "reel" && c === "mes" && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await reelsDelMes(env, acceso, cliente, datos, { usuario }));
      } catch (e) {
        if (e instanceof ErrorEstudio) return fallo(e);
        throw e;
      }
    }

    // ---------- «Otra versión distinta»: otras escenas (texto: no pide nada al motor) ----------
    if (b === "versiones" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await versionesDeIdea(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- El guion de un video corto (texto: no pide nada al motor) ----------
    if (b === "guion-corto" && !c && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await guionCorto(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- La receta «Video del producto»: el guion (texto) ----------
    if (b === "video-producto" && c === "guion" && !d && metodo === "POST") {
      const datos = await cuerpo(req);
      if (!datos) return error("JSON inválido");
      try {
        return json(await guionDeVideoProducto(env, acceso, cliente, datos));
      } catch (e) {
        if (e?.estado) return error(e.message, e.estado);
        throw e;
      }
    }

    // ---------- Los archivos ----------
    if (b === "archivos") {
      if (!c && metodo === "POST") {
        const form = await req.formData().catch(() => null);
        const archivo = await subirArchivo(env, acceso, cliente, form?.get("archivo"), {
          carpetaId: form?.get("carpetaId") || null, origenId: form?.get("origenId") || null, plantilla: form?.get("plantilla") || null,
        });
        if (archivo.repetido) {
          // «Ya estaba en la galería»: no se guardó otra copia; se devuelve la que había.
          const { repetido, ...esa } = archivo;
          avisar();
          return json({ archivo: esa, repetido }, 200);
        }
        avisar();
        return json({ archivo }, 201);
      }
      if (!ID.test(String(c ?? ""))) return noEncontrado("Archivo");

      if (d === "cambiar" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        const f = await cambiarArchivo(acceso, cliente.id, c, {
          favorito: "favorito" in datos ? Boolean(datos.favorito) : undefined,
          carpetaId: "carpetaId" in datos ? (datos.carpetaId ? String(datos.carpetaId) : null) : undefined,
          principal: "principal" in datos ? datos.principal === true : undefined,
        });
        if (!f) return noEncontrado("Archivo");
        avisar();
        return json({ archivo: f });
      }
      if (d === "uso" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        const f = await marcarUso(acceso, cliente.id, c, { calendarId: datos.calendarId, postId: datos.postId });
        return f ? json({ archivo: f }) : noEncontrado("Archivo");
      }
      if (d === "papelera" && metodo === "POST") {
        const { protegidas } = await marcaDe();
        const f = await enviarAPapelera(acceso, cliente.id, c, { protegidas });
        if (!f) return noEncontrado("Archivo");
        avisar();
        return json({ archivo: f });
      }
      if (d === "perdido" && metodo === "POST") {
        const hecho = await quitarPerdido(env, acceso, cliente.id, c);
        if (!hecho) return noEncontrado("Archivo");
        avisar();
        return json({ ok: true });
      }
      if (d === "control" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        return json(await controlarPieza(env, acceso, cliente, c, {
          texto: typeof datos.texto === "string" ? datos.texto : null,
          sistema: datos.sistema && typeof datos.sistema === "object" ? datos.sistema : null,
          // La ficha de la pieza ORIGINAL al controlar su versión corregida (la edición no la lleva en su pedido).
          ficha: typeof datos.ficha === "string" ? datos.ficha.slice(0, 2500) : null,
        }));
      }
      // «Desglosar toma por toma» un video: la IA lo describe sin opinar (queda en la ficha: la segunda vez no se paga).
      if (d === "deconstruir" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        try {
          return json(await deconstruirVideo(env, acceso, cliente, { archivoId: c, otraVez: datos.otraVez === true, fotogramas: datos.fotogramas }));
        } catch (e) {
          if (e?.estado) return fallo(e);
          throw e;
        }
      }
      // El sistema de diseño de la portada de un carrusel (la IA la mira; se apunta en la ficha).
      if (d === "sistema" && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        return json(await sistemaDePortada(env, acceso, cliente, c, { texto: typeof datos.texto === "string" ? datos.texto : "" }));
      }
      if (d === "recuperar" && metodo === "POST") {
        const f = await recuperar(acceso, cliente.id, c);
        if (!f) return noEncontrado("Archivo");
        avisar();
        return json({ archivo: f });
      }
      if (!d && metodo === "DELETE") {
        const url = new URL(req.url);
        const { protegidas } = await marcaDe();
        const hecho = await borrarParaSiempre(env, acceso, cliente.id, c, { forzar: url.searchParams.get("forzar") === "1", protegidas });
        if (!hecho) return noEncontrado("Archivo");
        avisar();
        return json({ ok: true });
      }
      if (!d && metodo === "GET") {
        const f = await acceso.leerUno("estudio_archivos", { id: c, client_id: cliente.id });
        return f ? json({ archivo: archivoPublico(f) }) : noEncontrado("Archivo");
      }
      return error(`Método ${metodo} no permitido aquí`, 405);
    }

    // ---------- La papelera ----------
    // Varias de una vez: la selección de la galería era una petición por pieza.
    if (b === "papelera" && !c && metodo === "POST") {
      const datos = (await cuerpo(req)) ?? {};
      const ids = Array.isArray(datos.ids) ? datos.ids.map(String) : [];
      if (!ids.length) return error("Dime qué piezas.", 400);
      const { protegidas } = await marcaDe();
      const r = await variasAPapelera(acceso, cliente.id, ids, { protegidas });
      avisar();
      return json(r);
    }
    if (b === "papelera" && c === "vaciar" && metodo === "POST") {
      const { protegidas } = await marcaDe();
      const r = await vaciarPapelera(env, acceso, cliente.id, { protegidas });
      avisar();
      return json(r);
    }

    // ---------- Las carpetas ----------
    if (b === "carpetas") {
      if (!c && metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        const carpeta = await crearCarpeta(acceso, cliente.id, datos.nombre, { tipo: datos.tipo, reusar: datos.reusar === true });
        avisar();
        return json({ carpeta }, 201);
      }
      if (!ID.test(String(c ?? ""))) return noEncontrado("Carpeta");
      if (metodo === "PUT") {
        const datos = (await cuerpo(req)) ?? {};
        // { nombre } renombra; { orden } guarda las piezas de un carrusel o un reel, en orden.
        let carpeta = datos.nombre !== undefined ? await renombrarCarpeta(acceso, cliente.id, c, datos.nombre) : true;
        if (carpeta && datos.orden !== undefined) carpeta = await ordenarCarpeta(acceso, cliente.id, c, datos.orden);
        // { proyectoId } mete un carrusel o un reel en un proyecto (null lo saca).
        if (carpeta && datos.proyectoId !== undefined) carpeta = await ponerEnProyecto(acceso, cliente.id, c, datos.proyectoId || null);
        if (!carpeta || carpeta === true) return noEncontrado("Carpeta");
        avisar();
        return json({ carpeta });
      }
      if (metodo === "DELETE") {
        // Con `con_archivos`, sus piezas van antes a la papelera (se recuperan 30 días); sin ella, lo de siempre.
        const conArchivos = new URL(req.url).searchParams.get("con_archivos") === "1";
        const { protegidas } = conArchivos ? await marcaDe() : { protegidas: null };
        const r = await borrarCarpeta(acceso, cliente.id, c, { conArchivos, protegidas });
        if (!r) return noEncontrado("Carpeta");
        avisar();
        return json({ ok: true, ...r });
      }
    }

    return noEncontrado("Ruta");
  } catch (e) {
    if (e instanceof ErrorEstudio) return fallo(e);
    // Los de la IA (kit, revisión) traen su estado: sin cuota, sin respuesta a tiempo…
    if (e?.estado) return error(e.message, e.estado);
    throw e;
  }
}
