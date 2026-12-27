import { describe, it, expect } from "vitest";
import { loQueSeSabe, piezasDeLaSemana, textoParaPlanear } from "./preguntasPlan";

describe("planear sin repetir preguntas", () => {
  it("las piezas de la semana salen del plan: el reel según cómo se hace", () => {
    expect(piezasDeLaSemana({ 1: [{ format: "post" }], 2: [{ format: "reel", rostro: true }], 3: [{ format: "reel", como: "ia" }], 4: [{ format: "reel" }, { format: "carrusel" }], 5: [] }).sort())
      .toEqual(["carrusel", "grabado", "post", "reel-ia", "video-animado"]);
  });

  it("sin nada guardado pregunta lo básico; con todo guardado, sólo lo que cambia cada vez", () => {
    const vacio = loQueSeSabe({});
    expect(vacio.sabido).toEqual([]);
    expect(vacio.preguntar.length).toBeGreaterThanOrEqual(7);
    const lleno = loQueSeSabe({
      esencial: { objetivo: "ventas", seGraba: "no", trato: "usted", ritmo: "semana", pauta: "si", material: "Fotos de todo." }, conPlan: true, porSemana: 4,
      estilos: { post: "Editorial", carrusel: "Siete láminas" }, productos: { total: 3, conFoto: 2, pocos: ["Sofá Roma"], agotados: ["Mesa Lima"] }, drive: true,
    });
    expect(lleno.preguntar).toHaveLength(2);
    expect(lleno.preguntar[0]).toContain("algo especial");
    expect(lleno.preguntar[1]).toContain("fotos o videos nuevos");
    const todo = lleno.sabido.join("\n");
    expect(todo).toContain("Publica 4 veces por semana");
    expect(todo).toContain("AGOTADOS, no van: Mesa Lima");
    expect(todo).toContain("Queda POCO, van primero: Sofá Roma");
    expect(todo).toContain("carruseles → «Siete láminas»");
  });

  it("una pieza sin estilo se pregunta, con la muestra y las referencias", () => {
    const r = loQueSeSabe({ estilos: { post: "Editorial", grabado: "" } });
    expect(r.preguntar.join("\n")).toContain("Falta escoger estilo para: reels grabados");
    expect(textoParaPlanear({})).toContain("UNA pieza de muestra");
  });
});

describe("la semana de inicio respeta lo esencial", () => {
  it("quien no se graba no empieza con reels a cámara", async () => {
    const { semanaSegunEsencial } = await import("./planInicial");
    const reels = (s) => Object.values(s).flat().filter((h) => h.format === "reel");
    expect(reels(semanaSegunEsencial({})).some((h) => h.rostro)).toBe(true);
    expect(reels(semanaSegunEsencial({ seGraba: "no" })).length).toBeGreaterThan(0);
    expect(reels(semanaSegunEsencial({ seGraba: "no" })).some((h) => h.rostro)).toBe(false);
  });
});
