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
//   · de los otros espacios sólo LEE (personas, clientes, calendarios, gasto, conexiones): no escribe ni una fila suya,
//     salvo las redes que el portafolio de la agencia le da a una empresa (Fase 3), y esas con la capa de acceso DE
//     ESE espacio (`crearAcceso(db, empresa)`), nunca con una consulta a mano;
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
import { crearAcceso } from "./acceso.js";
import { FUNCIONES_PLAN, limpiarApagadas, hayApagadas } from "../../src/lib/funcionesPlataforma.js";
import { modeloPorId } from "../../src/lib/estudioCatalogo.js";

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
              (select f.apagadas from plataforma_funciones f where f.owner_id = e.owner_id) as fun_apagadas,
              (select f.modelos from plataforma_funciones f where f.owner_id = e.owner_id) as fun_modelos,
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
    // Lo que tiene apagado (0092): { funciones, modelos }, vacías si lo tiene todo.
    apagadas: limpiarApagadas(f.fun_apagadas, f.fun_modelos),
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
  // Nace con el MÉTODO de la agencia: lo que Juan guardó aparte del código (estructuras de guion, reglas de campañas…).
  // Si falla, el alta sigue: se repite desde /plataforma («Copiar mi método»).
  const agencia = await db.prepare("select owner_id from memberships where user_id = ?").bind(alta.creadaPor).first().catch(() => null);
  if (agencia?.owner_id) {
    await copiarMetodo(db, { agenciaId: agencia.owner_id, espacioId: sesion.usuario.ownerId, userId: alta.creadaPor })
      .catch((e) => console.error("plataforma: no se copió el método al alta", e));
  }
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

// ------------------------------------------------------------
// El MÉTODO de la agencia en cada empresa
//
// Casi todo el método vive en el CÓDIGO (manual_de_pieza, ficha_de_textos, el motor de textos, las recetas de la casa,
// el manual de diseño y del editor de base, el plan de campañas): eso lo tiene cualquier espacio desde el primer día.
// Lo que la agencia guarda APARTE, en sus filas, es lo que se copia: sus estructuras de guion, sus recetas cambiadas,
// sus plantillas del plan semanal, la última versión de su manual del editor y su manual de campañas (las reglas, el
// de diseño). Se copia como algo SUYO de la empresa: lo que ella cambie después no toca a la agencia, ni al revés.
// Nunca pisa: sólo añade lo que la empresa no tiene. El cerebro, la marca y los clientes NO se copian: son de cada uno.
// ------------------------------------------------------------

const leerObjeto = (t) => { try { const o = typeof t === "string" ? JSON.parse(t) : t; return o && typeof o === "object" ? o : {}; } catch { return {}; } };

/** Copia a una empresa lo que le falte del método guardado de la agencia. → { estructuras, recetas, plantillas, editor, campanas } */
export async function copiarMetodo(db, { agenciaId, espacioId, userId, registrarlo = false }) {
  if (!agenciaId || !espacioId || agenciaId === espacioId) throw new Error("A tu agencia no se le copia su propio método.");
  const de = crearAcceso(db, agenciaId);
  const a = crearAcceso(db, espacioId);
  const t = ahora();
  const hecho = { estructuras: 0, recetas: 0, plantillas: 0, editor: 0, campanas: 0 };

  // Las estructuras de guion, por su nombre: una que la empresa ya tenga con ese nombre no se repite.
  const tiene = new Set((await a.leer("formulas_ugc", {})).map((f) => String(leerObjeto(f.datos).nombre ?? "").trim().toLowerCase()));
  for (const f of await de.leer("formulas_ugc", {})) {
    const nombre = String(leerObjeto(f.datos).nombre ?? "").trim().toLowerCase();
    if (nombre && tiene.has(nombre)) continue;
    await a.insertar("formulas_ugc", { id: uuid(), datos: f.datos, creada_por: userId ?? null, created_at: t, updated_at: t });
    tiene.add(nombre);
    hecho.estructuras += 1;
  }
  // Las recetas cambiadas y las plantillas del plan, por su id (una por espacio: índice único).
  for (const [tabla, clave, cuenta] of [["recetas", "receta_id", "recetas"], ["plantillas_plan", "plantilla_id", "plantillas"]]) {
    for (const f of await de.leer(tabla, {})) {
      if (await a.leerUno(tabla, { [clave]: f[clave] })) continue;
      await a.insertar(tabla, { id: uuid(), [clave]: f[clave], datos: f.datos, creado_por: userId ?? null, created_at: t, updated_at: t });
      hecho[cuenta] += 1;
    }
  }
  // El manual del editor: la última versión de la agencia, como la primera de la empresa (si no tiene ninguna).
  if (!(await a.leer("manual_editor_versiones", {}, "version desc", 1)).length) {
    const [ultima] = await de.leer("manual_editor_versiones", {}, "version desc", 1);
    if (ultima) {
      await a.insertar("manual_editor_versiones", {
        id: uuid(), version: 1, partes: ultima.partes, bases: ultima.bases, motivo: "El manual de la agencia, al empezar.",
        por: userId ?? null, por_nombre: "Juancito Ads", created_at: t,
      });
      hecho.editor = 1;
    }
  }
  // El manual de campañas (con el de diseño dentro), si la empresa no tiene el suyo.
  const manual = leerObjeto((await de.leerUno("ajustes_espacio", { id: agenciaId }))?.manual_campanas);
  const suyo = await a.leerUno("ajustes_espacio", { id: espacioId });
  if (Object.keys(manual).length && !Object.keys(leerObjeto(suyo?.manual_campanas)).length) {
    if (suyo) await a.actualizar("ajustes_espacio", { id: espacioId }, { manual_campanas: JSON.stringify(manual) });
    else await a.insertar("ajustes_espacio", { id: espacioId, manual_campanas: JSON.stringify(manual) });
    hecho.campanas = 1;
  }
  const total = Object.values(hecho).reduce((x, y) => x + y, 0);
  if (registrarlo || total) {
    const partes = [
      hecho.estructuras && `${hecho.estructuras} estructura${hecho.estructuras === 1 ? "" : "s"} de guion`,
      hecho.recetas && `${hecho.recetas} receta${hecho.recetas === 1 ? "" : "s"}`,
      hecho.plantillas && `${hecho.plantillas} plantilla${hecho.plantillas === 1 ? "" : "s"} del plan`,
      hecho.editor && "el manual del editor", hecho.campanas && "el manual de campañas",
    ].filter(Boolean);
    await registrar(db, userId, "metodo", espacioId, partes.length ? partes.join(", ") : "Ya lo tenía todo");
  }
  return hecho;
}

/** «Copiar mi método» de /plataforma: a una empresa (nunca a la agencia). */
export async function copiarMetodoA(db, { agenciaId, espacioId, userId }) {
  const nombre = await espacioDeEmpresa(db, espacioId, "A tu agencia no se le copia su propio método.");
  return { empresa: nombre, ...(await copiarMetodo(db, { agenciaId, espacioId: String(espacioId), userId, registrarlo: true })) };
}

// ------------------------------------------------------------
// El TOKEN DE GITHUB del servidor es de la agencia: con él se leen sus repositorios privados (el cerebro de sus clientes,
// el ADN). Una empresa que pusiera en su ficha la dirección de un repositorio de la agencia lo importaría entero. Así
// que sólo lo lleva el espacio de quien lleva la plataforma; los demás leen repositorios PÚBLICOS. En una base sin
// dueños de la plataforma (local, pruebas de antes) todo sigue como estaba.
// ------------------------------------------------------------

/**
 * El nombre de la EMPRESA de un espacio dado de alta por la plataforma, o null si es la agencia (o un espacio de antes
 * de las altas): lo usan las instrucciones de su Claude (worker/rutas/mcp.js).
 */
export async function empresaDelEspacio(db, ownerId) {
  const f = await db
    .prepare(
      `select (select empresa from plataforma_altas where espacio_id = ? order by created_at desc limit 1) as empresa,
              exists (select 1 from plataforma_duenos where user_id = ?) as agencia`,
    )
    .bind(String(ownerId ?? ""), String(ownerId ?? ""))
    .first()
    .catch(() => null);
  return f && !f.agencia && f.empresa ? String(f.empresa) : null;
}

/** El `env` con el que este espacio habla con GitHub: sin `GITHUB_TOKEN` si no es el de la plataforma. */
export async function envDeGithub(env, ownerId) {
  if (!env?.GITHUB_TOKEN || !env.DB) return env;
  const f = await env.DB
    .prepare("select exists (select 1 from plataforma_duenos where user_id = ?) as suyo, exists (select 1 from plataforma_duenos) as hay")
    .bind(String(ownerId ?? ""))
    .first()
    .catch(() => null);
  if (!f || !f.hay || f.suyo) return env;
  return { ...env, GITHUB_TOKEN: "" };
}

// ------------------------------------------------------------
// Las FUNCIONES y los MOTORES de cada empresa (0092): qué se le apaga. La lista y las reglas, en
// src/lib/funcionesPlataforma.js; quién se niega, en worker/lib/configIA.js (`puertaDeFuncion`), worker/index.js (las
// áreas enteras), worker/rutas/mcp.js (las herramientas) y la sesión (lo que esconde la pantalla).
// ------------------------------------------------------------

/** Lo que tiene apagado una empresa → { funciones, modelos }. */
export async function funcionesDe(db, espacioId) {
  const f = await db.prepare("select apagadas, modelos from plataforma_funciones where id = ?").bind(String(espacioId ?? "")).first();
  return limpiarApagadas(f?.apagadas, f?.modelos);
}

/**
 * Deja apagadas en una empresa justo esas funciones y esos modelos del Estudio (lo que no venga, encendido). Sin nada
 * apagado, se borra su fila: vuelve a tenerlo todo. A la agencia no se le apaga nada. → lo que queda apagado.
 */
export async function fijarFunciones(db, espacioId, { funciones = [], modelos = [] } = {}, userId) {
  const nombre = await espacioDeEmpresa(db, espacioId, "A tu agencia no se le apaga nada: lo tiene todo.");
  const id = String(espacioId);
  if (!Array.isArray(funciones) || !Array.isArray(modelos)) throw new Error("Faltan las listas de funciones y de modelos.");
  const desconocido = modelos.map(String).find((m) => !modeloPorId(m));
  if (desconocido) throw new Error(`El modelo «${desconocido.slice(0, 60)}» no está en el catálogo del Estudio.`);
  const limpias = limpiarApagadas(funciones, modelos);
  const t = ahora();
  if (hayApagadas(limpias)) {
    await db
      .prepare(
        `insert into plataforma_funciones (id, owner_id, apagadas, modelos, updated_by, created_at, updated_at) values (?,?,?,?,?,?,?)
         on conflict(id) do update set apagadas = excluded.apagadas, modelos = excluded.modelos,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      )
      .bind(id, id, JSON.stringify(limpias.funciones), JSON.stringify(limpias.modelos), userId, t, t)
      .run();
  } else {
    await db.prepare("delete from plataforma_funciones where id = ?").bind(id).run();
  }
  const nombres = limpias.funciones.map((f) => FUNCIONES_PLAN.find((x) => x.id === f)?.nombre ?? f);
  const detalle = hayApagadas(limpias)
    ? `Apagado: ${[...nombres, limpias.modelos.length ? `${limpias.modelos.length} modelo${limpias.modelos.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")}`
    : "Todo encendido";
  await registrar(db, userId, "funciones", id, `${nombre} · ${detalle}`);
  return limpias;
}

async function planDe(db, espacioId) {
  const f = await db.prepare("select credito_usd, extra_usd, extra_mes from plataforma_planes where id = ?").bind(espacioId).first();
  if (!f) return null;
  const extra = f.extra_mes === mesActual() ? numero(f.extra_usd) : 0;
  return { credito: numero(f.credito_usd), extra, limite: Math.round((numero(f.credito_usd) + extra) * 100) / 100 };
}

// ------------------------------------------------------------
// Las redes de cada empresa por el PORTAFOLIO de la agencia (Fase 3, migraciones/d1/0091_plataforma_portafolio.sql)
//
// El emprendedor añade el portafolio de la agencia como socio en Meta y le comparte su página, su Instagram y su
// cuenta publicitaria. La agencia ya las ve con SU conexión (Ajustes → Integraciones → «Actualizar cuentas», y en
// Anuncios, «Releer cuentas»), y aquí quien lleva la plataforma escoge cuáles van a cada empresa. Llegan como COPIAS
// escritas con la capa de acceso DE ESA EMPRESA: en la agencia no se mueve ni se borra nada, y una cuenta va a una sola
// empresa (dos emprendedores no comparten una página por un clic de más).
//
// La empresa queda con una conexión DELEGADA (`integracion_meta.delegada_de`): sin token de persona en su fila. Lo que
// necesita el de la persona lo pide `conexionEfectiva` en el momento; lo que lista todo lo que ve ese token, se niega.
// ------------------------------------------------------------

/** Lo que contesta un espacio con la conexión DELEGADA cuando pide releer sus cuentas de Meta (/me/accounts, /me/adaccounts). */
export const DELEGADA = "Las cuentas de Meta de esta empresa las asigna la agencia desde su portafolio: pídeselas a ella.";

/** Cuántas páginas/Instagram y cuentas publicitarias se pueden asignar de una vez a una empresa. */
export const PORTAFOLIO_MAXIMO = 30;

const leerDatos = (t) => { try { return JSON.parse(t ?? "{}") ?? {}; } catch { return {}; } };
/** Una página de Facebook o un Instagram de la conexión de Meta (no los de PostPeer, que no tienen token de página). */
const esDeMeta = (c) => (c.red === "facebook" || c.red === "instagram") && leerDatos(c.datos).via !== "postpeer" && Boolean(c.token_cifrado);
/** La copia que el portafolio dejó en el espacio de una empresa. */
const esCopia = (c) => (c.red === "facebook" || c.red === "instagram") && Boolean(leerDatos(c.datos).portafolio);
const claveRed = (c) => `${c.red}:${c.externo_id}`;

/**
 * La conexión de Meta que vale para un espacio: la suya, o —si es delegada— la de la agencia, para que los anuncios y
 * la biblioteca usen el token de la persona que conectó allí. Sólo si `delegada_de` es de verdad el espacio de quien
 * lleva la plataforma y su conexión es propia (no otra delegada). → la fila con el token y los permisos de la agencia, o
 * null si la agencia ya no tiene Meta conectado.
 */
export async function conexionEfectiva(db, fila) {
  if (!fila?.delegada_de) return fila ?? null;
  const agencia = await db
    .prepare(
      `select m.token_cifrado, m.permisos, m.expira from integracion_meta m
        where m.id = ? and m.owner_id = ? and m.delegada_de is null
          and exists (select 1 from plataforma_duenos p join memberships s on s.user_id = p.user_id where s.owner_id = m.owner_id)`,
    )
    .bind(String(fila.delegada_de), String(fila.delegada_de))
    .first();
  if (!agencia?.token_cifrado) return null;
  return { ...fila, token_cifrado: agencia.token_cifrado, permisos: agencia.permisos, expira: agencia.expira };
}

/** El espacio de una EMPRESA (existe y no es el de quien lleva la plataforma). → su nombre. Lanza si no lo es. */
async function espacioDeEmpresa(db, espacioId, siEsLaAgencia) {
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
  if (f.agencia) throw new Error(siEsLaAgencia);
  return f.empresa || f.fundador || "";
}

/** Lo que ya está copiado en OTRAS empresas desde esta agencia: «red:externo» y «act_…» → el nombre de la empresa. */
async function asignadasEnOtras(db, agenciaId, espacioId) {
  const nombre = `coalesce((select empresa from plataforma_altas a where a.espacio_id = m.owner_id order by a.created_at desc limit 1),
                           (select nombre from memberships where user_id = m.owner_id), '')`;
  const [redes, anuncios] = await Promise.all([
    db.prepare(
      `select s.red, s.externo_id, ${nombre} as empresa from cuentas_sociales s
         join integracion_meta m on m.owner_id = s.owner_id and m.delegada_de = ?
        where s.owner_id <> ? and s.red in ('facebook', 'instagram') and json_extract(s.datos, '$.portafolio') is not null`,
    ).bind(agenciaId, espacioId).all(),
    db.prepare(
      `select c.externo_id, ${nombre} as empresa from cuentas_anuncios c
         join integracion_meta m on m.owner_id = c.owner_id and m.delegada_de = ?
        where c.owner_id <> ?`,
    ).bind(agenciaId, espacioId).all(),
  ]);
  const mapa = new Map();
  for (const r of redes.results ?? []) mapa.set(`${r.red}:${r.externo_id}`, r.empresa || "otra empresa");
  for (const r of anuncios.results ?? []) mapa.set(r.externo_id, r.empresa || "otra empresa");
  return mapa;
}

/**
 * Para la pantalla de una empresa en /plataforma: todo lo que ve la conexión de Meta de la agencia (páginas, Instagram
 * y cuentas publicitarias), cuáles están en esta empresa y cuáles en otra. Nada de tokens.
 */
export async function portafolio(env, { agenciaId, espacioId }) {
  const db = env.DB;
  await espacioDeEmpresa(db, espacioId, "Tu agencia ya tiene sus redes: esto es para dar las de una empresa.");
  const agencia = crearAcceso(db, agenciaId);
  const empresa = crearAcceso(db, String(espacioId));
  const [metaAgencia, metaEmpresa, propias, anunciosAgencia, copias, anunciosEmpresa, otras, clientes] = await Promise.all([
    agencia.leerUno("integracion_meta", { id: agenciaId }),
    empresa.leerUno("integracion_meta", { id: String(espacioId) }),
    agencia.leer("cuentas_sociales", {}, "red asc, nombre asc"),
    agencia.leer("cuentas_anuncios", {}, "nombre asc"),
    empresa.leer("cuentas_sociales", {}, "red asc, nombre asc"),
    empresa.leer("cuentas_anuncios", {}, "nombre asc"),
    asignadasEnOtras(db, agenciaId, String(espacioId)),
    agencia.leerColumnas("clients", ["id", "name"]),
  ]);
  // El cliente de la AGENCIA al que va cada una: para no darle a una empresa la página de un cliente propio sin querer.
  const cliente = new Map(clientes.map((c) => [c.id, c.name]));
  const delegada = Boolean(metaEmpresa?.delegada_de);
  const enEmpresa = new Set(copias.filter(esCopia).map(claveRed));
  const anunciosEn = new Set(delegada ? anunciosEmpresa.map((c) => c.externo_id) : []);
  return {
    // La agencia tiene Meta conectado por sí misma (sin eso no hay nada que dar).
    conectada: Boolean(metaAgencia && !metaAgencia.delegada_de),
    // La empresa conectó su PROPIO Meta: sus cuentas las lleva ella y aquí no se tocan.
    propia: Boolean(metaEmpresa && !metaEmpresa.delegada_de),
    delegada,
    redes: propias.filter(esDeMeta).map((c) => ({
      clave: claveRed(c), red: c.red, nombre: c.nombre || "", usuario: c.usuario || "", paginaId: c.pagina_id || null,
      enEsta: enEmpresa.has(claveRed(c)), enOtra: otras.get(claveRed(c)) ?? null, cliente: cliente.get(c.client_id) ?? null,
    })),
    anuncios: anunciosAgencia.map((c) => ({
      clave: c.externo_id, nombre: c.nombre || "", moneda: c.moneda || "", negocio: c.negocio || "",
      enEsta: anunciosEn.has(c.externo_id), enOtra: otras.get(c.externo_id) ?? null, cliente: cliente.get(c.client_id) ?? null,
    })),
  };
}

/**
 * Deja en el espacio de una empresa EXACTAMENTE las páginas/Instagram (`redes`, claves «red:externo») y las cuentas
 * publicitarias (`anuncios`, «act_…») escogidas, de las que ve la conexión de la agencia. Las nuevas se copian (con el
 * token de la página de hoy: guardar otra vez lo renueva), las que ya estaban conservan su cliente, y las que se quitan
 * se borran DE ESA EMPRESA (con sus métricas allí; en la agencia siguen). Sin ninguna, la conexión delegada se va.
 * → el portafolio como lo ve la pantalla.
 */
export async function asignarPortafolio(env, { agenciaId, espacioId, redes = [], anuncios = [], userId }) {
  const db = env.DB;
  const id = String(espacioId ?? "");
  const nombreEmpresa = await espacioDeEmpresa(db, id, "Tu agencia ya tiene sus redes: esto es para dar las de una empresa.");
  const pedidasRedes = [...new Set((Array.isArray(redes) ? redes : []).map(String))];
  const pedidosAnuncios = [...new Set((Array.isArray(anuncios) ? anuncios : []).map(String))];
  if (pedidasRedes.length > PORTAFOLIO_MAXIMO || pedidosAnuncios.length > PORTAFOLIO_MAXIMO) {
    throw new Error(`Como mucho ${PORTAFOLIO_MAXIMO} páginas y ${PORTAFOLIO_MAXIMO} cuentas publicitarias por empresa.`);
  }

  const agencia = crearAcceso(db, agenciaId);
  const empresa = crearAcceso(db, id);
  const [metaAgencia, metaEmpresa, propias, anunciosAgencia, copias, anunciosEmpresa, otras] = await Promise.all([
    agencia.leerUno("integracion_meta", { id: agenciaId }),
    empresa.leerUno("integracion_meta", { id }),
    agencia.leer("cuentas_sociales"),
    agencia.leer("cuentas_anuncios"),
    empresa.leer("cuentas_sociales"),
    empresa.leer("cuentas_anuncios"),
    asignadasEnOtras(db, agenciaId, id),
  ]);
  if (!metaAgencia || metaAgencia.delegada_de) throw new Error("Primero conecta Meta en tu agencia (Ajustes → Integraciones).");
  if (metaEmpresa && !metaEmpresa.delegada_de) throw new Error("Esta empresa conectó su propio Meta: sus redes las maneja ella.");

  const deLaAgencia = new Map(propias.filter(esDeMeta).map((c) => [claveRed(c), c]));
  const anunciosDeLaAgencia = new Map(anunciosAgencia.map((c) => [c.externo_id, c]));
  const ajena = [...pedidasRedes.filter((k) => !deLaAgencia.has(k)), ...pedidosAnuncios.filter((k) => !anunciosDeLaAgencia.has(k))];
  if (ajena.length) throw new Error("Alguna de esas cuentas ya no la ve tu conexión de Meta. Actualiza las cuentas y vuelve a abrir esta empresa.");
  const ocupadas = [...pedidasRedes, ...pedidosAnuncios].filter((k) => otras.has(k));
  if (ocupadas.length) {
    const quien = [...new Set(ocupadas.map((k) => otras.get(k)))].join(", ");
    throw new Error(`${ocupadas.length === 1 ? "Una de esas cuentas ya está" : "Algunas de esas cuentas ya están"} en ${quien}. Quítala de allí primero.`);
  }

  const t = ahora();
  const previasRedes = new Map(copias.filter(esCopia).map((c) => [claveRed(c), c]));
  const previosAnuncios = new Map((metaEmpresa ? anunciosEmpresa : []).map((c) => [c.externo_id, c]));

  // La conexión delegada va PRIMERO: la cola de esa empresa la exige para publicar, y sin cuentas no sirve de nada.
  if (pedidasRedes.length || pedidosAnuncios.length) {
    await empresa.guardar("integracion_meta", {
      id, usuario_meta: "", nombre: "Portafolio de la agencia", token_cifrado: "", expira: null,
      origen: metaAgencia.origen || "", conectado_por: userId ?? null, permisos: null, delegada_de: agenciaId,
      created_at: metaEmpresa?.created_at ?? t, updated_at: t,
    });
  }

  for (const clave of pedidasRedes) {
    const c = deLaAgencia.get(clave);
    const previa = previasRedes.get(clave);
    await empresa.guardar("cuentas_sociales", {
      id: `${id}:${c.red}:${c.externo_id}`, red: c.red, externo_id: c.externo_id, nombre: c.nombre ?? "", usuario: c.usuario ?? "",
      avatar: c.avatar ?? "", pagina_id: c.pagina_id ?? null, token_cifrado: c.token_cifrado, refresh_cifrado: null, expira: c.expira ?? null,
      client_id: previa?.client_id ?? null,
      datos: JSON.stringify({ ...leerDatos(previa?.datos), portafolio: agenciaId }),
      created_at: previa?.created_at ?? t, updated_at: t,
    });
  }
  const filasAnuncios = pedidosAnuncios.map((externo) => {
    const c = anunciosDeLaAgencia.get(externo);
    const previa = previosAnuncios.get(externo);
    return {
      id: `${id}:${externo}`, externo_id: externo, nombre: c.nombre ?? "", moneda: c.moneda ?? "USD", zona_horaria: c.zona_horaria ?? "",
      estado: Number(c.estado ?? 1), negocio: c.negocio ?? "", minimo_diario: c.minimo_diario ?? null,
      client_id: previa?.client_id ?? null, created_at: previa?.created_at ?? t, updated_at: t,
    };
  });
  if (filasAnuncios.length) await empresa.guardarVarios("cuentas_anuncios", filasAnuncios);

  // Lo que se quitó: SÓLO copias del portafolio (las suyas por PostPeer, TikTok o YouTube no se tocan).
  const quedan = new Set(pedidasRedes);
  for (const [clave, c] of previasRedes) if (!quedan.has(clave)) await empresa.borrar("cuentas_sociales", { id: c.id });
  const quedanAnuncios = new Set(pedidosAnuncios);
  const fuera = [...previosAnuncios.values()].filter((c) => !quedanAnuncios.has(c.externo_id)).map((c) => c.id);
  if (fuera.length) await empresa.borrarVarios("cuentas_anuncios", fuera);

  if (!pedidasRedes.length && !pedidosAnuncios.length && metaEmpresa?.delegada_de) {
    await empresa.borrar("integracion_meta", { id });
  }

  await registrar(db, userId, "redes", id,
    `${nombreEmpresa} · ${pedidasRedes.length} ${pedidasRedes.length === 1 ? "página o Instagram" : "páginas o Instagram"}, ${pedidosAnuncios.length} ${pedidosAnuncios.length === 1 ? "cuenta publicitaria" : "cuentas publicitarias"}`);
  return portafolio(env, { agenciaId, espacioId: id });
}
