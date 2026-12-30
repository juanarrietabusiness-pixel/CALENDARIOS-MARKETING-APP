import { describe, it, expect } from "vitest";
import { suenaAAprobacion, seReintenta, conLaCola, comentariosDeLaCola, siguientePeticion } from "./respuestasCliente.js";

describe("un «me gusta» escrito en «Pedir un cambio»", () => {
  it.each(["Este me gusta", "me encanta!!", "Perfecto", "Quedó hermoso", "👍", "Aprobado", "Todo bien"])("«%s» es un sí", (t) => {
    expect(suenaAAprobacion(t)).toBe(true);
  });
  it.each(["Me gusta pero cambia el color", "No me gusta", "Perfecto, falta el precio", "Cambiar la foto", "", "Me gusta más el otro", "Está bien, quita el logo"])("«%s» no", (t) => {
    expect(suenaAAprobacion(t)).toBe(false);
  });
});

describe("la cola de respuestas de este teléfono", () => {
  const una = { n: 1, ids: ["a"], estado: "aprobado", revisor: "María", fecha: "2026-12-30T10:00:00.000Z" };
  it("lo que espera se ve ya respondido, encima de lo del servidor", () => {
    const r = conLaCola({ a: { estado: "cambios" }, b: { estado: "aprobado" } }, [una]);
    expect(r.a).toMatchObject({ estado: "aprobado", revisor: "María" });
    expect(r.b.estado).toBe("aprobado");
  });
  it("aprobar varias va de 100 en 100", () => {
    const ids = Array.from({ length: 130 }, (_, i) => `p${i}`);
    const p = siguientePeticion({ ...una, ids });
    expect(p.ruta).toBe("/aprobaciones");
    expect(p.cuerpo.postIds).toHaveLength(100);
    expect(p.queda.ids).toHaveLength(30);
    expect(siguientePeticion(p.queda).queda).toBe(null);
  });
  it("un cambio son dos pasos: la respuesta y su comentario, que si falla se reintenta solo", () => {
    const p = siguientePeticion({ ...una, estado: "cambios", comentario: "Otra foto" });
    expect(p).toMatchObject({ ruta: "/aprobacion", cuerpo: { postId: "a", estado: "cambios", comentario: "Otra foto" } });
    const q = siguientePeticion(p.queda);
    expect(q).toMatchObject({ ruta: "/comentario", cuerpo: { postId: "a", texto: "Otra foto", nombre: "María" }, queda: null });
    expect(comentariosDeLaCola([p.queda])).toHaveLength(1);
    // Con sólo el comentario por mandar, la respuesta ya la tiene el servidor: la cola no la pisa.
    expect(conLaCola({}, [p.queda])).toEqual({});
  });
  it("sin red o con el servidor caído se reintenta; lo que rechaza, no", () => {
    expect([0, 500, 503, 429].every(seReintenta)).toBe(true);
    expect([400, 404].some(seReintenta)).toBe(false);
  });
});

it("la página del cliente no lleva expresiones que Safari anterior a iOS 16.4 no entiende (la dejan en blanco)", async () => {
  const { readFileSync } = await import("node:fs");
  const codigo = readFileSync(new URL("./respuestasCliente.js", import.meta.url), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  expect(codigo).not.toMatch(/\(\?<[!=]/);
});
