// El nombre de quien revisa se pide en la PRIMERA respuesta, no antes de ver: así nadie tiene que presentarse para mirar.
import { useId, useState } from "react";
import { useDialogA11y } from "../../hooks/useDialogA11y";

export default function PedirNombre({ estilo, onListo, onCerrar }) {
  const ref = useDialogA11y(onCerrar);
  const id = useId();
  const [nombre, setNombre] = useState("");
  return (
    <div className="overlay aprobar-nombre-capa">
      <form ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} className="aprobar aprobar-nombre" style={estilo}
        onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) onListo(nombre.trim()); }}>
        <h2 id={`${id}-t`}>¿Quién responde?</h2>
        <p>Sólo esta vez: así tu agencia sabe de quién es cada respuesta.</p>
        <label htmlFor={id} className="label">Tu nombre</label>
        <input id={id} className="input" autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: María" />
        <div className="aprobar-fila">
          <button type="submit" className="btn aprobar-btn-marca" disabled={!nombre.trim()}>Guardar mi respuesta</button>
          <button type="button" className="btn btn-secondary" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}
