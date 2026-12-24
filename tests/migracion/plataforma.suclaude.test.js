import { describe, it, expect } from "vitest";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { AVANZADAS, herramientasParaEmpresa, resultadoParaEmpresa, instruccionesNegocio, textoDeEmpresa } from "../../worker/lib/mcpEmpresa.js";
import { instruccionesPara } from "../../worker/rutas/mcp.js";
import { ACCIONES_CLAUDE, RECETAS_AVANZADAS } from "../../src/lib/accionesClaude.js";
import { RECETAS_CASA } from "../../src/lib/recetas.js";

// El Claude de una empresa en modo negocio (0095): menos herramientas, un manual corto, y la agencia sin cambiar.

const NOMBRES = HERRAMIENTAS_MCP.map((h) => h.name);
const nombradas = (t) => NOMBRES.filter((n) => new RegExp(`\\b${n}\\b`).test(t));
const negocio = { empresa: { nombre: "Dulces", modo: "negocio" } };
const completo = { empresa: { nombre: "Dulces", modo: "completo" } };

describe("lo que ve", () => {
  it("la agencia recibe la MISMA lista y el MISMO resultado, sin copiarlos", () => {
    const r = { content: [{ type: "text", text: "quien lleva la agencia" }] };
    for (const u of [{}, { empresa: null }]) {
      expect(herramientasParaEmpresa(u, HERRAMIENTAS_MCP)).toBe(HERRAMIENTAS_MCP);
      expect(resultadoParaEmpresa(u, r)).toBe(r);
    }
  });

  it("lo escondido existe de verdad; en completo está todo", () => {
    expect([...AVANZADAS].filter((n) => !NOMBRES.includes(n))).toEqual([]);
    expect(herramientasParaEmpresa(completo, HERRAMIENTAS_MCP)).toHaveLength(NOMBRES.length);
    expect(herramientasParaEmpresa(negocio, HERRAMIENTAS_MCP)).toHaveLength(NOMBRES.length - AVANZADAS.size);
  });

  it("ninguna acción de la galería pide una herramienta escondida, ni su manual la nombra", () => {
    for (const a of ACCIONES_CLAUDE) expect(nombradas(a.instrucciones).filter((n) => AVANZADAS.has(n)), a.id).toEqual([]);
    const texto = instruccionesNegocio({ empresa: "Dulces", origen: "https://x.test", marcas: [{ id: "1", name: "Dulces" }] });
    expect(nombradas(texto).filter((n) => AVANZADAS.has(n))).toEqual([]);
    expect(texto).not.toMatch(/quien lleva la agencia|agencia Juancito/);
    for (const id of RECETAS_AVANZADAS) expect(RECETAS_CASA.some((r) => r.id === id), id).toBe(true);
  });

  it("los textos nuestros le hablan a ella; los suyos no se tocan", () => {
    expect(textoDeEmpresa("los aprueba quien lleva la agencia")).toBe("los aprueba quien administra este espacio");
    expect(textoDeEmpresa("Somos una agencia de viajes")).toBe("Somos una agencia de viajes");
    const con = herramientasParaEmpresa(completo, HERRAMIENTAS_MCP).filter((h) => /quien lleva la agencia|[Cc]lientes de la agencia/.test(h.description));
    expect(con.map((h) => h.name)).toEqual([]);
  });
});

describe("su manual", () => {
  it("con una marca lleva los enlaces de SU calendario; apagados los anuncios, no los nombra", () => {
    const opciones = { modo: "negocio", origen: "https://x.test", marcas: [{ id: "1", name: "Dulces de Marta" }], apagada: () => false };
    const t = instruccionesPara("Dulces de Marta", "America/Panama", opciones);
    expect(t).toContain("https://x.test/cliente/dulces-de-marta/resultados");
    expect(t).toContain("ver_anuncios");
    expect(t.length).toBeLessThan(5_000);
    expect(instruccionesPara("Dulces", "America/Panama", { ...opciones, apagada: (f) => f === "anuncios" })).not.toMatch(/ver_anuncios|plan_de_campanas/);
  });
  it("en completo, el de siempre con el trato y los enlaces", () => {
    const t = instruccionesPara("Dulces", undefined, { modo: "completo", origen: "https://x.test", marcas: [] });
    expect(t).toContain("CÓMO HABLARLE");
    expect(t).toContain("EL MÉTODO DE JUANCITO ADS VIVE EN EL CALENDARIO");
  });
});
