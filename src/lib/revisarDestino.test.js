import { describe, it, expect } from "vitest";
import { ETIQUETAS_BASE } from "./kitWhatsApp.js";
import { revisar } from "./tresQ.js";
import { ACCION_MENSAJE } from "./anuncios.js";
import { revisarAntes, tipoDeDestino, arreglosDelDestino, saludDelPixel, TIPOS_DESTINO, MIN_CLICS_DESTINO } from "./revisarDestino.js";
import { recorridoWeb } from "./recorridoWeb.js";
import { cifras3q } from "./tresQ.js";

const acciones = (a) => Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) }));
const fila = ({ gasto = 60, unicos = 100, a = {} } = {}) => ({ spend: String(gasto), impressions: "8000", reach: "4000", clicks: "150", ctr: "2", unique_inline_link_clicks: String(unicos), actions: acciones(a) });
const tres = (f) => ({ 30: f, 14: f, 7: f });
const NUMEROS = { conversacion: { objetivo: 1, equilibrio: 3 }, compra: { objetivo: 20, equilibrio: 40 } };
const opciones = { numeros: NUMEROS, hoy: "2026-12-28", cuenta: "act_111" };
const campana = (objetivo, i, extra = {}) => ({
  id: "800", nombre: "Tienda · Venta · Dic", objetivo, estado: "ACTIVE", status: "ACTIVE", i: tres(i),
  conjuntos: [{ id: "901", nombre: "Intereses", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, i: tres(i) }],
  anuncios: [{ id: "902", nombre: "Anuncio 1", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", i: tres(i) }], ...extra,
});

describe("qué clase de destino tiene una campaña", () => {
  it("por lo que cuenta como resultado y, donde no basta, por el negocio", () => {
    expect(tipoDeDestino({ tipoResultado: "compra" })).toBe("tienda");
    expect(tipoDeDestino({ tipoResultado: "cliente" })).toBe("formulario");
    expect(tipoDeDestino({ tipoResultado: "clic", negocio: { tipo: "productos" } })).toBe("tienda");
    expect(tipoDeDestino({ tipoResultado: "clic", negocio: { tipo: "cursos" } })).toBe("formulario");
    expect(tipoDeDestino({ tipoResultado: "conversacion", negocio: { tipo: "productos" } })).toBe("whatsapp");
    expect(tipoDeDestino({ tipoResultado: "conversacion", negocio: { tipo: "servicios" } })).toBe("local");
    expect(tipoDeDestino({ negocio: { tipo: "productos", destino: "web" } })).toBe("tienda");
    expect(tipoDeDestino()).toBe("whatsapp");
    for (const t of ["tienda", "formulario", "whatsapp", "local"]) expect(TIPOS_DESTINO[t].boton).toMatch(/^Revisar (la página|el WhatsApp)$/);
  });
});

describe("antes de culpar al anuncio: ¿hay que revisar primero el destino?", () => {
  it("clics y ninguna compra → «Revisar la página», con el recorrido", () => {
    const r = revisar([campana("OUTCOME_SALES", fila({ gasto: 90, unicos: 400, a: { link_click: 420, landing_page_view: 300, add_to_cart: 27 } }))], { ...opciones, destino: "web" });
    const c = r.campanas[0];
    const antes = revisarAntes(c, { campana: c, negocio: { tipo: "productos", destino: "web" } });
    expect(antes).toMatchObject({ tipo: "tienda", canal: "web", boton: "Revisar la página", motivo: "sin-resultados" });
    expect(antes.porque).toMatch(/Hubo 400 clics y ninguna compra en 30 días\. Antes de cambiar el anuncio/);
    expect(antes.recorrido.pasos.find((p) => p.id === "carrito").cantidad).toBe(27);
  });

  it("clics y ninguna conversación → «Revisar el WhatsApp» (con cita, si el negocio es de servicios)", () => {
    const r = revisar([campana("OUTCOME_ENGAGEMENT", fila({ gasto: 30, unicos: 80, a: {} }))], opciones);
    const s = r.campanas[0].conjuntos[0];
    expect(revisarAntes(s, { campana: r.campanas[0], negocio: { tipo: "productos" } })).toMatchObject({ tipo: "whatsapp", boton: "Revisar el WhatsApp", motivo: "sin-resultados", recorrido: null });
    expect(revisarAntes(s, { campana: r.campanas[0], negocio: { tipo: "servicios" } })).toMatchObject({ tipo: "local", boton: "Revisar el WhatsApp" });
  });

  it("pocos mensajes por clic → primero el WhatsApp", () => {
    const r = revisar([campana("OUTCOME_ENGAGEMENT", fila({ gasto: 60, unicos: 200, a: { [ACCION_MENSAJE]: 12 } }))], opciones);
    const s = r.campanas[0].conjuntos[0];
    expect(s.q2.metricas.find((m) => m.id === "pctMensajes").mal).toBe(true);
    expect(revisarAntes(s, { campana: r.campanas[0] })).toMatchObject({ canal: "whatsapp", motivo: "pocos-mensajes" });
  });

  it("no se ofrece con pocos clics, ni a lo que funciona, ni a lo que hereda el consejo de su conjunto", () => {
    const pocos = revisar([campana("OUTCOME_ENGAGEMENT", fila({ gasto: 30, unicos: MIN_CLICS_DESTINO - 1, a: {} }))], opciones).campanas[0];
    expect(revisarAntes(pocos.conjuntos[0], { campana: pocos })).toBeNull();
    const sana = revisar([campana("OUTCOME_ENGAGEMENT", fila({ gasto: 60, unicos: 100, a: { [ACCION_MENSAJE]: 60 } }))], opciones).campanas[0];
    expect(revisarAntes(sana.conjuntos[0], { campana: sana })).toBeNull();
    expect(revisarAntes({ veredicto: { id: "mejorar", heredado: true }, ventanas: {} })).toBeNull();
    expect(revisarAntes(null)).toBeNull();
  });
});

describe("la lista de arreglos: corta, por tipo de destino y con lo que los datos ya señalan arriba", () => {
  it("una lista corta para cada clase de destino, con su título y su detalle", () => {
    for (const tipo of Object.keys(TIPOS_DESTINO)) {
      const lista = arreglosDelDestino({ tipo });
      expect(lista.length).toBeGreaterThanOrEqual(4);
      // La de la tienda es la más larga: lo que la agencia repasa en una página que vende (ocho puntos).
      expect(lista.length).toBeLessThanOrEqual(8);
      for (const x of lista) {
        expect(x.titulo.length).toBeGreaterThan(8);
        expect(x.detalle.length).toBeGreaterThan(20);
        expect(x.estado).toBe("");
      }
    }
    // Sin nada que señalar, el orden es el de urgencia: lo primero, que el anuncio lleve a donde debe.
    expect(arreglosDelDestino({ tipo: "tienda" }).map((x) => x.id)).toEqual(["enlace", "carga", "medir", "precio", "fotos", "boton", "pago", "formas"]);
    const tienda = Object.fromEntries(arreglosDelDestino({ tipo: "tienda" }).map((x) => [x.id, x]));
    expect(tienda.precio.titulo).toBe("El precio y las opiniones, arriba");
    expect(tienda.fotos.titulo).toBe("Fotos claras y las medidas");
    expect(tienda.boton.titulo).toBe("El botón de comprar, siempre a la vista");
    expect(tienda.pago.titulo).toBe("Pagar en una sola pantalla");
    expect(tienda.formas.titulo).toBe("Varias formas de pago");
    // La página que tarda: a partir de cinco segundos.
    expect(tienda.carga.detalle).toMatch(/más de cinco segundos/);
    expect(arreglosDelDestino({ tipo: "whatsapp" })[0].id).toBe("enlace");
  });

  it("el paso de la web donde se pierde gente sube arriba, señalado", () => {
    const c = cifras3q({ spend: "90", impressions: "9000", clicks: "500", actions: acciones({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 27, initiate_checkout: 9, purchase: 0 }) }, "OUTCOME_SALES");
    const base = cifras3q({ spend: "90", impressions: "9000", clicks: "500", actions: acciones({ purchase: 3 }) }, "OUTCOME_SALES");
    const recorrido = recorridoWeb(c, { base });
    expect(recorrido.peor.a).toBe("compra");
    const lista = arreglosDelDestino({ tipo: "tienda", recorrido });
    // Donde se pierde MÁS gente (del pago a la compra) va lo primero…
    expect(lista[0]).toMatchObject({ id: "pago", estado: "senalado" });
    expect(lista[0].senal).toMatch(/aquí es donde se pierde más gente/);
    expect(lista[1]).toMatchObject({ id: "formas", estado: "senalado" });
    // …y después, los arreglos de los OTROS pasos que también quedan por debajo de su referencia (el carrito).
    expect(recorrido.cortes.map((x) => x.a)).toEqual(["compra", "pago", "carrito"]);
    expect(lista.filter((x) => x.estado === "senalado").map((x) => x.id)).toEqual(["pago", "formas", "precio", "fotos", "boton"]);
    expect(lista[2].senal).toMatch(/también queda por debajo de su referencia/);
  });

  it("el píxel que calla, o que registra menos un evento, va lo primero: sin medir no se ve lo demás", () => {
    const callado = arreglosDelDestino({ tipo: "tienda", pixel: saludDelPixel([{ tipo: "pixel-callado" }]) });
    expect(callado[0]).toMatchObject({ id: "medir", estado: "senalado", ir: "eventos" });
    expect(callado[0].senal).toMatch(/dejó de registrar/);
    const caido = arreglosDelDestino({ tipo: "tienda", pixel: saludDelPixel([{ tipo: "pixel-evento", eventos: [{ id: "compra", nombre: "compras" }] }]) });
    expect(caido[0].senal).toBe("El píxel registra menos compras que la semana anterior.");
    // Lo que DESAPARECIÓ (cero en 7 días) se dice más fuerte que lo que bajó.
    const ido = arreglosDelDestino({ tipo: "tienda", pixel: saludDelPixel([{ tipo: "pixel-evento", desaparecio: true, eventos: [{ id: "pago", nombre: "pagos iniciados", desaparecio: true }, { id: "compra", nombre: "compras" }] }]) });
    expect(ido[0]).toMatchObject({ id: "medir", estado: "senalado" });
    expect(ido[0].senal).toBe("El píxel dejó de registrar pagos iniciados: cero en 7 días. Arregla esto antes de juzgar nada más.");
    expect(saludDelPixel([])).toEqual({ sin: false, callado: false, sinCompras: false, caidos: [], desaparecidos: [] });
    expect(saludDelPixel(null).sin).toBe(false);
  });

  it("el kit de WhatsApp: si ya lo tiene, lo dice; si no, lo señala y lleva a Marca → WhatsApp", () => {
    const con = arreglosDelDestino({ tipo: "whatsapp", kitWhatsApp: true }).find((x) => x.id === "kit");
    expect(con).toMatchObject({ estado: "listo", ir: "whatsapp" });
    const sin = arreglosDelDestino({ tipo: "whatsapp", kitWhatsApp: false });
    expect(sin[0]).toMatchObject({ id: "kit", estado: "senalado" });
    // Sin saberlo (null), no se afirma nada.
    expect(arreglosDelDestino({ tipo: "local", kitWhatsApp: null }).find((x) => x.id === "kit").estado).toBe("");
  });

  it("las etiquetas de WhatsApp que nombra son las del kit: una sola lista (lib/kitWhatsApp.js)", () => {
    for (const tipo of ["whatsapp", "local"]) {
      const kit = arreglosDelDestino({ tipo }).find((x) => x.id === "kit");
      for (const t of ETIQUETAS_BASE) expect(kit.detalle).toContain(t.nombre);
    }
    expect(ETIQUETAS_BASE.map((t) => t.nombre)).toEqual(["Nuevo", "Interesado", "Cotizó", "Pago pendiente", "Compró", "Recompra"]);
  });

  it("dan clic y casi nadie escribe: lo primero, que el chat abra", () => {
    const lista = arreglosDelDestino({ tipo: "whatsapp", sinMensajes: true, kitWhatsApp: true });
    expect(lista[0]).toMatchObject({ id: "enlace", estado: "senalado" });
    // En la web esa señal no aplica.
    expect(arreglosDelDestino({ tipo: "tienda", sinMensajes: true }).every((x) => x.estado === "")).toBe(true);
  });
});
