import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";

// ============================================================
// El camino completo de una campaña por MCP: plan → borrador → completarlo → revisarlo → crearla en pausa, y agregar un
// anuncio a un conjunto. Contra una D1 de verdad y una Meta de mentira que es ESTRICTA con los campos: pedirle a un
// anuncio el presupuesto es un #100, como en la de verdad (así se escapó que pausar_anuncios no pausara anuncios).
//
// Lo que importa: nada se escribe en Meta sin confirmado (salvo subir la pieza a la biblioteca, que no gasta), todo nace
// en PAUSED, y lo de otro cliente o de otra cuenta no existe. SIN PROBAR CONTRA META REAL.
// ============================================================

const JEFE = "u-jefe";
const PERFIL = {
  jefe: { id: JEFE, ownerId: JEFE, rol: "admin", nombre: "Juan", puedeLanzar: true },
  editor: { id: "u-editor", ownerId: JEFE, rol: "editor", nombre: "Ana", puedeLanzar: false },
};
let db;
let env;
let llamadas;
let objetos;
let videoListo;
let paginas;
let alValidar;

const respuesta = (datos, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: { "content-type": "application/json" } });
const err = (message, code = 100) => respuesta({ error: { message, code } }, 400);
const CAMPOS = {
  ad: ["id", "name", "account_id", "status", "effective_status", "adset_id", "adset", "campaign", "creative", "insights"],
  adset: ["id", "name", "account_id", "status", "effective_status", "daily_budget", "lifetime_budget", "campaign", "destination_type", "promoted_object", "start_time", "end_time", "ads"],
  campaign: null,
};
const nombresDeCampos = (f) => f.replace(/\.limit\(\d+\)/g, "").replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "").split(",").filter(Boolean);

async function meta(entrada, init = {}) {
  const u = new URL(String(entrada));
  const metodo = init.method ?? "GET";
  if (!["graph.facebook.com", "graph-video.facebook.com"].includes(u.hostname)) {
    if (u.hostname === "optica.pa") return new Response("<html></html>", { status: 200 });
    throw new Error(`Petición a Internet en un test: ${u.href}`);
  }
  const cuerpo = init.body instanceof FormData ? {} : init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
  const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
  llamadas.push({ metodo, ruta, cuerpo });
  if (metodo === "POST") {
    if (ruta === "/act_111/adimages") return respuesta({ images: { f: { hash: `HASH${llamadas.length}` } } });
    if (ruta === "/act_111/advideos") return respuesta({ id: "7001" });
    if (ruta === "/act_111/customaudiences") return respuesta({ id: "950" });
    if (/^\/\d+\/users$/.test(ruta)) return respuesta({ num_received: 1 });
    if (String(cuerpo.execution_options ?? "").includes("validate_only")) return alValidar(ruta, cuerpo);
    const creado = { "/act_111/campaigns": "900", "/act_111/adsets": "901", "/act_111/adcreatives": "902", "/act_111/ads": "903" }[ruta];
    if (creado) { objetos[creado] = { id: creado, clase: "campaign", ...cuerpo }; return respuesta({ id: creado }); }
    const id = ruta.slice(1);
    if (objetos[id]) { Object.assign(objetos[id], cuerpo); return respuesta({ success: true }); }
  }
  if (ruta === "/act_111/campaigns") return respuesta(paginas(u.searchParams.get("after")));
  if (/^\/\d+\/(adsets|ads|insights)$/.test(ruta)) return respuesta({ data: [] });
  if (ruta === "/act_111/customaudiences") return respuesta({ data: [{ id: "6100", name: "Lista de clientes", subtype: "CUSTOM" }, { id: "6200", name: "Similar 1 %", subtype: "LOOKALIKE" }] });
  if (ruta === "/PAGINA1/leadgen_forms") return err("(#200) Requires pages_manage_ads permission", 200);
  if (ruta === "/act_111/adspixels") return respuesta({ data: [{ id: "555", name: "Píxel web" }] });
  if (ruta === "/act_111") return respuesta({ account_status: 1, funding_source: "1" });
  if (ruta === "/PAGINA1") return respuesta({ has_whatsapp_number: true });
  if (ruta === "/search") return respuesta({ data: u.searchParams.get("type") === "adinterest" ? [{ id: "6003", name: "Lentes", path: ["Intereses"] }] : [{ key: "2510", name: "David", region: "Chiriquí", country_code: "PA" }] });
  if (ruta === "/7001") return respuesta({ status: { video_status: videoListo ? "ready" : "processing" }, picture: "https://scontent.fbcdn.net/t.jpg" });
  const o = objetos[ruta.slice(1)];
  if (metodo !== "GET" || !o) return err("Unsupported get request.");
  const malo = CAMPOS[o.clase] && nombresDeCampos(u.searchParams.get("fields") ?? "").find((c) => !CAMPOS[o.clase].includes(c));
  return malo ? err(`(#100) Tried accessing nonexisting field (${malo}) on node type (AdgroupStandard)`) : respuesta(o);
}

const escritas = () => llamadas.filter((l) => l.metodo !== "GET").map((l) => l.ruta);
async function llamar(nombre, entrada, quien = "jefe") {
  const r = await crearHerramientasMCP({ env, acceso: crearAcceso(db, JEFE), usuario: PERFIL[quien], origen: "https://c.test" }).llamar(nombre, entrada);
  return { texto: r.content.map((x) => x.text).join("\n"), error: Boolean(r.isError) };
}
const borradores = () => db.sqlite.prepare("select * from anuncios_borradores order by created_at, rowid").all().map((f) => ({ ...f, borrador: JSON.parse(f.borrador) }));
const NEGOCIO = {
  v: 1, tipo: "productos", destino: "whatsapp", cuenta: "historial", ticket: { valor: 20, origen: "cliente" }, invertir: { valor: 16, origen: "agencia" },
  metaVentas: { valor: 1000, origen: "agencia" }, tasaCierre: { valor: 9, origen: "cliente" }, itbms: { valor: 0, origen: "cliente" }, costos: [{ nombre: "Producto", pct: 40, origen: "cliente" }],
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T15:00:00.000Z"));
  db = d1EnMemoria();
  const archivos = { "clientes/c1/a.png": "image/png", "clientes/c1/b.png": "image/png", "clientes/c1/r.mp4": "video/mp4" };
  env = {
    DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto-meta", ASSETS: { fetch: async () => new Response("") },
    MEDIA: { get: async (k) => (archivos[k] ? { size: 4, httpMetadata: { contentType: archivos[k] }, arrayBuffer: async () => new ArrayBuffer(4) } : null) },
  };
  llamadas = [];
  videoListo = true;
  objetos = {
    800: { clase: "campaign", id: "800", name: "Dic", account_id: "111", status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", daily_budget: "2000" },
    801: { clase: "adset", id: "801", name: "Intereses", account_id: "111", status: "ACTIVE", destination_type: "WHATSAPP", campaign: { id: "800", name: "Dic", objective: "OUTCOME_ENGAGEMENT", status: "ACTIVE", daily_budget: "2000" } },
    803: { clase: "ad", id: "803", name: "Viejo", account_id: "111", adset_id: "801", status: "ACTIVE" },
    853: { clase: "ad", id: "853", name: "Ajeno", account_id: "999", adset_id: "851", status: "ACTIVE" },
  };
  alValidar = () => respuesta({ success: true });
  paginas = () => ({ data: [] });
  vi.stubGlobal("fetch", vi.fn(meta));
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "j@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  for (const [id, n] of [["c1", "Óptica"], ["c2", "Dcasa"]]) s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run(id, JEFE, n);
  s.prepare("insert into integracion_meta (id, owner_id, nombre, token_cifrado, origen, permisos) values (?,?,?,?,?,?)")
    .run(JEFE, JEFE, "Juan", await cifrarMeta(env, "tk"), "https://c.test", JSON.stringify(["ads_read", "ads_management"]));
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id) values (?,?,?,?,?)").run("fb1", JEFE, "facebook", "PAGINA1", "c1");
  s.prepare("insert into cuentas_anuncios (id, owner_id, externo_id, nombre, moneda, zona_horaria, estado, minimo_diario, client_id) values (?,?,?,?,?,?,?,?,?)")
    .run("ca1", JEFE, "act_111", "Óptica Ads", "USD", "America/Panama", 1, 100, "c1");
  s.prepare("insert into anuncios_clientes (id, client_id, owner_id, negocio, mostrar_costo) values (?,?,?,?,?)").run("ac1", "c1", JEFE, JSON.stringify(NEGOCIO), 0);
  const post = (id, src, extra = {}) => ({ id, format: "post", title: id, descripcion: "Lentes listos en 40 minutos. Escríbenos por WhatsApp.", image: `/api/media/clientes/c1/${src}`, ...extra });
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)").run("cal1", "c1", JEFE, "Noviembre", 10, 2026, JSON.stringify([
    { date: "2026-11-10", posts: ["presentacion", "presentacion", "evaluacion", "conversion"].map((etapa, i) => post(`p${i}`, "a.png", { pauta: { etapa }, anuncio: { textos: ["Lentes hoy mismo."], titulos: ["40 minutos"] } })) },
  ]));
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)").run("cal2", "c2", JEFE, "Noviembre", 10, 2026, JSON.stringify([
    { date: "2026-11-10", posts: [{ id: "ajena", format: "post", image: "/api/media/clientes/c2/x.png" }] },
  ]));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const BASE = {
  whatsapp: "6123-4567", cliente: "Óptica", nombre: "Lentes hoy", objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", conjuntos: [{ n: 1, nombre: "David", presupuesto: 8, ciudades: [{ key: "2510", nombre: "David", pais: "PA" }] }] };
const idDe = (texto) => /\[borrador ([^\]]+)\]/.exec(texto)[1];

describe("el número de WhatsApp", () => {
  const PIEZA = { n: 1, nombre: "Lentes", texto: "Lentes listos hoy. Escríbenos.", titulo: "Lentes", clave: "clientes/c1/a.png" };
  it("se escoge por el conector, se ve antes de crear y va en el conjunto", async () => {
    const r = await llamar("editar_borrador_anuncios", { ...BASE, whatsapp: "6123-4567", anuncios: [PIEZA], subir_piezas: true });
    expect(r.texto).toMatch(/Número de WhatsApp: \+507 6123-4567\. Después de crearla no se puede cambiar/);
    const id = idDe(r.texto);
    expect((await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/Escribirán al WhatsApp \+507 6123-4567/);
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/NO SE CREÓ NADA[^]*Número de WhatsApp: \+507 6123-4567/);
    expect(escritas().some((x) => x.endsWith("/campaigns"))).toBe(false);
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).error).toBe(false);
    const conjunto = llamadas.find((l) => l.metodo === "POST" && l.ruta === "/act_111/adsets");
    expect(JSON.parse(conjunto.cuerpo.promoted_object)).toEqual({ page_id: "PAGINA1", whatsapp_phone_number: "50761234567" });
  });
  it("si Meta rechaza el número, no se crea con otro: el error sale", async () => {
    const id = idDe((await llamar("editar_borrador_anuncios", { ...BASE, whatsapp: "6123-4567", anuncios: [PIEZA], subir_piezas: true })).texto);
    vi.stubGlobal("fetch", vi.fn((u, i) => (i?.method === "POST" && String(u).includes("/adsets") ? (meta(u, i), Promise.resolve(err("Invalid WhatsApp number"))) : meta(u, i))));
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).error).toBe(true);
    for (const l of llamadas.filter((x) => x.metodo === "POST" && x.ruta === "/act_111/adsets")) expect(JSON.parse(l.cuerpo.promoted_object).whatsapp_phone_number).toBe("50761234567");
  });
  const guardado = () => db.sqlite.prepare("select whatsapp_anuncios w from anuncios_clientes where client_id = 'c1'").get()?.w ?? "";
  const SIN = { ...BASE, whatsapp: undefined };
  const COMPLETO = { ...SIN, anuncios: [{ n: 1, nombre: "Lentes", texto: "Lentes listos hoy. Escríbenos.", titulo: "Lentes", clave: "clientes/c1/a.png" }], subir_piezas: true };

  it("sin número no se crea nada; uno incompleto se rechaza", async () => {
    const r = await llamar("editar_borrador_anuncios", COMPLETO);
    expect(r.texto).toMatch(/Número de WhatsApp: FALTA/);
    llamadas = [];
    const ya = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: idDe(r.texto), confirmado: true });
    expect(ya).toMatchObject({ error: true, texto: expect.stringMatching(/Escoge el número de WhatsApp/) });
    expect(escritas()).toEqual([]);
    expect(guardado()).toBe("");
    expect(await llamar("editar_borrador_anuncios", { ...BASE, whatsapp: "6123" })).toMatchObject({ error: true, texto: expect.stringMatching(/no es un número de WhatsApp completo/) });
  });

  it("la primera vez queda guardado para el cliente; después sale puesto y se puede cambiar", async () => {
    await llamar("editar_borrador_anuncios", { ...BASE, whatsapp: "6123-4567" });
    expect(guardado()).toBe("50761234567");
    expect((await llamar("editar_borrador_anuncios", SIN)).texto).toMatch(/Número de WhatsApp: \+507 6123-4567/);
    // Otro en un borrador no cambia el guardado hasta que se crea con él.
    const otro = idDe((await llamar("editar_borrador_anuncios", { ...COMPLETO, whatsapp: "6999-0000" })).texto);
    expect(guardado()).toBe("50761234567");
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: otro, confirmado: true })).error).toBe(false);
    expect(guardado()).toBe("50769990000");
    // Cada cliente tiene el suyo.
    expect(db.sqlite.prepare("select count(*) n from anuncios_clientes where whatsapp_anuncios <> '' and client_id <> 'c1'").get().n).toBe(0);
  });
  it("buscar_para_anuncios dice los que ya usa el cliente", async () => {
    vi.stubGlobal("fetch", vi.fn((u, i) => (String(u).includes("/act_111/adsets") ? Promise.resolve(respuesta({ data: [{ promoted_object: { page_id: "PAGINA1", whatsapp_phone_number: "+507 6123-4567" } }, { promoted_object: { page_id: "OTRA", whatsapp_phone_number: "50760000000" } }] })) : meta(u, i))));
    const r = await llamar("buscar_para_anuncios", { cliente: "Óptica", que: "whatsapp" });
    expect(r.texto).toMatch(/\+507 6123-4567 · usado/);
    expect(r.texto).not.toMatch(/6000-0000/);
  });
});

describe("agregar conjuntos a una campaña que ya existe", () => {
  const ANUNCIO = { n: 1, nombre: "Lentes", texto: "Lentes listos hoy. Escríbenos.", titulo: "Lentes", clave: "clientes/c1/a.png" };
  const PEDIDO = { ...BASE, nombre: undefined, objetivo: undefined, en_campana: "700", whatsapp: "6123-4567", anuncios: [ANUNCIO], subir_piezas: true };
  beforeEach(() => {
    objetos[700] = { clase: "campaign", id: "700", name: "Presentación", account_id: "111", status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", buying_type: "AUCTION", special_ad_categories: [] };
  });
  const borrados = () => llamadas.filter((l) => l.metodo === "DELETE").map((l) => l.ruta);

  it("nacen en pausa dentro de ella, y ni la campaña ni lo que corre se tocan", async () => {
    const r = await llamar("editar_borrador_anuncios", PEDIDO);
    expect(r.texto).toMatch(/NO es una campaña nueva: el conjunto va DENTRO de «Presentación» \[campaña 700\]/);
    const id = idDe(r.texto);
    expect(borradores()[0].borrador).toMatchObject({ objetivo: "OUTCOME_ENGAGEMENT", nombre: "Presentación", enCampana: { id: "700", nombre: "Presentación" } });
    expect((await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/DENTRO de «Presentación»[^]*Se puede crear/);
    const sin = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id });
    expect(sin.texto).toMatch(/NO SE CREÓ NADA[^]*se agregaría a una campaña que ya existe[^]*\+507 6123-4567/);
    llamadas = [];
    const ya = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true });
    expect(ya.error).toBe(false);
    expect(ya.texto).toMatch(/Agregado 1 conjunto EN PAUSA a la campaña «Presentación»[^]*\[conjunto 901\] con \[anuncio 903\]/);
    expect(escritas().filter((x) => x !== "/act_111/adimages")).toEqual(["/act_111/adsets", "/act_111/adcreatives", "/act_111/ads"]);
    const conjunto = llamadas.find((l) => l.ruta === "/act_111/adsets").cuerpo;
    expect(conjunto).toMatchObject({ campaign_id: "700", status: "PAUSED", daily_budget: "800", name: "David" });
    expect(llamadas.find((l) => l.ruta === "/act_111/ads").cuerpo.status).toBe("PAUSED");
    expect(objetos[700].status).toBe("ACTIVE");
    expect(db.sqlite.prepare("select count(*) n from campanas_anuncios").get().n).toBe(0);
    expect(borradores()).toHaveLength(0);
  });

  it("si algo falla a medias se borran sólo los conjuntos nuevos, NUNCA la campaña", async () => {
    const id = idDe((await llamar("editar_borrador_anuncios", PEDIDO)).texto);
    vi.stubGlobal("fetch", vi.fn((u, i) => (i?.method === "POST" && String(u).includes("/adcreatives") ? Promise.resolve(err("No")) : meta(u, i))));
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).error).toBe(true);
    expect(borrados()).toEqual(["/901"]);
  });

  it("si la campaña reparte su presupuesto, van sin uno propio, el de ella no cambia y se dice antes", async () => {
    objetos[700].daily_budget = "800";
    const sinPropio = { ...PEDIDO, conjuntos: [{ ...BASE.conjuntos[0], presupuesto: undefined }] };
    const r = await llamar("editar_borrador_anuncios", sinPropio);
    expect(r.texto).toMatch(/SIN presupuesto propio\. La campaña reparte 8,00\sUS\$ al día[^]*Está completo/);
    const id = idDe(r.texto);
    expect(borradores()[0].borrador.enCampana).toEqual({ id: "700", nombre: "Presentación", reparte: { diario: 8, total: 0 } });
    // Cambió el monto en el Ads Manager: se enseña el de ahora.
    objetos[700].daily_budget = "1000";
    llamadas = [];
    const sin = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id });
    expect(sin.texto).toMatch(/NO SE CREÓ NADA[^]*reparte 10,00\sUS\$ al día[^]*comparten el de la campaña, 10,00\sUS\$ al día/);
    expect(escritas()).toEqual([]);
    const ya = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true });
    expect(ya.error, ya.texto).toBe(false);
    expect(escritas()).toEqual(["/act_111/adsets", "/act_111/adcreatives", "/act_111/ads"]);
    const { cuerpo } = llamadas.find((l) => l.ruta === "/act_111/adsets");
    expect(cuerpo).toMatchObject({ campaign_id: "700", status: "PAUSED" });
    for (const k of ["daily_budget", "lifetime_budget", "bid_strategy"]) expect(cuerpo).not.toHaveProperty(k);
    expect(objetos[700].daily_budget).toBe("1000");
  });

  it("con presupuesto total pide fecha de fin; con tope de puja no se agrega", async () => {
    objetos[700].lifetime_budget = "20000";
    expect((await llamar("editar_borrador_anuncios", PEDIDO)).texto).toMatch(/hace falta una fecha de fin/);
    objetos[700].bid_strategy = "COST_CAP";
    expect(await llamar("editar_borrador_anuncios", PEDIDO)).toMatchObject({ error: true, texto: expect.stringMatching(/tope de puja/) });
  });

  it("no se puede lanzar, ni si la campaña cambió de tipo de presupuesto, ni en una de otra cuenta", async () => {
    const id = idDe((await llamar("editar_borrador_anuncios", PEDIDO)).texto);
    expect(await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, lanzar: true, confirmado: true })).toMatchObject({ error: true, texto: expect.stringMatching(/nacen en pausa/) });
    // La campaña cambió después de armar el borrador: al crear se vuelve a mirar.
    objetos[700].daily_budget = "2000";
    llamadas = [];
    expect(await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id })).toMatchObject({ error: true, texto: expect.stringMatching(/lo reparte ella/) });
    expect(await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).toMatchObject({ error: true, texto: expect.stringMatching(/lo reparte ella/) });
    expect((await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, en_campana: "700" })).texto).toMatch(/SIN presupuesto propio/);
    expect(escritas()).toEqual([]);
    llamadas = [];
    // Y al revés: pasó a presupuesto por conjunto.
    delete objetos[700].daily_budget;
    expect(await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).toMatchObject({ error: true, texto: expect.stringMatching(/cada conjunto lleva su presupuesto/) });
    objetos[700] = { ...objetos[700], daily_budget: undefined, account_id: "999" };
    expect(await llamar("editar_borrador_anuncios", PEDIDO)).toMatchObject({ error: true, texto: expect.stringMatching(/no está en la cuenta/) });
    expect(escritas()).toEqual([]);
  });

  it("copiar_de: lo de una campaña creada desde el calendario pasa a un borrador para otra", async () => {
    const id = idDe((await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [ANUNCIO], subir_piezas: true })).texto);
    await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true });
    const r = await llamar("editar_borrador_anuncios", { cliente: "Óptica", copiar_de: "900", en_campana: "700", whatsapp: "6123-4567" });
    expect(r.error).toBe(false);
    expect(borradores()[0].borrador).toMatchObject({ whatsapp: "+507 6123-4567", enCampana: { id: "700" }, anuncios: [{ texto: "Lentes listos hoy. Escríbenos.", medio: { clave: "clientes/c1/a.png" } }] });
    expect(await llamar("editar_borrador_anuncios", { cliente: "Dcasa", copiar_de: "900" })).toMatchObject({ error: true });
  });
});

describe("lo que fallaba", () => {
  it("pausar un ANUNCIO de la cuenta: no se le pide el presupuesto, que un anuncio no tiene", async () => {
    const r = await llamar("pausar_anuncios", { cliente: "Óptica", id: "803", nivel: "anuncio" }, "editor");
    expect(r).toEqual({ error: false, texto: "Pausado el anuncio «Viejo» de Óptica." });
    expect(objetos["803"].status).toBe("PAUSED");
    const ajeno = await llamar("pausar_anuncios", { cliente: "Óptica", id: "853", nivel: "anuncio" });
    expect(ajeno.texto).toMatch(/no es de la cuenta/);
    expect(objetos["853"].status).toBe("ACTIVE");
  });

  it("el nivel equivocado se dice como lo que es, no como «no es de la cuenta»", async () => {
    expect((await llamar("activar_anuncios", { cliente: "Óptica", id: "803", nivel: "conjunto" })).texto).toMatch(/no es de un conjunto/);
    expect((await llamar("cambiar_presupuesto_anuncios", { cliente: "Óptica", conjunto: "803", diario: 5 })).texto).toMatch(/no es de un conjunto/);
  });

  it("el presupuesto que lleva la campaña se cambia en la campaña, con el sí", async () => {
    expect((await llamar("cambiar_presupuesto_anuncios", { cliente: "Óptica", conjunto: "801", diario: 22 })).texto).toMatch(/lo reparte su campaña/);
    const sin = await llamar("cambiar_presupuesto_anuncios", { cliente: "Óptica", campana: "800", diario: 30 });
    expect(sin.texto).toMatch(/NO SE CAMBIÓ NADA[\s\S]*De 20,00.*a 30,00.*sus conjuntos vuelven/);
    expect(escritas()).toEqual([]);
    await llamar("cambiar_presupuesto_anuncios", { cliente: "Óptica", campana: "800", diario: 30, confirmado: true });
    expect(objetos["800"].daily_budget).toBe("3000");
  });

  it("ver_anuncios lee las páginas siguientes, y sin cuenta dice dónde se asigna", async () => {
    paginas = (after) => (after ? { data: [{ id: "2", name: "Segunda", status: "PAUSED" }] } : { data: [{ id: "1", name: "Primera", status: "PAUSED" }], paging: { next: "https://x", cursors: { after: "A" } } });
    expect((await llamar("ver_anuncios", { cliente: "Óptica" })).texto).toMatch(/«Primera»[\s\S]*«Segunda»/);
    // Una que no cabe en la lista también se abre.
    expect((await llamar("ver_anuncios", { cliente: "Óptica", campana: "800" })).texto).toMatch(/\[campaña 800\] «Dic»/);
    const sin = await llamar("ver_anuncios", { cliente: "Dcasa" });
    expect(sin.texto).toMatch(/Se asigna en Anuncios → Cuentas y campañas/);
    expect(sin.texto).not.toMatch(/arriba/);
  });
});

describe("del plan a la campaña en pausa, sin la pantalla", () => {
  it("el plan pasa a borrador, no se repite, y con sus piezas subidas se revisa y se crea en pausa", async () => {
    const r = await llamar("plan_a_borrador_anuncios", { cliente: "Óptica", mes: "2026-11", campana: "presentacion" }, "editor");
    expect(r.error, r.texto).toBe(false);
    expect(r.texto).toMatch(/1 borrador nuevo\. No se creó nada en Meta/);
    const [f] = borradores();
    expect(f).toMatchObject({ origen: "plan", client_id: "c1", creado_por: "Claude (Ana)" });
    expect(f.borrador.anuncios.some((a) => a.piezaPostId)).toBe(true);
    expect((await llamar("plan_a_borrador_anuncios", { cliente: "Óptica", mes: "2026-11", campana: "presentacion" })).texto).toMatch(/ya tiene un borrador/);
    expect(borradores()).toHaveLength(1);
    expect(escritas()).toEqual([]);

    // Se deja en un conjunto abierto y los anuncios que tienen pieza; subir las piezas sólo toca la biblioteca.
    const sobran = f.borrador.conjuntos.slice(1).map((_, i) => ({ n: i + 2, quitar: true }));
    const sinPieza = f.borrador.anuncios.map((a, i) => (a.piezaPostId ? null : { n: i + 1, quitar: true })).filter(Boolean);
    const e = await llamar("editar_borrador_anuncios", {
      cliente: "Óptica", borrador: f.id, objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", whatsapp: "6123-4567", subir_piezas: true, anuncios: sinPieza,
      conjuntos: [{ n: 1, tipo: "abierto", presupuesto: 8, paises: ["PA"], similares: [], intereses: [], personalizados: [] }, ...sobran],
    }, "editor");
    expect(e.error, e.texto).toBe(false);
    expect(e.texto).toMatch(/Está completo/);
    expect(new Set(escritas())).toEqual(new Set(["/act_111/adimages"]));
    expect(borradores()[0].borrador.anuncios.every((a) => a.medio.hash)).toBe(true);

    const rev = await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: f.id });
    expect(rev.texto).toMatch(/Revisión antes de publicar[\s\S]*Se puede crear/);
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: f.id }, "editor")).texto).toMatch(/^NO SE CREÓ NADA/);
    expect(escritas()).not.toContain("/act_111/campaigns");
    const si = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: f.id, confirmado: true }, "editor");
    expect(si.texto).toMatch(/Creada EN PAUSA/);
    expect(llamadas.filter((l) => l.cuerpo.status).map((l) => l.cuerpo.status).every((x) => x === "PAUSED")).toBe(true);
    expect(borradores()).toEqual([]);
  });

  it("desde cero: lo que se pasa y sólo eso; al poner una ciudad sale su país; un video espera a Meta", async () => {
    videoListo = false;
    const r = await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, clave: "clientes/c1/r.mp4", texto: "Lentes hoy mismo.", titulo: "Hoy" }] });
    expect(r.texto).toMatch(/Creado el \[borrador .*Meta está procesando un video/s);
    const id = idDe(r.texto);
    expect(borradores()[0].borrador.conjuntos[0].publico).toMatchObject({ paises: [], ciudades: [{ key: "2510" }] });
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).error).toBe(true);
    videoListo = true;
    expect((await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/Se puede crear/);
    await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, anuncios: [{ n: 1, titulo: "Mañana" }] });
    expect(borradores()[0].borrador).toMatchObject({ nombre: "Lentes hoy", anuncios: [{ titulo: "Mañana", texto: "Lentes hoy mismo.", medio: { listo: true } }] });
    expect((await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, borrar: true })).texto).toMatch(/^Borrado/);
    expect(borradores()).toEqual([]);
  });

  it("un punto en rojo lo da por revisado una persona, y un texto nuevo vuelve a preguntarlo", async () => {
    const id = idDe((await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, clave: "clientes/c1/a.png", texto: "¿Tienes sobrepeso? Ven." }] })).texto);
    expect((await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/\[personal:0\][\s\S]*no deja crearla/);
    expect((await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true })).error).toBe(true);
    await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, dar_por_revisado: ["personal:0"] });
    expect((await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: id })).texto).toMatch(/Se puede crear/);
    await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, anuncios: [{ n: 1, texto: "¿Sufres de sobrepeso? Ven." }] });
    expect(borradores()[0].borrador.revisados).toEqual([]);
  });

  it("no toma piezas ni borradores de otro cliente", async () => {
    expect((await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, publicacion_id: "ajena" }] })).texto).toMatch(/no es de Óptica/);
    expect((await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, clave: "clientes/c2/x.png" }] })).texto).toMatch(/no es un archivo de Óptica/);
    const id = idDe((await llamar("editar_borrador_anuncios", BASE)).texto);
    expect((await llamar("editar_borrador_anuncios", { cliente: "Dcasa", borrador: id, borrar: true })).error).toBe(true);
    expect(borradores()).toHaveLength(1);
    expect(escritas()).toEqual([]);
  });

  it("buscar_para_anuncios da los id y sólo lee", async () => {
    const b = async (que, texto) => (await llamar("buscar_para_anuncios", { cliente: "Óptica", que, texto })).texto;
    expect(await b("ciudades", "David")).toMatch(/key: "2510"/);
    expect(await b("intereses", "lentes")).toMatch(/id: "6003"/);
    expect(await b("publicos")).toMatch(/6100[\s\S]*6200.*similar/);
    expect(await b("pixeles")).toMatch(/555/);
    expect(await b("piezas")).toMatch(/\[clientes\/c1\/a\.png\] imagen · publicación p0/);
    expect((await llamar("buscar_para_anuncios", { cliente: "Óptica", que: "ciudades" })).error).toBe(true);
    expect(escritas()).toEqual([]);
  });
});

describe("las piezas sueltas de la galería", () => {
  const ID = "710f59b9-0649-44b0-83bb-a9b6c4f6cdf9";
  const archivo = (id, cliente, n, extra = {}) => db.sqlite.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime, prompt, borrado_at, created_at) values (?,?,?,?,?,?,?,?,?)")
    .run(id, JEFE, cliente, `clientes/${cliente}/${n}`, extra.tipo ?? "imagen", "image/png", extra.prompt ?? "", extra.borrado ?? null, extra.creado ?? "2026-11-05T10:00:00Z");
  beforeEach(() => {
    // Un mes lleno: más publicaciones con imagen que lo que cabe en la lista (así se escondían las sueltas).
    db.sqlite.prepare("update calendars set days = ? where id = 'cal1'").run(JSON.stringify([{ date: "2026-11-10", posts: Array.from({ length: 150 }, (_, i) => ({ id: `m${i}`, idea: "Historia", image: `/api/media/clientes/c1/m${i}.png` })) }]));
    archivo(ID, "c1", "b.png", { prompt: "Anuncio de Pañales · oferta" });
  });
  const buscar = async (texto) => (await llamar("buscar_para_anuncios", { cliente: "Óptica", que: "piezas", texto })).texto;

  it("salen aunque el mes esté lleno, y se buscan por título (sin tildes) o por ID", async () => {
    expect(await buscar()).toMatch(new RegExp(`\\[clientes/c1/b\\.png\\] imagen · galería · ID ${ID}[\\s\\S]*publicación m0[\\s\\S]*Hay más`));
    for (const q of ["panales", ID, ID.toUpperCase()]) expect((await buscar(q)).split("\n")).toHaveLength(2);
    expect(await buscar("no existe")).toMatch(/no tiene piezas con eso/);
  });

  it("una suelta VIEJA, detrás de 600 más nuevas, también se encuentra al buscarla", async () => {
    archivo("vieja", "c1", "vieja.png", { prompt: "Lentes de sol", creado: "2025-01-01T10:00:00Z" });
    for (let i = 0; i < 600; i += 1) archivo(`n${i}`, "c1", `n${i}.png`);
    expect(await buscar("lentes de sol")).toMatch(/ID vieja/);
  });

  it("el borrador y el lote aceptan el ID; nada se crea en Meta", async () => {
    const lote = await llamar("piezas_a_borrador_anuncios", { cliente: "Óptica", piezas: [{ clave: ID, nombre: "Oferta" }] });
    expect(lote.error).toBe(false);
    expect(borradores()[0].borrador.anuncios[0]).toMatchObject({ piezaClave: "clientes/c1/b.png" });
    expect(escritas()).toEqual([]);
    const r = await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, clave: ID }] });
    expect(r.error).toBe(false);
    expect(borradores()[1].borrador.anuncios[0].medio).toMatchObject({ clave: "clientes/c1/b.png" });
    expect(escritas()).toEqual(["/act_111/adimages"]);
  });

  it("un ID de otro cliente, de la papelera o de un audio, no", async () => {
    archivo("ajeno", "c2", "x.png");
    archivo("tirada", "c1", "t.png", { borrado: "2026-11-05T11:00:00Z" });
    archivo("cancion", "c1", "s.mp3", { tipo: "audio" });
    const con = async (clave) => (await llamar("editar_borrador_anuncios", { ...BASE, anuncios: [{ n: 1, clave }] })).texto;
    expect(await con("ajeno")).toMatch(/no es un archivo de Óptica/);
    expect(await con("tirada")).toMatch(/papelera/);
    expect(await con("cancion")).toMatch(/no es una imagen ni un video/);
    expect(borradores()).toEqual([]);
    expect(escritas()).toEqual([]);
  });
});

describe("agregar o reemplazar un anuncio", () => {
  const ENTRADA = { cliente: "Óptica", conjunto: "801", reemplaza_a: "803", anuncio: { publicacion_id: "p0", texto: "Lentes hoy mismo.", titulo: "Hoy" } };
  it("sin confirmado no sube ni crea; con el sí, el nuevo nace en pausa y el viejo se pausa", async () => {
    const sin = await llamar("agregar_anuncio", ENTRADA, "editor");
    expect(sin.texto).toMatch(/^NO SE CREÓ NADA\.\nSe crea 1 anuncio.*en pausa[\s\S]*«Viejo»[\s\S]*Lentes hoy mismo/);
    expect(escritas()).toEqual([]);
    const si = await llamar("agregar_anuncio", { ...ENTRADA, confirmado: true }, "editor");
    expect(si.texto).toMatch(/quedó creado en pausa.*\[anuncio 903\]/);
    expect(escritas()).toEqual(["/act_111/adimages", "/act_111/adcreatives", "/act_111/ads", "/803"]);
    expect(objetos["903"].status).toBe("PAUSED");
  });
  it("encender exige permiso; un video a medio procesar no crea nada y no se sube dos veces", async () => {
    expect((await llamar("agregar_anuncio", { ...ENTRADA, encender: true, confirmado: true }, "editor")).texto).toMatch(/no tiene permiso/);
    expect(llamadas).toEqual([]);
    videoListo = false;
    const video = { cliente: "Óptica", conjunto: "801", anuncio: { clave: "clientes/c1/r.mp4", texto: "Lentes hoy mismo." }, confirmado: true };
    expect((await llamar("agregar_anuncio", video)).texto).toMatch(/Todavía no se creó.*video_id: "7001"/);
    expect(escritas()).toEqual(["/act_111/advideos"]);
    videoListo = true;
    expect((await llamar("agregar_anuncio", { ...video, anuncio: { ...video.anuncio, video_id: "7001" } })).error).toBe(false);
    expect(escritas()).toEqual(["/act_111/advideos", "/act_111/adcreatives", "/act_111/ads"]);
  });
});

describe("públicos, formularios y un lote de piezas por MCP", () => {
  it("un lote de la galería pasa a borrador sin tocar Meta; se completa, se sube y se crea en pausa con todos sus textos", async () => {
    const r = await llamar("piezas_a_borrador_anuncios", {
      cliente: "Óptica", nombre: "Lote", destino: "whatsapp", whatsapp: "6123-4567",
      piezas: [{ clave: "clientes/c1/a.png", textos: ["Lentes listos hoy. Escríbenos.", "Sin filas. Escríbenos."], titulos: ["En 40 minutos", "Hoy mismo"] }, { clave: "clientes/c1/b.png", textos: ["Tu receta, hoy. Escríbenos."], titulos: ["Hoy"] }],
    }, "editor");
    expect(r.texto).toMatch(/2 anuncios\. No se creó nada[\s\S]*presupuesto va vacío/);
    expect(llamadas).toEqual([]);
    const id = idDe(r.texto);
    const e = await llamar("editar_borrador_anuncios", { cliente: "Óptica", borrador: id, subir_piezas: true, conjuntos: [{ n: 1, presupuesto: 8 }] });
    expect(e.texto).toMatch(/Está completo/);
    expect(escritas()).toEqual(["/act_111/adimages", "/act_111/adimages"]);
    const hecho = await llamar("crear_campana_anuncios", { cliente: "Óptica", borrador: id, confirmado: true });
    expect(hecho.texto).toMatch(/EN PAUSA/);
    const creativos = llamadas.filter((l) => l.ruta === "/act_111/adcreatives" && l.metodo === "POST");
    expect(JSON.parse(creativos[0].cuerpo.asset_feed_spec).bodies).toHaveLength(2);
    expect(creativos[1].cuerpo.asset_feed_spec).toBeUndefined();
    expect(llamadas.filter((l) => l.ruta === "/act_111/ads" && l.metodo === "POST").every((l) => l.cuerpo.status === "PAUSED")).toBe(true);
  });

  it("no acepta piezas de otro cliente", async () => {
    expect(await llamar("piezas_a_borrador_anuncios", { cliente: "Óptica", piezas: [{ clave: "clientes/c2/x.png" }] })).toMatchObject({ error: true });
    expect(borradores()).toEqual([]);
  });

  it("crear_publico: uno por fuente; la lista pregunta antes y sale cifrada; lo que no se crea, se dice", async () => {
    const r = await llamar("crear_publico", { cliente: "Óptica", tipo: "interactuaron", dias: 90 });
    expect(r.texto).toMatch(/Interactuaron · 90 días[\s\S]*id: "950"/);
    const antes = escritas().length;
    const lista = { cliente: "Óptica", tipo: "lista", contactos: ["6123-4567, ana@correo.com"] };
    expect((await llamar("crear_publico", lista)).texto).toMatch(/NO SE SUBIÓ NADA[\s\S]*1 contactos/);
    expect(escritas()).toHaveLength(antes);
    await llamar("crear_publico", { ...lista, confirmado: true });
    const subida = llamadas.find((l) => /\/users$/.test(l.ruta));
    expect(subida.cuerpo.payload).toMatch(/[0-9a-f]{64}/);
    expect(subida.cuerpo.payload).not.toMatch(/ana@|6123/);
    expect((await llamar("crear_publico", { cliente: "Óptica", tipo: "advantage" })).error).toBe(true);
  });

  it("buscar públicos dice su tamaño, y de los formularios, el permiso exacto que falta", async () => {
    expect((await llamar("buscar_para_anuncios", { cliente: "Óptica", que: "publicos" })).texto).toMatch(/Lista de clientes.*personas|Meta no dice su tamaño/);
    db.sqlite.prepare("update cuentas_sociales set token_cifrado = ? where id = 'fb1'").run(await cifrarMeta(env, "tk-pagina"));
    const f = await llamar("buscar_para_anuncios", { cliente: "Óptica", que: "formularios" });
    expect(f).toMatchObject({ error: true });
    expect(f.texto).toMatch(/pages_manage_ads/);
  });

  it("un formulario pregunta antes de crearse; y un borrador de local va por distancia, sin el país", async () => {
    const f = await llamar("crear_formulario_anuncios", { cliente: "Óptica", nombre: "Cotizar", privacidad: "https://optica.pa/privacidad" });
    expect(f.texto).toMatch(/NO SE CREÓ NADA/);
    expect(escritas()).toEqual([]);
    const r = await llamar("editar_borrador_anuncios", { ...BASE, objetivo: "OUTCOME_AWARENESS", destino: "local", conjuntos: [{ n: 1, presupuesto: 8, puntos: [{ nombre: "Tienda", mapa: "https://www.google.com/maps/@8.98,-79.52,17z", radio: 3 }] }] });
    expect(r.texto).toMatch(/a 3 km de Tienda/);
    expect(borradores()[0].borrador.conjuntos[0].publico).toMatchObject({ paises: [], puntos: [{ lat: 8.98, lng: -79.52, radio: 3 }] });
  });
});

describe("probar en Meta sin crear nada, y encender un conjunto con sus anuncios", () => {
  const PIEZA = { n: 1, nombre: "Lentes", texto: "Lentes listos hoy. Escríbenos.", titulo: "Lentes", clave: "clientes/c1/a.png" };
  const deChat = { ...BASE, saludo: "¡Hola! ¿Qué lentes buscas?", mensaje_chat: "Quiero los lentes de hoy", anuncios: [PIEZA], subir_piezas: true };

  it("manda los mismos cuerpos con validate_only y cuenta qué acepta Meta, con sus palabras", async () => {
    const r = await llamar("editar_borrador_anuncios", { ...deChat, en_campana: "800" });
    expect(r.texto).toMatch(/Saludo del chat: «¡Hola! ¿Qué lentes buscas\?» · Mensaje ya escrito: «Quiero los lentes de hoy»/);
    expect(r.texto).toMatch(/David \(sólo la ciudad\)/);
    llamadas.length = 0;
    alValidar = (ruta, c) => (c.targeting && !JSON.parse(c.targeting).geo_locations.cities[0].radius ? err("Radius is required") : respuesta({ success: true }));
    const p = await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: idDe(r.texto), probar_en_meta: true });
    expect(p.error).toBe(false);
    expect(p.texto).toMatch(/no se creó, encendió ni gastó nada/);
    expect(p.texto).toMatch(/el conjunto 1: Meta lo acepta SIN la ciudad sin radio\. Dijo: «Radius is required \(código 100\)»/);
    expect(p.texto).toMatch(/el anuncio 1: Meta lo acepta entero/);
    const posts = llamadas.filter((l) => l.metodo !== "GET");
    expect(posts.map((l) => l.ruta)).toEqual(["/act_111/adsets", "/act_111/adsets", "/act_111/adcreatives"]);
    expect(posts.every((l) => l.cuerpo.execution_options === '["validate_only"]')).toBe(true);
  });

  it("si Meta devolviera un id, para y lo dice", async () => {
    const r = await llamar("editar_borrador_anuncios", { ...deChat, en_campana: "800" });
    llamadas.length = 0;
    alValidar = () => respuesta({ id: "999" });
    const p = await llamar("revisar_borrador_anuncios", { cliente: "Óptica", borrador: idDe(r.texto), probar_en_meta: "true" });
    expect(p).toMatchObject({ error: true });
    expect(p.texto).toMatch(/999: puede haber quedado creado/);
    expect(escritas()).toHaveLength(1);
  });

  it("un conjunto con todos sus anuncios en pausa se enciende con ellos, los anuncios primero; si ya hay alguno encendido, sólo el conjunto", async () => {
    objetos[804] = { clase: "ad", id: "804", name: "Nuevo", account_id: "111", adset_id: "801", status: "PAUSED" };
    objetos[801].status = "PAUSED";
    objetos[801].ads = { data: [{ id: "804", name: "Nuevo", status: "PAUSED" }] };
    const pedido = { cliente: "Óptica", id: "801", nivel: "conjunto" };
    expect((await llamar("activar_anuncios", pedido)).texto).toMatch(/NO SE ENCENDIÓ NADA[^]*junto con su anuncio: «Nuevo»/);
    expect(escritas()).toEqual([]);
    expect((await llamar("activar_anuncios", { ...pedido, confirmado: true })).texto).toMatch(/con su anuncio/);
    expect(escritas()).toEqual(["/804", "/801"]);
    llamadas.length = 0;
    objetos[801].ads.data.push({ id: "803", name: "Viejo", status: "ACTIVE" });
    expect((await llamar("activar_anuncios", pedido)).texto).not.toMatch(/junto con/);
    await llamar("activar_anuncios", { ...pedido, confirmado: true });
    expect(escritas()).toEqual(["/801"]);
  });
});
