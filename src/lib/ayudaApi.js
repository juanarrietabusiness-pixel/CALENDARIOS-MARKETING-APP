// ============================================================
// Cliente de /api/ayuda: el WhatsApp de quien lleva la plataforma (sin sesión: lo necesita quien no puede entrar) y
// «Avisar a Juancito Ads» (con sesión, sólo una empresa).
// ============================================================

import { pedir } from "./db";

let recordada = null;

/** → { whatsapp } ("" si no se puso: la pantalla lo dice con palabras, sin botón). Nunca lanza. */
export async function leerAyuda() {
  if (recordada) return recordada;
  try { recordada = await pedir("/ayuda"); return recordada; } catch { return { whatsapp: "" }; }
}

export const avisarPlataforma = (motivo, texto = "") => pedir("/ayuda", { method: "POST", body: JSON.stringify({ motivo, texto }) });

export const enlaceWhatsApp = (numero, texto = "") => `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
