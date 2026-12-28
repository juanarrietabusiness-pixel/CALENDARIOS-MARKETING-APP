// ============================================================
// El recorrido de los anuncios de un cliente (GET /api/anuncios/clientes/:c/recorrido): los cinco pasos con su estado.
//
// TODO sale de D1: los números y el plan del mes (las mismas cuentas del plan de campañas), cuántos borradores hay, si
// tiene cuenta publicitaria, lo creado desde la app (historial) y lo último que se leyó de Meta (`en_pauta`, `alertas`,
// `revisada_at`: lo escriben la revisión 3Q y el repaso diario). Abrir el recorrido NO le pregunta nada a Meta.
// Las cuentas, en src/lib/recorridoAnuncios.js.
// ============================================================

import { cicloDelCliente } from "./planCampanas.js";
import { leerNegocio } from "./negocio.js";
import { hoyDe } from "./configIA.js";
import { tieneNumeros } from "../../src/lib/numerosNegocio.js";
import { loQueFalta } from "../../src/lib/planCompleto.js";
import { pasosDelRecorrido, resumenDelRecorrido, anunciosActivosDe } from "../../src/lib/recorridoAnuncios.js";

const leerJSON = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t ?? "") ?? d; } catch { return d; }
};
/** Cuántas filas hay (hasta 100: aquí sólo importa si hay y más o menos cuántas). */
const cuantas = (acceso, tabla, where) => acceso.leerColumnas(tabla, ["id"], where, "created_at desc", 100).then((f) => f.length).catch(() => 0);

export async function recorridoDelCliente(env, acceso, cliente, cuenta) {
  const hoy = await hoyDe(acceso);
  const mes = hoy.slice(0, 7);
  const [ciclo, negocio, borradores, fila, creadas] = await Promise.all([
    cicloDelCliente(env, acceso, cliente, mes, { cuenta }),
    leerNegocio(acceso, cliente.id),
    cuantas(acceso, "anuncios_borradores", { client_id: cliente.id }),
    acceso.leerUno("anuncios_clientes", { client_id: cliente.id }),
    cuantas(acceso, "historial_anuncios", { client_id: cliente.id, accion: "crear" }),
  ]);
  const alertas = leerJSON(fila?.alertas, {});
  const moneda = cuenta?.moneda || ciclo.plan?.moneda || "USD";
  const pasos = pasosDelRecorrido({
    numeroMagico: { ...(ciclo.numeroMagico ?? {}), empezado: tieneNumeros(negocio) },
    plan: ciclo.plan, guardado: ciclo.guardado, falta: loQueFalta(ciclo.plan),
    borradores, cuenta: Boolean(cuenta), creadas,
    activos: anunciosActivosDe(leerJSON(fila?.en_pauta, {})),
    revisadaAt: fila?.revisada_at ?? null,
    graves: Array.isArray(alertas.claves) ? alertas.claves.length : 0,
    hoy, moneda,
  });
  return { mes, pasos, resumen: resumenDelRecorrido(pasos), moneda };
}
