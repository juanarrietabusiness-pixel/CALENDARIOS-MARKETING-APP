// ============================================================
// Conectar Claude: el servidor MCP y su OAuth
//
// Se añade UNA vez en claude.ai → Ajustes → Conectores → «Añadir conector
// personalizado» con la dirección `https://<la app>/mcp`, y funciona en
// Claude web, escritorio, móvil y Claude Code.
//
// FUERA DE /api (el Worker los atiende antes que los estáticos, ver
// `run_worker_first` en wrangler.jsonc):
//   GET  /.well-known/oauth-protected-resource   Quién autoriza este recurso
//   GET  /.well-known/oauth-authorization-server Dónde se registra, autoriza y canjea
//   POST /oauth/register                         Registro dinámico (RFC 7591)
//   POST /oauth/token                            Código → tokens; renovar
//   POST /mcp                                    JSON-RPC de MCP (Bearer)
//
// CON SESIÓN, en /api/mcp (la pantalla de permiso es la de la app):
//   GET    /api/mcp/cliente?client_id=…&redirect_uri=…  Qué pide permiso
//   POST   /api/mcp/autorizar                           Dar permiso → a dónde volver
//   GET    /api/mcp/conexiones                          Quién está conectado
//   DELETE /api/mcp/conexiones/:id                      Desconectar
//
// La pantalla de permiso es `/conectar-claude` (la SPA): así se entra con
// la sesión de siempre, y si no la hay, la propia pantalla de acceso.
// ============================================================

import { json, error, cuerpo, noEncontrado, sinContenido, CABECERAS_API } from "../lib/respuesta.js";
import { crearAcceso } from "../lib/acceso.js";
import {
  contarIntentos, direccionDe, registrarClienteMCP, clienteMCP, crearCodigoMCP, canjearCodigoMCP, renovarTokenMCP, usuarioDeTokenMCP,
} from "../lib/sesion.js";
import { HERRAMIENTAS_MCP, crearHerramientasMCP } from "../lib/mcp.js";
import { REGLA_RECETAS } from "../../src/lib/recetas.js";
import { URI_VISTA, MIME_VISTA, conMetaDeVista, conEnlace, metaDeVista } from "../lib/mcpVista/modelo.js";
import { PAGINA_VISTA } from "../lib/mcpVista/pagina.generada.js";
import { CON_PREVIA, pideCandado, proponer, aplicaDirecto } from "../lib/marca/candado.js";
import { pideCodigo, conCodigoManual, comprobarCodigo, textoDePuerta } from "../lib/marca/manual.js";
import { METODO_DE_HERRAMIENTA } from "../lib/marca/metodos.js";
import { herramientaApagada, funcionApagada, funcionDeHerramienta, textoApagada, TEXTO_SUSPENDIDA } from "../../src/lib/funcionesPlataforma.js";
import { empresaDelEspacio, alDiaDelMetodo } from "../lib/plataforma.js";
import { NOMBRES_CATALOGO, usaCatalogo } from "../lib/herramientasCatalogo.js";
import { gastoDelMes, hoyDe, leerConfigIA, situacionPresupuesto, zonaDe } from "../lib/configIA.js";
import { enNegocio, esCorta, herramientasNegocio, llamarCorta } from "../lib/mcpNegocio.js";
import { leerPrimerosPasos } from "../lib/primerosPasos.js";
import { sumarDias } from "../../src/lib/agenda.js";
import { NOMBRES_DIA } from "../../src/lib/meses.js";
import { herramientasParaEmpresa, instruccionesNegocio, resultadoParaEmpresa, tratoDeEmpresa } from "../lib/mcpEmpresa.js";
import { ZONA_POR_DEFECTO, nombreDeZona } from "../../src/lib/zona.js";

const VERSIONES = ["2025-06-18", "2025-03-26", "2024-11-05"];
// El MÉTODO de la agencia (el curso de campañas: estudio de mercado, ángulos, formas de gancho, lenguaje del cliente, regla del
// anuncio, número mágico, plan de campañas) vive en el CÓDIGO del calendario y sólo se aplica si el trabajo pasa por sus
// herramientas. Sin esto, Claude escribía los textos a pelo y los guardaba con crear_publicacion: el calendario los guardaba tal cual.
const METODO = "EL MÉTODO DE LA AGENCIA VIVE EN EL CALENDARIO: no lo reinventes ni uses calculadoras o métodos de otros skills para sus clientes. "
  + "ANTES DE CREAR, CAMBIAR, SUBIR O PROGRAMAR CONTENIDO DE UN CLIENTE: manual_de_pieza (cliente y tipo de pieza). Da su marca, sus pautas, la temporada, el ESTILO que toca (escogido por el calendario, con ejemplos) y el código que piden las herramientas que escriben (codigo_manual). Sigue ese estilo sin que te lo pidan; si no hay, pregunta (o, si quiere que le propongas la imagen de la marca, proponer_estilo_visual). Los cambios de la marca (voz, léxico, identidad, estilos, notas del cerebro) quedan PROPUESTOS para que los apruebe quien lleva la agencia: dilo así. "
  + "PIENSAS Y ESCRIBES TÚ: la agencia trabaja contigo por su membresía de Claude y no quiere que el calendario piense por ti. "
  + "TEXTOS de un cliente (ideas, texto de la pieza, captions, guiones, hashtags): por defecto los escribes TÚ. Pide ficha_de_textos (el método del calendario: lo que el código ya decidió para cada pieza, el estudio, el lenguaje del cliente, la regla del anuncio), síguela al pie de la letra y guarda cada campo con editar_publicacion (con forma_gancho y angulo); lo que guardes vuelve con los AVISOS del calendario: corrígelos. escribir_textos (el motor del calendario escribe solo) sólo si la persona te lo pide. No escribas textos sueltos con crear_publicacion. "
  + "Un MES: la estrategia la propones tú con lo que lees (manual_de_pieza con pieza estrategia da su método y su código) y la guardas con estrategia_del_mes (guardar; proponer sólo si la persona lo pide) → preparar_mes → ficha_de_textos con cliente y mes y guardar con editar_publicacion (repite hasta que no queden) → revisar_mes → cada pieza la creas TÚ con código (receta crear-con-claude), una de muestra primero → con el sí a la muestra, todas en su día del calendario → enlace_de_revision, para que la agencia lo revise antes que el cliente. "
  + "CREAS TÚ, CON CÓDIGO, TODO (decisión de la agencia): videos animados, reels, carruseles, posts, historias y anuncios de un cliente los produces tú en tu computadora con la receta crear-con-claude: escenas o láminas armadas con código, las fotos de producto, los empaques y los logos OFICIALES de la galería compuestos tal cual (una foto mala de producto se puede regenerar sólo si queda idéntica; con duda, no sale), las letras y colores de su estilo, la voz y la música de la marca (si el cliente ya tiene su voz definida, el sí para usarla en sus videos está dado), revisado cuadro a cuadro; lo subes con subir_a_galeria y lo pones con poner_en_publicacion. El ESTILO del manual dice cómo se VE, no con qué motor: aunque nombre el director o el motor del calendario, lo igualas con código. Los motores del calendario (disenar_piezas, el director, crear_video, video_con_cancion) van SÓLO si la persona los pide. Si no puedes ejecutar código o tu red no llega al calendario, DILO y explica qué hay que activar: no bajes a ellos sin su sí. "
  + "Un POST SOLO del feed sale como video quieto de 10 segundos, del mismo tamaño y con música (publicar_con_musica o tu ffmpeg); las HISTORIAS se diseñan aparte, no se repite el feed; todo video lleva portada nítida. "
  + "DISEÑAR: la ficha de cada pieza la escribes TÚ con guia_de_diseno (el manual del director creativo, el kit y el catálogo) y la armas con código; mandar sólo la idea al director del calendario, sólo si la persona lo pide. "
  + "Antes de escribir de un cliente, ver_estudio_mercado (precios exactos, 7 maletas, ángulos). Las notas «Lenguaje del cliente», «Saber del rubro» y «Voz UGC», con proponer_nota_cerebro; recordar algo, con guardar_en_cerebro y siempre tras el sí de la persona. "
  + "CORREGIR o reemplazar lo guardado: ficha_del_cliente, kit_de_marca, plantilla_de_diseno, corregir_catalogo y corregir_estudio_mercado (borrador); lo de antes vuelve con recuperar_version. "
  + "Presupuesto, número mágico, cuánto pagar por resultado o si una campaña pierde dinero: numeros_del_negocio, plan_de_campanas y revisar_campanas (dice también por qué ganó el mejor anuncio y qué duda del cliente responde: cuéntaselo); los textos de los anuncios del plan, escribir_textos_anuncios; cambiar el plan, ajustar_plan_campanas. "
  + "El Ads Manager de un cliente: ver_anuncios (el árbol con los ids), pausar_anuncios, activar_anuncios y cambiar_presupuesto_anuncios; CREAR una campaña, entera por aquí: manual_de_pieza con pieza campana (su método y su código) → plan_a_borrador_anuncios → editar_borrador_anuncios (lo que falte, buscar_para_anuncios y subir_piezas) → revisar_borrador_anuncios → crear_campana_anuncios EN PAUSA; un anuncio nuevo o en lugar de otro, agregar_anuncio. Lo que gasta dinero (encender, presupuesto, lanzar) NUNCA con confirmado: true sin el sí de la persona a lo que se le enseñó. "
  + "Para que la AGENCIA revise el mes antes, enlace_de_revision (lo crea; no cuenta como respuesta del cliente). Para mandárselo al cliente, enlace_del_cliente da el enlace de aprobación y el mismo mensaje de «Enviar al cliente» (nunca crea ni cambia el enlace); ver_avisos es la campana de quien conecta, ver_bandeja lo que espera respuesta en la Bandeja de un cliente y ver_informes sus informes con su enlace. El perfil de Instagram de un cliente o prospecto: ver_auditorias (las hechas) y auditar_perfil (una nueva; gasta créditos). "
  + "Lo que pida confirmado: true, enséñaselo antes a la persona y sólo con su sí. ";
const INSTRUCCIONES = `Herramientas de la agencia Juancito Ads: sus clientes, sus calendarios de contenido, la cola de publicación en Instagram, Facebook y TikTok, las tareas, el banco de ideas y los resultados. Consulta antes de escribir (listar_clientes, ver_calendario) y confirma con la persona antes de borrar o cancelar. Las horas son de Panamá. ${METODO}Para DISEÑAR piezas de un cliente, lee antes guia_de_diseno. El SONIDO de un video animado: no oyes, así que no calcules segundos ni volúmenes; los efectos se anclan a lo que pasa en el video (efectos_sonido para escoger, sonido_video con «colocados» para ponerlos) y se comprueban MIDIENDO con escuchar_video antes de renderizar; los momentos que te dé, que los escuche la persona. EDITAR UN VIDEO GRABADO (clips de una persona: «edita este video de…») va por la receta editar-video-grabado (con guia_de_edicion y kit_edicion): no lo montes con crear_video, que es el montaje rápido (montaje-ugc) sólo si la persona lo pide. ${REGLA_RECETAS}`;

/**
 * Las instrucciones para el Claude de una EMPRESA de la plataforma (0089): el mismo método, palabra por palabra, pero
 * sin decirle que trabaja para la agencia Juancito Ads. Quien aprueba la marca es quien fundó su espacio. Pura.
 */
export function instruccionesPara(empresa, zona = ZONA_POR_DEFECTO, { modo = "completo", origen = "", marcas = [], apagada, directo = false } = {}) {
  // La zona horaria del espacio (0093): Panamá —la agencia y lo de siempre— deja el texto tal cual.
  const base = zona && zona !== ZONA_POR_DEFECTO
    ? INSTRUCCIONES.replace("Las horas son de Panamá.", `Las horas son de ${nombreDeZona(zona)} (zona ${zona}): las del calendario, la programación y las tareas.`)
    : INSTRUCCIONES;
  if (!empresa) return base;
  if (modo === "negocio") return instruccionesNegocio({ empresa, zona, origen, marcas, apagada, directo });
  return base
    .replace("Herramientas de la agencia Juancito Ads: sus clientes,", `Herramientas del calendario de contenido de ${empresa} (la plataforma de Juancito Ads): sus clientes (sus marcas),`)
    .replace("EL MÉTODO DE LA AGENCIA VIVE EN EL CALENDARIO", "EL MÉTODO DE JUANCITO ADS VIVE EN EL CALENDARIO")
    .replace("para que los apruebe quien lleva la agencia", "para que los apruebe quien administra este espacio")
    .replace("la agencia trabaja contigo por su membresía de Claude", "la empresa trabaja contigo por su membresía de Claude")
    + (directo ? " En esta cuenta trabaja una sola persona: lo que guardas de la marca queda aplicado, sin otra aprobación. " : "")
    + (origen ? ` ${tratoDeEmpresa({ origen, marcas })}` : "");
}

// Claude (y cualquier cliente MCP) llama desde otro origen, con Bearer:
// sin cookies, así que abrir CORS no expone ninguna sesión.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};
const conCors = (datos, estado = 200, extra = {}) => json(datos, estado, { ...CORS, ...extra });
const errorOAuth = (codigo, descripcion, estado = 400) => conCors({ error: codigo, error_description: descripcion }, estado);

const origenDe = (req) => new URL(req.url).origin;

/** Los metadatos que Claude lee para saber cómo conectarse. */
function metadatos(req) {
  const o = origenDe(req);
  return {
    recurso: { resource: `${o}/mcp`, authorization_servers: [o], bearer_methods_supported: ["header"], resource_name: "Juancito Ads" },
    servidor: {
      issuer: o,
      authorization_endpoint: `${o}/conectar-claude`,
      token_endpoint: `${o}/oauth/token`,
      registration_endpoint: `${o}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["calendario"],
    },
  };
}

async function leerFormulario(req) {
  const tipo = req.headers.get("content-type") ?? "";
  if (tipo.includes("application/json")) return (await cuerpo(req)) ?? {};
  try { return Object.fromEntries(new URLSearchParams(await req.text())); } catch { return {}; }
}

// ------------------------------------------------------------
// Lo que va sin sesión (fuera de /api)
// ------------------------------------------------------------

/** Devuelve la respuesta si la ruta es suya, o null para que siga el resto del Worker. */
export async function rutasMCPPublicas(req, env) {
  const { pathname: ruta } = new URL(req.url);
  const metodo = req.method;
  const esSuya = ruta === "/mcp" || ruta.startsWith("/.well-known/oauth-") || ruta.startsWith("/oauth/");
  if (!esSuya) return null;
  if (metodo === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });

  if (ruta.startsWith("/.well-known/oauth-protected-resource") && metodo === "GET") return conCors(metadatos(req).recurso);
  if (ruta.startsWith("/.well-known/oauth-authorization-server") && metodo === "GET") return conCors(metadatos(req).servidor);

  if (ruta === "/oauth/register" && metodo === "POST") {
    // Alto a propósito: los Claudes de mucha gente llegan desde las mismas direcciones de claude.ai.
    if ((await contarIntentos(env.DB, [[`registro-mcp:${direccionDe(req)}`, 60]], 60)).pasado) {
      return conCors({ error: "temporarily_unavailable", error_description: "Demasiados registros seguidos. Espera un rato." }, 429);
    }
    const b = (await cuerpo(req)) ?? {};
    const c = await registrarClienteMCP(env.DB, { nombre: b.client_name ?? "", redirectUris: b.redirect_uris });
    if (!c) return errorOAuth("invalid_redirect_uri", "Las direcciones de vuelta tienen que ser https (o http en la propia máquina).");
    return conCors({
      client_id: c.id, client_name: c.nombre, redirect_uris: c.redirectUris,
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(Date.now() / 1000),
    }, 201);
  }

  if (ruta === "/oauth/token" && metodo === "POST") {
    const b = await leerFormulario(req);
    if (b.grant_type === "authorization_code") {
      const t = await canjearCodigoMCP(env.DB, { codigo: b.code, clienteId: b.client_id, redirectUri: b.redirect_uri, verificador: b.code_verifier });
      return t ? conCors({ ...t, scope: "calendario" }, 200, { "Cache-Control": "no-store" }) : errorOAuth("invalid_grant", "El código no vale, caducó o ya se usó.");
    }
    if (b.grant_type === "refresh_token") {
      const t = await renovarTokenMCP(env.DB, { renovacion: b.refresh_token, clienteId: b.client_id });
      return t ? conCors({ ...t, scope: "calendario" }, 200, { "Cache-Control": "no-store" }) : errorOAuth("invalid_grant", "La conexión caducó o se desconectó: vuelve a conectar.");
    }
    return errorOAuth("unsupported_grant_type", "Sólo authorization_code y refresh_token.");
  }

  if (ruta === "/mcp") return servidorMCP(req, env);
  return conCors({ error: "Ruta no encontrada" }, 404);
}

/** Sin token (o caducado): 401 con dónde está la información para conectarse. */
function sinAutorizar(req) {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: "Conecta Claude con tu cuenta de Juancito Ads." }), {
    status: 401,
    headers: {
      ...CABECERAS_API, ...CORS,
      "WWW-Authenticate": `Bearer resource_metadata="${origenDe(req)}/.well-known/oauth-protected-resource"`,
    },
  });
}

// ------------------------------------------------------------
// La vista previa en el chat (MCP Apps): un recurso `ui://` que claude.ai pinta junto al resultado de las herramientas
// que lo nombran (worker/lib/mcpVista/). Las imágenes le llegan por el chat; los audios y videos, por su dirección
// firmada en ESTE origen, el único que declara su política de contenido (`metaDeVista`).
// ------------------------------------------------------------

/** Las herramientas como las ve un cliente MCP: las de imagen con su vista, las de la vista escondidas al modelo. */
export const HERRAMIENTAS_CON_VISTA = Object.freeze(HERRAMIENTAS_MCP.map(conCodigoManual).map(conMetaDeVista));

const RECURSO_VISTA = Object.freeze({
  uri: URI_VISTA,
  name: "vista-previa",
  title: "Vista previa de Juancito Ads",
  description: "Las piezas del Estudio (y los cuadros del video animado) dentro del chat, al día mientras se crean; y las voces, la música y los videos, para oírlos y verlos ahí mismo.",
  mimeType: MIME_VISTA,
});

const rpc = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

const conTexto = (text, isError = true) => ({ content: [{ type: "text", text }], ...(isError ? { isError } : {}) });

/**
 * UNA herramienta de siempre, con TODAS sus comprobaciones: lo apagado, la suspensión, el sólo lectura, el candado de la
 * marca y la puerta del manual. Por aquí pasan las llamadas directas y las que hace el conector corto por dentro.
 * `sinCodigo`: en el conector corto, escribir textos o mover de día no pide el código del manual (las piezas, sí), y un
 * código no caduca por un cambio menor de la marca mientras se trabaja.
 */
async function ejecutarHerramienta({ env, acceso, usuario, herramientas }, nombre, args, { corto = false } = {}) {
  const herramienta = HERRAMIENTAS_MCP.find((h) => h.name === nombre);
  if (herramientaApagada(usuario.apagadas, nombre)) return conTexto(textoApagada(funcionDeHerramienta(nombre)));
  if (usuario.suspendida && !herramienta.annotations?.readOnlyHint) return conTexto(TEXTO_SUSPENDIDA);
  // Sólo lectura: Claude puede consultar por esa persona, no escribir.
  if (usuario.soloLectura && !herramienta.annotations?.readOnlyHint) return conTexto("Tu papel es de sólo lectura: puedo consultar, pero no cambiar nada.");
  // El CANDADO de la marca (worker/lib/marca/candado.js): lo que cambiaría la marca no se hace, se PROPONE, y lo
  // aprueba quien lleva la agencia en la pantalla. Vale para todo Claude, también el de quien aprueba.
  if (pideCandado(nombre, args) && !(await aplicaDirecto(acceso, usuario))) {
    const cliente = await herramientas.clienteDe(args);
    let detalle = "";
    if (CON_PREVIA.has(nombre)) {
      // Con un dato que no vale no se propone nada: lo sabe Claude ahora, no quien aprueba después.
      const previa = await herramientas.llamar(nombre, { ...args, confirmado: false });
      if (previa.isError) return previa;
      detalle = previa.content.map((b) => b.text ?? "").join("\n").split("\n").filter((l) => l.startsWith("· ")).map((l) => l.slice(2)).join("; ");
    }
    return conTexto(await proponer(env, acceso, usuario, { nombre, argumentos: args, cliente, detalle }), false);
  }
  // La PUERTA del manual (worker/lib/marca/manual.js): lo que escribe contenido pide el código de manual_de_pieza.
  if (pideCodigo(herramienta, args) && !(corto && SIN_CODIGO.has(nombre))) {
    const cliente = await herramientas.clienteDe(args);
    const r = await comprobarCodigo(env, acceso, args.codigo_manual, { clienteId: cliente?.id ?? null, tolerante: corto, metodo: METODO_DE_HERRAMIENTA[nombre] });
    if (!r.ok) return conTexto(textoDePuerta(nombre, r.motivo));
  }
  const entrada = args && typeof args === "object" && "codigo_manual" in args ? Object.fromEntries(Object.entries(args).filter(([k]) => k !== "codigo_manual")) : args;
  return herramientas.llamar(nombre, entrada);
}

/** En el conector corto, lo que no crea ni sube piezas: el método ya viene en metodo_de_textos. */
const SIN_CODIGO = new Set([
  "guardar_textos", "crear_publicacion", "editar_publicacion", "mover_publicacion", "eliminar_publicacion", "preparar_mes",
  "programar_publicacion", "programar_lo_aprobado",
]);

/** Lo que necesita una herramienta corta (worker/lib/mcpNegocio.js). Lo caro se lee sólo si lo pide. */
async function contextoCorto({ env, acceso, usuario, herramientas, origen }) {
  const marcas = await acceso.leerColumnas("clients", ["id", "name"], {}, "created_at asc", 50);
  const fecha = await hoyDe(acceso);
  return {
    marcas, origen,
    hoy: { fecha, enSiete: sumarDias(fecha, 6), dia: `${NOMBRES_DIA[new Date(`${fecha}T12:00:00Z`).getUTCDay()]} ${fecha}` },
    ej: (nombre, args) => ejecutarHerramienta({ env, acceso, usuario, herramientas }, nombre, args, { corto: true }),
    estadoDe: async (id) => {
      const c = await acceso.leerUno("clients", { id });
      return c ? (await leerPrimerosPasos(acceso, c)).estado : null;
    },
    ver: (postId) => herramientas.dondeEsta(postId),
    creditos: async () => {
      const s = situacionPresupuesto(await leerConfigIA(acceso), await gastoDelMes(acceso));
      if (!s.dePlataforma) return "";
      return s.estado === "agotado" ? "CRÉDITOS DE IA: se acabaron este mes. Lo que hagas TÚ (textos, piezas con código) no gasta."
        : `CRÉDITOS DE IA: va por el ${Math.round(s.porcentaje)} % de los de este mes. Lo que hagas TÚ (textos, piezas con código) no gasta.`;
    },
  };
}

async function servidorMCP(req, env) {
  // Sin flujo SSE del servidor: cada petición tiene su respuesta JSON.
  if (req.method === "GET") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });

  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1]?.trim();
  const usuario = await usuarioDeTokenMCP(env.DB, bearer);
  if (!usuario) return sinAutorizar(req);

  const mensaje = await cuerpo(req);
  if (!mensaje || typeof mensaje !== "object") return conCors(rpcError(null, -32700, "JSON no válido"), 400);
  const lote = Array.isArray(mensaje) ? mensaje : [mensaje];
  const acceso = crearAcceso(env.DB, usuario.ownerId, { clientes: usuario.clientes });
  const herramientas = crearHerramientasMCP({ env, acceso, usuario, origen: origenDe(req) });

  const respuestas = [];
  for (const m of lote) {
    // Una notificación (sin id) no lleva respuesta.
    if (m?.id === undefined || m?.id === null) continue;
    switch (m.method) {
      case "initialize": {
        const pedida = m.params?.protocolVersion;
        // Una empresa que sólo trabaja con su Claude también recibe al día el método de la agencia (0093).
        await alDiaDelMetodo(env.DB, usuario.ownerId);
        respuestas.push(rpc(m.id, {
          protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[0],
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: "juancito-ads", title: "Juancito Ads", version: "1.0.0" },
          // Una empresa de la plataforma: el mismo método, con su nombre (la agencia, las de siempre).
          instructions: instruccionesPara(await empresaDelEspacio(env.DB, usuario.ownerId), await zonaDe(acceso), usuario.empresa ? {
            modo: usuario.empresa.modo, origen: origenDe(req), marcas: await acceso.leerColumnas("clients", ["id", "name"], {}, "created_at asc", 20),
            apagada: (f) => funcionApagada(usuario.apagadas, f), directo: await aplicaDirecto(acceso, usuario),
          } : {}),
        }));
        break;
      }
      case "ping":
        respuestas.push(rpc(m.id, {}));
        break;
      case "tools/list":
        // Lo que la plataforma le apagó a esta empresa (0092) ni aparece: su Claude no lo ofrece.
        // Y el catálogo de la plataforma (0100) sólo lo ve quien la lleva.
        respuestas.push(rpc(m.id, { tools: enNegocio(usuario) ? herramientasNegocio(usuario, HERRAMIENTAS_CON_VISTA) : herramientasParaEmpresa(usuario, HERRAMIENTAS_CON_VISTA.filter((h) => !(usuario.apagadas && herramientaApagada(usuario.apagadas, h.name)) && (usaCatalogo(usuario) || !NOMBRES_CATALOGO.has(h.name)))) }));
        break;
      case "resources/list":
        respuestas.push(rpc(m.id, { resources: [{ ...RECURSO_VISTA, _meta: metaDeVista(origenDe(req)) }] }));
        break;
      case "resources/templates/list":
        respuestas.push(rpc(m.id, { resourceTemplates: [] }));
        break;
      case "resources/read":
        if (m.params?.uri !== URI_VISTA) {
          respuestas.push(rpcError(m.id, -32002, `No existe el recurso ${m.params?.uri ?? ""}`));
          break;
        }
        respuestas.push(rpc(m.id, { contents: [{ uri: URI_VISTA, mimeType: MIME_VISTA, text: PAGINA_VISTA, _meta: metaDeVista(origenDe(req)) }] }));
        break;
      case "tools/call": {
        const nombre = m.params?.name;
        const corta = enNegocio(usuario) && esCorta(nombre);
        if (!corta && !HERRAMIENTAS_MCP.some((h) => h.name === nombre)) {
          respuestas.push(rpcError(m.id, -32602, `Herramienta desconocida: ${nombre}`));
          break;
        }
        const args = m.params?.arguments ?? {};
        const r = corta
          ? await llamarCorta(nombre, args, await contextoCorto({ env, acceso, usuario, herramientas, origen: origenDe(req) }))
          : await ejecutarHerramienta({ env, acceso, usuario, herramientas }, nombre, args);
        // La vista sabe abrir el Estudio del cliente en ESTA aplicación (la dirección del conector), y los audios y
        // videos llevan su dirección firmada completa (en la vista y en el texto que lee Claude).
        respuestas.push(rpc(m.id, conEnlace(resultadoParaEmpresa(usuario, r), origenDe(req))));
        break;
      }
      default:
        respuestas.push(rpcError(m.id, -32601, `Método no disponible: ${m.method}`));
    }
  }
  if (!respuestas.length) return new Response(null, { status: 202, headers: CORS });
  return conCors(Array.isArray(mensaje) ? respuestas : respuestas[0]);
}

// ------------------------------------------------------------
// Con sesión: la pantalla de permiso y las conexiones
// ------------------------------------------------------------

export async function rutasMCP(req, env, { acceso, usuario, partes, metodo }) {
  const [, seccion, id] = partes;
  const url = new URL(req.url);

  if (seccion === "cliente" && metodo === "GET") {
    const c = await clienteMCP(env.DB, url.searchParams.get("client_id"));
    if (!c) return noEncontrado("Aplicación");
    const vuelta = url.searchParams.get("redirect_uri") ?? "";
    if (!c.redirectUris.includes(vuelta)) return error("La dirección de vuelta no es la que registró esta aplicación.", 400);
    return json({ nombre: c.nombre || "Claude", vuelta: new URL(vuelta).host, espacio: usuario.nombre });
  }

  if (seccion === "autorizar" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    const c = await clienteMCP(env.DB, b.clientId);
    if (!c) return noEncontrado("Aplicación");
    if (!c.redirectUris.includes(b.redirectUri)) return error("La dirección de vuelta no es la que registró esta aplicación.", 400);
    if (b.metodo !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(String(b.reto ?? ""))) return error("Falta el reto PKCE (S256).", 400);
    const destino = new URL(b.redirectUri);
    if (b.permitir === false) {
      destino.searchParams.set("error", "access_denied");
    } else {
      destino.searchParams.set("code", await crearCodigoMCP(env.DB, { clienteId: c.id, usuario, redirectUri: b.redirectUri, reto: b.reto }));
    }
    if (b.state) destino.searchParams.set("state", String(b.state));
    return json({ redirect: destino.toString() });
  }

  if (seccion === "conexiones" && !id && metodo === "GET") {
    const tokens = await acceso.leer("mcp_tokens", {}, "created_at desc");
    const salida = [];
    for (const t of tokens) {
      const c = await clienteMCP(env.DB, t.cliente_id);
      salida.push({ id: t.id, nombre: c?.nombre || "Claude", persona: t.user_id === usuario.id ? "tú" : "otra persona del equipo", desde: t.created_at, usado: t.usado_at });
    }
    return json(salida);
  }

  if (seccion === "conexiones" && id && metodo === "DELETE") {
    const n = await acceso.borrar("mcp_tokens", { id });
    return n ? sinContenido() : noEncontrado("Conexión");
  }

  return noEncontrado("Ruta");
}
