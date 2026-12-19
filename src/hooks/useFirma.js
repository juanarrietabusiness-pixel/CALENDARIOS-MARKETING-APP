import { useEffect, useState } from "react";
import { cargarFirma } from "../lib/firmaApi";

/**
 * La firma del espacio para las VISTAS PREVIAS de lo que verá el cliente (informes, auditoría): `{ nombre, logo }` en
 * una empresa de la plataforma, null en la agencia (firma como Juancito Ads). Lo mismo que sale en la página pública
 * (worker/lib/publico.js, `firmaPublica`). Si falla, null: la vista previa sale como siempre.
 */
export function useFirma() {
  const [firma, setFirma] = useState(null);
  useEffect(() => {
    let vivo = true;
    cargarFirma()
      .then((f) => { if (vivo) setFirma(f?.empresa && f.nombre ? { nombre: f.nombre, logo: f.logo ?? null } : null); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);
  return firma;
}
