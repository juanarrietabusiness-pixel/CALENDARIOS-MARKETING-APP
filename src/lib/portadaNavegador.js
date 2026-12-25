// ============================================================
// Revisar la portada de un video EN EL NAVEGADOR, al programar desde la pantalla (la regla: portadaNitida.js)
//
// Va aparte de medios.js (que está en la carga inicial): sólo se carga al programar un video. Si el navegador no puede
// leer el video (el iPhone a veces no lo carga), NO se frena nada: la publicación queda sin revisar y lo hace el
// servidor justo antes de publicarla (worker/lib/redesServidor.js).
// ============================================================

import { portadaPorRevisar } from "./publicacion.js";
import { esperar } from "./medios.js";
import { medirPortada, conPortadaRevisada, ANCHO_MEDIDA, UN_POCO_DESPUES } from "./portadaNitida.js";

/** Lo más que se espera a cada cosa del video. */
const PLAZO_MS = 8000;

/** `fuente` (un video o una imagen, de `w`×`h`) dibujada a `ancho` px → su lienzo. */
function dibujar(fuente, w, h, ancho) {
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(ancho));
  lienzo.height = Math.max(1, Math.round((h * ancho) / w));
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

const bytesDe = (lienzo) => lienzo.getContext("2d").getImageData(0, 0, lienzo.width, lienzo.height).data;
const medir = (lienzo, despues = null) => medirPortada(bytesDe(lienzo), lienzo.width, lienzo.height, despues && bytesDe(despues));

async function medirImagenDePortada(src) {
  const res = await fetch(src, { credentials: "same-origin" });
  if (!res.ok) throw new Error("no se pudo leer la portada");
  const mapa = await createImageBitmap(await res.blob());
  try { return medir(dibujar(mapa, mapa.width, mapa.height, ANCHO_MEDIDA)); } finally { mapa.close?.(); }
}

/** La publicación con su portada revisada (o la MISMA si no se pudo). `subir(File)` → la ruta. Nunca lanza. */
export async function revisarPortada(post, redes, { subir, forzar = false } = {}) {
  const medio = portadaPorRevisar(post, redes);
  // Un video de otro sitio no deja leer sus cuadros.
  if (!medio?.src.startsWith("/api/media/")) return post;
  const video = document.createElement("video");
  try {
    if (typeof video.addEventListener !== "function") return post;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = medio.src;
    const cargado = esperar(video, "loadeddata", PLAZO_MS);
    video.load(); // Safari no empieza a cargar sin esto
    await cargado;
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h) return post;
    const duracion = Number.isFinite(video.duration) ? video.duration : 0;
    const ir = async (segundo) => {
      const t = Math.min(segundo, Math.max(0, duracion - 0.05));
      if (Math.abs(video.currentTime - t) < 0.001) return;
      const listo = esperar(video, "seeked", PLAZO_MS);
      video.currentTime = t;
      await listo;
    };
    return await conPortadaRevisada(post, medio, {
      duracion,
      medirPropia: medirImagenDePortada,
      medirCuadro: async (s) => {
        await ir(s);
        const cuadro = dibujar(video, w, h, ANCHO_MEDIDA);
        await ir(s + UN_POCO_DESPUES);
        return medir(cuadro, dibujar(video, w, h, ANCHO_MEDIDA));
      },
      guardar: async (s) => {
        await ir(s);
        const lienzo = dibujar(video, w, h, Math.min(1080, w));
        const blob = await new Promise((ok) => lienzo.toBlob(ok, "image/jpeg", 0.9));
        if (!blob) throw new Error("no se pudo sacar el fotograma");
        return subir(new File([blob], "portada.jpg", { type: "image/jpeg" }));
      },
    }, { forzar });
  } catch (e) {
    console.warn("portada sin revisar:", e?.message ?? e);
    return post;
  } finally {
    video.removeAttribute?.("src");
    video.load?.();
  }
}
