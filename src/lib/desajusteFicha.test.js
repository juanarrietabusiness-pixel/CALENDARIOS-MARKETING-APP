import { describe, it, expect } from "vitest";
import { desajusteConLaFicha } from "./desajusteFicha.js";

const campana = (tipoResultado, gasto, mas = {}) => ({ tipoResultado, ventanas: { 30: { gasto } }, ...mas });

describe("¿lo que hacen las campañas coincide con la ficha?", () => {
  it("si las campañas buscan lo que dice la ficha, no dice nada", () => {
    expect(desajusteConLaFicha({ canales: ["whatsapp"], campanas: [campana("conversacion", 100)] })).toBeNull();
    expect(desajusteConLaFicha({ canales: ["whatsapp", "web"], campanas: [campana("conversacion", 100), campana("compra", 100)] })).toBeNull();
  });

  it("la ficha dice web y el gasto va a conversaciones: avisa y manda a los números, sin cambiar nada", () => {
    const d = desajusteConLaFicha({ canales: ["web"], campanas: [campana("conversacion", 70), campana("compra", 30)] });
    expect(d).toMatchObject({ tono: "aviso", hacen: "whatsapp", parte: 70, arreglo: { ir: ["marca", "negocio"] } });
    expect(d.texto).toMatch(/El 70 % de lo que gastan tus campañas busca conversaciones de WhatsApp, pero en los números del negocio dice que vendes sólo por la web/);
  });

  it("una prueba pequeña en el otro canal no es un desajuste, y lo apagado o sin gasto no cuenta", () => {
    expect(desajusteConLaFicha({ canales: ["whatsapp"], campanas: [campana("conversacion", 90), campana("compra", 10)] })).toBeNull();
    expect(desajusteConLaFicha({ canales: ["whatsapp"], campanas: [campana("conversacion", 50), campana("compra", 500, { encendido: false })] })).toBeNull();
  });

  it("alcance y tráfico no se juzgan: no dicen por dónde se vende", () => {
    expect(desajusteConLaFicha({ canales: ["whatsapp"], campanas: [campana("alcance", 500), campana("clic", 300), campana("conversacion", 50)] })).toBeNull();
  });

  it("las de formulario se dicen aparte, sin alarma", () => {
    const d = desajusteConLaFicha({ canales: ["whatsapp"], campanas: [campana("cliente", 60), campana("conversacion", 40)] });
    expect(d).toMatchObject({ tono: "info", hacen: "formulario", parte: 60, arreglo: null });
    expect(d.texto).toMatch(/clientes potenciales, no ventas ni conversaciones/);
  });

  it("sin ficha o sin gasto no hay con qué juzgar", () => {
    expect(desajusteConLaFicha({ canales: [], campanas: [campana("compra", 10)] })).toBeNull();
    expect(desajusteConLaFicha({ canales: ["web"], campanas: [] })).toBeNull();
  });
});
