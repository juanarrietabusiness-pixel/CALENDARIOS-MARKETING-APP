// ============================================================
// El MANUAL DE LA PIEZA, la PUERTA y el CATÁLOGO de estilos por MCP (docs/propuesta-estilos-de-marca.md, Fases 1–3)
//
//   manual_de_pieza   Lo que un Claude tiene que saber ANTES de crear una pieza de un cliente, en una respuesta: lo
//                     esencial del kit, las pautas del cerebro, la temporada activa, el estilo que toca (escogido por el
//                     calendario) con 2–3 ejemplos en miniatura, lo publicado en las últimas 4 semanas, lo que funcionó y
//                     el camino a seguir. Devuelve el CÓDIGO DEL MANUAL de ese cliente.
//   La PUERTA         Toda herramienta que escribe (salvo las exentas) pide `codigo_manual` (rutas/mcp.js). El código
//                     es por cliente, firmado, y lleva la VERSIÓN del manual (huella del kit y de las pautas): si la
//                     marca cambia, caduca y el Claude vuelve a pedir el manual.
//   estilos_de_marca  El catálogo (los estilos del catálogo y lo que ya estaba en el kit) y las temporadas.
//   guardar_estilo / quitar_estilo   Cambiar el catálogo: con CANDADO (worker/lib/marca/candado.js).
//   temporada         Los ajustes de temporada: LIBRES (no cambian la base de la marca).
//   proponer_estilo_visual   Para la marca que NO tiene estilo: los datos y el método para proponerlo (estiloInicial.js).
//   La estrategia y las campañas pasan la puerta con SU método (metodos.js), no con el manual de cualquier pieza.
// ============================================================

import { ESTILOS_FABRICA, fabricaDe, estiloDesdeFabrica, estiloDeRespaldo } from "../../../src/lib/estilosFabrica.js";
import { estilosDeEspacio } from "../plataforma.js";
import { hoyDe } from "../configIA.js";
import { firmarCon, leerFirmado } from "../firmas.js";
import { secretoDeVista } from "../medioVista.js";
import { sha256, ahora } from "../ids.js";
import { NULO } from "../acceso.js";
import { CANDADO } from "./candado.js";
import { MANUALES_DE_METODO, METODO_DE_HERRAMIENTA, PUERTA_SEGUN, metodoDe } from "./metodos.js";
import { difundir } from "../vivo.js";
import { kitDe, guardarKit } from "../estudio/kit.js";
import { miniaturaDe } from "../estudio/miniaturas.js";
import { pautasDe } from "../cerebro/cerebro.js";
import { correccionesDelCliente } from "../estudio/fichas.js";
import { sumarDias } from "../../../src/lib/agenda.js";
import { bloqueDeMarca } from "../../../src/lib/kitMarca.js";
import { lineaDeLexico } from "../../../src/lib/lexico.js";
import {
  PIEZAS_ESTILO, IDS_PIEZA, IDS_METODO, METODOS_ESTILO, catalogoCompleto, resolverEstilo, textoDelEstilo, temporadasActivas,
  textoDeTemporada, caminoDeLaPieza, limpiarEstiloMarca, limpiarEstilosMarca, limpiarTemporada, limpiarTemporadas,
} from "../../../src/lib/estilosMarca.js";

export class ErrorManual extends Error {}

const USO = "manual-de-pieza";
/** Cuánto dura un código del manual si la marca no cambia: una jornada de trabajo. */
const VIDA_CODIGO_MS = 18 * 60 * 60 * 1000;
const DIAS_PUBLICADO = 28;
const MAX_EJEMPLOS_VISTA = 3;
const LADO_EJEMPLO = 384;

const leerJSON = (t, d) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? d); } catch { return d; } };
const corto = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/**
 * Las herramientas que escriben y NO pasan por la puerta: no son contenido (tareas, ideas, la papelera, el negocio, los
 * pausar o encender del Ads Manager), son la salida de emergencia (cancelar_programacion), tienen su propio candado (los
 * cambios de marca: se proponen), son libres por decisión de Juan (temporada) o las llama la vista previa, no el modelo.
 * TODA otra herramienta que escribe pide el código: una nueva entra con puerta. Las de `PUERTA_SEGUN` (metodos.js) lo
 * piden sólo en la llamada que escribe; la estrategia del mes y las campañas, el de SU método (decisión de Juan, 2026-12-30).
 */
export const EXENTAS_PUERTA = Object.freeze(new Set([
  "crear_tarea", "completar_tarea", "enlace_de_revision", "historias_automaticas", "anadir_idea", "cancelar_programacion",
  // Manda otra vez lo que ya pasó por la puerta al crearse; no escribe contenido.
  "reintentar_publicacion",
  "mover_a_papelera", "recuperar_de_papelera", "vaciar_papelera", "borrar_carpeta", "ordenar_galeria",
  "guardar_numeros_negocio", "acta_de_edicion", "previsualizar_voz",
  "temporada", "plan_semanal", "fechas_del_negocio",
  // El catálogo de la plataforma (worker/lib/herramientasCatalogo.js): no es contenido de un cliente.
  "publicar_estilo", "quitar_estilo_publicado", "catalogo_de_empresa", "plantilla_de_plan",
  // El Ads Manager sobre lo que YA existe: tienen su propio permiso (puede_lanzar). Pausar no puede esperar a leer nada.
  "pausar_anuncios", "activar_anuncios", "cambiar_presupuesto_anuncios",
  // Analiza y propone (worker/lib/herramientasAuditorias.js): no escribe contenido de nadie.
  "auditar_perfil",
  // Escribe sólo el borrador del estudio, que se aprueba en la pantalla (worker/lib/herramientasFicha.js).
  "corregir_estudio_mercado",
  // Las que sólo llama la vista previa del chat (MCP Apps), no el modelo.
  "me_gusta_pieza", "vista_encargo", "vista_medios", "vista_trabajo", "vista_video",
]));

/** Si una herramienta pasa por la puerta del manual: escribe, no está exenta y no es un cambio de marca (ésos se proponen). Pura. */
export const pidePuerta = (h) => Boolean(h?.name) && !h.annotations?.readOnlyHint && !EXENTAS_PUERTA.has(h.name) && !(h.name in CANDADO) && !(h.name in PUERTA_SEGUN);

/** Si ESTA llamada pide el código: siempre en las de la puerta, y en las de `PUERTA_SEGUN` sólo cuando escribe. Pura. */
export const pideCodigo = (h, argumentos = {}) => pidePuerta(h) || Boolean(PUERTA_SEGUN[h?.name]?.(argumentos ?? {}));

const PROPIEDAD_CODIGO = Object.freeze({
  type: "string",
  description: "El código del manual del cliente (lo da manual_de_pieza). Sin él, esta herramienta no escribe: pide antes el manual.",
});

/** La definición como la ve Claude: las que pasan por la puerta llevan `codigo_manual` (requerido). Pura. */
export function conCodigoManual(h) {
  const schema = h.inputSchema ?? { type: "object", properties: {} };
  const metodo = METODO_DE_HERRAMIENTA[h.name];
  const cual = metodo ? `de manual_de_pieza del cliente con pieza: ${metodo}` : "de manual_de_pieza del cliente";
  if (h.name in PUERTA_SEGUN) {
    return { ...h, description: `${h.description ?? ""} Para ${metodo === "estrategia" ? "guardar" : "crearlo o cambiarlo"} pide codigo_manual (${cual}).`.trim(), inputSchema: { ...schema, properties: { ...(schema.properties ?? {}), codigo_manual: PROPIEDAD_CODIGO } } };
  }
  if (!pidePuerta(h)) return h;
  return {
    ...h,
    description: `${h.description ?? ""} Pide codigo_manual (${cual}).`.trim(),
    inputSchema: { ...schema, properties: { ...(schema.properties ?? {}), codigo_manual: PROPIEDAD_CODIGO }, required: [...new Set([...(schema.required ?? []), "codigo_manual"])] },
  };
}

/** La versión del manual de un cliente: cambia si cambia su kit o sus pautas (o empieza o acaba una temporada). */
export async function versionDelManual(acceso, cliente) {
  const notas = await acceso.leerColumnas("cerebro_notas", ["id", "updated_at"], { client_id: cliente.id, tipo: "pautas" }, "updated_at desc", 50).catch(() => []);
  const temporadas = temporadasActivas(kitDe(cliente), await hoyDe(acceso)).map((t) => t.id).join(",");
  const huella = await sha256(`${cliente.kit_marca ?? ""}|${notas.map((n) => `${n.id}:${n.updated_at}`).join(",")}|${temporadas}`);
  return huella.slice(0, 16);
}

/** El código del manual de un cliente (firmado: no se puede inventar). */
export async function codigoDelManual(env, acceso, cliente, { metodo = "" } = {}) {
  const secreto = await secretoDeVista(env);
  return firmarCon(secreto, USO, { o: acceso.ownerId, c: cliente.id, v: await versionDelManual(acceso, cliente), ...(metodo ? { m: metodo } : {}) }, VIDA_CODIGO_MS);
}

/**
 * Comprueba un código: firmado por este servidor, de este espacio, no caducado y con la versión de HOY del manual de su
 * cliente. `clienteId` (si se sabe de qué cliente es la llamada) tiene que ser el del código. `metodo`: el que hay que
 * haber leído (estrategia o campana); el código de una pieza no lo demuestra.
 * → { ok: true, clientId } | { ok: false, motivo }.
 */
export async function comprobarCodigo(env, acceso, codigo, { clienteId = null, tolerante = false, metodo = "" } = {}) {
  if (!codigo) return { ok: false, motivo: "falta" };
  const secreto = await secretoDeVista(env).catch(() => null);
  if (!secreto) return { ok: false, motivo: "sin-secreto" };
  const d = await leerFirmado(secreto, USO, codigo);
  if (!d || d.o !== acceso.ownerId) return { ok: false, motivo: "invalido" };
  if (clienteId && d.c !== clienteId) return { ok: false, motivo: "otro-cliente" };
  const c = await acceso.leerUno("clients", { id: d.c });
  if (!c) return { ok: false, motivo: "invalido" };
  // `tolerante` (el conector corto de un negocio, M9): quien trabaja es quien cambia su marca, y que un retoque a mitad
  // de una tanda la obligue a releerlo todo sólo la frena. El código sigue caducando por tiempo.
  if (!tolerante && (await versionDelManual(acceso, c)) !== d.v) return { ok: false, motivo: "caducado", cliente: c };
  if (metodo && d.m !== metodo) return { ok: false, motivo: "otro-metodo", cliente: c };
  return { ok: true, clientId: c.id };
}

/** El texto que devuelve la puerta cuando falta el código o no vale. Pura. */
export function textoDePuerta(nombre, motivo) {
  const metodo = METODO_DE_HERRAMIENTA[nombre];
  const que = metodo === "estrategia" ? "guardar la estrategia de un mes" : "preparar, cambiar o crear una campaña";
  const porque = {
    ...(metodo ? { "otro-metodo": `Ese código es del manual de otra cosa: para ${que} hay que leer su método.` } : {}),
    falta: metodo ? `NO SE GUARDÓ NADA. Antes de ${que} hay que leer el método y el manual de la marca.` : "Antes de crear, cambiar, subir o programar contenido de un cliente hay que leer su manual.",
    invalido: "Ese codigo_manual no es válido.",
    "otro-cliente": "Ese codigo_manual es de OTRO cliente: cada cliente tiene su manual.",
    caducado: "La marca de este cliente cambió desde que leíste su manual (o el código caducó): léelo otra vez.",
    "sin-secreto": "No pude comprobar el código ahora.",
  }[motivo] ?? "Hace falta el manual del cliente.";
  return `${porque} Llama a manual_de_pieza (${metodo ? `cliente y pieza: "${metodo}"` : "cliente y tipo de pieza"}), sigue lo que dice y repite ${nombre} con los MISMOS datos más codigo_manual: el código que te dé. No hace falta preguntarle nada a la persona para esto.`;
}

/** Lo publicado en las últimas semanas, en texto: formatos, largo de los captions, cómo arrancan, hashtags. */
async function loPublicado(acceso, cliente, hoy) {
  const desde = sumarDias(hoy, -DIAS_PUBLICADO);
  const cola = await acceso.leerColumnas("publicaciones_programadas", ["post_id", "publicada_at"], { client_id: cliente.id, estado: "publicada" }, "publicada_at desc", 300).catch(() => []);
  const salidos = new Set(cola.filter((f) => (f.publicada_at ?? "") >= desde).map((f) => f.post_id));
  const cals = await acceso.leer("calendars", { client_id: cliente.id }, "year desc, month desc", 3).catch(() => []);
  const piezas = [];
  for (const cal of cals) {
    for (const d of leerJSON(cal.days, [])) {
      if (!d?.date || d.date < desde || d.date > hoy) continue;
      for (const p of d.posts ?? []) if (p && (p.status === "published" || salidos.has(p.id))) piezas.push({ ...p, fecha: d.date });
    }
  }
  if (!piezas.length) return "Nada publicado por el calendario en las últimas 4 semanas.";
  const porFormato = {};
  for (const p of piezas) porFormato[p.format ?? "post"] = (porFormato[p.format ?? "post"] ?? 0) + 1;
  const captions = piezas.map((p) => String(p.descripcion ?? p.script ?? "")).filter(Boolean);
  const media = captions.length ? Math.round(captions.reduce((s, c) => s + c.length, 0) / captions.length) : 0;
  const tags = {};
  for (const p of piezas) for (const t of String(p.hashtagsFinales ?? "").match(/#[\p{L}\p{N}_]+/gu) ?? []) tags[t.toLowerCase()] = (tags[t.toLowerCase()] ?? 0) + 1;
  const masUsados = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  const recientes = piezas.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 5)
    .map((p) => `  · ${p.fecha} ${p.format}: «${corto(p.descripcion ?? p.title ?? p.idea, 90)}»`);
  return [
    `${piezas.length} piezas en 4 semanas: ${Object.entries(porFormato).map(([f, n]) => `${n} ${f}`).join(", ")}.`,
    media ? `Captions de unos ${media} caracteres de media.` : "",
    masUsados.length ? `Hashtags de siempre: ${masUsados.join(" ")}.` : "",
    "Cómo arrancan las últimas:", ...recientes,
  ].filter(Boolean).join("\n");
}

/** Lo que mejor funcionó (60 días) y lo que la agencia suele corregir. */
async function loQueFunciono(acceso, cliente, hoy) {
  const desde = sumarDias(hoy, -60);
  const filas = await acceso.leerColumnas("metricas_publicacion", ["red", "tipo", "texto", "interacciones", "alcance", "publicada_at"], { client_id: cliente.id }, "interacciones desc", 60).catch(() => []);
  const top = filas.filter((f) => (f.publicada_at ?? "") >= desde).slice(0, 3)
    .map((f) => `  · ${f.red} ${f.tipo ?? ""}: ${f.interacciones ?? 0} interacciones${f.alcance ? ` / ${f.alcance} de alcance` : ""} — «${corto(f.texto, 90)}»`);
  const correcciones = (await correccionesDelCliente(acceso, cliente.id)).slice(0, 4).map((c) => `  · ${corto(c, 140)}`);
  return [
    top.length ? "Lo que más rindió (60 días):" : "", ...top,
    correcciones.length ? "Lo que la agencia suele corregir en sus piezas:" : "", ...correcciones,
  ].filter(Boolean).join("\n");
}

/** Hasta 3 ejemplos del estilo como miniaturas (sólo imágenes; de un video, su nombre). */
async function ejemplosDe(env, acceso, cliente, estilo) {
  const ids = estilo?.ejemplos ?? [];
  const vistas = [];
  const nombres = [];
  for (const id of ids) {
    const a = await acceso.leerUno("estudio_archivos", { id, client_id: cliente.id, borrado_at: NULO }).catch(() => null);
    if (!a) continue;
    if (a.tipo === "imagen" && vistas.length < MAX_EJEMPLOS_VISTA) {
      const v = await miniaturaDe(env, a.clave, { mime: a.mime, lado: LADO_EJEMPLO }).catch(() => null);
      if (v && /^image\/(jpeg|png|webp)$/.test(v.mime)) { vistas.push({ datos: v.datos, mime: v.mime }); continue; }
    }
    nombres.push(`${a.tipo} ${a.id}${a.prompt ? ` («${corto(a.prompt, 60)}»)` : ""}`);
  }
  // Sin ejemplos en el catálogo, la imagen de su plantilla (si es una plantilla del kit).
  if (!vistas.length && estilo?.tecnico?.plantillaId) {
    const p = (kitDe(cliente).plantillas ?? []).find((x) => x.id === estilo.tecnico.plantillaId);
    const v = p?.clave ? await miniaturaDe(env, p.clave, { mime: "image/png", lado: LADO_EJEMPLO }).catch(() => null) : null;
    if (v && /^image\/(jpeg|png|webp)$/.test(v.mime)) vistas.push({ datos: v.datos, mime: v.mime });
  }
  return { vistas, nombres };
}

const clienteP = { type: "string", description: "Nombre o ID del cliente (de listar_clientes)." };
const IDS_METODO_MANUAL = Object.keys(MANUALES_DE_METODO);
const piezaP = {
  type: "string", enum: [...IDS_PIEZA, ...IDS_METODO_MANUAL],
  description: `El tipo de pieza: ${IDS_PIEZA.map((p) => `${p} (${PIEZAS_ESTILO[p]})`).join(", ")}. O el método de lo que no es una pieza: estrategia (antes de guardar la del mes) y campana (antes de preparar o crear una campaña de anuncios).`,
};
const soloLectura = { readOnlyHint: true, openWorldHint: false };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const DEFINICIONES_MARCA = Object.freeze([
  {
    name: "manual_de_pieza",
    description: "EL MANUAL DE LA MARCA PARA UNA PIEZA: LLÁMALO ANTES DE CREAR, CAMBIAR, SUBIR O PROGRAMAR CONTENIDO DE UN CLIENTE, y (con pieza estrategia o campana) ANTES DE GUARDAR LA ESTRATEGIA DEL MES O PREPARAR UNA CAMPAÑA. "
      + "Da en una respuesta lo esencial de su kit, sus pautas (reglas que se cumplen SIEMPRE), la temporada activa, el ESTILO que le "
      + "toca a esa pieza (lo escoge el calendario: sus reglas, su método de producción, ejemplos en miniatura), lo publicado en las "
      + "últimas 4 semanas, lo que funcionó y el camino a seguir, y el CÓDIGO DEL MANUAL: las herramientas que escriben lo piden en "
      + "codigo_manual. Un código vale para todas las piezas de ese cliente mientras su marca no cambie. No gasta nada.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        pieza: piezaP,
        producto: { type: "string", description: "Opcional: el producto o servicio de la pieza." },
        pauta: { type: "boolean", description: "Opcional: true si va a pauta (anuncio pagado)." },
        tema: { type: "string", description: "Opcional: de qué va la pieza en pocas palabras (ayuda a escoger el estilo)." },
        estilo: { type: "string", description: "Opcional: un estilo concreto del catálogo (id o nombre), SÓLO si la persona lo pidió." },
      },
      required: ["cliente", "pieza"],
    },
    annotations: soloLectura,
  },
  {
    name: "estilos_de_marca",
    description: "El CATÁLOGO DE ESTILOS de un cliente (por tipo de pieza: su método, sus reglas, sus ejemplos y lo técnico) —también lo "
      + "que ya estaba en su kit: plantillas, estilos de video y de edición— y sus AJUSTES DE TEMPORADA. Para ver uno entero, «estilo» "
      + "con su id o su nombre. No gasta nada.",
    inputSchema: { type: "object", properties: { cliente: clienteP, estilo: { type: "string", description: "Opcional: id o nombre de uno." } }, required: ["cliente"] },
    annotations: soloLectura,
  },
  {
    name: "proponer_estilo_visual",
    description: "Para una marca que TODAVÍA NO TIENE estilo visual: reúne su estudio de mercado, sus productos y lo esencial de la marca, y da el método para que TÚ le propongas uno (paleta, letras, composición, lo que nunca se hace) con una muestra. "
      + "Se guarda con guardar_estilo y queda PROPUESTO. Si la marca ya tiene estilo, lo dice y no cambia nada. No gasta.",
    inputSchema: { type: "object", properties: { cliente: clienteP }, required: ["cliente"] },
    annotations: soloLectura,
  },
  {
    name: "guardar_estilo",
    description: "PROPONE guardar (o corregir, con su id) un ESTILO DE LA MARCA en el catálogo del cliente: cuando la persona diga que "
      + "una pieza quedó como la quiere y pida repetirla, o que «a partir de ahora los X van así». Los cambios de la marca NO se aplican "
      + "solos: quedan PROPUESTOS y los aprueba quien lleva la agencia en la pantalla. Díselo así a la persona.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        estilo: {
          type: "object",
          description: `{ fabrica: id } para tomar uno de FÁBRICA tal cual (${ESTILOS_FABRICA.map((e) => e.id).join(", ")}), o uno propio: { id? (para corregir uno), nombre, piezas: [${IDS_PIEZA.join(" | ")}], cuando: { texto, productos: [], pauta: "si"|"no"|"", redes: [] }, `
            + `metodo: ${IDS_METODO.join(" | ")}, reglas (≤ 2000: lo que no se ve en la imagen), paleta, tipografia, ejemplos: [ids de la galería, ≤ 6], `
            + "tecnico: { plantillaId?, estiloVideoId?, estiloEdicionId?, estiloVisual? }, porDefecto: true|false, soloSiSePide: true|false (un tipo de guion o una pieza especial: nunca lo escoge el calendario solo) }",
        },
      },
      required: ["cliente", "estilo"],
    },
    annotations: escribe,
  },
  {
    name: "quitar_estilo",
    description: "PROPONE quitar un estilo del catálogo del cliente (por su id, de estilos_de_marca). Queda pendiente de aprobación. Sólo si la persona lo pidió.",
    inputSchema: { type: "object", properties: { cliente: clienteP, estilo_id: { type: "string" } }, required: ["cliente", "estilo_id"] },
    annotations: { ...escribe, destructiveHint: true },
  },
  {
    name: "temporada",
    description: "Los AJUSTES DE TEMPORADA de un cliente (Navidad, Madres, aniversario…): una capa con fechas ENCIMA del kit que no lo cambia "
      + "(acentos de la época: colores extra, decoración, música, palabras; nunca el logo, las letras base ni los colores principales). "
      + "Se encienden y se apagan solos por la fecha y el manual los entrega mientras estén activos. Sin «guardar» ni «quitar»: las que hay. "
      + "Con «guardar»: crea una (o la corrige, con su id). Con «quitar» (su id): la quita. Son libres (no cambian la marca).",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        guardar: { type: "object", description: `{ id?, nombre, desde: "AAAA-MM-DD", hasta: "AAAA-MM-DD", acentos (≤ 1200), piezas: [${IDS_PIEZA.join(" | ")}] (vacío = todas), ejemplos: [ids] }` },
        quitar: { type: "string", description: "El id de la temporada que se quita." },
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
]);

export const NOMBRES_MARCA = Object.freeze(new Set(DEFINICIONES_MARCA.map((d) => d.name)));

/**
 * Si `nuevo` es el de por defecto de sus piezas, los demás de esas piezas dejan de serlo (uno por defecto por tipo). Pura.
 */
export function unSoloPorDefecto(lista, nuevo) {
  if (!nuevo?.porDefecto) return lista;
  return lista.map((e) => (e.id !== nuevo.id && e.porDefecto && e.piezas.some((p) => nuevo.piezas.includes(p)) ? { ...e, porDefecto: false } : e));
}

/** Guarda el catálogo y las temporadas (sólo esta ruta: `conCatalogo`). → el kit guardado. */
export async function guardarCatalogo(env, acceso, cliente, { estilosMarca, temporadas }) {
  const actual = kitDe(cliente);
  const kit = await guardarKit(env, acceso, cliente, {
    ...actual,
    estilosMarca: estilosMarca === undefined ? actual.estilosMarca : limpiarEstilosMarca(estilosMarca),
    temporadas: temporadas === undefined ? actual.temporadas : limpiarTemporadas(temporadas),
  }, { conCatalogo: true });
  difundir(env, acceso.ownerId, { tipo: "estudio", clientId: cliente.id });
  return kit;
}

export function crearHerramientasMarca({ env, acceso, resolverCliente, usuario }) {
  const firma = () => String(usuario?.nombre ?? "").slice(0, 80);
  // Los estilos «de fábrica» de ESTE espacio: los de la casa y los que la plataforma le publicó (0100). Una vez por llamada.
  let fabricaLeida = null;
  const fabricaDelEspacio = () => (fabricaLeida ??= env?.DB ? estilosDeEspacio(env.DB, acceso.ownerId).catch(() => ESTILOS_FABRICA) : Promise.resolve(ESTILOS_FABRICA));

  /** El manual de lo que no es una pieza: la marca, sus pautas y el método de la estrategia o de las campañas. */
  async function manualDeMetodo(c, metodo) {
    const kit = kitDe(c);
    const hoy = await hoyDe(acceso);
    const [pautas, publicado, funciono, codigo] = await Promise.all([
      pautasDe(env, acceso, c.id), loPublicado(acceso, c, hoy), loQueFunciono(acceso, c, hoy), codigoDelManual(env, acceso, c, { metodo }),
    ]);
    const temporadas = temporadasActivas(kit, hoy);
    const { lineas, camino } = metodoDe(metodo);
    const texto = [
      `MANUAL DE ${c.name.toUpperCase()} · ${MANUALES_DE_METODO[metodo]}`,
      `CODIGO_MANUAL (pásalo en codigo_manual; vale para ${metodo === "estrategia" ? "guardar la estrategia" : "preparar y crear campañas"} de ${c.name} y para sus piezas mientras su marca no cambie): ${codigo}`,
      "",
      "1. LA MARCA (obligatoria)",
      bloqueDeMarca(kit) || "El kit no tiene paleta, letras ni reglas guardadas: no las inventes; pregúntale a la persona.",
      lineaDeLexico(kit.lexico),
      "",
      "2. LAS PAUTAS DEL CEREBRO (se cumplen SIEMPRE)",
      pautas || "Sin pautas guardadas.",
      "",
      temporadas.length ? "3. TEMPORADA ACTIVA" : "3. TEMPORADA: ninguna activa hoy.",
      ...temporadas.map((t) => `· ${textoDeTemporada(t)}`),
      "",
      "4. EL MÉTODO",
      ...lineas,
      "",
      "5. LO PUBLICADO (4 semanas)",
      publicado,
      funciono ? "\n6. LO QUE FUNCIONÓ" : "",
      funciono,
      "",
      "7. EL CAMINO",
      camino,
    ].join("\n").replace(/\n{3,}/g, "\n\n");
    return { texto, imagenes: [] };
  }

  return {
    async manual_de_pieza({ cliente, pieza, producto = "", pauta, tema = "", estilo: estiloPedido = "" }) {
      const c = await resolverCliente(cliente);
      if (pieza in MANUALES_DE_METODO) return manualDeMetodo(c, pieza);
      if (!IDS_PIEZA.includes(pieza)) throw new ErrorManual(`«pieza» es una de: ${[...IDS_PIEZA, ...IDS_METODO_MANUAL].join(", ")}.`);
      const kit = kitDe(c);
      const hoy = await hoyDe(acceso);
      let { estilo, otros, motivo } = resolverEstilo(kit, { pieza, pauta: typeof pauta === "boolean" ? pauta : null, producto, tema, estiloId: estiloPedido });
      // Un estilo DE FÁBRICA pedido por su id (el que lleva la publicación), o el que hace de estilo de una empresa que
      // todavía no escogió: así su Claude empieza en vez de preguntar cómo la quiere.
      const fabrica = await fabricaDelEspacio();
      const respaldo = estilo ? null : estiloDeRespaldo(kit, pieza, fabrica);
      if (fabricaDe(estiloPedido, fabrica) && estilo?.id !== estiloPedido) ({ estilo, motivo } = { estilo: estiloDesdeFabrica(estiloPedido, kit, { lista: fabrica }), motivo: "el de fábrica que se pidió" });
      else if (respaldo && usuario?.empresa) ({ estilo, otros, motivo } = { estilo: respaldo.estilo, otros: respaldo.otros, motivo: "el de fábrica: la marca todavía no escogió el suyo. Enséñale una pieza; si le gusta, guárdalo con guardar_estilo y { fabrica: su id }" });
      const [pautas, publicado, funciono, codigo, ejemplos] = await Promise.all([
        pautasDe(env, acceso, c.id),
        loPublicado(acceso, c, hoy),
        loQueFunciono(acceso, c, hoy),
        codigoDelManual(env, acceso, c),
        ejemplosDe(env, acceso, c, estilo),
      ]);
      const temporadas = temporadasActivas(kit, hoy, pieza);
      const marca = bloqueDeMarca(kit);
      const metodo = METODOS_ESTILO[estilo?.metodo];
      const todosLosEstilos = catalogoCompleto(kit).length;
      const secciones = [
        `MANUAL DE ${c.name.toUpperCase()} · ${PIEZAS_ESTILO[pieza]}${producto ? ` · ${producto}` : ""}${pauta === true ? " · va a pauta" : ""}`,
        `CODIGO_MANUAL (pásalo en codigo_manual a las herramientas que escriben; vale para todas las piezas de ${c.name} mientras su marca no cambie): ${codigo}`,
        "",
        "1. LA MARCA (obligatoria)",
        marca || "El kit no tiene paleta, letras ni reglas guardadas: no las inventes; pregúntale a la persona.",
        lineaDeLexico(kit.lexico),
        "",
        "2. LAS PAUTAS DEL CEREBRO (se cumplen SIEMPRE)",
        pautas || "Sin pautas guardadas.",
        "",
        temporadas.length ? "3. TEMPORADA ACTIVA" : "3. TEMPORADA: ninguna activa hoy.",
        ...temporadas.map((t) => `· ${textoDeTemporada(t)}`),
        "",
        "4. EL ESTILO DE ESTA PIEZA",
        estilo
          ? [`${textoDelEstilo(estilo)}`, `(Escogido por: ${motivo}.)`].join("\n  ")
          : `${c.name} NO tiene estilo guardado para «${PIEZAS_ESTILO[pieza]}». ${todosLosEstilos ? "" : "Si quiere que le propongas la imagen de la marca, proponer_estilo_visual da los datos y el método. "}No inventes uno: pregúntale a la persona cómo lo quiere (o si hay una pieza anterior que sirva de modelo) y, cuando te diga que quedó bien, propón guardarlo con guardar_estilo.${respaldo ? ` Los de fábrica, por si prefiere partir de uno: ${[respaldo.estilo, ...respaldo.otros].map((e) => `«${e.nombre}» (${e.id})`).join(", ")}; se ponen con guardar_estilo y { fabrica: id }.` : ""}`,
        otros.length ? `Otros estilos de este tipo (sólo si la persona pide otro): ${otros.slice(0, 5).map((e) => `«${e.nombre}» (${e.id})`).join(", ")}.` : "",
        ejemplos.nombres.length ? `Ejemplos (videos o archivos de la galería): ${ejemplos.nombres.join("; ")}.` : "",
        ejemplos.vistas.length ? `Van ${ejemplos.vistas.length} ejemplos en miniatura: es el nivel y el estilo a igualar.` : "",
        estilo && metodo && !metodo.sinTerminal
          ? `OJO: este estilo se produce con «${metodo.nombre}». Si NO tienes terminal (o no llegas a la red del calendario para descargar el kit y subir el resultado), NO lo sustituyas por otro estilo ni por el editor del calendario: avísale a la persona de que este tipo de pieza necesita un Claude con terminal.`
          : "",
        "",
        "5. LO PUBLICADO (4 semanas)",
        publicado,
        funciono ? "\n6. LO QUE FUNCIONÓ" : "",
        funciono,
        "",
        "7. EL CAMINO",
        caminoDeLaPieza(pieza, estilo?.metodo),
        estilo?.metodo === "mano" ? "" : "Si no puedes ejecutar código o tu red no llega al calendario, DILO y explica qué hay que activar: no bajes al motor del calendario (disenar_piezas, crear_video) sin el sí de la persona.",
        "Los cambios de la marca (voz, léxico, identidad, estilos, notas del cerebro) quedan PROPUESTOS para que los apruebe quien lleva la agencia: no se aplican solos.",
      ];
      return { texto: secciones.filter((s) => s !== null && s !== undefined).join("\n").replace(/\n{3,}/g, "\n\n"), imagenes: ejemplos.vistas };
    },

    async proponer_estilo_visual({ cliente }) {
      const { estiloInicial } = await import("./estiloInicial.js");
      return estiloInicial(acceso, await resolverCliente(cliente));
    },

    async estilos_de_marca({ cliente, estilo: pedido = "" }) {
      const c = await resolverCliente(cliente);
      const kit = kitDe(c);
      const todos = catalogoCompleto(kit);
      if (pedido) {
        const e = todos.find((x) => x.id === pedido || x.nombre.toLowerCase() === String(pedido).toLowerCase());
        if (!e) throw new ErrorManual(`No encontré el estilo «${pedido}». Los IDs salen de estilos_de_marca sin «estilo».`);
        return `${textoDelEstilo(e)}${e.ejemplos.length ? `\n  Ejemplos: ${e.ejemplos.join(", ")}` : ""}`;
      }
      const porPieza = IDS_PIEZA.map((p) => {
        const suyos = todos.filter((e) => e.piezas.includes(p));
        return `${PIEZAS_ESTILO[p]}: ${suyos.length ? suyos.map((e) => `«${e.nombre}»${e.porDefecto ? " (por defecto)" : ""}${e.origen === "kit" ? " [del kit]" : ""} — ${METODOS_ESTILO[e.metodo]?.nombre ?? e.metodo} (${e.id})`).join("; ") : "sin estilo guardado"}`;
      });
      const temporadas = limpiarTemporadas(kit.temporadas);
      return [
        `Estilos de ${c.name}:`, ...porPieza.map((l) => `· ${l}`),
        temporadas.length ? `Temporadas: ${temporadas.map((t) => `${t.nombre} (${t.desde} → ${t.hasta}, ${t.id})`).join("; ")}.` : "Sin temporadas.",
      ].join("\n");
    },

    // Con candado: sólo llega aquí cuando ya se aprobó (worker/lib/marca/candado.js).
    async guardar_estilo({ cliente, estilo: pedido }) {
      const c = await resolverCliente(cliente);
      const fabrica = pedido?.fabrica ? await fabricaDelEspacio() : ESTILOS_FABRICA;
      if (pedido?.fabrica && !fabricaDe(pedido.fabrica, fabrica)) throw new ErrorManual(`No hay un estilo de fábrica «${pedido.fabrica}». Los que hay: ${fabrica.map((e) => `${e.id} (${e.nombre})`).join(", ")}.`);
      const estilo = pedido?.fabrica ? estiloDesdeFabrica(pedido.fabrica, kitDe(c), { porDefecto: pedido.porDefecto !== false, lista: fabrica }) : pedido;
      const limpio = limpiarEstiloMarca({ ...(estilo ?? {}), actualizado: ahora(), por: firma() });
      if (!limpio) throw new ErrorManual("El estilo necesita al menos «nombre» y «piezas» (uno o más tipos de pieza).");
      const actuales = limpiarEstilosMarca(kitDe(c).estilosMarca);
      const anterior = actuales.find((e) => e.id === limpio.id);
      // Los archivos (el motor) sólo se suben por la pantalla: un cambio por MCP conserva los que tenía.
      if (anterior) limpio.archivos = anterior.archivos;
      else limpio.archivos = [];
      const fundidos = [...actuales.filter((e) => e.id !== limpio.id), limpio];
      await guardarCatalogo(env, acceso, c, { estilosMarca: unSoloPorDefecto(fundidos, limpio) });
      return `${anterior ? "Corregido" : "Guardado"} el estilo «${limpio.nombre}» de ${c.name} (${limpio.id}).`;
    },

    async quitar_estilo({ cliente, estilo_id: id }) {
      const c = await resolverCliente(cliente);
      const actuales = limpiarEstilosMarca(kitDe(c).estilosMarca);
      const e = actuales.find((x) => x.id === id);
      if (!e) throw new ErrorManual(`${c.name} no tiene en su catálogo el estilo «${id}» (los del kit se quitan desde su sitio).`);
      await guardarCatalogo(env, acceso, c, { estilosMarca: actuales.filter((x) => x.id !== id) });
      return `Quitado el estilo «${e.nombre}» de ${c.name}.`;
    },

    async temporada({ cliente, guardar, quitar }) {
      const c = await resolverCliente(cliente);
      const actuales = limpiarTemporadas(kitDe(c).temporadas);
      if (quitar) {
        const t = actuales.find((x) => x.id === quitar);
        if (!t) throw new ErrorManual(`${c.name} no tiene la temporada «${quitar}».`);
        await guardarCatalogo(env, acceso, c, { temporadas: actuales.filter((x) => x.id !== quitar) });
        return `Quitada la temporada «${t.nombre}» de ${c.name}.`;
      }
      if (guardar) {
        const t = limpiarTemporada(guardar);
        if (!t) throw new ErrorManual("La temporada necesita nombre, desde y hasta (AAAA-MM-DD, el final no antes del principio).");
        await guardarCatalogo(env, acceso, c, { temporadas: [...actuales.filter((x) => x.id !== t.id), t] });
        return `Guardada la temporada «${t.nombre}» de ${c.name} (${t.desde} → ${t.hasta}, ${t.id}). El manual la entrega mientras esté activa.`;
      }
      return actuales.length
        ? actuales.map((t) => `· ${t.nombre} (${t.desde} → ${t.hasta}; ${t.id})${t.piezas.length ? ` para ${t.piezas.join(", ")}` : ""}: ${t.acentos}`).join("\n")
        : `${c.name} no tiene ajustes de temporada.`;
    },
  };
}
