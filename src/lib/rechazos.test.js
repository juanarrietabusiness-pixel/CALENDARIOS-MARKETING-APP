import { describe, it, expect } from "vitest";
import { explicarRechazo, rechazoDelAnuncio } from "./rechazos.js";

describe("un anuncio rechazado, explicado", () => {
  it("lo que no está rechazado no se explica", () => {
    expect(explicarRechazo({ estado: "ACTIVE" })).toBeNull();
    expect(explicarRechazo({})).toBeNull();
  });

  it("rechazado por políticas: el motivo de Meta tal cual, qué corregir y que se sube como anuncio nuevo", () => {
    const r = explicarRechazo({ estado: "DISAPPROVED", feedback: { global: { "Personal Attributes": "Ads must not assert or imply personal attributes." } } });
    expect(r.tipo).toBe("politicas");
    expect(r.motivos).toEqual(["Personal Attributes: Ads must not assert or imply personal attributes."]);
    expect(r.frase).toMatch(/por sus políticas.*Personal Attributes/);
    expect(r.pasos[0]).toMatch(/habla del producto/);
    expect(r.pasos.join(" ")).toMatch(/anuncio NUEVO desde Anuncios → Crear/);
    expect(r.pasos.join(" ")).toMatch(/Solicitar revisión/);
  });

  it("rechazado sin motivo escrito: lo dice y manda a la columna «Entrega»", () => {
    const r = explicarRechazo({ estado: "DISAPPROVED" });
    expect(r.motivos).toEqual([]);
    expect(r.frase).toMatch(/columna «Entrega»/);
    // Dos pasos de qué mirar (texto, pieza y página; la causa oficial) y los dos de siempre (corregir, pedir revisión).
    expect(r.pasos).toHaveLength(4);
  });

  it("con problemas técnicos: no es por lo que dice el anuncio, y no hace falta crearlo de nuevo", () => {
    const r = rechazoDelAnuncio({ effective_status: "WITH_ISSUES", issues_info: [{ level: "AD", error_summary: "Payment method failed", error_message: "Update your billing information." }] });
    expect(r.tipo).toBe("tecnico");
    expect(r.frase).toMatch(/no por lo que dice.*Payment method failed/);
    expect(r.pasos[0]).toMatch(/Facturación/);
    expect(r.pasos.at(-1)).toMatch(/vuelve a salir solo/);
  });

  it("los motivos se recortan y no pasan de tres", () => {
    const largo = "x".repeat(500);
    const r = explicarRechazo({ estado: "DISAPPROVED", feedback: { global: { A: largo, B: "b", C: "c", D: "d" } } });
    expect(r.motivos).toHaveLength(3);
    expect(r.motivos[0].length).toBeLessThanOrEqual(300);
  });
});

describe("las causas probables, la cuenta restringida y el tercer caso", () => {
  it("con el texto del anuncio ordena las causas probables con la frase exacta y dice que la oficial es la de Meta", async () => {
    const { explicarRechazo } = await import("./rechazos.js");
    const r = explicarRechazo({ estado: "DISAPPROVED", feedback: { global: { "Personal attributes": "Ads must not assert personal attributes." } }, textos: ["¿Tienes sobrepeso? Baja 10 kilos en 2 semanas, garantizado", "Detox"] });
    expect(r.tipo).toBe("politicas");
    expect(r.causas.length).toBeGreaterThanOrEqual(2);
    const pasos = r.pasos.join(" ");
    expect(pasos).toMatch(/causas más probables, por el texto y en este orden: 1\)/);
    expect(pasos).toMatch(/Calidad de la cuenta/);
    expect(pasos).toMatch(/imagen o el video.*antes y después.*página a la que lleva/s);
  });

  it("sin texto no inventa causas: manda a mirar el texto, la pieza y la página", async () => {
    const { explicarRechazo } = await import("./rechazos.js");
    const r = explicarRechazo({ estado: "DISAPPROVED" });
    expect(r.causas).toEqual([]);
    expect(r.pasos.join(" ")).toMatch(/Meta mira tres cosas juntas.*Calidad de la cuenta/s);
  });

  it("la cuenta restringida es un tercer caso: se resuelve primero y no se abre otra cuenta", async () => {
    const { explicarRechazo } = await import("./rechazos.js");
    const r = explicarRechazo({ estado: "WITH_ISSUES", issues: [{ error_summary: "Ad account restricted", error_message: "Your account is restricted from advertising." }] });
    expect(r.tipo).toBe("cuenta");
    expect(r.frase).toMatch(/restricción, no por el anuncio/);
    expect(r.pasos.join(" ")).toMatch(/Calidad de la cuenta.*No abras otra cuenta/s);
  });
});
