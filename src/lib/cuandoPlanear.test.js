import { describe, it, expect } from "vitest";
import { rangosParaPlanear, rangoInicial } from "./cuandoPlanear.js";

const de = (hoy, id, mes) => { const { desde, hasta } = rangosParaPlanear(hoy, mes).find((r) => r.id === id); return [desde, hasta]; };

describe("qué días se planean", () => {
  it("la semana va de lunes a domingo y puede partir el año", () => {
    expect(de("2026-12-30", "semana")).toEqual(["2026-12-30", "2027-01-03"]);
    expect(de("2026-12-30", "proxima")).toEqual(["2027-01-04", "2027-01-10"]);
    expect(rangosParaPlanear("2026-12-27").some((r) => r.id === "semana")).toBe(false); // domingo
    expect(de("2026-12-27", "proxima")).toEqual(["2026-12-28", "2027-01-03"]);
  });
  it("la quincena y el mes", () => {
    expect(de("2027-02-03", "quincena")).toEqual(["2027-02-03", "2027-02-15"]);
    expect(de("2027-02-20", "quincena")).toEqual(["2027-03-01", "2027-03-15"]);
    expect(de("2026-12-27", "otro-mes")).toEqual(["2027-01-01", "2027-01-31"]);
    expect(de("2027-01-10", "abierto", { year: 2027, month: 4 })).toEqual(["2027-05-01", "2027-05-31"]);
  });
  it("con cuál se empieza", () => {
    const r = (hoy, que, mes) => rangoInicial(rangosParaPlanear(hoy, mes), hoy, que, mes);
    expect(r("2027-02-01", "semana")).toBe("semana");
    expect(r("2027-02-06", "semana")).toBe("proxima"); // sábado
    expect(r("2027-02-10", "mes")).toBe("mes");
    expect(r("2027-02-26", "mes")).toBe("otro-mes");
    expect(r("2027-02-10", "mes", { year: 2027, month: 2 })).toBe("otro-mes");
    expect(r("2027-02-10", "mes", { year: 2027, month: 6 })).toBe("abierto");
  });
});
