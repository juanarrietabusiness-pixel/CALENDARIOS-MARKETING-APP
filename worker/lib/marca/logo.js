// ============================================================
// EL logo de una marca, en un solo paso (docs/auditoria-plataforma-2026-12.md, entrega 3)
//
// Había tres: el de la ficha (`clients.logo`, un `data:` dentro de la fila), el del kit (`kit.logo`, el original en R2,
// el que va en las piezas) y el de la firma de la empresa (`ajustes_espacio.firma_logo`). Se subía uno y los otros dos
// seguían faltando. `aplicarIdentidad` escribe los que tocan, y los colores en la ficha y en la paleta del kit.
//
// La copia pequeña de la ficha vive en R2 (`clientes/<id>/marca/<uuid>.<ext>`) y se sirve por /api/logo-marca/<cliente>/
// <archivo> SIN sesión —la pintan las páginas del cliente final—, sólo si es el logo puesto de ese cliente (publico.js,
// `logoMarcaPermitido`). Los `data:` de antes siguen valiendo y se pasan a R2 la próxima vez que se guarda la ficha.
// ============================================================

import { uuid, ahora } from "../ids.js";
import { deBase64 } from "../estudio/gemini.js";
import { guardarKit, kitDe } from "../estudio/kit.js";
import { normalizarColor, paletaConTres } from "../../../src/lib/colores.js";
import { CARPETA_FIRMA, RUTA_LOGO_MARCA } from "../publico.js";

const TIPOS = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_BYTES = 1_500_000;

/** «data:image/png;base64,…» → { bytes, tipo, ext } o null (otro tipo, vacío o demasiado grande). Pura. */
export function leerIncrustado(dato) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dato ?? ""));
  if (!m || m[2].length > MAX_BYTES * 1.4) return null;
  try {
    const bytes = deBase64(m[2].replace(/\s/g, ""));
    return bytes.byteLength ? { bytes, tipo: m[1], ext: TIPOS[m[1]] } : null;
  } catch { return null; }
}

/** La ruta pública de un logo → su clave en R2, si es de ESTE cliente. Pura. */
export function claveDeLogo(ruta, clientId) {
  const base = `${RUTA_LOGO_MARCA}${clientId}/`;
  const t = String(ruta ?? "");
  const archivo = t.startsWith(base) ? t.slice(base.length) : "";
  return /^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(archivo) ? `clientes/${clientId}/marca/${archivo}` : null;
}

/** Guarda la copia pequeña en R2. → su ruta pública. */
async function guardarCopia(env, clientId, { bytes, tipo, ext }) {
  const archivo = `${uuid()}.${ext}`;
  await env.MEDIA.put(`clientes/${clientId}/marca/${archivo}`, bytes, { httpMetadata: { contentType: tipo } });
  return `${RUTA_LOGO_MARCA}${clientId}/${archivo}`;
}

/**
 * El logo que llega con la ficha de un cliente, listo para su fila: un `data:` pasa a R2; una ruta de esta aplicación
 * sólo vale si es de ESE cliente; lo demás, como llegó. Si R2 falla, se queda el `data:`: no se pierde el logo.
 */
export async function logoParaGuardar(env, clientId, logo) {
  if (!logo) return logo;
  const t = String(logo);
  if (t.startsWith("data:")) {
    const leido = leerIncrustado(t);
    if (!leido) return t;
    try { return await guardarCopia(env, clientId, leido); } catch (e) { console.error("logo: no se pudo pasar a R2", e); return t; }
  }
  if (/^\/?(api|clientes)\//.test(t)) return claveDeLogo(t, clientId) ? t : null;
  return t;
}

/** El archivo del logo de antes, si ya no lo usa nadie. No puede tumbar el guardado. */
export async function olvidarLogo(env, clientId, anterior, actual) {
  const clave = anterior && anterior !== actual ? claveDeLogo(anterior, clientId) : null;
  if (clave) await env.MEDIA.delete(clave).catch(() => {});
}

/**
 * «Tu logo y tus colores»: { logo?: clave del original en la galería, miniatura?: data:, colores?: {principal,
 * secundario, acento} }. Escribe el kit, la ficha y —en una empresa de una sola marca— la firma. → el cliente guardado.
 */
export async function aplicarIdentidad(env, acceso, usuario, cliente, { logo = null, miniatura = null, colores = null, conservarLogo = false } = {}) {
  const pequeno = miniatura ? leerIncrustado(miniatura) : null;
  if (miniatura && !pequeno) return { error: "Ese logo no se pudo leer: súbelo en PNG, JPG o WEBP." };
  const tres = Object.fromEntries(["principal", "secundario", "acento"].map((k) => [k, normalizarColor(colores?.[k])]).filter(([, v]) => v));
  const conColores = Object.keys(tres).length > 0;
  if (!logo && !pequeno && !conColores) return { error: "No hay nada que guardar." };

  // El kit primero: comprueba que el original sea una imagen de este cliente y, si no, no se toca nada más.
  if (logo || conColores) {
    const kit = kitDe(cliente);
    await guardarKit(env, acceso, cliente, { ...kit, ...(logo ? { logo } : {}), ...(conColores ? { paleta: paletaConTres(kit.paleta, tres) } : {}) });
  }
  const cambios = { updated_at: ahora() };
  if (tres.principal) cambios.primary_color = tres.principal;
  if (tres.secundario) cambios.secondary_color = tres.secundario;
  if (tres.acento) cambios.accent_color = tres.acento;
  if (pequeno) cambios.logo = await guardarCopia(env, cliente.id, pequeno);
  await acceso.actualizar("clients", { id: cliente.id }, cambios);
  // `conservarLogo`: el archivo de antes se queda, para poder recuperarlo (worker/lib/versionesMarca.js).
  if (cambios.logo && !conservarLogo) await olvidarLogo(env, cliente.id, cliente.logo, cambios.logo);

  if (pequeno && usuario?.empresa?.modo === "negocio" && usuario.rol === "admin") {
    const clave = `${CARPETA_FIRMA}${uuid()}.${pequeno.ext}`;
    await env.MEDIA.put(clave, pequeno.bytes, { httpMetadata: { contentType: pequeno.tipo } });
    const previa = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
    await acceso.guardar("ajustes_espacio", { id: acceso.ownerId, firma_logo: clave, created_at: previa?.created_at ?? ahora(), updated_at: ahora() });
    if (previa?.firma_logo) await env.MEDIA.delete(previa.firma_logo).catch(() => {});
  }
  return { cliente: await acceso.leerUno("clients", { id: cliente.id }) };
}
