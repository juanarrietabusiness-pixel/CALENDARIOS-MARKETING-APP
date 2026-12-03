import { describe, it, expect, beforeEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { leerGaleria } from "../../worker/lib/estudio/galeria.js";

// ============================================================
// CUÁNDO se usó una pieza de la galería (Juan, 3-dic: «ver la fecha en que se publicó, para no repetirlo»): el día del
// calendario, la hora, y de la cola cuándo salió de verdad, en qué redes, o para cuándo está programada.
// ============================================================

const JEFE = "u-jefe";
let db;
let acceso;
beforeEach(() => {
  db = d1EnMemoria();
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "jefe@a.com", "x", "y");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "Baby Caleb");
  const dias = [
    { date: "2026-11-15", posts: [{ id: "p1", format: "post", title: "Llegó el décimo", publishTime: "09:00", image: "/api/media/clientes/c1/a.png" }] },
    { date: "2026-12-20", posts: [{ id: "p2", format: "post", title: "Navidad", publishTime: "18:30", image: "/api/media/clientes/c1/b.png" }] },
  ];
  s.prepare("insert into calendars (id, client_id, owner_id, month, year, days) values (?,?,?,?,?,?)").run("cal1", "c1", JEFE, 10, 2026, JSON.stringify(dias));
  const usos = (post) => JSON.stringify([{ clave: `cal1:${post}`, calendarId: "cal1", postId: post, en: "2026-11-01T00:00:00.000Z" }]);
  const archivo = (id, clave, post) => s.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime, modelo, prompt, ajustes, origen, usado_en, created_at) values (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, JEFE, "c1", clave, "imagen", "image/png", "", id, "{}", "subida", usos(post), "2026-11-01T00:00:00.000Z");
  archivo("a", "clientes/c1/a.png", "p1");
  archivo("b", "clientes/c1/b.png", "p2");
  const cola = s.prepare("insert into publicaciones_programadas (id, owner_id, client_id, calendar_id, post_id, red, programada_para, estado, publicada_at, enlace) values (?,?,?,?,?,?,?,?,?,?)");
  cola.run("q1", JEFE, "c1", "cal1", "p1", "facebook", "2026-11-15T14:00:00.000Z", "publicada", "2026-11-15T14:02:00.000Z", null);
  cola.run("q2", JEFE, "c1", "cal1", "p1", "instagram", "2026-11-15T14:00:00.000Z", "publicada", "2026-11-15T14:01:00.000Z", "https://instagram.com/p/x");
  cola.run("q3", JEFE, "c1", "cal1", "p2", "instagram", "2026-12-20T23:30:00.000Z", "programada", null, null);
  acceso = crearAcceso(db, JEFE);
});

describe("cuándo se usó cada pieza", () => {
  it("lo publicado trae cuándo salió de verdad, sus redes y el enlace; lo programado, para cuándo", async () => {
    const g = await leerGaleria({}, acceso, "c1");
    const a = g.archivos.find((x) => x.id === "a");
    expect(a.usadoEn[0]).toMatchObject({
      fecha: "2026-11-15", hora: "09:00", titulo: "Llegó el décimo",
      publicadaAt: "2026-11-15T14:01:00.000Z", redes: ["instagram", "facebook"], enlace: "https://instagram.com/p/x",
    });
    const b = g.archivos.find((x) => x.id === "b");
    expect(b.usadoEn[0]).toMatchObject({ fecha: "2026-12-20", hora: "18:30", programadaPara: "2026-12-20T23:30:00.000Z" });
    expect(b.usadoEn[0].publicadaAt).toBeUndefined();
  });
});
