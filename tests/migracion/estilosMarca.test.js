import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { COOKIE } from "../../worker/lib/sesion.js";
import { sha256 } from "../../worker/lib/ids.js";
import { HERRAMIENTAS_MCP } from "../../worker/lib/mcp.js";
import { HERRAMIENTAS_CON_VISTA } from "../../worker/rutas/mcp.js";
import { CANDADO, pideCandado, apruebaMarca } from "../../worker/lib/marca/candado.js";
import { METODO_DE_HERRAMIENTA, PUERTA_SEGUN } from "../../worker/lib/marca/metodos.js";
import { EXENTAS_PUERTA, pideCodigo, pidePuerta, textoDePuerta } from "../../worker/lib/marca/manual.js";
import {
  limpiarEstiloMarca, limpiarTemporadas, temporadasActivas, catalogoCompleto, resolverEstilo, bloqueDeEstilos, caminoDeLaPieza, textoDelEstilo,
} from "../../src/lib/estilosMarca.js";
import { limpiarKit } from "../../src/lib/kitMarca.js";

// ============================================================
// Los ESTILOS DE LA MARCA, el CANDADO y la PUERTA del manual (docs/propuesta-estilos-de-marca.md, Fases 1–3)
//
// Lo que importa: que cada pieza reciba el estilo que le toca sin que nadie lo pida, que ninguna herramienta que escribe
// contenido se salte el manual (una nueva entra con puerta), que la marca no la cambie un Claude por su cuenta (queda
// propuesta y sólo la aprueba quien fundó el espacio) y que el código del manual caduque si la marca cambia.
// ============================================================

const DCASA = {
  plantillas: [],
  estilosMarca: [
    { id: "em-azulamar", nombre: "Azul y amarillo", piezas: ["anuncio", "post"], cuando: { texto: "anuncios y eventos especiales", pauta: "si" }, metodo: "codigo", tipografia: "Anton" },
    { id: "em-cremador", nombre: "Crema y dorado", piezas: ["carrusel", "post"], cuando: { texto: "posts de producto", pauta: "no" }, metodo: "director", tipografia: "Playfair", porDefecto: true },
  ],
  temporadas: [{ id: "tp-navidad", nombre: "Navidad", desde: "2026-12-01", hasta: "2026-12-31", acentos: "Rojo navideño como acento", piezas: [] }],
};

describe("el catálogo de estilos (puro)", () => {
  it("un estilo sin nombre o sin tipo de pieza no vale; el método desconocido cae al director", () => {
    expect(limpiarEstiloMarca({ nombre: "", piezas: ["post"] })).toBeNull();
    expect(limpiarEstiloMarca({ nombre: "X", piezas: ["inventada"] })).toBeNull();
    const e = limpiarEstiloMarca({ nombre: "X", piezas: ["post"], metodo: "magia", archivos: [{ nombre: "a", clave: "clientes/c1/../otro" }] });
    expect(e.metodo).toBe("director");
    expect(e.archivos).toEqual([]);
    expect(e.id).toMatch(/^em-/);
  });

  it("el estilo de la pieza lo escoge el calendario: pauta → azul y amarillo; producto orgánico → crema y dorado", () => {
    const kit = limpiarKit(DCASA);
    expect(resolverEstilo(kit, { pieza: "post", pauta: true }).estilo.nombre).toBe("Azul y amarillo");
    expect(resolverEstilo(kit, { pieza: "post", pauta: false }).estilo.nombre).toBe("Crema y dorado");
    expect(resolverEstilo(kit, { pieza: "carrusel" }).estilo.nombre).toBe("Crema y dorado");
    expect(resolverEstilo(kit, { pieza: "historia" }).estilo).toBeNull();
    expect(resolverEstilo(kit, { pieza: "post", estiloId: "Azul y amarillo" }).motivo).toBe("el que se pidió");
  });

  it("un estilo «sólo si se pide» nunca lo escoge el calendario solo (Montaña Rusa de Juancito)", () => {
    const kit = limpiarKit({ estilosMarca: [{ id: "em-montana01", nombre: "Montaña Rusa", piezas: ["video-animado"], metodo: "calendario", soloSiSePide: true }] });
    const solo = resolverEstilo(kit, { pieza: "video-animado" });
    expect(solo.estilo).toBeNull();
    expect(solo.otros.map((e) => e.nombre)).toEqual(["Montaña Rusa"]);
    expect(resolverEstilo(kit, { pieza: "video-animado", estiloId: "Montaña Rusa" }).estilo.nombre).toBe("Montaña Rusa");
  });

  it("lo que ya estaba en el kit entra como estilo «del kit» sin migrar", () => {
    const todos = catalogoCompleto({ estilosVideo: [{ id: "ev-rofer", nombre: "Letra Rofer", uso: "cancion" }] });
    expect(todos).toHaveLength(1);
    expect(todos[0]).toMatchObject({ id: "kit:ev-rofer", origen: "kit", piezas: ["video-letra"], metodo: "calendario" });
  });

  it("la temporada se enciende y se apaga sola por la fecha, y nunca cambia la base", () => {
    expect(temporadasActivas(DCASA, "2026-12-08")).toHaveLength(1);
    expect(temporadasActivas(DCASA, "2027-01-02")).toHaveLength(0);
    expect(limpiarTemporadas([{ nombre: "Mal", desde: "2026-12-10", hasta: "2026-12-01" }])).toEqual([]);
    expect(bloqueDeEstilos(limpiarKit(DCASA), "2026-12-08")).toMatch(/TEMPORADA ACTIVA: Navidad.*NO cambian/s);
  });

  it("el kit guardado los conserva (limpiarKit)", () => {
    const kit = limpiarKit(DCASA);
    expect(kit.estilosMarca).toHaveLength(2);
    expect(kit.temporadas).toHaveLength(1);
  });

  it("un estilo con código o edición dice que hace falta terminal; sin él, no se sustituye", () => {
    expect(caminoDeLaPieza("anuncio", "codigo")).toMatch(/terminal/);
    expect(caminoDeLaPieza("grabado", "edicion")).toMatch(/editar-video-grabado/);
  });

  it("todo lo crea Claude con código: los motores del calendario, sólo a pedido (decisión del 19 dic 2026)", () => {
    for (const metodo of [undefined, "director", "calendario"]) {
      expect(caminoDeLaPieza("video-animado", metodo)).toMatch(/crear-con-claude/);
      expect(caminoDeLaPieza("video-animado", metodo)).toMatch(/crear_video\) sólo si la persona la pide/);
      for (const pieza of ["carrusel", "post", "historia", "anuncio"]) {
        expect(caminoDeLaPieza(pieza, metodo)).toMatch(/crear-con-claude/);
        expect(caminoDeLaPieza(pieza, metodo)).toMatch(/disenar_piezas \(el motor del calendario\) sólo si la persona lo pide/);
      }
      expect(caminoDeLaPieza("video-letra", metodo)).toMatch(/crear-con-claude/);
    }
    expect(caminoDeLaPieza("video-animado", "codigo")).toMatch(/motor del estilo/);
    expect(caminoDeLaPieza("carrusel", "mano")).toMatch(/a mano/);
    expect(caminoDeLaPieza("reel-ia")).toMatch(/crear_reel/);
  });

  it("un estilo guardado con el director dice cómo se VE, no con qué motor", () => {
    const e = limpiarEstiloMarca({ id: "x1", nombre: "Crema", piezas: ["carrusel"], metodo: "director", tecnico: { plantillaId: "plantilla-p1" } });
    const t = textoDelEstilo(e);
    expect(t).toMatch(/Método guardado: Diseño de imagen del calendario/);
    expect(t).toMatch(/SÓLO si la persona lo pide/);
    expect(t).toMatch(/plantilla_id en disenar_piezas, sólo si la persona pide/);
  });
});

describe("la puerta y el candado cubren lo que deben", () => {
  const nombres = new Set(HERRAMIENTAS_MCP.map((h) => h.name));

  it("toda herramienta con candado y toda exenta existe (un nombre mal escrito dejaría un hueco)", () => {
    for (const n of Object.keys(CANDADO)) expect(nombres.has(n), n).toBe(true);
    for (const n of EXENTAS_PUERTA) expect(nombres.has(n), n).toBe(true);
  });

  it("TODA herramienta que escribe pide el código del manual, salvo las exentas y las del candado", () => {
    for (const h of HERRAMIENTAS_CON_VISTA) {
      const escribe = !h.annotations?.readOnlyHint;
      const debe = escribe && !EXENTAS_PUERTA.has(h.name) && !(h.name in CANDADO) && !(h.name in PUERTA_SEGUN);
      expect(pidePuerta(h), h.name).toBe(debe);
      expect(Boolean(h.inputSchema?.required?.includes("codigo_manual")), h.name).toBe(debe);
    }
    // Las que más importan, a mano.
    for (const n of ["crear_publicacion", "editar_publicacion", "disenar_piezas", "crear_video", "programar_publicacion", "subir_a_galeria"]) {
      expect(HERRAMIENTAS_CON_VISTA.find((h) => h.name === n)?.inputSchema.required, n).toContain("codigo_manual");
    }
  });

  it("la estrategia y las campañas piden SU método; leer, pausar y borrar un borrador son libres", () => {
    const de = (n) => HERRAMIENTAS_CON_VISTA.find((h) => h.name === n);
    for (const n of ["ajustar_plan_campanas", "plan_a_borrador_anuncios", "crear_campana_anuncios", "agregar_anuncio", "piezas_a_borrador_anuncios"]) {
      expect(pideCodigo(de(n), {}), n).toBe(true);
      expect(METODO_DE_HERRAMIENTA[n], n).toBe("campana");
    }
    expect(pideCodigo(de("estrategia_del_mes"), { cliente: "x", mes: "2026-12" })).toBe(false);
    expect(pideCodigo(de("estrategia_del_mes"), { cliente: "x", mes: "2026-12", guardar: { campana: "y" } })).toBe(true);
    expect(pideCodigo(de("editar_borrador_anuncios"), { borrador: "b", borrar: true })).toBe(false);
    expect(pideCodigo(de("editar_borrador_anuncios"), { borrador: "b", nombre: "z" })).toBe(true);
    expect(de("estrategia_del_mes").inputSchema.required).not.toContain("codigo_manual");
    expect(de("estrategia_del_mes").inputSchema.properties.codigo_manual).toBeTruthy();
    // Frenar un gasto no puede esperar a leer nada (decisión de Juan).
    expect(pideCodigo(de("pausar_anuncios"), { cliente: "x" })).toBe(false);
    for (const n of Object.keys(METODO_DE_HERRAMIENTA)) expect(de(n), n).toBeTruthy();
    expect(textoDePuerta("estrategia_del_mes", "falta")).toMatch(/NO SE GUARDÓ NADA.*método y el manual de la marca.*pieza: "estrategia"/s);
    expect(textoDePuerta("crear_campana_anuncios", "otro-metodo")).toMatch(/manual de otra cosa.*pieza: "campana"/s);
  });

  it("leer la marca no es cambiarla: sólo la llamada que escribe pide el candado", () => {
    expect(pideCandado("voz_de_marca", {})).toBe(false);
    expect(pideCandado("voz_de_marca", { voz: "Kore" })).toBe(true);
    expect(pideCandado("guardar_en_cerebro", { texto: "x" })).toBe(false);
    expect(pideCandado("guardar_en_cerebro", { texto: "x", confirmado: true })).toBe(true);
    expect(pideCandado("estilo_de_edicion", { guardar: {} })).toBe(false);
    expect(pideCandado("estilo_de_edicion", { guardar: {}, confirmado: true })).toBe(true);
    expect(pideCandado("crear_publicacion", { cliente: "x" })).toBe(false);
  });

  it("aprueba la marca quien fundó el espacio, no quien entra en él", () => {
    expect(apruebaMarca({ id: "u-juan", ownerId: "u-juan" })).toBe(true);
    expect(apruebaMarca({ id: "u-abri", ownerId: "u-juan" })).toBe(false);
    expect(apruebaMarca({ id: "u-juan", ownerId: "u-juan", soloLectura: true })).toBe(false);
  });

  it("el texto de la puerta le dice a Claude qué hacer sin molestar a la persona", () => {
    expect(textoDePuerta("crear_publicacion", "falta")).toMatch(/manual_de_pieza.*codigo_manual/s);
    expect(textoDePuerta("crear_publicacion", "caducado")).toMatch(/cambió/);
  });
});

// ------------------------------------------------------------
// Por la puerta del Worker, contra una D1 de verdad
// ------------------------------------------------------------

const ORIGEN = "https://calendarios.test";
const VUELTA = "https://claude.ai/api/mcp/auth_callback";
let db;
let env;

function r2EnMemoria() {
  const objetos = new Map();
  return {
    objetos,
    async get(k) { const v = objetos.get(k); return v === undefined ? null : { text: async () => String(v), arrayBuffer: async () => new TextEncoder().encode(String(v)).buffer }; },
    async put(k, v) { objetos.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? new TextDecoder().decode(v) : "binario"); },
    async delete(k) { for (const x of [].concat(k)) objetos.delete(x); },
  };
}

async function sembrar() {
  const s = db.sqlite;
  for (const [id, email, nombre, dueno, rol] of [["u-juan", "juan@a.com", "Juan", "u-juan", "admin"], ["u-abri", "abri@a.com", "Abri", "u-juan", "editor"]]) {
    s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(id, email, "x", "x");
    s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(id, dueno, rol, nombre, "#1E90FF");
    s.prepare("insert into sessions (token_hash, user_id, created_at, expires_at) values (?,?,?,?)")
      .run(await sha256(`sesion-${id}`), id, "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z");
  }
  s.prepare("insert into clients (id, owner_id, name, kit_marca) values (?,?,?,?)").run("c1", "u-juan", "D'CASA", JSON.stringify(DCASA));
  s.prepare("insert into clients (id, owner_id, name) values (?,?,?)").run("c2", "u-juan", "Rofer");
  s.prepare("insert into calendars (id, client_id, owner_id, name, month, year, days) values (?,?,?,?,?,?,?)")
    .run("cal1", "c1", "u-juan", "Diciembre", 11, 2026, JSON.stringify([{ date: "2026-12-10", posts: [{ id: "p1", format: "post", title: "Sofá", status: "approved" }] }]));
}

const pedir = (ruta, opciones = {}) => worker.fetch(new Request(`${ORIGEN}${ruta}`, opciones), env, {});
const conSesion = (ruta, quien, opciones = {}) => pedir(ruta, {
  ...opciones, headers: { Cookie: `${COOKIE}=sesion-${quien}`, "Content-Type": "application/json", ...(opciones.headers ?? {}) },
});
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function conectar(quien) {
  const reg = await (await pedir("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [VUELTA] }), headers: { "Content-Type": "application/json" } })).json();
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const reto = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  const { redirect } = await (await conSesion("/api/mcp/autorizar", quien, {
    method: "POST", body: JSON.stringify({ clientId: reg.client_id, redirectUri: VUELTA, reto, metodo: "S256", state: "xyz" }),
  })).json();
  const code = new URL(redirect).searchParams.get("code");
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: VUELTA, client_id: reg.client_id, code_verifier: verificador });
  return (await (await pedir("/oauth/token", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).json()).access_token;
}

let n = 0;
const llamar = async (token, name, args = {}) => (await (await pedir("/mcp", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }),
})).json()).result;
const codigoDe = (r) => /CODIGO_MANUAL[^:]*: (\S+)/.exec(r?.content?.[0]?.text ?? "")?.[1];

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, MEDIA: r2EnMemoria(), ASSETS: { fetch: () => new Response("spa") } };
  await sembrar();
});

describe("el manual de la pieza y la puerta, por MCP", () => {
  it("el manual entrega el estilo que toca, la temporada y el código; sin código no se escribe", async () => {
    const tk = await conectar("u-juan");
    const manual = await llamar(tk, "manual_de_pieza", { cliente: "D'CASA", pieza: "post", pauta: true });
    const texto = manual.content[0].text;
    expect(texto).toMatch(/«Azul y amarillo»/);
    expect(texto).toMatch(/Otros estilos de este tipo.*Crema y dorado/);
    expect(texto, "con método código, avisar si no hay terminal").toMatch(/NO lo sustituyas/);
    const codigo = codigoDe(manual);
    expect(codigo).toBeTruthy();

    const sin = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", titulo: "Sofá nuevo" });
    expect(sin.isError).toBe(true);
    expect(sin.content[0].text).toMatch(/manual_de_pieza/);

    const con = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", titulo: "Sofá nuevo", codigo_manual: codigo });
    expect(con.isError).toBeUndefined();
    const dias = JSON.parse(db.sqlite.prepare("select days from calendars where id='cal1'").get().days);
    expect(dias[0].posts[0].title).toBe("Sofá nuevo");
  });

  it("el código es de UN cliente y caduca si su marca cambia", async () => {
    const tk = await conectar("u-juan");
    const deRofer = codigoDe(await llamar(tk, "manual_de_pieza", { cliente: "Rofer", pieza: "video-letra" }));
    const otro = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", titulo: "X", codigo_manual: deRofer });
    expect(otro.content[0].text).toMatch(/OTRO cliente/);

    const codigo = codigoDe(await llamar(tk, "manual_de_pieza", { cliente: "D'CASA", pieza: "post" }));
    db.sqlite.prepare("update clients set kit_marca = ? where id = 'c1'").run(JSON.stringify({ ...DCASA, reglas: ["Nunca fondo negro"] }));
    const viejo = await llamar(tk, "editar_publicacion", { publicacion_id: "p1", titulo: "X", codigo_manual: codigo });
    expect(viejo.content[0].text).toMatch(/cambió/);
    expect(await llamar(tk, "editar_publicacion", { publicacion_id: "p1", titulo: "X", codigo_manual: "inventado.abc" })).toMatchObject({ isError: true });
  });

  it("lo exento no pide código (una tarea, la temporada)", async () => {
    const tk = await conectar("u-juan");
    expect((await llamar(tk, "crear_tarea", { cliente: "D'CASA", titulo: "Llamar" })).isError).toBeUndefined();
    const t = await llamar(tk, "temporada", { cliente: "Rofer", guardar: { nombre: "Madres", desde: "2027-05-01", hasta: "2027-05-15", acentos: "flores" } });
    expect(t.content[0].text).toMatch(/Guardada la temporada «Madres»/);
  });
});

describe("el candado de la marca", () => {
  it("un estilo nuevo por MCP queda PROPUESTO; Abri no lo aprueba, Juan sí, y entonces se aplica", async () => {
    const tk = await conectar("u-abri");
    const r = await llamar(tk, "guardar_estilo", { cliente: "Rofer", estilo: { nombre: "Letra oficial", piezas: ["video-letra"], metodo: "calendario" } });
    expect(r.content[0].text).toMatch(/PROPUESTO, NO APLICADO/);
    expect(db.sqlite.prepare("select kit_marca from clients where id='c2'").get().kit_marca ?? "").not.toMatch(/Letra oficial/);

    const { propuestas } = await (await conSesion("/api/marca/propuestas?cliente=c2", "u-juan")).json();
    expect(propuestas).toHaveLength(1);
    expect(propuestas[0]).toMatchObject({ estado: "pendiente", herramienta: "guardar_estilo", propuesto_nombre: "Abri" });

    const deAbri = await conSesion(`/api/marca/propuestas/${propuestas[0].id}`, "u-abri", { method: "POST", body: JSON.stringify({ accion: "aprobar" }) });
    expect(deAbri.status).toBe(403);
    const deJuan = await (await conSesion(`/api/marca/propuestas/${propuestas[0].id}`, "u-juan", { method: "POST", body: JSON.stringify({ accion: "aprobar" }) })).json();
    expect(deJuan.estado).toBe("aprobada");
    expect(db.sqlite.prepare("select kit_marca from clients where id='c2'").get().kit_marca).toMatch(/Letra oficial/);

    const otraVez = await conSesion(`/api/marca/propuestas/${propuestas[0].id}`, "u-juan", { method: "POST", body: JSON.stringify({ accion: "aprobar" }) });
    expect(otraVez.status, "una propuesta decidida no se aplica dos veces").toBe(409);
  });

  it("también el Claude de quien aprueba propone (nada de la marca cambia sin pasar por la pantalla)", async () => {
    const tk = await conectar("u-juan");
    const r = await llamar(tk, "guardar_en_cerebro", { cliente: "D'CASA", titulo: "Estilos", texto: "Los dos estilos valen", confirmado: true });
    expect(r.content[0].text).toMatch(/PROPUESTO/);
  });

  it("en la pantalla: el catálogo lo cambia quien aprueba; las temporadas, cualquiera", async () => {
    const estilo = { nombre: "Nuevo", piezas: ["historia"], metodo: "director" };
    const abri = await conSesion("/api/marca/c2/estilos", "u-abri", { method: "PUT", body: JSON.stringify({ estilosMarca: [estilo] }) });
    expect(abri.status).toBe(403);
    const temporada = await conSesion("/api/marca/c2/estilos", "u-abri", { method: "PUT", body: JSON.stringify({ temporadas: [{ nombre: "Navidad", desde: "2026-12-01", hasta: "2026-12-31", acentos: "rojo" }] }) });
    expect(temporada.status).toBe(200);
    const juan = await (await conSesion("/api/marca/c2/estilos", "u-juan", { method: "PUT", body: JSON.stringify({ estilosMarca: [{ ...estilo, porDefecto: true }] }) })).json();
    expect(juan.propios).toHaveLength(1);
    expect(juan.temporadas, "guardar el catálogo no se lleva las temporadas").toHaveLength(1);
    expect(juan.puedeAprobar).toBe(true);

    const propuesta = await (await conSesion("/api/marca/c2/estilos/proponer", "u-abri", { method: "POST", body: JSON.stringify({ estilo }) })).json();
    expect(propuesta.texto).toMatch(/PROPUESTO/);
  });

  it("el PUT del kit de siempre no se lleva el catálogo ni las temporadas", async () => {
    const r = await conSesion("/api/estudio/c1/kit", "u-juan", { method: "PUT", body: JSON.stringify({ kit: { reglas: ["Otra regla"] } }) });
    expect(r.status).toBe(200);
    const kit = JSON.parse(db.sqlite.prepare("select kit_marca from clients where id='c1'").get().kit_marca);
    expect(kit.estilosMarca).toHaveLength(2);
    expect(kit.temporadas).toHaveLength(1);
  });
});
