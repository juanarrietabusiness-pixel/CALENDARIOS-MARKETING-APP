import PieFirma from "../components/PieFirma";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { formularioPublico, guardarFormularioPublico, enviarFormularioPublico } from "../lib/formularioApi";
import { normalizarCampos, progresoFormulario, aplicarCambios, MAX_TEXTO, MAX_PARRAFO, MAX_USO_COLOR } from "../lib/formularioCliente";
import "./FormularioCliente.css";

// ============================================================
// /formulario?t=… — la FICHA DE LA MARCA que llena un cliente nuevo (el formulario de onboarding)
//
// Sin sesión, como /voz: el testigo del enlace es todo lo que hace falta. Pensada para el teléfono (campos de 16 px,
// opciones de 44 px) y con la marca del CLIENTE (su nombre, su logo y su color), no la de la agencia.
//
// Se guarda SOLA: lo que cambia se junta en `pendientes` y sale al segundo y medio de dejar de escribir, al salir de un
// campo y al esconder la página. Al servidor va sólo lo que cambió (se junta POR CAMPO con lo guardado), así que se
// puede seguir otro día o desde otro aparato sin pisar nada. Si no hay conexión, lo pendiente espera en el navegador
// (localStorage, si deja) y sale en cuanto vuelva.
//
// Ningún campo es obligatorio para guardar ni para enviar; los importantes llevan su marca y arriba se ve cuántos de
// los 7 elementos de venta van completos. «Enviar» lo deja «por revisar» y avisa a la agencia en el momento.
// ============================================================

const ESPERA_MS = 1500;

function colorDe(c) {
  return /^#[0-9a-f]{6}$/i.test(String(c ?? "")) ? c : "#1F6FD1";
}

/** Texto blanco o casi negro sobre un color, el que más contraste (luminancia relativa, WCAG). */
function textoSobre(hex) {
  const canal = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  return (1.05) / (l + 0.05) >= (l + 0.05) / 0.05 ? "#FFFFFF" : "#111827";
}

const clave = (testigo) => `formulario-pendiente:${testigo}`;
function leerRespaldo(testigo) {
  try { return JSON.parse(localStorage.getItem(clave(testigo)) ?? "null") ?? {}; } catch { return {}; }
}
function escribirRespaldo(testigo, pendientes) {
  try {
    if (Object.keys(pendientes).length) localStorage.setItem(clave(testigo), JSON.stringify(pendientes));
    else localStorage.removeItem(clave(testigo));
  } catch { /* sin almacenamiento: lo pendiente vive en memoria */ }
}

const TIPO_INPUT = { telefono: "tel", correo: "email", web: "url" };
const MODO_INPUT = { telefono: "tel", correo: "email", web: "url" };

function Campo({ campo, valor, onCambio, onSalir }) {
  const id = useId();
  const ayudaId = `${id}-ayuda`;
  const ayuda = campo.ayuda ? <p id={ayudaId} className="form-ayuda">{campo.ayuda}</p> : null;
  const etiqueta = (
    <>
      {campo.etiqueta}
      {campo.importante && <span className="form-importante"> (importante)</span>}
    </>
  );

  if (campo.tipo === "opcion" || campo.tipo === "varias") {
    const varias = campo.tipo === "varias";
    const escogidas = varias ? (Array.isArray(valor) ? valor : []) : [];
    return (
      <fieldset className="form-campo" aria-describedby={campo.ayuda ? ayudaId : undefined}>
        <legend>{etiqueta}</legend>
        {ayuda}
        <div className="form-opciones">
          {campo.opciones.map((o) => {
            const marcada = varias ? escogidas.includes(o) : valor === o;
            return (
              <label key={o} className="form-opcion" data-marcada={marcada ? "" : undefined}>
                <input
                  type={varias ? "checkbox" : "radio"}
                  name={id}
                  value={o}
                  checked={marcada}
                  onChange={() => onCambio(varias ? (marcada ? escogidas.filter((x) => x !== o) : [...escogidas, o]) : o, true)}
                />
                <span>{o}</span>
              </label>
            );
          })}
        </div>
        {!varias && valor && (
          <button type="button" className="form-quitar" onClick={() => onCambio("", true)}>Quitar la respuesta</button>
        )}
      </fieldset>
    );
  }

  if (campo.tipo === "color") {
    const v = valor && typeof valor === "object" ? valor : { hex: "", uso: "" };
    const hexValido = /^#[0-9a-f]{6}$/i.test(v.hex ?? "");
    return (
      <fieldset className="form-campo" aria-describedby={campo.ayuda ? ayudaId : undefined}>
        <legend>{etiqueta}</legend>
        {ayuda}
        <div className="form-color">
          <input
            type="color"
            aria-label={`${campo.etiqueta}: escoger`}
            value={hexValido ? v.hex : "#FFFFFF"}
            onChange={(e) => onCambio({ ...v, hex: e.target.value.toUpperCase() }, true)}
          />
          <input
            type="text"
            aria-label={`${campo.etiqueta}: código`}
            placeholder="#1E90FF"
            maxLength={7}
            autoCapitalize="characters"
            value={v.hex ?? ""}
            onChange={(e) => onCambio({ ...v, hex: e.target.value })}
            onBlur={onSalir}
          />
        </div>
        <input
          type="text"
          className="form-color-uso"
          aria-label={`${campo.etiqueta}: dónde se usa`}
          placeholder="¿Dónde se usa? (fondos, letras, botones…)"
          maxLength={MAX_USO_COLOR}
          value={v.uso ?? ""}
          onChange={(e) => onCambio({ ...v, uso: e.target.value })}
          onBlur={onSalir}
        />
      </fieldset>
    );
  }

  const comun = {
    id,
    value: typeof valor === "string" ? valor : "",
    placeholder: campo.ejemplo ? `Ej.: ${campo.ejemplo}` : undefined,
    "aria-describedby": campo.ayuda ? ayudaId : undefined,
    onChange: (e) => onCambio(e.target.value),
    onBlur: onSalir,
  };
  return (
    <div className="form-campo">
      <label htmlFor={id}>{etiqueta}</label>
      {ayuda}
      {campo.tipo === "parrafo"
        ? <textarea rows={4} maxLength={MAX_PARRAFO} {...comun} />
        : <input type={TIPO_INPUT[campo.tipo] ?? "text"} inputMode={MODO_INPUT[campo.tipo]} maxLength={MAX_TEXTO} autoComplete="off" {...comun} />}
    </div>
  );
}

export default function FormularioCliente() {
  const testigo = new URLSearchParams(window.location.search).get("t") ?? "";
  const ids = useId();
  const [datos, setDatos] = useState(null);
  const [def, setDef] = useState(null);
  const [respuestas, setRespuestas] = useState({});
  const [fallo, setFallo] = useState("");
  const [guardado, setGuardado] = useState("");
  const [error, setError] = useState("");
  const [estado, setEstado] = useState("sin-empezar");
  const [enviando, setEnviando] = useState(false);
  const [recienEnviado, setRecienEnviado] = useState(false);
  const [sitio, setSitio] = useState("");
  const pendientes = useRef({});
  const reloj = useRef(null);
  const enVuelo = useRef(null);

  useEffect(() => {
    formularioPublico(testigo)
      .then((d) => {
        const campos = normalizarCampos(d.campos);
        const respaldo = leerRespaldo(testigo);
        pendientes.current = respaldo;
        setDef(campos);
        setDatos(d);
        setEstado(d.estado);
        setRespuestas(aplicarCambios(d.respuestas, respaldo, campos));
        document.title = `${campos.titulo} · ${d.cliente?.nombre ?? ""}`.replace(/ · $/, "");
      })
      .catch((e) => setFallo(e.estado === 404 ? "Este enlace no existe o ya no está disponible. Pide uno nuevo a tu agencia." : e.message));
  }, [testigo]);

  /** Manda lo pendiente. Lo que se escriba mientras tanto se queda para la siguiente vuelta. */
  const guardar = useCallback(async () => {
    clearTimeout(reloj.current);
    if (enVuelo.current) { await enVuelo.current; }
    const cambios = pendientes.current;
    if (!Object.keys(cambios).length) return true;
    pendientes.current = {};
    setGuardado("Guardando…");
    const vuelta = guardarFormularioPublico(testigo, cambios, sitio)
      .then((r) => {
        setEstado(r.estado);
        setGuardado("Guardado");
        escribirRespaldo(testigo, pendientes.current);
        return true;
      })
      .catch((e) => {
        // Vuelve a la cola, debajo de lo que se haya escrito después.
        pendientes.current = { ...cambios, ...pendientes.current };
        escribirRespaldo(testigo, pendientes.current);
        setGuardado(e.estado ? `No se pudo guardar: ${e.message}` : "Sin conexión: se guardará cuando vuelva.");
        return false;
      })
      .finally(() => { enVuelo.current = null; });
    enVuelo.current = vuelta;
    return vuelta;
  }, [testigo, sitio]);

  // Al esconder la página (cambiar de app, apagar la pantalla) se manda lo que haya; y al volver la conexión.
  useEffect(() => {
    const alEsconder = () => { if (document.visibilityState === "hidden") void guardar(); };
    const alVolver = () => void guardar();
    document.addEventListener("visibilitychange", alEsconder);
    window.addEventListener("online", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alEsconder);
      window.removeEventListener("online", alVolver);
    };
  }, [guardar]);

  function cambiar(id, valor, ahora = false) {
    setRespuestas((r) => ({ ...r, [id]: valor }));
    pendientes.current = { ...pendientes.current, [id]: valor };
    escribirRespaldo(testigo, pendientes.current);
    setGuardado("Sin guardar");
    setError("");
    clearTimeout(reloj.current);
    if (ahora) void guardar();
    else reloj.current = setTimeout(() => void guardar(), ESPERA_MS);
  }

  async function enviar(e) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      if (enVuelo.current) await enVuelo.current;
      const cambios = pendientes.current;
      pendientes.current = {};
      clearTimeout(reloj.current);
      const r = await enviarFormularioPublico(testigo, cambios, sitio);
      escribirRespaldo(testigo, {});
      setEstado(r.estado);
      setGuardado("Guardado");
      setRecienEnviado(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.message || "No se pudo enviar. Vuelve a intentarlo.");
    } finally {
      setEnviando(false);
    }
  }

  if (fallo) return <main className="form-pagina"><div className="form-contenido"><p role="alert" className="form-error form-solo">{fallo}</p></div></main>;
  if (!datos || !def) return <main className="form-pagina"><div className="form-contenido"><p role="status" className="form-ayuda form-solo">Cargando…</p></div></main>;

  const color = colorDe(datos.cliente?.color);
  const estilo = { "--form-color": color, "--form-sobre-color": textoSobre(color) };
  const progreso = progresoFormulario(respuestas, def);
  const enviado = estado === "por-revisar" || estado === "revisado";

  return (
    <main className="form-pagina" style={estilo}>
      <div className="form-contenido">
        <header className="form-cabecera">
          {datos.cliente?.logo && <img src={datos.cliente.logo} alt="" className="form-logo" />}
          <p className="form-marca">{datos.cliente?.nombre}</p>
          <h1>{def.titulo}</h1>
          {def.intro && <p className="form-ayuda">{def.intro}</p>}
        </header>

        {(recienEnviado || enviado) && (
          <p role="status" className="form-gracias">
            {recienEnviado ? "¡Gracias! Recibimos tu ficha." : "Ya enviaste tu ficha."} Si quieres corregir o añadir algo, hazlo aquí mismo: se guarda solo y le avisamos a la agencia.
          </p>
        )}

        <div className="form-barra" aria-label="Tu avance">
          <p className="form-barra-texto">
            <strong>{progreso.completos} de {progreso.elementos.length}</strong> elementos de venta completos · {progreso.llenos} de {progreso.total} respuestas
          </p>
          <p role="status" aria-live="polite" className="form-guardado">{guardado}</p>
        </div>

        <form className="form-secciones" onSubmit={enviar} noValidate>
          {def.secciones.map((s) => {
            const el = progreso.elementos.find((x) => x.numero === s.elemento);
            return (
              <section key={s.id} className="form-tarjeta" aria-labelledby={`${ids}-${s.id}`}>
                {s.elemento && <p className="form-elemento">Elemento {s.elemento} de 7 · {el?.completo ? "completo" : "prioridad"}</p>}
                <h2 id={`${ids}-${s.id}`}>{s.titulo}</h2>
                {s.descripcion && <p className="form-ayuda">{s.descripcion}</p>}
                {s.porque && <p className="form-porque">{s.porque}</p>}
                {s.campos.map((c) => (
                  <Campo key={c.id} campo={c} valor={respuestas[c.id]} onCambio={(v, ahora) => cambiar(c.id, v, ahora)} onSalir={() => void guardar()} />
                ))}
              </section>
            );
          })}

          {/* La trampa para robots: fuera de la vista y del teclado. */}
          <div className="form-trampa" aria-hidden="true">
            <label htmlFor={`${ids}-s`}>No escribas aquí</label>
            <input id={`${ids}-s`} type="text" tabIndex={-1} autoComplete="off" value={sitio} onChange={(e) => setSitio(e.target.value)} />
          </div>

          <div className="form-tarjeta form-final">
            {error && <p role="alert" className="form-error">{error}</p>}
            {progreso.faltan.length > 0 && (
              <p className="form-ayuda">Te faltan {progreso.faltan.length} respuestas importantes. Puedes enviarlo igual y completarlo después con este mismo enlace.</p>
            )}
            <button type="submit" className="form-boton" disabled={enviando}>
              {enviando ? "Enviando…" : enviado ? "Enviar de nuevo con los cambios" : "Enviar mi ficha"}
            </button>
            <p className="form-ayuda">Lo que escribas sólo lo ven {datos.cliente?.nombre || "tu marca"} y {datos.firma?.nombre ?? "la agencia que lleva su comunicación"}.</p>
          </div>
        </form>
        <PieFirma firma={datos.firma} className="form-ayuda" />
      </div>
    </main>
  );
}
