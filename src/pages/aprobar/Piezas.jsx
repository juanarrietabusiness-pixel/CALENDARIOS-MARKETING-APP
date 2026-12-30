// Cómo se ve una pieza en la página del cliente: su etiqueta, su imagen o su video. Lo comparten el feed, las historias,
// el visor y el mes. Un video NO se baja hasta tocarlo (antes se abrían los 70 del mes a la vez y el teléfono se trababa):
// se pinta su portada con el botón de reproducir.
import { useEffect, useRef, useState } from "react";
import { FORMATS, FORMAT_ICONS } from "../../constants";
import Icon from "../../components/Icon";
import { mediosDe } from "../../lib/publicacion";
import { srcPublico, vistaDeMedio } from "./comun";

/** POST, REEL, CARRUSEL, HISTORIA…: del mismo color y con el mismo nombre que en el calendario de la agencia. */
export function Etiqueta({ formato }) {
  const f = FORMATS[formato] || FORMATS.post;
  return (
    <span className="aprobar-etiqueta" style={{ background: f.color }}>
      <Icon name={FORMAT_ICONS[formato] || "formatPost"} size={14} /> {f.label}
    </span>
  );
}

/** Una imagen que, si no se puede cargar (un video que aún no tiene su cuadro), deja su icono y no un hueco roto. */
export function Foto({ src, alt = "", icono = "image", ansiosa = false }) {
  const [falla, setFalla] = useState(null);
  if (!src || falla === src) return <span className="aprobar-foto-falta"><Icon name={icono} size={26} /></span>;
  return <img src={src} alt={alt} loading={ansiosa ? "eager" : "lazy"} decoding="async" onError={() => setFalla(src)} />;
}

/** La miniatura de una publicación (su primer medio), o su icono si aún no hay pieza. */
export function Mini({ post, token }) {
  const m = mediosDe(post)[0];
  return <Foto src={m ? vistaDeMedio(post, m, token, { mini: true }) : null} icono={m?.tipo === "video" ? "play" : FORMAT_ICONS[post.format] || "formatPost"} />;
}

function Video({ post, medio, token, auto = false }) {
  const [abierto, setAbierto] = useState(auto);
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!abierto || !v) return undefined;
    // Suena uno a la vez: al empezar éste, los demás se paran.
    const solo = () => document.querySelectorAll("video").forEach((o) => { if (o !== v) o.pause(); });
    v.addEventListener("play", solo);
    // Algunos teléfonos no dejan empezar solos: queda su portada con los controles.
    v.play?.()?.catch?.(() => {});
    return () => v.removeEventListener("play", solo);
  }, [abierto]);
  const portada = vistaDeMedio(post, medio, token);
  if (abierto) return <video ref={ref} src={srcPublico(medio.src, token)} poster={portada} controls playsInline preload="auto" />;
  return (
    <button type="button" className="aprobar-video" onClick={() => setAbierto(true)} aria-label={`Ver el video${post.title ? `: ${post.title}` : ""}`}>
      <Foto src={portada} icono="video" />
      <span className="aprobar-play" aria-hidden="true"><Icon name="play" size={30} /></span>
    </button>
  );
}

/** La pieza entera: una imagen, un video o un carrusel que se desliza. `auto`: el video empieza solo (en el visor). */
export function Medios({ post, token, auto = false }) {
  const medios = mediosDe(post);
  const pista = useRef(null);
  const [actual, setActual] = useState(0);
  if (!medios.length) {
    return (
      <div className="aprobar-sin-medio">
        <Icon name={FORMAT_ICONS[post.format] || "image"} size={32} />
        <span>La imagen o el video llegan pronto</span>
      </div>
    );
  }
  const ir = (i) => {
    const n = Math.max(0, Math.min(medios.length - 1, i));
    pista.current?.scrollTo({ left: n * pista.current.clientWidth, behavior: "smooth" });
    setActual(n);
  };
  const vertical = post.format === "reel" || post.format === "historia";
  // Con la medida de la pieza, su hueco es de su forma y no quedan franjas. Lo vertical va siempre a 9:16.
  const m0 = medios[0];
  const forma = !vertical && m0.ancho && m0.alto ? { aspectRatio: String(Math.max(0.56, Math.min(1.91, m0.ancho / m0.alto))) } : undefined;
  return (
    <div className="aprobar-medios" data-vertical={vertical || undefined}>
      <div
        ref={pista}
        className="aprobar-medios-pista"
        onScroll={(e) => setActual(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        role={medios.length > 1 ? "group" : undefined}
        aria-roledescription={medios.length > 1 ? "carrusel" : undefined}
        aria-label={medios.length > 1 ? `${medios.length} imágenes o videos` : undefined}
      >
        {medios.map((m, i) => (
          <div key={`${m.src}-${i}`} className="aprobar-medio" style={forma}>
            <span className="aprobar-medio-fondo" aria-hidden="true"><Foto src={vistaDeMedio(post, m, token, { mini: true })} icono="image" /></span>
            {m.tipo === "video"
              ? <Video post={post} medio={m} token={token} auto={auto && i === 0} />
              : <Foto src={vistaDeMedio(post, m, token)} alt={i === 0 ? (post.title || "Imagen de la publicación") : `Imagen ${i + 1}`} ansiosa={auto} />}
          </div>
        ))}
      </div>
      {medios.length > 1 && (
        <>
          <button type="button" className="aprobar-medios-flecha" data-lado="izq" onClick={() => ir(actual - 1)} disabled={actual === 0} aria-label="Imagen anterior">
            <Icon name="chevronLeft" size={18} />
          </button>
          <button type="button" className="aprobar-medios-flecha" data-lado="der" onClick={() => ir(actual + 1)} disabled={actual === medios.length - 1} aria-label="Imagen siguiente">
            <Icon name="chevronRight" size={18} />
          </button>
          <span className="aprobar-medios-cuenta" aria-hidden="true">{actual + 1}/{medios.length}</span>
        </>
      )}
    </div>
  );
}

export function Texto({ texto, limite = 220 }) {
  const [abierto, setAbierto] = useState(false);
  if (!texto) return null;
  const largo = texto.length > limite;
  return (
    <p className="aprobar-texto">
      {largo && !abierto ? `${texto.slice(0, limite).trimEnd()}… ` : texto}
      {largo && (
        <button type="button" className="aprobar-ver-mas" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
          {abierto ? " ver menos" : "ver más"}
        </button>
      )}
    </p>
  );
}

export function AvisoDeIdea() {
  return (
    <p className="aprobar-tipo">
      <Icon name="bulb" size={16} />
      <span><strong>Idea para aprobar.</strong> Apruebas el concepto; la pieza final te la mandamos después.</span>
    </p>
  );
}
