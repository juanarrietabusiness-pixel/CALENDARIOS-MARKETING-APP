import "./Revision3Q.css";
import "./ArbolCampanas.css";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../Icon";
import { Interruptor } from "../Interruptor";
import Semaforo from "./Semaforo";
import AvisoDesajuste from "./AvisoDesajuste";
import * as api from "../../lib/anunciosApi";
import { revisionCampanas } from "../../lib/revision3qApi";
import { olvidarEnPauta } from "../../lib/enPautaApi";
import { formatoMoneda } from "../../lib/anuncios";
import { numeroCorto } from "../../lib/resultados";
import { fechaEnZona, sumarDias } from "../../lib/agenda";
import { navegar } from "../../lib/rutas";
import { antesDePausar } from "../../lib/consejos3q";
import {
  armarArbol, conEstados, conPiezas, piezasDeLosAnuncios, delCanal, filasVisibles, buscarEnArbol, columnaDe, tonoDelCosto,
  tonoDeMetrica, tarjetasDeArriba, canalesDelArbol, VENTANAS_ARBOL, NIVELES_ARBOL, CANALES_ARBOL, NOMBRE_CANAL_ARBOL,
} from "../../lib/arbolCampanas";
import {
  CONJUNTOS_DE_LA_CASA, conjuntoPorDefecto, compilarFormula, eleccionRecordada, recordarEleccion,
} from "../../lib/columnasAnuncios";
import { enPautaDelCliente } from "../../lib/enPautaApi";

const PanelTresQ = lazy(() => import("./PanelTresQ"));
const DialogoActivar = lazy(() => import("./DialogoActivar"));
const DialogoColumnas = lazy(() => import("./DialogoColumnas"));
const CompararAnuncios = lazy(() => import("./CompararAnuncios"));
const PlanParaCrecer = lazy(() => import("./PlanParaCrecer"));
const DialogoPausar = lazy(() => import("./DialogoPausar"));

// ============================================================
// Anuncios → Campañas de un cliente: el ÁRBOL como el Ads Manager (campaña › conjunto › anuncio) con el veredicto 3Q
// de cada fila, el interruptor de pausa y, al abrir una fila, el panel 3Q (PanelTresQ.jsx).
//
// Lee lo que ya existía: la revisión 3Q (lo encendido, con su veredicto) y la lista de campañas (también lo que está en
// pausa); al desplegar una campaña, su detalle (lo de dentro que está en pausa). La lógica es src/lib/arbolCampanas.js.
//
// El interruptor PAUSA o ENCIENDE en Meta al momento. Pausar lo hace quien puede escribir; encender gasta, así que lo
// hace el administrador y pasa por el diálogo con el presupuesto a la vista (DialogoActivar, el 409 del servidor).
// La única pausa que pregunta: la del ÚNICO anuncio encendido de un conjunto, que lo deja sin nada que mostrar
// (lib/consejos3q.js `antesDePausar`, con lo que el árbol ya tiene cargado; DialogoPausar.jsx).
// Nada se lee de nuevo con cada aviso del espacio: cada lectura son unas quince llamadas a Meta.
//
// La otra vista, «Comparar anuncios» (CompararAnuncios.jsx), es el mismo árbol aplanado: todos los anuncios encendidos en
// una tabla, con dónde pierde cada uno. No lee nada más, y abrir una fila abre el mismo panel 3Q.
// ============================================================

const coma = (n) => String(n).replace(".", ",");

/** El rango de la lista de campañas para una ventana: 7 y 30 son presets de Meta; 14, por fechas (las de Panamá). */
function rangoDeVentana(ventana) {
  if (ventana === 14) {
    const hoy = fechaEnZona();
    return { rango: 30, fechas: { desde: sumarDias(hoy, -14), hasta: sumarDias(hoy, -1) } };
  }
  return { rango: ventana, fechas: {} };
}

/** Las dos vistas de la pestaña: el árbol del Ads Manager y los anuncios encendidos en una tabla plana. */
const VISTAS = [["arbol", "Árbol"], ["comparar", "Comparar anuncios"]];

/** El valor de una celda, con su formato. */
function Celda({ col, fila, ventana, moneda }) {
  const v = col.valor(fila, ventana);
  if (col.unidad === "chip") return <Semaforo s={{ texto: v.texto, tono: v.tono }} />;
  if (v == null || v === "") return <span className="arbol-vacio">—</span>;
  if (col.unidad === "texto") return <span>{v}</span>;
  // Una métrica propia: con sus decimales y, si tiene aviso, el tono frente a su umbral.
  if (col.propia) {
    const tono = tonoDeMetrica(col, v) || undefined;
    const n = Number(v).toFixed(col.decimales ?? 2).replace(".", ",");
    return <span className="arbol-numero" data-tono={tono}>{col.unidad === "dinero" ? formatoMoneda(v, moneda) : col.unidad === "%" ? `${n} %` : n}</span>;
  }
  if (col.unidad === "segundos") return <span className="arbol-numero">{coma(v)} s</span>;
  if (col.unidad === "dinero") {
    const ref = col.frenteAlNumero && fila.nivel === "campana" ? fila.referencia?.ref : null;
    return (
      <span className="arbol-numero" data-tono={col.frenteAlNumero ? tonoDelCosto(fila, ventana) || undefined : undefined}>
        {formatoMoneda(v, moneda)}
        {ref > 0 && <span className="arbol-sub">mágico {formatoMoneda(ref, moneda)}</span>}
      </span>
    );
  }
  if (col.unidad === "presupuesto") {
    return <span className="arbol-numero">{formatoMoneda(v, moneda)}{fila.presupuestoDiario != null ? "/día" : " total"}</span>;
  }
  if (col.unidad === "%") return <span className="arbol-numero">{coma(v)} %</span>;
  if (col.unidad === "veces") return <span className="arbol-numero">{coma(v)}</span>;
  return (
    <span className="arbol-numero">
      {numeroCorto(v)}
      {col.conNombre && fila.nivel === "campana" && fila.nombreResultado && <span className="arbol-sub">{fila.nombreResultado}</span>}
    </span>
  );
}

/** La línea de debajo del nombre: qué es y lo que importa de su nivel. */
function subtitulo(fila, moneda, nConjuntos) {
  if (fila.nivel === "campana") {
    const partes = ["Campaña"];
    if (fila.canal) partes.push(NOMBRE_CANAL_ARBOL[fila.canal] ?? fila.canal);
    if (fila.presupuestoDiario == null && fila.presupuestoTotal == null && nConjuntos) partes.push(`presupuesto por conjunto · ${nConjuntos} ${nConjuntos === 1 ? "conjunto" : "conjuntos"}`);
    if (fila.desdeApp) partes.push("creada desde la app");
    return partes.join(" · ");
  }
  if (fila.nivel === "conjunto") {
    const partes = ["Conjunto"];
    if (fila.presupuestoDiario != null) partes.push(`${formatoMoneda(fila.presupuestoDiario, moneda)}/día`);
    if (fila.aprendizaje === "LEARNING") partes.push("aprendiendo");
    else if (fila.aprendizaje === "SUCCESS") partes.push("fuera del aprendizaje");
    else if (fila.aprendizaje === "FAIL") partes.push("aprendizaje limitado");
    return partes.join(" · ");
  }
  return fila.titulo && fila.titulo !== fila.nombre ? `Anuncio · ${fila.titulo}` : "Anuncio";
}

/**
 * @param client   el cliente (con `id` o `dbId`); `slug`, su dirección
 * @param yo       la sesión: `rol`, `soloLectura`
 * @param onIrACuenta  sin cuenta asignada, lleva a escogerla
 * @param onAgregarAnuncio  (fila, { campana, conjunto }) → abre «Agregar un anuncio a este conjunto» (opcional: sin él,
 *                          el consejo de renovar no pinta ese botón)
 */
export default function ArbolCampanas({ client, slug: slugCliente = "", yo = {}, onIrACuenta = null, onAgregarAnuncio = null }) {
  const clientId = client?.dbId || client?.id;
  // Encender y cambiar presupuesto: el administrador y quien él dejó lanzar en Equipo (el servidor lo vuelve a mirar).
  const puedeLanzar = yo?.rol === "admin" || Boolean(yo?.puedeLanzar);
  const soloLectura = Boolean(yo?.soloLectura);
  const [revision, setRevision] = useState(null);
  const [lista, setLista] = useState(null);
  const [detalles, setDetalles] = useState({});
  const [estados, setEstados] = useState({});
  const [abiertas, setAbiertas] = useState(() => new Set());
  const [ventana, setVentana] = useState(30);
  const [vista, setVista] = useState("arbol");
  const [canal, setCanal] = useState("");
  const [abierta, setAbierta] = useState("");
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState(null);
  const [aviso, setAviso] = useState("");
  const [trabajando, setTrabajando] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [pausar, setPausar] = useState(null);
  const [subir, setSubir] = useState(null);
  // Las columnas: lo escogido (recordado en este navegador), lo guardado por la agencia y la pieza de cada anuncio.
  const [eleccion, setEleccion] = useState(() => eleccionRecordada());
  const [guardadas, setGuardadas] = useState({ conjuntos: [], metricas: [] });
  const [verColumnas, setVerColumnas] = useState(false);
  const [piezas, setPiezas] = useState(null);

  const leerColumnas = useCallback(async () => {
    try { setGuardadas(await api.columnasGuardadas()); } catch { /* sin lo guardado, los de la casa siguen */ }
  }, []);
  useEffect(() => { void leerColumnas(); }, [leerColumnas]);

  const leer = useCallback(async () => {
    setCargando(true);
    setFallo(null);
    setDetalles({});
    setEstados({});
    const { rango, fechas } = rangoDeVentana(ventana);
    const [r, l] = await Promise.allSettled([revisionCampanas(clientId), api.campanas(clientId, rango, fechas)]);
    if (r.status === "fulfilled") {
      setRevision(r.value);
      olvidarEnPauta(clientId);
    } else setRevision(null);
    if (l.status === "fulfilled") setLista(l.value);
    else setLista(null);
    const error = r.status === "rejected" ? r.reason : l.status === "rejected" ? l.reason : null;
    if (error) setFallo({ texto: error.message, estado: error.estado });
    setCargando(false);
  }, [clientId, ventana]);

  // La revisión trae 30, 14 y 7 días a la vez: cambiar de ventana sólo vuelve a pedir la lista (lo que está en pausa).
  useEffect(() => { void leer(); }, [leer]);

  const arbol = useMemo(() => conPiezas(conEstados(armarArbol({
    revision, lista, detalles, cuenta: revision?.cuenta?.externoId ?? lista?.cuenta?.externoId ?? "", destino: revision?.q1Canales ? "ambos" : "",
  }), estados), piezas ?? {}), [revision, lista, detalles, estados, piezas]);
  const visibles = useMemo(() => delCanal(arbol, canal), [arbol, canal]);
  const filas = useMemo(() => filasVisibles(visibles, abiertas), [visibles, abiertas]);
  // Lo escogido o, sin escoger nada, el 3Q del canal. Una métrica propia que ya no existe se cae de la tabla.
  const metricas = useMemo(() => (guardadas.metricas ?? []).map((m) => {
    try { return { ...m, ast: compilarFormula(m.formula).ast }; } catch { return m; }
  }), [guardadas]);
  const tasaCierre = revision?.numero?.tasaCierre ?? null;
  const conjuntos = useMemo(() => [...CONJUNTOS_DE_LA_CASA, ...(guardadas.conjuntos ?? [])], [guardadas]);
  // Los canales que hay en la tabla (WhatsApp, web, formularios): con uno solo, sus columnas; con varios y sin escoger,
  // las que valen para todas las filas (no se mezclan el % de mensajes, el ROAS y los formularios en una columna).
  const canales = useMemo(() => canalesDelArbol(arbol), [arbol]);
  const idConjunto = eleccion?.conjunto ?? conjuntoPorDefecto(canal, canales);
  const nombreConjunto = `${conjuntos.find((c) => c.id === idConjunto)?.nombre ?? "A tu gusto"}${eleccion?.columnas ? " (cambiado)" : ""}`;
  const columnas = useMemo(() => {
    const ids = eleccion?.columnas ?? conjuntos.find((c) => c.id === idConjunto)?.columnas ?? CONJUNTOS_DE_LA_CASA[0].columnas;
    return ids.map((id) => [id, columnaDe(id, { metricas, tasaCierre })]).filter(([, col]) => col);
  }, [eleccion, conjuntos, idConjunto, metricas, tasaCierre]);
  // El nivel de consciencia y el ángulo salen de la pieza de cada anuncio: se leen sólo si se ven (lo guardado, sin Meta).
  // «Comparar anuncios» también dice el ángulo de cada uno.
  const conPieza = vista === "comparar" || columnas.some(([, col]) => col.dePieza);
  useEffect(() => {
    if (!conPieza || piezas) return;
    let vivo = true;
    enPautaDelCliente(clientId).then((e) => { if (vivo) setPiezas(piezasDeLosAnuncios(e)); }).catch(() => { if (vivo) setPiezas({}); });
    return () => { vivo = false; };
  }, [conPieza, piezas, clientId]);
  const moneda = revision?.cuenta?.moneda ?? lista?.cuenta?.moneda ?? "USD";
  const variosCanales = canales.length > 1;
  const tarjetas = useMemo(() => tarjetasDeArriba(revision, (n) => formatoMoneda(n, moneda)), [revision, moneda]);
  const hallado = abierta ? buscarEnArbol(arbol, abierta) : null;
  const sinCuenta = fallo?.estado === 409 && /cuenta publicitaria/i.test(fallo.texto);

  const alternar = async (fila) => {
    const nuevas = new Set(abiertas);
    if (nuevas.has(fila.id)) nuevas.delete(fila.id);
    else nuevas.add(fila.id);
    setAbiertas(nuevas);
    // Lo que está en pausa dentro de la campaña no lo trae la revisión: su detalle, una vez.
    if (fila.nivel === "campana" && nuevas.has(fila.id) && !detalles[fila.id]) {
      const { rango, fechas } = rangoDeVentana(ventana);
      try {
        const d = await api.detalleCampana(clientId, fila.id, rango, fechas);
        setDetalles((x) => ({ ...x, [fila.id]: d }));
      } catch (e) { setAviso(`No se pudo leer lo de dentro de «${fila.nombre}»: ${e.message}`); }
    }
  };

  const ponerEstado = (id, status) => setEstados((x) => ({ ...x, [id]: status }));

  // El interruptor: pausar al momento; encender, con el gasto a la vista (sin `confirmado` el servidor contesta 409).
  // Antes de pausar el único anuncio encendido de su conjunto se pregunta (`seguro`: ya se dijo que sí).
  const onInterruptor = async (fila, encender, seguro = false) => {
    if (!encender && !seguro) {
      const conjunto = antesDePausar(buscarEnArbol(arbol, fila.id) ?? {});
      if (conjunto) { setPausar({ fila, conjunto }); return; }
    }
    setTrabajando(fila.id);
    setFallo(null);
    try {
      if (!encender) {
        if (fila.nivel === "campana") await api.pausarCampana(clientId, fila.id);
        else await api.pausarObjeto(clientId, fila.id);
        ponerEstado(fila.id, "PAUSED");
        setAviso(`«${fila.nombre}» quedó en pausa en Meta.`);
      } else if (fila.nivel === "campana") {
        await api.activarCampana(clientId, fila.id, false);
        ponerEstado(fila.id, "ACTIVE");
      } else {
        await api.activarObjeto(clientId, fila.id, fila.nivel, false);
        ponerEstado(fila.id, "ACTIVE");
      }
    } catch (e) {
      if (e.estado === 409 && e.datos?.confirmar) setConfirmar({ ...e.datos.confirmar, fila });
      else setFallo({ texto: e.message, estado: e.estado });
    }
    setTrabajando("");
  };
  const encenderConfirmado = async () => {
    const { fila } = confirmar;
    let juntos = 0;
    if (fila.nivel === "campana") await api.activarCampana(clientId, fila.id, true);
    else {
      const r = await api.activarObjeto(clientId, fila.id, fila.nivel, true, confirmar.anuncios ?? []);
      (r?.anuncios ?? []).forEach((id) => ponerEstado(id, "ACTIVE"));
      juntos = r?.anuncios?.length ?? 0;
    }
    ponerEstado(fila.id, "ACTIVE");
    setAviso(`«${fila.nombre}» está encendido${juntos ? ` con ${juntos === 1 ? "su anuncio" : `sus ${juntos} anuncios`}` : ""}. Meta lo revisa antes de mostrarlo si es nuevo.`);
    setConfirmar(null);
  };

  const pausarConfirmado = async () => {
    const { fila } = pausar;
    await onInterruptor(fila, false, true);
    setPausar(null);
  };

  const slug = slugCliente || clientId;
  const ctx = {
    moneda, ventana, puedeLanzar, soloLectura, trabajando, puedeEncender: puedeLanzar, onInterruptor,
    // «Agregar un anuncio» del panel: de qué cliente es y cómo volver a leer el árbol cuando se crea uno.
    clientId, onCambio: (texto) => { if (texto) setAviso(texto); void leer(); },
    // Lo que necesitan los consejos del panel (lib/consejos3q.js): a dónde ir y lo que la revisión ya sabe del cliente.
    slug, cuenta: revision?.cuenta?.externoId ?? lista?.cuenta?.externoId ?? "", hoy: revision?.hoy ?? fechaEnZona(),
    negocio: revision?.negocio ?? null, kitWhatsApp: revision?.kitWhatsApp ?? null, alertasDia: revision?.alertasDia ?? [],
    pixelId: revision?.pixel?.enUso?.[0] ?? revision?.pixel?.pixeles?.[0]?.id ?? "", ir: (ruta) => { if (ruta) navegar(ruta); },
    onAgregarAnuncio,
    confirmarSubir: subir?.id ?? "", resumenSubir: subir?.resumen ?? "", aprendizajeSubir: Boolean(subir?.aprendizaje),
    onSubir: async (fila, confirmado = false) => {
      setTrabajando(fila.id);
      try {
        const r = await api.presupuestoConjunto(clientId, fila.id, fila.veredicto.sugerencia.diarioNuevo, confirmado);
        setSubir(null);
        setAviso(`«${fila.nombre}»: ${r.resumen}.`);
      } catch (e) {
        if (e.estado === 409 && e.datos?.confirmar) setSubir({ id: fila.id, resumen: e.datos.confirmar.resumen, aprendizaje: Boolean(e.datos.confirmar.aprendizaje) });
        else setFallo({ texto: e.message });
      }
      setTrabajando("");
    },
    onNoSubir: () => setSubir(null),
  };

  return (
    <div className="arbol">
      {tarjetas.length > 0 && (
        <ul className="arbol-tarjetas" aria-label="El número mágico y el plan del mes">
          {tarjetas.map((t) => (
            <li key={t.id} className="arbol-tarjeta" data-tono={t.tono}>
              <span className="arbol-tarjeta-titulo">{t.titulo} · {t.etiqueta}</span>
              <strong className="arbol-tarjeta-valor">{t.valor}</strong>
              {t.detalle && <span className="arbol-tarjeta-detalle">{t.detalle}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="arbol-barra">
        <div className="segmented arbol-vistas" role="group" aria-label="Cómo ver los anuncios">
          {VISTAS.map(([id, nombre]) => (
            <button key={id} type="button" className={`segmented-btn ${vista === id ? "active" : ""}`} aria-pressed={vista === id} onClick={() => setVista(id)}>{nombre}</button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Ventana de las cifras">
          {VENTANAS_ARBOL.map((w) => (
            <button key={w} type="button" className={`segmented-btn ${ventana === w ? "active" : ""}`} aria-pressed={ventana === w} onClick={() => setVentana(w)}>{w} días</button>
          ))}
        </div>
        {variosCanales && (
          <div className="segmented" role="group" aria-label="Canal">
            {[["", "Todos"], ...CANALES_ARBOL.filter(([id]) => canales.includes(id))].map(([id, nombre]) => (
              <button key={id || "todos"} type="button" className={`segmented-btn ${canal === id ? "active" : ""}`} aria-pressed={canal === id} onClick={() => setCanal(id)}>{nombre}</button>
            ))}
          </div>
        )}
        {vista === "arbol" && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVerColumnas(true)} aria-haspopup="dialog">
            <Icon name="layers" size={14} /> Columnas: <strong>{nombreConjunto}</strong>
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void leer()} disabled={cargando}>
          <Icon name="refresh" size={14} /> {cargando ? "Leyendo el Ads Manager…" : "Volver a leer"}
        </button>
        {revision?.cuenta?.externoId && (
          <a className="btn btn-ghost btn-sm" href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${String(revision.cuenta.externoId).replace(/^act_/, "")}`} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={14} /> Abrir el Ads Manager<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        )}
      </div>

      <div role="status" aria-live="polite" className="arbol-avisos">
        {cargando && !arbol.length && <p className="hint">Leyendo las campañas del Ads Manager…</p>}
        {aviso && <p className="hint">{aviso}</p>}
      </div>
      {fallo && (sinCuenta ? (
        <div className="notice notice-warn">
          <p style={{ margin: 0 }}>Este cliente no tiene cuenta publicitaria asignada.</p>
          {onIrACuenta && <button type="button" className="btn btn-primary btn-sm" onClick={onIrACuenta}><Icon name="link" size={14} /> Escoger su cuenta</button>}
        </div>
      ) : <p role="alert" className="notice notice-error">{fallo.texto}</p>)}
      {/* Lo que hacen las campañas no coincide con la ficha (lib/desajusteFicha.js): se avisa, no se corrige nada. */}
      <AvisoDesajuste desajuste={revision?.desajuste} slug={slug} onIr={ctx.ir} />
      {revision?.resumen?.frase && <p className="arbol-frase">{revision.resumen.frase}</p>}
      {/* El plan para crecer (src/lib/planCrecer.js): los «súbele un 20 %» ordenados en el tiempo. Nada sube solo. */}
      {revision?.crecer?.resumen && (
        <Suspense fallback={null}>
          <PlanParaCrecer
            key={revision.hoy} plan={revision.crecer} clientId={clientId} moneda={moneda} hoy={revision.hoy ?? ""}
            puede={puedeLanzar && !soloLectura} soloLectura={soloLectura} onHecho={() => void leer()}
          />
        </Suspense>
      )}

      {!cargando && !fallo && arbol.length === 0 && lista && (
        <p className="hint">Esta cuenta no tiene campañas. Ármalas en «Números y plan» y móntalas en el Ads Manager.</p>
      )}

      {vista === "comparar" && arbol.length > 0 && (
        <Suspense fallback={<p className="hint">Preparando la comparación…</p>}>
          <CompararAnuncios
            arbol={arbol} mensajes={revision?.mensajes?.porAnuncio} umbrales={revision?.umbrales ?? null} ventana={ventana} canal={canal} moneda={moneda}
            cliente={client?.name ?? ""} abierta={abierta} onAbrir={setAbierta}
          />
        </Suspense>
      )}

      {vista === "arbol" && filas.length > 0 && (
        <div className="arbol-marco">
          <table className="arbol-tabla">
            <caption className="sr-only">Campañas, conjuntos y anuncios de {client?.name}, con su veredicto 3Q · últimos {ventana} días</caption>
            <thead>
              <tr>
                <th scope="col" className="arbol-col-int">Activo</th>
                <th scope="col" className="arbol-col-nombre">Nombre</th>
                {columnas.map(([id, col]) => <th key={id} scope="col" title={col.corto && col.corto !== col.nombre ? col.nombre : undefined}>{col.corto ?? col.nombre}</th>)}
              </tr>
            </thead>
            <tbody>
              {filas.map(({ fila, nivel }) => {
                const hijos = fila.nivel === "campana" ? (fila.conjuntos?.length ?? 0) + (fila.sueltos?.length ?? 0) : fila.nivel === "conjunto" ? fila.anuncios?.length ?? 0 : 0;
                const desplegable = fila.nivel === "campana" || (fila.nivel === "conjunto" && hijos > 0);
                const abiertaFila = abiertas.has(fila.id);
                const bloqueado = soloLectura || (!fila.encendido && !puedeLanzar);
                return (
                  <tr key={`${fila.nivel}-${fila.id}`} data-nivel={fila.nivel} data-sangria={nivel} aria-current={abierta === fila.id ? "true" : undefined}>
                    <td className="arbol-col-int" data-titulo="Activo">
                      <Interruptor
                        encendido={fila.encendido}
                        ariaLabel={`${fila.encendido ? "Pausar" : "Encender"} ${NIVELES_ARBOL[fila.nivel].toLowerCase()} «${fila.nombre}»`}
                        disabled={bloqueado || trabajando === fila.id}
                        titulo={!fila.encendido && !puedeLanzar ? "Encender gasta dinero del cliente: lo hace quien tiene permiso para lanzar (Equipo)." : undefined}
                        onCambiar={(encender) => void onInterruptor(fila, encender)}
                      />
                    </td>
                    <th scope="row" className="arbol-col-nombre">
                      <div className="arbol-nombre">
                        {desplegable ? (
                          <button type="button" className="btn-icon arbol-desplegar" aria-expanded={abiertaFila}
                            aria-label={`${abiertaFila ? "Plegar" : "Desplegar"} «${fila.nombre}»`} onClick={() => void alternar(fila)}>
                            <Icon name={abiertaFila ? "chevronDown" : "chevronRight"} size={16} />
                          </button>
                        ) : <span className="arbol-hueco" aria-hidden="true" />}
                        {fila.miniatura && <img className="arbol-mini" src={fila.miniatura} alt="" loading="lazy" />}
                        <span className="arbol-nombre-texto">
                          <button type="button" className="arbol-abrir" onClick={() => setAbierta(fila.id)}>{fila.nombre}</button>
                          <span className="arbol-sub">{subtitulo(fila, moneda, fila.conjuntos?.length ?? 0)}</span>
                        </span>
                      </div>
                    </th>
                    {columnas.map(([id, col]) => (
                      <td key={id} data-col={id} data-titulo={col.corto ?? col.nombre}><Celda col={col} fila={fila} ventana={ventana} moneda={moneda} /></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {vista === "arbol" && filas.length > 0 && (
        <p className="hint arbol-pie">
          El interruptor pausa o enciende en Meta al momento: pausar un anuncio no reinicia el aprendizaje de su conjunto; encender
          gasta, así que se confirma con el presupuesto a la vista. Toca un nombre para ver su 3Q: si cuesta lo que debe, por qué y qué hacer.
        </p>
      )}
      {revision?.recortado && <p className="hint">La cuenta tiene muchos anuncios: se leyeron los primeros 500 de cada nivel.</p>}

      <Suspense fallback={null}>
        {hallado && <PanelTresQ key={hallado.fila.id} hallado={hallado} ctx={ctx} onCerrar={() => setAbierta("")} />}
        {verColumnas && (
          <DialogoColumnas
            eleccion={{ conjunto: idConjunto, columnas: columnas.map(([id]) => id) }}
            guardadas={guardadas}
            muestra={{ fila: arbol.find((c) => c.revisado) ?? arbol[0] ?? null, ventana, tasaCierre, moneda }}
            soloLectura={soloLectura}
            onCambio={leerColumnas}
            onAplicar={(e) => {
              // Si es tal cual un conjunto, se recuerda el conjunto (y sigue sus cambios); si no, las columnas sueltas.
              const c = conjuntos.find((x) => x.id === e.conjunto);
              const igual = c && c.columnas.length === e.columnas.length && c.columnas.every((id, i) => id === e.columnas[i]);
              const nueva = igual ? { conjunto: e.conjunto } : { conjunto: e.conjunto, columnas: e.columnas };
              setEleccion(nueva);
              recordarEleccion(nueva);
              setVerColumnas(false);
            }}
            onClose={() => setVerColumnas(false)}
          />
        )}
        {confirmar && <DialogoActivar confirmar={confirmar} onConfirmar={encenderConfirmado} onClose={() => setConfirmar(null)} />}
        {pausar && (
          <DialogoPausar anuncio={pausar.fila} conjunto={pausar.conjunto} trabajando={trabajando === pausar.fila.id}
            onConfirmar={() => void pausarConfirmado()} onClose={() => setPausar(null)} />
        )}
      </Suspense>
    </div>
  );
}
