import { describe, it, expect } from "vitest";
import { explicarErrorDeAnuncios } from "./erroresMeta.js";

describe("los errores de Meta, en español", () => {
  it("por código: el papel en la cuenta, el bloqueo temporal y el modo de desarrollo", () => {
    expect(explicarErrorDeAnuncios({ codigo: 273, mensaje: "This Ads API call requires the user to be admin" })).toMatch(/no es administrador ni anunciante.*Meta dijo: «This Ads API call/);
    expect(explicarErrorDeAnuncios({ codigo: 368 })).toMatch(/bloqueó esta acción por un tiempo/);
    expect(explicarErrorDeAnuncios({ codigo: 100, subcodigo: 1885183, mensaje: "development mode" })).toMatch(/modo de desarrollo/);
  });

  it("por palabras de la frase de Meta, en inglés o en español", () => {
    expect(explicarErrorDeAnuncios({ codigo: 100, titulo: "No payment method", detalle: "Add a valid payment method." })).toMatch(/forma de pago válida.*Facturación.*«No payment method: Add a valid payment method\.»/);
    expect(explicarErrorDeAnuncios({ codigo: 100, mensaje: "El presupuesto es demasiado bajo" })).toMatch(/mínimo que pide Meta/);
    expect(explicarErrorDeAnuncios({ codigo: 100, mensaje: "The Instagram account is not connected" })).toMatch(/Instagram no está conectada/);
  });

  it("lo que no reconoce se deja como lo dice Meta", () => {
    expect(explicarErrorDeAnuncios({ codigo: 100, mensaje: "Something unexpected" })).toBe("");
    expect(explicarErrorDeAnuncios()).toBe("");
  });
});

describe("el código completo, el nivel y la ruta", () => {
  it("el código completo manda sobre el código a secas", async () => {
    const { explicarErrorDeAnuncios } = await import("./erroresMeta.js");
    expect(explicarErrorDeAnuncios({ codigo: 100, subcodigo: 33, mensaje: "Unsupported get request" })).toMatch(/no encuentra ese objeto.*Usuarios/);
    expect(explicarErrorDeAnuncios({ codigo: 100, subcodigo: 1359188 })).toMatch(/forma de pago válida.*Facturación y pagos/);
    // El mismo 100 sin subcódigo conocido sigue por las palabras.
    expect(explicarErrorDeAnuncios({ codigo: 100, subcodigo: 999, mensaje: "budget is too low" })).toMatch(/mínimo que pide Meta/);
  });

  it("dice en qué nivel se quedó la creación y que no quedó nada a medias", async () => {
    const { dondeFallo } = await import("./erroresMeta.js");
    expect(dondeFallo("campana")).toMatch(/no se creó nada/);
    expect(dondeFallo("conjunto")).toMatch(/CONJUNTO.*No quedó nada a medias/);
    expect(dondeFallo("anuncio")).toMatch(/ANUNCIO/);
    expect(dondeFallo(undefined)).toBe("");
  });
});
