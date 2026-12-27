// ============================================================
// Sin sesión: crear la cuenta uno mismo y pedir otra contraseña (0098, worker/lib/suscripciones.js)
//
//   GET  /api/registro   { registro, correo, diasPrueba, planes }: qué se ofrece (apagado de fábrica)
//   POST /api/registro   { empresa, email, plan?, pais?, zona?, sitio } → siempre { ok }: el enlace llega al correo
//   POST /api/olvide     { email } → siempre { ok }: lo mismo exista o no la cuenta
//
// Cada una manda un correo de verdad a quien se escriba: van con tope por dirección, por correo y en total.
// ============================================================

import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { contarIntentos, direccionDe } from "../lib/sesion.js";
import { pedirContrasena, pedirCuenta, puertaPublica } from "../lib/suscripciones.js";

export async function rutaPuertaPublica(req, env, ctx, { partes, metodo }) {
  if (partes.length !== 1) return noEncontrado("Ruta");
  if (partes[0] === "registro" && metodo === "GET") return json(await puertaPublica(env));
  if (metodo !== "POST") return noEncontrado("Ruta");
  const d = (await cuerpo(req)) ?? {};
  // La trampa para robots: la rellenan ellos, la persona no la ve.
  if (String(d.sitio ?? "").trim()) return json({ ok: true });
  const email = String(d.email ?? "").trim().toLowerCase().slice(0, 200);
  const que = partes[0];
  if ((await contarIntentos(env.DB, [[`${que}:${direccionDe(req)}`, 6], [`${que}-a:${email}`, 3], [`${que}-todos`, 100]], 60)).pasado) return error("Demasiados intentos. Espera una hora y vuelve a probar.", 429);
  const origen = new URL(req.url).origin;
  if (que === "olvide") {
    // Después de contestar: si no, lo que tarda el correo diría qué cuentas existen.
    const envio = pedirContrasena(env, origen, email).catch((e) => console.error("olvidé mi contraseña:", e?.message ?? e));
    if (ctx?.waitUntil) ctx.waitUntil(envio); else await envio;
    return json({ ok: true });
  }
  try {
    await pedirCuenta(env, origen, { ...d, email });
    return json({ ok: true });
  } catch (e) {
    return error(e.message, 400);
  }
}
