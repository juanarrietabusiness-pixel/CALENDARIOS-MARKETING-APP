// ============================================================
// Qué modelo y cuánto razonamiento: una decisión del espacio
//
// Había tres modelos repartidos por el código —Haiku para casi todo el
// calendario, Sonnet sin razonar para las fichas, Opus 5.5 en el chat—
// y ninguno se veía desde la aplicación. Los guiones profesionales los
// escribía el modelo más pequeño sin que nadie lo hubiera decidido.
//
// Ahora hay UNA configuración, en `ajustes_espacio`, que cambia sólo el
// administrador:
//
//   · ia_modelo: «sonnet» (por defecto), «opus» o «haiku» (el barato).
//   · ia_razonamiento: «bajo», «medio», «alto» (por defecto) o «maximo».
//
// y la usan todas las llamadas de texto: chat, calendario, publicaciones
// y fichas. Las imágenes y los videos siguen en Gemini: Claude no genera
// imágenes ni ve video.
//
// «Opus» no es un id fijo: se pregunta a Anthropic qué modelos tiene la
// cuenta y se usa el Opus más reciente de la lista. Si no hay ninguno,
// o la cuenta lo rechaza al llamarlo, se vuelve a Sonnet 5 y se avisa.
//
// Y un PRESUPUESTO del mes (`presupuesto_usd`, `al_limite`): antes de
// cada llamada se suma lo gastado, y al llegar al tope se avisa, se baja
// a Sonnet en nivel Bajo o se detiene la IA, según se haya elegido. El
// saldo de Anthropic se acabó una vez sin que nadie lo viera venir.
// ============================================================

import { localDelPais } from "./pais.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { limpiarSinPreguntar } from "../../src/lib/sinPreguntar.js";
import { motorValido } from "../../src/lib/motorDeVideo.js";
import { limpiarApagadas, hayApagadas, funcionApagada, modeloApagado, textoApagada } from "../../src/lib/funcionesPlataforma.js";
import { ZONA_POR_DEFECTO, zonaOPorDefecto } from "../../src/lib/zona.js";

export const MODELO_SONNET = "claude-sonnet-5";

/**
 * El barato: la mitad que Sonnet. NO habla el mismo idioma que los
 * demás —ni razonamiento adaptativo ni `effort`, y las herramientas web
 * en su versión básica—: lo traduce `adaptarAlModelo()` en anthropic.js,
 * por donde pasa toda llamada, para que ninguna ruta tenga que saberlo.
 */
export const MODELO_HAIKU = "claude-haiku-4-5";

/** Del más reciente al más antiguo: el primero que tenga la cuenta. */
export const OPUS_PREFERIDOS = Object.freeze([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-opus-4-8",
  "claude-opus-4-7",
  "claude-opus-4-6",
]);

/**
 * Muse Spark, de Meta, por la API de Meta (api.meta.ai), que habla el
 * formato de mensajes de Anthropic: la llamada es la misma, cambia la
 * puerta (`abrirFlujo`). El «contributor» cuesta 12 veces menos a cambio
 * de que Meta pueda usar lo que se le manda para entrenar sus modelos.
 */
export const MODELO_MUSE = "muse-spark-1.3";
export const MODELO_MUSE_CONTRIBUIDOR = "muse-spark-1.2-contributor";
export const esMuse = (id) => String(id ?? "").startsWith("muse-");
/** La llave de Meta: `META_API_KEY`, o `MODEL_API_KEY`, que es como la llama su documentación. */
export const llaveMeta = (env) => env?.META_API_KEY || env?.MODEL_API_KEY || "";
/**
 * ¿No hay con qué escribir? Sin la llave de Anthropic NI la de Meta. Antes bastaba con que faltara la de Anthropic para
 * contestar «no hay clave», aunque el espacio escribiera con Muse.
 */
export const sinIADeTexto = (env) => !env?.ANTHROPIC_API_KEY && !llaveMeta(env);

export const RAZONAMIENTOS = Object.freeze({ bajo: "low", medio: "medium", alto: "high", maximo: "max" });
/** Lo que se elige para TODO (columna `ia_modelo`, con su CHECK): sólo Anthropic. */
export const MODELOS_ELEGIBLES = Object.freeze(["sonnet", "opus", "haiku"]);
/** Lo que se elige por función (`ia_modelos`, JSON): también Meta. */
export const MODELOS_POR_FUNCION = Object.freeze(["sonnet", "opus", "haiku", "muse", "muse-contribuidor"]);

/**
 * Cada llamada de texto pertenece a una de estas funciones, y cada una
 * puede llevar su modelo. Las claves de `funcion` (lo que se apunta en
 * `consumo_ia`) se reparten así; lo que no esté, va a «analisis».
 */
export const FUNCIONES_IA = Object.freeze({
  // «crítica de textos»: el revisor del motor de textos (worker/lib/estudio/lote.js), con el MISMO modelo que escribe.
  redaccion: ["calendario", "descripciones", "publicación", "ideas de anuncios", "ideas del estudio", "lote del mes", "estrategia del mes", "kit de WhatsApp", "crítica de textos"],
  guiones: ["guiones", "guion de video", "fórmula UGC", "voz UGC", "director comercial", "director musical"],
  lectura: ["lectura de contenido"],
  // El director de arte (las fichas del lote, «Producir el mes», el post, los carruseles) diseña con el MISMO modelo que
  // el director del chat: con modelos distintos el chat daba un 8 y el lote menos.
  // «planificador del mes»: el que mira el mes entero antes de que el motor escriba (lib/motorTextos.js), con el modelo del chat.
  asistente: ["asistente", "resumen del chat", "título de conversación", "director de arte", "planificador del mes"],
  prompts: ["prompt de imagen"],
  analisis: ["informe", "auditoria", "cerebro", "ADN de marca", "kit de marca", "kit desde imágenes", "revisión de marca", "control de calidad", "sistema de diseño", "aprendizaje visual", "estudio de mercado", "catálogo", "referencia de competencia", "revisión de textos", "estratega de campañas", "diagnóstico de campañas", "informe de anuncios", "saber del rubro", "lo que funciona en la competencia", "revisión de video", "piezas juntas", "clasificar lo mejor", "palabras del rubro", "vigencia de historias", "números del negocio", "voz del cliente", "lenguaje del cliente",
    // El video: el desglose toma por toma de un video y si cada fotograma del storyboard está listo para animarse.
    "desglose de video", "fotograma listo para animar",
    // El cuadro persona × mensaje (Anuncios → Crear): a quién le habla cada anuncio sin asignar (worker/lib/cuadroPersonas.js).
    "cuadro de personas"],
});
/** Lo que escribe Muse Spark Contributor por defecto en cuanto hay llave de Meta (decisión de la agencia). */
export const MUSE_POR_DEFECTO_EN = Object.freeze(["redaccion", "guiones"]);
/** Qué motor hace las imágenes de la aplicación (adaptar a 4:5, /api/generar-imagen): «auto» es Meta si hay llave. */
export const MOTORES_IMAGEN = Object.freeze(["auto", "gemini", "meta"]);
/**
 * Quién VE los videos (el análisis del asistente y las referencias de la competencia): Gemini con la llave de siempre,
 * Gemini con una llave del nivel GRATUITO (`GOOGLE_AI_KEY_GRATIS`: no se cobra, pero Google puede usar lo que se le
 * manda para mejorar sus productos y tiene topes por minuto y por día) o Meta (Muse Spark), que no recibe el video: ve
 * fotogramas que saca el navegador, sin el audio.
 */
export const MOTORES_VIDEO = Object.freeze(["gemini", "gemini-gratis", "meta"]);
export const huecoDe = (funcion) =>
  Object.keys(FUNCIONES_IA).find((h) => FUNCIONES_IA[h].includes(String(funcion ?? ""))) ?? "analisis";
export const ACCIONES_LIMITE = Object.freeze(["avisar", "bajar", "detener"]);
export const POR_DEFECTO = Object.freeze({
  ia_modelo: "sonnet",
  ia_razonamiento: "alto",
  ia_razonamiento_chat: null,
  ia_modelos: {},
  presupuesto_usd: 30,
  al_limite: "avisar",
  // «Crear imágenes sin preguntar»: el tope por pedido en US$; 0 = apagado (src/lib/sinPreguntar.js, 0074).
  sin_preguntar_usd: 0,
  // El motor de los videos del Estudio: null = el recomendado; un id = uno para todo (src/lib/motorDeVideo.js, 0106).
  motor_video: null,
});

/**
 * Lo que el razonamiento necesita ADEMÁS del texto pedido. El
 * razonamiento se paga del mismo max_tokens que la respuesta: sin este
 * margen, una ficha con presupuesto justo volvía con stop_reason
 * «max_tokens» y ni una línea de texto.
 */
export const MARGEN_RAZONAMIENTO = Object.freeze({ low: 4_000, medium: 8_000, high: 16_000, max: 32_000 });

/** US$ por millón de tokens. La caché se lee a 0,1× y se escribe a 1,25×. */
export const PRECIOS = Object.freeze({
  "claude-sonnet-5": { entrada: 2, salida: 10 },
  "claude-haiku-4-5": { entrada: 1, salida: 5 },
  "claude-opus-5-5": { entrada: 4, salida: 20 },
  "claude-opus-5": { entrada: 5, salida: 25 },
  "claude-opus-4-8": { entrada: 5, salida: 25 },
  "claude-opus-4-7": { entrada: 5, salida: 25 },
  "claude-opus-4-6": { entrada: 5, salida: 25 },
  "muse-spark-1.3": { entrada: 1.25, salida: 4.25 },
  "muse-spark-1.2-contributor": { entrada: 0.1, salida: 0.2 },
});

/** La búsqueda web se cobra aparte del texto: US$10 por cada 1.000. */
export const PRECIO_BUSQUEDA = 0.01;

/**
 * Gemini, US$ por millón de tokens. La imagen generada sale como tokens
 * de salida a 30 $/M (unos 1.290 por imagen, ≈ 0,039 $).
 */
export const PRECIOS_GEMINI = Object.freeze({
  "gemini-2.5-flash": { entrada: 0.3, salida: 2.5 },
  "gemini-2.5-flash-image": { entrada: 0.3, salida: 30 },
  // Texto a voz (la muestra de las voces del kit): el audio sale caro por token, pero la muestra dura segundos.
  "gemini-2.5-flash-preview-tts": { entrada: 0.5, salida: 10 },
  "gemini-2.5-flash-tts": { entrada: 0.5, salida: 10 },
  "gemini-2.5-pro-preview-tts": { entrada: 1, salida: 20 },
});

export function etiquetaModelo(id) {
  if (!id) return "";
  // «gemini-2.5-flash-image» → «Gemini 2.5 Flash Image».
  if (id === MODELO_MUSE_CONTRIBUIDOR) return "Muse Spark 1.2 Contributor";
  if (id.startsWith("muse-spark-")) return `Muse Spark ${id.slice("muse-spark-".length)}`;
  if (id.startsWith("gemini-")) {
    return id.split("-").map((p) => (/^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1))).join(" ");
  }
  const m = /^claude-(sonnet|opus|haiku|fable)-(\d+)(?:-(\d+))?/.exec(id);
  if (!m) return id;
  const nombre = m[1][0].toUpperCase() + m[1].slice(1);
  return `${nombre} ${m[2]}${m[3] && m[3].length <= 2 ? `.${m[3]}` : ""}`;
}

/** Búsquedas web de una llamada, según el `usage` de Anthropic. */
export const busquedasDe = (uso = {}) => Number(uso?.server_tool_use?.web_search_requests ?? 0);

/** Costo en US$ de una llamada, a partir de su `usage`. Incluye las búsquedas. */
export function costoUSD(modelo, uso = {}) {
  const p = PRECIOS[modelo] ?? PRECIOS[MODELO_SONNET];
  const entrada = Number(uso.input_tokens ?? 0);
  const salida = Number(uso.output_tokens ?? 0);
  const leido = Number(uso.cache_read_input_tokens ?? 0);
  const escrito = Number(uso.cache_creation_input_tokens ?? 0);
  const tokens = (entrada * p.entrada + leido * p.entrada * 0.1 + escrito * p.entrada * 1.25 + salida * p.salida) / 1_000_000;
  return tokens + busquedasDe(uso) * PRECIO_BUSQUEDA;
}

/** Costo en US$ de una llamada a Gemini, a partir de su `usageMetadata`. */
export function costoGemini(modelo, meta = {}) {
  const p = PRECIOS_GEMINI[modelo] ?? PRECIOS_GEMINI["gemini-2.5-flash"];
  const entrada = Number(meta?.promptTokenCount ?? 0);
  const salida = Number(meta?.candidatesTokenCount ?? 0) + Number(meta?.thoughtsTokenCount ?? 0);
  return (entrada * p.entrada + salida * p.salida) / 1_000_000;
}

/** El Opus más reciente de una lista de ids, o null. Pura. */
export function elegirOpus(ids = []) {
  const hay = new Set(ids);
  return OPUS_PREFERIDOS.find((id) => hay.has(id)) ?? null;
}

/** La configuración del espacio, con los valores por defecto si no hay fila. */
export async function leerConfigIA(acceso) {
  const fila = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId }).catch(() => null);
  const modelos = limpiarModelos(fila?.ia_modelos);
  // El modelo general puede ser de Meta: va en `ia_modelos.general` (la columna `ia_modelo` tiene un CHECK que sólo
  // admite los de Anthropic y cambiarlo es reconstruir la tabla). Si está, MANDA: antes la pantalla seguía diciendo
  // «Sonnet 5» a una agencia que ya no usaba Claude.
  const modelo = modelos.general ?? (MODELOS_ELEGIBLES.includes(fila?.ia_modelo) ? fila.ia_modelo : POR_DEFECTO.ia_modelo);
  const razonamiento = fila?.ia_razonamiento in RAZONAMIENTOS ? fila.ia_razonamiento : POR_DEFECTO.ia_razonamiento;
  const presupuesto = Number(fila?.presupuesto_usd);
  const plan = await planDePlataforma(acceso);
  recordarLocal(acceso, plan, fila);
  return {
    ia_modelo: modelo,
    ia_razonamiento: razonamiento,
    ia_razonamiento_chat: fila?.ia_razonamiento_chat in RAZONAMIENTOS ? fila.ia_razonamiento_chat : null,
    ia_modelos: modelos,
    presupuesto_usd: Number.isFinite(presupuesto) && presupuesto >= 0 && fila?.presupuesto_usd != null ? presupuesto : POR_DEFECTO.presupuesto_usd,
    al_limite: ACCIONES_LIMITE.includes(fila?.al_limite) ? fila.al_limite : POR_DEFECTO.al_limite,
    sin_preguntar_usd: limpiarSinPreguntar(fila?.sin_preguntar_usd),
    motor_video: motorValido(fila?.motor_video) ? fila.motor_video : null,
    // Los créditos que puso la plataforma (0090). Sin plan (la agencia, y todo lo de antes) la clave ni aparece: lo que
    // contesta /api/ajustes a la agencia es lo mismo de siempre (tests/migracion/enrutado.test.js).
    ...(plan ? { plataforma: plan } : {}),
  };
}

// El plan se lee una vez por acceso y por minuto: leerConfigIA se llama en cada llamada de IA, y el cron tiene un tope
// de 50 consultas por invocación (regla de oro 11). Un minuto basta para que una recarga se note enseguida.
const planes = new WeakMap();

/**
 * Los créditos de IA del espacio que puso la plataforma: { credito, extra, limite } en US$, o null si no tiene plan.
 * `extra` son las recargas del mes en curso (las de otro mes ya no cuentan).
 */
export async function planDePlataforma(acceso) {
  if (!acceso?.leerUno || !acceso.ownerId) return null;
  const guardado = planes.get(acceso);
  if (guardado && guardado.hasta > Date.now()) return guardado.plan;
  const f = await acceso.leerUno("plataforma_planes", { id: acceso.ownerId });
  // Sólo una fila de plan de verdad (con su columna y su dueño): un doble de pruebas que contesta cualquier cosa no
  // pone tope.
  let plan = null;
  if (f && f.credito_usd != null && f.owner_id === acceso.ownerId) {
    const credito = Math.max(Number(f.credito_usd) || 0, 0);
    const extra = f.extra_mes === mesActual() ? Math.max(Number(f.extra_usd) || 0, 0) : 0;
    plan = { credito, extra, limite: Math.round((credito + extra) * 100) / 100, ...(Number(f.almacen_mb) > 0 ? { almacenMb: Number(f.almacen_mb) } : {}), ...(f.estado === "suspendida" ? { suspendida: true } : {}) };
    // Cuántas marcas, personas y publicaciones al mes incluye su plan (0098); sin límite, la clave no aparece.
    const limites = Object.fromEntries(["marcas", "personas", "publicaciones"].map((k) => [k, Number(f[k]) || 0]).filter(([, n]) => n > 0));
    if (Object.keys(limites).length) plan.limites = limites;
  }
  planes.set(acceso, { plan, hasta: Date.now() + 60_000 });
  return plan;
}

const apagadasPorAcceso = new WeakMap();

/**
 * Lo que la plataforma le apagó al espacio (0092): { funciones, modelos }, o null si no tiene nada apagado (la agencia,
 * y todo lo de antes). Una lectura por acceso y por minuto, como el plan.
 */
export async function apagadasDelEspacio(acceso) {
  if (!acceso?.leerUno || !acceso.ownerId) return null;
  const guardado = apagadasPorAcceso.get(acceso);
  if (guardado && guardado.hasta > Date.now()) return guardado.apagadas;
  const f = await acceso.leerUno("plataforma_funciones", { id: acceso.ownerId }).catch(() => null);
  // Sólo una fila de verdad (con su dueño): un doble de pruebas que contesta cualquier cosa no apaga nada.
  const limpias = f && f.owner_id === acceso.ownerId ? limpiarApagadas(f.apagadas, f.modelos) : null;
  const apagadas = hayApagadas(limpias) ? limpias : null;
  apagadasPorAcceso.set(acceso, { apagadas, hasta: Date.now() + 60_000 });
  return apagadas;
}

const zonaPorAcceso = new WeakMap();

/**
 * La ZONA HORARIA del espacio (0093): la suya si la puso en Ajustes, Panamá si no (la agencia, todo lo de antes). En
 * el Worker se pasa a mano a `momentoPublicacion` y a `fechaEnZona` donde importa —programar, el «hoy» de su Claude—:
 * un isolate atiende a varios espacios a la vez y no hay una zona «actual». Una lectura por acceso y por minuto.
 */
export async function zonaDe(acceso) {
  if (!acceso?.leerUno || !acceso.ownerId) return ZONA_POR_DEFECTO;
  const guardado = zonaPorAcceso.get(acceso);
  if (guardado && guardado.hasta > Date.now()) return guardado.zona;
  const f = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId }).catch(() => null);
  const zona = zonaOPorDefecto(f && f.id === acceso.ownerId ? f.zona_horaria : null);
  zonaPorAcceso.set(acceso, { zona, hasta: Date.now() + 60_000 });
  return zona;
}

/** El «hoy» de ese espacio, AAAA-MM-DD: en el Worker, `fechaEnZona()` a secas es el de Panamá. */
export const hoyDe = async (acceso, momento = new Date()) => fechaEnZona(momento, await zonaDe(acceso));

const localPorAcceso = new WeakMap();
/**
 * Lo LOCAL de una empresa (su país, worker/lib/pais.js), o null en la agencia, que no tiene plan de la plataforma. Se
 * recuerda un minuto por capa de acceso; `leerConfigIA` lo deja puesto, así una llamada de IA no hace más consultas.
 */
export async function localDe(acceso) {
  if (!acceso?.leerUno || !acceso.ownerId) return null;
  const guardado = localPorAcceso.get(acceso);
  if (guardado && guardado.hasta > Date.now()) return guardado.local;
  const plan = await planDePlataforma(acceso);
  const f = plan ? await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId }).catch(() => null) : null;
  return recordarLocal(acceso, plan, f);
}
function recordarLocal(acceso, plan, fila) {
  const local = plan ? localDelPais(fila?.pais) : null;
  if (acceso && typeof acceso === "object") localPorAcceso.set(acceso, { local, hasta: Date.now() + 60_000 });
  return local;
}

/**
 * La PUERTA de lo que la plataforma apagó: el texto con el que negarse, o null si se puede. Se llama donde se gasta
 * (crear un trabajo del Estudio, una voz, una música, un render, un encargo de video), así vale para la pantalla, el
 * MCP y el cron a la vez. `modelo` es un modelo del catálogo del Estudio.
 */
export async function puertaDeFuncion(acceso, { funcion = null, modelo = null } = {}) {
  const apagadas = await apagadasDelEspacio(acceso);
  if (!apagadas) return null;
  if (funcion && funcionApagada(apagadas, funcion)) return textoApagada(funcion);
  if (modelo && modeloApagado(apagadas, modelo)) {
    return modelo.tipo === "video" && funcionApagada(apagadas, "video") ? textoApagada("video") : textoApagada(null, { modelo: modelo.nombre ?? modelo.id });
  }
  return null;
}

/**
 * El tope de «crear imágenes sin preguntar» del espacio (0 = apagado). Una lectura: se llama sólo cuando un pedido
 * preguntaría, no en cada pedido.
 */
export async function topeSinPreguntar(acceso) {
  if (!acceso) return 0;
  return (await leerConfigIA(acceso).catch(() => POR_DEFECTO)).sin_preguntar_usd ?? 0;
}

/** `ia_modelos` como se guarda (texto JSON) → sólo funciones y modelos que existen. */
export function limpiarModelos(valor) {
  let obj = valor;
  if (typeof valor === "string") { try { obj = JSON.parse(valor); } catch { obj = {}; } }
  const salida = {};
  for (const [hueco, modelo] of Object.entries(obj && typeof obj === "object" ? obj : {})) {
    if ((hueco in FUNCIONES_IA || hueco === "general") && MODELOS_POR_FUNCION.includes(modelo)) salida[hueco] = modelo;
    if (hueco === "imagen" && MOTORES_IMAGEN.includes(modelo)) salida.imagen = modelo;
    if (hueco === "video" && MOTORES_VIDEO.includes(modelo)) salida.video = modelo;
  }
  return salida;
}

/**
 * El modelo elegido para una función: el suyo, o —en redacción y guiones,
 * si hay llave de Meta— Muse Spark Contributor, o el general. Pura.
 */
export function modeloParaHueco(config, hueco, { hayMeta = false } = {}) {
  const propio = config?.ia_modelos?.[hueco];
  if (propio) return propio;
  if (hayMeta && MUSE_POR_DEFECTO_EN.includes(hueco)) return "muse-contribuidor";
  return config?.ia_modelo ?? POR_DEFECTO.ia_modelo;
}

/** El motor de imagen que toca: el elegido, o con «auto», Meta si hay llave y si no Gemini. Pura. */
export function motorDeImagen(config, { hayMeta = false } = {}) {
  const elegido = config?.ia_modelos?.imagen ?? "auto";
  if (elegido === "meta") return hayMeta ? "meta" : "gemini";
  if (elegido === "gemini") return "gemini";
  return hayMeta ? "meta" : "gemini";
}

/**
 * El motor que VE los videos: el elegido si tiene su llave; si no, el que la tenga, y se dice. → { motor, llave, aviso }.
 * `motor`: gemini | gemini-gratis | meta | null (ninguna llave). Pura.
 */
export function motorDeVideo(config, env = {}) {
  const elegido = config?.ia_modelos?.video ?? "gemini";
  const google = env.GOOGLE_AI_KEY || "";
  const gratis = env.GOOGLE_AI_KEY_GRATIS || "";
  const meta = llaveMeta(env);
  if (elegido === "meta" && meta) return { motor: "meta", llave: meta, aviso: "" };
  if (elegido === "gemini-gratis" && gratis) return { motor: "gemini-gratis", llave: gratis, aviso: "" };
  if (elegido === "gemini" && google) return { motor: "gemini", llave: google, aviso: "" };
  const falta = { meta: "la llave de Meta (META_API_KEY)", "gemini-gratis": "la llave gratuita de Google (GOOGLE_AI_KEY_GRATIS)", gemini: "la llave de Google AI (GOOGLE_AI_KEY)" }[elegido];
  if (google) return { motor: "gemini", llave: google, aviso: `Falta ${falta}: el video lo vio Gemini con la llave de siempre.` };
  if (gratis) return { motor: "gemini-gratis", llave: gratis, aviso: `Falta ${falta}: el video lo vio Gemini con la llave gratuita.` };
  if (meta) return { motor: "meta", llave: meta, aviso: `Falta ${falta}: el video lo vio Meta por fotogramas (sin el audio).` };
  return { motor: null, llave: "", aviso: "" };
}

/** El mes en curso en Panamá, AAAA-MM: es el mes de las facturas de la agencia, y el de los créditos de todas. */
export const mesActual = () => fechaEnZona().slice(0, 7);

/** Lo gastado este mes en US$, sumando todos los apuntes. */
export async function gastoDelMes(acceso, mes = mesActual()) {
  return acceso.sumar("consumo_ia", "costo_usd", { mes }).catch(() => 0);
}

/**
 * En qué punto del presupuesto está el mes. Pura.
 * `estado`: «libre» (sin tope), «ok», «aviso» (≥ 80 %) o «agotado».
 */
export function estadoPresupuesto(gasto, presupuesto) {
  if (!(presupuesto > 0)) return { estado: "libre", porcentaje: 0 };
  const porcentaje = (gasto / presupuesto) * 100;
  return { estado: porcentaje >= 100 ? "agotado" : porcentaje >= 80 ? "aviso" : "ok", porcentaje };
}

/**
 * El presupuesto que MANDA este mes, con el plan de la plataforma. Pura.
 *
 *   · Sin plan (la agencia y todo lo de antes): exactamente `estadoPresupuesto` con el presupuesto propio.
 *   · Con plan: el tope es el más bajo de los dos. El de la plataforma siempre DETIENE al agotarse («bajar» seguiría
 *     gastando créditos que no hay); y con créditos en 0, agotado desde el principio.
 *
 * → { estado, porcentaje, tope, alLimite, dePlataforma }
 */
export function situacionPresupuesto(config, gasto) {
  const plan = config?.plataforma ?? null;
  const propio = { ...estadoPresupuesto(gasto, config.presupuesto_usd), tope: config.presupuesto_usd, alLimite: config.al_limite, dePlataforma: false };
  if (!plan) return propio;
  const base = plan.limite > 0 ? estadoPresupuesto(gasto, plan.limite) : { estado: "agotado", porcentaje: 100 };
  const dePlataforma = { ...base, tope: plan.limite, alLimite: "detener", dePlataforma: true };
  if (dePlataforma.estado === "agotado") return dePlataforma;
  return config.presupuesto_usd > 0 && config.presupuesto_usd < plan.limite ? propio : dePlataforma;
}

const textoBloqueo = (config, situacion = null) =>
  situacion?.dePlataforma
    ? `Se acabaron los créditos de IA de este mes ($${situacion.tope.toFixed(2)}). ` +
      "Para seguir, pide una recarga a Juancito Ads; el mes que viene vuelven solos."
    : `Se alcanzó el presupuesto de IA del mes ($${config.presupuesto_usd.toFixed(2)}). ` +
      "El administrador puede subirlo en Ajustes → Presupuesto.";

/**
 * Para las llamadas que no son de Anthropic (Gemini): sólo si el
 * presupuesto las deja pasar. Devuelve el texto del bloqueo, o null.
 * «Bajar» no aplica: Gemini no tiene nivel que bajar.
 */
export async function bloqueoPorPresupuesto(acceso, { costo = 0, yaApuntado = false } = {}) {
  if (!acceso) return null;
  const config = await leerConfigIA(acceso);
  const gasto = await gastoDelMes(acceso);
  const s = situacionPresupuesto(config, gasto);
  if (s.estado === "agotado" && s.alLimite === "detener") return textoBloqueo(config, s);
  // El gasto se apunta al ENTREGAR: sin contar lo que está en marcha, veinte pedidos a la vez pasaban todos el tope.
  // Sólo con créditos de la plataforma; `yaApuntado`: el pedido ya es una de esas filas.
  if (!config.plataforma || !(costo > 0)) return null;
  const vivo = await comprometido(acceso);
  if (vivo.n > MAX_A_LA_VEZ) return `Ya hay ${MAX_A_LA_VEZ} piezas creándose a la vez. Espera a que terminen y sigue.`;
  if (gasto + vivo.usd + (yaApuntado ? 0 : costo) <= config.plataforma.limite + 0.0001) return null;
  return `Este pedido no cabe en los créditos de IA que quedan este mes ($${Math.max(config.plataforma.limite - gasto, 0).toFixed(2)}` +
    `${vivo.usd > 0 ? `, con $${vivo.usd.toFixed(2)} en marcha` : ""}). Haz algo más pequeño o pide una recarga.`;
}

/** Cuántas piezas puede tener creándose a la vez una empresa con créditos. */
export const MAX_A_LA_VEZ = 40;

/** Lo que van a costar los trabajos del Estudio que siguen vivos, y cuántos son. */
async function comprometido(acceso) {
  const filas = (await Promise.all(["en_cola", "en_marcha"].map((estado) =>
    acceso.leerColumnas("estudio_trabajos", ["costo_estimado"], { estado }, "created_at desc", 200)))).flat();
  return { n: filas.length, usd: filas.reduce((t, f) => t + (Number(f.costo_estimado) || 0), 0) };
}

/**
 * Lo que necesita CUALQUIER llamada de IA antes de hacerse: modelo,
 * esfuerzo, y si el presupuesto la deja pasar.
 *
 *   · `para: "chat"` usa el nivel del asistente si hay uno propio.
 *   · `bloqueo`: texto listo para enseñar si el presupuesto está agotado
 *     y el espacio eligió «detener». Quien llama NO debe llamar a nadie.
 *   · Con «bajar», la llamada sale con Sonnet en nivel Bajo y un aviso.
 */
export async function prepararIA(env, acceso, { para = "texto", funcion = null } = {}) {
  const config = acceso ? await leerConfigIA(acceso) : { ...POR_DEFECTO };
  const gasto = acceso ? await gastoDelMes(acceso) : 0;
  const situacion = situacionPresupuesto(config, gasto);
  const { estado } = situacion;
  const hueco = para === "chat" ? "asistente" : huecoDe(funcion);
  // Lo que cae en el hueco del asistente (el director de arte del lote, «Producir el mes», los carruseles, el post)
  // razona con el nivel del ASISTENTE: con el mismo modelo pero menos razonamiento, sus piezas salían peores que las
  // del chat.
  const nivel = hueco === "asistente" && config.ia_razonamiento_chat ? config.ia_razonamiento_chat : config.ia_razonamiento;
  const tope = `$${Number(situacion.tope || 0).toFixed(2)}`;

  if (estado === "agotado" && situacion.alLimite === "detener") {
    return { bloqueo: textoBloqueo(config, situacion), config, gasto };
  }
  if (estado === "agotado" && situacion.alLimite === "bajar") {
    // Se baja dentro del proveedor que escogió la agencia: con Meta, a Muse Spark Contributor (el más barato), no a Claude.
    const barato = String(config.ia_modelo).startsWith("muse") && llaveMeta(env) ? "muse-contribuidor" : "sonnet";
    const ia = await resolverIA(env, { ia_modelo: barato, ia_razonamiento: "bajo" });
    return { ...ia, aviso: `Presupuesto del mes alcanzado (${tope}): la IA trabaja con ${barato === "sonnet" ? "Sonnet" : "Muse Spark Contributor"} en nivel Bajo.`, config, gasto, bloqueo: null };
  }
  const elegido = modeloParaHueco(config, hueco, { hayMeta: Boolean(llaveMeta(env)) });
  const ia = await resolverIA(env, { ia_modelo: elegido, ia_razonamiento: nivel });
  return { ...ia, hueco, config, gasto, bloqueo: null };
}

// La lista de modelos cambia poco: se pide una vez cada diez minutos por
// instancia del Worker, no en cada mensaje.
let cacheModelos = { hasta: 0, ids: null };

/** Los modelos que tiene la cuenta de Anthropic. null si no se pudo saber. */
export async function modelosDeLaCuenta(env) {
  if (cacheModelos.ids && Date.now() < cacheModelos.hasta) return cacheModelos.ids;
  try {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=100", {
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    });
    if (!res.ok) {
      console.error("modelos:", res.status, await res.text().catch(() => ""));
      return null;
    }
    const data = await res.json();
    const ids = (data?.data ?? []).map((m) => m?.id).filter(Boolean);
    cacheModelos = { hasta: Date.now() + 10 * 60_000, ids };
    return ids;
  } catch (e) {
    console.error("modelos:", e);
    return null;
  }
}

/** Para las pruebas: la caché es de módulo y sobreviviría entre casos. */
export function olvidarModelos() {
  cacheModelos = { hasta: 0, ids: null };
}

/**
 * Lo que se manda a Anthropic según la configuración: el id del modelo
 * y el esfuerzo. `aviso` explica por qué no es el elegido, si no lo es.
 */
export async function resolverIA(env, config) {
  const esfuerzo = RAZONAMIENTOS[config.ia_razonamiento] ?? "high";
  if (config.ia_modelo === "muse" || config.ia_modelo === "muse-contribuidor") {
    // Sin llave de Meta no se intenta: se escribe con Sonnet y se dice.
    if (!llaveMeta(env)) return { modelo: MODELO_SONNET, esfuerzo, aviso: "Falta la llave de Meta (META_API_KEY): se usó Sonnet 5." };
    return { modelo: config.ia_modelo === "muse" ? MODELO_MUSE : MODELO_MUSE_CONTRIBUIDOR, esfuerzo, aviso: "" };
  }
  // Haiku no se pregunta a la cuenta: si no lo tiene, la llamada lo
  // rechaza y vuelve sola a Sonnet, como con Opus.
  if (config.ia_modelo === "haiku") return { modelo: MODELO_HAIKU, esfuerzo, aviso: "" };
  if (config.ia_modelo !== "opus") return { modelo: MODELO_SONNET, esfuerzo, aviso: "" };

  const ids = await modelosDeLaCuenta(env);
  // Sin lista no se sabe: se prueba con Opus 5, y si la cuenta lo
  // rechaza, la llamada vuelve sola a Sonnet (ver quien llama).
  if (!ids) return { modelo: "claude-opus-5", esfuerzo, aviso: "" };
  const opus = elegirOpus(ids);
  if (opus) return { modelo: opus, esfuerzo, aviso: "" };
  return { modelo: MODELO_SONNET, esfuerzo, aviso: "Tu cuenta de Anthropic no tiene ningún Opus: se usó Sonnet 5." };
}

/**
 * Apunta lo que costó una llamada. No se espera ni puede tumbar la
 * respuesta: si falla, lo que se pierde es un apunte del contador.
 */
export async function registrarConsumo(acceso, { funcion, modelo, uso, clienteId = null }) {
  if (!acceso || !uso) return;
  const ahora = new Date().toISOString();
  const dia = fechaEnZona();
  try {
    await acceso.insertar("consumo_ia", {
      id: crypto.randomUUID(),
      mes: dia.slice(0, 7),
      dia,
      proveedor: esMuse(modelo) ? "meta" : "anthropic",
      client_id: clienteId ? String(clienteId) : null,
      funcion: String(funcion ?? "otro").slice(0, 40),
      modelo: String(modelo ?? ""),
      entrada: Number(uso.input_tokens ?? 0),
      salida: Number(uso.output_tokens ?? 0),
      cache_leido: Number(uso.cache_read_input_tokens ?? 0),
      cache_escrito: Number(uso.cache_creation_input_tokens ?? 0),
      busquedas: busquedasDe(uso),
      costo_usd: costoUSD(modelo, uso),
      created_at: ahora,
    });
  } catch (e) {
    console.error("consumo: no se pudo apuntar", e);
  }
}

/** Lo mismo para Gemini (imágenes y video), con su `usageMetadata`. */
export async function registrarConsumoGemini(acceso, { funcion, modelo, meta, clienteId = null, gratis = false }) {
  if (!acceso) return;
  const ahora = new Date().toISOString();
  const dia = fechaEnZona();
  try {
    await acceso.insertar("consumo_ia", {
      id: crypto.randomUUID(),
      mes: dia.slice(0, 7),
      dia,
      proveedor: "gemini",
      client_id: clienteId ? String(clienteId) : null,
      funcion: String(funcion ?? "otro").slice(0, 40),
      modelo: gratis ? `${String(modelo ?? "")} (gratis)` : String(modelo ?? ""),
      entrada: Number(meta?.promptTokenCount ?? 0),
      salida: Number(meta?.candidatesTokenCount ?? 0) + Number(meta?.thoughtsTokenCount ?? 0),
      cache_leido: 0,
      cache_escrito: 0,
      busquedas: 0,
      // Con la llave del nivel gratuito no se cobra: se apunta el uso, con costo 0.
      costo_usd: gratis ? 0 : costoGemini(modelo, meta),
      created_at: ahora,
    });
  } catch (e) {
    console.error("consumo: no se pudo apuntar", e);
  }
}

/**
 * Apunta una llamada de la que se conoce el costo pero no los tokens: una
 * imagen del Estudio, cuyo precio es fijo por pieza. Igual que las otras,
 * no se espera ni puede tumbar la respuesta.
 */
export async function registrarConsumoFijo(acceso, { proveedor, funcion, modelo, costo, clienteId = null }) {
  if (!acceso || !(costo > 0)) return;
  const dia = fechaEnZona();
  try {
    await acceso.insertar("consumo_ia", {
      id: crypto.randomUUID(),
      mes: dia.slice(0, 7),
      dia,
      proveedor: String(proveedor ?? "otro").slice(0, 20),
      client_id: clienteId ? String(clienteId) : null,
      funcion: String(funcion ?? "otro").slice(0, 40),
      modelo: String(modelo ?? ""),
      entrada: 0,
      salida: 0,
      cache_leido: 0,
      cache_escrito: 0,
      busquedas: 0,
      costo_usd: Number(costo),
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error("consumo: no se pudo apuntar", e);
  }
}
