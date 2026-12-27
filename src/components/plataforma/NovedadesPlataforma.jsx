import { useEffect, useId, useState } from "react";
import Icon from "../Icon";
import { cargarNovedades, publicarNovedad, quitarNovedad } from "../../lib/plataformaApi";
import { preguntar } from "../../lib/preguntar";

// /plataforma → Ajustes → «¿Qué hay de nuevo?» (0101): quien lleva la plataforma escribe un aviso corto (un estilo
// nuevo, una función) y cada empresa lo ve en su inicio hasta que lo cierra (src/components/Novedades.jsx).
const dia = (iso) => String(iso ?? "").slice(0, 10);

export default function NovedadesPlataforma() {
  const ids = useId();
  const [lista, setLista] = useState(null);
  const [f, setF] = useState({ titulo: "", texto: "" });
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  useEffect(() => { cargarNovedades().then((r) => setLista(r.novedades ?? []), () => setLista([])); }, []);

  const publicar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setAviso(null);
    try {
      setLista((await publicarNovedad(f)).novedades);
      setF({ titulo: "", texto: "" });
      setAviso({ ok: true, texto: "Publicada: las empresas la ven al entrar." });
    } catch (err) { setAviso({ texto: err.message || "No se pudo publicar." }); }
    setOcupado(false);
  };
  const quitar = async (n) => {
    if (!await preguntar(`¿Quitar «${n.titulo}»? Dejará de verse.`, { si: "Quitar", peligro: true })) return;
    try { setLista((await quitarNovedad(n.id)).novedades); } catch (err) { setAviso({ texto: err.message || "No se pudo quitar." }); }
  };

  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>¿Qué hay de nuevo? (aviso para las empresas)</h2>
      <p className="hint" style={{ marginTop: 0 }}>Un aviso corto que cada empresa ve en su inicio hasta que lo cierra. Sirve para contar un estilo nuevo o un cambio.</p>
      <form onSubmit={publicar} className="plataforma-form">
        <div className="field">
          <label className="label" htmlFor={`${ids}-ti`}>Título</label>
          <input id={`${ids}-ti`} className="input" maxLength={80} value={f.titulo} placeholder="Ya hay un estilo nuevo de carrusel" onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-te`}>Qué cambia (opcional)</label>
          <textarea id={`${ids}-te`} className="input" rows={2} maxLength={400} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={ocupado || !f.titulo.trim()}>
          <Icon name="send" size={16} /> {ocupado ? "Publicando…" : "Publicar el aviso"}
        </button>
      </form>
      <div role="status" aria-live="polite">{aviso && <p className={`notice ${aviso.ok ? "notice-ok" : "notice-error"}`} style={{ display: "block" }}>{aviso.texto}</p>}</div>
      {lista === null ? <p role="status" className="hint">Cargando…</p> : lista.length === 0 ? <p className="hint">Ninguno publicado.</p> : (
        <ul className="plataforma-lista">
          {lista.map((n) => (
            <li key={n.id} style={{ display: "flex", gap: "var(--sp-3)", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ minWidth: 0 }}><strong>{n.titulo}</strong> <span className="hint">· {dia(n.fecha)}</span>{n.texto && <><br /><span className="hint">{n.texto}</span></>}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => quitar(n)} aria-label={`Quitar «${n.titulo}»`}><Icon name="trash" size={14} /> Quitar</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
