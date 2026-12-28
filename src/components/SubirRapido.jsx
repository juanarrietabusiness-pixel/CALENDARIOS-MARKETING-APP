import "./calendario/publicar.css";
import "./SubirRapido.css";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import SelectorFecha from "./SelectorFecha";
import HoraSugerida from "./calendario/horaSugerida";
import { EditorMedios, Plegable } from "./calendario/editorPublicacion";
import AjusteImagen from "./calendario/ajusteImagen";
import HistoriasDelPost from "./calendario/historiasPost";
import DestinoRedes from "./calendario/destinoRedes";
import VistaRed from "./calendario/vistaRed";
import { TimePicker } from "./calendario/primitivas";
import { useCopiaDrive } from "./calendario/copiaDrive";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { useAnchoAmplio } from "../hooks/useAnchoAmplio";
import { estadoRedes as leerEstadoRedes, saveCalendar, publicar, subirImagenPublicacion, mesDeCalendario } from "../lib/db";
import { escribirDesdeContenido } from "../api";
import { prepararParaRedes } from "../lib/medios";
import { REDES, conMedios, revisarPublicacion, momentoPublicacion, mediosDe, objetivoDe, necesitaAjuste, historiasDe, esDeMeta, conHistorias } from "../lib/publicacion";
import { formatoDeMedios, redesPorDefecto, rellenarDesdeContenido, ponerEnDia, resumenDestino } from "../lib/subir";
import { fechaEnZona } from "../lib/agenda";
import { fechaHora } from "../lib/cola";
import { uid } from "../utils";
import { esAdmin } from "../lib/sesionActual";
import { medioDeArchivo, apuntarUso } from "../lib/estudio";
import { useCrearConIA } from "../hooks/useCrearConIA";
import { zonaDelEspacio } from "../lib/zona";

// ============================================================
// «Subir»: el archivo primero, todo lo demás después
//
// Subir o programar era el ÚLTIMO de cinco pasos —crear el calendario,
// ir al día, crear la idea, abrir la publicación y entrar a la pestaña—.
// Aquí es al revés:
//
//   1. El cliente (viene el que está abierto o en foco).
//   2. El archivo: arrastrar, elegir o pegar con Ctrl+V.
//   3. El formato, deducido del archivo (se cambia con un toque).
//   4. La IA mira el archivo y escribe el texto; se retoca.
//   5. ¿Cuándo sale? Ahora, programada, o a mano desde el teléfono.
//
// En pantalla ancha es una ventana grande, como el «Crear publicación» de
// Metricool: a la izquierda se configura —y es lo único que desplaza, con
// el botón pegado debajo— y a la derecha se ve cómo queda en cada red, a
// toda la altura. Tiene lo mismo que el panel: ampliar a 4:5 con IA la
// imagen que no cabe, la historia que acompaña al post y la portada del
// video. Antes no estaba nada de eso aquí, y era justo donde se sube. Qué sale y
// dónde lo dice la misma pieza que el panel (`DestinoRedes`): cada red
// marcada o no, y la frase de dónde sale y dónde NO.
//
// Por detrás se crea la publicación en su día —y el calendario de ese mes
// si no existe—. Lo que se sube así sale DIRECTO: queda aprobada, sin pasar
// por la aprobación del cliente (decisión de la agencia).
// ============================================================

const MODOS = [["ahora", "Ahora", "send"], ["programar", "Programar", "clock"], ["mano", "La publico yo", "photo"]];

/** La hora de Panamá de ahora, «HH:MM». */
const horaAhora = () => new Intl.DateTimeFormat("en-GB", { timeZone: zonaDelEspacio(), hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
/** La siguiente hora en punto con al menos 30 min de margen: una hora por defecto que no ha pasado. */
function proximaHora() {
  const [h, m] = horaAhora().split(":").map(Number);
  const siguiente = Math.min(23, h + (m >= 30 ? 2 : 1));
  return `${String(siguiente).padStart(2, "0")}:00`;
}

export default function SubirRapido({ archivosIniciales = null, clients = [], clienteInicial = null, onCalendarioGuardado, soltarPendiente, onAbrir, onClose }) {
  const ids = useId();
  const ref = useDialogA11y(onClose);
  const ancho = useAnchoAmplio(1024);
  const entrada = useRef(null);
  const [clienteId, setClienteId] = useState(clienteInicial ?? clients[0]?.id ?? "");
  const [post, setPost] = useState({ medios: [], format: null, descripcion: "", hashtagsFinales: "" });
  const [formatoElegido, setFormatoElegido] = useState(null);
  const [redes, setRedes] = useState(null);
  const [estado, setEstado] = useState(null);
  const [modo, setModo] = useState("programar");
  const [fecha, setFecha] = useState(fechaEnZona());
  const [hora, setHora] = useState(proximaHora());
  const [nota, setNota] = useState("");
  const [escribiendo, setEscribiendo] = useState("");
  const [trabajando, setTrabajando] = useState("");
  const [fallo, setFallo] = useState("");
  const [hecho, setHecho] = useState(null);
  const yaEscribio = useRef(false);
  const delEstudio = useRef(new Map()); // src → id del archivo del Estudio: al guardar, se apunta que la publicación lo usa

  const cliente = clients.find((c) => c.id === clienteId) ?? null;
  const clienteDb = cliente?.dbId || cliente?.id;
  useEffect(() => { leerEstadoRedes().then(setEstado).catch(() => setEstado({ meta: {}, cuentas: [] })); }, []);
  const redesDelCliente = useMemo(
    () => [...new Set((estado?.cuentas ?? []).filter((c) => c.clientId === clienteDb).map((c) => c.red))],
    [estado, clienteDb],
  );
  const formato = formatoElegido ?? formatoDeMedios(mediosDe(post)) ?? "post";
  const destino = redes ?? redesPorDefecto(redesDelCliente, { ...post, format: formato });
  const completo = { ...post, format: formato, redes: destino, publishTime: modo === "ahora" ? horaAhora() : hora };
  const { errores } = revisarPublicacion(completo, destino, { navegador: true });
  const cuando = modo === "ahora" ? null : momentoPublicacion(fecha, hora);
  const yaPaso = modo === "programar" && cuando && Date.parse(cuando) < Date.now() - 60_000;
  const sinCuenta = destino.filter((r) => !redesDelCliente.includes(r));
  const hayMedios = mediosDe(post).length > 0;
  const objetivo = destino.includes("instagram") ? objetivoDe(completo, "instagram") : null;
  const fuera = objetivo ? mediosDe(completo).some((m) => necesitaAjuste(m, objetivo)) : false;
  const sf = (k, v) => setPost((p) => ({ ...p, [k]: v }));
  const historias = historiasDe(post);
  const { casilla: casillaDrive, copiar: copiarADrive } = useCopiaDrive(clienteDb, Boolean(cliente?.driveFolder));

  // Cambiar de cliente vacía lo subido: los archivos viven en SU carpeta.
  const cambiarCliente = (id) => {
    setClienteId(id);
    setPost({ medios: [], format: null, descripcion: "", hashtagsFinales: "" });
    setRedes(null);
    setFormatoElegido(null);
    yaEscribio.current = false;
    delEstudio.current.clear();
  };

  // Cada escritura lleva su número: «No esperar a la IA» suelta el botón, y lo que llegue después de una
  // escritura abandonada no pisa nada (ni enseña su progreso).
  const turno = useRef(0);
  const escribir = async (p = completo) => {
    const mio = ++turno.current;
    setFallo("");
    setEscribiendo("Preparando…");
    try {
      const propuesta = await escribirDesdeContenido(cliente, p, { fecha, alProgresar: (t) => { if (turno.current === mio) setEscribiendo(t); } });
      if (turno.current === mio) setPost((actual) => rellenarDesdeContenido({ ...actual, format: formato }, propuesta).post);
    } catch (e) {
      if (turno.current === mio) setFallo(`La IA no pudo escribir: ${e.message}`);
    }
    if (turno.current === mio) setEscribiendo("");
  };
  const noEsperar = () => { turno.current += 1; setEscribiendo(""); };

  // En cuanto hay archivo y no hay texto, la IA escribe sola: es el caso normal.
  const alCambiarMedios = (medios) => {
    const siguiente = conMedios(post, medios);
    setPost(siguiente);
    if (medios.length && !yaEscribio.current && !String(post.descripcion ?? "").trim()) {
      yaEscribio.current = true;
      void escribir({ ...siguiente, format: formatoElegido ?? formatoDeMedios(medios) ?? "post" });
    }
  };

  // «Crear con IA»: sale con el cliente y el formato de ahora. La publicación aún no existe, así que lo
  // creado se añade a los medios y su uso se apunta al guardar (ver `confirmar`).
  const { abrir: abrirCreacion, dialogo: dialogoCreacion } = useCrearConIA({
    client: cliente, clientId: clienteDb, post: completo, onError: setFallo,
    onUsar: (archivo) => {
      delEstudio.current.set(archivo.src, archivo.id);
      alCambiarMedios([...mediosDe(post), medioDeArchivo(archivo)]);
    },
  });

  const confirmar = async () => {
    setFallo("");
    const hoy = fechaEnZona();
    const dia = modo === "ahora" ? hoy : fecha;
    try {
      setTrabajando("Preparando…");
      let nuevo = {
        ...completo,
        // Sólo lo que la persona eligió: guardar las de por defecto como elección dejaba fuera la red que se conecte
        // después (o la que aún no había cargado) en cada reprogramación.
        redes: redes ?? undefined,
        id: uid(),
        status: "approved",
        title: completo.title || completo.idea?.slice(0, 60) || "",
        asistida: modo === "mano",
        notaAsistida: modo === "mano" ? nota : "",
        subidaRapida: true,
      };
      if (modo !== "mano") {
        setTrabajando("Preparando las imágenes…");
        nuevo = (await prepararParaRedes(nuevo, destino, { subir: (f) => subirImagenPublicacion(clienteDb, f), colorMarca: cliente?.primaryColor })).post;
      }
      // La copia en Drive (por mes y semana) va antes de guardar, para que la publicación apunte lo guardado
      // (`guardadoDrive`) y no se suba dos veces. Lo que se guarda es lo ya preparado para las redes, que es lo que
      // sale. No lanza: si falla, se dice y la publicación sale igual.
      const copia = await copiarADrive(nuevo, dia);
      if (copia?.guardadoDrive) nuevo = { ...nuevo, guardadoDrive: copia.guardadoDrive };
      // El calendario de ese mes; si no existe, se crea.
      const [a, m] = dia.split("-").map(Number);
      let cal = (cliente.calendars ?? []).find((k) => k.year === a && k.month === m - 1);
      if (!cal) {
        // El cajón del mes lo busca o lo crea el servidor: uno por cliente y
        // mes (si otra persona lo creó a la vez, devuelve el suyo).
        setTrabajando("Preparando el mes…");
        cal = await mesDeCalendario(clienteDb, a, m - 1);
        onCalendarioGuardado(cliente.id, cal);
      }
      // Lo que se estuviera guardando de ese calendario va DENTRO de éste:
      // si saliera después, se llevaría la publicación nueva por delante.
      soltarPendiente?.(cal.id);
      setTrabajando("Guardando…");
      const guardado = await saveCalendar(ponerEnDia(cal, dia, nuevo), clienteDb);
      onCalendarioGuardado(cliente.id, guardado);
      // Lo que se creó en el Estudio y sigue en la publicación: que la papelera del Estudio sepa que se usa.
      // Si falla no importa aquí (la publicación ya está guardada): se pierde la protección, no la subida.
      await Promise.all([...mediosDe(nuevo).map((m) => m.src), ...(nuevo.portada ? [nuevo.portada] : [])]
        .filter((src) => delEstudio.current.has(src))
        .map((src) => apuntarUso(clienteDb, delEstudio.current.get(src), { calendarId: guardado.dbId || guardado.id, postId: nuevo.id }).catch(() => null)));
      if (modo !== "mano") {
        setTrabajando(modo === "ahora" ? "Publicando…" : "Programando…");
        await publicar({ calendarId: guardado.dbId || guardado.id, postId: nuevo.id, redes: destino, ahora: modo === "ahora" });
      }
      setHecho({
        nota: copia?.texto ?? "",
        texto: modo === "ahora" ? "Publicando: en unos segundos sale." : modo === "mano"
          ? `Guardada para publicarla a mano el ${fechaHora(momentoPublicacion(dia, hora))}: te sale en Mi día.`
          : `Programada para ${fechaHora(cuando)}.`,
        clientId: cliente.id, calendarId: guardado.id, postId: nuevo.id,
      });
    } catch (e) {
      setFallo(e.message);
    }
    setTrabajando("");
  };

  const vista = cliente && hayMedios ? <VistaRed post={completo} redes={destino} client={cliente} /> : null;

  const etiqueta = modo === "ahora" ? "Publicar ahora" : modo === "mano" ? "Guardar para publicar a mano" : cuando ? `Programar para ${fechaHora(cuando)}` : "Programar";
  const sinMeta = modo !== "mano" && estado && !estado.meta?.conectado && destino.some(esDeMeta);
  const bloqueado = !!trabajando || !!escribiendo || !cliente || !hayMedios
    || (modo !== "mano" && (!estado || errores.length > 0 || sinCuenta.length > 0 || sinMeta))
    || (modo === "programar" && (!cuando || yaPaso));
  // El botón gris tiene que decir POR QUÉ, junto a él: en el teléfono la causa quedaba pantallas más arriba
  // (o no se decía en ningún sitio, como Meta sin conectar) y parecía que «no sube».
  const motivo = trabajando || !hayMedios ? ""
    : escribiendo ? "Espera: la IA está escribiendo el texto."
      : modo !== "mano" && !estado ? "Leyendo las cuentas conectadas…"
        : sinMeta ? "Meta no está conectado: conéctalo en Ajustes → Integraciones o quita Instagram y Facebook."
          : modo !== "mano" && sinCuenta.length ? `Falta la cuenta de ${sinCuenta.map((r) => REDES[r].nombre).join(" y ")} de ${cliente?.name}.`
            : modo !== "mano" && errores.length ? "Arregla lo marcado arriba para poder seguir."
              : yaPaso ? "Esa hora ya pasó." : "";

  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget && !trabajando) onClose(); }}>
      <div ref={ref} className={`dialog subir-rapido${ancho && hayMedios ? " subir-ancho" : ""}`} role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`}>
        <div className="subir-cabecera">
          <h2 id={`${ids}-t`}><Icon name="upload" size={20} /> Subir contenido</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar" disabled={!!trabajando}><Icon name="close" /></button>
        </div>

        {hecho ? (
          <div className="subir-hecho">
            <p className="notice notice-ok"><Icon name="check" size={16} /> {hecho.texto}{hecho.nota ? ` ${hecho.nota}` : ""}</p>
            <div className="subir-botones">
              <button type="button" className="btn btn-secondary" onClick={() => { onAbrir?.(hecho); onClose(); }}>Ver en el calendario</button>
              <button type="button" className="btn btn-primary" onClick={() => { setHecho(null); cambiarCliente(clienteId); }}>
                <Icon name="upload" size={16} /> Subir otra
              </button>
            </div>
          </div>
        ) : (
          <div className="subir-columnas">
          <div className="subir-izquierda">
          <div className="subir-config">
            <div className="field">
              <label className="label" htmlFor={`${ids}-c`}>Cliente</label>
              <select id={`${ids}-c`} className="input" value={clienteId} onChange={(e) => cambiarCliente(e.target.value)} disabled={!!trabajando}>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {cliente && (
              <EditorMedios
                post={post}
                clientId={clienteDb}
                driveFolder={cliente.driveFolder}
                onChange={alCambiarMedios}
                onError={setFallo}
                entradaRef={entrada}
                archivosIniciales={archivosIniciales}
                onPortada={mediosDe(post).some((m) => m.tipo === "video") ? (c, { archivo } = {}) => {
                  // La de la galería del Estudio: su uso se apunta al guardar, como lo creado con «Crear con IA».
                  if (archivo?.id) delEstudio.current.set(archivo.src, archivo.id);
                  setPost((p) => ({ ...p, ...c }));
                } : null}
                onCrearConIA={abrirCreacion}
              />
            )}

            {hayMedios && (
              <>
                <DestinoRedes
                  post={completo}
                  redes={destino}
                  onRedes={setRedes}
                  cuentas={estado ? redesDelCliente : null}
                  formato={formato}
                  onFormato={setFormatoElegido}
                />

                {formato !== "historia" && (
                  <div className="field">
                    <div className="subir-texto-cabecera">
                      <label className="label" htmlFor={`${ids}-d`}>Texto</label>
                      <button type="button" className="btn-ai" disabled={!!escribiendo} onClick={() => escribir()}>
                        <Icon name="sparkles" size={14} /> {escribiendo ? escribiendo : "Escribir con IA"}
                      </button>
                    </div>
                    <textarea id={`${ids}-d`} className="textarea" style={{ minHeight: 110 }} value={post.descripcion || ""}
                      onChange={(e) => setPost((p) => ({ ...p, descripcion: e.target.value }))}
                      placeholder={escribiendo ? "La IA está mirando el archivo…" : "El caption de la publicación"} />
                    <label className="sr-only" htmlFor={`${ids}-h`}>Hashtags</label>
                    <input id={`${ids}-h`} className="input" value={post.hashtagsFinales || ""} onChange={(e) => setPost((p) => ({ ...p, hashtagsFinales: e.target.value }))} placeholder="#hashtags" />
                  </div>
                )}
                {formato === "historia" && escribiendo && <p className="hint" role="status">{escribiendo}</p>}
                {fuera && <AjusteImagen post={completo} alCambiar={setPost} clientId={clienteDb} objetivo={objetivo} color={cliente?.primaryColor} onError={setFallo} />}
                {!(ancho && hayMedios) && vista}
                {!["historia", "live"].includes(formato) && destino.some(conHistorias) && (
                  <Plegable titulo="También en historias" icono="formatHistoria" resumen={post.historiaTambien && historias.length ? `${historias.length} ${historias.length === 1 ? "historia" : "historias"}` : null}>
                    <HistoriasDelPost post={completo} sf={sf} clientId={clienteDb} cliente={cliente} colorMarca={cliente?.primaryColor} onError={setFallo} />
                  </Plegable>
                )}
              </>
            )}

            {hayMedios && (
              <fieldset className="cuando-elegir">
                <legend className="label">¿Cuándo sale?</legend>
                <div className="segmented" role="radiogroup" aria-label="Cuándo sale">
                  {MODOS.map(([k, nombre, icono]) => (
                    <button key={k} type="button" role="radio" aria-checked={modo === k} className={`segmented-btn ${modo === k ? "active" : ""}`} onClick={() => setModo(k)}
                      disabled={k === "ahora" && !esAdmin()} title={k === "ahora" && !esAdmin() ? "Publicar al momento es de quien administra" : undefined}>
                      <Icon name={icono} size={14} /> {nombre}
                    </button>
                  ))}
                </div>
                {modo !== "ahora" && (
                  <div className="cuando-fecha">
                    <SelectorFecha value={fecha} onChange={(f) => f && setFecha(f)} etiqueta="Día de publicación" vacio="Sin día" prefijo="El" />
                    <label className="sr-only" htmlFor={`${ids}-hora`}>Hora</label>
                    <TimePicker id={`${ids}-hora`} value={hora} onChange={setHora} />
                    <HoraSugerida clientId={clienteDb} fecha={fecha} hora={hora} onUsar={setHora} />
                  </div>
                )}
                {modo === "mano" && (
                  <>
                    <label className="sr-only" htmlFor={`${ids}-n`}>Qué hay que poner a mano</label>
                    <input id={`${ids}-n`} className="input" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: canción «…» desde el minuto 0:15; sticker de encuesta" />
                  </>
                )}
                {yaPaso && <p className="hint">Esa hora ya pasó: cámbiala o elige «Ahora».</p>}
                {modo !== "mano" && sinCuenta.length > 0 && (
                  <p className="hint">{cliente?.name} no tiene cuenta de {sinCuenta.map((r) => REDES[r].nombre).join(" ni de ")} conectada: quítala o conéctala en Ajustes → Integraciones.</p>
                )}
                {modo !== "mano" && errores.length > 0 && (
                  <ul className="revision-lista" data-tipo="error">{errores.map((e) => <li key={e}><Icon name="alert" size={14} /> {e}</li>)}</ul>
                )}
                {casillaDrive}
                <p className="hint">Sale directo: queda aprobada, sin pasar por el cliente.</p>
              </fieldset>
            )}

            {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
          </div>

          <div className="subir-pie">
            <div role="status" aria-live="polite" className={trabajando ? "hint" : "sr-only"}>{trabajando}</div>
            {hayMedios && <p className="cuando-destino"><Icon name="send" size={13} /> {resumenDestino(completo, destino)}</p>}
            {motivo && (
              <p className="hint subir-motivo">
                <Icon name="alert" size={13} /> {motivo}
                {escribiendo && <button type="button" className="btn btn-ghost btn-sm" onClick={noEsperar}>No esperar a la IA</button>}
              </p>
            )}
            <div className="subir-botones">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={!!trabajando}>Cancelar</button>
              <button type="button" className="btn btn-primary cuando-principal" disabled={bloqueado} onClick={confirmar}>
                <Icon name={MODOS.find(([k]) => k === modo)[2]} size={16} /> {trabajando ? "Un momento…" : hayMedios ? etiqueta : "Sube un archivo para seguir"}
              </button>
            </div>
          </div>
          </div>
          {ancho && hayMedios && (
            <aside className="subir-vista" aria-label="Cómo se va a ver">
              <h3 className="label">Así se va a ver</h3>
              {vista}
            </aside>
          )}
          </div>
        )}
        {dialogoCreacion}
      </div>
    </div>
  );
}
