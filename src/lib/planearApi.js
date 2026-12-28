// Cliente de /api/planear/<cliente> (worker/rutas/planear.js): «Planear mi semana / mi mes».
import { pedir } from "./db";

const ruta = (clientId) => `/planear/${encodeURIComponent(clientId)}`;
export const comoEmpezar = (clientId) => pedir(ruta(clientId));
export const simularPlan = (clientId, datos) => pedir(ruta(clientId), { method: "POST", body: JSON.stringify({ ...datos, simular: true }) });
export const ponerPlan = (clientId, datos) => pedir(ruta(clientId), { method: "POST", body: JSON.stringify(datos) });
/** La campaña de un producto: con `simular`, cómo quedaría; sin él, la pone. → { piezas, guia, producto, puestas, primero }. */
export const campanaDeProducto = (clientId, campana) => pedir(ruta(clientId), { method: "POST", body: JSON.stringify({ campana }) });
