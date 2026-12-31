// ============================================================
// La cuenta publicitaria con la que se está trabajando, por cliente (0111)
//
// Sólo cuenta para un cliente con VARIAS: con una, aquí no hay nada y las direcciones salen como siempre. La escoge
// `SelectorCuenta` (o el `?cuenta=act_…` de un enlace) y las llamadas de anuncios la añaden solas con `enSuCuenta`: así
// ninguna pantalla puede olvidarse de decir en cuál trabaja. Vive en memoria: al recargar, vuelve a la primera.
// ============================================================

import { cuentasDe } from "./cuentasAnuncios.js";

const activas = new Map();

export const cuentaActiva = (clientId) => activas.get(clientId) ?? "";
export function ponerCuentaActiva(clientId, externoId) {
  if (externoId) activas.set(clientId, externoId); else activas.delete(clientId);
}

/** La ruta de un cliente con su cuenta activa (`cuenta=act_…`), si la hay. */
export function enSuCuenta(clientId, ruta) {
  const cuenta = cuentaActiva(clientId);
  return cuenta ? `${ruta}${ruta.includes("?") ? "&" : "?"}cuenta=${encodeURIComponent(cuenta)}` : ruta;
}

/** La que pide el enlace que se abrió (`?cuenta=`), o "". */
export const cuentaDelEnlaceAbierto = () => {
  const c = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("cuenta") ?? "";
  return /^act_\d{1,30}$/.test(c) ? c : "";
};

/** La cuenta de un cliente con la que se trabaja: la escogida o la primera; null si no tiene. */
export function cuentaEnUso(cuentas, clientId) {
  const suyas = cuentasDe(cuentas, clientId);
  return suyas.find((c) => c.externoId === cuentaActiva(clientId)) ?? suyas[0] ?? null;
}
