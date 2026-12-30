// Las referencias visuales del mes, que también se aprueban.
import Icon from "../../components/Icon";
import { srcPublico } from "./comun";

export default function Referencias({ refs, token, approvals, onAprobar, onNoMeGusta }) {
  return (
    <section className="aprobar-refs" aria-labelledby="aprobar-refs-t">
      <h2 id="aprobar-refs-t">Referencias visuales</h2>
      <p>El estilo que proponemos para las piezas del mes.</p>
      <ul>
        {refs.map((r) => {
          const a = approvals[r.id]?.estado;
          // La referencia guarda la clave de R2 a secas o la ruta de medios.
          const src = r.url?.startsWith("clientes/") ? srcPublico(`/api/media/${r.url}`, token) : srcPublico(r.url, token);
          const esImagen = /^(\/api\/|clientes\/)/.test(r.url || "") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(r.url || "");
          return (
            <li key={r.id} data-estado={a === "aprobado" ? "aprobada" : a === "cambios" ? "cambios" : "pendiente"}>
              {esImagen
                ? <img src={src} alt={r.name || "Referencia"} loading="lazy" />
                : <a href={r.url} target="_blank" rel="noopener noreferrer">{r.name || r.url}</a>}
              {onAprobar && <div className="aprobar-fila">
                <button type="button" className="btn aprobar-btn-ok" aria-pressed={a === "aprobado"} onClick={() => onAprobar(r, "")} aria-label={`Aprobar referencia ${r.name || ""}`}>
                  <Icon name="thumbsUp" size={16} />
                </button>
                <button type="button" className="btn aprobar-btn-cambios" aria-pressed={a === "cambios"} onClick={() => onNoMeGusta(r)} aria-label={`No me gusta la referencia ${r.name || ""}`}>
                  <Icon name="thumbsDown" size={16} />
                </button>
              </div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
