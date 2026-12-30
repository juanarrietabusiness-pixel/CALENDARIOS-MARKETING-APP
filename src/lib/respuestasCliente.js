// ============================================================
// Las respuestas del cliente en su enlace: lo que se decide sin pantalla (puro)
//
//   · La COLA de este teléfono: cada respuesta se guarda aquí antes de mandarla y sale de aquí cuando el servidor contesta
//     que sí. Sin señal, con la página cerrada a medias o en un ascensor, no se pierde: se manda sola después.
//   · `suenaAAprobacion`: un «este me gusta» escrito en «Pedir un cambio» llegaba a la agencia como un rechazo (pasó 7
//     veces en una tarde). Antes de mandarlo se pregunta.
// La usa useRespuestas.js; las pruebas, respuestasCliente.test.js.
// ============================================================

// Sin «mirar atrás» ((?<…)): Safari no lo entiende hasta iOS 16.4 y toda la página se quedaba en blanco.
const GUSTA = /(?:^|[^\p{L}])(me gust[aoóe]|me encant[aoó]|nos gust[aoó]|nos encant[aoó]|perfect[oa]s?|excelentes?|aprobad[oa]s?|apruebo|todo bien|est[aá]n? bien|muy bien|qued[oó] (?:muy )?(?:bien|bell[oa]|lind[oa]|hermos[oa]|genial)|genial|divin[oa]|bell[oa]s?|hermos[oa]s?|lind[oa]s?|ok|okey|dale|list[oa])(?!\p{L})|[👍❤😍👌✅]/iu;
const PERO = /(?:^|[^\p{L}])(pero|cambi\p{L}*|quit\p{L}*|pon(?:er|le|gan|ga|gamos)?|agreg\p{L}*|añad\p{L}*|falta\p{L}*|corrig\p{L}*|correg\p{L}*|mejor|en vez|en lugar|no me|no se|no está|no esta|no|más|mas|menos|sin|mover|mueve|muev\p{L}*|error|equivocad\p{L}*|debe\p{L}*|podría\p{L}*|podria\p{L}*|preferi\p{L}*|prefier\p{L}*|revis\p{L}*)(?!\p{L})/iu;

/** ¿Lo que escribió para «pedir un cambio» es en realidad un «me gusta»? Ante la duda, no. Pura. */
export function suenaAAprobacion(texto) {
  const t = String(texto ?? "").trim();
  return t.length > 0 && t.length <= 120 && GUSTA.test(t) && !PERO.test(t);
}

/** Lo que falla por la conexión o por el servidor se reintenta; lo que el servidor rechaza (4xx), no. Pura. */
export const seReintenta = (estado) => !estado || estado >= 500 || estado === 408 || estado === 429;

/** Las respuestas del servidor con las que aún esperan en este teléfono encima. Pura. */
export function conLaCola(approvals, cola) {
  const r = { ...approvals };
  for (const x of cola) {
    if (!x.estado) continue;
    for (const id of x.ids) r[id] = { estado: x.estado, comentario: x.comentario || "", revisor: x.revisor, timestamp: x.fecha };
  }
  return r;
}

/** Los comentarios que aún esperan en este teléfono, con la forma de los del servidor. Pura. */
export const comentariosDeLaCola = (cola) => cola.filter((x) => x.comentario).map((x) => ({
  id: `local-${x.n}`, postId: x.ids[0], autor: "cliente", nombre: x.revisor, texto: x.comentario, fecha: x.fecha,
}));

/**
 * La siguiente petición de una respuesta de la cola → { ruta, cuerpo, queda }: `queda` es lo que falta por mandar de ella
 * cuando ésta entre (null: ya está). Aprobar varias va de 100 en 100 (el tope del servidor); un cambio son dos pasos, la
 * respuesta y su comentario en la conversación. Pura.
 */
export function siguientePeticion(x) {
  const { ids, estado, comentario = "", revisor } = x;
  if (!estado) return { ruta: "/comentario", cuerpo: { postId: ids[0], texto: comentario, nombre: revisor }, queda: null };
  if (ids.length > 1) {
    const resto = ids.slice(100);
    return { ruta: "/aprobaciones", cuerpo: { postIds: ids.slice(0, 100), revisor }, queda: resto.length ? { ...x, ids: resto } : null };
  }
  return { ruta: "/aprobacion", cuerpo: { postId: ids[0], estado, comentario, revisor }, queda: comentario ? { ...x, estado: null } : null };
}

const claveDe = (token) => `aprobar:cola:${token}`;
/** La cola guardada en este navegador. localStorage puede no estar (modo privado): nunca rompe. */
export function leerCola(token) {
  try {
    const l = JSON.parse(localStorage.getItem(claveDe(token)) || "[]");
    return Array.isArray(l) ? l.filter((x) => x && Array.isArray(x.ids) && x.ids.length) : [];
  } catch { return []; }
}
export function guardarCola(token, cola) {
  try {
    if (cola.length) localStorage.setItem(claveDe(token), JSON.stringify(cola));
    else localStorage.removeItem(claveDe(token));
  } catch { /* sin almacenamiento: vive en la memoria de la página */ }
}
