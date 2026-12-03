import { useId, useState } from "react";
import Icon from "./Icon";
import { Pieza } from "./EstudioVisor";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { textoDeGrupo, estaUsado, cuentaDeVersiones, insigniaDeUso } from "../lib/estudio";
import "./VisorGrupo.css";

/**
 * Un PROYECTO de la galería (una carpeta de tipo «proyecto»): los videos de una canción o una campaña, cada uno con sus
 * versiones apiladas y su portada dentro; sus reels y carruseles (cada uno su tarjeta); y las imágenes que no son la
 * portada de ningún video. Tocar un video lo abre en el visor de siempre, con sus versiones (ahí se marca la final).
 *
 *   grupo        { carpeta, piezas, portada, contenido } (lib/estudio.js, `agruparGaleria` y `contenidoDeProyecto`)
 *   onAbrir      (tarjeta) => void: una pieza, con sus versiones
 *   onAbrirGrupo ({ carpeta, piezas, portada }) => void: un reel o un carrusel del proyecto
 *   onSacar      (carpetaId) => Promise: saca un reel o un carrusel del proyecto (vuelve suelto a la galería)
 *   onQuitar     () => Promise: quita el proyecto; lo de dentro vuelve suelto (nada se borra)
 *   onSueltas    () => void: la galería filtrada por el proyecto
 */
export default function VisorProyecto({ grupo, onCerrar, onAbrir, onAbrirGrupo, onSacar = null, onQuitar = null, onSueltas }) {
  const ids = useId();
  const ref = useDialogA11y(onCerrar);
  const { carpeta, contenido } = grupo;
  const { videos = [], imagenes = [], grupos = [], final = null } = contenido ?? {};
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (fn) => {
    setOcupado(true);
    setError("");
    try { await fn(); } catch (e) { setError(e.message); setOcupado(false); }
  };

  const tarjeta = (x, etiqueta) => {
    const { versiones, portadas } = cuentaDeVersiones(x);
    const nota = [versiones > 1 ? `${versiones} versiones` : "", portadas ? (portadas === 1 ? "con portada" : `${portadas} portadas`) : ""].filter(Boolean).join(" · ");
    return (
      <li key={x.id}>
        <button type="button" className="visor-grupo-pieza" aria-label={`Abrir ${etiqueta}${x.id === final?.id ? " (la final del proyecto)" : ""}${nota ? `: ${nota}` : ""}`} onClick={() => onAbrir(x)}>
          <Pieza archivo={x} />
          {x.id === final?.id && <span className="visor-grupo-num"><Icon name="star" size={12} /></span>}
          {estaUsado(x) && <span className="visor-grupo-usada">{insigniaDeUso(x)}</span>}
        </button>
        <span className="visor-proyecto-pie">{nota || (x.ajustes?.titulo || x.prompt || "").slice(0, 60)}</span>
      </li>
    );
  };

  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div ref={ref} className="dialog visor-grupo visor-proyecto" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`}>
        <div className="visor-grupo-cabecera">
          <div>
            <h3 id={`${ids}-t`}>{carpeta.nombre}</h3>
            <p className="hint" style={{ margin: 0 }}>{textoDeGrupo(carpeta, grupo.piezas)}{grupos.length ? ` · ${grupos.length} reel${grupos.length === 1 ? "" : "s"} o carrusel${grupos.length === 1 ? "" : "es"}` : ""}</p>
          </div>
          <button type="button" className="btn-icon" aria-label="Cerrar" onClick={onCerrar}><Icon name="close" size={18} /></button>
        </div>

        {final && (
          <p className="hint" style={{ margin: 0 }}>
            <Icon name="star" size={14} /> La estrella es la FINAL del proyecto (la que enseña su tarjeta). Para cambiarla, abre el video y marca la versión que vale.
          </p>
        )}

        {videos.length > 0 && (
          <section aria-labelledby={`${ids}-v`}>
            <h4 id={`${ids}-v`} className="visor-proyecto-titulo">Videos · {videos.length}</h4>
            <ul className="visor-grupo-piezas visor-grupo-reel">{videos.map((v, i) => tarjeta(v, `el video ${i + 1}`))}</ul>
          </section>
        )}

        {grupos.length > 0 && (
          <section aria-labelledby={`${ids}-g`}>
            <h4 id={`${ids}-g`} className="visor-proyecto-titulo">Reels y carruseles · {grupos.length}</h4>
            <ul className="visor-grupo-piezas visor-grupo-reel">
              {grupos.map((g) => (
                <li key={g.carpeta.id}>
                  <button type="button" className="visor-grupo-pieza" aria-label={`Abrir ${textoDeGrupo(g.carpeta, g.piezas)}: ${g.carpeta.nombre}`} onClick={() => onAbrirGrupo(g)}>
                    <Pieza archivo={g.portada} />
                    {g.portada?.id === final?.id && <span className="visor-grupo-num"><Icon name="star" size={12} /></span>}
                    {g.piezas.some(estaUsado) && <span className="visor-grupo-usada">{insigniaDeUso({ grupo: g })}</span>}
                  </button>
                  <span className="visor-proyecto-pie">{g.carpeta.nombre.replace(/^Video:\s*/, "")}</span>
                  {onSacar && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => hacer(() => onSacar(g.carpeta.id))}>
                      Sacar del proyecto
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {imagenes.length > 0 && (
          <section aria-labelledby={`${ids}-i`}>
            <h4 id={`${ids}-i`} className="visor-proyecto-titulo">Imágenes · {imagenes.length}</h4>
            <ul className="visor-grupo-piezas">{imagenes.map((a, i) => tarjeta(a, `la imagen ${i + 1}`))}</ul>
          </section>
        )}

        {error && <p role="alert" className="cerebro-error">{error}</p>}
        {confirmando ? (
          <div className="visor-grupo-confirmar" role="group" aria-labelledby={`${ids}-c`}>
            <p id={`${ids}-c`} style={{ margin: 0 }}>
              <strong>¿Quitar el proyecto «{carpeta.nombre}»?</strong> No se borra nada: sus videos, imágenes y reels vuelven a la galería sueltos.
            </p>
            <div className="visor-grupo-pie">
              <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => setConfirmando(false)}>Cancelar</button>
              <button type="button" className="btn btn-secondary" disabled={ocupado} onClick={() => hacer(onQuitar)}>Sí, quitar el proyecto</button>
            </div>
          </div>
        ) : (
          <div className="visor-grupo-pie">
            {onQuitar && <button type="button" className="btn btn-ghost" onClick={() => setConfirmando(true)}>Quitar el proyecto</button>}
            <button type="button" className="btn btn-ghost" onClick={onSueltas}><Icon name="folder" size={16} /> Ver sueltas</button>
            <button type="button" className="btn btn-primary" onClick={onCerrar}>Listo</button>
          </div>
        )}
      </div>
    </div>
  );
}
