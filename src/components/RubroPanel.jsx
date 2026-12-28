import { useCallback, useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { Interruptor } from "./Interruptor";
import { leerRubro, guardarRubro, proponerRubro, traerRubro, probarHashtagsRubro } from "../lib/loMejorApi";
import { CADA_RUBRO, FUENTES_RUBRO, MAX_PALABRAS_RUBRO, MAX_HASHTAGS_RUBRO, cadaDe, hashtagLimpio, limpiarPalabrasRubro } from "../lib/rubro";
import { haceCuanto } from "../lib/competencia";
import { segun, modoNegocio } from "../lib/sesionActual";
import "./RubroPanel.css";

// ============================================================
// El RUBRO de un cliente: descubrir lo que está en tendencia sin escoger cuentas
//
// Va dentro de «Lo mejor» del cliente (el botón «Rubro»). NACE APAGADO: nada
// gasta hasta que alguien lo enciende. Aquí se dice con qué palabras y hashtags
// se busca (la IA las propone; se pueden cambiar), cada cuánto, en qué se gasta
// (TikTok y anuncios, un crédito cada uno; Instagram, gratis por Meta si deja
// buscar por hashtag) y se puede buscar YA. La cuenta de créditos, a la vista.
//
// En una empresa de la plataforma, cada cuánto lo fija la plataforma.
// ============================================================

function Lista({ titulo, ayuda, valores, max, prefijo = "", lectura, ocupado, onCambiar, limpiar, marcador }) {
  const ids = useId();
  const [texto, setTexto] = useState("");
  const anadir = (e) => {
    e.preventDefault();
    const nuevas = String(texto).split(",").map(limpiar).filter((v) => v && !valores.includes(v));
    if (!nuevas.length) return;
    setTexto("");
    onCambiar([...valores, ...nuevas].slice(0, max));
  };
  return (
    <div className="rubro-lista" role="group" aria-labelledby={`${ids}-t`}>
      <p id={`${ids}-t`} className="label" style={{ margin: 0 }}>{titulo} <span className="hint">· {valores.length} de {max}</span></p>
      <p className="hint" style={{ margin: 0 }}>{ayuda}</p>
      {valores.length > 0 && (
        <ul className="rubro-chips">
          {valores.map((v) => (
            <li key={v} className="rubro-chip">
              <span>{prefijo}{v}</span>
              {!lectura && (
                <button type="button" className="btn-icon" aria-label={`Quitar «${v}»`} disabled={ocupado} onClick={() => onCambiar(valores.filter((x) => x !== v))}>
                  <Icon name="close" size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!lectura && valores.length < max && (
        <form className="rubro-anadir" onSubmit={anadir} noValidate>
          <label className="sr-only" htmlFor={`${ids}-i`}>{titulo}: añadir</label>
          <input id={`${ids}-i`} className="input" value={texto} maxLength={80} autoComplete="off" disabled={ocupado} placeholder={marcador} onChange={(e) => setTexto(e.target.value)} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={ocupado || !texto.trim()}><Icon name="plus" size={14} /> Añadir</button>
        </form>
      )}
    </div>
  );
}

export default function RubroPanel({ client, lectura = false, onCambio = () => {} }) {
  const ids = useId();
  const clienteId = client.dbId || client.id;
  const [r, setR] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const negocio = modoNegocio();

  const cargar = useCallback(() => leerRubro(clienteId).then(setR, (e) => setError(e.message)), [clienteId]);
  useEffect(() => { void cargar(); }, [cargar]);

  const hacer = async (que, accion) => {
    if (ocupado) return;
    setOcupado(que);
    setError("");
    setAviso("");
    try { await accion(); } catch (e) { setError(e.message); }
    setOcupado("");
  };
  const guardar = (cambios) => hacer("guardar", async () => { setR(await guardarRubro(clienteId, cambios)); });

  const proponer = () => hacer("proponer", async () => {
    const p = await proponerRubro(clienteId);
    setR(await guardarRubro(clienteId, { palabras: p.palabras, hashtags: p.hashtags }));
    setAviso("La IA propuso estas palabras y hashtags. Quita o cambia lo que no sea de tu rubro.");
  });

  const traer = (solo = "") => hacer(`traer${solo}`, async () => {
    const x = await traerRubro(clienteId, solo);
    setR(x.rubro);
    const partes = [
      x.tiktok && `TikTok: ${x.tiktok.guardadas} de ${x.tiktok.vistas}`,
      x.anuncios && `anuncios: ${x.anuncios.guardadas} de ${x.anuncios.vistas}`,
      x.instagram && `Instagram: ${x.instagram.guardadas} de ${x.instagram.vistas}${x.instagram.por === "sc" ? " (por Scrape Creators)" : ""}`,
    ].filter(Boolean);
    setAviso(`«${x.palabra}» · ${partes.join(" · ") || "sin resultados"} · ${x.creditos} ${x.creditos === 1 ? "crédito" : "créditos"}.${x.errores?.length ? ` No se pudo: ${x.errores.join(" · ")}` : ""}`);
    onCambio();
  });

  const probar = () => hacer("probar", async () => {
    const x = await probarHashtagsRubro(clienteId, r?.hashtags?.[0] ?? "");
    setAviso(x.mensaje);
    await cargar();
  });

  if (!r) return error ? <p role="alert" className="rubro-error">{error}</p> : <p className="hint" role="status">Leyendo…</p>;

  const cada = cadaDe(r.cada, r.general);
  // Gratis sólo cuando ya se comprobó que Meta deja buscar por hashtag; sin probar, se cuenta el crédito (lo peor).
  const igGratis = r.hashtagsMeta === "si";
  const igNegado = String(r.hashtagsMeta).startsWith("no");
  const costoDe = (id) => (id === "instagram" ? (igGratis ? 0 : 1) : 1);
  const bloqueado = lectura || Boolean(ocupado);

  return (
    <div className="rubro" role="group" aria-labelledby={`${ids}-t`}>
      <div className="rubro-cabecera">
        <div style={{ minWidth: 0 }}>
          <p id={`${ids}-t`} className="label" style={{ margin: 0 }}><Icon name="trending" size={14} /> {segun(`Lo mejor del rubro de ${client.name}`, "Lo mejor de tu rubro")}</p>
          <p id={`${ids}-d`} className="hint" style={{ margin: 0 }}>
            Busca solo lo más viral de {segun("su", "tu")} rubro en TikTok, Instagram y los anuncios, de cualquier país, para recrearlo. Apagado no gasta nada.
          </p>
        </div>
        <Interruptor encendido={r.activo} disabled={bloqueado} etiquetadoPor={`${ids}-t`} descritoPor={`${ids}-d`} onCambiar={(v) => guardar({ activo: v })} />
      </div>

      {!r.sc && <p className="hint" style={{ margin: 0 }}>{segun("Falta la llave de Scrape Creators (Ajustes → Integraciones): sin ella sólo se puede Instagram por Meta.", "TikTok y los anuncios todavía no están disponibles en tu cuenta.")}</p>}

      <Lista titulo="Palabras del rubro" valores={r.palabras} max={MAX_PALABRAS_RUBRO} lectura={lectura} ocupado={Boolean(ocupado)}
        ayuda="Como las escribe la gente al buscar. En cada búsqueda se usa una y la siguiente vez, la que sigue."
        marcador="cuna para bebé, baby shower ideas…" limpiar={(v) => limpiarPalabrasRubro([v])[0] ?? ""} onCambiar={(palabras) => guardar({ palabras })} />
      <Lista titulo="Hashtags de Instagram" valores={r.hashtags} max={MAX_HASHTAGS_RUBRO} prefijo="#" lectura={lectura} ocupado={Boolean(ocupado)}
        ayuda="De cada uno entra sólo lo más destacado (lo que Instagram pone arriba y además pasa la vara de lo viral)."
        marcador="babyshower, maternidad…" limpiar={hashtagLimpio} onCambiar={(hashtags) => guardar({ hashtags })} />
      {!lectura && (
        <div className="rubro-fila">
          <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(ocupado)} aria-busy={ocupado === "proponer" || undefined} onClick={proponer}>
            <Icon name="sparkles" size={14} /> {ocupado === "proponer" ? "Pensando…" : r.palabras.length ? "Que la IA proponga otras" : "Que la IA las proponga"}
          </button>
        </div>
      )}

      <div className="rubro-ajustes">
        {!negocio && (
          <div className="rubro-campo">
            <label className="label" htmlFor={`${ids}-cada`} style={{ margin: 0 }}>Cada cuánto</label>
            <select id={`${ids}-cada`} className="input" value={r.cada} disabled={bloqueado} onChange={(e) => guardar({ cada: e.target.value })}>
              <option value="">Como todos ({cadaDe("", r.general).corto})</option>
              {CADA_RUBRO.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        )}
        <fieldset className="rubro-campo rubro-fuentes">
          <legend className="label">En qué busca</legend>
          {FUENTES_RUBRO.map((f) => (
            <label key={f.id} className="rubro-check">
              <input type="checkbox" checked={Boolean(r[f.id])} disabled={bloqueado} onChange={(e) => guardar({ [f.id]: e.target.checked })} />
              <span>{f.nombre} <span className="hint">· {costoDe(f.id) ? (f.id === "instagram" && !igNegado ? "gratis si Meta deja; si no, 1 crédito" : "1 crédito") : "gratis"}</span></span>
            </label>
          ))}
        </fieldset>
      </div>

      <p className="hint rubro-estado">
        {r.activo
          ? `Encendido: ${cada.nombre.toLowerCase()}, hasta ${r.creditosPorVuelta} ${r.creditosPorVuelta === 1 ? "crédito" : "créditos"} cada vez. ${r.leidoAt ? `Última búsqueda ${haceCuanto(r.leidoAt)}.` : "Espera su primera búsqueda (en unos minutos)."}`
          : "Apagado: no busca ni gasta."}
        {r.palabraQueToca ? ` Toca «${r.palabraQueToca}».` : ""}
        {r.creditos ? ` Esta semana van ${r.creditos.total} de ${r.creditos.tope} créditos.` : ""}
        {r.piezas ? ` Hay ${r.piezas} piezas de TikTok e Instagram guardadas.` : ""}
      </p>
      {r.error && <p className="rubro-error">La última vez: {r.error}</p>}
      {igNegado && <p className="hint" style={{ margin: 0 }}>Instagram: Meta no deja buscar por hashtag ({String(r.hashtagsMeta).replace(/^no:\s*/, "")}). Mientras, va por Scrape Creators.</p>}
      {!igGratis && !igNegado && !negocio && <p className="hint" style={{ margin: 0 }}>Instagram: aún no se sabe si Meta deja buscar por hashtag. «Probar hashtags de Instagram» lo dice sin gastar.</p>}

      {!lectura && (
        <div className="rubro-fila">
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(ocupado) || !r.palabras.length} aria-busy={ocupado === "traer" || undefined} onClick={() => traer("")}>
            <Icon name="refresh" size={14} /> {ocupado === "traer" ? "Buscando…" : `Buscar ahora (hasta ${r.creditosPorVuelta} ${r.creditosPorVuelta === 1 ? "crédito" : "créditos"})`}
          </button>
          {FUENTES_RUBRO.map((f) => (
            <button key={f.id} type="button" className="btn btn-ghost btn-sm" disabled={Boolean(ocupado) || !r.palabras.length} aria-busy={ocupado === `traer${f.id}` || undefined} onClick={() => traer(f.id)}>
              Más de {f.nombre} ({costoDe(f.id) ? "1 crédito" : "gratis"})
            </button>
          ))}
          {!negocio && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(ocupado)} aria-busy={ocupado === "probar" || undefined} onClick={probar}
              title="Una búsqueda de verdad en Meta, sin créditos: dice si la app tiene permiso para buscar por hashtag">
              Probar hashtags de Instagram
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="rubro-error">{error}</p>}
      <p role="status" aria-live="polite" className={aviso ? "hint rubro-aviso" : "sr-only"}>{aviso}</p>
    </div>
  );
}
