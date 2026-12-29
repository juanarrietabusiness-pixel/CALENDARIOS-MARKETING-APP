// ============================================================
// La campaña que ya existe y a la que se le agregan conjuntos: leerla, y leer lo recién creado
//
// La campaña tiene que ser de la cuenta publicitaria de ESE cliente (el id lo manda el navegador o Claude). Aquí sólo se
// LEE; crear los conjuntos lo hace `crearCampana` (worker/lib/anuncios.js). SIN PROBAR CONTRA META REAL.
// ============================================================

import { graph } from "./meta.js";
import { noEsDeAqui, ErrorAnuncios } from "./anuncios.js";
import { campanaDelBorrador, categoriasDeCampana, problemasDeCampana, reparteDe } from "../../src/lib/enCampana.js";

const CAMPOS = "id,name,account_id,status,objective,buying_type,bid_strategy,daily_budget,lifetime_budget,special_ad_categories,special_ad_category_country";
const CAMPOS_NUEVO = "id,status,targeting,promoted_object,start_time,end_time,ads.limit(20){id,status,creative{id,object_story_spec,url_tags,degrees_of_freedom_spec,asset_feed_spec}}";

/** La campaña, sólo si es de esta cuenta (si no, 404). */
export async function leerCampanaExistente(env, token, cuenta, id) {
  const c = await graph(env, token, `/${id}`, { params: { fields: CAMPOS } }).catch(noEsDeAqui);
  if (!c || `act_${c.account_id}` !== cuenta.externo_id) throw new ErrorAnuncios("Esa campaña no está en la cuenta publicitaria de este cliente.", 404);
  return c;
}

/** `enCampana` del borrador con lo que dice Meta ahora: su nombre y, si lo reparte ella, su presupuesto. */
export const enCampanaDe = (campana, cuenta) => {
  const reparte = reparteDe(campana, cuenta.moneda);
  return { id: String(campana.id), nombre: String(campana.name ?? ""), ...(reparte ? { reparte } : {}) };
};

/** El borrador con lo que manda la campaña (su nombre y su categoría especial) y los problemas para agregarle conjuntos. */
export async function conCampanaExistente(env, token, cuenta, b) {
  const campana = await leerCampanaExistente(env, token, cuenta, campanaDelBorrador(b));
  return {
    campana, problemas: problemasDeCampana(campana, b),
    borrador: { ...b, enCampana: enCampanaDe(campana, cuenta), ...categoriasDeCampana(campana) },
  };
}

/** Para la revisión: { nombre, encendida, problemas, reparte }, o null si no se pudo leer. No lanza. */
export async function hechoDeCampana(env, token, cuenta, b) {
  if (!token || !campanaDelBorrador(b)) return null;
  try {
    const { campana, problemas } = await conCampanaExistente(env, token, cuenta, b);
    return { nombre: String(campana.name ?? ""), encendida: campana.status === "ACTIVE", problemas, reparte: reparteDe(campana, cuenta.moneda) };
  } catch (e) {
    return e instanceof ErrorAnuncios ? { nombre: "", encendida: false, problemas: [e.message] } : null;
  }
}

/** Los conjuntos recién creados, con la forma que lee `comprobarLoCreado`. null si no se pudo. */
export async function leerConjuntosNuevos(env, token, ids) {
  const leidos = await Promise.all(ids.map((id) => graph(env, token, `/${id}`, { params: { fields: CAMPOS_NUEVO } }).catch(() => null)));
  if (leidos.some((x) => !x)) return null;
  return { adsets: { data: leidos }, ads: { data: leidos.flatMap((x) => x.ads?.data ?? []) } };
}
