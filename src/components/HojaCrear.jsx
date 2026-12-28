import { useState } from "react";
import Icon from "./Icon";
import { useDialogA11y } from "../hooks/useDialogA11y";
import "./HojaCrear.css";

// ============================================================
// «＋ Crear»: la hoja que sube desde la barra de abajo del teléfono (entrega 1 de docs/auditoria-movil-2026-12.md).
// Todo lo que EMPIEZA una pieza, a un toque del pulgar: antes la barra no tenía ningún botón que creara. La agencia
// escoge primero para qué cliente (abre con el último que tocó); el negocio sólo tiene su marca.
// ============================================================

export default function HojaCrear({ clientes = [], clienteInicial = null, negocio = false, opciones = [], onCerrar }) {
  const ref = useDialogA11y(onCerrar);
  const [clienteId, setClienteId] = useState(() => clienteInicial ?? clientes[0]?.id ?? "");
  const elegir = (o) => { onCerrar(); o.hacer(clienteId || null); };
  return (
    <div className="overlay" data-hoja="" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div ref={ref} className="hoja" role="dialog" aria-modal="true" aria-label="Crear">
        <div className="hoja-cabecera">
          <h2 className="hoja-titulo">Crear</h2>
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        {!negocio && clientes.length > 1 && (
          <label className="hoja-cliente">
            <span>Para</span>
            <select className="input" value={clienteId} onChange={(e) => setClienteId(e.target.value)} aria-label="Para qué cliente">
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {!negocio && clientes.length === 0 && <p className="hoja-nota">Primero añade un cliente (en «Más»).</p>}
        <div className="hoja-opciones">
          {opciones.map((o) => (
            <button key={o.id} type="button" className="hoja-opcion" onClick={() => elegir(o)} disabled={o.pideCliente && !clienteId}>
              <span className="hoja-opcion-icono" aria-hidden="true"><Icon name={o.icono} size={22} /></span>
              <span className="hoja-opcion-titulo">{o.titulo}</span>
              <span className="hoja-opcion-nota">{o.nota}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
