// ============================================================
// «Borrar de Instagram» / «Borrar en TikTok» en una publicación ya publicada
//
// Una fila de la cola es una red. Instagram se borra DE VERDAD desde aquí,
// tras confirmar en la misma línea (sin `window.confirm`): no tiene vuelta
// atrás en la cuenta del cliente, así que es de quien administra. TikTok no
// deja borrar desde otras aplicaciones: el botón abre el video —o el
// perfil, si no se guardó su enlace— para borrarlo en su app.
// La lógica de qué se puede, en src/lib/borrarDeRed.js.
// ============================================================

import { useState } from "react";
import Icon from "../Icon";
import { borrarDeLaRed } from "../../lib/db";
import { formaDeBorrar, enlaceParaBorrar } from "../../lib/borrarDeRed";
import { esAdmin } from "../../lib/sesionActual";

const NOMBRE = { instagram: "Instagram", tiktok: "TikTok" };
const FALLO = { color: "var(--danger)", fontSize: "var(--fs-2xs)" };
const CONFIRMAR = { display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "var(--sp-2)", fontSize: "var(--fs-2xs)" };

export default function BorrarDeRed({ fila, onBorrada }) {
  const [confirmando, setConfirmando] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [fallo, setFallo] = useState("");
  const forma = formaDeBorrar(fila);
  if (!forma) return null;
  const red = NOMBRE[fila.red] ?? fila.red;
  const pieza = fila.variante === "historia" ? "la historia" : "la publicación";

  if (forma === "abrir") {
    const enlace = enlaceParaBorrar(fila);
    if (!enlace) return null;
    return (
      <a className="btn btn-ghost btn-sm" href={enlace} target="_blank" rel="noreferrer"
        title={`${red} no deja borrar desde otras aplicaciones: se abre en ${red} para borrarla ahí`}>
        <Icon name="trash" size={14} /> Borrar en {red}<span className="sr-only"> (se abre en {red})</span>
      </a>
    );
  }

  if (!esAdmin()) return null;

  const borrar = async () => {
    setTrabajando(true);
    setFallo("");
    try {
      await borrarDeLaRed(fila.id);
      setConfirmando(false);
      onBorrada?.(`Se borró ${pieza} de ${red}.`);
    } catch (e) {
      setFallo(e.message);
    }
    setTrabajando(false);
  };

  if (!confirmando) {
    return (
      <>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmando(true)}>
          <Icon name="trash" size={14} /> Borrar de {red}
        </button>
        {fallo && <span role="alert" style={FALLO}>{fallo}</span>}
      </>
    );
  }

  return (
    <span style={CONFIRMAR} role="group" aria-label={`Confirmar borrar de ${red}`}>
      <span>¿Borrar {pieza} de {red}? No se puede deshacer.</span>
      <button type="button" className="btn btn-danger btn-sm" disabled={trabajando} onClick={borrar}>
        {trabajando ? "Borrando…" : "Sí, borrar"}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={trabajando} onClick={() => setConfirmando(false)}>No</button>
      {fallo && <span role="alert" style={FALLO}>{fallo}</span>}
    </span>
  );
}
