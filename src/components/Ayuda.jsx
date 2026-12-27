import { useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { avisarPlataforma, enlaceWhatsApp, leerAyuda } from "../lib/ayudaApi";

/**
 * «Escríbenos»: abre el WhatsApp de quien lleva la plataforma con el mensaje escrito. Sin número puesto (/plataforma →
 * Ayuda) no hay botón: se enseña `sinNumero`, con palabras.
 */
export function BotonAyuda({ texto = "", etiqueta = "Escríbenos por WhatsApp", sinNumero = "", className = "btn btn-secondary btn-sm" }) {
  const [numero, setNumero] = useState("");
  useEffect(() => {
    let vivo = true;
    leerAyuda().then((a) => { if (vivo) setNumero(a.whatsapp || ""); });
    return () => { vivo = false; };
  }, []);
  if (!numero) return sinNumero ? <p className="hint">{sinNumero}</p> : null;
  return (
    <a className={className} href={enlaceWhatsApp(numero, texto)} target="_blank" rel="noopener noreferrer">
      <Icon name="message" size={16} /> {etiqueta}
    </a>
  );
}

/** «Avisar a Juancito Ads» (0095): un aviso en su campana, uno por motivo y día. Con `pregunta`, deja escribir qué pasa. */
export function BotonAvisar({ motivo, children, pregunta = "", className = "btn btn-primary btn-sm" }) {
  const [estado, setEstado] = useState(null);
  const [texto, setTexto] = useState("");
  const ids = useId();
  const avisar = async () => {
    setEstado({ ocupado: true });
    try {
      const r = await avisarPlataforma(motivo, texto);
      setEstado({ texto: r.yaEstaba ? "Ya habíamos recibido tu aviso de hoy: estamos en ello." : "Avisado. Te contestamos pronto." });
    } catch (e) {
      setEstado({ error: e.message || "No se pudo avisar." });
    }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--sp-2)", alignItems: "flex-start", width: pregunta ? "100%" : undefined }}>
      {pregunta && !estado?.texto && (
        <div className="field" style={{ margin: 0, width: "100%" }}>
          <label className="label" htmlFor={`${ids}-t`}>{pregunta}</label>
          <textarea id={`${ids}-t`} className="input" rows={2} maxLength={400} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
      )}
      <button type="button" className={className} onClick={avisar} disabled={Boolean(estado?.ocupado || estado?.texto)}>
        <Icon name={estado?.texto ? "check" : "send"} size={16} /> {estado?.ocupado ? "Avisando…" : children}
      </button>
      <div role="status" aria-live="polite">{estado?.texto && <p className="hint">{estado.texto}</p>}</div>
      {estado?.error && <p role="alert" className="notice notice-error">{estado.error}</p>}
    </div>
  );
}
