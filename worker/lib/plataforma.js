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

import { paisValido, zonasDe } from "../../src/lib/paises.js";
import { localDelPais } from "./pais.js";
import { sha256, testigo, uuid, ahora, enHoras } from "./ids.js";
import { crearCuentaConEspacio, ponerContrasena, HORAS_INVITACION } from "./sesion.js";
import { mesActual } from "./configIA.js";
import { crearAcceso } from "./acceso.js";
import { avisar } from "./equipo.js";
import { FUNCIONES_PLAN, limpiarApagadas, hayApagadas } from "../../src/lib/funcionesPlataforma.js";
import { modeloPorId } from "../../src/lib/estudioCatalogo.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { zonaValida, nombreDeZona, ZONA_POR_DEFECTO } from "../../src/lib/zona.js";
import {
  catalogoDeEstilos, estilosParaEspacio, limpiarEstiloPlataforma, cambiosDeFabrica, esDePlataforma, esDeFabrica, plantillasOcultas,
  MAX_ESTILOS_PLATAFORMA,
} from "../../src/lib/catalogoPlataforma.js";

/** Cuántos días mide el gasto de la lista. */
export const DIAS_GASTO = 30;
/** Y cuántos, los fallos. */
export const DIAS_FALLOS = 7;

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
              (select pl.estado from plataforma_planes pl where pl.owner_id = e.owner_id) as estado,
              (select pl.paga_hasta from plataforma_planes pl where pl.owner_id = e.owner_id) as paga_hasta,
              (select c.nombre from plataforma_planes pl join plataforma_catalogo c on c.id = pl.catalogo_id where pl.owner_id = e.owner_id) as catalogo,
              (select count(*) from publicaciones_programadas x where x.owner_id = e.owner_id and x.estado = 'error' and x.updated_at >= ?)
                + (select count(*) from estudio_trabajos x where x.owner_id = e.owner_id and x.estado = 'fallido' and x.updated_at >= ?) as fallos,
              (select max(k.updated_at) from calendars k where k.owner_id = e.owner_id) as actividad,
              (select empresa from plataforma_altas a where a.espacio_id = e.owner_id order by a.created_at desc limit 1) as empresa,
              (select modo from plataforma_altas a where a.espacio_id = e.owner_id order by a.created_at desc limit 1) as modo,
              (select f.apagadas from plataforma_funciones f where f.owner_id = e.owner_id) as fun_apagadas,
              (select f.modelos from plataforma_funciones f where f.owner_id = e.owner_id) as fun_modelos,
              exists (select 1 from plataforma_duenos p where p.user_id = e.owner_id) as agencia,
              exists (select 1 from plataforma_pruebas pr where pr.espacio_id = e.owner_id) as prueba
         from memberships e
        group by e.owner_id
        order by min(e.created_at) asc`,
    )
    .bind(desde(DIAS_GASTO), mesActual(), mesActual(), desde(DIAS_FALLOS), desde(DIAS_FALLOS))
    .all();
  return results.map((f) => ({
    id: f.id,
    empresa: f.empresa || "",
    // Cómo ve la aplicación (0095): «negocio» (menú corto) o «completo». null si no entró por un alta.
    modo: f.modo || null,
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
    // Su plan del catálogo y hasta cuándo tiene pagado (0098), y lo que le falló esta semana.
    planNombre: f.catalogo || "", pagaHasta: f.paga_hasta || null, fallos: numero(f.fallos),
    suspendida: f.estado === "suspendida",
    // Lo que tiene apagado (0092): { funciones, modelos }, vacías si lo tiene todo.
    apagadas: limpiarApagadas(f.fun_apagadas, f.fun_modelos),
    // El espacio de quien lleva la plataforma: la agencia de siempre.
    agencia: f.agencia === 1 || f.agencia === true,
    // El negocio de prueba de quien lleva la plataforma (0099): no es un cliente.
    prueba: f.prueba === 1 || f.prueba === true,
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
  const [personas, clientes, gasto, redes, meta, fallos] = await Promise.all([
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
    db.prepare(
      `select 'Publicar en ' || red as que, coalesce(error, '') as error, updated_at from publicaciones_programadas where owner_id = ?1 and estado = 'error' and updated_at >= ?2
       union all select 'Estudio (' || modelo || ')', coalesce(error, ''), updated_at from estudio_trabajos where owner_id = ?1 and estado = 'fallido' and updated_at >= ?2
       order by updated_at desc limit 12`,
    ).bind(id, desde(DIAS_FALLOS)).all(),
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
    ultimosFallos: fallos.results.map((x) => ({ que: x.que, error: String(x.error).slice(0, 200), fecha: x.updated_at })),
  };
}

// ------------------------------------------------------------
// Altas: el enlace con el que un emprendedor crea su cuenta y su espacio
// ------------------------------------------------------------

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Una alta nueva. → { id, testigo, expira }. El testigo sólo sale aquí: en D1 queda su huella. */
export async function crearAlta(db, { empresa, email = "", credito = CREDITO_POR_DEFECTO, pais = null, zona = null, plan = null, origen = "plataforma", creadaPor }) {
  const nombre = String(empresa ?? "").trim().slice(0, 80);
  if (!nombre) throw new Error("Falta el nombre de la empresa.");
  if (pais && !paisValido(pais)) throw new Error("Ese país no está en la lista.");
  if (zona && !zonaValida(zona)) throw new Error("Esa zona horaria no existe.");
  zona ||= zonasDe(pais)[0] ?? null;
  // Panamá (la de por defecto) no se guarda: su espacio nace como todos.
  const suZona = zona && zona !== ZONA_POR_DEFECTO ? String(zona) : null;
  const correo = String(email ?? "").trim().toLowerCase();
  if (correo && !CORREO.test(correo)) throw new Error("Ese correo no es válido.");
  const creditos = importe(credito ?? CREDITO_POR_DEFECTO, "Los créditos de IA");
  if (correo) {
    const ya = await db.prepare("select id from users where email = ?").bind(correo).first();
    if (ya) throw new Error("Ya hay una cuenta con ese correo.");
  }
  if (plan && !(await db.prepare("select 1 as si from plataforma_catalogo where id = ?").bind(String(plan)).first())) throw new Error("Ese plan ya no existe.");
  const id = uuid();
  const bruto = testigo(24);
  const expira = enHoras(HORAS_INVITACION);
  await db
    .prepare("insert into plataforma_altas (id, token_hash, empresa, email, credito_usd, zona_horaria, pais, catalogo_id, origen, creada_por, expires_at, created_at) values (?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, await sha256(bruto), nombre, correo, creditos, suZona, pais || null, plan || null, origen, creadaPor, expira, ahora())
    .run();
  await registrar(db, creadaPor, origen === "registro" ? "alta-pedida" : "alta-creada", null, `${nombre} · ${creditos} $ al mes${suZona ? ` · ${nombreDeZona(suZona)}` : ""}`);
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

/**
 * Un enlace NUEVO para un alta sin usar (vencida, o perdida): otra semana, y el de antes deja de valer.
 * → { id, testigo, expira, empresa }, o null si no hay alta o ya se usó.
 */
export async function renovarAlta(db, id, userId) {
  const a = await db.prepare("select id, empresa from plataforma_altas where id = ? and aceptada_at is null").bind(String(id ?? "")).first();
  if (!a) return null;
  const bruto = testigo(24);
  const expira = enHoras(HORAS_INVITACION);
  const r = await db.prepare("update plataforma_altas set token_hash = ?, expires_at = ? where id = ? and aceptada_at is null")
    .bind(await sha256(bruto), expira, a.id).run();
  if ((r?.meta?.changes ?? 0) === 0) return null;
  await registrar(db, userId, "alta-renovada", null, a.empresa);
  return { id: a.id, testigo: bruto, expira, empresa: a.empresa };
}

/**
 * El plan con el que nace un alta (0098): sus límites, sus créditos y cómo ve la aplicación, copiados del catálogo. Con
 * precio, empieza con los días de prueba que haya puestos; gratis, sin fecha. Sin plan, nada.
 */
function sentenciasDelPlan(db, espacioId, alta) {
  if (!alta.plan) return [];
  const dia = fechaEnZona();
  return [
    db.prepare(
      `update plataforma_planes set catalogo_id = c.id, marcas = c.marcas, personas = c.personas, publicaciones = c.publicaciones,
              almacen_mb = c.almacen_mb, credito_usd = c.credito_usd,
              paga_hasta = case when c.precio > 0 then date(?, '+' || coalesce((select dias_prueba from plataforma_ajustes where id = 'unica'), 14) || ' days') end
         from plataforma_catalogo c where c.id = ? and plataforma_planes.owner_id = ?`,
    ).bind(dia, alta.plan, espacioId),
    db.prepare("update plataforma_altas set modo = coalesce((select modo from plataforma_catalogo where id = ?), modo) where id = ?").bind(alta.plan, alta.id),
  ];
}

/** El alta por su testigo, sin sesión (la pantalla del enlace). → null si no es un alta. */
export async function altaPorTestigo(db, bruto) {
  if (!bruto) return null;
  const f = await db
    .prepare(
      `select a.id, a.empresa, a.email, a.credito_usd, a.zona_horaria, a.pais, a.catalogo_id, a.origen, a.creada_por, a.expires_at, a.aceptada_at, m.nombre as invita
         from plataforma_altas a left join memberships m on m.user_id = a.creada_por
        where a.token_hash = ?`,
    )
    .bind(await sha256(String(bruto)))
    .first();
  if (!f) return null;
  return {
    id: f.id, empresa: f.empresa, email: f.email, credito: numero(f.credito_usd), zona: zonaValida(f.zona_horaria) ? f.zona_horaria : null, pais: paisValido(f.pais) ? f.pais : null,
    plan: f.catalogo_id || null,
    // La pidió la propia empresa (0098): el enlace llegó a ese correo, y es lo que lo verifica. No se cambia al aceptar.
    correoFijo: f.origen === "registro",
    creadaPor: f.creada_por, invita: f.invita || "Juancito Ads",
    caducada: f.expires_at <= ahora(), aceptada: Boolean(f.aceptada_at),
  };
}

/**
 * Acepta el alta: la persona crea su cuenta y nace SU espacio. El alta se GASTA antes de crear la cuenta (con
 * `aceptada_at is null` como condición): dos pestañas con el mismo enlace no fundan dos espacios. Si crear la cuenta
 * falla (correo repetido, contraseña corta), el alta vuelve a quedar libre.
 */
export async function aceptarAlta(db, bruto, { email, contrasena, nombre, pais = null, zona = null, userAgent = "" }) {
  const alta = await altaPorTestigo(db, bruto);
  if (!alta) throw new Error("Ese enlace no existe.");
  if (alta.aceptada) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");
  if (alta.caducada) throw new Error("Ese enlace ha caducado. Pide uno nuevo.");

  const t = ahora();
  const r = await db.prepare("update plataforma_altas set aceptada_at = ? where id = ? and aceptada_at is null").bind(t, alta.id).run();
  if ((r?.meta?.changes ?? 0) === 0) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");

  let sesion;
  try {
    // Toda empresa nace con su plan, en la MISMA tanda que la cuenta: sin él su IA no tendría más tope que el que ella
    // misma se pusiera. Un alta de antes de 0090 (sin créditos) toma los de por defecto.
    sesion = await crearCuentaConEspacio(db, {
      email: alta.correoFijo ? alta.email : email ?? alta.email, contrasena, nombre, userAgent,
      tambien: (id) => [
        sentenciaPlan(db, id, alta.credito > 0 ? alta.credito : CREDITO_POR_DEFECTO, alta.creadaPor),
        db.prepare("update plataforma_altas set espacio_id = ? where id = ?").bind(id, alta.id),
        ...sentenciasDelPlan(db, id, alta),
      ],
    });
  } catch (e) {
    await db.prepare("update plataforma_altas set aceptada_at = null where id = ? and aceptada_at = ?").bind(alta.id, t).run();
    throw e;
  }
  await registrar(db, sesion.usuario.id, "alta-aceptada", sesion.usuario.ownerId, alta.empresa);
  // Nace con SU MARCA ya creada: una pantalla vacía que pide «crea un cliente» no le dice nada a quien viene por lo
  // suyo. Sin aprobación del cliente final: aquí la marca es de quien la lleva. Si falla, la crea a mano.
  await crearAcceso(db, sesion.usuario.ownerId)
    .insertar("clients", { id: uuid(), name: alta.empresa, aprueba_antes: 0, created_at: t, updated_at: t })
    .catch((e) => console.error("plataforma: no se creó la marca del alta", e));
  const modo = alta.plan ? await db.prepare("select modo from plataforma_altas where id = ?").bind(alta.id).first("modo") : null;
  sesion.usuario = { ...sesion.usuario, empresa: { nombre: alta.empresa, modo: modo === "completo" ? "completo" : "negocio" } };
  // Su país y su hora: lo que dijo la persona al aceptar y, si no, lo que puso quien dio el alta. Su sesión ya los trae.
  const suPais = paisValido(pais) ? pais : alta.pais;
  const suZona = paisValido(pais) ? (zonasDe(pais).includes(zona) ? zona : pais === alta.pais && alta.zona ? alta.zona : zonasDe(pais)[0]) : alta.zona;
  sesion.usuario = { ...sesion.usuario, local: localDelPais(suPais) };
  if (suPais || suZona) {
    const guardar = suZona && suZona !== ZONA_POR_DEFECTO ? suZona : null;
    await crearAcceso(db, sesion.usuario.ownerId).guardar("ajustes_espacio", { id: sesion.usuario.ownerId, zona_horaria: guardar, pais: suPais, created_at: t, updated_at: t })
      .catch((e) => console.error("plataforma: no se guardó el país del alta", e));
    if (guardar) sesion.usuario = { ...sesion.usuario, zona: guardar };
  }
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
// Suspender y borrar una empresa (0096)
// ------------------------------------------------------------

/** Suspende o vuelve a activar una empresa. Suspendida: entra y mira; no crea, no publica, y su Claude no trabaja. */
export async function fijarEstado(db, espacioId, suspendida, userId, motivo = "") {
  const id = String(espacioId ?? "");
  const nombre = await espacioConPlan(db, id);
  await db.batch([
    // Una empresa de antes de los planes no tendría fila que suspender.
    db.prepare("insert or ignore into plataforma_planes (id, owner_id, credito_usd) values (?,?,?)").bind(id, id, CREDITO_POR_DEFECTO),
    db.prepare("update plataforma_planes set estado = ?, motivo = ?, updated_by = ?, updated_at = ? where owner_id = ?")
      .bind(suspendida ? "suspendida" : "activa", suspendida ? String(motivo ?? "").slice(0, 200) : "", userId, ahora(), id),
  ]);
  await registrar(db, userId, suspendida ? "suspendida" : "activada", id, nombre);
  return { suspendida: Boolean(suspendida) };
}

/** Cuántas carpetas de R2 se vacían por petición: cada una son dos llamadas o más, y una petición tiene su tope. */
const LISTAS_POR_TANDA = 15;

/**
 * BORRA una empresa para siempre: sus archivos de R2 y, al final, sus personas (que arrastran todo lo suyo en cascada).
 * Sólo si ya está suspendida y se escribe su nombre tal cual. Va por TANDAS: la pantalla repite mientras conteste
 * `{ hecho: false }`. Los archivos van primero: con la base borrada ya no se sabría cuáles eran.
 */
export async function borrarEmpresa(env, espacioId, nombre, userId) {
  const db = env.DB;
  const id = String(espacioId ?? "");
  const suyo = await espacioConPlan(db, id);
  if (String(nombre ?? "").trim() !== suyo) throw new Error(`Escribe el nombre tal cual: ${suyo}`);
  const plan = await db.prepare("select estado from plataforma_planes where owner_id = ?").bind(id).first();
  if (plan?.estado !== "suspendida") throw new Error("Primero suspéndela: así nada suyo se publica mientras se borra.");

  const [clientes, ajustes] = await Promise.all([
    db.prepare("select id from clients where owner_id = ? order by id").bind(id).all(),
    db.prepare("select firma_logo from ajustes_espacio where owner_id = ?").bind(id).first().catch(() => null),
  ]);
  const carpetas = [
    `canciones/${id}/`, `turnos/${id}/`,
    ...clientes.results.flatMap((c) => [`clientes/${c.id}/`, `reducidas/clientes/${c.id}/`, `cerebro/${c.id}/`]),
  ];
  let listas = 0;
  for (const prefix of carpetas) {
    for (;;) {
      if (listas >= LISTAS_POR_TANDA) return { hecho: false };
      const r = await env.MEDIA.list({ prefix, limit: 1000 });
      const claves = (r.objects ?? []).map((o) => o.key);
      if (!claves.length) break;
      listas += 1;
      await env.MEDIA.delete(claves);
      if (!r.truncated) break;
    }
  }
  if (ajustes?.firma_logo) await env.MEDIA.delete(ajustes.firma_logo).catch(() => {});

  await registrar(db, userId, "borrada", null, suyo);
  await db.batch([
    db.prepare("delete from plataforma_altas where espacio_id = ?").bind(id),
    db.prepare("delete from users where id in (select user_id from memberships where owner_id = ? and user_id <> ?)").bind(id, id),
    db.prepare("delete from users where id = ?").bind(id),
  ]);
  return { hecho: true };
}

// ------------------------------------------------------------
// El negocio de prueba (0099): una empresa de práctica de quien lleva la plataforma
// ------------------------------------------------------------

const NOMBRE_PRUEBA = "Negocio de prueba";

/** El negocio de prueba de esta persona. → { id, nombre } | null. */
export async function negocioDePrueba(db, userId) {
  const f = await db
    .prepare("select p.espacio_id as id, coalesce(a.empresa, '') as nombre from plataforma_pruebas p left join plataforma_altas a on a.espacio_id = p.espacio_id where p.de = ? order by p.created_at desc limit 1")
    .bind(String(userId ?? "")).first().catch(() => null);
  return f?.id ? { id: f.id, nombre: f.nombre || NOMBRE_PRUEBA } : null;
}

/**
 * Lo crea por el MISMO camino que una empresa de verdad (alta + aceptarla: su marca, su método, sus créditos), con una
 * cuenta que nadie puede abrir (correo que no existe, contraseña al azar). Si ya hay uno, es ése. → { id, nombre }.
 */
export async function crearNegocioDePrueba(db, userId, { pais = null } = {}) {
  const ya = await negocioDePrueba(db, userId);
  if (ya) return ya;
  const alta = await crearAlta(db, { empresa: NOMBRE_PRUEBA, credito: CREDITO_POR_DEFECTO, pais, creadaPor: userId });
  const sesion = await aceptarAlta(db, alta.testigo, { email: `prueba-${testigo(8).toLowerCase()}@prueba.invalid`, contrasena: testigo(24), nombre: "Prueba" });
  const id = sesion.usuario.ownerId;
  await db.batch([
    db.prepare("insert or ignore into plataforma_pruebas (espacio_id, de, created_at) values (?,?,?)").bind(id, userId, ahora()),
    // La sesión de esa cuenta no la usa nadie: se entra por la visita.
    db.prepare("delete from sessions where user_id = ?").bind(id),
  ]);
  await registrar(db, userId, "prueba-creada", id, NOMBRE_PRUEBA);
  return { id, nombre: NOMBRE_PRUEBA };
}

/** «Empezar de cero»: se borra entero (filas y archivos) y nace otro. → { id, nombre } | { hecho: false } si aún borra. */
export async function reiniciarNegocioDePrueba(env, userId, opciones = {}) {
  const db = env.DB;
  const ya = await negocioDePrueba(db, userId);
  if (ya) {
    await db.prepare("update plataforma_planes set estado = 'suspendida' where owner_id = ?").bind(ya.id).run();
    const r = await borrarEmpresa(env, ya.id, await espacioConPlan(db, ya.id), userId);
    if (!r.hecho) return { hecho: false };
  }
  return { hecho: true, ...(await crearNegocioDePrueba(db, userId, opciones)) };
}

// ------------------------------------------------------------
// El modo de cada empresa, su contraseña y la ayuda (0095)
// ------------------------------------------------------------

export const MODOS_EMPRESA = Object.freeze(["negocio", "completo"]);

/** Cómo ve la aplicación una empresa. → el modo puesto. */
export async function fijarModo(db, espacioId, modo, userId) {
  const nombre = await espacioDeEmpresa(db, espacioId, "Tu agencia siempre ve la aplicación completa.");
  if (!MODOS_EMPRESA.includes(modo)) throw new Error("Ese modo no existe.");
  const r = await db.prepare("update plataforma_altas set modo = ? where espacio_id = ?").bind(modo, String(espacioId)).run();
  if ((r?.meta?.changes ?? 0) === 0) throw new Error("Ese espacio no entró por un alta: ve la aplicación completa.");
  await registrar(db, userId, "modo", String(espacioId), `${nombre} · ${modo === "negocio" ? "modo negocio" : "aplicación completa"}`);
  return modo;
}

/** Cuánto vive un enlace de contraseña nueva. */
export const HORAS_CONTRASENA = 24;

/**
 * El enlace con el que el FUNDADOR de una empresa pone una contraseña nueva: nadie de su espacio se la puede
 * restablecer, y sin esto quien la olvida se queda fuera para siempre. Sólo empresas (nunca la agencia), un uso, un
 * día, y el que hubiera antes deja de valer. Queda en el registro. → { testigo, expira }
 */
export async function crearEnlaceContrasena(db, espacioId, userId) {
  const nombre = await espacioDeEmpresa(db, espacioId, "La contraseña de tu agencia se cambia en «Mi cuenta».");
  const bruto = testigo(24);
  const expira = enHoras(HORAS_CONTRASENA);
  await db.batch([
    db.prepare("delete from plataforma_contrasenas where user_id = ?").bind(String(espacioId)),
    db.prepare("insert into plataforma_contrasenas (id, token_hash, user_id, creada_por, expires_at, created_at) values (?,?,?,?,?,?)")
      .bind(uuid(), await sha256(bruto), String(espacioId), userId, expira, ahora()),
  ]);
  await registrar(db, userId, "contrasena", String(espacioId), nombre);
  return { testigo: bruto, expira };
}

/** El enlace de contraseña por su testigo, sin sesión. → null si no lo es. */
export async function enlaceContrasenaPorTestigo(db, bruto) {
  if (!bruto) return null;
  const f = await db
    .prepare(
      `select c.id, c.user_id, c.expires_at, c.usada_at, u.email, m.nombre
         from plataforma_contrasenas c join users u on u.id = c.user_id left join memberships m on m.user_id = c.user_id
        where c.token_hash = ?`,
    )
    .bind(await sha256(String(bruto)))
    .first();
  if (!f) return null;
  return { id: f.id, userId: f.user_id, email: f.email, nombre: f.nombre || "", caducada: f.expires_at <= ahora(), aceptada: Boolean(f.usada_at) };
}

/** Pone la contraseña con ese enlace (se GASTA antes de cambiarla) y abre la sesión. → { testigo, usuario } */
export async function usarEnlaceContrasena(db, bruto, { contrasena, userAgent = "" }) {
  const e = await enlaceContrasenaPorTestigo(db, bruto);
  if (!e) throw new Error("Ese enlace no existe.");
  if (e.aceptada) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");
  if (e.caducada) throw new Error("Ese enlace ha caducado. Pide uno nuevo.");
  const t = ahora();
  const r = await db.prepare("update plataforma_contrasenas set usada_at = ? where id = ? and usada_at is null").bind(t, e.id).run();
  if ((r?.meta?.changes ?? 0) === 0) throw new Error("Ese enlace ya se usó. Pide uno nuevo.");
  try {
    const sesion = await ponerContrasena(db, { userId: e.userId, contrasena, userAgent });
    // Los demás enlaces que hubiera pedido (por correo pueden ser varios) mueren con éste.
    await db.prepare("delete from plataforma_contrasenas where user_id = ? and id <> ?").bind(e.userId, e.id).run();
    return sesion;
  } catch (fallo) {
    await db.prepare("update plataforma_contrasenas set usada_at = null where id = ? and usada_at = ?").bind(e.id, t).run();
    throw fallo;
  }
}

/**
 * Lo de la plataforma entera: el WhatsApp de «Ayuda» (sólo cifras, con el país) y el identificador del portafolio de
 * Meta con el que las empresas comparten sus cuentas. "" si no se puso.
 */
export async function leerAyuda(db) {
  const f = await db.prepare("select ayuda_whatsapp, portafolio_meta from plataforma_ajustes where id = 'unica'").first().catch(() => null);
  return { whatsapp: String(f?.ayuda_whatsapp ?? ""), portafolio: String(f?.portafolio_meta ?? "") };
}

export async function fijarAyuda(db, { whatsapp = "", portafolio = "" } = {}, userId) {
  const n = String(whatsapp ?? "").replace(/[\s()+.-]/g, "");
  if (n && !/^\d{8,15}$/.test(n)) throw new Error("Escribe el número completo con el código del país (por ejemplo, 507 y las ocho cifras).");
  const p = String(portafolio ?? "").trim();
  if (p && !/^\d{5,25}$/.test(p)) throw new Error("El identificador del portafolio son sólo números: está en Meta Business Suite → Configuración → Información del negocio.");
  await db
    .prepare(
      `insert into plataforma_ajustes (id, ayuda_whatsapp, portafolio_meta, updated_at) values ('unica', ?, ?, ?)
       on conflict(id) do update set ayuda_whatsapp = excluded.ayuda_whatsapp, portafolio_meta = excluded.portafolio_meta, updated_at = excluded.updated_at`,
    )
    .bind(n, p, ahora())
    .run();
  await registrar(db, userId, "ayuda", null, n ? "WhatsApp puesto" : "sin WhatsApp");
  return { whatsapp: n, portafolio: p };
}

/**
 * «¿Qué hay de nuevo?» (0101): avisos cortos de quien lleva la plataforma para todas las empresas. Las últimas primero.
 * Sin la tabla (migración sin aplicar), ninguna.
 */
export async function leerNovedades(db, limite = 20) {
  const r = await db.prepare("select id, titulo, texto, created_at from plataforma_novedades order by created_at desc limit ?").bind(limite).all().catch(() => ({ results: [] }));
  return (r.results ?? []).map((f) => ({ id: f.id, titulo: f.titulo, texto: f.texto ?? "", fecha: f.created_at }));
}

export async function publicarNovedad(db, { titulo = "", texto = "" } = {}, userId) {
  const t = String(titulo ?? "").trim().slice(0, 80);
  const x = String(texto ?? "").trim().slice(0, 400);
  if (!t) throw new Error("Escribe el título de la novedad.");
  const id = `nov_${crypto.randomUUID()}`;
  await db.prepare("insert into plataforma_novedades (id, titulo, texto, created_at) values (?, ?, ?, ?)").bind(id, t, x, ahora()).run();
  await registrar(db, userId, "novedad", null, t);
  return leerNovedades(db);
}

export async function quitarNovedad(db, id, userId) {
  await db.prepare("delete from plataforma_novedades where id = ?").bind(String(id)).run();
  await registrar(db, userId, "novedad-quitada", null, String(id));
  return leerNovedades(db);
}

/** Lo que una empresa le puede pedir a quien lleva la plataforma con un toque. */
export const PEDIDOS = Object.freeze({
  redes: "ya compartió sus cuentas de Meta con tu portafolio: asígnaselas en Plataforma → Redes.",
  recarga: "pide una recarga de créditos de IA: Plataforma → Recargar.",
  ayuda: "pide ayuda: escríbele.",
});

/**
 * «Avisar a Juancito Ads»: un aviso en la campana de quien lleva la plataforma. Uno por motivo, empresa y día: pulsar
 * diez veces no llena nada. → { avisado, yaEstaba }
 */
export async function pedirALaPlataforma(env, { usuario, pedido }) {
  const motivo = String(pedido?.motivo ?? "");
  // Lo que escribió, en el aviso: «pide ayuda» a secas obligaba a preguntarle qué pasa.
  const dice = String(pedido?.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  const texto = Object.hasOwn(PEDIDOS, motivo) ? PEDIDOS[motivo] : null;
  if (!usuario?.empresa || !texto) throw new Error("Ese aviso no existe.");
  const { results } = await env.DB.prepare("select p.user_id, m.owner_id from plataforma_duenos p join memberships m on m.user_id = p.user_id").all();
  let avisado = false;
  for (const d of results ?? []) {
    const acceso = crearAcceso(env.DB, d.owner_id);
    const nueva = await acceso.insertarSiNoEsta("avisos_dados", { id: `pedido:${motivo}:${usuario.ownerId}:${ahora().slice(0, 10)}`, created_at: ahora() });
    if (!nueva) continue;
    await avisar(env, acceso, {
      para: [d.user_id], tipo: "plataforma", texto: `${usuario.empresa.nombre} ${texto}${dice ? ` Dice: «${dice}»` : ""}`, enlace: "/plataforma",
      por: { userId: usuario.id, nombre: usuario.empresa.nombre },
    });
    avisado = true;
  }
  return { avisado, yaEstaba: !avisado };
}

/** ¿Esta cuenta de PostPeer ya la usa OTRO espacio? La llave es una para todos: una empresa no vincula la de otra. */
export async function cuentaEnOtroEspacio(db, { ownerId, red, externoId }) {
  const f = await db.prepare("select 1 as si from cuentas_sociales where red = ? and externo_id = ? and owner_id <> ? limit 1")
    .bind(String(red), String(externoId), String(ownerId)).first();
  return Boolean(f);
}

// ------------------------------------------------------------
// Créditos de IA (Fase 2, migraciones/d1/0090_plataforma_creditos.sql)
// ------------------------------------------------------------

const guardarPlan = (db, espacioId, credito, userId) => sentenciaPlan(db, espacioId, credito, userId).run();

function sentenciaPlan(db, espacioId, credito, userId) {
  const t = ahora();
  return db
    .prepare(
      `insert into plataforma_planes (id, owner_id, credito_usd, updated_by, created_at, updated_at) values (?,?,?,?,?,?)
       on conflict(id) do update set credito_usd = excluded.credito_usd, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(espacioId, espacioId, credito, userId, t, t);
}

/**
 * El espacio al que se le puede poner plan: existe y NO es el de quien lleva la plataforma (la agencia queda como
 * siempre, sin tope de la plataforma). → su nombre para el registro. Lanza si no se puede.
 */
export async function espacioConPlan(db, espacioId) {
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
// El MÉTODO de la agencia en cada empresa: lo HEREDAN (0093, plataforma_metodo)
//
// Casi todo el método vive en el CÓDIGO (manual_de_pieza, ficha_de_textos, el motor de textos, las recetas de la casa,
// el manual de diseño y del editor de base, el plan de campañas): eso lo tiene cualquier espacio desde el primer día y
// le llega con cada despliegue. Lo que la agencia guarda APARTE, en sus filas, se HEREDA: sus estructuras de guion, sus
// recetas cambiadas, sus plantillas del plan semanal, su manual del editor y su manual de campañas.
//
// Heredar = una copia SUYA de la empresa, con la huella de lo que se le copió (`plataforma_metodo`):
//   · lo que no tiene, se le añade;
//   · lo que no ha tocado (su huella sigue igual) recibe la mejora de la agencia;
//   · lo que cambió es SUYO y no se pisa nunca (tampoco si la agencia lo cambia después).
// Lo que la agencia BORRA no se le borra a la empresa. El cerebro, la marca y los clientes no pasan por aquí: son de
// cada uno. Corre al dar el alta, sola cada rato que la empresa usa el calendario (worker/index.js, `alDiaDelMetodo`)
// y con «Pasarle mi método ahora» en /plataforma.
// ------------------------------------------------------------

const leerObjeto = (t) => { try { const o = typeof t === "string" ? JSON.parse(t) : t; return o && typeof o === "object" ? o : {}; } catch { return {}; } };
const nombreDeEstructura = (datos) => String(leerObjeto(datos).nombre ?? "").trim().toLowerCase();
const huellaDe = (texto) => sha256(String(texto ?? ""));
const manualVacio = (t) => !Object.keys(leerObjeto(t)).length;

/** El espacio de la AGENCIA de una empresa (quien le dio el alta), o null si el espacio no es una empresa de la plataforma. */
export async function agenciaDeEmpresa(db, espacioId) {
  const f = await db
    .prepare(
      `select coalesce(m.owner_id, a.creada_por) as agencia
         from plataforma_altas a left join memberships m on m.user_id = a.creada_por
        where a.espacio_id = ? order by a.created_at desc limit 1`,
    )
    .bind(String(espacioId ?? ""))
    .first()
    .catch(() => null);
  return f?.agencia && f.agencia !== String(espacioId) ? String(f.agencia) : null;
}

/**
 * Pone al día el método heredado de una empresa. → { nuevas, mejoras, suyas } y, por tipo, lo que se le añadió o se le
 * mejoró ({ estructuras, recetas, plantillas, editor, campanas }). Registra sólo si cambió algo (o si `registrarlo`).
 */
export async function sincronizarMetodo(db, { agenciaId, espacioId, userId = null, registrarlo = false }) {
  if (!agenciaId || !espacioId || agenciaId === espacioId) throw new Error("A tu agencia no se le copia su propio método.");
  const de = crearAcceso(db, agenciaId);
  const a = crearAcceso(db, espacioId);
  const t = ahora();
  const hecho = { nuevas: 0, mejoras: 0, suyas: 0, estructuras: 0, recetas: 0, plantillas: 0, editor: 0, campanas: 0 };
  const huellas = new Map((await a.leer("plataforma_metodo", {})).map((f) => [`${f.tipo}|${f.clave}`, f]));

  /**
   * Una pieza: `deAgencia` (el texto de la agencia), `suyo` (el de la empresa, o null si no la tiene), `poner(texto)`
   * para añadirla o mejorarla. Devuelve si la tocó.
   */
  const pieza = async (tipo, clave, cuenta, deAgencia, suyo, poner) => {
    const id = `${espacioId}|${tipo}|${clave}`;
    const previa = huellas.get(`${tipo}|${clave}`);
    const hAgencia = await huellaDe(deAgencia);
    const anotar = async () => {
      if (previa?.huella === hAgencia) return;
      await a.guardar("plataforma_metodo", { id, tipo, clave, huella: hAgencia, created_at: previa?.created_at ?? t, updated_at: t });
    };
    if (suyo === null) {
      await poner(deAgencia, false);
      await anotar();
      hecho.nuevas += 1;
      hecho[cuenta] += 1;
      return;
    }
    const hSuyo = await huellaDe(suyo);
    if (hSuyo === hAgencia) return anotar();
    // No la ha tocado desde la última copia: la mejora de la agencia le llega.
    if (previa && previa.huella === hSuyo) {
      await poner(deAgencia, true);
      await anotar();
      hecho.mejoras += 1;
      hecho[cuenta] += 1;
      return;
    }
    hecho.suyas += 1; // la cambió (o era suya desde antes): manda la suya
  };

  // Las estructuras de guion, por su nombre.
  const suyas = new Map((await a.leer("formulas_ugc", {})).map((f) => [nombreDeEstructura(f.datos), f]));
  for (const f of await de.leer("formulas_ugc", {})) {
    const nombre = nombreDeEstructura(f.datos);
    if (!nombre) continue;
    const suya = suyas.get(nombre) ?? null;
    await pieza("estructura", nombre, "estructuras", f.datos, suya ? suya.datos : null, async (datos, mejora) => {
      if (mejora) await a.actualizar("formulas_ugc", { id: suya.id }, { datos, updated_at: t });
      else await a.insertar("formulas_ugc", { id: uuid(), datos, creada_por: userId, created_at: t, updated_at: t });
    });
  }
  // Las recetas cambiadas y las plantillas del plan, por su id (una por espacio: índice único).
  for (const [tabla, clave, tipo, cuenta] of [["recetas", "receta_id", "receta", "recetas"], ["plantillas_plan", "plantilla_id", "plantilla", "plantillas"]]) {
    const propias = new Map((await a.leer(tabla, {})).map((f) => [f[clave], f]));
    // Una plantilla de plan que la plataforma no le da a esta empresa (0100) no se le copia.
    const fuera = tabla === "plantillas_plan" ? await plantillasOcultasDe(db, espacioId).catch(() => new Set()) : new Set();
    for (const f of await de.leer(tabla, {})) {
      if (fuera.has(f[clave])) continue;
      const suya = propias.get(f[clave]) ?? null;
      await pieza(tipo, f[clave], cuenta, f.datos, suya ? suya.datos : null, async (datos, mejora) => {
        if (mejora) await a.actualizar(tabla, { id: suya.id }, { datos, updated_at: t });
        else await a.insertar(tabla, { id: uuid(), [clave]: f[clave], datos, creado_por: userId, created_at: t, updated_at: t });
      });
    }
  }
  // El manual del editor: la última versión de la agencia. Mejorarlo es una VERSIÓN NUEVA de la empresa (su historial
  // queda), firmada por Juancito Ads.
  const [ultima] = await de.leer("manual_editor_versiones", {}, "version desc", 1);
  if (ultima) {
    const [laSuya] = await a.leer("manual_editor_versiones", {}, "version desc", 1);
    const texto = (v) => JSON.stringify([v.partes ?? "", v.bases ?? ""]);
    await pieza("editor", "manual", "editor", texto(ultima), laSuya ? texto(laSuya) : null, async (_, mejora) => {
      await a.insertar("manual_editor_versiones", {
        id: uuid(), version: (laSuya?.version ?? 0) + 1, partes: ultima.partes, bases: ultima.bases,
        motivo: mejora ? "Lo que mejoró Juancito Ads en su manual." : "El manual de Juancito Ads, al empezar.",
        por: userId, por_nombre: "Juancito Ads", created_at: t,
      });
    });
  }
  // El manual de campañas (con el de diseño dentro).
  const manual = (await de.leerUno("ajustes_espacio", { id: agenciaId }))?.manual_campanas;
  if (!manualVacio(manual)) {
    const ajustes = await a.leerUno("ajustes_espacio", { id: espacioId });
    const propio = manualVacio(ajustes?.manual_campanas) ? null : ajustes.manual_campanas;
    await pieza("campanas", "manual", "campanas", manual, propio, async (texto) => {
      if (ajustes) await a.actualizar("ajustes_espacio", { id: espacioId }, { manual_campanas: texto, updated_at: t });
      else await a.insertar("ajustes_espacio", { id: espacioId, manual_campanas: texto, created_at: t, updated_at: t });
    });
  }

  if (registrarlo || hecho.nuevas || hecho.mejoras) {
    const n = (k, uno, varios) => hecho[k] && `${hecho[k]} ${hecho[k] === 1 ? uno : varios}`;
    const partes = [
      n("estructuras", "estructura de guion", "estructuras de guion"), n("recetas", "receta", "recetas"),
      n("plantillas", "plantilla del plan", "plantillas del plan"), hecho.editor && "el manual del editor", hecho.campanas && "el manual de campañas",
    ].filter(Boolean);
    const detalle = partes.length
      ? `${hecho.mejoras && !hecho.nuevas ? "Al día" : hecho.nuevas && !hecho.mejoras ? "Nuevo" : "Nuevo y al día"}: ${partes.join(", ")}`
      : "Ya lo tenía todo al día";
    await registrar(db, userId ?? agenciaId, "metodo", espacioId, `${detalle}${hecho.suyas ? ` (${hecho.suyas} cambiada${hecho.suyas === 1 ? "" : "s"} por la empresa: se quedan las suyas)` : ""}`);
  }
  return hecho;
}

/** Lo de antes (Fase 3b): copiar el método es ponerlo al día. */
export const copiarMetodo = sincronizarMetodo;

/** «Pasarle mi método ahora» de /plataforma: a una empresa (nunca a la agencia). */
export async function copiarMetodoA(db, { agenciaId, espacioId, userId }) {
  const nombre = await espacioDeEmpresa(db, espacioId, "A tu agencia no se le copia su propio método.");
  return { empresa: nombre, ...(await sincronizarMetodo(db, { agenciaId, espacioId: String(espacioId), userId, registrarlo: true })) };
}

// Cuándo se puso al día por última vez cada empresa, en ESTE isolate: así la herencia sola cuesta una vuelta cada
// MINUTOS_METODO por empresa activa, y la agencia (que no es empresa) una consulta en ese rato.
const alDia = new Map();
const MINUTOS_METODO = 10;

/**
 * La herencia SOLA: lo llama worker/index.js en segundo plano (`waitUntil`) con cada petición de una sesión. Si el
 * espacio es una empresa de la plataforma y hace rato que no se puso al día, se pone. No lanza.
 */
export async function alDiaDelMetodo(db, espacioId) {
  const id = String(espacioId ?? "");
  if (!id || (alDia.get(id) ?? 0) > Date.now()) return null;
  alDia.set(id, Date.now() + MINUTOS_METODO * 60_000);
  try {
    const agenciaId = await agenciaDeEmpresa(db, id);
    if (!agenciaId) return null;
    return await sincronizarMetodo(db, { agenciaId, espacioId: id });
  } catch (e) {
    console.error("plataforma: no se puso al día el método", e?.message ?? e);
    return null;
  }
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

/** Cada cuánto se busca «Lo mejor» por rubro en una empresa (semana, quincena o mes): lo fija la plataforma. */
export async function rubroCadaDe(db, espacioId) {
  const f = await db.prepare("select rubro_cada from lo_mejor_ajustes where id = ?").bind(String(espacioId ?? "")).first();
  return ["semana", "quincena", "mes"].includes(f?.rubro_cada) ? f.rubro_cada : "mes";
}

/**
 * Deja apagadas en una empresa justo esas funciones y esos modelos del Estudio (lo que no venga, encendido). Sin nada
 * apagado, se borra su fila: vuelve a tenerlo todo. A la agencia no se le apaga nada. → lo que queda apagado.
 */
export async function fijarFunciones(db, espacioId, { funciones = [], modelos = [], rubroCada = "" } = {}, userId) {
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
  // Las tendencias apagadas salen también de la cola del cron (el interruptor del espacio): sin esto, las palabras que
  // ya tenía seguirían gastando cada semana.
  await db
    .prepare(
      `insert into lo_mejor_ajustes (id, owner_id, tiktok_tendencias, updated_at) values (?,?,?,?)
       on conflict(id) do update set tiktok_tendencias = excluded.tiktok_tendencias, updated_at = excluded.updated_at`,
    )
    .bind(id, id, limpias.funciones.includes("tendencias") ? 0 : 1, t)
    .run();
  // «Lo mejor» por rubro gasta los mismos créditos: apagada la función, se apaga en sus clientes (no vuelve sola: al
  // encenderla de nuevo, la empresa lo enciende cuando quiera). Y cada cuánto se busca lo fija la plataforma.
  if (limpias.funciones.includes("tendencias")) await db.prepare("update rubro_ajustes set activo = 0, updated_at = ? where owner_id = ?").bind(t, id).run();
  if (["semana", "quincena", "mes"].includes(rubroCada)) await db.prepare("update lo_mejor_ajustes set rubro_cada = ?, updated_at = ? where id = ?").bind(rubroCada, t, id).run();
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
  // Una empresa con UNA marca: la página, el Instagram y la cuenta publicitaria van solos a ella. Con varias, escoge.
  const marcas = await empresa.leerColumnas("clients", ["id"], {}, "created_at asc", 2);
  const unica = marcas.length === 1 ? marcas[0].id : null;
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

  // Una cuenta por red y marca: si se dan dos Instagram, o la marca ya tiene el suyo, no se escoge por ella.
  const cuantas = (red) => pedidasRedes.filter((k) => deLaAgencia.get(k)?.red === red).length;
  const libre = (hay, red) => cuantas(red) === 1 && !hay.some((x) => x.red === red && x.client_id && !(esCopia(x) && !pedidasRedes.includes(claveRed(x))));
  for (const clave of pedidasRedes) {
    const c = deLaAgencia.get(clave);
    const previa = previasRedes.get(clave);
    await empresa.guardar("cuentas_sociales", {
      id: `${id}:${c.red}:${c.externo_id}`, red: c.red, externo_id: c.externo_id, nombre: c.nombre ?? "", usuario: c.usuario ?? "",
      avatar: c.avatar ?? "", pagina_id: c.pagina_id ?? null, token_cifrado: c.token_cifrado, refresh_cifrado: null, expira: c.expira ?? null,
      client_id: previa ? previa.client_id ?? null : libre(copias, c.red) ? unica : null,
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
      client_id: previa ? previa.client_id ?? null : pedidosAnuncios.length === 1 ? unica : null, created_at: previa?.created_at ?? t, updated_at: t,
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

// ------------------------------------------------------------
// El CATÁLOGO (0100): los estilos que la plataforma publica para las empresas y a quién se le da cada uno —a todos, a
// unos planes o a una empresa suelta—, y lo mismo para las plantillas de plan. Lo puro (limpiar, juntar con los de
// fábrica, decidir quién ve qué), en src/lib/catalogoPlataforma.js. Quien reparte las mejoras y retira lo que se quitó
// de los kits de las empresas, worker/lib/catalogoEstilos.js. Ninguno lleva etiqueta de «básico» o «premium».
// ------------------------------------------------------------

const todas = async (consulta) => (await consulta.all().catch(() => ({ results: [] }))).results ?? [];

/** Las filas del catálogo: estilos, reglas de plantillas y las excepciones de todas las empresas. */
export async function leerCatalogo(db) {
  const [estilos, plantillas, excepciones] = await Promise.all([
    todas(db.prepare("select id, datos, activo, planes, updated_at from plataforma_estilos order by created_at asc")),
    todas(db.prepare("select plantilla_id, activo, planes from plataforma_plantillas")),
    todas(db.prepare("select espacio_id, tipo, clave, estado from plataforma_excepciones")),
  ]);
  return { estilos: catalogoDeEstilos(estilos), plantillas, excepciones };
}

/** De un espacio: su plan, si lo ve todo (la agencia o un espacio de antes de las altas) y sus excepciones por tipo. */
async function situacionDeCatalogo(db, ownerId) {
  const id = String(ownerId ?? "");
  const [f, ex] = await Promise.all([
    db.prepare(
      `select (select catalogo_id from plataforma_planes where owner_id = ?) as plan,
              exists (select 1 from plataforma_altas where espacio_id = ?) as empresa,
              exists (select 1 from plataforma_duenos where user_id = ?) as agencia`,
    ).bind(id, id, id).first().catch(() => null),
    todas(db.prepare("select tipo, clave, estado from plataforma_excepciones where espacio_id = ?").bind(id)),
  ]);
  const de = (tipo) => new Map(ex.filter((x) => x.tipo === tipo).map((x) => [x.clave, x.estado]));
  return { planId: f?.plan ?? "", todo: !f || !f.empresa || Boolean(f.agencia), estilos: de("estilo"), plantillas: de("plantilla") };
}

/** Los estilos que ve un espacio (los de fábrica y los publicados que le tocan), con sus reglas. La agencia, todos. */
export async function estilosDeEspacio(db, ownerId) {
  const [filas, sit] = await Promise.all([
    todas(db.prepare("select id, datos, activo, planes, updated_at from plataforma_estilos order by created_at asc")),
    situacionDeCatalogo(db, ownerId),
  ]);
  return estilosParaEspacio(catalogoDeEstilos(filas), { planId: sit.planId, excepciones: sit.estilos, todo: sit.todo });
}

/** Las plantillas de plan que este espacio NO ve → Set de ids. */
export async function plantillasOcultasDe(db, ownerId) {
  const [reglas, sit] = await Promise.all([
    todas(db.prepare("select plantilla_id, activo, planes from plataforma_plantillas")),
    situacionDeCatalogo(db, ownerId),
  ]);
  return plantillasOcultas(reglas, { planId: sit.planId, excepciones: sit.plantillas, todo: sit.todo });
}

/** Los planes pedidos (por id o por nombre; «todos» o vacío = todos) → sus ids. Uno que no existe es un error. */
async function idsDePlanes(db, planes) {
  if (planes === undefined) return undefined;
  const pedidos = (Array.isArray(planes) ? planes : [planes]).map((x) => String(x ?? "").trim()).filter(Boolean);
  if (!pedidos.length || pedidos.some((x) => /^tod[oa]s$/i.test(x))) return [];
  const hay = await todas(db.prepare("select id, nombre from plataforma_catalogo"));
  const norm = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return [...new Set(pedidos.map((x) => {
    const p = hay.find((h) => h.id === x) ?? hay.find((h) => norm(h.nombre) === norm(x));
    if (!p) throw new Error(`No hay un plan «${x}». Los que hay: ${hay.map((h) => h.nombre).join(", ") || "ninguno todavía (se crean en Plataforma → Cobro)"}.`);
    return p.id;
  }))];
}

/**
 * Publica un estilo o corrige uno (sólo lo que venga: lo demás se queda). Con un id de fábrica («ef-…») guarda lo
 * corregido de ése (`restaurar: true` lo devuelve a como venía). `activo` y `planes` dicen a quién se le da.
 * → { estilo, anterior } (como salen de `leerCatalogo`).
 */
export async function guardarEstiloCatalogo(db, entrada = {}, userId = null) {
  const id = String(entrada.id ?? "");
  const t = ahora();
  const fila = id ? await db.prepare("select id, datos, activo, planes from plataforma_estilos where id = ?").bind(id).first() : null;
  const previos = (() => { try { return JSON.parse(fila?.datos ?? "{}"); } catch { return {}; } })();
  const anterior = id ? (await leerCatalogo(db)).estilos.find((e) => e.id === id) ?? null : null;
  const planes = await idsDePlanes(db, entrada.planes);
  const activo = typeof entrada.activo === "boolean" ? Number(entrada.activo) : fila ? fila.activo : 1;
  let datos;
  let idFinal = id;
  if (esDeFabrica(id)) {
    datos = entrada.restaurar === true ? {} : cambiosDeFabrica({ ...previos, ...entrada });
  } else {
    if (id && (!esDePlataforma(id) || !fila)) throw new Error(`No hay un estilo «${id}» en el catálogo.`);
    const limpio = limpiarEstiloPlataforma({ ...previos, ...entrada, id: id || undefined, archivos: previos.archivos ?? [], muestra: entrada.muestra ?? previos.muestra ?? "" });
    if (!limpio) throw new Error("El estilo necesita un nombre y al menos un tipo de pieza.");
    if (!id) {
      const n = await db.prepare("select count(*) as n from plataforma_estilos where id like 'pe-%'").first();
      if (numero(n?.n) >= MAX_ESTILOS_PLATAFORMA) throw new Error(`El catálogo lleva como mucho ${MAX_ESTILOS_PLATAFORMA} estilos: quita uno antes.`);
    }
    idFinal = limpio.id;
    const { id: _id, ...resto } = limpio;
    datos = resto;
  }
  await db
    .prepare(
      `insert into plataforma_estilos (id, datos, activo, planes, updated_by, created_at, updated_at) values (?,?,?,?,?,?,?)
       on conflict(id) do update set datos = excluded.datos, activo = excluded.activo, planes = excluded.planes, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(idFinal, JSON.stringify(datos), activo, JSON.stringify(planes ?? (() => { try { return JSON.parse(fila?.planes ?? "[]"); } catch { return []; } })()), userId, t, t)
    .run();
  const estilo = (await leerCatalogo(db)).estilos.find((e) => e.id === idFinal);
  if (userId) await registrar(db, userId, anterior ? "estilo-cambiado" : "estilo-publicado", null, `«${estilo.nombre}»${estilo.activo ? "" : " · apagado"}${estilo.planes.length ? ` · ${estilo.planes.length} ${estilo.planes.length === 1 ? "plan" : "planes"}` : ""}`);
  return { estilo, anterior };
}

/** Pone en un estilo publicado sus archivos o su muestra (lo demás no se toca). → el estilo. */
export async function ponerArchivosDeEstilo(db, id, { archivos, muestra } = {}) {
  const fila = esDePlataforma(id) ? await db.prepare("select datos from plataforma_estilos where id = ?").bind(id).first() : null;
  if (!fila && !esDeFabrica(id)) throw new Error("Ese estilo no está en el catálogo.");
  let datos = {};
  if (fila) { try { datos = JSON.parse(fila.datos); } catch { datos = {}; } } else {
    const f = await db.prepare("select datos from plataforma_estilos where id = ?").bind(id).first();
    try { datos = JSON.parse(f?.datos ?? "{}"); } catch { datos = {}; }
  }
  if (archivos !== undefined && esDePlataforma(id)) datos.archivos = archivos;
  if (muestra !== undefined) datos.muestra = String(muestra ?? "");
  const t = ahora();
  await db
    .prepare("insert into plataforma_estilos (id, datos, created_at, updated_at) values (?,?,?,?) on conflict(id) do update set datos = excluded.datos, updated_at = excluded.updated_at")
    .bind(id, JSON.stringify(datos), t, t)
    .run();
  return (await leerCatalogo(db)).estilos.find((e) => e.id === id);
}

/** Quita del catálogo un estilo publicado (uno de fábrica no se quita: se apaga). → el que había. */
export async function quitarEstiloCatalogo(db, id, userId = null) {
  if (esDeFabrica(id)) throw new Error("Los de fábrica no se quitan: apágalo (activo: false) y dejan de verlo.");
  const anterior = (await leerCatalogo(db)).estilos.find((e) => e.id === id);
  if (!anterior) throw new Error(`No hay un estilo «${id}» en el catálogo.`);
  await db.batch([
    db.prepare("delete from plataforma_estilos where id = ?").bind(id),
    db.prepare("delete from plataforma_excepciones where tipo = 'estilo' and clave = ?").bind(id),
  ]);
  if (userId) await registrar(db, userId, "estilo-quitado", null, `«${anterior.nombre}»`);
  return anterior;
}

/**
 * Lo de UNA empresa: `poner` (se le da aunque su plan no lo traiga), `quitar` (no se le da) y `normal` (vuelve a lo
 * que diga su plan). `tipo`: "estilo" o "plantilla". → sus excepciones de ese tipo { si: [], no: [] }.
 */
export async function fijarExcepciones(db, espacioId, tipo, { poner = [], quitar = [], normal = [] } = {}, userId = null) {
  if (!["estilo", "plantilla"].includes(tipo)) throw new Error("Tipo desconocido.");
  const nombre = await espacioDeEmpresa(db, espacioId, "Tu agencia lo ve todo: esto es para las empresas.");
  const id = String(espacioId);
  const t = ahora();
  const claves = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x ?? "").trim()).filter((x) => x && x.length <= 60))].slice(0, 120);
  const pasos = [
    ...claves(poner).map((c) => [c, "si"]), ...claves(quitar).map((c) => [c, "no"]),
  ].map(([c, estado]) => db
    .prepare(
      `insert into plataforma_excepciones (espacio_id, tipo, clave, estado, updated_by, updated_at) values (?,?,?,?,?,?)
       on conflict(espacio_id, tipo, clave) do update set estado = excluded.estado, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(id, tipo, c, estado, userId, t));
  for (const c of claves(normal)) pasos.push(db.prepare("delete from plataforma_excepciones where espacio_id = ? and tipo = ? and clave = ?").bind(id, tipo, c));
  if (pasos.length) await db.batch(pasos);
  const filas = await todas(db.prepare("select clave, estado from plataforma_excepciones where espacio_id = ? and tipo = ?").bind(id, tipo));
  const hecho = { si: filas.filter((f) => f.estado === "si").map((f) => f.clave), no: filas.filter((f) => f.estado === "no").map((f) => f.clave) };
  if (userId && pasos.length) await registrar(db, userId, tipo === "estilo" ? "estilos-de-empresa" : "planes-de-empresa", id, `${nombre} · ${hecho.si.length} de más, ${hecho.no.length} de menos`);
  return hecho;
}

/** A quién se le da una plantilla de plan (por su id): encendida o no, y para qué planes (vacío = todos). */
export async function fijarReglaPlantilla(db, plantillaId, { activo, planes } = {}, userId = null) {
  const id = String(plantillaId ?? "").trim();
  if (!id || id.length > 60) throw new Error("Falta la plantilla.");
  const fila = await db.prepare("select activo, planes from plataforma_plantillas where plantilla_id = ?").bind(id).first();
  const ids = await idsDePlanes(db, planes);
  const a = typeof activo === "boolean" ? Number(activo) : fila ? fila.activo : 1;
  const p = ids ?? (() => { try { return JSON.parse(fila?.planes ?? "[]"); } catch { return []; } })();
  if (a === 1 && !p.length) await db.prepare("delete from plataforma_plantillas where plantilla_id = ?").bind(id).run();
  else {
    await db
      .prepare(
        `insert into plataforma_plantillas (plantilla_id, activo, planes, updated_by, updated_at) values (?,?,?,?,?)
         on conflict(plantilla_id) do update set activo = excluded.activo, planes = excluded.planes, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      ).bind(id, a, JSON.stringify(p), userId, ahora()).run();
  }
  if (userId) await registrar(db, userId, "plan-de-contenido", null, `«${id}» · ${a ? (p.length ? `${p.length} ${p.length === 1 ? "plan" : "planes"}` : "para todos") : "apagada"}`);
  return { id, activo: a === 1, planes: p };
}

/** Las empresas (no la agencia), con su plan: para repartir y para la pantalla. → [{ id, nombre, planId, prueba }] */
export async function empresasDelCatalogo(db) {
  const filas = await todas(db.prepare(
    `select a.espacio_id as id, a.empresa as nombre, (select catalogo_id from plataforma_planes where owner_id = a.espacio_id) as plan,
            exists (select 1 from plataforma_pruebas pr where pr.espacio_id = a.espacio_id) as prueba
       from plataforma_altas a
      where a.espacio_id is not null and not exists (select 1 from plataforma_duenos d where d.user_id = a.espacio_id)
      group by a.espacio_id order by min(a.created_at) asc`,
  ));
  return filas.map((f) => ({ id: f.id, nombre: f.nombre || "", planId: f.plan ?? "", prueba: Boolean(f.prueba) }));
}
