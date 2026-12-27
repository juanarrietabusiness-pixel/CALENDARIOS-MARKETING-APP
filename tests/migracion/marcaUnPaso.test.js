import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { aplicaDirecto } from "../../worker/lib/marca/candado.js";
import { leerIncrustado, claveDeLogo } from "../../worker/lib/marca/logo.js";
import { coloresDePixeles, tresDelLogo, paletaConTres } from "../../src/lib/colores.js";

// ============================================================
// Tu marca en un paso (entrega 3 de docs/auditoria-plataforma-2026-12.md): un solo logo y unos solos colores, y en una
// empresa de una persona lo que guarda su Claude queda aplicado.
// ============================================================

const JUAN = "u-juan";
const T = "2026-12-01T00:00:00.000Z";
let db;
let env;
let media;

function r2() {
  const objetos = new Map();
  const bytesDe = async (v) => (v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer()));
  return {
    objetos,
    async head(clave) { return objetos.has(clave) ? { size: objetos.get(clave).bytes.length, httpMetadata: { contentType: objetos.get(clave).tipo } } : null; },
    async get(clave) {
      const o = objetos.get(clave);
      return o ? { body: o.bytes, size: o.bytes.length, httpEtag: '"x"', httpMetadata: { contentType: o.tipo }, writeHttpMetadata: (h) => h.set("content-type", o.tipo) } : null;
    },
    async put(clave, valor, opciones) { objetos.set(clave, { bytes: await bytesDe(valor), tipo: opciones?.httpMetadata?.contentType }); },
    async delete(clave) { for (const k of [].concat(clave)) objetos.delete(k); },
  };
}

beforeEach(async () => {
  db = d1EnMemoria();
  media = r2();
  env = { DB: db, MEDIA: media, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JUAN, "juan@agencia.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-juan"), JUAN, T, "2099-01-01T00:00:00.000Z");
  s.prepare("insert or ignore into plataforma_duenos (user_id) values (?)").run(JUAN);
});

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo, form } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: form ?? (cuerpo ? JSON.stringify(cuerpo) : undefined),
  }), env, {});

async function empresaNueva(empresa, email) {
  const alta = await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, credito: 10 } });
  expect(alta.status).toBe(201);
  const { testigo } = await alta.json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: "una-clave-larga-1", nombre: empresa } });
  expect(r.status).toBe(201);
  const { usuario } = await r.json();
  return { id: usuario.ownerId, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}

const PNG = `data:image/png;base64,${btoa("un logo de mentira")}`;
const CLIENTE = "c0ffee00-0000-4000-8000-0000000000c3";
const crearCliente = (token, extra = {}) => pedir(`/api/clientes/${CLIENTE}`, { token, metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos", ...extra } });
const filaDe = () => db.sqlite.prepare("select * from clients where id = ?").get(CLIENTE);

describe("los colores salen del logo", () => {
  const pixeles = (...grupos) => new Uint8ClampedArray(grupos.flatMap(([n, ...c]) => Array.from({ length: n }, () => c).flat()));
  it("ignora lo transparente y el papel blanco, y el color vivo va primero", () => {
    const c = coloresDePixeles(pixeles([500, 255, 255, 255, 255], [500, 10, 10, 10, 0], [120, 40, 40, 40, 255], [100, 230, 30, 30, 255]));
    expect(c).toEqual(["#E61E1E", "#282828"]);
  });
  it("junta los casi iguales y un logo vacío no da nada", () => {
    expect(coloresDePixeles(pixeles([50, 200, 20, 20, 255], [50, 210, 34, 30, 255]))).toHaveLength(1);
    expect(coloresDePixeles(new Uint8ClampedArray())).toEqual([]);
    expect(tresDelLogo(["#111111"])).toEqual({ principal: "#111111", secundario: "#FFFFFF", acento: "#111111" });
  });
  it("la paleta del kit conserva los demás colores y no repite", () => {
    const antes = [{ hex: "#111111", nombre: "Negro", rol: "principal" }, { hex: "#EEEEEE", nombre: "Hueso", rol: "fondo" }];
    expect(paletaConTres(antes, { principal: "#ff0000", acento: "#EEEEEE" })).toEqual([{ hex: "#EEEEEE", nombre: "", rol: "acento" }, { hex: "#FF0000", nombre: "", rol: "principal" }]);
    expect(paletaConTres(antes, {})).toEqual(antes);
  });
});

describe("el logo, en un solo paso", () => {
  it("escribe el kit, la ficha y la firma, y se ve sin sesión sólo mientras está puesto", async () => {
    const { cookie: token } = await empresaNueva("Tacos El Güero", "memo@prueba.local");
    await crearCliente(token);
    const original = `clientes/${CLIENTE}/estudio/logo.png`;
    await media.put(original, "x", { httpMetadata: { contentType: "image/png" } });
    const r = await pedir(`/api/marca/${CLIENTE}/identidad`, { token, metodo: "POST", cuerpo: { logo: original, miniatura: PNG, colores: { principal: "#aa0000", secundario: "#ffffff", acento: "#00aa00" } } });
    expect(r.status).toBe(200);
    const f = filaDe();
    expect(f.logo).toMatch(new RegExp(`^/api/logo-marca/${CLIENTE}/[0-9a-f-]{36}\\.png$`));
    expect(f.primary_color).toBe("#AA0000");
    const kit = JSON.parse(f.kit_marca);
    expect(kit.logo).toBe(original);
    expect(kit.paleta.map((c) => c.hex)).toEqual(["#AA0000", "#FFFFFF", "#00AA00"]);
    expect(db.sqlite.prepare("select firma_logo from ajustes_espacio where id = ?").get(f.owner_id).firma_logo).toMatch(/^firma\//);
    expect((await pedir(f.logo, { token: null })).status).toBe(200);

    await pedir(`/api/marca/${CLIENTE}/identidad`, { token, metodo: "POST", cuerpo: { miniatura: PNG } });
    expect((await pedir(f.logo, { token: null })).status).toBe(404);
    expect(media.objetos.has(claveDeLogo(f.logo, CLIENTE))).toBe(false);
  });

  it("no acepta el logo de otra marca ni la marca de otro espacio", async () => {
    const { cookie: token } = await empresaNueva("Tacos El Güero", "memo@prueba.local");
    await crearCliente(token);
    await media.put("clientes/otra/estudio/x.png", "x", { httpMetadata: { contentType: "image/png" } });
    expect((await pedir(`/api/marca/${CLIENTE}/identidad`, { token, metodo: "POST", cuerpo: { logo: "clientes/otra/estudio/x.png", miniatura: PNG } })).status).toBe(400);
    expect(filaDe().logo).toBeNull();
    expect((await pedir(`/api/marca/${CLIENTE}/identidad`, { metodo: "POST", cuerpo: { miniatura: PNG } })).status).toBe(404);
  });

  it("la ficha ya no guarda el logo dentro de la fila, y una ruta ajena se cae", async () => {
    await crearCliente("t-juan", { logo: PNG });
    const puesto = filaDe().logo;
    expect(puesto).toMatch(/^\/api\/logo-marca\//);
    await crearCliente("t-juan", { logo: puesto });
    expect(filaDe().logo).toBe(puesto);
    await crearCliente("t-juan", { logo: "/api/logo-marca/otra/00000000-0000-0000-0000-000000000000.png" });
    expect(filaDe().logo).toBeNull();
    expect(leerIncrustado("data:image/svg+xml;base64,AAAA")).toBeNull();
  });
});

describe("el candado de la marca", () => {
  it("en una empresa de una persona no hace falta otra aprobación; con equipo y en la agencia, sí", async () => {
    await empresaNueva("Tacos El Güero", "memo@prueba.local");
    const id = db.sqlite.prepare("select id from users where email = 'memo@prueba.local'").get().id;
    const memo = { id, ownerId: id, rol: "admin", empresa: { nombre: "Tacos", modo: "negocio" } };
    expect(await aplicaDirecto(crearAcceso(db, id), memo)).toBe(true);
    expect(await aplicaDirecto(crearAcceso(db, JUAN), { id: JUAN, ownerId: JUAN, rol: "admin" })).toBe(false);
    db.sqlite.prepare("insert into users (id, email, password_hash, salt) values ('u2','b@b.b','x','x')").run();
    db.sqlite.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values ('u2',?,'editor','B','#000','2026')").run(id);
    expect(await aplicaDirecto(crearAcceso(db, id), memo)).toBe(false);
  });
});
