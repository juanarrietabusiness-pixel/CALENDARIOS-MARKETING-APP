import { describe, it, expect } from "vitest";
import { saludoDe, faltaDelSaludo, paraMeta, leidoDeMeta, MAX_SALUDO } from "./saludoAnuncio.js";
import { validarBorrador, resumenDeLanzar, borradorVacio, cuerpoCreativo } from "./anuncios.js";

const b = { saludo: "¡Hola!", mensajeChat: "Quiero información" };

describe("el saludo de WhatsApp y el mensaje ya escrito", () => {
  it("el anuncio puede llevar los suyos; si no, valen los de la campaña", () => {
    expect(saludoDe(b, { mensajeChat: "Quiero los Wipes" })).toEqual({ saludo: "¡Hola!", mensaje: "Quiero los Wipes" });
    expect(leidoDeMeta({ video_data: { page_welcome_message: paraMeta(b, {}) } })).toEqual({ saludo: "¡Hola!", mensaje: "Quiero información" });
    expect(leidoDeMeta({ link_data: {} })).toBeNull();
    expect(leidoDeMeta("no es json")).toBeNull();
  });

  it("van los dos o ninguno, y sin pasarse del tope", () => {
    expect(faltaDelSaludo({}, {})).toBe("");
    expect(paraMeta({}, {})).toBe("");
    expect(faltaDelSaludo({ saludo: "Hola" }, {})).toMatch(/falta el mensaje ya escrito/);
    expect(faltaDelSaludo({ mensajeChat: "Hola" }, {})).toMatch(/falta el saludo/);
    expect(faltaDelSaludo({ ...b, saludo: "a".repeat(MAX_SALUDO + 1) }, {})).toMatch(/como mucho/);
  });

  it("va en imagen, video y carrusel, y sólo con WhatsApp", () => {
    const medio = { tipo: "imagen", hash: "h" };
    const de = (a, mas = {}) => JSON.parse(cuerpoCreativo({ ...borradorVacio(), ...b, destino: "whatsapp", anuncios: [{ texto: "x", ...a }], ...mas }, { paginaId: "9" }).object_story_spec);
    expect(de({ formato: "unico", medio }).link_data.page_welcome_message).toBe(paraMeta(b, {}));
    expect(de({ formato: "unico", medio: { tipo: "video", videoId: "7" } }).video_data.page_welcome_message).toBe(paraMeta(b, {}));
    expect(de({ formato: "carrusel", tarjetas: [{ medio }, { medio }] }).link_data.page_welcome_message).toBe(paraMeta(b, {}));
    expect(de({ formato: "unico", medio, enlace: "https://a.pa" }, { destino: "web", objetivo: "OUTCOME_TRAFFIC" }).link_data.page_welcome_message).toBeUndefined();
  });

  it("sin fecha de inicio empieza al encenderla; una pasada sigue siendo un error", () => {
    const errores = (inicio) => validarBorrador({ ...borradorVacio(inicio), nombre: "X" }, { hoy: "2026-12-29" }).filter((e) => e.campo === "inicio");
    expect(errores("")).toEqual([]);
    expect(errores("2026-12-01")[0].mensaje).toMatch(/ya pasó/);
    expect(JSON.stringify(resumenDeLanzar({ ...borradorVacio(), nombre: "X" }))).toMatch(/desde que se encienda, sin fecha de fin/);
  });
});
