// ============================================================
// Agregar conjuntos a una campaña que YA existe en el Ads Manager
//
// Es el mismo borrador de siempre con `enCampana: { id, nombre }`: al llevarlo a Meta no se crea una campaña, se crean
// sus conjuntos (con sus anuncios) DENTRO de ésa, en pausa. Lo que ya corre no se toca. El objetivo y la categoría
// especial son los de la campaña; y si el presupuesto lo reparte ella (`enCampana.reparte`), los conjuntos nuevos van sin
// el suyo y comparten ése, que no se cambia.
//
// Puro: lo usan el servidor (worker/lib/campanaExistente.js), la revisión y la pantalla.
// ============================================================

import { OBJETIVOS, deMenores, reparteLaCampana } from "./anuncios.js";

/** El id de la campaña a la que se agregan los conjuntos, o "" si el borrador crea una nueva. Pura. */
export const campanaDelBorrador = (b) => (/^\d{1,30}$/.test(String(b?.enCampana?.id ?? "")) ? String(b.enCampana.id) : "");

/** La categoría especial de una campaña leída de Meta, como la guarda el borrador. Pura. */
export function categoriasDeCampana(campana) {
  const categorias = (Array.isArray(campana?.special_ad_categories) ? campana.special_ad_categories : []).filter((x) => x && x !== "NONE");
  const pais = campana?.special_ad_category_country?.[0];
  return { categorias, ...(pais ? { paisCategoria: pais } : {}) };
}

/** Lo que reparte la campaña entre sus conjuntos, { diario, total } en la moneda de la cuenta, o null si cada uno lleva el suyo. Pura. */
export function reparteDe(campana, moneda = "USD") {
  const diario = Number(campana?.daily_budget) > 0 ? deMenores(campana.daily_budget, moneda) : 0;
  const total = Number(campana?.lifetime_budget) > 0 ? deMenores(campana.lifetime_budget, moneda) : 0;
  return diario || total ? { diario, total } : null;
}

// Con estas pujas, cada conjunto necesita su tope, y el borrador no lo lleva.
const PUJAS_CON_TOPE = new Set(["COST_CAP", "LOWEST_COST_WITH_BID_CAP", "LOWEST_COST_WITH_MIN_ROAS"]);

/** Por qué no se le pueden agregar los conjuntos del borrador (vacío: se puede). `campana`, como la da Meta. Pura. */
export function problemasDeCampana(campana, b) {
  const l = [];
  if (["DELETED", "ARCHIVED"].includes(String(campana?.status ?? "").toUpperCase())) l.push("Esa campaña está archivada o borrada en el Ads Manager.");
  const reparte = Boolean(reparteDe(campana));
  if (reparte && PUJAS_CON_TOPE.has(campana.bid_strategy)) l.push("Esa campaña tiene un tope de puja o de costo, y cada conjunto necesita el suyo: agrega el conjunto en el Ads Manager.");
  // Lo que se le enseñó a la persona ya no vale: no se crea hasta volver a escogerla.
  if (reparte !== Boolean(reparteLaCampana(b))) l.push(`${reparte ? "El presupuesto de esa campaña lo reparte ella entre sus conjuntos" : "En esa campaña cada conjunto lleva su presupuesto"}, y el borrador se armó de la otra forma: vuelve a escoger la campaña.`);
  if (campana?.buying_type && campana.buying_type !== "AUCTION") l.push("Esa campaña se compra por reserva, no por subasta: desde aquí no se le agregan conjuntos.");
  const obj = OBJETIVOS[campana?.objective];
  if (!obj) l.push(`Esa campaña tiene un objetivo que el calendario no sabe armar (${campana?.objective || "sin objetivo"}): agrega el conjunto en el Ads Manager.`);
  else if (campana.objective !== b?.objetivo) l.push(`El objetivo no coincide: la campaña es de «${obj.nombre}» y el borrador de «${OBJETIVOS[b?.objetivo]?.nombre ?? "ninguno"}». Un conjunto usa el de su campaña.`);
  return l;
}
