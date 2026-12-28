import { escucharPreguntas, preguntar } from "./lib/preguntar";
import { useState, useEffect, useRef, useCallback, useMemo, useId, lazy, Suspense } from "react";
import { MONTHS } from "./constants";
import { useDialogA11y } from "./hooks/useDialogA11y";
import { useAnchoAmplio } from "./hooks/useAnchoAmplio";
import Icon from "./components/Icon";
import { OverflowMenu } from "./components/MenuMas";
// Importado (no ruta absoluta) para que Vite le ponga hash y respete la
// base del despliegue: el sitio también se publica bajo un subdirectorio.
import logoMark from "./assets/logo-mark.png";
import NavegadorMes from "./components/calendario/navegadorMes";
import BarreraErrores from "./components/BarreraErrores";
import { diasVecinos } from "./lib/meses";
import { ponerEnDia, deIdeaAPublicacion } from "./lib/subir";
import { deLoCompartido } from "./lib/bancoIdeas";
import ResumenCliente from "./components/ResumenCliente";
import NavPrincipal from "./components/NavPrincipal";
import MenuCuenta from "./components/MenuCuenta";
import MedidorIA from "./components/MedidorIA";
import Avisos from "./components/Avisos";
import ContadorAtrasadas from "./components/ContadorAtrasadas";
import BarraInferior from "./components/BarraInferior";
import BarraPestanas from "./components/BarraPestanas";
import { idDePestana, idDelPanel } from "./lib/pestanas";
import Login from "./pages/Login";
import Presencia, { PresenciaEnCliente } from "./components/Presencia";
import { useSession, signOut } from "./lib/auth";
import * as db from "./lib/db";
import { rowToClient } from "./lib/filas";
import { vivo } from "./lib/vivo";
import { empresaActual, modoNegocio, fijarYo, esAdmin, apagada } from "./lib/sesionActual";
import { textoApagada } from "./lib/funcionesPlataforma";
import { leerFoco, guardarFoco } from "./lib/foco";
import { pedirAlCalendario } from "./lib/pedidoCalendario";
import { useCabeceraQueSeEsconde } from "./hooks/useCabeceraQueSeEsconde";
import { useEsTelefono } from "./hooks/useEsTelefono";
import { fechaEnZona } from "./lib/agenda";
import { resumenCalendario, fraseDelCliente } from "./lib/resumenCliente";
import { calendarioVirtual, esVirtual, fusionarEnMes, mesDeFecha, mismoMes as esMismoMes } from "./lib/meses";
import {
  analizarRuta, construirRuta, navegar,
  porRuta, slugsDeCalendarios, slugsDeClientes, slugDeMes, mesDeSlug, rutaDeOtroCliente, PESTANAS_DEL_CLIENTE, PESTANAS_DE_NEGOCIO,
} from "./lib/rutas";
import { zonaDelEspacio } from "./lib/zona";

// El asistente sólo se descarga al abrirlo: es la pantalla más pesada y
// la mayoría de las visitas no la abren.
// El mes es la pantalla que más pesa y no hace falta para el acceso ni para el inicio: se pide aparte en cuanto hay
// sesión (`cargarCalendario`, más abajo), así ya está cuando se abre un cliente.
const cargarCalendario = () => import("./components/CalendarView");
const CalendarView = lazy(cargarCalendario);
const Invitacion = lazy(() => import("./pages/Invitacion"));
const Registro = lazy(() => import("./pages/Registro"));
const BarraVisita = lazy(() => import("./components/plataforma/BarraVisita"));
const ChatPanel = lazy(() => import("./components/ChatPanel"));
const PanelTareas = lazy(() => import("./components/PanelTareas"));
// «Tus tareas de hoy» del inicio: la lista de clientes se pinta sin esperarla (las tareas y su selector de fecha pesan).
const HoyInicio = lazy(() => import("./components/HoyInicio"));
// Modo negocio (una empresa de la plataforma) y la galería de Claude: cada uno su chunk.
const PropuestasMarca = lazy(() => import("./components/PropuestasMarca"));
const InicioNegocio = lazy(() => import("./components/InicioNegocio"));
const AccionesClaude = lazy(() => import("./pages/AccionesClaude"));
// «Mi día» es una página aparte: no tiene por qué venir en la primera descarga.
const Tareas = lazy(() => import("./pages/Tareas"));
// Igual Equipo y Ajustes, que no se abren en cada visita.
const Equipo = lazy(() => import("./pages/Equipo"));
// La plataforma (todas las empresas): sólo para quien la lleva, aparte del panel de la agencia.
const Plataforma = lazy(() => import("./pages/Plataforma"));
const Ajustes = lazy(() => import("./pages/Ajustes"));
// Resultados de un cliente: Redes (pages/Resultados.jsx) y Anuncios (la revisión 3Q), como sub-secciones.
const Resultados = lazy(() => import("./components/cliente/ResultadosCliente"));
// Anuncios de un cliente: Campañas (el árbol con la 3Q), Números y plan, Informes.
const AnunciosCliente = lazy(() => import("./components/cliente/AnunciosCliente"));
const Programacion = lazy(() => import("./pages/Programacion"));
const Bandeja = lazy(() => import("./pages/Bandeja"));
const ResumenAgencia = lazy(() => import("./pages/Resultados").then((m) => ({ default: m.ResumenAgencia })));
// Lo que sólo se abre a demanda —diálogos, pestañas que no son el
// calendario, la página del cliente final— tampoco va en la primera
// descarga: con Drive, el buscador y Ajustes, el inicial pasaba de 170 kB.
const ClientModal = lazy(() => import("./components/ClientModal"));
const PlanWizard = lazy(() => import("./components/PlanWizard"));
const Aprobar = lazy(() => import("./pages/Aprobar"));
const Informe = lazy(() => import("./pages/Informe"));
const InformeAnuncios = lazy(() => import("./pages/InformeAnuncios"));
// «Tus ventas de la semana»: la página del cliente final para apuntar sus ventas (sin sesión).
const VentasCliente = lazy(() => import("./pages/VentasCliente"));
// «La voz de tus clientes»: la encuesta que el cliente reenvía a sus clientes (sin sesión).
const VozCliente = lazy(() => import("./pages/VozCliente"));
const FormularioCliente = lazy(() => import("./pages/FormularioCliente"));
const AuditoriaPublica = lazy(() => import("./pages/AuditoriaPublica"));
const Auditorias = lazy(() => import("./pages/Auditorias"));
const LoMejor = lazy(() => import("./pages/LoMejor"));
// «Anuncios»: las campañas y la Biblioteca, como dos pestañas (cada una con su dirección de siempre).
const Anuncios = lazy(() => import("./pages/Anuncios"));
const ConectarClaude = lazy(() => import("./pages/ConectarClaude"));
const PublicarAMano = lazy(() => import("./pages/PublicarAMano"));
const TaskPanel = lazy(() => import("./components/TaskPanel"));
// Las pestañas de un cliente que agrupan lo de antes (fase 7): Crear (Estudio + Diseño), Referencias (Ideas,
// Inspiración y la competencia) y Marca (ficha, kit y voz, cerebro, plan semanal, fechas y Drive).
const Crear = lazy(() => import("./components/cliente/Crear"));
const Referencias = lazy(() => import("./components/cliente/Referencias"));
const Marca = lazy(() => import("./components/cliente/Marca"));
const Pregunta = lazy(() => import("./components/Pregunta"));
const Buscador = lazy(() => import("./components/Buscador"));
const PrimerosPasos = lazy(() => import("./components/PrimerosPasos"));
const HojaCrear = lazy(() => import("./components/HojaCrear"));
const SubirRapido = lazy(() => import("./components/SubirRapido"));
const GuardarReferencia = lazy(() => import("./components/GuardarReferencia"));

const Cargando = () => <p role="status" style={{ color: "var(--text-dim)", fontSize: "var(--fs-xs)" }}>Cargando…</p>;

const NOMBRE_RED = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube" };

/**
 * La dirección actual, y se vuelve a pintar cuando cambia.
 *
 * `popstate` lo dispara el navegador al pulsar atrás y lo dispara
 * `navegar()` a mano cuando el cambio lo hace la aplicación: `pushState`
 * NO lo lanza solo, y sin ese aviso la barra de direcciones cambiaría y
 * la pantalla no.
 */

/** Cuántas publicaciones tiene el cliente en el mes de hoy (Panamá). */
function publicacionesDelMes(cliente) {
  const hoy = mesDeFecha(fechaEnZona());
  const cal = (cliente.calendars ?? []).find((k) => esMismoMes(k, hoy));
  return (cal?.days ?? []).reduce((n, d) => n + (d.posts?.length ?? 0), 0);
}

function useRuta() {
  const [ruta, setRuta] = useState(analizarRuta);
  useEffect(() => {
    const alCambiar = () => setRuta(analizarRuta());
    window.addEventListener("popstate", alCambiar);
    return () => window.removeEventListener("popstate", alCambiar);
  }, []);
  return ruta;
}

/**
 * Enrutador.
 *
 * Los hooks van todos ANTES del primer `return`: llamarlos después de
 * una rama condicional rompe la regla de los hooks, y oxlint lo marca
 * como error. Por eso el enrutado (App), la puerta de acceso (Panel) y
 * el estado (Workspace) siguen siendo tres componentes y no uno.
 */
function App() {
  const ruta = useRuta();
  // La página de aprobación es la del cliente final: ni sesión, ni
  // panel, ni nada de lo que cuelga de Panel.
  if (ruta.vista === "aprobar") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><Aprobar /></Suspense>;
  // El informe mensual que abre el cliente, igual: sin sesión.
  if (ruta.vista === "informe") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><Informe /></Suspense>;
  // Y el de anuncios.
  if (ruta.vista === "informe-anuncios") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><InformeAnuncios /></Suspense>;
  // Y el enlace de ventas de la semana.
  if (ruta.vista === "ventas") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><VentasCliente /></Suspense>;
  // Y la encuesta de la voz de los clientes.
  if (ruta.vista === "voz") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><VozCliente /></Suspense>;
  if (ruta.vista === "formulario") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><FormularioCliente /></Suspense>;
  // Y la auditoría de perfil que se le manda a un cliente o a un prospecto.
  if (ruta.vista === "auditoria") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><AuditoriaPublica /></Suspense>;
  return <Panel ruta={ruta} />;
}

/** Pantalla centrada de una sola línea. Se usa al cargar y al fallar. */
function Aviso({ children, tono = "status" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100dvh", padding: "var(--sp-5)" }}>
      <p role={tono} style={{ color: "var(--text-dim)", fontSize: "var(--fs-xs)", maxWidth: 420, textAlign: "center" }}>
        {children}
      </p>
    </div>
  );
}

/**
 * Puerta de acceso. Todos los hooks se llaman antes de cualquier
 * `return`, así que las ramas no alteran su orden.
 */
function Panel({ ruta }) {
  const { session, loading, setSession } = useSession();

  // Ya no hay puerta de configuración. Con Supabase, `isSupabaseEnabled`
  // era una constante de compilación: sin las VITE_*, Vite la plegaba a
  // false y rollup borraba el panel entero del bundle. La API vive ahora
  // en el mismo origen que la aplicación, así que no hay variable que
  // pueda faltar ni media aplicación que pueda compilarse por descuido.

  // La invitación va ANTES de mirar la sesión: quien abre ese enlace no
  // tiene cuenta todavía, que es precisamente para lo que se le manda.
  if (ruta.vista === "invitacion") return (
    // Al entrar se sale de la dirección del enlace: quedándose en ella, esta línea volvía a pintar la invitación y el
    // botón se quedaba en «Entrando…» con la cuenta ya creada.
    <Suspense fallback={<Aviso>Cargando…</Aviso>}>
      <Invitacion onAcceso={(s) => { setSession(s); navegar("/", { reemplazar: true }); }} />
    </Suspense>
  );

  // Crear la cuenta o pedir otra contraseña (0098), también sin sesión.
  if (ruta.vista === "registro" || ruta.vista === "olvide") return <Suspense fallback={<Aviso>Cargando…</Aviso>}><Registro olvide={ruta.vista === "olvide"} /></Suspense>;

  if (loading) return <Aviso>Cargando…</Aviso>;
  // `setSession` es el arreglo del fallo de acceso: sin pasárselo a
  // Login, entrar dejaba la cookie puesta y la pantalla quieta. Ver
  // src/lib/auth.js.
  if (!session) return <Login onAcceso={setSession} />;
  return <Workspace session={session} ruta={ruta} setSession={setSession} />;
}

/** Lista de clientes. Se reutiliza en la barra fija y en el cajón móvil. */
function ClientList({ clients, selectedClientId, onSelect, onNew, presentes = [], yo }) {
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--sp-2)", marginBottom: "var(--sp-3)" }}>
        <h2 className="label" style={{ margin: 0 }}>Clientes</h2>
        <button className="btn btn-secondary btn-sm" onClick={onNew}>
          <Icon name="plus" size={16} /> Nuevo
        </button>
      </div>

      {clients.length === 0 ? (
        <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-faint)", padding: "var(--sp-4) 0", textAlign: "center" }}>
          Sin clientes aún
        </p>
      ) : (
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
          {clients.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="client-item"
                aria-current={selectedClientId === c.id ? "true" : undefined}
                onClick={() => onSelect(c.id)}
              >
                <span className="client-avatar">
                  {c.logo ? <img src={c.logo} alt="" /> : <Icon name="building" size={18} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: "var(--fs-xs)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.name}
                  </span>
                  <span style={{ display: "block", fontSize: "var(--fs-3xs)", color: "var(--text-faint)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {/* Un solo calendario por cliente: contar «N calendarios» ya no dice nada. */}
                    {c.industry || "Sin industria"}{publicacionesDelMes(c) > 0 && ` · ${publicacionesDelMes(c)} este mes`}
                  </span>
                </span>
                {/* Quién del equipo está dentro de este cliente ahora
                    mismo. Verlo antes de entrar es lo que evita que dos
                    personas reescriban la misma semana. */}
                <PresenciaEnCliente presentes={presentes} clienteId={c.id} yo={yo} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Cajón del móvil (secciones y clientes): diálogo modal con foco atrapado. */
function ClientDrawer({ ruta, pulso, marca, clients, selectedClientId, onSelect, onNew, onClose, presentes, yo }) {
  const dialogRef = useDialogA11y(onClose);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex" }}>
      <button
        type="button"
        aria-label="Cerrar el menú"
        onClick={onClose}
        style={{ flex: 1, background: "rgba(2,6,16,.66)", border: "none", cursor: "pointer", backdropFilter: "blur(2px)" }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        style={{
          width: "var(--sidebar-w)",
          maxWidth: "86vw",
          background: "var(--surface)",
          borderLeft: "1px solid var(--border-strong)",
          boxShadow: "var(--elev-2)",
          padding: "var(--sp-4) var(--sp-3)",
          paddingTop: "calc(var(--sp-4) + var(--safe-top))",
          paddingBottom: "calc(var(--sp-4) + var(--safe-bottom))",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          animation: "slideIn .24s cubic-bezier(.22,.61,.36,1)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "var(--sp-2)" }}>
          <button className="btn-icon" onClick={onClose} aria-label="Cerrar el menú">
            <Icon name="close" />
          </button>
        </div>
        <NavPrincipal ruta={ruta} pulso={pulso} onIr={onClose} marca={marca} />
        {!marca && <div className="app-sidebar-clientes">
          <ClientList
            clients={clients}
            selectedClientId={selectedClientId}
            onSelect={onSelect}
            onNew={onNew}
            presentes={presentes}
            yo={yo}
          />
        </div>}
      </div>
    </div>
  );
}

/**
 * El inicio: las tareas rápidas y los clientes con lo que tienen
 * pendiente, para entrar donde haga falta sin buscar.
 */
function Inicio({ yo, clients, pulso, presentes, onAbrir, onNuevo }) {
  const hoy = fechaEnZona();
  // Lo que respondió el cliente (approvals), como Producción: el `status` del mes no lo sabe si nadie abrió ese mes.
  const [respuestas, setRespuestas] = useState(null);
  useEffect(() => { db.aprobacionesDelEspacio().then(setRespuestas).catch(() => {}); }, [pulso]);
  const saludo = (() => {
    const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: zonaDelEspacio() }).format(new Date()));
    return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
  })();

  if (!clients.length) {
    return (
      <div className="empty-state" style={{ border: "none", paddingTop: "var(--sp-10)" }}>
        <Icon name="users" size={40} className="empty-state-icon" style={{ margin: "0 auto var(--sp-3)" }} />
        <p className="empty-state-title">{modoNegocio() ? "Crea tu marca" : "Crea tu primer cliente"}</p>
        <p className="empty-state-text" style={{ marginBottom: "var(--sp-4)" }}>
          {modoNegocio() ? "Con ella empiezas a planear tu contenido." : "Necesitas un cliente antes de planificar calendarios."}
        </p>
        <button className="btn btn-primary" onClick={onNuevo}>{modoNegocio() ? "Crear mi marca" : "Crear cliente"}</button>
      </div>
    );
  }

  return (
    <div className="inicio">
      <div className="page-header">
        <h1 className="page-title">{saludo}{yo?.nombre ? `, ${yo.nombre.split(" ")[0]}` : ""}</h1>
        <p className="page-meta">Lo de hoy y qué le falta a cada cliente este mes.</p>
      </div>

      {/* D5: arriba, lo de hoy (lo que sale, lo que falló, lo que espera respuesta); debajo, los clientes por urgencia
          y con UNA frase que dice qué toca. */}
      <Suspense fallback={null}>
        <PropuestasMarca clients={clients} pulso={pulso} />
        <HoyInicio clients={clients} yo={yo} pulso={pulso} />
      </Suspense>

      <h2 className="label inicio-titulo">Tus clientes, por lo que les falta</h2>
      <ul className="inicio-clientes" aria-label="Clientes">
        {clients
          .map((c, i) => {
            // Lo de ESTE mes: el calendario es uno y se abre en hoy.
            const cal = (c.calendars ?? []).find((k) => esMismoMes(k, mesDeFecha(hoy))) ?? null;
            const r = resumenCalendario(cal, respuestas);
            return { c, i, cal, r, f: fraseDelCliente(cal, r, MONTHS[mesDeFecha(hoy).month].toLowerCase()) };
          })
          .sort((a, b) => a.f.urgencia - b.f.urgencia || a.i - b.i)
          .map(({ c, cal, r, f }) => (
            <li key={c.id}>
              <button type="button" className="inicio-cliente" onClick={() => onAbrir(c.id)}>
                <span className="client-avatar" style={{ width: 40, height: 40 }}>
                  {c.logo ? <img src={c.logo} alt="" /> : <Icon name="building" size={20} />}
                </span>
                <span className="inicio-cliente-texto">
                  <span className="inicio-cliente-nombre">{c.name}</span>
                  <span className="inicio-cliente-frase" data-tono={f.tono}>{f.texto}</span>
                  {cal && r.publicaciones > 0 && (
                    <span className="inicio-cliente-meta">{r.aprobadas + r.publicadas} de {r.publicaciones} aprobadas</span>
                  )}
                </span>
                <PresenciaEnCliente presentes={presentes} clienteId={c.id} yo={yo} />
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

function Workspace({ session, ruta, setSession }) {
  // El calendario, pedido ya: cuando se abra un cliente estará descargado.
  useEffect(() => { cargarCalendario().catch(() => {}); }, []);
  // El dueño de las filas es el ESPACIO, no la persona: los clientes son
  // de la agencia y los ve igual quien los creó que quien entró ayer.
  // `?? id` cubre la sesión de antes de que existiera el equipo.
  const ownerId = session.user.ownerId ?? session.user.id;
  const yo = session.user;
  fijarYo(yo);

  const [clients, setClients] = useState([]);
  // Lo último del estado, para lo que se lee DESPUÉS de esperar a la red
  // (crear un mes, mover de mes): el cierre de ese momento ya es viejo.
  const clientsRef = useRef(clients);
  clientsRef.current = clients;
  // Qué cliente y qué calendario se están mirando NO son estado: son la
  // dirección. Guardarlos en `useState` era justo lo que hacía que
  // recargar te devolviera al principio y que no se pudiera pasar un
  // enlace a nadie.
  const [showDrawer, setShowDrawer] = useState(false);
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [showWizard, setShowWizard] = useState(false);
  const [showChat, setShowChat] = useState(false);
  // El panel de tareas, como Google Tasks. A lo ancho se recuerda si se
  // dejó abierto (por navegador); en el teléfono es un cajón y no se abre solo.
  const [showTareas, setShowTareas] = useState(() => {
    try { return Boolean(window.matchMedia?.("(min-width: 1280px)").matches) && localStorage.getItem("panel-tareas") === "1"; } catch { return false; }
  });
  const [showBuscador, setShowBuscador] = useState(false);
  const [showSubir, setShowSubir] = useState(false);
  const [showCrear, setShowCrear] = useState(false);
  useCabeceraQueSeEsconde();
  const telefono = useEsTelefono();
  // «Guardar referencia»: null cerrado; si no, { clienteId } con el que abre (o null = sin escoger). Lo que llega
  // por «Compartir» (/compartir: el manifiesto en Android, el Atajo en el iPhone) lo abre ya relleno, y la dirección
  // vuelve al inicio para que recargar no lo abra otra vez.
  const [guardarRef, setGuardarRef] = useState(() => {
    const compartido = deLoCompartido(window.location);
    return compartido ? { clienteId: null, texto: compartido.texto, nota: compartido.nota, archivos: compartido.archivos ?? null, sinArchivos: Boolean(compartido.sinArchivos) } : null;
  });
  // Fuera del inicializador: StrictMode lo llama dos veces y la segunda ya no vería /compartir.
  useEffect(() => {
    if (deLoCompartido(window.location)) {
      try { window.history.replaceState(null, "", "/"); } catch { /* sin historial */ }
    }
  }, []);
  useEffect(() => {
    const abrir = (e) => setGuardarRef({ clienteId: e.detail?.clienteId ?? null });
    window.addEventListener("guardar-referencia", abrir);
    return () => window.removeEventListener("guardar-referencia", abrir);
  }, []);
  // Una publicación que el buscador pidió abrir al llegar a su calendario.
  const [postPedido, setPostPedido] = useState(null);
  const anchoAmplio = useAnchoAmplio();
  useEffect(() => {
    if (!anchoAmplio) return;
    try { localStorage.setItem("panel-tareas", showTareas ? "1" : "0"); } catch { /* sin almacenamiento */ }
  }, [showTareas, anchoAmplio]);
  // El asistente y las tareas comparten el sitio de la derecha: uno a la vez.
  useEffect(() => { if (showChat) setShowTareas(false); }, [showChat]);
  const alternarTareas = () => {
    if (!showTareas) setShowChat(false);
    setShowTareas(!showTareas);
  };
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");
  // El «¿seguro?» de toda la aplicación (lib/preguntar.js).
  const [pregunta, setPregunta] = useState(null);
  useEffect(() => escucharPreguntas(setPregunta), []);
  const [saveError, setSaveError] = useState(null);
  // Tiempo real.
  const [presentes, setPresentes] = useState([]);
  const [estadoVivo, setEstadoVivo] = useState("desconectado");
  // Sube cada vez que llega un cambio de algo que carga su propio panel
  // (tareas, banco, aprobaciones). Se pasa como prop y va en las
  // dependencias de su efecto: subirlo es decirles «vuelve a leer».
  const [pulso, setPulso] = useState(0);
  // Qué publicación tiene abierta cada cual: postId → persona.
  const [editandoOtros, setEditandoOtros] = useState({});
  const importRef = useRef();

  // ----------------------------------------------------------
  // Guardar los meses
  //
  // Un temporizador por calendario: las ediciones seguidas se agrupan en una sola escritura en lugar de una por
  // pulsación. Cada escritura lleva la VERSIÓN de la que parte (`base`, con su `updatedAt`): si otra persona, el
  // Estudio o Claude guardaron el mismo mes entremedias, el servidor contesta 409 y db.saveCalendar junta lo mío con
  // lo suyo POR PUBLICACIÓN (lib/fusionMes.js) antes de volver a guardar. Antes ganaba la última escritura. Las de un
  // mismo mes van una detrás de otra (`enVuelo`): dos a la vez chocarían entre ellas.
  // ----------------------------------------------------------
  const saveTimers = useRef(new Map());
  const pendingSaves = useRef(new Map());
  // Lo último que se sabe que está en D1 de cada mes (con su `updatedAt`): la base de lo que se edite después.
  const enServidor = useRef(new Map());
  const enVuelo = useRef(new Map());
  // Meses que cambiaron por otro lado mientras se guardaban aquí: se releen al terminar.
  const porReleer = useRef(new Set());

  const conocer = useCallback((cal) => { if (cal?.id && cal.updatedAt) enServidor.current.set(cal.id, cal); }, []);
  const ocupado = useCallback((calId) => pendingSaves.current.has(calId) || saveTimers.current.has(calId) || enVuelo.current.has(calId), []);

  /** Un mes recién leído del servidor, en pantalla: en su cliente o, si no se sabe cuál, en el que ya lo tenga. */
  const ponerMes = useCallback((cal, clientId = null) => {
    conocer(cal);
    setClients((prev) => prev.map((c) => {
      const cals = c.calendars ?? [];
      const loTiene = cals.some((x) => x.id === cal.id);
      if (clientId ? c.id !== clientId : !loTiene) return c;
      return { ...c, calendars: loTiene ? cals.map((x) => (x.id === cal.id ? cal : x)) : [...cals, cal] };
    }));
  }, [conocer]);

  /**
   * Relee UN mes (`calendario:recargar`: el Estudio puso una pieza, Claude escribió textos…). Antes se releía el
   * espacio entero —todos los clientes y todos sus meses— en cada pestaña. Si ese mes se está guardando aquí, se relee
   * al terminar: aplicar ahora lo de fuera borraría lo que la persona tiene a medias.
   */
  const recargarMes = useCallback(async (calId, clientId = null) => {
    if (ocupado(calId)) { porReleer.current.add(calId); return; }
    try {
      const cal = await db.leerCalendario(calId);
      if (ocupado(calId)) { porReleer.current.add(calId); return; }
      ponerMes(cal, clientId);
    } catch { /* se borró o no hay red: lo repone la próxima relectura */ }
  }, [ocupado, ponerMes]);

  /** Lo guardado es la base de lo que se siga escribiendo; si se juntó con lo de otra persona, también se ve. */
  const trasGuardar = async (calId, entry, guardado, fusionado) => {
    conocer(guardado);
    const siguiente = pendingSaves.current.get(calId);
    if (!fusionado) {
      if (siguiente && siguiente.base === entry.base) siguiente.base = guardado;
      return;
    }
    // Lo que se ve pasa a ser lo juntado más lo que se haya escrito desde que salió este guardado.
    const { fusionarGuardado } = await import("./lib/fusionMes");
    const aMedias = siguiente?.cal ?? null;
    const nuevo = aMedias ? fusionarGuardado(entry.cal, aMedias, guardado) : null;
    if (siguiente) { siguiente.cal = nuevo; siguiente.base = guardado; }
    setClients((prev) => prev.map((c) => (!(c.calendars ?? []).some((k) => k.id === calId) ? c : {
      ...c,
      calendars: c.calendars.map((k) => (k.id !== calId ? k : k === entry.cal ? guardado : k === aMedias ? nuevo : fusionarGuardado(entry.cal, k, guardado))),
    })));
    setToast("Alguien más guardó este mes mientras escribías: se juntaron sus cambios con los tuyos, sin perder nada.");
  };

  /** Guarda lo pendiente de un mes, detrás del guardado que ya esté en marcha. Rechaza si no se pudo (y lo dice). */
  const vaciarMes = (calId) => {
    const anterior = enVuelo.current.get(calId) ?? Promise.resolve();
    const vuelta = anterior.catch(() => {}).then(async () => {
      const entry = pendingSaves.current.get(calId);
      if (!entry) return;
      clearTimeout(saveTimers.current.get(calId));
      saveTimers.current.delete(calId);
      pendingSaves.current.delete(calId);
      let fusionado = false;
      try {
        const guardado = await db.saveCalendar(entry.cal, entry.clientDbId, entry.ownerId, { base: entry.base, alFusionar: () => { fusionado = true; } });
        await trasGuardar(calId, entry, guardado, fusionado);
        setSaveError(null);
      } catch (e) {
        setSaveError({ calId, entry, message: e.message });
        throw e;
      }
    });
    enVuelo.current.set(calId, vuelta);
    vuelta.catch(() => {}).finally(() => {
      if (enVuelo.current.get(calId) !== vuelta) return;
      enVuelo.current.delete(calId);
      if (porReleer.current.has(calId) && !ocupado(calId)) {
        porReleer.current.delete(calId);
        void recargarMes(calId);
      }
    });
    return vuelta;
  };

  // Lo pendiente sale ya (al cerrar o esconder la pestaña). Por una referencia: el efecto que lo usa se monta una vez.
  const vaciarRef = useRef(vaciarMes);
  vaciarRef.current = vaciarMes;

  /**
   * Relee el espacio entero.
   *
   * Se usa al arrancar y al RECONECTAR: mientras el socket estuvo caído
   * pudo pasar cualquier cosa, y ninguno de esos eventos llegó. El
   * socket acelera; esto es lo que garantiza que lo que se ve es lo que
   * hay. Lo que se está guardando no se pisa con lo leído: se queda lo de
   * la pantalla y ese mes se relee al terminar.
   */
  const cargar = useCallback(async () => {
    try {
      const data = await db.loadWorkspace();
      const enPantalla = new Map(clientsRef.current.flatMap((c) => (c.calendars ?? []).map((k) => [k.id, k])));
      setClients(data.map((c) => ({
        ...c,
        calendars: c.calendars.map((k) => {
          if (ocupado(k.id) && enPantalla.has(k.id)) { porReleer.current.add(k.id); return enPantalla.get(k.id); }
          conocer(k);
          return k;
        }),
      })));
      setLoadError("");
    } catch (e) {
      setLoadError(e.message || "No se pudieron cargar los datos.");
    }
    setLoading(false);
  }, [conocer, ocupado]);

  useEffect(() => { void cargar(); }, [cargar, ownerId]);

  // ----------------------------------------------------------
  // Tiempo real
  //
  // Lo que llega por aquí es un ATAJO: evita recargar para enterarse de
  // lo que ha hecho el resto del equipo. La fuente de verdad sigue
  // siendo D1, y por eso al reconectar se relee entero: si se ha perdido
  // un evento, la relectura lo repone.
  //
  // DOS FILTROS QUE NO SON OPCIONALES
  //
  //  1. Los eventos de esta MISMA PESTAÑA se descartan. El Durable
  //     Object reparte a todos —no sabe de qué socket salió un cambio
  //     que le llegó por HTTP—, así que tu propio guardado vuelve. Si se
  //     aplicara, te pisaría lo que hubieras seguido escribiendo en los
  //     milisegundos siguientes: el cursor salta y la última palabra
  //     desaparece.
  //
  //  2. Un calendario que se está GUARDANDO aquí (pendiente o en marcha)
  //     no se pisa: aplicar la versión de otra persona te borraría lo que
  //     tienes a medias sin decir nada. Se relee cuando termina el
  //     guardado, que además ya juntó lo tuyo con lo suyo si chocaron
  //     (el 409 de la versión: ver «Guardar los meses», arriba).
  // ----------------------------------------------------------
  useEffect(() => {
    let yaEstuvo = false;
    vivo.conectar();

    const bajaEventos = vivo.al((ev) => {
      if (ev.tipo === "hola" || ev.tipo === "presencia") {
        const presentes = ev.presentes ?? [];
        setPresentes(presentes);
        // Quien se desconecta deja de estar editando nada. Sin esto, un
        // cierre de pestaña dejaba su aviso pegado a una publicación
        // para siempre: el `editando: false` del desmonte no llega
        // cuando el navegador se va de golpe.
        const vivos = new Set(presentes.map((p) => p.userId));
        setEditandoOtros((prev) => {
          const siguiente = Object.fromEntries(
            Object.entries(prev).filter(([, persona]) => vivos.has(persona?.userId)),
          );
          return Object.keys(siguiente).length === Object.keys(prev).length ? prev : siguiente;
        });
        return;
      }
      // Filtro 1: mi propio eco. Salvo la cola: al mover de día una publicación programada, la fecha nueva
      // la escribe el SERVIDOR (resincronizarCalendario) y quien la movió no la tiene en pantalla. Sin releer,
      // la tarjeta y el chip seguían diciendo la fecha vieja y parecía que no se había movido.
      // Y la aprobación contada como pieza («El cliente vio la pieza»): la escribió el servidor; releerla deja el mes al
      // día y que el sondeo no la anuncie después como «tu cliente acaba de responder».
      if (ev.por?.tab && ev.por.tab === db.PESTANA) {
        if (ev.tipo === "publicacion" || ev.tipo === "aprobacion") setPulso((n) => n + 1);
        return;
      }

      switch (ev.tipo) {
        case "cliente": {
          const nuevo = rowToClient(ev.cliente);
          setClients((prev) => {
            const previo = prev.find((c) => c.id === nuevo.id);
            // `rowToClient` deja `calendars: []`: la fila del cliente no
            // los trae. Pisarlos con eso vaciaría la lista de meses de la
            // pantalla de quien no ha tocado nada.
            const fusion = { ...nuevo, calendars: previo?.calendars ?? [] };
            return previo
              ? prev.map((c) => (c.id === nuevo.id ? fusion : c))
              : [...prev, fusion];
          });
          break;
        }

        case "cliente:fuera":
          setClients((prev) => prev.filter((c) => c.id !== ev.id));
          break;

        case "calendario": {
          const cal = db.calendarioDeFila(ev.calendario);
          // Filtro 2.
          if (ocupado(cal.id)) { porReleer.current.add(cal.id); break; }
          ponerMes(cal, ev.calendario.client_id);
          break;
        }

        case "calendario:recargar":
          // El mes no cabía en un mensaje (TOPE_EVENTO en worker/lib/vivo.js) o lo cambió el servidor: se relee ESE mes.
          if (ev.id) void recargarMes(ev.id, ev.clientId ?? null);
          else if (!pendingSaves.current.size) void cargar();
          break;

        case "calendario:fuera":
          setClients((prev) => prev.map((c) => ({
            ...c,
            calendars: (c.calendars ?? []).filter((cal) => cal.id !== ev.id),
          })));
          break;

        case "calendario:enlace":
          setClients((prev) => prev.map((c) => ({
            ...c,
            calendars: (c.calendars ?? []).map((cal) =>
              cal.id === ev.id ? { ...cal, shareEnabled: ev.enabled } : cal),
          })));
          break;

        // Tareas, banco, memorias y respuestas del cliente final: cada
        // panel carga lo suyo, así que no se parchea el estado desde
        // aquí —sería copiar su lógica en otro sitio—. Se les dice que
        // vuelvan a leer.
        case "tarea":
        case "tarea:fuera":
        case "tarea:reorden":
        case "tarea-rapida":
        case "tarea-rapida:fuera":
        case "tarea-rapida:reorden":
        case "responsable":
        case "ajustes":
        case "banco":
        case "banco:fuera":
        case "memoria":
        case "plantilla-imagen":
        case "plantilla-imagen:fuera":
        case "referencia-imagen":
        case "referencia-imagen:fuera":
        // Lo del equipo lo pinta la pantalla de Equipo, que carga lo
        // suyo: se le dice que vuelva a leer, igual que a los paneles.
        // La bandeja de avisos y el hilo interno: la campana y el panel
        // se releen solos con el pulso.
        case "avisos":
        // El Estudio: un trabajo avanzó o la galería cambió. La pestaña se relee sola con el pulso.
        case "estudio":
        // La bandeja: el webhook de Meta (o alguien del equipo) guardó comentarios o mensajes.
        case "bandeja":
        // Anuncios: se creó, activó o pausó una campaña. /campanas se relee con el pulso.
        case "anuncios":
        // El candado de la marca: llegó (o se decidió) un cambio de marca propuesto. Marca → Kit y voz se relee.
        case "marca:propuestas":
        case "nota":
        case "miembro":
        case "miembro:fuera":
        case "invitacion":
        case "invitacion:fuera":
          setPulso((n) => n + 1);
          break;

        // La plataforma cambió lo que esta empresa tiene apagado (0092): se vuelve a pedir la sesión, que lo trae, y
        // lo apagado desaparece (o aparece lo encendido) sin recargar.
        case "plan":
          void db.pedir("/yo")
            .then((d) => { if (d?.usuario) setSession?.({ user: d.usuario }); })
            .catch(() => {});
          break;

        // Las conversaciones del asistente (una por tema, de todo el equipo): el panel abierto relee su lista y,
        // si es la conversación que tiene delante, sus mensajes.
        case "chat:conversaciones":
          window.dispatchEvent(new CustomEvent("chat:conversaciones", { detail: ev }));
          break;

        // El banco de ideas único: cada vista que lo enseña se relee.
        case "banco-ideas":
          window.dispatchEvent(new CustomEvent("banco-ideas", { detail: ev }));
          break;

        // Las fórmulas UGC de la agencia: quien las tenga abiertas las relee.
        case "formulas-ugc":
          window.dispatchEvent(new CustomEvent("formulas-ugc", { detail: ev }));
          break;

        // Los videos animados de un cliente: quien tenga la lista o el video abierto lo relee.
        case "videos":
          window.dispatchEvent(new CustomEvent("videos", { detail: ev }));
          break;

        // La biblioteca de sonido (de un cliente o de la agencia): quien la tenga abierta, o «Sonido» de un video, relee.
        case "sonidos":
          window.dispatchEvent(new CustomEvent("sonidos", { detail: ev }));
          break;

        // Inspiración: el feed de un cliente se puso al día (el cron, otra persona): quien lo tenga abierto lo relee.
        case "inspiracion":
          window.dispatchEvent(new CustomEvent("inspiracion", { detail: ev }));
          break;

        // «Lo mejor»: el cron releyó los anuncios o clasificó piezas, o cambió el tope de créditos: quien lo vea relee.
        case "lo-mejor":
          window.dispatchEvent(new CustomEvent("lo-mejor", { detail: ev }));
          break;

        // Las ventas de la semana: el cliente las apuntó por su enlace (o alguien del equipo): quien las vea relee.
        case "ventas":
          window.dispatchEvent(new CustomEvent("ventas", { detail: ev }));
          if (ev.por?.userId === "cliente") setToast(`${ev.por?.nombre || "El cliente"} apuntó sus ventas de la semana.`);
          break;

        // El kit de WhatsApp de un cliente se guardó, o llegó una respuesta a «La voz de tus clientes»: quien lo vea relee.
        case "whatsapp":
          window.dispatchEvent(new CustomEvent("whatsapp", { detail: ev }));
          break;

        // El cliente envió su formulario de onboarding (o alguien lo marcó revisado): quien lo vea relee, y se avisa.
        case "formulario":
          window.dispatchEvent(new CustomEvent("formulario", { detail: ev }));
          if (ev.estado === "por-revisar" && ev.por?.userId === "cliente") setToast(`${ev.por.nombre || "Un cliente"} envió su formulario de onboarding: está por revisar en Marca → Formulario.`);
          break;

        case "editando":
          // Se guarda por publicación, no por persona: lo que hace falta
          // saber al abrir una es si alguien más la tiene delante.
          setEditandoOtros((prev) => {
            const siguiente = { ...prev };
            if (ev.activo) siguiente[ev.postId] = ev.por;
            else delete siguiente[ev.postId];
            return siguiente;
          });
          break;

        case "aprobacion":
          setPulso((n) => n + 1);
          setToast(ev.motivo === "pieza"
            ? `${ev.por?.nombre ?? "Alguien del equipo"} contó como aprobada la pieza de una publicación: ya está por programar.`
            : `${ev.por?.nombre ?? "El cliente"} acaba de responder en el calendario.`);
          break;

        case "comentario":
          setPulso((n) => n + 1);
          if (ev.por?.userId === "cliente") setToast(`${ev.por?.nombre ?? "El cliente"} dejó un comentario.`);
          break;

        case "revision":
          setPulso((n) => n + 1);
          setToast(`${ev.por?.nombre ?? "El cliente"} terminó y envió su revisión.`);
          break;

        case "metricas":
          setPulso((n) => n + 1);
          break;

        case "auditoria":
          setPulso((n) => n + 1);
          if (ev.estado === "error" && ev.por?.userId === "sistema") setToast("La auditoría no se pudo terminar: el motivo está en Auditorías.");
          break;

        case "biblioteca":
          setPulso((n) => n + 1);
          break;

        case "informe":
          setPulso((n) => n + 1);
          if (ev.estado === "listo" && ev.por?.userId === "sistema") setToast("El informe mensual está listo.");
          break;

        // La cola de publicación: la mueve el cron, sin nadie delante. Se
        // avisa de lo que sale y de lo que falla; lo demás sólo refresca.
        case "publicacion":
          setPulso((n) => n + 1);
          if (ev.aviso) setToast(ev.aviso);
          else if (ev.estado === "publicada") setToast(`Publicada ${ev.variante === "historia" ? "la historia " : ""}en ${NOMBRE_RED[ev.red] ?? ev.red}.`);
          else if (ev.estado === "error") setToast(`No se pudo publicar en ${NOMBRE_RED[ev.red] ?? ev.red}. El motivo está en Producción.`);
          break;

        default:
          break;
      }
    });

    const bajaEstado = vivo.alCambiarEstado((e) => {
      setEstadoVivo(e);
      if (e !== "conectado") return;
      // La primera conexión no recarga: los datos acaban de llegar. Las
      // siguientes sí, porque son una RE-conexión y ahí sí hay un hueco
      // que tapar.
      if (yaEstuvo) void cargar();
      yaEstuvo = true;
    });

    return () => {
      bajaEventos();
      bajaEstado();
      vivo.desconectar();
    };
  }, [cargar, ocupado, ponerMes, recargarMes, setSession]);

  useEffect(() => {
    const flush = () => { for (const calId of [...pendingSaves.current.keys()]) vaciarRef.current(calId).catch(() => {}); };
    const onVisChange = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisChange);
      flush();
    };
  }, []);

  // Los mensajes se anuncian en una región aria-live en lugar de alert(),
  // que interrumpe al lector de pantalla y bloquea la interfaz.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Las historias automáticas necesitan su imagen, y esa la dibuja un lienzo: se preparan al abrir, sin que nadie
  // lo pida, las de lo publicado desde la última vez (una vez por sesión; los módulos van aparte del arranque).
  useEffect(() => {
    if (yo.soloLectura) return undefined;
    const t = setTimeout(() => {
      import("./lib/historiasAutoApi").then((m) => m.prepararEnSegundoPlano()).catch(() => {});
      // Y lo que el Estudio terminó en el servidor sin nadie mirando y espera el lienzo (texto de plantilla, logo).
      import("./lib/encargosApi").then((m) => m.terminarPendientes(yo.id)).catch(() => {});
    }, 20_000);
    return () => clearTimeout(t);
  }, [yo.soloLectura, yo.id]);

  // ----------------------------------------------------------
  // De la dirección a lo que se mira
  //
  // Al revés que antes: la URL manda y el cliente y el calendario salen
  // de ella. Por eso recargar ya no pierde el sitio, y por eso un enlace
  // pegado en un mensaje abre exactamente lo mismo que veía quien lo
  // mandó.
  // ----------------------------------------------------------
  const slugsCliente = useMemo(() => slugsDeClientes(clients), [clients]);
  const client = useMemo(
    () => porRuta(clients, slugsCliente, ruta.cliente),
    [clients, slugsCliente, ruta.cliente],
  );
  const selectedClientId = client?.id ?? null;

  const slugsCal = useMemo(() => slugsDeCalendarios(client?.calendars ?? []), [client]);
  // Calendario siempre activo: la dirección dice QUÉ MES se mira
  // («octubre-2026»), tenga cajón o no. Sin mes, el de hoy. Los enlaces
  // de antes, con el nombre o el id del calendario, siguen valiendo: se
  // traducen al mes de ese calendario.
  const mesVisto = useMemo(() => {
    const porSlug = mesDeSlug(ruta.calendario);
    if (porSlug) return porSlug;
    const viejo = porRuta(client?.calendars ?? [], slugsCal, ruta.calendario);
    if (viejo) return { year: viejo.year, month: viejo.month };
    return mesDeFecha(fechaEnZona());
  }, [client, slugsCal, ruta.calendario]);
  // Sin cajón en la base, el mes se ve igual: vacío. Se crea al escribir.
  const calendar = useMemo(() => {
    if (!client) return null;
    return (client.calendars ?? []).find((k) => esMismoMes(k, mesVisto)) ?? calendarioVirtual(mesVisto.year, mesVisto.month);
  }, [client, mesVisto]);
  const selectedCalId = calendar?.id ?? null;
  // La última sub-sección que se miró de cada pestaña (Marca → Kit…): al volver a la pestaña, se vuelve ahí.
  const ultimaSeccion = useRef({});
  useEffect(() => { if (ruta.pestana && ruta.seccion) ultimaSeccion.current[ruta.pestana] = ruta.seccion; }, [ruta]);
  const idsPestanas = useId();

  /**
   * Navega a un cliente, y opcionalmente a uno de sus calendarios.
   *
   * `lista` existe porque justo después de crear o importar algo, el
   * estado todavía no lo tiene: el slug hay que calcularlo sobre la
   * lista que va a haber, no sobre la que hay. Sin eso, un cliente
   * recién creado navegaba a una dirección que aún no resolvía.
   */
  const irA = useCallback((clienteId, calId = null, lista = clients) => {
    if (!clienteId) { navegar("/"); return; }
    const cliente = lista.find((c) => c.id === clienteId);
    const slug = slugsDeClientes(lista).get(clienteId) ?? clienteId;
    // El mes de ese calendario, no su nombre: la dirección dice qué mes se mira.
    const cal = calId ? (cliente?.calendars ?? []).find((k) => k.id === calId) : null;
    const calSlug = cal ? slugDeMes(cal.year, cal.month) : calId;
    navegar(construirRuta({ cliente: slug, calendario: calSlug }));
  }, [clients]);

  /** A un mes concreto del cliente, tenga cajón o no. */
  const irAMes = useCallback((clienteId, { year, month }) => {
    const slug = slugsDeClientes(clients).get(clienteId) ?? clienteId;
    navegar(construirRuta({ cliente: slug, calendario: slugDeMes(year, month) }));
  }, [clients]);

  /**
   * «Preparar el mes» (y «Nuevo calendario» del buscador): el ASISTENTE DEL MES del mes que se mira, en el calendario
   * (calendario/AsistenteMes.jsx). Va por la dirección (`?asistente=1`): CalendarView lo abre al llegar o, si ya estaba
   * en ese mes, al oír el cambio de dirección. «Planificar a mano» (PlanWizard) se abre desde dentro del asistente.
   */
  const abrirAsistenteDelMes = useCallback(() => {
    if (!selectedClientId) return;
    const slug = slugsDeClientes(clients).get(selectedClientId) ?? selectedClientId;
    navegar(`${construirRuta({ cliente: slug, calendario: slugDeMes(mesVisto.year, mesVisto.month) })}?asistente=1`);
  }, [clients, selectedClientId, mesVisto]);

  // Una dirección que no resuelve —cliente borrado, enlace viejo, un
  // nombre cambiado— vuelve al inicio en vez de dejar la pantalla vacía
  // sin explicar nada. Se hace REEMPLAZANDO: no es navegar, es corregir,
  // y meterlo en el historial obligaría a pulsar «atrás» dos veces.
  useEffect(() => {
    // Con un error de carga no se corrige nada: la lista está vacía
    // porque no se ha podido leer, no porque el cliente no exista, y
    // devolver al inicio borraría la dirección a la que hay que volver
    // cuando la red se recupere.
    if (loading || loadError || !ruta.cliente) return;
    if (!client) {
      setToast("Ese cliente ya no está. Te hemos devuelto al inicio.");
      navegar("/", { reemplazar: true });
    }
  }, [loading, loadError, ruta.cliente, client]);

  // Contarle al equipo dónde estoy. Es lo que dibuja los avatares sobre
  // el cliente en la lista de al lado.
  useEffect(() => {
    vivo.mirar(selectedClientId, esVirtual(calendar) ? null : selectedCalId);
  }, [selectedClientId, selectedCalId, calendar]);

  // La empresa en la que trabajo hoy. Se lee al entrar —la de ayer ya
  // no vale— y se le cuenta al equipo por la presencia.
  const [foco, setFoco] = useState(() => leerFoco(yo.id, fechaEnZona()));
  useEffect(() => { vivo.enfocar(foco); }, [foco]);
  const cambiarFoco = useCallback((clienteId) => {
    guardarFoco(yo.id, fechaEnZona(), clienteId);
    setFoco(clienteId || null);
  }, [yo.id]);

  const fallo = (accion) => (e) => setToast(`No se pudo ${accion}: ${e.message}`);

  // Deja escapar el error a propósito: ClientModal lo muestra dentro del
  // diálogo y lo mantiene abierto con los datos, en vez de cerrarse y
  // perderlos.
  const saveClient = async (c) => {
    const isNew = !clients.find((x) => x.id === c.id || x.id === c.dbId);
    const guardado = await db.saveClient(c, ownerId);
    // El estado se actualiza en forma de función: entre el render y esta
    // línea puede haber entrado un cambio de la otra persona por el
    // socket, y reemplazar la lista entera con la de antes lo perdería.
    setClients((prev) => (prev.find((x) => x.id === guardado.id)
      ? prev.map((x) => (x.id === guardado.id ? guardado : x))
      : [...prev, guardado]));
    // Para NAVEGAR, en cambio, hace falta la lista que va a haber: el
    // slug depende de los nombres que hay alrededor, y con la de ahora un
    // cliente recién creado iría a una dirección que todavía no resuelve
    // y rebotaría al inicio.
    // Y conservando su SITIO en la lista, no empujándolo al final: el
    // orden es lo que decide, cuando dos clientes normalizan al mismo
    // slug, cuál se queda el limpio. Moverlo cambiaría la dirección de un
    // cliente que sólo se estaba renombrando.
    irA(guardado.id, null, clients.some((x) => x.id === guardado.id)
      ? clients.map((x) => (x.id === guardado.id ? guardado : x))
      : [...clients, guardado]);
    setEditingClient(null);
    setShowClientModal(false);

    if (isNew) {
      db.loadTaskTemplates()
        .then((templates) => {
          if (templates.length) return db.applyTemplatesToClient(guardado.id, templates);
        })
        .catch(() => {});
    }
  };

  // Guarda un cliente sin tocar la selección ni cerrar diálogos.
  // `saveClient` sirve al modal de alta y edición: además de guardar,
  // cambia de cliente y cierra la ficha. Para lo que se guarda de fondo
  // —la receta visual compilada, el ADN releído— eso sería un salto de
  // pantalla cada vez.
  const persistClient = async (c) => {
    try {
      const guardado = await db.saveClient(c, ownerId);
      setClients((prev) => prev.map((x) => (x.id === guardado.id ? guardado : x)));
    } catch (e) {
      console.error("No se pudo guardar el cliente:", e);
    }
  };

  const deleteClient = async (id) => {
    try {
      await db.deleteClient(id);
      setClients((prev) => prev.filter((c) => c.id !== id));
      if (selectedClientId === id) irA(null);
    } catch (e) {
      fallo("borrar el cliente")(e);
    }
  };

  /** Las fechas especiales de un cliente (lib/fechasEspeciales.js): se guardan con el cliente. */
  const guardarFechasCliente = async (fechas) => {
    const id = selectedClientId;
    const cliente = clientsRef.current.find((c) => c.id === id);
    if (!cliente) return;
    setClients((prev) => prev.map((c) => (c.id === id ? { ...c, fechasEspeciales: fechas } : c)));
    await db.saveClient({ ...cliente, fechasEspeciales: fechas }, ownerId);
  };

  /**
   * El plan semanal ÚNICO de un cliente (lib/planSemanal.js): formato, tipo, hora y nota de cada día, y las columnas de
   * antes derivadas (las lee la IA). Por su ruta (`PUT /api/clientes/<id>/plan-semanal`), no con la ficha entera. Deja
   * escapar el error: el editor lo dice y se queda abierto. `clienteId`: el de la ficha que se edita (por defecto, el
   * que se mira).
   */
  const guardarPlanCliente = async (cambio, clienteId = selectedClientId) => {
    const cliente = clientsRef.current.find((c) => c.id === clienteId);
    if (!cliente) return null;
    const fila = await db.guardarPlanSemanal(cliente.dbId || cliente.id, cambio);
    const g = rowToClient(fila);
    const campos = { planSemanal: g.planSemanal, planContenido: g.planContenido, ritmoContenido: g.ritmoContenido, notasSemana: g.notasSemana };
    setClients((prev) => prev.map((c) => (c.id === clienteId ? { ...c, ...campos } : c)));
    return campos;
  };

  /** Lo esencial de la marca (0102): un paso o varios. El eco de esta pestaña se descarta, así que se pone aquí. */
  const guardarEsencialCliente = async (clienteId, cambios) => {
    const cliente = clientsRef.current.find((c) => c.id === clienteId);
    if (!cliente) return null;
    const g = rowToClient(await db.guardarEsencial(cliente.dbId || cliente.id, cambios));
    setClients((prev) => prev.map((c) => (c.id === clienteId ? { ...c, esencial: g.esencial } : c)));
    return g.esencial;
  };

  /**
   * Los días fijos de una empresa en Mi día por semanas. Primero en pantalla (el eco de esta pestaña se descarta) y
   * luego en el servidor; si falla, vuelve lo de antes y el error sube a quien lo pidió.
   */
  const guardarDiasEmpresa = async (clienteId, dias) => {
    const es = (c) => c.id === clienteId || c.dbId === clienteId;
    const antes = clientsRef.current.find(es)?.diasTrabajo ?? [];
    setClients((prev) => prev.map((c) => (es(c) ? { ...c, diasTrabajo: dias } : c)));
    try {
      const fila = await db.guardarDiasTrabajo(clienteId, dias);
      const guardados = rowToClient(fila).diasTrabajo;
      setClients((prev) => prev.map((c) => (es(c) ? { ...c, diasTrabajo: guardados } : c)));
    } catch (e) {
      setClients((prev) => prev.map((c) => (es(c) ? { ...c, diasTrabajo: antes } : c)));
      throw e;
    }
  };

  /**
   * Del banco de ideas a un día del calendario. Devuelve si entró: quien la
   * llevó la quita del banco SÓLO entonces —antes se borraba del banco aunque
   * el día no estuviera en el mes (siempre en un mes sin cajón) y se esfumaba—.
   */
  const ideaAlCalendario = async (bankPost, fecha) => {
    const clienteId = selectedClientId;
    const mes = mesDeFecha(fecha);
    if (!clienteId || !mes) return false;
    try {
      const real = await asegurarMes(clienteId, mes);
      const base = pendingSaves.current.get(real.id)?.cal
        ?? clientsRef.current.find((c) => c.id === clienteId)?.calendars?.find((k) => k.id === real.id)
        ?? real;
      const post = deIdeaAPublicacion(bankPost);
      updateCalendar(real.id, ponerEnDia(base, fecha, post));
      // Lo que trajo de referencia (un video de otra cuenta, en la galería) lo USA ahora una publicación: así la
      // papelera de la galería no se lo lleva. En diferido: lib/estudio.js no va en el arranque.
      const usados = (post.referencias ?? []).filter((r) => r.id);
      if (usados.length) {
        const idCliente = clientsRef.current.find((c) => c.id === clienteId)?.dbId || clienteId;
        import("./lib/estudio").then(({ apuntarUso }) => Promise.all(usados.map((r) => apuntarUso(idCliente, r.id, { calendarId: real.dbId || real.id, postId: post.id }))))
          .catch(() => {});
      }
      return true;
    } catch (e) {
      fallo("llevar la idea al calendario")(e);
      return false;
    }
  };

  /** Sólo estado: lo usan las aprobaciones en vivo, que no deben persistirse. */
  const updateCalendarLocal = (calId, updatedCal) => {
    setClients((prev) =>
      prev.map((c) =>
        c.id !== selectedClientId ? c : { ...c, calendars: c.calendars.map((cal) => (cal.id === calId ? updatedCal : cal)) }
      )
    );
  };

  /** Estado inmediato y escritura agrupada: la interfaz no espera a la red. */
  const updateCalendar = (calId, updatedCal) => {
    updateCalendarLocal(calId, updatedCal);
    // La base es la versión de la que parte la PRIMERA edición de esta tanda: las siguientes salen de ella.
    const base = pendingSaves.current.get(calId)?.base ?? enServidor.current.get(calId) ?? null;
    pendingSaves.current.set(calId, { cal: updatedCal, clientDbId: selectedClientId, ownerId, base });
    clearTimeout(saveTimers.current.get(calId));
    saveTimers.current.set(calId, setTimeout(() => {
      saveTimers.current.delete(calId);
      vaciarMes(calId).catch(() => {});
    }, 600));
  };

  const retrySave = () => {
    if (!saveError) return;
    const { calId: cId, entry } = saveError;
    setSaveError(null);
    // Si se siguió escribiendo después del fallo, lo pendiente ya lo lleva dentro.
    if (!pendingSaves.current.has(cId)) pendingSaves.current.set(cId, entry);
    vaciarMes(cId).then(() => setToast("Calendario guardado correctamente.")).catch(() => {});
  };

  const deleteCalendar = async (calId) => {
    try {
      clearTimeout(saveTimers.current.get(calId));
      saveTimers.current.delete(calId);
      pendingSaves.current.delete(calId);
      enServidor.current.delete(calId);
      await db.deleteCalendar(calId);
      setClients((prev) =>
        prev.map((c) =>
          c.id !== selectedClientId ? c : { ...c, calendars: c.calendars.filter((cal) => cal.id !== calId) }
        )
      );
      if (selectedCalId === calId) irA(selectedClientId);
    } catch (e) {
      fallo("borrar el calendario")(e);
    }
  };

  /**
   * El cajón de un mes, creándolo si todavía no existe (calendario
   * siempre activo). Dos llamadas seguidas al mismo mes comparten la
   * misma petición, y el servidor garantiza un solo mes por cliente.
   */
  const creandoMes = useRef(new Map());
  const asegurarMes = useCallback(async (clienteId, { year, month }) => {
    const cliente = clientsRef.current.find((c) => c.id === clienteId);
    const existente = (cliente?.calendars ?? []).find((k) => k.year === year && k.month === month);
    if (existente) return existente;
    const clave = `${clienteId}|${year}|${month}`;
    if (!creandoMes.current.has(clave)) {
      const promesa = db.mesDeCalendario(cliente?.dbId || clienteId, year, month)
        .then((cal) => { ponerMes(cal, clienteId); return cal; })
        .finally(() => creandoMes.current.delete(clave));
      creandoMes.current.set(clave, promesa);
    }
    return creandoMes.current.get(clave);
  }, [ponerMes]);

  /**
   * Escribir en un mes que aún no tiene cajón: se crea y lo escrito se
   * lleva a él. Si alguien lo creó a la vez, lo suyo se queda y lo mío se
   * añade (`fusionarEnMes`).
   */
  const escribirEnMesVacio = async (virtual, cambiado) => {
    try {
      const real = await asegurarMes(selectedClientId, virtual);
      // Lo último que ya se escribió en ese mes (si otra edición llegó
      // antes a este punto) va por delante de lo que devolvió el servidor.
      const base = pendingSaves.current.get(real.id)?.cal ?? real;
      updateCalendar(real.id, fusionarEnMes(base, cambiado));
    } catch (e) {
      fallo("crear el mes")(e);
    }
  };

  /**
   * El asistente crea una publicación en OTRO mes que el que se mira: se
   * obtiene (o se crea) ese mes y se mete en su día. Devuelve el mes.
   */
  const crearEnOtroMes = async (fecha, post) => {
    const mes = mesDeFecha(fecha);
    if (!mes || !selectedClientId) throw new Error("Fecha no válida.");
    const real = await asegurarMes(selectedClientId, mes);
    const base = pendingSaves.current.get(real.id)?.cal ?? real;
    updateCalendar(real.id, ponerEnDia(base, fecha, post));
    return mes;
  };

  /**
   * Cambia una publicación del cliente que se mira, esté en el mes que esté (el asistente pone en ella piezas ya
   * hechas de la galería). Parte de lo último escrito en ese mes, no del estado de antes. → el id de su calendario, o
   * null si no está en ninguno.
   */
  const cambiarPublicacion = (postId, cambiar) => {
    const cliente = clientsRef.current.find((c) => c.id === selectedClientId);
    for (const cal of cliente?.calendars ?? []) {
      const base = pendingSaves.current.get(cal.id)?.cal ?? cal;
      if (!(base.days ?? []).some((d) => (d.posts ?? []).some((p) => p.id === postId))) continue;
      updateCalendar(cal.id, { ...base, days: base.days.map((d) => ({ ...d, posts: (d.posts ?? []).map((p) => (p.id === postId ? cambiar(p) : p)) })) });
      return base.dbId || cal.id;
    }
    return null;
  };

  /**
   * Una pieza del Estudio (el lote de anuncios) al calendario del cliente que
   * se mira: obtiene (o crea) su mes y la mete en su día. Devuelve el id del
   * calendario, para apuntar que la pieza la usa una publicación.
   */
  const llevarAlCalendario = async (fecha, post) => {
    const mes = mesDeFecha(fecha);
    if (!mes || !selectedClientId) throw new Error("Fecha no válida.");
    const real = await asegurarMes(selectedClientId, mes);
    const base = pendingSaves.current.get(real.id)?.cal ?? real;
    updateCalendar(real.id, ponerEnDia(base, fecha, post));
    return real.id;
  };

  /** Guarda YA lo pendiente de un calendario (sin esperar al agrupado), y espera al guardado que ya estuviera en marcha. */
  const guardarYa = (calId) => vaciarMes(calId);

  /**
   * Llevar una publicación a otro mes. Antes se guarda lo pendiente de
   * este mes: el servidor mueve lo que hay en D1, y un guardado agrupado
   * que saliera después devolvería la publicación a su sitio. Si está
   * con el cliente, se avisa de que la verá en el enlace del otro mes.
   * Devuelve el calendario de destino, o null si no se movió.
   */
  const moverAOtroMes = async (origenCal, postId, fecha, { abrir = false, sinPreguntar = false } = {}) => {
    const destino = mesDeFecha(fecha);
    if (!origenCal || esVirtual(origenCal) || !destino) return null;
    const post = (origenCal.days ?? []).flatMap((d) => d.posts ?? []).find((p) => p.id === postId);
    if (!post) return null;
    const nombreDestino = `${MONTHS[destino.month].toLowerCase()} ${destino.year}`;
    if (!sinPreguntar && origenCal.shareToken && post.status !== "published"
      && !await preguntar(`Tu cliente la verá en el enlace de ${nombreDestino}, no en el de ${MONTHS[origenCal.month].toLowerCase()}. Su aprobación y su conversación van con ella. ¿Moverla?`, { si: "Moverla" })) {
      return null;
    }
    try {
      await guardarYa(origenCal.id);
      const { origen, destino: calDestino } = await db.moverDeMes(origenCal.dbId || origenCal.id, postId, fecha);
      calendarioGuardado(selectedClientId, origen);
      calendarioGuardado(selectedClientId, calDestino);
      setToast(`Movida al ${Number(fecha.slice(8))} de ${MONTHS[destino.month].toLowerCase()} de ${destino.year}.`);
      if (abrir) {
        setPostPedido({ calId: calDestino.id, postId });
        irAMes(selectedClientId, destino);
      }
      return calDestino;
    } catch (e) {
      fallo("mover la publicación")(e);
      return null;
    }
  };

  /**
   * El asistente escribe en el mes que se eligió. Si ese mes ya tiene
   * cajón —un solo mes por cliente—, lo generado se AÑADE a lo que hay:
   * antes creaba un calendario nuevo aunque ya existiera otro del mismo mes.
   */
  const handleWizardGenerate = async (calendarData) => {
    const generado = {
      campaign: calendarData.campaign,
      weekConcepts: calendarData.weekConcepts,
      offers: calendarData.offers || "",
      promoCode: calendarData.promoCode || "",
      days: calendarData.days,
    };
    const mes = { year: calendarData.year, month: calendarData.month };
    try {
      const real = await asegurarMes(selectedClientId, mes);
      await guardarYa(real.id);
      const base = clientsRef.current.find((c) => c.id === selectedClientId)?.calendars?.find((k) => k.id === real.id) ?? real;
      const fusion = {
        ...fusionarEnMes(base, generado),
        // Lo que el asistente decide del mes sí manda: es para eso.
        ...(generado.campaign ? { campaign: generado.campaign } : {}),
        ...(generado.weekConcepts?.length ? { weekConcepts: generado.weekConcepts } : {}),
        ...(generado.offers ? { offers: generado.offers } : {}),
        ...(generado.promoCode ? { promoCode: generado.promoCode } : {}),
        // El objetivo, el foco y las etapas del embudo: el motor de ideas los lee del calendario (estrategiaDelCalendario).
        ...(calendarData.estrategia ? { opciones: { ...(base.opciones || {}), estrategia: calendarData.estrategia } } : {}),
        generatedAt: new Date().toISOString(),
      };
      const guardado = await db.saveCalendar(fusion, selectedClientId, ownerId, { base: enServidor.current.get(real.id) ?? null });
      calendarioGuardado(selectedClientId, guardado);
      irAMes(selectedClientId, mes);
      setShowWizard(false);
      // «Planificar mes» borra su borrador sólo si se creó (lib/planMes.js): si falló, lo escrito se queda.
      return true;
    } catch (e) {
      fallo("planificar el mes")(e);
      return false;
    }
  };

  const exportJSON = () => {
    const data = { clients, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "juancito-ads-" + Date.now() + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast("Copia de seguridad descargada.");
  };

  const importJSON = (file) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      let data;
      try {
        data = JSON.parse(e.target.result);
      } catch {
        setToast("Archivo inválido: no se pudo leer el JSON.");
        return;
      }

      if (Array.isArray(data.clients)) {
        // Se añaden a lo que ya hay en la nube; antes se reemplazaba el
        // estado entero y los clientes existentes desaparecían de la vista
        // aunque siguieran en la base de datos.
        setToast("Importando…");
        try {
          const añadidos = [];
          for (const c of data.clients) {
            const copia = { ...c };
            delete copia.dbId;
            const guardado = await db.saveClient(copia, ownerId);
            for (const cal of c.calendars ?? []) {
              const calCopia = { ...cal };
              delete calCopia.dbId;
              delete calCopia.shareToken;
              const calGuardado = await db.saveCalendar(calCopia, guardado.id, ownerId);
              guardado.calendars = [...(guardado.calendars ?? []), calGuardado];
              conocer(calGuardado);
            }
            añadidos.push(guardado);
          }
          setClients((prev) => [...prev, ...añadidos]);
          if (añadidos.length) irA(añadidos[0].id, null, [...clients, ...añadidos]);
          setToast(`Importados ${añadidos.length} clientes.`);
        } catch (err) {
          fallo("importar")(err);
        }
      } else if (data.aprobaciones && data.calendarioId) {
        importReviewsData(data);
      } else {
        setToast("El archivo no contiene clientes ni revisiones.");
      }
    };
    reader.readAsText(file);
  };

  const importReviewsData = (reviewData) => {
    if (!calendar) {
      setToast("Selecciona un calendario antes de importar revisiones.");
      return;
    }
    const { aprobaciones } = reviewData;
    if (!aprobaciones || typeof aprobaciones !== "object") return;
    let updated = 0;
    const newDays = (calendar.days || []).map((d) => ({
      ...d,
      posts: (d.posts || []).map((p) => {
        const review = aprobaciones[p.id];
        if (!review) return p;
        updated++;
        return {
          ...p,
          status: review.estado === "aprobado" ? "approved" : review.estado === "cambios" ? "rejected" : p.status,
          comment: review.comentario || p.comment,
        };
      }),
    }));
    updateCalendar(selectedCalId, { ...calendar, days: newDays });
    setToast(`Importadas ${updated} revisiones.`);
  };

  const openNewClient = () => {
    setEditingClient(null);
    setShowClientModal(true);
    setShowDrawer(false);
  };

  // Escoger otro cliente desde la barra lateral o el cajón: a su misma
  // pestaña (y en el calendario, al mismo mes), no siempre al calendario.
  const selectClient = (id) => {
    const slug = slugsDeClientes(clients).get(id) ?? id;
    navegar(rutaDeOtroCliente(ruta, slug));
    setShowDrawer(false);
  };

  // ----------------------------------------------------------
  // Atajos: Ctrl+K (⌘K en Mac) abre el buscador desde cualquier sitio.
  // ----------------------------------------------------------
  useEffect(() => {
    const tecla = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowBuscador((v) => !v);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const elegirDelBuscador = (r) => {
    setShowBuscador(false);
    const a = r.accion;
    if (a.tipo === "ruta") navegar(a.ruta);
    else if (a.tipo === "asistente") setShowChat(true);
    else if (a.tipo === "subir") setShowSubir(true);
    else if (a.tipo === "nuevo-cliente") openNewClient();
    else if (a.tipo === "nuevo-calendario") abrirAsistenteDelMes();
    else if (a.tipo === "pestana" && selectedClientId) navegar(construirRuta({ cliente: slugsCliente.get(selectedClientId) ?? selectedClientId, pestana: a.pestana }));
    else if (a.tipo === "cliente") irA(a.clienteId);
    else if (a.tipo === "calendario") irA(a.clienteId, a.calId);
    else if (a.tipo === "publicacion") {
      setPostPedido({ calId: a.calId, postId: a.postId });
      irA(a.clienteId, a.calId);
    }
  };
  const publicacionAbierta = useCallback(() => setPostPedido(null), []);
  // «Enviar formulario» (la cabecera del cliente) está copiando: el botón no se pulsa dos veces.
  const [enviandoFormulario, setEnviandoFormulario] = useState(false);
  // Un enlace de aviso (`/cliente/…/…?publicacion=<id>`) abre esa publicación.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const postId = q.get("publicacion");
    if (!postId || !selectedCalId) return;
    setPostPedido({ calId: selectedCalId, postId });
    q.delete("publicacion");
    const resto = q.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${resto ? `?${resto}` : ""}`);
  }, [selectedCalId, ruta]);
  // «Subir» guarda el calendario por su cuenta: el eco de la propia pestaña
  // se ignora, así que el estado se pone al día aquí.
  const calendarioGuardado = (clientId, cal) => ponerMes(cal, clientId);
  // Lo pendiente de ese calendario ya va dentro de lo que guarda «Subir»
  // (sale del estado); si se guardara después, pisaría la publicación nueva.
  const soltarPendiente = (calId) => {
    clearTimeout(saveTimers.current.get(calId));
    saveTimers.current.delete(calId);
    pendingSaves.current.delete(calId);
  };
  // Desde Programación o Mi día: abrir la publicación de una fila de la cola.
  const abrirPublicacionDeCola = ({ clientId, calendarId, postId }) => {
    if (calendarId && postId) setPostPedido({ calId: calendarId, postId });
    irA(clientId, calendarId);
  };

  if (loading) return <Aviso>Cargando tus clientes…</Aviso>;
  if (loadError) return <Aviso tono="alert">{loadError}</Aviso>;

  const pestana = client ? (ruta.pestana ?? "calendario") : null;
  // Modo negocio con UNA marca (0095): menú corto y sin lista de clientes. Con dos, vuelve la lista. La agencia, nunca.
  const marcaUnica = modoNegocio() && clients.length === 1 ? slugsCliente.get(clients[0].id) ?? clients[0].id : null;
  const slugCliente = client ? slugsCliente.get(client.id) ?? client.id : null;
  // Las tareas de un cliente ya no son una pestaña: llevan a «Mi día» en su vista por empresa, con la de este cliente
  // (y desde ahí, a su lista entera, la de siempre, en `/cliente/<slug>/tareas`).
  const irATareasDelCliente = () => navegar(`/tareas?empresa=${encodeURIComponent(client?.dbId || client?.id || "")}`);
  // «Enviar formulario»: crea (o reutiliza) el enlace del formulario de onboarding y copia el mensaje para WhatsApp. Lo
  // del formulario se carga al pulsar, no con la aplicación. Si el navegador no deja copiar, lo enseña Marca → Formulario.
  const enviarFormulario = async () => {
    if (!client || enviandoFormulario) return;
    setEnviandoFormulario(true);
    try {
      const { mensajeDelFormulario } = await import("./lib/formularioApi");
      const { texto } = await mensajeDelFormulario(client);
      try {
        await navigator.clipboard.writeText(texto);
        setToast(`Mensaje del formulario copiado: pégalo en el WhatsApp de ${client.name}.`);
      } catch {
        irAPestana("marca", "formulario");
        setToast("No se pudo copiar solo: copia el mensaje desde Marca → Formulario.");
      }
    } catch (e) {
      setToast(`No se pudo crear el enlace del formulario: ${e.message}`);
    } finally {
      setEnviandoFormulario(false);
    }
  };
  const irAPestana = (p, seccion = ultimaSeccion.current[p] ?? null) =>
    (p === "tareas" ? irATareasDelCliente() : navegar(construirRuta({ cliente: slugCliente, pestana: p, seccion })));
  // Lo que la plataforma le apagó a esta empresa (0092): la pestaña Anuncios ni aparece.
  const pestanasDelCliente = marcaUnica ? PESTANAS_DE_NEGOCIO : apagada("anuncios") ? PESTANAS_DEL_CLIENTE.filter(([id]) => id !== "anuncios") : PESTANAS_DEL_CLIENTE;
  const pestanaVisible = pestanasDelCliente.some(([id]) => id === pestana);
  // En pantalla ancha el asistente se acopla a la derecha y el contenido
  // se aparta: se trabaja con el calendario a la vista, sin fondo oscuro.
  // La barra de abajo del teléfono (docs/auditoria-movil-2026-12.md): «Calendario» abre el del cliente que se está
  // viendo, o el último que se tocó, o el primero; y «＋ Crear» reúne todo lo que empieza una pieza.
  const slugDe = (id) => slugsCliente.get(id) ?? id;
  const irAlCalendarioDelTelefono = () => {
    if (client) return irA(client.id, selectedCalId);
    const id = (foco && clients.some((c) => c.id === foco) ? foco : null) ?? clients[0]?.id;
    return id ? navegar(construirRuta({ cliente: slugDe(id) })) : navegar("/");
  };
  const alCalendarioCon = (capa) => (id) => { pedirAlCalendario(id, capa); navegar(construirRuta({ cliente: slugDe(id) })); };
  const opcionesDeCrear = [
    !yo.soloLectura && { id: "idea", icono: "bulb", titulo: "Una idea rápida", nota: "Anótala o pega un enlace", hacer: (id) => setGuardarRef({ clienteId: id }) },
    !yo.soloLectura && { id: "subir", icono: "upload", titulo: "Foto o video", nota: "Del teléfono, a su día", archivos: true, hacer: (id, archivos = null) => setShowSubir({ clienteId: id, archivos }) },
    !yo.soloLectura && { id: "disenar", icono: "wand", titulo: "Diseñar con IA", nota: "Dile qué quieres", pideCliente: true, hacer: (id) => navegar(construirRuta({ cliente: slugDe(id), pestana: "crear", seccion: "director" })) },
    { id: "recrear", icono: "trending", titulo: "Recrear lo que funciona", nota: marcaUnica ? "De tu rubro" : "De la competencia y lo tuyo", hacer: (id) => (marcaUnica ? navegar(construirRuta({ cliente: marcaUnica, pestana: "referencias" })) : navegar(id && client ? construirRuta({ cliente: slugDe(id), pestana: "referencias", seccion: "inspiracion" }) : "/lo-mejor")) },
    !yo.soloLectura && { id: "planear", icono: "calendar", titulo: marcaUnica ? "Planear la semana" : "Preparar el mes", nota: marcaUnica ? "O el mes, en cuatro pasos" : "De la estrategia al envío", pideCliente: true, hacer: alCalendarioCon("planear") },
    !yo.soloLectura && !apagada("anuncios") && { id: "campana", icono: "megaphone", titulo: "Campaña de un producto", nota: "Tres piezas para pauta", pideCliente: true, hacer: alCalendarioCon("campana") },
    marcaUnica
      ? { id: "claude", icono: "sparkles", titulo: "Crear con Claude", nota: "Pedidos de un toque", hacer: () => navegar("/claude") }
      : { id: "asistente", icono: "messageCircle", titulo: "Asistente", nota: "Pídeselo conversando", hacer: () => setShowChat(true) },
  ].filter(Boolean);
  const chatAcoplado = showChat && anchoAmplio;
  const tareasAcopladas = showTareas && anchoAmplio;

  return (
    <>
    {yo.visita && <Suspense fallback={null}><BarraVisita empresa={yo.visita.empresa} prueba={Boolean(yo.visita.prueba)} /></Suspense>}
    <div className="app-shell" data-lateral={chatAcoplado || tareasAcopladas ? "acoplado" : undefined}>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>

      <header className="app-header">
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", minWidth: 0 }}>
          <button
            className="btn-icon menu-toggle"
            onClick={() => setShowDrawer(true)}
            aria-label="Abrir el menú y la lista de clientes"
            aria-expanded={showDrawer}
          >
            <Icon name="menu" />
          </button>
          <button type="button" className="app-marca" onClick={() => navegar("/")} aria-label={`${empresaActual() || "Juancito Ads"}: ir al inicio`}>
            <img src={logoMark} alt="" width={32} height={32} />
            <span>{empresaActual() || "Juancito Ads"}</span>
          </button>
        </div>

        <button type="button" className="buscador-disparador" onClick={() => setShowBuscador(true)} aria-label="Buscar (Ctrl+K)">
          <Icon name="search" size={16} />
          <span className="buscador-disparador-texto">{marcaUnica ? "Buscar meses, publicaciones…" : "Buscar clientes, meses, publicaciones…"}</span>
          <kbd aria-hidden="true">Ctrl K</kbd>
        </button>

        <div style={{ display: "flex", gap: "var(--sp-2)", flexShrink: 0, alignItems: "center" }}>
          {!yo.soloLectura && (
            <button type="button" className="btn btn-primary btn-sm boton-subir" onClick={() => setShowSubir(true)} aria-label="Subir contenido">
              <Icon name="upload" size={16} /> <span className="boton-subir-texto">Subir</span>
            </button>
          )}
          {!yo.soloLectura && !marcaUnica && (
            <button type="button" className="btn btn-secondary btn-sm boton-subir" onClick={() => setGuardarRef({ clienteId: selectedClientId || null })} aria-label="Guardar una referencia en el banco de ideas">
              <Icon name="link" size={16} /> <span className="boton-subir-texto">Referencia</span>
            </button>
          )}
          <MedidorIA pulso={pulso} />
          {/* B5: el asistente, en la cabecera y no en una burbuja flotante que tapaba la esquina del mes y del panel. */}
          <button type="button" className="btn-icon boton-asistente" onClick={() => setShowChat((v) => !v)} aria-pressed={showChat} aria-label="Asistente" title="Asistente">
            <Icon name="messageCircle" size={18} />
          </button>
          {!marcaUnica && <button
            type="button"
            className="btn-icon boton-tareas"
            onClick={alternarTareas}
            aria-pressed={showTareas}
            aria-label="Tareas de hoy"
            title="Tareas"
          >
            <Icon name="clipboardCheck" size={20} />
            <ContadorAtrasadas pulso={pulso} />
          </button>}
          <Avisos pulso={pulso} onAbrirPublicacion={abrirPublicacionDeCola} />
          {/* Quién más está dentro, y si mi propia conexión está viva.
              Lo segundo importa tanto como lo primero: cuando el socket
              se cae, la pantalla deja de actualizarse sola y sin este
              aviso parecería que nadie ha tocado nada. */}
          <Presencia presentes={presentes} yo={yo} estado={estadoVivo} clientes={clients} />
          <MenuCuenta yo={yo} onSalir={signOut} />
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Archivo JSON a importar"
            onChange={(e) => {
              const f = e.target.files[0];
              if (f) importJSON(f);
              e.target.value = "";
            }}
          />
        </div>
      </header>

      <div className="app-body">
        <aside className="app-sidebar" aria-label="Navegación y clientes">
          <NavPrincipal ruta={ruta} pulso={pulso} marca={marcaUnica} />
          {!marcaUnica && <div className="app-sidebar-clientes">
            <ClientList
              clients={clients}
              selectedClientId={selectedClientId}
              onSelect={selectClient}
              onNew={openNewClient}
              presentes={presentes}
              yo={yo}
            />
          </div>}
        </aside>

        <main id="contenido" className="app-main">
          <div className="app-content">
            {yo.soloLectura && !yo.visita && (
              <p className="notice" role="note" style={{ display: "block" }}>
                <Icon name="alert" size={14} /> Tu papel es de <strong>sólo lectura</strong>: puedes mirar todo, pero lo que cambies no se guarda.
              </p>
            )}
            {/* Región de anuncios: sustituye a alert() */}
            <div role="status" aria-live="polite" className={toast ? undefined : "sr-only"}>
              {toast && <p className="notice notice-ok">{toast}</p>}
            </div>
            {saveError && (
              <div role="alert" className="notice notice-error" style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", flexWrap: "wrap" }}>
                <span style={{ flex: 1 }}>No se pudo guardar el calendario: {saveError.message}</span>
                <button className="btn btn-primary btn-sm" onClick={retrySave}>Reintentar</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setSaveError(null)} aria-label="Descartar aviso">
                  <Icon name="close" size={16} />
                </button>
              </div>
            )}

            {/* Una pantalla que falla (o un trozo que no llegó tras un despliegue) no tumba la aplicación: la barrera
                lo dice aquí y se rearma al cambiar de pantalla. */}
            <BarreraErrores llave={`${ruta.vista}|${ruta.cliente ?? ""}|${pestana ?? ""}|${ruta.seccion ?? ""}`}>
            {ruta.vista === "tareas" ? (
              <Suspense fallback={<p style={{ color: "var(--text-dim)", fontSize: "var(--fs-xs)" }}>Cargando Mi día…</p>}>
              <Tareas
                clients={clients}
                pulso={pulso}
                onSelectClient={(id) => irA(id)}
                yo={yo}
                presentes={presentes}
                foco={foco}
                onFoco={cambiarFoco}
                onDiasEmpresa={guardarDiasEmpresa}
              />
              </Suspense>
            ) : ruta.vista === "equipo" ? (
              <Suspense fallback={<p style={{ color: "var(--text-dim)", fontSize: "var(--fs-xs)" }}>Cargando Equipo…</p>}>
                <Equipo presentes={presentes} yo={yo} pulso={pulso} clients={clients} onVolver={() => navegar("/")} />
              </Suspense>
            ) : ruta.vista === "plataforma" && yo?.plataforma ? (
              <Suspense fallback={<Cargando />}>
                <Plataforma yo={yo} />
              </Suspense>
            ) : ruta.vista === "claude" ? (
              <Suspense fallback={<Cargando />}>
                <AccionesClaude clients={clients} clienteInicial={selectedClientId || null} pulso={pulso} />
              </Suspense>
            ) : ruta.vista === "bandeja" ? (
              <Suspense fallback={<Cargando />}>
                <Bandeja clients={clients} pulso={pulso} yo={yo} />
              </Suspense>
            ) : ruta.vista === "programacion" ? (
              <Suspense fallback={<Cargando />}>
                <Programacion
                  clients={clients}
                  pulso={pulso}
                  onAbrir={abrirPublicacionDeCola}
                  onSubir={() => setShowSubir(true)}
                  onCalendarioGuardado={calendarioGuardado}
                  soltarPendiente={soltarPendiente}
                />
              </Suspense>
            ) : ruta.vista === "a-mano" ? (
              <Suspense fallback={<Cargando />}>
                <PublicarAMano clients={clients} ruta={ruta} onGuardado={updateCalendarLocal} />
              </Suspense>
            ) : ruta.vista === "conectar-claude" ? (
              <Suspense fallback={<Cargando />}>
                <ConectarClaude yo={yo} />
              </Suspense>
            ) : ruta.vista === "auditorias" ? (
              <Suspense fallback={<Cargando />}>
                <Auditorias clients={clients} pulso={pulso} />
              </Suspense>
            ) : ruta.vista === "lo-mejor" ? (
              <Suspense fallback={<Cargando />}>
                <LoMejor clients={clients} pulso={pulso} yo={yo} />
              </Suspense>
            ) : ["anuncios", "campanas", "biblioteca", "plan-campanas"].includes(ruta.vista) && apagada("anuncios") ? (
              <p role="status" className="hint">{textoApagada("anuncios")}</p>
            ) : ["anuncios", "campanas", "biblioteca", "plan-campanas"].includes(ruta.vista) ? (
              <Suspense fallback={<Cargando />}>
                <Anuncios vista={ruta.vista} clients={clients} pulso={pulso} yo={yo} onClienteNuevo={async (datos) => {
                  // El estratega guarda como cliente a alguien de fuera: se crea y se mete en la lista (el eco propio se ignora).
                  const guardado = await db.saveClient({ ...datos, calendars: [] }, ownerId);
                  setClients((prev) => (prev.some((x) => x.id === guardado.id) ? prev : [...prev, guardado]));
                  return guardado;
                }} />
              </Suspense>
            ) : ruta.vista === "resultados" ? (
              <Suspense fallback={<Cargando />}>
                <ResumenAgencia clients={clients} pulso={pulso} />
              </Suspense>
            ) : ruta.vista === "ajustes" ? (
              <Suspense fallback={<p style={{ color: "var(--text-dim)", fontSize: "var(--fs-xs)" }}>Cargando Ajustes…</p>}>
                <Ajustes
                  yo={yo}
                  clients={clients}
                  pulso={pulso}
                  onVolver={() => navegar("/")}
                  onExportar={exportJSON}
                  onImportar={() => importRef.current?.click()}
                />
              </Suspense>
            ) : client ? (
              <>
                {/* Un solo encabezado. Antes había cuatro bloques apilados
                    que repetían el nombre del cliente y el del mes. */}
                <div className="page-header" data-negocio={marcaUnica ? true : undefined}>
                  <div className="page-header-top page-header-cliente">
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-3)", minWidth: 0 }}>
                      <span className="client-avatar" style={{ width: 44, height: 44, borderRadius: "var(--radius)" }}>
                        {client.logo ? <img src={client.logo} alt="" /> : <Icon name="building" size={22} />}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <h1 className="page-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {client.name}
                        </h1>
                        <p className="page-meta">
                          {client.industry && <span>{client.industry}</span>}
                          {client.industry && client.instagram && <span className="page-meta-sep">·</span>}
                          {client.instagram && <span>{client.instagram}</span>}
                        </p>
                      </div>
                    </div>

                    <div className="page-header-actions">
                      {/* B1 (docs/auditoria-interfaz-2026-12.md): tareas, editar y «Enviar formulario» (que sólo sirve el primer
                          día) van en «···»; a la vista queda el botón principal. */}
                      {!marcaUnica && (
                        <OverflowMenu
                          etiqueta={`Más de ${client.name}`}
                          items={[
                            { icon: "clipboardCheck", label: "Sus tareas, en Mi día", onClick: irATareasDelCliente },
                            { icon: "pencil", label: "Editar el cliente", onClick: () => { setEditingClient(client); setShowClientModal(true); } },
                            !yo.soloLectura && { icon: "send", label: enviandoFormulario ? "Copiando…" : "Enviar el formulario de inicio", disabled: enviandoFormulario, onClick: enviarFormulario },
                          ].filter(Boolean)}
                        />
                      )}
                      {/* «Preparar el mes»: el asistente del mes, el MISMO botón que el de la barra del calendario (por eso
                          en esa pestaña no se repite). Ya no se crea un calendario por mes. */}
                      {pestana !== "calendario" && !marcaUnica && (
                        <button className="btn btn-primary" onClick={abrirAsistenteDelMes} aria-label="Preparar el mes" title="Preparar el mes">
                          <Icon name="sparkles" size={18} /> <span className="page-header-largo">Preparar el mes</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* En el teléfono «Primeros pasos» baja al pie de la página (docs/auditoria-movil-2026-12.md): arriba empujaba
                      el contenido del día. */}
                  {!marcaUnica && <ResumenCliente client={client} calendar={calendar} pulso={pulso} onIr={irAPestana} onPrepararMes={abrirAsistenteDelMes} pasos={!telefono} />}

                  {/* Las CINCO pestañas del cliente (lib/rutas.js). Cada una es una dirección —se recarga, se comparte,
                      atrás funciona— y además una pestaña de verdad (BarraPestanas: role="tab", flechas, foco). Las
                      sub-secciones (Marca → Kit…) las pinta cada pestaña. */}
                  <BarraPestanas
                    etiqueta={`Secciones de ${client.name}`}
                    pestanas={pestanasDelCliente}
                    actual={pestana}
                    base={idsPestanas}
                    onElegir={(id) => (id === "calendario" ? irA(client.id, selectedCalId) : irAPestana(id))}
                  />
                </div>

                <div
                  role="tabpanel"
                  id={idDelPanel(idsPestanas)}
                  aria-labelledby={pestanaVisible ? idDePestana(idsPestanas, pestana) : undefined}
                  aria-label={pestanaVisible ? undefined : `Tareas de ${client.name}`}
                >

                <Suspense fallback={<Cargando />}>
                {pestana === "tareas" && (
                  <>
                    <p className="hint" style={{ marginBottom: "var(--sp-3)" }}>
                      Todas las tareas de {client.name}, con las que se repiten. Las del día a día, junto a las de las demás empresas,{" "}
                      <a href="/tareas" onClick={(e) => { e.preventDefault(); irATareasDelCliente(); }}>en Mi día, por empresa</a>.
                    </p>
                    <TaskPanel client={client} pulso={pulso} />
                  </>
                )}

                {pestana === "crear" && (
                  <Crear
                    key={client.id}
                    client={client}
                    seccion={ruta.seccion}
                    pulso={pulso}
                    onLlevarAlCalendario={llevarAlCalendario}
                    onIr={(p, seccion) => irAPestana(p, seccion)}
                    asistente={{
                      calendar, calId: selectedCalId, clients, onCrearEnOtroMes: crearEnOtroMes, onCambiarPublicacion: cambiarPublicacion,
                      onUpdateCal: esVirtual(calendar) ? (_id, cambiado) => escribirEnMesVacio(calendar, cambiado) : updateCalendar,
                    }}
                  />
                )}

                {pestana === "referencias" && (
                  <Referencias
                    key={client.id}
                    client={client}
                    clientes={clients}
                    seccion={ruta.seccion}
                    pulso={pulso}
                    lectura={Boolean(yo.soloLectura)}
                    onIr={(p, seccion) => irAPestana(p, seccion)}
                    onPersistClient={persistClient}
                    onLlevar={ideaAlCalendario}
                  />
                )}

                {pestana === "marca" && (
                  <Marca
                    key={client.id}
                    client={client}
                    seccion={ruta.seccion}
                    pulso={pulso}
                    lectura={Boolean(yo.soloLectura)}
                    onIr={(p, seccion) => irAPestana(p, seccion)}
                    onEditar={() => { setEditingClient(client); setShowClientModal(true); }}
                    onPersistClient={persistClient}
                    onGuardarPlan={guardarPlanCliente}
                    onGuardarFechas={guardarFechasCliente}
                    onGuardarEsencial={guardarEsencialCliente}
                  />
                )}

                {pestana === "resultados" && (
                  <Resultados client={client} seccion={ruta.seccion} pulso={pulso} yo={yo} onIr={(p, seccion) => irAPestana(p, seccion)} onPersistClient={persistClient} />
                )}

                {pestana === "anuncios" && apagada("anuncios") && <p role="status" className="hint">{textoApagada("anuncios")}</p>}
                {pestana === "anuncios" && !apagada("anuncios") && (
                  <AnunciosCliente client={client} clients={clients} slug={slugCliente} seccion={ruta.seccion} pulso={pulso} yo={yo} onIr={(p, seccion) => irAPestana(p, seccion)} />
                )}
                </Suspense>

                {pestana === "calendario" && (
                  <NavegadorMes
                    mes={mesVisto}
                    onIr={(m) => irAMes(client.id, m)}
                    conContenido={(client.calendars ?? []).filter((k) => (k.days ?? []).some((d) => d.posts?.length))}
                  />
                )}

                {pestana === "calendario" && (calendar ? (
                  <Suspense fallback={<Cargando />}><CalendarView
                    // Una vista por mes: al pasar de mes no se arrastra el
                    // panel abierto ni la semana desplegada del anterior.
                    key={`${client.id}-${mesVisto.year}-${mesVisto.month}`}
                    client={client}
                    cal={calendar}
                    calId={selectedCalId}
                    pulso={pulso}
                    editandoOtros={editandoOtros}
                    abrirPublicacion={postPedido?.calId === selectedCalId ? postPedido.postId : null}
                    onPublicacionAbierta={publicacionAbierta}
                    onUpdateCal={esVirtual(calendar) ? (_id, cambiado) => escribirEnMesVacio(calendar, cambiado) : updateCalendar}
                    onUpdateOtroCal={updateCalendar}
                    onUpdateCalLocal={updateCalendarLocal}
                    onDeleteCal={deleteCalendar}
                    onMoverAOtroMes={(postId, fecha, opciones) => moverAOtroMes(calendar, postId, fecha, opciones)}
                    onLlevarAlCalendario={llevarAlCalendario}
                    vecinos={diasVecinos(client.calendars ?? [], mesVisto)}
                    onAbrirVecina={(calVecino, postId) => { setPostPedido({ calId: calVecino.id, postId }); irAMes(client.id, calVecino); }}
                    clientes={clients}
                    onAviso={setToast}
                    onMoveBankToCal={ideaAlCalendario}
                    onGuardarFechas={guardarFechasCliente}
                    onGuardarPlan={guardarPlanCliente}
                    onPlanificar={() => setShowWizard(true)}
                    onPersistClient={persistClient}
                  /></Suspense>
                ) : null)}
                </div>
                {telefono && !marcaUnica && (
                  <div style={{ marginTop: "var(--sp-5)" }}>
                    <Suspense fallback={null}><PrimerosPasos key={client.id} client={client} pulso={pulso} onIr={irAPestana} onPrepararMes={abrirAsistenteDelMes} /></Suspense>
                  </div>
                )}
              </>
            ) : marcaUnica ? (
              <Suspense fallback={<Cargando />}>
                <InicioNegocio yo={yo} clients={clients} pulso={pulso}
                  onIr={(p, seccion, consulta) => navegar(construirRuta({ cliente: marcaUnica, pestana: p, seccion }) + (consulta ? `?${consulta}` : ""))} />
              </Suspense>
            ) : (
              <Inicio
                yo={yo}
                clients={clients}
                pulso={pulso}
                presentes={presentes}
                onAbrir={(id) => irA(id)}
                onNuevo={openNewClient}
              />
            )}
            </BarreraErrores>
          </div>
        </main>
      </div>

      <BarraInferior
        ruta={ruta}
        hayCliente={Boolean(client)}
        pulso={pulso}
        negocio={Boolean(marcaUnica)}
        crearAbierto={showCrear}
        onHoy={() => navegar("/")}
        onCalendario={irAlCalendarioDelTelefono}
        onCrear={() => setShowCrear(true)}
        onLoMejor={() => (marcaUnica ? navegar(construirRuta({ cliente: marcaUnica, pestana: "referencias" })) : navegar("/lo-mejor"))}
        onMas={() => setShowDrawer(true)}
      />

      {showCrear && (
        <Suspense fallback={null}>
          <HojaCrear
            clientes={clients}
            clienteInicial={selectedClientId || foco || null}
            negocio={Boolean(marcaUnica)}
            opciones={opcionesDeCrear}
            onCerrar={() => setShowCrear(false)}
          />
        </Suspense>
      )}

      {showDrawer && (
        <ClientDrawer
          ruta={ruta}
          pulso={pulso}
          marca={marcaUnica}
          clients={clients}
          selectedClientId={selectedClientId}
          onSelect={selectClient}
          onNew={openNewClient}
          presentes={presentes}
          yo={yo}
          onClose={() => setShowDrawer(false)}
        />
      )}

      <BarreraErrores flotante llave={`${showBuscador}|${Boolean(guardarRef)}|${Boolean(showSubir)}|${showWizard}|${showClientModal}`}>
      <Suspense fallback={null}>
        {showBuscador && (
          <Buscador
            clients={clients}
            client={client}
            onClose={() => setShowBuscador(false)}
            onElegir={elegirDelBuscador}
          />
        )}

        {guardarRef && (
          <GuardarReferencia
            clientes={clients}
            clienteInicial={guardarRef.clienteId}
            textoInicial={guardarRef.texto ?? ""}
            notaInicial={guardarRef.nota ?? ""}
            archivosCompartidos={guardarRef.archivos ?? null}
            sinArchivos={Boolean(guardarRef.sinArchivos)}
            onGuardado={setToast}
            onClose={() => setGuardarRef(null)}
          />
        )}

        {showSubir && (
          <SubirRapido
            clients={clients}
            clienteInicial={showSubir.clienteId || selectedClientId || foco}
            archivosIniciales={showSubir.archivos ?? null}
            onCalendarioGuardado={calendarioGuardado}
            soltarPendiente={soltarPendiente}
            onAbrir={abrirPublicacionDeCola}
            onClose={() => setShowSubir(false)}
          />
        )}

        {showWizard && client && (
          <PlanWizard
            client={client}
            mesInicial={mesVisto}
            onGenerate={handleWizardGenerate}
            onClose={() => setShowWizard(false)}
          />
        )}

        {showClientModal && (
          <ClientModal
            initial={editingClient}
            onSave={saveClient}
            onGuardarPlan={guardarPlanCliente}
            onDelete={esAdmin() ? deleteClient : null}
            onClose={() => {
              setShowClientModal(false);
              setEditingClient(null);
            }}
          />
        )}
      </Suspense>
      </BarreraErrores>

      {pregunta && <Suspense fallback={null}><Pregunta key={pregunta.titulo} {...pregunta} /></Suspense>}

      {showTareas && (
        <BarreraErrores flotante>
        <Suspense fallback={null}>
          <PanelTareas
            clients={clients}
            pulso={pulso}
            yo={yo}
            clienteActual={client ? client.dbId || client.id : null}
            acoplado={tareasAcopladas}
            onCerrar={() => setShowTareas(false)}
            onSelectClient={(id) => {
              irA(id);
              if (!tareasAcopladas) setShowTareas(false);
            }}
          />
        </Suspense>
        </BarreraErrores>
      )}

      {showChat && (
        <BarreraErrores flotante>
        <Suspense fallback={null}>
          <ChatPanel
            client={client}
            calendar={calendar}
            calId={selectedCalId}
            clients={clients}
            acoplado={chatAcoplado}
            // Un mes sin cajón se escribe igual que desde el calendario.
            onUpdateCal={esVirtual(calendar) ? (_id, cambiado) => escribirEnMesVacio(calendar, cambiado) : updateCalendar}
            onCrearEnOtroMes={crearEnOtroMes}
            onCambiarPublicacion={cambiarPublicacion}
            onClose={() => setShowChat(false)}
            onSelectClient={(id) => {
              irA(id);
              // Acoplado, el asistente se queda: se trabaja al lado.
              if (!chatAcoplado) setShowChat(false);
            }}
          />
        </Suspense>
        </BarreraErrores>
      )}
    </div>
    </>
  );
}

export default App;
