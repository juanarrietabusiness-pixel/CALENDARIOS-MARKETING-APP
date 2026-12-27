import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { estilosDeEspacio, plantillasOcultasDe, leerCatalogo } from "../../worker/lib/plataforma.js";
import { repartirCatalogo } from "../../worker/lib/catalogoEstilos.js";
import { plantillasDelEspacio } from "../../worker/lib/plantillasPlan.js";
import { catalogoDeEstilos, seLeDa, estilosParaEspacio, limpiarEstiloPlataforma, plantillasOcultas } from "../../src/lib/catalogoPlataforma.js";
import { ESTILOS_FABRICA, idEnCatalogo, fabricaDePieza } from "../../src/lib/estilosFabrica.js";
import { huellaDeEstilo } from "../../src/lib/estilosMarca.js";

// ============================================================
// El CATÁLOGO de la plataforma (0100, E1 de docs/auditoria-interfaz-2026-12.md)
//
// Pedido de Juan: «los estilos los ven todos; yo decido cuáles activar y cuáles no según el plan», sin «básico» ni
// «premium», «agregar y editar estilos por MCP, de todos los formatos, así como planes semanales o mensuales», y
// «agregarlos y quitarlos según su empresa y necesidad».
//   · Un estilo publicado lo ve la empresa a la que se le da (todas, su plan, o ella a mano) y NINGUNA otra.
//   · Lo que escogió y ya no se le da sale de su marca; lo que se mejoró le llega si no lo había cambiado.
//   · Las herramientas del catálogo sólo las ve y las usa quien lleva la plataforma.
//   · La agencia lo ve todo y no se le toca nada.
// ============================================================

const ORIGEN = "https://calendarios.test";
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
const JUAN = "u-juan";
const FLOR = "u-flor";
const PAN = "u-pan";
let db;
let env;

function r2() {
  const objetos = new Map();
  return {
    async head(clave) { return objetos.has(clave) ? { size: 1 } : null; },
    async get(clave) { return objetos.has(clave) ? { body: objetos.get(clave), httpMetadata: { contentType: "image/png" } } : null; },
    async put(clave, valor) { objetos.set(clave, valor); },
    async delete(clave) { for (const k of [].concat(clave)) objetos.delete(k); },
  };
}

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, MEDIA: r2(), ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (x) => x, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  for (const [id, email, nombre, desde] of [[JUAN, "juan@agencia.com", "Juan", "2025-01-01T00:00:00.000Z"], [FLOR, "flor@flor.com", "Flor", "2026-12-01T00:00:00.000Z"], [PAN, "pan@pan.com", "Pan", "2026-12-02T00:00:00.000Z"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(id, id, "admin", nombre, "#1E90FF", desde);
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(`sesion-${id}`), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
  for (const [id, empresa] of [[FLOR, "Floristería Flor"], [PAN, "Panadería Pan"]]) {
    s.prepare("insert into plataforma_altas (id, token_hash, empresa, creada_por, expires_at, aceptada_at, espacio_id) values (?,?,?,?,?,?,?)")
      .run(`alta-${id}`, `h-${id}`, empresa, JUAN, "2099-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", id);
  }
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-juan", JUAN, "Baby Caleb");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-flor", FLOR, "Floristería");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c-pan", PAN, "Panadería");
});

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, { waitUntil: (p) => p?.catch?.(() => {}) });
const con = (quien, ruta, { metodo = "GET", cuerpo } = {}) => pedir(ruta, {
  method: metodo,
  headers: { Cookie: `${COOKIE}=sesion-${quien}`, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
  body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
});
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function tokenMCP(quien) {
  const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  const { redirect } = await (await con(quien, "/api/mcp/autorizar", { metodo: "POST", cuerpo: { clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256" } })).json();
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code"), redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: verificador });
  return (await (await pedir("/oauth/token", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).json()).access_token;
}
let n = 0;
const mcp = async (token, method, params = {}) => (await (await pedir("/mcp", {
  method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
})).json()).result;
const llamar = async (token, name, args = {}) => mcp(token, "tools/call", { name, arguments: args });
const estilosDe = async (quien, cliente) => (await con(quien, `/api/marca/${cliente}/estilos`)).json();
const idsQueVe = async (espacio) => (await estilosDeEspacio(db, espacio)).map((e) => e.id);
const CARRUSEL = { nombre: "Carrusel de la casa", piezas: ["carrusel"], frase: "El nuestro.", cuando: "Educar", reglas: "Siete láminas. Portada con promesa.", metodo: "codigo" };

describe("las reglas (puras)", () => {
  it("un estilo publicado se limpia, y ninguno dice «básico» ni «premium»", () => {
    expect(limpiarEstiloPlataforma({ nombre: "", piezas: ["post"] })).toBeNull();
    expect(limpiarEstiloPlataforma({ nombre: "X", piezas: ["no-existe"] })).toBeNull();
    const e = limpiarEstiloPlataforma({ ...CARRUSEL, dibujo: "raro", archivos: [{ nombre: "a.js", clave: "clientes/otro/estilos/x/a.js" }] });
    expect(e).toMatchObject({ nombre: "Carrusel de la casa", piezas: ["carrusel"], dibujo: "producto", metodo: "codigo", archivos: [] });
    expect(e.id).toMatch(/^pe-/);
    // Lo que ve la empresa no lleva a quién se le da ni nada que suene a nivel.
    const visto = estilosParaEspacio(catalogoDeEstilos([{ id: e.id, datos: JSON.stringify(e), activo: 1, planes: '["plan-a"]' }]), { planId: "plan-a" });
    expect(Object.keys(visto[0])).not.toEqual(expect.arrayContaining(["planes", "activo"]));
    expect(JSON.stringify(visto)).not.toMatch(/b[aá]sico|premium/i);
  });

  it("a quién se le da: la excepción de la empresa manda sobre el plan y sobre el apagado", () => {
    expect(seLeDa({ activo: true, planes: [] }, {})).toBe(true);
    expect(seLeDa({ activo: true, planes: ["a"] }, { planId: "b" })).toBe(false);
    expect(seLeDa({ activo: true, planes: ["a"] }, { planId: "a" })).toBe(true);
    expect(seLeDa({ activo: false, planes: [] }, { planId: "a" })).toBe(false);
    expect(seLeDa({ activo: false, planes: [] }, { excepcion: "si" })).toBe(true);
    expect(seLeDa({ activo: true, planes: [] }, { excepcion: "no" })).toBe(false);
    expect([...plantillasOcultas([{ plantilla_id: "p1", activo: 0, planes: "[]" }], { excepciones: new Map([["p2", "no"]]) })].sort()).toEqual(["p1", "p2"]);
    expect(plantillasOcultas([{ plantilla_id: "p1", activo: 0, planes: "[]" }], { todo: true }).size).toBe(0);
  });

  it("sin nada guardado, el catálogo son los de fábrica tal cual", () => {
    const c = catalogoDeEstilos([]);
    expect(c.map((e) => e.id)).toEqual(ESTILOS_FABRICA.map((e) => e.id));
    expect(c.every((e) => e.activo && e.deFabrica && !e.cambiado)).toBe(true);
  });
});

describe("publicar, repartir y quitar", () => {
  it("lo ve quien toca: todas, un plan o una empresa a mano; la agencia, todo", async () => {
    const publicar = async (cuerpo) => (await (await con(JUAN, "/api/plataforma/catalogo/estilos", { metodo: "POST", cuerpo })).json()).estilos.find((e) => e.nombre === cuerpo.nombre);
    const uno = await publicar(CARRUSEL);
    expect(uno.id).toMatch(/^pe-/);
    expect(await idsQueVe(FLOR)).toContain(uno.id);
    expect(await idsQueVe(PAN)).toContain(uno.id);

    // Sólo para un plan: Flor lo tiene, Pan no.
    db.sqlite.prepare("insert into plataforma_catalogo (id, nombre) values ('plan-flor', 'Emprendedor')").run();
    db.sqlite.prepare("insert into plataforma_planes (id, owner_id, catalogo_id) values (?,?,?)").run(FLOR, FLOR, "plan-flor");
    expect((await con(JUAN, `/api/plataforma/catalogo/estilos/${uno.id}`, { metodo: "PUT", cuerpo: { planes: ["Emprendedor"] } })).status).toBe(200);
    expect(await idsQueVe(FLOR)).toContain(uno.id);
    expect(await idsQueVe(PAN)).not.toContain(uno.id);
    expect(await idsQueVe(JUAN)).toContain(uno.id);

    // A Pan se le da a mano; a Flor se le quita uno de fábrica.
    const deFabrica = ESTILOS_FABRICA[0].id;
    await con(JUAN, `/api/plataforma/catalogo/empresas/${PAN}`, { metodo: "PUT", cuerpo: { estilos: { poner: [uno.id] } } });
    await con(JUAN, `/api/plataforma/catalogo/empresas/${FLOR}`, { metodo: "PUT", cuerpo: { estilos: { quitar: [deFabrica] } } });
    expect(await idsQueVe(PAN)).toContain(uno.id);
    expect(await idsQueVe(FLOR)).not.toContain(deFabrica);
    expect(await idsQueVe(PAN)).toContain(deFabrica);

    // La pantalla de cada empresa recibe SU lista, sin las reglas ni a quién se le da.
    const deFlor = await estilosDe(FLOR, "c-flor");
    expect(deFlor.catalogo.map((e) => e.id)).toContain(uno.id);
    expect(deFlor.catalogo.map((e) => e.id)).not.toContain(deFabrica);
    expect(deFlor.catalogo[0]).not.toHaveProperty("reglas");
    expect(deFlor.catalogo[0]).not.toHaveProperty("planes");
    // Y nadie más toca el catálogo.
    expect((await con(FLOR, "/api/plataforma/catalogo")).status).toBe(404);
    expect((await con(FLOR, "/api/plataforma/catalogo/estilos", { metodo: "POST", cuerpo: CARRUSEL })).status).toBe(404);
  });

  it("lo escogido se mantiene al día: la mejora llega si no lo cambió, y lo que ya no se le da sale", async () => {
    const { estilos } = await (await con(JUAN, "/api/plataforma/catalogo/estilos", { metodo: "POST", cuerpo: CARRUSEL })).json();
    const uno = estilos.find((e) => e.nombre === CARRUSEL.nombre);
    // Flor y Pan lo escogen en su marca.
    for (const [quien, c] of [[FLOR, "c-flor"], [PAN, "c-pan"]]) {
      const r = await con(quien, `/api/marca/${c}/estilos`, { metodo: "PUT", cuerpo: { fabrica: [uno.id] } });
      expect(r.status).toBe(200);
      const d = await r.json();
      expect(d.fabrica).toEqual([uno.id]);
      expect(d.propios[0]).toMatchObject({ id: idEnCatalogo(uno.id), nombre: CARRUSEL.nombre, base: huellaDeEstilo(CARRUSEL.nombre, CARRUSEL.reglas), porDefecto: true });
    }
    // Pan cambia el suyo: ya es suyo.
    const kitPan = JSON.parse(db.sqlite.prepare("select kit_marca from clients where id = 'c-pan'").get().kit_marca);
    kitPan.estilosMarca[0].reglas = "Las reglas de Pan.";
    db.sqlite.prepare("update clients set kit_marca = ? where id = 'c-pan'").run(JSON.stringify(kitPan));

    // Juan lo mejora.
    const mejora = await (await con(JUAN, `/api/plataforma/catalogo/estilos/${uno.id}`, { metodo: "PUT", cuerpo: { reglas: "Ocho láminas. Portada con promesa y número." } })).json();
    expect(mejora.reparto).toMatchObject({ mejoras: 1, retirados: 0 });
    expect((await estilosDe(FLOR, "c-flor")).propios[0].reglas).toBe("Ocho láminas. Portada con promesa y número.");
    expect((await estilosDe(PAN, "c-pan")).propios[0].reglas).toBe("Las reglas de Pan.");

    // Se lo quita a Flor: sale de su marca. A Pan no se le toca.
    const quita = await (await con(JUAN, `/api/plataforma/catalogo/empresas/${FLOR}`, { metodo: "PUT", cuerpo: { estilos: { quitar: [uno.id] } } })).json();
    expect(quita.reparto).toMatchObject({ retirados: 1 });
    expect((await estilosDe(FLOR, "c-flor")).propios).toEqual([]);
    expect((await estilosDe(PAN, "c-pan")).propios).toHaveLength(1);

    // Y al quitarlo del catálogo, sale de todas.
    expect((await con(JUAN, `/api/plataforma/catalogo/estilos/${uno.id}`, { metodo: "DELETE" })).status).toBe(200);
    expect((await estilosDe(PAN, "c-pan")).propios).toEqual([]);
    expect((await leerCatalogo(db)).estilos.some((e) => e.id === uno.id)).toBe(false);
    // Uno de fábrica no se quita: se apaga, y deja de ser el de inicio de las empresas.
    const fab = fabricaDePieza("historia")[0].id;
    expect((await con(JUAN, `/api/plataforma/catalogo/estilos/${fab}`, { metodo: "DELETE" })).status).toBe(400);
    await con(JUAN, `/api/plataforma/catalogo/estilos/${fab}`, { metodo: "PUT", cuerpo: { activo: false } });
    expect(await idsQueVe(FLOR)).not.toContain(fab);
    expect(await idsQueVe(JUAN)).toContain(fab);
    // La agencia: nada de lo suyo se movió.
    expect(db.sqlite.prepare("select kit_marca from clients where id = 'c-juan'").get().kit_marca ?? null).toBeNull();
    expect((await repartirCatalogo(env)).empresas).toBe(2);
  });

  it("las plantillas de plan: apagada o quitada a una empresa, esa empresa no la ve", async () => {
    const todas = (await plantillasDelEspacio(crearAcceso(db, FLOR), env)).map((p) => p.id);
    const una = todas[0];
    await con(JUAN, `/api/plataforma/catalogo/empresas/${FLOR}`, { metodo: "PUT", cuerpo: { plantillas: { quitar: [una] } } });
    expect([...(await plantillasOcultasDe(db, FLOR))]).toEqual([una]);
    expect((await plantillasDelEspacio(crearAcceso(db, FLOR), env)).map((p) => p.id)).not.toContain(una);
    expect((await plantillasDelEspacio(crearAcceso(db, PAN), env)).map((p) => p.id)).toContain(una);
    expect((await (await con(FLOR, "/api/plantillas-plan")).json()).plantillas.map((p) => p.id)).not.toContain(una);
    // Apagada para todas: sólo la agencia la sigue viendo.
    await con(JUAN, `/api/plataforma/catalogo/plantillas/${todas[1]}`, { metodo: "PUT", cuerpo: { activo: false } });
    expect((await plantillasDelEspacio(crearAcceso(db, PAN), env)).map((p) => p.id)).not.toContain(todas[1]);
    expect((await plantillasDelEspacio(crearAcceso(db, JUAN), env)).map((p) => p.id)).toEqual(todas);
  });
});

describe("por Claude", () => {
  it("sólo quien lleva la plataforma ve y usa las herramientas del catálogo", async () => {
    const tJuan = await tokenMCP(JUAN);
    const tFlor = await tokenMCP(FLOR);
    const NOMBRES = ["catalogo_plataforma", "publicar_estilo", "quitar_estilo_publicado", "catalogo_de_empresa", "plantilla_de_plan"];
    const deJuan = (await mcp(tJuan, "tools/list")).tools.map((t) => t.name);
    const deFlor = (await mcp(tFlor, "tools/list")).tools.map((t) => t.name);
    for (const h of NOMBRES) { expect(deJuan, h).toContain(h); expect(deFlor, h).not.toContain(h); }
    const negada = await llamar(tFlor, "publicar_estilo", { nombre: "Mío", piezas: ["post"] });
    expect(negada.isError).toBe(true);
    expect((await leerCatalogo(db)).estilos.some((e) => e.nombre === "Mío")).toBe(false);
  });

  it("publica, corrige, reparte por empresa y crea una plantilla de plan", async () => {
    const t = await tokenMCP(JUAN);
    const r = await llamar(t, "publicar_estilo", { nombre: "Reel UGC probé varios", piezas: ["grabado"], reglas: "A cámara. Gancho en 2 s.", metodo: "edicion", frase: "Comparas y dices cuál ganó." });
    expect(r.isError).toBeFalsy();
    const id = r.content[0].text.match(/\((pe-[a-z0-9]+)\)/)[1];
    expect(await idsQueVe(FLOR)).toContain(id);

    const corr = await llamar(t, "publicar_estilo", { id, reglas: "A cámara. Gancho en 1 s.", activo: false });
    expect(corr.content[0].text).toMatch(/Corregido .*apagado/);
    expect(await idsQueVe(FLOR)).not.toContain(id);

    const emp = await llamar(t, "catalogo_de_empresa", { empresa: "Floristería", estilos_poner: [id] });
    expect(emp.isError).toBeFalsy();
    expect(await idsQueVe(FLOR)).toContain(id);
    expect(await idsQueVe(PAN)).not.toContain(id);

    const ver = await llamar(t, "catalogo_plataforma", { empresa: "Floristería Flor" });
    expect(ver.content[0].text).toMatch(/Reel UGC probé varios.*puesto a mano/);
    const entero = await llamar(t, "catalogo_plataforma", { estilo: id });
    expect(entero.content[0].text).toMatch(/Gancho en 1 s/);

    const pl = await llamar(t, "plantilla_de_plan", { nombre: "Tres por semana", dias: { lunes: [{ formato: "post", tipo: "servicios", hora: "09:00" }], miércoles: [{ formato: "reel", video: "ugc" }], viernes: [{ formato: "carrusel" }] } });
    expect(pl.isError).toBeFalsy();
    expect(pl.content[0].text).toMatch(/Creada la plantilla «Tres por semana».*3 por semana/);
    const guardada = (await plantillasDelEspacio(crearAcceso(db, JUAN), env)).find((p) => p.nombre === "Tres por semana");
    expect(guardada.dias[1][0]).toMatchObject({ format: "post", hora: "09:00" });
    expect(guardada.dias[3][0]).toMatchObject({ format: "reel", rostro: true });

    const fuera = await llamar(t, "quitar_estilo_publicado", { id });
    expect(fuera.content[0].text).toMatch(/Quitado/);
    expect((await leerCatalogo(db)).estilos.some((e) => e.id === id)).toBe(false);
    // Un nombre que no existe se dice, no se inventa.
    expect((await llamar(t, "catalogo_de_empresa", { empresa: "No existe", estilos_poner: [ESTILOS_FABRICA[0].id] })).isError).toBe(true);
  });
});
