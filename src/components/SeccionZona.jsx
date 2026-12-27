import { localActual } from "../lib/local";
import CampoPais from "./CampoPais";
import { useEffect, useId, useState } from "react";
import Icon from "./Icon";
import * as db from "../lib/db";
import { ZONAS, ZONA_POR_DEFECTO, nombreDeZona, zonaDelEspacio } from "../lib/zona";

/**
 * La ZONA HORARIA del espacio (0093): Panamá por defecto. La usan el «hoy» del calendario y de Mi día, la hora a la que
 * se programa cada publicación y las horas que se ven, aquí y en su Claude. Sólo la cambia el administrador.
 *
 * Al guardarla, la pestaña se recarga: la zona entra en todo lo que ya está pintado (fechas, horas, lo programado), y
 * repintarlo pieza a pieza dejaría alguna hora vieja a la vista. Las demás pestañas la releen con el aviso «plan».
 */
export default function SeccionZona({ esAdmin, pulso = 0 }) {
  const ids = useId();
  const [zona, setZona] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    db.loadAjustes().then((a) => { if (vivo) setZona(a?.zona_horaria || ZONA_POR_DEFECTO); }).catch(() => { if (vivo) setZona(zonaDelEspacio()); });
    return () => { vivo = false; };
  }, [pulso]);

  // Una empresa escoge su país y de él sale la hora; la agencia, sólo la zona.
  const local = localActual();
  const guardar = async (nueva, pais = null) => {
    const antes = zona;
    setZona(nueva);
    setGuardando(true);
    setAviso(null);
    try {
      await db.saveAjustes({ zona_horaria: nueva, ...(pais ? { pais } : {}) });
      setAviso({ tipo: "ok", texto: pais ? "Guardado. Recargando para poner tus fechas y tus horas…" : `Guardado: ${nombreDeZona(nueva)}. Recargando para poner las horas en esa zona…` });
      setTimeout(() => window.location.reload(), 900);
    } catch (e) {
      setZona(antes);
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar la zona horaria." });
      setGuardando(false);
    }
  };

  // Una zona que no está en la lista (puesta por otro camino) también se ve.
  const opciones = zona && !ZONAS.some((z) => z.id === zona) ? [...ZONAS, { id: zona, nombre: zona }] : ZONAS;

  return (
    <section id="zona" className="ajustes-seccion" aria-labelledby={`${ids}-t`}>
      <h2 className="ajustes-titulo" id={`${ids}-t`}>
        <Icon name="clock" size={18} /> {local ? "País y hora" : "Zona horaria"}
      </h2>
      <p className="ajustes-intro">
        {local && "Tu país decide las fechas especiales que ves, tu moneda, tu impuesto y el español de tus textos. "}
        La hora de tu espacio: el «hoy» del calendario y de Mi día, la hora a la que sale cada publicación programada y las
        horas que ves aquí y en tu Claude. Lo que ya estaba programado pasa a la hora de la zona nueva la próxima vez que se
        guarde su mes.
      </p>
      {zona === null ? (
        <p className="hint" style={{ margin: 0 }}>Cargando…</p>
      ) : local ? (
        <div style={{ maxWidth: 360 }}>
          <CampoPais pais={local.id} zona={zona} disabled={!esAdmin || guardando} onChange={(s) => guardar(s.zona, s.pais)}
            pista={esAdmin ? "" : "Sólo el administrador lo cambia."} />
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)", flexWrap: "wrap" }}>
          <label htmlFor={`${ids}-z`} style={{ fontSize: "var(--fs-sm)" }}>Zona</label>
          <select id={`${ids}-z`} className="input" value={zona} disabled={!esAdmin || guardando}
            onChange={(e) => guardar(e.target.value)} style={{ maxWidth: 360 }}>
            {opciones.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
          </select>
          {!esAdmin && <span className="hint" style={{ margin: 0 }}>Sólo el administrador la cambia.</span>}
        </div>
      )}
      <div role="status" aria-live="polite">
        {aviso && <p className={aviso.tipo === "error" ? "notice notice-error" : "notice"} style={{ display: "block", marginTop: "var(--sp-2)" }}>{aviso.texto}</p>}
      </div>
    </section>
  );
}
