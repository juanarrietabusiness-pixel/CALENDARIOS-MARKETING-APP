import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { programar, procesarPublicacion, esDePostPeer } from "../../worker/lib/publicador.js";
import { cuerpoInstagram, leerPublicacion, redPostPeer } from "../../worker/lib/postpeer.js";

// ============================================================
// Instagram por PostPeer (3-dic-2026): la excepción de un Instagram SIN página de Facebook (COMUNIDAD, @comunidad_cec),
// que Meta no deja ver. PostPeer es de mentira —contesta como dice su documentación (/docs/platforms/instagram y
// /docs/posts/create-post)—; la base, no. Lo que importa: que salga sin Meta conectado, una sola vez, con el id guardado
// antes que nada, y que los Instagram de Meta sigan por Meta.
// ============================================================

const DUENO = "u-jefe";
const FOTO = "/api/media/clientes/c1/subidas/culto.png";
const FOTO2 = "/api/media/clientes/c1/subidas/culto2.png";
const VIDEO = "/api/media/clientes/c1/subidas/reel.mp4";
let db;
let env;
let llamadas;
let respuestas;

function post(extra = {}) {
  return {
    id: "p1", format: "post", title: "Culto", descripcion: "Te esperamos el domingo", publishTime: "10:00", redes: ["instagram"], status: "approved",
    medios: [{ src: FOTO, tipo: "imagen", ancho: 1080, alto: 1350 }],
    ...extra,
  };
}

async function sembrar(posts = [post()]) {
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(DUENO, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(DUENO, DUENO, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", DUENO, "COMUNIDAD");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, opciones) values (?,?,?,?,?,?,?,?)")
    .run("cal1", "c1", DUENO, "Diciembre", 11, 2026, JSON.stringify([{ date: "2026-12-06", posts }]), "{}");
  // SIN integracion_meta: el Instagram va por PostPeer, sin token.
  s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, datos, usuario) values (?,?,?,?,?,?,?)")
    .run(`${DUENO}:instagram:ig_123`, DUENO, "instagram", "ig_123", "c1", JSON.stringify({ via: "postpeer", origen: "https://calendarios.test" }), "comunidad_cec");
}

const filas = () => db.sqlite.prepare("select * from publicaciones_programadas order by created_at").all().map((f) => ({ ...f }));
const acceso = () => crearAcceso(db, DUENO);
const envios = () => llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/v1/posts");

beforeEach(() => {
  db = d1EnMemoria();
  llamadas = [];
  respuestas = {
    "POST /v1/posts": { success: true, postId: "post_ig1", status: "publishing", platforms: [{ platform: "instagram", success: true }] },
    "GET /v1/posts/post_ig1": { success: true, data: { id: "post_ig1", status: "published", platforms: [{ platform: "instagram", success: true, platformPostUrl: "https://www.instagram.com/p/abc/" }] } },
  };
  env = { DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto", POSTPEER_API_KEY: "pp_llave" };
  vi.stubGlobal("fetch", vi.fn(async (entrada, init = {}) => {
    const u = new URL(String(entrada));
    const metodo = init.method ?? "GET";
    llamadas.push({ metodo, host: u.host, ruta: u.pathname, cuerpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respuestas[`${metodo} ${u.pathname}`];
    return new Response(JSON.stringify(r ?? { error: "sin respuesta" }), { status: r ? 200 : 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Instagram por PostPeer", () => {
  it("el cuerpo de cada destino: feed, carrusel, reel e historia", () => {
    const base = { texto: "Hola", accountId: "ig_1", clave: "k" };
    expect(cuerpoInstagram({ ...base, destino: "feed", medios: [{ tipo: "imagen", url: "u1" }], alt: "Una foto", colaboradores: ["a", "b", "c", "d"] })).toEqual({
      content: "Hola",
      platforms: [{ platform: "instagram", accountId: "ig_1", platformSpecificData: { collaborators: ["a", "b", "c"] } }],
      mediaItems: [{ type: "image", url: "u1", altText: "Una foto" }],
      publishNow: true, idempotencyKey: "k",
    });
    const carrusel = cuerpoInstagram({ ...base, destino: "carrusel", medios: Array.from({ length: 12 }, (_, i) => ({ tipo: "imagen", url: `u${i}` })) });
    expect(carrusel.mediaItems).toHaveLength(10);
    const reel = cuerpoInstagram({ ...base, destino: "reel", medios: [{ tipo: "video", url: "v" }], portadaUrl: "https://x/p.jpg", audio: "Mi canción" });
    expect(reel.platforms[0].platformSpecificData).toMatchObject({ shareToFeed: true, coverUrl: "https://x/p.jpg", audioName: "Mi canción" });
    expect(reel.mediaItems).toEqual([{ type: "video", url: "v" }]);
    const historia = cuerpoInstagram({ ...base, destino: "historia", medios: [{ tipo: "imagen", url: "h1" }, { tipo: "imagen", url: "h2" }], colaboradores: ["a"] });
    expect(historia.platforms[0].platformSpecificData).toEqual({ contentType: "story" });
    expect(historia.mediaItems).toHaveLength(1);
    // Instagram contesta `success` por red, sin `status`.
    expect(leerPublicacion({ data: { id: "p", platforms: [{ platform: "instagram", success: true, platformPostUrl: "https://www.instagram.com/p/x/" }] } }, "instagram"))
      .toMatchObject({ postId: "p", estado: "publicada", enlace: "https://www.instagram.com/p/x/" });
    expect(leerPublicacion({ data: { id: "p", platforms: [{ platform: "instagram", success: false, error: "No es cuenta profesional" }] } }, "instagram"))
      .toMatchObject({ estado: "fallida", error: "No es cuenta profesional" });
    expect(redPostPeer("instagram")).toBe("instagram");
    expect(redPostPeer("toString")).toBe("tiktok");
  });

  it("sólo es PostPeer el Instagram marcado: los de Meta siguen por Meta", () => {
    expect(esDePostPeer({ red: "instagram", datos: JSON.stringify({ via: "postpeer" }) })).toBe(true);
    expect(esDePostPeer({ red: "instagram", datos: "{}", token_cifrado: "x" })).toBe(false);
    expect(esDePostPeer({ red: "facebook", datos: JSON.stringify({ via: "postpeer" }) })).toBe(false);
  });

  it("sale sin Meta conectado, UNA vez, con la imagen PNG por su dirección firmada", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    const [f] = filas();
    expect(f.red).toBe("instagram");
    await procesarPublicacion(env, { id: f.id, owner_id: DUENO });
    expect(filas()[0].contenedor_id).toBe("post_ig1");
    db.sqlite.prepare("update publicaciones_programadas set siguiente_intento = null, estado = 'programada', updated_at = '2000-01-01T00:00:00.000Z' where id = ?").run(f.id);
    await procesarPublicacion(env, { id: f.id, owner_id: DUENO });
    const despues = filas()[0];
    expect(despues.estado).toBe("publicada");
    expect(despues.enlace).toBe("https://www.instagram.com/p/abc/");
    expect(envios()).toHaveLength(1);
    const envio = envios()[0].cuerpo;
    expect(envio.platforms[0]).toMatchObject({ platform: "instagram", accountId: "ig_123" });
    expect(envio.content).toBe("Te esperamos el domingo");
    expect(envio.mediaItems[0]).toMatchObject({ type: "image" });
    expect(envio.mediaItems[0].url).toMatch(/^https:\/\/calendarios\.test\/api\/medio-publico\//);
    expect(envio.idempotencyKey).toBe(f.id);
    // Ni una sola llamada a Meta.
    expect(llamadas.every((l) => !l.host.includes("facebook.com"))).toBe(true);
    await procesarPublicacion(env, { id: f.id, owner_id: DUENO });
    expect(envios()).toHaveLength(1);
  });

  it("un carrusel va entero; el primer comentario no se puede y se avisa", async () => {
    await sembrar([post({ format: "carrusel", primerComentario: "Link en la bio", medios: [{ src: FOTO, tipo: "imagen" }, { src: FOTO2, tipo: "imagen" }] })]);
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarPublicacion(env, { id: filas()[0].id, owner_id: DUENO });
    expect(envios()[0].cuerpo.mediaItems).toHaveLength(2);
    expect(JSON.parse(filas()[0].carga).aviso).toMatch(/primer comentario/i);
  });

  it("un reel lleva su video y sale también en el feed", async () => {
    await sembrar([post({ format: "reel", medios: [{ src: VIDEO, tipo: "video", ancho: 1080, alto: 1920, duracion: 20 }] })]);
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarPublicacion(env, { id: filas()[0].id, owner_id: DUENO });
    const envio = envios()[0].cuerpo;
    expect(envio.mediaItems).toEqual([expect.objectContaining({ type: "video" })]);
    expect(envio.platforms[0].platformSpecificData.shareToFeed).toBe(true);
  });

  it("sin respuesta al mandar: se vuelve a mandar con LA MISMA clave (PostPeer devuelve la original y no publica otra)", async () => {
    let n = 0;
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", async (entrada, init = {}) => {
      if ((init.method ?? "GET") === "POST" && new URL(String(entrada)).pathname === "/v1/posts" && n++ === 0) {
        await base(entrada, init); // la registra
        throw new Error("The operation was aborted");
      }
      return base(entrada, init);
    });
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    const [f] = filas();
    await procesarPublicacion(env, { id: f.id, owner_id: DUENO });
    expect(filas()[0].estado).toBe("programada"); // pasajero, no error
    db.sqlite.prepare("update publicaciones_programadas set siguiente_intento = null, updated_at = '2000-01-01T00:00:00.000Z' where id = ?").run(f.id);
    await procesarPublicacion(env, { id: f.id, owner_id: DUENO });
    expect(envios()).toHaveLength(2);
    expect(envios()[1].cuerpo.idempotencyKey).toBe(envios()[0].cuerpo.idempotencyKey);
    expect(filas()[0].contenedor_id).toBe("post_ig1");
    expect(JSON.parse(filas()[0].carga).postpeer.recuperaciones).toBe(1);
  });

  it("una imagen que no está subida a la publicación no se programa", async () => {
    await sembrar([post({ medios: [{ src: "https://drive.google.com/x.png", tipo: "imagen" }] })]);
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true })).rejects.toThrow(/subidos a la publicación/);
  });
});
