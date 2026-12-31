// ============================================================
// Cliente de /api/anuncios/clientes/<c>/ciclo: el plan de campañas de un mes y su guía (worker/lib/planCampanas.js)
// ============================================================

import { pedir } from "./db";
import { enSuCuenta } from "./cuentaActiva";

const ruta = (clientId, q = "") => enSuCuenta(clientId, `/anuncios/clientes/${encodeURIComponent(clientId)}/ciclo${q}`);

/** El plan del mes, lo guardado de su guía y cuánto va marcado → { plan, guardado, avance }. */
// `canal` (sólo con un cliente que vende por WhatsApp y por la web): de qué canal es el ciclo; "" el principal.
export const leerCiclo = (clientId, mes, canal = "") => pedir(ruta(clientId, `?mes=${encodeURIComponent(mes)}${canal ? `&canal=${encodeURIComponent(canal)}` : ""}`));

/** Marcar o desmarcar pasos de la guía (se funde con lo de los demás) → { guardado }. */
export const marcarPasos = (clientId, mes, marcar, canal = "") => pedir(ruta(clientId), { method: "PUT", body: JSON.stringify({ mes, marcar, canal }) });

/** Cambiar los ajustes del plan (la temporada, la inversión a mano): rehace el plan → { plan, guardado, avance }. */
export const guardarAjustesCiclo = (clientId, mes, ajustes, canal = "") => pedir(ruta(clientId), { method: "PUT", body: JSON.stringify({ mes, ajustes, canal }) });

/** Lo decidido de los anuncios: { "<campaña>:a<n>": { pieza | nuevo, como, textos, editado } | null } → { plan, guardado, avance, enPublicaciones }. */
export const guardarAnunciosCiclo = (clientId, mes, anuncios, canal = "") => pedir(ruta(clientId), { method: "PUT", body: JSON.stringify({ mes, anuncios, canal }) });

/** El reparto a mano del cliente (que suma 100) o null para volver al estándar → { plan, guardado, avance }. */
export const guardarRepartoCiclo = (clientId, mes, reparto, canal = "") => pedir(ruta(clientId), { method: "PUT", body: JSON.stringify({ mes, reparto, canal }) });

/** Los textos de unos anuncios por la IA → { escritos, enPublicaciones, plan, guardado, avance }. */
export const escribirTextosCiclo = (clientId, mes, escribir, { reescribir = false, canal = "" } = {}) =>
  pedir(ruta(clientId), { method: "POST", body: JSON.stringify({ mes, escribir, reescribir, canal }) });

/** «¿Sus clientes vuelven a comprar?» ("si" | "no"): queda en los números del cliente y el plan se rehace → { plan, guardado, avance }. */
export const guardarRecompraCiclo = (clientId, mes, recompra, canal = "") => pedir(ruta(clientId), { method: "PUT", body: JSON.stringify({ mes, recompra, canal }) });
