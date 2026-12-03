// ============================================================
// ORDENAR la galería de lo que ya hay: qué versiones y qué portadas se adivinan POR EL NOMBRE
//
// La galería ya junta sola lo que tiene un enlace seguro (lib/estudio.js, `apilarVersiones`): las ediciones con
// `deArchivo`, los renders de un mismo video animado y la portada puesta en la misma publicación que su video. Lo que
// Claude subía de fuera no tenía ningún enlace: «En vivo · Declaro sobre ti · v1 / v2 / v3» eran tres tarjetas. Esto
// PROPONE (no aplica) las pilas que se leen en los títulos; `ordenar_galeria` las enseña y sólo con el «sí» de la
// persona las guarda (worker/lib/estudio/ordenGaleria.js). Adivinar por el título puede equivocarse: por eso se propone.
//
// Pura: la usan el Worker y los tests.
// ============================================================

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Una marca de versión: «v2», «(v3)», «V12». */
const VERSION = /\(?\bv\d{1,2}\b/i;

/** El título de una pieza (el que le puso quien la subió, o su pedido). */
export const tituloDe = (a) => String(a?.ajustes?.titulo || a?.prompt || "").trim();

/** ¿El título dice que es una versión («· v3», «(v2)»)? */
export const tieneVersion = (t) => VERSION.test(sinTildes(t));

/** El número de versión del título (1 si no lo dice). */
export function numeroDeVersion(t) {
  const m = sinTildes(t).match(/\bv(\d{1,2})\b/i);
  return m ? Number(m[1]) : 1;
}

/**
 * La RAÍZ del título: lo que comparten las versiones de una misma pieza. Se corta en la marca de versión (lo que va
 * detrás es la nota de esa versión: «v2 sin IA», «v3 letra corregida») y se quitan duraciones y medidas.
 * «En vivo · Declaro sobre ti · v3 (62 s)» → «en vivo · declaro sobre ti». Pura.
 */
export function raizDeTitulo(t) {
  let s = sinTildes(t).toLowerCase();
  const corte = s.search(VERSION);
  if (corte >= 0) s = s.slice(0, corte);
  return s
    .replace(/\(\s*\d{2,4}\s*x\s*\d{2,4}\s*\)/g, "")
    .replace(/\(\s*\d+(?:[:,.]\d+)?\s*s\s*\)/g, "")
    .replace(/[·\-–—|]\s*\d+(?:[:,.]\d+)?\s*s\s*$/g, "")
    .replace(/\s+/g, " ")
    .replace(/[\s·\-–—|,(]+$/g, "")
    .trim();
}

/** La raíz de una PORTADA: sin «portada», «YouTube», «reel», «miniatura» ni medidas. «Un buen pastor · Portada reel» → «un buen pastor». */
export function raizDePortada(t) {
  return raizDeTitulo(sinTildes(t).replace(/\b(portada|miniatura|thumbnail|youtube|reel)\b/gi, " "))
    .replace(/(^|·)\s*·/g, "$1").replace(/^[\s·]+|[\s·]+$/g, "").replace(/\s+/g, " ").trim();
}

const esPortadaPorNombre = (a) => a.tipo === "imagen" && /\b(portada|miniatura|thumbnail)\b/i.test(sinTildes(tituloDe(a)));

/**
 * Lo que se propone ordenar. `archivos`: los de la galería (como los da `archivoPublico`); `carpetas`: las del cliente.
 * Sólo lo SUELTO (lo de un carrusel, un reel o un proyecto ya está agrupado) y sin enlace (`deArchivo`, `portadaDe`).
 * → { versiones: [{ raiz, archivos: [ids, de la más vieja a la más nueva], final }], portadas: [{ portada, video }] }
 *   `final`: la que usa una publicación (la más nueva de ésas); si ninguna, la más nueva.
 */
export function proponerOrden(archivos = [], carpetas = []) {
  const agrupadas = new Set(carpetas.filter((c) => ["carrusel", "reel", "proyecto"].includes(c.tipo)).map((c) => c.id));
  const sueltas = archivos.filter((a) => !a.borradoAt && !agrupadas.has(a.carpetaId) && (a.tipo === "video" || a.tipo === "imagen"));
  const libres = sueltas.filter((a) => !a.ajustes?.deArchivo && !a.ajustes?.portadaDe && !a.ajustes?.plantilla?.origenId);
  const porFecha = (x, y) => String(x.creado).localeCompare(String(y.creado));

  // Las versiones: misma raíz, mismo tipo, y al menos una dice «vN» (dos piezas que sólo se llaman igual no se juntan).
  const grupos = new Map();
  for (const a of libres) {
    const raiz = esPortadaPorNombre(a) ? `portada:${raizDePortada(tituloDe(a))}` : raizDeTitulo(tituloDe(a));
    if (!raiz || raiz.length < 4) continue;
    const k = `${a.tipo}|${raiz}`;
    grupos.set(k, [...(grupos.get(k) ?? []), a]);
  }
  const versiones = [];
  for (const [k, lista] of grupos) {
    if (lista.length < 2 || !lista.some((a) => tieneVersion(tituloDe(a)))) continue;
    const orden = [...lista].sort((x, y) => numeroDeVersion(tituloDe(x)) - numeroDeVersion(tituloDe(y)) || porFecha(x, y));
    const usadas = orden.filter((a) => (a.usadoEn?.length ?? 0) > 0);
    versiones.push({ raiz: k.split("|")[1].replace(/^portada:/, ""), archivos: orden.map((a) => a.id), final: (usadas.at(-1) ?? orden.at(-1)).id });
  }

  // Las portadas: una imagen que se llama «portada» y cuya raíz es la de UN solo video (o el principio de su título).
  const videos = sueltas.filter((a) => a.tipo === "video");
  const yaEnPila = new Set(versiones.flatMap((v) => v.archivos));
  const portadas = [];
  for (const p of libres.filter(esPortadaPorNombre)) {
    if (yaEnPila.has(p.id) && !versiones.some((v) => v.final === p.id)) continue;
    const raiz = raizDePortada(tituloDe(p));
    if (raiz.length < 4) continue;
    const casan = videos.filter((v) => {
      const rv = raizDeTitulo(tituloDe(v));
      return rv === raiz || rv.startsWith(`${raiz} ·`);
    });
    // Varias versiones del MISMO video casan a la vez: la portada va con la final de esa pila.
    const pila = versiones.find((v) => casan.length && casan.every((c) => v.archivos.includes(c.id)));
    const video = pila ? pila.final : casan.length === 1 ? casan[0].id : null;
    if (video) portadas.push({ portada: p.id, video });
  }
  return { versiones, portadas };
}
