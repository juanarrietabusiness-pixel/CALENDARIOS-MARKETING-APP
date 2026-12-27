import { describe, it, expect } from "vitest";
import { fraseDelCliente } from "./resumenCliente";

const r = (x) => ({ publicaciones: 0, porAprobar: 0, conCambios: 0, aprobadas: 0, publicadas: 0, incompletas: 0, ...x });

describe("fraseDelCliente: una frase por cliente y su urgencia (inicio de la agencia)", () => {
  it("los cambios pedidos van primero; después lo que falta preparar, enviar, lo que espera y lo que está al día", () => {
    const casos = [
      fraseDelCliente({ shareToken: "t" }, r({ publicaciones: 4, aprobadas: 4 }), "enero"),
      fraseDelCliente({ shareToken: "t" }, r({ publicaciones: 4, porAprobar: 3, aprobadas: 1 }), "enero"),
      fraseDelCliente({}, r({ publicaciones: 4, porAprobar: 4 }), "enero"),
      fraseDelCliente(null, r(), "enero"),
      fraseDelCliente({ shareToken: "t" }, r({ publicaciones: 4, conCambios: 1, porAprobar: 3 }), "enero"),
    ];
    expect(casos.map((c) => c.texto)).toEqual(["Al día", "3 esperan a tu cliente", "Falta enviar enero al cliente", "Falta preparar enero", "1 con cambios pedidos"]);
    expect([...casos].sort((a, b) => a.urgencia - b.urgencia).map((c) => c.tono)).toEqual(["mal", "falta", "falta", "espera", "bien"]);
  });

  it("un mes creado pero vacío falta por preparar, y una sola pendiente va en singular", () => {
    expect(fraseDelCliente({ shareToken: "t" }, r(), "marzo").texto).toBe("Falta preparar marzo");
    expect(fraseDelCliente({ shareToken: "t" }, r({ publicaciones: 1, porAprobar: 1 }), "marzo").texto).toBe("1 espera a tu cliente");
  });
});
