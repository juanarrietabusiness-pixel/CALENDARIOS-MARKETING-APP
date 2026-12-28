// ============================================================
// LA GUÍA DE MONTAJE (puro): los pasos para montar en el Administrador de anuncios de Meta lo que va a pauta
//
// En su módulo pequeño, no en campanaProducto.js: el panel de una publicación la enseña y no debe arrastrar el
// asistente del mes. Palabras propias (la licencia del curso no deja copiar su texto); no promete resultados ni dice
// cuánto gastar. El calendario no monta nada en Meta desde aquí.
// ============================================================

import { ETAPAS_CICLO } from "./cicloVentas.js";

const TODAS = ["presentacion", "evaluacion", "conversion"];
/** Cada etapa, dicha en simple. */
const APODO = { presentacion: "gente nueva", evaluacion: "quien ya vio la marca", conversion: "quien ya casi compra", ascension: "quien ya compró" };

/**
 * LA GUÍA DE MONTAJE: los pasos para montarlo en el Ads Manager, en simple. `destino`: «web» o WhatsApp (lo demás);
 * `etapas`: las que tiene la campaña (por defecto, las tres). → [{ titulo, texto }].
 */
export function guiaDeMontaje({ destino = "", etapas = TODAS } = {}) {
  const web = destino === "web";
  const con = ETAPAS_CICLO.filter((e) => etapas.includes(e.id));
  return [
    { titulo: "Primero publica las piezas", texto: "Cuando estén aprobadas y publicadas en tu Instagram y tu Facebook, ya se pueden usar como anuncio sin subir nada." },
    { titulo: "Crea la campaña", texto: web
      ? "En el Administrador de anuncios de Meta: Crear → objetivo «Ventas» (o «Tráfico» si tu web no tiene el píxel puesto)."
      : "En el Administrador de anuncios de Meta: Crear → objetivo «Interacción» → conversión «Apps de mensajes» → WhatsApp." },
    ...con.map((e) => ({
      titulo: `Un conjunto para ${APODO[e.id] ?? e.nombre.toLowerCase()} (${e.nombre.toLowerCase()})`,
      texto: `Público: ${e.publico} Excluye: ${e.excluye}`,
    })),
    { titulo: "En cada anuncio, escoge su pieza", texto: "«Usar publicación existente» y eliges la pieza de esa etapa: su texto ya está escrito como anuncio. Si prefieres subirla, pega los textos de anuncio que trae la publicación en el calendario." },
    { titulo: "Presupuesto", texto: "Diario y el que puedas sostener una semana entera sin tocarlo. La mayor parte va a la gente nueva (presentación)." },
    { titulo: "Déjala correr", texto: "No cambies nada los primeros tres o cuatro días: Meta necesita ese tiempo para aprender. Después mira qué pieza trae mensajes más baratos y apaga la que no." },
  ];
}

/** La guía en texto, para Claude y para copiar. */
export const guiaEnTexto = (pasos = []) => pasos.map((p, i) => `${i + 1}. ${p.titulo}: ${p.texto}`).join("\n");
