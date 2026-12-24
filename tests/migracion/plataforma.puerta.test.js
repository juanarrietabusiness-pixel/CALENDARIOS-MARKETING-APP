import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";

// ============================================================
// La puerta de las empresas (0095 · docs/propuesta-experiencia-empresas.md): entrar, recuperar la contraseña, pedir
// ayuda y conectar sus redes sin ver ni tocar nada de otra. Y la agencia, igual que siempre.
// ============================================================

const JUAN = "u-juan";
const CLAVE = "una-clave-larga-1";
let db, env, llamadas;
const fetchDeVerdad = globalThis.fetch;

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env);
const leer = async (r) => r.json();
const cookieDe = (r) => r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1];
const abrir = async (empresa, email) => {
  const alta = await leer(await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa } }));
  const r = await pedir(`/api/invitacion/${alta.testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: CLAVE, nombre: "Marta" } });
  expect(r.status).toBe(201);
  const { usuario } = await leer(r);
  return { token: cookieDe(r), usuario, id: usuario.ownerId, marca: db.sqlite.prepare("select id from clients where owner_id = ?").get(usuario.ownerId).id };
};

beforeEach(async () => {
  db = d1EnMemoria();
  llamadas = [];
  let n = 0;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    llamadas.push(`${init?.method ?? "GET"} ${u.pathname}${u.search}`);
    const json = (d) => new Response(JSON.stringify(d), { status: 200, headers: { "Content-Type": "application/json" } });
    if (/profile/i.test(u.pathname)) return json({ success: true, profile: { id: `perfil-${++n}`, _id: `perfil-${n}` } });
    if (/\/connect\//.test(u.pathname)) return json({ url: `https://permiso.test/?p=${u.searchParams.get("profileId")}` });
    throw new Error(`Llamada inesperada: ${u}`);
  };
  env = {
    DB: db, POSTPEER_API_KEY: "pp", ASSETS: { fetch: async () => new Response("") },
    HUB: { idFromName: (x) => x, get: () => ({ fetch: async () => new Response("ok") }) },
  };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JUAN, "juan@agencia.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JUAN, "Dcasa");
  s.exec(readFileSync(new URL("../../migraciones/d1/0089_plataforma.sql", import.meta.url), "utf8"));
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-juan"), JUAN, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
});
afterEach(() => { globalThis.fetch = fetchDeVerdad; });

describe("entrar", () => {
  it("la empresa entra en modo negocio; Juan lo cambia, y la agencia no sabe nada de modos", async () => {
    const marta = await abrir("Dulces de Marta", "marta@x.com");
    expect(marta.usuario.empresa).toEqual({ nombre: "Dulces de Marta", modo: "negocio" });
    expect((await pedir(`/api/plataforma/espacios/${marta.id}/modo`, { metodo: "PUT", cuerpo: { modo: "completo" } })).status).toBe(200);
    expect((await leer(await pedir("/api/yo", { token: marta.token }))).usuario.empresa.modo).toBe("completo");
    expect((await pedir(`/api/plataforma/espacios/${marta.id}/modo`, { metodo: "PUT", cuerpo: { modo: "otro" } })).status).toBeGreaterThanOrEqual(400);
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/modo`, { metodo: "PUT", cuerpo: { modo: "negocio" } })).status).toBeGreaterThanOrEqual(400);
    expect((await leer(await pedir("/api/yo"))).usuario).not.toHaveProperty("empresa");
    // Ella misma no puede cambiarlo.
    expect((await pedir(`/api/plataforma/espacios/${marta.id}/modo`, { token: marta.token, metodo: "PUT", cuerpo: { modo: "negocio" } })).status).toBe(404);
  });

  it("un alta vencida se renueva: el enlace de antes muere y el nuevo abre", async () => {
    const alta = await leer(await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "Taller" } }));
    db.sqlite.prepare("update plataforma_altas set expires_at = '2020-01-01T00:00:00.000Z' where id = ?").run(alta.id);
    expect((await leer(await pedir(`/api/invitacion/${alta.testigo}`, { token: null }))).caducada).toBe(true);
    const nueva = await leer(await pedir(`/api/plataforma/altas/${alta.id}/renovar`, { metodo: "POST" }));
    expect(nueva.testigo).not.toBe(alta.testigo);
    expect((await pedir(`/api/invitacion/${alta.testigo}`, { token: null })).status).toBe(404);
    expect((await leer(await pedir(`/api/invitacion/${nueva.testigo}`, { token: null })))).toMatchObject({ alta: true, empresa: "Taller", caducada: false });
  });
});

describe("la contraseña olvidada", () => {
  it("el enlace vale una vez, cierra lo abierto y entra; la de la agencia no se toca por ahí", async () => {
    const marta = await abrir("Dulces", "marta@x.com");
    const { testigo } = await leer(await pedir(`/api/plataforma/espacios/${marta.id}/contrasena`, { metodo: "POST" }));
    expect(await leer(await pedir(`/api/invitacion/${testigo}`, { token: null }))).toMatchObject({ contrasena: true, email: "marta@x.com" });
    expect((await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { password: "corta" } })).status).toBe(400);
    const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { password: "otra-clave-larga-2" } });
    expect(r.status).toBeLessThan(300);
    const suya = cookieDe(r);
    expect((await leer(r)).usuario.ownerId).toBe(marta.id);
    expect((await pedir("/api/yo", { token: marta.token })).status).toBe(401);
    expect((await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { password: "tercera-clave-larga" } })).status).toBeGreaterThanOrEqual(400);
    const entrar = (password) => pedir("/api/acceso", { token: null, metodo: "POST", cuerpo: { email: "marta@x.com", password } });
    expect((await entrar(CLAVE)).status).toBeGreaterThanOrEqual(400);
    expect((await entrar("otra-clave-larga-2")).status).toBe(200);
    // Ni la agencia, ni una empresa pidiéndolo.
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/contrasena`, { metodo: "POST" })).status).toBeGreaterThanOrEqual(400);
    expect((await pedir(`/api/plataforma/espacios/${marta.id}/contrasena`, { token: suya, metodo: "POST" })).status).toBe(404);
  });

  it("un enlace vencido no cambia nada", async () => {
    const marta = await abrir("Dulces", "marta@x.com");
    const { testigo } = await leer(await pedir(`/api/plataforma/espacios/${marta.id}/contrasena`, { metodo: "POST" }));
    db.sqlite.exec("update plataforma_contrasenas set expires_at = '2020-01-01T00:00:00.000Z'");
    expect((await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { password: "otra-clave-larga-2" } })).status).toBeGreaterThanOrEqual(400);
    expect((await pedir("/api/yo", { token: marta.token })).status).toBe(200);
  });
});

describe("pedir ayuda", () => {
  it("el WhatsApp lo ve cualquiera; el portafolio, sólo quien tiene sesión; y sólo Juan los pone", async () => {
    expect((await pedir("/api/plataforma/ayuda", { metodo: "PUT", cuerpo: { whatsapp: "12" } })).status).toBe(400);
    expect((await pedir("/api/plataforma/ayuda", { metodo: "PUT", cuerpo: { whatsapp: "+507 6000-0000", portafolio: "123456789" } })).status).toBe(200);
    expect(await leer(await pedir("/api/ayuda", { token: null }))).toEqual({ whatsapp: "50760000000" });
    const marta = await abrir("Dulces", "marta@x.com");
    expect(await leer(await pedir("/api/redes/estado", { token: marta.token }))).toMatchObject({ empresa: true, portafolio: "123456789" });
    expect(await leer(await pedir("/api/redes/estado"))).not.toHaveProperty("empresa");
    expect((await pedir("/api/plataforma/ayuda", { token: marta.token, metodo: "PUT", cuerpo: { whatsapp: "50711111111" } })).status).toBe(404);
  });

  it("el aviso llega a la campana de Juan, uno por día; la agencia no puede pedirse a sí misma", async () => {
    const marta = await abrir("Dulces", "marta@x.com");
    expect((await pedir("/api/ayuda", { token: marta.token, metodo: "POST", cuerpo: { motivo: "recarga" } })).status).toBeLessThan(300);
    expect((await leer(await pedir("/api/ayuda", { token: marta.token, metodo: "POST", cuerpo: { motivo: "recarga" } }))).yaEstaba).toBe(true);
    const avisos = db.sqlite.prepare("select owner_id, texto from avisos where texto like '%Dulces%'").all();
    expect(avisos).toHaveLength(1);
    expect(avisos[0].owner_id).toBe(JUAN);
    expect((await pedir("/api/ayuda", { token: marta.token, metodo: "POST", cuerpo: { motivo: "lo que sea" } })).status).toBeGreaterThanOrEqual(400);
    expect((await pedir("/api/ayuda", { metodo: "POST", cuerpo: { motivo: "recarga" } })).status).toBe(404);
  });
});

describe("sus redes por PostPeer", () => {
  it("cada empresa usa su perfil: el que mande de otra se ignora, y no puede pedir el id de una cuenta", async () => {
    const marta = await abrir("Dulces", "marta@x.com");
    const leo = await abrir("Taller", "leo@x.com");
    const conectar = (q, extra = {}) => pedir("/api/redes/postpeer/conectar", { token: q.token, metodo: "POST", cuerpo: { clientId: q.marca, red: "tiktok", ...extra } });
    const deMarta = await leer(await conectar(marta));
    const deLeo = await leer(await conectar(leo, { profileId: "perfil-1" }));
    expect(deMarta.url).toContain("perfil-1");
    expect(deLeo.url).toContain("perfil-2");
    // Otra vez: el mismo, no uno nuevo.
    expect((await leer(await conectar(marta))).url).toContain("perfil-1");
    // Pegar el id de una cuenta ajena no sirve.
    llamadas = [];
    const robo = await pedir("/api/redes/postpeer/vincular", { token: leo.token, metodo: "POST", cuerpo: { clientId: leo.marca, accountId: "cuenta-de-dcasa", red: "tiktok" } });
    expect(robo.status).toBeGreaterThanOrEqual(400);
    expect(db.sqlite.prepare("select count(*) n from cuentas_sociales where owner_id = ?").get(leo.id).n).toBe(0);
  });
});

describe("la salud", () => {
  it("una empresa no ve ni el cron ni las llaves del servidor", async () => {
    const marta = await abrir("Dulces", "marta@x.com");
    const r = await leer(await pedir("/api/salud", { token: marta.token }));
    expect(r.tareas ?? []).toEqual([]);
    expect(r.proveedores ?? []).toEqual([]);
    const agencia = await leer(await pedir("/api/salud"));
    expect(agencia.proveedores.length).toBeGreaterThan(0);
  });

  it("los avisos del servidor van sólo a quien lleva la plataforma", async () => {
    const { espaciosDelServidor } = await import("../../worker/lib/acceso.js");
    const marta = await abrir("Dulces", "marta@x.com");
    const espacios = await espaciosDelServidor(db);
    expect([...espacios]).toEqual([JUAN]);
    expect(espacios.has(marta.id)).toBe(false);
  });
});

it("la agencia no gana ni pierde una fila de lo suyo", async () => {
  const foto = () => ["clients", "cuentas_sociales", "ajustes_espacio", "memberships"].map((t) => db.sqlite.prepare(`select * from ${t} where owner_id = ?`).all(JUAN));
  const antes = foto();
  const marta = await abrir("Dulces", "marta@x.com");
  await pedir(`/api/plataforma/espacios/${marta.id}/contrasena`, { metodo: "POST" });
  await pedir("/api/ayuda", { token: marta.token, metodo: "POST", cuerpo: { motivo: "redes" } });
  expect(foto()).toEqual(antes);
  expect(await crearAcceso(db, JUAN).leer("postpeer_perfiles", {})).toEqual([]);
});
