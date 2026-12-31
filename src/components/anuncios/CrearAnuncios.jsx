import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { cuentaEnUso } from "../../lib/cuentaActiva";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import { revisionCampanas } from "../../lib/revision3qApi";
import { armarArbol, mejoresAnuncios } from "../../lib/arbolCampanas";
import { formatoMoneda } from "../../lib/anuncios";
import { etapaCiclo } from "../../lib/cicloVentas";
import { construirRuta, navegar } from "../../lib/rutas";
import { zonaDelEspacio } from "../../lib/zona";

// ============================================================
// Anuncios → Crear (la pestaña Anuncios del cliente)
//
//   · Los BORRADORES de campaña («Borrador en el calendario», 0086): seguir o borrar. Los ve todo el equipo.
//   · «Nueva campaña»: el editor en tres columnas (AsistenteCampana.jsx), que guarda de borrador, en Meta en pausa o
//     lanzada (sólo quien puede lanzar, y escribiendo ACTIVAR con lo que se gasta delante).
//   · «¿A quién no le estás hablando?»: el cuadro persona × mensaje (CuadroPersonas.jsx, lazy), con los huecos y sus
//     ideas. Se arma con D1, así que sale también sin cuenta publicitaria.
//   · Los MEJORES ANUNCIOS de la cuenta (la revisión 3Q, últimos 30 días): «Recrear» abre el lote de anuncios del
//     Estudio con lo que hay que hacer y la etapa de su campaña, como los botones del Q3.
//
// Sin cuenta publicitaria asignada, los borradores se ven pero no se siguen: el editor necesita la moneda, la zona y
// el mínimo diario de la cuenta.
// ============================================================

const AsistenteCampana = lazy(() => import("./AsistenteCampana"));
const LoteACampana = lazy(() => import("./LoteACampana"));
const PublicosMeta = lazy(() => import("./PublicosMeta"));
const CuadroPersonas = lazy(() => import("./CuadroPersonas"));

const cuando = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short", timeZone: zonaDelEspacio() });
};

export default function CrearAnuncios({ client, slug = "", yo = {}, pulso = 0, onBorradores = null }) {
  const clientId = client?.dbId || client?.id;
  const soloLectura = Boolean(yo?.soloLectura);
  const puedeLanzar = yo?.rol === "admin" || Boolean(yo?.puedeLanzar);
  const [cuenta, setCuenta] = useState(undefined);
  const [borradores, setBorradores] = useState(null);
  const [mejores, setMejores] = useState(null);
  const [moneda, setMoneda] = useState("USD");
  const [editando, setEditando] = useState(null);
  const [borrar, setBorrar] = useState("");
  const [aviso, setAviso] = useState("");
  // Tras crear una campaña: qué quedó en Meta, qué no y qué falta a mano (lo que volvió a leer el servidor).
  const [quedo, setQuedo] = useState(null);
  const [fallo, setFallo] = useState("");
  const [conLote, setConLote] = useState(false);

  const leerBorradores = useCallback(async () => {
    try {
      const l = await api.borradores(clientId);
      setBorradores(l);
      onBorradores?.(l.length);
    } catch (e) { setBorradores([]); setFallo(e.message); }
  }, [clientId, onBorradores]);

  useEffect(() => {
    let vivo = true;
    api.estadoAnuncios()
      .then((e) => vivo && setCuenta(cuentaEnUso(e.cuentas, clientId)))
      .catch(() => vivo && setCuenta(null));
    return () => { vivo = false; };
  }, [clientId]);

  useEffect(() => { void leerBorradores(); }, [leerBorradores, pulso]);

  // Los mejores anuncios: sólo con cuenta (la revisión lee Meta).
  useEffect(() => {
    if (!cuenta) { setMejores(cuenta === null ? [] : null); return undefined; }
    let vivo = true;
    revisionCampanas(clientId)
      .then((r) => {
        if (!vivo) return;
        setMoneda(r?.cuenta?.moneda || cuenta.moneda || "USD");
        setMejores(mejoresAnuncios(armarArbol({ revision: r, cuenta: r?.cuenta?.externoId ?? "" })));
      })
      .catch(() => vivo && setMejores([]));
    return () => { vivo = false; };
  }, [cuenta, clientId]);

  // ?borrador=<id> (lo deja el plan de campañas al armar uno): se abre solo, una vez, y se quita de la dirección.
  useEffect(() => {
    if (!cuenta || !borradores) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("borrador");
    if (!id) return;
    q.delete("borrador");
    const resto = q.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${resto ? `?${resto}` : ""}`);
    const d = borradores.find((x) => x.id === id);
    if (d) { setAviso(""); setEditando({ inicial: d.borrador, borradorId: d.id, origen: d.origen }); }
  }, [cuenta, borradores]);

  const recrear = (m) => {
    const q = new URLSearchParams({ lote: "anuncios" });
    const etapa = etapaCiclo(m.etapa);
    if (etapa) q.set("etapa", etapa.id);
    if (etapa?.niveles?.length) q.set("niveles", etapa.niveles.join(","));
    const pide = `Versiones nuevas del anuncio ganador «${m.nombre}»${m.titulo ? ` («${m.titulo}»)` : ""} de la campaña «${m.campana}»: la misma idea con otra pieza y otro gancho.`;
    q.set("pide", pide.slice(0, 400));
    navegar(`${construirRuta({ cliente: slug || clientId, pestana: "crear", seccion: "galeria" })}?${q}`);
  };

  const quitar = async (id) => {
    try {
      await api.borrarBorrador(clientId, id);
      setBorrar("");
      setAviso("Borrador borrado.");
      void leerBorradores();
    } catch (e) { setFallo(e.message); }
  };

  const rutaLoMejor = useMemo(() => construirRuta({ cliente: slug || clientId, pestana: "referencias", seccion: "inspiracion" }), [slug, clientId]);

  if (editando && cuenta) {
    return (
      <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
        <AsistenteCampana
          key={editando.borradorId || "nueva"}
          clientId={clientId} cuenta={cuenta} cliente={client?.name ?? ""} inicial={editando.inicial} borradorId={editando.borradorId}
          origen={editando.origen ?? ""} puedeLanzar={puedeLanzar} rutaLoMejor={rutaLoMejor}
          onCerrar={() => { setEditando(null); void leerBorradores(); }}
          onGuardado={({ cerrar, aviso: texto, campana }) => {
            void leerBorradores();
            if (cerrar) { setEditando(null); if (texto) setAviso(texto); setQuedo(campana?.comprobacion ?? null); }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="crear-anuncios">
      {cuenta === null && (
        <p className="notice" role="note">
          <Icon name="info" size={16} /> {client?.name} todavía no tiene cuenta publicitaria asignada: los borradores se ven, pero para armar
          o seguir una campaña hace falta la cuenta (Anuncios → Campañas de la agencia).{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navegar("/campanas")}>Asignar la cuenta</button>
        </p>
      )}
      {aviso && <p role="status" className="notice notice-ok">{aviso}</p>}
      {quedo && (
        <section className="crear-quedo" role="region" aria-label="Así quedó en Meta">
          <h3 className="crear-quedo-titulo">Así quedó en Meta</h3>
          {[
            ["quedo", "Quedó como lo pediste", "checkCircle", quedo.quedo],
            ["no", "No quedó: arréglalo a mano", "alert", quedo.noQuedo],
            ["mano", "Te falta hacer a mano", "list", quedo.aMano],
          ].filter(([, , , lista]) => lista?.length).map(([clave, titulo, icono, lista]) => (
            <div key={clave} className={`crear-quedo-grupo crear-quedo-${clave}`}>
              <p className="crear-quedo-nombre"><Icon name={icono} size={16} /> {titulo}</p>
              <ul>{lista.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          ))}
          <button type="button" className="btn btn-sm" onClick={() => setQuedo(null)}>Entendido</button>
        </section>
      )}
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}

      <section className="card crear-anuncios-bloque" aria-labelledby="crear-borradores">
        <div className="crear-anuncios-cabeza">
          <h2 id="crear-borradores" className="crear-anuncios-titulo">Borradores</h2>
          {!soloLectura && (
            <button type="button" className="btn btn-secondary btn-sm" aria-expanded={conLote} onClick={() => setConLote((x) => !x)}>
              <Icon name="image" size={14} /> Con varias piezas
            </button>
          )}
          {!soloLectura && (
            <button type="button" className="btn btn-primary btn-sm" disabled={!cuenta} onClick={() => { setAviso(""); setQuedo(null); setEditando({ inicial: null, borradorId: null }); }}>
              <Icon name="plus" size={14} /> Nueva campaña
            </button>
          )}
        </div>
        {conLote && (
          <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
            <LoteACampana clientId={clientId} onCancelar={() => setConLote(false)}
              onListo={(d, avisos) => { setConLote(false); setAviso(["Borrador armado.", ...avisos].join(" ")); void leerBorradores(); if (cuenta) setEditando({ inicial: d.borrador, borradorId: d.id, origen: d.origen }); }} />
          </Suspense>
        )}
        {borradores === null ? <p className="hint" role="status">Cargando…</p> : !borradores.length ? (
          <p className="hint">No hay borradores. Lo que armes y guardes como «Borrador en el calendario» queda aquí, para seguirlo aquí o desde Claude.</p>
        ) : (
          <ul className="crear-anuncios-lista">
            {borradores.map((d) => (
              <li key={d.id}>
                <div>
                  <strong>{d.nombre}</strong>
                  <span className="hint">
                    {d.borrador?.anuncios?.length ?? 0} {d.borrador?.anuncios?.length === 1 ? "anuncio" : "anuncios"}
                    {" · "}{d.cambiadoPor ? `${d.cambiadoPor}, ` : ""}{cuando(d.cambiado)}
                  </span>
                </div>
                {!soloLectura && (borrar === d.id ? (
                  <span className="crear-anuncios-botones">
                    <span className="hint">¿Borrarlo?</span>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => quitar(d.id)}>Sí, borrar</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorrar("")}>No</button>
                  </span>
                ) : (
                  <span className="crear-anuncios-botones">
                    <button type="button" className="btn btn-secondary btn-sm" disabled={!cuenta}
                      onClick={() => { setAviso(""); setEditando({ inicial: d.borrador, borradorId: d.id, origen: d.origen }); }}>
                      <Icon name="pencil" size={14} /> Seguir
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Borrar el borrador «${d.nombre}»`} onClick={() => setBorrar(d.id)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card crear-anuncios-bloque" aria-labelledby="crear-cuadro">
        <h2 id="crear-cuadro" className="crear-anuncios-titulo">¿A quién no le estás hablando?</h2>
        <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
          <CuadroPersonas key={clientId} clientId={clientId} slug={slug} soloLectura={soloLectura} pulso={pulso} />
        </Suspense>
      </section>

      {cuenta && (
        <section className="card crear-anuncios-bloque" aria-labelledby="crear-publicos">
          <h2 id="crear-publicos" className="crear-anuncios-titulo">Públicos</h2>
          <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
            <PublicosMeta key={clientId} clientId={clientId} soloLectura={soloLectura} />
          </Suspense>
        </section>
      )}

      {cuenta && (
        <section className="card crear-anuncios-bloque" aria-labelledby="crear-mejores">
          <h2 id="crear-mejores" className="crear-anuncios-titulo">Los mejores anuncios (30 días)</h2>
          <p className="hint">Los que traen resultados al mejor costo frente al número mágico. «Recrear» hace versiones nuevas en el Estudio.</p>
          {mejores === null ? <p className="hint" role="status">Leyendo la cuenta…</p> : !mejores.length ? (
            <p className="hint">Todavía no hay anuncios con resultados suficientes para compararlos.</p>
          ) : (
            <ol className="crear-mejores">
              {mejores.map((m, i) => (
                <li key={m.id}>
                  <span className="crear-mejores-n" aria-hidden="true">{i + 1}</span>
                  {m.miniatura ? <img src={m.miniatura} alt="" loading="lazy" /> : <span className="crear-mejores-sin"><Icon name="image" size={18} /></span>}
                  <div>
                    <strong>{m.nombre}</strong>
                    <span className="hint">{m.campana}</span>
                    <span className="crear-mejores-cifras" data-tono={m.tono || undefined}>
                      {m.resultados} {m.nombreResultado} · {formatoMoneda(m.costo, moneda)} cada uno{m.veces != null ? ` · ${String(m.veces).replace(".", ",")} × el número mágico` : ""}
                    </span>
                  </div>
                  {!soloLectura && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => recrear(m)}>
                      <Icon name="refresh" size={14} /> Recrear
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
