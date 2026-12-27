import { useEffect, useState } from "react";
import "../pages/Plataforma.css";
import Icon from "./Icon";
import { BotonAvisar, BotonAyuda } from "./Ayuda";
import * as db from "../lib/db";
import { formatoUSD } from "../lib/configIA";
import { empresaActual } from "../lib/sesionActual";
import { leerMiPlan } from "../lib/ayudaApi";
import { LIMITES, diaEnPalabras, precioDelPlan } from "../lib/planes";

/** «Tu plan y ayuda» de una empresa (0095): cuánto lleva de IA este mes, pedir una recarga y a quién escribir. */
export default function PlanYAyuda({ pulso = 0 }) {
  const [consumo, setConsumo] = useState(null);
  useEffect(() => {
    let vivo = true;
    db.loadConsumoIA("").then((c) => vivo && setConsumo(c), () => {});
    return () => { vivo = false; };
  }, [pulso]);
  const [suscripcion, setSuscripcion] = useState(null);
  useEffect(() => {
    let vivo = true;
    leerMiPlan().then((s) => vivo && setSuscripcion(s), () => {});
    return () => { vivo = false; };
  }, [pulso]);
  const plan = consumo?.plataforma ?? null;
  const limite = plan ? plan.limite ?? plan.credito + (plan.extra || 0) : 0;
  return (
    <section id="plan" className="ajustes-seccion" aria-labelledby="ajustes-plan">
      <h2 className="ajustes-titulo" id="ajustes-plan"><Icon name="chart" size={18} /> Tu plan y ayuda</h2>
      <p className="ajustes-intro">Lo que haces con tu Claude va por tu cuenta de Claude. Estos créditos son para lo que crea el calendario: imágenes, voz, música o textos.</p>
      {suscripcion && <MiPlan s={suscripcion} />}
      {plan && limite > 0 && consumo.total >= 0.8 * limite && (
        <p className="notice notice-warn" role="status" style={{ display: "block" }}>
          {consumo.total >= limite ? "Se acabaron tus créditos de IA de este mes. Tu Claude sigue funcionando igual." : "Te queda poco: ya usaste más del 80 % de tus créditos de IA de este mes."}
        </p>
      )}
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

/** El plan que paga (0098): qué incluye, cuánto lleva usado, hasta cuándo y cómo pagar. Sin plan puesto, nada. */
function MiPlan({ s }) {
  if (!s.plan) return null;
  const { plan, pagaHasta, estado } = s;
  const hasta = pagaHasta ? diaEnPalabras(pagaHasta) : "";
  const conLimite = LIMITES.filter((l) => s.limites[l.id] > 0);
  return (
    <div className="card" style={{ marginBottom: "var(--sp-4)", padding: "var(--sp-4)" }}>
      <p style={{ marginBottom: "var(--sp-2)" }}><strong>{plan.nombre}</strong> · {precioDelPlan(plan)}</p>
      {plan.descripcion && <p className="hint">{plan.descripcion}</p>}
      {conLimite.length > 0 && <ul className="plataforma-lista" style={{ margin: "var(--sp-2) 0" }}>{conLimite.map((l) => <li key={l.id}>{s.uso[l.id]} de {s.limites[l.id]} {s.limites[l.id] === 1 ? l.uno : l.varios}</li>)}</ul>}
      {hasta && (
        <p className={estado === "al-dia" ? "hint" : "notice notice-warn"} style={{ display: "block" }}>
          {estado === "al-dia" ? `Pagado hasta el ${hasta}.` : estado === "por-vencer" ? `Se paga antes del ${hasta}.`
            : `Venció el ${hasta}.${s.suspendePorPago ? " Si no se paga, tu calendario queda en pausa: podrás verlo, pero no crear ni publicar." : ""}`}
        </p>
      )}
      {plan.precio > 0 && s.cobroTexto && <p style={{ whiteSpace: "pre-line", margin: "var(--sp-2) 0", overflowWrap: "anywhere" }}>{s.cobroTexto}</p>}
      {plan.precio > 0 && plan.enlacePago && <a className="btn btn-primary btn-sm" href={plan.enlacePago} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} /> Pagar</a>}
      {s.pagos.length > 0 && (
        <details style={{ marginTop: "var(--sp-2)" }}>
          <summary>Tus pagos</summary>
          <ul className="plataforma-lista">{s.pagos.map((p) => <li key={p.id}>{p.fecha.slice(0, 10)} · {p.monto} {p.moneda} · hasta el {diaEnPalabras(p.hasta)}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
