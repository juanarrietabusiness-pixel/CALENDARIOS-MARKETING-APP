// ============================================================
// El SALUDO de WhatsApp y el mensaje ya escrito de un anuncio que abre un chat
//
//   saludo        lo que lee la persona al abrir el chat («¡Hola! Cuéntanos qué talla buscas»)
//   mensajeChat   lo que ya va escrito en su caja, listo para enviar («Quiero información de los Wipes»): si nombra el
//                 producto, se sabe de qué anuncio vino la conversación
//
// Se escriben para toda la campaña y cada anuncio puede llevar los suyos. En Meta van en `page_welcome_message`, un JSON
// pasado como TEXTO dentro de `link_data` o `video_data` del creativo. La documentación lo enseña para WhatsApp con una
// imagen; en video y en carrusel no lo dice. Si Meta lo rechaza, el servidor crea el anuncio sin él y lo avisa.
// PURO.
// ============================================================

/** Tope propio (Meta no publica el suyo): en el teléfono, más largo ya no se lee. */
export const MAX_SALUDO = 300;

const limpio = (t) => String(t ?? "").trim();

/** Lo que le toca a un anuncio: lo suyo o, si no, lo de la campaña → { saludo, mensaje }. */
export const saludoDe = (b, a) => ({ saludo: limpio(a?.saludo) || limpio(b?.saludo), mensaje: limpio(a?.mensajeChat) || limpio(b?.mensajeChat) });

/** Lo que falta para poder mandarlo, o "". Van los dos o ninguno: sin ellos, Meta pone los suyos. */
export function faltaDelSaludo(b, a) {
  const { saludo, mensaje } = saludoDe(b, a);
  if (!saludo && !mensaje) return "";
  if (!saludo) return "Hay un mensaje ya escrito, pero falta el saludo de WhatsApp.";
  if (!mensaje) return "Hay un saludo de WhatsApp, pero falta el mensaje ya escrito del cliente.";
  if (saludo.length > MAX_SALUDO || mensaje.length > MAX_SALUDO) return `El saludo y el mensaje ya escrito llevan como mucho ${MAX_SALUDO} caracteres cada uno.`;
  return "";
}

/** El valor de `page_welcome_message`, o "" si no hay nada que mandar. */
export function paraMeta(b, a) {
  const { saludo, mensaje } = saludoDe(b, a);
  if (!saludo || !mensaje) return "";
  return JSON.stringify({
    type: "VISUAL_EDITOR", version: 2, landing_screen_type: "welcome_message", media_type: "text",
    text_format: { customer_action_type: "autofill_message", message: { autofill_message: { content: mensaje }, text: saludo } },
  });
}

/** Lo que Meta devuelve al leer el creativo (`object_story_spec`) → { saludo, mensaje }, o null si no trae nada. */
export function leidoDeMeta(historia) {
  const objeto = (x) => { if (x && typeof x === "object") return x; try { return JSON.parse(x) ?? {}; } catch { return {}; } };
  const h = objeto(historia);
  const m = objeto(objeto(h.link_data).page_welcome_message ?? objeto(h.video_data).page_welcome_message)?.text_format?.message;
  return m ? { saludo: limpio(m.text), mensaje: limpio(m.autofill_message?.content) } : null;
}
