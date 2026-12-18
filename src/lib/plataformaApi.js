// ------------------------------------------------------------
// La plataforma, desde el navegador: todas las empresas para quien la lleva (worker/rutas/plataforma.js)
//
// Nada de aquí escribe en el espacio de otra empresa: la lista y el detalle son de sólo lectura, y lo único que se crea
// son las altas (el enlace con el que un emprendedor abre su cuenta y su espacio).
// ------------------------------------------------------------

import { pedir } from "./db";

export const cargarEspacios = () => pedir("/plataforma/espacios");
export const cargarEspacio = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}`);
export const cargarRegistro = () => pedir("/plataforma/registro");
export const cargarAltas = () => pedir("/plataforma/altas");
export const crearAlta = ({ empresa, email = "" }) =>
  pedir("/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa, email }) });
export const cancelarAlta = (id) => pedir(`/plataforma/altas/${encodeURIComponent(id)}`, { method: "DELETE" });

/** El enlace del alta: el mismo /invitacion/<testigo> del equipo (el servidor sabe que es un alta). */
export const enlaceDeAlta = (testigo) => `${window.location.origin}/invitacion/${encodeURIComponent(testigo)}`;

/** El mensaje para mandarle el enlace por WhatsApp. */
export const mensajeDeAlta = (empresa, enlace) =>
  `¡Hola! Te comparto tu acceso al calendario de contenido de Juancito Ads para ${empresa}. ` +
  `Entra a este enlace, pon tu correo y una contraseña, y ya tienes tu propio espacio: ${enlace}\n` +
  "El enlace vale una semana y sirve una sola vez.";

/** Cómo se llama un espacio en la lista. */
export function nombreDeEspacio(e) {
  if (!e) return "";
  if (e.agencia) return "Tu agencia";
  return e.empresa || e.fundador || e.correo || "Empresa sin nombre";
}

const ACCIONES = {
  "ver-espacio": "Miró el espacio de",
  "alta-creada": "Dio un alta para",
  "alta-aceptada": "Abrió su cuenta:",
  "alta-cancelada": "Quitó un alta",
};
/** Una línea del rastro, en palabras. */
export const textoDelRegistro = (r) => `${ACCIONES[r.accion] ?? r.accion} ${r.empresa || r.detalle || ""}`.trim();
