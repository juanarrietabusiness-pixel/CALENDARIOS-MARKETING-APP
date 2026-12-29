// ============================================================
// EL FORMULARIO DE META (para una campaña de clientes potenciales sin web): lo puro
//
// Un formulario es de la PÁGINA de Facebook. Meta no deja cambiarlo ni borrarlo una vez creado (sólo archivarlo): por
// eso se revisa antes y se confirma. Crearlo no gasta.
//
// LOS PERMISOS que pide Meta (además de los de anuncios), dichos en un solo sitio:
//   · Ver y crear formularios: `pages_manage_ads`, `pages_read_engagement`, `pages_show_list` y `ads_management`, y que
//     quien conectó Meta pueda anunciar con esa página.
//   · Traer los contactos aquí: además, `leads_retrieval`. El calendario NO los trae: se ven en Meta.
//   · `pages_manage_ads` y `leads_retrieval` pasan por la revisión de la app de Meta.
//   · Aceptar una vez las condiciones de anuncios de clientes potenciales, con esa página.
// SIN PROBAR contra Meta real.
// ============================================================

export const PERMISOS_FORMULARIOS = Object.freeze(["ads_management", "pages_manage_ads", "pages_read_engagement", "pages_show_list"]);
/** Los que faltan de lo concedido ([] si no se sabe qué hay: se intenta y Meta dice). Pura. */
export const permisosDeFormularioQueFaltan = (concedidos) => (Array.isArray(concedidos) ? PERMISOS_FORMULARIOS.filter((p) => !concedidos.includes(p)) : []);
export const ENLACE_CONDICIONES = "https://www.facebook.com/ads/leadgen/tos";

/** Lo que Meta rellena solo con los datos de la persona. */
export const DATOS_FORMULARIO = Object.freeze([
  { id: "FULL_NAME", nombre: "Nombre completo" },
  { id: "PHONE", nombre: "Teléfono" },
  { id: "EMAIL", nombre: "Correo" },
  { id: "CITY", nombre: "Ciudad" },
]);
export const MAX_PREGUNTAS = 5;
const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const esWeb = (t) => { try { return new URL(String(t)).protocol === "https:"; } catch { return false; } };

export const formularioVacio = () => ({ nombre: "", datos: ["FULL_NAME", "PHONE"], preguntas: [], titulo: "", intro: "", privacidad: "", graciasTitulo: "¡Gracias!", graciasTexto: "Te contactamos muy pronto.", web: "" });

/** El formulario, limpio. `preguntas`: [{ texto, opciones? }]. Pura. */
export function limpiarFormulario(x = {}) {
  const f = { ...formularioVacio(), ...(x && typeof x === "object" ? x : {}) };
  const ids = new Set(DATOS_FORMULARIO.map((d) => d.id));
  return {
    nombre: corto(f.nombre, 100),
    datos: [...new Set((Array.isArray(f.datos) ? f.datos : []).map(String))].filter((d) => ids.has(d)),
    preguntas: (Array.isArray(f.preguntas) ? f.preguntas : []).slice(0, MAX_PREGUNTAS).map((p) => ({
      texto: corto(typeof p === "string" ? p : p?.texto, 200),
      opciones: (Array.isArray(p?.opciones) ? p.opciones : []).map((o) => corto(o, 80)).filter(Boolean).slice(0, 10),
    })).filter((p) => p.texto),
    titulo: corto(f.titulo, 60), intro: corto(f.intro, 300), privacidad: corto(f.privacidad, 500),
    graciasTitulo: corto(f.graciasTitulo, 60), graciasTexto: corto(f.graciasTexto, 200), web: corto(f.web, 500),
  };
}

/** Lo que le falta: [{ campo, mensaje }]. Pura. */
export function validarFormulario(entrada) {
  const f = limpiarFormulario(entrada);
  const e = [];
  if (!f.nombre) e.push({ campo: "nombre", mensaje: "Ponle un nombre al formulario (sólo lo ves tú)." });
  if (!f.datos.includes("PHONE") && !f.datos.includes("EMAIL")) e.push({ campo: "datos", mensaje: "Pide el teléfono o el correo: sin uno de los dos no puedes contestar." });
  if (!esWeb(f.privacidad)) e.push({ campo: "privacidad", mensaje: "Meta exige el enlace a la política de privacidad del negocio (con https://)." });
  if (f.web && !esWeb(f.web)) e.push({ campo: "web", mensaje: "La web del final tiene que ser una dirección con https://." });
  if (f.preguntas.some((p) => p.opciones.length === 1)) e.push({ campo: "preguntas", mensaje: "Una pregunta con opciones lleva dos o más." });
  return e;
}

/** Los parámetros para crearlo en la página. Pura. */
export function cuerpoFormulario(entrada) {
  const f = limpiarFormulario(entrada);
  const preguntas = [
    ...f.preguntas.map((p, i) => ({
      type: "CUSTOM", key: `pregunta_${i + 1}`, label: p.texto,
      ...(p.opciones.length ? { options: p.opciones.map((o, k) => ({ key: `opcion_${k + 1}`, value: o })) } : {}),
    })),
    ...f.datos.map((type) => ({ type })),
  ];
  return {
    name: f.nombre, locale: "ES_LA",
    questions: JSON.stringify(preguntas),
    privacy_policy: JSON.stringify({ url: f.privacidad, link_text: "Política de privacidad" }),
    follow_up_action_url: f.web || f.privacidad,
    ...(f.titulo || f.intro ? { context_card: JSON.stringify({ title: f.titulo || f.nombre, content: [f.intro || f.titulo], style: "PARAGRAPH_STYLE", button_text: "Continuar" }) } : {}),
    ...(f.web ? { thank_you_page: JSON.stringify({ title: f.graciasTitulo || "¡Gracias!", body: f.graciasTexto || "Te contactamos muy pronto.", button_type: "VIEW_WEBSITE", button_text: "Ver la web", website_url: f.web }) } : {}),
  };
}

/** Lo que se confirma antes de crearlo. Pura. */
export function resumenDeFormulario(entrada) {
  const f = limpiarFormulario(entrada);
  const datos = f.datos.map((d) => DATOS_FORMULARIO.find((x) => x.id === d)?.nombre.toLowerCase()).join(", ");
  return `Se crea el formulario «${f.nombre}» en la página de Facebook del cliente: pide ${datos}${f.preguntas.length ? ` y ${f.preguntas.length === 1 ? "1 pregunta" : `${f.preguntas.length} preguntas`} (${f.preguntas.map((p) => `«${p.texto}»`).join(", ")})` : ""}. No gasta. Una vez creado, Meta no deja cambiarlo ni borrarlo: sólo archivarlo y hacer otro.`;
}
