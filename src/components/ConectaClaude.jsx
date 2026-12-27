import { useState } from "react";
import Icon from "./Icon";
import { direccionMCP, enlaceConectarClaude, NOMBRE_CONECTOR } from "../lib/conectarClaude";
import "./ConectaClaude.css";

// ============================================================
// Conectar Claude con un clic: el botón abre Claude con el conector ya escrito y la persona confirma.
//
// Al volver a esta pestaña se vuelve a mirar si ya está: no hay que recargar para ver el «Conectado». Sin probar con una
// cuenta de Claude ajena a la agencia (el enlace es el documentado; ver src/lib/conectarClaude.js).
// ============================================================

/** `corto`: el botón y «comprobar»; los pasos y los casos raros, plegados (Ajustes y /claude: los pasos enteros van en Inicio). */
export default function ConectaClaude({ conectado = false, onReleer = null, corto = false }) {
  const [copiado, setCopiado] = useState(false);
  const direccion = direccionMCP(window.location.origin);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(direccion); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* el texto está seleccionable */ }
  };

  if (conectado) {
    return (
      <p className="notice notice-ok conecta-claude-listo" role="status">
        <Icon name="checkCircle" size={18} /> Tu Claude ya está conectado a este calendario.
      </p>
    );
  }
  const pasos = (
    <ol className="conecta-claude-pasos">
      <li>Se abre Claude con todo escrito: pulsa <strong>Añadir</strong> y después <strong>Conectar</strong>.</li>
      <li>Vuelve a salir este calendario: pulsa <strong>Permitir</strong>.</li>
      <li>Vuelve a esta pestaña: aquí dirá «conectado».</li>
    </ol>
  );
  return (
    <div className="conecta-claude">
      <a className="btn btn-primary" href={enlaceConectarClaude(window.location.origin)} target="_blank" rel="noopener noreferrer">
        <Icon name="plug" size={18} /> Conectar mi Claude
      </a>
      {!corto && pasos}
      {onReleer && <button type="button" className="btn btn-ghost btn-sm" onClick={onReleer}><Icon name="refresh" size={16} /> Ya lo hice, comprobar</button>}
      <details className="conecta-claude-mas">
        <summary>{corto ? "¿Cómo se hace?" : "¿No te deja, o no se abrió escrito?"}</summary>
        {corto && pasos}
        <ul>
          <li>Necesitas una cuenta de Claude. Con la gratuita sólo cabe un conector como éste: si ya tienes otro, quítalo o usa un plan de pago.</li>
          <li>
            Si tu Claude es de una empresa (plan Team o Enterprise), lo añade quien lo administra:{" "}
            <a href={enlaceConectarClaude(window.location.origin, { equipo: true })} target="_blank" rel="noopener noreferrer">abrirlo como administrador</a>.
          </li>
          <li>
            A mano: en Claude, Ajustes → Conectores → Añadir conector personalizado. Nombre: {NOMBRE_CONECTOR}. Dirección:
            <span className="conecta-claude-copia">
              <code>{direccion}</code>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copiar}>
                <Icon name={copiado ? "check" : "copy"} size={14} /> {copiado ? "Copiada" : "Copiar"}
              </button>
            </span>
          </li>
        </ul>
      </details>
    </div>
  );
}
