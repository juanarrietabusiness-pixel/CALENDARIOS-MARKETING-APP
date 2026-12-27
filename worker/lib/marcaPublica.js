// ============================================================
// La vista previa de los enlaces públicos con la marca de la EMPRESA (0098)
//
// /aprobar, /informe y compañía son HTML estático: título, icono e imagen decían «Juancito Ads» en el chat donde una
// empresa de la plataforma pega SU enlace, aunque la página, al abrirse, firmara con lo suyo (0094). Quien hace esa vista
// previa (WhatsApp, iMessage) no ejecuta JavaScript: tiene que venir en el HTML. Por eso estas páginas —y sólo éstas—
// pasan por el Worker (`run_worker_first` en wrangler.jsonc).
//
// La agencia recibe el HTML tal cual sale de los assets, sin tocar ni un byte. Si algo falla, igual: nunca deja sin página.
// ============================================================

import { duenoDeEnlace, firmaPublica } from "./publico.js";

/** Las páginas del cliente final y cómo se titulan en la vista previa. Las mismas que vite.publico.config.js. */
export const TITULOS_PUBLICOS = Object.freeze({
  aprobar: "Tu calendario de contenido", informe: "Tu informe del mes", "informe-anuncios": "Tu informe de anuncios",
  ventas: "Tus ventas de la semana", voz: "Tu opinión", auditoria: "Auditoría de tu perfil", formulario: "Cuéntanos de tu negocio",
});

/** «/aprobar» o «/aprobar.html» → «aprobar», o null si no es una de ellas. Pura. */
export function paginaPublica(ruta) {
  const p = ruta.replace(/^\//, "").replace(/\/$/, "").replace(/\.html$/, "");
  return Object.hasOwn(TITULOS_PUBLICOS, p) ? p : null;
}


const poner = (atributo, valor) => ({ element(e) { e.setAttribute(atributo, valor); } });

export async function servirPaginaPublica(req, env, pagina) {
  const res = await env.ASSETS.fetch(req);
  try {
    const url = new URL(req.url);
    const t = url.searchParams.get("t");
    if (!t || !res.ok || !/text\/html/.test(res.headers.get("Content-Type") ?? "")) return res;
    const firma = await firmaPublica(env.DB, await duenoDeEnlace(env.DB, pagina, t));
    if (!firma) return res;
    const titulo = `${TITULOS_PUBLICOS[pagina]} · ${firma.nombre}`;
    const logo = firma.logo ? new URL(firma.logo, url.origin).href : null;
    const r = new HTMLRewriter()
      .on("title", { element(e) { e.setInnerContent(titulo); } })
      .on('meta[property="og:title"]', poner("content", titulo))
      .on('meta[property="og:description"], meta[name="description"]', poner("content", firma.nombre));
    if (logo) r.on('meta[property="og:image"]', poner("content", logo)).on('link[rel="icon"], link[rel="apple-touch-icon"]', poner("href", logo));
    // Sin logo, mejor ninguna imagen que la de otra marca.
    else r.on('meta[property="og:image"], link[rel="icon"], link[rel="apple-touch-icon"]', { element(e) { e.remove(); } });
    const salida = r.transform(res);
    const cabeceras = new Headers(salida.headers);
    // La huella era la del archivo sin cambiar: con ella, un 304 enseñaría la marca de otro.
    cabeceras.delete("ETag");
    cabeceras.set("Cache-Control", "private, no-store");
    return new Response(salida.body, { status: salida.status, headers: cabeceras });
  } catch (e) {
    console.error("marca pública:", e?.message ?? e);
    return env.ASSETS.fetch(new Request(req.url, { headers: req.headers }));
  }
}
