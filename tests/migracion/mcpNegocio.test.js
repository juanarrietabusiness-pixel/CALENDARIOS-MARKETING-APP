import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { SOLO_DE_LA_VISTA } from "../../worker/lib/mcpVista/modelo.js";
import { USA, NOMBRES_CORTOS, enCorto, sinMotores } from "../../worker/lib/mcpNegocio.js";
import { recetasDeNegocio } from "../../worker/lib/recetasNegocio.js";
import { recetasDisponibles, textoDeReceta } from "../../src/lib/recetas.js";
import { RECETAS_AVANZADAS } from "../../src/lib/accionesClaude.js";
import { RECETAS_NEGOCIO } from "../../worker/lib/recetasNegocio.js";

// ============================================================
// El conector CORTO de una empresa en modo negocio (entrega 5 de docs/auditoria-plataforma-2026-12.md), por la puerta de
// verdad (POST /mcp con su token): lo que ve, el camino entero de una semana, y los permisos, que son los de siempre.
// ============================================================

const JUAN = "u-juan";
const T = "2026-12-01T00:00:00.000Z";
let db;
let env;
let media;

function r2() {
  const objetos = new Map();
  const bytesDe = async (v) => (v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer()));
  return {
    objetos,
    async head(clave) { return objetos.has(clave) ? { size: objetos.get(clave).bytes.length, httpMetadata: { contentType: objetos.get(clave).tipo } } : null; },
    async get(clave) {
      const o = objetos.get(clave);
      return o ? { body: o.bytes, size: o.bytes.length, httpEtag: '"x"', httpMetadata: { contentType: o.tipo }, writeHttpMetadata: (h) => h.set("content-type", o.tipo) } : null;
    },
    async put(clave, valor, opciones) { objetos.set(clave, { bytes: await bytesDe(valor), tipo: opciones?.httpMetadata?.contentType }); },
    async delete(clave) { for (const k of [].concat(clave)) objetos.delete(k); },
  };
}

beforeEach(async () => {
  db = d1EnMemoria();
  media = r2();
  env = { DB: db, MEDIA: media, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JUAN, "juan@agencia.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-juan"), JUAN, T, "2099-01-01T00:00:00.000Z");
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
});

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo, form } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: form ?? (cuerpo ? JSON.stringify(cuerpo) : undefined),
  }), env, {});

async function empresaNueva(empresa, email) {
  const alta = await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, credito: 10 } });
  expect(alta.status).toBe(201);
  const { testigo } = await alta.json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: "una-clave-larga-1", nombre: empresa } });
  expect(r.status).toBe(201);
  const { usuario } = await r.json();
  return { id: usuario.ownerId, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}



const CLIENTE = "c0ffee00-0000-4000-8000-0000000000c5";
const DESDE = "2031-03-03";
const HASTA = "2031-03-09";

/** Un token del conector para esa persona. */
async function conectar(userId, ownerId = userId) {
  const token = `mcp-${userId}`;
  db.sqlite.prepare("insert into mcp_clientes (id, nombre, redirect_uris, created_at) values ('c1','Claude','[]',?) on conflict do nothing").run(T);
  db.sqlite.prepare("insert into mcp_tokens (id, cliente_id, user_id, owner_id, acceso_hash, renovacion_hash, expira, created_at) values (?,?,?,?,?,?,?,?)")
    .run(`tk-${userId}`, "c1", userId, ownerId, await sha256(token), `r-${userId}`, "2099-01-01T00:00:00.000Z", T);
  return token;
}
async function rpc(token, method, params = {}) {
  const r = await worker.fetch(new Request("https://calendarios.test/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }), env, {});
  expect(r.status).toBe(200);
  return (await r.json()).result;
}
const usar = (token, name, args = {}) => rpc(token, "tools/call", { name, arguments: args });
const dicho = (r) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

const VIEJOS = HERRAMIENTAS_MCP.map((h) => h.name).filter((n) => !NOMBRES_CORTOS.includes(n) && !SOLO_DE_LA_VISTA.includes(n) && !["temporada", "recrear"].includes(n)); // dos palabras del español
const viejosEn = (t) => VIEJOS.filter((n) => new RegExp(`(?<![\\w-])${n}(?![\\w-])`).test(t));

describe("los nombres", () => {
  it("cada corta llama a herramientas que existen, y nada útil se queda sin puerta", () => {
    const todas = new Set(HERRAMIENTAS_MCP.map((h) => h.name));
    for (const [n, usa] of Object.entries(USA)) for (const u of usa) expect(todas.has(u), `${n} → ${u}`).toBe(true);
  });
  it("ninguna guía visible nombra una herramienta que su Claude no ve (M1)", () => {
    const guias = recetasDeNegocio(recetasDisponibles([])).filter((r) => !RECETAS_AVANZADAS.includes(r.id));
    expect(guias.map((r) => r.id)).toEqual(expect.arrayContaining(RECETAS_NEGOCIO.map((r) => r.id)));
    for (const r of guias) expect(viejosEn(enCorto(textoDeReceta(r))), r.id).toEqual([]);
    // Las de este modo ya están escritas con los nombres cortos: no dependen de la traducción.
    for (const r of guias.filter((x) => RECETAS_NEGOCIO.some((n) => n.id === x.id))) expect(viejosEn(r.instrucciones), r.id).toEqual([]);
  });
  it("traduce sin comerse palabras de la persona", () => {
    expect(enCorto("Llama a ver_estudio y luego poner_en_publicacion con codigo_manual")).toBe("Llama a fotos y luego subir_pieza (con archivo_ids) con codigo");
    expect(enCorto("La temporada alta y las musicas-del-mundo; guardar_textos")).toBe("La temporada alta y las musicas-del-mundo; guardar_textos");
    expect(sinMotores("A\n\nIMÁGENES:\n· x\n\nGALERÍA:\n· y")).toBe("A\n\nGALERÍA:\n· y");
  });
});

describe("una empresa en modo negocio", () => {
  let empresa;
  let token;
  beforeEach(async () => {
    empresa = await empresaNueva("Dulces Marta", "marta@dulces.com");
    // La marca nace con el alta: aquí, con un id conocido.
    db.sqlite.prepare("delete from clients where owner_id = ?").run(empresa.id);
    db.sqlite.prepare("insert into clients (id, owner_id, name, industry, created_at) values (?,?,?,?,?)").run(CLIENTE, empresa.id, "Dulces Marta", "Repostería", T);
    token = await conectar(empresa.id);
  });

  it("corrige sus datos y los recupera, sin pedir otra aprobación", async () => {
    expect(dicho(await usar(token, "corregir_datos", { que: "ficha", datos: { ficha: { rubro: "Pastelería" } } }))).toContain("Repostería → Pastelería");
    await usar(token, "corregir_datos", { que: "ficha", datos: { ficha: { rubro: "Pastelería" } }, confirmado: true });
    const rubro = () => db.sqlite.prepare("select industry from clients where id = ?").get(CLIENTE).industry;
    expect(rubro()).toBe("Pastelería");
    const version = /version ([\w-]+)/.exec(dicho(await usar(token, "corregir_datos", { que: "recuperar" })))[1];
    await usar(token, "corregir_datos", { que: "recuperar", datos: { version }, confirmado: true });
    expect(rubro()).toBe("Repostería");
  });
  it("ve unas treinta, en menos de 9.000 tokens, y su manual sólo nombra las que ve", async () => {
    const { tools } = await rpc(token, "tools/list");
    const suyas = tools.filter((h) => !SOLO_DE_LA_VISTA.includes(h.name));
    expect(suyas.length).toBeLessThanOrEqual(31);
    const { instructions } = await rpc(token, "initialize");
    expect((JSON.stringify(suyas).length + instructions.length) / 3.6).toBeLessThan(9_000);
    expect(viejosEn(instructions)).toEqual([]);
    for (const h of suyas) expect(viejosEn(h.description), h.name).toEqual([]);
    expect(`${instructions}${JSON.stringify(suyas)}`).not.toMatch(/la agencia/);
    expect(instructions).toContain("permitir la dirección calendarios.test");
  });

  it("el camino de una semana: empezar → plan → textos → pieza → lo que falta", async () => {
    const inicio = dicho(await usar(token, "empezar"));
    expect(inicio).toMatch(/DULCES MARTA/);
    expect(inicio).toMatch(/Le falta: .*logo/);
    expect(inicio).toMatch(/SIGUIENTE/);
    expect(inicio).toMatch(/CRÉDITOS DE IA/);

    // Sin decir de qué marca: sólo tiene una.
    expect((await usar(token, "plan")).isError).toBeUndefined();
    const puesto = await usar(token, "plan", { semana: { por_semana: 3 }, poner: true, desde: DESDE, hasta: HASTA });
    expect(puesto.isError, dicho(puesto)).toBeUndefined();
    const semana = dicho(await usar(token, "ver_calendario", { desde: DESDE, hasta: HASTA }));
    expect(semana).toMatch(/LE FALTA: el texto/);
    const ids = db.sqlite.prepare("select days from calendars where client_id = ?").all(CLIENTE).flatMap((c) => JSON.parse(c.days)).flatMap((d) => d.posts).map((p) => p.id);
    expect(ids.length).toBe(3);

    // Los textos, sin el código del manual y todos en una llamada.
    const guardado = await usar(token, "guardar_textos", { textos: ids.map((id, i) => ({ publicacion_id: id, titulo: `Dulce ${i}`, descripcion: `Hoy horneamos el número ${i}. Escríbenos y te lo guardamos.` })) });
    expect(guardado.isError, dicho(guardado)).toBeUndefined();
    expect(dicho(guardado)).toMatch(/Guardadas 3/);
    expect(dicho(await usar(token, "ver_calendario", { desde: DESDE, hasta: HASTA }))).not.toMatch(/LE FALTA: el texto/);

    // Una pieza sí pide el código, y lo dice con los nombres cortos.
    const sinCodigo = await usar(token, "subir_pieza", { publicacion_id: ids[0] });
    expect(sinCodigo.isError).toBe(true);
    expect(dicho(sinCodigo)).toMatch(/guia_de_pieza/);
    expect(viejosEn(dicho(sinCodigo))).toEqual([]);
    const codigo = dicho(await usar(token, "guia_de_pieza", { pieza: "post" })).match(/[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/)?.[0];
    expect(codigo).toBeTruthy();
    // Un retoque de su marca a mitad del trabajo no se lo tumba (M9).
    db.sqlite.prepare("update clients set kit_marca = ? where id = ?").run(JSON.stringify({ colores: ["#112233"] }), CLIENTE);
    const enlace = await usar(token, "subir_pieza", { codigo, publicacion_id: ids[0] });
    expect(enlace.isError, dicho(enlace)).toBeUndefined();
    expect(dicho(enlace)).toMatch(/https:\/\/calendarios\.test\/api\/subir\//);
    expect(dicho(enlace)).toContain(`?publicacion=${ids[0]}`);
  });

  it("publicar ya: primero dice qué saldría y no publica nada", async () => {
    await usar(token, "publicacion", { hacer: "crear", fecha: DESDE, formato: "post", titulo: "Uno" });
    const id = JSON.parse(db.sqlite.prepare("select days from calendars where client_id = ?").get(CLIENTE).days).flatMap((d) => d.posts)[0].id;
    const r = await usar(token, "programar", { hacer: "ya", publicacion_id: id });
    expect(dicho(r)).toMatch(/NO SE PUBLICÓ/);
    expect(db.sqlite.prepare("select count(*) n from publicaciones_programadas").get().n).toBe(0);
  });

  it("los permisos son los de siempre: apagado, sólo lectura y lo de otra empresa", async () => {
    db.sqlite.prepare("insert into plataforma_funciones (id, owner_id, apagadas, modelos) values (?,?,?,'[]') on conflict(id) do update set apagadas = excluded.apagadas").run(empresa.id, empresa.id, JSON.stringify(["anuncios"]));
    const nombres = (await rpc(token, "tools/list")).tools.map((h) => h.name);
    expect(nombres).not.toContain("ver_anuncios");
    expect(nombres).not.toContain("cambiar_anuncios");
    expect(nombres).toContain("voz");
    expect((await usar(token, "cambiar_anuncios", { hacer: "pausar", id: "1", nivel: "campana" })).isError).toBe(true);
    const ajena = await usar(token, "ver_calendario", { marca: "D'CASA" });
    expect(ajena.isError).toBe(true);
    db.sqlite.prepare("update memberships set rol = 'editor', solo_lectura = 1 where user_id = ?").run(empresa.id);
    expect(dicho(await usar(token, "guardar_textos", { textos: [{ publicacion_id: "x" }] }))).toMatch(/sólo lectura/);
  });

  it("prepara una campaña de principio a fin con las cortas: borrador, completarlo y leerlo", async () => {
    const datos = { nombre: "Tortas", destino: "whatsapp", objetivo: "OUTCOME_ENGAGEMENT", conjuntos: [{ n: 1, presupuesto: 5 }] };
    // Sin haber leído el método de las campañas no se guarda nada, y se lo dice con los nombres que ve.
    expect(dicho(await usar(token, "cambiar_anuncios", { hacer: "editar_borrador", datos }))).toMatch(/guia_de_pieza[^.]*pieza: "campana"/);
    const guia = dicho(await usar(token, "guia_de_pieza", { pieza: "campana" }));
    expect(viejosEn(guia)).toEqual([]);
    const codigo = /CODIGO_MANUAL[^:]*: (\S+)/.exec(guia)?.[1];
    const r = dicho(await usar(token, "cambiar_anuncios", { hacer: "editar_borrador", codigo, datos }));
    const id = /\[borrador ([^\]]+)\]/.exec(r)?.[1];
    expect(id, r).toBeTruthy();
    expect(viejosEn(r)).toEqual([]);
    const v = dicho(await usar(token, "ver_anuncios", { que: "borradores", borrador: id }));
    expect(v).toMatch(/«Tortas»[\s\S]*Le falta/);
    expect(viejosEn(v)).toEqual([]);
    expect(dicho(await usar(token, "ver_anuncios", { que: "piezas" }))).toMatch(/no tiene piezas/);
    expect(dicho(await usar(token, "cambiar_anuncios", { hacer: "agregar", codigo, id: "1", datos: { anuncio: { texto: "Hola" } } }))).toMatch(/cuenta publicitaria/);
  });

  it("un chat de antes que llame a los nombres de siempre sigue funcionando", async () => {
    expect((await usar(token, "listar_clientes")).isError).toBeUndefined();
    expect((await usar(token, "preparar_mes", { cliente: "Dulces Marta", desde: DESDE, hasta: HASTA })).isError).toBe(true); // pide su código, como siempre
  });
});

it("la agencia y la vista completa: las de siempre, sin las cortas", async () => {
  const juan = await conectar(JUAN);
  const { tools } = await rpc(juan, "tools/list");
  expect(tools).toHaveLength(HERRAMIENTAS_MCP.length);
  const r = await worker.fetch(new Request("https://calendarios.test/mcp", { method: "POST", headers: { Authorization: `Bearer ${juan}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "empezar", arguments: {} } }) }), env, {});
  expect((await r.json()).error.message).toMatch(/desconocida/);
});

it("dos marcas parecidas: pregunta cuál, no adivina (M10)", async () => {
  const juan = await conectar(JUAN);
  for (const [id, n] of [["11111111-1111-4111-8111-111111111111", "Café Sol"], ["22222222-2222-4222-8222-222222222222", "Café Luna"]]) {
    db.sqlite.prepare("insert into clients (id, owner_id, name, created_at) values (?,?,?,?)").run(id, JUAN, n, T);
  }
  expect(dicho(await usar(juan, "ver_estudio", { cliente: "café" }))).toMatch(/«Café Sol» o «Café Luna»/);
  expect((await usar(juan, "ver_estudio", { cliente: "café luna" })).isError).toBeUndefined();
});
