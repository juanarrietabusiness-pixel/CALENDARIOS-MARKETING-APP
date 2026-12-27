import { useState } from "react";
import Icon from "../Icon";
import { salirDeVisita } from "../../lib/plataformaApi";

/** Mientras quien lleva la plataforma mira la aplicación como una empresa (0098): de quién es lo que ve, y la salida. */
export default function BarraVisita({ empresa }) {
  const [error, setError] = useState("");
  const salir = async () => {
    // Recarga entera: nada de lo de esa empresa se queda en la memoria de la pantalla.
    try { await salirDeVisita(); window.location.assign("/plataforma"); } catch (e) { setError(e.message || "No se pudo salir."); }
  };
  return (
    <div role="region" aria-label="Estás mirando otra empresa" className="barra-visita">
      <Icon name="eye" size={18} />
      <span style={{ flex: 1 }}>Ves lo de <strong>{empresa}</strong>. Aquí no se cambia nada.{error ? ` ${error}` : ""}</span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={salir}>Salir</button>
    </div>
  );
}
