import { describe, it, expect } from "vitest";
import { eventosPorSemana, alertasDeEventosDelPixel, alertasDelPixel, pixelesQueSeMiran, EVENTOS_PIXEL, TOPE_SERIE, desdeDeLaSerie } from "./alertas3q.js";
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
  // Por semana: 700 visitas, 420 vistas de producto, 140 al carrito, 70 pagos iniciados y 56 compras.
  const IGUAL = { landing_page_view: 100, view_content: 60, add_to_cart: 20, initiate_checkout: 10, purchase: 8 };

  it("dice cuál evento cayó, cuánto, por qué importa y qué mirar", () => {
    const [a] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, purchase: 4 }) });
    expect(a).toMatchObject({ tipo: "pixel-evento", termino: "pixel", nivel: "cuenta", grave: false, semaforo: { id: "vigilar", texto: "A vigilar" } });
    expect(a.titulo).toBe("El píxel registró un 50 % menos de compras que la semana anterior");
    expect(a.eventos).toEqual([{ id: "compra", nombre: "compras", antes: 56, ahora: 28, caida: 50 }]);
    expect(a.porque).toMatch(/compras \(de 56 a 28\)/);
    expect(a.porque).toMatch(/El gasto fue parecido/);
    // Lo de arriba no bajó: la gente llega igual; o cambió la página, o el evento dejó de enviarse.
    expect(a.porque).toMatch(/Los pagos iniciados no bajaron, así que la gente sigue llegando igual/);
    expect(a.porque).toMatch(/Es lo que busca la campaña de ventas/);
    expect(a.pasos[0]).toMatch(/haz una compra de prueba.*«Purchase»/);
    expect(a.pasos).toHaveLength(3);
    expect(a.donde).toMatch(/Administrador de eventos/);
    expect(a.clave).toBe("pixel:evento:compra");
    expect(a.desaparecio).toBeUndefined();
  });

  it("varios a la vez van en UNA alerta, y si alguno se hunde (60 % o más) es grave: va a la campana", () => {
    const [a, ...mas] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, initiate_checkout: 6, purchase: 2 }) });
    expect(mas).toEqual([]);
    expect(a.eventos.map((e) => e.id)).toEqual(["pago", "compra"]);
    expect(a.titulo).toBe("El píxel registró menos pagos iniciados (−40 %) y compras (−75 %) que la semana anterior");
    expect(a).toMatchObject({ grave: true, semaforo: { id: "mala" } });
    expect(a.clave).toBe("pixel:evento:pago+compra");
  });

  it("un evento que se venía registrando y DESAPARECE (cero en 7 días) es la alerta fuerte: grave, a la campana", () => {
    const sinCarrito = { landing_page_view: 100, view_content: 60, initiate_checkout: 10, purchase: 8 };
    const [a, ...mas] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, sinCarrito) });
    expect(mas).toEqual([]);
    expect(a).toMatchObject({ tipo: "pixel-evento", grave: true, desaparecio: true, semaforo: { id: "mala" } });
    expect(a.titulo).toBe("El píxel dejó de registrar agregados al carrito: ninguno en 7 días (la semana anterior, 140)");
    expect(a.eventos).toEqual([{ id: "carrito", nombre: "agregados al carrito", antes: 140, ahora: 0, caida: 100, desaparecio: true }]);
    // Su propia clave: aunque ayer ya se hubiera avisado de una caída, la desaparición vuelve a sonar.
    expect(a.clave).toBe("pixel:desaparece:carrito");
    expect(a.porque).toMatch(/pase a cero de golpe casi nunca es que la gente dejó de hacerlo/);
    expect(a.porque).toMatch(/Las vistas de producto siguen llegando/);
    expect(a.pasos[0]).toMatch(/agrega algo al carrito.*«AddToCart»/);
    expect(a.pasos[2]).toMatch(/no juzgues los anuncios de la web con estos días/);
    // Dos a la vez, en una sola alerta; lo que sólo bajó viaja con ella, sin la marca.
    const [dos] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, initiate_checkout: 0, purchase: 0 }) });
    expect(dos.titulo).toBe("El píxel dejó de registrar pagos iniciados y compras: cero en 7 días");
    expect(dos.clave).toBe("pixel:desaparece:pago+compra");
    const [mixto] = alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, initiate_checkout: 0, purchase: 4 }) });
    expect(mixto.clave).toBe("pixel:desaparece:pago");
    expect(mixto.eventos.map((e) => [e.id, Boolean(e.desaparecio)])).toEqual([["pago", true], ["compra", false]]);
    // Para desaparecer hace falta que se viniera registrando: con 7 la semana anterior no suena; con 14, sí.
    expect(UMBRALES_PIXEL.desaparece).toBe(10);
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas({ landing_page_view: 100, purchase: 1 }, { landing_page_view: 100, purchase: 0 }) })).toEqual([]);
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas({ landing_page_view: 100, purchase: 2 }, { landing_page_view: 100, purchase: 0 }) })[0]).toMatchObject({ desaparecio: true, grave: true });
    // Si se dejó de gastar casi todo, que no haya compras no es del píxel.
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas({ landing_page_view: 100, purchase: 2 }, { landing_page_view: 10, purchase: 0 }, { gastoAntes: 10, gastoAhora: 1 }) })).toEqual([]);
  });

  it("la alarma de CAÍDA sólo con 50 eventos o más la semana anterior; una caída de un 20 % o menos tampoco avisa", () => {
    expect(UMBRALES_PIXEL.minimo).toBe(50);
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, landing_page_view: 81 }) })).toEqual([]);
    // 42 compras la semana anterior y 21 ésta: la mitad, pero con menos de 50 es ruido.
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas({ landing_page_view: 100, purchase: 6 }, { landing_page_view: 100, purchase: 3 }) })).toEqual([]);
    // Con 56 la semana anterior, la misma caída sí avisa.
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas({ landing_page_view: 100, purchase: 8 }, { landing_page_view: 100, purchase: 4 }) })).toHaveLength(1);
    // Lo que SUBE nunca avisa.
    expect(alertasDeEventosDelPixel({ web: true, semanas: semanas(IGUAL, { ...IGUAL, purchase: 9 }) })).toEqual([]);
  });

  it("si se gastó menos y todo bajó a la par, no es del píxel: no avisa; si la caída es mayor que la del gasto, sí", () => {
    const mitad = { landing_page_view: 50, view_content: 30, add_to_cart: 10, initiate_checkout: 5, purchase: 4 };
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

describe("con varios píxeles en la cuenta se mira el que USAN las campañas", () => {
  const ahora = new Date("2026-12-28T15:00:00Z");
  const VIEJO = { id: "1", nombre: "Viejo", ultimo: "2026-10-01T00:00:00Z" };
  const TIENDA = { id: "2", nombre: "Tienda", ultimo: "2026-12-28T14:00:00Z" };

  it("con uno solo no hay nada que escoger; con varios, el de los conjuntos encendidos", () => {
    expect(pixelesQueSeMiran({ pixeles: [TIENDA], enUso: [] })).toEqual({ mirados: [TIENDA], sabe: true, aviso: "" });
    expect(pixelesQueSeMiran({ pixeles: [VIEJO, TIENDA], enUso: ["2"] })).toEqual({ mirados: [TIENDA], sabe: true, aviso: "" });
    // Un id que no es de esta cuenta no cuenta como «saberlo».
    expect(pixelesQueSeMiran({ pixeles: [VIEJO, TIENDA], enUso: ["999"] }).sabe).toBe(false);
  });

  it("si el que usan las campañas calló, se avisa aunque otro de la cuenta siga registrando", () => {
    // Antes: con que UNO registrara, todo parecía bien.
    expect(alertasDelPixel({ web: true, pixeles: [VIEJO, TIENDA], ahora })).toEqual([]);
    const [a] = alertasDelPixel({ web: true, pixeles: [VIEJO, TIENDA], enUso: ["1"], ahora });
    expect(a).toMatchObject({ tipo: "pixel-callado", pixelId: "1" });
    expect(a.titulo).toBe("El píxel «Viejo» que usan las campañas no registra nada desde hace 88 días");
    // Y si el que usan sigue vivo, el viejo callado no molesta.
    expect(alertasDelPixel({ web: true, pixeles: [VIEJO, TIENDA], enUso: ["2"], ahora })).toEqual([]);
  });

  it("si no se sabe cuál usan, se miran todos y se dice: «confirma cuál usan las campañas»", () => {
    const m = pixelesQueSeMiran({ pixeles: [VIEJO, TIENDA], enUso: [] });
    expect(m).toMatchObject({ sabe: false, mirados: [VIEJO, TIENDA] });
    expect(m.aviso).toMatch(/tiene 2 píxeles y no se pudo saber cuál usan las campañas/);
    const [a] = alertasDelPixel({ web: true, pixeles: [VIEJO, { ...TIENDA, ultimo: "2026-11-01T00:00:00Z" }], ahora });
    expect(a).toMatchObject({ tipo: "pixel-callado", varios: true });
    expect(a.porque).toMatch(/Confirma cuál usan/);
  });
});
