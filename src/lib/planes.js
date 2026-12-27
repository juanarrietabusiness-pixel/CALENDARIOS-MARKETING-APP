// ============================================================
// Los planes que se venden: lo que se calcula sin tocar la base (0098)
//
// Lo usan el Worker (worker/lib/suscripciones.js) y las pantallas (Plataforma, «Tu plan y ayuda», /registro). Los precios,
// los límites y cómo se cobra los pone quien lleva la plataforma: aquí no hay ninguno escrito.
// ============================================================

import { sumarDias } from "./agenda.js";

export const PERIODOS = Object.freeze({ mes: "al mes", ano: "al año" });
export const PROVEEDORES_CORREO = Object.freeze({ resend: "Resend", brevo: "Brevo" });
/** Cuántos días antes de vencer se avisa. */
export const DIAS_AVISO = 5;
/** Lo que limita un plan (0 = sin límite), con sus palabras. */
export const LIMITES = Object.freeze([
  { id: "marcas", uno: "marca", varios: "marcas" },
  { id: "personas", uno: "persona", varios: "personas" },
  { id: "publicaciones", uno: "publicación programada al mes", varios: "publicaciones programadas al mes" },
]);

const DIA = /^\d{4}-\d{2}-\d{2}$/;
export const diaValido = (d) => DIA.test(String(d ?? "")) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toJSON().slice(0, 10) === d;

/** El mismo día del mes (o del año) que viene; el 31 de enero va al 28 de febrero, no al 3 de marzo. Pura. */
export function sumarPeriodo(dia, periodo = "mes", veces = 1) {
  const [a, m, d] = dia.split("-").map(Number);
  const meses = m - 1 + (periodo === "ano" ? 12 : 1) * veces;
  const ano = a + Math.floor(meses / 12);
  const mes = meses % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${ano}-${String(mes + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

/** Hasta cuándo queda pagado con un pago de hoy: se suma a lo que ya tenía, no se pierde ningún día. Pura. */
export const pagaHastaTras = ({ pagaHasta, hoy, periodo, veces = 1 }) =>
  sumarPeriodo(pagaHasta && pagaHasta > hoy ? pagaHasta : hoy, periodo, veces);

/**
 * En qué punto está el cobro de una empresa. Pura.
 * «sin-fecha» (no se le cobra), «al-dia», «por-vencer» (≤ DIAS_AVISO), «vencida» (dentro de la gracia) o «mora».
 */
export function estadoDeCobro(pagaHasta, hoy, gracia = 5) {
  if (!diaValido(pagaHasta)) return "sin-fecha";
  if (hoy <= pagaHasta) return pagaHasta <= sumarDias(hoy, DIAS_AVISO) ? "por-vencer" : "al-dia";
  return hoy <= sumarDias(pagaHasta, gracia) ? "vencida" : "mora";
}

/** «1 marca · 3 personas · publicaciones sin límite», para enseñar un plan. Pura. */
export function resumenDelPlan(p) {
  const partes = LIMITES.map((l) => (p[l.id] > 0 ? `${p[l.id]} ${p[l.id] === 1 ? l.uno : l.varios}` : `${l.varios} sin límite`));
  if (p.credito > 0) partes.push(`${p.credito} US$ de IA al mes`);
  return partes.join(" · ");
}

/** «25 USD al mes» o «Gratis». Pura. */
export const precioDelPlan = (p) => (p.precio > 0 ? `${Number.isInteger(p.precio) ? p.precio : p.precio.toFixed(2)} ${p.moneda} ${PERIODOS[p.periodo] ?? ""}`.trim() : "Gratis");

/** «27 de enero de 2027». A mediodía UTC: el día es el mismo en toda América. */
export const diaEnPalabras = (f) => (diaValido(f) ? new Date(`${f}T12:00:00Z`).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
