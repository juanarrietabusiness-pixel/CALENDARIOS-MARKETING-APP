// ============================================================
// Medir los cuadros de un video y su imagen de portada, para que en el feed no quede un cuadro negro o borroso
//
// La regla (qué es negra, lisa o borrosa y qué cuadro es mejor) es la de src/lib/portadaNitida.js, la MISMA que usa el
// navegador al programar; aquí sólo se sacan los cuadros con ffmpeg. Quien decide es el Worker (redesServidor.js).
// ============================================================

import { Buffer } from "node:buffer";
import process from "node:process";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { infoDe, rutaDeClip, correr, ErrorClip } from "./clips.mjs";
import { medirPortada, segundosCandidatos, ANCHO_MEDIDA, UN_POCO_DESPUES } from "../src/lib/portadaNitida.js";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
/** Cuántos ffmpeg a la vez: el Container tiene poca CPU. */
const A_LA_VEZ = 3;

async function medirCuadro(clip, info, segundo) {
  const alto = 2 * Math.round((ANCHO_MEDIDA * info.alto) / info.ancho / 2);
  const r = await correr(FFMPEG, [
    "-hide_banner", "-nostdin", "-v", "error", "-ss", segundo.toFixed(3), "-i", rutaDeClip(clip), "-frames:v", "2",
    "-vf", `select='eq(n,0)+gte(t,${UN_POCO_DESPUES})',scale=${ANCHO_MEDIDA}:${alto}:flags=area,format=rgba`, "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1",
  ]);
  // Dos cuadros seguidos (el de ese segundo y el de un poco después); al final del video puede haber sólo uno.
  const bytes = ANCHO_MEDIDA * alto * 4;
  if (r.codigo !== 0 || !bytes || r.salida.length < bytes) return null;
  return medirPortada(r.salida, ANCHO_MEDIDA, alto, r.salida.length >= bytes * 2 ? r.salida.subarray(bytes) : null);
}

async function medirImagen(base64) {
  let img;
  try { img = await loadImage(Buffer.from(base64, "base64")); } catch { throw new ErrorClip("La portada no es una imagen que se pueda leer."); }
  const alto = Math.max(1, Math.round((img.height * ANCHO_MEDIDA) / img.width));
  const lienzo = createCanvas(ANCHO_MEDIDA, alto);
  const ctx = lienzo.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, ANCHO_MEDIDA, alto);
  return medirPortada(ctx.getImageData(0, 0, ANCHO_MEDIDA, alto).data, ANCHO_MEDIDA, alto);
}

/**
 * `clip`: ya subido (PUT /clip/<id>). `segundo`: el cuadro que estaba elegido (o null). `imagen`: la portada que lleva,
 * en base64 (o null). → { duracion, propia (medida o null), cuadros: [{ segundo, medida }] }: el primero del video, el
 * elegido y, si lo que lleva no sirve, los candidatos.
 */
export async function medirPortadas({ clip, segundo = null, imagen = null }) {
  const info = await infoDe(clip);
  if (!info) throw new ErrorClip("El clip no está en el Container: súbelo antes (PUT /clip/<id>).");
  const propia = typeof imagen === "string" && imagen ? await medirImagen(imagen) : null;
  const cuadros = [];
  const medir = async (lista) => {
    for (let i = 0; i < lista.length; i += A_LA_VEZ) {
      cuadros.push(...await Promise.all(lista.slice(i, i + A_LA_VEZ).map(async (s) => ({ segundo: s, medida: await medirCuadro(clip, info, s) }))));
    }
  };
  const elegido = !propia && Number.isFinite(segundo) ? Math.max(0, segundo) : null;
  await medir([...new Set([0, ...(elegido === null ? [] : [elegido])])]);
  const vale = (m) => Boolean(m && !m.problema);
  if (!vale(propia) && !(elegido !== null && vale(cuadros.find((c) => c.segundo === elegido)?.medida))) await medir(segundosCandidatos(info.duracion));
  return { duracion: info.duracion, propia, cuadros };
}
