import { describe, it, expect } from "vitest";
import { cifras3q, eventosWeb, sumarFilas } from "./tresQ.js";
import { recorridoWeb, recorridoFormulario, recorridoDeFila, tieneRecorrido, PASOS_RECORRIDO, ARREGLO_DEL_CORTE, NOTA_REFERENCIAS } from "./recorridoWeb.js";
import { UMBRALES_RECORRIDO, UMBRALES_FORMULARIO } from "./umbrales3q.js";

// Una fila de /insights de una campaña de ventas en la web, con los eventos que Meta da en `actions`.
const fila = (a, extra = {}) => ({
  spend: "100", impressions: "20000", clicks: "500", unique_inline_link_clicks: "400",
  actions: Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) })), ...extra,
});
const V = "OUTCOME_SALES";
const c = (a) => cifras3q(fila(a), V);

describe("los pasos de la web salen de `actions` (sin pedir nada nuevo a Meta)", () => {
  it("lee cada paso por su tipo de acción, también los del píxel (offsite_conversion.fb_pixel_*)", () => {
    expect(eventosWeb(fila({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 27, initiate_checkout: 9, purchase: 3 })))
      .toEqual({ clic: 420, visita: 300, producto: 200, carrito: 27, pago: 9, compra: 3 });
    expect(eventosWeb(fila({ "offsite_conversion.fb_pixel_view_content": 50, "offsite_conversion.fb_pixel_initiate_checkout": 4, "offsite_conversion.fb_pixel_add_to_cart": 8, "offsite_conversion.fb_pixel_purchase": 2 })))
      .toMatchObject({ producto: 50, carrito: 8, pago: 4, compra: 2 });
    // El «omni_» manda si viene: no se suma con el del píxel (son la misma cuenta dicha dos veces).
    expect(eventosWeb(fila({ omni_view_content: 60, view_content: 55, "offsite_conversion.fb_pixel_view_content": 50 })).producto).toBe(60);
  });

  it("lo que la fila no trae es «sin dato» (null), nunca 0", () => {
    const e = eventosWeb(fila({ landing_page_view: 300 }));
    expect(e).toEqual({ clic: null, visita: 300, producto: null, carrito: null, pago: null, compra: null });
    expect(eventosWeb(null).compra).toBeNull();
  });

  it("`cifras3q` trae ver producto, iniciar el pago y el recorrido, y varias filas se suman", () => {
    const x = c({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 27, initiate_checkout: 9, purchase: 3 });
    expect(x).toMatchObject({ vistasProducto: 200, pagosIniciados: 9, carritos: 27, compras: 3 });
    expect(x.embudo).toEqual({ clic: 420, visita: 300, producto: 200, carrito: 27, pago: 9, compra: 3 });
    const suma = cifras3q(sumarFilas([fila({ view_content: 10, initiate_checkout: 1 }), fila({ view_content: 5 })]), V);
    expect(suma.embudo).toMatchObject({ producto: 15, pago: 1, compra: null });
  });
});

describe("el recorrido: cuántos, qué parte pasa y dónde se pierde más gente", () => {
  it("cada paso con su cantidad y el % que pasa del anterior", () => {
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 44, initiate_checkout: 24, purchase: 8 }));
    expect(r.pasos.map((p) => p.id)).toEqual(PASOS_RECORRIDO.map((p) => p.id));
    expect(r.pasos.map((p) => p.cantidad)).toEqual([420, 300, 200, 44, 24, 8]);
    expect(r.pasos.map((p) => p.pasa)).toEqual([null, 71.4, 66.7, 22, 54.5, 33.3]);
    // Cada paso lleva al lado su referencia de partida.
    expect(r.pasos.map((p) => p.esperado)).toEqual([null, 70, 25, 20, 50, 30]);
    expect(r.estado).toBe("bien");
    expect(r.peor).toBeNull();
    expect(r.cortes).toEqual([]);
    expect(r.frase).toMatch(/De cada 100 que llegan a la página, 2,7 compran/);
  });

  it("«De cada 100 que llegan, 9 agregan al carrito y ninguno inicia el pago»: el problema está en la página", () => {
    const base = c({ link_click: 420, landing_page_view: 300, add_to_cart: 27, initiate_checkout: 4, purchase: 2 });
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 300, add_to_cart: 27 }), { base, dias: 7 });
    expect(r.estado).toBe("pierde");
    expect(r.peor).toMatchObject({ de: "carrito", a: "pago", pasa: 0, sinRegistro: false });
    expect(r.frase).toMatch(/^De cada 100 que llegan a la página, 9 agregan al carrito y ninguno inicia el pago\./);
    expect(r.frase).toMatch(/El problema está en la página, no en el anuncio/);
    // El pago existe (llegó en los 30 días) y en esta ventana no vino: es un 0 de verdad.
    expect(r.pasos.find((p) => p.id === "pago")).toMatchObject({ cantidad: 0, sinDato: false });
  });

  it("lo que más se pierde no es el paso con menos gente, sino el que queda más por debajo de lo esperable", () => {
    // De ver el producto al carrito pasa el 1,5 % (la referencia es 20 %): ahí, aunque arriba se caiga más gente en número.
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 3, initiate_checkout: 1, purchase: 1 }));
    expect(r.peor).toMatchObject({ de: "producto", a: "carrito", pasa: 1.5, esperado: UMBRALES_RECORRIDO.esperado.carrito });
    expect(r.frase).toMatch(/67 ven un producto y 1 agrega al carrito/);
  });

  it("si lo que falla es llegar a la página, cuenta desde el clic", () => {
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 90, view_content: 60, add_to_cart: 5, purchase: 2 }));
    expect(r.peor).toMatchObject({ de: "clic", a: "visita" });
    expect(r.frase).toMatch(/^De cada 100 que dan clic, sólo 21 llegan a la página\./);
  });

  it("un paso que Meta no da es «sin dato»: se salta y no se inventa un 0", () => {
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 300, add_to_cart: 30, purchase: 9 }));
    expect(r.pasos.find((p) => p.id === "producto")).toMatchObject({ cantidad: null, sinDato: true, pasa: null });
    expect(r.pasos.find((p) => p.id === "pago")).toMatchObject({ cantidad: null, sinDato: true });
    // El carrito se compara con las visitas (lo que hay antes con dato); la compra, con el carrito.
    expect(r.pasos.find((p) => p.id === "carrito")).toMatchObject({ desde: "visita", pasa: 10 });
    expect(r.pasos.find((p) => p.id === "compra")).toMatchObject({ desde: "carrito", pasa: 30 });
    expect(r.estado).toBe("bien");
  });

  it("si tras un paso con gente el siguiente no tiene ningún registro, lo dice (o nadie lo da, o no se mide)", () => {
    const r = recorridoWeb(c({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 27, initiate_checkout: 9 }));
    expect(r.peor).toMatchObject({ de: "pago", a: "compra", sinRegistro: true });
    expect(r.pasos.find((p) => p.id === "compra").sinDato).toBe(true);
    expect(r.frase).toMatch(/3 inician el pago y no hay registro de que alguno compre/);
    expect(r.frase).toMatch(/O ese paso no se está midiendo/);
  });

  it("con poca gente llegando dice que aún no se sabe", () => {
    const r = recorridoWeb(c({ link_click: 60, landing_page_view: 40, add_to_cart: 0 }), { dias: 7 });
    expect(r.estado).toBe("pocos");
    expect(r.peor).toBeNull();
    expect(r.frase).toMatch(/Todavía llegó poca gente \(60 clics en 7 días\): con menos de 100 aún no se sabe/);
    // Tres carritos y ningún pago tampoco dicen nada: se esperaban menos de dos (con las referencias de arriba aflojadas,
    // para mirar sólo esa regla).
    const flojo = { ...UMBRALES_RECORRIDO, esperado: { ...UMBRALES_RECORRIDO.esperado, producto: 1, carrito: 1 } };
    const pocosCarritos = recorridoWeb(c({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 3 }), { base: c({ initiate_checkout: 1, purchase: 1 }), u: flojo });
    expect(pocosCarritos.pasos.find((p) => p.id === "pago")).toMatchObject({ cantidad: 0, sinDato: false });
    expect(pocosCarritos.peor).toBeNull();
  });

  it("las referencias de partida son las de la agencia, y se dice que no son medidas de este negocio", () => {
    // De los clics, ~70 % llega a la página; de quien ve un producto, ~20 % agrega al carrito; de los carritos, ~50 %
    // llega al pago; de los pagos iniciados, ~30 % compra.
    expect(UMBRALES_RECORRIDO.esperado).toMatchObject({ visita: 70, carrito: 20, pago: 50, compra: 30 });
    expect(NOTA_REFERENCIAS).toMatch(/punto de partida.*no son medidas de este negocio/);
  });

  it("CADA corte por debajo de su referencia sale con SU arreglo, el peor primero (no sólo uno)", () => {
    // Llega el 50 % (ref. 70), al carrito el 10 % (ref. 20), al pago el 50 % (bien) y compra el 10 % (ref. 30).
    const r = recorridoWeb(c({ link_click: 400, landing_page_view: 200, view_content: 100, add_to_cart: 10, initiate_checkout: 10, purchase: 1 }));
    expect(r.estado).toBe("pierde");
    expect(r.cortes.map((x) => [x.de, x.a, x.pasa, x.esperado])).toEqual([
      ["pago", "compra", 10, 30],
      ["producto", "carrito", 10, 20],
      ["clic", "visita", 50, 70],
    ]);
    expect(r.peor).toMatchObject({ de: "pago", a: "compra" });
    // Cada uno con un arreglo distinto y concreto.
    expect(r.cortes.map((x) => x.arreglo)).toEqual([ARREGLO_DEL_CORTE.compra, ARREGLO_DEL_CORTE.carrito, ARREGLO_DEL_CORTE.visita]);
    expect(new Set(Object.values(ARREGLO_DEL_CORTE)).size).toBe(Object.keys(ARREGLO_DEL_CORTE).length);
    for (const a of Object.values(ARREGLO_DEL_CORTE)) expect(a.length).toBeGreaterThan(40);
    expect(r.pasos.filter((p) => p.bajo).map((p) => p.id)).toEqual(["visita", "carrito", "compra"]);
  });

  it("sin ningún paso de la web, lo dice: sin el píxel no se ve dónde se pierde la gente", () => {
    const r = recorridoWeb(c({ link_click: 420 }));
    expect(r.estado).toBe("sin-datos");
    expect(r.frase).toMatch(/Meta no dio los pasos de la web/);
    expect(recorridoWeb(null).estado).toBe("sin-datos");
  });
});

describe("a qué filas se les enseña", () => {
  const ventanas = { 30: c({ link_click: 420, landing_page_view: 300, add_to_cart: 30, purchase: 9 }), 14: null, 7: null };
  it("a las de la web (ventas, o tráfico con visitas), no a las de WhatsApp", () => {
    expect(tieneRecorrido({ tipoResultado: "compra" }, ventanas[30])).toBe(true);
    expect(tieneRecorrido({ tipoResultado: "clic" }, ventanas[30])).toBe(true);
    expect(tieneRecorrido({ tipoResultado: "conversacion" }, ventanas[30])).toBe(false);
    expect(recorridoDeFila({ tipoResultado: "compra", ventanas })).toMatchObject({ estado: "bien", dias: 30 });
    expect(recorridoDeFila({ tipoResultado: "conversacion", ventanas })).toBeNull();
  });

  it("lo que está en pausa usa las cifras del rango que se leyó; una lectura de antes (sin el desglose), nada", () => {
    expect(recorridoDeFila({ tipoResultado: "compra", ventanas: null, cifras: ventanas[30] }, 14)).toMatchObject({ dias: 14 });
    const { embudo: _, ...vieja } = ventanas[30];
    expect(recorridoDeFila({ tipoResultado: "compra", ventanas: { 30: vieja } })).toBeNull();
    expect(recorridoDeFila(null)).toBeNull();
  });
});

describe("el formulario: qué parte de los que dan clic deja sus datos", () => {
  const L = "OUTCOME_LEADS";
  const lead = (a, clics = 400) => cifras3q({ spend: "100", impressions: "20000", clicks: "500", unique_inline_link_clicks: String(clics), actions: Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) })) }, L);

  it("dos referencias de partida: ~30 % el formulario dentro de Meta y ~20 % el de una página web", () => {
    expect(UMBRALES_FORMULARIO.esperado).toEqual({ meta: 30, web: 20 });
    const dentro = recorridoFormulario(lead({ lead: 60, "onsite_conversion.lead_grouped": 60 }));
    expect(dentro).toMatchObject({ clase: "meta", estado: "pierde", titulo: "El recorrido del formulario" });
    expect(dentro.pasos.map((p) => [p.id, p.cantidad, p.pasa, p.esperado])).toEqual([["clic", 400, null, null], ["datos", 60, 15, 30]]);
    expect(dentro.peor).toMatchObject({ de: "clic", a: "datos", pasa: 15, esperado: 30 });
    expect(dentro.frase).toMatch(/^De cada 100 que dan clic, sólo 15 dejan sus datos \(la referencia es 30\)/);
    expect(dentro.cortes).toEqual([{ de: "clic", a: "datos", pasa: 15, esperado: 30, sinRegistro: false, arreglo: ARREGLO_DEL_CORTE.datos }]);
    expect(dentro.nota).toMatch(/Referencia de partida: cerca del 30 %.*dentro de Meta.*No es una medida de este negocio/);
    // El mismo 15 % en una página web sigue por debajo de su 20 %; un 22 % ya está dentro.
    const enWeb = recorridoFormulario(lead({ lead: 60, "offsite_conversion.fb_pixel_lead": 60 }));
    expect(enWeb).toMatchObject({ clase: "web", estado: "pierde", peor: { esperado: 20 } });
    expect(recorridoFormulario(lead({ lead: 88, "offsite_conversion.fb_pixel_lead": 88 }))).toMatchObject({ clase: "web", estado: "bien", peor: null, cortes: [] });
    // El de Meta con un 32 %: dentro de la referencia.
    const bien = recorridoFormulario(lead({ lead: 128, "onsite_conversion.lead_grouped": 128 }));
    expect(bien).toMatchObject({ estado: "bien" });
    expect(bien.frase).toMatch(/32 dejan sus datos: dentro de la referencia \(30\)/);
  });

  it("si no se sabe dónde se llena, usa la referencia más baja y lo dice; con pocos clics, aún no se sabe", () => {
    const r = recorridoFormulario(lead({ lead: 60 }));
    expect(r.clase).toBe("");
    expect(r.peor).toMatchObject({ esperado: 20 });
    expect(r.nota).toMatch(/no se sabe si el formulario es el de Meta o el de una web/);
    const pocos = recorridoFormulario(lead({ lead: 2, "onsite_conversion.lead_grouped": 2 }, 40), { dias: 7 });
    expect(pocos).toMatchObject({ estado: "pocos", peor: null });
    expect(pocos.frase).toMatch(/pocos clics \(40 en 7 días\)/);
    expect(recorridoFormulario(null).estado).toBe("sin-datos");
  });

  it("una campaña de formularios enseña ESTE recorrido, no el de la web ni nada de WhatsApp", () => {
    const ventanas = { 30: lead({ lead: 60, "onsite_conversion.lead_grouped": 60 }), 14: null, 7: null };
    const r = recorridoDeFila({ tipoResultado: "cliente", ventanas });
    expect(r.pasos.map((p) => p.id)).toEqual(["clic", "datos"]);
    expect(r.dias).toBe(30);
    expect(ventanas[30]).toMatchObject({ clientesPotenciales: 60, pctDatos: 15, formulario: { meta: 60, web: 0 } });
  });
});
