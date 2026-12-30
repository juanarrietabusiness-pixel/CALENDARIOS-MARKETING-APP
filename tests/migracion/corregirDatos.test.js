import { describe, it, expect, beforeEach } from "vitest";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearHerramientasMCP } from "../../worker/lib/mcp.js";
import { pideCandado } from "../../worker/lib/marca/candado.js";
import { kitDe } from "../../worker/lib/estudio/kit.js";
import { loDeAntes } from "../../worker/lib/versionesMarca.js";

// ============================================================
// CORREGIR por MCP y RECUPERAR lo de antes (worker/lib/herramientasFicha.js, worker/lib/versionesMarca.js; 0109)
//
// Lo que importa: que sin el sí no se guarde nada, que un cambio parcial no borre lo demás, que el estudio nunca toque lo
// aprobado, que nadie tenga que inventar un precio y que TODO lo reemplazado se pueda recuperar.
// ============================================================

const JUAN = { id: "u-juan", ownerId: "u-juan", rol: "admin", nombre: "Juan" };
const LOGO = "clientes/c1/estudio/logo.png";
const KIT = { paleta: [{ hex: "#112233", nombre: "Azul", rol: "principal" }], reglas: ["El logo arriba"], tipografia: "Poppins", lexico: [{ di: "económico", nunca: ["barato"] }], plantillas: [{ id: "plantilla-uno", nombre: "Oferta", uso: "post", clave: LOGO, archivoId: "a1", sistema: "Titular arriba" }] };
let db;
let env;
let mcp;
let archivos;

const usar = async (nombre, args = {}) => {
  const r = await mcp.llamar(nombre, { cliente: "c1", ...args });
  return { mal: r.isError === true, texto: r.content[0].text };
};
const fila = (id = "c1") => db.sqlite.prepare("select * from clients where id = ?").get(id);
const mercado = (id = "c1") => db.sqlite.prepare("select * from mercado_clientes where client_id = ?").get(id);
const versiones = (id = "c1") => db.sqlite.prepare("select * from versiones_marca where client_id = ? order by created_at desc, rowid desc").all(id);
const recuperarUltima = async (cliente = "c1") => usar("recuperar_version", { cliente, version: versiones(cliente)[0].id, confirmado: true });

beforeEach(() => {
  db = d1EnMemoria();
  archivos = new Map([[LOGO, "image/png"]]);
  const leer = (k) => (archivos.has(k) ? { size: 4, httpMetadata: { contentType: archivos.get(k) }, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer } : null);
  env = { DB: db, MEDIA: { get: async (k) => leer(k), head: async (k) => leer(k), put: async (k, _b, o) => { archivos.set(k, o?.httpMetadata?.contentType ?? ""); }, delete: async (k) => { archivos.delete(k); } } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values ('u-juan','j@a.com','x','x')").run();
  s.prepare("insert into clients (id, owner_id, name, industry, whatsapp, descripcion, esencial, kit_marca) values (?,?,?,?,?,?,?,?)")
    .run("c1", "u-juan", "Baby Caleb", "Pañales", "6000-0000", "Tienda de bebé", JSON.stringify({ whatsapp: "6000-0000", trato: "tu" }), JSON.stringify(KIT));
  s.prepare("insert into clients (id, owner_id, name) values ('c2','u-juan','Iglesia Casa de Pan')").run();
  s.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo) values ('a1','u-juan','c1',?,'imagen')").run(LOGO);
  mcp = crearHerramientasMCP({ env, acceso: crearAcceso(db, "u-juan"), usuario: JUAN, origen: "https://x.test" });
});

describe("el candado", () => {
  it("sólo deja pasar sin aprobación lo que enseña; el sí escrito como texto también es un sí", () => {
    for (const h of ["ficha_del_cliente", "kit_de_marca", "plantilla_de_diseno", "corregir_catalogo"]) {
      expect(pideCandado(h, {}), h).toBe(false);
      expect(pideCandado(h, { confirmado: true }), h).toBe(true);
      expect(pideCandado(h, { confirmado: "true" }), h).toBe(true);
    }
    expect(pideCandado("recuperar_version", { version: "v", confirmado: "true" })).toBe(true);
    expect(pideCandado("recuperar_version", { version: "v" })).toBe(false);
  });
});

describe("la ficha", () => {
  it("sin el sí no guarda; con él cambia sólo lo dicho, en la ficha y en lo esencial, y se recupera", async () => {
    const previa = await usar("ficha_del_cliente", { ficha: { whatsapp: "6111-1111" } });
    expect(previa.texto).toContain("NO SE GUARDÓ NADA");
    expect(previa.texto).toContain("6000-0000 → 6111-1111");
    expect(fila().whatsapp).toBe("6000-0000");
    expect(versiones()).toHaveLength(0);

    expect((await usar("ficha_del_cliente", { ficha: { whatsapp: "6111-1111" }, confirmado: true })).mal).toBe(false);
    expect(fila()).toMatchObject({ whatsapp: "6111-1111", descripcion: "Tienda de bebé", name: "Baby Caleb" });
    expect(JSON.parse(fila().esencial)).toEqual({ whatsapp: "6111-1111", trato: "tu" });

    expect((await recuperarUltima()).mal).toBe(false);
    expect(fila().whatsapp).toBe("6000-0000");
    expect(JSON.parse(fila().esencial).whatsapp).toBe("6000-0000");
    // Recuperar también se deshace.
    await recuperarUltima();
    expect(fila().whatsapp).toBe("6111-1111");
  });
  it("un campo que no existe, un valor que no vale y un cambio que no cambia nada, se dicen", async () => {
    expect((await usar("ficha_del_cliente", { ficha: { ventas: "9" }, confirmado: true })).texto).toContain("no existe «ventas»");
    expect((await usar("ficha_del_cliente", { esencial: { trato: "vos" } })).texto).toContain("sólo admite");
    expect((await usar("ficha_del_cliente", { ficha: { rubro: "Pañales" }, confirmado: true })).texto).toContain("ya está así");
    expect(versiones()).toHaveLength(0);
  });
});

describe("el kit", () => {
  it("cambia los colores y el sello sin tocar lo demás, y vuelve entero", async () => {
    const r = await usar("kit_de_marca", { colores: [{ hex: "#aa0000", nombre: "Rojo", rol: "principal" }], sello: { modo: "estampado", esquina: "arriba-derecha" }, confirmado: true });
    expect(r.mal).toBe(false);
    const kit = kitDe(fila());
    expect(kit.paleta).toEqual([{ hex: "#AA0000", nombre: "Rojo", rol: "principal" }]);
    expect(kit.logoModo).toBe("estampado");
    expect(kit.logoPosicion.esquina).toBe("arriba-derecha");
    expect(kit.tipografia).toBe("Poppins");
    expect(kit.plantillas).toHaveLength(1);
    expect(kit.lexico).toEqual(kitDe({ kit_marca: JSON.stringify(KIT) }).lexico);
    expect(fila().primary_color).toBe("#AA0000");
    await recuperarUltima();
    expect(kitDe(fila())).toEqual(kitDe({ kit_marca: JSON.stringify(KIT) }));
    expect(fila().primary_color).toBe("#1E90FF");
  });
  it("el logo sale de la galería de ESE cliente; el de antes se conserva y se recupera", async () => {
    expect((await usar("kit_de_marca", { logo: "ajeno", confirmado: true })).mal).toBe(true);
    await usar("kit_de_marca", { logo: "a1", confirmado: true });
    const primero = fila().logo;
    expect(kitDe(fila()).logo).toBe(LOGO);
    expect(primero).toContain("/api/logo-marca/c1/");
    archivos.set("clientes/c1/estudio/otro.png", "image/png");
    db.sqlite.prepare("insert into estudio_archivos (id, owner_id, client_id, clave, tipo) values ('a2','u-juan','c1','clientes/c1/estudio/otro.png','imagen')").run();
    await usar("kit_de_marca", { logo: "a2", confirmado: true });
    expect(fila().logo).not.toBe(primero);
    await recuperarUltima();
    expect(fila().logo).toBe(primero);
    expect(kitDe(fila()).logo).toBe(LOGO);
  });
  it("un color que no es color no pasa", async () => {
    expect((await usar("kit_de_marca", { colores: ["azul"], confirmado: true })).texto).toContain("#RRGGBB");
  });
});

describe("las plantillas de diseño", () => {
  it("corrige una por su nombre, la quita y la recupera", async () => {
    await usar("plantilla_de_diseno", { plantilla: "oferta", sistema: "Titular abajo, 90 px", confirmado: true });
    expect(kitDe(fila()).plantillas).toMatchObject([{ id: "plantilla-uno", nombre: "Oferta", sistema: "Titular abajo, 90 px" }]);
    await usar("plantilla_de_diseno", { plantilla: "plantilla-uno", quitar: true, confirmado: true });
    expect(kitDe(fila()).plantillas).toEqual([]);
    await recuperarUltima();
    expect(kitDe(fila()).plantillas).toMatchObject([{ id: "plantilla-uno", sistema: "Titular abajo, 90 px" }]);
  });
  it("los tipos que la usan también se corrigen", async () => {
    await usar("plantilla_de_diseno", { plantilla: "Oferta", tipos: ["anuncio"], confirmado: true });
    expect(kitDe(fila()).plantillas[0]).toMatchObject({ tipos: ["anuncio"], sistema: "Titular arriba" });
  });
  it("una nueva pide su imagen, su nombre y su sistema", async () => {
    expect((await usar("plantilla_de_diseno", { nombre: "Nueva" })).mal).toBe(true);
    const r = await usar("plantilla_de_diseno", { archivo: "a1", nombre: "Nueva", uso: "historia", sistema: "Foto a sangre", confirmado: true });
    expect(r.mal).toBe(false);
    expect(kitDe(fila()).plantillas).toHaveLength(2);
  });
});

describe("el catálogo", () => {
  it("una iglesia carga lo que hace, sin precio, y corregir uno no borra los otros", async () => {
    const r = await usar("corregir_catalogo", { cliente: "c2", confirmado: true, productos: [{ nombre: "Culto del domingo", tipo: "servicio", sin_precio: true, detalle: "10:00 a. m." }, { nombre: "Escuela de niños", tipo: "servicio" }] });
    expect(r.mal).toBe(false);
    let cat = JSON.parse(mercado("c2").catalogo);
    expect(cat.map((p) => [p.nombre, p.precio])).toEqual([["Culto del domingo", "No aplica (no se vende)"], ["Escuela de niños", ""]]);
    // La misma lista otra vez, con un dato nuevo: corrige, no duplica.
    await usar("corregir_catalogo", { cliente: "c2", confirmado: true, productos: [{ nombre: "culto del domingo", detalle: "9:00 a. m." }] });
    cat = JSON.parse(mercado("c2").catalogo);
    expect(cat).toHaveLength(2);
    expect(cat[0]).toMatchObject({ nombre: "culto del domingo", detalle: "9:00 a. m.", precio: "No aplica (no se vende)" });
    await usar("corregir_catalogo", { cliente: "c2", confirmado: true, quitar: ["Escuela de niños"] });
    expect(JSON.parse(mercado("c2").catalogo)).toHaveLength(1);
    await recuperarUltima("c2");
    expect(JSON.parse(mercado("c2").catalogo).map((p) => p.nombre)).toEqual(["culto del domingo", "Escuela de niños"]);
  });
});

describe("el estudio de mercado", () => {
  const general = { resumen: "Familias del barrio que buscan comunidad.", perfiles: [{ nombre: "Familia joven", quien: "Padres de 25 a 40" }] };
  it("entra en el borrador, nunca en lo aprobado, y lo parcial se junta", async () => {
    const r = await usar("corregir_estudio_mercado", { cliente: "c2", general });
    expect(r.texto).toContain("NO está aprobado");
    expect(mercado("c2").estudio).toBeNull();
    await usar("corregir_estudio_mercado", { cliente: "c2", general: { propuestaValor: "Un lugar donde te conocen por tu nombre" } });
    const g = JSON.parse(mercado("c2").borrador).general;
    expect(g).toMatchObject({ resumen: general.resumen, propuestaValor: "Un lugar donde te conocen por tu nombre" });
    await recuperarUltima("c2");
    expect(JSON.parse(mercado("c2").borrador).general.propuestaValor ?? "").toBe("");
  });
  it("el de un producto con menos de tres maletas se dice, no se pierde en silencio", async () => {
    await usar("corregir_catalogo", { cliente: "c2", confirmado: true, productos: [{ nombre: "Culto", tipo: "servicio" }] });
    const poco = await usar("corregir_estudio_mercado", { cliente: "c2", productos: [{ producto: "Culto", elementos: { problema: "Se sienten solos en la ciudad" } }] });
    expect(poco.mal).toBe(true);
    expect(poco.texto).toContain("al menos tres");
  });
});

describe("las notas del cerebro", () => {
  it("reemplazar una guarda la de antes, y vuelve sobre la misma nota", async () => {
    await usar("guardar_en_cerebro", { titulo: "Horario", texto: "Abrimos de 8 a 5 todos los días.", confirmado: true });
    await usar("guardar_en_cerebro", { titulo: "Horario", texto: "Abrimos de 9 a 6 todos los días.", nota: "Horario", confirmado: true });
    const notas = () => db.sqlite.prepare("select titulo, texto from cerebro_notas where client_id = 'c1'").all();
    expect(notas()).toEqual([{ titulo: "Horario", texto: "Abrimos de 9 a 6 todos los días." }]);
    expect((await usar("recuperar_version")).texto).toContain("la nota «Horario»");
    await recuperarUltima();
    expect(notas()).toEqual([{ titulo: "Horario", texto: "Abrimos de 8 a 5 todos los días." }]);
  });
});

describe("las versiones", () => {
  it("guardan sólo lo que cambió y no salen del cliente", async () => {
    const f = { ficha: { a: 1, b: 2 }, kit: { x: 1 }, esencial: null, catalogo: { lista: [] }, borrador: null };
    expect(loDeAntes(f, f)).toBeNull();
    expect(loDeAntes(f, { ...f, ficha: { a: 1, b: 3 }, kit: { x: 1, y: 2 } })).toEqual({ ficha: { b: 2 }, kit: { y: null } });
    await usar("ficha_del_cliente", { ficha: { rubro: "Bebés" }, confirmado: true });
    const v = versiones()[0].id;
    expect((await usar("recuperar_version", { cliente: "c2", version: v, confirmado: true })).mal).toBe(true);
  });
});
