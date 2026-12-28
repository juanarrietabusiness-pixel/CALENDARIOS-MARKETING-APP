import { describe, it, expect } from "vitest";
import { revisar } from "./tresQ.js";
import { ACCION_MENSAJE } from "./anuncios.js";
import {
  mejoresAnuncios,
  armarArbol, cifrasDe, delCanal, tonoDelCosto, vecesElNumero, chip3q, COLUMNAS, columnasPorDefecto, filasVisibles, buscarEnArbol,
  efectoDelInterruptor, canalDeTipo, canalesDelArbol, NOMBRE_CANAL_ARBOL,
} from "./arbolCampanas.js";

const fila = ({ gasto = 10, conv = 5, compras = 0, valor = 0, unicos = 100 } = {}) => ({
  spend: String(gasto), impressions: "5000", reach: "2500", clicks: "150", ctr: "3", unique_inline_link_clicks: String(unicos),
  actions: [
    ...(conv ? [{ action_type: ACCION_MENSAJE, value: String(conv) }] : []),
    ...(compras ? [{ action_type: "offsite_conversion.fb_pixel_purchase", value: String(compras) }] : []),
  ],
  ...(valor ? { action_values: [{ action_type: "offsite_conversion.fb_pixel_purchase", value: String(valor) }] } : {}),
});
const tres = (f) => ({ 30: f, 14: f, 7: f });
const NUMEROS = { conversacion: { objetivo: 1, equilibrio: 3, valor: 1 }, compra: { objetivo: 20, equilibrio: 40, valor: 20 } };

const REVISION = {
  numeros: NUMEROS,
  ...revisar([{
    id: "800", nombre: "BC · Presentación · Dic", objetivo: "OUTCOME_ENGAGEMENT", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 60, conv: 60 })),
    conjuntos: [{ id: "901", nombre: "Intereses", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, creada: "2026-10-01", i: tres(fila({ gasto: 60, conv: 60 })) }],
    anuncios: [
      { id: "902", nombre: "Gancho", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 20, conv: 50 })) },
      { id: "903", nombre: "Testimonio", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 40, conv: 10, unicos: 60 })) },
    ],
  }], { numeros: NUMEROS, hoy: "2026-11-06", cuenta: "act_111" }),
};
const LISTA = {
  campanas: [
    { id: "800", nombre: "BC · Presentación · Dic", status: "ACTIVE", objetivo: "OUTCOME_ENGAGEMENT", presupuesto: {}, insights: fila({ gasto: 60, conv: 60 }) },
    { id: "810", nombre: "BC · Temporada · Navidad", status: "PAUSED", estado: "PAUSED", objetivo: "OUTCOME_ENGAGEMENT", presupuesto: { diario: 6 }, insights: null },
    { id: "820", nombre: "BC · Ventas web · Catálogo", status: "PAUSED", estado: "PAUSED", objetivo: "OUTCOME_SALES", presupuesto: { diario: 5 }, insights: fila({ gasto: 138, conv: 0, compras: 7, valor: 430 }) },
  ],
};

describe("el árbol de campañas", () => {
  it("lo revisado va primero con su veredicto, y lo que está en pausa después con sus cifras y su número mágico", () => {
    const a = armarArbol({ revision: REVISION, lista: LISTA, cuenta: "act_111", destino: "ambos" });
    expect(a.map((c) => c.id)).toEqual(["800", "810", "820"]);
    expect(a[0].id).toBe("800");
    expect(a[0].revisado).toBe(true);
    expect(a[0].conjuntos[0].anuncios.map((x) => x.id)).toEqual(["902", "903"]);
    expect(a[0].canal).toBe("whatsapp");
    expect(a[0].nombreEtapa).toBe("Presentación");
    const web = a.find((c) => c.id === "820");
    expect(web.canal).toBe("web");
    expect(web.revisado).toBe(false);
    expect(cifrasDe(web, 7)).toMatchObject({ gasto: 138 });
    expect(web.referencia.ref).toBe(20);
    expect(chip3q(web)).toMatchObject({ texto: "En pausa" });
    // La de temporada (en pausa, sin cifras) también está, con su etapa del nombre.
    expect(a.find((c) => c.id === "810").nombreEtapa).toBe("Temporada");
  });

  it("al abrir una campaña, el detalle añade los conjuntos y anuncios en pausa sin repetir los revisados", () => {
    const detalles = {
      800: {
        conjuntos: [{ id: "901", nombre: "Intereses", status: "ACTIVE" }, { id: "905", nombre: "Similares 1 %", status: "PAUSED", presupuesto: { diario: 6.67 } }],
        anuncios: [
          { id: "902", nombre: "Gancho", status: "ACTIVE", conjuntoId: "901" },
          { id: "904", nombre: "Viejo", status: "PAUSED", conjuntoId: "901", insights: fila({ gasto: 5, conv: 1 }) },
          { id: "906", nombre: "Otro", status: "PAUSED", conjuntoId: "905" },
        ],
      },
    };
    const a = armarArbol({ revision: REVISION, lista: LISTA, detalles, cuenta: "act_111" });
    const c = a[0];
    expect(c.detalleLeido).toBe(true);
    expect(c.conjuntos.map((s) => s.id)).toEqual(["901", "905"]);
    expect(c.conjuntos[0].anuncios.map((x) => x.id)).toEqual(["902", "903", "904"]);
    expect(c.conjuntos[0].anuncios[2]).toMatchObject({ encendido: false, revisado: false });
    expect(c.conjuntos[1].anuncios.map((x) => x.id)).toEqual(["906"]);
    expect(c.conjuntos[1].enlace).toMatch(/adsmanager.*act=111/);
  });

  it("el costo frente al número mágico: bien, caro o pierde; y cuántas veces", () => {
    const a = armarArbol({ revision: REVISION, lista: LISTA, cuenta: "act_111" });
    const [gancho, testimonio] = a[0].conjuntos[0].anuncios;
    expect(tonoDelCosto(gancho)).toBe("bien");
    expect(tonoDelCosto(testimonio)).toBe("pierde"); // 4,00 por conversación, el equilibrio es 3
    expect(vecesElNumero(testimonio)).toBe(4);
    // La web, por ROAS: 430 / 138 = 3,1, por debajo del ROAS de equilibrio si lo hubiera; sin él, por costo por compra.
    const web = a.find((c) => c.id === "820");
    expect(tonoDelCosto(web, 30)).toBe("bien"); // 138 / 7 = 19,71 por compra: dentro de 20
  });

  it("filtra por canal, aplana lo abierto y encuentra una fila", () => {
    const a = armarArbol({ revision: REVISION, lista: LISTA, cuenta: "act_111", destino: "ambos" });
    expect(delCanal(a, "web").map((c) => c.id)).toEqual(["820"]);
    expect(filasVisibles(a).length).toBe(3);
    const abiertas = new Set(["800", "901"]);
    expect(filasVisibles(a, abiertas).map((x) => [x.fila.id, x.nivel])).toEqual([["800", 0], ["901", 1], ["902", 2], ["903", 2], ["810", 0], ["820", 0]]);
    expect(buscarEnArbol(a, "903")).toMatchObject({ campana: { id: "800" }, conjunto: { id: "901" } });
    expect(buscarEnArbol(a, "nada")).toBeNull();
  });

  it("las columnas por defecto son las de la maqueta; con la web, el ROAS", () => {
    expect(columnasPorDefecto()).toContain("pctMensajes");
    expect(columnasPorDefecto("web")).toContain("roas");
    for (const id of [...columnasPorDefecto(), ...columnasPorDefecto("web")]) expect(COLUMNAS[id]).toBeTruthy();
    expect(canalDeTipo("compra")).toBe("web");
    expect(canalDeTipo("conversacion")).toBe("whatsapp");
  });

  it("dice qué hace el interruptor antes de tocarlo", () => {
    expect(efectoDelInterruptor({ nivel: "anuncio", encendido: true })).toMatch(/no reinicia el aprendizaje/);
    expect(efectoDelInterruptor({ nivel: "campana", encendido: false })).toMatch(/empieza a gastar/);
  });
});

describe("lo de arriba y lo cambiado desde aquí", () => {
  it("las tarjetas: el número mágico de cada canal frente a lo real, y el plan del mes", async () => {
    const { tarjetasDeArriba } = await import("./arbolCampanas.js");
    const t = tarjetasDeArriba({
      q1Canales: {
        whatsapp: { canal: "whatsapp", valor: 1, equilibrio: 2.8, ventanas: { 30: { real: 0.87, gasto: 358, estado: "sano" } } },
        web: { canal: "web", valor: 20, roasEquilibrio: 1.78, ventanas: { 30: { real: 19.7, roas: 3.1, gasto: 138, estado: "sano" } } },
      },
      q1Cuenta: { ventanas: { 30: { gastoTotal: 612 } } },
      presupuestoMes: { total: 1200 },
    }, (n) => `${n} $`);
    expect(t.map((x) => x.id)).toEqual(["whatsapp", "web", "plan"]);
    expect(t[0]).toMatchObject({ valor: "1 $ por conversación", detalle: "Real 30 días: 0.87 $ · equilibrio 2.8 $", tono: "ok" });
    expect(t[1].detalle).toBe("ROAS de Meta 3,1 · equilibrio 1,78");
    expect(t[2]).toMatchObject({ valor: "1200 $", detalle: "En los últimos 30 días se gastaron 612 $" });
  });

  it("lo pausado desde aquí se ve pausado sin esperar a la próxima lectura", async () => {
    const { conEstados } = await import("./arbolCampanas.js");
    const a = armarArbol({ revision: REVISION, lista: LISTA, cuenta: "act_111" });
    const b = conEstados(a, { 903: "PAUSED" });
    expect(b[0].conjuntos[0].anuncios[1]).toMatchObject({ encendido: false, status: "PAUSED" });
    expect(a[0].conjuntos[0].anuncios[1].encendido).toBe(true);
  });
});

describe("los mejores anuncios (Anuncios → Crear)", () => {
  const anuncio = (id, resultados, costo, ref = null) => ({
    id, nivel: "anuncio", nombre: `Anuncio ${id}`, ventanas: { 30: { resultados, costoPorResultado: costo } }, cifras: null,
    referencia: ref ? { ref } : null, nombreResultado: "mensajes",
  });
  it("ordena por veces el número mágico, después por costo; deja fuera los de pocos resultados", () => {
    const arbol = [
      { id: "c1", nombre: "WhatsApp", etapa: "c3", conjuntos: [{ anuncios: [anuncio("a", 10, 1.5, 1), anuncio("b", 40, 0.8, 1), anuncio("poco", 2, 0.1, 1)] }], sueltos: [] },
      { id: "c2", nombre: "Web", conjuntos: [{ anuncios: [anuncio("w", 5, 12)] }], sueltos: [anuncio("x", 8, 9)] },
    ];
    const m = mejoresAnuncios(arbol);
    expect(m.map((x) => x.id)).toEqual(["b", "a", "x", "w"]);
    expect(m[0]).toMatchObject({ campana: "WhatsApp", etapa: "c3", resultados: 40, costo: 0.8, veces: 0.8 });
    expect(mejoresAnuncios(arbol, { max: 2 })).toHaveLength(2);
    expect(mejoresAnuncios([])).toEqual([]);
  });
});

describe("los formularios, con sus columnas: sin mezclar web, WhatsApp y formularios", () => {
  const lead = { spend: "100", impressions: "20000", reach: "9000", clicks: "500", ctr: "2.5", unique_inline_link_clicks: "400", actions: [{ action_type: "lead", value: "20" }, { action_type: "onsite_conversion.lead_grouped", value: "20" }] };
  const venta = fila({ gasto: 138, conv: 0, compras: 7, valor: 430, unicos: 200 });
  const una = (id, nombre, objetivo, f) => ({
    id, nombre, objetivo, estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(f),
    conjuntos: [{ id: `${id}1`, nombre: "Intereses", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, creada: "2026-10-01", i: tres(f) }], anuncios: [],
  });
  const numeros = { ...NUMEROS, cliente: { objetivo: 1, equilibrio: 3, valor: 1 } };
  const revision = { numeros, ...revisar([una("850", "Clínica · Formulario", "OUTCOME_LEADS", lead), una("800", "BC · WhatsApp", "OUTCOME_ENGAGEMENT", fila({ gasto: 60, conv: 60 })), una("820", "BC · Ventas web", "OUTCOME_SALES", venta)], { numeros, hoy: "2026-11-06", cuenta: "act_111", destino: "ambos" }) };
  const arbol = armarArbol({ revision, lista: { campanas: [] }, cuenta: "act_111", destino: "ambos" });
  const de = (id) => arbol.find((c) => c.id === id);
  const valor = (col, id) => COLUMNAS[col].valor(de(id), 30);

  it("una campaña de clientes potenciales es del canal «Formularios», no de WhatsApp", () => {
    expect(canalDeTipo("cliente")).toBe("formulario");
    expect(canalDeTipo("conversacion")).toBe("whatsapp");
    expect(canalDeTipo("compra")).toBe("web");
    expect(de("850").canal).toBe("formulario");
    expect(NOMBRE_CANAL_ARBOL.formulario).toBe("Formularios");
    expect(canalesDelArbol(arbol)).toEqual(["whatsapp", "web", "formulario"]);
    expect(delCanal(arbol, "formulario").map((c) => c.id)).toEqual(["850"]);
    expect(delCanal(arbol, "whatsapp").map((c) => c.id)).toEqual(["800"]);
  });

  it("cada columna de un canal dice «—» en las filas de otro: un formulario no tiene % de mensajes ni conversaciones", () => {
    // Antes: «0 %» de mensajes en una campaña de formularios, que se leía como un WhatsApp que no convence.
    expect(valor("pctMensajes", "850")).toBeNull();
    expect(valor("conversaciones", "850")).toBeNull();
    expect(valor("roas", "850")).toBeNull();
    expect(valor("pctMensajes", "820")).toBeNull();
    expect(valor("clientes", "800")).toBeNull();
    expect(valor("pctDatos", "820")).toBeNull();
    expect(valor("roas", "800")).toBeNull();
    // Y en las suyas, su dato.
    expect(valor("clientes", "850")).toBe(20);
    expect(valor("pctDatos", "850")).toBe(5);
    expect(valor("pctMensajes", "800")).toBe(60);
    expect(valor("roas", "820")).toBeCloseTo(3.12, 2);
    // Lo que vale para todas sigue en todas.
    for (const id of ["850", "800", "820"]) expect(valor("gasto", id)).toBeGreaterThan(0);
  });

  it("«de clic a resultado» vale para las tres: la columna de cuando hay varios canales a la vez", () => {
    expect(valor("pctResultado", "850")).toBe(5);
    expect(valor("pctResultado", "800")).toBe(60);
    expect(valor("pctResultado", "820")).toBe(3.5);
    expect(columnasPorDefecto("formulario")).toContain("pctDatos");
    expect(columnasPorDefecto("formulario")).not.toContain("pctMensajes");
    expect(columnasPorDefecto("mixto")).toContain("pctResultado");
    expect(columnasPorDefecto("web")).toContain("roas");
    expect(columnasPorDefecto("")).toContain("pctMensajes");
    for (const canal of ["", "web", "formulario", "mixto"]) for (const id of columnasPorDefecto(canal)) expect(COLUMNAS[id], id).toBeTruthy();
  });

  it("el ROAS de la tabla dice de dónde sale: de Meta, tal cual", () => {
    expect(COLUMNAS.roas.nombre).toBe("ROAS (de Meta, tal cual)");
    expect(COLUMNAS.roas.corto).toBe("ROAS de Meta");
  });
});
