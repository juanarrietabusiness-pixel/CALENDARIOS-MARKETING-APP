// ============================================================
// Mandar un correo: verificar una cuenta nueva y recuperar una contraseña (0098)
//
// El servicio se escoge en /plataforma (Resend o Brevo) y su llave es un secreto del Worker: CORREO_API_KEY. Sin las tres
// cosas —servicio, remitente y llave— `correoListo` es falso y ni «¿Olvidaste tu contraseña?» ni el registro se ofrecen:
// la pantalla manda a escribir por WhatsApp, como hasta ahora.
//
// SIN PROBAR contra Resend ni Brevo de verdad (no hay llave): el formato es el de su documentación. «Enviar una prueba»,
// en /plataforma, dice lo que contestan.
// ============================================================

import { seguido } from "./salud.js";

const CORREO = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
/** «Juancito Ads <hola@dominio.com>» o el correo solo → { nombre, correo }, o null. Pura. */
export function remitente(de) {
  const m = /^\s*(?:"?([^"<]*?)"?\s*<([^>]+)>|(\S+))\s*$/.exec(String(de ?? ""));
  const correo = (m?.[2] ?? m?.[3] ?? "").trim();
  return CORREO.test(correo) ? { nombre: (m[1] ?? "").trim(), correo } : null;
}

export const correoListo = (env, ajustes) => Boolean(env?.CORREO_API_KEY && ajustes?.correoProveedor && remitente(ajustes.correoDe));

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** El correo, en texto y en HTML sencillo (párrafos y un botón). Pura. */
export function componerCorreo({ parrafos, boton = null }) {
  const texto = [...parrafos, ...(boton ? [`${boton.texto}: ${boton.enlace}`] : [])].join("\n\n");
  const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#111;max-width:520px;margin:0 auto;padding:24px">${
    parrafos.map((p) => `<p>${escapar(p)}</p>`).join("")}${
    boton ? `<p><a href="${escapar(boton.enlace)}" style="display:inline-block;padding:14px 22px;background:#1E66D0;color:#fff;border-radius:8px;text-decoration:none">${escapar(boton.texto)}</a></p><p style="font-size:13px;color:#555">Si el botón no abre, copia este enlace: ${escapar(boton.enlace)}</p>` : ""}</div>`;
  return { texto, html };
}

const PEDIDO = {
  resend: (llave, de, m) => ["https://api.resend.com/emails", { Authorization: `Bearer ${llave}` },
    { from: de.nombre ? `${de.nombre} <${de.correo}>` : de.correo, to: [m.para], subject: m.asunto, text: m.texto, html: m.html }],
  brevo: (llave, de, m) => ["https://api.brevo.com/v3/smtp/email", { "api-key": llave },
    { sender: { email: de.correo, ...(de.nombre ? { name: de.nombre } : {}) }, to: [{ email: m.para }], subject: m.asunto, textContent: m.texto, htmlContent: m.html }],
};

/** Manda uno. Lanza con palabras si el servicio no lo acepta. `ajustes`: { correoProveedor, correoDe }. */
export async function enviarCorreo(env, ajustes, { para, asunto, parrafos, boton = null }) {
  if (!correoListo(env, ajustes)) throw new Error("El correo no está configurado: falta el servicio, el remitente o la llave CORREO_API_KEY.");
  const [url, cabeceras, cuerpo] = PEDIDO[ajustes.correoProveedor](env.CORREO_API_KEY, remitente(ajustes.correoDe),
    { para, asunto, ...componerCorreo({ parrafos, boton }) });
  await seguido("correo", async () => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...cabeceras }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(10_000) });
    if (res.ok) return;
    const j = await res.json().catch(() => null);
    throw new Error(`El servicio de correo contestó ${res.status}: ${String(j?.message ?? "sin explicación").slice(0, 200)}`);
  });
}
