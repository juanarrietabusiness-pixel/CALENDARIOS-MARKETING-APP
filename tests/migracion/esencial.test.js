import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";

import { pautasDe } from "../../worker/lib/cerebro/cerebro.js";
import { crearAcceso } from "../../worker/lib/acceso.js";

// ============================================================
// LO ESENCIAL de una marca (0102): la ficha corta por cliente y la pauta que sale de ella.
//   · Un paso no borra los demás.
//   · De ella sale UNA pauta del cerebro, que es lo que la IA y Claude cumplen siempre; al cambiar la ficha, cambia.
//   · Es por espacio: otra empresa no la toca.
// ============================================================

const ORIGEN = "https://calendarios.test";
const JUAN = "u-juan";
const FLOR = "u-flor";
const PAN = "u-pan";
let db;
let env;

function r2() {
  const objetos = new Map();
  return {
    async head(clave) { return objetos.has(clave) ? { size: 1 } : null; },
    async get(clave) { return objetos.has(clave) ? { body: objetos.get(clave), httpMetadata: { contentType: "image/png" } } : null; },
    async put(clave, valor) { objetos.set(clave, valor); },
    async delete(clave) { for (const k of [].concat(clave)) objetos.delete(k); },
  };
}

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, MEDIA: r2(), ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (x) => x, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  for (const [id, email, nombre, desde] of [[JUAN, "juan@agencia.com", "Juan", "2025-01-01T00:00:00.000Z"], [FLOR, "flor@flor.com", "Flor", "2026-12-01T00:00:00.000Z"], [PAN, "pan@pan.com", "Pan", "2026-12-02T00:00:00.000Z"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(id, id, "admin", nombre, "#1E90FF", desde);
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(`sesion-${id}`), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
  for (const [id, empresa] of [[FLOR, "Floristería Flor"], [PAN, "Panadería Pan"]]) {
    s.prepare("insert into plataforma_altas (id, token_hash, empresa, creada_por, expires_at, aceptada_at, espacio_id) values (?,?,?,?,?,?,?)")
      .run(`alta-${id}`, `h-${id}`, empresa, JUAN, "2099-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", id);
  }
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-juan", JUAN, "Baby Caleb");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-flor", FLOR, "Floristería");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-pan", PAN, "Panadería");
});

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, { waitUntil: (p) => p?.catch?.(() => {}) });
const con = (quien, ruta, { metodo = "GET", cuerpo } = {}) => pedir(ruta, {
  method: metodo,
  headers: { Cookie: `${COOKIE}=sesion-${quien}`, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});


const guardar = (quien, cliente, esencial) => con(quien, `/api/clientes/${cliente}/esencial`, { metodo: "PUT", cuerpo: { esencial } });

describe("lo esencial de la marca", () => {
  it("se guarda por pasos, sin borrar lo anterior, y vuelve con el cliente", async () => {
    const r1 = await guardar(JUAN, "c-juan", { whatsapp: "+507 6000-0000", objetivo: "ventas", raro: "x" });
    expect(r1.status).toBe(200);
    expect((await r1.json()).esencial).toEqual({ whatsapp: "+507 6000-0000", objetivo: "ventas" });
    const c = await (await guardar(JUAN, "c-juan", { trato: "usted", noDecir: "No prometer entrega en una hora." })).json();
    expect(c.esencial).toEqual({ whatsapp: "+507 6000-0000", objetivo: "ventas", trato: "usted", noDecir: "No prometer entrega en una hora." });
  });

  it("de ella sale UNA pauta del cerebro, que cambia con la ficha", async () => {
    await guardar(JUAN, "c-juan", { trato: "usted", objetivo: "ventas" });
    await guardar(JUAN, "c-juan", { trato: "tu" });
    const notas = db.sqlite.prepare("select titulo, tipo, texto from cerebro_notas where client_id = ?").all("c-juan");
    expect(notas).toHaveLength(1);
    expect(notas[0]).toMatchObject({ titulo: "Lo esencial de la marca", tipo: "pautas" });
    expect(notas[0].texto).toContain("de TÚ siempre");
    expect(notas[0].texto).not.toContain("USTED");
    const pautas = await pautasDe(env, crearAcceso(db, JUAN), "c-juan");
    expect(pautas).toContain("OBJETIVO: vender");
  });

  it("las cuentas que dice mirar pasan a sus cuentas de referencia, sin quitar las que ya tenía", async () => {
    db.sqlite.prepare("update clients set competidores = ? where id = 'c-flor'").run(JSON.stringify([{ red: "tiktok", usuario: "floresya", tipo: "competencia" }]));
    await guardar(FLOR, "c-flor", { cuentas: "@ramos.bonitos, https://instagram.com/flores_pty/" });
    await guardar(FLOR, "c-flor", { cuentas: "@ramos.bonitos, @flores_pty" });
    const lista = JSON.parse(db.sqlite.prepare("select competidores from clients where id = 'c-flor'").get().competidores);
    expect(lista.map((c) => `${c.red}:${c.usuario}:${c.tipo}`)).toEqual(["tiktok:floresya:competencia", "instagram:ramos.bonitos:inspiracion", "instagram:flores_pty:inspiracion"]);
  });

  it("otra empresa no la toca, y sin datos no se guarda", async () => {
    expect((await guardar(FLOR, "c-juan", { trato: "tu" })).status).toBe(404);
    expect((await guardar(JUAN, "c-juan", null)).status).toBe(400);
    expect((await guardar(FLOR, "c-flor", { seGraba: "no" })).status).toBe(200);
    expect(db.sqlite.prepare("select esencial from clients where id = ?").get("c-juan").esencial).toBeNull();
  });
});
