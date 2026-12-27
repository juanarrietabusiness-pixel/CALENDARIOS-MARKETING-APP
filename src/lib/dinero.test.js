import { describe, it, expect } from "vitest";
import { dineroEn, hayDinero, numeroDeDinero } from "./dinero.js";

describe("leer dinero en cualquier moneda", () => {
  it("los símbolos y las palabras de cada país", () => {
    const casos = [["Desde $25", 25], ["a S/ 45.90", 45.9], ["sólo 39,95 €", 39.95], ["€15", 15], ["RD$1,500", 1500], ["₡12.500", 12500], ["Bs 80", 80],
      ["₲150.000", 150000], ["Q75", 75], ["L. 350", 350], ["B/. 3.50", 3.5], ["45 soles", 45], ["$ 25.900", 25900], ["100 pesos", 100], ["C$ 250", 250], ["$U 990", 990], ["R$ 49,90", 49.9]];
    for (const [t, v] of casos) expect(dineroEn(t).map((d) => d.valor), t).toEqual([v]);
  });
  it("lo que no es dinero no lo es", () => {
    for (const t of ["Q4 del 2026", "talla L 10", "3 cuotas", "a las 10", "2x1", "de 9 a 5", "100% algodón"]) expect(hayDinero(t), t).toBe(false);
  });
  it("un importe con símbolo y palabra cuenta una vez", () => {
    expect(dineroEn("$20 dólares").map((d) => d.valor)).toEqual([20]);
  });
  it("miles y decimales", () => {
    expect([numeroDeDinero("1,250.00"), numeroDeDinero("1.250,00"), numeroDeDinero("25,5"), numeroDeDinero("1.250.000")]).toEqual([1250, 1250, 25.5, 1250000]);
    expect(numeroDeDinero("abc")).toBeNaN();
  });
});
