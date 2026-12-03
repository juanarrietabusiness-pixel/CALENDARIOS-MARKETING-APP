import { describe, it, expect, beforeEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearCarpeta, ponerEnProyecto, borrarCarpeta, leerGaleria } from "../../worker/lib/estudio/galeria.js";
import { colocarArchivo, ordenarGaleria, familia } from "../../worker/lib/estudio/ordenGaleria.js";

// ============================================================
// Los PROYECTOS de la galería y ordenar lo suelto (servidor): versión de, portada de, proyecto, y `ordenar_galeria`
// ============================================================

const JEFE = "u-jefe";
let db;
let acceso;
beforeEach(() => {
  db = d1EnMemoria();
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "jefe@a.com", "x", "y");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c1", JEFE, "57DMC");
  acceso = crearAcceso(db, JEFE);
});
const archivo = (id, extra = {}) => db.sqlite.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime, modelo, prompt, ajustes, origen, carpeta_id, created_at) values (?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(id, JEFE, "c1", `clientes/c1/${id}`, extra.tipo ?? "imagen", extra.tipo === "video" ? "video/mp4" : "image/png", extra.modelo ?? "", extra.titulo ?? id,
    JSON.stringify({ titulo: extra.titulo ?? id, ...(extra.ajustes ?? {}) }), "subida-claude", extra.carpeta ?? null, extra.creado ?? "2026-11-01T00:00:00.000Z");
const fila = (id) => {
  const f = db.sqlite.prepare("select carpeta_id, ajustes from estudio_archivos where id = ?").get(id);
  return { carpeta: f.carpeta_id, ajustes: JSON.parse(f.ajustes) };
};
const cliente = { id: "c1", name: "57DMC" };

describe("los proyectos", () => {
  it("un reel entra en un proyecto y sale; un proyecto no entra en otro; quitar el proyecto deja todo suelto", async () => {
    const p = await crearCarpeta(acceso, "c1", "BENDECIDOS", { tipo: "proyecto" });
    const r = await crearCarpeta(acceso, "c1", "Video: Bendecidos", { tipo: "reel" });
    expect((await ponerEnProyecto(acceso, "c1", r.id, p.id)).proyectoId).toBe(p.id);
    const otro = await crearCarpeta(acceso, "c1", "Otro", { tipo: "proyecto" });
    await expect(ponerEnProyecto(acceso, "c1", otro.id, p.id)).rejects.toThrow(/sólo entran carruseles, reels/);
    archivo("a1", { carpeta: p.id });
    await borrarCarpeta(acceso, "c1", p.id);
    expect(fila("a1").carpeta).toBeNull();
    const g = await leerGaleria({}, acceso, "c1");
    expect(g.carpetas.find((c) => c.id === r.id).proyectoId).toBeNull();
  });
  it("con el mismo nombre se reusa el proyecto, pero no el reel que se llama igual", async () => {
    const reel = await crearCarpeta(acceso, "c1", "BENDECIDOS", { tipo: "reel" });
    const p = await crearCarpeta(acceso, "c1", "BENDECIDOS", { tipo: "proyecto", reusar: true });
    expect(p.id).not.toBe(reel.id);
    expect((await crearCarpeta(acceso, "c1", p.nombre, { tipo: "proyecto", reusar: true })).id).toBe(p.id);
  });
});

describe("colocar lo que sube Claude", () => {
  it("versión de: se apunta y va a la carpeta de la anterior; portada de: igual; proyecto: entra con su familia", async () => {
    const reel = await crearCarpeta(acceso, "c1", "Video: X", { tipo: "reel" });
    archivo("v1", { tipo: "video", carpeta: reel.id });
    archivo("v2", { tipo: "video" });
    archivo("por", {});
    expect(await colocarArchivo(acceso, "c1", "v2", { versionDe: "v1" })).toHaveLength(1);
    expect(fila("v2")).toMatchObject({ carpeta: reel.id, ajustes: { deArchivo: "v1" } });
    await colocarArchivo(acceso, "c1", "por", { portadaDe: "v2" });
    expect(fila("por")).toMatchObject({ carpeta: reel.id, ajustes: { portadaDe: "v2" } });
    await expect(colocarArchivo(acceso, "c1", "v2", { portadaDe: "v1" })).rejects.toThrow(/Sólo una imagen/);
    // Un archivo de un reel no se saca de él: entra el reel entero en el proyecto.
    archivo("s1", { tipo: "video" });
    archivo("s2", { tipo: "video", ajustes: { deArchivo: "s1" } });
    await colocarArchivo(acceso, "c1", "v2", { proyecto: "BENDECIDOS" });
    await colocarArchivo(acceso, "c1", "s1", { proyecto: "BENDECIDOS" });
    const g = await leerGaleria({}, acceso, "c1");
    const p = g.carpetas.find((c) => c.tipo === "proyecto");
    expect(g.carpetas.find((c) => c.id === reel.id).proyectoId).toBe(p.id);
    expect([fila("s1").carpeta, fila("s2").carpeta, fila("v2").carpeta]).toEqual([p.id, p.id, reel.id]);
  });
  it("la familia: versiones, portadas y los demás renders del mismo video", () => {
    const xs = [
      { id: "a", ajustes: {} }, { id: "b", ajustes: { deArchivo: "a" } }, { id: "p", ajustes: { portadaDe: "b" } },
      { id: "r1", modelo: "video-animado", ajustes: { videoId: "v" } }, { id: "r2", modelo: "video-animado", ajustes: { videoId: "v" } }, { id: "z", ajustes: {} },
    ];
    expect(familia(xs, ["b"]).sort()).toEqual(["a", "b", "p"]);
    expect(familia(xs, ["r1"]).sort()).toEqual(["r1", "r2"]);
  });
});

describe("ordenar_galeria", () => {
  beforeEach(() => {
    archivo("d1", { tipo: "video", titulo: "En vivo · Declaro sobre ti · v1 (74 s)", creado: "2026-11-28T00:00:00.000Z" });
    archivo("d2", { tipo: "video", titulo: "En vivo · Declaro sobre ti · v2 corregido (62 s)", creado: "2026-11-30T00:00:00.000Z" });
    archivo("d3", { tipo: "video", titulo: "En vivo · Declaro sobre ti · v3 (62 s)", creado: "2026-11-30T01:00:00.000Z" });
  });
  it("sin plan PROPONE y no guarda nada; con plan y sin confirmado tampoco; con confirmado, guarda", async () => {
    const propuesta = await ordenarGaleria(acceso, cliente, {});
    expect(propuesta).toMatch(/nada está guardado/);
    expect(propuesta).toContain('"archivos":["d1","d2","d3"]');
    expect(fila("d2").ajustes.deArchivo).toBeUndefined();
    const plan = { versiones: [{ archivos: ["d1", "d2", "d3"], final: "d3" }], proyectos: [{ nombre: "Declaro sobre ti", archivos: ["d3"] }] };
    expect(await ordenarGaleria(acceso, cliente, plan)).toMatch(/Con el «sí» de la persona/);
    expect(fila("d2").ajustes.deArchivo).toBeUndefined();
    const hecho = await ordenarGaleria(acceso, cliente, { ...plan, confirmado: true });
    expect(hecho).toMatch(/Nada se borró/);
    expect([fila("d2").ajustes.deArchivo, fila("d3").ajustes.deArchivo, Boolean(fila("d3").ajustes.principalAt)]).toEqual(["d1", "d2", true]);
    // El proyecto se lleva la pila entera (con la familia), no sólo la final.
    const p = (await leerGaleria({}, acceso, "c1")).carpetas.find((c) => c.tipo === "proyecto");
    expect(["d1", "d2", "d3"].map((id) => fila(id).carpeta)).toEqual([p.id, p.id, p.id]);
  });
  it("un plan con ids que no existen o una portada que no es imagen no guarda nada", async () => {
    const r = await ordenarGaleria(acceso, cliente, { portadas: [{ portada: "d1", video: "d2" }, { portada: "nada", video: "d2" }], confirmado: true });
    expect(r).toMatch(/No guardé nada/);
    expect(r).toMatch(/no es una imagen/);
    expect(r).toMatch(/nada/);
    expect(fila("d1").ajustes.portadaDe).toBeUndefined();
  });
});
