import { describe, it, expect } from "vitest";
import { planParaCrecer, tareaDeSubida, textoDelPlanParaCrecer, diaCorto, CRECER } from "./planCrecer.js";

const HOY = "2027-01-10";
const conjunto = (id, extra = {}) => ({
  id, nombre: `Conjunto ${id}`, presupuestoDiario: 10, enlace: "",
  veredicto: { id: "escalar", sugerencia: { diarioActual: 10, diarioNuevo: 12 } },
  ventanas: { 7: { gasto: 70, resultados: 20, costoPorResultado: 3.5, frecuencia: 1.4 } },
  ...extra,
});
const campana = (conjuntos, extra = {}) => ({ id: "c1", nombre: "Presentación", cbo: false, presupuestoDiario: null, referencia: { ref: 6 }, conjuntos, ...extra });

describe("el plan para crecer", () => {
  it("lo sano con resultados de sobra sube de a 20 %, cada 5 días, y nunca pasa del doble", () => {
    const p = planParaCrecer({ campanas: [campana([conjunto("s1")])], hoy: HOY });
    expect(p.listas).toHaveLength(1);
    const l = p.listas[0];
    expect(l.pasos.map((x) => [x.fecha, x.de, x.a])).toEqual([
      ["2027-01-10", 10, 12], ["2027-01-15", 12, 14.4], ["2027-01-20", 14.4, 17.28],
    ]);
    // La cuarta subida (20,74) pasaría del doble (20): ahí se corta.
    expect(l.corte).toBe("tope");
    expect(l.tope).toBe(10 * CRECER.topeVeces);
    expect(l.aqui).toBe(true);
    expect(l.estado).toBe("Lista para la primera subida hoy.");
    expect(p.resumen).toBe("1 lista para subir.");
    expect(p.hay).toBe(true);
  });

  it("si se cambió hace poco, la primera subida espera sus días", () => {
    const p = planParaCrecer({ campanas: [campana([conjunto("s1")])], hoy: HOY, presupuestos: { s1: { antes: 8.33, despues: 10, fecha: "2027-01-08" } } });
    expect(p.listas[0].espera).toBe(true);
    expect(p.listas[0].pasos[0].fecha).toBe("2027-01-13");
    expect(p.listas[0].estado).toMatch(/Se cambió el 8 ene: la próxima subida toca el 13 ene/);
  });

  it("no se pasa del presupuesto del mes que aprobó el cliente", () => {
    // 360 al mes son 12 al día: sólo cabe una subida (de 10 a 12).
    const p = planParaCrecer({ campanas: [campana([conjunto("s1")])], hoy: HOY, presupuestoMes: { total: 360 } });
    expect(p.listas[0].pasos).toHaveLength(1);
    expect(p.listas[0].corte).toBe("mes");
    expect(p.techoMes).toEqual({ total: 360, diario: 12, usado: 10 });
    // Sin hueco ninguno: no se sube, se dice que hay que acordar más inversión.
    const lleno = planParaCrecer({ campanas: [campana([conjunto("s1")])], hoy: HOY, presupuestoMes: { total: 300 } });
    expect(lleno.listas).toEqual([]);
    expect(lleno.lados[0].texto).toMatch(/ya no cabe en el presupuesto del mes/);
    // Sin presupuesto no se propone abrir públicos: primero se acuerda la inversión.
    expect(lleno.lados[0].opciones).toBeUndefined();
  });

  it("tras una subida hecha aquí, si cuesta más que el número mágico se propone volver al de antes", () => {
    const s = conjunto("s1", { presupuestoDiario: 12, veredicto: { id: "vigilar" }, ventanas: { 7: { gasto: 84, resultados: 10, costoPorResultado: 8.4, frecuencia: 1.6 } } });
    const p = planParaCrecer({ campanas: [campana([s])], hoy: HOY, presupuestos: { s1: { antes: 10, despues: 12, fecha: "2027-01-05" } } });
    expect(p.volver).toHaveLength(1);
    expect(p.volver[0].anterior).toBe(10);
    expect(p.volver[0].texto).toMatch(/Vuelve a 10,00\sUS\$ al día/);
    // Recién subido (menos de 3 días): todavía no se juzga.
    const pronto = planParaCrecer({ campanas: [campana([s])], hoy: HOY, presupuestos: { s1: { antes: 10, despues: 12, fecha: "2027-01-09" } } });
    expect(pronto.volver).toEqual([]);
    // Si alguien ya lo cambió por fuera (el presupuesto de hoy no es el de la subida), no se propone.
    const otro = planParaCrecer({ campanas: [campana([{ ...s, presupuestoDiario: 15 }])], hoy: HOY, presupuestos: { s1: { antes: 10, despues: 12, fecha: "2027-01-05" } } });
    expect(otro.volver).toEqual([]);
  });

  it("lo que funciona pero cansó a su público crece hacia los lados, no hacia arriba", () => {
    const p = planParaCrecer({ campanas: [campana([conjunto("s1", { veredicto: { id: "duplicar" } })])], hoy: HOY });
    expect(p.listas).toEqual([]);
    expect(p.lados[0].texto).toMatch(/duplícalo con un público nuevo/);
    // Antes de apagarlo se refresca con anuncios nuevos, y dice QUÉ público nuevo probar, uno a la vez.
    expect(p.lados[0].texto).toMatch(/refréscalo: súbele dos o tres anuncios nuevos/);
    expect(p.lados[0].motivo).toBe("cansado");
    expect(p.lados[0].opciones).toHaveLength(4);
    expect(p.lados[0].opciones.join(" ")).toMatch(/Intereses parecidos.*más abierto.*OTRA fuente.*otras fechas/s);
  });

  it("lo que no está sano no se sube, y dice por qué", () => {
    const p = planParaCrecer({ campanas: [campana([conjunto("s1", { veredicto: { id: "apagar" } }), conjunto("s2", { veredicto: { id: "pronto" } })])], hoy: HOY });
    expect(p.hay).toBe(false);
    expect(p.resumen).toBe("Nada para subir todavía.");
    expect(p.noListas.map((x) => x.porque)).toEqual(["Cuesta más que el número mágico: no se le sube.", "Aún no hay datos suficientes para saber si funciona."]);
  });

  it("con el presupuesto en la campaña, la unidad es la campaña y se sube en el Ads Manager", () => {
    const c = campana([conjunto("s1", { presupuestoDiario: null })], { cbo: true, presupuestoDiario: 20, veredicto: { id: "escalar" }, ventanas: { 7: { costoPorResultado: 3, frecuencia: 1.2 } } });
    const p = planParaCrecer({ campanas: [c], hoy: HOY });
    expect(p.listas[0]).toMatchObject({ nivel: "campana", aqui: false, diario: 20 });
  });

  it("avisa cuando la cuenta depende de un solo conjunto", () => {
    const grande = conjunto("s1", { ventanas: { 7: { gasto: 90, resultados: 20, costoPorResultado: 3.5, frecuencia: 1.4 } } });
    const chico = conjunto("s2", { veredicto: { id: "sano" }, ventanas: { 7: { gasto: 10, resultados: 2, costoPorResultado: 5, frecuencia: 1.1 } } });
    const p = planParaCrecer({ campanas: [campana([grande, chico])], hoy: HOY });
    expect(p.concentracion).toMatchObject({ nombre: "Conjunto s1", parte: 90, unico: false });
    // Repartido, no avisa.
    const parejo = planParaCrecer({ campanas: [campana([conjunto("s1"), conjunto("s2")])], hoy: HOY });
    expect(parejo.concentracion).toBeNull();
    // Un solo conjunto y nada que crecer: sin ruido.
    const solo = planParaCrecer({ campanas: [campana([conjunto("s1", { veredicto: { id: "sano" } })])], hoy: HOY });
    expect(solo.concentracion).toBeNull();
  });

  it("la tarea de cada subida y el texto para Claude", () => {
    const p = planParaCrecer({ campanas: [campana([conjunto("s1")])], hoy: HOY });
    expect(tareaDeSubida(p.listas[0], p.listas[0].pasos[0])).toMatch(/^Anuncios: revisar «Conjunto s1» y, si sigue por debajo del número mágico, subir de 10,00\sUS\$ a 12,00\sUS\$ al día$/);
    const t = textoDelPlanParaCrecer(p);
    expect(t).toMatch(/PLAN PARA CRECER \(nada sube solo/);
    expect(t).toMatch(/SUBIR «Conjunto s1».*10 ene: 12,00\sUS\$ · 15 ene: 14,40\sUS\$/);
    expect(textoDelPlanParaCrecer({ hay: false })).toBe("");
    expect(diaCorto("2027-03-04")).toBe("4 mar");
  });
});
