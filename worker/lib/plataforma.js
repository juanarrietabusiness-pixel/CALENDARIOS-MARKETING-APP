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
import { mesActual } from "./configIA.js";

/** Cuántos días mide el gasto de la lista. */
export const DIAS_GASTO = 30;

/** Los créditos de IA al mes con los que nace una empresa si el alta no dice otros (Fase 2; los decide Juan). */
export const CREDITO_POR_DEFECTO = 10;
/** El techo de lo que se puede poner de una vez: un cero de más no debe abrir la llave. */
export const CREDITO_MAXIMO = 1000;

/** Un importe en US$ válido (> 0 y hasta el techo), redondeado a centavos. Lanza con un mensaje para la pantalla. */
function importe(v, que = "Los créditos") {
  const n = Number(String(v ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${que} tienen que ser un número mayor que 0.`);
  if (n > CREDITO_MAXIMO) throw new Error(`${que} no pueden pasar de ${CREDITO_MAXIMO} $ de una vez.`);
  return Math.round(n * 100) / 100;
}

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
              (select coalesce(sum(g.costo_usd), 0) from consumo_ia g where g.owner_id = e.owner_id and g.mes = ?) as gasto_mes,
              (select credito_usd from plataforma_planes pl where pl.owner_id = e.owner_id) as credito,
              (select case when extra_mes = ? then extra_usd else 0 end from plataforma_planes pl where pl.owner_id = e.owner_id) as extra,
              (select max(k.updated_at) from calendars k where k.owner_id = e.owner_id) as actividad,
              (select empresa from plataforma_altas a where a.espacio_id = e.owner_id order by a.created_at desc limit 1) as empresa,
              exists (select 1 from plataforma_duenos p where p.user_id = e.owner_id) as agencia
         from memberships e
        group by e.owner_id
        order by min(e.created_at) asc`,
    )
    .bind(desde(DIAS_GASTO), mesActual(), mesActual())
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
    gastoMes: Math.round(numero(f.gasto_mes) * 100) / 100,
    // Los créditos de IA del mes (0090): null si no tiene plan (la agencia).
    plan: f.credito == null ? null : {
      credito: numero(f.credito), extra: numero(f.extra), limite: Math.round((numero(f.credito) + numero(f.extra)) * 100) / 100,
    },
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
export async function crearAlta(db, { empresa, email = "", credito = CREDITO_POR_DEFECTO, creadaPor }) {
  const nombre = String(empresa ?? "").trim().slice(0, 80);
  if (!nombre) throw new Error("Falta el nombre de la empresa.");
  const correo = String(email ?? "").trim().toLowerCase();
  if (correo && !CORREO.test(correo)) throw new Error("Ese correo no es válido.");
  const creditos = importe(credito ?? CREDITO_POR_DEFECTO, "Los créditos de IA");
  if (correo) {
    const ya = await db.prepare("select id from users where email = ?").bind(correo).first();
    if (ya) throw new Error("Ya hay una cuenta con ese correo.");
  }
  const id = uuid();
  const bruto = testigo(24);
  const expira = enHoras(HORAS_INVITACION);
  await db
    .prepare("insert into plataforma_altas (id, token_hash, empresa, email, credito_usd, creada_por, expires_at, created_at) values (?,?,?,?,?,?,?,?)")
    .bind(id, await sha256(bruto), nombre, correo, creditos, creadaPor, expira, ahora())
    .run();
  await registrar(db, creadaPor, "alta-creada", null, `${nombre} · ${creditos} $ al mes`);
  return { id, testigo: bruto, expira };
}

/** Las altas, lo último primero (las pendientes, las aceptadas y las vencidas). */
export async function listarAltas(db) {
  const { results } = await db
    .prepare("select id, empresa, email, credito_usd, expires_at, aceptada_at, espacio_id, created_at from plataforma_altas order by created_at desc limit 100")
    .all();
  const t = ahora();
  return results.map((a) => ({
    id: a.id, empresa: a.empresa, email: a.email, creada: a.created_at, expira: a.expires_at,
    aceptada: a.aceptada_at || null, espacioId: a.espacio_id || null, credito: numero(a.credito_usd),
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
      `select a.id, a.empresa, a.email, a.credito_usd, a.creada_por, a.expires_at, a.aceptada_at, m.nombre as invita
         from plataforma_altas a left join memberships m on m.user_id = a.creada_por
        where a.token_hash = ?`,
    )
    .bind(await sha256(String(bruto)))
    .first();
  if (!f) return null;
  return {
    id: f.id, empresa: f.empresa, email: f.email, credito: numero(f.credito_usd), creadaPor: f.creada_por, invita: f.invita || "Juancito Ads",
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
  // Toda empresa nace con su plan: sin él, su IA no tendría más tope que el que ella misma se pusiera. Un alta de antes
  // de 0090 (sin créditos) toma los de por defecto.
  await guardarPlan(db, sesion.usuario.ownerId, alta.credito > 0 ? alta.credito : CREDITO_POR_DEFECTO, alta.creadaPor);
  await registrar(db, alta.creadaPor, "alta-aceptada", sesion.usuario.ownerId, alta.empresa);
  return { ...sesion, empresa: alta.empresa };
}

// ------------------------------------------------------------
// Créditos de IA (Fase 2, migraciones/d1/0090_plataforma_creditos.sql)
// ------------------------------------------------------------

async function guardarPlan(db, espacioId, credito, userId) {
  const t = ahora();
  await db
    .prepare(
      `insert into plataforma_planes (id, owner_id, credito_usd, updated_by, created_at, updated_at) values (?,?,?,?,?,?)
       on conflict(id) do update set credito_usd = excluded.credito_usd, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(espacioId, espacioId, credito, userId, t, t)
    .run();
}

/**
 * El espacio al que se le puede poner plan: existe y NO es el de quien lleva la plataforma (la agencia queda como
 * siempre, sin tope de la plataforma). → su nombre para el registro. Lanza si no se puede.
 */
async function espacioConPlan(db, espacioId) {
  const id = String(espacioId ?? "");
  const f = await db
    .prepare(
      `select (select nombre from memberships where user_id = ?) as fundador,
              exists (select 1 from memberships where owner_id = ?) as existe,
              exists (select 1 from plataforma_duenos where user_id = ?) as agencia,
              (select empresa from plataforma_altas where espacio_id = ? order by created_at desc limit 1) as empresa`,
    )
    .bind(id, id, id, id)
    .first();
  if (!f?.existe) throw new Error("Ese espacio no existe.");
  if (f.agencia) throw new Error("Tu agencia no lleva créditos de la plataforma: su presupuesto es el de Ajustes → IA.");
  return f.empresa || f.fundador || "";
}

/** Los créditos de IA al mes de una empresa. → el plan como lo ve la pantalla. */
export async function fijarCredito(db, espacioId, credito, userId) {
  const nombre = await espacioConPlan(db, espacioId);
  const n = importe(credito, "Los créditos de IA");
  await guardarPlan(db, String(espacioId), n, userId);
  await registrar(db, userId, "creditos", String(espacioId), `${nombre} · ${n} $ al mes`);
  return planDe(db, String(espacioId));
}

/** Una recarga: créditos de más SÓLO para el mes en curso. → el plan como lo ve la pantalla. */
export async function recargar(db, espacioId, usd, userId) {
  const nombre = await espacioConPlan(db, espacioId);
  const n = importe(usd, "La recarga");
  const id = String(espacioId);
  const mes = mesActual();
  // Sin plan todavía (un espacio de antes), la recarga se lo crea con 0 al mes: lo que se recarga es lo que tiene.
  const t = ahora();
  await db
    .prepare(
      `insert into plataforma_planes (id, owner_id, credito_usd, extra_usd, extra_mes, updated_by, created_at, updated_at)
       values (?,?,0,?,?,?,?,?)
       on conflict(id) do update set
         extra_usd = case when plataforma_planes.extra_mes = excluded.extra_mes then plataforma_planes.extra_usd + excluded.extra_usd else excluded.extra_usd end,
         extra_mes = excluded.extra_mes, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(id, id, n, mes, userId, t, t)
    .run();
  await registrar(db, userId, "recarga", id, `${nombre} · ${n} $ para ${mes}`);
  return planDe(db, id);
}

async function planDe(db, espacioId) {
  const f = await db.prepare("select credito_usd, extra_usd, extra_mes from plataforma_planes where id = ?").bind(espacioId).first();
  if (!f) return null;
  const extra = f.extra_mes === mesActual() ? numero(f.extra_usd) : 0;
  return { credito: numero(f.credito_usd), extra, limite: Math.round((numero(f.credito_usd) + extra) * 100) / 100 };
}
