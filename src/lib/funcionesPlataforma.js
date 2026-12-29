// ============================================================
// Las FUNCIONES y los MOTORES que la plataforma le apaga a una empresa (0092)
//
// PURO, y lo importan los dos lados: el Worker (para negarse y para esconder las herramientas del MCP) y la pantalla
// (para no enseñar lo apagado). Sin el catálogo del Estudio a propósito: pesa, y esto lo lee también la carga inicial.
//
// Lo apagado se guarda como LISTA DE LO QUE NO TIENE: un espacio sin fila (la agencia, y todo lo de antes) lo tiene
// todo, y una función nueva nace encendida para todos sin migrar nada.
// ============================================================

/** Las funciones que se pueden apagar, con el texto de la pantalla. El orden es el de la pantalla. */
export const FUNCIONES_PLAN = Object.freeze([
  { id: "video", nombre: "Video con IA", detalle: "Clips con IA, reels por planos, video animado, mejorar y editar videos grabados." },
  { id: "voz", nombre: "Voz con IA", detalle: "Locuciones y muestras de voz (ElevenLabs o Kie)." },
  { id: "musica", nombre: "Música con IA", detalle: "Canciones y música a medida (Suno o ElevenLabs). Subir su propia música sigue." },
  { id: "anuncios", nombre: "Anuncios de Meta", detalle: "El Ads Manager, crear campañas, el plan de campañas, la revisión 3Q y la Biblioteca de anuncios." },
  { id: "tendencias", nombre: "Tendencias de su rubro", detalle: "«Lo mejor» de su rubro: lo más viral de TikTok, los anuncios e Instagram de sus temas. Nace apagado en cada marca; encendido, gasta créditos de Scrape Creators de la plataforma (hasta su tope semanal)." },
]);

export const IDS_FUNCIONES = Object.freeze(FUNCIONES_PLAN.map((f) => f.id));

/** Un modelo del Estudio cuesta «caro» desde aquí (por pieza, en US$): el botón «Apagar los caros» de /plataforma. */
export const CARO_DESDE = 0.5;

/**
 * Las herramientas del MCP de cada función. Una herramienta que no esté aquí no se apaga nunca: las del método
 * (manual_de_pieza, ficha_de_textos, el mes, el cerebro, diseñar) son de todos.
 */
export const HERRAMIENTAS_DE_FUNCION = Object.freeze({
  video: Object.freeze([
    "mejorar_video", "formato_video", "listar_videos", "ver_video", "crear_video", "guardar_video", "editar_escena",
    "aprobar_video", "ver_cuadro", "ver_escenas", "revisar_video", "renderizar_video", "sonido_video", "efectos_sonido",
    "escuchar_video", "personaje_video", "versiones_video", "volver_a_version", "publicar_con_musica", "video_con_cancion",
    "derivar_video", "preparar_youtube", "identidad_video", "estilos_video", "guardar_estilo_video", "aplicar_estilo_video",
    "fondos_video", "plantilla_video", "ligar_video", "crear_reel", "estado_reel", "continuar_reel", "montar_reel",
    "video_listo", "deconstruir_video", "kit_edicion", "estilo_de_edicion", "guia_de_edicion", "acta_de_edicion",
    "vista_video",
  ]),
  voz: Object.freeze(["listar_voces", "previsualizar_voz", "generar_locucion", "tiempos_locucion", "voz_de_marca"]),
  musica: Object.freeze(["generar_musica", "ajustar_cancion"]),
  anuncios: Object.freeze([
    "plan_de_campanas", "revisar_campanas", "escribir_textos_anuncios", "ajustar_plan_campanas", "ver_anuncios",
    "pausar_anuncios", "activar_anuncios", "cambiar_presupuesto_anuncios", "borradores_de_anuncios", "crear_campana_anuncios",
    "plan_a_borrador_anuncios", "buscar_para_anuncios", "editar_borrador_anuncios", "revisar_borrador_anuncios", "agregar_anuncio",
    "crear_publico", "crear_formulario_anuncios", "piezas_a_borrador_anuncios",
    "campana_de_producto",
  ]),
  tendencias: Object.freeze(["rubro_del_cliente"]),
});

const DE_HERRAMIENTA = new Map(Object.entries(HERRAMIENTAS_DE_FUNCION).flatMap(([f, ns]) => ns.map((n) => [n, f])));

/** La función a la que pertenece una herramienta del MCP, o null (de todos). */
export const funcionDeHerramienta = (nombre) => DE_HERRAMIENTA.get(String(nombre ?? "")) ?? null;

const lista = (v) => {
  let x = v;
  if (typeof v === "string") { try { x = JSON.parse(v); } catch { x = []; } }
  return Array.isArray(x) ? x : [];
};

/**
 * Lo guardado (texto JSON o listas) → { funciones, modelos } limpio: sólo funciones que existen y ids con forma de id,
 * sin repetir. `modelos` no se comprueba contra el catálogo aquí (no se importa): lo hace plataforma.js al guardar.
 */
export function limpiarApagadas(funciones, modelos) {
  return {
    funciones: [...new Set(lista(funciones).map(String).filter((f) => IDS_FUNCIONES.includes(f)))],
    modelos: [...new Set(lista(modelos).map(String).filter((m) => /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(m)))].slice(0, 300),
  };
}

/** ¿Tiene algo apagado? Sin nada, ni se guarda en el perfil: lo de la agencia sale igual que siempre. */
export const hayApagadas = (a) => Boolean(a && ((a.funciones?.length ?? 0) || (a.modelos?.length ?? 0)));

/** ¿Está apagada esta función? `apagadas` es lo de `usuario.apagadas` (o null: todo encendido). */
export const funcionApagada = (apagadas, funcion) => Boolean(apagadas?.funciones?.includes(funcion));

/** ¿Está apagada esta herramienta del MCP? */
export function herramientaApagada(apagadas, nombre) {
  const f = funcionDeHerramienta(nombre);
  return Boolean(f && funcionApagada(apagadas, f));
}

/** ¿Está apagado este modelo del Estudio? Lo está si es suyo o si es un video y el video está apagado. */
export function modeloApagado(apagadas, modelo) {
  if (!apagadas || !modelo) return false;
  if (modelo.tipo === "video" && funcionApagada(apagadas, "video")) return true;
  return Boolean(apagadas.modelos?.includes(modelo.id));
}

/** El texto con el que se niega lo apagado: igual en la pantalla, la API y el MCP. */
export function textoApagada(funcion, { modelo = "" } = {}) {
  if (modelo) return `${modelo} no está incluido en el plan de esta empresa. Usa otro modelo, o pide a Juancito Ads que lo active.`;
  const f = FUNCIONES_PLAN.find((x) => x.id === funcion);
  return `«${f?.nombre ?? funcion}» no está incluido en el plan de esta empresa. Para activarlo, habla con Juancito Ads.`;
}

/**
 * Qué función necesita una ruta de /api, o null. Sólo las que son de UNA función entera: lo demás se niega donde se
 * gasta (crear un trabajo, una voz, una música, un render). Lee `partes` (lo que va tras /api/) y el método.
 */
export function funcionDeRuta(partes = [], metodo = "GET") {
  const [a, b, , d] = partes;
  if (a === "biblioteca") return "anuncios";
  // Las palabras de tendencia (TikTok por Scrape Creators): guardarlas es lo que pone a gastar.
  if (a === "inspiracion" && partes[2] === "tendencias" && metodo !== "GET") return "tendencias";
  // «Lo mejor» por rubro gasta los mismos créditos: se apaga con la misma función.
  if (a === "lo-mejor" && partes[1] === "rubro" && metodo !== "GET") return "tendencias";
  if (a === "anuncios") {
    // Lo que NO es del Ads Manager aunque viva bajo /api/anuncios, y lo leen pantallas de todos: el estado de la
    // conexión (Ajustes), el manual (el de diseño va dentro: guia_de_diseno), los números del negocio (Marca → Negocio:
    // el método) y, para leer, lo que va «en pauta» (el panel de la publicación, el asistente y la revisión del mes).
    if (b === "estado" && metodo === "GET") return null;
    if (b === "manual") return null;
    if (b === "clientes" && d === "negocio") return null;
    if (b === "clientes" && (d === "en-pauta" || d === "para-pautar") && metodo === "GET") return null;
    return "anuncios";
  }
  // Leer lo que ya hay (la galería de videos, un proyecto) no gasta; crear, cambiar o renderizar, sí.
  if ((a === "videos" || a === "edicion") && metodo !== "GET") return "video";
  return null;
}

/** Una empresa SUSPENDIDA (0096): entra y mira lo suyo, pero no crea, no publica y su Claude no trabaja. */
export const TEXTO_SUSPENDIDA = "Tu cuenta está en pausa: puedes ver todo lo tuyo, pero no crear ni publicar. Escríbenos para activarla.";
