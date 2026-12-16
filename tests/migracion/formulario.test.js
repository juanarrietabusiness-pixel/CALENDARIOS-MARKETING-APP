import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP, HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { pidePuerta } from "../../worker/lib/marca/manual.js";
import CAMPOS_JSON from "../../src/lib/formularioCampos.json";
import {
  CAMPOS_FORMULARIO, normalizarCampos, limpiarCambios, aplicarCambios, progresoFormulario, respuestasPorSeccion, textoDelFormulario,
  mensajeFormulario, enlaceDeFormulario,
} from "../../src/lib/formularioCliente.js";

// ============================================================
// El formulario de onboarding dentro del calendario
//
// Lo que importa:
//   1. Los campos son DATO (src/lib/formularioCampos.json) y el JSON que entregue la sesión del formulario nuevo entra
//      sin tocar código: se acepta también la forma de un formulario HTML (name/label/type/options/required).
//   2. Un enlace por cliente, sin sesión, que se crea UNA vez y se reutiliza; un testigo que no existe es 404.
//   3. Se guarda por campo: dos aparatos no se pisan. «Enviar» lo deja «por revisar» y avisa al espacio; si corrige
//      después de revisado, vuelve a «por revisar».
//   4. Un colaborador sin ese cliente, otro espacio o quien es de sólo lectura no pasan.
//   5. Claude lo lee con `ver_formulario` (sólo lectura, sin la puerta del manual).
// ============================================================

const JEFE = "u-jefe";
const OTRA = "u-otra";
const COLAB = "u-colab";
const LECTOR = "u-lector";
const TESTIGO = { [JEFE]: "t-jefe", [OTRA]: "t-otra", [COLAB]: "t-colab", [LECTOR]: "t-lector" };

let db;
let env;
let eventos;

const pedir = (quien, ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api${ruta}`, {
    ...opciones,
    headers: { Cookie: `${COOKIE}=${TESTIGO[quien]}`, "X-Pestana": "pestana-1", "Content-Type": "application/json" },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);
const publico = (ruta, opciones = {}) =>
  worker.fetch(new Request(`https://calendarios.test/api/publico-formulario/${ruta}`, {
    ...opciones,
    headers: { "Content-Type": "application/json" },
    body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
  }), env);
const fila = (cliente = "c1") => db.sqlite.prepare("select * from formulario_cliente where client_id = ?").get(cliente);
const esperarEventos = () => new Promise((r) => setTimeout(r, 0));

async function sembrar() {
  const s = db.sqlite;
  for (const id of [JEFE, OTRA, COLAB, LECTOR]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, `${id}@a.com`, "x", "x");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(TESTIGO[id]), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#123456");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, clientes) values (?,?,?,?,?,?)").run(COLAB, JEFE, "editor", "Colab", "#654321", '["c2"]');
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, solo_lectura) values (?,?,?,?,?,?)").run(LECTOR, JEFE, "editor", "Lector", "#777777", 1);
  s.prepare("insert into clients (id, owner_id, name, primary_color) values (?,?,?,?)").run("c1", JEFE, "Óptica Luz", "#0A7A5A");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", JEFE, "Café Luna");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c9", OTRA, "Ajeno");
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T15:00:00.000Z"));
  db = d1EnMemoria();
  eventos = [];
  env = {
    DB: db, MEDIA: {}, ASSETS: { fetch: async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } }) },
    HUB: { idFromName: (n) => n, get: (espacio) => ({ fetch: async (req) => { eventos.push({ espacio, ...(await req.json()) }); return new Response("ok"); } }) },
  };
  await sembrar();
});
afterEach(() => { vi.useRealTimers(); });

async function enlace(cliente = "c1") {
  const r = await pedir(JEFE, `/formulario/${cliente}/enlace`, { method: "POST", body: {} });
  expect(r.status).toBe(200);
  return r.json();
}

describe("los campos son dato", () => {
  it("el JSON de hoy trae los 7 elementos de venta, sin ids repetidos y con su versión", () => {
    const def = CAMPOS_FORMULARIO;
    expect(def.secciones.filter((s) => s.elemento).map((s) => s.elemento)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const ids = def.secciones.flatMap((s) => s.campos.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    // Todo lo del JSON entra: ningún campo se cae al limpiarlo.
    expect(ids.length).toBe(CAMPOS_JSON.secciones.reduce((n, s) => n + s.campos.length, 0));
    expect(def.version).toMatch(/^2026-12-16\.[a-z0-9]+$/);
    // Lo que se vuelve a limpiar (la página pública recibe los campos ya limpios) conserva la versión.
    expect(normalizarCampos(def).version).toBe(def.version);
    for (const c of def.secciones.flatMap((s) => s.campos)) {
      if (c.tipo === "opcion" || c.tipo === "varias") expect(c.opciones.length, c.id).toBeGreaterThan(1);
    }
  });

  it("acepta la forma de un formulario HTML hecho dato y cambia la versión si cambian los campos", () => {
    const html = {
      version: "v2",
      sections: [
        { title: "Público", element: 1, fields: [
          { name: "edad", label: "Rango de edad", type: "text", required: true, placeholder: "25-45" },
          { name: "genero", label: "Género", type: "select", options: ["Mujeres", { label: "Hombres" }] },
          { name: "canal", label: "Canales", type: "checkbox", options: ["WhatsApp", "Instagram"] },
          { name: "edad", label: "Repetido", type: "text" },
          { name: "vacio", label: "Sin opciones", type: "radio", options: [] },
          { label: "Sin id" },
        ] },
        { title: "Sin campos", fields: [] },
      ],
    };
    const def = normalizarCampos(html);
    expect(def.secciones).toHaveLength(1);
    expect(def.secciones[0]).toMatchObject({ titulo: "Público", elemento: 1 });
    expect(def.secciones[0].campos).toEqual([
      { id: "edad", etiqueta: "Rango de edad", tipo: "texto", ejemplo: "25-45", importante: true },
      { id: "genero", etiqueta: "Género", tipo: "opcion", opciones: ["Mujeres", "Hombres"] },
      { id: "canal", etiqueta: "Canales", tipo: "varias", opciones: ["WhatsApp", "Instagram"] },
      { id: "vacio", etiqueta: "Sin opciones", tipo: "texto" },
    ]);
    const otra = normalizarCampos({ ...html, sections: [{ ...html.sections[0], fields: html.sections[0].fields.slice(0, 2) }] });
    expect(otra.version).not.toBe(def.version);
    expect(() => normalizarCampos({ secciones: [] })).toThrow(/ningún campo/);
  });

  it("limpia lo que llega: ids que no existen, opciones inventadas, colores y vacíos", () => {
    const { cambios } = limpiarCambios({
      rubro: "  Óptica  ", inventado: "x", genero: "Marcianos", tuteo: "Tuteo siempre",
      fuente_clientes: ["Instagram", "Otra cosa", "Instagram"], color1: { hex: "1e90ff", uso: "Fondos" }, color2: { hex: "azul" },
      descripcion_producto: "a".repeat(5000),
    });
    expect(cambios).toEqual({
      rubro: "Óptica", tuteo: "Tuteo siempre", fuente_clientes: ["Instagram"], color1: { hex: "#1E90FF", uso: "Fondos" },
      color2: { hex: "", uso: "" }, descripcion_producto: "a".repeat(4000),
    });
    // Vaciar un campo lo quita de lo guardado.
    expect(aplicarCambios({ rubro: "Óptica", tuteo: "Tuteo siempre" }, { rubro: "", fuente_clientes: [] })).toEqual({ tuteo: "Tuteo siempre" });
  });

  it("el avance cuenta los elementos con sus importantes contestados; lo de una versión vieja no se pierde", () => {
    const r = { rango_edad: "25-45", genero: "Mixto o parejo", ocupacion: "Oficina", problema_principal: "Dolor de cabeza", viejo_campo: "Algo de antes" };
    const p = progresoFormulario(r);
    expect(p.elementos.find((e) => e.numero === 1).completo).toBe(true);
    expect(p.elementos.find((e) => e.numero === 2).completo).toBe(false);
    expect(p.completos).toBe(1);
    expect(p.faltan).toContain("¿Cómo describe el cliente ese problema con sus propias palabras?");
    const secciones = respuestasPorSeccion(r);
    expect(secciones.at(-1)).toMatchObject({ id: "otras", respuestas: [{ id: "viejo_campo", valor: "Algo de antes" }] });
    const texto = textoDelFormulario({ cliente: "Óptica Luz", estado: "por-revisar", respuestas: r, enviadoAt: "2026-12-16T15:00:00.000Z" });
    expect(texto).toContain("FORMULARIO DE ONBOARDING · Óptica Luz");
    expect(texto).toContain("Estado: Por revisar · enviado el 2026-12-16");
    expect(texto).toContain("## Elemento 1: Público");
    expect(texto).toContain("- Género predominante: Mixto o parejo");
  });

  it("el mensaje para WhatsApp lleva el enlace", () => {
    const url = enlaceDeFormulario("https://app.test/", "abc");
    expect(url).toBe("https://app.test/formulario?t=abc");
    const m = mensajeFormulario({ marca: "Óptica Luz", enlace: url });
    expect(m).toContain("con Óptica Luz");
    expect(m).toContain(url);
    expect(m).toContain("otro día o desde otro aparato");
  });
});

describe("el enlace y la página del cliente", () => {
  it("el enlace se crea UNA vez y se reutiliza; un testigo que no existe es 404", async () => {
    const a = await enlace();
    const b = await enlace();
    expect(a.testigo).toHaveLength(48);
    expect(b.testigo).toBe(a.testigo);
    expect(a.url).toBe(`https://calendarios.test/formulario?t=${a.testigo}`);
    expect(fila()).toMatchObject({ estado: "sin-empezar", owner_id: JEFE });

    expect((await publico("z".repeat(48))).status).toBe(404);
    expect((await publico("z".repeat(48), { method: "PUT", body: { cambios: { rubro: "x" } } })).status).toBe(404);
    expect((await publico(`${a.testigo}/otra`)).status).toBe(404);

    const d = await (await publico(a.testigo)).json();
    expect(d.cliente).toEqual({ nombre: "Óptica Luz", color: "#0A7A5A", logo: null });
    expect(d.estado).toBe("sin-empezar");
    expect(d.campos.version).toBe(CAMPOS_FORMULARIO.version);
    expect(d.respuestas).toEqual({});
  });

  it("se guarda por campo (dos aparatos no se pisan), «Enviar» lo deja por revisar y avisa", async () => {
    const { testigo } = await enlace();
    // El teléfono escribe el rubro; la computadora, el WhatsApp. Ninguno borra lo del otro.
    let r = await publico(testigo, { method: "PUT", body: { cambios: { rubro: "Óptica" } } });
    expect(await r.json()).toMatchObject({ ok: true, estado: "borrador" });
    await esperarEventos();
    expect(eventos.filter((e) => e.tipo === "formulario")).toHaveLength(1);
    vi.setSystemTime(new Date("2026-12-16T15:01:00.000Z"));
    r = await publico(testigo, { method: "PUT", body: { cambios: { whatsapp: "+507 6000-0000", inventado: "x" } } });
    expect(r.status).toBe(200);
    expect(JSON.parse(fila().respuestas)).toEqual({ rubro: "Óptica", whatsapp: "+507 6000-0000" });
    await esperarEventos();
    // Guardar sin cambiar de estado no avisa por cada tecla.
    expect(eventos.filter((e) => e.tipo === "formulario")).toHaveLength(1);

    vi.setSystemTime(new Date("2026-12-16T15:02:00.000Z"));
    r = await publico(`${testigo}/enviar`, { method: "POST", body: { cambios: { genero: "Mixto o parejo" } } });
    expect(await r.json()).toMatchObject({ ok: true, estado: "por-revisar" });
    expect(fila()).toMatchObject({ estado: "por-revisar", enviado_at: "2026-12-16T15:02:00.000Z" });
    await esperarEventos();
    expect(eventos.at(-1)).toMatchObject({ espacio: JEFE, tipo: "formulario", clientId: "c1", estado: "por-revisar", por: { userId: "cliente", nombre: "Óptica Luz" } });

    // La agencia lo ve y lo marca revisado.
    const ag = await (await pedir(JEFE, "/formulario/c1")).json();
    expect(ag).toMatchObject({ estado: "por-revisar", testigo, enviadoAt: "2026-12-16T15:02:00.000Z" });
    expect(ag.secciones.find((s) => s.id === "negocio").respuestas.map((x) => x.id)).toEqual(["rubro", "whatsapp"]);
    expect((await pedir(JEFE, "/formulario/c1/revisado", { method: "POST", body: {} })).status).toBe(200);
    expect(fila()).toMatchObject({ estado: "revisado", revisado_por: "Juan" });

    // Corrige después: vuelve a «por revisar» y se borra quién lo revisó.
    vi.setSystemTime(new Date("2026-12-16T15:03:00.000Z"));
    r = await publico(testigo, { method: "PUT", body: { cambios: { rubro: "Óptica y audiología" } } });
    expect(await r.json()).toMatchObject({ estado: "por-revisar" });
    expect(fila()).toMatchObject({ estado: "por-revisar", revisado_at: null, revisado_por: "" });
  });

  it("no se envía vacío, la trampa para robots no guarda y lo que no cabe se dice", async () => {
    const { testigo } = await enlace();
    expect((await publico(`${testigo}/enviar`, { method: "POST", body: { cambios: {} } })).status).toBe(400);
    const robot = await publico(testigo, { method: "PUT", body: { cambios: { rubro: "spam" }, sitio: "http://spam" } });
    expect(robot.status).toBe(200);
    expect(JSON.parse(fila().respuestas)).toEqual({});
    const largo = Object.fromEntries(CAMPOS_FORMULARIO.secciones.flatMap((s) => s.campos).filter((c) => c.tipo === "parrafo").map((c) => [c.id, "ñ".repeat(4000)]));
    expect((await publico(testigo, { method: "PUT", body: { cambios: largo } })).status).toBe(413);
    expect((await pedir(JEFE, "/formulario/c1/revisado", { method: "POST", body: {} })).status).toBe(409);
  });

  it("un colaborador sin el cliente, otro espacio o quien es de sólo lectura no pasan", async () => {
    await enlace();
    expect((await pedir(COLAB, "/formulario/c1")).status).toBe(404);
    expect((await pedir(OTRA, "/formulario/c1")).status).toBe(404);
    expect((await pedir(OTRA, "/formulario/c1/enlace", { method: "POST", body: {} })).status).toBe(404);
    expect((await pedir(LECTOR, "/formulario/c1")).status).toBe(200);
    expect((await pedir(LECTOR, "/formulario/c2/enlace", { method: "POST", body: {} })).status).toBe(403);
    expect((await pedir(COLAB, "/formulario/c2/enlace", { method: "POST", body: {} })).status).toBe(200);
    expect((await pedir(JEFE, "/formulario/c1/otra")).status).toBe(404);
  });
});

describe("Claude lo lee", () => {
  it("ver_formulario es de sólo lectura, no pide el código del manual y devuelve las respuestas", async () => {
    const def = HERRAMIENTAS_MCP.find((h) => h.name === "ver_formulario");
    expect(def?.annotations.readOnlyHint).toBe(true);
    expect(pidePuerta(def)).toBe(false);

    const mcp = crearHerramientasMCP({ env, acceso: crearAcceso(db, JEFE), usuario: { id: JEFE, nombre: "Juan" }, origen: "https://calendarios.test" });
    const sin = await mcp.llamar("ver_formulario", { cliente: "Óptica" });
    expect(sin.content[0].text).toMatch(/Todavía no se le ha mandado/);

    const { testigo } = await enlace();
    await publico(`${testigo}/enviar`, { method: "POST", body: { cambios: { problema_principal: "Compran lentes que les dan dolor de cabeza", tipo_diferencial: ["Tecnología o equipos"] } } });
    const m = await mcp.llamar("ver_formulario", { cliente: "Óptica" });
    expect(m.isError).toBeUndefined();
    const texto = m.content[0].text;
    expect(texto).toContain("Estado: Por revisar");
    expect(texto).toContain(`Enlace del cliente: https://calendarios.test/formulario?t=${testigo}`);
    expect(texto).toContain("## Elemento 2: Problema");
    expect(texto).toContain("- El problema más grande de tu público: Compran lentes que les dan dolor de cabeza");
    expect(texto).toContain("- ¿En qué se apoya tu diferencial?: Tecnología o equipos");
    // Otro espacio no ve el cliente.
    const ajeno = crearHerramientasMCP({ env, acceso: crearAcceso(db, OTRA), usuario: { id: OTRA, nombre: "Otra" } });
    expect((await ajeno.llamar("ver_formulario", { cliente: "Óptica" })).isError).toBe(true);
  });
});

describe("el enrutado", () => {
  it("lo público va ANTES de la sesión (404, nunca 401) y la página es HTML", async () => {
    const testigo = "b".repeat(48);
    const leer = await worker.fetch(new Request(`https://calendarios.test/api/publico-formulario/${testigo}`), env);
    expect(leer.status).toBe(404);
    expect(leer.headers.get("content-type")).toContain("application/json");
    const pagina = await worker.fetch(new Request(`https://calendarios.test/formulario?t=${testigo}`), env);
    expect(pagina.headers.get("content-type")).toContain("text/html");
    expect((await worker.fetch(new Request("https://calendarios.test/api/formulario/c1"), env)).status).toBe(401);
  });
});
