// ============================================================
// «¿Seguro?» dentro de la aplicación, en vez de la ventana del navegador
//
// `if (!(await preguntar("¿Borrar el mes? No se puede deshacer.", { si: "Borrar", peligro: true }))) return;`
//
// Se usa como `window.confirm` pero se espera. La pinta UNA pieza montada en App (components/Pregunta.jsx, que se
// descarga la primera vez que hace falta). Si no hay nadie pintando (una página pública, una prueba), contesta que no:
// nunca se borra ni se gasta por no haber podido preguntar.
// ============================================================

let quien = null;
let abierta = null;

/** App.jsx: quién la pinta. Devuelve cómo soltarla. */
export function escucharPreguntas(fn) {
  quien = fn;
  return () => { if (quien === fn) quien = null; };
}

/** Separa la pregunta (su última frase «¿…?») de lo que la explica. Pura. */
export function partirPregunta(texto) {
  const t = String(texto ?? "").trim();
  const m = [...t.matchAll(/¿[^¿?]*\?/g)].at(-1);
  if (!m) return { titulo: t, detalle: "" };
  return { titulo: m[0], detalle: `${t.slice(0, m.index)}${t.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim() };
}

/** @returns {Promise<boolean>} */
export function preguntar(texto, { si = "Sí, seguir", no = "Cancelar", peligro = false } = {}) {
  if (!quien) return Promise.resolve(false);
  abierta?.(false); // una a la vez: la de antes se da por «no»
  return new Promise((resolver) => {
    const responder = (v) => {
      if (abierta !== responder) return;
      abierta = null;
      quien?.(null);
      resolver(v);
    };
    abierta = responder;
    quien({ ...partirPregunta(texto), si, no, peligro, responder });
  });
}

/** La del costo de una pieza, igual en todas partes. */
export const preguntarCosto = (que) => (costo) => preguntar(`${que} cuesta unos ${costo.toFixed(2).replace(".", ",")} $. ¿Sigo?`, { si: "Sí, crear" });
