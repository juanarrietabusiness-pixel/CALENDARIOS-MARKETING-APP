import { useEffect, useId, useRef, useState } from "react";
import * as api from "../../lib/anunciosApi";
import { whatsappDe, verWhatsApp } from "../../lib/anuncios";
import { numeroWhatsApp } from "../../lib/enviarCliente";

// ============================================================
// El número de WhatsApp al que escriben los que tocan el anuncio. Meta no deja cambiarlo después de crear la campaña:
// es obligatorio y se escoge aquí (el guardado del cliente sale ya puesto; o el de la página, uno que ya use la cuenta u otro escrito a mano) y sale en Revisar.
// ============================================================

export default function NumeroWhatsApp({ clientId, valor, onCambiar }) {
  const ids = useId();
  const [numeros, setNumeros] = useState(null);
  const alLlegar = useRef(null);
  // El guardado del cliente sale ya puesto, si nadie escribió otro mientras llegaba.
  alLlegar.current = (r) => { setNumeros(r); if (!valor && r.guardado) onCambiar(verWhatsApp(r.guardado)); };
  useEffect(() => {
    let vivo = true;
    api.whatsapps(clientId).then((r) => vivo && alLlegar.current(r)).catch(() => vivo && setNumeros({ pagina: "", usados: [] }));
    return () => { vivo = false; };
  }, [clientId]);
  const opciones = [...(numeros?.pagina ? [[numeros.pagina, "el de la página"]] : []), ...(numeros?.usados ?? []).slice(0, 5).map((n) => [n, "ya usado en sus anuncios"])];
  const elegido = whatsappDe(valor);
  return (
    <div className="field">
      <label className="label" htmlFor={`${ids}-w`}>Número de WhatsApp</label>
      <input id={`${ids}-w`} className="input" type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={valor || ""} placeholder="Ej.: +507 6123-4567"
        aria-describedby={`${ids}-ayuda`} aria-invalid={Boolean(valor) && !elegido} onChange={(e) => onCambiar(e.target.value)}
        onBlur={(e) => { const n = numeroWhatsApp(e.target.value); if (n) onCambiar(verWhatsApp(n)); }} />
      {opciones.length > 0 && (
        <div className="anu-chips" style={{ marginTop: "var(--sp-2)" }} role="group" aria-label="Números que ya usa el cliente">
          {opciones.map(([n, de]) => <button key={n} type="button" className="filter-chip" aria-pressed={elegido === n} onClick={() => onCambiar(verWhatsApp(n))}>{verWhatsApp(n)} · {de}</button>)}
        </div>
      )}
      <p id={`${ids}-ayuda`} className="hint">
        {elegido && elegido === numeros?.guardado ? "Es el que usa este cliente en sus anuncios. " : "Es obligatorio. El que uses queda guardado para la próxima campaña de este cliente. "}
        Después de crear la campaña, Meta no deja cambiarlo.
      </p>
    </div>
  );
}
