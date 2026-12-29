import { useState } from "react";
import Icon from "../Icon";
import { BOTONES, BOTONES_FORMULARIO, botonDeFormulario, MAX_TEXTO, MAX_TITULO, MAX_DESCRIPCION, MAX_TARJETAS, MAX_VARIANTES, PASOS_CAMPANA, tarjetaVacia } from "../../lib/anuncios";
import { GRUPOS_REVISION, NOMBRE_LUZ } from "../../lib/revisionPrevia";
import SaludoWhatsApp from "./SaludoWhatsApp";
import { deLaFuente } from "../../hooks/useMediosDelAnuncio";
import "./PublicosMeta.css";

// ============================================================
// Las piezas de UN anuncio, compartidas
//
// Salieron tal cual del editor de campañas (AsistenteCampana.jsx) cuando hizo falta lo mismo para agregar un anuncio a
// un conjunto que ya corre (AgregarAnuncio.jsx): un anuncio se arma igual en los dos sitios.
//
//   · Selector          chips para escoger cuál de una lista se edita
//   · EditorAnuncio     la pieza (de cinco fuentes) y los textos de un anuncio. `plegado` deja arriba lo que casi
//                       siempre basta (pieza, texto y enlace) y mete el resto en «Más opciones».
//   · ListaDeRevision   la revisión antes de publicar, en luces
//   · VistaPrevia       el anuncio como se vería
//
// Los estilos (`.anu-*`) están en src/pages/Campanas.css, que carga la pestaña Anuncios del cliente.
// ============================================================

/** Chips para escoger cuál de la lista se edita, con «Añadir» al final. */
export function Selector({ etiqueta, lista, activo, onActivo, nombreDe, onAnadir, max, textoAnadir }) {
  return (
    <div className="anu-chips anu-selector" role="group" aria-label={etiqueta}>
      {lista.map((x, i) => (
        <button key={i} type="button" className="filter-chip" aria-pressed={activo === i} onClick={() => onActivo(i)}>{nombreDe(x, i)}</button>
      ))}
      {lista.length < max && (
        <button type="button" className="filter-chip" onClick={onAnadir}><Icon name="plus" size={14} /> {textoAnadir}</button>
      )}
    </div>
  );
}

/** Los textos 2 a 5 (o títulos, o descripciones) de un anuncio: Meta muestra a cada persona la combinación que mejor funciona. */
function MasVariantes({ id, que, valores, max, largo = false, onCambiar }) {
  const lista = Array.isArray(valores) ? valores : [];
  const Campo = largo ? "textarea" : "input";
  return (
    <div className="anu-variantes">
      {lista.map((t, k) => (
        <div key={k} className="field">
          <label className="label" htmlFor={`${id}-${k}`}>{que} {k + 2}</label>
          <div className="anu-buscar">
            <Campo id={`${id}-${k}`} className={largo ? "textarea" : "input"} rows={largo ? 3 : undefined} value={t} maxLength={max} onChange={(e) => onCambiar(lista.map((x, j) => (j === k ? e.target.value : x)))} />
            <button type="button" className="btn-icon" aria-label={`Quitar ${que.toLowerCase()} ${k + 2}`} onClick={() => onCambiar(lista.filter((_, j) => j !== k))}><Icon name="close" size={16} /></button>
          </div>
        </div>
      ))}
      {lista.length < MAX_VARIANTES - 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar([...lista, ""])}><Icon name="plus" size={14} /> {`Otro ${que.toLowerCase()}`.replace("Otro descripción", "Otra descripción")}</button>}
    </div>
  );
}

/** De dónde sale la pieza de un anuncio (la maqueta de «La pieza»). Las dos últimas llevan a otra pantalla. */
const FUENTES_PIEZA = Object.freeze([
  ["calendario", "Calendario (aún sin publicar)"],
  ["galeria", "Galería"],
  ["publicadas", "Publicadas en Instagram y Facebook"],
  ["lomejor", "Lo mejor"],
  ["biblioteca", "Recrear de la biblioteca"],
]);

const VACIO_FUENTE = {
  calendario: "No hay piezas del calendario sin publicar con imagen o video en los últimos tres meses.",
  galeria: "La galería del Estudio de este cliente está vacía.",
  publicadas: "Todavía no hay publicaciones publicadas con imagen o video.",
};

function Galeria({ lista, elegido, subiendo, onEscoger, soloImagen = false, fuente = "calendario", onSalir = null }) {
  if (fuente === "lomejor" || fuente === "biblioteca") {
    const lomejor = fuente === "lomejor";
    return (
      <div className="anu-fuente-fuera">
        <p className="hint">
          {lomejor
            ? "Lo que mejor funciona (de la competencia, la inspiración y lo propio) se recrea con la marca del cliente en «Lo mejor»; lo recreado cae en la Galería y se escoge aquí."
            : "En la biblioteca de anuncios buscas lo que corre en Meta y lo recreas con la marca del cliente; lo recreado cae en la Galería y se escoge aquí."}
        </p>
        {onSalir && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSalir(lomejor ? "lomejor" : "biblioteca")}>
            <Icon name="external" size={14} /> {lomejor ? "Ir a Lo mejor" : "Ir a la biblioteca"} (guardo el borrador antes)
          </button>
        )}
      </div>
    );
  }
  if (lista === null) return <p className="hint" role="status">Cargando…</p>;
  const visibles = deLaFuente(lista, fuente).filter((m) => !soloImagen || m.tipo === "imagen");
  if (!visibles.length) return <p className="hint">{VACIO_FUENTE[fuente]}</p>;
  return (
    <ul className="anu-medios">
      {visibles.map((m) => (
        <li key={m.clave}>
          <button type="button" className="anu-medio" aria-pressed={elegido === m.clave} disabled={subiendo}
            aria-label={`${m.tipo === "video" ? "Video" : "Imagen"}${m.nombre ? `: ${m.nombre}` : ""}`} onClick={() => onEscoger(m)}>
            {m.tipo === "video" ? <span className="anu-medio-video"><Icon name="video" size={24} /></span> : <img src={m.src} alt="" loading="lazy" />}
            <span className="anu-medio-origen">{m.origen === "estudio" ? "Galería" : m.publicada ? "Publicada" : m.fecha ? `Sale el ${Number(m.fecha.slice(8, 10))}` : "Calendario"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Las cinco fuentes, como chips (aria-pressed). */
function Fuentes({ fuente, onFuente }) {
  return (
    <div className="anu-chips" role="group" aria-label="De dónde sale la pieza">
      {FUENTES_PIEZA.map(([id, nombre]) => (
        <button key={id} type="button" className="filter-chip" aria-pressed={fuente === id} onClick={() => onFuente(id)}>{nombre}</button>
      ))}
    </div>
  );
}

/**
 * @param plegado           (el diálogo de agregar un anuncio) arriba sólo la pieza, el texto y el enlace; el nombre, el
 *                          formato, el título, la descripción y el botón van en «Más opciones». Sin él, todo a la vista
 *                          y en el orden de siempre (el editor de campañas).
 * @param nombrePorDefecto  el nombre que llevará el anuncio si no se escribe uno
 */
export function EditorAnuncio({ a, i, ids, destino = "web", lista, subir, subiendo, ponerA, fuente, onFuente, onSalir, plegado = false, nombrePorDefecto = "" }) {
  const id = `${ids}-a${i}`;
  // Sólo la web pide un enlace; el local lo admite (sin él, el botón dice cómo llegar).
  const whatsapp = destino === "whatsapp";
  const conEnlace = destino === "web" || destino === "local";
  const [tarjeta, setTarjeta] = useState(0);
  const [saludoAbierto, setSaludoAbierto] = useState(Boolean(a.saludo || a.mensajeChat));
  const t = Math.min(tarjeta, Math.max(0, a.tarjetas.length - 1));
  const estado = (m) => (!m ? "" : m.tipo === "video" && !m.listo ? "Meta está procesando el video…" : m.hash || m.listo ? "Listo en Meta." : "Subiendo a Meta…");

  const nombreYFormato = (
    <div className="anu-fechas">
      <div className="field">
        <label className="label" htmlFor={`${id}-nombre`}>Nombre del anuncio</label>
        <input id={`${id}-nombre`} className="input" value={a.nombre} maxLength={80} onChange={(e) => ponerA({ nombre: e.target.value })} placeholder={nombrePorDefecto || `Anuncio ${i + 1}`} />
      </div>
      <div className="field">
        <span className="label">Formato</span>
        <div className="segmented" role="group" aria-label="Formato del anuncio">
          {[["unico", "Imagen o video"], ["carrusel", "Carrusel"]].map(([f, nombre]) => (
            <button key={f} type="button" className={`segmented-btn ${a.formato === f ? "active" : ""}`} aria-pressed={a.formato === f}
              onClick={() => ponerA({ formato: f, ...(f === "carrusel" && !a.tarjetas.length ? { tarjetas: [tarjetaVacia(), tarjetaVacia()] } : {}) })}>{nombre}</button>
          ))}
        </div>
      </div>
    </div>
  );

  const pieza = a.formato === "carrusel" ? (
    <fieldset className="anu-fieldset">
      <legend className="label">Tarjetas del carrusel</legend>
      <Selector etiqueta="Tarjetas" lista={a.tarjetas} activo={t} onActivo={setTarjeta} max={MAX_TARJETAS} textoAnadir="Tarjeta"
        onAnadir={() => { ponerA((x) => ({ tarjetas: [...x.tarjetas, tarjetaVacia()] })); setTarjeta(a.tarjetas.length); }}
        nombreDe={(x, k) => `Tarjeta ${k + 1}${x.medio?.hash ? "" : " · sin imagen"}`} />
      {a.tarjetas[t] && (
        <>
          <Fuentes fuente={fuente} onFuente={onFuente} />
          <Galeria lista={lista} soloImagen fuente={fuente} onSalir={onSalir} elegido={a.tarjetas[t].medio?.clave} subiendo={subiendo}
            onEscoger={(m) => subir(m, (medio) => ponerA((x) => ({ tarjetas: x.tarjetas.map((y, k) => (k === t ? { ...y, medio } : y)) })))} />
          <p className="hint" role="status">{estado(a.tarjetas[t].medio)}</p>
          <div className="anu-fechas">
            <div className="field">
              <label className="label" htmlFor={`${id}-t${t}-tit`}>Título de la tarjeta {t + 1}</label>
              <input id={`${id}-t${t}-tit`} className="input" value={a.tarjetas[t].titulo} maxLength={255}
                onChange={(e) => ponerA((x) => ({ tarjetas: x.tarjetas.map((y, k) => (k === t ? { ...y, titulo: e.target.value } : y)) }))} placeholder="Ej.: Sofá gris · $400" />
            </div>
            <div className="field">
              <label className="label" htmlFor={`${id}-t${t}-desc`}>Descripción (opcional)</label>
              <input id={`${id}-t${t}-desc`} className="input" value={a.tarjetas[t].descripcion} maxLength={120}
                onChange={(e) => ponerA((x) => ({ tarjetas: x.tarjetas.map((y, k) => (k === t ? { ...y, descripcion: e.target.value } : y)) }))} placeholder="Ej.: Entrega gratis" />
            </div>
          </div>
          {destino === "web" && (
            <div className="field">
              <label className="label" htmlFor={`${id}-t${t}-enl`}>Enlace de la tarjeta (opcional: si no, el del anuncio)</label>
              <input id={`${id}-t${t}-enl`} className="input" type="url" inputMode="url" value={a.tarjetas[t].enlace}
                onChange={(e) => ponerA((x) => ({ tarjetas: x.tarjetas.map((y, k) => (k === t ? { ...y, enlace: e.target.value.trim() } : y)) }))} placeholder="https://" />
            </div>
          )}
          {a.tarjetas.length > 2 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { ponerA((x) => ({ tarjetas: x.tarjetas.filter((_, k) => k !== t) })); setTarjeta(0); }}>
              <Icon name="trash" size={14} /> Quitar la tarjeta {t + 1}
            </button>
          )}
        </>
      )}
    </fieldset>
  ) : (
    <fieldset className="anu-fieldset">
      <legend className="label">La pieza</legend>
      {a.piezaPostId && !a.medio && (() => {
        const delPlan = (lista ?? []).find((m) => m.postId === a.piezaPostId);
        return delPlan ? (
          <div className="anu-del-plan">
            <p><Icon name="info" size={14} /> El plan escogió una publicación para este anuncio: «{delPlan.nombre}».</p>
            <button type="button" className="btn btn-secondary btn-sm" disabled={subiendo}
              onClick={() => subir(delPlan, (medio) => ponerA((x) => ({ medio, ...(delPlan.texto && !x.texto ? { texto: delPlan.texto.slice(0, MAX_TEXTO) } : {}) })))}>
              <Icon name="upload" size={14} /> Usar la pieza del plan
            </button>
          </div>
        ) : lista ? <p className="hint">La publicación que escogió el plan ya no tiene imagen ni video en los últimos tres meses: escoge otra pieza.</p> : null;
      })()}
      {a.piezaClave && !a.medio && (
        <div className="anu-del-plan">
          <p><Icon name="info" size={14} /> Este anuncio ya tiene su pieza escogida; falta subirla a la cuenta publicitaria.</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={subiendo}
            onClick={() => subir({ clave: a.piezaClave, src: `/api/media/${a.piezaClave}`, tipo: /\.(mp4|mov|webm|m4v)$/i.test(a.piezaClave) ? "video" : "imagen" }, (medio) => ponerA({ medio }))}>
            <Icon name="upload" size={14} /> Subir esta pieza
          </button>
        </div>
      )}
      <Fuentes fuente={fuente} onFuente={onFuente} />
      <Galeria lista={lista} fuente={fuente} onSalir={onSalir} elegido={a.medio?.clave} subiendo={subiendo}
        onEscoger={(m) => subir(m, (medio) => ponerA((x) => ({ medio, ...(m.texto && !x.texto ? { texto: m.texto.slice(0, MAX_TEXTO) } : {}) })))} />
      {a.medio && <p className="hint" role="status">{estado(a.medio)}</p>}
      <p className="hint">El video lo descarga Meta y tarda uno o dos minutos en procesarlo.</p>
    </fieldset>
  );

  const texto = (
    <div className="field">
      <label className="label" htmlFor={`${id}-texto`}>Texto principal</label>
      <textarea id={`${id}-texto`} className="textarea" value={a.texto} maxLength={MAX_TEXTO} onChange={(e) => ponerA({ texto: e.target.value })} placeholder="Lo que se lee encima de la imagen." />
      {a.formato !== "carrusel" && <MasVariantes id={`${id}-textos`} que="Texto" largo valores={a.textos} max={MAX_TEXTO} onCambiar={(textos) => ponerA({ textos })} />}
      {a.formato !== "carrusel" && a.textos?.length > 0 && <p className="hint">Meta enseña a cada persona la combinación que mejor le funciona. Si no los acepta, sube el primero y te avisa.</p>}
    </div>
  );

  const tituloYDescripcion = a.formato !== "carrusel" && (
    <div className="anu-fechas">
      <div className="field">
        <label className="label" htmlFor={`${id}-titulo`}>Título (opcional)</label>
        <input id={`${id}-titulo`} className="input" value={a.titulo} maxLength={255} onChange={(e) => ponerA({ titulo: e.target.value })} placeholder="Ej.: Sofá cama desde $400" />
        <MasVariantes id={`${id}-titulos`} que="Título" valores={a.titulos} max={MAX_TITULO} onCambiar={(titulos) => ponerA({ titulos })} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${id}-desc`}>Descripción (opcional)</label>
        <input id={`${id}-desc`} className="input" value={a.descripcion} maxLength={MAX_DESCRIPCION} onChange={(e) => ponerA({ descripcion: e.target.value })} placeholder="Ej.: Entrega gratis en la ciudad" />
        <MasVariantes id={`${id}-descs`} que="Descripción" valores={a.descripciones} max={MAX_DESCRIPCION} onCambiar={(descripciones) => ponerA({ descripciones })} />
      </div>
    </div>
  );

  const deWhatsapp = (
    <>
      <p className="hint"><Icon name="message" size={14} /> El botón es «Enviar mensaje de WhatsApp».</p>
      <details className="anu-mas" open={saludoAbierto} onToggle={(e) => setSaludoAbierto(e.currentTarget.open)}>
        <summary>Saludo y mensaje del chat de este anuncio</summary>
        <div className="anu-mas-cuerpo"><SaludoWhatsApp saludo={a.saludo} mensaje={a.mensajeChat} onCambiar={ponerA} delAnuncio={!plegado} /></div>
      </details>
    </>
  );
  const deLocal = destino === "local" && !a.enlace ? <p className="hint"><Icon name="info" size={14} /> Sin enlace, el botón dice «Cómo llegar» y abre el mapa en tu local.</p> : null;
  const enlace = (
    <div className="field">
      <label className="label" htmlFor={`${id}-enlace`}>Enlace{destino === "local" ? " (opcional)" : ""}</label>
      <input id={`${id}-enlace`} className="input" type="url" inputMode="url" value={a.enlace} onChange={(e) => ponerA({ enlace: e.target.value.trim() })} placeholder="https://" />
    </div>
  );
  const boton = (
    <div className="field">
      <label className="label" htmlFor={`${id}-boton`}>Botón</label>
      <select id={`${id}-boton`} className="input" value={destino === "formulario" ? botonDeFormulario(a.boton) : a.boton} onChange={(e) => ponerA({ boton: e.target.value })}>
        {BOTONES.filter((x) => destino !== "formulario" || BOTONES_FORMULARIO.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
      </select>
    </div>
  );

  if (plegado) {
    return (
      <div className="anu-conjunto">
        {pieza}
        {texto}
        {whatsapp ? deWhatsapp : conEnlace ? enlace : null}
        <details className="anu-mas">
          <summary>Más opciones: nombre, carrusel, título{whatsapp ? "" : " y botón"}</summary>
          <div className="anu-mas-cuerpo">
            {nombreYFormato}
            {tituloYDescripcion}
            {!whatsapp && boton}
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="anu-conjunto">
      {nombreYFormato}
      {a.perfil && <p className="hint"><Icon name="user" size={12} /> Le habla a «{a.perfil}».</p>}

      {a.pieza && <p className="hint"><Icon name="image" size={12} /> Pieza sugerida por el estratega: {a.pieza}</p>}
      {pieza}

      {texto}
      {tituloYDescripcion}
      {whatsapp ? deWhatsapp : <div className="anu-fechas">{conEnlace && enlace}{(destino !== "local" || a.enlace) && boton}</div>}
      {deLocal}
    </div>
  );
}

const ICONO_LUZ = { rojo: "alert", amarillo: "info", manual: "eye", verde: "checkCircle" };

/**
 * La revisión antes de publicar: las luces por grupo. Lo rojo lleva «Corregir» (abre su paso, si hay `onIr`); un rojo
 * que sale de una regla de texto se puede dar por revisado. `revisando`: aún se está preguntando a Meta y abriendo el
 * enlace.
 */
export function ListaDeRevision({ revision, revisando, fallo, onIr = null, onAceptar, onRevisar }) {
  const { cuenta } = revision;
  return (
    <section className="anu-luces" aria-label="Revisión antes de publicar">
      <div className="anu-luces-cabeza">
        <p className={`notice ${cuenta.rojo ? "notice-error" : cuenta.amarillo || cuenta.manual ? "notice-warn" : "notice-ok"}`} role="status">
          <strong>{cuenta.rojo ? "Todavía no se puede subir a Meta." : "Se puede subir a Meta."}</strong> {revision.resumen}.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRevisar} disabled={revisando}>
          <Icon name="refresh" size={14} /> {revisando ? "Revisando…" : "Volver a revisar"}
        </button>
      </div>
      {fallo && <p className="hint" role="status">No se pudo preguntar a Meta ({fallo}): lo que depende de eso queda «revísalo tú».</p>}
      {GRUPOS_REVISION.map((g) => {
        const puntos = revision.puntos.filter((p) => p.grupo === g.id);
        if (!puntos.length) return null;
        return (
          <div key={g.id}>
            <h3 className="anu-revision-titulo">{g.nombre}</h3>
            <ul className="anu-luces-lista">
              {puntos.map((p) => {
                const corregir = Boolean(onIr) && p.paso && p.paso < PASOS_CAMPANA.length;
                // Sin `onIr` (el diálogo de un anuncio suelto) no hay paso al que ir: sólo queda darlo por revisado.
                const acciones = onIr ? p.paso || p.aceptable : p.aceptable;
                return (
                  <li key={p.id} data-luz={p.luz}>
                    <span className="anu-luz" data-luz={p.luz}><Icon name={ICONO_LUZ[p.luz]} size={16} /><span className="sr-only">{NOMBRE_LUZ[p.luz]}: </span></span>
                    <div>
                      <strong>{p.titulo}</strong>
                      {p.texto && <span className="hint">{p.texto}</span>}
                      {p.aceptado && <span className="hint">Lo diste por revisado.</span>}
                      {(p.luz === "rojo" || p.luz === "amarillo") && acciones && (
                        <span className="anu-luces-acciones">
                          {corregir && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onIr(p.paso, p.anuncio)}>Corregir</button>
                          )}
                          {p.aceptable && (
                            <label className="anu-luces-visto">
                              <input type="checkbox" checked={Boolean(p.aceptado)} onChange={(e) => onAceptar(p.id, e.target.checked)} /> Ya lo revisé: está bien así
                            </label>
                          )}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

/** El anuncio como se vería (aproximado): la pieza, el texto, el título y el botón. */
export function VistaPrevia({ a, cliente, destino = "web" }) {
  if (!a) return null;
  const src = a.formato === "carrusel" ? a.tarjetas[0]?.medio?.src : a.medio?.tipo !== "video" ? a.medio?.src : null;
  const video = a.formato !== "carrusel" && a.medio?.tipo === "video";
  const whatsapp = destino === "whatsapp";
  const boton = whatsapp ? "WhatsApp" : destino === "local" && !a.enlace ? "Cómo llegar" : destino === "formulario" ? BOTONES.find((x) => x.id === botonDeFormulario(a.boton))?.nombre : BOTONES.find((x) => x.id === a.boton)?.nombre ?? "Más información";
  const titulo = a.formato === "carrusel" ? a.tarjetas[0]?.titulo : a.titulo;
  return (
    <figure className="anu-previa" aria-label="Vista previa del anuncio">
      <div className="anu-previa-cabeza"><span className="anu-previa-avatar" aria-hidden="true" /> <strong>{cliente}</strong> <span className="hint">· Publicidad</span></div>
      {a.texto && <p className="anu-previa-texto">{a.texto}</p>}
      <div className="anu-previa-pieza">
        {src ? <img src={src} alt="" /> : video && a.medio?.miniatura ? <img src={a.medio.miniatura} alt="" />
          : <span className="anu-medio-video"><Icon name={video ? "video" : "image"} size={28} /></span>}
      </div>
      <figcaption className="anu-previa-pie">
        <span>{titulo || " "}</span>
        <span className="anu-previa-boton" data-whatsapp={whatsapp || undefined}>{boton}</span>
      </figcaption>
    </figure>
  );
}
