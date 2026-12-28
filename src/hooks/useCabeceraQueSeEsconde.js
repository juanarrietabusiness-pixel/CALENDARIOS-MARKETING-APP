import { useEffect } from "react";

/**
 * En el teléfono la cabecera se esconde al bajar y vuelve al subir (docs/auditoria-movil-2026-12.md): con la barra de
 * abajo se llevaban el 15 % de la pantalla, siempre. Sólo marca `data-cabecera-oculta` en <html>; quien la mueve es el
 * CSS, y sólo por debajo de 1024 px. Con un diálogo abierto no se desplaza la página, así que no la toca.
 */
export function useCabeceraQueSeEsconde() {
  useEffect(() => {
    let ultimo = window.scrollY;
    const raiz = document.documentElement;
    const alDesplazar = () => {
      const y = window.scrollY;
      if (y <= 80) { raiz.removeAttribute("data-cabecera-oculta"); ultimo = y; return; }
      const d = y - ultimo;
      if (Math.abs(d) < 12) return;
      raiz.toggleAttribute("data-cabecera-oculta", d > 0);
      ultimo = y;
    };
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => { window.removeEventListener("scroll", alDesplazar); raiz.removeAttribute("data-cabecera-oculta"); };
  }, []);
}
