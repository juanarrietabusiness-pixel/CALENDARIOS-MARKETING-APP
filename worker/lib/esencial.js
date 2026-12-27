// ============================================================
// LO ESENCIAL de una marca, en el servidor (0102)
//
// Guarda la ficha corta (`clients.esencial`, src/lib/esencialMarca.js) y, de ella, UNA pauta del cerebro: «Lo esencial
// de la marca». Las pautas son lo que se cumple SIEMPRE (el manual de pieza, el contexto de la IA, el carrusel las
// llevan sin saber de esto), así que no hay que tocar cada motor para que el trato, el objetivo o lo prohibido lleguen.
// La pauta es DERIVADA: se reescribe entera al guardar; quien quiera cambiarla cambia la ficha.
// ============================================================

import { limpiarEsencial, pautaEsencial, cuentasDe, TITULO_PAUTA_ESENCIAL } from "../../src/lib/esencialMarca.js";
import { cuentasDeReferencia } from "../../src/lib/inspiracion.js";
import { guardarNota } from "./cerebro/guardar.js";
import { ahora } from "./ids.js";

const FUENTE = "esencial";
const listaDe = (v) => { if (Array.isArray(v)) return v; try { const x = JSON.parse(v ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };

/** La ficha guardada de un cliente (la fila, tal como sale de D1 o ya parseada). */
export function esencialDe(cliente) {
  const v = cliente?.esencial;
  if (!v) return {};
  if (typeof v === "object") return limpiarEsencial(v);
  try { return limpiarEsencial(JSON.parse(v)); } catch { return {}; }
}

/**
 * Guarda lo esencial de `cliente` (mezclado con lo que había: un paso no borra los demás) y pone al día su pauta.
 * → la ficha tal como quedó. La pauta no detiene el guardado: si el índice del cerebro falla, la ficha ya entró.
 */
export async function guardarEsencial(env, acceso, cliente, entrada, { reemplazar = false } = {}) {
  const previa = esencialDe(cliente);
  const nueva = limpiarEsencial(reemplazar ? entrada : { ...previa, ...(entrada ?? {}) });
  // Las cuentas que dijo mirar pasan a sus CUENTAS de referencia (las que alimentan «Lo mejor»): sólo se añaden, nunca
  // se quita una que puso a mano, y hasta el tope de siempre.
  const antes = cuentasDeReferencia(listaDe(cliente.competidores));
  const cuentas = cuentasDeReferencia([...antes, ...cuentasDe(nueva.cuentas).map((usuario) => ({ red: "instagram", usuario, tipo: "inspiracion" }))]);
  await acceso.actualizar("clients", { id: cliente.id }, {
    esencial: Object.keys(nueva).length ? JSON.stringify(nueva) : null, updated_at: ahora(),
    ...(cuentas.length > antes.length ? { competidores: JSON.stringify(cuentas) } : {}),
  });
  try {
    const texto = pautaEsencial(nueva, { nombre: cliente.name });
    const nota = await acceso.leerUno("cerebro_notas", { client_id: cliente.id, fuente: FUENTE, tipo: "pautas" });
    if (texto) {
      await guardarNota(env, acceso, cliente.id, { id: nota?.id, titulo: TITULO_PAUTA_ESENCIAL, texto, tipo: "pautas", origen: "app", fuente: FUENTE });
    } else if (nota) {
      // Sin nada que decir, la pauta de antes mentiría: se deja dicho que está vacía (borrarla soltaría sus enlaces).
      await guardarNota(env, acceso, cliente.id, { id: nota.id, titulo: TITULO_PAUTA_ESENCIAL, texto: "Sin datos todavía.", tipo: "pautas", origen: "app", fuente: FUENTE });
    }
  } catch (e) {
    console.error("esencial: no se pudo poner al día la pauta", cliente.id, e);
  }
  return nueva;
}
