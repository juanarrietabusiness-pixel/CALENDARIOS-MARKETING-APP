import { useEffect, useState } from "react";
import Icon from "./Icon";
import { pedir } from "../lib/db";

// «¿Qué hay de nuevo?» (0101; docs/auditoria-interfaz-2026-12.md, E3): los avisos cortos que escribe quien lleva la
// plataforma, en el inicio de cada empresa. Se ve la más reciente que esta persona no haya cerrado; cuál cerró lo
// recuerda su navegador (no hace falta una fila por persona para un aviso). Sin novedades, nada.
const CLAVE = "novedades-vistas";
const vistas = () => { try { return new Set(JSON.parse(localStorage.getItem(CLAVE) || "[]")); } catch { return new Set(); } };

export default function Novedades() {
  const [lista, setLista] = useState([]);
  const [cerradas, setCerradas] = useState(vistas);
  useEffect(() => {
    let vivo = true;
    pedir("/novedades").then((r) => vivo && setLista(r?.novedades ?? []), () => {});
    return () => { vivo = false; };
  }, []);
  const n = lista.find((x) => !cerradas.has(x.id));
  if (!n) return null;
  const cerrar = () => {
    const s = new Set(cerradas).add(n.id);
    // Sólo se guardan las que siguen publicadas: la lista no crece sin fin.
    try { localStorage.setItem(CLAVE, JSON.stringify([...s].filter((id) => lista.some((x) => x.id === id)))); } catch { /* vale para esta visita */ }
    setCerradas(s);
  };
  return (
    <section className="card novedad" aria-label="¿Qué hay de nuevo?">
      <span className="novedad-icono" aria-hidden="true"><Icon name="bell" size={18} /></span>
      <div className="novedad-texto">
        <p className="label" style={{ margin: 0 }}>¿Qué hay de nuevo?</p>
        <strong>{n.titulo}</strong>
        {n.texto && <p className="hint" style={{ margin: 0 }}>{n.texto}</p>}
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={cerrar}>Entendido</button>
    </section>
  );
}
