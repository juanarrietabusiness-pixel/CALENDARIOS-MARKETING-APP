// ============================================================
// ¿Se ve bien esta portada en el feed? (puro: lo comparten el navegador —portadaNavegador.js, al programar— y el
// Container —container/portada.mjs, cuando programa el servidor y justo antes de publicar—; así opinan lo mismo)
//
// Un reel sin portada sale en Instagram con su PRIMER cuadro, que en un video que abre con un fundido es negro. Aquí se
// mide un cuadro (o la imagen de portada) al tamaño con el que se ve en la cuadrícula del perfil (`ANCHO_MEDIDA`) y se
// dice si está:
//   · «negra»: casi ningún píxel se distingue del negro;
//   · «lisa»: un solo color, sin nada que ver (el blanco de un destello, el fondo antes de que entre nada);
//   · «borrosa»: desenfocada o a mitad de una transición. Se mide volviéndola a desenfocar (Crété y otros, 2007): una
//     imagen nítida cambia mucho, una que ya estaba borrosa casi nada. No depende del contraste ni de los colores.
// Los umbrales son prudentes a propósito: una pieza oscura con su texto, o una foto con el fondo desenfocado, pasan.
// ============================================================

/** El ancho al que se mide: el de un cuadro del perfil en un teléfono. */
export const ANCHO_MEDIDA = 360;
/** Con qué cuadro se compara cada uno para saber si está a mitad de una transición (segundos después). */
export const UN_POCO_DESPUES = 0.25;
/** Cuántos cuadros se miran para escoger el mejor. */
export const CUANTOS_CUADROS = 14;

const LUZ_VISIBLE = 48;
/** Con menos de esto de la imagen por encima del negro, es negra. */
const MIN_VISIBLE = 0.02;
/** Desviación de la luz por debajo de la cual no hay nada que ver. */
const MIN_CONTRASTE = 5;
/** Cuánto se queda igual al volver a desenfocarla (0 nítida … 1 borrosa). */
export const MAX_BORROSO = 0.62;

/** El desenfoque en una dirección: `paso` es la distancia entre vecinos y `fuera(i)` dice qué píxeles no lo tienen. */
function borrosoEn(luz, w, h, vertical) {
  const paso = vertical ? w : 1;
  const largo = vertical ? h : w;
  const lineas = vertical ? w : h;
  const salto = vertical ? 1 : w;
  const R = 4;
  let suma = 0;
  let queda = 0;
  for (let l = 0; l < lineas; l++) {
    const base = l * salto;
    let anterior = null;
    // La media móvil de 2R+1 píxeles de la línea.
    let media = 0;
    for (let k = 0; k < 2 * R + 1; k++) media += luz[base + k * paso];
    for (let k = R; k < largo - R; k++) {
      if (k > R) media += luz[base + (k + R) * paso] - luz[base + (k - R - 1) * paso];
      const m = media / (2 * R + 1);
      if (anterior !== null) {
        const d = Math.abs(luz[base + k * paso] - luz[base + (k - 1) * paso]);
        const dm = Math.abs(m - anterior);
        suma += d;
        queda += Math.max(0, d - dm);
      }
      anterior = m;
    }
  }
  return suma > 0 ? (suma - queda) / suma : 1;
}

/**
 * Lo que mide una imagen (sus bytes RGBA, a unos `ANCHO_MEDIDA` px de ancho) → { visible, contraste, borroso, problema }.
 * `problema`: «negra», «lisa», «borrosa» o "" si se ve bien. Con `despues` (los bytes del cuadro `UN_POCO_DESPUES` s más
 * tarde), también `movimiento`: cuánto cambia (0–1). Una barra que cruza la pantalla es nítida, pero tapa la pieza. Pura.
 */
export function medirPortada(rgba, w, h, despues = null) {
  const n = w * h;
  const luz = new Float32Array(n);
  let suma = 0;
  let suma2 = 0;
  let visibles = 0;
  for (let i = 0; i < n; i++) {
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    luz[i] = y;
    suma += y;
    suma2 += y * y;
    if (y > LUZ_VISIBLE) visibles++;
  }
  const media = suma / n;
  const contraste = Math.sqrt(Math.max(0, suma2 / n - media * media));
  const visible = visibles / n;
  const borroso = w > 24 && h > 24 ? Math.max(borrosoEn(luz, w, h, false), borrosoEn(luz, w, h, true)) : 0;
  const problema = visible < MIN_VISIBLE ? "negra" : contraste < MIN_CONTRASTE ? "lisa" : borroso > MAX_BORROSO ? "borrosa" : "";
  let movimiento = 0;
  if (despues && despues.length >= n * 4) {
    // El canal verde de uno de cada siete píxeles: basta para saber si la escena está cambiando.
    let cambio = 0;
    let vistos = 0;
    for (let i = 1; i < n * 4; i += 28) { cambio += Math.abs(rgba[i] - despues[i]); vistos++; }
    movimiento = cambio / vistos / 255;
  }
  return { visible, contraste, borroso, movimiento, problema };
}

/** Los segundos que se miran de un video: repartidos, sin el arranque ni el final (fundidos y cierres). Pura. */
export function segundosCandidatos(duracion, cuantos = CUANTOS_CUADROS) {
  const d = Number(duracion) || 0;
  if (d <= 0.4) return [0];
  return Array.from({ length: cuantos }, (_, i) => Math.round((d * (0.04 + (0.88 * i) / (cuantos - 1))) * 1000) / 1000);
}

/**
 * Cuánto vale un cuadro de portada: nítido, con contraste, sin quedarse a oscuras y quieto (no a mitad de una transición).
 * A igualdad, el de antes (`avance`,
 * 0–1): al final suele estar el cierre con el logo, que se repite en todos los videos. Pura.
 */
export function notaDePortada(m, avance = 0) {
  return (1 - m.borroso) * 0.6 + Math.min(1, m.contraste / 64) * 0.3 + Math.min(1, m.visible / 0.6) * 0.1 - avance * 0.12
    - Math.min(1, (m.movimiento ?? 0) / 0.08) * 0.5;
}

/**
 * El mejor cuadro de los medidos (`[{ segundo, medida }]`): el de más nota entre los que se ven bien; si ninguno se ve
 * bien, el de más nota de todos (y su `medida.problema` lo dice). null sin cuadros. Pura.
 */
export function mejorCuadro(cuadros = []) {
  const buenos = cuadros.filter((c) => !c.medida.problema);
  const lista = buenos.length ? buenos : cuadros;
  const fin = Math.max(0.001, ...cuadros.map((c) => c.segundo));
  const nota = (c) => notaDePortada(c.medida, c.segundo / fin);
  return lista.reduce((m, c) => (!m || nota(c) > nota(m) ? c : m), null);
}

/**
 * Qué se hace con la portada, en el navegador y en el servidor igual. `mirar`: { medirPropia() → medida de la imagen de
 * portada que lleva, medirCuadro(segundo) → medida | null, duracion, guardar(segundo) → el `src` del cuadro ya guardado }.
 * `forzar`: nadie está mirando (el lote, la hora de publicar): la portada que no sirve se cambia; si no, se queda con su
 * problema apuntado y `revisarPublicacion` no la deja programar. → la publicación con su `portadaRevision`.
 */
export async function conPortadaRevisada(post, video, mirar, { forzar = false } = {}) {
  const portada = typeof post.portada === "string" ? post.portada : "";
  const inicio = (await mirar.medirCuadro(0))?.problema ?? "";
  const apuntar = (extra) => ({ video: video.src, portada: "", auto: false, problema: "", inicio, ...extra });
  let propia = null;
  if (portada) {
    propia = await mirar.medirPropia(portada);
    if (!propia.problema || !forzar) return { ...post, portadaRevision: apuntar({ portada, problema: propia.problema }) };
  }
  const medir = async (segundo) => ({ segundo, medida: await mirar.medirCuadro(segundo) });
  // El fotograma que ya estaba elegido (`portadaMs`), si se ve bien; si no, el mejor del video.
  const elegido = !portada && Number.isFinite(post.portadaMs) ? await medir(Math.max(0, post.portadaMs) / 1000) : null;
  let mejor = elegido?.medida && !elegido.medida.problema ? elegido : null;
  if (!mejor) {
    const cuadros = [];
    for (const s of segundosCandidatos(mirar.duracion)) cuadros.push(await medir(s));
    mejor = mejorCuadro(cuadros.filter((c) => c.medida));
  }
  if (!mejor) throw new Error("no se pudo leer ningún fotograma del video");
  // Ninguno mejor que la que había: se queda la suya, y se dice.
  if (portada && mejor.medida.problema) return { ...post, portadaRevision: apuntar({ portada, auto: true, problema: propia.problema }) };
  const src = await mirar.guardar(mejor.segundo);
  return {
    ...post, portada: src, portadaMs: Math.round(mejor.segundo * 1000), portadaEncuadre: 0,
    portadaRevision: apuntar({ portada: src, auto: true, problema: mejor.medida.problema, ...(portada ? { antes: portada } : {}) }),
  };
}

/** De una publicación preparada (`nueva`), lo de su portada que cambió respecto a `antes`: es lo que se guarda. Pura. */
export const conSuPortada = (nueva, antes) => Object.fromEntries(
  ["portada", "portadaMs", "portadaEncuadre", "portadaRevision"].filter((k) => nueva?.[k] !== antes?.[k]).map((k) => [k, nueva[k]]),
);
