// ============================================================
// Cliente de /api/formulario (la agencia) y /api/publico-formulario (la página del cliente, sin sesión)
//
// Aparte de db.js a propósito: lo cargan sólo Marca → Formulario, el botón «Enviar formulario» (en diferido, al
// pulsarlo) y la página pública. Ver worker/rutas/formulario.js.
// ============================================================

import { pedir } from "./db.js";

const cuerpo = (metodo, datos) => ({ method: metodo, body: JSON.stringify(datos ?? {}) });
const de = (clientId) => `/formulario/${encodeURIComponent(clientId)}`;
const publico = (testigo) => `/publico-formulario/${encodeURIComponent(testigo)}`;

/** El formulario de un cliente: { estado, testigo, url, respuestas, secciones, progreso, enviadoAt, revisadoAt… }. */
export const formularioDelCliente = (clientId) => pedir(de(clientId));

/** El enlace del formulario (se crea una vez y se reutiliza): { testigo, url }. */
export const enlaceDeFormularioDelCliente = (clientId) => pedir(`${de(clientId)}/enlace`, cuerpo("POST"));

/** «Marcar como revisado». */
export const marcarFormularioRevisado = (clientId) => pedir(`${de(clientId)}/revisado`, cuerpo("POST"));

/** El formulario como lo ve el cliente: { cliente, campos, respuestas, estado, enviadoAt, actualizado }. */
export const formularioPublico = (testigo) => pedir(publico(testigo));

/** Guarda lo que cambió: { ok, estado, actualizado }. */
export const guardarFormularioPublico = (testigo, cambios, sitio = "") => pedir(publico(testigo), cuerpo("PUT", { cambios, sitio }));

/** Guarda y lo envía: queda «por revisar». */
export const enviarFormularioPublico = (testigo, cambios, sitio = "") => pedir(`${publico(testigo)}/enviar`, cuerpo("POST", { cambios, sitio }));

/**
 * «Enviar formulario»: crea (o reutiliza) el enlace y arma el mensaje para WhatsApp. → { enlace, texto }. No copia:
 * quien llama decide (y si el navegador no deja, enseña el texto para copiarlo a mano).
 */
export async function mensajeDelFormulario(client) {
  const { mensajeFormulario, enlaceDeFormulario } = await import("./formularioEnlace.js");
  const r = await enlaceDeFormularioDelCliente(client.id);
  // Con el origen de la pestaña, como la voz: detrás de `wrangler dev` (o de otro dominio) el del Worker no es el que abre
  // el cliente.
  const enlace = enlaceDeFormulario(window.location.origin, r.testigo);
  return { enlace, texto: mensajeFormulario({ marca: client.name, enlace }) };
}
