// Las historias del mes, por día y en vertical, como se ven en el teléfono. Tocar una la abre a pantalla completa y se
// pasa a las siguientes; «Aprobar las 2» aprueba las de ese día.
import Icon from "../../components/Icon";
import { mediosDe } from "../../lib/publicacion";
import { Mini } from "./Piezas";
import { ETIQUETA_ESTADO, ICONO_ESTADO, faltaRevisar, fechaLarga, hora12, plural } from "./comun";

export default function Historias({ historias, estados, token, onAbrir, onAprobarVarias }) {
  const dias = [];
  for (const h of historias) {
    if (dias.at(-1)?.fecha !== h._fecha) dias.push({ fecha: h._fecha, lista: [] });
    dias.at(-1).lista.push(h);
  }
  return (
    <ul className="aprobar-hdias" aria-label="Historias por día">
      {dias.map(({ fecha, lista }) => {
        const faltan = lista.filter((h) => faltaRevisar(estados[h.id]));
        return (
          <li key={fecha} className="aprobar-hdia">
            <div className="aprobar-hdia-cabecera">
              <h3>{fechaLarga(fecha)} <span>{plural(lista.length, "historia", "historias")}</span></h3>
              {faltan.length > 0 ? (
                <button type="button" className="btn aprobar-btn-ok aprobar-btn-chico" onClick={() => onAprobarVarias(faltan)}
                  aria-label={`Aprobar ${faltan.length === 1 ? "la historia" : `las ${faltan.length} historias`} del ${fechaLarga(fecha)}`}>
                  <Icon name="thumbsUp" size={16} /> {faltan.length === 1 ? "Aprobar" : `Aprobar las ${faltan.length}`}
                </button>
              ) : <span className="aprobar-hdia-ok"><Icon name="check" size={16} /> Revisadas</span>}
            </div>
            <ul className="aprobar-htira">
              {lista.map((h) => {
                const n = mediosDe(h).length;
                const video = mediosDe(h)[0]?.tipo === "video";
                const estado = estados[h.id];
                return (
                  <li key={h.id}>
                    <button type="button" className="aprobar-hmini" data-estado={estado} onClick={() => onAbrir(h)}
                      aria-label={`Ver la historia de las ${hora12(h.publishTime) || "9:00 a. m."}${h.title ? `, ${h.title}` : ""}: ${ETIQUETA_ESTADO[estado]}`}>
                      <Mini post={h} token={token} />
                      {video && <span className="aprobar-hplay" aria-hidden="true"><Icon name="play" size={18} /></span>}
                      {n > 1 && <span className="aprobar-hvarias" aria-hidden="true"><Icon name="copy" size={12} /> {n}</span>}
                      {ICONO_ESTADO[estado] && <span className="aprobar-hestado" data-estado={estado} aria-hidden="true"><Icon name={ICONO_ESTADO[estado]} size={14} /></span>}
                      {h.publishTime && <span className="aprobar-hhora" aria-hidden="true">{hora12(h.publishTime)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
