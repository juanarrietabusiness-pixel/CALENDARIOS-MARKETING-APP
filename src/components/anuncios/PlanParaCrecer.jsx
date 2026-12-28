// ============================================================
// EL PLAN PARA CRECER, en Anuncios → Campañas (src/lib/planCrecer.js)
//
// Los «súbele un 20 %» de la revisión, ordenados: cuándo toca cada subida, hasta dónde, qué mirar antes y cuándo
// volver atrás. NADA SUBE SOLO: cada cambio pide verlo y confirmarlo (es dinero del cliente), con el mismo camino
// que el botón del panel 3Q. Las fechas se pueden dejar como tareas del cliente.
// ============================================================

import { lazy, Suspense, useId, useState } from "react";
import Icon from "../Icon";
import { formatoMoneda } from "../../lib/anuncios";
import { diaCorto, tareaDeSubida } from "../../lib/planCrecer";
import * as api from "../../lib/anunciosApi";
import { saveClientTask } from "../../lib/db";
import "./PlanParaCrecer.css";

// Refrescar un conjunto que cansó a su público: el mismo diálogo del panel de una fila (crea en pausa, confirmando).
const AgregarAnuncio = lazy(() => import("./AgregarAnuncio"));

/**
 * @param plan      `revision.crecer` (planParaCrecer)
 * @param puede     tiene permiso para cambiar presupuestos (y no está en sólo lectura)
 * @param onHecho   tras un cambio aplicado: volver a leer el Ads Manager
 */
export default function PlanParaCrecer({ plan, clientId, moneda = "USD", hoy = "", puede = false, soloLectura = false, onHecho }) {
  const ids = useId();
  const [abierto, setAbierto] = useState(() => Boolean(plan?.volver?.length));
  const [confirmar, setConfirmar] = useState(null);
  const [trabajando, setTrabajando] = useState("");
  const [aviso, setAviso] = useState("");
  const [fallo, setFallo] = useState("");
  const [agendadas, setAgendadas] = useState(() => new Set());
  const [agregar, setAgregar] = useState(null);
  if (!plan?.resumen) return null;
  const d = (n) => formatoMoneda(n, moneda);

  /** Primero se enseña el cambio (el servidor contesta qué va a pasar); sólo con el sí se aplica en Meta. */
  const cambiar = async (unidad, monto, confirmado = false) => {
    setTrabajando(unidad.id);
    setFallo("");
    try {
      const r = await api.presupuestoConjunto(clientId, unidad.id, monto, confirmado);
      setConfirmar(null);
      setAviso(`«${unidad.nombre}»: ${r.resumen}.`);
      onHecho?.();
    } catch (e) {
      if (e.estado === 409 && e.datos?.confirmar) setConfirmar({ id: unidad.id, monto, resumen: e.datos.confirmar.resumen, aprendizaje: Boolean(e.datos.confirmar.aprendizaje) });
      else setFallo(e.message);
    }
    setTrabajando("");
  };

  /** Las fechas del plan de una unidad, como tareas del cliente (las de hoy no: ésa se hace ahora). */
  const agendar = async (unidad) => {
    setTrabajando(`t:${unidad.id}`);
    setFallo("");
    try {
      const pasos = unidad.pasos.filter((p) => p.fecha > hoy);
      for (const p of pasos) {
        await saveClientTask({ client_id: clientId, title: tareaDeSubida(unidad, p, moneda), description: "Del plan para crecer (Anuncios → Campañas). Antes de subir: que siga por debajo del número mágico y que la frecuencia no haya pasado de la de su etapa.", due_date: p.fecha, recurrence: "none" });
      }
      setAgendadas((s) => new Set(s).add(unidad.id));
      setAviso(pasos.length ? `${pasos.length} ${pasos.length === 1 ? "fecha quedó" : "fechas quedaron"} en las tareas del cliente.` : "La única subida es la de hoy: no hay fechas que agendar.");
    } catch (e) { setFallo(e.message); }
    setTrabajando("");
  };

  const Confirmacion = ({ unidad }) => confirmar?.id === unidad.id && (
    <div className="crecer-confirmar" role="group" aria-label="Revisar el cambio de presupuesto">
      <p><strong>Revisar y aplicar:</strong> {confirmar.resumen}.</p>
      {confirmar.aprendizaje && <p className="hint"><Icon name="info" size={14} /> Un cambio así reinicia el aprendizaje: los resultados pueden empeorar unos días.</p>}
      <div className="crecer-botones">
        <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(trabajando)} onClick={() => cambiar(unidad, confirmar.monto, true)}>Aplicar en Meta</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmar(null)}>No, dejarlo</button>
      </div>
    </div>
  );
  const EnElAdsManager = ({ unidad }) => unidad.enlace && (
    <a className="btn btn-ghost btn-sm" href={unidad.enlace} target="_blank" rel="noopener noreferrer">
      <Icon name="external" size={14} /> Abrir en el Ads Manager<span className="sr-only"> (se abre en otra pestaña)</span>
    </a>
  );

  return (
    <section className="crecer card" aria-labelledby={`${ids}-t`}>
      <div className="crecer-cabeza">
        <h3 id={`${ids}-t`} className="crecer-titulo"><Icon name="rocket" size={16} /> Plan para crecer</h3>
        <span className="crecer-resumen">{plan.resumen}</span>
        <button type="button" className="btn btn-secondary btn-sm" aria-expanded={abierto} aria-controls={`${ids}-c`} onClick={() => setAbierto((v) => !v)}>
          {abierto ? "Ocultar" : "Ver el plan"}
        </button>
      </div>
      <div role="status" aria-live="polite">{aviso && <p className="hint">{aviso}</p>}</div>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      {abierto && (
        <div id={`${ids}-c`} className="crecer-cuerpo">
          <p className="hint">Nada sube solo: cada cambio te lo enseña antes y lo confirmas tú.{!puede && !soloLectura ? " Para cambiar presupuestos hace falta el permiso de lanzar (Equipo)." : ""}</p>

          {plan.volver.map((v) => (
            <article key={v.id} className="crecer-unidad" data-tono="mal">
              <h4><Icon name="undo" size={14} /> Volver atrás: «{v.nombre}»</h4>
              <p>{v.texto}</p>
              <Confirmacion unidad={v} />
              {confirmar?.id !== v.id && (
                <div className="crecer-botones">
                  {puede && <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(trabajando)} onClick={() => cambiar(v, v.anterior)}>Volver a {d(v.anterior)} al día: revisar y aplicar</button>}
                  <EnElAdsManager unidad={v} />
                </div>
              )}
            </article>
          ))}

          {plan.listas.map((l) => {
            const hoyToca = l.pasos[0]?.fecha === hoy;
            return (
              <article key={l.id} className="crecer-unidad" data-tono="ok">
                <h4>«{l.nombre}» <span className="hint">· {l.campana}</span></h4>
                <p>
                  Hoy {d(l.diario)} al día{l.costo != null && l.referencia ? `; cada resultado cuesta ${d(l.costo)} y tu número mágico es ${d(l.referencia)}` : ""}. {l.estado}
                </p>
                <ol className="crecer-pasos" aria-label={`Las subidas de «${l.nombre}»`}>
                  {l.pasos.map((p) => (
                    <li key={p.fecha}><strong>{p.fecha === hoy ? "Hoy" : diaCorto(p.fecha)}</strong><span>{d(p.de)} → {d(p.a)} al día</span></li>
                  ))}
                </ol>
                <p className="hint">
                  {l.corte === "mes" ? `Hasta ahí llega el presupuesto del mes (${d(plan.techoMes.total)}): para seguir hay que acordar más inversión con el cliente.`
                    : l.corte === "tope" ? `Techo: ${d(l.tope)} al día (el doble de hoy). Después se crece hacia los lados: otro conjunto con un público nuevo.`
                      : `En cuatro semanas llegaría a ${d(l.final)} al día.`}
                  {" "}Cada subida sólo si sigue por debajo del número mágico y la frecuencia no pasa de {String(l.frecuenciaMax).replace(".", ",")}.
                </p>
                <Confirmacion unidad={l} />
                {confirmar?.id !== l.id && (
                  <div className="crecer-botones">
                    {l.aqui && puede && hoyToca && (
                      <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(trabajando)} onClick={() => cambiar(l, l.pasos[0].a)}>
                        <Icon name="arrowUp" size={14} /> Subir a {d(l.pasos[0].a)} al día: revisar y aplicar
                      </button>
                    )}
                    {!l.aqui && <span className="hint">El presupuesto es de la campaña: se sube en el Ads Manager.</span>}
                    {(!l.aqui || !puede) && <EnElAdsManager unidad={l} />}
                    {!soloLectura && l.pasos.some((p) => p.fecha > hoy) && (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(trabajando) || agendadas.has(l.id)} onClick={() => agendar(l)}>
                        <Icon name="clock" size={14} /> {agendadas.has(l.id) ? "Fechas en las tareas" : "Dejar las fechas como tareas"}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {plan.lados.map((l) => (
            <article key={l.id} className="crecer-unidad" data-tono="lados">
              <h4>Hacia los lados: «{l.nombre}» <span className="hint">· {l.campana}</span></h4>
              <p>{l.texto}</p>
              {l.opciones?.length > 0 && (
                <details className="crecer-publicos">
                  <summary>Qué público nuevo probar</summary>
                  <ol>{l.opciones.map((o) => <li key={o}>{o}</li>)}</ol>
                  <p className="hint">Uno a la vez, con el mismo anuncio y el mismo presupuesto: así sabes qué fue.</p>
                </details>
              )}
              <div className="crecer-botones">
                {l.motivo === "cansado" && l.aqui && !soloLectura && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAgregar(l)}>
                    <Icon name="plus" size={14} /> Agregar un anuncio a este conjunto
                  </button>
                )}
                <EnElAdsManager unidad={l} />
              </div>
            </article>
          ))}
          {agregar && (
            <Suspense fallback={null}>
              <AgregarAnuncio
                clientId={clientId} cuenta={agregar.enlace} conjunto={{ id: agregar.id, nombre: agregar.nombre, campana: agregar.campana }}
                onCerrar={() => setAgregar(null)}
                onHecho={(r) => { setAviso(r?.aviso || "El anuncio quedó creado en pausa."); onHecho?.(); }}
              />
            </Suspense>
          )}

          {plan.concentracion && <p className="notice notice-warn"><Icon name="alert" size={14} /> {plan.concentracion.texto}</p>}

          {plan.hay && (
            <details className="crecer-frenos">
              <summary>Cuándo NO seguir subiendo</summary>
              <ul>{plan.frenos.map((f) => <li key={f}>{f}</li>)}</ul>
            </details>
          )}

          {plan.noListas.length > 0 && (
            <details className="crecer-frenos">
              <summary>Lo que todavía no está para subir ({plan.noListas.length + plan.masNoListas})</summary>
              <ul>
                {plan.noListas.map((n) => <li key={n.id}><strong>«{n.nombre}»</strong>: {n.porque}</li>)}
                {plan.masNoListas > 0 && <li>Y {plan.masNoListas} más.</li>}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
