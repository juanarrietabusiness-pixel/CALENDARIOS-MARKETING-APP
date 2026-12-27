import { afterEach, describe, expect, it } from "vitest";
import { PESTANAS_DE_NEGOCIO } from "./rutas";
import { fijarYo, esteCliente, nombreRedes, rutaRedes } from "./sesionActual";
import { calidadesDisponibles, modeloPorId } from "./estudioCatalogo";
import { TIPOS_DE_VIDEO, tiposDeVideo } from "./tiposDeVideo";

// Entrega 6 de docs/auditoria-plataforma-2026-12.md: lo que ve un negocio, sin abrir la pantalla.
describe("la pantalla de un negocio", () => {
  afterEach(() => fijarYo(null));

  it("tiene cinco pestañas, con «Ideas» (lo que funciona en su rubro)", () => {
    expect(PESTANAS_DE_NEGOCIO.map(([id, nombre]) => `${id}:${nombre}`)).toEqual(["calendario:Calendario", "crear:Crear", "referencias:Ideas", "marca:Mi marca", "resultados:Resultados"]);
  });

  it("habla de «tu negocio» y de «Tus redes»; la agencia, como siempre", () => {
    fijarYo({ rol: "admin" });
    expect([esteCliente(), nombreRedes(), rutaRedes()]).toEqual(["este cliente", "Ajustes → Integraciones", "/ajustes#integraciones"]);
    fijarYo({ rol: "admin", empresa: { nombre: "Tacos", modo: "negocio" } });
    expect([esteCliente(), nombreRedes(), rutaRedes()]).toEqual(["tu negocio", "Ajustes → Tus redes", "/ajustes#redes"]);
  });

  it("escoge calidad, no modelo: sin motor no hay ninguna, y uno en pausa nunca sale", () => {
    expect(calidadesDisponibles({})).toEqual([]);
    const todas = calidadesDisponibles({ google: true, kie: true, fal: true, higgsfield: true });
    expect(todas.length).toBeGreaterThan(1);
    expect(todas.every((c) => c.modelo && !c.modelo.enPausa)).toBe(true);
    for (const id of ["gemini-omni-1-2-kie", "topaz-video-kie"]) expect(modeloPorId(id).enPausa).toBe(true);
  });

  it("cada forma de hacer un video tiene un solo nombre", () => {
    const nombres = Object.values(TIPOS_DE_VIDEO).map((t) => t.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(tiposDeVideo(["clip"])[0]).toEqual(["clip", "Clip rápido", expect.any(String)]);
  });
});
