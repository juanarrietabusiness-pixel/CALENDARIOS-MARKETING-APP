import { describe, it, expect } from "vitest";
import { loQueFalta, simulacionDelPlan, frenteAlMagico, CASI_MAGICO, AYUDA_SIMULADOR } from "./planCompleto";
import { MODOS_SIMULADOR } from "./numerosNegocio";

describe("lo que le falta al plan", () => {
  const plan = {
    campanas: [
      { id: "presentacion", nombreEtapa: "Presentación", faltan: { n: 2 }, anuncios: [
        { slot: "presentacion:a1", pieza: { postId: "p1" }, textos: null },
        { slot: "presentacion:a2", pieza: { postId: "p2" }, textos: { textos: ["Hola"], titulos: ["T"], descripcion: "D" } },
        { slot: "presentacion:a3", pieza: null, nuevo: true, textos: null },
      ] },
      { id: "evaluacion", nombreEtapa: "Evaluación", faltan: { n: 0 }, anuncios: [{ slot: "evaluacion:a1", pieza: { postId: "p3" }, textos: { textos: ["Hola"], titulos: ["T"], descripcion: "D" } }] },
    ],
    avisos: [{ codigo: "sin-numeros", grave: true, texto: "x" }, { codigo: "otra", grave: false, texto: "y" }],
  };
  it("junta los textos que faltan (sólo de anuncios con pieza), las piezas por producir y lo rojo", () => {
    const f = loQueFalta(plan);
    expect(f.textos).toEqual(["presentacion:a1"]);
    expect(f.piezas).toBe(2);
    expect(f.graves).toHaveLength(1);
    expect(f.porCampana).toEqual([{ id: "presentacion", nombre: "Presentación", textos: ["presentacion:a1"], piezas: 2 }]);
    expect(f.listo).toBe(false);
    expect(f.resumen).toMatch(/1 anuncio sin textos, 2 piezas por producir, 1 cosa en rojo/);
  });
  it("un plan completo lo dice; sin plan, nada", () => {
    const completo = loQueFalta({ campanas: [plan.campanas[1]], avisos: [] });
    expect(completo).toMatchObject({ listo: true, textos: [], piezas: 0 });
    expect(completo.resumen).toMatch(/completo/);
    expect(loQueFalta(null)).toMatchObject({ listo: false, resumen: "" });
  });
});

describe("el simulador dentro del plan", () => {
  const negocio = { destino: "whatsapp", ticket: { valor: 100, origen: "cliente" }, metaVentas: { valor: 5000, origen: "agencia" }, tasaCierre: { valor: 10, origen: "agencia" } };
  const lectura = { gasto: 400, cpm: 5, frecuencia: 2, clicsUnicos: 3000, impresiones: 100000, pctMensajes: 20 };
  const plan = { destino: "whatsapp", inversion: 1000 };

  it("usa el dinero DEL PLAN con las métricas de la cuenta y compara con el número mágico y la meta", () => {
    const s = simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 1 } });
    expect(s.gasto).toBe(1000);
    expect(s.faltan).toEqual([]);
    // 1000 / 5 × 1000 = 200.000 impresiones × 3 % × 20 % = 1.200 conversaciones a 0,83.
    expect(s.filas[1].resultados).toBeCloseTo(1200, 4);
    expect(s.filas[1].costo).toBeCloseTo(1000 / 1200, 6);
    expect(s.filas[1].ventas).toBeCloseTo(1200 * 0.1 * 100, 4);
    expect(s.filas[1]).toMatchObject({ frente: "dentro", llega: true });
    // El conservador (CTR y conversión -20 %, CPM +20 %) sale más caro que el número mágico: se avisa.
    expect(s.filas[0].costo).toBeGreaterThan(1);
    expect(s.veredicto.tono).toBe("aviso");
  });

  it(`frente al número mágico hay tres estados: cumple, casi cumple (hasta ${CASI_MAGICO} % más caro) y no cumple`, () => {
    expect(frenteAlMagico(1, 1)).toBe("dentro");
    expect(frenteAlMagico(1.2, 1)).toBe("casi");
    expect(frenteAlMagico(1.21, 1)).toBe("fuera");
    expect(frenteAlMagico(1, null)).toBeNull();
    expect(frenteAlMagico(0, 1)).toBeNull();
    // Lo esperado cuesta 0,83: con un número mágico de 0,75 queda un 11 % por encima (casi cumple, se avisa);
    // con 0,5, lejos (en rojo).
    const casi = simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 0.75 } });
    expect(casi.filas[1].frente).toBe("casi");
    expect(casi.veredicto).toMatchObject({ tono: "aviso" });
    expect(casi.veredicto.texto).toMatch(/casi cumple/);
    expect(simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 0.5 } }).filas[1].frente).toBe("fuera");
    // Lo esperado cumple y el flojo queda por poco encima: se dice, sin alarma.
    // (El flojo cuesta 0,83 × 1,2 ÷ 0,64 = 1,56: con 1,4 de número mágico queda un 12 % por encima.)
    const flojo = simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 1.4 } });
    expect(flojo.filas.map((f) => f.frente)).toEqual(["casi", "dentro", "dentro"]);
    expect(flojo.veredicto.tono).toBe("ok");
  });

  it("cada dato trae qué es, en una frase, y dónde se ve en Meta; las columnas del resultado también", () => {
    const s = simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 1 } });
    for (const c of s.campos) {
      expect(c.que.length).toBeGreaterThan(10);
      expect(c.donde).toMatch(/«.+»/);
    }
    expect(s.campos.find((c) => c.id === "cpm").donde).toMatch(/columna «CPM/);
    expect(s.ayuda.map((a) => a.id)).toEqual(["resultados", "costo", "ventas"]);
    expect(s.ayuda[0].nombre).toBe("Conversaciones");
    // A la web, las de compras.
    const web = simulacionDelPlan({ plan: { destino: "web", inversion: 1000 }, lectura: null, negocio: { destino: "web" } });
    expect(web.ayuda[0].nombre).toBe("Compras");
    expect(web.campos.every((c) => c.que && c.donde)).toBe(true);
    // Ningún dato de los dos modos del plan se queda sin explicar.
    for (const m of MODOS_SIMULADOR.filter((x) => x.id === "conversaciones" || x.id === "compras")) {
      for (const c of m.campos) expect(AYUDA_SIMULADOR[c], c).toBeTruthy();
    }
  });

  it("con temporada, el dinero es el total del mes; lo escrito encima manda sobre lo de la cuenta", () => {
    const s = simulacionDelPlan({ plan: { ...plan, total: { mes: 1500 } }, lectura, negocio, entradas: { cpm: "10" } });
    expect(s.gasto).toBe(1500);
    expect(s.campos.find((c) => c.id === "cpm")).toMatchObject({ valor: 10, origen: "escrito" });
    expect(s.filas[1].resultados).toBeCloseTo(900, 4);
  });

  it("sin métricas no inventa: dice qué falta; fuera del número mágico, en rojo; sin llegar a la meta, se avisa", () => {
    const sin = simulacionDelPlan({ plan, lectura: null, negocio });
    expect(sin.filas).toEqual([]);
    expect(sin.faltan).toEqual(expect.arrayContaining(["cpm", "ctrUnico", "pctConversion"]));
    expect(simulacionDelPlan({ plan, lectura, negocio, numeroMagico: { valor: 0.5 } }).veredicto.tono).toBe("mal");
    const corta = simulacionDelPlan({ plan, lectura, negocio: { ...negocio, metaVentas: { valor: 50000, origen: "agencia" } }, numeroMagico: { valor: 5 } });
    expect(corta.filas[1].llega).toBe(false);
    expect(corta.veredicto.tono).toBe("aviso");
    expect(simulacionDelPlan({ plan: { destino: "whatsapp" }, lectura, negocio }).veredicto.texto).toMatch(/no tiene presupuesto/);
  });

  it("a la web simula compras y lo vendido es el valor de las compras", () => {
    const s = simulacionDelPlan({
      plan: { destino: "web", inversion: 1000 }, negocio: { destino: "web", ticket: { valor: 100, origen: "cliente" } },
      lectura: { cpm: 10, frecuencia: 2, ctrSaliente: 2, pctVisitas: 70, pctCompras: 4, compras: 10, valorCompras: 1000 }, numeroMagico: { valor: 30 },
    });
    expect(s.modo).toBe("compras");
    expect(s.filas[1].resultados).toBeCloseTo(56, 4);
    expect(s.filas[1].ventas).toBeCloseTo(5600, 2);
    expect(s.filas[1].frente).toBe("dentro");
  });
});
