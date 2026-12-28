// ============================================================
// Las piezas del panel de una publicación que existen para PUBLICAR
//
// El panel servía para presentar: una sola imagen, sin video, sin
// hashtags editables, sin límites y sin decir dónde se publica. Para
// programar y publicar desde aquí hace falta todo eso, y cada pieza vive
// en este fichero:
//
//   · EditorMedios: varias imágenes y videos, ordenables (carrusel,
//     reel, historia), desde el equipo, desde Drive o creados con IA
//     (el Estudio del cliente, en un diálogo; una imagen también se anima).
//   · CamposRedes: hashtags con su contador, primer comentario y el
//     texto propio de Facebook.
//   · ConversacionCliente: el hilo con el cliente de esa publicación.
//
// Las reglas (límites, qué se publica) no viven aquí: son las de
// `lib/publicacion.js`, las mismas que aplica el servidor al publicar.
// ============================================================

import { segun, esteCliente } from "../../lib/sesionActual";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import Icon from "../Icon";
import BancoSelector from "../BancoSelector";
import { subirImagenPublicacion, getContentBankUrl, medioDeDrive, loadComentarios, comentarComoAgencia } from "../../lib/db";
import { mediosDe, textoPara, contarHashtags, LIMITES } from "../../lib/publicacion";
import { medirImagen, ventanaCuadricula, encuadrarParaCuadricula } from "../../lib/medios";

const PortadaClic = lazy(() => import("./PortadaClic"));
// «De la galería» de la portada: el selector del Estudio en su modo de UNA imagen (lazy, como en la pestaña Pieza).
const GaleriaSelector = lazy(() => import("../GaleriaSelector"));

const esVideoArchivo = (f) => f?.type?.startsWith("video/");

// ------------------------------------------------------------
// Medios
// ------------------------------------------------------------

/**
 * @param botones        si viene (aunque sea null), sustituye a la fila de botones de siempre: la pestaña Pieza del panel
 *                       pone los suyos («Diseñar con el director», «Subir archivo», «De la galería» y «Más formas»).
 * @param abrirBancoRef  un ref donde se deja la función que abre «De Drive» / «Del banco» (para un botón de fuera).
 */
export function EditorMedios({ archivosIniciales = null, post, clientId, client = null, driveFolder, onChange, onError, entradaRef = null, onPortada = null, onCrearConIA = null, onCrearCarrusel = null, onCrearReel = null, onVideoProducto = null, onVideoAnimado = null, onDeLaGaleria = null, onOtraVersion = null, onRecrear = null, onCrearAqui = null, onCorregir = null, onVerEnEstudio = null, versionando = null, botones = undefined, abrirBancoRef = null, debajo = null }) {
  const ids = useId();
  const [eligiendoPortada, setEligiendoPortada] = useState(null);
  const propia = useRef(null);
  const entrada = entradaRef ?? propia;
  const [subiendo, setSubiendo] = useState("");
  // Lo que lleva subido el archivo de ahora (0–1), o null si no hay barra que enseñar.
  const [progreso, setProgreso] = useState(null);
  const [escogiendo, setEscogiendo] = useState(false);
  const [encima, setEncima] = useState(false);
  const arrastrado = useRef(null);
  const medios = mediosDe(post);
  const maximo = LIMITES.instagram.carruselMax;

  const poner = (lista) => onChange(lista.slice(0, maximo));
  // «De Drive» desde un botón de fuera (la pestaña Pieza lo tiene en «Más formas»).
  useEffect(() => {
    if (!abrirBancoRef) return undefined;
    abrirBancoRef.current = () => setEscogiendo(true);
    return () => { abrirBancoRef.current = null; };
  }, [abrirBancoRef]);

  // Las imágenes que ya estaban en la publicación sin medir (traídas de
  // Drive antes de que se midieran): se miden una vez al abrir, para que
  // salga el aviso de «no cabe» y la opción de pasarla a 4:5.
  const medidas = useRef(new Set());
  const montado = useRef(true);
  // El último valor de la publicación y de onChange: la medida llega tarde y
  // tiene que aplicarse sobre lo que haya ENTONCES, no sobre lo de antes.
  const ultimo = useRef({ post, onChange });
  ultimo.current = { post, onChange };
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  useEffect(() => {
    const sinMedir = medios.filter((m) => m.tipo !== "video" && !(m.ancho && m.alto) && !medidas.current.has(m.src));
    if (!sinMedir.length) return;
    for (const m of sinMedir) medidas.current.add(m.src);
    (async () => {
      const halladas = new Map();
      for (const m of sinMedir) {
        const md = await medirImagen(m.src);
        if (md) halladas.set(m.src, md);
      }
      if (!montado.current || !halladas.size) return;
      const { post: ahora, onChange: cambiar } = ultimo.current;
      cambiar(mediosDe(ahora).map((m) => (halladas.has(m.src) && !(m.ancho && m.alto) ? { ...m, ...halladas.get(m.src) } : m)));
    })();
  });

  const subir = async (archivos) => {
    const lista = [...archivos].slice(0, maximo - medios.length);
    let nuevos = [...medios];
    for (const f of lista) {
      const mb = f.size / (1024 * 1024);
      const total = mb >= 1 ? ` de ${mb.toLocaleString("es", { maximumFractionDigits: 1 })} MB` : "";
      setSubiendo(`Subiendo «${f.name}»${total}…`);
      setProgreso(0);
      let ultimo = -1;
      try {
        const src = await subirImagenPublicacion(clientId, f, {
          alProgreso: (bytes) => {
            const p = Math.min(1, bytes / (f.size || 1));
            setProgreso(p);
            // El texto (que lee el lector de pantalla) sólo cada 10 %: con cada evento hablaría sin parar.
            const decena = Math.floor(p * 10);
            if (decena !== ultimo) { ultimo = decena; setSubiendo(`Subiendo «${f.name}»${total}: ${decena * 10} %`); }
          },
        });
        // Las medidas, para avisar YA si Instagram no aceptará la
        // proporción, y no a la hora de publicar.
        let medidas = {};
        if (!esVideoArchivo(f)) {
          try {
            const b = await createImageBitmap(f);
            medidas = { ancho: b.width, alto: b.height };
            b.close?.();
          } catch { /* sin medidas: se toman al programar */ }
        }
        nuevos = [...nuevos, { src, tipo: esVideoArchivo(f) ? "video" : "imagen", nombre: f.name, ...medidas }];
        poner(nuevos);
      } catch (e) {
        onError?.(`No se pudo subir «${f.name}»: ${e.message}`);
      }
    }
    setSubiendo("");
    setProgreso(null);
  };

  const desdeSelector = async (items) => {
    setEscogiendo(false);
    let nuevos = [...medios];
    for (const it of items) {
      try {
        let medio;
        if (it.fuente === "drive") {
          setSubiendo(`Trayendo «${it.nombre}» de Drive…`);
          medio = await medioDeDrive(clientId, it.fileId);
        } else {
          medio = { src: getContentBankUrl(it.clave), tipo: it.tipo, nombre: it.nombre };
        }
        // Medida igual que lo subido desde el PC: sin ancho y alto no sale el
        // aviso de «no cabe en el feed» ni la opción de regenerarla a 4:5.
        if (medio.tipo !== "video" && !(medio.ancho && medio.alto)) {
          const medidas = await medirImagen(medio.src);
          if (medidas) medio = { ...medio, ...medidas };
        }
        nuevos = [...nuevos, medio];
        poner(nuevos);
      } catch (e) {
        onError?.(`No se pudo traer «${it.nombre}»: ${e.message}`);
      }
    }
    setSubiendo("");
  };

  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= medios.length) return;
    const lista = [...medios];
    [lista[i], lista[j]] = [lista[j], lista[i]];
    poner(lista);
  };

  // Reordenar arrastrando: se saca de su sitio y se mete delante del que
  // recibe. Las flechas siguen ahí: con teclado o lector de pantalla no
  // se arrastra.
  const soltarEn = (j) => {
    const i = arrastrado.current;
    arrastrado.current = null;
    if (i === null || i === j) return;
    const lista = [...medios];
    const [m] = lista.splice(i, 1);
    lista.splice(j, 0, m);
    poner(lista);
  };

  // Pegar con Ctrl+V una imagen copiada (una captura, una imagen de la
  // web). Sólo si lo pegado trae archivos: pegar texto en un campo sigue
  // siendo pegar texto.
  useEffect(() => {
    const alPegar = (e) => {
      const archivos = [...(e.clipboardData?.files ?? [])].filter((f) => /^(image|video)\//.test(f.type));
      if (!archivos.length || subiendo) return;
      e.preventDefault();
      void subir(archivos);
    };
    window.addEventListener("paste", alPegar);
    return () => window.removeEventListener("paste", alPegar);
  });

  const alSoltarArchivos = (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    setEncima(false);
    const archivos = [...e.dataTransfer.files].filter((f) => /^(image|video)\//.test(f.type));
    if (archivos.length) void subir(archivos);
  };

  // Lo que ya se escogió antes de abrir (la cámara o la galería del teléfono, desde «＋ Crear»): se sube al montar.
  const yaIniciales = useRef(false);
  useEffect(() => {
    if (yaIniciales.current || !archivosIniciales?.length) return;
    yaIniciales.current = true;
    void subir(archivosIniciales);
    // Sólo al montar: `subir` cambia en cada pintado y aquí se quiere una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="field editor-medios-zona"
      data-encima={encima || undefined}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types ?? [])].includes("Files")) { e.preventDefault(); setEncima(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEncima(false); }}
      onDrop={alSoltarArchivos}
    >
      <span className="label" id={`${ids}-t`}>
        Imágenes y videos <span className="editor-medios-cuenta">{medios.length}/{maximo}</span>
      </span>
      {medios.length > 0 && (
        <ol className="editor-medios" aria-labelledby={`${ids}-t`}>
          {medios.map((m, i) => (
            <li
              key={`${m.src}-${i}`}
              draggable
              onDragStart={(e) => { arrastrado.current = i; e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { if (arrastrado.current !== null) e.preventDefault(); }}
              onDrop={(e) => { if (arrastrado.current !== null) { e.preventDefault(); e.stopPropagation(); soltarEn(i); } }}
            >
              <div className="editor-medios-vista">
                {m.tipo === "video"
                  ? (post.portada && i === 0
                    ? <img src={post.portada} alt="" />
                    : <video src={m.src} muted playsInline preload="metadata" aria-hidden="true" onLoadedMetadata={(e) => { e.currentTarget.currentTime = 0.1; }} />)
                  : <img src={m.src} alt="" />}
                {medios.length > 1 && <span className="editor-medios-orden" aria-hidden="true">{i + 1}</span>}
                {m.tipo === "video" && <span className="editor-medios-tipo" aria-hidden="true"><Icon name="play" size={12} /></span>}
                {/* Borrar a la vista y a tamaño de dedo: el de antes era un
                    icono gris de 14 px entre las flechas y casi no se veía. */}
                <button type="button" className="editor-medios-quitar" onClick={() => poner(medios.filter((_, j) => j !== i))} aria-label={`Quitar el elemento ${i + 1}`} title="Quitar">
                  <Icon name="trash" size={15} />
                </button>
              </div>
              <div className="editor-medios-acciones">
                {medios.length > 1 && (
                  <>
                    <button type="button" className="btn-icon" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Mover el elemento ${i + 1} antes`}>
                      <Icon name="chevronLeft" size={14} />
                    </button>
                    <button type="button" className="btn-icon" onClick={() => mover(i, 1)} disabled={i === medios.length - 1} aria-label={`Mover el elemento ${i + 1} después`}>
                      <Icon name="chevronRight" size={14} />
                    </button>
                  </>
                )}
                {/* «Otra versión», «Corregir esta» y «Recrear con mi marca» se hacen AQUÍ, por el director y el servidor, y
                    ocupan su sitio (seccionPublicar); «Ver en el Estudio» abre la pieza con sus versiones. Sin quien lo
                    haga (en el diálogo «Subir»), el compositor de siempre. «Animar» se quitó: la agencia no lo usaba. */}
                {m.tipo === "imagen" && (onOtraVersion || onCrearConIA) && (
                  <button type="button" className="btn btn-sm editor-medios-version"
                    disabled={Boolean(versionando)} aria-busy={versionando === m.src || undefined}
                    onClick={() => (onOtraVersion ? onOtraVersion(m) : onCrearConIA({ tipo: "imagen", version: m }))}
                    title="Otra versión: la misma información con otra composición; vuelve a este mismo sitio">
                    <Icon name="sparkles" size={14} /> {versionando === m.src ? "Creando…" : "Otra versión"}
                  </button>
                )}
                {/* La MISMA imagen con sólo lo que se pide: su campo se abre justo debajo (seccionPublicar). */}
                {m.tipo === "imagen" && onCorregir && (
                  <button type="button" className="editor-medios-portada-btn" disabled={Boolean(versionando)} onClick={() => onCorregir(m)}
                    title="Corregir: edita esta misma imagen con lo que escribas; el resto se conserva y vuelve a este sitio">
                    <Icon name="pencil" size={13} /> Corregir
                  </button>
                )}
                {/* Una referencia subida al post (un anuncio que funciona, un video de IA): rehecha con la marca, aquí. */}
                {onRecrear && (
                  <button type="button" className="editor-medios-portada-btn" disabled={Boolean(versionando)} onClick={() => onRecrear(m)}
                    title={`Para una pieza de OTRA cuenta subida aquí: el director toma su idea y la rehace con el producto, el texto y la marca de ${esteCliente()}, sin copiarla. Sale en su sitio.`}>
                    <Icon name="wand" size={13} /> Recrear con mi marca
                  </button>
                )}
                {m.tipo === "imagen" && onVerEnEstudio && (
                  <button type="button" className="editor-medios-portada-btn" disabled={Boolean(versionando)} onClick={() => onVerEnEstudio(m)}
                    title="Abrir esta pieza en el Estudio, con sus versiones; la que escojas vuelve a este sitio">
                    <Icon name="imageAi" size={13} /> Ver en el Estudio
                  </button>
                )}
                {m.tipo === "video" && i === 0 && onPortada && (
                  <button
                    type="button"
                    className="editor-medios-portada-btn"
                    aria-expanded={eligiendoPortada === i}
                    aria-controls={`${ids}-portada`}
                    onClick={() => setEligiendoPortada(eligiendoPortada === i ? null : i)}
                  >
                    <Icon name="image" size={13} /> Portada
                  </button>
                )}
              </div>
            </li>
          ))}
          {medios.length < maximo && (
            <li className="editor-medios-mas">
              <button type="button" onClick={() => entrada.current?.click()} disabled={!!subiendo} aria-label="Añadir imágenes o videos">
                <Icon name="plus" size={22} />
                <span>Añadir</span>
              </button>
            </li>
          )}
        </ol>
      )}
      {/* Lo que se abre junto a las imágenes (la pestaña Pieza: «Corregir» con su campo, en su sitio). */}
      {debajo}
      {eligiendoPortada !== null && medios[eligiendoPortada]?.tipo === "video" && (
        <PortadaVideo
          id={`${ids}-portada`}
          video={medios[eligiendoPortada]}
          post={post}
          clientId={clientId}
          client={client}
          onPortada={onPortada}
          onError={onError}
          onCerrar={() => setEligiendoPortada(null)}
        />
      )}
      <input
        ref={entrada}
        type="file"
        multiple
        accept="image/*,video/*"
        className="sr-only"
        aria-label="Imágenes o videos para la publicación"
        // Copiar ANTES de vaciar: `files` es la misma lista que se vacía al
        // resetear el campo, y la subida no llegaba a salir.
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) void subir(fs); }}
      />
      {botones !== undefined ? botones : <div className="editor-medios-botones">
        {/* Con archivos ya puestos, subir más es la ficha «Añadir» de la rejilla. */}
        {!medios.length && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => entrada.current?.click()} disabled={!!subiendo}>
            <Icon name="upload" size={16} /> Subir imagen o video
          </button>
        )}
        {clientId && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEscogiendo(true)} disabled={!!subiendo || medios.length >= maximo}>
            <Icon name="folder" size={16} /> {driveFolder ? "De Drive" : "Del banco"}
          </button>
        )}
        {/* Lo ya hecho en el Estudio: imágenes sueltas o un carrusel entero, en su orden. */}
        {clientId && onDeLaGaleria && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onDeLaGaleria} disabled={!!subiendo}>
            <Icon name="image" size={16} /> De la galería
          </button>
        )}
        {/* La imagen del post hecha aquí mismo, sin abrir el Estudio; «Crear con IA» sigue para revisarla antes. */}
        {onCrearAqui && (
          <button type="button" className="btn btn-sm btn-primary" onClick={onCrearAqui} disabled={!!subiendo || Boolean(versionando)} aria-busy={versionando === "nueva" || undefined}
            title="Con su idea, su texto, el kit y el modelo del cliente. Sale en la publicación y en la galería.">
            <Icon name="sparkles" size={16} /> {versionando === "nueva" ? "Diseñando…" : "Diseñar con el director"}
          </button>
        )}
        {clientId && onCrearConIA && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCrearConIA({ tipo: "imagen" })} disabled={!!subiendo || medios.length >= maximo}>
            <Icon name="sparkles" size={16} /> Crear en el Estudio
          </button>
        )}
        {onCrearCarrusel && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCrearCarrusel} disabled={!!subiendo}>
            <Icon name="formatCarrusel" size={16} /> Crear carrusel con IA
          </button>
        )}
        {onCrearReel && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCrearReel} disabled={!!subiendo}>
            <Icon name="formatReel" size={16} /> Crear reel con IA
          </button>
        )}
        {onVideoProducto && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onVideoProducto} disabled={!!subiendo} title="10–15 s que terminan en la foto real del producto y el logo">
            <Icon name="video" size={16} /> Video del producto
          </button>
        )}
        {onVideoAnimado && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onVideoAnimado} disabled={!!subiendo} title="Escenas dibujadas con código, una locución y subtítulos: la IA escribe el guion de esta publicación">
            <Icon name="sparkles" size={16} /> Video animado
          </button>
        )}
      </div>}
      <p className="hint editor-medios-ayuda">
        {medios.length > 1 ? "Arrastra las miniaturas para cambiar el orden. " : ""}{segun("También puedes arrastrarlos aquí o pegarlos con Ctrl+V.", "")}
      </p>
      <div role="status" aria-live="polite" className={subiendo ? "hint" : "sr-only"}>{subiendo}</div>
      {subiendo && progreso !== null && (
        <progress
          max={1}
          value={progreso}
          aria-label="Lo que lleva subido"
          style={{ width: "100%", height: "var(--sp-2)", accentColor: "var(--accent)" }}
        />
      )}
      {escogiendo && (
        <BancoSelector
          clientId={clientId}
          driveFolder={driveFolder}
          tipos={["image", "video"]}
          maximo={maximo - medios.length}
          titulo={driveFolder ? "Escoger de Google Drive" : "Escoger del banco"}
          onSelect={desdeSelector}
          onClose={() => setEscogiendo(false)}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------
// La portada del video (reel)
// ------------------------------------------------------------
//
// Instagram deja poner una imagen de portada (`cover_url`) o un
// fotograma (`thumb_offset`). TikTok se publica por PostPeer, que no
// recibe portada: la elige TikTok. Aquí se escoge el fotograma con una
// barra —se guarda como imagen Y como milisegundo, para que valga en
// Instagram y en la página del cliente—, se sube una imagen aparte o se
// escoge una de la galería del Estudio (la pieza 9:16 hecha para eso).
// `onPortada(cambios, { archivo })`: con `archivo`, la de la galería, para
// apuntar su uso (la papelera del Estudio no se la lleva).

/**
 * El fotograma actual del video, en JPEG de 1080 px de ancho como mucho. Con
 * `encuadre`, lo elegido para el perfil queda en el centro (ver
 * `encuadrarParaCuadricula`).
 */
async function fotogramaDe(video, encuadre = 0) {
  const escala = Math.min(1, 1080 / (video.videoWidth || 1080));
  let lienzo = document.createElement("canvas");
  lienzo.width = Math.round((video.videoWidth || 1080) * escala);
  lienzo.height = Math.round((video.videoHeight || 1920) * escala);
  lienzo.getContext("2d").drawImage(video, 0, 0, lienzo.width, lienzo.height);
  if (encuadre) lienzo = encuadrarParaCuadricula(lienzo, encuadre);
  const blob = await new Promise((ok) => lienzo.toBlob(ok, "image/jpeg", 0.9));
  if (!blob) throw new Error("No se pudo sacar el fotograma.");
  return new File([blob], "portada.jpg", { type: "image/jpeg" });
}

export function PortadaVideo({ id, video, post, clientId, client = null, onPortada, onError, onCerrar }) {
  const ids = useId();
  const ref = useRef(null);
  const archivo = useRef(null);
  const [duracion, setDuracion] = useState(0);
  const [segundo, setSegundo] = useState(Number.isFinite(post.portadaMs) ? post.portadaMs / 1000 : 0);
  const [guardando, setGuardando] = useState("");
  // Qué parte se ve en el cuadro del perfil (-1 arriba, 0 centro, 1 abajo). Sólo
  // tiene sentido en un video vertical: en uno cuadrado la ventana 3:4 no se mueve.
  const [encuadre, setEncuadre] = useState(Number.isFinite(post.portadaEncuadre) ? post.portadaEncuadre : 0);
  const [medidas, setMedidas] = useState(null);
  const [galeria, setGaleria] = useState(false);
  const ventana = medidas ? ventanaCuadricula(medidas.ancho, medidas.alto, encuadre) : null;
  const sePuedeEncuadrar = Boolean(medidas && medidas.alto > Math.round((medidas.ancho * 4) / 3));

  const ir = (t) => {
    setSegundo(t);
    if (ref.current) ref.current.currentTime = t;
  };

  const usarFotograma = async () => {
    setGuardando("Guardando la portada…");
    try {
      const src = await subirImagenPublicacion(clientId, await fotogramaDe(ref.current, sePuedeEncuadrar ? encuadre : 0));
      onPortada({ portada: src, portadaMs: Math.round(segundo * 1000), portadaEncuadre: sePuedeEncuadrar ? encuadre : 0 });
      onCerrar();
    } catch (e) {
      onError?.(`No se pudo guardar la portada: ${e.message}`);
    }
    setGuardando("");
  };

  const subirImagen = async (f) => {
    setGuardando("Subiendo la portada…");
    try {
      onPortada({ portada: await subirImagenPublicacion(clientId, f), portadaMs: null, portadaEncuadre: 0 });
      onCerrar();
    } catch (e) {
      onError?.(`No se pudo subir la portada: ${e.message}`);
    }
    setGuardando("");
  };

  // De la galería: la imagen tal cual (sin fotograma ni encuadre). Al programar se pasa a JPEG si va a Instagram.
  const deLaGaleria = ([a]) => {
    setGaleria(false);
    if (!a?.src) return;
    onPortada({ portada: a.src, portadaMs: null, portadaEncuadre: 0 }, { archivo: a });
    onCerrar();
  };

  return (
    <div id={id} className="portada-video" role="group" aria-labelledby={`${ids}-t`}>
      <div className="portada-video-cabecera">
        <h4 id={`${ids}-t`} className="label">Portada del video</h4>
        <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar la portada"><Icon name="close" size={16} /></button>
      </div>
      <div className="portada-video-cuerpo">
        <div className="portada-video-marco">
          <video
            ref={ref}
            src={video.src}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setDuracion(v.duration || 0);
              if (v.videoWidth && v.videoHeight) setMedidas({ ancho: v.videoWidth, alto: v.videoHeight });
              v.currentTime = segundo || 0.1;
            }}
          />
          {sePuedeEncuadrar && ventana && (
            // Lo que se verá en el cuadro del perfil: la ventana 3:4 sobre el fotograma.
            <span className="portada-cuadricula" aria-hidden="true" style={{ top: `${ventana.arriba * 100}%`, height: `${ventana.alto * 100}%` }} />
          )}
        </div>
        <div className="portada-video-opciones">
          <label className="label" htmlFor={`${ids}-s`}>Elige el fotograma · {segundo.toFixed(1)} s</label>
          <input
            id={`${ids}-s`}
            type="range"
            min={0}
            max={Math.max(0.1, duracion)}
            step={0.1}
            value={segundo}
            onChange={(e) => ir(Number(e.target.value))}
            disabled={!duracion || !!guardando}
          />
          {sePuedeEncuadrar && (
            <>
              <label className="label" htmlFor={`${ids}-e`}>
                Encuadre en el perfil · {encuadre === 0 ? "centro" : encuadre < 0 ? "más arriba" : "más abajo"}
              </label>
              <input
                id={`${ids}-e`}
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={encuadre}
                onChange={(e) => setEncuadre(Number(e.target.value))}
                disabled={!!guardando}
                aria-describedby={`${ids}-e-ayuda`}
              />
              <p id={`${ids}-e-ayuda`} className="hint">
                El recuadro es lo que se verá en el cuadro del perfil. Instagram no deja elegirlo por la API: la app mueve la
                imagen dentro de la portada para que eso quede en el centro, y el hueco se rellena desenfocado (se ve sólo en la pestaña de reels).
              </p>
            </>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={usarFotograma} disabled={!duracion || !!guardando}>
            <Icon name="check" size={14} /> {guardando || "Usar este fotograma"}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => archivo.current?.click()} disabled={!!guardando}>
            <Icon name="upload" size={14} /> Subir una imagen
          </button>
          {clientId && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGaleria(true)} disabled={!!guardando}>
              <Icon name="image" size={14} /> De la galería
            </button>
          )}
          {post.portada && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onPortada({ portada: null, portadaMs: null }); onCerrar(); }} disabled={!!guardando}>
              Quitar la portada
            </button>
          )}
          <input
            ref={archivo}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Imagen de portada"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subirImagen(f); }}
          />
          <p className="hint">Instagram usa la imagen o el fotograma; en TikTok la portada la elige TikTok.</p>
        </div>
      </div>
      {galeria && (
        <Suspense fallback={null}>
          <GaleriaSelector clienteId={clientId} una onElegir={deLaGaleria} onCerrar={() => setGaleria(false)} />
        </Suspense>
      )}
      {/* Una portada creada para dar clic (lib/portadaClic.js): concepto, titular corto y la vista a 120 px. */}
      {client && (
        <Suspense fallback={null}>
          <PortadaClic client={client} post={post} onError={onError} onPortada={(c) => { onPortada(c); onCerrar(); }} />
        </Suspense>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// Una sección plegable, como los desplegables de Metricool
// ------------------------------------------------------------
//
// `<details>` de verdad: se abre con teclado y lo anuncia el lector de
// pantalla sin nada más. `resumen` va a la derecha del título (lo que ya
// está puesto), para no tener que abrir la sección para saberlo.

export function Plegable({ titulo, icono, resumen = null, abierta = false, tono = null, children }) {
  return (
    <details className="plegable" open={abierta || undefined} data-tono={tono || undefined}>
      <summary>
        {icono && <Icon name={icono} size={16} />}
        <span className="plegable-titulo">{titulo}</span>
        {resumen && <span className="plegable-resumen">{resumen}</span>}
        <Icon name="chevronDown" size={16} className="plegable-flecha" />
      </summary>
      <div className="plegable-cuerpo">{children}</div>
    </details>
  );
}

// ------------------------------------------------------------
// Hashtags, primer comentario y texto de Facebook
// ------------------------------------------------------------

function Contador({ valor, maximo, etiqueta }) {
  const pasa = valor > maximo;
  return (
    <span className="contador" data-pasa={pasa || undefined} aria-label={`${etiqueta}: ${valor} de ${maximo}`}>
      {valor}/{maximo}
    </span>
  );
}

export function ContadoresTexto({ post }) {
  const texto = textoPara(post, "instagram");
  const hashtags = contarHashtags(texto) + (post.hashtagsEnComentario ? contarHashtags(post.hashtagsFinales) : 0);
  return (
    <p className="contadores">
      Instagram: <Contador valor={texto.length} maximo={LIMITES.instagram.caracteres} etiqueta="Caracteres" /> caracteres ·{" "}
      <Contador valor={hashtags} maximo={LIMITES.instagram.hashtags} etiqueta="Hashtags" /> hashtags
    </p>
  );
}

export function CamposRedes({ post, sf, partes = ["instagram", "facebook"] }) {
  const ids = useId();
  const [fb, setFb] = useState(Boolean(post.textoFacebook));
  const ig = partes.includes("instagram");
  return (
    <>
      {ig && <div className="field">
        <label className="label" htmlFor={`${ids}-hash`}>Hashtags</label>
        <textarea
          id={`${ids}-hash`}
          className="textarea"
          style={{ minHeight: 56 }}
          value={post.hashtagsFinales || ""}
          onChange={(e) => sf("hashtagsFinales", e.target.value)}
          placeholder="#panama #cafe …"
        />
        <label className="casilla">
          <input type="checkbox" checked={!!post.hashtagsEnComentario} onChange={(e) => sf("hashtagsEnComentario", e.target.checked)} />
          Poner los hashtags en el primer comentario (Instagram)
        </label>
        <ContadoresTexto post={post} />
      </div>}
      {ig && <div className="field">
        <label className="label" htmlFor={`${ids}-c1`}>Primer comentario (opcional)</label>
        <textarea
          id={`${ids}-c1`}
          className="textarea"
          style={{ minHeight: 56 }}
          value={post.primerComentario || ""}
          onChange={(e) => sf("primerComentario", e.target.value)}
          placeholder="Se publica como comentario justo después del post"
        />
      </div>}
      {ig && <div className="field">
        <label className="label" htmlFor={`${ids}-colab`}>Colaboradores de Instagram (opcional)</label>
        <input
          id={`${ids}-colab`}
          className="input"
          value={Array.isArray(post.colaboradores) ? post.colaboradores.join(", ") : post.colaboradores || ""}
          onChange={(e) => sf("colaboradores", e.target.value)}
          placeholder="@marca_amiga, @otra_cuenta"
        />
        <p className="hint">Hasta 3 cuentas públicas. Sale en los dos perfiles cuando la otra cuenta acepta la invitación desde su app. No aplica a historias.</p>
      </div>}
      {partes.includes("facebook") && <div className="field">
        <label className="casilla">
          <input type="checkbox" checked={fb} onChange={(e) => { setFb(e.target.checked); if (!e.target.checked) sf("textoFacebook", ""); }} />
          Texto distinto para Facebook
        </label>
        {fb && (
          <textarea
            className="textarea"
            aria-label="Texto para Facebook"
            value={post.textoFacebook || ""}
            onChange={(e) => sf("textoFacebook", e.target.value)}
            placeholder="Si lo dejas vacío, Facebook usa la descripción"
          />
        )}
      </div>}
    </>
  );
}

// ------------------------------------------------------------
// La conversación con el cliente de esta publicación
// ------------------------------------------------------------

export function ConversacionCliente({ calId, postId, pulso = 0 }) {
  const ids = useId();
  const [hilo, setHilo] = useState(null);
  const [texto, setTexto] = useState("");
  const [fallo, setFallo] = useState("");

  useEffect(() => {
    let vivo = true;
    loadComentarios(calId)
      .then((todos) => { if (vivo) setHilo(todos.filter((c) => c.post_id === postId)); })
      .catch(() => { if (vivo) setHilo([]); });
    return () => { vivo = false; };
  }, [calId, postId, pulso]);

  const enviar = async (e) => {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setFallo("");
    try {
      const fila = await comentarComoAgencia(calId, postId, t);
      setHilo((h) => [...(h ?? []), fila]);
      setTexto("");
    } catch (err) {
      setFallo(err.message);
    }
  };

  if (hilo === null) return null;
  return (
    <div className="field conversacion">
      <span className="label">Conversación con el cliente</span>
      {hilo.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>Todavía no hay mensajes. Lo que escribas aquí lo ve el cliente en su enlace.</p>
      ) : (
        <ul className="conversacion-hilo">
          {hilo.map((c) => (
            <li key={c.id} data-autor={c.autor}>
              <strong>{c.autor === "agencia" ? c.nombre || "Agencia" : `${c.nombre || "Cliente"} · cliente`}</strong>
              <span>{c.texto}</span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={enviar} className="conversacion-form">
        <label htmlFor={`${ids}-r`} className="sr-only">Responder al cliente</label>
        <input id={`${ids}-r`} className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Responder al cliente…" />
        <button type="submit" className="btn-icon" aria-label="Enviar respuesta" disabled={!texto.trim()}><Icon name="send" size={18} /></button>
      </form>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
    </div>
  );
}
