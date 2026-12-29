import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import Icon from "../Icon";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { presetDePilar } from "../../lib/pilares";
import { limpiarKit } from "../../lib/kitMarca";
import * as api from "../../lib/estudio";
import "./RevisionMes.css";
import "./CarruselIA.css";

const FlujoReel = lazy(() => import("../FlujoReel"));

// ============================================================
// «Crear reel con IA» desde una publicación de formato reel
//
// El mismo flujo que la pestaña Estudio («Reel IA», components/FlujoReel.jsx):
// idea → planos → fotogramas → video, con «corregir un tramo». Arranca con la
// idea, el tipo y el producto de la publicación, y el video se PONE en ella
// con un botón.
// ============================================================

export default function ReelIA({ client, post, cal = null, forma = "guion", onPoner, onCerrar }) {
  const ids = useId();
  const clienteId = client?.dbId || client?.id;
  const [estudio, setEstudio] = useState(null);
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);
  const vivo = useRef(true);
  const ref = useDialogA11y(() => { if (!creando) onCerrar(); });

  useEffect(() => {
    vivo.current = true;
    Promise.all([api.leerEstudio(clienteId), api.leerMotores()])
      .then(([g, m]) => {
        if (!vivo.current) return;
        setEstudio({
          kit: limpiarKit(g.kit), motorVideo: g.motorVideo ?? "", productos: g.productos ?? [], archivos: g.archivos ?? [],
          activos: Object.fromEntries(Object.entries(m.motores ?? {}).map(([k, v]) => [k, v.activo])),
        });
      })
      .catch((e) => setError(e.message));
    return () => { vivo.current = false; };
  }, [clienteId]);

  const idea = [post.idea || post.title || "", post.textoPieza ? `Texto: ${post.textoPieza}` : ""].filter(Boolean).join("\n");

  return (
    <div className="overlay overlay-sheet">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} className="sheet revision-mes carrusel-ia" tabIndex={-1}>
        <div className="sheet-header">
          <div>
            <h2 id={`${ids}-t`} style={{ fontSize: "var(--fs-md)", margin: 0 }}>{{ producto: "Video del producto", animado: "Video animado", cancion: "Video con canción" }[forma] ?? "Crear reel con IA"}</h2>
            <p className="hint" style={{ margin: 0 }}>{{
              producto: "10 a 15 s: el primer fotograma y el cierre con la foto real del producto y el logo, y el video entre los dos.",
              animado: "Escenas dibujadas con código, una locución y subtítulos. La IA escribe el guion de esta publicación; el mp4 se pone en ella al renderizar.",
              cancion: "Tu canción ya grabada (el fragmento del reel) con su letra sincronizada, en el estilo guardado del cliente. No se genera voz; el mp4 se pone en esta publicación al renderizar.",
            }[forma] ?? "Guion por planos, el storyboard para revisar y el video, montado aquí con la voz de la marca, el texto y el logo. Se hace en el servidor: puedes cerrar y volver."}</p>
          </div>
          <button type="button" className="btn-icon" onClick={onCerrar} disabled={creando} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        <div className="sheet-body">
          {error && <p role="alert" className="cerebro-error">{error}</p>}
          {!estudio && !error && <p className="hint">Cargando…</p>}
          {estudio && (
            <Suspense fallback={<p className="hint">Cargando…</p>}>
              <FlujoReel
                client={client} estudio={estudio} onCreando={setCreando}
                inicial={{
                  idea, preset: presetDePilar(post.pilar, post.pilarSub) || "", productoId: post.productoId ?? "", postId: post.id ?? null, calendarId: cal ? cal.dbId || cal.id : null,
                  forma, post: { pilar: post.pilar ?? "", pilarSub: post.pilarSub ?? "", productoId: post.productoId ?? "", producto: post.producto ?? "", nivel: post.nivel ?? "", deseo: post.deseo ?? "", perfil: post.perfil ?? "" },
                  // El guion que ya tiene la publicación: el reel lo sigue en vez de inventar otro.
                  guionPost: String(post.guion ?? "").trim().slice(0, 3000),
                }}
                // `quedarse`: el servidor ya lo puso en la publicación y la pantalla sólo se pone al día (no se cierra).
                onPoner={(archivos, opciones = {}) => { onPoner(archivos, opciones); if (!opciones.quedarse) onCerrar(); }}
                onListo={onCerrar}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}
