import { useEsTelefono } from "../hooks/useEsTelefono";
import { tomarPedido } from "../lib/pedidoCalendario";
import { preguntar } from "../lib/preguntar";
import "./CalendarView.css";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { FORMATS, FORMAT_ICONS, STATUSES, MONTHS, DAYS } from "../constants";
import { uid } from "../utils";
import { marcarActualizada, momentoPublicacion, ordenarPorHora } from "../lib/publicacion";
import { callAI, buildClientContext, escribirDesdeContenido } from "../api";
import { prepararParaRedes } from "../lib/medios";
import {
  shareCalendar, setShareEnabled, fetchApprovals, subscribeApprovals,
  listarPublicaciones, publicar, cancelarPublicacion, reintentarPublicacion, estadoRedes as leerEstadoRedes,
  subirImagenPublicacion, saveCalendar,
} from "../lib/db";
import { resumenCola, aprobadasSinProgramar } from "../lib/cola";
import { navegar, analizarRuta, construirRuta } from "../lib/rutas";
import { agruparPorSemana, semanaInicial, rangoSemana } from "../lib/semanas";
import { estadoDelMes } from "../lib/asistenteMes";
import { moverEnCalendario, ponerEnDia, copiaDePublicacion, tieneContenido, rellenarDesdeContenido } from "../lib/subir";
import { conAprobacion, resumenEnvio, estadoDelEnvio, mensajeDeEnvio } from "../lib/aprobacion";
import { marcarEnviadas } from "../lib/trabajo";
import { sinLoNecesario } from "../lib/completitud";
import { useEquipo } from "../hooks/useEquipo";
import { useBancoIdeas } from "../hooks/useBancoIdeas";
import { filtrarBanco } from "../lib/bancoIdeas";
import { yoActual, esAdmin, modoNegocio, esteCliente, EsteCliente, apagada } from "../lib/sesionActual";
import { fechaEnZona } from "../lib/agenda";
import { fechasDelMes, fechasPorDia } from "../lib/fechasEspeciales";
import { semanasDelMes, conceptosDelMes, pedidoDeNombres, leerNombres } from "../lib/campanas";
import { semanaDelMes } from "../lib/semanas";
import { limpiarEstrategia } from "../lib/embudo";
import { esVirtual } from "../lib/meses";
import { TIPOS_DEL_MES, esDelTipo } from "../lib/estadoChip";
import Icon from "./Icon";
import { Interruptor } from "./Interruptor";
import { useConfigIA } from "../hooks/useConfigIA";
import { etiquetaIA } from "../lib/configIA";
import { ContentDisplay, OverflowMenu } from "./calendario/primitivas";
// El panel de una publicación se carga al abrirlo: medios, publicar,
// historias y vista previa son mucho código que el mes no necesita.
// La vista (mes o lista) se recuerda al pasar de un mes a otro.
let vistaRecordada = null;
// Siempre el mes (la rejilla) al entrar: se probó abrir a un negocio por semanas en el teléfono y añadir a mano pasaba
// de un toque a tres (semana → día → añadir). La lista queda a un toque, y lo escogido se recuerda.
// En el teléfono (por debajo de 1024 px) el mes se abre como AGENDA (AgendaMovil.jsx): la rejilla de siete columnas no cabe.
const vistaInicial = () => vistaRecordada ?? (typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches ? "agenda" : "grid");

const AgendaMovil = lazy(() => import("./calendario/AgendaMovil"));
const PostSidePanel = lazy(() => import("./calendario/PostSidePanel").then((m) => ({ default: m.PostSidePanel })));
const ProgramarAprobadas = lazy(() => import("./calendario/programarAprobadas"));
// «Enviar a cliente», en diferido: sólo hace falta al mandar el mes.
const EnviarCliente = lazy(() => import("./calendario/EnviarCliente"));
// «Ver el mes como se verá»: la cuadrícula del perfil, el feed, los detalles y «Programar todo lo listo». Se carga al abrirla.
const VistaMes = lazy(() => import("./calendario/VistaMes"));
import { MonthGrid } from "./calendario/MonthGrid";
import { CampanaMes } from "./calendario/campanaMes";
import { RepeticionesMes } from "./calendario/repeticionesMes";
import { repeticionesPendientes, copiaRepetida, conRegla } from "../lib/repetir";
// «Preparar el mes»: el ASISTENTE DEL MES (fase 6), de la estrategia al envío en una pantalla. Dentro van «Revisar las
// ideas», «Diseñar las aprobadas» (también los reels), «Guiones para grabar», «Completar los textos» y «Revisar el mes»,
// que antes eran cinco entradas del menú «⋯». Se carga al abrirlo.
const PlanearNegocio = lazy(() => import("./PlanearNegocio"));
const CampanaProducto = lazy(() => import("./CampanaProducto"));
const AsistenteMes = lazy(() => import("./calendario/AsistenteMes"));
const GuardarMesDrive = lazy(() => import("./calendario/GuardarMesDrive"));
const PlanSemanal = lazy(() => import("./calendario/PlanSemanal"));
// Inspiración: lo que publican las cuentas que sigue el cliente, junto al calendario.
const Inspiracion = lazy(() => import("./Inspiracion"));
// El aviso de la fecha que se acerca, en diferido: la carga inicial está en su tope (rendimiento.bundle.test.js).
const ExportarContenido = lazy(() => import("./calendario/ExportarContenido"));
const AvisoTemporada = lazy(() => import("./calendario/avisoTemporada"));
const FechasEspecialesDialog = lazy(() => import("./calendario/fechasEspeciales").then((m) => ({ default: m.FechasEspecialesDialog })));
import { BankPanel } from "./calendario/BankPanel";
import {
  ElegirNuevaPublicacion,
  EditMetaDialog, AddPostDialog,
} from "./calendario/dialogos";
import { fmt12h } from "./calendario/formato";

export default function CalendarView({
  client,
  cal,
  calId,
  pulso = 0,
  editandoOtros = {},
  onUpdateCal,
  onUpdateOtroCal,
  onUpdateCalLocal,
  onDeleteCal,
  onMoverAOtroMes,
  onLlevarAlCalendario,
  vecinos = null,
  onAbrirVecina,
  clientes = [],
  onAviso,
  onMoveBankToCal,
  onGuardarFechas,
  onGuardarPlan,
  // «Planificar a mano» (el asistente de planificar de siempre, día por día): lo abre App.
  onPlanificar = null,
  onPersistClient = null,
  abrirPublicacion = null,
  onPublicacionAbierta,
}) {
  const negocio = modoNegocio();
  // Mes por defecto, también en el móvil: es la vista que se usa. La lista
  // (por semanas) queda a un toque. Se recuerda al pasar de mes: la vista
  // se monta de nuevo en cada uno (App le da `key` por mes).
  const telefono = useEsTelefono();
  const [modoVista, setViewModeEstado] = useState(vistaInicial);
  // La agenda es sólo del teléfono, y la lista sólo de la pantalla ancha: al girar o ensanchar, la que le toca.
  const viewMode = modoVista === "agenda" && !telefono ? "grid" : modoVista === "list" && telefono ? "agenda" : modoVista;
  const setViewMode = (v) => { vistaRecordada = v; setViewModeEstado(v); };
  // Un mes sin cajón todavía (calendario siempre activo): se ve vacío y se
  // escribe en él; lo que necesita el cajón en la base espera a que exista.
  const virtual = esVirtual(cal);
  const mesDelCal = `${cal.year}-${String(cal.month + 1).padStart(2, "0")}`;
  const configIA = useConfigIA();
  const [expandedDay, setExpandedDay] = useState(null);
  const [sidePanel, setSidePanel] = useState(null);

  // El buscador (Ctrl+K) puede pedir que se abra una publicación concreta
  // al llegar a este calendario.
  useEffect(() => {
    if (!abrirPublicacion) return;
    for (const day of cal?.days ?? []) {
      const post = (day.posts ?? []).find((p) => p.id === abrirPublicacion);
      if (post) { setSidePanel({ post, day }); break; }
    }
    onPublicacionAbierta?.();
  }, [abrirPublicacion, cal, onPublicacionAbierta]);

  // La cola de publicación de este calendario y qué hay conectado. Se
  // relee con `pulso`: la cola la mueve el cron, sin nadie delante.
  const [cola, setCola] = useState([]);
  const [redes, setRedes] = useState(null);
  const calDb = cal?.dbId || cal?.id;
  const clienteDb = client?.dbId || client?.id;
  const recargarCola = useCallback(() => {
    if (!calDb || virtual) return;
    listarPublicaciones({ calendario: calDb }).then(setCola).catch(() => {});
  }, [calDb, virtual]);
  useEffect(() => { recargarCola(); }, [recargarCola, pulso]);
  useEffect(() => {
    leerEstadoRedes().then(setRedes).catch(() => setRedes({ meta: {}, cuentas: [] }));
  }, [pulso]);

  /**
   * Publicar o programar desde el panel. Lo que sale es lo que hay en D1,
   * así que antes: imágenes a JPEG (Instagram no acepta otra cosa) y
   * guardado INMEDIATO, sin esperar al agrupado de 600 ms.
   */
  const publicarDesdePanel = async (form, setForm, { ahora, redes: destino, fecha = null, cambios = null }) => {
    // A OTRO mes: se guarda aquí, se lleva al mes nuevo (con todo lo suyo)
    // y se programa allí. Después se abre en su mes.
    if (!ahora && fecha && fecha.slice(0, 7) !== mesDelCal) {
      let post = cambios ? { ...form, ...cambios } : form;
      const preparada = await prepararParaRedes(post, destino, { subir: (f) => subirImagenPublicacion(clienteDb, f), colorMarca: client?.primaryColor });
      if (preparada.cambio) post = preparada.post;
      setForm(post);
      const ahoraISO = new Date().toISOString();
      const aqui = { ...cal, days: (cal.days || []).map((d) => ({ ...d, posts: (d.posts || []).map((p) => (p.id === post.id ? marcarActualizada(p, post, ahoraISO) : p)) })) };
      onUpdateCal(calId, aqui);
      const calDestino = await onMoverAOtroMes?.(post.id, fecha);
      if (!calDestino) throw new Error("No se movió: sigue en este mes.");
      await publicar({ calendarId: calDestino.dbId || calDestino.id, postId: post.id, redes: destino, ahora: false });
      setSidePanel(null);
      onAbrirVecina?.(calDestino, post.id);
      return;
    }
    // Lo que cambia al elegir el «cuándo» (deja de ser «a mano») va con ella.
    let post = cambios ? { ...form, ...cambios } : form;
    if (cambios) setForm(post);
    // JPEG, medidas y las copias adaptadas (4:5 para el feed, 9:16 para
    // las historias) de lo que no quepa. El original no se toca.
    const preparada = await prepararParaRedes(post, destino, {
      subir: (f) => subirImagenPublicacion(clienteDb, f),
      colorMarca: client?.primaryColor,
    });
    if (preparada.cambio) {
      post = preparada.post;
      setForm(post);
    }
    const ahoraISO = new Date().toISOString();
    let nuevo = {
      ...cal,
      days: (cal.days || []).map((d) => ({
        ...d,
        posts: (d.posts || []).map((p) => (p.id === post.id ? marcarActualizada(p, post, ahoraISO) : p)),
      })),
    };
    // Programar para OTRO día la mueve en el calendario: el día es parte
    // del «cuándo», no algo que haya que cambiar en otro sitio antes.
    const diaActual = (cal.days || []).find((d) => (d.posts || []).some((p) => p.id === post.id))?.date;
    if (!ahora && fecha && fecha !== diaActual) {
      nuevo = moverEnCalendario(nuevo, post.id, fecha);
      const dia = nuevo.days.find((d) => d.date === fecha);
      setSidePanel((s) => (s && s.post.id === post.id ? { ...s, day: dia } : s));
    }
    onUpdateCal(calId, nuevo);
    await saveCalendar(nuevo, clienteDb);
    await publicar({ calendarId: calDb, postId: post.id, redes: destino, ahora });
    recargarCola();
  };

  // Lo aprobado que aún no está en la cola, y las redes que el cliente
  // tiene de verdad: sin ninguna cuenta, la barra de publicar no sale.
  const sinAprobar = client?.apruebaAntes === false;
  const candidatas = useMemo(() => aprobadasSinProgramar(cal?.days ?? [], cola, undefined, { sinAprobar }), [cal?.days, cola, sinAprobar]);
  // «Programar al aprobar» es del CLIENTE (todos sus meses); un mes que lo tenía encendido antes también cuenta.
  const alAprobar = Boolean(client?.programarAlAprobar || cal?.opciones?.programarAlAprobar);
  const cambiarAlAprobar = (valor) => {
    onPersistClient?.({ ...client, programarAlAprobar: valor });
    // Apagarlo también apaga el del mes (si no, el mes lo seguiría encendiendo).
    if (!valor && cal?.opciones?.programarAlAprobar) onUpdateCal(calId, { ...cal, opciones: { ...(cal.opciones || {}), programarAlAprobar: false } });
  };
  const redesDelCliente = useMemo(
    () => [...new Set((redes?.cuentas ?? []).filter((c) => c.clientId === clienteDb).map((c) => c.red))],
    [redes, clienteDb],
  );

  /**
   * «Programar lo aprobado»: prepara las imágenes de cada una como el
   * panel (JPEG y copias adaptadas), guarda el calendario UNA vez y
   * programa todas en una sola petición.
   */
  const programarAprobadas = async (lista, avisar) => {
    // En diferido: prepara y programa en el servidor (lib/programarAprobadas.js) y no hace falta al abrir la aplicación.
    const { programarAprobadasDe } = await import("../lib/programarAprobadas");
    const r = await programarAprobadasDe({ cal, clienteDb, colorMarca: client?.primaryColor, lista, avisar });
    if (r.cambiado) onUpdateCal(calId, { ...cal, days: r.nuevo.days });
    recargarCola();
    return { programadas: r.programadas, fallidas: r.fallidas };
  };

  const abrirDesdeLista = (postId, volver = null) => {
    setCapa(null);
    for (const day of cal?.days ?? []) {
      const post = (day.posts ?? []).find((p) => p.id === postId);
      if (post) { setSidePanel({ post, day, volver }); break; }
    }
  };
  // «Ver el mes como se verá»: tocar un aviso abre el panel (`volver` dice dónde se estaba) y, al cerrarlo, se vuelve
  // a la vista previa en la misma publicación.
  const [vistaVolver, setVistaVolver] = useState(null);
  const cerrarPanel = () => {
    const volver = sidePanel?.volver;
    setSidePanel(null);
    if (volver) { setVistaVolver(volver); setCapa("vistaMes"); }
  };
  const abrirVistaMes = () => { setVistaVolver(null); setCapa("vistaMes"); };

  const [filterStatus, setFilterStatus] = useState("all");
  const [filterFormat, setFilterFormat] = useState("all");
  // Todo · Sólo feed · Sólo historias: siempre a la vista, porque es lo que más costaba distinguir (Juan, 2026-12-30).
  const [tipoVisto, setTipoVisto] = useState("todo");
  // «all», «mias» o el id de una persona del equipo.
  const [filterPersona, setFilterPersona] = useState("all");
  const miembros = useEquipo(pulso);
  const [filterWeek, setFilterWeek] = useState("all");
  // La lista va por semanas plegables. null = lo de entrada (sólo la
  // semana de hoy abierta); en cuanto alguien abre o cierra, es un Set.
  const [semanasAbiertas, setSemanasAbiertas] = useState(null);
  useEffect(() => { setSemanasAbiertas(null); }, [calId]);
  const [filterDOW, setFilterDOW] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [genLoading, setGenLoading] = useState(false);
  const [genStatus, setGenStatus] = useState("");
  const [genProgress, setGenProgress] = useState(0);
  const [debugLog, setDebugLog] = useState([]);
  const [addingPostDay, setAddingPostDay] = useState(null);
  const [genSingleLoading, setGenSingleLoading] = useState({});
  const [incompleteInfo, setIncompleteInfo] = useState(null);
  const [syncStatus, setSyncStatus] = useState("");
  const [shareWorking, setShareWorking] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const undoRef = useRef(null);
  const [undoVisible, setUndoVisible] = useState(false);
  // Al cambiar de mes (o salir), el aviso de deshacer se va con el mes al que pertenecía.
  useEffect(() => () => { clearTimeout(undoRef.current?.reloj); undoRef.current = null; setUndoVisible(false); }, [calId]);
  // ------------------------------------------------------------
  // UNA SOLA CAPA POR ENCIMA DEL CALENDARIO
  //
  // Esto eran seis `useState(false)` independientes —banco, aprobación,
  // meta, prompt maestro, exportar y diagnóstico— renderizados como
  // hermanos, y NADA cerraba uno al abrir otro: se podían apilar dos
  // diálogos, y cuál quedaba delante lo decidía el orden en el DOM
  // porque sus z-index estaban sin escalar (dos empatados en 50).
  //
  // Con un solo valor, «abrir algo» es por construcción «cerrar lo que
  // hubiera». Añadir una capa nueva es añadir un nombre, no una
  // séptima bandera que alguien tendrá que acordarse de bajar.
  // ------------------------------------------------------------
  // «?asistente=1» en la dirección (el botón «Preparar el mes» de la cabecera del cliente, el buscador) abre el asistente
  // del mes al llegar; se quita de la dirección en cuanto se lee.
  const [capa, setCapa] = useState(() => (new URLSearchParams(window.location.search).get("asistente") ? "asistente" : null));
  // El paso con que se abre el asistente (null = el que le toca al mes): «Revisar» y «Diseñar» del envío lo fijan.
  const [pasoAsistente, setPasoAsistente] = useState(null);
  const mesAbierto = useMemo(() => ({ year: cal.year, month: cal.month }), [cal.year, cal.month]);
  const abrirAsistente = useCallback((paso = null) => { setPasoAsistente(paso); setCapa("asistente"); }, []);
  // En el teléfono, la publicación anterior y la siguiente del mes, sin cerrar el panel (que guarda al desmontarse).
  const otrasDelPanel = (postId) => {
    const todas = (cal.days || []).flatMap((d) => ordenarPorHora(d.posts).map((post) => ({ post, day: d })));
    const i = todas.findIndex((x) => x.post.id === postId);
    const ir = (o) => (o ? () => setSidePanel({ post: o.post, day: o.day }) : null);
    return { anterior: ir(todas[i - 1]), siguiente: ir(todas[i + 1]) };
  };
  // Lo que pide «＋ Crear» desde la barra del teléfono (src/lib/pedidoCalendario.js): planear o la campaña de un producto.
  useEffect(() => {
    const tomar = () => {
      const pedido = tomarPedido(client.id);
      if (pedido === "planear") { if (negocio) setCapa("planear"); else abrirAsistente(); }
      else if (pedido === "campana") setCapa("campana");
    };
    tomar();
    window.addEventListener("calendario:pedido", tomar);
    return () => window.removeEventListener("calendario:pedido", tomar);
  }, [client.id, negocio, abrirAsistente]);
  // El botón PRINCIPAL del mes (B3): preparar mientras falte algo por escribir, aprobar por dentro o diseñar; después
  // enviar al cliente; con el mes enviado y algo aprobado sin programar, programar. Los otros dos quedan en «···».
  const principal = useMemo(() => {
    const e = estadoDelMes(cal);
    if (!e.publicaciones || e.sinIdea || e.porAprobar || e.porDisenar) return "preparar";
    if (!e.enviado) return "enviar";
    return candidatas.length > 0 && redesDelCliente.length > 0 ? "programar" : "preparar";
  }, [cal, candidatas.length, redesDelCliente.length]);
  useEffect(() => {
    const leer = (abrir) => {
      if (!new URLSearchParams(window.location.search).get("asistente")) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      if (abrir) abrirAsistente();
    };
    leer(false);
    // Ya en este mes: el cambio de dirección (navegar() lanza «popstate») lo abre.
    const alNavegar = () => leer(true);
    window.addEventListener("popstate", alNavegar);
    return () => window.removeEventListener("popstate", alNavegar);
  }, [abrirAsistente]);
  // Lo que escribe el asistente parte del calendario MÁS NUEVO (el de este render o el que acaba de escribir él mismo, si
  // aún no volvió a pintarse): dos escrituras seguidas no se pisan, y lo que llegó de otra persona tampoco.
  const calVivo = useRef(cal);
  useEffect(() => { calVivo.current = cal; }, [cal]);
  const escribirMes = useCallback((cambiar) => {
    const nuevo = cambiar(calVivo.current);
    calVivo.current = nuevo;
    onUpdateCal(calId, nuevo);
  }, [onUpdateCal, calId]);
  // El plan semanal de la empresa en la barra de los días (lib/planSemanal.js): lo que leen el lote y la IA.
  // Va en diferido: las plantillas no caben en el arranque (rendimiento.bundle.test.js), y la barra sólo pinta texto.
  const [semanaPlan, setSemanaPlan] = useState(null);
  const [diaPlan, setDiaPlan] = useState(null);
  useEffect(() => {
    let vivo = true;
    Promise.all([import("../lib/planSemanal"), import("../lib/plantillasApi").then((m) => m.leerPlantillas()).catch(() => [])])
      .then(([m, lista]) => { if (vivo) setSemanaPlan(m.lineasDeLaSemana(client, lista)); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [client]);
  const puedeEditarPlan = Boolean(onGuardarPlan) && !yoActual()?.soloLectura;
  const abrirCapa = useCallback((nombre) => setCapa(nombre), []);
  const cerrarCapa = useCallback(() => setCapa(null), []);
  const [suggestions, setSuggestions] = useState({});

  const [metaForm, setMetaForm] = useState(() => {
    const cats = {};
    for (const day of cal.days || []) {
      if (!day.category) continue;
      const dow = new Date(day.date + "T12:00:00").getDay();
      if (!cats[dow]) cats[dow] = day.category;
    }
    return {
      name: cal.name || "",
      campaign: cal.campaign || "",
      weekConcepts: [...(cal.weekConcepts || [])],
      dayCategories: cats,
      offers: cal.offers || "",
      promoCode: cal.promoCode || "",
      visualReferences: (cal.visualReferences || []).map((r) => r.format ? r : { ...r, format: "post" }),
    };
  });
  // La campaña del mes y de cada semana, y las fechas especiales del mes
  // (las del catálogo más lo que decidió este cliente).
  const semanasMes = useMemo(() => semanasDelMes(cal.year, cal.month), [cal.year, cal.month]);
  const conceptos = conceptosDelMes(cal);
  const fechasMes = useMemo(() => fechasDelMes(cal.year, cal.month, client?.fechasEspeciales), [cal.year, cal.month, client?.fechasEspeciales]);
  const fechasDia = useMemo(() => fechasPorDia(fechasMes), [fechasMes]);

  // «Post que se repite» (lib/repetir.js): lo que le toca a este mes y aún no está. Las reglas pueden vivir en
  // cualquier mes del cliente; éste va con su versión de ahora (el virtual no está en `client.calendars`).
  // «Ahora no» se recuerda por navegador y por cliente.
  const claveOmitidas = `repetir-omitidas:${client?.id ?? ""}`;
  const [omitidas, setOmitidas] = useState(() => {
    try { return JSON.parse(localStorage.getItem(claveOmitidas) || "[]"); } catch { return []; }
  });
  const [repetidasHechas, setRepetidasHechas] = useState(0);
  const repeticiones = useMemo(() => {
    const cals = [...(client?.calendars ?? []).filter((k) => k.id !== cal.id), cal];
    return repeticionesPendientes(cals, mesDelCal, { hoy: fechaEnZona(), omitidas });
  }, [client?.calendars, cal, mesDelCal, omitidas]);
  const omitirRepeticiones = () => {
    const todas = [...new Set([...omitidas, ...repeticiones.map((r) => r.clave)])].slice(-300);
    setOmitidas(todas);
    try { localStorage.setItem(claveOmitidas, JSON.stringify(todas)); } catch { /* sin almacenamiento: sólo esta vez */ }
  };
  const anadirRepeticiones = ({ textosNuevos }) => {
    let nuevo = cal;
    for (const r of repeticiones) nuevo = ponerEnDia(nuevo, r.fecha, copiaRepetida(r.origen, r.fecha, uid(), { textosNuevos }));
    setRepetidasHechas(repeticiones.length);
    onUpdateCal(calId, nuevo);
  };
  const noRepetirMas = (r) => {
    if (r.calOrigen.id === cal.id) onUpdateCal(calId, conRegla(cal, r.origen.id, ""));
    else onUpdateOtroCal?.(r.calOrigen.id, conRegla(r.calOrigen, r.origen.id, ""));
  };
  const [metaTab, setMetaTab] = useState("general");
  const [metaAviso, setMetaAviso] = useState("");
  const [nombrando, setNombrando] = useState(false);
  const [errorNombres, setErrorNombres] = useState("");

  const formDelMes = (extra = {}) => ({
    campaign: cal.campaign || "",
    weekConcepts: semanasMes.map((_, i) => conceptos[i] || ""),
    offers: cal.offers || "",
    promoCode: cal.promoCode || "",
    visualReferences: (cal.visualReferences || []).map((r) => r.format ? r : { ...r, format: "post" }),
    // La estrategia del mes (objetivo, foco, etapas): se ve y se cambia aquí, no sólo en «Planificar mes».
    estrategia: limpiarEstrategia(cal.opciones?.estrategia),
    ...extra,
  });
  const abrirMeta = (tab = "general", extra = {}, aviso = "") => {
    setMetaForm(formDelMes(extra));
    setMetaTab(tab);
    setMetaAviso(aviso);
    abrirCapa("meta");
  };
  // «?oferta=1» (el consejo «Revisar la oferta del mes» de la revisión de anuncios: lib/consejos3q.js) abre «Editar el
  // mes» en Ofertas, al llegar o si ya se estaba en el mes; se quita de la dirección en cuanto se lee.
  const abrirOfertas = useRef(null);
  abrirOfertas.current = () => abrirMeta("offers", {}, "Vienes de la revisión de anuncios: mira que la oferta del mes esté al día y sea la misma que prometen los anuncios.");
  useEffect(() => {
    const leer = () => {
      if (!new URLSearchParams(window.location.search).get("oferta")) return;
      window.history.replaceState(window.history.state, "", window.location.pathname);
      abrirOfertas.current();
    };
    leer();
    window.addEventListener("popstate", leer);
    return () => window.removeEventListener("popstate", leer);
  }, []);

  /** La IA propone el nombre del mes y el de las semanas que no lo tienen; se revisa antes de guardar. */
  const sugerirNombres = async () => {
    if (nombrando) return;
    setNombrando(true);
    setErrorNombres("");
    try {
      const pedido = pedidoDeNombres({
        contexto: buildClientContext(client), year: cal.year, month: cal.month,
        fechas: fechasMes, ofertas: cal.offers || "", campana: cal.campaign || "", semanas: conceptos,
      });
      const txt = await callAI(pedido, { funcion: "calendario", clienteId: client?.id });
      const r = leerNombres(txt, semanasMes.length, { campana: cal.campaign || "", semanas: conceptos });
      if (!r) throw new Error("La IA no devolvió nombres que se puedan leer. Inténtalo otra vez.");
      abrirMeta(cal.campaign ? "weeks" : "general", { campaign: r.campana, weekConcepts: r.semanas }, "Propuesta de la IA: cambia lo que quieras y pulsa Guardar.");
    } catch (e) {
      setErrorNombres(e?.message || "No se pudo consultar a la IA.");
    }
    setNombrando(false);
  };

  // ----------------------------------------------------------
  // Respuestas del cliente final, en vivo
  //
  // Se vuelcan sobre `days` en el estado local únicamente. Persistirlas
  // dispararía una escritura por cada respuesta recibida, y esa
  // escritura volvería como otro evento: un bucle. La tabla `approvals`
  // es la fuente de verdad y se relee en cada carga.
  //
  // La referencia lleva el calendario más reciente a la suscripción sin
  // que ésta tenga que rehacerse en cada edición.
  // ----------------------------------------------------------
  const setCalRef = useRef(null);
  setCalRef.current = (updater) => onUpdateCalLocal(calId, updater(cal));

  // Huella de las aprobaciones ya vistas. El sondeo de repuesto se
  // dispara cada minuto haya respuesta o no, y antes anunciaba «tu
  // cliente acaba de responder» en CADA vuelta, respondiera alguien o
  // no: un aviso que aparece solo cada quince segundos deja de querer
  // decir nada, y con él se pierde el que sí importa.
  const vistas = useRef("");

  useEffect(() => {
    if (!cal.shareToken || !cal.id) return;
    let alive = true;

    const aplicar = async ({ anunciar = false } = {}) => {
      try {
        const approvals = await fetchApprovals(cal.id);
        if (!alive || Object.keys(approvals).length === 0) return;

        const huella = JSON.stringify(approvals);
        const huboNovedad = vistas.current !== "" && vistas.current !== huella;
        vistas.current = huella;
        if (anunciar && huboNovedad) {
          setSyncStatus(modoNegocio() ? "Acaban de responder a lo que mandaste a revisar." : "Tu cliente acaba de responder.");
          setTimeout(() => setSyncStatus(""), 4000);
        }

        const newSuggestions = {};
        for (const [postId, review] of Object.entries(approvals)) {
          if (review.suggestedDescripcion || review.suggestedGuion) {
            newSuggestions[postId] = {
              descripcion: review.suggestedDescripcion,
              guion: review.suggestedGuion,
              comentario: review.comentario,
            };
          }
        }
        setSuggestions(newSuggestions);

        setCalRef.current?.((actual) => {
          const days = (actual.days || []).map((d) => ({
            ...d,
            // «Publicada» no la pisa una aprobación: ya salió. Y lo que el
            // cliente respondió ANTES de que se le volviera a pedir, no
            // cuenta (lib/aprobacion.js). El comentario del cliente NO se
            // copia a la nota interna: vive en la conversación.
            posts: (d.posts || []).map((p) => conAprobacion(p, approvals[p.id])),
          }));
          return { ...actual, days };
        });
      } catch (e) {
        console.error("No se pudieron leer las aprobaciones:", e);
      }
    };

    aplicar();
    const unsubscribe = subscribeApprovals(cal.id, () => { aplicar({ anunciar: true }); });

    return () => { alive = false; unsubscribe(); };
    // `pulso` sube cuando el enlace público avisa de que el cliente final
    // acaba de responder. El sondeo de abajo sigue ahí como red: si el
    // socket está caído, es lo único que queda.
  }, [cal.id, cal.shareToken, pulso]);

  // El banco de ideas ÚNICO de la agencia (lib/bancoIdeas.js): las de este cliente y las generales.
  const banco = useBancoIdeas({ pulso, onError: onAviso });
  const ideasBank = filtrarBanco(banco.ideas, { clienteId: client.id });

  const addToBank = (post, sourceDate) => {
    const bankPost = { ...post, id: uid(), _originDate: sourceDate, _originCal: calId, _addedAt: new Date().toISOString() };
    banco.anadir(bankPost, client.id);
  };

  // La idea SÓLO sale del banco si entró en el calendario.
  const moveBankToCalendar = async (bankPost, targetDate) => {
    if (await onMoveBankToCal?.(bankPost, targetDate)) banco.quitar(bankPost.id);
  };
  // Una publicación de «Inspiración» soltada en un día: la lleva el panel (baja su archivo como referencia).
  const llevarInspiracion = useRef(null);

  const calName = cal.name || (MONTHS[cal.month] + " " + cal.year);
  const approvalUrl = cal.shareToken
    ? `${window.location.origin}/aprobar?t=${encodeURIComponent(cal.shareToken)}`
    : "";
  // Cómo va el mes para mandarlo COMPLETO (sólo se calcula con el diálogo de enviar abierto).
  const envio = capa === "aprobacion" ? estadoDelEnvio(cal.days) : null;
  const totalPosts = (cal.days || []).reduce((a, d) => a + (d.posts || []).length, 0);

  // La semana es la FILA de la rejilla (lunes a domingo, `semanaDelMes`): la misma de la campaña, la lista y la IA.
  const weeks = [...new Set((cal.days || []).map((d) => semanaDelMes(d.date)))].sort((a, b) => a - b);
  const activeFilterCount = [filterStatus, filterFormat, filterWeek, filterDOW, filterPersona].filter((f) => f !== "all").length;
  const personaFiltrada = filterPersona === "mias" ? yoActual()?.id : filterPersona;

  const filteredDays = (cal.days || []).map((day) => ({
    ...day,
    posts: (day.posts || []).filter((p) => {
      if (!esDelTipo(p, tipoVisto)) return false;
      if (filterStatus !== "all" && p.status !== filterStatus) return false;
      if (filterFormat !== "all" && p.format !== filterFormat) return false;
      if (filterPersona !== "all" && p.responsableId !== personaFiltrada) return false;
      return true;
    }),
  })).filter((day) => {
    if (filterWeek !== "all" && String(semanaDelMes(day.date)) !== filterWeek) return false;
    if (filterDOW !== "all") {
      const dow = new Date(day.date + "T12:00:00").getDay();
      if (String(dow) !== filterDOW) return false;
    }
    return day.posts.length > 0 || (tipoVisto === "todo" && filterStatus === "all" && filterFormat === "all" && filterPersona === "all");
  });

  const addDebug = (msg) => setDebugLog((prev) => [...prev, { time: new Date().toLocaleTimeString(), msg }]);

  const updatePost = (_date, updatedPost) => {
    // Si el cliente había pedido cambios y se corrige algo que él ve, la
    // publicación vuelve a su página como «Actualizada», con lo de antes
    // tachado: así no tiene que releer el mes entero.
    const ahoraISO = new Date().toISOString();
    const newDays = (cal.days || []).map((d) => ({
      ...d,
      posts: (d.posts || []).map((p) => (p.id === updatedPost.id ? marcarActualizada(p, updatedPost, ahoraISO) : p)),
    }));
    // La recién creada sólo vive en esta pantalla hasta que se guarda (addPost): si lo que llegó de otra persona la quitó
    // de aquí, se vuelve a poner en su día en vez de perder lo escrito.
    if (sidePanel?.nueva && sidePanel.post.id === updatedPost.id && !newDays.some((d) => d.posts.some((p) => p.id === updatedPost.id))) {
      onUpdateCal(calId, ponerEnDia(cal, sidePanel.day.date, updatedPost));
      return;
    }
    onUpdateCal(calId, { ...cal, days: newDays });
  };

  /**
   * «Agregar publicación» → «Subir contenido» o «Agregar idea». Se crea al
   * momento, sin pedir título, y se abre en la pestaña que toca. Lo subido
   * sale directo (aprobada, como el botón «Subir»); la idea espera al
   * cliente. `ponerEnDia` crea el día si el calendario aún no lo tenía: el
   * «+» de la rejilla se ofrece en todos los días del mes, y antes la
   * publicación de un día sin fila se perdía sin decir nada.
   */
  const addPost = (date, pestana) => {
    const subir = pestana === "publicar";
    const newPost = {
      id: uid(),
      format: "post",
      title: "",
      idea: "",
      guion: "",
      descripcion: "",
      hashtagsFinales: "",
      script: "",
      status: subir ? "approved" : "pending",
      category: "",
      image: null,
      referenceLink: "",
      comment: "",
      ...(subir ? { subidaRapida: true } : {}),
    };
    const nuevo = ponerEnDia(cal, date, newPost);
    // Sin guardar todavía: la guarda el panel al cerrarse si tiene algo. Antes, cerrar la pestaña del navegador con el
    // panel abierto dejaba una vacía en el mes. Un mes sin cajón sí lo crea ya (hay que tener dónde escribir).
    if (virtual) onUpdateCal(calId, nuevo); else onUpdateCalLocal(calId, nuevo);
    setAddingPostDay(null);
    setSidePanel({ post: newPost, day: nuevo.days.find((d) => d.date === date), pestana, nueva: true });
  };

  const removePostFromDay = (date, postId) => {
    const ahora = calVivo.current;
    const newDays = (ahora.days || []).map((d) =>
      d.date !== date ? d : { ...d, posts: d.posts.filter((p) => p.id !== postId) }
    );
    onUpdateCal(calId, { ...ahora, days: newDays });
    if (sidePanel?.post?.id === postId) setSidePanel(null);
  };

  // Un aviso de 8 segundos con «Deshacer» (E3 de docs/auditoria-interfaz-2026-12.md): `deshacer` repone sobre lo que
  // haya AHORA (no pega una foto vieja del mes encima de lo que otra persona guardó mientras tanto).
  const ofrecerDeshacer = (texto, deshacer) => {
    clearTimeout(undoRef.current?.reloj);
    undoRef.current = { texto, deshacer, de: calId, reloj: setTimeout(() => { undoRef.current = null; setUndoVisible(false); }, 8000) };
    setUndoVisible(texto);
  };

  const deletePost = async (date, postId) => {
    const post = (calVivo.current.days || []).find((d) => d.date === date)?.posts?.find((p) => p.id === postId);
    // Lo que está en la cola (programado, saliendo o ya publicado) se pregunta como siempre: borrarlo cancela su
    // programación en el servidor y eso no vuelve con «Deshacer». Lo demás se borra y se ofrece deshacer.
    const enCola = cola.some((f) => f.postId === postId && ["programada", "procesando", "publicada"].includes(f.estado));
    if (enCola && !await preguntar("Está programada o ya salió. ¿Eliminar esta publicación?", { si: "Eliminar", peligro: true })) return false;
    removePostFromDay(date, postId);
    if (post && !enCola) ofrecerDeshacer("Publicación eliminada", () => onUpdateCal(calId, ponerEnDia(calVivo.current, date, post)));
    return true;
  };

  const togglePostSelection = (postId) => {
    setSelectedPosts((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const bulkDelete = async () => {
    if (selectedPosts.size === 0) return;
    const label = selectedPosts.size === 1 ? "1 publicación" : `${selectedPosts.size} publicaciones`;
    if (!await preguntar(`¿Eliminar ${label}?`, { si: "Eliminar", peligro: true })) return;
    const ahora = calVivo.current; // lo de ahora, no lo de antes de preguntar
    const snapshot = (ahora.days || []).map((d) => ({ ...d, posts: [...(d.posts || [])] }));
    const newDays = (ahora.days || []).map((d) => ({
      ...d,
      posts: (d.posts || []).filter((p) => !selectedPosts.has(p.id)),
    }));
    onUpdateCal(calId, { ...ahora, days: newDays });
    ofrecerDeshacer("Publicaciones eliminadas", () => onUpdateCal(calId, { ...calVivo.current, days: snapshot }));
    setSelectedPosts(new Set());
    setSelectionMode(false);
  };

  const undoLastAction = () => {
    if (!undoRef.current) return;
    clearTimeout(undoRef.current.reloj);
    // De otro mes ya no: `deshacer` escribe sobre el calendario abierto.
    if (undoRef.current.de === calId) undoRef.current.deshacer();
    undoRef.current = null;
    setUndoVisible(false);
  };

  const togglePublished = (date, post) => {
    const newStatus = post.status === "published" ? "approved" : "published";
    updatePost(date, { ...post, status: newStatus });
  };

  const sortedPosts = ordenarPorHora;

  // Lo que le falta a una publicación por su formato (lib/reglasFormato.js); el texto en la pieza, sólo si aún no tiene
  // su archivo (con la pieza hecha ya no sirve: el texto está dentro). La regla vive en lib/camposTexto.js: la lee
  // también el conector de Claude (escribir_textos).
  const textosQueFaltan = (textos, p) => textos.textosQueFaltan(p);

  // «Generar con IA» de la vista Lista: lo que le falta a ESA publicación, por el motor de ideas (modo «campos», en
  // diferido). Con un archivo subido, primero la IA lo MIRA («Escribir a partir del contenido»: el motor no ve
  // imágenes) y después el motor completa lo que siga vacío (el guion). Sólo rellena.
  const generateSinglePostContent = async (post, day) => {
    setGenSingleLoading((p) => ({ ...p, [post.id]: true }));
    try {
      let base = post;
      if (tieneContenido(post)) {
        const propuesta = await escribirDesdeContenido(client, post, { calendar: cal, fecha: day.date });
        base = rellenarDesdeContenido(post, propuesta).post;
      }
      const textos = await import("../lib/escribirTextos");
      const faltan = textosQueFaltan(textos, base);
      if (faltan.length) {
        const porId = await textos.escribirLoQueFalta(client.dbId || client.id, cal, [{ post: base, day, campos: faltan }]);
        if (porId.has(post.id)) base = { ...base, ...textos.aplicarCampos(base, porId.get(post.id)).cambios };
      }
      const newDays = (cal.days || []).map((d) =>
        d.date !== day.date ? d : { ...d, posts: d.posts.map((p) => (p.id !== post.id ? p : { ...p, ...base, id: p.id })) }
      );
      onUpdateCal(calId, { ...cal, days: newDays });
    } catch (e) {
      setSyncStatus("Error al generar: " + e.message);
      setTimeout(() => setSyncStatus(""), 6000);
    }
    setGenSingleLoading((p) => ({ ...p, [post.id]: false }));
  };

  // «Reintentar» lo que quedó a medias es «Completar los textos que faltan» otra vez: sólo escribe lo vacío.
  const retryIncomplete = () => {
    setIncompleteInfo(null);
    void generateScripts();
  };

  // El calendario ya no se copia a ningún sitio al compartirlo: el
  // enlace apunta a la misma fila que edita la agencia, así que el
  // cliente ve siempre la versión actual sin volver a enviarlo.
  // Con «Programar al aprobar», al abrir el envío se preparan las piezas (JPEG y 4:5) en segundo plano: el servidor
  // las programa al aprobar y no puede convertir imágenes (lib/prepararEnvio.js, en diferido).
  const calActual = useRef(cal);
  calActual.current = cal;
  const preparandoEnvio = useRef(false);
  const prepararEnvio = async () => {
    if (!alAprobar || preparandoEnvio.current || !redesDelCliente.length) return;
    preparandoEnvio.current = true;
    try {
      const texto = await (await import("../lib/prepararEnvio")).prepararEnvioDelMes({
        cal, ahora: () => calActual.current, cola, redesDelCliente, clienteDb, colorMarca: client?.primaryColor,
        avisar: setSyncStatus, guardar: (nuevo) => onUpdateCal(calId, nuevo),
      });
      if (texto) { setSyncStatus(texto); setTimeout(() => setSyncStatus(""), 9000); }
    } catch { /* sin preparar: el aviso de la campana dirá qué falta al aprobar */ }
    preparandoEnvio.current = false;
  };

  const sendToClient = async () => {
    void prepararEnvio();
    if (cal.shareToken) {
      abrirCapa("aprobacion");
      return;
    }
    setShareWorking(true);
    try {
      const token = await shareCalendar(cal.id);
      onUpdateCalLocal(calId, { ...cal, shareToken: token, shareEnabled: true });
      abrirCapa("aprobacion");
    } catch (e) {
      setSyncStatus(`No se pudo generar el enlace: ${e.message}. Usa «HTML» para enviarlo como archivo.`);
      setTimeout(() => setSyncStatus(""), 8000);
    }
    setShareWorking(false);
  };

  // Al copiar el enlace o el mensaje, lo que el cliente va a ver queda ENVIADO (`enviadoAt`): de ahí sale sola la
  // etapa «Cliente». El mes apunta además que ya se mandó con esta regla (`opciones.enviadoAt`), y desde entonces deja
  // de valer el respaldo de «con enlace = con el cliente».
  const marcarEnvio = () => {
    const days = marcarEnviadas(cal.days, { revisionInterna: Boolean(client?.revisionInterna) });
    if (days === cal.days && cal.opciones?.enviadoAt) return;
    onUpdateCal(calId, { ...cal, days, opciones: { ...(cal.opciones || {}), enviadoAt: cal.opciones?.enviadoAt || new Date().toISOString() } });
  };

  const changeShare = async (enabled) => {
    setShareWorking(true);
    try {
      await setShareEnabled(cal.id, enabled);
      onUpdateCalLocal(calId, { ...cal, shareEnabled: enabled });
      setSyncStatus(enabled ? "Enlace reactivado." : "Enlace revocado.");
      setTimeout(() => setSyncStatus(""), 4000);
    } catch (e) {
      setSyncStatus(`No se pudo cambiar el enlace: ${e.message}`);
      setTimeout(() => setSyncStatus(""), 6000);
    }
    setShareWorking(false);
  };

  const movePost = async (postId, sourceDate, targetDate, { sinDeshacer = false } = {}) => {
    // Lo que está en la cola se mueve con ella (el servidor reprograma al guardar: `resincronizarCalendario`).
    // Dos casos no: lo que ya salió o está saliendo no cambia de día, y a un momento que ya pasó saldría AL
    // INSTANTE en el siguiente minuto del cron, que no es lo que se quiere al arrastrar.
    const filasDelPost = cola.filter((f) => f.postId === postId);
    if (filasDelPost.some((f) => ["procesando", "publicada"].includes(f.estado))) {
      setSyncStatus("Esa publicación ya salió (o está saliendo): no se mueve de día.");
      setTimeout(() => setSyncStatus(""), 5000);
      return;
    }
    const programadas = filasDelPost.filter((f) => f.estado === "programada");
    if (programadas.length) {
      const post = (cal.days || []).find((d) => d.date === sourceDate)?.posts.find((p) => p.id === postId);
      const nuevo = momentoPublicacion(targetDate, post?.publishTime);
      if (nuevo && Date.parse(nuevo) < Date.now()
        && !await preguntar("Está programada y esa fecha ya pasó: si la mueves, saldrá en el próximo minuto. ¿Moverla igual?", { si: "Moverla" })) return;
      setSyncStatus(`La programación se mueve con ella: sale el ${Number(targetDate.slice(8))}.`);
      setTimeout(() => setSyncStatus(""), 5000);
    }
    // A otro mes lo mueve el servidor, con su aprobación, su cola y lo demás.
    if (targetDate.slice(0, 7) !== mesDelCal) {
      void onMoverAOtroMes?.(postId, targetDate);
      return;
    }
    const ahora = calVivo.current;
    let days = [...(ahora.days || [])];
    const sourceDay = days.find((d) => d.date === sourceDate);
    const post = sourceDay?.posts.find((p) => p.id === postId);
    if (!post) return;

    days = days.map((d) => {
      if (d.date === sourceDate) return { ...d, posts: d.posts.filter((p) => p.id !== postId) };
      if (d.date === targetDate) return { ...d, posts: [...(d.posts || []), post] };
      return d;
    });

    if (!days.find((d) => d.date === targetDate)) {
      const tdd = new Date(targetDate + "T12:00:00");
      days = [...days, { date: targetDate, dayName: DAYS[tdd.getDay()], weekNumber: semanaDelMes(targetDate), category: "", posts: [post] }];
      days.sort((a, b) => a.date.localeCompare(b.date));
    }

    onUpdateCal(calId, { ...ahora, days });
    // Soltarla en el día de al lado es fácil en el teléfono: se puede volver sin buscarla.
    if (!sinDeshacer && !programadas.length) ofrecerDeshacer(`Movida al ${Number(targetDate.slice(8))}`, () => movePost(postId, targetDate, sourceDate, { sinDeshacer: true }));
  };

  /**
   * «Duplicar a otro día»: una copia nueva y pendiente (lib/subir.js) en esa fecha; en otro mes, en su cajón (lo
   * crea si no existe). La original no se toca. → la copia, o null si no se pudo.
   */
  const duplicarPost = async (post, fecha) => {
    const copia = copiaDePublicacion(post, uid());
    try {
      if (fecha.slice(0, 7) === mesDelCal) onUpdateCal(calId, ponerEnDia(cal, fecha, copia));
      else if (onLlevarAlCalendario) await onLlevarAlCalendario(fecha, copia);
      else throw new Error("Ese día es de otro mes: ábrelo y duplícala desde allí.");
      setSyncStatus(`Duplicada al ${Number(fecha.slice(8))}${fecha.slice(0, 7) === mesDelCal ? "" : ` de ${MONTHS[Number(fecha.slice(5, 7)) - 1]}`}. Ábrela y pulsa «Otra versión» para darle otro diseño.`);
      setTimeout(() => setSyncStatus(""), 7000);
      return copia;
    } catch (e) {
      onAviso?.(`No se pudo duplicar: ${e.message}`);
      return null;
    }
  };

  const saveMetaEdit = () => {
    const updatedConcepts = metaForm.weekConcepts;
    // El nombre de cada semana se copia a sus días por la FILA de la rejilla
    // (lunes a domingo): un día añadido a mano llevaba `weekNumber: 1`
    // fuera cual fuera su semana.
    const newDays = (cal.days || []).map((d) => ({
      ...d,
      concept: updatedConcepts[semanaDelMes(d.date) - 1] || "",
    }));
    // La estrategia sólo se toca si el formulario la trae (`undefined`: abierto antes de existir la pestaña).
    const opciones = metaForm.estrategia === undefined ? cal.opciones : (() => {
      const { estrategia: _antes, ...resto } = cal.opciones || {};
      const nueva = limpiarEstrategia(metaForm.estrategia);
      return nueva ? { ...resto, estrategia: nueva } : resto;
    })();
    onUpdateCal(calId, {
      ...cal,
      campaign: metaForm.campaign,
      weekConcepts: updatedConcepts,
      offers: metaForm.offers || "",
      promoCode: metaForm.promoCode || "",
      visualReferences: metaForm.visualReferences || [],
      ...(opciones ? { opciones } : {}),
      days: newDays,
    });
    cerrarCapa();
  };

  // «Crear lo que falta»: Crear → Galería de este cliente, en «Producir en lote» → «Mes completo» con ESTE mes.
  const producirEnLote = () => {
    const ruta = analizarRuta();
    navegar(`${construirRuta({ cliente: ruta.cliente, pestana: "crear", seccion: "galeria" })}?lote=mes&mes=${mesDelCal}`);
  };

  const generateScripts = async () => {
    if (genLoading) return;
    setGenLoading(true);
    setGenProgress(0);
    setGenStatus("Preparando...");
    setDebugLog([]);
    addDebug("Inicio de generación por fases");

    try {
      // Todo por el motor de ideas del servidor: lee él la marca (el cerebro, el catálogo, el estudio de mercado y la
      // ficha del cliente), así que aquí ya no se carga el ADN.
      let currentDays = cal.days || [];
      const BATCH = 6;

      // ── FASE 1: Ideas para publicaciones sin idea ──
      // Por el MISMO motor que «Planificar mes» y «Producir en lote» (lib/ideaPublicacion.js): cada una con su formato,
      // su tipo y su matriz y la estrategia del mes; vuelve con idea, qué se ve, texto de la pieza o guion, caption,
      // hashtags y forma. Sólo rellena lo vacío.
      // En diferido: el motor de ideas sólo se baja al pulsar (la carga inicial tiene tope).
      const { casillasSinIdea, estrategiaDelCalendario, ideasDelPlan, rellenarConIdea } = await import("../lib/ideaPublicacion");
      const casillas = casillasSinIdea({ ...cal, days: currentDays });
      if (casillas.length) {
        addDebug(`Fase 1: ${casillas.length} publicaciones sin idea`);
        const porId = {};
        let usados = currentDays.flatMap((d) => (d.posts || []).map((p) => String(p.title || p.idea || "").trim().slice(0, 80))).filter(Boolean).slice(0, 30);
        const semilla = Math.floor(Math.random() * 1000);
        for (let desde = 0; desde < casillas.length; desde += BATCH) {
          setGenStatus(`Fase 1 — Ideas ${desde + 1}-${Math.min(desde + BATCH, casillas.length)} de ${casillas.length}…`);
          setGenProgress(Math.round((desde / casillas.length) * 25));
          const r = await ideasDelPlan(client.dbId || client.id, { casillas, estrategia: estrategiaDelCalendario(cal), usados: usados.slice(0, 30), semilla, desde, tamano: BATCH });
          for (const idea of r.ideas ?? []) {
            porId[idea.clave] = idea;
            usados = [idea.titular || idea.titulo, ...usados].filter(Boolean);
          }
          addDebug(`Fase 1 tanda: ${(r.ideas ?? []).length} ideas`);
        }
        currentDays = currentDays.map((d) => ({
          ...d,
          posts: (d.posts || []).map((p) => (porId[p.id] ? { ...p, ...rellenarConIdea(p, porId[p.id]).cambios } : p)),
        }));
        onUpdateCal(calId, { ...cal, days: currentDays });
        addDebug(`Fase 1 completa: ${Object.keys(porId).length} ideas generadas`);
      } else {
        addDebug("Fase 1: todas las publicaciones ya tienen idea");
      }

      // ── FASE 2: lo que le falta a cada publicación con idea (guion, caption, texto de la pieza, hashtags) ──
      // Por el MISMO motor (modo «campos», lib/escribirTextos.js): con lo ya escrito delante, la regla de cada formato
      // (una historia no lleva guion ni caption; un reel, texto en la pieza; los hashtags, aparte) y la estrategia del
      // mes. Sólo rellena.
      const textos = await import("../lib/escribirTextos");
      const pedidos = currentDays.flatMap((d) => (d.posts || [])
        .filter((p) => (p.idea || "").trim() && p.status !== "published" && textosQueFaltan(textos, p).length)
        .map((p) => ({ post: p, day: d, campos: textosQueFaltan(textos, p) })));
      if (pedidos.length) {
        addDebug(`Fase 2: ${pedidos.length} publicaciones con textos por escribir`);
        let porId = new Map();
        try {
          porId = await textos.escribirLoQueFalta(client.dbId || client.id, { ...cal, days: currentDays }, pedidos, {
            alProgresar: (i, total) => {
              setGenStatus(`Fase 2 — Textos ${i + 1}-${Math.min(i + 6, total)} de ${total}…`);
              setGenProgress(25 + Math.round((i / total) * 70));
            },
          });
        } catch (e) {
          // Lo que ya llegó se pone igual: no se paga dos veces.
          porId = e.parcial ?? porId;
          addDebug(`Fase 2 cortada: ${e.message}`);
          if (!porId.size) throw e;
        }
        currentDays = textos.conTextos(currentDays, porId);
        onUpdateCal(calId, { ...cal, days: currentDays });
        addDebug(`Fase 2 completa: ${porId.size} publicaciones escritas`);
      } else {
        addDebug("Fase 2: no falta ningún texto");
      }

      // ── Resultado final ──
      const stillIncomplete = currentDays.flatMap((d) => (d.posts || []).filter((p) => p.status !== "published" && textos.camposQueFaltan(p).some((c) => c !== "textoPieza" && c !== "hashtags")));
      if (stillIncomplete.length > 0) {
        setIncompleteInfo({ count: stillIncomplete.length });
        addDebug(`${stillIncomplete.length} posts quedaron incompletos`);
      }

      setGenProgress(100);
      setGenStatus("Listo — contenido generado por fases");
      addDebug("Generación por fases completada");
      setTimeout(() => { setGenLoading(false); setGenStatus(""); setGenProgress(0); }, 2000);
    } catch (e) {
      addDebug("ERROR: " + e.message);
      setGenStatus("Error: " + e.message);
      setTimeout(() => { setGenLoading(false); setGenStatus(""); setGenProgress(0); }, 4000);
    }
  };

  return (
    <div className={viewMode === "grid" ? "cal-vista-mes" : undefined} style={{ paddingBottom: sidePanel ? 0 : 80 }}>
      {/* Edit calendar meta modal */}
      {capa === "meta" && <EditMetaDialog metaForm={metaForm} setMetaForm={setMetaForm} onSave={saveMetaEdit} onClose={cerrarCapa} tabInicial={metaTab} semanas={semanasMes} aviso={metaAviso} client={client} />}

      {capa === "plan" && (
        <Suspense fallback={null}>
          <PlanSemanal client={client} diaInicial={diaPlan} onGuardar={onGuardarPlan} onClose={cerrarCapa} />
        </Suspense>
      )}

      {capa === "fechas" && (
        <Suspense fallback={null}>
          <FechasEspecialesDialog client={client} year={cal.year} month={cal.month} onGuardar={onGuardarFechas} onClose={cerrarCapa} />
        </Suspense>
      )}

      {capa === "programarAprobadas" && (
        <Suspense fallback={null}>
          <ProgramarAprobadas
            candidatas={candidatas}
            redesDelCliente={redesDelCliente}
            onProgramar={programarAprobadas}
            onAbrir={abrirDesdeLista}
            onClose={cerrarCapa}
          />
        </Suspense>
      )}

      {capa === "vistaMes" && (
        <Suspense fallback={<div className="panel-cargando" role="status">Abriendo la vista previa del mes…</div>}>
          <VistaMes
            client={client}
            cal={cal}
            cola={cola}
            estadoRedes={redes}
            soloLectura={Boolean(yoActual()?.soloLectura)}
            inicial={vistaVolver}
            onAbrirPost={abrirDesdeLista}
            onProgramar={programarAprobadas}
            onCambiarPost={updatePost}
            onClose={() => { setVistaVolver(null); cerrarCapa(); }}
          />
        </Suspense>
      )}

      {capa === "exportar" && (
        <Suspense fallback={null}>
          <ExportarContenido cal={cal} client={client} calName={calName} onError={setGenStatus} onClose={cerrarCapa} />
        </Suspense>
      )}

      {/* El mes ya lo dice el navegador de arriba (‹ Octubre 2026 ›), y las
          cifras —aprobadas, por aprobar, a medias— la cabecera del cliente.
          Aquí va la campaña: la del mes, la de cada semana y las fechas. */}
{/* En el teléfono la campaña y la temporada van plegadas en una fila (docs/auditoria-movil-2026-12.md): eran una
          pantalla entera antes de la primera publicación. */}
      <EnvolturaTelefono activo={telefono && !negocio} titulo="Este mes: campaña y fechas">
      {!negocio && <CampanaMes
        cal={cal}
        conceptos={conceptos}
        fechas={fechasMes}
        hoy={fechaEnZona()}
        soloLectura={Boolean(yoActual()?.soloLectura)}
        sugiriendo={nombrando}
        error={errorNombres}
        onEditar={(tab) => abrirMeta(tab)}
        onSugerir={sugerirNombres}
        onFechas={() => abrirCapa("fechas")}
      />}
      {!negocio && <Suspense fallback={null}><AvisoTemporada key={client?.id} client={client} /></Suspense>}
      </EnvolturaTelefono>

      <RepeticionesMes
        pendientes={repeticiones}
        hechas={repetidasHechas}
        soloLectura={Boolean(yoActual()?.soloLectura)}
        escribiendo={genLoading}
        onAnadir={anadirRepeticiones}
        onOmitir={omitirRepeticiones}
        onNoRepetir={noRepetirMas}
        onEscribir={() => { setRepetidasHechas(0); void generateScripts(); }}
        onCerrarHechas={() => setRepetidasHechas(0)}
      />

      {/* Barra de herramientas: acción primaria, conmutador de vista y el
          resto agrupado. Antes eran siete botones idénticos que mezclaban
          la acción principal con un visor de registros de desarrollo. */}
      <div className="toolbar" data-negocio={negocio || undefined}>
        {/* «Preparar el mes»: el ASISTENTE DEL MES (estrategia → plan → ideas → diseñar → revisar y enviar). Se abre en el
            paso que le toca al mes; lo que se hizo queda en el calendario y lo retoma cualquiera del equipo. */}
        {(negocio || principal === "preparar") && (
          <button className={negocio ? "btn btn-accent" : "btn btn-primary"} onClick={() => (negocio ? setCapa("planear") : abrirAsistente())} disabled={Boolean(yoActual()?.soloLectura)}>
            <Icon name="sparkles" size={18} />
            {genLoading ? genStatus : negocio ? "Planear" : "Preparar el mes"}
          </button>
        )}
        {!negocio && principal === "enviar" && (
          <button className="btn btn-primary" onClick={sendToClient}><Icon name="send" size={18} /> Enviar al cliente</button>
        )}
        {!negocio && principal === "programar" && (
          <button className="btn btn-primary" onClick={() => abrirCapa("programarAprobadas")}><Icon name="clock" size={18} /> Programar lo aprobado</button>
        )}

        <div className="segmented" role="group" aria-label="Vista del calendario" style={{ width: "auto", flexShrink: 0 }}>
          {telefono ? (
            <button type="button" className={`segmented-btn ${viewMode === "agenda" ? "active" : ""}`} aria-pressed={viewMode === "agenda"} onClick={() => setViewMode("agenda")}>
              <Icon name="list" size={16} /> Agenda
            </button>
          ) : (
            <button type="button" className={`segmented-btn ${viewMode === "list" ? "active" : ""}`} aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
              <Icon name="list" size={16} /> Lista
            </button>
          )}
          <button
            type="button"
            className={`segmented-btn ${viewMode === "grid" ? "active" : ""}`}
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
          >
            <Icon name="grid" size={16} /> Mes
          </button>
        </div>

        <span className="toolbar-spacer" />

        {/* B3: «Ver el mes», «Seleccionar», «Lo mejor», «Ideas» y la acción que no es la principal viven en «···». En
            pantallas anchas, Ideas y Ver el mes siguen a la vista (caben): son de todos los días. */}
        {!negocio && <button className="btn btn-secondary toolbar-ancho" onClick={abrirVistaMes} disabled={virtual} aria-label="Ver el mes como se verá" title="La cuadrícula del perfil, el feed y lo que falta: y programar de una vez lo que está listo">
          <Icon name="image" size={18} /> <span>Ver el mes</span>
        </button>}
        {!negocio && <button className="btn btn-secondary toolbar-ancho" onClick={() => setCapa((c) => (c === "banco" ? null : "banco"))} aria-expanded={capa === "banco"} aria-label={`Ideas: el banco de ideas, ${ideasBank.length} guardadas`}>
          <Icon name="bulb" size={18} /> <span>Ideas{ideasBank.length ? ` · ${ideasBank.length}` : ""}</span>
        </button>}

        <OverflowMenu
          items={[
            !negocio && principal !== "preparar" && !yoActual()?.soloLectura && { icon: "sparkles", label: "Preparar el mes", onClick: () => abrirAsistente() },
            !negocio && principal !== "enviar" && !virtual && { icon: "send", label: "Enviar al cliente", onClick: sendToClient },
            !negocio && !virtual && { icon: "image", label: "Ver el mes como se verá", onClick: abrirVistaMes },
            !negocio && { icon: "bulb", label: `Ideas${ideasBank.length ? ` (${ideasBank.length})` : ""}`, onClick: () => setCapa((c) => (c === "banco" ? null : "banco")) },
            !negocio && { icon: "eye", label: "Lo mejor de su competencia", onClick: () => setCapa((c) => (c === "inspiracion" ? null : "inspiracion")) },
            !negocio && { icon: "checkSquare", label: selectionMode ? "Dejar de seleccionar" : "Seleccionar varias", onClick: () => { setSelectionMode((v) => !v); setSelectedPosts(new Set()); } },
            !negocio && { sep: true },
            negocio && !virtual && { icon: "image", label: "Ver cómo se verá", onClick: abrirVistaMes },
            negocio && { icon: "bulb", label: `Mis ideas guardadas${ideasBank.length ? ` (${ideasBank.length})` : ""}`, onClick: () => setCapa((c) => (c === "banco" ? null : "banco")) },
            negocio && !virtual && { icon: "send", label: "Que alguien lo revise antes", onClick: sendToClient },
            negocio && { icon: "checkSquare", label: selectionMode ? "Dejar de escoger" : "Escoger varias", onClick: () => { setSelectionMode((s) => !s); setSelectedPosts(new Set()); } },
            // La segunda entrada al contenido para pauta (CampanaProducto.jsx): tres piezas de un producto, listas para anunciar.
            !apagada("anuncios") && !yoActual()?.soloLectura && { icon: "megaphone", label: "Campaña de un producto", onClick: () => setCapa("campana") },
            { icon: "pencil", label: negocio ? "Tema y ofertas del mes" : "Editar el mes", onClick: () => abrirMeta("general") },
            // El plan semanal y las fechas especiales son de la MARCA (fase 7): viven en Marca. Aquí quedan sus accesos
            // directos de siempre: la barra de los días (el plan) y la tarjeta de la campaña (las fechas del mes).
            // Revisar las ideas, diseñar las que ya hay, los guiones para grabar, completar los textos y revisar el mes
            // viven en el asistente del mes («Preparar el mes»): el menú se queda con lo que no es el flujo del mes.
            client?.driveFolder && !virtual && { icon: "upload", label: "Guardar el mes en Drive", onClick: () => abrirCapa("drive") },
            { icon: "copy", label: "Exportar ideas y descripciones", onClick: () => abrirCapa("exportar") },
            esAdmin() && !(negocio && virtual) && { sep: true },
            // El registro de lo que hace la IA al escribir: para quien administra (era un resto interno a la vista de todos).
            esAdmin() && !negocio && { icon: "terminal", label: capa === "diagnostico" ? "Ocultar diagnóstico" : "Ver diagnóstico", onClick: () => setCapa((c) => (c === "diagnostico" ? null : "diagnostico")) },
            // Borrar un mes entero es de quien administra (el servidor lo
            // exige). Desde el calendario se borran publicaciones, no meses.
            esAdmin() && !virtual && { icon: "trash", label: "Borrar el mes entero", danger: true, onClick: async () => {
              if (await preguntar(`¿Borrar ${MONTHS[cal.month].toLowerCase()} ${cal.year} entero, con todas sus publicaciones, aprobaciones y conversaciones? Esta acción no se puede deshacer.`, { si: "Borrar el mes", peligro: true })) onDeleteCal(calId);
            } },
          ].filter(Boolean)}
        />
      </div>

      {/* Publicar: sólo si el cliente tiene alguna cuenta conectada. Lo
          aprobado se programa de una vez, y «Programar al aprobar» está a
          la vista: antes vivía escondido en el diálogo de enviar. */}
      {redesDelCliente.length > 0 && (!negocio || candidatas.length > 0) && (
        <div className="barra-publicar">
          <span className="barra-publicar-texto">
            <Icon name="clock" size={16} />
            {negocio
              ? `${candidatas.length} ${candidatas.length === 1 ? "lista" : "listas"} sin fecha de salida`
              : sinAprobar
              ? `${EsteCliente()} no aprueba antes de publicar`
              : candidatas.length
                ? `${candidatas.length} ${candidatas.length === 1 ? "aprobada" : "aprobadas"} sin programar`
                : "Nada aprobado pendiente de programar"}
          </span>
          {candidatas.length > 0 && (!sinAprobar || negocio) && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => abrirCapa("programarAprobadas")}>
              {negocio ? "Programarlas" : "Programar lo aprobado"}
            </button>
          )}
          {/* Para los clientes que no revisan: lo que ya está listo (pieza, hora y texto), sin pedir la aprobación. */}
          {!virtual && !negocio && (
            <button type="button" className={`btn btn-sm ${sinAprobar ? "btn-primary" : "btn-secondary"}`} onClick={abrirVistaMes}>
              Ver y programar lo listo
            </button>
          )}
          <span className="interruptor-corto">
            <span id={`auto-${calId}`}>{negocio ? "Programarlas solas al marcarlas listas" : "Programar al aprobar"}</span>
            <Interruptor
              etiquetadoPor={`auto-${calId}`}
              encendido={alAprobar}
              disabled={!onPersistClient}
              onCambiar={(si) => cambiarAlAprobar(si)}
              titulo={`Para todos los meses de ${esteCliente()}: la pieza final aprobada entra sola en la cola (una idea, nunca)`}
            />
          </span>
          <a className="barra-publicar-enlace" href="/produccion" onClick={(e) => { e.preventDefault(); navegar("/produccion"); }}>
            Ver la cola
          </a>
        </div>
      )}

      {/* Generation progress */}
      {genLoading && genProgress > 0 && (
        <div style={{ marginBottom: "var(--sp-3)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--fs-2xs)", color: "var(--text-muted)", marginBottom: "var(--sp-1)" }}>
            <span id="gen-progress-label">{genStatus}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--sp-2)" }}>
              <span className="badge" style={{ background: "var(--accent-soft)", color: "var(--accent)", fontSize: "var(--fs-3xs)" }} title="Se cambia en Ajustes → Inteligencia artificial">
                {etiquetaIA(configIA)}
              </span>
              {genProgress}%
            </span>
          </div>
          <div
            className="progress-bar"
            role="progressbar"
            aria-labelledby="gen-progress-label"
            aria-valuenow={genProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="progress-fill" style={{ width: `${genProgress}%` }} />
          </div>
        </div>
      )}

      {/* Anuncia el avance a lectores de pantalla sin robar el foco */}
      <div role="status" aria-live="polite" className="sr-only">{genLoading ? genStatus : ""}</div>

      {/* Debug panel */}
      {capa === "diagnostico" && (
        <div style={{ background: "#080d16", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "var(--sp-3)", marginBottom: "var(--sp-3)", maxHeight: 220, overflowY: "auto", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--sp-2)", marginBottom: "var(--sp-2)" }}>
            <h3 style={{ fontSize: "var(--fs-2xs)", color: "var(--success)", fontWeight: 700 }}>Registro de diagnóstico</h3>
            <button className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => setDebugLog([])}>Limpiar</button>
          </div>
          {debugLog.length === 0 && <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)" }}>Sin registros. Genera contenido para ver el detalle.</p>}
          {debugLog.map((log, i) => (
            <p key={i} style={{ fontSize: "var(--fs-2xs)", lineHeight: 1.6, color: log.msg.startsWith("ERROR") ? "#FF8A85" : log.msg.startsWith("WARN") ? "#FFC166" : "var(--text-dim)", marginBottom: 2 }}>
              <span style={{ color: "var(--text-faint)" }}>[{log.time}]</span> {log.msg}
            </p>
          ))}
        </div>
      )}

      {/* Filters. Plegados por defecto: cuatro filas de chips empujaban la
          primera publicación fuera de la pantalla en móvil. Cada grupo es un
          role="group" con nombre y cada chip expone aria-pressed en lugar de
          depender sólo del color. */}
      {!negocio && viewMode !== "agenda" && <div className="filters-panel">
        <button
          type="button"
          className="filters-summary"
          aria-expanded={filtersOpen}
          aria-controls="panel-filtros"
          onClick={() => setFiltersOpen((f) => !f)}
        >
          <span>Filtros{activeFilterCount > 0 && <span className="sr-only">, {activeFilterCount} activos</span>}</span>
          <span style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)" }}>
            {activeFilterCount > 0 && <span className="filters-count" aria-hidden="true">{activeFilterCount}</span>}
            <Icon name={filtersOpen ? "chevronUp" : "chevronDown"} size={18} />
          </span>
        </button>

        {filtersOpen && (
          <div id="panel-filtros" className="filters-body">
      <div className="filter-bar" role="group" aria-label="Filtrar por estado">
        <span className="filter-bar-label" aria-hidden="true">Estado</span>
        <button className={`filter-chip ${filterStatus === "all" ? "active" : ""}`} aria-pressed={filterStatus === "all"} onClick={() => setFilterStatus("all")}>Todos</button>
        {Object.entries(STATUSES).map(([k, st]) => (
          <button key={k} className={`filter-chip ${filterStatus === k ? "active" : ""}`} aria-pressed={filterStatus === k} onClick={() => setFilterStatus(k)}>{st.label}</button>
        ))}
      </div>
      {miembros.length > 1 && (
        <div className="filter-bar" role="group" aria-label="Filtrar por quién la lleva">
          <span className="filter-bar-label" aria-hidden="true">Lo lleva</span>
          <button className={`filter-chip ${filterPersona === "all" ? "active" : ""}`} aria-pressed={filterPersona === "all"} onClick={() => setFilterPersona("all")}>Todos</button>
          <button className={`filter-chip ${filterPersona === "mias" ? "active" : ""}`} aria-pressed={filterPersona === "mias"} onClick={() => setFilterPersona("mias")}>Mías</button>
          {miembros.filter((m) => m.userId !== yoActual()?.id).map((m) => (
            <button key={m.userId} className={`filter-chip ${filterPersona === m.userId ? "active" : ""}`} aria-pressed={filterPersona === m.userId} onClick={() => setFilterPersona(m.userId)}>{m.nombre}</button>
          ))}
        </div>
      )}
      <div className="filter-bar" role="group" aria-label="Filtrar por formato">
        <span className="filter-bar-label" aria-hidden="true">Formato</span>
        <button className={`filter-chip ${filterFormat === "all" ? "active" : ""}`} aria-pressed={filterFormat === "all"} onClick={() => setFilterFormat("all")}>Todos</button>
        {Object.entries(FORMATS).map(([k, f]) => (
          <button key={k} className={`filter-chip ${filterFormat === k ? "active" : ""}`} aria-pressed={filterFormat === k} onClick={() => setFilterFormat(k)}>
            <Icon name={FORMAT_ICONS[k]} size={14} /> {f.label}
          </button>
        ))}
      </div>
      {weeks.length > 1 && (
        <div className="filter-bar" role="group" aria-label="Filtrar por semana">
          <span className="filter-bar-label" aria-hidden="true">Semana</span>
          <button className={`filter-chip ${filterWeek === "all" ? "active" : ""}`} aria-pressed={filterWeek === "all"} onClick={() => setFilterWeek("all")}>Todas</button>
          {weeks.map((w) => (
            <button key={w} className={`filter-chip ${filterWeek === String(w) ? "active" : ""}`} aria-pressed={filterWeek === String(w)} onClick={() => setFilterWeek(String(w))}>
              Semana {w}
            </button>
          ))}
        </div>
      )}
      <div className="filter-bar" role="group" aria-label="Filtrar por día de la semana">
        <span className="filter-bar-label" aria-hidden="true">Día</span>
        <button className={`filter-chip ${filterDOW === "all" ? "active" : ""}`} aria-pressed={filterDOW === "all"} onClick={() => setFilterDOW("all")}>Todos</button>
        {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
          <button key={dow} className={`filter-chip ${filterDOW === String(dow) ? "active" : ""}`} aria-pressed={filterDOW === String(dow)} onClick={() => setFilterDOW(String(dow))}>
            {DAYS[dow]}
          </button>
        ))}
      </div>

            {activeFilterCount > 0 && (
              <button
                className="btn btn-ghost btn-sm"
                style={{ marginTop: "var(--sp-2)" }}
                onClick={() => { setFilterStatus("all"); setFilterFormat("all"); setFilterWeek("all"); setFilterDOW("all"); }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </div>}

      {/* Counter */}
      {activeFilterCount > 0 && (
        <p role="status" aria-live="polite" style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)", padding: "var(--sp-1) 0 var(--sp-2)" }}>
          Mostrando {filteredDays.reduce((a, d) => a + d.posts.length, 0)} de {totalPosts} publicaciones
        </p>
      )}

      {/* Bulk selection toolbar */}
      {selectionMode && (
        <div className="notice" style={{ display: "flex", alignItems: "center", gap: "var(--sp-3)", background: "var(--accent-soft)", border: "1px solid var(--accent-line)", justifyContent: "space-between" }}>
          <span style={{ fontSize: "var(--fs-xs)", fontWeight: 600 }}>
            {selectedPosts.size > 0
              ? `${selectedPosts.size} seleccionada${selectedPosts.size > 1 ? "s" : ""}`
              : "Selecciona publicaciones"}
          </span>
          <span style={{ display: "flex", gap: "var(--sp-2)" }}>
            {selectedPosts.size > 0 && (
              <button type="button" className="btn btn-danger btn-sm" onClick={bulkDelete}>
                <Icon name="trash" size={14} /> Eliminar
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSelectionMode(false); setSelectedPosts(new Set()); }}>
              Cancelar
            </button>
          </span>
        </div>
      )}

      {/* Undo toast */}
      {undoVisible && (
        <div className="notice notice-ok aviso-deshacer" role="status">
          <span style={{ fontSize: "var(--fs-xs)" }}>{undoVisible}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={undoLastAction}>
            <Icon name="undo" size={14} /> Deshacer
          </button>
        </div>
      )}

      {/* Incomplete posts warning */}
      {incompleteInfo && (
        <div className="notice notice-warn notice-action" role="alert">
          <span style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)" }}><Icon name="alert" size={18} /> {incompleteInfo.count} publicaciones quedaron sin generar</span>
          <button className="btn btn-secondary btn-sm" onClick={retryIncomplete} disabled={genLoading}>
            Reintentar
          </button>
        </div>
      )}

      {/* Approval sync status */}
      {syncStatus && (
        <p role="status" aria-live="polite" className="notice notice-ok">
          {syncStatus}
        </p>
      )}

      {/* Calendar + Ideas Bank layout */}
      <div className={`cal-layout${capa === "banco" || capa === "inspiracion" ? " bank-visible" : ""}`}>
      <div className="cal-layout-main">
      {(cal.days || []).some((d) => d.posts?.some((p) => p.format === "historia")) && (
        <div className="cal-tipos" role="group" aria-label="Qué ver del mes">
          {TIPOS_DEL_MES.map(([id, nombre]) => (
            <button key={id} type="button" aria-pressed={tipoVisto === id} onClick={() => setTipoVisto(id)}>
              {id !== "todo" && <Icon name={id === "feed" ? "grid" : "formatHistoria"} size={14} />} {nombre}
            </button>
          ))}
        </div>
      )}
      {/* Grid view */}
      {viewMode === "agenda" ? (
        <Suspense fallback={null}>
          <AgendaMovil
            key={mesDelCal}
            cal={tipoVisto === "todo" ? cal : { ...cal, days: (cal.days || []).map((d) => ({ ...d, posts: (d.posts || []).filter((p) => esDelTipo(p, tipoVisto)) })) }}
            cola={cola}
            hoy={fechaEnZona()}
            fechas={fechasDia}
            onAbrir={(post, day, pestana) => setSidePanel({ post, day, pestana })}
            onAnadir={yoActual()?.soloLectura ? null : (date) => setAddingPostDay(date)}
          />
        </Suspense>
      ) : viewMode === "grid" ? (
        <MonthGrid
          cal={{ ...cal, days: filteredDays }}
          cola={cola}
          miembros={miembros}
          onPostClick={(post, day) => setSidePanel({ post, day })}
          onMove={movePost}
          onAddPost={(date) => setAddingPostDay(date)}
          onDropFromBank={moveBankToCalendar}
          onDropInspiracion={capa === "inspiracion" ? (id, fecha) => llevarInspiracion.current?.(id, fecha) : undefined}
          ideasBank={banco.ideas}
          semana={semanaPlan}
          notas={client?.planSemanal?.v === 1 ? client.planSemanal.notas : client?.notasSemana}
          onEditarPlan={puedeEditarPlan ? (dow) => { setDiaPlan(dow); abrirCapa("plan"); } : undefined}
          vecinos={vecinos}
          onVecina={(calVecino, post) => onAbrirVecina?.(calVecino, post.id)}
          fechas={fechasDia}
          conceptos={conceptos}
          onEditarSemana={yoActual()?.soloLectura ? undefined : () => abrirMeta("weeks")}
        />
      ) : (
        /* List view: por semanas plegables (lib/semanas.js). Antes eran los
           treinta días seguidos, interminable en el teléfono. */
        (() => {
          const grupos = agruparPorSemana(filteredDays);
          const porDefecto = filterWeek !== "all"
            ? new Set(grupos.map((g) => g.numero))
            : new Set([semanaInicial(grupos, fechaEnZona())]);
          const abiertas = semanasAbiertas ?? porDefecto;
          const todas = grupos.length > 0 && grupos.every((g) => abiertas.has(g.numero));
          const alternar = (n) => setSemanasAbiertas(() => {
            const siguiente = new Set(abiertas);
            if (siguiente.has(n)) siguiente.delete(n); else siguiente.add(n);
            return siguiente;
          });
          const hoy = fechaEnZona();
          const tarjetaDia = (day) => {
            const isExpanded = expandedDay === day.date;
            return (
              <div key={day.date}>
                <div className="card">
                  {/* Antes era un <div onClick>: no recibía foco ni respondía a
                      Enter/Espacio. Ahora es un botón con aria-expanded. */}
                  <button
                    type="button"
                    className="day-row"
                    aria-expanded={isExpanded}
                    aria-controls={`dia-${day.date}`}
                    onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                  >
                    <span className="day-date" style={{ background: client.primaryColor || "var(--accent)", color: "#fff" }}>
                      <span className="day-date-dow">{(day.dayName || "").slice(0, 3).toUpperCase()}</span>
                      <span className="day-date-num">{(day.date || "").split("-")[2]}</span>
                    </span>

                    <span className="day-info">
                      <span className="day-title">
                        {day.dayName}
                        {(fechasDia.get(day.date) ?? (day.specialDate ? [{ nombre: day.specialDate }] : [])).map((f) => (
                          <span key={f.nombre} style={{ color: "var(--accent-alt)", marginLeft: "var(--sp-2)", fontSize: "var(--fs-2xs)" }}>{f.nombre}</span>
                        ))}
                      </span>
                      {day.concept && <span className="day-concept">{day.concept}</span>}
                    </span>

                    {/* En pantalla ancha estos chips se van a la derecha y
                        llenan el hueco que dejaba la fila. */}
                    <span className="day-chips">
                      {(day.posts || []).length === 0 ? (
                        <span className="day-empty">Sin publicaciones</span>
                      ) : (
                        sortedPosts(day.posts).map((p) => {
                          const f = FORMATS[p.format] || FORMATS.post;
                          const st = STATUSES[p.status || "pending"];
                          return (
                            <span
                              key={p.id}
                              className="badge"
                              style={{ background: f.color + "1F", color: f.color, border: `1px solid ${f.color}55` }}
                            >
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: st.text, flexShrink: 0 }} aria-hidden="true" />
                              <Icon name={FORMAT_ICONS[p.format] || "formatPost"} size={13} />
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.title || f.label}
                              </span>
                            </span>
                          );
                        })
                      )}
                    </span>

                    <Icon name={isExpanded ? "chevronUp" : "chevronDown"} size={18} style={{ color: "var(--text-faint)" }} />
                  </button>
                  {isExpanded && (
                    <div id={`dia-${day.date}`} style={{ padding: "0 var(--sp-3) var(--sp-3)", borderTop: "1px solid var(--border)" }}>
                      {sortedPosts(day.posts).map((post) => {
                        const f = FORMATS[post.format] || FORMATS.post;
                        const st = STATUSES[post.status || "pending"];
                        const isPublished = post.status === "published";
                        const isSelected = selectedPosts.has(post.id);
                        const postTitle = post.title || post.idea || f.label;
                        const imgName = post.image && typeof post.image === "string" && post.image.startsWith("/api/media/")
                          ? decodeURIComponent(post.image.split("/").pop().replace(/\.[^.]+$/, ""))
                          : null;
                        return (
                          <article
                            key={post.id}
                            aria-label={`${f.label}: ${postTitle}`}
                            style={{
                              background: isPublished ? st.bg : isSelected ? "var(--accent-soft)" : "var(--bg)",
                              borderRadius: "var(--radius-sm)",
                              marginTop: "var(--sp-3)",
                              border: isSelected ? "2px solid var(--accent)" : isPublished ? `2px solid ${st.border}` : `1px solid ${st.border}66`,
                              padding: "var(--sp-3)",
                            }}
                            draggable={!selectionMode}
                            onDragStart={(e) => { if (selectionMode) { e.preventDefault(); return; } e.dataTransfer.setData("text/plain", JSON.stringify({ postId: post.id, sourceDate: day.date })); }}
                            onClick={selectionMode ? () => togglePostSelection(post.id) : undefined}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", marginBottom: "var(--sp-2)", flexWrap: "wrap" }}>
                              {selectionMode && (
                                <button type="button" aria-label={isSelected ? "Deseleccionar" : "Seleccionar"} onClick={(e) => { e.stopPropagation(); togglePostSelection(post.id); }} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: isSelected ? "var(--accent)" : "var(--text-dim)" }}>
                                  <Icon name={isSelected ? "checkSquare" : "square"} size={18} />
                                </button>
                              )}
                              <Icon name={FORMAT_ICONS[post.format] || "formatPost"} size={18} style={{ color: f.color }} />
                              <span className="badge" style={{ background: f.color + "22", color: f.color }}>{f.label}</span>
                              <span className="badge" style={{ background: st.bg, color: st.text, border: `1px solid ${st.border}` }}>{st.label}</span>
                              {(() => {
                                const enCola = resumenCola(cola, post.id);
                                return enCola && (
                                  <span className="badge badge-cola" data-estado={enCola.estado}>
                                    <Icon name={enCola.icono} size={12} /> {enCola.texto}
                                  </span>
                                );
                              })()}
                              {post.publishTime && (
                                <span style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)" }}>
                                  <Icon name="clock" size={14} /> {fmt12h(post.publishTime)}
                                </span>
                              )}
                              <span style={{ flex: 1 }} />
                              <button
                                type="button"
                                className={`btn btn-sm ${isPublished ? "btn-accent" : "btn-ghost"}`}
                                style={{ padding: "2px 8px", fontSize: "var(--fs-3xs)", minHeight: 28 }}
                                aria-label={isPublished ? "Desmarcar como publicado" : "Marcar como publicado"}
                                title={isPublished ? "Desmarcar publicado" : "Marcar publicado"}
                                onClick={(e) => { e.stopPropagation(); togglePublished(day.date, post); }}
                              >
                                <Icon name="rocket" size={14} />
                              </button>
                            </div>

                            {post.title && <p style={{ fontSize: "var(--fs-sm)", fontWeight: 700, marginBottom: "var(--sp-1)" }}>{post.title}</p>}
                            {post.image && !post.title && !post.idea && !post.guion && !post.descripcion && !post.script && (
                              <span className="badge" style={{ background: "#2a1a0a", color: "var(--accent-alt)", border: "1px solid var(--alt-line)" }}>Solo imagen</span>
                            )}
                            {post.idea && <p style={{ fontSize: "var(--fs-xs)", color: "var(--text-dim)", lineHeight: "var(--lh-normal)", marginBottom: "var(--sp-1)" }}>{post.idea}</p>}

                            <ContentDisplay post={post} />
                            {post.image && (
                              <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", marginTop: "var(--sp-2)" }}>
                                <img src={post.image} alt="" style={{ width: 52, height: 52, objectFit: "cover", borderRadius: "var(--radius-xs)" }} />
                                {imgName && <span style={{ fontSize: "var(--fs-3xs)", color: "var(--text-dim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 160 }}>{imgName}</span>}
                              </div>
                            )}

                            {!post.guion && !post.descripcion && !post.script && (
                              <button
                                type="button"
                                className="btn-ai"
                                style={{ marginTop: "var(--sp-2)" }}
                                onClick={() => generateSinglePostContent(post, day)}
                                disabled={genSingleLoading[post.id]}
                              >
                                {genSingleLoading[post.id] ? "Generando…" : <><Icon name="sparkles" size={14} /> Generar con IA</>}
                              </button>
                            )}

                            {!selectionMode && (
                            <div style={{ display: "flex", gap: "var(--sp-2)", marginTop: "var(--sp-3)" }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ flex: 1 }}
                                onClick={() => setSidePanel({ post, day })}
                              >
                                Editar publicación
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label="Enviar al banco de ideas"
                                onClick={() => { addToBank(post, day.date); removePostFromDay(day.date, post.id); }}
                              >
                                <Icon name="bulb" size={16} />
                              </button>
                              <button
                                type="button"
                                className="btn-remove"
                                aria-label={`Eliminar publicación: ${postTitle}`}
                                onClick={() => deletePost(day.date, post.id)}
                              >
                                <Icon name="trash" size={16} />
                              </button>
                            </div>
                            )}
                          </article>
                        );
                      })}
                      {/* Add post button */}
                      {addingPostDay === day.date ? (
                        <ElegirNuevaPublicacion
                          onElegir={(pestana) => addPost(day.date, pestana)}
                          onCancel={() => setAddingPostDay(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          className="btn-dashed"
                          style={{ marginTop: "var(--sp-2)" }}
                          onClick={() => setAddingPostDay(day.date)}
                        >
                          + Agregar publicación
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          };
          return (
            <div className="semanas-lista">
              {/* Un mes sin nada, por semanas, era una pantalla en blanco (D6): dice qué hacer y lo hace. */}
              {grupos.length === 0 && (
                <div className="card semanas-vacio">
                  <p>{negocio ? "Este mes todavía no tiene publicaciones." : "Este mes no tiene publicaciones con estos filtros."}</p>
                  {!yoActual()?.soloLectura && (
                    <div className="semanas-vacio-botones">
                      <button type="button" className="btn btn-primary" onClick={() => (negocio ? setCapa("planear") : abrirAsistente())}><Icon name="sparkles" size={18} /> {negocio ? "Planear" : "Preparar el mes"}</button>
                      <button type="button" className="btn btn-secondary" onClick={() => setViewMode("grid")}><Icon name="grid" size={16} /> Ver el mes y añadir a mano</button>
                    </div>
                  )}
                </div>
              )}
              {grupos.length > 1 && (
                <div className="semanas-barra">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSemanasAbiertas(todas ? new Set() : new Set(grupos.map((g) => g.numero)))}
                  >
                    <Icon name={todas ? "chevronUp" : "chevronDown"} size={16} /> {todas ? "Plegar todas" : "Abrir todas"}
                  </button>
                </div>
              )}
              {grupos.map((g) => {
                const abierta = abiertas.has(g.numero);
                const esHoy = g.desde <= hoy && hoy <= g.hasta;
                const pct = g.total ? Math.round((g.aprobadas / g.total) * 100) : 0;
                return (
                  <section key={g.numero} className="semana" data-abierta={abierta || undefined} data-hoy={esHoy || undefined} aria-labelledby={`semana-t-${g.numero}`}>
                    <button
                      type="button"
                      id={`semana-t-${g.numero}`}
                      className="semana-cabecera"
                      aria-expanded={abierta}
                      aria-controls={`semana-${g.numero}`}
                      onClick={() => alternar(g.numero)}
                    >
                      <span className="semana-titulo">
                        <span className="semana-num">Semana {g.numero}</span>
                        <span className="semana-rango">{rangoSemana(g.desde, g.hasta)}</span>
                        {esHoy && <span className="semana-hoy">Esta semana</span>}
                      </span>
                      {g.concepto && <span className="semana-concepto">{g.concepto}</span>}
                      <span className="semana-resumen">
                        <span>{g.total} {g.total === 1 ? "publicación" : "publicaciones"}</span>
                        {g.total > 0 && <span className="semana-ok">{g.aprobadas} aprobadas</span>}
                        {g.cambios > 0 && <span className="semana-cambios">{g.cambios} con cambios</span>}
                        {g.pendientes > 0 && <span>{g.pendientes} por aprobar</span>}
                      </span>
                      {g.total > 0 && (
                        <span className="semana-barra-avance" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                      )}
                      <Icon name={abierta ? "chevronUp" : "chevronDown"} size={18} className="semana-flecha" />
                    </button>
                    {abierta && (
                      <div id={`semana-${g.numero}`} className="semana-dias">
                        {g.dias.map(tarjetaDia)}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          );
        })()
      )}

      {/* Add post inline for grid view */}
      {addingPostDay && viewMode !== "list" && (
        <AddPostDialog
          date={addingPostDay}
          onElegir={(pestana) => addPost(addingPostDay, pestana)}
          onClose={() => setAddingPostDay(null)}
        />
      )}
      </div>{/* end cal-layout-main */}

      {/* Inspiración: lo que publican las cuentas del cliente; se arrastra a un día */}
      {capa === "inspiracion" && (
        <Suspense fallback={null}>
          <Inspiracion
            client={client}
            lectura={Boolean(yoActual()?.soloLectura)}
            onCerrar={cerrarCapa}
            onPersistClient={onPersistClient}
            onLlevar={onMoveBankToCal}
            llevarRef={llevarInspiracion}
          />
        </Suspense>
      )}

      {/* Ideas Bank side panel */}
      {capa === "banco" && (
        <BankPanel
          banco={banco}
          client={client}
          clientes={clientes}
          calDays={cal.days}
          onRemoveFromCal={removePostFromDay}
          onClose={cerrarCapa}
          cal={cal}
          onMoveBankToCal={moveBankToCalendar}
        />
      )}
      </div>{/* end cal-layout */}

      {/* Approval link modal */}
      {capa === "aprobacion" && (
        <Suspense fallback={null}>
        <EnviarCliente
          hasLink={!!cal.shareToken}
          shareEnabled={cal.shareEnabled !== false}
          working={shareWorking}
          approvalUrl={approvalUrl}
          whatsappMessage={mensajeDeEnvio({ nombre: client.name, mes: calName, url: approvalUrl, corregidas: envio.corregidas, revisado: Boolean(cal.revisionEnviada) })}
          onGenerate={sendToClient}
          onRevoke={() => changeShare(false)}
          onReopen={() => changeShare(true)}
          allowEditing={cal.allowEditing || false}
          onToggleEditing={() => onUpdateCal(calId, { ...cal, allowEditing: !cal.allowEditing })}
          opciones={{ ...(cal.opciones || {}), programarAlAprobar: alAprobar }}
          onCambiarOpciones={(cambios) => {
            const { programarAlAprobar: p, ...resto } = cambios;
            if (p !== undefined) cambiarAlAprobar(p);
            if (Object.keys(resto).length) onUpdateCal(calId, { ...cal, opciones: { ...(cal.opciones || {}), ...resto } });
          }}
          revisionEnviada={cal.revisionEnviada}
          revisionRevisor={cal.revisionRevisor}
          resumen={resumenEnvio(cal.days)}
          sinLoNecesario={sinLoNecesario(cal.days)}
          onRevisar={() => abrirAsistente(4)}
          envio={envio}
          onDisenar={() => abrirAsistente(3)}
          onEnviado={marcarEnvio}
          whatsapp={client.whatsapp}
          abiertoAt={cal.clienteAbrioAt}
          apruebaAntes={!sinAprobar}
          onCambiarApruebaAntes={onPersistClient ? (si) => onPersistClient({ ...client, apruebaAntes: si }) : null}
          onVerMes={virtual ? null : () => { cerrarCapa(); abrirVistaMes(); }}
          onClose={cerrarCapa}
        />
        </Suspense>
      )}

      {/* Un negocio planea en cuatro pasos (PlanearNegocio.jsx); el asistente le queda para escribir los textos con la IA. */}
      {capa === "planear" && (
        <Suspense fallback={null}>
          <PlanearNegocio client={client} slug={decodeURIComponent(window.location.pathname.split("/")[2] ?? client.id)} que="mes" mes={mesAbierto} onCerrar={cerrarCapa} />
        </Suspense>
      )}
      {capa === "campana" && (
        <Suspense fallback={null}>
          <CampanaProducto client={client} slug={decodeURIComponent(window.location.pathname.split("/")[2] ?? client.id)} onCerrar={cerrarCapa} />
        </Suspense>
      )}
      {/* El asistente del mes (fase 6): «Preparar el mes». Escribe por `escribirMes`, que parte del calendario más nuevo. */}
      {capa === "asistente" && (
        <Suspense fallback={<div className="panel-cargando" role="status">Abriendo el asistente del mes…</div>}>
          <AsistenteMes
            client={client}
            cal={cal}
            pasoInicial={pasoAsistente}
            escribir={escribirMes}
            onGuardarPlan={puedeEditarPlan ? onGuardarPlan : null}
            onCompletarTextos={totalPosts ? generateScripts : null}
            completando={genLoading}
            estadoCompletar={genStatus}
            onEnviar={sendToClient}
            onVerMes={abrirVistaMes}
            onAbrirPost={(postId) => {
              for (const day of cal.days ?? []) {
                const post = (day.posts ?? []).find((p) => p.id === postId);
                if (post) { cerrarCapa(); setSidePanel({ post, day }); break; }
              }
            }}
            onArreglar={(date, post) => updatePost(date, post)}
            onProducirEnLote={() => { cerrarCapa(); producirEnLote(); }}
            onPlanificarAMano={onPlanificar ? () => { cerrarCapa(); onPlanificar(); } : null}
            onClose={cerrarCapa}
          />
        </Suspense>
      )}

      {capa === "drive" && (
        <Suspense fallback={<div className="panel-cargando" role="status">Abriendo…</div>}>
          <GuardarMesDrive
            client={client}
            cal={cal}
            onPoner={(cambiar) => onUpdateCal(calId, { ...cal, days: (cal.days || []).map((d) => ({ ...d, posts: (d.posts || []).map(cambiar) })) })}
            onClose={cerrarCapa}
          />
        </Suspense>
      )}

      {/* En un negocio, el mes va primero (en el teléfono la rejilla empezaba a dos pantallas) y esto, debajo. */}
      {negocio && (
        <details className="plegado-mes">
          <summary><Icon name="megaphone" size={16} /> El tema y las fechas de este mes</summary>
          <CampanaMes
            cal={cal} conceptos={conceptos} fechas={fechasMes} hoy={fechaEnZona()} soloLectura={Boolean(yoActual()?.soloLectura)}
            sugiriendo={nombrando} error={errorNombres} onEditar={(tab) => abrirMeta(tab)} onSugerir={sugerirNombres} onFechas={() => abrirCapa("fechas")}
          />
          <Suspense fallback={null}><AvisoTemporada key={client?.id} client={client} /></Suspense>
        </details>
      )}

      {/* Side panel */}
      {sidePanel && (
        <>
          <button
            type="button"
            aria-label="Cerrar panel de edición"
            onClick={cerrarPanel}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 240, border: "none", cursor: "pointer" }}
          />
          <Suspense fallback={<div className="panel-cargando" role="status">Abriendo la publicación…</div>}>
          <PostSidePanel
            key={sidePanel.post.id}
            post={sidePanel.post}
            day={sidePanel.day}
            pestanaInicial={sidePanel.pestana ?? null}
            otras={telefono ? otrasDelPanel(sidePanel.post.id) : null}
            nueva={sidePanel.nueva ?? false}
            onDescartar={removePostFromDay}
            editandoOtros={editandoOtros}
            pulso={pulso}
            publicacion={{
              filas: cola,
              estadoRedes: redes,
              onPublicar: publicarDesdePanel,
              onCancelar: async (id) => { await cancelarPublicacion(id); recargarCola(); },
              onReintentar: async (id) => { const r = await reintentarPublicacion(id); recargarCola(); return r; },
              onRecargar: recargarCola,
            }}
            onUpdate={updatePost}
            onDelete={deletePost}
            onMoveDate={movePost}
            onDuplicar={duplicarPost}
            onSendToBank={(post, date) => { addToBank(post, date); removePostFromDay(date, post.id); }}
            onClose={cerrarPanel}
            suggestion={suggestions[sidePanel.post.id] || null}
            onAcceptSuggestion={(postId, field, value) => {
              const post = (cal.days || []).flatMap((d) => d.posts || []).find((p) => p.id === postId);
              if (post) updatePost(null, { ...post, [field]: value });
              setSuggestions((p) => {
                const n = { ...p };
                if (n[postId]) {
                  n[postId] = { ...n[postId], [field === "descripcion" ? "descripcion" : "guion"]: null };
                  if (!n[postId].descripcion && !n[postId].guion) delete n[postId];
                }
                return n;
              });
            }}
            onRejectSuggestion={(postId, field) => {
              setSuggestions((p) => {
                const n = { ...p };
                if (n[postId]) {
                  n[postId] = { ...n[postId], [field === "descripcion" ? "descripcion" : "guion"]: null };
                  if (!n[postId].descripcion && !n[postId].guion) delete n[postId];
                }
                return n;
              });
            }}
            client={client}
            cal={cal}
          />
          </Suspense>
        </>
      )}
    </div>
  );
}

/** En el teléfono, lo que envuelve va plegado tras una fila; en pantalla ancha, tal cual. */
function EnvolturaTelefono({ activo, titulo, children }) {
  if (!activo) return children;
  return (
    <details className="plegado-mes plegado-telefono">
      <summary><Icon name="megaphone" size={16} /> <span style={{ flex: 1 }}>{titulo}</span> <Icon name="chevronDown" size={16} /></summary>
      {children}
    </details>
  );
}
