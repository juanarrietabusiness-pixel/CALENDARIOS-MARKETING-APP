import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { formaDeBorrar, enlaceParaBorrar, idsInstagram } from "../../src/lib/borrarDeRed.js";

// ============================================================
// Borrar de la red lo ya publicado, contra una D1 de verdad
//
// Instagram se borra por la API (DELETE /<id>); TikTok y lo que salió por PostPeer no: la pantalla abre la red.
// Meta es un `fetch` de mentira con la forma de la documentación (dic-2026): SIN PROBAR contra Meta real.
// ============================================================

const DUENO = "u-jefe";
const ANA = "u-ana";
const TESTIGO_JEFE = "testigo-del-jefe-de-prueba";
const TESTIGO_ANA = "testigo-de-ana-de-prueba";

let db;
let env;
let llamadas;

/** Meta de mentira: DELETE /<id> → { success: true }; `respuestas[id]` devuelve otro cuerpo (o un error). */
function metaFalsa(respuestas = {}) {
  return async (url, opciones = {}) => {
    const u = new URL(String(url));
    const cuerpo = opciones.body ? Object.fromEntries(new URLSearchParams(String(opciones.body))) : {};
    const token = u.searchParams.get("access_token") ?? cuerpo.access_token;
    const id = u.pathname.split("/").pop();
    llamadas.push({ metodo: opciones.method ?? "GET", id, token });
    const r = respuestas[id];
    const dato = typeof r === "function" ? r(token) : r;
    if (dato?.error) return Response.json(dato, { status: 400 });
    return Response.json(dato ?? { success: true, deleted_id: id });
  };
}

async function sembrar() {
  const s = db.sqlite;
  for (const [id, rol, testigo] of [[DUENO, "admin", TESTIGO_JEFE], [ANA, "editor", TESTIGO_ANA]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(id, DUENO, rol, id, "#1E90FF");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(testigo), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", DUENO, "Café Luna");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)")
    .run("cal1", "c1", DUENO, "Diciembre 2026", 11, 2026, JSON.stringify([{ date: "2026-12-10", posts: [{ id: "p1", format: "post" }] }]));
  s.prepare("insert into integracion_meta (id, owner_id, token_cifrado, origen) values (?,?,?,?)")
    .run(DUENO, DUENO, await cifrarMeta(env, "token-de-usuario"), "https://calendarios.test");
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, pagina_id, token_cifrado, client_id, usuario) values (?,?,?,?,?,?,?,?)")
    .run("ig1", DUENO, "instagram", "IG1", "PAGE1", await cifrarMeta(env, "token-de-pagina"), "c1", "cafeluna");
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, usuario, datos) values (?,?,?,?,?,?,?)")
    .run("tt1", DUENO, "tiktok", "TT1", "c1", "cafeluna.tt", JSON.stringify({ via: "postpeer" }));
}

function fila(id, extra = {}) {
  const f = {
    id, owner_id: DUENO, client_id: "c1", calendar_id: "cal1", post_id: "p1", red: "instagram", cuenta_id: "ig1",
    programada_para: "2026-12-10T15:00:00.000Z", estado: "publicada", externo_id: "17900000000000001",
    enlace: "https://www.instagram.com/p/abc/", carga: "{}", variante: "post", publicada_at: "2026-12-10T15:00:05.000Z", ...extra,
  };
  const cols = Object.keys(f);
  db.sqlite.prepare(`insert into publicaciones_programadas (${cols.join(",")}) values (${cols.map(() => "?").join(",")})`).run(...cols.map((c) => f[c]));
}

const pedir = (testigo, ruta, opciones = {}) => worker.fetch(new Request(`https://calendarios.test${ruta}`, {
  ...opciones, headers: { Cookie: `${COOKIE}=${testigo}`, "Content-Type": "application/json" },
}), env, { waitUntil() {} });
const borrar = (id, testigo = TESTIGO_JEFE) => pedir(testigo, `/api/publicar/${id}/borrar`, { method: "POST" });
const leerFila = (id) => ({ ...db.sqlite.prepare("select * from publicaciones_programadas where id = ?").get(id) });

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto" };
  llamadas = [];
  vi.stubGlobal("fetch", metaFalsa());
  await sembrar();
});
afterEach(() => vi.unstubAllGlobals());

describe("qué se puede borrar y cómo (puro)", () => {
  it("Instagram por Meta, por la API; TikTok y lo de PostPeer, abriendo la red; lo no publicado y Facebook, nada", () => {
    expect(formaDeBorrar({ estado: "publicada", red: "instagram" })).toBe("api");
    expect(formaDeBorrar({ estado: "publicada", red: "instagram", viaPostPeer: true })).toBe("abrir");
    expect(formaDeBorrar({ estado: "publicada", red: "tiktok" })).toBe("abrir");
    expect(formaDeBorrar({ estado: "programada", red: "instagram" })).toBeNull();
    expect(formaDeBorrar({ estado: "publicada", red: "facebook" })).toBeNull();
  });

  it("el enlace para borrar a mano: el del video, y si no hay, el perfil", () => {
    expect(enlaceParaBorrar({ red: "tiktok", enlace: "https://www.tiktok.com/@x/video/1" })).toBe("https://www.tiktok.com/@x/video/1");
    expect(enlaceParaBorrar({ red: "tiktok", enlace: "", perfil: "@cafe.luna" })).toBe("https://www.tiktok.com/@cafe.luna");
    expect(enlaceParaBorrar({ red: "instagram", perfil: "cafeluna" })).toBe("https://www.instagram.com/cafeluna/");
    expect(enlaceParaBorrar({ red: "tiktok" })).toBe("");
  });

  it("las historias de una tanda se borran todas, sin las desconocidas ni las ya borradas", () => {
    const carga = { tanda: { ids: ["111", "desconocida", "222", "333"] }, borrada: { ids: ["111"] } };
    expect(idsInstagram({ variante: "historia", externo_id: "111" }, carga)).toEqual(["222", "333"]);
    expect(idsInstagram({ variante: "post", externo_id: "999" }, {})).toEqual(["999"]);
    expect(idsInstagram({ variante: "post", externo_id: "historia" }, {})).toEqual([]);
  });
});

describe("POST /api/publicar/:id/borrar", () => {
  it("borra de Instagram con el token de la página y la fila deja de contar como publicada (queda quién la borró)", async () => {
    fila("f1");
    const r = await borrar("f1");
    expect(r.status).toBe(200);
    expect(llamadas).toEqual([{ metodo: "DELETE", id: "17900000000000001", token: "token-de-pagina" }]);
    const f = leerFila("f1");
    expect(f.estado).toBe("cancelada");
    expect(f.externo_id).toBe("17900000000000001");
    expect(f.error).toMatch(/Borrada de Instagram/);
    expect(JSON.parse(f.carga).borrada).toMatchObject({ ids: ["17900000000000001"], por: DUENO });
    // Ya no sale en la cola del calendario ni en Producción.
    const cola = await (await pedir(TESTIGO_JEFE, "/api/publicar?calendario=cal1")).json();
    expect(cola).toEqual([]);
  });

  it("si al de la página le falta el permiso, prueba con el de la persona", async () => {
    vi.stubGlobal("fetch", metaFalsa({ "17900000000000001": (t) => (t === "token-de-pagina" ? { error: { code: 200, message: "Permissions error" } } : { success: true }) }));
    fila("f1");
    expect((await borrar("f1")).status).toBe(200);
    expect(llamadas.map((l) => l.token)).toEqual(["token-de-pagina", "token-de-usuario"]);
    expect(leerFila("f1").estado).toBe("cancelada");
  });

  it("lo que ya no existe en Instagram (se borró en el teléfono) cuenta como borrado", async () => {
    vi.stubGlobal("fetch", metaFalsa({ "17900000000000001": { error: { code: 100, error_subcode: 33, message: "does not exist" } } }));
    fila("f1");
    expect((await borrar("f1")).status).toBe(200);
    expect(leerFila("f1").estado).toBe("cancelada");
  });

  it("si Instagram no la borra, lo dice y la fila sigue publicada", async () => {
    vi.stubGlobal("fetch", metaFalsa({ "17900000000000001": { error: { code: -1, error_subcode: 2207073, message: "Fatal" } } }));
    fila("f1");
    const r = await borrar("f1");
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatch(/no deja borrar este tipo/);
    expect(leerFila("f1").estado).toBe("publicada");
  });

  it("una tanda de historias: si una falla, lo borrado se apunta y otro intento sigue con el resto", async () => {
    let falla = true;
    vi.stubGlobal("fetch", metaFalsa({ 222: () => (falla ? { error: { code: 2, message: "Service temporarily unavailable" } } : { success: true }) }));
    fila("f1", { variante: "historia", externo_id: "111", carga: JSON.stringify({ tanda: { ids: ["111", "222"] } }) });
    const r = await borrar("f1");
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatch(/Se borraron 1 de 2/);
    expect(leerFila("f1").estado).toBe("publicada");
    expect(JSON.parse(leerFila("f1").carga).borrada.ids).toEqual(["111"]);
    falla = false;
    llamadas = [];
    expect((await borrar("f1")).status).toBe(200);
    expect(llamadas.map((l) => l.id)).toEqual(["222"]);
    expect(leerFila("f1").estado).toBe("cancelada");
  });

  it("TikTok, PostPeer y lo no publicado no se borran por aquí, y no se llama a nadie", async () => {
    fila("t1", { red: "tiktok", cuenta_id: "tt1", externo_id: "pp-1", carga: JSON.stringify({ postpeer: {} }) });
    fila("i2", { carga: JSON.stringify({ postpeer: {} }) });
    fila("p3", { estado: "programada", externo_id: null });
    expect((await (await borrar("t1")).json()).error).toMatch(/TikTok no deja borrar/);
    expect((await (await borrar("i2")).json()).error).toMatch(/PostPeer/);
    expect((await (await borrar("p3")).json()).error).toMatch(/lo que ya se publicó/);
    expect(llamadas).toEqual([]);
  });

  it("sólo quien administra", async () => {
    fila("f1");
    expect((await borrar("f1", TESTIGO_ANA)).status).toBe(403);
    expect(llamadas).toEqual([]);
  });

  it("la cola trae el perfil de TikTok para abrirlo cuando no se guardó el enlace del video", async () => {
    fila("t1", { red: "tiktok", cuenta_id: "tt1", externo_id: "pp-1", enlace: "", carga: JSON.stringify({ postpeer: {} }) });
    const [f] = await (await pedir(TESTIGO_JEFE, "/api/publicar?calendario=cal1")).json();
    expect(f).toMatchObject({ red: "tiktok", perfil: "cafeluna.tt", viaPostPeer: true });
    expect(enlaceParaBorrar(f)).toBe("https://www.tiktok.com/@cafeluna.tt");
  });
});
