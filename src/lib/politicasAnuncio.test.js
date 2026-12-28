import { describe, it, expect } from "vitest";
import { tiposDeNegocioEn, causasProbables } from "./politicasAnuncio.js";
import { revisionPrevia } from "./revisionPrevia.js";

describe("los tipos de negocio con reglas propias", () => {
  it("reconoce alcohol, apuestas, suplementos, belleza, dinero, citas y salud por sus palabras", () => {
    const ids = (t) => tiposDeNegocioEn([t]).map((x) => x.id);
    expect(ids("Cervezas artesanales a domicilio")).toEqual(["alcohol"]);
    expect(ids("Casino en línea con bono")).toEqual(["apuestas"]);
    expect(ids("Quemador de grasa natural")).toEqual(["suplementos"]);
    expect(ids("Bótox y rellenos de labios")).toEqual(["belleza"]);
    expect(ids("Aprende trading desde cero")).toEqual(["dinero"]);
    expect(ids("La app de citas de Panamá")).toEqual(["citas"]);
    expect(ids("Clínica dental en el centro")).toEqual(["salud"]);
  });

  it("no se dispara con palabras ambiguas ni con un negocio cualquiera", () => {
    expect(tiposDeNegocioEn(["Vino a vernos mucha gente al bar de jugos", "Colchones y almohadas"])).toEqual([]);
  });

  it("las causas probables salen ordenadas: primero lo que habla de quien lee", () => {
    const c = causasProbables(["¿Tienes sobrepeso? Resultados en 7 días con este suplemento"]);
    expect(c.map((x) => x.clase)).toEqual(["personal", "promesa", "negocio:suplementos"]);
    expect(c[0].texto).toMatch(/«.*sobrepeso.*»/i);
    expect(causasProbables([])).toEqual([]);
  });
});

describe("la revisión antes de publicar con los puntos nuevos", () => {
  const imagen = { tipo: "imagen", clave: "o/c/a.jpg", hash: "h1" };
  const base = (mas = {}) => ({
    nombre: "Campaña", objetivo: "OUTCOME_TRAFFIC", destino: "web", inicio: "2026-12-29",
    conjuntos: [{ nombre: "A", tipo: "abierto", presupuesto: { tipo: "diario", monto: 10 }, publico: { paises: ["PA"], edadMin: 16, edadMax: 65 } }],
    anuncios: [{ formato: "unico", medio: imagen, texto: "Cervezas artesanales a domicilio. Entra a la web.", titulo: "Cervezas", enlace: "https://tienda.example", boton: "LEARN_MORE" }],
    ...mas,
  });
  const punto = (r, id) => r.puntos.find((p) => p.id === id);

  it("alcohol con un público de 16 años: avisa y manda a subir la edad", () => {
    const r = revisionPrevia({ borrador: base(), hoy: "2026-12-28" });
    const p = punto(r, "negocio:alcohol");
    expect(p.luz).toBe("amarillo");
    expect(p.titulo).toMatch(/sube la edad mínima a 18/);
    expect(p.paso).toBe(2);
  });

  it("con la edad bien, sólo recuerda la regla", () => {
    const b = base();
    b.conjuntos[0].publico.edadMin = 21;
    const p = punto(revisionPrevia({ borrador: b, hoy: "2026-12-28" }), "negocio:alcohol");
    expect(p.titulo).toMatch(/Parece un anuncio de bebidas alcohólicas/);
    expect(p.paso).toBeUndefined();
  });

  it("dos anuncios con la misma imagen: aviso; y siempre recuerda la versión vertical y las ubicaciones", () => {
    const b = base();
    b.anuncios.push({ ...b.anuncios[0], texto: "Otra forma de decirlo, muy distinta. Mira la web." });
    const r = revisionPrevia({ borrador: b, hoy: "2026-12-28" });
    expect(punto(r, "misma-pieza:0").titulo).toMatch(/usan la misma imagen/);
    expect(punto(r, "vertical").luz).toBe("manual");
    expect(punto(r, "ubicaciones").titulo).toMatch(/menos WhatsApp/);
    expect(punto(r, "piezas").texto).toMatch(/partes del cuerpo en primer plano/);
  });

  it("en una campaña de ventas dice si el píxel registró compras en 28 días", () => {
    const b = base({ objetivo: "OUTCOME_SALES", pixelId: "77" });
    const con = (compras28) => revisionPrevia({ borrador: b, hoy: "2026-12-28", ahora: new Date("2026-12-28T12:00:00Z"), hechos: { pixeles: [{ id: "77", ultimo: "2026-12-28T10:00:00Z", ...(compras28 === undefined ? {} : { compras28 }) }] } });
    expect(punto(con(0), "pixel-compras").luz).toBe("amarillo");
    expect(punto(con(12), "pixel-compras").titulo).toMatch(/12 compras/);
    // Sin el dato no se afirma nada.
    expect(punto(con(undefined), "pixel-compras")).toBeUndefined();
    expect(punto(con(null), "pixel-compras")).toBeUndefined();
  });

  it("con WhatsApp recuerda el saludo y el mensaje ya escrito", () => {
    const b = base({ objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp" });
    expect(punto(revisionPrevia({ borrador: b, hoy: "2026-12-28" }), "saludo").luz).toBe("manual");
  });
});
