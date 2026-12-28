import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { olvidarModelos, FUNCIONES_IA } from "../../worker/lib/configIA.js";
import { FUNCION_CUADRO } from "../../worker/lib/cuadroPersonas.js";
import { RUTA_LENGUAJE } from "../../src/lib/lenguajeCliente.js";

// ============================================================
// «¿A QUIÉN NO LE ESTÁS HABLANDO?» (el cuadro persona × mensaje de Anuncios → Crear) contra una D1 de verdad
//
// Lo que importa:
//   1. GET …/cuadro se arma SÓLO con D1: el estudio APROBADO (nunca el borrador), lo que está en pauta, la encuesta
//      «Tu opinión» y la nota «Lenguaje del cliente». Ni una petición a Internet (ni Meta ni la IA).
//   2. PUT …/cuadro escribe SÓLO la columna `cuadro` de `anuncios_clientes` (la fila tiene muchos dueños), avisa al
//      espacio, y no deja asignar a una persona o un mensaje que no están en el estudio aprobado.
//   3. POST …/cuadro/proponer pregunta a la IA (una de mentira) y NO guarda nada.
//   4. Sólo lectura no escribe; otro espacio y el colaborador que no lleva el cliente no lo ven.
//
// Ninguna petición sale a Internet: el `fetch` falso revienta con cualquier host que no sea el Anthropic de mentira.
// ============================================================

const JEFE = "u-jefe";
const COLAB = "u-colab";
const LECTOR = "u-lector";
const OTRA = "u-otra";
const TESTIGO = { [JEFE]: "t-jefe", [COLAB]: "t-colab", [LECTOR]: "t-lector", [OTRA]: "t-otra" };

let db;
let env;
let eventos;
let pedidos;

const sse = (tipo, datos) => `event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`;
const flujo = (texto) => new Response([
  sse("message_start", { message: { model: "x", usage: { input_tokens: 900 } } }),
  sse("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
  sse("content_block_delta", { index: 0, delta: { type: "text_delta", text: texto } }),
  sse("content_block_stop", { index: 0 }),
  sse("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 120 } }),
].join(""), { headers: { "content-type": "text/event-stream" } });

function anthropic(texto) {
  env.ANTHROPIC_API_KEY = "k";
  pedidos = [];
  vi.stubGlobal("fetch", async (url, opciones = {}) => {
    const u = String(url);
    if (u.startsWith("https://api.anthropic.com/v1/models")) return Response.json({ data: [{ id: "claude-sonnet-5" }] });
    if (u.startsWith("https://api.anthropic.com/v1/messages")) {
      pedidos.push(JSON.parse(opciones.body));
      return flujo(texto);
    }
    throw new Error(`fetch inesperado a ${u}`);
  });
}

const CATALOGO = [{ id: "sofa", nombre: "Sofá cama", precio: "$450", activo: true }];
const MALETAS = { publico: "Familias en apartamento", problema: "Las visitas no tienen dónde dormir", solucion: "Se abre en un gesto" };
const ESTUDIO = {
  aprobadoAt: "2026-11-01T00:00:00Z",
  general: {
    resumen: "Muebles en Panamá.",
    perfiles: [
      { nombre: "Mamá práctica", quien: "Mamás con niños pequeños en apartamento", dolor: "Las visitas no tienen dónde dormir" },
      { nombre: "Recién mudado", quien: "Jóvenes que alquilan su primer apartamento", dolor: "Poco espacio" },
    ],
  },
  productos: {
    sofa: {
      nombre: "Sofá cama", elementos: MALETAS,
      angulos: [
        { id: "visitas", nombre: "Las visitas", problemaExterno: "No hay dónde duerman las visitas", ganchos: ["¿Dónde duermen tus visitas?"], publico: "frio" },
        { id: "espacio", nombre: "El espacio", diferencial: "Ocupa lo de un sofá normal", publico: "tibio" },
      ],
    },
  },
};
// El borrador lleva OTRA persona: no puede salir en el cuadro.
const BORRADOR = { ...ESTUDIO, general: { ...ESTUDIO.general, perfiles: [{ nombre: "Persona del borrador", quien: "Nadie todavía", dolor: "Ninguno" }] } };

const EN_PAUTA = {
  v: 1, leidoAt: "2026-12-27T15:00:00.000Z", cuenta: "act_111", moneda: "USD", referencia: 4,
  publicaciones: {
    "cal1|p1": {
      calendarId: "cal1", postId: "p1", red: "instagram", activo: true, visto: "2026-12-27",
      anuncios: [{ id: "9011", nombre: "Sofá · visitas", campana: "Presentación", d30: { gasto: 40, resultados: 10, costo: 4 } }],
      post: { fecha: "2026-12-02", titulo: "¿Dónde duermen?", angulo: "visitas", productoId: "sofa", perfil: "Mamá práctica" },
    },
  },
  externos: [],
  sinPublicacion: { nuevo: 2, otra: 0, sinDato: 0, lista: [
    { id: "9021", nombre: "Sala pequeña · jóvenes", campana: "Evaluación", tipo: "nuevo", gasto30: 12 },
    { id: "9022", nombre: "Anuncio 3", campana: "Evaluación", tipo: "nuevo" },
  ] },
};

async function sembrar() {
  const s = db.sqlite;
  for (const id of [JEFE, COLAB, LECTOR, OTRA]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, clientes) values (?,?,?,?,?,?)").run(COLAB, JEFE, "editor", "Colab", "#654321", '["c2"]');
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, solo_lectura) values (?,?,?,?,?,?)").run(LECTOR, JEFE, "editor", "Lector", "#777777", 1);
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#abcdef");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Dcasa");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JEFE, "Café Luna");
  s.prepare("insert into mercado_clientes (id, client_id, owner_id, catalogo, estudio, borrador) values (?,?,?,?,?,?)")
    .run("m1", "c1", JEFE, JSON.stringify(CATALOGO), JSON.stringify(ESTUDIO), JSON.stringify(BORRADOR));
  s.prepare("insert into anuncios_clientes (id, owner_id, client_id, en_pauta, negocio) values (?,?,?,?,?)")
    .run("ac1", JEFE, "c1", JSON.stringify(EN_PAUTA), JSON.stringify({ ticket: 450 }));
  const voz = s.prepare("insert into voz_cliente (id, owner_id, client_id, respuestas, nombre, permiso, producto) values (?,?,?,?,?,?,?)");
  voz.run("v1", JEFE, "c1", JSON.stringify({ problema: "Cuando llegaban visitas no tenían dónde dormir", freno: "Pensé que un sofá cama era incómodo para dormir" }), "Ana", 0, "sofa");
  // La de otro cliente no entra.
  voz.run("v2", JEFE, "c2", JSON.stringify({ porque: "El café de la esquina siempre llega caliente" }), "", 0, "");
}

const pedir = (quien, ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api${ruta}`, {
    ...opciones,
    headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "Content-Type": "application/json" },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);
const filaDe = (clientId = "c1") => db.sqlite.prepare("select * from anuncios_clientes where client_id = ?").get(clientId);
const P1 = "mama-practica";
const P2 = "recien-mudado";

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T15:00:00.000Z"));
  db = d1EnMemoria();
  eventos = [];
  env = {
    DB: db, ASSETS: { fetch: async () => new Response("") },
    HUB: { idFromName: (x) => x, get: () => ({ fetch: async (req) => { eventos.push(await req.json().catch(() => null)); return new Response(""); } }) },
  };
  vi.stubGlobal("fetch", vi.fn(async (u) => { throw new Error(`Petición a Internet en un test: ${u}`); }));
  await sembrar();
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); olvidarModelos(); });

describe("GET /api/anuncios/clientes/:c/cuadro", () => {
  it("se arma sólo con D1 (ni Meta ni la IA), del estudio APROBADO, sin cuenta publicitaria", async () => {
    const r = await pedir(JEFE, "/anuncios/clientes/c1/cuadro");
    expect(r.status).toBe(200);
    const { cuadro } = await r.json();
    expect(fetch).not.toHaveBeenCalled();
    expect(cuadro).toMatchObject({ mes: "2026-12", nombreMes: "diciembre de 2026", leidoAt: "2026-12-27T15:00:00.000Z", moneda: "USD", falta: "", gastoMinimo: 4 });
    // Las personas son las del aprobado; la del borrador no sale.
    expect(cuadro.personas.map((p) => p.nombre)).toEqual(["Mamá práctica", "Recién mudado"]);
    expect(cuadro.mensajes.map((m) => m.clave)).toEqual(["sofa:visitas", "sofa:espacio"]);
    // El lote guardó el id del ángulo («visitas»): se resuelve contra el estudio.
    expect(cuadro.casillas[`${P1}|sofa:visitas`]).toMatchObject({ anuncios: 1, gasto: 40, estado: "activa" });
    expect(cuadro.sinAsignar.map((a) => a.id)).toEqual(["9021", "9022"]);
    // Primero la persona sin ningún anuncio.
    expect(cuadro.huecos[0]).toMatchObject({ tipo: "persona", persona: P2, mensaje: "sofa:visitas" });
    expect(cuadro.huecos[0].ideas).toHaveLength(3);
    // La frase es la de SU encuesta (la del otro cliente no), tal cual, y dice de dónde sale.
    const citas = cuadro.huecos.flatMap((h) => h.ideas.map((i) => i.cita)).filter(Boolean);
    expect(citas).toContainEqual({ texto: "Cuando llegaban visitas no tenían dónde dormir", fuente: "encuesta", de: "respuesta de la encuesta" });
    expect(JSON.stringify(cuadro)).not.toMatch(/café de la esquina|Persona del borrador|Ana/);
    // Con una sola respuesta no se afirma cómo habla una persona.
    expect(cuadro.personas[0].voz).toMatchObject({ estado: "poca", respuestas: 1 });
    // «Crear estos anuncios»: la búsqueda del lote con la persona y el mensaje.
    const q = new URLSearchParams(cuadro.huecos[0].lote);
    expect(Object.fromEntries(q)).toMatchObject({ lote: "anuncios", niveles: "problema", angulo: "sofa:visitas", perfil: "Recién mudado" });
  });

  it("la nota «Lenguaje del cliente» da frases; si es interna, no", async () => {
    db.sqlite.prepare("insert into cerebro_notas (id, owner_id, client_id, ruta, titulo, texto, tipo) values (?,?,?,?,?,?,?)")
      .run("n1", JEFE, "c1", RUTA_LENGUAJE, "Lenguaje del cliente", "## Cómo cuentan su problema · 2 menciones\n- «me da pena cuando llegan visitas a la casa» (2)\n", "nota");
    const con = (await (await pedir(JEFE, "/anuncios/clientes/c1/cuadro")).json()).cuadro;
    expect(JSON.stringify(con)).toMatch(/me da pena cuando llegan visitas a la casa/);
    expect(con.personas[0].voz.frases.some((f) => f.de === "Lenguaje del cliente")).toBe(true);
    db.sqlite.prepare("update cerebro_notas set interna = 1").run();
    const sin = (await (await pedir(JEFE, "/anuncios/clientes/c1/cuadro")).json()).cuadro;
    expect(JSON.stringify(sin)).not.toMatch(/me da pena cuando llegan visitas/);
  });

  it("sin estudio aprobado dice qué falta (el borrador no cuenta); un cliente sin nada, igual", async () => {
    db.sqlite.prepare("update mercado_clientes set estudio = null where client_id = 'c1'").run();
    const { cuadro } = await (await pedir(JEFE, "/anuncios/clientes/c1/cuadro")).json();
    expect(cuadro).toMatchObject({ falta: "estudio", personas: [], huecos: [] });
    const otro = await pedir(JEFE, "/anuncios/clientes/c2/cuadro");
    expect(otro.status).toBe(200);
    expect((await otro.json()).cuadro.falta).toBe("estudio");
  });

  it("sólo lectura lo ve; otro espacio y quien no lleva el cliente, no", async () => {
    expect((await pedir(LECTOR, "/anuncios/clientes/c1/cuadro")).status).toBe(200);
    expect((await pedir(COLAB, "/anuncios/clientes/c1/cuadro")).status).toBe(404);
    expect((await pedir(OTRA, "/anuncios/clientes/c1/cuadro")).status).toBe(404);
  });

  it("con pocos datos no afirma: ni si la casilla rinde, ni cuánto pesa cada persona, ni cómo repartir la tanda", async () => {
    const { cuadro } = await (await pedir(JEFE, "/anuncios/clientes/c1/cuadro")).json();
    // 10 resultados no son 30, y esta foto (de antes) no guardó cuántos días lleva el anuncio: se le habla (activa),
    // pero «todavía no se sabe si rinde».
    const casilla = cuadro.casillas[`${P1}|sofa:visitas`];
    expect(casilla).toMatchObject({ estado: "activa", resultados: 10, dias: null });
    expect(casilla.juicio.estado).toBe("sin-dato");
    expect(casilla.juicio.texto).toMatch(/^Todavía no se sabe si rinde/);
    // Una respuesta de encuesta no define personas ni da pesos.
    expect(cuadro.voces).toMatchObject({ total: 1, definidas: false, conPeso: false, minimo: 30 });
    expect(cuadro.personas.every((p) => p.peso.parte === null && p.brecha === null)).toBe(true);
    // A «Recién mudado» no le habla nadie, pero no se da por desatendida: faltan datos, y se dice.
    const mudado = cuadro.personas.find((p) => p.id === P2);
    expect(mudado.atencion.estado).toBe("por-confirmar");
    expect(mudado.atencion.descartes.map((d) => [d.id, d.aplica])).toEqual([["probado", false], ["fans", false], ["pocos", true]]);
    expect(cuadro.reparto.listo).toBe(false);
    expect(cuadro.reparto.texto).toMatch(/Todavía no se puede proponer/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("PUT /api/anuncios/clientes/:c/cuadro", () => {
  it("asigna a mano, escribe SÓLO la columna `cuadro` y avisa al espacio", async () => {
    const antes = filaDe();
    const r = await pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: { asignados: { 9021: { persona: P2, mensaje: "sofa:espacio" } } } });
    expect(r.status).toBe(200);
    const out = await r.json();
    expect(out).toMatchObject({ cambiados: 1, rechazados: 0 });
    expect(out.cuadro.casillas[`${P2}|sofa:espacio`]).toMatchObject({ anuncios: 1, gasto: 12, estado: "activa" });
    expect(out.cuadro.sinAsignar.map((a) => a.id)).toEqual(["9022"]);
    expect(fetch).not.toHaveBeenCalled();
    const despues = filaDe();
    expect(JSON.parse(despues.cuadro)).toEqual({ v: 1, asignados: { 9021: { persona: P2, mensaje: "sofa:espacio", por: "Juan", at: "2026-12-28T15:00:00.000Z" } }, actualizado: "2026-12-28T15:00:00.000Z" });
    // Las demás columnas de la fila (que son de otros módulos) quedan como estaban.
    for (const columna of ["en_pauta", "negocio", "alertas", "kit_whatsapp", "informe", "created_at", "id"]) {
      if (columna in antes) expect(despues[columna]).toBe(antes[columna]);
    }
    await vi.waitFor(() => expect(eventos.some((e) => e?.tipo === "anuncios" && e.clientId === "c1")).toBe(true));
  });

  it("se cambia y se quita; lo que no es del estudio aprobado no se guarda", async () => {
    const put = (asignados) => pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: { asignados } });
    await put({ 9021: { persona: P2, mensaje: "sofa:espacio" }, 9022: { persona: P1, mensaje: "" } });
    // Aceptar lo que propuso la IA queda dicho.
    await put({ 9022: { persona: P1, mensaje: "sofa:espacio", ia: true } });
    expect(JSON.parse(filaDe().cuadro).asignados[9022]).toMatchObject({ persona: P1, mensaje: "sofa:espacio", ia: true });
    const quitar = await (await put({ 9021: null })).json();
    expect(quitar.cuadro.sinAsignar.map((a) => a.id)).toEqual(["9021"]);
    expect(Object.keys(JSON.parse(filaDe().cuadro).asignados)).toEqual(["9022"]);
    // La persona del borrador, un mensaje inventado o nada: no.
    expect((await put({ 9021: { persona: "persona-del-borrador", mensaje: "sofa:espacio" } })).status).toBe(409);
    expect((await put({ 9021: { persona: P1, mensaje: "sofa:inventado" } })).status).toBe(409);
    expect((await put({})).status).toBe(400);
    expect((await pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: {} })).status).toBe(400);
    expect(Object.keys(JSON.parse(filaDe().cuadro).asignados)).toEqual(["9022"]);
  });

  it("«para todos» se marca a mano, va en su fila aparte de los sin asignar y las cuentas siguen sumando", async () => {
    const r = await pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: { asignados: { 9021: { persona: "*", mensaje: "" } } } });
    expect(r.status).toBe(200);
    const { cuadro } = await r.json();
    expect(JSON.parse(filaDe().cuadro).asignados[9021]).toMatchObject({ persona: "*", mensaje: "" });
    expect(cuadro.paraTodos).toBe("*");
    expect(cuadro.genericos).toMatchObject({ anuncios: 1, gasto: 12 });
    expect(cuadro.genericos.lista.map((a) => a.id)).toEqual(["9021"]);
    // No es de ninguna persona ni está «sin asignar»; el que no dice nada sigue sin asignar.
    expect(cuadro.sinAsignar.map((a) => a.id)).toEqual(["9022"]);
    expect(cuadro.personas.map((p) => p.anuncios)).toEqual([1, 0]);
    // Casillas + para todos + sin asignar = lo leído (40 + 12 + 0).
    expect(cuadro.cuentas).toMatchObject({ casillas: 40, genericos: 12, sinAsignar: 0, suma: 52, cuadra: true });
    // «Para todos» no es una persona del estudio: con otro símbolo no entra.
    expect((await pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: { asignados: { 9022: { persona: "todos", mensaje: "" } } } })).status).toBe(409);
  });

  it("un cliente sin fila de anuncios todavía: la crea sólo con el cuadro", async () => {
    db.sqlite.prepare("insert into mercado_clientes (id, client_id, owner_id, catalogo, estudio) values (?,?,?,?,?)").run("m2", "c2", JEFE, JSON.stringify(CATALOGO), JSON.stringify(ESTUDIO));
    expect(filaDe("c2")).toBeUndefined();
    const r = await pedir(JEFE, "/anuncios/clientes/c2/cuadro", { method: "PUT", body: { asignados: { 777: { persona: P1, mensaje: "sofa:visitas" } } } });
    expect(r.status).toBe(200);
    expect(filaDe("c2")).toMatchObject({ owner_id: JEFE, client_id: "c2" });
    expect(JSON.parse(filaDe("c2").cuadro).asignados[777]).toMatchObject({ persona: P1, mensaje: "sofa:visitas" });
  });

  it("sólo lectura no asigna; otro espacio y quien no lleva el cliente, tampoco", async () => {
    const cuerpo = { method: "PUT", body: { asignados: { 9021: { persona: P2, mensaje: "sofa:espacio" } } } };
    expect((await pedir(LECTOR, "/anuncios/clientes/c1/cuadro", cuerpo)).status).toBe(403);
    expect((await pedir(COLAB, "/anuncios/clientes/c1/cuadro", cuerpo)).status).toBe(404);
    expect((await pedir(OTRA, "/anuncios/clientes/c1/cuadro", cuerpo)).status).toBe(404);
    expect(filaDe().cuadro).toBe("{}");
  });
});

describe("POST /api/anuncios/clientes/:c/cuadro/proponer", () => {
  it("la función está declarada en FUNCIONES_IA", () => {
    expect(Object.values(FUNCIONES_IA).flat()).toContain(FUNCION_CUADRO);
  });

  it("la IA propone a quién le habla cada anuncio sin asignar, y NO se guarda nada", async () => {
    anthropic(JSON.stringify({ anuncios: [
      { n: 1, persona: "P2", mensaje: "M2", porque: "Dice sala pequeña y jóvenes." },
      { n: 2, persona: "", mensaje: "", porque: "El nombre no dice nada." },
    ] }));
    const r = await pedir(JEFE, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} });
    expect(r.status).toBe(200);
    const out = await r.json();
    expect(out.propuestas).toEqual({ 9021: { persona: P2, mensaje: "sofa:espacio", porque: "Dice sala pequeña y jóvenes." } });
    expect(out.leidos).toBe(2);
    // Una sola llamada, con las personas, los mensajes y sólo los anuncios sin asignar.
    expect(pedidos).toHaveLength(1);
    const prompt = pedidos[0].messages[0].content;
    const texto = typeof prompt === "string" ? prompt : prompt.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    expect(texto).toMatch(/P2\. Recién mudado/);
    expect(texto).toMatch(/M2\. El espacio \(Sofá cama\)/);
    expect(texto).toMatch(/1\. «Sala pequeña · jóvenes» · campaña «Evaluación»/);
    expect(texto).not.toMatch(/Sofá · visitas/);
    // Lo que propone la IA no se guarda solo, y el consumo queda registrado con su función.
    expect(filaDe().cuadro).toBe("{}");
    expect(db.sqlite.prepare("select funcion, client_id from consumo_ia").all()).toEqual([{ funcion: FUNCION_CUADRO, client_id: "c1" }]);
  });

  it("la IA puede proponer «para todos» (TODOS), que no es lo mismo que no saberlo", async () => {
    anthropic(JSON.stringify({ anuncios: [
      { n: 1, persona: "TODOS", mensaje: "M2", porque: "Es la oferta general de la sala." },
      { n: 2, persona: "", mensaje: "", porque: "El nombre no dice nada." },
    ] }));
    const out = await (await pedir(JEFE, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} })).json();
    expect(out.propuestas).toEqual({ 9021: { persona: "*", mensaje: "sofa:espacio", porque: "Es la oferta general de la sala." } });
    const prompt = pedidos[0].messages[0].content;
    const texto = typeof prompt === "string" ? prompt : prompt.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    expect(texto).toMatch(/"TODOS" en persona/);
    expect(filaDe().cuadro).toBe("{}");
  });

  it("si la respuesta no se puede leer, lo dice; sin anuncios por asignar o sin estudio, no llama a la IA", async () => {
    anthropic("No sé qué decirte.");
    expect((await pedir(JEFE, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} })).status).toBe(502);
    await pedir(JEFE, "/anuncios/clientes/c1/cuadro", { method: "PUT", body: { asignados: { 9021: { persona: P2, mensaje: "sofa:espacio" }, 9022: { persona: P1, mensaje: "sofa:espacio" } } } });
    pedidos.length = 0;
    const nada = await pedir(JEFE, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} });
    expect(nada.status).toBe(409);
    expect((await nada.json()).error).toMatch(/No hay anuncios sin asignar/);
    db.sqlite.prepare("update mercado_clientes set estudio = null where client_id = 'c1'").run();
    expect((await pedir(JEFE, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} })).status).toBe(409);
    expect(pedidos).toHaveLength(0);
  });

  it("sólo lectura no la pide", async () => {
    anthropic("{}");
    expect((await pedir(LECTOR, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} })).status).toBe(403);
    expect((await pedir(OTRA, "/anuncios/clientes/c1/cuadro/proponer", { method: "POST", body: {} })).status).toBe(404);
    expect(pedidos).toHaveLength(0);
  });
});
