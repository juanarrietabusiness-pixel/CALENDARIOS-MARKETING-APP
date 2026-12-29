import { useEffect, useId, useState } from "react";
import * as api from "../../lib/anunciosApi";
import { OBJETIVOS } from "../../lib/anuncios";

// ============================================================
// ¿Campaña nueva, o conjuntos dentro de una que ya existe? Al escoger una, el objetivo es el suyo. Si ella reparte
// su presupuesto, los conjuntos nuevos van sin uno propio. Lo que no admita lo dice la revisión (el servidor la lee de Meta).
// ============================================================

const deLista = (c) => ({ id: c.id, nombre: c.nombre, ...(c.reparte ? { reparte: c.reparte } : {}) });

export default function EnCampana({ clientId, valor, poner }) {
  const ids = useId();
  const [abierto, setAbierto] = useState(Boolean(valor?.id));
  const [lista, setLista] = useState(null);
  const [fallo, setFallo] = useState("");
  useEffect(() => {
    if (!abierto || lista) return undefined;
    let vivo = true;
    api.campanas(clientId, 30)
      .then((r) => vivo && setLista((r.campanas ?? []).filter((c) => OBJETIVOS[c.objetivo] && !["ARCHIVED", "DELETED"].includes(c.status))))
      .catch((e) => { if (vivo) { setLista([]); setFallo(e.message); } });
    return () => { vivo = false; };
  }, [abierto, lista, clientId]);
  // Un borrador guardado puede traer el presupuesto que la campaña tenía entonces: se pone el de ahora.
  const actual = (lista ?? []).find((c) => c.id === valor?.id);
  useEffect(() => {
    if (actual && JSON.stringify(actual.reparte ?? null) !== JSON.stringify(valor?.reparte ?? null)) poner({ enCampana: deLista(actual) });
  }, [actual, valor, poner]);
  const escoger = (id) => {
    const c = (lista ?? []).find((x) => x.id === id);
    poner((p) => (c ? { enCampana: deLista(c), objetivo: c.objetivo, nombre: p.nombre || c.nombre.slice(0, 200) } : { enCampana: null }));
  };
  const opciones = valor?.id && !(lista ?? []).some((c) => c.id === valor.id) ? [{ id: valor.id, nombre: valor.nombre || valor.id }, ...(lista ?? [])] : lista ?? [];
  return (
    <fieldset className="anu-fieldset">
      <legend className="label">¿Dónde va?</legend>
      <div className="segmented" role="group" aria-label="Dónde va">
        <button type="button" className={`segmented-btn ${abierto ? "" : "active"}`} aria-pressed={!abierto} onClick={() => { setAbierto(false); poner({ enCampana: null }); }}>Campaña nueva</button>
        <button type="button" className={`segmented-btn ${abierto ? "active" : ""}`} aria-pressed={abierto} onClick={() => setAbierto(true)}>En una que ya existe</button>
      </div>
      {abierto && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-c`}>Campaña</label>
          <select id={`${ids}-c`} className="input" value={valor?.id ?? ""} onChange={(e) => escoger(e.target.value)}>
            <option value="">{lista === null ? "Cargando las campañas…" : opciones.length ? "Escoge la campaña" : "No hay campañas a las que agregar"}</option>
            {opciones.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.status === "ACTIVE" ? " · encendida" : ""}</option>)}
          </select>
          {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
          <p className="hint">Se agregan los conjuntos y sus anuncios, en pausa. Lo que ya corre no se toca.{valor?.id ? "" : " Si no escoges una, se crea una campaña nueva."}</p>
        </div>
      )}
    </fieldset>
  );
}
