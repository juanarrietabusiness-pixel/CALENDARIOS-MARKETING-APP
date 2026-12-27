import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE, COOKIE_VISITA } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cupoDePublicaciones, suscripcionesPendiente } from "../../worker/lib/suscripciones.js";
import { paginaPublica } from "../../worker/lib/marcaPublica.js";
import { fechaEnZona, sumarDias } from "../../src/lib/agenda.js";
import { sumarPeriodo } from "../../src/lib/planes.js";

// ============================================================
// Vender el calendario (0098, entrega 7 de docs/auditoria-plataforma-2026-12.md): planes, pagos, límites, avisos, registro,
// contraseña por correo y «ver como ella». Y la agencia de siempre, igual que siempre.
// ============================================================

const JUAN = "u-juan";
const CLAVE = "una-clave-larga-1";
const hoy = () => fechaEnZona();
let db, env, correos;
const fetchDeVerdad = globalThis.fetch;

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo, cookie = "" } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}${cookie ? `; ${cookie}` : ""}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env);
const leer = async (ruta, o) => (await pedir(ruta, o)).json();
const uno = (sql, ...v) => db.sqlite.prepare(sql).get(...v);
const correr = (sql, ...v) => db.sqlite.prepare(sql).run(...v);
const cookieDe = (r, nombre = COOKIE) => r.headers.get("Set-Cookie").match(new RegExp(`${nombre}=([^;]*)`))[1];
const crearPlan = async (d = {}) => (await leer("/api/plataforma/planes", { metodo: "POST", cuerpo: { nombre: "Emprendedor", precio: "25", marcas: 1, personas: 2, publicaciones: 2, credito: 8, ...d } })).planes.find((p) => p.nombre === (d.nombre ?? "Emprendedor"));
const abrir = async (empresa, email, plan = null) => {
  const alta = await leer("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, plan } });
  const r = await pedir(`/api/invitacion/${alta.testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: CLAVE, nombre: "Marta" } });
  expect(r.status).toBe(201);
  return { token: cookieDe(r), id: (await r.json()).usuario.ownerId };
};
const encenderCorreo = async (extra = {}) => {
  env.CORREO_API_KEY = "llave-secreta";
  const r = await pedir("/api/plataforma/venta", { metodo: "PUT", cuerpo: { correoProveedor: "resend", correoDe: "Calendario <hola@ejemplo.test>", diasGracia: 5, diasPrueba: 14, ...extra } });
  expect(r.status).toBe(200);
};
const enlaceDelCorreo = () => JSON.stringify(correos.at(-1)).match(/\/invitacion\/([\w-]+)/)[1];

beforeEach(async () => {
  db = d1EnMemoria();
  correos = [];
  globalThis.fetch = async (url, init) => {
    if (new URL(String(url)).hostname === "api.resend.com") { correos.push(JSON.parse(init.body)); return Response.json({ id: "c1" }); }
    throw new Error(`no debía llamar a ${url}`);
  };
  env = { DB: db, HUB: { idFromName: (x) => x, get: () => ({ fetch: async () => new Response("ok") }) } };
  const t = new Date().toISOString();
  correr("insert into users (id, email, password_hash, salt) values (?,?,?,?)", JUAN, "juan@agencia.test", "x", "x");
  correr("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)", JUAN, JUAN, "admin", "Juan", "#1E90FF", t);
  correr("insert or ignore into plataforma_duenos (user_id) values (?)", JUAN);
  correr("insert into sessions (token_hash, user_id, expires_at, created_at) values (?,?,?,?)", await sha256("t-juan"), JUAN, "2999-01-01T00:00:00.000Z", t);
});
afterEach(() => { globalThis.fetch = fetchDeVerdad; });

describe("planes y pagos", () => {
  it("el plan pone límites, créditos y días de prueba al nacer la empresa", async () => {
    const plan = await crearPlan();
    const e = await abrir("Flores", "flores@x.test", plan.id);
    const s = await leer("/api/mi-plan", { token: e.token });
    expect(s).toMatchObject({ pagaHasta: sumarDias(hoy(), 14), estado: "al-dia", limites: { marcas: 1, personas: 2, publicaciones: 2 }, plan: { nombre: "Emprendedor", precio: 25 } });
    expect(uno("select credito_usd c from plataforma_planes where owner_id = ?", e.id).c).toBe(8);
  });

  it("un pago mueve la fecha un mes, y el mismo pago dos veces no la mueve dos", async () => {
    const plan = await crearPlan();
    const e = await abrir("Flores", "flores@x.test", plan.id);
    const pago = { id: "pago-1", metodo: "Yappy" };
    const uno1 = await leer(`/api/plataforma/espacios/${e.id}/pagos`, { metodo: "POST", cuerpo: pago });
    const dos = await leer(`/api/plataforma/espacios/${e.id}/pagos`, { metodo: "POST", cuerpo: pago });
    const hasta = sumarPeriodo(sumarDias(hoy(), 14), "mes");
    expect([uno1.nuevo, uno1.suscripcion.pagaHasta]).toEqual([true, hasta]);
    expect([dos.nuevo, dos.suscripcion.pagaHasta]).toEqual([false, hasta]);
    expect(dos.suscripcion.pagos).toHaveLength(1);
  });

  it("pagar reactiva a la suspendida por falta de pago, no a la suspendida por otra cosa", async () => {
    const plan = await crearPlan();
    for (const [motivo, estado] of [["pago", "activa"], ["", "suspendida"]]) {
      const e = await abrir(`E${motivo}`, `e${motivo}@x.test`, plan.id);
      correr("update plataforma_planes set estado = 'suspendida', motivo = ? where owner_id = ?", motivo, e.id);
      await pedir(`/api/plataforma/espacios/${e.id}/pagos`, { metodo: "POST", cuerpo: { id: `p${motivo}` } });
      expect(uno("select estado from plataforma_planes where owner_id = ?", e.id).estado).toBe(estado);
    }
  });

  it("cambiar un plan cambia sus empresas, y respeta el crédito puesto a mano", async () => {
    const plan = await crearPlan();
    const a = await abrir("A", "a@x.test", plan.id);
    const b = await abrir("B", "b@x.test", plan.id);
    correr("update plataforma_planes set credito_usd = 30 where owner_id = ?", b.id);
    await pedir(`/api/plataforma/planes/${plan.id}`, { metodo: "PUT", cuerpo: { ...plan, marcas: 3, credito: 12 } });
    const de = (id) => ({ ...uno("select marcas, credito_usd from plataforma_planes where owner_id = ?", id) });
    expect([de(a.id), de(b.id)]).toEqual([{ marcas: 3, credito_usd: 12 }, { marcas: 3, credito_usd: 30 }]);
    expect((await pedir(`/api/plataforma/planes/${plan.id}`, { metodo: "DELETE" })).status).toBe(400);
  });

  it("nada de esto es para quien no lleva la plataforma, y la agencia no tiene plan", async () => {
    const e = await abrir("Flores", "flores@x.test");
    for (const r of ["venta", "consumo", `espacios/${e.id}/plan`]) expect((await pedir(`/api/plataforma/${r}`, { token: e.token })).status).toBe(404);
    expect((await pedir("/api/mi-plan")).status).toBe(404);
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/plan`, { metodo: "PUT", cuerpo: {} })).status).toBe(400);
  });
});

describe("los límites", () => {
  const marca = (id) => ({ metodo: "PUT", cuerpo: { id, name: "Otra" } });
  it("no cabe otra marca, la suya se sigue guardando y la agencia no tiene tope", async () => {
    const e = await abrir("Flores", "flores@x.test", (await crearPlan()).id);
    const suya = uno("select id from clients where owner_id = ?", e.id).id;
    const r = await pedir("/api/clientes/otra", { ...marca("otra"), token: e.token });
    expect([r.status, (await r.json()).codigo]).toEqual([403, "plan"]);
    expect((await pedir(`/api/clientes/${suya}`, { ...marca(suya), token: e.token })).status).toBe(200);
    for (const id of ["a1", "a2", "a3"]) expect((await pedir(`/api/clientes/${id}`, marca(id))).status).toBe(200);
  });

  it("no caben más personas, contando los enlaces por usar", async () => {
    const e = await abrir("Flores", "flores@x.test", (await crearPlan()).id);
    const invitar = () => pedir("/api/equipo/invitacion", { token: e.token, metodo: "POST", cuerpo: { papel: "editor" } });
    expect((await invitar()).status).toBeLessThan(300);
    expect((await invitar()).status).toBe(403);
  });

  it("cuenta publicaciones, no redes, y cada mes por separado", async () => {
    const e = await abrir("Flores", "flores@x.test", (await crearPlan()).id);
    const cabe = await cupoDePublicaciones(env, crearAcceso(db, e.id));
    expect(await cabe("p1", "2031-01-05T10:00:00Z")).toBeNull();
    expect(await cabe("p1", "2031-01-05T10:00:00Z")).toBeNull();
    expect(await cabe("p2", "2031-01-31T23:00:00Z")).toBeNull();
    expect(await cabe("p3", "2031-01-09T10:00:00Z")).toMatch(/2 publicaciones/);
    expect(await cabe("p3", "2031-02-01T10:00:00Z")).toBeNull();
    expect(await cupoDePublicaciones(env, crearAcceso(db, JUAN))).toBeNull();
  });
});

describe("el cron de cobros", () => {
  const vuelta = () => suscripcionesPendiente(env, new Date("2030-01-01T10:07:00Z"));
  const avisosDe = (id) => db.sqlite.prepare("select texto from avisos where owner_id = ?").all(id).map((a) => a.texto);

  it("avisa una vez de que vence, y no a quien le falta mucho", async () => {
    const plan = await crearPlan();
    const pronto = await abrir("Pronto", "p@x.test", plan.id);
    const lejos = await abrir("Lejos", "l@x.test", plan.id);
    correr("update plataforma_planes set paga_hasta = ? where owner_id = ?", sumarDias(hoy(), 3), pronto.id);
    expect(await vuelta()).toBe(true);
    await vuelta();
    expect(avisosDe(pronto.id).filter((t) => /vence el/.test(t))).toHaveLength(1);
    expect(avisosDe(lejos.id)).toHaveLength(0);
  });

  it("sin «poner en pausa» no suspende a nadie; con él, sólo pasada la gracia", async () => {
    const plan = await crearPlan();
    const e = await abrir("Tarde", "t@x.test", plan.id);
    const estado = () => uno("select estado, motivo from plataforma_planes where owner_id = ?", e.id);
    const vencer = (dias) => correr("update plataforma_planes set paga_hasta = ? where owner_id = ?", sumarDias(hoy(), -dias), e.id);
    vencer(30);
    await vuelta(); await vuelta();
    expect(estado().estado).toBe("activa");
    await pedir("/api/plataforma/venta", { metodo: "PUT", cuerpo: { suspenderAuto: true, diasGracia: 5, diasPrueba: 14 } });
    vencer(5);
    await vuelta(); await vuelta();
    expect(estado().estado).toBe("activa");
    vencer(6);
    await vuelta();
    expect({ ...estado() }).toEqual({ estado: "suspendida", motivo: "pago" });
  });

  it("avisa del 80 % de los créditos una vez, y otra tras recargar", async () => {
    const e = await abrir("Gastona", "g@x.test", (await crearPlan()).id);
    const mes = new Date().toISOString().slice(0, 7);
    const gastar = (usd, id) => correr("insert into consumo_ia (id, owner_id, mes, proveedor, modelo, funcion, costo_usd, created_at) values (?,?,?,?,?,?,?,?)", id, e.id, mes, "kie", "m", "chat", usd, new Date().toISOString());
    const suyos = () => avisosDe(e.id).filter((t) => /créditos/.test(t)).length;
    gastar(5, "g1"); await vuelta(); expect(suyos()).toBe(0);
    gastar(2, "g2"); await vuelta(); await vuelta(); expect(suyos()).toBe(1);
    await pedir(`/api/plataforma/espacios/${e.id}/recargas`, { metodo: "POST", cuerpo: { usd: "2" } });
    await vuelta(); expect(suyos()).toBe(1);
    gastar(1.5, "g3"); await vuelta(); expect(suyos()).toBe(2);
  });
});

describe("la puerta con correo", () => {
  it("cerrada de fábrica, y no se abre sin correo", async () => {
    expect(await leer("/api/registro", { token: null })).toMatchObject({ registro: false, correo: false, planes: [] });
    expect((await pedir("/api/registro", { token: null, metodo: "POST", cuerpo: { empresa: "X", email: "x@x.test" } })).status).toBe(400);
    expect((await pedir("/api/plataforma/venta", { metodo: "PUT", cuerpo: { registroAbierto: true } })).status).toBe(400);
  });

  it("el registro manda un enlace a ese correo, y la cuenta nace con él y su plan", async () => {
    const plan = await crearPlan({ visible: true, enlacePago: "https://pagos.test/x" });
    await crearPlan({ nombre: "Secreto" });
    await encenderCorreo({ registroAbierto: true });
    const puerta = await leer("/api/registro", { token: null });
    expect(puerta.planes.map((p) => p.nombre)).toEqual(["Emprendedor"]);
    expect(puerta.planes[0]).not.toHaveProperty("enlacePago");
    expect(await leer("/api/registro", { token: null, metodo: "POST", cuerpo: { empresa: "Pan", email: "Pan@x.test", plan: plan.id } })).toEqual({ ok: true });
    const enlace = enlaceDelCorreo();
    expect(await leer(`/api/invitacion/${enlace}`, { token: null })).toMatchObject({ correoFijo: true });
    // Aunque quien tenga el enlace mande otro correo, la cuenta es del que lo recibió.
    const r = await pedir(`/api/invitacion/${enlace}`, { token: null, metodo: "POST", cuerpo: { email: "otro@x.test", password: CLAVE, nombre: "Pan" } });
    const { usuario } = await r.json();
    expect(usuario.email).toBe("pan@x.test");
    expect((await leer("/api/mi-plan", { token: cookieDe(r) })).plan.nombre).toBe("Emprendedor");
  });

  it("no cuenta quién tiene cuenta: misma respuesta, y el correo lo sabe sólo su dueño", async () => {
    await encenderCorreo({ registroAbierto: true });
    const r = await pedir("/api/registro", { token: null, metodo: "POST", cuerpo: { empresa: "X", email: "juan@agencia.test" } });
    expect([r.status, await r.json()]).toEqual([200, { ok: true }]);
    expect(correos.at(-1).subject).toMatch(/Ya tienes cuenta/);
    expect(uno("select count(*) n from plataforma_altas").n).toBe(0);
    const n = correos.length;
    expect(await leer("/api/olvide", { token: null, metodo: "POST", cuerpo: { email: "nadie@x.test" } })).toEqual({ ok: true });
    expect(correos).toHaveLength(n);
  });

  it("un robot que rellena la trampa no manda nada, y hay tope por correo", async () => {
    await encenderCorreo({ registroAbierto: true });
    await pedir("/api/registro", { token: null, metodo: "POST", cuerpo: { empresa: "X", email: "r@x.test", sitio: "spam" } });
    expect(correos).toHaveLength(0);
    const estados = [];
    for (let i = 0; i < 5; i++) estados.push((await pedir("/api/olvide", { token: null, metodo: "POST", cuerpo: { email: "r@x.test" } })).status);
    expect(estados.at(-1)).toBe(429);
  });

  it("recuperar la contraseña: dos enlaces valen, y al usar uno mueren los dos", async () => {
    const e = await abrir("Flores", "flores@x.test");
    await encenderCorreo();
    const olvidar = async () => { await pedir("/api/olvide", { token: null, metodo: "POST", cuerpo: { email: "flores@x.test" } }); return enlaceDelCorreo(); };
    const [a, b] = [await olvidar(), await olvidar()];
    const poner = (t) => pedir(`/api/invitacion/${t}`, { token: null, metodo: "POST", cuerpo: { password: "otra-clave-larga-2" } });
    expect((await poner(a)).status).toBeLessThan(300);
    expect((await poner(b)).status).toBeGreaterThanOrEqual(400);
    expect((await pedir("/api/yo", { token: e.token })).status).toBe(401);
  });
});

describe("ver como una empresa", () => {
  it("ve lo suyo, no cambia nada, queda en el registro y sale", async () => {
    const e = await abrir("Flores", "flores@x.test");
    const r = await pedir(`/api/plataforma/espacios/${e.id}/visitar`, { metodo: "POST", cuerpo: {} });
    const cookie = `${COOKIE_VISITA}=${cookieDe(r, COOKIE_VISITA)}`;
    const { usuario } = await leer("/api/yo", { cookie });
    expect(usuario).toMatchObject({ id: JUAN, ownerId: e.id, soloLectura: true, plataforma: false, visita: { empresa: "Flores" } });
    expect((await leer("/api/espacio", { cookie })).clients.map((c) => c.name)).toEqual(["Flores"]);
    expect((await pedir("/api/clientes/x", { cookie, metodo: "PUT", cuerpo: { id: "x", name: "X" } })).status).toBe(403);
    expect((await pedir("/api/ayuda", { cookie, metodo: "POST", cuerpo: { texto: "hola" } })).status).toBe(403);
    for (const r of ["redes/meta/conectar", "drive/conectar", "redes/youtube/conectar"]) expect((await pedir(`/api/${r}`, { cookie })).status).toBe(403);
    expect((await pedir("/api/plataforma", { cookie })).status).toBe(404);
    expect((await pedir("/api/visita", { cookie, metodo: "DELETE" })).headers.get("Set-Cookie")).toMatch(/__Host-visita=;.*Max-Age=0/);
    expect(uno("select count(*) n from plataforma_registro where accion = 'visita'").n).toBe(1);
  });

  it("la cookie no le sirve a nadie más, ni para entrar en otra agencia", async () => {
    const a = await abrir("A", "a@x.test");
    const b = await abrir("B", "b@x.test");
    expect((await leer("/api/yo", { token: a.token, cookie: `${COOKIE_VISITA}=${b.id}` })).usuario.ownerId).toBe(a.id);
    for (const raro of ["%E0%A4%A", "no-existe", JUAN]) expect((await leer("/api/yo", { cookie: `${COOKIE_VISITA}=${raro}` })).usuario).toMatchObject({ ownerId: JUAN, plataforma: true });
  });
});

describe("la marca en los enlaces públicos", () => {
  it("las páginas que pasan por el Worker son las que se retocan", () => {
    const conf = readFileSync("wrangler.jsonc", "utf8");
    for (const p of ["aprobar", "informe", "informe-anuncios", "ventas", "voz", "auditoria", "formulario"]) {
      expect(conf).toContain(`"/${p}"`);
      expect(paginaPublica(`/${p}`)).toBe(p);
    }
    expect(paginaPublica("/cliente/informe")).toBeNull();
    expect(paginaPublica("/constructor")).toBeNull();
  });
});
