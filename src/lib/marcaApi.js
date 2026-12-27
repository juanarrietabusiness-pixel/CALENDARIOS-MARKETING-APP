// ============================================================
// Cliente de /api/marca (worker/rutas/marca.js): los estilos de la marca, las temporadas y los cambios de marca
// propuestos por Claude (los aprueba quien lleva la agencia).
// ============================================================

import { pedir } from "./db";

const base = (clientId) => `/marca/${encodeURIComponent(clientId)}/estilos`;

export const leerEstilosMarca = (clientId) => pedir(base(clientId));
export const guardarEstilosMarca = (clientId, cambios) => pedir(base(clientId), { method: "PUT", body: JSON.stringify(cambios) });
export const proponerEstiloMarca = (clientId, estilo) => pedir(`${base(clientId)}/proponer`, { method: "POST", body: JSON.stringify({ estilo }) });
export function subirArchivoEstilo(clientId, estiloId, archivo) {
  const form = new FormData();
  form.append("archivo", archivo);
  return pedir(`${base(clientId)}/${encodeURIComponent(estiloId)}/archivos`, { method: "POST", body: form });
}
export const quitarArchivoEstilo = (clientId, estiloId, clave) =>
  pedir(`${base(clientId)}/${encodeURIComponent(estiloId)}/archivos?clave=${encodeURIComponent(clave)}`, { method: "DELETE" });

export const leerPropuestasMarca = (clientId) => pedir(`/marca/propuestas${clientId ? `?cliente=${encodeURIComponent(clientId)}` : ""}`);
export const decidirPropuestaMarca = (id, accion) => pedir(`/marca/propuestas/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ accion }) });

/** «Tu logo y tus colores»: { logo?, miniatura?, colores? } → el kit, la ficha y la firma de una vez. */
export const guardarIdentidad = (clientId, datos) => pedir(`/marca/${encodeURIComponent(clientId)}/identidad`, { method: "POST", body: JSON.stringify(datos) });
/** La IA mira su Instagram y PROPONE su estilo: `{ kit, dudas, vistas }`. No guarda. */
export const estiloDesdeInstagram = (clientId, usuario = "") => pedir(`/marca/${encodeURIComponent(clientId)}/instagram`, { method: "POST", body: JSON.stringify(usuario ? { usuario } : {}) });
