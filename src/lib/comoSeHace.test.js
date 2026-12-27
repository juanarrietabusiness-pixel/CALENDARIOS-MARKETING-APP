import { describe, it, expect } from "vitest";
import { limpiarProduccion, produccionDe, conComo, piezaDePost } from "./comoSeHace.js";
import { semanaInicial, resumenDeSemana, cambiarSemana, HORAS } from "./planInicial.js";
import { ESTILOS_FABRICA, GRUPOS_FABRICA, fabricaDePieza, estiloDesdeFabrica, conEstilosFabrica, fabricaEscogidos, estiloDeRespaldo, bloqueDelEstilo, idEnCatalogo } from "./estilosFabrica.js";
import { limpiarEstilosMarca, resolverEstilo, IDS_PIEZA, IDS_METODO, MAX_ESTILOS_MARCA } from "./estilosMarca.js";
import { preferenciasFechas, fechasDelMes, vendeEnFecha, cuentaAtras } from "./fechasEspeciales.js";
import { planDelAsistente, publicacionesDelPlan, paraDisenar } from "./asistenteMes.js";
import { conceptosHeredados, semanasDelPlan } from "./planMes.js";

describe("cómo se hace un reel", () => {
  it("rostro manda sobre lo guardado, y «ugc» sin rostro no se cree", () => {
    expect(produccionDe({ format: "reel", rostro: true, produccion: { como: "ia" } }).como).toBe("ugc");
    expect(produccionDe({ format: "reel", produccion: { como: "ugc" } }).como).toBe("");
    expect(produccionDe({ format: "post", produccion: { como: "ia" } }).como).toBe("");
    expect(limpiarProduccion({ como: "otra", estiloId: "<x>" })).toBeNull();
  });
  it("cambiarlo mueve rostro y producción juntos y conserva el estilo", () => {
    const p = { format: "reel", produccion: { estiloId: "em-abc123" } };
    expect(conComo(p, "ugc")).toEqual({ rostro: true, produccion: { como: "ugc", estiloId: "em-abc123" } });
    expect(conComo({ ...p, rostro: true }, "codigo").rostro).toBeUndefined();
    expect(piezaDePost({ format: "reel", rostro: true })).toBe("grabado");
    expect(piezaDePost({ format: "reel", produccion: { como: "ia" } })).toBe("reel-ia");
    expect(piezaDePost({ format: "post", pauta: { etapa: "conversion" } })).toBe("anuncio");
  });
  it("lo que se arma con código no se manda al director de imágenes", () => {
    const base = { id: "p1", format: "reel", idea: "x", status: "pending" };
    expect(paraDisenar({ ...base, produccion: { como: "codigo" } })).toBe(false);
  });
});

describe("el plan con el que empieza un negocio", () => {
  it("mezcla reels, carruseles y posts, con hora", () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      const s = semanaInicial({ porSemana: n });
      const todas = Object.values(s).flat();
      expect(todas).toHaveLength(n);
      expect(todas.every((h) => h.hora === HORAS[h.format])).toBe(true);
    }
    const f = Object.values(semanaInicial()).flat().map((h) => h.format);
    expect(new Set(f)).toEqual(new Set(["reel", "carrusel", "post"]));
  });
  it("cambiar el video o la hora respeta los días; cambiar cuántas rehace la semana", () => {
    const s = { ...semanaInicial({ porSemana: 3 }), 2: [{ format: "historia", pilar: "humano" }] };
    const con = cambiarSemana(s, { video: "ia", hora: "09:30" });
    expect(con[2]).toEqual([{ format: "historia", pilar: "humano", hora: "09:30" }]);
    expect(Object.values(con).flat().filter((h) => h.format === "reel").every((h) => h.como === "ia" && !h.rostro)).toBe(true);
    expect(resumenDeSemana(cambiarSemana(s, { porSemana: 7 }))).toEqual({ porSemana: 7, video: "ugc", hora: "" });
    expect(cambiarSemana(s, {})).toBe(s);
    expect(resumenDeSemana(cambiarSemana(con, { hora: "" })).hora).toBe("");
  });
});

describe("los estilos de fábrica", () => {
  it("cada uno se guarda tal cual y cada tipo de pieza tiene el suyo por defecto", () => {
    for (const e of ESTILOS_FABRICA) {
      expect(e.piezas.every((p) => IDS_PIEZA.includes(p)), e.id).toBe(true);
      expect(IDS_METODO, e.id).toContain(e.metodo);
      const l = estiloDesdeFabrica(e.id, {});
      expect(l.id).toBe(idEnCatalogo(e.id));
      expect(l.reglas).toBe(e.reglas);
    }
    expect(new Set(ESTILOS_FABRICA.map((e) => idEnCatalogo(e.id))).size).toBe(ESTILOS_FABRICA.length);
    expect(ESTILOS_FABRICA.length).toBeLessThanOrEqual(MAX_ESTILOS_MARCA);
    for (const g of GRUPOS_FABRICA) expect(fabricaDePieza(g.pieza)[0].porDefecto, g.pieza).toBe(true);
  });
  it("escogerlos no toca los propios, y quitarlos sólo quita los de fábrica", () => {
    const propio = { id: "em-propio1", nombre: "El mío", piezas: ["post"], reglas: "a", porDefecto: true };
    const kit = { estilosMarca: [propio], paleta: [{ hex: "#C8102E", rol: "principal" }] };
    const con = conEstilosFabrica(kit, ["ef-producto-limpio", "ef-paso-a-paso", "ef-nada"]);
    expect(con.map((e) => e.nombre)).toEqual(["El mío", "Producto limpio", "Paso a paso"]);
    expect(con.map((e) => Boolean(e.porDefecto))).toEqual([true, false, true]);
    expect(con[1].paleta).toContain("#C8102E");
    expect(fabricaEscogidos({ estilosMarca: con })).toEqual(["ef-producto-limpio", "ef-paso-a-paso"]);
    expect(conEstilosFabrica({ ...kit, estilosMarca: con }, []).map((e) => e.nombre)).toEqual(["El mío"]);
    // Uno de fábrica que la marca cambió se queda como lo dejó.
    const cambiado = con.map((e) => (e.nombre === "Paso a paso" ? { ...e, reglas: "las mías" } : e));
    expect(conEstilosFabrica({ estilosMarca: cambiado }, ["ef-paso-a-paso"]).find((e) => e.nombre === "Paso a paso").reglas).toBe("las mías");
  });
  it("los creadores reciben el del catálogo, no lo que ya entra por el kit", () => {
    expect(bloqueDelEstilo({}, { pieza: "post" })).toBe("");
    const kit = { estilosMarca: limpiarEstilosMarca([estiloDesdeFabrica("ef-producto-limpio", {}, { porDefecto: true })]) };
    expect(bloqueDelEstilo(kit, { pieza: "post" })).toContain("«Producto limpio»");
    expect(bloqueDelEstilo(kit, { pieza: "carrusel" })).toBe("");
    expect(bloqueDelEstilo({}, { pieza: "carrusel", estiloId: "ef-errores-comunes" })).toContain("«Errores comunes»");
    expect(resolverEstilo(kit, { pieza: "post" }).estilo.nombre).toBe("Producto limpio");
    expect(estiloDeRespaldo({}, "grabado").estilo.id).toBe("ef-probe-varios");
    expect(estiloDeRespaldo({}, "nada")).toBeNull();
  });
});

describe("fechas: días de pago, temporadas y sólo felicitar", () => {
  it("el día 31 es el último del mes, y una temporada enseña su principio y su fin", () => {
    const pref = { cobros: [15, 31, 99], propias: [{ nombre: "Feria", fecha: "2027-02-20", hasta: "2027-03-02" }] };
    expect(preferenciasFechas(pref).cobros).toEqual([15, 31]);
    const feb = fechasDelMes(2027, 1, pref);
    expect(feb.filter((f) => f.cobro).map((f) => f.fecha)).toEqual(["2027-02-15", "2027-02-28"]);
    expect(feb.find((f) => f.nombre === "Empieza: Feria").fecha).toBe("2027-02-20");
    expect(fechasDelMes(2027, 2, pref).find((f) => f.nombre === "Último día: Feria").fecha).toBe("2027-03-02");
  });
  it("el Día de la Madre vende, Navidad sólo felicita, y la cuenta atrás no pisa otra fecha", () => {
    const dic = fechasDelMes(2027, 11, {});
    expect(vendeEnFecha(dic.find((f) => f.id === "madre"))).toBe(true);
    expect(vendeEnFecha(dic.find((f) => /navidad/i.test(f.nombre) && f.saludo))).toBe(false);
    const c = cuentaAtras([{ fecha: "2027-12-08", nombre: "Día de la Madre", tipo: "feriado", vende: true }, { fecha: "2027-12-05", nombre: "Otra", tipo: "feriado" }]);
    expect([...c.keys()].sort()).toEqual(["2027-12-03", "2027-12-07"]);
  });
  it("una empresa publica en una fecha de venta aunque el plan descanse ese día; un cliente de la agencia no", () => {
    // 2030-06-16 es domingo.
    const cliente = { fechasEspeciales: { propias: [{ nombre: "Aniversario", fecha: "2030-06-16" }] } };
    const base = { cliente, cal: { year: 2030, month: 5, days: [] }, lista: [], hoy: "2030-06-01", desde: "2030-06-10", hasta: "2030-06-16", aceptadas: [], semanaBase: semanaInicial({ porSemana: 3 }) };
    const con = planDelAsistente({ ...base, conFechas: true }).casillas;
    expect(con.map((c) => c.fecha)).toEqual(["2030-06-10", "2030-06-12", "2030-06-14", "2030-06-16"]);
    expect(con.at(-1).especial).toBe("Aniversario");
    expect(planDelAsistente(base).casillas.map((c) => c.fecha)).not.toContain("2030-06-16");
    const posts = publicacionesDelPlan(con, { nuevoId: () => "p", estiloDe: (pieza) => ({ grabado: "ef-probe-varios" })[pieza] ?? "" });
    expect(posts.find((x) => x.post.format === "reel").post).toMatchObject({ rostro: true, produccion: { estiloId: "ef-probe-varios" } });
    expect(posts.find((x) => x.post.format === "carrusel").post.produccion).toBeUndefined();
  });
});

it("la semana partida entre dos meses hereda su concepto", () => {
  const semanas = semanasDelPlan(2027, 0); // enero de 2027 empieza en viernes
  const dic = { year: 2026, month: 11, weekConcepts: ["a", "b", "c", "d", "Cierre de año"] };
  const feb = { year: 2027, month: 1, weekConcepts: ["Febrero"] };
  const r = conceptosHeredados(["", "Propio"], { semanas, anterior: dic, siguiente: feb });
  expect(r[0]).toBe("Cierre de año");
  expect(r[1]).toBe("Propio");
  expect(conceptosHeredados(["Mío"], { semanas, anterior: dic })[0]).toBe("Mío");
});
