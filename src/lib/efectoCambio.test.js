import { describe, it, expect } from "vitest";
import { efectosDeCambios, antesYDespues, DIAS_EFECTO, MARGEN_EFECTO, MIN_RESULTADOS_EFECTO, MAX_EFECTOS } from "./efectoCambio.js";
import { formatoMoneda } from "./anuncios.js";

// El dinero, como lo escribe la aplicación (con su espacio duro entre la cifra y la moneda).
const d = (n) => formatoMoneda(n, "USD");

const HOY = "2026-12-28";
/** Las tres ventanas de una fila: lo de 30, 14 y 7 días (gasto, resultados y, en la web, valor). */
const v = (g30, r30, g14, r14, g7, r7, valor = null) => ({
  30: { gasto: g30, resultados: r30, ...(valor ? { valorCompras: valor[0] } : {}) },
  14: { gasto: g14, resultados: r14, ...(valor ? { valorCompras: valor[1] } : {}) },
  7: { gasto: g7, resultados: r7, ...(valor ? { valorCompras: valor[2] } : {}) },
});
const campana = (ventanas, extra = {}) => ({
  id: "800", nombre: "Café · WhatsApp", tipoResultado: "conversacion", ventanas,
  conjuntos: [{ id: "801", nombre: "Intereses", ventanas }], anuncios: [{ id: "802", nombre: "Gancho", conjuntoId: "801", ventanas }], ...extra,
});
const PRESUPUESTO = { id: "801", accion: "presupuesto", fecha: "2026-12-20", nombre: "Intereses", antes: 10, despues: 12 };
const PAUSA = { id: "899", accion: "pausar", fecha: "2026-12-19", nombre: "Anuncio viejo" };
const PADRES = { 899: { conjuntoId: "801", campanaId: "800" } };
const de = (cambios, ventanas, extra = {}) => efectosDeCambios({ cambios, campanas: [campana(ventanas, extra.campana)], padres: PADRES, hoy: HOY, moneda: "USD", ...extra });

describe("antes y después de un cambio, con las ventanas que la revisión ya lee", () => {
  it("antes = los días 15 a 30 (la de 30 menos la de 14); después = los últimos 7", () => {
    const { antes, despues } = antesYDespues(v(300, 150, 140, 90, 70, 50));
    expect(antes).toEqual({ gasto: 160, resultados: 60, costo: 2.67, roas: null, alDia: 3.8, dias: 16 });
    expect(despues).toEqual({ gasto: 70, resultados: 50, costo: 1.4, roas: null, alDia: 7.1, dias: 7 });
    expect(antesYDespues({ 7: { gasto: 1 } })).toBeNull();
    expect(antesYDespues(null)).toBeNull();
  });
});

describe("¿funcionó el cambio? Entre 7 y 14 días después, con el dato", () => {
  it("un presupuesto que se cambió hace 8 días y bajó el costo: mejor, con cuánto costaba y cuánto cuesta", () => {
    const [e, ...mas] = de([PRESUPUESTO], v(300, 150, 140, 90, 70, 50));
    expect(mas).toEqual([]);
    expect(e).toMatchObject({ accion: "presupuesto", dias: 8, resultado: "mejor", tono: "ok", por: "costo", cambio: -47.6, sobre: { nivel: "conjunto", id: "801", mismo: true } });
    expect(e.titulo).toBe(`Cambiaste el presupuesto de «Intereses» hace 8 días (de ${d(10)} a ${d(12)} al día): va mejor`);
    expect(e.texto).toBe(`Cada conversación cuesta ${d(1.4)} en los últimos 7 días; antes del cambio costaba ${d(2.67)} (un 47,6 % menos). Al día: 7,1 (antes, 3,8).`);
    expect(e.consejo).toMatch(/Funcionó/);
    expect(e.clave).toBe("presupuesto:801:2026-12-20");
  });

  it("si el costo subió más del margen, peor; si se movió menos, igual", () => {
    // Antes: 160 $ ÷ 80 = 2 $; después: 70 $ ÷ 20 = 3,50 $.
    const [peor] = de([PRESUPUESTO], v(300, 120, 140, 40, 70, 20));
    expect(peor).toMatchObject({ resultado: "peor", tono: "mal", cambio: 75 });
    expect(peor.titulo).toMatch(/: va peor$/);
    expect(peor.consejo).toMatch(/valora volver al presupuesto de antes/);
    // Antes: 2 $; después: 70 $ ÷ 33 = 2,12 $ (un 6 % más: dentro del margen).
    const [igual] = de([PRESUPUESTO], v(300, 120, 140, 40, 70, 33));
    expect(igual).toMatchObject({ resultado: "igual", tono: "pausa" });
    expect(Math.abs(igual.cambio)).toBeLessThan(MARGEN_EFECTO);
    expect(igual.consejo).toMatch(/ya puedes probar el siguiente cambio/);
  });

  it("algo que se pausó ya no tiene cifras: se mira lo que lo contenía (su conjunto)", () => {
    const [e] = de([PAUSA], v(300, 150, 140, 90, 70, 50));
    expect(e).toMatchObject({ accion: "pausar", dias: 9, resultado: "mejor", sobre: { nivel: "conjunto", id: "801", nombre: "Intereses", mismo: false } });
    expect(e.titulo).toBe("Pausaste «Anuncio viejo» hace 9 días: su conjunto «Intereses» va mejor");
    // Sin saber dónde estaba (no gastó en 30 días), no se inventa nada.
    expect(efectosDeCambios({ cambios: [PAUSA], campanas: [campana(v(300, 150, 140, 90, 70, 50))], padres: {}, hoy: HOY })).toEqual([]);
    // Si lo pausado sigue en la revisión es que se volvió a encender: no hay un «después de pausarlo».
    expect(de([{ ...PAUSA, id: "802" }], v(300, 150, 140, 90, 70, 50))).toEqual([]);
    // Un conjunto pausado se mira en su campaña.
    const [enCampana] = efectosDeCambios({ cambios: [{ ...PAUSA, id: "877", nombre: "Conjunto frío" }], campanas: [campana(v(300, 150, 140, 90, 70, 50))], padres: { 877: { conjuntoId: "", campanaId: "800" } }, hoy: HOY });
    expect(enCampana.titulo).toBe("Pausaste «Conjunto frío» hace 9 días: su campaña «Café · WhatsApp» va mejor");
  });

  it("sólo los cambios de hace 7 a 14 días: antes es pronto; después, las ventanas ya no lo separan", () => {
    expect(DIAS_EFECTO).toEqual({ desde: 7, hasta: 14 });
    const ventanas = v(300, 150, 140, 90, 70, 50);
    const hace = (fecha) => de([{ ...PRESUPUESTO, fecha }], ventanas).length;
    expect(hace("2026-12-22")).toBe(0); // 6 días
    expect(hace("2026-12-21")).toBe(1); // 7
    expect(hace("2026-12-14")).toBe(1); // 14
    expect(hace("2026-12-13")).toBe(0); // 15
    // Lo que no es pausar ni cambiar el presupuesto (crear, encender, un público) no se mira.
    expect(de([{ ...PRESUPUESTO, accion: "activar" }, { ...PRESUPUESTO, accion: "crear" }, { ...PRESUPUESTO, accion: "publico" }], ventanas)).toEqual([]);
    expect(efectosDeCambios({ cambios: [PRESUPUESTO], campanas: [campana(ventanas)], hoy: "" })).toEqual([]);
    expect(efectosDeCambios()).toEqual([]);
  });

  it("con pocos resultados no concluye; sin gasto antes (era nuevo) o después (se apagó), no dice nada", () => {
    const [pocos] = de([PRESUPUESTO], v(60, 4, 30, 2, 15, 1));
    expect(pocos).toMatchObject({ resultado: "pocos", tono: "pausa" });
    expect(pocos.titulo).toMatch(/todavía no se puede decir$/);
    expect(pocos.texto).toMatch(/con tan pocos no se puede decir si funcionó/);
    expect(MIN_RESULTADOS_EFECTO).toBe(3);
    expect(de([PRESUPUESTO], v(140, 90, 140, 90, 70, 50))).toEqual([]);
    expect(de([PRESUPUESTO], v(300, 150, 140, 90, 0, 0))).toEqual([]);
  });

  it("antes había resultados y ahora gasta sin ninguno: peor, dicho con sus palabras", () => {
    const [e] = de([PRESUPUESTO], v(230, 60, 70, 0, 70, 0));
    expect(e).toMatchObject({ resultado: "peor", por: "sin-resultados" });
    expect(e.texto).toBe(`En los últimos 7 días gastó ${d(70)} sin ninguna conversación; antes del cambio cada conversación costaba ${d(2.67)}.`);
  });

  it("en la web con ROAS, se compara lo que vuelve por cada dólar", () => {
    const web = { campana: { tipoResultado: "compra", referencia: { porRoas: true } } };
    const [e] = de([PRESUPUESTO], v(300, 30, 140, 14, 70, 7, [900, 280, 280]), web);
    // Antes: (900 − 280) ÷ 160 = 3,88; después: 280 ÷ 70 = 4.
    expect(e).toMatchObject({ por: "roas", resultado: "igual" });
    expect(e.texto).toMatch(/^Vende 4 veces lo invertido en los últimos 7 días; antes del cambio, 3,88/);
    const [mejor] = de([PRESUPUESTO], v(300, 30, 140, 14, 70, 7, [600, 420, 420]), web);
    expect(mejor).toMatchObject({ por: "roas", resultado: "mejor" });
  });

  it("si después hubo otro cambio sobre lo mismo, lo avisa: lo que se ve mezcla los dos", () => {
    const otro = { id: "801", accion: "presupuesto", fecha: "2026-12-25", nombre: "Intereses", antes: 12, despues: 14 };
    const [e, ...mas] = de([otro, PRESUPUESTO], v(300, 150, 140, 90, 70, 50));
    expect(mas).toEqual([]); // el de hace 3 días todavía no se juzga
    expect(e.ojo).toBe("Después hubo otro cambio sobre lo mismo (hace 3 días): lo que se ve mezcla los dos.");
    expect(de([PRESUPUESTO], v(300, 150, 140, 90, 70, 50))[0].ojo).toBe("");
  });

  it("lo que empeoró va primero; de cada objeto, su cambio más nuevo; y como mucho unos pocos", () => {
    const bien = v(300, 150, 140, 90, 70, 50);
    const mal = v(300, 120, 140, 40, 70, 20);
    const campanas = [
      { id: "800", nombre: "A", tipoResultado: "conversacion", ventanas: bien, conjuntos: [{ id: "801", nombre: "Bueno", ventanas: bien }, { id: "803", nombre: "Malo", ventanas: mal }], anuncios: [] },
    ];
    const cambios = [
      { id: "801", accion: "presupuesto", fecha: "2026-12-20", nombre: "Bueno", antes: 10, despues: 12 },
      { id: "803", accion: "presupuesto", fecha: "2026-12-18", nombre: "Malo", antes: 10, despues: 12 },
      { id: "801", accion: "presupuesto", fecha: "2026-12-15", nombre: "Bueno", antes: 8, despues: 10 },
    ];
    const r = efectosDeCambios({ cambios, campanas, hoy: HOY });
    expect(r.map((e) => [e.sobre.id, e.resultado, e.dias])).toEqual([["803", "peor", 10], ["801", "mejor", 8]]);
    const muchos = Array.from({ length: 9 }, (_, i) => ({ id: `9${i}`, accion: "pausar", fecha: "2026-12-19", nombre: `Anuncio ${i}` }));
    const padres = Object.fromEntries(muchos.map((c) => [c.id, { conjuntoId: "801", campanaId: "800" }]));
    expect(efectosDeCambios({ cambios: muchos, campanas, padres, hoy: HOY })).toHaveLength(MAX_EFECTOS);
  });
});
