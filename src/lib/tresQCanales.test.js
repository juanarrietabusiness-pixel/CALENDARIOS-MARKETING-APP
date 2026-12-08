import { describe, it, expect } from "vitest";
import { canalDeCampana, q1DeCuenta, tipoDeResultado, alertasGraves } from "./tresQ.js";
import { alertasDeDestino, alertasDelPixel } from "./alertas3q.js";
import { agruparPorCanal } from "./ventasSemana.js";
import { ACCION_MENSAJE } from "./anuncios.js";

// Un cliente que vende por WhatsApp y por la web: una campaña de interacción a WhatsApp y una de ventas en la web.
const mensajes = (n) => [{ action_type: ACCION_MENSAJE, value: String(n) }];
const compras = (n) => [{ action_type: "purchase", value: String(n) }];
const WA = { campaign_id: "1", objective: "OUTCOME_ENGAGEMENT", spend: "100", impressions: "10000", actions: mensajes(50) };
const WEB = { campaign_id: "2", objective: "OUTCOME_SALES", spend: "300", impressions: "20000", actions: compras(20), action_values: [{ action_type: "purchase", value: "1800" }] };
const WA_VENTAS = { campaign_id: "3", objective: "OUTCOME_SALES", spend: "50", impressions: "5000", actions: mensajes(30) };

describe("dos canales en la revisión 3Q", () => {
  it("cada campaña va a su canal", () => {
    expect(canalDeCampana("OUTCOME_ENGAGEMENT", WA)).toBe("whatsapp");
    expect(canalDeCampana("OUTCOME_SALES", WEB)).toBe("web");
    // Ventas que empieza conversaciones (Ventas con WhatsApp): WhatsApp.
    expect(canalDeCampana("OUTCOME_SALES", WA_VENTAS)).toBe("whatsapp");
    // Ventas sin nada todavía: lo que busca, la web.
    expect(canalDeCampana("OUTCOME_SALES", { actions: [] })).toBe("web");
    expect(canalDeCampana("OUTCOME_AWARENESS", WA)).toBe("");
  });

  it("una de ventas sin resultados todavía se espera como compra", () => {
    expect(tipoDeResultado(null, "OUTCOME_SALES", "ambos")).toBe("compra");
    expect(tipoDeResultado(null, "OUTCOME_SALES", "whatsapp")).toBe("conversacion");
  });

  it("la Q1 de cada canal sólo suma sus campañas", () => {
    const filas = { 30: [WA, WEB, WA_VENTAS], 14: [WA, WEB, WA_VENTAS], 7: [WA, WEB, WA_VENTAS] };
    const numeros = { conversacion: { valor: 3, objetivo: 3 }, compra: { valor: 20, objetivo: 20, roasEquilibrio: 3 } };
    const wa = q1DeCuenta(filas, { destino: "whatsapp", numeros, mixto: true });
    const web = q1DeCuenta(filas, { destino: "web", numeros, mixto: true });
    expect(wa.canal).toBe("whatsapp");
    expect(wa.ventanas[30].gasto).toBe(150);
    expect(wa.ventanas[30].conversaciones).toBe(80);
    expect(web.canal).toBe("web");
    expect(web.ventanas[30].gasto).toBe(300);
    expect(web.ventanas[30].compras).toBe(20);
    expect(web.ventanas[30].estado).toBe("sano");
  });

  it("la alerta grave juzga la de ventas en la web por compra, no por conversación", () => {
    const campanas = [{ id: "2", name: "Ventas web", status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_SALES", created_time: "2026-01-01", ayer: 10 }];
    const semana = [{ campaign_id: "2", spend: "100", actions: [] }];
    const numeros = { conversacion: { valor: 1 }, compra: { valor: 20 } };
    const [a] = alertasGraves({ campanas, semana, numeros, destino: "ambos", hoy: "2026-12-08" });
    expect(a.texto).toContain("sin una compra");
    expect(a.texto).toContain("20");
  });

  it("el destino roto de una campaña de la web habla de compras", () => {
    const filas = [];
    for (let d = 1; d <= 14; d++) {
      const fecha = `2026-12-${String(d).padStart(2, "0")}`;
      const tarde = d >= 5;
      filas.push({ date_start: fecha, campaign_id: "2", campaign_name: "Ventas web", objective: "OUTCOME_SALES", spend: "20", impressions: "2000", clicks: "40", inline_link_clicks: "40", actions: tarde ? [{ action_type: "link_click", value: "40" }] : [{ action_type: "link_click", value: "40" }, { action_type: "purchase", value: "2" }] });
    }
    const alertas = alertasDeDestino({ filas, hoy: "2026-12-08", tipo: "ambos" });
    const roto = alertas.find((x) => x.tipo === "destino-roto");
    expect(roto).toBeTruthy();
    expect(roto.nombreResultado).toBe("compras");
    expect(roto.canal).toBe("web");
  });
});

describe("las ventas de la semana con dos canales", () => {
  it("la pauta de WhatsApp sin la de la web, y la web con lo del píxel", () => {
    const filas = [
      { date_start: "2026-11-30", campaign_id: "1", spend: "70", actions: mensajes(20) },
      { date_start: "2026-11-30", campaign_id: "2", spend: "100", actions: compras(3), action_values: [{ action_type: "purchase", value: "240" }] },
    ];
    const canal = { 1: "whatsapp", 2: "web" };
    const r = agruparPorCanal(filas, { accion: ACCION_MENSAJE, compra: ["purchase"], semanas: ["2026-11-30"], canalDe: (f) => canal[f.campaign_id] });
    expect(r.whatsapp["2026-11-30"]).toEqual({ gasto: 70, conversaciones: 20 });
    expect(r.web["2026-11-30"]).toEqual({ gasto: 100, compras: 3, valor: 240 });
  });
});

describe("la salud del píxel", () => {
  const ahora = Date.parse("2026-12-08T12:00:00Z");
  it("sólo para quien vende por la web", () => {
    expect(alertasDelPixel({ web: false, pixeles: [] })).toEqual([]);
    expect(alertasDelPixel({ web: true, pixeles: null })).toEqual([]);
  });
  it("sin píxel, grave", () => {
    expect(alertasDelPixel({ web: true, pixeles: [], ahora })[0].tipo).toBe("pixel-sin");
  });
  it("callado más de 48 horas, grave; al día, nada", () => {
    const viejo = alertasDelPixel({ web: true, pixeles: [{ id: "1", ultimo: "2026-12-05T12:00:00Z" }], ahora });
    expect(viejo[0].tipo).toBe("pixel-callado");
    expect(viejo[0].titulo).toContain("3 días");
    expect(alertasDelPixel({ web: true, pixeles: [{ id: "1", ultimo: "2026-12-08T10:00:00Z" }], ahora })).toEqual([]);
  });
  it("la web gasta y no registra compras: a vigilar", () => {
    const a = alertasDelPixel({ web: true, pixeles: [{ id: "1", ultimo: "2026-12-08T10:00:00Z" }], ahora, web7: { gasto: 100, compras: 0 }, costoCompra: 20 });
    expect(a[0].tipo).toBe("pixel-sin-compras");
    expect(a[0].grave).toBe(false);
  });
});
