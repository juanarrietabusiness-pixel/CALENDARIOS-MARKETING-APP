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
export const crearAlta = ({ empresa, email = "", credito }) =>
  pedir("/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa, email, credito }) });
/** Los créditos de IA al mes de una empresa (Fase 2). → { plan } */
export const fijarCredito = (id, credito) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/creditos`, { method: "PUT", body: JSON.stringify({ credito }) });
/** Créditos de más sólo para este mes. → { plan } */
export const recargar = (id, usd) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/recargas`, { method: "POST", body: JSON.stringify({ usd }) });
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
  creditos: "Cambió los créditos de",
  recarga: "Recargó a",
};
// Las que llevan la cifra en el detalle («Floristería · 10 $ al mes»): se cuenta el detalle, no sólo el nombre.
const CON_CIFRA = new Set(["alta-creada", "creditos", "recarga"]);
/** Una línea del rastro, en palabras. */
export const textoDelRegistro = (r) =>
  `${ACCIONES[r.accion] ?? r.accion} ${(CON_CIFRA.has(r.accion) ? r.detalle : r.empresa) || r.detalle || r.empresa || ""}`.trim();
