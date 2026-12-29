import { useEffect, useId, useState } from "react";
import * as api from "../lib/estudio";
import { motoresParaTodo, motorValido, nombreCorto, porqueDe, RECOMENDADO, RECOMENDADOS_VIDEO } from "../lib/motorDeVideo";
import { modeloPorId, textoCosto, costoUnitario } from "../lib/estudioCatalogo";

// ============================================================
// «El motor de los videos»: el recomendado o uno para todo (la regla: src/lib/motorDeVideo.js)
//
//   · En Ajustes → IA (sin `cliente`): para toda la agencia. Lo cambia el administrador.
//   · En la Marca de un cliente (`cliente`): el de la agencia, el recomendado o uno suyo.
//
// `valor`: el id guardado, «recomendado» (sólo un cliente) o vacío. `onGuardar(valor)`.
// ============================================================

export default function MotorVideoAjuste({ valor = "", cliente = "", deshabilitado = false, onGuardar }) {
  const ids = useId();
  const [datos, setDatos] = useState(null); // { activos, agencia }
  const [abierto, setAbierto] = useState(false); // «uno para todo» marcado y todavía sin escoger
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState("");
  const [listo, setListo] = useState("");
  useEffect(() => {
    let vivo = true;
    api.leerMotores()
      .then((r) => { if (vivo) setDatos({ activos: Object.fromEntries(Object.entries(r.motores ?? {}).map(([k, v]) => [k, Boolean(v.activo)])), agencia: r.motorVideo ?? "" }); })
      .catch((e) => { if (vivo) setFallo(e.message); });
    return () => { vivo = false; };
  }, []);

  const lista = datos ? motoresParaTodo(datos.activos) : [];
  const propio = motorValido(valor) ? valor : "";
  const modo = abierto || propio ? "uno" : cliente && valor !== RECOMENDADO ? "agencia" : "recomendado";
  const [primero, segundo] = RECOMENDADOS_VIDEO.map((id) => nombreCorto(modeloPorId(id)));
  const deAgencia = motorValido(datos?.agencia) ? nombreCorto(modeloPorId(datos.agencia)) : "el recomendado";

  const guardar = async (nuevo, texto) => {
    setGuardando(true);
    setFallo("");
    setListo("");
    try {
      await onGuardar(nuevo);
      setAbierto(false);
      setListo(texto);
    } catch (e) {
      setFallo(e.message);
    }
    setGuardando(false);
  };
  const escoger = (m) => {
    if (m === "uno") { setAbierto(true); setListo(""); return; }
    setAbierto(false);
    if (m === modo && !abierto) return;
    void guardar(m === "agencia" || !cliente ? "" : RECOMENDADO, m === "agencia" ? "Listo: este cliente usa el de la agencia." : "Listo: vuelve a recomendar el calendario.");
  };

  const opciones = [
    ...(cliente ? [["agencia", "El de la agencia", `Ahora: ${deAgencia}.`]] : []),
    ["recomendado", "Recomendado", `${primero} para producto y clips; ${segundo} para alguien que habla y videos largos.`],
    ["uno", "Un solo motor para todo", "Escoges cuál y sale puesto en todas partes."],
  ];
  const apagado = deshabilitado || guardando;
  return (
    <fieldset className="ia-funciones" aria-describedby={`${ids}-nota`}>
      <legend className="label">El motor de los videos{cliente ? ` de ${cliente}` : ""}</legend>
      <p id={`${ids}-nota`} className="hint" style={{ margin: 0 }}>
        Es el que sale puesto al crear un video. Antes de crear siempre ves el precio y puedes cambiarlo sólo para ese
        video. Si el motor no puede con uno, se te avisa y se propone otro.
      </p>
      {opciones.map(([id, nombre, texto]) => (
        <label key={id} style={{ display: "flex", gap: "var(--sp-2)", alignItems: "flex-start", minHeight: "var(--tap)", padding: "var(--sp-1) 0", fontSize: "var(--fs-sm)", cursor: apagado ? "default" : "pointer" }}>
          <input type="radio" name={`${ids}-modo`} checked={modo === id} disabled={apagado} onChange={() => escoger(id)} style={{ marginTop: 3 }} />
          <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <strong>{nombre}</strong>
            <span className="hint">{texto}</span>
          </span>
        </label>
      ))}
      {modo === "uno" && (
        <div className="field" style={{ marginBottom: 0 }}>
          <label className="label" htmlFor={`${ids}-m`}>Cuál</label>
          <select id={`${ids}-m`} className="input" value={propio} disabled={apagado || !datos}
            onChange={(e) => { if (e.target.value) void guardar(e.target.value, `Listo: ${nombreCorto(modeloPorId(e.target.value))} sale puesto en todos los videos.`); }}>
            {!propio && <option value="">Escoge un motor…</option>}
            {propio && !lista.some((m) => m.id === propio) && <option value={propio}>{nombreCorto(modeloPorId(propio))} (sin llave)</option>}
            {lista.map((m) => <option key={m.id} value={m.id}>{nombreCorto(m)}{m.por === "s" ? ` · ${textoCosto(costoUnitario(m))} por segundo` : ""}{RECOMENDADOS_VIDEO.includes(m.id) ? " · recomendado" : ""}</option>)}
          </select>
          {porqueDe(propio) && <p className="hint" style={{ margin: 0 }}>{nombreCorto(modeloPorId(propio))} {porqueDe(propio)}.</p>}
        </div>
      )}
      <p role="status" className="hint" style={{ margin: 0 }}>{guardando ? "Guardando…" : listo}</p>
      {fallo && <p role="alert" className="notice notice-error" style={{ margin: 0 }}>{fallo}</p>}
    </fieldset>
  );
}
