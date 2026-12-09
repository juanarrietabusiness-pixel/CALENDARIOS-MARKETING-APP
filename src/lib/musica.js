// ============================================================
// La MÚSICA de fondo generada con SUNO por Kie.ai (puro: lo leen el Worker, la cola del Estudio y la pantalla)
//
// La forma sale de la documentación de Kie (docs/kie/suno.md, el extracto que entregó la agencia el 4-11-2026), NO de
// probarla. Todo Suno va por el MISMO `POST /api/v1/jobs/createTask` con `model: "ai-music-api/<operación>"`; aquí
// sólo se usa `generate`, en MODO PERSONALIZADO (`custom_mode: true`), que es el único que admite la duración y el
// título. En ese modo `prompt` se canta TAL CUAL como letra: por eso la descripción de la música va en `style` y la
// letra (sólo si no es instrumental) en `lyrics`.
//
// Cada pedido devuelve normalmente DOS versiones: las dos se guardan en la galería del cliente y la primera queda
// puesta en el video (la otra se escoge en «Sonido»). Los archivos de Kie caducan a los 14 días: se bajan a R2 al
// entregarlos.
//
// EL COSTO: la documentación no lo dice. Se cotiza un estimado (`CREDITOS_SUNO`) y, al entregarla, se apunta lo que
// Kie dice que cobró (`creditsConsumed`) si lo trae. Se confirma SIEMPRE, como la voz.
//
// EL SEGUNDO PROVEEDOR: ELEVENLABS MUSIC, con la MISMA llave de las voces (`ELEVENLABS_API_KEY`). Kie se cayó el
// 8-12-2026 (530 / Cloudflare 1016 durante horas) y no había música. `proveedor`: «suno» (por defecto), «elevenlabs» o
// «auto» (Suno, y si Kie falla o tarda más de 10 minutos, ElevenLabs con lo mismo). Según su documentación (leída el
// 9-12-2026): `POST /v1/music` con { prompt, music_length_ms (3000–600000), model_id (music_v1 | music_v2 | music_v2_5),
// force_instrumental } devuelve el AUDIO en el acto; cuesta 0,15 $ por minuto (unos 900 créditos del plan por minuto) y
// como mucho 5 minutos. Una llamada es UNA versión: se piden dos, como Suno.
// ============================================================

import { USD_POR_CREDITO } from "./voces.js";

/** Los modelos de Suno que NO están descontinuados (V4–V5.5 lo están). `id` es el del trabajo del Estudio. */
export const MODELOS_MUSICA = Object.freeze({
  v6: { id: "suno-v6-kie", suno: "V6", clave: "v6", nombre: "Suno V6", nota: "La más expresiva, voces naturales" },
  mini: { id: "suno-v6-mini-kie", suno: "V6_MINI", clave: "mini", nombre: "Suno V6 Mini", nota: "Más ligera y rápida" },
  wild: { id: "suno-v6-wild-kie", suno: "V6_WILD", clave: "wild", nombre: "Suno V6 Wild", nota: "Más audaz y experimental" },
});
export const MODELO_MUSICA_POR_DEFECTO = "v6";

/** El modelo de la galería de una música generada (`musicasDe` reconoce todo lo que empieza por «musica»). */
export const MODELO_MUSICA_GENERADA = "musica-suno";

/** Quién hace la música: Suno por Kie, ElevenLabs Music (la llave de las voces) o Suno con ElevenLabs de respaldo. */
export const PROVEEDORES_MUSICA = Object.freeze(["suno", "elevenlabs", "auto"]);
export const PROVEEDOR_MUSICA_POR_DEFECTO = "suno";

/** ElevenLabs Music como modelo del Estudio (un solo id: el `model_id` lo escoge el servidor, del más nuevo al más viejo). */
export const MODELO_MUSICA_ELEVENLABS = Object.freeze({ id: "elevenlabs-musica", clave: "elevenlabs", nombre: "ElevenLabs Music" });
/** Del más nuevo al más viejo: music_v1 se retira el 31-1-2027 según su documentación. */
export const MODELOS_ELEVENLABS_MUSICA = Object.freeze(["music_v2_5", "music_v2", "music_v1"]);
/** El modelo de la galería de una música de ElevenLabs (empieza por «musica»: la lista `musicasDe`). */
export const MODELO_MUSICA_ELEVENLABS_GALERIA = "musica-elevenlabs";
/** Lo que cobra ElevenLabs por minuto de música por API (su página de precios, 9-12-2026). */
export const USD_MINUTO_ELEVENLABS = 0.15;
/** Créditos del plan por minuto («about 900 per minute», varía por plan): sólo para decirlo. */
export const CREDITOS_MINUTO_ELEVENLABS = 900;
/** ElevenLabs hace como mucho 5 minutos por pista. */
export const MAX_SEGUNDOS_ELEVENLABS = 300;
/** Versiones que se piden a ElevenLabs (dos llamadas): las mismas que da Suno. */
export const VERSIONES_ELEVENLABS = 2;
/** En «auto», lo que se espera a Kie sin resultado antes de pasar a ElevenLabs. */
export const ESPERA_KIE_AUTO_MS = 10 * 60_000;

/** El proveedor pedido, limpio (lo que no es de la lista, el de por defecto). Pura. */
export const proveedorDeMusica = (p) => (PROVEEDORES_MUSICA.includes(p) ? p : PROVEEDOR_MUSICA_POR_DEFECTO);

/** Lo que se puede pedir (s) y los topes de texto de V6. */
export const DURACION_MUSICA = Object.freeze({ min: 10, max: 360, porDefecto: 30 });
export const TOPES_MUSICA = Object.freeze({ estilo: 1000, letra: 5000, titulo: 80, evitar: 200 });

/**
 * Créditos de Kie por pedido (las dos versiones juntas), ESTIMADO: la documentación no da el precio. Se rotula
 * «aproximado» y, al entregar, se apunta lo que Kie diga que cobró.
 */
export const CREDITOS_SUNO = 12;

/** Lo que se le dice a Suno que evite en una instrumental (en modo personalizado `instrumental` no siempre basta). */
const SIN_VOZ = "vocals, singing, voice, lyrics, spoken word";

const limpio = (s, tope) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, tope);

/** El modelo por su clave («v6») o por su id del Estudio. */
export const modeloDeMusica = (valor) =>
  (valor ? MODELOS_MUSICA[valor] ?? Object.values(MODELOS_MUSICA).find((m) => m.id === valor) : null) ?? null;

/**
 * El modelo como lo ve la cola del Estudio (worker/lib/estudio/trabajos.js): Kie, tipo «audio», por la cola, con
 * `musica: true` para que la entregue su propio módulo. Pura.
 */
export function modeloDelEstudio(id) {
  if (id === MODELO_MUSICA_ELEVENLABS.id) {
    return { ...MODELO_MUSICA_ELEVENLABS, motor: "elevenlabs", tipo: "audio", musica: true, cola: true, costo: 0.001, estimado: true };
  }
  const m = Object.values(MODELOS_MUSICA).find((x) => x.id === id);
  return m ? { id, clave: m.clave, suno: m.suno, nombre: m.nombre, motor: "kie", tipo: "audio", musica: true, cola: true, costo: 0.001, estimado: true } : null;
}

/** El costo cotizado de un pedido (dos versiones). → { creditos, usd, unidad }. Pura. */
export function costoDeMusica() {
  return { creditos: CREDITOS_SUNO, usd: Math.ceil(CREDITOS_SUNO * USD_POR_CREDITO * 1000) / 1000, unidad: "créditos de Kie" };
}

/** Lo que cuesta una versión de ElevenLabs de esa duración (s), en dólares. Pura. */
export const costoVersionElevenLabs = (segundos) => Math.ceil((Math.max(0, Number(segundos) || 0) / 60) * USD_MINUTO_ELEVENLABS * 1000) / 1000;

/** El costo cotizado con ElevenLabs (las dos versiones). → { usd, creditos (aprox. del plan), unidad, versiones }. Pura. */
export function costoDeMusicaElevenLabs(segundos, versiones = VERSIONES_ELEVENLABS) {
  const minutos = (Math.max(0, Number(segundos) || 0) / 60) * versiones;
  return {
    usd: Math.ceil(costoVersionElevenLabs(segundos) * versiones * 1000) / 1000,
    creditos: Math.ceil(minutos * CREDITOS_MINUTO_ELEVENLABS), unidad: "créditos de ElevenLabs (aprox., según el plan)", versiones,
  };
}

/**
 * El cuerpo de `POST /v1/music` (sin `model_id`, que lo prueba el servidor): el estilo como `prompt`, lo que se evita
 * dicho en él, la duración en ms (3000–300000) e instrumental forzado si lo es. Con voz y letra, la letra va en el
 * prompt (el modo de prompt no tiene campo de letra). Pura.
 */
export function cuerpoElevenLabs(pedido) {
  const instrumental = pedido.instrumental !== false;
  const partes = [String(pedido.estilo ?? "").trim()];
  if (pedido.evitar) partes.push(`Avoid: ${pedido.evitar}.`);
  if (instrumental) partes.push("Instrumental only, no vocals.");
  else if (pedido.letra) partes.push(`Lyrics:\n${pedido.letra}`);
  const segundos = Math.max(3, Math.min(MAX_SEGUNDOS_ELEVENLABS, Math.round(Number(pedido.duracion) || DURACION_MUSICA.porDefecto)));
  return {
    prompt: partes.filter(Boolean).join(" ").slice(0, 4000),
    music_length_ms: segundos * 1000,
    ...(instrumental ? { force_instrumental: true } : {}),
  };
}

/** Lo que Kie dice que cobró (`creditsConsumed`), en dólares; null si no lo trae. Pura. */
export function costoCobrado(data) {
  const c = Number(data?.creditsConsumed ?? data?.credits_consumed);
  return Number.isFinite(c) && c > 0 ? Math.ceil(c * USD_POR_CREDITO * 1000) / 1000 : null;
}

/**
 * El pedido limpio: estilo (qué música: género, instrumentos, ánimo, tempo), letra (sólo si no es instrumental),
 * instrumental (por defecto sí), duración (10–360 s), título, lo que hay que evitar y el modelo. → { pedido } o
 * { error } con lo que falta. Pura.
 */
export function limpiarPedidoMusica(p = {}) {
  const proveedor = proveedorDeMusica(p.proveedor);
  const instrumental = p.instrumental !== false;
  const estilo = limpio(p.estilo, TOPES_MUSICA.estilo);
  const letra = instrumental ? "" : String(p.letra ?? "").trim().slice(0, TOPES_MUSICA.letra);
  const m = modeloDeMusica(p.modelo || MODELO_MUSICA_POR_DEFECTO);
  if (!m) return { error: "Ese modelo de música no existe: v6, mini o wild." };
  if (!estilo) return { error: "Di qué música quieres: el género, los instrumentos, el ánimo y el tempo (p. ej. «acústica alegre con ukelele, 100 bpm»)." };
  if (!instrumental && !letra) return { error: "Con voz cantada, escribe la letra (o pídela instrumental)." };
  const d = Number(p.duracion);
  if (p.duracion !== undefined && p.duracion !== null && p.duracion !== "" && !Number.isFinite(d)) return { error: "La duración es un número de segundos." };
  // ElevenLabs hace como mucho 5 minutos: con él (o de respaldo) no se pide más.
  const max = proveedor === "suno" ? DURACION_MUSICA.max : MAX_SEGUNDOS_ELEVENLABS;
  const duracion = Math.round(Math.max(DURACION_MUSICA.min, Math.min(max, Number.isFinite(d) && d > 0 ? d : DURACION_MUSICA.porDefecto)));
  const titulo = limpio(p.titulo, TOPES_MUSICA.titulo) || limpio(estilo.split(/[,.;]/)[0], TOPES_MUSICA.titulo) || "Música de fondo";
  const evitar = limpio(p.evitar, TOPES_MUSICA.evitar);
  return { pedido: { modelo: m.clave, estilo, letra, instrumental, duracion, titulo, evitar, proveedor } };
}

/** La duración de la música para un video: lo que dura (redondeado hacia arriba), entre 10 y 360 s. Pura. */
export const duracionParaVideo = (segundos) =>
  Math.max(DURACION_MUSICA.min, Math.min(DURACION_MUSICA.max, Math.ceil(Number(segundos) || DURACION_MUSICA.porDefecto)));

/**
 * El cuerpo de `createTask` (sin `callBackUrl`: lo sigue la cola preguntando). Modo personalizado: título obligatorio y
 * el estilo; la letra en `lyrics`; en una instrumental, ni letra ni `prompt` y las voces en `negative_tags`. Pura.
 */
export function cuerpoSuno(pedido) {
  const m = modeloDeMusica(pedido.modelo) ?? MODELOS_MUSICA[MODELO_MUSICA_POR_DEFECTO];
  // Las voces van PRIMERO: con un «evitar» largo (el del director musical y el de la marca) se cortaría lo de detrás, y
  // en una instrumental lo que no puede caerse es «sin voces».
  const evitar = [pedido.instrumental ? SIN_VOZ : "", pedido.evitar].filter(Boolean).join(", ").slice(0, TOPES_MUSICA.evitar);
  return {
    model: "ai-music-api/generate",
    input: {
      custom_mode: true,
      instrumental: pedido.instrumental !== false,
      model: m.suno,
      style: pedido.instrumental !== false ? `${pedido.estilo}. Instrumental, no vocals.`.slice(0, TOPES_MUSICA.estilo) : pedido.estilo,
      title: pedido.titulo,
      duration: pedido.duracion,
      ...(evitar ? { negative_tags: evitar } : {}),
      ...(pedido.instrumental === false && pedido.letra ? { lyrics: pedido.letra } : {}),
    },
  };
}

/** Lee un texto JSON (o devuelve el objeto tal cual). */
const json = (x) => { if (typeof x !== "string") return x ?? null; try { return JSON.parse(x); } catch { return null; } };

/**
 * Las pistas que entregó Suno, leídas con tolerancia: `data.response.data[]` (recordInfo), `resultJson` (texto JSON,
 * con `data[]` o `resultUrls`) o el sobre del callback. Sólo direcciones https. → [{ url, id, duracion, titulo, imagen }].
 * Pura.
 */
export function pistasDeSuno(data = {}) {
  const fuentes = [data?.response, json(data?.resultJson), data?.data, data];
  for (const f of fuentes) {
    const lista = Array.isArray(f?.data) ? f.data : Array.isArray(f?.sunoData) ? f.sunoData : Array.isArray(f) ? f : null;
    if (lista?.length) {
      const pistas = lista.map((p) => ({
        url: String(p?.audio_url ?? p?.audioUrl ?? p?.source_audio_url ?? ""),
        id: String(p?.id ?? p?.audio_id ?? ""),
        duracion: Number(p?.duration) || 0,
        titulo: limpio(p?.title, 80),
        imagen: String(p?.image_url ?? p?.imageUrl ?? ""),
      })).filter((p) => /^https:\/\//.test(p.url));
      if (pistas.length) return pistas;
    }
    const urls = f?.resultUrls ?? f?.result_urls;
    if (Array.isArray(urls)) {
      const pistas = urls.map(String).filter((u) => /^https:\/\//.test(u)).map((url) => ({ url, id: "", duracion: 0, titulo: "", imagen: "" }));
      if (pistas.length) return pistas;
    }
  }
  return [];
}

/**
 * El volumen de la música de un guion (0–1, 0,35 por defecto) en los dB que usa la mezcla (0 dB a 0,35; ±12). Pura.
 */
export const dbDeVolumenGuion = (v) => {
  const n = Number(v);
  if (!(n > 0)) return -12;
  return Math.max(-12, Math.min(12, Math.round(20 * Math.log10(n / 0.35))));
};
