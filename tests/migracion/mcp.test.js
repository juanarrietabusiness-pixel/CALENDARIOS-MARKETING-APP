import { describe, it, expect, beforeEach, vi } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";

// ============================================================
// Conectar Claude (MCP), por la puerta del Worker y contra una D1 de verdad
//
// Lo que importa: que Claude se pueda conectar SOLO siguiendo el estándar
// (descubrimiento, registro, permiso con PKCE, canje, renovación), que el
// token quede atado a la persona y a SU espacio, que un código sirva una
// vez, que desconectar corte, y que lo que escribe llegue a la base.
// ============================================================

const ORIGEN = "https://calendarios.test";
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
let db;
let env;

async function sembrar() {
  const s = db.sqlite;
  for (const [id, email, nombre] of [["u-ana", "ana@a.com", "Ana"], ["u-otro", "otro@b.com", "Otro"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(id, id, "admin", nombre, "#1E90FF");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(`sesion-${id}`), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into clients (id, owner_id, name, industry) values (?,?,?,?)").run("c1", "u-ana", "Café Luna", "Cafetería");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c9", "u-otro", "Cliente Ajeno");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)")
    .run("cal1", "c1", "u-ana", "Octubre", 9, 2026, JSON.stringify([{ date: "2026-10-05", dayName: "Lunes", posts: [{ id: "p1", format: "post", title: "Latte", status: "approved", publishTime: "10:00" }] }]));
}

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, {});
const conSesion = (ruta, quien, opciones = {}) => pedir(ruta, {
  ...opciones, headers: { Cookie: `${COOKIE}=sesion-${quien}`, "Content-Type": "application/json", ...(opciones.headers ?? {}) },
});

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function pkce() {
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  return { verificador, reto };
}

/** El baile entero, como lo hace claude.ai. Devuelve los tokens. */
async function conectar(quien = "u-ana") {
  const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
  const { verificador, reto } = await pkce();
  const { redirect } = await (await conSesion("/api/mcp/autorizar", quien, {
    method: "POST", body: JSON.stringify({ clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256", state: "xyz" }),
  })).json();
  const code = new URL(redirect).searchParams.get("code");
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: verificador });
  const tokens = await (await pedir("/oauth/token", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).json();
  return { ...tokens, clientId: reg.client_id, redirect, code, verificador };
}

let n = 0;
const mcp = (token, method, params = {}) => pedir("/mcp", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
});
const llamarCrudo = async (token, name, args = {}) => (await (await mcp(token, "tools/call", { name, arguments: args })).json()).result;

// La PUERTA del manual (worker/lib/marca/manual.js): las herramientas que escriben contenido piden el código de
// manual_de_pieza. Estas pruebas miran otra cosa, así que `llamar` lo pide primero (como haría Claude) cuando hace falta.
const { HERRAMIENTAS_CON_VISTA } = await import("../../worker/rutas/mcp.js");
const CON_PUERTA = new Set(HERRAMIENTAS_CON_VISTA.filter((h) => h.inputSchema?.required?.includes("codigo_manual")).map((h) => h.name));
function r2EnMemoria() {
  const objetos = new Map();
  return {
    async get(k) { const v = objetos.get(k); return v === undefined ? null : { text: async () => String(v), arrayBuffer: async () => new TextEncoder().encode(String(v)).buffer }; },
    async put(k, v) { objetos.set(k, typeof v === "string" ? v : new TextDecoder().decode(v)); },
    async delete(k) { for (const x of [].concat(k)) objetos.delete(x); },
  };
}
const llamar = async (token, name, args = {}) => {
  if (!CON_PUERTA.has(name) || "codigo_manual" in args) return llamarCrudo(token, name, args);
  env.MEDIA ??= r2EnMemoria();
  const manual = await llamarCrudo(token, "manual_de_pieza", { cliente: "Café Luna", pieza: "post" });
  const codigo = /CODIGO_MANUAL[^:]*: (\S+)/.exec(manual?.content?.[0]?.text ?? "")?.[1];
  return llamarCrudo(token, name, { ...args, codigo_manual: codigo });
};

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: () => new Response("spa") } };
  await sembrar();
});

describe("descubrir y conectar", () => {
  it("sin token, 401 con dónde leer cómo conectarse; los metadatos dicen el resto", async () => {
    const r = await pedir("/mcp", { method: "POST", body: "{}" });
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${ORIGEN}/.well-known/oauth-protected-resource"`);
    const recurso = await (await pedir("/.well-known/oauth-protected-resource")).json();
    expect(recurso).toMatchObject({ resource: `${ORIGEN}/mcp`, authorization_servers: [ORIGEN] });
    const servidor = await (await pedir("/.well-known/oauth-authorization-server")).json();
    expect(servidor).toMatchObject({
      authorization_endpoint: `${ORIGEN}/conectar-claude`, token_endpoint: `${ORIGEN}/oauth/token`,
      registration_endpoint: `${ORIGEN}/oauth/register`, code_challenge_methods_supported: ["S256"],
    });
  });

  it("el registro sólo acepta vueltas https (o locales)", async () => {
    const mal = await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: ["http://malo.com/cb"] }), headers: { "Content-Type": "application/json" } });
    expect(mal.status).toBe(400);
    const bien = await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: ["http://localhost:3000/cb"] }), headers: { "Content-Type": "application/json" } });
    expect(bien.status).toBe(201);
  });

  it("permiso con PKCE → código → token; el state vuelve; el código no sirve dos veces", async () => {
    const t = await conectar();
    expect(new URL(t.redirect).searchParams.get("state")).toBe("xyz");
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(t.access_token).toMatch(/^[0-9a-f]{64}$/);
    const otra = new URLSearchParams({ grant_type: "authorization_code", code: t.code, redirect_uri: VUELTA, client_id: t.clientId, code_verifier: t.verificador });
    expect((await pedir("/oauth/token", { method: "POST", body: otra })).status).toBe(400);
    // Sólo se guardan huellas.
    expect(JSON.stringify(db.sqlite.prepare("select * from mcp_tokens").all())).not.toContain(t.access_token);
  });

  it("un verificador que no casa con el reto no da token", async () => {
    const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
    const { reto } = await pkce();
    const { redirect } = await (await conSesion("/api/mcp/autorizar", "u-ana", { method: "POST", body: JSON.stringify({ clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256" }) })).json();
    const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code"), redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: "otro-verificador-que-no-es-el-bueno-0000000000" });
    expect((await pedir("/oauth/token", { method: "POST", body: form })).status).toBe(400);
  });

  it("una vuelta distinta de la registrada no recibe código", async () => {
    const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
    const { reto } = await pkce();
    const r = await conSesion("/api/mcp/autorizar", "u-ana", { method: "POST", body: JSON.stringify({ clientId: reg.client_id, redirectUri: "https://malo.com/cb", reto, metodo: "S256" }) });
    expect(r.status).toBe(400);
  });

  it("renovar rota el token; el de renovación viejo ya no sirve", async () => {
    const t = await conectar();
    const renovar = (rt) => pedir("/oauth/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id: t.clientId }) });
    const nuevo = await (await renovar(t.refresh_token)).json();
    expect(nuevo.access_token).not.toBe(t.access_token);
    expect((await renovar(t.refresh_token)).status).toBe(400);
    expect((await mcp(t.access_token, "ping")).status).toBe(401);
    expect((await mcp(nuevo.access_token, "ping")).status).toBe(200);
  });

  it("desconectar desde Ajustes corta el acceso", async () => {
    const t = await conectar();
    const [conexion] = await (await conSesion("/api/mcp/conexiones", "u-ana")).json();
    expect(conexion).toMatchObject({ nombre: "Claude", persona: "tú" });
    await conSesion(`/api/mcp/conexiones/${conexion.id}`, "u-ana", { method: "DELETE" });
    expect((await mcp(t.access_token, "ping")).status).toBe(401);
  });
});

describe("el protocolo y las herramientas", () => {
  it("initialize, tools/list y una notificación sin respuesta", async () => {
    const { access_token: tk } = await conectar();
    const ini = await (await mcp(tk, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude" } })).json();
    expect(ini.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "juancito-ads" } });
    // El método de la agencia (el curso) vive en el calendario: las instrucciones mandan los textos por su motor o su ficha.
    expect(ini.result.instructions).toMatch(/escribir_textos/);
    expect(ini.result.instructions).toMatch(/ficha_de_textos/);
    expect(ini.result.instructions).toMatch(/numeros_del_negocio/);
    expect(ini.result.instructions).toMatch(/guia_de_diseno/);
    expect(ini.result.instructions).toMatch(/escuchar_video/);
    const notif = await pedir("/mcp", { method: "POST", headers: { Authorization: `Bearer ${tk}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    expect(notif.status).toBe(202);
    const { result } = await (await mcp(tk, "tools/list")).json();
    const nombres = result.tools.map((x) => x.name);
    expect(nombres).toEqual(expect.arrayContaining(["listar_clientes", "ver_calendario", "crear_publicacion", "programar_lo_aprobado", "eliminar_publicacion"]));
    expect(result.tools.find((x) => x.name === "eliminar_publicacion").annotations.destructiveHint).toBe(true);
    expect(result.tools.every((x) => x.inputSchema?.type === "object")).toBe(true);
  });

  it("buscar_cerebro: Claude encuentra lo que el cliente tiene en su cerebro, sólo el de su espacio", async () => {
    const { access_token: tk } = await conectar("u-ana");
    // El índice del cerebro vive en R2.
    const objetos = new Map();
    env.MEDIA = {
      async get(k) { return objetos.has(k) ? { text: async () => objetos.get(k) } : null; },
      async put(k, v) { objetos.set(k, String(v)); },
      async delete(k) { for (const x of [].concat(k)) objetos.delete(x); },
    };
    const nota = (id, cliente, dueno, ruta, titulo, texto, interna = 0) => db.sqlite.prepare(
      "insert into cerebro_notas (id, owner_id, client_id, ruta, titulo, texto, tipo, interna) values (?,?,?,?,?,?, 'marca', ?)",
    ).run(id, dueno, cliente, ruta, titulo, texto, interna);
    nota("n1", "c1", "u-ana", "horario", "Horario", "El café abre de lunes a sábado de siete a cinco.");
    nota("n2", "c1", "u-ana", "costos", "Costos", "El costo del kilo de café es de cinco dólares.", 1);
    nota("n9", "c9", "u-otro", "secreto", "Secreto", "El café del cliente ajeno se vende a domicilio.");
    const { result } = await (await mcp(tk, "tools/list")).json();
    expect(result.tools.find((x) => x.name === "buscar_cerebro").annotations.readOnlyHint).toBe(true);

    const r = await llamar(tk, "buscar_cerebro", { cliente: "Café Luna", consulta: "horario del café" });
    expect(r.isError).toBeUndefined();
    expect(r.content[0].text).toContain("de lunes a sábado");
    const costos = await llamar(tk, "buscar_cerebro", { cliente: "Café Luna", consulta: "costo del kilo de café" });
    expect(costos.content[0].text, "las internas salen —es para el equipo— pero avisan de que no van en textos").toMatch(/INTERNA/);

    const ajeno = await llamar(tk, "buscar_cerebro", { cliente: "Cliente Ajeno", consulta: "café" });
    expect(ajeno.isError).toBe(true);
    expect(ajeno.content[0].text).not.toContain("a domicilio");
    expect((await llamar(tk, "buscar_cerebro", { cliente: "Café Luna", consulta: "  " })).isError).toBe(true);
  });

  it("cada token ve SÓLO su espacio", async () => {
    const { access_token: tk } = await conectar("u-ana");
    const r = await llamar(tk, "listar_clientes");
    expect(r.content[0].text).toContain("Café Luna");
    expect(r.content[0].text, "sin días fijos, no hay línea de días").not.toContain("Días fijos");
    db.sqlite.prepare("update clients set dias_trabajo = ? where name = 'Café Luna'").run("[3,1]");
    expect((await llamar(tk, "listar_clientes")).content[0].text).toContain("Días fijos: lunes, miércoles");
    expect(r.content[0].text).not.toContain("Cliente Ajeno");
    const ajeno = await llamar(tk, "ver_calendario", { cliente: "Cliente Ajeno" });
    expect(ajeno.isError).toBe(true);
  });

  it("crear, editar, mover y borrar llegan a la base", async () => {
    const { access_token: tk } = await conectar();
    const dias = () => JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days);

    const creada = await llamar(tk, "crear_publicacion", { cliente: "café luna", fecha: "2026-10-08", formato: "reel", titulo: "Receta", hora: "6:30 pm" });
    expect(creada.isError).toBeUndefined();
    const nueva = dias().find((d) => d.date === "2026-10-08").posts[0];
    expect(nueva).toMatchObject({ format: "reel", title: "Receta", publishTime: "18:30", status: "pending" });

    expect((await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, hora: "a las mil" })).isError).toBe(true);
    await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, descripcion: "Nuevo texto" });
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].descripcion).toBe("Nuevo texto");

    // «Va a pauta» (src/lib/pauta.js): limpia con los alias de antes, se cuenta al describirla y se quita con false.
    const conPauta = await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, pauta: { etapa: "tibio", como: "anuncio" } });
    expect(conPauta.content[0].text).toMatch(/va a pauta \(Evaluación · subiendo la pieza\)/);
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].pauta).toEqual({ etapa: "evaluacion", como: "anuncio" });
    expect((await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, pauta: "sí" })).isError).toBe(true);
    const visto = await llamar(tk, "ver_calendario", { cliente: "Café Luna", mes: "2026-10" });
    expect(visto.content[0].text).toMatch(new RegExp(`ID ${nueva.id} .*VA A PAUTA \\(Evaluación · subiendo la pieza; su descripción ES el texto del anuncio, sin sus textos de anuncio aparte\\)`));
    await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, pauta: false });
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].pauta).toBe(false);

    // La «Configuración de YouTube»: se fusiona con la que tenga, «""» vacía un campo y null la quita.
    await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, youtube: { titulo: "Receta en 1 minuto", privacidad: "unlisted", categoria: "99" } });
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].youtube).toEqual({ titulo: "Receta en 1 minuto", privacidad: "unlisted" });
    await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, youtube: { privacidad: "", primerComentario: "¿La pruebas?" } });
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].youtube).toEqual({ titulo: "Receta en 1 minuto", primerComentario: "¿La pruebas?" });
    await llamar(tk, "editar_publicacion", { publicacion_id: nueva.id, youtube: null });
    expect(dias().find((d) => d.date === "2026-10-08").posts[0].youtube).toBeNull();

    await llamar(tk, "mover_publicacion", { publicacion_id: nueva.id, fecha: "2026-10-09" });
    expect(dias().find((d) => d.date === "2026-10-09").posts.map((p) => p.id)).toEqual([nueva.id]);
    // Calendario siempre activo: a otro mes también se mueve, y el mes
    // de destino se crea si no existía.
    expect((await llamar(tk, "mover_publicacion", { publicacion_id: nueva.id, fecha: "2026-11-01" })).isError).toBeUndefined();
    const nov = db.sqlite.prepare("select days from calendars where client_id = 'c1' and year = 2026 and month = 10").get();
    expect(JSON.parse(nov.days).find((d) => d.date === "2026-11-01").posts.map((p) => p.id)).toEqual([nueva.id]);
    expect(dias().flatMap((d) => d.posts).map((p) => p.id)).toEqual(["p1"]);
    await llamar(tk, "mover_publicacion", { publicacion_id: nueva.id, fecha: "2026-10-09" });

    await llamar(tk, "eliminar_publicacion", { publicacion_id: nueva.id });
    expect(dias().flatMap((d) => d.posts).map((p) => p.id)).toEqual(["p1"]);
  });

  // Otra persona (o el Estudio, o otra llamada de Claude) guarda el mes ENTRE que la herramienta lo lee y lo escribe. Sin
  // la versión del mes, la última escritura se llevaba ese cambio sin aviso; ahora la herramienta se repite sobre lo nuevo.
  it("lo que otro guardó entre la lectura y la escritura no se pierde", async () => {
    const { access_token: tk } = await conectar();
    const dias = () => JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days);
    db.sqlite.prepare("update calendars set updated_at = ? where id = 'cal1'").run("2026-10-01T00:00:00.000Z");
    // La primera escritura del mes, justo antes de hacerse: alguien guardó el mes con un título nuevo para p1.
    const preparar = db.prepare.bind(db);
    let metido = false;
    db.prepare = (sql) => {
      if (!metido && /^update calendars set days/.test(sql)) {
        metido = true;
        const ahora = dias();
        ahora[0].posts[0].title = "Latte de la persona";
        db.sqlite.prepare("update calendars set days = ?, updated_at = ? where id = 'cal1'").run(JSON.stringify(ahora), "2026-10-02T00:00:00.000Z");
      }
      return preparar(sql);
    };
    const r = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", descripcion: "Texto de Claude" });
    db.prepare = preparar;
    expect(metido).toBe(true);
    expect(r.isError).toBeUndefined();
    const p1 = dias()[0].posts[0];
    expect(p1.title).toBe("Latte de la persona");
    expect(p1.descripcion).toBe("Texto de Claude");
  });

  it("una lista de redes que deja fuera una conectada (TikTok) lo AVISA; sin lista, no hay aviso", async () => {
    const s = db.sqlite;
    for (const red of ["instagram", "facebook", "tiktok"]) {
      s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, datos) values (?,?,?,?,?,?)")
        .run(`u-ana:${red}:X`, "u-ana", red, `X-${red}`, "c1", red === "tiktok" ? JSON.stringify({ via: "postpeer" }) : "{}");
    }
    const { access_token: tk } = await conectar();
    const sinLista = await llamar(tk, "crear_publicacion", { cliente: "Café Luna", fecha: "2026-10-08", formato: "reel", titulo: "Receta" });
    expect(sinLista.content[0].text).not.toMatch(/OJO: NO sale/);
    const conLista = await llamar(tk, "crear_publicacion", { cliente: "Café Luna", fecha: "2026-10-09", formato: "post", titulo: "Foto", redes: ["instagram", "facebook"] });
    expect(conLista.content[0].text).toMatch(/OJO: NO sale en TikTok, que el cliente tiene conectado.*redes: \["instagram", "facebook", "tiktok"\]/);
    const editada = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", redes: ["instagram"] });
    expect(editada.content[0].text).toMatch(/NO sale en Facebook ni en TikTok/);
    expect((await llamar(tk, "editar_publicacion", { publicacion_id: "p1", redes: ["instagram", "facebook", "tiktok"] })).content[0].text).not.toMatch(/OJO: NO sale/);
    // La descripción del parámetro le dice a Claude que no lo pase por costumbre.
    const lista = await (await mcp(tk, "tools/list")).json();
    const crear = lista.result.tools.find((t) => t.name === "crear_publicacion");
    expect(crear.inputSchema.properties.redes.description).toMatch(/NO lo pases salvo que la PERSONA/);
  });

  it("una fecha que no existe no crea un día fantasma", async () => {
    const { access_token: tk } = await conectar();
    for (const fecha of ["2026-02-30", "2026-13-01", "2026-04-31"]) {
      const r = await llamar(tk, "crear_publicacion", { cliente: "Café Luna", fecha, formato: "post", titulo: "x" });
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/no existe/);
    }
    expect((await llamar(tk, "mover_publicacion", { publicacion_id: "p1", fecha: "2026-10-32" })).isError).toBe(true);
    expect((await llamar(tk, "crear_publicacion", { cliente: "Café Luna", fecha: "2028-02-29", formato: "post", titulo: "bisiesto" })).isError).toBeUndefined();
  });

  it("tareas e ideas", async () => {
    const { access_token: tk } = await conectar();
    const r = await llamar(tk, "crear_tarea", { cliente: "Café", titulo: "Grabar el reel", fecha_limite: "2026-10-07" });
    const id = /id ([\w-]+)\)/.exec(r.content[0].text)[1];
    expect(db.sqlite.prepare("select title, due_date, owner_id from client_tasks where id = ?").get(id)).toEqual({ title: "Grabar el reel", due_date: "2026-10-07", owner_id: "u-ana" });
    await llamar(tk, "completar_tarea", { tarea_id: id });
    expect(db.sqlite.prepare("select status from client_tasks where id = ?").get(id).status).toBe("completed");
    await llamar(tk, "anadir_idea", { cliente: "Café Luna", idea: "Latte art en cámara lenta", formato: "reel" });
    const fila = db.sqlite.prepare("select client_id, owner_id, datos from banco_ideas where client_id = 'c1'").get();
    expect(fila).toMatchObject({ client_id: "c1", owner_id: "u-ana" });
    expect(JSON.parse(fila.datos)).toMatchObject({ idea: "Latte art en cámara lenta", format: "reel" });
    // Sin cliente y con enlace: una referencia general, que sale en el banco de todos.
    const ref = await llamar(tk, "anadir_idea", { enlace: "Mira https://www.instagram.com/reel/abc/" });
    expect(ref.content[0].text).toMatch(/general/);
    const general = db.sqlite.prepare("select datos from banco_ideas where client_id is null").get();
    expect(JSON.parse(general.datos)).toMatchObject({ referenceLink: "https://www.instagram.com/reel/abc/", format: "reel" });
    const vista = await llamar(tk, "ver_banco_ideas", { cliente: "Café Luna" });
    expect(vista.content[0].text).toMatch(/Latte art/);
    expect(vista.content[0].text).toMatch(/Instagram: https:\/\/www\.instagram\.com\/reel\/abc\//);
  });

  it("programar sin Meta conectado devuelve el motivo, no un fallo del servidor", async () => {
    // La publicación aprobada es del 5 de octubre de 2026: desde ese día ya «pasó» y no hay nada que programar.
    // El reloj se fija antes, para que el caso no dependa del día en que corre.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00Z") });
    try {
      const { access_token: tk } = await conectar();
      const r = await llamar(tk, "programar_lo_aprobado", { cliente: "Café Luna" });
      expect(r.content[0].text).toMatch(/No se pudo|cuenta/);
      const una = await llamar(tk, "programar_publicacion", { publicacion_id: "p1" });
      expect(una.isError).toBe(true);
      expect(una.content[0].text).toMatch(/cuenta|Meta/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("una herramienta que no existe es un error de JSON-RPC", async () => {
    const { access_token: tk } = await conectar();
    const r = await (await mcp(tk, "tools/call", { name: "borrar_todo" })).json();
    expect(r.error.code).toBe(-32602);
  });
});

describe("listar_clientes: los días fijos de cada empresa (Mi día)", () => {
  it("salen en su línea, de lunes a sábado, y lo raro se ignora", async () => {
    const { diasFijos } = await import("../../worker/lib/mcp.js");
    expect(diasFijos("[3,1,9,1]")).toEqual([1, 3]);
    expect(diasFijos([6])).toEqual([6]);
    expect(diasFijos("no es json")).toEqual([]);
    expect(diasFijos(null)).toEqual([]);
  });
});
