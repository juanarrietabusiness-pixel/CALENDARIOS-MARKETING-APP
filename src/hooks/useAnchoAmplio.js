import { useEffect, useState } from "react";

/**
 * ¿La pantalla mide al menos `minimo` px de ancho? Se vuelve a pintar al
 * cruzar el umbral. Lo usan el asistente (se acopla desde 1280) y el
 * panel de una publicación (dos columnas desde 1024).
 */
// `sinVentana`: lo que vale donde no hay ventana (un test que pinta en el servidor).
export function useAnchoAmplio(minimo = 1280, sinVentana = false) {
  const consulta = `(min-width: ${minimo}px)`;
  const [amplio, setAmplio] = useState(() => (typeof window === "undefined" ? sinVentana : window.matchMedia?.(consulta).matches ?? false));
  useEffect(() => {
    const mq = window.matchMedia?.(consulta);
    if (!mq) return;
    const alCambiar = () => setAmplio(mq.matches);
    alCambiar();
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, [consulta]);
  return amplio;
}
