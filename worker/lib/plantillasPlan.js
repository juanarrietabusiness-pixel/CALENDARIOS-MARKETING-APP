// ============================================================
// Las plantillas de plan del espacio, leídas de D1 (las de arranque con lo cambiado y las propias)
//
// Lo puro (las de arranque, limpiar, juntar) está en src/lib/plantillasPlan.js. Lo leen la ruta
// /api/plantillas-plan (worker/rutas/plantillas.js) y el conector de Claude (preparar_mes, en
// worker/lib/herramientasTextos.js), que necesita resolver la plantilla de la empresa como la pantalla.
// ============================================================

import { plantillasDisponibles } from "../../src/lib/plantillasPlan.js";
import { plantillasOcultasDe } from "./plataforma.js";

/** Una fila de `plantillas_plan` → la plantilla (con su id de plantilla, no el de la fila). */
const deFila = (f) => {
  let d = {};
  try { d = JSON.parse(f.datos); } catch { /* fila rota: se queda sin datos y la limpieza la descarta */ }
  return { ...d, id: f.plantilla_id };
};

/**
 * Las plantillas de plan del espacio: las de arranque (con lo que se cambió) y las propias, limpias. Con `env`, sin las
 * que la plataforma no le da a esta empresa (0100: por su plan o quitadas a mano); la agencia las ve todas.
 */
export async function plantillasDelEspacio(acceso, env = null) {
  const lista = plantillasDisponibles((await acceso.leer("plantillas_plan", {})).map(deFila));
  if (!env?.DB) return lista;
  const ocultas = await plantillasOcultasDe(env.DB, acceso.ownerId).catch(() => new Set());
  return ocultas.size ? lista.filter((p) => !ocultas.has(p.id)) : lista;
}
