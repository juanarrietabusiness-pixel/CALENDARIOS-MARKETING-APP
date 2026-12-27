import { useRef, useState } from "react";
import Icon from "./Icon";
import { estiloDesdeInstagram } from "../lib/marcaApi";
import { guardarKit, prepararKitDesdeImagenes, subirImagen } from "../lib/estudio";
import { fundirMoodboard, MIN_MOODBOARD, MAX_MOODBOARD } from "../lib/kitDesdeImagenes";
import "./LogoYColores.css";

// ============================================================
// «Tu estilo», de su Instagram o de fotos que le gusten (entrega 3). La IA MIRA las imágenes y propone el estilo y la
// luz; nada se guarda hasta que la persona dice «Usar este estilo». Los colores no se tocan: son los de su logo.
// Gasta una consulta de sus créditos.
// ============================================================

export default function EstiloDeFotos({ client, kit, lectura = false, onCambio = null }) {
  const entrada = useRef(null);
  const [propuesta, setPropuesta] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const instagram = String(client.instagram ?? "").trim();

  const hacer = async (que, accion) => {
    setOcupado(que);
    setAviso(null);
    try { await accion(); } catch (e) { setAviso({ mal: true, texto: e.message }); }
    setOcupado("");
  };

  const deFotos = (e) => {
    const fotos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!fotos.length) return;
    if (fotos.length < MIN_MOODBOARD || fotos.length > MAX_MOODBOARD) {
      setAviso({ mal: true, texto: `Escoge entre ${MIN_MOODBOARD} y ${MAX_MOODBOARD} fotos a la vez.` });
      return;
    }
    void hacer("fotos", async () => {
      const claves = [];
      for (const f of fotos) claves.push((await subirImagen(client.id, f)).archivo.id);
      setPropuesta(await prepararKitDesdeImagenes(client.id, [...new Set(claves)]));
    });
  };

  const usar = () => hacer("guardar", async () => {
    await guardarKit(client.id, fundirMoodboard(kit, { ...propuesta.kit, paleta: [] }));
    setPropuesta(null);
    setAviso({ texto: "Guardado: tus piezas van a seguir este estilo." });
    await onCambio?.();
  });

  if (lectura) return null;
  return (
    <div className="logo-colores">
      <h3 className="crear-titulo">Tu estilo</h3>
      <p className="hint" style={{ margin: 0 }}>{kit?.estilo ? `Ahora: ${kit.estilo}` : "Muéstrale a la IA cómo te gusta que se vea lo tuyo y ella lo pone en palabras."}</p>
      {!propuesta && (
        <div className="logo-colores-guardar">
          {instagram && (
            <button type="button" className="btn btn-primary" disabled={Boolean(ocupado)} onClick={() => hacer("ig", async () => setPropuesta(await estiloDesdeInstagram(client.id)))}>
              <Icon name="palette" size={18} /> {ocupado === "ig" ? "Mirando tu Instagram…" : "Sacarlo de mi Instagram"}
            </button>
          )}
          <button type="button" className={instagram ? "btn btn-secondary" : "btn btn-primary"} disabled={Boolean(ocupado)} onClick={() => entrada.current?.click()}>
            <Icon name="photo" size={18} /> {ocupado === "fotos" ? "Mirando tus fotos…" : "De fotos que me gusten"}
          </button>
          <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" tabIndex={-1} aria-label={`Escoger de ${MIN_MOODBOARD} a ${MAX_MOODBOARD} fotos`} onChange={deFotos} />
        </div>
      )}
      {propuesta && (
        <div className="estilo-fotos-propuesta" role="status">
          {propuesta.kit.estilo && <p><strong>Cómo se ve:</strong> {propuesta.kit.estilo}</p>}
          {propuesta.kit.luz && <p><strong>La luz:</strong> {propuesta.kit.luz}</p>}
          {propuesta.kit.evitar && <p><strong>Lo que no va contigo:</strong> {propuesta.kit.evitar}</p>}
          <div className="logo-colores-guardar">
            <button type="button" className="btn btn-primary" disabled={Boolean(ocupado)} onClick={usar}>{ocupado === "guardar" ? "Guardando…" : "Usar este estilo"}</button>
            <button type="button" className="btn btn-ghost" disabled={Boolean(ocupado)} onClick={() => setPropuesta(null)}>No, gracias</button>
          </div>
        </div>
      )}
      <div role={aviso?.mal ? "alert" : "status"}>{aviso && <p className={aviso.mal ? "notice notice-error" : "hint"} style={{ margin: 0 }}>{aviso.texto}</p>}</div>
    </div>
  );
}
