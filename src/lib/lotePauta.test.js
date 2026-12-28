import { describe, it, expect } from "vitest";
import { loteDeLaDireccion, direccionDelLote, busquedaDelCuadro } from "./lotePauta";

describe("el lote abierto por la dirección", () => {
  it("«?lote=mes» abre el mes completo, como siempre", () => {
    expect(loteDeLaDireccion(new URLSearchParams("lote=mes&mes=2026-12"))).toEqual({ alcance: "mes", mes: "2026-12" });
  });

  it("«?lote=pauta» abre los anuncios por niveles con su etapa, y va y vuelve por la dirección", () => {
    const url = direccionDelLote("/cliente/c1/crear/galeria", { n: 3, etapa: "presentacion", nivel: "problema", productoId: "sofa" }, "Producto o Beneficios; distintas.");
    expect(url.startsWith("/cliente/c1/crear/galeria?lote=pauta&")).toBe(true);
    const q = new URL(url, "https://x.test").searchParams;
    expect(loteDeLaDireccion(q)).toEqual({
      alcance: "anuncios", pauta: { etapa: "presentacion", nivel: "problema" }, cuantas: { problema: 3 }, productoId: "sofa", indicacion: "Producto o Beneficios; distintas.",
    });
    // Como mucho 6 (los anuncios de un conjunto), al menos 1.
    expect(loteDeLaDireccion(new URLSearchParams("lote=pauta&etapa=evaluacion&nivel=solucion&n=40")).cuantas).toEqual({ solucion: 6 });
  });

  it("«?lote=anuncios» de la revisión 3Q abre los niveles de su etapa y, con la etapa, va a pauta", () => {
    const q = new URLSearchParams({ lote: "anuncios", niveles: "producto", etapa: "conversion", pide: "Ganchos nuevos." });
    expect(loteDeLaDireccion(q)).toEqual({
      alcance: "anuncios", pauta: { etapa: "conversion" }, cuantas: { producto: 3 }, productoId: "", indicacion: "Ganchos nuevos.",
    });
    // Sin niveles ni etapa: el lote de anuncios con la matriz, sin marcar nada.
    expect(loteDeLaDireccion(new URLSearchParams("lote=anuncios"))).toEqual({ alcance: "anuncios", cuantas: null, productoId: "", indicacion: "" });
  });

  it("del cuadro de personas y mensajes: «angulo» y «perfil» van al lote; sin ellos, todo como antes", () => {
    const q = busquedaDelCuadro({ niveles: ["problema"], angulo: "sofa:visitas", perfil: "Mamá práctica", pide: "Tres ganchos." });
    expect(loteDeLaDireccion(new URLSearchParams(q))).toEqual({
      alcance: "anuncios", cuantas: { problema: 3 }, productoId: "sofa", indicacion: "Tres ganchos.", angulo: "visitas", perfil: "Mamá práctica",
    });
    // No lleva etapa: las piezas no se marcan «Va a pauta» solas.
    expect(new URLSearchParams(q).has("etapa")).toBe(false);
    // Sólo la persona.
    expect(loteDeLaDireccion(new URLSearchParams("lote=anuncios&niveles=producto&perfil=Mam%C3%A1"))).toMatchObject({ productoId: "", perfil: "Mamá" });
    expect("angulo" in loteDeLaDireccion(new URLSearchParams("lote=anuncios&niveles=producto&perfil=Mam%C3%A1"))).toBe(false);
    // Un ángulo mal escrito no entra.
    const malo = loteDeLaDireccion(new URLSearchParams("lote=anuncios&niveles=producto&angulo=sin-producto"));
    expect(malo.productoId).toBe("");
    expect("angulo" in malo).toBe(false);
    // En «pauta», el producto del ángulo manda sobre «producto».
    expect(loteDeLaDireccion(new URLSearchParams("lote=pauta&niveles=problema&producto=otro&angulo=sofa:visitas"))).toMatchObject({ productoId: "sofa", angulo: "visitas" });
  });

  it("otra cosa no abre nada", () => {
    expect(loteDeLaDireccion(new URLSearchParams("receta=foto"))).toBe(false);
    expect(loteDeLaDireccion(null)).toBe(false);
  });
});
