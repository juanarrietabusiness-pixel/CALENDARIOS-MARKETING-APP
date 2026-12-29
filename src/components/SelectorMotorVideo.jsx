import { useId } from "react";
import { textoCosto } from "../lib/estudioCatalogo";

// ============================================================
// «Con qué motor» dentro de la caja del costo (Mejorar mi video, Nuevos ganchos): los que pueden con ese video, con el
// precio de cada uno. Lo que se escoge aquí vale SÓLO para ese video; el de siempre está en Ajustes → IA o en la Marca.
// ============================================================

export default function SelectorMotorVideo({ motores = [], valor = "", disabled = false, onCambiar }) {
  const id = useId();
  if (motores.length < 2) return null;
  const actual = motores.find((m) => m.id === valor);
  return (
    <div className="field" style={{ marginBottom: 0 }}>
      <label className="label" htmlFor={id}>Con qué motor</label>
      <select id={id} className="input" value={valor} disabled={disabled} onChange={(e) => onCambiar(e.target.value)}>
        {motores.map((m) => <option key={m.id} value={m.id}>{m.nombre} · {textoCosto(m.costo)}{m.recomendado ? " · recomendado" : ""}</option>)}
      </select>
      <p className="hint" style={{ margin: 0 }}>{actual?.recomendado && actual.porque ? `Recomendado: ${actual.porque}. ` : ""}Vale sólo para este video.</p>
    </div>
  );
}
