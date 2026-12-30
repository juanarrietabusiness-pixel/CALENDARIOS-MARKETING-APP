// ============================================================
// Qué ángulo del estudio de mercado lleva cada anuncio que corre (para decir qué DUDA responde el mejor)
//
// Con las mismas reglas del cuadro «¿A quién no le estás hablando?» (`lugarDeAnuncio`): lo que se dijo a mano, el ángulo
// de su publicación o el de su hueco en el plan. Sin adivinar por el texto. Dos lecturas de D1, ninguna de Meta.
// ============================================================

import { leerMercado } from "./mercado.js";
import { angulosDeLosPlanes } from "./enPauta.js";
import { clavePublicacion } from "../../src/lib/enPauta.js";
import { limpiarCuadro, lugarDeAnuncio, mensajesDelEstudio } from "../../src/lib/cuadroPersonas.js";

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };

/** → { porAnuncio: { id → el mensaje del estudio }, dudas: [texto] }. `anuncios`: los de la revisión, con su publicación. */
export async function dudasDeLosAnuncios(acceso, clientId, anuncios = [], cuadro = null) {
  const [{ catalogo, estudio }, angulosDePlan] = await Promise.all([leerMercado(acceso, clientId), angulosDeLosPlanes(acceso, clientId)]);
  const mensajes = mensajesDelEstudio(estudio, catalogo.length ? catalogo : null);
  const { asignados } = limpiarCuadro(typeof cuadro === "string" ? leerJSON(cuadro, null) : cuadro);
  const porAnuncio = {};
  for (const a of anuncios) {
    const p = a.publicacion;
    const { mensaje } = lugarDeAnuncio(
      { id: String(a.id), post: p?.post ?? null, publicacion: p ? clavePublicacion(p.calendarId, p.postId) : "" }, { mensajes, asignados, angulosDePlan },
    );
    const m = mensaje ? mensajes.find((x) => x.clave === mensaje) : null;
    if (m) porAnuncio[String(a.id)] = { nombre: m.nombre, producto: m.producto, objecion: m.objecion, falsaCreencia: m.falsaCreencia, garantia: m.garantia, diferencial: m.diferencial, solucion: m.solucion };
  }
  const delEstudio = Object.values(estudio?.productos ?? {}).flatMap((p) => (p.objeciones ?? []).map((o) => o.objecion));
  return { porAnuncio, dudas: [...new Set([...mensajes.map((m) => m.objecion), ...delEstudio].filter(Boolean))].slice(0, 12) };
}
