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

/** Las instrucciones del modo negocio: el mismo método, en corto y sólo con lo que ve. */
export function instruccionesNegocio({ empresa, zona = ZONA_POR_DEFECTO, origen = "", marcas = [], apagada = () => false, directo = false } = {}) {
  const anuncios = apagada("anuncios") ? "" : "ANUNCIOS: los números primero (numeros_del_negocio), después plan_de_campanas; lo que corre, ver_anuncios y revisar_campanas. Encender, lanzar o cambiar un presupuesto GASTA dinero: nunca con confirmado: true sin su sí a lo que le enseñaste. ";
  return `Herramientas del calendario de contenido de ${empresa} (la plataforma de Juancito Ads): su marca, su calendario, lo que se publica solo en sus redes, sus ideas y sus resultados. `
    + `Las horas son de ${nombreDeZona(zona)}. `
    + tratoDeEmpresa({ origen, marcas })
    + "Si el mensaje trae HANDOFF, empieza por la herramienta receta con ese código y sigue lo que diga. Si pide algo parecido a una receta, míralo en ver_recetas. "
    + "EL MÉTODO VIVE EN EL CALENDARIO: consulta antes de escribir (listar_clientes, ver_calendario, buscar_cerebro) y no inventes precios, ofertas ni datos del negocio: si falta, pregunta. "
    + "ANTES DE CREAR, CAMBIAR, SUBIR O PROGRAMAR contenido: manual_de_pieza. Da su marca, el estilo que toca y el codigo_manual que piden las herramientas que escriben. "
    + "TEXTOS: los escribes TÚ con ficha_de_textos y los guardas con editar_publicacion; corrige los avisos que vuelvan. "
    + "UN MES: estrategia_del_mes (la propones tú; con su sí, guardar) → plan_semanal y fechas_del_negocio (cuánto y cuándo publica) → preparar_mes → ficha_de_textos y editar_publicacion hasta que no queden → revisar_mes → las piezas, UNA de muestra primero. "
    + "UNA SEMANA: preparar_mes con desde y hasta, y lo mismo. Cada reel dice cómo se hace: lo graba la persona (escríbele el guion), animado (lo armas tú) o escenas con IA (gasta créditos). "
    + "PIEZAS: por defecto las creas TÚ con código (receta crear-con-claude): sus fotos y su logo reales tal cual, sus letras y colores; súbelas con subir_a_galeria y ponlas con poner_en_publicacion. "
    + anuncios
    + (directo ? "Lo que guardes de la marca (guardar_en_cerebro, estilos) queda aplicado en el momento: enséñaselo ANTES y guárdalo con su «sí». "
      : "Lo que se guarda de la marca (guardar_en_cerebro, estilos) queda PROPUESTO: se aprueba en el calendario, en Ajustes → Por aprobar. ")
    + "No publiques, programes, borres ni gastes sin su sí. Lo que pida confirmado: true, enséñaselo antes. ";
}
