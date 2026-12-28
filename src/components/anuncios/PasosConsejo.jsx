import "./Consejos3Q.css";
import Icon from "../Icon";

// ============================================================
// Los PASOS de un consejo de los anuncios, pintados: ningún consejo termina en un texto sin salida.
//
// Recibe los pasos ya resueltos por el mapa único (src/lib/consejos3q.js: `pasosDelConsejo` de una fila revisada o
// `pasosDeAlerta` de una alerta del día a día) y pinta cada uno según lo que es: un botón a la pantalla de la aplicación
// donde se arregla, un enlace al Administrador de anuncios o al de eventos (en otra pestaña), «Revisar la página / el
// WhatsApp» (lo abre quien lo aloja, con su diálogo) o, si hoy no hay nada que hacer, la frase con el día en que se
// vuelve a mirar. «Pausar» y «Subir el presupuesto» los pinta cada pantalla, con sus permisos y su confirmación.
// ============================================================

/**
 * @param pasos      los de `pasosDelConsejo` / `pasosDeAlerta`
 * @param onIr       (ruta) → navega dentro de la aplicación
 * @param onDestino  (destino) → abre «Revisar la página / el WhatsApp»; sin él, ese paso no se pinta
 * @param sinDestino no pintar el paso «destino» (quien aloja ya lo enseña arriba, primero)
 */
export default function PasosConsejo({ pasos = [], onIr, onDestino = null, sinDestino = false }) {
  const lista = pasos.filter((p) => p && !["pausar", "subir"].includes(p.tipo) && !(p.tipo === "destino" && (sinDestino || !onDestino)));
  if (!lista.length) return null;
  return (
    <div className="c3q-pasos">
      {lista.map((p, i) => {
        const clave = `${p.id}-${i}`;
        if (p.tipo === "cuando") return <p key={clave} className="c3q-cuando"><Icon name={p.icono} size={14} /> <span>{p.frase}</span></p>;
        if (p.tipo === "destino") {
          return (
            <button key={clave} type="button" className="btn btn-secondary btn-sm" aria-haspopup="dialog" onClick={() => onDestino(p.destino)}>
              <Icon name={p.icono} size={14} /> {p.texto}
            </button>
          );
        }
        if (p.href) {
          return (
            <a key={clave} className="btn btn-ghost btn-sm" href={p.href} target="_blank" rel="noopener noreferrer">
              <Icon name={p.icono} size={14} /> {p.texto}<span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          );
        }
        return (
          <button key={clave} type="button" className="btn btn-secondary btn-sm" onClick={() => onIr?.(p.ruta)}>
            <Icon name={p.icono} size={14} /> {p.texto}
          </button>
        );
      })}
    </div>
  );
}

/** «Antes de cambiar el anuncio»: el aviso que va PRIMERO cuando hay clics y el resultado no llega, con su botón. */
export function AntesDeCambiar({ paso, onDestino }) {
  if (!paso?.destino || !onDestino) return null;
  return (
    <div className="c3q-antes">
      <p><strong>Antes de cambiar el anuncio:</strong> {paso.destino.porque}</p>
      <button type="button" className="btn btn-primary btn-sm" aria-haspopup="dialog" onClick={() => onDestino(paso.destino)}>
        <Icon name={paso.icono} size={14} /> {paso.texto}
      </button>
    </div>
  );
}
