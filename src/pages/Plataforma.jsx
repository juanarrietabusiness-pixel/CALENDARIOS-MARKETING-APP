import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../components/Icon";
import { navegar } from "../lib/rutas";
import { fmtDate } from "../utils";
import {
  cargarEspacios, cargarEspacio, cargarRegistro, cargarAltas, crearAlta, cancelarAlta, fijarCredito, recargar,
  enlaceDeAlta, mensajeDeAlta, nombreDeEspacio, textoDelRegistro,
} from "../lib/plataformaApi";

// ============================================================
// «Plataforma»: todas las empresas, para quien lleva la plataforma
//
// docs/propuesta-calendario-para-empresas.md (Fase 1). Es una pantalla APARTE de la agencia: no carga nada en el panel
// ni cambia el espacio en el que se trabaja. Arriba, «Mi agencia» vuelve al panel de siempre.
//
//   · Dar de alta una empresa: un enlace de una semana con el que el emprendedor crea su cuenta y SU espacio.
//   · Las empresas: cada una con personas, clientes, gasto de 30 días y la última actividad; «Ver» abre el detalle,
//     SÓLO LECTURA, y queda en el registro.
//   · Los créditos de IA de cada empresa (Fase 2): lo que incluye al mes y las recargas de este mes. Al gastarlos, su IA
//     se detiene; la agencia no lleva créditos de la plataforma.
//   · Las altas dadas y el registro de lo que se miró.
// ============================================================

const dia = (iso) => (iso ? fmtDate(new Date(iso)) : "—");
const usd = (n) => `${(Number(n) || 0).toFixed(2).replace(".", ",")} $`;

function Detalle({ id }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    cargarEspacio(id).then((x) => vivo && setD(x), (e) => vivo && setError(e.message || "No se pudo abrir."));
    return () => { vivo = false; };
  }, [id]);
  if (error) return <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>;
  if (!d) return <p role="status" className="hint">Abriendo…</p>;
  const redes = Object.entries(d.redes ?? {});
  return (
    <div className="plataforma-detalle">
      <p className="hint">Sólo lectura{d.agencia ? "" : ": esta consulta queda en el registro"}.</p>
      <h3 className="label">Personas</h3>
      <ul className="plataforma-lista">
        {d.personas.map((p) => (
          <li key={p.correo}>{p.nombre || p.correo} · {p.correo} · {p.rol === "admin" ? "administra" : p.soloLectura ? "sólo mira" : "edita"}</li>
        ))}
      </ul>
      <h3 className="label">Clientes ({d.clientes.length})</h3>
      {d.clientes.length === 0 ? <p className="hint">Todavía no tiene clientes.</p> : (
        <ul className="plataforma-lista">
          {d.clientes.map((c) => (
            <li key={c.id}>{c.nombre}{c.rubro ? ` · ${c.rubro}` : ""} · {c.meses} {c.meses === 1 ? "mes" : "meses"} en el calendario</li>
          ))}
        </ul>
      )}
      <h3 className="label">Gasto de IA por mes</h3>
      {d.gastoPorMes.length === 0 ? <p className="hint">Sin gasto en los últimos seis meses.</p> : (
        <ul className="plataforma-lista">
          {d.gastoPorMes.map((g) => <li key={g.mes}>{g.mes}: {usd(g.usd)} · {g.llamadas} llamadas</li>)}
        </ul>
      )}
      <h3 className="label">Redes conectadas</h3>
      <p className="hint">
        {d.metaConectado ? "Meta conectado. " : "Meta sin conectar. "}
        {redes.length ? redes.map(([red, n]) => `${red}: ${n}`).join(" · ") : "Ninguna cuenta elegida."}
      </p>
    </div>
  );
}

/** Los créditos de IA de una empresa: lo gastado este mes, cambiar lo que incluye y recargar. */
function Creditos({ espacio, onCambio }) {
  const ids = useId();
  const plan = espacio.plan;
  const [credito, setCredito] = useState(plan ? String(plan.credito) : "");
  const [recarga, setRecarga] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try {
      await accion();
      setAviso({ tipo: "ok", texto: ok });
      onCambio();
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar." });
    }
    setOcupado(false);
  };

  const gastado = espacio.gastoMes ?? 0;
  const pct = plan?.limite > 0 ? Math.min(100, Math.round((gastado / plan.limite) * 100)) : plan ? 100 : 0;
  return (
    <div className="plataforma-creditos" role="group" aria-labelledby={`${ids}-t`}>
      <p id={`${ids}-t`} className="hint">
        {plan
          ? <>IA este mes: <strong>{usd(gastado)}</strong> de {usd(plan.limite)}{plan.extra > 0 ? ` (${usd(plan.credito)} del plan + ${usd(plan.extra)} de recarga)` : ""}{pct >= 100 ? " · agotados: su IA está detenida" : pct >= 80 ? " · cerca del tope" : ""}</>
          : <>Sin créditos de la plataforma: su IA sólo tiene el tope que ella misma se ponga. IA este mes: {usd(gastado)}.</>}
      </p>
      <div className="plataforma-acciones">
        <label className="sr-only" htmlFor={`${ids}-c`}>Créditos de IA al mes en US$ para {nombreDeEspacio(espacio)}</label>
        <input id={`${ids}-c`} className="input plataforma-cifra" inputMode="decimal" value={credito} placeholder="Al mes"
          onChange={(e) => setCredito(e.target.value)} />
        <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado || !credito.trim()}
          onClick={() => hacer(() => fijarCredito(espacio.id, credito), `Créditos al mes: ${usd(credito.replace(",", "."))}.`)}>
          Guardar al mes
        </button>
        <label className="sr-only" htmlFor={`${ids}-r`}>Recarga en US$ sólo para este mes</label>
        <input id={`${ids}-r`} className="input plataforma-cifra" inputMode="decimal" value={recarga} placeholder="Recarga"
          onChange={(e) => setRecarga(e.target.value)} />
        <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado || !recarga.trim()}
          onClick={() => hacer(async () => { await recargar(espacio.id, recarga); setRecarga(""); }, `Recargado ${usd(recarga.replace(",", "."))} para este mes.`)}>
          Recargar
        </button>
      </div>
      <div role="status" aria-live="polite">
        {aviso && <p className={`notice notice-${aviso.tipo === "ok" ? "ok" : "error"}`} style={{ display: "block" }}>{aviso.texto}</p>}
      </div>
    </div>
  );
}

function DarAlta({ onCreada }) {
  const ids = useId();
  const [empresa, setEmpresa] = useState("");
  const [email, setEmail] = useState("");
  const [credito, setCredito] = useState("10");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [hecha, setHecha] = useState(null);
  const [copiado, setCopiado] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    if (!empresa.trim() || enviando) return;
    setEnviando(true);
    setError("");
    try {
      const r = await crearAlta({ empresa, email, credito });
      setHecha({ empresa: empresa.trim(), enlace: enlaceDeAlta(r.testigo) });
      setEmpresa("");
      setEmail("");
      onCreada();
    } catch (err) {
      setError(err.message || "No se pudo crear el alta.");
    }
    setEnviando(false);
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(hecha.enlace); setCopiado(true); } catch { setCopiado(false); }
  };

  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>Dar de alta una empresa</h2>
      <p className="hint">
        El emprendedor recibe un enlace, pone su correo y una contraseña, y entra en SU espacio, vacío y aparte del tuyo.
        Sus redes las conectas tú como socio hasta que Meta apruebe la app.
      </p>
      <form onSubmit={enviar} className="plataforma-form">
        <div className="field">
          <label className="label" htmlFor={`${ids}-empresa`}>Empresa</label>
          <input id={`${ids}-empresa`} className="input" value={empresa} maxLength={80} required
            onChange={(e) => setEmpresa(e.target.value)} placeholder="Panadería La Espiga" />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-email`}>Correo (opcional)</label>
          <input id={`${ids}-email`} className="input" type="email" value={email} autoComplete="off"
            onChange={(e) => setEmail(e.target.value)} placeholder="Si lo sabes, va escrito en el enlace" />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-credito`}>Créditos de IA al mes (US$)</label>
          <input id={`${ids}-credito`} className="input" inputMode="decimal" value={credito} required
            onChange={(e) => setCredito(e.target.value)} aria-describedby={`${ids}-credito-pista`} />
          <p id={`${ids}-credito-pista`} className="hint">Al gastarlos, su IA se detiene hasta el mes siguiente o una recarga.</p>
        </div>
        <button className="btn btn-primary" type="submit" disabled={!empresa.trim() || !credito.trim() || enviando}>
          <Icon name="link" size={16} /> {enviando ? "Creando…" : "Crear enlace"}
        </button>
      </form>
      {error && <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>}
      <div role="status" aria-live="polite">
        {hecha && (
          <div className="notice notice-ok plataforma-enlace" style={{ display: "block" }}>
            <p>Enlace para <strong>{hecha.empresa}</strong>. Sólo se ve ahora: cópialo o mándalo.</p>
            <p className="plataforma-url">{hecha.enlace}</p>
            <div className="plataforma-acciones">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copiar}>
                <Icon name="copy" size={16} /> {copiado ? "Copiado" : "Copiar"}
              </button>
              <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(mensajeDeAlta(hecha.empresa, hecha.enlace))}`}>
                Mandar por WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Plataforma({ yo }) {
  const ids = useId();
  const [espacios, setEspacios] = useState(null);
  const [altas, setAltas] = useState([]);
  const [registro, setRegistro] = useState([]);
  const [abierto, setAbierto] = useState(null);
  const [quitar, setQuitar] = useState(null);
  const [error, setError] = useState("");

  const releer = useCallback(async () => {
    try {
      const [e, a, r] = await Promise.all([cargarEspacios(), cargarAltas(), cargarRegistro()]);
      setEspacios(e.espacios);
      setAltas(a);
      setRegistro(r);
      setError("");
    } catch (err) {
      setError(err.message || "No se pudo cargar la plataforma.");
    }
  }, []);
  useEffect(() => { releer(); }, [releer]);
  // Al abrir un detalle se escribe una línea del registro: se relee para que se vea.
  useEffect(() => { if (abierto) cargarRegistro().then(setRegistro, () => {}); }, [abierto]);

  if (!yo?.plataforma) {
    return <p className="notice notice-warn" style={{ display: "block" }}>Esta pantalla es sólo para quien lleva la plataforma.</p>;
  }

  const quitarAlta = async (id) => {
    try { await cancelarAlta(id); setQuitar(null); releer(); } catch (err) { setError(err.message || "No se pudo quitar."); }
  };
  const total = (espacios ?? []).reduce((n, e) => n + e.gasto, 0);

  return (
    <div className="plataforma">
      <div className="page-header">
        <div className="page-header-top">
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title">Plataforma</h1>
            <p className="page-meta">Todas las empresas que usan el calendario. Tu agencia sigue igual, aparte.</p>
          </div>
          <div className="plataforma-cambio" role="group" aria-label="Qué ver">
            <button type="button" className="btn btn-secondary btn-sm" aria-pressed="false" onClick={() => navegar("/")}>
              <Icon name="home" size={16} /> Mi agencia
            </button>
            <button type="button" className="btn btn-primary btn-sm" aria-pressed="true">
              <Icon name="building" size={16} /> Plataforma
            </button>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>}

      <DarAlta onCreada={releer} />

      <section aria-labelledby={`${ids}-e`} className="plataforma-seccion">
        <h2 className="label" id={`${ids}-e`}>
          Empresas {espacios ? `(${espacios.length}) · ${usd(total)} de IA en 30 días` : ""}
        </h2>
        {!espacios ? <p role="status" className="hint">Cargando…</p> : (
          <ul className="plataforma-espacios">
            {espacios.map((e) => (
              <li key={e.id} className="card">
                <div className="plataforma-fila">
                  <div style={{ minWidth: 0 }}>
                    <p className="plataforma-nombre">{nombreDeEspacio(e)}</p>
                    <p className="hint">
                      {e.fundador || e.correo} · desde {dia(e.desde)} · {e.personas} {e.personas === 1 ? "persona" : "personas"} ·{" "}
                      {e.clientes} {e.clientes === 1 ? "cliente" : "clientes"} · {usd(e.gasto)} en 30 días · último mes guardado {dia(e.actividad)}
                    </p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" aria-expanded={abierto === e.id}
                    aria-controls={`${ids}-d-${e.id}`} onClick={() => setAbierto(abierto === e.id ? null : e.id)}>
                    <Icon name="eye" size={16} /> {abierto === e.id ? "Cerrar" : "Ver"}
                  </button>
                </div>
                {!e.agencia && <Creditos key={`${e.id}-${e.plan?.credito ?? "x"}`} espacio={e} onCambio={releer} />}
                {abierto === e.id && <div id={`${ids}-d-${e.id}`}><Detalle id={e.id} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${ids}-a`} className="plataforma-seccion">
        <h2 className="label" id={`${ids}-a`}>Altas</h2>
        {altas.length === 0 ? <p className="hint">Todavía no has dado ninguna.</p> : (
          <ul className="plataforma-lista">
            {altas.map((a) => (
              <li key={a.id} className="plataforma-fila">
                <span>{a.empresa}{a.email ? ` · ${a.email}` : ""}{a.credito > 0 ? ` · ${usd(a.credito)} al mes` : ""} · {a.estado === "aceptada" ? `aceptada el ${dia(a.aceptada)}` : a.estado === "vencida" ? "vencida" : `pendiente hasta el ${dia(a.expira)}`}</span>
                {a.estado !== "aceptada" && (quitar === a.id ? (
                  <span className="plataforma-acciones">
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => quitarAlta(a.id)}>Sí, quitar</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuitar(null)}>No</button>
                  </span>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuitar(a.id)}>Quitar</button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${ids}-r`} className="plataforma-seccion">
        <h2 className="label" id={`${ids}-r`}>Registro</h2>
        {registro.length === 0 ? <p className="hint">Nada todavía.</p> : (
          <ul className="plataforma-lista">
            {registro.slice(0, 30).map((r) => <li key={r.id}>{dia(r.fecha)} · {r.quien || "—"}: {textoDelRegistro(r)}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
