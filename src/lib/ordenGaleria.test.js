import { describe, it, expect } from "vitest";
import { proponerOrden, raizDeTitulo, raizDePortada } from "./ordenGaleria.js";

// ============================================================
// Lo que se PROPONE ordenar por los nombres (títulos reales de 57DMC, diciembre de 2026)
// ============================================================

const sub = (id, titulo, extra = {}) => ({ id, tipo: "video", ajustes: { titulo }, prompt: titulo, creado: extra.creado ?? `2026-11-2${id.length}`, usadoEn: [], ...extra });

describe("las raíces de los títulos", () => {
  it("se cortan en la versión y pierden duraciones y medidas", () => {
    expect(raizDeTitulo("En vivo · Declaro sobre ti · v3 (62 s)")).toBe("en vivo · declaro sobre ti");
    expect(raizDeTitulo("En vivo · Declaro sobre ti · v2 corregido (62 s)")).toBe("en vivo · declaro sobre ti");
    expect(raizDeTitulo("Miércoles · NACISTE 1 · 50 s (v2)")).toBe("miercoles · naciste 1");
    expect(raizDePortada("UN BUEN PASTOR · Portada reel")).toBe("un buen pastor");
    expect(raizDePortada("Portada YouTube BENDECIDOS 1 · La luz v3 (logo a la derecha, 1280x720)")).toBe("bendecidos 1 · la luz");
  });
});

describe("la propuesta", () => {
  it("las versiones de un video en orden, con la final la que se usa; dos que sólo se llaman igual no se juntan", () => {
    const archivos = [
      sub("d3", "En vivo · Declaro sobre ti · v3 (62 s)", { usadoEn: [{ clave: "c:p" }], creado: "2026-11-30T19" }),
      sub("d2", "En vivo · Declaro sobre ti · v2 corregido (62 s)", { creado: "2026-11-30T18" }),
      sub("d1", "En vivo · Declaro sobre ti · v1 (74 s)", { creado: "2026-11-28" }),
      sub("h1", "Miércoles · HIJO DE DIOS 1 · 55 s (v2)"),
      sub("h2", "Miércoles · HIJO DE DIOS 2 · 52 s (v2)"),
      sub("x1", "Sin versión"), sub("x2", "Sin versión"),
      sub("ya", "En vivo · Declaro sobre ti · v4", { ajustes: { titulo: "En vivo · Declaro sobre ti · v4", deArchivo: "d3" } }),
    ];
    const { versiones } = proponerOrden(archivos);
    expect(versiones).toEqual([{ raiz: "en vivo · declaro sobre ti", archivos: ["d1", "d2", "d3"], final: "d3" }]);
  });
  it("una portada por su nombre va con su video; lo que ya está en un reel o un proyecto no se toca", () => {
    const archivos = [
      sub("pastor", "UN BUEN PASTOR · Miércoles videoclip · 60 s (v3)"),
      { ...sub("portada", "UN BUEN PASTOR · Portada reel"), tipo: "imagen" },
      { ...sub("dentro", "UN BUEN PASTOR · Portada reel v2"), tipo: "imagen", carpetaId: "r" },
    ];
    const r = proponerOrden(archivos, [{ id: "r", tipo: "reel" }]);
    expect(r.portadas).toEqual([{ portada: "portada", video: "pastor" }]);
    expect(r.versiones).toEqual([]);
  });
});
