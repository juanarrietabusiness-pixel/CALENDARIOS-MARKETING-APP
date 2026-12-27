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

// Lo que encontró la auditoría de 2026-12-27 (docs/auditoria-plataforma-2026-12.md, §3) y cerró la entrega 1.
describe("por los enlaces públicos y los archivos", () => {
  const SECRETA = `clientes/${CLIENTE.id}/posts/secreta.jpg`;
  const DE_CARLA = { id: "c0ffee00-0000-4000-8000-0000000000c1", name: "Marca de Carla" };
  const calendario = (id, extra) => ({ id, name: "Mes", month: 0, year: 2027, days: [], ...extra });
  const guardar = (quien, cal) => espacio.api(quien, `/api/calendarios/${cal.id}`, { method: "PUT", body: JSON.stringify(cal) });

  it("Carla no puede guardar un mes en el cliente de Ana", async () => {
    const r = await guardar(CARLA, calendario("ca100000-0000-4000-8000-0000000000c1", { client_id: CLIENTE.id }));
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain(CLIENTE.name);
  });

  it("ni un archivo de Ana en un mes suyo", async () => {
    expect((await espacio.api(CARLA, `/api/clientes/${DE_CARLA.id}`, { method: "PUT", body: JSON.stringify(DE_CARLA) })).ok).toBe(true);
    const cal = calendario("ca100000-0000-4000-8000-0000000000c2", { client_id: DE_CARLA.id });
    expect((await guardar(CARLA, cal)).ok).toBe(true);
    const con = { ...cal, days: [{ date: "2027-01-05", posts: [{ id: "p1", idea: "x", image: `/api/media/${SECRETA}` }] }] };
    expect((await guardar(CARLA, con)).status).toBe(403);
    // Aunque ya estuviera escrito en la base, el enlace público no lo sirve.
    const testigo = "f".repeat(48);
    await espacio.d1(`update calendars set share_token = '${testigo}', share_enabled = 1, days = '${JSON.stringify(con.days)}' where id = '${cal.id}';`);
    expect((await fetch(`${espacio.base}/api/publico/${testigo}`)).status).toBe(200);
    expect((await fetch(`${espacio.base}/api/publico/${testigo}/media/${SECRETA}`)).status).toBe(404);
    expect((await fetch(`${espacio.base}/api/publico/${testigo}/media/firmas/enlaces-v2.key`)).status).toBe(404);
  });

  it("la base se niega aunque la ruta no mire de quién es el cliente", async () => {
    await expect(espacio.d1(
      `insert into calendars (id, owner_id, client_id, name, month, year) values ('ca1', '${CARLA.id}', '${CLIENTE.id}', 'x', 0, 2027);`,
    )).rejects.toThrow(/cliente de otro espacio/);
  });
});

describe("la puerta de la contraseña", () => {
  const probar = (password) => fetch(`${espacio.base}/api/acceso`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: CARLA.email, password }),
  });

  it("a los ocho fallos se para, y a otra persona no le afecta", async () => {
    const estados = [];
    for (let i = 0; i < 9; i++) estados.push((await probar(`mala-${i}`)).status);
    expect(estados.slice(0, 8)).toEqual(Array(8).fill(401));
    expect(estados[8]).toBe(429);
    expect((await espacio.entrar(ANA)).id).toBe(ANA.id);
  });

  it("al cambiar la contraseña se desconecta su Claude y se cierran sus otros equipos", async () => {
    const otra = await espacio.tokenMCP(ANA);
    expect((await espacio.mcp(otra, "listar_clientes")).status).toBe(200);
    const antes = await (await espacio.api(ANA, "/api/equipo/yo/sesiones")).json();
    expect(antes.filter((s) => s.esta)).toHaveLength(1);
    expect(antes.length).toBeGreaterThan(1);
    const r = await espacio.api(ANA, "/api/equipo/yo/contrasena", {
      method: "PUT", body: JSON.stringify({ actual: "contrasena-de-prueba-larga", nueva: "otra-contrasena-bien-larga" }),
    });
    expect(r.status).toBe(200);
    expect((await espacio.mcp(otra, "listar_clientes")).status).toBe(401);
    expect(await (await espacio.api(ANA, "/api/equipo/yo/sesiones")).json()).toHaveLength(1);
  });
});
