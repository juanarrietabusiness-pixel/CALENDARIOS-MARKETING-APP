import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { envDeGithub, empresaDelEspacio } from "../../worker/lib/plataforma.js";
import { instruccionesPara } from "../../worker/rutas/mcp.js";

// ============================================================
// Una empresa crea CON EL MÉTODO de la agencia, y con SU cerebro (docs/propuesta-calendario-para-empresas.md, Fase 3b)
//
// Pedidos de Juan: «¿el crearía con toda estrategia y seguiría todo mi sistema verdad?» y «que tenga su cerebro
// independiente y todo tal cual como yo».
//   · Lo que la agencia guardó APARTE del código (estructuras de guion, recetas cambiadas, plantillas del plan, el manual
//     del editor y el de campañas) se le copia al nacer, como algo suyo: cambiarlo allí no toca a la agencia.
//   · Su cerebro, su marca y sus clientes NO se copian ni se ven: son de cada espacio.
//   · Su Claude recibe el mismo método, sin que se le diga que trabaja para la agencia.
//   · El token de GitHub del servidor (el de la agencia) no lo usa: no puede importar un repositorio privado de Juan.
// ============================================================

const JUAN = "u-juan";
let db;
let env;
const T = "2026-12-01T00:00:00.000Z";
const ESTRUCTURA = JSON.stringify({ nombre: "Montaña Rusa (retención con bucles abiertos)", para: ["voz"], duracion: 45, tramos: [{ desde: 0, hasta: 3, funcion: "Gancho" }] });

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JUAN, "juan@agencia.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-juan"), JUAN, T, "2099-01-01T00:00:00.000Z");
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
  // Lo que la agencia tiene guardado aparte del código, y su cerebro (que NO debe viajar).
  const agencia = crearAcceso(db, JUAN);
  await agencia.insertar("formulas_ugc", { id: "f1", datos: ESTRUCTURA, created_at: T, updated_at: T });
  await agencia.insertar("recetas", { id: "r1", receta_id: "carrusel-educativo", datos: JSON.stringify({ pasos: ["uno"] }), created_at: T, updated_at: T });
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

async function empresaNueva(empresa, email) {
  const { testigo } = await (await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, credito: 10 } })).json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: "una-clave-larga-1", nombre: empresa } });
  expect(r.status).toBe(201);
  const { usuario } = await r.json();
  return { id: usuario.ownerId, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}
const foto = (owner) => Object.fromEntries(["formulas_ugc", "recetas", "plantillas_plan", "manual_editor_versiones", "ajustes_espacio", "clients", "cerebro_notas"]
  .map((t) => [t, db.sqlite.prepare(`select * from ${t} where owner_id = ? order by id`).all(owner)]));

describe("el método de la agencia en una empresa nueva", () => {
  it("nace con lo que la agencia guardó aparte, como algo suyo; su cerebro y sus clientes, vacíos", async () => {
    const antes = foto(JUAN);
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const suyo = foto(flor.id);
    expect(suyo.formulas_ugc).toHaveLength(1);
    expect(suyo.formulas_ugc[0].datos).toBe(ESTRUCTURA);
    expect(suyo.formulas_ugc[0].id).not.toBe("f1");
    expect(suyo.recetas.map((r) => r.receta_id)).toEqual(["carrusel-educativo"]);
    expect(JSON.parse(suyo.ajustes_espacio[0].manual_campanas).reglas).toMatch(/7 días/);
    expect(suyo.clients).toHaveLength(1);
    expect(suyo.clients[0].name).not.toBe("Baby Caleb");
    expect(suyo.cerebro_notas).toEqual([]);
    // La agencia, idéntica.
    expect(foto(JUAN)).toEqual(antes);
    // Y queda en el registro de la plataforma.
    expect(db.sqlite.prepare("select detalle from plataforma_registro where accion = 'metodo'").get().detalle).toMatch(/1 estructura de guion, 1 receta, el manual de campañas/);
  });

  it("cambiar lo suyo no toca a la agencia, y «Copiar mi método» sólo añade lo que falta", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const deFlor = crearAcceso(db, flor.id);
    const [suya] = await deFlor.leer("formulas_ugc", {});
    await deFlor.actualizar("formulas_ugc", { id: suya.id }, { datos: JSON.stringify({ nombre: "Montaña Rusa (retención con bucles abiertos)", para: ["voz"], duracion: 30, tramos: [] }) });
    expect(db.sqlite.prepare("select datos from formulas_ugc where id = 'f1'").get().datos).toBe(ESTRUCTURA);

    // Juan añade otra estructura después: el botón la lleva, sin repetir ni pisar la que ella cambió.
    await crearAcceso(db, JUAN).insertar("formulas_ugc", { id: "f2", datos: JSON.stringify({ nombre: "Antes y después", tramos: [] }), created_at: T, updated_at: T });
    const r = await pedir(`/api/plataforma/espacios/${flor.id}/metodo`, { metodo: "POST" });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ empresa: "Floristería", estructuras: 1, recetas: 0, campanas: 0 });
    const nombres = (await deFlor.leer("formulas_ugc", {})).map((f) => JSON.parse(f.datos)).map((d) => `${d.nombre}:${d.duracion ?? ""}`).sort();
    expect(nombres).toEqual(["Antes y después:", "Montaña Rusa (retención con bucles abiertos):30"]);
    // A la agencia no se le copia su propio método, y la empresa no ve la ruta.
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/metodo`, { metodo: "POST" })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${flor.id}/metodo`, { token: flor.cookie, metodo: "POST" })).status).toBe(404);
  });

  it("su cerebro es suyo: no lee el de la agencia ni la agencia el suyo", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const deFlor = crearAcceso(db, flor.id);
    await deFlor.insertar("clients", { id: "c-flor", name: "Floristería", created_at: T, updated_at: T });
    db.sqlite.prepare("insert into cerebro_notas (id, owner_id, client_id, ruta, titulo, texto) values (?,?,?,?,?,?)").run("n2", flor.id, "c-flor", "lenguaje.md", "Lenguaje del cliente", "rosas para mamá");
    expect((await deFlor.leer("cerebro_notas", {})).map((x) => x.texto)).toEqual(["rosas para mamá"]);
    expect((await crearAcceso(db, JUAN).leer("cerebro_notas", {})).map((x) => x.texto)).toEqual(["secreto de Baby Caleb"]);
    // Por la API: el cliente de la agencia no existe para ella.
    expect((await pedir("/api/cerebro/c-baby", { token: flor.cookie })).status).toBe(404);
  });
});

describe("su Claude y GitHub", () => {
  it("las instrucciones: el mismo método con su nombre, sin «la agencia Juancito Ads»", async () => {
    const base = instruccionesPara(null);
    const suya = instruccionesPara("Floristería");
    expect(base).toMatch(/^Herramientas de la agencia Juancito Ads/);
    expect(suya).toMatch(/^Herramientas del calendario de contenido de Floristería/);
    for (const frase of ["agencia Juancito Ads:", "quien lleva la agencia", "la agencia trabaja contigo", "EL MÉTODO DE LA AGENCIA"]) expect(suya).not.toContain(frase);
    // El método es el mismo: las mismas herramientas en el mismo orden.
    const herramientas = (t) => t.match(/\b[a-z]+(?:_[a-z]+)+\b/g);
    expect(herramientas(suya)).toEqual(herramientas(base));
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    expect(await empresaDelEspacio(db, flor.id)).toBe("Floristería");
    expect(await empresaDelEspacio(db, JUAN)).toBeNull();
  });

  it("el token de GitHub del servidor sólo lo lleva la agencia", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const conToken = { ...env, GITHUB_TOKEN: "ghp_de_la_agencia" };
    expect((await envDeGithub(conToken, JUAN)).GITHUB_TOKEN).toBe("ghp_de_la_agencia");
    expect((await envDeGithub(conToken, flor.id)).GITHUB_TOKEN).toBe("");
    // Sin dueños de la plataforma (una base de antes), como siempre.
    db.sqlite.prepare("delete from plataforma_duenos").run();
    expect((await envDeGithub(conToken, flor.id)).GITHUB_TOKEN).toBe("ghp_de_la_agencia");
  });
});
