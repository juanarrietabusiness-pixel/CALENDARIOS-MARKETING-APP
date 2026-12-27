// ============================================================
// Colores de marca: del texto del ADN a un hex que la app entienda (puro)
//
// El ADN de un cliente escribe los colores como le viene: «#1E90FF»,
// «#1e9», «rgb(30, 144, 255)», «RGB 30 144 255». La ficha y la página
// de aprobación necesitan UN formato —#RRGGBB—, y un valor raro en un
// `style` no falla: el navegador lo descarta en silencio y la marca sale
// en el azul por defecto.
// ============================================================

const HEX = /#?([0-9a-f]{3}|[0-9a-f]{6})\b/i;
const RGB = /rgb\s*a?\s*\(?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i;

/** «#1e9» → «#11EE99»; «rgb(30,144,255)» → «#1E90FF»; lo demás → "". */
export function normalizarColor(texto) {
  const t = String(texto ?? "").trim();
  if (!t) return "";
  const rgb = RGB.exec(t);
  if (rgb) {
    const partes = rgb.slice(1, 4).map(Number);
    if (partes.some((n) => n > 255)) return "";
    return `#${partes.map((n) => n.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  }
  const hex = HEX.exec(t);
  if (!hex) return "";
  // Sin almohadilla sólo vale si el texto ES el código: «bad» o «cafe» son palabras.
  if (!t.includes("#") && !/^[0-9a-f]{6}$/i.test(t)) return "";
  let h = hex[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return `#${h.toUpperCase()}`;
}

const PAPELES = [
  ["principal", /princip|primari|base|dominante|main|primary/i],
  ["secundario", /secund|secondary/i],
  ["acento", /acento|accent|destac|highlight|cta/i],
];

/**
 * De una paleta [{hex, nombre, rol}] a los tres colores de la ficha. Por
 * el papel si lo dice; si no, por orden. Pura.
 */
export function tresColores(paleta = []) {
  const validos = (paleta ?? [])
    .map((c) => ({ ...c, hex: normalizarColor(c?.hex) }))
    .filter((c) => c.hex);
  const salida = { principal: "", secundario: "", acento: "" };
  const usados = new Set();
  for (const [papel, re] of PAPELES) {
    const c = validos.find((x) => !usados.has(x.hex) && re.test(`${x.rol ?? ""} ${x.nombre ?? ""}`));
    if (c) { salida[papel] = c.hex; usados.add(c.hex); }
  }
  const resto = validos.filter((c) => !usados.has(c.hex));
  for (const papel of ["principal", "secundario", "acento"]) {
    if (!salida[papel] && resto.length) salida[papel] = resto.shift().hex;
  }
  return salida;
}

/**
 * La paleta del kit con los tres colores de la marca puestos: el que ya hacía ese papel cambia de código (conserva su
 * papel) y el que falta se suma delante. Los demás colores del kit no se tocan. Pura.
 */
export function paletaConTres(paleta = [], tres = {}) {
  const lista = (paleta ?? []).map((c) => ({ ...c }));
  const nuevos = [];
  for (const [papel, re] of PAPELES) {
    const hex = normalizarColor(tres[papel]);
    if (!hex) continue;
    const c = lista.find((x) => re.test(`${x.rol ?? ""} ${x.nombre ?? ""}`));
    if (!c) nuevos.push({ hex, nombre: "", rol: papel });
    else if (normalizarColor(c.hex) !== hex) Object.assign(c, { hex, nombre: "" });
  }
  // Un color que ya estaba sin papel y ahora lo tiene no sale dos veces.
  return [...nuevos, ...lista.filter((c) => !nuevos.some((n) => n.hex === normalizarColor(c.hex)))];
}

const saturacion = ([r, g, b]) => { const x = Math.max(r, g, b); return x ? (x - Math.min(r, g, b)) / x : 0; };
const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const aHex = (c) => `#${c.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/**
 * Los colores de un logo, de sus píxeles (RGBA seguidos, los de un `getImageData`): los que de verdad se ven, de más a
 * menos, sin lo transparente ni el papel blanco, y juntando los casi iguales (el borde suavizado de las letras). → hasta
 * `maximo` hex. Pura: no gasta IA.
 */
export function coloresDePixeles(datos, maximo = 5) {
  const cubos = new Map();
  let total = 0;
  for (let i = 0; i + 3 < (datos?.length ?? 0); i += 4) {
    if (datos[i + 3] < 200) continue;
    const c = [datos[i], datos[i + 1], datos[i + 2]];
    if (Math.min(...c) > 238) continue;
    const k = c.map((n) => n >> 5).join(",");
    const v = cubos.get(k) ?? { n: 0, s: [0, 0, 0] };
    v.n += 1;
    c.forEach((x, j) => { v.s[j] += x; });
    cubos.set(k, v);
    total += 1;
  }
  const grupos = [];
  for (const v of [...cubos.values()].sort((a, b) => b.n - a.n)) {
    const c = v.s.map((x) => x / v.n);
    const g = grupos.find((x) => distancia(x.c, c) < 60);
    if (g) g.n += v.n;
    else grupos.push({ c, n: v.n });
  }
  // Un color vivo cuenta más que un gris: es el de la marca, aunque ocupe menos.
  return grupos.filter((g) => g.n >= total * 0.02).sort((a, b) => b.n * (0.4 + saturacion(b.c)) - a.n * (0.4 + saturacion(a.c)))
    .slice(0, maximo).map((g) => aHex(g.c));
}

/** De los colores del logo a los tres de la marca. Con uno solo, un oscuro neutro y el blanco lo acompañan. Pura. */
export function tresDelLogo(hexes = []) {
  const [a, b, c] = hexes;
  if (!a) return { principal: "", secundario: "", acento: "" };
  return { principal: a, secundario: b ?? "#FFFFFF", acento: c ?? b ?? a };
}

/** Texto claro u oscuro sobre un fondo, para que se lea. «#RRGGBB» → «#FFFFFF» o «#0B1220». */
export function textoSobre(hex) {
  const h = normalizarColor(hex);
  if (!h) return "#FFFFFF";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luz > 0.4 ? "#0B1220" : "#FFFFFF";
}

/** «#1E90FF» + 0.15 → «rgba(30, 144, 255, 0.15)». Nunca concatenar sufijos a un hex. */
export function conAlfa(hex, alfa) {
  const h = normalizarColor(hex) || "#1E90FF";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

/**
 * Los códigos de color que aparecen en un texto, sin repetir y en orden
 * de aparición. Es la red para cuando la IA no devuelve la paleta pero
 * el manual de marca sí trae los hex escritos.
 */
export function coloresDelTexto(texto, maximo = 6) {
  const vistos = [];
  for (const m of String(texto ?? "").matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgb\s*\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)/gi)) {
    const h = normalizarColor(m[0]);
    if (h && !vistos.includes(h)) vistos.push(h);
    if (vistos.length >= maximo) break;
  }
  return vistos;
}

/**
 * El mejor candidato a logo entre las imágenes del repositorio: que se
 * llame «logo», que no sea un favicon, PNG antes que WebP y JPG, y lo
 * menos anidado. null si no hay ninguno importable (SVG no se importa).
 */
export function elegirLogo(assets = []) {
  const orden = { png: 0, webp: 1, jpg: 2, jpeg: 2 };
  return (assets ?? [])
    .filter((a) => /logo/i.test(a?.name ?? "") && !/favicon|icon-\d/i.test(a.name))
    .map((a) => ({ ...a, ext: a.name.split(".").pop().toLowerCase() }))
    .filter((a) => a.ext in orden)
    .sort((a, b) => orden[a.ext] - orden[b.ext] || a.path.split("/").length - b.path.split("/").length)[0] ?? null;
}
