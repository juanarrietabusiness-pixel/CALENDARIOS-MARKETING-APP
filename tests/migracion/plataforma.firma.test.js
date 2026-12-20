import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { firmaPublica, rutaLogoFirma } from "../../worker/lib/publico.js";
import { pedido } from "../../worker/lib/informes.js";
import { pedidoInformeAnuncios } from "../../src/lib/informeAnuncios.js";

// ============================================================
// La FIRMA de cada empresa (0094). Decisión de Juan (2026-12-19): «en las páginas de aprobar y en los informes, cada
// empresa sale con su propio nombre y su logo, en lugar de "Preparado por Juancito Ads". Así una agencia se lo manda a
// sus marcas bajo su marca. Su agencia sigue saliendo como Juancito Ads.» La firma pequeña de abajo («Hecho con…»), no.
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
    async head(clave) { return objetos.has(clave) ? { size: objetos.get(clave).bytes.length } : null; },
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

/** Un cliente con su calendario compartido, su informe, su informe de anuncios y su auditoría, todo con enlace. */
async function enlacesDe(owner, sufijo) {
  const a = crearAcceso(db, owner);
  const cliente = `c-${sufijo}`;
  await a.insertar("clients", { id: cliente, name: `Marca ${sufijo}`, created_at: T, updated_at: T });
  const t = (q) => `${q}-${sufijo}-enlace-de-prueba-0123456789`;
  const s = db.sqlite;
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, share_token, share_enabled) values (?,?,?,?,?,?,?,?,1)")
    .run(`cal-${sufijo}`, cliente, owner, "Enero", 0, 2027, JSON.stringify([{ date: "2027-01-05", posts: [{ id: "p1", format: "post", idea: "Hola", status: "pending" }] }]), t("cal"));
  s.prepare("insert into informes (id, owner_id, client_id, mes, contenido, testigo, compartido) values (?,?,?,?,?,?,1)")
    .run(`inf-${sufijo}`, owner, cliente, "2026-12", JSON.stringify({ cifras: { nombreMes: "diciembre" }, analisis: { resumen: "Bien." } }), t("inf"));
  s.prepare("insert into informes_anuncios (id, owner_id, client_id, mes, contenido, testigo, compartido) values (?,?,?,?,?,?,1)")
    .run(`ia-${sufijo}`, owner, cliente, "2026-12", JSON.stringify({ cifras: { kpis: {} }, analisis: {} }), t("ads"));
  s.prepare("insert into auditorias (id, owner_id, client_id, usuario, estado, testigo, compartido) values (?,?,?,?,?,?,1)")
    .run(`aud-${sufijo}`, owner, cliente, "marca", "listo", t("aud"));
  return {
    aprobar: `/api/publico/${t("cal")}`,
    informe: `/api/publico-informe/${t("inf")}`,
    anuncios: `/api/publico-informe-anuncios/${t("ads")}`,
    auditoria: `/api/publico-auditoria/${t("aud")}`,
  };
}

const logoPng = () => {
  const form = new FormData();
  form.append("archivo", new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], "logo.png", { type: "image/png" }));
  return form;
};

describe("la agencia sigue saliendo como Juancito Ads", () => {
  it("sus cuatro páginas públicas no llevan firma (contestan lo mismo que antes) y no tiene «Tu marca»", async () => {
    const enlaces = await enlacesDe(JUAN, "agencia");
    for (const [que, ruta] of Object.entries(enlaces)) {
      const r = await pedir(ruta, { token: null });
      expect(r.status, que).toBe(200);
      expect(await r.json(), que).not.toHaveProperty("firma");
    }
    expect(await firmaPublica(db, JUAN)).toBeNull();

    expect(await (await pedir("/api/firma")).json()).toEqual({ empresa: false });
    expect((await pedir("/api/firma", { metodo: "PUT", cuerpo: { nombre: "Otra" } })).status).toBe(403);
    expect((await pedir("/api/firma/logo", { metodo: "POST", form: logoPng() })).status).toBe(403);
    expect(db.sqlite.prepare("select firma_nombre, firma_logo from ajustes_espacio where id = ?").get(JUAN) ?? {}).not.toHaveProperty("firma_nombre", expect.any(String));
    expect(media.objetos.size).toBe(0);

    // La IA de sus informes escribe como siempre.
    expect(pedido({ cliente: { nombre: "Baby Caleb" }, nombreMes: "diciembre" }, {})).toMatch(/^Eres el estratega de redes sociales de la agencia Juancito Ads \(Panamá\)\. /);
    expect(pedidoInformeAnuncios({ nombreMes: "diciembre", mejores: [] }, { marca: "Baby Caleb" })).toMatch(/^Eres el especialista en anuncios de la agencia Juancito Ads \(Panamá\)\. /);
  });
});

describe("una empresa firma con su nombre y su logo", () => {
  it("por defecto, el nombre de su alta; luego el que ponga y su logo, en aprobar, informes y auditoría", async () => {
    const flor = await empresaNueva("Floristería Rosa", "flor@flor.com");
    const enlaces = await enlacesDe(flor.id, "flor");

    for (const [que, ruta] of Object.entries(enlaces)) {
      expect((await (await pedir(ruta, { token: null })).json()).firma, que).toEqual({ nombre: "Floristería Rosa", logo: null });
    }
    expect(await (await pedir("/api/firma", { token: flor.cookie })).json())
      .toEqual({ empresa: true, nombre: "Floristería Rosa", porDefecto: "Floristería Rosa", propio: false, logo: null });

    // Su nombre de marca y su logo.
    const n = await pedir("/api/firma", { token: flor.cookie, metodo: "PUT", cuerpo: { nombre: "  Rosa   Estudio Creativo " } });
    expect(n.status).toBe(200);
    expect((await n.json()).nombre).toBe("Rosa Estudio Creativo");
    const l = await pedir("/api/firma/logo", { token: flor.cookie, metodo: "POST", form: logoPng() });
    expect(l.status).toBe(200);
    const { logo } = await l.json();
    expect(logo).toMatch(/^\/api\/firma-logo\/[0-9a-f-]{36}\.png$/);
    expect([...media.objetos.keys()]).toEqual([`firma/${logo.split("/").pop()}`]);

    for (const [que, ruta] of Object.entries(enlaces)) {
      expect((await (await pedir(ruta, { token: null })).json()).firma, que).toEqual({ nombre: "Rosa Estudio Creativo", logo });
    }
    // El logo se abre sin sesión, como la página que lo pinta.
    const img = await pedir(logo, { token: null });
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");

    // La IA de sus informes escribe en su nombre, no en el de Juancito Ads.
    const firma = await firmaPublica(db, flor.id);
    expect(pedido({ cliente: { nombre: "Marca flor" }, nombreMes: "diciembre" }, {}, firma)).toMatch(/^Eres el estratega de redes sociales de Rosa Estudio Creativo\. /);
    expect(pedidoInformeAnuncios({ nombreMes: "diciembre", mejores: [] }, { marca: "Marca flor", firma: firma.nombre })).not.toMatch(/Juancito/);

    // Cambiar el logo borra el de antes; quitarlo deja sólo el nombre. Vaciar el nombre vuelve al del alta.
    const l2 = await (await pedir("/api/firma/logo", { token: flor.cookie, metodo: "POST", form: logoPng() })).json();
    expect(l2.logo).not.toBe(logo);
    expect(media.objetos.size).toBe(1);
    expect((await pedir(logo, { token: null })).status).toBe(404);
    expect((await (await pedir("/api/firma/logo", { token: flor.cookie, metodo: "DELETE" })).json()).logo).toBeNull();
    expect(media.objetos.size).toBe(0);
    expect((await (await pedir("/api/firma", { token: flor.cookie, metodo: "PUT", cuerpo: { nombre: "" } })).json()).nombre).toBe("Floristería Rosa");
    expect((await (await pedir(enlaces.aprobar, { token: null })).json()).firma).toEqual({ nombre: "Floristería Rosa", logo: null });

    // Y la agencia, después de todo esto, sigue sin firma.
    const deJuan = await enlacesDe(JUAN, "juan");
    expect(await (await pedir(deJuan.aprobar, { token: null })).json()).not.toHaveProperty("firma");
  });

  it("por la ruta del logo sólo sale un logo puesto: nada más de R2", async () => {
    await media.put("clientes/c-x/secreto.png", new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: "image/png" } });
    await media.put("firma/00000000-0000-0000-0000-000000000000.png", new Uint8Array([1]), { httpMetadata: { contentType: "image/png" } });
    for (const ruta of [
      "/api/firma-logo/00000000-0000-0000-0000-000000000000.png", // existe en R2 pero ninguna empresa lo tiene puesto
      "/api/firma-logo/..%2Fclientes%2Fc-x%2Fsecreto.png",
      "/api/firma-logo/secreto.png",
    ]) expect((await pedir(ruta, { token: null })).status, ruta).toBe(404);
    expect(rutaLogoFirma("clientes/c-x/secreto.png")).toBeNull();
  });

  it("sólo el administrador de la empresa la cambia, y el logo va en PNG, JPG o WEBP de hasta 2 MB", async () => {
    const flor = await empresaNueva("Floristería Rosa", "flor@flor.com");
    const s = db.sqlite;
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run("u-ed", "ed@flor.com", "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run("u-ed", flor.id, "editor", "Ed", "#000", T);
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)").run(await sha256("t-ed"), "u-ed", T, "2099-01-01T00:00:00.000Z");
    expect((await (await pedir("/api/firma", { token: "t-ed" })).json()).empresa).toBe(true);
    expect((await pedir("/api/firma", { token: "t-ed", metodo: "PUT", cuerpo: { nombre: "Otra" } })).status).toBe(403);

    const gif = new FormData();
    gif.append("archivo", new File([new Uint8Array([1])], "logo.gif", { type: "image/gif" }));
    expect((await pedir("/api/firma/logo", { token: flor.cookie, metodo: "POST", form: gif })).status).toBe(400);
    const grande = new FormData();
    grande.append("archivo", new File([new Uint8Array(2 * 1024 * 1024 + 1)], "logo.png", { type: "image/png" }));
    expect((await pedir("/api/firma/logo", { token: flor.cookie, metodo: "POST", form: grande })).status).toBe(413);
    expect((await pedir("/api/firma", { token: flor.cookie, metodo: "PUT", cuerpo: { nombre: "x".repeat(81) } })).status).toBe(400);
    expect(media.objetos.size).toBe(0);
  });
});
