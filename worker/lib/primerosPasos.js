// ============================================================
// Lo que tiene listo un cliente (los «primeros pasos»), leído de D1
//
// Lo comparten la pantalla (worker/rutas/primerosPasos.js) y `empezar` del conector corto (worker/lib/mcpNegocio.js).
// ============================================================

import { productosActivos } from "../../src/lib/estudioMercado.js";
import { estadoDePrimerosPasos } from "../../src/lib/primerosPasos.js";

const leerJSON = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t) ?? d; } catch { return d; }
};
/** ¿Algún día de este mes tiene publicaciones? Sin parsear lo que no hace falta: un mes vacío es «[]». */
const conPublicaciones = (days) => (leerJSON(days, []) ?? []).some((d) => Array.isArray(d?.posts) && d.posts.length > 0);

/** Lo que tiene listo un cliente, leído de D1 → { estado, meses }. */
export async function leerPrimerosPasos(acceso, cliente) {
  const [mercados, fichas, cuentas, meses] = await Promise.all([
    acceso.leerColumnas("mercado_clientes", ["catalogo", "estudio", "borrador"], { client_id: cliente.id }, "created_at asc", 1),
    acceso.leerColumnas("cerebro_notas", ["id"], { client_id: cliente.id, tipo: "ficha" }, "created_at asc", 1),
    acceso.leerColumnas("cuentas_sociales", ["red"], { client_id: cliente.id }),
    acceso.leerColumnas("calendars", ["days"], { client_id: cliente.id }, "year desc, month desc", 3),
  ]);
  const mercado = mercados[0] ?? null;
  const borrador = leerJSON(mercado?.borrador, null);
  return {
    meses,
    estado: estadoDePrimerosPasos({
      cliente,
      productos: mercado ? productosActivos(leerJSON(mercado.catalogo, [])) : [],
      estudio: mercado?.estudio ?? null,
      conBorrador: Boolean(borrador && typeof borrador === "object" && Object.keys(borrador).length),
      conFicha: fichas.length > 0,
      redes: cuentas.map((c) => c.red),
      conMes: meses.some((m) => conPublicaciones(m.days)),
    }),
  };
}
