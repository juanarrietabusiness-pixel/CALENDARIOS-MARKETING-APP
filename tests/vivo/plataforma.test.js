// ============================================================
// La plataforma no toca la agencia (Fase 1 de docs/propuesta-calendario-para-empresas.md)
//
// LA CONDICIÓN DE LA AGENCIA: quien lleva la plataforma sigue trabajando con sus clientes como siempre. Ana hace aquí
// de Juan (su espacio de agencia + la plataforma). Se le saca una FOTO —quién es, de qué espacio, qué clientes y
// calendarios ve— antes de dar un alta y después de que la empresa nueva abra su cuenta, y tienen que ser iguales.
// Contra workerd, D1 y el Durable Object de verdad: si esto falla, no se despliega.
//
// Fase 3: lo mismo al darle a una empresa una página, su Instagram y una cuenta publicitaria por el PORTAFOLIO de la
// agencia (0091). La foto incluye las cuentas de Meta de la agencia, y la empresa sólo ve las suyas.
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
  // Y sus redes: las páginas e Instagram (con su cliente) y las cuentas publicitarias que ve.
  const redes = (await (await espacio.api(ANA, "/api/redes/estado")).json()).cuentas.map((c) => [c.id, c.clientId]);
  const anuncios = (await (await espacio.api(ANA, "/api/anuncios/estado")).json()).cuentas.map((c) => [c.id, c.clientId]);
  return { yo, clientes: datos.clients.map((c) => [c.id, c.name]), calendarios: datos.calendars.length, ajustes, gasto, redes, anuncios };
};

beforeAll(async () => {
  espacio = await levantarEspacio();
  await espacio.entrar(ANA);
  await espacio.entrar(BRUNO);
  await espacio.entrar(CARLA);
  const r = await espacio.api(ANA, `/api/clientes/${CLIENTE.id}`, { method: "PUT", body: JSON.stringify(CLIENTE) });
  if (!r.ok) throw new Error(`Ana no pudo crear su cliente: ${r.status} ${await r.text()}`);
  // Su Meta, como el de Juan: la página de su cliente (asignada) y la de una floristería que le compartieron por el
  // portafolio, con su Instagram, y dos cuentas publicitarias. Los «tokens» son de mentira: aquí no se habla con Meta.
  const t = new Date().toISOString();
  await espacio.d1(
    `insert into integracion_meta (id, owner_id, token_cifrado, origen, created_at, updated_at)
       values ('${ANA.id}', '${ANA.id}', 'token-de-ana', 'http://localhost', '${t}', '${t}');`,
  );
  await espacio.d1(
    `insert into cuentas_sociales (id, owner_id, red, externo_id, nombre, pagina_id, token_cifrado, client_id, datos, created_at, updated_at) values
       ('${ANA.id}:facebook:111', '${ANA.id}', 'facebook', '111', 'Cliente de siempre', '111', 'pagina-111', '${CLIENTE.id}', '{}', '${t}', '${t}'),
       ('${ANA.id}:facebook:222', '${ANA.id}', 'facebook', '222', 'Floristería', '222', 'pagina-222', null, '{}', '${t}', '${t}'),
       ('${ANA.id}:instagram:333', '${ANA.id}', 'instagram', '333', 'Floristería', '222', 'pagina-222', null, '{}', '${t}', '${t}');`,
  );
  await espacio.d1(
    `insert into cuentas_anuncios (id, owner_id, externo_id, nombre, client_id, created_at, updated_at) values
       ('${ANA.id}:act_1', '${ANA.id}', 'act_1', 'Cliente de siempre', '${CLIENTE.id}', '${t}', '${t}'),
       ('${ANA.id}:act_2', '${ANA.id}', 'act_2', 'Floristería', null, '${t}', '${t}');`,
  );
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
    expect(suyo.clients).toHaveLength(1); // su propia marca (0095)
    expect(suyo.calendars).toEqual([]);
    const suGasto = await (await fetch(`${espacio.base}/api/ia/gasto`, { headers: { Cookie: cookie } })).json();
    expect(suGasto).toMatchObject({ presupuesto: 12, alLimite: "detener", plataforma: { credito: 12 } });
    expect((await fetch(`${espacio.base}/api/plataforma/espacios`, { headers: { Cookie: cookie } })).status).toBe(404);

    expect(await foto()).toEqual(antes);

    // Por el socket de la agencia no llegó nada de la empresa nueva (ni su «miembro»).
    await new Promise((r) => setTimeout(r, 500));
    expect(socketAna.de("miembro")).toEqual([]);
    expect(JSON.stringify(socketAna.recibidos)).not.toContain("flor@prueba.local");
  });

  it("darle a una empresa sus redes por el portafolio no cambia nada de la agencia, y ella sólo ve las suyas", async () => {
    const antes = await foto();
    expect(antes.redes).toHaveLength(3);
    expect(antes.anuncios).toHaveLength(2);
    socketAna.recibidos.length = 0;

    const { testigo } = await (await espacio.api(ANA, "/api/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa: "Floristería Redes", credito: 10 }) })).json();
    const acepta = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "redes@prueba.local", password: "una-clave-larga-1", nombre: "Flor" }),
    });
    const { usuario } = await acepta.json();
    const cookie = (acepta.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    const deLaEmpresa = (ruta, init = {}) => fetch(`${espacio.base}${ruta}`, { ...init, headers: { Cookie: cookie, "content-type": "application/json" } });

    const asignar = await espacio.api(ANA, `/api/plataforma/espacios/${usuario.ownerId}/redes`, {
      method: "PUT", body: JSON.stringify({ redes: ["facebook:222", "instagram:333"], anuncios: ["act_2"] }),
    });
    expect(asignar.status).toBe(200);
    expect((await asignar.json()).delegada).toBe(true);

    // La empresa: su página, su Instagram y su cuenta publicitaria; nada del cliente de la agencia.
    const suyas = (await (await deLaEmpresa("/api/redes/estado")).json()).cuentas.map((c) => c.externoId).sort();
    expect(suyas).toEqual(["222", "333"]);
    const susAnuncios = (await (await deLaEmpresa("/api/anuncios/estado")).json()).cuentas.map((c) => c.externoId);
    expect(susAnuncios).toEqual(["act_2"]);
    // Y no puede releer /me con la conexión de la agencia.
    expect((await deLaEmpresa("/api/redes/meta/sincronizar", { method: "POST" })).status).toBe(409);
    expect((await deLaEmpresa("/api/anuncios/cuentas/sincronizar", { method: "POST" })).status).toBe(409);

    expect(await foto()).toEqual(antes);
    // El aviso fue al espacio de la empresa, no al de la agencia.
    await new Promise((r) => setTimeout(r, 500));
    expect(socketAna.de("ajustes")).toEqual([]);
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

  it("suspender una empresa la deja mirando, y borrarla se lleva todo lo suyo y nada de la agencia", async () => {
    const antes = await foto();
    const { testigo } = await (await espacio.api(ANA, "/api/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa: "Se Va", credito: 5 }) })).json();
    const acepta = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "seva@prueba.local", password: "una-clave-larga-2", nombre: "Seva" }),
    });
    const { usuario } = await acepta.json();
    const cookie = (acepta.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    const suya = (ruta, o = {}) => fetch(`${espacio.base}${ruta}`, { ...o, headers: { "content-type": "application/json", Cookie: cookie } });
    const marca = (await (await suya("/api/espacio")).json()).clients[0];
    const renombrar = () => suya(`/api/clientes/${marca.id}`, { method: "PUT", body: JSON.stringify({ ...marca, industry: "bar" }) });
    const accion = (que, metodo, cuerpo) => espacio.api(ANA, `/api/plataforma/espacios/${usuario.ownerId}/${que}`, { method: metodo, body: JSON.stringify(cuerpo) });
    expect((await renombrar()).status).toBe(200);

    // Sin suspender no se borra, y con otro nombre tampoco.
    expect((await accion("borrar", "POST", { nombre: "Se Va" })).status).toBe(400);
    expect((await accion("estado", "PUT", { suspendida: true })).status).toBe(200);
    expect((await suya("/api/espacio")).status).toBe(200);
    expect((await (await suya("/api/yo")).json()).usuario.suspendida).toBe(true);
    expect((await renombrar()).status).toBe(403);
    expect((await accion("borrar", "POST", { nombre: "Otra" })).status).toBe(400);

    expect(await (await accion("borrar", "POST", { nombre: "Se Va" })).json()).toEqual({ hecho: true });
    expect((await suya("/api/yo")).status).toBe(401);
    // La agencia ni se borra ni se suspende.
    expect((await espacio.api(ANA, `/api/plataforma/espacios/${ANA.id}/estado`, { method: "PUT", body: JSON.stringify({ suspendida: true }) })).status).toBe(400);
    expect(await foto()).toEqual(antes);
  });
});

describe("el país de cada empresa (0097)", () => {
  it("se escoge en el alta, se corrige al aceptar y trae sus fechas, su moneda y su hora; la agencia no lo lleva", async () => {
    const { testigo } = await (await espacio.api(ANA, "/api/plataforma/altas", {
      method: "POST", body: JSON.stringify({ empresa: "Tacos El Güero", credito: 5, pais: "CO" }),
    })).json();
    const vista = await (await fetch(`${espacio.base}/api/invitacion/${testigo}`)).json();
    expect(vista).toMatchObject({ pais: "CO", zona: "America/Bogota" });

    const r = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "guero@prueba.local", password: "una-clave-larga-9", nombre: "Memo", pais: "MX", zona: "America/Tijuana" }),
    });
    expect(r.status).toBe(201);
    const galleta = r.headers.get("set-cookie").split(";")[0];
    const suyo = (ruta, opciones = {}) => fetch(`${espacio.base}${ruta}`, { ...opciones, headers: { "content-type": "application/json", cookie: galleta } });
    const yo = (await (await suyo("/api/yo")).json()).usuario;
    expect(yo.zona).toBe("America/Tijuana");
    expect(yo.local).toMatchObject({ id: "MX", moneda: { codigo: "MXN" }, impuesto: { nombre: "IVA", tasa: 16 } });
    expect(yo.local.fechas.some((f) => f.nombre === "Día de Muertos")).toBe(true);
    expect((await (await espacio.api(ANA, "/api/yo")).json()).usuario.local).toBeUndefined();

    // En sus Ajustes: otro país, y la hora pasa a la de allí. Uno que no existe, no.
    expect((await suyo("/api/ajustes", { method: "PUT", body: JSON.stringify({ pais: "ES" }) })).status).toBe(200);
    expect((await (await suyo("/api/yo")).json()).usuario).toMatchObject({ zona: "Europe/Madrid", local: { id: "ES", trato: "vosotros" } });
    expect((await suyo("/api/ajustes", { method: "PUT", body: JSON.stringify({ pais: "XX" }) })).status).toBe(400);
    // La agencia no tiene país que cambiar.
    expect((await espacio.api(ANA, "/api/ajustes", { method: "PUT", body: JSON.stringify({ pais: "MX" }) })).status).toBe(400);
  }, 60_000);
});

describe("vender (0098)", () => {
  it("la vista previa de un enlace lleva la marca de la empresa; la de la agencia sale tal cual", async () => {
    const { testigo } = await (await espacio.api(ANA, "/api/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa: "Panadería <Sol>", credito: 5 }) })).json();
    const r = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "sol@prueba.local", password: "una-clave-larga-3", nombre: "Sol" }),
    });
    const { usuario } = await r.json();
    const t = new Date().toISOString();
    const mes = (id, dueno, token) => `('${id}', '${dueno}', (select id from clients where owner_id = '${dueno}' limit 1), 'Enero', 2031, 1, '[]', '${token}', '${t}', '${t}')`;
    await espacio.d1(`insert into calendars (id, owner_id, client_id, name, year, month, days, share_token, created_at, updated_at) values ${mes("cal-sol", usuario.ownerId, "testigo-sol")}, ${mes("cal-ana", ANA.id, "testigo-ana")};`);
    const pagina = async (ruta) => { const x = await fetch(`${espacio.base}${ruta}`); return { x, html: await x.text() }; };

    const sola = await pagina("/aprobar");
    const agencia = await pagina("/aprobar?t=testigo-ana");
    expect(agencia.html).toBe(sola.html);
    expect((await pagina("/aprobar?t=no-existe")).html).toBe(sola.html);

    const suya = await pagina("/aprobar?t=testigo-sol");
    expect(suya.x.status).toBe(200);
    expect(suya.html).toContain("<title>Tu calendario de contenido · Panadería &lt;Sol&gt;</title>");
    expect(suya.html).not.toMatch(/<(title|meta)[^>]*Juancito/i);
    expect(suya.html).not.toContain("og:image\"");
    // Sigue siendo la misma página, con sus cabeceras de seguridad.
    expect(suya.html).toContain('id="root"');
    expect(suya.x.headers.get("content-security-policy")).toBe(sola.x.headers.get("content-security-policy"));
    expect(suya.x.headers.get("cache-control")).toContain("no-store");
  }, 60_000);

  it("poner un plan, apuntar un pago y mirar como la empresa no cambia nada de la agencia", async () => {
    const antes = await foto();
    const { planes } = await (await espacio.api(ANA, "/api/plataforma/planes", { method: "POST", body: JSON.stringify({ nombre: "Emprendedor", precio: 25, marcas: 1, credito: 7 }) })).json();
    const { espacios } = await (await espacio.api(ANA, "/api/plataforma/espacios")).json();
    const id = espacios.find((e) => e.nombre?.includes("Sol") || e.empresa?.includes("Sol")).id;
    const hacer = (que, method, cuerpo) => espacio.api(ANA, `/api/plataforma/espacios/${id}/${que}`, { method, body: JSON.stringify(cuerpo) });
    expect((await hacer("plan", "PUT", { planId: planes[0].id })).status).toBe(200);
    const pago = await Promise.all([1, 2, 3].map(() => hacer("pagos", "POST", { id: "el-mismo-pago" })));
    const vistos = await Promise.all(pago.map((p) => p.json()));
    expect(vistos.filter((v) => v.nuevo)).toHaveLength(1);
    expect((await (await espacio.api(ANA, `/api/plataforma/espacios/${id}/plan`)).json()).pagos).toHaveLength(1);
    const visita = await hacer("visitar", "POST", {});
    expect(visita.headers.get("set-cookie")).toMatch(/__Host-visita=.*HttpOnly/);
    expect(await foto()).toEqual(antes);
  }, 60_000);
  it("el negocio de prueba: ahí sí escribe, una empresa de verdad sólo se mira, y la agencia no cambia (0099)", async () => {
    const antes = await foto();
    const entra = await espacio.api(ANA, "/api/plataforma/prueba", { method: "POST", body: "{}" });
    expect(entra.status).toBe(200);
    const { prueba } = await entra.json();
    const visita = entra.headers.get("set-cookie").split(";")[0];
    // Pedirlo dos veces da el mismo: no se crea uno por clic.
    expect((await (await espacio.api(ANA, "/api/plataforma/prueba", { method: "POST", body: "{}" })).json()).prueba.id).toBe(prueba.id);
    // Con la visita puesta es SU espacio, de negocio, y deja escribir.
    const dentro = (ruta, opciones = {}) => espacio.conCookie(ANA, visita, ruta, opciones);
    const yo = (await (await dentro("/api/yo")).json()).usuario;
    expect(yo).toMatchObject({ ownerId: prueba.id, rol: "admin", soloLectura: false, plataforma: false, visita: { prueba: true } });
    const marca = (await (await dentro("/api/espacio")).json()).clients;
    expect(marca.map((c) => c.name)).toEqual(["Negocio de prueba"]);
    const tarea = await dentro(`/api/clientes/${marca[0].id}/tareas`, { method: "POST", body: JSON.stringify({ id: crypto.randomUUID(), client_id: marca[0].id, title: "Probar como un cliente" }) });
    expect(tarea.status).toBeLessThan(300);
    // Conectar redes, no: de aquí no sale nada real.
    expect((await dentro("/api/redes/meta/conectar")).status).toBe(403);
    // Una empresa de verdad sigue siendo de sólo lectura.
    const { espacios } = await (await espacio.api(ANA, "/api/plataforma/espacios")).json();
    expect(espacios.find((e) => e.id === prueba.id).prueba).toBe(true);
    const real = espacios.find((e) => !e.agencia && !e.prueba && e.empresa);
    const mira = await espacio.api(ANA, `/api/plataforma/espacios/${real.id}/visitar`, { method: "POST", body: "{}" });
    const enReal = (ruta, opciones = {}) => espacio.conCookie(ANA, mira.headers.get("set-cookie").split(";")[0], ruta, opciones);
    expect((await enReal("/api/ajustes", { method: "PUT", body: "{}" })).status).toBe(403);
    // Bruno (de la agencia, sin plataforma) con esa misma galleta no entra a ningún lado: sigue en su espacio.
    expect((await (await espacio.conCookie(BRUNO, visita, "/api/yo")).json()).usuario.visita).toBeUndefined();
    // Empezar de cero: nace otro, y la agencia sigue igual.
    const nuevo = await (await espacio.api(ANA, "/api/plataforma/prueba", { method: "DELETE" })).json();
    expect(nuevo.hecho).toBe(true);
    expect(nuevo.id).not.toBe(prueba.id);
    expect(await foto()).toEqual(antes);
  }, 90_000);
});
