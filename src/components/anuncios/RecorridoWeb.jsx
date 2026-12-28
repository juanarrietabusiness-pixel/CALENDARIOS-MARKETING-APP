import "./Consejos3Q.css";
import { numeroCorto } from "../../lib/resultados";
import { NOTA_REFERENCIAS } from "../../lib/recorridoWeb";

// ============================================================
// EL RECORRIDO DE LA WEB en pantalla: clic → visita → ver producto → carrito → pago → compra
//
// Lo calcula src/lib/recorridoWeb.js con lo que Meta ya da. Cada paso con cuántos y qué parte pasa del anterior; el que
// Meta no da dice «sin dato» (nunca un 0 inventado); el paso donde se pierde más gente va marcado CON TEXTO, no sólo con
// color, y debajo la frase que lo cuenta. Va en el panel 3Q de una fila de la web, en la revisión y en «Revisar la página».
//
// Cada paso lleva al lado su REFERENCIA de partida (qué parte suele pasar) y, debajo, CADA corte que queda por debajo
// de la suya con SU arreglo concreto (no sólo el peor). Las referencias son de partida, no medidas de este negocio: se
// dice. El mismo componente pinta el recorrido de un FORMULARIO (clic → dejar los datos), que trae su propia nota.
// ============================================================

const coma = (n) => String(n).replace(".", ",");

/**
 * @param recorrido   el de `recorridoWeb()` / `recorridoFormulario()` / `recorridoDeFila()`; sin él, nada
 * @param conFrase    la frase que cuenta dónde se pierde más gente
 * @param conArreglos cada corte por debajo de su referencia, con su arreglo (y la nota de que son referencias)
 */
export default function RecorridoWeb({ recorrido, conFrase = true, conArreglos = true }) {
  if (!recorrido) return null;
  const nombre = Object.fromEntries(recorrido.pasos.map((p) => [p.id, p.nombre.toLowerCase()]));
  const cortes = conArreglos && recorrido.estado === "pierde" ? (recorrido.cortes ?? []).filter((c) => c.arreglo) : [];
  const hayReferencia = recorrido.pasos.some((p) => p.pasa != null && p.esperado != null);
  return (
    <div className="rweb">
      <ol className="rweb-pasos" aria-label={`${recorrido.titulo ?? "El recorrido en la web"}, últimos ${recorrido.dias} días`}>
        {recorrido.pasos.map((p) => {
          const peor = recorrido.peor?.a === p.id;
          return (
            <li key={p.id} data-peor={peor || undefined} data-sin={p.sinDato || undefined}>
              <span className="rweb-nombre">{p.nombre}</span>
              <strong className="rweb-cantidad">{p.sinDato ? "sin dato" : numeroCorto(p.cantidad)}</strong>
              {(p.pasa != null || peor) && (
                <span className="rweb-pasa">
                  {p.pasa != null ? `Pasa el ${coma(p.pasa)} % de «${nombre[p.desde]}»` : "Sin ningún registro de este paso"}
                  {p.pasa != null && p.esperado != null && <> · referencia: {coma(p.esperado)} %</>}
                  {peor && <> · <span className="rweb-marca">aquí se pierde más gente</span></>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {conFrase && recorrido.frase && <p className="rweb-frase">{recorrido.frase}</p>}
      {cortes.length > 0 && (
        <ul className="rweb-cortes" aria-label="Qué arreglar en cada paso que queda por debajo de su referencia">
          {cortes.map((c) => (
            <li key={c.a}>
              <strong>De «{nombre[c.de]}» a «{nombre[c.a]}»{c.sinRegistro ? " (sin registro)" : `: pasa el ${coma(c.pasa)} %, la referencia es ${coma(c.esperado)} %`}.</strong>{" "}
              {c.arreglo}
            </li>
          ))}
        </ul>
      )}
      {/* El formulario trae su nota (la pinta quien aloja); en la web, que las referencias no son medidas del negocio. */}
      {conArreglos && hayReferencia && !recorrido.nota && <p className="rweb-nota">{NOTA_REFERENCIAS}</p>}
    </div>
  );
}
