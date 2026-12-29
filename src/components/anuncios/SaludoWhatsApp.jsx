import { useId } from "react";
import { MAX_SALUDO } from "../../lib/saludoAnuncio";

/** El saludo del chat y el mensaje ya escrito del cliente (src/lib/saludoAnuncio.js). `delAnuncio`: sin ellos, los de la campaña. */
export default function SaludoWhatsApp({ saludo = "", mensaje = "", onCambiar, delAnuncio = false }) {
  const ids = useId();
  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${ids}-s`}>Saludo al abrir el chat (opcional)</label>
        <textarea id={`${ids}-s`} className="textarea" rows={2} maxLength={MAX_SALUDO} value={saludo} onChange={(e) => onCambiar({ saludo: e.target.value })} placeholder="Ej.: ¡Hola! Cuéntanos qué producto te interesa." />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${ids}-m`}>Mensaje ya escrito del cliente (opcional)</label>
        <input id={`${ids}-m`} className="input" maxLength={MAX_SALUDO} value={mensaje} aria-describedby={`${ids}-h`} onChange={(e) => onCambiar({ mensajeChat: e.target.value })} placeholder="Ej.: Hola, quiero información de este producto" />
        <p id={`${ids}-h`} className="hint">
          Van los dos juntos. Que el mensaje nombre el producto: así sabes de qué anuncio viene cada persona. {delAnuncio ? "Vacíos, valen los de la campaña." : "Vacíos, Meta pone los suyos."}
        </p>
      </div>
    </>
  );
}
