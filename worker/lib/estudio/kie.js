// ============================================================
// Kie.ai como motor del Estudio
//
//   Crear     POST https://api.kie.ai/api/v1/jobs/createTask      { model, input }   → { code: 200, data: { taskId } }
//   Mirar     GET  https://api.kie.ai/api/v1/jobs/recordInfo?taskId=…              → { code: 200, data: { state, resultJson, failMsg } }
//             `state`: waiting | queuing | generating | success | fail; `resultJson` es un TEXTO JSON con `resultUrls`.
//   Subir     POST https://kieai.redpandaai.co/api/file-stream-upload  (multipart: file, uploadPath)
//                                                                  → { success, code: 200, data: { downloadUrl } }
//
// Auth: `Authorization: Bearer <KIE_API_KEY>` en las tres. Kie contesta casi siempre 200 y pone el error en `code`
// (401 llave, 402 sin créditos, 422 datos, 429 saturado, 455 mantenimiento, 5xx): se mira `code`, no sólo el HTTP.
//
// Todo va por la COLA (`enviar` + `sondear`), imágenes y videos: Kie no contesta en el acto. Las imágenes y el video
// de apoyo se suben a SU almacén (caducan solas a los pocos días) y van por dirección: Kie no acepta data URI.
// Veo 3.1 también va por `createTask` (con `model: "veo-3-1"` y el nivel en `input.model`).
//
// LA FORMA SALE DE SU DOCUMENTACIÓN (docs/kie/, los extractos que entregó la agencia: el último, de octubre de 2026,
// con el catálogo entero), NO DE PROBARLA. Se lee con
// tolerancia (`datosDe`, `urlsDelResultado`) y todo rechazo enseña lo que dijo Kie.
//
// Aquí sólo vive lo que Kie sabe: modelos y cuerpos. El catálogo (src/lib/estudioCatalogo.js) dice qué hay; un test
// falla si un modelo de Kie del catálogo no tiene su pedido aquí, o al revés.
// ============================================================

import { seguido } from "../salud.js";
import { ErrorMotor } from "./gemini.js";
import { cuerpoSuno, pistasDeSuno } from "../../../src/lib/musica.js";
import { USD_POR_CREDITO } from "../../../src/lib/voces.js";

const BASE = (env) => (env.KIE_URL || "https://api.kie.ai").replace(/\/$/, "");
const SUBIDAS = (env) => (env.KIE_UPLOAD_URL || "https://kieai.redpandaai.co").replace(/\/$/, "");
const PLAZO_MS = 60_000;

/** GPT Image 2 y 2.5 no tienen 4:5: el del feed sale 3:4 (lo más cercano) y se adapta al programar. */
const PROPORCIONES_GPT = ["1:1", "9:16", "16:9", "4:3", "3:4"];
const conProporcion = (aspect, validas, otra) => (validas.includes(aspect) ? aspect : otra);
const si = (valor) => valor !== "no";
const entero = (valor, defecto) => Number.parseInt(valor, 10) || defecto;

/** Ideogram no recibe proporciones sino tamaños con nombre. */
const TAMANO_IDEOGRAM = { "1:1": "square_hd", "3:4": "portrait_4_3", "9:16": "portrait_16_9", "4:3": "landscape_4_3", "16:9": "landscape_16_9" };

/**
 * Lo que Kie sabe de cada modelo del catálogo: con qué `model` y qué `input` se pide. Las direcciones ya subidas a
 * Kie: `refs` (referencias), `inicio` y `fin` (imagen inicial y final), `videos` (video de referencia).
 */
export const MODELOS_KIE = Object.freeze({
  // ---- Imagen
  "gpt-image-2-kie": ({ prompt, ajustes, refs }) => {
    const aspect = conProporcion(ajustes.aspectRatio, PROPORCIONES_GPT, "3:4");
    // En 1:1 no hay 4K: se queda en 2K.
    const resolution = aspect === "1:1" && ajustes.imageSize === "4K" ? "2K" : (ajustes.imageSize || "2K");
    return refs.length
      ? { model: "gpt-image-2-image-to-image", input: { prompt, input_urls: refs.slice(0, 16), aspect_ratio: aspect, resolution } }
      : { model: "gpt-image-2-text-to-image", input: { prompt, aspect_ratio: aspect, resolution } };
  },
  "gpt-image-2-5-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: conProporcion(ajustes.aspectRatio, PROPORCIONES_GPT, "3:4"), resolution: ajustes.imageSize || "2K" };
    return refs.length
      ? { model: "gpt-image-2-5-sunburst-image-to-image", input: { ...input, input_urls: refs.slice(0, 16) } }
      : { model: "gpt-image-2-5-sunburst-text-to-image", input };
  },
  "nano-banana-pro-kie": ({ prompt, ajustes, refs }) => ({
    model: "nano-banana-pro",
    input: { prompt, image_input: refs.slice(0, 8), aspect_ratio: ajustes.aspectRatio || "auto", resolution: ajustes.imageSize || "2K", output_format: "png" },
  }),
  "nano-banana-2-kie": ({ prompt, ajustes, refs }) => ({
    model: "nano-banana-2",
    input: { prompt, image_input: refs.slice(0, 14), aspect_ratio: ajustes.aspectRatio || "auto", resolution: ajustes.imageSize || "1K", output_format: "png" },
  }),
  "nano-banana-2-1-kie": ({ prompt, ajustes, refs }) => ({
    model: "nano-banana-2-1",
    input: { prompt, image_input: refs.slice(0, 10), aspect_ratio: ajustes.aspectRatio || "auto", resolution: ajustes.imageSize || "2K", output_format: "png" },
  }),
  "ideogram-3-kie": ({ prompt, ajustes }) => ({
    model: "ideogram/v3-text-to-image",
    input: {
      prompt, image_size: TAMANO_IDEOGRAM[ajustes.aspectRatio] ?? "portrait_4_3",
      rendering_speed: ajustes.calidad === "low" ? "BALANCED" : "QUALITY", style: "AUTO", expand_prompt: false,
    },
  }),
  "seedream-5-pro-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", quality: ajustes.calidad === "low" ? "basic" : "high" };
    return refs.length
      ? { model: "seedream/5-pro-image-to-image", input: { ...input, image_urls: refs.slice(0, 10) } }
      : { model: "seedream/5-pro-text-to-image", input };
  },
  "imagen-4-ultra-kie": ({ prompt, ajustes }) => ({
    model: "google/imagen4-ultra", input: { prompt, aspect_ratio: ajustes.aspectRatio || "3:4" },
  }),
  "imagen-4-kie": ({ prompt, ajustes }) => ({ model: "google/imagen4", input: { prompt, aspect_ratio: ajustes.aspectRatio || "3:4" } }),
  "imagen-4-fast-kie": ({ prompt, ajustes }) => ({ model: "google/imagen4-fast", input: { prompt, aspect_ratio: ajustes.aspectRatio || "3:4" } }),
  "nano-banana-2-lite-kie": ({ prompt, ajustes, refs }) => ({
    model: "nano-banana-2-lite", input: { prompt, image_urls: refs.slice(0, 10), aspect_ratio: ajustes.aspectRatio || "4:5" },
  }),
  "z-image-kie": ({ prompt, ajustes }) => ({ model: "z-image", input: { prompt: prompt.slice(0, 1000), aspect_ratio: ajustes.aspectRatio || "3:4" } }),
  "seedream-4-5-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt: prompt.slice(0, 3000), aspect_ratio: ajustes.aspectRatio || "3:4", quality: ajustes.calidad === "low" ? "basic" : "high" };
    return refs.length ? { model: "seedream/4.5-edit", input: { ...input, image_urls: refs.slice(0, 14) } } : { model: "seedream/4.5-text-to-image", input };
  },
  "seedream-5-lite-kie": ({ prompt, ajustes, refs }) => {
    const quality = { low: "basic", ultra: "ultra" }[ajustes.calidad] ?? "high";
    const input = { prompt: prompt.slice(0, 2995), aspect_ratio: ajustes.aspectRatio || "3:4", quality, output_format: "png" };
    return refs.length ? { model: "seedream/5-lite-image-to-image", input: { ...input, image_urls: refs.slice(0, 14) } } : { model: "seedream/5-lite-text-to-image", input };
  },
  "seedream-5-flash-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", size: ajustes.imageSize || "2K", output_format: "png" };
    return refs.length ? { model: "seedream/5-flash-image-to-image", input: { ...input, image_urls: refs.slice(0, 10) } } : { model: "seedream/5-flash-text-to-image", input };
  },
  "flux-2-pro-kie": (p) => flux2("pro", p),
  "flux-2-flex-kie": (p) => flux2("flex", p),
  "flux-3-klein-kie": ({ prompt, ajustes, refs }) => {
    // El prompt ya va escrito y pensado: que Flux no lo reescriba.
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "1K", output_format: "png", num_images: 1, enhance_prompt: false };
    return refs.length ? { model: "flux-3/klein-edit-image", input: { ...input, image_urls: refs.slice(0, 10) } } : { model: "flux-3/klein-text-to-image", input };
  },
  "grok-imagine-2-kie": ({ prompt, ajustes, refs }) => (refs.length
    ? { model: "grok-imagine-image-2-0/image-edit", input: { prompt, aspect_ratio: ajustes.aspectRatio || "2:3", image_urls: refs.slice(0, 5) } }
    : { model: "grok-imagine-image-2-0/text-to-image", input: { prompt, aspect_ratio: ajustes.aspectRatio || "2:3" } }),
  "gpt-image-1-5-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: conProporcion(ajustes.aspectRatio, ["1:1", "2:3", "3:2"], "2:3"), quality: ajustes.calidad === "low" ? "medium" : "high" };
    return refs.length ? { model: "gpt-image/1.5-image-to-image", input: { ...input, input_urls: refs.slice(0, 16) } } : { model: "gpt-image/1.5-text-to-image", input };
  },
  "gpt-image-2-5-flare-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "2K" };
    return refs.length
      ? { model: "gpt-image-2-5-flare-image-to-image", input: { ...input, input_urls: refs.slice(0, 16) } }
      : { model: "gpt-image-2-5-flare-text-to-image", input };
  },
  "qwen-2-1-kie": ({ prompt, ajustes, refs }) => {
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "2K", output_format: "png", enhance_prompt: false };
    return refs.length ? { model: "qwen2-1/image-to-image", input: { ...input, image_urls: refs.slice(0, 10) } } : { model: "qwen2-1/text-to-image", input };
  },
  "qwen-3-pro-kie": ({ prompt, ajustes, refs }) => {
    // En Qwen 3 la proporción se llama `image_size`.
    const input = { prompt, image_size: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "2K", output_format: "png", prompt_extend: false };
    return refs.length ? { model: "qwen3/pro-image-to-image", input: { ...input, image_urls: refs.slice(0, 3) } } : { model: "qwen3/pro-text-to-image", input };
  },
  "wan-2-7-image-kie": (p) => wanImagen("wan/2-7-image", p),
  "wan-2-7-image-pro-kie": (p) => wanImagen("wan/2-7-image-pro", p),
  "ideogram-personaje-kie": ({ prompt, ajustes, refs }) => ({
    // La PRIMERA referencia es el personaje: Ideogram sólo recibe una.
    model: "ideogram/character",
    input: {
      prompt, reference_image_urls: refs.slice(0, 1), image_size: TAMANO_IDEOGRAM[ajustes.aspectRatio] ?? "portrait_4_3",
      rendering_speed: ajustes.calidad === "low" ? "BALANCED" : "QUALITY", style: "AUTO", expand_prompt: false, num_images: "1",
    },
  }),

  // ---- Video
  "kling-3-kie": ({ prompt, ajustes, inicio, fin }) => ({
    model: "kling-3.0/video",
    input: {
      prompt, sound: si(ajustes.sonido), duration: String(ajustes.duration || "10"), mode: ajustes.modo || "std", multi_shots: false,
      ...(inicio.length ? { image_urls: [inicio[0], ...fin.slice(0, 1)] } : { aspect_ratio: ajustes.aspectRatio || "9:16" }),
    },
  }),
  "kling-3-omni-kie": ({ prompt, ajustes, refs, inicio, fin, videos }) => {
    const comun = { prompt, audio: si(ajustes.sonido), resolution: ajustes.resolution || "720p" };
    const duration = entero(ajustes.duration, 10);
    if (videos.length || refs.length) {
      return {
        model: "kling-3.0-omni/reference-to-video",
        input: {
          ...comun, aspect_ratio: videos.length ? "auto" : (ajustes.aspectRatio || "9:16"),
          ...(refs.length ? { image_urls: refs.slice(0, 7) } : {}), ...(videos.length ? { video_urls: videos.slice(0, 1) } : { duration }),
        },
      };
    }
    if (inicio.length) {
      return { model: "kling-3.0-omni/image-to-video", input: { ...comun, image_urls: [inicio[0], ...fin.slice(0, 1)], duration, aspect_ratio: "auto" } };
    }
    return { model: "kling-3.0-omni/text-to-video", input: { ...comun, duration, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "seedance-2-kie": (p) => seedance("bytedance/seedance-2", 9, 3, p),
  "seedance-2-5-kie": (p) => seedance("bytedance/seedance-2-5", 14, 10, p),
  "veo-3-1-fast-kie": (p) => veo("veo3_fast", p),
  "veo-3-1-kie": (p) => veo("veo3", p),
  "gemini-omni-kie": ({ prompt, ajustes, refs, inicio, fin, videos, audios = [] }) => {
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "720p", duration: String(ajustes.duration || "10") };
    // Con imagen inicial, nada más (ni referencias ni video): así lo exige Kie.
    if (inicio.length) return { model: "google/gemini-omni-flash-1-1", input: { ...input, first_frame_url: inicio[0], ...(fin.length ? { last_frame_url: fin[0] } : {}) } };
    // Cada video ocupa dos huecos de los 7: con video, hasta 5 imágenes. El tramo del video (`desde`–`hasta`, ≤ 10 s).
    const desde = Math.max(0, Number(ajustes.desde) || 0);
    const hasta = Math.min(desde + 10, Number(ajustes.hasta) || desde + 10);
    return {
      model: "google/gemini-omni-flash-1-1",
      input: {
        ...input,
        ...(refs.length ? { image_urls: refs.slice(0, videos.length ? 5 : 7) } : {}),
        ...(videos.length ? { video_list: [{ url: videos[0], start: desde, ends: hasta }] } : {}),
        // La voz registrada para la locución (no va con la imagen inicial: lo excluye Kie).
        ...(audios.length ? { audio_ids: audios.slice(0, 3) } : {}),
      },
    };
  },
  // Omni 1.2: como el 1.1, pero hasta 6 imágenes y hasta 15 s; el video que se edita va entero (hasta 15 s).
  "gemini-omni-1-2-kie": ({ prompt, ajustes, refs, inicio, fin, videos }) => {
    const duration = String(ajustes.duration || "10");
    const input = { prompt, aspect_ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "720p", duration };
    if (inicio.length) return { model: "google/gemini-omni-flash-1-2", input: { ...input, first_frame_url: inicio[0], ...(fin.length ? { last_frame_url: fin[0] } : {}) } };
    return {
      model: "google/gemini-omni-flash-1-2",
      input: {
        ...input,
        ...(refs.length ? { image_urls: refs.slice(0, videos.length ? 5 : 6) } : {}),
        // Una LISTA DE DIRECCIONES, no objetos con tramo: Kie lo rechazó en la primera prueba real (17-11-2026,
        // «video_list must be a string array»). El video entero (hasta 15 s) es lo que se edita.
        ...(videos.length ? { video_list: [videos[0]] } : {}),
      },
    };
  },
  // Topaz: sólo el video y cuánto ampliarlo (el prompt no se usa).
  "topaz-video-kie": ({ ajustes, videos }) => ({
    model: "topaz/video-upscale", input: { video_url: videos[0], upscale_factor: ["1", "2", "4"].includes(String(ajustes.factor)) ? String(ajustes.factor) : "2" },
  }),
  "hailuo-2-3-kie": ({ prompt, ajustes, inicio }) => ({
    model: "hailuo/2-3-image-to-video-pro",
    input: { prompt, image_url: inicio[0], duration: String(ajustes.duration || "6"), resolution: ajustes.resolution || "768P" },
  }),
  "wan-2-7-kie": ({ prompt, ajustes, inicio, fin }) => (inicio.length
    ? {
      model: "wan/2-7-image-to-video",
      input: { prompt, first_frame_url: inicio[0], ...(fin.length ? { last_frame_url: fin[0] } : {}), resolution: ajustes.resolution || "1080p", duration: entero(ajustes.duration, 10), watermark: false },
    }
    : {
      model: "wan/2-7-text-to-video",
      input: { prompt, ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "1080p", duration: entero(ajustes.duration, 10), watermark: false },
    }),
  "gemini-omni-video-kie": ({ prompt, ajustes, refs, videos, audios = [] }) => {
    const desde = Math.max(0, Number(ajustes.desde) || 0);
    const hasta = Math.min(desde + 10, Number(ajustes.hasta) || desde + 10);
    return {
      model: "gemini-omni-video",
      input: {
        prompt, aspect_ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "720p", duration: String(ajustes.duration || "10"),
        ...(refs.length ? { image_urls: refs.slice(0, videos.length ? 5 : 7) } : {}),
        ...(videos.length ? { video_list: [{ url: videos[0], start: desde, ends: hasta }] } : {}),
        ...(audios.length ? { audio_ids: audios.slice(0, 3) } : {}),
      },
    };
  },
  "seedance-2-fast-kie": (p) => seedance("bytedance/seedance-2-fast", 9, 3, p),
  "seedance-2-mini-kie": (p) => seedance("bytedance/seedance-2-mini", 9, 3, p),
  "kling-3-turbo-kie": ({ prompt, ajustes, inicio }) => {
    const input = { prompt: prompt.slice(0, 2500), duration: String(ajustes.duration || "10"), resolution: ajustes.resolution || "720p" };
    return inicio.length
      ? { model: "kling/v3-turbo-image-to-video", input: { ...input, image_urls: inicio.slice(0, 1) } }
      : { model: "kling/v3-turbo-text-to-video", input: { ...input, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "kling-2-6-kie": ({ prompt, ajustes, inicio }) => {
    const input = { prompt: prompt.slice(0, 2500), sound: si(ajustes.sonido), duration: String(ajustes.duration || "10") };
    return inicio.length
      ? { model: "kling-2.6/image-to-video", input: { ...input, image_urls: inicio.slice(0, 1) } }
      : { model: "kling-2.6/text-to-video", input: { ...input, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "kling-2-6-movimiento-kie": ({ prompt, ajustes, refs, inicio, videos }) => ({
    // La persona sale de la foto (referencia o imagen inicial) y el movimiento, del video.
    model: "kling-2.6/motion-control",
    input: {
      prompt: prompt.slice(0, 2500), input_urls: [refs[0] ?? inicio[0]].filter(Boolean), video_urls: videos.slice(0, 1),
      character_orientation: ajustes.orientacion === "image" ? "image" : "video", mode: ajustes.resolution || "720p",
    },
  }),
  "veo-3-1-lite-kie": (p) => veo("veo3_lite", p),
  "wan-3-kie": (p) => wan3("wan/3-0-video", p),
  "wan-3-prime-kie": (p) => wan3("wan/3-0-video-prime", p),
  "hailuo-2-3-std-kie": ({ prompt, ajustes, inicio }) => ({
    model: "hailuo/2-3-image-to-video-standard",
    input: { prompt, image_url: inicio[0], duration: String(ajustes.duration || "10"), resolution: ajustes.resolution || "768P" },
  }),
  "minimax-h3-kie": ({ prompt, ajustes, refs, inicio, fin, videos }) => {
    const comun = { prompt: prompt.slice(0, 7000), duration: entero(ajustes.duration, 10), resolution: ajustes.resolution || "768P" };
    if (refs.length || videos.length) {
      return {
        model: "minimax-h3/reference-to-video",
        input: {
          ...comun, aspect_ratio: ajustes.aspectRatio || "9:16",
          ...(refs.length ? { reference_image_urls: refs.slice(0, 9) } : {}), ...(videos.length ? { reference_video_urls: videos.slice(0, 3) } : {}),
        },
      };
    }
    if (inicio.length) return { model: "minimax-h3/image-to-video", input: { ...comun, first_frame_url: inicio[0], ...(fin.length ? { last_frame_url: fin[0] } : {}) } };
    return { model: "minimax-h3/text-to-video", input: { ...comun, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "muse-video-2-kie": ({ prompt, ajustes, refs, inicio, videos }) => {
    // Un solo modelo para todo. No hay `first_frame`: la imagen inicial va la PRIMERA y se dice en el pedido. Un campo de
    // más (images, aspect_ratio…) es un 422: por eso `ratio` y nada que no esté en su documentación.
    const imagenes = [...inicio.slice(0, 1), ...refs].slice(0, 20);
    const antes = inicio.length ? "Use @Image1 as the first frame. " : "";
    const despues = ajustes.sonido === "no" ? "\nNo speech. No music." : "";
    return {
      model: "muse/video-2-0",
      input: {
        prompt: `${antes}${prompt.slice(0, 31900)}${despues}`,
        ratio: ajustes.aspectRatio || "9:16", resolution: "720p", duration: Math.min(30, Math.max(4, entero(ajustes.duration, 8))),
        ...(imagenes.length ? { reference_images: imagenes } : {}), ...(videos.length ? { reference_videos: videos.slice(0, 1) } : {}),
      },
    };
  },
  "pixverse-6-kie": ({ prompt, ajustes, inicio, fin }) => {
    const comun = { prompt, quality: ajustes.resolution || "720p", duration: entero(ajustes.duration, 10), generate_audio_switch: ajustes.sonido === "si" };
    if (inicio.length && fin.length) return { model: "pixverse-v6/transition", input: { ...comun, first_frame_image_url: inicio[0], last_frame_image_url: fin[0] } };
    if (inicio.length) return { model: "pixverse-v6/image-to-video", input: { ...comun, image_urls: inicio.slice(0, 1) } };
    return { model: "pixverse-v6/text-to-video", input: { ...comun, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "happyhorse-1-1-kie": ({ prompt, ajustes, refs, inicio }) => {
    const comun = { prompt, resolution: ajustes.resolution || "1080p", duration: entero(ajustes.duration, 10) };
    if (refs.length) return { model: "happyhorse-1-1/reference-to-video", input: { ...comun, reference_image: refs.slice(0, 9), aspect_ratio: ajustes.aspectRatio || "9:16" } };
    if (inicio.length) return { model: "happyhorse-1-1/image-to-video", input: { ...comun, image_urls: inicio.slice(0, 1) } };
    return { model: "happyhorse-1-1/text-to-video", input: { ...comun, aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
  "grok-imagine-video-kie": ({ prompt, ajustes, refs }) => ({
    model: "grok-imagine-video-1-5-preview",
    input: {
      prompt: prompt.slice(0, 4096), aspect_ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "720p", duration: entero(ajustes.duration, 8),
      ...(refs.length ? { image_urls: refs.slice(0, 7) } : {}),
    },
  }),
  "vidu-q4-kie": ({ prompt, ajustes, refs, inicio }) => {
    const comun = { prompt, duration: entero(ajustes.duration, 10), resolution: ajustes.resolution || "720p", audio: si(ajustes.sonido) };
    return inicio.length
      ? { model: "vidu-q4/image-to-video", input: { ...comun, image_url: inicio[0] } }
      : { model: "vidu-q4/reference-to-video", input: { ...comun, reference_image_urls: refs.slice(0, 15), aspect_ratio: ajustes.aspectRatio || "9:16" } };
  },
});

/** Flux 2 (Pro o Flex): texto a imagen, o imagen a imagen con las referencias. */
function flux2(variante, { prompt, ajustes, refs }) {
  const input = { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "2K" };
  return refs.length
    ? { model: `flux-2/${variante}-image-to-image`, input: { ...input, input_urls: refs.slice(0, 8) } }
    : { model: `flux-2/${variante}-text-to-image`, input };
}

/** La imagen de Wan 2.7 (normal o Pro): las referencias van en `input_urls`, sin marca de agua. */
function wanImagen(model, { prompt, ajustes, refs }) {
  return {
    model,
    input: { prompt, aspect_ratio: ajustes.aspectRatio || "3:4", resolution: ajustes.imageSize || "2K", n: 1, watermark: false, ...(refs.length ? { input_urls: refs.slice(0, 9) } : {}) },
  };
}

/** Wan 3.0 (normal o Prime): todo en un mismo pedido, cada cosa en su campo. */
function wan3(model, { prompt, ajustes, refs, inicio, fin, videos }) {
  return {
    model,
    input: {
      prompt, resolution: ajustes.resolution || "1080P", aspect_ratio: ajustes.aspectRatio || "9:16", duration: entero(ajustes.duration, 10), audio: si(ajustes.sonido),
      ...(inicio.length ? { first_frame_url: inicio[0] } : {}), ...(fin.length ? { last_frame_url: fin[0] } : {}),
      ...(refs.length ? { reference_image_urls: refs.slice(0, 10) } : {}), ...(videos.length ? { reference_video_urls: videos.slice(0, 5) } : {}),
    },
  };
}

function seedance(model, maxRefs, maxVideos, { prompt, ajustes, refs, inicio, fin, videos }) {
  return {
    model,
    input: {
      prompt, generate_audio: si(ajustes.sonido), resolution: ajustes.resolution || "720p", aspect_ratio: ajustes.aspectRatio || "9:16",
      duration: entero(ajustes.duration, 10),
      // Sólo Seedance 2.5 tiene `output_format` (la documentación de 2.0, Fast y Mini no lo nombra).
      ...(model === "bytedance/seedance-2-5" ? { output_format: "mp4" } : {}),
      ...(inicio.length ? { first_frame_url: inicio[0] } : {}), ...(fin.length ? { last_frame_url: fin[0] } : {}),
      ...(refs.length ? { reference_image_urls: refs.slice(0, maxRefs) } : {}),
      ...(videos.length ? { reference_video_urls: videos.slice(0, maxVideos) } : {}),
    },
  };
}

function veo(nivel, { prompt, ajustes, refs, inicio, fin }) {
  const input = { prompt, model: nivel, aspect_ratio: ajustes.aspectRatio || "9:16", resolution: ajustes.resolution || "720p", duration: entero(ajustes.duration, 8) };
  // Con referencias, Veo sólo hace 8 s (y sólo en Fast): se fija aquí; `validarKie` ya lo dijo al pedir.
  if (refs.length) return { model: "veo-3-1", input: { ...input, generation_type: "REFERENCE_2_VIDEO", image_urls: refs.slice(0, 3), duration: 8 } };
  if (inicio.length) return { model: "veo-3-1", input: { ...input, generation_type: "FIRST_AND_LAST_FRAMES_2_VIDEO", image_urls: [inicio[0], ...fin.slice(0, 1)] } };
  return { model: "veo-3-1", input: { ...input, generation_type: "TEXT_2_VIDEO" } };
}

/**
 * La VOZ de la locución (ElevenLabs por Kie; src/lib/voces.js): v3 por diálogo con la voz por su id de ElevenLabs (el
 * ejemplo de su documentación) y v2 con `timestamps`, por si devuelve los tiempos de cada palabra. `ajustes.voz` es lo
 * que se manda como voz (lo decide worker/lib/estudio/locucion.js). Va aparte de MODELOS_KIE: no son modelos del
 * catálogo de imagen y video.
 */
export const MODELOS_VOZ_KIE = Object.freeze({
  "elevenlabs-v3-kie": ({ prompt, ajustes }) => ({
    model: "elevenlabs/text-to-dialogue-v3",
    // `language_code: "es"`: con «auto» (su valor por defecto) una voz de acento inglés lee el español como extranjera.
    // v2 NO lo lleva: según Kie, sólo lo admiten Turbo y Flash.
    input: {
      dialogue: [{ text: prompt, voice: String(ajustes.voz ?? "") }], stability: Number(ajustes.estabilidad ?? 0.5),
      language_code: "es",
    },
  }),
  "elevenlabs-v2-kie": ({ prompt, ajustes }) => ({
    model: "elevenlabs/text-to-speech-multilingual-v2",
    input: {
      text: prompt, voice: String(ajustes.voz ?? ""), stability: Number(ajustes.estabilidad ?? 0.5),
      similarity_boost: 0.75, style: 0, speed: 1, timestamps: true,
    },
  }),
});

/**
 * La MÚSICA de Suno (src/lib/musica.js; docs/kie/suno.md): todo va por `createTask` con `model: "ai-music-api/generate"`
 * y el modelo de Suno dentro de `input`. `ajustes.pedido` es el pedido ya limpio (`limpiarPedidoMusica`).
 */
const suno = ({ ajustes }) => cuerpoSuno(ajustes.pedido ?? {});
export const MODELOS_MUSICA_KIE = Object.freeze({ "suno-v6-kie": suno, "suno-v6-mini-kie": suno, "suno-v6-wild-kie": suno });

/** El pedido a Kie: { model, input } para ese modelo, o lanza si no lo conoce. Pura. */
export function pedidoKie(modelo, { prompt, ajustes = {}, refs = [], inicio = [], fin = [], videos = [], audios = [] }) {
  const armar = MODELOS_KIE[modelo.id] ?? MODELOS_VOZ_KIE[modelo.id] ?? MODELOS_MUSICA_KIE[modelo.id];
  if (!armar) throw new ErrorMotor(`El Estudio no sabe pedir «${modelo.nombre}» a Kie.ai.`, 500);
  return armar({ prompt, ajustes, refs, inicio, fin, videos, audios });
}

/** Lo que Kie no admite se dice AL PEDIR (motor.validar): → motivo | null. Pura. */
export function validarKie(modelo, pedido = {}) {
  const m = pedido.medios ?? {};
  const n = (rol) => (m[rol] ?? []).length;
  if (modelo.id === "gemini-omni-kie" && n("start") && (n("reference") || n("video"))) {
    return "Gemini Omni no mezcla la imagen inicial con referencias o video: usa una cosa o la otra.";
  }
  if (modelo.id === "gemini-omni-kie" && n("video") && n("reference") > 5) return "Con un video, Gemini Omni admite hasta 5 imágenes de referencia.";
  if (modelo.id === "gemini-omni-kie" && n("start") && pedido.ajustes?.voz) return "Con imagen inicial, Gemini Omni no admite una voz escogida: quita la voz o usa los fotogramas como referencias.";
  if (modelo.id === "gemini-omni-1-2-kie" && n("start") && (n("reference") || n("video"))) {
    return "Gemini Omni 1.2 no mezcla la imagen inicial con referencias o video: usa una cosa o la otra.";
  }
  if (modelo.id === "gemini-omni-1-2-kie" && n("video") && n("reference") > 5) return "Con un video, Gemini Omni 1.2 admite hasta 5 imágenes de referencia.";
  if (modelo.id === "veo-3-1-fast-kie" && n("reference") && n("start")) return "Veo 3.1 no mezcla referencias con imagen inicial: usa una cosa o la otra.";
  if (modelo.id === "kling-3-omni-kie" && n("start") && (n("reference") || n("video"))) return "Kling 3.0 Omni no mezcla la imagen inicial con referencias o video.";
  if (modelo.id === "gemini-omni-video-kie" && n("video") && n("reference") > 5) return "Con un video, Gemini Omni admite hasta 5 imágenes de referencia.";
  if (modelo.id === "minimax-h3-kie" && n("start") && (n("reference") || n("video"))) return "MiniMax H3 no mezcla la imagen inicial con referencias o video: usa una cosa o la otra.";
  if (modelo.id === "happyhorse-1-1-kie" && n("start") && n("reference")) return "HappyHorse no mezcla la imagen inicial con referencias: usa una cosa o la otra.";
  if (modelo.id === "vidu-q4-kie" && n("start") && n("reference")) return "Vidu Q4 no mezcla la imagen inicial con referencias: usa una cosa o la otra.";
  if (modelo.id === "kling-2-6-movimiento-kie" && n("start") + n("reference") > 1) return "Para copiar el movimiento va UNA foto de la persona (como referencia o como imagen inicial).";
  return null;
}

/** El rechazo de Kie en palabras, por su `code` (o por el estado HTTP si no lo trae). Pura. */
export function errorDeKie(codigo, mensaje = "") {
  const d = mensaje ? `: ${String(mensaje).slice(0, 200)}` : "";
  if (codigo === 401) return new ErrorMotor("Kie.ai no aceptó la llave del servidor (KIE_API_KEY).", 502);
  if (codigo === 402) return Object.assign(new ErrorMotor(`Kie.ai no tiene créditos suficientes en la cuenta${d}. Recárgala en kie.ai.`, 502), { sinSaldo: true });
  if (codigo === 404) return new ErrorMotor(`Kie.ai no encontró eso${d}.`, 502);
  if (codigo === 422) return new ErrorMotor(`Kie.ai rechazó el pedido${d || " (datos no válidos)"}.`, 502);
  // 408 y 501 son de la TAREA (sin resultado en 10 minutos; la generación falló): repetir la consulta no los arregla.
  if (codigo === 408) return new ErrorMotor(`Kie.ai no tuvo resultado en 10 minutos${d}. Suele ser de su lado: vuelve a intentarlo más tarde.`, 502);
  if (codigo === 501) return new ErrorMotor(`Kie.ai no pudo generarlo${d}.`, 502);
  if (codigo === 429) return new ErrorMotor("Kie.ai está saturado. Inténtalo en unos segundos.", 429, { reintentable: true });
  if (codigo === 455) return new ErrorMotor("Kie.ai está en mantenimiento. Inténtalo más tarde.", 503, { reintentable: true });
  return new ErrorMotor(`Kie.ai devolvió un error (${codigo})${d || "."}`, 502, { reintentable: codigo >= 500 });
}

/** El sobre de Kie: `data` si `code` es 200 (o no viene y el HTTP fue bien); si no, lanza con su motivo. */
export function datosDe(j, estadoHttp = 200) {
  const codigo = Number(j?.code ?? estadoHttp);
  if (codigo !== 200 || estadoHttp >= 400) throw errorDeKie(codigo !== 200 ? codigo : estadoHttp, j?.msg ?? j?.message ?? "");
  return j?.data ?? {};
}

/** Toda llamada a Kie pasa por aquí: su salud se apunta (Ajustes → Salud; un 402 avisa del saldo, worker/lib/salud.js). */
const llamar = (env, url, opciones = {}) => seguido("kie", () => llamarKie(env, url, opciones));

async function llamarKie(env, url, opciones = {}) {
  let res;
  try {
    res = await fetch(url, { ...opciones, headers: { Authorization: `Bearer ${env.KIE_API_KEY}`, ...(opciones.headers ?? {}) }, signal: AbortSignal.timeout(PLAZO_MS) });
  } catch {
    throw new ErrorMotor("No se pudo contactar con Kie.ai", 502, { reintentable: true });
  }
  const texto = await res.text().catch(() => "");
  let j = null;
  try { j = JSON.parse(texto); } catch { /* no es JSON */ }
  if (!j) throw errorDeKie(res.ok ? 502 : res.status, texto.slice(0, 160));
  return datosDe(j, res.status);
}

const EXTENSION = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm" };

/** Sube una imagen o un video de apoyo al almacén de Kie y devuelve su dirección. */
async function subir(env, f, i) {
  const form = new FormData();
  const video = String(f.mime).startsWith("video/");
  const nombre = `estudio-${Date.now().toString(36)}-${i}.${EXTENSION[f.mime] ?? (video ? "mp4" : "png")}`;
  form.set("file", new Blob([f.bytes], { type: f.mime }), nombre);
  form.set("uploadPath", video ? "videos/estudio" : "images/estudio");
  form.set("fileName", nombre);
  const d = await llamar(env, `${SUBIDAS(env)}/api/file-stream-upload`, { method: "POST", body: form });
  const url = d?.downloadUrl ?? d?.fileUrl ?? d?.url;
  if (!/^https:\/\//.test(String(url ?? ""))) throw new ErrorMotor(`Kie.ai no devolvió la dirección ${video ? "del video" : "de la imagen"} de referencia subida.`, 502, { reintentable: true });
  return url;
}

/**
 * El SALDO de la cuenta de la llave del servidor, en créditos (`GET /api/v1/chat/credit`, que no gasta): lo mira el plan
 * de un reel antes de pedir nada caro. Sin llave, o si Kie no contesta, null (no se comprueba nada).
 */
export async function saldoKie(env) {
  if (!env?.KIE_API_KEY) return null;
  try {
    const d = await llamar(env, `${BASE(env)}/api/v1/chat/credit`);
    const n = Number(d !== null && typeof d === "object" ? d.credits ?? d.credit ?? d.balance : d);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch { return null; }
}

/** «Saldo: 120 créditos (≈ 0,60 $) en la cuenta de la llave KIE_API_KEY (termina en abcd).» (o lo que se sepa). */
export async function textoDeSaldo(env, saldo) {
  const n = saldo === undefined ? await saldoKie(env) : saldo;
  const llave = String(env?.KIE_API_KEY ?? "");
  const cuenta = `la cuenta de la llave KIE_API_KEY del servidor${llave.length >= 8 ? ` (termina en ${llave.slice(-4)})` : ""}`;
  return n === null ? `No se pudo leer el saldo de ${cuenta}.` : `Saldo: ${n} créditos (≈ ${(n * USD_POR_CREDITO).toFixed(2)} $) en ${cuenta}.`;
}

/** Las direcciones del resultado: `resultJson` es un texto JSON con `resultUrls` (o ya un objeto). Pura. */
export function urlsDelResultado(data = {}) {
  let r = data?.resultJson ?? data?.result ?? null;
  if (typeof r === "string") {
    try { r = JSON.parse(r); } catch { r = null; }
  }
  const lista = r?.resultUrls ?? r?.result_urls ?? data?.resultUrls ?? [];
  return (Array.isArray(lista) ? lista : [lista]).map(String).filter((u) => /^https:\/\//.test(u));
}

/** Los Omni que admiten una voz escogida (se registra y va en `audio_ids`). */
const OMNI_CON_VOZ = new Set(["gemini-omni-kie", "gemini-omni-video-kie"]);

const NOTAS = { waiting: "En espera en Kie.ai", queuing: "En cola en Kie.ai", generating: "Generando en Kie.ai…" };

/** Registra una voz fija de Omni (`gemini-omni-audio`, gratis) → su `audioId` para `audio_ids`. */
export async function registrarVoz(env, voz) {
  const d = await llamar(env, `${BASE(env)}/api/v1/omni/audio/create`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio_id: String(voz), name: `Voz ${voz}` }),
  });
  const id = d?.audioId ?? d?.audio_id;
  if (!id) throw new ErrorMotor("Kie.ai no devolvió el id de la voz de la locución.", 502);
  return String(id);
}

export const MOTOR_KIE = {
  nombre: "Kie.ai",
  llave: "KIE_API_KEY",
  activo: (env) => Boolean(env?.KIE_API_KEY),
  validar: validarKie,

  async enviar(env, { modelo, prompt, ajustes, medios = {} }) {
    let i = 0;
    const subirTodas = async (lista = []) => {
      const urls = [];
      for (const f of lista) urls.push(await subir(env, f, i++));
      return urls;
    };
    // En los modelos de imagen la imagen inicial (si la hubiera) va como una referencia más.
    const esVideo = modelo.tipo === "video";
    const refs = await subirTodas(esVideo ? medios.reference : [...(medios.reference ?? []), ...(medios.start ?? [])]);
    const inicio = esVideo ? await subirTodas(medios.start) : [];
    const fin = esVideo ? await subirTodas(medios.end) : [];
    const videos = esVideo ? await subirTodas(medios.video) : [];
    // La voz de la locución de Omni: se REGISTRA (gratis, en el acto) y su id va en `audio_ids`.
    const audios = OMNI_CON_VOZ.has(modelo.id) && ajustes?.voz && !inicio.length ? [await registrarVoz(env, ajustes.voz)] : [];
    const cuerpo = pedidoKie(modelo, { prompt, ajustes, refs, inicio, fin, videos, audios });
    let d;
    try {
      d = await llamar(env, `${BASE(env)}/api/v1/jobs/createTask`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
      });
    } catch (e) {
      // Sin saldo: el error dice el saldo de VERDAD y de qué cuenta es la llave (puede no ser la que se recargó).
      if (e?.sinSaldo) e.message = `${e.message} ${await textoDeSaldo(env)}`;
      throw e;
    }
    const id = d?.taskId ?? d?.task_id;
    if (!id) throw new ErrorMotor("Kie.ai no devolvió el número de la tarea.", 502);
    return { id: String(id), cada: esVideo ? 10_000 : modelo.musica ? 20_000 : modelo.tipo === "audio" ? 3000 : 4000 };
  },

  async sondear(env, { modelo, item }) {
    let d;
    try {
      d = await llamar(env, `${BASE(env)}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(item?.id ?? "")}`);
    } catch (e) {
      // Un 4xx al mirar no se reintenta: la tarea no existe o la llave dejó de valer.
      if (e instanceof ErrorMotor && !e.reintentable) return { estado: "fallido", error: e.message };
      throw e;
    }
    const esVideo = modelo.tipo === "video";
    const estado = String(d?.state ?? "").toLowerCase();
    if (estado === "fail" || estado === "failed") {
      return { estado: "fallido", error: `${modelo.nombre}: Kie.ai no pudo hacerlo${d?.failMsg ? ` (${String(d.failMsg).slice(0, 180)})` : ""}.` };
    }
    if (estado !== "success") return { estado: "pendiente", nota: NOTAS[estado] ?? "Kie.ai lo está preparando…", cada: esVideo ? 10_000 : modelo.musica ? 6000 : 4000 };
    // La música de Suno: las pistas (normalmente dos) van en `response.data[]`, no en `resultUrls`.
    if (modelo.musica) {
      const pistas = pistasDeSuno(d);
      if (!pistas.length) return { estado: "fallido", error: `${modelo.nombre}: Kie.ai terminó sin ninguna pista.` };
      return { estado: "listo", url: pistas[0].url, pistas, resultado: d };
    }
    const [url] = urlsDelResultado(d);
    const nada = esVideo ? "ningún video" : modelo.tipo === "audio" ? "ningún audio" : "ninguna imagen";
    if (!url) return { estado: "fallido", error: `${modelo.nombre}: Kie.ai terminó sin ${nada}.` };
    // Un audio devuelve también lo que vino con él: puede traer los tiempos de cada palabra.
    return { estado: "listo", url, ...(modelo.tipo === "audio" ? { resultado: d } : {}) };
  },
};
