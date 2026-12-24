import { describe, it, expect } from "vitest";
import { ACCIONES_CLAUDE, GRUPOS_CLAUDE, galeriaDeClaude } from "./accionesClaude";
import { recetasDisponibles, limpiarReceta } from "./recetas";
import { enlaceConectarClaude } from "./conectarClaude";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";

const HERRAMIENTAS = new Set(HERRAMIENTAS_MCP.map((h) => h.name));

describe("las acciones de Claude", () => {
  it("sólo nombran herramientas que existen", () => {
    for (const a of ACCIONES_CLAUDE) {
      const nombradas = a.instrucciones.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? [];
      expect(nombradas.length, a.id).toBeGreaterThan(0);
      expect(nombradas.filter((n) => !HERRAMIENTAS.has(n) && n !== "codigo_manual"), a.id).toEqual([]);
    }
  });

  it("caben en una receta: guardarlas desde la pantalla no las recorta", () => {
    for (const a of ACCIONES_CLAUDE) {
      const l = limpiarReceta(a);
      expect(l.instrucciones, a.id).toBe(a.instrucciones);
      expect(l.preguntas, a.id).toEqual(a.preguntas);
    }
  });

  it("la galería las agrupa, y lo apagado no aparece", () => {
    const todo = galeriaDeClaude(recetasDisponibles([]), () => false);
    expect(todo.map((g) => g.id)).toEqual(GRUPOS_CLAUDE.map((g) => g.id));
    expect(todo.every((g) => g.recetas.length > 0)).toBe(true);
    const sin = galeriaDeClaude(recetasDisponibles([]), (f) => f === "anuncios");
    expect(sin.some((g) => g.id === "anunciar")).toBe(false);
    expect(sin.flatMap((g) => g.recetas).some((r) => r.funcion === "anuncios")).toBe(false);
  });
});

it("el enlace de conectar lleva el conector escrito a claude.ai", () => {
  const u = new URL(enlaceConectarClaude("https://calendario.test/"));
  expect(u.origin + u.pathname).toBe("https://claude.ai/customize/connectors");
  expect(u.searchParams.get("modal")).toBe("add-custom-connector");
  expect(u.searchParams.get("connectorUrl")).toBe("https://calendario.test/mcp");
  expect(new URL(enlaceConectarClaude("https://x.test", { equipo: true })).pathname).toBe("/admin-settings/connectors");
});
