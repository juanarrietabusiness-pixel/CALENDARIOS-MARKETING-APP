import { describe, it, expect } from "vitest";
import { piezasDeCampana, fechasDeCampana, publicacionesDeCampana, guiaDeMontaje, guiaEnTexto, DIAS_ENTRE_PIEZAS } from "./campanaProducto.js";
import { vaAPauta } from "./pauta.js";

describe("la campaña de un producto", () => {
  it("son tres piezas, una por etapa, con su producto", () => {
    const p = piezasDeCampana({ producto: { id: "p1", nombre: "Colchón Zafiro" }, video: "codigo" });
    expect(p.map((x) => x.etapa)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(p.map((x) => x.format)).toEqual(["reel", "carrusel", "post"]);
    expect(p.every((x) => x.producto === "Colchón Zafiro" && x.productoId === "p1")).toBe(true);
    expect(p[0].como).toBe("codigo");
    expect(p[0].rostro).toBeUndefined();
  });

  it("quien se graba sale a cámara en el reel; con oferta, la de decidir es promoción", () => {
    const p = piezasDeCampana({ producto: { nombre: "Pañales" }, video: "ugc", oferta: "2x1" });
    expect(p[0].rostro).toBe(true);
    expect(p[2].pilar).toBe("beneficios");
    expect(piezasDeCampana({ producto: { nombre: "Pañales" } })[2].pilar).toBe("anuncio");
  });

  it("sin producto no hay campaña", () => {
    expect(piezasDeCampana({ producto: { nombre: "  " } })).toEqual([]);
  });

  it("va en días libres, desde mañana y con espacio entre piezas", () => {
    const f = fechasDeCampana({ hoy: "2026-12-27", ocupados: ["2026-12-28", "2026-12-31"] });
    expect(f).toEqual(["2026-12-29", "2027-01-01", "2027-01-03"]);
    expect(DIAS_ENTRE_PIEZAS).toBe(2);
    expect(fechasDeCampana({ hoy: "2026-12-27", tope: "2026-12-29" })).toEqual(["2026-12-28"]);
  });

  it("cada publicación nace vacía, marcada «Va a pauta» y sin ser «del plan»", () => {
    const piezas = piezasDeCampana({ producto: { id: "p1", nombre: "Colchón Zafiro" } });
    let n = 0;
    const pubs = publicacionesDeCampana(piezas, { fechas: ["2026-12-29", "2026-12-31", "2027-01-02"], nuevoId: () => `id${++n}` });
    expect(pubs).toHaveLength(3);
    expect(pubs.every(({ post }) => vaAPauta(post) && post.status === "pending" && post.idea === "" && post.campana === "Colchón Zafiro" && !("delPlan" in post))).toBe(true);
    expect(pubs.map(({ post }) => post.pauta.etapa)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(pubs[0].post.productoId).toBe("p1");
    expect(pubs[0].post.title).toBe("Colchón Zafiro · Presentación");
    // Con menos días que piezas, sólo las que caben.
    expect(publicacionesDeCampana(piezas, { fechas: ["2026-12-29"], nuevoId: () => "x" })).toHaveLength(1);
  });

  it("la guía cambia con el destino y trae un conjunto por etapa", () => {
    const w = guiaDeMontaje({});
    expect(w.filter((p) => p.titulo.startsWith("Un conjunto"))).toHaveLength(3);
    expect(guiaEnTexto(w)).toContain("WhatsApp");
    expect(guiaEnTexto(guiaDeMontaje({ destino: "web" }))).toContain("Ventas");
    expect(guiaDeMontaje({ etapas: ["conversion"] }).filter((p) => p.titulo.startsWith("Un conjunto"))).toHaveLength(1);
    // No promete resultados ni dice cuánto gastar.
    expect(guiaEnTexto(w)).not.toMatch(/\$|garantiza/i);
  });
});
