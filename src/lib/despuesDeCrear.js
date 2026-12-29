// ============================================================
// DESPUÉS DE CREAR una campaña: qué quedó en Meta, qué no y qué falta hacer a mano (28 de diciembre)
//
// Crear no es «Meta dijo que sí»: lo que se pidió puede haber quedado distinto (un extra que Meta no aceptó y el
// servidor quitó para no dejar a la agencia sin campaña) y hay cosas que el calendario nunca hace (el saludo de
// WhatsApp, encender). El servidor vuelve a LEER la campaña recién creada y esto la compara con el borrador:
//
//   quedo     lo que se pidió y se comprobó en la lectura
//   noQuedo   lo que se pidió y Meta no dejó (con dónde se arregla a mano)
//   aMano     lo que siempre hace una persona
//
// PURA. `leido` es la campaña como la da la Graph API ({ status, adsets: { data }, ads: { data } }) o null si no se
// pudo volver a leer: entonces nada se da por comprobado y se dice.
//
// SIN PROBAR contra Meta real: la forma de lo leído es la de su documentación. Lo que no venga, no se afirma.
// ============================================================

import { normalizarBorrador, destinoDe, etiquetasDelAnuncio, MAX_CONJUNTOS, anunciosDelConjunto, variantesDe, whatsappDe, verWhatsApp, conFeedEHistorias } from "./anuncios.js";

const lista = (x) => (Array.isArray(x) ? x : Array.isArray(x?.data) ? x.data : []);
const objeto = (x) => {
  if (x && typeof x === "object") return x;
  try { return JSON.parse(x) ?? {}; } catch { return {}; }
};
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/**
 * @param borrador  el borrador que se creó
 * @param leido     la campaña leída de Meta tras crearla, o null
 * @param avisos    lo que el servidor tuvo que quitar: { retoquesSinApagar, anadidosSinApagar, conWhatsApp }
 * @returns { leido: boolean, quedo: string[], noQuedo: string[], aMano: string[] }
 */
export function comprobarLoCreado({ borrador: entrada = {}, leido = null, avisos = {} } = {}) {
  const b = normalizarBorrador(entrada);
  const whatsapp = destinoDe(b) === "whatsapp";
  const nConjuntos = Math.min(b.conjuntos.length, MAX_CONJUNTOS);
  const nAnuncios = Array.from({ length: nConjuntos }, (_, i) => anunciosDelConjunto(b, i).length).reduce((x, y) => x + y, 0);
  const quedo = [];
  const noQuedo = [];
  const aMano = [];
  const hay = leido && typeof leido === "object";
  const conjuntos = hay ? lista(leido.adsets) : [];
  const anuncios = hay ? lista(leido.ads) : [];

  if (hay) {
    const enPausa = String(leido.status ?? "").toUpperCase() === "PAUSED";
    if (enPausa) quedo.push("La campaña está en pausa: no gasta hasta que la enciendas.");
    if (b.enCampana && conjuntos.length && [...conjuntos, ...anuncios].every((x) => String(x?.status ?? "").toUpperCase() === "PAUSED")) quedo.push(`Los conjuntos nuevos y sus anuncios están en pausa dentro de «${b.enCampana.nombre}»; lo que ya corría no se tocó.`);
    if (conjuntos.length === nConjuntos && anuncios.length === nAnuncios) {
      quedo.push(`Se crearon ${plural(nConjuntos, "conjunto", "conjuntos")} y ${plural(nAnuncios, "anuncio", "anuncios")}, como en el borrador.`);
    } else if (conjuntos.length || anuncios.length) {
      noQuedo.push(`El borrador pedía ${plural(nConjuntos, "conjunto", "conjuntos")} y ${plural(nAnuncios, "anuncio", "anuncios")} y en Meta se leen ${conjuntos.length} y ${anuncios.length}. Ábrela en el Ads Manager y mira qué falta.`);
    }
  }

  // Las ubicaciones: todas menos WhatsApp.
  const plataformas = conjuntos.map((c) => objeto(c?.targeting).publisher_platforms).filter(Array.isArray);
  const sinWhatsApp = plataformas.length === conjuntos.length && conjuntos.length > 0 && plataformas.every((p) => !p.includes("whatsapp"));
  if (avisos.conWhatsApp || (hay && conjuntos.length > 0 && !sinWhatsApp)) {
    noQuedo.push("Las ubicaciones quedaron en automático, con WhatsApp incluido. Quítalo a mano: en cada conjunto → Ubicaciones → Manual → desmarca WhatsApp y deja las demás.");
  } else if (sinWhatsApp && conjuntos.every((c) => conFeedEHistorias(objeto(c?.targeting)))) {
    quedo.push("Los anuncios salen en el feed, las historias y los reels de Facebook e Instagram, y no en WhatsApp.");
  } else if (sinWhatsApp) {
    noQuedo.push("No se ve encendido el feed o las historias. Míralo a mano: en cada conjunto → Ubicaciones → marca feeds e historias.");
  }

  // Los retoques automáticos de Meta.
  if (b.retoques !== "meta") {
    const specs = anuncios.map((a) => objeto(objeto(a?.creative).degrees_of_freedom_spec).creative_features_spec).filter((s) => s && typeof s === "object");
    const apagados = specs.length === anuncios.length && anuncios.length > 0
      && specs.every((s) => Object.values(s).length > 0 && Object.values(s).every((v) => String(v?.enroll_status ?? "").toUpperCase() === "OPT_OUT"));
    if (avisos.retoquesSinApagar) {
      noQuedo.push("Meta no aceptó apagar sus retoques automáticos. Apágalos a mano: en cada anuncio → «Mejoras de Advantage+» → desmarca todo menos «Comentarios relevantes».");
    } else if (avisos.anadidosSinApagar) {
      quedo.push("Los retoques automáticos de Meta quedaron apagados (el anuncio sale tal cual).");
      noQuedo.push("Meta no aceptó apagar lo que añade por su cuenta (artículos del catálogo u otra clase de medio). Míralo a mano: en cada anuncio → «Mejoras de Advantage+».");
    } else if (apagados) {
      quedo.push("Los retoques automáticos de Meta quedaron apagados (el anuncio sale tal cual); los comentarios relevantes sí se muestran.");
    } else if (hay && anuncios.length) {
      aMano.push("No se pudo comprobar que los retoques automáticos quedaran apagados: míralo en un anuncio → «Mejoras de Advantage+».");
    }
  }

  // Los textos de cada anuncio (los que Meta combina) y el botón del local.
  const conVarios = b.anuncios.filter((a) => variantesDe(a).varios);
  if (avisos.textosSinSubir) {
    noQuedo.push("Meta no aceptó varios textos por anuncio: cada uno quedó con el primero. Los demás están en el borrador; añádelos a mano en el Ads Manager, en cada anuncio → «Añadir opción de texto».");
  } else if (conVarios.length && hay && anuncios.length) {
    const n = anuncios.filter((a) => lista(objeto(objeto(a?.creative).asset_feed_spec).bodies).length > 0).length;
    if (n) quedo.push(`${plural(n, "anuncio lleva", "anuncios llevan")} varios textos o títulos: Meta enseña a cada persona la combinación que mejor funciona.`);
    else aMano.push("No se pudo comprobar que subieran todos los textos: míralo en un anuncio → «Texto principal».");
  }
  if (b.anuncios.some((a) => a.formato === "carrusel" && (variantesDe(a).textos.length > 1))) aMano.push("Los carruseles suben con un solo texto: si quieres más, añádelos en el Ads Manager.");
  if (avisos.sinMapa) noQuedo.push("Meta no aceptó el botón «Cómo llegar»: quedó «Más información», que abre Google Maps.");
  if (destinoDe(b) === "formulario") aMano.push("Haz una prueba del formulario antes de encender (en el Administrador de anuncios, «Vista previa») y decide quién contesta los contactos y en cuánto tiempo.");

  // Las etiquetas de seguimiento de los enlaces (sólo a la web).
  const pedidas = b.anuncios.some((a, i) => etiquetasDelAnuncio(b, a, i));
  if (pedidas && hay && anuncios.length) {
    const conEtiquetas = anuncios.every((a) => String(objeto(a?.creative).url_tags ?? "").includes("utm_"));
    if (conEtiquetas) quedo.push("Los enlaces llevan sus etiquetas de seguimiento (campaña y anuncio).");
    else noQuedo.push("Las etiquetas de seguimiento no se leen en los anuncios. Ponlas a mano: en cada anuncio → Seguimiento → «Parámetros de URL».");
  }

  if (!hay) aMano.push("No se pudo volver a leer la campaña en Meta para comprobarla: ábrela en el Ads Manager y mira que tenga sus conjuntos y sus anuncios.");
  if (whatsapp) {
    // El número con el que quedó de verdad: si no es, hay que crearla otra vez (Meta no deja cambiarlo).
    const pedido = whatsappDe(b.whatsapp);
    const enMeta = [...new Set(conjuntos.map((c) => whatsappDe(objeto(c?.promoted_object).whatsapp_phone_number)))];
    const otros = enMeta.filter((n) => n && n !== pedido);
    if (pedido && otros.length) noQuedo.push(`El número de WhatsApp: pediste ${verWhatsApp(pedido)} y quedó ${otros.map(verWhatsApp).join(", ")}. Meta no deja cambiarlo: no la enciendas y créala otra vez.`);
    else if (enMeta.length === 1 && enMeta[0]) quedo.push(`El botón abre WhatsApp con el ${verWhatsApp(enMeta[0])}.${pedido ? "" : " Lo puso Meta: si no es ése, no se puede cambiar; crea la campaña otra vez con el número escogido."}`);
    else aMano.push(`Mira el número de WhatsApp en el conjunto antes de encender${pedido ? `: tiene que ser ${verWhatsApp(pedido)}` : ": lo puso Meta y puede no ser el de la página"}. Si no es, no se puede cambiar: hay que crearla otra vez.`);
    aMano.push("Revisa el saludo y el mensaje ya escrito del chat: en el Ads Manager, en cada anuncio → «Plantilla de mensaje». Que el mensaje ya escrito nombre el producto, para saber de qué anuncio viene cada conversación.");
    aMano.push("Las preguntas frecuentes del chat déjalas sólo en campañas para quien ya conoce la marca: a quien llega por primera vez lo distraen de escribir.");
  }
  aMano.push("Mira la vista previa de cada anuncio en historias y reels: si la pieza se corta, súbele ahí una versión vertical.");
  return { leido: Boolean(hay), quedo, noQuedo, aMano };
}

/** Los campos que se piden a Meta para comprobar la campaña recién creada (una sola petición). */
export const CAMPOS_COMPROBAR = "status,adsets.limit(20){status,daily_budget,lifetime_budget,targeting,promoted_object},ads.limit(60){status,creative{url_tags,degrees_of_freedom_spec,asset_feed_spec}}";

/** La comprobación, en texto seguido (para Claude y para el historial). Pura. */
export function textoDeLoCreado(c) {
  if (!c) return "";
  const parte = (titulo, items) => (items?.length ? [`${titulo}:`, ...items.map((t) => `· ${t}`)] : []);
  return [...parte("Quedó", c.quedo), ...parte("NO quedó (se arregla a mano)", c.noQuedo), ...parte("Falta hacer a mano", c.aMano)].join("\n");
}
