import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../Icon";
import VistaEstilo from "../VistaEstilo";
import { Interruptor } from "../Interruptor";
import { preguntar } from "../../lib/preguntar";
import {
  cargarCatalogo, guardarEstiloCatalogo, quitarEstiloCatalogo, subirMuestraDeEstilo, quitarMuestraDeEstilo, fijarPlantillaCatalogo, fijarCatalogoDeEmpresa,
} from "../../lib/plataformaApi";
import { PIEZAS_ESTILO, IDS_PIEZA, METODOS_ESTILO, IDS_METODO } from "../../lib/estilosMarca";
import { DIBUJOS_ESTILO } from "../../lib/catalogoPlataforma";
import "./Catalogo.css";

// ============================================================
// /plataforma → «Estilos y planes para las empresas» (0100; E1 de docs/auditoria-interfaz-2026-12.md)
//
// Lo que ven las empresas en su marca: los estilos que publica quien lleva la plataforma y los de fábrica, y las
// plantillas de plan. Cada cosa se enciende para todos, para unos planes o para una empresa suelta. Ninguna lleva
// etiqueta de «básico» o «premium»: la empresa ve lo suyo, sin saber que hay más. Lo mismo se hace por Claude
// (publicar_estilo, plantilla_de_plan, catalogo_de_empresa).
// ============================================================

const COLORES = ["#2F6FED", "#1B2A41", "#FFB020"];
const VERTICALES = new Set(["grabado", "video-animado", "reel-ia", "historia", "video-letra"]);
const NUEVO = { nombre: "", piezas: ["post"], frase: "", cuando: "", reglas: "", metodo: "director", dibujo: "producto", porDefecto: false, activo: true, planes: [] };

const aQuien = (x, planes) => (!x.activo ? "Apagado" : x.planes.length ? x.planes.map((id) => planes.find((p) => p.id === id)?.nombre ?? "un plan que ya no existe").join(", ") : "Todas las empresas");

function Muestra({ estilo }) {
  const vertical = VERTICALES.has(estilo.piezas[0]);
  return estilo.muestra
    ? <img className="catalogo-muestra" src={`/api/muestra-estilo/${estilo.id}?v=${estilo.muestra}`} alt="" loading="lazy" />
    : <VistaEstilo dibujo={estilo.dibujo} colores={COLORES} vertical={vertical} />;
}

/** Las casillas de los planes: ninguna marcada = todas las empresas. */
function Planes({ valor, planes, onCambio, nombre }) {
  if (!planes.length) return <p className="hint" style={{ margin: 0 }}>Todavía no hay planes: lo ven todas las empresas.</p>;
  return (
    <fieldset className="catalogo-planes">
      <legend className="label">¿Quién lo ve?</legend>
      <label className="catalogo-casilla"><input type="checkbox" checked={!valor.length} onChange={() => onCambio([])} /> Todas las empresas</label>
      {planes.map((p) => (
        <label key={p.id} className="catalogo-casilla">
          <input type="checkbox" name={nombre} checked={valor.includes(p.id)} onChange={(e) => onCambio(e.target.checked ? [...valor, p.id] : valor.filter((x) => x !== p.id))} /> Sólo el plan {p.nombre}
        </label>
      ))}
    </fieldset>
  );
}

function FormularioEstilo({ estilo, planes, ocupado, onGuardar, onCancelar, onQuitar, onMuestra }) {
  const ids = useId();
  const [f, setF] = useState(estilo);
  const pon = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const deFabrica = Boolean(estilo.deFabrica);
  return (
    <form className="catalogo-formulario" onSubmit={(e) => { e.preventDefault(); onGuardar(f); }}>
      <div className="field">
        <label className="label" htmlFor={`${ids}-n`}>Nombre</label>
        <input id={`${ids}-n`} className="input" value={f.nombre} onChange={pon("nombre")} maxLength={80} required />
      </div>
      {!deFabrica && (
        <fieldset className="catalogo-planes">
          <legend className="label">¿Para qué tipo de pieza?</legend>
          {IDS_PIEZA.map((p) => (
            <label key={p} className="catalogo-casilla">
              <input type="checkbox" checked={f.piezas.includes(p)} onChange={(e) => setF((x) => ({ ...x, piezas: e.target.checked ? [...x.piezas, p] : x.piezas.filter((y) => y !== p) }))} /> {PIEZAS_ESTILO[p]}
            </label>
          ))}
        </fieldset>
      )}
      <div className="field">
        <label className="label" htmlFor={`${ids}-f`}>Lo que lee la empresa al escogerlo</label>
        <input id={`${ids}-f`} className="input" value={f.frase} onChange={pon("frase")} maxLength={140} placeholder="Tu producto grande, un titular corto y mucho aire." />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${ids}-c`}>Cuándo se usa</label>
        <input id={`${ids}-c`} className="input" value={f.cuando} onChange={pon("cuando")} maxLength={200} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${ids}-r`}>Las reglas para hacerlo</label>
        <textarea id={`${ids}-r`} className="input" rows={7} value={f.reglas} onChange={pon("reglas")} maxLength={2000} aria-describedby={`${ids}-rh`} />
        <p id={`${ids}-rh`} className="hint">Sin colores ni letras de una marca: cada empresa lo ve con los suyos. Es lo que sigue su Claude.</p>
      </div>
      {!deFabrica && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-m`}>Con qué se produce</label>
          <select id={`${ids}-m`} className="input" value={f.metodo} onChange={pon("metodo")}>
            {IDS_METODO.map((m) => <option key={m} value={m}>{METODOS_ESTILO[m].nombre}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <label className="label" htmlFor={`${ids}-d`}>Dibujo con que se enseña (si no tiene muestra)</label>
        <select id={`${ids}-d`} className="input" value={f.dibujo} onChange={pon("dibujo")}>
          {DIBUJOS_ESTILO.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
      <label className="catalogo-casilla"><input type="checkbox" checked={Boolean(f.porDefecto)} onChange={(e) => setF((x) => ({ ...x, porDefecto: e.target.checked }))} /> Es el que usa una empresa que todavía no ha escogido</label>
      <Planes valor={f.planes} planes={planes} onCambio={(v) => setF((x) => ({ ...x, planes: v }))} nombre={`${ids}-p`} />
      {estilo.id && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-i`}>Muestra de cómo queda (una imagen)</label>
          <input id={`${ids}-i`} type="file" accept="image/png,image/jpeg,image/webp" disabled={ocupado} onChange={(e) => { const a = e.target.files?.[0]; if (a) onMuestra(a); e.target.value = ""; }} />
          {estilo.muestra && <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => onMuestra(null)}>Quitar la muestra</button>}
        </div>
      )}
      {estilo.archivos?.length > 0 && <p className="hint">Lleva {estilo.archivos.length} {estilo.archivos.length === 1 ? "archivo" : "archivos"} de su motor: {estilo.archivos.map((a) => a.nombre).join(", ")}.</p>}
      <div className="catalogo-botones">
        <button type="submit" className="btn btn-primary" disabled={ocupado || !f.nombre.trim() || !f.piezas.length}>{estilo.id ? "Guardar" : "Publicar"}</button>
        <button type="button" className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
        {estilo.id && !deFabrica && <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={onQuitar}><Icon name="trash" size={16} /> Quitar</button>}
        {deFabrica && estilo.cambiado && <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => onGuardar({ id: estilo.id, restaurar: true })}>Volver a como venía</button>}
      </div>
    </form>
  );
}

/** Lo de UNA empresa: cada estilo y cada plantilla, «según su plan», «dárselo» o «quitárselo». */
function DeEmpresa({ datos, hacer, ocupado }) {
  const ids = useId();
  const [id, setId] = useState("");
  const empresa = datos.empresas.find((e) => e.id === id);
  const estado = (tipo, clave) => datos.excepciones.find((x) => x.espacio_id === id && x.tipo === tipo && x.clave === clave)?.estado ?? "";
  const cambiar = (tipo, clave, v) => hacer(() => fijarCatalogoDeEmpresa(id, { [tipo === "estilo" ? "estilos" : "plantillas"]: { [v === "si" ? "poner" : v === "no" ? "quitar" : "normal"]: [clave] } }), `Hecho en ${empresa.nombre}.`);
  const fila = (tipo, x) => (
    <li key={`${tipo}-${x.id}`} className="plataforma-fila">
      <label htmlFor={`${ids}-${tipo}-${x.id}`} style={{ minWidth: 0 }}>{x.nombre}{tipo === "estilo" && <span className="hint"> · {x.piezas.map((p) => PIEZAS_ESTILO[p]).join(", ")}</span>}</label>
      <select id={`${ids}-${tipo}-${x.id}`} className="input catalogo-tres" value={estado(tipo, x.id)} disabled={ocupado} onChange={(e) => cambiar(tipo, x.id, e.target.value)}>
        <option value="">Según su plan</option>
        <option value="si">Dárselo</option>
        <option value="no">Quitárselo</option>
      </select>
    </li>
  );
  return (
    <details className="catalogo-plegado">
      <summary>Darle o quitarle algo a una empresa</summary>
      {datos.empresas.length === 0 ? <p className="hint">Todavía no hay empresas.</p> : (
        <>
          <div className="field">
            <label className="label" htmlFor={`${ids}-e`}>Empresa</label>
            <select id={`${ids}-e`} className="input" value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">Escoge una…</option>
              {datos.empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}{e.prueba ? " (tu negocio de prueba)" : ""}</option>)}
            </select>
          </div>
          {empresa && (
            <>
              <h4 className="label">Estilos</h4>
              <ul className="plataforma-espacios">{datos.estilos.map((x) => fila("estilo", x))}</ul>
              <h4 className="label">Plantillas de plan</h4>
              <ul className="plataforma-espacios">{datos.plantillas.map((x) => fila("plantilla", x))}</ul>
            </>
          )}
        </>
      )}
    </details>
  );
}

export default function Catalogo() {
  const ids = useId();
  const [datos, setDatos] = useState(null);
  const [pieza, setPieza] = useState(IDS_PIEZA[0]);
  const [editando, setEditando] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const leer = useCallback(() => cargarCatalogo().then(setDatos, (e) => setAviso({ texto: e.message || "No se pudo leer el catálogo." })), []);
  useEffect(() => { leer(); }, [leer]);

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await accion();
      if (r?.estilos) setDatos(r);
      const rep = r?.reparto;
      setAviso({ ok: true, texto: `${ok}${rep && (rep.mejoras || rep.retirados) ? ` En las marcas de las empresas: ${rep.mejoras} al día, ${rep.retirados} retirados.` : ""}` });
      return r;
    } catch (e) { setAviso({ texto: e.message || "No se pudo." }); return null; } finally { setOcupado(false); }
  };

  if (!datos) return <section className="card plataforma-seccion">{aviso ? <p role="alert" className="notice notice-error">{aviso.texto}</p> : <p role="status" className="hint">Cargando los estilos…</p>}</section>;

  const deLaPieza = datos.estilos.filter((e) => e.piezas.includes(pieza));
  const guardar = async (f) => { if (await hacer(() => guardarEstiloCatalogo(f), f.id ? "Guardado." : "Publicado: las empresas ya lo ven en su marca.")) setEditando(null); };
  const quitar = async (e) => {
    if (!(await preguntar(`¿Quitar «${e.nombre}» del catálogo? Sale también de las marcas de las empresas que lo habían escogido.`, { si: "Quitar", peligro: true }))) return;
    if (await hacer(() => quitarEstiloCatalogo(e.id), "Quitado.")) setEditando(null);
  };
  const muestra = (e) => (archivo) => hacer(() => (archivo ? subirMuestraDeEstilo(e.id, archivo) : quitarMuestraDeEstilo(e.id)), archivo ? "Muestra puesta." : "Muestra quitada.");

  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion catalogo">
      <h2 className="label" id={`${ids}-t`}>Estilos y planes para las empresas</h2>
      <p className="hint">Lo que cada empresa ve en su marca para escoger, con sus colores. Tú decides quién ve cada uno; ellas sólo ven los suyos. También se hace por Claude: «publica este estilo», «quítale este plan a tal empresa».</p>

      <div className="estilos-fabrica-grupos" role="group" aria-label="Tipo de pieza">
        {IDS_PIEZA.map((p) => (
          <button key={p} type="button" className="filter-chip" aria-pressed={pieza === p} onClick={() => { setPieza(p); setEditando(null); }}>
            {PIEZAS_ESTILO[p]} <span className="estilos-fabrica-n">{datos.estilos.filter((e) => e.piezas.includes(p)).length}</span>
          </button>
        ))}
      </div>

      <ul className="catalogo-lista">
        {deLaPieza.map((e) => (
          <li key={e.id} className="catalogo-estilo" data-apagado={!e.activo || undefined}>
            <div className="catalogo-vista" data-vertical={VERTICALES.has(e.piezas[0]) || undefined}><Muestra estilo={e} /></div>
            <div className="catalogo-texto">
              <p className="plataforma-nombre" id={`${ids}-n-${e.id}`}>{e.nombre}</p>
              <p className="hint">{e.deFabrica ? "De fábrica" : "Tuyo"}{e.porDefecto ? " · el de inicio" : ""} · {aQuien(e, datos.planes)}</p>
              {e.frase && <p className="hint">{e.frase}</p>}
              <div className="catalogo-botones">
                <Interruptor encendido={e.activo} disabled={ocupado} etiquetadoPor={`${ids}-n-${e.id}`} textos={["Apagado", "Encendido"]}
                  onCambiar={(v) => hacer(() => guardarEstiloCatalogo({ id: e.id, activo: v }), v ? "Encendido." : "Apagado: deja de verse.")} />
                <button type="button" className="btn btn-secondary btn-sm" aria-expanded={editando === e.id} onClick={() => setEditando(editando === e.id ? null : e.id)}>
                  <Icon name="pencil" size={16} /> {editando === e.id ? "Cerrar" : "Editar"}
                </button>
              </div>
            </div>
            {editando === e.id && <FormularioEstilo key={`${e.id}-${e.actualizado}`} estilo={e} planes={datos.planes} ocupado={ocupado} onGuardar={(f) => guardar({ ...f, id: e.id })} onCancelar={() => setEditando(null)} onQuitar={() => quitar(e)} onMuestra={muestra(e)} />}
          </li>
        ))}
        {deLaPieza.length === 0 && <li className="hint">Todavía no hay estilos de este tipo.</li>}
      </ul>

      {editando === "nuevo"
        ? <FormularioEstilo estilo={{ ...NUEVO, piezas: [pieza] }} planes={datos.planes} ocupado={ocupado} onGuardar={guardar} onCancelar={() => setEditando(null)} />
        : <button type="button" className="btn btn-primary" style={{ justifySelf: "start" }} onClick={() => setEditando("nuevo")}><Icon name="plus" size={16} /> Publicar un estilo</button>}

      <details className="catalogo-plegado">
        <summary>Plantillas de plan ({datos.plantillas.length}): qué se publica cada día</summary>
        <p className="hint">Se crean y se cambian en Ajustes → Plantillas de plan (o por Claude). Aquí decides quién las ve.</p>
        <ul className="plataforma-espacios">
          {datos.plantillas.map((p) => (
            <li key={p.id} className="catalogo-plantilla">
              <div className="plataforma-fila">
                <div style={{ minWidth: 0 }}>
                  <p className="plataforma-nombre" id={`${ids}-pl-${p.id}`}>{p.nombre}</p>
                  <p className="hint">{p.resumen} · {aQuien(p, datos.planes)}</p>
                </div>
                <Interruptor encendido={p.activo} disabled={ocupado} etiquetadoPor={`${ids}-pl-${p.id}`} textos={["Apagada", "Encendida"]}
                  onCambiar={(v) => hacer(() => fijarPlantillaCatalogo(p.id, { activo: v }), v ? "Encendida." : "Apagada: las empresas dejan de verla.")} />
              </div>
              {datos.planes.length > 0 && p.activo && <Planes valor={p.planes} planes={datos.planes} nombre={`${ids}-pp-${p.id}`} onCambio={(v) => hacer(() => fijarPlantillaCatalogo(p.id, { planes: v.length ? v : ["todos"] }), "Guardado.")} />}
            </li>
          ))}
        </ul>
      </details>

      <DeEmpresa datos={datos} hacer={hacer} ocupado={ocupado} />

      {aviso && <p role={aviso.ok ? "status" : "alert"} className={`notice ${aviso.ok ? "notice-ok" : "notice-error"}`}>{aviso.texto}</p>}
    </section>
  );
}
