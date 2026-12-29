import { useId, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { PUBLICOS_META, tipoDePublico, tamanoDicho, contactosDe, cifrarContactos, MAX_CONTACTOS, DIAS_MAX_INTERACCION, DIAS_MAX_WEB } from "../../lib/publicosMeta";
import { localActual } from "../../lib/local";
import "./PublicosMeta.css";

// ============================================================
// Los públicos de la cuenta publicitaria: cuáles hay, de qué tamaño, y crear uno sin salir del calendario
//
// Lo usan Anuncios → Crear (la tarjeta «Públicos») y el paso «Públicos» del editor de campañas. Crear uno no gasta. La
// lista de clientes se CIFRA AQUÍ, en el navegador, antes de salir: al servidor llegan sólo las huellas.
// ============================================================

const PAIS = () => localActual()?.id ?? "PA";

/** El formulario de crear. `onCreado(respuesta)`: el padre vuelve a leer la lista. */
export function CrearPublico({ clientId, publicos = [], onCreado }) {
  const ids = useId();
  const [tipo, setTipo] = useState("interactuaron");
  const [dias, setDias] = useState(90);
  const [origenId, setOrigen] = useState("");
  const [porcentaje, setPorcentaje] = useState(1);
  const [soloEnlace, setSoloEnlace] = useState("");
  const [pegado, setPegado] = useState("");
  const [pixeles, setPixeles] = useState(null);
  const [pixelId, setPixelId] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const t = tipoDePublico(tipo);
  const origenes = (publicos ?? []).filter((p) => !p.similar);
  const leidos = t.fuente === "lista" && pegado.trim() ? contactosDe(pegado) : null;

  const escoger = (id) => { setTipo(id); setDias(tipoDePublico(id).dias ?? 30); setAviso(null); setConfirmar(null); };
  const crear = async (e) => {
    e?.preventDefault?.();
    setAviso(null);
    setTrabajando(true);
    try {
      const filas = t.fuente === "lista" ? await cifrarContactos(leidos?.contactos.slice(0, MAX_CONTACTOS) ?? []) : undefined;
      const r = await api.crearPublico(clientId, {
        tipo, ...(t.dias ? { dias: Number(dias) } : {}), ...(filas ? { filas, ...(confirmar ? { confirmado: true } : {}) } : {}),
        ...(t.fuente === "similar" ? { origenId, pais: PAIS(), porcentaje: Number(porcentaje) } : {}),
        ...(t.fuente === "web" ? { ...(pixelId ? { pixelId } : {}), ...(tipo === "visitaron" && soloEnlace.trim() ? { soloEnlace: soloEnlace.trim() } : {}) } : {}),
      });
      setConfirmar(null);
      setPegado("");
      setAviso({ ok: true, texto: r.texto });
      onCreado?.(r);
    } catch (x) {
      if (x.estado === 409 && x.datos?.confirmar) setConfirmar(x.datos.confirmar);
      else {
        if (x.datos?.pixeles) setPixeles(x.datos.pixeles);
        setAviso({ ok: false, texto: x.message });
      }
    }
    setTrabajando(false);
  };

  return (
    <form className="anu-publico-nuevo" onSubmit={crear}>
      <fieldset className="anu-fieldset">
        <legend className="label">Qué público</legend>
        <div className="anu-chips" role="group" aria-label="Qué público">
          {PUBLICOS_META.filter((p) => p.crear).map((p) => (
            <button key={p.id} type="button" className="filter-chip" aria-pressed={tipo === p.id} onClick={() => escoger(p.id)}>{p.nombre}</button>
          ))}
        </div>
        <p className="hint">{t.que}</p>
        {t.noIncluye && <p className="hint"><strong>No incluye:</strong> {t.noIncluye}</p>}
      </fieldset>
      {t.dias && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-d`}>De los últimos cuántos días</label>
          <input id={`${ids}-d`} className="input" type="number" inputMode="numeric" min="1" max={t.fuente === "web" ? DIAS_MAX_WEB : DIAS_MAX_INTERACCION} value={dias} onChange={(e) => setDias(e.target.value)} />
        </div>
      )}
      {pixeles && t.fuente === "web" && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-p`}>Píxel</label>
          <select id={`${ids}-p`} className="input" value={pixelId} onChange={(e) => setPixelId(e.target.value)}>
            <option value="">Escoge el píxel</option>
            {pixeles.map((p) => <option key={p.id} value={p.id}>{p.nombre || p.id}</option>)}
          </select>
        </div>
      )}
      {tipo === "visitaron" && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-u`}>Sólo las páginas cuya dirección diga (opcional)</label>
          <input id={`${ids}-u`} className="input" value={soloEnlace} onChange={(e) => setSoloEnlace(e.target.value)} placeholder="Ej.: /ofertas" />
        </div>
      )}
      {t.fuente === "similar" && (
        <div className="anu-fechas">
          <div className="field">
            <label className="label" htmlFor={`${ids}-o`}>Parecidos a los de</label>
            <select id={`${ids}-o`} className="input" value={origenId} onChange={(e) => setOrigen(e.target.value)}>
              <option value="">{origenes.length ? "Escoge el público de origen" : "La cuenta no tiene públicos: crea uno primero"}</option>
              {origenes.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {tamanoDicho(p)}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor={`${ids}-pc`}>Qué tan parecidos</label>
            <select id={`${ids}-pc`} className="input" value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)}>
              {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n} %{n === 1 ? " (los más parecidos)" : n === 10 ? " (muchos más, menos parecidos)" : ""}</option>)}
            </select>
          </div>
        </div>
      )}
      {t.fuente === "lista" && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-l`}>Pega los contactos: uno por línea, con su teléfono, su correo o los dos</label>
          <textarea id={`${ids}-l`} className="textarea" rows={5} value={pegado} onChange={(e) => { setPegado(e.target.value); setConfirmar(null); }} placeholder={"6123-4567, ana@correo.com\n+507 6999-0000"} />
          <p className="hint">
            {leidos ? `${leidos.contactos.length} contactos${leidos.malos ? ` y ${leidos.malos} líneas que no se entienden (no se suben)` : ""}. ` : ""}
            Se cifran en tu navegador antes de salir. Sube sólo a personas que te dieron su permiso.
          </p>
        </div>
      )}
      {confirmar && <p className="notice notice-warn" role="status">{confirmar.resumen}</p>}
      {aviso && <p className={`notice ${aviso.ok ? "notice-ok" : "notice-error"}`} role={aviso.ok ? "status" : "alert"}>{aviso.texto}</p>}
      <button type="submit" className="btn btn-secondary" disabled={trabajando || (t.fuente === "similar" && !origenId) || (t.fuente === "lista" && !leidos?.contactos.length)}>
        <Icon name={confirmar ? "check" : "plus"} size={16} /> {trabajando ? "Creando…" : confirmar ? "Sí, subir la lista" : "Crear el público"}
      </button>
      <p className="hint">Crear un público no gasta dinero. Meta tarda unas horas en llenarlo.</p>
    </form>
  );
}

/** La tarjeta de Anuncios → Crear: los que hay con su tamaño, los que no se crean (se escogen) y «Crear un público». */
export default function PublicosMeta({ clientId, soloLectura = false }) {
  const [lista, setLista] = useState(null);
  const [fallo, setFallo] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const leer = async () => {
    setLeyendo(true);
    setFallo("");
    try { setLista(await api.publicos(clientId)); } catch (e) { setFallo(e.message); }
    setLeyendo(false);
  };
  const seUsan = PUBLICOS_META.filter((p) => !p.crear);
  return (
    <>
      <p className="hint">A quién le muestras los anuncios. El plan de campañas mira el tamaño de estos públicos para decidir qué campañas abrir.</p>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      {lista === null ? (
        <button type="button" className="btn btn-secondary btn-sm" disabled={leyendo} onClick={leer}><Icon name="users" size={14} /> {leyendo ? "Leyendo la cuenta…" : "Ver los públicos de la cuenta"}</button>
      ) : !lista.length ? <p className="hint">Esta cuenta no tiene públicos todavía.</p> : (
        <ul className="crear-anuncios-lista">
          {lista.map((p) => <li key={p.id}><div><strong>{p.nombre}</strong><span className="hint">{p.similar ? "Similar · " : ""}{tamanoDicho(p)}</span></div></li>)}
        </ul>
      )}
      {!soloLectura && (
        <details className="anu-mas">
          <summary>Crear un público</summary>
          <div className="anu-mas-cuerpo"><CrearPublico clientId={clientId} publicos={lista ?? []} onCreado={leer} /></div>
        </details>
      )}
      <ul className="hint anu-publicos-uso">{seUsan.map((p) => <li key={p.id}><strong>{p.nombre}:</strong> {p.que}</li>)}</ul>
    </>
  );
}
