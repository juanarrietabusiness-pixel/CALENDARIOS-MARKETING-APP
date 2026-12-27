import { useId } from "react";
import { PAISES, opcionesDeZona, zonasDe } from "../lib/paises";

/**
 * «¿En qué país está tu negocio?» (0097): el país y, si tiene varias, su hora. Lo usan el alta de /plataforma, la
 * invitación de una empresa y sus Ajustes. `onChange({ pais, zona })`: al cambiar de país, la zona es la de su capital.
 */
export default function CampoPais({ pais, zona, onChange, etiqueta = "País", pista = "", disabled = false }) {
  const ids = useId();
  const zonas = opcionesDeZona(pais);
  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${ids}-pais`}>{etiqueta}</label>
        <select id={`${ids}-pais`} className="input" value={pais} disabled={disabled} aria-describedby={pista ? `${ids}-pista` : undefined}
          onChange={(e) => onChange({ pais: e.target.value, zona: zonasDe(e.target.value)[0] })}>
          {PAISES.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        {pista && <p id={`${ids}-pista`} className="hint">{pista}</p>}
      </div>
      {zonas.length > 1 && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-zona`}>¿Qué hora usas?</label>
          <select id={`${ids}-zona`} className="input" value={zona} disabled={disabled} onChange={(e) => onChange({ pais, zona: e.target.value })}>
            {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
          </select>
        </div>
      )}
    </>
  );
}
