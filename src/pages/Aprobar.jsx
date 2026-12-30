import "./Aprobar.css";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FORMATS, MONTHS } from "../constants";
import Icon from "../components/Icon";
import logoMark from "../assets/logo-mark.png";
import { ordenarPorHora } from "../lib/publicacion";
import { normalizarColor, textoSobre, conAlfa } from "../lib/colores";
import { fechaEnZona } from "../lib/agenda";
import { conLaCola, comentariosDeLaCola } from "../lib/respuestasCliente";
import { useRespuestas } from "../hooks/useRespuestas";
import Tarjeta from "./aprobar/Tarjeta";
import Historias from "./aprobar/Historias";
import { Mini } from "./aprobar/Piezas";
import { publico, estadoDe, faltaRevisar, fechaLarga, piezasDePortada, plural } from "./aprobar/comun";

// Lo que no hace falta para pintar lo primero llega cuando se toca.
const Visor = lazy(() => import("./aprobar/Visor"));
const MesCliente = lazy(() => import("./aprobar/MesCliente"));
const Referencias = lazy(() => import("./aprobar/Referencias"));
const PedirNombre = lazy(() => import("./aprobar/PedirNombre"));

// ============================================================
// La página que ve el cliente final (docs/auditoria-vista-cliente-2026-12.md)
//
//   · Portada con la marca DEL CLIENTE —su logo, sus colores—, tres piezas del mes, el mensaje de la agencia, la fecha
//     límite y cuánto lleva. Tema claro: es un documento para el cliente, no la herramienta de la agencia.
//   · Tres pestañas: FEED (cada publicación como en Instagram), HISTORIAS (por día, en vertical) y EL MES (el calendario y
//     cómo quedará el perfil). Antes iba todo mezclado y no se sabía qué era historia y qué era feed.
//   · El visor (aprobar/Visor.jsx): una pieza a pantalla completa con sus dos botones, para revisar lo que falta o ver las
//     historias una tras otra.
//   · Responder se ve al instante, se puede deshacer y no se pierde sin señal (hooks/useRespuestas.js).
//   · Nada se baja hasta que hace falta: se pintan copias ligeras y un video sólo se pide al tocarlo.
//   · «Actualizada»: lo que la agencia corrigió vuelve con lo de antes tachado, para no releer todo.
//   · Al terminar, un cierre que dice qué pasa después y avisa a la agencia.
//
// Sin sesión: quien acota es el testigo, y el servidor comprueba que cada publicación y cada medio pertenezcan a ESTE
// calendario.
// ============================================================

// El nombre de quien revisa se pide una vez y se recuerda en ESTE navegador. localStorage puede no estar (modo privado).
const CLAVE_REVISOR = "aprobar:revisor";
const leerRevisor = () => { try { return localStorage.getItem(CLAVE_REVISOR) || ""; } catch { return ""; } };
const guardarRevisor = (n) => { try { localStorage.setItem(CLAVE_REVISOR, n); } catch { /* sin almacenamiento */ } };
/** Las tarjetas del feed que se pintan de una vez: las demás, al acercarse. */
const TANDA = 8;

export default function Aprobar() {
  const token = new URLSearchParams(window.location.search).get("t") || "";
  const [datos, setDatos] = useState(null);
  const [delServidor, setApprovals] = useState({});
  const [susComentarios, setComentarios] = useState([]);
  // Quién firma la página (0094): una empresa de la plataforma con su nombre y su logo. null = la agencia, como siempre.
  const [firma, setFirma] = useState(null);
  // El enlace de REVISIÓN de la agencia (worker/lib/revisionInterna.js): la misma página, y nada cuenta como del cliente.
  const [interno, setInterno] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState("");
  const [fallo, setFallo] = useState("");
  const [revisor, setRevisor] = useState(leerRevisor);
  const [esperaNombre, setEsperaNombre] = useState(null); // lo que se hará al saber el nombre
  const [vista, setVista] = useState(null);
  const [filtro, setFiltro] = useState("todas");
  const [visor, setVisor] = useState(null); // { piezas, inicio, titulo }
  const [confirmar, setConfirmar] = useState(null); // la sección que se va a aprobar entera
  const [enfocar, setEnfocar] = useState(null);
  const [volverA, setVolverA] = useState(null); // la pieza a la que vuelve el visor al deshacer
  const [enviandoRevision, setEnviandoRevision] = useState(false);

  const cargar = useCallback(async (callada = false) => {
    if (!callada) setCargando(true);
    setError(null);
    try {
      const d = await publico(`/${encodeURIComponent(token)}`);
      if (!d?.calendar) throw Object.assign(new Error("sin calendario"), { estado: 404 });
      setDatos(d.calendar);
      setApprovals(d.approvals || {});
      setComentarios(d.comentarios || []);
      setInterno(d.interno === true);
      setFirma(d.firma?.nombre ? d.firma : null);
      // La pestaña, con su nombre y no con el de la agencia (la de la agencia sigue con el título de siempre).
      if (d.firma?.nombre) document.title = `Calendario de ${d.calendar.client?.name ?? "contenido"} · ${d.firma.nombre}`;
    } catch (e) {
      // Que no haya internet no quiere decir que el enlace no valga: antes decía siempre lo segundo.
      if (!callada) {
        setError(e.estado === 404 || e.estado === 400
          ? "Este enlace no es válido, se desactivó o caducó. Pide uno nuevo a tu agencia."
          : "No pudimos cargar tu calendario. Revisa tu conexión a internet y vuelve a intentarlo.");
      }
    }
    setCargando(false);
  }, [token]);

  const { cola, ultima, sinSenal, responder, deshacer, enviarTodo } = useRespuestas(token, {
    onGuardada: (x, p, r) => {
      if (x.estado) {
        const ids = p.cuerpo.postIds ?? [p.cuerpo.postId];
        setApprovals((a) => ({ ...a, ...Object.fromEntries(ids.map((id) => [id, { estado: x.estado, comentario: x.comentario || "", revisor: x.revisor, timestamp: new Date().toISOString() }])) }));
      }
      if (r?.comentario?.id) setComentarios((c) => (c.some((y) => y.id === r.comentario.id) ? c : [...c, r.comentario]));
    },
    onFallo: setFallo,
    onRechazada: () => cargar(true),
  });

  useEffect(() => {
    if (!token) { setError("Al enlace le falta el identificador del calendario."); setCargando(false); return; }
    void cargar();
  }, [token, cargar]);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  const approvals = useMemo(() => conLaCola(delServidor, cola), [delServidor, cola]);
  const comentarios = useMemo(() => [...susComentarios, ...comentariosDeLaCola(cola)], [susComentarios, cola]);
  const publicaciones = useMemo(() => [...(datos?.calendar?.days ?? [])]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .flatMap((d) => ordenarPorHora(d.posts).map((p) => ({ ...p, _fecha: d.date }))),
  [datos]);
  const estados = useMemo(() => Object.fromEntries(publicaciones.map((p) => [p.id, estadoDe(p, approvals[p.id])])), [publicaciones, approvals]);
  const feed = useMemo(() => publicaciones.filter((p) => p.format !== "historia"), [publicaciones]);
  const historias = useMemo(() => publicaciones.filter((p) => p.format === "historia"), [publicaciones]);

  /** Hace algo que lleva firma; si aún no sabemos quién responde, lo pregunta primero. */
  const firmado = (hacer) => { if (revisor) hacer(revisor); else setEsperaNombre(() => hacer); };
  const aprobar = (post, comentario, despues) => firmado((nombre) => {
    responder([post.id], "aprobado", { comentario, revisor: nombre, texto: "Aprobada. ¡Gracias!" });
    despues?.();
  });
  const pedirCambio = (post, comentario, despues) => firmado((nombre) => {
    responder([post.id], "cambios", { comentario, revisor: nombre, texto: interno ? "Cambio anotado." : "Tu cambio va para la agencia." });
    despues?.();
  });
  const comentar = (post, comentario, despues) => firmado((nombre) => {
    responder([post.id], null, { comentario, revisor: nombre });
    setAviso("Comentario enviado.");
    despues?.();
  });
  const aprobarVarias = (piezas) => firmado((nombre) => {
    setConfirmar(null);
    responder(piezas.map((p) => p.id), "aprobado", { revisor: nombre, texto: piezas.length === 1 ? "Aprobada. ¡Gracias!" : `Aprobaste ${piezas.length}. ¡Gracias!` });
  });

  const sugerirTexto = async (postId, campo, valor) => {
    try {
      await publico(`/${encodeURIComponent(token)}/publicacion/${encodeURIComponent(postId)}`, { method: "PATCH", body: JSON.stringify({ [campo]: valor }) });
      setDatos((d) => ({
        ...d,
        calendar: { ...d.calendar, days: d.calendar.days.map((dia) => ({ ...dia, posts: dia.posts.map((p) => (p.id === postId ? { ...p, [campo]: valor } : p)) })) },
      }));
      setAviso("Guardamos tu cambio en el texto.");
      return true;
    } catch (e) {
      setFallo(`No se pudo guardar el texto (${e.message}).`);
      return false;
    }
  };

  const enviarRevision = () => firmado(async (nombre) => {
    setEnviandoRevision(true);
    setFallo("");
    try {
      if (!(await enviarTodo())) throw new Error("aún hay respuestas esperando señal en este teléfono");
      const r = await publico(`/${encodeURIComponent(token)}/revision`, { method: "POST", body: JSON.stringify({ revisor: nombre }) });
      setDatos((d) => ({ ...d, calendar: { ...d.calendar, revisionEnviada: r.fecha, revisionRevisor: nombre } }));
      setAviso("¡Listo! Tu agencia ya tiene tu revisión.");
    } catch (e) {
      setFallo(`No se pudo avisar a tu agencia (${e.message}). Inténtalo otra vez en un momento.`);
    }
    setEnviandoRevision(false);
  });

  // ---------- Pantallas de carga y error ----------
  if (cargando) {
    return (
      <div className="aprobar" aria-busy="true">
        <p role="status" className="sr-only">Cargando tu calendario…</p>
        <div className="aprobar-esqueleto" aria-hidden="true"><span /><span /><span /></div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="aprobar aprobar-centro">
        <p role="alert" style={{ maxWidth: 420 }}><Icon name="alert" size={36} /> {error}</p>
        {token && <button type="button" className="btn aprobar-btn-marca" onClick={() => cargar()}>Reintentar</button>}
      </div>
    );
  }

  const { client, calendar } = datos;
  const marca = normalizarColor(client?.primaryColor) || "#1E90FF";
  const estiloMarca = {
    "--marca": marca,
    "--marca-texto": textoSobre(marca),
    "--marca-suave": conAlfa(marca, 0.1),
    "--marca-linea": conAlfa(marca, 0.35),
    "--marca-2": normalizarColor(client?.secondaryColor) || marca,
  };
  const mes = calendar.name || `${MONTHS[calendar.month] ?? ""} ${calendar.year ?? ""}`;
  const usuario = (client?.instagram || client?.name || "").replace(/^@/, "");
  const vencida = calendar.fechaLimite && calendar.fechaLimite < fechaEnZona();
  const refs = calendar.visualReferences ?? [];
  const porRevisar = publicaciones.filter((p) => faltaRevisar(estados[p.id]));
  const revisadas = publicaciones.length - porRevisar.length;
  const cuenta = (lista, e) => lista.filter((p) => estados[p.id] === e).length;
  const actualizadas = cuenta(publicaciones, "actualizada");
  const pestana = vista ?? (feed.length || !historias.length ? "feed" : "historias");

  const abrirVisor = (piezas, inicio = 0, titulo = "Revisión") => { if (piezas.length) setVisor({ piezas, inicio, titulo }); };
  const revisarLoQueFalta = () => abrirVisor(porRevisar, 0, "Revisar lo que falta");
  const verHistoria = (h) => abrirVisor(historias, Math.max(0, historias.findIndex((x) => x.id === h.id)), "Historias");
  /** Cambiar de pestaña desde abajo deja a la vista el principio de la nueva, no su mitad. */
  const irAPestana = (id) => {
    setVista(id);
    setConfirmar(null);
    const donde = document.getElementById("publicaciones");
    if (donde && donde.getBoundingClientRect().top < 0) requestAnimationFrame(() => donde.scrollIntoView({ block: "start" }));
  };
  const irAPublicacion = (id) => { setVista("feed"); setFiltro("todas"); setEnfocar(id); };

  /** El aviso con «Deshacer», o el de que se guardó en el teléfono. Con el visor abierto va DENTRO de él. */
  const avisos = (
    <>
      {ultima ? (
        <div className="aprobar-aviso" role="status">
          <span><Icon name="check" size={16} /> {ultima.texto}</span>
          <button type="button" onClick={() => { setVolverA({ id: ultima.ids[0] }); deshacer(); }}><Icon name="undo" size={16} /> Deshacer</button>
        </div>
      ) : sinSenal && cola.length > 0 ? (
        <div className="aprobar-aviso" data-tono="espera" role="status">
          <span>Sin conexión: {plural(cola.length, "respuesta guardada", "respuestas guardadas")} en este teléfono. {cola.length === 1 ? "Se envía sola" : "Se envían solas"} al volver la señal.</span>
        </div>
      ) : aviso ? <div className="aprobar-aviso" role="status"><span>{aviso}</span></div> : null}
      {fallo && (
        <div role="alert" className="aprobar-aviso" data-tono="fallo">
          <span>{fallo}</span>
          <button type="button" onClick={() => setFallo("")}>Entendido</button>
        </div>
      )}
    </>
  );

  /** La cabecera de una sección: cuánto falta y, con confirmación, aprobar de una vez lo que falta de ella. */
  const cabecera = (id, lista, uno, varios) => {
    const faltan = lista.filter((p) => faltaRevisar(estados[p.id]));
    return (
      <div className="aprobar-seccion">
        <p>{faltan.length ? <><strong>{plural(faltan.length, uno, varios)}</strong> por revisar</> : <><Icon name="check" size={16} /> Todo revisado aquí</>}</p>
        {faltan.length > 1 && (confirmar === id ? (
          <span className="aprobar-fila" role="group" aria-label="Confirmar">
            <button type="button" className="btn aprobar-btn-ok aprobar-btn-chico" onClick={() => aprobarVarias(faltan)}>Sí, aprobar las {faltan.length}</button>
            <button type="button" className="btn btn-secondary aprobar-btn-chico" onClick={() => setConfirmar(null)}>No</button>
          </span>
        ) : <button type="button" className="btn btn-secondary aprobar-btn-chico" onClick={() => setConfirmar(id)}>Aprobar todo el {id === "feed" ? "feed" : "mes de historias"}</button>)}
      </div>
    );
  };

  const filtros = [["todas", "Todo", feed.length], ["pendiente", "Por revisar", cuenta(feed, "pendiente")], ["actualizada", "Actualizadas", cuenta(feed, "actualizada")],
    ["cambios", "Con cambios", cuenta(feed, "cambios")], ["aprobada", "Aprobadas", cuenta(feed, "aprobada")]].filter(([, , n]) => n > 0);
  const filtroVivo = filtros.some(([id]) => id === filtro) ? filtro : "todas";
  const lista = feed.filter((p) => filtroVivo === "todas" || estados[p.id] === filtroVivo);

  return (
    <div className="aprobar" style={estiloMarca}>
      {interno && (
        <p className="aprobar-interno" role="note">
          <Icon name="eye" size={16} /> <span><strong>Revisión de la agencia.</strong> Así lo verá el cliente. Lo que respondas aquí no cuenta como suyo; no le mandes este enlace.</span>
        </p>
      )}
      <a className="skip-link" href="#publicaciones">Saltar a las publicaciones</a>
      <Portada client={client} mes={mes} calendar={calendar} vencida={vencida} piezas={piezasDePortada(publicaciones)} token={token}>
        <p className="aprobar-portada-cuenta">
          {feed.length > 0 && <span>{plural(feed.length, "publicación", "publicaciones")}</span>}
          {historias.length > 0 && <span>{plural(historias.length, "historia", "historias")}</span>}
        </p>
        {porRevisar.length > 0 && (
          <button type="button" className="btn aprobar-portada-boton" onClick={revisarLoQueFalta}>
            {revisadas ? `Seguir revisando (${porRevisar.length})` : "Empezar a revisar"} <Icon name="chevronRight" size={18} />
          </button>
        )}
      </Portada>

      {!visor && avisos}

      {calendar.revisionEnviada && (
        <p className="aprobar-enviada">
          <Icon name="check" size={16} /> {calendar.revisionRevisor || "Tu equipo"} envió la revisión el{" "}
          {new Date(calendar.revisionEnviada).toLocaleDateString("es-PA", { day: "numeric", month: "long" })}.
          {actualizadas > 0
            ? ` Ya ${actualizadas === 1 ? "cambiamos 1 publicación" : `cambiamos ${actualizadas} publicaciones`} con lo que pediste: están como «Actualizada».`
            : porRevisar.length > 0 && " Hay publicaciones nuevas o actualizadas por revisar."}
        </p>
      )}

      <div className="aprobar-barra">
        <div className="aprobar-vistas" role="group" aria-label="Qué ver">
          {[["feed", "Feed", "grid", feed.length], ["historias", "Historias", "formatHistoria", historias.length], ["mes", "El mes", "calendar", 0]].map(([id, nombre, icono, n]) => (
            <button key={id} type="button" aria-pressed={pestana === id} onClick={() => irAPestana(id)}>
              <Icon name={icono} size={16} /> {nombre}{n > 0 && <span className="aprobar-vistas-n">{n}</span>}
            </button>
          ))}
        </div>
      </div>

      <main id="publicaciones" className="aprobar-contenido" data-vista={pestana}>
        {pestana === "feed" && (
          <>
            {feed.length > 0 && cabecera("feed", feed, "publicación", "publicaciones")}
            {filtros.length > 2 && (
              <div className="aprobar-filtros" role="group" aria-label="Filtrar publicaciones">
                {filtros.map(([id, nombre, n]) => (
                  <button key={id} type="button" className="filter-chip" aria-pressed={filtroVivo === id} onClick={() => setFiltro(id)}>{nombre} · {n}</button>
                ))}
              </div>
            )}
            {lista.length === 0 ? <p className="aprobar-vacio">Este mes no tiene publicaciones en el feed.</p> : (
              <PorTandas lista={lista} hasta={enfocar}>
                {(p) => (
                  <Tarjeta
                    post={p}
                    token={token}
                    usuario={usuario}
                    logo={client?.logo}
                    estado={estados[p.id]}
                    comentarios={comentarios.filter((c) => c.postId === p.id)}
                    permiteEditar={!!calendar.allowEditing}
                    enfocar={enfocar === p.id}
                    onEnfocado={() => setEnfocar(null)}
                    onAprobar={aprobar}
                    onCambio={pedirCambio}
                    onComentar={interno ? null : comentar}
                    onSugerir={sugerirTexto}
                  />
                )}
              </PorTandas>
            )}
          </>
        )}

        {pestana === "historias" && (historias.length === 0 ? <p className="aprobar-vacio">Este mes no tiene historias.</p> : (
          <>
            {cabecera("historias", historias, "historia", "historias")}
            <Historias historias={historias} estados={estados} token={token} onAbrir={verHistoria} onAprobarVarias={aprobarVarias} />
          </>
        ))}

        <Suspense fallback={null}>
          {pestana === "mes" && (
            <MesCliente calendar={calendar} estados={estados} token={token} usuario={usuario} logo={client?.logo} nombre={client?.name} onElegir={irAPublicacion} onHistorias={verHistoria} />
          )}
          {refs.length > 0 && pestana !== "historias" && (
            <Referencias refs={refs} token={token} approvals={approvals} onAprobar={interno ? null : aprobar} onNoMeGusta={(r) => pedirCambio(r, "")} />
          )}
        </Suspense>

        {publicaciones.length > 0 && (
          <Cierre interno={interno} faltan={porRevisar.length} revisadas={revisadas} cambios={cuenta(publicaciones, "cambios")} enviada={calendar.revisionEnviada} enviando={enviandoRevision} onRevisar={revisarLoQueFalta} onEnviar={enviarRevision} />
        )}
      </main>

      {/* La firma: la empresa de la plataforma con su nombre y su logo (0094); la agencia, como siempre. */}
      <footer className="aprobar-pie">
        {firma ? (
          <>
            {firma.logo && <img src={firma.logo} alt="" width={32} height={32} style={{ objectFit: "contain" }} />}
            {firma.nombre} · Calendario de contenido
          </>
        ) : (
          <>
            <img src={logoMark} alt="" width={32} height={32} />
            Juancito Ads · Calendario de contenido
          </>
        )}
      </footer>

      {publicaciones.length > 0 && (
        <div className="aprobar-fija">
          <div className="aprobar-progreso">
            <span id="aprobar-progreso">{revisadas} de {publicaciones.length} revisadas</span>
            <div className="aprobar-progreso-barra" role="progressbar" aria-labelledby="aprobar-progreso"
              aria-valuenow={revisadas} aria-valuemin={0} aria-valuemax={publicaciones.length}>
              <span style={{ width: `${(revisadas / publicaciones.length) * 100}%` }} />
            </div>
          </div>
          {porRevisar.length > 0 ? (
            <button type="button" className="btn aprobar-btn-marca" onClick={revisarLoQueFalta}><Icon name="bolt" size={18} /> Revisar ({porRevisar.length})</button>
          ) : !interno && (
            <button type="button" className="btn aprobar-btn-marca" disabled={enviandoRevision} onClick={enviarRevision}><Icon name="send" size={18} /> {calendar.revisionEnviada ? "Avisar otra vez" : "Avisar a la agencia"}</button>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        {visor && (
          <Visor {...visor} estados={estados} token={token} estilo={estiloMarca} onAprobar={aprobar} onCambio={pedirCambio} onCerrar={() => { setVisor(null); setVolverA(null); }} aviso={avisos} volverA={volverA} />
        )}
        {esperaNombre && (
          <PedirNombre
            estilo={estiloMarca}
            onCerrar={() => setEsperaNombre(null)}
            onListo={(n) => { guardarRevisor(n); setRevisor(n); setEsperaNombre(null); esperaNombre(n); }}
          />
        )}
      </Suspense>
    </div>
  );
}

// ------------------------------------------------------------

function Portada({ client, mes, calendar, vencida, piezas, token, children }) {
  return (
    <header className="aprobar-portada" data-piezas={piezas.length || undefined}>
      <div className="aprobar-portada-texto">
        <p className="aprobar-portada-cliente">
          <span className="aprobar-portada-marca">
            {client?.logo ? <img src={client.logo} alt="" /> : <span aria-hidden="true">{(client?.name || "?").slice(0, 1)}</span>}
          </span>
          {client?.name}
        </p>
        <h1>Tu contenido de {mes}</h1>
        {calendar.campaign && <p className="aprobar-portada-campana">{calendar.campaign}</p>}
        {calendar.mensaje && <p className="aprobar-portada-mensaje">{calendar.mensaje}</p>}
        {calendar.fechaLimite && (
          <p className="aprobar-portada-limite" data-vencida={vencida || undefined}>
            <Icon name="clock" size={16} /> {vencida ? "La fecha para revisar era el" : "Revisa antes del"} {fechaLarga(calendar.fechaLimite)}
          </p>
        )}
        {children}
      </div>
      {piezas.length > 0 && (
        <div className="aprobar-portada-piezas" aria-hidden="true">
          {piezas.map((p) => <span key={p.id} style={{ borderColor: (FORMATS[p.format] || FORMATS.post).color }}><Mini post={p} token={token} /></span>)}
        </div>
      )}
    </header>
  );
}

/** La lista del feed, por tandas: al acercarse al final se pinta la siguiente. `hasta`: un id que tiene que estar ya. */
function PorTandas({ lista, hasta, children }) {
  const [n, setN] = useState(TANDA);
  const fin = useRef(null);
  const minimo = hasta ? lista.findIndex((p) => p.id === hasta) + 1 : 0;
  const hay = Math.max(n, minimo);
  useEffect(() => { if (minimo > n) setN(minimo); }, [minimo, n]);
  useEffect(() => {
    if (!fin.current || hay >= lista.length) return undefined;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setN(hay + TANDA); }, { rootMargin: "1200px" });
    o.observe(fin.current);
    return () => o.disconnect();
  }, [hay, lista.length]);
  return (
    <>
      <ul className="aprobar-feed" aria-label="Publicaciones del feed">
        {lista.slice(0, hay).map((p) => <li key={p.id}>{children(p)}</li>)}
      </ul>
      <div ref={fin} />
    </>
  );
}

/** Cómo termina: qué falta, o qué pasa después. */
function Cierre({ interno, faltan, revisadas, cambios, enviada, enviando, onRevisar, onEnviar }) {
  return (
    <section className="aprobar-cierre" data-listo={!faltan || undefined} aria-labelledby="aprobar-cierre-t">
      <Icon name={faltan ? "clock" : "checkCircle"} size={36} />
      <h2 id="aprobar-cierre-t">{faltan ? (revisadas ? `Te ${faltan === 1 ? "queda 1" : `quedan ${faltan}`} por revisar` : "Tu revisión, a tu ritmo") : "¡Revisaste todo!"}</h2>
      <p>
        {faltan
          ? "Cada respuesta se guarda al tocarla: puedes cerrar y seguir otro día desde el mismo enlace."
          : interno
            ? cambios ? `${cambios === 1 ? "El cambio que pediste queda anotado" : `Los ${cambios} cambios que pediste quedan anotados`} en el calendario. Al corregirlos vuelven a salir aquí.` : "El mes está listo para mandárselo al cliente con su enlace."
          : cambios
            ? `Tu agencia prepara ${cambios === 1 ? "el cambio que pediste" : `los ${cambios} cambios que pediste`} y te los vuelve a enseñar aquí. Lo aprobado queda listo para publicarse en su fecha.`
            : "Lo que aprobaste queda listo para que tu agencia lo publique en su fecha. No tienes que hacer nada más."}
      </p>
      <div className="aprobar-fila">
        {faltan > 0 && <button type="button" className="btn aprobar-btn-marca" onClick={onRevisar}>Revisar lo que falta</button>}
        {!interno && (revisadas > 0 || !faltan) && (
          <button type="button" className={`btn ${faltan ? "btn-secondary" : "aprobar-btn-marca"}`} disabled={enviando} onClick={onEnviar}>
            <Icon name="send" size={16} /> {enviando ? "Avisando…" : enviada ? "Avisar otra vez a mi agencia" : "Avisar a mi agencia que terminé"}
          </button>
        )}
      </div>
    </section>
  );
}
