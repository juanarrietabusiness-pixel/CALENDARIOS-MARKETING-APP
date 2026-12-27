import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Icon from "./Icon";
import FilaInterruptor from "./Interruptor";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { comoEmpezar, simularPlan, ponerPlan } from "../lib/planearApi";
import { rangosParaPlanear, rangoInicial } from "../lib/cuandoPlanear";
import { FRECUENCIAS } from "../lib/planInicial";
import { COMOS, IDS_COMO } from "../lib/comoSeHace";
import { FORMATS, FORMAT_ICONS } from "../constants";
import { navegar, slugDeMes } from "../lib/rutas";
import "./PlanearNegocio.css";

// ============================================================
// «Planear mi semana» y «Planear mi mes» en modo negocio (entrega 4): cuatro pasos y el calendario queda con sus
// publicaciones puestas. Sin IA y gratis; los textos vienen después, con Claude o con la IA del calendario.
//
//   1. Qué días y qué quieres vender · 2. Cuántas y cómo son tus videos · 3. Las fechas que importan · 4. Así queda
//
// Lo que contesta se guarda (su plan semanal, sus días de pago, sus fechas): la próxima vez ya viene puesto. La AGENCIA no
// lo usa: tiene el asistente del mes (calendario/AsistenteMes.jsx).
// ============================================================

const PASOS = ["Qué días", "Cuánto", "Fechas", "Así queda"];
const PAGOS = [1, 5, 10, 15, 20, 25, 30, 31];
const larga = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const corta = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", timeZone: "UTC" });
const enFecha = (f, con = larga) => con.format(new Date(`${f}T12:00:00Z`));

/** Una lista de opciones que se escogen de una en una, en tarjetas. */
function Opciones({ nombre, valor, onCambio, opciones }) {
  return (
    <div className="planear-opciones" role="radiogroup" aria-label={nombre}>
      {opciones.map((o) => (
        <label key={o.id} data-activa={valor === o.id || undefined}>
          <input type="radio" name={nombre} checked={valor === o.id} onChange={() => onCambio(o.id)} />
          <span><strong>{o.nombre}</strong>{o.ayuda && <span className="hint">{o.ayuda}</span>}</span>
        </label>
      ))}
    </div>
  );
}

export default function PlanearNegocio({ client, slug, que = "semana", mes = null, onCerrar }) {
  const ids = useId();
  const ref = useDialogA11y(onCerrar);
  const [base, setBase] = useState(null);
  const [paso, setPaso] = useState(0);
  const [r, setR] = useState(null); // lo que va contestando
  const [vista, setVista] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [hecho, setHecho] = useState(null);
  const [propia, setPropia] = useState({ nombre: "", fecha: "", hasta: "" });
  const pon = (x) => setR((v) => ({ ...v, ...x }));

  useEffect(() => {
    let vivo = true;
    comoEmpezar(client.id).then((b) => {
      if (!vivo) return;
      const rangos = rangosParaPlanear(b.hoy, mes);
      const cual = rangoInicial(rangos, b.hoy, que, mes);
      const { desde, hasta } = rangos.find((x) => x.id === cual);
      setBase({ ...b, rangos });
      setR({ cual, desde, hasta, porSemana: b.porSemana, video: b.video, hora: b.hora, cobros: b.cobros, propias: [], ocultas: [], quitar: [], foco: "", oferta: "" });
    }, (e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [client.id, que, mes]);

  const cuerpo = useMemo(() => r && ({
    desde: r.desde, hasta: r.hasta, porSemana: r.porSemana, video: r.video, hora: r.hora, cobros: r.cobros, propias: r.propias, ocultas: r.ocultas,
    foco: r.foco, oferta: r.oferta, quitar: r.quitar,
  }), [r]);

  // Las fechas y «así queda» salen del servidor con lo contestado: lo que se ve es lo que se va a guardar.
  const mirar = useCallback(async (datos) => {
    setOcupado(true);
    setError("");
    try { setVista(await simularPlan(client.id, datos)); return true; } catch (e) { setError(e.message); return false; } finally { setOcupado(false); }
  }, [client.id]);

  const siguiente = async () => {
    // Al pasar a las fechas se piden TODAS (también las apagadas, para poder volver a encenderlas).
    if (paso >= 1 && !(await mirar(paso === 1 ? { ...cuerpo, ocultas: [], quitar: [] } : cuerpo))) return;
    setPaso(paso + 1);
  };
  const quitar = async (clave) => {
    const lista = [...r.quitar, clave];
    pon({ quitar: lista });
    setVista((v) => ({ ...v, piezas: v.piezas.filter((p) => p.clave !== clave) }));
  };
  const anadir = () => {
    const nueva = { nombre: propia.nombre.trim(), fecha: propia.fecha, ...(propia.hasta > propia.fecha ? { hasta: propia.hasta } : {}) };
    const propias = [...r.propias, nueva];
    pon({ propias });
    setPropia({ nombre: "", fecha: "", hasta: "" });
  };
  const guardar = async () => {
    setOcupado(true);
    setError("");
    try { setHecho(await ponerPlan(client.id, cuerpo)); } catch (e) { setError(e.message); }
    setOcupado(false);
  };

  const irAlMes = (consulta = "") => {
    const f = hecho.primero || hecho.desde;
    onCerrar();
    navegar(`/cliente/${encodeURIComponent(slug)}/${slugDeMes(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1)}${consulta}`);
  };

  const dias = vista ? [...new Set(vista.piezas.map((p) => p.fecha))] : [];
  const unDia = r && base ? base.rangos.find((x) => x.id === r.cual) : null;
  const largo = r && r.hasta ? (new Date(r.hasta) - new Date(r.desde)) / 86400000 : 0;

  return (
    <div className="overlay overlay-sheet">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} className="sheet planear">
        <div className="sheet-header">
          <h2 id={`${ids}-t`}>{hecho ? "Listo" : largo > 10 ? "Planear mi mes" : "Planear mi semana"}</h2>
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar"><Icon name="close" /></button>
        </div>

        <div className="sheet-body">
          {!hecho && (
            <ol className="planear-pasos" aria-label="Pasos">
              {PASOS.map((p, i) => <li key={p} aria-current={i === paso ? "step" : undefined} data-hecho={i < paso || undefined}><span>{p}</span></li>)}
            </ol>
          )}
          {!r && !error && <p role="status" className="hint">Cargando…</p>}

          {r && !hecho && paso === 0 && (
            <>
              <h3 id={`${ids}-c`}>¿Qué días planeamos?</h3>
              <Opciones nombre="Qué días" valor={r.cual} onCambio={(cual) => { const x = base.rangos.find((y) => y.id === cual); pon(x ? { cual, desde: x.desde, hasta: x.hasta, quitar: [] } : { cual }); }}
                opciones={[...base.rangos.map((x) => ({ id: x.id, nombre: x.nombre, ayuda: `${enFecha(x.desde, corta)} al ${enFecha(x.hasta, corta)}` })), { id: "otros", nombre: "Otros días", ayuda: "Los escojo yo" }]} />
              {!unDia && (
                <div className="planear-dos">
                  <div className="field"><label className="label" htmlFor={`${ids}-d`}>Desde</label><input id={`${ids}-d`} type="date" className="input" min={base.hoy} value={r.desde} onChange={(e) => pon({ desde: e.target.value, quitar: [] })} /></div>
                  <div className="field"><label className="label" htmlFor={`${ids}-h`}>Hasta</label><input id={`${ids}-h`} type="date" className="input" min={r.desde} value={r.hasta} onChange={(e) => pon({ hasta: e.target.value, quitar: [] })} /></div>
                </div>
              )}
              {base.productos.length > 0 && (
                <div className="field">
                  <label className="label" htmlFor={`${ids}-f`}>¿Qué quieres vender más? <span className="hint">(opcional)</span></label>
                  <select id={`${ids}-f`} className="input" value={r.foco} onChange={(e) => pon({ foco: e.target.value })}>
                    <option value="">Un poco de todo</option>
                    {base.productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label className="label" htmlFor={`${ids}-o`}>¿Tienes una oferta? <span className="hint">(opcional)</span></label>
                <input id={`${ids}-o`} className="input" value={r.oferta} maxLength={300} placeholder="Por ejemplo: 2x1 los martes" onChange={(e) => pon({ oferta: e.target.value })} />
              </div>
            </>
          )}

          {r && !hecho && paso === 1 && (
            <>
              <h3>¿Cuántas publicaciones puedes sostener?</h3>
              <Opciones nombre="Cuántas" valor={r.porSemana} onCambio={(n) => pon({ porSemana: n, quitar: [] })}
                opciones={[
                  ...FRECUENCIAS.map((f) => ({ id: f.n, nombre: f.nombre, ayuda: f.ayuda })),
                  ...(FRECUENCIAS.some((f) => f.n === base.porSemana) ? [] : [{ id: base.porSemana, nombre: `Como ahora: ${base.porSemana} por semana`, ayuda: "Tu plan de siempre" }]),
                ]} />
              <h3>¿Cómo quieres tus videos?</h3>
              <Opciones nombre="Cómo son los videos" valor={r.video} onCambio={(video) => pon({ video })} opciones={IDS_COMO.map((id) => ({ id, ...COMOS[id] }))} />
              <div className="field">
                <label className="label" htmlFor={`${ids}-hora`}>¿A qué hora publicas? <span className="hint">(opcional)</span></label>
                <input id={`${ids}-hora`} type="time" className="input" value={r.hora} onChange={(e) => pon({ hora: e.target.value })} />
                <p className="hint">Si la dejas vacía, ponemos una buena hora para cada tipo de publicación.</p>
              </div>
            </>
          )}

          {r && !hecho && paso === 2 && vista && (
            <>
              <h3>Fechas que caen en esos días</h3>
              {vista.fechas.filter((f) => !f.cobro).length === 0 && <p className="hint">Ninguna fecha especial en esos días.</p>}
              {vista.fechas.filter((f) => !f.cobro).map((f) => (
                <FilaInterruptor key={`${f.id}${f.fecha}`} etiqueta={f.nombre} encendido={!r.ocultas.includes(f.id)}
                  descripcion={`${enFecha(f.fecha)}${f.delicada ? " · sin promociones" : f.saludo ? " · sólo felicitar" : f.vende ? " · buena para vender" : ""}`}
                  onCambiar={(si) => pon({ ocultas: si ? r.ocultas.filter((x) => x !== f.id) : [...r.ocultas, f.id] })} />
              ))}
              <h3>¿Cuándo cobra la gente que te compra?</h3>
              <p className="hint">Esos días salen promociones: es cuando hay con qué comprar.</p>
              <div className="planear-pagos" role="group" aria-label="Días de pago">
                {PAGOS.map((d) => (
                  <button key={d} type="button" className="filter-chip" aria-pressed={r.cobros.includes(d)} aria-label={d === 31 ? "El último día del mes" : `El día ${d}`}
                    onClick={() => pon({ cobros: r.cobros.includes(d) ? r.cobros.filter((x) => x !== d) : [...r.cobros, d].slice(-4) })}>{d === 31 ? "Último" : d}</button>
                ))}
              </div>
              <h3>¿Algo tuyo que celebrar?</h3>
              {r.propias.map((p, i) => (
                <p key={`${p.nombre}${p.fecha}`} className="planear-propia"><span><strong>{p.nombre}</strong> · {enFecha(p.fecha, corta)}{p.hasta ? ` al ${enFecha(p.hasta, corta)}` : ""}</span>
                  <button type="button" className="btn-icon" aria-label={`Quitar ${p.nombre}`} onClick={() => pon({ propias: r.propias.filter((_, j) => j !== i) })}><Icon name="close" size={16} /></button></p>
              ))}
              <div className="planear-nueva">
                <input className="input" aria-label="Nombre de la fecha" placeholder="Aniversario, feria, inauguración…" maxLength={80} value={propia.nombre} onChange={(e) => setPropia({ ...propia, nombre: e.target.value })} />
                <div className="planear-dos">
                  <div className="field"><label className="label" htmlFor={`${ids}-pd`}>Día</label><input id={`${ids}-pd`} type="date" className="input" value={propia.fecha} onChange={(e) => setPropia({ ...propia, fecha: e.target.value })} /></div>
                  <div className="field"><label className="label" htmlFor={`${ids}-ph`}>Hasta <span className="hint">(si dura varios)</span></label><input id={`${ids}-ph`} type="date" className="input" min={propia.fecha} value={propia.hasta} onChange={(e) => setPropia({ ...propia, hasta: e.target.value })} /></div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={!propia.nombre.trim() || !propia.fecha} onClick={anadir}><Icon name="plus" size={16} /> Añadir fecha</button>
              </div>
            </>
          )}

          {r && !hecho && paso === 3 && vista && (
            <>
              <h3>{vista.piezas.length === 1 ? "1 publicación" : `${vista.piezas.length} publicaciones`}</h3>
              {vista.piezas.length === 0 ? <p className="hint">{vista.ocupados ? "Esos días ya tienen sus publicaciones: no hay nada que añadir." : "Tu plan no publica en esos días: vuelve atrás y escoge otros."}</p>
                : <p className="hint">Quita las que no quieras. Los textos vienen después{vista.ocupados ? "; los días que ya tenían algo se quedan como están" : ""}.</p>}
              <ul className="planear-lista">
                {dias.map((f) => (
                  <li key={f}>
                    <h4>{enFecha(f)}</h4>
                    {vista.piezas.filter((p) => p.fecha === f).map((p) => (
                      <div key={p.clave} className="planear-pieza">
                        <Icon name={FORMAT_ICONS[p.format] ?? "photo"} size={20} />
                        <span><strong>{FORMATS[p.format]?.label ?? p.format}{p.como ? ` · ${COMOS[p.como].corto}` : ""}</strong>
                          <span className="hint">{[p.tipo, p.producto, p.hora, p.especial].filter(Boolean).join(" · ")}</span></span>
                        <button type="button" className="btn-icon" aria-label={`Quitar la del ${enFecha(f)}`} onClick={() => quitar(p.clave)}><Icon name="close" size={16} /></button>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          )}

          {hecho && (
            <div className="planear-hecho" role="status">
              <span className="planear-hecho-si" aria-hidden="true"><Icon name="check" size={28} /></span>
              <p><strong>{hecho.puestas === 1 ? "1 publicación puesta" : `${hecho.puestas} publicaciones puestas`} en tu calendario.</strong></p>
              <p className="hint">Ahora faltan sus textos. ¿Quién los escribe?</p>
              <button type="button" className="btn btn-primary" onClick={() => { onCerrar(); navegar(`/claude?accion=${largo > 10 ? "plan-del-mes" : "contenido-de-la-semana"}`); }}><Icon name="sparkles" size={18} /> Mi Claude</button>
              <button type="button" className="btn btn-secondary" onClick={() => irAlMes("?asistente=1")}>La IA del calendario <span className="hint">(gasta créditos)</span></button>
              <button type="button" className="btn btn-ghost" onClick={() => irAlMes()}>Ver mi calendario</button>
            </div>
          )}
          {error && <p role="alert" className="notice notice-error">{error}</p>}
        </div>

        {r && !hecho && (
          <div className="sheet-footer planear-pie">
            {paso > 0 && <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => setPaso(paso - 1)}>Atrás</button>}
            {paso < 3 ? <button type="button" className="btn btn-primary" disabled={ocupado || !r.desde || !r.hasta} onClick={siguiente}>{ocupado ? "Un momento…" : "Seguir"}</button>
              : <button type="button" className="btn btn-primary" disabled={ocupado || !vista?.piezas.length} onClick={guardar}>{ocupado ? "Poniéndolas…" : "Poner en mi calendario"}</button>}
          </div>
        )}
      </div>
    </div>
  );
}
