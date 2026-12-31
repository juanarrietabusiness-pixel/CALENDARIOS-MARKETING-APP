// ============================================================
// LO QUE HABÍA ANTES de un cambio de marca hecho por MCP (0109): para que todo lo que se reemplaza se pueda recuperar
//
// Un solo sitio y no uno por herramienta: `conVersionDeMarca` (lo llama worker/lib/mcp.js) mira cómo estaba el cliente,
// deja hacer y guarda SÓLO las partes que cambiaron, con su valor de antes. Así vale igual para una herramienta nueva, para
// lo que se aplica al aprobar una propuesta y para las de siempre (la voz, el léxico, los estilos).
//
// Las partes:
//   ficha     { columna: valor }  las columnas de `clients` que se corrigen (FICHA) y `logo`
//   esencial  la ficha corta entera
//   kit       { pieza: valor | null }  las piezas del kit (paleta, reglas, plantillas…) que cambiaron
//   catalogo  { lista, inventario }
//   borrador  el borrador del estudio de mercado, o null
//   nota      { id, ruta, titulo, texto, tipo, interna }  (la dan guardar_en_cerebro y borrar_nota_cerebro)
//
// `recuperar` escribe por las mismas puertas de siempre (guardarKit, guardarCatalogo, guardarNota…): sus comprobaciones
// siguen valiendo. Como pasa por aquí, también deja su versión: recuperar se puede deshacer.
// ============================================================

import { uuid, ahora } from "./ids.js";
import { kitDe, guardarKit } from "./estudio/kit.js";
import { guardarBorrador, guardarCatalogo } from "./mercado.js";
import { guardarEsencial } from "./esencial.js";
import { guardarNota } from "./cerebro/guardar.js";
import { claveDeLogo } from "./marca/logo.js";

/** Cuántas se guardan de cada cliente. */
export const MAX_VERSIONES = 60;

/** Las columnas de la ficha que se corrigen por MCP (y las que cambia el logo o los colores). */
export const FICHA = Object.freeze([
  "name", "industry", "instagram", "phone", "whatsapp", "sucursales", "direcciones", "descripcion", "valores", "audiencia", "competencia",
  "estilo_guion", "estilo_locucion", "hashtags", "ai_instructions", "primary_color", "secondary_color", "accent_color", "logo",
]);

const leerJSON = (t, d) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? d); } catch { return d; } };
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function foto(acceso, clientId) {
  const c = await acceso.leerUno("clients", { id: clientId });
  if (!c) return null;
  const m = await acceso.leerUno("mercado_clientes", { client_id: clientId });
  return {
    ficha: Object.fromEntries(FICHA.map((k) => [k, c[k] ?? null])), esencial: leerJSON(c.esencial, null), kit: kitDe(c),
    catalogo: { lista: leerJSON(m?.catalogo, []) ?? [], inventario: Boolean(m?.inventario) }, borrador: leerJSON(m?.borrador, null),
  };
}

/** Lo que cambió entre dos fotos, con su valor de ANTES. Null si nada. Pura. */
export function loDeAntes(antes, despues) {
  if (!antes || !despues) return null;
  const s = {};
  const piezas = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !igual(a[k], b[k])).map((k) => [k, a[k] ?? null]));
  const ficha = piezas(antes.ficha, despues.ficha);
  if (Object.keys(ficha).length) s.ficha = ficha;
  if (!igual(antes.esencial, despues.esencial)) s.esencial = antes.esencial;
  const kit = piezas(antes.kit, despues.kit);
  if (Object.keys(kit).length) s.kit = kit;
  if (!igual(antes.catalogo, despues.catalogo)) s.catalogo = antes.catalogo;
  if (!igual(antes.borrador, despues.borrador)) s.borrador = antes.borrador;
  return Object.keys(s).length ? s : null;
}

/** Guarda una versión y suelta las más viejas de ese cliente. */
export async function guardarVersion(acceso, clientId, { herramienta, resumen = "", antes, por = "" }) {
  const id = uuid();
  await acceso.insertar("versiones_marca", {
    id, client_id: clientId, herramienta, resumen: String(resumen).slice(0, 300), antes: JSON.stringify(antes), por: String(por).slice(0, 80), created_at: ahora(),
  });
  const viejas = (await acceso.leerColumnas("versiones_marca", ["id"], { client_id: clientId }, "created_at desc", MAX_VERSIONES + 20)).slice(MAX_VERSIONES);
  for (const v of viejas) await acceso.borrar("versiones_marca", { id: v.id });
  return id;
}

const notaEntera = (n) => ({ id: n.id, ruta: n.ruta, titulo: n.titulo, texto: n.texto, tipo: n.tipo, interna: Boolean(Number(n.interna)) });

/** Una nota que se va a BORRAR: aquí sí lanza si no se pudo guardar, para no borrar lo que no se podría recuperar. */
export const guardarNotaBorrada = (acceso, clientId, nota, datos) => guardarVersion(acceso, clientId, { ...datos, antes: { nota: notaEntera(nota) } });

/** Una nota del cerebro que se reemplaza, entera. No puede tumbar el guardado: la nota nueva ya entró. */
export async function guardarVersionDeNota(acceso, clientId, previa, datos) {
  const nota = notaEntera(previa);
  await guardarVersion(acceso, clientId, { ...datos, antes: { nota } }).catch((e) => console.error("versiones: no se pudo guardar la nota de antes", clientId, e));
}

/** Hace el cambio y deja guardado lo que había. Si apuntarlo falla, el cambio ya entró: no se le dice a nadie que falló. */
export async function conVersionDeMarca(acceso, clientId, datos, hacer) {
  const antes = await foto(acceso, clientId);
  const r = await hacer();
  try {
    const partes = loDeAntes(antes, await foto(acceso, clientId));
    if (partes) await guardarVersion(acceso, clientId, { ...datos, antes: partes });
  } catch (e) {
    console.error("versiones: no se pudo guardar lo de antes", clientId, e);
  }
  return r;
}

const NOMBRES = { ficha: "la ficha", esencial: "lo esencial", kit: "el kit de marca", catalogo: "el catálogo", borrador: "el borrador del estudio" };

/** Qué guarda una versión, en palabras. Pura. */
export function partesDe(antes = {}) {
  return Object.keys(antes).map((k) => (k === "nota" ? `la nota «${antes.nota?.titulo ?? ""}»`
    : k === "kit" || k === "ficha" ? `${NOMBRES[k]} (${Object.keys(antes[k]).join(", ")})` : NOMBRES[k] ?? k)).join("; ");
}

export async function listarVersiones(acceso, clientId, limite = 30) {
  return (await acceso.leer("versiones_marca", { client_id: clientId }, "created_at desc", limite)).map((v) => ({ ...v, antes: leerJSON(v.antes, {}) }));
}

/** Pone de vuelta lo que guardó una versión, por las mismas puertas de siempre. */
export async function recuperar(env, acceso, clientId, { antes }) {
  const cliente = () => acceso.leerUno("clients", { id: clientId });
  if (antes.kit) {
    const c = await cliente();
    const kit = { ...kitDe(c) };
    for (const [k, v] of Object.entries(antes.kit)) { if (v === null) delete kit[k]; else kit[k] = v; }
    await guardarKit(env, acceso, c, kit, { conEstilos: true, conLexico: true, conIdentidad: true, conEdicion: true, conCatalogo: true });
  }
  if (antes.ficha) {
    const cambios = Object.fromEntries(Object.entries(antes.ficha).filter(([k]) => FICHA.includes(k)).map(([k, v]) => [k, v ?? (k === "logo" ? null : "")]));
    // La copia pequeña del logo, sólo si su archivo sigue: la pantalla borra la de antes al cambiarlo.
    const clave = cambios.logo ? claveDeLogo(cambios.logo, clientId) : null;
    if (clave && !(await env.MEDIA.head(clave))) delete cambios.logo;
    await acceso.actualizar("clients", { id: clientId }, { ...cambios, updated_at: ahora() });
  }
  if ("esencial" in antes) await guardarEsencial(env, acceso, await cliente(), antes.esencial ?? {}, { reemplazar: true });
  if (antes.catalogo) await guardarCatalogo(env, acceso, await cliente(), antes.catalogo.lista, { inventario: antes.catalogo.inventario });
  if ("borrador" in antes) await guardarBorrador(acceso, await cliente(), antes.borrador);
  if (antes.nota) {
    const { id, ruta, ...nota } = antes.nota;
    const sigue = await acceso.leerUno("cerebro_notas", { id, client_id: clientId });
    const r = await guardarNota(env, acceso, clientId, { ...nota, ...(sigue ? { id } : {}) }, { rutaDeAntes: ruta });
    return { previa: r.previa };
  }
  return { previa: null };
}
