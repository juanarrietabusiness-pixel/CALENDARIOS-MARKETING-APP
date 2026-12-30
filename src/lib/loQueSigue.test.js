import { describe, it, expect } from "vitest";
import { loQueSigue, semanasDelMes } from "./loQueSigue";

describe("lo que sigue con una publicación", () => {
  const con = (x) => ({ id: "p", format: "post", status: "pending", ...x });
  it("sin nada escrito, escribir; con texto y sin pieza, crear la pieza", () => {
    expect(loQueSigue(con({})).clave).toBe("escribir");
    expect(loQueSigue(con({ idea: "Los pañales de noche" }))).toMatchObject({ clave: "pieza", pestana: "pieza" });
  });
  it("con pieza: pendiente se revisa, aprobada se programa", () => {
    const pieza = { idea: "x", medios: [{ src: "k/1.jpg", tipo: "imagen" }] };
    expect(loQueSigue(con(pieza)).clave).toBe("revisar");
    expect(loQueSigue(con({ ...pieza, status: "approved" }))).toMatchObject({ clave: "programar", pestana: "salida" });
  });
  it("una historia con su pieza no pide texto; sin pieza, sí", () => {
    expect(loQueSigue(con({ format: "historia", medios: [{ src: "k/1.mp4", tipo: "video" }] })).clave).toBe("revisar");
    expect(loQueSigue(con({ format: "historia" })).clave).toBe("escribir");
  });
  it("la cola manda: lo que falló se mira, lo programado y lo publicado se ven", () => {
    expect(loQueSigue(con({ idea: "x" }), { estado: "error" }).clave).toBe("fallo");
    expect(loQueSigue(con({ idea: "x" }), { estado: "programada" }).clave).toBe("ver");
    expect(loQueSigue(con({ status: "published" })).clave).toBe("ver");
  });
  it("si el cliente pidió cambios, corregir", () => {
    expect(loQueSigue(con({ idea: "x", status: "rejected" })).clave).toBe("corregir");
  });
});

describe("las semanas de un mes", () => {
  it("diciembre de 2026: empieza el lunes 30 de noviembre y acaba el domingo 3 de enero", () => {
    const s = semanasDelMes(2026, 11);
    expect(s).toHaveLength(5);
    expect(s[0][0]).toBe("2026-11-30");
    expect(s[4][6]).toBe("2027-01-03");
    expect(s.every((x) => x.length === 7)).toBe(true);
  });
  it("un mes que empieza en lunes no arrastra días de antes", () => {
    expect(semanasDelMes(2027, 1)[0][0]).toBe("2027-02-01");
  });
});
