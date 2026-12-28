import { describe, it, expect } from "vitest";
import { compilarFormula, evaluarFormula, limpiarMetrica, limpiarColumnas, ErrorFormula, CONJUNTOS_DE_LA_CASA, GRUPOS_COLUMNAS, VARIABLES_FORMULA, conjuntoPorDefecto } from "./columnasAnuncios.js";
import { COLUMNAS, columnaDe, tonoDeMetrica, variablesDeFila, piezasDeLosAnuncios, conPiezas } from "./arbolCampanas.js";

const COSTO_VENTA = "[Importe gastado] ÷ ([Conversaciones iniciadas] × [Tasa de cierre])";

describe("la fórmula de una métrica propia", () => {
  it("se lee como se escribe: corchetes, coma decimal, × ÷ y paréntesis, con la precedencia de siempre", () => {
    const { ast, variables } = compilarFormula(COSTO_VENTA);
    expect(variables.sort()).toEqual(["conversaciones", "gasto", "tasaCierre"]);
    expect(evaluarFormula(ast, { gasto: 120, conversaciones: 60, tasaCierre: 0.05 })).toBeCloseTo(40);
    expect(evaluarFormula(compilarFormula("[Importe gastado] + 2 × 3").ast, { gasto: 1 })).toBe(7);
    expect(evaluarFormula(compilarFormula("[importe   GASTADO] * 1,5").ast, { gasto: 2 })).toBe(3);
    expect(evaluarFormula(compilarFormula("-[Compras] + 10").ast, { compras: 4 })).toBe(6);
  });

  it("una cifra que falta o dividir entre cero da «—» (null), no un número inventado", () => {
    const { ast } = compilarFormula(COSTO_VENTA);
    expect(evaluarFormula(ast, { gasto: 120, conversaciones: 0, tasaCierre: 0.05 })).toBeNull();
    expect(evaluarFormula(ast, { gasto: 120, conversaciones: 60, tasaCierre: null })).toBeNull();
  });

  it("lo que no se entiende lo dice en español, y nunca se evalúa como código", () => {
    for (const [f, msg] of [
      ["", /Escribe/], ["[Importe gastado", /corchete/], ["[Ventas]", /no es una cifra/], ["([Compras]", /paréntesis/],
      ["[Compras] )", /Sobra/], ["[Compras] [Alcance]", /Falta una operación/], ["2 + 3", /al menos una cifra/],
      ["[Compras] * alert(1)", /no se entiende/], ["[Compras] ++", /a medias|dos operaciones/], ["1,2,3 * [Compras]", /no es un número/],
    ]) expect(() => compilarFormula(f), f).toThrow(msg);
    expect(() => compilarFormula("x")).toThrow(ErrorFormula);
  });

  it("limpiarMetrica: nombre, formato, decimales, mejor y el umbral sólo si es un número", () => {
    expect(limpiarMetrica({ nombre: " Costo por venta real ", formula: COSTO_VENTA, formato: "dinero", decimales: 7, umbral: "20,5" }))
      .toEqual({ nombre: "Costo por venta real", formula: COSTO_VENTA, formato: "dinero", decimales: 2, mejor: "menos", umbral: 20.5 });
    expect(limpiarMetrica({ nombre: "X", formula: "[Compras]", formato: "raro", mejor: "mas", umbral: "" })).toEqual({ nombre: "X", formula: "[Compras]", formato: "numero", decimales: 2, mejor: "mas" });
    expect(() => limpiarMetrica({ formula: "[Compras]" })).toThrow(/nombre/);
  });
});

describe("los conjuntos de columnas", () => {
  it("toda columna de los grupos y de los conjuntos de la casa existe, y cada variable de las fórmulas sale de algún sitio", () => {
    for (const g of GRUPOS_COLUMNAS) for (const id of g.columnas) expect(COLUMNAS[id], id).toBeTruthy();
    for (const c of CONJUNTOS_DE_LA_CASA) for (const id of c.columnas) expect(COLUMNAS[id], `${c.id}: ${id}`).toBeTruthy();
    const vars = variablesDeFila({ nivel: "campana", referencia: { ref: 1 }, ventanas: { 30: {} } }, 30, { tasaCierre: 5 });
    for (const v of VARIABLES_FORMULA.filter((x) => x.de)) expect(v.id in vars, v.id).toBe(true);
    expect(vars.tasaCierre).toBe(0.05);
  });

  it("limpiarColumnas quita lo desconocido y lo repetido, y deja las métricas propias que existen", () => {
    expect(limpiarColumnas(["gasto", "m:1", "m:9", "gasto", "nada"], { conocidas: Object.keys(COLUMNAS), metricas: [{ id: "1" }] })).toEqual(["gasto", "m:1"]);
    expect(() => limpiarColumnas(["nada"], { conocidas: Object.keys(COLUMNAS) })).toThrow(/al menos una/);
  });

  it("una métrica propia como columna: su valor sale de la fórmula y avisa si pasa del umbral", () => {
    const metricas = [{ id: "1", nombre: "Costo por venta real", formato: "dinero", decimales: 2, mejor: "menos", umbral: 20, ast: compilarFormula(COSTO_VENTA).ast }];
    const col = columnaDe("m:1", { metricas, tasaCierre: 5 });
    const fila = { nivel: "campana", ventanas: { 30: { gasto: 60, conversaciones: 50 } } };
    expect(col).toMatchObject({ nombre: "Costo por venta real", unidad: "dinero", propia: true });
    expect(col.valor(fila, 30)).toBeCloseTo(24);
    expect(tonoDeMetrica(col, 24)).toBe("pierde");
    expect(tonoDeMetrica(col, 14)).toBe("bien");
    expect(columnaDe("m:2", { metricas })).toBeNull();
  });

  it("el nivel de consciencia y el ángulo de un anuncio salen de la pieza que usa", () => {
    const piezas = piezasDeLosAnuncios({ publicaciones: [{ post: { nivel: "problema", angulo: "Dormir toda la noche", titulo: "Reel" }, anuncios: [{ id: "902" }] }] });
    const arbol = conPiezas([{ id: "800", conjuntos: [{ id: "901", anuncios: [{ id: "902", nivel: "anuncio" }, { id: "903", nivel: "anuncio" }] }] }], piezas);
    const [a, b] = arbol[0].conjuntos[0].anuncios;
    expect(COLUMNAS.nivel.valor(a)).toBe("Consciente del problema");
    expect(COLUMNAS.angulo.valor(a)).toBe("Dormir toda la noche");
    expect(COLUMNAS.nivel.valor(b)).toBeNull();
  });
});

describe("el conjunto inicial, según lo que hacen las campañas que se ven", () => {
  it("con un solo canal, el suyo; con varios y sin escoger, el de todos (sin mezclar % de mensajes, ROAS y formularios)", () => {
    expect(conjuntoPorDefecto("")).toBe("3q-whatsapp");
    expect(conjuntoPorDefecto("", ["whatsapp"])).toBe("3q-whatsapp");
    expect(conjuntoPorDefecto("", ["web"])).toBe("3q-web");
    expect(conjuntoPorDefecto("", ["formulario"])).toBe("3q-formulario");
    expect(conjuntoPorDefecto("", ["whatsapp", "formulario"])).toBe("3q-mixto");
    expect(conjuntoPorDefecto("", ["whatsapp", "web", "formulario"])).toBe("3q-mixto");
    // El canal escogido manda.
    expect(conjuntoPorDefecto("web", ["whatsapp", "web"])).toBe("3q-web");
    expect(conjuntoPorDefecto("formulario", ["whatsapp", "formulario"])).toBe("3q-formulario");
    expect(conjuntoPorDefecto("whatsapp", ["whatsapp", "web"])).toBe("3q-whatsapp");
  });

  it("los conjuntos de la casa de formularios y de todos los canales existen, con columnas que existen", () => {
    const porId = Object.fromEntries(CONJUNTOS_DE_LA_CASA.map((c) => [c.id, c]));
    expect(porId["3q-formulario"]).toMatchObject({ nombre: "3Q · Formularios" });
    expect(porId["3q-formulario"].columnas).toContain("pctDatos");
    expect(porId["3q-formulario"].columnas).not.toContain("pctMensajes");
    expect(porId["3q-mixto"]).toMatchObject({ nombre: "3Q · Todos los canales" });
    for (const id of ["pctMensajes", "roas", "pctDatos"]) expect(porId["3q-mixto"].columnas).not.toContain(id);
    expect(porId["3q-mixto"].columnas).toContain("pctResultado");
    for (const c of CONJUNTOS_DE_LA_CASA) for (const id of c.columnas) expect(COLUMNAS[id], `${c.id}: ${id}`).toBeTruthy();
    expect(GRUPOS_COLUMNAS.find((g) => g.id === "formulario").columnas).toEqual(["clientes", "pctDatos"]);
  });
});
