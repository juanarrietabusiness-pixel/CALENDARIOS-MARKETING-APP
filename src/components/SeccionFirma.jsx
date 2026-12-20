import { useEffect, useId, useRef, useState } from "react";
import Icon from "./Icon";
import { cargarFirma, guardarNombreFirma, subirLogoFirma, quitarLogoFirma } from "../lib/firmaApi";

/**
 * «Tu marca» (0094): cómo firma una EMPRESA de la plataforma lo que ve su cliente final —la página de aprobar, los
 * informes y la auditoría—: su nombre y su logo, en lugar de «Juancito Ads». La agencia no la ve (firma como Juancito
 * Ads): el servidor contesta { empresa: false } y la sección no se pinta (`onEmpresa(false)` quita su línea del índice).
 * Sólo el administrador la cambia.
 */
export default function SeccionFirma({ esAdmin, pulso = 0, onEmpresa }) {
  const ids = useId();
  const entrada = useRef(null);
  const [firma, setFirma] = useState(null);
  const [nombre, setNombre] = useState("");
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargarFirma()
      .then((f) => {
        if (!vivo) return;
        setFirma(f);
        setNombre(f?.propio ? f.nombre : "");
        onEmpresa?.(Boolean(f?.empresa));
      })
      .catch(() => { if (vivo) onEmpresa?.(false); });
    return () => { vivo = false; };
  }, [pulso, onEmpresa]);

  if (!firma?.empresa) return null;

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try {
      const f = await accion();
      setFirma(f);
      setNombre(f?.propio ? f.nombre : "");
      setAviso({ tipo: "ok", texto: ok });
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar." });
    } finally {
      setOcupado(false);
    }
  };

  const guardarNombre = (e) => {
    e.preventDefault();
    hacer(() => guardarNombreFirma(nombre.trim()), "Guardado: así firmas lo que ve tu cliente.");
  };

  const subir = (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (archivo) hacer(() => subirLogoFirma(archivo), "Logo puesto.");
  };

  return (
    <section id="firma" className="ajustes-seccion" aria-labelledby={`${ids}-t`}>
      <h2 className="ajustes-titulo" id={`${ids}-t`}>
        <Icon name="palette" size={18} /> Tu marca
      </h2>
      <p className="ajustes-intro">
        Cómo firmas lo que ve tu cliente: la página donde aprueba su calendario, sus informes y las auditorías que le
        compartes salen con tu nombre y tu logo.
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-3)", flexWrap: "wrap", marginBottom: "var(--sp-3)" }}>
        <div aria-hidden="true" style={{
          width: 56, height: 56, borderRadius: "var(--radius-sm)", background: "var(--surface-2)", display: "grid",
          placeItems: "center", overflow: "hidden", flexShrink: 0,
        }}>
          {firma.logo ? <img src={firma.logo} alt="" width={56} height={56} style={{ objectFit: "contain" }} /> : <Icon name="image" size={22} />}
        </div>
        <div style={{ display: "flex", gap: "var(--sp-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" disabled={!esAdmin || ocupado} onClick={() => entrada.current?.click()}
            style={{ minHeight: "var(--tap)" }}>
            <Icon name="upload" size={16} /> {firma.logo ? "Cambiar el logo" : "Subir el logo"}
          </button>
          {firma.logo && (
            <button type="button" className="btn btn-ghost" disabled={!esAdmin || ocupado}
              onClick={() => hacer(quitarLogoFirma, "Logo quitado: firmas sólo con tu nombre.")} style={{ minHeight: "var(--tap)" }}>
              <Icon name="trash" size={16} /> Quitar
            </button>
          )}
          <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
            aria-label="Escoger el archivo del logo (PNG, JPG o WEBP, hasta 2 MB)" onChange={subir} />
        </div>
      </div>

      <form onSubmit={guardarNombre} style={{ display: "flex", alignItems: "flex-end", gap: "var(--sp-2)", flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--sp-1)", flex: "1 1 240px", maxWidth: 360 }}>
          <label htmlFor={`${ids}-n`} style={{ fontSize: "var(--fs-sm)" }}>Nombre con el que firmas</label>
          <input id={`${ids}-n`} className="input" value={nombre} maxLength={80} disabled={!esAdmin || ocupado}
            placeholder={firma.porDefecto} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!esAdmin || ocupado} style={{ minHeight: "var(--tap)" }}>
          Guardar
        </button>
      </form>
      <p className="hint" style={{ marginTop: "var(--sp-2)", marginBottom: 0 }}>
        {esAdmin ? `Vacío, firmas como «${firma.porDefecto}». El logo, en PNG, JPG o WEBP de hasta 2 MB (con 512 px basta).` : "Sólo el administrador la cambia."}
      </p>
      <div role="status" aria-live="polite">
        {aviso && <p className={aviso.tipo === "error" ? "notice notice-error" : "notice"} style={{ display: "block", marginTop: "var(--sp-2)" }}>{aviso.texto}</p>}
      </div>
    </section>
  );
}
