import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { formatoMoneda } from "../../lib/anuncios";
import { construirRuta, navegar } from "../../lib/rutas";
import { zonaDelEspacio } from "../../lib/zona";
import "./CuadroPersonas.css";

// ============================================================
// «¿A quién no le estás hablando?» (Anuncios → Crear): el cuadro PERSONA × MENSAJE de un cliente
//
// Las personas (filas) y los mensajes (columnas) son los del estudio de mercado APROBADO; cada casilla dice cuántos
// anuncios que corren le hablan a esa persona con ese mensaje y cuánto se llevaron en 30 días. Las casillas vacías son
// los HUECOS: para cada uno, tres ideas con la frase real de un cliente en que se apoyan y «Crear estos anuncios», que
// abre el lote del Estudio con esa persona y ese mensaje.
//
// Lo que NO se afirma con pocos datos va en gris y con su porqué: si una casilla rinde (30 resultados y 7 días), cuánto
// pesa cada persona en lo que dicen los clientes (30 comentarios o respuestas) y si está desatendida (antes se
// descartan tres cosas, plegadas en su tarjeta). Los anuncios «para todos» van en su fila, aparte de los sin asignar,
// y debajo del cuadro se dice si las cuentas cuadran con el gasto leído.
//
// Todo lo arma el servidor (worker/lib/cuadroPersonas.js sobre src/lib/cuadroPersonas.js) y sólo con D1: abrir esta
// sección no pregunta nada a Meta. Aquí se pinta, se asigna a mano (dos listas por anuncio) y se pide a la IA que
// PROPONGA: lo que propone no se guarda hasta que una persona lo acepta.
//
// Va con su chunk (lazy, con su CSS): la carga inicial está en su tope. En teléfono (menos de 720 px) el cuadro es una
// lista por persona en vez de una tabla ancha.
// ============================================================

const cuantos = (n) => (n === 1 ? "1 anuncio" : `${n} anuncios`);
const diaDe = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "long", timeZone: zonaDelEspacio() });
};

/** Si una casilla rinde, en corto (lo largo va en `title`). Sin 30 resultados y 7 días, «todavía no se sabe». */
function notaDeJuicio(c, moneda) {
  const j = c.juicio?.estado;
  if (!j) return "";
  if (j === "rinde") return `Rinde: ${formatoMoneda(c.costo, moneda)} por resultado`;
  if (j === "caro") return `Sale caro: ${formatoMoneda(c.costo, moneda)} por resultado`;
  if (j === "pronto") return `Todavía no se sabe si rinde: ${c.resultados === 1 ? "1 resultado" : `${c.resultados} resultados`} en ${c.dias === 1 ? "1 día" : `${c.dias} días`}`;
  return "Todavía no se sabe si rinde";
}

/** Lo que dice una casilla: su cifra y, si no se puede afirmar nada, por qué. */
function textoDeCasilla(c, moneda) {
  if (!c || c.estado === "sin-dato") return { cifra: "Todavía no se sabe", nota: "" };
  if (c.estado === "hueco") return { cifra: "Sin anuncios", nota: "Hueco" };
  const cifra = `${cuantos(c.anuncios)} · ${formatoMoneda(c.gasto, moneda)}`;
  return c.estado === "poco" ? { cifra, nota: "Todavía no se sabe: ha gastado muy poco" } : { cifra, nota: notaDeJuicio(c, moneda), largo: c.juicio?.texto ?? "" };
}

/** Lo que recibe una persona: sus anuncios, su gasto y, si las cuentas cuadran, qué parte del gasto es. */
function reciboDePersona(p, moneda) {
  if (!p.anuncios) return "Ningún anuncio le habla";
  return `${cuantos(p.anuncios)} · ${formatoMoneda(p.gasto, moneda)}${p.dinero?.parte != null ? ` · ${p.dinero.parte} % del gasto` : ""}`;
}

/** Una casilla del cuadro (en la tabla y en la lista del teléfono). */
function Casilla({ c, moneda }) {
  const t = textoDeCasilla(c, moneda);
  return (
    <>
      <span className="cuadro-cifra">{t.cifra}</span>
      {t.nota && <span className="cuadro-nota" title={t.largo || undefined}>{t.nota}</span>}
    </>
  );
}

/** Cuánto pesa una persona, cómo rinden sus anuncios y si está desatendida (con las tres cosas que se descartan, plegadas). */
function JuicioDePersona({ p }) {
  const peso = p.brecha?.texto || (p.peso?.parte != null ? p.peso.texto : "");
  const atencion = p.atencion;
  if (!peso && !p.juicio && !atencion?.texto) return null;
  return (
    <div className="cuadro-juicio">
      {peso && <p data-brecha={p.brecha?.sentido || undefined}>{peso}</p>}
      {p.juicio && <p data-juicio={p.juicio.estado}>{p.juicio.texto}</p>}
      {atencion?.texto && (
        <p className="cuadro-atencion" data-estado={atencion.estado || undefined}>
          {atencion.estado === "desatendida" && <><Icon name="alert" size={14} />{" "}</>}{atencion.texto}
        </p>
      )}
      {atencion?.descartes?.length > 0 && (
        <details className="cuadro-descartes">
          <summary>Las tres cosas que se descartan antes</summary>
          <ul>
            {atencion.descartes.map((d) => (
              <li key={d.id} data-aplica={d.aplica ? "" : undefined}>
                <strong>{d.aplica ? "Aplica" : "Descartado"}:</strong> {d.texto}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Cita({ cita }) {
  return (
    <blockquote className="cuadro-cita">
      «{cita.texto}» <cite>— {cita.de}</cite>
    </blockquote>
  );
}

/** Un anuncio con sus dos listas: a quién le habla y con qué mensaje. Con una propuesta de la IA, se acepta o se cambia. */
function FilaAnuncio({ a, cuadro, propuesta, ocupado, soloLectura, onAsignar, onPropuesta, onAceptar, onDescartar }) {
  const id = useId();
  const persona = propuesta ? propuesta.persona : a.persona;
  const mensaje = propuesta ? propuesta.mensaje : a.mensaje;
  const cambiar = (campo, valor) => {
    const nuevo = { persona, mensaje, [campo]: valor };
    if (propuesta) onPropuesta(a.id, nuevo);
    else onAsignar(a.id, nuevo);
  };
  const variosProductos = new Set(cuadro.opcionesMensaje.map((m) => m.producto)).size > 1;
  return (
    <li className="cuadro-anuncio" data-propuesto={propuesta ? "" : undefined}>
      <div className="cuadro-anuncio-texto">
        <strong>{a.nombre || "Anuncio sin nombre"}</strong>
        <span className="hint">
          {[a.campana, a.titulo && `pieza «${a.titulo}»`, a.gasto > 0 && `${formatoMoneda(a.gasto, cuadro.moneda)} en 30 días`].filter(Boolean).join(" · ") || "Sin gasto en 30 días"}
        </span>
        {propuesta && (
          <span className="cuadro-propuesto">
            <Icon name="sparkles" size={14} /> Propuesto por la IA{propuesta.porque ? `: ${propuesta.porque}` : ""}
          </span>
        )}
      </div>
      <div className="cuadro-anuncio-listas">
        <div>
          <label htmlFor={`${id}-p`}>Persona</label>
          <select id={`${id}-p`} className="input" value={persona} disabled={soloLectura || ocupado} onChange={(e) => cambiar("persona", e.target.value)}>
            <option value="">Sin asignar</option>
            {cuadro.personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            {/* A nadie en particular: no es lo mismo que no saberlo (su gasto va en su fila, «Para todos»). */}
            {cuadro.paraTodos && <option value={cuadro.paraTodos}>Para todos (a nadie en particular)</option>}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-m`}>Mensaje</label>
          <select id={`${id}-m`} className="input" value={mensaje} disabled={soloLectura || ocupado} onChange={(e) => cambiar("mensaje", e.target.value)}>
            <option value="">Sin asignar</option>
            {cuadro.opcionesMensaje.map((m) => <option key={m.clave} value={m.clave}>{variosProductos && m.producto ? `${m.nombre} · ${m.producto}` : m.nombre}</option>)}
          </select>
        </div>
        {propuesta && !soloLectura && (
          <div className="cuadro-anuncio-botones">
            <button type="button" className="btn btn-primary" disabled={ocupado || (!persona && !mensaje)} onClick={() => onAceptar(a.id)}>
              <Icon name="check" size={16} /> Aceptar
            </button>
            <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => onDescartar(a.id)}>Descartar</button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function CuadroPersonas({ clientId, slug = "", soloLectura = false, pulso = 0 }) {
  const base = useId();
  const [cuadro, setCuadro] = useState(null);
  const [todos, setTodos] = useState(false);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [proponiendo, setProponiendo] = useState(false);
  const [propuestas, setPropuestas] = useState({});
  const [verTodos, setVerTodos] = useState(false);
  const [abierto, setAbierto] = useState(0);

  const leer = useCallback(async () => {
    try {
      const r = await api.cuadroPersonas(clientId, { todos });
      setCuadro(r.cuadro);
      setFallo("");
    } catch (e) { setFallo(e.message); }
  }, [clientId, todos]);

  // Se relee al entrar, al pedir «todos los mensajes» y cuando otra persona del equipo cambia algo de los anuncios.
  useEffect(() => { void leer(); }, [leer, pulso]);

  const guardar = async (asignados, hecho) => {
    setOcupado(true);
    setFallo("");
    try {
      const r = await api.asignarEnCuadro(clientId, asignados, { todos });
      setCuadro(r.cuadro);
      setAviso(hecho);
      return true;
    } catch (e) {
      setFallo(e.message);
      return false;
    } finally { setOcupado(false); }
  };

  const asignar = (id, { persona, mensaje }) => guardar({ [id]: persona || mensaje ? { persona, mensaje } : null }, "Guardado.");

  const sinPropuesta = (ids) => setPropuestas((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !ids.includes(id))));

  // Aceptar lo que propuso la IA: sólo entonces se guarda. Si la persona lo cambió antes, ya no es de la IA.
  const aceptar = async (ids) => {
    const asignados = Object.fromEntries(ids.filter((id) => propuestas[id]).map((id) => {
      const p = propuestas[id];
      return [id, { persona: p.persona, mensaje: p.mensaje, ...(p.tocada ? {} : { ia: true }) }];
    }));
    if (!Object.keys(asignados).length) return;
    if (await guardar(asignados, ids.length === 1 ? "Guardado." : `${ids.length} anuncios asignados.`)) sinPropuesta(ids);
  };

  const proponer = async () => {
    setProponiendo(true);
    setFallo("");
    setAviso("");
    try {
      const r = await api.proponerCuadro(clientId);
      const n = Object.keys(r.propuestas ?? {}).length;
      setPropuestas(r.propuestas ?? {});
      setAviso(n
        ? `La IA propone a quién le ${n === 1 ? "habla 1 anuncio" : `hablan ${n} anuncios`}. Nada se guarda hasta que lo aceptes.`
        : "La IA no pudo saber a quién le hablan con sólo sus nombres. Asígnalos a mano.");
    } catch (e) { setFallo(e.message); } finally { setProponiendo(false); }
  };

  const ir = (seccion) => navegar(construirRuta({ cliente: slug || clientId, pestana: "marca", seccion }));

  if (!cuadro) return fallo ? <p role="alert" className="notice notice-error">{fallo}</p> : <p className="hint" role="status">Cargando…</p>;

  if (cuadro.falta) {
    return (
      <div className="cuadro">
        <p className="notice" role="status">
          <Icon name="info" size={16} /> {cuadro.aviso} El cuadro se arma con las personas y los mensajes de venta del estudio de mercado aprobado.
        </p>
        <div>
          <button type="button" className="btn btn-secondary" onClick={() => ir("cerebro")}>
            <Icon name="brain" size={16} /> Ir al estudio de mercado (Marca → Cerebro)
          </button>
        </div>
      </div>
    );
  }

  const { personas, mensajes, casillas, moneda, genericos, cuentas, reparto } = cuadro;
  const casilla = (p, m) => casillas[`${p.id}|${m.clave}`];
  const lista = verTodos ? cuadro.anuncios : cuadro.sinAsignar;
  const conPropuesta = cuadro.sinAsignar.filter((a) => propuestas[a.id]).map((a) => a.id);
  const asignadosYa = cuadro.anuncios.length - cuadro.sinAsignar.length;

  return (
    <div className="cuadro">
      <p className="hint">
        Cada casilla dice cuántos anuncios que corren le hablan a esa persona con ese mensaje y cuánto gastaron en 30 días ({cuadro.nombreMes}).
        {cuadro.leidoAt ? ` Actualizado el ${diaDe(cuadro.leidoAt)}.` : ""}
      </p>
      {cuadro.aviso && <p className="notice notice-warn" role="status"><Icon name="info" size={16} /> {cuadro.aviso}</p>}
      {aviso && <p className="notice notice-ok" role="status">{aviso}</p>}
      {fallo && <p className="notice notice-error" role="alert">{fallo}</p>}

      {/* En pantalla ancha, la tabla. */}
      <div className="cuadro-tabla-caja">
        <table className="cuadro-tabla">
          <caption className="sr-only">
            Personas (filas) por mensajes (columnas): anuncios que corren y gasto de 30 días de cada combinación.
          </caption>
          <thead>
            <tr>
              <th scope="col">Persona</th>
              {mensajes.map((m) => (
                <th key={m.clave} scope="col">
                  {m.nombre}
                  {m.producto && <span className="cuadro-th-nota">{m.producto}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {personas.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  {p.nombre}
                  <span className="cuadro-th-nota">{reciboDePersona(p, moneda)}</span>
                </th>
                {mensajes.map((m) => {
                  const c = casilla(p, m);
                  return <td key={m.clave} data-estado={c?.estado} data-juicio={c?.juicio?.estado}><Casilla c={c} moneda={moneda} /></td>;
                })}
              </tr>
            ))}
          </tbody>
          {genericos?.anuncios > 0 && (
            <tfoot>
              <tr>
                <th scope="row">
                  Para todos
                  <span className="cuadro-th-nota">{cuantos(genericos.anuncios)} · {formatoMoneda(genericos.gasto, moneda)}{genericos.parte != null ? ` · ${genericos.parte} % del gasto` : ""}</span>
                </th>
                {mensajes.map((m) => {
                  const x = genericos.porMensaje?.[m.clave];
                  return <td key={m.clave}>{x ? <span className="cuadro-cifra">{cuantos(x.anuncios)} · {formatoMoneda(x.gasto, moneda)}</span> : <span className="cuadro-nota">—</span>}</td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* En teléfono, una lista por persona: una tabla de seis columnas no se lee a 390 px. */}
      <div className="cuadro-movil">
        {personas.map((p) => (
          <section key={p.id} aria-labelledby={`${base}-m-${p.id}`}>
            <h3 id={`${base}-m-${p.id}`}>{p.nombre}</h3>
            <p className="hint">{reciboDePersona(p, moneda)}</p>
            <ul>
              {mensajes.map((m) => {
                const c = casilla(p, m);
                return (
                  <li key={m.clave} data-estado={c?.estado} data-juicio={c?.juicio?.estado}>
                    <span className="cuadro-movil-mensaje">{m.nombre}{m.producto ? <span className="cuadro-th-nota">{m.producto}</span> : null}</span>
                    <span className="cuadro-movil-cifra"><Casilla c={c} moneda={moneda} /></span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {genericos?.anuncios > 0 && (
          <section aria-labelledby={`${base}-m-todos`}>
            <h3 id={`${base}-m-todos`}>Para todos</h3>
            <p className="hint">
              {cuantos(genericos.anuncios)} · {formatoMoneda(genericos.gasto, moneda)}{genericos.parte != null ? ` · ${genericos.parte} % del gasto` : ""}. No le hablan a nadie en particular.
            </p>
          </section>
        )}
      </div>

      {/* Las cuentas: lo que suma el cuadro frente al gasto leído. Si no cuadran, ya lo dice el aviso de arriba. */}
      {cuentas?.texto && cuentas.cuadra !== false && (
        <p className="hint cuadro-cuentas" data-cuadra={cuentas.cuadra === true ? "" : undefined}>
          {cuentas.texto}
          {cuentas.fueraDeVista > 0 ? ` De las casillas, ${formatoMoneda(cuentas.fueraDeVista, moneda)} ${todos ? "no se ven" : "están en mensajes que no se ven aquí"}.` : ""}
        </p>
      )}

      {cuadro.mensajesTotal > cuadro.maxMensajes && (
        <div>
          <button type="button" className="btn btn-ghost" aria-pressed={todos} onClick={() => setTodos((v) => !v)}>
            {todos ? "Ver sólo los mensajes más usados" : `Ver los ${cuadro.mensajesTotal} mensajes`}
          </button>
        </div>
      )}

      {/* Cuánto pesa cada persona: sólo se dice con comentarios y respuestas de sobra, y siempre como estimación. */}
      {cuadro.voces?.texto && <p className="hint">{cuadro.voces.texto}</p>}

      {/* Cómo habla cada persona: las frases reales de sus clientes. */}
      <div className="cuadro-personas">
        {personas.map((p) => (
          <section key={p.id} className="cuadro-persona" aria-labelledby={`${base}-p-${p.id}`}>
            <h3 id={`${base}-p-${p.id}`}>{p.nombre}</h3>
            {p.quien && <p className="hint">{p.quien}</p>}
            <JuicioDePersona p={p} />
            <p className="cuadro-voz" data-estado={p.voz.estado}>{p.voz.texto}</p>
            {p.voz.frases.map((f) => <Cita key={f.texto} cita={f} />)}
            {p.voz.paso && (
              <p className="cuadro-paso">
                {p.voz.paso}{" "}
                <button type="button" className="btn btn-ghost" onClick={() => ir("whatsapp")}>Ir a Marca → WhatsApp</button>
              </p>
            )}
          </section>
        ))}
      </div>

      {/* Los anuncios que todavía no se sabe a quién le hablan (y, si se pide, todos). */}
      {(cuadro.anuncios.length > 0) && (
        <section className="cuadro-bloque" aria-labelledby={`${base}-sin`}>
          <div className="cuadro-cabeza">
            <h3 id={`${base}-sin`}>{verTodos ? `Todos los anuncios (${cuadro.anuncios.length})` : `Sin asignar (${cuadro.sinAsignar.length})`}</h3>
            <span className="cuadro-cabeza-botones">
              {!soloLectura && cuadro.sinAsignar.length > 0 && (
                <button type="button" className="btn btn-secondary" disabled={proponiendo || ocupado} onClick={proponer}>
                  <Icon name="sparkles" size={16} /> {proponiendo ? "Leyendo los anuncios…" : "Proponer con IA"}
                </button>
              )}
              {!soloLectura && conPropuesta.length > 1 && (
                <button type="button" className="btn btn-primary" disabled={ocupado} onClick={() => aceptar(conPropuesta)}>
                  Aceptar las {conPropuesta.length}
                </button>
              )}
              {asignadosYa > 0 && (
                <button type="button" className="btn btn-ghost" aria-pressed={verTodos} onClick={() => setVerTodos((v) => !v)}>
                  {verTodos ? "Ver sólo los sin asignar" : `Ver también los ${asignadosYa} asignados`}
                </button>
              )}
            </span>
          </div>
          <p className="hint">
            Un anuncio montado subiendo la pieza no dice a quién le habla: escógelo aquí, o deja que la IA lo proponga por su nombre (no se guarda hasta que lo aceptes).
          </p>
          {lista.length ? (
            <ul className="cuadro-anuncios">
              {lista.map((a) => (
                <FilaAnuncio
                  key={a.id} a={a} cuadro={cuadro} propuesta={propuestas[a.id] ?? null} ocupado={ocupado} soloLectura={soloLectura}
                  onAsignar={asignar}
                  onPropuesta={(id, v) => setPropuestas((x) => ({ ...x, [id]: { ...x[id], ...v, tocada: true } }))}
                  onAceptar={(id) => aceptar([id])}
                  onDescartar={(id) => sinPropuesta([id])}
                />
              ))}
            </ul>
          ) : <p className="hint">Todos los anuncios que corren tienen su persona y su mensaje.</p>}
        </section>
      )}

      {/* La próxima tanda: sólo se propone cuando hay datos; si no, se dice qué falta. */}
      {reparto?.listo && (
        <section className="cuadro-bloque" aria-labelledby={`${base}-tanda`}>
          <h3 id={`${base}-tanda`}>Cómo repartir la próxima tanda (de cada {reparto.piezas} piezas nuevas)</h3>
          <ul className="cuadro-reparto">
            {reparto.lineas.map((l) => <li key={l.para}><strong>{l.parte} %</strong> {l.texto}</li>)}
          </ul>
          <p className="hint">Es una propuesta con lo que se sabe hoy: cámbiala si conoces algo que el cuadro no ve.</p>
        </section>
      )}

      {/* Los huecos, con sus tres ideas. */}
      {!cuadro.sinLectura && (
        <section className="cuadro-bloque" aria-labelledby={`${base}-huecos`}>
          <h3 id={`${base}-huecos`}>
            {cuadro.huecosTotal ? `A quién no le estás hablando (${cuadro.huecosTotal === 1 ? "1 hueco" : `${cuadro.huecosTotal} huecos`})` : "No hay huecos"}
          </h3>
          {!cuadro.huecosTotal && <p className="hint">Cada persona tiene al menos un anuncio con cada mensaje del cuadro.</p>}
          {reparto && !reparto.listo && reparto.texto && (
            <details className="cuadro-descartes">
              <summary>¿Cómo repartir la próxima tanda?</summary>
              <p>{reparto.texto}</p>
            </details>
          )}
          {cuadro.huecosTotal > cuadro.huecos.length && (
            <p className="hint">Se detallan los {cuadro.huecos.length} primeros: las personas sin ningún anuncio van antes.</p>
          )}
          <ol className="cuadro-huecos">
            {cuadro.huecos.map((h, i) => {
              const idCuerpo = `${base}-h-${i}`;
              return (
                <li key={`${h.persona}|${h.mensaje}`} data-tipo={h.tipo}>
                  <button type="button" className="cuadro-hueco-titulo" aria-expanded={abierto === i} aria-controls={idCuerpo} onClick={() => setAbierto(abierto === i ? -1 : i)}>
                    <Icon name={abierto === i ? "chevronUp" : "chevronDown"} size={16} />
                    <span>{h.titulo}</span>
                  </button>
                  <div id={idCuerpo} hidden={abierto !== i} className="cuadro-hueco-cuerpo">
                    <ol className="cuadro-ideas">
                      {h.ideas.map((idea) => (
                        <li key={idea.titulo}>
                          <strong>{idea.titulo}</strong>
                          {idea.gancho && <span className="cuadro-gancho">Gancho: {idea.gancho}</span>}
                          <span>{idea.texto}</span>
                          {idea.cita ? <Cita cita={idea.cita} /> : <span className="cuadro-nota">{idea.sinCita}</span>}
                        </li>
                      ))}
                    </ol>
                    {!soloLectura && (
                      <div>
                        <button type="button" className="btn btn-primary" onClick={() => navegar(`${construirRuta({ cliente: slug || clientId, pestana: "crear", seccion: "galeria" })}?${h.lote}`)}>
                          <Icon name="wand" size={16} /> Crear estos anuncios
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
