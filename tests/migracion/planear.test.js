import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";
import { mesesDelRango, esDia } from "../../worker/lib/planear.js";

// ============================================================
// «Planear mi semana / mi mes» (entrega 4 de docs/auditoria-plataforma-2026-12.md): la ruta de la pantalla y las
// herramientas del conector ponen lo MISMO, en el rango pedido, y a la agencia no le cambia nada.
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


const CLIENTE = "c0ffee00-0000-4000-8000-0000000000c4";
const planear = (token, cuerpo) => pedir(`/api/planear/${CLIENTE}`, { token, metodo: "POST", cuerpo });
const calendarios = () => db.sqlite.prepare("select * from calendars where client_id = ? order by year, month").all(CLIENTE).map((c) => ({ ...c, posts: JSON.parse(c.days).flatMap((d) => d.posts.map((p) => ({ ...p, fecha: d.date }))) }));
const texto = (r) => (typeof r === "string" ? r : r?.texto ?? r?.content?.map((c) => c.text ?? "").join("\n") ?? "");
const mcpDe = (id, empresa = null) => crearHerramientasMCP({ env, acceso: crearAcceso(db, id), usuario: { id, nombre: "Memo", rol: "admin", ownerId: id, ...(empresa ? { empresa } : {}) } });

it("un rango que parte dos meses, en trozos; una fecha que no existe no vale", () => {
  expect(mesesDelRango("2030-12-28", "2031-01-05")).toEqual([
    { year: 2030, month: 11, desde: "2030-12-28", hasta: "" }, { year: 2031, month: 0, desde: "2031-01-01", hasta: "2031-01-05" },
  ]);
  expect(esDia("2030-02-30")).toBe(false);
});

describe("una empresa planea", () => {
  let token;
  let id;
  beforeEach(async () => {
    ({ cookie: token, id } = await empresaNueva("Tacos El Güero", "memo@prueba.local"));
    await pedir(`/api/clientes/${CLIENTE}`, { token, metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
  });

  it("empieza con un plan mezclado; simular no escribe nada y lo que se ve es lo que se pone", async () => {
    const b = await (await pedir(`/api/planear/${CLIENTE}`, { token })).json();
    expect(b).toMatchObject({ conPlan: false, porSemana: 5, video: "ugc", cobros: [] });
    // Lunes 30-dic-2030 a domingo 5-ene-2031.
    const cuerpo = { desde: "2030-12-30", hasta: "2031-01-05", porSemana: 5, video: "codigo", cobros: [], propias: [{ nombre: "Aniversario", fecha: "2031-01-04" }] };
    const s = await (await planear(token, { ...cuerpo, simular: true })).json();
    expect(s.piezas.map((p) => p.fecha)).toEqual(["2030-12-30", "2030-12-31", "2031-01-01", "2031-01-02", "2031-01-03", "2031-01-04"]);
    expect(s.piezas.find((p) => p.format === "reel").como).toBe("codigo");
    expect(s.piezas.every((p) => p.hora && !p.pauta)).toBe(true); // sin cuenta publicitaria nada va a pauta
    expect(s.fechas.find((f) => f.nombre === "Aniversario")).toMatchObject({ vende: true, propia: true });
    expect(calendarios()).toEqual([]);

    const quitada = s.piezas[1].clave;
    const r = await planear(token, { ...cuerpo, quitar: [quitada], oferta: "2x1 los martes" });
    expect(await r.json()).toMatchObject({ puestas: 5, primero: "2030-12-30" });
    const cals = calendarios();
    expect(cals.map((c) => [c.year, c.month, c.posts.length])).toEqual([[2030, 11, 1], [2031, 0, 4]]);
    expect(cals[0].offers).toBe("2x1 los martes (del 30 al 5)");
    // Cada pieza sale con su estilo (el de fábrica, mientras no escoja) y cómo se hace.
    expect(cals[0].posts[0].produccion).toEqual({ como: "codigo", estiloId: "ef-texto-con-voz" });
    const c = db.sqlite.prepare("select * from clients where id = ?").get(CLIENTE);
    expect(JSON.parse(c.fechas_especiales).propias).toHaveLength(1);
    expect(JSON.parse(c.plan_semanal).dias[1][0]).toMatchObject({ format: "reel", como: "codigo", hora: "18:00" });
    // Otra vez no duplica.
    expect((await (await planear(token, cuerpo)).json()).puestas).toBe(1);
  });

  it("dice qué falta, y otra empresa no puede planear lo suyo", async () => {
    expect((await planear(token, { desde: "x", hasta: "2031-01-05" })).status).toBe(400);
    expect((await planear(token, { desde: "2020-01-01", hasta: "2020-01-05" })).status).toBe(400);
    expect((await planear(token, { desde: "2031-01-01", hasta: "2031-06-05" })).status).toBe(400);
    const otra = await empresaNueva("Otra", "otra@prueba.local");
    expect((await planear(otra.cookie, { desde: "2030-12-30", hasta: "2031-01-05" })).status).toBe(404);
    expect((await pedir(`/api/planear/${CLIENTE}`, { token: otra.cookie })).status).toBe(404);
    expect(calendarios()).toEqual([]);
  });

  it("antes de planear dice lo que ya se sabe y pregunta sólo lo que falta; lo contestado se guarda", async () => {
    const h = mcpDe(id, { nombre: "Tacos", modo: "negocio" });
    const antes = texto(await h.llamar("plan_semanal", { cliente: "Tacos" }));
    expect(antes).toContain("PREGUNTA SÓLO ESTO");
    expect(antes).toContain("¿Te grabas tú");
    expect(antes).toContain("¿Tratas a tus clientes de tú o de usted?");
    const tras = texto(await h.llamar("plan_semanal", { cliente: "Tacos", respuestas: { objetivo: "ventas", se_graba: "no", trato: "usted", ritmo: "semana", otra: "x" } }));
    expect(tras).toContain("Guardado en lo esencial de");
    expect(tras).toContain("YA SE SABE");
    expect(tras).toContain("Objetivo: vender");
    expect(tras).toContain("Trato: de usted");
    expect(tras).not.toContain("¿Te grabas tú");
    expect(tras).toContain("¿Hay algo especial en estos días");
    const fila = db.sqlite.prepare("select esencial from clients where id = ?").get(CLIENTE);
    expect(JSON.parse(fila.esencial)).toMatchObject({ objetivo: "ventas", seGraba: "no", trato: "usted", ritmo: "semana" });
    const pauta = db.sqlite.prepare("select texto from cerebro_notas where client_id = ? and fuente = 'esencial'").get(CLIENTE);
    expect(pauta.texto).toContain("TRATO: de USTED");
    expect(pauta.texto).toContain("PLANEAR: una semana a la vez");
  });

  it("su Claude ve y cambia el plan y las fechas, y prepara sólo una semana", async () => {
    const h = mcpDe(id, { nombre: "Tacos", modo: "negocio" });
    expect(texto(await h.llamar("plan_semanal", { cliente: "Tacos" }))).toContain("el de inicio");
    expect(texto(await h.llamar("plan_semanal", { cliente: "Tacos", por_semana: 3, video: "ia", hora: "09:00" }))).toContain("escenas con IA");
    const domingo = texto(await h.llamar("plan_semanal", { cliente: "Tacos", dias: { domingo: [{ formato: "historia", tipo: "humano" }] } }));
    expect(domingo).toMatch(/domingo: .*istoria/i);
    expect(domingo).toMatch(/lunes: reel/);
    const f = texto(await h.llamar("fechas_del_negocio", { cliente: "Tacos", mes: "2031-02", dias_de_pago: [15, 31], guardar: [{ nombre: "Feria", desde: "2031-02-10", hasta: "2031-02-12" }] }));
    expect(f).toContain("Empieza: Feria");
    expect(f).toContain("el 15 y último del mes");
    const p = texto(await h.llamar("preparar_mes", { cliente: "Tacos", desde: "2031-01-27", hasta: "2031-02-02" }));
    expect(p).toContain("Puse 4 publicaciones");
    expect(calendarios().map((c) => c.posts.length)).toEqual([3, 1]);
    const ver = texto(await h.llamar("ver_calendario", { cliente: "Tacos", mes: "2031-01" }));
    expect(ver).toContain("escenas con IA · estilo ef-producto-en-uso");
    const post = calendarios()[0].posts.find((x) => x.format === "reel");
    await h.llamar("editar_publicacion", { publicacion_id: post.id, produccion: "ugc", estilo: "" });
    expect(calendarios()[0].posts.find((x) => x.id === post.id)).toMatchObject({ rostro: true, produccion: { como: "ugc" } });
  });

  it("los estilos de fábrica: el manual usa el suyo, y al escogerlo pasa a ser de la marca", async () => {
    const h = mcpDe(id, { nombre: "Tacos", modo: "negocio" });
    env.PUBLICAR_SECRETO ??= "x";
    expect(texto(await h.llamar("manual_de_pieza", { cliente: "Tacos", pieza: "carrusel" }))).toContain("«Paso a paso»");
    const r = await (await pedir(`/api/marca/${CLIENTE}/estilos`, { token, metodo: "PUT", cuerpo: { fabrica: ["ef-errores-comunes", "ef-oferta-fuerte"] } })).json();
    expect(r.fabrica.sort()).toEqual(["ef-errores-comunes", "ef-oferta-fuerte"]);
    expect(texto(await h.llamar("manual_de_pieza", { cliente: "Tacos", pieza: "carrusel" }))).toContain("«Errores comunes»");
    expect(texto(await h.llamar("guardar_estilo", { cliente: "Tacos", estilo: { fabrica: "ef-probe-varios" } }))).toContain("Probé varios");
  });
});

// ---- Contenido para pauta (entrega 5 de docs/propuesta-empresas-contenido-fiel.md) ----
describe("la campaña de un producto", () => {
  const campana = (token, c) => planear(token, { campana: c });

  it("una empresa: tres piezas «Va a pauta» en días libres, con su guía; simular no escribe y otra vez no pisa", async () => {
    const { cookie: token } = await empresaNueva("Tacos El Güero", "memo@prueba.local");
    await pedir(`/api/clientes/${CLIENTE}`, { token, metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
    expect((await (await pedir(`/api/planear/${CLIENTE}`, { token })).json()).anuncios).toBe(true);
    expect((await campana(token, { producto: "  " })).status).toBe(409);

    const s = await (await campana(token, { producto: "Taco de birria", video: "codigo", simular: true })).json();
    expect(s.piezas.map((p) => [p.format, p.etapa, p.como])).toEqual([["reel", "presentacion", "codigo"], ["carrusel", "evaluacion", ""], ["post", "conversion", ""]]);
    expect(s.guia.length).toBeGreaterThan(5);
    expect(calendarios()).toEqual([]);

    const r = await (await campana(token, { producto: "Taco de birria", video: "codigo", oferta: "2x1 los martes" })).json();
    expect(r).toMatchObject({ puestas: 3, producto: "Taco de birria", primero: s.piezas[0].fecha });
    const posts = calendarios().flatMap((c) => c.posts);
    expect(posts.map((p) => p.pauta?.etapa)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(posts.every((p) => p.campana === "Taco de birria" && p.status === "pending" && p.idea === "" && !p.delPlan)).toBe(true);
    expect(posts[2].pilar).toBe("beneficios");
    expect(calendarios()[0].offers).toContain("2x1 los martes");
    // Pidió una campaña: queda dicho que paga anuncios, y desde ahí lo de venta del plan sale marcado.
    expect(JSON.parse(db.sqlite.prepare("select esencial from clients where id = ?").get(CLIENTE).esencial).pauta).toBe("si");

    // Otra campaña va en OTROS días libres: no pisa la primera.
    await campana(token, { producto: "Agua de horchata" });
    const todas = calendarios().flatMap((c) => c.posts);
    expect(todas).toHaveLength(6);
    expect(new Set(todas.map((p) => p.fecha)).size).toBe(6);
  });

  it("con los anuncios apagados no se ofrece ni se pone; otra empresa no llega", async () => {
    const { cookie: token, id } = await empresaNueva("Tacos El Güero", "memo@prueba.local");
    await pedir(`/api/clientes/${CLIENTE}`, { token, metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
    const otra = await empresaNueva("Otra", "otra@prueba.local");
    expect((await campana(otra.cookie, { producto: "Taco" })).status).toBe(404);
    expect((await pedir(`/api/plataforma/espacios/${id}/funciones`, { metodo: "PUT", cuerpo: { funciones: ["anuncios"], modelos: [] } })).status).toBe(200);
    expect((await (await pedir(`/api/planear/${CLIENTE}`, { token })).json()).anuncios).toBe(false);
    expect((await campana(token, { producto: "Taco" })).status).toBe(409);
    expect(calendarios()).toEqual([]);
  });

  it("quien dijo que NO paga anuncios no recibe nada marcado al planear; quien dijo que sí, sin cuenta conectada, sí", async () => {
    const { cookie: token } = await empresaNueva("Tacos El Güero", "memo@prueba.local");
    await pedir(`/api/clientes/${CLIENTE}`, { token, metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
    const cuerpo = { desde: "2031-03-01", hasta: "2031-03-31", porSemana: 7, video: "codigo", oferta: "2x1 los martes", simular: true };
    const esencial = (e) => pedir(`/api/clientes/${CLIENTE}/esencial`, { token, metodo: "PUT", cuerpo: { esencial: e } });
    await esencial({ pauta: "no" });
    expect((await (await planear(token, cuerpo)).json()).piezas.some((p) => p.pauta)).toBe(false);
    await esencial({ pauta: "si" });
    expect((await (await planear(token, cuerpo)).json()).piezas.some((p) => p.pauta)).toBe(true);
  });

  it("la agencia y su Claude: enseña sin poner, pone con poner: true y da la guía", async () => {
    await pedir(`/api/clientes/${CLIENTE}`, { metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
    const h = mcpDe(JUAN);
    const antes = texto(await h.llamar("campana_de_producto", { cliente: "Tacos", producto: "Taco de birria" }));
    expect(antes).toContain("así quedaría");
    expect(antes).toContain("PARA MONTARLA EN META");
    expect(calendarios()).toEqual([]);
    expect(texto(await h.llamar("campana_de_producto", { cliente: "Tacos", producto: "Taco de birria", poner: true }))).toContain("3 publicaciones puestas");
    expect(calendarios().flatMap((c) => c.posts).filter((p) => p.pauta)).toHaveLength(3);
    // La agencia no lleva «pauta» en lo esencial por pedir una campaña: siempre pudo pautar.
    expect(db.sqlite.prepare("select esencial from clients where id = ?").get(CLIENTE).esencial ?? "{}").not.toContain("pauta");
    // Y por la pantalla, igual.
    expect((await (await campana("t-juan", { producto: "Agua de horchata", simular: true })).json()).piezas).toHaveLength(3);
  });
});

it("la agencia: sin plan guardado sigue con su ritmo de siempre, sin estilos puestos de más", async () => {
  await pedir(`/api/clientes/${CLIENTE}`, { metodo: "PUT", cuerpo: { id: CLIENTE, name: "Tacos" } });
  const h = mcpDe(JUAN);
  await h.llamar("preparar_mes", { cliente: "Tacos", mes: "2031-03" });
  const { posts } = calendarios()[0];
  expect(posts.every((p) => p.format === "post" && !p.publishTime && !p.produccion)).toBe(true);
  expect(posts.some((p) => new Date(`${p.fecha}T12:00:00Z`).getUTCDay() === 0)).toBe(false);
  expect(texto(await h.llamar("manual_de_pieza", { cliente: "Tacos", pieza: "carrusel" }))).toContain("NO tiene estilo guardado");
});
