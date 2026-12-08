import { useId, useMemo, useRef, useState } from "react";
import Icon from "../Icon";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import * as api from "../../lib/anunciosApi";
import { COLUMNAS, variablesDeFila } from "../../lib/arbolCampanas";
import {
  GRUPOS_COLUMNAS, CONJUNTOS_DE_LA_CASA, VARIABLES_FORMULA, FORMATOS_METRICA, MAX_COLUMNAS, compilarFormula, evaluarFormula,
  idDeMetrica, esMetricaPropia,
} from "../../lib/columnasAnuncios";
import { formatoMoneda } from "../../lib/anuncios";

// ============================================================
// Anuncios → Campañas → «Columnas»: escoger qué cifras se ven y en qué orden (como el Ads Manager)
//
// A la izquierda, los conjuntos (los cinco de la casa y los guardados) y las métricas propias; en medio, las casillas
// por grupo y el formulario de una métrica propia (su fórmula, con «Así daría en…» sobre una campaña de verdad); a la
// derecha, el orden. «Aplicar» lo usa en este navegador; «Guardar como conjunto», para toda la agencia o sólo para ti.
// La lógica (fórmulas, conjuntos) es src/lib/columnasAnuncios.js; el servidor vuelve a validarlo todo.
// ============================================================

const METRICA_VACIA = { id: "", nombre: "", formula: "", formato: "dinero", decimales: 2, mejor: "menos", umbral: "" };

/** El nombre de una columna en el diálogo (el largo). */
const nombreDe = (id, metricas) => (COLUMNAS[id]?.nombre ?? metricas.find((m) => idDeMetrica(m.id) === id)?.nombre ?? id);

/**
 * @param eleccion   { conjunto, columnas } lo que se ve ahora
 * @param guardadas  { conjuntos, metricas } del servidor
 * @param muestra    { fila, ventana, tasaCierre, moneda }: la fila con la que se enseña «Así daría…»
 * @param onAplicar  ({ conjunto, columnas }) → usa eso en la tabla
 * @param onCambio   () → vuelve a leer lo guardado
 */
export default function DialogoColumnas({ eleccion, guardadas, muestra, soloLectura = false, onAplicar, onCambio, onClose }) {
  const ids = useId();
  const ref = useDialogA11y(() => onClose());
  const metricas = useMemo(() => guardadas?.metricas ?? [], [guardadas]);
  const conjuntos = useMemo(() => [...CONJUNTOS_DE_LA_CASA.map((c) => ({ ...c, casa: true })), ...(guardadas?.conjuntos ?? [])], [guardadas]);
  const [conjunto, setConjunto] = useState(eleccion.conjunto);
  const [columnas, setColumnas] = useState(eleccion.columnas);
  const [metrica, setMetrica] = useState(null);
  const [guardando, setGuardando] = useState(null); // { nombre, soloYo }
  const [borrar, setBorrar] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [fallo, setFallo] = useState("");
  const formulaRef = useRef(null);
  const actual = conjuntos.find((c) => c.id === conjunto) ?? null;
  const editable = actual && !actual.casa && !soloLectura && (!actual.soloYo || actual.mia);

  const escoger = (c) => {
    setConjunto(c.id);
    setColumnas(c.columnas.filter((id) => COLUMNAS[id] || metricas.some((m) => idDeMetrica(m.id) === id)));
    setMetrica(null);
    setBorrar("");
    setAviso("");
  };
  const alternar = (id) => {
    setColumnas((cs) => (cs.includes(id) ? cs.filter((x) => x !== id) : cs.length >= MAX_COLUMNAS ? cs : [...cs, id]));
  };
  const mover = (i, d) => setColumnas((cs) => {
    const j = i + d;
    if (j < 0 || j >= cs.length) return cs;
    const n = [...cs];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  const trabajar = async (fn, ok) => {
    setTrabajando(true);
    setFallo("");
    try {
      const r = await fn();
      await onCambio?.();
      if (ok) setAviso(ok(r));
      return r;
    } catch (e) {
      setFallo(e.message);
      return null;
    } finally {
      setTrabajando(false);
    }
  };

  const guardarConjunto = async (e) => {
    e.preventDefault();
    const r = await trabajar(() => api.guardarColumnas({ tipo: "conjunto", nombre: guardando.nombre, columnas, soloYo: guardando.soloYo }), (x) => `«${x.nombre}» guardado.`);
    if (r) { setGuardando(null); setConjunto(r.id); }
  };
  const actualizarConjunto = () => trabajar(() => api.cambiarColumnas(actual.id, { nombre: actual.nombre, columnas }), () => `«${actual.nombre}» actualizado.`);
  const borrarGuardado = async (fila) => {
    const r = await trabajar(() => api.borrarColumnas(fila.id), () => `«${fila.nombre}» borrado.`);
    if (r) {
      setBorrar("");
      if (fila.tipo === "metrica") { setColumnas((cs) => cs.filter((id) => id !== idDeMetrica(fila.id))); setMetrica(null); }
      else escoger(CONJUNTOS_DE_LA_CASA[0]);
    }
  };

  // La métrica que se escribe: su fórmula compilada (o el error) y cómo daría en la fila de muestra.
  const compilada = useMemo(() => {
    if (!metrica?.formula?.trim()) return null;
    try { return { ...compilarFormula(metrica.formula) }; } catch (e) { return { error: e.message }; }
  }, [metrica?.formula]);
  const ejemplo = useMemo(() => {
    if (!compilada?.ast || !muestra?.fila) return null;
    return evaluarFormula(compilada.ast, variablesDeFila(muestra.fila, muestra.ventana, { tasaCierre: muestra.tasaCierre }));
  }, [compilada, muestra]);
  const formatear = (v, formato, decimales = 2) => {
    if (v == null) return "—";
    if (formato === "dinero") return formatoMoneda(v, muestra?.moneda ?? "USD");
    const n = Number(v).toFixed(decimales).replace(".", ",");
    return formato === "porcentaje" ? `${n} %` : n;
  };
  const meterCifra = (nombre) => {
    if (!nombre) return;
    const el = formulaRef.current;
    const texto = metrica.formula;
    const pos = el?.selectionStart ?? texto.length;
    const nuevo = `${texto.slice(0, pos)}[${nombre}]${texto.slice(pos)}`;
    setMetrica({ ...metrica, formula: nuevo });
    requestAnimationFrame(() => el?.focus());
  };
  const guardarMetrica = async (e) => {
    e.preventDefault();
    const datos = { tipo: "metrica", nombre: metrica.nombre, formula: metrica.formula, formato: metrica.formato, decimales: metrica.decimales, mejor: metrica.mejor, umbral: metrica.umbral };
    const r = await trabajar(
      () => (metrica.id ? api.cambiarColumnas(metrica.id, datos) : api.guardarColumnas(datos)),
      (x) => `«${x.nombre}» guardada${metrica.id ? "" : ": ya está en la tabla"}.`,
    );
    if (r) {
      if (!metrica.id) setColumnas((cs) => (cs.includes(idDeMetrica(r.id)) ? cs : [...cs, idDeMetrica(r.id)]));
      setMetrica(null);
    }
  };

  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget && !trabajando) onClose(); }}>
      <div ref={ref} className="dialog dcol" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} aria-describedby={`${ids}-d`}>
        <div className="dcol-cabeza">
          <div>
            <h2 id={`${ids}-t`} className="dialog-titulo">Columnas</h2>
            <p id={`${ids}-d`} className="hint" style={{ margin: 0 }}>Escoge qué cifras ves y en qué orden. Guárdalo como conjunto de columnas para toda la agencia o sólo para ti.</p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </div>

        <div className="dcol-cuerpo">
          <nav className="dcol-lista" aria-label="Conjuntos de columnas y métricas propias">
            <p className="dcol-grupo">Conjuntos de columnas</p>
            <ul>
              {conjuntos.map((c) => (
                <li key={c.id}>
                  <button type="button" className="dcol-item" aria-pressed={conjunto === c.id} onClick={() => escoger(c)}>
                    {c.nombre}{c.soloYo && <span className="dcol-marca">sólo tú</span>}
                  </button>
                </li>
              ))}
            </ul>
            <p className="dcol-grupo">Propias</p>
            <ul>
              {metricas.map((m) => (
                <li key={m.id}>
                  <button type="button" className="dcol-item" aria-pressed={metrica?.id === m.id} onClick={() => setMetrica({ ...METRICA_VACIA, ...m, umbral: m.umbral ?? "" })}>
                    {m.nombre}
                  </button>
                </li>
              ))}
              {!soloLectura && (
                <li>
                  <button type="button" className="dcol-item" aria-pressed={metrica != null && !metrica.id} onClick={() => setMetrica({ ...METRICA_VACIA })}>
                    <Icon name="plus" size={14} /> Nueva métrica
                  </button>
                </li>
              )}
            </ul>
          </nav>

          <div className="dcol-centro">
            <div className="dcol-grupos">
              {[...GRUPOS_COLUMNAS, ...(metricas.length ? [{ id: "propias", nombre: "Propias", columnas: metricas.map((m) => idDeMetrica(m.id)) }] : [])].map((g) => (
                <fieldset key={g.id} className="dcol-fieldset">
                  <legend className="dcol-grupo">{g.nombre}</legend>
                  {g.columnas.map((id) => (
                    <label key={id} className="dcol-casilla">
                      <input type="checkbox" checked={columnas.includes(id)} onChange={() => alternar(id)}
                        disabled={!columnas.includes(id) && columnas.length >= MAX_COLUMNAS} />
                      <span>{nombreDe(id, metricas)}</span>
                      {COLUMNAS[id]?.dePieza && <span className="dcol-marca">del anuncio</span>}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            {metrica && (
              <form className="dcol-formula" onSubmit={guardarMetrica} aria-labelledby={`${ids}-m`}>
                <p id={`${ids}-m`} className="dcol-formula-titulo">{metrica.id ? `Métrica propia: ${metrica.nombre}` : "Nueva métrica propia"}</p>
                <div className="dcol-dos">
                  <div className="field">
                    <label className="label" htmlFor={`${ids}-n`}>Nombre</label>
                    <input id={`${ids}-n`} className="input" value={metrica.nombre} maxLength={60} onChange={(e) => setMetrica({ ...metrica, nombre: e.target.value })} disabled={soloLectura} />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor={`${ids}-f`}>Formato</label>
                    <select id={`${ids}-f`} className="input" value={metrica.formato} onChange={(e) => setMetrica({ ...metrica, formato: e.target.value })} disabled={soloLectura}>
                      {Object.entries(FORMATOS_METRICA).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor={`${ids}-x`}>Fórmula</label>
                  <input id={`${ids}-x`} ref={formulaRef} className="input dcol-fx" value={metrica.formula} maxLength={300} spellCheck={false}
                    placeholder="[Importe gastado] ÷ ([Conversaciones iniciadas] × [Tasa de cierre])"
                    aria-describedby={`${ids}-xa`} aria-invalid={compilada?.error ? true : undefined}
                    onChange={(e) => setMetrica({ ...metrica, formula: e.target.value })} disabled={soloLectura} />
                  <p id={`${ids}-xa`} className="hint" style={{ margin: 0 }}>Las cifras entre corchetes; números, + − × ÷ y paréntesis. La tasa de cierre va en tanto por uno (5 % = 0,05).</p>
                </div>
                {!soloLectura && (
                  <div className="dcol-dos">
                    <div className="field">
                      <label className="label" htmlFor={`${ids}-c`}>Añadir una cifra</label>
                      <select id={`${ids}-c`} className="input" value="" onChange={(e) => meterCifra(e.target.value)}>
                        <option value="">Escoge una…</option>
                        {VARIABLES_FORMULA.map((v) => <option key={v.id} value={v.nombre}>{v.nombre}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`${ids}-u`}>Avisar si pasa de (opcional)</label>
                      <div className="dcol-dos dcol-umbral">
                        <input id={`${ids}-u`} className="input" inputMode="decimal" value={metrica.umbral} onChange={(e) => setMetrica({ ...metrica, umbral: e.target.value })} />
                        <select className="input" aria-label="Qué es mejor" value={metrica.mejor} onChange={(e) => setMetrica({ ...metrica, mejor: e.target.value })}>
                          <option value="menos">menos es mejor</option>
                          <option value="mas">más es mejor</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
                <p className="dcol-ejemplo" role="status">
                  {compilada?.error ? <span className="dcol-error">{compilada.error}</span>
                    : compilada?.ast && muestra?.fila ? <>Así daría en «{muestra.fila.nombre}»: <strong>{formatear(ejemplo, metrica.formato, metrica.decimales)}</strong>{ejemplo == null ? " (le falta alguna cifra)" : ""}</>
                      : null}
                </p>
                {!soloLectura && (
                  <div className="dcol-botones">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={trabajando || !metrica.nombre.trim() || !compilada?.ast}>
                      <Icon name="check" size={14} /> {metrica.id ? "Guardar la métrica" : "Crear la métrica"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMetrica(null)}>Cancelar</button>
                    {metrica.id && (borrar === metrica.id ? (
                      <>
                        <button type="button" className="btn btn-danger btn-sm" disabled={trabajando} onClick={() => void borrarGuardado({ ...metrica, tipo: "metrica" })}>Sí, borrarla</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorrar("")}>No</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorrar(metrica.id)}><Icon name="trash" size={14} /> Borrar</button>
                    ))}
                  </div>
                )}
              </form>
            )}
          </div>

          <div className="dcol-orden">
            <p className="dcol-grupo">En la tabla, en este orden</p>
            <ol className="dcol-ordenados">
              <li className="dcol-fijo">Nombre</li>
              {columnas.map((id, i) => {
                const nombre = nombreDe(id, metricas);
                return (
                  <li key={id}>
                    <span className="dcol-ordenado-nombre">{nombre}{esMetricaPropia(id) && <span className="dcol-marca">propia</span>}</span>
                    <button type="button" className="btn-icon dcol-mover" aria-label={`Subir «${nombre}»`} disabled={i === 0} onClick={() => mover(i, -1)}><Icon name="arrowUp" size={14} /></button>
                    <button type="button" className="btn-icon dcol-mover" aria-label={`Bajar «${nombre}»`} disabled={i === columnas.length - 1} onClick={() => mover(i, 1)}><Icon name="arrowDown" size={14} /></button>
                    <button type="button" className="btn-icon dcol-mover" aria-label={`Quitar «${nombre}»`} onClick={() => alternar(id)}><Icon name="close" size={14} /></button>
                  </li>
                );
              })}
            </ol>
            <div className="dcol-botones">
              <button type="button" className="btn btn-primary" disabled={!columnas.length} onClick={() => onAplicar({ conjunto, columnas })}>Aplicar</button>
              {!soloLectura && editable && (
                <button type="button" className="btn btn-secondary" disabled={trabajando || !columnas.length} onClick={() => void actualizarConjunto()}>Guardar cambios</button>
              )}
              {!soloLectura && !guardando && (
                <button type="button" className="btn btn-secondary" disabled={!columnas.length} onClick={() => setGuardando({ nombre: "", soloYo: false })}>Guardar como conjunto</button>
              )}
              {editable && (borrar === actual.id ? (
                <>
                  <button type="button" className="btn btn-danger btn-sm" disabled={trabajando} onClick={() => void borrarGuardado(actual)}>Sí, borrar «{actual.nombre}»</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorrar("")}>No</button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorrar(actual.id)}><Icon name="trash" size={14} /> Borrar el conjunto</button>
              ))}
            </div>
            {guardando && (
              <form className="dcol-guardar" onSubmit={guardarConjunto}>
                <div className="field">
                  <label className="label" htmlFor={`${ids}-g`}>Nombre del conjunto</label>
                  <input id={`${ids}-g`} className="input" value={guardando.nombre} maxLength={60} onChange={(e) => setGuardando({ ...guardando, nombre: e.target.value })} />
                </div>
                <fieldset className="dcol-fieldset">
                  <legend className="label">Para quién</legend>
                  <label className="dcol-casilla"><input type="radio" name={`${ids}-q`} checked={!guardando.soloYo} onChange={() => setGuardando({ ...guardando, soloYo: false })} /> Toda la agencia</label>
                  <label className="dcol-casilla"><input type="radio" name={`${ids}-q`} checked={guardando.soloYo} onChange={() => setGuardando({ ...guardando, soloYo: true })} /> Sólo para mí</label>
                </fieldset>
                <div className="dcol-botones">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={trabajando || !guardando.nombre.trim()}>Guardar</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGuardando(null)}>Cancelar</button>
                </div>
              </form>
            )}
            <div role="status" aria-live="polite">{aviso && <p className="hint">{aviso}</p>}</div>
            {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
