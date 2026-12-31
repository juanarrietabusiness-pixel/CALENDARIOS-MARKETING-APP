import { useId } from "react";

// «Cuenta publicitaria»: en cuál se trabaja, para un cliente con varias (una por sucursal). Con una no se ve nada. Sus
// datos, de hooks/useCuentas.js.
export default function SelectorCuenta({ cuentas, cuenta, varias, elegir }) {
  const id = useId();
  if (!varias) return null;
  return (
    <div className="field selector-cuenta" style={{ margin: "0 0 var(--sp-3)", maxWidth: 420 }}>
      <label className="label" htmlFor={id}>Cuenta publicitaria</label>
      <select id={id} className="input" value={cuenta.externoId} onChange={(e) => elegir(e.target.value)} aria-describedby={`${id}-p`}>
        {cuentas.map((c) => <option key={c.id} value={c.externoId}>{c.nombre || c.externoId} · {c.moneda}</option>)}
      </select>
      <p id={`${id}-p`} className="hint">Todo lo de aquí abajo es sólo de esta cuenta: campañas, cifras, plan, borradores e informes.</p>
    </div>
  );
}
