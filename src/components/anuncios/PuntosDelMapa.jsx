import { useId, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { coordenadasDe, MAX_PUNTOS, RADIO_MIN_KM, RADIO_MAX_KM, RADIO_MIN_ESPECIAL_KM } from "../../lib/anuncios";
import "./PublicosMeta.css";

// «Gente cerca de»: los puntos del mapa de un conjunto y a cuántos kilómetros a la redonda se muestra. El punto sale de
// la dirección de la página de Facebook o de un enlace de Google Maps (o latitud y longitud) pegado aquí.
export default function PuntosDelMapa({ clientId, puntos, especial, onCambiar }) {
  const ids = useId();
  const [texto, setTexto] = useState("");
  const [fallo, setFallo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const minimo = especial ? RADIO_MIN_ESPECIAL_KM : RADIO_MIN_KM;
  const anadir = (p) => { setFallo(""); onCambiar([...puntos, { nombre: "", direccion: "", radio: Math.max(minimo, 5), ...p }]); };
  const pegar = (e) => {
    e.preventDefault();
    const c = coordenadasDe(texto);
    if (!c) { setFallo("No veo las coordenadas. En Google Maps, abre el local y copia la dirección larga del navegador (los enlaces cortos no las traen), o pega «8.98, -79.52»."); return; }
    anadir(c);
    setTexto("");
  };
  const deLaPagina = async () => {
    setBuscando(true);
    setFallo("");
    try {
      const { local } = await api.localDeLaPagina(clientId);
      if (local) anadir(local); else setFallo("La página de Facebook no tiene la dirección del local (o Meta no la da). Pega el enlace de Google Maps.");
    } catch (e) { setFallo(e.message); }
    setBuscando(false);
  };
  const poner = (i, cambios) => onCambiar(puntos.map((p, k) => (k === i ? { ...p, ...cambios } : p)));
  return (
    <fieldset className="anu-fieldset">
      <legend className="label">Gente cerca de un punto</legend>
      {puntos.length < MAX_PUNTOS && (
        <>
          <form className="anu-buscar" onSubmit={pegar}>
            <label className="sr-only" htmlFor={`${ids}-m`}>Enlace de Google Maps o coordenadas</label>
            <input id={`${ids}-m`} className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Enlace de Google Maps o 8.98, -79.52" autoComplete="off" />
            <button type="submit" className="btn btn-secondary" disabled={!texto.trim()}><Icon name="plus" size={16} /> Añadir</button>
          </form>
          <button type="button" className="btn btn-ghost btn-sm" disabled={buscando} onClick={deLaPagina}>{buscando ? "Buscando…" : "Usar la dirección de la página de Facebook"}</button>
        </>
      )}
      {fallo && <p className="hint" role="alert">{fallo}</p>}
      {puntos.length > 0 && (
        <ul className="anu-ciudades">
          {puntos.map((p, i) => (
            <li key={`${p.lat}-${p.lng}-${i}`}>
              <label className="sr-only" htmlFor={`${ids}-n${i}`}>Nombre del punto {i + 1}</label>
              <input id={`${ids}-n${i}`} className="input" value={p.nombre} maxLength={100} onChange={(e) => poner(i, { nombre: e.target.value })} placeholder={`${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`} />
              <label className="sr-only" htmlFor={`${ids}-r${i}`}>Kilómetros a la redonda del punto {i + 1}</label>
              <input id={`${ids}-r${i}`} className="input anu-radio" type="number" inputMode="numeric" min={minimo} max={RADIO_MAX_KM} value={p.radio} onChange={(e) => poner(i, { radio: e.target.value === "" ? "" : Number(e.target.value) })} />
              <span className="hint">km</span>
              <button type="button" className="btn-icon" aria-label={`Quitar el punto ${p.nombre || i + 1}`} onClick={() => onCambiar(puntos.filter((_, k) => k !== i))}><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Con un punto del mapa, Meta no admite además el país entero. De {minimo} a {RADIO_MAX_KM} km.</p>
    </fieldset>
  );
}
