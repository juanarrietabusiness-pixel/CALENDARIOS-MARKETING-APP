// ============================================================
// /api/anuncios — Meta Ads: cuentas, campañas, estadísticas y crear
//
//   GET  /estado                                   Conexión, permisos y cuentas publicitarias
//   POST /cuentas/sincronizar                      Releer /me/adaccounts (admin)
//   PUT  /cuentas/:id { clientId }                 Asignar una cuenta a un cliente
//   GET  /clientes/:c/campanas?rango=30            Campañas con sus cifras
//   GET  /clientes/:c/campanas/:id?rango=30        Conjuntos, anuncios y día a día
//   GET  /clientes/:c/estadisticas?rango=30        La cuenta: total y día a día
//   POST /clientes/:c/campanas { borrador }        Crear, TODO en pausa
//   POST /clientes/:c/campanas/:id/activar         Quien puede lanzar (admin o permiso en Equipo), con { confirmado: true }
//   POST /clientes/:c/campanas/:id/pausar          Cualquiera que pueda escribir
//   GET  /clientes/:c/ciudades?q=&pais=            Buscar ciudades para el público
//   GET  /clientes/:c/pixeles                      Píxeles de la cuenta
//   GET  /clientes/:c/intereses?q=                 Buscar intereses de Meta (conjuntos por intereses)
//   GET  /clientes/:c/publicos                     Públicos de la cuenta (personalizados y similares)
//   POST /clientes/:c/publicos { tipo, dias?, pixelId?, origenId?, filas?, confirmado? }  Crear uno (no gasta; la lista de
//                                                  clientes pide `confirmado` y llega cifrada; worker/lib/publicosAnuncios.js)
//   GET|POST /clientes/:c/formularios { formulario, confirmado }   Los formularios de Meta de su página
//   GET  /clientes/:c/local                        La dirección del local, como la tiene su página de Facebook
//   POST /clientes/:c/similares { origenId, pais, porcentaje }  Crear un público similar (no gasta)
//   GET|POST /clientes/:c/revision { conIA? }       La revisión 3Q de lo que corre en el Ads Manager (worker/lib/revision3q.js)
//   PUT  /clientes/:c/etapas { campanaId, etapa }  La etapa de una campaña cuyo nombre no la dice
//   GET  /revision/pendientes                      Mi día: los clientes con cuenta sin revisar hace 6 días o más
//   GET  /revision/agencia                         «Anuncios» de la agencia: cada cliente, su número mágico y lo grave (sólo D1)
//   POST /clientes/:c/diagnostico { costoMax?, conIA? }   El de antes: la misma revisión con la forma de entonces.
//                                                  Sin costoMax, el número mágico de los números del negocio
//   POST /clientes/:c/revision-previa              La revisión antes de publicar un borrador: luces en verde, amarillo y rojo (sólo lee)
//   POST /clientes/:c/objetos/:id/pausar           Pausar un conjunto o un anuncio de la cuenta del cliente
//   POST /clientes/:c/conjuntos/:id/presupuesto { diario, confirmado }  Subir o bajar (quien puede lanzar, confirmando)
//   POST /clientes/:c/conjuntos/:id/anuncios { anuncio, revisados?, reemplazaA?, encender?, confirmado }  Un anuncio nuevo en un
//                                                  conjunto que ya corre, o en lugar de uno viejo (worker/lib/anuncioEnConjunto.js):
//                                                  nace en pausa; lo rojo, 422; sin `confirmado`, 409 con el resumen
//   POST /clientes/:c/conjuntos/:id/anuncios/revisar { anuncio, revisados? }  Su revisión con luces y el destino del conjunto (sólo lee)
//   GET|POST /clientes/:c/borradores · PUT|DELETE /clientes/:c/borradores/:id   Borradores de campaña (0086)
//   GET  /columnas · POST /columnas · PUT|DELETE /columnas/:id   Conjuntos de columnas y métricas propias (0085)
//   GET  /manual · PUT /manual                     El «Manual de campañas de la agencia» (el estratega lo lee)
//   POST /estratega { clientId?, externo?, … }     El plan de una campaña (IA; no toca Meta)
//   GET  /planes?cliente= · POST /planes · DELETE /planes/:id   Los planes guardados
//   GET  /clientes/:c/medios                       Estudio + publicaciones del cliente
//   POST /clientes/:c/medio { clave }              Subirlo a Meta (imagen: hash; video: id)
//   GET  /clientes/:c/video/:id                    ¿Terminó Meta de procesar el video?
//   GET  /clientes/:c/historial                    Quién creó, activó o pausó qué
//   GET  /clientes/:c/informes                     Los informes de anuncios y lo que decide la agencia del cliente
//   PUT  /clientes/:c/ajustes-informe { automatico, mostrarCosto }   Automático el día 1 y el costo por defecto
//   POST /clientes/:c/informes { mes, mostrarCosto }   Generar o regenerar (lee Meta + IA)
//   GET  /clientes/:c/informes/:mes                Uno entero
//   POST /clientes/:c/informes/:mes/compartir { compartido, mostrarCosto }   El enlace del cliente
//   DELETE /clientes/:c/informes/:mes
//   GET|PUT /clientes/:c/negocio · POST /clientes/:c/negocio/proponer   Los números del negocio (worker/lib/negocio.js)
//   GET|PUT /clientes/:c/ciclo?mes=                El plan de campañas y su guía de montaje (worker/lib/planCampanas.js)
//   GET  /clientes/:c/recorrido                    Los cinco pasos de sus anuncios y por cuál va (sólo D1; worker/lib/recorridoAnuncios.js)
//   GET /clientes/:c/en-pauta · GET|POST /clientes/:c/para-pautar   Qué está en pauta y qué pautar (worker/lib/enPauta.js)
//   GET|PUT /clientes/:c/cuadro · POST /clientes/:c/cuadro/proponer   «¿A quién no le estás hablando?»: el cuadro
//                                                  persona × mensaje (sólo D1), asignar a mano y que la IA proponga
//                                                  (worker/lib/cuadroPersonas.js)
//   (y sin sesión, en worker/index.js: GET /api/publico-informe-anuncios/:testigo)
//
// ACTIVAR ES DEL SERVIDOR, NO DE LA PANTALLA. La pantalla enseña un
// diálogo con el presupuesto y las fechas y pide escribir ACTIVAR; aquí
// se exige poder lanzar —el administrador, o quien él dejó en Equipo— (403) y `confirmado: true` —el
// booleano, no algo que lo parezca— (409, con el resumen para el
// diálogo). Un asistente, un MCP o una petición a mano tampoco se lo saltan.
// ============================================================

import { conCuenta, asignarCuentaACliente, ErrorCuenta } from "../lib/cuentasAnuncios.js";
import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { difundir, firma } from "../lib/vivo.js";
import { ahora, uuid } from "../lib/ids.js";
import { ErrorMeta, metaConfigurado } from "../lib/meta.js";
import { conexionEfectiva, DELEGADA } from "../lib/plataforma.js";
import {
  ErrorAnuncios, mensajeAnuncios, conexionMeta, cuentaPublica, sincronizarCuentasAnuncios, clienteYCuenta,
  listarCampanas, campanaDeLaCuenta, detalleCampana, estadisticasCuenta, buscarCiudades, pixelesDeLaCuenta,
  mediosDelCliente, prepararMedio, estadoVideo, crearCampana, apuntar, cambiarEstado,
  buscarIntereses, crearSimilar, objetoDeLaCuenta, datosDeBorrador, pausarObjeto, presupuestoDeConjunto, activarConAnuncios, anunciosPorEncender, objetoParaActivar, resumenDeActivar,
  campanaPublica, detallePublico, cambioDePresupuesto, exigirPermisos, resumenDeCampana,
} from "../lib/anuncios.js";
import { whatsappsDelCliente, whatsappGuardado } from "../lib/whatsappAnuncios.js";
import { rangoInsights, RANGOS, permisosAnunciosQueFaltan } from "../../src/lib/anuncios.js";
import { ErrorIA } from "../lib/cerebro/ia.js";
import { ErrorEstratega, leerManual, guardarManual, armarPlan, listarPlanes, guardarPlan, borrarPlan } from "../lib/estratega.js";
import { fechaEnZona, sumarDias } from "../../src/lib/agenda.js";
import {
  generarInformeAnuncios, ajustesInforme, guardarAjustesInforme, resumenInformeAnuncios, contenidoInforme,
} from "../lib/informeAnuncios.js";
import { testigo as nuevoTestigo } from "../lib/ids.js";
import { rutasNegocio } from "../lib/negocio.js";
import { rutasRevision, rutasRevisionGlobal, rutaDiagnostico } from "../lib/revision3q.js";
import { rutasCiclo } from "../lib/planCampanas.js";
import { recorridoDelCliente } from "../lib/recorridoAnuncios.js";
import { revisarBorrador } from "../lib/revisionPrevia.js";
import { agregarAnuncio, revisarAnuncioSuelto } from "../lib/anuncioEnConjunto.js";
import { leerPublicos, crearPublico, avisoDePublico, formulariosDelCliente, crearFormulario, localDeLaPagina } from "../lib/publicosAnuncios.js";
import { rutasEnPauta } from "../lib/enPauta.js";
import { rutasCuadro } from "../lib/cuadroPersonas.js";
import { COLUMNAS } from "../../src/lib/arbolCampanas.js";
import { ErrorFormula, limpiarMetrica, limpiarColumnas } from "../../src/lib/columnasAnuncios.js";

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };

/** El rango pedido y las fechas que cubre (para rellenar los días sin gasto). */
function rangoDe(url, cuenta) {
  const q = url.searchParams;
  const r = rangoInsights({ rango: Number(q.get("rango")) || 30, desde: q.get("desde") ?? "", hasta: q.get("hasta") ?? "" });
  if (r.time_range) {
    const t = JSON.parse(r.time_range);
    return { r, periodo: { desde: t.since, hasta: t.until } };
  }
  const dias = Object.values(RANGOS).find((x) => x.preset === r.date_preset)?.dias ?? 30;
  // `last_Nd` son los N días anteriores a hoy, sin hoy, en la zona de la cuenta.
  const hoy = fechaEnZona(new Date(), cuenta?.zona_horaria || "America/Panama");
  return { r, periodo: { desde: sumarDias(hoy, -dias), hasta: sumarDias(hoy, -1) } };
}

export async function rutasAnuncios(req, env, { acceso, usuario, partes, metodo }) {
  try {
    return await atender(req, env, { acceso, usuario, partes, metodo });
  } catch (e) {
    if (e instanceof ErrorAnuncios || e instanceof ErrorCuenta) return json({ error: e.message, ...(e.datos ?? {}) }, e.estado);
    if (e instanceof ErrorEstratega || e instanceof ErrorIA) return error(e.message, e.estado ?? 502);
    if (e instanceof ErrorMeta) return error(mensajeAnuncios(e), e.transitorio ? 503 : 502, e);
    throw e;
  }
}

/** Lo de un cliente que no depende de una cuenta publicitaria. */
const SIN_CUENTA = new Set(["negocio", "ajustes-informe", "etapas", "para-pautar"]);

async function atender(req, env, { acceso: delEspacio, usuario, partes, metodo }) {
  let acceso = delEspacio;
  const [, grupo, id, sub, subId, accion] = partes;
  const url = new URL(req.url);
  const esAdmin = usuario?.rol === "admin";

  if (grupo === "estado" && metodo === "GET") {
    const propia = metaConfigurado(env) ? await acceso.leerUno("integracion_meta", { id: acceso.ownerId }) : null;
    // Por el portafolio (0091): los permisos son los de la conexión de la agencia, y no se conceden desde aquí.
    const fila = propia?.delegada_de ? await conexionEfectiva(env.DB, propia) : propia;
    const permisos = fila?.permisos ? leerJSON(fila.permisos, null) : null;
    const cuentas = await acceso.leer("cuentas_anuncios", {}, "nombre asc");
    return json({
      configurado: metaConfigurado(env),
      conectado: Boolean(fila),
      delegada: Boolean(propia?.delegada_de),
      permisos,
      faltan: fila ? permisosAnunciosQueFaltan(permisos) : null,
      puedeConceder: esAdmin && !propia?.delegada_de,
      cuentas: cuentas.map(cuentaPublica),
    });
  }

  if (grupo === "cuentas" && id === "sincronizar" && metodo === "POST") {
    if (!esAdmin) return error("Sólo el administrador actualiza las cuentas publicitarias", 403);
    const conexion = await conexionMeta(env, acceso);
    // Releer /me/adaccounts con el token de la agencia traería TODAS sus cuentas publicitarias a este espacio.
    if (conexion.delegada) return error(DELEGADA, 409);
    const total = await sincronizarCuentasAnuncios(env, acceso, await exigirPermisos(conexion));
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json({ ok: true, total });
  }

  if (grupo === "cuentas" && id && metodo === "PUT") {
    const cuenta = await acceso.leerUno("cuentas_anuncios", { id });
    if (!cuenta) return noEncontrado("Cuenta publicitaria");
    const { clientId = null } = (await cuerpo(req)) ?? {};
    if (clientId && !(await acceso.leerUno("clients", { id: clientId }))) return noEncontrado("Cliente");
    // Un cliente puede tener varias (0111): asignar una más no le quita las que ya tenía.
    const asignada = await asignarCuentaACliente(acceso, cuenta, clientId || null);
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json(cuentaPublica(asignada));
  }

  // ---- El estratega: no toca Meta (no hace falta cuenta publicitaria) ----
  // El manual lo escriben quienes ven toda la agencia (admin, o editor sin clientes asignados).
  const editaAgencia = esAdmin || (usuario?.rol === "editor" && !Array.isArray(usuario?.clientes));
  if (grupo === "columnas") return await rutasColumnas(req, env, { acceso, usuario, id, metodo });
  if (grupo === "manual" && metodo === "GET") return json(await leerManual(acceso));
  if (grupo === "manual" && metodo === "PUT") {
    if (!editaAgencia) return error("El manual de campañas lo cambian el administrador y los editores de la agencia.", 403);
    const manual = await guardarManual(acceso, (await cuerpo(req)) ?? {});
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json(manual);
  }
  if (grupo === "estratega" && metodo === "POST") {
    const datos = (await cuerpo(req)) ?? {};
    let cliente = null;
    if (datos.clientId) {
      cliente = await acceso.leerUno("clients", { id: datos.clientId });
      if (!cliente) return noEncontrado("Cliente");
    } else if (Array.isArray(usuario?.clientes)) {
      // Un colaborador sólo trabaja con sus clientes.
      return error("Escoge uno de tus clientes.", 403);
    }
    return json(await armarPlan(env, acceso, cliente, datos));
  }
  if (grupo === "planes" && metodo === "GET") return json(await listarPlanes(acceso, url.searchParams.get("cliente") || null));
  if (grupo === "planes" && !id && metodo === "POST") {
    const datos = (await cuerpo(req)) ?? {};
    if (datos.clienteId && !(await acceso.leerUno("clients", { id: datos.clienteId }))) return noEncontrado("Cliente");
    return json(await guardarPlan(acceso, datos, usuario), 201);
  }
  if (grupo === "planes" && id && metodo === "DELETE") return (await borrarPlan(acceso, id)) ? json({ ok: true }) : noEncontrado("Plan");

  // ---- Mi día: los clientes cuyas campañas toca revisar (la revisión 3Q, worker/lib/revision3q.js) ----
  if (grupo === "revision") return await rutasRevisionGlobal(req, env, { acceso, accion: id, metodo });

  if (grupo !== "clientes" || !id) return noEncontrado("Ruta");

  // La cuenta publicitaria (worker/lib/cuentasAnuncios.js): `?cuenta=act_…`. Desde aquí `acceso` está puesto en ella y
  // lo de las demás no se ve ni se toca. Sin decir cuál: al leer, la primera; al cambiar algo con varias, 409 con las
  // que hay. Los números del negocio, los ajustes del informe y la etapa de una campaña no son de una cuenta.
  const pedida = url.searchParams.get("cuenta") ?? "";
  const deQueCuenta = await conCuenta(acceso, id, pedida, { exigir: metodo !== "GET" && !SIN_CUENTA.has(sub) });
  acceso = deQueCuenta.acceso;

  // Activar, antes de nada: el permiso no depende ni del cliente ni de lo que diga Meta. Lo tiene el
  // administrador y quien él haya dejado lanzar en Equipo (`puede_lanzar`, 0086); nunca alguien de sólo lectura.
  const puedeLanzar = Boolean(usuario?.puedeLanzar) || esAdmin;
  if (sub === "campanas" && accion === "activar" && metodo === "POST" && !puedeLanzar) {
    return error("No tienes permiso para lanzar anuncios: activar empieza a gastar dinero del cliente. Pídeselo a quien administra (Equipo).", 403);
  }
  if (sub === "objetos" && accion === "activar" && metodo === "POST" && !puedeLanzar) {
    return error("No tienes permiso para encender conjuntos y anuncios: encender gasta dinero del cliente. Pídeselo a quien administra (Equipo).", 403);
  }
  if (sub === "conjuntos" && accion === "presupuesto" && metodo === "POST" && !puedeLanzar) {
    return error("No tienes permiso para cambiar el presupuesto: es dinero del cliente. Pídeselo a quien administra (Equipo).", 403);
  }

  // ---- Los borradores de campaña (0086): viven en D1, no piden cuenta ni Meta ----
  if (sub === "borradores") return await rutasBorradores(req, env, { acceso, usuario, clientId: id, borradorId: subId, metodo });

  // ---- El informe de anuncios: se puede abrir (y ajustar) sin cuenta asignada todavía ----
  if (sub === "informes" || sub === "ajustes-informe") return await rutasInforme(req, env, { acceso, usuario, clientId: id, sub, mes: subId, accion, metodo });
  // ---- Los números del negocio (Marca): tampoco piden cuenta asignada ----
  if (sub === "negocio") return await rutasNegocio(req, env, { acceso, usuario, clientId: id, accion: subId, metodo });
  // ---- La revisión 3Q (Resultados → Anuncios): lee lo que corre en el Ads Manager; el diagnóstico de antes es ella ----
  if (sub === "revision" || sub === "etapas") return await rutasRevision(req, env, { acceso, usuario, clientId: id, sub, metodo });
  if (sub === "diagnostico" && metodo === "POST") return await rutaDiagnostico(req, env, { acceso, usuario, clientId: id });
  // ---- El plan de campañas: se monta en el Ads Manager, así que tampoco pide cuenta ----
  if (sub === "ciclo") return await rutasCiclo(req, env, { acceso, usuario, clientId: id, metodo });
  // ---- El recorrido de cinco pasos (worker/lib/recorridoAnuncios.js): sólo D1, tampoco pide cuenta ----
  if (sub === "recorrido" && metodo === "GET") {
    const { cliente, cuenta } = await clienteYCuenta(acceso, id, { exigirCuenta: false });
    return json(await recorridoDelCliente(env, acceso, cliente, cuenta));
  }
  // ---- Cerrar el ciclo (worker/lib/enPauta.js): lo que está en pauta (sólo D1) y lo que conviene pautar ----
  if (sub === "en-pauta" || sub === "para-pautar") {
    // Sin decir cuenta (el calendario): lo que está en pauta en CUALQUIERA de las del cliente.
    return await rutasEnPauta(req, env, { acceso: pedida ? acceso : delEspacio, usuario, clientId: id, sub, metodo });
  }
  // ---- El cuadro persona × mensaje (Anuncios → Crear): con lo que ya hay en D1, sin cuenta ni Meta ----
  if (sub === "cuadro") return await rutasCuadro(req, env, { acceso, usuario, clientId: id, accion: subId, metodo });

  // ---- De un cliente ----
  const { cliente, cuenta } = await clienteYCuenta(acceso, id, { exigirCuenta: sub !== "historial" && sub !== "medios" });

  if (sub === "historial" && metodo === "GET") {
    const filas = await acceso.leer("historial_anuncios", { client_id: cliente.id }, "created_at desc", 100);
    return json(filas.map((h) => ({
      id: h.id, campanaId: h.campana_id, accion: h.accion, nombre: h.nombre, cuando: h.created_at, detalle: leerJSON(h.detalle, {}),
    })));
  }

  if (sub === "medios" && metodo === "GET") return json(await mediosDelCliente(acceso, cliente.id));

  // La revisión antes de publicar (worker/lib/revisionPrevia.js): las luces del borrador. Sólo LEE (D1, Meta y el
  // enlace del anuncio); no crea ni cambia nada. Meta es opcional: sin conexión o sin permisos, sale con lo guardado
  // (los precios del catálogo, la página, el enlace) y lo que depende de Meta queda «revísalo tú».
  if (sub === "revision-previa" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    if (!b.borrador || typeof b.borrador !== "object") return error("Falta el borrador de la campaña");
    let deMeta = null;
    try { deMeta = await exigirPermisos(await conexionMeta(env, acceso)); } catch { /* sin Meta: lo guardado basta */ }
    return json(await revisarBorrador(env, acceso, { cliente, cuenta, borrador: b.borrador, token: deMeta }));
  }

  const conexion = await conexionMeta(env, acceso);
  const token = await exigirPermisos(conexion);

  if (sub === "campanas" && !subId && metodo === "GET") {
    const { r, periodo } = rangoDe(url, cuenta);
    const [campanas, registros] = await Promise.all([
      listarCampanas(env, token, cuenta, r),
      acceso.leer("campanas_anuncios", { client_id: cliente.id }),
    ]);
    const porId = new Map(registros.map((x) => [x.campana_id, x]));
    return json({
      cuenta: cuentaPublica(cuenta), periodo,
      campanas: campanas.map((c) => campanaPublica(c, cuenta.moneda, porId.get(String(c.id)))),
    });
  }

  if (sub === "estadisticas" && metodo === "GET") {
    const { r, periodo } = rangoDe(url, cuenta);
    const { total, dias } = await estadisticasCuenta(env, token, cuenta, r);
    return json({ moneda: cuenta.moneda, periodo, total, dias });
  }

  if (sub === "campanas" && subId && !accion && metodo === "GET") {
    const c = await campanaDeLaCuenta(env, token, cuenta, subId);
    if (!c) return noEncontrado("Campaña");
    const { r, periodo } = rangoDe(url, cuenta);
    const d = await detalleCampana(env, token, c.id, r);
    return json({ periodo, ...detallePublico(d, cuenta.moneda), dias: d.dias });
  }

  if (sub === "campanas" && !subId && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    if (!b.borrador || typeof b.borrador !== "object") return error("Falta el borrador de la campaña");
    const fila = await crearCampana(env, token, acceso, { cliente, cuenta, borrador: b.borrador, usuario });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({
      id: fila.campana_id, nombre: fila.nombre, estado: fila.estado,
      ...(fila.enCampana ? { enCampana: true } : {}),
      ...(fila.retoquesSinApagar ? { retoquesSinApagar: true } : {}),
      // Qué quedó en Meta, qué no y qué falta a mano (se volvió a leer la campaña recién creada).
      ...(fila.comprobacion ? { comprobacion: fila.comprobacion } : {}),
    }, 201);
  }

  if (sub === "campanas" && subId && (accion === "activar" || accion === "pausar") && metodo === "POST") {
    const activar = accion === "activar";
    const c = await campanaDeLaCuenta(env, token, cuenta, subId);
    if (!c) return noEncontrado("Campaña");
    const resumen = resumenDeCampana(c, cuenta.moneda);
    const b = (await cuerpo(req)) ?? {};
    if (activar && b.confirmado !== true) {
      return json({
        error: "Activar gasta dinero: confirma el presupuesto y las fechas.",
        confirmar: { campana: c.name ?? "", resumen, moneda: cuenta.moneda },
      }, 409);
    }
    const registro = await acceso.leerUno("campanas_anuncios", { campana_id: String(c.id), client_id: cliente.id });
    const status = await cambiarEstado(env, token, { campanaId: String(c.id), registro, activar });
    if (registro) {
      await acceso.actualizar("campanas_anuncios", { id: registro.id }, {
        estado: status, updated_at: ahora(), ...(activar ? { activada_por: usuario.nombre ?? usuario.id, activada_at: ahora() } : {}),
      });
    }
    await apuntar(acceso, { clientId: cliente.id, campanaId: c.id, accion, usuario, detalle: { nombre: c.name ?? "", resumen } });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ok: true, estado: status });
  }

  // ---- Lo que propone la revisión 3Q y se hace aquí: apagar un conjunto o un anuncio, subir el presupuesto ----
  if (sub === "objetos" && subId && accion === "pausar" && metodo === "POST") {
    const o = await objetoDeLaCuenta(env, token, cuenta, subId);
    if (!o) return noEncontrado("Conjunto o anuncio");
    await pausarObjeto(env, token, o.id);
    await apuntar(acceso, { clientId: cliente.id, campanaId: o.id, accion: "pausar", usuario, detalle: { nombre: o.name ?? "" } });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ok: true });
  }

  // ---- Encender un conjunto o un anuncio (el interruptor del árbol de Anuncios): sin `confirmado`, lo que va a gastar ----
  if (sub === "objetos" && subId && accion === "activar" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    const nivel = b.nivel === "anuncio" ? "anuncio" : "conjunto";
    const o = await objetoParaActivar(env, token, cuenta, subId, nivel);
    if (!o) return noEncontrado(nivel === "anuncio" ? "Anuncio" : "Conjunto");
    // Un conjunto recién agregado se enciende con sus anuncios: el resumen los nombra antes del sí.
    const conAnuncios = anunciosPorEncender(o, nivel);
    const resumen = resumenDeActivar(o, nivel, cuenta.moneda, conAnuncios);
    if (b.confirmado !== true) {
      return json({ error: "Encender gasta dinero: confirma el presupuesto.", confirmar: { campana: o.name ?? "", resumen, moneda: cuenta.moneda, anuncios: conAnuncios.map((a) => a.id) } }, 409);
    }
    // Sólo los que la persona vio al confirmar.
    const vistos = new Set(Array.isArray(b.anuncios) ? b.anuncios.map(String) : []);
    const van = conAnuncios.filter((a) => vistos.has(a.id));
    await activarConAnuncios(env, token, o.id, van);
    await apuntar(acceso, { clientId: cliente.id, campanaId: o.id, accion: "activar", usuario, detalle: { nombre: o.name ?? "", resumen } });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ok: true, estado: "ACTIVE", anuncios: van.map((a) => a.id) });
  }

  if (sub === "conjuntos" && subId && accion === "presupuesto" && metodo === "POST") {
    const o = await objetoDeLaCuenta(env, token, cuenta, subId, { conPresupuesto: true });
    if (!o) return noEncontrado("Conjunto");
    const b = (await cuerpo(req)) ?? {};
    const { menores, resumen, aprendizaje, antes, nuevo } = cambioDePresupuesto(o, b.diario, cuenta);
    if (b.confirmado !== true) {
      return json({ error: "Cambiar el presupuesto es dinero: confírmalo.", confirmar: { conjunto: o.name ?? "", resumen, moneda: cuenta.moneda, aprendizaje } }, 409);
    }
    await presupuestoDeConjunto(env, token, o.id, menores);
    await apuntar(acceso, { clientId: cliente.id, campanaId: o.id, accion: "presupuesto", usuario, detalle: { nombre: o.name ?? "", resumen, antes, despues: nuevo } });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ok: true, resumen });
  }

  // ---- Un anuncio nuevo en un conjunto que ya corre, o en lugar de uno viejo (worker/lib/anuncioEnConjunto.js) ----
  // Crear en pausa lo hace cualquiera que pueda escribir (no gasta); `encender` pide poder lanzar, y todo pide `confirmado`.
  if (sub === "conjuntos" && subId && accion === "anuncios" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    const comun = { cliente, cuenta, conjuntoId: subId, anuncio: b.anuncio, revisados: b.revisados, puedeLanzar };
    if (partes[6] === "revisar") return json(await revisarAnuncioSuelto(env, token, acceso, comun));
    if (partes[6]) return noEncontrado("Ruta");
    const creado = await agregarAnuncio(env, token, acceso, {
      ...comun, reemplazaA: b.reemplazaA || null, encender: b.encender === true, confirmado: b.confirmado === true, usuario,
    });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json(creado, 201);
  }

  if (sub === "ciudades" && metodo === "GET") {
    return json(await buscarCiudades(env, token, url.searchParams.get("q"), url.searchParams.get("pais") ?? ""));
  }

  if (sub === "pixeles" && metodo === "GET") return json(await pixelesDeLaCuenta(env, token, cuenta));

  if (sub === "intereses" && metodo === "GET") return json(await buscarIntereses(env, token, url.searchParams.get("q")));

  // ---- Los públicos (worker/lib/publicosAnuncios.js): leerlos guarda su tamaño para el plan; crear uno no gasta ----
  if (sub === "publicos" && metodo === "GET") return json(await leerPublicos(env, token, acceso, { cliente, cuenta }));
  if (sub === "publicos" && metodo === "POST") {
    const r = await crearPublico(env, token, acceso, { cliente, cuenta, datos: (await cuerpo(req)) ?? {}, usuario });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ...r, texto: avisoDePublico(r) }, 201);
  }

  // ---- Los formularios de Meta de la página y la dirección de su local ----
  if (sub === "formularios" && metodo === "GET") return json(await formulariosDelCliente(env, acceso, { cliente, permisos: conexion.permisos }));
  if (sub === "formularios" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    const creado = await crearFormulario(env, acceso, { cliente, formulario: b.formulario, permisos: conexion.permisos, usuario, confirmado: b.confirmado === true });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json(creado, 201);
  }
  if (sub === "local" && metodo === "GET") return json({ local: await localDeLaPagina(env, token, acceso, cliente.id) });

  // Los números de WhatsApp para escoger (el de la página y los que ya usan sus conjuntos). Sólo lee.
  if (sub === "whatsapps" && metodo === "GET") {
    const pagina = await acceso.leerUno("cuentas_sociales", { client_id: cliente.id, red: "facebook" });
    const [numeros, guardado] = await Promise.all([whatsappsDelCliente(env, token, { cuenta, paginaId: pagina?.externo_id ?? null }), whatsappGuardado(acceso, cliente.id)]);
    return json({ ...numeros, guardado });
  }

  if (sub === "similares" && metodo === "POST") {
    const datos = (await cuerpo(req)) ?? {};
    const publico = await crearSimilar(env, token, cuenta, { origenId: datos.origenId, pais: datos.pais, porcentaje: datos.porcentaje });
    await apuntar(acceso, { clientId: cliente.id, campanaId: "", accion: "publico", usuario, detalle: { nombre: publico.nombre } });
    return json(publico, 201);
  }

  if (sub === "medio" && metodo === "POST") {
    const { clave } = (await cuerpo(req)) ?? {};
    const origen = conexion.fila.origen || url.origin;
    return json(await prepararMedio(env, token, { cuenta, clientId: cliente.id, clave, origen }), 201);
  }

  if (sub === "video" && subId && metodo === "GET") return json(await estadoVideo(env, token, subId));

  return noEncontrado("Ruta");
}

/** El informe de anuncios de un cliente: lista, ajustes, generar, ver, compartir y borrar. */
async function rutasInforme(req, env, { acceso, usuario, clientId, sub, mes, accion, metodo }) {
  const { cliente, cuenta } = await clienteYCuenta(acceso, clientId, { exigirCuenta: false });

  if (sub === "ajustes-informe" && metodo === "PUT") {
    const ajustes = await guardarAjustesInforme(acceso, cliente.id, (await cuerpo(req)) ?? {});
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json(ajustes);
  }
  if (sub !== "informes") return noEncontrado("Ruta");

  if (!mes && metodo === "GET") {
    const [ajustes, filas] = await Promise.all([
      ajustesInforme(acceso, cliente.id),
      acceso.leer("informes_anuncios", { client_id: cliente.id }, "mes desc"),
    ]);
    return json({ ajustes, tieneCuenta: Boolean(cuenta), moneda: cuenta?.moneda ?? null, informes: filas.map(resumenInformeAnuncios) });
  }

  if (!mes && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    if (!/^\d{4}-\d{2}$/.test(String(b.mes ?? ""))) return error("Escoge el mes.");
    if (b.mes > fechaEnZona(new Date()).slice(0, 7)) return error("Ese mes todavía no empieza.");
    const fila = await generarInformeAnuncios(env, acceso, {
      clientId: cliente.id, mes: b.mes, usuarioId: usuario.id, mostrarCosto: typeof b.mostrarCosto === "boolean" ? b.mostrarCosto : undefined,
    });
    return json({ ...resumenInformeAnuncios(fila), contenido: contenidoInforme(fila) }, 201);
  }

  if (!/^\d{4}-\d{2}$/.test(mes ?? "")) return noEncontrado("Informe");
  const fila = await acceso.leerUno("informes_anuncios", { client_id: cliente.id, mes });
  if (!fila) return noEncontrado("Informe");

  if (!accion && metodo === "GET") return json({ ...resumenInformeAnuncios(fila), contenido: contenidoInforme(fila) });

  if (!accion && metodo === "DELETE") {
    await acceso.borrar("informes_anuncios", { id: fila.id });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ok: true });
  }

  // El testigo se reutiliza: regenerarlo mataría el enlace que el cliente ya tiene.
  if (accion === "compartir" && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    const cambios = { updated_at: ahora() };
    if (typeof b.mostrarCosto === "boolean") cambios.mostrar_costo = b.mostrarCosto ? 1 : 0;
    if (typeof b.compartido === "boolean") {
      if (b.compartido && fila.estado !== "listo") return error("El informe todavía no está listo.", 409);
      cambios.compartido = b.compartido ? 1 : 0;
      if (b.compartido && !fila.testigo) cambios.testigo = nuevoTestigo(24);
    }
    await acceso.actualizar("informes_anuncios", { id: fila.id }, cambios);
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json(resumenInformeAnuncios({ ...fila, ...cambios }));
  }

  return noEncontrado("Ruta");
}

// ------------------------------------------------------------
// Los conjuntos de columnas y las métricas propias (src/lib/columnasAnuncios.js)
// ------------------------------------------------------------

/** Una fila como la ve la pantalla. `mia`: la guardó quien pregunta «sólo para mí». */
function columnaPublica(f, usuario) {
  return {
    id: f.id, tipo: f.tipo, nombre: f.nombre, ...leerJSON(f.datos, {}),
    soloYo: Boolean(f.user_id), mia: f.user_id ? f.user_id === usuario.id : false, creadoPor: f.creado_por ?? null,
  };
}

/** Lo que se guarda de una fila, limpio. `metricas`: las del espacio (un conjunto sólo puede usar las que existen). */
function datosDeColumna(tipo, b, metricas) {
  if (tipo === "metrica") {
    const { nombre, ...datos } = limpiarMetrica(b);
    return { nombre, datos };
  }
  const nombre = String(b?.nombre ?? "").trim().slice(0, 60);
  if (!nombre) throw new ErrorFormula("Ponle un nombre al conjunto de columnas.");
  return { nombre, datos: { columnas: limpiarColumnas(b?.columnas, { conocidas: Object.keys(COLUMNAS), metricas }) } };
}

async function rutasColumnas(req, env, { acceso, usuario, id, metodo }) {
  // Lo de toda la agencia y lo «sólo para mí» de quien pregunta; lo personal de los demás no se ve.
  const visibles = async () => (await acceso.leer("anuncios_columnas", {}, "nombre collate nocase asc"))
    .filter((f) => !f.user_id || f.user_id === usuario.id);
  const avisar = () => difundir(env, acceso.ownerId, { tipo: "anuncios", por: firma(usuario, req) });
  try {
    if (!id && metodo === "GET") {
      const filas = (await visibles()).map((f) => columnaPublica(f, usuario));
      return json({ conjuntos: filas.filter((f) => f.tipo === "conjunto"), metricas: filas.filter((f) => f.tipo === "metrica") });
    }
    if (!id && metodo === "POST") {
      const b = (await cuerpo(req)) ?? {};
      const tipo = b.tipo === "metrica" ? "metrica" : "conjunto";
      const metricas = (await visibles()).filter((f) => f.tipo === "metrica");
      const { nombre, datos } = datosDeColumna(tipo, b, metricas);
      const momento = ahora();
      const fila = await acceso.insertar("anuncios_columnas", {
        id: uuid(), user_id: b.soloYo ? usuario.id : null, tipo, nombre, datos: JSON.stringify(datos),
        creado_por: usuario.nombre || usuario.email || null, created_at: momento, updated_at: momento,
      });
      avisar();
      return json(columnaPublica(fila, usuario), 201);
    }
    if (id) {
      const fila = await acceso.leerUno("anuncios_columnas", { id });
      // Lo «sólo para mí» de otra persona no existe para quien pregunta.
      if (!fila || (fila.user_id && fila.user_id !== usuario.id)) return noEncontrado("Columnas");
      if (metodo === "DELETE") {
        await acceso.borrar("anuncios_columnas", { id });
        avisar();
        return json({ ok: true });
      }
      if (metodo === "PUT") {
        const b = (await cuerpo(req)) ?? {};
        const metricas = (await visibles()).filter((f) => f.tipo === "metrica" && f.id !== id);
        const { nombre, datos } = datosDeColumna(fila.tipo, b, metricas);
        const cambios = { nombre, datos: JSON.stringify(datos), updated_at: ahora() };
        await acceso.actualizar("anuncios_columnas", { id }, cambios);
        avisar();
        return json(columnaPublica({ ...fila, ...cambios }, usuario));
      }
    }
    return noEncontrado("Ruta");
  } catch (e) {
    if (e instanceof ErrorFormula) return error(e.message, 400);
    throw e;
  }
}

// ---- Borradores de campaña (0086): «Borrador en el calendario» ----
// Una campaña a medio armar que todavía NO está en Meta. Se guarda la forma del asistente (src/lib/anuncios.js)
// tal cual: el servidor no la valida —eso lo hace crearCampana al llevarla a Meta—, sólo la acota en tamaño.
const borradorPublico = (f) => ({
  id: f.id, clientId: f.client_id, nombre: f.nombre, origen: f.origen || "",
  borrador: leerJSON(f.borrador, {}), creadoPor: f.creado_por || null, cambiadoPor: f.cambiado_por || null,
  creado: f.created_at, cambiado: f.updated_at,
});

async function rutasBorradores(req, env, { acceso, usuario, clientId, borradorId, metodo }) {
  if (!(await acceso.leerUno("clients", { id: clientId }))) return noEncontrado("Cliente");
  const firmante = usuario?.nombre || usuario?.email || null;
  const avisar = () => difundir(env, acceso.ownerId, { tipo: "anuncios", por: firma(usuario, req) });

  if (!borradorId && metodo === "GET") {
    const filas = await acceso.leer("anuncios_borradores", { client_id: clientId }, "updated_at desc", 100);
    return json(filas.map(borradorPublico));
  }
  if (!borradorId && metodo === "POST") {
    const { nombre, texto, origen } = datosDeBorrador(await cuerpo(req));
    const momento = ahora();
    const fila = await acceso.insertar("anuncios_borradores", {
      id: uuid(), client_id: clientId, nombre, borrador: texto, origen,
      creado_por: firmante, cambiado_por: firmante, created_at: momento, updated_at: momento,
    });
    avisar();
    return json(borradorPublico(fila), 201);
  }
  if (borradorId) {
    const fila = await acceso.leerUno("anuncios_borradores", { id: borradorId, client_id: clientId });
    if (!fila) return noEncontrado("Borrador");
    if (metodo === "GET") return json(borradorPublico(fila));
    if (metodo === "DELETE") {
      await acceso.borrar("anuncios_borradores", { id: borradorId });
      avisar();
      return json({ ok: true });
    }
    if (metodo === "PUT") {
      const b = (await cuerpo(req)) ?? {};
      const { nombre, texto, origen } = datosDeBorrador(b);
      const cambios = { nombre, borrador: texto, origen: b.origen === undefined ? fila.origen : origen, cambiado_por: firmante, updated_at: ahora() };
      await acceso.actualizar("anuncios_borradores", { id: borradorId }, cambios);
      avisar();
      return json(borradorPublico({ ...fila, ...cambios }));
    }
  }
  return noEncontrado("Ruta");
}
