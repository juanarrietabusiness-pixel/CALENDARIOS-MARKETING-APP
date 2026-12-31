// ============================================================
// Las herramientas que Claude usa desde cualquier chat (MCP)
//
// No es «reenviar mensajes al asistente»: eso sería pagar dos veces (el
// Claude del chat y la API de la aplicación). Aquí el Claude del chat ES
// el asistente: se le dan las herramientas y las usa él.
//
//   · Las de CONSULTA son las mismas del asistente de la aplicación
//     (`herramientasServidor.js`): calendario, tareas, banco de ideas,
//     resultados y repositorio. Una sola implementación.
//   · Las que ESCRIBEN pasan por la misma capa de acceso que la API, con
//     el espacio del token, y avisan al espacio en vivo firmadas como
//     «Claude»: quien tenga la aplicación abierta lo ve al momento.
//
// Publicar ya y borrar se declaran destructivas (`destructiveHint`), para
// que Claude pida confirmación antes.
// ============================================================

import { HERRAMIENTAS_CON_CUENTA, conParametroCuenta } from "../../src/lib/cuentasAnuncios.js";
import { conCuenta, cuentasDelCliente, buscarCuenta, claveDe, pideEscoger, ErrorCuenta } from "./cuentasAnuncios.js";
import { conComo, limpiarProduccion } from "../../src/lib/comoSeHace.js";
import { textoFormularioDeCliente } from "./formulario.js";
import { crearEjecutor } from "./herramientasServidor.js";
import { difundir } from "./vivo.js";
import { despertar } from "./despertar.js";
import { uuid, ahora } from "./ids.js";
import { NULO } from "./acceso.js";
import { programarLote, cancelarPendientes, resincronizarCalendario, filaPublica, filaConResumen, ErrorPublicar, esDePostPeer } from "./publicador.js";
import { redesPorDefecto, REDES as NOMBRES_REDES, limpiarYouTube } from "../../src/lib/publicacion.js";
import { prepararYGuardar } from "./redesServidor.js";
import { prepararYProgramar, crearLoteProgramar, avanzarMientras, lotePublico } from "./programarServidor.js";
import { diasConRespuestas } from "../../src/lib/aprobacion.js";
import { normalizarHora } from "../../src/lib/horas.js";
import { limpiarPauta, vaAPauta, describirPauta, limpiarAnuncio } from "../../src/lib/pauta.js";
import { formaDe } from "../../src/lib/formasGancho.js";
import { nuevaIdea, enlaceLimpio } from "../../src/lib/bancoIdeas.js";
import { aprobadasSinProgramar, fechaHora } from "../../src/lib/cola.js";
import { fechaEnZona, sumarDias } from "../../src/lib/agenda.js";
import { zonaDe } from "./configIA.js";
import { obtenerOCrearMes, moverDeMes, ErrorMes } from "./meses.js";
import { DEFINICIONES_ESTUDIO, crearHerramientasEstudio, ErrorHerramientaEstudio } from "./estudio/herramientas.js";
import { DEFINICIONES_DISENO_MCP, crearHerramientasDiseno, ErrorDiseno } from "./estudio/herramientasDiseno.js";
import { recetaVisible } from "./mcpEmpresa.js";
import { DEFINICIONES_RECETAS, crearHerramientasRecetas, ErrorReceta } from "./estudio/herramientasRecetas.js";
import { ESCRIBEN_VIDEO } from "./estudio/herramientasVideo.js";
import { DEFINICIONES_VISTA, crearHerramientasVista, ErrorVista } from "./estudio/vistaEstudio.js";
import { DEFINICIONES_LO_MEJOR, crearHerramientasLoMejor, ErrorHerramientaLoMejor } from "./herramientasLoMejor.js";
import { DEFINICIONES_REEL_MCP, crearHerramientasReel } from "./estudio/herramientasReel.js";
import { DEFINICION_EXPORTAR, crearHerramientaExportar, ErrorExportar } from "./exportarPiezas.js";
import { DEFINICIONES_SUBIDA, crearHerramientasSubida, ErrorSubida } from "./estudio/subidaClaude.js";
import { DEFINICION_ORDENAR, crearHerramientaOrdenar } from "./estudio/ordenGaleria.js";
import { ErrorEstudio } from "./estudio/trabajos.js";
import { DEFINICION_KIT, crearHerramientaKit } from "./kitDescargable.js";
import { DEFINICION_KIT_EDICION, crearHerramientaKitEdicion } from "./kitEdicion.js";
import { DEFINICIONES_EDICION_MCP, crearHerramientasEdicion, ErrorEdicion } from "./estudio/herramientasEdicion.js";
import { DEFINICIONES_CEREBRO, crearHerramientasCerebro, ErrorCerebro } from "./cerebro/herramientasCerebro.js";
import { DEFINICIONES_CAMPANAS, crearHerramientasCampanas, ErrorCampanas } from "./herramientasCampanas.js";
import { DEFINICIONES_ANUNCIOS, crearHerramientasAnuncios, ErrorAnunciosMCP } from "./herramientasAnuncios.js";
import { DEFINICIONES_TEXTOS, crearHerramientasTextos, ErrorTextos, avisosAlGuardar } from "./herramientasTextos.js";
import { DEFINICIONES_EQUIPO, crearHerramientasEquipo, ErrorEquipo } from "./herramientasEquipo.js";
import { DEFINICIONES_MARCA, crearHerramientasMarca, ErrorManual } from "./marca/manual.js";
import { DEFINICIONES_AUDITORIAS, crearHerramientasAuditorias, ErrorAuditoria } from "./herramientasAuditorias.js";
import { DEFINICIONES_FICHA, crearHerramientasFicha, ErrorFicha } from "./herramientasFicha.js";
import { conVersionDeMarca } from "./versionesMarca.js";
import { revisarReintento, reintentarFila, marcarPublicada, imagenesPorConvertir, ErrorReintento } from "./reintentar.js";
import { pideCandado } from "./marca/candado.js";
import { DEFINICIONES_CATALOGO, crearHerramientasCatalogo, ErrorCatalogo } from "./herramientasCatalogo.js";

const FORMATOS = ["post", "reel", "carrusel", "historia", "live"];
const REDES = ["instagram", "facebook", "tiktok", "youtube"];
// `redes` de una publicación: sin ella salen TODAS las conectadas del cliente que puedan llevarla. Dos semanas de reels de
// D'CASA salieron sin TikTok porque los chats pasaban ["instagram","facebook"] por costumbre (docs/trampas).
const redesParam = {
  type: "array", items: { type: "string", enum: REDES },
  description: "NO lo pases salvo que la PERSONA haya pedido quitar una red: sin él salen todas las redes conectadas del cliente (Instagram, Facebook, TikTok…; TikTok también con fotos). Si lo pasas, es la lista entera: la red que falte no sale.",
};

const leerJSON = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t) ?? d; } catch { return d; }
};
const normalizar = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Tocar uno de estos campos hace que el calendario revise el texto. */
const TOCA_TEXTO = ["title", "idea", "descripcion", "guion", "textoPieza", "hashtagsFinales", "pauta", "anuncio"];
export const MAX_TEXTOS = 12;
const idPublicacion = () => `p${uuid().replace(/-/g, "").slice(0, 12)}`;

const clienteParam = { cliente: { type: "string", description: "Nombre del cliente (o su id). Basta con parte del nombre." } };
const pubParam = { publicacion_id: { type: "string", description: "El ID de la publicación (sale en ver_calendario)." } };
const soloLectura = { readOnlyHint: true, openWorldHint: false };
const escribe = (destructiva = false) => ({ readOnlyHint: false, destructiveHint: destructiva, openWorldHint: false });

/** La lista de herramientas, con la forma de MCP (`inputSchema`, `annotations`). */
/** Las del Estudio que no son de un cliente: el resto lo exigen (y lo declaran en su esquema). */
/**
 * Lo que una descripción compartida con el asistente dice de herramientas que SÓLO tiene él (generar_imagen): por MCP
 * mandaba a Claude a buscar una herramienta que no existe. Se quita la frase; el resto es el mismo texto.
 */
const soloDelAsistente = (d) => String(d).replace("Para una imagen suelta que deba verse aquí mismo en el chat, usa generar_imagen; esta es para video, para varias variantes, para elegir modelo o para partir de imágenes de la galería. ", "");

const SIN_CLIENTE = new Set(["estado_trabajo", "formato_video", "ver_estructuras", "guardar_estructura", "eliminar_estructura", "efectos_sonido"]);

export const HERRAMIENTAS_MCP = Object.freeze([
  { name: "listar_clientes", description: "Los clientes de la agencia, con su rubro, su Instagram, sus calendarios (mes y nombre) y sus días fijos de la semana (los de Mi día). Empieza por aquí si no sabes el nombre exacto.", inputSchema: { type: "object", properties: {} }, annotations: soloLectura },
  { name: "ver_calendario", description: "Las publicaciones de un calendario de un cliente: fecha, ID, formato, hora, estado de aprobación, idea, descripción y guion, qué le falta a cada una (el texto, la imagen o el video, programarla), y si están EN PAUTA de verdad en su Ads Manager (etapa y costo por resultado, de la última revisión de campañas).", inputSchema: { type: "object", properties: { ...clienteParam, mes: { type: "string", description: "AAAA-MM. Si se omite, el más reciente." }, desde: { type: "string", description: "AAAA-MM-DD: sólo unos días (una semana), aunque partan dos meses." }, hasta: { type: "string", description: "AAAA-MM-DD." } }, required: ["cliente"] }, annotations: soloLectura },
  { name: "ver_cola", description: "La cola de publicación: qué sale en los próximos días, qué falló (con el motivo) y qué salió. De todos los clientes o de uno.", inputSchema: { type: "object", properties: { ...clienteParam, dias: { type: "integer", description: "Días hacia delante. Por defecto 7." } } }, annotations: soloLectura },
  { name: "ver_tareas", description: "Las tareas de un cliente, o todas si no se indica cliente.", inputSchema: { type: "object", properties: { ...clienteParam, estado: { type: "string", enum: ["pendientes", "terminadas", "todas"] } } }, annotations: soloLectura },
  { name: "ver_banco_ideas", description: "El banco de ideas de la agencia: ideas y referencias (enlaces a videos). Con cliente, las suyas y las generales (sin empresa); sin cliente, todas.", inputSchema: { type: "object", properties: { ...clienteParam } }, annotations: soloLectura },
  { name: "buscar_cerebro", description: "Busca en el cerebro de un cliente —su ficha técnica, marca, precios, personas, límites y los documentos que se le subieron— y devuelve los pasajes que responden. Úsala antes de escribir para un cliente o de decir que no sabes algo de él. Incluye notas internas: es para el equipo, no las uses en textos que se publican.", inputSchema: { type: "object", properties: { ...clienteParam, consulta: { type: "string", description: "Qué buscar, en palabras del tema." } }, required: ["cliente", "consulta"] }, annotations: soloLectura },
  { name: "leer_nota_cerebro", description: "Lee ENTERA una nota del cerebro de un cliente, por su ruta (la que da buscar_cerebro entre corchetes) o por su título. Para cuando buscar_cerebro dio sólo pasajes de una nota larga.", inputSchema: { type: "object", properties: { ...clienteParam, nota: { type: "string", description: "La ruta de la nota o su título." } }, required: ["cliente", "nota"] }, annotations: soloLectura },
  { name: "ver_resultados", description: "Cómo le va en redes a un cliente: seguidores, alcance, interacción, mejores publicaciones, formatos, horarios y competencia.", inputSchema: { type: "object", properties: { ...clienteParam, dias: { type: "integer", description: "7 a 90. Por defecto 30." } }, required: ["cliente"] }, annotations: soloLectura },
  conParametroCuenta({ name: "plan_de_campanas", description: "El plan de campañas de un cliente para un mes, para montarlo en el Ads Manager: las campañas del ciclo de ventas (y la de temporada si el mes trae oferta o fecha comercial), su presupuesto, los conjuntos con públicos y exclusiones, qué pieza va en cada anuncio (con su HUECO, «[hueco presentacion:a2]», y el ID de su publicación: así se nombran en ajustar_plan_campanas y escribir_textos_anuncios) y los avisos. Sólo lectura. Para crear una en Meta sin pasar por la pantalla, plan_a_borrador_anuncios la deja como borrador.", inputSchema: { type: "object", properties: { ...clienteParam, mes: { type: "string", description: "AAAA-MM. Si se omite, el de este mes." }, canal: { type: "string", enum: ["whatsapp", "web"], description: "Sólo si el cliente vende por WhatsApp Y por la web: de qué canal es el ciclo (cada uno tiene el suyo). Sin él, el del canal principal." } }, required: ["cliente"] }, annotations: soloLectura }),
  { name: "kit_whatsapp", description: "El kit de WhatsApp Business de un cliente tal como lo guardó la agencia: bienvenida, ausencia, respuestas rápidas con su atajo (con las objeciones del estudio de mercado), etiquetas por etapa del ciclo de ventas y un guion de ventas por producto. Úsala antes de escribir mensajes de WhatsApp para un cliente.", inputSchema: { type: "object", properties: { ...clienteParam }, required: ["cliente"] }, annotations: soloLectura },
  { name: "ver_formulario", description: "El FORMULARIO DE ONBOARDING de un cliente tal como lo llenó él por su enlace del calendario: el estado (sin empezar, lo está llenando, por revisar, revisado), cuántos de los 7 elementos de venta tiene completos, lo importante que falta y cada respuesta por sección (datos del negocio, público, problema, solución, diferenciales, testimonios, objeciones, garantía, proceso de venta, identidad visual, voz, precios, competencia, objetivos). Úsala en vez del Word del formulario para armar o completar el ADN del cliente. Sólo lee: no crea el enlace ni cambia nada.", inputSchema: { type: "object", properties: { ...clienteParam }, required: ["cliente"] }, annotations: soloLectura },
  conParametroCuenta({ name: "revisar_campanas", description: "La revisión 3Q de los anuncios que corren en el Ads Manager de un cliente: su número mágico, lo real en 30, 14 y 7 días y cada campaña activa con su etapa, qué hacer con cada conjunto y anuncio (qué pasó, por qué, qué cambiar) y qué publicación del calendario es cada anuncio (o si es un anuncio nuevo). Sólo lee de Meta: no cambia nada ni gasta.", inputSchema: { type: "object", properties: { ...clienteParam }, required: ["cliente"] }, annotations: { readOnlyHint: true, openWorldHint: true } }),
  {
    name: "crear_publicacion",
    description: "Añade una publicación al calendario del cliente para ese día (si ese mes aún no tenía calendario, se crea). Queda pendiente de aprobación. Si lleva texto, el calendario lo revisa con sus reglas y devuelve sus avisos. Para que los textos salgan con el método de la agencia, mejor escribir_textos (o ficha_de_textos) después de crearla.",
    inputSchema: {
      type: "object",
      properties: {
        ...clienteParam,
        fecha: { type: "string", description: "AAAA-MM-DD" },
        formato: { type: "string", enum: FORMATOS },
        titulo: { type: "string" }, idea: { type: "string" }, descripcion: { type: "string", description: "El caption." },
        guion: { type: "string" }, hashtags: { type: "string" }, hora: { type: "string", description: "Ej.: 18:30 o 6:30 pm" },
        redes: redesParam,
      },
      required: ["cliente", "fecha", "formato"],
    },
    annotations: escribe(),
  },
  {
    name: "editar_publicacion",
    description: "Cambia campos de una publicación: sólo los que se pasen. Para cambiarla de día, mover_publicacion. Si cambia algún texto, el calendario lo revisa con sus reglas (precio del catálogo, gancho, voseo, llamado, hashtags, lo que va a pauta…) y devuelve sus avisos: corrígelos. Para que el texto salga con el método de la agencia, escribir_textos (el motor escribe) o ficha_de_textos (escribes tú con el método).",
    inputSchema: {
      type: "object",
      properties: {
        ...pubParam,
        titulo: { type: "string" }, idea: { type: "string" }, descripcion: { type: "string" }, guion: { type: "string" },
        texto_pieza: { type: "string", description: "Lo que va escrito encima del diseño (no el caption): titular, apoyo y precio, una línea cada uno." },
        escena: { type: "string", description: "Qué se ve en la pieza (lo lee el director al diseñarla)." },
        referencia: { type: "string", description: "El enlace de la referencia (un video o post de Instagram, TikTok, YouTube… que inspira la pieza; lo ve el cliente). Empieza por https://. \"\" lo quita." },
        youtube: {
          type: "object",
          description: "La CONFIGURACIÓN DE YOUTUBE de la publicación (lo que se ve en su sección del panel). Se fusiona con lo que tenga; \"\" vacía un campo y null la quita entera. titulo (≤ 100; sin él, la primera línea del texto), descripcion (texto PROPIO de YouTube, ≤ 5.000 bytes; vacía = el mismo texto de la publicación), etiquetas (sin #; sin ellas, los hashtags), categoria (id: «10» Música, «22» Gente y blogs, «24» Entretenimiento, «27» Educación…), privacidad (public, unlisted, private), miniatura (/api/media/clientes/… de una imagen de la galería, 1280×720, ≤ 2 MB; sin ella, la portada), playlistId, primerComentario, ia (true sólo si es contenido sintético REALISTA). Un hueco «[COMPLETAR …]» impide programarla.",
          properties: {
            titulo: { type: "string" }, descripcion: { type: "string" }, etiquetas: { type: "array", items: { type: "string" } },
            categoria: { type: "string" }, privacidad: { type: "string", enum: ["public", "unlisted", "private"] }, miniatura: { type: "string" },
            playlistId: { type: "string" }, primerComentario: { type: "string" }, ia: { type: "boolean" },
          },
        },
        forma_gancho: { type: "string", description: "El id de la forma del gancho que dio ficha_de_textos (así el calendario aprende qué forma le rinde al cliente). \"\" la quita." },
        angulo: { type: "string", description: "El id del ángulo de venta que dio ficha_de_textos. \"\" lo quita." },
        anuncio: {
          type: "object", description: "Los textos de anuncio aparte, para lo que va a pauta: de 3 a 5 textos, títulos (40 caracteres), descripción (30) y botón (p. ej. WHATSAPP_MESSAGE).",
          properties: { textos: { type: "array", items: { type: "string" } }, titulos: { type: "array", items: { type: "string" } }, descripcion: { type: "string" }, boton: { type: "string" } },
        },
        produccion: { type: "string", enum: ["ugc", "codigo", "ia"], description: "Cómo se hace un reel: ugc (lo graba una persona), codigo (animado, lo armas tú) o ia (escenas con IA)." },
        estilo: { type: "string", description: "El id del estilo de la marca (o de fábrica) con que se hace la pieza. \"\" lo quita." },
        hashtags: { type: "string" }, hora: { type: "string" }, formato: { type: "string", enum: FORMATOS },
        redes: redesParam, nota_interna: { type: "string" },
        pauta: {
          description: "Si se va a pautar en Meta: { etapa, como } para marcarla (su caption se escribe como ANUNCIO: en el Ads Manager ya no se cambia) o false para quitarla. etapa: presentacion, evaluacion, conversion o ascension; como: publicacion, anuncio o vacío (las dos).",
          anyOf: [
            { type: "object", properties: { etapa: { type: "string", enum: ["presentacion", "evaluacion", "conversion", "ascension"] }, como: { type: "string", enum: ["publicacion", "anuncio", ""] } }, required: ["etapa"] },
            { type: "boolean" },
          ],
        },
      },
      required: ["publicacion_id"],
    },
    annotations: escribe(),
  },
  {
    name: "guardar_textos",
    description: `Guarda de UNA vez los textos de varias publicaciones (hasta ${MAX_TEXTOS}): lo mismo que editar_publicacion para cada una, en una sola llamada. Úsala siempre que escribas más de una (una tanda de ficha_de_textos). Vuelven los avisos del calendario por publicación: corrige y guarda sólo ésas.`,
    inputSchema: {
      type: "object",
      properties: {
        textos: {
          type: "array", maxItems: MAX_TEXTOS,
          items: {
            type: "object",
            properties: {
              publicacion_id: { type: "string" }, titulo: { type: "string" }, idea: { type: "string" }, escena: { type: "string", description: "Qué se ve." },
              texto_pieza: { type: "string", description: "Lo escrito encima del diseño: titular, apoyo y precio, una línea cada uno." },
              descripcion: { type: "string", description: "El texto que acompaña la publicación." }, guion: { type: "string" }, hashtags: { type: "string" }, hora: { type: "string" },
              forma_gancho: { type: "string", description: "El id que dio ficha_de_textos." }, angulo: { type: "string", description: "El id que dio ficha_de_textos." },
              anuncio: { type: "object", description: "Sólo si va a pauta: { textos, titulos, descripcion, boton }." },
            },
            required: ["publicacion_id"],
          },
        },
      },
      required: ["textos"],
    },
    annotations: escribe(),
  },
  { name: "mover_publicacion", description: "Cambia una publicación de día, también a otro mes. Si estaba programada, la cola se mueve con ella; lo publicado no se mueve.", inputSchema: { type: "object", properties: { ...pubParam, fecha: { type: "string", description: "AAAA-MM-DD" } }, required: ["publicacion_id", "fecha"] }, annotations: escribe() },
  { name: "eliminar_publicacion", description: "Borra una publicación del calendario. No se puede deshacer.", inputSchema: { type: "object", properties: { ...pubParam }, required: ["publicacion_id"] }, annotations: escribe(true) },
  { name: "programar_publicacion", description: "Pone una publicación en la cola para que salga sola a su día y hora en sus redes (y su historia, si la tiene). Antes prepara sus imágenes en el servidor como la aplicación (JPEG, las copias 4:5 / 9:16 y la de TikTok): las piezas del Estudio también salen.", inputSchema: { type: "object", properties: { ...pubParam, redes: redesParam, ahora: { type: "boolean", description: "true = PUBLICAR YA, sin esperar a su hora (sólo quien administra). Primero sin confirmado: dice qué saldría." }, confirmado: { type: "boolean", description: "Sólo con «ahora» y el sí de la persona." } }, required: ["publicacion_id"] }, annotations: escribe() },
  { name: "programar_lo_aprobado", description: "Programa de una vez todo lo que el cliente aprobó en un mes y aún no está en la cola (con lo que respondió de verdad por su enlace; si el cliente no aprueba antes de publicar, lo que ya tiene su pieza). Prepara las imágenes en el servidor como la aplicación; lo que no quepa en esta respuesta sigue solo. Devuelve lo que no se pudo y por qué.", inputSchema: { type: "object", properties: { ...clienteParam, mes: { type: "string", description: "AAAA-MM. Si se omite, el más reciente." } }, required: ["cliente"] }, annotations: escribe() },
  { name: "cancelar_programacion", description: "Saca de la cola lo que aún no salió de una publicación.", inputSchema: { type: "object", properties: { ...pubParam }, required: ["publicacion_id"] }, annotations: escribe(true) },
  { name: "reintentar_publicacion", description: "Vuelve a intentar una publicación que FALLÓ (las de «NO SE PUBLICARON» en ver_cola). Antes comprueba en cada red si de verdad no salió, para no publicarla doble, y mira si hay algo que corregir (un reel sin video, un texto que no cabe): entonces lo dice y no la manda. Sin confirmado no manda nada: dice qué encontró. Con el sí de la persona, sale AHORA y no se puede deshacer.", inputSchema: { type: "object", properties: { ...pubParam, red: { type: "string", enum: REDES, description: "Sólo esta red. Si se omite, todas las que fallaron." }, confirmado: { type: "boolean", description: "Sólo tras el sí de la persona a lo que devolvió la primera llamada." } }, required: ["publicacion_id"] }, annotations: escribe(true) },
  { name: "crear_tarea", description: "Crea una tarea para un cliente (o una tarea rápida sin cliente).", inputSchema: { type: "object", properties: { ...clienteParam, titulo: { type: "string" }, fecha_limite: { type: "string", description: "AAAA-MM-DD" }, para_hoy: { type: "boolean" } }, required: ["titulo"] }, annotations: escribe() },
  { name: "completar_tarea", description: "Marca una tarea como hecha. El id sale de ver_tareas.", inputSchema: { type: "object", properties: { tarea_id: { type: "string" } }, required: ["tarea_id"] }, annotations: escribe() },
  { name: "anadir_idea", description: "Guarda una idea o una referencia (el enlace de un video de Instagram, TikTok, YouTube…) en el banco de ideas. Sin cliente queda GENERAL: sale en el banco de todos hasta que se le asigne uno.", inputSchema: { type: "object", properties: { ...clienteParam, idea: { type: "string", description: "La idea, o qué tiene de bueno la referencia." }, enlace: { type: "string", description: "El enlace de la referencia, si lo hay." }, formato: { type: "string", enum: FORMATOS }, descripcion: { type: "string" } } }, annotations: escribe() },
  // El Estudio (y la voz del video animado): las mismas herramientas que el asistente (worker/lib/estudio/herramientas.js). Aquí el cliente siempre se indica.
  ...DEFINICIONES_ESTUDIO.map(({ name, description, input_schema: inputSchema }) => ({
    name,
    description: soloDelAsistente(description),
    inputSchema: { ...inputSchema, required: [...new Set([...(inputSchema.required ?? []), ...(SIN_CLIENTE.has(name) ? [] : ["cliente"])])] },
    annotations: ["eliminar_estructura", "borrar_carpeta", "vaciar_papelera"].includes(name)
      ? escribe(true)
      : ["crear_en_estudio", "previsualizar_voz", "generar_locucion", "generar_musica", "mejorar_video", "mover_a_papelera", "recuperar_de_papelera", ...ESCRIBEN_VIDEO].includes(name)
        ? escribe()
        : soloLectura,
  })),
  // El DIRECTOR CREATIVO por MCP (worker/lib/estudio/herramientasDiseno.js): diseñar en lote, ver, corregir y poner en un post.
  ...DEFINICIONES_DISENO_MCP,
  // El VIDEO terminado en el servidor (worker/lib/estudio/herramientasReel.js): el reel, el montaje, «¿Está listo?» y el UGC.
  ...DEFINICIONES_REEL_MCP,
  ...DEFINICIONES_RECETAS,
  // «Lo mejor del momento» (worker/lib/herramientasLoMejor.js): ver lo que mejor funciona y recrearlo para un cliente.
  ...DEFINICIONES_LO_MEJOR,
  // Descargar piezas de la galería en un ZIP (worker/lib/exportarPiezas.js): un enlace sin sesión de 15 minutos.
  DEFINICION_EXPORTAR,
  // Subir a la galería lo que Claude hizo FUERA del calendario (worker/lib/estudio/subidaClaude.js): por url o por un enlace PUT firmado.
  ...DEFINICIONES_SUBIDA,
  // Ordenar la galería (worker/lib/estudio/ordenGaleria.js): versiones, portadas y proyectos, sin borrar nada.
  DEFINICION_ORDENAR,
  // Todo lo de la marca en un ZIP (worker/lib/kitDescargable.js), con el mismo enlace de 15 minutos que exportar_piezas.
  DEFINICION_KIT,
  // El kit de EDICIÓN de videos grabados (worker/lib/kitEdicion.js): el ZIP del despliegue y el comando que lo instala.
  DEFINICION_KIT_EDICION,
  // El EDITOR DE VIDEO GRABADO (worker/lib/estudio/herramientasEdicion.js): sus estilos de edición, la guía y el acta.
  ...DEFINICIONES_EDICION_MCP,
  // El cerebro y el estudio de mercado (worker/lib/cerebro/herramientasCerebro.js): guardar con confirmación, proponer notas y ángulos, ver el estudio.
  ...DEFINICIONES_CEREBRO,
  // Campañas y números (worker/lib/herramientasCampanas.js): los números del negocio, el plan de campañas y sus textos.
  ...DEFINICIONES_CAMPANAS,
  // Los ANUNCIOS del Ads Manager (worker/lib/herramientasAnuncios.js): el árbol, pausar y encender, el presupuesto y crear
  // desde un borrador. Lo que gasta, con `confirmado` y quien puede lanzar.
  ...DEFINICIONES_ANUNCIOS,
  // Los TEXTOS y el MES por el motor de la agencia (worker/lib/herramientasTextos.js): escribir, la ficha del método, el plan, la estrategia y la revisión.
  ...DEFINICIONES_TEXTOS,
  // Lo del EQUIPO (worker/lib/herramientasEquipo.js): el enlace y el mensaje para el cliente, la campana, la Bandeja y los informes.
  ...DEFINICIONES_EQUIPO,
  // La MARCA (worker/lib/marca/manual.js): el manual de la pieza (con el código que piden las que escriben), el catálogo
  // de estilos y las temporadas. Los cambios del catálogo, con candado (worker/lib/marca/candado.js).
  ...DEFINICIONES_MARCA,
  // La AUDITORÍA DE PERFIL (worker/lib/herramientasAuditorias.js): leer las hechas y pedir una nueva. Sólo analiza y propone.
  ...DEFINICIONES_AUDITORIAS,
  // CORREGIR lo que se sabe de un cliente (worker/lib/herramientasFicha.js), con lo de antes recuperable.
  ...DEFINICIONES_FICHA,
  // El CATÁLOGO de la plataforma (worker/lib/herramientasCatalogo.js): estilos y plantillas de plan para las empresas.
  // Sólo las ve quien lleva la plataforma (worker/rutas/mcp.js las quita de la lista de los demás).
  ...DEFINICIONES_CATALOGO,
  // Las que sólo llama la VISTA PREVIA del chat (MCP Apps: `visibility: ["app"]`, ver rutas/mcp.js).
  ...DEFINICIONES_VISTA,
]);

/** Un error de lo pedido: vuelve a Claude como resultado con `isError`, no como fallo del servidor. */
class ErrorHerramienta extends Error {}
/** Otro guardó el mes entre que se leyó y se escribió (`guardarDias`): la herramienta se repite sobre lo nuevo. */
class ConflictoMes extends Error {
  constructor() { super("El mes se estaba guardando a la vez y no se pudo escribir: vuelve a intentarlo en un momento."); }
}

// Los días fijos de cada empresa en Mi día (`clients.dias_trabajo`, 1 = lunes … 6 = sábado). La agenda personal de Juan
// los lee de aquí para decirle qué empresa toca hoy en su bloque de Trabajo.
const NOMBRES_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export function diasFijos(valor) {
  let v = valor;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6))].sort((a, b) => a - b) : [];
}

export function crearHerramientasMCP({ env, acceso, usuario, origen = "" }) {
  const consultas = crearEjecutor({ env, acceso });
  const por = { userId: usuario.id, nombre: `Claude (${usuario.nombre})`, color: "#D97757", tab: null };
  let clientes = null;

  async function resolverCliente(nombre) {
    clientes ??= await acceso.leer("clients", {}, "created_at asc");
    // Con UNA sola marca no hace falta decir cuál (el Claude de un negocio); con varias, sí.
    if (!nombre && clientes.length === 1) return clientes[0];
    if (!nombre) throw new ErrorHerramienta(clientes.length ? `Indica de qué cliente: ${clientes.slice(0, 20).map((x) => x.name).join(", ")}.` : "Todavía no hay ninguna marca en el calendario: se crea en la pantalla.");
    const n = normalizar(nombre);
    const parecidos = clientes.filter((x) => normalizar(x.name).includes(n));
    const c = clientes.find((x) => x.id === nombre) ?? clientes.find((x) => normalizar(x.name) === n) ?? parecidos[0];
    // Un trozo de nombre que vale para dos clientes NO se adivina: se escribía en el primero que saliera (M10).
    if (c && c === parecidos[0] && parecidos.length > 1 && c.id !== nombre && normalizar(c.name) !== n) {
      throw new ErrorHerramienta(`«${nombre}» puede ser ${parecidos.map((x) => `«${x.name}»`).join(" o ")}: dime cuál, con su nombre completo.`);
    }
    if (!c) throw new ErrorHerramienta(`No encontré el cliente «${nombre}». Usa listar_clientes.`);
    return c;
  }

  async function calendarioDe(c, mes) {
    const cals = await acceso.leer("calendars", { client_id: c.id }, "year desc, month desc");
    if (!cals.length) throw new ErrorHerramienta(`${c.name} no tiene calendarios.`);
    if (!mes) return cals[0];
    const [a, m] = String(mes).split("-").map(Number);
    const cal = cals.find((x) => x.year === a && x.month === m - 1);
    if (!cal) throw new ErrorHerramienta(`${c.name} no tiene calendario de ${mes}. Tiene: ${cals.map((x) => `${x.year}-${String(x.month + 1).padStart(2, "0")}`).join(", ")}.`);
    return cal;
  }

  /** Busca una publicación por su id en todos los calendarios del espacio. */
  async function buscar(postId) {
    // Sólo el mes que la tiene (antes se traían todos los del espacio en cada llamada, M12).
    const enEl = (cal) => {
      const days = leerJSON(cal?.days, []);
      for (const d of days) {
        const i = (d.posts ?? []).findIndex((p) => p?.id === postId);
        if (i >= 0) return { cal, days, dia: d, indice: i, post: d.posts[i] };
      }
      return null;
    };
    if (postId) {
      const hallada = enEl(await acceso.leerQueContenga("calendars", "days", JSON.stringify(String(postId)), "year desc, month desc"));
      if (hallada) return hallada;
      // El mismo texto puede salir en otro mes sin ser su id (una referencia): entonces, uno a uno.
      for (const cal of await acceso.leer("calendars", {}, "year desc, month desc")) { const h = enEl(cal); if (h) return h; }
    }
    throw new ErrorHerramienta(`No encontré la publicación «${postId}». Usa ver_calendario para ver los IDs.`);
  }

  /** El aviso de una lista de redes que deja fuera una conectada del cliente que podía llevarla ("" si no deja ninguna). */
  const NOMBRE_RED = Object.fromEntries(Object.entries(NOMBRES_REDES).map(([k, v]) => [k, v.nombre]));

  async function avisoRedesFuera(clientId, post) {
    if (!Array.isArray(post?.redes) || !post.redes.length) return "";
    const cuentas = await acceso.leer("cuentas_sociales", { client_id: clientId }).catch(() => []);
    const conectadas = [...new Set(cuentas.filter((c) => c.red !== "tiktok" || esDePostPeer(c)).map((c) => c.red))];
    const fuera = redesPorDefecto(conectadas, post).filter((r) => conectadas.includes(r) && !post.redes.includes(r));
    return fuera.length
      ? `OJO: NO sale en ${fuera.map((r) => NOMBRE_RED[r] ?? r).join(" ni en ")}, que el cliente tiene conectado. Si la persona no pidió quitarlo, vuelve a llamar con redes: [${[...post.redes, ...fuera].map((r) => `"${r}"`).join(", ")}].`
      : "";
  }

  /**
   * Escribe los días del calendario, mueve la cola y avisa al espacio. Lo mismo que el PUT de la API, CON SU VERSIÓN: sólo
   * escribe si nadie guardó el mes desde que se leyó (`updated_at`). Antes ganaba la última escritura: dos
   * editar_publicacion a la vez en el mismo mes, o una persona guardando mientras poner_en_publicacion esperaba al
   * Container, perdían un cambio sin aviso. Si alguien guardó, `ConflictoMes`: `llamar` repite la herramienta entera
   * (vuelve a leer el mes y a aplicar SU cambio sobre lo nuevo).
   */
  async function guardarDias(cal, days) {
    const n = await acceso.actualizar("calendars", { id: cal.id, updated_at: cal.updated_at ?? NULO }, { days: JSON.stringify(days), updated_at: ahora() });
    if (!n) throw new ConflictoMes();
    const crudo = await acceso.leerUno("calendars", { id: cal.id });
    try { await resincronizarCalendario(env, acceso, crudo, por); } catch (e) { console.error("mcp resincronizar:", e); }
    difundir(env, acceso.ownerId, { tipo: "calendario:recargar", id: cal.id, clientId: cal.client_id, por });
  }

  const hora = (h) => {
    if (h === undefined || h === null || h === "") return undefined;
    const n = normalizarHora(String(h));
    if (!n) throw new ErrorHerramienta(`No entiendo la hora «${h}». Escríbela como 18:30 o 6:30 pm.`);
    return n;
  };
  const fechaValida = (f) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f ?? ""))) throw new ErrorHerramienta("La fecha va como AAAA-MM-DD.");
    // Que el día EXISTA: «2026-02-30» pasaba el formato y creaba un día que la rejilla del mes no enseña.
    const [a, m, d] = f.split("-").map(Number);
    const real = new Date(Date.UTC(a, m - 1, d));
    if (real.getUTCFullYear() !== a || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) throw new ErrorHerramienta(`El ${f} no existe en el calendario.`);
    return f;
  };
  const describir = (p, fecha) => `${fecha} · ${p.format} · «${p.title || p.idea || "sin título"}»${p.publishTime ? ` a las ${p.publishTime}` : ""}${vaAPauta(p) ? ` · va a pauta (${describirPauta(p.pauta)})` : ""} (ID ${p.id})`;

  /** Los campos que cambian de una publicación con lo que mandó Claude: lo mismo para una (editar_publicacion) y para varias (guardar_textos). */
  function cambiosDePublicacion(post, {
    titulo, idea, descripcion, guion, texto_pieza: textoPieza, hashtags, hora: h, formato, redes, nota_interna: nota, pauta: p,
    escena, forma_gancho: formaGancho, angulo, anuncio: a, referencia, youtube: yt, produccion, estilo,
  }) {
    if (formato !== undefined && !FORMATOS.includes(formato)) throw new ErrorHerramienta(`Formato no válido: ${formato}.`);
    // La forma del gancho y el ángulo que dio ficha_de_textos: con ellos el calendario aprende qué forma le rinde.
    if (formaGancho !== undefined && formaGancho !== "" && !formaDe(formaGancho)) throw new ErrorHerramienta(`No existe la forma de gancho «${formaGancho}»: usa el id que dio ficha_de_textos.`);
    if (angulo !== undefined && angulo !== "" && !/^[\w-]{1,60}$/.test(String(angulo))) throw new ErrorHerramienta("El ángulo es su id (el que dio ficha_de_textos): letras, números y guiones.");
    // El enlace de la referencia (lo pide «falta para enviar» de lo que va al cliente sin contenido): limpio como el banco.
    const referenceLink = referencia === undefined ? undefined : referencia === "" ? "" : enlaceLimpio(referencia);
    if (referencia && !referenceLink) throw new ErrorHerramienta("La referencia tiene que ser un enlace que empiece por https://.");
    const anuncio = a === undefined ? undefined : limpiarAnuncio(a);
    if (a !== undefined && !anuncio) throw new ErrorHerramienta("«anuncio» lleva al menos un texto: { textos: [..], titulos: [..], descripcion, boton }.");
    // «Va a pauta» (src/lib/pauta.js): { etapa, como } limpio, o false para quitarla (y que no se vuelva a proponer).
    const pauta = p === undefined ? undefined : p === false ? false : limpiarPauta(p);
    if (pauta === null) throw new ErrorHerramienta("«pauta» es { etapa, como } (etapa: presentacion, evaluacion, conversion o ascension) o false para quitarla.");
    const cambios = Object.fromEntries(Object.entries({
      title: titulo, idea, descripcion, guion, textoPieza, hashtagsFinales: hashtags, publishTime: hora(h), format: formato,
      redes: Array.isArray(redes) ? redes.filter((r) => REDES.includes(r)) : undefined, comment: nota, pauta,
      escena, formaGancho, angulo: angulo === undefined ? undefined : String(angulo), anuncio, referenceLink,
      // La configuración de YouTube: se fusiona con la que tenga (null la quita).
      youtube: yt === undefined ? undefined : yt === null ? null : limpiarYouTube({ ...(post.youtube ?? {}), ...yt }) ?? null,
    }).filter(([, v]) => v !== undefined));
    if (produccion !== undefined) {
      if ((formato ?? post.format) !== "reel") throw new ErrorHerramienta("«produccion» es sólo de un reel.");
      Object.assign(cambios, conComo(post, produccion));
    }
    if (estilo !== undefined) cambios.produccion = limpiarProduccion({ ...post.produccion, ...cambios.produccion, estiloId: estilo }) ?? undefined;
    if (!Object.keys(cambios).length) throw new ErrorHerramienta("No indicaste nada que cambiar.");
    return cambios;
  }

  const acciones = {
    async ver_formulario({ cliente } = {}) {
      const c = await resolverCliente(cliente);
      return textoFormularioDeCliente(acceso, c, origen);
    },

    async listar_clientes() {
      clientes ??= await acceso.leer("clients", {}, "created_at asc");
      const cals = await acceso.leer("calendars", {}, "year desc, month desc");
      return clientes.map((c) => {
        const suyos = cals.filter((k) => k.client_id === c.id).map((k) => `${k.year}-${String(k.month + 1).padStart(2, "0")}${k.name ? ` («${k.name}»)` : ""}`);
        const fijos = diasFijos(c.dias_trabajo);
        return `· ${c.name}${c.industry ? ` — ${c.industry}` : ""}${c.instagram ? ` · ${c.instagram}` : ""}\n  Calendarios: ${suyos.join(", ") || "ninguno"}${fijos.length ? `\n  Días fijos: ${fijos.map((d) => NOMBRES_DIA[d]).join(", ")}` : ""}`;
      }).join("\n") || "Todavía no hay clientes.";
    },

    async ver_cola({ cliente, dias = 7 }) {
      const c = cliente ? await resolverCliente(cliente) : null;
      const n = Math.min(60, Math.max(1, Number(dias) || 7));
      const todas = await acceso.leer("publicaciones_programadas", c ? { client_id: c.id } : {}, "programada_para asc");
      const filas = todas.filter((f) => f.estado !== "cancelada").map(filaConResumen);
      // Lo que FALLÓ y después se canceló (se reprogramó, se quitó del calendario, se publicó por otro camino): con eso
      // fuera, «tuve que hacerlo dos veces» no tenía explicación. Su motivo seguía guardado; ahora se ve.
      const zona = await zonaDe(acceso);
      const desde = sumarDias(fechaEnZona(new Date(), zona), -7);
      const resueltas = todas.filter((f) => f.estado === "cancelada" && f.intentos > 0 && f.error && (f.updated_at ?? "") >= desde)
        .map(filaConResumen).slice(-10);
      clientes ??= await acceso.leer("clients", {}, "created_at asc");
      const nombre = (id) => clientes.find((x) => x.id === id)?.name ?? "¿?";
      const hasta = sumarDias(fechaEnZona(new Date(), zona), n);
      const linea = (f) => `· ${fechaHora(f.programadaPara, zona)} · ${nombre(f.clientId)} · ${f.red}${f.variante === "historia" ? " (historia)" : ""} · «${f.titulo || "sin título"}» (publicación ${f.postId})`;
      const fallidas = filas.filter((f) => f.estado === "error");
      const proximas = filas.filter((f) => ["programada", "procesando"].includes(f.estado) && f.programadaPara.slice(0, 10) <= hasta);
      const salieron = filas.filter((f) => f.estado === "publicada" && (f.publicadaAt ?? "") >= `${sumarDias(fechaEnZona(new Date(), zona), -7)}`).slice(-10);
      return [
        fallidas.length ? `NO SE PUBLICARON (${fallidas.length}):\n${fallidas.map((f) => `${linea(f)}\n  Motivo: ${f.error}`).join("\n")}\nPara volver a mandar una: reintentar_publicacion.` : "Nada ha fallado.",
        `PRÓXIMOS ${n} DÍAS (${proximas.length}):\n${proximas.map(linea).join("\n") || "(nada)"}`,
        salieron.length ? `SALIERON (última semana):\n${salieron.map((f) => `${linea(f)}${f.enlace ? ` → ${f.enlace}` : ""}${f.envios > 1 ? `\n  OJO: se mandó ${f.envios} veces a esta red: revisa que no haya salido repetida.` : ""}${f.aviso ? `\n  Aviso: ${f.aviso}` : ""}`).join("\n")}` : "",
        resueltas.length ? `FALLARON Y SE CANCELARON (última semana):\n${resueltas.map((f) => `${linea(f)}\n  Motivo: ${f.error}`).join("\n")}` : "",
      ].filter(Boolean).join("\n\n");
    },

    async crear_publicacion({ cliente, fecha, formato, titulo, idea, descripcion, guion, hashtags, hora: h, redes }) {
      const c = await resolverCliente(cliente);
      fechaValida(fecha);
      if (!FORMATOS.includes(formato)) throw new ErrorHerramienta(`Formato no válido: ${formato}.`);
      // Calendario siempre activo: si el mes aún no tenía cajón, se crea.
      const [anio, mesNum] = fecha.split("-").map(Number);
      let cal;
      try {
        cal = (await obtenerOCrearMes(acceso, c.id, anio, mesNum - 1)).fila;
      } catch (e) {
        if (e instanceof ErrorMes) throw new ErrorHerramienta(e.message);
        throw e;
      }
      const days = leerJSON(cal.days, []);
      let dia = days.find((d) => d.date === fecha);
      if (!dia) {
        dia = { date: fecha, dayName: DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()], posts: [] };
        days.push(dia);
        days.sort((a, b) => (a.date < b.date ? -1 : 1));
      }
      const post = {
        id: idPublicacion(), format: formato, status: "pending",
        title: titulo ?? "", idea: idea ?? "", descripcion: descripcion ?? "", guion: guion ?? "",
        hashtagsFinales: hashtags ?? "", publishTime: hora(h) ?? "",
        ...(Array.isArray(redes) && redes.length ? { redes: redes.filter((r) => REDES.includes(r)) } : {}),
      };
      dia.posts = [...(dia.posts ?? []), post];
      await guardarDias(cal, days);
      // Lo escrito se revisa con las reglas de «Revisar el mes» (las mismas de revisar_mes): sólo si trae texto.
      const conTexto = [titulo, idea, descripcion, guion, hashtags].some((t) => String(t ?? "").trim());
      const avisos = conTexto ? await avisosAlGuardar({ acceso, cliente: c, cal, days, postId: post.id }) : "";
      return [`Creada: ${describir(post, fecha)} en el calendario de ${c.name}.`, await avisoRedesFuera(c.id, post), avisos].filter(Boolean).join("\n\n");
    },

    async editar_publicacion(entrada) {
      const { publicacion_id: id } = entrada;
      const { cal, days, dia, indice, post } = await buscar(id);
      const cambios = cambiosDePublicacion(post, entrada);
      dia.posts[indice] = { ...post, ...cambios };
      await guardarDias(cal, days);
      const avisos = TOCA_TEXTO.some((k) => Object.hasOwn(cambios, k)) ? await avisosAlGuardar({ acceso, cal, days, postId: id }) : "";
      const fueraRedes = Object.hasOwn(cambios, "redes") ? await avisoRedesFuera(cal.client_id, dia.posts[indice]) : "";
      return [`Actualizada: ${describir(dia.posts[indice], dia.date)}. Cambió: ${Object.keys(cambios).join(", ")}.`, fueraRedes, avisos].filter(Boolean).join("\n\n");
    },

    // Los textos de VARIAS publicaciones en una llamada (M11): se lee y se guarda cada mes una vez, y vuelven juntos los
    // avisos. Todo o nada: con un dato malo no se guarda ninguna, así que se corrige y se repite entera.
    async guardar_textos({ textos }) {
      if (!Array.isArray(textos) || !textos.length) throw new ErrorHerramienta("«textos» es una lista: [{ publicacion_id, titulo, idea, descripcion, … }].");
      if (textos.length > MAX_TEXTOS) throw new ErrorHerramienta(`Como mucho ${MAX_TEXTOS} publicaciones por llamada.`);
      const meses = new Map();
      const puestas = [];
      for (const t of textos) {
        const id = String(t?.publicacion_id ?? "");
        let h = null;
        for (const m of meses.values()) {
          for (const d of m.days) { const i = (d.posts ?? []).findIndex((p) => p?.id === id); if (i >= 0) h = { ...m, dia: d, indice: i, post: d.posts[i] }; }
        }
        if (!h) { h = await buscar(id); meses.set(h.cal.id, { cal: h.cal, days: h.days }); }
        try { h.dia.posts[h.indice] = { ...h.post, ...cambiosDePublicacion(h.post, t) }; } catch (e) { throw new ErrorHerramienta(`${id}: ${e.message} (no se guardó ninguna)`); }
        puestas.push({ id, dia: h.dia, indice: h.indice, ...meses.get(h.cal.id) });
      }
      for (const m of meses.values()) await guardarDias(m.cal, m.days);
      const lineas = [];
      for (const x of puestas) {
        const avisos = await avisosAlGuardar({ acceso, cal: x.cal, days: x.days, postId: x.id });
        lineas.push(`· ${describir(x.dia.posts[x.indice], x.dia.date)}${/sin avisos/.test(avisos) ? "" : `\n${avisos}`}`);
      }
      return `Guardadas ${puestas.length}:\n${lineas.join("\n")}\n${lineas.some((l) => l.includes("AVISOS")) ? "Corrige lo que dicen los avisos y guarda sólo ésas." : "Revisadas: sin avisos."}`;
    },

    async mover_publicacion({ publicacion_id: id, fecha }) {
      fechaValida(fecha);
      const { cal, days, dia, indice, post } = await buscar(id);
      if (fecha.slice(0, 7) !== dia.date.slice(0, 7)) {
        // A otro mes: la misma operación que la aplicación, todo o nada.
        try {
          const r = await moverDeMes(acceso, { calId: cal.id, postId: id, fecha });
          try { await resincronizarCalendario(env, acceso, r.destino, por); } catch (e) { console.error("mcp resincronizar:", e); }
          for (const k of [r.origen, r.destino]) difundir(env, acceso.ownerId, { tipo: "calendario:recargar", id: k.id, clientId: k.client_id, por });
          return `Movida al ${fecha} (otro mes): ${describir(post, fecha)}.`;
        } catch (e) {
          if (e instanceof ErrorMes) throw new ErrorHerramienta(e.message);
          throw e;
        }
      }
      dia.posts.splice(indice, 1);
      let destino = days.find((d) => d.date === fecha);
      if (!destino) {
        destino = { date: fecha, dayName: DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()], posts: [] };
        days.push(destino);
        days.sort((a, b) => (a.date < b.date ? -1 : 1));
      }
      destino.posts = [...(destino.posts ?? []), post];
      await guardarDias(cal, days);
      return `Movida al ${fecha}: ${describir(post, fecha)}.`;
    },

    async eliminar_publicacion({ publicacion_id: id }) {
      const { cal, days, dia, indice, post } = await buscar(id);
      dia.posts.splice(indice, 1);
      await guardarDias(cal, days);
      return `Borrada: ${describir(post, dia.date)}.`;
    },

    async programar_publicacion({ publicacion_id: id, redes, ahora: ya = false, confirmado = false }) {
      const { cal, post, dia } = await buscar(id);
      if (ya && usuario.rol !== "admin") throw new ErrorHerramienta("Publicar al momento sólo puede hacerlo quien administra. Prográmala y sale a su hora.");
      if (ya && confirmado !== true) {
        return `NO SE PUBLICÓ. ${describir(post, dia.date)} saldría AHORA en ${Array.isArray(redes) && redes.length ? redes.join(", ") : "todas sus redes conectadas"} y no se puede deshacer. Enséñasela a la persona y, sólo con su sí, vuelve a llamar con confirmado: true.`;
      }
      try {
        // Como la aplicación: el Container la prepara antes (JPEG, las copias 4:5 / 9:16 y la de TikTok). Sin él, las
        // piezas del Estudio (PNG) no podían salir en Instagram y había que ir al panel.
        const r = await prepararYProgramar(env, acceso, { calendarId: cal.id, postId: id, redes: Array.isArray(redes) ? redes : null, usuarioId: usuario.id, ahoraMismo: Boolean(ya) });
        if (ya) await despertar(env, acceso.ownerId);
        difundir(env, acceso.ownerId, { tipo: "publicacion", calId: cal.id, postId: id, por });
        const zona = await zonaDe(acceso);
        return [
          ya ? `Saliendo ahora (tarda un par de minutos; ver_cola dice cómo quedó): ${describir(post, dia.date)}:` : `Programada ${describir(post, dia.date)}:`,
          ...r.filas.map(filaPublica).map((f) => `· ${f.red}${f.variante === "historia" ? " (historia)" : ""}: ${fechaHora(f.programadaPara, zona)}`),
          ...(r.avisos ?? []),
          r.preparada ? "Sus imágenes se prepararon para las redes (JPEG y las copias que hacían falta)." : "",
        ].filter(Boolean).join("\n");
      } catch (e) {
        if (e instanceof ErrorPublicar) throw new ErrorHerramienta(e.message);
        throw e;
      }
    },

    async programar_lo_aprobado({ cliente, mes }) {
      const c = await resolverCliente(cliente);
      const cal = await calendarioDe(c, mes);
      const [filasCola, respuestas] = await Promise.all([
        acceso.leer("publicaciones_programadas", { calendar_id: cal.id }),
        acceso.leer("approvals", { calendar_id: cal.id }),
      ]);
      // Con lo que respondió el cliente de verdad (approvals): el `status` del mes no lo sabe hasta abrirlo. Un cliente
      // que no aprueba antes de publicar (`aprueba_antes` = 0): lo que tiene su pieza y no tiene cambios pedidos.
      const sinAprobar = c.aprueba_antes === 0;
      const candidatas = aprobadasSinProgramar(diasConRespuestas(leerJSON(cal.days, []), respuestas), filasCola.map(filaPublica), undefined, { sinAprobar });
      if (!candidatas.length) return sinAprobar ? "No hay nada listo (con su pieza) pendiente de programar en ese calendario." : "No hay nada aprobado pendiente de programar en ese calendario.";
      const titulo = (pid) => { const p = candidatas.find((x) => x.post.id === pid)?.post; return p?.title || p?.idea || pid; };
      const ids = candidatas.map((x) => x.post.id);
      // Sin Container no hay nada que preparar en el servidor: se programa lo que ya puede salir, como antes.
      if (!env.VIDEO) {
        const { nuevas, fallidas } = await programarLote(env, acceso, { calendarId: cal.id, postIds: ids, usuarioId: usuario.id });
        if (nuevas.length) difundir(env, acceso.ownerId, { tipo: "publicacion", calId: cal.id, por });
        return [
          `Programadas ${nuevas.length} piezas de ${candidatas.length} publicaciones.`,
          ...fallidas.map((f) => `· No se pudo «${titulo(f.postId)}»: ${f.motivo}`),
        ].join("\n");
      }
      // Con Container, como la aplicación: un lote del servidor que prepara cada una y la programa. Se avanza aquí lo que
      // quepa en unos segundos y lo demás sigue solo (la bomba del espacio), aunque se cierre el chat.
      const creado = await crearLoteProgramar(env, acceso, { calendarId: cal.id, postIds: ids, usuarioId: usuario.id, origen: "claude" });
      if (!creado) return "Esas publicaciones ya se están programando en otro lote: mira ver_cola en unos minutos.";
      const fila = await avanzarMientras(env, acceso, creado.id, 20_000);
      const l = lotePublico(fila);
      const fallidas = l?.fallidas ?? [];
      return [
        l?.estado === "en_marcha"
          ? `Programadas ${l.hechas} de ${l.total} publicaciones; las otras ${l.pendientes} se están preparando y programando en el servidor (siguen solas aunque cierres el chat; mira ver_cola en unos minutos). Si alguna no entra, le llega el motivo a ${usuario.nombre || "quien lo pidió"} en la campana.`
          : `Programadas ${l?.hechas ?? 0} de ${l?.total ?? candidatas.length} publicaciones (${l?.programadas ?? 0} piezas en la cola), con sus imágenes preparadas para cada red.`,
        ...fallidas.map((f) => `· No se pudo «${titulo(f.postId)}»: ${f.motivo}`),
        ...(l?.avisos ?? []).map((a) => `· «${titulo(a.postId)}»: ${a.aviso}`),
      ].join("\n");
    },

    async cancelar_programacion({ publicacion_id: id }) {
      const { cal } = await buscar(id);
      const n = await cancelarPendientes(acceso, cal.id, id, "Cancelada desde Claude.");
      difundir(env, acceso.ownerId, { tipo: "publicacion", calId: cal.id, postId: id, por });
      return n ? `Cancelado lo que aún no había salido (${n}).` : "No había nada pendiente de salir de esa publicación.";
    },

    async reintentar_publicacion({ publicacion_id: id, red, confirmado = false }) {
      const { cal, post, dia } = await buscar(id);
      const filas = await acceso.leer("publicaciones_programadas", { calendar_id: cal.id, post_id: id });
      const fallidas = filas.filter((f) => f.estado === "error" && (!red || f.red === red));
      const nombre = (f) => `${NOMBRE_RED[f.red] ?? f.red}${f.variante === "historia" ? " (historia)" : ""}`;
      if (!fallidas.length) {
        const otras = filas.filter((f) => f.estado !== "cancelada").map((f) => `${nombre(f)}: ${f.estado === "error" ? "falló" : f.estado}`);
        return `No hay nada que reintentar${red ? ` en ${NOMBRE_RED[red] ?? red}` : ""}: ${describir(post, dia.date)}.${otras.length ? ` En la cola: ${otras.join(", ")}.` : " No está en la cola: para que salga, programar_publicacion."}`;
      }
      const vistas = [];
      for (const fila of fallidas) vistas.push({ fila, ...(await revisarReintento(env, acceso, { fila, post, hermanas: filas })) });
      const siguen = vistas.filter((v) => ["lista", "publicada", "en_camino"].includes(v.que));
      const listas = vistas.filter((v) => v.que === "lista");
      const linea = (v) => `· ${nombre(v.fila)}: ${{
        lista: `no salió y ya se puede mandar. Había fallado por: ${v.fila.error || "sin motivo guardado"}`,
        publicada: `YA SALIÓ${v.salida?.enlace ? ` (${v.salida.enlace})` : ""}: no se manda otra, sólo se corrige en la cola`,
        en_camino: "ya está en camino: no se manda otra, se sigue esa",
        corregir: `NO se manda: ${v.motivo}`,
        sin_saber: `NO se manda, porque no se pudo comprobar si ya salió (${v.motivo}). Que la persona mire el perfil: si no está, «Reintentar» en su panel`,
      }[v.que]}`;
      if (confirmado !== true || !siguen.length) {
        return [
          `NO SE MANDÓ NADA. ${describir(post, dia.date)}:`, ...vistas.map(linea),
          listas.length ? `Saldría AHORA en ${listas.map((v) => nombre(v.fila)).join(" y ")}, tal como está hoy en el calendario, y no se puede deshacer. Enséñaselo a la persona y, sólo con su sí, repite con confirmado: true.`
            : siguen.length ? "Con confirmado: true queda corregida en la cola."
              : vistas.some((v) => v.que === "corregir") ? "Corrígelo (editar_publicacion, poner_en_publicacion) y vuelve a llamar." : "",
        ].filter(Boolean).join("\n");
      }
      // Lo que Instagram no acepta se convierte antes, como al programarla.
      let actual = post;
      let problema = "";
      if (listas.some((v) => imagenesPorConvertir(post, v.fila, v.cuenta))) {
        const cliente = await acceso.leerUno("clients", { id: cal.client_id });
        const prep = await prepararYGuardar(env, acceso, { calendarId: cal.id, postId: id, redes: [...new Set(listas.map((v) => v.fila.red))], clienteId: cal.client_id, colorMarca: cliente?.primary_color || "#ffffff" });
        problema = prep.problema ?? "";
        actual = (await buscar(id)).post;
      }
      const hechas = [];
      for (const v of vistas) {
        if (!siguen.includes(v)) { hechas.push(linea(v)); continue; }
        if (v.que === "lista" && imagenesPorConvertir(actual, v.fila, v.cuenta)) {
          hechas.push(`· ${nombre(v.fila)}: NO se mandó: Instagram sólo acepta imágenes JPEG y no se pudieron convertir${problema ? ` (${problema})` : ""}`);
          continue;
        }
        try {
          if (v.que === "publicada" && !v.salida.porPostPeer) {
            await marcarPublicada(acceso, v.fila, v.salida);
            hechas.push(`· ${nombre(v.fila)}: ya había salido; quedó como publicada, sin mandar otra`);
            continue;
          }
          const r = await reintentarFila(env, acceso, v.fila, { limpiarAvance: true });
          hechas.push(`· ${nombre(v.fila)}: ${r.yaPublicada ? "ya había salido; quedó como publicada, sin mandar otra" : r.enCurso ? "ya estaba en camino: se sigue esa" : "saliendo ahora"}`);
        } catch (e) {
          if (!(e instanceof ErrorReintento)) throw e;
          hechas.push(`· ${nombre(v.fila)}: NO se mandó. ${e.message}`);
        }
      }
      await despertar(env, acceso.ownerId);
      difundir(env, acceso.ownerId, { tipo: "publicacion", calId: cal.id, postId: id, por });
      return [`${describir(post, dia.date)}:`, ...hechas, "Tarda un par de minutos: ver_cola dice cómo quedó. No lo repitas mientras tanto."].join("\n");
    },

    async crear_tarea({ cliente, titulo, fecha_limite: limite, para_hoy: hoy }) {
      if (!String(titulo ?? "").trim()) throw new ErrorHerramienta("Falta el título de la tarea.");
      if (limite) fechaValida(limite);
      const base = { id: uuid(), title: String(titulo).trim().slice(0, 300), status: "pending", created_at: ahora(), ...(hoy ? { today_date: fechaEnZona(new Date(), await zonaDe(acceso)) } : {}) };
      if (cliente) {
        const c = await resolverCliente(cliente);
        const fila = { ...base, client_id: c.id, recurrence: "none", due_date: limite || null };
        await acceso.insertar("client_tasks", fila);
        difundir(env, acceso.ownerId, { tipo: "tarea", tarea: fila, por });
        return `Tarea creada para ${c.name}: «${fila.title}»${limite ? `, vence el ${limite}` : ""} (id ${fila.id}).`;
      }
      const fila = { ...base };
      await acceso.insertar("quick_tasks", fila);
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida", tarea: fila, por });
      return `Tarea rápida creada: «${fila.title}» (id ${fila.id}).`;
    },

    async completar_tarea({ tarea_id: id }) {
      for (const [tabla, rapida] of [["client_tasks", false], ["quick_tasks", true]]) {
        const t = await acceso.leerUno(tabla, { id });
        if (!t) continue;
        await acceso.actualizar(tabla, { id }, { status: "completed", completed_at: ahora() });
        difundir(env, acceso.ownerId, { tipo: rapida ? "tarea-rapida" : "tarea", tarea: { ...t, status: "completed", completed_at: ahora() }, por });
        return `Hecha: «${t.title}».`;
      }
      throw new ErrorHerramienta(`No encontré la tarea «${id}». Usa ver_tareas.`);
    },

    async anadir_idea({ cliente, idea = "", enlace = "", formato, descripcion = "" }) {
      // El banco es UNO para la agencia (tabla banco_ideas): sin cliente, la idea es general.
      const c = cliente ? await resolverCliente(cliente) : null;
      const nueva = nuevaIdea({ id: idPublicacion(), idea: String(idea).slice(0, 1000), format: formato, referenceLink: enlace, descripcion: String(descripcion).slice(0, 2000) }, ahora());
      if (!nueva.idea && !nueva.referenceLink) throw new ErrorHerramienta("Falta la idea o el enlace.");
      if (String(enlace).trim() && !nueva.referenceLink) throw new ErrorHerramienta("El enlace no es válido: tiene que empezar por https://.");
      await acceso.insertar("banco_ideas", { id: nueva.id, client_id: c?.id ?? null, datos: JSON.stringify(nueva), creada_por: null, created_at: ahora(), updated_at: ahora() });
      difundir(env, acceso.ownerId, { tipo: "banco-ideas", id: nueva.id, clientId: c?.id ?? null, por });
      return `${nueva.referenceLink ? "Referencia" : "Idea"} guardada en el banco ${c ? `de ${c.name}` : "como general (sale en el banco de todos los clientes)"}.`;
    },
  };

  /** Una herramienta que escribe un mes, repetida si otro guardó ese mes a la vez (`ConflictoMes`): hasta 3 vueltas. */
  async function conVersion(nombre, entrada) {
    // Lo que cambia la marca o los datos de un cliente deja guardado lo que había (worker/lib/versionesMarca.js).
    if (pideCandado(nombre, entrada) || nombre === "corregir_estudio_mercado") {
      const c = await clienteDe(entrada);
      if (c) return conVersionDeMarca(acceso, c.id, { herramienta: nombre, por: `Claude (${usuario?.nombre ?? ""})` }, () => acciones[nombre](entrada));
    }
    for (let vuelta = 0; ; vuelta++) {
      try {
        return await acciones[nombre](entrada);
      } catch (e) {
        if (!(e instanceof ConflictoMes) || vuelta >= 2) throw e;
      }
    }
  }

  /**
   * Las de ANUNCIOS trabajan con UNA cuenta publicitaria (worker/lib/cuentasAnuncios.js): se rehace esta misma caja de
   * herramientas con la capa de acceso puesta en ella. Con varias y sin decir cuál, se contesta la lista para preguntar.
   * Un borrador ya sabe de qué cuenta es. → el resultado, o null si la herramienta no es de una cuenta.
   */
  async function enSuCuenta(nombre, entrada) {
    if (!(nombre in HERRAMIENTAS_CON_CUENTA) || acceso.cuentaDe) return null;
    const c = await resolverCliente(entrada.cliente);
    const { cuenta: pedida = "", ...resto } = entrada;
    const cuentas = await cuentasDelCliente(acceso, c.id);
    if (!cuentas.length) return null;
    let cual = pedida ? buscarCuenta(cuentas, pedida) : null;
    if (entrada.borrador && cuentas.length > 1) {
      const f = await acceso.leerUno("anuncios_borradores", { id: String(entrada.borrador), client_id: c.id });
      const suya = f ? cuentas.find((x) => claveDe(x) === (f.cuenta_id ?? "")) : null;
      if (suya && cual && suya.id !== cual.id) throw new ErrorHerramienta(`Ese borrador es de la cuenta «${suya.nombre}», no de «${cual.nombre}». No se hizo nada.`);
      cual ??= suya;
    }
    if (!cual && cuentas.length > 1 && HERRAMIENTAS_CON_CUENTA[nombre]) throw pideEscoger(cuentas);
    cual ??= cuentas[0];
    const puesta = await conCuenta(acceso, c.id, cual.externo_id);
    const r = await crearHerramientasMCP({ env, acceso: puesta.acceso, usuario, origen }).llamar(nombre, { ...resto, cliente: c.id });
    if (cuentas.length < 2) return r;
    // Con varias, cada respuesta dice de cuál es: nadie tiene que adivinar de dónde salen las cifras.
    const cabecera = `CUENTA PUBLICITARIA: «${cual.nombre}» (${cual.externo_id}). ${c.name} tiene ${cuentas.length}; lo de abajo es sólo de ésta.`;
    return { ...r, content: r.content.map((b, i) => (i === 0 && b.type === "text" ? { ...b, text: `${cabecera}\n\n${b.text}` } : b)) };
  }

  /** Ejecuta una herramienta. Devuelve SIEMPRE el resultado de MCP: `content` y, si falló, `isError`. */
  async function llamar(nombre, entrada = {}) {
    try {
      const deUna = await enSuCuenta(nombre, entrada ?? {});
      if (deUna) return deUna;
      if (acciones[nombre]) {
        const r = await conVersion(nombre, entrada ?? {});
        // Las que MIRAN piezas devuelven { texto, imagenes, vista? }: las imágenes van como bloques de imagen del MCP y
        // la vista, como `structuredContent` (la lee la vista previa del chat). El texto va TAMBIÉN dentro de la vista:
        // hay clientes (Claude Code) que al modelo le dan el `structuredContent` EN LUGAR del texto, y sin él Claude no
        // sabría el modelo, el pedido ni qué hacer después.
        if (r && typeof r === "object" && (Array.isArray(r.imagenes) || r.vista)) {
          return {
            content: [{ type: "text", text: r.texto ?? "" }, ...(r.imagenes ?? []).map((i) => ({ type: "image", data: i.datos, mimeType: i.mime }))],
            ...(r.vista ? { structuredContent: { texto: r.texto ?? "", ...r.vista } } : {}),
          };
        }
        return { content: [{ type: "text", text: r }] };
      }
      if (["ver_calendario", "ver_tareas", "ver_banco_ideas", "ver_resultados", "buscar_cerebro", "leer_nota_cerebro", "kit_whatsapp", "revisar_campanas", "plan_de_campanas"].includes(nombre)) {
        const r = await consultas.ejecutar({ id: "mcp", name: nombre, input: entrada ?? {} });
        return { content: [{ type: "text", text: String(r.content) }], ...(r.is_error ? { isError: true } : {}) };
      }
      return { content: [{ type: "text", text: `Herramienta desconocida: ${nombre}` }], isError: true };
    } catch (e) {
      const delPedido = e instanceof ErrorCuenta || e instanceof ConflictoMes || e instanceof ErrorHerramienta || e instanceof ErrorHerramientaEstudio || e instanceof ErrorDiseno || e instanceof ErrorReceta || e instanceof ErrorVista || e instanceof ErrorHerramientaLoMejor || e instanceof ErrorExportar || e instanceof ErrorSubida
        || e instanceof ErrorCerebro || e instanceof ErrorCampanas || e instanceof ErrorAnunciosMCP || e instanceof ErrorTextos || e instanceof ErrorEquipo || e instanceof ErrorEdicion || e instanceof ErrorEstudio || e instanceof ErrorAuditoria || e instanceof ErrorManual || e instanceof ErrorCatalogo || e instanceof ErrorFicha;
      if (!delPedido) console.error("mcp:", nombre, e);
      return { content: [{ type: "text", text: delPedido ? e.message : `No se pudo: ${e?.message ?? e}` }], isError: true };
    }
  }

  const estudio = crearHerramientasEstudio({ env, acceso, resolverCliente, usuario, por, origen: "claude" });
  Object.assign(acciones, estudio);
  Object.assign(acciones, crearHerramientasDiseno({ env, acceso, resolverCliente, usuario, por, buscarPublicacion: buscar, guardarDias }));
  Object.assign(acciones, crearHerramientasRecetas({ env, acceso, usuario, buscarPublicacion: buscar, visible: (id) => recetaVisible(usuario, id) }));
  Object.assign(acciones, crearHerramientasReel({ env, acceso, resolverCliente, usuario, buscarPublicacion: buscar }));
  Object.assign(acciones, crearHerramientasVista({ env, acceso, por }));
  Object.assign(acciones, crearHerramientasLoMejor({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientaExportar({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientasSubida({ env, acceso, resolverCliente, usuario, por }));
  Object.assign(acciones, crearHerramientaOrdenar({ acceso, resolverCliente }));
  Object.assign(acciones, crearHerramientaKit({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientaKitEdicion({ env, usuario, origen }));
  Object.assign(acciones, crearHerramientasEdicion({ env, acceso, resolverCliente, usuario, por }));
  Object.assign(acciones, crearHerramientasCerebro({ env, acceso, resolverCliente, usuario, por }));
  Object.assign(acciones, crearHerramientasCampanas({ env, acceso, resolverCliente, usuario, por, buscarPublicacion: buscar }));
  Object.assign(acciones, crearHerramientasAnuncios({ env, acceso, resolverCliente, usuario, por, origen, buscarPublicacion: buscar }));
  Object.assign(acciones, crearHerramientasTextos({ env, acceso, resolverCliente, usuario, por, buscarPublicacion: buscar }));
  Object.assign(acciones, crearHerramientasEquipo({ env, acceso, resolverCliente, usuario, origen }));
  Object.assign(acciones, crearHerramientasMarca({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientasAuditorias({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientasFicha({ env, acceso, resolverCliente, usuario }));
  Object.assign(acciones, crearHerramientasCatalogo({ env, acceso, resolverCliente, usuario }));

  /**
   * De qué cliente es una llamada, si se sabe por sus datos (para la puerta del manual y el candado): por «cliente» o por
   * la publicación. → la fila del cliente o null (no se sabe, o no existe: eso lo dirá la herramienta).
   */
  async function clienteDe(entrada = {}) {
    try {
      if (entrada?.cliente) return await resolverCliente(entrada.cliente);
      const postId = entrada?.publicacion_id ?? entrada?.post_id ?? entrada?.textos?.[0]?.publicacion_id;
      if (postId) {
        const { cal } = await buscar(String(postId));
        clientes ??= await acceso.leer("clients", {}, "created_at asc");
        return clientes.find((c) => c.id === cal.client_id) ?? null;
      }
    } catch { /* sin cliente reconocible */ }
    return null;
  }

  /** El calendario y el cliente de una publicación (para su enlace en la aplicación), o null. */
  async function dondeEsta(postId) {
    try { const { cal } = await buscar(String(postId)); return { calendarId: cal.id, clientId: cal.client_id }; } catch { return null; }
  }

  return { llamar, clienteDe, dondeEsta };
}
