import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { DATOS_FORMULARIO, MAX_PREGUNTAS, formularioVacio, validarFormulario } from "../../lib/formulariosMeta";
import "./PublicosMeta.css";

// ============================================================
// El formulario de Meta de una campaña de clientes potenciales: escoger uno de la página o crear otro
//
// Meta no deja cambiar un formulario después de crearlo: por eso se confirma con lo que va a llevar (lo dice el servidor).
// Si falta un permiso, se dice cuál y se enlaza a concederlo.
// ============================================================

export default function FormularioMeta({ clientId, valor, onEscoger }) {
  const ids = useId();
  const [lista, setLista] = useState(null);
  const [fallo, setFallo] = useState(null);
  const [nuevo, setNuevo] = useState(null);
  const [confirmar, setConfirmar] = useState(null);
  const [trabajando, setTrabajando] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const decir = (e) => setFallo({ texto: e.message, permisos: Boolean(e.datos?.faltan) });

  const leer = useCallback(() => {
    setFallo(null);
    api.formularios(clientId).then(setLista).catch((e) => { setLista([]); setFallo({ texto: e.message, permisos: Boolean(e.datos?.faltan) }); });
  }, [clientId]);
  useEffect(() => { leer(); }, [leer]);

  const poner = (cambios) => { setConfirmar(null); setNuevo((f) => ({ ...f, ...cambios })); };
  const errores = nuevo ? validarFormulario(nuevo) : [];
  const crear = async () => {
    setIntentado(true);
    if (errores.length) return;
    setTrabajando(true);
    setFallo(null);
    try {
      const f = await api.crearFormulario(clientId, nuevo, Boolean(confirmar));
      setLista((l) => [f, ...(l ?? [])]);
      onEscoger(f);
      setNuevo(null);
      setConfirmar(null);
    } catch (e) {
      if (e.estado === 409 && e.datos?.confirmar) setConfirmar(e.datos.confirmar); else decir(e);
    }
    setTrabajando(false);
  };

  return (
    <div className="anu-formulario">
      <div className="field">
        <label className="label" htmlFor={`${ids}-f`}>Formulario de Meta</label>
        <select id={`${ids}-f`} className="input" value={valor || ""} onChange={(e) => onEscoger((lista ?? []).find((f) => f.id === e.target.value) ?? { id: "", nombre: "" })}>
          <option value="">{lista === null ? "Cargando los formularios de la página…" : lista.length ? "Escoge el formulario" : "La página no tiene formularios activos"}</option>
          {(lista ?? []).map((f) => <option key={f.id} value={f.id}>{f.nombre || f.id}</option>)}
        </select>
      </div>
      {fallo && (
        <div role="alert" className="notice notice-error">
          <p>{fallo.texto}</p>
          {fallo.permisos && <a className="btn btn-secondary btn-sm" href={api.urlPermisosFormularios()}><Icon name="lock" size={14} /> Conceder el permiso de formularios</a>}
        </div>
      )}
      {!nuevo ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setNuevo(formularioVacio()); setIntentado(false); }}><Icon name="plus" size={14} /> Crear un formulario</button>
      ) : (
        <fieldset className="anu-fieldset anu-conjunto">
          <legend className="label">Formulario nuevo</legend>
          <div className="field">
            <label className="label" htmlFor={`${ids}-n`}>Nombre (sólo lo ves tú)</label>
            <input id={`${ids}-n`} className="input" maxLength={100} value={nuevo.nombre} onChange={(e) => poner({ nombre: e.target.value })} placeholder="Ej.: Cotizar cuna · enero" />
          </div>
          <div className="anu-chips" role="group" aria-label="Qué datos pide">
            {DATOS_FORMULARIO.map((d) => {
              const on = nuevo.datos.includes(d.id);
              return <button key={d.id} type="button" className="filter-chip" aria-pressed={on} onClick={() => poner({ datos: on ? nuevo.datos.filter((x) => x !== d.id) : [...nuevo.datos, d.id] })}>{d.nombre}</button>;
            })}
          </div>
          <p className="hint">Meta los rellena solos. Cuantos menos pidas, más gente lo termina.</p>
          {nuevo.preguntas.map((p, i) => (
            <div key={i} className="field">
              <label className="label" htmlFor={`${ids}-p${i}`}>Pregunta {i + 1}</label>
              <input id={`${ids}-p${i}`} className="input" maxLength={200} value={p.texto} onChange={(e) => poner({ preguntas: nuevo.preguntas.map((x, k) => (k === i ? { ...x, texto: e.target.value } : x)) })} placeholder="Ej.: ¿Para cuándo la necesitas?" />
              <label className="label" htmlFor={`${ids}-o${i}`}>Respuestas para escoger, una por línea (vacío: que escriban)</label>
              <textarea id={`${ids}-o${i}`} className="textarea" rows={2} value={(p.opciones ?? []).join("\n")} onChange={(e) => poner({ preguntas: nuevo.preguntas.map((x, k) => (k === i ? { ...x, opciones: e.target.value.split("\n") } : x)) })} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => poner({ preguntas: nuevo.preguntas.filter((_, k) => k !== i) })}><Icon name="trash" size={14} /> Quitar la pregunta {i + 1}</button>
            </div>
          ))}
          {nuevo.preguntas.length < MAX_PREGUNTAS && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => poner({ preguntas: [...nuevo.preguntas, { texto: "", opciones: [] }] })}><Icon name="plus" size={14} /> Añadir una pregunta</button>
          )}
          {[
            ["titulo", "Título de la presentación (opcional)", 60, "Ej.: Cotiza en un minuto"],
            ["intro", "Presentación (opcional)", 300, "Qué recibe quien lo llena."],
            ["privacidad", "Enlace a la política de privacidad (Meta lo exige)", 500, "https://"],
            ["web", "Web para el botón del final (opcional)", 500, "https://"],
          ].map(([k, nombre, max, ej]) => (
            <div key={k} className="field">
              <label className="label" htmlFor={`${ids}-${k}`}>{nombre}</label>
              <input id={`${ids}-${k}`} className="input" maxLength={max} value={nuevo[k]} onChange={(e) => poner({ [k]: e.target.value })} placeholder={ej} />
            </div>
          ))}
          {intentado && errores.length > 0 && <ul role="alert" className="notice notice-error anu-errores">{errores.map((e) => <li key={e.campo}>{e.mensaje}</li>)}</ul>}
          {confirmar && <p className="notice notice-warn" role="status">{confirmar.resumen}</p>}
          <div className="anu-chips">
            <button type="button" className="btn btn-primary btn-sm" disabled={trabajando} onClick={crear}>{trabajando ? "Creando…" : confirmar ? "Sí, crearlo así" : "Crear el formulario"}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNuevo(null); setConfirmar(null); }}>Cancelar</button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
