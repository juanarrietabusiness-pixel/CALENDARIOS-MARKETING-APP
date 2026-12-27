import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon";
import { leerPropuestasMarca, decidirPropuestaMarca } from "../lib/marcaApi";
import { empresaActual } from "../lib/sesionActual";

/**
 * Los cambios de marca propuestos que NO son de un cliente (una estructura de guion para todos): no tienen pestaña Marca
 * donde verse, y el aviso de la campana traía aquí sin nada que aprobar (0095). En una empresa, también los de sus marcas:
 * son todos suyos. En el INICIO (con `clients`) salen todos, plegados y con el nombre del cliente, sólo a quien los aprueba:
 * había ocho esperando dos semanas porque sólo se veían en la pestaña de cada uno. Sin ninguno pendiente, no se pinta.
 */
export default function PropuestasMarca({ pulso = 0, clients = null }) {
  const enInicio = Boolean(clients);
  const [lista, setLista] = useState([]);
  const [puede, setPuede] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [fallo, setFallo] = useState("");
  const cargar = useCallback(() => leerPropuestasMarca()
    .then((r) => {
      setPuede(Boolean(r.puedeAprobar));
      setLista((r.propuestas ?? []).filter((p) => p.estado === "pendiente" && (enInicio || empresaActual() || !p.client_id)));
    })
    .catch(() => {}), [enInicio]);
  useEffect(() => { void cargar(); }, [cargar, pulso]);

  const decidir = async (id, accion) => {
    setOcupado(id);
    setFallo("");
    try {
      const r = await decidirPropuestaMarca(id, accion);
      if (r?.estado === "fallida") setFallo(`No se pudo aplicar: ${r.resultado || "algo falló"}`);
    } catch (e) { setFallo(e.message); }
    await cargar();
    setOcupado("");
  };

  if ((!lista.length && !fallo) || (enInicio && !puede)) return null;
  const Marco = enInicio ? "details" : "section";
  const nombreDe = (id) => clients?.find((c) => c.id === id || c.dbId === id)?.name ?? "";
  return (
    <Marco id="propuestas" className={enInicio ? "card propuestas-inicio" : "ajustes-seccion"} aria-labelledby="ajustes-propuestas">
      {enInicio
        ? <summary id="ajustes-propuestas" style={{ minHeight: "var(--tap)", cursor: "pointer", alignContent: "center" }}>{lista.length === 1 ? "1 cambio de marca espera" : `${lista.length} cambios de marca esperan`} tu decisión</summary>
        : <h2 className="ajustes-titulo" id="ajustes-propuestas"><Icon name="checkSquare" size={18} /> Por aprobar ({lista.length})</h2>}
      <p className="ajustes-intro">Lo que Claude quiere guardar para siempre. No cambia nada hasta que lo apruebes.</p>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "var(--sp-3)" }}>
        {lista.map((p) => (
          <li key={p.id}>
            <p style={{ fontSize: "var(--fs-sm)" }}>{enInicio && nombreDe(p.client_id) ? <strong>{nombreDe(p.client_id)}: </strong> : null}{p.resumen}</p>
            <p className="hint">{p.propuesto_nombre || "Alguien del equipo"} · {String(p.created_at ?? "").slice(0, 10)}</p>
            {puede ? (
              <div style={{ display: "flex", gap: "var(--sp-2)", marginTop: "var(--sp-2)" }}>
                <button type="button" className="btn btn-primary btn-sm" disabled={!!ocupado} onClick={() => decidir(p.id, "aprobar")}>Aprobar</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!ocupado} onClick={() => decidir(p.id, "rechazar")}>Rechazar</button>
              </div>
            ) : <p className="hint">La aprueba quien creó la cuenta.</p>}
          </li>
        ))}
      </ul>
    </Marco>
  );
}
