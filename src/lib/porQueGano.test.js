import { describe, it, expect } from "vitest";
import { porQueGano, textoDePorQueGano, dudaDe } from "./porQueGano.js";

const t = (valor) => ({ valor, suficiente: true });
const fila = (id, costo, extra = {}) => ({
  id, nombre: id, tipoResultado: "conversacion", nombreResultado: "conversaciones", gasto: 50, resultados: costo ? Math.round(50 / costo) : 0, costo,
  etapa: "presentacion", pocoGasto: false, tasas: { clic: t(2), pagina: t(20) }, ...extra,
});
const d = (n) => `$${n}`;

describe("por qué ganó el mejor anuncio", () => {
  it("el más barato con muestra, en qué paso les gana a los otros y la duda que responde", () => {
    const filas = [fila("a", 0.5, { tasas: { clic: t(4), pagina: t(20) } }), fila("b", 1), fila("c", 2)];
    const [g] = porQueGano(filas, { dinero: d, mensajes: { a: { nombre: "Piel sensible", objecion: "¿No le irrita?", garantia: "Probado por pediatras" } } });
    expect(g).toMatchObject({ ganador: true, id: "a", segundo: "b" });
    expect(g.titulo).toMatch(/\$0\.5 cada resultado, frente a \$1/);
    expect(g.razones).toEqual([expect.stringMatching(/Lo tocan más: el 4 %.*los otros, el 2 %/)]);
    expect(g.duda).toMatchObject({ duda: "¿No le irrita?", respuesta: "Probado por pediatras" });
    expect(g.aviso).toBe("");
    expect(textoDePorQueGano([g])).toMatch(/La duda que responde: «¿No le irrita\?» → Probado por pediatras/);
  });

  it("no inventa: sin ángulo lo dice, sin ventaja en un paso lo dice, y con pocos resultados avisa", () => {
    const [g] = porQueGano([fila("a", 0.5, { resultados: 8 }), fila("b", 1)], { dinero: d });
    expect(g.duda).toBeNull();
    expect(g.sinDuda).toMatch(/No se sabe qué duda responde/);
    expect(g.razones[0]).toMatch(/No destaca en un paso concreto/);
    expect(g.aviso).toMatch(/8 resultados: es una señal/);
    expect(textoDePorQueGano([g], { textos: { a: "Envío hoy" }, dudas: ["¿Llega hoy?"] })).toMatch(/PROPÓN cuál responde[\s\S]*«¿Llega hoy\?»/);
    expect(dudaDe({ nombre: "x" })).toBeNull();
  });

  it("sin ganador claro no corona a nadie: parejos, poco gasto, un solo resultado o un solo anuncio", () => {
    expect(porQueGano([fila("a", 0.95), fila("b", 1)], { dinero: d })[0]).toMatchObject({ ganador: false, titulo: expect.stringMatching(/van parejos/) });
    expect(porQueGano([fila("a", 0.5), fila("b", 1, { pocoGasto: true })], { dinero: d })[0].ganador).toBe(false);
    expect(porQueGano([fila("a", 0.5, { resultados: 2 }), fila("b", null)], { dinero: d })[0].ganador).toBe(false);
    expect(porQueGano([fila("a", 0.5)], { dinero: d })).toEqual([]);
  });

  it("una conversación y una compra no compiten; otra etapa se avisa", () => {
    const compra = { tipoResultado: "compra", nombreResultado: "compras" };
    const g = porQueGano([
      fila("a", 0.5), fila("b", 1, { etapa: "accion" }), fila("w", 9, { ...compra, gasto: 90, resultados: 10 }), fila("x", 20, { ...compra, gasto: 100, resultados: 5 }),
    ], { dinero: d });
    expect(g.map((x) => x.id)).toEqual(["w", "a"]);
    expect(g[1].aviso).toMatch(/otra etapa/);
  });
});
