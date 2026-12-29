import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Icon from "../Icon";
import SelectorFecha from "../SelectorFecha";
import DialogoActivar from "./DialogoActivar";
import * as api from "../../lib/anunciosApi";
import { navegar } from "../../lib/rutas";
import {
  OBJETIVOS, CATEGORIAS_ESPECIALES, PAISES, EDAD_MIN, EDAD_MAX, RADIO_MIN_ESPECIAL_KM,
  DESTINOS, verWhatsApp, admiteDestino, optimizacionDe, anunciosDelConjunto, variantesDe, TIPOS_CONJUNTO, MAX_CONJUNTOS, MAX_ANUNCIOS, MAX_ANUNCIOS_CONJUNTO, PASOS_CAMPANA,
  borradorVacio, normalizarBorrador, conjuntoVacio, anuncioVacio, validarBorrador, erroresDelPaso,
  formatoMoneda, nombrePais, diasEntre, deMenores, destinoDe, presupuestoDelBorrador, reparteLaCampana, textoReparte, MODOS_GUARDAR, resumenDeLanzar,
} from "../../lib/anuncios";
import { fechaEnZona } from "../../lib/agenda";
import { revisionPrevia, RETOQUES, retoquesDe } from "../../lib/revisionPrevia";
import FilaInterruptor from "../Interruptor";
import { Selector, EditorAnuncio, ListaDeRevision, VistaPrevia } from "./EditorAnuncio";
import { useMediosDelAnuncio } from "../../hooks/useMediosDelAnuncio";
import { zonaDelEspacio } from "../../lib/zona";
import { piezasPorSubir, conMedioSubido } from "../../lib/loteABorrador";
import { tamanoDicho } from "../../lib/publicosMeta";
import { CrearPublico } from "./PublicosMeta";
import EnCampana from "./EnCampana";
import NumeroWhatsApp from "./NumeroWhatsApp";
import SaludoWhatsApp from "./SaludoWhatsApp";
import { saludoDe } from "../../lib/saludoAnuncio";
import FormularioMeta from "./FormularioMeta";
import PuntosDelMapa from "./PuntosDelMapa";

// ============================================================
// Anuncios → Crear: el editor de una campaña, en tres columnas
//
//   izquierda — los pasos (objetivo, públicos, anuncios, revisar), con lo
//               escogido en cada uno; se salta a cualquiera
//   centro    — el paso: objetivo y fechas · de 1 a 3 conjuntos · de 1 a 6
//               anuncios, con la pieza de cinco sitios (lo del calendario
//               sin publicar, la galería, lo publicado, Lo mejor y la
//               biblioteca de anuncios) · la revisión
//   derecha   — la vista previa del anuncio y «¿Cómo lo guardo?»:
//               · Borrador en el calendario (D1, 0086; no toca Meta)
//               · Crear en Meta en pausa
//               · Lanzar ya — sólo quien puede lanzar; antes de crear nada,
//                 lo que se va a gastar y escribir ACTIVAR (DialogoActivar).
//                 El servidor vuelve a exigir el permiso y `confirmado`.
//
// Cada paso se valida con `validarBorrador()`, la misma función que usa el
// servidor antes de crear: lo que aquí se deja pasar y allí no, es un
// fallo de esta pantalla. El borrador se guarda SIN validar: está a medias.
//
// El medio se sube a Meta al escogerlo (imagen → hash; video → Meta lo
// descarga y lo procesa, y aquí se espera a que esté listo). Así «Crear»
// es una sola llamada.
//
// `inicial` abre el editor con un borrador ya escrito (uno guardado, el del
// plan de campañas o el del estratega): se revisa paso a paso igual.
// ============================================================

const ESPERA_VIDEO_MS = 4000;

function Errores({ lista }) {
  if (!lista.length) return null;
  return (
    <ul role="alert" className="notice notice-error anu-errores">
      {lista.map((e, i) => <li key={`${e.campo}-${i}`}>{e.mensaje}</li>)}
    </ul>
  );
}

// ------------------------------------------------------------
// 1. Objetivo
// ------------------------------------------------------------

function PasoObjetivo({ b, poner, ids, pixelesCuenta, clientId }) {
  const especial = b.categorias.length > 0;
  const destinos = Object.entries(DESTINOS).filter(([id]) => admiteDestino(b.objetivo, id));
  const destino = destinoDe(b);
  const conPixel = Boolean(optimizacionDe(b)?.pixel);
  const dias = b.fin ? diasEntre(b.inicio, b.fin) : 0;
  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${ids}-nombre`}>Nombre de la campaña</label>
        <input id={`${ids}-nombre`} className="input" value={b.nombre} maxLength={200} onChange={(e) => poner({ nombre: e.target.value })} placeholder="Ej.: Octubre · Ventas · Sofá cama" />
      </div>
      <EnCampana clientId={clientId} valor={b.enCampana} poner={poner} />
      {!b.enCampana?.id && <fieldset className="anu-fieldset">
        <legend className="label">¿Qué quieres conseguir?</legend>
        <div className="anu-objetivos">
          {Object.entries(OBJETIVOS).map(([id, o]) => (
            <label key={id} className="anu-objetivo" data-activo={b.objetivo === id || undefined}>
              <input type="radio" name={`${ids}-objetivo`} value={id} checked={b.objetivo === id} onChange={() => poner({ objetivo: id })} />
              <span className="anu-objetivo-nombre">{o.nombre}</span>
              <span className="hint">{o.descripcion}</span>
            </label>
          ))}
        </div>
      </fieldset>}
      {destinos.length > 1 && (
        <fieldset className="anu-fieldset">
          <legend className="label">¿A dónde lleva el anuncio?</legend>
          <div className="segmented" role="group" aria-label="A dónde lleva el anuncio">
            {destinos.map(([id, d]) => (
              <button key={id} type="button" className={`segmented-btn ${destino === id ? "active" : ""}`} aria-pressed={destino === id} onClick={() => poner({ destino: id })}>
                {id === "whatsapp" && <Icon name="message" size={14} />} {d.nombre}
              </button>
            ))}
          </div>
          <p className="hint">
            {destino === "whatsapp"
              ? "El botón abre una conversación de WhatsApp. Meta optimiza por conversaciones."
              : DESTINOS[destino].descripcion}
          </p>
        </fieldset>
      )}
      {destino === "whatsapp" && <NumeroWhatsApp clientId={clientId} valor={b.whatsapp} onCambiar={(whatsapp) => poner({ whatsapp })} />}
      {destino === "whatsapp" && <SaludoWhatsApp saludo={b.saludo} mensaje={b.mensajeChat} onCambiar={poner} />}
      {destino === "formulario" && <FormularioMeta clientId={clientId} valor={b.formularioId} onEscoger={(f) => poner({ formularioId: f.id, formularioNombre: f.nombre })} />}
      {conPixel && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-pixel`}>Píxel de Meta de la web</label>
          <select id={`${ids}-pixel`} className="input" value={b.pixelId} onChange={(e) => poner({ pixelId: e.target.value })}>
            <option value="">{pixelesCuenta === null ? "Cargando píxeles…" : pixelesCuenta.length ? "Escoge el píxel" : "Esta cuenta no tiene píxel"}</option>
            {(pixelesCuenta ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre || p.id}</option>)}
          </select>
          {pixelesCuenta?.length === 0 && <p className="hint">Sin píxel no se miden los resultados en la web. Lleva la campaña a WhatsApp o al formulario de Meta, usa «Tráfico» o instala el píxel primero.</p>}
        </div>
      )}
      <div className="anu-fechas">
        <div className="field">
          <span className="label">Empieza <span className="hint">(opcional)</span></span>
          <SelectorFecha value={b.inicio || null} onChange={(f) => poner({ inicio: f || "" })} etiqueta="Fecha de inicio" vacio="Al encenderla" prefijo="" />
        </div>
        <div className="field">
          <span className="label">Termina <span className="hint">(opcional con presupuesto diario)</span></span>
          <SelectorFecha value={b.fin || null} onChange={(f) => poner({ fin: f || "" })} etiqueta="Fecha de fin" vacio="Sin fecha de fin" prefijo="" />
        </div>
      </div>
      {dias > 0 && <p className="hint">{dias} días.</p>}
      <div className="field">
        <label className="anu-check">
          <input type="checkbox" checked={especial} onChange={(e) => poner({ categorias: e.target.checked ? [CATEGORIAS_ESPECIALES[0].id] : [] })} />
          <span>Es de una <strong>categoría especial</strong> (vivienda, empleo, crédito o política)</span>
        </label>
        <p className="hint">Meta obliga a declararlo, y entonces no deja escoger edad, sexo ni públicos similares. Si no es tu caso, déjalo sin marcar.</p>
        {especial && (
          <div className="anu-especial">
            <div className="anu-chips" role="group" aria-label="Categorías especiales">
              {CATEGORIAS_ESPECIALES.map((c) => {
                const on = b.categorias.includes(c.id);
                return (
                  <button key={c.id} type="button" className="filter-chip" aria-pressed={on}
                    onClick={() => poner({ categorias: on ? b.categorias.filter((x) => x !== c.id) : [...b.categorias, c.id] })}>
                    {c.nombre}
                  </button>
                );
              })}
            </div>
            <label className="label" htmlFor={`${ids}-paiscat`}>País donde aplica</label>
            <select id={`${ids}-paiscat`} className="input" value={b.paisCategoria} onChange={(e) => poner({ paisCategoria: e.target.value })}>
              {PAISES.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
            </select>
          </div>
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------
// 2. Públicos (conjuntos)
// ------------------------------------------------------------

function BuscarEnMeta({ id, etiqueta, placeholder, buscar, onElegir, pintar, yaEsta }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [fallo, setFallo] = useState("");
  const enviar = async (e) => {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBuscando(true);
    setFallo("");
    try {
      const r = await buscar(q.trim());
      setLista(r);
      if (!r.length) setFallo("Meta no encontró nada con eso.");
    } catch (err) { setFallo(err.message); }
    setBuscando(false);
  };
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{etiqueta}</label>
      <form className="anu-buscar" onSubmit={enviar} role="search">
        <input id={id} className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoComplete="off" />
        <button type="submit" className="btn btn-secondary" disabled={buscando || q.trim().length < 2}>
          <Icon name="search" size={16} /> {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {fallo && <p className="hint" role="alert">{fallo}</p>}
      {lista.length > 0 && (
        <ul className="anu-lista-ciudades" aria-label="Encontrados">
          {lista.map((x) => (
            <li key={x.key ?? x.id}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={yaEsta(x)} onClick={() => { onElegir(x); setLista([]); setQ(""); }}>
                <Icon name="plus" size={14} /> {pintar(x)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const millones = (n) => (n ? ` · ${n >= 1e6 ? `${Math.round(n / 1e5) / 10} M` : `${Math.round(n / 1e3)} mil`}` : "");

/** Públicos de la cuenta como chips que se encienden y apagan (aria-pressed). */
function ChipsPublicos({ etiqueta, publicos, elegidos, onCambiar, deshabilitados = [] }) {
  if (publicos === null) return <p className="hint" role="status">Cargando los públicos de la cuenta…</p>;
  const lista = (publicos ?? []).filter((p) => !p.similar);
  if (!lista.length) return <p className="hint">Esta cuenta no tiene públicos personalizados. Créalos en «Crear un público», aquí abajo.</p>;
  const on = (p) => elegidos.some((x) => String(x.id) === String(p.id));
  return (
    <div className="anu-chips" role="group" aria-label={etiqueta}>
      {lista.map((p) => (
        <button key={p.id} type="button" className="filter-chip" aria-pressed={on(p)} disabled={!on(p) && deshabilitados.includes(String(p.id))}
          onClick={() => onCambiar(on(p) ? elegidos.filter((x) => String(x.id) !== String(p.id)) : [...elegidos, { id: String(p.id), nombre: p.nombre }])}>
          {p.nombre} · {tamanoDicho(p)}
        </button>
      ))}
    </div>
  );
}

function EditorConjunto({ reparte, c, i, especial, cuenta, ids, clientId, ponerC, publicos, onPublicos }) {
  const pub = c.publico;
  const ponerPub = (cambios) => ponerC({ publico: { ...pub, ...cambios } });
  const edades = Array.from({ length: EDAD_MAX - EDAD_MIN + 1 }, (_, k) => EDAD_MIN + k);
  const id = `${ids}-c${i}`;
  const [origen, setOrigen] = useState("");
  const [creando, setCreando] = useState(false);
  const [resolviendo, setResolviendo] = useState(false);
  const sugeridos = Array.isArray(c.sugeridos) ? c.sugeridos : [];

  /** Los intereses que propuso el estratega (palabras) se buscan en Meta: se queda el primero que encuentre de cada uno. */
  const resolver = async (palabras) => {
    setResolviendo(true);
    setFallo("");
    const intereses = [...pub.intereses];
    const sinEncontrar = [];
    for (const w of palabras) {
      try {
        const x = (await api.buscarIntereses(clientId, w))[0];
        if (x && !intereses.some((y) => y.id === x.id)) intereses.push({ id: x.id, nombre: x.nombre });
        if (!x) sinEncontrar.push(w);
      } catch (e) { setFallo(e.message); sinEncontrar.push(w); break; }
    }
    ponerC({ publico: { ...pub, intereses }, sugeridos: sugeridos.filter((w) => !palabras.includes(w) || sinEncontrar.includes(w)) });
    if (sinEncontrar.length) setFallo(`Meta no tiene estos intereses: ${sinEncontrar.join(", ")}. Busca otros parecidos.`);
    setResolviendo(false);
  };
  const [fallo, setFallo] = useState("");
  const monto = Number(c.presupuesto.monto) || 0;

  const crearSimilar = async () => {
    setCreando(true);
    setFallo("");
    try {
      const nuevo = await api.crearSimilar(clientId, { origenId: origen, pais: pub.paises[0] || "PA", porcentaje: 1 });
      onPublicos((l) => [...(l ?? []), nuevo]);
      ponerPub({ similares: [{ id: nuevo.id, nombre: nuevo.nombre }] });
    } catch (e) { setFallo(e.message); }
    setCreando(false);
  };

  return (
    <div className="anu-conjunto">
      <div className="anu-fechas">
        <div className="field">
          <label className="label" htmlFor={`${id}-nombre`}>Nombre del conjunto</label>
          <input id={`${id}-nombre`} className="input" value={c.nombre} maxLength={80} onChange={(e) => ponerC({ nombre: e.target.value })} placeholder={TIPOS_CONJUNTO[c.tipo]?.nombre ?? ""} />
        </div>
        {reparte ? (
          <p className="hint">Sin presupuesto propio: la campaña reparte {textoReparte(reparte, cuenta.moneda)} entre todos sus conjuntos. Ese presupuesto no cambia; al encender éste, los que ya corren pueden recibir menos.</p>
        ) : (
          <div className="field">
            <label className="label" htmlFor={`${id}-monto`}>Presupuesto {c.presupuesto.tipo === "total" ? "total" : "al día"} ({cuenta.moneda})</label>
            <div className="anu-monto">
              <input id={`${id}-monto`} className="input" type="number" inputMode="decimal" min="0" step="0.01" value={c.presupuesto.monto}
                onChange={(e) => ponerC({ presupuesto: { ...c.presupuesto, monto: e.target.value } })} placeholder="Ej.: 5" />
              <div className="segmented" role="group" aria-label="Tipo de presupuesto">
                {[["diario", "Diario"], ["total", "Total"]].map(([t, nombre]) => (
                  <button key={t} type="button" className={`segmented-btn ${c.presupuesto.tipo === t ? "active" : ""}`} aria-pressed={c.presupuesto.tipo === t}
                    onClick={() => ponerC({ presupuesto: { ...c.presupuesto, tipo: t } })}>{nombre}</button>
                ))}
              </div>
            </div>
            {cuenta.minimoDiario ? <p className="hint">Mínimo de la cuenta: {formatoMoneda(deMenores(cuenta.minimoDiario, cuenta.moneda), cuenta.moneda)} al día.</p> : null}
            {monto > 0 && <p className="hint">{formatoMoneda(monto, cuenta.moneda)} {c.presupuesto.tipo === "total" ? "en total" : "al día"}.</p>}
          </div>
        )}
      </div>

      <fieldset className="anu-fieldset">
        <legend className="label">Tipo de público</legend>
        <div className="anu-chips" role="group" aria-label="Tipo de público">
          {Object.entries(TIPOS_CONJUNTO).map(([t, d]) => (
            <button key={t} type="button" className="filter-chip" aria-pressed={c.tipo === t} title={d.ayuda}
              disabled={especial && t === "similares"} onClick={() => ponerC({ tipo: t })}>{d.nombre}</button>
          ))}
        </div>
        <p className="hint">{TIPOS_CONJUNTO[c.tipo]?.ayuda}</p>
      </fieldset>

      {(c.tipo === "intereses" || c.tipo === "advantage") && (
        <>
          <BuscarEnMeta id={`${id}-int`} etiqueta={c.tipo === "advantage" ? "Intereses como sugerencia (opcional)" : "Intereses"} placeholder="Ej.: muebles, decoración, hogar"
            buscar={(q) => api.buscarIntereses(clientId, q)} yaEsta={(x) => pub.intereses.some((y) => y.id === x.id)}
            pintar={(x) => `${x.nombre}${millones(x.tamano)}${x.ruta ? ` · ${x.ruta}` : ""}`}
            onElegir={(x) => ponerPub({ intereses: [...pub.intereses, { id: x.id, nombre: x.nombre }] })} />
          {sugeridos.length > 0 && (
            <div className="anu-sugeridos">
              <span className="hint">Sugeridos por el estratega:</span>
              <div className="anu-chips" role="group" aria-label="Intereses sugeridos">
                {sugeridos.map((w) => (
                  <button key={w} type="button" className="filter-chip" disabled={resolviendo} onClick={() => resolver([w])}><Icon name="plus" size={12} /> {w}</button>
                ))}
                <button type="button" className="btn btn-secondary btn-sm" disabled={resolviendo} onClick={() => resolver(sugeridos)}>{resolviendo ? "Buscando en Meta…" : "Buscar todos en Meta"}</button>
              </div>
              {fallo && <p className="hint" role="alert">{fallo}</p>}
            </div>
          )}
          {pub.intereses.length > 0 && (
            <div className="anu-chips" role="group" aria-label="Intereses escogidos">
              {pub.intereses.map((x) => (
                <button key={x.id} type="button" className="filter-chip" aria-pressed="true" aria-label={`Quitar ${x.nombre}`}
                  onClick={() => ponerPub({ intereses: pub.intereses.filter((y) => y.id !== x.id) })}>{x.nombre} <Icon name="close" size={12} /></button>
              ))}
            </div>
          )}
        </>
      )}

      {c.tipo === "similares" && (
        <div className="field">
          <label className="label" htmlFor={`${id}-sim`}>Público similar</label>
          <select id={`${id}-sim`} className="input" value={pub.similares[0]?.id ?? ""}
            onChange={(e) => { const p = (publicos ?? []).find((x) => x.id === e.target.value); ponerPub({ similares: p ? [{ id: p.id, nombre: p.nombre }] : [] }); }}>
            <option value="">{publicos === null ? "Cargando públicos…" : "Escoge un público"}</option>
            {(publicos ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.similar ? " (similar)" : ""} · {tamanoDicho(p)}</option>)}
          </select>
          {(publicos ?? []).some((p) => !p.similar) && (
            <div className="anu-similar-nuevo">
              <label className="label" htmlFor={`${id}-origen`}>O crea uno similar al 1 % de…</label>
              <div className="anu-buscar">
                <select id={`${id}-origen`} className="input" value={origen} onChange={(e) => setOrigen(e.target.value)}>
                  <option value="">Escoge el público de origen</option>
                  {publicos.filter((p) => !p.similar).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                <button type="button" className="btn btn-secondary" disabled={!origen || creando} onClick={crearSimilar}>{creando ? "Creando…" : "Crear similar"}</button>
              </div>
              <p className="hint">Un público no gasta nada. Meta tarda unas horas en llenarlo.</p>
            </div>
          )}
          {publicos?.length === 0 && <p className="hint">Esta cuenta no tiene públicos. Crea uno en «Crear un público», aquí abajo.</p>}
          {fallo && <p className="hint" role="alert">{fallo}</p>}
        </div>
      )}

      {c.tipo === "personalizados" && (
        <fieldset className="anu-fieldset">
          <legend className="label">Públicos de la cuenta (quién lo ve)</legend>
          <ChipsPublicos etiqueta="Públicos incluidos" publicos={publicos} elegidos={pub.personalizados ?? []}
            deshabilitados={(pub.excluidos ?? []).map((x) => String(x.id))} onCambiar={(l) => ponerPub({ personalizados: l })} />
        </fieldset>
      )}

      <fieldset className="anu-fieldset">
        <legend className="label">Excluir (que no lo vean, opcional)</legend>
        <ChipsPublicos etiqueta="Públicos excluidos" publicos={publicos} elegidos={pub.excluidos ?? []}
          deshabilitados={(c.tipo === "personalizados" ? pub.personalizados ?? [] : []).map((x) => String(x.id))} onCambiar={(l) => ponerPub({ excluidos: l })} />
      </fieldset>

      <details className="anu-mas">
        <summary>Crear un público (interactuaron, escribieron, visitaron la web, compraron, lista de clientes, similar)</summary>
        <div className="anu-mas-cuerpo"><CrearPublico clientId={clientId} publicos={publicos ?? []} onCreado={() => { api.publicos(clientId).then(onPublicos).catch(() => {}); }} /></div>
      </details>

      {c.delPlan && (
        <div className="anu-del-plan">
          <p><Icon name="info" size={14} /> <strong>Del plan:</strong> {c.delPlan.texto || "—"}</p>
          {c.delPlan.incluye?.length > 0 && <p className="hint">Públicos del plan: {c.delPlan.incluye.join(", ")}</p>}
          {c.delPlan.excluye?.length > 0 && <p className="hint">Excluir según el plan: {c.delPlan.excluye.join(", ")}</p>}
          {c.delPlan.sinCuenta?.length > 0 && (
            <p className="hint">No los encontré en la cuenta (escógelos a mano o créalos en el Ads Manager): {c.delPlan.sinCuenta.join(", ")}</p>
          )}
        </div>
      )}

      <PuntosDelMapa clientId={clientId} puntos={pub.puntos ?? []} especial={especial} onCambiar={(puntos) => ponerPub({ puntos, ...(puntos.length ? { paises: [] } : {}) })} />

      <fieldset className="anu-fieldset">
        <legend className="label">Países</legend>
        <div className="anu-chips" role="group" aria-label="Países">
          {PAISES.map((p) => {
            const on = pub.paises.includes(p.codigo);
            return (
              <button key={p.codigo} type="button" className="filter-chip" aria-pressed={on}
                onClick={() => ponerPub({ paises: on ? pub.paises.filter((x) => x !== p.codigo) : [...pub.paises, p.codigo] })}>
                {p.nombre}
              </button>
            );
          })}
        </div>
      </fieldset>

      <BuscarEnMeta id={`${id}-ciudad`} etiqueta="Ciudades (en vez del país entero)" placeholder="Ej.: David, Chiriquí"
        buscar={(q) => api.buscarCiudades(clientId, q)} yaEsta={(x) => pub.ciudades.some((y) => y.key === x.key)}
        pintar={(x) => `${x.nombre}${x.region ? `, ${x.region}` : ""} · ${nombrePais(x.pais)}`}
        onElegir={(x) => ponerPub({ ciudades: [...pub.ciudades, { ...x, radio: especial ? RADIO_MIN_ESPECIAL_KM : 0 }] })} />
      {pub.ciudades.length > 0 && (
        <ul className="anu-ciudades">
          {pub.ciudades.map((x) => (
            <li key={x.key}>
              <span>{x.nombre} · {nombrePais(x.pais)}</span>
              <label className="sr-only" htmlFor={`${id}-radio-${x.key}`}>Radio alrededor de {x.nombre}</label>
              <select id={`${id}-radio-${x.key}`} className="input anu-radio" value={Number(x.radio) || 0}
                onChange={(e) => ponerPub({ ciudades: pub.ciudades.map((y) => (y.key === x.key ? { ...y, radio: Number(e.target.value) } : y)) })}>
                {[...new Set([0, 17, 25, 40, 80, Number(x.radio) || 0])].sort((p, q) => p - q).filter((r) => !especial || r >= RADIO_MIN_ESPECIAL_KM).map((r) => <option key={r} value={r}>{r ? `+${r} km` : "Sólo la ciudad"}</option>)}
              </select>
              <button type="button" className="btn-icon" aria-label={`Quitar ${x.nombre}`} onClick={() => ponerPub({ ciudades: pub.ciudades.filter((y) => y.key !== x.key) })}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="anu-fechas">
        <div className="field">
          <label className="label" htmlFor={`${id}-emin`}>Edad desde</label>
          <select id={`${id}-emin`} className="input" value={pub.edadMin} disabled={especial} onChange={(e) => ponerPub({ edadMin: Number(e.target.value) })}>
            {edades.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor={`${id}-emax`}>hasta</label>
          <select id={`${id}-emax`} className="input" value={pub.edadMax} disabled={especial || c.tipo === "advantage"} onChange={(e) => ponerPub({ edadMax: Number(e.target.value) })}>
            {edades.map((n) => <option key={n} value={n}>{n === EDAD_MAX ? `${n}+` : n}</option>)}
          </select>
        </div>
      </div>
      <div className="segmented" role="group" aria-label="Sexo">
        {[["todos", "Todos"], ["mujeres", "Mujeres"], ["hombres", "Hombres"]].map(([s, nombre]) => (
          <button key={s} type="button" className={`segmented-btn ${pub.sexo === s ? "active" : ""}`} aria-pressed={pub.sexo === s}
            disabled={especial && s !== "todos"} onClick={() => ponerPub({ sexo: s })}>
            {nombre}
          </button>
        ))}
      </div>
      {especial && <p className="hint">Con categoría especial, Meta exige todas las edades y los dos sexos.</p>}
      {c.tipo === "advantage" && <p className="hint">Con Advantage+, Meta puede salirse de la edad y los intereses si encuentra mejores resultados; el lugar sí se respeta.</p>}
    </div>
  );
}

function PasoPublicos({ b, poner, ids, clientId, cuenta }) {
  const [activo, setActivo] = useState(0);
  const [publicos, setPublicos] = useState(null);
  const especial = b.categorias.length > 0;
  const i = Math.min(activo, b.conjuntos.length - 1);
  const c = b.conjuntos[i];
  const ponerC = (cambios) => poner((p) => ({ conjuntos: p.conjuntos.map((x, j) => (j === i ? { ...x, ...cambios } : x)) }));
  // Siempre: excluir vale con cualquier tipo de conjunto.
  useEffect(() => {
    if (publicos !== null) return;
    api.publicos(clientId).then(setPublicos).catch(() => setPublicos([]));
  }, [publicos, clientId]);

  const anadir = () => {
    // El que sigue en la receta de la agencia: intereses, Advantage+, similares.
    const tipos = ["intereses", "advantage", "similares"].filter((t) => !b.conjuntos.some((x) => x.tipo === t));
    const nuevo = { ...conjuntoVacio(tipos[0] ?? "abierto"), publico: { ...c.publico, intereses: [], similares: [] }, presupuesto: { ...c.presupuesto } };
    poner((p) => ({ conjuntos: [...p.conjuntos, nuevo] }));
    setActivo(b.conjuntos.length);
  };
  const total = presupuestoDelBorrador(b);

  return (
    <>
      <p className="hint" style={{ marginTop: 0 }}>
        Cada conjunto es un público con su presupuesto; {b.conjuntos.some((x) => x.idea) ? "esta campaña lleva los anuncios de cada idea en su conjunto." : "los anuncios van en todos."} Lo habitual en ventas: uno por intereses, uno
        Advantage+ y uno de similares.
      </p>
      <Selector etiqueta="Conjuntos" lista={b.conjuntos} activo={i} onActivo={setActivo} max={MAX_CONJUNTOS} onAnadir={anadir} textoAnadir="Añadir público"
        nombreDe={(x, k) => x.nombre || `${k + 1}. ${TIPOS_CONJUNTO[x.tipo]?.nombre ?? "Conjunto"}`} />
      <EditorConjunto key={i} reparte={reparteLaCampana(b)} c={c} i={i} especial={especial} cuenta={cuenta} ids={ids} clientId={clientId} ponerC={ponerC} publicos={publicos} onPublicos={setPublicos} />
      {b.conjuntos.length > 1 && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { poner((p) => ({ conjuntos: p.conjuntos.filter((_, j) => j !== i) })); setActivo(0); }}>
          <Icon name="trash" size={14} /> Quitar este conjunto
        </button>
      )}
      {(total.diario || total.total) && (
        <p className="hint" role="status">
          En total: {[total.diario && `${formatoMoneda(total.diario, cuenta.moneda)} al día`, total.total && `${formatoMoneda(total.total, cuenta.moneda)} en total`].filter(Boolean).join(" + ")}
          {b.fin && total.diario ? ` · como mucho ${formatoMoneda(total.diario * diasEntre(b.inicio || fechaEnZona(new Date(), cuenta.zona || zonaDelEspacio()), b.fin), cuenta.moneda)} hasta el ${b.fin}` : ""}.
        </p>
      )}
    </>
  );
}

// ------------------------------------------------------------
// 3. Anuncios
// ------------------------------------------------------------

function PasoAnuncios({ b, poner, ids, clientId, activo, setActivo, onSalir }) {
  const { lista, fuente, setFuente, subiendo, fallo, subir } = useMediosDelAnuncio(clientId);
  const i = Math.min(activo, b.anuncios.length - 1);
  const [subiendoTodas, setSubiendoTodas] = useState("");
  const [falloTodas, setFalloTodas] = useState("");
  const porSubir = piezasPorSubir(b);
  /** Sube a la cuenta publicitaria las piezas ya escogidas (las de un lote), una tras otra. No crea anuncios ni gasta. */
  const subirTodas = async () => {
    setFalloTodas("");
    const fallos = [];
    for (const [k, p] of porSubir.entries()) {
      setSubiendoTodas(`Subiendo ${k + 1} de ${porSubir.length}…`);
      try {
        const r = await api.prepararMedio(clientId, p.clave);
        poner((x) => conMedioSubido(x, p, { ...r, src: `/api/media/${p.clave}` }));
      } catch (e) { fallos.push(`Anuncio ${p.anuncio + 1}: ${e.message}`); }
    }
    setFalloTodas(fallos.join(" "));
    setSubiendoTodas("");
  };
  const ideaDeConjunto = (x, k) => x.idea || `conjunto-${k + 1}`;
  /** En qué conjunto va este anuncio: en todos o sólo en uno (que entonces se queda con los suyos). */
  const ponerEnConjunto = (valor) => poner((p) => ({
    conjuntos: p.conjuntos.map((x, k) => (valor !== "" && ideaDeConjunto(x, k) === valor ? { ...x, idea: valor } : x)),
    anuncios: p.anuncios.map((x, j) => (j === i ? { ...x, idea: valor } : x)),
  }));
  const ponerA = (cambios) => poner((p) => ({
    anuncios: p.anuncios.map((x, j) => (j === i ? { ...x, ...(typeof cambios === "function" ? cambios(x) : cambios) } : x)),
  }));

  return (
    <>
      <p className="hint" style={{ marginTop: 0 }}>
        De 4 a 6 anuncios distintos (foto del producto, reel, carrusel…) para que Meta encuentre el que mejor funciona: como mucho
        {" "}{MAX_ANUNCIOS_CONJUNTO} por conjunto. {b.conjuntos.some((x) => x.idea) ? "Aquí cada idea va en su conjunto." : "Cada anuncio va en todos los públicos."}
      </p>
      {porSubir.length > 0 && (
        <div className="anu-del-plan">
          <p><Icon name="info" size={14} /> {porSubir.length === 1 ? "Falta 1 pieza por subir" : `Faltan ${porSubir.length} piezas por subir`} a la cuenta publicitaria. No publica nada ni gasta.</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(subiendoTodas)} onClick={subirTodas}><Icon name="upload" size={14} /> {subiendoTodas || (porSubir.length === 1 ? "Subir la pieza" : `Subir las ${porSubir.length} piezas`)}</button>
        </div>
      )}
      {falloTodas && <p role="alert" className="notice notice-error">{falloTodas}</p>}
      <Selector etiqueta="Anuncios" lista={b.anuncios} activo={i} onActivo={setActivo} max={MAX_ANUNCIOS} textoAnadir="Añadir anuncio"
        onAnadir={() => { poner((p) => ({ anuncios: [...p.anuncios, { ...anuncioVacio(), texto: p.anuncios[i]?.texto ?? "", enlace: p.anuncios[i]?.enlace ?? "", boton: p.anuncios[i]?.boton ?? "LEARN_MORE" }] })); setActivo(b.anuncios.length); }}
        nombreDe={(x, k) => x.nombre || `${k + 1}. ${x.formato === "carrusel" ? "Carrusel" : x.medio?.tipo === "video" ? "Video" : "Imagen"}`} />
      {b.conjuntos.length > 1 && (
        <div className="field">
          <label className="label" htmlFor={`${ids}-enconj`}>En qué conjunto va este anuncio</label>
          <select id={`${ids}-enconj`} className="input" value={b.anuncios[i].idea ?? ""} onChange={(e) => ponerEnConjunto(e.target.value)}>
            <option value="">En todos</option>
            {b.conjuntos.map((x, k) => <option key={k} value={ideaDeConjunto(x, k)}>Sólo en «{x.nombre || `Conjunto ${k + 1}`}»</option>)}
          </select>
        </div>
      )}
      <EditorAnuncio key={i} a={b.anuncios[i]} i={i} ids={ids} destino={destinoDe(b)} lista={lista} subir={subir} subiendo={subiendo} ponerA={ponerA}
        fuente={fuente} onFuente={setFuente} onSalir={onSalir} />
      {fallo && <p className="hint" role="alert">{fallo}</p>}
      {b.anuncios.length > 1 && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { poner((p) => ({ anuncios: p.anuncios.filter((_, j) => j !== i) })); setActivo(0); }}>
          <Icon name="trash" size={14} /> Quitar este anuncio
        </button>
      )}
    </>
  );
}

// ------------------------------------------------------------
// 4. Revisar
// ------------------------------------------------------------

function PasoRevisar({ b, cuenta, poner, revision, revisando, falloRevision, onIr, onAceptar, onRevisar }) {
  const obj = OBJETIVOS[b.objetivo];
  const total = presupuestoDelBorrador(b);
  const reparte = reparteLaCampana(b);
  const deConjunto = b.conjuntos.map((_, i) => anunciosDelConjunto(b, i).length);
  const enMeta = deConjunto.reduce((s, n) => s + n, 0);
  const lugares = (pub) => [...(pub.puntos ?? []).map((p) => `a ${p.radio} km de ${p.nombre || `${p.lat}, ${p.lng}`}`), ...pub.paises.map(nombrePais), ...pub.ciudades.map((c) => `${c.nombre}${c.radio ? ` (+${c.radio} km)` : ""}`)].join(", ");
  const filas = [
    ["Campaña", b.enCampana?.id ? `Dentro de «${b.enCampana.nombre}», que ya existe` : b.nombre],
    ["Objetivo", `${obj?.nombre}${destinoDe(b) !== "web" ? ` · ${DESTINOS[destinoDe(b)].nombre}${destinoDe(b) === "formulario" && b.formularioNombre ? ` «${b.formularioNombre}»` : ""}` : ""}`],
    ...(destinoDe(b) === "whatsapp" ? [["WhatsApp", verWhatsApp(b.whatsapp) || "Falta escogerlo"]] : []),
    ...(destinoDe(b) === "whatsapp" && saludoDe(b, b.anuncios[0]).saludo ? [["Saludo del chat", `«${saludoDe(b, b.anuncios[0]).saludo}» · ya escrito: «${saludoDe(b, b.anuncios[0]).mensaje}»`]] : []),
    ["Categoría especial", b.categorias.length ? CATEGORIAS_ESPECIALES.filter((c) => b.categorias.includes(c.id)).map((c) => c.nombre).join(", ") : "Ninguna"],
    ["Presupuesto", reparte ? `Sin presupuesto propio: comparten el de la campaña (${textoReparte(reparte, cuenta.moneda)}), que no cambia` : [total.diario && `${formatoMoneda(total.diario, cuenta.moneda)} al día`, total.total && `${formatoMoneda(total.total, cuenta.moneda)} en total`].filter(Boolean).join(" + ")],
    ["Fechas", `${b.inicio || "Al encenderla"}${b.fin ? ` → ${b.fin}` : " · sin fecha de fin"}`],
    ["En Meta", `${b.conjuntos.length} ${b.conjuntos.length === 1 ? "conjunto" : "conjuntos"}${deConjunto.length > 1 ? ` con ${deConjunto.join(" + ")}` : ""} = ${enMeta} ${enMeta === 1 ? "anuncio" : "anuncios"}`],
  ];
  return (
    <>
      <ListaDeRevision revision={revision} revisando={revisando} fallo={falloRevision} onIr={onIr} onAceptar={onAceptar} onRevisar={onRevisar} />
      <FilaInterruptor
        className="anu-retoques"
        etiqueta="Dejar que Meta retoque los anuncios"
        descripcion={RETOQUES[retoquesDe(b)].texto}
        encendido={retoquesDe(b) === "meta"}
        onCambiar={(si) => poner({ retoques: si ? "meta" : "apagados" })}
      />
      <h3 className="anu-revision-titulo">Lo que se va a crear</h3>
      <dl className="anu-revision">
        {filas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <h3 className="anu-revision-titulo">Públicos</h3>
      <ul className="anu-revision-lista">
        {b.conjuntos.map((c, i) => (
          <li key={i}>
            <strong>{c.nombre || TIPOS_CONJUNTO[c.tipo]?.nombre}</strong> · {reparte ? "sin presupuesto propio" : `${formatoMoneda(Number(c.presupuesto.monto), cuenta.moneda)} ${c.presupuesto.tipo === "total" ? "en total" : "al día"}`}
            <span className="hint"> · {lugares(c.publico)} · {c.publico.edadMin}–{c.publico.edadMax === EDAD_MAX ? `${EDAD_MAX}+` : c.publico.edadMax} años
              {c.publico.intereses.length ? ` · ${c.publico.intereses.map((x) => x.nombre).join(", ")}` : ""}
              {c.tipo === "similares" && c.publico.similares[0] ? ` · ${c.publico.similares[0].nombre}` : ""}
              {c.tipo === "personalizados" && c.publico.personalizados?.length ? ` · ${c.publico.personalizados.map((x) => x.nombre).join(", ")}` : ""}
              {c.publico.excluidos?.length ? ` · sin ${c.publico.excluidos.map((x) => x.nombre).join(", ")}` : ""}</span>
          </li>
        ))}
      </ul>
      <h3 className="anu-revision-titulo">Anuncios</h3>
      <ul className="anu-revision-anuncios">
        {b.anuncios.map((a, i) => {
          const src = a.formato === "carrusel" ? a.tarjetas[0]?.medio?.src : a.medio?.tipo !== "video" ? a.medio?.src : null;
          return (
            <li key={i}>
              {src ? <img src={src} alt="" /> : <span className="anu-medio-video"><Icon name={a.formato === "carrusel" ? "formatCarrusel" : "video"} size={20} /></span>}
              <div>
                <strong>{a.nombre || `Anuncio ${i + 1}`}</strong>
                <span className="hint">{a.formato === "carrusel" ? `Carrusel de ${a.tarjetas.length}` : a.medio?.tipo === "video" ? "Video" : "Imagen"}{a.titulo ? ` · ${a.titulo}` : ""}</span>
                <p>{a.texto}</p>
                {variantesDe(a).varios && <span className="hint">Con {variantesDe(a).textos.length} textos, {variantesDe(a).titulos.length} títulos y {variantesDe(a).descripciones.length} descripciones.</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint" role="note">
        <Icon name="info" size={14} /> «¿Cómo lo guardo?», a la derecha: de borrador, en Meta en pausa (no gasta) o lanzada (gasta, y pide confirmarlo).
      </p>
    </>
  );
}

/** Si Meta no aceptó apagar sus retoques al crear, se dice dónde se apagan a mano. */
const avisoRetoques = (r) => (r?.retoquesSinApagar && !r?.comprobacion ? " Meta no aceptó apagar sus retoques automáticos desde aquí: apágalos en el Ads Manager, en cada anuncio («Mejoras de Advantage+»)." : "");

/** Lo escogido en cada paso, para la columna de la izquierda. */
function resumenDelPaso(n, b, moneda) {
  if (n === 1) {
    const obj = OBJETIVOS[b.objetivo]?.nombre ?? "";
    const { diario, total } = presupuestoDelBorrador(b);
    const dinero = diario ? `${formatoMoneda(diario, moneda)}/día` : total ? `${formatoMoneda(total, moneda)} en total` : "";
    return [obj, destinoDe(b) !== "web" ? DESTINOS[destinoDe(b)].nombre : "", dinero].filter(Boolean).join(" · ");
  }
  if (n === 2) return b.conjuntos.map((c) => c.nombre || TIPOS_CONJUNTO[c.tipo]?.nombre).filter(Boolean).join(" · ");
  if (n === 3) {
    const listos = b.anuncios.filter((a) => (a.formato === "carrusel" ? a.tarjetas.every((t) => t.medio) : a.medio)).length;
    return `${b.anuncios.length} ${b.anuncios.length === 1 ? "anuncio" : "anuncios"}${listos < b.anuncios.length ? ` · ${b.anuncios.length - listos} sin pieza` : ""}`;
  }
  return "Verde, amarillo y rojo";
}

/**
 * @param inicial      borrador para empezar (uno guardado, el del plan o el del estratega)
 * @param borradorId   si viene de «Borrador en el calendario»: se actualiza ese y, al crear en Meta, se borra
 * @param origen       de dónde salió ("plan", "estratega"…), para la nota de la izquierda
 * @param onGuardado   ({ modo, borrador?, campana?, aviso }) → el padre recarga o cierra
 */
export default function AsistenteCampana({
  clientId, cuenta, cliente = "", inicial = null, borradorId: borradorInicial = null, origen = "", puedeLanzar = false,
  rutaLoMejor = "", onCerrar, onGuardado,
}) {
  const ids = useId();
  const hoy = useMemo(() => fechaEnZona(new Date(), cuenta.zona || zonaDelEspacio()), [cuenta.zona]);
  const [b, setB] = useState(() => normalizarBorrador(inicial ? { ...borradorVacio(), ...inicial, inicio: inicial.inicio && inicial.inicio >= hoy ? inicial.inicio : "" } : borradorVacio()));
  const [paso, setPaso] = useState(1);
  const [activo, setActivo] = useState(0);
  const [intentado, setIntentado] = useState(false);
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [escogido, setModo] = useState("borrador");
  const [borradorId, setBorradorId] = useState(borradorInicial);
  const [confirmar, setConfirmar] = useState(null);
  const [pixelesCuenta, setPixeles] = useState(null);
  const cuerpoRef = useRef(null);

  // Estable: el sondeo de los videos depende de ella y no debe reiniciarse con cada tecla.
  const poner = useCallback((cambios) => setB((p) => ({ ...p, ...(typeof cambios === "function" ? cambios(p) : cambios) })), []);
  // Los conjuntos de una campaña que ya existe nacen en pausa: «lanzar» encendería la campaña entera.
  const modo = b.enCampana?.id && escogido === "lanzar" ? "pausa" : escogido;
  const errores = validarBorrador(b, { moneda: cuenta.moneda, minimoDiario: cuenta.minimoDiario, hoy });
  // La revisión antes de publicar: las luces se pintan aquí con los HECHOS que averiguó el servidor (cuenta, página,
  // WhatsApp, píxel, enlace, precios). Sin hechos todavía, lo que depende de ellos sale «revísalo tú».
  const [hechos, setHechos] = useState(null);
  const [revisando, setRevisando] = useState(false);
  const [falloRevision, setFalloRevision] = useState("");
  const revision = useMemo(
    () => revisionPrevia({ borrador: b, moneda: cuenta.moneda, minimoDiario: cuenta.minimoDiario, hoy, hechos: hechos ?? { estadoCuenta: cuenta.estado ?? null }, ahora: new Date() }),
    [b, hechos, cuenta.moneda, cuenta.minimoDiario, cuenta.estado, hoy],
  );
  const bRef = useRef(b);
  bRef.current = b;
  /** Pregunta al servidor (sólo lee) y devuelve la revisión con lo que averiguó; null si no se pudo. */
  const revisar = useCallback(async () => {
    setRevisando(true);
    setFalloRevision("");
    try {
      const r = await api.revisionPrevia(clientId, bRef.current);
      setHechos(r.hechos ?? null);
      return r;
    } catch (e) { setFalloRevision(e.message); return null; } finally { setRevisando(false); }
  }, [clientId]);
  const delPaso = paso < PASOS_CAMPANA.length ? erroresDelPaso(errores, paso) : errores;
  const necesitaPixel = Boolean(optimizacionDe(b)?.pixel);

  useEffect(() => {
    if (!necesitaPixel || pixelesCuenta !== null) return;
    api.pixeles(clientId).then(setPixeles).catch(() => setPixeles([]));
  }, [necesitaPixel, pixelesCuenta, clientId]);

  // Los videos los procesa Meta: se pregunta cada pocos segundos por los que no están listos (de todos los anuncios).
  const pendientes = b.anuncios.map((a) => (a.formato !== "carrusel" && a.medio?.tipo === "video" && a.medio.videoId && !a.medio.listo ? a.medio.videoId : null));
  const clavePendientes = pendientes.filter(Boolean).join(",");
  useEffect(() => {
    if (!clavePendientes) return undefined;
    let vivo = true;
    const t = setInterval(async () => {
      for (const videoId of clavePendientes.split(",")) {
        try {
          const v = await api.estadoVideo(clientId, videoId);
          if (!vivo) return;
          if (v.fallo || v.listo) {
            poner((p) => ({
              anuncios: p.anuncios.map((a) => (a.medio?.videoId !== videoId ? a
                : { ...a, medio: v.fallo ? null : { ...a.medio, listo: true, miniatura: v.miniatura } })),
            }));
            if (v.fallo) setFallo("Meta no pudo procesar un video. Prueba con otro (MP4, H.264).");
          }
        } catch (e) { if (vivo) setFallo(e.message); }
      }
    }, ESPERA_VIDEO_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [clavePendientes, clientId, poner]);

  const ir = (n) => { setPaso(n); setIntentado(false); cuerpoRef.current?.scrollIntoView?.({ block: "nearest" }); };
  // Al llegar a «Revisar» se pregunta una vez; después, con «Volver a revisar».
  useEffect(() => { if (paso === PASOS_CAMPANA.length) revisar(); }, [paso, revisar]);
  const aceptar = (id, si) => poner((p) => ({ revisados: si ? [...new Set([...(p.revisados ?? []), id])] : (p.revisados ?? []).filter((x) => x !== id) }));
  const siguiente = () => {
    if (delPaso.length) { setIntentado(true); return; }
    ir(paso + 1);
  };

  /** «Borrador en el calendario»: sin validar (está a medias). Devuelve el borrador guardado. */
  const guardarBorrador = async () => {
    const datos = { borrador: b, nombre: b.nombre, origen };
    const r = borradorId ? await api.cambiarBorrador(clientId, borradorId, datos) : await api.guardarBorrador(clientId, datos);
    setBorradorId(r.id);
    return r;
  };

  const crearEnMeta = async () => {
    const r = await api.crearCampana(clientId, b);
    // Ya está en Meta: el borrador sobra. Si no se puede borrar, se queda (no se pierde nada).
    if (borradorId) await api.borrarBorrador(clientId, borradorId).catch(() => {});
    return r;
  };

  const guardar = async () => {
    setFallo("");
    setAviso("");
    if (modo !== "borrador" && errores.length) {
      setIntentado(true);
      setPaso(PASOS_CAMPANA.length);
      setFallo("Falta algo para llevarla a Meta: está en la lista de la revisión. Como borrador sí se puede guardar.");
      return;
    }
    if (modo !== "borrador") {
      // Antes de tocar Meta: la revisión con lo de ahora (el enlace, la cuenta). Lo rojo no se sube.
      setCreando(true);
      const r = await revisar();
      setCreando(false);
      if (!(r ?? revision).puedeSubir) {
        setPaso(PASOS_CAMPANA.length);
        setFallo("La revisión tiene algo en rojo: corrígelo antes de llevarla a Meta. Como borrador sí se puede guardar.");
        return;
      }
    }
    if (modo === "lanzar") {
      setConfirmar({ campana: b.nombre || "la campaña", resumen: resumenDeLanzar(b, cuenta.moneda).texto });
      return;
    }
    setCreando(true);
    try {
      if (modo === "borrador") {
        const r = await guardarBorrador();
        setAviso("Borrador guardado. Lo sigues cuando quieras, aquí o desde Claude.");
        onGuardado?.({ modo, borrador: r, cerrar: false });
      } else {
        const r = await crearEnMeta();
        onGuardado?.({ modo, campana: r, cerrar: true, aviso: r.enCampana ? `Los conjuntos nuevos están en «${r.nombre}», en pausa. No gastan hasta que los enciendas: el interruptor de cada conjunto enciende también sus anuncios.${avisoRetoques(r)}` : `«${r.nombre}» está en Meta, en pausa. No gasta hasta activarla.${avisoRetoques(r)}` });
      }
    } catch (e) { setFallo(e.message); }
    setCreando(false);
  };

  /** Lanzar ya: ya se confirmó lo que se gasta. Se crea en pausa y se enciende con `confirmado`. */
  const lanzar = async () => {
    const r = await crearEnMeta();
    try {
      await api.activarCampana(clientId, r.id, true);
    } catch (e) {
      setConfirmar(null);
      onGuardado?.({ modo: "pausa", campana: r, cerrar: true, aviso: `«${r.nombre}» se creó en Meta, pero NO se pudo encender (${e.message}). Está en pausa: actívala desde Campañas.` });
      return;
    }
    setConfirmar(null);
    onGuardado?.({ modo, campana: r, cerrar: true, aviso: `«${r.nombre}» está lanzada. Meta revisa los anuncios antes de empezar a mostrarlos.${avisoRetoques(r)}` });
  };

  /** Antes de irse a otra pantalla (Lo mejor, la biblioteca), se guarda lo escrito como borrador. */
  const salir = async (adonde) => {
    try {
      await guardarBorrador();
      navegar(adonde === "biblioteca" ? "/biblioteca" : rutaLoMejor || "/lo-mejor");
    } catch (e) { setFallo(e.message); }
  };

  const modos = Object.entries(MODOS_GUARDAR).filter(([id]) => id !== "lanzar" || (puedeLanzar && !b.enCampana?.id));
  const anuncioPrevio = b.anuncios[Math.min(activo, b.anuncios.length - 1)];

  return (
    <section className="anu-crear" aria-labelledby={`${ids}-t`}>
      <aside className="anu-crear-pasos card">
        <div className="anu-crear-cabeza">
          <h2 id={`${ids}-t`} className="anu-asistente-titulo">{b.nombre || "Nueva campaña"}</h2>
          <button type="button" className="btn-icon" onClick={onCerrar} disabled={creando} aria-label="Cerrar el editor (lo no guardado se pierde)">
            <Icon name="close" size={18} />
          </button>
        </div>
        <p className="hint">Cuenta publicitaria: {cuenta.nombre} ({cuenta.moneda})</p>
        <ol className="anu-pasos-v">
          {PASOS_CAMPANA.map((nombre, i) => (
            <li key={nombre}>
              <button type="button" aria-current={paso === i + 1 ? "step" : undefined} data-hecho={i + 1 < paso || undefined} onClick={() => ir(i + 1)}>
                <span className="anu-paso-n" aria-hidden="true">{i + 1}</span>
                <span><strong>{nombre}</strong><span className="hint">{resumenDelPaso(i + 1, b, cuenta.moneda)}</span></span>
              </button>
            </li>
          ))}
        </ol>
        {origen === "plan" && (
          <p className="anu-crear-nota"><Icon name="info" size={14} /> Sale del plan de campañas del mes: públicos, exclusiones, presupuesto y nombres ya vienen puestos. Todo se puede cambiar.</p>
        )}
      </aside>

      <div className="anu-crear-cuerpo card" ref={cuerpoRef}>
        <h3 className="anu-crear-titulo">Paso {paso} de {PASOS_CAMPANA.length}: {PASOS_CAMPANA[paso - 1]}</h3>
        {paso === 1 && <PasoObjetivo clientId={clientId} b={b} poner={poner} ids={ids} pixelesCuenta={pixelesCuenta} />}
        {paso === 2 && <PasoPublicos b={b} poner={poner} ids={ids} clientId={clientId} cuenta={cuenta} />}
        {paso === 3 && <PasoAnuncios b={b} poner={poner} ids={ids} clientId={clientId} activo={activo} setActivo={setActivo} onSalir={salir} />}
        {paso === 4 && (
          <PasoRevisar
            b={b} cuenta={cuenta} poner={poner} revision={revision} revisando={revisando} falloRevision={falloRevision}
            onIr={(n, anuncio) => { if (anuncio != null) setActivo(anuncio); ir(n); }} onAceptar={aceptar} onRevisar={revisar}
          />
        )}
        {intentado && paso < PASOS_CAMPANA.length && <Errores lista={delPaso} />}
        <div className="anu-crear-navegar">
          <button type="button" className="btn btn-secondary" onClick={() => ir(paso - 1)} disabled={paso === 1}>Atrás</button>
          {paso < PASOS_CAMPANA.length && (
            <button type="button" className="btn btn-primary" onClick={siguiente}>Siguiente <Icon name="chevronRight" size={16} /></button>
          )}
        </div>
      </div>

      <aside className="anu-crear-lado card">
        <h3 className="anu-crear-titulo">Vista previa</h3>
        <VistaPrevia a={anuncioPrevio} cliente={cliente} destino={destinoDe(b)} />
        <fieldset className="anu-modos">
          <legend className="anu-crear-titulo">¿Cómo lo guardo?</legend>
          {modos.map(([id, m]) => (
            <label key={id} className="anu-modo" data-elegido={modo === id || undefined} data-gasta={id === "lanzar" || undefined}>
              <input type="radio" name={`${ids}-modo`} value={id} checked={modo === id} onChange={() => setModo(id)} />
              <span><strong>{m.nombre}</strong><span className="hint">{m.texto}</span></span>
            </label>
          ))}
          {!puedeLanzar && <p className="hint">Lanzar (gastar) lo hace quien administra o quien él deje en Equipo.</p>}
        </fieldset>
        {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
        {aviso && <p role="status" className="notice notice-ok">{aviso}</p>}
        <button type="button" className={`btn ${modo === "lanzar" ? "btn-danger" : "btn-primary"} anu-crear-guardar`} onClick={guardar} disabled={creando}>
          <Icon name={modo === "borrador" ? "bookmark" : modo === "pausa" ? "pause" : "rocket"} size={16} />
          {creando ? (modo === "borrador" ? "Guardando…" : "Creando en Meta…") : MODOS_GUARDAR[modo].boton}
        </button>
      </aside>

      {confirmar && <DialogoActivar confirmar={confirmar} onConfirmar={lanzar} onClose={() => setConfirmar(null)} />}
    </section>
  );
}
