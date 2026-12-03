import { describe, it, expect } from "vitest";
import {
  apilarVersiones, agruparGaleria, contenidoDeProyecto, portadasDeVideos, insigniasDe, cuentaDeVersiones, idsDeLaSeleccion, grupoDeArriba, contarVistas, textoDeGrupo,
} from "./estudio.js";

// ============================================================
// La galería con PROYECTOS: las versiones de un video, sus portadas dentro y los proyectos en una tarjeta
// ============================================================

const a = (id, extra = {}) => ({ id, clave: `k-${id}`, creado: "2026-11-01T00:00:00Z", usadoEn: [], ajustes: {}, tipo: "imagen", ...extra });
const uso = (post) => [{ clave: `cal:${post}`, calendarId: "cal", postId: post }];

describe("las versiones de los videos", () => {
  it("los renders de un mismo video animado son UNA tarjeta aunque no lleven deArchivo (los de antes)", () => {
    const r3 = a("r3", { tipo: "video", modelo: "video-animado", ajustes: { videoId: "v1" }, creado: "2026-11-03" });
    const r2 = a("r2", { tipo: "video", modelo: "video-animado", ajustes: { videoId: "v1" }, usadoEn: uso("p1"), creado: "2026-11-02" });
    const r1 = a("r1", { tipo: "video", modelo: "video-animado", ajustes: { videoId: "v1" }, creado: "2026-11-01" });
    const otro = a("o1", { tipo: "video", modelo: "video-animado", ajustes: { videoId: "v2" } });
    const pila = apilarVersiones([r3, r2, r1, otro]);
    expect(pila.map((x) => x.id)).toEqual(["r2", "o1"]);
    expect(pila[0].anteriores.map((x) => x.id)).toEqual(["r3", "r1"]);
  });

  it("lo que Claude sube como «versión de» se apila con la anterior", () => {
    const v1 = a("v1", { tipo: "video", origen: "subida-claude" });
    const v2 = a("v2", { tipo: "video", ajustes: { deArchivo: "v1" } });
    const v3 = a("v3", { tipo: "video", ajustes: { deArchivo: "v2" } });
    expect(apilarVersiones([v3, v2, v1]).map((x) => x.id)).toEqual(["v3"]);
  });
});

describe("las portadas", () => {
  const video = a("vid", { tipo: "video", usadoEn: uso("p1") });
  it("la portada puesta en la misma publicación que el video va DENTRO de su tarjeta, y nunca es la que se ve", () => {
    const portada = a("por", { usadoEn: uso("p1"), favorito: true, ajustes: { principalAt: "2026-11-09" } });
    const [tarjeta, ...resto] = apilarVersiones([portada, video]);
    expect(resto).toEqual([]);
    expect(tarjeta.id).toBe("vid");
    expect(tarjeta.anteriores).toEqual([expect.objectContaining({ id: "por", esPortada: true })]);
    expect(cuentaDeVersiones(tarjeta)).toEqual({ versiones: 1, portadas: 1 });
    expect(insigniasDe(tarjeta).map((x) => x.texto)).toEqual(["Video", "Portada", "Usada"]);
  });
  it("con «portada de» aunque no estén en ninguna publicación; con dos imágenes en el post (un carrusel mixto), no se adivina", () => {
    expect(portadasDeVideos([a("por", { ajustes: { portadaDe: "vid" } }), a("vid", { tipo: "video" })]).get("por")).toBe("vid");
    const mixto = [video, a("i1", { usadoEn: uso("p1") }), a("i2", { usadoEn: uso("p1") })];
    expect(portadasDeVideos(mixto).size).toBe(0);
    expect(apilarVersiones(mixto)).toHaveLength(3);
  });
  it("tres versiones y su portada: «3 versiones · portada»", () => {
    const v1 = a("v1", { tipo: "video", creado: "2026-11-01" });
    const v2 = a("v2", { tipo: "video", ajustes: { deArchivo: "v1" }, creado: "2026-11-02" });
    const v3 = a("v3", { tipo: "video", ajustes: { deArchivo: "v2" }, creado: "2026-11-03" });
    const por = a("por", { ajustes: { portadaDe: "v3" }, creado: "2026-11-04" });
    const [t] = apilarVersiones([por, v3, v2, v1]);
    expect(t.id).toBe("v3");
    expect(insigniasDe(t).map((x) => x.texto)).toContain("3 versiones · portada");
  });
});

describe("los proyectos", () => {
  const carpetas = [
    { id: "pr", tipo: "proyecto", nombre: "BENDECIDOS" },
    { id: "reel", tipo: "reel", nombre: "Video: Bendecidos (reel)", proyectoId: "pr" },
    { id: "suelto", tipo: "reel", nombre: "Video: otro" },
  ];
  const todos = [
    a("short", { tipo: "video", carpetaId: "pr", usadoEn: uso("p9"), creado: "2026-11-05" }),
    a("yt1", { carpetaId: "pr", creado: "2026-11-04" }),
    a("yt2", { carpetaId: "pr", ajustes: { deArchivo: "yt1" }, creado: "2026-11-04T01" }),
    a("render", { tipo: "video", carpetaId: "reel", creado: "2026-11-03" }),
    a("fondo", { carpetaId: "reel", creado: "2026-11-02" }),
    a("otro", { tipo: "video", carpetaId: "suelto" }),
    a("libre", { creado: "2026-10-01" }),
  ];
  it("UNA tarjeta por proyecto con sus reels dentro (el reel no sale aparte); la final es el video que se usa", () => {
    const vista = agruparGaleria(apilarVersiones(todos, carpetas), carpetas, todos);
    expect(vista.map((x) => x.id)).toEqual(["grupo-pr", "grupo-suelto", "libre"]);
    const { grupo } = vista[0];
    expect(grupo.portada.id).toBe("short");
    expect(grupo.contenido.videos.map((x) => x.id)).toEqual(["short"]);
    expect(grupo.contenido.imagenes.map((x) => x.id)).toEqual(["yt2"]);
    expect(grupo.contenido.grupos.map((g) => g.carpeta.id)).toEqual(["reel"]);
    expect(grupo.contenido.todas.map((x) => x.id).sort()).toEqual(["fondo", "render", "short", "yt1", "yt2"]);
    expect(insigniasDe(vista[0])[0].texto).toBe("Proyecto");
    expect(textoDeGrupo(grupo.carpeta, grupo.piezas)).toBe("Proyecto · 2 videos y 1 imagen");
    expect(grupoDeArriba("reel", carpetas)).toBe("pr");
    expect(contarVistas(todos, carpetas, vista).grupos).toBe(2);
  });
  it("seleccionar el proyecto lleva también lo de sus reels (para la papelera)", () => {
    expect(idsDeLaSeleccion(new Set(["grupo-pr"]), todos, carpetas).sort()).toEqual(["fondo", "render", "short", "yt1", "yt2"]);
  });
  it("sin video propio, la final es el del reel; la marcada como final manda", () => {
    const sin = todos.filter((x) => x.id !== "short");
    expect(contenidoDeProyecto(carpetas[0], carpetas, sin).final.id).toBe("render");
    const marcado = [a("x", { tipo: "video", carpetaId: "pr", ajustes: { principalAt: "2026-11-09" } }), ...todos];
    expect(contenidoDeProyecto(carpetas[0], carpetas, marcado).final.id).toBe("x");
  });
});
