// ============================================================
// La plataforma no toca la agencia (Fase 1 de docs/propuesta-calendario-para-empresas.md)
//
// LA CONDICIÓN DE LA AGENCIA: quien lleva la plataforma sigue trabajando con sus clientes como siempre. Ana hace aquí
// de Juan (su espacio de agencia + la plataforma). Se le saca una FOTO —quién es, de qué espacio, qué clientes y
// calendarios ve— antes de dar un alta y después de que la empresa nueva abra su cuenta, y tienen que ser iguales.
// Contra workerd, D1 y el Durable Object de verdad: si esto falla, no se despliega.
// ============================================================

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { levantarEspacio, ANA, BRUNO, CARLA } from "./espacio.js";

const ARRANQUE = 120_000;
const CLIENTE = { id: "c0ffee00-0000-4000-8000-0000000000b2", name: "Cliente de siempre de la agencia" };

let espacio;
let socketAna;

const foto = async () => {
  const yo = (await (await espacio.api(ANA, "/api/yo")).json()).usuario;
  const datos = await (await espacio.api(ANA, "/api/espacio")).json();
  // Y su IA: lo que contestan Ajustes y el medidor de gasto (los créditos de la plataforma no la tocan).
  const ajustes = await (await espacio.api(ANA, "/api/ajustes")).json();
  const gasto = await (await espacio.api(ANA, "/api/ia/gasto")).json();
  return { yo, clientes: datos.clients.map((c) => [c.id, c.name]), calendarios: datos.calendars.length, ajustes, gasto };
};

beforeAll(async () => {
  espacio = await levantarEspacio();
  await espacio.entrar(ANA);
  await espacio.entrar(BRUNO);
  await espacio.entrar(CARLA);
  const r = await espacio.api(ANA, `/api/clientes/${CLIENTE.id}`, { method: "PUT", body: JSON.stringify(CLIENTE) });
  if (!r.ok) throw new Error(`Ana no pudo crear su cliente: ${r.status} ${await r.text()}`);
  socketAna = await espacio.conectar(ANA);
}, ARRANQUE);

afterAll(async () => {
  await espacio?.cerrar();
});

describe("la plataforma, aparte de la agencia", () => {
  it("dar un alta y que la empresa abra su cuenta no cambia nada de la agencia", async () => {
    const antes = await foto();
    expect(antes.yo).toMatchObject({ id: ANA.id, ownerId: ANA.id, rol: "admin", plataforma: true });
    expect(antes.clientes).toEqual([[CLIENTE.id, CLIENTE.name]]);
    expect(antes.ajustes.plataforma).toBeUndefined();
    expect(antes.gasto.plataforma).toBeUndefined();

    const alta = await espacio.api(ANA, "/api/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa: "Floristería Prueba", credito: 12 }) });
    expect(alta.status).toBe(201);
    const { testigo } = await alta.json();

    const acepta = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "flor@prueba.local", password: "una-clave-larga-1", nombre: "Flor" }),
    });
    expect(acepta.status).toBe(201);
    const { usuario } = await acepta.json();
    expect(usuario.ownerId).toBe(usuario.id);
    expect(usuario.ownerId).not.toBe(ANA.id);

    // Su espacio, vacío; nada de la agencia.
    const cookie = (acepta.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    const suyo = await (await fetch(`${espacio.base}/api/espacio`, { headers: { Cookie: cookie } })).json();
    expect(suyo).toEqual({ clients: [], calendars: [] });
    const suGasto = await (await fetch(`${espacio.base}/api/ia/gasto`, { headers: { Cookie: cookie } })).json();
    expect(suGasto).toMatchObject({ presupuesto: 12, alLimite: "detener", plataforma: { credito: 12 } });
    expect((await fetch(`${espacio.base}/api/plataforma/espacios`, { headers: { Cookie: cookie } })).status).toBe(404);

    expect(await foto()).toEqual(antes);

    // Por el socket de la agencia no llegó nada de la empresa nueva (ni su «miembro»).
    await new Promise((r) => setTimeout(r, 500));
    expect(socketAna.de("miembro")).toEqual([]);
    expect(JSON.stringify(socketAna.recibidos)).not.toContain("flor@prueba.local");
  });

  it("sólo quien lleva la plataforma la ve: Bruno (de la misma agencia) y Carla (otra empresa) reciben 404", async () => {
    for (const p of [BRUNO, CARLA]) {
      expect((await espacio.api(p, "/api/plataforma/espacios")).status).toBe(404);
      expect((await (await espacio.api(p, "/api/yo")).json()).usuario.plataforma).toBe(false);
    }
  });

  it("la lista la ve completa y mirar otra empresa queda en el registro", async () => {
    const { espacios } = await (await espacio.api(ANA, "/api/plataforma/espacios")).json();
    const carla = espacios.find((e) => e.id === CARLA.id);
    expect(espacios.find((e) => e.id === ANA.id)).toMatchObject({ agencia: true, clientes: 1, personas: 2 });
    expect(carla).toMatchObject({ agencia: false });
    expect((await espacio.api(ANA, `/api/plataforma/espacios/${CARLA.id}`)).status).toBe(200);
    const rastro = await (await espacio.api(ANA, "/api/plataforma/registro")).json();
    expect(rastro[0]).toMatchObject({ accion: "ver-espacio", espacioId: CARLA.id });
  });
});
