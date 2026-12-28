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
// Hay un TERCER caso, que no es ninguno de los dos: la CUENTA RESTRINGIDA. Meta no rechaza un anuncio: frena la cuenta
// entera (o la página, o el negocio). Ahí no sirve corregir ni volver a subir nada: se resuelve primero la
// restricción, y NUNCA se abre otra cuenta para seguir anunciando (Meta lo toma como saltársela y cierra las dos).
//
// LAS CAUSAS PROBABLES. Meta casi nunca dice qué frase fue. Con el texto del anuncio rechazado (`textos`), la misma
// vara de la revisión antes de publicar (lib/politicasAnuncio.js) ordena lo que más probablemente lo tumbó, con la
// frase exacta, y recuerda mirar lo que no se puede leer desde aquí: la imagen y la página a la que lleva. Siempre se
// dice que son PROBABLES: la causa oficial es la que Meta escribe en «Calidad de la cuenta».
//
// SIN PROBAR contra Meta real: la forma de esos dos campos es la de su documentación. Si no llegan (o llegan con otra
// forma), queda el aviso de siempre con «el motivo está en el Ads Manager».
// ============================================================

import { causasProbables, MIRAR_EN_LA_PIEZA } from "./politicasAnuncio.js";

const OFICIAL = "Estas causas son las PROBABLES, leídas en el texto del anuncio. La oficial es la que escribe Meta: está en Meta Business Suite → Calidad de la cuenta, en el anuncio rechazado.";
// Palabras con las que Meta dice que el freno es de la cuenta (o de la página o del negocio), no del anuncio.
const CUENTA_RESTRINGIDA = /account (?:is |has been )?(?:restricted|disabled)|advertising (?:access )?(?:is )?restricted|restricted from advertising|ad account disabled|business (?:is |has been )?restricted|page (?:is |has been )?restricted|cuenta (?:publicitaria )?(?:esta |fue |ha sido )?(?:restringida|inhabilitada|desactivada)|restringid[oa] para anunciar|no puede anunciar|account quality|calidad de la cuenta/;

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
 * Un anuncio rechazado o con problemas, explicado → { tipo: "politicas" | "tecnico" | "cuenta", frase, motivos, pasos, causas? } o null
 * si el anuncio no está rechazado. `estado`: su `effective_status`; `feedback`: su `ad_review_feedback`; `issues`: su
 * `issues_info`. Pura.
 */
export function explicarRechazo({ estado, feedback = null, issues = null, textos = [] } = {}) {
  const e = String(estado ?? "").toUpperCase();
  if (e !== "DISAPPROVED" && e !== "WITH_ISSUES") return null;
  const dePoliticas = motivosDePoliticas(feedback);
  const tecnicos = motivosTecnicos(issues);
  // La cuenta restringida: lo dice Meta en cualquiera de los dos campos. Manda sobre lo demás.
  const todos = [...dePoliticas, ...tecnicos];
  if (CUENTA_RESTRINGIDA.test(sinTildes(todos.join(" ")))) {
    return {
      tipo: "cuenta", motivos: todos.slice(0, MAX_MOTIVOS),
      frase: `Meta no muestra este anuncio porque la cuenta (o la página) tiene una restricción, no por el anuncio: «${todos[0]}»`,
      pasos: [
        "Resuelve primero la restricción: entra a Meta Business Suite → Calidad de la cuenta, mira qué pide Meta (confirmar la identidad, un pago, o una revisión) y solicita la revisión ahí.",
        "No abras otra cuenta publicitaria ni otra página para seguir anunciando mientras tanto: Meta lo toma como saltarse la restricción y cierra también la nueva.",
        "No hace falta tocar ni volver a subir este anuncio: cuando Meta levante la restricción, vuelve a salir.",
      ],
    };
  }
  // Con problemas y, además, un motivo de políticas escrito: manda lo de políticas (hay que tocar el anuncio).
  const politicas = e === "DISAPPROVED" || (dePoliticas.length > 0 && !tecnicos.length);
  if (politicas) {
    // Lo que más probablemente lo tumbó, con la frase exacta del anuncio; y lo que desde aquí no se puede leer.
    const causas = causasProbables(textos);
    const probables = causas.length
      ? [
        `${causas.length === 1 ? "La causa más probable, por el texto" : "Las causas más probables, por el texto y en este orden"}: ${causas.map((c, i) => (causas.length > 1 ? `${i + 1}) ${c.texto}` : c.texto)).join(" ")}`,
        `Mira también lo que desde aquí no se puede leer. En la imagen o el video: ${MIRAR_EN_LA_PIEZA}. En la página a la que lleva: que abra, que diga lo mismo que el anuncio y que no prometa de más.`,
        OFICIAL,
      ]
      : [
        `Meta mira tres cosas juntas: el texto, la imagen o el video (${MIRAR_EN_LA_PIEZA}) y la página a la que lleva (que abra y diga lo mismo que el anuncio). Repásalas las tres.`,
        "La causa oficial está en Meta Business Suite → Calidad de la cuenta, en el anuncio rechazado.",
      ];
    return {
      tipo: "politicas", motivos: dePoliticas, causas,
      frase: dePoliticas.length
        ? `Meta rechazó este anuncio por sus políticas. Su motivo: «${dePoliticas[0]}»`
        : "Meta rechazó este anuncio por sus políticas. El motivo exacto está en el Ads Manager, en la columna «Entrega».",
      pasos: [
        ...consejosDe(dePoliticas, CONSEJOS_POLITICAS),
        ...probables,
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
export const rechazoDelAnuncio = (a) => explicarRechazo({
  estado: a?.effective_status ?? a?.status, feedback: a?.ad_review_feedback, issues: a?.issues_info,
  // El texto del anuncio rechazado (lo trae `motivosDeRechazo` del servidor, sólo para los rechazados).
  textos: [a?.textoRechazado?.cuerpo ?? a?.creative?.body, a?.textoRechazado?.titulo ?? a?.creative?.title].filter(Boolean),
});
