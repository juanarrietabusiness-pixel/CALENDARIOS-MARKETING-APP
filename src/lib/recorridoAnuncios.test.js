import { describe, it, expect } from "vitest";
import { pasosDelRecorrido, resumenDelRecorrido } from "./recorridoAnuncios";

const estados = (p) => p.map((x) => x.estado);

describe("el recorrido de los anuncios de un cliente", () => {
  it("un cliente vacío: cinco pasos pendientes, el primero lleva a los números y ninguno bloquea", () => {
    const p = pasosDelRecorrido({ hoy: "2026-12-28" });
    expect(p.map((x) => x.id)).toEqual(["numeros", "presupuesto", "plan", "crear", "mejorar"]);
    expect(estados(p)).toEqual(["pendiente", "pendiente", "pendiente", "pendiente", "pendiente"]);
    expect(p[0].arreglo).toEqual({ etiqueta: "Completar los números", ir: ["marca", "negocio"] });
    // Todos tienen a dónde ir: se puede seguir aunque falte el anterior.
    expect(p.every((x) => x.arreglo?.ir?.length === 2)).toBe(true);
    expect(p[3].aviso).toMatch(/cuenta publicitaria/);
    expect(resumenDelRecorrido(p)).toEqual({ hechos: 0, total: 5, siguiente: "numeros", completo: false });
  });

  it("con números, presupuesto y un plan a medias dice qué falta y avisa de lo que va por confirmar", () => {
    const p = pasosDelRecorrido({
      numeroMagico: { valor: 2.5, resultado: "conversación" }, cuenta: true, hoy: "2026-12-28",
      plan: { inversion: 3000, inversionDe: "presupuesto", inversionDeLaMeta: 30000, campanas: [{}, {}, {}, {}] },
      guardado: { actualizado: "2026-12-20T10:00:00Z" }, falta: { listo: false, resumen: "Al plan le falta: 3 anuncios sin textos." },
    });
    expect(estados(p)).toEqual(["hecho", "hecho", "medias", "pendiente", "pendiente"]);
    expect(p[1].texto).toMatch(/3\.?000.*presupuesto escrito.*30\.000/);
    expect(p[2].texto).toMatch(/4 campañas.*3 anuncios sin textos/);
    expect(p[2].arreglo.etiqueta).toBe("Completar lo que falta");
    expect(p[3].arreglo.ir).toEqual(["anuncios", "numeros"]);
    expect(resumenDelRecorrido(p).siguiente).toBe("plan");
  });

  it("un presupuesto que sólo viene de lo gastado en Meta va «a medias», y sin número mágico se avisa", () => {
    const p = pasosDelRecorrido({ plan: { inversion: 900, inversionDe: "meta-ads", campanas: [{}] }, hoy: "2026-12-28" });
    expect(p[1].estado).toBe("medias");
    expect(p[1].aviso).toMatch(/número mágico/);
  });

  it("con borradores sigue el borrador; con anuncios corriendo y revisión reciente, todo hecho", () => {
    const base = { numeroMagico: { valor: 2 }, plan: { inversion: 500, inversionDe: "escrita", campanas: [{}] }, guardado: { actualizado: "x" }, falta: { listo: true }, cuenta: true, hoy: "2026-12-28" };
    const borr = pasosDelRecorrido({ ...base, borradores: 2 });
    expect(borr[3]).toMatchObject({ estado: "medias", arreglo: { etiqueta: "Seguir el borrador", ir: ["anuncios", "crear"] } });
    const todo = pasosDelRecorrido({ ...base, activos: 6, revisadaAt: "2026-12-26T12:00:00Z" });
    expect(estados(todo)).toEqual(["hecho", "hecho", "hecho", "hecho", "hecho"]);
    expect(resumenDelRecorrido(todo)).toMatchObject({ completo: true, siguiente: null });
    // Lo grave del repaso diario, o una revisión vieja, lo dejan a medias.
    expect(pasosDelRecorrido({ ...base, activos: 6, revisadaAt: "2026-12-26T12:00:00Z", graves: 2 })[4]).toMatchObject({ estado: "medias" });
    expect(pasosDelRecorrido({ ...base, activos: 6, revisadaAt: "2026-12-01T12:00:00Z" })[4].texto).toMatch(/hace 27 días/);
  });
});
