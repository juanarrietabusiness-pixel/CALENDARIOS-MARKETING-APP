// ============================================================
// Vender el calendario: planes, pagos, límites, avisos de cobro, registro y contraseña por correo (0098)
//
// Habla con D1 fuera de la capa de acceso, como plataforma.js y por lo mismo (tests/despliegue/acceso.test.js lo declara):
// el catálogo, los pagos y los ajustes de cobro no son de ningún espacio, y el cobro mira todas las empresas a la vez.
// De una empresa sólo lee lo suyo cuando ELLA pregunta (`suscripcionDe`, con el espacio de su sesión) y sólo cambia su
// plan cuando lo hace quien lleva la plataforma, o el cron si él lo encendió («suspender solo»).
//
// NO hay cobro automático con tarjeta: el servicio no está decidido. Cada plan lleva su enlace de pago (de Stripe, PayPal,
// Yappy, el que sea) y las instrucciones se escriben en /plataforma; el pago se apunta con `registrarPago`, que es la
// única puerta que mueve la fecha. Cuando haya servicio, su aviso (webhook) sólo tiene que llamar a esa función: el id del
// pago es suyo, así que repetirlo no suma dos veces.
// ============================================================

import { sha256, testigo, uuid, ahora, enHoras } from "./ids.js";
import { mesActual, planDePlataforma, situacionPresupuesto } from "./configIA.js";
import { registrar, espacioConPlan, crearAlta } from "./plataforma.js";
import { avisarAdministradores, saldosDeProveedores, datosDeProveedor } from "./salud.js";
import { correoListo, enviarCorreo, remitente } from "./correo.js";
import { fechaEnZona, sumarDias } from "../../src/lib/agenda.js";
import { DIAS_AVISO, LIMITES, PERIODOS, PROVEEDORES_CORREO, diaEnPalabras, diaValido, estadoDeCobro, pagaHastaTras } from "../../src/lib/planes.js";

const numero = (v) => Number(v ?? 0) || 0;
const hoy = () => fechaEnZona();

// ------------------------------------------------------------
// El catálogo
// ------------------------------------------------------------

const salidaPlan = (p) => ({
  id: p.id, nombre: p.nombre, descripcion: p.descripcion, precio: numero(p.precio), moneda: p.moneda, periodo: p.periodo, modo: p.modo,
  marcas: numero(p.marcas), personas: numero(p.personas), publicaciones: numero(p.publicaciones), almacenMb: numero(p.almacen_mb),
  credito: numero(p.credito_usd), enlacePago: p.enlace_pago, visible: p.visible === 1, orden: numero(p.orden),
  ...(p.empresas == null ? {} : { empresas: numero(p.empresas) }),
});

export async function listarPlanes(db, { soloVisibles = false } = {}) {
  const { results } = await db.prepare(
    `select c.*, (select count(*) from plataforma_planes p where p.catalogo_id = c.id) as empresas
       from plataforma_catalogo c ${soloVisibles ? "where c.visible = 1" : ""} order by c.orden, c.precio, c.nombre`,
  ).all();
  return results.map(salidaPlan);
}

/** Lo que manda la pantalla → la fila, o lanza con palabras. Pura. */
export function limpiarPlan(d = {}) {
  const nombre = String(d.nombre ?? "").trim().slice(0, 60);
  if (!nombre) throw new Error("Falta el nombre del plan.");
  const cifra = (v, que, { entero = false, max = 1_000_000 } = {}) => {
    const n = Number(String(v ?? 0).replace(",", ".") || 0);
    if (!Number.isFinite(n) || n < 0 || n > max || (entero && !Number.isInteger(n))) throw new Error(`${que}: escribe un número${entero ? " entero" : ""} de 0 a ${max}.`);
    return entero ? n : Math.round(n * 100) / 100;
  };
  const moneda = String(d.moneda ?? "USD").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(moneda)) throw new Error("La moneda va con sus tres letras: USD, COP, MXN…");
  if (!Object.hasOwn(PERIODOS, d.periodo ?? "mes")) throw new Error("El plan se cobra al mes o al año.");
  const enlace = String(d.enlacePago ?? "").trim();
  if (enlace && !(/^https:\/\//.test(enlace) && URL.canParse(enlace))) throw new Error("El enlace de pago tiene que empezar por https://");
  return {
    nombre, descripcion: String(d.descripcion ?? "").trim().slice(0, 300), precio: cifra(d.precio, "El precio"), moneda, periodo: d.periodo ?? "mes",
    modo: d.modo === "completo" ? "completo" : "negocio",
    marcas: cifra(d.marcas, "Las marcas", { entero: true, max: 10_000 }), personas: cifra(d.personas, "Las personas", { entero: true, max: 10_000 }),
    publicaciones: cifra(d.publicaciones, "Las publicaciones", { entero: true }), almacen_mb: cifra(d.almacenMb ?? 5000, "El espacio", { entero: true }),
    credito_usd: cifra(d.credito ?? 10, "Los créditos de IA", { max: 1000 }), enlace_pago: enlace.slice(0, 500),
    visible: d.visible ? 1 : 0, orden: cifra(d.orden, "El orden", { entero: true, max: 999 }),
  };
}

/**
 * Crea o cambia un plan. Las empresas que lo tienen cambian con él: sus límites van copiados en su fila (así el Worker los
 * lee sin cruzar tablas). Los créditos, sólo si seguían siendo los del plan: lo que se le puso a mano a una, se queda.
 */
export async function guardarPlan(db, id, datos, userId) {
  const f = limpiarPlan(datos);
  const t = ahora();
  const antes = id ? await db.prepare("select id, credito_usd from plataforma_catalogo where id = ?").bind(String(id)).first() : null;
  if (id && !antes) throw new Error("Ese plan ya no existe.");
  const suId = antes?.id ?? uuid();
  const cols = Object.keys(f);
  await db.batch([
    db.prepare(
      `insert into plataforma_catalogo (id, ${cols.join(", ")}, created_at, updated_at) values (?, ${cols.map(() => "?").join(", ")}, ?, ?)
       on conflict(id) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}, updated_at = excluded.updated_at`,
    ).bind(suId, ...cols.map((c) => f[c]), t, t),
    db.prepare(
      `update plataforma_planes set marcas = ?, personas = ?, publicaciones = ?, almacen_mb = ?,
              credito_usd = case when credito_usd = ? then ? else credito_usd end, updated_at = ? where catalogo_id = ?`,
    ).bind(f.marcas, f.personas, f.publicaciones, f.almacen_mb, antes?.credito_usd ?? f.credito_usd, f.credito_usd, t, suId),
  ]);
  await registrar(db, userId, "plan", null, `${f.nombre} · ${f.precio} ${f.moneda} ${PERIODOS[f.periodo]}`);
  return suId;
}

/** Quita un plan que no usa nadie. */
export async function borrarPlan(db, id, userId) {
  const p = (await listarPlanes(db)).find((x) => x.id === id);
  if (!p) throw new Error("Ese plan ya no existe.");
  if (p.empresas > 0) throw new Error(`Lo tienen ${p.empresas} ${p.empresas === 1 ? "empresa" : "empresas"}: pásalas a otro plan antes, u ocúltalo.`);
  await db.prepare("delete from plataforma_catalogo where id = ?").bind(p.id).run();
  await registrar(db, userId, "plan-quitado", null, p.nombre);
}

// ------------------------------------------------------------
// Cómo se cobra, el registro y el correo
// ------------------------------------------------------------

export async function leerVenta(db) {
  const f = await db.prepare("select * from plataforma_ajustes where id = 'unica'").first().catch(() => null);
  return {
    cobroTexto: String(f?.cobro_texto ?? ""), diasGracia: Number(f?.dias_gracia ?? 5), suspenderAuto: f?.suspender_auto === 1,
    registroAbierto: f?.registro_abierto === 1, diasPrueba: Number(f?.dias_prueba ?? 14),
    correoProveedor: String(f?.correo_proveedor ?? ""), correoDe: String(f?.correo_de ?? ""),
  };
}

export async function fijarVenta(env, d = {}, userId) {
  const db = env.DB;
  const dias = (v, que) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 90) throw new Error(`${que}: de 0 a 90 días.`);
    return n;
  };
  const v = {
    cobroTexto: String(d.cobroTexto ?? "").trim().slice(0, 1000), diasGracia: dias(d.diasGracia ?? 5, "Los días de gracia"),
    suspenderAuto: d.suspenderAuto === true, registroAbierto: d.registroAbierto === true, diasPrueba: dias(d.diasPrueba ?? 14, "Los días de prueba"),
    correoProveedor: String(d.correoProveedor ?? ""), correoDe: String(d.correoDe ?? "").trim().slice(0, 200),
  };
  if (v.correoProveedor && !Object.hasOwn(PROVEEDORES_CORREO, v.correoProveedor)) throw new Error("Ese servicio de correo no está en la lista.");
  if (v.correoDe && !remitente(v.correoDe)) throw new Error("El remitente va así: Juancito Ads <hola@tudominio.com>");
  if (v.registroAbierto && !correoListo(env, v)) throw new Error("Para abrir el registro hace falta el correo: es lo que comprueba que cada cuenta es de quien dice. Pon antes el servicio, el remitente y la llave CORREO_API_KEY.");
  await db.prepare(
    `insert into plataforma_ajustes (id, cobro_texto, dias_gracia, suspender_auto, registro_abierto, dias_prueba, correo_proveedor, correo_de, updated_at)
     values ('unica',?,?,?,?,?,?,?,?) on conflict(id) do update set cobro_texto = excluded.cobro_texto, dias_gracia = excluded.dias_gracia,
       suspender_auto = excluded.suspender_auto, registro_abierto = excluded.registro_abierto, dias_prueba = excluded.dias_prueba,
       correo_proveedor = excluded.correo_proveedor, correo_de = excluded.correo_de, updated_at = excluded.updated_at`,
  ).bind(v.cobroTexto, v.diasGracia, v.suspenderAuto ? 1 : 0, v.registroAbierto ? 1 : 0, v.diasPrueba, v.correoProveedor, v.correoDe, ahora()).run();
  await registrar(db, userId, "venta", null, v.registroAbierto ? "registro abierto" : "registro cerrado");
  return v;
}

/** Lo que enseña /plataforma de una vez. */
export async function panelDeVenta(env) {
  const [ajustes, planes, pagos] = await Promise.all([leerVenta(env.DB), listarPlanes(env.DB), listarPagos(env.DB)]);
  return { ajustes, planes, pagos, llaveCorreo: Boolean(env.CORREO_API_KEY), correoListo: correoListo(env, ajustes) };
}

export async function probarCorreo(env, para) {
  await enviarCorreo(env, await leerVenta(env.DB), {
    para, asunto: "Prueba del calendario", parrafos: ["Si lees esto, el correo del calendario funciona.", "Con él se verifican las cuentas nuevas y se recuperan las contraseñas."],
  });
}

// ------------------------------------------------------------
// El plan y los pagos de una empresa
// ------------------------------------------------------------

const salidaPago = (p) => ({ id: p.id, espacioId: p.espacio_id, empresa: p.empresa, plan: p.plan, monto: numero(p.monto), moneda: p.moneda, metodo: p.metodo, referencia: p.referencia, hasta: p.hasta, fecha: p.created_at });

export async function listarPagos(db, { espacioId = null, limite = 50 } = {}) {
  const q = espacioId
    ? db.prepare("select * from plataforma_pagos where espacio_id = ? order by created_at desc limit ?").bind(String(espacioId), limite)
    : db.prepare("select * from plataforma_pagos order by created_at desc limit ?").bind(limite);
  return (await q.all()).results.map(salidaPago);
}

const filaDelPlan = (db, espacioId) => db.prepare(
  `select p.*, c.nombre as cat_nombre, c.descripcion as cat_descripcion, c.precio, c.moneda, c.periodo, c.enlace_pago
     from plataforma_planes p left join plataforma_catalogo c on c.id = p.catalogo_id where p.owner_id = ?`,
).bind(String(espacioId)).first();

/** Lo que gasta de cada límite un espacio, ahora. */
async function usoDe(db, espacioId) {
  const f = await db.prepare(
    `select (select count(*) from clients where owner_id = ?1) as marcas, (select count(*) from memberships where owner_id = ?1) as personas`,
  ).bind(String(espacioId)).first();
  return { marcas: numero(f?.marcas), personas: numero(f?.personas), publicaciones: (await publicacionesDelMes(db, espacioId, mesActual())).length };
}

/** El plan de UNA empresa: lo ve ella en Ajustes y quien lleva la plataforma en su fila. */
export async function suscripcionDe(db, espacioId) {
  const [f, venta, uso, pagos] = await Promise.all([filaDelPlan(db, espacioId), leerVenta(db), usoDe(db, espacioId), listarPagos(db, { espacioId, limite: 24 })]);
  const pagaHasta = f?.paga_hasta ?? null;
  return {
    planId: f?.catalogo_id ?? null, pagaHasta, estado: estadoDeCobro(pagaHasta, hoy(), venta.diasGracia), suspendePorPago: venta.suspenderAuto,
    plan: f?.cat_nombre ? { nombre: f.cat_nombre, descripcion: f.cat_descripcion, precio: numero(f.precio), moneda: f.moneda, periodo: f.periodo, enlacePago: f.enlace_pago } : null,
    limites: Object.fromEntries(LIMITES.map((l) => [l.id, numero(f?.[l.id])])), uso, cobroTexto: venta.cobroTexto,
    pagos: pagos.map(({ id, plan, monto, moneda, hasta, fecha }) => ({ id, plan, monto, moneda, hasta, fecha })),
  };
}

/** Pone (o quita, con `planId` vacío) el plan de una empresa y, si se dice, hasta cuándo tiene pagado. */
export async function asignarPlan(db, espacioId, { planId = null, pagaHasta = null } = {}, userId) {
  const id = String(espacioId ?? "");
  const nombre = await espacioConPlan(db, id);
  const plan = planId ? (await listarPlanes(db)).find((p) => p.id === planId) : null;
  if (planId && !plan) throw new Error("Ese plan ya no existe.");
  if (pagaHasta && !diaValido(pagaHasta)) throw new Error("Esa fecha no es válida.");
  const antes = await db.prepare("select catalogo_id from plataforma_planes where owner_id = ?").bind(id).first();
  const t = ahora();
  await db.batch([
    db.prepare("insert or ignore into plataforma_planes (id, owner_id, credito_usd) values (?,?,10)").bind(id, id),
    // Los créditos y el espacio sólo cambian al CAMBIAR de plan: guardar una fecha no pisa lo que se le puso a mano.
    ...(plan && antes?.catalogo_id !== plan.id ? [
      db.prepare("update plataforma_planes set credito_usd = ?, almacen_mb = ? where owner_id = ?").bind(plan.credito, plan.almacenMb, id),
      db.prepare("update plataforma_altas set modo = ? where espacio_id = ?").bind(plan.modo, id),
    ] : []),
    db.prepare("update plataforma_planes set catalogo_id = ?, marcas = ?, personas = ?, publicaciones = ?, paga_hasta = ?, updated_by = ?, updated_at = ? where owner_id = ?")
      .bind(plan?.id ?? null, plan?.marcas ?? 0, plan?.personas ?? 0, plan?.publicaciones ?? 0, pagaHasta || null, userId, t, id),
  ]);
  await registrar(db, userId, "suscripcion", id, `${nombre} · ${plan?.nombre ?? "sin plan"}${pagaHasta ? ` · pagado hasta ${pagaHasta}` : ""}`);
  return suscripcionDe(db, id);
}

/**
 * Apunta un pago y mueve la fecha un periodo (o los que sean). La ÚNICA puerta que la mueve. `id` lo pone quien llama: el
 * mismo pago dos veces (un doble toque, un aviso repetido) no suma dos veces. Si estaba suspendida POR FALTA DE PAGO,
 * vuelve a estar activa; si se suspendió por otra cosa, no.
 */
export async function registrarPago(db, espacioId, d = {}, userId = null) {
  const id = String(espacioId ?? "");
  const nombre = await espacioConPlan(db, id);
  const f = await filaDelPlan(db, id);
  if (!f?.catalogo_id) throw new Error("Ponle antes un plan: de él salen el precio y el periodo.");
  const pagoId = String(d.id ?? "").trim().slice(0, 100) || uuid();
  const veces = Number(d.veces ?? 1);
  if (!Number.isInteger(veces) || veces < 1 || veces > 24) throw new Error("Un pago cubre de 1 a 24 periodos.");
  const monto = d.monto === undefined || d.monto === "" ? numero(f.precio) * veces : Number(String(d.monto).replace(",", "."));
  if (!Number.isFinite(monto) || monto < 0 || monto > 1_000_000) throw new Error("El monto tiene que ser un número.");
  const hasta = pagaHastaTras({ pagaHasta: f.paga_hasta, hoy: hoy(), periodo: f.periodo, veces });
  const t = ahora();
  // En una tanda y con el pago como condición: si ya estaba, ninguna de las dos hace nada.
  const [cambio] = await db.batch([
    db.prepare(
      `update plataforma_planes set paga_hasta = ?1, updated_by = ?2, updated_at = ?3,
              estado = case when motivo = 'pago' then 'activa' else estado end, motivo = case when motivo = 'pago' then '' else motivo end
        where owner_id = ?4 and paga_hasta is ?5 and not exists (select 1 from plataforma_pagos where id = ?6)`,
    ).bind(hasta, userId, t, id, f.paga_hasta ?? null, pagoId),
    db.prepare(
      `insert into plataforma_pagos (id, espacio_id, empresa, plan, monto, moneda, metodo, referencia, hasta, creado_por, created_at)
       select ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11
        where exists (select 1 from plataforma_planes where owner_id = ?2 and paga_hasta = ?9 and updated_at = ?11) on conflict(id) do nothing`,
    ).bind(pagoId, id, nombre, f.cat_nombre, Math.round(monto * 100) / 100, f.moneda, String(d.metodo ?? "").trim().slice(0, 60), String(d.referencia ?? "").trim().slice(0, 120), hasta, userId, t),
  ]);
  const nuevo = numero(cambio?.meta?.changes) > 0;
  if (!nuevo && !(await db.prepare("select 1 as si from plataforma_pagos where id = ?").bind(pagoId).first())) {
    throw new Error("Alguien cambió su plan mientras lo apuntabas. Vuelve a abrirlo y apúntalo otra vez.");
  }
  if (nuevo) await registrar(db, userId, "pago", id, `${nombre} · ${monto} ${f.moneda} · pagado hasta ${hasta}`);
  return { nuevo, suscripcion: await suscripcionDe(db, id) };
}

// ------------------------------------------------------------
// Los límites
// ------------------------------------------------------------

/** Las publicaciones (no las filas: una sale en varias redes) que un espacio tiene programadas o publicadas en un mes. */
export async function publicacionesDelMes(db, espacioId, mes) {
  const { results } = await db.prepare(
    `select distinct post_id from publicaciones_programadas
      where owner_id = ? and estado in ('programada','procesando','publicada') and programada_para >= ? and programada_para < ?`,
  ).bind(String(espacioId), `${mes}-01`, `${sumarDias(`${mes}-28`, 4).slice(0, 7)}-01`).all();
  return results.map((f) => f.post_id);
}

const pideMas = "Para tener más, escríbenos desde Ajustes → Tu plan y ayuda.";

/** ¿Cabe otra marca u otra persona en el plan? → el texto para la pantalla, o null si cabe (o no hay límite: la agencia). */
export async function sinCupo(acceso, que, cuantas) {
  const limite = (await planDePlataforma(acceso))?.limites?.[que];
  if (!limite || cuantas < limite) return null;
  const l = LIMITES.find((x) => x.id === que);
  return `Tu plan incluye ${limite} ${limite === 1 ? l.uno : l.varios}. ${pideMas}`;
}

/** Con límite de publicaciones: una función (postId, programada_para) → el texto si ya no cabe, o null. Sin límite, null. */
export async function cupoDePublicaciones(env, acceso) {
  const limite = (await planDePlataforma(acceso))?.limites?.publicaciones;
  if (!limite) return null;
  const meses = new Map();
  return async (postId, cuando) => {
    const mes = String(cuando).slice(0, 7);
    if (!meses.has(mes)) meses.set(mes, new Set(await publicacionesDelMes(env.DB, acceso.ownerId, mes)));
    const van = meses.get(mes);
    if (van.has(postId)) return null;
    if (van.size >= limite) return `Tu plan incluye ${limite} publicaciones programadas al mes y ya las usaste en ese mes. ${pideMas}`;
    van.add(postId);
    return null;
  };
}

// ------------------------------------------------------------
// El cron: cobros, créditos al 80 % y saldos bajos de los proveedores
// ------------------------------------------------------------

/** Empresas por vuelta: cada aviso son varias consultas y la vuelta tiene su tope de 50. */
const POR_VUELTA = 3;

/** Los avisos de cobro. → si mandó alguno o suspendió a alguien. */
async function cobros(env) {
  const venta = await leerVenta(env.DB);
  const dia = hoy();
  const { results } = await env.DB.prepare(
    `select p.owner_id, p.paga_hasta, c.nombre as plan, (select empresa from plataforma_altas a where a.espacio_id = p.owner_id order by a.created_at desc limit 1) as empresa
       from plataforma_planes p join plataforma_catalogo c on c.id = p.catalogo_id
      where p.estado = 'activa' and c.precio > 0 and p.paga_hasta is not null and p.paga_hasta <= ?1
        and not exists (select 1 from plataforma_duenos d where d.user_id = p.owner_id)
        and (p.paga_hasta < ?3 or not exists (select 1 from avisos_dados v where v.owner_id = p.owner_id
              and v.id = 'cobro:' || p.paga_hasta || case when p.paga_hasta < ?2 then ':vencido' else ':pronto' end))
      order by p.paga_hasta limit ${POR_VUELTA}`,
    // Lo que ya está en mora sólo interesa si se suspende solo; si no, esa puerta no se abre nunca ('').
  ).bind(sumarDias(dia, DIAS_AVISO), dia, venta.suspenderAuto ? sumarDias(dia, -venta.diasGracia) : "").all();
  for (const f of results) {
    const mora = venta.suspenderAuto && f.paga_hasta < sumarDias(dia, -venta.diasGracia);
    if (mora) {
      await env.DB.prepare("update plataforma_planes set estado = 'suspendida', motivo = 'pago', updated_at = ? where owner_id = ? and paga_hasta = ?").bind(ahora(), f.owner_id, f.paga_hasta).run();
      await avisarAdministradores(env, { clave: `mora:${f.owner_id}:${f.paga_hasta}`, tipo: "salud", enlace: "/plataforma", texto: `${f.empresa} quedó en pausa: su pago venció el ${diaEnPalabras(f.paga_hasta)}. Al apuntar el pago vuelve sola.` });
      continue;
    }
    const vencido = f.paga_hasta < dia;
    await avisarAdministradores(env, {
      clave: `cobro:${f.paga_hasta}${vencido ? ":vencido" : ":pronto"}`, tipo: "salud", enlace: "/ajustes#plan",
      texto: vencido ? `Tu plan ${f.plan} venció el ${diaEnPalabras(f.paga_hasta)}. Tu calendario sigue igual${venta.suspenderAuto ? ` hasta el ${diaEnPalabras(sumarDias(f.paga_hasta, venta.diasGracia))}` : ""}: en Ajustes → Tu plan está cómo pagar.` : `Tu plan ${f.plan} vence el ${diaEnPalabras(f.paga_hasta)}. En Ajustes → Tu plan está cómo pagar.`,
    }, { soloEspacio: f.owner_id });
    if (vencido) await avisarAdministradores(env, { clave: `cobro-de:${f.owner_id}:${f.paga_hasta}`, tipo: "salud", enlace: "/plataforma", texto: `A ${f.empresa} se le venció el pago el ${diaEnPalabras(f.paga_hasta)}.` });
  }
  return results.length > 0;
}

/** Quien lleva gastado el 80 % de sus créditos del mes: se le avisa a la empresa y a quien lleva la plataforma. */
async function creditosPorAcabar(env) {
  const mes = mesActual();
  const { results } = await env.DB.prepare(
    `select * from (
       select p.owner_id, p.credito_usd, case when p.extra_mes = ?1 then p.extra_usd else 0 end as extra,
              (select coalesce(sum(g.costo_usd), 0) from consumo_ia g where g.owner_id = p.owner_id and g.mes = ?1) as gasto,
              (select empresa from plataforma_altas a where a.espacio_id = p.owner_id order by a.created_at desc limit 1) as empresa
         from plataforma_planes p
        where p.estado = 'activa' and not exists (select 1 from plataforma_duenos d where d.user_id = p.owner_id)
          and not exists (select 1 from avisos_dados v where v.owner_id = p.owner_id and v.id = 'credito80:' || ?1 || ':' || (p.credito_usd + case when p.extra_mes = ?1 then p.extra_usd else 0 end)))
      where credito_usd + extra > 0 and gasto >= 0.8 * (credito_usd + extra) limit ${POR_VUELTA}`,
  ).bind(mes).all();
  for (const f of results) {
    const limite = numero(f.credito_usd) + numero(f.extra);
    const s = situacionPresupuesto({ plataforma: { limite } }, numero(f.gasto));
    const lleva = `${numero(f.gasto).toFixed(2)} de ${limite.toFixed(2)} US$`;
    // La clave lleva el límite tal como lo escribe SQLite (12.0 → «12.0»): tras una recarga vuelve a poder avisarse.
    const clave = await env.DB.prepare("select 'credito80:' || ?1 || ':' || (credito_usd + case when extra_mes = ?1 then extra_usd else 0 end) as c from plataforma_planes where owner_id = ?2").bind(mes, f.owner_id).first("c");
    await avisarAdministradores(env, { clave, tipo: "saldo", enlace: "/ajustes#plan", texto: s.estado === "agotado" ? `Se acabaron tus créditos de IA de este mes (${lleva}). Tu Claude sigue funcionando; para crear con el calendario, pide una recarga.` : `Llevas el ${Math.floor(s.porcentaje)} % de tus créditos de IA de este mes (${lleva}).` }, { soloEspacio: f.owner_id });
    await avisarAdministradores(env, { clave: `${f.owner_id}:${clave}`, tipo: "saldo", enlace: "/plataforma", texto: `${f.empresa || "Una empresa"} lleva ${lleva} de IA este mes: quizá te pida una recarga.` });
  }
  return results.length > 0;
}

/** Los saldos que se pueden leer gratis (Kie y ElevenLabs), antes de que un pedido falle. Uno por proveedor y día. */
async function saldosBajos(env) {
  const saldos = await saldosDeProveedores(env);
  let avisos = 0;
  for (const id of ["kie", "elevenlabs"]) {
    if (!saldos[id]?.bajo) continue;
    const p = datosDeProveedor(id);
    avisos += await avisarAdministradores(env, { clave: `saldo-bajo:${id}:${hoy()}`, tipo: "saldo", texto: `Queda poco saldo en ${p.nombre}: ${saldos[id].texto} Recárgalo en ${p.recargar} antes de que se pare lo de todos.` });
  }
  return avisos > 0;
}

/** La tarea del cron: cobros y créditos cada 10 minutos; los saldos, cada 6 horas. */
export async function suscripcionesPendiente(env, cuando = new Date()) {
  const minuto = cuando.getUTCMinutes();
  if (minuto === 47 && cuando.getUTCHours() % 6 === 3) return saldosBajos(env);
  if (minuto % 10 !== 7) return false;
  return (await cobros(env)) || (await creditosPorAcabar(env));
}

// ------------------------------------------------------------
// Lo que ve quien lleva la plataforma: gasto por proveedor
// ------------------------------------------------------------

export async function consumoPorProveedor(env, { otraVez = false } = {}) {
  const [{ results }, saldos] = await Promise.all([
    env.DB.prepare(
      `select proveedor, round(sum(costo_usd), 2) as usd, count(*) as usos, count(distinct owner_id) as empresas
         from consumo_ia where mes = ? group by proveedor order by usd desc`,
    ).bind(mesActual()).all(),
    saldosDeProveedores(env, { otraVez }).catch(() => ({})),
  ]);
  return { mes: mesActual(), proveedores: results.map((f) => ({ id: f.proveedor, usd: numero(f.usd), usos: numero(f.usos), empresas: numero(f.empresas) })), saldos };
}

// ------------------------------------------------------------
// Sin sesión: crear la cuenta uno mismo y recuperar la contraseña
// ------------------------------------------------------------

/** Lo que necesita saber la pantalla de entrar y la de registro. */
export async function puertaPublica(env) {
  const v = await leerVenta(env.DB);
  const correo = correoListo(env, v);
  const abierto = v.registroAbierto && correo;
  return { correo, registro: abierto, diasPrueba: v.diasPrueba, planes: abierto ? (await listarPlanes(env.DB, { soloVisibles: true })).map(({ id, nombre, descripcion, precio, moneda, periodo, modo, marcas, personas, publicaciones, almacenMb, credito }) => ({ id, nombre, descripcion, precio, moneda, periodo, modo, marcas, personas, publicaciones, almacenMb, credito })) : [] };
}

/** Manda un correo a alguien de fuera: si el servicio falla, el porqué queda en Salud y a la persona se le dice sin jerga. */
const mandar = (env, v, carta) => enviarCorreo(env, v, carta).catch((e) => {
  console.error("correo:", e?.message ?? e);
  throw new Error("No pudimos mandarte el correo ahora mismo. Prueba otra vez en unos minutos.");
});

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Pide una cuenta: nace un ALTA (el mismo enlace de una semana que da quien lleva la plataforma) y se manda a ese correo.
 * Abrir el enlace es lo que lo verifica, y por eso al aceptarla el correo no se puede cambiar. Si ya hay cuenta con él, el
 * correo lo dice; la respuesta en la pantalla es la misma, para no contarle a nadie quién tiene cuenta.
 */
export async function pedirCuenta(env, origen, d = {}) {
  const db = env.DB;
  const v = await leerVenta(db);
  if (!v.registroAbierto || !correoListo(env, v)) throw new Error("El registro no está abierto ahora mismo.");
  const email = String(d.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) throw new Error("Ese correo no es válido.");
  const empresa = String(d.empresa ?? "").trim().slice(0, 80);
  if (!empresa) throw new Error("Falta el nombre de tu negocio.");
  const planes = await listarPlanes(db, { soloVisibles: true });
  const plan = planes.find((p) => p.id === d.plan) ?? planes[0] ?? null;
  if (await db.prepare("select 1 as si from users where email = ?").bind(email).first()) {
    await mandar(env, v, { para: email, asunto: "Ya tienes cuenta", parrafos: ["Alguien, quizá tú, pidió una cuenta con este correo, y ya tienes una.", "Entra con tu contraseña. Si no la recuerdas, en la misma pantalla puedes poner otra."], boton: { texto: "Entrar", enlace: `${origen}/` } });
    return;
  }
  const dueno = await db.prepare("select user_id from plataforma_duenos limit 1").first("user_id");
  // Lo pidió otra vez: vale el enlace nuevo. Las altas que dio quien lleva la plataforma no se tocan.
  await db.prepare("delete from plataforma_altas where email = ? and origen = 'registro' and aceptada_at is null").bind(email).run();
  const alta = await crearAlta(db, { empresa, email, credito: plan?.credito || undefined, pais: d.pais || null, zona: d.zona || null, plan: plan?.id ?? null, origen: "registro", creadaPor: dueno });
  await mandar(env, v, {
    para: email, asunto: "Confirma tu correo y entra", parrafos: [`Ya casi: abre este enlace para confirmar tu correo, poner tu contraseña y entrar al calendario de ${empresa}.`, "El enlace vale una semana y sirve una sola vez. Si no lo pediste tú, no hagas nada."],
    boton: { texto: "Confirmar y entrar", enlace: `${origen}/invitacion/${alta.testigo}` },
  });
}

/**
 * «¿Olvidaste tu contraseña?»: manda a ESE correo un enlace de un día, si hay una cuenta. Nunca dice si la hay. Un enlace
 * nuevo no apaga los anteriores —si no, cualquiera podría anularle a otro el suyo pidiendo más—: al usar uno mueren todos.
 */
export async function pedirContrasena(env, origen, correo) {
  const db = env.DB;
  const v = await leerVenta(db);
  if (!correoListo(env, v)) return;
  const u = await db.prepare("select id, email from users where email = ?").bind(String(correo ?? "").trim().toLowerCase()).first();
  if (!u) return;
  const bruto = testigo(24);
  await db.batch([
    db.prepare("delete from plataforma_contrasenas where user_id = ? and expires_at <= ?").bind(u.id, ahora()),
    db.prepare("insert into plataforma_contrasenas (id, token_hash, user_id, creada_por, expires_at, created_at) values (?,?,?,?,?,?)")
      .bind(uuid(), await sha256(bruto), u.id, u.id, enHoras(24), ahora()),
  ]);
  await enviarCorreo(env, v, {
    para: u.email, asunto: "Pon una contraseña nueva", parrafos: ["Pediste una contraseña nueva para tu calendario.", "El enlace vale un día y sirve una sola vez. Si no fuiste tú, no hagas nada: la de ahora sigue valiendo."],
    boton: { texto: "Poner otra contraseña", enlace: `${origen}/invitacion/${bruto}` },
  });
}
