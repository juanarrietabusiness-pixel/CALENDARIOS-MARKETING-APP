// El país de cada empresa (0097): sus fechas, su moneda, su español y que ningún texto le hable de Panamá ni de otra agencia.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { localDelPais, adaptarTexto, adaptarPeticion } from "../../worker/lib/pais.js";
import { PAISES, paisDeZona, zonasDe } from "../../src/lib/paises.js";
import { ZONAS } from "../../src/lib/zona.js";
import { fijarLocal, enSuPais, impuestoDe } from "../../src/lib/local.js";
import { CATALOGO, catalogoDelAnio, fechasDelMes, preferenciasFechas } from "../../src/lib/fechasEspeciales.js";
import { conReglaIdioma } from "../../src/lib/idioma.js";
import { problemasDeTexto } from "../../src/lib/revisionMes.js";
import { numeroWhatsApp } from "../../src/lib/enviarCliente.js";
import { textoDeEmpresa } from "../../worker/lib/mcpEmpresa.js";

afterEach(() => fijarLocal(null));
const el = (pais, anio, nombre) => catalogoDelAnio(anio, localDelPais(pais)).find((f) => f.nombre.startsWith(nombre))?.fecha;

describe("los países", () => {
  it("todas las zonas de la lista son de un país, y al revés", () => {
    for (const z of ZONAS) expect(paisDeZona(z.id), z.id).not.toBe("");
    for (const p of PAISES) for (const z of p.zonas) expect(ZONAS.some((x) => x.id === z), z).toBe(true);
    expect(zonasDe("MX")[0]).toBe("America/Mexico_City");
  });
  it("cada país tiene lo suyo entero, y sus fechas existen y no se repiten", () => {
    for (const p of PAISES) {
      const l = localDelPais(p.id);
      expect(l.moneda.simbolo && l.impuesto.nombre && l.telefono.prefijo && l.pagos, p.id).toBeTruthy();
      for (const anio of [2026, 2027, 2028]) {
        const c = catalogoDelAnio(anio, l);
        expect(new Set(c.map((f) => f.id)).size, p.id).toBe(c.length);
        for (const f of c) expect(new Date(`${f.fecha}T12:00:00Z`).toISOString().slice(0, 10), `${p.id} ${f.nombre}`).toBe(f.fecha);
      }
    }
  });
});

describe("las fechas de cada país", () => {
  it("el Día de la Madre cae donde toca", () => {
    expect(el("MX", 2027, "Día de la Madre")).toBe("2027-05-10");
    expect(el("ES", 2027, "Día de la Madre")).toBe("2027-05-02");
    expect(el("AR", 2027, "Día de la Madre")).toBe("2027-10-17");
    expect(el("DO", 2027, "Día de las Madres")).toBe("2027-05-30");
  });
  it("los festivos de Colombia se trasladan al lunes, y lo de Pascua se calcula", () => {
    expect(el("CO", 2027, "Independencia de Cartagena")).toBe("2027-11-15");
    expect(el("BO", 2027, "Corpus Christi")).toBe("2027-05-27");
    expect(el("AR", 2027, "Lunes de Carnaval")).toBe("2027-02-08");
  });
  it("a otro país no le salen los feriados de Panamá, y a Panamá y a la agencia les sale lo de siempre", () => {
    for (const p of PAISES.filter((x) => x.id !== "PA")) expect(catalogoDelAnio(2027, localDelPais(p.id)).some((f) => /Panamá|Colón|Los Santos \(|bandera nacional/.test(f.nombre)), p.id).toBe(false);
    expect(catalogoDelAnio(2027, localDelPais("PA"))).toEqual(catalogoDelAnio(2027, null));
    expect(catalogoDelAnio(2027, null)).toHaveLength(CATALOGO.length);
  });
  it("esconder una fecha de su país se recuerda, y una fecha que no existe no se cuela", () => {
    const mx = localDelPais("MX");
    const madre = catalogoDelAnio(2027, mx).find((f) => f.nombre === "Día de la Madre");
    expect(fechasDelMes(2027, 4, { ocultas: [madre.id] }, mx).some((f) => f.id === madre.id)).toBe(false);
    expect(preferenciasFechas({ propias: [{ id: "x", nombre: "Aniversario", dia: "02-30" }] }, mx).propias).toHaveLength(0);
  });
});

describe("lo que se le dice a la IA y a su Claude", () => {
  const peticion = {
    system: "Eres el asistente de contenido de la agencia Juancito Ads, dedicado al cliente «Tacos».\n· En español de Panamá, con tildes. HOY: lunes, hora de Panamá. HASHTAGS: #Panama",
    messages: [{ role: "user", content: "Eres director de arte de una agencia en Panamá. Suma el ITBMS." }, { role: "assistant", content: [{ type: "thinking", thinking: "en Panamá", signature: "x" }] }],
    tools: [{ name: "web_search", user_location: { type: "approximate", country: "PA", timezone: "America/Panama" } }],
  };
  it("la agencia no nota nada", () => {
    expect(adaptarPeticion(peticion, null)).toBe(peticion);
    expect(textoDeEmpresa("Las horas son de Panamá.")).toContain("Panamá");
  });
  it("una empresa de México no oye hablar de Panamá ni de Juancito Ads; lo firmado por la IA no se toca", () => {
    const r = adaptarPeticion(peticion, localDelPais("MX"));
    const dicho = JSON.stringify([r.system, r.messages[0], r.tools]);
    expect(dicho).not.toMatch(/Panam|Juancito|ITBMS|"PA"/);
    expect(dicho).toContain("México");
    expect(dicho).toContain("IVA");
    expect(r.messages[1]).toEqual(peticion.messages[1]);
  });
  it("los pedidos que se escriben en el código quedan limpios para otra empresa", () => {
    const fuera = /agencia Juancito Ads|agencia(?: de Meta Ads)? en Panamá|spañol de Panamá/;
    for (const f of ["src/api.js", "src/lib/director.js", "src/lib/kitMarca.js", "src/lib/guionAnimadoIA.js", "src/lib/numerosNegocio.js", "src/lib/estudioMercado.js", "src/lib/informeAnuncios.js", "src/lib/inspiracion.js",
      "worker/lib/informes.js", "worker/lib/auditorias.js", "worker/lib/cerebro/preparar.js", "worker/lib/cerebro/proponer.js", "src/lib/directorMusical.js", "src/lib/loMejor.js"]) {
      const texto = readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
      expect(adaptarTexto(texto, localDelPais("CO")), f).not.toMatch(fuera);
    }
  });
  it("el español es el suyo", () => {
    const s = (trato) => JSON.stringify(conReglaIdioma({ system: "Hola" }, trato).system);
    expect(s("vos")).toContain("Río de la Plata");
    expect(s("vosotros")).toContain("español de España");
    expect(s("tu")).toContain("español latino neutro");
  });
  it("a una empresa argentina no se le marca el voseo como falta", () => {
    const post = { format: "post", descripcion: "Vení a conocer la tienda, tenés que verla." };
    const voseo = (trato) => problemasDeTexto(post, { trato }).some((p) => /voseo|vos\b/i.test(JSON.stringify(p)));
    expect(voseo("tu")).toBe(true);
    expect(voseo("vos")).toBe(false);
  });
});

describe("la pantalla", () => {
  it("el impuesto y las formas de pago son los suyos", () => {
    expect(enSuPais("sin ITBMS")).toBe("sin ITBMS");
    fijarLocal(localDelPais("PE"));
    expect(enSuPais("sin ITBMS, con Yappy")).toBe("sin IGV, con Yape");
    expect(impuestoDe().tasa).toBe(18);
  });
  it("un teléfono sin código lleva el de su país", () => {
    expect(numeroWhatsApp("6123-4567")).toBe("50761234567");
    expect(numeroWhatsApp("55 1234 5678", localDelPais("MX"))).toBe("525512345678");
    expect(numeroWhatsApp("0412 123 4567", localDelPais("VE"))).toBe("584121234567");
    expect(numeroWhatsApp("+34 612 345 678", localDelPais("PE"))).toBe("34612345678");
  });
});
