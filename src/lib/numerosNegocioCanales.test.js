import { describe, it, expect } from "vitest";
import {
  limpiarNegocio, negocioDelCanal, repartoDeCanales, canalesDe, vendeEnDosCanales, alCanal, numeroMagicoDelCliente,
  objetivo, equilibrio,
} from "./numerosNegocio.js";

// Un negocio que vende por WhatsApp (el principal) y por la web, cada canal con su ticket, su meta y su % a invertir.
const DOS = {
  destino: "whatsapp", dosCanales: true, ticket: 40, invertir: 20, metaVentas: 5000, fijos: 1000,
  costos: [{ nombre: "Producto", pct: 40 }],
  canales: { web: { ticket: 60, metaVentas: 3000, invertir: 15, costos: [{ nombre: "Producto", pct: 40 }, { nombre: "Envío", pct: 8 }] } },
};

describe("dos canales: WhatsApp y web a la vez", () => {
  it("lo de un solo canal queda idéntico (no aparece nada nuevo al limpiar)", () => {
    const n = limpiarNegocio({ destino: "web", ticket: 50, canales: { web: { ticket: 70 } }, repartoFijos: 30 });
    expect(n.dosCanales).toBeUndefined();
    expect(n.canales).toBeUndefined();
    expect(n.repartoFijos).toBeUndefined();
    expect(canalesDe(n)).toEqual(["web"]);
    expect(negocioDelCanal(n, "whatsapp")).toEqual(n);
  });

  it("limpia lo de cada canal: la tasa de cierre sólo en WhatsApp", () => {
    const n = limpiarNegocio({ ...DOS, canales: { web: { ticket: 60, tasaCierre: 10, modo: "inventado" }, whatsapp: { tasaCierre: 8 } } });
    expect(n.canales.web).toEqual({ ticket: { valor: 60, origen: "agencia" } });
    expect(n.canales.whatsapp).toEqual({ tasaCierre: { valor: 8, origen: "agencia" } });
    expect(limpiarNegocio(n)).toEqual(n);
    expect(vendeEnDosCanales(n)).toBe(true);
  });

  it("reparte el presupuesto por lo que pide la meta de cada canal y los fijos igual", () => {
    // WhatsApp: 5000 × 20 % = 1000; web: 3000 × 15 % = 450.
    const r = repartoDeCanales(DOS);
    expect(r.map((f) => [f.canal, f.presupuesto, f.de])).toEqual([["whatsapp", 1000, "meta-ventas"], ["web", 450, "meta-ventas"]]);
    expect(r[0].pct + r[1].pct).toBeCloseTo(100, 5);
    expect(r[0].fijos + r[1].fijos).toBeCloseTo(1000, 1);
    expect(r[0].fijos).toBeCloseTo(689.66, 2);
  });

  it("el reparto de fijos escrito manda sobre el del presupuesto", () => {
    const r = repartoDeCanales({ ...DOS, repartoFijos: 30 });
    expect(r.find((f) => f.canal === "whatsapp").fijos).toBe(300);
    expect(r.find((f) => f.canal === "web").fijos).toBe(700);
  });

  it("el canal segundo no hereda la meta ni el presupuesto del principal", () => {
    const sinMetaWeb = { ...DOS, presupuesto: 900, canales: { web: { ticket: 60 } } };
    const web = negocioDelCanal(sinMetaWeb, "web");
    expect(web.metaVentas).toBeUndefined();
    expect(web.presupuesto).toBeUndefined();
    expect(web.invertir.valor).toBe(20);
    expect(negocioDelCanal(sinMetaWeb, "whatsapp").presupuesto.valor).toBe(900);
  });

  it("cada canal con su modo y sus costos: la web mide sólo la pauta y suma el envío", () => {
    const web = negocioDelCanal(DOS, "web");
    const wa = negocioDelCanal(DOS, "whatsapp");
    expect(web.destino).toBe("web");
    expect(web.modo).toBe("plataforma");
    expect(web.costos).toHaveLength(2);
    expect(web.tasaCierre).toBeUndefined();
    expect(wa.modo).toBe("negocio");
    expect(wa.costos).toHaveLength(1);
  });

  it("el número mágico sale del canal de cada tipo de campaña", () => {
    const conversacion = numeroMagicoDelCliente(DOS, { objetivoCampana: "mensajes" });
    const compra = numeroMagicoDelCliente(DOS, { objetivoCampana: "ventas" });
    // WhatsApp: 40 × 20 % × 5 % = 0,40 por conversación. Web: 60 × 15 % = 9 por compra.
    expect(conversacion.valor).toBe(0.4);
    expect(conversacion.destino).toBe("whatsapp");
    expect(compra.valor).toBe(9);
    expect(compra.destino).toBe("web");
    // Igual que si se calcula sobre el canal suelto.
    expect(numeroMagicoDelCliente(negocioDelCanal(DOS, "web"), { objetivoCampana: "ventas" }).valor).toBe(9);
  });

  it("el equilibrio de cada canal carga sólo su parte de los fijos", () => {
    const solo = equilibrio(negocioDelCanal(DOS, "web"));
    const conTodos = equilibrio({ ...negocioDelCanal(DOS, "web"), fijos: 1000 });
    expect(solo.fijos).toBeCloseTo(310.34, 2);
    expect(solo.roas).toBeLessThan(conTodos.roas);
  });

  it("las cuentas sueltas de un negocio de dos canales son las del principal", () => {
    expect(objetivo(DOS).costoCompra).toBe(8);
    expect(alCanal(DOS).destino).toBe("whatsapp");
    expect(alCanal(DOS, { objetivoCampana: "ventas" }).destino).toBe("web");
  });

  it("la tasa medida por el enlace de ventas manda sobre la escrita del canal", () => {
    const n = { ...DOS, tasaCierre: { valor: 9, origen: "medida" }, canales: { ...DOS.canales, whatsapp: { tasaCierre: 3 } } };
    expect(negocioDelCanal(n, "whatsapp").tasaCierre.valor).toBe(9);
  });
});
