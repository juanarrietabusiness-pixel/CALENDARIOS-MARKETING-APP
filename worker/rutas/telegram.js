// ============================================================
// APROBAR POR TELEGRAM: vincular el chat y lo que se contesta con los botones (0112)
//
//   GET    /api/telegram             ¿Está el bot? ¿está vinculado mi chat?
//   POST   /api/telegram/conectar    Un enlace t.me de un solo uso (15 minutos) y el webhook puesto
//   POST   /api/telegram/prueba      Un mensaje de prueba
//   DELETE /api/telegram             Dejar de recibirlos
//   POST   /api/webhooks/telegram    Lo que manda Telegram. SIN sesión: vale su secreto (cabecera) y, para decidir, que
//                                    quien toca el botón sea el chat vinculado de quien aprueba ESE espacio.
//
// Aprobar hace LO MISMO que la pantalla (`decidir`, `aprobarEstudio`, la respuesta del enlace de revisión), con la
// persona vinculada como autora y sólo si lo que hay es la versión que se le enseñó. Rechazar un estudio o un mes no
// borra nada: quedan como estaban, sin aprobar. Se contesta 200 enseguida y se trabaja después: si no, Telegram repite.
// ============================================================

import { json, error, noEncontrado } from "../lib/respuesta.js";
import { NULO, crearAcceso, avisoDeTelegram, vinculoPorCodigo } from "../lib/acceso.js";
import { ahora, sha256, testigo, igualSeguro } from "../lib/ids.js";
import { perfilDeUsuario } from "../lib/sesion.js";
import { apruebaMarca, decidir } from "../lib/marca/candado.js";
import { crearHerramientasMCP } from "../lib/mcp.js";
import { aprobarEstudio, leerMercado, ErrorMercado } from "../lib/mercado.js";
import { guardarVersion } from "../lib/versionesMarca.js";
import { aprobarMesDeAgencia } from "../lib/revisionInterna.js";
import { difundir } from "../lib/vivo.js";
import {
  hayTelegram, llamarBot, secretoDelWebhook, cerrarMensaje, mandarPendientes, avisarEstudio, avisarMes, huellaDelEstudio, huellaDelMes,
} from "../lib/telegram.js";

const VIDA_CODIGO_MS = 15 * 60_000;
/** Una decisión que se quedó a medias (el Worker murió) se puede volver a tocar pasado esto. */
const A_MEDIAS_MS = 3 * 60_000;

export async function rutasTelegram(req, env, { acceso, usuario, partes, metodo }) {
  const sub = partes[1];
  const puede = apruebaMarca(usuario);
  if (!sub && metodo === "GET") {
    const v = puede ? await acceso.leerUno("telegram_vinculos", { id: usuario.id }) : null;
    return json({ configurado: hayTelegram(env), puede, vinculado: Boolean(v?.chat_id), nombre: v?.chat_id ? v.nombre : "" });
  }
  if (!puede) return error("Sólo quien aprueba los cambios puede recibirlos por Telegram.", 403);
  if (!sub && metodo === "DELETE") {
    await acceso.borrar("telegram_vinculos", { id: usuario.id });
    return json({ ok: true });
  }
  if (metodo !== "POST") return noEncontrado("Ruta");
  if (!hayTelegram(env)) return error("Falta la llave del bot de Telegram en el servidor.", 503);

  if (sub === "conectar") {
    const origen = new URL(req.url).origin;
    const bot = await llamarBot(env, "getMe");
    if (!bot.ok) return error(bot.codigo === 401 || bot.codigo === 404 ? "Telegram no reconoce la llave del bot: revisa TELEGRAM_BOT_TOKEN en Cloudflare." : `Telegram no contestó${bot.motivo ? ` (${bot.motivo})` : ""}. Inténtalo otra vez.`, 502);
    const hook = await llamarBot(env, "setWebhook", { url: `${origen}/api/webhooks/telegram`, secret_token: await secretoDelWebhook(env), allowed_updates: ["message", "callback_query"] });
    if (!hook.ok) return error(`Telegram no aceptó la dirección del calendario${hook.motivo ? ` (${hook.motivo})` : ""}.`, 502);
    const codigo = testigo(24);
    const t = ahora();
    const datos = { origen, codigo_hash: await sha256(codigo), codigo_hasta: new Date(Date.now() + VIDA_CODIGO_MS).toISOString(), updated_at: t };
    // El chat que ya hubiera sigue valiendo hasta que se abra el enlace nuevo.
    if (!(await acceso.actualizar("telegram_vinculos", { id: usuario.id }, datos))) await acceso.insertar("telegram_vinculos", { id: usuario.id, chat_id: null, nombre: "", created_at: t, ...datos });
    return json({ enlace: `https://t.me/${bot.result.username}?start=${codigo}` });
  }
  if (sub === "prueba") {
    const v = await acceso.leerUno("telegram_vinculos", { id: usuario.id });
    if (!v?.chat_id) return error("Todavía no has conectado tu Telegram.", 409);
    const r = await llamarBot(env, "sendMessage", { chat_id: v.chat_id, text: "Prueba del calendario: aquí te llegará lo que espera tu aprobación." });
    return r.ok ? json({ ok: true }) : error(r.codigo === 403 ? "Bloqueaste el bot en Telegram: ábrelo, toca «Iniciar» y vuelve a probar." : "Telegram no aceptó el mensaje.", 502);
  }
  return noEncontrado("Ruta");
}

/** «/start <código>»: vincula ese chat con quien pidió el código. */
async function vincular(env, m) {
  const responder = (text) => llamarBot(env, "sendMessage", { chat_id: m.chat.id, text });
  const codigo = /^\/start\s+([\w-]{16,80})$/.exec(String(m.text ?? "").trim())?.[1];
  if (!codigo) return;
  const hash = await sha256(codigo);
  const v = await vinculoPorCodigo(env.DB, hash);
  if (!v || !(v.codigo_hasta > ahora())) return void (await responder("Ese enlace ya no vale. Pide otro en el calendario: Ajustes → Cuenta y datos → Aprobar por Telegram."));
  const acceso = crearAcceso(env.DB, v.owner_id);
  // De un solo uso: la condición es que el código siga puesto.
  const n = await acceso.actualizar("telegram_vinculos", { id: v.id, codigo_hash: hash }, {
    chat_id: String(m.chat.id), nombre: String(m.from?.first_name ?? m.from?.username ?? "").slice(0, 80), codigo_hash: null, codigo_hasta: null, updated_at: ahora(),
  });
  if (!n) return;
  await responder("Listo. Aquí te llegará lo que espera tu aprobación en el calendario, con los botones Aprobar y Rechazar.");
  await mandarPendientes(env, acceso);
}

/** Hace lo que pide el botón. → { pie, estado } al acabar, o { reintentar: motivo } si se puede volver a tocar. */
async function resolver(env, acceso, usuario, fila, si, origen) {
  const quien = `por ${usuario.nombre} desde Telegram`;
  if (fila.tipo === "marca") {
    const h = crearHerramientasMCP({ env, acceso, usuario, origen });
    const r = await decidir(env, acceso, usuario, fila.ref, si ? "aprobar" : "rechazar", (nombre, args) => h.llamar(nombre, args));
    if (r.error) return { estado: "en-calendario", pie: r.error };
    if (r.estado === "fallida") return { estado: "fallido", pie: `Se aprobó, pero NO se pudo aplicar: ${String(r.resultado).slice(0, 300) || "algo falló"}` };
    return si ? { estado: "aprobado", pie: `APROBADO y guardado ${quien}.` } : { estado: "rechazado", pie: `RECHAZADO ${quien}. No cambió nada.` };
  }
  const cliente = await acceso.leerUno("clients", { id: fila.client_id });
  if (!cliente) return { estado: "caducado", pie: "Ese cliente ya no está." };
  const cambio = { estado: "reemplazado", pie: "NO se aprobó: cambió después de este mensaje." };

  if (fila.tipo === "estudio") {
    if (!si) return { estado: "rechazado", pie: `RECHAZADO ${quien}. El borrador sigue ahí, sin usarse; el calendario usa lo de antes.` };
    const { estudio } = await leerMercado(acceso, cliente.id);
    let distinto = false;
    try {
      await aprobarEstudio(env, acceso, cliente, { comprobar: async (b) => { distinto = (await huellaDelEstudio(b)) !== fila.huella; return !distinto; } });
    } catch (e) {
      if (distinto) return { ...cambio, otra: () => avisarEstudio(env, acceso, cliente) };
      if (e instanceof ErrorMercado) return { estado: "en-calendario", pie: e.message };
      throw e;
    }
    // El de antes se puede recuperar: vuelve como borrador (recuperar_version).
    if (estudio) await guardarVersion(acceso, cliente.id, { herramienta: "aprobar el estudio", antes: { borrador: estudio }, por: usuario.nombre }).catch((e) => console.error("telegram: versión del estudio", e));
    difundir(env, acceso.ownerId, { tipo: "estudio", clientId: cliente.id });
    return { estado: "aprobado", pie: `APROBADO ${quien}. Ya se usa en todo lo que se crea.` };
  }

  const cal = await acceso.leerUno("calendars", { id: fila.ref });
  if (!cal) return { estado: "caducado", pie: "Ese mes ya no está." };
  if (!si) return { estado: "rechazado", pie: `SIN APROBAR ${quien}. Abre «Ver en el calendario» y toca en cada pieza qué hay que cambiar: ${origen}/aprobar?t=${encodeURIComponent(cal.revision_token ?? "")}` };
  const r = await aprobarMesDeAgencia(env, acceso, cal, { revisor: usuario.nombre, comprobar: async (days) => (await huellaDelMes(days)) === fila.huella });
  if (r.cambio) return { ...cambio, otra: async () => avisarMes(env, acceso, cliente, await acceso.leerUno("calendars", { id: cal.id })) };
  if (r.aviso) return { reintentar: r.aviso };
  return { estado: "aprobado", pie: `APROBADO ${quien}: ${r.aprobadas} ${r.aprobadas === 1 ? "publicación" : "publicaciones"}. No se programó ni se publicó nada.` };
}

async function decidirPorBoton(env, cq, origen) {
  const contestar = (text, alerta = false) => llamarBot(env, "answerCallbackQuery", { callback_query_id: cq.id, text: String(text).slice(0, 190), show_alert: alerta });
  const [, que, id] = /^(si|no):([\w-]{8,60})$/.exec(String(cq.data ?? "")) ?? [];
  const ref = id ? await avisoDeTelegram(env.DB, id) : null;
  if (!ref) return contestar("Ese mensaje ya no vale.", true);
  const acceso = crearAcceso(env.DB, ref.owner_id);
  const fila = await acceso.leerUno("telegram_avisos", { id });
  const v = await acceso.leerUno("telegram_vinculos", { id: ref.owner_id });
  const usuario = await perfilDeUsuario(env.DB, ref.owner_id, "", { fundar: false });
  // Su propia cuenta, en su propio chat, y que siga siendo quien aprueba. Un mensaje reenviado no sirve.
  const suyo = v?.chat_id && String(cq.from?.id) === v.chat_id && String(cq.message?.chat?.id) === v.chat_id && fila.chat_id === v.chat_id && String(cq.message?.message_id) === String(fila.mensaje_id);
  if (!suyo || !apruebaMarca(usuario) || usuario.ownerId !== ref.owner_id || usuario.suspendida) return contestar("Sólo puede decidirlo quien aprueba en el calendario.", true);

  const aMedias = fila.estado === "decidiendo" && Date.now() - Date.parse(fila.decidido_at) > A_MEDIAS_MS;
  if (fila.estado !== "pendiente" && !aMedias) return contestar(fila.estado === "decidiendo" ? "Ya lo estoy haciendo." : "Eso ya está decidido.");
  const n = await acceso.actualizar("telegram_avisos", { id, estado: fila.estado, decidido_at: fila.decidido_at ?? NULO }, { estado: "decidiendo", decidido_at: ahora() });
  if (!n) return contestar("Ya lo estoy haciendo.");
  await contestar(que === "si" ? "Aprobando…" : "Rechazando…");

  let r;
  try {
    r = await resolver(env, acceso, usuario, fila, que === "si", origen);
  } catch (e) {
    console.error("telegram: al decidir", fila.tipo, e);
    r = { reintentar: "Algo falló al guardarlo" };
  }
  if (r.reintentar) {
    await acceso.actualizar("telegram_avisos", { id }, { estado: "pendiente", decidido_at: null });
    await llamarBot(env, "sendMessage", { chat_id: v.chat_id, text: `No quedó hecho: ${r.reintentar}. Toca el botón otra vez en un momento.`, reply_parameters: { message_id: Number(fila.mensaje_id), allow_sending_without_reply: true } });
    return null;
  }
  await acceso.actualizar("telegram_avisos", { id }, { estado: r.estado, decidido_at: ahora() });
  await cerrarMensaje(env, fila, r.pie);
  return r.otra ? r.otra() : null;
}

/** POST /api/webhooks/telegram */
export async function rutaWebhookTelegram(req, env, ctx) {
  if (req.method !== "POST" || !hayTelegram(env)) return noEncontrado("Ruta");
  if (!igualSeguro(await secretoDelWebhook(env), req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "")) return error("Firma no válida", 403);
  const u = await req.json().catch(() => null);
  const trabajo = (async () => {
    if (u?.callback_query) await decidirPorBoton(env, u.callback_query, new URL(req.url).origin);
    else if (u?.message?.chat?.type === "private") await vincular(env, u.message);
  })().catch((e) => console.error("telegram: aviso", e));
  if (ctx?.waitUntil) ctx.waitUntil(trabajo); else await trabajo;
  return json({ ok: true });
}
