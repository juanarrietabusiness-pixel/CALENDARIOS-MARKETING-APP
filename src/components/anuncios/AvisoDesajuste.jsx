import "./Consejos3Q.css";
import Icon from "../Icon";
import { rutaDe } from "../../lib/consejos3q";

// ============================================================
// «LO QUE HACEN LAS CAMPAÑAS NO COINCIDE CON LA FICHA», arriba de la revisión y de la pestaña Campañas.
//
// Lo calcula la revisión (src/lib/desajusteFicha.js, en worker/lib/revision3q.js: `desajuste`): la ficha dice que el
// negocio vende por un canal y una parte grande del gasto busca otra cosa. Aquí sólo se enseña, con su botón a
// Marca → Números del negocio: no cambia nada por sí solo. Tono «aviso» → aviso amarillo; «info» → una línea discreta.
// ============================================================

/**
 * @param desajuste  el de la revisión ({ tono, texto, arreglo: { etiqueta, ir } }) o null (nada)
 * @param slug       la dirección del cliente (para el botón)
 * @param onIr       (ruta) → navega dentro de la aplicación
 */
export default function AvisoDesajuste({ desajuste, slug = "", onIr }) {
  if (!desajuste?.texto) return null;
  const ruta = desajuste.arreglo ? rutaDe("negocio", { slug }) : "";
  const boton = ruta && onIr ? (
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onIr(ruta)}>
      <Icon name="calculator" size={14} /> {desajuste.arreglo.etiqueta || "Revisar los números del negocio"}
    </button>
  ) : null;
  if (desajuste.tono !== "aviso") {
    return (
      <div className="c3q-desajuste" data-tono="info">
        <p className="hint">{desajuste.texto}</p>
        {boton}
      </div>
    );
  }
  return (
    <div className="notice notice-warn c3q-desajuste" role="status">
      <p><strong>Las campañas y la ficha no dicen lo mismo.</strong> {desajuste.texto}</p>
      {boton}
    </div>
  );
}
