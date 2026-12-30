import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { olvidarModelos } from "../../worker/lib/configIA.js";
import { revision3qPendiente, agenciaDelMes } from "../../worker/lib/revision3q.js";
import { crearEjecutor, DEFINICIONES } from "../../worker/lib/herramientasServidor.js";
import { crearHerramientasMCP, HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { ACCION_MENSAJE } from "../../src/lib/anuncios.js";

// ============================================================
// La revisión 3Q contra una D1 de verdad, una Meta y una IA de mentira
//
// Lo que importa:
//   1. Sólo LEE de Meta, por nivel y no campaña a campaña: 14 llamadas (tres listas, 30, 14 y 7 días de campañas,
//      conjuntos y anuncios, y la serie diaria por campaña y por anuncio), con los campos nuevos y, si Meta rechaza
//      alguno (#100), sin ellos y diciéndolo. Con la serie, las alertas del día a día (src/lib/alertas3q.js).
//   2. Abrirla la marca como revisada (quien sólo mira, no) y Mi día deja de pedirla; la etapa escogida a mano se
//      guarda sin pisar los números del negocio.
//   3. El cron: un cliente por vuelta, desde las 7:00, una vez al día; a la campana sólo lo grave y sólo lo nuevo; si
//      falla, se apunta igual (si no, lo miraría cada minuto). Seis llamadas a Meta (dos son de «En pauta» y una, la
//      serie diaria por campaña: el destino roto y el gasto muy adelantado al plan).
//   4. El asistente y Claude (MCP) leen lo mismo, sin gastar.
//
// Ninguna petición sale a Internet: el `fetch` falso revienta con cualquier host que no sea Meta o Anthropic.
// ============================================================

const JEFE = "u-jefe";
const EDITOR = "u-editor";
const COLAB = "u-colab";
const LECTOR = "u-lector";
const OTRA = "u-otra";
const TESTIGO = { [JEFE]: "t-jefe", [EDITOR]: "t-editor", [COLAB]: "t-colab", [LECTOR]: "t-lector", [OTRA]: "t-otra" };

let db;
let env;
let llamadas;
let rechazar; // qué campos rechaza Meta con un #100
let estadoAnuncio;
/** Lo que Meta contesta al preguntar el motivo de un rechazado (null: no acepta el campo). */
let motivoRechazo;
let gastoAyer;
let peticionesIA;
let diario; // la serie diaria (`time_increment=1`) por nivel
let pixeles; // los píxeles de la cuenta (/adspixels), para los clientes que venden por la web
let pixelDeConjunto; // el píxel que usa el conjunto 901 (`promoted_object.pixel_id`), o null: no lleva
let insights14; // (nivel) → las filas de «últimos 14 días», cuando hace falta que difieran de las de 30

const respuesta = (datos, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: { "content-type": "application/json" } });
const sse = (tipo, datos) => `event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`;
const flujo = (texto) => new Response([
  sse("message_start", { message: { model: "x", usage: { input_tokens: 1500 } } }),
  sse("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
  sse("content_block_delta", { index: 0, delta: { type: "text_delta", text: texto } }),
  sse("content_block_stop", { index: 0 }),
  sse("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 300 } }),
].join(""), { headers: { "content-type": "text/event-stream" } });

/** Una fila de /insights como la documenta Meta, con lo nuevo del curso (clics únicos, video, rankings). */
const fila = (gasto, conv, { unicos = 100, rep3s = 0, freq = "1.5", extra = {} } = {}) => ({
  spend: String(gasto), impressions: "6000", reach: "3000", frequency: freq, cpm: "6", clicks: "200",
  unique_inline_link_clicks: String(unicos), unique_inline_link_click_ctr: "3.3", cost_per_unique_inline_link_click: String(gasto / unicos),
  video_avg_time_watched_actions: [{ action_type: "video_view", value: "6.5" }],
  actions: [{ action_type: ACCION_MENSAJE, value: String(conv) }, ...(rep3s ? [{ action_type: "video_view", value: String(rep3s) }] : [])],
  ...extra,
});

/** La campaña 800 «Café · Presentación · Octubre»: un conjunto que va bien (901), uno caro (902) y sus anuncios. */
function insightsDe(nivel, preset) {
  const de7 = preset === "last_7d";
  if (nivel === "campaign") return [{ campaign_id: "800", ...(de7 ? fila(40, 25) : fila(150, 100)) }, { campaign_id: "700", ...fila(20, 10) }];
  if (nivel === "adset") {
    return [
      { campaign_id: "800", adset_id: "901", ...(de7 ? fila(20, 25) : fila(80, 90)) },
      { campaign_id: "800", adset_id: "902", ...(de7 ? fila(20, 2, { unicos: 60, rep3s: 600 }) : fila(70, 10)) },
    ];
  }
  return [
    { campaign_id: "800", adset_id: "901", ad_id: "9011", quality_ranking: "BELOW_AVERAGE_20", ...(de7 ? fila(10, 1, { freq: "4" }) : fila(30, 20)) },
    { campaign_id: "800", adset_id: "902", ad_id: "9021", quality_ranking: "AVERAGE", ...(de7 ? fila(12, 1, { rep3s: 300 }) : fila(40, 5)) },
  ];
}

async function falso(entrada, init = {}) {
  const u = new URL(String(entrada));
  if (u.hostname === "api.anthropic.com") {
    if (u.pathname.startsWith("/v1/models")) return Response.json({ data: [{ id: "claude-sonnet-5" }] });
    peticionesIA.push(JSON.parse(init.body));
    return flujo("Va bien en general: el conjunto Abierto pide un llamado más claro.");
  }
  if (u.hostname !== "graph.facebook.com") throw new Error(`Petición a Internet en un test: ${u.href}`);
  const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
  const params = Object.fromEntries(u.searchParams);
  llamadas.push({ metodo: init.method ?? "GET", ruta, params });
  const campos = params.fields ?? "";
  for (const c of rechazar) {
    if (campos.split(",").some((f) => f === c || f.startsWith(`${c}{`))) return respuesta({ error: { message: `(#100) ${c} is not valid`, code: 100 } }, 400);
  }
  if (ruta === "/act_111/campaigns") {
    return respuesta({ data: [
      { id: "800", name: "Café · Presentación · Octubre", status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", created_time: "2026-09-01T00:00:00-0500", insights: { data: [{ spend: String(gastoAyer) }] } },
      { id: "700", name: "Sofás sin etapa", status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", created_time: "2026-09-01T00:00:00-0500", insights: { data: [{ spend: "3" }] } },
      { id: "600", name: "Vieja", status: "PAUSED", effective_status: "PAUSED", objective: "OUTCOME_ENGAGEMENT" },
    ] });
  }
  if (ruta === "/act_111/adsets") {
    return respuesta({ data: [
      { id: "901", name: "Intereses", campaign_id: "800", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000", learning_stage_info: { status: "SUCCESS" },
        // Como Meta: sólo si se pide, y sólo si el conjunto lleva píxel.
        ...(pixelDeConjunto && campos.split(",").includes("promoted_object") ? { promoted_object: { pixel_id: pixelDeConjunto, custom_event_type: "PURCHASE" } } : {}) },
      { id: "902", name: "Abierto", campaign_id: "800", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000", learning_stage_info: { status: "SUCCESS" } },
    ] });
  }
  // El motivo de los rechazados: una petición con sus ids (worker/lib/revision3q.js → motivosDeRechazo).
  if (ruta === "/" && params.ids) {
    if (!motivoRechazo) return respuesta({ error: { message: "(#100) ad_review_feedback is not valid", code: 100 } }, 400);
    return respuesta(Object.fromEntries(params.ids.split(",").map((id) => [id, { id, ad_review_feedback: { global: motivoRechazo } }])));
  }
  if (ruta === "/act_111/ads") {
    const todos = [
      { id: "9011", name: "Reel bebé", campaign_id: "800", adset_id: "901", status: "ACTIVE", effective_status: "ACTIVE", creative: { thumbnail_url: "https://scontent.fbcdn.net/t.jpg", title: "Reel" } },
      { id: "9021", name: "Foto", campaign_id: "800", adset_id: "902", status: "ACTIVE", effective_status: estadoAnuncio },
    ];
    const filtro = params.effective_status ? JSON.parse(params.effective_status) : null;
    return respuesta({ data: filtro ? todos.filter((a) => filtro.includes(a.effective_status)) : todos });
  }
  if (ruta === "/act_111/adspixels") return respuesta({ data: pixeles });
  // Como Meta: sólo los campos que se piden (y los ids del nivel).
  if (ruta === "/act_111/insights" && params.time_increment) return respuesta({ data: diario[params.level] ?? [] });
  if (ruta === "/act_111/insights") {
    const pedidos = new Set(campos.split(","));
    const filas = params.date_preset === "last_14d" && insights14 ? insights14(params.level) : insightsDe(params.level, params.date_preset);
    return respuesta({ data: filas.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => pedidos.has(k)))) });
  }
  return respuesta({ error: { message: `ruta no prevista: ${ruta}`, code: 100 } }, 400);
}

async function sembrar() {
  const s = db.sqlite;
  for (const id of [JEFE, EDITOR, COLAB, LECTOR, OTRA]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(EDITOR, JEFE, "editor", "Ana", "#123456");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, clientes) values (?,?,?,?,?,?)").run(COLAB, JEFE, "editor", "Colab", "#654321", '["c2"]');
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, solo_lectura) values (?,?,?,?,?,?)").run(LECTOR, JEFE, "editor", "Lector", "#777777", 1);
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#abcdef");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Café Luna");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JEFE, "Dcasa");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c9", OTRA, "Ajeno");
  s.prepare("insert into integracion_meta (id, owner_id, nombre, token_cifrado, origen, permisos) values (?,?,?,?,?,?)")
    .run(JEFE, JEFE, "Juan", await cifrarMeta(env, "token-persona"), "https://calendarios.test", JSON.stringify(["pages_show_list", "ads_read", "ads_management"]));
  s.prepare("insert into cuentas_anuncios (id, owner_id, externo_id, nombre, moneda, client_id) values (?,?,?,?,?,?)")
    .run(`${JEFE}:act_111`, JEFE, "act_111", "Café Ads", "USD", "c1");
}

/** El número mágico de Café Luna: 20 × 35 % × 10 % = 0,70 $ por conversación (objetivo; el equilibrio, 20 × 60 % × 10 % = 1,20). */
const NUMEROS = {
  tipo: "productos", destino: "whatsapp", cuenta: "historial",
  ticket: { valor: 20, origen: "cliente" }, invertir: { valor: 35, origen: "agencia" }, metaVentas: { valor: 2000, origen: "agencia" },
  tasaCierre: { valor: 10, origen: "cliente" }, itbms: { valor: 0, origen: "cliente" },
  costos: [{ nombre: "Producto", pct: 40, origen: "cliente" }],
};

const pedir = (quien, ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api${ruta}`, {
    ...opciones,
    headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json" },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);
const revision = (quien = JEFE, cliente = "c1", opciones) => pedir(quien, `/anuncios/clientes/${cliente}/revision`, opciones);
const conNumeros = () => pedir(JEFE, "/anuncios/clientes/c1/negocio", { method: "PUT", body: { negocio: NUMEROS } });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T15:00:00.000Z"));
  db = d1EnMemoria();
  env = {
    DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto-meta", ANTHROPIC_API_KEY: "k",
    ASSETS: { fetch: async () => new Response("") },
  };
  llamadas = [];
  rechazar = [];
  estadoAnuncio = "ACTIVE";
  motivoRechazo = null;
  gastoAyer = 5;
  peticionesIA = [];
  diario = { campaign: [], ad: [] };
  pixeles = [{ id: "555", name: "Píxel web", last_fired_time: "2026-11-06T14:30:00+0000" }];
  pixelDeConjunto = null;
  insights14 = null;
  vi.stubGlobal("fetch", vi.fn(falso));
  await sembrar();
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); olvidarModelos(); });

describe("la revisión de un cliente", () => {
  it("lee por nivel con las métricas nuevas, juzga con el número mágico y la marca como revisada", async () => {
    await conNumeros();
    llamadas.length = 0;
    const r = await revision(EDITOR);
    expect(r.status).toBe(200);
    const d = await r.json();
    // Sólo lecturas: tres listas, nueve de /insights (campaña, conjunto y anuncio × 30, 14 y 7 días) y la serie diaria
    // por campaña (desde 14 días atrás: es día 6) y por anuncio (14 días).
    expect(llamadas.every((l) => l.metodo === "GET")).toBe(true);
    expect(llamadas).toHaveLength(14);
    const series = llamadas.filter((l) => l.params.time_increment);
    expect(series.map((l) => `${l.params.level}:${l.params.time_range}`).sort()).toEqual([
      'ad:{"since":"2026-10-23","until":"2026-11-05"}', 'campaign:{"since":"2026-10-23","until":"2026-11-05"}',
    ]);
    const porNivel = llamadas.filter((l) => l.ruta === "/act_111/insights" && !l.params.time_increment).map((l) => `${l.params.level}:${l.params.date_preset}`).sort();
    expect(porNivel).toEqual(["ad:last_14d", "ad:last_30d", "ad:last_7d", "adset:last_14d", "adset:last_30d", "adset:last_7d", "campaign:last_14d", "campaign:last_30d", "campaign:last_7d"]);
    expect(llamadas.find((l) => l.params.level === "ad").params.fields).toMatch(/unique_inline_link_clicks.*quality_ranking/);
    expect(d.leidoCon).toBe("completo");
    // El plan para crecer viaja en la revisión: aquí nada está para subir (uno se mejora, el otro cuesta de más), y lo dice.
    expect(d.crecer).toMatchObject({ hay: false, resumen: "Nada para subir todavía.", listas: [], volver: [], dias: 5 });
    expect(d.crecer.noListas.map((x) => [x.nombre, x.porque])).toEqual([
      ["Intereses", "Primero hay que mejorarlo (mira su panel 3Q)."], ["Abierto", "Cuesta más que el número mágico: no se le sube."],
    ]);
    // La Q1: el número mágico (0,70: el MISMO de la ficha) frente a lo real de toda la cuenta (también la campaña sin etapa).
    expect(d.numero).toMatchObject({ metrica: "Costo por conversación", objetivo: 0.7, valor: 0.7, equilibrio: 1.2 });
    expect(d.numero.explicacion.join(" ")).toMatch(/Si cierras 10 de cada 100 conversaciones/);
    expect(d.q1Cuenta.ventanas[30]).toMatchObject({ gasto: 170, conversaciones: 110 });
    // Lo encendido: la pausada no entra. La etapa sale del nombre y NO cambia el número mágico (decisión del 14-nov).
    expect(d.campanas.map((c) => c.id).sort()).toEqual(["700", "800"]);
    const c = d.campanas.find((x) => x.id === "800");
    expect(c).toMatchObject({ etapa: "presentacion", etapaDe: "nombre", referencia: { ref: 0.7, de: "numero-magico" } });
    expect(c.enlace).toBe("https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=111&selected_campaign_ids=800");
    // El conjunto 901 (0,89 en el mes, 0,80 la semana) está por encima de 0,70: mejorar. El de 902 pierde dinero: 7 $ por
    // conversación en el mes y 10 la semana, por encima del equilibrio (1,20).
    const [s1, s2] = c.conjuntos;
    expect(s2.veredicto.id).toBe("apagar");
    expect(s2.q2.metricas.find((m) => m.id === "pctMensajes")).toMatchObject({ valor: 3.3, mal: true });
    expect(s1.veredicto.id).toBe("mejorar");
    expect(c.anuncios.find((a) => a.id === "9011").rankings[0]).toMatchObject({ campo: "quality_ranking", bajo: true });
    expect(c.anuncios.find((a) => a.id === "9011").miniatura).toMatch(/^\/api\/metricas\/miniatura\?u=/);
    // La forma de antes también viaja (el diagnóstico de Anuncios la usa).
    expect(d.origenCosto).toBe("numero-magico");
    // Abrirla es revisarla.
    expect(db.sqlite.prepare("select revisada_at from anuncios_clientes where client_id = 'c1'").get().revisada_at).toBe("2026-11-06T15:00:00.000Z");
  });

  it("si Meta rechaza los campos nuevos (#100), se lee con los de siempre y se dice", async () => {
    rechazar = ["unique_inline_link_clicks", "learning_stage_info"];
    const d = await (await revision()).json();
    expect(d.leidoCon).toBe("basico");
    expect(d.avisoLectura).toMatch(/métricas nuevas/);
    const c = d.campanas.find((x) => x.id === "800");
    expect(c.conjuntos[1].ventanas[7].pctMensajes).toBeNull();
    // Las reproducciones de 3 s van en `actions`: llegan igual.
    // Contada sólo sobre las impresiones de sus anuncios de VIDEO: el 9021 (300 de 6.000).
    expect(c.conjuntos[1].ventanas[7].tasa3s).toBe(5);
    // Cada nivel probó UNA vez lo nuevo (el de anuncios, dos escalones: con rankings y sin ellos) y siguió sin ello en
    // las otras ventanas: 9 + 1 + 1 + 2 (y las dos series diarias, que no piden los campos nuevos).
    const ins = llamadas.filter((l) => l.ruta === "/act_111/insights" && !l.params.time_increment);
    expect(ins).toHaveLength(13);
    expect(llamadas.filter((l) => l.params.time_increment)).toHaveLength(2);
  });

  it("sólo los rankings rechazados: el resto de lo nuevo llega", async () => {
    rechazar = ["quality_ranking"];
    const d = await (await revision()).json();
    expect(d.leidoCon).toBe("sin-rankings");
    expect(d.campanas.find((x) => x.id === "800").conjuntos[1].ventanas[7].pctMensajes).toBe(3.3);
  });

  it("sin cuenta, de otro colaborador, de otra agencia; quien sólo mira la ve pero no cuenta como revisada", async () => {
    expect((await revision(JEFE, "c2")).status).toBe(409);
    expect((await revision(COLAB, "c1")).status).toBe(404);
    expect((await revision(OTRA, "c1")).status).toBe(404);
    const r = await revision(LECTOR);
    expect(r.status).toBe(200);
    expect(db.sqlite.prepare("select revisada_at from anuncios_clientes where client_id = 'c1'").get()?.revisada_at ?? null).toBeNull();
    // Y la IA sólo con POST, que quien sólo mira no puede.
    expect((await revision(LECTOR, "c1", { method: "POST", body: { conIA: true } })).status).toBe(403);
  });

  it("con conIA, la IA explica la revisión (sin inventar) y se apunta su consumo", async () => {
    const d = await (await revision(JEFE, "c1", { method: "POST", body: { conIA: true } })).json();
    expect(d.explicacion).toMatch(/llamado más claro/);
    expect(peticionesIA).toHaveLength(1);
    expect(JSON.stringify(peticionesIA[0].messages)).toMatch(/no inventes ninguna cifra/);
    expect(db.sqlite.prepare("select count(*) as n from consumo_ia where funcion = ?").get("diagnóstico de campañas").n).toBe(1);
  });

  it("la etapa escogida a mano se guarda sin pisar los números ni el informe, y la revisión la usa", async () => {
    await conNumeros();
    await pedir(JEFE, "/anuncios/clientes/c1/ajustes-informe", { method: "PUT", body: { automatico: true } });
    const r = await pedir(EDITOR, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "700", etapa: "conversion" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etapas: { 700: "conversion" } });
    const f = db.sqlite.prepare("select * from anuncios_clientes where client_id = 'c1'").get();
    expect(f.informe_automatico).toBe(1);
    expect(JSON.parse(f.negocio).ticket.valor).toBe(20);
    const d = await (await revision()).json();
    expect(d.campanas.find((x) => x.id === "700")).toMatchObject({ etapa: "conversion", etapaDe: "manual", nombreEtapa: "Conversión" });
    // Quitarla, una que no existe, una campaña sin id, otro colaborador y quien sólo mira.
    expect(await (await pedir(EDITOR, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "700", etapa: "" } })).json()).toEqual({ etapas: {} });
    expect((await pedir(EDITOR, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "700", etapa: "inventada" } })).status).toBe(400);
    expect((await pedir(EDITOR, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "abc", etapa: "conversion" } })).status).toBe(400);
    expect((await pedir(COLAB, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "700", etapa: "conversion" } })).status).toBe(404);
    expect((await pedir(LECTOR, "/anuncios/clientes/c1/etapas", { method: "PUT", body: { campanaId: "700", etapa: "conversion" } })).status).toBe(403);
  });
});

describe("Mi día: «Revisar las campañas de…»", () => {
  const pendientes = async (quien = JEFE) => (await (await pedir(quien, "/anuncios/revision/pendientes")).json()).pendientes;

  it("sale con la cuenta sin revisar (o revisada hace 6 días o más) y se va al abrir la revisión", async () => {
    expect(await pendientes()).toEqual([{ clientId: "c1", revisadaAt: null, dias: null }]);
    await revision();
    expect(await pendientes()).toEqual([]);
    vi.setSystemTime(new Date("2026-11-11T15:00:00.000Z"));
    expect(await pendientes()).toEqual([]);
    vi.setSystemTime(new Date("2026-11-12T15:00:00.000Z"));
    expect(await pendientes()).toEqual([{ clientId: "c1", revisadaAt: "2026-11-06T15:00:00.000Z", dias: 6 }]);
  });

  it("el plan para crecer: tras una subida hecha aquí que sale cara, propone volver al presupuesto de antes", async () => {
    await conNumeros();
    // Hace cuatro días alguien subió «Abierto» de 8 a 10 al día desde la aplicación (el historial guarda los números).
    db.sqlite.prepare("insert into historial_anuncios (id, owner_id, client_id, campana_id, accion, usuario_id, nombre, detalle, created_at) values (?,?,?,?,?,?,?,?,?)")
      .run("h-sube", JEFE, "c1", "902", "presupuesto", JEFE, "Juan", JSON.stringify({ nombre: "Abierto", resumen: "De 8 a 10", antes: 8, despues: 10 }), "2026-11-02T15:00:00.000Z");
    const d = await (await revision(JEFE)).json();
    expect(d.crecer.volver).toHaveLength(1);
    expect(d.crecer.volver[0]).toMatchObject({ id: "902", nombre: "Abierto", anterior: 8, aqui: true });
    expect(d.crecer.volver[0].texto).toMatch(/Se subió el 2 nov de 8,00.*a 10,00.*más que tu número mágico.*Vuelve a 8,00/);
    expect(d.crecer.resumen).toBe("1 para volver atrás.");
    // Y Claude lo recibe al final de revisar_campanas (el mismo plan, en texto). Sólo lectura: ni un POST a Meta.
    expect(llamadas.every((l) => l.metodo === "GET")).toBe(true);
  });

  it("un colaborador sólo ve sus clientes, y es una lectura de D1: nada de Meta", async () => {
    expect(await pendientes(COLAB)).toEqual([]);
    expect(llamadas).toEqual([]);
  });
});

describe("el cron: lo grave de cada día", () => {
  const avisos = () => db.sqlite.prepare("select user_id, tipo, texto, enlace from avisos order by texto, user_id").all();
  const alertas = () => JSON.parse(db.sqlite.prepare("select alertas from anuncios_clientes where client_id = 'c1'").get().alertas);
  const a = (iso) => new Date(iso);

  it("antes de las 7:00 de Panamá no mira nada; después, un cliente, con seis llamadas, y avisa lo grave", async () => {
    await conNumeros();
    llamadas.length = 0;
    expect(await revision3qPendiente(env, a("2026-11-06T11:00:00.000Z"))).toBe(0); // 6:00 en Panamá
    expect(llamadas).toEqual([]);
    gastoAyer = 0;
    estadoAnuncio = "DISAPPROVED";
    expect(await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"))).toBe(1); // 9:00
    // Las campañas, los anuncios encendidos (con su creativo), lo de 7 días por campaña y, para «En pauta» (entrega 7),
    // lo de cada anuncio en 7 y 30 días, y la serie diaria por campaña. La serie va 14 días atrás (antes, 4) para comparar
    // los eventos del píxel de esta semana con la anterior SIN otra llamada.
    // Y, como hay un anuncio rechazado, su motivo: se pide con el texto del anuncio y, como aquí Meta rechaza un campo,
    // se repite UNA vez sin el texto. Ocho en total.
    expect(llamadas).toHaveLength(8);
    expect(llamadas.filter((l) => l.params.ids).map((l) => [l.params.ids, l.params.fields])).toEqual([
      ["9021", "ad_review_feedback,issues_info,creative{body,title}"], ["9021", "ad_review_feedback,issues_info"],
    ]);
    expect(llamadas.find((l) => l.params.time_increment).params.time_range).toBe('{"since":"2026-10-23","until":"2026-11-05"}');
    const lista = avisos();
    // No gastó ayer y un anuncio rechazado (la campaña 700 gasta y tiene conversaciones; nadie con el doble sin una).
    expect([...new Set(lista.map((x) => x.texto))]).toEqual([
      "La campaña «Café · Presentación · Octubre» de Café Luna está activa y ayer no gastó nada: puede estar en revisión, sin método de pago o con un público muy chico.",
      "Meta rechazó el anuncio «Foto» de «Café · Presentación · Octubre» de Café Luna: el motivo está en el Ads Manager.",
    ]);
    // A quien lleva al cliente: el administrador y el editor; ni el colaborador de otro cliente ni quien sólo mira.
    expect([...new Set(lista.map((x) => x.user_id))].sort()).toEqual([EDITOR, JEFE]);
    expect(lista[0]).toMatchObject({ tipo: "campanas", enlace: "/cliente/c1/resultados/anuncios" });
    expect(alertas()).toMatchObject({ fecha: "2026-11-06", claves: ["sin-gasto:800", "rechazado:9021"] });
    // Una vez al día: la siguiente vuelta ya no lo mira.
    llamadas.length = 0;
    expect(await revision3qPendiente(env, a("2026-11-06T16:00:00.000Z"))).toBe(0);
    expect(llamadas).toEqual([]);
  });

  it("un rechazado llega con el motivo de Meta y qué corregir; sin rechazados no se pregunta nada de más", async () => {
    await conNumeros();
    llamadas.length = 0;
    estadoAnuncio = "DISAPPROVED";
    motivoRechazo = { "Personal Attributes": "Ads must not imply personal attributes." };
    expect(await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"))).toBe(1);
    const textos = avisos().map((x) => x.texto);
    expect(textos.some((t) => /Meta rechazó el anuncio «Foto».*por sus políticas: «Personal Attributes: Ads must not imply personal attributes\.»\. No le digas a quien lee/.test(t))).toBe(true);
    // La revisión de la pantalla lo trae en el anuncio: el veredicto con el motivo y los pasos.
    const r = await (await revision(JEFE)).json();
    const foto = r.campanas.flatMap((c) => c.anuncios ?? []).find((x) => x.id === "9021");
    expect(foto.veredicto.motivo).toMatch(/rechazó este anuncio por sus políticas.*Personal Attributes/);
    expect(foto.semaforo.pasos.join(" ")).toMatch(/anuncio NUEVO desde Anuncios → Crear/);
    // Sin ningún rechazado, ni una petición de motivos.
    estadoAnuncio = "ACTIVE";
    llamadas.length = 0;
    await revision(JEFE);
    expect(llamadas.some((l) => l.params.ids)).toBe(false);
  });

  it("al día siguiente lo mira otra vez, pero lo ya avisado no se repite; lo nuevo, sí", async () => {
    await conNumeros();
    estadoAnuncio = "DISAPPROVED";
    await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"));
    const antes = avisos().length;
    expect(await revision3qPendiente(env, a("2026-11-07T14:00:00.000Z"))).toBe(1);
    expect(avisos().length).toBe(antes);
    expect(alertas().fecha).toBe("2026-11-07");
    gastoAyer = 0;
    await revision3qPendiente(env, a("2026-11-08T14:00:00.000Z"));
    expect(avisos().length).toBe(antes + 2);
  });

  it("el doble del número mágico gastado sin una conversación también es grave", async () => {
    await conNumeros();
    vi.stubGlobal("fetch", vi.fn(async (e, init) => {
      const u = new URL(String(e));
      if (u.pathname.endsWith("/act_111/insights")) {
        llamadas.push({ ruta: "/act_111/insights", params: Object.fromEntries(u.searchParams) });
        return respuesta({ data: [{ campaign_id: "700", spend: "4", actions: [] }] });
      }
      return falso(e, init);
    }));
    await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"));
    const textos = avisos().map((x) => x.texto);
    // (Intl separa la cifra de «US$» con un espacio duro: \s lo admite.)
    expect(textos.some((t) => /^«Sofás sin etapa» de Café Luna gastó 4,00\sUS\$ en 7 días sin una conversación \(el número mágico es 0,70\sUS\$\)\.$/.test(t))).toBe(true);
    expect(alertas().claves).toEqual(["sin-resultado:700"]);
  });

  it("si Meta falla, se apunta el error y no se vuelve a mirar ese día", async () => {
    rechazar = ["id"];
    expect(await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"))).toBe(1);
    expect(alertas()).toMatchObject({ fecha: "2026-11-06" });
    expect(alertas().error).toMatch(/not valid/);
    expect(avisos()).toEqual([]);
    expect(await revision3qPendiente(env, a("2026-11-06T15:00:00.000Z"))).toBe(0);
  });

  it("sin Meta configurado, ni pregunta a la base", async () => {
    delete env.META_APP_ID;
    expect(await revision3qPendiente(env, a("2026-11-06T14:00:00.000Z"))).toBe(0);
  });
});

describe("el asistente y Claude (MCP)", () => {
  it("revisar_campanas: sólo lectura, la misma revisión en texto, y no la marca como revisada", async () => {
    await conNumeros();
    expect(DEFINICIONES.map((d) => d.name)).toContain("revisar_campanas");
    expect(HERRAMIENTAS_MCP.find((h) => h.name === "revisar_campanas").annotations.readOnlyHint).toBe(true);
    const acceso = crearAcceso(db, JEFE);
    const mcp = crearHerramientasMCP({ env, acceso, usuario: { id: JEFE, nombre: "Juan" } });
    const r = await mcp.llamar("revisar_campanas", { cliente: "Café" });
    expect(r.isError).toBeUndefined();
    expect(r.content[0].text).toMatch(/Revisión 3Q de las campañas de Café Luna/);
    expect(r.content[0].text).toMatch(/Número mágico \(el mismo para todas las etapas\): costo por conversación/);
    expect(r.content[0].text).toMatch(/«Café · Presentación · Octubre» · Presentación/);
    // Por qué ganó el mejor anuncio, con la comparación a la vista; la duda no se inventa: aquí no hay estudio ni ángulo.
    expect(r.content[0].text).toMatch(/Reel bebé[\s\S]*No se sabe qué duda responde/);
    expect(db.sqlite.prepare("select revisada_at from anuncios_clientes where client_id = 'c1'").get().revisada_at).toBeNull();
    // El asistente de la aplicación, igual; sin cuenta publicitaria, el motivo vuelve como error de la herramienta.
    const ej = crearEjecutor({ env, acceso });
    const ok = await ej.ejecutar({ id: "t1", name: "revisar_campanas", input: { cliente: "Café Luna" } });
    expect(ok.content).toMatch(/Q2|Q3|Número mágico/);
    const sin = await ej.ejecutar({ id: "t2", name: "revisar_campanas", input: { cliente: "Dcasa" } });
    expect(sin).toMatchObject({ is_error: true });
    expect(sin.content).toMatch(/cuenta publicitaria/);
    expect(llamadas.every((l) => l.metodo === "GET")).toBe(true);
  });
});

describe("el informe de anuncios: lo que ve sólo la agencia", () => {
  it("el % de mensajes, el CTR único y el número mágico frente al real, del total del mes", async () => {
    await conNumeros();
    const a = await agenciaDelMes(crearAcceso(db, JEFE), "c1", fila(100, 40, { unicos: 160 }));
    expect(a).toMatchObject({ pctMensajes: 25, ctrUnico: 3.3, real: 2.5, objetivo: 0.7, valor: 0.7, metrica: "Costo por conversación" });
    expect(await agenciaDelMes(crearAcceso(db, JEFE), "c1", null)).toBeNull();
  });

  it("el enlace del cliente no lo lleva", async () => {
    db.sqlite.prepare("insert into informes_anuncios (id, owner_id, client_id, mes, estado, contenido, testigo, compartido) values (?,?,?,?,?,?,?,?)")
      .run("c1:2026-10", JEFE, "c1", "2026-10", "listo", JSON.stringify({ cifras: { kpis: {} }, analisis: {}, agencia: { pctMensajes: 25 }, avisos: ["x"] }), "t".repeat(32), 1);
    const r = await worker.fetch(new Request(`https://calendarios.test/api/publico-informe-anuncios/${"t".repeat(32)}`), env);
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toMatch(/pctMensajes|agencia/);
  });
});

describe("lo que se ve día a día (la serie diaria: src/lib/alertas3q.js)", () => {
  // Del 23 de octubre al 5 de noviembre (hoy es el 6): la campaña 800 gasta 40 $ al día; hasta el 2 llegan
  // conversaciones y del 3 al 5 hay clics y ninguna. El anuncio 9031 se cansa: CTR del 3 % sus tres primeros días y del
  // 1,5 % los últimos siete.
  const dias = [];
  for (let d = new Date("2026-10-23T12:00:00Z"); d <= new Date("2026-11-05T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  const deCampana = (f) => ({
    date_start: f, date_stop: f, campaign_id: "800", campaign_name: "Café · Presentación · Octubre", objective: "OUTCOME_ENGAGEMENT",
    spend: "40", impressions: "4000", clicks: "40", inline_link_clicks: "20", actions: [{ action_type: ACCION_MENSAJE, value: f < "2026-11-03" ? "4" : "0" }],
  });
  const deAnuncio = (f, i) => ({
    date_start: f, date_stop: f, ad_id: "9031", ad_name: "Reel viejo", adset_id: "901", campaign_id: "800",
    spend: "5", impressions: i < 3 ? "1000" : "400", clicks: "0", inline_link_clicks: i < 3 ? "30" : f >= "2026-10-30" ? "6" : "12", actions: [],
  });

  it("la revisión dice el ritmo de gasto frente al plan del mes, el destino roto y el anuncio que se cansa", async () => {
    await conNumeros();
    diario = { campaign: dias.map(deCampana), ad: dias.map(deAnuncio) };
    const d = await (await revision()).json();
    // El plan del mes: la inversión de los números (2.000 × 35 % = 700 $) más la temporada de Black Friday.
    expect(d.presupuestoMes.total).toBeGreaterThan(700);
    const tipos = d.alertasDia.map((a) => a.tipo);
    expect(tipos).toEqual(expect.arrayContaining(["ritmo", "destino-roto", "cansado"]));
    const ritmo = d.alertasDia.find((a) => a.tipo === "ritmo");
    // Del 1 al 5: 200 $ gastados cuando tocaban unos 123.
    expect(ritmo).toMatchObject({ semaforo: { id: "mala", texto: "Mala" }, cifras: { gastado: 200, pasados: 5 } });
    expect(d.alertasDia.find((a) => a.tipo === "destino-roto").porque).toMatch(/60 clics y 0 conversaciones/);
    expect(d.alertasDia.every((a) => a.semaforo.texto && a.porque && a.pasos.length)).toBe(true);
    expect(d.avisoDia).toBe("");
  });

  it("si la serie falla, la revisión sale igual y lo dice", async () => {
    vi.stubGlobal("fetch", vi.fn(async (e, init) => {
      const u = new URL(String(e));
      if (u.searchParams.get("time_increment")) return respuesta({ error: { message: "(#100) time_increment", code: 100 } }, 400);
      return falso(e, init);
    }));
    const d = await (await revision()).json();
    expect(d.campanas.length).toBe(2);
    expect(d.alertasDia.filter((a) => a.tipo !== "formato")).toEqual([]);
    expect(d.avisoDia).toMatch(/serie de cada día/);
  });

  it("el cron avisa el destino roto y el gasto muy adelantado, una vez", async () => {
    await conNumeros();
    diario = { campaign: dias.map(deCampana), ad: [] };
    await revision3qPendiente(env, new Date("2026-11-06T14:00:00.000Z"));
    const textos = db.sqlite.prepare("select distinct texto from avisos").all().map((x) => x.texto);
    expect(textos.some((t) => /^«Café · Presentación · Octubre» de Café Luna: 60 clics y ninguna conversación en 3 días/.test(t))).toBe(true);
    expect(textos.some((t) => /van [\d,]+ % por encima del plan del mes: 200,00/.test(t))).toBe(true);
    const claves = JSON.parse(db.sqlite.prepare("select alertas from anuncios_clientes where client_id = 'c1'").get().alertas).claves;
    expect(claves).toEqual(expect.arrayContaining(["destino-roto:800", "ritmo:2026-11"]));
  });
});

describe("consejos que llevan a la acción: lo que la revisión le da a la pantalla", () => {
  // Un cliente que vende por la WEB. Del 23 al 29 de octubre el píxel registra 8 compras al día (56 en la semana: la
  // alarma de caída pide 50 o más); del 30 al 5 de noviembre, 1 (la gente llega igual: mismas visitas, mismo gasto).
  // `despues`: las compras de cada día de la última semana (0 = el evento DESAPARECE).
  const WEB = { ...NUMEROS, destino: "web" };
  const dias = [];
  for (let d = new Date("2026-10-23T12:00:00Z"); d <= new Date("2026-11-05T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  const acciones = (a) => Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) }));
  const deCampanaCon = (despues) => (f) => ({
    date_start: f, date_stop: f, campaign_id: "800", campaign_name: "Café · Presentación · Octubre", objective: "OUTCOME_SALES",
    spend: "40", impressions: "4000", clicks: "40", inline_link_clicks: "30",
    actions: acciones({ landing_page_view: 30, view_content: 20, add_to_cart: 10, initiate_checkout: 8, ...(f < "2026-10-30" ? { purchase: 8 } : despues ? { purchase: despues } : {}) }),
  });
  const deCampana = deCampanaCon(1);
  const conNegocio = (negocio) => pedir(JEFE, "/anuncios/clientes/c1/negocio", { method: "PUT", body: { negocio } });

  it("dice qué clase de negocio es, por dónde vende y si tiene kit de WhatsApp (sin mandar sus números de más)", async () => {
    await conNumeros();
    const d = await (await revision()).json();
    expect(d.negocio).toEqual({ tipo: "productos", destino: "whatsapp" });
    expect(d.kitWhatsApp).toBe(false);
    db.sqlite.prepare("update anuncios_clientes set kit_whatsapp = ? where client_id = 'c1'").run(JSON.stringify({ bienvenida: "¡Hola! Gracias por escribir a Café Luna." }));
    expect((await (await revision()).json()).kitWhatsApp).toBe(true);
  });

  it("el píxel por evento: las compras de esta semana frente a la anterior, de la serie que ya se lee (15 llamadas: ni una más)", async () => {
    await conNegocio(WEB);
    diario = { campaign: dias.map(deCampana), ad: [] };
    llamadas.length = 0;
    const d = await (await revision()).json();
    // Las 14 de siempre y la del píxel (que ya existía para la web): la comparación por evento no añade ninguna.
    expect(llamadas).toHaveLength(15);
    expect(llamadas.filter((l) => l.ruta === "/act_111/adspixels")).toHaveLength(1);
    const alerta = d.alertasDia.find((a) => a.tipo === "pixel-evento");
    expect(alerta).toMatchObject({ grave: true, semaforo: { id: "mala" }, clave: "pixel:evento:compra" });
    expect(alerta.eventos).toEqual([{ id: "compra", nombre: "compras", antes: 56, ahora: 7, caida: 87.5 }]);
    expect(alerta.titulo).toBe("El píxel registró un 87,5 % menos de compras que la semana anterior");
    expect(alerta.porque).toMatch(/Los pagos iniciados no bajaron/);
    expect(alerta.pasos.length).toBeGreaterThan(1);
    expect(d.negocio.destino).toBe("web");
    expect(d.pixel).toMatchObject({ leido: true, pixeles: [{ id: "555" }], enUso: ["555"], aviso: "" });
  });

  it("un evento que DESAPARECE (cero compras en 7 días con 56 la semana anterior) es la alerta fuerte: en la revisión y a la campana", async () => {
    await conNegocio(WEB);
    diario = { campaign: dias.map(deCampanaCon(0)), ad: [] };
    const d = await (await revision()).json();
    const alerta = d.alertasDia.find((a) => a.tipo === "pixel-evento");
    expect(alerta).toMatchObject({ grave: true, desaparecio: true, semaforo: { id: "mala" }, clave: "pixel:desaparece:compra" });
    expect(alerta.titulo).toBe("El píxel dejó de registrar compras: ninguna en 7 días (la semana anterior, 56)");
    expect(alerta.eventos).toEqual([{ id: "compra", nombre: "compras", antes: 56, ahora: 0, caida: 100, desaparecio: true }]);
    // El cron lo lleva a la campana con las mismas llamadas de siempre (seis y la del píxel).
    llamadas.length = 0;
    await revision3qPendiente(env, new Date("2026-11-06T14:00:00.000Z"));
    expect(llamadas).toHaveLength(7);
    const textos = db.sqlite.prepare("select distinct texto from avisos").all().map((x) => x.texto);
    expect(textos.some((t) => /^Café Luna: el píxel dejó de registrar compras: ninguna en 7 días \(la semana anterior, 56\)\. Haz tú ese paso en la web/.test(t))).toBe(true);
    expect(JSON.parse(db.sqlite.prepare("select alertas from anuncios_clientes where client_id = 'c1'").get().alertas).claves).toContain("pixel:desaparece:compra");
  });

  it("con menos de 50 la semana anterior, una caída no suena (de 42 a 7 es poco volumen para decir nada)", async () => {
    await conNegocio(WEB);
    const pocas = (f) => ({ ...deCampana(f), actions: acciones({ landing_page_view: 30, view_content: 20, add_to_cart: 10, initiate_checkout: 8, purchase: f < "2026-10-30" ? 6 : 1 }) });
    diario = { campaign: dias.map(pocas), ad: [] };
    const d = await (await revision()).json();
    expect(d.alertasDia.some((a) => a.tipo === "pixel-evento")).toBe(false);
  });

  it("con varios píxeles se mira el que USAN las campañas (el del conjunto, en la misma lectura); si no se sabe, se dice", async () => {
    await conNegocio(WEB);
    // Dos píxeles: uno viejo que calló hace semanas y el de la tienda, que registra.
    pixeles = [{ id: "444", name: "Píxel viejo", last_fired_time: "2026-10-01T00:00:00+0000" }, { id: "555", name: "Píxel web", last_fired_time: "2026-11-06T14:30:00+0000" }];
    // Las campañas usan el VIEJO: aunque el otro registre, se avisa (antes, con que uno registrara, no decía nada).
    pixelDeConjunto = "444";
    llamadas.length = 0;
    let d = await (await revision()).json();
    expect(llamadas.filter((l) => l.ruta === "/act_111/adsets")).toHaveLength(1);
    expect(llamadas.find((l) => l.ruta === "/act_111/adsets").params.fields).toMatch(/learning_stage_info,promoted_object$/);
    expect(d.pixel).toMatchObject({ enUso: ["444"], aviso: "" });
    const callado = d.alertasDia.find((a) => a.tipo === "pixel-callado");
    expect(callado).toMatchObject({ pixelId: "444" });
    expect(callado.titulo).toMatch(/^El píxel «Píxel viejo» que usan las campañas no registra nada desde hace/);
    // Las campañas usan el de la tienda: el viejo callado no molesta.
    pixelDeConjunto = "555";
    d = await (await revision()).json();
    expect(d.pixel.enUso).toEqual(["555"]);
    expect(d.alertasDia.some((a) => a.tipo === "pixel-callado")).toBe(false);
    // Ningún conjunto dice su píxel (o Meta no deja leerlo): se miran todos y queda el aviso para confirmarlo.
    pixelDeConjunto = null;
    d = await (await revision()).json();
    expect(d.pixel.enUso).toEqual([]);
    expect(d.pixel.aviso).toMatch(/tiene 2 píxeles y no se pudo saber cuál usan las campañas/);
  });

  it("si Meta rechaza el píxel del conjunto (#100), se repite sin él y no se pierde el aprendizaje ni nada de lo de siempre", async () => {
    await conNegocio(WEB);
    pixeles = [{ id: "444", name: "Píxel viejo", last_fired_time: "2026-10-01T00:00:00+0000" }, { id: "555", name: "Píxel web", last_fired_time: "2026-11-06T14:30:00+0000" }];
    pixelDeConjunto = "444";
    rechazar = ["promoted_object"];
    llamadas.length = 0;
    const d = await (await revision()).json();
    const deConjuntos = llamadas.filter((l) => l.ruta === "/act_111/adsets");
    // Dos lecturas de conjuntos: con el píxel (rechazada) y otra vez sin él, que conserva el aprendizaje.
    expect(deConjuntos).toHaveLength(2);
    expect(deConjuntos[0].params.fields).toMatch(/promoted_object/);
    expect(deConjuntos[1].params.fields).toMatch(/learning_stage_info$/);
    expect(deConjuntos[1].params.fields).not.toMatch(/promoted_object/);
    expect(d.leidoCon).not.toBe("basico");
    expect(d.pixel.enUso).toEqual([]);
    expect(d.pixel.aviso).toMatch(/no se pudo saber cuál usan/);
    expect(d.campanas.find((c) => c.id === "800").conjuntos.length).toBe(2);
  });

  it("lo que hacen las campañas no coincide con la ficha: lo dice arriba (`desajuste`), sin cambiar nada", async () => {
    // La ficha dice que vende por WhatsApp y las campañas buscan conversaciones: coincide.
    await conNumeros();
    expect((await (await revision()).json()).desajuste).toBeNull();
    // La ficha dice que vende sólo por la web y todo el gasto busca conversaciones de WhatsApp: se avisa.
    await conNegocio(WEB);
    const antes = db.sqlite.prepare("select negocio from anuncios_clientes where client_id = 'c1'").get().negocio;
    const d = await (await revision()).json();
    expect(d.desajuste).toMatchObject({ tono: "aviso", hacen: "whatsapp", arreglo: { etiqueta: "Revisar los números del negocio", ir: ["marca", "negocio"] } });
    expect(d.desajuste.texto).toMatch(/conversaciones de WhatsApp/);
    // Sólo avisa: la ficha queda como estaba.
    expect(db.sqlite.prepare("select negocio from anuncios_clientes where client_id = 'c1'").get().negocio).toBe(antes);
  });

  it("¿funcionó el cambio? Lo que se cambió desde aquí hace 7–14 días, con las ventanas ya leídas (ni una llamada más)", async () => {
    await conNumeros();
    // Los últimos 14 días, distintos de los 30: así hay un «antes» (los días 15 a 30).
    insights14 = (nivel) => (nivel === "campaign" ? [{ campaign_id: "800", ...fila(80, 55) }, { campaign_id: "700", ...fila(10, 5) }]
      : nivel === "adset" ? [{ campaign_id: "800", adset_id: "901", ...fila(40, 50) }, { campaign_id: "800", adset_id: "902", ...fila(40, 5) }]
        : [{ campaign_id: "800", adset_id: "901", ad_id: "9011", ...fila(15, 10) }, { campaign_id: "800", adset_id: "902", ad_id: "9021", ...fila(25, 3) }]);
    const apuntar = db.sqlite.prepare("insert into historial_anuncios (id, owner_id, client_id, campana_id, accion, usuario_id, nombre, detalle, created_at) values (?,?,?,?,?,?,?,?,?)");
    // Hace 9 días se subió «Intereses» de 8 a 10 al día; ayer se tocó otra cosa (todavía es pronto para juzgarla).
    apuntar.run("h-sube", JEFE, "c1", "901", "presupuesto", JEFE, "Juan", JSON.stringify({ nombre: "Intereses", resumen: "De 8 a 10", antes: 8, despues: 10 }), "2026-10-28T15:00:00.000Z");
    apuntar.run("h-ayer", JEFE, "c1", "902", "presupuesto", JEFE, "Juan", JSON.stringify({ nombre: "Abierto", resumen: "De 10 a 12", antes: 10, despues: 12 }), "2026-11-05T15:00:00.000Z");
    llamadas.length = 0;
    const d = await (await revision(JEFE)).json();
    expect(llamadas).toHaveLength(14);
    expect(d.efectos).toHaveLength(1);
    // Antes (días 15 a 30): 40 $ y 40 conversaciones (1 $ c/u); después (7 días): 20 $ y 25 (0,80 $): un 20 % menos.
    expect(d.efectos[0]).toMatchObject({ accion: "presupuesto", dias: 9, resultado: "mejor", cambio: -20, sobre: { nivel: "conjunto", id: "901", mismo: true } });
    expect(d.efectos[0].titulo).toMatch(/^Cambiaste el presupuesto de «Intereses» hace 9 días \(de 8,00.*a 10,00.*al día\): va mejor$/);
    expect(d.efectos[0].texto).toMatch(/Cada conversación cuesta 0,80.*antes del cambio costaba 1,00.*un 20 % menos/);
    // Sin cambios de esa edad, la lista va vacía.
    db.sqlite.prepare("delete from historial_anuncios").run();
    expect((await (await revision(JEFE)).json()).efectos).toEqual([]);
  });

  it("si el píxel calla, eso ya lo dice todo: no se añade el aviso por evento", async () => {
    await conNegocio(WEB);
    pixeles = [{ id: "555", name: "Píxel web", last_fired_time: "2026-11-01T00:00:00+0000" }];
    diario = { campaign: dias.map(deCampana), ad: [] };
    const tipos = (await (await revision()).json()).alertasDia.map((a) => a.tipo);
    expect(tipos).toContain("pixel-callado");
    expect(tipos).not.toContain("pixel-evento");
  });

  it("el cron: un evento que se hunde va a la campana, con las mismas llamadas de siempre (seis y la del píxel)", async () => {
    await conNegocio(WEB);
    diario = { campaign: dias.map(deCampana), ad: [] };
    llamadas.length = 0;
    await revision3qPendiente(env, new Date("2026-11-06T14:00:00.000Z"));
    expect(llamadas).toHaveLength(7);
    expect(llamadas.filter((l) => l.params.time_increment)).toHaveLength(1);
    const textos = db.sqlite.prepare("select distinct texto from avisos").all().map((x) => x.texto);
    expect(textos.some((t) => /^Café Luna: el píxel registró un 87,5 % menos de compras que la semana anterior\. Haz tú ese paso en la web/.test(t))).toBe(true);
    const claves = JSON.parse(db.sqlite.prepare("select alertas from anuncios_clientes where client_id = 'c1'").get().alertas).claves;
    expect(claves).toContain("pixel:evento:compra");
    // Al día siguiente sigue igual: no se repite el aviso.
    const antes = db.sqlite.prepare("select count(*) as n from avisos where texto like '%píxel registró%'").get().n;
    await revision3qPendiente(env, new Date("2026-11-07T14:00:00.000Z"));
    expect(db.sqlite.prepare("select count(*) as n from avisos where texto like '%píxel registró%'").get().n).toBe(antes);
  });

  it("una caída pequeña (o de un cliente de WhatsApp) no va a la campana", async () => {
    await conNumeros(); // WhatsApp: el píxel no se mira
    diario = { campaign: dias.map(deCampana), ad: [] };
    await revision3qPendiente(env, new Date("2026-11-06T14:00:00.000Z"));
    expect(llamadas.filter((l) => l.ruta === "/act_111/adspixels")).toHaveLength(0);
    expect(db.sqlite.prepare("select count(*) as n from avisos where texto like '%píxel registró%'").get().n).toBe(0);
  });
});
