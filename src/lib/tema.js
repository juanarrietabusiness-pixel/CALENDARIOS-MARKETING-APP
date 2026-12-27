// El modo claro (docs/auditoria-interfaz-2026-12.md, E3): opcional y POR PERSONA en cada equipo; se guarda en el
// navegador, no en la cuenta (el teléfono al sol puede ir en claro y la computadora, en oscuro). Los colores viven en
// `:root[data-tema="claro"]` (index.css): sólo cambian los tokens. Sin nada guardado, oscuro, como siempre.
const CLAVE = "tema";
const FONDO = { oscuro: "#050D1F", claro: "#F4F6FA" };

export function temaGuardado() {
  try { return localStorage.getItem(CLAVE) === "claro" ? "claro" : "oscuro"; } catch { return "oscuro"; }
}

/** Pone el tema en el documento (y el color de la barra del navegador en el teléfono). */
export function aplicarTema(tema = temaGuardado()) {
  const t = tema === "claro" ? "claro" : "oscuro";
  if (t === "claro") document.documentElement.dataset.tema = "claro";
  else delete document.documentElement.dataset.tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", FONDO[t]);
  return t;
}

export function guardarTema(tema) {
  try { if (tema === "claro") localStorage.setItem(CLAVE, "claro"); else localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento: vale para esta visita */ }
  return aplicarTema(tema);
}
