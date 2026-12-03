// ============================================================
// ORDENAR la galería: versiones, portadas y PROYECTOS (servidor)
//
// Lo que la galería no puede adivinar se apunta aquí, en la ficha de cada archivo:
//   · VERSIÓN DE: `ajustes.deArchivo` (el mismo enlace que las ediciones del Estudio). La galería apila la pieza con su
//     anterior y enseña la final (src/lib/estudio.js, `apilarVersiones`).
//   · PORTADA DE: `ajustes.portadaDe` (el id del video). La portada va DENTRO de la tarjeta de su video, nunca suelta.
//   · PROYECTO: una carpeta de tipo «proyecto». Un archivo suelto entra con su `carpeta_id`; un carrusel o un reel (que
//     ya es una carpeta), con su `proyecto_id` (migración 0084). Lo que entra, entra con su FAMILIA: sus versiones, sus
//     portadas y los demás renders del mismo video animado, para que una pila no quede partida entre dos sitios.
//   · LA FINAL: `ajustes.principalAt` (lo mismo que «Marcar como la final» en el visor).
//
// Lo usan `subir_a_galeria` / `confirmar_subida` (lo que Claude sube ya entra en su sitio) y `ordenar_galeria` (para lo
// que ya está suelto: propone y, sólo con `confirmado`, guarda). Nada se borra: sólo se junta.
// ============================================================

import { NULO } from "../acceso.js";
import { crearCarpeta, ponerEnProyecto } from "./galeria.js";
import { ErrorEstudio } from "./trabajos.js";
import { proponerOrden, tituloDe } from "../../../src/lib/ordenGaleria.js";

const leer = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t) ?? d; } catch { return d; }
};
const AGRUPAN = ["carrusel", "reel", "proyecto"];
/** Lo más que se toca en una llamada de `ordenar_galeria` (cada archivo es una escritura en D1). */
export const MAX_ORDEN = 120;

/** Los archivos vivos del cliente, en el formato que entiende la parte pura. */
async function fichas(acceso, clienteId) {
  const filas = await acceso.leerColumnas("estudio_archivos",
    ["id", "tipo", "prompt", "modelo", "ajustes", "carpeta_id", "usado_en", "created_at"], { client_id: clienteId, borrado_at: NULO });
  return filas.map((f) => ({
    id: f.id, tipo: f.tipo, prompt: f.prompt, modelo: f.modelo, ajustes: leer(f.ajustes, {}), carpetaId: f.carpeta_id,
    usadoEn: leer(f.usado_en, []), creado: f.created_at,
  }));
}

async function carpetasDe(acceso, clienteId) {
  return (await acceso.leerColumnas("estudio_carpetas", ["id", "nombre", "tipo", "proyecto_id"], { client_id: clienteId }))
    .map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo ?? "", proyectoId: c.proyecto_id ?? null }));
}

/**
 * La FAMILIA de unos archivos: ellos, todo lo que sale de ellos o de lo que salen (versiones, portadas, la cruda de la
 * plantilla) y los demás renders del mismo video animado. Pura.
 */
export function familia(archivos = [], ids = []) {
  const dentro = new Set(ids);
  const padres = (a) => [a.ajustes?.deArchivo, a.ajustes?.portadaDe, a.ajustes?.plantilla?.origenId].filter(Boolean);
  for (let vuelta = 0; vuelta < 12; vuelta++) {
    const antes = dentro.size;
    const videos = new Set(archivos.filter((a) => dentro.has(a.id) && a.modelo === "video-animado" && a.ajustes?.videoId).map((a) => a.ajustes.videoId));
    for (const a of archivos) {
      if (dentro.has(a.id)) { for (const p of padres(a)) if (archivos.some((x) => x.id === p)) dentro.add(p); continue; }
      if (padres(a).some((p) => dentro.has(p))) dentro.add(a.id);
      else if (a.modelo === "video-animado" && videos.has(a.ajustes?.videoId)) dentro.add(a.id);
    }
    if (dentro.size === antes) break;
  }
  return [...dentro];
}

/** La carpeta de un proyecto por su nombre: la que ya hay, o una nueva. */
export async function proyectoPorNombre(acceso, clienteId, nombre) {
  const limpio = String(nombre ?? "").trim();
  if (!limpio) throw new ErrorEstudio("Ponle un nombre al proyecto.", 400);
  return crearCarpeta(acceso, clienteId, limpio, { tipo: "proyecto", reusar: true });
}

async function cambiarAjustes(acceso, clienteId, a, cambios, extra = {}) {
  const ajustes = { ...a.ajustes };
  for (const [k, v] of Object.entries(cambios)) { if (v === null) delete ajustes[k]; else ajustes[k] = v; }
  a.ajustes = ajustes;
  await acceso.actualizar("estudio_archivos", { id: a.id, client_id: clienteId }, { ajustes: JSON.stringify(ajustes), ...extra, updated_at: new Date().toISOString() });
}

/**
 * Mete en un proyecto unos archivos (con su familia) y unas carpetas (carruseles o reels). Un archivo que vive en un
 * carrusel o un reel no se saca de ahí: entra su carpeta entera. → { archivos, carpetas } (cuántos entraron).
 */
async function meterEnProyecto(acceso, clienteId, proyectoId, { archivos: ids = [], carpetas: idsCarpetas = [] }, ctx) {
  const porCarpeta = new Map(ctx.carpetas.map((c) => [c.id, c]));
  const meter = new Set(idsCarpetas);
  let n = 0;
  for (const id of familia(ctx.archivos, ids)) {
    const a = ctx.archivos.find((x) => x.id === id);
    if (!a || a.carpetaId === proyectoId) continue;
    const suya = porCarpeta.get(a.carpetaId);
    if (suya && ["carrusel", "reel"].includes(suya.tipo)) { meter.add(suya.id); continue; }
    await acceso.actualizar("estudio_archivos", { id, client_id: clienteId }, { carpeta_id: proyectoId, updated_at: new Date().toISOString() });
    a.carpetaId = proyectoId;
    n++;
  }
  let m = 0;
  for (const id of meter) {
    const c = porCarpeta.get(id);
    if (!c || c.proyectoId === proyectoId) continue;
    await ponerEnProyecto(acceso, clienteId, id, proyectoId);
    c.proyectoId = proyectoId;
    m++;
  }
  return { archivos: n, carpetas: m };
}

/**
 * Pone UN archivo en su sitio al subirlo: versión de otro, portada de un video y/o en un proyecto. La versión y la
 * portada van a la carpeta de lo que acompañan (si vive en un carrusel, un reel o un proyecto), así la pila no se parte.
 * → frases de lo que se hizo (para la respuesta de la herramienta).
 */
export async function colocarArchivo(acceso, clienteId, archivoId, { versionDe = "", portadaDe = "", proyecto = "" } = {}) {
  if (!versionDe && !portadaDe && !proyecto) return [];
  const ctx = { archivos: await fichas(acceso, clienteId), carpetas: await carpetasDe(acceso, clienteId) };
  const a = ctx.archivos.find((x) => x.id === archivoId);
  if (!a) return [];
  const dicho = [];
  const otro = (id, que) => {
    const x = ctx.archivos.find((y) => y.id === String(id));
    if (!x) throw new ErrorEstudio(`No encontré en la galería ${que} ${id}.`, 404);
    return x;
  };
  const aSuCarpeta = (x) => {
    const c = ctx.carpetas.find((y) => y.id === x.carpetaId);
    return c && AGRUPAN.includes(c.tipo) && a.carpetaId !== c.id ? { carpeta_id: c.id } : {};
  };
  if (versionDe) {
    const anterior = otro(versionDe, "la pieza");
    if (anterior.id === a.id) throw new ErrorEstudio("Una pieza no puede ser versión de sí misma.", 400);
    const mover = aSuCarpeta(anterior);
    await cambiarAjustes(acceso, clienteId, a, { deArchivo: anterior.id }, mover);
    if (mover.carpeta_id) a.carpetaId = mover.carpeta_id;
    dicho.push(`Es la versión nueva de «${tituloDe(anterior).slice(0, 60)}»: la galería las enseña en UNA tarjeta.`);
  }
  if (portadaDe) {
    const video = otro(portadaDe, "el video");
    if (video.tipo !== "video") throw new ErrorEstudio("«portada_de» tiene que ser un VIDEO de la galería.", 400);
    if (a.tipo !== "imagen") throw new ErrorEstudio("Sólo una imagen puede ser la portada de un video.", 400);
    const mover = aSuCarpeta(video);
    await cambiarAjustes(acceso, clienteId, a, { portadaDe: video.id }, mover);
    if (mover.carpeta_id) a.carpetaId = mover.carpeta_id;
    dicho.push(`Es la portada de «${tituloDe(video).slice(0, 60)}»: va dentro de la tarjeta de ese video.`);
  }
  if (proyecto) {
    const p = await proyectoPorNombre(acceso, clienteId, proyecto);
    if (!ctx.carpetas.some((c) => c.id === p.id)) ctx.carpetas.push({ ...p, proyectoId: null });
    await meterEnProyecto(acceso, clienteId, p.id, { archivos: [a.id] }, ctx);
    dicho.push(`Está en el proyecto «${p.nombre}».`);
  }
  return dicho;
}

const ids = (x) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);

/** El plan limpio que manda Claude (o el propuesto): versiones, portadas y proyectos. */
function planLimpio({ versiones = [], portadas = [], proyectos = [] } = {}) {
  return {
    versiones: (Array.isArray(versiones) ? versiones : []).map((v) => ({ archivos: ids(v?.archivos), final: v?.final ? String(v.final) : "" }))
      .filter((v) => v.archivos.length >= 2 || (v.archivos.length === 1 && v.final)),
    portadas: (Array.isArray(portadas) ? portadas : []).map((p) => ({ portada: String(p?.portada ?? ""), video: String(p?.video ?? "") }))
      .filter((p) => p.portada && p.video),
    proyectos: (Array.isArray(proyectos) ? proyectos : []).map((p) => ({ nombre: String(p?.nombre ?? "").trim().slice(0, 40), archivos: ids(p?.archivos), carpetas: ids(p?.carpetas) }))
      .filter((p) => p.nombre && (p.archivos.length || p.carpetas.length)),
  };
}

/**
 * Lo que va a pasar con un plan, en frases, y los problemas (ids que no están, una portada que no es imagen…). Pura
 * salvo por los nombres. → { frases, problemas, toques }
 */
export function describirPlan(plan, archivos = [], carpetas = []) {
  const porId = new Map(archivos.map((a) => [a.id, a]));
  const nombre = (id) => (porId.has(id) ? `«${tituloDe(porId.get(id)).slice(0, 70) || id}»` : null);
  const problemas = [];
  const falta = (id) => { if (!porId.has(id)) problemas.push(`No está en la galería (o está en la papelera): ${id}.`); };
  const frases = [];
  let toques = 0;
  for (const v of plan.versiones) {
    v.archivos.forEach(falta);
    if (v.final && !v.archivos.includes(v.final)) { falta(v.final); }
    const final = v.final || v.archivos.at(-1);
    frases.push(`VERSIONES (de la más vieja a la más nueva): ${v.archivos.map((id) => nombre(id) ?? id).join(" → ")}. La final: ${nombre(final) ?? final}.`);
    toques += v.archivos.length;
  }
  for (const p of plan.portadas) {
    falta(p.portada); falta(p.video);
    if (porId.get(p.portada) && porId.get(p.portada).tipo !== "imagen") problemas.push(`${nombre(p.portada)} no es una imagen: no puede ser portada.`);
    if (porId.get(p.video) && porId.get(p.video).tipo !== "video") problemas.push(`${nombre(p.video)} no es un video.`);
    frases.push(`PORTADA: ${nombre(p.portada) ?? p.portada} va con el video ${nombre(p.video) ?? p.video}.`);
    toques++;
  }
  for (const p of plan.proyectos) {
    p.archivos.forEach(falta);
    for (const c of p.carpetas) {
      const x = carpetas.find((y) => y.id === c);
      if (!x) problemas.push(`No hay ninguna carpeta con el id ${c}.`);
      else if (!["carrusel", "reel"].includes(x.tipo)) problemas.push(`La carpeta «${x.nombre}» no es un carrusel ni un reel: en un proyecto entran ésos y archivos sueltos.`);
    }
    const reels = p.carpetas.map((c) => carpetas.find((y) => y.id === c)?.nombre).filter(Boolean);
    const fam = familia(archivos, p.archivos);
    frases.push(`PROYECTO «${p.nombre}»: ${p.archivos.length} archivo${p.archivos.length === 1 ? "" : "s"}`
      + `${fam.length > p.archivos.length ? ` (con sus versiones y portadas, ${fam.length})` : ""}${reels.length ? ` y ${reels.length} reel${reels.length === 1 ? "" : "s"} o carrusel${reels.length === 1 ? "" : "es"} (${reels.map((r) => `«${r}»`).join(", ")})` : ""}.`);
    toques += fam.length + p.carpetas.length;
  }
  return { frases, problemas: [...new Set(problemas)], toques };
}

/** Aplica un plan ya validado. → resumen en frases. */
async function aplicarPlan(acceso, clienteId, plan, ctx) {
  const porId = new Map(ctx.archivos.map((a) => [a.id, a]));
  const hecho = [];
  for (const v of plan.versiones) {
    const pila = v.archivos.map((id) => porId.get(id)).filter(Boolean);
    for (let i = 1; i < pila.length; i++) {
      if (pila[i].ajustes?.deArchivo !== pila[i - 1].id) await cambiarAjustes(acceso, clienteId, pila[i], { deArchivo: pila[i - 1].id });
    }
    const final = porId.get(v.final || v.archivos.at(-1));
    if (final) {
      for (const a of pila) if (a !== final && a.ajustes?.principalAt) await cambiarAjustes(acceso, clienteId, a, { principalAt: null });
      await cambiarAjustes(acceso, clienteId, final, { principalAt: new Date().toISOString() });
    }
    hecho.push(`${pila.length} versiones en una tarjeta.`);
  }
  for (const p of plan.portadas) {
    const img = porId.get(p.portada);
    if (img) await cambiarAjustes(acceso, clienteId, img, { portadaDe: p.video });
  }
  if (plan.portadas.length) hecho.push(`${plan.portadas.length} portada${plan.portadas.length === 1 ? "" : "s"} con su video.`);
  for (const p of plan.proyectos) {
    const c = await proyectoPorNombre(acceso, clienteId, p.nombre);
    if (!ctx.carpetas.some((x) => x.id === c.id)) ctx.carpetas.push({ ...c, proyectoId: null });
    const r = await meterEnProyecto(acceso, clienteId, c.id, p, ctx);
    hecho.push(`Proyecto «${c.nombre}»: entraron ${r.archivos} archivo${r.archivos === 1 ? "" : "s"} y ${r.carpetas} reel${r.carpetas === 1 ? "" : "s"} o carrusel${r.carpetas === 1 ? "" : "es"}.`);
  }
  return hecho;
}

/**
 * `ordenar_galeria`. Sin plan: lo que se adivina por los nombres (para enseñárselo a la persona). Con plan y sin
 * `confirmado`: lo que va a pasar. Con `confirmado`: lo guarda. → texto.
 */
export async function ordenarGaleria(acceso, cliente, { versiones, portadas, proyectos, confirmado = false } = {}) {
  const ctx = { archivos: await fichas(acceso, cliente.id), carpetas: await carpetasDe(acceso, cliente.id) };
  let plan = planLimpio({ versiones, portadas, proyectos });
  const vacio = !plan.versiones.length && !plan.portadas.length && !plan.proyectos.length;
  if (vacio) {
    const propuesta = proponerOrden(ctx.archivos, ctx.carpetas);
    if (!propuesta.versiones.length && !propuesta.portadas.length) {
      return `En la galería de ${cliente.name} no veo versiones ni portadas sueltas por sus nombres. Para juntar un proyecto, pásame «proyectos» con sus archivos y sus reels.`;
    }
    plan = planLimpio({ versiones: propuesta.versiones, portadas: propuesta.portadas });
    const { frases } = describirPlan(plan, ctx.archivos, ctx.carpetas);
    return [
      `Esto es lo que se lee en los NOMBRES de la galería de ${cliente.name} (nada está guardado todavía):`,
      ...frases.map((f) => `· ${f}`),
      "",
      "Enséñaselo a la persona. Puedes quitar o cambiar lo que no cuadre y añadir «proyectos» (un nombre, sus archivos y sus reels: los ids de las carpetas salen en ver_estudio). Con su «sí», llama otra vez con el plan y confirmado=true.",
      `PLAN: ${JSON.stringify({ versiones: plan.versiones, portadas: plan.portadas })}`,
    ].join("\n");
  }
  const { frases, problemas, toques } = describirPlan(plan, ctx.archivos, ctx.carpetas);
  if (problemas.length) return ["No guardé nada: hay que corregir el plan.", ...problemas.map((p) => `· ${p}`)].join("\n");
  if (toques > MAX_ORDEN) return `No guardé nada: el plan toca ${toques} archivos y lo más son ${MAX_ORDEN} por llamada. Pártelo en dos.`;
  if (!confirmado) {
    return [`Esto es lo que voy a hacer en la galería de ${cliente.name} (nada se borra, sólo se junta):`, ...frases.map((f) => `· ${f}`), "", "Con el «sí» de la persona, repite la MISMA llamada con confirmado=true."].join("\n");
  }
  const hecho = await aplicarPlan(acceso, cliente.id, plan, ctx);
  return [`Listo, la galería de ${cliente.name} está ordenada:`, ...hecho.map((h) => `· ${h}`), "Nada se borró: las versiones de antes siguen dentro de cada tarjeta."].join("\n");
}

export const DEFINICION_ORDENAR = Object.freeze({
  name: "ordenar_galeria",
  description:
    "Ordena la GALERÍA de un cliente sin borrar nada: junta las VERSIONES de una pieza en una sola tarjeta (con la final al frente), pone cada " +
    "PORTADA con su video y mete en un PROYECTO (una carpeta que la galería enseña como una tarjeta) los videos, portadas y reels de una canción o " +
    "una campaña. Sin plan, PROPONE lo que se lee en los nombres («… v1», «… v2», «Portada …»). Con plan y sin confirmado, dice lo que va a hacer. " +
    "Enséñaselo a la persona y, sólo con su «sí», repite la llamada con confirmado=true. Lo que subas nuevo, súbelo ya en su sitio con " +
    "subir_a_galeria (version_de, portada_de, proyecto). No gasta IA.",
  inputSchema: {
    type: "object",
    properties: {
      cliente: { type: "string", description: "Nombre del cliente (o su id)." },
      versiones: {
        type: "array",
        description: "Pilas de versiones de UNA pieza: sus ids de la galería, de la más vieja a la más nueva, y cuál es la final (si no, la última).",
        items: { type: "object", properties: { archivos: { type: "array", items: { type: "string" } }, final: { type: "string" } }, required: ["archivos"] },
      },
      portadas: {
        type: "array",
        description: "Cada portada (una imagen) con el video del que es portada.",
        items: { type: "object", properties: { portada: { type: "string" }, video: { type: "string" } }, required: ["portada", "video"] },
      },
      proyectos: {
        type: "array",
        description: "Proyectos: un nombre (si ya existe, se usa ése), los ids de sus archivos sueltos (entran con sus versiones y portadas) y los ids de sus carpetas de reel o carrusel (las de ver_estudio).",
        items: {
          type: "object",
          properties: { nombre: { type: "string" }, archivos: { type: "array", items: { type: "string" } }, carpetas: { type: "array", items: { type: "string" } } },
          required: ["nombre"],
        },
      },
      confirmado: { type: "boolean", description: "true SÓLO tras el «sí» de la persona al plan que le enseñaste." },
    },
    required: ["cliente"],
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
});

export function crearHerramientaOrdenar({ acceso, resolverCliente }) {
  return {
    async ordenar_galeria({ cliente, versiones, portadas, proyectos, confirmado }) {
      const c = await resolverCliente(cliente);
      return ordenarGaleria(acceso, c, { versiones, portadas, proyectos, confirmado: confirmado === true });
    },
  };
}
