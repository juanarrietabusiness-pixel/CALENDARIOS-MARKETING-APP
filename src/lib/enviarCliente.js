// ============================================================
// «Enviar a cliente»: el enlace por WhatsApp y cuándo lo abrió (puro)
//
// Lo usa el diálogo de enviar (calendario/EnviarCliente.jsx, en diferido): no entra en la carga inicial.
// ============================================================

/**
 * El número de WhatsApp de la ficha del cliente, sólo con dígitos y con su código de país, o "" si no hay. Acepta lo
 * que se escribe a mano («+507 6123-4567», «6123 4567», un enlace wa.me). Un número sin código de país lleva el del
 * país del espacio (Panamá: 8 cifras → 507). Pura.
 */
import { zonaDelEspacio } from "./zona.js";
import { localActual } from "./local.js";

export function numeroWhatsApp(valor = "", local = localActual()) {
  const { prefijo, cifras } = local?.telefono ?? { prefijo: "507", cifras: 8 };
  const texto = String(valor ?? "").trim();
  if (!texto) return "";
  const deEnlace = texto.match(/wa\.me\/(\d+)/i)?.[1] ?? texto.match(/phone=(\d+)/i)?.[1];
  const digitos = (deEnlace ?? texto).replace(/\D/g, "");
  // «+» o un enlace: ya trae su código. El 0 de marcar dentro del país (0412…) no va.
  const suelto = !deEnlace && !texto.startsWith("+") ? digitos.replace(/^0(?=\d+$)/, "") : "";
  if (suelto.length === cifras) return `${prefijo}${suelto}`;
  return digitos.length >= 10 && digitos.length <= 15 ? digitos : "";
}

/** «Abrir en WhatsApp»: wa.me con el número (si lo hay) y el mensaje ya escrito. Pura. */
export function enlaceWhatsApp(numero = "", mensaje = "") {
  const n = numeroWhatsApp(numero);
  return `https://wa.me/${n}?text=${encodeURIComponent(String(mensaje ?? ""))}`;
}

// La zona del espacio (Panamá por defecto, zona.js): se lee al usarla, no al cargar el módulo.
const zona = () => zonaDelEspacio();
const diaEnZona = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: zona(), year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const horaEnZona = (d) => new Intl.DateTimeFormat("es-PA", { timeZone: zona(), hour: "numeric", minute: "2-digit" }).format(d);

/**
 * Cuándo abrió el cliente su enlace, dicho como se dice: «hoy a las 9:12 a. m.», «ayer a las…», «el martes a las…» (en
 * la última semana) o «el 3 de noviembre a las…». La hora es la de Panamá. "" si no hay. Pura.
 */
export function cuandoLoAbrio(iso, ahora = new Date()) {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const hoy = diaEnZona(ahora);
  const ayer = diaEnZona(new Date(ahora.getTime() - 86_400_000));
  const dia = diaEnZona(d);
  const hora = `a las ${horaEnZona(d)}`;
  if (dia === hoy) return `hoy ${hora}`;
  if (dia === ayer) return `ayer ${hora}`;
  if (ahora.getTime() - t < 6 * 86_400_000) {
    return `el ${new Intl.DateTimeFormat("es-PA", { timeZone: zona(), weekday: "long" }).format(d)} ${hora}`;
  }
  return `el ${new Intl.DateTimeFormat("es-PA", { timeZone: zona(), day: "numeric", month: "long" }).format(d)} ${hora}`;
}
