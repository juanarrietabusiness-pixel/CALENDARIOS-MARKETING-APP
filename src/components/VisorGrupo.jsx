import { lazy, Suspense, useId, useState } from "react";
import Icon from "./Icon";
import { Pieza } from "./EstudioVisor";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { textoDeGrupo, nombresParaZip, estaUsado, moverEnOrden, insigniaDeUso } from "../lib/estudio";
import { crearZip } from "../lib/zip";
import "./VisorGrupo.css";

// «Poner en una publicación…»: el carrusel entero (o el video del reel), a un post de cualquier mes.
const PonerEnPublicacion = lazy(() => import("./PonerEnPublicacion"));

/** El nombre del ZIP a partir del de la carpeta («Carrusel · Caleb · 14 oct» → «carrusel-caleb-14-oct.zip»). */
const nombreZip = (carpeta) =>
  `${String(carpeta?.nombre || "carrusel").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "carrusel"}.zip`;

/**
 * Un carrusel o un reel de la galería, con todas sus piezas en orden. Tocar una la abre en el visor de siempre (para
 * corregirla, descargarla sola o usarla); «Descargar el carrusel» baja todas en un ZIP hecho aquí mismo (lib/zip.js);
 * «Ver sueltas» filtra la galería por su carpeta.
 *
 *   todas       TODO lo de su carpeta, también las crudas sin texto y las versiones viejas: es lo que va a la papelera
 *   onUsar      (piezas) => void: desde una publicación, «Usar el carrusel en la publicación» (en un reel, el video)
 *   onPapelera  (ids) => Promise: «Mandar el carrusel a la papelera», con un segundo toque que dice qué se va
 *   onOrdenar   (ids) => Promise: guardar el orden nuevo (las flechas de cada lámina)
 *   onDesagrupar () => Promise: las piezas vuelven a la galería sueltas
 *   cliente     desde la pestaña Estudio (sin `onUsar`): «Poner en una publicación…» de cualquier mes
 */
export default function VisorGrupo({ grupo, todas = null, onCerrar, onAbrir, onSueltas, onUsar = null, onPapelera = null, onOrdenar = null, onDesagrupar = null, cliente = null }) {
  const ids = useId();
  const ref = useDialogA11y(onCerrar);
  const { carpeta } = grupo;
  // El orden se cambia aquí mismo (flechas) y se guarda; la lista se pinta con el de ahora.
  const [orden, setOrden] = useState(() => grupo.piezas.map((a) => a.id));
  const piezas = orden.map((id) => grupo.piezas.find((a) => a.id === id)).filter(Boolean);
  const mover = async (id, paso) => {
    const nuevo = moverEnOrden(orden, id, paso);
    if (nuevo === orden) return;
    setOrden(nuevo);
    try { await onOrdenar(nuevo); } catch (e) { setError(e.message); setOrden(orden); }
  };
  const [bajando, setBajando] = useState(false);
  const [error, setError] = useState("");
  const [dicho, setDicho] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const [poniendo, setPoniendo] = useState(false);
  const reel = carpeta.tipo === "reel";
  const cuales = todas?.length ? todas : piezas;
  const usadas = cuales.filter(estaUsado).length;
  const crudas = cuales.length - piezas.length;
  // En un reel lo que va en la publicación es el video (el más nuevo); los fotogramas son su storyboard.
  const paraUsar = reel ? piezas.filter((a) => a.tipo === "video").slice(0, 1) : piezas.filter((a) => a.tipo !== "video");

  const aPapelera = async () => {
    setQuitando(true);
    setError("");
    try {
      await onPapelera(cuales.map((a) => a.id));
    } catch (e) {
      setError(e.message);
      setQuitando(false);
    }
  };

  const descargar = async () => {
    setBajando(true);
    setError("");
    setDicho("");
    try {
      const { esTactil, descargarPiezas } = await import("../lib/descargar");
      if (esTactil()) {
        // En el teléfono un ZIP no sirve (no va a Fotos): la hoja de compartir con lo que se publica, en orden.
        const nombres = nombresParaZip(carpeta, piezas);
        const salen = reel && paraUsar.length ? paraUsar : piezas;
        const r = await descargarPiezas(salen.map((a) => ({ src: a.src, nombre: nombres[piezas.indexOf(a)] })), { tactil: true });
        setDicho(r.texto);
        return;
      }
      const nombres = nombresParaZip(carpeta, piezas);
      const archivos = await Promise.all(piezas.map(async (a, i) => {
        const r = await fetch(a.src, { credentials: "same-origin" });
        if (!r.ok) throw new Error(`No se pudo bajar la pieza ${i + 1}.`);
        return { nombre: nombres[i], datos: new Uint8Array(await r.arrayBuffer()) };
      }));
      const url = URL.createObjectURL(new Blob([crearZip(archivos)], { type: "application/zip" }));
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = nombreZip(carpeta);
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBajando(false);
    }
  };

  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div ref={ref} className="dialog visor-grupo" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`}>
        <div className="visor-grupo-cabecera">
          <div>
            <h3 id={`${ids}-t`}>{textoDeGrupo(carpeta, piezas)}</h3>
            <p className="hint" style={{ margin: 0 }}>{carpeta.nombre}</p>
          </div>
          <button type="button" className="btn-icon" aria-label="Cerrar" onClick={onCerrar}><Icon name="close" size={18} /></button>
        </div>
        <ol className={`visor-grupo-piezas${reel ? " visor-grupo-reel" : ""}`}>
          {piezas.map((a, i) => (
            <li key={a.id}>
              <button type="button" className="visor-grupo-pieza" aria-label={`Abrir ${reel ? (a.tipo === "video" ? "el video" : "el fotograma") : "la lámina"} ${i + 1}`} onClick={() => onAbrir(a)}>
                <Pieza archivo={a} />
                <span className="visor-grupo-num">{i + 1}</span>
                {estaUsado(a) && <span className="visor-grupo-usada">{insigniaDeUso(a)}</span>}
              </button>
              {onOrdenar && !reel && piezas.length > 1 && (
                <span className="visor-grupo-flechas">
                  <button type="button" className="btn-icon" disabled={i === 0} aria-label={`Mover la lámina ${i + 1} antes`} onClick={() => mover(a.id, -1)}><Icon name="chevronLeft" size={16} /></button>
                  <button type="button" className="btn-icon" disabled={i === piezas.length - 1} aria-label={`Mover la lámina ${i + 1} después`} onClick={() => mover(a.id, 1)}><Icon name="chevronRight" size={16} /></button>
                </span>
              )}
            </li>
          ))}
        </ol>
        {error && <p role="alert" className="cerebro-error">{error}</p>}
        {dicho && <p role="status" className="notice">{dicho}</p>}
        {confirmando ? (
          <div className="visor-grupo-confirmar" role="group" aria-labelledby={`${ids}-c`}>
            <p id={`${ids}-c`} style={{ margin: 0 }}>
              <strong>¿Mandar {reel ? "el reel" : "el carrusel"} entero a la papelera?</strong>{" "}
              Se van {cuales.length} pieza{cuales.length === 1 ? "" : "s"}
              {crudas > 0 ? `: las ${piezas.length} que ves y ${crudas} más de su carpeta (las versiones sin texto y las anteriores)` : ""}.
              {" "}Puedes recuperarlas 30 días.
            </p>
            {usadas > 0 && (
              <p className="notice notice-warn" style={{ margin: 0 }}>
                {usadas === 1 ? "Una está puesta" : `${usadas} están puestas`} en una publicación: {usadas === 1 ? "seguirá" : "seguirán"} viéndose ahí y la papelera no {usadas === 1 ? "la" : "las"} borra del todo mientras se use{usadas === 1 ? "" : "n"}.
              </p>
            )}
            <div className="visor-grupo-pie">
              <button type="button" className="btn btn-ghost" disabled={quitando} onClick={() => setConfirmando(false)}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={quitando} onClick={aPapelera}>
                <Icon name="trash" size={16} /> {quitando ? "Mandando…" : `Sí, mandar ${cuales.length} a la papelera`}
              </button>
            </div>
          </div>
        ) : (
          <div className="visor-grupo-pie">
            {onPapelera && (
              <button type="button" className="btn btn-ghost visor-grupo-borrar" onClick={() => setConfirmando(true)}>
                <Icon name="trash" size={16} /> {reel ? "Mandar el reel a la papelera" : "Mandar el carrusel a la papelera"}
              </button>
            )}
            {onDesagrupar && (
              <button type="button" className="btn btn-ghost" onClick={() => onDesagrupar().catch((e) => setError(e.message))}>Desagrupar</button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onSueltas}><Icon name="folder" size={16} /> Ver sueltas</button>
            <button type="button" className={`btn ${onUsar ? "btn-secondary" : "btn-primary"}`} disabled={bajando} onClick={descargar}>
              <Icon name="download" size={18} /> {bajando ? "Preparando el archivo…" : reel ? "Descargar el reel" : "Descargar el carrusel"}
            </button>
            {onUsar && paraUsar.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => onUsar(paraUsar)}>
                <Icon name="check" size={18} /> {reel ? "Usar el video en la publicación" : `Usar el carrusel en la publicación (${paraUsar.length})`}
              </button>
            )}
            {!onUsar && cliente && paraUsar.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => setPoniendo(true)}>
                <Icon name="send" size={18} /> {reel ? "Poner el video en una publicación…" : "Poner el carrusel en una publicación…"}
              </button>
            )}
          </div>
        )}
      </div>
      {poniendo && (
        <Suspense fallback={null}>
          <PonerEnPublicacion
            cliente={cliente} carpetaId={carpeta.id} tipo={reel ? "video" : "carrusel"}
            descripcion={reel ? "el video de este reel" : `este carrusel (${paraUsar.length} lámina${paraUsar.length === 1 ? "" : "s"}, en su orden)`}
            onCerrar={() => setPoniendo(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
