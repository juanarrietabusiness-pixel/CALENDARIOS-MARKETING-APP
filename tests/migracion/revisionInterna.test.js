import { describe, it, expect, beforeEach } from "vitest";
import worker from "../../worker/index.js";
import { d1EnMemoria } from "../utils/d1Memoria.js";
import { crearAcceso } from "../../worker/lib/acceso.js";
import { crearEnlaceDeRevision, quitarEnlaceDeRevision, esDeRevision } from "../../worker/lib/revisionInterna.js";
import { duenoDeEnlace } from "../../worker/lib/publico.js";
import { testigo } from "../../worker/lib/ids.js";
import { conRevisionDeAgencia, respuestaDeAgencia, resumenDeRevision } from "../../src/lib/revisionAgencia.js";
import { copiaDePublicacion } from "../../src/lib/subir.js";

// ============================================================
// El enlace de revisión de la agencia: la página del cliente con otro testigo
//
//   · lo que se responde queda en la publicación y NUNCA cuenta como del cliente: ni `approvals`, ni comentarios, ni
//     avisos, ni señales del cerebro, ni la cola, ni «lo abrió», ni la revisión enviada;
//   · el cliente no ve nada de eso en el suyo; un testigo no vale por el otro; se puede quitar;
//   · lo ya aprobado por el cliente o en la cola conserva su «sí» y su programación.
// ============================================================

const JEFE = "u-jefe";
const DEL_CLIENTE = "a".repeat(48);
let db; let env; let token; let acceso;
const esperas = [];
const ctx = { waitUntil: (p) => esperas.push(p) };

const foto = (n) => ({ src: `/api/media/clientes/c1/posts/${n}.jpg`, tipo: "imagen" });
const POSTS = [
  { id: "p1", format: "post", status: "pending", descripcion: "Uno", medios: [foto("a")], publishTime: "18:00" },
  { id: "p2", format: "reel", status: "pending", descripcion: "Dos", medios: [foto("b")], publishTime: "18:00", etapa: "revision" },
  { id: "p3", format: "post", status: "pending", descripcion: "Tres", medios: [foto("c")], publishTime: "18:00" },
  { id: "p4", format: "post", status: "pending", descripcion: "Cuatro", medios: [foto("d")], publishTime: "18:00" },
  { id: "p5", format: "post", status: "published", descripcion: "Cinco", medios: [foto("e")] },
];

beforeEach(async () => {
  db = d1EnMemoria();
  env = { DB: db, ASSETS: { fetch: async () => new Response("") }, HUB: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("ok") }) } };
  const s = db.sqlite;
  s.prepare("insert into users (id, email, password_hash, salt) values (?,?,?,?)").run(JEFE, "jefe@a.com", "x", "x");
  s.prepare("insert into memberships (user_id, owner_id, rol, nombre, color) values (?,?,?,?,?)").run(JEFE, JEFE, "admin", "Juan", "#1E90FF");
  s.prepare("insert into clients (id, owner_id, name, revision_interna) values ('c1', ?, 'Tienda', 1)").run(JEFE);
  s.prepare("insert into calendars (id, owner_id, client_id, name, month, year, days, share_token, share_enabled) values ('cal1', ?, 'c1', 'Enero', 0, 2031, ?, ?, 1)")
    .run(JEFE, JSON.stringify([{ date: "2031-01-10", posts: POSTS }]), DEL_CLIENTE);
  // p3 la aprobó el cliente; p4 está en la cola.
  s.prepare("insert into approvals (id, calendar_id, post_id, estado, comentario, reviewer_name, updated_at) values ('a1','cal1','p3','aprobado','','Ana','2031-01-01T00:00:00.000Z')").run();
  s.prepare("insert into publicaciones_programadas (id, owner_id, client_id, calendar_id, post_id, red, programada_para, estado) values ('q1', ?, 'c1', 'cal1', 'p4', 'instagram', '2031-01-10T23:00:00.000Z', 'programada')").run(JEFE);
  acceso = crearAcceso(db, JEFE);
  token = await crearEnlaceDeRevision(acceso, await acceso.leerUno("calendars", { id: "cal1" }));
});

const pedir = (t, ruta = "", cuerpo = null, metodo = cuerpo ? "POST" : "GET") => worker.fetch(new Request(`https://x.test/api/publico/${t}${ruta}`, {
  method: metodo, headers: { "Content-Type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
}), env, ctx);
const post = (id) => JSON.parse(db.sqlite.prepare("select days from calendars where id = 'cal1'").get().days)[0].posts.find((p) => p.id === id);
const cuenta = (tabla) => db.sqlite.prepare(`select count(*) as n from ${tabla}`).get().n;
const fila = () => db.sqlite.prepare("select * from calendars where id = 'cal1'").get();

describe("el enlace de revisión", () => {
  it("es otro testigo, siempre el mismo, y el del cliente nunca se confunde con él", async () => {
    expect(esDeRevision(token)).toBe(true);
    expect(esDeRevision(testigo(24))).toBe(false);
    expect(await crearEnlaceDeRevision(acceso, { id: "cal1", revision_token: null })).toBe(token);
    expect(fila().share_token).toBe(DEL_CLIENTE);
    expect(await duenoDeEnlace(db, "aprobar", token)).toBe(JEFE);
  });

  it("enseña el mes entero (también lo que el cliente aún no ve) y no apunta que el cliente lo abrió", async () => {
    const d = await (await pedir(token)).json();
    expect(d.interno).toBe(true);
    expect(d.calendar.calendar.days[0].posts.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    // El «sí» del cliente no es el de la agencia; lo publicado no está por revisar.
    expect(d.approvals.p3).toBeUndefined();
    expect(d.approvals.p5.estado).toBe("aprobado");
    expect(JSON.stringify(d)).not.toContain(JEFE);
    expect(fila().cliente_abrio_at).toBeNull();
    const suyo = await (await pedir(DEL_CLIENTE)).json();
    expect(suyo.interno).toBeUndefined();
    expect(suyo.approvals.p3.estado).toBe("aprobado");
    expect(suyo.calendar.calendar.days[0].posts.map((p) => p.id)).not.toContain("p2");
  });

  it("aprobar y pedir cambios quedan en la publicación, y nada cuenta como del cliente", async () => {
    const antes = { approvals: cuenta("approvals"), avisos: cuenta("avisos"), senales: cuenta("cerebro_senales"), cola: cuenta("publicaciones_programadas") };
    expect((await pedir(token, "/aprobacion", { postId: "p1", estado: "aprobado", revisor: "Juan" })).status).toBe(200);
    expect((await pedir(token, "/aprobacion", { postId: "p2", estado: "cambios", comentario: "Más grande el precio", revisor: "Juan" })).status).toBe(200);
    expect(await (await pedir(token, "/comentario", { postId: "p2", texto: "Más grande el precio", nombre: "Juan" })).json()).toEqual({ ok: true });
    await Promise.all(esperas);
    expect(post("p1")).toMatchObject({ status: "pending", revisionAgencia: { estado: "aprobado", por: "Juan" } });
    expect(post("p2")).toMatchObject({ status: "rejected", correccionInterna: true, cambiosPedidos: "Más grande el precio" });
    expect({ approvals: cuenta("approvals"), avisos: cuenta("avisos"), senales: cuenta("cerebro_senales"), cola: cuenta("publicaciones_programadas") }).toEqual(antes);
    expect(cuenta("comentarios_aprobacion")).toBe(0);
    expect(fila().revision_enviada).toBeNull();
    const d = await (await pedir(token)).json();
    expect(d.approvals.p1.estado).toBe("aprobado");
    expect(d.approvals.p2).toMatchObject({ estado: "cambios", comentario: "Más grande el precio" });
    // En el enlace del cliente no aparece nada de la revisión.
    expect(await (await pedir(DEL_CLIENTE)).text()).not.toMatch(/revisionAgencia|Más grande el precio/);
  });

  it("lo que el cliente aprobó o está en la cola conserva su sí y su programación: sólo queda la marca", async () => {
    await pedir(token, "/aprobacion", { postId: "p3", estado: "cambios", comentario: "No me gusta", revisor: "Juan" });
    await pedir(token, "/aprobacion", { postId: "p4", estado: "cambios", comentario: "Tampoco", revisor: "Juan" });
    for (const id of ["p3", "p4"]) {
      expect(post(id)).toMatchObject({ status: "pending", revisionAgencia: { estado: "cambios" } });
      expect(post(id).pideAprobacionDesde).toBeUndefined();
    }
    expect(db.sqlite.prepare("select estado, programada_para from publicaciones_programadas").get()).toMatchObject({ estado: "programada", programada_para: "2031-01-10T23:00:00.000Z" });
    expect((await (await pedir(DEL_CLIENTE)).json()).approvals.p3.estado).toBe("aprobado");
  });

  it("lo que pidió el cliente tampoco se pisa", async () => {
    db.sqlite.prepare("update approvals set estado = 'cambios', comentario = 'Otra foto'").run();
    await pedir(token, "/aprobacion", { postId: "p3", estado: "cambios", comentario: "Más luz", revisor: "Juan" });
    expect(post("p3")).toMatchObject({ status: "pending", revisionAgencia: { texto: "Más luz" } });
    expect((await (await pedir(DEL_CLIENTE)).json()).approvals.p3.comentario).toBe("Otra foto");
  });

  it("aprobar varias de una vez; una de otro mes no entra; editar el texto o «enviar la revisión», no", async () => {
    expect((await pedir(token, "/aprobaciones", { postIds: ["p1", "p2"], revisor: "Juan" })).status).toBe(200);
    expect(post("p2").revisionAgencia.estado).toBe("aprobado");
    expect((await pedir(token, "/aprobacion", { postId: "otro", estado: "aprobado" })).status).toBe(400);
    expect((await pedir(token, "/aprobacion", { postId: "p1", estado: "quizas" })).status).toBe(400);
    expect((await pedir(token, "/publicacion/p1", { descripcion: "x" }, "PATCH")).status).toBe(400);
    expect((await pedir(token, "/revision", { revisor: "Juan" })).status).toBe(400);
    expect(post("p1").descripcion).toBe("Uno");
  });

  it("quitado, deja de abrir y de escribir; el del cliente sigue", async () => {
    await quitarEnlaceDeRevision(acceso, { id: "cal1" });
    expect((await pedir(token)).status).toBe(404);
    expect((await pedir(token, "/aprobacion", { postId: "p1", estado: "aprobado" })).status).toBe(400);
    expect((await pedir(token, "/media/clientes/c1/posts/a.jpg")).status).toBe(404);
    expect((await pedir(DEL_CLIENTE)).status).toBe(200);
  });
});

describe("lo puro", () => {
  const T = "2031-01-02T00:00:00.000Z";
  const base = { id: "p", status: "pending", descripcion: "Hola", medios: [foto("a")] };
  it("lo corregido vuelve a salir por revisar", () => {
    const si = conRevisionDeAgencia(base, { estado: "aprobado", ahora: T });
    expect(respuestaDeAgencia(si).estado).toBe("aprobado");
    expect(respuestaDeAgencia({ ...si, descripcion: "Otro" })).toBe(null);
    expect(respuestaDeAgencia({ ...si, mediosCambiadosAt: "2031-01-03T00:00:00.000Z" })).toBe(null);
    const no = conRevisionDeAgencia(base, { estado: "cambios", ahora: T });
    expect(no.cambiosPedidos).toMatch(/sin decir cuál/);
    expect(resumenDeRevision([{ posts: [si, no, { ...no, descripcion: "Otro" }, base, { status: "published" }] }])).toEqual({ total: 4, aprobadas: 1, cambios: 1, corregidas: 1, faltan: 1 });
  });
  it("aprobarla después quita su propia corrección, nunca la del cliente; una copia no hereda la revisión", () => {
    const no = conRevisionDeAgencia(base, { estado: "cambios", texto: "x", ahora: T });
    expect(conRevisionDeAgencia(no, { estado: "aprobado", ahora: T })).toMatchObject({ status: "pending" });
    const delCliente = { ...base, status: "rejected", cambiosPedidos: "Otra foto", cambiosAt: T };
    expect(conRevisionDeAgencia(delCliente, { estado: "aprobado", ahora: T })).toMatchObject({ status: "rejected", cambiosPedidos: "Otra foto" });
    expect(copiaDePublicacion(no)).not.toHaveProperty("revisionAgencia");
  });
});
