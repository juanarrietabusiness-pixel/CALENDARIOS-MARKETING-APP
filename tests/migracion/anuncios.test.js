import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { borradorVacio } from "../../src/lib/anuncios.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";

// ============================================================
// /api/anuncios contra una D1 de verdad y una Meta de mentira
//
// Lo que importa, por orden de gravedad:
//
//   1. Nada se crea activo: las cuatro llamadas que crean algo llevan
//      `status=PAUSED`.
//   2. Activar exige administrador (403) y `confirmado: true` (409) en el
//      SERVIDOR; pausar, cualquiera que pueda escribir.
//   3. Una campaña, un cliente o una cuenta de otro (espacio, colaborador,
//      cuenta publicitaria) no existe.
//   4. Queda apuntado quién creó, activó o pausó qué.
//
// Ninguna petición sale a Internet: el `fetch` falso revienta con
// cualquier host que no sea el de la Graph API.
// ============================================================

const JEFE = "u-jefe";
const EDITOR = "u-editor";
const COLAB = "u-colab";
const OTRA = "u-otra";
const TESTIGO = { [JEFE]: "t-jefe", [EDITOR]: "t-editor", [COLAB]: "t-colab", [OTRA]: "t-otra" };
const SECRETO = "secreto-meta";

let db;
let env;
let llamadas;
let campanasMeta;
let videoListo;

function r2() {
  const objetos = new Map([
    ["clientes/c1/estudio/foto.png", { tipo: "image/png", datos: new Uint8Array([137, 80, 78, 71]) }],
    ["clientes/c1/posts/reel.mp4", { tipo: "video/mp4", datos: new Uint8Array([0, 0, 0, 24]) }],
    ["clientes/c1/posts/doc.pdf", { tipo: "application/pdf", datos: new Uint8Array([37, 80]) }],
  ]);
  return {
    objetos,
    async get(clave) {
      const o = objetos.get(clave);
      if (!o) return null;
      return {
        body: o.datos, size: o.datos.length, httpMetadata: { contentType: o.tipo }, httpEtag: '"x"',
        arrayBuffer: async () => o.datos.buffer, writeHttpMetadata: (h) => h.set("content-type", o.tipo),
      };
    },
    async put() {},
    async delete() {},
  };
}

const respuesta = (datos, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: { "content-type": "application/json" } });

/** Lo que contesta Meta, según su documentación. */
async function meta(entrada, init = {}) {
  const u = new URL(String(entrada));
  if (u.hostname !== "graph.facebook.com" && u.hostname !== "graph-video.facebook.com") {
    throw new Error(`Petición a Internet en un test: ${u.href}`);
  }
  const metodo = init.method ?? "GET";
  let cuerpo = {};
  if (init.body instanceof FormData) cuerpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `<archivo ${v.type}>`]));
  else if (init.body) cuerpo = Object.fromEntries(new URLSearchParams(String(init.body)));
  const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
  llamadas.push({ metodo, host: u.hostname, ruta, params: Object.fromEntries(u.searchParams), cuerpo });

  if (ruta === "/me/adaccounts") {
    return respuesta({ data: [
      { id: "act_111", account_id: "111", name: "Café Luna Ads", currency: "USD", account_status: 1, timezone_name: "America/Panama", min_daily_budget: 100, business: { name: "Café Luna" } },
      { id: "act_222", account_id: "222", name: "Otra marca", currency: "COP", account_status: 1, timezone_name: "America/Bogota" },
    ] });
  }
  if (ruta === "/act_111/campaigns" && metodo === "GET") {
    return respuesta({ data: Object.values(campanasMeta).map((c) => ({ ...c, insights: { data: [{ spend: "12.50", impressions: "3000", reach: "2100", clicks: "90", cpm: "4.16", cpc: "0.13", ctr: "3", actions: [{ action_type: "link_click", value: "80" }] }] } })) });
  }
  if (ruta.startsWith("/act_111/insights")) {
    return respuesta({ data: u.searchParams.get("time_increment")
      ? [{ date_start: "2026-09-29", spend: "5" }, { date_start: "2026-09-30", spend: "7.5" }]
      : [{ spend: "12.5", impressions: "3000", reach: "2100", clicks: "90" }] });
  }
  if (ruta === "/act_111/campaigns" && metodo === "POST") {
    campanasMeta["900"] = { id: "900", name: cuerpo.name, status: cuerpo.status, effective_status: cuerpo.status, objective: cuerpo.objective, account_id: "111" };
    return respuesta({ id: "900" });
  }
  // El primero de cada tipo con su id de siempre; los siguientes, «901-2», «901-3»… (varios conjuntos y anuncios).
  const nuevoId = (base) => {
    contadores[base] = (contadores[base] ?? 0) + 1;
    return contadores[base] === 1 ? base : `${base}${contadores[base]}`;
  };
  if (ruta === "/act_111/adsets" && metodo === "POST") return respuesta({ id: nuevoId("901") });
  if (ruta === "/act_111/adcreatives" && metodo === "POST") return respuesta({ id: nuevoId("902") });
  if (ruta === "/act_111/ads" && metodo === "POST") return respuesta({ id: nuevoId("903") });
  if (ruta === "/act_111/customaudiences" && metodo === "GET") {
    return respuesta({ data: [{ id: "6100", name: "Clientes", subtype: "CUSTOM", approximate_count_lower_bound: 1200 }, { id: "6200", name: "Similar 1 %", subtype: "LOOKALIKE" }] });
  }
  if (ruta === "/act_111/customaudiences" && metodo === "POST") return respuesta({ id: "6300" });
  if (ruta === "/search" && u.searchParams.get("type") === "adinterest") {
    return respuesta({ data: [{ id: "6003139266461", name: "Muebles", audience_size_upper_bound: 90000000, path: ["Intereses", "Hogar", "Muebles"] }] });
  }
  if (ruta === "/act_111/adimages" && metodo === "POST") return respuesta({ images: { "foto.png": { hash: "HASH123", url: "https://scontent.fbcdn.net/x.png" } } });
  if (ruta === "/act_111/advideos" && metodo === "POST") return respuesta({ id: "7001" });
  if (ruta === "/act_111/adspixels") return respuesta({ data: [{ id: "555", name: "Píxel web" }] });
  if (ruta === "/search") return respuesta({ data: [{ key: "2510", name: "David", region: "Chiriquí", country_code: "PA" }] });
  if (ruta === "/7001") return respuesta({ status: { video_status: videoListo ? "ready" : "processing" }, thumbnails: { data: [{ uri: "https://scontent.fbcdn.net/t.jpg", is_preferred: true }] } });
  const id = ruta.slice(1).split("/")[0];
  if (/^\d+$/.test(id) && metodo === "GET" && !ruta.includes("/", 1)) {
    const c = campanasMeta[id];
    return c ? respuesta({ ...c, adsets: { data: [{ id: "901", status: "PAUSED", daily_budget: "1000", start_time: "2026-10-01T00:00:00-0500", end_time: "2026-10-15T23:59:59-0500" }] } })
      : respuesta({ error: { message: "Unsupported get request", code: 100 } }, 400);
  }
  if (/^\d+$/.test(id) && ruta.endsWith("/adsets")) return respuesta({ data: [{ id: "901", name: "Conjunto", status: "PAUSED", daily_budget: "1000" }] });
  if (/^\d+$/.test(id) && ruta.endsWith("/ads")) return respuesta({ data: [{ id: "903", name: "Anuncio", status: "PAUSED", adset_id: "901", creative: { title: "2x1", body: "Ven", thumbnail_url: "https://scontent.fbcdn.net/t.jpg" } }] });
  if (/^\d+$/.test(id) && ruta.endsWith("/insights")) return respuesta({ data: [{ date_start: "2026-09-30", spend: "3" }] });
  if (/^\d+$/.test(id) && metodo === "POST") {
    if (campanasMeta[id]) campanasMeta[id] = { ...campanasMeta[id], status: cuerpo.status, effective_status: cuerpo.status };
    return respuesta({ success: true });
  }
  if (/^\d+$/.test(id) && metodo === "DELETE") return respuesta({ success: true });
  return respuesta({ error: { message: `ruta no prevista: ${ruta}`, code: 100 } }, 400);
}

async function sembrar({ permisos = ["pages_show_list", "ads_read", "ads_management"] } = {}) {
  const s = db.sqlite;
  for (const id of [JEFE, EDITOR, COLAB, OTRA]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(EDITOR, JEFE, "editor", "Ana", "#123456");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, clientes) values (?,?,?,?,?,?)").run(COLAB, JEFE, "editor", "Colab", "#654321", '["c2"]');
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#abcdef");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Café Luna");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JEFE, "Dcasa");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c9", OTRA, "Ajeno");
  s.prepare("insert into integracion_meta (id, owner_id, nombre, token_cifrado, origen, permisos) values (?,?,?,?,?,?)")
    .run(JEFE, JEFE, "Juan", await cifrarMeta(env, "token-persona"), "https://calendarios.test", JSON.stringify(permisos));
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id) values (?,?,?,?,?)").run("fb1", JEFE, "facebook", "PAGINA1", "c1");
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id) values (?,?,?,?,?)").run("ig1", JEFE, "instagram", "IG1", "c1");
}

const pedir = (quien, ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api/anuncios${ruta}`, {
    ...opciones,
    headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json", ...(opciones.headers ?? {}) },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);

/** Sincroniza y asigna act_111 a c1, como haría el administrador. */
async function conCuenta() {
  expect((await pedir(JEFE, "/cuentas/sincronizar", { method: "POST" })).status).toBe(200);
  expect((await pedir(JEFE, `/cuentas/${JEFE}:act_111`, { method: "PUT", body: { clientId: "c1" } })).status).toBe(200);
  llamadas.length = 0;
}

// La forma DE ANTES (un presupuesto, un público, un anuncio): sigue valiendo. La de varios, más abajo.
const { conjuntos: _c, anuncios: _a, ...vacio } = borradorVacio("2026-10-01");
const borrador = (cambios = {}) => ({
  ...vacio,
  publico: { paises: ["PA"], ciudades: [], edadMin: 18, edadMax: 65, sexo: "todos" },
  nombre: "Octubre · Tráfico",
  presupuesto: { tipo: "diario", monto: "10" },
  anuncio: { medio: { clave: "clientes/c1/estudio/foto.png", tipo: "imagen", hash: "HASH123" }, texto: "Ven a probar", titulo: "2x1", enlace: "https://cafe.pa", boton: "LEARN_MORE" },
  ...cambios,
});

let contadores = {};

beforeEach(async () => {
  contadores = {};
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-01T15:00:00.000Z"));
  db = d1EnMemoria();
  env = { DB: db, MEDIA: r2(), META_APP_ID: "app", META_APP_SECRET: SECRETO, ASSETS: { fetch: async () => new Response("") } };
  llamadas = [];
  campanasMeta = {
    800: { id: "800", name: "Septiembre", status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_TRAFFIC", daily_budget: "500", account_id: "111" },
  };
  videoListo = false;
  vi.stubGlobal("fetch", vi.fn(meta));
  await sembrar();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cuentas publicitarias", () => {
  it("se leen de /me/adaccounts con el token de la persona y se asignan a un cliente", async () => {
    await pedir(JEFE, "/cuentas/sincronizar", { method: "POST" });
    expect(llamadas[0]).toMatchObject({ ruta: "/me/adaccounts", params: { access_token: "token-persona" } });
    const antes = await (await pedir(JEFE, "/estado")).json();
    expect(antes.cuentas.map((c) => c.externoId)).toEqual(["act_111", "act_222"]);
    expect(antes.faltan).toEqual([]);

    await pedir(JEFE, `/cuentas/${JEFE}:act_111`, { method: "PUT", body: { clientId: "c1" } });
    // Releer conserva la asignación.
    await pedir(JEFE, "/cuentas/sincronizar", { method: "POST" });
    const despues = await (await pedir(JEFE, "/estado")).json();
    expect(despues.cuentas.find((c) => c.externoId === "act_111")).toMatchObject({ clientId: "c1", moneda: "USD", minimoDiario: 100 });
  });

  it("una cuenta por cliente: asignar otra deja libre la anterior", async () => {
    await conCuenta();
    await pedir(JEFE, `/cuentas/${JEFE}:act_222`, { method: "PUT", body: { clientId: "c1" } });
    const { cuentas } = await (await pedir(JEFE, "/estado")).json();
    expect(cuentas.find((c) => c.externoId === "act_111").clientId).toBeNull();
    expect(cuentas.find((c) => c.externoId === "act_222").clientId).toBe("c1");
  });

  it("releerlas es del administrador", async () => {
    expect((await pedir(EDITOR, "/cuentas/sincronizar", { method: "POST" })).status).toBe(403);
  });

  it("sin los permisos de anuncios lo dice, y no llama a Meta", async () => {
    db.sqlite.prepare("update integracion_meta set permisos = ?").run(JSON.stringify(["pages_show_list"]));
    const estado = await (await pedir(JEFE, "/estado")).json();
    expect(estado.faltan).toEqual(["ads_read", "ads_management"]);
    const res = await pedir(JEFE, "/cuentas/sincronizar", { method: "POST" });
    expect(res.status).toBe(409);
    expect((await res.json()).faltan).toEqual(["ads_read", "ads_management"]);
    expect(llamadas).toHaveLength(0);
  });

  it("otro espacio no ve las cuentas, y un colaborador sólo las de sus clientes", async () => {
    await conCuenta();
    expect((await (await pedir(OTRA, "/estado")).json()).cuentas).toEqual([]);
    expect((await (await pedir(COLAB, "/estado")).json()).cuentas).toEqual([]);
  });
});

describe("campañas y estadísticas", () => {
  it("la lista trae estado, objetivo, presupuesto en unidades de la moneda y las cifras del rango", async () => {
    await conCuenta();
    const res = await pedir(JEFE, "/clientes/c1/campanas?rango=7");
    expect(res.status).toBe(200);
    const { campanas, periodo, cuenta } = await res.json();
    expect(cuenta.moneda).toBe("USD");
    expect(periodo).toEqual({ desde: "2026-09-24", hasta: "2026-09-30" });
    expect(campanas[0]).toMatchObject({ id: "800", estado: "ACTIVE", objetivo: "OUTCOME_TRAFFIC", presupuesto: { diario: 5, total: null } });
    expect(campanas[0].insights.spend).toBe("12.50");
    expect(llamadas[0].params.fields).toContain("insights.date_preset(last_7d){");
  });

  it("las estadísticas de la cuenta: total y día a día, dos llamadas (el alcance no se suma)", async () => {
    await conCuenta();
    const r = await (await pedir(JEFE, "/clientes/c1/estadisticas?rango=30")).json();
    expect(r.total.spend).toBe("12.5");
    expect(r.dias).toHaveLength(2);
    expect(llamadas.filter((l) => l.ruta === "/act_111/insights")).toHaveLength(2);
  });

  it("el detalle de una campaña: conjuntos, anuncios (miniatura por el proxy) y día a día", async () => {
    await conCuenta();
    const d = await (await pedir(JEFE, "/clientes/c1/campanas/800?rango=30")).json();
    expect(d.conjuntos[0]).toMatchObject({ id: "901", presupuesto: { diario: 10 } });
    expect(d.anuncios[0].miniatura).toMatch(/^\/api\/metricas\/miniatura\?u=/);
    expect(d.dias).toHaveLength(1);
  });

  it("una campaña de OTRA cuenta publicitaria no existe para este cliente", async () => {
    await conCuenta();
    campanasMeta["850"] = { id: "850", name: "Ajena", status: "PAUSED", account_id: "999" };
    expect((await pedir(JEFE, "/clientes/c1/campanas/850")).status).toBe(404);
    expect((await pedir(JEFE, "/clientes/c1/campanas/850/pausar", { method: "POST" })).status).toBe(404);
  });

  it("un cliente sin cuenta asignada lo dice", async () => {
    await conCuenta();
    const res = await pedir(JEFE, "/clientes/c2/campanas");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/cuenta publicitaria/);
  });

  it("un cliente de otro espacio, o de otro colaborador, no existe", async () => {
    await conCuenta();
    expect((await pedir(OTRA, "/clientes/c1/campanas")).status).toBe(404);
    expect((await pedir(COLAB, "/clientes/c1/campanas")).status).toBe(404);
    expect((await pedir(JEFE, "/clientes/c9/campanas")).status).toBe(404);
  });
});

describe("crear: todo en pausa", () => {
  it("campaña → conjunto → creativo → anuncio, las cuatro con status PAUSED y los campos obligatorios", async () => {
    await conCuenta();
    const res = await pedir(EDITOR, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: "900", estado: "PAUSED" });

    const posts = llamadas.filter((l) => l.metodo === "POST");
    expect(posts.map((l) => l.ruta)).toEqual(["/act_111/campaigns", "/act_111/adsets", "/act_111/adcreatives", "/act_111/ads"]);
    for (const l of posts.filter((x) => x.ruta !== "/act_111/adcreatives")) expect(l.cuerpo.status).toBe("PAUSED");
    expect(posts[0].cuerpo).toMatchObject({ objective: "OUTCOME_TRAFFIC", special_ad_categories: "[]", is_adset_budget_sharing_enabled: "false" });
    expect(posts[1].cuerpo).toMatchObject({ campaign_id: "900", daily_budget: "1000", bid_strategy: "LOWEST_COST_WITHOUT_CAP" });
    expect(JSON.parse(posts[1].cuerpo.targeting).targeting_automation).toEqual({ advantage_audience: 0 });
    expect(JSON.parse(posts[2].cuerpo.object_story_spec)).toMatchObject({ page_id: "PAGINA1", instagram_user_id: "IG1" });
    expect(posts[3].cuerpo).toMatchObject({ adset_id: "901", creative: '{"creative_id":"902"}' });
    // El token va en el cuerpo, nunca en la dirección.
    for (const l of posts) expect(l.params.access_token).toBeUndefined();
  });

  it("queda apuntado quién la creó, cuándo y para qué cliente", async () => {
    await conCuenta();
    await pedir(EDITOR, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    const fila = db.sqlite.prepare("select * from campanas_anuncios").get();
    expect(fila).toMatchObject({ owner_id: JEFE, client_id: "c1", campana_id: "900", anuncio_id: "903", estado: "PAUSED", creado_por: EDITOR, creado_nombre: "Ana" });
    const h = await (await pedir(JEFE, "/clientes/c1/historial")).json();
    expect(h[0]).toMatchObject({ accion: "crear", nombre: "Ana", campanaId: "900" });
    const lista = await (await pedir(JEFE, "/clientes/c1/campanas")).json();
    expect(lista.campanas.find((c) => c.id === "900").desdeApp).toMatchObject({ creadoPor: "Ana" });
  });

  it("un borrador que no valida no llega a Meta: 400 con los errores", async () => {
    await conCuenta();
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador({ nombre: "" }) } });
    expect(res.status).toBe(400);
    expect((await res.json()).errores[0].campo).toBe("nombre");
    expect(llamadas).toHaveLength(0);
  });

  it("sin página de Facebook asignada no se puede: los anuncios salen a nombre de una página", async () => {
    await conCuenta();
    db.sqlite.prepare("delete from cuentas_sociales where red = 'facebook'").run();
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(409);
    expect(llamadas).toHaveLength(0);
  });

  it("si Meta falla a medias, se borra la campaña creada y no queda fila", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => (String(e).includes("/adcreatives")
      ? respuesta({ error: { message: "Invalid parameter", code: 100, error_user_title: "Enlace no válido", error_user_msg: "El enlace no funciona." } }, 400)
      : original(e, i))));
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Enlace no válido/);
    expect(llamadas.some((l) => l.metodo === "DELETE" && l.ruta === "/900")).toBe(true);
    expect(db.sqlite.prepare("select count(*) as n from campanas_anuncios").get().n).toBe(0);
  });
});

describe("activar: sólo el administrador, y confirmando", () => {
  async function creada() {
    await conCuenta();
    await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    llamadas.length = 0;
  }

  it("un editor recibe 403 y no se toca Meta", async () => {
    await creada();
    const res = await pedir(EDITOR, "/clientes/c1/campanas/900/activar", { method: "POST", body: { confirmado: true } });
    expect(res.status).toBe(403);
    expect(llamadas).toHaveLength(0);
  });

  it("sin `confirmado: true` es 409 con el presupuesto y las fechas para el diálogo, y nada cambia", async () => {
    await creada();
    for (const body of [{}, { confirmado: "true" }, { confirmado: 1 }]) {
      const res = await pedir(JEFE, "/clientes/c1/campanas/900/activar", { method: "POST", body });
      expect(res.status).toBe(409);
      const r = await res.json();
      expect(r.confirmar.resumen).toMatch(/10,00.*al día/);
      expect(r.confirmar.resumen).toMatch(/15 oct/);
    }
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
    expect(campanasMeta["900"].status).toBe("PAUSED");
  });

  it("con confirmación enciende anuncio, conjunto y, la última, la campaña; y lo apunta", async () => {
    await creada();
    const res = await pedir(JEFE, "/clientes/c1/campanas/900/activar", { method: "POST", body: { confirmado: true } });
    expect(res.status).toBe(200);
    const posts = llamadas.filter((l) => l.metodo === "POST");
    expect(posts.map((l) => [l.ruta, l.cuerpo.status])).toEqual([["/903", "ACTIVE"], ["/901", "ACTIVE"], ["/900", "ACTIVE"]]);
    expect(db.sqlite.prepare("select estado, activada_por from campanas_anuncios").get()).toEqual({ estado: "ACTIVE", activada_por: "Juan" });
    const h = await (await pedir(JEFE, "/clientes/c1/historial")).json();
    expect(h.map((x) => x.accion)).toEqual(["activar", "crear"]);
  });

  it("una campaña creada fuera de la app sólo enciende la campaña", async () => {
    await conCuenta();
    campanasMeta["800"].status = "PAUSED";
    await pedir(JEFE, "/clientes/c1/campanas/800/activar", { method: "POST", body: { confirmado: true } });
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => l.ruta)).toEqual(["/800"]);
  });
});

describe("pausar: cualquiera que pueda escribir", () => {
  it("un editor pausa, sólo la campaña, y queda apuntado", async () => {
    await conCuenta();
    const res = await pedir(EDITOR, "/clientes/c1/campanas/800/pausar", { method: "POST" });
    expect(res.status).toBe(200);
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => [l.ruta, l.cuerpo.status])).toEqual([["/800", "PAUSED"]]);
    const h = await (await pedir(JEFE, "/clientes/c1/historial")).json();
    expect(h[0]).toMatchObject({ accion: "pausar", nombre: "Ana" });
  });

  it("alguien de sólo lectura, no", async () => {
    await conCuenta();
    db.sqlite.prepare("update memberships set solo_lectura = 1 where user_id = ?").run(EDITOR);
    expect((await pedir(EDITOR, "/clientes/c1/campanas/800/pausar", { method: "POST" })).status).toBe(403);
  });
});

describe("los medios del anuncio", () => {
  it("lista lo del Estudio y lo de las publicaciones del cliente, con el texto de la publicación", async () => {
    db.sqlite.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime) values (?,?,?,?,?,?)")
      .run("a1", JEFE, "c1", "clientes/c1/estudio/foto.png", "imagen", "image/png");
    db.sqlite.prepare("insert into calendars (id, client_id, owner_id, month, year, days) values (?,?,?,?,?,?)")
      .run("cal1", "c1", JEFE, 9, 2026, JSON.stringify([{ date: "2026-10-03", posts: [{ id: "p1", idea: "Reel del latte", descripcion: "El mejor latte", medios: [{ src: "/api/media/clientes/c1/posts/reel.mp4", tipo: "video" }] }] }]));
    const lista = await (await pedir(JEFE, "/clientes/c1/medios")).json();
    // Primero lo del calendario (Anuncios → Crear lo separa en «sin publicar» y «publicadas»), después la galería.
    expect(lista.map((m) => [m.origen, m.tipo, m.clave])).toEqual([
      ["publicacion", "video", "clientes/c1/posts/reel.mp4"],
      ["estudio", "imagen", "clientes/c1/estudio/foto.png"],
    ]);
    expect(lista[0]).toMatchObject({ texto: "El mejor latte", publicada: false, postId: "p1" });
  });

  it("un mes con más de 120 piezas no deja fuera las sueltas de la galería (Anuncios → Crear)", async () => {
    db.sqlite.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime) values (?,?,?,?,?,?)")
      .run("a1", JEFE, "c1", "clientes/c1/estudio/suelta.png", "imagen", "image/png");
    db.sqlite.prepare("insert into calendars (id, client_id, owner_id, month, year, days) values (?,?,?,?,?,?)")
      .run("cal1", "c1", JEFE, 9, 2026, JSON.stringify([{ date: "2026-10-03", posts: Array.from({ length: 150 }, (_, i) => ({ id: `p${i}`, image: `/api/media/clientes/c1/posts/${i}.png` })) }]));
    const lista = await (await pedir(JEFE, "/clientes/c1/medios")).json();
    expect(lista).toHaveLength(121);
    expect(lista.at(-1)).toMatchObject({ origen: "estudio", archivoId: "a1", clave: "clientes/c1/estudio/suelta.png" });
  });

  it("una imagen sube a /adimages por partes y devuelve el hash", async () => {
    await conCuenta();
    const res = await pedir(JEFE, "/clientes/c1/medio", { method: "POST", body: { clave: "clientes/c1/estudio/foto.png" } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ tipo: "imagen", hash: "HASH123", listo: true });
    expect(llamadas[0]).toMatchObject({ ruta: "/act_111/adimages", cuerpo: { access_token: "token-persona", filename: "<archivo image/png>" } });
  });

  it("un video lo descarga Meta de una dirección firmada; se espera a que esté listo", async () => {
    await conCuenta();
    const r = await (await pedir(JEFE, "/clientes/c1/medio", { method: "POST", body: { clave: "/api/media/clientes/c1/posts/reel.mp4" } })).json();
    expect(r).toMatchObject({ tipo: "video", videoId: "7001", listo: false });
    expect(llamadas[0].host).toBe("graph-video.facebook.com");
    expect(llamadas[0].cuerpo.file_url).toMatch(/^https:\/\/calendarios\.test\/api\/medio-publico\/.+\/reel\.mp4$/);
    expect((await (await pedir(JEFE, "/clientes/c1/video/7001")).json()).listo).toBe(false);
    videoListo = true;
    expect(await (await pedir(JEFE, "/clientes/c1/video/7001")).json()).toMatchObject({ listo: true, miniatura: "https://scontent.fbcdn.net/t.jpg" });
  });

  it("con video, crear no sale hasta que Meta lo procesó; luego va como video_data", async () => {
    await conCuenta();
    const b = borrador();
    b.anuncio.medio = { clave: "clientes/c1/posts/reel.mp4", tipo: "video", videoId: "7001", listo: true };
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: b } })).status).toBe(409);
    videoListo = true;
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: b } })).status).toBe(201);
    const creativo = llamadas.find((l) => l.ruta === "/act_111/adcreatives");
    expect(JSON.parse(creativo.cuerpo.object_story_spec).video_data).toMatchObject({ video_id: "7001", image_url: "https://scontent.fbcdn.net/t.jpg" });
  });

  it("un archivo de otro cliente, o que no es imagen ni video, no se sube", async () => {
    await conCuenta();
    expect((await pedir(JEFE, "/clientes/c1/medio", { method: "POST", body: { clave: "clientes/c2/posts/x.png" } })).status).toBe(403);
    expect((await pedir(JEFE, "/clientes/c1/medio", { method: "POST", body: { clave: "clientes/c1/../c2/x.png" } })).status).toBe(403);
    expect((await pedir(JEFE, "/clientes/c1/medio", { method: "POST", body: { clave: "clientes/c1/posts/doc.pdf" } })).status).toBe(415);
    expect(llamadas).toHaveLength(0);
  });
});

describe("público y píxel", () => {
  it("las ciudades se buscan en Meta con el país", async () => {
    await conCuenta();
    const r = await (await pedir(JEFE, "/clientes/c1/ciudades?q=David&pais=PA")).json();
    expect(r).toEqual([{ key: "2510", nombre: "David", region: "Chiriquí", pais: "PA" }]);
    expect(llamadas[0].params).toMatchObject({ type: "adgeolocation", q: "David", country_code: "PA", location_types: '["city"]' });
  });

  it("los píxeles de la cuenta", async () => {
    await conCuenta();
    expect(await (await pedir(JEFE, "/clientes/c1/pixeles")).json()).toEqual([{ id: "555", nombre: "Píxel web" }]);
  });
});

describe("«Conceder permisos de anuncios»", () => {
  const conectar = (quien, extra = "") =>
    worker.fetch(new Request(`https://calendarios.test/api/redes/meta/conectar${extra}`, { headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}` } }), env);

  it("abre el mismo OAuth con ads_read y ads_management además de los de siempre", async () => {
    const res = await conectar(JEFE, "?para=anuncios");
    expect(res.status).toBe(302);
    const scope = new URL(res.headers.get("Location")).searchParams.get("scope").split(",");
    expect(scope).toEqual(expect.arrayContaining(["ads_read", "ads_management", "pages_show_list"]));
  });

  it("«Conectar Meta» a secas sigue sin pedirlos", async () => {
    const scope = new URL((await conectar(JEFE)).headers.get("Location")).searchParams.get("scope");
    expect(scope).not.toMatch(/ads_/);
  });

  it("con el inicio de sesión para empresas usa SU configuración, y sin ella lo dice", async () => {
    env.META_CONFIG_ID = "cfg-base";
    expect((await conectar(JEFE, "?para=anuncios")).status).toBe(503);
    env.META_CONFIG_ID_ANUNCIOS = "cfg-anuncios";
    const u = new URL((await conectar(JEFE, "?para=anuncios")).headers.get("Location"));
    expect(u.searchParams.get("config_id")).toBe("cfg-anuncios");
    expect(new URL((await conectar(JEFE)).headers.get("Location")).searchParams.get("config_id")).toBe("cfg-base");
  });

  it("es del administrador", async () => {
    expect((await conectar(EDITOR, "?para=anuncios")).status).toBe(403);
  });
});

describe("una campaña con varios públicos y anuncios, a WhatsApp", () => {
  const img = { clave: "clientes/c1/estudio/foto.png", tipo: "imagen", hash: "HASH123" };
  const publico = { paises: ["PA"], ciudades: [], edadMin: 18, edadMax: 65, sexo: "todos", intereses: [], similares: [] };
  const campana = () => ({
    ...borradorVacio("2026-10-01"),
    nombre: "Sofá · Ventas", objetivo: "OUTCOME_SALES", destino: "whatsapp", whatsapp: "+507 6123-4567",
    conjuntos: [
      { nombre: "Intereses", tipo: "intereses", presupuesto: { tipo: "diario", monto: "5" }, publico: { ...publico, intereses: [{ id: "6003139266461", nombre: "Muebles" }] } },
      { nombre: "Advantage+", tipo: "advantage", presupuesto: { tipo: "diario", monto: "5" }, publico },
    ],
    anuncios: [
      { nombre: "Foto", formato: "unico", medio: img, texto: "Tu sofá nuevo", titulo: "Desde $400", tarjetas: [] },
      { nombre: "Carrusel", formato: "carrusel", texto: "Escoge", tarjetas: [{ medio: img, titulo: "Gris" }, { medio: img, titulo: "Azul" }] },
    ],
  });

  it("crea 2 conjuntos, 2 creativos y 4 anuncios, todo en pausa, y guarda todos los ids", async () => {
    await conCuenta();
    const res = await pedir(EDITOR, "/clientes/c1/campanas", { method: "POST", body: { borrador: campana() } });
    expect(res.status).toBe(201);
    const posts = llamadas.filter((l) => l.metodo === "POST");
    expect(posts.map((l) => l.ruta)).toEqual([
      "/act_111/campaigns", "/act_111/adsets", "/act_111/adsets", "/act_111/adcreatives", "/act_111/adcreatives",
      "/act_111/ads", "/act_111/ads", "/act_111/ads", "/act_111/ads",
    ]);
    for (const l of posts.filter((x) => x.ruta !== "/act_111/adcreatives")) expect(l.cuerpo.status).toBe("PAUSED");
    expect(posts[1].cuerpo).toMatchObject({ optimization_goal: "CONVERSATIONS", destination_type: "WHATSAPP", promoted_object: '{"page_id":"PAGINA1","whatsapp_phone_number":"50761234567"}' });
    expect(JSON.parse(posts[2].cuerpo.targeting).targeting_automation).toEqual({ advantage_audience: 1 });
    expect(posts.slice(5).map((l) => [l.cuerpo.adset_id, JSON.parse(l.cuerpo.creative).creative_id, l.cuerpo.name])).toEqual([
      ["901", "902", "Sofá · Ventas · Intereses · Foto"], ["901", "9022", "Sofá · Ventas · Intereses · Carrusel"],
      ["9012", "902", "Sofá · Ventas · Advantage+ · Foto"], ["9012", "9022", "Sofá · Ventas · Advantage+ · Carrusel"],
    ]);
    const fila = db.sqlite.prepare("select ids, presupuesto from campanas_anuncios").get();
    expect(JSON.parse(fila.ids)).toEqual({ conjuntos: ["901", "9012"], creativos: ["902", "9022"], anuncios: ["903", "9032", "9033", "9034"] });
    expect(JSON.parse(fila.presupuesto)).toMatchObject({ tipo: "diario", monto: 10, diario: 10 });

    // Activar enciende los cuatro anuncios, los dos conjuntos y la campaña la última.
    llamadas.length = 0;
    expect((await pedir(JEFE, "/clientes/c1/campanas/900/activar", { method: "POST", body: { confirmado: true } })).status).toBe(200);
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => l.ruta)).toEqual(["/903", "/9032", "/9033", "/9034", "/901", "/9012", "/900"]);
  });

  it("intereses, públicos de la cuenta y un similar nuevo", async () => {
    await conCuenta();
    const i = await (await pedir(EDITOR, "/clientes/c1/intereses?q=muebles")).json();
    expect(i).toEqual([{ id: "6003139266461", nombre: "Muebles", tamano: 90000000, ruta: "Intereses › Hogar › Muebles" }]);
    expect(llamadas.at(-1).params).toMatchObject({ type: "adinterest", q: "muebles", locale: "es_LA" });
    const p = await (await pedir(EDITOR, "/clientes/c1/publicos")).json();
    expect(p.map((x) => [x.id, x.similar])).toEqual([["6100", false], ["6200", true]]);
    const r = await pedir(EDITOR, "/clientes/c1/similares", { method: "POST", body: { origenId: "6100", pais: "PA", porcentaje: 1 } });
    expect(r.status).toBe(201);
    const crear = llamadas.find((l) => l.metodo === "POST" && l.ruta === "/act_111/customaudiences");
    expect(crear.cuerpo).toMatchObject({ subtype: "LOOKALIKE", origin_audience_id: "6100", lookalike_spec: '{"country":"PA","ratio":0.01}' });
    // Un público que no es de la cuenta, no.
    expect((await pedir(EDITOR, "/clientes/c1/similares", { method: "POST", body: { origenId: "999" } })).status).toBe(404);
  });
});

describe("el diagnóstico de las campañas activas", () => {
  // Desde la revisión 3Q (worker/lib/revision3q.js) se lee la cuenta POR NIVEL (/act_…/insights con `level`, una
  // ventana por llamada) y no campaña a campaña: lo de abajo contesta como esa lectura.
  const ins = (gasto, res, extra = {}) => ({ spend: String(gasto), impressions: "4000", reach: "2000", ctr: "2", clicks: "80", actions: [{ action_type: "link_click", value: String(res) }], ...extra });
  // La campaña 800 (activa, de tráfico): un conjunto que funciona (901) y uno caro (9012); un anuncio cansado (9031) en el que funciona.
  async function conDiagnostico() {
    await conCuenta();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, init = {}) => {
      const u = new URL(String(e));
      const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
      const de7 = u.searchParams.get("date_preset") === "last_7d";
      const nivel = u.searchParams.get("level");
      const metodo = init.method ?? "GET";
      if (metodo === "GET" && (ruta === "/act_111/adsets" || ruta === "/act_111/ads" || (ruta === "/act_111/insights" && nivel))) {
        llamadas.push({ metodo, ruta, params: Object.fromEntries(u.searchParams), cuerpo: {} });
        if (ruta === "/act_111/adsets") {
          return respuesta({ data: [
            { id: "901", name: "Intereses", campaign_id: "800", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000" },
            { id: "9012", name: "Abierto", campaign_id: "800", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000" },
          ] });
        }
        if (ruta === "/act_111/ads") return respuesta({ data: [{ id: "9031", name: "Reel", campaign_id: "800", adset_id: "901", status: "ACTIVE", effective_status: "ACTIVE" }] });
        if (nivel === "campaign") return respuesta({ data: [{ campaign_id: "800", ...(de7 ? ins(35, 14) : ins(120, 70)) }] });
        if (nivel === "adset") {
          return respuesta({ data: [
            { campaign_id: "800", adset_id: "901", ...(de7 ? ins(15, 12, { frequency: "1.4" }) : ins(60, 40)) },
            // Abierto va mal el MES entero (6 $ por clic, el triple de lo aceptable) y la semana también: se apaga.
            { campaign_id: "800", adset_id: "9012", ...(de7 ? ins(20, 2) : ins(60, 10)) },
          ] });
        }
        return respuesta({ data: [{ campaign_id: "800", adset_id: "901", ad_id: "9031", ...(de7 ? ins(10, 8, { frequency: "3.6" }) : ins(40, 30)) }] });
      }
      if (ruta === "/9012" && metodo === "GET") return respuesta({ id: "9012", name: "Abierto", account_id: "111", daily_budget: "1000" });
      if (ruta === "/7777" && metodo === "GET") return respuesta({ id: "7777", name: "Ajeno", account_id: "999", daily_budget: "1000" });
      return original(e, init);
    }));
  }

  it("dice qué apagar y qué escalar, sin tocar nada; el anuncio cansado de un conjunto que va bien no se toca", async () => {
    await conDiagnostico();
    const res = await pedir(EDITOR, "/clientes/c1/diagnostico", { method: "POST", body: { costoMax: 2 } });
    expect(res.status).toBe(200);
    const d = await res.json();
    // Antes salía también «renovar» el Reel (frecuencia 3,6): con la revisión 3Q, su conjunto (Intereses) va bien y
    // por el efecto desglose sus anuncios no se tocan.
    expect(d.hallazgos.map((h) => [h.accion, h.nombre])).toEqual([["apagar", "Abierto"], ["escalar", "Intereses"]]);
    expect(d.hallazgos.find((h) => h.accion === "escalar").sugerencia).toEqual({ diarioActual: 10, diarioNuevo: 12 });
    expect(d.revision.campanas[0].anuncios[0].veredicto).toMatchObject({ id: "sano", desglose: true });
    expect(d.moneda).toBe("USD");
    // Sólo lecturas: las tres listas, nueve de /insights (tres niveles × 30, 14 y 7 días) y las dos series diarias (por
    // campaña y por anuncio: src/lib/alertas3q.js), las tenga la cuenta que tenga.
    expect(llamadas.filter((l) => l.metodo !== "GET")).toHaveLength(0);
    expect(llamadas).toHaveLength(14);
  });

  it("pausar un conjunto de la cuenta, sí; uno de otra cuenta, no existe", async () => {
    await conDiagnostico();
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/pausar", { method: "POST" })).status).toBe(200);
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => [l.ruta, l.cuerpo.status])).toEqual([["/9012", "PAUSED"]]);
    expect((await pedir(EDITOR, "/clientes/c1/objetos/7777/pausar", { method: "POST" })).status).toBe(404);
  });

  it("encender un conjunto: sólo el administrador, y confirmando con lo que va a gastar", async () => {
    await conDiagnostico();
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(403);
    const sin = await pedir(JEFE, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset" } });
    expect(sin.status).toBe(409);
    expect((await sin.json()).confirmar.resumen).toMatch(/10,00/);
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
    expect((await pedir(JEFE, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(200);
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => [l.ruta, l.cuerpo.status])).toEqual([["/9012", "ACTIVE"]]);
    expect((await pedir(JEFE, "/clientes/c1/objetos/7777/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(404);
  });

  it("subir el presupuesto: sólo el administrador, y confirmando", async () => {
    await conDiagnostico();
    expect((await pedir(EDITOR, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 12, confirmado: true } })).status).toBe(403);
    const sin = await pedir(JEFE, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 12 } });
    expect(sin.status).toBe(409);
    expect((await sin.json()).confirmar.resumen).toMatch(/De 10,00.*a 12,00.*al día/);
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 12, confirmado: true } })).status).toBe(200);
    expect(llamadas.filter((l) => l.metodo === "POST").map((l) => [l.ruta, l.cuerpo.daily_budget])).toEqual([["/9012", "1200"]]);
    const h = await (await pedir(JEFE, "/clientes/c1/historial")).json();
    expect(h[0]).toMatchObject({ accion: "presupuesto" });
    // El historial guarda los NÚMEROS de antes y después: con ellos el plan para crecer propone volver atrás.
    const detalle = JSON.parse(db.sqlite.prepare("select detalle from historial_anuncios where accion = 'presupuesto' order by created_at desc limit 1").get().detalle);
    expect(detalle).toMatchObject({ antes: 10, despues: 12 });
  });

  it("un cambio de presupuesto de más del 20 % avisa de que reinicia el aprendizaje", async () => {
    await conDiagnostico();
    const poco = await (await pedir(JEFE, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 11 } })).json();
    expect(poco.confirmar).toMatchObject({ aprendizaje: false });
    expect(poco.confirmar.resumen).not.toMatch(/aprendizaje/);
    const mucho = await (await pedir(JEFE, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 15 } })).json();
    expect(mucho.confirmar).toMatchObject({ aprendizaje: true });
    expect(mucho.confirmar.resumen).toMatch(/fase de aprendizaje/);
  });

  it("puede lanzar: el administrador se lo da a un editor en Equipo; nunca a alguien de sólo lectura", async () => {
    await conDiagnostico();
    const equipo = (quien, ruta, body) => worker.fetch(new Request(`https://calendarios.test/api/equipo${ruta}`, {
      method: "PUT", headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), env);
    // El editor no puede dárselo a sí mismo, y sin el permiso no enciende.
    expect((await equipo(EDITOR, `/miembro/${EDITOR}/lanzar`, { puede: true })).status).toBe(403);
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(403);
    // Al administrador no hace falta dárselo; el cuerpo tiene que ser un booleano.
    expect((await equipo(JEFE, `/miembro/${JEFE}/lanzar`, { puede: true })).status).toBe(400);
    expect((await equipo(JEFE, `/miembro/${EDITOR}/lanzar`, { puede: "sí" })).status).toBe(400);

    const dado = await equipo(JEFE, `/miembro/${EDITOR}/lanzar`, { puede: true });
    expect(dado.status).toBe(200);
    expect(await dado.json()).toMatchObject({ userId: EDITOR, puedeLanzar: true });
    const yo = await (await worker.fetch(new Request("https://calendarios.test/api/yo", { headers: { Cookie: `${COOKIE}=${TESTIGO[EDITOR]}` } }), env)).json();
    expect(yo.usuario.puedeLanzar).toBe(true);
    // Con el permiso, enciende y cambia el presupuesto; también confirmando.
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset" } })).status).toBe(409);
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(200);
    expect((await pedir(EDITOR, "/clientes/c1/conjuntos/9012/presupuesto", { method: "POST", body: { diario: 12, confirmado: true } })).status).toBe(200);

    // De sólo lectura: el permiso guardado no cuenta, y no se le puede volver a dar.
    db.sqlite.prepare("update memberships set solo_lectura = 1 where user_id = ?").run(EDITOR);
    expect((await pedir(EDITOR, "/clientes/c1/objetos/9012/activar", { method: "POST", body: { nivel: "adset", confirmado: true } })).status).toBe(403);
    expect((await equipo(JEFE, `/miembro/${EDITOR}/lanzar`, { puede: true })).status).toBe(400);
    expect((await equipo(JEFE, `/miembro/${EDITOR}/lanzar`, { puede: false })).status).toBe(200);
  });
});

describe("las columnas de Anuncios → Campañas: conjuntos y métricas propias", () => {
  it("una métrica con fórmula se valida en el servidor; un conjunto sólo usa columnas que existen", async () => {
    const mal = await pedir(EDITOR, "/columnas", { method: "POST", body: { tipo: "metrica", nombre: "Rota", formula: "[Importe gastado] ÷ [Ventas mágicas]" } });
    expect(mal.status).toBe(400);
    expect((await mal.json()).error).toMatch(/Ventas mágicas/);
    const m = await pedir(EDITOR, "/columnas", { method: "POST", body: { tipo: "metrica", nombre: "Costo por venta real", formula: "[Importe gastado] ÷ ([Conversaciones iniciadas] × [Tasa de cierre])", formato: "dinero", umbral: "20" } });
    expect(m.status).toBe(201);
    const metrica = await m.json();
    expect(metrica).toMatchObject({ tipo: "metrica", formato: "dinero", mejor: "menos", umbral: 20, soloYo: false });
    const c = await pedir(EDITOR, "/columnas", { method: "POST", body: { tipo: "conjunto", nombre: "Dueña", columnas: ["tresq", `m:${metrica.id}`, "inventada", "gasto", "gasto"] } });
    expect(c.status).toBe(201);
    expect((await c.json()).columnas).toEqual(["tresq", `m:${metrica.id}`, "gasto"]);
    // Lo de la agencia lo ve todo el espacio; en otro espacio no existe.
    expect((await (await pedir(JEFE, "/columnas")).json()).conjuntos.map((x) => x.nombre)).toEqual(["Dueña"]);
    expect((await (await pedir(OTRA, "/columnas")).json()).conjuntos).toEqual([]);
  });

  it("«sólo para mí» no lo ve nadie más, ni lo puede borrar", async () => {
    const r = await pedir(EDITOR, "/columnas", { method: "POST", body: { tipo: "conjunto", nombre: "Mío", columnas: ["gasto"], soloYo: true } });
    const mio = await r.json();
    expect(mio).toMatchObject({ soloYo: true, mia: true });
    expect((await (await pedir(JEFE, "/columnas")).json()).conjuntos).toEqual([]);
    expect((await pedir(JEFE, `/columnas/${mio.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await pedir(EDITOR, `/columnas/${mio.id}`, { method: "PUT", body: { nombre: "Mío", columnas: ["gasto", "cpm"] } })).status).toBe(200);
    expect((await (await pedir(EDITOR, "/columnas")).json()).conjuntos[0].columnas).toEqual(["gasto", "cpm"]);
    expect((await pedir(EDITOR, `/columnas/${mio.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await (await pedir(EDITOR, "/columnas")).json()).conjuntos).toEqual([]);
  });
});

describe("los borradores de campaña (Anuncios → Crear)", () => {
  const borrador = () => ({ ...borradorVacio("2026-12-08"), nombre: "Diciembre · Ventas · Cuna" });

  it("se guardan sin validar y sin Meta, los ve el equipo, se siguen y se borran", async () => {
    // Sin cuenta asignada y sin conexión a Meta: el borrador vive en D1.
    const vacio = await pedir(EDITOR, "/clientes/c1/borradores", { method: "POST", body: {} });
    expect(vacio.status).toBe(400);
    const r = await pedir(EDITOR, "/clientes/c1/borradores", { method: "POST", body: { borrador: borrador(), origen: "plan" } });
    expect(r.status).toBe(201);
    const creado = await r.json();
    expect(creado).toMatchObject({ clientId: "c1", nombre: "Diciembre · Ventas · Cuna", origen: "plan", creadoPor: "Ana" });
    expect(llamadas).toHaveLength(0);

    const lista = await (await pedir(JEFE, "/clientes/c1/borradores")).json();
    expect(lista.map((d) => d.id)).toEqual([creado.id]);
    expect(lista[0].borrador.nombre).toBe("Diciembre · Ventas · Cuna");

    const cambiado = await pedir(JEFE, `/clientes/c1/borradores/${creado.id}`, { method: "PUT", body: { borrador: { ...borrador(), nombre: "Otro nombre" } } });
    expect(cambiado.status).toBe(200);
    expect(await cambiado.json()).toMatchObject({ nombre: "Otro nombre", origen: "plan", cambiadoPor: "Juan", creadoPor: "Ana" });

    // Otro cliente, otro espacio: no existe.
    expect((await pedir(JEFE, `/clientes/c2/borradores/${creado.id}`)).status).toBe(404);
    expect((await pedir(OTRA, `/clientes/c1/borradores`)).status).toBe(404);

    expect((await pedir(EDITOR, `/clientes/c1/borradores/${creado.id}`, { method: "DELETE" })).status).toBe(200);
    expect(await (await pedir(JEFE, "/clientes/c1/borradores")).json()).toEqual([]);
  });

  it("uno demasiado grande no se guarda", async () => {
    const r = await pedir(EDITOR, "/clientes/c1/borradores", { method: "POST", body: { borrador: { ...borrador(), notas: "x".repeat(120_000) } } });
    expect(r.status).toBe(400);
  });
});

describe("por MCP (Claude): ver, pausar, encender, presupuesto y crear desde un borrador", () => {
  const PERFIL = {
    [JEFE]: { id: JEFE, ownerId: JEFE, rol: "admin", nombre: "Juan", puedeLanzar: true },
    [EDITOR]: { id: EDITOR, ownerId: JEFE, rol: "editor", nombre: "Ana", puedeLanzar: false },
  };
  const claude = (quien) => crearHerramientasMCP({ env, acceso: crearAcceso(db, JEFE), usuario: PERFIL[quien] });
  const llamar = async (quien, nombre, entrada) => {
    const r = await claude(quien).llamar(nombre, entrada);
    return { texto: r.content.map((x) => x.text).join("\n"), error: Boolean(r.isError) };
  };
  const posts = () => llamadas.filter((l) => l.metodo === "POST").map((l) => [l.ruta, l.cuerpo.status ?? l.cuerpo.daily_budget ?? ""]);

  beforeEach(async () => {
    await conCuenta();
    // Un conjunto de la cuenta (para el presupuesto y encenderlo) y uno de otra cuenta.
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, init = {}) => {
      const ruta = new URL(String(e)).pathname.replace(/^\/v[\d.]+/, "");
      if ((init.method ?? "GET") === "GET" && ruta === "/9012") {
        return respuesta({ id: "9012", name: "Abierto", account_id: "111", status: "PAUSED", daily_budget: "1000", campaign: { id: "800", name: "Septiembre", status: "ACTIVE" } });
      }
      if ((init.method ?? "GET") === "GET" && ruta === "/7777") return respuesta({ id: "7777", name: "Ajeno", account_id: "999", daily_budget: "1000" });
      return original(e, init);
    }));
  });

  it("ver_anuncios: las campañas con su id y sus cifras; con campana, sus conjuntos y anuncios. Sólo lee", async () => {
    const todo = await llamar(EDITOR, "ver_anuncios", { cliente: "Café" });
    expect(todo.error).toBe(false);
    expect(todo.texto).toMatch(/\[campaña 800\] «Septiembre» — Activa · 5,00.* al día · gastó 12,50/);
    const una = await llamar(EDITOR, "ver_anuncios", { cliente: "Café", campana: "800" });
    expect(una.texto).toMatch(/\[conjunto 901\] «Conjunto»/);
    expect(una.texto).toMatch(/\[anuncio 903\] «Anuncio»/);
    expect((await llamar(EDITOR, "ver_anuncios", { cliente: "Café", campana: "123" })).error).toBe(true);
    expect(posts()).toEqual([]);
  });

  it("pausar no pide confirmación ni permiso de lanzar; lo de otra cuenta no existe", async () => {
    const r = await llamar(EDITOR, "pausar_anuncios", { cliente: "Café", id: "800", nivel: "campana" });
    expect(r.texto).toMatch(/Pausada la campaña «Septiembre»/);
    expect(posts()).toEqual([["/800", "PAUSED"]]);
    expect((await llamar(EDITOR, "pausar_anuncios", { cliente: "Café", id: "7777", nivel: "conjunto" })).error).toBe(true);
    const h = await (await pedir(JEFE, "/clientes/c1/historial")).json();
    expect(h[0]).toMatchObject({ accion: "pausar", nombre: "Claude (Ana)" });
  });

  it("encender: sin permiso de lanzar, no; sin confirmado, sólo dice lo que gasta; con el sí, enciende", async () => {
    const editor = await llamar(EDITOR, "activar_anuncios", { cliente: "Café", id: "800", nivel: "campana", confirmado: true });
    expect(editor.error).toBe(true);
    expect(editor.texto).toMatch(/no tiene permiso/);
    const sin = await llamar(JEFE, "activar_anuncios", { cliente: "Café", id: "9012", nivel: "conjunto" });
    expect(sin.texto).toMatch(/^NO SE ENCENDIÓ NADA\./);
    expect(sin.texto).toMatch(/10,00/);
    expect(posts()).toEqual([]);
    const si = await llamar(JEFE, "activar_anuncios", { cliente: "Café", id: "9012", nivel: "conjunto", confirmado: true });
    expect(si.texto).toMatch(/Encendido el conjunto «Abierto»/);
    expect(posts()).toEqual([["/9012", "ACTIVE"]]);
  });

  it("el presupuesto: sin confirmado dice de qué a qué (y el aprendizaje); con el sí, lo cambia", async () => {
    expect((await llamar(EDITOR, "cambiar_presupuesto_anuncios", { cliente: "Café", conjunto: "9012", diario: 15, confirmado: true })).error).toBe(true);
    const sin = await llamar(JEFE, "cambiar_presupuesto_anuncios", { cliente: "Café", conjunto: "9012", diario: 15 });
    expect(sin.texto).toMatch(/NO SE CAMBIÓ NADA/);
    expect(sin.texto).toMatch(/De 10,00.*a 15,00.*fase de aprendizaje/);
    expect(posts()).toEqual([]);
    await llamar(JEFE, "cambiar_presupuesto_anuncios", { cliente: "Café", conjunto: "9012", diario: 15, confirmado: true });
    expect(posts()).toEqual([["/9012", "1500"]]);
  });

  it("crear desde un borrador: el resumen sin confirmado; en pausa con el sí; lanzar, sólo quien puede", async () => {
    const guardado = await (await pedir(EDITOR, "/clientes/c1/borradores", { method: "POST", body: { borrador: borrador(), nombre: "Octubre" } })).json();
    const lista = await llamar(EDITOR, "borradores_de_anuncios", { cliente: "Café" });
    expect(lista.texto).toContain(`[borrador ${guardado.id}] «Octubre»`);
    const uno = await llamar(EDITOR, "borradores_de_anuncios", { cliente: "Café", borrador: guardado.id });
    expect(uno.texto).toMatch(/Está completo/);

    expect((await llamar(EDITOR, "crear_campana_anuncios", { cliente: "Café", borrador: guardado.id, lanzar: true, confirmado: true })).error).toBe(true);
    const sin = await llamar(EDITOR, "crear_campana_anuncios", { cliente: "Café", borrador: guardado.id });
    expect(sin.texto).toMatch(/^NO SE CREÓ NADA\./);
    expect(sin.texto).toMatch(/EN PAUSA: no gasta/);
    expect(posts()).toEqual([]);

    const pausa = await llamar(EDITOR, "crear_campana_anuncios", { cliente: "Café", borrador: guardado.id, confirmado: true });
    expect(pausa.texto).toMatch(/Creada EN PAUSA .*\[campaña 900\]/);
    expect(posts().filter(([, s]) => s === "ACTIVE")).toEqual([]);
    expect(await (await pedir(JEFE, "/clientes/c1/borradores")).json()).toEqual([]);
  });

  it("lanzar: el resumen dice lo que gasta; con el sí, se crea y se enciende", async () => {
    const guardado = await (await pedir(JEFE, "/clientes/c1/borradores", { method: "POST", body: { borrador: borrador() } })).json();
    const sin = await llamar(JEFE, "crear_campana_anuncios", { cliente: "Café", borrador: guardado.id, lanzar: true });
    expect(sin.texto).toMatch(/se ENCENDERÍA: gasta 10,00.* al día/);
    const si = await llamar(JEFE, "crear_campana_anuncios", { cliente: "Café", borrador: guardado.id, lanzar: true, confirmado: true });
    expect(si.texto).toMatch(/Creada y ENCENDIDA/);
    expect(posts().filter(([, s]) => s === "ACTIVE").map(([r]) => r)).toEqual(["/903", "/901", "/900"]);
  });
});

describe("«Anuncios» de la agencia: el resumen de todos los clientes", () => {
  it("cada cliente con cuenta o números, lo grave del repaso diario arriba; sólo D1, y cada colaborador ve los suyos", async () => {
    await conCuenta();
    const s = db.sqlite;
    s.prepare("insert into anuncios_clientes (id, owner_id, client_id, negocio, revisada_at, alertas) values (?,?,?,?,?,?)").run(
      "ac1", JEFE, "c1", "{}", "2026-09-30T15:00:00.000Z",
      JSON.stringify({ fecha: "2026-10-01", claves: ["a", "b"], textos: ["Café Luna: la campaña «Septiembre» gasta sin resultados."], gasto7: 42.5 }),
    );
    s.prepare("insert into anuncios_clientes (id, owner_id, client_id, negocio) values (?,?,?,?)").run(
      "ac2", JEFE, "c2", JSON.stringify({ v: 1, tipo: "productos", destino: "whatsapp", ticket: { valor: 20, origen: "cliente" } }),
    );
    const r = await (await pedir(EDITOR, "/revision/agencia")).json();
    expect(r.clientes.map((c) => [c.nombre, c.estado])).toEqual([["Café Luna", "mal"], ["Dcasa", "sin-cuenta"]]);
    expect(r.clientes[0]).toMatchObject({ cuenta: { nombre: "Café Luna Ads", moneda: "USD" }, gasto7: 42.5, diasSinRevisar: 1, repaso: { graves: 2 } });
    expect(r.clientes[0].repaso.textos[0]).toMatch(/gasta sin resultados/);
    expect(llamadas).toHaveLength(0);
    // El colaborador sólo ve Dcasa; otro espacio, nada.
    expect((await (await pedir(COLAB, "/revision/agencia")).json()).clientes.map((c) => c.nombre)).toEqual(["Dcasa"]);
    expect((await (await pedir(OTRA, "/revision/agencia")).json()).clientes).toEqual([]);
  });
});

// ============================================================
// La revisión antes de publicar (28 de diciembre): lo rojo no se crea, los enlaces con seguimiento y los retoques
// ============================================================
describe("la revisión antes de publicar", () => {
  it("POST /revision-previa da las luces: lee la cuenta de Meta, prueba el enlace y no crea nada", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    const abiertos = [];
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const u = new URL(String(e));
      if (u.hostname === "cafe.pa") { abiertos.push(u.href); return new Response("<html></html>", { status: 404 }); }
      if (u.pathname.endsWith("/act_111") && (i?.method ?? "GET") === "GET") return respuesta({ account_status: 1, funding_source: "123" });
      return original(e, i);
    }));
    const res = await pedir(EDITOR, "/clientes/c1/revision-previa", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(200);
    const r = await res.json();
    const punto = (id) => r.puntos.find((p) => p.id === id);
    expect(abiertos).toEqual(["https://cafe.pa/"]);
    expect(punto("enlace:0")).toMatchObject({ luz: "rojo" });
    expect(punto("cuenta").luz).toBe("verde");
    expect(punto("pago").luz).toBe("verde");
    expect(punto("pagina").luz).toBe("verde");
    expect(punto("instagram").luz).toBe("verde");
    expect(punto("piezas").luz).toBe("manual");
    expect(r.puedeSubir).toBe(false);
    // Sólo leyó: ni una escritura en Meta, ni una campaña guardada.
    expect(llamadas.every((l) => l.metodo === "GET")).toBe(true);
    expect(db.sqlite.prepare("select count(*) as n from campanas_anuncios").get().n).toBe(0);
    // Otro espacio no revisa los borradores de este cliente; sin borrador, 400.
    expect((await pedir(OTRA, "/clientes/c1/revision-previa", { method: "POST", body: { borrador: borrador() } })).status).toBe(404);
    expect((await pedir(EDITOR, "/clientes/c1/revision-previa", { method: "POST", body: {} })).status).toBe(400);
  });

  it("mide lo que tarda en contestar la página (sólo https, con tope): más de 5 segundos avisa, sin bloquear", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    let comoResponde = async () => { vi.setSystemTime(new Date(Date.now() + 6200)); return new Response("<html></html>", { status: 200 }); };
    const abiertos = [];
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const u = new URL(String(e));
      if (u.hostname === "cafe.pa") { abiertos.push({ href: u.href, metodo: i?.method, conTope: Boolean(i?.signal) }); return comoResponde(); }
      return original(e, i);
    }));
    const revisar = async (enlace = "https://cafe.pa") => {
      const r = await (await pedir(EDITOR, "/clientes/c1/revision-previa", { method: "POST", body: { borrador: borrador({ anuncio: { ...borrador().anuncio, enlace } }) } })).json();
      return { r, punto: r.puntos.find((p) => p.id === "enlace:0") };
    };
    let { r, punto } = await revisar();
    expect(punto).toMatchObject({ luz: "amarillo", titulo: "La página abre, pero tardó 6,2 segundos en contestar (cafe.pa)" });
    expect(punto.texto).toMatch(/lo que tardó el servidor de la página en contestar/);
    expect(r.hechos.enlaces["https://cafe.pa"]).toEqual({ ok: true, estado: 200, ms: 6200 });
    // Una sola petición GET por enlace, con su tope de tiempo.
    expect(abiertos).toEqual([{ href: "https://cafe.pa/", metodo: "GET", conTope: true }]);
    // Rápida: verde, con su tiempo guardado.
    comoResponde = async () => { vi.setSystemTime(new Date(Date.now() + 300)); return new Response("<html></html>", { status: 200 }); };
    ({ r, punto } = await revisar());
    expect(punto).toMatchObject({ luz: "verde", titulo: "La página abre (cafe.pa)" });
    expect(r.hechos.enlaces["https://cafe.pa"].ms).toBe(300);
    // No contesta en el tope: no se sabe si abre, pero sí que tarda.
    comoResponde = async () => { throw Object.assign(new Error("The operation timed out"), { name: "TimeoutError" }); };
    ({ r, punto } = await revisar());
    expect(punto).toMatchObject({ luz: "amarillo", titulo: "La página no contestó en 6 segundos (cafe.pa)" });
    // Sin candado (http) no se mide el tiempo; y una dirección privada o una IP ni se pide.
    comoResponde = async () => { vi.setSystemTime(new Date(Date.now() + 9000)); return new Response("<html></html>", { status: 200 }); };
    ({ r } = await revisar("http://cafe.pa"));
    expect(r.hechos.enlaces["http://cafe.pa"]).toEqual({ ok: true, estado: 200 });
    abiertos.length = 0;
    for (const privado of ["https://192.168.1.10/tienda", "https://intranet.local/x", "https://localhost/x", "https://cafe.pa:8443/x"]) {
      ({ r, punto } = await revisar(privado));
      expect(punto.luz).toBe("manual");
    }
    expect(abiertos).toEqual([]);
  });

  it("una campaña de ventas en la web: las compras del píxel en 28 días, en una lectura; sin respuesta, sin número", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    let stats = () => respuesta({ data: [
      { start_time: "2026-09-10T00:00:00+0000", aggregation: "event", data: [{ value: "PageView", count: 400 }, { value: "Purchase", count: 5 }] },
      { start_time: "2026-09-20T00:00:00+0000", aggregation: "event", data: [{ value: "Purchase", count: 7 }, { value: "AddToCart", count: 30 }] },
    ] });
    const pedidas = [];
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const u = new URL(String(e));
      if (u.hostname === "cafe.pa") return new Response("<html></html>", { status: 200 });
      if (u.pathname.endsWith("/act_111/adspixels")) return respuesta({ data: [{ id: "555", name: "Píxel web", last_fired_time: "2026-10-01T14:00:00+0000" }] });
      if (u.pathname.endsWith("/555/stats")) { pedidas.push(Object.fromEntries(u.searchParams)); return stats(); }
      return original(e, i);
    }));
    const ventas = borrador({ nombre: "Octubre · Ventas", objetivo: "OUTCOME_SALES", destino: "web", pixelId: "555" });
    const revisar = async (b = ventas) => {
      const r = await (await pedir(EDITOR, "/clientes/c1/revision-previa", { method: "POST", body: { borrador: b } })).json();
      return { r, punto: (id) => r.puntos.find((p) => p.id === id) };
    };
    let { r, punto } = await revisar();
    expect(punto("pixel")).toMatchObject({ luz: "verde" });
    expect(punto("pixel-compras")).toMatchObject({ luz: "verde", titulo: "El píxel registró 12 compras en los últimos 28 días" });
    expect(r.hechos.pixeles).toEqual([{ id: "555", nombre: "Píxel web", ultimo: "2026-10-01T14:00:00+0000", compras28: 12 }]);
    // UNA lectura, de 28 días, agregada por evento.
    expect(pedidas).toHaveLength(1);
    expect(pedidas[0]).toMatchObject({ aggregation: "event" });
    expect(Number(pedidas[0].end_time) - Number(pedidas[0].start_time)).toBe(28 * 86400);

    // Registra otros eventos y ninguna compra: se avisa (amarillo), no se bloquea.
    stats = () => respuesta({ data: [{ aggregation: "event", data: [{ value: "PageView", count: 90 }] }] });
    ({ r, punto } = await revisar());
    expect(punto("pixel-compras")).toMatchObject({ luz: "amarillo" });
    expect(r.hechos.pixeles[0].compras28).toBe(0);

    // Meta no contesta, contesta a medias (hay más páginas) o con otra forma: sin número y sin punto, no «cero».
    for (const mala of [
      () => respuesta({ error: { message: "Unsupported get request", code: 100 } }, 400),
      () => respuesta({ data: [{ aggregation: "event", data: [{ value: "Purchase", count: 3 }] }], paging: { next: "https://graph.facebook.com/siguiente" } }),
      () => respuesta({ data: [] }),
      () => respuesta({ data: [{ otra: "forma" }] }),
    ]) {
      stats = mala;
      ({ r, punto } = await revisar());
      expect(punto("pixel")).toMatchObject({ luz: "verde" });
      expect(punto("pixel-compras")).toBeUndefined();
      expect(r.hechos.pixeles[0].compras28).toBeUndefined();
    }

    // Lo que no es ventas en la web no gasta esa lectura.
    pedidas.length = 0;
    await revisar(borrador());
    expect(pedidas).toHaveLength(0);
    expect(llamadas.every((l) => l.metodo === "GET")).toBe(true);
  });

  it("lo que Meta no contesta y el enlace que no se puede abrir quedan «revísalo tú», nunca en verde", async () => {
    await conCuenta();
    // El doble de Meta de este archivo no conoce /act_111 a secas (contesta 400) y cualquier otra web lanza.
    const r = await (await pedir(EDITOR, "/clientes/c1/revision-previa", { method: "POST", body: { borrador: borrador() } })).json();
    const punto = (id) => r.puntos.find((p) => p.id === id);
    expect(punto("enlace:0").luz).toBe("manual");
    expect(punto("pago").luz).toBe("manual");
    // El estado de la cuenta sí se sabe: el guardado al sincronizar.
    expect(punto("cuenta").luz).toBe("verde");
    expect(r.puedeSubir).toBe(true);
  });

  it("una frase que habla de quien lee no se crea; dada por revisada por una persona, sí", async () => {
    await conCuenta();
    const mal = borrador();
    mal.anuncio = { ...mal.anuncio, texto: "¿Tienes insomnio? Ven a probar nuestro café sin cafeína." };
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: mal } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/en rojo.*parece hablar de quien lee/s);
    expect(llamadas).toHaveLength(0);
    const visto = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: { ...mal, revisados: ["personal:0"] } } });
    expect(visto.status).toBe(201);
  });

  it("el creativo lleva las etiquetas de seguimiento del enlace y los retoques de Meta apagados", async () => {
    await conCuenta();
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } })).status).toBe(201);
    const creativo = llamadas.find((l) => l.ruta === "/act_111/adcreatives");
    expect(creativo.cuerpo.url_tags).toBe("utm_source=meta&utm_medium=anuncio&utm_campaign=octubre-trafico&utm_content=anuncio-1");
    const spec = JSON.parse(creativo.cuerpo.degrees_of_freedom_spec).creative_features_spec;
    expect(spec.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
    expect(spec.text_optimizations).toEqual({ enroll_status: "OPT_OUT" });
  });

  it("si Meta rechaza el creativo por los retoques, se crea sin esa parte y se avisa", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const cuerpo = i?.body ? Object.fromEntries(new URLSearchParams(String(i.body))) : {};
      if (String(e).includes("/adcreatives") && cuerpo.degrees_of_freedom_spec) {
        llamadas.push({ metodo: "POST", ruta: "/act_111/adcreatives", cuerpo, rechazado: true });
        return respuesta({ error: { message: "Invalid parameter", code: 100, error_subcode: 1815694 } }, 400);
      }
      return original(e, i);
    }));
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: "900", estado: "PAUSED", retoquesSinApagar: true });
    // Los escalones: todo apagado → sin los textos con IA → sólo los retoques de siempre → nada.
    const creativos = llamadas.filter((l) => l.ruta === "/act_111/adcreatives");
    expect(creativos).toHaveLength(4);
    expect(JSON.parse(creativos[1].cuerpo.degrees_of_freedom_spec).creative_features_spec.text_generation).toBeUndefined();
    expect(JSON.parse(creativos[2].cuerpo.degrees_of_freedom_spec).creative_features_spec.product_extensions).toBeUndefined();
    expect(creativos[3].cuerpo.degrees_of_freedom_spec).toBeUndefined();
    expect(creativos[3].cuerpo.url_tags).toMatch(/^utm_source=meta/);
    // La campaña NO se borró: quedó creada, en pausa.
    expect(llamadas.some((l) => l.metodo === "DELETE")).toBe(false);
    const apunte = JSON.parse(db.sqlite.prepare("select detalle from historial_anuncios where accion = 'crear'").get().detalle);
    expect(apunte.retoquesSinApagar).toBe(true);
    expect(apunte.rechazos).toEqual(["Invalid parameter (código 100/1815694)"]);
  });

  it("si Meta sólo rechaza lo que añade por su cuenta, los retoques de siempre sí quedan apagados", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const cuerpo = i?.body ? Object.fromEntries(new URLSearchParams(String(i.body))) : {};
      if (String(e).includes("/adcreatives") && String(cuerpo.degrees_of_freedom_spec ?? "").includes("product_extensions")) {
        llamadas.push({ metodo: "POST", ruta: "/act_111/adcreatives", cuerpo, rechazado: true });
        return respuesta({ error: { message: "Invalid parameter", code: 100 } }, 400);
      }
      return original(e, i);
    }));
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.retoquesSinApagar).toBeUndefined();
    expect(r.comprobacion.noQuedo.join(" ")).toMatch(/lo que añade por su cuenta/);
    const creativos = llamadas.filter((l) => l.ruta === "/act_111/adcreatives");
    expect(creativos).toHaveLength(3);
    expect(JSON.parse(creativos[2].cuerpo.degrees_of_freedom_spec).creative_features_spec.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
  });

  it("las ubicaciones van sin WhatsApp", async () => {
    await conCuenta();
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } })).status).toBe(201);
    const conjunto = llamadas.find((l) => l.ruta === "/act_111/adsets");
    expect(JSON.parse(conjunto.cuerpo.targeting).publisher_platforms).toEqual(["facebook", "instagram"]);
  });

  it("si Meta no acepta quitar WhatsApp de las ubicaciones, el conjunto se crea igual y se avisa", async () => {
    await conCuenta();
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const cuerpo = i?.body ? Object.fromEntries(new URLSearchParams(String(i.body))) : {};
      if (String(e).includes("/adsets") && String(cuerpo.targeting ?? "").includes("publisher_platforms")) {
        llamadas.push({ metodo: "POST", ruta: "/act_111/adsets", cuerpo, rechazado: true });
        return respuesta({ error: { message: "Invalid placement", code: 100 } }, 400);
      }
      return original(e, i);
    }));
    const res = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: { ...borrador(), nombre: "Otra" } } });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.comprobacion.noQuedo.join(" ")).toMatch(/desmarca WhatsApp.*Invalid placement \(código 100\)/s);
    const conjuntos = llamadas.filter((l) => l.ruta === "/act_111/adsets");
    expect(conjuntos).toHaveLength(2);
    expect(JSON.parse(conjuntos[1].cuerpo.targeting)).not.toHaveProperty("facebook_positions");
    expect(JSON.parse(conjuntos[1].cuerpo.targeting).publisher_platforms).toBeUndefined();
    expect(llamadas.some((l) => l.metodo === "DELETE")).toBe(false);
  });

  const rechazar = (ruta, si, error) => {
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      const cuerpo = i?.body ? Object.fromEntries(new URLSearchParams(String(i.body))) : {};
      if (String(e).includes(ruta) && si(cuerpo)) { llamadas.push({ metodo: "POST", ruta: `/act_111${ruta}`, cuerpo }); return respuesta({ error }, 400); }
      return original(e, i);
    }));
  };
  const SALUDO = { saludo: "¡Hola! ¿Qué café buscas?", mensajeChat: "Quiero el 2x1" };
  const deChat = (cambios = {}) => borrador({ objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", whatsapp: "+507 6123-4567", inicio: "", ...SALUDO, ...cambios });

  it("sólo la ciudad: primero sin radio; si Meta lo rechaza, con el mínimo, sin perder lo de WhatsApp, y se dice lo que contestó", async () => {
    await conCuenta();
    rechazar("/adsets", (c) => !JSON.parse(c.targeting).geo_locations.cities[0].radius, { message: "Invalid parameter", code: 100, error_subcode: 1815946, error_user_title: "Falta el radio", error_user_msg: "Pon un radio." });
    const r = await (await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador({ inicio: "", publico: { paises: [], ciudades: [{ key: "2510", nombre: "David", pais: "PA", radio: 0 }], edadMin: 18, edadMax: 65, sexo: "todos" } }) } })).json();
    expect(r.id).toBe("900");
    const c = llamadas.filter((l) => l.ruta === "/act_111/adsets").map((l) => l.cuerpo);
    expect(c.map((x) => JSON.parse(x.targeting).geo_locations.cities)).toEqual([[{ key: "2510" }], [{ key: "2510", radius: 17, distance_unit: "kilometer" }]]);
    expect(c[1]).not.toHaveProperty("start_time");
    expect(JSON.parse(c[1].targeting).publisher_platforms).toEqual(["facebook", "instagram"]);
    expect(r.comprobacion.noQuedo.join(" ")).toMatch(/«Falta el radio: Pon un radio\. \(código 100\/1815946\)»/);
  });

  it("el saludo de WhatsApp y el mensaje ya escrito van en el creativo", async () => {
    await conCuenta();
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: deChat() } })).status).toBe(201);
    const enviado = (l) => JSON.parse(l.cuerpo.object_story_spec).link_data.page_welcome_message;
    const primero = llamadas.find((l) => l.ruta === "/act_111/adcreatives");
    expect(JSON.parse(enviado(primero)).text_format.message).toEqual({ autofill_message: { content: SALUDO.mensajeChat }, text: SALUDO.saludo });
  });

  it("si Meta rechaza el saludo, el anuncio se crea sin él y se dice con sus palabras", async () => {
    await conCuenta();
    rechazar("/adcreatives", (c) => c.object_story_spec.includes("page_welcome_message"), { message: "Invalid page_welcome_message", code: 100 });
    const r = await (await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: deChat() } })).json();
    const creativos = llamadas.filter((l) => l.ruta === "/act_111/adcreatives");
    expect(creativos).toHaveLength(2);
    expect(creativos[1].cuerpo.object_story_spec).not.toContain("page_welcome_message");
    // Lo demás no se pierde por el camino: los textos con IA siguen apagados.
    expect(JSON.parse(creativos[1].cuerpo.degrees_of_freedom_spec).creative_features_spec.text_generation).toEqual({ enroll_status: "OPT_OUT" });
    expect(r.comprobacion.noQuedo.join(" ")).toMatch(/no aceptó el saludo.*Invalid page_welcome_message/s);
  });

  it("al crear contesta qué quedó y qué falta a mano; si Meta dice que no, dice en qué nivel", async () => {
    await conCuenta();
    const r = await (await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: borrador() } })).json();
    expect(r.comprobacion).toMatchObject({ quedo: expect.any(Array), noQuedo: expect.any(Array), aMano: expect.any(Array) });
    expect(r.comprobacion.aMano.join(" ")).toMatch(/versión vertical/);

    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (e, i) => {
      if (String(e).includes("/ads") && !String(e).includes("/adsets") && i?.method === "POST") return respuesta({ error: { message: "Algo raro", code: 1 } }, 400);
      return original(e, i);
    }));
    const mal = await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: { ...borrador(), nombre: "Tercera" } } });
    expect(mal.status).toBeGreaterThanOrEqual(400);
    expect((await mal.json()).error).toMatch(/no dejó crear un ANUNCIO.*No quedó nada a medias/s);
  });

  it("«los que Meta decida»: no se manda nada de retoques", async () => {
    await conCuenta();
    expect((await pedir(JEFE, "/clientes/c1/campanas", { method: "POST", body: { borrador: { ...borrador(), retoques: "meta" } } })).status).toBe(201);
    expect(llamadas.find((l) => l.ruta === "/act_111/adcreatives").cuerpo.degrees_of_freedom_spec).toBeUndefined();
  });
});
