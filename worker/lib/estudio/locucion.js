// ============================================================
// La VOZ del video animado: las voces, la muestra y la locución, como TRABAJOS del Estudio
//
// Lo puro (modelos, voces, costo, los tiempos de cada palabra) vive en src/lib/voces.js; aquí lo que toca la base,
// R2 y el motor. Cada toma es un trabajo de `estudio_trabajos` con `tipo: "audio"`: va por la MISMA cola que un video
// (enviar una vez, mirar, entregar), lo avanza la bomba del espacio aunque nadie mire, y su costo se apunta al
// ENTREGARLO. `trabajos.js` llama a `terminarAudio` cuando la toma está lista.
//
// DOS VÍAS (`viaDeVoz`): con la llave oficial (`ELEVENLABS_API_KEY`) la toma la hace ElevenLabs mismo
// (worker/lib/estudio/elevenlabs.js: contesta en el acto con el tiempo de cada carácter, y valen las voces de la CUENTA);
// sin ella, por Kie.ai como antes (sólo las voces de su lista). La vía la decide el servidor por sus llaves, nunca la
// pantalla; cada trabajo apunta la suya en el modelo (`elevenlabs-v3` o `elevenlabs-v3-kie`).
//
// LA VOZ SIEMPRE SE CONFIRMA (decisión de la agencia): toda toma pagada —la locución y la muestra de una voz—
// contesta 409 `confirmar` con el costo exacto hasta que llega `confirmado: true`, aunque cueste centavos. El
// asistente y Claude por MCP tampoco se lo saltan: la herramienta no lo da por su cuenta.
//
// LA MUESTRA DE UNA VOZ SE PAGA UNA VEZ para toda la agencia: queda en R2 bajo `voces/elevenlabs/…` (no bajo
// `clientes/`, que la ruta de medios serviría y borraría por cliente) y la siguiente vez sale gratis.
//
// LA LOCUCIÓN SÓLO DEL GUION APROBADO (`puedeGenerarVoz`): con la versión que se aprobó. Al terminar se guarda en el
// proyecto (`videos_proyectos.locucion`) con los tiempos de cada palabra (src/lib/voces.js: los del motor, los de la
// verificación posterior con Gemini o los estimados sobre la duración real) y el proyecto pasa a «Con voz» si nadie
// cambió el guion entretanto. El audio se apunta en `estudio_archivos` (tipo «audio»: la galería no lo enseña).
// ============================================================

import { uuid, sha256 } from "../ids.js";
import { difundir } from "../vivo.js";
import { despertar } from "../despertar.js";
import { bloqueoPorPresupuesto, registrarConsumoFijo, puertaDeFuncion } from "../configIA.js";
import { verVideo } from "../geminiVideo.js";
import { MOTORES } from "./motores.js";
import { abrirDescarga, guardarDescarga } from "./descarga.js";
import { claveDeArchivo } from "./archivos.js";
import { kitDe, guardarKit } from "./kit.js";
import { validarGuion, puedeGenerarVoz, puedePasar, NOMBRE_ESTADO_VIDEO, palabrasDe } from "../../../src/lib/videoEscenas.js";
import {
  MODELOS_VOZ, modeloDeVoz, limpiarLocucion, vocesDisponibles, vozPorId, VOCES_KIE, VOCES_ELEVENLABS, VIAS_VOZ, idDeModeloVoz,
  textoParaVoz, costoDeVoz,
  fraseDeMuestra, textoDeMuestra, tiemposQueLlegaron, problemaDelTexto, palabrasDelResultado, tiemposDeLocucion, duracionMp3,
  PEDIDO_TRANSCRIPCION_TIEMPOS, leerTranscripcionConTiempos, COINCIDENCIA_MINIMA, MODELO_VOZ_POR_DEFECTO,
  modeloParaVia, modelosDeLaVia, enEspanolPrimero,
} from "../../../src/lib/voces.js";
import { textoCosto } from "../../../src/lib/estudioCatalogo.js";
import { esCancion } from "../../../src/lib/videoCancion.js";
import { vocesDeLaCuenta, modelosDeLaCuenta } from "./elevenlabs.js";

/** Lo más que pesa una toma que se baja (una locución de 2 minutos en MP3 son ~2 MB). */
export const TOPE_AUDIO = 25 * 1024 * 1024;
const TIPOS_AUDIO = ["audio/mpeg", "audio/wav"];

/** Un error de lo pedido, con su estado HTTP y lo que la pantalla necesita (`codigo`, `costo`…). */
export class ErrorVoz extends Error {
  constructor(mensaje, estado = 400, extra = {}) {
    super(mensaje);
    this.estado = estado;
    Object.assign(this, extra);
  }
}

const leerJSON = (t, def) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? def); } catch { return def; } };

/**
 * Dónde queda la muestra de una voz: una por modelo y voz, para toda la agencia. Una muestra con texto PROPIO lleva la
 * huella de ese texto (`huella`, 16 hex): no reemplaza la de la frase fija, y el mismo texto otra vez sale gratis.
 */
export const claveDeMuestra = (modelo, vozId, huella = "") =>
  `voces/elevenlabs/${modeloDeVoz(modelo)?.clave ?? "v3"}/${vozId}${HUELLA.test(huella) ? `-${huella}` : ""}.mp3`;
export const HUELLA = /^[0-9a-f]{16}$/;

/** La huella de un texto propio de muestra (con su modelo: v2 lo manda sin etiquetas). */
export const huellaDeMuestra = async (modelo, texto) => (await sha256(`${modelo}|${texto}`)).slice(0, 16);

/**
 * Cómo se nombra la voz ante Kie: por su id de ElevenLabs, en v3 y en v2 (es lo que pide su formulario; antes v2 iba
 * por el nombre). `modelo` se queda en la firma por si un modelo nuevo la quiere de otra forma.
 */
export function vozParaKie(_modelo, voz) {
  return voz.id;
}

/** La locución del kit de un cliente (voz escogida, modelo, voces propias). */
export const locucionDe = (cliente) => limpiarLocucion(kitDe(cliente)?.locucion);

/** Por dónde sale la voz: «elevenlabs» con la llave oficial, si no «kie»; null si no hay ninguna de las dos. */
export function viaDeVoz(env) {
  if (MOTORES.elevenlabs?.activo(env)) return "elevenlabs";
  if (MOTORES.kie?.activo(env)) return "kie";
  return null;
}

/** Las voces de esa vía: con la llave oficial, las de la cuenta (o las de serie si la llave no deja leerlas). */
export async function vocesDeLaVia(env, via) {
  if (via === "elevenlabs") return (await vocesDeLaCuenta(env)) ?? VOCES_ELEVENLABS;
  return VOCES_KIE;
}

/**
 * Lo que la cuenta dice de sus modelos (sólo por la vía directa): los que tiene y cuánto cobra cada uno por carácter.
 * null si no se pudo saber (entonces v4 se intenta: un rechazo no cobra).
 */
async function cuentaDeLaVia(env, via) {
  return via === "elevenlabs" ? await modelosDeLaCuenta(env) : null;
}

/** El modelo que se usa (v4 → v3 si la vía o la cuenta no lo tienen) y su factor de costo. */
async function modeloYFactor(env, via, pedido) {
  const cuenta = await cuentaDeLaVia(env, via);
  const clave = modeloParaVia(pedido ?? MODELO_VOZ_POR_DEFECTO, via, cuenta?.ids ?? null);
  return { m: MODELOS_VOZ[clave], factor: cuenta?.factores?.[MODELOS_VOZ[clave].elevenlabs] ?? 1, cuenta };
}

/** La lista de voces de un cliente (las nativas en español primero), con si su muestra ya está hecha (y entonces es gratis oírla). */
export async function listarVoces(env, cliente) {
  const loc = locucionDe(cliente);
  const via = viaDeVoz(env) ?? "kie";
  const cuenta = await cuentaDeLaVia(env, via);
  const modelos = modelosDeLaVia(via, cuenta?.ids ?? null);
  const voces = vocesDisponibles(loc, enEspanolPrimero(await vocesDeLaVia(env, via)));
  const conMuestra = await Promise.all(voces.map(async (v) => {
    const muestras = {};
    for (const m of modelos) muestras[m.clave] = Boolean(await env.MEDIA?.head(claveDeMuestra(m.clave, v.id)).catch(() => null));
    return { ...v, muestras, escogida: v.id === loc.voz };
  }));
  const factor = (m) => cuenta?.factores?.[m.elevenlabs] ?? 1;
  const muestra = (m) => costoDeVoz(m.clave, fraseDeMuestra(m.clave).length, via, factor(m)).usd;
  return {
    voces: conMuestra, voz: loc.voz, modelo: modeloParaVia(loc.modelo, via, cuenta?.ids ?? null), via,
    viaNombre: VIAS_VOZ[via].nombre, unidad: VIAS_VOZ[via].unidad, espanol: conMuestra.filter((v) => v.espanol).length,
    biblioteca: via === "elevenlabs",
    modelos: modelos.map((m) => ({ clave: m.clave, nombre: m.nombre, creditos: m.creditos, muestra: muestra(m) })),
  };
}

/**
 * Fija la voz (y el modelo) de la MARCA en el kit guardado del cliente, sin tocar nada más del kit: los videos con
 * locución salen con ella. La voz tiene que estar entre las del cliente (las de la cuenta por la vía directa). Gratis.
 */
export async function fijarVozDeMarca(env, acceso, cliente, { vozId = "", modelo } = {}) {
  const via = viaDeVoz(env);
  if (!via) throw sinLlaveDeVoz();
  const actual = kitDe(cliente);
  const loc = limpiarLocucion(actual.locucion);
  const id = String(vozId ?? "");
  const voz = id ? vozPorId(loc, id, await vocesDeLaVia(env, via)) : null;
  if (id && !voz) throw new ErrorVoz("Esa voz no está entre las del cliente: escoge una de la lista.", 404);
  const m = modeloDeVoz(modelo ?? loc.modelo);
  if (!m) throw new ErrorVoz("Ese modelo de voz no existe: v4, v3 o v2.");
  const kit = await guardarKit(env, acceso, cliente, { ...actual, locucion: { ...loc, voz: voz?.id ?? "", modelo: m.clave } });
  return { locucion: kit.locucion, voz: voz ? { id: voz.id, nombre: voz.nombre } : null, modelo: m.clave };
}

/** Sin ninguna llave de voz: 503 sin crear nada. */
function sinLlaveDeVoz() {
  return new ErrorVoz(
    "La voz necesita la llave oficial de ElevenLabs (ELEVENLABS_API_KEY) o la de Kie.ai (KIE_API_KEY), y este servidor no tiene ninguna. El administrador la pone como secreto del Worker.",
    503, { codigo: "sin_llave" },
  );
}

/**
 * Crea el trabajo de una toma. Comprueba la llave y el presupuesto; la confirmación la pide quien llama (siempre).
 * `ajustes`: la voz como se manda al motor y lo que hace falta para terminarla (para qué es, el video y su versión).
 */
async function crearToma(env, acceso, cliente, { modelo, via, texto, voz, costo, ajustes, usuario = null, origen = "persona" }) {
  if (!via) throw sinLlaveDeVoz();
  // La voz que la plataforma le apagó a esta empresa (0092): toda toma pasa por aquí (muestra, locución y suelta).
  const apagada = await puertaDeFuncion(acceso, { funcion: "voz" });
  if (apagada) throw new ErrorVoz(apagada, 403, { codigo: "plan" });
  const bloqueo = await bloqueoPorPresupuesto(acceso);
  if (bloqueo) throw new ErrorVoz(bloqueo, 402, { codigo: "presupuesto" });
  const m = MODELOS_VOZ[modelo];
  const ahora = new Date().toISOString();
  const fila = await acceso.insertar("estudio_trabajos", {
    id: uuid(), client_id: cliente.id, estado: "en_cola", tipo: "audio", motor: via, modelo: idDeModeloVoz(m.clave, via),
    prompt: texto, n: 1,
    ajustes: JSON.stringify({
      ...ajustes, voz: via === "kie" ? vozParaKie(modelo, voz) : voz.id, vozId: voz.id, vozNombre: voz.nombre, modeloVoz: m.clave, via,
    }),
    medios: "{}", remoto: "[]", archivos: "[]", nota: "", intentos: 0, bloqueado_hasta: "",
    costo_estimado: costo, costo: 0, error: "", origen, creado_por: usuario?.id ?? null,
    calendar_id: null, post_id: null, carpeta_id: null, created_at: ahora, updated_at: ahora, terminado_at: null,
  });
  // Que siga aunque se cierre la pantalla: la bomba del espacio lo avanza.
  await despertar(env, acceso.ownerId);
  return fila;
}

/** El 409 de la confirmación: la cifra exacta y lo que se va a decir. */
function pedirConfirmacion(que, costo, extra = {}) {
  const aprox = costo.unidad === VIAS_VOZ.elevenlabs.unidad ? " aproximadamente (depende del plan de la cuenta)" : "";
  return new ErrorVoz(`${que} cuesta ${textoCosto(costo.usd)}${aprox} (${costo.creditos} ${costo.unidad}). Confírmalo para generarla.`, 409, {
    codigo: "confirmar", costo: costo.usd, creditos: costo.creditos, unidad: costo.unidad, ...extra,
  });
}

/**
 * La MUESTRA de una voz (la frase fija): si ya está hecha, sale gratis (`lista: true` y su clave); si no, sin
 * `confirmado: true` contesta 409 con el costo, y con él crea el trabajo.
 */
export async function pedirMuestra(env, acceso, cliente, { modelo = MODELO_VOZ_POR_DEFECTO, vozId, texto: propio = "", confirmado = false, usuario = null, origen = "persona" } = {}) {
  if (!modeloDeVoz(modelo)) throw new ErrorVoz("Ese modelo de voz no existe: v4, v3 o v2.");
  const via = viaDeVoz(env);
  if (!via) throw sinLlaveDeVoz();
  const { m, factor } = await modeloYFactor(env, via, modelo);
  const voz = vozPorId(locucionDe(cliente), String(vozId ?? ""), await vocesDeLaVia(env, via));
  if (!voz) throw new ErrorVoz("Esa voz no está entre las del cliente: escoge una de la lista (o añádela como voz propia en el kit).", 404);
  const t = textoDeMuestra(m.clave, propio);
  if (t.error) throw new ErrorVoz(t.error);
  const huella = t.propio ? await huellaDeMuestra(m.clave, t.texto) : "";
  const clave = claveDeMuestra(m.clave, voz.id, huella);
  const base = { clave, huella, voz, modelo: m.clave, caracteres: t.texto.length };
  if (await env.MEDIA.head(clave).catch(() => null)) return { lista: true, ...base, costo: 0 };
  const costo = costoDeVoz(m.clave, t.texto.length, via, factor);
  if (confirmado !== true) {
    throw pedirConfirmacion(`La muestra de ${voz.nombre} con ${m.nombre} (${t.texto.length} caracteres)`, costo, { voz: voz.nombre, modelo: m.clave, caracteres: t.texto.length, huella });
  }
  const fila = await crearToma(env, acceso, cliente, { modelo: m.clave, via, texto: t.texto, voz, costo: costo.usd, ajustes: { para: "muestra", huella }, usuario, origen });
  return { lista: false, trabajoId: fila.id, ...base, costo: costo.usd };
}

/**
 * La LOCUCIÓN de un proyecto de video: sólo del guion aprobado, con la voz del kit (o la que se pida, si es de las
 * del cliente). Sin `confirmado: true`, 409 con el costo exacto; con él, crea el trabajo y apunta en el proyecto que
 * la voz va en camino.
 */
export async function pedirLocucion(env, acceso, cliente, video, { modelo, vozId, confirmado = false, usuario = null, origen = "persona", por = null } = {}) {
  // Un video con CANCIÓN no lleva voz generada: la canción ES la locución. Generarla la pisaría sin decirlo.
  const guionAhora = leerJSON(video.guion, null);
  if (esCancion(leerJSON(video.locucion, {})) || guionAhora?.cancion) {
    throw new ErrorVoz("Este video va con una CANCIÓN ya grabada: no se genera voz (la canción es su audio). Si los tiempos no cuadran, «Volver a sincronizar» o el ajuste fino; para un video con locución, crea otro.", 409, { codigo: "cancion" });
  }
  if (!puedeGenerarVoz(video)) {
    throw new ErrorVoz(`La voz se genera del guion APROBADO: está en «${NOMBRE_ESTADO_VIDEO[video.estado] ?? video.estado}». Apruébalo primero.`, 409, { codigo: "sin_aprobar" });
  }
  const v = validarGuion(leerJSON(video.guion, null));
  if (!v.ok) throw new ErrorVoz("El guion tiene errores: corrígelos y apruébalo otra vez.", 400);
  const actual = leerJSON(video.locucion, {});
  if (actual.estado === "generando" && actual.trabajoId) {
    const t = await acceso.leerUno("estudio_trabajos", { id: actual.trabajoId }).catch(() => null);
    if (t && ["en_cola", "en_marcha"].includes(t.estado)) throw new ErrorVoz("Ya se está generando la voz de este video: espera a que termine.", 409, { codigo: "en_curso" });
  }
  const loc = locucionDe(cliente);
  if (!modeloDeVoz(modelo ?? loc.modelo)) throw new ErrorVoz("Ese modelo de voz no existe: v4, v3 o v2.");
  const via = viaDeVoz(env);
  if (!via) throw sinLlaveDeVoz();
  const { m, factor } = await modeloYFactor(env, via, modelo ?? loc.modelo);
  const voz = vozPorId(loc, String(vozId ?? loc.voz ?? ""), await vocesDeLaVia(env, via));
  if (!voz) {
    throw new ErrorVoz(loc.voz ? `Esa voz no está entre las del cliente${via === "elevenlabs" ? " ni en la cuenta de ElevenLabs" : ""}: escoge otra.` : "Escoge la voz de la marca (en el kit o para este video).", 400, { codigo: "sin_voz" });
  }
  const texto = textoParaVoz(v.guion, m.clave);
  const problema = problemaDelTexto(texto, m.clave);
  if (problema) throw new ErrorVoz(problema, 400);
  const costo = costoDeVoz(m.clave, texto.length, via, factor);
  if (confirmado !== true) {
    throw pedirConfirmacion(`La locución (${texto.length} caracteres, voz ${voz.nombre}, ${m.nombre})`, costo, { voz: voz.nombre, modelo: m.clave, caracteres: texto.length });
  }
  const fila = await crearToma(env, acceso, cliente, {
    modelo: m.clave, via, texto, voz, costo: costo.usd, ajustes: { para: "locucion", videoId: video.id, version: video.version }, usuario, origen,
  });
  const locucion = {
    estado: "generando", trabajoId: fila.id, modelo: m.clave, voz: { id: voz.id, nombre: voz.nombre }, version: video.version,
    caracteres: texto.length, costoEstimado: costo.usd, pedidoAt: new Date().toISOString(),
  };
  // Condición: la versión que se leyó (si otra persona cambió el guion entretanto, la toma sigue pero no se apunta aquí).
  await acceso.actualizar("videos_proyectos", { id: video.id, client_id: cliente.id, version: video.version }, {
    locucion: JSON.stringify(locucion), updated_at: new Date().toISOString(),
  });
  difundir(env, acceso.ownerId, { tipo: "videos", clienteId: cliente.id, id: video.id, por: por ?? { userId: "sistema", nombre: "Estudio", color: "", tab: null } });
  return { trabajoId: fila.id, costo: costo.usd, creditos: costo.creditos, unidad: costo.unidad, caracteres: texto.length, voz, modelo: m.clave, via };
}

/** Los tiempos de cada palabra con la palabra al lado (`tiemposDeLocucion` da sólo desde y hasta, en su orden). Pura. */
const conTexto = (texto, tiempos) => {
  const dichas = palabrasDe(texto);
  return (tiempos ?? []).map((p, i) => ({ texto: dichas[i] ?? "", desde: p.desde, hasta: p.hasta }));
};

/** Lo más que dice una locución SUELTA (sin video): el tope del modelo manda si es menor. */
export const MAX_TEXTO_SUELTA = 5000;

/**
 * Una LOCUCIÓN SUELTA, sin video: un texto + la voz → un audio en la galería del cliente CON el tiempo de cada palabra
 * (`ajustes.palabras`). Para que Claude arme el video fuera del calendario y lo suba (subir_a_galeria). Se confirma
 * SIEMPRE, como toda voz: sin `confirmado: true`, 409 con el costo exacto.
 */
export async function pedirLocucionSuelta(env, acceso, cliente, { texto, titulo = "", modelo, vozId, confirmado = false, usuario = null, origen = "persona" } = {}) {
  const limpio = String(texto ?? "").replace(/\r/g, "").trim();
  if (!limpio) throw new ErrorVoz("Falta el texto de la locución.");
  if (limpio.length > MAX_TEXTO_SUELTA) throw new ErrorVoz(`El texto tiene ${limpio.length} caracteres y una locución suelta admite ${MAX_TEXTO_SUELTA}: pártelo.`);
  const loc = locucionDe(cliente);
  if (!modeloDeVoz(modelo ?? loc.modelo)) throw new ErrorVoz("Ese modelo de voz no existe: v4, v3 o v2.");
  const via = viaDeVoz(env);
  if (!via) throw sinLlaveDeVoz();
  const { m, factor } = await modeloYFactor(env, via, modelo ?? loc.modelo);
  const voz = vozPorId(loc, String(vozId ?? loc.voz ?? ""), await vocesDeLaVia(env, via));
  if (!voz) {
    throw new ErrorVoz(loc.voz ? "Esa voz no está entre las del cliente: escoge otra de listar_voces." : "Escoge la voz (de listar_voces) o fija la de la marca con voz_de_marca.", 400, { codigo: "sin_voz" });
  }
  const problema = problemaDelTexto(limpio, m.clave);
  if (problema) throw new ErrorVoz(problema, 400);
  const costo = costoDeVoz(m.clave, limpio.length, via, factor);
  if (confirmado !== true) {
    throw pedirConfirmacion(`La locución suelta (${limpio.length} caracteres, voz ${voz.nombre}, ${m.nombre})`, costo, { voz: voz.nombre, modelo: m.clave, caracteres: limpio.length });
  }
  const fila = await crearToma(env, acceso, cliente, {
    modelo: m.clave, via, texto: limpio, voz, costo: costo.usd, ajustes: { para: "suelta", titulo: String(titulo ?? "").trim().slice(0, 120) }, usuario, origen,
  });
  return { trabajoId: fila.id, costo: costo.usd, creditos: costo.creditos, unidad: costo.unidad, caracteres: limpio.length, voz, modelo: m.clave, via };
}

/**
 * Cómo va la voz de un proyecto: si se estaba generando y el trabajo acabó mal (fallido o cancelado), lo dice con su
 * motivo. Sólo lee (la pantalla lo pregunta al abrir el proyecto).
 */
export async function locucionAlDia(acceso, locucion) {
  if (locucion?.estado !== "generando" || !locucion.trabajoId) return locucion ?? {};
  const t = await acceso.leerUno("estudio_trabajos", { id: locucion.trabajoId }).catch(() => null);
  if (!t) return { ...locucion, estado: "fallida", error: "El pedido de la voz ya no existe." };
  if (["fallido", "cancelado"].includes(t.estado)) return { ...locucion, estado: "fallida", error: t.error || "La voz no se pudo generar." };
  return { ...locucion, nota: t.nota || "" };
}

/** La VERIFICACIÓN POSTERIOR: Gemini escucha la toma y la transcribe con tiempos. Null si no se pudo (sin gastar más). */
async function oirConTiempos(env, acceso, { bytes, mime, clienteId }) {
  try {
    if (await bloqueoPorPresupuesto(acceso)) return null;
    const texto = await verVideo(env, acceso, {
      bytes, mime, nombre: "locucion", clienteId, prompt: PEDIDO_TRANSCRIPCION_TIEMPOS, funcion: "verificar locución", json: true, audio: true,
    });
    return leerTranscripcionConTiempos(texto);
  } catch (e) {
    console.warn("locución: la verificación posterior no salió", e?.message);
    return null;
  }
}

/**
 * Kie tiene la toma lista: se baja a R2, se apunta y se cierra el trabajo. Lo llama `pasoDeCola` (trabajos.js) y
 * devuelve los cambios del trabajo. Una muestra queda en su sitio de toda la agencia; una locución, en la galería del
 * cliente (tipo «audio») y en su proyecto con los tiempos de cada palabra.
 */
export async function terminarAudio(env, acceso, fila, { listo, modelo }) {
  const ajustes = leerJSON(fila.ajustes, {});
  const directo = modelo.motor === "elevenlabs";
  // Directo, la toma ya llega en bytes (ElevenLabs contesta en el acto); por Kie, se baja de su dirección.
  const descarga = listo.bytes
    ? { cuerpo: new Response(listo.bytes).body, largo: listo.bytes.byteLength, mime: listo.mime || "audio/mpeg" }
    : await abrirDescarga(listo.url, { headers: listo.headers, nombre: modelo.nombre, tope: TOPE_AUDIO, tipos: TIPOS_AUDIO });
  const costo = Number(fila.costo_estimado) || 0;
  const apuntar = () => registrarConsumoFijo(acceso, { proveedor: directo ? "elevenlabs" : "kie", funcion: "estudio-voz", modelo: modelo.id, costo, clienteId: fila.client_id });
  const limpiar = () => Promise.all((listo.pendientes ?? []).map((k) => env.MEDIA.delete(k).catch(() => null)));
  const cerrar = (extra = {}) => ({ estado: "hecho", intentos: 0, error: "", costo, terminado_at: new Date().toISOString(), ...extra });

  // Lo que trajo el motor con el audio: si dio el tiempo de cada palabra y qué campos llegaron (un extracto queda en el
  // trabajo, para ver su forma real sin adivinarla). Es lo que dice si hace falta la verificación posterior.
  const llegaron = tiemposQueLlegaron(listo.resultado ?? null, directo ? "ElevenLabs" : "Kie");
  const avisos = (listo.notas ?? []).join(" ");
  const crudo = (() => { try { return JSON.stringify(listo.resultado?.resultJson ?? listo.resultado ?? null).slice(0, 1500); } catch { return ""; } })();

  if (ajustes.para === "muestra") {
    const clave = claveDeMuestra(ajustes.modeloVoz, ajustes.vozId, ajustes.huella ?? "");
    const guardado = await guardarDescarga(env, clave, descarga);
    await apuntar();
    await limpiar();
    const obj = descarga.mime === "audio/mpeg" ? await env.MEDIA.get(clave).catch(() => null) : null;
    const duracion = obj ? duracionMp3(new Uint8Array(await obj.arrayBuffer())) : 0;
    return cerrar({
      nota: `Muestra de ${ajustes.vozNombre ?? "la voz"} lista${duracion ? ` (${duracion.toFixed(1)} s)` : ""}. ${llegaron.frase}${avisos ? ` ${avisos}` : ""}`.slice(0, 400),
      ajustes: JSON.stringify({ ...ajustes, duracion, bytes: guardado?.bytes ?? 0, tiempos: { delMotor: llegaron.delMotor, palabras: llegaron.palabras, campos: llegaron.campos }, crudo }),
    });
  }

  // La locución: a la galería del cliente (no se enseña en la cuadrícula) y al proyecto.
  const clave = claveDeArchivo(fila.client_id, `locucion ${ajustes.vozNombre ?? ""}`, descarga.mime);
  const guardado = await guardarDescarga(env, clave, descarga);
  const obj = await env.MEDIA.get(clave);
  const bytes = obj ? new Uint8Array(await obj.arrayBuffer()) : new Uint8Array();
  const duracion = descarga.mime === "audio/mpeg" ? duracionMp3(bytes) : 0;
  const archivoId = uuid();
  const ahora = new Date().toISOString();
  await acceso.insertar("estudio_archivos", {
    id: archivoId, client_id: fila.client_id, clave, tipo: "audio", mime: descarga.mime, ancho: 0, alto: 0, bytes: guardado.bytes ?? bytes.byteLength,
    prompt: fila.prompt, modelo: modelo.id, ajustes: JSON.stringify({ ...ajustes, duracion }), trabajo_id: fila.id, carpeta_id: null,
    origen: "estudio", costo, favorito: 0, subido: 0, usado_en: "[]", borrado_at: null, created_at: ahora, updated_at: ahora,
  });
  await apuntar();
  await limpiar();

  // Los tiempos: los del motor; si no trae, la verificación posterior; si no, estimados sobre la duración real.
  const resultado = listo.resultado ?? null;
  const oidas = palabrasDelResultado(resultado) ? null : await oirConTiempos(env, acceso, { bytes, mime: descarga.mime, clienteId: fila.client_id });
  const t = tiemposDeLocucion(fila.prompt, { resultado, oidas, duracion });
  const revisar = t.coincidencia !== null && t.coincidencia < COINCIDENCIA_MINIMA;
  // Una locución SUELTA guarda sus tiempos en su ficha: es lo que lee tiempos_locucion (no hay video que los tenga).
  if (ajustes.para === "suelta") {
    await acceso.actualizar("estudio_archivos", { id: archivoId, client_id: fila.client_id }, {
      prompt: String(ajustes.titulo || fila.prompt).slice(0, 2000),
      ajustes: JSON.stringify({ ...ajustes, duracion, palabras: conTexto(fila.prompt, t.palabras), fuente: t.fuente, coincidencia: t.coincidencia, revisar }),
    });
  }

  const video = ajustes.videoId ? await acceso.leerUno("videos_proyectos", { id: ajustes.videoId, client_id: fila.client_id }).catch(() => null) : null;
  if (video) {
    const anterior = leerJSON(video.locucion, {});
    // Sólo si sigue siendo ESTE pedido el que espera el proyecto (otra toma posterior no se pisa).
    if (anterior.trabajoId === fila.id) {
      const alDia = video.version === ajustes.version;
      const locucion = {
        estado: "lista", trabajoId: fila.id, archivoId, clave, mime: descarga.mime, duracion, palabras: t.palabras,
        fuente: t.fuente, coincidencia: t.coincidencia, revisar, modelo: ajustes.modeloVoz,
        voz: { id: ajustes.vozId, nombre: ajustes.vozNombre }, version: ajustes.version, costo, terminadoAt: ahora,
        ...(alDia ? {} : { desfasada: true }),
      };
      const cambios = { locucion: JSON.stringify(locucion), updated_at: ahora };
      if (alDia && puedePasar(video.estado, "con_voz")) cambios.estado = "con_voz";
      await acceso.actualizar("videos_proyectos", { id: video.id, client_id: fila.client_id }, cambios);
      difundir(env, acceso.ownerId, { tipo: "videos", clienteId: fila.client_id, id: video.id, por: { userId: "sistema", nombre: "Estudio", color: "", tab: null } });
      // Un carrusel convertido en reel con voz se renderiza SOLO en cuanto la tiene (conMusica.js; en el momento: estático
      // cerraría un ciclo de importaciones).
      if (cambios.estado === "con_voz") await import("./conMusica.js").then((m) => m.renderSiToca(env, acceso, fila.client_id, video.id)).catch(() => false);
    }
  }
  const nota = [
    duracion ? `Locución de ${duracion.toFixed(1)} s` : "Locución lista",
    `· ${llegaron.frase}`,
    { motor: "con los tiempos del motor", verificado: "con los tiempos verificados al oírla", estimado: "con tiempos estimados" }[t.fuente],
    revisar ? `· OJO: sólo se oyó el ${Math.round(t.coincidencia * 100)} % del guion tal cual; escúchala` : "",
    avisos ? `· ${avisos}` : "",
  ].filter(Boolean).join(" ");
  return cerrar({
    archivos: JSON.stringify([archivoId]), nota: nota.slice(0, 400),
    ajustes: JSON.stringify({ ...ajustes, tiempos: { delMotor: llegaron.delMotor, palabras: llegaron.palabras, campos: llegaron.campos, fuente: t.fuente }, crudo }),
  });
}
