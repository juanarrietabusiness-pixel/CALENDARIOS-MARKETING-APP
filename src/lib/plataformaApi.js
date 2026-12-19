// ------------------------------------------------------------
// La plataforma, desde el navegador: todas las empresas para quien la lleva (worker/rutas/plataforma.js)
//
// La lista y el detalle son de sólo lectura. Lo que se escribe: las altas (el enlace con el que un emprendedor abre su
// cuenta y su espacio), sus créditos de IA y las redes que el portafolio de la agencia le da (copias: en la agencia no
// se mueve nada).
// ------------------------------------------------------------

import { pedir } from "./db";

export const cargarEspacios = () => pedir("/plataforma/espacios");
export const cargarEspacio = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}`);
export const cargarRegistro = () => pedir("/plataforma/registro");
export const cargarAltas = () => pedir("/plataforma/altas");
export const crearAlta = ({ empresa, email = "", credito, zona = null }) =>
  pedir("/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa, email, credito, zona }) });
/** Los créditos de IA al mes de una empresa (Fase 2). → { plan } */
export const fijarCredito = (id, credito) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/creditos`, { method: "PUT", body: JSON.stringify({ credito }) });
/** Créditos de más sólo para este mes. → { plan } */
export const recargar = (id, usd) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/recargas`, { method: "POST", body: JSON.stringify({ usd }) });
/** Lo que ve el Meta de la agencia y qué tiene esa empresa (Fase 3). → { conectada, propia, delegada, redes, anuncios } */
export const cargarPortafolio = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/redes`);
/** Deja en esa empresa justo estas páginas/Instagram («red:externo») y cuentas publicitarias («act_…»). */
export const asignarPortafolio = (id, { redes, anuncios }) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/redes`, { method: "PUT", body: JSON.stringify({ redes, anuncios }) });
/** Lo que tiene apagado una empresa (0092). → { apagadas: { funciones, modelos } } */
export const cargarFunciones = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/funciones`);
/** Deja apagadas justo esas funciones y esos modelos del Estudio (lo demás, encendido). → { apagadas } */
export const fijarFunciones = (id, { funciones, modelos }) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/funciones`, { method: "PUT", body: JSON.stringify({ funciones, modelos }) });
/** Pone al día el método heredado de esa empresa (lo nuevo y lo mejorado, sin pisar lo suyo). → { empresa, nuevas, mejoras, suyas, estructuras, … } */
export const copiarMetodo = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/metodo`, { method: "POST" });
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
  redes: "Cambió las redes de",
  funciones: "Cambió las funciones de",
  metodo: "Método al día en",
};
// Las que llevan la cifra en el detalle («Floristería · 10 $ al mes»): se cuenta el detalle, no sólo el nombre.
const CON_CIFRA = new Set(["alta-creada", "creditos", "recarga", "redes", "funciones", "metodo"]);
/** Una línea del rastro, en palabras. */
export const textoDelRegistro = (r) =>
  `${ACCIONES[r.accion] ?? r.accion} ${(CON_CIFRA.has(r.accion) ? r.detalle : r.empresa) || r.detalle || r.empresa || ""}`.trim();
