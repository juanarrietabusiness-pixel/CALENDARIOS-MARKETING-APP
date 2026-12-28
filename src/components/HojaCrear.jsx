import { useState } from "react";
import Icon from "./Icon";
import { useDialogA11y } from "../hooks/useDialogA11y";
import "./HojaCrear.css";

// ============================================================
// «＋ Crear»: la hoja que sube desde la barra de abajo del teléfono (entrega 1 de docs/auditoria-movil-2026-12.md).
// Todo lo que EMPIEZA una pieza, a un toque del pulgar: antes la barra no tenía ningún botón que creara. La agencia
// escoge primero para qué cliente (abre con el último que tocó); el negocio sólo tiene su marca.
// ============================================================

// ¿Se abrió desde el icono de la pantalla de inicio? (el manifiesto la abre «standalone»; iOS lo dice a su manera)
const instalada = () => typeof window !== "undefined"
  && (Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches) || window.navigator?.standalone === true);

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
          {opciones.map((o) => {
            const dentro = (
              <>
                <span className="hoja-opcion-icono" aria-hidden="true"><Icon name={o.icono} size={22} /></span>
                <span className="hoja-opcion-titulo">{o.titulo}</span>
                <span className="hoja-opcion-nota">{o.nota}</span>
              </>
            );
            // «Foto o video»: la opción ES el campo de archivo, así el toque abre la cámara o la galería del teléfono
            // sin un diálogo de por medio (un click() desde código, el iPhone lo ignora si no viene del toque).
            if (o.archivos) {
              return (
                <label key={o.id} className="hoja-opcion hoja-opcion-archivo">
                  {dentro}
                  <input type="file" multiple accept="image/*,video/*" className="sr-only" aria-label={`${o.titulo}: escoger del teléfono`}
                    onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) { onCerrar(); o.hacer(clienteId || null, fs); } }} />
                </label>
              );
            }
            return (
              <button key={o.id} type="button" className="hoja-opcion" onClick={() => elegir(o)} disabled={o.pideCliente && !clienteId}>
                {dentro}
              </button>
            );
          })}
        </div>
        <p className="hoja-truco">
          <Icon name="download" size={14} />
          {instalada()
            ? <span><strong>Truco:</strong> en tu galería, Instagram o TikTok toca «Compartir» y elige esta aplicación: llega aquí lista para guardar (en Android).</span>
            : <span><strong>Instálala en tu teléfono:</strong> en el menú del navegador, «Añadir a pantalla de inicio». Después podrás compartir fotos y enlaces desde tu galería directo aquí (en Android).</span>}
        </p>
      </div>
    </div>
  );
}
