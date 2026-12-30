// «El mes» de la página del cliente: el calendario de un vistazo (el feed con su miniatura, las historias en un círculo con
// su cuenta) y «Así se verá tu perfil».
import { useState } from "react";
import { FORMATS } from "../../constants";
import Icon from "../../components/Icon";
import { ordenarPorHora } from "../../lib/publicacion";
import { cuadriculaDelMes } from "../../lib/vistaMes";
import { Mini, Etiqueta } from "./Piezas";
import { ETIQUETA_ESTADO, ICONO_ESTADO, faltaRevisar, fechaCorta, plural } from "./comun";

export default function MesCliente(props) {
  const [vista, setVista] = useState("calendario");
  return (
    <>
      <div className="aprobar-vistas aprobar-vistas-dos" role="group" aria-label="Cómo ver el mes">
        {[["calendario", "Calendario", "calendar"], ["perfil", "Tu perfil", "grid"]].map(([id, nombre, icono]) => (
          <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}><Icon name={icono} size={16} /> {nombre}</button>
        ))}
      </div>
      {vista === "calendario" ? <Calendario {...props} /> : <Perfil {...props} />}
    </>
  );
}

function Calendario({ calendar, estados, token, onElegir, onHistorias }) {
  const dias = calendar.days ?? [];
  if (!dias.length) return <p className="aprobar-vacio">Este calendario no tiene días.</p>;
  const primero = `${calendar.year}-${String(Number(calendar.month) + 1).padStart(2, "0")}-01`;
  const hueco = (new Date(`${primero}T12:00:00Z`).getUTCDay() + 6) % 7;
  const ultimo = new Date(Date.UTC(Number(calendar.year), Number(calendar.month) + 1, 0)).getUTCDate();
  const porFecha = Object.fromEntries(dias.map((d) => [d.date, d]));
  const celdas = [...Array(hueco).fill(null), ...Array.from({ length: ultimo }, (_, i) => `${primero.slice(0, 8)}${String(i + 1).padStart(2, "0")}`)];
  const formatos = [...new Set(dias.flatMap((d) => (d.posts ?? []).map((p) => p.format)))].filter((f) => FORMATS[f]);
  return (
    <div className="aprobar-mes">
      <p className="aprobar-mes-leyenda">{formatos.map((f) => <Etiqueta key={f} formato={f} />)}</p>
      <div className="aprobar-mes-semana" aria-hidden="true">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <span key={d}>{d}</span>)}
      </div>
      <ol className="aprobar-mes-dias" aria-label="Días del mes">
        {celdas.map((f, i) => {
          if (!f) return <li key={`h${i}`} aria-hidden="true" />;
          const posts = ordenarPorHora(porFecha[f]?.posts ?? []);
          const historias = posts.filter((p) => p.format === "historia");
          const faltan = historias.filter((h) => faltaRevisar(estados[h.id])).length;
          return (
            <li key={f} className="aprobar-mes-dia" data-vacio={!posts.length || undefined}>
              <span className="aprobar-mes-num">{Number(f.slice(8))}</span>
              {posts.filter((p) => p.format !== "historia").map((p) => (
                <button key={p.id} type="button" className="aprobar-mes-post" style={{ borderColor: (FORMATS[p.format] || FORMATS.post).color }}
                  onClick={() => onElegir(p.id)} aria-label={`${fechaCorta(f)}, ${FORMATS[p.format]?.label ?? "publicación"}: ${ETIQUETA_ESTADO[estados[p.id]]}`}>
                  <Mini post={p} token={token} />
                  {ICONO_ESTADO[estados[p.id]] && <span className="aprobar-mes-estado" data-estado={estados[p.id]} aria-hidden="true"><Icon name={ICONO_ESTADO[estados[p.id]]} size={11} /></span>}
                </button>
              ))}
              {historias.length > 0 && (
                <button type="button" className="aprobar-mes-historias" data-lista={!faltan || undefined} style={{ borderColor: FORMATS.historia.color }} onClick={() => onHistorias(historias[0])}
                  aria-label={`${fechaCorta(f)}: ${plural(historias.length, "historia", "historias")}, ${faltan ? `${faltan} por revisar` : "revisadas"}`}>
                  {historias.length}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * «Así se verá tu perfil»: la cuadrícula de Instagram con lo del mes, lo más nuevo primero, en el recorte 3:4 que enseña el
 * perfil. Sólo lo que sale en el feed de Instagram, con la MISMA regla que la vista previa de la agencia (lib/vistaMes.js).
 * Lo ya publicado no se enseña: sus miniaturas pasan por un proxy con sesión, y este enlace no la tiene.
 */
function Perfil({ calendar, estados, token, usuario, logo, nombre, onElegir }) {
  const enPerfil = cuadriculaDelMes(calendar.days);
  return (
    <section className="aprobar-perfil" aria-labelledby="aprobar-perfil-t">
      <h2 id="aprobar-perfil-t" className="aprobar-perfil-titulo">Así se verá tu perfil</h2>
      <div className="aprobar-perfil-cabecera">
        <span className="aprobar-avatar aprobar-avatar-grande">{logo ? <img src={logo} alt="" /> : <Icon name="building" size={24} />}</span>
        <div>
          <strong>@{usuario}</strong>
          <span>{nombre}</span>
        </div>
      </div>
      <p className="aprobar-perfil-nota">Lo de este mes, lo más nuevo arriba, como lo enseña Instagram. Toca una para verla.</p>
      {!enPerfil.length && <p className="aprobar-vacio">Este mes no tiene publicaciones para el perfil.</p>}
      <ul className="aprobar-perfil-rejilla">
        {enPerfil.map(({ post: p, fecha, tipo }) => (
          <li key={p.id}>
            <button type="button" onClick={() => onElegir(p.id)} aria-label={`${fechaCorta(fecha)}: ${ETIQUETA_ESTADO[estados[p.id]]}`}>
              <Mini post={p} token={token} />
              {(tipo === "reel" || tipo === "carrusel") && (
                <span className="aprobar-perfil-icono" aria-hidden="true"><Icon name={tipo === "reel" ? "play" : "copy"} size={14} /></span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
