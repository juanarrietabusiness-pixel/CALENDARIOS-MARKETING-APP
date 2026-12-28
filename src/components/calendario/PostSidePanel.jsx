import "./publicar.css";
// ============================================================
// El panel lateral de una publicación
//
// GUARDA AL DESMONTAR, NO AL PULSAR CERRAR. El fondo oscuro y la tecla
// Escape llaman a `onClose` a secas: con el guardado colgado sólo del
// botón, todo lo editado —y todo lo que acababa de generar la IA— se
// perdía sin decir nada. Los tres botones que sacan la publicación de
// su sitio (borrar, mover, banco) levantan `yaEscrito` antes de
// reescribir el calendario ellos mismos.
//
// TRES PESTAÑAS: Idea (planificar: idea, guion, descripción, aprobación,
// conversación), Pieza (el archivo: «Diseñar con el director», «Subir
// archivo», «De la galería» y «Más formas») y Publicar (qué sale y dónde,
// el texto, la vista previa real, lo de cada red, la revisión con arreglos
// y «¿Cuándo sale?»). Antes Pieza y Publicar eran UNA pestaña, «Subir», con
// unos 25 controles de IA en una columna. Es la misma publicación y el
// mismo `form`: cambiar de pestaña no guarda ni pierde nada. La última
// elegida se recuerda mientras dure la sesión, salvo que se abra pidiendo
// una («Agregar publicación» → «Subir contenido» abre Pieza; «Agregar
// idea», Idea). Lo que pedía la pestaña de antes sigue valiendo
// (`pestanaDelPanel`): «contenido» es Idea y «publicar» (la de «Subir»),
// Pieza.
//
// A LO ANCHO desde 1024 px. En 440 px, configurar la publicación tapaba
// cómo iba a quedar: ahora es una ventana grande, con la vista previa en
// su columna en Subir y, en Idea, lo que se escribe a un lado y lo que se
// habla con el cliente al otro.
//
// Una publicación recién creada que se cierra sin escribir ni subir nada
// se descarta: crearla ya no pide título, así que no debe quedar una
// vacía por cada vez que alguien abrió y se arrepintió.
// ============================================================

import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useState, useRef } from "react";
import { FORMATS, FORMAT_ICONS, STATUSES } from "../../constants";
import { ideaComoElLote, ideaParaPublicacion, rellenarConIdea } from "../../lib/ideaPublicacion";
import { llevaGuion, llevaTextoPieza, llevaCaption } from "../../lib/reglasFormato";
import { vivo } from "../../lib/vivo";
import { mediosDe } from "../../lib/publicacion";
import { publicacionVacia } from "../../lib/subir";
import { useAnchoAmplio } from "../../hooks/useAnchoAmplio";
import { pestanasDelPanel, pestanaDelPanel, pestanaPorTecla } from "../../lib/pestanasPanel";

import { cambioRealizado, cambiosDelClienteVigentes } from "../../lib/aprobacion";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { AvisoEditando } from "../Presencia";
import Icon from "../Icon";
import SelectorFecha from "../SelectorFecha";
import { ConversacionCliente, Plegable } from "./editorPublicacion";
import { TipoContenido } from "./tipoContenido";
import PestanaPublicar from "./seccionPublicar";
import { QueAprueba } from "./aprobacionCliente";
import { LoLleva, EtapaPublicacion, HiloEquipo, TareasDePublicacion, HistorialPublicacion } from "./equipoPublicacion";
import { apagada, modoNegocio, yoActual } from "../../lib/sesionActual";
import { useEquipo } from "../../hooks/useEquipo";
import { resumenCola } from "../../lib/cola";
import { loQueSigue } from "../../lib/loQueSigue";
import { OverflowMenu } from "../MenuMas";
import { CopyButton } from "./primitivas";
import { fieldHeaderStyle } from "./formato";
import { SeRepite } from "./repeticionesMes";
import { promptListo } from "../../lib/promptImagen";
import GuionUgc from "./GuionUgc";
import { TipoDeVideo, EstiloDeLaPieza } from "./ComoSeHace";
import { ReferenciasPost } from "./referenciasPost";
import { PautaPublicacion } from "./pautaPublicacion";
import { EnPautaPublicacion } from "./enPautaPublicacion";
import { vaAPauta } from "../../lib/pauta";

// El asistente DENTRO de la publicación (lib/asistentePost.js): el mismo chat, sólo para este post.
const ChatPanel = lazy(() => import("../ChatPanel"));

// «Idea» planifica; «Pieza» es el archivo; «Publicar», dónde, el texto y cuándo sale (lib/pestanasPanel.js).
let pestanaRecordada = "idea";
const NOMBRE_CAMPO = { idea: "la idea", guion: "el guion", textoPieza: "el texto de la pieza", descripcion: "la descripción", anuncio: "los textos del anuncio" };

/** Lo que en la agencia va a la vista y en un negocio, plegado. */
const Mas = ({ negocio, children }) => (negocio ? <Plegable titulo="Más opciones" icono="more">{children}</Plegable> : children);

export function PostSidePanel({ otras = null, post, day, onUpdate, onClose, onDelete, onMoveDate, onDuplicar = null, onSendToBank, onDescartar, suggestion, onAcceptSuggestion, onRejectSuggestion, client, cal, editandoOtros = {}, pulso = 0, publicacion = null, pestanaInicial = null, nueva = false }) {
  const [form, setForm] = useState({ ...post });
  const [fieldLoading, setFieldLoading] = useState({});
  const [fieldError, setFieldError] = useState("");
  const [fieldAviso, setFieldAviso] = useState("");
  const [moveDateOpen, setMoveDateOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState("");
  const [duplicando, setDuplicando] = useState(false);
  const [destinoCopia, setDestinoCopia] = useState("");
  const ids = useId();
  const panelRef = useDialogA11y(onClose);
  const ancho = useAnchoAmplio(1024);
  const miembros = useEquipo(pulso);
  const [pestana, setPestanaEstado] = useState(() => {
    const pedida = pestanaDelPanel(pestanaInicial);
    if (pedida) pestanaRecordada = pedida;
    // «Equipo y cliente» es de la agencia: un negocio que la tuviera recordada abre Idea.
    return pestanaRecordada === "equipo" && modoNegocio() ? "idea" : pestanaRecordada;
  });
  const setPestana = (p) => { pestanaRecordada = p; setPestanaEstado(p); };
  // Lo que sigue con esta pieza (lib/loQueSigue.js): el botón principal del pie en el teléfono.
  const sigue = loQueSigue(form, resumenCola(publicacion?.filas ?? [], post.id));
  // Flechas a los lados (en círculo), Inicio y Fin: el patrón de pestañas de WAI-ARIA.
  const teclaPestana = (e) => {
    const otra = pestanaPorTecla(pestana, e.key, PESTANAS);
    if (!otra) return;
    e.preventDefault();
    setPestana(otra);
    document.getElementById(`${ids}-tab-${otra}`)?.focus();
  };
  const enPublicar = pestana === "salida";
  // A lo ancho, Pieza y Publicar van en dos columnas: lo que se hace a la izquierda y «Así se va a ver» a la derecha.
  const enColumnas = ancho && (enPublicar || pestana === "pieza");
  const sf = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const cambiarVarios = (cambios) => setForm((p) => ({ ...p, ...cambios }));

  // ---- El asistente de esta publicación ----
  // Recibe un calendario en el que la publicación es la del FORMULARIO (lo que se ve, aunque no se haya guardado) y su
  // «guardar» sólo deja pasar los cambios de ella: entran en el formulario, en vivo, y se guardan como todo lo demás
  // (al cerrar el panel). Así no hay dos escrituras peleándose: si el asistente guardara el calendario por su lado, el
  // guardado del panel al cerrar lo pisaría con lo de antes.
  const [asistente, setAsistente] = useState(false);
  const [deshacer, setDeshacer] = useState(null);
  const calDelAsistente = useMemo(() => (cal
    ? { ...cal, days: (cal.days ?? []).map((d) => ({ ...d, posts: (d.posts ?? []).map((p) => (p.id === post.id ? form : p)) })) }
    : { id: "post", days: [{ date: day.date, posts: [form] }] }), [cal, form, post.id, day.date]);
  const desdeElAsistente = useCallback((_calId, nuevo) => {
    const p = (nuevo?.days ?? []).flatMap((d) => d.posts ?? []).find((x) => x.id === post.id);
    if (!p) return;
    setForm((antes) => {
      setDeshacer(antes);
      return { ...antes, ...p };
    });
  }, [post.id]);
  // Un negocio (modo negocio) ve lo que hace falta para publicar; lo del equipo y del cliente final, no; lo demás, en «Más».
  const negocio = modoNegocio();
  const PESTANAS = pestanasDelPanel(negocio);
  const f = FORMATS[form.format] || FORMATS.post;
  const isPost = form.format === "post";
  // Lo que lleva cada formato (lib/reglasFormato.js): una historia no lleva guion ni caption; un reel, texto en la pieza.
  // Un campo que el formato no lleva no se enseña, salvo que ya tenga texto (no se esconde lo escrito).
  const conTexto = (k) => Boolean(String(form[k] ?? "").trim());
  const verGuion = llevaGuion(form.format) || conTexto("guion");
  const verPieza = llevaTextoPieza(form.format) || conTexto("textoPieza");
  const verCaption = llevaCaption(form.format) || conTexto("descripcion") || conTexto("script");

  const save = () => onUpdate(day.date, form);

  // ---- Por qué se guarda al desmontar ----
  //
  // Antes sólo guardaba el botón de cerrar. El fondo oscuro y la tecla
  // Escape llamaban a `onClose` a secas, así que todo lo escrito en el
  // panel —y todo lo que acababa de generar la IA— se perdía sin decir
  // nada. Se veía como «la generación con IA no funciona»: el texto
  // llegaba bien, se pintaba en el campo, y desaparecía al cerrar.
  //
  // Guardar al desmontar cubre las tres salidas a la vez. `updatePost`
  // busca la publicación por id en todo el calendario, así que si se
  // acaba de borrar no encuentra nada y no la resucita, y si se acaba de
  // mover la actualiza ya en su fecha nueva.
  const ultimo = useRef(form);
  ultimo.current = form;
  const guardarRef = useRef(onUpdate);
  guardarRef.current = onUpdate;
  const fechaRef = useRef(day.date);
  fechaRef.current = day.date;
  // Borrar, mover y mandar al banco reescriben el calendario ellos mismos y
  // luego cierran. El guardado del desmonte llegaría con el calendario de
  // antes de esa reescritura y la desharía: devolvería la publicación
  // borrada a su día, o la traería de vuelta de la fecha nueva.
  const yaEscrito = useRef(false);
  const descartarRef = useRef(onDescartar);
  descartarRef.current = onDescartar;
  const nuevaRef = useRef(nueva);
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    const esNueva = nuevaRef.current;
    return () => {
      montado.current = false;
      if (yaEscrito.current) return;
      // Recién creada y sin nada dentro: se quita en vez de guardarse. En
      // diferido y comprobando que no se volvió a montar: en desarrollo,
      // StrictMode desmonta y monta cada efecto una vez, y sin esta
      // guarda la publicación nueva desaparecía nada más abrirse.
      if (esNueva && descartarRef.current && publicacionVacia(ultimo.current)) {
        setTimeout(() => { if (!montado.current) descartarRef.current?.(fechaRef.current, ultimo.current.id); }, 0);
        return;
      }
      guardarRef.current?.(fechaRef.current, ultimo.current);
    };
  }, []);

  // ---- «Estoy editando esta publicación» ----
  //
  // Se anuncia al abrir y se retira al cerrar, en el mismo efecto: si el
  // aviso se quedara puesto, el resto del equipo vería para siempre que
  // alguien está dentro de una publicación que nadie tiene abierta.
  //
  // No bloquea nada, y es a propósito: un bloqueo de verdad hay que
  // soltarlo bien en TODOS los caminos —cerrar la pestaña, quedarse sin
  // batería— y su forma de fallar es dejar una publicación trabada sin
  // nadie dentro. Avisar no puede atascarse.
  useEffect(() => {
    vivo.editar(cal.id, post.id, true);
    return () => vivo.editar(cal.id, post.id, false);
  }, [cal.id, post.id]);

  const otroEditando = editandoOtros[post.id] ?? null;

  const clientId = client?.dbId || client?.id;

  // Todo texto por el MOTOR de ideas del servidor (src/lib/escribirTextos.js, en diferido): la idea vacía como el
  // Estudio (modo «publicacion»: rellena lo vacío) y cada campo con su botón con todo lo ya escrito delante (modo
  // «campos»: reescribe ESE campo, nada más). Sobre lo de AHORA: se pudo seguir escribiendo mientras la IA pensaba.
  const generateField = async (field) => {
    setFieldError("");
    setFieldAviso("");
    setFieldLoading((p) => ({ ...p, [field]: true }));
    try {
      const textos = await import("../../lib/escribirTextos");
      const deUnCampo = async (base, campo) => {
        const t = await textos.textoDeUnCampo(clientId, { post: base, day, cal, campo });
        setForm((p) => ({ ...p, ...textos.aplicarCampos(p, t, { reemplazar: [campo] }).cambios }));
        return t;
      };
      if (field === "idea" && ideaComoElLote(form)) {
        // Vacía: como el Estudio (el formato, la matriz, el estudio de mercado, el catálogo y el mes). Sólo rellena.
        const idea = await ideaParaPublicacion(clientId, { post: form, day, cal });
        const { campos } = rellenarConIdea(form, idea);
        setForm((p) => ({ ...p, ...rellenarConIdea(p, idea).cambios }));
        if (campos.length > 1) setFieldAviso(`La IA escribió: ${campos.join(", ")}. Lo que ya tenía texto no se tocó.`);
      } else if (field === "guion" && form.format === "reel" && form.rostro) {
        // UGC: sin idea, primero la idea por el motor de ideas (trae también su guion para grabar); con idea, el guion
        // por tramos con tres ganchos para probar, la FÓRMULA escogida (o la que escoja la IA entre las de la agencia)
        // y la VOZ UGC de la marca: todo eso lo pone el motor. Lo escrito a mano en la idea se respeta.
        let base = form;
        if (ideaComoElLote(form)) {
          const idea = await ideaParaPublicacion(clientId, { post: form, day, cal });
          const { cambios } = rellenarConIdea(form, idea);
          base = { ...form, ...cambios };
          setForm((p) => ({ ...p, ...rellenarConIdea(p, idea).cambios }));
          if (String(base.guion ?? "").trim()) setFieldAviso("La IA escribió la idea y su guion para grabar. Revísalos.");
        }
        // Una fórmula escogida a mano manda: el guion que trajo la idea se reescribe con ella.
        if (!String(base.guion ?? "").trim() || base === form || form.formulaUgc) {
          const t = await deUnCampo(base, "guion");
          if (t.formulaUgc && !form.formulaUgc) {
            const { listarFormulas } = await import("../../lib/formulasUgcApi");
            const nombre = (await listarFormulas().catch(() => [])).find((f) => f.id === t.formulaUgc)?.nombre;
            setFieldAviso(`La IA siguió la estructura${nombre ? ` «${nombre}»` : " de la agencia"}. Revisa el guion antes de grabar.`);
          }
        }
      } else {
        await deUnCampo(form, field);
      }
    } catch (e) {
      setFieldError(negocio ? `No se pudo escribir ${NOMBRE_CAMPO[field] ?? "el texto"}. ${e.message}` : `No se pudo escribir ${NOMBRE_CAMPO[field] ?? field}: ${e.message}`);
    }
    setFieldLoading((p) => ({ ...p, [field]: false }));
  };

  // D2: UN botón que escribe lo que esté vacío (idea, guion, texto en la pieza y descripción); el de cada campo queda
  // para rehacer ese campo. Con la idea vacía, el motor ya rellena todo lo vacío de una vez.
  const vacio = (v) => !String(v ?? "").trim();
  const faltan = [
    vacio(form.idea) && "idea",
    llevaGuion(form.format) && vacio(form.guion) && "guion",
    llevaTextoPieza(form.format) && vacio(form.textoPieza) && "textoPieza",
    llevaCaption(form.format) && vacio(form.descripcion || form.script) && "descripcion",
  ].filter(Boolean);
  const escribiendoAlgo = Object.values(fieldLoading).some(Boolean);
  const escribirLoQueFalta = async () => {
    if (ideaComoElLote(form)) { await generateField("idea"); return; }
    for (const campo of faltan.filter((c) => c !== "idea")) await generateField(campo);
  };

  const AiButton = ({ field, label, accion = "Generar" }) => (
    <button
      type="button"
      className="btn-ai"
      onClick={() => generateField(field)}
      disabled={fieldLoading[field]}
      aria-label={`${accion} ${label} con IA`}
      title={`${accion} ${label} con IA`}
    >
      {fieldLoading[field] ? "Generando…" : <><Icon name="sparkles" size={14} /> IA</>}
    </button>
  );

  // Trozos de «Idea» que en la agencia van en su sitio de siempre y en un negocio, en «Más opciones» (o en ninguno).
  const masDeLaIdea = (<>
        <div className="field">
          <label className="label" htmlFor={`${ids}-titulo`}>Título <span style={{ fontWeight: 400, textTransform: "none" }}>· opcional</span></label>
          <input id={`${ids}-titulo`} className="input" value={form.title || ""} onChange={(e) => sf("title", e.target.value)} placeholder="Nombre corto de la publicación" />
        </div>

        <TipoContenido form={form} sf={sf} clienteId={client?.dbId || client?.id} />

        {/* Lo que va a pauta nace escrito como anuncio (lib/pauta.js): su etapa y sus textos de anuncio aparte. */}
        {form.format !== "live" && !apagada("anuncios") && (
          <PautaPublicacion form={form} sf={sf} clienteId={clientId} onEscribir={clientId ? () => generateField("anuncio") : null} escribiendo={Boolean(fieldLoading.anuncio)} />
        )}
        {/* Lo que CORRE en su Ads Manager (la última revisión de campañas): «En pauta · etapa · costo» (entrega 7). */}
        {form.format !== "live" && !apagada("anuncios") && <EnPautaPublicacion clienteId={clientId} calId={cal?.dbId || cal?.id} postId={post.id} />}
    </>
  );
  const queSeVe = (<>
        {/* Qué se VE en la imagen (la escena): la escribe el lote y la usan «Crear con IA» y «Producir el mes». */}
        <div className="field">
          <label className="label" htmlFor={`${ids}-escena`}>Qué se ve <span style={{ fontWeight: 400, textTransform: "none" }}>· para crear la imagen</span></label>
          <textarea id={`${ids}-escena`} className="textarea" style={{ minHeight: 60 }} maxLength={400} value={form.escena || ""}
            onChange={(e) => sf("escena", e.target.value)} placeholder="Tu producto en uso, en un lugar real, con luz natural…" />
          {/* El pedido de la imagen ya escrito (lib/promptImagen.js): «Crear la imagen aquí» y «Crear con IA» no esperan
              a «Mejorar idea». Si se cambia qué se ve o el texto, deja de valer y se vuelve a preparar al crear. */}
          {promptListo(form) && (
            <p className="hint" style={{ margin: 0 }}><Icon name="check" size={13} /> El director ya la diseñó: «Diseñar con el director» (pestaña Pieza) sale sin esperar.</p>
          )}
        </div>
    </>
  );
  const paraElCliente = (<>
        {/* Lo que abre el cliente mientras no hay contenido: un video o una imagen de ejemplo. */}
        <div className="field">
          <label className="label" htmlFor={`${ids}-referencia`}>Referencia para el cliente <span style={{ fontWeight: 400, textTransform: "none" }}>· enlace</span></label>
          <input id={`${ids}-referencia`} className="input" type="url" inputMode="url" maxLength={500} value={form.referenceLink || ""}
            onChange={(e) => sf("referenceLink", e.target.value)} placeholder="https://… (un video de TikTok, Instagram o una carpeta de Drive)" aria-describedby={`${ids}-referencia-ayuda`} />
          <p id={`${ids}-referencia-ayuda`} className="hint" style={{ margin: 0 }}>
            Mientras no haya contenido, el cliente la ve junto a la idea y el guion para entender qué va.
          </p>
        </div>
    </>
  );

  // «Equipo y cliente» (C6), sólo en la agencia: lo que antes alargaba la columna derecha de Idea.
  const equipoYCliente = negocio ? null : (
    <div className="idea-columnas" data-ancho={ancho || undefined}>
      <div className="idea-escribir">
        <LoLleva post={form} sf={sf} miembros={miembros} />
        <EtapaPublicacion
          post={form}
          sf={sf}
          estadoCola={resumenCola(publicacion?.filas ?? [], post.id)?.estado ?? null}
          // Los meses mandados antes de apuntar el envío por publicación (`enviadoAt`): con enlace, «con el cliente».
          compartido={Boolean(cal?.shareToken) && !cal?.opciones?.enviadoAt}
          revisionInterna={Boolean(client?.revisionInterna)}
        />
        <SeRepite form={form} fecha={day.date} sf={sf} idBase={ids} />
        {cal?.shareToken && <ConversacionCliente calId={cal.id} postId={post.id} pulso={pulso} />}
      </div>
      <div className="idea-lado">
        {/* La nota interna de antes se enseña arriba del hilo, sin perderla. */}
        <HiloEquipo calId={cal.dbId || cal.id} postId={post.id} pulso={pulso} miembros={miembros} notaAnterior={form.comment || ""} />
        <TareasDePublicacion calId={cal.dbId || cal.id} clientId={clientId} post={form} pulso={pulso} miembros={miembros} />
        <HistorialPublicacion calId={cal.dbId || cal.id} postId={post.id} pulso={pulso} />
      </div>
    </div>
  );

  // Las pestañas: debajo de la cabecera o, a lo ancho, dentro de ella.
  const pestanas = (
    <div className="panel-pestanas" role="tablist" aria-label="Secciones de la publicación">
      {PESTANAS.map(([k, nombre, icono]) => (
        <button
          key={k}
          id={`${ids}-tab-${k}`}
          type="button"
          role="tab"
          aria-selected={pestana === k}
          aria-controls={`${ids}-panel-${k}`}
          tabIndex={pestana === k ? 0 : -1}
          onClick={() => setPestana(k)}
          onKeyDown={teclaPestana}
        >
          <Icon name={icono} size={16} /> {!ancho && k === "equipo" ? "Equipo" : nombre}
        </button>
      ))}
    </div>
  );

  // Decir que no deja el panel abierto: se espera la respuesta antes de cerrar.
  const eliminar = async () => {
    save();
    // Levantado ANTES de borrar: borrar desmonta el panel y, si guardara al irse, la publicación volvería.
    yaEscrito.current = true;
    if (onDelete && !await onDelete(day.date, post.id)) { yaEscrito.current = false; return; }
    onClose();
  };

  return (
    <>
    <div
      ref={panelRef}
      className={`panel-right panel-publicacion${ancho ? " panel-ancho" : ""}${asistente && ancho ? " con-asistente" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${ids}-title`}
    >
      {/* La cabecera, lo más baja posible (Juan, 25-nov: «achica los botones superiores»): el título y la fecha en una
          línea y, a lo ancho, las pestañas en la MISMA fila, entre el título y los botones. Lo que se gana, para la vista
          previa y lo que se configura. */}
      <div className="panel-cabeza" data-ancho={ancho || undefined}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", minWidth: 0 }}>
          <Icon name={FORMAT_ICONS[form.format] || "formatPost"} size={18} style={{ color: f.color, flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <h2 id={`${ids}-title`} className="panel-cabeza-titulo">
              {f.label} — {day.dayName} {(day.date || "").split("-")[2]}
              <span>{day.date}</span>
            </h2>
            {otroEditando && (
              <p role="status" style={{ marginTop: 4 }}>
                <AvisoEditando persona={otroEditando} />
              </p>
            )}
          </div>
        </div>
        {ancho && pestanas}
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", flexShrink: 0 }}>
          {/* A lo ancho, en Publicar, borrar y mandar al banco viven aquí: en la barra de abajo
              le quitaban una fila entera a lo que se está configurando. */}
          {enPublicar && ancho && (
            <>
              <button type="button" className="btn btn-danger btn-sm" aria-label="Eliminar publicación" title="Eliminar publicación"
                onClick={eliminar}>
                <Icon name="trash" size={16} />
              </button>
              <button type="button" className="btn btn-secondary btn-sm" aria-label="Enviar al banco de ideas" title="Enviar al banco de ideas"
                onClick={() => { save(); yaEscrito.current = true; onSendToBank?.(form, day.date); onClose(); }}>
                <Icon name="bulb" size={16} />
              </button>
            </>
          )}
          {client && (
            <button type="button" className="btn btn-secondary btn-sm" aria-pressed={asistente} onClick={() => setAsistente((v) => !v)}
              title="El asistente, sólo para esta publicación: textos, diseño o una lámina, en vivo">
              <Icon name="sparkles" size={16} /> Asistente
            </button>
          )}
          <button className="btn-icon" onClick={() => { save(); onClose(); }} aria-label="Guardar y cerrar" title="Guardar y cerrar"><Icon name="close" /></button>
        </div>
      </div>

      {!ancho && pestanas}

      <div
        id={`${ids}-panel-${pestana}`}
        role="tabpanel"
        aria-labelledby={`${ids}-tab-${pestana}`}
        className="panel-cuerpo"
        data-columnas={enColumnas ? true : undefined}
        style={enColumnas
          // A lo ancho cada columna desplaza por su cuenta (publicar.css):
          // la vista previa, entera y a la vista; la barra, bajo la izquierda.
          ? { flex: 1, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" }
          : { flex: 1, overflowY: "auto", padding: "var(--sp-4)", paddingBottom: enPublicar ? 0 : "var(--sp-4)" }}
      >
        {fieldError && (
          <p role="alert" className="notice notice-error" style={enColumnas ? { margin: "var(--sp-3) var(--sp-4) 0" } : undefined}>{fieldError}</p>
        )}
        <div aria-live="polite">{fieldAviso && pestana === "idea" && <p role="status" className="hint" style={{ marginTop: 0 }}>{fieldAviso}</p>}</div>

        {pestana === "equipo" ? equipoYCliente : pestana !== "idea" ? (
          <PestanaPublicar
            seccion={pestana === "pieza" ? "pieza" : "publicar"}
            onIrA={setPestana}
            post={form}
            sf={sf}
            setForm={setForm}
            client={client}
            clientId={clientId}
            day={day}
            onError={setFieldError}
            cal={cal}
            publicacion={publicacion}
            enlaceAMano={`/a-mano/${encodeURIComponent(cal?.dbId || cal?.id || "")}/${encodeURIComponent(post.id)}`}
            formatoAuto={nueva && pestanaInicial === "publicar"}
            ancho={ancho}
          />
        ) : (<div className="idea-columnas" data-ancho={ancho || undefined}>
        <div className="idea-escribir">

        <fieldset className="field" style={{ border: "none" }}>
          <legend className="label">Formato</legend>
          <div style={{ display: "flex", gap: "var(--sp-2)", flexWrap: "wrap" }}>
            {Object.entries(FORMATS).filter(([k]) => !(negocio && k === "live" && form.format !== "live")).map(([k, fmt]) => (
              <button
                key={k}
                type="button"
                aria-pressed={form.format === k}
                onClick={() => sf("format", k)}
                style={{
                  padding: "var(--sp-2) var(--sp-3)",
                  borderRadius: "var(--radius-xs)",
                  border: `1px solid ${form.format === k ? fmt.color : "var(--border)"}`,
                  cursor: "pointer",
                  background: form.format === k ? fmt.color + "33" : "var(--card-alt)",
                  color: form.format === k ? fmt.color : "var(--text-muted)",
                  fontSize: "var(--fs-2xs)",
                  fontWeight: 600,
                  minHeight: "var(--tap-sm)",
                }}
              >
                <Icon name={FORMAT_ICONS[k]} size={16} /> {fmt.label}
              </button>
            ))}
          </div>
          {/* Quién hace el video. «Lo grabo yo» es el UGC de siempre (`rostro`): la IA escribe el guion para grabar. */}
          {form.format === "reel" && <TipoDeVideo form={form} onCambio={cambiarVarios} />}
        </fieldset>
        <EstiloDeLaPieza form={form} client={client} onCambio={cambiarVarios} />

        {!negocio && masDeLaIdea}

        {faltan.length > 0 && !yoActual()?.soloLectura && (
          <button type="button" className="btn btn-secondary escribir-falta" onClick={escribirLoQueFalta} disabled={escribiendoAlgo}>
            <Icon name="sparkles" size={18} /> {escribiendoAlgo ? "Escribiendo…" : negocio ? "Escribir lo que falta" : `Escribir con IA lo que falta (${faltan.length})`}
          </button>
        )}

        <div className="field">
          <div style={fieldHeaderStyle}>
            <label className="label" style={{ margin: 0 }} htmlFor={`${ids}-idea`}>{negocio ? "¿De qué va?" : "Idea / Brief"}</label>
            {/* Con algo escrito, la IA la completa o la mejora (el motor en su modo «campos»); vacía, la genera. */}
            <AiButton field="idea" label="la idea" accion={String(form.idea ?? "").trim() ? "Completar" : "Generar"} />
          </div>
          <textarea id={`${ids}-idea`} className="textarea" value={form.idea || ""} onChange={(e) => sf("idea", e.target.value)} placeholder="Qué se quiere contar y cómo (la IA lo usa para escribir y diseñar)…" />
        </div>

        {/* UGC: el guion en columnas, la duración, los ganchos, copiar y «Extraer guion de un video y adaptarlo». */}
        {form.format === "reel" && form.rostro && (
          <GuionUgc form={form} sf={sf} setForm={setForm} client={client} onAviso={setFieldAviso} />
        )}

        {verGuion && (
          <div className="field">
            <div style={fieldHeaderStyle}>
              <label className="label" style={{ margin: 0, color: "#FF7BA8" }} htmlFor={`${ids}-guion`}>{form.format === "reel" && form.rostro ? "Guion (texto, para editar)" : "Guion"}</label>
              <div style={{ display: "flex", gap: "var(--sp-2)" }}>
                <CopyButton text={form.guion} describes="el guion" />
                {llevaGuion(form.format) && <AiButton field="guion" label="el guion" />}
              </div>
            </div>
            <textarea
              id={`${ids}-guion`}
              className="textarea"
              style={{ minHeight: 120, borderColor: "rgba(233,30,99,.35)" }}
              value={form.guion || ""}
              onChange={(e) => sf("guion", e.target.value)}
              placeholder="Guion del contenido (escenas, puntos clave…)"
            />
          </div>
        )}

        {!negocio && queSeVe}

        {/* Lo que va ESCRITO encima del diseño (no el caption). En un carrusel va lámina por lámina en el guion. */}
        {verPieza && (
          <div className="field">
            <div style={fieldHeaderStyle}>
              <label className="label" style={{ margin: 0 }} htmlFor={`${ids}-pieza`}>Texto en la pieza</label>
              <div style={{ display: "flex", gap: "var(--sp-2)" }}>
                <CopyButton text={form.textoPieza} describes="el texto de la pieza" />
                {llevaTextoPieza(form.format) && <AiButton field="textoPieza" label="el texto de la pieza" />}
              </div>
            </div>
            <textarea id={`${ids}-pieza`} className="textarea" style={{ minHeight: 72 }} maxLength={400} value={form.textoPieza || ""}
              onChange={(e) => sf("textoPieza", e.target.value)} aria-describedby={`${ids}-pieza-ayuda`}
              placeholder={"Titular corto\nFrase de apoyo\nPrecio (si va)"} />
            <p id={`${ids}-pieza-ayuda`} className="hint" style={{ margin: 0 }}>
              {llevaTextoPieza(form.format)
                ? (negocio ? "Lo que va escrito sobre la imagen, tal cual." : "Lo que va escrito sobre la imagen. «Diseñar con el director» y «Preparar el mes» lo ponen tal cual.")
                : "Este formato no lleva texto en la pieza (el video va limpio): se conserva lo que ya estaba escrito."}
            </p>
          </div>
        )}

        {!negocio && paraElCliente}

        {/* El video o la imagen de otra cuenta que se trajo con la idea: aparte de lo que se publica. */}
        <ReferenciasPost form={form} setForm={setForm} client={client} cal={cal} onAviso={setFieldAviso} />

        {verCaption && (
        <div className="field">
          <div style={fieldHeaderStyle}>
            <label className="label" style={{ margin: 0 }} htmlFor={`${ids}-desc`}>{negocio ? "Texto de la publicación" : "Descripción"}</label>
            <div style={{ display: "flex", gap: "var(--sp-2)" }}>
              <CopyButton text={form.descripcion || form.script} describes="la descripción" />
              {llevaCaption(form.format) && <AiButton field="descripcion" label="la descripción" />}
            </div>
          </div>
          <textarea
            id={`${ids}-desc`}
            className="textarea"
            style={{ minHeight: isPost ? 140 : 100 }}
            value={form.descripcion || form.script || ""}
            onChange={(e) => sf("descripcion", e.target.value)}
            placeholder="Caption / descripción del contenido…"
          />
          {/* Los hashtags van APARTE (los escribe la IA en su campo, pestaña Publicar): dentro del caption saldrían dos veces. */}
          {vaAPauta(form) && (
            <p className="hint" style={{ margin: 0 }}>
              <Icon name="megaphone" size={13} /> Va a pauta: este caption ES el texto principal del anuncio (en el Ads Manager no se cambia). La IA lo escribe como anuncio, sin hashtags dentro.
            </p>
          )}
        </div>
        )}

        {suggestion && (suggestion.guion || suggestion.descripcion) && (
          <div style={{
            padding: "var(--sp-3)", background: "var(--surface)", borderRadius: "var(--radius-sm)",
            border: "1px solid var(--accent-alt)", marginBottom: "var(--sp-3)",
          }}>
            <p style={{ fontSize: "var(--fs-xs)", fontWeight: 700, color: "var(--accent-alt)", marginBottom: "var(--sp-2)" }}>
              <Icon name="message" size={16} /> Sugerencias del cliente
            </p>
            {suggestion.comentario && (
              <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)", marginBottom: "var(--sp-2)", fontStyle: "italic" }}>
                &ldquo;{suggestion.comentario}&rdquo;
              </p>
            )}
            {suggestion.guion && (
              <div style={{ marginBottom: "var(--sp-2)" }}>
                <p style={{ fontSize: "var(--fs-3xs)", fontWeight: 600, color: "#FF7BA8", marginBottom: 2 }}>Guion sugerido:</p>
                <p style={{ fontSize: "var(--fs-2xs)", whiteSpace: "pre-wrap", background: "var(--bg)", padding: "var(--sp-2)", borderRadius: "var(--radius-xs)" }}>{suggestion.guion}</p>
                <div style={{ display: "flex", gap: "var(--sp-1)", marginTop: "var(--sp-1)" }}>
                  <button className="btn btn-primary btn-sm" style={{ fontSize: "var(--fs-3xs)" }} onClick={() => { sf("guion", suggestion.guion); onAcceptSuggestion?.(post.id, "guion", suggestion.guion); }}>
                    <Icon name="check" size={14} /> Aceptar
                  </button>
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: "var(--fs-3xs)", color: "var(--danger)" }} onClick={() => onRejectSuggestion?.(post.id, "guion")}>
                    <Icon name="close" size={14} /> Rechazar
                  </button>
                </div>
              </div>
            )}
            {suggestion.descripcion && (
              <div>
                <p style={{ fontSize: "var(--fs-3xs)", fontWeight: 600, color: "var(--accent)", marginBottom: 2 }}>Descripción sugerida:</p>
                <p style={{ fontSize: "var(--fs-2xs)", whiteSpace: "pre-wrap", background: "var(--bg)", padding: "var(--sp-2)", borderRadius: "var(--radius-xs)" }}>{suggestion.descripcion}</p>
                <div style={{ display: "flex", gap: "var(--sp-1)", marginTop: "var(--sp-1)" }}>
                  <button className="btn btn-primary btn-sm" style={{ fontSize: "var(--fs-3xs)" }} onClick={() => { sf("descripcion", suggestion.descripcion); onAcceptSuggestion?.(post.id, "descripcion", suggestion.descripcion); }}>
                    <Icon name="check" size={14} /> Aceptar
                  </button>
                  <button className="btn btn-ghost btn-sm" style={{ fontSize: "var(--fs-3xs)", color: "var(--danger)" }} onClick={() => onRejectSuggestion?.(post.id, "descripcion")}>
                    <Icon name="close" size={14} /> Rechazar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        </div>

        <div className="idea-lado">
        {negocio && (
          <Mas negocio>
            {masDeLaIdea}
            {queSeVe}
            <SeRepite form={form} fecha={day.date} sf={sf} idBase={ids} />
          </Mas>
        )}
        <fieldset className="field" style={{ border: "none" }}>
          <legend className="label">{negocio ? "¿Está lista?" : "Aprobación"}</legend>
          {/* «Publicada» ya no se marca aquí: la publicación tiene su propio
              estado en «Publicar», abajo. Aprobación y publicación son dos
              cosas: una puede estar aprobada Y con error al publicar. */}
          <div className="status-bar">
            {Object.entries(STATUSES).filter(([k]) => k !== "published" && !(negocio && k === "rejected" && form.status !== "rejected")).map(([k, st]) => (
              <button
                key={k}
                type="button"
                className="status-btn"
                aria-pressed={form.status === k}
                // Si el cliente pidió cambios, «Aprobada» o «Pendiente» a mano tienen que quitar lo que pidió: si no, al
                // recargar su «cambios» la volvía a dejar rechazada (lib/aprobacion.js, `cambioRealizado`).
                onClick={() => (k !== "rejected" && cambiosDelClienteVigentes(form)
                  ? setForm((p) => cambioRealizado(p, new Date().toISOString(), { aprobar: k === "approved" }))
                  : sf("status", k))}
                style={{
                  background: form.status === k ? st.bg : "var(--bg)",
                  color: st.text,
                  borderColor: form.status === k ? st.border : "var(--border)",
                  fontWeight: form.status === k ? 700 : 500,
                }}
              >
                {negocio ? { pending: "Todavía no", approved: "Sí, está lista" }[k] ?? st.label : st.label}
              </button>
            ))}
          </div>
          {!negocio && <QueAprueba post={form} setForm={setForm} calId={cal?.dbId || cal?.id} />}
        </fieldset>


        {/* La pieza se hace en su pestaña; aquí, un vistazo y el camino. */}
        <div className="field">
          <span className="label">Imágenes y videos</span>
          <div className="medios-resumen">
            {mediosDe(form).slice(0, 4).map((m, i) => (
              <span key={`${m.src}-${i}`} className="medios-resumen-item">
                {m.tipo === "video" ? <Icon name="play" size={16} /> : <img src={m.src} alt="" />}
              </span>
            ))}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPestana("pieza")}>
              <Icon name={mediosDe(form).length ? "pencil" : "plus"} size={14} /> {mediosDe(form).length ? `${mediosDe(form).length} · cambiar en Pieza` : "Hacerla en Pieza"}
            </button>
          </div>
        </div>

        {!negocio && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setPestana("equipo")}>
            <Icon name="users" size={16} /> Quién la lleva, etapa, cliente y equipo
          </button>
        )}
        {negocio && cal?.shareToken && <ConversacionCliente calId={cal.id} postId={post.id} pulso={pulso} />}

        {/* La nota interna de antes se enseña arriba del hilo, sin perderla. */}
        {negocio && miembros.length > 1 && <HiloEquipo calId={cal.dbId || cal.id} postId={post.id} pulso={pulso} miembros={miembros} notaAnterior={form.comment || ""} />}
        {negocio && <HistorialPublicacion calId={cal.dbId || cal.id} postId={post.id} pulso={pulso} />}
        </div>
        </div>)}
      </div>

      {/* A lo ancho, en Publicar, estas acciones van en la barra de «¿Cuándo sale?». */}
      {!(enPublicar && ancho) && <div style={{ padding: "var(--sp-2) var(--sp-3)", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "var(--sp-2)" }}>
        {duplicando && onDuplicar && (
          <div className="duplicar-fila">
            <span className="label" style={{ margin: 0 }}>Duplicar a</span>
            <SelectorFecha value={destinoCopia || null} onChange={(f) => setDestinoCopia(f || "")} etiqueta="Día de la copia" vacio="Escoge el día" prefijo="El" />
            <button type="button" className="btn btn-primary btn-sm" disabled={!destinoCopia}
              onClick={async () => { save(); const copia = await onDuplicar(form, destinoCopia); if (copia) { setDuplicando(false); setDestinoCopia(""); } }}>
              <Icon name="copy" size={14} /> Duplicar
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDuplicando(false)} aria-label="No duplicar"><Icon name="close" size={14} /></button>
            <p className="hint" style={{ flexBasis: "100%", margin: 0 }}>Una copia nueva, pendiente, con la misma información y los mismos archivos. Después, «Otra versión» le da otro diseño.</p>
          </div>
        )}
        {moveDateOpen && (
          <div style={{ display: "flex", gap: "var(--sp-2)", alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <label className="label" htmlFor={`${ids}-move-date`}>Mover a fecha</label>
              <input id={`${ids}-move-date`} className="input" type="date" value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-sm" disabled={!moveTarget || moveTarget === day.date} onClick={() => { save(); yaEscrito.current = true; onMoveDate?.(post.id, day.date, moveTarget); onClose(); }}>
              Mover
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setMoveDateOpen(false)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
        {ancho ? (
        <div style={{ display: "flex", gap: "var(--sp-2)" }}>
          {/* Se guarda antes de preguntar: si se cancela el borrado, el
              panel se cierra igual y lo editado no se pierde. */}
          <button
            className="btn btn-danger btn-sm"
            aria-label="Eliminar publicación"
            onClick={eliminar}
          >
            <Icon name="trash" size={18} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            aria-label="Cambiar fecha de publicación"
            onClick={() => setMoveDateOpen((o) => !o)}
          >
            <Icon name="calendar" size={16} />
          </button>
          {onDuplicar && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="Duplicar a otro día"
              title="Duplicar a otro día"
              aria-expanded={duplicando}
              onClick={() => setDuplicando((o) => !o)}
            >
              <Icon name="copy" size={16} />
            </button>
          )}
          <button
            className="btn btn-secondary btn-sm"
            aria-label="Enviar al banco de ideas"
            onClick={() => { save(); yaEscrito.current = true; onSendToBank?.(form, day.date); onClose(); }}
          >
            <Icon name="bulb" size={16} />
          </button>
          <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => { save(); onClose(); }}>
            Guardar cambios
          </button>
        </div>
        ) : (
          /* En el teléfono (docs/auditoria-movil-2026-12.md): la anterior y la siguiente, lo demás con su nombre en
             «···» y UN botón principal: lo que sigue con esta pieza, o guardar. Antes eran cinco iconos sin nombre. */
          <div className="panel-pie-telefono">
            {otras && <button type="button" className="btn btn-secondary btn-sm" aria-label="Publicación anterior" disabled={!otras.anterior} onClick={() => otras.anterior?.()}><Icon name="chevronLeft" size={18} /></button>}
            {otras && <button type="button" className="btn btn-secondary btn-sm" aria-label="Publicación siguiente" disabled={!otras.siguiente} onClick={() => otras.siguiente?.()}><Icon name="chevronRight" size={18} /></button>}
            <OverflowMenu
              etiqueta="Más de esta publicación"
              items={[
                { icon: "calendar", label: "Cambiar de día", onClick: () => setMoveDateOpen(true) },
                onDuplicar && { icon: "copy", label: "Duplicar a otro día", onClick: () => setDuplicando(true) },
                { icon: "bulb", label: "Enviar al banco de ideas", onClick: () => { save(); yaEscrito.current = true; onSendToBank?.(form, day.date); onClose(); } },
                { icon: "trash", label: "Eliminar", danger: true, onClick: eliminar },
              ].filter(Boolean)}
            />
            {sigue.pestana !== pestana && !["ver", "revisar"].includes(sigue.clave) ? (
              <button type="button" className="btn btn-primary btn-sm panel-pie-principal" onClick={() => setPestana(sigue.pestana)}>
                Sigue: {sigue.etiqueta.toLowerCase()} <Icon name="chevronRight" size={16} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm panel-pie-principal" onClick={() => { save(); onClose(); }}>Guardar cambios</button>
            )}
          </div>
        )}
      </div>}
      {/* Lo último que cambió el asistente se puede deshacer de un toque. */}
      {deshacer && (
        <div className="notice notice-ok" role="status" style={{ position: "absolute", left: "var(--sp-4)", right: "var(--sp-4)", bottom: "var(--sp-4)", display: "flex", gap: "var(--sp-2)", alignItems: "center", zIndex: 2 }}>
          <Icon name="sparkles" size={16} /> <span style={{ flex: 1 }}>El asistente cambió esta publicación.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setForm(deshacer); setDeshacer(null); }}>
            <Icon name="undo" size={14} /> Deshacer
          </button>
          <button type="button" className="btn-icon" aria-label="Cerrar el aviso" onClick={() => setDeshacer(null)}><Icon name="close" size={14} /></button>
        </div>
      )}
    </div>
    {asistente && client && (
      <Suspense fallback={null}>
        <ChatPanel
          client={client}
          clients={[client]}
          calendar={calDelAsistente}
          calId={calDelAsistente.id || "post"}
          onUpdateCal={desdeElAsistente}
          onClose={() => setAsistente(false)}
          defaultMode="client"
          publicacionFija={{ post: form, fecha: day.date }}
          lateral={ancho}
        />
      </Suspense>
    )}
    </>
  );
}

/**
 * Diálogo de exportación del contenido del calendario.
 *
 * Enseña el texto antes de sacarlo, que es lo que faltaba: el exportador
 * anterior descargaba un .txt a ciegas y había que abrirlo para descubrir
 * que estaba casi vacío. Aquí se ve lo que hay, se dice qué quedó fuera y
 * por qué, y se puede copiar sin pasar por un archivo.
 */
