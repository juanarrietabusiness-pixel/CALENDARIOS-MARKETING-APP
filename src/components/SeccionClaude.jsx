import { segun } from "../lib/sesionActual";
import { useState } from "react";
import Icon from "./Icon";
import { empresaActual } from "../lib/sesionActual";
import ConectaClaude from "./ConectaClaude";
import { useConexionClaude } from "../lib/conexionClaude";
import { mcpDesconectar } from "../lib/db";
import { navegar } from "../lib/rutas";

// ============================================================
// Ajustes → Claude: usar la aplicación desde cualquier chat de Claude
//
// Se conecta una vez con un clic (ConectaClaude.jsx: el enlace que abre
// Claude con el conector escrito), y Claude pide permiso aquí, con la sesión de cada persona. Cada conexión
// queda atada a quien la dio y se puede cortar desde esta lista.
// ============================================================

export default function SeccionClaude({ pulso = 0 }) {
  const { lista, conectado, releer: cargar } = useConexionClaude(pulso);
  const [quitando, setQuitando] = useState("");
  const [fallo, setFallo] = useState("");

  const desconectar = async (c) => {
    if (quitando !== c.id) { setQuitando(c.id); return; }
    setQuitando("");
    try { await mcpDesconectar(c.id); await cargar(); } catch (e) { setFallo(e.message); }
  };

  return (
    <section id="claude" className="ajustes-seccion" aria-labelledby="ajustes-claude">
      <h2 className="ajustes-titulo" id="ajustes-claude">
        <Icon name="messageCircle" size={18} /> {segun("Claude en cualquier chat", "Tu Claude")}
      </h2>
      <p className="ajustes-intro">
        Úsala desde Claude —web, escritorio, móvil o Claude Code— sin abrir la aplicación: «¿qué sale mañana{empresaActual() ? "" : " de Baby Caleb"}?»,
        «mueve el reel del jueves a las 7», «programa lo aprobado de octubre». Claude usa las mismas herramientas que el asistente,
        con tu cuenta, y lo que cambia se ve aquí al momento.
      </p>
      {lista && <ConectaClaude conectado={conectado} onReleer={cargar} corto={Boolean(empresaActual())} />}
      <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start", margin: "var(--sp-3) 0" }} onClick={() => navegar("/claude")}>
        <Icon name="sparkles" size={16} /> Ver lo que puedes pedirle
      </button>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      <h3 className="label">Conexiones</h3>
      {lista?.length === 0 && <p className="hint">Todavía no hay ninguna.</p>}
      {lista?.length > 0 && (
        <ul className="ajustes-conexiones">
          {lista.map((c) => (
            <li key={c.id}>
              <span>
                <strong>{c.nombre}</strong> · de {c.persona}
                <span className="hint"> · conectada el {new Date(c.desde).toLocaleDateString("es-PA", { day: "numeric", month: "short" })}
                  {c.usado ? `, usada por última vez el ${new Date(c.usado).toLocaleDateString("es-PA", { day: "numeric", month: "short" })}` : ""}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => desconectar(c)} aria-label={`Desconectar ${c.nombre}`}>{quitando === c.id ? "¿Seguro? Dejará de funcionar" : "Desconectar"}</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
