// ============================================================
// Lo que ocupa cada empresa en R2 (0096)
//
// Lo que se sube (la pantalla, por trozos, y el enlace de subir_a_galeria) pasa por aquí: el tipo tiene que ser de los
// que se guardan y el espacio, tener sitio. La cuota la pone la plataforma (`plataforma_planes.almacen_mb`); la agencia,
// sin plan, no tiene tope.
//
// `uso_almacen` es un CONTADOR aproximado (dos subidas a la vez pueden pisarse, y lo que crea el Estudio no lo suma): al
// llenarse, o pasado un día, se RECUENTA de verdad con la lista de R2. Así borrar archivos libera sitio sin que ninguna
// ruta de borrado tenga que acordarse de restar.
// ============================================================

import { planDePlataforma } from "./configIA.js";
import { TEXTO_SUSPENDIDA } from "../../src/lib/funcionesPlataforma.js";

const MB = 1024 * 1024;
const RECUENTO_MS = 24 * 3600_000;

/** Los tipos que se guardan tal cual. Un text/html servido desde este origen correría con la sesión de quien lo abra. */
const TIPO_SUBIDA = /^(image\/(jpeg|png|webp|gif|avif|heic|heif|svg\+xml|bmp|tiff)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf|font\/[\w.+-]+)$/i;

/** El tipo con el que se guarda un archivo: el suyo si es de los de siempre; si no, binario (se descarga). Pura. */
export function tipoGuardado(tipo) {
  const t = String(tipo ?? "").split(";")[0].trim().toLowerCase();
  return TIPO_SUBIDA.test(t) ? t : "application/octet-stream";
}

/** Lo que ocupa de verdad un prefijo de R2, en bytes. */
async function pesoDe(env, prefix) {
  let total = 0;
  let cursor;
  do {
    const r = await env.MEDIA.list({ prefix, cursor, limit: 1000 });
    for (const o of r.objects ?? []) total += Number(o.size) || 0;
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return total;
}

async function recontar(env, acceso) {
  const clientes = await acceso.leerColumnas("clients", ["id"], {});
  let bytes = 0;
  for (const c of clientes) bytes += await pesoDe(env, `clientes/${c.id}/`);
  await acceso.guardar("uso_almacen", { id: acceso.ownerId, bytes, updated_at: "" });
  return bytes;
}

/** ¿Cabe un archivo de `bytes`? → null si cabe (o no hay cuota), o el texto con el que negarse. */
export async function sinSitio(env, acceso, bytes = 0) {
  const plan = await planDePlataforma(acceso);
  if (plan?.suspendida) return TEXTO_SUSPENDIDA;
  if (!plan?.almacenMb) return null;
  const tope = plan.almacenMb * MB;
  const fila = await acceso.leerUno("uso_almacen", { id: acceso.ownerId });
  let usado = Number(fila?.bytes) || 0;
  const viejo = !fila || Date.now() - Date.parse(fila.updated_at) > RECUENTO_MS;
  if (viejo || usado + bytes > tope) usado = await recontar(env, acceso);
  if (usado + bytes <= tope) return null;
  return `No queda sitio: tu plan guarda hasta ${(plan.almacenMb / 1000).toFixed(plan.almacenMb % 1000 ? 1 : 0)} GB. Borra videos o imágenes que ya no uses, o pide más espacio en «Ayuda».`;
}

/** Suma lo que se acaba de subir. Nunca lanza: el recuento lo corrige. */
export async function sumarSubida(acceso, bytes) {
  try {
    if (!(bytes > 0) || !(await planDePlataforma(acceso))) return;
    const fila = await acceso.leerUno("uso_almacen", { id: acceso.ownerId });
    if (fila) await acceso.actualizar("uso_almacen", { id: acceso.ownerId }, { bytes: (Number(fila.bytes) || 0) + bytes });
  } catch (e) {
    console.error("almacen:", e?.message ?? e);
  }
}
