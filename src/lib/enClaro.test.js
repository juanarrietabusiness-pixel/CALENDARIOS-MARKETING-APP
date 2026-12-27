import { describe, it, expect } from "vitest";
import { enClaro, NO_ES_TUYO } from "./enClaro";

describe("enClaro: los avisos de un negocio", () => {
  it("lo que falta en el servidor no se le explica: se le dice qué hacer", () => {
    for (const t of ["Falta configurar META_APP_ID y META_APP_SECRET en el Worker", "No hay llave de IA: pon GOOGLE_AI_KEY", "La petición falló con estado 502.", ""]) {
      expect(enClaro(t)).toBe(NO_ES_TUYO);
    }
  });
  it("manda a «Tus redes», no a un apartado que no tiene", () => {
    expect(enClaro("Este cliente no tiene una cuenta de Instagram asignada. Asígnala en Ajustes → Integraciones."))
      .toBe("No tienes una cuenta de Instagram asignada. Conecta tus redes en Ajustes → Tus redes.");
    expect(enClaro("Google retiró el permiso de YouTube. Vuelve a conectar el canal en Ajustes → Integraciones.")).toContain("Ajustes → Tus redes");
  });
  it("lo que ya se entiende no se toca", () => {
    expect(enClaro("La imagen pesa más de 10 MB.")).toBe("La imagen pesa más de 10 MB.");
    expect(enClaro("Te quedaste sin créditos este mes.")).toBe("Te quedaste sin créditos este mes.");
  });
});
