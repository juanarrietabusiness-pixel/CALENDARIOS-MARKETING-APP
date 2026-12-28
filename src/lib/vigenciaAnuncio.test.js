import { describe, it, expect } from "vitest";
import { vigenciaComoAnuncio, ofertasVigentes } from "./vigenciaAnuncio.js";
import { venceDePieza, piezaVencida, temporadaDelMes } from "./planCiclo.js";

const HOY = "2026-12-28";
const vencida = (post, fecha) => piezaVencida({ fecha, vence: venceDePieza(post, fecha) }, HOY);
const PROMO = "Y por la compra de sus lentes se lleva un regalo, hasta agotar existencias.";

describe("lo que ya pasó y se seguía proponiendo como anuncio (28-dic)", () => {
  it("el Día de las Madres que sólo está en los textos de anuncio", () => {
    expect(vencida({ descripcion: `En Ciudad de Panamá, 40 minutos. ${PROMO}`, anuncio: { textos: ["Lentes en 40 minutos", "Aros gratis y su regalo de Día de las Madres"], titulos: ["El regalo de mamá"] } }, "2026-12-02")).toBe(true);
    expect(vencida({ descripcion: "¿Mamá aleja el celular?", anuncio: { textos: ["Diciembre es su mes: su regalo de Día de las Madres"] } }, "2026-12-01")).toBe(true);
  });

  it("el mes de mamá dicho sin nombrar la fecha", () => {
    expect(vencida({ textoPieza: "5 regalos para mamá y uno más por ser su mes", descripcion: PROMO }, "2026-12-05")).toBe(true);
    expect(vencida({ descripcion: `Regálale a mamá lentes nuevos sin pagar todo de una vez. ${PROMO}` }, "2026-12-04")).toBe(true);
    // Mamá sin su mes, o «su mes» sin mamá, no es de esa fecha.
    expect(vencida({ descripcion: "El bebé duerme y la mamá por fin también. Pañales Nateen por caja." }, "2026-12-04")).toBe(false);
    expect(vencida({ descripcion: "Mamá, ¿ya pediste los pañales? Regalo para tu bebé con la compra." }, "2026-06-04")).toBe(false);
  });

  it("el décimo caduca unos días después de su pago, aunque la caja sea «para todo el mes»", () => {
    const p = { descripcion: "¿Ya cayó el décimo? 💸 Deja resuelto el mes: pañales y wipes para todo el mes. Oferta: escríbenos «DÉCIMO»." };
    expect(venceDePieza(p, "2026-12-03")).toMatchObject({ hasta: "2026-12-22", promo: false });
    expect(vencida(p, "2026-12-03")).toBe(true);
    expect(venceDePieza({ descripcion: "Tu décimo rinde más." }, "2026-08-10")).toMatchObject({ hasta: "2026-08-22" });
    expect(venceDePieza({ descripcion: "Te decimos cuál te cabe. Estamos en el décimo piso." }, "2026-12-03")).toBeNull();
  });

  it("un evento con su día escrito no se alarga porque diga «fin de año» o «diciembre»", () => {
    expect(venceDePieza({ textoPieza: "Última Súper Feria del año · sábado 26 diciembre", descripcion: "Antes de fin de año. Diciembre es para ver bien." }, "2026-12-25")).toMatchObject({ hasta: "2026-12-26" });
  });

  it("una fiesta no se alarga porque nombre el mes siguiente", () => {
    expect(venceDePieza({ descripcion: "¿Ves halos en las luces de Navidad? No lo dejes para enero." }, "2026-12-15")).toMatchObject({ hasta: "2026-12-25" });
  });
});

describe("lo vigente se queda", () => {
  it("ofertas con su fin por delante o que valen todo el mes", () => {
    expect(vencida({ descripcion: "Navidad y Reyes Magos: combos con regalo, hasta el 6 de enero. Promoción lanzada el 9 de diciembre." }, "2026-12-09")).toBe(false);
    expect(vencida({ descripcion: "1,200 wipes para todas las fiestas por $35. Oferta vigente todo el mes de diciembre." }, "2026-12-10")).toBe(false);
    expect(vencida({ descripcion: "Oferta desde el 1 de diciembre, hasta fin de mes." }, "2026-12-01")).toBe(false);
    expect(vencida({ descripcion: "¿Te vas a la playa estas fiestas? Cuida tus lentes todo el verano." }, "2026-12-21")).toBe(false);
  });

  it("el propósito de año nuevo se puede anunciar en enero", () => {
    expect(vigenciaComoAnuncio({ post: { descripcion: "Empieza el 2027 viendo claro", anuncio: { textos: ["Tu propósito de Año Nuevo: ver bien"] } }, fecha: HOY })).toMatchObject({ hasta: "2027-01-31" });
  });

  it("nunca alarga lo que dijeron las reglas de siempre", () => {
    expect(vigenciaComoAnuncio({ post: { descripcion: "Solo el 15, 16 y 17 de diciembre. Nos vemos el 30 de diciembre." }, fecha: "2026-12-15" })).toMatchObject({ hasta: "2026-12-17" });
  });
});

describe("la oferta del mes que cita la temporada", () => {
  const ofertas = "Wipes: 2 cajas por $35, vigente todo el mes. Kit Mamá (7 y 8 de diciembre): fular por $60. Kit Primera Navidad (14 al 24 de diciembre): $65. Velvée sin descuento: $33.";
  it("pierde las frases vencidas y conserva las demás", () => {
    expect(ofertasVigentes(ofertas, { mes: "2026-12", hoy: HOY })).toBe("Wipes: 2 cajas por $35, vigente todo el mes. Velvée sin descuento: $33.");
    expect(ofertasVigentes(ofertas, { mes: "2026-12", hoy: "2026-12-05" })).toBe(ofertas);
    expect(ofertasVigentes("Aros gratis. Regalo de Día de las Madres, hasta agotar existencias (hasta el 8 d", { mes: "2026-12", hoy: HOY })).toBe("Aros gratis.");
  });
  it("y la temporada no nombra fechas que ya pasaron", () => {
    const t = temporadaDelMes({ mes: "2026-12", calendario: { offers: ofertas }, hoy: HOY });
    expect(t.motivo).not.toMatch(/Mam[áa]|Madre|Primera Navidad/);
    expect(t.fechas.every((f) => f.fecha >= HOY)).toBe(true);
    expect(t.fin >= HOY).toBe(true);
  });
});
