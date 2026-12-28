import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { rubroPendiente } from "../../worker/lib/rubro.js";
import {
  soloVirales, grupoDe, conGustos, aprender, limpiarPalabrasRubro, limpiarHashtagsRubro, losQueTocan, creditosPorVuelta,
  piezaDeHashtagMeta, piezaDeInstagramSC, leerPalabrasIA,
} from "../../src/lib/rubro.js";

// ============================================================
// «Lo mejor» por RUBRO (0103) contra una D1 de verdad, un Scrape Creators y un
// Meta de mentira que contestan como su documentación. NADA de esto se ha
// probado contra los servicios reales.
//
// Lo que importa, por orden:
//   1. Nace APAGADO y apagado no gasta: ni el cron lo mira.
//   2. Encendido, una vuelta es UNA palabra (rota) y como mucho un crédito por
//      búsqueda; no se repite hasta que pase su plazo (semana, quincena o mes).
//   3. Nunca se pasa del tope semanal del espacio.
//   4. Sólo entra lo destacado: lo que esconde sus cifras o no llega, fuera.
//   5. Instagram es gratis si Meta deja buscar por hashtag; si no, lo dice y va
//      por Scrape Creators.
//   6. «Lo tuyo» no sale si no se pide; «No me sirve» quita la pieza y se aprende.
// ============================================================

const DUENO = "u-jefe";
const TESTIGO = "testigo-rubro";
const DIA = 86_400_000;
const hace = (dias) => Math.floor((Date.now() - dias * DIA) / 1000);

let db;
let env;
let pedidosSC;
let pedidosMeta;
let metaSinPermiso;

const aweme = (id, vistas) => ({
  aweme_id: id, desc: `Video ${id}`, create_time: hace(3), author: { unique_id: "creadora", nickname: "Creadora" },
  statistics: { play_count: vistas, digg_count: Math.round(vistas / 20), comment_count: 10, share_count: 5 },
  video: { cover: { url_list: [`https://p16-sign-va.tiktokcdn.com/${id}.jpeg`] }, play_addr: { url_list: [`https://v16m.tiktokcdn.com/${id}.mp4`] }, duration: 20000 },
});
const anuncioSC = (id) => ({ ad_archive_id: id, page_name: "Marca de fuera", is_active: true, start_date: hace(40), collation_count: 2, snapshot: { body: { text: `Anuncio ${id}` }, images: [{ original_image_url: `https://scontent.fbcdn.net/${id}.jpg` }] } });
const reelSC = (codigo, likes) => ({ shortcode: codigo, url: `https://www.instagram.com/reel/${codigo}/`, caption: `Reel ${codigo}`, is_video: true, product_type: "clips", ...(likes === null ? {} : { like_count: likes }), comment_count: 20, owner: { username: "otracuenta" }, thumbnail_src: `https://scontent.cdninstagram.com/${codigo}.jpg`, video_url: `https://scontent.cdninstagram.com/${codigo}.mp4`, taken_at: hace(5) });
const mediaMeta = (codigo, likes, tipo = "IMAGE") => ({ id: `m-${codigo}`, caption: `Post ${codigo}`, media_type: tipo, media_url: `https://scontent.cdninstagram.com/${codigo}.jpg`, permalink: `https://www.instagram.com/p/${codigo}/`, ...(likes === null ? {} : { like_count: likes }), comments_count: 10, timestamp: new Date(Date.now() - 4 * DIA).toISOString() });

async function sembrar() {
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(DUENO, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(DUENO, DUENO, "admin", "Juan", "#1E90FF");
  s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
    .run(await sha256(TESTIGO), DUENO, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  s.prepare("insert into clients (id, owner_id, name, industry) values (?,?,?,?)").run("c1", DUENO, "Baby Caleb", "Tienda de bebés");
  s.prepare("insert into clients (id, owner_id, name, industry) values (?,?,?,?)").run("c2", DUENO, "Otra tienda", "Tienda de bebés");
}

const conInstagram = async () => {
  db.sqlite.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, token_cifrado) values (?,?,?,?,?,?)")
    .run("ig1", DUENO, "instagram", "IG1", "c1", await cifrarMeta(env, "token-de-meta"));
};

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`https://calendarios.test${ruta}`, {
  ...opciones, headers: { Cookie: `${COOKIE}=${TESTIGO}`, "Content-Type": "application/json" },
  body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
}), env, { waitUntil() {} });
const leer = async (ruta) => (await pedir(ruta)).json();
const creditos = () => db.sqlite.prepare("select fuente, ruta from creditos_sc order by ruta").all();
const encender = async (cliente = "c1", extra = {}) => {
  const r = await pedir(`/api/lo-mejor/rubro/${cliente}`, { method: "PUT", body: { palabras: ["cuna para bebé", "baby shower ideas"], hashtags: ["babyshower", "maternidad", "bebes"], activo: true, ...extra } });
  expect(r.status).toBe(200);
  return r.json();
};

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, SCRAPECREATORS_API_KEY: "sc-llave", META_APP_ID: "app", META_APP_SECRET: "secreto-de-meta-para-cifrar" };
  pedidosSC = [];
  pedidosMeta = [];
  metaSinPermiso = false;
  vi.stubGlobal("fetch", vi.fn(async (entrada) => {
    const u = new URL(String(entrada));
    if (u.hostname === "api.scrapecreators.com") {
      pedidosSC.push({ ruta: u.pathname, params: Object.fromEntries(u.searchParams) });
      if (u.pathname === "/v1/tiktok/search/keyword") {
        return Response.json({ success: true, search_item_list: [{ aweme_info: aweme("7600000000000000001", 2_400_000) }, { aweme_info: aweme("7600000000000000002", 60_000) }, { aweme_info: aweme("7600000000000000003", 900) }] });
      }
      if (u.pathname === "/v1/facebook/adLibrary/search/ads") return Response.json({ success: true, searchResults: [anuncioSC("9001"), anuncioSC("9002")], credits_remaining: 80 });
      if (u.pathname === "/v2/instagram/reels/search") return Response.json({ success: true, reels: [reelSC("REELVIRAL1", 48_000), reelSC("REELFLOJO2", 40), reelSC("REELOCULTO", null)] });
      return new Response("no", { status: 404 });
    }
    if (u.hostname === "graph.facebook.com") {
      pedidosMeta.push({ ruta: u.pathname.replace(/^\/v[\d.]+/, ""), params: Object.fromEntries(u.searchParams) });
      if (metaSinPermiso) return Response.json({ error: { message: "(#10) This endpoint requires the 'Instagram Public Content Access' feature", code: 10, type: "OAuthException" } }, { status: 400 });
      if (u.pathname.endsWith("/ig_hashtag_search")) return Response.json({ data: [{ id: `H-${u.searchParams.get("q")}` }] });
      if (u.pathname.endsWith("/top_media")) {
        return Response.json({ data: [mediaMeta("POSTVIRAL1", 9000), mediaMeta("POSTMEDIO2", 700, "CAROUSEL_ALBUM"), mediaMeta("POSTFLOJO3", 12), mediaMeta("POSTOCULTO", null)] });
      }
      return Response.json({ data: [] });
    }
    throw new Error(`fetch inesperado a ${u}`);
  }));
  await sembrar();
});

afterEach(() => vi.unstubAllGlobals());

describe("lo puro del rubro", () => {
  it("las palabras y los hashtags se limpian, sin repetir y con tope", () => {
    expect(limpiarPalabrasRubro(["  Cuna para bebé ", "#babyshower", "x", "cuna PARA bebé"])).toEqual(["Cuna para bebé", "babyshower"]);
    expect(limpiarHashtagsRubro(["#Baby Shower", "baby-shower", "maternidad", "m"])).toEqual(["babyshower", "maternidad"]);
    expect(losQueTocan(["a", "b", "c"], 2, 2)).toEqual(["c", "a"]);
    expect(losQueTocan([], 3, 2)).toEqual([]);
  });

  it("la vara: sin cifra o por debajo del mínimo no entra, y sólo el tramo de arriba", () => {
    const piezas = [9000, 700, 12, null, 5000, 301].map((n, i) => ({ id: i, interacciones: n }));
    expect(soloVirales(piezas, { minimo: 300 }).map((p) => p.interacciones)).toEqual([9000, 5000, 700]);
    // De 50, el 20 % de arriba: diez.
    const muchas = Array.from({ length: 50 }, (_, i) => ({ id: i, interacciones: 1000 + i }));
    expect(soloVirales(muchas, { minimo: 300 })).toHaveLength(10);
    expect(soloVirales([{ interacciones: 10 }], { minimo: 300 })).toEqual([]);
  });

  it("Instagram se lee igual venga de Meta o de Scrape Creators, y los me gusta ocultos quedan sin cifra", () => {
    expect(piezaDeHashtagMeta(mediaMeta("ABCDE12", 500), "#BabyShower")).toMatchObject({ id: "ABCDE12", red: "instagram", formato: "imagen", interacciones: 510, palabra: "#babyshower", origen: "meta", usuario: "" });
    expect(piezaDeHashtagMeta(mediaMeta("ABCDE12", null)).interacciones).toBeNull();
    expect(piezaDeHashtagMeta({ id: "x", permalink: "https://ejemplo.com/p/ABCDE12/" })).toBeNull();
    expect(piezaDeInstagramSC(reelSC("REEL12345", 100), "cuna")).toMatchObject({ id: "REEL12345", formato: "reel", usuario: "otracuenta", interacciones: 120, origen: "sc" });
  });

  it("los grupos de la pantalla salen de lo que se va a hacer con la pieza", () => {
    expect(grupoDe({ fuente: "anuncio", formato: "video" })).toBe("anuncios");
    expect(grupoDe({ fuente: "tendencia", formato: "imagen" })).toBe("imagenes");
    expect(grupoDe({ fuente: "inspiracion", formato: "carrusel" })).toBe("carruseles");
    expect(grupoDe({ fuente: "tendencia", formato: "video", tipo: "ugc" })).toBe("ugc");
    expect(grupoDe({ fuente: "tendencia", formato: "video", tipo: "video", persona: true })).toBe("ugc");
    expect(grupoDe({ fuente: "tendencia", formato: "video", tipo: "motion" })).toBe("codigo");
    // Un video sin clasificar todavía sólo sale en «Todo».
    expect(grupoDe({ fuente: "tendencia", formato: "video", tipo: "" })).toBe("");
  });

  it("lo aprendido sube lo que se recrea, baja lo descartado y saca una cuenta descartada tres veces", () => {
    let g = aprender({}, { tipo: "ugc", cuenta: "@pesada" }, -1);
    g = aprender(g, { tipo: "ugc", cuenta: "@pesada" }, -1);
    expect(g).toEqual({ tipos: { ugc: -2 }, cuentas: { "@pesada": -2 } });
    // Recrear no hace buena la cuenta entera: sólo el tipo.
    expect(aprender({}, { tipo: "motion", cuenta: "@buena" }, 1)).toEqual({ tipos: { motion: 1 }, cuentas: {} });
    const piezas = [
      { clave: "a", tipo: "ugc", cuenta: "@x", clientes: ["c1"], percentil: 90 },
      { clave: "b", tipo: "motion", cuenta: "@y", clientes: ["c1"], percentil: 80 },
      { clave: "c", tipo: "motion", cuenta: "@fuera", clientes: ["c1"], percentil: 99 },
    ];
    const gustos = new Map([["c1", { tipos: { ugc: -2, motion: 1 }, cuentas: { "@fuera": -3 } }]]);
    expect(conGustos(piezas, gustos, "semana").map((p) => p.clave)).toEqual(["b", "a"]);
    expect(conGustos(piezas, new Map(), "semana")).toBe(piezas);
  });

  it("los créditos de una vuelta: Instagram no cuesta mientras Meta deje, y la IA se lee con cuidado", () => {
    expect(creditosPorVuelta({ tiktok: true, anuncios: true, instagram: true }, "si")).toBe(2);
    // Sin probar todavía, se cuenta lo peor: así el tope no se pasa.
    expect(creditosPorVuelta({ tiktok: true, anuncios: true, instagram: true }, "")).toBe(3);
    expect(creditosPorVuelta({ tiktok: true, anuncios: true, instagram: true }, "no: sin permiso")).toBe(3);
    expect(creditosPorVuelta({ tiktok: false, anuncios: true, instagram: false }, "")).toBe(1);
    expect(leerPalabrasIA('Claro:\n{"palabras":["cuna para bebé","#moisés"],"hashtags":["#babyshower"]}')).toEqual({ palabras: ["cuna para bebé", "moisés"], hashtags: ["babyshower"] });
    expect(leerPalabrasIA("no sé")).toBeNull();
  });
});

describe("el rubro de un cliente", () => {
  it("nace apagado, apagado no gasta, y no se enciende sin palabras", async () => {
    const r = await leer("/api/lo-mejor/rubro/c1");
    expect(r).toMatchObject({ activo: false, palabras: [], cadaEfectivo: "mes", general: "mes", tiktok: true, anuncios: true, instagram: true });
    expect(await rubroPendiente(env)).toBe(0);
    expect(pedidosSC).toHaveLength(0);
    const sin = await pedir("/api/lo-mejor/rubro/c1", { method: "PUT", body: { activo: true } });
    expect(sin.status).toBe(409);
    expect((await leer("/api/lo-mejor/rubro/c1")).activo).toBe(false);
    // Las palabras solas no lo encienden.
    await pedir("/api/lo-mejor/rubro/c1", { method: "PUT", body: { palabras: ["cuna para bebé"] } });
    expect(await rubroPendiente(env)).toBe(0);
  });

  it("encendido, el cron hace UNA vuelta con la palabra que toca y no la repite hasta su plazo", async () => {
    const r = await encender();
    expect(r).toMatchObject({ activo: true, palabraQueToca: "cuna para bebé", creditosPorVuelta: 3 });
    expect(await rubroPendiente(env)).toBe(1);
    // Sin Instagram conectado, Instagram va por Scrape Creators: tres búsquedas, tres créditos automáticos.
    expect(pedidosSC.map((p) => p.ruta)).toEqual(["/v1/tiktok/search/keyword", "/v1/facebook/adLibrary/search/ads", "/v2/instagram/reels/search"]);
    expect(pedidosSC[0].params).toMatchObject({ query: "cuna para bebé", date_posted: "this-month", sort_by: "most-liked" });
    // Sin país: lo más creativo de donde sea.
    expect(pedidosSC[1].params).toMatchObject({ query: "cuna para bebé", country: "ALL", status: "ACTIVE", sort_by: "total_impressions" });
    expect(creditos().map((c) => c.fuente)).toEqual(["auto", "auto", "auto"]);
    // Sólo lo destacado: el TikTok de 900 vistas y los reels flojo y de cifras ocultas no entran.
    const filas = db.sqlite.prepare("select red, externo_id from rubro_piezas order by red, externo_id").all();
    expect(filas).toEqual([
      { red: "instagram", externo_id: "REELVIRAL1" },
      { red: "tiktok", externo_id: "7600000000000000001" }, { red: "tiktok", externo_id: "7600000000000000002" },
    ]);
    expect(db.sqlite.prepare("select count(*) n from lo_mejor_anuncios where filtro_id = 'rubro:c1'").get().n).toBe(2);

    const lm = await leer("/api/lo-mejor?ventana=semana");
    const tendencia = lm.piezas.filter((p) => p.fuente === "tendencia");
    expect(tendencia.map((p) => p.clave).sort()).toEqual(["ig:REELVIRAL1", "tt:7600000000000000001", "tt:7600000000000000002"]);
    expect(tendencia.find((p) => p.red === "tiktok").cifra.texto).toBe("2,4 M de vistas");
    expect(tendencia.find((p) => p.red === "instagram").cifra.texto).toBe("48 mil me gusta");
    expect(lm.piezas.filter((p) => p.fuente === "anuncio")).toHaveLength(2);
    expect((await leer("/api/lo-mejor?ventana=semana&grupo=anuncios")).piezas.every((p) => p.fuente === "anuncio")).toBe(true);

    // Ya buscado: hasta dentro de un mes no vuelve. La siguiente palabra es la otra.
    expect(await rubroPendiente(env)).toBe(0);
    expect(pedidosSC).toHaveLength(3);
    expect((await leer("/api/lo-mejor/rubro/c1")).palabraQueToca).toBe("baby shower ideas");
    db.sqlite.prepare("update rubro_ajustes set leido_at = ?").run(new Date(Date.now() - 20 * DIA).toJSON());
    expect(await rubroPendiente(env)).toBe(0);
    // Con su propio ritmo (cada 15 días) sí toca.
    await pedir("/api/lo-mejor/rubro/c1", { method: "PUT", body: { cada: "quincena" } });
    expect(await rubroPendiente(env)).toBe(1);
    expect(pedidosSC[3].params.query).toBe("baby shower ideas");
  });

  it("la misma palabra de otro cliente del espacio esa semana no se paga otra vez", async () => {
    await encender("c1");
    await encender("c2");
    expect(await rubroPendiente(env)).toBe(1);
    expect(await rubroPendiente(env)).toBe(1);
    expect(pedidosSC).toHaveLength(3);
    expect(creditos()).toHaveLength(3);
    expect(db.sqlite.prepare("select count(*) n from rubro_piezas where client_id = 'c2'").get().n).toBe(3);
  });

  it("no se pasa del tope de la semana: si no cabe, el espacio espera al lunes sin gastar", async () => {
    await pedir("/api/lo-mejor/creditos", { method: "PUT", body: { tope: 2 } });
    await encender();
    expect(await rubroPendiente(env)).toBe(1);
    expect(pedidosSC).toHaveLength(0);
    expect(await rubroPendiente(env)).toBe(0);
    // Quitando una búsqueda ya cabe (y subir el tope lo destraba).
    await pedir("/api/lo-mejor/creditos", { method: "PUT", body: { tope: 3 } });
    expect(await rubroPendiente(env)).toBe(1);
    expect(pedidosSC).toHaveLength(3);
  });

  it("con Instagram conectado y permiso, los hashtags van por Meta: gratis y sólo lo destacado", async () => {
    await conInstagram();
    await encender();
    expect(await rubroPendiente(env)).toBe(1);
    expect(pedidosSC.map((p) => p.ruta)).toEqual(["/v1/tiktok/search/keyword", "/v1/facebook/adLibrary/search/ads"]);
    // Dos hashtags por vuelta, cada uno su búsqueda y su «lo más destacado».
    expect(pedidosMeta.map((p) => p.ruta)).toEqual(["/ig_hashtag_search", "/H-babyshower/top_media", "/ig_hashtag_search", "/H-maternidad/top_media"]);
    expect(pedidosMeta[0].params).toMatchObject({ user_id: "IG1", q: "babyshower" });
    const ig = db.sqlite.prepare("select externo_id, origen from rubro_piezas where red = 'instagram' order by externo_id").all();
    expect(ig).toEqual([{ externo_id: "POSTMEDIO2", origen: "meta" }, { externo_id: "POSTVIRAL1", origen: "meta" }]);
    expect((await leer("/api/lo-mejor/rubro/c1")).hashtagsMeta).toBe("si");
    expect((await leer("/api/lo-mejor?ventana=semana&grupo=carruseles")).piezas.map((p) => p.clave)).toEqual(["ig:POSTMEDIO2"]);
  });

  it("si Meta no da el permiso, se dice, no se insiste y va por Scrape Creators", async () => {
    await conInstagram();
    metaSinPermiso = true;
    await encender();
    const prueba = await (await pedir("/api/lo-mejor/rubro/c1/hashtags", { method: "POST", body: {} })).json();
    expect(prueba.ok).toBe(false);
    expect(prueba.mensaje).toMatch(/Instagram Public Content Access/);
    const r = await leer("/api/lo-mejor/rubro/c1");
    expect(r.hashtagsMeta).toMatch(/^no:/);
    expect(r.creditosPorVuelta).toBe(3);
    pedidosMeta.length = 0;
    const x = await (await pedir("/api/lo-mejor/rubro/c1/traer", { method: "POST", body: { solo: "instagram" } })).json();
    expect(pedidosMeta).toHaveLength(0);
    expect(x.instagram).toMatchObject({ por: "sc", guardadas: 1 });
    expect(x.creditos).toBe(1);
    expect(creditos()).toEqual([{ fuente: "manual", ruta: "/v2/instagram/reels/search" }]);
    // «Traer más» de una sola cosa no adelanta la vuelta entera del cron.
    expect(db.sqlite.prepare("select leido_at from rubro_ajustes").get().leido_at).toBeNull();
  });

  it("«Lo tuyo» no sale si no se pide", async () => {
    await conInstagram();
    db.sqlite.prepare(`insert into metricas_publicacion (id, owner_id, client_id, cuenta_id, red, externo_id, tipo, publicada_at, interacciones, updated_at)
      values (?,?,?,?,?,?,?,?,?,?)`).run("m1", DUENO, "c1", "ig1", "instagram", "PROPIA1", "imagen", new Date(Date.now() - 2 * DIA).toJSON(), 500, new Date().toJSON());
    expect((await leer("/api/lo-mejor?ventana=semana")).piezas.some((p) => p.fuente === "propia")).toBe(false);
    expect((await leer("/api/lo-mejor?ventana=semana&fuente=propia")).piezas.map((p) => p.fuente)).toEqual(["propia"]);
  });

  it("«No me sirve» quita la pieza, se puede deshacer y el cliente aprende", async () => {
    await encender();
    await rubroPendiente(env);
    const clave = "tt:7600000000000000001";
    const r = await pedir("/api/lo-mejor/no-sirve", { method: "POST", body: { clave, clienteId: "c1" } });
    expect(await r.json()).toEqual({ oculta: true });
    expect((await leer("/api/lo-mejor?ventana=semana")).piezas.some((p) => p.clave === clave)).toBe(false);
    expect(JSON.parse(db.sqlite.prepare("select gustos from rubro_ajustes where id = 'c1'").get().gustos).cuentas).toEqual({ "@creadora": -1 });
    await pedir("/api/lo-mejor/no-sirve", { method: "POST", body: { clave, clienteId: "c1", deshacer: true } });
    expect((await leer("/api/lo-mejor?ventana=semana")).piezas.some((p) => p.clave === clave)).toBe(true);
    expect(JSON.parse(db.sqlite.prepare("select gustos from rubro_ajustes where id = 'c1'").get().gustos).cuentas).toEqual({});
  });
});
