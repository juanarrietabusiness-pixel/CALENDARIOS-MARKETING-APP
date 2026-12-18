// ============================================================
// La PLATAFORMA: todas las empresas, vistas por quien la lleva (Fase 1)
//
// docs/propuesta-calendario-para-empresas.md · migraciones/d1/0089_plataforma.sql
//
// El CUARTO módulo que habla con D1 (tests/despliegue/acceso.test.js lo declara). No cabe en los otros tres porque
// cruza espacios a propósito: la capa de acceso (acceso.js) existe para que eso NO pase, y meterle una puerta trasera
// sería la forma más fácil de que un día pasara sin querer. Aquí, en cambio, todo es así a la vista:
//
//   · sólo lo llama worker/rutas/plataforma.js, y sólo para quien está en plataforma_duenos;
//   · de los otros espacios sólo LEE (personas, clientes, calendarios, gasto, conexiones): no escribe ni una fila suya;
//   · cada vez que se abre el detalle de otro espacio queda en plataforma_registro;
//   · lo único que escribe son sus propias tablas (altas y registro) y, al aceptar un alta, la cuenta nueva —por
//     sesion.js, que es quien crea cuentas—.
//
// El espacio de la agencia sigue siendo el de siempre: quien lleva la plataforma entra en él como antes, y esto es
// otra pantalla aparte (/plataforma) que no mezcla nada con su panel.
// ============================================================

import { sha256, testigo, uuid, ahora, enHoras } from "./ids.js";
import { crearCuentaConEspacio, HORAS_INVITACION } from "./sesion.js";

/** Cuántos días mide el gasto de la lista. */
export const DIAS_GASTO = 30;

const desde = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
const numero = (v) => Number(v ?? 0) || 0;

/** Si esa persona lleva la plataforma. */
export async function esDuenoPlataforma(db, userId) {
  if (!userId) return false;
  const f = await db.prepare("select 1 as si from plataforma_duenos where user_id = ?").bind(String(userId)).first();
  return Boolean(f);
}

/** Deja el rastro de algo que hizo quien lleva la plataforma. */
export async function registrar(db, userId, accion, espacioId = null, detalle = "") {
  await db
    .prepare("insert into plataforma_registro (id, user_id, accion, espacio_id, detalle, created_at) values (?,?,?,?,?,?)")
    .bind(uuid(), userId, String(accion).slice(0, 40), espacioId, String(detalle ?? "").slice(0, 300), ahora())
    .run();
}

/** El rastro, lo último primero. */
export async function listarRegistro(db, limite = 100) {
  const { results } = await db
    .prepare(
      `select r.id, r.accion, r.espacio_id, r.detalle, r.created_at, m.nombre as quien,
              (select empresa from plataforma_altas a where a.espacio_id = r.espacio_id order by a.created_at desc limit 1) as empresa,
              (select nombre from memberships where user_id = r.espacio_id) as fundador
         from plataforma_registro r
         left join memberships m on m.user_id = r.user_id
        order by r.created_at desc limit ?`,
    )
    .bind(Math.min(Math.max(Number(limite) || 100, 1), 500))
    .all();
  return results.map((f) => ({
    id: f.id, accion: f.accion, espacioId: f.espacio_id, detalle: f.detalle, fecha: f.created_at,
    quien: f.quien || "", empresa: f.empresa || f.fundador || "",
  }));
}

/**
 * Todos los espacios, uno por fila: quién lo fundó, cuántas personas y clientes, el gasto de IA de los últimos 30 días
 * y la última vez que se guardó un mes. Una sola consulta (el tope del cron no aplica aquí, pero tampoco hace falta más).
 */
export async function listarEspacios(db) {
  const { results } = await db
    .prepare(
      `select e.owner_id as id, count(*) as personas,
              (select nombre from memberships where user_id = e.owner_id) as fundador,
              (select email from users where id = e.owner_id) as correo,
              min(e.created_at) as desde,
              (select count(*) from clients c where c.owner_id = e.owner_id) as clientes,
              (select count(*) from calendars k where k.owner_id = e.owner_id) as calendarios,
              (select coalesce(sum(g.costo_usd), 0) from consumo_ia g where g.owner_id = e.owner_id and g.created_at >= ?) as gasto,
              (select max(k.updated_at) from calendars k where k.owner_id = e.owner_id) as actividad,
              (select empresa from plataforma_altas a where a.espacio_id = e.owner_id order by a.created_at desc limit 1) as empresa,
              exists (select 1 from plataforma_duenos p where p.user_id = e.owner_id) as agencia
         from memberships e
        group by e.owner_id
        order by min(e.created_at) asc`,
    )
    .bind(desde(DIAS_GASTO))
    .all();
  return results.map((f) => ({
    id: f.id,
    empresa: f.empresa || "",
    fundador: f.fundador || "",
    correo: f.correo || "",
    desde: f.desde,
    personas: numero(f.personas),
    clientes: numero(f.clientes),
    calendarios: numero(f.calendarios),
    gasto: Math.round(numero(f.gasto) * 100) / 100,
    actividad: f.actividad || null,
    // El espacio de quien lleva la plataforma: la agencia de siempre.
    agencia: f.agencia === 1 || f.agencia === true,
  }));
}

/**
 * El detalle de un espacio, SÓLO LECTURA: sus personas, sus clientes (con cuántos meses tienen), su gasto por mes y
 * qué redes tiene conectadas. Nada de textos, imágenes ni tokens: lo justo para saber cómo va esa empresa.
 * → null si el espacio no existe.
 */
export async function detalleEspacio(db, espacioId) {
  const id = String(espacioId ?? "");
  const base = (await listarEspacios(db)).find((e) => e.id === id);
  if (!base) return null;
  const [personas, clientes, gasto, redes, meta] = await Promise.all([
    db.prepare(
      `select m.nombre, m.rol, m.solo_lectura, u.email, m.created_at
         from memberships m join users u on u.id = m.user_id
        where m.owner_id = ? order by m.created_at asc`,
    ).bind(id).all(),
    db.prepare(
      `select c.id, c.name, c.industry, c.instagram, c.created_at,
              (select count(*) from calendars k where k.client_id = c.id and k.owner_id = c.owner_id) as meses
         from clients c where c.owner_id = ? order by c.name collate nocase asc`,
    ).bind(id).all(),
    db.prepare(
      `select substr(created_at, 1, 7) as mes, round(sum(costo_usd), 2) as usd, count(*) as llamadas
         from consumo_ia where owner_id = ? and created_at >= ?
        group by mes order by mes asc`,
    ).bind(id, desde(185)).all(),
    db.prepare("select red, count(*) as n from cuentas_sociales where owner_id = ? group by red").bind(id).all(),
    db.prepare("select count(*) as n from integracion_meta where owner_id = ?").bind(id).first(),
  ]);
  return {
    ...base,
    personas: personas.results.map((p) => ({
      nombre: p.nombre || "", rol: p.rol, soloLectura: p.solo_lectura === 1, correo: p.email, desde: p.created_at,
    })),
    clientes: clientes.results.map((c) => ({
      id: c.id, nombre: c.name, rubro: c.industry || "", instagram: c.instagram || "", desde: c.created_at, meses: numero(c.meses),
    })),
    gastoPorMes: gasto.results.map((g) => ({ mes: g.mes, usd: numero(g.usd), llamadas: numero(g.llamadas) })),
    redes: Object.fromEntries(redes.results.map((r) => [r.red, numero(r.n)])),
    metaConectado: numero(meta?.n) > 0,
  };
}

// ------------------------------------------------------------
// Altas: el enlace con el que un emprendedor crea su cuenta y su espacio
// ------------------------------------------------------------

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Una alta nueva. → { id, testigo, expira }. El testigo sólo sale aquí: en D1 queda su huella. */
export async function crearAlta(db, { empresa, email = "", creadaPor }) {
  const nombre = String(empresa ?? "").trim().slice(0, 80);
  if (!nombre) throw new Error("Falta el nombre de la empresa.");
  const correo = String(email ?? "").trim().toLowerCase();
  if (correo && !CORREO.test(correo)) throw new Error("Ese correo no es válido.");
  if (correo) {
    const ya = await db.prepare("select id from users where email = ?").bind(correo).first();
    if (ya) throw new Error("Ya hay una cuenta con ese correo.");
  }
  const id = uuid();
  const bruto = testigo(24);
  const expira = enHoras(HORAS_INVITACION);
  await db
    .prepare("insert into plataforma_altas (id, token_hash, empresa, email, creada_por, expires_at, created_at) values (?,?,?,?,?,?,?)")
    .bind(id, await sha256(bruto), nombre, correo, creadaPor, expira, ahora())
    .run();
  await registrar(db, creadaPor, "alta-creada", null, nombre);
  return { id, testigo: bruto, expira };
}

/** Las altas, lo último primero (las pendientes, las aceptadas y las vencidas). */
export async function listarAltas(db) {
  const { results } = await db
    .prepare("select id, empresa, email, expires_at, aceptada_at, espacio_id, created_at from plataforma_altas order by created_at desc limit 100")
    .all();
  const t = ahora();
  return results.map((a) => ({
    id: a.id, empresa: a.empresa, email: a.email, creada: a.created_at, expira: a.expires_at,
    aceptada: a.aceptada_at || null, espacioId: a.espacio_id || null,
    estado: a.aceptada_at ? "aceptada" : a.expires_at <= t ? "vencida" : "pendiente",
  }));
}

/** Quitar un alta que nadie ha usado. → si había una. */
export async function cancelarAlta(db, id, userId) {
  const r = await db.prepare("delete from plataforma_altas where id = ? and aceptada_at is null").bind(String(id ?? "")).run();
  const borrada = (r?.meta?.changes ?? 0) > 0;
  if (borrada) await registrar(db, userId, "alta-cancelada", null, String(id));
  return borrada;
}

/** El alta por su testigo, sin sesión (la pantalla del enlace). → null si no es un alta. */
export async function altaPorTestigo(db, bruto) {
  if (!bruto) return null;
  const f = await db
    .prepare(
      `select a.id, a.empresa, a.email, a.creada_por, a.expires_at, a.aceptada_at, m.nombre as invita
         from plataforma_altas a left join memberships m on m.user_id = a.creada_por
        where a.token_hash = ?`,
    )
    .bind(await sha256(String(bruto)))
    .first();
  if (!f) return null;
  return {
    id: f.id, empresa: f.empresa, email: f.email, creadaPor: f.creada_por, invita: f.invita || "Juancito Ads",
    caducada: f.expires_at <= ahora(), aceptada: Boolean(f.aceptada_at),
  };
}

/**
 * Acepta el alta: la persona crea su cuenta y nace SU espacio. El alta se GASTA antes de crear la cuenta (con
 * `aceptada_at is null` como condición): dos pestañas con el mismo enlace no fundan dos espacios. Si crear la cuenta
 * falla (correo repetido, contraseña corta), el alta vuelve a quedar libre.
 */
export async function aceptarAlta(db, bruto, { email, contrasena, nombre, userAgent = "" }) {
  const alta = await altaPorTestigo(db, bruto);
  if (!alta) throw new Error("Ese enlace no existe.");
  if (alta.aceptada) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");
  if (alta.caducada) throw new Error("Ese enlace ha caducado. Pide uno nuevo.");

  const t = ahora();
  const r = await db.prepare("update plataforma_altas set aceptada_at = ? where id = ? and aceptada_at is null").bind(t, alta.id).run();
  if ((r?.meta?.changes ?? 0) === 0) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");

  let sesion;
  try {
    sesion = await crearCuentaConEspacio(db, { email: email ?? alta.email, contrasena, nombre, userAgent });
  } catch (e) {
    await db.prepare("update plataforma_altas set aceptada_at = null where id = ? and aceptada_at = ?").bind(alta.id, t).run();
    throw e;
  }
  await db.prepare("update plataforma_altas set espacio_id = ? where id = ?").bind(sesion.usuario.ownerId, alta.id).run();
  await registrar(db, alta.creadaPor, "alta-aceptada", sesion.usuario.ownerId, alta.empresa);
  return { ...sesion, empresa: alta.empresa };
}
