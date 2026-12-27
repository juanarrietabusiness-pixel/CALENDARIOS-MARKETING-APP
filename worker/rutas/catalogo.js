// ============================================================
// /api/plataforma/catalogo — el CATÁLOGO de la plataforma (0100), para su pantalla (/plataforma → Estilos y planes)
//
//   GET    /                          Todo: estilos (con a quién se le dan), plantillas de plan, planes y empresas.
//   POST   /estilos                   Publica un estilo.            PUT /estilos/<id>  lo corrige (sólo lo que venga).
//   DELETE /estilos/<id>              Lo quita (uno de fábrica no se quita: se apaga).
//   POST   /estilos/<id>/muestra      Su imagen de muestra (multipart «imagen»).   DELETE la quita.
//   PUT    /plantillas/<id>           A quién se le da una plantilla de plan: { activo, planes }.
//   PUT    /empresas/<id>             Lo de una empresa: { estilos: { poner, quitar, normal }, plantillas: { … } }.
//
// Sólo quien lleva la plataforma (worker/rutas/plataforma.js ya contestó 404 a los demás). Las mismas funciones que
// usa Claude (worker/lib/herramientasCatalogo.js). La muestra la ve cualquier sesión: /api/muestra-estilo/<id>.
// ============================================================

import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import {
  leerCatalogo, guardarEstiloCatalogo, quitarEstiloCatalogo, fijarExcepciones, fijarReglaPlantilla, empresasDelCatalogo, ponerArchivosDeEstilo,
} from "../lib/plataforma.js";
import { listarPlanes } from "../lib/suscripciones.js";
import { repartirCatalogo } from "../lib/catalogoEstilos.js";
import { plantillasDelEspacio } from "../lib/plantillasPlan.js";
import { resumenPlantilla } from "../../src/lib/plantillasPlan.js";

const MAX_MUESTRA = 3 * 1024 * 1024;
const claveMuestra = (id) => `plataforma/estilos/${id}/muestra`;

async function todo(env, acceso) {
  const [{ estilos, plantillas: reglas, excepciones }, planes, empresas, plantillas] = await Promise.all([
    leerCatalogo(env.DB), listarPlanes(env.DB), empresasDelCatalogo(env.DB), plantillasDelEspacio(acceso),
  ]);
  const regla = (id) => reglas.find((r) => r.plantilla_id === id);
  return {
    estilos,
    plantillas: plantillas.map((p) => {
      const r = regla(p.id);
      let de = [];
      try { de = JSON.parse(r?.planes ?? "[]"); } catch { de = []; }
      return { id: p.id, nombre: p.nombre, resumen: resumenPlantilla(p), activo: r ? r.activo !== 0 : true, planes: de };
    }),
    planes: planes.map((p) => ({ id: p.id, nombre: p.nombre })),
    empresas,
    excepciones,
  };
}

export async function rutasCatalogo(req, env, { partes, metodo, usuario, acceso }) {
  if (!usuario?.plataforma) return noEncontrado("Ruta");
  const [, , que, id, sub] = partes;
  const db = env.DB;
  try {
    if (!que && metodo === "GET") return json(await todo(env, acceso));

    if (que === "estilos" && !id && metodo === "POST") {
      await guardarEstiloCatalogo(db, { ...((await cuerpo(req)) ?? {}), id: undefined }, usuario.id);
      return json(await todo(env, acceso), 201);
    }
    if (que === "estilos" && id && !sub && metodo === "PUT") {
      await guardarEstiloCatalogo(db, { ...((await cuerpo(req)) ?? {}), id }, usuario.id);
      const reparto = await repartirCatalogo(env);
      return json({ ...(await todo(env, acceso)), reparto });
    }
    if (que === "estilos" && id && !sub && metodo === "DELETE") {
      const anterior = await quitarEstiloCatalogo(db, id, usuario.id);
      for (const a of anterior.archivos ?? []) await env.MEDIA.delete(a.clave).catch(() => {});
      await env.MEDIA.delete(claveMuestra(id)).catch(() => {});
      const reparto = await repartirCatalogo(env);
      return json({ ...(await todo(env, acceso)), reparto });
    }
    if (que === "estilos" && id && sub === "muestra") {
      if (metodo === "POST") {
        const form = await req.formData().catch(() => null);
        const imagen = form?.get("imagen");
        if (!imagen || typeof imagen === "string") return error("Falta la imagen.");
        if (!/^image\/(png|jpeg|webp)$/.test(imagen.type ?? "")) return error("La muestra es una imagen PNG, JPG o WebP.");
        if ((imagen.size ?? 0) > MAX_MUESTRA) return error("La muestra pasa de 3 MB.", 413);
        await env.MEDIA.put(claveMuestra(id), imagen.stream(), { httpMetadata: { contentType: imagen.type } });
        await ponerArchivosDeEstilo(db, id, { muestra: Date.now().toString(36) });
      } else if (metodo === "DELETE") {
        await env.MEDIA.delete(claveMuestra(id)).catch(() => {});
        await ponerArchivosDeEstilo(db, id, { muestra: "" });
      } else return noEncontrado("Ruta");
      return json(await todo(env, acceso));
    }
    if (que === "plantillas" && id && metodo === "PUT") {
      const d = (await cuerpo(req)) ?? {};
      await fijarReglaPlantilla(db, id, { activo: d.activo, planes: d.planes }, usuario.id);
      return json(await todo(env, acceso));
    }
    if (que === "empresas" && id && metodo === "PUT") {
      const d = (await cuerpo(req)) ?? {};
      if (d.estilos) await fijarExcepciones(db, id, "estilo", d.estilos, usuario.id);
      if (d.plantillas) await fijarExcepciones(db, id, "plantilla", d.plantillas, usuario.id);
      const reparto = d.estilos ? await repartirCatalogo(env, { espacioId: id }) : null;
      return json({ ...(await todo(env, acceso)), reparto });
    }
  } catch (e) {
    return error(e?.message ?? "No se pudo.", 400);
  }
  return noEncontrado("Ruta");
}

/** GET /api/muestra-estilo/<id> — la imagen de muestra de un estilo del catálogo, para cualquier sesión. */
export async function muestraDeEstilo(env, id) {
  if (!/^(pe|ef)-[a-z0-9-]{2,40}$/.test(String(id ?? ""))) return noEncontrado("Muestra");
  const o = await env.MEDIA.get(claveMuestra(id)).catch(() => null);
  if (!o) return noEncontrado("Muestra");
  return new Response(o.body, {
    headers: { "Content-Type": o.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
