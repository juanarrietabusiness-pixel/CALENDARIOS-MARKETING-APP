import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";


// ============================================================
// «El motor de los videos» (Ajustes → IA, 0106), contra una D1 de verdad
//
//   1. Nace en «Recomendado»; lo cambia sólo el administrador y sólo a un motor que valga para todo.
//   2. Lo del cliente manda (un motor o «recomendado») y la galería dice el que va de verdad.
//   3. Mejorar un video: el costo llega con los motores que pueden; el escogido vale para ése; nada se crea sin el sí.
//   4. Claude lo respeta (ver_estudio, crear_en_estudio, crear_reel, mejorar_video) y dice cuándo no pudo.
// ============================================================

const JEFE = "u-jefe";
const EDITOR = "u-editor";
const TESTIGO = { [JEFE]: "t-jefe", [EDITOR]: "t-editor" };
const USUARIO = { id: JEFE, nombre: "Juan" };
let db;
let env;

const GUION = {
  segundos: 9, gancho: "¿Piel sensible?", llamado: "Pídelos hoy", locucion: "Los wipes la cuidan. Escríbenos hoy.",
  planos: [{ desde: 0, escena: "El bebé llora" }, { desde: 3, escena: "La caja de wipes" }, { desde: 6, escena: "El bebé sonríe" }],
};

beforeEach(async () => {
  db = d1EnMemoria();
  env = {
    DB: db, KIE_API_KEY: "k", ASSETS: { fetch: async () => new Response("") },
    MEDIA: { head: async () => ({ size: 1 }), get: async () => null, put: async () => {}, delete: async () => {} },
  };
  const s = db.sqlite;
  for (const [id, rol] of [[JEFE, "admin"], [EDITOR, "editor"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(id, JEFE, rol, id, "#1E90FF");
  }
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Dcasa");
  s.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime, ancho, alto, bytes, prompt, ajustes) values (?,?,?,?,?,?,?,?,?,?,?)")
    .run("v1", JEFE, "c1", "clientes/c1/estudio/v1.mp4", "video", "video/mp4", 1080, 1920, 5_000_000, "Mi video", JSON.stringify({ duracion: 8 }));
});

const pedir = async (quien, ruta, { method = "GET", body } = {}) => {
  const r = await worker.fetch(new Request(`https://calendarios.test/api${ruta}`, {
    method, headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  return { status: r.status, datos: await r.json().catch(() => null) };
};
const poner = (motor_video, quien = JEFE) => pedir(quien, "/ajustes", { method: "PUT", body: { motor_video } });
const efectivo = async () => (await pedir(JEFE, "/estudio/c1")).datos.motorVideo;
const mejorar = (cuerpo) => pedir(JEFE, "/estudio/c1/mejorar-video", { method: "POST", body: { archivoId: "v1", modo: "look", look: "dorada", ...cuerpo } });
const mcp = () => crearHerramientasMCP({ env, acceso: crearAcceso(db, JEFE), usuario: USUARIO });
const llamar = async (n, e) => (await mcp().llamar(n, { cliente: "Dcasa", ...e })).content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
const creados = () => db.sqlite.prepare("select (select count(*) from estudio_trabajos) + (select count(*) from estudio_encargos) n").get().n;

describe("el ajuste", () => {
  it("nace en «Recomendado»; el administrador pone uno para todo y vuelve", async () => {
    expect((await pedir(JEFE, "/ajustes")).datos.motor_video).toBeNull();
    expect(await efectivo()).toBe("");
    expect((await poner("kling-3-kie")).datos.motor_video).toBe("kling-3-kie");
    expect(await efectivo()).toBe("kling-3-kie");
    expect((await pedir(JEFE, "/estudio/motores")).datos.motorVideo).toBe("kling-3-kie");
    expect((await poner(null)).datos.motor_video).toBeNull();
    expect(await efectivo()).toBe("");
  });

  it("un editor no lo cambia; uno de imagen, en pausa o inventado no entra", async () => {
    expect((await poner("kling-3-kie", EDITOR)).status).toBe(403);
    for (const malo of ["nano-banana-pro", "topaz-video-kie", "gemini-omni-1-2-kie", "no-existe", 7]) expect((await poner(malo)).status, String(malo)).toBe(400);
  });

  it("un cliente puede tener lo suyo, o salirse del motor único", async () => {
    await poner("kling-3-kie");
    const kit = (video) => pedir(JEFE, "/estudio/c1/kit", { method: "PUT", body: { kit: { modelos: { video } } } });
    const r = await kit("muse-video-2-kie");
    expect(r.status, JSON.stringify(r.datos)).toBe(200);
    expect(await efectivo()).toBe("muse-video-2-kie");
    expect((await kit("recomendado")).datos.kit.modelos.video).toBe("recomendado");
    expect(await efectivo()).toBe("");
    await kit("");
    expect(await efectivo()).toBe("kling-3-kie");
  });

  it("un motor que se retire después se lee como «Recomendado»", async () => {
    db.sqlite.prepare("insert into ajustes_espacio (id, owner_id, motor_video) values (?,?,?)").run(JEFE, JEFE, "retirado-kie");
    expect((await pedir(JEFE, "/ajustes")).datos.motor_video).toBeNull();
    expect(await efectivo()).toBe("");
  });
});

describe("mejorar un video", () => {
  it("el costo llega con los motores que pueden, y no se crea nada", async () => {
    const r = await mejorar();
    expect(r.status).toBe(409);
    expect(r.datos.motor).toBe("minimax-h3-kie");
    expect(r.datos.motores.find((m) => m.recomendado).id).toBe("minimax-h3-kie");
    expect(r.datos.motores.length).toBeGreaterThan(1);
    const otro = await mejorar({ modelo: "muse-video-2-kie" });
    expect(otro.datos).toMatchObject({ motor: "muse-video-2-kie", codigo: "confirmar" });
    expect(otro.datos.costo).toBeCloseTo(r.datos.motores.find((m) => m.id === "muse-video-2-kie").costo);
    expect(creados()).toBe(0);
  });

  it("con uno para todo que no puede, avisa y propone; pedido a mano, se niega", async () => {
    await poner("kling-3-kie");
    const r = await mejorar();
    expect(r.datos.motor).toBe("minimax-h3-kie");
    expect(r.datos.aviso).toMatch(/Kling 3\.0.*no sigue un video/);
    expect((await mejorar({ modelo: "kling-3-kie" })).status).toBe(400);
    expect(creados()).toBe(0);
  });
});

describe("Claude (MCP)", () => {
  it("ver_estudio dice qué motor toca", async () => {
    expect(await llamar("ver_estudio")).toMatch(/MOTOR DE VIDEO: el recomendado según el video/);
    await poner("wan-3-kie");
    expect(await llamar("ver_estudio")).toMatch(/MOTOR DE VIDEO: uno para todo, Wan 3\.0.*wan-3-kie/);
  });

  it("mejorar_video ofrece los demás con su precio y acepta otro", async () => {
    const t = await llamar("mejorar_video", { video: "v1", archivo_id: "v1", modo: "look", look: "dorada" });
    expect(t).toMatch(/NO SE CREÓ NADA/);
    expect(t).toMatch(/MiniMax H3 \(minimax-h3-kie\).*el recomendado, el que va.*muse-video-2-kie/);
    expect(await llamar("mejorar_video", { video: "v1", archivo_id: "v1", modo: "look", look: "dorada", modelo: "muse-video-2-kie" })).toMatch(/Muse Video 2/);
    expect(creados()).toBe(0);
  });

  it("crear_reel va con el motor para todo; con otro pedido, ése; si no puede, lo dice", async () => {
    expect(await llamar("crear_reel", { guion: GUION })).toMatch(/MiniMax H3/);
    await poner("wan-3-kie");
    expect(await llamar("crear_reel", { guion: GUION })).toMatch(/Wan 3\.0/);
    expect(await llamar("crear_reel", { guion: GUION, modelo: "kling-3-kie" })).toMatch(/Kling 3\.0/);
    expect(await llamar("crear_reel", { guion: GUION, modelo: "nano-banana-pro" })).toMatch(/no puede con este reel/);
    expect(creados()).toBe(0);
  });

  it("crear_en_estudio de video: el de siempre, o el que pueda con lo pedido, avisando", async () => {
    await poner("gemini-omni-video-kie");
    const t = await llamar("crear_en_estudio", { tipo: "video", prompt: "Una mamá habla a cámara", duracion: 15 });
    expect(t).toMatch(/Tu motor para todo es Gemini Omni.*hace hasta 10 s: esta vez va con MiniMax H3/);
    expect(creados()).toBe(0);
  });
});
