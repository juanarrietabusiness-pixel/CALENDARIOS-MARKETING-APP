import { segun, modoNegocio } from "../lib/sesionActual";
import { navegar } from "../lib/rutas";
import { useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { Interruptor } from "./Interruptor";
import "./IdentidadVideo.css";
import {
  leerEstilosMarca, guardarEstilosMarca, proponerEstiloMarca, subirArchivoEstilo, quitarArchivoEstilo, leerPropuestasMarca, decidirPropuestaMarca,
} from "../lib/marcaApi";

// ============================================================
// Los ESTILOS DE LA MARCA del cliente en Marca → Kit y voz (en diferido; docs/propuesta-estilos-de-marca.md)
//
// El catálogo: qué estilo lleva cada tipo de pieza, cuándo se usa, con qué método se produce y sus reglas (src/lib/
// estilosMarca.js). Lo lee cualquier Claude con manual_de_pieza antes de crear. Lo que ya estaba en el kit (plantillas,
// estilos de video y de edición) sale aquí como «del kit», sin migrar nada.
//
// Sólo quien lleva la agencia cambia el catálogo y aprueba los CAMBIOS PROPUESTOS (por Claude o por el equipo); los demás
// proponen. Las TEMPORADAS (Navidad, Madres…) son libres: una capa con fechas encima del kit que no lo cambia.
// ============================================================

const vacio = () => ({ id: "", nombre: "", piezas: [], cuandoTexto: "", productos: "", pauta: "", metodo: "director", reglas: "", paleta: "", tipografia: "", ejemplos: "", porDefecto: false, soloSiSePide: false });
const enEdicion = (e) => ({
  id: e.id, nombre: e.nombre, piezas: [...e.piezas], cuandoTexto: e.cuando?.texto ?? "", productos: (e.cuando?.productos ?? []).join(", "),
  pauta: e.cuando?.pauta ?? "", metodo: e.metodo, reglas: e.reglas ?? "", paleta: e.paleta ?? "", tipografia: e.tipografia ?? "",
  ejemplos: (e.ejemplos ?? []).join(", "), porDefecto: Boolean(e.porDefecto), soloSiSePide: Boolean(e.soloSiSePide), tecnico: e.tecnico ?? {},
});
const separar = (t) => String(t ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const paraGuardar = (f) => ({
  ...(f.id ? { id: f.id } : {}), nombre: f.nombre.trim(), piezas: f.piezas,
  cuando: { texto: f.cuandoTexto.trim(), productos: separar(f.productos), pauta: f.pauta, redes: [] },
  metodo: f.metodo, reglas: f.reglas.trim(), paleta: f.paleta.trim(), tipografia: f.tipografia.trim(), ejemplos: separar(f.ejemplos),
  tecnico: f.tecnico ?? {}, porDefecto: f.porDefecto && !f.soloSiSePide, soloSiSePide: f.soloSiSePide,
});
const temporadaVacia = () => ({ id: "", nombre: "", desde: "", hasta: "", acentos: "", piezas: [] });

export default function EstilosMarca({ client, lectura = false }) {
  const ids = useId();
  const [datos, setDatos] = useState(null);
  const [propuestas, setPropuestas] = useState([]);
  const [forma, setForma] = useState(null);
  const [temporada, setTemporada] = useState(null);
  const [quitar, setQuitar] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const releer = async () => {
    const [d, p] = await Promise.all([leerEstilosMarca(client.id), leerPropuestasMarca(client.id).catch(() => null)]);
    setDatos(d); setPropuestas(p?.propuestas ?? []);
  };
  useEffect(() => {
    let vivo = true;
    Promise.all([leerEstilosMarca(client.id), leerPropuestasMarca(client.id).catch(() => null)])
      .then(([d, p]) => { if (vivo) { setDatos(d); setPropuestas(p?.propuestas ?? []); } })
      .catch((e) => { if (vivo) { setDatos({ estilos: [], propios: [], temporadas: [], piezas: {}, metodos: {} }); setAviso({ ok: false, texto: e.message }); } });
    return () => { vivo = false; };
  }, [client.id]);

  if (!datos) return <p role="status" className="hint">Cargando los estilos de la marca…</p>;
  const { estilos = [], propios = [], temporadas = [], piezas = {}, metodos = {}, puedeAprobar = false } = datos;
  const fid = (k) => `${ids}-${k}`;

  const hacer = async (fn, ok) => {
    setOcupado(true); setAviso(null);
    try { await fn(); if (ok) setAviso({ ok: true, texto: ok }); } catch (e) { setAviso({ ok: false, texto: e.message }); }
    setOcupado(false);
  };

  const guardarEstilo = () => hacer(async () => {
    const estilo = paraGuardar(forma);
    if (puedeAprobar) {
      const lista = estilo.id ? propios.map((e) => (e.id === estilo.id ? { ...e, ...estilo } : e)) : [...propios, estilo];
      setDatos(await guardarEstilosMarca(client.id, { estilosMarca: lista }));
    } else {
      await proponerEstiloMarca(client.id, estilo);
      await releer();
    }
    setForma(null);
  }, puedeAprobar ? "Guardado: cualquier Claude lo recibe con el manual de la pieza." : "Propuesto: lo verá quien lleva la agencia para aprobarlo.");

  const quitarEstilo = (id) => hacer(async () => {
    setDatos(await guardarEstilosMarca(client.id, { estilosMarca: propios.filter((e) => e.id !== id) }));
    setQuitar(null);
  }, "Quitado.");

  const guardarTemporada = () => hacer(async () => {
    const t = { ...temporada, nombre: temporada.nombre.trim(), acentos: temporada.acentos.trim() };
    const lista = t.id ? temporadas.map((x) => (x.id === t.id ? t : x)) : [...temporadas, t];
    setDatos(await guardarEstilosMarca(client.id, { temporadas: lista }));
    setTemporada(null);
  }, "Temporada guardada: se enciende y se apaga sola por la fecha.");

  const quitarTemporada = (id) => hacer(async () => {
    setDatos(await guardarEstilosMarca(client.id, { temporadas: temporadas.filter((t) => t.id !== id) }));
  }, "Temporada quitada.");

  const subir = (estiloId, archivo) => hacer(async () => setDatos(await subirArchivoEstilo(client.id, estiloId, archivo)), "Archivo subido: va en el kit descargable, carpeta estilos/.");
  const quitarArchivo = (estiloId, clave) => hacer(async () => setDatos(await quitarArchivoEstilo(client.id, estiloId, clave)), "Archivo quitado.");
  const decidir = (id, accion) => hacer(async () => {
    const r = await decidirPropuestaMarca(id, accion);
    await releer();
    if (r?.estado === "fallida") throw new Error(`No se pudo aplicar: ${r.resultado || "error de la herramienta"}`);
  }, accion === "aprobar" ? "Aprobado y aplicado." : "Rechazado.");

  const alternarPieza = (lista, p) => (lista.includes(p) ? lista.filter((x) => x !== p) : [...lista, p]);
  const pendientes = propuestas.filter((p) => p.estado === "pendiente");
  const decididas = propuestas.filter((p) => p.estado !== "pendiente").slice(0, 5);

  return (
    <div className="identidad-video">
      <div>
        <h3 className="card-title" style={{ margin: 0 }}><Icon name="palette" size={18} /> {segun("Estilos de la marca", "Mis estilos")}</h3>
        <p className="hint" style={{ margin: "var(--sp-1) 0 0" }}>
          {modoNegocio() ? "Los que ya escogiste y los que te proponga tu Claude." : <>
          Qué estilo lleva cada tipo de pieza y cuándo. Cualquier Claude conectado lo recibe solo antes de crear (manual de la pieza).
          {puedeAprobar ? " Sólo tú cambias la marca: lo que proponga Claude o el equipo te llega abajo para aprobar." : " Los cambios los aprueba quien lleva la agencia: lo que guardes aquí queda propuesto."}</>}
        </p>
      </div>

      {aviso && <p role={aviso.ok ? "status" : "alert"} className="hint" style={{ margin: 0, color: aviso.ok ? undefined : "var(--danger)" }}>{aviso.texto}</p>}

      <section id="propuestas" aria-label="Cambios de marca propuestos">
        <h4 style={{ margin: "0 0 var(--sp-2)", fontSize: "var(--fs-sm)" }}>Cambios propuestos {pendientes.length ? `(${pendientes.length})` : ""}</h4>
        {pendientes.length ? (
          <ul className="identidad-lista">
            {pendientes.map((p) => (
              <li key={p.id} className="identidad-grupo">
                <div className="identidad-fila">
                  <span>{p.resumen}</span>
                  {puedeAprobar && !lectura && (
                    <span className="action-row" style={{ margin: 0 }}>
                      <button type="button" className="btn btn-primary btn-sm" disabled={ocupado} onClick={() => decidir(p.id, "aprobar")}>Aprobar</button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => decidir(p.id, "rechazar")}>Rechazar</button>
                    </span>
                  )}
                </div>
                <p className="hint" style={{ margin: 0 }}>Propuesto por {p.propuesto_nombre || "alguien del equipo"} · {String(p.created_at ?? "").slice(0, 10)}</p>
              </li>
            ))}
          </ul>
        ) : <p className="hint" style={{ margin: 0 }}>Nada pendiente.</p>}
        {decididas.length > 0 && (
          <ul className="hint" style={{ margin: "var(--sp-2) 0 0", paddingLeft: "var(--sp-4)" }}>
            {decididas.map((p) => <li key={p.id}>{p.estado === "aprobada" ? "Aprobado" : p.estado === "rechazada" ? "Rechazado" : "Falló"}: {p.resumen}</li>)}
          </ul>
        )}
      </section>

      <section aria-label="Catálogo de estilos">
        <h4 style={{ margin: "0 0 var(--sp-2)", fontSize: "var(--fs-sm)" }}>Catálogo</h4>
        {estilos.length ? (
          <ul className="identidad-lista">
            {estilos.map((e) => (
              <li key={e.id} className="identidad-grupo">
                <div className="identidad-fila">
                  <strong>{e.nombre}{e.porDefecto ? " · por defecto" : ""}{e.soloSiSePide ? " · sólo si se pide" : ""}{e.origen === "kit" ? " · del kit" : ""}</strong>
                  {!lectura && e.origen !== "kit" && (quitar === e.id ? (
                    <span className="action-row" style={{ margin: 0 }}>
                      <button type="button" className="btn btn-danger btn-sm" disabled={ocupado} onClick={() => quitarEstilo(e.id)}>Sí, quitarlo</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuitar(null)}>Cancelar</button>
                    </span>
                  ) : (
                    <span className="action-row" style={{ margin: 0 }}>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => { setForma(enEdicion(e)); setAviso(null); }}>{puedeAprobar ? "Editar" : "Proponer cambio"}</button>
                      {puedeAprobar && (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => setQuitar(e.id)} aria-label={`Quitar el estilo ${e.nombre}`}>
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <ul className="hint" style={{ margin: 0, paddingLeft: "var(--sp-4)" }}>
                  <li>{e.piezas.map((p) => piezas[p] ?? p).join(", ")} · {metodos[e.metodo] ?? e.metodo}</li>
                  {e.cuando?.texto && <li>Cuándo: {e.cuando.texto}{e.cuando.pauta === "si" ? " (pauta)" : e.cuando.pauta === "no" ? " (orgánico)" : ""}</li>}
                  {e.tipografia && <li>Letras: {e.tipografia}</li>}
                  {e.paleta && <li>Paleta: {e.paleta}</li>}
                  {e.reglas && <li>Reglas: {e.reglas}</li>}
                  {e.fuente && <li>{e.fuente}</li>}
                </ul>
                {e.origen !== "kit" && (
                  <div>
                    {e.archivos?.length > 0 && (
                      <ul className="hint" style={{ margin: 0, paddingLeft: "var(--sp-4)" }}>
                        {e.archivos.map((a) => (
                          <li key={a.clave}>
                            {a.nombre}
                            {puedeAprobar && !lectura && (
                              <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => quitarArchivo(e.id, a.clave)} aria-label={`Quitar el archivo ${a.nombre}`}>
                                <Icon name="close" size={14} />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {puedeAprobar && !lectura && (
                      <label className="btn btn-ghost btn-sm" style={{ display: "inline-flex", gap: "var(--sp-1)", alignItems: "center" }}>
                        <Icon name="upload" size={16} /> Subir archivo del estilo
                        <input type="file" className="sr-only" disabled={ocupado} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) subir(e.id, f); }} />
                      </label>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div>
            <p className="hint" style={{ margin: 0 }}>Sin estilos todavía. Con uno por tipo de pieza, Claude deja de adivinar.</p>
            {!lectura && !modoNegocio() && (
              <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: "var(--sp-2)" }} onClick={() => navegar("/claude?accion=estilo-para-mi-marca")}>
                <Icon name="sparkles" size={16} /> Que Claude me proponga uno
              </button>
            )}
          </div>
        )}

        {!lectura && !forma && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: "var(--sp-2)" }} onClick={() => { setForma(vacio()); setAviso(null); }}>
            <Icon name="plus" size={16} /> {puedeAprobar ? "Nuevo estilo" : "Proponer un estilo"}
          </button>
        )}

        {forma && (
          <form className="identidad-grupo" style={{ marginTop: "var(--sp-2)" }} onSubmit={(ev) => { ev.preventDefault(); guardarEstilo(); }}>
            <label htmlFor={fid("nombre")}>Nombre</label>
            <input id={fid("nombre")} className="input" value={forma.nombre} maxLength={80} required onChange={(ev) => setForma({ ...forma, nombre: ev.target.value })} />
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>Tipos de pieza</legend>
              <div className="action-row" style={{ flexWrap: "wrap", margin: 0 }}>
                {Object.entries(piezas).map(([k, n]) => (
                  <button key={k} type="button" className={`btn btn-sm ${forma.piezas.includes(k) ? "btn-primary" : "btn-ghost"}`} aria-pressed={forma.piezas.includes(k)}
                    onClick={() => setForma({ ...forma, piezas: alternarPieza(forma.piezas, k) })}>{n}</button>
                ))}
              </div>
            </fieldset>
            <label htmlFor={fid("cuando")}>Cuándo se usa</label>
            <input id={fid("cuando")} className="input" value={forma.cuandoTexto} maxLength={300} placeholder="Anuncios y eventos especiales" onChange={(ev) => setForma({ ...forma, cuandoTexto: ev.target.value })} />
            <label htmlFor={fid("pauta")}>¿Va a pauta?</label>
            <select id={fid("pauta")} className="input" value={forma.pauta} onChange={(ev) => setForma({ ...forma, pauta: ev.target.value })}>
              <option value="">Da igual</option><option value="si">Sólo lo que va a pauta</option><option value="no">Sólo lo orgánico</option>
            </select>
            <label htmlFor={fid("productos")}>Productos (separados por comas)</label>
            <input id={fid("productos")} className="input" value={forma.productos} onChange={(ev) => setForma({ ...forma, productos: ev.target.value })} />
            <label htmlFor={fid("metodo")}>Con qué se produce</label>
            <select id={fid("metodo")} className="input" value={forma.metodo} onChange={(ev) => setForma({ ...forma, metodo: ev.target.value })}>
              {Object.entries(metodos).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <label htmlFor={fid("tipografia")}>Letras</label>
            <input id={fid("tipografia")} className="input" value={forma.tipografia} maxLength={200} onChange={(ev) => setForma({ ...forma, tipografia: ev.target.value })} />
            <label htmlFor={fid("paleta")}>Paleta</label>
            <input id={fid("paleta")} className="input" value={forma.paleta} maxLength={300} onChange={(ev) => setForma({ ...forma, paleta: ev.target.value })} />
            <label htmlFor={fid("reglas")}>Reglas (lo que no se ve en la imagen)</label>
            <textarea id={fid("reglas")} className="input" rows={4} value={forma.reglas} maxLength={2000} onChange={(ev) => setForma({ ...forma, reglas: ev.target.value })} />
            <label htmlFor={fid("ejemplos")}>Ejemplos (ids de la galería, separados por comas)</label>
            <input id={fid("ejemplos")} className="input" value={forma.ejemplos} onChange={(ev) => setForma({ ...forma, ejemplos: ev.target.value })} />
            <div className="identidad-fila">
              <span id={fid("defecto")}>Por defecto para sus tipos de pieza</span>
              <Interruptor encendido={forma.porDefecto} etiquetadoPor={fid("defecto")} onCambiar={(v) => setForma({ ...forma, porDefecto: v })} />
            </div>
            <div className="identidad-fila">
              <span id={fid("pedido")}>Sólo si se pide por su nombre (un tipo de guion, una pieza especial)</span>
              <Interruptor encendido={forma.soloSiSePide} etiquetadoPor={fid("pedido")} onCambiar={(v) => setForma({ ...forma, soloSiSePide: v })} />
            </div>
            <div className="action-row" style={{ margin: 0 }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado || !forma.nombre.trim() || !forma.piezas.length}>{puedeAprobar ? "Guardar" : "Proponer"}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForma(null)}>Cancelar</button>
            </div>
          </form>
        )}
      </section>

      <section aria-label="Ajustes de temporada">
        <h4 style={{ margin: "0 0 var(--sp-2)", fontSize: "var(--fs-sm)" }}>Ajustes de temporada</h4>
        <p className="hint" style={{ margin: "0 0 var(--sp-2)" }}>
          Navidad, Madres, aniversario…: un toque encima del estilo con fechas. Nunca cambia el logo, las letras base ni los colores principales.
        </p>
        {temporadas.length ? (
          <ul className="identidad-lista">
            {temporadas.map((t) => (
              <li key={t.id} className="identidad-grupo">
                <div className="identidad-fila">
                  <strong>{t.nombre} · {t.desde} → {t.hasta}</strong>
                  {!lectura && (
                    <span className="action-row" style={{ margin: 0 }}>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => setTemporada({ ...t })}>Editar</button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => quitarTemporada(t.id)} aria-label={`Quitar la temporada ${t.nombre}`}>
                        <Icon name="trash" size={16} />
                      </button>
                    </span>
                  )}
                </div>
                <p className="hint" style={{ margin: 0 }}>{t.acentos}{t.piezas.length ? ` (${t.piezas.map((p) => piezas[p] ?? p).join(", ")})` : ""}</p>
              </li>
            ))}
          </ul>
        ) : <p className="hint" style={{ margin: 0 }}>Ninguna.</p>}
        {!lectura && !temporada && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: "var(--sp-2)" }} onClick={() => setTemporada(temporadaVacia())}>
            <Icon name="plus" size={16} /> Nueva temporada
          </button>
        )}
        {temporada && (
          <form className="identidad-grupo" style={{ marginTop: "var(--sp-2)" }} onSubmit={(ev) => { ev.preventDefault(); guardarTemporada(); }}>
            <label htmlFor={fid("t-nombre")}>Nombre</label>
            <input id={fid("t-nombre")} className="input" value={temporada.nombre} maxLength={80} required onChange={(ev) => setTemporada({ ...temporada, nombre: ev.target.value })} />
            <label htmlFor={fid("t-desde")}>Desde</label>
            <input id={fid("t-desde")} type="date" className="input" value={temporada.desde} required onChange={(ev) => setTemporada({ ...temporada, desde: ev.target.value })} />
            <label htmlFor={fid("t-hasta")}>Hasta</label>
            <input id={fid("t-hasta")} type="date" className="input" value={temporada.hasta} required onChange={(ev) => setTemporada({ ...temporada, hasta: ev.target.value })} />
            <label htmlFor={fid("t-acentos")}>Acentos de la época</label>
            <textarea id={fid("t-acentos")} className="input" rows={3} maxLength={1200} value={temporada.acentos} placeholder="Rojo navideño como acento, guirnaldas, música de campanas…"
              onChange={(ev) => setTemporada({ ...temporada, acentos: ev.target.value })} />
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>Para qué piezas (ninguna = todas)</legend>
              <div className="action-row" style={{ flexWrap: "wrap", margin: 0 }}>
                {Object.entries(piezas).map(([k, n]) => (
                  <button key={k} type="button" className={`btn btn-sm ${temporada.piezas.includes(k) ? "btn-primary" : "btn-ghost"}`} aria-pressed={temporada.piezas.includes(k)}
                    onClick={() => setTemporada({ ...temporada, piezas: alternarPieza(temporada.piezas, k) })}>{n}</button>
                ))}
              </div>
            </fieldset>
            <div className="action-row" style={{ margin: 0 }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado || !temporada.nombre.trim() || !temporada.desde || !temporada.hasta}>Guardar</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTemporada(null)}>Cancelar</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
