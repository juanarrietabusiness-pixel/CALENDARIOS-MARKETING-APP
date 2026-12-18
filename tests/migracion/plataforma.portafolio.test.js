import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cifrarMeta, descifrarMeta } from "../../worker/lib/meta.js";
import { conexionMeta } from "../../worker/lib/anuncios.js";
import { conexionEfectiva } from "../../worker/lib/plataforma.js";

// ============================================================
// Las redes de cada empresa por el PORTAFOLIO de la agencia (Fase 3 de docs/propuesta-calendario-para-empresas.md · 0091)
//
//   · Juan escoge de lo que ve SU conexión de Meta qué página, Instagram y cuenta publicitaria van a cada empresa.
//   · Llegan COPIADAS al espacio de la empresa: en la agencia no cambia ni una fila (se compara antes y después).
//   · La empresa sólo ve lo suyo: ni las de los clientes de la agencia ni las de otra empresa.
//   · Con la conexión delegada, nada lista /me (Meta no recibe ni una llamada) ni revoca el permiso de la agencia.
// ============================================================

const JUAN = "u-juan";
const OTRA = "u-otra";
const SECRETO = "secreto-de-la-app-de-meta";
let db;
let env;
let llamadasMeta;
const fetchOriginal = globalThis.fetch;

// Lo que ve la conexión de Meta de la agencia: la página de un cliente suyo (con cliente asignado), la de la
// floristería (compartida por el portafolio) con su Instagram, y dos cuentas publicitarias.
const PAGINA_AGENCIA = "111";
const PAGINA_FLOR = "222";
const IG_FLOR = "17840000000000222";

beforeEach(async () => {
  db = d1EnMemoria();
  llamadasMeta = [];
  // Cualquier llamada a Meta queda apuntada y falla: en esta prueba no debe hacerse ninguna.
  globalThis.fetch = async (url, init) => {
    llamadasMeta.push(`${init?.method ?? "GET"} ${String(url)}`);
    throw new Error(`Llamada inesperada a ${url}`);
  };
  env = {
    DB: db, META_APP_ID: "app", META_APP_SECRET: SECRETO,
    ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) },
  };
  const s = db.sqlite;
  for (const [id, email] of [[JUAN, "juan@agencia.com"], [OTRA, "otra@empresa.com"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
  }
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(JUAN, JUAN, "admin", "Juan", "#1E90FF", "2025-01-01T00:00:00.000Z");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,?,?,?,?)").run(OTRA, OTRA, "admin", "Otra", "#654321", "2026-06-01T00:00:00.000Z");
  s.exec(readFileSync(new URL("../../migraciones/d1/0089_plataforma.sql", import.meta.url), "utf8").replace(/^alter table.*$/gm, ""));
  for (const [token, user] of [["t-juan", JUAN], ["t-otra", OTRA]]) {
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(token), user, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }

  // La agencia, como está hoy en producción: su Meta conectado y un cliente con su página y su cuenta publicitaria.
  const agencia = crearAcceso(db, JUAN);
  const t = "2026-12-01T00:00:00.000Z";
  await agencia.guardar("clients", { id: "c-baby", name: "Baby Caleb", created_at: t, updated_at: t });
  await agencia.guardar("integracion_meta", {
    id: JUAN, usuario_meta: "999", nombre: "Juan", token_cifrado: await cifrarMeta(env, "token-de-juan"), expira: null,
    origen: "https://calendario.test", conectado_por: JUAN, permisos: JSON.stringify(["ads_read", "ads_management", "pages_show_list"]),
    created_at: t, updated_at: t,
  });
  const cuenta = (red, externo, nombre, pagina, tokenPagina, client = null) => ({
    id: `${JUAN}:${red}:${externo}`, red, externo_id: externo, nombre, usuario: red === "instagram" ? "floristeria" : "", avatar: "",
    pagina_id: pagina, token_cifrado: tokenPagina, client_id: client, datos: "{}", created_at: t, updated_at: t,
  });
  await agencia.guardar("cuentas_sociales", cuenta("facebook", PAGINA_AGENCIA, "Baby Caleb", PAGINA_AGENCIA, await cifrarMeta(env, "pagina-baby"), "c-baby"));
  await agencia.guardar("cuentas_sociales", cuenta("facebook", PAGINA_FLOR, "Floristería", PAGINA_FLOR, await cifrarMeta(env, "pagina-flor")));
  await agencia.guardar("cuentas_sociales", cuenta("instagram", IG_FLOR, "Floristería", PAGINA_FLOR, await cifrarMeta(env, "pagina-flor")));
  await agencia.guardarVarios("cuentas_anuncios", [
    { id: `${JUAN}:act_1`, externo_id: "act_1", nombre: "Baby Caleb Ads", moneda: "USD", client_id: "c-baby", created_at: t, updated_at: t },
    { id: `${JUAN}:act_2`, externo_id: "act_2", nombre: "Floristería Ads", moneda: "USD", client_id: null, created_at: t, updated_at: t },
  ]);
});

afterEach(() => { globalThis.fetch = fetchOriginal; });

const pedir = (ruta, { token = "t-juan", metodo = "GET", cuerpo } = {}) =>
  worker.fetch(new Request(`https://calendarios.test${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Cookie: `${COOKIE}=${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }), env);

/** Da un alta y la acepta. → { id, cookie } del espacio nuevo. */
async function empresaNueva(empresa, email) {
  const { testigo } = await (await pedir("/api/plataforma/altas", { metodo: "POST", cuerpo: { empresa, credito: 10 } })).json();
  const r = await pedir(`/api/invitacion/${testigo}`, { token: null, metodo: "POST", cuerpo: { email, password: "una-clave-larga-1", nombre: empresa } });
  const { usuario } = await r.json();
  return { id: usuario.ownerId, cookie: r.headers.get("Set-Cookie").match(new RegExp(`${COOKIE}=([^;]+)`))[1] };
}

/** Todo lo de Meta de un espacio, tal cual está en D1 (para comparar antes y después). */
const fotoMeta = (owner) => ({
  meta: db.sqlite.prepare("select * from integracion_meta where owner_id = ? order by id").all(owner),
  redes: db.sqlite.prepare("select * from cuentas_sociales where owner_id = ? order by id").all(owner),
  anuncios: db.sqlite.prepare("select * from cuentas_anuncios where owner_id = ? order by id").all(owner),
});

const ASIGNAR = { redes: [`facebook:${PAGINA_FLOR}`, `instagram:${IG_FLOR}`], anuncios: ["act_2"] };

describe("las redes de una empresa por el portafolio", () => {
  it("Juan ve lo de su Meta, asigna; la empresa recibe COPIAS y la agencia queda idéntica", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const antes = fotoMeta(JUAN);

    const lista = await (await pedir(`/api/plataforma/espacios/${flor.id}/redes`)).json();
    expect(lista).toMatchObject({ conectada: true, propia: false, delegada: false });
    expect(lista.redes.map((r) => r.clave).sort()).toEqual([`facebook:${PAGINA_AGENCIA}`, `facebook:${PAGINA_FLOR}`, `instagram:${IG_FLOR}`].sort());
    expect(lista.anuncios.map((a) => a.clave)).toEqual(["act_1", "act_2"]);
    expect(JSON.stringify(lista)).not.toMatch(/token|cifrad/i);
    // Juan ve a qué cliente SUYO va cada una, para no darla sin querer.
    expect(lista.redes.find((x) => x.clave === `facebook:${PAGINA_AGENCIA}`).cliente).toBe("Baby Caleb");
    expect(lista.anuncios.find((x) => x.clave === "act_1").cliente).toBe("Baby Caleb");
    expect(lista.redes.find((x) => x.clave === `facebook:${PAGINA_FLOR}`).cliente).toBeNull();

    const r = await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: ASIGNAR });
    expect(r.status).toBe(200);
    const hecho = await r.json();
    expect(hecho.delegada).toBe(true);
    expect(hecho.redes.filter((x) => x.enEsta).map((x) => x.clave).sort()).toEqual(ASIGNAR.redes.sort());

    // La agencia: ni una fila distinta.
    expect(fotoMeta(JUAN)).toEqual(antes);

    // La empresa: su conexión delegada SIN token de persona, y las copias con el token de la página.
    const suyo = fotoMeta(flor.id);
    expect(suyo.meta).toHaveLength(1);
    expect(suyo.meta[0]).toMatchObject({ delegada_de: JUAN, token_cifrado: "", nombre: "Portafolio de la agencia" });
    expect(suyo.redes.map((c) => `${c.red}:${c.externo_id}`).sort()).toEqual(ASIGNAR.redes.sort());
    for (const c of suyo.redes) expect(await descifrarMeta(env, c.token_cifrado)).toBe("pagina-flor");
    expect(suyo.anuncios.map((c) => c.externo_id)).toEqual(["act_2"]);

    // Lo que ve la empresa en su pantalla: lo suyo y nada más.
    const estado = await (await pedir("/api/redes/estado", { token: flor.cookie })).json();
    expect(estado.meta).toMatchObject({ conectado: true, delegada: true });
    expect(estado.cuentas.map((c) => c.externoId).sort()).toEqual([IG_FLOR, PAGINA_FLOR].sort());
    const anuncios = await (await pedir("/api/anuncios/estado", { token: flor.cookie })).json();
    expect(anuncios).toMatchObject({ conectado: true, delegada: true, puedeConceder: false });
    expect(anuncios.cuentas.map((c) => c.externoId)).toEqual(["act_2"]);

    // Los anuncios usan el token de la agencia pedido en el momento; la empresa no lo tiene guardado.
    const conexion = await conexionMeta(env, crearAcceso(db, flor.id));
    expect(conexion.delegada).toBe(true);
    expect(await conexion.token()).toBe("token-de-juan");

    const rastro = (await (await pedir("/api/plataforma/registro")).json()).map((x) => x.accion);
    expect(rastro).toContain("redes");
    expect(llamadasMeta).toEqual([]);
  });

  it("la empresa no puede releer /me (traería todo lo de la agencia) ni revocar el permiso de la agencia", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: ASIGNAR });
    const antes = fotoMeta(JUAN);

    expect((await pedir("/api/redes/meta/sincronizar", { token: flor.cookie, metodo: "POST" })).status).toBe(409);
    expect((await pedir("/api/anuncios/cuentas/sincronizar", { token: flor.cookie, metodo: "POST" })).status).toBe(409);
    expect(fotoMeta(flor.id).redes).toHaveLength(2);

    // Desconectar desde la empresa: se va SU conexión y sus copias, sin tocar Meta ni la agencia.
    expect((await pedir("/api/redes/meta/desconectar", { token: flor.cookie, metodo: "POST" })).status).toBe(200);
    expect(fotoMeta(flor.id)).toEqual({ meta: [], redes: [], anuncios: [] });
    expect(fotoMeta(JUAN)).toEqual(antes);
    expect(llamadasMeta).toEqual([]);
  });

  it("una cuenta va a una sola empresa; la otra empresa no ve nada de la primera", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    const pan = await empresaNueva("Panadería", "pan@pan.com");
    await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: ASIGNAR });

    const r = await pedir(`/api/plataforma/espacios/${pan.id}/redes`, { metodo: "PUT", cuerpo: { redes: [`facebook:${PAGINA_FLOR}`], anuncios: [] } });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/ya está en Floristería/);
    expect(fotoMeta(pan.id)).toEqual({ meta: [], redes: [], anuncios: [] });

    const vista = await (await pedir(`/api/plataforma/espacios/${pan.id}/redes`)).json();
    expect(vista.redes.find((x) => x.clave === `facebook:${PAGINA_FLOR}`)).toMatchObject({ enEsta: false, enOtra: "Floristería" });

    const estadoPan = await (await pedir("/api/redes/estado", { token: pan.cookie })).json();
    expect(estadoPan.cuentas).toEqual([]);
    expect(estadoPan.meta.conectado).toBe(false);
  });

  it("quitar todo borra las copias y la conexión delegada; conservar una guarda su cliente", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: ASIGNAR });
    const suya = crearAcceso(db, flor.id);
    const t = "2026-12-02T00:00:00.000Z";
    await suya.guardar("clients", { id: "c-flor", name: "Floristería", created_at: t, updated_at: t });
    await suya.actualizar("cuentas_sociales", { id: `${flor.id}:facebook:${PAGINA_FLOR}` }, { client_id: "c-flor" });

    // Guardar otra vez (renueva el token copiado) sin el Instagram: la página conserva su cliente.
    await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: { redes: [`facebook:${PAGINA_FLOR}`], anuncios: ["act_2"] } });
    const despues = fotoMeta(flor.id);
    expect(despues.redes.map((c) => [c.red, c.client_id])).toEqual([["facebook", "c-flor"]]);

    const antes = fotoMeta(JUAN);
    await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: { redes: [], anuncios: [] } });
    expect(fotoMeta(flor.id)).toEqual({ meta: [], redes: [], anuncios: [] });
    expect(fotoMeta(JUAN)).toEqual(antes);
  });

  it("límites: la agencia no se asigna a sí misma, ni cuentas que su Meta no ve; una empresa con Meta propio se respeta; otra persona, 404", async () => {
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    expect((await pedir(`/api/plataforma/espacios/${JUAN}/redes`, { metodo: "PUT", cuerpo: ASIGNAR })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: { redes: ["facebook:333"], anuncios: [] } })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { metodo: "PUT", cuerpo: { redes: [], anuncios: ["act_9"] } })).status).toBe(400);
    expect((await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { token: "t-otra" })).status).toBe(404);
    expect((await pedir(`/api/plataforma/espacios/${flor.id}/redes`, { token: flor.cookie, metodo: "PUT", cuerpo: ASIGNAR })).status).toBe(404);
    expect(fotoMeta(flor.id)).toEqual({ meta: [], redes: [], anuncios: [] });

    // OTRA conectó su propio Meta: no se le pisa.
    const t = "2026-12-02T00:00:00.000Z";
    await crearAcceso(db, OTRA).guardar("integracion_meta", { id: OTRA, token_cifrado: await cifrarMeta(env, "token-de-otra"), created_at: t, updated_at: t });
    const r = await pedir(`/api/plataforma/espacios/${OTRA}/redes`, { metodo: "PUT", cuerpo: ASIGNAR });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/su propio Meta/);
    expect((await (await pedir(`/api/plataforma/espacios/${OTRA}/redes`)).json()).propia).toBe(true);
  });

  it("una conexión delegada a un espacio que NO lleva la plataforma no da ningún token", async () => {
    // Si alguien escribiera a mano `delegada_de` apuntando a otro espacio, no saldría su token.
    const t = "2026-12-02T00:00:00.000Z";
    await crearAcceso(db, OTRA).guardar("integracion_meta", { id: OTRA, token_cifrado: await cifrarMeta(env, "token-de-otra"), created_at: t, updated_at: t });
    const flor = await empresaNueva("Floristería", "flor@flor.com");
    await crearAcceso(db, flor.id).guardar("integracion_meta", { id: flor.id, token_cifrado: "", delegada_de: OTRA, created_at: t, updated_at: t });
    expect(await conexionEfectiva(db, fotoMeta(flor.id).meta[0])).toBeNull();
    await expect(conexionMeta(env, crearAcceso(db, flor.id))).rejects.toThrow(/agencia no está activa/);
    // Y una fila sin delegación es ella misma.
    const propia = fotoMeta(OTRA).meta[0];
    expect(await conexionEfectiva(db, propia)).toEqual(propia);
  });
});
