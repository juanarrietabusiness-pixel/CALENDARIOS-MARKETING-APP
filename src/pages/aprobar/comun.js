// Lo que comparten las piezas de la página del cliente (Aprobar.jsx, src/pages/aprobar/). Sin JSX.
import { mediosDe } from "../../lib/publicacion";
import { reducida, dePantalla } from "../../lib/reducida";

/** Una llamada a la parte pública de la API. El error lleva `estado` (0: no hubo respuesta, casi siempre la conexión). */
export async function publico(ruta, opciones = {}) {
  let res;
  try {
    res = await fetch(`/api/publico${ruta}`, { ...opciones, headers: opciones.body ? { "Content-Type": "application/json" } : undefined });
  } catch {
    throw Object.assign(new Error("no hay conexión"), { estado: 0 });
  }
  let datos = null;
  try { datos = await res.json(); } catch { /* el borde no siempre devuelve JSON */ }
  if (!res.ok) throw Object.assign(new Error(datos?.error || `El servidor respondió ${res.status}.`), { estado: res.status });
  return datos;
}

/**
 * Quien abre el enlace no tiene sesión: `/api/media/…` le devolvería 401. Los medios se piden por la ruta pública del
 * enlace, que comprueba que pertenezcan a este calendario.
 */
export function srcPublico(src, token) {
  if (typeof src !== "string" || !src.startsWith("/api/media/")) return src;
  return `/api/publico/${encodeURIComponent(token)}/media/${src.slice("/api/media/".length)}`;
}

/** Lo que se PINTA de un medio (nunca el original): la copia de pantalla o, con `mini`, la pequeña. De un video, su portada. */
export function vistaDeMedio(post, medio, token, { mini = false } = {}) {
  const src = medio.tipo === "video" && post?.portada ? post.portada : medio.src;
  return srcPublico((mini ? reducida : dePantalla)(src), token);
}

export function hora12(value) {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  const sufijo = h >= 12 ? "p. m." : "a. m.";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, "0")} ${sufijo}`;
}

// Sólo la primera letra en mayúscula: con `text-transform: capitalize` salía «Viernes, 25 De Septiembre · 9:00 A. M.».
const mayuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");
const enFecha = (f, opciones) => (f ? mayuscula(new Date(`${f}T12:00:00Z`).toLocaleDateString("es-PA", { ...opciones, timeZone: "UTC" })) : "");
export const fechaLarga = (f) => enFecha(f, { weekday: "long", day: "numeric", month: "long" });
export const fechaCorta = (f) => enFecha(f, { weekday: "short", day: "numeric", month: "short" });

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export const ATAJOS_CAMBIO = ["Imagen o video", "Texto", "Fecha u hora", "Hashtags", "Otro"];

export const ETIQUETA_ESTADO = {
  pendiente: "Por revisar",
  aprobada: "Aprobada",
  cambios: "Cambio pedido",
  actualizada: "Actualizada · revísala",
};
export const ICONO_ESTADO = { aprobada: "check", cambios: "pencil", actualizada: "refresh" };

/** En qué punto está una publicación para el cliente. */
export function estadoDe(post, aprobacion) {
  if (!aprobacion) return "pendiente";
  if (aprobacion.estado === "cambios" && post.actualizadaAt && post.actualizadaAt > (aprobacion.timestamp || "")) return "actualizada";
  return aprobacion.estado === "aprobado" ? "aprobada" : "cambios";
}
export const faltaRevisar = (estado) => estado === "pendiente" || estado === "actualizada";

/** Tres piezas del mes para la portada: las primeras del feed con algo que enseñar y, si no llegan, historias. */
export function piezasDePortada(publicaciones) {
  const con = publicaciones.filter((p) => mediosDe(p).length);
  return [...con.filter((p) => p.format !== "historia"), ...con.filter((p) => p.format === "historia")].slice(0, 3);
}
