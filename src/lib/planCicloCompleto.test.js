import { describe, it, expect } from "vitest";
import { planDelCiclo, conPiezas, candidatasDelCalendario, venceDePieza, piezaVencida, INVERSION_DOS_CAMPANAS, INVERSION_UNA_CAMPANA } from "./planCiclo";

// ============================================================
// «Un plan que se completa» (28 de diciembre): manda el presupuesto ESCRITO, con poco dinero el plan arma una o dos
// campañas desde el principio, sin recompra no hay ascensión, y lo que ya venció no se propone como anuncio.
// ============================================================

const BASE = { tipo: "productos", destino: "whatsapp", cuenta: "historial", ticket: { valor: 50, origen: "cliente" }, invertir: { valor: 20, origen: "agencia" } };
const plan = (negocio, extra = {}) => planDelCiclo({ negocio: { ...BASE, ...negocio }, manual: {}, mes: "2026-12", cliente: { nombre: "Dcasa" }, ...extra });

describe("de dónde sale la inversión del mes", () => {
  it("el presupuesto escrito manda sobre lo que pediría la meta de ventas, que queda de referencia", () => {
    const p = plan({ presupuesto: { valor: 3000, origen: "cliente" }, metaVentas: { valor: 150000, origen: "agencia" } });
    expect(p).toMatchObject({ inversion: 3000, inversionDe: "presupuesto", inversionDeLaMeta: 30000 });
    expect(p.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(3000, 2);
  });

  it("lo escrito a mano en el plan manda sobre todo; sin presupuesto escrito, la meta; lo leído de Meta, al final", () => {
    const n = { presupuesto: { valor: 3000, origen: "cliente" }, metaVentas: { valor: 150000, origen: "agencia" } };
    expect(plan(n, { numeros: { inversion: 1200 } })).toMatchObject({ inversion: 1200, inversionDe: "escrita", inversionDeLaMeta: 30000 });
    expect(plan({ metaVentas: { valor: 10000, origen: "agencia" } })).toMatchObject({ inversion: 2000, inversionDe: "meta", inversionDeLaMeta: null });
    // Un presupuesto que vino de lo gastado en Meta no es «escrito»: la meta va delante.
    expect(plan({ presupuesto: { valor: 900, origen: "meta" }, metaVentas: { valor: 10000, origen: "agencia" } })).toMatchObject({ inversion: 2000, inversionDe: "meta" });
    expect(plan({ presupuesto: { valor: 900, origen: "meta" } })).toMatchObject({ inversion: 900, inversionDe: "meta-ads" });
  });
});

describe("con poco presupuesto, menos campañas desde el principio", () => {
  const ids = (p) => p.campanas.map((c) => c.id);

  it(`hasta ${INVERSION_DOS_CAMPANAS} al mes arma presentación y evaluación con todo el dinero, y lo dice`, () => {
    const p = plan({ presupuesto: { valor: 500, origen: "cliente" } });
    expect(ids(p)).toEqual(["presentacion", "evaluacion"]);
    expect(p.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(500, 2);
    expect(p.pocas).toMatchObject({ n: 2, fuera: ["conversion", "ascension"] });
    expect(p.avisos.find((a) => a.codigo === "pocas-campanas").texto).toMatch(/dos campañas/);
  });

  it(`hasta ${INVERSION_UNA_CAMPANA}, sólo presentación; por encima de ${INVERSION_DOS_CAMPANAS}, las cuatro`, () => {
    expect(ids(plan({ presupuesto: { valor: 150, origen: "cliente" } }))).toEqual(["presentacion"]);
    const p = plan({ presupuesto: { valor: 601, origen: "cliente" } });
    expect(ids(p)).toEqual(["presentacion", "evaluacion", "conversion", "ascension"]);
    expect(p.pocas).toBeNull();
  });

  it("«Armar las cuatro», escoger las campañas o un reparto a mano mandan sobre la regla", () => {
    const n = { presupuesto: { valor: 500, origen: "cliente" } };
    expect(ids(plan(n, { ajustes: { todas: true } }))).toHaveLength(4);
    expect(ids(plan(n, { ajustes: { que: { campanas: ["conversion"] } } }))).toEqual(["conversion"]);
    expect(ids(plan(n, { reparto: JSON.stringify({ presentacion: 70, evaluacion: 10, conversion: 10, ascension: 10 }) }))).toHaveLength(4);
  });

  it("una cuenta nueva (que ya va con dos) no cambia; con muy poco, una", () => {
    expect(ids(plan({ cuenta: "nueva", presupuesto: { valor: 500, origen: "cliente" } }))).toEqual(["presentacion", "evaluacion"]);
    expect(plan({ cuenta: "nueva", presupuesto: { valor: 500, origen: "cliente" } }).pocas).toBeNull();
    expect(ids(plan({ cuenta: "nueva", presupuesto: { valor: 100, origen: "cliente" } }))).toEqual(["presentacion"]);
  });
});

describe("¿vuelven a comprar?", () => {
  const n = { presupuesto: { valor: 3000, origen: "cliente" } };
  it("sin contestar, el plan lleva ascensión y lo pregunta; con «no», no la arma y reparte ese dinero", () => {
    const sin = plan(n);
    expect(sin.preguntaRecompra).toBe(true);
    expect(sin.campanas.some((c) => c.id === "ascension")).toBe(true);
    const no = plan({ ...n, recompra: "no" });
    expect(no.campanas.map((c) => c.id)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(no.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(3000, 2);
    expect(no.avisos.some((a) => a.codigo === "sin-recompra")).toBe(true);
    expect(no.preguntaRecompra).toBe(false);
    const si = plan({ ...n, recompra: "si" });
    expect(si.campanas.some((c) => c.id === "ascension")).toBe(true);
    expect(si.preguntaRecompra).toBe(false);
  });
  it("escoger ascensión a mano manda aunque no vuelvan a comprar", () => {
    expect(plan({ ...n, recompra: "no" }, { ajustes: { que: { campanas: ["ascension"] } } }).campanas.map((c) => c.id)).toEqual(["ascension"]);
  });
});

describe("lo que ya venció no se propone", () => {
  it("una fiesta, una fecha escrita o «este mes» dicen hasta cuándo sirve la pieza", () => {
    expect(venceDePieza({ descripcion: "Feliz Día de las Madres a todas las mamás." }, "2026-12-08")).toMatchObject({ hasta: "2026-12-08", promo: false });
    expect(venceDePieza({ descripcion: "Oferta válida hasta el 15 de noviembre." }, "2026-11-03")).toMatchObject({ hasta: "2026-11-15" });
    expect(venceDePieza({ descripcion: "El sofá cama que se abre en diez segundos." }, "2026-11-03")).toBeNull();
    expect(piezaVencida({ vence: { hasta: "2026-11-15" } }, "2026-12-01")).toBe(true);
    expect(piezaVencida({ vence: { hasta: "2026-12-15" } }, "2026-12-01")).toBe(false);
    expect(piezaVencida({ vence: null }, "2026-12-01")).toBe(false);
  });

  const cal = (id, month, posts) => ({ id, year: 2026, month, days: posts.map(([dia, post]) => ({ date: `2026-${String(month + 1).padStart(2, "0")}-${dia}`, posts: [post] })) });
  const texto = "¿Tu sofá se hunde? El sofá cama que se abre en diez segundos. Escríbenos por WhatsApp y te asesoramos.";
  const madres = { id: "m1", format: "post", title: "Día de las Madres", descripcion: `Este 8 de diciembre celebramos a mamá: Feliz Día de las Madres. ${texto}`, pauta: { etapa: "presentacion" } };
  const normal = { id: "n1", format: "post", title: "Sofá cama", descripcion: texto, pauta: { etapa: "presentacion" } };

  it("el plan de enero no propone lo del Día de las Madres de diciembre, y lo dice; lo que no caduca sí va", () => {
    const cands = candidatasDelCalendario({ calendarios: [cal("c12", 11, [["08", madres], ["10", normal]])], destino: "whatsapp" });
    expect(cands.find((c) => c.postId === "m1").vence).toMatchObject({ promo: false });
    const enero = conPiezas(planDelCiclo({ negocio: { ...BASE, presupuesto: { valor: 3000, origen: "cliente" } }, manual: {}, mes: "2027-01", cliente: { nombre: "Dcasa" } }), cands, { hoy: "2026-12-28" });
    const puestas = enero.campanas.flatMap((c) => c.anuncios).filter((a) => a.pieza).map((a) => a.pieza.postId);
    expect(puestas).toContain("n1");
    expect(puestas).not.toContain("m1");
    expect(enero.avisos.find((a) => a.codigo === "vencidas").texto).toMatch(/Día de las Madres/);
  });

  it("lo escogido a mano se respeta aunque esté vencido, y se avisa en rojo", () => {
    const cands = candidatasDelCalendario({ calendarios: [cal("c12", 11, [["08", madres]])], destino: "whatsapp" });
    const base = planDelCiclo({ negocio: { ...BASE, presupuesto: { valor: 3000, origen: "cliente" } }, manual: {}, mes: "2027-01", cliente: { nombre: "Dcasa" } });
    const p = conPiezas(base, cands, { hoy: "2026-12-28", elegidos: { "presentacion:a1": { pieza: { calendarId: "c12", postId: "m1" } } } });
    expect(p.campanas[0].anuncios[0].pieza?.postId).toBe("m1");
    expect(p.avisos.find((a) => a.codigo === "escogida-vencida")).toMatchObject({ grave: true });
  });
});
