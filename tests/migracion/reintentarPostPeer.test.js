import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { programar } from "../../worker/lib/publicador.js";
import { yaEnPostPeer, cuerpoPublicacion, cuerpoFotos } from "../../worker/lib/postpeer.js";

// ============================================================
// «Reintentar» pregunta antes a PostPeer (4-dic-2026)
//
// Dos TikTok de Feria del Lente quedaron en error días antes («no llegó respuesta») y SÍ habían salido; «Reintentar»
// los publicó otra vez. Ahora, antes de volver a mandar, se mira la lista de publicaciones de la cuenta en PostPeer
// (GET /v1/posts/, www.postpeer.dev/docs/api/posts/listPosts). PostPeer es de mentira y contesta como su documentación:
// NADA de esto se ha probado contra el servicio real.
// ============================================================

const DUENO = "u-jefe";
const TESTIGO = "testigo-reintentar";
const VIDEO = "/api/media/clientes/c1/estudio/2026-12/regalo-mama-5f3a9c21.mp4";
let db;
let env;
let llamadas;
let respuestas;

function post(extra = {}) {
  return {
    id: "p1", format: "reel", title: "El regalo que mamá va a ver todos los días", descripcion: "El regalo que mamá va a ver todos los días: sus lentes nuevos en 40 minutos.",
    publishTime: "07:00", redes: ["tiktok"], status: "approved",
    medios: [{ src: VIDEO, tipo: "video", ancho: 1080, alto: 1920, duracion: 30 }],
    youtube: { titulo: "El regalo de mamá", descripcion: "El regalo que mamá va a ver todos los días: sus lentes nuevos en 40 minutos." },
    ...extra,
  };
}

async function sembrar(red = "tiktok") {
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(DUENO, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(DUENO, DUENO, "admin", "Juan", "#1E90FF");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
    .run(await sha256(TESTIGO), DUENO, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", DUENO, "Feria del Lente");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, opciones) values (?,?,?,?,?,?,?,?)")
    .run("cal1", "c1", DUENO, "Diciembre", 11, 2026, JSON.stringify([{ date: "2026-12-02", posts: [post({ redes: [red] })] }]), "{}");
  s.prepare("insert into integracion_meta (id, owner_id, token_cifrado, origen) values (?,?,?,?)")
    .run(DUENO, DUENO, await cifrarMeta(env, "token-de-usuario"), "https://calendarios.test");
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, datos, nombre) values (?,?,?,?,?,?,?)")
    .run(`${DUENO}:${red}:acc_1`, DUENO, red, "acc_1", "c1", JSON.stringify({ via: "postpeer", origen: "https://calendarios.test" }), "Feria");
  // Se programó, se mandó y quedó en error sin saberse si salió (lo de antes del 4-dic).
  await programar(env, crearAcceso(db, DUENO), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
  const f = filas()[0];
  const carga = JSON.parse(f.carga);
  s.prepare("update publicaciones_programadas set estado = 'error', error = 'Se mandó a PostPeer y no llegó respuesta', carga = ? where id = ?")
    .run(JSON.stringify({ ...carga, postpeer: { enviadoAt: "2026-12-02T12:00:08.000Z" } }), f.id);
  return f.id;
}

const filas = () => db.sqlite.prepare("select * from publicaciones_programadas order by created_at").all().map((f) => ({ ...f }));
const envios = () => llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/v1/posts");
/** POST …/reintentar, y espera lo que dejó en marcha (sin la bomba, la publicación va en `waitUntil`). */
async function reintentar(id) {
  const pendientes = [];
  const r = await worker.fetch(new Request(`https://calendarios.test/api/publicar/${id}/reintentar`, {
    method: "POST", headers: { Cookie: `${COOKIE}=${TESTIGO}`, "Content-Type": "application/json" },
  }), env, { waitUntil: (p) => pendientes.push(p) });
  await Promise.all(pendientes);
  return r;
}

/** Lo que PostPeer tiene en la cuenta: lo que se mandó el 2-dic, con el archivo en su dirección firmada. */
const enPostPeer = (extra = {}) => ({
  postId: "pp_viejo", content: "El regalo que mamá va a ver todos los días: sus lentes nuevos en 40 minutos.", status: "published",
  mediaItems: [{ type: "video", url: "https://cdn.postpeer.dev/x/video.mp4" }],
  rawRequestBody: { platforms: [{ platform: "tiktok", accountId: "acc_1" }], mediaItems: [{ type: "video", url: "https://calendarios.test/api/medio-publico/abc.def/regalo-mama-5f3a9c21.mp4" }] },
  platforms: [{ platform: "tiktok", status: "published", platformPostUrl: "https://www.tiktok.com/@feria/video/1" }],
  createdAt: "2026-12-02T12:00:09.000Z",
  ...extra,
});

beforeEach(() => {
  db = d1EnMemoria();
  llamadas = [];
  respuestas = {
    "GET /v1/posts/": { success: true, total: 0, posts: [] },
    "POST /v1/posts": { success: true, status: "publishing", postId: "pp_nuevo", platforms: [{ platform: "youtube", success: true }] },
    "GET /v1/posts/pp_nuevo": { success: true, post: { postId: "pp_nuevo", status: "publishing", platforms: [{ platform: "youtube", status: "publishing" }] } },
  };
  env = {
    DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto", POSTPEER_API_KEY: "pp_llave",
    MEDIA: { head: async (k) => ({ size: 1000, key: k, httpMetadata: { contentType: k.endsWith(".mp4") ? "video/mp4" : "image/jpeg" } }) },
  };
  vi.stubGlobal("fetch", vi.fn(async (entrada, init = {}) => {
    const u = new URL(String(entrada));
    const metodo = init.method ?? "GET";
    llamadas.push({ metodo, ruta: u.pathname, params: Object.fromEntries(u.searchParams), cuerpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respuestas[`${metodo} ${u.pathname}`];
    if (r === 500) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify(r ?? { error: "sin respuesta" }), { status: r ? 200 : 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Reintentar pregunta antes a PostPeer", () => {
  it("si ya salió (el mismo archivo en la cuenta), la marca publicada con su enlace y NO manda otra", async () => {
    const id = await sembrar("tiktok");
    respuestas["GET /v1/posts/"] = { success: true, total: 1, posts: [enPostPeer()] };
    const r = await reintentar(id);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, yaPublicada: true, enlace: "https://www.tiktok.com/@feria/video/1" });
    const lista = llamadas.find((l) => l.ruta === "/v1/posts/");
    expect(lista.params).toMatchObject({ accountId: "acc_1", limit: "100", sort: "desc" });
    expect(envios()).toHaveLength(0);
    expect(filas()[0]).toMatchObject({ estado: "publicada", externo_id: "pp_viejo", enlace: "https://www.tiktok.com/@feria/video/1", error: null });
    expect(JSON.parse(filas()[0].carga).aviso).toMatch(/ya había salido/);
  });

  it("si PostPeer la tiene en camino, no manda otra: sigue esa", async () => {
    const id = await sembrar("tiktok");
    respuestas["GET /v1/posts/"] = { success: true, total: 1, posts: [enPostPeer({ status: "publishing", platforms: [{ platform: "tiktok", status: "publishing" }] })] };
    respuestas["GET /v1/posts/pp_viejo"] = { success: true, post: enPostPeer() };
    const r = await reintentar(id);
    expect(await r.json()).toMatchObject({ ok: true, enCurso: true });
    expect(envios()).toHaveLength(0);
    // La vuelta que sigue pregunta por ESA (no manda): ya salió.
    expect(llamadas.some((l) => l.metodo === "GET" && l.ruta === "/v1/posts/pp_viejo")).toBe(true);
    expect(filas()[0]).toMatchObject({ estado: "publicada", contenedor_id: "pp_viejo" });
  });

  it("si no está, se manda (una vez)", async () => {
    const id = await sembrar("youtube");
    const r = await reintentar(id);
    expect(r.status).toBe(200);
    expect(envios()).toHaveLength(1);
  });

  it("si PostPeer no contesta la lista, NO se manda: se dice y la fila sigue en error", async () => {
    const id = await sembrar("youtube");
    respuestas["GET /v1/posts/"] = 500;
    const r = await reintentar(id);
    expect(r.status).toBe(502);
    expect((await r.json()).error).toMatch(/No se pudo comprobar en PostPeer/);
    expect(envios()).toHaveLength(0);
    expect(filas()[0].estado).toBe("error");
  });

  it("si la tiene como fallida, se reintenta con clave nueva (con la misma devolvería el fallo)", async () => {
    const id = await sembrar("youtube");
    respuestas["GET /v1/posts/"] = { success: true, total: 1, posts: [enPostPeer({
      status: "failed", platforms: [{ platform: "youtube", status: "failed", errorMessage: "quota" }],
      rawRequestBody: { idempotencyKey: id, platforms: [{ platform: "youtube" }] },
    })] };
    await reintentar(id);
    expect(envios()).toHaveLength(1);
    expect(envios()[0].cuerpo.idempotencyKey).toBe(`${id}-r1`);
  });
});

describe("yaEnPostPeer (pura)", () => {
  const base = { red: "tiktok", clave: "fila1", archivos: ["regalo-mama-5f3a9c21.mp4"], textos: [] };
  it("casa por la clave (la suya o la de un reintento), por el archivo o por el texto; no por otra red", () => {
    const solo = (p) => yaEnPostPeer([p], base);
    expect(solo({ postId: "a", rawRequestBody: { idempotencyKey: "fila1-r2" }, platforms: [{ platform: "tiktok", status: "published" }] })).toMatchObject({ postId: "a", estado: "publicada" });
    expect(solo({ postId: "b", rawRequestBody: { idempotencyKey: "fila10" }, platforms: [{ platform: "tiktok", status: "published" }] })).toBeNull();
    expect(solo(enPostPeer())).toMatchObject({ postId: "pp_viejo" });
    expect(solo(enPostPeer({ platforms: [{ platform: "instagram", status: "published" }], rawRequestBody: { platforms: [{ platform: "instagram" }], mediaItems: enPostPeer().rawRequestBody.mediaItems } }))).toBeNull();
    const porTexto = yaEnPostPeer([{ postId: "c", content: "  El regalo que MAMÁ va a ver   todos los días: sus lentes", platforms: [{ platform: "tiktok", status: "published" }] }],
      { ...base, archivos: [], textos: ["El regalo que mamá va a ver todos los días: sus lentes"] });
    expect(porTexto).toMatchObject({ postId: "c" });
  });

  it("publicada antes que en curso antes que fallida; una historia de Instagram no es el post", () => {
    const lista = [
      { postId: "f", rawRequestBody: { idempotencyKey: "fila1" }, platforms: [{ platform: "tiktok", status: "failed" }] },
      { postId: "p", rawRequestBody: { idempotencyKey: "fila1-r1" }, platforms: [{ platform: "tiktok", status: "published" }] },
    ];
    expect(yaEnPostPeer(lista, base)).toMatchObject({ postId: "p" });
    const historia = { postId: "h", rawRequestBody: { idempotencyKey: "fila1", platforms: [{ platform: "instagram", platformSpecificData: { contentType: "story" } }] }, platforms: [{ platform: "instagram", status: "published" }] };
    expect(yaEnPostPeer([historia], { ...base, red: "instagram" })).toBeNull();
    expect(yaEnPostPeer([historia], { ...base, red: "instagram", historia: true })).toMatchObject({ postId: "h" });
  });

  it("TikTok también lleva la clave contra duplicados", () => {
    expect(cuerpoPublicacion({ texto: "t", accountId: "a", urlVideo: "u", clave: "fila1" }).idempotencyKey).toBe("fila1");
    expect(cuerpoFotos({ titulo: "t", accountId: "a", urls: ["u"], clave: "fila1-r1" }).idempotencyKey).toBe("fila1-r1");
  });
});
