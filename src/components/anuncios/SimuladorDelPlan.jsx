import { useEffect, useId, useMemo, useState } from "react";
import Icon from "../Icon";
import { leerNegocio } from "../../lib/negocioApi";
import { CAMPOS_SIMULADOR, negocioDelCanal } from "../../lib/numerosNegocio";
import { simulacionDelPlan, NOMBRE_FRENTE } from "../../lib/planCompleto";
import { formatoMoneda } from "../../lib/anuncios";

// ============================================================
// El SIMULADOR dentro del plan de campañas: qué daría el presupuesto DE ESTE PLAN con las métricas de la cuenta (lo que
// hizo en Meta en 30 días) o las que se escriban, en tres escenarios, y cada uno frente al número mágico (cumple, casi
// cumple o no cumple) y a la meta de ventas. Plegado, «¿Qué es cada dato y dónde se ve en Meta?». Antes el simulador sólo estaba en Marca → Números del negocio y con el presupuesto escrito allí: había que
// ir a otra pantalla y copiar la cifra. Las cuentas son las mismas (lib/planCompleto.js sobre lib/numerosNegocio.js).
//
// Se abre a demanda: al abrirlo se LEE Meta (los 30 días de su cuenta; no cambia nada). Nada se guarda.
// ============================================================

const TONO = { ok: "notice-ok", aviso: "notice-warn", mal: "notice-error" };
const entero = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString("es") : "—");

export default function SimuladorDelPlan({ clienteId, plan, moneda = "USD" }) {
  const ids = useId();
  const [ficha, setFicha] = useState(null);
  const [fallo, setFallo] = useState("");
  const [escrito, setEscrito] = useState({});
  const dinero = (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : formatoMoneda(n, moneda));

  useEffect(() => {
    let vivo = true;
    setFicha(null);
    setFallo("");
    leerNegocio(clienteId).then((r) => { if (vivo) setFicha(r); }).catch((e) => { if (vivo) setFallo(e.message); });
    return () => { vivo = false; };
  }, [clienteId]);

  const sim = useMemo(() => {
    if (!ficha) return null;
    const negocio = plan.dosCanales ? negocioDelCanal(ficha.negocio, plan.canal, { tasaDefecto: ficha.tasaDefecto }) : ficha.negocio;
    return simulacionDelPlan({ plan, lectura: ficha.lectura, negocio, tasaDefecto: ficha.tasaDefecto, numeroMagico: ficha.numeroMagico, entradas: escrito });
  }, [ficha, plan, escrito]);

  if (fallo) return <p role="alert" className="notice notice-error">No se pudo leer lo de la cuenta: {fallo}</p>;
  if (!sim) return <p className="hint" role="status">Leyendo lo que hizo la cuenta en los últimos 30 días…</p>;

  const resultado = sim.modo === "compras" ? "Compras" : "Conversaciones";
  return (
    <div className="plan-sim">
      <p className="hint" style={{ margin: 0 }}>
        Con los {dinero(sim.gasto)} de este plan. {ficha.lectura ? "Las métricas son las de su cuenta en los últimos 30 días; cámbialas para probar." : `${ficha.avisoMeta ? `${ficha.avisoMeta} ` : ""}Escribe las métricas (las de su cuenta o las de un cliente parecido).`}
      </p>
      <div className="plan-sim-entradas">
        {sim.campos.map((c) => {
          const def = CAMPOS_SIMULADOR[c.id];
          const id = `${ids}-${c.id}`;
          return (
            <div key={c.id} className="field">
              <label className="label" htmlFor={id}>{def.nombre}{def.unidad === "%" ? " (%)" : def.unidad === "dinero" ? ` (${moneda})` : ""}</label>
              <input id={id} className="input" type="text" inputMode="decimal" autoComplete="off"
                value={escrito[c.id] ?? (c.valor ? String(c.valor).replace(".", ",") : "")}
                onChange={(e) => setEscrito((s) => ({ ...s, [c.id]: e.target.value }))} />
              <span className="hint">{c.origen === "meta" ? "De su cuenta (30 días)" : c.origen === "negocio" ? "De los números del negocio" : c.origen === "escrito" ? "Escrito aquí" : "Falta"}</span>
            </div>
          );
        })}
      </div>
      <details className="plan-ayuda">
        <summary>¿Qué es cada dato y dónde se ve en Meta?</summary>
        <div>
          <dl className="plan-sim-ayuda">
            {[...sim.campos.map((c) => ({ ...c, nombre: CAMPOS_SIMULADOR[c.id].nombre })), ...sim.ayuda].map((c) => (
              <div key={c.id}>
                <dt>{c.nombre}</dt>
                <dd>{c.que} <span className="hint">{c.donde}</span></dd>
              </div>
            ))}
          </dl>
          <p className="hint">Los nombres de las columnas son los del Ads Manager en español; Meta los cambia de vez en cuando. Si no ves una, búscala en «Columnas → Personalizar columnas».</p>
        </div>
      </details>
      {Object.keys(escrito).length > 0 && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEscrito({})}><Icon name="undo" size={14} /> Volver a lo de la cuenta</button>
      )}
      {sim.filas.length > 0 && (
        <div className="plan-sim-tabla" tabIndex={0} role="region" aria-label="Los tres escenarios">
          <table>
            <caption className="sr-only">Lo que daría el presupuesto del plan en tres escenarios</caption>
            <thead>
              <tr><th scope="col">Escenario</th><th scope="col">{resultado}</th><th scope="col">Costo de cada una</th><th scope="col">Ventas estimadas</th></tr>
            </thead>
            <tbody>
              {sim.filas.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{f.nombre}<span className="hint"> · {f.como}</span></th>
                  <td>{entero(f.resultados)}</td>
                  <td data-frente={f.frente ?? undefined}>{dinero(f.costo)}{f.frente ? <span className="hint"> · {NOMBRE_FRENTE[f.frente]}</span> : null}</td>
                  <td data-llega={f.llega === null ? undefined : String(f.llega)}>{dinero(f.ventas)}{f.llega === null ? null : <span className="hint"> · {f.llega ? "llega a la meta" : "no llega a la meta"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={`notice ${TONO[sim.veredicto.tono] ?? ""}`} role="status">{sim.veredicto.texto}</p>
      <p className="hint" style={{ margin: 0 }}>
        {sim.magico ? `Número mágico: ${dinero(sim.magico)}. ` : "Sin número mágico todavía (faltan números del negocio): no se puede decir si sale caro. "}
        {sim.meta ? `Meta de ventas del mes: ${dinero(sim.meta)}.` : "Sin meta de ventas escrita."} Es una estimación: nada se guarda ni se cambia en Meta.
      </p>
    </div>
  );
}
