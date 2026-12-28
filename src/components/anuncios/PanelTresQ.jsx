import { lazy, Suspense, useId, useState } from "react";
import Icon from "../Icon";
import { Interruptor } from "../Interruptor";
import Semaforo from "./Semaforo";
import QueEs from "./QueEs";
import PasosConsejo, { AntesDeCambiar } from "./PasosConsejo";
import RecorridoWeb from "./RecorridoWeb";
import OrigenRoas from "./OrigenRoas";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { formatoMoneda } from "../../lib/anuncios";
import { VENTANAS, METRICAS_Q2, ESTADOS_Q1, valorQ2 } from "../../lib/tresQ";
import { NIVELES_ARBOL, cifrasDe, vecesElNumero, efectoDelInterruptor, chip3q } from "../../lib/arbolCampanas";
import { pasosDelConsejo } from "../../lib/consejos3q";
import { recorridoDeFila } from "../../lib/recorridoWeb";
import { saludDelPixel } from "../../lib/revisarDestino";

const RevisarDestino = lazy(() => import("./RevisarDestino"));

// Agregar un anuncio al conjunto, o reemplazar uno viejo (lazy: su editor y su galería no pesan en el panel).
const AgregarAnuncio = lazy(() => import("./AgregarAnuncio"));

// ============================================================
// El PANEL 3Q de una fila del árbol (pestaña Anuncios → Campañas): lo que el Ads Manager no dice.
//
//   Q1 ¿Cuesta lo que debe?  — el costo de 30, 14 y 7 días frente al número mágico y el equilibrio.
//   Q2 ¿Por qué?             — las métricas que lo explican: qué mide cada una y, si avisa, qué mejorar.
//   Q3 ¿Qué hago?            — los pasos del método y, SIEMPRE, cómo se hace desde aquí (lib/consejos3q.js): el botón a
//                              la pantalla donde se arregla, el enlace al Administrador de anuncios, pausar, subir el
//                              presupuesto o, si hoy no toca nada, el día en que se vuelve a mirar. Con clics y sin
//                              resultados, PRIMERO «Revisar la página / el WhatsApp» (RevisarDestino.jsx, en su chunk).
//   En las filas de la web, entre la Q2 y la Q3, el recorrido: clic → visita → producto → carrito → pago → compra, con
//   el paso donde se pierde más gente (RecorridoWeb.jsx).
//
// Arriba, el interruptor (pausa o enciende en Meta al momento: encender pide confirmar el gasto) y el veredicto en una
// frase. Lo que está en pausa no tiene veredicto: la revisión sólo juzga lo encendido. Todo sale de la revisión que ya
// se leyó: abrir el panel no pide nada a Meta.
// ============================================================

const coma = (n) => String(n).replace(".", ",");

function Q1({ fila, moneda }) {
  const d = (n) => (n == null ? "—" : formatoMoneda(n, moneda));
  const r = fila.referencia;
  const web = r?.porRoas;
  return (
    <section className="p3q-seccion" aria-labelledby="p3q-q1">
      <h3 id="p3q-q1" className="p3q-titulo"><span className="p3q-q">Q1</span> ¿Cuesta lo que debe?</h3>
      <div className="r3q-tabla-marco">
        <table className="r3q-tabla">
          <caption className="sr-only">Lo de {fila.nombre} en 30, 14 y 7 días</caption>
          <thead><tr><th scope="col">Ventana</th>{VENTANAS.map((w) => <th key={w} scope="col">{w} días</th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">{web ? <>ROAS <OrigenRoas origen="meta" /></> : "Costo por resultado"}</th>{VENTANAS.map((w) => {
              const c = cifrasDe(fila, w);
              return <td key={w}>{web ? (c?.roas > 0 ? `${coma(c.roas)}×` : "—") : d(c?.costoPorResultado)}</td>;
            })}</tr>
            <tr><th scope="row">Gasto</th>{VENTANAS.map((w) => <td key={w}>{d(cifrasDe(fila, w)?.gasto)}</td>)}</tr>
            <tr><th scope="row">{fila.nombreResultado ? fila.nombreResultado.charAt(0).toUpperCase() + fila.nombreResultado.slice(1) : "Resultados"}</th>{VENTANAS.map((w) => <td key={w}>{cifrasDe(fila, w)?.resultados ?? "—"}</td>)}</tr>
          </tbody>
        </table>
      </div>
      {r?.ref > 0 ? (
        <p className="hint p3q-numero">
          Número mágico <strong>{d(r.ref)}</strong>{r.de === "equilibrio" ? " (el equilibrio: lo decidido pasa de él)" : " (lo que decidiste invertir)"}
          {r.equilibrio ? <> · equilibrio <strong>{d(r.equilibrio)}</strong> (a partir de ahí pierdes)</> : null}
          {web && r.roasEquilibrio ? <> · ROAS de equilibrio <strong>{coma(r.roasEquilibrio)}</strong></> : null}.
        </p>
      ) : r?.formulario ? (
        <p className="hint">Un cliente potencial no es una venta ni una conversación: no se compara con el número mágico de WhatsApp. Abajo, qué parte de los que dan clic deja sus datos.</p>
      ) : <p className="hint">Sin número mágico: no se sabe si es caro. Complétalo en Marca → Números del negocio.</p>}
      {fila.q1 && ESTADOS_Q1[fila.q1] && <p className="hint">En 30 días: <span className="r3q-estado" data-tono={ESTADOS_Q1[fila.q1].tono}>{ESTADOS_Q1[fila.q1].nombre}</span></p>}
      <QueEs termino="numeroMagico" />
    </section>
  );
}

function Q2({ fila, moneda }) {
  const lista = fila.q2?.metricas ?? [];
  return (
    <section className="p3q-seccion" aria-labelledby="p3q-q2">
      <h3 id="p3q-q2" className="p3q-titulo"><span className="p3q-q">Q2</span> ¿Por qué?</h3>
      {!lista.length ? <p className="hint">Todavía no hay métricas para explicarlo.</p> : (
        <ul className="p3q-metricas">
          {lista.map((m) => (
            <li key={m.id} data-mal={m.mal}>
              <div className="p3q-metrica-cabeza">
                <span className="p3q-metrica-nombre">{m.nombre}</span>
                {m.valor != null && <strong>{valorQ2(m.unidad, m.valor, moneda)}</strong>}
                {m.umbral != null && <span className="hint">{m.mal ? "avisa" : "bien"} · {METRICAS_Q2[m.id]?.mayor ? "máx." : "mín."} {valorQ2(m.unidad, m.umbral, moneda)}</span>}
              </div>
              {m.texto && <p className="p3q-mide"><strong>Mide:</strong> {m.texto}</p>}
              {m.mal && METRICAS_Q2[m.id]?.accion && <p className="p3q-mejorar"><strong>Mejorar:</strong> {METRICAS_Q2[m.id].accion}</p>}
            </li>
          ))}
        </ul>
      )}
      {fila.q2?.ventana ? <p className="hint">Con los últimos {fila.q2.ventana} días.</p> : null}
    </section>
  );
}

function Q3({ fila, ctx, pasos, onDestino }) {
  const s = fila.semaforo;
  const v = fila.veredicto ?? {};
  const subir = v.id === "escalar" && v.sugerencia && fila.nivel === "conjunto";
  // Con clics y sin resultados, lo primero es mirar a dónde llega la gente (lib/revisarDestino.js).
  const antes = pasos.find((p) => p.tipo === "destino" && p.primero) ?? null;
  return (
    <section className="p3q-seccion" aria-labelledby="p3q-q3">
      <h3 id="p3q-q3" className="p3q-titulo"><span className="p3q-q">Q3</span> ¿Qué hago?</h3>
      <AntesDeCambiar paso={antes} onDestino={onDestino} />
      {s?.pasos?.length > 0 && <ol className="r3q-pasos">{s.pasos.map((p, i) => <li key={i}>{p}</li>)}</ol>}
      {s?.donde && <p className="r3q-donde"><Icon name="external" size={14} /> <span>{s.donde}</span></p>}
      {s?.ojo && <p className="hint"><Icon name="info" size={14} /> {s.ojo}</p>}
      <div className="p3q-botones">
        {v.id === "apagar" && fila.encendido && !ctx.soloLectura && (
          <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(ctx.trabajando)} onClick={() => ctx.onInterruptor(fila, false)}>
            <Icon name="pause" size={14} /> Pausar en Meta
          </button>
        )}
        {subir && ctx.puedeLanzar && (ctx.confirmarSubir === fila.id ? (
          <div className="p3q-revisar" role="group" aria-label="Revisar el cambio de presupuesto">
            <p><strong>Revisar y aplicar:</strong> {ctx.resumenSubir}.</p>
            {ctx.aprendizajeSubir && <p className="hint"><Icon name="info" size={14} /> Un cambio así reinicia el aprendizaje: los resultados pueden empeorar unos días.</p>}
            <div className="p3q-botones">
              <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(ctx.trabajando)} onClick={() => ctx.onSubir(fila, true)}>Aplicar en Meta</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={ctx.onNoSubir}>No, dejarlo</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(ctx.trabajando)} onClick={() => ctx.onSubir(fila)}>
            <Icon name="arrowUp" size={14} /> Subir a {formatoMoneda(v.sugerencia.diarioNuevo, ctx.moneda)} al día: revisar y aplicar
          </button>
        ))}
        {subir && !ctx.puedeLanzar && <span className="hint">Subir el presupuesto lo hace quien tiene permiso para lanzar (Equipo).</span>}
      </div>
      {/* Cómo se hace desde aquí: a la pantalla donde se arregla, a Meta o, si hoy no toca nada, cuándo volver. */}
      <PasosConsejo pasos={pasos} onIr={ctx.ir} onDestino={onDestino} sinDestino={Boolean(antes)}
        onAgregarAnuncio={ctx.onAgregarAnuncio ? () => ctx.onAgregarAnuncio(fila, { campana: ctx.campana ?? null, conjunto: ctx.conjunto ?? null }) : null} />
    </section>
  );
}

/**
 * @param hallado  { fila, campana, conjunto } (buscarEnArbol)
 * @param ctx      { moneda, ventana, puedeLanzar, soloLectura, trabajando, onInterruptor(fila, encender), onSubir, onNoSubir,
 *                   confirmarSubir, resumenSubir, aprendizajeSubir, puedeEncender, ir(ruta), y lo de la revisión que
 *                   necesitan los consejos: slug, cuenta, hoy, negocio, kitWhatsApp, alertasDia, pixelId;
 *                   onAgregarAnuncio(fila, { campana, conjunto }) — opcional: sin él, no sale ese botón }
 * @param onAgregarAnuncio  lo mismo, como prop (gana a la de `ctx`)
 */
export default function PanelTresQ({ hallado, ctx: ctxDeFuera, onCerrar, onAgregarAnuncio = null }) {
  const ids = useId();
  const ref = useDialogA11y(onCerrar);
  const [destino, setDestino] = useState(null);
  const { fila, campana, conjunto } = hallado;
  // El diálogo de agregar o reemplazar un anuncio: si está abierto, si sólo agrega (viene del consejo: no reemplaza a
  // nadie) y el aviso de lo que se creó (queda al cerrarlo).
  const [agregar, setAgregar] = useState({ abierto: false, aviso: "", soloAgregar: false });
  // «Agregar un anuncio a este conjunto» (el paso del consejo): lo abre quien aloja el panel si trae con qué; si no, el
  // diálogo del propio panel, cuando hay cuenta y conjunto (y no se está sólo mirando).
  const conjuntoDeLaFila = fila.nivel === "conjunto" ? fila.id : fila.nivel === "anuncio" ? fila.conjuntoId || conjunto?.id : "";
  const deFuera = onAgregarAnuncio ?? ctxDeFuera.onAgregarAnuncio ?? null;
  const abrirAgregar = ctxDeFuera.soloLectura ? null
    : deFuera ?? (conjuntoDeLaFila && ctxDeFuera.clientId ? () => setAgregar((x) => ({ ...x, abierto: true, soloAgregar: true })) : null);
  const ctx = { ...ctxDeFuera, onAgregarAnuncio: abrirAgregar, campana, conjunto };
  // Lo que se puede HACER con su consejo (el mapa único) y, si es de la web, el recorrido hasta la compra.
  const pasos = fila.revisado ? pasosDelConsejo(fila, { slug: ctx.slug, cuenta: ctx.cuenta, hoy: ctx.hoy, campana, negocio: ctx.negocio, nivel: fila.nivel, agregarAnuncio: Boolean(abrirAgregar) }) : [];
  const recorrido = recorridoDeFila({ ...fila, tipoResultado: fila.tipoResultado || campana?.tipoResultado }, ctx.ventana);
  const chip = chip3q(fila);
  const veces = vecesElNumero(fila, 30);
  const camino = [campana && campana !== fila ? campana.nombre : "", conjunto && conjunto !== fila ? conjunto.nombre : ""].filter(Boolean);
  const bloqueado = ctx.soloLectura || (!fila.encendido && !ctx.puedeEncender);
  const d = (n) => formatoMoneda(n, ctx.moneda);
  const c30 = cifrasDe(fila, 30);
  const c7 = cifrasDe(fila, 7);
  return (
    <>
      <div className="p3q-velo" aria-hidden="true" />
      <div ref={ref} className="panel-right p3q" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} tabIndex={-1}>
        <div className="sheet-header">
          <div style={{ minWidth: 0 }}>
            <span className="r3q-nivel">{NIVELES_ARBOL[fila.nivel]}</span>
            <h2 id={`${ids}-t`} className="p3q-nombre">{fila.nombre}</h2>
            {camino.length > 0 && <p className="hint p3q-camino">{camino.join(" › ")}</p>}
          </div>
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        <div className="sheet-body p3q-cuerpo">
          <div className="p3q-estado">
            <Interruptor
              encendido={fila.encendido}
              ariaLabel={`${fila.encendido ? "Pausar" : "Encender"} «${fila.nombre}» en Meta`}
              textos={["En pausa", "Activo"]}
              disabled={bloqueado || ctx.trabajando === fila.id}
              titulo={!fila.encendido && !ctx.puedeEncender ? "Encender lo hace el administrador: gasta dinero del cliente." : undefined}
              onCambiar={(encender) => ctx.onInterruptor(fila, encender)}
            />
            <p className="hint p3q-efecto">{efectoDelInterruptor(fila)}</p>
            {fila.enlace && (
              <a className="btn btn-ghost btn-sm" href={fila.enlace} target="_blank" rel="noopener noreferrer">
                <Icon name="external" size={14} /> Ver en el Ads Manager<span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            )}
          </div>

          {/* Un anuncio nuevo en este conjunto (o en lugar de este anuncio): nace en pausa (AgregarAnuncio.jsx). */}
          {(() => {
            const conjuntoId = conjuntoDeLaFila;
            if (!conjuntoId || ctx.soloLectura) return null;
            const reemplaza = fila.nivel === "anuncio";
            const reemplazaAhora = reemplaza && !agregar.soloAgregar;
            return (
              <div className="p3q-botones">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAgregar((x) => ({ ...x, abierto: true, soloAgregar: false }))}>
                  <Icon name={reemplaza ? "refresh" : "plus"} size={14} /> {reemplaza ? "Reemplazar por uno nuevo" : "Agregar un anuncio"}
                </button>
                {agregar.aviso && <p className="hint" role="status" style={{ margin: 0 }}>{agregar.aviso}</p>}
                {agregar.abierto && (
                  <Suspense fallback={null}>
                    <AgregarAnuncio clientId={ctx.clientId} cuenta={fila.enlace}
                      conjunto={{ id: conjuntoId, nombre: (reemplaza ? conjunto?.nombre : fila.nombre) ?? "", campana: campana?.nombre ?? "" }}
                      reemplazaA={reemplazaAhora ? { id: fila.id, nombre: fila.nombre } : null}
                      onCerrar={() => setAgregar((x) => ({ ...x, abierto: false }))}
                      onHecho={(r) => { setAgregar((x) => ({ ...x, aviso: r.aviso })); ctx.onCambio?.(r.aviso); }} />
                  </Suspense>
                )}
              </div>
            );
          })()}

          {fila.miniatura && <img className="p3q-miniatura" src={fila.miniatura} alt="" loading="lazy" />}

          <div className="p3q-veredicto" data-tono={chip.tono}>
            <div className="p3q-veredicto-cabeza">
              <Semaforo s={{ texto: chip.texto, tono: chip.tono }} />
              {chip.veredicto && <strong>{chip.veredicto}</strong>}
            </div>
            {fila.revisado ? (
              <>
                {veces != null && veces > 1 && <p className="p3q-frase">Cuesta {coma(veces)} veces tu número mágico.</p>}
                {fila.semaforo?.porque && <p>{fila.semaforo.porque}</p>}
                {c30 && c7 && <p className="hint">{d(c30.costoPorResultado)} por resultado en 30 días y {d(c7.costoPorResultado)} en la última semana, con {d(c30.gasto)} gastados.</p>}
              </>
            ) : fila.veredicto?.heredado ? (
              <p>{fila.veredicto.motivo}</p>
            ) : (
              <p className="hint">
                {fila.encendido
                  ? "Todavía sin juzgar: la revisión 3Q lo leerá con lo que está encendido la próxima vez que se lea."
                  : "Está en pausa: la revisión 3Q sólo juzga lo que está encendido. Abajo, sus cifras del rango."}
              </p>
            )}
          </div>

          {fila.revisado ? (
            <>
              <Q1 fila={fila} moneda={ctx.moneda} />
              <Q2 fila={fila} moneda={ctx.moneda} />
              {recorrido && (
                <section className="p3q-seccion" aria-labelledby="p3q-web">
                  <h3 id="p3q-web" className="p3q-titulo"><Icon name="globe" size={16} /> {recorrido.titulo ?? "El recorrido en la web"}</h3>
                  <RecorridoWeb recorrido={recorrido} />
                  <p className="hint">{recorrido.nota ?? `Con los últimos ${recorrido.dias} días. Son los pasos que Meta atribuye a estos anuncios, no todo lo que pasa en la web.`}</p>
                </section>
              )}
              <Q3 fila={fila} ctx={ctx} pasos={pasos} onDestino={setDestino} />
            </>
          ) : c30 || cifrasDe(fila, ctx.ventana) ? (
            <section className="p3q-seccion" aria-labelledby={`${ids}-c`}>
              <h3 id={`${ids}-c`} className="p3q-titulo">Sus cifras</h3>
              {(() => {
                const c = cifrasDe(fila, ctx.ventana);
                return (
                  <p className="hint">
                    Gasto {d(c?.gasto)} · {c?.resultados ?? 0} {fila.nombreResultado} · {c?.costoPorResultado ? `${d(c.costoPorResultado)} c/u` : "sin costo por resultado"}
                    {fila.referencia?.ref > 0 ? ` · número mágico ${d(fila.referencia.ref)}` : ""}.
                  </p>
                );
              })()}
              {recorrido && <RecorridoWeb recorrido={recorrido} />}
            </section>
          ) : null}
        </div>
      </div>
      {/* Fuera del panel (no dentro de su trampa de foco) y por encima: es un diálogo de verdad. */}
      {destino && (
        <Suspense fallback={null}>
          <RevisarDestino
            destino={destino}
            nombre={fila.nombre}
            datos={{ slug: ctx.slug, cuenta: ctx.cuenta, pixel: saludDelPixel(ctx.alertasDia), pixelId: ctx.pixelId, kitWhatsApp: ctx.kitWhatsApp ?? null }}
            onIr={ctx.ir}
            onClose={() => setDestino(null)}
          />
        </Suspense>
      )}
    </>
  );
}
