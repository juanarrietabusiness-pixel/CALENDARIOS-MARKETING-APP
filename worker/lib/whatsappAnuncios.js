// ============================================================
// Los números de WhatsApp de un cliente para sus anuncios (sólo lee de Meta)
//
// El número va en el conjunto (`promoted_object.whatsapp_phone_number`) y Meta no deja cambiarlo después: por eso se
// escoge y se enseña ANTES de crear. Meta no tiene una lista de «los números de esta página»: lo que se puede leer es el
// conectado a la página (`whatsapp_number`) y los que ya usan los conjuntos de la cuenta. Son sugerencias: también se
// puede escribir otro. SIN PROBAR CONTRA META REAL.
//
// El número de cada cliente se GUARDA (`anuncios_clientes.whatsapp_anuncios`, 0107): la primera vez se escoge, después
// sale puesto. Lo cambia el que se usó al crear la última campaña.
// ============================================================

import { graph } from "./meta.js";
import { ahora, uuid } from "./ids.js";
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

const filaDe = async (acceso, clientId) => (await acceso.leerColumnas("anuncios_clientes", ["id", "whatsapp_anuncios"], { client_id: clientId }, "created_at asc", 1))[0] ?? null;

/** El número guardado del cliente (sólo dígitos), o "". */
export const whatsappGuardado = async (acceso, clientId) => whatsappDe((await filaDe(acceso, clientId))?.whatsapp_anuncios);

/** Guarda el número del cliente. `soloSiFalta`: no cambia el que ya haya (al escogerlo en un borrador). */
export async function guardarWhatsapp(acceso, clientId, valor, { soloSiFalta = false } = {}) {
  const numero = whatsappDe(valor);
  if (!numero) return;
  const previa = await filaDe(acceso, clientId);
  if (previa && (previa.whatsapp_anuncios === numero || (soloSiFalta && previa.whatsapp_anuncios))) return;
  const t = ahora();
  if (previa) await acceso.actualizar("anuncios_clientes", { id: previa.id }, { whatsapp_anuncios: numero, updated_at: t });
  else await acceso.insertar("anuncios_clientes", { id: uuid(), client_id: clientId, whatsapp_anuncios: numero, created_at: t, updated_at: t });
}
