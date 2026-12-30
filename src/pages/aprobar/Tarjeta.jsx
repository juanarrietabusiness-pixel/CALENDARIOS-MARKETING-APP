// Una publicación del feed, como se verá, con lo que el cliente necesita para responder.
import { useEffect, useId, useRef, useState } from "react";
import Icon from "../../components/Icon";
import { mediosDe, textoPara, primerComentario, historiasDe } from "../../lib/publicacion";
import { Etiqueta, Medios, Texto, Foto, AvisoDeIdea } from "./Piezas";
import PedirCambio from "./PedirCambio";
import { ETIQUETA_ESTADO, ICONO_ESTADO, fechaLarga, hora12, vistaDeMedio } from "./comun";

export default function Tarjeta({
  post, token, usuario, logo, estado, comentarios, permiteEditar, enfocar, onEnfocado, onAprobar, onCambio, onComentar, onSugerir,
}) {
  const ids = useId();
  const ref = useRef(null);
  const [abierto, setAbierto] = useState(null); // "cambio" | "comentario" | "texto"
  const [comentario, setComentario] = useState("");
  const [borrador, setBorrador] = useState("");
  const comentario1 = primerComentario(post);
  const cerrar = () => setAbierto(null);

  useEffect(() => {
    if (!enfocar) return;
    ref.current?.scrollIntoView({ block: "start" });
    ref.current?.focus({ preventScroll: true });
    onEnfocado?.();
  }, [enfocar, onEnfocado]);

  return (
    <article ref={ref} tabIndex={-1} className="aprobar-post" data-estado={estado} aria-labelledby={`${ids}-t`}>
      <header className="aprobar-post-cabecera">
        <span className="aprobar-avatar">{logo ? <img src={logo} alt="" /> : <Icon name="building" size={16} />}</span>
        <span className="aprobar-post-quien">
          <strong id={`${ids}-t`}>{fechaLarga(post._fecha)}</strong>
          <span>{post.publishTime ? `${hora12(post.publishTime)} · ` : ""}@{usuario}</span>
        </span>
        <Etiqueta formato={post.format} />
      </header>

      {post.aprobacion === "idea" && <AvisoDeIdea />}

      <Medios post={post} token={token} />

      {post.historiaTambien && historiasDe(post).length > 0 && (
        <div className="aprobar-historias">
          <p><Icon name="formatHistoria" size={14} /> También sale en historias:</p>
          <ul aria-label="Historias que acompañan a esta publicación">
            {historiasDe(post).map((h, i) => (
              <li key={`${h.src}-${i}`}><Foto src={vistaDeMedio(null, h, token, { mini: true })} alt={`Historia ${i + 1}`} icono={h.tipo === "video" ? "play" : "image"} /></li>
            ))}
          </ul>
        </div>
      )}

      <div className="aprobar-post-cuerpo">
        {estado === "actualizada" && post.anterior && (
          <div className="aprobar-cambio">
            <p className="aprobar-cambio-titulo"><Icon name="refresh" size={14} /> La agencia hizo los cambios que pediste</p>
            {post.anterior.descripcion && post.anterior.descripcion !== post.descripcion && (
              <p className="aprobar-cambio-antes"><span>Antes:</span> <del>{post.anterior.descripcion}</del></p>
            )}
            {post.anterior.publishTime && post.anterior.publishTime !== post.publishTime && (
              <p className="aprobar-cambio-antes"><span>Hora antes:</span> <del>{hora12(post.anterior.publishTime)}</del></p>
            )}
          </div>
        )}

        {abierto === "texto" ? (
          <div className="aprobar-editar">
            <label htmlFor={`${ids}-edit`} className="label">Tu versión del texto</label>
            <textarea id={`${ids}-edit`} className="textarea" value={borrador} onChange={(e) => setBorrador(e.target.value)} />
            <div className="aprobar-fila">
              <button type="button" className="btn aprobar-btn-marca" onClick={async () => { if (await onSugerir(post.id, "descripcion", borrador)) cerrar(); }}>Guardar texto</button>
              <button type="button" className="btn btn-secondary" onClick={cerrar}>Cancelar</button>
            </div>
          </div>
        ) : <Texto texto={textoPara(post, "instagram")} />}

        {comentario1 && <p className="aprobar-comentario1"><span>Primer comentario:</span> {comentario1}</p>}

        {post.guion && post.format !== "post" && (
          <details className="aprobar-guion" open={post.aprobacion === "idea"}>
            <summary>Ver el guion</summary>
            <p>{post.guion}</p>
          </details>
        )}

        {/* Sin contenido todavía: lo que irá escrito sobre la pieza ayuda a imaginarla. */}
        {!mediosDe(post).length && String(post.textoPieza ?? "").trim() && (
          <div className="aprobar-pieza">
            <span>Texto en la pieza</span>
            <p>{post.textoPieza}</p>
          </div>
        )}

        {/* Mientras no hay contenido, el ejemplo de lo que va (un video, una imagen, una carpeta). */}
        {!mediosDe(post).length && /^https?:\/\//i.test(String(post.referenceLink ?? "")) && (
          <p className="aprobar-referencia">
            <a href={post.referenceLink} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={14} /> Ver la referencia de cómo quedará
            </a>
          </p>
        )}

        {comentarios.length > 0 && (
          <ul className="aprobar-hilo" aria-label="Conversación con la agencia">
            {comentarios.map((c) => (
              <li key={c.id} data-autor={c.autor}>
                <strong>{c.autor === "agencia" ? `${c.nombre} · agencia` : c.nombre}</strong>
                <span>{c.texto}</span>
              </li>
            ))}
          </ul>
        )}

        {ICONO_ESTADO[estado] && (
          <p className="aprobar-respuesta" data-estado={estado}><Icon name={ICONO_ESTADO[estado]} size={16} /> {ETIQUETA_ESTADO[estado]}</p>
        )}

        {abierto === "cambio" ? (
          <PedirCambio
            onCancelar={cerrar}
            onEnviar={(motivo) => onCambio(post, motivo, cerrar)}
            onAprobar={(motivo) => onAprobar(post, motivo, cerrar)}
          />
        ) : abierto === "comentario" ? (
          <form className="aprobar-pedir" onSubmit={(e) => { e.preventDefault(); if (comentario.trim()) onComentar(post, comentario.trim(), () => { setComentario(""); cerrar(); }); }}>
            <label htmlFor={`${ids}-com`} className="label">Tu comentario (no cambia tu respuesta)</label>
            <textarea id={`${ids}-com`} className="textarea" value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Una pregunta, una idea…" />
            <div className="aprobar-fila">
              <button type="submit" className="btn aprobar-btn-marca" disabled={!comentario.trim()}>Enviar comentario</button>
              <button type="button" className="btn btn-secondary" onClick={cerrar}>Cancelar</button>
            </div>
          </form>
        ) : (
          <div className="aprobar-acciones">
            {estado !== "aprobada" && (
              <button type="button" className="btn aprobar-btn-ok" onClick={() => onAprobar(post, "")}>
                <Icon name="thumbsUp" size={18} /> {post.aprobacion === "idea" ? "Me gusta la idea" : "Me gusta, aprobar"}
              </button>
            )}
            <button type="button" className="btn aprobar-btn-cambios" onClick={() => setAbierto("cambio")}>
              <Icon name="pencil" size={18} /> {estado === "cambios" ? "Pedir otro cambio" : "Pedir un cambio"}
            </button>
            <div className="aprobar-acciones-otras">
              {onComentar && <button type="button" className="btn btn-ghost" onClick={() => setAbierto("comentario")}><Icon name="message" size={16} /> Comentar</button>}
              {permiteEditar && (
                <button type="button" className="btn btn-ghost" onClick={() => { setBorrador(post.descripcion || ""); setAbierto("texto"); }}>Editar el texto</button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
