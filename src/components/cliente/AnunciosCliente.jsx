import { lazy, Suspense, useId } from "react";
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
//   · Campañas       — el árbol campaña › conjunto › anuncio con el veredicto 3Q de cada fila, el interruptor de pausa
//                      y el panel 3Q (anuncios/ArbolCampanas.jsx).
//   · Números y plan — el plan de campañas del mes de ESTE cliente (pages/PlanCampanas.jsx con el cliente fijo) y, arriba,
//                      el atajo a sus números del negocio (Marca → Números del negocio).
//   · Informes       — el informe de anuncios para el cliente (anuncios/InformesAnuncios.jsx, en la página).
//
// Cada una en su chunk. La cuenta publicitaria se asigna en Anuncios → Campañas (la de la agencia), como siempre.
// ============================================================

const ArbolCampanas = lazy(() => import("../anuncios/ArbolCampanas"));
const PlanCampanas = lazy(() => import("../../pages/PlanCampanas"));
const InformesAnuncios = lazy(() => import("../anuncios/InformesAnuncios"));

const SUBPESTANAS = Object.freeze([
  ["campanas", "Campañas", "megaphone"],
  ["numeros", "Números y plan", "calculator"],
  ["informes", "Informes", "file"],
]);

/**
 * @param seccion  «campanas» | «numeros» | «informes» | null (la de entrada: campañas)
 * @param onIr     (pestaña, sub-sección) → navega
 */
export default function AnunciosCliente({ client, clients = [], slug = "", seccion = null, pulso = 0, yo = {}, onIr }) {
  const ids = useId();
  const actual = SUBPESTANAS.some(([id]) => id === seccion) ? seccion : "campanas";
  const clientId = client?.dbId || client?.id;
  return (
    <div className="subseccion anuncios-cliente">
      <BarraPestanas
        etiqueta={`Anuncios de ${client.name}`}
        pestanas={SUBPESTANAS}
        actual={actual}
        base={ids}
        clase="subpestanas"
        claseItem="subpestana"
        onElegir={(id) => onIr?.("anuncios", id)}
      />
      <div role="tabpanel" id={idDelPanel(ids)} aria-labelledby={idDePestana(ids, actual)} className="subseccion-panel">
        <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
          {actual === "campanas" && (
            <ArbolCampanas key={clientId} client={client} slug={slug} yo={yo} onIrACuenta={() => navegar("/campanas")} />
          )}
          {actual === "numeros" && (
            <>
              <p className="hint" style={{ margin: "0 0 var(--sp-3)" }}>
                El plan sale de los números del negocio: el ticket, los costos y la meta.{" "}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navegar(construirRuta({ cliente: slug || clientId, pestana: "marca", seccion: "negocio" }))}>
                  <Icon name="calculator" size={14} /> Ver los números del negocio
                </button>
              </p>
              <PlanCampanas key={clientId} clients={clients} pulso={pulso} yo={yo} clienteFijo={clientId} />
            </>
          )}
          {actual === "informes" && (
            <InformesAnuncios key={clientId} clientId={clientId} cliente={client} soloLectura={Boolean(yo?.soloLectura)} enLinea />
          )}
        </Suspense>
      </div>
    </div>
  );
}
