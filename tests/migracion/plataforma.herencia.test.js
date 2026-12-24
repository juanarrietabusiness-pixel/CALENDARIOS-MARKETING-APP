import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { alDiaDelMetodo, agenciaDeEmpresa, sincronizarMetodo } from "../../worker/lib/plataforma.js";
import { zonaDe } from "../../worker/lib/configIA.js";
import { instruccionesPara } from "../../worker/rutas/mcp.js";
import { momentoPublicacion, momentoDeVariante } from "../../src/lib/publicacion.js";
import { aManoDelCalendario } from "../../worker/lib/avisosAMano.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { ZONA_POR_DEFECTO, zonaValida, fijarZona, zonaDelEspacio, desfaseZona } from "../../src/lib/zona.js";

// ============================================================
// Fase 3c (docs/propuesta-calendario-para-empresas.md): lo que Juan pidió al leer la 3b.
//
//   · «si yo actualizo cosas y agrego cosas que funcionan los clientes las puedan tener a disposición también»: el
//     método guardado de la agencia se HEREDA. Lo nuevo le llega, lo que mejora le llega si la empresa no lo tocó, lo
//     que ella cambió es suyo y no se pisa. Su cerebro y sus clientes no se tocan nunca.
//   · «Panamá para todos pero sería bueno habilitar desde ya ubicación por lugar»: una zona horaria por espacio, con
//     Panamá por defecto, en la programación, el «hoy» y las horas que ve la empresa y su Claude.
//   · Y la agencia, igual que siempre.
// ============================================================

const JUAN = "u-juan";
let db;
let env;
const T = "2026-12-01T00:00:00.000Z";
const estructura = (nombre, duracion) => JSON.stringify({ nombre, para: ["voz"], duracion, tramos: [{ desde: 0, hasta: 3, funcion: "Gancho" }] });

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JUAN, "juan@agencia.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-juan"), JUAN, T, "2099-01-01T00:00:00.000Z");
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
  const agencia = crearAcceso(db, JUAN);
  await agencia.insertar("formulas_ugc", { id: "f1", datos: estructura("Montaña Rusa", 45), created_at: T, updated_at: T });
  await agencia.insertar("formulas_ugc", { id: "f2", datos: estructura("Antes y después", 30), created_at: T, updated_at: T });
  await agencia.insertar("recetas", { id: "r1", receta_id: "carrusel-educativo", datos: JSON.stringify({ pasos: ["uno"] }), created_at: T, updated_at: T });
  await agencia.insertar("manual_editor_versiones", { id: "m1", version: 1, partes: JSON.stringify({ corte: "cortes cada 2 s" }), bases: "{}", motivo: "inicio", por: JUAN, por_nombre: "Juan", created_at: T });
  await agencia.insertar("ajustes_espacio", { id: JUAN, manual_campanas: JSON.stringify({ reglas: "Nunca prometer resultados en 7 días." }) });
  await agencia.insertar("clients", { id: "c-baby", name: "Baby Caleb", created_at: T, updated_at: T });
  s.prepare("insert into cerebro_notas (id, owner_id, client_id, ruta, titulo, texto) values (?,?,?,?,?,?)").run("n1", JUAN, "c-baby", "lenguaje.md", "Lenguaje del cliente", "secreto de Baby Caleb");
});

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env, {});

async function empresaNueva(empresa, email, extra = {}) {
  const alta = await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, credito: 10, ...extra } });
  expect(alta.status).toBe(201);
  const { testigo } = await alta.json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: "una-clave-larga-1", nombre: empresa } });
  expect(r.status).toBe(201);
  const { usuario } = await r.json();
  return { id: usuario.ownerId, usuario, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}
const foto = (owner) => Object.fromEntries(["formulas_ugc", "recetas", "plantillas_plan", "manual_editor_versiones", "ajustes_espacio", "clients", "cerebro_notas", "plataforma_metodo"]
  .map((t) => [t, db.sqlite.prepare(`select * from ${t} where owner_id = ? order by id`).all(owner)]));
const estructurasDe = async (id) => Object.fromEntries((await crearAcceso(db, id).leer("formulas_ugc", {})).map((f) => JSON.parse(f.datos)).map((d) => [d.nombre, d.duracion]));

describe("el método se HEREDA: lo que Juan añade o mejora le llega a la empresa", () => {
  it("lo nuevo y lo mejorado llegan; lo que la empresa cambió es suyo; la agencia y el cerebro, intactos", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    expect(await estructurasDe(flor.id)).toEqual({ "Montaña Rusa": 45, "Antes y después": 30 });
    // Ella ajusta «Antes y después» a su manera.
    const deFlor = crearAcceso(db, flor.id);
    const suya = (await deFlor.leer("formulas_ugc", {})).find((f) => JSON.parse(f.datos).nombre === "Antes y después");
    await deFlor.actualizar("formulas_ugc", { id: suya.id }, { datos: estructura("Antes y después", 20) });

    // Juan mejora las dos, añade una nueva, mejora la receta, su manual del editor y el de campañas.
    const agencia = crearAcceso(db, JUAN);
    await agencia.actualizar("formulas_ugc", { id: "f1" }, { datos: estructura("Montaña Rusa", 35) });
    await agencia.actualizar("formulas_ugc", { id: "f2" }, { datos: estructura("Antes y después", 25) });
    await agencia.insertar("formulas_ugc", { id: "f3", datos: estructura("Historia del fundador", 60), created_at: T, updated_at: T });
    await agencia.actualizar("recetas", { id: "r1" }, { datos: JSON.stringify({ pasos: ["uno", "dos"] }) });
    await agencia.insertar("manual_editor_versiones", { id: "m2", version: 2, partes: JSON.stringify({ corte: "cortes cada 1,5 s" }), bases: "{}", motivo: "mejor", por: JUAN, por_nombre: "Juan", created_at: T });
    await agencia.actualizar("ajustes_espacio", { id: JUAN }, { manual_campanas: JSON.stringify({ reglas: "Nunca prometer resultados en 7 días. Probar 3 ángulos." }) });
    const antesAgencia = foto(JUAN);

    const r = await pedir(`/api/plataforma/espacios/${flor.id}/metodo`, { metodo: "POST" });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ nuevas: 1, mejoras: 4, suyas: 1, estructuras: 2, recetas: 1, editor: 1, campanas: 1 });

    expect(await estructurasDe(flor.id)).toEqual({ "Montaña Rusa": 35, "Antes y después": 20, "Historia del fundador": 60 });
    expect(JSON.parse((await deFlor.leerUno("recetas", { receta_id: "carrusel-educativo" })).datos).pasos).toEqual(["uno", "dos"]);
    expect(JSON.parse((await deFlor.leerUno("ajustes_espacio", { id: flor.id })).manual_campanas).reglas).toMatch(/3 ángulos/);
    // El manual del editor: una versión NUEVA suya, firmada por Juancito Ads (su historial queda).
    const versiones = await deFlor.leer("manual_editor_versiones", {}, "version asc");
    expect(versiones.map((v) => v.version)).toEqual([1, 2]);
    expect(JSON.parse(versiones[1].partes).corte).toBe("cortes cada 1,5 s");
    expect(versiones[1].por_nombre).toBe("Juancito Ads");

    // Juan vuelve a cambiar la que ELLA ajustó: sigue sin pisarse.
    await agencia.actualizar("formulas_ugc", { id: "f2" }, { datos: estructura("Antes y después", 15) });
    await sincronizarMetodo(db, { agenciaId: JUAN, espacioId: flor.id });
    expect((await estructurasDe(flor.id))["Antes y después"]).toBe(20);

    // La agencia no cambió con nada de esto (salvo lo que Juan mismo hizo), y su cerebro y sus clientes no viajaron.
    const ahoraAgencia = foto(JUAN);
    expect({ ...ahoraAgencia, formulas_ugc: [] }).toEqual({ ...antesAgencia, formulas_ugc: [] });
    // Sólo su propia marca, la que nace con el alta (0095); de la agencia, nada.
    expect(foto(flor.id).clients.map((c) => c.name)).not.toContain("Baby Caleb");
    expect(foto(flor.id).clients).toHaveLength(1);
    expect(foto(flor.id).cerebro_notas).toEqual([]);
    expect(db.sqlite.prepare("select detalle from plataforma_registro where accion = 'metodo' and espacio_id = ? order by rowid desc").all(flor.id)[0].detalle)
      .toMatch(/Nuevo y al día: 2 estructuras de guion, 1 receta, el manual del editor, el manual de campañas \(1 cambiada por la empresa/);
  });

  it("sola: cuando la empresa usa el calendario se pone al día, y la agencia ni se entera", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    await crearAcceso(db, JUAN).actualizar("formulas_ugc", { id: "f1" }, { datos: estructura("Montaña Rusa", 40) });
    expect(await agenciaDeEmpresa(db, flor.id)).toBe(JUAN);
    expect(await agenciaDeEmpresa(db, JUAN)).toBeNull();
    // La petición de la empresa la pone al día en segundo plano (waitUntil).
    const pendientes = [];
    const r = await worker.fetch(new Request("https://calendarios.test/api/yo", { headers: { Cookie: `${COOKIE}=${flor.cookie}` } }), env, { waitUntil: (p) => pendientes.push(p) });
    expect(r.status).toBe(200);
    await Promise.all(pendientes);
    expect((await estructurasDe(flor.id))["Montaña Rusa"]).toBe(40);
    // La agencia: no es empresa, no escribe nada.
    const antes = foto(JUAN);
    expect(await alDiaDelMetodo(db, JUAN)).toBeNull();
    expect(foto(JUAN)).toEqual(antes);
    // Y como mucho una vez cada diez minutos por empresa (en el mismo isolate).
    await crearAcceso(db, JUAN).actualizar("formulas_ugc", { id: "f1" }, { datos: estructura("Montaña Rusa", 41) });
    expect(await alDiaDelMetodo(db, flor.id)).toBeNull();
  });
});

describe("la zona horaria de cada espacio (Panamá por defecto)", () => {
  it("la agencia sigue en Panamá y su /api/yo no cambia; una empresa de fuera nace con la suya", async () => {
    const yoAntes = await (await pedir("/api/yo")).json();
    expect(yoAntes.usuario.zona).toBeUndefined();
    const madrid = await empresaNueva("Taller Madrid", "taller@madrid.es", { zona: "Europe/Madrid" });
    expect(madrid.usuario.zona).toBe("Europe/Madrid");
    expect((await (await pedir("/api/yo", { token: madrid.cookie })).json()).usuario.zona).toBe("Europe/Madrid");
    expect(await zonaDe(crearAcceso(db, madrid.id))).toBe("Europe/Madrid");
    expect(await zonaDe(crearAcceso(db, JUAN))).toBe(ZONA_POR_DEFECTO);
    // Una de Panamá no guarda nada: nace como todas.
    const panama = await empresaNueva("Panadería", "pan@pan.com", { zona: "America/Panama" });
    expect(panama.usuario.zona).toBeUndefined();
    expect(await (await pedir("/api/yo")).json()).toEqual(yoAntes);
    // Una zona que no existe no da de alta.
    expect((await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa: "X", credito: 10, zona: "Marte/Olympus" } })).status).toBe(400);
  });

  it("en Ajustes la cambia sólo el administrador, y volver a Panamá la borra", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    expect((await (await pedir("/api/ajustes", { token: flor.cookie })).json()).zona_horaria).toBeUndefined(); // Panamá: como siempre
    expect((await pedir("/api/ajustes", { token: flor.cookie, metodo: "PUT", cuerpo: { zona_horaria: "Luna/Mar" } })).status).toBe(400);
    const r = await pedir("/api/ajustes", { token: flor.cookie, metodo: "PUT", cuerpo: { zona_horaria: "America/Bogota" } });
    expect(r.status).toBe(200);
    expect((await r.json()).zona_horaria).toBe("America/Bogota");
    expect((await (await pedir("/api/yo", { token: flor.cookie })).json()).usuario.zona).toBe("America/Bogota");
    await pedir("/api/ajustes", { token: flor.cookie, metodo: "PUT", cuerpo: { zona_horaria: "America/Panama" } });
    expect(db.sqlite.prepare("select zona_horaria from ajustes_espacio where id = ?").get(flor.id).zona_horaria).toBeNull();
    // Un editor no la cambia.
    db.sqlite.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run("u-ed", "ed@flor.com", "x", "x");
    db.sqlite.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run("u-ed", flor.id, "editor", "Ed", "#000", T);
    db.sqlite.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-ed"), "u-ed", T, "2099-01-01T00:00:00.000Z");
    expect((await pedir("/api/ajustes", { token: "t-ed", metodo: "PUT", cuerpo: { zona_horaria: "America/Lima" } })).status).toBe(403);
  });

  it("programar: la hora del calendario es la de su zona (Madrid en diciembre, UTC+1)", () => {
    expect(momentoPublicacion("2026-12-20", "10:00")).toBe("2026-12-20T15:00:00.000Z"); // Panamá, como siempre
    expect(momentoPublicacion("2026-12-20", "10:00", "Europe/Madrid")).toBe("2026-12-20T09:00:00.000Z");
    expect(momentoPublicacion("2026-07-20", "10:00", "Europe/Madrid")).toBe("2026-07-20T08:00:00.000Z"); // con su verano
    expect(momentoDeVariante("2026-12-20", "10:00", {}, "post", "America/Mexico_City")).toBe("2026-12-20T16:00:00.000Z");
    expect(aManoDelCalendario("cal", [{ date: "2026-12-20", posts: [{ id: "p", asistida: true, publishTime: "10:00" }] }], "Europe/Madrid")[0].para).toBe("2026-12-20T09:00:00.000Z");
    expect(desfaseZona("America/Panama", "2026-12-20")).toBe("-05:00");
    // El «hoy»: a las 23:30 de Panamá ya es mañana en Madrid.
    const noche = new Date("2026-12-21T04:30:00Z");
    expect(fechaEnZona(noche)).toBe("2026-12-20");
    expect(fechaEnZona(noche, "Europe/Madrid")).toBe("2026-12-21");
  });

  it("en el navegador la zona la fija la sesión; lo que no es una zona, Panamá", () => {
    expect(zonaValida("Europe/Madrid")).toBe(true);
    expect(zonaValida("Marte/Olympus")).toBe(false);
    try {
      fijarZona("Europe/Madrid");
      expect(zonaDelEspacio()).toBe("Europe/Madrid");
      expect(momentoPublicacion("2026-12-20", "10:00")).toBe("2026-12-20T09:00:00.000Z");
      fijarZona("no-es-zona");
      expect(zonaDelEspacio()).toBe(ZONA_POR_DEFECTO);
    } finally {
      fijarZona(null);
    }
  });

  it("su Claude: las horas de su zona; la agencia, el texto de siempre", () => {
    expect(instruccionesPara(null)).toBe(instruccionesPara(null, ZONA_POR_DEFECTO));
    expect(instruccionesPara(null)).toContain("Las horas son de Panamá.");
    const suya = instruccionesPara("Taller Madrid", "Europe/Madrid");
    expect(suya).not.toContain("Las horas son de Panamá.");
    expect(suya).toContain("Las horas son de España (zona Europe/Madrid)");
  });
});
