// ============================================================
// /api/plataforma — todas las empresas, para quien lleva la plataforma (Fase 1)
//
//   GET    /api/plataforma/espacios        La lista: cada empresa con personas, clientes, gasto de 30 días, actividad
//   GET    /api/plataforma/espacios/<id>   El detalle de una, SÓLO LECTURA (queda en el rastro si no es la propia)
//   GET    /api/plataforma/registro        El rastro: qué se miró y qué altas se dieron
//   GET    /api/plataforma/altas           Las altas (pendientes, aceptadas, vencidas)
//   POST   /api/plataforma/altas           { empresa, email? } → { id, testigo, expira }: el enlace del emprendedor
//   DELETE /api/plataforma/altas/<id>      Quitar un alta sin usar
//   PUT    /api/plataforma/espacios/<id>/creditos  { credito } → el plan: los créditos de IA al mes (Fase 2)
//   POST   /api/plataforma/espacios/<id>/recargas  { usd } → el plan: créditos de más sólo para este mes
//   GET    /api/plataforma/espacios/<id>/redes     Lo que ve el Meta de la agencia y qué tiene esa empresa (Fase 3)
//   PUT    /api/plataforma/espacios/<id>/redes     { redes, anuncios } → deja en la empresa justo esas (copias)
//   GET    /api/plataforma/espacios/<id>/funciones { funciones, modelos }: lo que tiene apagado (0092)
//   PUT    /api/plataforma/espacios/<id>/funciones { funciones, modelos } → deja apagado justo eso
//   PUT    /api/plataforma/espacios/<id>/estado    { suspendida, motivo? }: mira lo suyo, pero no crea ni publica (0096)
//   POST   /api/plataforma/espacios/<id>/borrar    { nombre } → { hecho }: para siempre, por tandas, sólo si está suspendida
//   PUT    /api/plataforma/espacios/<id>/modo      { modo } «negocio» (menú corto) o «completo» (0095)
//   POST   /api/plataforma/espacios/<id>/contrasena → { testigo, expira }: el enlace de contraseña nueva del fundador
//   POST   /api/plataforma/altas/<id>/renovar      → { testigo, expira }: otro enlace para un alta vencida
//   GET    /api/plataforma/ayuda · PUT { whatsapp, portafolio }: lo que ven las empresas para pedir ayuda y dar sus redes
//   POST   /api/plataforma/espacios/<id>/metodo    Le copia lo que le falte del método guardado de la agencia
//
// Para cualquier otra persona, 404: ni siquiera se cuenta que esto existe. La lógica (y el SQL) en
// worker/lib/plataforma.js; el enlace del alta lo contesta /api/invitacion/<testigo> (worker/rutas/equipo.js).
// ============================================================

import { json, error, sinContenido, cuerpo, noEncontrado } from "../lib/respuesta.js";
import {
  listarEspacios, detalleEspacio, listarRegistro, registrar, listarAltas, crearAlta, cancelarAlta,
  renovarAlta, fijarModo, crearEnlaceContrasena, leerAyuda, fijarAyuda, fijarEstado, borrarEmpresa, fijarCredito, recargar, portafolio, asignarPortafolio, funcionesDe, fijarFunciones, copiarMetodoA,
} from "../lib/plataforma.js";
import { difundir } from "../lib/vivo.js";

export async function rutasPlataforma(req, env, { partes, metodo, usuario }) {
  if (!usuario?.plataforma) return noEncontrado("Ruta");
  const [, seccion, id, sub] = partes;
  const db = env.DB;

  if (seccion === "espacios" && !id && metodo === "GET") {
    return json({ espacios: await listarEspacios(db), propio: usuario.ownerId });
  }
  if (seccion === "espacios" && id && (sub === "creditos" || sub === "recargas")) {
    if (metodo !== (sub === "creditos" ? "PUT" : "POST")) return noEncontrado("Ruta");
    const datos = (await cuerpo(req)) ?? {};
    try {
      const plan = sub === "creditos"
        ? await fijarCredito(db, id, datos.credito, usuario.id)
        : await recargar(db, id, datos.usd, usuario.id);
      return json({ plan });
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && sub === "redes") {
    try {
      if (metodo === "GET") return json(await portafolio(env, { agenciaId: usuario.ownerId, espacioId: id }));
      if (metodo !== "PUT") return noEncontrado("Ruta");
      const { redes, anuncios } = (await cuerpo(req)) ?? {};
      const hecho = await asignarPortafolio(env, { agenciaId: usuario.ownerId, espacioId: id, redes, anuncios, userId: usuario.id });
      // La pantalla de esa empresa (Ajustes, Anuncios) relee sus cuentas sin recargar.
      difundir(env, id, { tipo: "ajustes", por: { userId: usuario.id, nombre: "Meta", color: "#1877F2" } });
      return json(hecho);
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && sub === "metodo" && metodo === "POST") {
    try {
      const hecho = await copiarMetodoA(db, { agenciaId: usuario.ownerId, espacioId: id, userId: usuario.id });
      difundir(env, id, { tipo: "formulas-ugc", por: { userId: usuario.id, nombre: "Juancito Ads", color: "#1E90FF" } });
      return json(hecho);
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && sub === "funciones") {
    try {
      if (metodo === "GET") return json({ apagadas: await funcionesDe(db, id) });
      if (metodo !== "PUT") return noEncontrado("Ruta");
      const { funciones, modelos } = (await cuerpo(req)) ?? {};
      const apagadas = await fijarFunciones(db, id, { funciones, modelos }, usuario.id);
      // Las pantallas abiertas de esa empresa vuelven a pedir la sesión (y con ella lo apagado) sin recargar.
      difundir(env, id, { tipo: "plan", por: { userId: usuario.id, nombre: "Juancito Ads", color: "#1E90FF" } });
      return json({ apagadas });
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && ((sub === "estado" && metodo === "PUT") || (sub === "borrar" && metodo === "POST"))) {
    const b = (await cuerpo(req)) ?? {};
    try {
      if (sub === "borrar") return json(await borrarEmpresa(env, id, b.nombre, usuario.id));
      const estado = await fijarEstado(db, id, b.suspendida === true, usuario.id, b.motivo);
      difundir(env, id, { tipo: "plan", por: { userId: usuario.id, nombre: "Juancito Ads", color: "#1E90FF" } });
      return json(estado);
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && sub === "modo" && metodo === "PUT") {
    try {
      const modo = await fijarModo(db, id, ((await cuerpo(req)) ?? {}).modo, usuario.id);
      difundir(env, id, { tipo: "plan", por: { userId: usuario.id, nombre: "Juancito Ads", color: "#1E90FF" } });
      return json({ modo });
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && sub === "contrasena" && metodo === "POST") {
    try {
      return json(await crearEnlaceContrasena(db, id, usuario.id), 201);
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "espacios" && id && !sub && metodo === "GET") {
    const detalle = await detalleEspacio(db, id);
    if (!detalle) return noEncontrado("Espacio");
    if (id !== usuario.ownerId) await registrar(db, usuario.id, "ver-espacio", id, detalle.empresa || detalle.fundador);
    return json(detalle);
  }
  if (seccion === "registro" && metodo === "GET") return json(await listarRegistro(db));

  if (seccion === "altas" && !id && metodo === "GET") return json(await listarAltas(db));
  if (seccion === "altas" && !id && metodo === "POST") {
    const { empresa, email, credito, pais, zona } = (await cuerpo(req)) ?? {};
    try {
      return json(await crearAlta(db, { empresa, email, credito, pais, zona, creadaPor: usuario.id }), 201);
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "ayuda" && !id && metodo === "GET") return json(await leerAyuda(db));
  if (seccion === "ayuda" && !id && metodo === "PUT") {
    try {
      return json(await fijarAyuda(db, (await cuerpo(req)) ?? {}, usuario.id));
    } catch (e) {
      return error(e.message, 400);
    }
  }
  if (seccion === "altas" && id && sub === "renovar" && metodo === "POST") {
    const alta = await renovarAlta(db, id, usuario.id);
    return alta ? json(alta, 201) : noEncontrado("Alta");
  }
  if (seccion === "altas" && id && metodo === "DELETE") {
    return (await cancelarAlta(db, id, usuario.id)) ? sinContenido() : noEncontrado("Alta");
  }
  return noEncontrado("Ruta");
}
