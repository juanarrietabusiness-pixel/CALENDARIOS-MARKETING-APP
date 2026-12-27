import { useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { PASOS_ESENCIAL, pasoHecho, progresoEsencial, resumenEsencial } from "../lib/esencialMarca";
import "./EsencialMarca.css";

// ============================================================
// «Lo esencial» de una marca, de UN PASO A LA VEZ
//
// Lo mínimo para que lo que se crea sea fiel (src/lib/esencialMarca.js). Vale igual para un cliente de la agencia que
// para un negocio: la agencia lo llena por su cliente; el negocio, por sí mismo. Cada paso se guarda al seguir, así que
// se puede dejar a medias y retomar. Lo guardado entra solo en todo lo que se escribe (es una pauta del cerebro).
// ============================================================

/**
 * @param client       el cliente (con `esencial`)
 * @param onGuardar    (cambios) → Promise: guarda ese paso
 * @param onEstudio    () → abre el estudio de mercado (al terminar)
 * @param propia       true: le habla a quien es dueño de la marca («tu»); false: a la agencia («su»)
 */
export default function EsencialMarca({ client, lectura = false, propia = false, onGuardar, onEstudio }) {
  const ids = useId();
  const guardado = client.esencial ?? {};
  const [borrador, setBorrador] = useState(guardado);
  const avance = progresoEsencial(guardado);
  const [paso, setPaso] = useState(avance.falta ?? PASOS_ESENCIAL[0].id);
  const [resumen, setResumen] = useState(avance.completo);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  // Otro equipo (o Claude) cambió la ficha: lo que no se esté escribiendo se pone al día.
  useEffect(() => { setBorrador((b) => ({ ...(client.esencial ?? {}), ...cambiosDe(b, client.esencial ?? {}, false) })); }, [client.esencial]);

  const actual = PASOS_ESENCIAL.find((p) => p.id === paso) ?? PASOS_ESENCIAL[0];
  const indice = PASOS_ESENCIAL.indexOf(actual);
  const poner = (id, v) => setBorrador((b) => ({ ...b, [id]: v }));

  const seguir = async () => {
    const cambios = Object.fromEntries(actual.campos.map(([id]) => [id, borrador[id] ?? ""]));
    setOcupado(true);
    setError("");
    try {
      await onGuardar(cambios);
      const siguiente = PASOS_ESENCIAL[indice + 1];
      if (siguiente) setPaso(siguiente.id);
      else setResumen(true);
    } catch (e) {
      setError(e.message || "No se pudo guardar. Vuelve a intentarlo.");
    } finally {
      setOcupado(false);
    }
  };

  if (resumen) {
    return (
      <section className="card esencial" aria-labelledby={`${ids}-t`}>
        <h3 id={`${ids}-t`} className="esencial-titulo"><Icon name="check" size={18} /> Lo esencial de {client.name}</h3>
        <p className="hint">{avance.completo ? "Completo. " : `${avance.hechos} de ${avance.total} pasos. `}Todo lo que se escribe y se crea lo respeta.</p>
        {resumenEsencial(guardado) && <p className="esencial-resumen">{resumenEsencial(guardado)}</p>}
        <ul className="esencial-lista">
          {PASOS_ESENCIAL.map((p) => (
            <li key={p.id}>
              <button type="button" className="esencial-fila" onClick={() => { setPaso(p.id); setResumen(false); }}>
                <Icon name={pasoHecho(p, guardado) ? "check" : "circle"} size={16} className={pasoHecho(p, guardado) ? "esencial-hecho" : "esencial-falta"} />
                <span>{p.titulo}</span>
                <span className="esencial-fila-accion">{lectura ? "Ver" : pasoHecho(p, guardado) ? "Cambiar" : "Llenar"}</span>
              </button>
            </li>
          ))}
        </ul>
        {onEstudio && avance.completo && (
          <div className="esencial-despues">
            <p className="hint">{propia ? "Con esto ya se puede estudiar tu mercado: a quién le vendes, qué le duele y cómo hablarle de cada producto." : "Con esto ya se puede hacer el estudio de mercado: a quién le vende, qué le duele y los ángulos de cada producto."}</p>
            <button type="button" className="btn btn-primary" onClick={onEstudio}><Icon name="sparkles" size={18} /> Hacer el estudio de mercado</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card esencial" aria-labelledby={`${ids}-t`}>
      <div className="esencial-cabecera">
        <h3 id={`${ids}-t`} className="esencial-titulo">{actual.titulo}</h3>
        <span className="esencial-cuenta">Paso {indice + 1} de {PASOS_ESENCIAL.length}</span>
      </div>
      <div className="esencial-barra" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={PASOS_ESENCIAL.length} aria-valuenow={avance.hechos}>
        <span style={{ width: `${(avance.hechos / PASOS_ESENCIAL.length) * 100}%` }} />
      </div>
      <p className="hint">{actual.texto}</p>

      <div className="esencial-campos">
        {actual.campos.map(([id, etiqueta, tipo, ejemplo]) => (Array.isArray(tipo) ? (
          <div key={id} role="radiogroup" aria-labelledby={`${ids}-${id}`} className="esencial-opciones">
            <p id={`${ids}-${id}`} className="label">{etiqueta}</p>
            {tipo.map(([valor, nombre, ayuda]) => (
              <button key={valor} type="button" role="radio" aria-checked={borrador[id] === valor} disabled={lectura} className="esencial-opcion" onClick={() => poner(id, valor)}>
                <span className="esencial-opcion-nombre">{nombre}</span>
                <span className="esencial-opcion-ayuda">{ayuda}</span>
              </button>
            ))}
          </div>
        ) : (
          <div key={id} className="esencial-campo">
            <label htmlFor={`${ids}-${id}`} className="label">{etiqueta}</label>
            {tipo === "parrafo"
              ? <textarea id={`${ids}-${id}`} className="input" rows={4} value={borrador[id] ?? ""} placeholder={ejemplo} readOnly={lectura} onChange={(e) => poner(id, e.target.value)} />
              : <input id={`${ids}-${id}`} className="input" type={tipo === "telefono" ? "tel" : "text"} inputMode={tipo === "telefono" ? "tel" : undefined} value={borrador[id] ?? ""} placeholder={ejemplo} readOnly={lectura} onChange={(e) => poner(id, e.target.value)} />}
          </div>
        )))}
      </div>

      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <div className="esencial-botones">
        <button type="button" className="btn btn-ghost" onClick={() => (indice > 0 ? setPaso(PASOS_ESENCIAL[indice - 1].id) : setResumen(true))}>{indice > 0 ? "Atrás" : "Ver todo"}</button>
        {lectura
          ? <button type="button" className="btn btn-secondary" onClick={() => (PASOS_ESENCIAL[indice + 1] ? setPaso(PASOS_ESENCIAL[indice + 1].id) : setResumen(true))}>Siguiente</button>
          : <button type="button" className="btn btn-primary" disabled={ocupado} onClick={seguir}>{ocupado ? "Guardando…" : indice + 1 < PASOS_ESENCIAL.length ? "Guardar y seguir" : "Guardar y terminar"}</button>}
      </div>
    </section>
  );
}

/** Lo que la persona tiene escrito y aún no está guardado (para no pisárselo cuando llega un cambio de fuera). */
function cambiosDe(borrador, guardado, todo) {
  const s = {};
  for (const [k, v] of Object.entries(borrador ?? {})) if (todo || (v ?? "") !== (guardado?.[k] ?? "")) s[k] = v;
  return s;
}
