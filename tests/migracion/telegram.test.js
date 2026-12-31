import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { secretoDelWebhook } from "../../worker/lib/telegram.js";
import { proponer } from "../../worker/lib/marca/candado.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";
import { porAprobarDelMes, versionDelMes } from "../../src/lib/revisionAgencia.js";

// ============================================================
// APROBAR POR TELEGRAM (0112). Lo que se vigila: que sólo decida el Telegram de quien aprueba, que el botón apruebe la
// versión que se enseñó y ninguna otra, que dos toques no hagan nada dos veces, que aprobar un mes no lo programe ni
// cuente como del cliente, y que sin bot todo siga igual. Telegram es de mentira.
// ============================================================

const JEFE = "u-jefe"; const ABRI = "u-abri"; const CHAT = 555;
const JUAN = { id: JEFE, ownerId: JEFE, nombre: "Juan", rol: "admin", clientes: null };
const NOTA = { cliente: "Marca", titulo: "Formas de pago", texto: "Aceptamos Yappy y transferencia.", confirmado: true };
let db; let env; let bot; let falla; let trabajos;

const uno = (sql, ...a) => db.sqlite.prepare(sql).get(...a);
const acceso = () => crearAcceso(db, JEFE);
const enviados = () => bot.filter((b) => b.metodo === "sendMessage" && b.cuerpo.reply_markup);
const editados = () => bot.filter((b) => b.metodo === "editMessageText");
const boton = (m, i) => m.cuerpo.reply_markup.inline_keyboard[0][i].callback_data;
const usar = (nombre, args) => crearHerramientasMCP({ env, acceso: acceso(), usuario: JUAN, origen: "https://c.test" }).llamar(nombre, args);

async function api(ruta, { quien = JEFE, metodo = "GET", cuerpo } = {}) {
  const r = await worker.fetch(new Request(`https://c.test/api${ruta}`, {
    method: metodo, headers: { Cookie: `${COOKIE}=t-${quien}`, Origin: "https://c.test", "Content-Type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
  }), env, { waitUntil: (p) => trabajos.push(p) });
  return { estado: r.status, datos: await r.json() };
}
async function telegram(aviso, secreto) {
  const r = await worker.fetch(new Request("https://c.test/api/webhooks/telegram", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secreto ?? await secretoDelWebhook(env) }, body: JSON.stringify(aviso),
  }), env, { waitUntil: (p) => trabajos.push(p) });
  await Promise.all(trabajos.splice(0));
  return r.status;
}
const tocar = (m, i, { de = CHAT, chat = CHAT, mensaje = m.id } = {}) => telegram({ callback_query: { id: "q", from: { id: de }, data: boton(m, i), message: { message_id: mensaje, chat: { id: chat } } } });
async function vincular() {
  const { datos } = await api("/telegram/conectar", { metodo: "POST", cuerpo: {} });
  const codigo = new URL(datos.enlace).searchParams.get("start");
  await telegram({ message: { chat: { id: CHAT, type: "private" }, from: { id: CHAT, first_name: "Juan" }, text: `/start ${codigo}` } });
  return codigo;
}
const proponerNota = () => proponer(env, acceso(), JUAN, { nombre: "guardar_en_cerebro", argumentos: NOTA, cliente: { id: "c1", name: "Marca" } });

beforeEach(async () => {
  db = d1EnMemoria(); bot = []; falla = {}; trabajos = [];
  env = {
    DB: db, TELEGRAM_BOT_TOKEN: "123:LLAVE", ASSETS: { fetch: async () => new Response("") },
    MEDIA: { head: async () => null, get: async () => null, put: async () => {}, delete: async () => {} },
    HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) },
  };
  const s = db.sqlite;
  for (const [id, rol, nombre] of [[JEFE, "admin", "Juan"], [ABRI, "editor", "Abri"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(id, JEFE, rol, nombre, "#1E90FF");
    s.prepare("insert into sessions (token_hash, user_id, expires_at, created_at) values (?,?,?,?)").run(await sha256(`t-${id}`), id, "2099-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  }
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Marca");
  vi.stubGlobal("fetch", vi.fn(async (u, init = {}) => {
    const m = /^https:\/\/api\.telegram\.org\/bot123:LLAVE\/(\w+)$/.exec(String(u));
    if (!m) return new Response("{}", { status: 500 });
    const id = bot.length + 100;
    bot.push({ metodo: m[1], cuerpo: JSON.parse(init.body), id });
    if (falla[m[1]]) return new Response(JSON.stringify({ ok: false, error_code: falla[m[1]], description: "no" }), { status: falla[m[1]] });
    return new Response(JSON.stringify({ ok: true, result: m[1] === "getMe" ? { username: "aprobar_bot" } : { message_id: id } }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("vincular", () => {
  it("con el código de un solo uso; lo que ya esperaba le llega", async () => {
    await proponerNota();
    expect(bot).toHaveLength(0);
    const codigo = await vincular();
    expect(bot.find((b) => b.metodo === "setWebhook").cuerpo).toMatchObject({ url: "https://c.test/api/webhooks/telegram" });
    expect((await api("/telegram")).datos).toMatchObject({ vinculado: true, nombre: "Juan" });
    expect(enviados()).toHaveLength(1);
    expect(enviados()[0].cuerpo.text).toContain(NOTA.texto);
    await telegram({ message: { chat: { id: 999, type: "private" }, from: { id: 999 }, text: `/start ${codigo}` } });
    expect(uno("select chat_id from telegram_vinculos").chat_id).toBe(String(CHAT));
  });

  it("un código vencido no vincula, y quien no aprueba no puede pedirlo", async () => {
    const { datos } = await api("/telegram/conectar", { metodo: "POST", cuerpo: {} });
    db.sqlite.prepare("update telegram_vinculos set codigo_hasta = '2020-01-01T00:00:00.000Z'").run();
    await telegram({ message: { chat: { id: CHAT, type: "private" }, from: { id: CHAT }, text: `/start ${new URL(datos.enlace).searchParams.get("start")}` } });
    expect(uno("select chat_id from telegram_vinculos").chat_id).toBeNull();
    expect((await api("/telegram/conectar", { quien: ABRI, metodo: "POST", cuerpo: {} })).estado).toBe(403);
  });

  it("sin la llave: ni se ofrece, ni se manda, ni se atiende el webhook", async () => {
    delete env.TELEGRAM_BOT_TOKEN;
    expect((await api("/telegram")).datos.configurado).toBe(false);
    expect((await api("/telegram/conectar", { metodo: "POST", cuerpo: {} })).estado).toBe(503);
    expect(await telegram({}, "x")).toBe(404);
    expect(await proponerNota()).toMatch(/PROPUESTO/);
    expect(bot).toHaveLength(0);
  });
});

describe("un cambio de marca", () => {
  beforeEach(async () => { await vincular(); await proponerNota(); });

  it("Aprobar lo guarda, una sola vez, y el mensaje pierde los botones", async () => {
    const [m] = enviados();
    await tocar(m, 0);
    await tocar(m, 0);
    expect(uno("select count(*) n from cerebro_notas where titulo = 'Formas de pago'").n).toBe(1);
    expect(uno("select estado, decidido_por from marca_propuestas")).toMatchObject({ estado: "aprobada", decidido_por: JEFE });
    expect(editados()).toHaveLength(1);
    expect(editados()[0].cuerpo.text).toMatch(/APROBADO y guardado por Juan/);
    expect(editados()[0].cuerpo.reply_markup).toBeUndefined();
  });

  it("Rechazar no guarda nada", async () => {
    await tocar(enviados()[0], 1);
    expect(uno("select count(*) n from cerebro_notas").n).toBe(0);
    expect(uno("select estado from marca_propuestas").estado).toBe("rechazada");
  });

  it("otra cuenta, otro chat, otro mensaje o sin el secreto: no decide", async () => {
    const [m] = enviados();
    await tocar(m, 0, { de: 999 });
    await tocar(m, 0, { chat: -77 });
    await tocar(m, 0, { mensaje: 1 });
    expect(await telegram({ callback_query: { id: "q", from: { id: CHAT }, data: boton(m, 0), message: { message_id: m.id, chat: { id: CHAT } } } }, "falso")).toBe(403);
    expect(uno("select estado from marca_propuestas").estado).toBe("pendiente");
    await api("/telegram", { metodo: "DELETE" });
    await tocar(m, 0);
    expect(uno("select estado from marca_propuestas").estado).toBe("pendiente");
  });

  it("si se decide en la pantalla, el mensaje queda cerrado", async () => {
    await api(`/marca/propuestas/${uno("select id from marca_propuestas").id}`, { metodo: "POST", cuerpo: { accion: "rechazar" } });
    expect(editados()[0].cuerpo.text).toMatch(/Rechazado en el calendario/);
    await tocar(enviados()[0], 0);
    expect(uno("select count(*) n from cerebro_notas").n).toBe(0);
  });

  it("Telegram caído no tumba la propuesta", async () => {
    falla.sendMessage = 500;
    expect(await proponer(env, acceso(), JUAN, { nombre: "guardar_en_cerebro", argumentos: { ...NOTA, titulo: "Otra" } })).toMatch(/PROPUESTO/);
    expect(uno("select count(*) n from marca_propuestas").n).toBe(2);
  });
});

describe("un estudio de mercado", () => {
  const corregir = (resumen) => usar("corregir_estudio_mercado", { cliente: "Marca", general: { resumen } });
  const fila = () => uno("select estudio, borrador from mercado_clientes where client_id = 'c1'");

  it("si el borrador cambió, el mensaje viejo no aprueba y llega el nuevo; el nuevo sí", async () => {
    await vincular();
    await corregir("Mamás de Panamá que compran por WhatsApp.");
    await corregir("Mamás de Panamá y Colón que compran por WhatsApp.");
    const [viejo, nuevo] = enviados();
    expect(editados()[0].cuerpo.text).toMatch(/vale el nuevo/);
    await tocar(viejo, 0);
    expect(fila().estudio).toBeNull();
    // Cambia en la pantalla, sin mensaje nuevo: tampoco se aprueba, y se le manda lo que hay.
    db.sqlite.prepare("update mercado_clientes set borrador = replace(borrador, 'Colón', 'Chiriquí')").run();
    await tocar(nuevo, 0);
    expect(fila().estudio).toBeNull();
    expect(enviados()).toHaveLength(3);
    await tocar(enviados()[2], 0);
    expect(fila().estudio).toContain("Chiriquí");
    expect(fila().borrador).toBeNull();
  });

  it("rechazarlo deja el borrador, y el mismo no se vuelve a mandar", async () => {
    await vincular();
    await corregir("Mamás de Panamá que compran por WhatsApp.");
    await tocar(enviados()[0], 1);
    expect(fila()).toMatchObject({ estudio: null });
    expect(fila().borrador).toContain("Mamás");
    await corregir("Mamás de Panamá que compran por WhatsApp.");
    expect(enviados()).toHaveLength(1);
  });
});

describe("el mes", () => {
  const post = (id, extra = {}) => ({ id, format: "post", title: `Pieza ${id}`, descripcion: `Texto ${id}`, status: "pending", medios: [], ...extra });
  const poner = (posts) => db.sqlite.prepare("update calendars set days = ?").run(JSON.stringify([{ date: "2027-01-05", posts }]));
  const posts = () => JSON.parse(uno("select days from calendars").days)[0].posts;
  beforeEach(async () => {
    db.sqlite.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, opciones) values (?,?,?,?,?,?,?,?)").run("cal1", "c1", JEFE, "Enero", 0, 2027, "[]", "{}");
    poner([post("p1"), post("p2"), post("p3", { revisionAgencia: { estado: "cambios", texto: "Otra foto", at: "2026-12-30T00:00:00.000Z" } })]);
    await vincular();
  });

  it("aprueba lo que falta por revisar, sin programar ni contar como del cliente; lo que tiene cambios, no", async () => {
    await usar("enlace_de_revision", { cliente: "Marca", mes: "2027-01" });
    expect(enviados()[0].cuerpo.text).toMatch(/Enero 2027 por aprobar[\s\S]*2 publicaciones[\s\S]*1 con cambios/);
    await tocar(enviados()[0], 0);
    expect(posts().map((p) => p.revisionAgencia.estado)).toEqual(["aprobado", "aprobado", "cambios"]);
    expect(posts().every((p) => p.status === "pending")).toBe(true);
    expect(uno("select count(*) n from approvals").n).toBe(0);
    expect(uno("select count(*) n from publicaciones_programadas").n).toBe(0);
  });

  it("si una pieza cambió, no aprueba nada y manda el mes como está", async () => {
    await usar("enlace_de_revision", { cliente: "Marca", mes: "2027-01" });
    poner([post("p1", { descripcion: "Otro texto" }), post("p2")]);
    await tocar(enviados()[0], 0);
    expect(posts().every((p) => !p.revisionAgencia)).toBe(true);
    expect(enviados()).toHaveLength(2);
    await usar("enlace_de_revision", { cliente: "Marca", mes: "2027-01" });
    expect(enviados()).toHaveLength(2);
  });

  it("la versión cambia con el texto, el archivo, el día o la hora (puro)", () => {
    const dia = (date, p) => [{ date, posts: [p] }];
    const base = JSON.stringify(versionDelMes(dia("2027-01-05", post("a"))));
    for (const d of [dia("2027-01-06", post("a")), dia("2027-01-05", post("a", { publishTime: "18:00" })), dia("2027-01-05", post("a", { descripcion: "x" })), dia("2027-01-05", post("a", { medios: [{ src: "/api/media/x.jpg", tipo: "imagen" }] }))]) {
      expect(JSON.stringify(versionDelMes(d))).not.toBe(base);
    }
    expect(porAprobarDelMes(dia("2027-01-05", post("a", { status: "published" }))).piezas).toEqual([]);
  });
});
