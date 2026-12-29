import { useEffect, useId, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { MAX_ANUNCIOS } from "../../lib/anuncios";
import { borradorDeLote } from "../../lib/loteABorrador";
import { deLaFuente } from "../../hooks/useMediosDelAnuncio";
import { fechaEnZona } from "../../lib/agenda";
import { zonaDelEspacio } from "../../lib/zona";
import "./PublicosMeta.css";

// Anuncios → Crear → «Con varias piezas»: se marcan piezas de la galería o del calendario y salen como borrador de
// campaña, un anuncio por pieza, sin publicarlas en las redes. No toca Meta (src/lib/loteABorrador.js).
const FUENTES = [["galeria", "Galería"], ["calendario", "Calendario (sin publicar)"], ["publicadas", "Publicadas"]];

export default function LoteACampana({ clientId, onListo, onCancelar }) {
  const ids = useId();
  const [lista, setLista] = useState(null);
  const [fuente, setFuente] = useState("galeria");
  const [elegidas, setElegidas] = useState([]);
  const [nombre, setNombre] = useState("");
  const [fallo, setFallo] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    let vivo = true;
    api.medios(clientId).then((l) => vivo && setLista(l)).catch((e) => vivo && (setLista([]), setFallo(e.message)));
    return () => { vivo = false; };
  }, [clientId]);
  const alternar = (m) => setElegidas((l) => (l.some((x) => x.clave === m.clave) ? l.filter((x) => x.clave !== m.clave) : l.length < MAX_ANUNCIOS ? [...l, m] : l));
  const crear = async () => {
    setGuardando(true);
    setFallo("");
    try {
      const { borrador, avisos } = borradorDeLote(elegidas.map((m) => ({ claves: [m.clave], nombre: m.nombre, textos: m.texto ? [m.texto] : [] })), { hoy: fechaEnZona(new Date(), zonaDelEspacio()), nombre });
      onListo(await api.guardarBorrador(clientId, { borrador, nombre: borrador.nombre, origen: "lote" }), avisos);
    } catch (e) { setFallo(e.message); setGuardando(false); }
  };
  const visibles = deLaFuente(lista, fuente);
  return (
    <div className="anu-conjunto">
      <p className="hint">Marca hasta {MAX_ANUNCIOS} piezas: cada una será un anuncio. No hace falta publicarlas antes, y no aparecen en el perfil.</p>
      <div className="field">
        <label className="label" htmlFor={`${ids}-n`}>Nombre de la campaña</label>
        <input id={`${ids}-n`} className="input" value={nombre} maxLength={200} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Enero · Cunas · prueba de ideas" />
      </div>
      <div className="anu-chips" role="group" aria-label="De dónde salen las piezas">
        {FUENTES.map(([id, n]) => <button key={id} type="button" className="filter-chip" aria-pressed={fuente === id} onClick={() => setFuente(id)}>{n}</button>)}
      </div>
      {lista === null ? <p className="hint" role="status">Cargando…</p> : !visibles.length ? <p className="hint">No hay piezas aquí.</p> : (
        <ul className="anu-medios">
          {visibles.map((m) => (
            <li key={m.clave}>
              <button type="button" className="anu-medio" aria-pressed={elegidas.some((x) => x.clave === m.clave)} aria-label={`${m.tipo === "video" ? "Video" : "Imagen"}${m.nombre ? `: ${m.nombre}` : ""}`} onClick={() => alternar(m)}>
                {m.tipo === "video" ? <span className="anu-medio-video"><Icon name="video" size={24} /></span> : <img src={m.src} alt="" loading="lazy" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      <div className="anu-chips">
        <button type="button" className="btn btn-primary btn-sm" disabled={!elegidas.length || guardando} onClick={crear}>
          {guardando ? "Armando…" : elegidas.length ? `Armar el borrador con ${elegidas.length} ${elegidas.length === 1 ? "pieza" : "piezas"}` : "Marca las piezas"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
