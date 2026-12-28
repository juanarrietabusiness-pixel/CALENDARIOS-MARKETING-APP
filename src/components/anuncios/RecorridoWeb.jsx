import "./Consejos3Q.css";
import { numeroCorto } from "../../lib/resultados";

// ============================================================
// EL RECORRIDO DE LA WEB en pantalla: clic → visita → ver producto → carrito → pago → compra
//
// Lo calcula src/lib/recorridoWeb.js con lo que Meta ya da. Cada paso con cuántos y qué parte pasa del anterior; el que
// Meta no da dice «sin dato» (nunca un 0 inventado); el paso donde se pierde más gente va marcado CON TEXTO, no sólo con
// color, y debajo la frase que lo cuenta. Va en el panel 3Q de una fila de la web, en la revisión y en «Revisar la página».
// ============================================================

const coma = (n) => String(n).replace(".", ",");

/** @param recorrido  el de `recorridoWeb()` / `recorridoDeFila()`; sin él, nada. */
export default function RecorridoWeb({ recorrido, conFrase = true }) {
  if (!recorrido) return null;
  const nombre = Object.fromEntries(recorrido.pasos.map((p) => [p.id, p.nombre.toLowerCase()]));
  return (
    <div className="rweb">
      <ol className="rweb-pasos" aria-label={`El recorrido en la web, últimos ${recorrido.dias} días`}>
        {recorrido.pasos.map((p) => {
          const peor = recorrido.peor?.a === p.id;
          return (
            <li key={p.id} data-peor={peor || undefined} data-sin={p.sinDato || undefined}>
              <span className="rweb-nombre">{p.nombre}</span>
              <strong className="rweb-cantidad">{p.sinDato ? "sin dato" : numeroCorto(p.cantidad)}</strong>
              {(p.pasa != null || peor) && (
                <span className="rweb-pasa">
                  {p.pasa != null ? `Pasa el ${coma(p.pasa)} % de «${nombre[p.desde]}»` : "Sin ningún registro de este paso"}
                  {peor && <> · <span className="rweb-marca">aquí se pierde más gente</span></>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {conFrase && recorrido.frase && <p className="rweb-frase">{recorrido.frase}</p>}
    </div>
  );
}
