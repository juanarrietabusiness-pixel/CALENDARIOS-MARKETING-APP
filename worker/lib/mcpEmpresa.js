// ============================================================
// El Claude de una EMPRESA de la plataforma (0095 · docs/propuesta-experiencia-empresas.md, entrega 4)
//
// Con el modo NEGOCIO su Claude ve lo esencial: 124 herramientas y un manual escrito para el equipo de una agencia lo
// confundían (y ocupaban la conversación de un plan de Claude pequeño). Lo que se esconde es oficio de editor —montar
// un video escena a escena, el kit de edición, las estructuras—; crear, planear, programar, anunciar y medir se quedan.
// Desde /plataforma, «Completa» le devuelve todo. La AGENCIA no pasa por aquí: sin `usuario.empresa` nada cambia.
//
// Puro.
// ============================================================

import { adaptarTexto } from "./pais.js";
import { ZONA_POR_DEFECTO, nombreDeZona } from "../../src/lib/zona.js";
import { RECETAS_AVANZADAS } from "../../src/lib/accionesClaude.js";
import { construirRuta, slugsDeClientes } from "../../src/lib/rutas.js";

/** Lo que NO sale en modo negocio. Lo nuevo sale siempre: esconder algo se decide aquí, no pasa por olvido. */
export const AVANZADAS = Object.freeze(new Set([
  // Montar y retocar un video animado escena a escena.
  "crear_video", "guardar_video", "editar_escena", "aprobar_video", "ver_cuadro", "ver_escenas", "revisar_video", "renderizar_video",
  "sonido_video", "efectos_sonido", "escuchar_video", "mejorar_video", "formato_video", "personaje_video", "versiones_video",
  "volver_a_version", "derivar_video", "ajustar_cancion", "plantilla_video", "ligar_video", "estilos_video", "guardar_estilo_video",
  "aplicar_estilo_video", "fondos_video", "video_con_cancion", "ver_video", "listar_videos", "identidad_video", "tiempos_locucion", "preparar_youtube",
  "ver_estructuras", "guardar_estructura", "eliminar_estructura", "deconstruir_video", "extraer_guion_ugc",
  // El reel por planos y el video grabado con el kit de edición.
  "crear_reel", "estado_reel", "continuar_reel", "montar_reel", "video_listo",
  "kit_descargable", "kit_edicion", "estilo_de_edicion", "guia_de_edicion", "acta_de_edicion",
  // Orden de la casa: se hace en la pantalla.
  "borrar_carpeta", "vaciar_papelera", "ordenar_galeria", "quitar_estilo", "escribir_textos_anuncios",
]));

const enNegocio = (usuario) => usuario?.empresa?.modo === "negocio";
/** ¿Sale esta herramienta en la lista de esa persona? */
export const herramientaVisible = (usuario, nombre) => !enNegocio(usuario) || !AVANZADAS.has(nombre);
/** ¿Se le ofrece esta receta? Las que necesitan lo escondido, no. */
export const recetaVisible = (usuario, id) => !enNegocio(usuario) || !RECETAS_AVANZADAS.includes(id);

// Frases NUESTRAS (de las descripciones y del manual), enteras: nunca una palabra suelta, que podría ser del contenido
// de la empresa.
const FRASES = [
  ["quien lleva la agencia", "quien administra este espacio"],
  ["Los clientes de la agencia,", "Las marcas de este espacio,"],
  ["El banco de ideas de la agencia:", "El banco de ideas de este espacio:"],
  ["RECETAS DE LA AGENCIA (", "RECETAS ("],
  ["el redactor de contenido de la agencia para ", "el redactor de contenido de "],
  ["Las cuentas de la agencia:", "Las cuentas del calendario:"],
  [" en su biblioteca, y la agencia tampoco.", " en su biblioteca."],
  ["Este cliente no tiene cuenta publicitaria asignada. Se asigna en Anuncios → Cuentas y campañas.", "Todavía no tiene una cuenta publicitaria conectada: se pide en Ajustes → Redes."],
  ["tal como lo guardó la agencia:", "tal como se guardó:"],
];
/** Un texto nuestro, dicho a una empresa. */
export const textoDeEmpresa = (t, local = null) => adaptarTexto(FRASES.reduce((s, [a, b]) => s.split(a).join(b), String(t ?? "")), local);

/** Un resultado de herramienta, con sus textos pasados por `textoDeEmpresa`. La agencia recibe el mismo objeto. */
export function resultadoParaEmpresa(usuario, r) {
  if (!usuario?.empresa || !Array.isArray(r?.content)) return r;
  return { ...r, content: r.content.map((c) => (c?.type === "text" ? { ...c, text: textoDeEmpresa(c.text, usuario.local) } : c)) };
}

/** Las herramientas que ve esta persona, con sus descripciones. La agencia recibe la lista tal cual. */
export function herramientasParaEmpresa(usuario, lista) {
  if (!usuario?.empresa) return lista;
  return lista.filter((h) => herramientaVisible(usuario, h.name)).map((h) => ({ ...h, description: textoDeEmpresa(h.description, usuario.local) }));
}

/** Los enlaces de su calendario para el «siguiente paso». `marcas`: sus clientes [{ id, name }]. */
function enlaces(origen, marcas) {
  if (marcas.length !== 1) return `Su calendario: ${origen}/`;
  const slug = slugsDeClientes(marcas).get(marcas[0].id);
  const a = (o) => `${origen}${construirRuta({ cliente: slug, ...o })}`;
  return `Su marca es «${marcas[0].name}» (úsala como cliente sin preguntar). Su calendario: ${a({})} · su marca, logo y productos: ${a({ pestana: "marca" })} · `
    + `resultados: ${a({ pestana: "resultados" })} · conectar redes: ${origen}/ajustes#redes`;
}

/** Cómo se le habla a una empresa y qué hacer cuando su Claude no puede crear con código. Va en los dos modos. */
export function tratoDeEmpresa({ origen = "", marcas = [] } = {}) {
  return "CÓMO HABLARLE: es quien lleva su negocio, no alguien de marketing. En simple, corto y sin nombres de herramientas ni códigos; una pregunta a la vez; lo que hiciste, en una frase. "
    + `Termina cada trabajo diciendo el siguiente paso y dónde verlo, con su enlace. ${enlaces(origen, marcas)}. `
    + "SI NO PUEDES EJECUTAR CÓDIGO, dilo en una frase y ofrécele las dos salidas: activarlo en Claude (Ajustes → Capacidades → «Ejecución de código y creación de archivos») o crear la pieza "
    + "con el motor del calendario (disenar_piezas para imágenes, crear_en_estudio para un clip), que gasta sus créditos: dile cuánto cuesta y hazlo sólo con su «sí». ";
}

/** Las instrucciones del modo negocio: el mismo método, en corto y con los nombres del conector corto (mcpNegocio.js). */
export function instruccionesNegocio({ empresa, zona = ZONA_POR_DEFECTO, origen = "", marcas = [], apagada = () => false, directo = false } = {}) {
  const anuncios = apagada("anuncios") ? "" : "ANUNCIOS PAGADOS: primero mis_numeros, después ver_anuncios (el plan, lo que corre, la revisión). cambiar_anuncios GASTA dinero: di cuánto al día y espera su sí. ";
  return `Herramientas del calendario de contenido de ${empresa} (la plataforma de Juancito Ads): su marca, su calendario, lo que se publica solo en sus redes, sus ideas y sus resultados. `
    + `Las horas son de ${nombreDeZona(zona)}. EMPIEZA por la herramienta empezar: dice qué hay, qué falta y el siguiente paso. `
    + "CÓMO HABLARLE: es quien lleva su negocio, no alguien de marketing. En simple, corto, sin nombres de herramientas ni códigos; una pregunta a la vez; lo que hiciste, en una frase. "
    + `Termina cada trabajo con el siguiente paso y dónde verlo, con su enlace. ${enlaces(origen, marcas)}. `
    + "Si el mensaje trae HANDOFF, lo primero es receta con ese código. Si pide un trabajo entero (su semana, su mes, un reel, publicar algo ya), hay una guía: ver_recetas. "
    + "NO INVENTES precios, ofertas ni datos: míralos en mi_marca y mi_mercado; si no están, pregunta. "
    + "EL CAMINO: plan (cuánto, cuándo y poner los días) → metodo_de_textos y guardar_textos (los escribes TÚ) → la pieza → subir_pieza → programar. "
    + "PIEZAS: pide guia_de_pieza y ármalas TÚ con código, con sus fotos y su logo reales (la guía crear-con-claude); no gastan créditos. Una de muestra antes que las demás. "
    + `SI NO PUEDES EJECUTAR CÓDIGO, dilo en una frase y ofrece las dos salidas: activarlo en Claude (Ajustes → Capacidades → «Ejecución de código y creación de archivos»${origen ? `, y permitir la dirección ${origen.replace(/^https?:\/\//, "")} en su red` : ""}) `
    + "o crear_con_ia, que gasta sus créditos: di cuánto cuesta y espera su sí. Lo que no puedas subir tú, lo sube la persona con el enlace que da subir_pieza. "
    + anuncios
    + (directo ? "Lo que guardes con recordar queda aplicado al momento: enséñaselo ANTES y guárdalo con su sí. "
      : "Lo que guardes con recordar queda PROPUESTO: se aprueba en el calendario, en Ajustes → Por aprobar. ")
    + "No publiques, programes, borres ni gastes sin su sí. Lo que pida confirmado, enséñaselo antes. ";
}
