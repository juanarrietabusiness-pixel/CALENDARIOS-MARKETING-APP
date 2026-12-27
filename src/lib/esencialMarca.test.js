import { describe, it, expect } from "vitest";
import { PASOS_ESENCIAL, limpiarEsencial, progresoEsencial, pautaEsencial, cuentasDe, resumenEsencial } from "./esencialMarca";

describe("lo esencial de una marca", () => {
  it("se limpia: sólo lo conocido, las opciones válidas y sin vacíos", () => {
    const e = limpiarEsencial({ whatsapp: "  +507 6000-0000 ", objetivo: "dominar", trato: "usted", raro: "x", queVende: "", noDecir: "No decir «barato»." });
    expect(e).toEqual({ whatsapp: "+507 6000-0000", trato: "usted", noDecir: "No decir «barato»." });
    expect(limpiarEsencial(null)).toEqual({});
  });

  it("el avance va por pasos y dice cuál falta", () => {
    expect(progresoEsencial({})).toMatchObject({ hechos: 0, total: PASOS_ESENCIAL.length, falta: "contacto", completo: false });
    expect(progresoEsencial({ instagram: "@x" }).falta).toBe("vende");
    const todo = { instagram: "@x", queVende: "Pan", objetivo: "ambos", trato: "tu", seGraba: "no", imagen: "propia", ritmo: "semana", cuentas: "@otra" };
    expect(progresoEsencial(todo)).toMatchObject({ completo: true, falta: null });
  });

  it("las cuentas salen sin @, sin enlace y sin repetir", () => {
    expect(cuentasDe("@Tienda.Bebe\nhttps://www.instagram.com/otra_cuenta/?hl=es, tienda.bebe; con espacios no")).toEqual(["tienda.bebe", "otra_cuenta", "con"]);
    expect(cuentasDe("")).toEqual([]);
  });

  it("la pauta dice el trato, el objetivo, lo prohibido y el único contacto", () => {
    const t = pautaEsencial({ queVende: "Pañales", objetivo: "ventas", trato: "usted", noDecir: "No prometer entrega en una hora.", seGraba: "no", whatsapp: "+507 6000-0000", cuentas: "@otra" }, { nombre: "Baby Caleb" });
    expect(t).toContain("Qué vende Baby Caleb: Pañales");
    expect(t).toContain("de USTED siempre");
    expect(t).toContain("NUNCA se dice ni se promete: No prometer entrega en una hora.");
    expect(t).toContain("nadie de la marca sale a cámara");
    expect(t).toContain("WhatsApp +507 6000-0000");
    expect(t).toContain("@otra");
    expect(pautaEsencial({})).toBe("");
  });

  it("el resumen cabe en una línea", () => {
    expect(resumenEsencial({ objetivo: "ambos", trato: "tu", seGraba: "a-veces" })).toBe("Las dos cosas · De tú · A veces");
  });
});
