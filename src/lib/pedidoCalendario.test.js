import { describe, it, expect } from "vitest";
import { pedirAlCalendario, tomarPedido } from "./pedidoCalendario";

describe("el pedido al calendario", () => {
  it("lo toma sólo el calendario de ese cliente, y una vez", () => {
    pedirAlCalendario("a", "planear");
    expect(tomarPedido("b")).toBe(null);
    expect(tomarPedido("a")).toBe("planear");
    expect(tomarPedido("a")).toBe(null);
  });
});
