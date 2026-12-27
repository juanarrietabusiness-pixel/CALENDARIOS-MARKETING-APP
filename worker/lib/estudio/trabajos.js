// ============================================================
// Los trabajos del Estudio: pedir, avanzar por pasos, cancelar, reintentar
//
// Un trabajo es una fila con su estado. `avanzarTrabajo()` da UN paso
// acotado —una imagen— y guarda su avance; el mismo principio que la cola
// de Instagram: cada paso guarda lo hecho y el siguiente sigue. Nadie
// espera dentro del Worker.
//
// QUIÉN AVANZA. El navegador, mientras se mira la pantalla (POST …/avanzar
// en cuanto termina el paso anterior), y el cron (`avanzarPendientes`,
// último paso de la vuelta de cada minuto) para lo que nadie mira. Los dos
// llaman a la MISMA función.
//
// UN PASO A LA VEZ. Dos que avancen el mismo trabajo generarían la imagen
// dos veces y la cobrarían dos veces. El permiso es `bloqueado_hasta`: se
// reserva con el valor que se leyó como CONDICIÓN del UPDATE (el que llega
// segundo no cambia ninguna fila) y se suelta al terminar. Si el Worker
// muere a medias, caduca solo.
//
// IDEMPOTENCIA. El archivo se guarda en R2 y en la galería ANTES de tocar
// el trabajo, y el trabajo apunta su id; un paso repetido después de un
// fallo a medias ve el archivo apuntado y no cuenta dos veces lo mismo.
//
// LO QUE NO PUEDE PASAR. Un trabajo que se pierde no se queda «en marcha»
// para siempre: tiene plazo, y termina en `fallido` con el motivo escrito
// en palabras, que es lo que la pantalla enseña.
// ============================================================

import { uuid } from "../ids.js";
import { difundir } from "../vivo.js";
import { despertar } from "../despertar.js";
import { bloqueoPorPresupuesto, registrarConsumoFijo, topeSinPreguntar, puertaDeFuncion } from "../configIA.js";
import { MOTORES } from "./motores.js";
import { esEdicion } from "./meta.js";
import { ErrorMotor, aBase64 } from "./gemini.js";
import { abrirDescarga, guardarDescarga, TOPE_VIDEO, TOPE_IMAGEN } from "./descarga.js";
import { claveDeArchivo, claveDelCliente, medidasDe, medidasDeVideo, tipoPorBytes } from "./archivos.js";
import { crearAcceso, estudioPendiente } from "../acceso.js";
import { terminarAudio } from "./locucion.js";
import { terminarMusica, aElevenLabs } from "./musica.js";
import { modeloDelEstudio as modeloDeVozDelEstudio } from "../../../src/lib/voces.js";
import { modeloDelEstudio as modeloDeMusicaDelEstudio, ESPERA_KIE_AUTO_MS } from "../../../src/lib/musica.js";
import {
  modeloPorId, MODELOS_RETIRADOS, retirado, validarPedido, pideConfirmar, textoCosto, estaVivo, MEDIDAS, proporcionDe, estimar, enCola,
  esModeloDelCliente,
} from "../../../src/lib/estudioCatalogo.js";
import { decidirConfirmacion, textoDelMotivo } from "../../../src/lib/sinPreguntar.js";
import { clavesDeLaMarca } from "../../../src/lib/kitMarca.js";
import { fotosDelCatalogo } from "../../../src/lib/estudioMercado.js";

/** Cuánto vale un permiso de paso: lo que tarda Gemini en darse por vencido, más margen. */
export const RESERVA_MS = 150_000;
/** Un trabajo que lleva más que esto vivo se da por perdido. */
export const PLAZO_TRABAJO_MS = 30 * 60_000;
// Una voz tarda segundos: si a los 12 minutos Kie sigue «en espera» (pasó en la primera prueba real de ElevenLabs v3,
// con la tarea cobrada y «running» en su panel), no va a llegar. Kie mismo corta con 408 a los 10 minutos.
export const PLAZO_AUDIO_MS = 12 * 60_000;
const plazoDe = (fila) => (fila.tipo === "audio" ? PLAZO_AUDIO_MS : PLAZO_TRABAJO_MS);
/** Desde cuándo corre el plazo: la creación, o el momento en que una música «auto» pasó de Kie a ElevenLabs. */
const inicioDelPlazo = (fila) => {
  const cambio = leerJSON(fila.ajustes, {})?.cambio?.at;
  return Date.parse(cambio || fila.created_at);
};
/** Veces que se reintenta solo un fallo pasajero (saturación, red, tiempo). */
export const MAX_INTENTOS = 2;

const TIPOS_REALES = Object.freeze(["image/png", "image/jpeg", "image/webp"]);

/** Un fallo de una petición, con el código HTTP con el que contestar. */
export class ErrorEstudio extends Error {
  constructor(mensaje, estado = 400, extra = {}) {
    super(mensaje);
    this.name = "ErrorEstudio";
    this.estado = estado;
    Object.assign(this, extra);
  }
}

const leerJSON = (texto, defecto) => {
  try { const v = JSON.parse(texto); return v ?? defecto; } catch { return defecto; }
};

/** Un trabajo como lo ve el navegador: sin dueño ni ids del motor. */
export function trabajoPublico(f) {
  if (!f) return null;
  return {
    id: f.id, clientId: f.client_id, estado: f.estado, tipo: f.tipo, motor: f.motor, modelo: f.modelo,
    prompt: f.prompt, n: f.n, ajustes: leerJSON(f.ajustes, {}), medios: leerJSON(f.medios, {}),
    archivos: leerJSON(f.archivos, []), nota: f.nota, error: f.error, costoEstimado: f.costo_estimado, costo: f.costo,
    origen: f.origen, creadoPor: f.creado_por, calendarId: f.calendar_id, postId: f.post_id, carpetaId: f.carpeta_id,
    creado: f.created_at, actualizado: f.updated_at, terminado: f.terminado_at,
  };
}

/** Lo que se dice por el socket: lo mínimo, la pantalla relee lo demás. */
function anunciar(env, acceso, fila, por) {
  difundir(env, acceso.ownerId, {
    tipo: "estudio", clientId: fila.client_id, trabajoId: fila.id, estado: fila.estado,
    por: por ?? { userId: "sistema", nombre: "Estudio", color: "", tab: null },
  });
}

// ------------------------------------------------------------
// Pedir
// ------------------------------------------------------------

/**
 * Qué imagen de apoyo falta, dicho para la persona: el logo, una foto del producto «X», la plantilla «Y»… con dónde se
 * arregla. Antes era siempre «Una de las imágenes ya no existe» y no había forma de saber cuál. Sólo en el camino del
 * error (lee el catálogo; mercado.js se importa al momento: por kit.js, importa este módulo).
 */
async function deLaMarca(acceso, cliente, clave) {
  try {
    const { leerMercado } = await import("../mercado.js");
    const mercado = await leerMercado(acceso, cliente.id).catch(() => null);
    return clavesDeLaMarca(leerJSON(cliente.kit_marca, {}), mercado ? fotosDelCatalogo(mercado.catalogo) : []).get(clave) ?? null;
  } catch { return null; /* sin el catálogo, el mensaje de siempre */ }
}

const IMAGEN_PERDIDA = "Una de las imágenes de apoyo ya no existe (se borró de la galería). Quítala del pedido o súbela otra vez.";

/**
 * Lo que se hace con una imagen de apoyo que ya no está en R2. Si es de la MARCA (el logo, una plantilla, la muestra
 * de la letra, una foto del catálogo…), la pieza se crea SIN ella y la nota lo dice: un logo borrado tumbaba carruseles
 * enteros, lámina a lámina, por algo que la pieza puede llevar o no. Cualquier otra (la imagen que se corrige, la
 * lámina anterior, lo puesto a mano) cambia lo que se pidió: corta, con el motivo. Devuelve el aviso para la nota.
 */
async function sinLaQueFalta(acceso, cliente, clave) {
  const d = cliente ? await deLaMarca(acceso, cliente, clave) : null;
  if (!d) throw new ErrorEstudio(IMAGEN_PERDIDA, 404);
  return `Se creó sin ${d.que}: ya no existe. ${d.arreglo}`;
}

/** El aviso de las imágenes de la marca que faltaban, para la nota del trabajo. */
const notaDeFaltantes = (medios) => (Array.isArray(medios?.faltaron) ? medios.faltaron.join(" ").slice(0, 400) : "");

/**
 * Crea un trabajo. No genera nada: eso lo hace el primer `avanzar`. Todo lo
 * que puede rechazarse se rechaza AQUÍ, antes de gastar: el modelo, la
 * llave, las referencias, la confirmación de un costo alto y el presupuesto.
 */
export async function crearTrabajo(env, acceso, cliente, datos, { usuario = null, origen = "persona", por = null } = {}) {
  const v = validarPedido(datos);
  if (!v.ok) throw new ErrorEstudio(v.error, 400);
  const { modelo, prompt, n, ajustes, medios, costoEstimado } = v.pedido;

  // Lo que la plataforma le apagó a esta empresa (0092): el modelo, o todo el video. Antes que la llave: no es que
  // falte, es que no lo tiene.
  const apagado = await puertaDeFuncion(acceso, { modelo });
  if (apagado) throw new ErrorEstudio(apagado, 403, { codigo: "plan" });

  const motor = MOTORES[modelo.motor];
  if (!motor?.activo(env)) {
    throw new ErrorEstudio(
      `${modelo.nombre} necesita la llave ${motor?.llave ?? "del motor"}, que este servidor no tiene. El administrador la pone como secreto del Worker.`,
      503, { codigo: "sin_llave" },
    );
  }

  // Lo que el motor no admite se dice AHORA, no a mitad del trabajo.
  const motivo = motor.validar?.(modelo, v.pedido);
  if (motivo) throw new ErrorEstudio(motivo, 400);

  // Los medios (referencias, imagen inicial y final) son del MISMO cliente y existen: el id llega del navegador y no se cree.
  const guardados = {};
  const faltaron = [];
  for (const rol of ["reference", "start", "end", "video"]) {
    for (const valor of medios[rol] ?? []) {
      const clave = claveDelCliente(valor, cliente.id);
      if (!clave) throw new ErrorEstudio(rol === "video" ? "El video no es de este cliente." : "Una de las imágenes no es de este cliente.", 400);
      if (!(await env.MEDIA.head(clave))) {
        if (rol === "video") throw new ErrorEstudio("El video ya no existe.", 404);
        if (rol !== "reference") throw new ErrorEstudio(IMAGEN_PERDIDA, 404);
        faltaron.push(await sinLaQueFalta(acceso, cliente, clave));
        continue;
      }
      (guardados[rol] ??= []).push(clave);
    }
  }
  if (faltaron.length) guardados.faltaron = faltaron;

  // La segunda confirmación (desde 0,50 $), salvo que el espacio tenga fijado «crear imágenes sin preguntar» y sea una
  // IMAGEN con el modelo del cliente dentro del tope (src/lib/sinPreguntar.js). El ajuste sólo se lee si haría falta.
  if (pideConfirmar(costoEstimado) && !datos.confirmado) {
    const tope = modelo.tipo === "imagen" ? await topeSinPreguntar(acceso) : 0;
    const activos = Object.fromEntries(Object.entries(MOTORES).map(([k, m]) => [k, Boolean(m.activo?.(env))]));
    const otroMotor = modelo.tipo === "imagen" && !esModeloDelCliente(modelo.id, activos, leerJSON(cliente?.kit_marca, {})?.modelos ?? {});
    const d = decidirConfirmacion({ tope, costo: costoEstimado, tipo: modelo.tipo, otroMotor });
    if (d.preguntar) {
      throw new ErrorEstudio(
        [`Este pedido cuesta ${textoCosto(costoEstimado)}. Confírmalo para seguir.`, textoDelMotivo({ ...d, tope }),
          d.motivo === "otro_motor" ? `${modelo.nombre} no es el modelo de este cliente: con «crear sin preguntar» fijado, otro motor se confirma.` : ""].filter(Boolean).join(" "),
        409, { codigo: "confirmar", costo: costoEstimado, motivo: d.motivo },
      );
    }
  }
  if (costoEstimado > 0) {
    const bloqueo = await bloqueoPorPresupuesto(acceso, { costo: costoEstimado });
    if (bloqueo) throw new ErrorEstudio(bloqueo, 402, { codigo: "presupuesto" });
  }

  const ahora = new Date().toISOString();
  const fila = await acceso.insertar("estudio_trabajos", {
    id: uuid(), client_id: cliente.id, estado: "en_cola", tipo: modelo.tipo, motor: modelo.motor, modelo: modelo.id,
    prompt, n, ajustes: JSON.stringify(ajustes), medios: JSON.stringify(guardados),
    remoto: "[]", archivos: "[]", nota: faltaron.join(" ").slice(0, 400), intentos: 0, bloqueado_hasta: "", costo_estimado: costoEstimado, costo: 0, error: "",
    origen, creado_por: usuario?.id ?? null,
    calendar_id: datos.calendarId ? String(datos.calendarId).slice(0, 80) : null,
    post_id: datos.postId ? String(datos.postId).slice(0, 80) : null,
    carpeta_id: datos.carpetaId ? String(datos.carpetaId).slice(0, 80) : null,
    created_at: ahora, updated_at: ahora, terminado_at: null,
  });
  // Otra vez con el pedido ya apuntado: dos a la vez pasaban los dos la comprobación de arriba.
  const pasado = costoEstimado > 0 ? await bloqueoPorPresupuesto(acceso, { costo: costoEstimado, yaApuntado: true }) : null;
  if (pasado) {
    await acceso.borrar("estudio_trabajos", { id: fila.id });
    throw new ErrorEstudio(pasado, 402, { codigo: "presupuesto" });
  }
  anunciar(env, acceso, fila, por);
  // Que siga aunque se cierre la pantalla: la bomba del espacio lo avanza en segundos (antes, el cron, uno por minuto).
  await despertar(env, acceso.ownerId);
  return fila;
}

// ------------------------------------------------------------
// Avanzar
// ------------------------------------------------------------

const MAX_VIDEO_REFERENCIA = 50 * 1024 * 1024;

/**
 * Las imágenes que lleva un trabajo (referencias, inicial, final) y su video de referencia, de R2. Una que falta
 * corta el paso: seguir sin ella cambiaría lo que se pidió. Con `base64` cada imagen trae además su texto en base64
 * (lo piden Gemini y Omni).
 */
async function cargarMedios(env, acceso, fila, modelo, { base64 = false } = {}) {
  const guardados = leerJSON(fila.medios, {});
  const limite = { reference: modelo.referencias || 0, start: modelo.inicial || 0, end: modelo.final || 0, video: modelo.video || 0 };
  const salida = { reference: [], start: [], end: [], video: [], faltaron: [...(guardados.faltaron ?? [])] };
  for (const rol of ["reference", "start", "end", "video"]) {
    for (const clave of (guardados[rol] ?? []).slice(0, limite[rol])) {
      const obj = await env.MEDIA.get(clave);
      if (!obj && rol === "reference") {
        // Se borró después de pedir (o el trabajo es de antes de comprobarlo al crear): si es de la marca, sin ella.
        const cliente = await acceso.leerUno("clients", { id: fila.client_id }).catch(() => null);
        try { salida.faltaron.push(await sinLaQueFalta(acceso, cliente, clave)); continue; } catch {
          throw new ErrorMotor(IMAGEN_PERDIDA, 422);
        }
      }
      if (!obj) throw new ErrorMotor(rol === "video" ? "El video de referencia ya no existe." : IMAGEN_PERDIDA, 422);
      if (rol === "video") {
        // El video va tal cual al almacén del motor: sólo MP4 o WebM y con tope (el Worker lo tiene en memoria al subirlo).
        const mime = obj.httpMetadata?.contentType || "";
        if (!/^video\/(mp4|webm)$/.test(mime)) throw new ErrorMotor("El video de referencia tiene que ser MP4 o WebM.", 422);
        if (obj.size > MAX_VIDEO_REFERENCIA) throw new ErrorMotor("El video de referencia pesa más de 50 MB.", 422);
        salida.video.push({ mime, bytes: await obj.arrayBuffer() });
        continue;
      }
      const mime = obj.httpMetadata?.contentType || "image/jpeg";
      if (modelo.motor !== "prueba" && !TIPOS_REALES.includes(mime)) {
        throw new ErrorMotor("Una tarjeta de prueba o un archivo que no es PNG, JPEG o WebP no sirve de imagen para un motor real.", 422);
      }
      const bytes = await obj.arrayBuffer();
      salida[rol].push({ mime, bytes, ...(base64 ? { base64: aBase64(bytes) } : {}) });
    }
  }
  return salida;
}

/**
 * Suelta el trabajo con lo que cambió. El UPDATE lleva como condición el
 * permiso que se reservó: si mientras tanto alguien lo canceló, no se pisa.
 * Devuelve true si se escribió.
 */
async function soltar(acceso, fila, permiso, cambios) {
  const n = await acceso.actualizar(
    "estudio_trabajos",
    { id: fila.id, bloqueado_hasta: permiso, estado: fila.estado },
    { ...cambios, bloqueado_hasta: "", updated_at: new Date().toISOString() },
  );
  return n === 1;
}

// Un trabajo que falla no se queda con la nota del paso anterior («… Se reintenta.»): parecía que seguía reintentando.
const cerrada = (estado, cambios) => ({ estado, terminado_at: new Date().toISOString(), ...(estado === "fallido" ? { nota: "" } : {}), ...cambios });

/** Cada cuánto se mira un video en cola si el motor no dice otra cosa. */
const CADA_POR_DEFECTO = 8_000;

/**
 * Cuánto falta (ms) para que valga la pena volver a mirar un trabajo de COLA, o 0 si ya toca (o no es de cola).
 * Mirar un video cada 200 ms no lo hace llegar antes y cuesta una petición al motor y tres escrituras a D1.
 * Pura.
 */
export function esperaDe(fila, ahoraMs = Date.now()) {
  const remoto = leerJSON(fila.remoto, []);
  if (!remoto.length || remoto.length < fila.n) return 0;
  const pendientes = remoto.filter((r) => !r.hecho && !r.perdido);
  if (!pendientes.length) return 0;
  const proximo = Math.min(...pendientes.map((r) => Date.parse(r.proximo) || 0));
  return Math.max(0, proximo - ahoraMs);
}

/**
 * Da un paso. Devuelve `{ trabajo, ocupado, espera? }`: `ocupado` es que otro tenía el permiso, y `espera` los
 * milisegundos que faltan para que valga la pena volver a mirar (un video en cola). En los dos casos, quien
 * llama debería esperar antes de insistir. `null` si el trabajo no existe (o no es de este espacio).
 */
export async function avanzarTrabajo(env, acceso, id, { por = null } = {}) {
  const fila = await acceso.leerUno("estudio_trabajos", { id });
  if (!fila) return null;
  if (!estaVivo(fila.estado)) return { trabajo: fila, ocupado: false };

  const t = Date.now();
  if (fila.bloqueado_hasta && fila.bloqueado_hasta > new Date(t).toISOString()) return { trabajo: fila, ocupado: true };

  if (t - inicioDelPlazo(fila) > plazoDe(fila)) {
    // Una música «auto» que Kie no terminó: pasa a ElevenLabs en vez de fallar.
    const respaldo = aElevenLabs(env, fila, "no terminó en 12 minutos.");
    if (respaldo) {
      await acceso.actualizar("estudio_trabajos", { id, estado: fila.estado }, respaldo);
      const movida = await acceso.leerUno("estudio_trabajos", { id });
      anunciar(env, acceso, movida, por);
      return { trabajo: movida, ocupado: false };
    }
    const hechos = leerJSON(fila.archivos, []).length;
    const deEleven = String(fila.modelo).startsWith("elevenlabs");
    const sinTiempo = fila.tipo === "audio"
      ? `${deEleven ? "ElevenLabs" : "Kie.ai"} no terminó ${String(fila.modelo).startsWith("suno") || fila.modelo === "elevenlabs-musica" ? "la música" : "la voz"} en 12 minutos${fila.nota ? ` (se quedó en «${fila.nota}»)` : ""}. Suele ser de su lado: vuelve a intentarlo más tarde.`
      : "No terminó a tiempo. Vuelve a intentarlo.";
    await acceso.actualizar("estudio_trabajos", { id, estado: fila.estado }, {
      ...(hechos ? cerrada("hecho", { nota: `Llegaron ${hechos} de ${fila.n}: el resto no terminó a tiempo.` }) : cerrada("fallido", { error: sinTiempo })),
      bloqueado_hasta: "", updated_at: new Date().toISOString(),
    });
    const cerradaFila = await acceso.leerUno("estudio_trabajos", { id });
    anunciar(env, acceso, cerradaFila, por);
    return { trabajo: cerradaFila, ocupado: false };
  }

  // Un video que el motor aún está haciendo: no se mira antes de tiempo.
  const espera = esperaDe(fila, t);
  if (espera > 0) return { trabajo: fila, ocupado: false, espera };

  // Reservar el paso: la condición es el valor que acabamos de leer.
  const permiso = new Date(t + RESERVA_MS).toISOString();
  const reservado = await acceso.actualizar("estudio_trabajos", { id, bloqueado_hasta: fila.bloqueado_hasta }, { bloqueado_hasta: permiso });
  if (reservado !== 1) return { trabajo: await acceso.leerUno("estudio_trabajos", { id }), ocupado: true };

  let cambios;
  try {
    cambios = await paso(env, acceso, fila);
  } catch (e) {
    console.error("estudio: paso inesperado", id, e);
    cambios = { intentos: fila.intentos + 1, nota: "Algo falló; se reintenta." };
    if (fila.intentos + 1 > MAX_INTENTOS) cambios = cerrada("fallido", { error: "Algo falló al crear el archivo. Inténtalo de nuevo." });
  }
  await soltar(acceso, fila, permiso, cambios);
  const actual = await acceso.leerUno("estudio_trabajos", { id });
  if (actual) anunciar(env, acceso, actual, por);
  return { trabajo: actual, ocupado: false, espera: actual && estaVivo(actual.estado) ? esperaDe(actual) : 0 };
}

/** El paso en sí. Devuelve los cambios que hay que escribir en el trabajo. */
async function paso(env, acceso, fila) {
  // Una toma de voz (la locución del video animado) no es del catálogo de imagen y video: va por su modelo de Kie.
  const modelo = modeloPorId(fila.modelo) ?? modeloDeVozDelEstudio(fila.modelo) ?? modeloDeMusicaDelEstudio(fila.modelo);
  const motor = modelo ? MOTORES[modelo.motor] : null;
  if (!modelo || !motor) return cerrada("fallido", { error: MODELOS_RETIRADOS[fila.modelo] ? retirado(fila.modelo) : "Ese modelo ya no está en el Estudio." });
  if (!motor.activo(env)) {
    return cerrada("fallido", { error: `${modelo.nombre} necesita la llave ${motor.llave}, que este servidor no tiene.` });
  }

  const hechos = leerJSON(fila.archivos, []);
  if (hechos.length >= fila.n) return cerrada("hecho", { nota: "" });

  // Con parte ya entregada, parar por presupuesto no es un fallo: cuesta lo entregado y se dice.
  const termina = (motivo) => (hechos.length
    ? cerrada("hecho", { nota: `Llegaron ${hechos.length} de ${fila.n}: ${motivo}` })
    : cerrada("fallido", { error: motivo }));
  // Un fallo del motor: pasajero, se reintenta unas veces; si no, se termina con el motivo.
  const falloDelMotor = (e) => (e.reintentable && fila.intentos < MAX_INTENTOS
    ? { intentos: fila.intentos + 1, nota: `${e.message} Se reintenta.`, estado: hechos.length ? "en_marcha" : fila.estado }
    : termina(e.message));

  if (enCola(modelo)) return conSugerencia(env, modelo, await pasoDeCola(env, acceso, fila, { modelo, motor, hechos, termina, falloDelMotor }));

  if (modelo.costo > 0) {
    const bloqueo = await bloqueoPorPresupuesto(acceso);
    if (bloqueo) return termina(bloqueo);
  }

  let salida, medios;
  try {
    medios = await cargarMedios(env, acceso, fila, modelo);
    salida = await motor.generar(env, {
      modelo, prompt: fila.prompt, ajustes: leerJSON(fila.ajustes, {}), referencias: medios.reference, medios, indice: hechos.length, total: fila.n,
    });
  } catch (e) {
    if (!(e instanceof ErrorMotor)) throw e;
    return falloDelMotor(e);
  }

  // Lo que se guarda se reconoce por sus primeros bytes, no por lo que diga el motor.
  const mime = motor === MOTORES.prueba ? "image/svg+xml" : tipoPorBytes(salida.bytes);
  if (!mime || !(mime === "image/svg+xml" || TIPOS_REALES.includes(mime))) {
    return termina("El motor devolvió algo que no es una imagen.");
  }

  const clave = claveDeArchivo(fila.client_id, fila.prompt, mime);
  await env.MEDIA.put(clave, salida.bytes, { httpMetadata: { contentType: mime } });
  const medidas = salida.ancho ? { ancho: salida.ancho, alto: salida.alto } : medidasDe(salida.bytes, mime);
  const [aw, ah] = MEDIDAS[proporcionDe(leerJSON(fila.ajustes, {}))];
  // Una edición (corregir la letra, recomponer…) recuerda de qué archivo sale (`deArchivo`: la galería las apila como
  // versiones de UNA pieza). Muse tuvo que dejar fuera el logo, o es una edición de una que salió así: `logoFuera`, y la
  // aplicación le estampa el original.
  const original = await originalDeLaEdicion(acceso, fila);
  const logoFuera = salida.logoFuera === true || leerJSON(original?.ajustes, {}).logoFuera === true;
  const extra = { ...(original ? { deArchivo: original.id } : {}), ...(logoFuera ? { logoFuera: true } : {}) };
  const archivoId = await guardarArchivo(acceso, fila, modelo, {
    clave, mime, tipo: "imagen", ancho: medidas.ancho || aw, alto: medidas.alto || ah, bytes: salida.bytes.byteLength, costo: salida.costo ?? 0,
    ...(Object.keys(extra).length ? { ajustes: JSON.stringify({ ...leerJSON(fila.ajustes, {}), ...extra }) } : {}),
  });

  const lista = [...hechos, archivoId];
  const completo = lista.length >= fila.n;
  return {
    archivos: JSON.stringify(lista),
    costo: (fila.costo ?? 0) + (salida.costo ?? 0),
    estado: completo ? "hecho" : "en_marcha",
    // Lo que el motor tuvo que dejar fuera (Muse sin algunas referencias): se queda en la nota del trabajo.
    intentos: 0, nota: [salida.aviso, notaDeFaltantes(medios)].filter(Boolean).join(" ").slice(0, 400), error: "",
    ...(completo ? { terminado_at: new Date().toISOString() } : {}),
  };
}

/**
 * El archivo de la galería que EDITA este trabajo (corregir la letra, recomponer en su proporción…): la primera
 * referencia de un pedido «Edita la imagen de referencia…». null si no es una edición o no está en la galería. Si la
 * original salió SIN el logo que pedía, la nueva tampoco lo lleva y hereda la marca (si no, la corrección del control
 * perdía el logo por el camino).
 */
async function originalDeLaEdicion(acceso, fila) {
  if (!esEdicion(fila.prompt)) return null;
  const clave = leerJSON(fila.medios, {}).reference?.[0];
  if (!clave) return null;
  return acceso.leerUno("estudio_archivos", { client_id: fila.client_id, clave: String(clave) }).catch(() => null);
}

/** Apunta un archivo terminado en la galería y su gasto. Devuelve el id del archivo. */
async function guardarArchivo(acceso, fila, modelo, { clave, mime, tipo, ancho, alto, bytes, costo, ajustes = fila.ajustes }) {
  const id = uuid();
  const ahora = new Date().toISOString();
  await acceso.insertar("estudio_archivos", {
    id, client_id: fila.client_id, clave, tipo, mime, ancho, alto, bytes,
    prompt: fila.prompt, modelo: modelo.id, ajustes, trabajo_id: fila.id, carpeta_id: fila.carpeta_id,
    origen: "estudio", costo, favorito: 0, subido: 0, usado_en: "[]", borrado_at: null,
    created_at: ahora, updated_at: ahora,
  });
  await registrarConsumoFijo(acceso, {
    proveedor: modelo.motor, funcion: tipo === "video" ? "estudio-video" : "estudio-imagen", modelo: modelo.gid ?? modelo.id,
    costo, clienteId: fila.client_id,
  });
  return id;
}

/** Las medidas de una imagen que ya está en R2: de sus primeros bytes; si no se leen, las de la proporción pedida. */
async function medidasDeImagenGuardada(env, clave, mime, ajustes) {
  const [ancho, alto] = MEDIDAS[proporcionDe(ajustes)];
  try {
    const obj = await env.MEDIA.get(clave, { range: { offset: 0, length: 65_536 } });
    if (obj) {
      const m = medidasDe(new Uint8Array(await obj.arrayBuffer()), mime);
      if (m?.ancho > 0 && m?.alto > 0) return m;
    }
  } catch { /* sin medidas: las de la proporción pedida */ }
  return { ancho, alto };
}

/**
 * Un paso de un trabajo de COLA (un video, o una imagen de un motor que sólo contesta así): primero se ENVÍA cada
 * pedido al motor, uno por paso, y después se MIRA cómo va el primero que falta hasta que está listo y se baja a R2.
 *
 * Enviar es lo único que no se repite —dos envíos son dos videos cobrados—, así que el id que devuelve el motor
 * se guarda ANTES que nada y no espera a que el paso se suelte: si el Worker muere entre una cosa y la otra, ese
 * video se pagaría y no habría cómo encontrarlo. Cada video cuesta lo que dura, y se apunta al ENTREGARLO:
 * un video que falla no se cobra.
 */
/** Una música de Suno que falló, con la llave de ElevenLabs puesta: se dice que se puede pedir con ElevenLabs. */
function conSugerencia(env, modelo, cambios) {
  if (cambios?.estado !== "fallido" || !modelo.musica || modelo.motor !== "kie" || !MOTORES.elevenlabs?.activo(env)) return cambios;
  return { ...cambios, error: `${cambios.error ?? ""} Pídela con proveedor «elevenlabs» (ElevenLabs Music) o «auto».`.trim().slice(0, 500) };
}

async function pasoDeCola(env, acceso, fila, { modelo, motor, hechos, termina, falloDelMotor }) {
  const ajustes = leerJSON(fila.ajustes, {});
  // Una música «auto» que va por Suno: si Kie falla, el trabajo pasa a ElevenLabs (null si no toca).
  const respaldo = modelo.musica && modelo.motor === "kie" ? (motivo) => aElevenLabs(env, fila, motivo) : () => null;
  const remoto = leerJSON(fila.remoto, []);
  const ahoraMs = Date.now();
  const en = (ms) => new Date(ahoraMs + ms).toISOString();
  const escribirRemoto = () => JSON.stringify(remoto);
  const esVideo = modelo.tipo === "video";
  const cosa = esVideo ? "video" : "imagen";

  // ---- 1. Enviar lo que falta.
  if (remoto.length < fila.n) {
    // Sin presupuesto no se envía más; lo ya enviado se espera y se entrega.
    const detener = (motivo) => (remoto.length
      ? { n: remoto.length, nota: `Se envían ${remoto.length} de ${fila.n}: ${motivo}`, estado: "en_marcha" }
      : termina(motivo));
    if (modelo.costo > 0) {
      const bloqueo = await bloqueoPorPresupuesto(acceso);
      if (bloqueo) return detener(bloqueo);
    }
    let enviado, medios;
    try {
      medios = await cargarMedios(env, acceso, fila, modelo, { base64: true });
      enviado = await motor.enviar(env, { modelo, prompt: fila.prompt, ajustes, medios });
    } catch (e) {
      if (!(e instanceof ErrorMotor)) throw e;
      // «auto»: Kie no aceptó el pedido (caído, sin saldo…): nada se cobró allí, pasa a ElevenLabs ya.
      const otro = respaldo(e.message);
      if (otro) return otro;
      return remoto.length && !(e.reintentable && fila.intentos < MAX_INTENTOS) ? detener(e.message) : falloDelMotor(e);
    }
    // `datos` son las direcciones de seguimiento del motor (fal, Higgsfield): se guardan tal cual y vuelven en `item.datos`.
    remoto.push({
      id: enviado.id, ...(enviado.datos ? { datos: enviado.datos } : {}),
      enviado: new Date(ahoraMs).toISOString(), proximo: en(enviado.cada ?? CADA_POR_DEFECTO), sondeos: 0, hecho: false,
    });
    await acceso.actualizar("estudio_trabajos", { id: fila.id }, { remoto: escribirRemoto() });
    return {
      remoto: escribirRemoto(), estado: "en_marcha", intentos: 0, error: "",
      nota: [fila.n > 1 ? `Enviado ${remoto.length} de ${fila.n}.` : `Enviado: ${esVideo ? "el video tarda unos minutos" : "la imagen tarda un momento"}.`,
        notaDeFaltantes(medios)].filter(Boolean).join(" "),
    };
  }

  // ---- 2. Mirar cómo va el primero que falta.
  const i = remoto.findIndex((r) => !r.hecho && !r.perdido);
  if (i < 0) {
    return hechos.length
      ? cerrada("hecho", { nota: hechos.length < fila.n ? `Llegaron ${hechos.length} de ${fila.n}.` : "" })
      : cerrada("fallido", { error: remoto.map((r) => r.error).find(Boolean) || `No llegó ninguna ${cosa}.`.replace("ninguna video", "ningún video") });
  }
  const r = remoto[i];
  // Un video perdido no tumba a los demás: se apunta y se sigue con el resto.
  const perder = (motivo) => {
    r.perdido = true;
    r.error = motivo;
    const quedan = remoto.some((x) => !x.hecho && !x.perdido);
    if (quedan) return { remoto: escribirRemoto(), nota: `${esVideo ? "Un video" : "Una imagen"} no salió: ${motivo}`, intentos: 0 };
    return hechos.length
      ? { remoto: escribirRemoto(), ...cerrada("hecho", { nota: `Llegaron ${hechos.length} de ${fila.n}: ${motivo}` }) }
      : { remoto: escribirRemoto(), ...cerrada("fallido", { error: motivo }) };
  };

  let listo;
  try {
    listo = await motor.sondear(env, { modelo, item: r, prompt: fila.prompt, ajustes, medios: {} });
  } catch (e) {
    if (!(e instanceof ErrorMotor)) throw e;
    if (e.reintentable && fila.intentos < MAX_INTENTOS) return falloDelMotor(e);
    return respaldo(e.message) ?? perder(e.message);
  }
  r.sondeos = (r.sondeos ?? 0) + 1;
  if (listo.estado === "pendiente") {
    // «auto»: Kie lleva más de 10 minutos sin entregar la música.
    if (ahoraMs - Date.parse(r.enviado) > ESPERA_KIE_AUTO_MS) {
      const otro = respaldo("lleva más de 10 minutos sin entregar la música.");
      if (otro) return otro;
    }
    r.proximo = en(listo.cada ?? CADA_POR_DEFECTO);
    return { remoto: escribirRemoto(), nota: listo.nota ?? "Generando…", intentos: 0 };
  }
  if (listo.estado === "fallido" && respaldo(listo.error)) return respaldo(listo.error || "no pudo hacer la música.");
  if (listo.estado === "fallido") return perder(listo.error || `${modelo.nombre} no pudo hacer ${esVideo ? "el video" : modelo.musica ? "la música" : modelo.tipo === "audio" ? "la voz" : "la imagen"}.`);

  // Una toma de voz o una música: la baja, la apunta y la entrega su propio módulo (la muestra de una voz, la locución
  // de un video o las pistas de Suno).
  if (modelo.tipo === "audio") {
    try {
      const cambios = await (modelo.musica ? terminarMusica : terminarAudio)(env, acceso, fila, { listo, modelo });
      r.hecho = true;
      return { remoto: escribirRemoto(), ...cambios };
    } catch (e) {
      if (!(e instanceof ErrorMotor)) throw e;
      return e.reintentable && fila.intentos < MAX_INTENTOS ? falloDelMotor(e) : perder(e.message);
    }
  }

  // Listo: se baja a R2 por flujo, sin cargarlo en memoria.
  const mimeVideo = listo.bytes && motor === MOTORES.prueba ? "image/svg+xml" : null;
  const clave = claveDeArchivo(fila.client_id, fila.prompt, mimeVideo ?? (listo.mime || "video/mp4"));
  let guardado;
  try {
    if (mimeVideo) {
      await env.MEDIA.put(clave, listo.bytes, { httpMetadata: { contentType: mimeVideo } });
      guardado = { bytes: listo.bytes.byteLength, mime: mimeVideo };
    } else {
      const descarga = await abrirDescarga(listo.url, {
        headers: listo.headers, nombre: modelo.nombre,
        ...(esVideo ? { tope: TOPE_VIDEO, tipos: ["video/mp4", "video/webm"] } : { tope: TOPE_IMAGEN, tipos: TIPOS_REALES }),
      });
      // La extensión sale del tipo que se reconoció, no del que declaró el motor.
      const claveFinal = claveDeArchivo(fila.client_id, fila.prompt, descarga.mime);
      guardado = { ...(await guardarDescarga(env, claveFinal, descarga)), clave: claveFinal };
    }
  } catch (e) {
    if (!(e instanceof ErrorMotor)) throw e;
    return e.reintentable && fila.intentos < MAX_INTENTOS ? falloDelMotor(e) : perder(e.message);
  }

  const costo = estimar(modelo, 1, ajustes);
  const claveGuardada = guardado.clave ?? clave;
  const medidas = listo.ancho ? { ancho: listo.ancho, alto: listo.alto }
    : esVideo ? medidasDeVideo(ajustes)
      : await medidasDeImagenGuardada(env, claveGuardada, guardado.mime, ajustes);
  const archivoId = await guardarArchivo(acceso, fila, modelo, {
    clave: claveGuardada, mime: guardado.mime, tipo: esVideo ? "video" : "imagen", ancho: medidas.ancho, alto: medidas.alto, bytes: guardado.bytes, costo,
  });
  r.hecho = true;
  r.archivo = archivoId;
  const lista = [...hechos, archivoId];
  const completo = !remoto.some((x) => !x.hecho && !x.perdido);
  return {
    remoto: escribirRemoto(), archivos: JSON.stringify(lista), costo: (fila.costo ?? 0) + costo,
    estado: completo ? "hecho" : "en_marcha", intentos: 0, nota: completo && lista.length < fila.n ? `Llegaron ${lista.length} de ${fila.n}.` : "", error: "",
    ...(completo ? { terminado_at: new Date().toISOString() } : {}),
  };
}

// ------------------------------------------------------------
// Cancelar y reintentar
// ------------------------------------------------------------

/** Cancela lo que sigue vivo. Lo ya guardado se queda en la galería. */
export async function cancelarTrabajo(env, acceso, id, { por = null } = {}) {
  const fila = await acceso.leerUno("estudio_trabajos", { id });
  if (!fila) return null;
  if (!estaVivo(fila.estado)) return fila;
  await acceso.actualizar("estudio_trabajos", { id, estado: fila.estado }, {
    ...cerrada("cancelado", { nota: "Cancelado." }), bloqueado_hasta: "", updated_at: new Date().toISOString(),
  });
  const actual = await acceso.leerUno("estudio_trabajos", { id });
  anunciar(env, acceso, actual, por);
  return actual;
}

/** Vuelve a poner en cola un trabajo que falló o se canceló. Sigue desde lo ya hecho. */
export async function reintentarTrabajo(env, acceso, id, { por = null } = {}) {
  const fila = await acceso.leerUno("estudio_trabajos", { id });
  if (!fila) return null;
  if (!["fallido", "cancelado"].includes(fila.estado)) return fila;
  await acceso.actualizar("estudio_trabajos", { id, estado: fila.estado }, {
    estado: "en_cola", error: "", nota: "", intentos: 0, bloqueado_hasta: "", terminado_at: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  });
  const actual = await acceso.leerUno("estudio_trabajos", { id });
  anunciar(env, acceso, actual, por);
  return actual;
}

// ------------------------------------------------------------
// El cron
// ------------------------------------------------------------

/**
 * Avanza UN trabajo que nadie está mirando (el último paso de la vuelta de
 * cada minuto). «Nadie mirando»: sin tocar hace más de 15 s, que es más de lo
 * que tarda el navegador entre paso y paso. Devuelve cuántos avanzó.
 */
export async function avanzarPendientes(env, ahora = new Date()) {
  const antesDe = new Date(ahora.getTime() - 15_000).toISOString();
  const [siguiente] = await estudioPendiente(env.DB, ahora.toISOString(), antesDe, 1);
  if (siguiente) {
    const acceso = crearAcceso(env.DB, siguiente.owner_id);
    try {
      await avanzarTrabajo(env, acceso, siguiente.id);
    } catch (e) {
      console.error("cron estudio:", siguiente.id, e?.message);
    }
    // Si llegó hasta aquí sin nadie mirando, la bomba del espacio se durmió: se despierta.
    await despertar(env, siguiente.owner_id);
    return 1;
  }
  return 0;
}
