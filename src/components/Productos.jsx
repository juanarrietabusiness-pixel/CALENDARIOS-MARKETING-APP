import { lazy, Suspense, useCallback, useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { leerMercado, guardarCatalogo } from "../lib/mercado";
import { MAX_PRODUCTOS, NIVELES_STOCK, limpiarCatalogo, usaInventario } from "../lib/estudioMercado";
import SelectorFecha from "./SelectorFecha";
import "./EstudioMercado.css";
import "./Productos.css";

// ============================================================
// «Productos»: lo que vende una marca, fácil de llenar
//
// Es el MISMO catálogo del estudio de mercado (src/lib/estudioMercado.js, `guardarCatalogo`), en una pantalla propia y
// por tarjetas: una fila por producto (foto, nombre, precio, cuánto hay) que se abre para editarlo. Antes sólo se
// llegaba por Cerebro → Estudio de mercado → Catálogo, y cada producto era un formulario entero a la vista.
// Aquí además se dice qué es PÚBLICO y qué PRIVADO: el precio que no se publica y la nota sólo para quien lleva la
// marca. «Cuánto hay» está siempre a mano: con que un producto lo diga, el inventario se enciende solo, y el plan no
// pone contenido de lo agotado y adelanta lo que se está acabando.
// ============================================================

const FotosProducto = lazy(() => import("./EstudioMercado").then((m) => ({ default: m.FotosProducto })));

const VACIO = () => ({
  id: `p-nuevo-${Date.now().toString(36)}`, nombre: "", tipo: "producto", precio: "", precioPrivado: false, oferta: "", paraQuien: "", beneficios: "",
  detalle: "", notaPrivada: "", activo: true, stock: "", stockNota: "", ofertaHasta: "", diferenciador: "", fotos: [], marca: "",
});
const nombreStock = (id) => NIVELES_STOCK.find((n) => n.id === id)?.nombre ?? "";

/**
 * @param propia  true: le habla al dueño de la marca; false: a la agencia
 */
export default function Productos({ client, lectura = false, propia = false, onCambio }) {
  const ids = useId();
  const [lista, setLista] = useState(null);
  const [inventario, setInventario] = useState(false);
  const [abierto, setAbierto] = useState(null);
  const [cambiado, setCambiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const m = await leerMercado(client.id);
      setLista(limpiarCatalogo(m?.catalogo ?? []));
      setInventario(Boolean(m?.inventario));
    } catch (e) {
      setLista([]);
      setAviso({ ok: false, texto: e.message });
    }
  }, [client.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const cambiar = (id, campo, valor) => { setLista((l) => l.map((p) => (p.id === id ? { ...p, [campo]: valor } : p))); setCambiado(true); };
  const anadir = () => { const p = VACIO(); setLista((l) => [...l, p]); setAbierto(p.id); setCambiado(true); };
  const quitar = (id) => { setLista((l) => l.filter((p) => p.id !== id)); setCambiado(true); };

  const guardar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const limpio = limpiarCatalogo(lista);
      const r = await guardarCatalogo(client.id, limpio, inventario || usaInventario(limpio));
      setLista(r.catalogo);
      setInventario(r.inventario);
      setCambiado(false);
      setAbierto(null);
      setAviso({ ok: true, texto: "Guardado. Todo lo que se escribe y se crea usa estos productos y estos precios." });
      onCambio?.();
    } catch (e) {
      setAviso({ ok: false, texto: e.message });
    }
    setOcupado(false);
  };

  if (!lista) return <p role="status" className="hint">Cargando los productos…</p>;

  return (
    <section className="productos" aria-labelledby={`${ids}-t`}>
      <div className="productos-cabecera">
        <div>
          <h3 id={`${ids}-t`} className="productos-titulo">{propia ? "Mis productos y servicios" : `Productos y servicios de ${client.name}`}</h3>
          <p className="hint">Con foto, precio y detalle. Los precios salen EXACTAMENTE como se escriben aquí; lo que no esté activo o esté agotado no se anuncia.</p>
        </div>
        {!lectura && (
          <button type="button" className="btn btn-secondary" onClick={anadir} disabled={ocupado || lista.length >= MAX_PRODUCTOS}>
            <Icon name="plus" size={16} /> Añadir
          </button>
        )}
      </div>
      <div aria-live="polite">{aviso && <p role={aviso.ok ? "status" : "alert"} className={`notice ${aviso.ok ? "notice-success" : "notice-error"}`}>{aviso.texto}</p>}</div>

      {!lista.length && <p className="empty-state-hint">Todavía no hay ninguno. Añade el primero: nombre, precio y una foto bastan para empezar.</p>}

      <ul className="productos-lista">
        {lista.map((p) => {
          const esAbierto = abierto === p.id;
          const k = `${ids}-${p.id}`;
          return (
            <li key={p.id} className="card productos-item" data-inactivo={!p.activo || p.stock === "agotado" || undefined}>
              <button type="button" className="productos-fila" aria-expanded={esAbierto} aria-controls={`${k}-c`} onClick={() => setAbierto(esAbierto ? null : p.id)}>
                <span className="productos-mini">{p.fotos?.[0] ? <img src={`/api/media/${p.fotos[0]}`} alt="" loading="lazy" /> : <Icon name="photo" size={20} />}</span>
                <span className="productos-texto">
                  <span className="productos-nombre">{p.nombre || "Sin nombre"}</span>
                  <span className="productos-meta">
                    {p.precio ? `${p.precio}${p.precioPrivado ? " · no se publica" : ""}` : "Sin precio"}
                    {p.oferta ? ` · ${p.oferta}` : ""}
                  </span>
                </span>
                {!p.activo ? <span className="chip">No se vende ahora</span> : p.stock ? <span className="chip" data-stock={p.stock}>{nombreStock(p.stock)}</span> : null}
                <Icon name="chevronDown" size={16} className="plegable-flecha" />
              </button>
              {esAbierto && (
                <div id={`${k}-c`} className="productos-cuerpo">
                  <div className="mercado-producto-fila">
                    <div className="field" style={{ flex: "2 1 220px" }}>
                      <label className="label" htmlFor={`${k}-n`}>Nombre</label>
                      <input id={`${k}-n`} className="input" value={p.nombre} maxLength={80} readOnly={lectura} onChange={(e) => cambiar(p.id, "nombre", e.target.value)} />
                    </div>
                    <div className="field" style={{ flex: "1 1 130px" }}>
                      <label className="label" htmlFor={`${k}-t`}>Es un</label>
                      <select id={`${k}-t`} className="input" value={p.tipo} disabled={lectura} onChange={(e) => cambiar(p.id, "tipo", e.target.value)}>
                        <option value="producto">Producto</option>
                        <option value="servicio">Servicio</option>
                      </select>
                    </div>
                  </div>
                  <div className="mercado-producto-fila">
                    <div className="field" style={{ flex: "1 1 150px" }}>
                      <label className="label" htmlFor={`${k}-p`}>Precio</label>
                      <input id={`${k}-p`} className="input" value={p.precio} maxLength={60} placeholder="$25 · Desde $40" readOnly={lectura} onChange={(e) => cambiar(p.id, "precio", e.target.value)} />
                      <label className="cerebro-casilla productos-casilla">
                        <input type="checkbox" checked={p.precioPrivado} disabled={lectura} onChange={(e) => cambiar(p.id, "precioPrivado", e.target.checked)} />
                        <span>No publicar el precio (se da por mensaje)</span>
                      </label>
                    </div>
                    <div className="field" style={{ flex: "1 1 220px" }}>
                      <label className="label" htmlFor={`${k}-o`}>Oferta de ahora (opcional)</label>
                      <input id={`${k}-o`} className="input" value={p.oferta} maxLength={160} placeholder="2 por $40 · 15 % esta semana" readOnly={lectura} onChange={(e) => cambiar(p.id, "oferta", e.target.value)} />
                      {p.oferta && <SelectorFecha value={p.ofertaHasta ?? ""} onChange={(d) => cambiar(p.id, "ofertaHasta", d || "")} etiqueta={`Fin de la oferta de ${p.nombre || "este producto"}`} vacio="Sin fecha de fin" prefijo="Hasta" />}
                    </div>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor={`${k}-b`}>Por qué lo compran</label>
                    <textarea id={`${k}-b`} className="input" rows={2} value={p.beneficios} maxLength={700} placeholder="Lo que resuelve o lo que más gusta" readOnly={lectura} onChange={(e) => cambiar(p.id, "beneficios", e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor={`${k}-d`}>Detalle</label>
                    <textarea id={`${k}-d`} className="input" rows={3} value={p.detalle} maxLength={1200} placeholder="Medidas, materiales, tallas, colores, sabores, qué incluye, garantía…" readOnly={lectura} onChange={(e) => cambiar(p.id, "detalle", e.target.value)} />
                  </div>
                  <div className="mercado-producto-fila">
                    <div className="field" style={{ flex: "1 1 180px" }}>
                      <label className="label" htmlFor={`${k}-s`}>¿Cuánto hay? (opcional)</label>
                      <select id={`${k}-s`} className="input" value={p.stock ?? ""} disabled={lectura} onChange={(e) => cambiar(p.id, "stock", e.target.value)} aria-describedby={`${k}-sh`}>
                        <option value="">Sin indicar</option>
                        {NIVELES_STOCK.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
                      </select>
                      <p id={`${k}-sh`} className="hint productos-ayuda">{NIVELES_STOCK.find((n) => n.id === p.stock)?.ayuda ?? "Si lo indicas, el plan no anuncia lo agotado y adelanta lo que se acaba."}</p>
                    </div>
                    {p.tipo === "producto" && (
                      <div className="field" style={{ flex: "1 1 180px" }}>
                        <label className="label" htmlFor={`${k}-m`}>Marca (si es de otra)</label>
                        <input id={`${k}-m`} className="input" value={p.marca ?? ""} maxLength={60} placeholder={`Vacío: es de ${client.name}`} readOnly={lectura} onChange={(e) => cambiar(p.id, "marca", e.target.value)} />
                      </div>
                    )}
                  </div>
                  <Suspense fallback={<p role="status" className="hint">Cargando las fotos…</p>}>
                    {(!lectura || p.fotos?.length > 0) && <FotosProducto client={client} producto={p} lectura={lectura} onCambiar={(fotos) => cambiar(p.id, "fotos", fotos)} />}
                  </Suspense>
                  <div className="field productos-privado">
                    <label className="label" htmlFor={`${k}-np`}><Icon name="lock" size={14} /> Nota privada</label>
                    <input id={`${k}-np`} className="input" value={p.notaPrivada} maxLength={300} placeholder="Costo, proveedor, unidades exactas… No sale en ninguna pieza." readOnly={lectura} onChange={(e) => cambiar(p.id, "notaPrivada", e.target.value)} />
                  </div>
                  {!lectura && (
                    <div className="mercado-producto-pie">
                      <label className="cerebro-casilla">
                        <input type="checkbox" checked={p.activo} onChange={(e) => cambiar(p.id, "activo", e.target.checked)} />
                        <span>Se vende ahora</span>
                      </label>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => quitar(p.id)}><Icon name="trash" size={14} /> Quitar</button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!lectura && cambiado && (
        <div className="productos-guardar">
          <span className="hint">Hay cambios sin guardar.</span>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar los productos"}</button>
        </div>
      )}
    </section>
  );
}
