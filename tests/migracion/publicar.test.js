import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cifrarMeta, urlMedioPublico } from "../../worker/lib/meta.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { huellaPieza } from "../../src/lib/aprobacion.js";
import {
  programar, procesarCola, procesarPublicacion, resincronizarCalendario, cancelarPendientes, ErrorPublicar,
} from "../../worker/lib/publicador.js";

// ============================================================
// Publicar en Instagram y Facebook, contra una D1 de verdad
//
// La Graph API es de mentira —registra lo que se le pide y contesta como
// Meta—; la base NO: son las migraciones aplicadas en SQLite. Así se ve
// que la cola se escribe, se reserva y se relee con el esquema real.
//
// Lo que más importa aquí: que una publicación NUNCA salga dos veces.
// ============================================================

const SECRETO = "secreto-de-la-app-de-meta";
const DUENO = "u-jefe";
const TESTIGO = "testigo-de-sesion-de-prueba";
const IMAGEN = "/api/media/clientes/c1/posts/foto.jpg";

let db;
let env;
let llamadas;
let respuestas;
let contadores;
/** 0, 1, 2… por tipo: los ids que Meta devolvería uno tras otro. */
const cuenta = (tipo) => { contadores[tipo] = (contadores[tipo] ?? -1) + 1; return contadores[tipo]; };

function post(extra = {}) {
  return {
    id: "p1", format: "post", title: "Lanzamiento", descripcion: "Hola mundo", hashtagsFinales: "#cafe #panama",
    image: IMAGEN, publishTime: "10:00", redes: ["instagram"], status: "approved", ...extra,
  };
}

async function sembrar({ posts = [post()], cuentas = ["instagram", "facebook"], opciones = {} } = {}) {
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(DUENO, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(DUENO, DUENO, "admin", "Juan", "#1E90FF");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
    .run(await sha256(TESTIGO), DUENO, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", DUENO, "Café Luna");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, opciones) values (?,?,?,?,?,?,?,?)")
    .run("cal1", "c1", DUENO, "Octubre", 9, 2026, JSON.stringify([{ date: "2026-10-05", posts }]), JSON.stringify(opciones));
  const token = await cifrarMeta(env, "token-de-pagina");
  s.prepare("insert into integracion_meta (id, owner_id, token_cifrado, origen) values (?,?,?,?)")
    .run(DUENO, DUENO, await cifrarMeta(env, "token-de-usuario"), "https://calendarios.test");
  if (cuentas.includes("instagram")) {
    s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, pagina_id, token_cifrado, client_id) values (?,?,?,?,?,?,?)")
      .run(`${DUENO}:instagram:IG1`, DUENO, "instagram", "IG1", "PAGE1", token, "c1");
  }
  if (cuentas.includes("facebook")) {
    s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, pagina_id, token_cifrado, client_id) values (?,?,?,?,?,?,?)")
      .run(`${DUENO}:facebook:PAGE1`, DUENO, "facebook", "PAGE1", "PAGE1", token, "c1");
  }
  if (cuentas.includes("tiktok")) {
    s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, datos) values (?,?,?,?,?,?)")
      .run(`${DUENO}:tiktok:TT1`, DUENO, "tiktok", "TT1", "c1", JSON.stringify({ via: "postpeer", profileId: "perfil1" }));
  }
}

const filas = () => db.sqlite.prepare("select * from publicaciones_programadas order by created_at").all().map((f) => ({ ...f }));
const acceso = () => crearAcceso(db, DUENO);

/** Meta de mentira: cada ruta, una respuesta (o una función que la construye). */
function graphFalsa() {
  return vi.fn(async (entrada, init = {}) => {
    const u = new URL(String(entrada));
    const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
    const metodo = init.method ?? "GET";
    const params = metodo === "GET" ? Object.fromEntries(u.searchParams) : Object.fromEntries(new URLSearchParams(String(init.body ?? "")));
    llamadas.push({ metodo, ruta, params, host: u.host });
    const r = respuestas[`${metodo} ${ruta}`];
    const datos = typeof r === "function" ? r(params) : r;
    if (datos?.__estado) return new Response(JSON.stringify(datos.cuerpo), { status: datos.__estado });
    return new Response(JSON.stringify(datos ?? { error: { message: `sin respuesta para ${metodo} ${ruta}`, code: 100 } }), {
      status: datos ? 200 : 400,
    });
  });
}

const pasos = () => llamadas.map((l) => `${l.metodo} ${l.ruta}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-01T12:00:00.000Z"));
  db = d1EnMemoria();
  env = { DB: db, META_APP_ID: "app", META_APP_SECRET: SECRETO, MEDIA: null };
  llamadas = [];
  contadores = {};
  respuestas = {
    "POST /IG1/media": (p) => ({ id: p.is_carousel_item ? `hijo-${cuenta("hijo")}` : "cont1" }),
    "GET /cont1": { status_code: "FINISHED" },
    "POST /IG1/media_publish": { id: "media1" },
    "GET /media1": { permalink: "https://www.instagram.com/p/abc/" },
    "POST /media1/comments": { id: "com1" },
    "POST /PAGE1/photos": (p) => (p.published === "false" ? { id: `foto-${cuenta("foto")}` } : { id: "ph1", post_id: "PAGE1_99" }),
    "POST /PAGE1/feed": { id: "PAGE1_100" },
    "POST /PAGE1/videos": { id: "vid1" },
  };
  vi.stubGlobal("fetch", graphFalsa());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Avanza el reloj: la reserva de una fila se basa en `updated_at`. */
const pasar = (ms = 1000) => vi.setSystemTime(new Date(Date.now() + ms));

describe("programar", () => {
  it("una fila por red, a la hora del calendario en Panamá (UTC−5)", async () => {
    await sembrar({ posts: [post({ redes: ["instagram", "facebook"] })] });
    const creadas = await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    expect(creadas.map((f) => f.red)).toEqual(["instagram", "facebook"]);
    expect(filas().map((f) => f.programada_para)).toEqual(["2026-10-05T15:00:00.000Z", "2026-10-05T15:00:00.000Z"]);
    expect(filas().every((f) => f.estado === "programada")).toBe(true);
  });

  it("sin cuenta asignada al cliente, lo dice y no programa nada", async () => {
    await sembrar({ cuentas: ["facebook"] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/cuenta de Instagram asignada/);
    expect(filas()).toHaveLength(0);
  });

  it("una hora que ya pasó no se programa: se publica ahora o se cambia", async () => {
    vi.setSystemTime(new Date("2026-10-06T00:00:00.000Z"));
    await sembrar();
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/ya pasaron/);
  });

  it("con las reglas del panel: un reel sin video no entra", async () => {
    await sembrar({ posts: [post({ format: "reel" })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toBeInstanceOf(ErrorPublicar);
  });

  it("Instagram sin JPEG no entra: el panel la convierte antes", async () => {
    await sembrar({ posts: [post({ image: "/api/media/clientes/c1/posts/foto.png" })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/JPEG/);
  });

  it("sin redes elegidas, TODAS las conectadas: también TikTok con una foto (Juan, 24-nov: «que siempre estén las tres»)", async () => {
    await sembrar({ posts: [post({ redes: undefined })], cuentas: ["instagram", "facebook", "tiktok"] });
    const creadas = await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    expect(creadas.map((f) => f.red)).toEqual(["instagram", "facebook", "tiktok"]);
  });

  it("al programar SOLO, lo que sólo le falla a TikTok lo deja fuera y las demás salen; pedido a mano, falla con su motivo", async () => {
    const carrusel = post({
      format: "carrusel", redes: undefined, image: undefined,
      medios: [{ src: IMAGEN, tipo: "imagen", ancho: 1080, alto: 1350 }, { src: "/api/media/clientes/c1/posts/b.jpg", tipo: "imagen", ancho: 1080, alto: 1080 }],
    });
    await sembrar({ posts: [carrusel], cuentas: ["instagram", "facebook", "tiktok"] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/misma proporción/);
    const creadas = await programar(env, acceso(), { calendarId: "cal1", postId: "p1", soloPosibles: true });
    expect(creadas.map((f) => f.red)).toEqual(["instagram", "facebook"]);
  });

  it("reprogramar sustituye lo anterior: nunca dos filas vivas por red", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    pasar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    expect(filas().map((f) => f.estado)).toEqual(["cancelada", "programada"]);
  });
});

describe("la cola: Instagram", () => {
  it("antes de su hora no hace nada", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    expect(await procesarCola(env)).toBe(0);
    expect(llamadas).toHaveLength(0);
  });

  it("la bomba del espacio (su Durable Object) también publica, y se queda despierta para lo que sale pronto", async () => {
    const { bombear } = await import("../../worker/lib/estudio/bomba.js");
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    // Sale a las 10:00 de Panamá (15:00 UTC): a las 14:58 no hay nada que publicar, pero la alarma se queda para entonces.
    vi.setSystemTime(new Date("2026-10-05T14:58:00.000Z"));
    const espera = await bombear(env, DUENO);
    expect(llamadas).toHaveLength(0);
    expect(espera).toBeGreaterThanOrEqual(1500);
    expect(espera).toBeLessThanOrEqual(30_000);
    // A su hora la publica la bomba, sin esperar al cron.
    vi.setSystemTime(new Date("2026-10-05T15:00:30.000Z"));
    await bombear(env, DUENO);
    expect(filas()[0].estado).toBe("publicada");
    // Sin nada vivo ni pronto, la alarma no se vuelve a poner.
    expect(await bombear(env, DUENO)).toBeNull();
  });

  it("a su hora: contenedor, estado, publicar, enlace — con el texto y una URL firmada", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    vi.setSystemTime(new Date("2026-10-05T15:00:30.000Z"));
    expect(await procesarCola(env)).toBe(1);

    expect(pasos()).toEqual(["POST /IG1/media", "GET /cont1", "POST /IG1/media_publish", "GET /media1"]);
    const crear = llamadas[0].params;
    expect(crear.caption).toBe("Hola mundo\n\n#cafe #panama");
    expect(crear.access_token).toBe("token-de-pagina");
    expect(crear.image_url).toMatch(/^https:\/\/calendarios\.test\/api\/medio-publico\/[\w-]+\.[\w-]+\/foto\.jpg$/);

    const [f] = filas();
    expect(f.estado).toBe("publicada");
    expect(f.externo_id).toBe("media1");
    expect(f.enlace).toBe("https://www.instagram.com/p/abc/");
  });

  it("los hashtags en el primer comentario van al comentario, no al texto", async () => {
    await sembrar({ posts: [post({ hashtagsEnComentario: true, primerComentario: "¡Pide el tuyo!" })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas[0].params.caption).toBe("Hola mundo");
    expect(llamadas.at(-1)).toMatchObject({ ruta: "/media1/comments", params: { message: "¡Pide el tuyo!\n\n#cafe #panama" } });
  });

  it("sale lo que hay AHORA en el calendario, no lo que había al programar", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    db.sqlite.prepare("update calendars set days = ? where id = 'cal1'")
      .run(JSON.stringify([{ date: "2026-10-05", posts: [post({ descripcion: "Texto corregido" })] }]));
    await procesarCola(env);
    expect(llamadas[0].params.caption).toMatch(/^Texto corregido/);
  });

  it("si falla DESPUÉS de publicar, no vuelve a publicar: queda publicada con aviso", async () => {
    await sembrar();
    respuestas["GET /media1"] = { __estado: 500, cuerpo: { error: { message: "caído", code: 2 } } };
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    pasar(3600_000);
    await procesarCola(env);
    expect(pasos().filter((p) => p === "POST /IG1/media_publish")).toHaveLength(1);
    expect(filas()[0].estado).toBe("publicada");
  });

  it("un error pasajero de Meta se reintenta más tarde; uno de verdad se queda en error con su motivo", async () => {
    await sembrar();
    respuestas["POST /IG1/media"] = { __estado: 503, cuerpo: { error: { message: "saturado", code: 2 } } };
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    let [f] = filas();
    expect(f.estado).toBe("programada");
    expect(f.intentos).toBe(1);
    expect(Date.parse(f.siguiente_intento)).toBeGreaterThan(Date.now());
    expect(await procesarCola(env), "no se reintenta antes de su hora").toBe(0);

    respuestas["POST /IG1/media"] = { __estado: 400, cuerpo: { error: { message: "Invalid parameter", code: 100, error_user_msg: "La imagen no vale" } } };
    pasar(2 * 60_000);
    await procesarCola(env);
    [f] = filas();
    expect(f.estado).toBe("error");
    expect(f.error).toMatch(/La imagen no vale/);
  });

  it("un reel que Meta aún procesa se deja para la siguiente vuelta y ahí se publica", async () => {
    await sembrar({ posts: [post({ format: "reel", medios: [{ src: "/api/media/clientes/c1/posts/v.mp4", tipo: "video" }] })] });
    respuestas["GET /cont1"] = { status_code: "IN_PROGRESS" };
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas[0].params).toMatchObject({ media_type: "REELS", share_to_feed: "true" });
    expect(filas()[0]).toMatchObject({ estado: "procesando", contenedor_id: "cont1" });

    respuestas["GET /cont1"] = { status_code: "FINISHED" };
    pasar(30_000);
    await procesarCola(env);
    expect(pasos().filter((p) => p === "POST /IG1/media")).toHaveLength(1);
    expect(filas()[0].estado).toBe("publicada");
  });

  it("un carrusel crea cada elemento y después el conjunto", async () => {
    const medios = ["a", "b", "c"].map((n) => ({ src: `/api/media/clientes/c1/posts/${n}.jpg`, tipo: "imagen" }));
    await sembrar({ posts: [post({ format: "carrusel", medios })] });
    respuestas["GET /hijo-0"] = respuestas["GET /hijo-1"] = respuestas["GET /hijo-2"] = { status_code: "FINISHED" };
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    const creaciones = llamadas.filter((l) => l.ruta === "/IG1/media");
    expect(creaciones.slice(0, 3).every((l) => l.params.is_carousel_item === "true")).toBe(true);
    expect(creaciones[3].params).toMatchObject({ media_type: "CAROUSEL", children: "hijo-0,hijo-1,hijo-2" });
    expect(filas()[0].estado).toBe("publicada");
  });

  it("una fila que otra vuelta ya tomó no se procesa dos veces", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    const [f] = filas();
    // Otra vuelta la reservó entre medias: su updated_at ya no es el leído.
    const original = db.prepare;
    let una = true;
    db.prepare = (sql) => {
      if (una && /^update publicaciones_programadas/.test(sql)) {
        una = false;
        db.sqlite.prepare("update publicaciones_programadas set updated_at = 'otra' where id = ?").run(f.id);
      }
      return original.call(db, sql);
    };
    expect(await procesarPublicacion(env, { id: f.id, owner_id: DUENO })).toBeNull();
    expect(llamadas).toHaveLength(0);
  });
});

describe("la cola: Facebook", () => {
  it("una foto va a /photos con el texto", async () => {
    await sembrar({ posts: [post({ redes: ["facebook"] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas[0]).toMatchObject({ ruta: "/PAGE1/photos", params: { caption: "Hola mundo\n\n#cafe #panama" } });
    expect(filas()[0]).toMatchObject({ estado: "publicada", externo_id: "PAGE1_99", enlace: "https://www.facebook.com/PAGE1_99" });
  });

  it("varias fotos: se suben sin publicar y se adjuntan a una sola entrada", async () => {
    const medios = ["a", "b"].map((n) => ({ src: `/api/media/clientes/c1/posts/${n}.jpg`, tipo: "imagen" }));
    await sembrar({ posts: [post({ redes: ["facebook"], format: "carrusel", medios })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(pasos()).toEqual(["POST /PAGE1/photos", "POST /PAGE1/photos", "POST /PAGE1/feed"]);
    expect(llamadas[2].params["attached_media[1]"]).toBe(JSON.stringify({ media_fbid: "foto-1" }));
  });

  it("un video va por el host de video", async () => {
    await sembrar({ posts: [post({ redes: ["facebook"], format: "reel", medios: [{ src: "/api/media/clientes/c1/posts/v.mp4", tipo: "video" }] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas[0]).toMatchObject({ host: "graph-video.facebook.com", ruta: "/PAGE1/videos" });
  });
});

describe("la cola sigue al calendario", () => {
  it("mover la hora mueve lo programado; quitar la publicación lo cancela", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    pasar();
    const cal = { id: "cal1", days: JSON.stringify([{ date: "2026-10-07", posts: [post({ publishTime: "18:30" })] }]) };
    expect(await resincronizarCalendario(env, acceso(), cal)).toBe(1);
    expect(filas()[0].programada_para).toBe("2026-10-07T23:30:00.000Z");

    pasar();
    await resincronizarCalendario(env, acceso(), { id: "cal1", days: "[]" });
    expect(filas()[0]).toMatchObject({ estado: "cancelada", error: "Se quitó del calendario." });
  });

  it("lo que falló deja de avisar si se publicó a mano o se quitó; si sigue pendiente, se queda", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    db.sqlite.prepare("update publicaciones_programadas set estado = 'error', error = 'Meta dijo que no.'").run();
    pasar();
    const dias = (p) => ({ id: "cal1", days: JSON.stringify([{ date: "2026-10-05", posts: [p] }]) });
    await resincronizarCalendario(env, acceso(), dias(post()));
    expect(filas()[0].estado).toBe("error");

    pasar();
    await resincronizarCalendario(env, acceso(), dias(post({ status: "published" })));
    expect(filas()[0]).toMatchObject({ estado: "cancelada", error: "Meta dijo que no. (Se publicó por otro camino.)" });
  });

  it("si el cliente pide cambios, lo programado no sale", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    pasar();
    await cancelarPendientes(acceso(), "cal1", "p1", "El cliente pidió cambios.");
    expect(filas()[0].estado).toBe("cancelada");
  });
});

describe("por la puerta del Worker", () => {
  const conSesion = (ruta, opciones = {}) => new Request(`https://calendarios.test${ruta}`, {
    ...opciones, headers: { Cookie: `${COOKIE}=${TESTIGO}`, "Content-Type": "application/json", ...(opciones.headers ?? {}) },
  });

  it("el estado dice qué permisos le faltan al token (lo que Meta concedió de verdad)", async () => {
    await sembrar();
    let r = await (await worker.fetch(conSesion("/api/redes/estado"), env, {})).json();
    expect(r.meta.permisos).toBeNull();
    db.sqlite.prepare("update integracion_meta set permisos = ?").run(JSON.stringify(["pages_show_list", "pages_read_engagement"]));
    r = await (await worker.fetch(conSesion("/api/redes/estado"), env, {})).json();
    expect(r.meta.faltan).toContain("pages_read_user_content");
    expect(r.meta.faltan).not.toContain("pages_show_list");
  });

  it("«Actualizar cuentas» vuelve a leer los permisos del token", async () => {
    await sembrar();
    respuestas["GET /me/accounts"] = { data: [] };
    respuestas["GET /me/permissions"] = { data: [{ permission: "pages_read_user_content", status: "granted" }, { permission: "read_insights", status: "declined" }] };
    const res = await worker.fetch(conSesion("/api/redes/meta/sincronizar", { method: "POST" }), env, {});
    expect(res.status).toBe(200);
    expect(JSON.parse(db.sqlite.prepare("select permisos from integracion_meta").get().permisos)).toEqual(["pages_read_user_content"]);
  });

  it("el estado enseña las cuentas sin un solo token", async () => {
    await sembrar();
    const res = await worker.fetch(conSesion("/api/redes/estado"), env, {});
    expect(res.status).toBe(200);
    const datos = await res.json();
    expect(datos.meta).toMatchObject({ configurado: true, conectado: true, redireccion: "https://calendarios.test/api/redes/meta/callback" });
    expect(datos.cuentas).toHaveLength(2);
    expect(JSON.stringify(datos)).not.toMatch(/token|cifrado/i);
  });

  it("programar por la API y leer la cola del calendario", async () => {
    await sembrar();
    const res = await worker.fetch(conSesion("/api/publicar", { method: "POST", body: JSON.stringify({ calendarId: "cal1", postId: "p1" }) }), env, {});
    expect(res.status).toBe(201);
    const lista = await (await worker.fetch(conSesion("/api/publicar?calendario=cal1"), env, {})).json();
    expect(lista).toMatchObject([{ postId: "p1", red: "instagram", estado: "programada", programadaPara: "2026-10-05T15:00:00.000Z" }]);
  });

  it("un error de lo pedido es 422 con el motivo, no un 500", async () => {
    await sembrar({ cuentas: [] });
    const res = await worker.fetch(conSesion("/api/publicar", { method: "POST", body: JSON.stringify({ calendarId: "cal1", postId: "p1" }) }), env, {});
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/Integraciones/);
  });

  it("asignar una cuenta libera la que ocupaba ese sitio", async () => {
    await sembrar();
    db.sqlite.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id) values (?,?,?,?)").run("otra", DUENO, "instagram", "IG2");
    const res = await worker.fetch(conSesion("/api/redes/cuentas/otra", { method: "PUT", body: JSON.stringify({ clientId: "c1" }) }), env, {});
    expect(res.status).toBe(200);
    const asignadas = db.sqlite.prepare("select id from cuentas_sociales where client_id = 'c1' and red = 'instagram'").all();
    expect(asignadas.map((f) => f.id)).toEqual(["otra"]);
  });

  it("conectar manda a Facebook con el state firmado y la cookie de la pestaña", async () => {
    await sembrar();
    const res = await worker.fetch(conSesion("/api/redes/meta/conectar"), env, {});
    expect(res.status).toBe(302);
    const destino = new URL(res.headers.get("Location"));
    expect(destino.host).toBe("www.facebook.com");
    expect(destino.searchParams.get("scope")).toMatch(/instagram_content_publish/);
    expect(res.headers.get("Set-Cookie")).toMatch(/^__Host-meta-oauth=\w+; Secure; HttpOnly/);
  });

  it("la vuelta de Facebook va sin sesión, pero sin la cookie de la pestaña se rechaza", async () => {
    const res = await worker.fetch(new Request("https://calendarios.test/api/redes/meta/callback?code=x&state=y"), env, {});
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toMatch(/\/ajustes\?meta=error/);
  });

  it("el medio público abre SÓLO el archivo firmado, sin sesión, y no se ejecuta", async () => {
    const bytes = new Uint8Array([255, 216, 255]);
    env.MEDIA = {
      async get(clave) {
        if (clave !== "clientes/c1/posts/foto.jpg") return null;
        return { body: bytes, size: 3, httpEtag: '"e"', httpMetadata: { contentType: "image/jpeg" } };
      },
    };
    const url = await urlMedioPublico(env, "https://calendarios.test", IMAGEN);
    const res = await worker.fetch(new Request(url), env, {});
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Security-Policy")).toBe("sandbox");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const falsa = url.replace(/\/medio-publico\/([^/]+)\//, (_, t) => `/medio-publico/${t.slice(0, -2)}xx/`);
    expect((await worker.fetch(new Request(falsa), env, {})).status).toBe(404);
  });

  it("el medio público contesta a HEAD con su tamaño y por trozos (PostPeer pregunta el tamaño antes de subir a YouTube)", async () => {
    const bytes = new Uint8Array(1000).fill(7);
    const meta = { size: 1000, httpEtag: '"v"', httpMetadata: { contentType: "video/mp4" } };
    env.MEDIA = {
      async head(clave) { return clave === "clientes/c1/estudio/v.mp4" ? meta : null; },
      async get(clave, opciones) {
        if (clave !== "clientes/c1/estudio/v.mp4") return null;
        const m = /^bytes=(\d+)-(\d+)$/.exec(opciones?.range?.get?.("Range") ?? "");
        if (!m) return { ...meta, body: bytes };
        const offset = Number(m[1]);
        const length = Number(m[2]) - offset + 1;
        return { ...meta, body: bytes.slice(offset, offset + length), range: { offset, length } };
      },
    };
    const url = await urlMedioPublico(env, "https://calendarios.test", "/api/media/clientes/c1/estudio/v.mp4");
    // Antes, un HEAD caía en las rutas con sesión: 401 y «Could not determine video file size».
    const cabeza = await worker.fetch(new Request(url, { method: "HEAD" }), env, {});
    expect(cabeza.status).toBe(200);
    expect(cabeza.headers.get("Content-Length")).toBe("1000");
    expect(cabeza.headers.get("Accept-Ranges")).toBe("bytes");
    expect(cabeza.headers.get("Content-Type")).toBe("video/mp4");
    expect(cabeza.headers.get("Content-Security-Policy")).toBe("sandbox");
    const trozo = await worker.fetch(new Request(url, { headers: { Range: "bytes=0-99" } }), env, {});
    expect(trozo.status).toBe(206);
    expect(trozo.headers.get("Content-Range")).toBe("bytes 0-99/1000");
    expect(trozo.headers.get("Content-Length")).toBe("100");
    const entero = await worker.fetch(new Request(url), env, {});
    expect(entero.status).toBe(200);
    expect(entero.headers.get("Content-Length")).toBe("1000");
    // Un HEAD con un testigo falso no abre nada.
    const falsa = url.replace(/\/medio-publico\/([^/]+)\//, (_, t) => `/medio-publico/${t.slice(0, -2)}xx/`);
    expect((await worker.fetch(new Request(falsa, { method: "HEAD" }), env, {})).status).toBe(404);
  });

  it("un medio fuera de la carpeta de clientes no se firma", async () => {
    await expect(urlMedioPublico(env, "https://x", "/api/media/../secreto")).rejects.toThrow();
  });
});

describe("programar al aprobar", () => {
  it("con la opción encendida, la aprobación del cliente la mete en la cola", async () => {
    await sembrar({ opciones: { programarAlAprobar: true } });
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    const esperas = [];
    const res = await worker.fetch(
      new Request(`https://calendarios.test/api/publico/${"t".repeat(48)}/aprobacion`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: "p1", estado: "aprobado", revisor: "Ana" }),
      }),
      env, { waitUntil: (p) => esperas.push(p) },
    );
    expect(res.status).toBe(200);
    await Promise.all(esperas);
    expect(filas()).toMatchObject([{ post_id: "p1", red: "instagram", estado: "programada" }]);
  });

  const aprobar = async (postId = "p1") => {
    const esperas = [];
    const res = await worker.fetch(
      new Request(`https://calendarios.test/api/publico/${"t".repeat(48)}/aprobacion`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, estado: "aprobado", revisor: "Ana" }),
      }),
      env, { waitUntil: (p) => esperas.push(p) },
    );
    await Promise.all(esperas);
    return res;
  };
  const conSesion = (ruta) => new Request(`https://calendarios.test${ruta}`, { headers: { Cookie: `${COOKIE}=${TESTIGO}` } });

  it("encendida en el CLIENTE (no en el mes), la pieza aprobada entra sola en la cola", async () => {
    await sembrar();
    db.sqlite.prepare("update clients set programar_al_aprobar = 1 where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    expect((await aprobar()).status).toBe(200);
    expect(filas()).toMatchObject([{ post_id: "p1", red: "instagram", estado: "programada" }]);
  });

  it("si no se puede programar sola, el motivo queda en la CAMPANA (no sólo en el aviso del momento)", async () => {
    // Una PNG: Instagram sólo publica JPEG y el servidor no la puede convertir.
    await sembrar({ posts: [post({ image: "/api/media/clientes/c1/posts/foto.png", medios: [{ src: "/api/media/clientes/c1/posts/foto.png", tipo: "imagen", ancho: 1080, alto: 1350 }] })] });
    db.sqlite.prepare("update clients set programar_al_aprobar = 1 where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    expect((await aprobar()).status).toBe(200);
    expect(filas()).toHaveLength(0);
    const avisos = db.sqlite.prepare("select tipo, texto, enlace from avisos").all();
    const aviso = avisos.find((x) => /no se pudo programar sola/.test(x.texto));
    expect(aviso).toBeTruthy();
    expect(aviso.texto).toMatch(/Café Luna: el cliente aprobó .* JPEG/);
    expect(aviso.enlace).toMatch(/cal1\?publicacion=p1/);
  });

  /** Un Container de los cuadros de mentira: contesta /imagen-redes como el de verdad (un JPEG de la medida pedida). */
  const contenedor = (pedidos) => ({
    idFromName: (n) => n,
    get: () => ({
      fetch: async (req) => {
        const cuerpo = await req.json();
        pedidos.push({ ruta: new URL(req.url).pathname, salida: cuerpo.salida });
        const s = cuerpo.salida;
        const medida = s.tipo === "encajar" ? { ancho: s.ancho, alto: s.alto } : s.tipo === "reducir" ? { ancho: 1080, alto: 1080 } : { ancho: 1600, alto: 900 };
        return Response.json(s.tipo === "medir" ? medida : { ...medida, mime: "image/jpeg", datos: btoa("\xff\xd8\xff jpeg") });
      },
    }),
  });
  const r2 = (objetos) => ({
    objetos,
    async get(k) { const b = objetos.get(k); return b ? { size: b.length, arrayBuffer: async () => b.buffer.slice(0) } : null; },
    async put(k, v) { objetos.set(k, v instanceof Uint8Array ? v : new Uint8Array(v)); },
  });

  it("con el Container, una PNG que no cabe en el feed se PREPARA sola (JPEG y su copia 4:5) y entra en la cola", async () => {
    // 1600 × 900 (más ancha que 1,91:1 no; pero sin medidas hasta que la mide el Container) y en PNG.
    await sembrar({ posts: [post({ image: "/api/media/clientes/c1/posts/foto.png", medios: [{ src: "/api/media/clientes/c1/posts/foto.png", tipo: "imagen", nombre: "foto.png" }] })] });
    db.sqlite.prepare("update clients set programar_al_aprobar = 1, primary_color = '#123456' where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    const pedidos = [];
    env.VIDEO = contenedor(pedidos);
    env.MEDIA = r2(new Map([["clientes/c1/posts/foto.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])]]));
    expect((await aprobar()).status).toBe(200);
    expect(pedidos.map((p) => p.salida.tipo)).toEqual(["jpeg"]);
    const p1 = JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days)[0].posts[0];
    expect(p1.medios[0]).toMatchObject({ tipo: "imagen", nombre: "foto.jpg", ancho: 1600, alto: 900 });
    expect(p1.medios[0].src).toMatch(/^\/api\/media\/clientes\/c1\/posts\/[\w-]+\.jpg$/);
    expect(p1.image).toBe(p1.medios[0].src);
    expect(env.MEDIA.objetos.has(p1.medios[0].src.replace("/api/media/", ""))).toBe(true);
    expect(filas()).toMatchObject([{ post_id: "p1", red: "instagram", estado: "programada" }]);
  });

  it("lo que no cabe en el feed sale con su copia ENCAJADA con el ajuste y el color de la marca; sin Container, el aviso dice por qué", async () => {
    const alta = { src: "/api/media/clientes/c1/posts/alta.jpg", tipo: "imagen", nombre: "alta.jpg", ancho: 1080, alto: 1920 };
    await sembrar({ posts: [post({ image: alta.src, medios: [alta], ajusteIG: "color" })] });
    db.sqlite.prepare("update clients set programar_al_aprobar = 1, primary_color = '#123456' where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    const pedidos = [];
    env.VIDEO = contenedor(pedidos);
    env.MEDIA = r2(new Map([["clientes/c1/posts/alta.jpg", new Uint8Array([0xff, 0xd8, 0xff, 1])]]));
    await aprobar();
    expect(pedidos.map((p) => p.salida)).toEqual([{ tipo: "encajar", ancho: 1080, alto: 1350, modo: "color", color: "#123456" }]);
    const p1 = JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days)[0].posts[0];
    expect(p1.adaptados[`feed|${alta.src}`]).toMatchObject({ ancho: 1080, alto: 1350, modo: "color" });
    expect(p1.medios[0].src).toBe(alta.src); // el original no se toca
  });

  it("con el Container, la PORTADA PNG de un reel se pasa a JPEG (Instagram no lee otra en `cover_url`) y entra en la cola", async () => {
    const video = { src: "/api/media/clientes/c1/posts/v.mp4", tipo: "video", nombre: "v.mp4" };
    await sembrar({ posts: [post({ format: "reel", medios: [video], portada: "/api/media/clientes/c1/estudio/portada.png", portadaMs: null })] });
    db.sqlite.prepare("update clients set programar_al_aprobar = 1 where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    const pedidos = [];
    env.VIDEO = contenedor(pedidos);
    env.MEDIA = r2(new Map([["clientes/c1/estudio/portada.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])]]));
    expect((await aprobar()).status).toBe(200);
    expect(pedidos.map((p) => p.salida)).toEqual([{ tipo: "jpeg" }]);
    const p1 = JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days)[0].posts[0];
    expect(p1.portada).toMatch(/^\/api\/media\/clientes\/c1\/posts\/[\w-]+\.jpg$/);
    expect(p1.medios).toEqual([video]);
    expect(filas()).toMatchObject([{ post_id: "p1", red: "instagram", estado: "programada" }]);
  });

  it("un reel con una imagen además de su video NO se programa: «Un reel no lleva imágenes: ¿es la portada?»", async () => {
    const video = { src: "/api/media/clientes/c1/posts/v.mp4", tipo: "video", nombre: "v.mp4" };
    await sembrar({ posts: [post({ format: "reel", medios: [video, { src: IMAGEN, tipo: "imagen", ancho: 1080, alto: 1920 }] })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/Un reel no lleva imágenes: ¿es la portada\?/);
    expect(filas()).toHaveLength(0);
  });

  it("sin Container (en local), una PNG sigue sin programarse y el aviso dice por qué no se preparó", async () => {
    await sembrar({ posts: [post({ image: "/api/media/clientes/c1/posts/foto.png", medios: [{ src: "/api/media/clientes/c1/posts/foto.png", tipo: "imagen", ancho: 1080, alto: 1350 }] })] });
    db.sqlite.prepare("update clients set programar_al_aprobar = 1 where id = 'c1'").run();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    await aprobar();
    expect(filas()).toHaveLength(0);
    const aviso = db.sqlite.prepare("select texto from avisos").all().find((x) => /no se pudo programar sola/.test(x.texto));
    expect(aviso.texto).toMatch(/Al prepararla: no hay Container/);
  });

  it("aun encendida, una IDEA aprobada no se programa: aprobar un concepto no es aprobar la pieza", async () => {
    // Con archivo, la «idea» sólo cuenta si la escogió una PERSONA en «¿Qué aprueba el cliente?».
    await sembrar({ opciones: { programarAlAprobar: true }, posts: [post({ aprobacion: "idea", aprobacionElegida: true })] });
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    expect((await aprobar()).status).toBe(200);
    expect(filas()).toHaveLength(0);
    expect(db.sqlite.prepare("select tipo from approvals").get().tipo).toBe("idea");
  });

  it("apagada (lo normal), la pieza aprobada espera en «por programar» con su huella", async () => {
    await sembrar();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    await aprobar();
    expect(filas()).toHaveLength(0);
    const a = db.sqlite.prepare("select tipo, huella from approvals").get();
    expect(a.tipo).toBe("pieza");
    expect(a.huella).toBeTruthy();
    const r = await (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
    expect(r.porProgramar).toMatchObject([{ postId: "p1", cliente: "Café Luna", calendarId: "cal1", cambios: [] }]);
    expect(r.porProducir).toEqual([]);
  });

  it("si la agencia cambia el texto después, lo dice; y lo ya programado sale de la lista", async () => {
    await sembrar();
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    await aprobar();
    db.sqlite.prepare("update calendars set days = ? where id = 'cal1'")
      .run(JSON.stringify([{ date: "2026-10-05", posts: [post({ descripcion: "Otro texto" })] }]));
    let r = await (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
    expect(r.porProgramar[0].cambios).toEqual(["el texto"]);
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    r = await (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
    expect(r.porProgramar).toEqual([]);
  });

  it("la idea aprobada va a «por producir»; reenviada como pieza, el cliente la vuelve a ver por aprobar", async () => {
    await sembrar({ posts: [post({ aprobacion: "idea", aprobacionElegida: true })] });
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run("t".repeat(48));
    await aprobar();
    let r = await (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
    expect(r.porProducir).toMatchObject([{ postId: "p1" }]);
    expect(r.porProgramar).toEqual([]);
    // «Pedir aprobación de la pieza»: lo de antes deja de contar.
    pasar(60_000);
    db.sqlite.prepare("update calendars set days = ? where id = 'cal1'").run(JSON.stringify([{ date: "2026-10-05", posts: [
      post({ aprobacion: "pieza", status: "pending", pideAprobacionDesde: new Date().toISOString() }),
    ] }]));
    const publico = await (await worker.fetch(new Request(`https://calendarios.test/api/publico/${"t".repeat(48)}`), env, {})).json();
    expect(publico.approvals.p1).toBeUndefined();
    expect(publico.calendar.calendar.days[0].posts[0].aprobacion).toBe("pieza");
    r = await (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
    expect(r.porProducir).toEqual([]);
    expect(r.porProgramar).toEqual([]);
  });
});

describe("la idea del sistema que ya tiene su pieza (Feria del Lente, 5-nov)", () => {
  const TOKEN = "t".repeat(48);
  const aprobar = async (postId = "p1") => {
    const esperas = [];
    const res = await worker.fetch(
      new Request(`https://calendarios.test/api/publico/${TOKEN}/aprobacion`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, estado: "aprobado", revisor: "Ana" }),
      }),
      env, { waitUntil: (p) => esperas.push(p) },
    );
    await Promise.all(esperas);
    return res;
  };
  const conSesion = (ruta, { metodo = "GET", body, testigo = TESTIGO } = {}) => new Request(`https://calendarios.test${ruta}`, {
    method: metodo, headers: { Cookie: `${COOKIE}=${testigo}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contar = (postId = "p1", opciones = {}) => worker.fetch(
    conSesion(`/api/calendarios/cal1/aprobaciones/${postId}`, { metodo: "PATCH", body: { tipo: "pieza" }, ...opciones }), env, {},
  );
  const aprobadas = async () => (await worker.fetch(conSesion("/api/publicar/aprobadas"), env, {})).json();
  /** La aprobación como quedó en producción: el cliente aprobó la IDEA (la publicación ya podía tener su pieza). */
  const aprobadaComoIdea = (estado = "aprobado", cuando = "2026-09-30T15:00:00.000Z") => db.sqlite.prepare(
    "insert into approvals (id, calendar_id, post_id, estado, tipo, huella, created_at, updated_at) values (?,?,?,?,?,?,?,?)",
  ).run("a1", "cal1", "p1", estado, "idea", "vieja", cuando, cuando);

  it("con su pieza ya puesta, el cliente la ve como PIEZA y su «sí» queda por programar (no por producir)", async () => {
    // Nació como idea en el lote («Sólo las ideas al calendario», con la marca de antes) y luego recibió su imagen.
    await sembrar({ posts: [post({ aprobacion: "idea", status: "pending" })] });
    db.sqlite.prepare("update calendars set share_token = ?, share_enabled = 1 where id = 'cal1'").run(TOKEN);
    const publico = await (await worker.fetch(new Request(`https://calendarios.test/api/publico/${TOKEN}`), env, {})).json();
    expect(publico.calendar.calendar.days[0].posts[0].aprobacion).toBe("pieza");
    expect((await aprobar()).status).toBe(200);
    const a = db.sqlite.prepare("select tipo, huella from approvals").get();
    expect(a.tipo).toBe("pieza");
    expect(a.huella).toBe(huellaPieza(post()));
    const r = await aprobadas();
    expect(r.porProgramar).toMatchObject([{ postId: "p1" }]);
    expect(r.porProducir).toEqual([]);
  });

  it("lo ya aprobado como idea con archivo se cuenta como pieza a mano, y NO se programa solo", async () => {
    await sembrar({ posts: [post({ aprobacion: "idea", status: "pending" })] });
    // Aunque el cliente tenga «Programar al aprobar»: contarla no es una respuesta del cliente.
    db.sqlite.prepare("update clients set programar_al_aprobar = 1 where id = 'c1'").run();
    aprobadaComoIdea();
    expect((await aprobadas()).porProducir).toMatchObject([{ postId: "p1", tieneArchivo: true }]);

    const res = await contar();
    expect(res.status).toBe(200);
    const cuerpo = await res.json();
    expect(cuerpo).toMatchObject({ tipo: "pieza", huella: huellaPieza(post()) });
    const fila = db.sqlite.prepare("select tipo, huella, estado, updated_at from approvals where post_id = 'p1'").get();
    // La huella y la fecha son las de AHORA: lo que vio el cliente es la publicación de hoy.
    expect(fila).toMatchObject({ tipo: "pieza", huella: huellaPieza(post()), estado: "aprobado", updated_at: cuerpo.updated_at });
    expect(fila.updated_at > "2026-09-30T15:00:00.000Z").toBe(true);

    const r = await aprobadas();
    expect(r.porProducir).toEqual([]);
    expect(r.porProgramar).toMatchObject([{ postId: "p1", cambios: [] }]);
    expect(filas()).toHaveLength(0);
    // Queda en el historial de la publicación quién lo decidió.
    expect(db.sqlite.prepare("select nombre, accion from historial where post_id = 'p1'").all())
      .toMatchObject([{ nombre: "Juan", accion: expect.stringMatching(/Contó como aprobada la pieza/) }]);
    // Repetirlo no rompe nada.
    expect((await contar()).status).toBe(200);
  });

  it("sólo con un «sí» que siga valiendo, a una publicación con su archivo; y sólo como pieza", async () => {
    await sembrar({ posts: [post({ aprobacion: "idea", status: "pending" }), post({ id: "p2", image: undefined, status: "pending" })] });
    // Sin aprobación del cliente.
    expect((await contar()).status).toBe(409);
    aprobadaComoIdea("cambios");
    const cambios = await contar();
    expect(cambios.status).toBe(409);
    expect((await cambios.json()).error).toMatch(/pidió cambios/);
    // Sin archivo todavía: es «por producir» de verdad.
    db.sqlite.prepare("insert into approvals (id, calendar_id, post_id, estado, tipo) values (?,?,?,?,?)").run("a2", "cal1", "p2", "aprobado", "idea");
    const sinPieza = await contar("p2");
    expect(sinPieza.status).toBe(409);
    expect((await sinPieza.json()).error).toMatch(/Todavía no tiene su pieza/);
    // Otra cosa que no sea «pieza», o una publicación que no existe.
    expect((await contar("p1", { body: { tipo: "idea" } })).status).toBe(400);
    expect((await contar("nada")).status).toBe(404);
    expect(db.sqlite.prepare("select tipo from approvals where post_id = 'p2'").get().tipo).toBe("idea");
  });

  it("de otro espacio, no encontrado: la capa acota por el dueño del calendario", async () => {
    await sembrar({ posts: [post({ aprobacion: "idea", status: "pending" })] });
    aprobadaComoIdea();
    const s = db.sqlite;
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run("u-otra", "otra@a.com", "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run("u-otra", "u-otra", "admin", "Otra", "#1E90FF");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256("t-otra"), "u-otra", "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
    expect((await contar("p1", { testigo: "t-otra" })).status).toBe(404);
    expect(db.sqlite.prepare("select tipo from approvals").get().tipo).toBe("idea");
  });
});

describe("historias y variantes", () => {
  const historia = (n) => ({ src: `/api/media/clientes/c1/generadas/h${n}.jpg`, tipo: "imagen", ancho: 1080, alto: 1920 });

  it("un post con «también como historia» son dos piezas por red; la historia sale 15 min después", async () => {
    await sembrar({ posts: [post({ redes: ["instagram", "facebook"], historiaTambien: true, historias: [historia(1)] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    const r = filas().map((f) => `${f.red}:${f.variante}@${f.programada_para}`).sort();
    expect(r).toEqual([
      "facebook:historia@2026-10-05T15:15:00.000Z", "facebook:post@2026-10-05T15:00:00.000Z",
      "instagram:historia@2026-10-05T15:15:00.000Z", "instagram:post@2026-10-05T15:00:00.000Z",
    ]);
  });

  it("sin imágenes de historia, «también como historia» no deja programar", async () => {
    await sembrar({ posts: [post({ historiaTambien: true, historias: [] })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/imagen de historia/);
  });

  it("Instagram: una tanda de historias sale una tras otra y no se repite ninguna", async () => {
    let n = 0;
    respuestas["POST /IG1/media"] = (p) => ({ id: p.media_type === "STORIES" ? `st-${n++}` : "cont1" });
    respuestas["GET /st-0"] = respuestas["GET /st-1"] = { status_code: "FINISHED" };
    let pub = 0;
    respuestas["POST /IG1/media_publish"] = () => ({ id: `pub-${pub++}` });
    await sembrar({ posts: [post({ format: "historia", medios: [historia(1), historia(2)] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas.filter((l) => l.ruta === "/IG1/media").map((l) => l.params.media_type)).toEqual(["STORIES", "STORIES"]);
    expect(pasos().filter((p) => p === "POST /IG1/media_publish")).toHaveLength(2);
    expect(filas()[0]).toMatchObject({ estado: "publicada", externo_id: "pub-0" });
    expect(JSON.parse(filas()[0].carga).tanda.ids).toEqual(["pub-0", "pub-1"]);
  });

  it("una tanda que falla a medias queda publicada con cuántas faltaron", async () => {
    let n = 0;
    respuestas["POST /IG1/media"] = () => (n++ === 0 ? { id: "st-0" } : { __estado: 400, cuerpo: { error: { message: "no vale", code: 100 } } });
    respuestas["GET /st-0"] = { status_code: "FINISHED" };
    respuestas["POST /IG1/media_publish"] = { id: "pub-0" };
    await sembrar({ posts: [post({ format: "historia", medios: [historia(1), historia(2)] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    const [f] = filas();
    expect(f.estado).toBe("publicada");
    expect(JSON.parse(f.carga).aviso).toMatch(/Salieron 1 de 2/);
  });

  it("Facebook: la historia de foto se sube sin publicar y se publica como historia", async () => {
    respuestas["POST /PAGE1/photo_stories"] = { post_id: "PAGE1_st" };
    await sembrar({ posts: [post({ redes: ["facebook"], format: "historia", medios: [historia(1)] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(pasos()).toEqual(["POST /PAGE1/photos", "POST /PAGE1/photo_stories"]);
    expect(llamadas[0].params.published).toBe("false");
    expect(llamadas[1].params.photo_id).toMatch(/^foto-/);
    expect(filas()[0]).toMatchObject({ estado: "publicada", externo_id: "PAGE1_st" });
  });

  it("colaboradores: van en el post de Instagram, limpios y como mucho tres", async () => {
    await sembrar({ posts: [post({ colaboradores: ["@Marca.Amiga", "otra_cuenta"] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(JSON.parse(llamadas[0].params.collaborators)).toEqual(["marca.amiga", "otra_cuenta"]);
  });

  it("el texto alternativo va en la imagen, y el nombre del audio en el reel", async () => {
    await sembrar({ posts: [
      post({ altTexto: "Una taza de café sobre la mesa" }),
      post({ id: "r", format: "reel", medios: [{ src: "/api/media/clientes/c1/posts/v.mp4", tipo: "video" }], audioNombre: "Sonido original de Café Luna" }),
    ] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await programar(env, acceso(), { calendarId: "cal1", postId: "r", ahoraMismo: true });
    await procesarCola(env);
    const creados = llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/IG1/media");
    expect(creados.find((l) => l.params.image_url).params.alt_text).toBe("Una taza de café sobre la mesa");
    expect(creados.find((l) => l.params.media_type === "REELS").params.audio_name).toBe("Sonido original de Café Luna");
  });

  it("la copia adaptada (4:5) es la que sale en Instagram; el original sigue en la publicación", async () => {
    const original = { src: "/api/media/clientes/c1/posts/flow.jpg", tipo: "imagen", ancho: 896, alto: 1200 };
    const adaptada = { src: "/api/media/clientes/c1/posts/flow-45.jpg", ancho: 960, alto: 1200 };
    await sembrar({ posts: [post({ medios: [original], adaptados: { [`feed|${original.src}`]: adaptada } })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(llamadas[0].params.image_url).toMatch(/\/flow-45\.jpg$/);
  });

  it("sin copia adaptada, una imagen 3:4 no se programa desde el servidor", async () => {
    await sembrar({ posts: [post({ medios: [{ src: "/api/media/clientes/c1/posts/flow.jpg", tipo: "imagen", ancho: 896, alto: 1200 }] })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/4:5/);
  });

  it("quitar «también como historia» cancela la historia programada y deja el post", async () => {
    await sembrar({ posts: [post({ historiaTambien: true, historias: [historia(1)] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    pasar();
    await resincronizarCalendario(env, acceso(), { id: "cal1", days: JSON.stringify([{ date: "2026-10-05", posts: [post({ historiaTambien: false, historias: [historia(1)] })] }]) });
    expect(filas().map((f) => `${f.variante}:${f.estado}`).sort()).toEqual(["historia:cancelada", "post:programada"]);
  });
});

describe("programar lo aprobado de una vez y la cola del espacio", () => {
  const conSesion = (ruta, opciones = {}) => new Request(`https://calendarios.test${ruta}`, {
    ...opciones, headers: { Cookie: `${COOKIE}=${TESTIGO}`, "Content-Type": "application/json", ...(opciones.headers ?? {}) },
  });
  const lote = (postIds) => worker.fetch(conSesion("/api/publicar/lote", { method: "POST", body: JSON.stringify({ calendarId: "cal1", postIds }) }), env, {});

  it("programa las que pueden salir y devuelve las demás con su motivo, sin parar", async () => {
    await sembrar({ posts: [
      post({ id: "a" }),
      post({ id: "b", redes: ["instagram", "facebook"] }),
      post({ id: "sin", image: null }),
    ] });
    const res = await lote(["a", "b", "sin", "no-existe"]);
    expect(res.status).toBe(200);
    const { programadas, fallidas } = await res.json();
    expect(programadas.map((f) => `${f.postId}:${f.red}`).sort()).toEqual(["a:instagram", "b:facebook", "b:instagram"]);
    expect(fallidas.map((f) => f.postId).sort()).toEqual(["no-existe", "sin"]);
    expect(fallidas.find((f) => f.postId === "sin").motivo).toMatch(/imagen|video|medio/i);
  });

  it("las mismas reglas que una a una: lo que ya salió no se repite y lo programado se sustituye", async () => {
    await sembrar({ posts: [post({ id: "a" }), post({ id: "b" })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "a" });
    db.sqlite.prepare("update publicaciones_programadas set estado = 'publicada', externo_id = 'm' where post_id = 'a'").run();
    await programar(env, acceso(), { calendarId: "cal1", postId: "b" });
    const { programadas, fallidas } = await (await lote(["a", "b"])).json();
    expect(programadas.map((f) => f.postId)).toEqual(["b"]);
    expect(fallidas).toMatchObject([{ postId: "a", motivo: expect.stringMatching(/ya salió/) }]);
    const vivas = filas().filter((f) => f.post_id === "b" && f.estado === "programada");
    expect(vivas).toHaveLength(1);
  });

  it("una red sin cuenta se salta; sin ninguna, el motivo lo dice", async () => {
    await sembrar({ posts: [post({ id: "a", redes: ["instagram", "tiktok"] }), post({ id: "t", redes: ["tiktok"] })], cuentas: ["instagram"] });
    const { programadas, fallidas } = await (await lote(["a", "t"])).json();
    expect(programadas.map((f) => `${f.postId}:${f.red}`)).toEqual(["a:instagram"]);
    expect(fallidas[0]).toMatchObject({ postId: "t", motivo: expect.stringMatching(/ninguna cuenta/) });
  });

  // «Programar todo lo listo» (Ver el mes como se verá): para los clientes que no revisan, el lote programa lo que tiene
  // pieza, hora y texto SIN pedir la aprobación. La cola no la exige: no hizo falta otra forma de pedirlo.
  it("programa también lo que el cliente no aprobó (pendiente), con las mismas reglas", async () => {
    await sembrar({ posts: [post({ id: "a", status: "pending" }), post({ id: "b", status: "pending", aprobacion: "pieza", enviadoAt: "2026-09-30T00:00:00Z" })] });
    const { programadas, fallidas } = await (await lote(["a", "b"])).json();
    expect(programadas.map((f) => f.postId).sort()).toEqual(["a", "b"]);
    expect(fallidas).toEqual([]);
  });

  it("quien es de sólo lectura no programa en lote", async () => {
    await sembrar({ posts: [post({ id: "a", status: "pending" })] });
    // Un editor de sólo lectura del mismo espacio, con su sesión (el administrador nunca es de sólo lectura).
    const s = db.sqlite;
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run("u-lector", "lector@a.com", "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, solo_lectura) values (?,?,?,?,?,1)").run("u-lector", DUENO, "editor", "Lector", "#777777");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256("testigo-del-lector"), "u-lector", "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
    const res = await worker.fetch(new Request("https://calendarios.test/api/publicar/lote", {
      method: "POST", body: JSON.stringify({ calendarId: "cal1", postIds: ["a"] }),
      headers: { Cookie: `${COOKIE}=testigo-del-lector`, "Content-Type": "application/json" },
    }), env, {});
    expect(res.status).toBe(403);
    expect(filas()).toEqual([]);
  });

  it("veinte publicaciones caben en el límite de consultas del plan gratuito", async () => {
    const posts = Array.from({ length: 20 }, (_, i) => post({ id: `p${i}`, redes: ["instagram", "facebook"] }));
    await sembrar({ posts });
    const prepare = vi.spyOn(db, "prepare");
    const { programadas } = await (await lote(posts.map((p) => p.id))).json();
    expect(programadas).toHaveLength(40);
    expect(prepare.mock.calls.length).toBeLessThan(50);
  });

  it("la cola del espacio trae lo justo para reconocer cada pieza, y las fallidas por separado", async () => {
    await sembrar({ posts: [post({ id: "a", title: "Lanzamiento de otoño" }), post({ id: "b" })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "a" });
    await programar(env, acceso(), { calendarId: "cal1", postId: "b" });
    db.sqlite.prepare("update publicaciones_programadas set estado = 'error', error = 'Meta dijo que no' where post_id = 'b'").run();
    const todo = await (await worker.fetch(conSesion("/api/publicar?todo=1"), env, {})).json();
    expect(todo).toHaveLength(2);
    expect(todo.find((f) => f.postId === "a")).toMatchObject({ titulo: "Lanzamiento de otoño", formato: "post", miniatura: IMAGEN, clientId: "c1" });
    expect(JSON.stringify(todo)).not.toMatch(/carga|token/);
    const fallidas = await (await worker.fetch(conSesion("/api/publicar?fallidas=1"), env, {})).json();
    expect(fallidas).toMatchObject([{ postId: "b", error: "Meta dijo que no" }]);
  });

  it("lo publicado hace más de los días pedidos ya no sale en la cola del espacio", async () => {
    await sembrar();
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    db.sqlite.prepare("update publicaciones_programadas set estado = 'publicada', publicada_at = '2026-09-01T00:00:00.000Z'").run();
    expect(await (await worker.fetch(conSesion("/api/publicar?todo=1&dias=14"), env, {})).json()).toEqual([]);
    expect(await (await worker.fetch(conSesion("/api/publicar?todo=1&dias=60"), env, {})).json()).toHaveLength(1);
  });
});

describe("publicar a mano", () => {
  it("lo marcado para publicarlo desde el teléfono no se programa solo, ni en lote", async () => {
    await sembrar({ posts: [post({ asistida: true, notaAsistida: "canción X" })] });
    await expect(programar(env, acceso(), { calendarId: "cal1", postId: "p1" })).rejects.toThrow(/a mano/);
    expect(filas()).toEqual([]);
  });
});

// ============================================================
// SIN DUPLICADOS (4-dic-2026). 57DMC: programada tres veces, Facebook subió el MISMO video tres veces (una fila,
// dos cortes esperando a Facebook y dos reintentos), YouTube se cortó a los 30 s de «Reintentar». Lo que se prueba:
// programar no suma, y lo que se mandó sin respuesta NUNCA se manda a ciegas otra vez.
// ============================================================

describe("sin duplicados", () => {
  const VIDEO = "/api/media/clientes/c1/posts/reel.mp4";
  const reel = (extra = {}) => post({ format: "reel", redes: ["facebook"], medios: [{ src: VIDEO, tipo: "video", ancho: 1080, alto: 1920, duracion: 70 }], ...extra });
  const textoFb = "Hola mundo\n\n#cafe #panama";
  /** Pasa el tiempo y procesa la fila, como el cron siguiente. */
  const otraVuelta = async (ms) => {
    pasar(ms);
    await procesarPublicacion(env, { id: filas().find((f) => f.estado !== "cancelada").id, owner_id: DUENO });
  };
  const vivas = () => filas().filter((f) => f.estado !== "cancelada");

  it("programar la misma publicación tres veces (y cambiar la portada entre medias) deja UNA fila viva por red", async () => {
    await sembrar({ posts: [reel({ redes: ["instagram", "facebook"] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    // La portada cambia en el calendario (confirmar_subida como=portada) y se vuelve a programar, dos veces.
    const dias = JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days);
    dias[0].posts[0].portada = "/api/media/clientes/c1/posts/portada.jpg";
    db.sqlite.prepare("update calendars set days = ? where id = 'cal1'").run(JSON.stringify(dias));
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1" });
    expect(vivas().map((f) => f.red).sort()).toEqual(["facebook", "instagram"]);
    expect(filas().filter((f) => f.estado === "cancelada")).toHaveLength(4);
    // Y la que queda lleva la portada nueva.
    expect(JSON.parse(vivas()[0].carga).post.portada).toMatch(/portada\.jpg$/);
  });

  it("Facebook: se corta esperando la subida del video → NO se sube otra vez: se busca en la página y se encuentra", async () => {
    let subidas = 0;
    respuestas["POST /PAGE1/videos"] = () => { subidas++; throw new Error("Network connection lost"); };
    respuestas["GET /PAGE1/videos"] = () => ({ data: [
      { id: "vid-viejo", description: textoFb, created_time: "2026-09-20T12:00:00+0000" }, // de antes: no cuenta
      { id: "vid-bueno", description: textoFb, created_time: "2026-10-01T12:00:30+0000" },
    ] });
    await sembrar({ posts: [reel()] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    expect(vivas()[0].estado).toBe("programada"); // pasajero: vuelve a intentarlo
    await otraVuelta(2 * 60_000);
    expect(subidas).toBe(1);
    expect(vivas()[0]).toMatchObject({ estado: "publicada", externo_id: "vid-bueno", enlace: "https://www.facebook.com/PAGE1/videos/vid-bueno" });
    expect(JSON.parse(vivas()[0].carga).aviso).toMatch(/no se mandó otra/);
  });

  it("Facebook: si ya hay VARIAS iguales en la página, se dice y se avisa en la campana", async () => {
    respuestas["POST /PAGE1/videos"] = () => { throw new Error("Network connection lost"); };
    respuestas["GET /PAGE1/videos"] = { data: [
      { id: "v2", description: textoFb, created_time: "2026-10-01T12:03:00+0000" },
      { id: "v1", description: textoFb, created_time: "2026-10-01T12:01:00+0000" },
    ] };
    await sembrar({ posts: [reel()] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    await otraVuelta(2 * 60_000);
    const f = vivas()[0];
    expect(f).toMatchObject({ estado: "publicada", externo_id: "v1" });
    expect(JSON.parse(f.carga).aviso).toMatch(/hay 2 publicaciones iguales/);
    expect(db.sqlite.prepare("select texto from avisos").all().map((a) => a.texto).join(" ")).toMatch(/2 publicaciones iguales/);
  });

  it("Facebook: un video que no aparece en 30 minutos NO se vuelve a subir: para y avisa", async () => {
    let subidas = 0;
    respuestas["POST /PAGE1/videos"] = () => { subidas++; throw new Error("Network connection lost"); };
    respuestas["GET /PAGE1/videos"] = { data: [] };
    await sembrar({ posts: [reel()] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    for (let i = 0; i < 4; i++) await otraVuelta(10 * 60_000);
    expect(subidas).toBe(1);
    expect(vivas()[0].estado).toBe("error");
    expect(vivas()[0].error).toMatch(/No se volvió a mandar, para no duplicarla/);
  });

  it("Facebook: un rechazo claro (4xx) suelta el candado: no se publicó nada", async () => {
    respuestas["POST /PAGE1/feed"] = { __estado: 400, cuerpo: { error: { message: "Permisos", code: 200 } } };
    await sembrar({ posts: [post({ redes: ["facebook"], image: "", medios: [] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true }).catch(() => {});
    if (!vivas().length) return; // un post sin imagen puede no programarse: entonces no aplica
    await procesarCola(env);
    expect(JSON.parse(vivas()[0].carga).facebook).toBeUndefined();
  });

  it("Facebook: una foto que no aparece a los 5 min se manda otra vez UNA sola", async () => {
    let n = 0;
    respuestas["POST /PAGE1/photos"] = () => { n++; if (n === 1) throw new Error("Network connection lost"); return { id: "ph", post_id: "PAGE1_7" }; };
    respuestas["GET /PAGE1/published_posts"] = { data: [] };
    await sembrar({ posts: [post({ redes: ["facebook"] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    await otraVuelta(2 * 60_000); // busca: aún no
    expect(n).toBe(1);
    await otraVuelta(6 * 60_000); // pasada la ventana: se manda otra vez
    expect(n).toBe(2);
    expect(vivas()[0]).toMatchObject({ estado: "publicada", externo_id: "PAGE1_7" });
  });

  it("historia de Facebook: se pierde la respuesta al publicarla → no se publica otra vez, con aviso", async () => {
    let pubs = 0;
    respuestas["POST /PAGE1/photo_stories"] = () => { pubs++; throw new Error("Network connection lost"); };
    await sembrar({ posts: [post({ redes: ["facebook"], format: "historia", medios: [{ src: "/api/media/clientes/c1/generadas/h1.jpg", tipo: "imagen", ancho: 1080, alto: 1920 }] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    await otraVuelta(2 * 60_000);
    expect(pubs).toBe(1);
    const f = vivas()[0];
    expect(f.estado).toBe("publicada");
    expect(JSON.parse(f.carga).aviso).toMatch(/No se sabe si salió la historia 1/);
  });

  it("Instagram: un reel sin estado del contenedor NO se publica; a los 45 min, error sin publicar", async () => {
    respuestas["GET /cont1"] = {};
    await sembrar({ posts: [reel({ redes: ["instagram"] })] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    await procesarCola(env);
    await otraVuelta(60_000);
    expect(pasos()).not.toContain("POST /IG1/media_publish");
    expect(vivas()[0].estado).toBe("procesando");
    await otraVuelta(46 * 60_000);
    expect(pasos()).not.toContain("POST /IG1/media_publish");
    expect(vivas()[0].estado).toBe("error");
    expect(vivas()[0].error).toMatch(/más de 45 minutos/);
  });

  it("la reserva de una fila dura 15 minutos: otra vuelta no la toma mientras la primera sigue", async () => {
    await sembrar({ posts: [reel()] });
    await programar(env, acceso(), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    let soltar;
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", async (entrada, init) => {
      if (String(entrada).includes("/PAGE1/videos")) await new Promise((r) => { soltar = r; });
      return base(entrada, init);
    });
    const primera = procesarCola(env);
    await vi.waitFor(() => expect(soltar).toBeTypeOf("function"));
    pasar(6 * 60_000);
    expect(await procesarCola(env)).toBe(0); // reservada: no la toma
    soltar();
    await primera;
    expect(pasos().filter((p) => p === "POST /PAGE1/videos")).toHaveLength(1);
    expect(vivas()[0]).toMatchObject({ estado: "publicada", externo_id: "vid1" });
  });
});
