// ============================================================
// /api/firma — Ajustes → Tu marca: cómo firma una EMPRESA las páginas de su cliente final (0094)
//
//   GET            → { empresa: false } para la agencia (firma como Juancito Ads y no se toca), o
//                    { empresa: true, nombre, porDefecto, logo } para una empresa de la plataforma
//   PUT  {nombre}  El nombre con el que firma (vacío = el del alta)
//   POST logo      El logo (multipart «archivo»: PNG, JPG o WEBP, hasta 2 MB), a R2 en firma/<uuid>.<ext>
//   DELETE logo    Quitarlo (la firma queda sólo con el nombre)
//
// Sólo el administrador de la empresa escribe. La agencia no tiene esta sección: su firma es Juancito Ads (decisión de
// Juan, 2026-12-19), así que aquí se le contesta 403 y la página pública nunca le lee nada (worker/lib/publico.js,
// `firmaPublica`). Lo que sale en la página pública es el nombre y la ruta del logo; el espacio, nunca.
// ============================================================

import { json, error, noEncontrado, cuerpo } from "../lib/respuesta.js";
import { uuid, ahora } from "../lib/ids.js";
import { difundir, firma as firmaDe } from "../lib/vivo.js";
import { empresaDelEspacio } from "../lib/plataforma.js";
import { CARPETA_FIRMA, rutaLogoFirma } from "../lib/publico.js";

export const MAX_BYTES_LOGO = 2 * 1024 * 1024;
export const MAX_NOMBRE_FIRMA = 80;
const TIPOS_LOGO = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

async function estado(acceso, empresa) {
  const fila = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
  const propio = String(fila?.firma_nombre ?? "").trim();
  return { empresa: true, nombre: propio || empresa, porDefecto: empresa, propio: Boolean(propio), logo: rutaLogoFirma(fila?.firma_logo) };
}

async function guardar(acceso, cambios) {
  const previa = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
  await acceso.guardar("ajustes_espacio", {
    id: acceso.ownerId, ...cambios,
    created_at: previa?.created_at ?? ahora(), updated_at: ahora(),
  });
  return previa;
}

export async function rutasFirma(req, env, { acceso, usuario, partes, metodo }) {
  const empresa = await empresaDelEspacio(env.DB, acceso.ownerId);
  if (!partes[1] && metodo === "GET") return json(empresa ? await estado(acceso, empresa) : { empresa: false });
  if (!empresa) return error("Tu agencia firma como Juancito Ads: esto es para las empresas de la plataforma.", 403);
  if (usuario?.rol !== "admin") return error("La firma de la empresa la cambia su administrador.", 403);
  const avisar = () => difundir(env, acceso.ownerId, { tipo: "ajustes", por: firmaDe(usuario, req) });

  if (!partes[1] && metodo === "PUT") {
    const b = (await cuerpo(req)) ?? {};
    const nombre = String(b.nombre ?? "").replace(/\s+/g, " ").trim();
    if (nombre.length > MAX_NOMBRE_FIRMA) return error(`El nombre va hasta ${MAX_NOMBRE_FIRMA} letras.`);
    // El de su alta no se guarda: así, si la plataforma lo corrige, le llega.
    await guardar(acceso, { firma_nombre: nombre && nombre !== empresa ? nombre : null });
    avisar();
    return json(await estado(acceso, empresa));
  }

  if (partes[1] === "logo" && metodo === "POST") {
    const form = await req.formData().catch(() => null);
    const archivo = form?.get("archivo");
    if (!archivo || typeof archivo === "string") return error("Falta el archivo del logo.");
    const ext = TIPOS_LOGO[archivo.type];
    if (!ext) return error("El logo va en PNG, JPG o WEBP.");
    if ((archivo.size ?? 0) > MAX_BYTES_LOGO) return error("El logo pasa de 2 MB: guárdalo más pequeño (con 512 px basta).", 413);
    const clave = `${CARPETA_FIRMA}${uuid()}.${ext}`;
    await env.MEDIA.put(clave, archivo.stream(), { httpMetadata: { contentType: archivo.type } });
    const previa = await guardar(acceso, { firma_logo: clave });
    // El de antes ya no lo pinta nadie: fuera de R2 (si falla, sólo queda un archivo huérfano).
    if (previa?.firma_logo && previa.firma_logo !== clave) await env.MEDIA.delete(previa.firma_logo).catch(() => {});
    avisar();
    return json(await estado(acceso, empresa));
  }

  if (partes[1] === "logo" && metodo === "DELETE") {
    const previa = await guardar(acceso, { firma_logo: null });
    if (previa?.firma_logo) await env.MEDIA.delete(previa.firma_logo).catch(() => {});
    avisar();
    return json(await estado(acceso, empresa));
  }

  return noEncontrado("Ruta");
}
