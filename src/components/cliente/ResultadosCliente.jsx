import { lazy, Suspense, useId } from "react";
import BarraPestanas from "../BarraPestanas";
import { idDePestana, idDelPanel } from "../../lib/pestanas";
import "./cliente.css";
import SelectorCuenta from "../anuncios/SelectorCuenta";
import { useCuentas } from "../../hooks/useCuentas";
import { apagada } from "../../lib/sesionActual";

// ============================================================
// La pestaña «Resultados» de un cliente, con sus dos sub-secciones (curso de campañas, entrega 5)
//
//   · Redes    — lo de siempre (pages/Resultados.jsx): lo que pasó después de publicar en sus redes.
//   · Anuncios — la REVISIÓN 3Q de lo que corre en su cuenta del Ads Manager (anuncios/Revision3Q.jsx): el número
//                mágico frente a lo real, cada campaña con su etapa y qué hacer. Abrirla cuenta como «revisada» para Mi
//                día. Al cliente no se le enseña nada de esto.
//
// Cada una en su chunk: la revisión no se descarga hasta que se abre.
// ============================================================

const Redes = lazy(() => import("../../pages/Resultados"));
const Revision3Q = lazy(() => import("../anuncios/Revision3Q"));

const SUBPESTANAS_RESULTADOS = Object.freeze([
  ["redes", "Redes", "chart"],
  ["anuncios", "Anuncios", "megaphone"],
]);

/**
 * @param seccion  «redes» | «anuncios» | null (la de entrada: redes)
 * @param onIr     (pestaña, sub-sección) → navega
 */
export default function ResultadosCliente({ client, seccion = null, pulso = 0, yo = {}, onIr, onPersistClient }) {
  const ids = useId();
  // Sin anuncios en su plan (0092), sólo redes.
  const sinAnuncios = apagada("anuncios");
  const actual = seccion === "anuncios" && !sinAnuncios ? "anuncios" : "redes";
  return (
    <div className="subseccion resultados-cliente">
      <BarraPestanas
        etiqueta={`Resultados de ${client.name}`}
        pestanas={sinAnuncios ? SUBPESTANAS_RESULTADOS.filter(([id]) => id !== "anuncios") : SUBPESTANAS_RESULTADOS}
        actual={actual}
        base={ids}
        clase="subpestanas"
        claseItem="subpestana"
        onElegir={(id) => onIr?.("resultados", id)}
      />
      <div role="tabpanel" id={idDelPanel(ids)} aria-labelledby={idDePestana(ids, actual)} className="subseccion-panel">
        <Suspense fallback={<p role="status" className="hint">Cargando…</p>}>
          {actual === "redes" && <Redes client={client} pulso={pulso} onPersistClient={onPersistClient} />}
          {actual === "anuncios" && <RevisionDeSuCuenta client={client} pulso={pulso} esAdmin={yo?.rol === "admin"} soloLectura={Boolean(yo?.soloLectura)} />}
        </Suspense>
      </div>
    </div>
  );
}

/** La revisión 3Q, de la cuenta publicitaria escogida (con una sola, no se escoge nada). */
function RevisionDeSuCuenta({ client, pulso, ...resto }) {
  const cuentas = useCuentas(client.dbId || client.id, pulso);
  if (!cuentas.lista) return <p role="status" className="hint">Cargando…</p>;
  return (
    <>
      <SelectorCuenta {...cuentas} />
      <Revision3Q key={`${client.id}|${cuentas.clave}`} client={client} {...resto} />
    </>
  );
}
