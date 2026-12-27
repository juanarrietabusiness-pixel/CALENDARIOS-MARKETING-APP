// ============================================================
// El CATÁLOGO DE LA PLATAFORMA (puro; E1 de docs/auditoria-interfaz-2026-12.md, 0100)
//
// Los estilos que quien lleva la plataforma PUBLICA para las empresas: los suyos («pe-…»: carruseles, posts, reels con
// IA, con código, grabados…) junto a los de fábrica (`ESTILOS_FABRICA`), que también puede corregir o apagar. Cada uno se
// enciende para todos, para unos planes o para una empresa suelta. Decisión de la agencia (2026-12-27): NINGUNO lleva
// etiqueta de «básico» o «premium»; la empresa ve los suyos, sin saber que hay otros.
//
// Aquí vive lo que no toca la base: limpiar un estilo, juntar los de fábrica con las filas guardadas y decidir cuáles ve
// una empresa. Lo mismo para las PLANTILLAS de plan (qué se publica cada día): a quién se le dan y a quién no.
// La base, en worker/lib/plataforma.js («El catálogo»); quien reparte y retira, worker/lib/catalogoEstilos.js.
// ============================================================

import { ESTILOS_FABRICA, idEnCatalogo } from "./estilosFabrica.js";
import { IDS_PIEZA, IDS_METODO } from "./estilosMarca.js";

/** Los dibujos con que se enseña un estilo sin muestra propia (components/VistaEstilo.jsx). */
export const DIBUJOS_ESTILO = Object.freeze(["producto", "oferta", "editorial", "lista", "cita", "pasos", "errores", "comparar", "rejilla", "aviso", "pregunta", "cinetico", "persona"]);
export const MAX_ESTILOS_PLATAFORMA = 120;
export const MAX_ARCHIVOS_PLATAFORMA = 20;
const ID = /^pe-[a-z0-9]{4,24}$/;
const CLAVE = /^plataforma\/estilos\/pe-[a-z0-9]{4,24}\/[^/]+$/;

const linea = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const texto = (v, max) => String(v ?? "").replace(/\r/g, "").trim().slice(0, max);

export const esDePlataforma = (id) => ID.test(String(id ?? ""));
export const esDeFabrica = (id) => ESTILOS_FABRICA.some((e) => e.id === id);
export const idNuevoPlataforma = () => `pe-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

/** Un estilo de la plataforma, limpio; null sin nombre o sin tipo de pieza. Pura. */
export function limpiarEstiloPlataforma(e) {
  if (!e || typeof e !== "object") return null;
  const nombre = linea(e.nombre, 80);
  const piezas = [...new Set(Array.isArray(e.piezas) ? e.piezas.map(String) : [])].filter((p) => IDS_PIEZA.includes(p));
  if (!nombre || !piezas.length) return null;
  return {
    id: esDePlataforma(e.id) ? String(e.id) : idNuevoPlataforma(),
    nombre,
    piezas,
    dibujo: DIBUJOS_ESTILO.includes(e.dibujo) ? e.dibujo : "producto",
    frase: linea(e.frase, 140),
    cuando: linea(typeof e.cuando === "object" ? e.cuando?.texto : e.cuando, 200),
    reglas: texto(e.reglas, 2000),
    metodo: IDS_METODO.includes(e.metodo) ? e.metodo : "director",
    porDefecto: e.porDefecto === true,
    muestra: linea(e.muestra, 40),
    archivos: (Array.isArray(e.archivos) ? e.archivos : [])
      .map((a) => ({ nombre: linea(a?.nombre, 120), clave: String(a?.clave ?? ""), bytes: Number(a?.bytes) || 0 }))
      .filter((a) => a.nombre && CLAVE.test(a.clave) && !a.clave.includes(".."))
      .slice(0, MAX_ARCHIVOS_PLATAFORMA),
  };
}

/** Lo que se le puede corregir a uno de fábrica (lo demás es suyo: su id, sus tipos de pieza, su método). Pura. */
export function cambiosDeFabrica(e) {
  const c = {};
  if (linea(e?.nombre, 80)) c.nombre = linea(e.nombre, 80);
  if (linea(e?.frase, 140)) c.frase = linea(e.frase, 140);
  if (linea(e?.cuando, 200)) c.cuando = linea(e.cuando, 200);
  if (texto(e?.reglas, 2000)) c.reglas = texto(e.reglas, 2000);
  if (DIBUJOS_ESTILO.includes(e?.dibujo)) c.dibujo = e.dibujo;
  if (typeof e?.porDefecto === "boolean") c.porDefecto = e.porDefecto;
  if (linea(e?.muestra, 40)) c.muestra = linea(e.muestra, 40);
  return c;
}

const lista = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x)).filter(Boolean))].slice(0, 40);
const json = (v, respaldo) => {
  if (v && typeof v === "object") return v;
  try { return JSON.parse(v); } catch { return respaldo; }
};

/**
 * Todos los estilos del catálogo, con a quién se le dan: los propios de la plataforma primero y luego los de fábrica (con
 * lo corregido). `filas` son las de `plataforma_estilos` ({ id, datos, activo, planes, updated_at }). Pura.
 * → [{ …estilo, deFabrica, activo, planes: [ids de plan] (vacío = todos), cambiado }]
 */
export function catalogoDeEstilos(filas = []) {
  const porId = new Map(filas.map((f) => [f.id, f]));
  const propios = [];
  for (const f of filas) {
    if (!esDePlataforma(f.id)) continue;
    const e = limpiarEstiloPlataforma({ ...json(f.datos, {}), id: f.id });
    if (e) propios.push({ ...e, deFabrica: false, activo: f.activo !== 0, planes: lista(json(f.planes, [])), actualizado: String(f.updated_at ?? "") });
  }
  const fabrica = ESTILOS_FABRICA.map((base) => {
    const f = porId.get(base.id);
    const c = f ? cambiosDeFabrica(json(f.datos, {})) : {};
    return { ...base, ...c, archivos: [], muestra: c.muestra ?? "", deFabrica: true, cambiado: Object.keys(c).length > 0, activo: f ? f.activo !== 0 : true, planes: f ? lista(json(f.planes, [])) : [], actualizado: String(f?.updated_at ?? "") };
  });
  return [...propios.slice(0, MAX_ESTILOS_PLATAFORMA), ...fabrica];
}

/** ¿Se le da? La excepción de la empresa manda; si no, encendido y de su plan (sin planes = todos). Pura. */
export function seLeDa({ activo = true, planes = [] } = {}, { planId = "", excepcion = "" } = {}) {
  if (excepcion === "si") return true;
  if (excepcion === "no") return false;
  return Boolean(activo) && (!planes.length || planes.includes(String(planId ?? "")));
}

/**
 * Los estilos que ve un espacio. `todo` (la agencia) los ve todos. `excepciones`: Map id → "si" | "no". Pura.
 * Sale sin lo que es de la plataforma (a quién se le da): la empresa no sabe que hay otros.
 */
export function estilosParaEspacio(catalogo, { planId = "", excepciones = new Map(), todo = false } = {}) {
  return catalogo
    .filter((e) => todo || seLeDa(e, { planId, excepcion: excepciones.get(e.id) ?? "" }))
    .map(({ activo: _a, planes: _p, cambiado: _c, actualizado: _u, ...e }) => e);
}

/** Lo que la pantalla de una empresa necesita de cada uno para dibujarlo (sin las reglas). Pura. */
export const paraPantalla = (estilos) => estilos.map((e) => ({ id: e.id, nombre: e.nombre, piezas: e.piezas, dibujo: e.dibujo, frase: e.frase, porDefecto: Boolean(e.porDefecto), muestra: e.muestra || "" }));

/** El estilo del catálogo del que salió uno de la marca (por su id en el catálogo), o null. Pura. */
export const origenDe = (estiloDeMarca, estilos) => estilos.find((f) => idEnCatalogo(f.id) === estiloDeMarca?.id) ?? null;

/** La copia de la marca, ¿sigue como se le dio? (no le cambió las reglas ni el nombre). Pura. */
export const copiaIntacta = (copia, fuente) => Boolean(copia && fuente) && copia.reglas === texto(fuente.reglas, 2000) && copia.nombre === fuente.nombre;

/** Las PLANTILLAS de plan que NO ve un espacio. `reglas`: filas de `plataforma_plantillas`. → Set de ids. Pura. */
export function plantillasOcultas(reglas = [], { planId = "", excepciones = new Map(), todo = false } = {}) {
  if (todo) return new Set();
  const fuera = new Set();
  for (const r of reglas) {
    if (!seLeDa({ activo: r.activo !== 0, planes: lista(json(r.planes, [])) }, { planId, excepcion: excepciones.get(r.plantilla_id) ?? "" })) fuera.add(r.plantilla_id);
  }
  for (const [id, estado] of excepciones) if (estado === "no") fuera.add(id);
  return fuera;
}
