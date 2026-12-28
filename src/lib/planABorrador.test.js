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
    // Un plan de antes (sin lugar, intereses ni reserva) pasa igual: nada nuevo en el borrador.
    expect(b.conjuntos[0].delPlan.lugar).toBeUndefined();
    expect(b.conjuntos[0].delPlan.texto).toBe("Quien interactuó.");
    expect(b.anuncios[0].delPlan).toBeUndefined();
  });

  it("los públicos nuevos: compradores de 180 días, quien vio un producto o empezó a pagar, y el similar de compradores", () => {
    const cuenta = [
      { id: "1", nombre: "Lista de clientes" },
      { id: "2", nombre: "Compradores 180 días" },
      { id: "3", nombre: "ViewContent 30d" },
      { id: "4", nombre: "Iniciaron el pago 30 días" },
      { id: "5", nombre: "Similar (PA, 1%) - Interacción", similar: true },
      { id: "6", nombre: "Similar (PA, 1%) - Compradores 180 días", similar: true },
    ];
    expect(publicoDeLaCuenta("compradores-180", cuenta)?.id).toBe("2");
    // La lista de clientes no es el público de 180 días, aunque los dos hablen de compras.
    expect(publicoDeLaCuenta("clientes", cuenta)?.id).toBe("1");
    expect(publicoDeLaCuenta("clientes", [cuenta[1]])).toBeNull();
    expect(publicoDeLaCuenta("producto-30", cuenta)?.id).toBe("3");
    expect(publicoDeLaCuenta("pago-30", cuenta)?.id).toBe("4");
    expect(publicoDeLaCuenta("similares-clientes", cuenta)?.id).toBe("6");
    expect(publicoDeLaCuenta("similares-1", cuenta)?.id).toBe("5");
    // Sin un similar de compradores no se pone el de interacción en su lugar: se dice que falta.
    expect(publicoDeLaCuenta("similares-clientes", [cuenta[4]])).toBeNull();
  });

  it("lleva el lugar, el género, los intereses como palabras para buscar, los textos 2 al 5 y la reserva", () => {
    const c = {
      id: "presentacion", nombre: "CH · Presentación · Dic", objetivoMeta: "OUTCOME_ENGAGEMENT", appMensajes: "WhatsApp",
      presupuesto: { diario: 30, en: "conjunto" }, calendario: { inicio: "2026-12-01", fin: "" },
      anunciosPorConjunto: 4, encendidos: 2, reservas: [false, false, true, true], nivelesAnuncios: ["inconsciente", "problema", "solucion", "inconsciente"],
      conjuntos: [
        { id: "c1", tipo: "intereses", nombre: "Intereses · Mamá práctica · 30-45 · Ciudad de Panamá", presupuestoDiario: 10, edad: { min: 30, max: 45 }, genero: "mujeres",
          lugar: "Ciudad de Panamá, envíos a todo el país", pais: "PA",
          intereses: [{ texto: "Muebles para el hogar", de: "rubro" }, { texto: "Casa Linda", de: "competencia" }],
          publico: { texto: "Segmentación detallada con intereses amplios.", publicos: [], nombres: [] }, excluye: { publicos: ["clientes"], nombres: ["Lista de clientes"] } },
        { id: "c2", tipo: "advantage", nombre: "Advantage+", presupuestoDiario: 10, edad: null, genero: "todos", lugar: "", pais: "",
          publico: { texto: "Público Advantage+.", publicos: [], nombres: [] }, excluye: { publicos: [], nombres: [] } },
      ],
      anuncios: [
        { n: 1, textos: { textos: ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"], titulos: ["T1", "T2"], descripcion: "D" } },
        { n: 3, textos: { textos: ["Sólo uno"], titulos: ["T"] } },
      ],
    };
    const { borrador: b, avisos } = borradorDelPlan(c, { hoy: "2026-12-08", publicos });
    const [c1, c2] = b.conjuntos;
    expect(c1.publico).toMatchObject({ paises: ["PA"], sexo: "mujeres", edadMin: 30, edadMax: 45, intereses: [] });
    expect(c1.delPlan.lugar).toBe("Ciudad de Panamá, envíos a todo el país");
    expect(c1.delPlan.intereses).toEqual(["Muebles para el hogar", "Casa Linda"]);
    // Lo que el editor enseña del plan lo dice entero: el lugar y las palabras de los intereses.
    expect(c1.delPlan.texto).toMatch(/Lugar: Ciudad de Panamá, envíos a todo el país\./);
    expect(c1.delPlan.texto).toMatch(/Intereses para buscar: Muebles para el hogar; marcas del rubro: Casa Linda\./);
    // Sin lugar en el plan no se inventa el país (queda el del editor) y se dice que falta.
    expect(c2.delPlan.lugar).toBe("");
    expect(c2.delPlan.texto).toMatch(/Falta el lugar/);
    expect(c2.publico.sexo).toBe("todos");
    // El primer texto y el primer título, donde siempre; del 2 al 5, aparte (el sexto no cabe en Meta).
    expect(b.anuncios[0]).toMatchObject({ texto: "Uno", titulo: "T1", delPlan: { textos: ["Dos", "Tres", "Cuatro", "Cinco"], titulos: ["T2"], reserva: false } });
    expect(b.anuncios[1].delPlan).toBeUndefined();
    // Los dos últimos son de reserva: lo dice su nombre (todo se crea en pausa; no nacen «apagados»).
    expect(b.anuncios[2].nombre).toMatch(/ · reserva$/);
    expect(b.anuncios[2].delPlan).toMatchObject({ reserva: true, textos: [] });
    expect(b.anuncios[3].nombre).toMatch(/ · reserva$/);
    expect(b.anuncios[0].nombre).not.toMatch(/reserva/);
    expect(avisos.join(" ")).toMatch(/del 2 al 5/);
    expect(avisos.join(" ")).toMatch(/2 anuncios van de reserva/);
    expect(avisos.join(" ")).toMatch(/dónde se muestran/);
    expect(avisos.join(" ")).toMatch(/palabras para buscar/);
    // El borrador sigue siendo válido de forma (lo que falta para Meta lo dice la validación de siempre).
    expect(validarBorrador(b, { moneda: "USD", hoy: "2026-12-08" }).some((e) => e.campo === "sexo" || e.campo === "paises")).toBe(false);
  });
});
