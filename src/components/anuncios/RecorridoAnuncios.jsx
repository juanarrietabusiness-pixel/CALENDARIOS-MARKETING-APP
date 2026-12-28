import { useEffect, useState } from "react";
import Icon from "../Icon";
import * as api from "../../lib/anunciosApi";
import "./RecorridoAnuncios.css";

// ============================================================
// Anuncios → «Paso a paso»: los cinco pasos de los anuncios de un cliente, uno detrás de otro (números, presupuesto,
// plan, crear, mejorar), con qué falta en cada uno y un botón que abre la pestaña de siempre en el punto exacto.
// No reemplaza a las demás pestañas ni bloquea: un paso a medias deja seguir y avisa de lo que va por confirmar.
//
// El estado lo arma el Worker con lo guardado (worker/lib/recorridoAnuncios.js sobre src/lib/recorridoAnuncios.js):
// abrirlo no le pregunta nada a Meta. Al completarse, la pestaña Anuncios vuelve a abrir en Campañas (se recuerda en
// este navegador, por cliente: `onCompleto`).
// ============================================================

const ESTADO = {
  hecho: { icono: "check", texto: "Hecho" },
  medias: { icono: "clock", texto: "A medias" },
  pendiente: { icono: "circle", texto: "Pendiente" },
};

export default function RecorridoAnuncios({ client, pulso = 0, onIr, onCompleto }) {
  const clientId = client?.dbId || client?.id;
  const [datos, setDatos] = useState(null);
  const [fallo, setFallo] = useState("");

  useEffect(() => {
    let vivo = true;
    setFallo("");
    api.recorrido(clientId)
      .then((r) => { if (vivo) { setDatos(r); onCompleto?.(Boolean(r.resumen?.completo)); } })
      .catch((e) => { if (vivo) setFallo(e.message); });
    return () => { vivo = false; };
  }, [clientId, pulso, onCompleto]);

  if (fallo) return <p role="alert" className="notice notice-error">No se pudo cargar el paso a paso: {fallo}</p>;
  if (!datos) return <p role="status" className="hint">Mirando por dónde va…</p>;

  const { pasos, resumen } = datos;
  return (
    <section className="recorrido" aria-labelledby="recorrido-titulo">
      <header className="recorrido-cabeza">
        <div>
          <h2 id="recorrido-titulo" className="recorrido-titulo">Los anuncios de {client.name}, paso a paso</h2>
          <p className="hint" style={{ margin: 0 }}>
            {resumen.completo
              ? "Los cinco pasos están al día. Lo de todos los días es el último: revisar lo que corre."
              : "Sigue el orden: cada paso usa lo del anterior. Si uno queda a medias puedes seguir, pero lo siguiente irá con datos por confirmar."}
          </p>
        </div>
        <span className="recorrido-cuenta">{resumen.hechos} de {resumen.total}</span>
      </header>
      <progress className="recorrido-barra" max={resumen.total} value={resumen.hechos} aria-label={`${resumen.hechos} de ${resumen.total} pasos hechos`} />
      <ol className="recorrido-pasos">
        {pasos.map((p) => {
          const e = ESTADO[p.estado] ?? ESTADO.pendiente;
          const siguiente = resumen.siguiente === p.id;
          return (
            <li key={p.id} className="recorrido-paso" data-estado={p.estado} data-siguiente={siguiente ? "si" : undefined}>
              <span className="recorrido-numero" aria-hidden="true">{p.estado === "hecho" ? <Icon name="check" size={16} /> : p.n}</span>
              <div className="recorrido-cuerpo">
                <h3>
                  <span className="sr-only">Paso {p.n}: </span>{p.nombre}
                  <span className="recorrido-estado" data-estado={p.estado}><Icon name={e.icono} size={12} /> {e.texto}</span>
                  {siguiente && <span className="recorrido-aqui">Sigue aquí</span>}
                </h3>
                <p>{p.texto}</p>
                {p.aviso && <p className="recorrido-aviso"><Icon name="info" size={14} /> {p.aviso}</p>}
              </div>
              <button type="button" className={`btn btn-sm ${siguiente ? "btn-primary" : "btn-secondary"}`} onClick={() => onIr?.(p.arreglo.ir[0], p.arreglo.ir[1])}>
                {p.arreglo.etiqueta} <Icon name="chevronRight" size={14} />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
