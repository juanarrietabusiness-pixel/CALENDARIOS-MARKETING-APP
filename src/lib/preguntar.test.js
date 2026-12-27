import { describe, it, expect } from "vitest";
import { preguntar, escucharPreguntas, partirPregunta } from "./preguntar";

describe("preguntar", () => {
  it("sin nadie que la pinte, es que no", async () => {
    expect(await preguntar("¿Borrar?")).toBe(false);
  });
  it("espera la respuesta y una nueva cierra la anterior con un no", async () => {
    let vista = null;
    const soltar = escucharPreguntas((p) => { vista = p; });
    const una = preguntar("¿Borrar el mes? No se puede deshacer.", { si: "Borrar", peligro: true });
    expect(vista).toMatchObject({ titulo: "¿Borrar el mes?", detalle: "No se puede deshacer.", si: "Borrar", peligro: true });
    const dos = preguntar("¿Otra?");
    expect(await una).toBe(false);
    vista.responder(true);
    expect(await dos).toBe(true);
    expect(vista).toBe(null);
    soltar();
  });
  it("parte la pregunta de su explicación", () => {
    expect(partirPregunta("Ya hay un informe de mayo. ¿Volver a escribirlo? El enlace se mantiene.")).toEqual({ titulo: "¿Volver a escribirlo?", detalle: "Ya hay un informe de mayo. El enlace se mantiene." });
    expect(partirPregunta("Sin signos")).toEqual({ titulo: "Sin signos", detalle: "" });
  });
});
