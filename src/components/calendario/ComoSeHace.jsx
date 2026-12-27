import { useId } from "react";
import { COMOS, IDS_COMO, produccionDe, conComo, piezaDePost, limpiarProduccion } from "../../lib/comoSeHace";
import { catalogoCompleto } from "../../lib/estilosMarca";
import { fabricaDePieza } from "../../lib/estilosFabrica";

// ============================================================
// Cómo se hace la pieza y con qué estilo (`post.produccion`, src/lib/comoSeHace.js): el tipo de video de un reel (lo
// graba una persona, animado o escenas con IA) y el estilo de la marca que sigue. Lo pone el plan; aquí se cambia.
// ============================================================

export function TipoDeVideo({ form, onCambio }) {
  const id = useId();
  const { como } = produccionDe(form);
  return (
    <div style={{ marginTop: "var(--sp-3)" }}>
      <span className="label" id={id}>¿Cómo se hace?</span>
      <div className="segmented" role="group" aria-labelledby={id}>
        {IDS_COMO.map((k) => (
          <button key={k} type="button" className={`segmented-btn ${como === k ? "active" : ""}`} aria-pressed={como === k}
            onClick={() => onCambio(conComo(form, como === k ? "" : k))}>{COMOS[k].nombre}</button>
        ))}
      </div>
      {como && <p className="hint" style={{ margin: "var(--sp-1) 0 0" }}>{COMOS[como].ayuda}</p>}
    </div>
  );
}

export function EstiloDeLaPieza({ form, client, onCambio }) {
  const id = useId();
  const pieza = piezaDePost(form);
  if (!pieza) return null;
  const { estiloId } = produccionDe(form);
  const suyos = catalogoCompleto(client?.kitMarca ?? {}).filter((e) => e.piezas.includes(pieza));
  // El de fábrica que puso el plan de una empresa que aún no escogió, para que se vea con su nombre.
  const deFabrica = suyos.length ? [] : fabricaDePieza(pieza);
  if (!suyos.length && !estiloId) return null;
  const lista = [...suyos, ...deFabrica];
  return (
    <div className="field">
      <label className="label" htmlFor={id}>Estilo</label>
      <select id={id} className="input" value={lista.some((e) => e.id === estiloId) ? estiloId : ""}
        onChange={(e) => onCambio({ produccion: limpiarProduccion({ ...form.produccion, estiloId: e.target.value }) ?? undefined })}>
        <option value="">El que toque</option>
        {lista.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>
    </div>
  );
}
