import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { crearAcceso, clientesPorAlertar, clientesSinInformeAnuncios } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";
import { conCuenta, asignarCuentaACliente, cuentasDelCliente, buscarCuenta, sufijoDeCuenta, nombreConCuenta, enlaceConCuenta } from "../../worker/lib/cuentasAnuncios.js";
import { enPautaDelCliente } from "../../worker/lib/enPauta.js";
import { pendientesDeRevisar, resumenDeLaAgencia } from "../../worker/lib/revision3q.js";
import { metaPorSemana, sumarSemanas } from "../../worker/lib/ventas.js";
import { clavePublicacion } from "../../src/lib/enPauta.js";
import { cuentasDe, conNombreDeCuenta } from "../../src/lib/cuentasAnuncios.js";
import { enSuCuenta, ponerCuentaActiva, cuentaEnUso } from "../../src/lib/cuentaActiva.js";

// ============================================================
// VARIAS CUENTAS PUBLICITARIAS POR CLIENTE (0111), contra una D1 de verdad y una Meta de mentira
//
//   1. Agregar una no quita la que había, y con UNA sola todo sigue igual (las claves, los ids, los textos).
//   2. Lo de cada cuenta no se mezcla: campañas, borradores, plan, informe, revisión, lo que está en pauta y el WhatsApp.
//   3. Cambiar algo sin decir la cuenta, con varias, se niega y las nombra: por la API y por el MCP.
//   4. Una cuenta que no es de ese cliente no vale.
// ============================================================

const JEFE = "u-jefe";
const A = "act_111";
const B = "act_222";
let db;
let env;
let llamadas;

const respuesta = (datos, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: { "content-type": "application/json" } });
const GASTO = { 111: "10", 222: "70" };

async function meta(entrada, init = {}) {
  const u = new URL(String(entrada));
  if (u.hostname !== "graph.facebook.com") throw new Error(`Petición a Internet en un test: ${u.href}`);
  const metodo = init.method ?? "GET";
  const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
  llamadas.push({ metodo, ruta });
  const m = /^\/act_(\d+)\/(\w+)/.exec(ruta);
  if (m && metodo === "GET") {
    const cifra = { spend: GASTO[m[1]], impressions: "1000", reach: "900", clicks: "30", date_start: "2026-09-28", date_stop: "2026-10-04" };
    if (m[2] === "campaigns") return respuesta({ data: [{ id: `9${m[1]}`, name: `Campaña de ${m[1]}`, status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", account_id: m[1], insights: { data: [cifra] } }] });
    if (m[2] === "insights") return respuesta({ data: [cifra] });
    return respuesta({ data: [] });
  }
  return respuesta({ data: [] });
}

const pedir = (camino, { method = "GET", body } = {}) => worker.fetch(new Request(`https://calendarios.test/api/anuncios${camino}`, {
  method, headers: { cookie: `${COOKIE}=t-jefe`, origin: "https://calendarios.test", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
}), env, { waitUntil() {}, passThroughOnException() {} });

const acceso = () => crearAcceso(db, JEFE);
const usuario = { id: JEFE, ownerId: JEFE, rol: "admin", nombre: "Juan" };
const mcp = () => crearHerramientasMCP({ env, acceso: acceso(), usuario });
const texto = (r) => r.content.map((b) => b.text ?? "").join("\n");
const asignar = async (act, cliente) => {
  const a = acceso();
  return asignarCuentaACliente(a, await a.leerUno("cuentas_anuncios", { id: `${JEFE}:${act}` }), cliente);
};

beforeEach(async () => {
  db = d1EnMemoria();
  llamadas = [];
  env = { DB: db, META_APP_ID: "1", META_APP_SECRET: "secreto-meta", IMAGENES: { get: async () => null }, HUB: undefined };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "jefe@a.com", "x", "x");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-jefe"), JEFE, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  for (const [id, n] of [["c1", "Óptica"], ["c2", "Muebles"]]) s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run(id, JEFE, n);
  s.prepare("insert into integracion_meta (id, owner_id, nombre, token_cifrado, origen, permisos) values (?,?,?,?,?,?)")
    .run(JEFE, JEFE, "Juan", await cifrarMeta(env, "token"), "https://calendarios.test", JSON.stringify(["pages_show_list", "ads_read", "ads_management"]));
  const c = s.prepare("insert into cuentas_anuncios (id, owner_id, externo_id, nombre, moneda, zona_horaria, estado, created_at) values (?,?,?,?,?,?,?,?)");
  c.run(`${JEFE}:${A}`, JEFE, A, "Óptica - Ciudad", "USD", "America/Panama", 1, "2026-01-02T00:00:00.000Z");
  c.run(`${JEFE}:${B}`, JEFE, B, "Óptica - Oeste", "USD", "America/Panama", 1, "2026-01-01T00:00:00.000Z");
  vi.stubGlobal("fetch", vi.fn(meta));
});
afterEach(() => { vi.unstubAllGlobals(); db?.sqlite.close?.(); });

describe("asignar", () => {
  it("agregar una segunda no quita la primera, y la primera sigue siendo la de siempre", async () => {
    await pedir(`/cuentas/${JEFE}:${A}`, { method: "PUT", body: { clientId: "c1" } });
    const res = await pedir(`/cuentas/${JEFE}:${B}`, { method: "PUT", body: { clientId: "c1" } });
    expect(res.status).toBe(200);
    // B llegó antes a la base, pero la primera es la que ya tenía el cliente.
    expect((await cuentasDelCliente(acceso(), "c1")).map((c) => [c.externo_id, c.clave])).toEqual([[A, ""], [B, B]]);
    const { cuentas } = await (await pedir("/estado")).json();
    expect(cuentasDe(cuentas, "c1").map((c) => c.externoId)).toEqual([A, B]);
  });

  it("una que se quita y vuelve recupera lo suyo; en otro cliente empieza de cero", async () => {
    await asignar(A, "c1");
    await asignar(B, "c1");
    await asignar(B, null);
    expect((await asignar(B, "c1")).clave).toBe(B);
    await asignar(B, null);
    expect((await asignar(B, "c2")).clave).toBe("");
  });

  it("si se quita la primera, la que queda no hereda lo guardado de la otra", async () => {
    await asignar(A, "c1");
    await asignar(B, "c1");
    await asignar(A, null);
    const v = await conCuenta(acceso(), "c1");
    expect(v.cuenta.externo_id).toBe(B);
    expect(sufijoDeCuenta(v.acceso)).toBe(`@${B}`);
    expect((await asignar(A, "c1")).clave).toBe("");
  });
});

describe("con una sola cuenta, todo como siempre", () => {
  it("ni sufijo en los ids, ni nombre de la cuenta en los textos, ni pregunta", async () => {
    await asignar(A, "c1");
    const v = await conCuenta(acceso(), "c1", "", { exigir: true });
    expect(sufijoDeCuenta(v.acceso)).toBe("");
    expect(nombreConCuenta(v.acceso, "Óptica")).toBe("Óptica");
    expect(enlaceConCuenta(v.acceso, "/x")).toBe("/x");
    expect(texto(await mcp().llamar("borradores_de_anuncios", { cliente: "c1" }))).not.toContain("CUENTA PUBLICITARIA");
    expect((await pedir("/clientes/c1/borradores", { method: "POST", body: { borrador: { nombre: "Uno" }, nombre: "Uno" } })).status).toBeLessThan(300);
    const [p] = await pendientesDeRevisar(acceso());
    expect(p).not.toHaveProperty("cuentaId");
    expect((await resumenDeLaAgencia(acceso()))[0]).not.toHaveProperty("cuentaId");
  });

  it("sin ninguna cuenta tampoco cambia nada", async () => {
    expect((await pedir("/clientes/c1/borradores")).status).toBe(200);
    expect((await conCuenta(acceso(), "c1", "", { exigir: true })).cuenta).toBeNull();
  });
});

describe("con dos, nada se mezcla", () => {
  beforeEach(async () => { await asignar(A, "c1"); await asignar(B, "c1"); });

  it("las campañas y las cifras son las de la cuenta que se pide", async () => {
    const de = async (q) => (await (await pedir(`/clientes/c1/campanas?rango=30${q}`)).json()).campanas.map((c) => c.nombre);
    expect(await de("")).toEqual(["Campaña de 111"]);
    expect(await de(`&cuenta=${B}`)).toEqual(["Campaña de 222"]);
  });

  it("los borradores de una no salen en la otra ni se abren desde ella", async () => {
    const r = await pedir(`/clientes/c1/borradores?cuenta=${B}`, { method: "POST", body: { borrador: { nombre: "Del Oeste" }, nombre: "Del Oeste" } });
    expect(r.status).toBeLessThan(300);
    const de = async (c) => (await (await pedir(`/clientes/c1/borradores?cuenta=${c}`)).json()).length;
    expect([await de(A), await de(B)]).toEqual([0, 1]);
    const { id } = db.sqlite.prepare("select id from anuncios_borradores").get();
    await pedir(`/clientes/c1/borradores/${id}?cuenta=${A}`, { method: "DELETE" });
    expect(await de(B)).toBe(1);
  });

  it("lo que depende de lo que corre va aparte; los números del negocio son los mismos", async () => {
    const enA = (await conCuenta(acceso(), "c1", A)).acceso;
    const enB = (await conCuenta(acceso(), "c1", B)).acceso;
    const t = "2026-10-01T00:00:00.000Z";
    await enA.guardar("anuncios_clientes", { id: "c1", client_id: "c1", negocio: '{"v":1}', whatsapp_anuncios: "50761110000", updated_at: t });
    await enB.actualizar("anuncios_clientes", { client_id: "c1" }, { whatsapp_anuncios: "50762220000", revisada_at: t });
    const a = await enA.leerUno("anuncios_clientes", { client_id: "c1" });
    const b = await enB.leerUno("anuncios_clientes", { client_id: "c1" });
    expect([a.whatsapp_anuncios, a.revisada_at]).toEqual(["50761110000", null]);
    expect([b.whatsapp_anuncios, b.revisada_at]).toEqual(["50762220000", t]);
    expect(b.negocio).toBe(a.negocio);
  });

  it("el calendario ve lo que está en pauta en cualquiera de las dos", async () => {
    const pauta = (post, gasto) => JSON.stringify({ v: 1, publicaciones: { [clavePublicacion("cal", post)]: { calendarId: "cal", postId: post, activo: true, gasto, anuncios: [] } } });
    const enA = (await conCuenta(acceso(), "c1", A)).acceso;
    const enB = (await conCuenta(acceso(), "c1", B)).acceso;
    await enA.guardar("anuncios_clientes", { id: "c1", client_id: "c1", en_pauta: pauta("p1", 1), updated_at: "2026-10-01T00:00:00.000Z" });
    await enB.actualizar("anuncios_clientes", { client_id: "c1" }, { en_pauta: pauta("p2", 2) });
    const claves = async (a) => Object.values((await enPautaDelCliente(a, "c1")).publicaciones).map((p) => p.postId).sort();
    expect(await claves(acceso())).toEqual(["p1", "p2"]);
    expect(await claves(enA)).toEqual(["p1"]);
    expect(await claves(enB)).toEqual(["p2"]);
  });

  it("el plan de cada cuenta se guarda aparte", async () => {
    const poner = (cuenta, inversion) => pedir(`/clientes/c1/ciclo?cuenta=${cuenta}`, { method: "PUT", body: { mes: "2026-10", ajustes: { inversion } } });
    expect((await poner(A, 300)).status).toBe(200);
    expect((await poner(B, 900)).status).toBe(200);
    const leer = async (c) => (await (await pedir(`/clientes/c1/ciclo?mes=2026-10&cuenta=${c}`)).json()).guardado.ajustes.inversion;
    expect([await leer(A), await leer(B)]).toEqual([300, 900]);
    expect(db.sqlite.prepare("select id from planes_campana").all().filter((f) => f.id.endsWith(`@${B}`))).toHaveLength(1);
  });

  it("un cambio sin decir la cuenta se niega y las nombra; los números del negocio no preguntan", async () => {
    const r = await pedir("/clientes/c1/campanas/9111/pausar", { method: "POST", body: {} });
    expect(r.status).toBe(409);
    const d = await r.json();
    expect(d.escogerCuenta.map((c) => c.externoId)).toEqual([A, B]);
    expect(d.error).toContain("Óptica - Oeste");
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
    expect((await pedir("/clientes/c1/negocio?meta=0")).status).toBe(200);
  });

  it("la cuenta de otro cliente no vale", async () => {
    await asignar(B, null);
    await asignar(B, "c2");
    expect((await pedir(`/clientes/c1/campanas?rango=30&cuenta=${B}`)).status).toBe(404);
  });

  it("Mi día, el resumen de la agencia y el cron van cuenta por cuenta", async () => {
    expect((await pendientesDeRevisar(acceso())).map((p) => p.cuentaNombre).sort()).toEqual(["Óptica - Ciudad", "Óptica - Oeste"]);
    const clientes = await resumenDeLaAgencia(acceso());
    expect(clientes.map((c) => conNombreDeCuenta(c.nombre, c)).sort()).toEqual(["Óptica · Óptica - Ciudad", "Óptica · Óptica - Oeste"]);
    const alertar = await clientesPorAlertar(db, "2026-10-05", 10);
    expect(alertar.map((f) => f.cuenta).sort()).toEqual([A, B]);
    await acceso().guardar("anuncios_clientes", { id: "c1", client_id: "c1", informe_automatico: 1, updated_at: "2026-10-01T00:00:00.000Z" });
    const informe = await clientesSinInformeAnuncios(db, "2026-09", 10);
    expect(informe.map((f) => f.cuenta).sort()).toEqual([A, B]);
  });

  it("las ventas de la semana suman el gasto de las dos y lo dicen", async () => {
    const m = await metaPorSemana(env, acceso(), "c1", { desde: "2026-09-28", hasta: "2026-10-04" });
    expect(m.estado).toBe("ok");
    expect(Object.values(m.porSemana).reduce((t, s) => t + (s.gasto ?? 0), 0)).toBe(80);
    expect(m.mensaje).toContain("Óptica - Oeste");
    expect(sumarSemanas([{ a: { gasto: 0.1 } }, { a: { gasto: 0.2 }, b: { gasto: 1 } }])).toEqual({ a: { gasto: 0.3 }, b: { gasto: 1 } });
  });

  it("con monedas distintas no suma: lo dice", async () => {
    db.sqlite.prepare("update cuentas_anuncios set moneda = 'COP' where externo_id = ?").run(B);
    const m = await metaPorSemana(env, acceso(), "c1", { desde: "2026-09-28", hasta: "2026-10-04" });
    expect(m.porSemana).toBeNull();
    expect(m.mensaje).toContain("monedas distintas");
  });
});

describe("por MCP", () => {
  beforeEach(async () => { await asignar(A, "c1"); await asignar(B, "c1"); });

  it("sin decir la cuenta, las nombra y no hace nada", async () => {
    for (const n of ["ver_anuncios", "revisar_campanas", "plan_de_campanas", "borradores_de_anuncios", "pausar_anuncios"]) {
      const r = await mcp().llamar(n, { cliente: "c1", id: "9111", nivel: "campana" });
      expect(r.isError, n).toBe(true);
      expect(texto(r), n).toContain("Óptica - Ciudad");
      expect(texto(r), n).toContain(B);
    }
    expect(llamadas).toHaveLength(0);
  });

  it("con la cuenta (por nombre o por id), trabaja en ella y lo dice", async () => {
    const r = texto(await mcp().llamar("ver_anuncios", { cliente: "c1", cuenta: "oeste" }));
    expect(r).toContain("CUENTA PUBLICITARIA: «Óptica - Oeste» (act_222)");
    expect(r).toContain("Campaña de 222");
    expect(r).not.toContain("Campaña de 111");
    expect(llamadas.some((l) => l.ruta.startsWith("/act_111"))).toBe(false);
  });

  it("un borrador sabe de qué cuenta es, y no se abre desde otra", async () => {
    await pedir(`/clientes/c1/borradores?cuenta=${B}`, { method: "POST", body: { borrador: { nombre: "Del Oeste" }, nombre: "Del Oeste" } });
    const { id } = db.sqlite.prepare("select id from anuncios_borradores").get();
    expect(texto(await mcp().llamar("borradores_de_anuncios", { cliente: "c1", borrador: id }))).toContain("act_222");
    const r = await mcp().llamar("borradores_de_anuncios", { cliente: "c1", borrador: id, cuenta: "ciudad" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("Óptica - Oeste");
  });

  it("un nombre que vale para las dos no escoge por su cuenta", async () => {
    const cuentas = await cuentasDelCliente(acceso(), "c1");
    expect(() => buscarCuenta(cuentas, "optica")).toThrow(/puede ser/);
    expect(buscarCuenta(cuentas, "222").externo_id).toBe(B);
  });
});

describe("la pantalla", () => {
  it("añade la cuenta escogida a cada llamada, y sin escoger la ruta sale como siempre", () => {
    expect(enSuCuenta("c1", "/x")).toBe("/x");
    ponerCuentaActiva("c1", B);
    expect(enSuCuenta("c1", "/x?a=1")).toBe("/x?a=1&cuenta=act_222");
    expect(enSuCuenta("c2", "/x")).toBe("/x");
    expect(cuentaEnUso([{ clientId: "c1", externoId: A, clave: "" }, { clientId: "c1", externoId: B, clave: B }], "c1").externoId).toBe(B);
    ponerCuentaActiva("c1", "");
  });
});
