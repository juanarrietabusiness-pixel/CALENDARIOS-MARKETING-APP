import "./Consejos3Q.css";
import { useId } from "react";
import Icon from "../Icon";
import { useDialogA11y } from "../../hooks/useDialogA11y";

// ============================================================
// ANTES DE PAUSAR el único anuncio encendido de un conjunto
//
// Pausar es al momento y no gasta, así que no se pregunta… salvo cuando el anuncio es el ÚNICO encendido de su conjunto
// (src/lib/consejos3q.js, `antesDePausar`, con lo que la pantalla ya tiene cargado): al pausarlo, el conjunto sigue
// «activo» en Meta pero no muestra nada, y eso suele pasar sin que nadie lo quiera. Aquí se dice y se pregunta.
// ============================================================

/**
 * @param anuncio   { nombre }
 * @param conjunto  { nombre }
 * @param trabajando  mientras se pausa
 */
export default function DialogoPausar({ anuncio, conjunto, trabajando = false, onConfirmar, onClose }) {
  const ids = useId();
  const ref = useDialogA11y(() => { if (!trabajando) onClose(); });
  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget && !trabajando) onClose(); }}>
      <div ref={ref} className="dialog c3q-pausar" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} aria-describedby={`${ids}-d`}>
        <h3 id={`${ids}-t`} className="c3q-pausar-titulo"><Icon name="alert" size={20} /> <span>¿Pausar «{anuncio?.nombre}»?</span></h3>
        <div id={`${ids}-d`} className="c3q-pausar-texto">
          <p>Es el único anuncio encendido de «{conjunto?.nombre || "su conjunto"}»: al pausarlo, ese conjunto deja de mostrar anuncios.</p>
          <p className="hint">Si lo que quieres es cambiarlo por otro, sube antes el anuncio nuevo a ese conjunto y pausa éste después.</p>
        </div>
        <div className="c3q-pausar-botones">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={trabajando}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={onConfirmar} disabled={trabajando}>
            <Icon name="pause" size={16} /> {trabajando ? "Pausando…" : "Pausarlo"}
          </button>
        </div>
      </div>
    </div>
  );
}
