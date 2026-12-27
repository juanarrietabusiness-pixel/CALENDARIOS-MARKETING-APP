// ============================================================
// El asistente
//
// QUÉ CAMBIÓ Y POR QUÉ
//
// Era un proxy de una sola llamada: Sonnet con el razonamiento apagado,
// 8 192 tokens de respuesta, sin streaming, y todo lo que el modelo
// sabía tenía que venir escrito en el prompt. «Pierde información» no
// era una impresión: lo que no cabía en el resumen del ADN no existía.
//
// Ahora:
//
//   · El modelo y el esfuerzo de razonamiento que diga la configuración
//     del espacio (Ajustes → IA; Sonnet 5 · alto por defecto). El
//     razonamiento se paga del mismo max_tokens que la respuesta, así
//     que el tope sube a 32 000.
//   · Streaming de punta a punta: el Worker lee el SSE de Anthropic y le
//     reenvía al navegador el texto según se escribe.
//   · Un BUCLE en el servidor para las herramientas de servidor (web, el
//     cerebro del cliente, consultas a D1: ver herramientasServidor.js).
//     Cuando el modelo pide una herramienta del navegador —las que
//     escriben en el calendario abierto—, el Worker termina el turno y
//     el navegador la ejecuta y vuelve a llamar, como antes.
//   · Caché del prompt: el sistema lleva su marca y la petición la
//     automática, que cubre el historial. En una conversación larga el
//     prefijo se lee de caché a una décima parte del precio. PERO la
//     caché dura cinco minutos y escribirla cuesta 1,25×: el consumo real
//     mostró tres mensajes separados por horas que escribieron 49 000
//     tokens de caché y no leyeron ninguno. Por eso sólo se marca cuando
//     la conversación va seguida (`seguido`, que manda el navegador) o
//     a partir de la segunda vuelta del bucle, que sí la va a leer.
//
// DOS REGLAS DE LOS MODELOS ACTUALES QUE ESTO RESPETA
//
//   · Los bloques de razonamiento se devuelven INTACTOS dentro de un
//     turno —firma incluida—; por eso el navegador reenvía `mensajes`
//     tal cual los recibe. Entre turnos no se reenvían: el historial
//     guardado es texto.
//   · `tool_choice` forzado es un 400 en Opus 5.5. No se usa.
//
// CUANDO LA CUENTA NO ACEPTA ALGO
//
// El despliegue con Opus 5.5 fijo devolvió «El proveedor de IA
// devolvió un error» en el primer «Hola»: la misma clave que funcionaba
// con Sonnet 5 no tenía ese modelo, y el mensaje genérico escondía el
// motivo —el mismo fallo de diseño que tuvo antes la generación de
// imágenes con Gemini—. Ahora:
//
//   · el modelo y el razonamiento salen de la configuración del espacio
//     (configIA.js: Sonnet 5 · alto por defecto); si la cuenta rechaza el
//     Opus elegido, se vuelve a Sonnet 5 y se avisa;
//   · la búsqueda web desactivada en la organización se quita de la
//     petición y se avisa, en vez de tumbar la respuesta entera;
//   · cualquier otro rechazo enseña el mensaje real de Anthropic.
// ============================================================

import { error, cuerpo, CABECERAS_API, json, noEncontrado } from "../lib/respuesta.js";
import { abrirFlujo, leerFlujo, esRechazoDeModelo, esRechazoDeWeb, mensajeDeRechazo, RechazoAnthropic, textoDe } from "../lib/anthropic.js";
import { prepararIA, registrarConsumo, MODELO_SONNET, etiquetaModelo, sinIADeTexto, localDe, hoyDe } from "../lib/configIA.js";
import { crearEjecutor, DEFINICIONES, HERRAMIENTAS_WEB, NOMBRES, describirUso } from "../lib/herramientasServidor.js";
import { ahora, uuid } from "../lib/ids.js";
import { firma } from "../lib/vivo.js";
import { kitDe } from "../lib/estudio/kit.js";
import { manualDelEspacio, correccionesDelCliente } from "../lib/estudio/fichas.js";
import { leerMercado } from "../lib/mercado.js";
import { bloqueDeMarca, kitVacio } from "../../src/lib/kitMarca.js";
import { bloqueDeEstilos } from "../../src/lib/estilosMarca.js";
import { pideCandado, apruebaMarca, proponer } from "../lib/marca/candado.js";
import { catalogoParaDisenar } from "../lib/estudio/catalogoDiseno.js";
import { instruccionDeDiseno, resumenDelKit, lineaDeCorrecciones } from "../../src/lib/director.js";
import { REGLA_RECETAS } from "../../src/lib/recetas.js";
// El reel por planos (el encargo del servidor): las MISMAS herramientas que el MCP. Se importan aquí y no en
// herramientasServidor.js: desde allí cerrarían el ciclo que deja las definiciones del Estudio sin iniciar.
import { DEFINICIONES_REEL_MCP, crearHerramientasReel } from "../lib/estudio/herramientasReel.js";

/** Las del reel con la forma de la API de Anthropic (`input_schema`). */
const DEFINICIONES_REEL = Object.freeze(DEFINICIONES_REEL_MCP.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema })));
const NOMBRES_REEL = new Set(DEFINICIONES_REEL.map((d) => d.name));

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_TOKENS = 32_000;
const MAX_VUELTAS = 8;

const INSTRUCCION_SERVIDOR = `TU FUENTE ES EL CEREBRO DE CADA CLIENTE
Cada cliente tiene en la aplicación su CEREBRO: sus notas (ficha técnica, cifras, marca, tono, personas, límites,
estructuras de guion, decisiones, documentos que se le subieron). Es la fuente de verdad, por encima de lo que
recuerdes de la conversación. Lo que tienes escrito abajo es sólo lo básico; el resto se BUSCA:
· buscar_cerebro: antes de decir que no sabes algo de un cliente, antes de contestar sobre su marca, sus productos o
  sus reglas, y antes de escribir para él. Las notas cortas llegan enteras; de las largas, pasajes con su ruta.
  Si lo que buscas es para escribir un texto que se publica, pon para_publicar=true: así no te llega lo interno.
· leer_nota_cerebro: la nota completa, cuando los pasajes no bastan.
Si no está en el cerebro, dilo así («no lo tengo en el cerebro de X») y no lo inventes. NUNCA digas que no tienes
acceso a la información de un cliente sin haber buscado antes.

OTRAS HERRAMIENTAS QUE TIENES ADEMÁS DE LAS DEL CALENDARIO:
· web_search y web_fetch: busca en internet y lee páginas cuando necesites datos actuales —tendencias,
  fechas, competencia, noticias del sector—. Cita de dónde sale lo que traigas de fuera.
· ver_calendario, ver_tareas y ver_banco_ideas: consulta lo que hay guardado, de este u otro cliente
  y de otros meses. Pide lo que necesites en vez de suponerlo.
· ver_resultados: cómo le fue en redes —seguidores, alcance, interacciones, las publicaciones que mejor
  funcionaron, el formato y la hora que rinden más, la competencia—. Míralo antes de proponer contenido
  y apóyate en lo que de verdad funciona.
· ver_estudio, crear_en_estudio y estado_trabajo: el Estudio de imágenes y videos con IA del cliente.
  Primero ver_estudio (modelos disponibles, guía visual de la marca, galería). Un video, varias variantes,
  un modelo concreto o partir de imágenes de la galería se piden con crear_en_estudio: NO espera, queda
  en la galería del cliente y tú dices el ID del pedido. Cuesta dinero: si la respuesta trae un costo y
  dice que no se creó nada, díselo al usuario con la cifra y sólo con su «sí» repites con confirmado=true.
  Si la agencia fijó «crear imágenes sin preguntar» (Ajustes → IA), una IMAGEN con el modelo del cliente dentro
  de su tope se crea a la primera (la respuesta lo dice). Va con el modelo del cliente: sugiere otro (modelo y
  motivo_modelo, en crear_en_estudio, generar_imagen o disenar_piezas) sólo si de verdad conviene —un texto
  exacto largo que el suyo escribe mal, una proporción que no hace— y entonces se le pregunta a la persona.
  Para una imagen o un video que deba verse aquí mismo (con el kit de la marca), usa generar_imagen.
· listar_voces, previsualizar_voz y generar_locucion: la voz de un video animado. La locución sale sólo del
  guion APROBADO. La voz SIEMPRE se confirma, aunque cueste centavos: la primera llamada trae la cifra y no
  crea nada; díselo al usuario y sólo con su «sí» repites con confirmado=true.
· generar_musica: una música de fondo con Suno, o con ElevenLabs Music (proveedor «elevenlabs», o «auto» para
  Suno con ElevenLabs de respaldo si Kie falla); dos versiones a la galería; con video_id queda puesta en el video. Para un video, sin «estilo»: la escribe el director musical escuchando el video y la música de la marca.
  También SIEMPRE se confirma, igual que la voz.
· crear_reel, estado_reel, continuar_reel y montar_reel: un REEL por planos hecho en el servidor (el storyboard, el
  video o los clips y el montaje con la voz, el texto, los subtítulos y el logo); sale solo en su publicación aunque
  se cierre la aplicación. La primera llamada trae el guion y el costo y NO crea nada: díselo al usuario y sólo con su
  «sí» repites con confirmado=true. La voz del montaje se confirma aparte (confirmado_voz).
· plan_de_campanas: el plan de campañas de un cliente y un mes (las campañas del ciclo de ventas, su presupuesto,
  públicos, exclusiones y qué pieza va en cada anuncio). Sólo lectura: las campañas se montan en el Ads Manager.
· video_listo («¿Está listo este video?») y extraer_guion_ugc (el guion de un video, adaptado como UGC para grabar).
· deconstruir_video: el desglose objetivo de un video de la galería, toma por toma; crear_reel con video_referencia
  sigue su forma (nunca su marca, sus personas ni su texto).
Antes de decir que no tienes un dato, mira si alguna de estas herramientas lo trae.`;

const NOMBRES_WEB = new Set(HERRAMIENTAS_WEB.map((h) => h.name));

export { catalogoParaDisenar };

function validarMensajes(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return "Falta el historial de mensajes";
  for (const m of messages) {
    if (!m || typeof m !== "object") return "Mensaje inválido";
    if (m.role !== "user" && m.role !== "assistant") return "Rol de mensaje inválido";
    if (typeof m.content !== "string" && !Array.isArray(m.content)) return "Contenido de mensaje inválido";
    if (typeof m.content === "string" && !m.content.trim()) return "Contenido de mensaje vacío";
  }
  return null;
}

/** Las herramientas del navegador, sin nombres que choquen con las del servidor. */
function herramientasDelNavegador(tools) {
  if (!Array.isArray(tools)) return [];
  return tools
    .filter((t) => t && typeof t.name === "string" && t.input_schema && !NOMBRES.has(t.name) && !NOMBRES_REEL.has(t.name))
    .slice(0, 40)
    .map(({ name, description, input_schema }) => ({ name, description, input_schema }));
}

export async function rutaChat(req, env, { acceso, ctx, usuario = null } = {}) {
  const declarado = Number(req.headers.get("content-length") ?? 0);
  if (declarado > MAX_BODY_BYTES) return error("La petición es demasiado grande", 413);

  const body = await cuerpo(req);
  if (!body) return error("JSON inválido");
  const invalido = validarMensajes(body.messages);
  if (invalido) return error(invalido);
  if (sinIADeTexto(env)) return error("El servidor no tiene configurada ninguna llave de IA de texto (Anthropic o Meta)", 503);

  let clienteActual = null;
  if (body.clienteId) {
    clienteActual = await acceso.leerUno("clients", { id: String(body.clienteId) });
    if (!clienteActual) return error("Cliente no encontrado", 404);
  }
  // La conversación en la que va esta vuelta: si quien preguntó se va a mitad, la respuesta se guarda en ella.
  const conversacion = body.conversacionId
    ? await acceso.leerUno("chat_conversaciones", { id: String(body.conversacionId) })
    : null;
  const ia = await prepararIA(env, acceso, { para: "chat" });
  if (ia.bloqueo) return error(ia.bloqueo, 402);
  // Con la persona que firma, el asistente también sabe pedir al Estudio (y queda dicho quién lo pidió).
  const ejecutor = crearEjecutor({
    env, acceso, clienteActual,
    estudio: usuario ? { usuario, por: firma(usuario, req), origen: "asistente" } : null,
    // El reel por planos, como en el MCP: crea encargos (gasta), así que sólo con quien firma.
    mas: usuario ? ({ resolverCliente, buscarPublicacion }) => crearHerramientasReel({ env, acceso, resolverCliente, usuario, buscarPublicacion }) : null,
  });

  const cachear = body.seguido === true;
  const system = [{ type: "text", text: `${INSTRUCCION_SERVIDOR}\n\n${REGLA_RECETAS}` }];
  // Con un cliente abierto, el asistente es además su DIRECTOR CREATIVO: el manual de la agencia (Ajustes), la ficha de
  // diseño, sus herramientas y lo que exige su kit (o que no lo tiene). Va antes del sistema del navegador: no cambia
  // de un mensaje a otro, así que entra en la caché.
  if (clienteActual) {
    const kit = kitDe(clienteActual);
    const [manual, correcciones, mercado] = await Promise.all([
      manualDelEspacio(acceso), correccionesDelCliente(acceso, clienteActual.id), leerMercado(acceso, clienteActual.id).catch(() => null),
    ]);
    system.push({ type: "text", text: [
      instruccionDeDiseno(manual), resumenDelKit({ kit, marca: bloqueDeMarca(kit), vacio: kitVacio(kit) && !kit.logo, cliente: clienteActual.name }),
      bloqueDeEstilos(kit, await hoyDe(acceso)), catalogoParaDisenar(mercado, clienteActual.name), lineaDeCorrecciones(correcciones),
    ].filter(Boolean).join("\n\n") });
  }
  if (typeof body.system === "string" && body.system.trim()) {
    system.push({ type: "text", text: body.system });
  }
  const conCache = (peticion) => ({
    ...peticion,
    cache_control: { type: "ephemeral" },
    system: peticion.system.map((b, i, todos) => (i === todos.length - 1 ? { ...b, cache_control: { type: "ephemeral" } } : b)),
  });
  const tools = [
    ...herramientasDelNavegador(body.tools),
    ...DEFINICIONES,
    ...(usuario ? DEFINICIONES_REEL : []),
    ...(env.AI_CHAT_WEB === "no" ? [] : HERRAMIENTAS_WEB),
  ];
  const base = {
    model: ia.modelo,
    max_tokens: MAX_TOKENS,
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort: ia.esfuerzo },
    system,
    tools,
  };

  const { readable, writable } = new TransformStream();
  const escritor = writable.getWriter();
  const enc = new TextEncoder();
  let conectado = true;
  // El final de esta vuelta («fin» o «error») se GUARDA con el id del turno que manda el navegador (R2, bajo
  // `turnos/<espacio>/`, nunca bajo `clientes/`): si el teléfono se bloqueó o la pestaña quedó atrás y la conexión se
  // cortó, al volver el navegador lo pide (GET /api/ia/chat/turno/<id>) y sigue donde iba en vez de dar error.
  const turnoId = /^[0-9a-f-]{36}$/.test(String(body.turnoId ?? "")) ? String(body.turnoId) : "";
  let finDelTurno = null;
  let guardadoPorServidor = false;
  const emitir = async (obj) => {
    if (obj?.t === "fin" || obj?.t === "error") finDelTurno = obj;
    if (!conectado) return;
    try {
      await escritor.write(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
    } catch {
      // El navegador se fue. El bucle sigue hasta acabar su vuelta: lo
      // que ya pidió a Anthropic se paga igual.
      conectado = false;
    }
  };

  /**
   * Abre la llamada y, si la cuenta rechaza el modelo o la web, ajusta
   * la petición UNA vez por motivo y lo intenta otra vez. El ajuste se
   * queda en `base`: las vueltas siguientes ya salen con él.
   */
  const local = await localDe(acceso);
  const abrirConAjustes = async (peticion) => {
    for (let ajuste = 0; ajuste < 3; ajuste++) {
      try {
        return await abrirFlujo(env, peticion, { local });
      } catch (e) {
        if (esRechazoDeModelo(e) && base.model !== MODELO_SONNET) {
          console.warn(`chat: la cuenta no acepta ${base.model}; se usa ${MODELO_SONNET}`);
          await emitir({ t: "aviso", texto: `${etiquetaModelo(base.model)} no aceptó la petición: responde Sonnet 5` });
          base.model = MODELO_SONNET;
          peticion = { ...peticion, model: MODELO_SONNET };
          continue;
        }
        if (esRechazoDeWeb(e) && base.tools.some((t) => NOMBRES_WEB.has(t.name))) {
          console.warn("chat: la cuenta rechaza la búsqueda web; se quita");
          base.tools = base.tools.filter((t) => !NOMBRES_WEB.has(t.name));
          peticion = { ...peticion, tools: base.tools };
          await emitir({ t: "aviso", texto: "Sin búsqueda en internet: no está activada en la cuenta de Anthropic" });
          continue;
        }
        if (e instanceof RechazoAnthropic) throw new Error(mensajeDeRechazo(e));
        throw e;
      }
    }
    throw new Error("No se pudo generar la respuesta");
  };

  const trabajo = (async () => {
    // Quién va a responder, antes de nada: la etiqueta del panel sale de
    // aquí, así que refleja el modelo real y no sólo el elegido.
    await emitir({ t: "modelo", id: base.model, etiqueta: etiquetaModelo(base.model), esfuerzo: ia.esfuerzo });
    if (ia.aviso) await emitir({ t: "aviso", texto: ia.aviso });
    const mensajes = [...body.messages];
    const nuevos = [];
    // Si quien preguntó cerró la pestaña a mitad, la respuesta la guarda
    // el servidor: el mensaje del usuario ya estaba en el historial y la
    // respuesta, pagada. Sólo cuando no queda nada por hacer en el
    // navegador —si faltaba una herramienta suya, no hay respuesta que
    // guardar—.
    const guardarSiSeFue = async () => {
      if (conectado || !conversacion) return;
      const texto = nuevos
        .filter((x) => x.role === "assistant")
        .flatMap((x) => x.content.filter((b) => b.type === "text").map((b) => b.text))
        .join("").trim();
      if (!texto) return;
      await acceso.insertar("chat_messages", {
        id: uuid(), client_id: conversacion.client_id ?? null, conversacion_id: conversacion.id, role: "assistant", content: texto, created_at: ahora(),
      }).then(() => { guardadoPorServidor = true; }).catch((e) => console.error("chat: no se pudo guardar la respuesta huérfana", e));
    };
    const uso = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    let busquedas = 0;
    const anotar = () => registrarConsumo(acceso, {
      funcion: "asistente",
      modelo: base.model,
      uso: { ...uso, server_tool_use: { web_search_requests: busquedas } },
      clienteId: clienteActual?.id,
    });
    try {
      for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
        const peticion = { ...base, messages: mensajes };
        const res = await abrirConAjustes(cachear || vuelta > 0 ? conCache(peticion) : peticion);
        const m = await leerFlujo(res, async (trozo) => {
          if (trozo.tipo === "servidor") await emitir({ t: "herramienta", texto: describirUso(trozo.nombre, trozo.entrada) });
          else await emitir({ t: trozo.tipo, d: trozo.texto });
        });
        if (m.error) throw new Error(m.error.type === "overloaded_error"
          ? "El asistente está saturado. Inténtalo en unos segundos."
          : "El proveedor de IA cortó la respuesta.");
        for (const k of Object.keys(uso)) uso[k] += Number(m.usage?.[k] ?? 0);
        busquedas += Number(m.usage?.server_tool_use?.web_search_requests ?? 0);

        const asistente = { role: "assistant", content: m.content };
        nuevos.push(asistente);
        mensajes.push(asistente);

        // La búsqueda web larga pausa el turno: se reenvía tal cual y sigue.
        if (m.stop_reason === "pause_turn") continue;

        if (m.stop_reason !== "tool_use") {
          await emitir({ t: "fin", mensajes: nuevos, resultadosServidor: [], stopReason: m.stop_reason, uso, modelo: m.model });
          await anotar();
          await guardarSiSeFue();
          return;
        }

        const usos = m.content.filter((b) => b.type === "tool_use");
        const resultados = [];
        for (const b of usos.filter((u) => ejecutor.esDelServidor(u.name))) {
          await emitir({ t: "herramienta", texto: describirUso(b.name, b.input) });
          // El CANDADO de la marca (worker/lib/marca/candado.js): quien no aprueba la marca, propone.
          if (usuario && pideCandado(b.name, b.input) && !apruebaMarca(usuario)) {
            const texto = await proponer(env, acceso, usuario, { nombre: b.name, argumentos: b.input, cliente: clienteActual ?? null });
            resultados.push({ type: "tool_result", tool_use_id: b.id, content: texto });
            continue;
          }
          resultados.push(await ejecutor.ejecutar(b));
        }
        if (resultados.length === usos.length) {
          const respuesta = { role: "user", content: resultados };
          nuevos.push(respuesta);
          mensajes.push(respuesta);
          continue;
        }
        // Hay herramientas del navegador: él las ejecuta y junta sus
        // resultados con éstos en UN mismo mensaje, como exige la API.
        await emitir({ t: "fin", mensajes: nuevos, resultadosServidor: resultados, stopReason: "tool_use", uso, modelo: m.model });
        await anotar();
        return;
      }
      await emitir({ t: "fin", mensajes: nuevos, resultadosServidor: [], stopReason: "limite", uso });
      await anotar();
    } catch (e) {
      console.error("chat:", e);
      await emitir({ t: "error", mensaje: e?.message || "No se pudo generar la respuesta" });
    } finally {
      if (turnoId && finDelTurno && env.MEDIA) {
        await env.MEDIA.put(claveDeTurno(acceso.ownerId, turnoId), JSON.stringify({ evento: finDelTurno, guardado: guardadoPorServidor }), {
          httpMetadata: { contentType: "application/json" },
        }).catch((e) => console.error("chat: no se pudo guardar el turno", e));
      }
      try { await escritor.close(); } catch { /* ya cerrado */ }
    }
  })();
  ctx?.waitUntil?.(trabajo);

  return new Response(readable, {
    status: 200,
    headers: { ...CABECERAS_API, "Content-Type": "text/event-stream; charset=utf-8" },
  });
}

const claveDeTurno = (ownerId, turnoId) => `turnos/${ownerId}/${turnoId}.json`;

/**
 * GET /api/ia/chat/turno/<id>: el final de una vuelta del asistente que el navegador no llegó a recibir (se cortó la
 * conexión). 404 `{ pendiente: true }` mientras no esté (el servidor puede seguir trabajando); una vez leído se borra.
 * Sólo los del espacio de quien pregunta: la clave lleva el espacio.
 */
export async function rutaTurnoChat(req, env, { acceso, partes }) {
  const id = String(partes[3] ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id) || !env.MEDIA) return noEncontrado("Turno");
  const clave = claveDeTurno(acceso.ownerId, id);
  const obj = await env.MEDIA.get(clave);
  if (!obj) return json({ pendiente: true }, 404);
  const datos = await obj.json().catch(() => null);
  await env.MEDIA.delete(clave).catch(() => {});
  return datos ? json(datos) : noEncontrado("Turno");
}

// ============================================================
// El resumen de las conversaciones largas
//
// El historial ya no se corta en los últimos 50 mensajes, que era
// perder lo de hace dos semanas sin que nadie lo decidiera. Cuando pasa
// de UMBRAL mensajes sin resumir, lo más viejo se pliega en un resumen
// —que se guarda, y se actualiza encima del anterior— y al modelo le
// llegan el resumen más los mensajes recientes enteros.
// ============================================================

const UMBRAL = 60;
const RECIENTES = 20;

export async function rutaResumenChat(req, env, { acceso, metodo }) {
  const url = new URL(req.url);
  // Un resumen por CONVERSACIÓN: cada tema se pliega por su lado.
  const conversacionId = metodo === "GET" ? url.searchParams.get("conversacion") : (await cuerpo(req))?.conversacionId;
  if (!conversacionId) return error("Falta la conversación");
  const conversacion = await acceso.leerUno("chat_conversaciones", { id: String(conversacionId) });
  if (!conversacion) return error("Conversación no encontrada", 404);
  const clienteId = conversacion.client_id ?? null;

  const actual = await acceso.leerUno("chat_resumenes", { id: conversacion.id });
  if (metodo === "GET") return json({ resumen: actual?.content ?? "", hasta: actual?.hasta ?? null });
  if (metodo !== "POST") return error(`Método ${metodo} no permitido aquí`, 405);
  if (sinIADeTexto(env)) return error("El servidor no tiene configurada ninguna llave de IA de texto (Anthropic o Meta)", 503);

  const todos = await acceso.leer("chat_messages", { conversacion_id: conversacion.id }, "created_at asc");
  const sinResumir = actual?.hasta ? todos.filter((m) => m.created_at > actual.hasta) : todos;
  if (sinResumir.length <= UMBRAL) return json({ resumen: actual?.content ?? "", hasta: actual?.hasta ?? null });

  const aPlegar = sinResumir.slice(0, sinResumir.length - RECIENTES);
  const transcripcion = aPlegar
    .map((m) => `${m.role === "user" ? "USUARIO" : "ASISTENTE"}: ${m.content}`)
    .join("\n\n");

  const ia = await prepararIA(env, acceso, { funcion: "resumen del chat" });
  if (ia.bloqueo) return error(ia.bloqueo, 402);
  const peticion = {
      model: ia.modelo,
      max_tokens: 24000,
      thinking: { type: "adaptive" },
      output_config: { effort: ia.esfuerzo },
      system:
        "Resumes conversaciones entre una agencia de marketing y su asistente de contenido. " +
        "El resumen sustituye a los mensajes: conserva decisiones, preferencias del cliente, " +
        "textos aprobados o rechazados y por qué, datos concretos (fechas, precios, nombres) y " +
        "tareas pendientes. Omite saludos y lo que ya no importa. En español, en viñetas.",
      messages: [{
        role: "user",
        content:
          `${actual?.content ? `RESUMEN ANTERIOR:\n${actual.content}\n\n` : ""}` +
          `CONVERSACIÓN A AÑADIR:\n${transcripcion}\n\nDevuelve el resumen actualizado completo.`,
      }],
  };
  let m;
  try {
    const local = await localDe(acceso);
    m = await leerFlujo(await abrirFlujo(env, peticion, { local }).catch((e) => {
      if (esRechazoDeModelo(e) && peticion.model !== MODELO_SONNET) {
        peticion.model = MODELO_SONNET;
        return abrirFlujo(env, peticion, { local });
      }
      throw e;
    }));
  } catch (e) {
    return error(`No se pudo resumir la conversación: ${mensajeDeRechazo(e)}`, 502, e);
  }
  await registrarConsumo(acceso, { funcion: "resumen del chat", modelo: peticion.model, uso: m.usage, clienteId });
  const resumen = textoDe(m).trim();
  if (!resumen) return error("El resumen salió vacío", 502);

  const hasta = aPlegar[aPlegar.length - 1].created_at;
  await acceso.guardar("chat_resumenes", {
    id: conversacion.id, client_id: clienteId, conversacion_id: conversacion.id, content: resumen, hasta,
    created_at: actual?.created_at ?? ahora(), updated_at: ahora(),
  });
  return json({ resumen, hasta });
}
