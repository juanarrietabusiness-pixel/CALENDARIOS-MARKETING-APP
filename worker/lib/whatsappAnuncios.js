// ============================================================
// Los números de WhatsApp de un cliente para sus anuncios (sólo lee de Meta)
//
// El número va en el conjunto (`promoted_object.whatsapp_phone_number`) y Meta no deja cambiarlo después: por eso se
// escoge y se enseña ANTES de crear. Meta no tiene una lista de «los números de esta página»: lo que se puede leer es el
// conectado a la página (`whatsapp_number`) y los que ya usan los conjuntos de la cuenta. Son sugerencias: también se
// puede escribir otro. SIN PROBAR CONTRA META REAL.
// ============================================================

import { graph } from "./meta.js";
import { whatsappDe } from "../../src/lib/anuncios.js";

/** Lo que dice Meta del WhatsApp de una página → { conectado: true|false|null, numero }. No lanza: sin respuesta, null. */
export async function whatsappDeLaPagina(env, token, paginaId) {
  const p = token && paginaId ? await graph(env, token, `/${paginaId}`, { params: { fields: "has_whatsapp_number,whatsapp_number" } }).catch(() => null) : null;
  if (!p || !("has_whatsapp_number" in p || "whatsapp_number" in p)) return { conectado: null, numero: "" };
  return { conectado: Boolean(p.has_whatsapp_number || p.whatsapp_number), numero: whatsappDe(p.whatsapp_number) };
}

/** Los números para escoger → { pagina: "507…" | "", usados: ["507…"] } (los usados, sin repetir el de la página). */
export async function whatsappsDelCliente(env, token, { cuenta, paginaId }) {
  const [pagina, conjuntos] = await Promise.all([
    whatsappDeLaPagina(env, token, paginaId),
    graph(env, token, `/${cuenta.externo_id}/adsets`, { params: { fields: "promoted_object", limit: 100 } }).catch(() => null),
  ]);
  const usados = new Set((conjuntos?.data ?? [])
    .filter((c) => !paginaId || String(c?.promoted_object?.page_id ?? "") === String(paginaId))
    .map((c) => whatsappDe(c?.promoted_object?.whatsapp_phone_number)).filter(Boolean));
  usados.delete(pagina.numero);
  return { pagina: pagina.numero, usados: [...usados] };
}
