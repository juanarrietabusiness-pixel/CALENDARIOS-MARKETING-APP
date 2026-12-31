// ============================================================
// El ENLACE DE REVISIÓN de la agencia: la página del cliente, para revisar el mes antes de mandárselo
//
// Mismo sitio (/aprobar?t=…), otro testigo (`calendars.revision_token`, empieza por «rev»). Se abre sin sesión, así que
// vale lo mismo que en worker/lib/publico.js: quien acota es el testigo, y cada publicación tiene que ser de ESE mes.
//
//   · Lo que se responde queda en la publicación (src/lib/revisionAgencia.js) y NUNCA en `approvals`: no cuenta como del
//     cliente, no programa, no saca nada de la cola, no avisa al equipo como si fuera él ni enseña al cerebro.
//   · Crear el enlace no marca nada como enviado ni toca el del cliente. Se puede quitar: el testigo deja de abrir.
//   · El cliente no lo ve nunca: `diaParaCliente` es una lista blanca y `revisionAgencia` no está en ella.
// ============================================================

import { NULO, crearAcceso } from "./acceso.js";
import { ahora, testigo } from "./ids.js";
import { json, error } from "./respuesta.js";
import { calendarioDeRevision } from "./publico.js";
import { cambiarCalendario } from "./estudio/ponerEnPost.js";
import { aprobacionVigente } from "../../src/lib/aprobacion.js";
import { conRevisionDeAgencia, porAprobarDelMes } from "../../src/lib/revisionAgencia.js";

const PREFIJO = "rev";
export const esDeRevision = (t) => typeof t === "string" && t.startsWith(PREFIJO);

/** El testigo de revisión del mes: el que ya tiene, o uno nuevo. No cambia nada más (ni `updated_at`). */
export async function crearEnlaceDeRevision(acceso, cal) {
  if (cal.revision_token) return cal.revision_token;
  const t = `${PREFIJO}${testigo(24)}`;
  await acceso.actualizar("calendars", { id: cal.id, revision_token: NULO }, { revision_token: t });
  // Dos a la vez: vale el que entró.
  return (await acceso.leerColumnas("calendars", ["revision_token"], { id: cal.id }))[0]?.revision_token ?? t;
}
export const quitarEnlaceDeRevision = (acceso, cal) => acceso.actualizar("calendars", { id: cal.id }, { revision_token: null });

const EN_COLA = new Set(["programada", "procesando", "publicada"]);

/** Guarda la respuesta a una o varias publicaciones de ese mes. */
async function responder(env, token, { postIds, estado, comentario = "", revisor = "" }) {
  const ids = [...new Set(Array.isArray(postIds) ? postIds : [])];
  if (!["aprobado", "cambios"].includes(estado) || !ids.length || ids.length > 100 || ids.some((x) => typeof x !== "string" || !x || x.length > 200)) return error("Respuesta inválida", 400);
  const cal = await calendarioDeRevision(env.DB, token);
  if (!cal) return error("Enlace inválido o caducado", 400);
  const { hallados, aviso, t } = await escribirRespuesta(env, crearAcceso(env.DB, cal.owner_id), cal, { idsDe: () => ids, estado, comentario, revisor });
  if (hallados !== ids.length) return error("El elemento no pertenece a este calendario", 400);
  // 503: la página la guarda en el teléfono y la vuelve a mandar sola.
  if (aviso) return error("El mes se estaba guardando a la vez", 503);
  return json({ ok: true, estado, fecha: t });
}

/**
 * «Aprobar» el mes desde Telegram: todo lo que falta por revisar, sólo si `comprobar(days)` dice que es lo que se enseñó.
 * Como el enlace: no cuenta como del cliente ni programa nada. → { aprobadas } | { cambio: true } | { aviso }.
 */
export async function aprobarMesDeAgencia(env, acceso, cal, { revisor = "", comprobar }) {
  let distinto = false;
  const r = await escribirRespuesta(env, acceso, cal, {
    estado: "aprobado", revisor,
    idsDe: async (days) => { distinto = !(await comprobar(days)); return distinto ? [] : porAprobarDelMes(days).piezas.map((p) => p.id); },
  });
  return distinto ? { cambio: true } : r.aviso ? { aviso: r.aviso } : { aprobadas: r.hallados };
}

/** `idsDe(days)`: cuáles, mirando el mes que se va a escribir (otra persona pudo guardar entremedias). */
async function escribirRespuesta(env, acceso, cal, { idsDe, estado, comentario = "", revisor = "" }) {
  const [respuestas, cola] = await Promise.all([
    acceso.leer("approvals", { calendar_id: cal.id }),
    acceso.leerColumnas("publicaciones_programadas", ["post_id", "estado"], { calendar_id: cal.id }),
  ]);
  const enCola = new Set(cola.filter((f) => EN_COLA.has(f.estado)).map((f) => f.post_id));
  const delCliente = new Map(respuestas.map((a) => [a.post_id, a]));
  const t = ahora();
  let hallados = 0;
  const r = await cambiarCalendario(env, acceso, {
    clienteId: cal.client_id, calendarId: cal.id,
    por: { userId: "revision", nombre: String(revisor || "Revisión de la agencia").slice(0, 120), color: "#1E90FF", tab: null },
    cambiar: async (mes) => {
      hallados = 0;
      const ids = await idsDe(mes.days);
      if (!ids.length) return null;
      return {
        ...mes,
        days: mes.days.map((d) => ({
          ...d,
          posts: (d.posts ?? []).map((p) => {
            if (!ids.includes(p?.id)) return p;
            hallados += 1;
            const a = delCliente.get(p.id);
            // Lo que el cliente ya respondió (su «sí» o su cambio) no se pisa.
            const suya = Boolean(a && aprobacionVigente(p, { ...a, timestamp: a.updated_at }));
            return conRevisionDeAgencia(p, { estado, texto: comentario, por: revisor, ahora: t, intacta: suya || (p.status === "rejected" && !p.correccionInterna) || p.status === "approved" || enCola.has(p.id) });
          }),
        })),
      };
    },
  });
  return { hallados, aviso: r.aviso, t };
}

/** Las escrituras de la página con un testigo de revisión. `que`: la parte de la dirección tras el testigo. */
export async function rutaDeRevision(env, token, que, b = {}) {
  if (que === "aprobacion") return responder(env, token, { postIds: [b.postId], estado: b.estado, comentario: b.comentario, revisor: b.revisor });
  if (que === "aprobaciones") return responder(env, token, { postIds: b.postIds, estado: "aprobado", revisor: b.revisor });
  // El texto de un «pedir un cambio» llega también como comentario: ya quedó en la respuesta, no se escribe al cliente.
  if (que === "comentario") return json({ ok: true });
  return error("Eso no se hace desde el enlace de revisión: es inválido", 400);
}
