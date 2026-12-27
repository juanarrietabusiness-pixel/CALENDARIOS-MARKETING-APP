import { useEffect, useState } from "react";
import Icon from "./Icon";
import VistaEstilo from "./VistaEstilo";
import { leerEstilosMarca, guardarEstilosMarca } from "../lib/marcaApi";
import { GRUPOS_FABRICA, fabricaDePieza, tresDePaleta } from "../lib/estilosFabrica";
import { navegar } from "../lib/rutas";
import "./EstilosFabrica.css";

// ============================================================
// Escoger cómo se ven las piezas, VIÉNDOLO (C1 de la auditoría): los estilos de fábrica dibujados con los colores de la
// marca, por tipo de pieza. Tocar uno lo escoge o lo suelta al momento; los propios de la marca no se tocan. Lo escogido
// lo leen Claude (manual_de_pieza), el plan y los creadores.
// ============================================================

const VERTICALES = new Set(["grabado", "video-animado", "reel-ia", "historia", "video-letra"]);

export default function EstilosFabrica({ client, lectura = false, onCambio = null }) {
  const [datos, setDatos] = useState(null);
  const [grupo, setGrupo] = useState(GRUPOS_FABRICA[0].pieza);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState("");
  useEffect(() => {
    let vivo = true;
    leerEstilosMarca(client.id).then((d) => vivo && setDatos(d), (e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [client.id]);

  if (!datos) return error ? <p role="alert" className="notice notice-error">{error}</p> : <p role="status" className="hint">Cargando los estilos…</p>;
  const escogidos = new Set(datos.fabrica ?? []);
  // Los de ESTE espacio (los de fábrica y los que la plataforma le publicó, 0100); una base de antes no los manda.
  const lista = datos.catalogo;
  const grupos = lista ? GRUPOS_FABRICA.filter((g) => fabricaDePieza(g.pieza, lista).length > 0) : GRUPOS_FABRICA;
  const actual = grupos.some((g) => g.pieza === grupo) ? grupo : grupos[0]?.pieza ?? grupo;
  const colores = tresDePaleta(datos.paleta, client.primaryColor);
  const bloqueado = lectura || !datos.puedeAprobar;

  const tocar = async (id) => {
    setGuardando(id);
    setError("");
    const nuevos = escogidos.has(id) ? [...escogidos].filter((x) => x !== id) : [...escogidos, id];
    try {
      setDatos(await guardarEstilosMarca(client.id, { fabrica: nuevos }));
      onCambio?.();
    } catch (e) { setError(e.message); }
    setGuardando("");
  };

  return (
    <div className="estilos-fabrica">
      <h3 className="crear-titulo">Cómo se ven tus piezas</h3>
      <p className="hint">Toca los que te gusten: van con tus colores, y Claude los sigue sin que se lo recuerdes. {escogidos.size > 0 && <strong>{escogidos.size === 1 ? "1 escogido." : `${escogidos.size} escogidos.`}</strong>}</p>
      <div className="estilos-fabrica-grupos" role="group" aria-label="Tipo de pieza">
        {grupos.map((g) => {
          const n = fabricaDePieza(g.pieza, lista).filter((e) => escogidos.has(e.id)).length;
          return (
            <button key={g.pieza} type="button" className="filter-chip" aria-pressed={actual === g.pieza} onClick={() => setGrupo(g.pieza)}>
              {g.nombre}{n > 0 && <span className="estilos-fabrica-n" aria-label={`${n} escogidos`}>{n}</span>}
            </button>
          );
        })}
      </div>
      <ul className="estilos-fabrica-lista" data-vertical={VERTICALES.has(actual) || undefined}>
        {fabricaDePieza(actual, lista).map((e) => {
          const si = escogidos.has(e.id);
          return (
            <li key={e.id}>
              <button type="button" aria-pressed={si} disabled={bloqueado || Boolean(guardando)} aria-busy={guardando === e.id || undefined} onClick={() => tocar(e.id)}>
                <span className="estilos-fabrica-vista">
                  {e.muestra
                    ? <img className="vista-estilo" src={`/api/muestra-estilo/${e.id}?v=${e.muestra}`} alt="" loading="lazy" />
                    : <VistaEstilo dibujo={e.dibujo} colores={colores} vertical={VERTICALES.has(actual)} />}
                  {si && <span className="estilos-fabrica-si" aria-hidden="true"><Icon name="check" size={16} /></span>}
                </span>
                <strong>{e.nombre}</strong>
                <span className="hint">{e.frase}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!bloqueado && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navegar("/claude")}><Icon name="sparkles" size={16} /> ¿Ninguno te convence? Haz el tuyo con Claude</button>
      )}
      {error && <p role="alert" className="notice notice-error">{error}</p>}
    </div>
  );
}
