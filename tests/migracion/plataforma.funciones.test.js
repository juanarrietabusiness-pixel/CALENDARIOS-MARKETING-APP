import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { pedirMusica } from "../../worker/lib/estudio/musica.js";
import { puertaDeFuncion } from "../../worker/lib/configIA.js";
import {
  FUNCIONES_PLAN, HERRAMIENTAS_DE_FUNCION, funcionDeRuta, funcionDeHerramienta, limpiarApagadas, herramientaApagada,
  modeloApagado, textoApagada,
} from "../../src/lib/funcionesPlataforma.js";
import { modeloPorId, MODELOS } from "../../src/lib/estudioCatalogo.js";

// ============================================================
// Las FUNCIONES y los MOTORES de cada empresa (0092, docs/propuesta-calendario-para-empresas.md)
//
// Pedido de Juan: «me gustaría escoger qué podemos asignar y todo», porque una empresa puede gastar en motores caros.
//   · Quien lleva la plataforma apaga, empresa por empresa, video, voz, música, anuncios y modelos concretos del Estudio.
//   · Lo apagado no aparece (la sesión lo lleva; la lista de herramientas del MCP no lo trae) y el servidor se niega a
//     hacerlo, también por MCP.
//   · La agencia sigue con todo y su /api/yo no cambia ni una clave.
// ============================================================

const ORIGEN = "https://calendarios.test";
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
const JUAN = "u-juan";
const FLOR = "u-flor";
let db;
let env;

function r2() {
  const objetos = new Map();
  return {
    async head(clave) { return objetos.has(clave) ? { size: 1 } : null; },
    async get() { return null; },
    async put(clave, valor) { objetos.set(clave, valor); },
    async delete(clave) { for (const k of [].concat(clave)) objetos.delete(k); },
  };
}

beforeEach(async () => {
  db = d1EnMemoria();
  env = {
    DB: db, MEDIA: r2(), GOOGLE_AI_KEY: "llave-de-prueba", KIE_API_KEY: "k", ASSETS: { fetch: async () => new Response("") },
    HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) },
  };
  const s = db.sqlite;
  for (const [id, email, nombre, desde] of [[JUAN, "juan@agencia.com", "Juan", "2025-01-01T00:00:00.000Z"], [FLOR, "flor@flor.com", "Flor", "2026-12-01T00:00:00.000Z"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(id, id, "admin", nombre, "#1E90FF", desde);
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(`sesion-${id}`), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-juan", JUAN, "Baby Caleb");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-flor", FLOR, "Floristería");
});

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, {});
const con = (quien, ruta, { metodo = "GET", cuerpo } = {}) => pedir(ruta, {
  method: metodo,
  headers: { Cookie: `${COOKIE}=sesion-${quien}`, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});
const apagar = (cuerpo) => con(JUAN, `/api/plataforma/espacios/${FLOR}/funciones`, { metodo: "PUT", cuerpo });
const yo = async (quien) => (await (await con(quien, "/api/yo")).json()).usuario;

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Claude conectado al espacio de esa persona (el OAuth entero, como lo hace claude.ai). → el token. */
async function tokenMCP(quien) {
  const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  const { redirect } = await (await con(quien, "/api/mcp/autorizar", { metodo: "POST", cuerpo: { clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256" } })).json();
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code"), redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: verificador });
  return (await (await pedir("/oauth/token", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).json()).access_token;
}
let n = 0;
const mcp = async (token, method, params = {}) => (await (await pedir("/mcp", {
  method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
})).json()).result;

describe("las reglas (puras)", () => {
  it("cada herramienta de una función existe en el MCP, y las del método no se apagan nunca", () => {
    const nombres = new Set(HERRAMIENTAS_MCP.map((h) => h.name));
    for (const [f, lista] of Object.entries(HERRAMIENTAS_DE_FUNCION)) {
      expect(FUNCIONES_PLAN.some((x) => x.id === f)).toBe(true);
      for (const h of lista.filter((x) => !x.startsWith("vista_"))) expect(nombres.has(h), `${h} (${f}) ya no existe en el MCP`).toBe(true);
    }
    for (const metodo of ["manual_de_pieza", "ficha_de_textos", "estrategia_del_mes", "preparar_mes", "revisar_mes", "disenar_piezas",
      "guia_de_diseno", "buscar_cerebro", "guardar_en_cerebro", "ver_estudio_mercado", "numeros_del_negocio", "editar_publicacion", "crear_en_estudio"]) {
      expect(funcionDeHerramienta(metodo), metodo).toBeNull();
    }
  });

  it("qué rutas son de una función entera", () => {
    expect(funcionDeRuta(["anuncios", "clientes", "c1", "arbol"], "GET")).toBe("anuncios");
    expect(funcionDeRuta(["biblioteca"], "GET")).toBe("anuncios");
    expect(funcionDeRuta(["anuncios", "estado"], "GET")).toBeNull();
    expect(funcionDeRuta(["anuncios", "manual"], "PUT")).toBeNull();
    expect(funcionDeRuta(["anuncios", "clientes", "c1", "negocio"], "PUT")).toBeNull();
    expect(funcionDeRuta(["anuncios", "clientes", "c1", "en-pauta"], "GET")).toBeNull();
    expect(funcionDeRuta(["anuncios", "clientes", "c1", "para-pautar"], "POST")).toBe("anuncios");
    expect(funcionDeRuta(["videos", "c1"], "GET")).toBeNull();
    expect(funcionDeRuta(["videos", "c1"], "POST")).toBe("video");
    expect(funcionDeRuta(["estudio", "c1", "trabajos"], "POST")).toBeNull();
  });

  it("limpia lo guardado y decide modelo por modelo", () => {
    expect(limpiarApagadas('["video","inventada","video"]', '["veo-3-1-kie","<script>"]')).toEqual({ funciones: ["video"], modelos: ["veo-3-1-kie"] });
    expect(limpiarApagadas(null, "basura")).toEqual({ funciones: [], modelos: [] });
    const a = { funciones: ["video"], modelos: ["nano-banana-pro"] };
    expect(modeloApagado(a, modeloPorId("nano-banana-pro"))).toBe(true);
    expect(modeloApagado(a, modeloPorId("nano-banana"))).toBe(false);
    expect(modeloApagado(a, MODELOS.find((m) => m.tipo === "video"))).toBe(true);
    expect(modeloApagado(null, modeloPorId("nano-banana-pro"))).toBe(false);
    expect(herramientaApagada(a, "crear_video")).toBe(true);
    expect(herramientaApagada(a, "generar_musica")).toBe(false);
    expect(textoApagada("video")).toMatch(/«Video con IA» no está incluido en el plan/);
  });
});

describe("Juan escoge en /plataforma", () => {
  it("las tendencias apagadas no se guardan ni siguen gastando; encendidas, vuelven", async () => {
    const poner = () => con(FLOR, "/api/inspiracion/c-flor/tendencias", { metodo: "PUT", cuerpo: { palabras: ["ramos de flores"] } });
    expect((await poner()).status).toBe(200);
    await apagar({ funciones: ["tendencias"], modelos: [] });
    expect((await poner()).status).toBe(403);
    expect(db.sqlite.prepare("select tiktok_tendencias as t from lo_mejor_ajustes where id = ?").get(FLOR).t).toBe(0);
    // Leerlas sigue (la pantalla las enseña en pausa), y la agencia no cambia.
    expect((await con(FLOR, "/api/inspiracion/c-flor")).status).toBe(200);
    expect(db.sqlite.prepare("select count(*) as n from lo_mejor_ajustes where id = ?").get(JUAN).n).toBe(0);
    await apagar({ funciones: [], modelos: [] });
    expect(db.sqlite.prepare("select tiktok_tendencias as t from lo_mejor_ajustes where id = ?").get(FLOR).t).toBe(1);
    expect((await poner()).status).toBe(200);
  });

  it("apaga, queda en el registro y se lee igual; la empresa ni ve la ruta", async () => {
    const r = await apagar({ funciones: ["video", "anuncios"], modelos: ["nano-banana-pro"] });
    expect(r.status).toBe(200);
    expect((await r.json()).apagadas).toEqual({ funciones: ["video", "anuncios"], modelos: ["nano-banana-pro"] });
    expect((await (await con(JUAN, `/api/plataforma/espacios/${FLOR}/funciones`)).json()).apagadas.funciones).toEqual(["video", "anuncios"]);
    const reg = db.sqlite.prepare("select accion, espacio_id, detalle from plataforma_registro where accion = 'funciones'").all();
    expect(reg).toHaveLength(1);
    expect(reg[0].detalle).toMatch(/Video con IA, Anuncios de Meta, 1 modelo/);
    const lista = (await (await con(JUAN, "/api/plataforma/espacios")).json()).espacios;
    expect(lista.find((e) => e.id === FLOR).apagadas.funciones).toEqual(["video", "anuncios"]);
    expect(lista.find((e) => e.id === JUAN).apagadas).toEqual({ funciones: [], modelos: [] });
    // La empresa no lleva la plataforma: 404, ni se cuenta que existe.
    expect((await con(FLOR, `/api/plataforma/espacios/${FLOR}/funciones`, { metodo: "PUT", cuerpo: { funciones: [], modelos: [] } })).status).toBe(404);
  });

  it("a la agencia no se le apaga nada, y un modelo que no existe no se guarda", async () => {
    const r = await con(JUAN, `/api/plataforma/espacios/${JUAN}/funciones`, { metodo: "PUT", cuerpo: { funciones: ["video"], modelos: [] } });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/no se le apaga nada/);
    expect((await apagar({ funciones: [], modelos: ["no-existe"] })).status).toBe(400);
    expect(db.sqlite.prepare("select count(*) as n from plataforma_funciones").get().n).toBe(0);
  });

  it("encender todo borra la fila: vuelve a tenerlo todo", async () => {
    await apagar({ funciones: ["musica"], modelos: [] });
    expect((await yo(FLOR)).apagadas).toEqual({ funciones: ["musica"], modelos: [] });
    await apagar({ funciones: [], modelos: [] });
    expect(db.sqlite.prepare("select count(*) as n from plataforma_funciones").get().n).toBe(0);
    expect(await yo(FLOR)).not.toHaveProperty("apagadas");
  });
});

describe("lo apagado no se puede usar", () => {
  beforeEach(async () => { await apagar({ funciones: ["video", "musica", "anuncios"], modelos: ["nano-banana-pro"] }); });

  it("la sesión lo lleva para la pantalla; la de la agencia, igual que siempre", async () => {
    expect((await yo(FLOR)).apagadas).toEqual({ funciones: ["video", "musica", "anuncios"], modelos: ["nano-banana-pro"] });
    expect(await yo(JUAN)).not.toHaveProperty("apagadas");
  });

  it("anuncios: el área entera contesta 403, salvo lo que leen las pantallas de todos", async () => {
    const r = await con(FLOR, "/api/anuncios/planes");
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ codigo: "plan" });
    expect((await con(FLOR, "/api/biblioteca/filtros")).status).toBe(403);
    expect((await con(FLOR, "/api/anuncios/estado")).status).toBe(200);
    expect((await con(FLOR, "/api/anuncios/clientes/c-flor/negocio")).status).not.toBe(403);
    // La agencia, como siempre.
    expect((await con(JUAN, "/api/anuncios/planes")).status).toBe(200);
  });

  it("el Estudio: ni un clip de video ni el modelo apagado; los demás, sí", async () => {
    const video = MODELOS.find((m) => m.tipo === "video" && m.motor === "gemini");
    const rv = await con(FLOR, "/api/estudio/c-flor/trabajos", { metodo: "POST", cuerpo: { modelo: video.id, prompt: "el ramo gira", n: 1, confirmado: true } });
    expect(rv.status).toBe(403);
    expect((await rv.json()).error).toMatch(/Video con IA/);
    const rp = await con(FLOR, "/api/estudio/c-flor/trabajos", { metodo: "POST", cuerpo: { modelo: "nano-banana-pro", prompt: "un ramo", n: 1, confirmado: true } });
    expect(rp.status).toBe(403);
    expect((await rp.json()).error).toMatch(/Nano Banana Pro no está incluido/);
    expect((await con(FLOR, "/api/estudio/c-flor/trabajos", { metodo: "POST", cuerpo: { modelo: "nano-banana", prompt: "un ramo", n: 1 } })).status).toBe(201);
    // La agencia pide el mismo modelo caro sin que nada la frene.
    expect((await con(JUAN, "/api/estudio/c-juan/trabajos", { metodo: "POST", cuerpo: { modelo: "nano-banana-pro", prompt: "un body", n: 1, confirmado: true } })).status).toBe(201);
    expect(db.sqlite.prepare("select owner_id, modelo from estudio_trabajos order by owner_id").all()).toEqual([
      { owner_id: FLOR, modelo: "nano-banana" }, { owner_id: JUAN, modelo: "nano-banana-pro" },
    ]);
  });

  it("la música se niega antes de cotizar, y la puerta deja pasar a la agencia", async () => {
    const flor = crearAcceso(db, FLOR);
    const cliente = db.sqlite.prepare("select * from clients where id = 'c-flor'").get();
    await expect(pedirMusica(env, flor, cliente, { estilo: "bolero" })).rejects.toMatchObject({ estado: 403, message: expect.stringMatching(/Música con IA/) });
    expect(await puertaDeFuncion(crearAcceso(db, JUAN), { funcion: "musica" })).toBeNull();
    expect(await puertaDeFuncion(flor, { funcion: "voz" })).toBeNull();
  });

  it("su Claude: lo apagado no está en la lista y, si lo pide igual, se niega; el de la agencia lo ve todo", async () => {
    const tFlor = await tokenMCP(FLOR);
    const deFlor = (await mcp(tFlor, "tools/list")).tools.map((t) => t.name);
    for (const fuera of ["crear_video", "renderizar_video", "crear_reel", "generar_musica", "ver_anuncios", "crear_campana_anuncios", "plan_de_campanas"]) {
      expect(deFlor).not.toContain(fuera);
    }
    for (const dentro of ["manual_de_pieza", "ficha_de_textos", "estrategia_del_mes", "disenar_piezas", "buscar_cerebro", "generar_locucion", "crear_en_estudio"]) {
      expect(deFlor).toContain(dentro);
    }
    const r = await mcp(tFlor, "tools/call", { name: "ver_anuncios", arguments: { cliente: "Floristería" } });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/«Anuncios de Meta» no está incluido/);

    const deJuan = (await mcp(await tokenMCP(JUAN), "tools/list")).tools.map((t) => t.name);
    expect(deJuan).toContain("crear_video");
    expect(deJuan.length).toBeGreaterThan(deFlor.length);
  });
});
