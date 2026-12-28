import { PAIS_POR_DEFECTO } from "../lib/paises";
import "./Plataforma.css";
import CampoPais from "../components/CampoPais";
import { lazy, Suspense, useCallback, useEffect, useId, useState } from "react";
import Icon from "../components/Icon";
import { ConsumoYSaldos, PlanDeEmpresa, PlanesYCobro } from "../components/plataforma/Vender";
import { diaEnPalabras, precioDelPlan } from "../lib/planes";
import { preguntar } from "../lib/preguntar";
import { visitar } from "../lib/plataformaApi";
import { navegar } from "../lib/rutas";
import { fmtDate } from "../utils";
import {
  cargarEspacios, cargarEspacio, cargarRegistro, cargarAltas, crearAlta, cancelarAlta, fijarCredito, recargar,
  cargarPortafolio, asignarPortafolio, cargarFunciones, fijarFunciones, copiarMetodo, enlaceDeAlta, mensajeDeAlta, nombreDeEspacio,
  textoDelRegistro, fijarModo, fijarEstado, borrarEmpresa, enlaceContrasena, renovarAlta, cargarAyuda, guardarAyuda, mensajeDeContrasena,
} from "../lib/plataformaApi";
import { ZONA_POR_DEFECTO } from "../lib/zona";
import { FUNCIONES_PLAN, CARO_DESDE } from "../lib/funcionesPlataforma";
import { CADA_RUBRO } from "../lib/rubro";
import { MODELOS, costoDePieza, etiquetaDeCosto, NOMBRE_MOTOR } from "../lib/estudioCatalogo";

// ============================================================
// «Plataforma»: todas las empresas, para quien lleva la plataforma
//
// docs/propuesta-calendario-para-empresas.md (Fase 1). Es una pantalla APARTE de la agencia: no carga nada en el panel
// ni cambia el espacio en el que se trabaja. Arriba, «Mi agencia» vuelve al panel de siempre.
//
//   · Dar de alta una empresa: un enlace de una semana con el que el emprendedor crea su cuenta y SU espacio.
//   · Las empresas: cada una con personas, clientes, gasto de 30 días y la última actividad; «Ver» abre el detalle,
//     SÓLO LECTURA, y queda en el registro.
//   · Los créditos de IA de cada empresa (Fase 2): lo que incluye al mes y las recargas de este mes. Al gastarlos, su IA
//     se detiene; la agencia no lleva créditos de la plataforma.
//   · Las redes de cada empresa por el portafolio de la agencia (Fase 3): de lo que ve el Meta de la agencia, qué
//     página, Instagram y cuenta publicitaria van a esa empresa. Se copian a su espacio; en la agencia no se mueve nada.
//   · Las funciones y los motores de cada empresa (0092): qué se le apaga —video, voz, música, anuncios y los modelos
//     caros del Estudio—. Lo apagado no le aparece, su Claude no lo ve y el servidor se niega.
//   · Las altas dadas y el registro de lo que se miró.
// ============================================================

const dia = (iso) => (iso ? fmtDate(new Date(iso)) : "—");
const usd = (n) => `${(Number(n) || 0).toFixed(2).replace(".", ",")} $`;

const NovedadesPlataforma = lazy(() => import("../components/plataforma/NovedadesPlataforma"));
const Catalogo = lazy(() => import("../components/plataforma/Catalogo"));

function Detalle({ id }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    cargarEspacio(id).then((x) => vivo && setD(x), (e) => vivo && setError(e.message || "No se pudo abrir."));
    return () => { vivo = false; };
  }, [id]);
  if (error) return <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>;
  if (!d) return <p role="status" className="hint">Abriendo…</p>;
  const redes = Object.entries(d.redes ?? {});
  return (
    <div className="plataforma-detalle">
      <p className="hint">Sólo lectura{d.agencia ? "" : ": esta consulta queda en el registro"}.</p>
      <h3 className="label">Personas</h3>
      <ul className="plataforma-lista">
        {d.personas.map((p) => (
          <li key={p.correo}>{p.nombre || p.correo} · {p.correo} · {p.rol === "admin" ? "administra" : p.soloLectura ? "sólo mira" : "edita"}</li>
        ))}
      </ul>
      <h3 className="label">Clientes ({d.clientes.length})</h3>
      {d.clientes.length === 0 ? <p className="hint">Todavía no tiene clientes.</p> : (
        <ul className="plataforma-lista">
          {d.clientes.map((c) => (
            <li key={c.id}>{c.nombre}{c.rubro ? ` · ${c.rubro}` : ""} · {c.meses} {c.meses === 1 ? "mes" : "meses"} en el calendario</li>
          ))}
        </ul>
      )}
      <h3 className="label">Gasto de IA por mes</h3>
      {d.gastoPorMes.length === 0 ? <p className="hint">Sin gasto en los últimos seis meses.</p> : (
        <ul className="plataforma-lista">
          {d.gastoPorMes.map((g) => <li key={g.mes}>{g.mes}: {usd(g.usd)} · {g.llamadas} llamadas</li>)}
        </ul>
      )}
      <h3 className="label">Lo que falló esta semana</h3>
      {d.ultimosFallos.length === 0 ? <p className="hint">Nada.</p> : (
        <ul className="plataforma-lista">{d.ultimosFallos.map((f, i) => <li key={i}>{dia(f.fecha)} · {f.que}: {f.error || "sin explicación"}</li>)}</ul>
      )}
      <h3 className="label">Redes conectadas</h3>
      <p className="hint">
        {d.metaConectado ? "Meta conectado. " : "Meta sin conectar. "}
        {redes.length ? redes.map(([red, n]) => `${red}: ${n}`).join(" · ") : "Ninguna cuenta elegida."}
      </p>
    </div>
  );
}

/** Los créditos de IA de una empresa: lo gastado este mes, cambiar lo que incluye y recargar. */
function Creditos({ espacio, onCambio }) {
  const ids = useId();
  const plan = espacio.plan;
  const [credito, setCredito] = useState(plan ? String(plan.credito) : "");
  const [recarga, setRecarga] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try {
      await accion();
      setAviso({ tipo: "ok", texto: ok });
      onCambio();
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar." });
    }
    setOcupado(false);
  };

  const gastado = espacio.gastoMes ?? 0;
  const pct = plan?.limite > 0 ? Math.min(100, Math.round((gastado / plan.limite) * 100)) : plan ? 100 : 0;
  return (
    <div className="plataforma-creditos" role="group" aria-labelledby={`${ids}-t`}>
      <p id={`${ids}-t`} className="hint">
        {plan
          ? <>IA este mes: <strong>{usd(gastado)}</strong> de {usd(plan.limite)}{plan.extra > 0 ? ` (${usd(plan.credito)} del plan + ${usd(plan.extra)} de recarga)` : ""}{pct >= 100 ? " · agotados: su IA está detenida" : pct >= 80 ? " · cerca del tope" : ""}</>
          : <>Sin créditos de la plataforma: su IA sólo tiene el tope que ella misma se ponga. IA este mes: {usd(gastado)}.</>}
      </p>
      <div className="plataforma-acciones">
        <label className="sr-only" htmlFor={`${ids}-c`}>Créditos de IA al mes en US$ para {nombreDeEspacio(espacio)}</label>
        <input id={`${ids}-c`} className="input plataforma-cifra" inputMode="decimal" value={credito} placeholder="Al mes"
          onChange={(e) => setCredito(e.target.value)} />
        <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado || !credito.trim()}
          onClick={() => hacer(() => fijarCredito(espacio.id, credito), `Créditos al mes: ${usd(credito.replace(",", "."))}.`)}>
          Guardar al mes
        </button>
        <label className="sr-only" htmlFor={`${ids}-r`}>Recarga en US$ sólo para este mes</label>
        <input id={`${ids}-r`} className="input plataforma-cifra" inputMode="decimal" value={recarga} placeholder="Recarga"
          onChange={(e) => setRecarga(e.target.value)} />
        <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado || !recarga.trim()}
          onClick={() => hacer(async () => { await recargar(espacio.id, recarga); setRecarga(""); }, `Recargado ${usd(recarga.replace(",", "."))} para este mes.`)}>
          Recargar
        </button>
      </div>
      <div role="status" aria-live="polite">
        {aviso && <p className={`notice notice-${aviso.tipo === "ok" ? "ok" : "error"}`} style={{ display: "block" }}>{aviso.texto}</p>}
      </div>
    </div>
  );
}

const NOMBRE_RED = { facebook: "Facebook", instagram: "Instagram" };

/**
 * Las redes de una empresa por el PORTAFOLIO de la agencia: el emprendedor añade el portafolio de la agencia como socio
 * en Meta y le comparte su página, su Instagram y su cuenta publicitaria; aquí se escogen cuáles van a su espacio.
 */
function Redes({ espacio, onCambio }) {
  const ids = useId();
  const [p, setP] = useState(null);
  const [redes, setRedes] = useState(() => new Set());
  const [anuncios, setAnuncios] = useState(() => new Set());
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const tomar = (x) => {
    setP(x);
    setRedes(new Set(x.redes.filter((r) => r.enEsta).map((r) => r.clave)));
    setAnuncios(new Set(x.anuncios.filter((a) => a.enEsta).map((a) => a.clave)));
  };
  useEffect(() => {
    let vivo = true;
    cargarPortafolio(espacio.id).then((x) => vivo && tomar(x), (e) => vivo && setAviso({ tipo: "error", texto: e.message || "No se pudo leer." }));
    return () => { vivo = false; };
  }, [espacio.id]);

  const alternar = (conjunto, poner, clave) => {
    const nuevo = new Set(conjunto);
    if (nuevo.has(clave)) nuevo.delete(clave); else nuevo.add(clave);
    poner(nuevo);
  };
  const guardar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      tomar(await asignarPortafolio(espacio.id, { redes: [...redes], anuncios: [...anuncios] }));
      setAviso({ tipo: "ok", texto: `Guardado: ${redes.size} ${redes.size === 1 ? "página o Instagram" : "páginas o Instagram"} y ${anuncios.size} ${anuncios.size === 1 ? "cuenta publicitaria" : "cuentas publicitarias"} en ${nombreDeEspacio(espacio)}.` });
      onCambio();
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar." });
    }
    setOcupado(false);
  };

  const opcion = (item, marcado, alCambiar, texto) => (
    <li key={item.clave}>
      <label className="plataforma-check">
        <input type="checkbox" checked={marcado} disabled={ocupado || Boolean(item.enOtra)} onChange={alCambiar} />
        <span>
          {texto}{item.enOtra ? ` · ya está en ${item.enOtra}` : ""}
          {item.cliente && <span className="hint"> · en tu agencia es de {item.cliente}</span>}
        </span>
      </label>
    </li>
  );

  return (
    <div className="plataforma-redes" role="group" aria-labelledby={`${ids}-t`}>
      <h3 className="label" id={`${ids}-t`}>Redes por tu portafolio</h3>
      <p className="hint">
        El emprendedor entra en Meta Business Suite → Configuración → Socios, añade el portafolio de tu agencia y le
        comparte su página, su Instagram y su cuenta publicitaria. Después pulsa «Actualizar cuentas» en tus Ajustes →
        Integraciones (y también en Anuncios, para la cuenta publicitaria) y aquí aparecen. Marca las suyas: se copian a su espacio y en tu
        agencia no se mueve nada. Él sólo ve las que le marques.
      </p>
      {!p && !aviso && <p role="status" className="hint">Leyendo tus cuentas de Meta…</p>}
      {p && !p.conectada && <p className="notice notice-warn" style={{ display: "block" }}>Tu agencia no tiene Meta conectado: conéctalo en Ajustes → Integraciones.</p>}
      {p && p.propia && <p className="notice notice-warn" style={{ display: "block" }}>Esta empresa conectó su propio Meta: sus redes las maneja ella.</p>}
      {p && p.conectada && !p.propia && (
        <>
          <p className="label" id={`${ids}-r`}>Páginas e Instagram ({p.redes.length})</p>
          {p.redes.length === 0 ? <p className="hint">Tu conexión de Meta no ve ninguna página todavía.</p> : (
            <ul className="plataforma-opciones" aria-labelledby={`${ids}-r`}>
              {p.redes.map((r) => opcion(r, redes.has(r.clave), () => alternar(redes, setRedes, r.clave),
                `${NOMBRE_RED[r.red] ?? r.red}: ${r.nombre}${r.usuario ? ` (@${r.usuario})` : ""}`))}
            </ul>
          )}
          <p className="label" id={`${ids}-a`}>Cuentas publicitarias ({p.anuncios.length})</p>
          {p.anuncios.length === 0 ? <p className="hint">Tu conexión de Meta no ve ninguna cuenta publicitaria todavía.</p> : (
            <ul className="plataforma-opciones" aria-labelledby={`${ids}-a`}>
              {p.anuncios.map((a) => opcion(a, anuncios.has(a.clave), () => alternar(anuncios, setAnuncios, a.clave),
                `${a.nombre || a.clave}${a.negocio ? ` · ${a.negocio}` : ""}${a.moneda ? ` · ${a.moneda}` : ""}`))}
            </ul>
          )}
          <p className="hint">Quitar una la borra de esa empresa (con sus métricas allí). Guardar otra vez renueva los permisos copiados.</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={ocupado} onClick={guardar}>
            {ocupado ? "Guardando…" : "Guardar redes"}
          </button>
        </>
      )}
      <div role="status" aria-live="polite">
        {aviso && <p className={`notice notice-${aviso.tipo === "ok" ? "ok" : "error"}`} style={{ display: "block" }}>{aviso.texto}</p>}
      </div>
    </div>
  );
}

// Los modelos del Estudio que se pueden apagar, del más caro al más barato (la prueba, gratis, no cuenta).
const MODELOS_PLAN = Object.freeze(
  MODELOS.filter((m) => m.motor !== "prueba" && (m.tipo === "imagen" || m.tipo === "video"))
    .map((m) => ({ m, costo: costoDePieza(m) }))
    .sort((a, b) => b.costo - a.costo || a.m.nombre.localeCompare(b.m.nombre, "es")),
);

/**
 * Las FUNCIONES y los MOTORES de una empresa (0092): las casillas marcadas son lo que TIENE. Lo que se desmarca, se le
 * apaga: no lo ve en su pantalla, su Claude no lo ofrece y el servidor se niega a hacerlo.
 */
function Funciones({ espacio, onCambio }) {
  const ids = useId();
  const [listo, setListo] = useState(false);
  const [funciones, setFunciones] = useState(() => new Set());
  const [modelos, setModelos] = useState(() => new Set());
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const [rubroCada, setRubroCada] = useState("mes");
  const tomar = (a) => {
    setFunciones(new Set(a?.funciones ?? []));
    setModelos(new Set(a?.modelos ?? []));
    setListo(true);
  };
  useEffect(() => {
    let vivo = true;
    cargarFunciones(espacio.id).then((x) => { if (vivo) { tomar(x.apagadas); setRubroCada(x.rubroCada || "mes"); } }, (e) => vivo && setAviso({ tipo: "error", texto: e.message || "No se pudo leer." }));
    return () => { vivo = false; };
  }, [espacio.id]);

  const alternar = (conjunto, poner, id) => {
    const nuevo = new Set(conjunto);
    if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id);
    poner(nuevo);
  };
  const sinVideo = funciones.has("video");
  const caros = MODELOS_PLAN.filter((x) => x.costo >= CARO_DESDE).map((x) => x.m.id);
  const guardar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const { apagadas } = await fijarFunciones(espacio.id, { funciones: [...funciones], modelos: [...modelos], rubroCada });
      tomar(apagadas);
      const cuantas = apagadas.funciones.length + apagadas.modelos.length;
      setAviso({ tipo: "ok", texto: cuantas ? `Guardado: ${nombreDeEspacio(espacio)} tiene apagadas ${apagadas.funciones.length} ${apagadas.funciones.length === 1 ? "función" : "funciones"} y ${apagadas.modelos.length} ${apagadas.modelos.length === 1 ? "modelo" : "modelos"}.` : `Guardado: ${nombreDeEspacio(espacio)} lo tiene todo.` });
      onCambio();
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo guardar." });
    }
    setOcupado(false);
  };

  const copiar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const h = await copiarMetodo(espacio.id);
      const partes = [
        h.estructuras && `${h.estructuras} ${h.estructuras === 1 ? "estructura" : "estructuras"} de guion`,
        h.recetas && `${h.recetas} ${h.recetas === 1 ? "receta" : "recetas"}`,
        h.plantillas && `${h.plantillas} ${h.plantillas === 1 ? "plantilla" : "plantillas"} del plan`,
        h.editor && "el manual del editor", h.campanas && "el manual de campañas",
      ].filter(Boolean);
      const suyas = h.suyas ? ` ${h.suyas === 1 ? "Una pieza la cambió" : `${h.suyas} piezas las cambió`} ${nombreDeEspacio(espacio)}: se quedan las suyas.` : "";
      setAviso({ tipo: "ok", texto: partes.length ? `Al día en ${nombreDeEspacio(espacio)}: ${partes.join(", ")}.${suyas}` : `${nombreDeEspacio(espacio)} ya tenía todo tu método al día.${suyas}` });
      onCambio();
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message || "No se pudo pasar el método." });
    }
    setOcupado(false);
  };
  const lista = (tipo) => MODELOS_PLAN.filter((x) => x.m.tipo === tipo);
  const casillasModelos = (tipo) => (
    <ul className="plataforma-opciones" aria-labelledby={`${ids}-${tipo}`}>
      {lista(tipo).map(({ m }) => (
        <li key={m.id}>
          <label className="plataforma-check">
            <input type="checkbox" checked={!modelos.has(m.id) && !(tipo === "video" && sinVideo)} disabled={ocupado || (tipo === "video" && sinVideo)}
              onChange={() => alternar(modelos, setModelos, m.id)} />
            <span>{m.nombre} <span className="hint">· {etiquetaDeCosto(m)} · {NOMBRE_MOTOR[m.motor] ?? m.motor}</span></span>
          </label>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="plataforma-redes" role="group" aria-labelledby={`${ids}-t`}>
      <h3 className="label" id={`${ids}-t`}>Funciones y motores</h3>
      <p className="hint">
        Lo marcado es lo que tiene. Lo que desmarques no le aparece, su Claude no lo ve y el calendario se niega a hacerlo.
        El método (textos, el mes, el cerebro, diseñar) lo tiene siempre.
      </p>
      {!listo && !aviso && <p role="status" className="hint">Leyendo…</p>}
      {listo && (
        <>
          <ul className="plataforma-opciones" aria-label="Funciones">
            {FUNCIONES_PLAN.map((f) => (
              <li key={f.id}>
                <label className="plataforma-check">
                  <input type="checkbox" checked={!funciones.has(f.id)} disabled={ocupado} onChange={() => alternar(funciones, setFunciones, f.id)} />
                  <span>{f.nombre} <span className="hint">· {f.detalle}</span></span>
                </label>
              </li>
            ))}
          </ul>
          {!funciones.has("tendencias") && (
            <label className="plataforma-check" style={{ gap: "var(--sp-2)", flexWrap: "wrap" }}>
              <span>«Lo mejor» de su rubro se busca <span className="hint">· cada vuelta gasta hasta 3 créditos de Scrape Creators por cada marca que lo tenga encendido</span></span>
              <select className="input" style={{ width: "auto" }} value={rubroCada} disabled={ocupado} onChange={(e) => setRubroCada(e.target.value)} aria-label="Cada cuánto se busca lo mejor de su rubro">
                {CADA_RUBRO.map((c) => <option key={c.id} value={c.id}>{c.nombre.toLowerCase()}</option>)}
              </select>
            </label>
          )}
          <div className="plataforma-acciones">
            <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado} onClick={() => setModelos(new Set([...modelos, ...caros]))}>
              Apagar los caros (desde {usd(CARO_DESDE)} por pieza)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado || modelos.size === 0} onClick={() => setModelos(new Set())}>
              Encender todos los modelos
            </button>
          </div>
          <details className="plataforma-modelos">
            <summary>Modelos de imagen ({lista("imagen").length - lista("imagen").filter(({ m }) => modelos.has(m.id)).length} de {lista("imagen").length} encendidos)</summary>
            <p className="label" id={`${ids}-imagen`}>Imagen, del más caro al más barato</p>
            {casillasModelos("imagen")}
          </details>
          <details className="plataforma-modelos">
            <summary>
              Modelos de video {sinVideo ? "(el video está apagado)" : `(${lista("video").length - lista("video").filter(({ m }) => modelos.has(m.id)).length} de ${lista("video").length} encendidos)`}
            </summary>
            <p className="label" id={`${ids}-video`}>Video, del más caro al más barato (el precio es de un clip con su duración por defecto)</p>
            {casillasModelos("video")}
          </details>
          <button type="button" className="btn btn-primary btn-sm" disabled={ocupado} onClick={guardar}>
            {ocupado ? "Guardando…" : "Guardar funciones"}
          </button>
          <p className="hint">
            Tu método ya viene en el calendario. Lo que guardas aparte (estructuras de guion, recetas cambiadas, plantillas
            del plan, el manual del editor y el de campañas) lo HEREDA: le llega solo cuando lo añades o lo mejoras, salvo lo
            que ella haya cambiado, que es suyo y no se pisa. Su cerebro y sus clientes no se tocan. Para que le llegue ya:
          </p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado} onClick={copiar}>
            <Icon name="copy" size={16} /> Pasarle mi método ahora
          </button>
        </>
      )}
      <div role="status" aria-live="polite">
        {aviso && <p className={`notice notice-${aviso.tipo === "ok" ? "ok" : "error"}`} style={{ display: "block" }}>{aviso.texto}</p>}
      </div>
    </div>
  );
}

function DarAlta({ onCreada, planes }) {
  const ids = useId();
  const [empresa, setEmpresa] = useState("");
  const [email, setEmail] = useState("");
  const [credito, setCredito] = useState("10");
  const [plan, setPlan] = useState("");
  const [sitio, setSitio] = useState({ pais: PAIS_POR_DEFECTO, zona: ZONA_POR_DEFECTO });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [hecha, setHecha] = useState(null);
  const [copiado, setCopiado] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    if (!empresa.trim() || enviando) return;
    setEnviando(true);
    setError("");
    try {
      const r = await crearAlta({ empresa, email, credito, plan: plan || null, ...sitio });
      setHecha({ empresa: empresa.trim(), enlace: enlaceDeAlta(r.testigo) });
      setEmpresa("");
      setEmail("");
      setSitio({ pais: PAIS_POR_DEFECTO, zona: ZONA_POR_DEFECTO });
      onCreada();
    } catch (err) {
      setError(err.message || "No se pudo crear el alta.");
    }
    setEnviando(false);
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(hecha.enlace); setCopiado(true); } catch { setCopiado(false); }
  };

  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>Dar de alta una empresa</h2>
      <p className="hint">
        El emprendedor recibe un enlace, pone su correo y una contraseña, y entra en SU espacio, aparte del tuyo, con su marca ya creada.
        Sus redes se las das tú desde tu portafolio de Meta («Redes» en su fila, abajo).
      </p>
      <form onSubmit={enviar} className="plataforma-form">
        <div className="field">
          <label className="label" htmlFor={`${ids}-empresa`}>Empresa</label>
          <input id={`${ids}-empresa`} className="input" value={empresa} maxLength={80} required
            onChange={(e) => setEmpresa(e.target.value)} placeholder="Panadería La Espiga" />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-email`}>Correo (opcional)</label>
          <input id={`${ids}-email`} className="input" type="email" value={email} autoComplete="off"
            onChange={(e) => setEmail(e.target.value)} placeholder="Si lo sabes, va escrito en el enlace" />
        </div>
        {planes.length > 0 && (
          <div className="field">
            <label className="label" htmlFor={`${ids}-plan`}>Plan</label>
            <select id={`${ids}-plan`} className="input" value={plan} onChange={(e) => setPlan(e.target.value)}>
              <option value="">Sin plan: sin límites ni fecha</option>
              {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {precioDelPlan(p)}</option>)}
            </select>
          </div>
        )}
        {!plan && <div className="field">
          <label className="label" htmlFor={`${ids}-credito`}>Créditos de IA al mes (US$)</label>
          <input id={`${ids}-credito`} className="input" inputMode="decimal" value={credito} required
            onChange={(e) => setCredito(e.target.value)} aria-describedby={`${ids}-credito-pista`} />
          <p id={`${ids}-credito-pista`} className="hint">Al gastarlos, su IA se detiene hasta el mes siguiente o una recarga.</p>
        </div>}
        <CampoPais {...sitio} onChange={setSitio} pista="De él salen sus fechas especiales, su moneda, su impuesto y su hora. Se lo preguntamos también al entrar." />
        <button className="btn btn-primary" type="submit" disabled={!empresa.trim() || !credito.trim() || enviando}>
          <Icon name="link" size={16} /> {enviando ? "Creando…" : "Crear enlace"}
        </button>
      </form>
      {error && <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>}
      <div role="status" aria-live="polite">
        {hecha && (
          <div className="notice notice-ok plataforma-enlace" style={{ display: "block" }}>
            <p>Enlace para <strong>{hecha.empresa}</strong>. Sólo se ve ahora: cópialo o mándalo.</p>
            <p className="plataforma-url">{hecha.enlace}</p>
            <div className="plataforma-acciones">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copiar}>
                <Icon name="copy" size={16} /> {copiado ? "Copiado" : "Copiar"}
              </button>
              <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(mensajeDeAlta(hecha.empresa, hecha.enlace))}`}>
                Mandar por WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** Un enlace que sólo se ve ahora: copiarlo o mandarlo. */
function EnlaceNuevo({ enlace, mensaje, titulo }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(enlace); setCopiado(true); } catch { setCopiado(false); }
  };
  return (
    <div className="notice notice-ok plataforma-enlace" style={{ display: "block" }}>
      <p>{titulo} Sólo se ve ahora: cópialo o mándalo.</p>
      <p className="plataforma-url">{enlace}</p>
      <div className="plataforma-acciones">
        <button type="button" className="btn btn-secondary btn-sm" onClick={copiar}><Icon name="copy" size={16} /> {copiado ? "Copiado" : "Copiar"}</button>
        <a className="btn btn-secondary btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`}>Mandar por WhatsApp</a>
      </div>
    </div>
  );
}

/** La cuenta de una empresa (0095): cómo ve la aplicación y, si olvidó su contraseña, el enlace para poner otra. */
function Cuenta({ espacio, onCambio }) {
  const ids = useId();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [enlace, setEnlace] = useState("");
  const hacer = async (accion) => {
    setOcupado(true);
    setError("");
    try { await accion(); onCambio(); } catch (e) { setError(e.message || "No se pudo."); }
    setOcupado(false);
  };
  return (
    <div className="plataforma-redes" role="group" aria-labelledby={`${ids}-t`}>
      <h3 className="label" id={`${ids}-t`}>Su cuenta</h3>
      {espacio.modo && (
        <div className="field" style={{ maxWidth: 420 }}>
          <label className="label" htmlFor={`${ids}-m`}>Cómo ve la aplicación</label>
          <select id={`${ids}-m`} className="input" value={espacio.modo} disabled={ocupado} onChange={(e) => hacer(() => fijarModo(espacio.id, e.target.value))}>
            <option value="negocio">Modo negocio: su marca y lo esencial</option>
            <option value="completo">Completa: como tu agencia, con varios clientes</option>
          </select>
        </div>
      )}
      <p className="hint">¿Olvidó su contraseña? Crea un enlace de un día para que ponga otra. Al usarlo se cierra lo que tuviera abierto. Asegúrate de mandárselo a la persona correcta.</p>
      <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado}
        onClick={() => hacer(async () => { setEnlace(enlaceDeAlta((await enlaceContrasena(espacio.id)).testigo)); })}>
        <Icon name="lock" size={16} /> Crear enlace de contraseña nueva
      </button>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <div role="status" aria-live="polite">
        {enlace && <EnlaceNuevo enlace={enlace} titulo={`Contraseña nueva para ${nombreDeEspacio(espacio)}.`} mensaje={mensajeDeContrasena(enlace)} />}
      </div>
    </div>
  );
}

/** Suspender una empresa, volver a activarla y, sólo si ya está suspendida, borrarla escribiendo su nombre (0096). */
function PararEmpresa({ espacio, onCambio }) {
  const ids = useId();
  const [seguro, setSeguro] = useState(false);
  const [escrito, setEscrito] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const nombre = nombreDeEspacio(espacio);
  const hacer = async (que, accion) => {
    setOcupado(que);
    setError("");
    try { await accion(); setSeguro(false); onCambio(); } catch (e) { setError(e.message || "No se pudo."); }
    setOcupado("");
  };
  return (
    <div className="plataforma-redes" role="group" aria-labelledby={`${ids}-t`}>
      <h3 className="label" id={`${ids}-t`}>{espacio.suspendida ? "Está suspendida" : "Suspender"}</h3>
      <p className="hint">
        {espacio.suspendida
          ? "Entra y ve lo suyo, pero no puede crear ni publicar, y su Claude no trabaja. No se ha borrado nada."
          : "Podrá entrar y ver lo suyo, pero no crear ni publicar (tampoco lo que tenga programado). No se borra nada y lo puedes deshacer."}
      </p>
      <div className="plataforma-acciones">
        {espacio.suspendida ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(ocupado)} onClick={() => hacer("estado", () => fijarEstado(espacio.id, false))}>Volver a activar</button>
        ) : seguro ? (
          <>
            <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(ocupado)} onClick={() => hacer("estado", () => fijarEstado(espacio.id, true))}>Sí, suspender a {nombre}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSeguro(false)}>No</button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSeguro(true)}>Suspender</button>
        )}
      </div>
      {espacio.suspendida && (
        <div className="field" style={{ maxWidth: 420, marginTop: "var(--sp-3)" }}>
          <label className="label" htmlFor={`${ids}-n`}>Borrar para siempre: escribe «{nombre}»</label>
          <input id={`${ids}-n`} className="input" value={escrito} autoComplete="off" disabled={Boolean(ocupado)} aria-describedby={`${ids}-np`} onChange={(e) => setEscrito(e.target.value)} />
          <p id={`${ids}-np`} className="hint">Se borran sus cuentas, sus marcas, sus calendarios y todos sus archivos. No se puede recuperar.</p>
          <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(ocupado) || escrito.trim() !== nombre}
            onClick={() => hacer("borrar", () => borrarEmpresa(espacio.id, escrito))}>
            <Icon name="trash" size={16} /> {ocupado === "borrar" ? "Borrando… no cierres esta pantalla" : "Borrar para siempre"}
          </button>
        </div>
      )}
      {error && <p role="alert" className="notice notice-error">{error}</p>}
    </div>
  );
}

/** Lo que ven las empresas para pedirte ayuda y compartirte sus redes. */
function DatosDeAyuda() {
  const ids = useId();
  const [f, setF] = useState(null);
  const [aviso, setAviso] = useState(null);
  useEffect(() => { cargarAyuda().then(setF, () => setF({ whatsapp: "", portafolio: "" })); }, []);
  const guardar = async (e) => {
    e.preventDefault();
    setAviso(null);
    try { setF(await guardarAyuda(f)); setAviso({ ok: true, texto: "Guardado." }); } catch (err) { setAviso({ texto: err.message || "No se pudo guardar." }); }
  };
  if (!f) return null;
  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>Para que te encuentren</h2>
      <form onSubmit={guardar} className="plataforma-form">
        <div className="field">
          <label className="label" htmlFor={`${ids}-w`}>WhatsApp de ayuda</label>
          <input id={`${ids}-w`} className="input" type="tel" value={f.whatsapp} placeholder="507 6000 0000" aria-describedby={`${ids}-wp`}
            onChange={(e) => setF({ ...f, whatsapp: e.target.value })} />
          <p id={`${ids}-wp`} className="hint">Lo ven las empresas y también quien no puede entrar. Vacío: no sale el botón.</p>
        </div>
        <div className="field">
          <label className="label" htmlFor={`${ids}-p`}>Identificador de tu portafolio de Meta</label>
          <input id={`${ids}-p`} className="input" inputMode="numeric" value={f.portafolio} aria-describedby={`${ids}-pp`}
            onChange={(e) => setF({ ...f, portafolio: e.target.value })} />
          <p id={`${ids}-pp`} className="hint">Con él te comparten su página y su Instagram. Está en Meta Business Suite → Configuración → Información del negocio.</p>
        </div>
        <button type="submit" className="btn btn-secondary">Guardar</button>
      </form>
      <div role="status" aria-live="polite">{aviso?.ok && <p className="notice notice-ok">{aviso.texto}</p>}</div>
      {aviso && !aviso.ok && <p role="alert" className="notice notice-error">{aviso.texto}</p>}
    </section>
  );
}

const PESTANAS = [["empresas", "Empresas", "building"], ["planes", "Planes y cobro", "calculator"], ["estilos", "Estilos y planes", "palette"], ["ajustes", "Ajustes", "settings"], ["registro", "Registro", "list"]];
let pestanaRecordada = "empresas";

export default function Plataforma({ yo }) {
  const [pestana, setPestana] = useState(pestanaRecordada);
  const elegir = (k) => { pestanaRecordada = k; setPestana(k); };
  const ids = useId();
  const [espacios, setEspacios] = useState(null);
  const [altas, setAltas] = useState([]);
  const [registro, setRegistro] = useState([]);
  const [abierto, setAbierto] = useState(null);
  const [conRedes, setConRedes] = useState(null);
  const [conFunciones, setConFunciones] = useState(null);
  const [conCuenta, setConCuenta] = useState(null);
  const [planes, setPlanes] = useState([]);
  const [conPlan, setConPlan] = useState(null);
  const [renovada, setRenovada] = useState(null);
  const [quitar, setQuitar] = useState(null);
  const [error, setError] = useState("");

  const releer = useCallback(async () => {
    try {
      const [e, a, r] = await Promise.all([cargarEspacios(), cargarAltas(), cargarRegistro()]);
      setEspacios(e.espacios);
      setAltas(a);
      setRegistro(r);
      setError("");
    } catch (err) {
      setError(err.message || "No se pudo cargar la plataforma.");
    }
  }, []);
  useEffect(() => { releer(); }, [releer]);
  // Al abrir un detalle se escribe una línea del registro: se relee para que se vea.
  useEffect(() => { if (abierto) cargarRegistro().then(setRegistro, () => {}); }, [abierto]);

  if (!yo?.plataforma) {
    return <p className="notice notice-warn" style={{ display: "block" }}>Esta pantalla es sólo para quien lleva la plataforma.</p>;
  }

  // Recarga entera: la aplicación arranca con lo de esa empresa y nada de la agencia se queda en memoria.
  const mirarComo = async (e) => {
    if (!(await preguntar(`¿Ver la aplicación como ${nombreDeEspacio(e)}? No puedes cambiar nada y queda en el registro. Vale una hora, o hasta que salgas.`, { si: "Ver" }))) return;
    try { await visitar(e.id); window.location.assign("/"); } catch (err) { setError(err.message || "No se pudo entrar a mirar."); }
  };
  const quitarAlta = async (id) => {
    try { await cancelarAlta(id); setQuitar(null); releer(); } catch (err) { setError(err.message || "No se pudo quitar."); }
  };
  const renovar = async (a) => {
    try { const r = await renovarAlta(a.id); setRenovada({ id: a.id, empresa: a.empresa, enlace: enlaceDeAlta(r.testigo) }); releer(); } catch (err) { setError(err.message || "No se pudo renovar."); }
  };
  const total = (espacios ?? []).reduce((n, e) => n + e.gasto, 0);

  return (
    <div className="plataforma">
      <div className="page-header">
        <div className="page-header-top">
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title">Plataforma</h1>
            <p className="page-meta">Todas las empresas que usan el calendario. Tu agencia sigue igual, aparte.</p>
          </div>
          <div className="plataforma-cambio" role="group" aria-label="Qué ver">
            <button type="button" className="btn btn-secondary btn-sm" aria-pressed="false" onClick={() => navegar("/")}>
              <Icon name="home" size={16} /> Mi agencia
            </button>
            <button type="button" className="btn btn-primary btn-sm" aria-pressed="true">
              <Icon name="building" size={16} /> Plataforma
            </button>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>}

      {/* C7 (docs/auditoria-interfaz-2026-12.md): las empresas, lo primero; lo demás, cada cosa en su pestaña. Planes y
          cobro se queda montado (oculto): es quien trae los planes que usa «Dar de alta». */}
      <div className="plataforma-pestanas" role="group" aria-label="Secciones de la plataforma">
        {PESTANAS.map(([k, nombre, icono]) => (
          <button key={k} type="button" className="filter-chip" aria-pressed={pestana === k} onClick={() => elegir(k)}><Icon name={icono} size={16} /> {nombre}</button>
        ))}
      </div>

      <div className="plataforma plataforma-grupo" hidden={pestana !== "planes"}><PlanesYCobro onPlanes={setPlanes} /></div>
      {pestana === "estilos" && <Suspense fallback={<p role="status" className="hint">Cargando los estilos…</p>}><Catalogo /></Suspense>}
      {pestana === "ajustes" && <><Suspense fallback={null}><NovedadesPlataforma /></Suspense><DatosDeAyuda /><ConsumoYSaldos /></>}

      <div className="plataforma plataforma-grupo" hidden={pestana !== "empresas"}>
      <section aria-labelledby={`${ids}-e`} className="plataforma-seccion">
        <h2 className="label" id={`${ids}-e`}>
          Empresas {espacios ? `(${espacios.length}) · ${usd(total)} de IA en 30 días` : ""}
        </h2>
        {!espacios ? <p role="status" className="hint">Cargando…</p> : (
          <ul className="plataforma-espacios">
            {espacios.map((e) => (
              <li key={e.id} className="card">
                <div className="plataforma-fila">
                  <div style={{ minWidth: 0 }}>
                    <p className="plataforma-nombre">{nombreDeEspacio(e)}{e.prueba ? " · tuyo, para probar" : ""}{e.suspendida ? " · suspendida" : ""}</p>
                    <p className="hint">
                      {e.fundador || e.correo} · desde {dia(e.desde)} · {e.personas} {e.personas === 1 ? "persona" : "personas"} ·{" "}
                      {e.clientes} {e.clientes === 1 ? "cliente" : "clientes"} · {usd(e.gasto)} en 30 días · último mes guardado {dia(e.actividad)}
                      {e.planNombre ? ` · plan ${e.planNombre}${e.pagaHasta ? `, pagado hasta el ${diaEnPalabras(e.pagaHasta)}` : ""}` : ""}
                      {e.fallos > 0 && <strong> · {e.fallos} {e.fallos === 1 ? "cosa falló" : "cosas fallaron"} esta semana</strong>}
                    </p>
                  </div>
                  <div className="plataforma-acciones">
                    {!e.agencia && (
                      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={conPlan === e.id}
                        aria-controls={`${ids}-p-${e.id}`} aria-label={`Plan y pagos de ${nombreDeEspacio(e)}`}
                        onClick={() => setConPlan(conPlan === e.id ? null : e.id)}>
                        <Icon name="check" size={16} /> Plan y pagos
                      </button>
                    )}
                    {!e.agencia && e.empresa && (
                      <button type="button" className="btn btn-secondary btn-sm" aria-label={`Ver la aplicación como ${nombreDeEspacio(e)}`} onClick={() => mirarComo(e)}>
                        <Icon name={e.prueba ? "flask" : "eye"} size={16} /> {e.prueba ? "Entrar a probar" : "Ver como ella"}
                      </button>
                    )}
                    {!e.agencia && (
                      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={conRedes === e.id}
                        aria-controls={`${ids}-n-${e.id}`} aria-label={`Redes de ${nombreDeEspacio(e)}`}
                        onClick={() => setConRedes(conRedes === e.id ? null : e.id)}>
                        <Icon name="link" size={16} /> Redes
                      </button>
                    )}
                    {!e.agencia && (
                      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={conFunciones === e.id}
                        aria-controls={`${ids}-f-${e.id}`} aria-label={`Funciones de ${nombreDeEspacio(e)}`}
                        onClick={() => setConFunciones(conFunciones === e.id ? null : e.id)}>
                        <Icon name="settings" size={16} /> Funciones
                        {(e.apagadas?.funciones?.length || e.apagadas?.modelos?.length)
                          ? <span className="hint"> · {e.apagadas.funciones.length + e.apagadas.modelos.length} apagadas</span> : null}
                      </button>
                    )}
                    {!e.agencia && (
                      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={conCuenta === e.id}
                        aria-controls={`${ids}-c-${e.id}`} aria-label={`Cuenta de ${nombreDeEspacio(e)}`}
                        onClick={() => setConCuenta(conCuenta === e.id ? null : e.id)}>
                        <Icon name="user" size={16} /> Cuenta
                      </button>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" aria-expanded={abierto === e.id}
                      aria-controls={`${ids}-d-${e.id}`} onClick={() => setAbierto(abierto === e.id ? null : e.id)}>
                      <Icon name="list" size={16} /> {abierto === e.id ? "Cerrar" : "Detalles"}
                    </button>
                  </div>
                </div>
                {!e.agencia && <Creditos key={`${e.id}-${e.plan?.credito ?? "x"}`} espacio={e} onCambio={releer} />}
                {conPlan === e.id && <div id={`${ids}-p-${e.id}`}><PlanDeEmpresa espacio={e} planes={planes} onCambio={releer} /></div>}
                {conRedes === e.id && <div id={`${ids}-n-${e.id}`}><Redes espacio={e} onCambio={releer} /></div>}
                {conFunciones === e.id && <div id={`${ids}-f-${e.id}`}><Funciones espacio={e} onCambio={releer} /></div>}
                {conCuenta === e.id && <div id={`${ids}-c-${e.id}`}><Cuenta espacio={e} onCambio={releer} /><PararEmpresa espacio={e} onCambio={releer} /></div>}
                {abierto === e.id && <div id={`${ids}-d-${e.id}`}><Detalle id={e.id} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${ids}-a`} className="plataforma-seccion">
        <h2 className="label" id={`${ids}-a`}>Altas</h2>
        {altas.length === 0 ? <p className="hint">Todavía no has dado ninguna.</p> : (
          <ul className="plataforma-lista">
            {altas.map((a) => (
              <li key={a.id} className="plataforma-fila">
                <span>{a.empresa}{a.email ? ` · ${a.email}` : ""}{a.credito > 0 ? ` · ${usd(a.credito)} al mes` : ""} · {a.estado === "aceptada" ? `aceptada el ${dia(a.aceptada)}` : a.estado === "vencida" ? "vencida" : `pendiente hasta el ${dia(a.expira)}`}</span>
                {a.estado !== "aceptada" && (quitar === a.id ? (
                  <span className="plataforma-acciones">
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => quitarAlta(a.id)}>Sí, quitar</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuitar(null)}>No</button>
                  </span>
                ) : (
                  <span className="plataforma-acciones">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => renovar(a)}><Icon name="refresh" size={16} /> Enlace nuevo</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuitar(a.id)}>Quitar</button>
                  </span>
                ))}
                {renovada?.id === a.id && (
                  <div role="status" style={{ flexBasis: "100%" }}>
                    <EnlaceNuevo enlace={renovada.enlace} titulo={`Enlace nuevo para ${renovada.empresa}: el de antes ya no vale.`} mensaje={mensajeDeAlta(renovada.empresa, renovada.enlace)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <DarAlta onCreada={releer} planes={planes} />
      </div>

      <section aria-labelledby={`${ids}-r`} className="plataforma-seccion" hidden={pestana !== "registro"}>
        <h2 className="label" id={`${ids}-r`}>Registro</h2>
        {registro.length === 0 ? <p className="hint">Nada todavía.</p> : (
          <ul className="plataforma-lista">
            {registro.slice(0, 30).map((r) => <li key={r.id}>{dia(r.fecha)} · {r.quien || "—"}: {textoDelRegistro(r)}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
