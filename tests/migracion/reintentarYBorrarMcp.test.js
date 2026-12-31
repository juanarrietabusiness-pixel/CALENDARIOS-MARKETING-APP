import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";
import { procesarPublicacion } from "../../worker/lib/publicador.js";
import { pideCandado, CON_PREVIA } from "../../worker/lib/marca/candado.js";

// ============================================================
// Las dos que pidió Juan (2026-12-30): REINTENTAR una publicación que falló y BORRAR una nota del cerebro, por MCP.
//
// Lo que se vigila: que nada salga doble (se comprueba antes en cada red, y sin poder saberlo no se manda), que lo que
// hay que corregir se diga en vez de fallar otra vez, y que una nota borrada se pueda recuperar. Las redes son de mentira.
// ============================================================

const DUENO = "u-jefe";
const USUARIO = { id: DUENO, ownerId: DUENO, nombre: "Juan", rol: "admin", clientes: null };
const TEXTO = "Tocadores hechos a tu medida, con luz y gavetas.";
const FOTO = { src: "/api/media/clientes/c1/tocador.jpg", tipo: "imagen", ancho: 1080, alto: 1350 };
const VIDEO = { src: "/api/media/clientes/c1/tocador.mp4", tipo: "video", ancho: 1080, alto: 1920, duracion: 20 };
let db; let env; let llamadas; let graph;

const acceso = () => crearAcceso(db, DUENO);
async function usar(nombre, entrada) {
  const r = await crearHerramientasMCP({ env, acceso: acceso(), usuario: USUARIO }).llamar(nombre, entrada);
  return { texto: r.content.map((b) => b.text ?? "").join("\n"), mal: Boolean(r.isError) };
}
const ponerPost = (extra) => db.sqlite.prepare("update calendars set days = ? where id = 'cal1'")
  .run(JSON.stringify([{ date: "2026-12-30", posts: [{ id: "p1", format: "post", title: "Tocadores", descripcion: TEXTO, publishTime: "18:00", status: "approved", medios: [FOTO], ...extra }] }]));
function ponerFila({ id = "f1", red = "instagram", estado = "error", error = "Un reel necesita un video.", carga = {}, contenedor = null, variante = "post" } = {}) {
  db.sqlite.prepare("insert into publicaciones_programadas (id, owner_id, client_id, calendar_id, post_id, red, variante, cuenta_id, programada_para, estado, intentos, error, contenedor_id, carga) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, DUENO, "c1", "cal1", "p1", red, variante, `cta-${red}`, "2026-12-30T23:00:00.000Z", estado, 1, error, contenedor, JSON.stringify({ post: { id: "p1", format: "post", descripcion: TEXTO }, ...carga }));
}
const fila = (id = "f1") => db.sqlite.prepare("select * from publicaciones_programadas where id = ?").get(id);
const mandado = () => llamadas.filter((l) => l.metodo === "POST");

beforeEach(async () => {
  db = d1EnMemoria(); llamadas = []; graph = {};
  env = {
    DB: db, META_APP_ID: "app", META_APP_SECRET: "secreto",
    MEDIA: { head: async () => ({ size: 10 }), get: async () => null, put: async () => {}, delete: async () => {} },
    HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) },
  };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(DUENO, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(DUENO, DUENO, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", DUENO, "D'CASA");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days, opciones) values (?,?,?,?,?,?,?,?)").run("cal1", "c1", DUENO, "Diciembre", 11, 2026, "[]", "{}");
  s.prepare("insert into integracion_meta (id, owner_id, token_cifrado, origen) values (?,?,?,?)").run(DUENO, DUENO, await cifrarMeta(env, "tk"), "https://calendarios.test");
  for (const red of ["instagram", "facebook"]) {
    s.prepare("insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, datos, nombre, token_cifrado) values (?,?,?,?,?,?,?,?)")
      .run(`cta-${red}`, DUENO, red, `ext-${red}`, "c1", "{}", "D'CASA", await cifrarMeta(env, "tk"));
  }
  ponerPost({});
  vi.stubGlobal("fetch", vi.fn(async (entrada, init = {}) => {
    const u = new URL(String(entrada));
    const ruta = u.pathname.replace(/^\/v[\d.]+/, "");
    llamadas.push({ metodo: init.method ?? "GET", ruta });
    const r = graph[ruta];
    if (r === undefined || r === 500) return new Response(JSON.stringify({ error: { message: "no", code: 2, is_transient: true } }), { status: 500 });
    return new Response(JSON.stringify(r), { status: 200 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("reintentar_publicacion", () => {
  it("un reel sin video: dice qué corregir y no lo manda, ni con confirmado", async () => {
    ponerPost({ format: "reel" });
    ponerFila();
    for (const confirmado of [undefined, true]) {
      const r = await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado });
      expect(r.texto).toMatch(/^NO SE MANDÓ NADA/);
      expect(r.texto).toMatch(/video/i);
    }
    expect(fila().estado).toBe("error");
  });

  it("corregida: sin confirmado sólo lo cuenta; con él queda para salir ya, y sale lo corregido", async () => {
    ponerPost({ format: "reel", medios: [VIDEO] });
    ponerFila({ carga: { hijos: ["viejo"] } });
    const vista = await usar("reintentar_publicacion", { publicacion_id: "p1" });
    expect(vista.texto).toMatch(/NO SE MANDÓ NADA[\s\S]*Saldría AHORA en Instagram/);
    expect(fila().estado).toBe("error");
    const r = await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true });
    expect(r.texto).toMatch(/saliendo ahora/);
    expect(fila()).toMatchObject({ estado: "programada", intentos: 0, error: null });
    graph["/ext-instagram/media"] = { id: "cont-1" };
    await procesarPublicacion(env, { id: "f1", owner_id: DUENO });
    expect(JSON.parse(fila().carga).post.format).toBe("reel");
    expect(mandado().filter((l) => l.ruta === "/ext-instagram/media")).toHaveLength(1);
  });

  it("Instagram ya la tenía publicada: se corrige la cola y no se manda otra", async () => {
    ponerFila({ contenedor: "cont-9" });
    graph["/cont-9"] = { status_code: "PUBLISHED" };
    expect((await usar("reintentar_publicacion", { publicacion_id: "p1" })).texto).toMatch(/YA SALIÓ/);
    expect(fila().estado).toBe("error");
    await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true });
    expect(fila()).toMatchObject({ estado: "publicada", externo_id: "cont-9" });
    expect(mandado()).toHaveLength(0);
  });

  it("Facebook: la encuentra en la página; si no está, la manda; recién mandada o sin respuesta, no", async () => {
    ponerFila({ red: "facebook", carga: { facebook: { enviadoAt: "2026-12-30T23:00:00.000Z", tipo: "feed" } } });
    vi.useFakeTimers({ now: new Date("2026-12-31T01:00:00.000Z"), toFake: ["Date"] });
    try {
      graph["/ext-facebook/published_posts"] = 500;
      const ciega = await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true });
      expect(ciega.texto).toMatch(/NO SE MANDÓ NADA[\s\S]*no se pudo comprobar/);
      expect(fila().estado).toBe("error");
      graph["/ext-facebook/published_posts"] = { data: [{ id: "77", message: TEXTO, created_time: "2026-12-30T23:00:20+0000", permalink_url: "https://fb.com/77" }] };
      expect((await usar("reintentar_publicacion", { publicacion_id: "p1" })).texto).toContain("https://fb.com/77");
      graph["/ext-facebook/published_posts"] = { data: [] };
      expect((await usar("reintentar_publicacion", { publicacion_id: "p1" })).texto).toMatch(/Saldría AHORA en Facebook/);
      vi.setSystemTime(new Date("2026-12-30T23:02:00.000Z"));
      expect((await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true })).texto).toMatch(/hace muy poco/);
      expect(mandado()).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it("una historia de Facebook que se mandó sin respuesta no se repite: no hay cómo saberlo", async () => {
    ponerFila({ red: "facebook", variante: "historia", carga: { tanda: { i: 0, ids: [], total: 1, contenedor: "foto:1", publicando: "foto:1" } } });
    expect((await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true })).texto).toMatch(/Facebook no contestó/);
    expect(fila().estado).toBe("error");
  });

  it("sólo la red pedida, y nunca lo que ya salió o vuelve a estar en la cola", async () => {
    ponerFila({ error: "Falló Instagram" });
    ponerFila({ id: "f2", red: "facebook", error: "Falló Facebook" });
    const una = await usar("reintentar_publicacion", { publicacion_id: "p1", red: "facebook" });
    expect(una.texto).toMatch(/Falló Facebook/);
    expect(una.texto).not.toMatch(/Falló Instagram/);
    ponerFila({ id: "f3", estado: "publicada", error: null });
    expect((await usar("reintentar_publicacion", { publicacion_id: "p1", red: "instagram", confirmado: true })).texto).toMatch(/ya salió después/);
    expect(fila().estado).toBe("error");
    expect((await usar("reintentar_publicacion", { publicacion_id: "p1", red: "tiktok" })).texto).toMatch(/No hay nada que reintentar/);
  });

  it("dos a la vez no la mandan dos veces, e imágenes sin convertir no se mandan", async () => {
    ponerFila();
    const dos = await Promise.all([1, 2].map(() => usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true })));
    expect(dos.filter((r) => /saliendo ahora/.test(r.texto)).length).toBeLessThanOrEqual(1);
    db.sqlite.prepare("update publicaciones_programadas set estado = 'error', error = 'x'").run();
    ponerPost({ medios: [{ ...FOTO, src: "/api/media/clientes/c1/tocador.png" }] });
    expect((await usar("reintentar_publicacion", { publicacion_id: "p1", confirmado: true })).texto).toMatch(/JPEG/);
    expect(fila().estado).toBe("error");
  });
});

describe("borrar_nota_cerebro", () => {
  const notas = () => db.sqlite.prepare("select * from cerebro_notas where client_id = 'c1' order by titulo").all();
  const guardar = (titulo, texto) => usar("guardar_en_cerebro", { cliente: "D'CASA", titulo, texto, confirmado: true });

  it("sin confirmado enseña cuál es y no borra; con él la borra, y se recupera con su ruta", async () => {
    await guardar("Formas de pago", "Aceptamos pago en obra.");
    const antes = notas()[0];
    const vista = await usar("borrar_nota_cerebro", { cliente: "D'CASA", nota: "formas de pago" });
    expect(vista.texto).toMatch(/NO SE BORRÓ NADA[\s\S]*pago en obra/);
    expect(notas()).toHaveLength(1);
    const r = await usar("borrar_nota_cerebro", { cliente: "D'CASA", nota: "formas de pago", confirmado: true });
    expect(notas()).toHaveLength(0);
    const version = /version ([\w-]+)/.exec(r.texto.split("con version")[1] ? `version ${r.texto.split("con version ")[1]}` : "")[1];
    await usar("recuperar_version", { cliente: "D'CASA", version, confirmado: true });
    expect(notas()[0]).toMatchObject({ ruta: antes.ruta, titulo: antes.titulo, texto: antes.texto, tipo: antes.tipo, interna: antes.interna });
  });

  it("si no se puede guardar la copia, no borra", async () => {
    await guardar("Formas de pago", "Aceptamos pago en obra.");
    db.sqlite.exec("drop table versiones_marca");
    const r = await usar("borrar_nota_cerebro", { cliente: "D'CASA", nota: "Formas de pago", confirmado: true }).catch(() => ({ mal: true }));
    expect(r.mal).toBe(true);
    expect(notas()).toHaveLength(1);
  });

  it("las que se escriben solas dicen dónde se corrigen, y un nombre que vale para varias no borra ninguna", async () => {
    await guardar("Precios de envío", "x");
    await guardar("Precios de instalación", "x");
    expect((await usar("borrar_nota_cerebro", { cliente: "D'CASA", nota: "precios", confirmado: true })).mal).toBe(true);
    db.sqlite.prepare("update cerebro_notas set origen = 'mercado' where titulo = 'Precios de envío'").run();
    expect((await usar("borrar_nota_cerebro", { cliente: "D'CASA", nota: "Precios de envío", confirmado: true })).texto).toMatch(/corregir_catalogo/);
    expect(notas()).toHaveLength(2);
  });

  it("borrar es un cambio de marca: por Claude queda propuesto para que lo apruebe Juan", () => {
    expect(pideCandado("borrar_nota_cerebro", { nota: "x" })).toBe(false);
    expect(pideCandado("borrar_nota_cerebro", { nota: "x", confirmado: true })).toBe(true);
    expect(CON_PREVIA.has("borrar_nota_cerebro")).toBe(true);
  });
});
