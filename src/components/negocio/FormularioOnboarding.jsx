import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../Icon";
import { formularioDelCliente, marcarFormularioRevisado, mensajeDelFormulario } from "../../lib/formularioApi";
import { ESTADOS_FORMULARIO, enlaceDeFormulario } from "../../lib/formularioCliente";
import "./FormularioOnboarding.css";
import { zonaDelEspacio } from "../../lib/zona";

// ============================================================
// Marca → Formulario: el FORMULARIO DE ONBOARDING de un cliente, del lado de la agencia
//
// «Enviar formulario» crea su enlace (una vez: después reutiliza el mismo) y copia el mensaje listo para WhatsApp.
// Debajo, el estado («Sin empezar», «Lo está llenando», «Por revisar», «Revisado»), cuántos de los 7 elementos de
// venta van completos y las respuestas por sección, que se releen solas cuando el cliente envía (evento «formulario»).
//
// El calendario NO escribe en GitHub ni toca la ficha ni el cerebro con esto: la sesión de Agencia Workspace las lee
// con `ver_formulario` (MCP) y Juan decide qué pasa al ADN. Ver worker/lib/formulario.js.
// ============================================================

const TONO = { "sin-empezar": "neutro", borrador: "neutro", "por-revisar": "aviso", revisado: "ok" };

function fecha(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-PA", { dateStyle: "medium", timeStyle: "short", timeZone: zonaDelEspacio() }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

export default function FormularioOnboarding({ client, lectura = false }) {
  const ids = useId();
  const [datos, setDatos] = useState(null);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState(null);
  const [copia, setCopia] = useState("");
  const [ocupado, setOcupado] = useState("");

  const cargar = useCallback(async () => {
    try {
      setDatos(await formularioDelCliente(client.id));
      setFallo("");
    } catch (e) {
      setFallo(e.message || "No se pudo leer el formulario.");
    }
  }, [client.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  // El cliente guardó o envió (o alguien del equipo lo marcó revisado): se relee.
  useEffect(() => {
    const alCambiar = (ev) => { if (ev.detail?.clientId === client.id) void cargar(); };
    window.addEventListener("formulario", alCambiar);
    return () => window.removeEventListener("formulario", alCambiar);
  }, [client.id, cargar]);

  async function copiar(que) {
    setAviso(null);
    setCopia("");
    setOcupado("copiar");
    let texto = "";
    try {
      const m = await mensajeDelFormulario(client);
      texto = que === "enlace" ? m.enlace : m.texto;
      if (!datos?.testigo) void cargar();
      await navigator.clipboard.writeText(texto);
      setAviso({ ok: true, texto: que === "enlace" ? "Enlace copiado." : `Mensaje copiado: pégalo en el WhatsApp de ${client.name}.` });
    } catch (e) {
      if (texto) { setCopia(texto); setAviso({ ok: true, texto: "No se pudo copiar solo: cópialo de aquí abajo." }); }
      else setAviso({ ok: false, texto: e.message || "No se pudo crear el enlace." });
    }
    setOcupado("");
  }

  async function revisado() {
    setOcupado("revisado");
    setAviso(null);
    try {
      await marcarFormularioRevisado(client.id);
      await cargar();
      setAviso({ ok: true, texto: "Marcado como revisado." });
    } catch (e) {
      setAviso({ ok: false, texto: e.message });
    }
    setOcupado("");
  }

  const estado = datos?.estado ?? "sin-empezar";
  const url = datos?.testigo ? enlaceDeFormulario(window.location.origin, datos.testigo) : "";
  const p = datos?.progreso;

  return (
    <section className="card fo" aria-labelledby={`${ids}-t`}>
      <header className="fo-cabecera">
        <div>
          <h3 id={`${ids}-t`}>Formulario de onboarding</h3>
          <p className="hint">
            La ficha de la marca que llena {client.name} desde su celular: los datos del negocio, los 7 elementos de venta,
            la identidad y la voz. Se guarda sola mientras escribe, así que puede seguir otro día o desde otro aparato con el
            mismo enlace. Cuando la envía, queda «Por revisar» y te avisamos aquí.
          </p>
        </div>
        <div className="fo-botones">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => copiar("mensaje")} disabled={Boolean(ocupado) || (lectura && !datos?.testigo)}>
            <Icon name="send" size={16} /> Enviar formulario
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copiar("enlace")} disabled={Boolean(ocupado) || (lectura && !datos?.testigo)}>
            <Icon name="link" size={16} /> Copiar sólo el enlace
          </button>
          {url && (
            <a className="btn btn-ghost btn-sm" href={url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={16} /> Abrir el formulario<span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          )}
        </div>
      </header>

      <div aria-live="polite">
        {aviso && <p role={aviso.ok ? "status" : "alert"} className={aviso.ok ? "hint" : "notice notice-error"}>{aviso.texto}</p>}
      </div>
      {copia && <textarea className="textarea" readOnly rows={copia.includes("\n") ? 6 : 1} value={copia} aria-label="Texto para copiar" onFocus={(e) => e.target.select()} />}
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      {!datos && !fallo && <p role="status" className="hint">Cargando el formulario…</p>}

      {datos && (
        <div className="fo-estado">
          <span className="fo-chip" data-tono={TONO[estado]}>{ESTADOS_FORMULARIO[estado] ?? estado}</span>
          {!datos.testigo && <span className="hint">Todavía no se le ha mandado.</span>}
          {datos.enviadoAt && <span className="hint">Enviado el {fecha(datos.enviadoAt)}</span>}
          {datos.revisadoAt && <span className="hint">Revisado el {fecha(datos.revisadoAt)}{datos.revisadoPor ? ` por ${datos.revisadoPor}` : ""}</span>}
          {!lectura && estado === "por-revisar" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={revisado} disabled={Boolean(ocupado)}>
              <Icon name="check" size={16} /> {ocupado === "revisado" ? "Marcando…" : "Marcar como revisado"}
            </button>
          )}
        </div>
      )}

      {p && datos.testigo && (
        <div className="fo-avance">
          <p className="fo-resumen"><strong>{p.completos} de {p.elementos.length}</strong> elementos de venta completos · {p.llenos} de {p.total} respuestas</p>
          <ul className="fo-elementos" aria-label="Los 7 elementos de venta">
            {p.elementos.map((e) => (
              <li key={e.numero} data-completo={e.completo ? "" : undefined}>
                <Icon name={e.completo ? "checkCircle" : "circle"} size={16} />
                <span>{e.numero}. {e.titulo}<span className="sr-only">{e.completo ? ": completo" : ": falta"}</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {datos?.secciones?.length > 0 && (
        <div className="fo-respuestas">
          {datos.secciones.map((s) => (
            <details key={s.id} className="fo-seccion" open>
              <summary>{s.elemento ? `Elemento ${s.elemento}: ` : ""}{s.titulo} <span className="hint">({s.respuestas.length})</span></summary>
              <dl>
                {s.respuestas.map((r) => (
                  <div key={r.id} className="fo-fila">
                    <dt>{r.etiqueta}</dt>
                    <dd>{r.valor}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
          <p className="hint">
            Lo escribió el cliente: no cambia la ficha ni el cerebro. Desde Claude (Agencia Workspace), «ver_formulario» las lee
            para pasarlas al ADN.
          </p>
        </div>
      )}
    </section>
  );
}
