// ============================================================
// El equipo — quién más entra en este espacio
//
// DOS PUERTAS, Y NO SE PARECEN
//
//   · `rutasEquipo` va DETRÁS de la sesión: la usa quien ya está dentro
//     para ver el equipo, invitar y sacar a alguien.
//
//   · `rutaInvitacionPublica` va DELANTE, con lo público, junto al
//     enlace de aprobación. Quien abre una invitación no tiene cuenta
//     —ese es el sentido de invitarlo—, así que exigir sesión aquí
//     dejaría el enlace inservible para todo el mundo menos para quien
//     no lo necesita.
//
// QUIÉN PUEDE INVITAR
//
// Sólo `admin`. No por jerarquía, sino porque invitar es dar acceso a
// todos los clientes de la agencia: es la única acción de esta
// aplicación que reparte llaves, y conviene que tenga un solo dueño.
// El papel se lee de la sesión, jamás del cuerpo de la petición.
// ============================================================

import { sinCupo } from "../lib/suscripciones.js";
import { json, error, sinContenido, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { uuid, testigo, sha256, ahora, enHoras } from "../lib/ids.js";
import {
  HORAS_INVITACION, aceptarInvitacion, invitacionPorTestigo, expulsarDelEspacio, cookieSesion, clientesPermitidos,
  cambiarContrasena, restablecerContrasena, sesionesDe, cerrarSesionDe, contarIntentos, direccionDe, TEXTO_INTENTOS,
} from "../lib/sesion.js";
import { difundir, firma } from "../lib/vivo.js";
import { reasignarTrabajoDe } from "../lib/equipo.js";
import { altaPorTestigo, aceptarAlta, enlaceContrasenaPorTestigo, usarEnlaceContrasena } from "../lib/plataforma.js";

const COLOR_VALIDO = /^#[0-9a-fA-F]{6}$/;
const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** La ficha pública de un miembro. El hash de su contraseña no sale de D1. */
const salidaMiembro = (m) => ({
  userId: m.user_id,
  nombre: m.nombre,
  color: m.color,
  rol: m.rol,
  soloLectura: m.solo_lectura === 1,
  clientes: clientesPermitidos(m.clientes),
  // Encender anuncios y gastar: el administrador siempre; los demás, si él se lo dio (y no son de sólo lectura).
  puedeLanzar: m.rol === "admin" || (m.solo_lectura !== 1 && m.puede_lanzar === 1),
  desde: m.created_at,
});

/**
 * El papel que se enseña, a partir de las tres columnas: administrador,
 * editor, colaborador (sólo algunos clientes) o sólo lectura.
 */
const PAPELES = ["admin", "editor", "colaborador", "lectura"];

/** Lo que se guarda para un papel. `clientes` sólo cuenta para el colaborador. */
function columnasDePapel(papel, clientes) {
  if (papel === "admin") return { rol: "admin", solo_lectura: 0, clientes: null };
  if (papel === "lectura") return { rol: "editor", solo_lectura: 1, clientes: null };
  if (papel === "colaborador") {
    const lista = Array.isArray(clientes) ? [...new Set(clientes.map(String))].slice(0, 200) : [];
    return { rol: "editor", solo_lectura: 0, clientes: JSON.stringify(lista) };
  }
  return { rol: "editor", solo_lectura: 0, clientes: null };
}

/** Una invitación, sin su testigo: en la base sólo está el SHA-256. */
const salidaInvitacion = (i) => ({
  id: i.id,
  email: i.email,
  nombre: i.nombre,
  rol: i.rol,
  soloLectura: i.solo_lectura === 1,
  clientes: clientesPermitidos(i.clientes),
  creada: i.created_at,
  caduca: i.expires_at,
  aceptada: Boolean(i.aceptada_at),
});

export async function rutasEquipo(req, env, ctx) {
  const { acceso, partes, metodo, usuario } = ctx;
  const [, , sub, subId] = ["", ...partes];
  const esAdmin = usuario.rol === "admin";

  // ---- GET /api/equipo ----
  if (!sub && metodo === "GET") {
    const miembros = await acceso.leer("memberships", {}, "created_at asc");
    // Las invitaciones pendientes sólo las ve quien puede crearlas: para
    // el resto del equipo son ruido, y llevan el correo de alguien que
    // todavía no ha aceptado estar aquí.
    const invitaciones = esAdmin ? await acceso.leer("invitaciones", {}, "created_at desc") : [];
    return json({
      miembros: miembros.map(salidaMiembro),
      invitaciones: invitaciones.filter((i) => !i.aceptada_at).map(salidaInvitacion),
      yo: { userId: usuario.id, rol: usuario.rol, nombre: usuario.nombre, color: usuario.color, puedeLanzar: Boolean(usuario.puedeLanzar) },
    });
  }

  // ---- GET /api/equipo/yo/sesiones · DELETE /api/equipo/yo/sesiones/:id ---- dónde tengo la cuenta abierta
  if (sub === "yo" && subId === "sesiones") {
    if (metodo === "GET" && !partes[3]) return json(await sesionesDe(env.DB, req, usuario.id));
    if (metodo === "DELETE" && partes[3]) return (await cerrarSesionDe(env.DB, usuario.id, partes[3])) ? sinContenido() : noEncontrado("Sesión");
    return noEncontrado("Ruta");
  }

  // ---- PUT /api/equipo/yo/contrasena ---- cambiar la mía (también quien es de sólo lectura: es suya)
  if (sub === "yo" && subId === "contrasena" && metodo === "PUT") {
    const { actual, nueva } = (await cuerpo(req)) ?? {};
    if ((await contarIntentos(env.DB, [[`contrasena:${usuario.id}`, 10]])).pasado) return error(TEXTO_INTENTOS, 429);
    const r = await cambiarContrasena(env.DB, req, usuario.id, actual, nueva);
    if (!r.ok) return error(r.error, 400);
    return json({ ok: true, cerradas: r.cerradas });
  }

  // ---- POST /api/equipo/miembro/:userId/contrasena ---- el administrador le pone una temporal a quien la olvidó
  if (sub === "miembro" && partes[3] === "contrasena" && metodo === "POST") {
    if (!esAdmin) return error("Sólo quien administra el espacio puede restablecer contraseñas.", 403);
    if (subId === usuario.id) return error("Tu propia contraseña la cambias en «Mi cuenta».", 400);
    const r = await restablecerContrasena(env.DB, usuario.ownerId, subId);
    if (!r.ok) return error(r.error, r.estado ?? 400);
    return json({ temporal: r.temporal });
  }

  // ---- PUT /api/equipo/yo ---- cómo me ven los demás
  if (sub === "yo" && !subId && metodo === "PUT") {
    const { nombre, color } = (await cuerpo(req)) ?? {};
    const cambios = {};
    if (typeof nombre === "string" && nombre.trim()) cambios.nombre = nombre.trim().slice(0, 60);
    if (typeof color === "string" && COLOR_VALIDO.test(color)) cambios.color = color;
    if (!Object.keys(cambios).length) return error("No hay nada que cambiar");

    // Acotado por `user_id` Y por el espacio: sin lo segundo, bastaría
    // mandar el id de otra persona para renombrarla.
    const n = await acceso.actualizar("memberships", { user_id: usuario.id }, cambios);
    if (!n) return noEncontrado("Miembro");

    // Sus tareas siguen siendo suyas: van por `asignado_id`, y el nombre
    // que se enseña se pone al día.
    if (cambios.nombre) {
      await acceso.actualizar("client_tasks", { asignado_id: usuario.id }, { assigned_to: cambios.nombre });
      await acceso.actualizar("quick_tasks", { asignado_id: usuario.id }, { assigned_to: cambios.nombre });
    }
    const fila = await acceso.leerUno("memberships", { user_id: usuario.id });
    difundir(env, usuario.ownerId, { tipo: "miembro", miembro: salidaMiembro(fila), por: firma(usuario, req) });
    return json(salidaMiembro(fila));
  }

  // ---- POST /api/equipo/invitacion ----
  if (sub === "invitacion" && metodo === "POST") {
    if (!esAdmin) return error("Sólo quien administra el espacio puede invitar.", 403);

    const { email = "", nombre = "", rol = "editor", papel = null, clientes = null } = (await cuerpo(req)) ?? {};
    const limpio = String(email).trim().toLowerCase();
    if (limpio && !EMAIL_VALIDO.test(limpio)) return error("Ese correo no es válido.");
    const elegido = papel ?? rol;
    if (!PAPELES.includes(elegido)) return error("Ese papel no existe.");
    const columnas = columnasDePapel(elegido, clientes);
    // Las personas que incluye su plan (0098), contando a quien ya tiene un enlace por usar. La agencia no tiene límite.
    const [gente, enlaces] = await Promise.all([acceso.leerColumnas("memberships", ["user_id"]), acceso.leer("invitaciones")]);
    const lleno = await sinCupo(acceso, "personas", gente.length + enlaces.filter((i) => !i.aceptada_at && i.expires_at > ahora()).length);
    if (lleno) return error(lleno, 403);

    // El testigo se devuelve UNA vez, aquí. En la base queda su huella,
    // así que ni una consulta ni un volcado pueden reconstruir el
    // enlace: si se pierde, se invita otra vez.
    const bruto = testigo(24);
    const fila = {
      id: uuid(),
      token_hash: await sha256(bruto),
      email: limpio,
      nombre: String(nombre).trim().slice(0, 60),
      rol: columnas.rol,
      solo_lectura: columnas.solo_lectura,
      clientes: columnas.clientes,
      creada_por: usuario.id,
      expires_at: enHoras(HORAS_INVITACION),
      aceptada_at: null,
      created_at: ahora(),
    };
    await acceso.insertar("invitaciones", fila);

    difundir(env, usuario.ownerId, { tipo: "invitacion", invitacion: salidaInvitacion(fila), por: firma(usuario, req) });
    return json({ testigo: bruto, invitacion: salidaInvitacion(fila) }, 201);
  }

  // ---- DELETE /api/equipo/invitacion/:id ----
  if (sub === "invitacion" && metodo === "DELETE") {
    if (!esAdmin) return error("Sólo quien administra el espacio puede retirar invitaciones.", 403);
    const n = await acceso.borrar("invitaciones", { id: subId });
    if (!n) return noEncontrado("Invitación");
    difundir(env, usuario.ownerId, { tipo: "invitacion:fuera", id: subId, por: firma(usuario, req) });
    return sinContenido();
  }

  // ---- PUT /api/equipo/miembro/:userId/lanzar ---- { puede: bool } dar o quitar el permiso de lanzar anuncios
  if (sub === "miembro" && partes[3] === "lanzar" && metodo === "PUT") {
    if (!esAdmin) return error("Sólo quien administra el espacio da el permiso de lanzar anuncios.", 403);
    const { puede } = (await cuerpo(req)) ?? {};
    if (typeof puede !== "boolean") return error("Falta decir si puede o no.");
    const miembro = await acceso.leerUno("memberships", { user_id: subId });
    if (!miembro) return noEncontrado("Miembro");
    if (miembro.rol === "admin") return error("Quien administra ya puede lanzar: no hace falta dárselo.", 400);
    if (miembro.solo_lectura === 1 && puede) return error("Alguien de sólo lectura no puede lanzar: cámbiale antes el papel.", 400);
    await acceso.actualizar("memberships", { user_id: subId }, { puede_lanzar: puede ? 1 : 0 });
    const fila = await acceso.leerUno("memberships", { user_id: subId });
    difundir(env, usuario.ownerId, { tipo: "miembro", miembro: salidaMiembro(fila), por: firma(usuario, req) });
    return json(salidaMiembro(fila));
  }

  // ---- PUT /api/equipo/miembro/:userId ---- cambiar el papel
  if (sub === "miembro" && metodo === "PUT") {
    if (!esAdmin) return error("Sólo quien administra el espacio puede cambiar papeles.", 403);
    if (subId === usuario.id) return error("No puedes cambiar tu propio papel: pídeselo a otra persona que administre.", 400);
    const { papel, clientes = null } = (await cuerpo(req)) ?? {};
    if (!PAPELES.includes(papel)) return error("Ese papel no existe.");
    if (subId === usuario.ownerId) return error("Quien fundó el espacio es siempre administrador.", 400);
    const n = await acceso.actualizar("memberships", { user_id: subId }, columnasDePapel(papel, clientes));
    if (!n) return noEncontrado("Miembro");
    const fila = await acceso.leerUno("memberships", { user_id: subId });
    difundir(env, usuario.ownerId, { tipo: "miembro", miembro: salidaMiembro(fila), por: firma(usuario, req) });
    return json(salidaMiembro(fila));
  }

  // ---- DELETE /api/equipo/miembro/:userId ----
  if (sub === "miembro" && metodo === "DELETE") {
    if (!esAdmin) return error("Sólo quien administra el espacio puede sacar a alguien.", 403);
    if (subId === usuario.id) return error("No puedes sacarte a ti mismo.", 400);

    // Su trabajo no se queda sin dueño: sus publicaciones y tareas pasan a quien lo saca (worker/lib/equipo.js).
    const miembro = await acceso.leerUno("memberships", { user_id: subId });
    try {
      const n = await expulsarDelEspacio(env.DB, usuario.ownerId, subId);
      if (!n) return noEncontrado("Miembro");
    } catch (e) {
      return error(e.message, 400);
    }
    await reasignarTrabajoDe(env, acceso, { userId: subId, nombre: miembro?.nombre ?? "", a: { id: usuario.id, nombre: usuario.nombre } });

    difundir(env, usuario.ownerId, { tipo: "miembro:fuera", userId: subId, por: firma(usuario, req) });
    return sinContenido();
  }

  return noEncontrado("Ruta");
}

/**
 * El enlace de invitación, sin sesión.
 *
 * GET cuenta quién invita y a qué; POST crea la cuenta y deja la sesión
 * abierta, para que quien acepta entre directo y no tenga que escribir
 * la contraseña que acaba de inventar.
 */
export async function rutaInvitacionPublica(req, env, { partes, metodo }) {
  const bruto = partes[1] ?? "";
  // Crear una cuenta cuesta (la huella de la contraseña) y aquí no hay sesión: con tope, por dirección.
  if (metodo === "POST" && (await contarIntentos(env.DB, [[`invitacion:${direccionDe(req)}`, 20]])).pasado) return error(TEXTO_INTENTOS, 429);

  // El mismo enlace sirve para el ALTA de una empresa (worker/lib/plataforma.js): si el testigo no es de una
  // invitación al equipo, se mira si es de un alta. La invitación entra en el espacio de quien invita; el alta funda
  // uno nuevo, de quien la acepta.
  const inv = await invitacionPorTestigo(env.DB, bruto);
  if (!inv) return rutaAltaPublica(req, env, { bruto, metodo });

  if (metodo === "GET") {
    // El `ownerId` NO sale: es el identificador del espacio, y quien
    // todavía no ha entrado no tiene por qué recibirlo.
    return json({
      email: inv.email,
      nombre: inv.nombre,
      rol: inv.rol,
      invita: inv.invita,
      caducada: inv.caducada,
      aceptada: inv.aceptada,
    });
  }

  if (metodo === "POST") {
    const { email, password, nombre } = (await cuerpo(req)) ?? {};
    try {
      const sesion = await aceptarInvitacion(env.DB, bruto, {
        email,
        contrasena: password,
        nombre,
        userAgent: req.headers.get("User-Agent") ?? "",
      });
      difundir(env, sesion.usuario.ownerId, {
        tipo: "miembro",
        miembro: {
          userId: sesion.usuario.id,
          nombre: sesion.usuario.nombre,
          color: sesion.usuario.color,
          rol: sesion.usuario.rol,
          desde: ahora(),
        },
        por: firma(sesion.usuario),
      });
      return json({ usuario: sesion.usuario }, 201, { "Set-Cookie": cookieSesion(sesion.testigo) });
    } catch (e) {
      // Los errores de aquí son del enlace, no del servidor: caducado,
      // ya usado, correo repetido. Se cuentan tal cual porque quien los
      // lee es quien puede resolverlos.
      return error(e.message, 400);
    }
  }

  return noEncontrado("Ruta");
}

/** El enlace de alta de una empresa: GET cuenta quién da la cuenta y para qué empresa; POST crea la cuenta y su espacio. */
async function rutaAltaPublica(req, env, { bruto, metodo }) {
  if (metodo === "GET") {
    const alta = await altaPorTestigo(env.DB, bruto);
    if (!alta) return rutaContrasenaPublica(req, env, { bruto, metodo });
    return json({
      alta: true, empresa: alta.empresa, email: alta.email, nombre: "", rol: "admin",
      invita: alta.invita, caducada: alta.caducada, aceptada: alta.aceptada, correoFijo: alta.correoFijo, pais: alta.pais, zona: alta.zona,
    });
  }
  if (metodo === "POST") {
    if (!(await altaPorTestigo(env.DB, bruto))) return rutaContrasenaPublica(req, env, { bruto, metodo });
    const { email, password, nombre, pais, zona } = (await cuerpo(req)) ?? {};
    try {
      const sesion = await aceptarAlta(env.DB, bruto, {
        email, contrasena: password, nombre, pais, zona, userAgent: req.headers.get("User-Agent") ?? "",
      });
      return json({ usuario: sesion.usuario }, 201, { "Set-Cookie": cookieSesion(sesion.testigo) });
    } catch (e) {
      return error(e.message, 400);
    }
  }
  return noEncontrado("Ruta");
}

/** El enlace de CONTRASEÑA NUEVA del fundador de una empresa (0095): GET dice de qué cuenta es; POST la pone y entra. */
async function rutaContrasenaPublica(req, env, { bruto, metodo }) {
  const enlace = await enlaceContrasenaPorTestigo(env.DB, bruto);
  if (!enlace) return noEncontrado("Invitación");
  if (metodo === "GET") {
    return json({ contrasena: true, email: enlace.email, nombre: enlace.nombre, caducada: enlace.caducada, aceptada: enlace.aceptada });
  }
  if (metodo === "POST") {
    try {
      const sesion = await usarEnlaceContrasena(env.DB, bruto, {
        contrasena: ((await cuerpo(req)) ?? {}).password, userAgent: req.headers.get("User-Agent") ?? "",
      });
      return json({ usuario: sesion.usuario }, 201, { "Set-Cookie": cookieSesion(sesion.testigo) });
    } catch (e) {
      return error(e.message, 400);
    }
  }
  return noEncontrado("Ruta");
}
