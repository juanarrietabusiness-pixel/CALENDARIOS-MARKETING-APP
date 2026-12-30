// ============================================================
// Los ESTILOS DE LA MARCA de un cliente y sus AJUSTES DE TEMPORADA (puro: lo comparten la pantalla, el Worker y Claude)
//
// Decisión de la agencia (docs/propuesta-estilos-de-marca.md, 2026-12-08): cualquier Claude que produzca para un cliente
// recibe el estilo de ESE cliente para ESE tipo de pieza. No hay un motor central: cada estilo dice con qué MÉTODO se
// produce (el motor del calendario, el kit de edición, el reel con IA, el director de imagen o código externo) y lleva
// sus reglas, sus ejemplos y lo técnico que ya existe (una plantilla, un estilo de video, uno de edición).
//
// Viven en el kit (`kit.estilosMarca`, `kit.temporadas`) y SÓLO los escriben sus rutas (worker/lib/marca/manual.js y
// worker/rutas/marca.js):
// el PUT del kit los conserva, como los estilos de video. Lo que ya estaba guardado (plantillas, estilos de video y de
// edición) entra en el catálogo SIN migrar: `catalogoCompleto` lo enseña como estilos «del kit» con su tipo de pieza.
//
// La TEMPORADA (Navidad, Madres…) es una capa con fechas ENCIMA del kit que no lo cambia: acentos de la época, a qué
// piezas aplica; nunca el logo, las letras base ni los colores principales. Se enciende y se apaga sola por la fecha.
// ============================================================

/** Los tipos de pieza. El orden es el de la pantalla. */
export const PIEZAS_ESTILO = Object.freeze({
  post: "Post",
  carrusel: "Carrusel",
  historia: "Historia",
  anuncio: "Anuncio",
  "video-animado": "Video animado",
  "video-letra": "Video con letra (canción)",
  grabado: "Video grabado por una persona",
  "reel-ia": "Reel con escenas de IA",
});
export const IDS_PIEZA = Object.freeze(Object.keys(PIEZAS_ESTILO));

/** Con qué se produce. `pantalla` = si un Claude sin terminal puede hacerlo por el calendario. */
export const METODOS_ESTILO = Object.freeze({
  director: { nombre: "Diseño de imagen del calendario (director)", sinTerminal: true },
  calendario: { nombre: "Motor de video del calendario", sinTerminal: true },
  "reel-ia": { nombre: "Reel por planos con IA del calendario", sinTerminal: true },
  edicion: { nombre: "Edición de grabados con el kit de edición (en la computadora de Claude)", sinTerminal: false },
  codigo: { nombre: "Código externo (motor propio, en la computadora de Claude)", sinTerminal: false },
  mano: { nombre: "A mano (la agencia lo hace fuera)", sinTerminal: false },
});
export const IDS_METODO = Object.freeze(Object.keys(METODOS_ESTILO));

export const MAX_ESTILOS_MARCA = 36;
export const MAX_TEMPORADAS = 8;
export const MAX_EJEMPLOS = 6;
export const MAX_ARCHIVOS_ESTILO = 20;
const MAX_REGLAS = 2_000;
const MAX_NOMBRE = 80;
const ID_ESTILO = /^em-[a-z0-9]{4,24}$/;
const ID_TEMPORADA = /^tp-[a-z0-9]{4,24}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ID_ARCHIVO = /^[\w-]{1,80}$/;
const CLAVE_ARCHIVO = /^clientes\/[^/]+\/estilos\/[^/]+\/[^/]+$/;

const texto = (v, max) => String(v ?? "").replace(/\r/g, "").trim().slice(0, max);
const linea = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lista = (v, max, largo = 80) => [...new Set((Array.isArray(v) ? v : []).map((x) => linea(x, largo)).filter(Boolean))].slice(0, max);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * La huella de un estilo (su nombre y sus reglas): con ella se sabe si la copia que una marca tomó del catálogo de la
 * plataforma sigue como se le dio —y entonces le llega la mejora— o la cambió —y manda la suya—. Pura.
 */
export function huellaDeEstilo(nombre, reglas) {
  let h = 5381;
  for (const c of `${linea(nombre, MAX_NOMBRE)}\n${texto(reglas, MAX_REGLAS)}`) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

/** Un id nuevo para un estilo o una temporada. */
export function idNuevo(prefijo = "em") {
  return `${prefijo}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/** Un estilo de la marca limpio, o null si no vale (sin nombre o sin tipo de pieza). Pura. */
export function limpiarEstiloMarca(e) {
  if (!e || typeof e !== "object") return null;
  const nombre = linea(e.nombre, MAX_NOMBRE);
  const piezas = lista(e.piezas, IDS_PIEZA.length).filter((p) => IDS_PIEZA.includes(p));
  if (!nombre || !piezas.length) return null;
  const c = e.cuando && typeof e.cuando === "object" ? e.cuando : {};
  const t = e.tecnico && typeof e.tecnico === "object" ? e.tecnico : {};
  const tecnico = {};
  for (const [k, re] of [["plantillaId", /^plantilla-[a-z0-9-]{1,40}$/], ["estiloVideoId", /^ev-[\w-]{1,40}$/], ["estiloEdicionId", /^ee-[\w-]{1,40}$/], ["estiloVisual", /^[a-z0-9-]{1,40}$/]]) {
    if (re.test(String(t[k] ?? ""))) tecnico[k] = String(t[k]);
  }
  return {
    id: ID_ESTILO.test(String(e.id ?? "")) ? String(e.id) : idNuevo("em"),
    nombre,
    piezas,
    cuando: {
      texto: linea(c.texto, 300),
      productos: lista(c.productos, 12),
      pauta: c.pauta === "si" || c.pauta === "no" ? c.pauta : "",
      redes: lista(c.redes, 6).filter((r) => ["instagram", "facebook", "tiktok", "youtube"].includes(r)),
    },
    metodo: IDS_METODO.includes(e.metodo) ? e.metodo : "director",
    reglas: texto(e.reglas, MAX_REGLAS),
    paleta: linea(e.paleta, 300),
    tipografia: linea(e.tipografia, 200),
    ejemplos: lista(e.ejemplos, MAX_EJEMPLOS).filter((x) => ID_ARCHIVO.test(x)),
    archivos: (Array.isArray(e.archivos) ? e.archivos : [])
      .map((a) => ({ nombre: linea(a?.nombre, 120), clave: String(a?.clave ?? ""), bytes: Number(a?.bytes) || 0 }))
      .filter((a) => a.nombre && CLAVE_ARCHIVO.test(a.clave) && !a.clave.includes(".."))
      .slice(0, MAX_ARCHIVOS_ESTILO),
    tecnico,
    porDefecto: e.porDefecto === true,
    // Sólo si se pide por su nombre (un tipo de guion, una pieza especial): nunca lo escoge el calendario solo.
    soloSiSePide: e.soloSiSePide === true,
    actualizado: linea(e.actualizado, 40),
    por: linea(e.por, 80),
    // Si salió del catálogo de la plataforma: la huella de lo que se le copió (`huellaDeEstilo`).
    ...(/^[a-z0-9]{1,12}$/.test(String(e.base ?? "")) ? { base: String(e.base) } : {}),
  };
}

/** La lista entera: sin repetir ids, con tope. Pura. */
export function limpiarEstilosMarca(entrada) {
  const fuera = [];
  for (const e of Array.isArray(entrada) ? entrada : []) {
    const x = limpiarEstiloMarca(e);
    if (x && !fuera.some((y) => y.id === x.id)) fuera.push(x);
  }
  return fuera.slice(0, MAX_ESTILOS_MARCA);
}

/** Una temporada limpia, o null (sin nombre, sin fechas o con el final antes del principio). Pura. */
export function limpiarTemporada(t) {
  if (!t || typeof t !== "object") return null;
  const nombre = linea(t.nombre, MAX_NOMBRE);
  const desde = String(t.desde ?? "");
  const hasta = String(t.hasta ?? "");
  if (!nombre || !FECHA.test(desde) || !FECHA.test(hasta) || hasta < desde) return null;
  return {
    id: ID_TEMPORADA.test(String(t.id ?? "")) ? String(t.id) : idNuevo("tp"),
    nombre,
    desde,
    hasta,
    acentos: texto(t.acentos, 1_200),
    piezas: lista(t.piezas, IDS_PIEZA.length).filter((p) => IDS_PIEZA.includes(p)),
    ejemplos: lista(t.ejemplos, MAX_EJEMPLOS).filter((x) => ID_ARCHIVO.test(x)),
  };
}

export function limpiarTemporadas(entrada) {
  const fuera = [];
  for (const t of Array.isArray(entrada) ? entrada : []) {
    const x = limpiarTemporada(t);
    if (x && !fuera.some((y) => y.id === x.id)) fuera.push(x);
  }
  return fuera.sort((a, b) => a.desde.localeCompare(b.desde)).slice(0, MAX_TEMPORADAS);
}

/** Las temporadas encendidas el día `hoy` (AAAA-MM-DD, el de Panamá) para una pieza (vacía = todas). Pura. */
export function temporadasActivas(kit, hoy, pieza = "") {
  return limpiarTemporadas(kit?.temporadas).filter((t) => t.desde <= hoy && hoy <= t.hasta && (!pieza || !t.piezas.length || t.piezas.includes(pieza)));
}

/**
 * El catálogo COMPLETO: los estilos de la marca y, como estilos «del kit», lo que ya estaba guardado y ningún estilo
 * del catálogo recoge (las plantillas, los estilos de video y los de edición). `origen` dice de dónde sale. Pura.
 */
export function catalogoCompleto(kit = {}) {
  const propios = limpiarEstilosMarca(kit.estilosMarca).map((e) => ({ ...e, origen: "catalogo" }));
  const usados = new Set(propios.flatMap((e) => Object.values(e.tecnico)));
  const delKit = [];
  for (const p of Array.isArray(kit.plantillas) ? kit.plantillas : []) {
    if (!p?.id || usados.has(p.id)) continue;
    const piezas = p.uso === "historia" ? ["historia"] : p.uso === "lamina" || p.uso === "portada" ? ["carrusel"] : ["post"];
    delKit.push(delKitBase(`kit:${p.id}`, p.nombre, piezas, "director", p.sistema ?? "", { plantillaId: p.id }, `Plantilla del kit (${p.uso})${p.tipos?.length ? ` para ${p.tipos.join(", ")}` : ""}`));
  }
  for (const v of Array.isArray(kit.estilosVideo) ? kit.estilosVideo : []) {
    if (!v?.id || usados.has(v.id)) continue;
    const piezas = v.uso === "cancion" ? ["video-letra"] : v.uso === "voz" ? ["video-animado"] : ["video-animado", "video-letra"];
    delKit.push(delKitBase(`kit:${v.id}`, v.nombre, piezas, "calendario", v.nota ?? "", { estiloVideoId: v.id }, "Estilo de video guardado (estilos_video)"));
  }
  for (const e of Array.isArray(kit.estilosEdicion) ? kit.estilosEdicion : []) {
    if (!e?.id || usados.has(e.id)) continue;
    delKit.push(delKitBase(`kit:${e.id}`, e.nombre, ["grabado"], "edicion", e.notas ?? "", { estiloEdicionId: e.id }, `Estilo de edición (${e.tipo ?? "grabado"})`));
  }
  return [...propios, ...delKit];
}

function delKitBase(id, nombre, piezas, metodo, reglas, tecnico, fuente) {
  return {
    id, nombre: linea(nombre, MAX_NOMBRE) || "Sin nombre", piezas, cuando: { texto: "", productos: [], pauta: "", redes: [] }, metodo,
    reglas: texto(reglas, 600), paleta: "", tipografia: "", ejemplos: [], archivos: [], tecnico, porDefecto: false, origen: "kit", fuente,
  };
}

/**
 * El estilo que le toca a una pieza: entre los del catálogo de ese tipo, el que mejor casa con lo pedido (pauta, producto,
 * palabras de «cuándo se usa» en el tema) y, a igualdad, el de por defecto. → { estilo, otros, motivo } ; estilo null si
 * no hay ninguno de ese tipo. Pura.
 */
export function resolverEstilo(kit, { pieza = "", pauta = null, producto = "", tema = "", estiloId = "" } = {}) {
  const todos = catalogoCompleto(kit);
  if (estiloId) {
    const pedido = todos.find((e) => e.id === estiloId || norm(e.nombre) === norm(estiloId));
    if (pedido) return { estilo: pedido, otros: todos.filter((e) => e !== pedido && e.piezas.includes(pieza)), motivo: "el que se pidió" };
  }
  const deLaPieza = todos.filter((e) => e.piezas.includes(pieza) && !e.soloSiSePide);
  const aPedido = todos.filter((e) => e.piezas.includes(pieza) && e.soloSiSePide);
  if (!deLaPieza.length) return { estilo: null, otros: aPedido, motivo: "" };
  const t = norm(`${tema} ${producto}`);
  const puntuar = (e) => {
    let p = 0;
    const motivos = [];
    if (pauta === true && e.cuando.pauta === "si") { p += 3; motivos.push("va a pauta"); }
    if (pauta === false && e.cuando.pauta === "no") { p += 1; }
    if (pauta === true && e.cuando.pauta === "no") p -= 3;
    if (pauta === false && e.cuando.pauta === "si") p -= 2;
    if (producto && e.cuando.productos.some((x) => norm(producto).includes(norm(x)) || norm(x).includes(norm(producto)))) { p += 3; motivos.push("su producto"); }
    const palabras = norm(e.cuando.texto).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 4);
    if (t && palabras.some((w) => t.includes(w))) { p += 2; motivos.push("el tema"); }
    if (e.porDefecto) { p += 1; motivos.push("por defecto"); }
    if (e.origen === "catalogo") p += 0.5;
    return { e, p, motivos };
  };
  const orden = deLaPieza.map(puntuar).sort((a, b) => b.p - a.p);
  const [mejor] = orden;
  return { estilo: mejor.e, otros: [...orden.slice(1).map((x) => x.e), ...aPedido], motivo: mejor.motivos.join(", ") || "el único o el primero de ese tipo" };
}

/** Lo que dice el manual cuando un estilo guardado nombra un motor del calendario: se sigue su aspecto, no su motor. */
export const MOTOR_DEL_CALENDARIO_A_PEDIDO = "el motor del calendario va SÓLO si la persona lo pide: por defecto se sigue el ASPECTO de este estilo (paleta, letras, reglas) y la pieza la armas tú con código (receta crear-con-claude)";

/** Un estilo en texto, para el manual y el chat. Pura. */
export function textoDelEstilo(e, { conReglas = true } = {}) {
  if (!e) return "";
  const m = METODOS_ESTILO[e.metodo];
  const partes = [
    `«${e.nombre}» (${e.piezas.map((p) => PIEZAS_ESTILO[p] ?? p).join(", ")}; id ${e.id})`,
    e.cuando?.texto ? `Cuándo: ${e.cuando.texto}` : "",
    e.cuando?.productos?.length ? `Productos: ${e.cuando.productos.join(", ")}` : "",
    e.soloSiSePide ? "Sólo si la persona lo pide por su nombre." : "",
    e.cuando?.pauta === "si" ? "Para lo que va a pauta." : e.cuando?.pauta === "no" ? "Para lo orgánico (no pauta)." : "",
    m?.sinTerminal && e.metodo !== "reel-ia" ? `Método guardado: ${m.nombre}; ${MOTOR_DEL_CALENDARIO_A_PEDIDO}.` : `Método: ${m?.nombre ?? e.metodo}`,
    e.paleta ? `Paleta: ${e.paleta}` : "",
    e.tipografia ? `Letras: ${e.tipografia}` : "",
    conReglas && e.reglas ? `Reglas: ${e.reglas}` : "",
    e.tecnico?.plantillaId ? `Plantilla del kit: ${e.tecnico.plantillaId} (es la referencia de diseño que igualas con código; como plantilla_id en disenar_piezas, sólo si la persona pide el motor del calendario).` : "",
    e.tecnico?.estiloVideoId ? `Estilo de video: ${e.tecnico.estiloVideoId} (su aspecto es el que igualas con código; como estilo_id en crear_video o video_con_cancion, sólo si la persona pide el motor del calendario).` : "",
    e.tecnico?.estiloEdicionId ? `Estilo de edición: ${e.tecnico.estiloEdicionId} (léelo con guia_de_edicion).` : "",
    e.archivos?.length ? `Archivos del estilo (en kit_descargable, carpeta estilos/): ${e.archivos.map((a) => a.nombre).join(", ")}.` : "",
    e.fuente ? `(${e.fuente})` : "",
  ];
  return partes.filter(Boolean).join("\n  ");
}

/** El texto de una temporada activa. Pura. */
export function textoDeTemporada(t) {
  return `${t.nombre} (del ${t.desde} al ${t.hasta}${t.piezas.length ? `; para ${t.piezas.map((p) => PIEZAS_ESTILO[p] ?? p).join(", ")}` : ""}): ${t.acentos || "sin acentos escritos"}. Es un toque ENCIMA del estilo: el logo, las letras base y los colores principales NO cambian.`;
}

/**
 * El camino que sigue un Claude para cada pieza (qué guía o receta). Pura.
 *
 * Decisión de la agencia (19 dic 2026): TODO el contenido lo crea Claude con código (videos, carruseles, posts,
 * historias, anuncios), desde cualquier Claude que se conecte. Los motores del calendario (disenar_piezas, el
 * director, crear_video) quedan para cuando la persona los pide, aunque el estilo guardado los nombre. Sólo cambian
 * el camino un estilo con motor propio («codigo»), la edición de grabados, lo que se hace a mano y el reel por planos.
 */
export function caminoDeLaPieza(pieza, metodo) {
  if (metodo === "codigo") return "Hazlo con el motor del estilo (sus archivos están en kit_descargable, carpeta estilos/): en tu computadora, con terminal. Sube el resultado con subir_a_galeria y ponlo en su publicación.";
  if (metodo === "edicion" || pieza === "grabado") return "Receta editar-video-grabado: guia_de_edicion (con el estilo de edición de arriba) y kit_edicion, en tu computadora.";
  if (metodo === "mano") return "Lo hace la agencia a mano: no lo produzcas tú; prepara textos o pregunta a la persona.";
  if (pieza === "reel-ia" || metodo === "reel-ia") return "crear_reel (reel por planos), estado_reel y montar_reel.";
  if (pieza === "video-letra") return "Receta crear-con-claude con la canción: lo produces TÚ con código, con la letra a tiempo de la canción. video_con_cancion (el motor del calendario) sólo si la persona lo pide.";
  if (pieza === "video-animado") return "Receta crear-con-claude: lo produces TÚ con código en tu computadora, escena por escena, con las fotos, los logos y los productos oficiales de la galería, la voz de la marca y su música; lo subes con subir_a_galeria. La plantilla rápida (crear_video) sólo si la persona la pide.";
  const aparte = pieza === "post" ? " Un post solo SALE COMO VIDEO: 10 segundos, del mismo tamaño (1080×1350), quieto, con música y con esa imagen de portada (paso 10 de la receta, o publicar_con_musica)."
    : pieza === "historia" ? " La historia se diseña APARTE (1080×1920), no se repite la pieza del feed; puede ser un video quieto de 10 segundos con música si suma." : "";
  return "Receta crear-con-claude (LÁMINAS): textos con ficha_de_textos (guárdalos con editar_publicacion); la ficha de cada lámina con guia_de_diseno, y la pieza la armas TÚ con código, con las fotos de producto y los logos oficiales de la galería compuestos tal cual, las letras y colores del estilo de arriba; súbela con subir_a_galeria y ponla con poner_en_publicacion. disenar_piezas (el motor del calendario) sólo si la persona lo pide." + aparte;
}

/**
 * Los estilos y la temporada de un cliente para el chat de la aplicación (que ya tiene el kit y las herramientas a mano):
 * qué estilo va con cada tipo de pieza y qué temporada está encendida hoy. Vacío si no hay nada. Pura.
 */
export function bloqueDeEstilos(kit, hoy) {
  const todos = catalogoCompleto(kit);
  const temporadas = temporadasActivas(kit, hoy);
  if (!todos.length && !temporadas.length) return "";
  const porPieza = IDS_PIEZA.map((p) => {
    const suyos = todos.filter((e) => e.piezas.includes(p));
    if (!suyos.length) return "";
    return `· ${PIEZAS_ESTILO[p]}: ${suyos.map((e) => `«${e.nombre}»${e.porDefecto ? " (por defecto)" : ""}${e.soloSiSePide ? " (sólo si se pide)" : ""}${e.cuando.texto ? ` — ${e.cuando.texto}` : ""}${e.cuando.pauta === "si" ? " [pauta]" : ""}`).join("; ")}`;
  }).filter(Boolean);
  return [
    porPieza.length ? "ESTILOS DE LA MARCA (cada pieza sigue el de su tipo sin que te lo pidan; si hay varios, el que casa con su uso; las reglas enteras, en estilos_de_marca o manual_de_pieza):" : "",
    ...porPieza,
    ...temporadas.map((t) => `TEMPORADA ACTIVA: ${textoDeTemporada(t)}`),
  ].filter(Boolean).join("\n");
}
