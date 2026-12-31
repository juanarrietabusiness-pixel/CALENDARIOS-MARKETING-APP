// ============================================================
// Publicar y programar en Instagram, Facebook, TikTok (por PostPeer) y YouTube
//
// LA COLA
//
// Instagram no deja programar por API: hay que publicar en el momento.
// Por eso la programación la lleva el servidor. Cada publicación y red es
// una fila de `publicaciones_programadas`, y el cron de cada minuto
// (`scheduled` en worker/index.js) procesa lo que ya toca.
//
// PUBLICAR EN INSTAGRAM SON VARIOS PASOS, Y NO CABEN EN UNA VUELTA
//
//   1. Crear el contenedor (Meta DESCARGA el medio de una URL pública).
//   2. Esperar a que esté listo: una foto tarda segundos; un reel, minutos.
//   3. Publicarlo. 4. Pedir el enlace y poner el primer comentario.
//
// Cada paso guarda su avance en la fila, así que una vuelta puede dejarlo
// a medias y la siguiente sigue donde quedó. Lo único que NUNCA se repite
// es el paso 3: el id publicado se guarda en cuanto Meta lo devuelve, y a
// partir de ahí un fallo ya no reintenta la publicación —sería un
// duplicado en el perfil del cliente—.
//
// DOS VUELTAS A LA VEZ
//
// El cron corre cada minuto y un reel puede tardar más. Antes de tocar
// una fila se RESERVA: se actualiza con su `updated_at` como condición, y
// si otra vuelta la tomó entre medias, no cambia ninguna fila y ésta se
// retira.
// ============================================================

import { cupoDePublicaciones } from "./suscripciones.js";
import { sincronizarAvisosAMano } from "./avisosAMano.js";
import { crearAcceso, colaPendiente } from "./acceso.js";
import { esCancion } from "../../src/lib/videoCancion.js";
import { difundir } from "./vivo.js";
import { despertar } from "./despertar.js";
import { claveDelCliente } from "./estudio/archivos.js";
import { uuid, ahora } from "./ids.js";
import { ErrorMeta, graph, mensajeMeta, descifrarMeta, urlMedioPublico, urlGraphVideo, ponerPortadaFacebook } from "./meta.js";
import {
  ErrorPostPeer, mensajePostPeer, postpeerConfigurado, infoCreador, problemaConCreador, cuerpoPublicacion, cuerpoFotos,
  crearPublicacion, consultarPublicacion, leerPublicacion, datosDe, PRIVACIDAD_PUBLICA, cuerpoYouTube, VISIBILIDADES_YOUTUBE,
  cuerpoInstagram, REDES_POSTPEER, publicacionesDeCuenta, yaEnPostPeer,
} from "./postpeer.js";
import {
  ErrorYouTube, mensajeYouTube, tokenYouTube, privacidadDe, recursoDeVideo, abrirSubidaYouTube, subirTrozoYouTube,
  consultarSubidaYouTube, ponerPortadaYouTube, enlaceYouTube, PRIVACIDADES_YOUTUBE,
} from "./youtube.js";
import {
  REDES, revisarPublicacion, mediosDe, textoPara, primerComentario, destinoInstagram,
  esJPEG, piezasDe, publicacionDeVariante, momentoDeVariante, mediosParaRed, colaboradoresDe, conHistoria, redesDe,
  portadaPorRevisar, esPortadaAuto, avisosDePortada, esDeMeta,
  tituloYouTube, descripcionYouTube, etiquetasYouTube, esShortYouTube, fotosTikTok, tituloTikTok, miniaturaYouTube,
} from "../../src/lib/publicacion.js";
import { tipoAprobacion } from "../../src/lib/aprobacion.js";
import { estaVigente } from "../../src/lib/vigenciaHistorias.js";
import { estiloRetirado } from "../../src/lib/historiasAuto.js";
import { ZONA_POR_DEFECTO } from "../../src/lib/zona.js";
import { zonaDe, hoyDe } from "./configIA.js";
import { avisarFallo, avisar, miembrosDe, enlacePublicacion } from "./equipo.js";
import { prepararYGuardar } from "./redesServidor.js";

/** Un error que es de lo que se pidió, no del servidor: se enseña tal cual. */
export class ErrorPublicar extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorPublicar";
  }
}

const EN_COLA = ["programada", "procesando"];
const MAX_INTENTOS = 5;
/** Una espera de la cola hasta este plazo la lleva la bomba del espacio; más larga, el cron. */
const COLA_DESPIERTA_MS = 5 * 60_000;
const ESPERAS_MIN = [1, 3, 10, 30, 60];
/** Lo que una vuelta del cron dedica a una publicación antes de dejarla para la siguiente. */
const PRESUPUESTO_MS = 25_000;
const FIRMA_SISTEMA = { userId: "sistema", nombre: "Publicación", color: "#1E90FF" };

const leerJSON = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t) ?? d; } catch { return d; }
};
/** Lo que dura la reserva de una fila mientras se publica. */
const RESERVA_MS = 15 * 60_000;
const dentroDe = (ms) => new Date(Date.now() + ms).toISOString();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** La publicación y su fecha dentro de los días de un calendario. */
export function buscarPublicacion(days, postId) {
  for (const dia of days ?? []) {
    for (const p of dia?.posts ?? []) if (p?.id === postId) return { post: p, fecha: dia.date };
  }
  return null;
}

/** Lo que ve el navegador de una fila: sin tokens ni la copia de la publicación. */
export function filaPublica(f) {
  const carga = leerJSON(f.carga, {});
  return {
    id: f.id,
    clientId: f.client_id,
    calendarId: f.calendar_id,
    postId: f.post_id,
    red: f.red,
    variante: f.variante ?? "post",
    cuentaId: f.cuenta_id,
    programadaPara: f.programada_para,
    estado: f.estado,
    intentos: f.intentos,
    enlace: f.enlace ?? "",
    error: f.error ?? "",
    aviso: carga.aviso ?? "",
    // Más de 1: se mandó varias veces a la red (el registro de envíos): puede haber salido repetida.
    envios: enviosDe(carga),
    publicadaAt: f.publicada_at ?? null,
    ahoraMismo: Boolean(carga.ahoraMismo),
    // Salió por PostPeer: no hay token de Meta con qué borrarla (src/lib/borrarDeRed.js).
    viaPostPeer: Boolean(carga.postpeer),
  };
}

/**
 * La fila con lo justo de su publicación para reconocerla fuera del
 * calendario —la página Programación mezcla todos los clientes—: título,
 * formato y la primera imagen de lo que sale en ESA pieza.
 */
export function filaConResumen(f) {
  const post = leerJSON(f.carga, {}).post ?? {};
  const variante = f.variante ?? "post";
  const imagen = mediosParaRed(post, f.red, variante).find((m) => m.tipo === "imagen");
  const texto = post.title || post.idea || post.descripcion || post.script || "";
  return {
    ...filaPublica(f),
    titulo: String(texto).replace(/\s+/g, " ").trim().slice(0, 140),
    formato: variante === "historia" ? "historia" : post.format ?? "post",
    miniatura: imagen?.src?.startsWith("/api/media/") ? imagen.src : "",
    hora: post.publishTime ?? "",
  };
}

// ------------------------------------------------------------
// Programar
// ------------------------------------------------------------

/**
 * Pone una publicación en la cola para cada red. Valida con las MISMAS
 * reglas que el panel (`revisarPublicacion`), exige una cuenta asignada
 * al cliente por red y sustituye lo que hubiera programado antes.
 *
 * `soloPosibles`: para la programación automática al aprobar, que se
 * salta las redes sin cuenta en vez de fallar entera.
 */
export async function programar(env, acceso, { calendarId, postId, redes = null, ahoraMismo = false, usuarioId = null, soloPosibles = false }) {
  const cal = await acceso.leerUno("calendars", { id: calendarId });
  if (!cal) throw new ErrorPublicar("Ese calendario no existe.");
  const hallada = buscarPublicacion(leerJSON(cal.days, []), postId);
  if (!hallada) throw new ErrorPublicar("La publicación ya no está en el calendario.");
  const [cuentas, meta, previas] = await Promise.all([
    acceso.leer("cuentas_sociales", { client_id: cal.client_id }),
    acceso.leerUno("integracion_meta", { id: acceso.ownerId }),
    acceso.leer("publicaciones_programadas", { calendar_id: calendarId, post_id: postId }),
  ]);
  const zona = await zonaDe(acceso);
  const plan = planificar({ ...hallada, cal, cuentas, hayMeta: Boolean(meta), previas, redes, ahoraMismo, usuarioId, soloPosibles, zona });
  const cupo = await cupoDePublicaciones(env, acceso);
  const lleno = await cupo?.(postId, plan.nuevas[0].programada_para);
  if (lleno) throw new ErrorPublicar(lleno);
  await acceso.guardarVarios("publicaciones_programadas", [...plan.cancelar, ...plan.nuevas]);
  return plan.nuevas;
}

/**
 * «Programar todo lo aprobado» de un calendario: las mismas reglas que
 * `programar`, pero leyendo UNA vez lo que es común —calendario, cuentas,
 * Meta, la cola del calendario— y escribiendo en UN lote. Uno a uno, un
 * mes de veinte publicaciones pasaría de las 50 consultas por invocación
 * del plan gratuito. Lo que no se puede programar no para a lo demás:
 * vuelve con su motivo.
 */
export async function programarLote(env, acceso, { calendarId, postIds = [], usuarioId = null }) {
  const cal = await acceso.leerUno("calendars", { id: calendarId });
  if (!cal) throw new ErrorPublicar("Ese calendario no existe.");
  const [cuentas, meta, cola] = await Promise.all([
    acceso.leer("cuentas_sociales", { client_id: cal.client_id }),
    acceso.leerUno("integracion_meta", { id: acceso.ownerId }),
    acceso.leer("publicaciones_programadas", { calendar_id: calendarId }),
  ]);
  const days = leerJSON(cal.days, []);
  const zona = await zonaDe(acceso);
  const nuevas = [];
  const cancelar = [];
  const fallidas = [];
  const cupo = await cupoDePublicaciones(env, acceso);
  for (const postId of [...new Set(postIds.map(String))].slice(0, 100)) {
    const hallada = buscarPublicacion(days, postId);
    if (!hallada) { fallidas.push({ postId, motivo: "La publicación ya no está en el calendario." }); continue; }
    try {
      const previas = cola.filter((f) => f.post_id === postId);
      const plan = planificar({ ...hallada, cal, cuentas, hayMeta: Boolean(meta), previas, usuarioId, soloPosibles: true, zona });
      const lleno = await cupo?.(postId, plan.nuevas[0].programada_para);
      if (lleno) throw new ErrorPublicar(lleno);
      nuevas.push(...plan.nuevas);
      cancelar.push(...plan.cancelar);
    } catch (e) {
      // Una publicación rara no tumba el lote: antes un error inesperado con UNA devolvía 500 y no se programaba
      // ninguna. Lo inesperado se registra y esa vuelve con su motivo.
      if (!(e instanceof ErrorPublicar)) console.error("programar lote:", postId, e);
      fallidas.push({ postId, motivo: e instanceof ErrorPublicar ? e.message : "No se pudo programar por un error inesperado. Ábrela y prográmala desde su panel." });
    }
  }
  await acceso.guardarVarios("publicaciones_programadas", [...cancelar, ...nuevas]);
  return { nuevas, fallidas };
}

/**
 * Qué filas crear y cuáles sustituir para una publicación. Sin E/S: lo
 * que necesita se le da leído, para que programar una y programar muchas
 * apliquen exactamente las mismas reglas.
 */
function planificar({ post, fecha, cal, cuentas: asignadas, hayMeta, previas, redes = null, ahoraMismo = false, usuarioId = null, soloPosibles = false, zona = ZONA_POR_DEFECTO }) {
  const postId = post.id;
  const calendarId = cal.id;
  // Marcada para publicarla a mano (música, stickers…): si saliera sola,
  // saldría sin lo que sólo se pone desde el teléfono.
  if (post.asistida) throw new ErrorPublicar("Está marcada para publicarla a mano desde el teléfono: no se programa sola.");
  // Un TikTok de la app anterior no publica: cuenta como no tenerlo (y no bloquea las demás redes).
  const tiktokAnterior = asignadas.some((c) => c.red === "tiktok" && !esDePostPeer(c));
  const todas = asignadas.filter((c) => c.red !== "tiktok" || esDePostPeer(c));
  // Sin redes pedidas ni elegidas: las del cliente que puedan llevarla (la misma regla que el panel).
  let lista = [...new Set(redes?.length ? redes : redesDe(post, todas.map((c) => c.red)))].filter((r) => r in REDES);
  const cuentas = {};
  for (const red of lista) {
    const cuenta = todas.find((c) => c.red === red);
    if (cuenta) cuentas[red] = cuenta;
    else if (!soloPosibles) {
      if (red === "tiktok" && tiktokAnterior) throw new ErrorPublicar(ANTERIOR);
      throw new ErrorPublicar(`Este cliente no tiene una cuenta de ${REDES[red].nombre} asignada. Asígnala en Ajustes → Integraciones.`);
    }
  }
  lista = lista.filter((r) => cuentas[r]);
  // Al programar solo (al aprobar, «Programar lo aprobado»), una red que no puede con ESTA pieza (fotos de proporciones
  // distintas para TikTok, un texto que no le cabe…) se queda fuera y las demás salen: TikTok va por defecto también con
  // fotos, y su regla no puede frenar Instagram y Facebook. Lo que se pide a mano sigue fallando entero, con su motivo.
  if (soloPosibles && lista.length > 1) {
    const caben = lista.filter((r) => !revisarPublicacion(post, [r]).errores.length);
    if (caben.length) lista = caben;
  }
  if (!lista.length) throw new ErrorPublicar("El cliente no tiene asignada ninguna cuenta de las redes de esta publicación.");

  const { errores } = revisarPublicacion(post, lista);
  if (errores.length) throw new ErrorPublicar(errores.join(" "));
  const piezas = piezasDe(post, lista);
  const igPostPeer = lista.includes("instagram") && esDePostPeer(cuentas.instagram);
  if (igPostPeer && piezas.some((p) => p.red === "instagram" && mediosParaRed(post, "instagram", p.variante).some((m) => !String(m.src ?? "").startsWith("/api/media/clientes/")))) {
    throw new ErrorPublicar("Para Instagram por PostPeer, las imágenes y los videos tienen que estar subidos a la publicación (desde el equipo o desde Drive).");
  }
  if (lista.includes("instagram") && !igPostPeer && piezas.some((p) => p.red === "instagram" &&
    mediosParaRed(post, "instagram", p.variante).some((m) => m.tipo === "imagen" && !esJPEG(m.src)))) {
    throw new ErrorPublicar("Instagram sólo acepta imágenes JPEG. Programa desde el panel de la publicación: allí se convierten solas.");
  }
  for (const red of ["tiktok", "youtube"]) {
    if (!lista.includes(red)) continue;
    // TikTok también lleva fotos (sin video): entonces son ellas las que tienen que estar subidas.
    const fotos = red === "tiktok" ? fotosTikTok(post) : [];
    if (fotos.length) {
      if (!fotos.every((m) => m.src.startsWith("/api/media/clientes/"))) {
        throw new ErrorPublicar("Para TikTok, las fotos tienen que estar subidas a la publicación (desde el equipo o desde Drive).");
      }
    } else if (!mediosDe(post).some((m) => m.tipo === "video" && m.src.startsWith("/api/media/clientes/"))) {
      throw new ErrorPublicar(`Para ${REDES[red].nombre}, el video tiene que estar subido a la publicación (desde el equipo o desde Drive).`);
    }
  }
  if ((lista.includes("facebook") || (lista.includes("instagram") && !igPostPeer)) && !hayMeta) {
    throw new ErrorPublicar("Meta no está conectado. Conéctalo en Ajustes → Integraciones.");
  }

  const cuandoDe = (variante) => (ahoraMismo
    ? new Date(Date.now() + (variante === "historia" ? retrasoAhora(post) : 0)).toJSON()
    : momentoDeVariante(fecha, post.publishTime, post, variante, zona));
  if (!cuandoDe("post")) throw new ErrorPublicar("La publicación no tiene una fecha válida.");
  if (!ahoraMismo && Date.parse(cuandoDe("post")) < Date.now() - 60_000) {
    throw new ErrorPublicar("Esa fecha y hora ya pasaron. Cámbiala o usa «Publicar ahora».");
  }

  // Lo que ya salió o se está publicando no se vuelve a meter: se
  // programa lo demás. Si no queda nada, se dice.
  const deLaPieza = (f, p) => f.red === p.red && (f.variante ?? "post") === p.variante;
  const pendientes = piezas.filter((p) => !previas.some((f) => deLaPieza(f, p) && (f.estado === "procesando" || f.estado === "publicada")));
  if (!pendientes.length) {
    throw new ErrorPublicar(`Esta publicación ya salió (o está saliendo) en ${lista.map((r) => REDES[r].nombre).join(" y ")}.`);
  }

  const nuevas = [];
  const cancelar = [];
  for (const p of pendientes) {
    // Lo programado antes para la misma pieza se sustituye: una fila viva
    // por publicación, red y variante, o saldría dos veces.
    for (const f of previas.filter((x) => deLaPieza(x, p) && (x.estado === "programada" || x.estado === "error"))) {
      cancelar.push({ ...f, estado: "cancelada", updated_at: ahora() });
    }
    nuevas.push({
      id: uuid(), client_id: cal.client_id, calendar_id: calendarId, post_id: postId, red: p.red, variante: p.variante,
      cuenta_id: cuentas[p.red].id, programada_para: cuandoDe(p.variante), estado: "programada", intentos: 0,
      siguiente_intento: null, carga: JSON.stringify({ ahoraMismo, post }), creado_por: usuarioId,
      created_at: ahora(), updated_at: ahora(),
    });
  }
  return { nuevas, cancelar };
}

/** «Publicar ahora» con historia: la historia sale a los minutos pedidos, pero como mucho a los 5. */
const retrasoAhora = (post) => Math.min(Number(post?.historiaRetraso ?? 5), 5) * 60_000;

/** Saca de la cola lo que aún no salió de una publicación (el cliente pidió cambios, por ejemplo). */
export async function cancelarPendientes(acceso, calendarId, postId, motivo) {
  const filas = await acceso.leer("publicaciones_programadas", { calendar_id: calendarId, post_id: postId, estado: "programada" });
  for (const f of filas) {
    if (f.contenedor_id) continue;
    await acceso.actualizar("publicaciones_programadas", { id: f.id, updated_at: f.updated_at }, {
      estado: "cancelada", error: motivo, updated_at: ahora(),
    });
  }
  return filas.length;
}

/**
 * Después de guardar un calendario: si se movió de día o de hora algo
 * programado, la cola se mueve con ello; si se quitó, se cancela. Lo que
 * ya empezó a publicarse no se toca.
 */
export async function resincronizarCalendario(env, acceso, cal, por) {
  // El aviso a la hora de lo que se publica A MANO (worker/lib/avisosAMano.js): por aquí pasan todas las escrituras de un
  // calendario. Sin nada a mano no consulta nada, y no lanza.
  await sincronizarAvisosAMano(acceso, cal);
  const [filas, fallidas] = await Promise.all([
    acceso.leer("publicaciones_programadas", { calendar_id: cal.id, estado: "programada" }),
    acceso.leer("publicaciones_programadas", { calendar_id: cal.id, estado: "error" }),
  ]);
  if (!filas.length && !fallidas.length) return 0;
  const days = leerJSON(cal.days, []);
  // La hora de cada publicación es la de la zona del ESPACIO (0093): con otra, la re-sincronización movería a Panamá
  // lo que se programó en la suya.
  const zona = await zonaDe(acceso);
  let cambios = 0;
  // Lo que falló y ya se resolvió por otro camino deja de avisar: la publicación se quitó, se publicó a
  // mano o se pasó a «La publico yo». Antes el aviso seguía en Mi día y en Programación después de
  // arreglarlo, y la única salida era ir a descartarlo una por una. Lo que sigue pendiente se queda.
  for (const f of fallidas) {
    const hallada = buscarPublicacion(days, f.post_id);
    const motivo = !hallada ? "Se quitó del calendario."
      : hallada.post.status === "published" ? "Se publicó por otro camino."
        : hallada.post.asistida ? "Pasó a publicarse a mano."
          : null;
    if (!motivo) continue;
    await acceso.actualizar("publicaciones_programadas", { id: f.id, updated_at: f.updated_at }, {
      estado: "cancelada", error: `${f.error ?? ""} (${motivo})`.trim(), updated_at: ahora(),
    });
    cambios += 1;
  }
  for (const f of filas) {
    const carga = leerJSON(f.carga, {});
    if (f.contenedor_id || f.intentos > 0 || carga.ahoraMismo) continue;
    const hallada = buscarPublicacion(days, f.post_id);
    const variante = f.variante ?? "post";
    const motivo = !hallada ? "Se quitó del calendario."
      : hallada.post.redes?.length && !hallada.post.redes.includes(f.red) ? "Se quitó esta red de la publicación."
        : variante === "historia" && !conHistoria(hallada.post) ? "Se quitó la historia de la publicación."
          : null;
    if (motivo) {
      await acceso.actualizar("publicaciones_programadas", { id: f.id, updated_at: f.updated_at }, {
        estado: "cancelada", error: motivo, updated_at: ahora(),
      });
      cambios += 1;
      continue;
    }
    const cuando = momentoDeVariante(hallada.fecha, hallada.post.publishTime, hallada.post, variante, zona);
    if (cuando && cuando !== f.programada_para) {
      await acceso.actualizar("publicaciones_programadas", { id: f.id, updated_at: f.updated_at }, {
        programada_para: cuando, updated_at: ahora(),
      });
      cambios += 1;
    }
  }
  if (cambios) difundir(env, acceso.ownerId, { tipo: "publicacion", calId: cal.id, por });
  return cambios;
}

/**
 * «Programar al aprobar»: cuando el cliente aprueba y el calendario lo
 * tiene encendido, la publicación entra sola en la cola, a su día y hora.
 * Viene APAGADO: lo normal es que lo aprobado espere en «Por programar» a
 * que alguien de la agencia dé el paso final. Y aun encendido, sólo la
 * PIEZA FINAL: aprobar una idea no es aprobar lo que se publica.
 * Lo que no se pueda programar se avisa al equipo; no se calla.
 */
export async function programarAlAprobar(env, ownerId, calendarId, postId) {
  const acceso = crearAcceso(env.DB, ownerId);
  const cal = await acceso.leerUno("calendars", { id: calendarId });
  if (!cal) return null;
  // Del CLIENTE (0052); lo encendido antes en un mes concreto se sigue respetando.
  const cliente = await acceso.leerUno("clients", { id: cal.client_id });
  if (!(cliente?.programar_al_aprobar === 1 || leerJSON(cal.opciones, {})?.programarAlAprobar)) return null;
  const hallada = buscarPublicacion(leerJSON(cal.days, []), postId);
  if (!hallada || tipoAprobacion(hallada.post) !== "pieza") return null;
  // Lo que antes hacía sólo el navegador (JPEG, la copia 4:5 o 9:16, la de TikTok), en el Container si nadie lo hizo:
  // con la pieza preparada, se programa aunque nadie haya abierto la aplicación (worker/lib/redesServidor.js).
  let prep = null;
  try {
    const cuentas = await acceso.leer("cuentas_sociales", { client_id: cal.client_id });
    const conectadas = [...new Set(cuentas.filter((c) => c.red !== "tiktok" || esDePostPeer(c)).map((c) => c.red))];
    const redes = redesDe(hallada.post, conectadas).filter((r) => conectadas.includes(r));
    prep = await prepararYGuardar(env, acceso, { calendarId, postId, redes, clienteId: cal.client_id, colorMarca: cliente?.primary_color || "#ffffff", forzar: true });
  } catch (e) { console.error("preparar al aprobar:", e); }
  try {
    const filas = await programar(env, acceso, { calendarId, postId, soloPosibles: true });
    difundir(env, ownerId, { tipo: "publicacion", calId: calendarId, postId, por: FIRMA_SISTEMA });
    return filas;
  } catch (e) {
    const texto = `${cliente?.name ? `${cliente.name}: ` : ""}el cliente aprobó «${tituloDe(hallada.post)}», pero no se pudo programar sola: ${e.message}${prep?.problema ? ` (Al prepararla: ${prep.problema}.)` : ""}`;
    difundir(env, ownerId, { tipo: "publicacion", calId: calendarId, postId, por: FIRMA_SISTEMA, aviso: texto });
    // Y en la campana: el aviso del momento se perdía si nadie tenía la aplicación abierta.
    try {
      const para = hallada.post.responsableId ? [hallada.post.responsableId] : (await miembrosDe(acceso)).map((m) => m.userId);
      await avisar(env, acceso, {
        para, tipo: "fallo", texto, enlace: enlacePublicacion(cal.client_id, calendarId, postId),
        por: { userId: "sistema", nombre: "Programar al aprobar" },
      });
    } catch (x) { console.error("aviso de programar al aprobar:", x); }
    return null;
  }
}

const tituloDe = (post) => String(post?.title || post?.idea || "una publicación").replace(/\s+/g, " ").slice(0, 80);

// ------------------------------------------------------------
// Procesar la cola
// ------------------------------------------------------------

/**
 * Una vuelta del cron: lo que ya toca, en orden. Pocas por vuelta a
 * propósito: el plan gratuito de Workers admite 50 consultas a D1 y 50
 * peticiones de salida por invocación, y cada publicación gasta unas
 * diez de cada. Con el cron cada minuto, tres por minuto sobra.
 */
export async function procesarCola(env, limite = 3) {
  const filas = await colaPendiente(env.DB, ahora(), limite);
  for (const f of filas) {
    try { await procesarPublicacion(env, f); } catch (e) { console.error("cola de publicación:", e); }
  }
  return filas.length;
}

/** La dirección que Meta descarga: firmada si es de R2; una antigua incrustada no se puede. */
async function urlDe(env, origen, src, clienteId) {
  if (typeof src !== "string" || !src) throw new ErrorPublicar("Falta el archivo de la publicación.");
  // Sólo se firma lo del cliente de esa publicación: la ruta la escribe quien edita el mes.
  if (src.startsWith("/api/media/") && !claveDelCliente(src, clienteId)) throw new ErrorPublicar("Ese archivo no es de este cliente. Vuelve a añadirlo a la publicación.");
  if (src.startsWith("/api/media/")) return urlMedioPublico(env, origen, src);
  if (/^https:\/\//.test(src)) return src;
  throw new ErrorPublicar("Esta imagen es de las antiguas, guardadas dentro del calendario. Vuelve a añadirla a la publicación.");
}

/** Lo más que se espera al Container para revisar la portada antes de publicar: pasado, sale como está. */
const PLAZO_PORTADA_MS = 90_000;

/**
 * La ÚLTIMA barrera de la portada: lo programado antes de que existiera la revisión, un video cambiado después, o lo que
 * no se pudo mirar al programar. Aquí no hay nadie delante, así que se escoge un fotograma nítido y se sigue. Nunca frena
 * la publicación. TikTok no recibe portada: no hay nada que hacer a esta hora.
 */
async function asegurarPortada(env, acceso, fila, carga) {
  if (!env.VIDEO || !esDeMeta(fila.red) || !portadaPorRevisar(carga.post, [fila.red])) return;
  let reloj;
  try {
    await Promise.race([
      prepararYGuardar(env, acceso, { calendarId: fila.calendar_id, postId: fila.post_id, redes: [fila.red], clienteId: fila.client_id, forzar: true, soloPortada: true }),
      new Promise((ok) => { reloj = setTimeout(ok, PLAZO_PORTADA_MS); }),
    ]);
    const cal = await acceso.leerUno("calendars", { id: fila.calendar_id });
    const hallada = cal && buscarPublicacion(leerJSON(cal.days, []), fila.post_id);
    if (hallada) carga.post = hallada.post;
    const avisos = avisosDePortada(carga.post, [fila.red]);
    if (avisos.length) carga.aviso = avisos.join(" ");
  } catch (e) {
    console.error("portada antes de publicar:", e);
  } finally {
    clearTimeout(reloj);
  }
}

export async function procesarPublicacion(env, { id, owner_id: ownerId }) {
  const acceso = crearAcceso(env.DB, ownerId);
  let fila = await acceso.leerUno("publicaciones_programadas", { id });
  if (!fila || !EN_COLA.includes(fila.estado)) return null;

  // Reservarla. Ver «DOS VUELTAS A LA VEZ» en la cabecera.
  const marca = ahora();
  const tomada = await acceso.actualizar("publicaciones_programadas", { id, updated_at: fila.updated_at }, {
    // 15 minutos, no 5 (4-dic-2026): subir un video pesado a Facebook o a PostPeer puede tardar más de 5, y con la
    // reserva vencida la vuelta siguiente la tomaba OTRA VEZ mientras la primera seguía subiendo.
    estado: "procesando", siguiente_intento: dentroDe(RESERVA_MS), updated_at: marca,
  });
  if (!tomada) return null;
  fila = { ...fila, estado: "procesando", updated_at: marca };
  const carga = leerJSON(fila.carga, {});

  const guardar = async (cambios = {}) => {
    const t = ahora();
    await acceso.actualizar("publicaciones_programadas", { id }, { ...cambios, carga: JSON.stringify(carga), updated_at: t });
    fila = { ...fila, ...cambios, updated_at: t };
  };
  const avisar = () => difundir(env, ownerId, {
    tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, red: fila.red, variante: fila.variante ?? "post",
    // El aviso viaja con el evento: «Publicada en TikTok» mentía cuando lo
    // que pasó es que quedó en la bandeja del cliente, por terminar.
    estado: fila.estado, ...(fila.estado === "publicada" && carga.aviso ? { aviso: carga.aviso } : {}), por: FIRMA_SISTEMA,
  });

  try {
    // Antes del primer paso se relee la publicación: lo que sale es lo
    // que hay AHORA en el calendario, no lo que había al programar.
    if (!fila.contenedor_id && !carga.hijos && !fila.externo_id && fila.calendar_id) {
      const cal = await acceso.leerUno("calendars", { id: fila.calendar_id });
      const hallada = cal && buscarPublicacion(leerJSON(cal.days, []), fila.post_id);
      if (cal && !hallada) {
        await guardar({ estado: "cancelada", error: "Se quitó del calendario.", siguiente_intento: null });
        avisar();
        return fila;
      }
      if (hallada) carga.post = hallada.post;
      if ((fila.variante ?? "post") === "historia" && !conHistoria(carga.post)) {
        await guardar({ estado: "cancelada", error: "Se quitó la historia de la publicación.", siguiente_intento: null });
        avisar();
        return fila;
      }
      if ((fila.variante ?? "post") === "post") await asegurarPortada(env, acceso, fila, carga);
      const { errores } = revisarPublicacion(publicacionDeVariante(carga.post, fila.variante), [fila.red]);
      if (errores.length) throw new ErrorPublicar(errores.join(" "));
    }

    // La ÚLTIMA barrera de las historias automáticas: lo que sale es lo que SIGUE VIGENTE hoy. Una pieza vencida (la
    // promoción del mes pasado, una felicitación), apartada o aún sin revisar no se publica, por nada del mundo.
    const repost = carga.post?.repost;
    if (repost?.piezaId && !fila.calendar_id && !fila.contenedor_id && !fila.externo_id && !carga.hijos) {
      const pieza = await acceso.leerUno("historias_auto_piezas", { id: String(repost.piezaId) });
      const hoy = await hoyDe(acceso);
      if (!estaVigente(pieza, hoy) || estiloRetirado(pieza)) {
        const motivo = !pieza ? "La historia ya no existe." : estiloRetirado(pieza) ? "Ese diseño de historia ya no se usa: sólo salen las de un color con una frase del post." : pieza.excluida ? "Se apartó con «Que no salga»."
          : pieza.vigencia === "sin_revisar" ? "No sale: aún no se revisó si sigue vigente."
            : pieza.vigencia === "nunca" ? `No se reutiliza: ${pieza.vigencia_motivo || "es de un día concreto"}`
              : `Ya no está vigente (servía hasta el ${pieza.vigente_hasta}).`;
        await guardar({ estado: "cancelada", error: motivo, siguiente_intento: null });
        avisar();
        return fila;
      }
    }

    const cuenta = fila.cuenta_id ? await acceso.leerUno("cuentas_sociales", { id: fila.cuenta_id }) : null;
    if (!cuenta || (fila.red !== "tiktok" && !esDePostPeer(cuenta) && !cuenta.token_cifrado)) throw new ErrorPublicar("La cuenta de destino ya no está conectada. Revísala en Ajustes → Integraciones.");
    let token;
    let origen = "";
    if (fila.red === "tiktok") {
      // Por PostPeer: sin token por cuenta, la llave es del Worker.
      if (!esDePostPeer(cuenta)) throw new ErrorPublicar(ANTERIOR);
      if (!postpeerConfigurado(env)) throw new ErrorPublicar("Falta POSTPEER_API_KEY en el Worker: sin ella no se publica en TikTok.");
      origen = leerJSON(cuenta.datos, {}).origen || (await acceso.leerUno("integracion_meta", { id: ownerId }))?.origen || "";
    } else if ((fila.red === "youtube" || fila.red === "instagram") && esDePostPeer(cuenta)) {
      // YouTube e Instagram por PostPeer: como TikTok, sin token por cuenta.
      if (!postpeerConfigurado(env)) throw new ErrorPublicar(`Falta POSTPEER_API_KEY en el Worker: sin ella no se publica en ${nombrePostPeer(fila.red)} por PostPeer.`);
      origen = leerJSON(cuenta.datos, {}).origen || (await acceso.leerUno("integracion_meta", { id: ownerId }))?.origen || "";
    } else if (fila.red === "youtube") {
      token = await tokenYouTube(env, acceso, cuenta);
    } else {
      const meta = await acceso.leerUno("integracion_meta", { id: ownerId });
      if (!meta) throw new ErrorPublicar("Meta no está conectado. Conéctalo en Ajustes → Integraciones.");
      token = await descifrarMeta(env, cuenta.token_cifrado);
      origen = meta.origen;
    }
    const paso = { instagram: pasoInstagram, facebook: pasoFacebook, tiktok: pasoTikTok, youtube: pasoYouTube }[fila.red];
    if (!paso) throw new ErrorPublicar(`Publicar en ${REDES[fila.red]?.nombre ?? fila.red} todavía no está disponible.`);

    const contexto = { cuenta, token, origen, carga, guardar, fila: () => fila, avisarCampana: (m) => avisarFallo(env, acceso, fila, m, { publicada: true }) };
    const inicio = Date.now();
    for (let vuelta = 0; vuelta < 20; vuelta++) {
      const r = await paso(env, contexto);
      if (r.hecho) {
        await guardar({ estado: "publicada", error: null, siguiente_intento: null, publicada_at: fila.publicada_at ?? ahora() });
        // Mandada más de una vez a esta red: a la campana, para que alguien mire si salió repetida.
        if (enviosDe(carga) > 1) {
          try {
            await avisarFallo(env, acceso, fila, `Se mandó ${enviosDe(carga)} veces a ${REDES[fila.red]?.nombre ?? fila.red}: revisa que no haya salido repetida.`, { publicada: true });
          } catch (x) { console.error("aviso de envíos:", x); }
        }
        break;
      }
      const espera = r.esperar ?? 0;
      if (espera > 6000 || Date.now() - inicio + espera > PRESUPUESTO_MS) {
        await guardar({ siguiente_intento: dentroDe(espera) });
        // La bomba del espacio la mira A SU HORA (20 s después, no al minuto siguiente del cron): un reel o un carrusel
        // son varios pasos con esperas de Meta, y con sólo el cron tardaban minutos y parecía colgado.
        if (espera <= COLA_DESPIERTA_MS) await despertar(env, ownerId);
        break;
      }
      await dormir(espera);
    }
  } catch (e) {
    const intentos = (fila.intentos ?? 0) + 1;
    const mensaje = e instanceof ErrorPublicar ? e.message : e instanceof ErrorPostPeer ? mensajePostPeer(e) : e instanceof ErrorYouTube ? mensajeYouTube(e) : mensajeMeta(e);
    const transitorio = (e instanceof ErrorMeta || e instanceof ErrorPostPeer || e instanceof ErrorYouTube) && e.transitorio;
    const parcial = carga.tanda?.ids?.length ?? 0;
    if (fila.externo_id) {
      // Ya salió. Lo que falló es lo de después: no se vuelve a publicar.
      carga.aviso = `Se publicó, pero después: ${mensaje}`;
      await guardar({ estado: "publicada", siguiente_intento: null, publicada_at: fila.publicada_at ?? ahora() });
    } else if (parcial && !(transitorio && intentos < MAX_INTENTOS)) {
      // Una tanda de historias a medias: las que salieron, salieron. No se
      // repiten; se dice cuántas faltaron.
      carga.aviso = `Salieron ${parcial} de ${carga.tanda.total} historias; el resto falló: ${mensaje}`;
      await guardar({ estado: "publicada", externo_id: carga.tanda.ids[0], siguiente_intento: null, publicada_at: ahora() });
    } else if (transitorio && intentos < MAX_INTENTOS) {
      await guardar({
        intentos, error: mensaje,
        estado: fila.contenedor_id || carga.hijos || carga.tanda ? "procesando" : "programada",
        siguiente_intento: dentroDe(ESPERAS_MIN[intentos - 1] * 60_000),
      });
    } else {
      if (!(e instanceof ErrorPublicar)) console.error("publicar:", e);
      await guardar({ intentos, estado: "error", error: mensaje, siguiente_intento: null });
      // A la bandeja de quien la lleva: el cron publica sin nadie delante.
      await avisarFallo(env, acceso, fila, mensaje);
    }
  }
  avisar();
  return fila;
}

// ------------------------------------------------------------
// Instagram
// ------------------------------------------------------------

async function estadoContenedor(env, token, id, { video = false } = {}) {
  const c = await graph(env, token, `/${id}`, { params: { fields: "status_code,status" } });
  // Sin `status_code`, un video NO se da por terminado (4-dic-2026): publicar un reel a medio procesar es publicarlo cortado.
  return { codigo: c.status_code ?? (video ? "IN_PROGRESS" : "FINISHED"), detalle: c.status ?? "" };
}

/** Lo más que se espera a que Meta procese un video antes de dejarlo y avisar (en vez de publicarlo a medias). */
const ESPERA_MAX_CONTENEDOR_MS = 45 * 60_000;

/**
 * Una tanda de historias, una tras otra (Instagram y Facebook publican
 * las historias de una en una). El avance vive en `carga.tanda`: cuántas
 * salieron y sus ids. Una historia que ya salió no se repite nunca, y una
 * tanda que falla a medias queda «publicada» con cuántas faltaron.
 */
async function pasoTanda({ carga, guardar }, medios, { crear, listo = null, publicar }) {
  carga.tanda ??= { i: 0, ids: [], total: medios.length };
  const t = carga.tanda;
  if (t.i >= medios.length) {
    await guardar({ externo_id: t.ids.find((x) => x !== "desconocida") ?? "historia", publicada_at: ahora() });
    return { hecho: true };
  }
  const m = medios[t.i];
  // EL CANDADO (4-dic-2026): se mandó a publicar esta historia y no llegó respuesta. No se vuelve a mandar: Instagram
  // dice si el contenedor ya está publicado; Facebook no, y entonces se salta con aviso (ante la duda, no publicar).
  if (t.contenedor && t.publicando === t.contenedor) {
    const estado = listo ? await listo(t.contenedor) : "desconocido";
    if (estado === "espera") return { esperar: 20_000 };
    if (estado === "ok") {
      // Instagram dice que el contenedor sigue SIN publicar: es seguro mandarlo (abajo, como siempre).
      delete t.publicando;
    } else {
      // Publicada (Instagram lo dice) o desconocido (Facebook no lo dice, o el contenedor falló): no se vuelve a mandar.
      if (estado !== "publicada") {
        t.dudosas = (t.dudosas ?? 0) + 1;
        carga.aviso = `No se sabe si salió la historia ${t.i + 1}: se perdió la respuesta al publicarla y no se volvió a mandar, para no repetirla. Revisa el perfil.`;
      }
      t.ids.push(estado === "publicada" ? String(t.contenedor) : "desconocida");
      t.i += 1;
      delete t.contenedor;
      delete t.publicando;
      await guardar({});
      return { esperar: 0 };
    }
  }
  if (!t.contenedor) {
    t.contenedor = await crear(m);
    await guardar({});
    return { esperar: m.tipo === "video" ? 20_000 : 0 };
  }
  if (listo) {
    const estado = await listo(t.contenedor);
    if (estado === "espera") return { esperar: 20_000 };
    if (estado === "error") {
      delete t.contenedor;
      await guardar({});
      throw new ErrorMeta({ message: `No se pudo procesar la historia ${t.i + 1}.`, is_transient: true }, 400);
    }
  }
  t.publicando = t.contenedor;
  await guardar({});
  anotarEnvio(carga, null, `historia ${t.i + 1}`);
  const id = await publicar(t.contenedor, m);
  t.ids.push(String(id));
  t.i += 1;
  delete t.contenedor;
  delete t.publicando;
  await guardar({});
  return { esperar: 0 };
}

async function pasoInstagram(env, contexto) {
  if (esDePostPeer(contexto.cuenta)) return pasoInstagramPostPeer(env, contexto);
  const { cuenta, token, origen, carga, guardar, fila: actual } = contexto;
  const fila = actual();
  const ig = cuenta.externo_id;
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const destino = destinoInstagram(post);
  const medios = mediosParaRed(carga.post ?? {}, "instagram", fila.variante);
  const url = (src) => urlDe(env, origen, src, fila.client_id);
  const texto = textoPara(post, "instagram");
  // Hasta 3 cuentas públicas; el invitado acepta desde su app.
  const colab = colaboradoresDe(post);
  const conColab = colab.length && destino !== "historia" ? { collaborators: JSON.stringify(colab.slice(0, 3)) } : {};
  // Texto alternativo para lectores de pantalla (sólo imágenes del feed).
  const conAlt = post.altTexto?.trim() ? { alt_text: post.altTexto.trim().slice(0, 1000) } : {};

  // Historias: una tras otra, con su propio avance.
  if (destino === "historia") {
    if (fila.externo_id) return { hecho: true };
    return pasoTanda({ carga, guardar }, medios.slice(0, 10), {
      crear: async (m) => (await graph(env, token, `/${ig}/media`, {
        metodo: "POST",
        params: m.tipo === "video" ? { media_type: "STORIES", video_url: await url(m.src) } : { media_type: "STORIES", image_url: await url(m.src) },
      })).id,
      listo: async (id) => {
        const { codigo } = await estadoContenedor(env, token, id);
        return codigo === "IN_PROGRESS" ? "espera" : codigo === "PUBLISHED" ? "publicada" : codigo === "ERROR" || codigo === "EXPIRED" ? "error" : "ok";
      },
      publicar: async (id) => (await graph(env, token, `/${ig}/media_publish`, { metodo: "POST", params: { creation_id: id } })).id,
    });
  }

  // 4. Ya publicada: el enlace y el primer comentario, sin reintentar nada.
  if (fila.externo_id) {
    if (!fila.enlace) {
      try {
        const m = await graph(env, token, `/${fila.externo_id}`, { params: { fields: "permalink" } });
        await guardar({ enlace: m.permalink ?? "" });
      } catch { /* sin enlace, pero publicada */ }
    }
    const comentario = primerComentario(post);
    if (comentario && destino !== "historia" && !carga.comentado) {
      try {
        await graph(env, token, `/${fila.externo_id}/comments`, { metodo: "POST", params: { message: comentario } });
        carga.comentado = true;
      } catch (e) {
        carga.aviso = `Se publicó, pero no se pudo poner el primer comentario: ${mensajeMeta(e)}`;
      }
    }
    return { hecho: true };
  }

  // 2 y 3. El contenedor existe: esperar a que Meta lo tenga y publicarlo.
  if (fila.contenedor_id) {
    const esVideo = destino === "reel" || medios.some((m) => m.tipo === "video");
    const { codigo, detalle } = await estadoContenedor(env, token, fila.contenedor_id, { video: esVideo && destino !== "carrusel" });
    if (codigo === "IN_PROGRESS") {
      if (carga.contenedorAt && Date.now() - Date.parse(carga.contenedorAt) > ESPERA_MAX_CONTENEDOR_MS) {
        throw new ErrorPublicar("Instagram lleva más de 45 minutos procesando el video y no lo terminó: no se publica, para no sacarlo a medias. Reintenta o súbelo a mano.");
      }
      return { esperar: destino === "imagen" ? 3000 : 20_000 };
    }
    if (codigo === "PUBLISHED") {
      carga.aviso = "Instagram ya la tenía publicada; revisa el perfil para el enlace.";
      await guardar({ externo_id: fila.contenedor_id, publicada_at: ahora() });
      return { hecho: true };
    }
    if (codigo === "ERROR" || codigo === "EXPIRED") {
      // Se vuelve a crear en el siguiente intento: casi siempre es una
      // descarga que falló o un contenedor que caducó (24 h).
      delete carga.hijos;
      await guardar({ contenedor_id: null });
      throw new ErrorMeta({ message: `Instagram no pudo procesar el archivo (${detalle || codigo}).`, is_transient: (fila.intentos ?? 0) < 1 }, 400);
    }
    anotarEnvio(carga, "instagram", "media_publish");
    const r = await graph(env, token, `/${ig}/media_publish`, { metodo: "POST", params: { creation_id: fila.contenedor_id } });
    // Lo primero, antes de cualquier otra cosa: a partir de aquí un fallo
    // no puede volver a publicar.
    await guardar({ externo_id: r.id, publicada_at: ahora() });
    return { esperar: 0 };
  }

  // 1b. Carrusel: primero cada elemento, luego el conjunto.
  if (destino === "carrusel") {
    if (!carga.hijos) {
      const hijos = [];
      for (const m of medios.slice(0, 10)) {
        const params = m.tipo === "video"
          ? { media_type: "VIDEO", video_url: await url(m.src), is_carousel_item: true }
          : { image_url: await url(m.src), is_carousel_item: true, ...conAlt };
        hijos.push((await graph(env, token, `/${ig}/media`, { metodo: "POST", params })).id);
      }
      carga.hijos = hijos;
      await guardar({});
      return { esperar: medios.some((m) => m.tipo === "video") ? 20_000 : 0 };
    }
    for (const h of carga.hijos) {
      const { codigo, detalle } = await estadoContenedor(env, token, h);
      if (codigo === "IN_PROGRESS") return { esperar: 20_000 };
      if (codigo === "ERROR" || codigo === "EXPIRED") {
        delete carga.hijos;
        await guardar({});
        throw new ErrorMeta({ message: `Instagram no pudo procesar un elemento del carrusel (${detalle || codigo}).`, is_transient: (fila.intentos ?? 0) < 1 }, 400);
      }
    }
    const padre = await graph(env, token, `/${ig}/media`, {
      metodo: "POST", params: { media_type: "CAROUSEL", children: carga.hijos.join(","), caption: texto, ...conColab },
    });
    carga.contenedorAt = ahora();
    await guardar({ contenedor_id: padre.id });
    return { esperar: 0 };
  }

  // 1. El contenedor de un solo elemento.
  const primero = medios[0];
  let params;
  if (destino === "reel") {
    const video = medios.find((m) => m.tipo === "video");
    params = {
      media_type: "REELS", video_url: await url(video.src), caption: texto, share_to_feed: true, ...conColab,
      ...(post.audioNombre?.trim() ? { audio_name: post.audioNombre.trim().slice(0, 100) } : {}),
      ...(post.portada && !/\.(mp4|mov|m4v|webm)/i.test(post.portada) ? { cover_url: await url(post.portada) }
        // Sin imagen de portada, el fotograma elegido (en milisegundos).
        : Number.isFinite(post.portadaMs) && post.portadaMs >= 0 ? { thumb_offset: Math.round(post.portadaMs) } : {}),
    };
  } else {
    params = { image_url: await url(primero.src), caption: texto, ...conColab, ...conAlt };
  }
  const c = await graph(env, token, `/${ig}/media`, { metodo: "POST", params });
  carga.contenedorAt = ahora();
  await guardar({ contenedor_id: c.id });
  // Una foto suele estar lista al momento: se mira ya, y si no, en 3 s.
  return { esperar: primero.tipo === "video" || destino === "reel" ? 20_000 : 0 };
}

// ------------------------------------------------------------
// Facebook
// ------------------------------------------------------------

async function pasoFacebook(env, { cuenta, token, origen, carga, guardar, fila: actual, avisarCampana }) {
  const fila = actual();
  if (fila.externo_id) return { hecho: true };
  const pagina = cuenta.externo_id;
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const texto = textoPara(post, "facebook");
  const medios = mediosParaRed(carga.post ?? {}, "facebook", fila.variante);

  // Historias de la página: foto (se sube sin publicar y se publica como
  // historia) o video (subida en tres fases: empezar, subir, terminar).
  if (post.format === "historia") {
    return pasoTanda({ carga, guardar }, medios.slice(0, 10), {
      crear: async (m) => {
        if (m.tipo !== "video") {
          const f = await graph(env, token, `/${pagina}/photos`, { metodo: "POST", params: { url: await urlDe(env, origen, m.src, fila.client_id), published: false } });
          return `foto:${f.id}`;
        }
        const inicio = await graph(env, token, `/${pagina}/video_stories`, { metodo: "POST", params: { upload_phase: "start" } });
        const r = await fetch(inicio.upload_url, {
          method: "POST",
          headers: { Authorization: `OAuth ${token}`, file_url: await urlDe(env, origen, m.src, fila.client_id) },
        });
        if (!r.ok) throw new ErrorMeta({ message: `Facebook no pudo recibir el video de la historia (${r.status}).`, is_transient: r.status >= 500 }, r.status);
        return `video:${inicio.video_id}`;
      },
      publicar: async (contenedor) => {
        const [tipo, id] = contenedor.split(":");
        const r = tipo === "foto"
          ? await graph(env, token, `/${pagina}/photo_stories`, { metodo: "POST", params: { photo_id: id } })
          : await graph(env, token, `/${pagina}/video_stories`, { metodo: "POST", params: { upload_phase: "finish", video_id: id } });
        return r.post_id ?? r.id ?? id;
      },
    });
  }
  const video = medios.find((m) => m.tipo === "video");
  const url = (src) => urlDe(env, origen, src, fila.client_id);

  // EL CANDADO DE FACEBOOK (4-dic-2026). Publicar en la página es UNA llamada que no vuelve hasta que Facebook tiene el
  // archivo (un video de 77 MB, minutos). Si se cortaba esperando, se reintentaba como un fallo pasajero y Facebook, que
  // sí lo había recibido, lo publicaba otra vez: 57DMC, tres videos iguales. Ahora se apunta ANTES de mandar, y si no
  // llega respuesta no se manda otra: se BUSCA en la página (`recuperarFacebook`).
  if (carga.facebook?.enviadoAt) return recuperarFacebook(env, { token, pagina, texto, carga, guardar, avisarCampana });
  carga.facebook = { enviadoAt: ahora(), tipo: video ? "video" : "feed" };
  await guardar({});
  anotarEnvio(carga, "facebook", video ? "subida del video" : "publicación");

  let idPublicado;
  let enlace;
  try {
  if (video) {
    // Facebook no mezcla video y fotos: sale el video (el panel lo avisa).
    const r = await graph(env, token, `/${pagina}/videos`, {
      metodo: "POST", host: urlGraphVideo(env), params: { file_url: await url(video.src), description: texto },
    });
    idPublicado = r.id;
    enlace = `https://www.facebook.com/${pagina}/videos/${r.id}`;
  } else if (medios.length === 1) {
    const r = await graph(env, token, `/${pagina}/photos`, { metodo: "POST", params: { url: await url(medios[0].src), caption: texto } });
    idPublicado = r.post_id || r.id;
  } else if (medios.length > 1) {
    // Varias fotos: se suben sin publicar y se adjuntan a una sola entrada.
    const params = { message: texto };
    let i = 0;
    for (const m of medios.slice(0, 10)) {
      const f = await graph(env, token, `/${pagina}/photos`, { metodo: "POST", params: { url: await url(m.src), published: false } });
      params[`attached_media[${i++}]`] = JSON.stringify({ media_fbid: f.id });
    }
    idPublicado = (await graph(env, token, `/${pagina}/feed`, { metodo: "POST", params })).id;
  } else {
    idPublicado = (await graph(env, token, `/${pagina}/feed`, { metodo: "POST", params: { message: texto } })).id;
  }
  } catch (e) {
    // Un rechazo claro (permisos, formato): no se creó nada y se puede volver a mandar.
    if (e instanceof ErrorMeta && e.estado >= 400 && e.estado < 500 && !e.transitorio) {
      delete carga.facebook;
      await guardar({});
      throw e;
    }
    // Sin respuesta o un fallo de Meta: pudo quedar publicada. Pasajero, pero la vuelta siguiente la BUSCA, no la reenvía.
    throw new ErrorMeta({
      message: `Facebook no contestó bien al publicarla (${e instanceof ErrorMeta ? mensajeMeta(e) : e?.message ?? e}). No se manda otra: se busca en la página si llegó.`,
      is_transient: true,
    }, e?.estado ?? 0);
  }
  await guardar({ externo_id: idPublicado, enlace: enlace ?? `https://www.facebook.com/${idPublicado}`, publicada_at: ahora() });
  // La portada del video, ya publicado: si Facebook no la acepta, la que escoja Facebook.
  const portada = video ? String(post.portada ?? "") : "";
  if (portada.startsWith("/api/media/clientes/") && !/\.(mp4|mov|m4v|webm)/i.test(portada)) {
    try {
      await ponerPortadaFacebook(env, token, idPublicado, portada.replace(/^\/api\/media\//, ""));
    } catch (e) {
      carga.aviso = [carga.aviso, `Se publicó en Facebook, pero sin la portada: ${e instanceof ErrorMeta ? mensajeMeta(e) : e?.message ?? e}`].filter(Boolean).join(" ");
      await guardar({});
    }
  }
  return { hecho: true };
}

/** Cuánto se busca en la página lo que se mandó sin respuesta: un video tarda en aparecer; una foto o un texto, no. */
export const VENTANA_FB_VIDEO_MS = 30 * 60_000;
export const VENTANA_FB_FEED_MS = 5 * 60_000;

/** ¿Es el mismo texto? Sin mayúsculas ni espacios de más, por el principio (Facebook puede tocar enlaces o el final). */
/** La hora de Graph («2026-10-01T12:00:05+0000»): el «+0000» sin dos puntos no lo lee cualquier motor. */
const fechaGraph = (t) => Date.parse(String(t ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
const normalTexto = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
export const mismoTextoFacebook = (a, b) => normalTexto(a) === normalTexto(b);

/** Lo que hay en la página con el mismo texto, creado desde que se mandó: [{ id, enlace }], lo más antiguo primero. */
export async function buscarEnFacebook(env, { token, pagina, texto, tipo, enviadoAt }) {
  const esVideo = tipo === "video";
  const desde = Date.parse(enviadoAt) - 2 * 60_000;
  const r = await graph(env, token, esVideo ? `/${pagina}/videos` : `/${pagina}/published_posts`, {
    params: { fields: esVideo ? "id,description,created_time" : "id,message,created_time,permalink_url", limit: 25 },
  });
  return (Array.isArray(r?.data) ? r.data : [])
    .filter((x) => fechaGraph(x.created_time) >= desde && mismoTextoFacebook(esVideo ? x.description : x.message, texto))
    .sort((a, b) => fechaGraph(a.created_time) - fechaGraph(b.created_time))
    .map((x) => ({ id: String(x.id), enlace: esVideo ? `https://www.facebook.com/${pagina}/videos/${x.id}` : x.permalink_url || `https://www.facebook.com/${x.id}` }));
}

/**
 * Se mandó a Facebook y no llegó respuesta: ¿está en la página? Se miran los videos (o las publicaciones) creados desde
 * que se mandó con el mismo texto.
 * · UNA: era ésa, queda publicada con su id. No se manda otra.
 * · VARIAS: publicada con la primera, y aviso en la cola y en la campana: «hay N iguales, borra las que sobren».
 * · NINGUNA: se espera (un video tarda en aparecer). Pasada la ventana: una foto o un texto se vuelve a mandar UNA vez
 *   (aparecen al momento: si no está, no llegó); un video NO (podría seguir procesándose): para y avisa.
 */
async function recuperarFacebook(env, { token, pagina, texto, carga, guardar, avisarCampana }) {
  const fb = carga.facebook;
  const esVideo = fb.tipo === "video";
  const iguales = await buscarEnFacebook(env, { token, pagina, texto, ...fb });
  if (iguales.length) {
    const [primero] = iguales;
    carga.aviso = iguales.length === 1
      ? "La respuesta de Facebook se perdió, pero la publicación está en la página: no se mandó otra."
      : `OJO: en la página de Facebook hay ${iguales.length} publicaciones iguales de esta pieza (${iguales.map((x) => x.enlace).join(" · ")}). Borra las que sobren.`;
    anotarEnvio(carga, "facebook", `encontrada en la página (${iguales.length})`);
    await guardar({ externo_id: String(primero.id), enlace: primero.enlace, publicada_at: ahora() });
    if (iguales.length > 1) {
      try { await avisarCampana?.(carga.aviso); } catch (x) { console.error("aviso de duplicado:", x); }
    }
    return { hecho: true };
  }
  if (Date.now() - Date.parse(fb.enviadoAt) < (esVideo ? VENTANA_FB_VIDEO_MS : VENTANA_FB_FEED_MS)) return { esperar: 60_000 };
  if (!esVideo && !carga.facebookReenviada) {
    carga.facebookReenviada = true;
    delete carga.facebook;
    await guardar({});
    return { esperar: 0 };
  }
  throw new ErrorPublicar(
    `Se mandó a Facebook y no llegó respuesta, y a los ${Math.round((esVideo ? VENTANA_FB_VIDEO_MS : VENTANA_FB_FEED_MS) / 60_000)} minutos no aparece en la página. ` +
    "No se volvió a mandar, para no duplicarla: revisa la página y, si no está, usa «Reintentar».",
  );
}

// ------------------------------------------------------------
// TikTok, por PostPeer
// ------------------------------------------------------------

const ANTERIOR = "El TikTok de este cliente está conectado con la app anterior de TikTok, que ya no publica. Conéctalo con PostPeer en Ajustes → Integraciones.";

/**
 * ¿Va por PostPeer? TikTok (siempre, la app anterior ya no publica), YouTube (desde que Juan conectó su canal allí) e
 * Instagram (la EXCEPCIÓN de una cuenta sin página de Facebook: las demás van por Meta).
 */
export const esDePostPeer = (cuenta) => ["tiktok", "youtube", "instagram"].includes(cuenta?.red) && leerJSON(cuenta.datos, {})?.via === "postpeer";

/** El nombre de una red de PostPeer para los mensajes. */
const nombrePostPeer = (red) => REDES_POSTPEER[red] ?? "TikTok";
/** Dónde mirarla para no publicarla dos veces. */
const dondeMirar = (red) => (red === "youtube" ? "el canal de YouTube" : red === "instagram" ? "el perfil de Instagram" : "el perfil de TikTok");

/** Cuánto se espera a que PostPeer diga que salió antes de darlo por perdido. */
export const PLAZO_TIKTOK_MS = 30 * 60_000;

/**
 * 1. Preguntar a PostPeer qué deja la cuenta (privacidad pública, duración)
 *    y mandar la publicación: el video lo DESCARGA de la dirección firmada.
 *    Mandarla es lo único que no se repite: antes de enviar se apunta
 *    `carga.postpeer.enviadoAt`, y si no llega respuesta no se sabe si
 *    PostPeer la recibió —otra petición podría publicarla dos veces y gasta
 *    otro crédito—, así que queda en error para que una persona lo mire.
 *    Con el id de PostPeer guardado, nunca se manda otra.
 * 2. Preguntar en qué va (`GET /posts/{id}`) hasta que salga o falle. El
 *    webhook (`/api/webhooks/postpeer`) adelanta lo mismo sin esperar al cron.
 */
async function pasoTikTok(env, { cuenta, origen, carga, guardar, fila: actual }) {
  const fila = actual();
  if (fila.externo_id) return { hecho: true };
  const pp = (carga.postpeer ??= {});

  if (fila.contenedor_id) {
    return seguirPostPeer({ carga, guardar, fila }, leerPublicacion(await consultarPublicacion(env, fila.contenedor_id)));
  }
  candadoPostPeer(pp, "tiktok");

  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const video = mediosDe(post).find((m) => m.tipo === "video");
  // Sin video, fotos: una o un carrusel (no se mezclan; con video, sale el video).
  // De cada foto, la copia para TikTok (1080p, JPEG) si la preparó el navegador al programar; si no, el original.
  const fotos = video ? [] : fotosTikTok(post).map((f) => ({ ...f, src: post.adaptados?.[`tiktok|${f.src}`]?.src ?? f.src }));
  const medios = video ? [video] : fotos;
  if (!medios.length) throw new ErrorPublicar("Para TikTok hace falta un video o al menos una foto subidos a la publicación.");
  for (const m of medios) {
    const clave = String(m.src ?? "").replace(/^\/api\/media\//, "");
    if (!/^clientes\/[^/]+\//.test(clave)) throw new ErrorPublicar(`Para TikTok, ${video ? "el video tiene" : "las fotos tienen"} que estar subid${video ? "o" : "as"} a la publicación.`);
    if (!(await env.MEDIA.head(clave))) throw new ErrorPublicar(`${video ? "El video ya no está" : "Una de las fotos ya no está"} en el almacenamiento: vuelve a añadirl${video ? "o" : "a"} a la publicación.`);
  }
  if (!env.META_APP_SECRET) throw new ErrorPublicar("Falta META_APP_SECRET en el Worker: firma la dirección de la que PostPeer descarga el archivo.");
  if (!origen) throw new ErrorPublicar("No se sabe en qué dirección está la aplicación para que PostPeer descargue el archivo: vuelve a vincular el TikTok del cliente en Ajustes → Integraciones.");

  const info = await infoCreador(env, cuenta.externo_id);
  const problema = problemaConCreador(info, { segundos: video ? Number(video.duracion) : null });
  if (problema) throw new ErrorPublicar(problema);
  const cuerpo = video
    ? cuerpoPublicacion({
      texto: textoPara(post, "tiktok"), accountId: cuenta.externo_id, urlVideo: await urlMedioPublico(env, origen, video.src), info,
      clave: claveIdempotencia(fila, carga),
    })
    : cuerpoFotos({
      titulo: tituloTikTok(post), descripcion: textoPara(post, "tiktok"), accountId: cuenta.externo_id, info,
      urls: await Promise.all(fotos.map((f) => urlMedioPublico(env, origen, f.src))),
      clave: claveIdempotencia(fila, carga),
    });

  pp.enviadoAt = ahora();
  await guardar({});
  let respuesta;
  try {
    anotarEnvio(carga, fila.red, pp.recuperaciones ? "reenvío a PostPeer con la misma clave" : "envío a PostPeer");
    respuesta = await crearPublicacion(env, cuerpo);
  } catch (e) {
    // Sin respuesta, o un fallo del servidor de PostPeer: pudo quedar creada.
    if (e instanceof ErrorPostPeer && (e.sinRespuesta || e.estado >= 500)) {
      throw sinRespuestaPostPeer(e);
    }
    // Un rechazo claro (4xx): no se creó nada y se puede volver a mandar.
    delete pp.enviadoAt;
    await guardar({});
    throw e;
  }
  const lectura = leerPublicacion(respuesta);
  if (!lectura.postId) {
    // Los nombres de lo que llegó, para saber dónde viene el id la próxima vez (sin valores).
    const campos = Object.keys(datosDe(respuesta) ?? {}).slice(0, 12).join(", ") || "nada";
    throw new ErrorPublicar(
      `PostPeer aceptó la publicación pero no devolvió su id (llegó: ${campos}). Mira su panel antes de reintentar, para no publicarla dos veces.`,
    );
  }
  pp.desde = ahora();
  // Lo primero con el id: a partir de aquí nunca se manda otra.
  await guardar({ contenedor_id: lectura.postId });
  return seguirPostPeer({ carga, guardar, fila: actual() }, lectura);
}

async function seguirPostPeer({ carga, guardar, fila }, lectura, red = "tiktok") {
  const nombre = nombrePostPeer(red);
  const pp = (carga.postpeer ??= {});
  pp.estado = lectura.estadoPostPeer;
  if (lectura.privacidad) pp.privacidad = lectura.privacidad;
  if (lectura.estado === "publicada") {
    carga.aviso = [carga.aviso, avisoDePublicada(lectura)].filter(Boolean).join(" ") || undefined;
    await guardar({ externo_id: lectura.postId ?? fila.contenedor_id, enlace: lectura.enlace, publicada_at: ahora() });
    return { hecho: true };
  }
  if (lectura.estado === "fallida") {
    throw new ErrorPublicar(`${nombre} no la publicó (PostPeer): ${lectura.error || lectura.estadoPostPeer || "sin motivo"}.`);
  }
  const desde = Date.parse(pp.desde ?? fila.updated_at ?? "");
  if (Number.isFinite(desde) && Date.now() - desde > PLAZO_TIKTOK_MS) {
    throw new ErrorPublicar(
      `PostPeer lleva más de ${PLAZO_TIKTOK_MS / 60_000} minutos sin terminar (último estado: ${lectura.estadoPostPeer ?? "desconocido"}). ` +
      `Mira ${dondeMirar(red)} y el panel de PostPeer antes de reintentar, para no publicarla dos veces.`,
    );
  }
  await guardar({});
  return { esperar: 20_000 };
}

/** El aviso de una publicada: lo que diga PostPeer, y si la privacidad no fue la pública. */
function avisoDePublicada(lectura) {
  const avisos = [];
  if (lectura.privacidad && lectura.privacidad !== PRIVACIDAD_PUBLICA) {
    avisos.push(`TikTok la dejó con privacidad «${lectura.privacidad}», no pública: revísala en el perfil.`);
  }
  if (lectura.aviso) avisos.push(`PostPeer: ${lectura.aviso}`);
  return avisos.join(" ") || undefined;
}

/**
 * Un aviso del webhook de PostPeer sobre una fila de la cola. Adelanta lo
 * que el cron vería al preguntar: si salió, la cierra publicada; si
 * falló, en error. Sólo toca una fila que sigue esperando (sin
 * `externo_id`) y con su `updated_at` como condición: si el cron la tiene
 * entre manos, no se pisa —él mismo lo verá al preguntar—. Un aviso
 * repetido (PostPeer reintenta hasta tres veces) se descarta por su id.
 */
export async function aplicarAvisoPostPeer(env, { id, owner_id: ownerId }, lectura, eventoId = null) {
  const acceso = crearAcceso(env.DB, ownerId);
  const fila = await acceso.leerUno("publicaciones_programadas", { id });
  if (!fila || !["tiktok", "youtube", "instagram"].includes(fila.red) || fila.externo_id || !EN_COLA.includes(fila.estado)) return false;
  const carga = leerJSON(fila.carga, {});
  // Un Instagram por Meta también guarda un `contenedor_id`: sólo vale el aviso de lo que se mandó a PostPeer.
  if (fila.red === "instagram" && !carga.postpeer?.enviadoAt) return false;
  const pp = (carga.postpeer ??= {});
  if (eventoId && (pp.eventos ?? []).includes(eventoId)) return false;
  if (eventoId) pp.eventos = [...(pp.eventos ?? []), eventoId].slice(-20);
  pp.estado = lectura.estadoPostPeer;
  if (lectura.privacidad) pp.privacidad = lectura.privacidad;

  let cambios = {};
  if (lectura.estado === "publicada") {
    carga.aviso = [carga.aviso, avisoDePublicada(lectura)].filter(Boolean).join(" ") || undefined;
    cambios = { estado: "publicada", externo_id: fila.contenedor_id, enlace: lectura.enlace, error: null, siguiente_intento: null, publicada_at: ahora() };
  } else if (lectura.estado === "fallida") {
    cambios = { estado: "error", error: `${nombrePostPeer(fila.red)} no la publicó (PostPeer): ${lectura.error || lectura.estadoPostPeer || "sin motivo"}.`, siguiente_intento: null };
  }
  const n = await acceso.actualizar("publicaciones_programadas", { id, updated_at: fila.updated_at }, {
    ...cambios, carga: JSON.stringify(carga), updated_at: ahora(),
  });
  if (!n || !cambios.estado) return Boolean(n);
  const final = { ...fila, ...cambios };
  difundir(env, ownerId, {
    tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, red: fila.red, variante: fila.variante ?? "post",
    estado: final.estado, ...(final.estado === "publicada" && carga.aviso ? { aviso: carga.aviso } : {}), por: FIRMA_SISTEMA,
  });
  if (final.estado === "error") await avisarFallo(env, acceso, final, final.error);
  return true;
}

// ------------------------------------------------------------
// Instagram, por PostPeer (la excepción: una cuenta sin página de Facebook)
// ------------------------------------------------------------

/**
 * Como YouTube por PostPeer: los medios van por su dirección firmada (`/api/medio-publico/`) y PostPeer los descarga; se
 * apunta `enviadoAt` antes de mandar y el id de su publicación LO PRIMERO al volver, y después sólo se pregunta cómo va.
 * Lo que PostPeer no hace se dice en el aviso de la publicada, sin frenarla: el primer comentario, y una historia de
 * varias imágenes (PostPeer publica UNA por envío: sale la primera).
 */
async function pasoInstagramPostPeer(env, { origen, cuenta, carga, guardar, fila: actual }) {
  const fila = actual();
  if (fila.externo_id) return { hecho: true };
  const pp = (carga.postpeer ??= {});
  if (fila.contenedor_id) {
    return seguirPostPeer({ carga, guardar, fila }, leerPublicacion(await consultarPublicacion(env, fila.contenedor_id), "instagram"), "instagram");
  }
  candadoPostPeer(pp, "instagram");
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const destino = destinoInstagram(post);
  const medios = mediosParaRed(carga.post ?? {}, "instagram", fila.variante);
  if (!medios.length) throw new ErrorPublicar("Instagram necesita al menos una imagen o un video.");
  if (!medios.every((m) => String(m.src ?? "").startsWith("/api/media/clientes/"))) {
    throw new ErrorPublicar("Para Instagram por PostPeer, las imágenes y los videos tienen que estar subidos a la publicación.");
  }
  if (!env.META_APP_SECRET) throw new ErrorPublicar("Falta META_APP_SECRET en el Worker: firma la dirección de la que PostPeer descarga el archivo.");
  if (!origen) throw new ErrorPublicar("No se sabe en qué dirección está la aplicación para que PostPeer descargue el archivo: vuelve a vincular el Instagram del cliente en Ajustes → Integraciones.");
  const enviar = destino === "reel" ? [medios.find((m) => m.tipo === "video") ?? medios[0]] : destino === "historia" ? medios.slice(0, 1) : medios;
  const avisos = [];
  if (destino === "historia" && medios.length > 1) avisos.push(`PostPeer publica una historia por envío: salió la primera de ${medios.length}.`);
  if (destino !== "historia" && primerComentario(post)) avisos.push("El primer comentario no se puso: por PostPeer no se puede. Ponlo a mano en Instagram.");
  const conPortada = destino === "reel" && post.portada && !/\.(mp4|mov|m4v|webm)/i.test(post.portada) && String(post.portada).startsWith("/api/media/clientes/");
  const cuerpo = cuerpoInstagram({
    texto: textoPara(post, "instagram"), accountId: cuenta.externo_id, destino,
    medios: await Promise.all(enviar.map(async (m) => ({ tipo: m.tipo, url: await urlMedioPublico(env, origen, m.src) }))),
    colaboradores: colaboradoresDe(post), portadaUrl: conPortada ? await urlMedioPublico(env, origen, post.portada) : "",
    portadaMs: Number.isFinite(post.portadaMs) ? post.portadaMs : null, audio: post.audioNombre ?? "", alt: post.altTexto ?? "",
    clave: claveIdempotencia(fila, carga),
  });
  if (avisos.length) carga.aviso = avisos.join(" ");
  pp.enviadoAt = ahora();
  await guardar({});
  let respuesta;
  try {
    anotarEnvio(carga, fila.red, pp.recuperaciones ? "reenvío a PostPeer con la misma clave" : "envío a PostPeer");
    respuesta = await crearPublicacion(env, cuerpo);
  } catch (e) {
    if (e instanceof ErrorPostPeer && (e.sinRespuesta || e.estado >= 500)) {
      throw sinRespuestaPostPeer(e);
    }
    delete pp.enviadoAt;
    await guardar({});
    throw e;
  }
  const lectura = leerPublicacion(respuesta, "instagram");
  if (!lectura.postId) {
    const campos = Object.keys(datosDe(respuesta) ?? {}).slice(0, 12).join(", ") || "nada";
    throw new ErrorPublicar(`PostPeer aceptó la publicación pero no devolvió su id (llegó: ${campos}). Mira su panel antes de reintentar, para no publicarla dos veces.`);
  }
  pp.desde = ahora();
  await guardar({ contenedor_id: lectura.postId });
  return seguirPostPeer({ carga, guardar, fila: actual() }, lectura, "instagram");
}

// ------------------------------------------------------------
// YouTube
// ------------------------------------------------------------

/**
 * Trozos por vuelta del cron: cada uno es una petición de salida, y el
 * plan gratuito admite 50 por invocación para todo lo de esa vuelta.
 * Cuatro de 16 MiB son 64 MiB por minuto y por video.
 */
const TROZOS_POR_VUELTA = 4;

/**
 * La CATEGORÍA de YouTube: la de su configuración; si no, la automática que promete el panel: «Música» (10) si el video
 * es un video animado CON CANCIÓN, y si no «Gente y blogs» (22). Lee el proyecto por la capa de acceso (su dueño es el
 * de la fila).
 */
async function categoriaYouTube(env, fila, post) {
  if (/^\d{1,3}$/.test(String(post.youtube?.categoria ?? ""))) return String(post.youtube.categoria);
  const id = (Array.isArray(post.medios) ? post.medios : []).find((m) => m?.videoAnimado)?.videoAnimado;
  if (!id || !fila.owner_id) return "22";
  try {
    const proyecto = await crearAcceso(env.DB, fila.owner_id).leerUno("videos_proyectos", { id: String(id), client_id: fila.client_id });
    return proyecto && esCancion(leerJSON(proyecto.locucion, {})) ? "10" : "22";
  } catch {
    return "22";
  }
}

/** La clave contra duplicados de PostPeer: la fila y, si una persona la reintentó, el número de reintento (con la misma
 * clave PostPeer podría devolver el envío que ya falló en vez de intentarlo otra vez). */
export const claveIdempotencia = (fila, carga) => (Number(carga?.reintento) > 0 ? `${fila.id}-r${Number(carga.reintento)}` : fila.id);

/**
 * ANTES DE REINTENTAR (4-dic-2026). Lo que quedó en error tras mandarse a PostPeer muchas veces SÍ salió (se perdió la
 * respuesta, o PostPeer lo dio por fallido y la red lo publicó), y «Reintentar» lo publicaba otra vez: TikTok de Feria
 * del Lente, dos videos repetidos días después de su fallo. Antes de volver a mandar, se le pregunta a PostPeer qué hay
 * en esa cuenta desde que se creó la fila (`yaEnPostPeer`: la clave, el archivo o el texto).
 *   → null: no es de PostPeer (Meta, YouTube por Google): se reintenta como siempre.
 *   → { lectura: null }: no está: se reintenta.
 *   → { lectura }: la que está (publicada, en curso o fallida) y la cuenta.
 * Si PostPeer no contesta, lanza: ante la duda, no se manda.
 */
export async function comprobarEnPostPeer(env, acceso, fila) {
  const cuenta = fila.cuenta_id ? await acceso.leerUno("cuentas_sociales", { id: fila.cuenta_id }) : null;
  if (!cuenta || !(fila.red === "tiktok" || esDePostPeer(cuenta)) || !cuenta.externo_id) return null;
  const carga = leerJSON(fila.carga, {});
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const fuentes = [
    ...mediosDe(post).map((m) => m.src), post.image, post.portada, post.youtube?.miniatura,
    ...Object.values(post.adaptados ?? {}).map((a) => a?.src),
  ];
  const archivos = [...new Set(fuentes.map((s) => String(s ?? "")).filter((s) => s.startsWith("/api/media/clientes/")).map((s) => s.split("/").pop()))];
  const textos = fila.red === "youtube" ? [descripcionYouTube(post), post.youtube?.descripcion] : [textoPara(post, fila.red), tituloTikTok(post)];
  // Desde que se creó la fila (antes de cualquier envío), con un margen por relojes.
  const desde = new Date(Date.parse(fila.created_at ?? "") - 10 * 60_000 || Date.now() - 30 * 24 * 3600_000).toISOString();
  const posts = await publicacionesDeCuenta(env, { accountId: cuenta.externo_id, desde });
  return { lectura: yaEnPostPeer(posts, { red: fila.red, clave: fila.id, archivos, textos, historia: fila.variante === "historia" }), cuenta };
}

/** Cuántas veces se vuelve a mandar a PostPeer, con la misma clave, algo cuya respuesta se perdió. */
const MAX_RECUPERACIONES = 3;

/**
 * EL CANDADO DE POSTPEER (4-dic-2026). Se mandó y no llegó respuesta (el proceso se cortó esperando, o PostPeer falló):
 * no se sabe si la recibió. Antes eso paraba con error y una persona tenía que mirar. Ahora se vuelve a mandar con LA
 * MISMA clave contra duplicados (`claveIdempotencia`, sin tocar `reintento`): según su documentación, una clave repetida
 * NO publica otra vez y devuelve la publicación original (200), y la clave no caduca. Si nunca la recibió, la crea.
 * Con tope: a la cuarta, para y se avisa como antes.
 */
function candadoPostPeer(pp, red) {
  if (!pp.enviadoAt) return;
  pp.recuperaciones = (Number(pp.recuperaciones) || 0) + 1;
  if (pp.recuperaciones > MAX_RECUPERACIONES) {
    throw new ErrorPublicar(
      `Se mandó a PostPeer ${MAX_RECUPERACIONES + 1} veces con la misma clave y nunca llegó respuesta. Mira ${dondeMirar(red)} y el ` +
      "panel de PostPeer antes de reintentar.",
    );
  }
}

/** Sin respuesta o un 5xx al mandar: pasajero (se reintenta), y el reintento va con la MISMA clave (`candadoPostPeer`). */
const sinRespuestaPostPeer = (e) => new ErrorPostPeer(
  `PostPeer no contestó bien al mandarla (${mensajePostPeer(e)}). Se volverá a mandar con la misma clave contra duplicados: si ya ` +
  "la tenía, no la publica otra vez.", e.estado || 0, { red: true },
);

/**
 * EL REGISTRO DE ENVÍOS (4-dic-2026): cada vez que algo se MANDA a una red (lo que puede publicar), una línea en
 * `carga.envios`. Más de un envío en una fila es lo primero que hay que mirar si aparece un duplicado: antes no quedaba
 * rastro (Facebook subió tres veces el mismo video y la cola enseñaba una sola salida).
 */
function anotarEnvio(carga, red, que) {
  carga.envios = [...(Array.isArray(carga.envios) ? carga.envios : []), { at: ahora(), red, que }].slice(-20);
}

/** Cuántos envíos «de verdad» tiene una fila (lo que se lee en la cola y en `ver_cola`). */
export const enviosDe = (carga) => (Array.isArray(carga?.envios) ? carga.envios : [])
  .filter((e) => /^(envío a PostPeer|subida del video|publicación|media_publish)$/.test(e?.que ?? "")).length;

/**
 * YOUTUBE POR POSTPEER (worker/lib/postpeer.js): como TikTok. El video y la miniatura van por su dirección firmada
 * (`/api/medio-publico/`), PostPeer los descarga y sube; el id de su publicación se guarda LO PRIMERO y después sólo se
 * pregunta cómo va. Lo que preparó preparar_youtube (`post.youtube`: título, descripción, etiquetas, categoría,
 * privacidad, miniatura) manda; si no, lo que sale del texto de la publicación. La hora es la de la cola (a su hora se
 * manda con `publishNow`): `post.youtube.publicarEl` no se usa por aquí.
 */
async function pasoYouTubePostPeer(env, { cuenta, origen, carga, guardar, fila: actual }) {
  const fila = actual();
  if (fila.externo_id) return { hecho: true };
  const pp = (carga.postpeer ??= {});
  if (fila.contenedor_id) {
    return seguirPostPeer({ carga, guardar, fila }, leerPublicacion(await consultarPublicacion(env, fila.contenedor_id), "youtube"), "youtube");
  }
  candadoPostPeer(pp, "youtube");
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const video = mediosDe(post).find((m) => m.tipo === "video");
  const clave = String(video?.src ?? "").replace(/^\/api\/media\//, "");
  if (!/^clientes\/[^/]+\//.test(clave)) throw new ErrorPublicar("Para YouTube, el video tiene que estar subido a la publicación.");
  if (!(await env.MEDIA.head(clave))) throw new ErrorPublicar("El video ya no está en el almacenamiento: vuelve a añadirlo a la publicación.");
  if (!env.META_APP_SECRET) throw new ErrorPublicar("Falta META_APP_SECRET en el Worker: firma la dirección de la que PostPeer descarga el archivo.");
  if (!origen) throw new ErrorPublicar("No se sabe en qué dirección está la aplicación para que PostPeer descargue el video: vuelve a vincular el YouTube del cliente en Ajustes → Integraciones.");
  // La miniatura: la de su configuración de YouTube o la portada (una imagen subida); sin ella, la que escoja YouTube.
  const miniatura = miniaturaYouTube(post);
  const conMiniatura = Boolean(miniatura);
  const privacidad = VISIBILIDADES_YOUTUBE.includes(post.youtube?.privacidad) ? post.youtube.privacidad : privacidadDe(cuenta);
  const cuerpo = cuerpoYouTube({
    descripcion: descripcionYouTube(post), titulo: tituloYouTube(post), etiquetas: etiquetasYouTube(post), visibilidad: privacidad,
    categoria: await categoriaYouTube(env, fila, post), accountId: cuenta.externo_id, urlVideo: await urlMedioPublico(env, origen, video.src),
    urlMiniatura: conMiniatura ? await urlMedioPublico(env, origen, miniatura) : "", clave: claveIdempotencia(fila, carga),
    playlistId: post.youtube?.playlistId ?? "", primerComentario: post.youtube?.primerComentario ?? "", ia: post.youtube?.ia === true,
  });
  pp.enviadoAt = ahora();
  await guardar({});
  let respuesta;
  try {
    anotarEnvio(carga, fila.red, pp.recuperaciones ? "reenvío a PostPeer con la misma clave" : "envío a PostPeer");
    respuesta = await crearPublicacion(env, cuerpo);
  } catch (e) {
    if (e instanceof ErrorPostPeer && (e.sinRespuesta || e.estado >= 500)) {
      throw sinRespuestaPostPeer(e);
    }
    delete pp.enviadoAt;
    await guardar({});
    throw e;
  }
  const lectura = leerPublicacion(respuesta, "youtube");
  if (!lectura.postId) {
    const campos = Object.keys(datosDe(respuesta) ?? {}).slice(0, 12).join(", ") || "nada";
    throw new ErrorPublicar(`PostPeer aceptó el video pero no devolvió su id (llegó: ${campos}). Mira su panel antes de reintentar, para no publicarlo dos veces.`);
  }
  pp.desde = ahora();
  await guardar({ contenedor_id: lectura.postId });
  return seguirPostPeer({ carga, guardar, fila: actual() }, lectura, "youtube");
}

/**
 * 1. Abrir la sesión de subida y GUARDARLA antes de mandar nada: con ella
 *    guardada, un fallo se reanuda en la misma sesión en vez de abrir
 *    otra (que, si la primera llegó a terminar, sería un segundo video).
 * 2. Un trozo por paso, con lo que Google dice que ya tiene. Tras un fallo
 *    a medias, primero se le pregunta dónde iba.
 * 3. Al terminar, el id del video se guarda lo primero; después, la
 *    portada, que si falla sólo deja un aviso.
 */
async function pasoYouTube(env, contexto) {
  if (esDePostPeer(contexto.cuenta)) return pasoYouTubePostPeer(env, contexto);
  const { cuenta, token, carga, guardar, fila: actual } = contexto;
  const fila = actual();
  const post = publicacionDeVariante(carga.post ?? {}, fila.variante);
  const yt = (carga.youtube ??= {});

  // 3. Ya salió: la portada, sin volver a subir nada.
  if (fila.externo_id) {
    // La miniatura que preparó preparar_youtube (1280×720) manda sobre la portada de la publicación.
    const portada = String(post.youtube?.miniatura || (esPortadaAuto(post) ? "" : post.portada) || "");
    if (!yt.portadaHecha && portada.startsWith("/api/media/clientes/") && !/\.(mp4|mov|m4v|webm)/i.test(portada)) {
      yt.portadaHecha = true;
      try {
        await ponerPortadaYouTube(env, token, fila.externo_id, portada.replace(/^\/api\/media\//, ""));
      } catch (e) {
        carga.aviso = [carga.aviso, `Se publicó, pero sin la portada: ${mensajeYouTube(e)}`].filter(Boolean).join(" ");
      }
      await guardar({});
    }
    return { hecho: true };
  }

  // 1. La sesión.
  if (!fila.contenedor_id) {
    const video = mediosDe(post).find((m) => m.tipo === "video");
    const clave = String(video?.src ?? "").replace(/^\/api\/media\//, "");
    if (!/^clientes\/[^/]+\//.test(clave)) throw new ErrorPublicar("Para YouTube, el video tiene que estar subido a la publicación.");
    const cabeza = await env.MEDIA.head(clave);
    if (!cabeza) throw new ErrorPublicar("El video ya no está en el almacenamiento: vuelve a añadirlo a la publicación.");
    const privacidad = ["public", "unlisted", "private"].includes(post.youtube?.privacidad) ? post.youtube.privacidad : privacidadDe(cuenta);
    const tipo = cabeza.httpMetadata?.contentType || "video/mp4";
    const sesion = await abrirSubidaYouTube(token, {
      tamano: cabeza.size, tipo,
      recurso: recursoDeVideo({
        titulo: tituloYouTube(post), descripcion: descripcionYouTube(post), etiquetas: etiquetasYouTube(post), privacidad,
        // Lo que preparó preparar_youtube: la categoría (Música en una canción) y la hora a la que lo publica YouTube.
        categoria: await categoriaYouTube(env, fila, post), publicarEl: post.youtube?.publicarEl ?? null,
      }),
    });
    carga.youtube = { clave, tamano: cabeza.size, tipo, enviados: 0, privacidad, short: esShortYouTube(post) };
    await guardar({ contenedor_id: sesion });
    return { esperar: 0 };
  }

  // 2. Un trozo, o la pregunta de dónde iba.
  if (!yt.tamano) throw new ErrorPublicar("Se perdió el avance de la subida. Reintenta la publicación.");
  contexto.trozos = contexto.trozos ?? 0;
  if (contexto.trozos >= TROZOS_POR_VUELTA) return { esperar: 30_000 };
  let r;
  try {
    r = yt.consultar
      ? await consultarSubidaYouTube(token, fila.contenedor_id, yt.tamano)
      : await subirTrozoYouTube(env, token, { sesion: fila.contenedor_id, clave: yt.clave, desde: yt.enviados, tamano: yt.tamano, tipo: yt.tipo });
  } catch (e) {
    // No se sabe cuánto llegó: la próxima vez, se pregunta antes.
    yt.consultar = true;
    await guardar({});
    throw e;
  }
  if (!yt.consultar) contexto.trozos += 1;
  yt.consultar = false;

  if (r.caducada) {
    // La sesión caducó sin terminar (dura una semana): no llegó a crear
    // ningún video, así que se abre otra en el siguiente intento.
    carga.youtube = {};
    await guardar({ contenedor_id: null });
    throw new ErrorYouTube({ estado: 503, razon: "backendError", mensaje: "La sesión de subida caducó; se vuelve a empezar." });
  }
  if (r.hecho) {
    const id = String(r.video?.id ?? "");
    if (!id) throw new ErrorYouTube({ estado: 502, razon: "sinId", mensaje: "YouTube terminó la subida sin devolver el video." });
    const salio = r.video?.status?.privacyStatus;
    if (salio && salio !== yt.privacidad) {
      carga.aviso = `YouTube la dejó en «${PRIVACIDADES_YOUTUBE[salio] ?? salio}» y no en «${PRIVACIDADES_YOUTUBE[yt.privacidad]}»: mientras Google no audite el proyecto, lo subido por la API queda privado. Cámbialo desde YouTube Studio.`;
    }
    // Lo primero: a partir de aquí un fallo ya no vuelve a subir nada.
    await guardar({ externo_id: id, enlace: enlaceYouTube(id, yt.short), publicada_at: ahora() });
    return { esperar: 0 };
  }
  yt.enviados = r.enviados;
  await guardar({});
  return { esperar: 0 };
}
