import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../Icon";
import FormularioMeta from "./FormularioMeta";
import { EditorAnuncio, ListaDeRevision, VistaPrevia } from "./EditorAnuncio";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { useMediosDelAnuncio } from "../../hooks/useMediosDelAnuncio";
import * as api from "../../lib/anunciosApi";
import { anuncioVacio } from "../../lib/anuncios";
import { revisionDelAnuncio, clienteDeLaCuenta, cuentaDelEnlace } from "../../lib/anuncioEnConjunto";
import { cuentasDe } from "../../lib/cuentasAnuncios";
import { ponerCuentaActiva } from "../../lib/cuentaActiva";
import "./AgregarAnuncio.css";

// ============================================================
// Agregar un anuncio a un conjunto que ya corre, o reemplazar uno viejo (lazy; lo abre el panel de una fila del árbol)
//
//   1. La pieza, el texto y el enlace (lo demás, en «Más opciones»), con el mismo editor del asistente de campañas.
//   2. La revisión antes de publicar, en luces, sólo de ese anuncio. Lo que depende de Meta o de abrir el enlace lo
//      pregunta el servidor al abrir y otra vez antes de crear.
//   3. «Crear en pausa» → el resumen que manda el SERVIDOR (su 409 sin `confirmado`) → confirmar.
//
// Nace en pausa: no gasta. «Crear y encender» sólo lo ve quien puede lanzar, y pide escribir ACTIVAR; el servidor
// vuelve a exigir el permiso y `confirmado` por su cuenta. Al reemplazar, el viejo queda en pausa (no se borra) y sólo
// cuando el nuevo ya existe; si eso falla, el aviso final lo dice.
//
// `clientId` puede faltar (el panel no siempre lo sabe): entonces sale de la cuenta publicitaria de la fila (`cuenta`,
// su enlace al Ads Manager) y de las cuentas asignadas. Va en un portal: el panel que lo abre también es un diálogo y
// dos trampas de foco, una dentro de otra, se pisan.
// No se cierra al pulsar fuera: aquí se escribe, y un toque al lado no debe llevarse lo escrito (Escape y «Cancelar» sí).
//
// SIN PROBAR CONTRA META REAL (no hay cuenta publicitaria de pruebas).
// ============================================================

const ESPERA_VIDEO_MS = 4000;
const PALABRA = "ACTIVAR";

/**
 * @param clientId    el cliente (o vacío, y se averigua con `cuenta`)
 * @param cuenta      el enlace al Ads Manager de la fila, o el id de la cuenta publicitaria (`act_…`)
 * @param conjunto    { id, nombre, campana } — el conjunto donde se crea y el nombre de su campaña
 * @param reemplazaA  { id, nombre } — el anuncio de ese conjunto que queda en pausa (opcional)
 * @param onHecho     (resultado) al crear: { id, nombre, estado, reemplazo, aviso }
 */
export default function AgregarAnuncio({ clientId = "", cuenta = "", conjunto, reemplazaA = null, nombreCliente = "", onCerrar, onHecho }) {
  const ids = useId();
  const [cliente, setCliente] = useState(clientId || "");
  const [a, setA] = useState(() => ({ ...anuncioVacio(), boton: "LEARN_MORE" }));
  const [revisados, setRevisados] = useState([]);
  const [datos, setDatos] = useState(null);
  const [falloCarga, setFalloCarga] = useState("");
  const [revisando, setRevisando] = useState(false);
  const [falloRevision, setFalloRevision] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [escrito, setEscrito] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [fallo, setFallo] = useState("");
  const [hecho, setHecho] = useState(null);
  const ref = useDialogA11y(() => { if (!trabajando) onCerrar(); });
  const medios = useMediosDelAnuncio(cliente);
  // Lo último escrito, para las llamadas que salen de un botón o de un efecto sin volver a montarlos en cada tecla.
  const vivo = useRef({ a, revisados });
  vivo.current = { a, revisados };
  const leido = useRef(false);

  // De qué cliente es la fila, si no vino: el de la cuenta publicitaria de su enlace.
  useEffect(() => {
    if (cliente) return undefined;
    let sigue = true;
    api.estadoAnuncios()
      .then((e) => {
        if (!sigue) return;
        const id = clienteDeLaCuenta(e?.cuentas, cuenta);
        if (id) {
          // Con varias cuentas (0111), la de ESE conjunto, no la primera del cliente.
          if (cuentasDe(e?.cuentas, id).length > 1) ponerCuentaActiva(id, String(cuenta).startsWith("act_") ? String(cuenta) : cuentaDelEnlace(cuenta));
          setCliente(id);
        }
        else setFalloCarga("No se pudo saber de qué cliente es este conjunto. Ábrelo desde la pestaña Anuncios del cliente.");
      })
      .catch((e) => sigue && setFalloCarga(e.message));
    return () => { sigue = false; };
  }, [cliente, cuenta]);

  /** Pregunta al servidor: el conjunto (a dónde lleva), la cuenta y si el enlace abre. Devuelve lo leído, o null. */
  const revisar = useCallback(async () => {
    if (!cliente) return null;
    setRevisando(true);
    setFalloRevision("");
    try {
      const r = await api.agregarAnuncio(cliente, conjunto.id, { anuncio: vivo.current.a, revisados: vivo.current.revisados, soloRevisar: true });
      leido.current = true;
      setDatos(r);
      setRevisando(false);
      return r;
    } catch (e) {
      // Sin haber leído nunca el conjunto no hay nada que editar: el motivo va arriba, solo.
      if (leido.current) setFalloRevision(e.message); else setFalloCarga(e.message);
      setRevisando(false);
      return null;
    }
  }, [cliente, conjunto.id]);

  useEffect(() => { revisar(); }, [revisar]);

  // El video lo procesa Meta: se pregunta cada pocos segundos hasta que esté listo.
  const videoPendiente = a.formato !== "carrusel" && a.medio?.tipo === "video" && a.medio.videoId && !a.medio.listo ? a.medio.videoId : "";
  useEffect(() => {
    if (!videoPendiente || !cliente) return undefined;
    let sigue = true;
    const t = setInterval(async () => {
      try {
        const v = await api.estadoVideo(cliente, videoPendiente);
        if (!sigue || !(v.fallo || v.listo)) return;
        setA((x) => (x.medio?.videoId !== videoPendiente ? x : { ...x, medio: v.fallo ? null : { ...x.medio, listo: true, miniatura: v.miniatura } }));
        if (v.fallo) setFallo("Meta no pudo procesar el video. Prueba con otro (MP4, H.264).");
      } catch (e) { if (sigue) setFallo(e.message); }
    }, ESPERA_VIDEO_MS);
    return () => { sigue = false; clearInterval(t); };
  }, [videoPendiente, cliente]);

  const contexto = datos?.contexto ?? null;
  const destino = contexto?.destino ?? "web";
  const revision = useMemo(
    () => (contexto ? revisionDelAnuncio({ anuncio: a, contexto, revisados, moneda: contexto.moneda, hoy: datos.hoy, hechos: datos.hechos ?? {} }) : null),
    [a, contexto, revisados, datos],
  );
  const ponerA = (cambios) => { setFallo(""); setA((x) => ({ ...x, ...(typeof cambios === "function" ? cambios(x) : cambios) })); };
  const aceptar = (id, si) => setRevisados((r) => (si ? [...new Set([...r, id])] : r.filter((x) => x !== id)));
  const ocupado = trabajando || revisando || medios.subiendo;
  const palabraVale = escrito.trim().toUpperCase() === PALABRA;

  /** «Crear en pausa» / «Crear y encender»: revisa de nuevo en el servidor y pide el resumen (no crea nada todavía). */
  const pedirResumen = async (encender) => {
    setFallo("");
    setTrabajando(true);
    const r = await revisar();
    if (!r) { setTrabajando(false); setFallo("No se pudo revisar el anuncio. Vuelve a intentarlo."); return; }
    if (!r.revision?.puedeSubir) { setTrabajando(false); setFallo("La revisión tiene algo en rojo: corrígelo arriba antes de crear."); return; }
    try {
      // Sin `confirmado` el servidor no crea: contesta 409 con lo que se va a crear.
      await api.agregarAnuncio(cliente, conjunto.id, { anuncio: a, revisados, reemplazaA: reemplazaA?.id ?? "", encender });
      setFallo("El servidor no pidió confirmar. No se creó nada: vuelve a intentarlo.");
    } catch (e) {
      if (e.estado === 409 && e.datos?.confirmar) { setEscrito(""); setConfirmar(e.datos.confirmar); } else setFallo(e.message);
    }
    setTrabajando(false);
  };

  const crear = async (e) => {
    e.preventDefault();
    if (confirmar.encender && !palabraVale) return;
    setFallo("");
    setTrabajando(true);
    try {
      const r = await api.agregarAnuncio(cliente, conjunto.id, { anuncio: a, revisados, reemplazaA: reemplazaA?.id ?? "", encender: confirmar.encender, confirmado: true });
      setHecho(r);
      onHecho?.(r);
    } catch (err) {
      setFallo(err.message);
    }
    setTrabajando(false);
  };

  const titulo = reemplazaA ? `Reemplazar «${reemplazaA.nombre || "este anuncio"}» por uno nuevo` : `Agregar un anuncio a «${conjunto.nombre}»`;
  const nombrePorDefecto = reemplazaA?.nombre ? `${reemplazaA.nombre} · nuevo` : "Anuncio nuevo";

  return createPortal(
    <div className="overlay overlay-sheet">
      <div ref={ref} className="sheet agr" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} tabIndex={-1}>
        <div className="sheet-header">
          <div style={{ minWidth: 0 }}>
            <h2 id={`${ids}-t`} className="agr-titulo">{titulo}</h2>
            <p className="hint agr-sub">
              Conjunto «{contexto?.conjunto.nombre ?? conjunto.nombre}»{(contexto?.campana.nombre ?? conjunto.campana) ? ` de la campaña «${contexto?.campana.nombre ?? conjunto.campana}»` : ""}
              {contexto ? ` · lleva a ${{ whatsapp: "WhatsApp", formulario: "un formulario de Meta", local: "tu local" }[destino] ?? "un enlace"}` : ""}
            </p>
          </div>
          <button type="button" className="btn-icon" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar"><Icon name="close" /></button>
        </div>

        {hecho ? (
          <>
            <div className="sheet-body agr-cuerpo">
              <p className="notice notice-ok" role="status"><Icon name="checkCircle" size={16} /> {hecho.aviso}</p>
              {hecho.reemplazo && !hecho.reemplazo.pausado && (
                <p className="notice notice-warn" role="alert">
                  «{hecho.reemplazo.nombre || "El anuncio viejo"}» sigue como estaba. Si ya no lo quieres, páusalo tú con su interruptor.
                </p>
              )}
              <p className="hint">Vuelve a cargar las campañas para verlo en el árbol. Para encenderlo, usa su interruptor.</p>
            </div>
            <div className="sheet-footer agr-pie">
              <button type="button" className="btn btn-primary" onClick={onCerrar}>Listo</button>
            </div>
          </>
        ) : confirmar ? (
          <form className="agr-form" onSubmit={crear}>
            <div className="sheet-body agr-cuerpo">
              <p className="agr-resumen"><strong>{confirmar.resumen}</strong></p>
              {confirmar.encender && (
                <div className="field">
                  <label className="label" htmlFor={`${ids}-c`}>Encender gasta dinero del cliente. Escribe {PALABRA} para confirmar</label>
                  <input id={`${ids}-c`} className="input" value={escrito} onChange={(e) => setEscrito(e.target.value)} autoComplete="off" autoCapitalize="characters" />
                </div>
              )}
              {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
            </div>
            <div className="sheet-footer agr-pie">
              <button type="button" className="btn btn-secondary" onClick={() => { setConfirmar(null); setFallo(""); }} disabled={trabajando}>Volver</button>
              <button type="submit" className="btn btn-primary" disabled={trabajando || (confirmar.encender && !palabraVale)}>
                <Icon name={confirmar.encender ? "play" : "check"} size={16} />{" "}
                {trabajando ? "Creando…" : confirmar.encender ? "Crear y encender" : "Sí, crear en pausa"}
              </button>
            </div>
          </form>
        ) : falloCarga ? (
          <>
            <div className="sheet-body agr-cuerpo"><p role="alert" className="notice notice-error">{falloCarga}</p></div>
            <div className="sheet-footer agr-pie"><button type="button" className="btn btn-secondary" onClick={onCerrar}>Cerrar</button></div>
          </>
        ) : !contexto ? (
          <div className="sheet-body agr-cuerpo"><p className="hint" role="status">Leyendo el conjunto…</p></div>
        ) : (
          <>
            <div className="sheet-body agr-cuerpo">
              <p className="hint agr-nota">
                {reemplazaA
                  ? `Primero se crea el nuevo, en pausa. «${reemplazaA.nombre || "El anuncio viejo"}» queda en pausa (no se borra) sólo cuando el nuevo ya existe.`
                  : "El anuncio nace en pausa: no gasta hasta que lo enciendas."}
                {contexto.gasto ? ` El conjunto ya tiene su presupuesto (${contexto.gasto}): no cambia.` : ""}
              </p>
              <div className="agr-dos">
                <div className="agr-editor">
                  {destino === "formulario" && <FormularioMeta clientId={cliente} valor={a.formularioId} onEscoger={(f) => ponerA({ formularioId: f.id })} />}
                  <EditorAnuncio a={a} i={0} ids={ids} destino={destino} lista={medios.lista} subir={medios.subir} subiendo={medios.subiendo}
                    ponerA={ponerA} fuente={medios.fuente} onFuente={medios.setFuente} plegado nombrePorDefecto={nombrePorDefecto} />
                  {medios.fallo && <p className="hint" role="alert">{medios.fallo}</p>}
                </div>
                <VistaPrevia a={a} cliente={nombreCliente || "Tu página"} destino={destino} />
              </div>
              <ListaDeRevision revision={revision} revisando={revisando} fallo={falloRevision} onAceptar={aceptar} onRevisar={revisar} />
              {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
            </div>
            <div className="sheet-footer agr-pie">
              <button type="button" className="btn btn-secondary" onClick={onCerrar} disabled={trabajando}>Cancelar</button>
              {datos.puedeEncender && (
                <button type="button" className="btn btn-secondary" onClick={() => pedirResumen(true)} disabled={ocupado || !revision.puedeSubir || Boolean(videoPendiente)}>
                  <Icon name="play" size={16} /> Crear y encender…
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => pedirResumen(false)} disabled={ocupado || !revision.puedeSubir || Boolean(videoPendiente)}>
                <Icon name="plus" size={16} /> {trabajando ? "Revisando…" : "Crear en pausa"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
