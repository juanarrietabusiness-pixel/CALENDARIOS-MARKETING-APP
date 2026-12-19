// ------------------------------------------------------------
// La firma de la empresa, desde el navegador (worker/rutas/firma.js, 0094)
//
// Cómo firma una EMPRESA de la plataforma las páginas de su cliente final (aprobar, informes, auditoría): su nombre y
// su logo. La agencia contesta { empresa: false } y no tiene esta sección: firma como Juancito Ads.
// ------------------------------------------------------------

import { pedir } from "./db";

/** → { empresa: false } | { empresa: true, nombre, porDefecto, propio, logo } */
export const cargarFirma = () => pedir("/firma");
/** Vacío = el nombre del alta. */
export const guardarNombreFirma = (nombre) => pedir("/firma", { method: "PUT", body: JSON.stringify({ nombre }) });
export function subirLogoFirma(archivo) {
  const form = new FormData();
  form.append("archivo", archivo);
  return pedir("/firma/logo", { method: "POST", body: form });
}
export const quitarLogoFirma = () => pedir("/firma/logo", { method: "DELETE" });
