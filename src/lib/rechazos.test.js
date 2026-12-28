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
    expect(r.pasos).toHaveLength(2);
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
