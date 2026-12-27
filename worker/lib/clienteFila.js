// ============================================================
// La fila de un cliente al salir del Worker, y las columnas de su plan semanal al guardarlo
//
// Lo comparten la ruta (worker/rutas/datos.js), «Planear» y el conector: los tres devuelven y difunden al cliente con la
// MISMA forma (en D1 el jsonb es texto: sin esto `kit_marca` llegaría al navegador como una cadena).
// ============================================================

import { ahora } from "./ids.js";
import { limpiarPlanSemanal } from "../../src/lib/planSemanal.js";
import { limpiarPlanCliente } from "../../src/lib/plantillasPlan.js";
import { limpiarRitmo } from "../../src/lib/pilares.js";

export const JSON_CLIENTES = ["ideas_bank", "saved_categories", "weekly_structure", "meta_recipe", "competidores", "esencial", "fechas_especiales", "kit_marca", "ritmo_contenido", "plan_contenido", "notas_semana", "dias_trabajo", "plan_semanal"];

/** Las columnas de texto con JSON, parseadas (una que no se entienda, null); los booleanos 0/1, como booleanos. */
export function parsear(fila, columnas, booleanos = []) {
  if (!fila) return fila;
  const salida = { ...fila };
  for (const c of columnas) {
    if (typeof salida[c] === "string") {
      try { salida[c] = JSON.parse(salida[c]); } catch { salida[c] = null; }
    }
  }
  for (const b of booleanos) {
    if (salida[b] !== null && salida[b] !== undefined) salida[b] = salida[b] === 1 || salida[b] === true;
  }
  return salida;
}

export const salidaDeCliente = (f) => parsear(f, JSON_CLIENTES);

/** Lo que da `planSemanalParaGuardar`, limpio y en columnas de `clients`; null si no trae plan. Pura salvo la hora. */
export function columnasDelPlan(datos) {
  const ps = limpiarPlanSemanal(datos?.planSemanal);
  if (!ps) return null;
  const plan = limpiarPlanCliente(datos.planContenido);
  return {
    plan_semanal: JSON.stringify(ps),
    plan_contenido: plan.plantilla || plan.personalizada ? JSON.stringify(plan) : null,
    ritmo_contenido: datos.ritmoContenido && typeof datos.ritmoContenido === "object" ? JSON.stringify(limpiarRitmo(datos.ritmoContenido)) : null,
    notas_semana: ps.notas ? JSON.stringify(ps.notas) : null,
    updated_at: ahora(),
  };
}
