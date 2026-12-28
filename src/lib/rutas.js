// ============================================================
// Las direcciones de la aplicación
//
// EL PROBLEMA QUE RESUELVE
//
// Hasta aquí todo el panel vivía en `/`. Qué cliente estabas mirando y
// qué calendario tenías abierto eran `useState`, así que:
//
//   · recargar la página te devolvía al principio, y si estabas a media
//     revisión de un mes, a buscarlo otra vez;
//   · el botón de atrás del navegador salía de la aplicación;
//   · no había forma de mandarle a nadie «mira esto». Con dos personas
//     en el equipo eso deja de ser un detalle: pasar un enlace es la
//     manera natural de señalar algo.
//
// Sin dependencias nuevas. Un router de verdad son 10 kB comprimidos
// para resolver cinco direcciones, y este repositorio sólo depende de
// react y react-dom a propósito. La API del navegador —`pushState`,
// `popstate`— ya hace lo que hace falta.
//
// POR QUÉ SLUGS Y NO IDS
//
// Porque `/cliente/baby-caleb` se lee y `/cliente/6f2a…` no. El id sigue
// valiendo como dirección —si un enlace viejo lo trae, resuelve—, pero
// lo que se escribe en la barra es el nombre.
//
// Y llevan el nombre YA NORMALIZADO, sin espacios ni tildes. En este
// repositorio eso no es cosmética: la ficha del ADN de un cliente
// guardaba la carpeta escapada («Baby%20Caleb/…»), no coincidía con
// ninguna del árbol de GitHub, y la lectura volvía vacía sólo para los
// clientes con un espacio en el nombre. Un slug no tiene espacios que
// escapar, así que ese fallo no puede repetirse aquí.
// ============================================================

/**
 * Nombre → trozo de dirección.
 *
 * Las tildes se descomponen y se quitan: `NFD` separa la letra de su
 * acento y el rango \u0300-\u036f es justo el de los acentos sueltos.
 * Va escrito como escape: los acentos sueltos, en crudo, se pegan al
 * corchete de al lado y cualquier editor puede normalizarlos sin avisar.
 */
export function aSlug(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * Un slug por elemento, garantizado único dentro de la lista.
 *
 * Dos clientes pueden llamarse igual —o distinto y normalizar igual:
 * «Café Luna» y «Cafe Luna»—, y dos calendarios del mismo cliente
 * todavía más fácil. El primero se queda el slug limpio y los
 * siguientes le añaden un trozo de su id. Se resuelve sobre la lista
 * entera y no elemento a elemento porque «¿soy yo el primero?» sólo se
 * puede contestar mirando a los demás.
 *
 * El orden de la lista es el de `created_at asc` que devuelve el
 * servidor, así que el slug de un cliente no cambia porque se cree otro
 * después: sólo cambiaría si se borrara uno anterior con el mismo
 * nombre, y ese enlace ya apuntaba a algo que ha dejado de existir.
 */
export function slugsUnicos(items = [], porDefecto = "sin-nombre", reservados = []) {
  // Los reservados cuentan como ya usados: un calendario que se llame
  // «Tareas» no puede quedarse la dirección de la pestaña de tareas.
  const usados = new Set(reservados);
  const salida = new Map();

  for (const it of items) {
    if (!it?.id) continue;
    const base = aSlug(it.name) || porDefecto;
    let slug = base;
    if (usados.has(slug)) slug = `${base}-${String(it.id).slice(0, 6)}`;
    // Y si hasta eso choca (ids recortados iguales), se alarga.
    while (usados.has(slug)) slug = `${slug}-x`;
    usados.add(slug);
    salida.set(it.id, slug);
  }
  return salida;
}

/**
 * Las pestañas de un cliente: SEIS —las cinco de la fase 7 y Anuncios— (fase 7, docs/propuesta-lo-mejor-y-creacion.md). Eran diez —Calendario, Tareas,
 * Contenido, Ideas, Inspiración, Resultados, Estudio, Diseño, Cerebro, Ficha— que en el teléfono se desplazaban de
 * lado, y varias eran dos puertas para lo mismo. Ninguna función se quitó: se agruparon. [id, nombre, icono].
 */
export const PESTANAS_DEL_CLIENTE = Object.freeze([
  ["calendario", "Calendario", "calendar"],
  ["crear", "Crear", "sparkles"],
  ["referencias", "Referencias", "bulb"],
  ["marca", "Marca", "palette"],
  ["resultados", "Resultados", "chart"],
  // Los anuncios de Meta del cliente como el Ads Manager (docs/trampas/anuncios-y-negocio.md, «La pestaña Anuncios»).
  ["anuncios", "Anuncios", "megaphone"],
]);

/** Las de un negocio con una marca (modo negocio): cinco, con palabras suyas. Las demás direcciones siguen abriendo. */
export const PESTANAS_DE_NEGOCIO = Object.freeze([
  ["calendario", "Calendario", "calendar"],
  ["crear", "Crear", "sparkles"],
  // «Ideas»: lo que funciona en su rubro (sus cuentas, sus temas en tendencia y lo suyo), para recrearlo con su marca.
  ["referencias", "Ideas", "bulb"],
  ["marca", "Mi marca", "palette"],
  ["resultados", "Resultados", "chart"],
]);

/**
 * Las sub-secciones de cada pestaña que las tiene; la primera es la de entrada. Van detrás: `/cliente/x/marca/kit`.
 * Crear → «A mano» (`/crear/a-mano`) es el compositor abierto arriba y el director plegado: lo que la agencia hace casi
 * siempre. La pestaña recuerda la última que se usó (cliente/Crear.jsx), así que la de entrada sólo manda la primera vez.
 */
export const SECCIONES_DEL_CLIENTE = Object.freeze({
  crear: ["director", "a-mano", "galeria"],
  referencias: ["ideas", "inspiracion", "competencia"],
  marca: ["ficha", "esencial", "productos", "formulario", "kit", "estilos", "sonido", "negocio", "whatsapp", "cerebro", "plan", "fechas", "drive"],
  resultados: ["redes", "anuncios"],
  // «pasos»: el recorrido de cinco pasos. Sin sub-sección en la dirección, la pestaña decide (cliente/AnunciosCliente.jsx):
  // el recorrido mientras no esté completo, y las campañas después.
  anuncios: ["pasos", "campanas", "crear", "numeros", "informes"],
});

/**
 * Las direcciones de antes, una pestaña por cosa: a qué pestaña y sub-sección llevan ahora. Siguen abriendo lo suyo
 * —hay avisos guardados con `/estudio` o `/inspiracion?pieza=`, y enlaces pegados en mensajes—, y la dirección NO se
 * reescribe: lo que trae detrás (`?lote=`, `?receta=`, `?pieza=`) lo lee la pantalla al montarse.
 */
export const PESTANAS_VIEJAS = Object.freeze({
  estudio: ["crear", "galeria"], diseno: ["crear", "director"],
  ideas: ["referencias", "ideas"], inspiracion: ["referencias", "inspiracion"],
  cerebro: ["marca", "cerebro"], ficha: ["marca", "ficha"], contenido: ["marca", "drive"],
});

/**
 * Lo que va en el sitio de la dirección del mes y NO es un mes: las pestañas, «tareas» (las del cliente, que ya no es
 * pestaña: se llega desde su cabecera) y los nombres de antes. Quedan reservados para los slugs de los calendarios: uno
 * llamado «Ideas» no puede quedarse `/ideas`.
 */
export const PESTANAS_CLIENTE = Object.freeze([...PESTANAS_DEL_CLIENTE.slice(1).map(([id]) => id), "tareas", ...Object.keys(PESTANAS_VIEJAS)]);

/** Una pestaña (también con su nombre de antes) y su sub-sección → { pestana, seccion }. La sub-sección que no existe, null. */
export function pestanaYSeccion(pestana, seccion = null) {
  const [p, s] = PESTANAS_VIEJAS[pestana] ?? [pestana, seccion];
  return { pestana: p, seccion: SECCIONES_DEL_CLIENTE[p]?.includes(s) ? s : null };
}

export const slugsDeClientes = (clientes = []) => slugsUnicos(clientes, "cliente");
export const slugsDeCalendarios = (cals = []) => slugsUnicos(cals, "calendario", PESTANAS_CLIENTE);

// ------------------------------------------------------------
// El mes en la dirección (calendario siempre activo)
// ------------------------------------------------------------
//
// El calendario ya no es un documento que se abre: es un solo
// calendario por cliente que se recorre por meses. La dirección dice QUÉ
// MES se está mirando —`/cliente/dcasa-pty/octubre-2026`—, exista o no su
// cajón en la base. Por eso sale del mes y del año, no del nombre del
// calendario: un mes vacío también tiene dirección. Los enlaces viejos
// que traen el nombre (o el id) siguen resolviendo en App.jsx.

const MESES_SLUG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «octubre-2026». `month` va de 0 a 11, como en `calendars`. */
export const slugDeMes = (year, month) => `${MESES_SLUG[month]}-${year}`;

/** El inverso: «octubre-2026» → { year: 2026, month: 9 }, o null. */
export function mesDeSlug(trozo) {
  const m = /^([a-z]+)-(\d{4})$/.exec(String(trozo ?? ""));
  if (!m) return null;
  const month = MESES_SLUG.indexOf(m[1]);
  return month < 0 ? null : { year: Number(m[2]), month };
}

/**
 * De un trozo de dirección al elemento que nombra.
 *
 * Prueba primero por slug y después por id en crudo, porque un enlace
 * que alguien haya pegado en un mensaje puede traer cualquiera de los
 * dos —y porque un cliente al que le cambian el nombre cambia de slug,
 * mientras que su id no cambia nunca—.
 */
export function porRuta(items = [], slugs, trozo) {
  if (!trozo) return null;
  for (const it of items) if (slugs.get(it.id) === trozo) return it;
  return items.find((it) => it.id === trozo) ?? null;
}

/**
 * Lee la dirección actual.
 *
 * Devuelve SIEMPRE la misma forma —`vista` más lo que esa vista
 * necesite—, para que quien la use no tenga que preguntar si un campo
 * existe antes de mirarlo.
 */
export function analizarRuta(url = window.location) {
  const ruta = String(url.pathname ?? "/");
  const hash = String(url.hash ?? "");
  const partes = ruta.split("/").filter(Boolean).map(decodeURIComponent);

  // La página de aprobación se comprueba primero y también por el hash:
  // hay enlaces ya enviados con la forma vieja y no se pueden romper.
  if (partes[0] === "aprobar" || hash.includes("/aprobar")) return { vista: "aprobar" };

  if (partes[0] === "invitacion") return { vista: "invitacion", testigo: partes[1] ?? "" };
  // Crear la cuenta uno mismo y pedir otra contraseña (0098): sin sesión.
  if (partes[0] === "registro" || partes[0] === "olvide") return { vista: partes[0] };
  if (partes[0] === "informe") return { vista: "informe" };
  if (partes[0] === "informe-anuncios") return { vista: "informe-anuncios" };
  if (partes[0] === "ventas") return { vista: "ventas" };
  if (partes[0] === "voz") return { vista: "voz" };
  if (partes[0] === "formulario") return { vista: "formulario" };
  if (partes[0] === "auditoria") return { vista: "auditoria" };
  if (partes[0] === "auditorias") return { vista: "auditorias" };
  if (partes[0] === "conectar-claude") return { vista: "conectar-claude" };
  if (partes[0] === "a-mano") return { vista: "a-mano", calendario: partes[1] ?? null, publicacion: partes[2] ?? null };
  if (partes[0] === "equipo") return { vista: "equipo" };
  // Todas las empresas, para quien lleva la plataforma (docs/propuesta-calendario-para-empresas.md). A los demás, App.jsx
  // les enseña el panel: la dirección existe, la pantalla no.
  if (partes[0] === "plataforma") return { vista: "plataforma" };
  if (partes[0] === "tareas") return { vista: "tareas" };
  if (partes[0] === "ajustes") return { vista: "ajustes" };
  if (partes[0] === "resultados") return { vista: "resultados" };
  // «Producción»: lo que está por producir y la cola. `/programacion` (su nombre de antes) sigue abriéndola, y el tablero
  // (se quitó: las etapas salen solas en cada publicación) también: un enlace viejo va a Producción.
  if (["produccion", "programacion", "tablero"].includes(partes[0])) return { vista: "programacion" };
  if (partes[0] === "bandeja") return { vista: "bandeja" };
  if (partes[0] === "biblioteca") return { vista: "biblioteca" };
  // «Anuncios» de la agencia: el resumen de todos los clientes; sus otras pestañas conservan su dirección.
  if (partes[0] === "anuncios") return { vista: "anuncios" };
  if (partes[0] === "campanas") return { vista: "campanas" };
  if (partes[0] === "plan-campanas") return { vista: "plan-campanas" };
  if (partes[0] === "lo-mejor") return { vista: "lo-mejor" };
  // La galería de lo que se hace con Claude con un toque (src/pages/AccionesClaude.jsx).
  if (partes[0] === "claude") return { vista: "claude" };

  if (partes[0] === "cliente" && partes[1]) {
    if (!PESTANAS_CLIENTE.includes(partes[2])) return { vista: "panel", cliente: partes[1], calendario: partes[2] ?? null, pestana: "calendario", seccion: null };
    return { vista: "panel", cliente: partes[1], calendario: null, ...pestanaYSeccion(partes[2], partes[3] ?? null) };
  }

  return { vista: "panel", cliente: null, calendario: null, pestana: "calendario", seccion: null };
}

/** La dirección de una vista. El inverso exacto de `analizarRuta`. */
/** Las vistas que son una dirección fija (la de Producción se llama distinto que su vista, por su nombre de antes). */
const DIRECTAS = ["registro", "olvide", "equipo", "plataforma", "tareas", "ajustes", "resultados", "bandeja", "anuncios", "campanas", "plan-campanas", "auditorias", "biblioteca", "lo-mejor", "claude"];

export function construirRuta({ vista = "panel", cliente = null, calendario = null, pestana = "calendario", seccion = null, testigo = "", publicacion = null } = {}) {
  if (DIRECTAS.includes(vista)) return `/${vista}`;
  if (vista === "programacion") return "/produccion";
  if (vista === "a-mano") return `/a-mano/${encodeURIComponent(calendario ?? "")}/${encodeURIComponent(publicacion ?? "")}`;
  if (vista === "invitacion") return `/invitacion/${encodeURIComponent(testigo)}`;
  if (!cliente) return "/";
  const base = `/cliente/${encodeURIComponent(cliente)}`;
  if (PESTANAS_CLIENTE.includes(pestana)) {
    const p = pestanaYSeccion(pestana, seccion);
    return `${base}/${p.pestana}${p.seccion ? `/${p.seccion}` : ""}`;
  }
  return calendario ? `${base}/${encodeURIComponent(calendario)}` : base;
}

/**
 * A dónde se va al escoger OTRO cliente estando dentro de uno: a la misma
 * pestaña y sub-sección (Resultados, Crear, Marca → Kit…) y, en el calendario, al mismo
 * mes. Antes siempre se volvía al calendario, y para comparar los
 * resultados de dos clientes había que volver a buscar la pestaña cada vez.
 * Un calendario viejo nombrado por su nombre no vale para otro cliente: ahí,
 * a su mes de hoy.
 */
export function rutaDeOtroCliente(ruta, slugCliente) {
  if (ruta?.vista !== "panel" || !ruta.cliente) return construirRuta({ cliente: slugCliente });
  if (PESTANAS_CLIENTE.includes(ruta.pestana)) return construirRuta({ cliente: slugCliente, pestana: ruta.pestana, seccion: ruta.seccion });
  return construirRuta({ cliente: slugCliente, calendario: mesDeSlug(ruta.calendario) ? ruta.calendario : null });
}

/**
 * Cambia de dirección sin recargar.
 *
 * `reemplazar` es para cuando la dirección se corrige sola —al entrar
 * en `/` y seleccionar el primer cliente, por ejemplo—: eso no es
 * navegar, y meterlo en el historial obligaría a pulsar «atrás» dos
 * veces para salir de donde nunca se pidió entrar.
 */
export function navegar(destino, { reemplazar = false } = {}) {
  if (destino === window.location.pathname + window.location.search) return;
  window.history[reemplazar ? "replaceState" : "pushState"]({}, "", destino);
  // `pushState` no dispara `popstate`: sin este aviso, quien escucha la
  // dirección no se entera de los cambios que hace la propia aplicación.
  window.dispatchEvent(new PopStateEvent("popstate"));
}
