// ============================================================
// Los países que se pueden escoger, con sus zonas horarias (puro; la lista de los selectores)
//
// Lo que cada país CAMBIA —fechas, moneda, impuesto, español— está en worker/lib/pais.js y viaja con la sesión
// (`usuario.local`, src/lib/local.js): aquí sólo lo que hace falta para escogerlo.
// ============================================================

import { ZONAS } from "./zona.js";

export const PAISES = Object.freeze([
  ["PA", "Panamá", ["America/Panama"]],
  ["AR", "Argentina", ["America/Argentina/Buenos_Aires"]],
  ["BO", "Bolivia", ["America/La_Paz"]],
  ["BR", "Brasil", ["America/Sao_Paulo"]],
  ["CL", "Chile", ["America/Santiago"]],
  ["CO", "Colombia", ["America/Bogota"]],
  ["CR", "Costa Rica", ["America/Costa_Rica"]],
  ["CU", "Cuba", ["America/Havana"]],
  ["EC", "Ecuador", ["America/Guayaquil"]],
  ["SV", "El Salvador", ["America/El_Salvador"]],
  ["ES", "España", ["Europe/Madrid"]],
  ["US", "Estados Unidos", ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"]],
  ["GT", "Guatemala", ["America/Guatemala"]],
  ["HN", "Honduras", ["America/Tegucigalpa"]],
  ["MX", "México", ["America/Mexico_City", "America/Cancun", "America/Tijuana"]],
  ["NI", "Nicaragua", ["America/Managua"]],
  ["PY", "Paraguay", ["America/Asuncion"]],
  ["PE", "Perú", ["America/Lima"]],
  ["PR", "Puerto Rico", ["America/Puerto_Rico"]],
  ["DO", "República Dominicana", ["America/Santo_Domingo"]],
  ["UY", "Uruguay", ["America/Montevideo"]],
  ["VE", "Venezuela", ["America/Caracas"]],
].map(([id, nombre, zonas]) => Object.freeze({ id, nombre, zonas })));

export const PAIS_POR_DEFECTO = "PA";
export const paisValido = (id) => PAISES.some((p) => p.id === id);
export const zonasDe = (id) => PAISES.find((p) => p.id === id)?.zonas ?? [];

/** Las zonas de un país con su nombre, para el selector (sólo hace falta con más de una). Pura. */
export const opcionesDeZona = (id) => ZONAS.filter((z) => zonasDe(id).includes(z.id));

/** El país de una zona («America/Bogota» → «CO»), o "" si no es de la lista. Pura. */
export const paisDeZona = (zona) => PAISES.find((p) => p.zonas.includes(zona))?.id ?? "";

/** Lo que dice el equipo de quien abre la pantalla: su zona y su país, para proponerlos en el alta. */
export function deEsteEquipo() {
  let zona = "";
  try { zona = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { /* sin Intl: se escoge a mano */ }
  const pais = paisDeZona(zona);
  return { pais, zona: pais ? zona : "" };
}
