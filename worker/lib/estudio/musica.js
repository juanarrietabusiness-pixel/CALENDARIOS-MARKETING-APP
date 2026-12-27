// ============================================================
// La MÚSICA de fondo con Suno por Kie.ai, como TRABAJO del Estudio (lo puro, en src/lib/musica.js)
//
// Va como la voz (worker/lib/estudio/locucion.js): un trabajo de `estudio_trabajos` con `tipo: "audio"` que va por la
// cola de Kie (enviar una vez, mirar, entregar), lo avanza la bomba del espacio aunque nadie mire y se cobra al
// ENTREGARLO. Siempre se confirma: sin `confirmado: true`, 409 `confirmar` con el costo estimado.
//
// Al entregar, las pistas (Suno suele dar DOS versiones) se bajan a R2 y entran en la galería del cliente como audio
// con `modelo: "musica-suno"` (así las lista `musicasDe` junto a las subidas). Si se pidió para un video, la primera
// queda puesta en su SONIDO (`videos_proyectos.sonido`, aparte del guion): no sube la versión ni pide otra voz, sólo
// volver a renderizar. Si el video estaba renderizando o ya tenía otra música escogida DESPUÉS de pedirla, no se pisa.
//
// ANTES DE PAGAR: la cotización (409) trae también lo que ya hay en la BIBLIOTECA DE SONIDO que encaja con lo pedido
// (`biblioteca`, worker/lib/estudio/sonidos.js): reutilizarla es gratis.
//
// QUÉ SE PIDE: lo que diga la persona manda. Para un video SIN estilo dicho, el pedido lo escribe el DIRECTOR MUSICAL
// (worker/lib/estudio/directorMusical.js), que lee el video ya hecho y la música de la marca; el `guion.musica.estilo`
// queda de pista para él. La cotización (409) ya trae su propuesta y la guarda: la confirmación pide lo MISMO. Sin
// video y sin estilo, la música de la marca del kit si la agencia la escribió.
//
// QUIÉN LA HACE (`proveedor`): «suno» (Suno por Kie, por defecto), «elevenlabs» (ElevenLabs Music con la llave de las
// voces: dos llamadas, dos versiones, el audio en el acto) o «auto» (Suno; si Kie falla o tarda más de 10 minutos, el
// MISMO trabajo pasa a ElevenLabs con el mismo pedido: `aElevenLabs`, lo llama la cola en trabajos.js). La cotización de
// «auto» dice los dos precios: lo que se confirma cubre el respaldo.
// ============================================================

import { uuid } from "../ids.js";
import { difundir } from "../vivo.js";
import { despertar } from "../despertar.js";
import { bloqueoPorPresupuesto, registrarConsumoFijo, puertaDeFuncion } from "../configIA.js";
import { MOTORES } from "./motores.js";
import { ErrorMotor } from "./gemini.js";
import { abrirDescarga, guardarDescarga } from "./descarga.js";
import { claveDeArchivo } from "./archivos.js";
import { validarGuion, lineaDeTiempo } from "../../../src/lib/videoEscenas.js";
import { limpiarSonido } from "../../../src/lib/sonidoVideo.js";
import {
  limpiarPedidoMusica, costoDeMusica, costoCobrado, modeloDeMusica, duracionParaVideo, MODELO_MUSICA_GENERADA,
  MODELO_MUSICA_ELEVENLABS, MODELO_MUSICA_ELEVENLABS_GALERIA, VERSIONES_ELEVENLABS, costoDeMusicaElevenLabs, costoVersionElevenLabs,
  proveedorDeMusica,
} from "../../../src/lib/musica.js";
import { textoCosto } from "../../../src/lib/estudioCatalogo.js";
import { limpiarMusicaDeMarca } from "../../../src/lib/kitMarca.js";
import { kitDe } from "./kit.js";
import { proponerMusica } from "./directorMusical.js";
import { lasQueEncajan } from "./sonidos.js";
import { bpmDelTexto } from "../../../src/lib/bibliotecaSonido.js";

/** Lo más que pesa una pista (6 minutos en MP3 de 320 kbps son ~14 MB). */
export const TOPE_MUSICA = 20 * 1024 * 1024;
const TIPOS = ["audio/mpeg", "audio/wav"];

/** Un error de lo pedido, con su estado HTTP y lo que la pantalla necesita (`codigo`, `costo`…). */
export class ErrorMusica extends Error {
  constructor(mensaje, estado = 400, extra = {}) {
    super(mensaje);
    this.estado = estado;
    Object.assign(this, extra);
  }
}

const leerJSON = (t, def) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? def); } catch { return def; } };

/**
 * Lo que el guion de un video dice de su música (`musica.estilo`, `musica.instrumental`) y lo que dura (la pista del
 * director musical y el respaldo si no hay video). → { estilo, instrumental, segundos, valido }.
 */
function delGuion(video) {
  const v = validarGuion(leerJSON(video?.guion, null));
  if (!v.ok) return { estilo: "", instrumental: true, segundos: 0, valido: false };
  const m = v.guion.musica ?? {};
  // Lo que dura de verdad: con los tiempos de la locución si están listos (si no, estimado).
  const l = leerJSON(video?.locucion, {}) ?? {};
  const palabras = l.estado === "lista" && Array.isArray(l.palabras) ? l.palabras : null;
  return { estilo: m.estilo ?? "", instrumental: m.instrumental !== false, segundos: v.guion.escenas.length ? lineaDeTiempo(v.guion, palabras).total : 0, valido: true };
}

/** Lo que el director musical decidió, para la pantalla, el asistente y el trabajo (sin el estilo, que va en `pedido`). */
const delDirector = (pr) => (pr ? {
  porque: pr.porque, genero: pr.genero, bpm: pr.bpm, instrumentos: pr.instrumentos, energia: pr.energia,
  ...(pr.deRespaldo ? { deRespaldo: true } : {}),
} : null);

/**
 * Pide una música. Lo dicho manda; con `video` (una fila de videos_proyectos) y sin estilo, lo escribe el director
 * musical (y la duración sale de lo que dura el video). Sin `confirmado: true` contesta 409 con el costo y la propuesta;
 * con él, crea el trabajo. → { trabajoId, costo, pedido, propuesta, aviso }.
 */
export async function pedirMusica(env, acceso, cliente, { estilo, letra, instrumental, duracion, titulo, evitar, modelo, proveedor: pedido = undefined, video = null, confirmado = false, usuario = null, origen = "persona" } = {}) {
  // La música que la plataforma le apagó a esta empresa (0092): antes de todo, también de la cotización.
  const apagada = await puertaDeFuncion(acceso, { funcion: "musica" });
  if (apagada) throw new ErrorMusica(apagada, 403, { codigo: "plan" });
  const hayKie = Boolean(MOTORES.kie?.activo(env));
  const hayEleven = Boolean(MOTORES.elevenlabs?.activo(env));
  let proveedor = proveedorDeMusica(pedido);
  let avisoProveedor = null;
  if (proveedor === "elevenlabs" && !hayEleven) {
    throw new ErrorMusica("La música con ElevenLabs usa su llave (ELEVENLABS_API_KEY), y este servidor no la tiene. El administrador la pone como secreto del Worker.", 503, { codigo: "sin_llave" });
  }
  if (proveedor === "auto" && !hayKie && hayEleven) {
    proveedor = "elevenlabs";
    avisoProveedor = "Este servidor no tiene la llave de Kie (Suno): va directo con ElevenLabs.";
  } else if (proveedor === "auto" && !hayEleven) {
    proveedor = "suno";
    avisoProveedor = "Sin la llave de ElevenLabs no hay respaldo: va sólo con Suno.";
  }
  if (proveedor !== "elevenlabs" && !hayKie) {
    throw new ErrorMusica(
      `La música con Suno va por Kie.ai, y este servidor no tiene su llave (KIE_API_KEY).${hayEleven ? " Pídela con proveedor «elevenlabs»." : " El administrador la pone como secreto del Worker."}`,
      503, { codigo: "sin_llave" },
    );
  }
  const g = video ? delGuion(video) : { estilo: "", instrumental: true, segundos: 0, valido: false };
  const dicho = String(estilo ?? "").trim();
  let propuesta = null;
  let aviso = null;
  let biblioteca = null;
  // Un video sin estilo dicho: el director musical lo escucha (o se reusa lo que ya propuso para esta cotización).
  if (!dicho && video && g.valido) {
    const d = await proponerMusica(env, acceso, cliente, video, { reusar: true });
    propuesta = d.propuesta;
    aviso = d.aviso;
    biblioteca = d.biblioteca;
  }
  // Sin video ni estilo: la música de la marca, si la agencia la escribió.
  const marca = !dicho && !propuesta ? limpiarMusicaDeMarca(kitDe(cliente).musica) : null;
  const r = limpiarPedidoMusica({
    estilo: dicho || propuesta?.estilo || marca?.estilo || g.estilo, letra,
    instrumental: instrumental ?? propuesta?.instrumental ?? g.instrumental,
    titulo: titulo || propuesta?.titulo, evitar: evitar ?? (propuesta?.evitar || marca?.evitar || undefined), modelo, proveedor,
    duracion: duracion ?? (g.segundos ? duracionParaVideo(g.segundos) : undefined),
  });
  if (r.error) throw new ErrorMusica(r.error);
  const p = r.pedido;
  const conEleven = proveedor === "elevenlabs";
  const m = conEleven ? MODELO_MUSICA_ELEVENLABS : modeloDeMusica(p.modelo);
  const suno = costoDeMusica();
  const eleven = costoDeMusicaElevenLabs(p.duracion);
  const costo = conEleven ? eleven : suno;
  const director = delDirector(propuesta);
  const avisos = [aviso, avisoProveedor].filter(Boolean).join(" ") || null;
  if (confirmado !== true) {
    // Antes de pagar: lo que YA hay en la biblioteca de sonido (del cliente y de la agencia) que encaja con lo pedido.
    biblioteca ??= await lasQueEncajan(acceso, cliente.id, { estilo: p.estilo, bpm: bpmDelTexto(p.estilo) });
    const precio = conEleven
      ? `cuesta ${textoCosto(eleven.usd)} (0,15 $ por minuto, unos ${eleven.creditos} créditos del plan de ElevenLabs; se piden dos versiones)`
      : `cuesta ${textoCosto(suno.usd)} aproximadamente (${suno.creditos} ${suno.unidad}; Suno entrega dos versiones)${proveedor === "auto" ? `. Si Kie falla o tarda más de 10 minutos, pasa sola a ElevenLabs Music: entonces cuesta ${textoCosto(eleven.usd)} (dos versiones)` : ""}`;
    throw new ErrorMusica(
      `La música «${p.titulo}» (${p.duracion} s, ${p.instrumental ? "instrumental" : "con voz"}, ${m.nombre}) ${precio}. Confírmalo para generarla.`,
      409, {
        codigo: "confirmar", costo: costo.usd, creditos: costo.creditos, unidad: costo.unidad, pedido: p, proveedor,
        ...(proveedor === "auto" ? { respaldo: { proveedor: "elevenlabs", costo: eleven.usd } } : {}),
        ...(director ? { propuesta: director } : {}), ...(avisos ? { aviso: avisos } : {}),
        ...(biblioteca?.length ? { biblioteca } : {}),
      },
    );
  }
  const bloqueo = await bloqueoPorPresupuesto(acceso, { costo: Number(costo?.usd) || 0 });
  if (bloqueo) throw new ErrorMusica(bloqueo, 402, { codigo: "presupuesto" });
  const ahora = new Date().toISOString();
  const fila = await acceso.insertar("estudio_trabajos", {
    id: uuid(), client_id: cliente.id, estado: "en_cola", tipo: "audio", motor: conEleven ? "elevenlabs" : "kie", modelo: m.id,
    prompt: p.titulo, n: conEleven ? VERSIONES_ELEVENLABS : 1,
    ajustes: JSON.stringify({
      para: "musica", pedido: p, proveedor, via: conEleven ? "elevenlabs" : "suno",
      ...(video ? { videoId: video.id } : {}), ...(director ? { director } : {}),
    }),
    medios: "{}", remoto: "[]", archivos: "[]", nota: "", intentos: 0, bloqueado_hasta: "",
    costo_estimado: costo.usd, costo: 0, error: "", origen, creado_por: usuario?.id ?? null,
    calendar_id: null, post_id: null, carpeta_id: null, created_at: ahora, updated_at: ahora, terminado_at: null,
  });
  await despertar(env, acceso.ownerId);
  return {
    trabajoId: fila.id, costo: costo.usd, creditos: costo.creditos, pedido: p, propuesta: director, aviso: avisos, proveedor,
    ...(proveedor === "auto" ? { respaldo: { proveedor: "elevenlabs", costo: eleven.usd } } : {}),
  };
}

/**
 * «auto»: Kie falló (o no contesta) y el MISMO trabajo pasa a ElevenLabs Music con el mismo pedido. Lo que ya se le
 * mandó a Kie se abandona (si aun así termina, Kie lo cobra y no se baja: se dice en la nota). Pura sobre la fila.
 * → los cambios del trabajo (otra vez en cola), o null si no toca (no es «auto», ya pasó, o no hay llave).
 */
export function aElevenLabs(env, fila, motivo) {
  const ajustes = leerJSON(fila.ajustes, {});
  if (ajustes.para !== "musica" || ajustes.proveedor !== "auto" || ajustes.via !== "suno" || !MOTORES.elevenlabs?.activo(env)) return null;
  const ahora = new Date().toISOString();
  const enviado = leerJSON(fila.remoto, []).length > 0;
  const p = ajustes.pedido ?? {};
  const nota = `Kie (Suno) falló: ${String(motivo ?? "").trim().slice(0, 160)} Pasa a ElevenLabs Music con el mismo pedido.${enviado ? " Si Kie lo termina más tarde, lo cobra él y no se usa." : ""}`;
  return {
    estado: "en_cola", motor: "elevenlabs", modelo: MODELO_MUSICA_ELEVENLABS.id, n: VERSIONES_ELEVENLABS,
    ajustes: JSON.stringify({ ...ajustes, via: "elevenlabs", cambio: { de: "suno", at: ahora, motivo: String(motivo ?? "").slice(0, 300) } }),
    remoto: "[]", archivos: "[]", intentos: 0, error: "", bloqueado_hasta: "", terminado_at: null,
    costo_estimado: costoDeMusicaElevenLabs(p.duracion).usd, nota: nota.slice(0, 400),
  };
}

/**
 * Las pistas llegaron: se bajan a R2 (Suno: por su dirección; ElevenLabs: los bytes que dejó pendientes), entran en la
 * galería y, si se pidió para un video, la PRIMERA queda en su sonido. Lo llama `pasoDeCola` (trabajos.js) y devuelve
 * los cambios del trabajo. Con ElevenLabs llega UNA versión por paso: el trabajo sigue hasta tener las dos.
 */
export async function terminarMusica(env, acceso, fila, { listo, modelo }) {
  const ajustes = leerJSON(fila.ajustes, {});
  const p = ajustes.pedido ?? {};
  const conEleven = modelo.motor === "elevenlabs";
  const previas = leerJSON(fila.archivos, []);
  const ahora = new Date().toISOString();
  const guardadas = [];
  let costo = 0;
  if (conEleven) {
    const numero = previas.length + 1;
    const nombre = `${p.titulo || "Música"}${fila.n > 1 ? ` (${numero})` : ""}`;
    const clave = claveDeArchivo(fila.client_id, nombre, listo.mime || "audio/mpeg");
    await env.MEDIA.put(clave, listo.bytes, { httpMetadata: { contentType: listo.mime || "audio/mpeg" } });
    costo = costoVersionElevenLabs(p.duracion);
    const id = uuid();
    await acceso.insertar("estudio_archivos", {
      id, client_id: fila.client_id, clave, tipo: "audio", mime: listo.mime || "audio/mpeg", ancho: 0, alto: 0, bytes: listo.bytes.byteLength,
      prompt: nombre, modelo: MODELO_MUSICA_ELEVENLABS_GALERIA,
      ajustes: JSON.stringify({
        para: "musica", pedido: p, duracion: p.duracion || 0, generadaCon: "ElevenLabs Music",
        elevenlabs: { modelo: listo.musica?.modelo ?? "", cancion: listo.musica?.cancion ?? "" },
      }),
      trabajo_id: fila.id, carpeta_id: null, origen: "estudio", costo, favorito: 0, subido: 0, usado_en: "[]",
      borrado_at: null, created_at: ahora, updated_at: ahora,
    });
    guardadas.push({ id, clave, nombre });
    await Promise.all((listo.pendientes ?? []).map((k) => env.MEDIA.delete(k).catch(() => null)));
    await registrarConsumoFijo(acceso, { proveedor: "elevenlabs", funcion: "estudio-musica", modelo: listo.musica?.modelo || modelo.id, costo, clienteId: fila.client_id });
  } else {
    const pistas = (listo.pistas ?? [{ url: listo.url }]).slice(0, 4);
    costo = costoCobrado(listo.resultado) ?? (Number(fila.costo_estimado) || 0);
    for (const [i, pista] of pistas.entries()) {
      try {
        const descarga = await abrirDescarga(pista.url, { nombre: modelo.nombre, tope: TOPE_MUSICA, tipos: TIPOS });
        const nombre = `${p.titulo || pista.titulo || "Música"}${pistas.length > 1 ? ` (${i + 1})` : ""}`;
        const clave = claveDeArchivo(fila.client_id, nombre, descarga.mime);
        const g = await guardarDescarga(env, clave, descarga);
        const id = uuid();
        await acceso.insertar("estudio_archivos", {
          id, client_id: fila.client_id, clave, tipo: "audio", mime: descarga.mime, ancho: 0, alto: 0, bytes: g?.bytes ?? 0,
          prompt: nombre, modelo: MODELO_MUSICA_GENERADA,
          ajustes: JSON.stringify({ para: "musica", pedido: p, duracion: pista.duracion || 0, generadaCon: "Suno", suno: { id: pista.id, modelo: modelo.suno } }),
          trabajo_id: fila.id, carpeta_id: null, origen: "estudio", costo: i === 0 ? costo : 0, favorito: 0, subido: 0, usado_en: "[]",
          borrado_at: null, created_at: ahora, updated_at: ahora,
        });
        guardadas.push({ id, clave, nombre });
      } catch (e) {
        // Una pista que no baja no tira la otra; si no baja ninguna, el trabajo falla (y se reintenta si es pasajero).
        if (!(e instanceof ErrorMotor)) throw e;
        if (i === pistas.length - 1 && !guardadas.length) throw e;
      }
    }
    if (!guardadas.length) throw new ErrorMotor(`${modelo.nombre}: no se pudo bajar ninguna pista.`, 502, { reintentable: true });
    await registrarConsumoFijo(acceso, { proveedor: "kie", funcion: "estudio-musica", modelo: modelo.id, costo, clienteId: fila.client_id });
  }

  // La primera que llega (de este trabajo) va al video.
  let enVideo = "";
  if (ajustes.videoId && !previas.length) {
    enVideo = await ponerEnVideo(env, acceso, fila, ajustes.videoId, guardadas[0]);
    // La foto o el carrusel con música que la esperaba se renderiza SOLO (conMusica.js, en el momento: ciclo de imports).
    if (/^puesta/.test(enVideo) && await import("./conMusica.js").then((m) => m.renderSiToca(env, acceso, fila.client_id, ajustes.videoId)).catch(() => false)) {
      enVideo = "puesta en el video, que ya se está haciendo";
    }
  }
  const todas = [...previas, ...guardadas.map((x) => x.id)];
  const completo = !conEleven || todas.length >= fila.n;
  const de = conEleven ? " (ElevenLabs Music)" : " (Suno)";
  const cambio = ajustes.cambio ? " Kie había fallado: la hizo ElevenLabs." : "";
  const nota = completo
    ? `${todas.length === 1 ? "Una música" : `${todas.length} versiones de la música`} en la galería${de}${enVideo ? ` · ${enVideo}` : ""}.${cambio}`
    : `Versión ${todas.length} de ${fila.n} en la galería${de}${enVideo ? ` · ${enVideo}` : ""}; falta la otra.`;
  return {
    estado: completo ? "hecho" : "en_marcha", intentos: 0, error: "", costo: (Number(fila.costo) || 0) + costo,
    ...(completo ? { terminado_at: ahora } : {}),
    archivos: JSON.stringify(todas), nota: nota.slice(0, 400),
  };
}

/** Pone la primera pista en el sonido del video (si sigue sin otra música escogida después del pedido). → la frase. */
async function ponerEnVideo(env, acceso, fila, videoId, pista) {
  const video = await acceso.leerUno("videos_proyectos", { id: videoId, client_id: fila.client_id }).catch(() => null);
  if (!video) return "";
  if (video.estado === "renderizando") return "el video se estaba renderizando: escógela en «Sonido»";
  const antes = limpiarSonido(leerJSON(video.sonido, null));
  // Si alguien escogió otra música DESPUÉS de pedir ésta, se respeta.
  if (antes.musica && video.updated_at > fila.created_at) return "el video ya tenía otra música escogida: cámbiala en «Sonido» si quieres ésta";
  const sonido = limpiarSonido({ ...antes, musica: { archivoId: pista.id, clave: pista.clave, nombre: pista.nombre, volumen: antes.musica?.volumen ?? 0 } });
  const n = await acceso.actualizar("videos_proyectos", { id: video.id, client_id: fila.client_id, updated_at: video.updated_at }, {
    sonido: JSON.stringify(sonido), updated_at: new Date().toISOString(),
  });
  if (!n) return "escógela en «Sonido»";
  difundir(env, acceso.ownerId, { tipo: "videos", clienteId: fila.client_id, id: video.id, por: { userId: "sistema", nombre: "Estudio", color: "", tab: null } });
  return "puesta en el video (vuelve a renderizar para oírla)";
}
