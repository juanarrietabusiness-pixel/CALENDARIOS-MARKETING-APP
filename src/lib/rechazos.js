// ============================================================
// Un anuncio RECHAZADO, explicado (28 de diciembre)
//
// Meta marca un anuncio de dos maneras distintas y hasta ahora se decían igual («revísalo en el Ads Manager»):
//
//   · DISAPPROVED  lo rechazó por sus POLÍTICAS (lo que dice o enseña). Hay que corregir el anuncio.
//   · WITH_ISSUES  hay un problema TÉCNICO (el pago, la página, el píxel, el público). El anuncio está bien: se
//                  arregla la cuenta o la configuración y vuelve a salir solo.
//
// Esto junta el motivo que da Meta (`ad_review_feedback` y `issues_info` del anuncio, que llegan en el idioma de la
// cuenta) con qué hacer, en palabras de la agencia. El motivo se enseña tal cual lo escribe Meta; el consejo sale de
// palabras sueltas de ese motivo. PURA.
//
// SIN PROBAR contra Meta real: la forma de esos dos campos es la de su documentación. Si no llegan (o llegan con otra
// forma), queda el aviso de siempre con «el motivo está en el Ads Manager».
// ============================================================

const MAX_MOTIVOS = 3;
const corto = (t, n = 300) => { const s = String(t ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Palabras del motivo (en inglés o en español) → qué corregir.
const CONSEJOS_POLITICAS = Object.freeze([
  [/personal|attribute|atribut/, "No le digas a quien lee nada de su salud, su cuerpo, su dinero o su situación: habla del producto."],
  [/health|salud|unrealistic|before.and.after|antes y despues|weight|peso|cosmetic/, "Quita las promesas de resultado y las imágenes de «antes y después»."],
  [/mislead|false|engan|fraud|scam|deceptive|unacceptable business/, "Quita lo que no se pueda demostrar: precios, descuentos y resultados tienen que ser los reales."],
  [/landing|destination|non.?functional|pagina de destino|\burl\b/, "Revisa la página a la que lleva el anuncio: que abra, que cargue y que muestre lo mismo que promete."],
  [/adult|sexual|nudity|desnud/, "Cambia la imagen por una sin piel de más ni poses sugerentes."],
  [/trademark|copyright|intellectual|third.party|marca registrada|propiedad intelectual/, "Quita logos, música o imágenes de marcas que no sean del cliente."],
  [/special ad categor|categoria especial|credit|housing|employment|social issue|politic/, "Marca la categoría especial de la campaña (crédito, empleo, vivienda o política) y vuelve a crearla."],
  [/profan|grammar|low.quality|baja calidad|sensational|clickbait|engagement bait/, "Reescribe el texto sin exageraciones, sin mayúsculas de más y sin pedir «me gusta» o comentarios."],
  [/alcohol|tobacco|drug|weapon|gambl|tabaco|armas|apuestas|supplement|suplement/, "Ese tipo de producto tiene reglas propias en Meta: mira si se puede anunciar en el país y con qué permisos."],
]);
const CONSEJOS_TECNICOS = Object.freeze([
  [/payment|billing|pago|factur|funding|saldo/, "Revisa la forma de pago en el Administrador de anuncios → Facturación."],
  [/whatsapp/, "Revisa que la página tenga su número de WhatsApp conectado y que sea el correcto."],
  [/instagram/, "Revisa que la cuenta de Instagram siga conectada a la página y a la cuenta publicitaria."],
  [/\bpage\b|pagina|unpublished|no publicada/, "Revisa que la página de Facebook esté publicada y que la agencia siga teniendo permiso sobre ella."],
  [/pixel|dataset|conversion/, "Revisa el píxel en el Administrador de eventos: que exista y que siga compartido con la cuenta."],
  [/audience|publico|too small|muy pequen/, "Revisa el público del conjunto: puede haberse borrado o ser demasiado pequeño."],
  [/permission|permiso|access|acceso|role/, "Revisa que quien conectó Meta siga teniendo un papel en la cuenta publicitaria."],
]);

const consejosDe = (motivos, tabla) => {
  const texto = sinTildes(motivos.join(" "));
  return [...new Set(tabla.filter(([re]) => re.test(texto)).map(([, consejo]) => consejo))].slice(0, 2);
};

/** Los motivos que escribió Meta al rechazar por políticas: `ad_review_feedback` → ["Política: explicación"]. */
function motivosDePoliticas(feedback) {
  const salida = [];
  const recorrer = (o) => {
    if (!o || typeof o !== "object") return;
    for (const [clave, valor] of Object.entries(o)) {
      if (typeof valor === "string" && valor.trim()) salida.push(corto(/^\d+$/.test(clave) ? valor : `${clave}: ${valor}`));
      else recorrer(valor);
    }
  };
  recorrer(feedback?.global ?? feedback);
  return [...new Set(salida)].slice(0, MAX_MOTIVOS);
}

/** Los problemas técnicos que escribió Meta: `issues_info` → ["Resumen: mensaje"]. */
function motivosTecnicos(issues) {
  const lista = Array.isArray(issues) ? issues : Array.isArray(issues?.data) ? issues.data : [];
  return [...new Set(lista.map((i) => corto([i?.error_summary, i?.error_message].filter(Boolean).join(": "))).filter(Boolean))].slice(0, MAX_MOTIVOS);
}

/**
 * Un anuncio rechazado o con problemas, explicado → { tipo: "politicas" | "tecnico", frase, motivos, pasos } o null
 * si el anuncio no está rechazado. `estado`: su `effective_status`; `feedback`: su `ad_review_feedback`; `issues`: su
 * `issues_info`. Pura.
 */
export function explicarRechazo({ estado, feedback = null, issues = null } = {}) {
  const e = String(estado ?? "").toUpperCase();
  if (e !== "DISAPPROVED" && e !== "WITH_ISSUES") return null;
  const dePoliticas = motivosDePoliticas(feedback);
  const tecnicos = motivosTecnicos(issues);
  // Con problemas y, además, un motivo de políticas escrito: manda lo de políticas (hay que tocar el anuncio).
  const politicas = e === "DISAPPROVED" || (dePoliticas.length > 0 && !tecnicos.length);
  if (politicas) {
    return {
      tipo: "politicas", motivos: dePoliticas,
      frase: dePoliticas.length
        ? `Meta rechazó este anuncio por sus políticas. Su motivo: «${dePoliticas[0]}»`
        : "Meta rechazó este anuncio por sus políticas. El motivo exacto está en el Ads Manager, en la columna «Entrega».",
      pasos: [
        ...consejosDe(dePoliticas, CONSEJOS_POLITICAS),
        "Corrige lo que señala y súbelo como anuncio NUEVO desde Anuncios → Crear (vuelve a pasar por la revisión antes de publicar). También puedes editarlo en el Ads Manager: al guardar, Meta lo revisa otra vez.",
        "Si crees que Meta se equivocó, pide otra revisión desde el Ads Manager («Solicitar revisión»). No cambies nada mientras tanto.",
      ],
    };
  }
  return {
    tipo: "tecnico", motivos: tecnicos,
    frase: tecnicos.length
      ? `Meta no puede mostrar este anuncio por un problema de la cuenta o de la configuración, no por lo que dice: «${tecnicos[0]}»`
      : "Meta no puede mostrar este anuncio por un problema de la cuenta o de la configuración, no por lo que dice. El detalle está en el Ads Manager, en la columna «Entrega».",
    pasos: [
      ...consejosDe(tecnicos, CONSEJOS_TECNICOS),
      "No hace falta crear el anuncio de nuevo: cuando se arregle, vuelve a salir solo.",
    ],
  };
}

/** Lo mismo, desde el anuncio como lo da la Graph API ({ effective_status, ad_review_feedback, issues_info }). Pura. */
export const rechazoDelAnuncio = (a) => explicarRechazo({ estado: a?.effective_status ?? a?.status, feedback: a?.ad_review_feedback, issues: a?.issues_info });
