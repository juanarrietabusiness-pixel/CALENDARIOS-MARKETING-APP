import { describe, it, expect } from "vitest";
import { borradorDelPlan, publicoDeLaCuenta } from "./planABorrador.js";
import { validarBorrador } from "./anuncios.js";

const publicos = [
  { id: "111", nombre: "Interacción IG + FB 30 días" },
  { id: "222", nombre: "Lista de clientes" },
  { id: "333", nombre: "Similar 1% interacción", similar: true },
];

describe("del plan de campañas al borrador de Anuncios → Crear", () => {
  it("encuentra los públicos de la cuenta por su nombre o por sus palabras", () => {
    expect(publicoDeLaCuenta("clientes", publicos)?.id).toBe("222");
    expect(publicoDeLaCuenta("interaccion-30", publicos)?.id).toBe("111");
    expect(publicoDeLaCuenta("interaccion-90", publicos)).toBeNull();
    expect(publicoDeLaCuenta("similares-1", publicos)?.id).toBe("333");
    expect(publicoDeLaCuenta("clientes", [])).toBeNull();
  });

  it("pasa nombre, objetivo, WhatsApp, fechas, presupuesto por conjunto, públicos, exclusiones y los textos de cada hueco", () => {
    const c = {
      id: "evaluacion", nombre: "CH · Evaluación · Dic", objetivoMeta: "OUTCOME_ENGAGEMENT", appMensajes: "WhatsApp",
      presupuesto: { diario: 10, en: "campana" }, calendario: { inicio: "2026-12-01", fin: "" },
      anunciosPorConjunto: 2, nivelesAnuncios: ["solucion", "producto"],
      conjuntos: [
        { id: "c1", tipo: "interaccion", nombre: "Interactuaron · 30", publico: { texto: "Quien interactuó.", publicos: ["interaccion-30"], nombres: ["Interactuaron · 30 días"] }, excluye: { publicos: ["mensajes-30", "clientes"], nombres: ["Escribieron · 30 días", "Lista de clientes"] }, presupuestoDiario: null },
        { id: "c2", tipo: "interaccion", nombre: "Interactuaron · 90", publico: { texto: "", publicos: ["interaccion-90"], nombres: [] }, excluye: { publicos: [], nombres: [] }, presupuestoDiario: null },
      ],
      anuncios: [{ n: 1, pieza: { calendarId: "cal", postId: "p9" }, textos: { textos: ["¿Ya tienes la cuna?"], titulos: ["Combo cuna"], descripcion: "Entrega gratis", boton: "WHATSAPP_MESSAGE" } }],
    };
    const { borrador: b, avisos } = borradorDelPlan(c, { hoy: "2026-12-08", publicos });
    expect(b).toMatchObject({ nombre: "CH · Evaluación · Dic", objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", inicio: "2026-12-08", fin: "" });
    expect(avisos.join(" ")).toMatch(/repartido/);
    expect(b.conjuntos[0]).toMatchObject({ tipo: "personalizados", presupuesto: { tipo: "diario", monto: "5" } });
    expect(b.conjuntos[0].publico.personalizados).toEqual([{ id: "111", nombre: "Interacción IG + FB 30 días" }]);
    expect(b.conjuntos[0].publico.excluidos).toEqual([{ id: "222", nombre: "Lista de clientes" }]);
    expect(b.conjuntos[0].delPlan.sinCuenta).toEqual(["Escribieron · 30 días"]);
    expect(b.conjuntos[1].delPlan.sinCuenta).toEqual(["Interactuaron · 90 días"]);
    expect(b.anuncios).toHaveLength(2);
    expect(b.anuncios[0]).toMatchObject({ texto: "¿Ya tienes la cuna?", titulo: "Combo cuna", descripcion: "Entrega gratis", piezaPostId: "p9" });
    expect(b.anuncios[0].nombre).toMatch(/^Anuncio 1 · /);
    // Lo que falta para Meta (las piezas, el público sin escoger del conjunto 2) lo dice la validación de siempre.
    const errores = validarBorrador(b, { moneda: "USD", hoy: "2026-12-08" });
    expect(errores.some((e) => /pieza|imagen|video/i.test(e.mensaje))).toBe(true);
    expect(errores.some((e) => /público/i.test(e.mensaje))).toBe(true);
  });
});
