// ============================================================
// El visor: una pieza a la vez, a pantalla completa, con sus dos botones
//
// Es la «Revisión rápida» de lo que falta y también cómo se ven las historias (una tras otra, como en Instagram). La lista
// se congela al abrir: si se recalculara, cada respuesta sacaría la pieza de la lista y el índice saltaría una. Y al pasar
// a la siguiente los botones esperan un momento: un doble toque aprobaba también la que nadie había visto.
// ============================================================
import { useEffect, useId, useRef, useState } from "react";
import Icon from "../../components/Icon";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { textoPara } from "../../lib/publicacion";
import { Etiqueta, Medios, Texto, AvisoDeIdea } from "./Piezas";
import PedirCambio from "./PedirCambio";
import { ETIQUETA_ESTADO, fechaCorta, hora12 } from "./comun";
import "./Visor.css";

const ESPERA_MS = 450;

export default function Visor({ piezas, inicio = 0, estados, token, estilo, onAprobar, onCambio, onCerrar, titulo = "Revisión", aviso = null, volverA = null }) {
  const ref = useDialogA11y(onCerrar);
  const ids = useId();
  const [lista] = useState(piezas);
  const [i, setI] = useState(inicio);
  const [pidiendo, setPidiendo] = useState(false);
  const post = lista[i];

  // Un reloj y no un estado: el segundo toque de un doble toque llega antes de que React vuelva a pintar.
  const cambio = useRef(0);
  const ir = (n) => { cambio.current = performance.now(); setPidiendo(false); setI(Math.max(0, Math.min(lista.length, n))); };
  const listo = () => performance.now() - cambio.current > ESPERA_MS;
  const alResponder = (responder) => (...a) => { if (listo()) responder(post, ...a, () => ir(i + 1)); };

  // Al deshacer se vuelve a la pieza de la que se trataba.
  useEffect(() => {
    const k = volverA ? lista.findIndex((p) => p.id === volverA.id) : -1;
    if (k >= 0) { cambio.current = performance.now(); setPidiendo(false); setI(k); }
  }, [volverA, lista]);

  const estado = post ? estados[post.id] : null;
  const texto = post && post.format !== "historia" ? textoPara(post, "instagram") : "";

  return (
    <div className="overlay visor-capa">
      <div
        ref={ref} role="dialog" aria-modal="true" aria-label={titulo} className="aprobar visor" style={estilo}
        onKeyDown={(e) => {
          if (/^(TEXTAREA|INPUT|VIDEO)$/.test(e.target.tagName)) return;
          if (e.key === "ArrowRight" && post) ir(i + 1);
          if (e.key === "ArrowLeft") ir(i - 1);
        }}
      >
        <div className="visor-barra" aria-hidden="true"><span style={{ width: `${(Math.min(i + 1, lista.length) / lista.length) * 100}%` }} /></div>
        <header className="visor-cabecera">
          {post ? (
            <p id={`${ids}-t`} aria-live="polite">
              <Etiqueta formato={post.format} />
              <span><strong>{fechaCorta(post._fecha)}</strong>{post.publishTime ? ` · ${hora12(post.publishTime)}` : ""}<span className="visor-cuenta"> · {i + 1} de {lista.length}</span></span>
            </p>
          ) : <p><strong>¡Listo!</strong></p>}
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar"><Icon name="close" /></button>
        </header>
        {post ? (
          <>
            <div className="visor-cuerpo" key={post.id} data-historia={post.format === "historia" || undefined}>
              {post.aprobacion === "idea" && <AvisoDeIdea />}
              <div className="visor-pieza">
                <Medios post={post} token={token} auto />
              </div>
              <Texto texto={texto} limite={160} />
              {post.guion && post.aprobacion === "idea" && <p className="aprobar-texto">{post.guion}</p>}
            </div>
            <footer className="visor-pie">
              {pidiendo ? (
                <PedirCambio key={post.id} onCancelar={() => setPidiendo(false)} onEnviar={alResponder(onCambio)} onAprobar={alResponder(onAprobar)} />
              ) : (
                <>
                  <div className="visor-mover">
                    <button type="button" className="btn btn-ghost" disabled={i === 0} onClick={() => ir(i - 1)}><Icon name="chevronLeft" size={18} /> Anterior</button>
                    {estado !== "pendiente" && <span className="aprobar-estado" data-estado={estado}>{ETIQUETA_ESTADO[estado]}</span>}
                    <button type="button" className="btn btn-ghost" onClick={() => ir(i + 1)}>{estado === "aprobada" || estado === "cambios" ? "Siguiente" : "Saltar"} <Icon name="chevronRight" size={18} /></button>
                  </div>
                  <div className="visor-botones">
                    <button type="button" className="btn aprobar-btn-cambios" onClick={() => { if (listo()) setPidiendo(true); }}>
                      <Icon name="pencil" size={18} /> Pedir un cambio
                    </button>
                    <button type="button" className="btn aprobar-btn-ok" onClick={() => { if (estado !== "aprobada") alResponder(onAprobar)(""); else if (listo()) ir(i + 1); }}>
                      <Icon name={estado === "aprobada" ? "check" : "thumbsUp"} size={18} /> {estado === "aprobada" ? "Ya aprobada" : "Me gusta, aprobar"}
                    </button>
                  </div>
                </>
              )}
            </footer>
          </>
        ) : (
          <div className="visor-fin">
            <Icon name="checkCircle" size={48} />
            <h2>Llegaste al final</h2>
            <p>Lo que respondiste ya está guardado. Lo que saltaste te espera en la página.</p>
            <button type="button" className="btn aprobar-btn-marca" onClick={onCerrar}>Volver al calendario</button>
          </div>
        )}
        {/* Dentro del diálogo: detrás de él no se veía ni el «Deshacer» ni que algo no se guardó. */}
        {aviso}
      </div>
    </div>
  );
}
