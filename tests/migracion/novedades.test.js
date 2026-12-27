import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";

// ============================================================
// «¿Qué hay de nuevo?» (0101, E3 de docs/auditoria-interfaz-2026-12.md)
//
// Avisos cortos de quien lleva la plataforma para las empresas.
//   · Sólo quien lleva la plataforma los publica y los quita (para los demás, la ruta no existe).
//   · Cualquier persona con sesión los LEE; sin sesión, no.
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

describe("las novedades de la plataforma", () => {
  it("Juan publica un aviso y la empresa lo lee; la empresa no puede publicar ni quitar", async () => {
    const r = await con(JUAN, "/api/plataforma/novedades", { metodo: "POST", cuerpo: { titulo: "  Estilo nuevo de carrusel  ", texto: "Míralo en Mi marca → Estilos." } });
    expect(r.status).toBe(200);
    const { novedades } = await r.json();
    expect(novedades).toHaveLength(1);
    expect(novedades[0]).toMatchObject({ titulo: "Estilo nuevo de carrusel", texto: "Míralo en Mi marca → Estilos." });

    const vista = await (await con(FLOR, "/api/novedades")).json();
    expect(vista.novedades.map((n) => n.titulo)).toEqual(["Estilo nuevo de carrusel"]);

    expect((await con(FLOR, "/api/plataforma/novedades", { metodo: "POST", cuerpo: { titulo: "Yo también" } })).status).toBe(404);
    expect((await con(FLOR, `/api/plataforma/novedades/${novedades[0].id}`, { metodo: "DELETE" })).status).toBe(404);
    expect((await (await con(PAN, "/api/novedades")).json()).novedades).toHaveLength(1);
  });

  it("sin título no se publica, sin sesión no se lee, y quitarla la borra para todos (queda en el registro)", async () => {
    expect((await con(JUAN, "/api/plataforma/novedades", { metodo: "POST", cuerpo: { titulo: "   " } })).status).toBe(400);
    expect((await pedir("/api/novedades")).status).toBe(401);
    const { novedades } = await (await con(JUAN, "/api/plataforma/novedades", { metodo: "POST", cuerpo: { titulo: "Cambio de horario" } })).json();
    const tras = await (await con(JUAN, `/api/plataforma/novedades/${novedades[0].id}`, { metodo: "DELETE" })).json();
    expect(tras.novedades).toEqual([]);
    expect((await (await con(FLOR, "/api/novedades")).json()).novedades).toEqual([]);
    const acciones = db.sqlite.prepare("select accion from plataforma_registro order by rowid").all().map((f) => f.accion);
    expect(acciones).toEqual(expect.arrayContaining(["novedad", "novedad-quitada"]));
  });

  it("el título y el texto se recortan a su tope", async () => {
    const { novedades } = await (await con(JUAN, "/api/plataforma/novedades", { metodo: "POST", cuerpo: { titulo: "t".repeat(200), texto: "x".repeat(900) } })).json();
    expect(novedades[0].titulo).toHaveLength(80);
    expect(novedades[0].texto).toHaveLength(400);
  });
});
