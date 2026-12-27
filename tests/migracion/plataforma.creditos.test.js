import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { situacionPresupuesto, estadoPresupuesto, bloqueoPorPresupuesto, prepararIA, mesActual } from "../../worker/lib/configIA.js";

// ============================================================
// Los créditos de IA de cada empresa (Fase 2 de docs/propuesta-calendario-para-empresas.md · 0090)
//
//   · Sin plan (la agencia) el presupuesto es EXACTAMENTE el de siempre.
//   · Con plan manda el tope más bajo; el de la plataforma siempre detiene, y con 0 está agotado.
//   · Un alta nace con sus créditos; Juan los cambia y recarga (sólo este mes); a la agencia no se le pueden poner.
// ============================================================

describe("situacionPresupuesto (pura)", () => {
  const config = (extra = {}) => ({ presupuesto_usd: 30, al_limite: "avisar", ...extra });

  it("sin plan es estadoPresupuesto con el presupuesto propio, sea cual sea el gasto", () => {
    for (const gasto of [0, 10, 25, 30, 99]) {
      for (const c of [config(), config({ presupuesto_usd: 0 }), config({ al_limite: "bajar" })]) {
        expect(situacionPresupuesto(c, gasto)).toEqual({
          ...estadoPresupuesto(gasto, c.presupuesto_usd), tope: c.presupuesto_usd, alLimite: c.al_limite, dePlataforma: false,
        });
      }
    }
  });

  it("con plan manda el más bajo; el de la plataforma detiene aunque el espacio diga avisar o bajar", () => {
    const plan = { credito: 10, extra: 0, limite: 10 };
    expect(situacionPresupuesto(config({ plataforma: plan }), 5)).toMatchObject({ estado: "ok", tope: 10, alLimite: "detener", dePlataforma: true });
    expect(situacionPresupuesto(config({ plataforma: plan, al_limite: "bajar" }), 10)).toMatchObject({ estado: "agotado", alLimite: "detener" });
    expect(situacionPresupuesto(config({ plataforma: plan, presupuesto_usd: 0 }), 12)).toMatchObject({ estado: "agotado", tope: 10 });
    // Su propio presupuesto, más bajo, llega antes y conserva lo que eligió.
    expect(situacionPresupuesto(config({ plataforma: plan, presupuesto_usd: 4, al_limite: "bajar" }), 4)).toMatchObject({ estado: "agotado", tope: 4, alLimite: "bajar", dePlataforma: false });
    // Pero «bajar» no pasa del de la plataforma.
    expect(situacionPresupuesto(config({ plataforma: plan, presupuesto_usd: 4, al_limite: "bajar" }), 10)).toMatchObject({ estado: "agotado", alLimite: "detener", dePlataforma: true });
    expect(situacionPresupuesto(config({ plataforma: { credito: 0, extra: 0, limite: 0 } }), 0)).toMatchObject({ estado: "agotado", alLimite: "detener" });
  });
});

const JUAN = "u-juan";
const OTRA = "u-otra";
let db;
let env;

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  for (const [id, email] of [[JUAN, "juan@agencia.com"], [OTRA, "otra@empresa.com"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#654321", "2026-06-01T00:00:00.000Z");
  s.exec(readFileSync(new URL("../../migraciones/d1/0089_plataforma.sql", import.meta.url), "utf8").replace(/^alter table.*$/gm, ""));
  for (const [token, user] of [["t-juan", JUAN], ["t-otra", OTRA]]) {
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(token), user, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
});

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env);

const gastar = (owner, usd, mes = mesActual()) =>
  db.sqlite.prepare("insert into consumo_ia (id, owner_id, mes, costo_usd) values (?,?,?,?)").run(crypto.randomUUID(), owner, mes, usd);

/** Da un alta con esos créditos y la acepta. → { id, cookie } del espacio nuevo. */
async function empresaNueva(credito) {
  const { testigo } = await (await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "Floristería", credito } })).json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email: "flor@flor.com", password: "una-clave-larga-1", nombre: "Flor" } });
  const { usuario } = await r.json();
  return { id: usuario.ownerId, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}

describe("los créditos de una empresa", () => {
  it("el alta nace con sus créditos y la IA se detiene al gastarlos; la agencia, con el mismo gasto, sigue", async () => {
    const flor = await empresaNueva(15);
    const gasto = await (await pedir("/api/ia/gasto", { token: flor.cookie })).json();
    expect(gasto).toMatchObject({ total: 0, presupuesto: 15, alLimite: "detener", estado: "ok", plataforma: { credito: 15, extra: 0, limite: 15, manda: true } });

    gastar(flor.id, 15.5);
    gastar(JUAN, 15.5);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, flor.id))).toMatch(/Se acabaron los créditos de IA de este mes \(\$15\.00\)/);
    expect((await prepararIA({}, crearAcceso(db, flor.id))).bloqueo).toMatch(/recarga/);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, JUAN))).toBeNull();

    // La agencia contesta lo mismo de siempre: su presupuesto (30 por defecto), sin clave de plataforma.
    expect(await (await pedir("/api/ia/gasto")).json()).toEqual({ mes: mesActual(), total: 15.5, presupuesto: 30, alLimite: "avisar", estado: "ok", porcentaje: (15.5 / 30) * 100 });
  });

  it("una recarga es sólo de este mes y se suma; cambiar lo de al mes no toca la recarga; todo queda en el registro", async () => {
    const flor = await empresaNueva(10);
    gastar(flor.id, 10);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, flor.id))).not.toBeNull();

    expect((await (await pedir(`/api/plataforma/espacios/${flor.id}/recargas`, { metodo: "POST", cuerpo: { usd: 5 } })).json()).plan).toEqual({ credito: 10, extra: 5, limite: 15 });
    expect((await (await pedir(`/api/plataforma/espacios/${flor.id}/recargas`, { metodo: "POST", cuerpo: { usd: "2,5" } })).json()).plan).toEqual({ credito: 10, extra: 7.5, limite: 17.5 });
    expect(await bloqueoPorPresupuesto(crearAcceso(db, flor.id))).toBeNull();
    expect((await (await pedir(`/api/plataforma/espacios/${flor.id}/creditos`, { metodo: "PUT", cuerpo: { credito: 20 } })).json()).plan).toEqual({ credito: 20, extra: 7.5, limite: 27.5 });

    // Una recarga de otro mes ya no cuenta.
    db.sqlite.prepare("update plataforma_planes set extra_mes = '2020-01' where id = ?").run(flor.id);
    const { espacios } = await (await pedir("/api/plataforma/espacios")).json();
    expect(espacios.find((e) => e.id === flor.id)).toMatchObject({ gastoMes: 10, plan: { credito: 20, extra: 0, limite: 20 } });
    expect(espacios.find((e) => e.id === JUAN).plan).toBeNull();

    const rastro = (await (await pedir("/api/plataforma/registro")).json()).map((r) => r.accion);
    expect(rastro.filter((a) => a === "recarga")).toHaveLength(2);
    expect(rastro).toContain("creditos");
  });

  it("a la agencia no se le ponen créditos; importes raros, no; un espacio que no existe, tampoco; otra persona, 404", async () => {
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/creditos`, { metodo: "PUT", cuerpo: { credito: 5 } })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/recargas`, { metodo: "POST", cuerpo: { usd: 5 } })).status).toBe(400);
    expect(db.sqlite.prepare("select count(*) as n from plataforma_planes").get().n).toBe(0);
    for (const v of [0, -3, "abc", 5000]) {
      expect((await pedir(`/api/plataforma/espacios/${OTRA}/creditos`, { metodo: "PUT", cuerpo: { credito: v } })).status).toBe(400);
    }
    expect((await pedir("/api/plataforma/espacios/nadie/creditos", { metodo: "PUT", cuerpo: { credito: 5 } })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${OTRA}/creditos`, { token: "t-otra", metodo: "PUT", cuerpo: { credito: 500 } })).status).toBe(404);
    expect((await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "X", credito: 0 } })).status).toBe(400);
    // Un espacio de antes sin plan: Juan se lo pone y desde ahí lleva tope.
    expect((await pedir(`/api/plataforma/espacios/${OTRA}/creditos`, { metodo: "PUT", cuerpo: { credito: 8 } })).status).toBe(200);
    gastar(OTRA, 8);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, OTRA))).not.toBeNull();
  });

  it("la empresa ve su plan en Ajustes y no puede subirlo con su propio presupuesto", async () => {
    const flor = await empresaNueva(10);
    await pedir("/api/ajustes", { token: flor.cookie, metodo: "PUT", cuerpo: { presupuesto_usd: 500, al_limite: "bajar" } });
    const ajustes = await (await pedir("/api/ajustes", { token: flor.cookie })).json();
    expect(ajustes).toMatchObject({ presupuesto_usd: 500, plataforma: { limite: 10 } });
    gastar(flor.id, 10);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, flor.id))).not.toBeNull();
    expect((await pedir("/api/ajustes")).status).toBe(200);
    expect((await (await pedir("/api/ajustes")).json()).plataforma).toBeUndefined();
  });
});

describe("lo que está en marcha cuenta (0096)", () => {
  const trabajo = (n, usd, dueno = OTRA) => {
    db.sqlite.prepare("insert or ignore into clients (id, owner_id, name) values (?,?,?)").run(`c-${dueno}`, dueno, "Marca");
    for (let i = 0; i < n; i++) {
      db.sqlite.prepare("insert into estudio_trabajos (id, owner_id, client_id, tipo, motor, modelo, prompt, estado, costo_estimado) values (?,?,?,?,?,?,?,?,?)")
        .run(`t-${dueno}-${usd}-${i}`, dueno, `c-${dueno}`, "imagen", "google", "m", "p", "en_cola", usd);
    }
  };
  const plan = (usd) => db.sqlite.prepare("insert or replace into plataforma_planes (id, owner_id, credito_usd) values (?,?,?)").run(OTRA, OTRA, usd);

  it("un pedido que no cabe con lo pendiente se niega; uno que cabe, no", async () => {
    plan(5);
    trabajo(4, 1);
    const acceso = crearAcceso(db, OTRA);
    expect(await bloqueoPorPresupuesto(acceso, { costo: 1 })).toBeNull();
    expect(await bloqueoPorPresupuesto(acceso, { costo: 1.5 })).toMatch(/no cabe/);
    // Ya apuntado: es una de las filas, no se cuenta dos veces.
    expect(await bloqueoPorPresupuesto(acceso, { costo: 1, yaApuntado: true })).toBeNull();
  });

  it("la agencia, sin plan, sigue sin tope", async () => {
    trabajo(60, 3, JUAN);
    expect(await bloqueoPorPresupuesto(crearAcceso(db, JUAN), { costo: 99 })).toBeNull();
  });
});
