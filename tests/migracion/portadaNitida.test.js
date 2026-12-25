import { describe, it, expect, vi } from "vitest";
import { medirPortada, segundosCandidatos, mejorCuadro, conPortadaRevisada } from "../../src/lib/portadaNitida.js";
import {
  conMedios, portadaPorRevisar, revisarPublicacion, aplicarArreglo, avisosDePortada, miniaturaYouTube, videoDelFeed,
} from "../../src/lib/publicacion.js";
import { conVideoEnPost } from "../../src/lib/resultadoEnPost.js";
import { prepararPublicacion } from "../../worker/lib/redesServidor.js";
import { programar, procesarCola } from "../../worker/lib/publicador.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { cifrarMeta } from "../../worker/lib/meta.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";

// ============================================================
// Que en el feed no quede un cuadro negro, liso o borroso (src/lib/portadaNitida.js y quien la usa)
// ============================================================

const W = 120;
const H = 200;
/** Una imagen RGBA: `luz(x, y)` → 0–255. */
const imagen = (luz) => {
  const b = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = luz(x, y); b.set([v, v, v, 255], (y * W + x) * 4); }
  return b;
};
const cuadros = (x, y) => ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? 220 : 40);
/** Manchas suaves, sin un solo borde: lo que queda al desenfocar. */
const borrosa = (x, y) => 128 + 90 * Math.sin(x / 13) * Math.cos(y / 15);
const medir = (f) => medirPortada(imagen(f), W, H);

const VIDEO = "/api/media/clientes/c1/posts/reel.mp4";
const PROPIA = "/api/media/clientes/c1/posts/mia.jpg";
const reel = (extra = {}) => ({ id: "p1", format: "reel", descripcion: "Hola", redes: ["instagram"], medios: [{ src: VIDEO, tipo: "video" }], ...extra });
const BIEN = { visible: 0.9, contraste: 60, borroso: 0.2, problema: "" };
const NEGRA = { visible: 0, contraste: 0, borroso: 0.2, problema: "negra" };
const mirar = (extra = {}) => ({
  duracion: 10, medirPropia: async () => BIEN, medirCuadro: async (s) => (s < 1 ? NEGRA : BIEN), guardar: vi.fn(async () => "/api/media/clientes/c1/posts/nueva.jpg"), ...extra,
});

describe("medir una portada", () => {
  it("distingue nítida, negra, lisa y borrosa; un texto claro sobre negro se ve bien", () => {
    expect(medir(cuadros).problema).toBe("");
    expect(medir(() => 6).problema).toBe("negra");
    expect(medir(() => 250).problema).toBe("lisa");
    expect(medir(borrosa).problema).toBe("borrosa");
    expect(medir((x, y) => (y > 80 && y < 110 && x % 10 < 5 ? 240 : 4)).problema).toBe("");
  });

  it("escoge un cuadro bueno, a igualdad el de antes; si ninguno sirve, el mejor y se sabe", () => {
    const s = segundosCandidatos(10);
    expect(s[0]).toBeGreaterThan(0);
    expect(s.at(-1)).toBeLessThan(9.5);
    expect(mejorCuadro([{ segundo: 1, medida: NEGRA }, { segundo: 3, medida: BIEN }, { segundo: 9, medida: BIEN }]).segundo).toBe(3);
    // Una barra cruzando la pantalla es nítida, pero tapa la pieza: gana el cuadro quieto.
    const cruzando = medirPortada(imagen(cuadros), W, H, imagen((x, y) => (x < 60 ? 128 : cuadros(x, y))));
    expect(cruzando.movimiento).toBeGreaterThan(0.1);
    expect(mejorCuadro([{ segundo: 2, medida: cruzando }, { segundo: 8, medida: { ...BIEN, movimiento: 0 } }]).segundo).toBe(8);
    expect(mejorCuadro([{ segundo: 1, medida: NEGRA }]).medida.problema).toBe("negra");
    expect(mejorCuadro([])).toBeNull();
  });
});

describe("la portada al preparar una publicación", () => {
  const video = { src: VIDEO };
  it("sin portada, pone un fotograma nítido; el que ya estaba elegido se respeta si se ve bien", async () => {
    const p = await conPortadaRevisada(reel(), video, mirar());
    expect(p.portada).toMatch(/nueva\.jpg$/);
    expect(p.portadaMs).toBeGreaterThanOrEqual(1000);
    expect(p.portadaRevision).toMatchObject({ auto: true, problema: "", inicio: "negra" });
    expect((await conPortadaRevisada(reel({ portadaMs: 4321 }), video, mirar())).portadaMs).toBe(4321);
    expect((await conPortadaRevisada(reel({ portadaMs: 200 }), video, mirar())).portadaMs).toBeGreaterThanOrEqual(1000);
    expect(portadaPorRevisar(p, ["instagram"])).toBeNull();
  });

  it("la de una persona que se ve bien no se toca; la negra no deja programar y se arregla de un toque", async () => {
    const buena = await conPortadaRevisada(reel({ portada: PROPIA }), video, mirar());
    expect(buena.portada).toBe(PROPIA);
    expect(revisarPublicacion(buena, ["instagram"]).errores).toEqual([]);

    const mala = await conPortadaRevisada(reel({ portada: PROPIA }), video, mirar({ medirPropia: async () => NEGRA }));
    expect(mala.portada).toBe(PROPIA);
    const { errores, arreglos } = revisarPublicacion(mala, ["instagram"]);
    expect(errores).toEqual([expect.stringMatching(/portada del video se ve negra/)]);
    const arreglada = aplicarArreglo(mala, arreglos[errores[0]].codigo);
    expect(revisarPublicacion(arreglada, ["instagram"]).errores).toEqual([]);
    expect(portadaPorRevisar(arreglada, ["instagram"])).toMatchObject({ src: VIDEO });
  });

  it("sin nadie delante, la que no sirve se cambia (y queda apuntada); si el video entero es negro, no frena y se dice", async () => {
    const p = await conPortadaRevisada(reel({ portada: PROPIA }), video, mirar({ medirPropia: async () => NEGRA }), { forzar: true });
    expect(p.portada).toMatch(/nueva\.jpg$/);
    expect(p.portadaRevision.antes).toBe(PROPIA);
    const oscuro = await conPortadaRevisada(reel(), video, mirar({ medirCuadro: async () => NEGRA }), { forzar: true });
    expect(revisarPublicacion(oscuro, ["instagram"]).errores).toEqual([]);
    expect(avisosDePortada(oscuro, ["instagram"])[0]).toMatch(/Ningún fotograma/);
  });

  it("al cambiar el video, la escogida sola se quita; la de una persona se queda", async () => {
    const otro = { src: "/api/media/clientes/c1/posts/otro.mp4", tipo: "video" };
    const p = await conPortadaRevisada(reel(), video, mirar());
    expect(conMedios(p, [otro]).portada).toBeNull();
    expect(conMedios(p, p.medios).portada).toBe(p.portada);
    expect(conVideoEnPost({ ...p, medios: [] }, otro).portada).toBeNull();
    const mia = await conPortadaRevisada(reel({ portada: PROPIA }), video, mirar());
    expect(conMedios(mia, [otro]).portada).toBe(PROPIA);
    expect(portadaPorRevisar(conMedios(mia, [otro]), ["instagram"])).toMatchObject({ src: otro.src });
  });

  it("sólo lo que sale como video en el feed; TikTok avisa de su primer cuadro y a YouTube no va la automática", async () => {
    expect(videoDelFeed(reel({ format: "historia" }), ["instagram"])).toBeNull();
    expect(videoDelFeed(reel({ format: "carrusel" }), ["instagram"])).toBeNull();
    expect(videoDelFeed(reel(), ["youtube"])).toBeNull();
    expect(videoDelFeed(reel({ format: "post" }), ["facebook"])).toMatchObject({ src: VIDEO });
    const p = await conPortadaRevisada(reel(), video, mirar());
    expect(revisarPublicacion(p, ["tiktok"]).avisos.join(" ")).toMatch(/TikTok enseña el primer fotograma.*negra/);
    expect(miniaturaYouTube(p)).toBe("");
    expect(miniaturaYouTube({ ...p, portada: PROPIA })).toBe(PROPIA);
  });
});

describe("en el servidor, con el Container", () => {
  const entorno = (medidas, fallo = false) => {
    const guardados = new Map([["clientes/c1/posts/reel.mp4", 1]]);
    const rutas = [];
    return {
      rutas, guardados,
      MEDIA: { get: async (k) => (guardados.has(k) ? { size: 3, body: "x", arrayBuffer: async () => new ArrayBuffer(3) } : null), put: async (k) => { guardados.set(k, 1); } },
      VIDEO: {
        idFromName: (n) => n,
        get: () => ({
          fetch: async (req) => {
            const ruta = new URL(req.url).pathname;
            rutas.push(`${req.method} ${ruta.replace(/portada-\w+/, "ID")}`);
            if (req.method === "HEAD") return new Response(null, { status: 200 });
            if (fallo) return Response.json({ error: "se cayó" }, { status: 500 });
            return ruta === "/portada" ? Response.json(medidas) : new Response(new Uint8Array([255, 216, 255]));
          },
        }),
      },
    };
  };
  const medidas = { duracion: 10, propia: null, cuadros: [{ segundo: 0, medida: NEGRA }, ...segundosCandidatos(10).map((segundo) => ({ segundo, medida: segundo < 2 ? NEGRA : BIEN }))] };

  it("guarda el fotograma como portada y lo cuenta", async () => {
    const env = entorno(medidas);
    const r = await prepararPublicacion(env, { post: reel(), redes: ["instagram"], clienteId: "c1" });
    expect(env.rutas).toEqual(["HEAD /clip/ID", "POST /portada", "POST /fotograma"]);
    expect(r.cambio).toBe(true);
    expect(env.guardados.has(r.post.portada.replace("/api/media/", ""))).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/No tenía portada/);
  });

  it("si el Container falla no frena nada: la misma publicación y un aviso", async () => {
    const callar = vi.spyOn(console, "error").mockImplementation(() => {});
    const post = reel();
    const r = await prepararPublicacion(entorno(medidas, true), { post, redes: ["instagram"], clienteId: "c1" });
    expect(r).toMatchObject({ cambio: false, problema: null });
    expect(r.post).toBe(post);
    expect(r.avisos[0]).toMatch(/antes de publicar/);
    callar.mockRestore();
  });

  /** Un reel de Facebook programado SIN revisar (como lo de antes) que sale ahora; Meta, de mentira. */
  async function publicarEnFacebook(env, { thumbnails }) {
    const db = d1EnMemoria();
    Object.assign(env, { DB: db, META_APP_SECRET: "secreto", META_APP_ID: "app" });
    const q = (sql, ...v) => db.sqlite.prepare(sql).run(...v);
    q("insert into users (id, email, password_hash, salt) values ('u','a@a.com','x','x')");
    q("insert into clients (id, owner_id, name) values ('c1','u','Café')");
    q("insert into calendars (id, client_id, owner_id, name, month, year, days) values ('cal1','c1','u','Oct',9,2026,?)",
      JSON.stringify([{ date: "2026-10-05", posts: [reel({ redes: ["facebook"] })] }]));
    q("insert into integracion_meta (id, owner_id, token_cifrado, origen) values ('u','u',?,'https://calendarios.test')", await cifrarMeta(env, "t"));
    q("insert into cuentas_sociales (id, owner_id, red, externo_id, pagina_id, token_cifrado, client_id) values ('u:facebook:P','u','facebook','P','P',?,'c1')", await cifrarMeta(env, "t"));
    await programar(env, crearAcceso(db, "u"), { calendarId: "cal1", postId: "p1", ahoraMismo: true });
    const pedidos = [];
    vi.stubGlobal("fetch", vi.fn(async (u, init = {}) => {
      const ruta = new URL(String(u)).pathname.replace(/^\/v[\d.]+/, "");
      pedidos.push({ ruta, cuerpo: init.body });
      return ruta.endsWith("/thumbnails") ? thumbnails() : Response.json({ id: "V1" });
    }));
    await procesarCola(env);
    vi.unstubAllGlobals();
    const fila = db.sqlite.prepare("select * from publicaciones_programadas").get();
    const post = JSON.parse(db.sqlite.prepare("select days from calendars").get().days)[0].posts[0];
    return { pedidos, fila, carga: JSON.parse(fila.carga), post };
  }

  it("lo programado sin revisar se revisa justo antes de salir, y Facebook recibe la portada DESPUÉS de publicar", async () => {
    const r = await publicarEnFacebook(entorno(medidas), { thumbnails: () => Response.json({ success: true }) });
    expect(r.pedidos.map((p) => p.ruta)).toEqual(["/P/videos", "/V1/thumbnails"]);
    expect(r.pedidos[1].cuerpo.get("is_preferred")).toBe("true");
    expect(r.pedidos[1].cuerpo.get("source").size).toBeGreaterThan(0);
    expect(r.fila).toMatchObject({ estado: "publicada", externo_id: "V1" });
    expect(r.post.portadaRevision.auto).toBe(true);
  });

  it("ni el Container caído ni Facebook rechazando la portada frenan la publicación ni la repiten", async () => {
    const callar = vi.spyOn(console, "error").mockImplementation(() => {});
    const caido = await publicarEnFacebook(entorno(medidas, true), { thumbnails: () => Response.json({}) });
    expect(caido.pedidos.map((p) => p.ruta)).toEqual(["/P/videos"]);
    expect(caido.fila.estado).toBe("publicada");
    const rechazada = await publicarEnFacebook(entorno(medidas), { thumbnails: () => Response.json({ error: { message: "sin permiso", code: 200 } }, { status: 403 }) });
    expect(rechazada.pedidos.filter((p) => p.ruta === "/P/videos")).toHaveLength(1);
    expect(rechazada.fila.estado).toBe("publicada");
    expect(rechazada.carga.aviso).toMatch(/sin la portada/);
    callar.mockRestore();
  });
});
