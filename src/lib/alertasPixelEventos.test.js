import { describe, it, expect } from "vitest";
import { eventosPorSemana, alertasDeEventosDelPixel, EVENTOS_PIXEL, TOPE_SERIE, desdeDeLaSerie } from "./alertas3q.js";
import { UMBRALES_PIXEL } from "./umbrales3q.js";
import { sumarDias } from "./agenda.js";

const HOY = "2026-12-28";
const acciones = (a) => Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) }));
/** Una fila de la serie diaria por campaña: `dia` días antes de hoy (1 = ayer). */
const dia = (atras, a, { gasto = 10, campana = "800" } = {}) => ({ date_start: sumarDias(HOY, -atras), campaign_id: campana, campaign_name: "Tienda", objective: "OUTCOME_SALES", spend: String(gasto), impressions: "1000", actions: acciones(a) });
/** Dos semanas: lo mismo cada día de la anterior (`antes`) y de la actual (`ahora`). */
const dosSemanas = (antes, ahora, { gastoAntes = 10, gastoAhora = 10 } = {}) => [
  ...[14, 13, 12, 11, 10, 9, 8].map((d) => dia(d, antes, { gasto: gastoAntes })),
  ...[7, 6, 5, 4, 3, 2, 1].map((d) => dia(d, ahora, { gasto: gastoAhora })),
];

describe("los eventos de la web por semana, de la serie diaria que ya se lee (ni una llamada más)", () => {
  it("suma los 7 días hasta ayer y los 7 anteriores, cada evento por su tipo de acción", () => {
    const s = eventosPorSemana(dosSemanas({ landing_page_view: 100, view_content: 60, add_to_cart: 10, initiate_checkout: 5, purchase: 3 }, { landing_page_view: 90, view_content: 50, add_to_cart: 8, initiate_checkout: 4, purchase: 2 }), HOY);
    expect(s.anterior.eventos).toEqual({ visita: 700, producto: 420, carrito: 70, pago: 35, compra: 21 });
    expect(s.actual.eventos).toEqual({ visita: 630, producto: 350, carrito: 56, pago: 28, compra: 14 });
    expect(s.anterior.gasto).toBe(70);
    expect(s.actual.gasto).toBe(70);
  });

  it("hoy no cuenta (el día no ha terminado) ni lo de hace más de 14 días", () => {
    const filas = [dia(0, { purchase: 99 }), dia(15, { purchase: 99 }), dia(1, { purchase: 2 }), dia(8, { purchase: 5 })];
    const s = eventosPorSemana(filas, HOY);
    expect(s.actual.eventos.compra).toBe(2);
    expect(s.anterior.eventos.compra).toBe(5);
  });

  it("un evento que ningún día trajo es «sin dato» (null), y el gasto es sólo el de las campañas que llevan gente a la web", () => {
    const filas = [dia(9, { landing_page_view: 50 }), dia(2, { landing_page_view: 40 }), dia(2, { "onsite_conversion.messaging_conversation_started_7d": 9 }, { gasto: 500, campana: "801" })];
    const s = eventosPorSemana(filas, HOY);
    expect(s.actual.eventos).toMatchObject({ visita: 40, compra: null });
    expect(s.actual.gasto).toBe(10);
  });

  it("sin serie, cortada por el tope de filas o sin cubrir los 14 días, no se compara (null)", () => {
    expect(eventosPorSemana(null, HOY)).toBeNull();
    expect(eventosPorSemana([], "")).toBeNull();
    expect(eventosPorSemana(Array.from({ length: TOPE_SERIE }, () => dia(1, { purchase: 1 })), HOY)).toBeNull();
    expect(eventosPorSemana([dia(1, { purchase: 1 })], HOY, { desde: sumarDias(HOY, -4) })).toBeNull();
    // La serie del cron y la de la revisión empiezan 14 días atrás (o el 1 del mes, si es antes): siempre cubre.
    expect(eventosPorSemana([dia(1, { purchase: 1 })], HOY, { desde: desdeDeLaSerie(HOY) })).not.toBeNull();
    expect(desdeDeLaSerie("2027-01-03")).toBe("2026-12-20");
  });
});

describe("el aviso del píxel por evento: los últimos 7 días frente a los 7 anteriores", () => {
  const semanas = (antes, ahora, gasto = {}) => eventosPorSemana(dosSemanas(antes, ahora, gasto), HOY);
  const IGUAL = { landing_page_view: 100, view_content: 60, add_to_cart: 10, initiate_checkout: 5, purchase: 4 };

  it("dice cuál evento cayó, cuánto, por qué importa y qué mirar", () => {
    const [a] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, purchase: 2 }) });
    expect(a).toMatchObject({ tipo: "pixel-evento", termino: "pixel", nivel: "cuenta", grave: false, semaforo: { id: "vigilar", texto: "A vigilar" } });
    expect(a.titulo).toBe("El píxel registró un 50 % menos de compras que la semana anterior");
    expect(a.eventos).toEqual([{ id: "compra", nombre: "compras", antes: 28, ahora: 14, caida: 50 }]);
    expect(a.porque).toMatch(/compras \(de 28 a 14\)/);
    expect(a.porque).toMatch(/El gasto fue parecido/);
    // Lo de arriba no bajó: la gente llega igual; o cambió la página, o el evento dejó de enviarse.
    expect(a.porque).toMatch(/Los pagos iniciados no bajaron, así que la gente sigue llegando igual/);
    expect(a.porque).toMatch(/Es lo que busca la campaña de ventas/);
    expect(a.pasos[0]).toMatch(/haz una compra de prueba.*«Purchase»/);
    expect(a.pasos).toHaveLength(3);
    expect(a.donde).toMatch(/Administrador de eventos/);
    expect(a.clave).toBe("pixel:evento:compra");
  });

  it("varios a la vez van en UNA alerta, y si alguno se hunde (60 % o más) es grave: va a la campana", () => {
    const [a, ...mas] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, initiate_checkout: 3, purchase: 1 }) });
    expect(mas).toEqual([]);
    expect(a.eventos.map((e) => e.id)).toEqual(["pago", "compra"]);
    expect(a.titulo).toBe("El píxel registró menos pagos iniciados (−40 %) y compras (−75 %) que la semana anterior");
    expect(a).toMatchObject({ grave: true, semaforo: { id: "mala" } });
    expect(a.clave).toBe("pixel:evento:pago+compra");
  });

  it("un evento que esta semana no vino es 0: justo lo que pasa cuando deja de enviarse", () => {
    const sinCarrito = { landing_page_view: 100, view_content: 60, initiate_checkout: 5, purchase: 4 };
    const [a] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, sinCarrito) });
    expect(a.eventos).toEqual([{ id: "carrito", nombre: "agregados al carrito", antes: 70, ahora: 0, caida: 100 }]);
    expect(a.grave).toBe(true);
    expect(a.pasos[0]).toMatch(/agrega algo al carrito.*«AddToCart»/);
  });

  it("una caída de un 20 % o menos no avisa, y con poco volumen tampoco (de 6 a 2 es ruido)", () => {
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, landing_page_view: 81 }) })).toEqual([]);
    const pocos = { landing_page_view: 100, purchase: 2 }; // 14 compras en la semana anterior: menos del mínimo
    expect(UMBRALES_PIXEL.minimo).toBe(20);
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(pocos, { landing_page_view: 100, purchase: 0 }) })).toEqual([]);
    // Lo que SUBE nunca avisa.
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, purchase: 9 }) })).toEqual([]);
  });

  it("si se gastó menos y todo bajó a la par, no es del píxel: no avisa; si la caída es mayor que la del gasto, sí", () => {
    const mitad = { landing_page_view: 50, view_content: 30, add_to_cart: 5, initiate_checkout: 3, purchase: 2 };
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, mitad, { gastoAntes: 10, gastoAhora: 5 }) })).toEqual([]);
    const [a] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...mitad, purchase: 0 }, { gastoAntes: 10, gastoAhora: 5 }) });
    expect(a.eventos.map((e) => e.id)).toEqual(["compra"]);
    expect(a.porque).toMatch(/Se gastó un 50 % menos, pero la caída es mayor que eso/);
  });

  it("sólo para quien vende por la web, y sin las dos semanas no dice nada", () => {
    const s = semanas(IGUAL, { ...IGUAL, purchase: 0 });
    expect(alertasDeEventosDelPixel({ web: false, semanas: s })).toEqual([]);
    expect(alertasDeEventosDelPixel({ web: true, semanas: null })).toEqual([]);
    expect(alertasDeEventosDelPixel()).toEqual([]);
    expect(EVENTOS_PIXEL.map((e) => e.id)).toEqual(["visita", "producto", "carrito", "pago", "compra"]);
  });
});
