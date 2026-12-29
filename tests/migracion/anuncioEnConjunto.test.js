import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { cifrarMeta } from "../../worker/lib/meta.js";

// ============================================================
// Un anuncio nuevo en un conjunto que ya corre (o en lugar de uno viejo), contra una D1 de verdad y una Meta de mentira
//
//   POST /api/anuncios/clientes/:c/conjuntos/:id/anuncios
//
// Lo que importa, por orden de gravedad:
//
//   1. Sin `confirmado: true` no se escribe NADA en Meta (409 con el resumen), y con algo en rojo tampoco (422).
//   2. El anuncio nace en PAUSED. Encender es de quien puede lanzar (403), y es otra llamada, después.
//   3. Un conjunto de otra cuenta publicitaria no existe (404), y el anuncio que se reemplaza es de ESE conjunto.
//   4. El viejo se pausa sólo cuando el nuevo ya existe; si pausar falla, el nuevo queda y se dice.
//
// Ninguna petición sale a Internet: el `fetch` falso revienta con cualquier host que no sea el de la Graph API.
// SIN PROBAR CONTRA META REAL: Meta contesta aquí como dice su documentación.
// ============================================================

const JEFE = "u-jefe";
const EDITOR = "u-editor";
const LANZA = "u-lanza";
const OTRA = "u-otra";
const TESTIGO = { [JEFE]: "t-jefe", [EDITOR]: "t-editor", [LANZA]: "t-lanza", [OTRA]: "t-otra" };

let db;
let env;
let llamadas;
let objetos;
let fallar;

const respuesta = (datos, estado = 200) => new Response(JSON.stringify(datos), { status: estado, headers: { "content-type": "application/json" } });
const noExiste = () => respuesta({ error: { message: "Unsupported get request", code: 100 } }, 400);

/** Lo que contesta Meta, según su documentación. */
async function meta(entrada, init = {}) {
  const u = new URL(String(entrada));
  if (u.hostname !== "graph.facebook.com") throw new Error(`Petición a Internet en un test: ${u.href}`);
  const metodo = init.method ?? "GET";
  const cuerpo = init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
  const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
  llamadas.push({ metodo, ruta, params: Object.fromEntries(u.searchParams), cuerpo });
  const falla = fallar.find((f) => f.metodo === metodo && f.ruta === ruta && (!f.si || f.si(cuerpo)));
  if (falla) return respuesta({ error: falla.error ?? { message: "Meta dijo que no", code: 1487390 } }, 400);

  if (ruta === "/act_111/adcreatives" && metodo === "POST") return respuesta({ id: "9020" });
  if (ruta === "/act_111/ads" && metodo === "POST") {
    objetos["9030"] = { id: "9030", name: cuerpo.name, account_id: "111", adset_id: cuerpo.adset_id, status: cuerpo.status };
    return respuesta({ id: "9030" });
  }
  const id = ruta.slice(1);
  if (!/^\d+$/.test(id)) return respuesta({ error: { message: `ruta no prevista: ${ruta}`, code: 100 } }, 400);
  const o = objetos[id];
  if (metodo === "GET") {
    if (!o) return noExiste();
    // Pedirle a un anuncio los campos de un conjunto es un #100 de Meta.
    if (o.adset_id && (u.searchParams.get("fields") ?? "").includes("destination_type")) return noExiste();
    return respuesta(o);
  }
  if (metodo === "POST") {
    if (o) o.status = cuerpo.status;
    return respuesta({ success: true });
  }
  if (metodo === "DELETE") { delete objetos[id]; return respuesta({ success: true }); }
  return noExiste();
}

async function sembrar() {
  const s = db.sqlite;
  for (const id of [JEFE, EDITOR, LANZA, OTRA]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(EDITOR, JEFE, "editor", "Ana", "#123456");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, puede_lanzar) values (?,?,?,?,?,1)").run(LANZA, JEFE, "editor", "Leo", "#654321");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#abcdef");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Café Luna");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JEFE, "Dcasa");
  s.prepare("insert into integracion_meta (id, owner_id, nombre, token_cifrado, origen, permisos) values (?,?,?,?,?,?)")
    .run(JEFE, JEFE, "Juan", await cifrarMeta(env, "token-persona"), "https://calendarios.test", JSON.stringify(["ads_read", "ads_management"]));
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id) values (?,?,?,?,?)").run("fb1", JEFE, "facebook", "PAGINA1", "c1");
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id) values (?,?,?,?,?)").run("ig1", JEFE, "instagram", "IG1", "c1");
  s.prepare("insert into cuentas_anuncios (id, owner_id, externo_id, nombre, moneda, zona_horaria, estado, minimo_diario, client_id) values (?,?,?,?,?,?,?,?,?)")
    .run(`${JEFE}:act_111`, JEFE, "act_111", "Café Luna Ads", "USD", "America/Panama", 1, 100, "c1");
}

const pedir = (quien, ruta, body) =>
  worker.fetch(new Request(`https://calendarios.test/api/anuncios${ruta}`, {
    method: "POST", headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}),
  }), env);

const RUTA = "/clientes/c1/conjuntos/901/anuncios";
const anuncio = (cambios = {}) => ({
  formato: "unico", nombre: "", medio: { clave: "clientes/c1/estudio/foto.png", tipo: "imagen", hash: "HASH123" },
  texto: "Ven a probar el café nuevo. Entra y míralo.", titulo: "2x1", descripcion: "", enlace: "https://cafe.pa", boton: "LEARN_MORE", tarjetas: [], ...cambios,
});
const escritas = () => llamadas.filter((l) => l.metodo !== "GET");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T15:00:00.000Z"));
  db = d1EnMemoria();
  env = { DB: db, MEDIA: { get: async () => null }, META_APP_ID: "app", META_APP_SECRET: "secreto-meta", ASSETS: { fetch: async () => new Response("") } };
  llamadas = [];
  fallar = [];
  objetos = {
    // El conjunto del cliente, a la web, con dos anuncios corriendo.
    901: { id: "901", name: "Intereses", account_id: "111", status: "ACTIVE", destination_type: "WEBSITE", daily_budget: "667", campaign: { id: "800", name: "Dic · Tráfico", objective: "OUTCOME_TRAFFIC", status: "ACTIVE" } },
    903: { id: "903", name: "Testimonio", account_id: "111", adset_id: "901", status: "ACTIVE" },
    // Otro conjunto de la misma cuenta, con su anuncio.
    911: { id: "911", name: "Similares", account_id: "111", status: "ACTIVE", destination_type: "WEBSITE", daily_budget: "500", campaign: { id: "800", name: "Dic · Tráfico", objective: "OUTCOME_TRAFFIC", status: "ACTIVE" } },
    913: { id: "913", name: "De otro conjunto", account_id: "111", adset_id: "911", status: "ACTIVE" },
    // Un conjunto de OTRA cuenta publicitaria.
    951: { id: "951", name: "Ajeno", account_id: "999", status: "ACTIVE", destination_type: "WEBSITE", campaign: { id: "850", name: "Ajena", objective: "OUTCOME_TRAFFIC", status: "ACTIVE" } },
    953: { id: "953", name: "Anuncio ajeno", account_id: "999", adset_id: "951", status: "ACTIVE" },
  };
  vi.stubGlobal("fetch", vi.fn(meta));
  await sembrar();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("agregar un anuncio a un conjunto que ya corre", () => {
  it("sin `confirmado` no crea nada: 409 con el resumen de lo que se va a crear", async () => {
    for (const confirmado of [undefined, "true", 1]) {
      const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), confirmado });
      expect(res.status).toBe(409);
      const { confirmar } = await res.json();
      expect(confirmar.resumen).toBe("Se crea 1 anuncio en el conjunto «Intereses» de la campaña «Dic · Tráfico», en pausa. No gasta hasta que lo enciendas.");
      expect(confirmar).toMatchObject({ conjunto: "Intereses", campana: "Dic · Tráfico", encender: false, reemplazaA: null });
    }
    expect(escritas()).toEqual([]);
    expect(db.sqlite.prepare("select count(*) n from historial_anuncios").get().n).toBe(0);
  });

  it("con algo en rojo en la revisión: 422 con los puntos, y no toca Meta", async () => {
    // Una frase que le habla a la persona de su cuerpo: Meta la rechaza.
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio({ texto: "¿Tienes sobrepeso? Entra y mira el plan." }), confirmado: true });
    expect(res.status).toBe(422);
    const r = await res.json();
    expect(r.puntos.map((p) => p.id)).toEqual(["personal:0"]);
    expect(r.error).toMatch(/un punto en rojo/);
    // Lo que le falta al anuncio también es rojo.
    const sinTexto = await pedir(EDITOR, RUTA, { anuncio: anuncio({ texto: "", enlace: "" }), confirmado: true });
    expect(sinTexto.status).toBe(422);
    expect((await sinTexto.json()).puntos.map((p) => p.titulo)).toEqual(["Escribe el texto del anuncio.", "Escribe el enlace completo, con https://."]);
    expect(escritas()).toEqual([]);
  });

  it("un rojo de texto que una persona dio por revisado deja pasar", async () => {
    const cuerpo = { anuncio: anuncio({ texto: "¿Tienes sobrepeso? Entra y mira el plan." }), revisados: ["personal:0"], confirmado: true };
    expect((await pedir(EDITOR, RUTA, cuerpo)).status).toBe(201);
  });

  it("confirmado: crea el creativo y el anuncio EN PAUSA en ese conjunto, lo apunta y no enciende nada", async () => {
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio({ nombre: "Café nuevo · foto" }), confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r).toMatchObject({ id: "9030", creativoId: "9020", nombre: "Café nuevo · foto", estado: "PAUSED", conjuntoId: "901", reemplazo: null });
    expect(r.aviso).toBe("«Café nuevo · foto» quedó creado en pausa en «Intereses». No gasta hasta que lo enciendas.");

    const posts = escritas();
    expect(posts.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["POST /act_111/adcreatives", "POST /act_111/ads"]);
    const historia = JSON.parse(posts[0].cuerpo.object_story_spec);
    expect(historia).toMatchObject({ page_id: "PAGINA1", instagram_user_id: "IG1" });
    expect(historia.link_data).toMatchObject({ image_hash: "HASH123", link: "https://cafe.pa", call_to_action: { type: "LEARN_MORE" } });
    expect(posts[0].cuerpo.url_tags).toBe("utm_source=meta&utm_medium=anuncio&utm_campaign=dic-trafico&utm_content=cafe-nuevo-foto");
    expect(posts[1].cuerpo).toMatchObject({ name: "Café nuevo · foto", adset_id: "901", creative: '{"creative_id":"9020"}', status: "PAUSED" });
    // El token va en el cuerpo, nunca en la dirección.
    for (const l of posts) expect(l.params.access_token).toBeUndefined();

    const h = db.sqlite.prepare("select * from historial_anuncios").all();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ owner_id: JEFE, client_id: "c1", campana_id: "9030", accion: "crear", nombre: "Ana" });
    expect(JSON.parse(h[0].detalle)).toMatchObject({ nombre: "Café nuevo · foto", que: "anuncio", conjunto: "Intereses", campana: "Dic · Tráfico" });
  });

  it("un conjunto a WhatsApp: el botón de mensaje, sin enlace, con la página del cliente", async () => {
    objetos["901"] = { ...objetos["901"], destination_type: "WHATSAPP", promoted_object: { page_id: "PAGINA1" }, campaign: { id: "800", name: "Dic · Presentación", objective: "OUTCOME_ENGAGEMENT", status: "ACTIVE" } };
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio({ enlace: "", boton: "", texto: "El café nuevo ya llegó. Escríbenos." }), confirmado: true });
    expect(res.status).toBe(201);
    const historia = JSON.parse(escritas()[0].cuerpo.object_story_spec);
    expect(historia.link_data).toMatchObject({ link: "https://api.whatsapp.com/send", call_to_action: { type: "WHATSAPP_MESSAGE" } });
    expect(escritas()[0].cuerpo.url_tags).toBeUndefined();
  });

  it("un conjunto que anuncia OTRA página, o que lleva a donde el calendario no sabe, no se toca: 409", async () => {
    objetos["901"] = { ...objetos["901"], destination_type: "WHATSAPP", promoted_object: { page_id: "OTRA_PAGINA" }, campaign: { id: "800", name: "X", objective: "OUTCOME_ENGAGEMENT" } };
    const otra = await pedir(EDITOR, RUTA, { anuncio: anuncio({ enlace: "", texto: "Escríbenos hoy." }), confirmado: true });
    expect(otra.status).toBe(409);
    expect((await otra.json()).error).toMatch(/otra página de Facebook/);
    objetos["901"] = { ...objetos["901"], destination_type: "MESSENGER", promoted_object: undefined };
    const messenger = await pedir(EDITOR, RUTA, { anuncio: anuncio(), confirmado: true });
    expect(messenger.status).toBe(409);
    expect((await messenger.json()).error).toMatch(/Messenger/);
    expect(escritas()).toEqual([]);
  });

  it("un conjunto de OTRA cuenta publicitaria no existe: 404, ni siquiera para revisar", async () => {
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/951/anuncios", { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/951/anuncios/revisar", { anuncio: anuncio() })).status).toBe(404);
    // Un id que no es un conjunto (un anuncio, uno que no existe, basura) tampoco.
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/903/anuncios", { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/404404/anuncios", { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    expect((await pedir(JEFE, "/clientes/c1/conjuntos/901%2Fads/anuncios", { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    expect(escritas()).toEqual([]);
  });

  it("un cliente de otro espacio no existe, y uno sin cuenta publicitaria lo dice", async () => {
    expect((await pedir(OTRA, RUTA, { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    const sinCuenta = await pedir(JEFE, "/clientes/c2/conjuntos/901/anuncios", { anuncio: anuncio(), confirmado: true });
    expect(sinCuenta.status).toBe(409);
    expect((await sinCuenta.json()).error).toMatch(/cuenta publicitaria/);
    expect(llamadas).toEqual([]);
  });

  it("si Meta rechaza el anuncio, el creativo huérfano se borra y el error sale explicado", async () => {
    fallar.push({ metodo: "POST", ruta: "/act_111/ads", error: { message: "Invalid parameter", code: 100, error_user_title: "El anuncio no vale", error_user_msg: "Falta algo" } });
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), confirmado: true });
    expect(res.status).toBe(502);
    expect(escritas().map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["POST /act_111/adcreatives", "POST /act_111/ads", "DELETE /9020"]);
    expect(db.sqlite.prepare("select count(*) n from historial_anuncios").get().n).toBe(0);
  });

  it("si Meta no acepta apagar sus retoques, se crea sin esa parte y se avisa", async () => {
    fallar.push({ metodo: "POST", ruta: "/act_111/adcreatives", si: (c) => Boolean(c.degrees_of_freedom_spec) });
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.retoquesSinApagar).toBe(true);
    expect(r.aviso).toMatch(/retoques automáticos/);
    // Los escalones de crear una campaña: todo apagado → sin los textos con IA → sólo los retoques de siempre → sin apagar nada.
    expect(escritas().map((l) => l.ruta)).toEqual([...Array(4).fill("/act_111/adcreatives"), "/act_111/ads"]);
    expect(r.aviso).toMatch(/Meta dijo: «/);
  });
});

describe("encender: sólo quien puede lanzar, y confirmando", () => {
  it("sin permiso de lanzar no enciende: 403, y no llega a Meta (en pausa sí puede)", async () => {
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), encender: true, confirmado: true });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/No tienes permiso para encender/);
    expect(llamadas).toEqual([]);
    expect((await pedir(EDITOR, RUTA, { anuncio: anuncio(), confirmado: true })).status).toBe(201);
    expect(objetos["9030"].status).toBe("PAUSED");
  });

  it("`encender` tiene que ser el booleano: algo que lo parezca crea en pausa", async () => {
    const res = await pedir(JEFE, RUTA, { anuncio: anuncio(), encender: "true", confirmado: true });
    expect(res.status).toBe(201);
    expect((await res.json()).estado).toBe("PAUSED");
    expect(objetos["9030"].status).toBe("PAUSED");
  });

  it("con permiso, sin confirmar: 409 con lo que va a gastar; confirmado, nace en pausa y se enciende DESPUÉS", async () => {
    const sin = await pedir(LANZA, RUTA, { anuncio: anuncio(), encender: true });
    expect(sin.status).toBe(409);
    const { confirmar, error } = await sin.json();
    expect(error).toMatch(/Encender gasta dinero/);
    expect(confirmar.encender).toBe(true);
    expect(confirmar.resumen).toMatch(/se ENCIENDE.*6,67.*al día\), sin subirlo\.$/);
    expect(escritas()).toEqual([]);

    const res = await pedir(LANZA, RUTA, { anuncio: anuncio(), encender: true, confirmado: true });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ estado: "ACTIVE" });
    const posts = escritas();
    expect(posts.map((l) => `${l.ruta} ${l.cuerpo.status ?? ""}`.trim())).toEqual(["/act_111/adcreatives", "/act_111/ads PAUSED", "/9030 ACTIVE"]);
    expect(db.sqlite.prepare("select accion from historial_anuncios order by rowid").all().map((h) => h.accion)).toEqual(["crear", "activar"]);
  });

  it("si encender falla, el anuncio queda creado en pausa y se dice", async () => {
    fallar.push({ metodo: "POST", ruta: "/9030" });
    const res = await pedir(JEFE, RUTA, { anuncio: anuncio(), encender: true, confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.estado).toBe("PAUSED");
    expect(r.aviso).toMatch(/quedó creado en pausa.*No se pudo encender/);
  });
});

describe("reemplazar un anuncio viejo", () => {
  it("el resumen nombra al viejo, y sin confirmar no se pausa nada", async () => {
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "903" });
    expect(res.status).toBe(409);
    const { confirmar } = await res.json();
    expect(confirmar.reemplazaA).toEqual({ id: "903", nombre: "Testimonio" });
    expect(confirmar.resumen).toMatch(/Y se pausa el anuncio «Testimonio» \(no se borra\): mientras no enciendas el nuevo, ninguno de los dos sale\.$/);
    expect(escritas()).toEqual([]);
    expect(objetos["903"].status).toBe("ACTIVE");
  });

  it("primero se crea el nuevo y sólo después se pausa el viejo (nunca se borra)", async () => {
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "903", confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.nombre).toBe("Testimonio · nuevo 2026-12-28");
    expect(r.reemplazo).toMatchObject({ id: "903", nombre: "Testimonio", pausado: true });
    expect(r.aviso).toMatch(/«Testimonio» quedó en pausa\.$/);
    expect(escritas().map((l) => `${l.metodo} ${l.ruta} ${l.cuerpo.status ?? ""}`.trim())).toEqual(["POST /act_111/adcreatives", "POST /act_111/ads PAUSED", "POST /903 PAUSED"]);
    expect(objetos["903"]).toMatchObject({ status: "PAUSED" });
    const h = db.sqlite.prepare("select campana_id, accion from historial_anuncios order by rowid").all();
    expect(h).toEqual([{ campana_id: "9030", accion: "crear" }, { campana_id: "903", accion: "pausar" }]);
  });

  it("si crear el nuevo falla, el viejo NO se pausa", async () => {
    fallar.push({ metodo: "POST", ruta: "/act_111/ads" });
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "903", confirmado: true });
    expect(res.status).toBe(502);
    expect(objetos["903"].status).toBe("ACTIVE");
    expect(escritas().some((l) => l.ruta === "/903")).toBe(false);
  });

  it("si pausar el viejo falla, el nuevo queda creado y se dice que lo pause la persona", async () => {
    fallar.push({ metodo: "POST", ruta: "/903" });
    const res = await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "903", confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r).toMatchObject({ id: "9030", estado: "PAUSED", reemplazo: { id: "903", pausado: false } });
    expect(r.aviso).toMatch(/El nuevo quedó creado, pero «Testimonio» no se pudo pausar.*páusalo tú/);
    expect(objetos["903"].status).toBe("ACTIVE");
    expect(db.sqlite.prepare("select accion from historial_anuncios").all().map((h) => h.accion)).toEqual(["crear"]);
  });

  it("si se pidió encender el nuevo y no se pudo, el viejo se deja encendido", async () => {
    fallar.push({ metodo: "POST", ruta: "/9030" });
    const res = await pedir(JEFE, RUTA, { anuncio: anuncio(), reemplazaA: "903", encender: true, confirmado: true });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.reemplazo.pausado).toBe(false);
    expect(r.aviso).toMatch(/«Testimonio» sigue encendido/);
    expect(objetos["903"].status).toBe("ACTIVE");
  });

  it("el anuncio a reemplazar tiene que ser de ESE conjunto y de la cuenta del cliente", async () => {
    const deOtroConjunto = await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "913", confirmado: true });
    expect(deOtroConjunto.status).toBe(400);
    expect((await deOtroConjunto.json()).error).toMatch(/otro conjunto/);
    expect((await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "953", confirmado: true })).status).toBe(404);
    expect((await pedir(EDITOR, RUTA, { anuncio: anuncio(), reemplazaA: "no-es-un-id", confirmado: true })).status).toBe(404);
    expect(escritas()).toEqual([]);
  });
});

describe("la revisión que pide el diálogo", () => {
  it("sólo lee: el destino del conjunto, las luces del anuncio y si quien pregunta puede encender", async () => {
    const res = await pedir(EDITOR, `${RUTA}/revisar`, { anuncio: anuncio({ enlace: "" }) });
    expect(res.status).toBe(200);
    const r = await res.json();
    expect(r.contexto).toMatchObject({ conjunto: { id: "901", nombre: "Intereses" }, campana: { nombre: "Dic · Tráfico" }, destino: "web", objetivo: "OUTCOME_TRAFFIC", moneda: "USD" });
    expect(r.contexto.gasto).toMatch(/al día$/);
    expect(r.puedeEncender).toBe(false);
    expect(r.revision.puedeSubir).toBe(false);
    expect(r.revision.puntos.find((p) => p.id.startsWith("falta:")).titulo).toMatch(/enlace/);
    expect(r.hechos).toMatchObject({ pagina: true, instagram: true });
    expect(escritas()).toEqual([]);
    expect((await (await pedir(LANZA, `${RUTA}/revisar`, { anuncio: anuncio({ enlace: "" }) })).json()).puedeEncender).toBe(true);
  });

  it("una ruta de más no existe", async () => {
    expect((await pedir(JEFE, `${RUTA}/otra-cosa`, { anuncio: anuncio(), confirmado: true })).status).toBe(404);
    expect(escritas()).toEqual([]);
  });
});
