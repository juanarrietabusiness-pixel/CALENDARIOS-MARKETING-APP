import { useEffect, useState } from "react";
import Icon from "./Icon";
import { BotonAvisar, BotonAyuda } from "./Ayuda";
import * as db from "../lib/db";
import { formatoUSD } from "../lib/configIA";
import { empresaActual } from "../lib/sesionActual";

/** «Tu plan y ayuda» de una empresa (0095): cuánto lleva de IA este mes, pedir una recarga y a quién escribir. */
export default function PlanYAyuda({ pulso = 0 }) {
  const [consumo, setConsumo] = useState(null);
  useEffect(() => {
    let vivo = true;
    db.loadConsumoIA("").then((c) => vivo && setConsumo(c), () => {});
    return () => { vivo = false; };
  }, [pulso]);
  const plan = consumo?.plataforma ?? null;
  const limite = plan ? plan.limite ?? plan.credito + (plan.extra || 0) : 0;
  return (
    <section id="plan" className="ajustes-seccion" aria-labelledby="ajustes-plan">
      <h2 className="ajustes-titulo" id="ajustes-plan"><Icon name="chart" size={18} /> Tu plan y ayuda</h2>
      <p className="ajustes-intro">Lo que haces con tu Claude va por tu cuenta de Claude. Estos créditos son para lo que crea el calendario: imágenes, voz, música o textos.</p>
      {plan && (
        <>
          <p style={{ marginBottom: "var(--sp-2)" }}>
            Este mes llevas <strong>{formatoUSD(consumo.total)}</strong> de <strong>{formatoUSD(limite)}</strong>
            {plan.extra > 0 ? ` (con una recarga de ${formatoUSD(plan.extra)})` : ""}. Se renueva el día 1.
          </p>
          <BotonAvisar motivo="recarga" className="btn btn-secondary btn-sm">Pedir una recarga</BotonAvisar>
        </>
      )}
      <div style={{ marginTop: "var(--sp-4)", display: "flex", gap: "var(--sp-2)", flexWrap: "wrap", alignItems: "flex-start" }}>
        <BotonAvisar motivo="ayuda" pregunta="¿Con qué te ayudamos?" className="btn btn-secondary btn-sm">Pedir ayuda</BotonAvisar>
        <BotonAyuda texto={`Hola, soy de ${empresaActual() || "una empresa del calendario"}. Necesito ayuda.`} />
      </div>
      <p className="hint" style={{ marginTop: "var(--sp-3)" }}><a href="/privacidad">Privacidad</a> · <a href="/terminos">Términos</a> · <a href="/borrar-datos">Borrar mis datos</a></p>
    </section>
  );
}
