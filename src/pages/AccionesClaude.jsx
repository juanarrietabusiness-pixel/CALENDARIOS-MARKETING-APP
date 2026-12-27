import { useEffect, useId, useState } from "react";
import Icon from "../components/Icon";
import ConectaClaude from "../components/ConectaClaude";
import { useConexionClaude } from "../lib/conexionClaude";
import { leerRecetas, crearConClaude } from "../lib/recetasApi";
import { galeriaDeClaude, RECETAS_DE_DIARIO } from "../lib/accionesClaude";
import { SALIDAS_RECETA } from "../lib/recetas";
import { apagada, modoNegocio } from "../lib/sesionActual";
import "./AccionesClaude.css";

// ============================================================
// «Crear con Claude» (/claude): la galería de lo que se hace con un toque
//
// Cada tarjeta es una receta (src/lib/recetas.js y accionesClaude.js): se escoge, se añade un detalle si se quiere, y se
// abre claude.ai con el mensaje escrito. El pedido entero viaja por el conector (un handoff de un día), así que el
// mensaje es corto y el método se mejora en el servidor sin que nadie cambie nada. Lo de una función apagada no sale.
// ============================================================

export default function AccionesClaude({ clients = [], clienteInicial = null, pulso = 0 }) {
  const ids = useId();
  const { lista: conexiones, conectado, releer } = useConexionClaude(pulso);
  const [recetas, setRecetas] = useState(null);
  const [clienteId, setClienteId] = useState(() => clienteInicial ?? (clients.length === 1 ? clients[0].id : ""));
  // `?accion=<id>` (los atajos del inicio) la trae abierta.
  const [abierta, setAbierta] = useState(() => new URLSearchParams(window.location.search).get("accion"));
  // Un negocio ve las diez de todos los días; si llega a una que no está, la lista entera.
  const [corta, setCorta] = useState(() => modoNegocio() && !(abierta && !RECETAS_DE_DIARIO.includes(abierta)));
  const [indicacion, setIndicacion] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState("");
  // La agencia (D7): los grupos, plegados; abierto el primero (y el de la acción que venía en la dirección). Eran 6 pantallas.
  const [gruposAbiertos, setGruposAbiertos] = useState(null);
  const plegable = !modoNegocio();

  useEffect(() => {
    let vivo = true;
    leerRecetas().then((r) => vivo && setRecetas(r), (e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, []);

  // La que venía en la dirección, a la vista en cuanto está la lista.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("accion");
    if (recetas && id) requestAnimationFrame(() => document.getElementById(`accion-${id}`)?.scrollIntoView({ block: "center" }));
  }, [recetas]);

  // Un negocio que no ha conectado su Claude ve primero eso; las tarjetas, detrás, para saber qué podrá pedir.
  const sinConectar = modoNegocio() && Boolean(conexiones) && !conectado;
  const elegido = clients.find((c) => c.id === clienteId) ?? (clients.length === 1 ? clients[0] : null);

  const abrir = async (r) => {
    setOcupado(true);
    setError("");
    setAviso(null);
    try {
      setAviso({ id: r.id, ...(await crearConClaude(r, { clienteId: elegido.dbId || elegido.id, indicacion })) });
    } catch (e) {
      setError(e.message || "No se pudo preparar.");
    }
    setOcupado(false);
  };

  return (
    <div className="acciones-claude">
      <div className="page-header">
        <h1 className="page-title">Crear con Claude</h1>
        <p className="page-meta">Escoge qué quieres. Se abre tu Claude con el pedido escrito y lo que haga aparece en tu calendario.</p>
      </div>

      {conexiones && !conectado && (
        <section className="card acciones-claude-conecta" aria-labelledby={`${ids}-c`}>
          <h2 className="label" id={`${ids}-c`}>Primero, conecta tu Claude (una sola vez)</h2>
          <ConectaClaude conectado={conectado} onReleer={releer} corto={modoNegocio()} />
        </section>
      )}

      {clients.length === 0 && <p className="notice notice-warn">Crea primero una marca: Claude necesita saber para quién trabaja.</p>}
      {clients.length > 1 && (
        <div className="field acciones-claude-cliente">
          <label className="label" htmlFor={`${ids}-m`}>¿Para quién?</label>
          <select id={`${ids}-m`} className="input" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
            <option value="">Escoge…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}

      {error && <p role="alert" className="notice notice-error">{error}</p>}
      {!recetas && !error && <p role="status" className="hint">Cargando…</p>}

      {recetas && galeriaDeClaude(recetas, apagada, { negocio: modoNegocio(), soloDiario: corta }).map((g, i) => {
        const pedida = new URLSearchParams(window.location.search).get("accion");
        const abierto = !plegable || (gruposAbiertos ? gruposAbiertos.has(g.id) : pedida ? g.recetas.some((r) => r.id === pedida) : i === 0);
        const alternar = () => setGruposAbiertos((a) => {
          const n = new Set(a ?? (abierto ? [g.id] : []));
          if (n.has(g.id)) n.delete(g.id); else n.add(g.id);
          return n;
        });
        return (
        <section key={g.id} className="acciones-claude-grupo" aria-labelledby={`${ids}-g-${g.id}`}>
          <h2 id={`${ids}-g-${g.id}`}>
            {plegable
              ? <button type="button" className="acciones-claude-plegar" aria-expanded={abierto} onClick={alternar}><Icon name={abierto ? "chevronDown" : "chevronRight"} size={18} /> {g.nombre} <span className="hint">({g.recetas.length})</span></button>
              : g.nombre}
          </h2>
          {abierto && <p className="hint">{g.detalle}</p>}
          {abierto && <ul className="acciones-claude-lista">
            {g.recetas.map((r) => {
              const estaAbierta = abierta === r.id;
              return (
                <li key={r.id} id={`accion-${r.id}`} className="card acciones-claude-item" data-abierta={estaAbierta || undefined}>
                  <button type="button" className="acciones-claude-boton" aria-expanded={estaAbierta} aria-controls={`${ids}-d-${r.id}`}
                    onClick={() => { setAbierta(estaAbierta ? null : r.id); setIndicacion(""); setAviso(null); setError(""); }}>
                    <span className="acciones-claude-icono" aria-hidden="true"><Icon name={r.icono ?? "sparkles"} size={20} /></span>
                    <span className="acciones-claude-texto">
                      <strong>{r.titulo}</strong>
                      <span className="hint">{r.descripcion}</span>
                      {r.salida !== "plan" && <span className="acciones-claude-salida">{SALIDAS_RECETA[r.salida]}</span>}
                    </span>
                    <Icon name={estaAbierta ? "chevronUp" : "chevronDown"} size={18} />
                  </button>
                  {estaAbierta && (
                    <div id={`${ids}-d-${r.id}`} className="acciones-claude-detalle">
                      {r.preguntas?.length > 0 && <p className="hint">Claude te preguntará: {r.preguntas.join(" ")} Si quieres, contéstalo ya aquí.</p>}
                      <label className="label" htmlFor={`${ids}-i-${r.id}`}>Algo que deba saber (opcional)</label>
                      <textarea id={`${ids}-i-${r.id}`} className="input" rows={3} maxLength={600} value={indicacion} onChange={(e) => setIndicacion(e.target.value)} />
                      <button type="button" className="btn btn-primary" disabled={ocupado || !elegido || sinConectar} onClick={() => abrir(r)}>
                        <Icon name="external" size={16} /> {ocupado ? "Preparando…" : "Abrir en Claude"}
                      </button>
                      {sinConectar && <p className="hint">Conecta primero tu Claude, arriba: es una sola vez.</p>}
                      {!elegido && clients.length > 1 && <p className="hint">Escoge arriba para quién es.</p>}
                      <div role="status" aria-live="polite">
                        {aviso?.id === r.id && (
                          <div className="notice notice-ok" style={{ display: "block" }}>
                            <p>Se abrió Claude. {aviso.copiado ? "Si el mensaje no aparece escrito, pégalo: ya está copiado." : "Si no aparece escrito, copia esto y pégalo:"}</p>
                            <code className="acciones-claude-mensaje">{aviso.mensaje}</code>
                            <a href={aviso.enlace} target="_blank" rel="noopener noreferrer">Abrir Claude otra vez</a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>}
        </section>
        );
      })}
      {recetas && modoNegocio() && (
        <button type="button" className="btn btn-ghost" aria-expanded={!corta} onClick={() => setCorta((v) => !v)}>
          <Icon name={corta ? "chevronDown" : "chevronUp"} size={18} /> {corta ? "Ver todas las ideas" : "Ver sólo las de todos los días"}
        </button>
      )}
    </div>
  );
}
