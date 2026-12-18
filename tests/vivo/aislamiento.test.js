// ============================================================
// Dos empresas en el mismo calendario no se ven
//
// La Fase 0 de vender el calendario a otras empresas (docs/propuesta-calendario-para-empresas.md): antes de que entre
// nadie de fuera, se comprueba DE VERDAD —workerd, D1, el Durable Object y el MCP— que lo de un espacio no se ve, no
// se cambia y no se borra desde otro. Ana funda un espacio con su cliente; Carla funda otro.
//
// Los tests de tests/despliegue/ prueban que toda consulta PASA por la capa de acceso (worker/lib/acceso.js), leyendo
// el código. Esto prueba lo que esa capa promete, por las tres puertas que usará una empresa: la API de la pantalla,
// el socket del tiempo real y el MCP de su Claude. Un fallo aquí es el error más caro de un sistema con varias
// empresas: no se ve en la pantalla y nadie se queja hasta que es tarde.
// ============================================================

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { levantarEspacio, ANA, CARLA } from "./espacio.js";

const ARRANQUE = 120_000;
const CLIENTE = { id: "c0ffee00-0000-4000-8000-0000000000a1", name: "Cafetería Secreta de Ana" };

let espacio;
let ana;
let carla;
let socketCarla;
let tokenCarla;
let tokenAna;

beforeAll(async () => {
  espacio = await levantarEspacio();
  ana = await espacio.entrar(ANA);
  carla = await espacio.entrar(CARLA);
  socketCarla = await espacio.conectar(CARLA);
  tokenAna = await espacio.tokenMCP(ANA);
  tokenCarla = await espacio.tokenMCP(CARLA);
  const r = await espacio.api(ANA, `/api/clientes/${CLIENTE.id}`, { method: "PUT", body: JSON.stringify(CLIENTE) });
  if (!r.ok) throw new Error(`Ana no pudo crear su cliente: ${r.status} ${await r.text()}`);
}, ARRANQUE);

afterAll(async () => {
  await espacio?.cerrar();
});

/** El cliente de Ana, leído por Ana: la verdad contra la que se compara lo que intenta Carla. */
async function clienteDeAna() {
  const r = await espacio.api(ANA, "/api/espacio");
  const { clients } = await r.json();
  return clients.find((c) => c.id === CLIENTE.id) ?? null;
}

describe("son dos espacios distintos", () => {
  it("cada una es dueña del suyo", () => {
    expect(ana.ownerId).toBe(ANA.id);
    expect(carla.ownerId).toBe(CARLA.id);
    expect(carla.rol).toBe("admin");
  });
});

describe("por la API de la pantalla", () => {
  it("Carla no ve el cliente de Ana en su espacio", async () => {
    const r = await espacio.api(CARLA, "/api/espacio");
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toContain(CLIENTE.id);
    expect(texto).not.toContain(CLIENTE.name);
  });

  it("ni su formulario de onboarding, aunque sepa el id", async () => {
    const r = await espacio.api(CARLA, `/api/formulario/${CLIENTE.id}`);
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain(CLIENTE.name);
  });

  it("guardar con el id de Ana no le cambia nada a Ana", async () => {
    const r = await espacio.api(CARLA, `/api/clientes/${CLIENTE.id}`, { method: "PUT", body: JSON.stringify({ id: CLIENTE.id, name: "Robado" }) });
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain(CLIENTE.name);
    expect((await clienteDeAna())?.name).toBe(CLIENTE.name);
  });

  it("borrar con el id de Ana no borra nada", async () => {
    const r = await espacio.api(CARLA, `/api/clientes/${CLIENTE.id}`, { method: "DELETE" });
    expect(r.status).toBe(404);
    expect(await clienteDeAna()).not.toBeNull();
  });
});

describe("por el tiempo real", () => {
  it("lo que Ana guarda no llega al socket de Carla", async () => {
    const r = await espacio.api(ANA, `/api/clientes/${CLIENTE.id}`, { method: "PUT", body: JSON.stringify({ ...CLIENTE, industry: "cafetería" }) });
    if (!r.ok) throw new Error(`Ana no pudo guardar: ${r.status} ${await r.text()}`);
    expect(r.ok).toBe(true);
    // Lo que llegue, llega en milisegundos (colaboracion.test.js lo mide): un segundo de margen basta para que el
    // silencio signifique algo.
    await new Promise((res) => setTimeout(res, 1000));
    expect(JSON.stringify(socketCarla.recibidos)).not.toContain(CLIENTE.id);
    expect(socketCarla.de("cliente")).toHaveLength(0);
  });
});

describe("por el MCP de su Claude", () => {
  it("el Claude de Ana sí ve a su cliente (si no, lo de abajo no probaría nada)", async () => {
    const { texto, error } = await espacio.mcp(tokenAna, "listar_clientes");
    expect(error).toBe(false);
    expect(texto).toContain(CLIENTE.name);
  });

  it("el Claude de Carla no lo ve en la lista", async () => {
    const { status, texto } = await espacio.mcp(tokenCarla, "listar_clientes");
    expect(status).toBe(200);
    expect(texto).not.toContain(CLIENTE.name);
  });

  it("ni lo encuentra por parte de su nombre ni por su id", async () => {
    // «Secreta» y no el nombre entero: si no lo encuentra, el error repite lo que se le pidió, y con el nombre entero
    // la prueba fallaría por el eco y no por una fuga.
    for (const cliente of ["Secreta", CLIENTE.id]) {
      for (const herramienta of ["ver_calendario", "ver_formulario", "manual_de_pieza"]) {
        const { texto } = await espacio.mcp(tokenCarla, herramienta, { cliente, tipo: "post" });
        expect(texto, `${herramienta} con «${cliente}»`).not.toContain(CLIENTE.name);
      }
    }
  });
});
