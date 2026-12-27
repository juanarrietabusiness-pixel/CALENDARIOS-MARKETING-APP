import { EsteCliente } from "../../lib/sesionActual";
import { useEffect, useId, useRef, useState } from "react";
import { Plegable } from "./editorPublicacion";
import { leerMercado } from "../../lib/mercado";
import { NIVELES_CONSCIENCIA } from "../../lib/consciencia";
import { PILARES, SUBTIPOS_MALETAS, pilarDe, nombreDePilar, productosDelPost, conProductos } from "../../lib/pilares";

// ============================================================
// «Tipo de contenido» en el panel de una publicación
//
// Qué información lleva (el tipo: Anuncio, Beneficios, Servicios,
// Educativo, Diferenciador, 7 maletas), de qué producto del catálogo, a qué
// nivel de consciencia le habla y a quién (perfil y deseo del estudio de
// mercado). Lo pone «Planificar mes» con la matriz; aquí se ve y se cambia.
// La IA lo lee al escribir la idea, el guion y la descripción, y «Crear con
// IA» escoge con él el estilo de la marca.
// ============================================================

// El catálogo y el estudio, una vez por cliente mientras la página está abierta, y SÓLO al abrir «Tipo de contenido»:
// lo que se necesita de ellos sale de estudioMercado.js (16,5 kB comprimidos) y el panel de una publicación se abre a
// cada rato sin tocar esto. Se guarda ya resumido: los productos activos y lo general del estudio.
const cache = new Map();
function useMercado(clienteId, activo) {
  const [m, setM] = useState(() => cache.get(clienteId) ?? null);
  useEffect(() => {
    if (!clienteId || !activo) return undefined;
    if (cache.has(clienteId)) { setM(cache.get(clienteId)); return undefined; }
    let vivo = true;
    Promise.all([leerMercado(clienteId), import("../../lib/estudioMercado")])
      .then(([r, em]) => {
        const v = { productos: em.productosActivos(r?.catalogo ?? []), general: em.limpiarEstudio(r?.estudio)?.general ?? null, inventario: Boolean(r?.inventario) };
        cache.set(clienteId, v);
        if (vivo) setM(v);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [clienteId, activo]);
  return m;
}

/** ¿Se abrió alguna vez el plegable que contiene `ref`? (es un <details>: se escucha su «toggle»). */
function useAbiertoAlgunaVez(ref) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    const d = ref.current?.closest("details");
    if (!d) { setAbierto(true); return undefined; }
    const mirar = () => { if (d.open) setAbierto(true); };
    mirar();
    d.addEventListener("toggle", mirar);
    return () => d.removeEventListener("toggle", mirar);
  }, [ref]);
  return abierto;
}

export function TipoContenido({ form, sf, clienteId, lectura = false }) {
  const ids = useId();
  const cuerpo = useRef(null);
  const mercado = useMercado(clienteId, useAbiertoAlgunaVez(cuerpo));
  const productos = mercado?.productos ?? [];
  const general = mercado?.general;
  const pilar = pilarDe(form.pilar);
  const resumen = pilar ? [nombreDePilar(form.pilar, form.pilarSub), form.producto].filter(Boolean).join(" · ") : "Sin tipo";
  // Varios a la vez (una pieza puede hablar de un kit o de «los tres más vendidos»): el primero que se escoge es el
  // principal (`productoId`, el que usa la matriz) y van todos en `productoIds`.
  const elegidos = productosDelPost(form).filter((id) => productos.some((p) => p.id === id));
  const perdido = Boolean(form.producto) && productos.length > 0 && !elegidos.length;
  const alternar = (id) => {
    const c = conProductos(elegidos.includes(id) ? elegidos.filter((x) => x !== id) : [...elegidos, id], productos);
    sf("productoId", c.productoId);
    sf("productoIds", c.productoIds);
    sf("producto", c.producto);
  };

  return (
    <Plegable titulo="Tipo de contenido" icono="bulb" resumen={resumen}>
      <div className="tipo-contenido" ref={cuerpo}>
        <div className="field">
          <label className="label" htmlFor={`${ids}-t`}>Tipo</label>
          <select id={`${ids}-t`} className="input" value={pilar?.id ?? ""} disabled={lectura}
            onChange={(e) => { sf("pilar", e.target.value); if (e.target.value !== "maletas") sf("pilarSub", ""); }}>
            <option value="">Sin tipo</option>
            {PILARES.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          {pilar && <p className="hint">Lleva: {pilar.datos}.</p>}
        </div>
        {pilar?.id === "maletas" && (
          <div className="field">
            <label className="label" htmlFor={`${ids}-s`}>Maleta</label>
            <select id={`${ids}-s`} className="input" value={form.pilarSub || ""} disabled={lectura} onChange={(e) => sf("pilarSub", e.target.value)}>
              <option value="">Sin elegir</option>
              {SUBTIPOS_MALETAS.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <span className="label" id={`${ids}-p`}>Productos o servicios</span>
          {productos.length > 0 && (
            <div role="group" aria-labelledby={`${ids}-p`} style={{ display: "flex", flexWrap: "wrap", gap: "var(--sp-1)" }}>
              {productos.map((p) => {
                const n = elegidos.indexOf(p.id);
                return (
                  <button key={p.id} type="button" className="filter-chip" style={{ minHeight: "var(--tap-sm)" }} aria-pressed={n >= 0} disabled={lectura} onClick={() => alternar(p.id)}
                    title={n === 0 && elegidos.length > 1 ? "El principal (el primero que escogiste)" : undefined}>
                    {p.nombre}{p.precio ? ` · ${p.precio}` : ""}{mercado?.inventario && p.stock === "agotado" ? " · agotado" : ""}
                  </button>
                );
              })}
            </div>
          )}
          {perdido && <p className="hint">{form.producto} ya no está en el catálogo.</p>}
          {elegidos.length > 1 && <p className="hint">Salen {elegidos.length} productos en la imagen: van las fotos reales de todos.</p>}
          {!mercado && <p className="hint" role="status">Cargando el catálogo…</p>}
          {mercado && !productos.length && <p className="hint">{EsteCliente()} no tiene catálogo todavía (Cerebro → Estudio de mercado).</p>}
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-n`}>Nivel de consciencia</label>
          <select id={`${ids}-n`} className="input" value={form.nivel || ""} disabled={lectura} onChange={(e) => sf("nivel", e.target.value)}>
            <option value="">Sin definir</option>
            {NIVELES_CONSCIENCIA.map((n) => <option key={n.clave} value={n.clave}>{n.nombre}</option>)}
          </select>
        </div>
        {(general?.perfiles?.length > 0 || form.perfil) && (
          <div className="field">
            <label className="label" htmlFor={`${ids}-pf`}>A quién le habla</label>
            <select id={`${ids}-pf`} className="input" value={form.perfil || ""} disabled={lectura} onChange={(e) => sf("perfil", e.target.value)}>
              <option value="">Sin elegir</option>
              {[...new Set([...(general?.perfiles ?? []).map((p) => p.nombre), form.perfil].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        )}
        {(general?.deseos?.length > 0 || form.deseo) && (
          <div className="field">
            <label className="label" htmlFor={`${ids}-d`}>Qué lo mueve</label>
            <select id={`${ids}-d`} className="input" value={form.deseo || ""} disabled={lectura} onChange={(e) => sf("deseo", e.target.value)}>
              <option value="">Sin elegir</option>
              {[...new Set([...(general?.deseos ?? []).map((d) => d.deseo), form.deseo].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        )}
      </div>
    </Plegable>
  );
}
