import { useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { comoEmpezar, campanaDeProducto } from "../lib/planearApi";
import { COMOS, IDS_COMO } from "../lib/comoSeHace";
import { FORMATS, FORMAT_ICONS } from "../constants";
import { navegar, slugDeMes } from "../lib/rutas";
import { segun } from "../lib/sesionActual";
import "./PlanearNegocio.css";

// ============================================================
// «Campaña de un producto» (entrega 5 de docs/propuesta-empresas-contenido-fiel.md): la segunda entrada al contenido
// para pauta. Se escoge el producto y el calendario pone TRES piezas «Va a pauta», una por etapa (gente nueva, quien
// compara, quien decide), en los próximos días libres, y enseña la guía para montarlas en Meta.
//
// Vale igual para la agencia (por cada cliente) y para el negocio. Sin IA y gratis: los textos vienen después. Nada
// de aquí toca Meta: se monta a mano en el Administrador de anuncios (src/lib/campanaProducto.js).
// ============================================================

// Los nombres de «cómo se hace el video» están escritos para el negocio («Lo grabo yo»): la agencia lee los suyos.
const DE_AGENCIA = { ugc: { nombre: "Grabado", corto: "Grabado", ayuda: "Lo graba una persona, con su guion." }, codigo: { nombre: "Animado", ayuda: "Armado con sus fotos, sus colores y texto en movimiento." } };
const comoDe = (id) => segun({ ...COMOS[id], ...DE_AGENCIA[id] }, COMOS[id]);

const larga = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const enFecha = (f) => larga.format(new Date(`${f}T12:00:00Z`));

/** La guía de montaje, numerada. También la usa el panel de una publicación que va a pauta. */
export function GuiaMontaje({ pasos = [] }) {
  return (
    <ol className="campana-guia">
      {pasos.map((p) => <li key={p.titulo}><strong>{p.titulo}.</strong> {p.texto}</li>)}
    </ol>
  );
}

export default function CampanaProducto({ client, slug, onCerrar }) {
  const ids = useId();
  const ref = useDialogA11y(onCerrar);
  const [base, setBase] = useState(null);
  const [r, setR] = useState({ producto: "", otro: "", video: "ugc", oferta: "" });
  const [vista, setVista] = useState(null);
  const [hecho, setHecho] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const pon = (x) => { setR((v) => ({ ...v, ...x })); setVista(null); };

  useEffect(() => {
    let vivo = true;
    comoEmpezar(client.id).then((b) => {
      if (!vivo) return;
      setBase(b);
      setR((v) => ({ ...v, video: b.video || "ugc", producto: b.productos[0]?.id ?? "" }));
    }, (e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [client.id]);

  const producto = r.producto || r.otro.trim();
  const pedir = async (simular) => {
    setOcupado(true);
    setError("");
    try {
      const x = await campanaDeProducto(client.id, { producto, video: r.video, oferta: r.oferta, simular });
      if (simular) setVista(x); else setHecho(x);
    } catch (e) { setError(e.message); }
    setOcupado(false);
  };
  const irAlMes = () => {
    const f = hecho.primero;
    onCerrar();
    if (f) navegar(`/cliente/${encodeURIComponent(slug)}/${slugDeMes(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1)}`);
  };

  return (
    <div className="overlay overlay-sheet">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} className="sheet planear">
        <div className="sheet-header">
          <h2 id={`${ids}-t`}>{hecho ? "Listo" : "Campaña de un producto"}</h2>
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar"><Icon name="close" /></button>
        </div>

        <div className="sheet-body">
          {!base && !error && <p role="status" className="hint">Cargando…</p>}

          {base && !hecho && (
            <>
              <p className="hint">Tres publicaciones pensadas para anunciar {segun("este producto", "tu producto")}: una para gente nueva, una para quien compara y una para quien ya casi decide. Sirven en las redes y como anuncio.</p>
              {base.productos.length > 0 && (
                <div className="field">
                  <label className="label" htmlFor={`${ids}-p`}>¿Qué producto o servicio?</label>
                  <select id={`${ids}-p`} className="input" value={r.producto} onChange={(e) => pon({ producto: e.target.value })}>
                    {base.productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    <option value="">Otro (lo escribo)</option>
                  </select>
                </div>
              )}
              {!r.producto && (
                <div className="field">
                  <label className="label" htmlFor={`${ids}-o`}>{base.productos.length ? "¿Cuál?" : "¿Qué producto o servicio?"}</label>
                  <input id={`${ids}-o`} className="input" value={r.otro} maxLength={120} placeholder="Por ejemplo: colchón ortopédico" onChange={(e) => pon({ otro: e.target.value })} />
                </div>
              )}
              <div className="field">
                <label className="label" htmlFor={`${ids}-of`}>¿Tiene una oferta? <span className="hint">(opcional)</span></label>
                <input id={`${ids}-of`} className="input" value={r.oferta} maxLength={300} placeholder="Por ejemplo: 15 % esta quincena" onChange={(e) => pon({ oferta: e.target.value })} />
              </div>
              <h3 id={`${ids}-v`}>¿Cómo se hace el video?</h3>
              <div className="planear-opciones" role="radiogroup" aria-labelledby={`${ids}-v`}>
                {IDS_COMO.map((id) => (
                  <label key={id} data-activa={r.video === id || undefined}>
                    <input type="radio" name={`${ids}-video`} checked={r.video === id} onChange={() => pon({ video: id })} />
                    <span><strong>{comoDe(id).nombre}</strong><span className="hint">{comoDe(id).ayuda}</span></span>
                  </label>
                ))}
              </div>

              {vista && (
                <>
                  <h3>{vista.piezas.length ? "Así queda" : "No hay días libres cerca"}</h3>
                  {vista.piezas.length > 0 && <p className="hint">Van en los próximos días libres; después las puedes mover.</p>}
                  <ul className="planear-lista">
                    {vista.piezas.map((p) => (
                      <li key={p.fecha}>
                        <h4>{enFecha(p.fecha)}</h4>
                        <div className="planear-pieza campana-pieza">
                          <Icon name={FORMAT_ICONS[p.format] ?? "photo"} size={20} />
                          <span><strong>{FORMATS[p.format]?.label ?? p.format}{p.como ? ` · ${comoDe(p.como).corto}` : ""} · {p.para}</strong>
                            <span className="hint">{p.que}</span></span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}

          {hecho && (
            <>
              <div className="planear-hecho" role="status">
                <span className="planear-hecho-si" aria-hidden="true"><Icon name="check" size={28} /></span>
                <p><strong>{hecho.puestas} publicaciones de {hecho.producto} en {segun("el", "tu")} calendario, marcadas para pauta.</strong></p>
                <p className="hint">Ahora faltan sus textos y sus piezas.</p>
                <button type="button" className="btn btn-primary" onClick={() => { onCerrar(); navegar("/claude?accion=contenido-de-campana"); }}><Icon name="sparkles" size={18} /> Hacerlas con {segun("Claude", "mi Claude")}</button>
                <button type="button" className="btn btn-secondary" onClick={irAlMes}>Ver {segun("el", "mi")} calendario</button>
              </div>
              <h3>Cuando estén listas: cómo montarla en Meta</h3>
              <GuiaMontaje pasos={hecho.guia} />
              <p className="hint">Esta guía queda también en cada publicación, en «Se va a pautar».</p>
            </>
          )}
          {error && <p role="alert" className="notice notice-error">{error}</p>}
        </div>

        {base && !hecho && (
          <div className="sheet-footer planear-pie">
            {vista?.piezas.length ? <button type="button" className="btn btn-primary" disabled={ocupado} onClick={() => pedir(false)}>{ocupado ? "Poniéndolas…" : `Poner en ${segun("el", "mi")} calendario`}</button>
              : <button type="button" className="btn btn-primary" disabled={ocupado || !producto} onClick={() => pedir(true)}>{ocupado ? "Un momento…" : "Ver cómo queda"}</button>}
          </div>
        )}
      </div>
    </div>
  );
}
