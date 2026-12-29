// ============================================================
// Agregar conjuntos a una campaña que YA existe en el Ads Manager
//
// Es el mismo borrador de siempre con `enCampana: { id, nombre }`: al llevarlo a Meta no se crea una campaña, se crean
// sus conjuntos (con sus anuncios) DENTRO de ésa, en pausa. Lo que ya corre no se toca. El objetivo y la categoría
// especial son los de la campaña; y si el presupuesto lo reparte ella, Meta no deja ponerlo por conjunto.
//
// Puro: lo usan el servidor (worker/lib/campanaExistente.js), la revisión y la pantalla.
// ============================================================

import { OBJETIVOS } from "./anuncios.js";

/** El id de la campaña a la que se agregan los conjuntos, o "" si el borrador crea una nueva. Pura. */
export const campanaDelBorrador = (b) => (/^\d{1,30}$/.test(String(b?.enCampana?.id ?? "")) ? String(b.enCampana.id) : "");

/** La categoría especial de una campaña leída de Meta, como la guarda el borrador. Pura. */
export function categoriasDeCampana(campana) {
  const categorias = (Array.isArray(campana?.special_ad_categories) ? campana.special_ad_categories : []).filter((x) => x && x !== "NONE");
  const pais = campana?.special_ad_category_country?.[0];
  return { categorias, ...(pais ? { paisCategoria: pais } : {}) };
}

/** Por qué no se le pueden agregar los conjuntos del borrador (vacío: se puede). `campana`, como la da Meta. Pura. */
export function problemasDeCampana(campana, b) {
  const l = [];
  if (["DELETED", "ARCHIVED"].includes(String(campana?.status ?? "").toUpperCase())) l.push("Esa campaña está archivada o borrada en el Ads Manager.");
  if (Number(campana?.daily_budget) > 0 || Number(campana?.lifetime_budget) > 0) {
    l.push("El presupuesto de esa campaña lo reparte ella entre sus conjuntos (presupuesto de campaña): Meta no deja ponerle uno propio a un conjunto nuevo. Crea una campaña aparte.");
  }
  if (campana?.buying_type && campana.buying_type !== "AUCTION") l.push("Esa campaña se compra por reserva, no por subasta: desde aquí no se le agregan conjuntos.");
  const obj = OBJETIVOS[campana?.objective];
  if (!obj) l.push(`Esa campaña tiene un objetivo que el calendario no sabe armar (${campana?.objective || "sin objetivo"}): agrega el conjunto en el Ads Manager.`);
  else if (campana.objective !== b?.objetivo) l.push(`El objetivo no coincide: la campaña es de «${obj.nombre}» y el borrador de «${OBJETIVOS[b?.objetivo]?.nombre ?? "ninguno"}». Un conjunto usa el de su campaña.`);
  return l;
}
