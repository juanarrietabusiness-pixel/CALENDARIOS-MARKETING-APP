import { describe, it, expect } from "vitest";
import { ORIGENES_ROAS, origenDelRoas } from "./origenRoas.js";

describe("de dónde sale cada ROAS que se enseña", () => {
  it("tres orígenes, cada uno con su etiqueta corta y su detalle", () => {
    expect(Object.keys(ORIGENES_ROAS)).toEqual(["meta", "ajustado", "estimado"]);
    expect(ORIGENES_ROAS.meta.etiqueta).toBe("de Meta, tal cual");
    expect(ORIGENES_ROAS.ajustado.etiqueta).toBe("ajustado con tus ventas");
    expect(ORIGENES_ROAS.estimado.etiqueta).toBe("estimado con la tasa de cierre");
    for (const o of Object.values(ORIGENES_ROAS)) {
      expect(o.etiqueta.length).toBeLessThanOrEqual(32);
      expect(o.detalle.length).toBeGreaterThan(40);
    }
  });

  it("el del píxel es de Meta; con ventas apuntadas, ajustado; sin ellas, estimado", () => {
    expect(origenDelRoas({ dePixel: true }).id).toBe("meta");
    expect(origenDelRoas({ dePixel: true, ventasApuntadas: true }).id).toBe("meta");
    expect(origenDelRoas({ ventasApuntadas: true }).id).toBe("ajustado");
    expect(origenDelRoas().id).toBe("estimado");
  });
});
