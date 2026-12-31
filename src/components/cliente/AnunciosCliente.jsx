import { lazy, Suspense, useCallback, useEffect, useId, useState } from "react";
import * as api from "../../lib/anunciosApi";
import SelectorCuenta from "../anuncios/SelectorCuenta";
import { useCuentas } from "../../hooks/useCuentas";
import BarraPestanas from "../BarraPestanas";
import Icon from "../Icon";
import { idDePestana, idDelPanel } from "../../lib/pestanas";
import { construirRuta, navegar } from "../../lib/rutas";
import "./cliente.css";
// Los estilos del informe de anuncios viven con la página de Campañas.
import "../../pages/Campanas.css";

// ============================================================
// La pestaña «Anuncios» de un cliente: sus anuncios de Meta como el Ads Manager (plan de la agencia, «Anuncios»)
//
//   · Paso a paso    — el recorrido de cinco pasos (números, presupuesto, plan, crear, mejorar) con lo que falta en
//                      cada uno y un botón a la pestaña que toca (anuncios/RecorridoAnuncios.jsx). Es la de ENTRADA
//                      mientras el recorrido no esté completo; después, Campañas (se recuerda en este navegador).
//   · Campañas       — el árbol campaña › conjunto › anuncio con el veredicto 3Q de cada fila, el interruptor de pausa
//                      y el panel 3Q (anuncios/ArbolCampanas.jsx).
//   · Crear          — borradores, «Nueva campaña» (borrador / en Meta en pausa / lanzar) y los mejores anuncios para
//                      recrearlos (anuncios/CrearAnuncios.jsx). La pestaña dice cuántos borradores hay.
//   · Números y plan — el plan de campañas del mes de ESTE cliente (pages/PlanCampanas.jsx con el cliente fijo) y, arriba,
//                      el atajo a sus números del negocio (Marca → Números del negocio).
//   · Informes       — el informe de anuncios para el cliente (anuncios/InformesAnuncios.jsx, en la página).
//
// Cada una en su chunk. La cuenta publicitaria se asigna en Anuncios → Campañas (la de la agencia), como siempre.
// ============================================================

const RecorridoAnuncios = lazy(() => import("../anuncios/RecorridoAnuncios"));
const ArbolCampanas = lazy(() => import("../anuncios/ArbolCampanas"));
const CrearAnuncios = lazy(() => import("../anuncios/CrearAnuncios"));
const PlanCampanas = lazy(() => import("../../pages/PlanCampanas"));
const InformesAnuncios = lazy(() => import("../anuncios/InformesAnuncios"));

const SUBPESTANAS = Object.freeze([
  ["pasos", "Paso a paso", "list"],
  ["campanas", "Campañas", "megaphone"],
  ["crear", "Crear", "plus"],
  ["numeros", "Números y plan", "calculator"],
  ["informes", "Informes", "file"],
]);

// El recorrido completo de un cliente, recordado en este navegador: con él, la pestaña entra por Campañas.
const CLAVE_COMPLETO = "anuncios:recorrido:";
const estaCompleto = (id) => { try { return localStorage.getItem(CLAVE_COMPLETO + id) === "1"; } catch { return false; } };
const recordarCompleto = (id, si) => { try { if (si) localStorage.setItem(CLAVE_COMPLETO + id, "1"); else localStorage.removeItem(CLAVE_COMPLETO + id); } catch { /* sin almacenamiento: entra por el recorrido */ } };

/**
 * @param seccion  «pasos» | «campanas» | «crear» | «numeros» | «informes» | null (la de entrada: el paso a paso
 *                 mientras no esté completo; después, campañas)
 * @param onIr     (pestaña, sub-sección) → navega
 */
export default function AnunciosCliente({ client, clients = [], slug = "", seccion = null, pulso = 0, yo = {}, onIr }) {
  const ids = useId();
  const clientId = client?.dbId || client?.id;
  const actual = SUBPESTANAS.some(([id]) => id === seccion) ? seccion : estaCompleto(clientId) ? "campanas" : "pasos";
  const alCompletar = useCallback((si) => recordarCompleto(clientId, si), [clientId]);
  // Con varias cuentas publicitarias (0111), en cuál se trabaja: al cambiarla, la pantalla de dentro se monta de nuevo.
  const cuentas = useCuentas(clientId, pulso);
  const clave = `${clientId}|${cuentas.clave}`;
  // Cuántos borradores hay, para la pestaña «Crear» (y al volver de guardar uno, lo dice Crear).
  const [nBorradores, setNBorradores] = useState(0);
  useEffect(() => {
    let vivo = true;
    api.borradores(clientId).then((l) => vivo && setNBorradores(l.length)).catch(() => {});
    return () => { vivo = false; };
  }, [clientId, pulso, cuentas.clave]);
  const alContar = useCallback((n) => setNBorradores(n), []);
  const pestanas = SUBPESTANAS.map((p) => (p[0] === "crear" && nBorradores ? [...p, `${nBorradores} ${nBorradores === 1 ? "borrador" : "borradores"}`] : p));
  return (
    <div className="subseccion anuncios-cliente">
      <BarraPestanas
        etiqueta={`Anuncios de ${client.name}`}
        pestanas={pestanas}
        actual={actual}
        base={ids}
        clase="subpestanas"
        claseItem="subpestana"
        onElegir={(id) => onIr?.("anuncios", id)}
      />
      <div role="tabpanel" id={idDelPanel(ids)} aria-labelledby={idDePestana(ids, actual)} className="subseccion-panel">
        <SelectorCuenta {...cuentas} />
        {!cuentas.lista ? <p role="status" className="hint">Cargando…</p> : <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
          {actual === "pasos" && (
            <RecorridoAnuncios key={clave} client={client} pulso={pulso} onIr={onIr} onCompleto={alCompletar} />
          )}
          {actual === "campanas" && (
            <ArbolCampanas key={clave} client={client} slug={slug} yo={yo} onIrACuenta={() => navegar("/campanas")} />
          )}
          {actual === "crear" && (
            <CrearAnuncios key={clave} client={client} slug={slug} yo={yo} pulso={pulso} onBorradores={alContar} />
          )}
          {actual === "numeros" && (
            <>
              <p className="hint" style={{ margin: "0 0 var(--sp-3)" }}>
                El plan sale de los números del negocio: el ticket, los costos y la meta.{" "}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navegar(construirRuta({ cliente: slug || clientId, pestana: "marca", seccion: "negocio" }))}>
                  <Icon name="calculator" size={14} /> Ver los números del negocio
                </button>
              </p>
              <PlanCampanas key={clave} clients={clients} pulso={pulso} yo={yo} clienteFijo={clientId} />
            </>
          )}
          {actual === "informes" && (
            <InformesAnuncios key={clave} clientId={clientId} cliente={client} soloLectura={Boolean(yo?.soloLectura)} enLinea />
          )}
        </Suspense>}
      </div>
    </div>
  );
}
