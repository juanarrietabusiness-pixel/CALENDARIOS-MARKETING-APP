// ============================================================
// Un anuncio nuevo en un conjunto que ya corre, o en lugar de uno viejo: LO QUE HABLA CON META
//
//   POST /api/anuncios/clientes/:c/conjuntos/:id/anuncios/revisar { anuncio, revisados? }
//        Sólo LEE: el conjunto (objetivo, destino), la revisión con luces y los hechos que la pintan.
//   POST /api/anuncios/clientes/:c/conjuntos/:id/anuncios { anuncio, revisados?, reemplazaA?, encender?, confirmado? }
//        Crea el creativo y el anuncio.
//
// EL ORDEN, que es lo que importa:
//
//   1. El conjunto tiene que ser de la cuenta publicitaria asignada a ESE cliente (el id lo manda el navegador), y el
//      anuncio que se reemplaza, de ese mismo conjunto. Si no, no existe.
//   2. La misma revisión antes de publicar que una campaña nueva, con lo que se sabe sin salir de la base: con algo en
//      rojo, 422 con los puntos y no se crea nada.
//   3. Sin `confirmado: true` —el booleano— contesta 409 con el resumen de lo que se va a crear. Tampoco crea nada.
//   4. Con `confirmado`: el creativo y el anuncio, que nace EN PAUSA (el cuerpo lo arma src/lib/anuncioEnConjunto.js
//      con los constructores de siempre, que no admiten otro estado).
//   5. `encender: true` es otra llamada, después, y sólo de quien puede lanzar (el mismo permiso de activar). Si falla,
//      el anuncio queda en pausa y se dice.
//   6. `reemplazaA`: el viejo se PAUSA (nunca se borra) sólo cuando el nuevo ya existe; y si se pidió encender el nuevo
//      y no se pudo, el viejo se deja como estaba, para no dejar el conjunto sin nada saliendo. Si pausar falla, se
//      dice: «el nuevo quedó creado; pausa tú el viejo».
//
// Un anuncio agregado así NO entra en `campanas_anuncios.ids`: «Activar» la campaña desde la app no lo enciende; se
// enciende con su interruptor, que pide confirmar.
//
// SIN PROBAR CONTRA META REAL: no hay cuenta publicitaria de pruebas. Los campos del conjunto (`destination_type`,
// `promoted_object`) y el orden de las llamadas siguen la documentación; los tests usan un `fetch` de mentira.
// ============================================================

import { graph, ErrorMeta } from "./meta.js";
import { ErrorAnuncios, estadoVideo, pausarObjeto, activarObjeto, apuntar, mensajeAnuncios } from "./anuncios.js";
import { hechosGuardados, revisarBorrador } from "./revisionPrevia.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import {
  contextoDelConjunto, gastoDelContexto, borradorDeUnAnuncio, revisionDelAnuncio, rojosDelAnuncio, cuerposDelAnuncio,
  resumenDeAgregar, avisoDeAgregado,
} from "../../src/lib/anuncioEnConjunto.js";

const ID_META = /^\d{1,30}$/;
const CAMPOS_CONJUNTO = "id,name,account_id,status,effective_status,destination_type,promoted_object,daily_budget,lifetime_budget,campaign{id,name,objective,status,daily_budget,lifetime_budget}";

const noEsDeAqui = (e) => { if (e instanceof ErrorMeta && e.codigo === 100) return null; throw e; };

/** El conjunto con lo que hace falta para armarle un anuncio, sólo si es de ESTA cuenta (si no, null). */
export async function conjuntoDeLaCuenta(env, token, cuenta, id) {
  if (!ID_META.test(String(id ?? ""))) return null;
  const o = await graph(env, token, `/${id}`, { params: { fields: CAMPOS_CONJUNTO } }).catch(noEsDeAqui);
  if (!o || `act_${o.account_id}` !== cuenta.externo_id) return null;
  return o;
}

/** El anuncio que se va a reemplazar: de esta cuenta y de ESTE conjunto, o un error que lo dice. */
async function anuncioAReemplazar(env, token, cuenta, id, conjuntoId) {
  const o = ID_META.test(String(id ?? ""))
    ? await graph(env, token, `/${id}`, { params: { fields: "id,name,account_id,adset_id,status" } }).catch(noEsDeAqui)
    : null;
  if (!o || `act_${o.account_id}` !== cuenta.externo_id) throw new ErrorAnuncios("El anuncio que quieres reemplazar no está en la cuenta publicitaria de este cliente.", 404);
  if (String(o.adset_id ?? "") !== String(conjuntoId)) throw new ErrorAnuncios("Ese anuncio es de otro conjunto: el nuevo se crea en el mismo conjunto del que reemplaza.", 400);
  return { id: String(o.id), nombre: String(o.name ?? "") };
}

/** El conjunto leído y lo que dice de él `contextoDelConjunto`; si no es de la cuenta o no se sabe armar, el error. */
async function leerContexto(env, token, cuenta, conjuntoId) {
  const conjunto = await conjuntoDeLaCuenta(env, token, cuenta, conjuntoId);
  if (!conjunto) throw new ErrorAnuncios("Conjunto no encontrado", 404);
  const contexto = contextoDelConjunto(conjunto);
  if (contexto.motivoNo) throw new ErrorAnuncios(contexto.motivoNo, 409);
  return contexto;
}

const hoyDeLaCuenta = (cuenta) => fechaEnZona(new Date(), cuenta.zona_horaria || "America/Panama");
const esAnuncio = (a) => Boolean(a) && typeof a === "object" && !Array.isArray(a);

/** Lo del conjunto que pinta la pantalla. */
const contextoPublico = (contexto, cuenta) => ({
  conjunto: contexto.conjunto, campana: contexto.campana, objetivo: contexto.objetivo, destino: contexto.destino,
  gasto: gastoDelContexto(contexto, cuenta.moneda), moneda: cuenta.moneda,
});

/**
 * La revisión que pide el diálogo: sólo LEE (el conjunto, la cuenta, el WhatsApp de la página y el enlace del
 * anuncio). Devuelve también los hechos, para que la pantalla repinte las luces mientras se escribe.
 */
export async function revisarAnuncioSuelto(env, token, acceso, { cliente, cuenta, conjuntoId, anuncio, revisados = [], puedeLanzar = false }) {
  const contexto = await leerContexto(env, token, cuenta, conjuntoId);
  const hoy = hoyDeLaCuenta(cuenta);
  const a = esAnuncio(anuncio) ? anuncio : {};
  const { hechos } = await revisarBorrador(env, acceso, { cliente, cuenta, borrador: borradorDeUnAnuncio(a, contexto, { hoy, revisados }), token });
  return {
    contexto: contextoPublico(contexto, cuenta), hoy, hechos, puedeEncender: Boolean(puedeLanzar),
    revision: revisionDelAnuncio({ anuncio: a, contexto, revisados, moneda: cuenta.moneda, hoy, hechos, ahora: new Date() }),
  };
}

/**
 * Crea el anuncio en el conjunto (ver el orden arriba). Lanza `ErrorAnuncios` con 403 (encender sin permiso), 404 (el
 * conjunto o el anuncio viejo no son de la cuenta), 422 (algo en rojo, con `puntos`) o 409 (falta confirmar, con
 * `confirmar.resumen`; o falta la página). Devuelve lo creado y un `aviso` que dice también lo que no salió.
 */
export async function agregarAnuncio(env, token, acceso, {
  cliente, cuenta, conjuntoId, anuncio, revisados = [], reemplazaA = null, encender = false, confirmado = false, usuario, puedeLanzar = false,
}) {
  if (!esAnuncio(anuncio)) throw new ErrorAnuncios("Falta el anuncio.", 400);
  if (encender && !puedeLanzar) {
    throw new ErrorAnuncios("No tienes permiso para encender anuncios: encender gasta dinero del cliente. Créalo en pausa, o pídeselo a quien administra (Equipo).", 403);
  }
  const contexto = await leerContexto(env, token, cuenta, conjuntoId);
  const viejo = reemplazaA ? await anuncioAReemplazar(env, token, cuenta, reemplazaA, conjuntoId) : null;
  const hoy = hoyDeLaCuenta(cuenta);

  // La misma revisión que al crear una campaña, con lo guardado (sin preguntar nada más a nadie): lo rojo no se crea.
  const { hechos, paginaId } = await hechosGuardados(acceso, { cliente, cuenta });
  const revision = revisionDelAnuncio({ anuncio, contexto, revisados, moneda: cuenta.moneda, hoy, hechos });
  // La página que falta tiene su propio aviso más abajo (409, con dónde se asigna).
  const rojos = rojosDelAnuncio(revision).filter((p) => p.id !== "pagina");
  if (rojos.length) {
    throw new ErrorAnuncios(
      `La revisión antes de publicar tiene ${rojos.length === 1 ? "un punto" : `${rojos.length} puntos`} en rojo: ${rojos[0].titulo}${rojos[0].texto ? ` ${rojos[0].texto}` : ""}`.trim(),
      422, { puntos: rojos },
    );
  }
  if (!paginaId) {
    throw new ErrorAnuncios("Este cliente no tiene página de Facebook asignada: los anuncios salen a nombre de una página. Asígnala en Ajustes → Integraciones.", 409);
  }
  // Un conjunto de conversaciones anuncia UNA página: si no es la del cliente, Meta rechazaría el anuncio a medias.
  if (contexto.paginaId && contexto.paginaId !== String(paginaId)) {
    throw new ErrorAnuncios("Este conjunto anuncia otra página de Facebook, no la asignada a este cliente: el anuncio se agrega en el Administrador de anuncios.", 409);
  }

  const gasto = gastoDelContexto(contexto, cuenta.moneda);
  const resumen = resumenDeAgregar({ contexto, reemplazaA: viejo, encender, gasto });
  if (confirmado !== true) {
    throw new ErrorAnuncios(encender ? "Encender gasta dinero: confirma lo que se va a crear." : "Confirma lo que se va a crear en Meta.", 409, {
      confirmar: { resumen, conjunto: contexto.conjunto.nombre, campana: contexto.campana.nombre, encender: Boolean(encender), reemplazaA: viejo, moneda: cuenta.moneda },
    });
  }

  // A partir de aquí se escribe en Meta. La miniatura del video (el creativo la exige), y que esté listo.
  let miniatura = "";
  if (anuncio.formato !== "carrusel" && anuncio.medio?.tipo === "video") {
    const v = await estadoVideo(env, token, anuncio.medio.videoId);
    if (!v.listo) throw new ErrorAnuncios("El video aún no está listo en Meta. Espera un poco y vuelve a intentarlo.", 409);
    miniatura = v.miniatura;
  }
  // Un Instagram por PostPeer (sin token de Meta) no es una identidad de anuncios: el anuncio sale sólo con la página.
  const instagram = (await acceso.leer("cuentas_sociales", { client_id: cliente.id, red: "instagram" }))
    .find((c) => c.externo_id && !String(c.datos ?? "").includes('"via":"postpeer"')) ?? null;

  const act = cuenta.externo_id;
  const opciones = { paginaId, instagramId: instagram?.externo_id ?? null, miniatura, reemplazaA: viejo, hoy };
  let cuerpos = cuerposDelAnuncio(anuncio, contexto, opciones);
  // Los retoques automáticos de Meta van apagados. Si Meta rechaza el creativo con esa parte, se baja un escalón (los
  // mismos tres que al crear una campaña: todo apagado → sólo los retoques de siempre → sin apagar nada) y se AVISA:
  // no se deja a la agencia sin anuncio por un extra.
  let retoquesSinApagar = false;
  let creativo;
  for (let escalon = 0; ; escalon += 1) {
    try {
      creativo = await graph(env, token, `/${act}/adcreatives`, { metodo: "POST", params: cuerpos.creativo });
      break;
    } catch (e) {
      if (escalon >= 2 || !cuerpos.creativo.degrees_of_freedom_spec || !(e instanceof ErrorMeta) || e.transitorio || e.codigo === 190) throw e;
      retoquesSinApagar = escalon >= 1;
      cuerpos = cuerposDelAnuncio(anuncio, contexto, { ...opciones, ...(escalon === 0 ? { soloBase: true } : { conRetoques: true }) });
    }
  }
  let nuevo;
  try {
    nuevo = await graph(env, token, `/${act}/ads`, { metodo: "POST", params: cuerpos.anuncio(String(creativo.id)) });
    if (!nuevo?.id) throw new ErrorAnuncios("Meta no devolvió el anuncio.", 502);
  } catch (e) {
    // Un creativo sin anuncio no gasta ni se ve, pero es ruido en la cuenta del cliente: se borra si se puede.
    await graph(env, token, `/${creativo.id}`, { metodo: "DELETE" }).catch(() => {});
    throw e;
  }

  // El anuncio YA EXISTE (en pausa). Lo que falle de aquí en adelante no lo deshace: se dice.
  const id = String(nuevo.id);
  let encendido = false;
  let falloEncender = "";
  if (encender) {
    try { await activarObjeto(env, token, id); encendido = true; } catch (e) { falloEncender = mensajeAnuncios(e); }
  }
  let reemplazo = null;
  if (viejo) {
    reemplazo = { ...viejo, pausado: false, fallo: "" };
    // Si se pidió encender el nuevo y no se pudo, el viejo se queda como estaba: pausarlo dejaría el conjunto sin nada.
    if (!encender || encendido) {
      try { await pausarObjeto(env, token, viejo.id); reemplazo.pausado = true; } catch (e) { reemplazo.fallo = mensajeAnuncios(e); }
    }
  }

  await apuntar(acceso, {
    clientId: cliente.id, campanaId: id, accion: "crear", usuario,
    detalle: {
      nombre: cuerpos.nombre, que: "anuncio", conjunto: contexto.conjunto.nombre, conjuntoId: contexto.conjunto.id, campana: contexto.campana.nombre,
      ...(viejo ? { reemplazaA: viejo.nombre || viejo.id } : {}), ...(retoquesSinApagar ? { retoquesSinApagar: true } : {}),
    },
  });
  if (encendido) await apuntar(acceso, { clientId: cliente.id, campanaId: id, accion: "activar", usuario, detalle: { nombre: cuerpos.nombre, resumen } });
  if (reemplazo?.pausado) await apuntar(acceso, { clientId: cliente.id, campanaId: viejo.id, accion: "pausar", usuario, detalle: { nombre: viejo.nombre, reemplazadoPor: cuerpos.nombre } });

  return {
    id, creativoId: String(creativo.id), nombre: cuerpos.nombre, estado: encendido ? "ACTIVE" : "PAUSED", conjuntoId: contexto.conjunto.id,
    reemplazo, ...(retoquesSinApagar ? { retoquesSinApagar: true } : {}),
    aviso: avisoDeAgregado({ nombre: cuerpos.nombre, contexto, encendido, pidioEncender: Boolean(encender), falloEncender, reemplazo, retoquesSinApagar }),
  };
}
