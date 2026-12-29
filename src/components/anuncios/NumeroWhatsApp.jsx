import { useEffect, useId, useState } from "react";
import * as api from "../../lib/anunciosApi";
import { whatsappDe, verWhatsApp } from "../../lib/anuncios";
import { numeroWhatsApp } from "../../lib/enviarCliente";

// ============================================================
// El número de WhatsApp al que escriben los que tocan el anuncio. Meta no deja cambiarlo después de crear la campaña:
// se escoge aquí (el de la página, uno que ya use la cuenta u otro escrito a mano) y sale en Revisar.
// ============================================================

export default function NumeroWhatsApp({ clientId, valor, onCambiar }) {
  const ids = useId();
  const [numeros, setNumeros] = useState(null);
  useEffect(() => {
    let vivo = true;
    api.whatsapps(clientId).then((r) => vivo && setNumeros(r)).catch(() => vivo && setNumeros({ pagina: "", usados: [] }));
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
        {valor ? "" : `Si lo dejas vacío, Meta pone el que tenga la página${numeros?.pagina ? ` (${verWhatsApp(numeros.pagina)})` : ""}. `}
        Escógelo bien: después de crear la campaña, Meta no deja cambiarlo.
      </p>
    </div>
  );
}
