import { describe, it, expect } from "vitest";
import { insigniaDeUso, textoDelUso, estadoDelUso, usosPorFecha, diaCortoDeUso, insigniasDe } from "./estudio";

// CUÁNDO se usó una pieza: la insignia de la tarjeta y las líneas del visor (Juan, 3-dic). `hoy` va fijo.
const HOY = "2026-12-03";

describe("la fecha de uso en la galería", () => {
  const publicada = { calendarId: "c", postId: "p1", fecha: "2026-11-15", hora: "09:00", publicadaAt: "2026-11-15T14:01:00.000Z", redes: ["instagram", "facebook"] };
  const programada = { calendarId: "c", postId: "p2", fecha: "2026-12-20", hora: "18:30", programadaPara: "2026-12-20T23:30:00.000Z" };
  const aMano = { calendarId: "c", postId: "p3", fecha: "2026-10-02", hora: "07:00", publicada: true };
  const sinSalir = { calendarId: "c", postId: "p4", fecha: "2026-11-30" };

  it("la insignia: el uso más reciente con su día (y «Sale» si aún no salió)", () => {
    expect(insigniaDeUso({ usadoEn: [publicada] }, HOY)).toBe("Usada · 15 nov");
    expect(insigniaDeUso({ usadoEn: [publicada, programada] }, HOY)).toBe("Sale 20 dic");
    expect(insigniaDeUso({ usadoEn: [{ calendarId: "c", postId: "x", fecha: "2025-12-31", publicada: true }] }, HOY)).toBe("Usada · 31 dic 2025");
    expect(insigniaDeUso({ usadoEn: [{ calendarId: "c", postId: "x" }] }, HOY)).toBe("Usada");
    expect(insigniaDeUso({ grupo: { piezas: [{ usadoEn: [aMano] }, { usadoEn: [sinSalir] }] } }, HOY)).toBe("Usado · 30 nov");
  });
  it("el estado: salió (cola o marcada), sale (programada o día por venir) o su día pasó sin constar", () => {
    expect([publicada, programada, aMano, sinSalir].map((u) => estadoDelUso(u, HOY))).toEqual(["publicada", "programada", "publicada", "paso"]);
  });
  it("la línea del visor: el día con su año, la hora de verdad en Panamá y las redes", () => {
    expect(textoDelUso(publicada, HOY)).toBe(`Publicada el 15 nov 2026, ${new Date(publicada.publicadaAt).toLocaleTimeString("es-PA", { timeZone: "America/Panama", hour: "numeric", minute: "2-digit" })} · Instagram y Facebook`);
    expect(textoDelUso(aMano, HOY)).toBe("Publicada el 2 oct 2026, 7:00 a. m.");
    expect(textoDelUso(sinSalir, HOY)).toBe("Era para el 30 nov 2026 (no consta que saliera)");
    expect(textoDelUso(programada, HOY)).toMatch(/^Sale el 20 dic 2026, /);
  });
  it("de la más reciente a la más vieja, y la insignia de la tarjeta la lleva", () => {
    expect(usosPorFecha({ usadoEn: [aMano, programada, publicada] }).map((u) => u.postId)).toEqual(["p2", "p1", "p3"]);
    expect(diaCortoDeUso("2026-01-05", HOY, { conAno: true })).toBe("5 ene 2026");
    expect(insigniasDe({ tipo: "imagen", usadoEn: [publicada] }).find((i) => i.clave === "usada").texto).toMatch(/^Usada · 15 nov/);
  });
});
