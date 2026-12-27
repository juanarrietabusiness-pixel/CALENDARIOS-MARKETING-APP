import { useId } from "react";
import { useDialogA11y } from "../hooks/useDialogA11y";

/** El «¿seguro?» de la aplicación (lib/preguntar.js). El foco entra en «Cancelar»: un Intro de más no borra nada. */
export default function Pregunta({ titulo, detalle, si, no, peligro, responder }) {
  const ids = useId();
  const ref = useDialogA11y(() => responder(false));
  return (
    <div className="overlay" style={{ zIndex: 400 }} onClick={(e) => { if (e.target === e.currentTarget) responder(false); }}>
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={`${ids}-t`} aria-describedby={detalle ? `${ids}-d` : undefined}>
        <h2 id={`${ids}-t`} style={{ fontSize: "var(--fs-md)", margin: 0 }}>{titulo}</h2>
        {detalle && <p id={`${ids}-d`} style={{ color: "var(--text-dim)", fontSize: "var(--fs-sm)", margin: "var(--sp-2) 0 0" }}>{detalle}</p>}
        <div style={{ display: "flex", gap: "var(--sp-2)", marginTop: "var(--sp-5)" }}>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => responder(false)}>{no}</button>
          <button type="button" className={`btn ${peligro ? "btn-danger" : "btn-primary"}`} style={{ flex: 1 }} onClick={() => responder(true)}>{si}</button>
        </div>
      </div>
    </div>
  );
}
