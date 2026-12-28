import "./Revision3Q.css";
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import Icon from "../Icon";
import { revisionCampanas, guardarEtapaCampana } from "../../lib/revision3qApi";
import { olvidarEnPauta } from "../../lib/enPautaApi";
import { ventasDelCliente } from "../../lib/ventasApi";
import * as api from "../../lib/anunciosApi";
import { formatoMoneda } from "../../lib/anuncios";
import { analizarRuta, construirRuta, navegar } from "../../lib/rutas";
import { pasosDelConsejo, pasosDeAlerta, unicoEnLaRevision, consejoDeVentas } from "../../lib/consejos3q";
import { recorridoDeFila } from "../../lib/recorridoWeb";
import { saludDelPixel } from "../../lib/revisarDestino";
import { ESTADOS_Q1, TEXTO_EXIGENCIA, SEMAFOROS, VENTANAS, valorQ2, METRICAS_Q2 } from "../../lib/tresQ";
import { CAMPOS_UMBRALES_3Q } from "../../lib/umbrales3q";
import { pct as pctFraccion, textoSinMedir, roasFrenteAlEquilibrio } from "../../lib/ventasSemana";
import QueEs from "./QueEs";
import Semaforo from "./Semaforo";
import PasosConsejo, { AntesDeCambiar } from "./PasosConsejo";
import RecorridoWeb from "./RecorridoWeb";
import AvisoDesajuste from "./AvisoDesajuste";
import OrigenRoas from "./OrigenRoas";

// ============================================================
// La REVISIÓN 3Q de lo que corre en el Ads Manager de un cliente (curso de campañas, entrega 5)
//
// Resultados → Anuncios (y el «Diagnóstico» de Anuncios → Campañas, en un diálogo: la misma pantalla). Para alguien que
// no hizo el curso (decisión de la agencia, 14-nov): ARRIBA el resumen en una frase («De 5 campañas, 3 están sanas…:
// empieza por esa»), después el número mágico del cliente con de dónde sale, y cada campaña, conjunto y anuncio con su
// SEMÁFORO (Sana · A vigilar · Mala · Esperando), por qué en una frase, qué hacer en pasos y dónde en el Ads Manager.
// Las cifras técnicas (30, 14 y 7 días, las métricas de la Q2) van plegadas en «Ver las cifras», y cada término lleva
// su «¿Qué es…?» (QueEs.jsx).
//
// La aplicación sólo LEE el Ads Manager. Lo que cambia algo es lo de siempre: «Apagar» (quien puede escribir; si es el
// único anuncio de su conjunto, pregunta antes: DialogoPausar.jsx) y «Subir un 20 %» (el administrador, confirmando).
// NINGÚN CONSEJO TERMINA SIN SALIDA (src/lib/consejos3q.js, el mapa único): cada veredicto y cada alerta del día a día
// lleva su botón a la pantalla donde se arregla (producir en el Estudio, Anuncios → Crear, los números del negocio, la
// oferta del mes), su enlace al Administrador de anuncios o al de eventos o, si hoy no toca nada, el día en que se
// vuelve a mirar. Con clics y sin resultados, PRIMERO «Revisar la página / el WhatsApp» (RevisarDestino.jsx), y las
// campañas de la web enseñan su recorrido hasta la compra (RecorridoWeb.jsx). Al cliente no se le enseña nada de esto.
//
// LO QUE SE VE DÍA A DÍA (src/lib/alertas3q.js, debajo del resumen): el ritmo de gasto frente al plan del mes, el destino
// que falla, el CPM fuera de lo normal, el anuncio que se cansa y el formato que se lleva casi todo, cada una con su
// semáforo, por qué, qué hacer y dónde. Las cifras de 7 días se comparan con los 7 anteriores, y con pocos resultados
// lo que pide un cambio fuerte se dice como pista.
//
// Cerrar el ciclo (entrega 7, worker/lib/enPauta.js): cada anuncio dice qué publicación del calendario es (o que es un
// anuncio nuevo, subido aparte), y debajo va «Para pautar» (ParaPautar.jsx, en su chunk): lo orgánico que rindió y no
// se ha pautado, y lo que se aprende de lo que ya corrió.
// ============================================================

const ParaPautar = lazy(() => import("./ParaPautar"));
const RevisarDestino = lazy(() => import("./RevisarDestino"));
const DialogoPausar = lazy(() => import("./DialogoPausar"));

const NIVEL = { campana: "Campaña", conjunto: "Conjunto de anuncios", anuncio: "Anuncio" };
const coma = (n) => String(n).replace(".", ",");
/** El término del glosario que explica cada métrica de la Q2. */
const TERMINO_Q2 = { pctMensajes: "pctMensajes", ctrUnico: "ctrUnico", tasa3s: "tasa3s", tiempoVideo: "tiempoVideo", frecuencia: "frecuencia", cpm: "cpm", aprendizaje: "aprendizaje" };

/** Las métricas de la Q2 como chips: el valor, el umbral y si avisa, con su frase a la vista (no en un `title`). */
function MetricasQ2({ q2, moneda }) {
  const lista = q2?.metricas ?? [];
  if (!lista.length) return null;
  return (
    <>
      <ul className="r3q-q2" aria-label={`Las métricas que explican el porqué (${q2.ventana} días)`}>
        {lista.map((m) => (
          <li key={m.id} data-mal={m.mal}>
            <span className="r3q-q2-nombre">{m.nombre}</span>
            {m.valor != null && <strong>{valorQ2(m.unidad, m.valor, moneda)}</strong>}
            {m.umbral != null && <span className="r3q-q2-umbral">{METRICAS_Q2[m.id]?.mayor ? "máx." : "mín."} {valorQ2(m.unidad, m.umbral, moneda)}</span>}
            <span className="sr-only">{m.mal ? "(avisa)" : "(bien)"}</span>
          </li>
        ))}
      </ul>
      <ul className="r3q-q2-frases">
        {lista.filter((m) => m.texto).map((m) => <li key={m.id} data-mal={m.mal}>{m.mal ? "✗" : "✓"} {m.texto}</li>)}
      </ul>
      {[...new Set(lista.map((m) => TERMINO_Q2[m.id]).filter(Boolean))].map((t) => <QueEs key={t} termino={t} />)}
    </>
  );
}

/** Las ventanas de 30, 14 y 7 días, lado a lado (y, si se sabe, los 7 días ANTERIORES a los últimos 7). */
function TablaVentanas({ ventanas, nombreResultado = "resultados", moneda, titulo, anterior = null }) {
  const d = (n) => (n == null ? "—" : formatoMoneda(n, moneda));
  const p = (n) => (n == null ? "—" : `${coma(n)} %`);
  const filas = [
    ["Gasto", (c) => d(c?.gasto)],
    [nombreResultado.charAt(0).toUpperCase() + nombreResultado.slice(1), (c) => (c ? String(c.resultados ?? 0) : "—")],
    ["Costo por resultado", (c) => d(c?.costoPorResultado)],
    ["% de mensajes", (c) => p(c?.pctMensajes)],
    ["CTR único", (c) => p(c?.ctrUnico)],
    ["Frecuencia", (c) => (c?.frecuencia ? coma(c.frecuencia) : "—")],
    ["CPM", (c) => d(c?.cpm)],
  ];
  return (
    <div className="r3q-tabla-marco">
      <table className="r3q-tabla">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr><th scope="col">Métrica</th>{VENTANAS.map((w) => <th key={w} scope="col">{w} días</th>)}{anterior && <th scope="col">7 días antes</th>}</tr>
        </thead>
        <tbody>
          {filas.map(([nombre, valor]) => (
            <tr key={nombre}><th scope="row">{nombre}</th>{VENTANAS.map((w) => <td key={w}>{valor(ventanas?.[w])}</td>)}{anterior && <td>{valor(anterior)}</td>}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Por qué y qué hacer, para quien no sabe del curso: la frase del porqué, los pasos en orden y dónde se hace en el Ads
 * Manager (el semáforo de lib/tresQ.js, `semaforoDe`). Un término que aparece lleva su «¿Qué es…?».
 */
function QueHacer({ x }) {
  const s = x.semaforo;
  const v = x.veredicto;
  if (!s || v.heredado) return null;
  return (
    <div className="r3q-que-hacer">
      {s.porque && <p className="r3q-porque"><strong>Por qué:</strong> {s.porque}</p>}
      {s.pasos?.length > 0 && (
        <>
          <p className="r3q-que"><strong>Qué hacer:</strong></p>
          <ol className="r3q-pasos">{s.pasos.map((p, i) => <li key={i}>{p}</li>)}</ol>
        </>
      )}
      {s.donde && <p className="r3q-donde"><Icon name="external" size={14} /> <span>{s.donde}</span></p>}
      {s.ojo && <p className="hint r3q-ojo"><Icon name="info" size={14} /> {s.ojo}</p>}
      {s.ojo && <QueEs termino="pocosDatos" />}
      {v.desglose && <QueEs termino="desglose" />}
      {v.id === "espera" && <QueEs termino="aprendizaje" />}
    </div>
  );
}

/**
 * Los botones: lo que cambia algo en Meta (apagar, subir el presupuesto), con su confirmación, y cómo se hace lo demás
 * (lib/consejos3q.js): a la pantalla de la aplicación donde se arregla, al Administrador de anuncios o, si hoy no toca
 * nada, cuándo se vuelve a mirar. Con clics y sin resultados, primero «Revisar la página / el WhatsApp».
 */
function Acciones({ x, nivel, campana, ctx }) {
  const { esAdmin, soloLectura, trabajando, hechos, confirmar, onApagar, onSubir, onNoSubir } = ctx;
  const v = x.veredicto;
  if (hechos[x.id]) return <p className="hint r3q-hecho"><Icon name="check" size={12} /> {hechos[x.id]}</p>;
  const pasos = pasosDelConsejo(x, { slug: ctx.slug, cuenta: ctx.cuenta, hoy: ctx.hoy, campana, negocio: ctx.negocio, nivel });
  const antes = pasos.find((p) => p.tipo === "destino" && p.primero) ?? null;
  const onDestino = (destino) => ctx.onDestino(destino, x.nombre || x.titulo || "");
  return (
    <>
      <AntesDeCambiar paso={antes} onDestino={onDestino} />
      <div className="r3q-botones">
        {v.id === "apagar" && nivel !== "campana" && !soloLectura && (
          <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(trabajando)} onClick={() => onApagar(x, campana, nivel)}><Icon name="pause" size={14} /> Apagarlo desde aquí</button>
        )}
        {v.id === "escalar" && v.sugerencia && nivel === "conjunto" && esAdmin && (confirmar?.id === x.id ? (
          <>
            <span className="hint">{confirmar.resumen}. ¿Seguro?</span>
            <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(trabajando)} onClick={() => onSubir(x, true)}>Sí, subir</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onNoSubir}>No</button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(trabajando)} onClick={() => onSubir(x)}>
            <Icon name="arrowUp" size={14} /> Subir a {formatoMoneda(v.sugerencia.diarioNuevo, ctx.moneda)} al día
          </button>
        ))}
        {v.id === "escalar" && v.sugerencia && nivel === "conjunto" && !esAdmin && <span className="hint">Subir el presupuesto lo hace el administrador.</span>}
      </div>
      <PasosConsejo pasos={pasos} onIr={ctx.ir} onDestino={onDestino} sinDestino={Boolean(antes)} />
      {/* Lo que no pide abrir Meta lleva igual su enlace, como siempre. */}
      {x.enlace && !pasos.some((p) => p.tipo === "meta") && (
        <a className="btn btn-ghost btn-sm r3q-enlace" href={x.enlace} target="_blank" rel="noopener noreferrer">
          <Icon name="external" size={14} /> Abrir en el Ads Manager<span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      )}
    </>
  );
}

/** Qué publicación del calendario es un anuncio (o por qué no tiene ninguna), con «Abrir la publicación». */
export function PublicacionDelAnuncio({ x, ctx }) {
  if (x.publicacion) {
    const p = x.publicacion.post;
    return (
      <div className="r3q-publicacion">
        {p?.miniatura ? <img src={p.miniatura} alt="" loading="lazy" className="r3q-mini" /> : <Icon name="file" size={20} />}
        <span className="r3q-publicacion-texto">
          <span className="r3q-nivel">Publicación del calendario</span>
          <span>{p?.fecha ? new Date(`${p.fecha}T12:00:00Z`).toLocaleDateString("es-PA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : ""}{p?.titulo ? ` · «${p.titulo}»` : ""}</span>
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => ctx.abrirPublicacion(x.publicacion)}>
          <Icon name="calendar" size={14} /> Abrir la publicación
        </button>
      </div>
    );
  }
  if (x.sinPublicacion) return <p className="hint r3q-publicacion-sin">{x.sinPublicacion.texto}</p>;
  return null;
}

/** Un conjunto o un anuncio: su semáforo, por qué, qué hacer y dónde; las cifras, plegadas. */
function Elemento({ x, nivel, campana, ctx }) {
  const v = x.veredicto;
  const c7 = x.ventanas?.[7];
  const c30 = x.ventanas?.[30];
  const d = (n) => formatoMoneda(n, ctx.moneda);
  return (
    <li className="r3q-elemento" data-tono={x.semaforo?.tono ?? v.tono}>
      <div className="r3q-elemento-cabeza">
        {x.miniatura ? <img src={x.miniatura} alt="" loading="lazy" className="r3q-mini" /> : null}
        <div className="r3q-elemento-nombre">
          <span className="r3q-nivel">{NIVEL[nivel]}</span>
          <strong>{x.nombre || x.titulo || x.id}</strong>
        </div>
        {!v.heredado && <Semaforo s={x.semaforo} />}
      </div>
      {nivel === "anuncio" && <PublicacionDelAnuncio x={x} ctx={ctx} />}
      {v.heredado ? <p className="hint r3q-motivo">{v.motivo}</p> : <QueHacer x={x} />}
      {!v.heredado && <Acciones x={x} nivel={nivel} campana={campana} ctx={ctx} />}
      {!v.heredado && (c7 || c30) && (
        <details className="r3q-tecnico">
          <summary>Ver las cifras</summary>
          <p className="hint r3q-cifras">
            {c30 ? `30 días: ${d(c30.gasto)} · ${c30.resultados ?? 0} ${campana.nombreResultado}${c30.costoPorResultado ? ` · ${d(c30.costoPorResultado)} c/u` : ""}` : ""}
            {c7 ? ` · 7 días: ${d(c7.gasto)} · ${c7.resultados ?? 0}${c7.costoPorResultado ? ` · ${d(c7.costoPorResultado)} c/u` : ""}` : ""}
            {x.presupuestoDiario ? ` · ${d(x.presupuestoDiario)}/día` : ""}
          </p>
          <p className="hint">Lo que toca según el método: {v.nombre}.</p>
          <MetricasQ2 q2={x.q2} moneda={ctx.moneda} />
          {v.luego?.length > 0 && <p className="hint r3q-luego">Cuando toque cambiar: {v.luego.map((a) => a.titulo.toLowerCase()).join(" · ")}.</p>}
        </details>
      )}
    </li>
  );
}

/** Una campaña encendida: su semáforo, por qué, qué hacer y dónde; su etapa; y lo que tiene dentro. */
function Campana({ c, ctx }) {
  const ids = useId();
  const pendientes = [...c.conjuntos, ...c.anuncios].filter((x) => x.semaforo && ["mala", "vigilar"].includes(x.semaforo.id) && !x.veredicto.heredado).length;
  const [abierta, setAbierta] = useState(pendientes > 0);
  const total = SEMAFOROS[c.semaforoTotal];
  // Las de la web: clic → visita → producto → carrito → pago → compra, con el paso donde se pierde más gente.
  const recorrido = recorridoDeFila(c);
  const peorDentro = c.semaforoTotal && c.semaforo && c.semaforoTotal !== c.semaforo.id && total;
  return (
    <li className="r3q-campana" data-tono={total?.tono ?? c.veredicto.tono}>
      <div className="r3q-campana-cabeza">
        <div className="r3q-campana-nombre">
          <span className="r3q-nivel">Campaña</span>
          <h3>{c.nombre}</h3>
          <p className="hint">
            {c.nombreObjetivo}{c.cbo ? " · el presupuesto lo lleva la campaña" : ""}{c.referencia?.ref ? ` · número mágico ${formatoMoneda(c.referencia.ref, ctx.moneda)} por ${singular(c.nombreResultado)}` : c.referencia?.formulario ? " · formulario: no se compara con el número mágico de WhatsApp" : " · sin número mágico"}
          </p>
        </div>
        <Semaforo s={c.semaforo} />
      </div>
      {peorDentro && <p className="r3q-dentro"><Semaforo s={total} prefijo="Dentro: " /> {total.tono === "mal" ? "algo de dentro va mal" : "algo de dentro hay que vigilarlo"}: míralo abajo.</p>}
      <QueHacer x={c} />
      {recorrido && (
        <div className="r3q-recorrido">
          <p className="r3q-que"><strong>{recorrido.titulo ?? "El recorrido en la web"}</strong> <span className="hint">· últimos {recorrido.dias} días</span></p>
          <RecorridoWeb recorrido={recorrido} />
          {recorrido.nota && <p className="hint">{recorrido.nota}</p>}
        </div>
      )}
      <Acciones x={c} nivel="campana" campana={c} ctx={ctx} />
      <div className="r3q-etapa">
        {c.etapaDe === "nombre" ? (
          <span className="badge r3q-etapa-chip">Etapa: {c.nombreEtapa} <span className="sr-only">(sale del nombre de la campaña)</span></span>
        ) : (
          <div className="field" style={{ margin: 0 }}>
            <label className="label" htmlFor={`${ids}-etapa`}>Etapa {c.etapaDe === "manual" ? "(escogida a mano)" : "(su nombre no la dice)"}</label>
            <select id={`${ids}-etapa`} className="input r3q-etapa-select" value={c.etapa} disabled={ctx.soloLectura || ctx.trabajando === `etapa-${c.id}`}
              onChange={(e) => ctx.onEtapa(c, e.target.value)}>
              <option value="">Sin etapa</option>
              {ctx.etapas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </div>
        )}
        <QueEs termino="etapa" />
        {c.cbo && <QueEs termino="cbo" />}
      </div>
      <details className="r3q-tecnico">
        <summary>Ver las cifras de la campaña (30, 14 y 7 días)</summary>
        <p className="hint">Lo que toca según el método: {c.veredicto.nombre}. {TEXTO_EXIGENCIA}</p>
        <TablaVentanas ventanas={c.ventanas} anterior={c.anterior7} nombreResultado={c.nombreResultado} moneda={ctx.moneda} titulo={`«${c.nombre}» en 30, 14 y 7 días`} />
        {c.semana && <p className="hint">{c.semana}</p>}
        {c.anterior7 && <QueEs termino="semanaAnterior" />}
        <MetricasQ2 q2={c.q2} moneda={ctx.moneda} />
      </details>
      {(c.conjuntos.length > 0 || c.anuncios.length > 0) && (
        <>
          <button type="button" className="btn btn-ghost btn-sm r3q-desplegar" aria-expanded={abierta} aria-controls={`${ids}-dentro`} onClick={() => setAbierta((a) => !a)}>
            <Icon name={abierta ? "chevronUp" : "chevronDown"} size={14} />
            {c.conjuntos.length} {c.conjuntos.length === 1 ? "conjunto" : "conjuntos"} y {c.anuncios.length} {c.anuncios.length === 1 ? "anuncio" : "anuncios"}
            {pendientes ? ` · ${pendientes} con algo que hacer` : ""}
          </button>
          <div id={`${ids}-dentro`} hidden={!abierta}>
            <ul className="r3q-elementos">
              {c.conjuntos.map((s) => <Elemento key={s.id} x={s} nivel="conjunto" campana={c} ctx={ctx} />)}
              {c.anuncios.map((a) => <Elemento key={a.id} x={a} nivel="anuncio" campana={c} ctx={ctx} />)}
            </ul>
          </div>
        </>
      )}
    </li>
  );
}

const singular = (n) => ({ conversaciones: "conversación", compras: "compra", "clientes potenciales": "cliente potencial", clics: "clic", interacciones: "interacción", "personas alcanzadas": "persona alcanzada" }[n] ?? "resultado");

/** Arriba de todo: la frase del resumen y cuántas campañas hay de cada color. */
function Resumen({ d }) {
  const por = d.resumen?.porSemaforo ?? {};
  return (
    <section className="r3q-tarjeta r3q-resumen" aria-labelledby="r3q-resumen">
      <h2 id="r3q-resumen" className="r3q-titulo"><Icon name="clipboardCheck" size={18} /> Cómo van las campañas</h2>
      <p className="r3q-frase">{d.resumen?.frase}</p>
      {d.resumen?.avisoPocos && <p className="hint r3q-ojo"><Icon name="info" size={14} /> {d.resumen.avisoPocos}</p>}
      {d.campanas.length > 0 && (
        <ul className="r3q-conteo" aria-label="Campañas por color">
          {Object.entries(SEMAFOROS).filter(([id]) => por[id]).map(([id, s]) => (
            <li key={id}><Semaforo s={s} /> <strong>{por[id]}</strong></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Lo que se ve DÍA A DÍA (src/lib/alertas3q.js): cada alerta con su semáforo con texto, por qué en una frase, qué hacer
 * y dónde en el Ads Manager, y su «¿Qué es…?».
 */
export function AlertasDelDia({ d, slug = "", onIr = null, onDestino = null }) {
  const lista = d.alertasDia ?? [];
  if (!lista.length && !d.avisoDia) return null;
  // Lo que se puede HACER con cada alerta (lib/consejos3q.js): sin cliente ni cuenta, al menos cuándo volver a mirar.
  const para = { slug, cuenta: d.cuenta?.externoId ?? "", hoy: d.hoy ?? "", negocio: d.negocio ?? null, pixelId: d.pixel?.pixeles?.[0]?.id ?? "" };
  return (
    <section className="r3q-tarjeta" aria-labelledby="r3q-dia">
      <h2 id="r3q-dia" className="r3q-titulo"><Icon name="calendar" size={18} /> Lo que se ve día a día</h2>
      {d.avisoDia && <p className="hint">{d.avisoDia}</p>}
      {lista.length > 0 && (
        <ul className="r3q-elementos">
          {lista.map((a) => (
            <li key={a.id} className="r3q-elemento" data-tono={a.semaforo?.tono}>
              <div className="r3q-elemento-cabeza">
                <h3 className="r3q-alerta-titulo">{a.titulo}</h3>
                <Semaforo s={a.semaforo} />
              </div>
              <div className="r3q-que-hacer">
                {a.porque && <p className="r3q-porque"><strong>Por qué:</strong> {a.porque}</p>}
                {a.pasos?.length > 0 && (
                  <>
                    <p className="r3q-que"><strong>Qué hacer:</strong></p>
                    <ol className="r3q-pasos">{a.pasos.map((p, i) => <li key={i}>{p}</li>)}</ol>
                  </>
                )}
                {a.donde && <p className="r3q-donde"><Icon name="external" size={14} /> <span>{a.donde}</span></p>}
                <PasosConsejo pasos={pasosDeAlerta(a, para)} onIr={onIr} onDestino={onDestino ? (destino) => onDestino(destino, a.campana || "", a) : null} />
                {a.termino && <QueEs termino={a.termino} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {d.presupuestoMes?.total > 0 && (
        <p className="hint">El ritmo se mide contra el plan del mes: {formatoMoneda(d.presupuestoMes.total, d.cuenta?.moneda)}{d.presupuestoMes.temporada > 0 ? `, con ${formatoMoneda(d.presupuestoMes.temporada, d.cuenta?.moneda)} de la temporada` : ""}.</p>
      )}
    </section>
  );
}

/** Lo real de unas campañas en 30, 14 y 7 días frente al número mágico (la Q1 de la cuenta o de un canal). */
function TablaQ1({ q, dinero }) {
  return (
    <div className="r3q-tabla-marco">
      <table className="r3q-tabla">
        <caption className="sr-only">Lo real en 30, 14 y 7 días, sólo de las campañas que buscan {q.resultado}{q.tendencia === "empeora" ? "; la última semana empeoró" : q.tendencia === "mejora" ? "; la última semana mejoró" : ""}</caption>
        <thead><tr><th scope="col">Campañas que buscan {q.resultado}</th>{VENTANAS.map((w) => <th key={w} scope="col">{w} días</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Gasto</th>{VENTANAS.map((w) => <td key={w}>{dinero(q.ventanas[w].gasto)}</td>)}</tr>
          <tr><th scope="row">{q.resultado.charAt(0).toUpperCase() + q.resultado.slice(1)}</th>{VENTANAS.map((w) => <td key={w}>{q.ventanas[w][q.resultado] ?? 0}</td>)}</tr>
          <tr><th scope="row">{q.metrica}</th>{VENTANAS.map((w) => <td key={w}>{dinero(q.ventanas[w].real)}</td>)}</tr>
          {q.canal === "web" && <tr><th scope="row">ROAS <OrigenRoas origen="meta" /></th>{VENTANAS.map((w) => <td key={w}>{q.ventanas[w].roas > 0 ? `${coma(Math.round(q.ventanas[w].roas * 100) / 100)}×` : "—"}</td>)}</tr>}
          <tr>
            <th scope="row">Frente al número mágico</th>
            {VENTANAS.map((w) => {
              const e = ESTADOS_Q1[q.ventanas[w].estado];
              return <td key={w}><span className="r3q-estado" data-tono={e?.tono}>{e?.corto ?? "—"}</span></td>;
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** El número mágico del cliente (el MISMO de la ficha, el plan y el aviso diario), de dónde sale y lo real de la cuenta. */
function NumeroMagico({ d, irANegocio }) {
  const q = d.q1Cuenta;
  const n = d.numero ?? {};
  const moneda = d.cuenta.moneda;
  const dinero = (v) => (v == null ? "—" : formatoMoneda(v, moneda));
  const que = q.metrica === "Costo por compra" ? "compra" : "conversación";
  return (
    <section className="r3q-tarjeta" aria-labelledby="r3q-q1">
      <h2 id="r3q-q1" className="r3q-titulo"><Icon name="calculator" size={18} /> El número mágico de {d.cliente?.nombre || "este cliente"}</h2>
      {!n.valor ? (
        <div className="notice notice-warn">
          <p style={{ margin: 0 }}><strong>Todavía no hay número mágico:</strong> no se puede saber si lo que cuesta cada {que} es caro, así que nada se pausa por costo.</p>
          {n.falta?.length > 0 && <ul style={{ margin: "var(--sp-1) 0" }}>{n.falta.map((f) => <li key={f.id}>{f.texto}</li>)}</ul>}
          <button type="button" className="btn btn-primary btn-sm" onClick={irANegocio}><Icon name="calculator" size={14} /> Completar los números del negocio</button>
        </div>
      ) : (
        <>
          <p className="r3q-numero">
            Puede pagar hasta <strong>{dinero(n.valor)}</strong> por {que}
            {n.roasEquilibrio && q.metrica === "Costo por compra" ? <> y tiene que vender al menos <strong>{coma(n.roasEquilibrio)} veces</strong> lo invertido</> : null}.
          </p>
          <p className="hint" style={{ margin: 0 }}>Sale {n.de}. {d.q1Canales ? "Es el de WhatsApp; el de la web, abajo. Cada uno vale para todas las campañas de su canal y todas las etapas." : "Es el mismo para todas las campañas y todas las etapas."}</p>
          {n.explicacion?.length > 0 && (
            <details className="r3q-tecnico">
              <summary>Cómo sale esta cifra, con sus números</summary>
              <ol className="r3q-pasos">{n.explicacion.map((t, i) => <li key={i}>{t}</li>)}</ol>
            </details>
          )}
        </>
      )}
      {n.gastoMeta30 ? <p className="hint">En los últimos 30 días Meta gastó {dinero(n.gastoMeta30)}: es sólo una referencia, la cuenta usa el presupuesto escrito o la inversión que pide la meta.</p> : null}
      {n.alarma && <p className="notice notice-error">{n.textoAlarma}</p>}
      <QueEs termino="numeroMagico" />
      <QueEs termino="equilibrio" />
      {d.q1Canales ? (
        <>
          <h3 className="r3q-subtitulo">Cada canal, con su número y sus campañas</h3>
          <p className="hint" style={{ margin: 0 }}>Vende por WhatsApp y por la web: cada campaña se juzga con el número de su canal (las de mensajes, por conversación; las de ventas en la web, por compra) y los costos fijos van repartidos entre los dos.</p>
          {(d.canales ?? []).map((c) => {
            const qc = d.q1Canales[c.canal];
            if (!qc) return null;
            const unidad = c.canal === "web" ? "compra" : "conversación";
            return (
              <div key={c.canal} className="r3q-canal">
                <h4 className="r3q-subtitulo">{qc.nombre}</h4>
                <p style={{ margin: 0 }}>
                  {c.numero?.valor ? <>Puede pagar hasta <strong>{dinero(c.numero.valor)}</strong> por {unidad}</> : <>Sin número mágico{c.numero?.falta?.[0] ? `: ${c.numero.falta[0].texto}` : ""}</>}
                  {c.presupuesto ? <> · lleva el {coma(c.pct)} % de la pauta ({dinero(c.presupuesto)} al mes) y {dinero(c.fijos)} de los costos fijos</> : null}.
                </p>
                {c.numero?.alarma && <p className="notice notice-error">Lo que se decidió invertir en {qc.nombre} pasa del equilibrio: con esa meta se pierde dinero.</p>}
                <TablaQ1 q={qc} dinero={dinero} />
              </div>
            );
          })}
        </>
      ) : (
        <>
          <h3 className="r3q-subtitulo">Lo real de la cuenta {q.tendencia === "empeora" ? "(la última semana empeoró)" : q.tendencia === "mejora" ? "(la última semana mejoró)" : ""}</h3>
          <TablaQ1 q={q} dinero={dinero} />
        </>
      )}
      <p className="hint" style={{ margin: 0 }}>Se juzga con el mes (30 días); 14 y 7 dicen si va mejorando o empeorando.</p>
    </section>
  );
}

/**
 * Las ventas de la semana (el enlace del cliente): la tasa de cierre medida y el ROAS real frente al de equilibrio.
 * Si llegan conversaciones y se cierran pocas, el botón abre el proceso de venta por WhatsApp, no el anuncio.
 */
function Ventas({ v, roasEquilibrio, irANegocio, slug = "", kitWhatsApp = null, onIr = null }) {
  if (!v) return null;
  const r = v.resumen ?? {};
  const moneda = v.meta?.moneda ?? "USD";
  const sinMedir = textoSinMedir(r.sinMedir);
  const frente = roasFrenteAlEquilibrio(r.roas, roasEquilibrio);
  const pocasVentas = consejoDeVentas({ resumen: r, roasEquilibrio, kitWhatsApp, slug });
  return (
    <section className="r3q-tarjeta" aria-labelledby="r3q-ventas">
      <h2 id="r3q-ventas" className="r3q-titulo"><Icon name="trending" size={18} /> Las ventas de las últimas semanas</h2>
      <dl className="r3q-magico">
        <div><dt>Tasa de cierre medida</dt><dd>{r.tasa?.tasa == null ? "—" : pctFraccion(r.tasa.tasa)}</dd></div>
        <div><dt>ROAS real (lo vendido ÷ la pauta) <OrigenRoas origen="ajustado" /></dt><dd>{r.roas == null ? "—" : `${coma(Math.round(r.roas * 100) / 100)}×`}</dd></div>
        {roasEquilibrio ? <div><dt>ROAS de equilibrio</dt><dd>{coma(roasEquilibrio)}×</dd></div> : null}
        <div><dt>Costo real por venta</dt><dd>{r.costoPorVenta == null ? "—" : formatoMoneda(r.costoPorVenta, moneda)}</dd></div>
      </dl>
      {frente && <p className={`notice ${frente.gana ? "notice-ok" : "notice-error"}`}>{frente.texto}</p>}
      {pocasVentas && (
        <div className="notice notice-warn r3q-pocas-ventas">
          <p><strong>{pocasVentas.titulo}.</strong> {pocasVentas.porque}</p>
          {pocasVentas.kit && <p>{pocasVentas.kit}</p>}
          <PasosConsejo pasos={pocasVentas.pasos} onIr={onIr} />
        </div>
      )}
      {r.tasa?.motivo && <p className="hint">{r.tasa.motivo}</p>}
      {r.tasa?.aviso && <p className="hint">{r.tasa.aviso}</p>}
      {sinMedir && <p className="hint">{sinMedir}</p>}
      <QueEs termino="tasaCierre" />
      <QueEs termino="roas" />
      <p className="hint"><a href="/" onClick={irANegocio}>Marca → Números del negocio</a>: las ventas de cada semana y el enlace del cliente.</p>
    </section>
  );
}

/**
 * ¿Funcionó lo que se cambió desde aquí hace una o dos semanas? (src/lib/efectoCambio.js): cada pausa y cada cambio de
 * presupuesto, con cómo iba antes y cómo va ahora. El tono va con texto («va mejor», «va peor»), no sólo con color.
 */
function EfectosDeCambios({ efectos }) {
  if (!Array.isArray(efectos) || !efectos.length) return null;
  return (
    <section className="r3q-tarjeta" aria-labelledby="r3q-efectos">
      <h2 id="r3q-efectos" className="r3q-titulo"><Icon name="undo" size={18} /> Lo que cambiaste hace una o dos semanas: ¿funcionó?</h2>
      <ul className="r3q-efectos">
        {efectos.map((e) => (
          <li key={e.clave} data-tono={e.tono}>
            <p><strong>{e.titulo}.</strong> {e.texto}</p>
            <p className="hint">{e.consejo}{e.ojo ? ` ${e.ojo}` : ""}</p>
          </li>
        ))}
      </ul>
      <p className="hint" style={{ margin: 0 }}>Compara los últimos 7 días con los 16 de antes del cambio (los días 15 a 30). Por eso conviene un cambio a la vez: así se sabe cuál funcionó.</p>
    </section>
  );
}

/** Cómo se juzga: los umbrales del Manual y las reglas, para quien quiera saberlo. */
function ComoSeJuzga({ umbrales, irAlManual }) {
  return (
    <details className="r3q-tarjeta r3q-como">
      <summary>Cómo se juzga (para quien quiera el detalle)</summary>
      <ul>
        <li><strong>El mes manda:</strong> se juzga con los últimos 30 días; 14 y 7 dicen la tendencia. Una mala semana dentro de un buen mes se vigila, no se apaga.</li>
        <li><strong>Se apaga</strong> si en el mes cada resultado cuesta mucho más que el número mágico (o más que el equilibrio), ya gastó lo bastante para saberlo y la última semana tampoco fue bien.</li>
        <li><strong>Sin número mágico</strong> no se apaga nada por costo: sólo si casi nadie de los que dan clic escribe.</li>
        <li>{TEXTO_EXIGENCIA}</li>
        {CAMPOS_UMBRALES_3Q.map((c) => <li key={c.id}><strong>{c.nombre} {coma(umbrales?.[c.id])} {c.unidad}</strong> — {c.ayuda}</li>)}
      </ul>
      <p className="hint">
        Un conjunto dentro del número mágico no se toca, aunque uno de sus anuncios se vea peor (Meta reparte el presupuesto y
        se juzga el total). Lo que está aprendiendo, o se cambió hace poco, espera. Los umbrales se cambian en{" "}
        <a href="/ajustes" onClick={irAlManual}>Ajustes → Cómo trabajamos → Manual de campañas</a>.
      </p>
    </details>
  );
}

/**
 * Va en la página (Resultados → Anuncios) y en el diálogo del diagnóstico de Anuncios → Campañas.
 * @param onIr      antes de navegar a otra pantalla (el diálogo se cierra)
 * @param onCambio  tras apagar o subir un presupuesto (Anuncios relee sus campañas)
 */
export default function Revision3Q({ client, esAdmin = false, soloLectura = false, onIr = null, onCambio = null }) {
  const clientId = client?.dbId || client?.id;
  const raiz = useRef(null);
  const [d, setD] = useState(null);
  const [fallo, setFallo] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [conIA, setConIA] = useState(false);
  const [ventas, setVentas] = useState(null);
  const [trabajando, setTrabajando] = useState("");
  const [hechos, setHechos] = useState({});
  const [confirmar, setConfirmar] = useState(null);
  const [aviso, setAviso] = useState("");
  const [destino, setDestino] = useState(null);
  const [pausar, setPausar] = useState(null);

  const leer = useCallback(async ({ ia = false } = {}) => {
    setCargando(true);
    setFallo(null);
    try {
      setD(await revisionCampanas(clientId, { conIA: ia }));
      // La lectura puso al día qué está en pauta (el panel de cada publicación lo relee).
      olvidarEnPauta(clientId);
      setHechos({});
      if (ia) window.dispatchEvent(new Event("ia:gasto"));
    } catch (e) {
      setFallo({ texto: e.message, estado: e.estado });
    }
    setCargando(false);
  }, [clientId]);

  // Se lee al abrir y con «Volver a leer», no con cada aviso del espacio: cada lectura son doce llamadas a Meta.
  useEffect(() => { void leer(); }, [leer]);
  useEffect(() => {
    let vivo = true;
    ventasDelCliente(clientId).then((v) => vivo && setVentas(v)).catch(() => vivo && setVentas(null));
    return () => { vivo = false; };
  }, [clientId]);

  // La dirección del cliente (en Resultados ya va en la barra; desde Anuncios, su id en crudo también resuelve).
  const slug = analizarRuta().cliente || clientId;
  const ir = (ruta) => { onIr?.(); navegar(ruta); };
  const irANegocio = (e) => { e?.preventDefault?.(); ir(construirRuta({ cliente: slug, pestana: "marca", seccion: "negocio" })); };
  const irAlManual = (e) => { e?.preventDefault?.(); ir("/ajustes"); };
  // Por su id en crudo (también resuelve): App abre la publicación con `?publicacion=`.
  const abrirPublicacion = ({ calendarId, postId }) => ir(`/cliente/${encodeURIComponent(slug)}/${encodeURIComponent(calendarId)}?publicacion=${encodeURIComponent(postId)}`);
  const devolverFoco = () => raiz.current?.focus({ preventScroll: true });

  const apagar = async (x) => {
    setTrabajando(x.id);
    try {
      await api.pausarObjeto(clientId, x.id);
      setHechos((h) => ({ ...h, [x.id]: "En pausa" }));
      setAviso(`«${x.nombre}» quedó en pausa.`);
      onCambio?.();
      devolverFoco();
    } catch (e) { setFallo({ texto: e.message }); }
    setTrabajando("");
  };
  // «Revisar la página / el WhatsApp»: con el recorrido de su campaña si quien lo pide es una alerta del día a día.
  const abrirDestino = (destinoPedido, nombre = "", alerta = null) => {
    const campana = alerta?.campanaId ? d?.campanas?.find((c) => String(c.id) === String(alerta.campanaId)) : null;
    const recorrido = destinoPedido.recorrido ?? (campana && destinoPedido.canal === "web" ? recorridoDeFila(campana) : null);
    setDestino({ destino: { ...destinoPedido, recorrido }, nombre });
  };

  const ctx = {
    moneda: d?.cuenta?.moneda ?? "USD", esAdmin, soloLectura, trabajando, hechos, confirmar, etapas: d?.etapas ?? [], abrirPublicacion,
    // Lo que necesitan los consejos (lib/consejos3q.js): a dónde ir y lo que la revisión ya sabe del cliente.
    slug, cuenta: d?.cuenta?.externoId ?? "", hoy: d?.hoy ?? "", negocio: d?.negocio ?? null, ir, onDestino: abrirDestino,
    // Apagar es al momento, salvo el ÚNICO anuncio de su conjunto: eso lo deja sin nada que mostrar, y se pregunta.
    onApagar: async (x, campana = null, nivel = "") => {
      const conjunto = nivel === "anuncio" ? unicoEnLaRevision(campana, x, Object.keys(hechos)) : null;
      if (conjunto) { setPausar({ fila: x, conjunto }); return; }
      await apagar(x);
    },
    // Sin confirmar, el servidor dice qué va a cambiar; con «Sí», lo cambia.
    onSubir: async (x, confirmado = false) => {
      setTrabajando(x.id);
      try {
        const r = await api.presupuestoConjunto(clientId, x.id, x.veredicto.sugerencia.diarioNuevo, confirmado);
        setHechos((h) => ({ ...h, [x.id]: r.resumen }));
        setConfirmar(null);
        setAviso(`«${x.nombre}»: ${r.resumen}.`);
        onCambio?.();
        devolverFoco();
      } catch (e) {
        if (e.estado === 409 && e.datos?.confirmar) setConfirmar({ id: x.id, resumen: e.datos.confirmar.resumen });
        else setFallo({ texto: e.message });
      }
      setTrabajando("");
    },
    onNoSubir: () => { setConfirmar(null); devolverFoco(); },
    onEtapa: async (c, etapa) => {
      setTrabajando(`etapa-${c.id}`);
      try {
        await guardarEtapaCampana(clientId, c.id, etapa);
        setAviso(etapa ? `«${c.nombre}» queda en ${d.etapas.find((e) => e.id === etapa)?.nombre ?? etapa}. Recalculando…` : `«${c.nombre}» queda sin etapa. Recalculando…`);
        await leer();
      } catch (e) { setFallo({ texto: e.message }); }
      setTrabajando("");
    },
  };

  const sinCuenta = fallo?.estado === 409 && /cuenta publicitaria/.test(fallo.texto);

  return (
    <div ref={raiz} className="r3q" tabIndex={-1}>
      <div className="r3q-barra">
        <p className="hint" style={{ margin: 0, flex: "1 1 260px" }}>
          Lo que corre en su cuenta del Ads Manager: si cada campaña está sana, a vigilar o mala, por qué y qué hacer. La
          aplicación sólo lee; nada cambia solo.
        </p>
        <label className="r3q-ia"><input type="checkbox" checked={conIA} onChange={(e) => setConIA(e.target.checked)} /> <span>Que la IA lo explique (unos centavos)</span></label>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => leer({ ia: conIA })} disabled={cargando}>
          <Icon name="refresh" size={14} /> {cargando ? "Leyendo el Ads Manager…" : "Volver a leer"}
        </button>
      </div>

      <div role="status" aria-live="polite">
        {cargando && !d && <p className="hint">Leyendo las campañas del Ads Manager…</p>}
        {aviso && <p className="hint">{aviso}</p>}
      </div>
      {fallo && (sinCuenta ? (
        <p className="notice notice-warn">
          Este cliente no tiene cuenta publicitaria asignada: se escoge en{" "}
          <a href="/campanas" onClick={(e) => { e.preventDefault(); ir("/campanas"); }}>Anuncios → Campañas</a>.
        </p>
      ) : <p role="alert" className="notice notice-error">{fallo.texto}</p>)}

      {d && (
        <>
          {d.avisoLectura && <p className="hint">{d.avisoLectura}</p>}
          {d.avisoCreativo && <p className="hint">{d.avisoCreativo}</p>}
          {d.explicacion && <p className="r3q-explicacion">{d.explicacion}</p>}
          {d.avisoIA && <p className="hint">Sin explicación de la IA: {d.avisoIA}</p>}
          {/* Lo que hacen las campañas no coincide con la ficha: se avisa arriba; no cambia nada por sí solo. */}
          <AvisoDesajuste desajuste={d.desajuste} slug={slug} onIr={ir} />
          <Resumen d={d} />
          <AlertasDelDia d={d} slug={slug} onIr={ir} onDestino={abrirDestino} />
          {d.pixel?.aviso && <p className="hint"><Icon name="info" size={14} /> {d.pixel.aviso}</p>}
          <EfectosDeCambios efectos={d.efectos} />
          <div className="r3q-arriba">
            <NumeroMagico d={d} irANegocio={irANegocio} />
            <Ventas v={ventas} roasEquilibrio={d.numero?.roasEquilibrio} irANegocio={irANegocio} slug={slug} kitWhatsApp={d.kitWhatsApp ?? null} onIr={ir} />
          </div>
          <section aria-labelledby="r3q-campanas">
            <h2 id="r3q-campanas" className="r3q-titulo">
              <Icon name="megaphone" size={18} /> Las campañas encendidas, una por una
              {d.resumen.pendientes > 0 && <span className="r3q-pendientes">{d.resumen.pendientes} {d.resumen.pendientes === 1 ? "pide" : "piden"} cambios</span>}
            </h2>
            {!d.campanas.length ? <p className="hint">Esta cuenta no tiene campañas encendidas.</p> : (
              <ul className="r3q-campanas">
                {d.campanas.map((c) => <Campana key={c.id} c={c} ctx={ctx} />)}
              </ul>
            )}
            {d.recortado && <p className="hint">La cuenta tiene muchos anuncios: se leyeron los primeros 500 de cada nivel.</p>}
          </section>
          <ComoSeJuzga umbrales={d.umbrales} irAlManual={irAlManual} />
        </>
      )}
      {(destino || pausar) && (
        <Suspense fallback={null}>
          {destino && (
            <RevisarDestino
              destino={destino.destino}
              nombre={destino.nombre}
              datos={{ slug, cuenta: d?.cuenta?.externoId ?? "", pixel: saludDelPixel(d?.alertasDia), pixelId: d?.pixel?.enUso?.[0] ?? d?.pixel?.pixeles?.[0]?.id ?? "", kitWhatsApp: d?.kitWhatsApp ?? null }}
              onIr={ir}
              onClose={() => setDestino(null)}
            />
          )}
          {pausar && (
            <DialogoPausar anuncio={pausar.fila} conjunto={pausar.conjunto} trabajando={trabajando === pausar.fila.id}
              onConfirmar={async () => { await apagar(pausar.fila); setPausar(null); }} onClose={() => setPausar(null)} />
          )}
        </Suspense>
      )}
      {/* Lo orgánico que rindió y no se ha pautado: no necesita cuenta publicitaria (sólo D1). */}
      {(d || fallo) && (
        <Suspense fallback={null}>
          <ParaPautar client={client} soloLectura={soloLectura} onAbrir={abrirPublicacion} />
        </Suspense>
      )}
    </div>
  );
}
