import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";

// ============================================================
// La plataforma (Fase 1 de docs/propuesta-calendario-para-empresas.md), contra una D1 de verdad
//
//   · La migración 0089 hace dueño de la plataforma al FUNDADOR del espacio más antiguo, y a nadie más.
//   · /api/plataforma: 404 para cualquiera que no lo sea (ni se cuenta que existe).
//   · Un alta crea una cuenta con SU espacio, vacío y aparte; el enlace sirve una vez.
//   · El espacio de la agencia NO cambia por dar ni aceptar altas: ni su sesión, ni su espacio, ni sus clientes.
//   · Mirar otro espacio queda en el rastro.
// ============================================================

const JUAN = "u-juan";
const SOCIA = "u-socia"; // la otra admin de la agencia: misma agencia, pero NO lleva la plataforma
const OTRA = "u-otra"; // otra empresa que ya existía
let db;
let env;

const sesion = async (token, user) =>
  db.sqlite.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
    .run(await sha256(token), user, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  for (const [id, email] of [[JUAN, "juan@agencia.com"], [SOCIA, "socia@agencia.com"], [OTRA, "otra@empresa.com"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(SOCIA, JUAN, "admin", "Socia", "#123456", "2025-02-01T00:00:00.000Z");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#654321", "2026-06-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name, industry) values (?,?,?,?)").run("c1", JUAN, "Dcasa", "Muebles");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JUAN, "Baby Caleb");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c9", OTRA, "Panadería");
  s.prepare("insert into calendars (id, client_id, owner_id, month, year, days) values (?,?,?,?,?,?)").run("cal1", "c1", JUAN, 11, 2026, "[]");
  // La migración ya corrió con la base vacía: se vuelve a pasar ahora que hay espacios, como en producción.
  s.exec(readFileSync(new URL("../../migraciones/d1/0089_plataforma.sql", import.meta.url), "utf8"));
  await sesion("t-juan", JUAN);
  await sesion("t-socia", SOCIA);
  await sesion("t-otra", OTRA);
});

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env);

const foto = async (token = "t-juan") => ({
  yo: (await (await pedir("/api/yo", { token })).json()).usuario,
  espacio: (await (await pedir("/api/espacio", { token })).json()),
});

describe("la migración 0089", () => {
  it("hace dueño de la plataforma sólo al fundador del espacio más antiguo, y volver a pasarla no cambia nada", () => {
    const duenos = () => db.sqlite.prepare("select user_id from plataforma_duenos").all().map((f) => f.user_id);
    expect(duenos()).toEqual([JUAN]);
    db.sqlite.exec(readFileSync(new URL("../../migraciones/d1/0089_plataforma.sql", import.meta.url), "utf8"));
    expect(duenos()).toEqual([JUAN]);
  });
});

describe("/api/plataforma", () => {
  it("Juan la ve; la socia de la agencia y otra empresa reciben 404", async () => {
    expect((await foto()).yo).toMatchObject({ id: JUAN, ownerId: JUAN, rol: "admin", plataforma: true });
    expect((await foto("t-socia")).yo).toMatchObject({ ownerId: JUAN, plataforma: false });
    for (const token of ["t-socia", "t-otra"]) {
      expect((await pedir("/api/plataforma/espacios", { token })).status).toBe(404);
      expect((await pedir("/api/plataforma/altas", { token, metodo: "POST", cuerpo: { empresa: "X" } })).status).toBe(404);
    }
    expect((await pedir("/api/plataforma/espacios", { token: null })).status).toBe(401);
  });

  it("la lista cuenta cada espacio por separado, y la agencia es la de Juan", async () => {
    const { espacios, propio } = await (await pedir("/api/plataforma/espacios")).json();
    expect(propio).toBe(JUAN);
    expect(espacios.map((e) => [e.id, e.personas, e.clientes, e.calendarios, e.agencia])).toEqual([
      [JUAN, 2, 2, 1, true],
      [OTRA, 1, 1, 0, false],
    ]);
  });

  it("el detalle de otro espacio es de sólo lectura y queda en el rastro; el propio no", async () => {
    const d = await (await pedir(`/api/plataforma/espacios/${OTRA}`)).json();
    expect(d.clientes.map((c) => c.nombre)).toEqual(["Panadería"]);
    expect(d.personas.map((p) => p.correo)).toEqual(["otra@empresa.com"]);
    await pedir(`/api/plataforma/espacios/${JUAN}`);
    const rastro = await (await pedir("/api/plataforma/registro")).json();
    expect(rastro.map((r) => [r.accion, r.espacioId])).toEqual([["ver-espacio", OTRA]]);
    expect((await pedir("/api/plataforma/espacios/no-existe")).status).toBe(404);
  });
});

describe("un alta", () => {
  it("crea una cuenta con su propio espacio vacío, y la agencia de Juan sigue exactamente igual", async () => {
    const antes = await foto();
    expect(antes.espacio.clients.map((c) => c.name)).toEqual(["Dcasa", "Baby Caleb"]);
    const r = await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "Panadería La Espiga", email: "" } });
    expect(r.status).toBe(201);
    const { testigo } = await r.json();

    // El enlace sin sesión dice que es un alta, para qué empresa y quién la da.
    const info = await (await pedir(`/api/invitacion/${testigo}`, { token: null })).json();
    expect(info).toMatchObject({ alta: true, empresa: "Panadería La Espiga", invita: "Juan", caducada: false, aceptada: false });

    const acepta = await pedir(`/api/invitacion/${testigo}`, {
      token: null, metodo: "POST", cuerpo: { email: "ana@espiga.com", password: "una-clave-larga-1", nombre: "Ana" },
    });
    expect(acepta.status).toBe(201);
    const { usuario } = await acepta.json();
    expect(usuario).toMatchObject({ email: "ana@espiga.com", rol: "admin", plataforma: false });
    expect(usuario.ownerId).toBe(usuario.id);
    expect(usuario.ownerId).not.toBe(JUAN);

    // Su espacio nace con SU marca (0095) y no ve nada de la agencia.
    const cookie = acepta.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1];
    const suyo = await (await pedir("/api/espacio", { token: cookie })).json();
    expect(suyo.clients.map((c) => c.name)).toEqual(["Panadería La Espiga"]);
    expect(suyo.calendars).toEqual([]);
    expect((await pedir("/api/clientes/c1", { token: cookie, metodo: "PUT", cuerpo: { name: "Mío" } })).status).toBe(404);
    expect((await pedir("/api/plataforma/espacios", { token: cookie })).status).toBe(404);

    // La agencia: misma persona, mismo espacio, mismos clientes.
    expect(await foto()).toEqual(antes);

    // El enlace ya no sirve; la lista lo cuenta como aceptada y el espacio nuevo sale con el nombre de la empresa.
    const otraVez = await pedir(`/api/invitacion/${testigo}`, {
      token: null, metodo: "POST", cuerpo: { email: "otro@espiga.com", password: "una-clave-larga-1", nombre: "Otro" },
    });
    expect(otraVez.status).toBe(400);
    const [alta] = await (await pedir("/api/plataforma/altas")).json();
    expect(alta).toMatchObject({ estado: "aceptada", espacioId: usuario.ownerId });
    const { espacios } = await (await pedir("/api/plataforma/espacios")).json();
    expect(espacios.find((e) => e.id === usuario.ownerId)).toMatchObject({ empresa: "Panadería La Espiga", clientes: 1, agencia: false });
  });

  it("si crear la cuenta falla (contraseña corta, correo repetido) el enlace sigue libre", async () => {
    const { testigo } = await (await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "Taller" } })).json();
    const corta = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email: "t@t.com", password: "corta", nombre: "T" } });
    expect(corta.status).toBe(400);
    const repetido = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email: "juan@agencia.com", password: "una-clave-larga-1", nombre: "T" } });
    expect(repetido.status).toBe(400);
    const bien = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email: "t@t.com", password: "una-clave-larga-1", nombre: "T" } });
    expect(bien.status).toBe(201);
  });

  it("sin empresa no se crea; un correo que ya tiene cuenta tampoco; una sin usar se puede quitar y una usada no", async () => {
    expect((await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "  " } })).status).toBe(400);
    expect((await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "X", email: "otra@empresa.com" } })).status).toBe(400);
    const { id } = await (await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "Quitar" } })).json();
    expect((await pedir(`/api/plataforma/altas/${id}`, { metodo: "DELETE" })).status).toBe(204);
    expect((await pedir(`/api/plataforma/altas/${id}`, { metodo: "DELETE" })).status).toBe(404);
  });

  it("una invitación de equipo de siempre sigue funcionando igual (no se confunde con un alta)", async () => {
    const r = await pedir("/api/equipo/invitacion", { metodo: "POST", cuerpo: { rol: "editor" } });
    expect(r.status).toBeLessThan(300);
    const { testigo } = await r.json();
    const info = await (await pedir(`/api/invitacion/${testigo}`, { token: null })).json();
    expect(info.alta).toBeUndefined();
    const acepta = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email: "leo@agencia.com", password: "una-clave-larga-1", nombre: "Leo" } });
    expect(acepta.status).toBe(201);
    expect((await acepta.json()).usuario).toMatchObject({ ownerId: JUAN, rol: "editor", plataforma: false });
  });
});
