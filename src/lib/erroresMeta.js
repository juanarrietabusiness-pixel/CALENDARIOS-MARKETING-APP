// ============================================================
// Los errores de Meta al crear o cambiar anuncios, EN ESPAÑOL y con qué hacer (28 de diciembre)
//
// Meta contesta con un código y una frase (a veces en inglés, a veces técnica). `mensajeAnuncios` (worker/lib/
// anuncios.js) ya traducía los permisos y poco más; lo demás salía «Meta respondió: …». Aquí van los que más salen al
// publicar, por CÓDIGO cuando se conoce y, si no, por palabras de la frase de Meta. La frase original va siempre al
// final, entre paréntesis: es lo que sirve para buscar o para pedir ayuda.
//
// Se amplía con los que de verdad vayan saliendo (cada uno queda en el historial y en el aviso de la pantalla).
// Cada explicación dice DÓNDE se arregla (la ruta de clics). Y al crear una campaña, `dondeFallo` dice en qué nivel se
// quedó (campaña, conjunto o anuncio) y que no quedó nada a medias.
// SIN PROBAR contra Meta real: los códigos son los de su documentación. PURA.
// ============================================================

const POR_CODIGO = Object.freeze({
  17: "Meta limitó las peticiones de esta cuenta publicitaria por un rato. Espera unos minutos y vuelve a intentarlo.",
  80000: "Meta limitó las peticiones de esta cuenta publicitaria por un rato. Espera unos minutos y vuelve a intentarlo.",
  80004: "Meta limitó las peticiones de esta cuenta publicitaria por un rato. Espera unos minutos y vuelve a intentarlo.",
  273: "Quien conectó Meta no es administrador ni anunciante de esta cuenta publicitaria. Hay que darle ese papel en la configuración del negocio de Meta.",
  274: "Esta cuenta publicitaria no está habilitada para crear anuncios desde aplicaciones. Suele ser una cuenta nueva o con una restricción: mírala en el Administrador de anuncios.",
  368: "Meta bloqueó esta acción por un tiempo (por sus políticas o por seguridad). No insistas: mira la «Calidad de la cuenta» en Meta y vuelve a intentarlo más tarde.",
  506: "Meta dice que esto ya se había enviado igual. Espera un momento y mira en Campañas si ya está creado antes de repetirlo.",
  2635: "La versión de la conexión con Meta que usa el calendario caducó. Hay que actualizarla (avísale a quien mantiene la aplicación).",
  2654: "Meta no pudo crear ese público: suele ser porque el público de origen es muy pequeño o porque faltan aceptar sus condiciones de públicos personalizados en el Administrador de anuncios.",
});
const POR_SUBCODIGO = Object.freeze({
  1885183: "La aplicación de Meta del calendario está en modo de desarrollo y así no puede crear anuncios. Hay que ponerla «en vivo» en el panel de desarrolladores de Meta.",
  1359188: "A la cuenta publicitaria le falta una forma de pago válida. Añádela en el Administrador de anuncios → Facturación y pagos → Configuración de pagos.",
  1870034: "Falta aceptar las condiciones de los públicos personalizados en esta cuenta. Entra al Administrador de anuncios → Públicos: al abrirlo lo pide con un aviso.",
});
// El CÓDIGO COMPLETO (código/subcódigo) manda sobre el código a secas: dos errores con el mismo número pueden pedir
// arreglos distintos (el 100 es «un parámetro no vale» para mil cosas; el subcódigo dice cuál). Se busca primero aquí.
// Sólo van los pares de los que hay certeza; los demás siguen por el subcódigo, el código o las palabras.
const POR_CODIGO_COMPLETO = Object.freeze({
  "100/33": "Meta no encuentra ese objeto (la cuenta, la página, el píxel o el público) o quien conectó Meta ya no tiene permiso sobre él. Revisa en la configuración del negocio de Meta → Usuarios que siga teniendo acceso a la cuenta publicitaria y a la página.",
  "100/1885183": POR_SUBCODIGO[1885183],
  "100/1359188": POR_SUBCODIGO[1359188],
  "2654/1870034": POR_SUBCODIGO[1870034],
});

// En qué nivel se quedó la creación de una campaña → la primera frase del aviso. La campaña a medias se borra sola.
const NIVELES = Object.freeze({
  campana: "Meta no dejó crear la CAMPAÑA (el primer paso), así que no se creó nada. ",
  conjunto: "Meta aceptó la campaña pero no dejó crear un CONJUNTO (público, presupuesto o fechas). No quedó nada a medias: lo creado se borró. ",
  anuncio: "Meta aceptó la campaña y sus conjuntos pero no dejó crear un ANUNCIO (la pieza, el texto o el enlace). No quedó nada a medias: lo creado se borró. ",
});
/** La frase que dice en qué nivel falló la creación («campana» | «conjunto» | «anuncio»), o "". Pura. */
export const dondeFallo = (paso) => NIVELES[paso] ?? "";

// Palabras de la frase de Meta (inglés o español, sin tildes) → qué hacer.
const POR_PALABRAS = Object.freeze([
  [/payment method|billing|forma de pago|metodo de pago|funding source/, "A la cuenta publicitaria le falta una forma de pago válida. Añádela en el Administrador de anuncios → Facturación."],
  [/account (?:is |has been )?disabled|cuenta (?:publicitaria )?(?:esta |fue )?(?:des|in)habilitada|ad account is closed/, "La cuenta publicitaria está desactivada o cerrada: no puede publicar. Se revisa en Meta Business Suite → Calidad de la cuenta (ahí se pide la revisión). No abras otra cuenta para seguir anunciando: Meta lo toma como saltarse la restricción."],
  [/budget (?:is )?too low|minimum (?:daily )?budget|presupuesto (?:es )?(?:demasiado|muy) bajo|presupuesto minimo/, "El presupuesto es más bajo que el mínimo que pide Meta para ese objetivo. Súbelo en el paso «Públicos» (el presupuesto de cada conjunto)."],
  [/whatsapp/, "La página no tiene un número de WhatsApp conectado (o no es el correcto). Conéctalo en la página de Facebook → Configuración → WhatsApp."],
  [/instagram (?:account|user|actor)|cuenta de instagram/, "Esa cuenta de Instagram no está conectada a la página o a la cuenta publicitaria. Conéctala en la configuración del negocio de Meta, o quita el Instagram del cliente para que el anuncio salga sólo con la página."],
  [/terms of service|accept the terms|non-?discrimination|terminos|condiciones/, "Falta aceptar unas condiciones de Meta en esta cuenta. Entra al Administrador de anuncios: al abrirlo suele pedirlo con un aviso."],
  [/aspect ratio|image (?:is )?too small|resolution|relacion de aspecto|imagen (?:es )?(?:demasiado|muy) pequena/, "Meta no acepta el tamaño o la proporción de esa imagen. Usa una de al menos 1080 px de lado, cuadrada o vertical (4:5)."],
  [/video (?:is )?(?:too (?:long|short|large)|not supported)|duracion del video/, "Meta no acepta ese video (formato, peso o duración). Usa MP4 (H.264 con audio AAC)."],
  [/special ad categor|categoria especial/, "Meta pide marcar una categoría especial (crédito, empleo, vivienda o política) para esta campaña. Márcala en el paso «Objetivo»."],
  [/pixel|dataset/, "Hay un problema con el píxel escogido: puede haberse borrado o no estar compartido con esta cuenta. Escoge otro en el paso «Objetivo»."],
  [/custom audience|lookalike|publico personalizado|publico similar/, "Uno de los públicos escogidos ya no existe o no se puede usar. Vuelve a escogerlo en el paso «Públicos»."],
  [/page (?:is )?(?:not published|unpublished)|pagina no (?:esta )?publicada/, "La página de Facebook no está publicada. Publícala desde la página → Configuración → Privacidad → Visibilidad de la página."],
  [/link|url|enlace/, "Meta no acepta el enlace del anuncio. Revisa que abra, que empiece por https:// y que no esté acortado."],
]);

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Un error de Meta al crear o cambiar anuncios, en palabras de la agencia → la frase con qué hacer, o "" si no se
 * reconoce (y entonces se enseña lo de Meta tal cual). `error`: { codigo, subcodigo, mensaje, titulo, detalle }. Pura.
 */
export function explicarErrorDeAnuncios({ codigo = 0, subcodigo = 0, mensaje = "", titulo = "", detalle = "" } = {}) {
  const deMeta = [titulo, detalle || mensaje].map((t) => String(t ?? "").trim()).filter(Boolean).join(": ");
  const conocido = POR_CODIGO_COMPLETO[`${Number(codigo)}/${Number(subcodigo)}`] || POR_SUBCODIGO[Number(subcodigo)] || POR_CODIGO[Number(codigo)]
    || POR_PALABRAS.find(([re]) => re.test(sinTildes(`${titulo} ${detalle} ${mensaje}`)))?.[1] || "";
  if (!conocido) return "";
  return deMeta ? `${conocido} (Meta dijo: «${deMeta.slice(0, 300)}»)` : conocido;
}
