// ============================================================
// APROBAR POR TELEGRAM: lo que se manda (0112). Lo que se contesta con los botones, en worker/rutas/telegram.js
//
// Llega lo que espera a quien aprueba el espacio: los cambios de marca propuestos (catálogo, notas, kit…), el borrador de
// un estudio de mercado y el mes que Claude dejó listo para revisar. Tres reglas:
//
//   · NUNCA lanza: si Telegram falla, la propuesta sigue en el calendario como siempre.
//   · Cada mensaje guarda la HUELLA de lo que enseñó. El botón aprueba esa versión o ninguna.
//   · Lo mismo no se manda dos veces; si cambió, el mensaje de antes pierde sus botones y llega el nuevo.
//
// La llave (TELEGRAM_BOT_TOKEN) va en la dirección de cada petición a Telegram: los errores nunca la enseñan.
// ============================================================

import { uuid, ahora, sha256 } from "./ids.js";
import { leerMercado } from "./mercado.js";
import { crearEnlaceDeRevision } from "./revisionInterna.js";
import { porAprobarDelMes, versionDelMes } from "../../src/lib/revisionAgencia.js";
import { MONTHS } from "../../src/constants.js";

const leerJSON = (t, d) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? d); } catch { return d; } };
/** Telegram admite 4096 por mensaje; queda sitio para el pie que dice cómo se decidió. */
const MAX_TEXTO = 3500;
const SIGUE = "\n\n[Sigue: ábrelo en el calendario para leerlo entero antes de aprobar.]";
const cortar = (t, n = MAX_TEXTO) => { const s = String(t ?? "").trim(); return s.length > n ? `${s.slice(0, n - SIGUE.length)}${SIGUE}` : s; };

export const hayTelegram = (env) => Boolean(env?.TELEGRAM_BOT_TOKEN);
/** Lo que Telegram devuelve en cada aviso para probar que es él. Sale de la llave: no hay otro secreto que guardar. */
export const secretoDelWebhook = (env) => sha256(`calendario-telegram:${env.TELEGRAM_BOT_TOKEN}`);

/** Una llamada a la API del bot. → { ok, result, codigo, motivo }. Nunca lanza ni enseña la dirección (lleva la llave). */
export async function llamarBot(env, metodo, cuerpo = {}) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(8000),
    });
    const d = await r.json().catch(() => null);
    return d?.ok ? { ok: true, result: d.result } : { ok: false, codigo: d?.error_code ?? r.status, motivo: String(d?.description ?? "").slice(0, 200) };
  } catch {
    return { ok: false, codigo: 0, motivo: "Telegram no contestó" };
  }
}

const teclado = (aviso, origen, enlace) => ({
  inline_keyboard: [
    [{ text: "Aprobar", callback_data: `si:${aviso}` }, { text: "Rechazar", callback_data: `no:${aviso}` }],
    ...(origen && enlace ? [[{ text: "Ver en el calendario", url: `${origen}${enlace}` }]] : []),
  ],
});

/** El mensaje queda con lo que se enseñó, cómo acabó y sin botones. */
export const cerrarMensaje = (env, fila, pie) => (fila.mensaje_id
  ? llamarBot(env, "editMessageText", { chat_id: fila.chat_id, message_id: Number(fila.mensaje_id), text: `${fila.texto}\n\n— ${pie}`.slice(0, 4096), link_preview_options: { is_disabled: true } })
  : Promise.resolve({ ok: false }));

/** El chat de quien aprueba este espacio, o null. */
export async function vinculoDe(acceso) {
  const v = await acceso.leerUno("telegram_vinculos", { id: acceso.ownerId });
  return v?.chat_id ? v : null;
}

/** Manda un aviso con sus botones. → true si llegó uno nuevo. */
async function mandar(env, acceso, { tipo, ref, clientId = null, huella = "", titulo, cuerpo, enlace }) {
  const v = await vinculoDe(acceso);
  if (!v) return false;
  const antes = (await acceso.leer("telegram_avisos", { tipo, ref }, "created_at desc", 5));
  if (antes.some((a) => a.huella === huella && !["reemplazado", "sin-enviar"].includes(a.estado))) return false;
  const texto = cortar(`${titulo}\n\n${cuerpo}`);
  const fila = { id: uuid(), client_id: clientId, tipo, ref, huella, texto, chat_id: v.chat_id, mensaje_id: null, estado: "pendiente", created_at: ahora(), decidido_at: null };
  await acceso.insertar("telegram_avisos", fila);
  const r = await llamarBot(env, "sendMessage", { chat_id: v.chat_id, text: texto, reply_markup: teclado(fila.id, v.origen, enlace), link_preview_options: { is_disabled: true } });
  if (!r.ok) {
    console.error("telegram: no se pudo mandar", tipo, r.codigo, r.motivo);
    await acceso.actualizar("telegram_avisos", { id: fila.id }, { estado: "sin-enviar" });
    return false;
  }
  await acceso.actualizar("telegram_avisos", { id: fila.id }, { mensaje_id: String(r.result.message_id) });
  for (const a of antes.filter((x) => x.estado === "pendiente")) {
    if (await acceso.actualizar("telegram_avisos", { id: a.id, estado: "pendiente" }, { estado: "reemplazado", decidido_at: ahora() })) await cerrarMensaje(env, a, "Cambió después de este mensaje: vale el nuevo.");
  }
  return true;
}

const sinTumbar = async (que, hacer) => { try { return await hacer(); } catch (e) { console.error("telegram:", que, e); return false; } };

/** Un cambio de marca propuesto (fila de `marca_propuestas`). `detalle`: lo que cambia, entero; la fila lo guarda recortado. */
export const avisarPropuesta = (env, acceso, fila, { cliente = null, detalle = "" } = {}) => (hayTelegram(env) ? sinTumbar("propuesta", async () => {
  const a = leerJSON(fila.argumentos, {});
  const cortado = !detalle && String(fila.resumen).length >= 590;
  const cuerpo = fila.herramienta === "guardar_en_cerebro" ? `Guardar una nota en el cerebro${a.nota ? ` (reemplaza «${a.nota}»)` : ""}:\n«${a.titulo ?? ""}»\n\n${a.texto ?? ""}`
    : detalle ? `${String(fila.resumen).split(":")[0]}:\n${detalle}` : `${fila.resumen}${cortado ? SIGUE : ""}`;
  return mandar(env, acceso, {
    tipo: "marca", ref: fila.id, clientId: fila.client_id, titulo: `${cliente?.name ?? "Toda la agencia"} · cambio por aprobar`, cuerpo,
    enlace: cliente ? `/cliente/${cliente.id}/marca/kit#propuestas` : "/ajustes#propuestas",
  });
}) : Promise.resolve(false));

/** La versión de un borrador de estudio. */
export const huellaDelEstudio = (borrador) => sha256(JSON.stringify(borrador ?? null));

/** El borrador del estudio de mercado de un cliente, si ya se puede aprobar. */
export const avisarEstudio = (env, acceso, cliente) => (hayTelegram(env) ? sinTumbar("estudio", async () => {
  const { catalogo, borrador } = await leerMercado(acceso, cliente.id);
  if (!borrador?.general) return false;
  const g = borrador.general;
  const productos = catalogo.filter((p) => borrador.productos?.[p.id]).map((p) => p.nombre);
  return mandar(env, acceso, {
    tipo: "estudio", ref: cliente.id, clientId: cliente.id, huella: await huellaDelEstudio(borrador), titulo: `${cliente.name} · estudio de mercado por aprobar`,
    cuerpo: [
      g.resumen, g.perfiles?.length ? `Clientes que describe: ${g.perfiles.map((p) => p.nombre).filter(Boolean).join(", ")}.` : "",
      productos.length ? `Productos con su estudio: ${productos.join(", ")}.` : "", "Es un resumen: el estudio entero está en el calendario.",
    ].filter(Boolean).join("\n\n"),
    enlace: `/cliente/${cliente.id}/marca/cerebro`,
  });
}) : Promise.resolve(false));

/** La versión de lo que se aprueba de un mes. */
export const huellaDelMes = (days) => sha256(JSON.stringify(versionDelMes(days)));

/** El mes que Claude dejó para revisar: lo que falta por aprobar. */
export const avisarMes = (env, acceso, cliente, cal) => (hayTelegram(env) ? sinTumbar("mes", async () => {
  const days = leerJSON(cal.days, []) ?? [];
  const { piezas, conCambios } = porAprobarDelMes(days);
  if (!piezas.length) return false;
  const sinPieza = piezas.filter((p) => !p.conPieza).length;
  return mandar(env, acceso, {
    tipo: "mes", ref: cal.id, clientId: cliente.id, huella: await huellaDelMes(days), titulo: `${cliente.name} · ${MONTHS[cal.month]} ${cal.year} por aprobar`,
    cuerpo: [
      `${piezas.length} ${piezas.length === 1 ? "publicación" : "publicaciones"}. Aprobar no programa ni publica nada, y no cuenta como respuesta del cliente.`,
      sinPieza ? `${sinPieza} todavía ${sinPieza === 1 ? "es sólo idea" : "son sólo ideas"}, sin imagen ni video.` : "",
      conCambios ? `${conCambios} con cambios que pediste y siguen por hacer: no entran en esta aprobación.` : "",
      piezas.map((p) => `${p.fecha.slice(8)}/${p.fecha.slice(5, 7)} · ${p.formato} · ${p.titulo}`).join("\n"),
    ].filter(Boolean).join("\n\n"),
    enlace: `/aprobar?t=${encodeURIComponent(await crearEnlaceDeRevision(acceso, cal))}`,
  });
}) : Promise.resolve(false));

/** Lo que se decidió en la pantalla: su mensaje pierde los botones. */
export const cerrarEnTelegram = (env, acceso, tipo, ref, pie) => (hayTelegram(env) ? sinTumbar("cerrar", async () => {
  for (const a of await acceso.leer("telegram_avisos", { tipo, ref, estado: "pendiente" })) {
    if (await acceso.actualizar("telegram_avisos", { id: a.id, estado: "pendiente" }, { estado: "en-calendario", decidido_at: ahora() })) await cerrarMensaje(env, a, pie);
  }
  return true;
}) : Promise.resolve(false));

/** Lo que ya esperaba cuando se vinculó el chat. → cuántos mensajes. */
export const mandarPendientes = (env, acceso) => sinTumbar("pendientes", async () => {
  const clientes = new Map((await acceso.leerColumnas("clients", ["id", "name"])).map((c) => [c.id, c]));
  let n = 0;
  for (const f of await acceso.leer("marca_propuestas", { estado: "pendiente" }, "created_at asc", 10)) {
    if (await avisarPropuesta(env, acceso, f, { cliente: clientes.get(f.client_id) ?? null })) n += 1;
  }
  return n;
});
