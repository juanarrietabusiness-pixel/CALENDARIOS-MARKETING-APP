import { useState } from "react";
import Icon from "../Icon";
import { salirDeVisita, entrarAPrueba, reiniciarPrueba } from "../../lib/plataformaApi";
import { preguntar } from "../../lib/preguntar";
import "./BarraVisita.css";

/**
 * Mientras quien lleva la plataforma está en otra empresa: de quién es lo que ve y la salida. Dos casos (0098 y 0099):
 * una empresa de verdad (sólo se mira) y SU negocio de prueba (ahí todo funciona, y se puede empezar de cero).
 * «Ver en teléfono» abre esta misma pantalla en una ventana del tamaño de un teléfono: la aplicación decide su forma por
 * el ancho de la ventana, así que es exactamente lo que ve el cliente en el suyo.
 */
export default function BarraVisita({ empresa, prueba = false }) {
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Recarga entera: nada de lo de esa empresa se queda en la memoria de la pantalla.
  const salir = async () => {
    try { await salirDeVisita(); window.location.assign(prueba ? "/" : "/plataforma"); } catch (e) { setError(e.message || "No se pudo salir."); }
  };
  const deCero = async () => {
    if (!(await preguntar("¿Empezar de cero? Se borra todo lo del negocio de prueba y nace uno nuevo, como una empresa en su primer día. Tu agencia no se toca.", { si: "Empezar de cero", peligro: true }))) return;
    setOcupado(true);
    setError("");
    try {
      await salirDeVisita();
      // Borrar los archivos puede pedir más de una vuelta.
      for (let i = 0; i < 6; i += 1) { const r = await reiniciarPrueba(); if (r.hecho !== false) break; }
      await entrarAPrueba();
      window.location.assign("/");
    } catch (e) { setOcupado(false); setError(e.message || "No se pudo empezar de cero."); }
  };
  const enTelefono = () => window.open(window.location.href, "vista-telefono", "width=390,height=844,noopener=no");
  return (
    <div role="region" aria-label={prueba ? "Estás en tu negocio de prueba" : "Estás mirando otra empresa"} className="barra-visita">
      <Icon name={prueba ? "flask" : "eye"} size={18} />
      <span style={{ flex: "1 1 200px" }}>
        {prueba
          ? <><span className="barra-visita-largo">Estás en tu <strong>negocio de prueba</strong>: lo ves como un cliente y todo funciona. Nada de aquí es real.</span><strong className="barra-visita-corto">Negocio de prueba</strong></>
          : <>Ves lo de <strong>{empresa}</strong><span className="barra-visita-largo">. Aquí no se cambia nada.</span></>}
        {error ? ` ${error}` : ""}
      </span>
      <button type="button" className="btn btn-ghost btn-sm barra-visita-telefono" onClick={enTelefono}><Icon name="smartphone" size={14} /> Ver en teléfono</button>
      {prueba && <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={deCero}>{ocupado ? "Empezando…" : <>{/* En el teléfono, una línea: el aviso se comía 109 px fijos. */}<span className="barra-visita-largo">Empezar de cero</span><span className="barra-visita-corto">De cero</span></>}</button>}
      <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado} onClick={salir}>{prueba ? <><span className="barra-visita-largo">Volver a mi agencia</span><span className="barra-visita-corto">Salir</span></> : "Salir"}</button>
    </div>
  );
}
