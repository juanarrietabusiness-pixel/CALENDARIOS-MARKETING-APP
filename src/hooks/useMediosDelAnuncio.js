import { useEffect, useState } from "react";
import * as api from "../lib/anunciosApi";

// ============================================================
// Los medios que se pueden poner en un anuncio de un cliente, y subirlos a Meta
//
// Lo comparten el paso «Anuncios» del editor de campañas (AsistenteCampana.jsx) y el diálogo de agregar un anuncio a
// un conjunto (AgregarAnuncio.jsx): la lista del cliente (calendario, galería, publicadas), de qué fuente se mira y
// la subida al escoger (imagen → hash; video → Meta lo descarga y lo procesa después).
// ============================================================

/** Los medios de una fuente: «calendario» (publicaciones sin publicar), «galeria» (el Estudio) o «publicadas». */
export const deLaFuente = (lista, fuente) => (lista ?? []).filter((m) => (
  fuente === "galeria" ? m.origen === "estudio"
    : fuente === "publicadas" ? m.origen === "publicacion" && m.publicada
      : m.origen === "publicacion" && !m.publicada
));

/**
 * @returns {{ lista: object[]|null, fuente: string, setFuente: Function, subiendo: boolean, fallo: string,
 *             subir: (medio: object, ponerMedio: (m: object|null) => void) => Promise<void> }}
 */
export function useMediosDelAnuncio(clientId) {
  const [lista, setLista] = useState(null);
  const [fuente, setFuente] = useState("calendario");
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState("");

  useEffect(() => {
    if (!clientId) return undefined;
    let vivo = true;
    api.medios(clientId).then((l) => {
      if (!vivo) return;
      setLista(l);
      // Si no hay nada del calendario sin publicar, se abre la galería.
      if (!deLaFuente(l, "calendario").length && deLaFuente(l, "galeria").length) setFuente((f) => (f === "calendario" ? "galeria" : f));
    }).catch((e) => vivo && (setLista([]), setFallo(e.message)));
    return () => { vivo = false; };
  }, [clientId]);

  /** Sube a Meta lo escogido y lo pone con `ponerMedio(medio)` (primero el aviso de «subiendo», después el hash o el id). */
  const subir = async (m, ponerMedio) => {
    setFallo("");
    setSubiendo(true);
    ponerMedio({ clave: m.clave, tipo: m.tipo, src: m.src });
    try {
      const r = await api.prepararMedio(clientId, m.clave);
      ponerMedio({ ...r, src: m.src });
    } catch (e) {
      setFallo(e.message);
      ponerMedio(null);
    }
    setSubiendo(false);
  };

  return { lista, fuente, setFuente, subiendo, fallo, subir };
}
