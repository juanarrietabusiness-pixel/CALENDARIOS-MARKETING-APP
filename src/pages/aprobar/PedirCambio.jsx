// «Pedir un cambio»: atajos, lo que quiera contar y, si lo que escribió suena a «me gusta», una pregunta antes de mandarlo.
import { useId, useState } from "react";
import { ATAJOS_CAMBIO } from "./comun";
import { suenaAAprobacion } from "../../lib/respuestasCliente";

export default function PedirCambio({ onEnviar, onAprobar, onCancelar }) {
  const ids = useId();
  const [atajos, setAtajos] = useState([]);
  const [motivo, setMotivo] = useState("");
  const [duda, setDuda] = useState(false);
  const cuerpo = [atajos.length ? `[${atajos.join(", ")}]` : "", motivo.trim()].filter(Boolean).join(" ");

  return (
    <form
      className="aprobar-pedir"
      onSubmit={(e) => {
        e.preventDefault();
        if (!cuerpo) return;
        if (!duda && !atajos.length && suenaAAprobacion(motivo)) { setDuda(true); return; }
        onEnviar(cuerpo);
      }}
    >
      <p className="label" id={`${ids}-que`}>¿Qué quieres cambiar?</p>
      <div className="aprobar-atajos" role="group" aria-labelledby={`${ids}-que`}>
        {ATAJOS_CAMBIO.map((a) => (
          <button key={a} type="button" className="filter-chip" aria-pressed={atajos.includes(a)}
            onClick={() => setAtajos((x) => (x.includes(a) ? x.filter((y) => y !== a) : [...x, a]))}>
            {a}
          </button>
        ))}
      </div>
      <label htmlFor={`${ids}-motivo`} className="sr-only">Cuéntanos el cambio</label>
      <textarea id={`${ids}-motivo`} className="textarea" value={motivo} onChange={(e) => { setMotivo(e.target.value); setDuda(false); }}
        placeholder="Cuéntanos qué cambiarías" />
      {duda ? (
        <div className="aprobar-duda" role="alert">
          <p><strong>Parece que te gustó.</strong> ¿La aprobamos?</p>
          <div className="aprobar-fila">
            <button type="button" className="btn aprobar-btn-ok" onClick={() => onAprobar(motivo.trim())}>Sí, aprobarla</button>
            <button type="submit" className="btn btn-secondary">No, es un cambio</button>
          </div>
        </div>
      ) : (
        <div className="aprobar-fila">
          <button type="submit" className="btn aprobar-btn-cambios" disabled={!cuerpo}>Enviar el cambio</button>
          <button type="button" className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
        </div>
      )}
    </form>
  );
}
