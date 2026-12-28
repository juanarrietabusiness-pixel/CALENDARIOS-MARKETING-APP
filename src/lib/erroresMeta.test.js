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
