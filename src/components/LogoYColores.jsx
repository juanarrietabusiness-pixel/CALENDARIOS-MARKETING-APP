import { useId, useRef, useState } from "react";
import Icon from "./Icon";
import { guardarIdentidad } from "../lib/marcaApi";
import { subirImagen } from "../lib/estudio";
import { normalizarColor } from "../lib/colores";
import "./LogoYColores.css";

// ============================================================
// «Tu logo y tus colores», en un solo sitio (entrega 3 de docs/auditoria-plataforma-2026-12.md)
//
// Se escoge el logo, sus colores salen solos y con un botón queda en todas partes: la ficha, las piezas y la firma
// (worker/lib/marca/logo.js). Está en Marca → Kit y voz y en el inicio de una empresa.
// ============================================================

const PAPELES = [["principal", "Principal"], ["secundario", "Secundario"], ["acento", "Acento"]];

export default function LogoYColores({ client, lectura = false, titulo = true, onCambio = null }) {
  const ids = useId();
  const entrada = useRef(null);
  const deLaFicha = { principal: client.primaryColor, secundario: client.secondaryColor, acento: client.accentColor };
  const [nuevo, setNuevo] = useState(null); // lo que dio prepararLogo, sin guardar
  const [tres, setTres] = useState(null); // los colores tocados, sin guardar
  const [papel, setPapel] = useState("principal");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const colores = tres ?? deLaFicha;
  const pendiente = Boolean(nuevo || tres);

  const escoger = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setOcupado("leer");
    setAviso(null);
    try {
      const { prepararLogo } = await import("../lib/logoArchivo");
      const listo = await prepararLogo(archivo);
      setNuevo(listo);
      if (listo.tres.principal) setTres(listo.tres);
    } catch (err) {
      setAviso({ mal: true, texto: err.message });
    }
    setOcupado("");
  };

  const guardar = async () => {
    setOcupado("guardar");
    setAviso(null);
    try {
      let logo;
      if (nuevo) logo = (await subirImagen(client.id, nuevo.original)).archivo.clave;
      await guardarIdentidad(client.id, { ...(nuevo ? { logo, miniatura: nuevo.miniatura } : {}), ...(tres ? { colores: tres } : {}) });
      setNuevo(null);
      setTres(null);
      setAviso({ texto: "Guardado. Ya sale en todas tus piezas." });
      await onCambio?.();
    } catch (err) {
      setAviso({ mal: true, texto: err.message || "No se pudo guardar. Inténtalo otra vez." });
    }
    setOcupado("");
  };

  const imagen = nuevo?.miniatura || client.logo;
  return (
    <div className="logo-colores">
      {titulo && <h3 className="crear-titulo">Tu logo y tus colores</h3>}
      <div className="logo-colores-logo">
        <span className="logo-colores-vista">{imagen ? <img src={imagen} alt={`Logo de ${client.name}`} /> : <Icon name="image" size={28} />}</span>
        {!lectura && (
          <button type="button" className={imagen ? "btn btn-secondary" : "btn btn-primary"} disabled={Boolean(ocupado)} onClick={() => entrada.current?.click()}>
            <Icon name="upload" size={18} /> {ocupado === "leer" ? "Leyendo…" : imagen ? "Cambiar mi logo" : "Subir mi logo"}
          </button>
        )}
        <input ref={entrada} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Escoger el archivo de tu logo" onChange={escoger} />
      </div>

      <fieldset className="logo-colores-tres" disabled={lectura || Boolean(ocupado)}>
        <legend className="sr-only">Los colores de tu marca</legend>
        {PAPELES.map(([k, nombre]) => (
          <label key={k} htmlFor={`${ids}-${k}`} data-activo={nuevo && papel === k ? "" : undefined}>
            <input id={`${ids}-${k}`} type="color" value={(normalizarColor(colores[k]) || "#FFFFFF").toLowerCase()} onFocus={() => setPapel(k)}
              onChange={(e) => setTres({ ...colores, [k]: normalizarColor(e.target.value) })} />
            <span>{nombre}</span>
          </label>
        ))}
      </fieldset>
      {nuevo?.colores.length > 1 && (
        <div className="logo-colores-del-logo" role="group" aria-label={`Colores de tu logo: toca uno para usarlo de ${PAPELES.find(([k]) => k === papel)[1].toLowerCase()}`}>
          <span className="hint">De tu logo:</span>
          {nuevo.colores.map((c) => (
            <button key={c} type="button" style={{ background: c }} aria-label={`Usar ${c}`} aria-pressed={colores[papel] === c} onClick={() => setTres({ ...colores, [papel]: c })} />
          ))}
        </div>
      )}

      {pendiente && !lectura && (
        <div className="logo-colores-guardar">
          <button type="button" className="btn btn-primary" disabled={Boolean(ocupado)} onClick={guardar}>{ocupado === "guardar" ? "Guardando…" : "Guardar mi marca"}</button>
          <button type="button" className="btn btn-ghost" disabled={Boolean(ocupado)} onClick={() => { setNuevo(null); setTres(null); setAviso(null); }}>Cancelar</button>
        </div>
      )}
      <div role={aviso?.mal ? "alert" : "status"}>{aviso && <p className={aviso.mal ? "notice notice-error" : "hint"} style={{ margin: 0 }}>{aviso.texto}</p>}</div>
    </div>
  );
}
