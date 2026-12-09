import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearHerramientasEstudio, DEFINICIONES_ESTUDIO } from "../../worker/lib/estudio/herramientas.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";

// ============================================================
// La MÚSICA con ELEVENLABS MUSIC y el modo «auto» (Suno con ElevenLabs de respaldo), por las rutas y la cola de
// verdad, con un Kie y un ElevenLabs de mentira (nada se paga). Más abajo, lo de antes de Suno (musica.test.js):
//
//   · siempre 409 con el costo hasta `confirmado: true`; sin llave, 503 sin crear nada;
//   · la cola: createTask con el cuerpo de Suno (modo personalizado), recordInfo y las DOS pistas a la galería;
//   · con un video: el estilo y la duración salen de su guion y la primera pista queda en su SONIDO (sin subir la
//     versión ni tocar la voz);
//   · el asistente y Claude: la confirmación vuelve como texto con la cifra.
// ============================================================

const JEFE = "u-jefe";
const TESTIGO = "t-jefe";
const API = "https://api.kie.ai";
let db;
let env;
let fetchReal;

const ejemplo = () => {
  const md = readFileSync(new URL("../../docs/formato-escenas-v1.md", import.meta.url), "utf8");
  return JSON.parse(/```json\n([\s\S]*?)\n```/.exec(md)[1]);
};

function mp3(segundos = 4) {
  const b = new Uint8Array(Math.round(segundos * 16000));
  b.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
  for (let i = 10; i + 4 < b.length; i += 417) b.set([0xff, 0xfb, 0x90, 0x44], i);
  return b;
}

function r2() {
  const objetos = new Map();
  const bytesDe = async (v) => (v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer()));
  return {
    objetos,
    async head(k) { return objetos.has(k) ? { size: objetos.get(k).bytes.length } : null; },
    async get(k) {
      const o = objetos.get(k);
      if (!o) return null;
      return { body: o.bytes, size: o.bytes.length, httpMetadata: { contentType: o.tipo }, arrayBuffer: async () => o.bytes.buffer.slice(o.bytes.byteOffset, o.bytes.byteOffset + o.bytes.byteLength) };
    },
    async put(k, v, op) { objetos.set(k, { bytes: await bytesDe(v), tipo: op?.httpMetadata?.contentType }); },
    async delete(k) { for (const x of [].concat(k)) objetos.delete(x); },
  };
}

const json = (cuerpo, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado });

const XI = "https://api.elevenlabs.io";

/**
 * Kie (caído, lento o bien) y ElevenLabs Music. `kie`: «cae» (createTask contesta 530 «error code: 1016», como el
 * 8-12-2026), «lento» (se queda generando) o «bien». `rechaza`: los model_id que ElevenLabs no acepta (422).
 */
function proveedores({ kie = "cae", rechaza = [] } = {}) {
  const llamadas = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    llamadas.push({ url: u, init, cuerpo: init.body ? JSON.parse(init.body) : null });
    if (u === `${API}/api/v1/jobs/createTask`) {
      if (kie === "cae") return new Response("error code: 1016", { status: 530 });
      return json({ code: 200, msg: "success", data: { taskId: "t-suno" } });
    }
    if (u.startsWith(`${API}/api/v1/jobs/recordInfo`)) return json({ code: 200, data: { taskId: "t-suno", state: "generating" } });
    if (u.startsWith(`${XI}/v1/music`)) {
      const c = JSON.parse(init.body);
      if (rechaza.includes(c.model_id)) return json({ detail: [{ loc: ["body", "model_id"], msg: "model not available", type: "value_error" }] }, 422);
      return new Response(mp3(6), { status: 200, headers: { "content-type": "audio/mpeg", "song-id": `cancion-${llamadas.length}` } });
    }
    return new Response("{}", { status: 404 });
  });
  return { llamadas, aEleven: () => llamadas.filter((l) => l.url.startsWith(`${XI}/v1/music`)) };
}

/** Kie con Suno: crear, mirar (dos pistas en response.data) y los MP3. */
function suno({ estados = ["generating", "success"], creditos = 14 } = {}) {
  const llamadas = [];
  let i = 0;
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    llamadas.push({ url: u, init });
    if (u === `${API}/api/v1/jobs/createTask`) return json({ code: 200, msg: "success", data: { taskId: "t-suno" } });
    if (u.startsWith(`${API}/api/v1/jobs/recordInfo`)) {
      const state = estados[Math.min(i++, estados.length - 1)];
      const data = [1, 2].map((n) => ({ id: `audio-${n}`, audio_url: `https://tempfile.kie.test/m${n}.mp3`, title: "Mañana", duration: 30.2 }));
      return json({ code: 200, data: { taskId: "t-suno", state, ...(state === "success" ? { response: { data }, creditsConsumed: creditos } : {}) } });
    }
    if (/^https:\/\/tempfile\.kie\.test\/m\d\.mp3$/.test(u)) {
      const b = mp3(8);
      return new Response(b, { status: 200, headers: { "content-length": String(b.length), "content-type": "audio/mpeg" } });
    }
    return new Response("{}", { status: 404 });
  });
  return { llamadas };
}

const pedir = (ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api${ruta}`, {
    method: opciones.method ?? "GET",
    headers: { Cookie: `${COOKIE}=${TESTIGO}`, "Content-Type": "application/json" },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);

const trabajos = () => db.sqlite.prepare("select * from estudio_trabajos").all();
const video = (id) => db.sqlite.prepare("select * from videos_proyectos where id = ?").get(id);

async function hastaElFinal(id, tope = 10) {
  let t;
  for (let i = 0; i < tope; i++) {
    const r = JSON.parse(db.sqlite.prepare("select remoto from estudio_trabajos where id = ?").get(id).remoto);
    db.sqlite.prepare("update estudio_trabajos set remoto = ? where id = ?").run(JSON.stringify(r.map((x) => ({ ...x, proximo: new Date(Date.now() - 1000).toISOString() }))), id);
    t = (await (await pedir(`/estudio/bc/trabajos/${id}/avanzar`, { method: "POST" })).json()).trabajo;
    if (!["en_cola", "en_marcha"].includes(t.estado)) return t;
  }
  return t;
}

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, MEDIA: r2(), ASSETS: { fetch: async () => new Response("") }, KIE_API_KEY: "kie-secreta", ELEVENLABS_API_KEY: "xi-secreta" };
  fetchReal = globalThis.fetch;
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "jefe@a.com", "x", "y");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("bc", JEFE, "Baby Caleb");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
    .run(await sha256(TESTIGO), JEFE, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
}, 30_000);
afterEach(() => { globalThis.fetch = fetchReal; });


describe("la música con ElevenLabs Music", () => {
  it("cotiza 0,15 $/min por versión sin crear nada; confirmada, DOS llamadas a /v1/music y dos versiones en la galería y en musicas", async () => {
    const { aEleven } = proveedores();
    const estilo = "cinematic ambient, rubato, no drums, felt piano and strings, hopeful";
    const sin = await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo, duracion: 30, proveedor: "elevenlabs" } });
    expect(sin.status).toBe(409);
    const j = await sin.json();
    expect(j).toMatchObject({ codigo: "confirmar", proveedor: "elevenlabs", costo: 0.15, pedido: { duracion: 30, proveedor: "elevenlabs" } });
    expect(j.error).toMatch(/ElevenLabs Music/);
    expect(trabajos()).toHaveLength(0);
    expect(aEleven()).toHaveLength(0);

    const r = await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo, duracion: 30, proveedor: "elevenlabs", confirmado: true } });
    expect(r.status).toBe(202);
    const { trabajoId } = await r.json();
    expect(trabajos()[0]).toMatchObject({ motor: "elevenlabs", modelo: "elevenlabs-musica", n: 2 });
    const t = await hastaElFinal(trabajoId);
    expect(t.estado).toBe("hecho");
    expect(t.nota).toMatch(/2 versiones de la música en la galería \(ElevenLabs Music\)/);

    const llamadas = aEleven();
    expect(llamadas).toHaveLength(2);
    expect(llamadas[0].url).toBe(`${XI}/v1/music?output_format=mp3_44100_192`);
    expect(llamadas[0].init.headers["xi-api-key"]).toBe("xi-secreta");
    expect(llamadas[0].cuerpo).toMatchObject({ model_id: "music_v2_5", music_length_ms: 30000, force_instrumental: true });
    expect(llamadas[0].cuerpo.prompt).toMatch(/^cinematic ambient, rubato/);

    const archivos = db.sqlite.prepare("select * from estudio_archivos order by created_at").all();
    expect(archivos).toHaveLength(2);
    expect(archivos.map((a) => a.modelo)).toEqual(["musica-elevenlabs", "musica-elevenlabs"]);
    expect(JSON.parse(archivos[0].ajustes)).toMatchObject({ generadaCon: "ElevenLabs Music", pedido: { estilo }, elevenlabs: { modelo: "music_v2_5" } });
    expect(db.sqlite.prepare("select funcion, costo_usd from consumo_ia").all()).toEqual([
      { funcion: "estudio-musica", costo_usd: 0.075 }, { funcion: "estudio-musica", costo_usd: 0.075 },
    ]);
    // Lo pendiente en R2 se borra al guardarlo.
    expect([...env.MEDIA.objetos.keys()].filter((k) => k.startsWith("voces/pendientes/"))).toEqual([]);

    const lista = await (await pedir("/videos/bc/musicas")).json();
    const musicas = lista.musicas ?? lista;
    expect(JSON.stringify(musicas)).toMatch(/ElevenLabs|elevenlabs/);
  });

  it("si la cuenta no tiene el modelo más nuevo (422), prueba el siguiente", async () => {
    const { aEleven } = proveedores({ rechaza: ["music_v2_5"] });
    const r = await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", proveedor: "elevenlabs", confirmado: true } });
    const t = await hastaElFinal((await r.json()).trabajoId);
    expect(t.estado).toBe("hecho");
    expect(aEleven().map((l) => l.cuerpo.model_id)).toEqual(["music_v2_5", "music_v2", "music_v2_5", "music_v2"]);
  });

  it("sin la llave de ElevenLabs, 503 y nada creado", async () => {
    proveedores();
    delete env.ELEVENLABS_API_KEY;
    const r = await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", proveedor: "elevenlabs", confirmado: true } });
    expect(r.status).toBe(503);
    expect(trabajos()).toHaveLength(0);
  });
});

describe("«auto»: Suno con ElevenLabs de respaldo", () => {
  it("la cotización dice los dos precios", async () => {
    proveedores();
    const j = await (await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", duracion: 60, proveedor: "auto" } })).json();
    expect(j).toMatchObject({ codigo: "confirmar", proveedor: "auto", respaldo: { proveedor: "elevenlabs", costo: 0.3 } });
    expect(j.error).toMatch(/Si Kie falla o tarda más de 10 minutos, pasa sola a ElevenLabs Music/);
  });

  it("Kie cae (530 / 1016): el MISMO trabajo pasa a ElevenLabs y termina, y estado_trabajo dice quién la hizo", async () => {
    const { aEleven } = proveedores({ kie: "cae" });
    const r = await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", proveedor: "auto", confirmado: true } });
    const { trabajoId } = await r.json();
    expect(trabajos()[0]).toMatchObject({ motor: "kie", modelo: "suno-v6-kie" });
    const t = await hastaElFinal(trabajoId);
    expect(t.estado).toBe("hecho");
    expect(trabajos()).toHaveLength(1);
    expect(trabajos()[0]).toMatchObject({ modelo: "elevenlabs-musica", n: 2 });
    expect(t.nota).toMatch(/Kie había fallado: la hizo ElevenLabs/);
    expect(aEleven()).toHaveLength(2);

    const h = crearHerramientasEstudio({
      env, acceso: crearAcceso(db, JEFE), usuario: { id: JEFE }, por: null, origen: "claude",
      resolverCliente: async () => db.sqlite.prepare("select * from clients where id = 'bc'").get(),
    });
    const estado = await h.estado_trabajo({ trabajo_id: trabajoId });
    expect(estado.texto).toMatch(/Proveedor: ElevenLabs Music \(pedida en «auto»\)\. Pasó de Suno a ElevenLabs porque Kie falló: .*530/);
    expect(estado.texto).toMatch(/ElevenLabs Music, 2 audios/);
  });

  it("Kie lleva más de 10 minutos sin entregar: pasa a ElevenLabs", async () => {
    const { aEleven } = proveedores({ kie: "lento" });
    const { trabajoId } = await (await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", proveedor: "auto", confirmado: true } })).json();
    await hastaElFinal(trabajoId, 3);
    expect(trabajos()[0].modelo).toBe("suno-v6-kie");
    // Se envió hace 11 minutos.
    const r = JSON.parse(trabajos()[0].remoto);
    db.sqlite.prepare("update estudio_trabajos set remoto = ? where id = ?").run(JSON.stringify(r.map((x) => ({ ...x, enviado: new Date(Date.now() - 11 * 60_000).toISOString() }))), trabajoId);
    const t = await hastaElFinal(trabajoId);
    expect(t.estado).toBe("hecho");
    expect(trabajos()[0].modelo).toBe("elevenlabs-musica");
    expect(JSON.parse(trabajos()[0].ajustes).cambio.motivo).toMatch(/más de 10 minutos/);
    expect(aEleven()).toHaveLength(2);
  });
});

describe("Suno sola, con Kie caído", () => {
  it("termina FALLIDO con el motivo, sin «Se reintenta» en la nota y sugiriendo ElevenLabs", async () => {
    const { aEleven } = proveedores({ kie: "cae" });
    const { trabajoId } = await (await pedir("/videos/bc/musicas/generar", { method: "POST", body: { estilo: "lofi", confirmado: true } })).json();
    const t = await hastaElFinal(trabajoId);
    expect(t.estado).toBe("fallido");
    expect(t.error).toMatch(/530/);
    expect(t.error).toMatch(/proveedor «elevenlabs»/);
    expect(trabajos()[0].nota).toBe("");
    expect(aEleven()).toHaveLength(0);
  });
});
