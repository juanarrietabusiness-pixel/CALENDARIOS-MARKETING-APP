import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { HERRAMIENTAS_CON_VISTA } from "../../worker/rutas/mcp.js";
import { METODO_DE_HERRAMIENTA } from "../../worker/lib/marca/metodos.js";
import { pideCodigo, textoDePuerta } from "../../worker/lib/marca/manual.js";

// ============================================================
// Los cuatro cambios del 2026-12-30: el candado en la estrategia y las campañas, el estilo para la marca que no tiene, la
// auditoría de perfil por MCP y el léxico del manual (que salía «undefined»)
//
// Lo que importa: que sin leer el método no se guarde NADA (y que pausar siga libre), que lo propuesto quede propuesto y
// que pedir una auditoría no gaste sin un sí.
// ============================================================

const ORIGEN = "https://calendarios.test";
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
const CON_ESTILO = { plantillas: [], estilosMarca: [{ id: "em-azulamar", nombre: "Azul y amarillo", piezas: ["post"], metodo: "codigo" }] };
let db;
let env;
let tk;
let n = 0;

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, {});
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function conectar(quien) {
  const json = { "Content-Type": "application/json" };
  const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [VUELTA] }), headers: json })).json();
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  const { redirect } = await (await pedir("/api/mcp/autorizar", {
    method: "POST", body: JSON.stringify({ clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256", state: "x" }), headers: { ...json, Cookie: `${COOKIE}=sesion-${quien}` },
  })).json();
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code"), redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: verificador });
  return (await (await pedir("/oauth/token", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).json()).access_token;
}
const llamar = async (name, args = {}) => {
  const r = (await (await pedir("/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }),
  })).json()).result;
  return { mal: r.isError === true, texto: r.content?.[0]?.text ?? "" };
};
const codigo = async (cliente, pieza) => /CODIGO_MANUAL[^:]*: (\S+)/.exec((await llamar("manual_de_pieza", { cliente, pieza })).texto)?.[1];
const mes = () => JSON.stringify(db.sqlite.prepare("select * from calendars where id='cal1'").get());

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, MEDIA: { get: async () => null, put: async () => {}, delete: async () => {} }, ASSETS: { fetch: () => new Response("spa") } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run("u-juan", "juan@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run("u-juan", "u-juan", "admin", "Juan", "#1E90FF");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("sesion-u-juan"), "u-juan", "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name, kit_marca) values (?,?,?,?)").run("c1", "u-juan", "D'CASA", JSON.stringify(CON_ESTILO));
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", "u-juan", "Rofer");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)")
    .run("cal1", "c1", "u-juan", "Diciembre", 11, 2026, JSON.stringify([{ date: "2026-12-10", posts: [{ id: "p1", format: "post", title: "Sofá", status: "approved" }] }]));
  tk = await conectar("u-juan");
});

describe("el candado de la estrategia y las campañas", () => {
  it("cada una pide SU método; leer, pausar y borrar un borrador, libres", () => {
    const de = (x) => HERRAMIENTAS_CON_VISTA.find((h) => h.name === x);
    for (const x of Object.keys(METODO_DE_HERRAMIENTA)) expect(de(x), x).toBeTruthy();
    for (const x of ["ajustar_plan_campanas", "plan_a_borrador_anuncios", "crear_campana_anuncios", "agregar_anuncio", "piezas_a_borrador_anuncios"]) {
      expect(pideCodigo(de(x), {}), x).toBe(true);
    }
    expect(pideCodigo(de("estrategia_del_mes"), { mes: "2026-12" })).toBe(false);
    expect(pideCodigo(de("estrategia_del_mes"), { guardar: {} })).toBe(true);
    expect(pideCodigo(de("editar_borrador_anuncios"), { borrador: "b", borrar: true })).toBe(false);
    expect(pideCodigo(de("editar_borrador_anuncios"), { borrador: "b", nombre: "z" })).toBe(true);
    expect(pideCodigo(de("pausar_anuncios"), {})).toBe(false);
    expect(de("estrategia_del_mes").inputSchema.required).not.toContain("codigo_manual");
    expect(de("estrategia_del_mes").inputSchema.properties.codigo_manual).toBeTruthy();
    expect(textoDePuerta("crear_campana_anuncios", "otro-metodo")).toMatch(/manual de otra cosa[\s\S]*pieza: "campana"/);
  });

  it("la estrategia: sin su código, o con el de una pieza, no se guarda nada; con él, sí", async () => {
    const guardar = { cliente: "D'CASA", mes: "2026-12", guardar: { campana: "Navidad en casa", objetivo: "ventas" }, confirmado: true };
    const antes = mes();
    expect((await llamar("estrategia_del_mes", { cliente: "D'CASA", mes: "2026-12" })).mal).toBe(false);
    const sin = await llamar("estrategia_del_mes", guardar);
    expect(sin.mal).toBe(true);
    expect(sin.texto).toMatch(/NO SE GUARDÓ NADA[\s\S]*método y el manual de la marca[\s\S]*pieza: "estrategia"/);
    const dePost = await codigo("D'CASA", "post");
    expect((await llamar("estrategia_del_mes", { ...guardar, codigo_manual: dePost })).texto).toMatch(/manual de otra cosa/);
    expect(mes()).toBe(antes);

    const manual = (await llamar("manual_de_pieza", { cliente: "D'CASA", pieza: "estrategia" })).texto;
    expect(manual).toMatch(/Estrategia del mes[\s\S]*LAS PAUTAS[\s\S]*EL MÉTODO[\s\S]*ver_estudio_mercado/);
    const bueno = await codigo("D'CASA", "estrategia");
    const con = await llamar("estrategia_del_mes", { ...guardar, codigo_manual: bueno });
    expect(con.mal, con.texto).toBe(false);
    expect(mes()).toMatch(/Navidad en casa/);
    // Sirve también para sus piezas: ese manual ya trae la marca.
    expect((await llamar("editar_publicacion", { publicacion_id: "p1", titulo: "Otro", codigo_manual: bueno })).mal).toBe(false);
  });

  it("las campañas: el código de la estrategia no vale, el de campana sí, y pausar no pide nada", async () => {
    const borrador = { cliente: "D'CASA", nombre: "X" };
    expect((await llamar("editar_borrador_anuncios", borrador)).texto).toMatch(/pieza: "campana"/);
    expect((await llamar("editar_borrador_anuncios", { ...borrador, codigo_manual: await codigo("D'CASA", "estrategia") })).texto).toMatch(/manual de otra cosa/);
    expect((await llamar("editar_borrador_anuncios", { ...borrador, codigo_manual: await codigo("D'CASA", "campana") })).texto).toMatch(/\[borrador /);
    expect((await llamar("pausar_anuncios", { cliente: "D'CASA", id: "1" })).texto).not.toMatch(/manual_de_pieza/);
  });
});

it("las palabras prohibidas salen en el manual con su texto, nunca «undefined»", async () => {
  db.sqlite.prepare("update clients set kit_marca = ? where id = 'c2'")
    .run(JSON.stringify({ lexico: [{ di: "fibras de bambú", nunca: ["bambú", "100% bambú"] }, { nunca: ["barato"] }] }));
  for (const pieza of ["post", "estrategia", "campana"]) {
    const { texto } = await llamar("manual_de_pieza", { cliente: "Rofer", pieza });
    expect(texto, pieza).toMatch(/«fibras de bambú», nunca «bambú» ni «100% bambú»[\s\S]*«barato»/);
    expect(texto, pieza).not.toMatch(/undefined/);
  }
});

it("un estilo visual se propone sólo a la marca que no tiene, con sus datos, y queda pendiente de aprobar", async () => {
  expect((await llamar("proponer_estilo_visual", { cliente: "D'CASA" })).texto).toMatch(/YA tiene estilo[\s\S]*Azul y amarillo/);
  expect((await llamar("proponer_estilo_visual", { cliente: "Rofer" })).texto).toMatch(/NO inventes un estilo/);
  db.sqlite.prepare("insert into mercado_clientes (id, client_id, owner_id, catalogo, referencias) values (?,?,?,?,?)")
    .run("m1", "c2", "u-juan", JSON.stringify([{ id: "flete", nombre: "Flete a Colón", precio: 80, beneficios: "Llega el mismo día" }]), "[]");
  expect((await llamar("proponer_estilo_visual", { cliente: "Rofer" })).texto).toMatch(/Flete a Colón: Llega el mismo día[\s\S]*CÓMO SE HACE[\s\S]*guardar_estilo[\s\S]*PROPUESTO/);
  const estilo = { nombre: "Ruta clara", piezas: ["post"], reglas: "Fondo claro", paleta: "#0A2540", tipografia: "Anton", porDefecto: true };
  expect((await llamar("guardar_estilo", { cliente: "Rofer", estilo })).mal).toBe(false);
  expect(db.sqlite.prepare("select estado from marca_propuestas where client_id='c2'").all().map((f) => f.estado)).toEqual(["pendiente"]);
  expect(String(db.sqlite.prepare("select kit_marca from clients where id='c2'").get().kit_marca)).not.toMatch(/Ruta clara/);
});

describe("la auditoría de perfil por MCP", () => {
  it("se lee entera, y pedir una nueva no hace ni gasta nada sin el sí", async () => {
    expect((await llamar("ver_auditorias")).texto).toMatch(/Todavía no hay/);
    db.sqlite.prepare("insert into auditorias (id, owner_id, client_id, usuario, estado, datos, analisis, compartido, created_at, updated_at) values (?,?,?,?,?,?,?,?,?,?)")
      .run("a1", "u-juan", "c2", "rofer", "listo", "{}", JSON.stringify({ puntuacion: 62, resumen: "A medias.", bio: { estado: "mal", comentario: "No dice qué hace.", opciones: ["Fletes en Panamá"] }, prioridades: ["Cambiar la bio"] }), 0, "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z");
    expect((await llamar("ver_auditorias")).texto).toMatch(/@rofer[\s\S]*62 de 100[\s\S]*id a1/);
    const una = (await llamar("ver_auditorias", { cliente: "Rofer" })).texto;
    expect(una).toMatch(/62 de 100[\s\S]*1\. Cambiar la bio[\s\S]*BIOGRAFÍA \(mal\)[\s\S]*Opción 1: Fletes en Panamá/);
    expect((await llamar("ver_auditorias", { usuario: "@rofer" })).texto).toBe(una);
    const pide = await llamar("auditar_perfil", { cliente: "Rofer" });
    expect(pide.texto).toMatch(/NO SE HIZO NADA[\s\S]*gasta créditos[\s\S]*confirmado: true/);
    expect(db.sqlite.prepare("select count(*) as n from auditorias").get().n).toBe(1);
  });
});

describe("corregir los datos de un cliente por el conector", () => {
  const propuestas = () => db.sqlite.prepare("select id, resumen, estado from marca_propuestas where client_id='c2'").all();
  it("queda propuesto con su antes → después, y se aplica (y se guarda lo de antes) al aprobarlo", async () => {
    const r = await llamar("ficha_del_cliente", { cliente: "c2", ficha: { rubro: "Ferretería" }, confirmado: true });
    expect(r.texto).toContain("PROPUESTO, NO APLICADO");
    expect(propuestas()).toMatchObject([{ estado: "pendiente", resumen: "corregir los datos del cliente: rubro: (vacío) → Ferretería" }]);
    expect(db.sqlite.prepare("select industry from clients where id='c2'").get().industry).toBe("");
    const ok = await (await pedir(`/api/marca/propuestas/${propuestas()[0].id}`, { method: "POST", body: JSON.stringify({ accion: "aprobar" }), headers: { "Content-Type": "application/json", Cookie: `${COOKIE}=sesion-u-juan` } })).json();
    expect(ok.estado).toBe("aprobada");
    expect(db.sqlite.prepare("select industry from clients where id='c2'").get().industry).toBe("Ferretería");
    expect(db.sqlite.prepare("select herramienta, antes from versiones_marca where client_id='c2'").all()).toEqual([{ herramienta: "ficha_del_cliente", antes: JSON.stringify({ ficha: { industry: "" } }) }]);
  });
  it("un dato que no vale no llega a proponerse", async () => {
    expect((await llamar("kit_de_marca", { cliente: "c2", colores: ["azul"], confirmado: "true" })).mal).toBe(true);
    expect(propuestas()).toEqual([]);
  });
});
