import { describe, it, expect } from "vitest";
import { planDelCiclo, presupuestoDelMes, canalSegundo, idDelPlanDelMes } from "./planCiclo.js";

const DOS = {
  tipo: "productos", destino: "whatsapp", cuenta: "historial", dosCanales: true, ticket: 40, invertir: 20, metaVentas: 5000,
  costos: [{ nombre: "Producto", pct: 40 }],
  canales: { web: { ticket: 60, metaVentas: 3000, invertir: 15 } },
};

describe("el plan de campañas con dos canales", () => {
  it("arma un ciclo por canal, cada uno con su inversión y su destino", () => {
    const wa = planDelCiclo({ negocio: DOS, mes: "2027-01" });
    const web = planDelCiclo({ negocio: DOS, mes: "2027-01", canal: "web" });
    expect(wa.dosCanales).toBe(true);
    expect(wa.canales).toEqual(["whatsapp", "web"]);
    expect(wa.canal).toBe("whatsapp");
    expect(wa.destino).toBe("whatsapp");
    expect(wa.inversion).toBe(1000);
    expect(web.canal).toBe("web");
    expect(web.destino).toBe("web");
    expect(web.inversion).toBe(450);
  });

  it("el ritmo de gasto se mide contra los dos ciclos", () => {
    const p = presupuestoDelMes({ negocio: DOS, mes: "2027-01" });
    expect(p.total).toBe(1450);
    expect(p.canales).toEqual({ whatsapp: 1000, web: 450 });
    // Con lo escrito a mano en el plan del segundo canal.
    expect(presupuestoDelMes({ negocio: DOS, mes: "2027-01", inversionSegundo: 600 }).total).toBe(1600);
  });

  it("un solo canal sigue como siempre", () => {
    const p = planDelCiclo({ negocio: { ...DOS, dosCanales: false }, mes: "2027-01" });
    expect(p.dosCanales).toBe(false);
    expect(p.canal).toBe("");
    expect(presupuestoDelMes({ negocio: { ...DOS, dosCanales: false }, mes: "2027-01" }).canales).toBeUndefined();
  });

  it("el plan del segundo canal se guarda aparte; el del principal, con el id de siempre", () => {
    expect(canalSegundo(DOS, "web")).toBe("web");
    expect(canalSegundo(DOS, "whatsapp")).toBe("");
    expect(canalSegundo({ ...DOS, dosCanales: false }, "web")).toBe("");
    expect(idDelPlanDelMes("c1", "2027-01")).toBe("ciclo-c1-2027-01");
    expect(idDelPlanDelMes("c1", "2027-01", "web")).toBe("ciclo-c1-2027-01-web");
  });
});
