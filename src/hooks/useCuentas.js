import { useCallback, useEffect, useMemo, useState } from "react";
import { estadoAnuncios } from "../lib/anunciosApi";
import { cuentasDe } from "../lib/cuentasAnuncios";
import { cuentaActiva, cuentaDelEnlaceAbierto, ponerCuentaActiva } from "../lib/cuentaActiva";

// ============================================================
// Las cuentas publicitarias de un cliente y en cuál se trabaja (0111)
//
// Con una sola, todo queda como siempre. La escogida se recuerda en lib/cuentaActiva.js, que las llamadas añaden solas.
// `clave` cambia con ella: puesta de `key`, la pantalla se monta de nuevo y no queda nada de la otra cuenta. `lista`: ya
// se sabe cuántas hay (antes no se pinta nada: un botón pulsado a destiempo iría a la cuenta que no es).
// ============================================================

/** `dadas`: las de `estadoAnuncios` si la pantalla ya las leyó (null mientras llegan); sin él, las lee aquí. */
export function useCuentas(clientId, pulso = 0, dadas = undefined) {
  const [leidas, setTodas] = useState(null);
  const todas = dadas === undefined ? leidas : dadas;
  const propias = dadas === undefined;
  const [elegida, setElegida] = useState({ clientId: "", cuenta: "" });
  useEffect(() => {
    if (!propias) return undefined;
    let vivo = true;
    estadoAnuncios().then((e) => { if (vivo) setTodas(e.cuentas ?? []); }).catch(() => { if (vivo) setTodas((t) => t ?? []); });
    return () => { vivo = false; };
  }, [pulso, propias]);
  const cuentas = useMemo(() => cuentasDe(todas, clientId), [todas, clientId]);
  const pedida = elegida.clientId === clientId ? elegida.cuenta : cuentaActiva(clientId) || cuentaDelEnlaceAbierto();
  const cuenta = cuentas.find((c) => c.externoId === pedida) ?? cuentas[0] ?? null;
  const varias = cuentas.length > 1;
  // Al pintar y no en un efecto: las pantallas de dentro piden sus datos al montarse, antes que los efectos de fuera.
  if (todas) ponerCuentaActiva(clientId, varias ? cuenta.externoId : "");
  const elegir = useCallback((externoId) => {
    ponerCuentaActiva(clientId, externoId);
    setElegida({ clientId, cuenta: externoId });
  }, [clientId]);
  return { cuentas, cuenta, varias, lista: todas !== null, elegir, clave: varias ? cuenta.externoId : "" };
}
