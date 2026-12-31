import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon";
import { pedir } from "../lib/db";

const PASOS = [
  "En Telegram, busca «BotFather» (el que lleva la marca azul de verificado) y mándale: /newbot",
  "Ponle un nombre, por ejemplo «Aprobaciones Juancito». Después pide un usuario, que tiene que terminar en «bot».",
  "Te contesta con una llave larga. Cópiala. No la pegues en ningún chat, tampoco en el de Claude.",
  "En Cloudflare: Workers & Pages → calendarios → Settings → Variables and Secrets → Add. Tipo «Secret», nombre TELEGRAM_BOT_TOKEN, y pega la llave.",
  "Vuelve aquí y recarga la página: saldrá el botón «Conectar mi Telegram».",
];

/** Ajustes → Salud y avisos → «Aprobar por Telegram» (0112). Sólo la ve quien aprueba. */
export default function TelegramAprobar({ empresa = false }) {
  const [estado, setEstado] = useState(null);
  const [enlace, setEnlace] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const [fallo, setFallo] = useState("");
  const cargar = useCallback(() => pedir("/telegram").then((r) => { setEstado(r); if (r.vinculado) setEnlace(""); }).catch(() => {}), []);
  useEffect(() => { void cargar(); }, [cargar]);
  // Se vuelve de Telegram: la pantalla se entera sola de que quedó conectado.
  useEffect(() => {
    if (!enlace) return undefined;
    const ver = () => { if (!document.hidden) void cargar(); };
    document.addEventListener("visibilitychange", ver);
    window.addEventListener("focus", ver);
    return () => { document.removeEventListener("visibilitychange", ver); window.removeEventListener("focus", ver); };
  }, [enlace, cargar]);

  const hacer = async (que, accion) => {
    setOcupado(que); setFallo(""); setAviso("");
    try { await accion(); } catch (e) { setFallo(e.message); }
    setOcupado("");
  };
  const conectar = () => hacer("conectar", async () => setEnlace((await pedir("/telegram/conectar", { method: "POST", body: "{}" })).enlace));
  const probar = () => hacer("prueba", async () => { await pedir("/telegram/prueba", { method: "POST", body: "{}" }); setAviso("Mensaje de prueba enviado."); });
  const quitar = () => hacer("quitar", async () => { await pedir("/telegram", { method: "DELETE" }); await cargar(); setAviso("Tu Telegram ya no recibe aprobaciones."); });

  // Una empresa no puede poner la llave: sin ella, no se le enseña algo que no puede arreglar.
  if (!estado?.puede || (!estado.configurado && empresa)) return null;
  return (
    <div className="salud-bloque" id="telegram">
      <h3 className="salud-subtitulo"><Icon name="send" size={16} /> Aprobar por Telegram</h3>
      <p className="hint" style={{ margin: 0 }}>
        Lo que espera tu aprobación te llega con un resumen y los botones Aprobar y Rechazar: cambios de catálogo y de marca, notas,
        estudios de mercado y el mes listo para revisar. Aprobar un mes no programa ni publica nada.
      </p>
      {!estado.configurado ? (
        <details>
          <summary style={{ minHeight: "var(--tap)", cursor: "pointer", alignContent: "center" }}>Falta crear el bot: cómo se hace</summary>
          <ol style={{ margin: 0, paddingLeft: "var(--sp-5)", display: "flex", flexDirection: "column", gap: "var(--sp-2)", fontSize: "var(--fs-sm)" }}>
            {PASOS.map((p) => <li key={p}>{p}</li>)}
          </ol>
          <p className="hint">Tiene que ser un bot nuevo: uno que ya use otra aplicación dejaría de funcionar allí.</p>
        </details>
      ) : estado.vinculado ? (
        <>
          <p style={{ margin: 0, fontSize: "var(--fs-sm)", display: "flex", alignItems: "center", gap: "var(--sp-2)" }}><Icon name="checkCircle" size={14} /> {`Conectado${estado.nombre ? ` con el Telegram de ${estado.nombre}` : ""}.`}</p>
          <div style={{ display: "flex", gap: "var(--sp-2)", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-secondary" disabled={Boolean(ocupado)} onClick={probar}>{ocupado === "prueba" ? "Mandando…" : "Mandar una prueba"}</button>
            <button type="button" className="btn btn-ghost" disabled={Boolean(ocupado)} onClick={quitar}>Desconectar</button>
          </div>
        </>
      ) : enlace ? (
        <>
          <a className="btn btn-primary" href={enlace} target="_blank" rel="noreferrer">Abrir Telegram</a>
          <p className="hint" style={{ margin: 0 }}>Toca «Iniciar» en el chat del bot. El enlace es sólo para ti y vale 15 minutos.</p>
        </>
      ) : (
        <button type="button" className="btn btn-primary" disabled={Boolean(ocupado)} onClick={conectar}>{ocupado ? "Preparando…" : "Conectar mi Telegram"}</button>
      )}
      <div role="status" aria-live="polite">{aviso && <p className="notice notice-ok" style={{ margin: 0 }}>{aviso}</p>}</div>
      {fallo && <p role="alert" className="notice notice-error" style={{ margin: 0 }}>{fallo}</p>}
    </div>
  );
}
