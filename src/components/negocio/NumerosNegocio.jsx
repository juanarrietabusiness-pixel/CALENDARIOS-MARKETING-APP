import { esteCliente } from "../../lib/sesionActual";
import { enSuPais } from "../../lib/local";
import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Icon from "../Icon";
import { TIPOS_NEGOCIO, DESTINOS_NEGOCIO, CUENTA_NEGOCIO, RECOMPRA_NEGOCIO } from "../../lib/cicloVentas";
import {
  CAMPOS_NEGOCIO, COSTOS_SUGERIDOS, MAX_COSTOS, MODOS_EQUILIBRIO, OBJETIVOS_CAMPANA, MODOS_SIMULADOR, CAMPOS_SIMULADOR,
  ORIGENES_DATO, limpiarNegocio, modoDe, origenDe, objetivo, equilibrio, numeroMagico, aUnRoas, tablaUtilidad,
  escenarios, entradasDelSimulador, conTasaMedida, repartoPorEtapas, modoSimuladorDe, numero, palancasDelEquilibrio,
  avisoDeFraccion, NOTA_BRUTO, CANALES, CAMPOS_POR_CANAL, NOMBRE_CANAL, repartoDeCanales, numeroMagicoDelCliente,
} from "../../lib/numerosNegocio";
import QueEs from "../anuncios/QueEs";
import { leerNegocio, guardarNegocio, proponerNegocio } from "../../lib/negocioApi";
import "./NumerosNegocio.css";
import { zonaDelEspacio } from "../../lib/zona";

// «Tus ventas de la semana» (entrega 4): en su chunk, dentro de esta pantalla.
const VentasSemana = lazy(() => import("./VentasSemana"));

// ============================================================
// Marca → «Números del negocio» de un cliente (curso de campañas, entrega 3)
//
// La ficha con los números (cada uno con su ayuda y de dónde sale) y las tres calculadoras de la agencia, con las
// MISMAS cuentas (src/lib/numerosNegocio.js): el número mágico (objetivo frente a equilibrio, con la alarma),
// «Cuánto invertir» (la Calculadora de presupuesto), «El equilibrio» (deeplook, en sus dos modos) y «Simular» (los 5
// modos del Simulador, prellenado con lo que la cuenta hizo en Meta en 30 días). La IA PROPONE lo que falta y queda
// «estimado» hasta que una persona lo confirma; nada se guarda hasta «Guardar los números».
//
// EL número mágico (`numeroMagicoDelCliente`, el mismo de la revisión 3Q, el plan, el aviso diario y el estratega) va
// arriba, con cada paso de la cuenta escrito con los números del cliente, lo que falta y, si no da, las 3 palancas.
// Lo gastado en Meta en 30 días es SÓLO una referencia (decisión del 14-nov): ya no entra en el formulario como
// presupuesto. La tasa medida por el enlace de ventas sí entra, con su origen; si otra persona guarda mientras se
// edita, no se pisa lo de nadie (aviso y «Releer»). El reparto por etapa es el del cliente (`repartoDelCliente`).
// ============================================================

const aTexto = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "" : String(Math.round(Number(n) * 10000) / 10000).replace(".", ","));

function formatos(moneda = "USD") {
  let dinero;
  try {
    const f = new Intl.NumberFormat("es", { style: "currency", currency: moneda || "USD", maximumFractionDigits: 2 });
    dinero = (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : f.format(n));
  } catch {
    dinero = (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${n.toFixed(2)} ${moneda}`);
  }
  const numeroF = new Intl.NumberFormat("es", { maximumFractionDigits: 0 });
  let redondo;
  try {
    const g = new Intl.NumberFormat("es", { style: "currency", currency: moneda || "USD", maximumFractionDigits: 0 });
    redondo = (n) => (Number.isFinite(n) ? g.format(n) : "—");
  } catch {
    redondo = (n) => (Number.isFinite(n) ? `${Math.round(n)} ${moneda}` : "—");
  }
  return {
    dinero,
    redondo,
    entero: (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : numeroF.format(n)),
    veces: (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${(Math.round(n * 100) / 100).toLocaleString("es")} ×`),
    pct: (n) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${(Math.round(n * 10) / 10).toLocaleString("es")} %`),
  };
}

/** «6 de noviembre, 3:06 p. m.», en la hora de Panamá. */
const cuando = (iso) => new Date(iso).toLocaleString("es-PA", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: zonaDelEspacio() });

/** El formulario: cada número como texto (se escribe «12,5» sin que salte), con su origen. */
function formDe(negocio) {
  const n = limpiarNegocio(negocio);
  const campos = {};
  for (const c of CAMPOS_NEGOCIO) {
    campos[c.id] = n[c.id] ? { texto: aTexto(n[c.id].valor), origen: n[c.id].origen, nota: n[c.id].nota ?? "" } : { texto: "", origen: null, nota: "" };
  }
  const costos = n.costos.length
    ? n.costos.map((c) => ({ nombre: c.nombre, texto: aTexto(c.pct), origen: c.origen, nota: c.nota ?? "" }))
    : COSTOS_SUGERIDOS.map((nombre) => ({ nombre, texto: "", origen: null, nota: "" }));
  // Los dos canales: lo propio de cada uno como texto; su modo y sus costos propios (si los tiene) pasan sin tocarse.
  const texto = (d) => (d ? { texto: aTexto(d.valor), origen: d.origen, nota: d.nota ?? "" } : { texto: "", origen: null, nota: "" });
  const canales = Object.fromEntries(CANALES.map((c) => {
    const propio = n.canales?.[c] ?? {};
    return [c, {
      campos: Object.fromEntries(CAMPOS_POR_CANAL[c].map((id) => [id, texto(propio[id])])),
      resto: { ...(propio.modo ? { modo: propio.modo } : {}), ...(propio.costos?.length ? { costos: propio.costos } : {}) },
    }];
  }));
  return { tipo: n.tipo, destino: n.destino, cuenta: n.cuenta, modo: n.modo, recompra: n.recompra ?? "", campos, costos, dosCanales: Boolean(n.dosCanales), canales, repartoFijos: texto(n.repartoFijos) };
}

function negocioDe(f) {
  const datos = {};
  for (const [id, c] of Object.entries(f.campos)) datos[id] = c.texto.trim() ? { valor: c.texto, origen: c.origen ?? "agencia", nota: c.nota } : null;
  const dato = (c) => (c?.texto?.trim() ? { valor: c.texto, origen: c.origen ?? "agencia", nota: c.nota } : null);
  return limpiarNegocio({
    tipo: f.tipo, destino: f.destino, cuenta: f.cuenta, modo: f.modo, recompra: f.recompra, ...datos,
    costos: f.costos.map((c) => ({ nombre: c.nombre, pct: c.texto, origen: c.origen ?? "agencia", nota: c.nota })),
    dosCanales: Boolean(f.dosCanales),
    canales: Object.fromEntries(CANALES.map((c) => [c, {
      ...(f.canales?.[c]?.resto ?? {}),
      ...Object.fromEntries(Object.entries(f.canales?.[c]?.campos ?? {}).map(([id, v]) => [id, dato(v)])),
    }])),
    repartoFijos: dato(f.repartoFijos),
  });
}

/** Lo que se compara para saber si hay cambios sin guardar (sin quién ni cuándo). */
const huella = (n) => {
  const { actualizado: _a, por: _p, ...resto } = limpiarNegocio(n);
  return JSON.stringify(resto);
};

function Origen({ origen }) {
  if (!origen) return null;
  return <span className="nn-origen" data-origen={origen}>{ORIGENES_DATO[origen] ?? origen}</span>;
}

/** Un grupo de opciones como radios con aspecto de píldora (cada una de 44 px). */
function Opciones({ legend, nombre, opciones, valor, onCambiar, deshabilitado, ayuda }) {
  return (
    <fieldset className="nn-grupo" disabled={deshabilitado}>
      <legend className="label">{legend}</legend>
      <div className="nn-opciones">
        {opciones.map((o) => (
          <label key={o.id || "auto"} className="nn-opcion" data-activa={valor === o.id ? "si" : undefined}>
            <input type="radio" name={nombre} value={o.id} checked={valor === o.id} onChange={() => onCambiar(o.id)} />
            <span>{o.nombre}</span>
          </label>
        ))}
      </div>
      {ayuda && <p className="hint">{ayuda}</p>}
    </fieldset>
  );
}

function Ayuda({ campo }) {
  return (
    <details className="nn-ayuda">
      <summary>¿Qué es?</summary>
      <p>{enSuPais(campo.ayuda)}</p>
      {campo.como && <p><strong>Cómo sacarlo:</strong> {enSuPais(campo.como)}</p>}
    </details>
  );
}

/** Las 3 palancas para mejorar el equilibrio (curso), con los números del cliente. */
function Palancas({ palancas }) {
  return (
    <div className="nn-palancas">
      <p className="label" style={{ margin: 0 }}>Cómo mejorar el equilibrio (las 3 palancas)</p>
      <ul>{palancas.map((p) => <li key={p.id}><strong>{p.titulo}:</strong> {p.texto}</li>)}</ul>
    </div>
  );
}

/** Una fila de cifras: nombre y valor. */
const Cifra = ({ nombre, valor, nota, fuerte }) => (
  <div className="nn-cifra" data-fuerte={fuerte ? "si" : undefined}>
    <dt>{nombre}</dt>
    <dd>{valor}{nota && <span className="hint"> · {nota}</span>}</dd>
  </div>
);

const NOMBRE_FALTA = Object.fromEntries([...CAMPOS_NEGOCIO.map((c) => [c.id, c.nombre.toLowerCase()]), ["costos", "los costos variables"]]);
const faltanTexto = (lista) => lista.map((id) => NOMBRE_FALTA[id] ?? id).join(", ");

/**
 * @param client   el cliente (para su id y su nombre)
 * @param lectura  sólo lectura: se ve, no se cambia
 * @param pulso    sube cuando alguien del espacio cambia algo de anuncios (para releer)
 */
export default function NumerosNegocio({ client, lectura = false, pulso = 0 }) {
  const ids = useId();
  // C4 (docs/auditoria-interfaz-2026-12.md): arriba el resultado (el número mágico); cada bloque, plegado hasta que se
  // abre. Eran 12 pantallas abiertas. `null` = todavía no se ha tocado nada: se decide al cargar (ver `plegado`).
  const [abiertos, setAbiertos] = useState(null);
  const [datos, setDatos] = useState(null); // lo que dio el servidor
  const [form, setForm] = useState(null);
  const [base, setBase] = useState(""); // la huella al abrir o al guardar
  const [quien, setQuien] = useState("cliente"); // lo que se escribe cuenta como dato del cliente o de la agencia
  const [estado, setEstado] = useState({ cargando: true, guardando: false, proponiendo: false });
  const [aviso, setAviso] = useState(null); // { tipo: "ok"|"error"|"otro", texto }
  const [propuesta, setPropuesta] = useState(null);
  const [objetivoCampana, setObjetivoCampana] = useState("");
  const [roasPrueba, setRoasPrueba] = useState("");
  const [simModo, setSimModo] = useState("");
  const [simTextos, setSimTextos] = useState({}); // modo → campo → texto
  const pulsoVisto = useRef(pulso);
  const meta = useRef({ lectura: null, avisoMeta: null }); // lo último que se leyó de Meta

  // `conMeta: false` relee sólo lo guardado y se queda con lo que ya se leyó de Meta (no se le pregunta cada vez
  // que alguien del equipo toca algo).
  const cargar = useCallback(async ({ conMeta = true } = {}) => {
    setEstado((e) => ({ ...e, cargando: true }));
    try {
      const leido = await leerNegocio(client.id, { meta: conMeta });
      if (conMeta) meta.current = { lectura: leido.lectura, avisoMeta: leido.avisoMeta };
      const r = { ...leido, ...meta.current };
      setDatos(r);
      // Lo medido (tasa de cierre) entra en el formulario con su origen. Lo gastado en Meta, no: es sólo una referencia.
      const inicial = conTasaMedida(r.negocio, r.medida);
      const f = formDe(inicial);
      setForm(f);
      setBase(huella(negocioDe(f)));
      setPropuesta(null);
      setAviso(null);
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message });
    }
    setEstado((e) => ({ ...e, cargando: false }));
  }, [client.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const negocio = useMemo(() => (form ? negocioDe(form) : null), [form]);
  const sucio = Boolean(negocio) && huella(negocio) !== base;

  // Otra persona cambió algo: se relee si no hay nada a medias; si lo hay, se avisa y no se pisa. El efecto corre
  // también al cambiar `sucio`, pero sólo hace algo cuando el pulso es nuevo.
  useEffect(() => {
    if (pulso === pulsoVisto.current) return;
    pulsoVisto.current = pulso;
    if (estado.guardando) return;
    if (sucio) setAviso({ tipo: "otro", texto: "Alguien del equipo cambió algo en la aplicación mientras editabas. Lo tuyo sigue aquí; «Releer» trae lo guardado." });
    else void cargar({ conMeta: false });
  }, [pulso, sucio, cargar, estado.guardando]);

  const moneda = datos?.cuenta?.moneda ?? "USD";
  const f = useMemo(() => formatos(moneda), [moneda]);
  const opciones = useMemo(() => ({ tasaDefecto: datos?.tasaDefecto }), [datos?.tasaDefecto]);
  const destino = negocio?.destino ?? "";
  const objCampana = objetivoCampana || (destino === "web" ? "ventas" : "mensajes");
  const modoSim = simModo || modoSimuladorDe(destino);

  const calculos = useMemo(() => {
    if (!negocio) return null;
    const o = objetivo(negocio, opciones);
    const e = equilibrio(negocio, opciones);
    const magico = numeroMagico(negocio, { ...opciones, objetivoCampana: objCampana, lectura: datos?.lectura });
    const roasEnsayo = numero(roasPrueba) > 0 ? numero(roasPrueba) : o.roas ?? (e.roas ? e.roas * 1.2 : null);
    return {
      o, e, magico, roasEnsayo,
      ensayo: roasEnsayo ? aUnRoas(negocio, roasEnsayo, opciones) : null,
      tabla: tablaUtilidad(negocio, { ...opciones, roas: o.roas, costo: o.costoConversacion }),
      reparto: repartoPorEtapas(o.inversion, { cuenta: negocio.cuenta, reparto: datos?.reparto?.reparto ?? null }),
      palancas: palancasDelEquilibrio(negocio, { ...opciones, moneda: datos?.cuenta?.moneda ?? "USD" }),
    };
  }, [negocio, opciones, objCampana, datos?.lectura, datos?.reparto, datos?.cuenta?.moneda, roasPrueba]);

  const prellenado = useMemo(() => entradasDelSimulador(modoSim, datos?.lectura, negocio ?? {}), [modoSim, datos?.lectura, negocio]);
  const defSim = MODOS_SIMULADOR.find((m) => m.id === modoSim) ?? MODOS_SIMULADOR[0];
  const textoSim = (campo) => simTextos[modoSim]?.[campo] ?? aTexto(prellenado.valores[campo]);
  const filasSim = useMemo(() => {
    const entradas = Object.fromEntries(defSim.campos.map((c) => [c, numero(simTextos[modoSim]?.[c] ?? prellenado.valores[c])]));
    return escenarios(modoSim, entradas);
  }, [defSim, modoSim, simTextos, prellenado]);

  // La tasa medida por el enlace de ventas (VentasSemana la da en fracción; aquí va en %). null = todavía no hay datos
  // suficientes: se queda la escrita o la de por defecto.
  const alMedir = useCallback((tasa, medida) => {
    if (!(tasa > 0)) return;
    const m = { tasa: tasa * 100, ventas: medida?.ventas, conversaciones: medida?.conversaciones };
    setDatos((d) => (d ? { ...d, medida: m } : d));
    setForm((g) => (g ? formDe(conTasaMedida(negocioDe(g), m)) : g));
  }, []);

  if (!form) {
    return (
      <section className="card nn" aria-label={`Números del negocio de ${client.name}`}>
        {estado.cargando ? <p role="status" className="hint">Cargando los números…</p> : aviso && <p role="alert" className="notice notice-error">{aviso.texto}</p>}
      </section>
    );
  }

  const puede = !lectura;
  const cambiar = (cambios) => setForm((x) => ({ ...x, ...cambios }));
  const setCampo = (id, texto) => setForm((x) => ({ ...x, campos: { ...x.campos, [id]: { texto, origen: quien, nota: "" } } }));
  const confirmar = (id) => setForm((x) => ({ ...x, campos: { ...x.campos, [id]: { ...x.campos[id], origen: quien } } }));
  const setCosto = (i, cambios) => setForm((x) => ({ ...x, costos: x.costos.map((c, j) => (j === i ? { ...c, ...cambios, origen: quien, nota: "" } : c)) }));
  const confirmarCostos = () => setForm((x) => ({ ...x, costos: x.costos.map((c) => (c.origen === "estimado" ? { ...c, origen: quien } : c)) }));
  const hayCostosEstimados = form.costos.some((c) => c.origen === "estimado" && c.texto.trim());

  const guardar = async () => {
    setEstado((e) => ({ ...e, guardando: true }));
    setAviso(null);
    try {
      const r = await guardarNegocio(client.id, negocio, datos?.negocio?.actualizado ?? null);
      setDatos((d) => ({ ...d, negocio: r.negocio }));
      const g = formDe(conTasaMedida(r.negocio, datos?.medida));
      setForm(g);
      setBase(huella(negocioDe(g)));
      setAviso({ tipo: "ok", texto: "Guardado: la revisión de las campañas, el plan y el estratega ya usan este número mágico." });
    } catch (e) {
      if (e.estado === 409 && e.datos?.negocio) {
        setAviso({ tipo: "otro", texto: e.message });
      } else {
        setAviso({ tipo: "error", texto: e.message });
      }
    }
    setEstado((e) => ({ ...e, guardando: false }));
  };

  const proponer = async () => {
    setEstado((e) => ({ ...e, proponiendo: true }));
    setAviso(null);
    try {
      const r = await proponerNegocio(client.id, negocio);
      setPropuesta(r);
      window.dispatchEvent(new Event("ia:gasto"));
    } catch (e) {
      setAviso({ tipo: "error", texto: e.message });
    }
    setEstado((e) => ({ ...e, proponiendo: false }));
  };

  /** Pone en el formulario lo propuesto (como «estimado»): `que` es la lista de ids («costos» para los costos). */
  const usar = (que) => {
    if (!propuesta) return;
    setForm((x) => {
      const g = { ...x, campos: { ...x.campos } };
      for (const [id, d] of Object.entries(propuesta.datos ?? {})) {
        if (que.includes(id)) g.campos[id] = { texto: aTexto(d.valor), origen: "estimado", nota: d.nota ?? "" };
      }
      if (que.includes("costos") && propuesta.costos?.length) {
        g.costos = [
          ...x.costos.filter((c) => c.texto.trim() && c.origen !== "estimado"),
          ...propuesta.costos.map((c) => ({ nombre: c.nombre, texto: aTexto(c.pct), origen: "estimado", nota: c.nota ?? "" })),
        ].slice(0, MAX_COSTOS);
      }
      return g;
    });
    setPropuesta((p) => {
      const datosRestantes = Object.fromEntries(Object.entries(p.datos ?? {}).filter(([id]) => !que.includes(id)));
      return { ...p, datos: datosRestantes, costos: que.includes("costos") ? [] : p.costos };
    });
  };
  const propuestos = propuesta ? [...Object.keys(propuesta.datos ?? {}), ...(propuesta.costos?.length ? ["costos"] : [])] : [];

  const { o, e, magico, ensayo, tabla, reparto, roasEnsayo, palancas } = calculos;
  // Sin número mágico todavía, «El negocio» y «Los números» van abiertos: es lo que hay que llenar. Con él, todo plegado.
  const deEntrada = magico.magico == null ? new Set(["perfil", "numeros"]) : new Set();
  const plegado = (k) => !(abiertos ?? deEntrada).has(k);
  const alternar = (k) => setAbiertos((a) => { const n = new Set(a ?? deEntrada); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const plegar = (k, titulo) => (
    <button type="button" className="nn-plegar" aria-expanded={!plegado(k)} onClick={() => alternar(k)}>
      <Icon name={plegado(k) ? "chevronRight" : "chevronDown"} size={16} /> {titulo}
    </button>
  );

  // EL número mágico (el mismo de la revisión): con los datos tal como están en el formulario.
  const unico = magico.magico;
  const gastoMeta = datos?.lectura?.gasto > 0 ? datos.lectura.gasto : null;
  const formatoMagico = (v) => (magico.unidad === "veces" ? f.veces(v) : f.dinero(v));
  const modoUsado = modoDe(negocio);
  const destinoNombre = DESTINOS_NEGOCIO.find((d) => d.id === destino)?.nombre;

  return (
    <div className="nn">
      {/* ---- El número mágico ---- */}
      <section className="card nn-magico" aria-labelledby={`${ids}-magico`} data-alarma={magico.alarma ? "si" : undefined}>
        <div className="nn-cabecera">
          <h3 id={`${ids}-magico`} className="crear-titulo"><Icon name="calculator" size={18} /> El número mágico de {client.name}</h3>
          <div className="field nn-campo-corto">
            <label className="label" htmlFor={`${ids}-objc`}>Para qué campaña</label>
            <select id={`${ids}-objc`} className="input" value={objCampana} onChange={(ev) => setObjetivoCampana(ev.target.value)}>
              {OBJETIVOS_CAMPANA.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </div>
        </div>
        <div className="nn-magico-cuerpo">
          {unico && unico.valor > 0 && (
            <div className="nn-unico">
              <p className="nn-unico-cifra">Puede pagar hasta <strong>{f.dinero(unico.valor)}</strong> por {unico.resultado}.</p>
              <p className="hint" style={{ margin: 0 }}>Es el número que usan la revisión de las campañas, el plan de campañas, el aviso diario y el estratega: el mismo para todas las etapas.</p>
              <ol className="nn-explicacion">{unico.explicacion.map((t, i) => <li key={i}>{t}</li>)}</ol>
            </div>
          )}
          {unico && !(unico.valor > 0) && unico.falta?.length > 0 && (
            <div className="notice notice-warn">
              <p style={{ margin: 0 }}><strong>Todavía no hay número mágico.</strong> Sin él, la revisión de las campañas no puede decir si algo es caro y no pausa nada por costo.</p>
              <ul style={{ margin: "var(--sp-1) 0 0" }}>{unico.falta.map((x) => <li key={x.id}>{x.texto}</li>)}</ul>
            </div>
          )}
          {gastoMeta && <p className="hint">En los últimos 30 días Meta gastó {f.dinero(gastoMeta)}: es sólo una referencia. La cuenta usa el presupuesto escrito o, si no hay, la inversión que pide la meta de ventas.</p>}
          <QueEs termino="numeroMagico" />
          <QueEs termino="equilibrio" />
          <details className="nn-detalle">
            <summary>Las cifras por separado (objetivo, equilibrio y lo de Meta)</summary>
          <p className="nn-metrica">{magico.metrica}</p>
          <div className="nn-magico-cifras">
            <div><span className="nn-etiqueta">Objetivo</span><strong className="nn-grande">{formatoMagico(magico.objetivo)}</strong></div>
            <div><span className="nn-etiqueta">Equilibrio</span><strong className="nn-mediano">{formatoMagico(magico.equilibrio)}</strong></div>
            {magico.real !== null && <div><span className="nn-etiqueta">Últimos 30 días en Meta</span><strong className="nn-mediano">{formatoMagico(magico.real)}</strong></div>}
          </div>
          {magico.alterna && (
            <p className="hint">{magico.alterna.metrica}: objetivo {f.dinero(magico.alterna.objetivo)} · equilibrio {f.dinero(magico.alterna.equilibrio)}{magico.alterna.real !== null ? ` · en Meta ${f.dinero(magico.alterna.real)}` : ""}</p>
          )}
          <div role="status">
            {magico.alarma && <p className="notice notice-error nn-alarma"><Icon name="alert" size={16} /> {magico.textoAlarma}</p>}
            {!magico.alarma && magico.objetivo !== null && magico.equilibrio !== null && (
              <p className="hint">{magico.sentido === "mas" ? "Mientras el ROAS esté por encima del de equilibrio, se gana." : "Mientras cueste menos que el equilibrio, se gana; el objetivo deja la ganancia que se buscó."}</p>
            )}
          </div>
          {magico.nota && <p className="hint">{magico.nota}</p>}
          {magico.faltan.length > 0 && <p className="hint">Para calcularlo falta: {faltanTexto(magico.faltan)}.</p>}
          </details>
          {(magico.alarma || (unico && !(unico.valor > 0) && e.roas !== null)) && palancas.length > 0 && <Palancas palancas={palancas} />}
        </div>
      </section>

      {/* ---- El negocio ---- */}
      <section className="card nn-bloque" aria-labelledby={`${ids}-perfil`} data-plegado={plegado("perfil") || undefined}>
        <h3 id={`${ids}-perfil`} className="crear-titulo">{plegar("perfil", "El negocio")}</h3>
        <div className="nn-perfil">
          <div className="field">
            <label className="label" htmlFor={`${ids}-tipo`}>Tipo de negocio</label>
            <select id={`${ids}-tipo`} className="input" value={form.tipo} disabled={!puede} onChange={(ev) => cambiar({ tipo: ev.target.value })}>
              <option value="">Sin escoger</option>
              {TIPOS_NEGOCIO.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
            {form.tipo && <p className="hint">{TIPOS_NEGOCIO.find((t) => t.id === form.tipo)?.ayuda}</p>}
          </div>
          <Opciones legend="Dónde cierra la venta" nombre={`${ids}-destino`} opciones={DESTINOS_NEGOCIO} valor={form.destino} deshabilitado={!puede}
            onCambiar={(v) => cambiar({ destino: v })} ayuda={DESTINOS_NEGOCIO.find((d) => d.id === form.destino)?.ayuda} />
          <Opciones legend="La cuenta publicitaria" nombre={`${ids}-cuenta`} opciones={CUENTA_NEGOCIO} valor={form.cuenta} deshabilitado={!puede}
            onCambiar={(v) => cambiar({ cuenta: v })} ayuda={CUENTA_NEGOCIO.find((c) => c.id === form.cuenta)?.ayuda} />
          <Opciones legend="¿Sus clientes vuelven a comprar?" nombre={`${ids}-recompra`} opciones={RECOMPRA_NEGOCIO} valor={form.recompra} deshabilitado={!puede}
            onCambiar={(v) => cambiar({ recompra: v })} ayuda={RECOMPRA_NEGOCIO.find((c) => c.id === form.recompra)?.ayuda ?? "Sin contestar, el plan de campañas lo pregunta."} />
          <Opciones legend="Qué se mide en el equilibrio" nombre={`${ids}-modo`}
            opciones={[{ id: "", nombre: `Según el destino (${MODOS_EQUILIBRIO.find((m) => m.id === modoUsado)?.nombre.toLowerCase()})` }, ...MODOS_EQUILIBRIO]}
            valor={form.modo} deshabilitado={!puede} onCambiar={(v) => cambiar({ modo: v })}
            ayuda={MODOS_EQUILIBRIO.find((m) => m.id === modoUsado)?.ayuda} />
        </div>
      </section>

      {/* ---- Los dos canales ---- */}
      <DosCanales ids={ids} form={form} negocio={negocio} puede={puede} quien={quien} moneda={moneda} f={f} opciones={opciones} setForm={setForm} datos={datos} />

      {/* ---- Los números ---- */}
      <section className="card nn-bloque" aria-labelledby={`${ids}-numeros`} data-plegado={plegado("numeros") || undefined}>
        <div className="nn-cabecera">
          <h3 id={`${ids}-numeros`} className="crear-titulo">{plegar("numeros", "Los números")}</h3>
          {puede && (
            <button type="button" className="btn btn-ai" onClick={proponer} disabled={estado.proponiendo}>
              <Icon name="sparkles" size={16} /> {estado.proponiendo ? "Pensando…" : "Proponer lo que falta con IA"}
            </button>
          )}
        </div>
        <p className="hint" style={{ marginTop: 0 }}>
          Lo que propone la IA queda «estimado» hasta que alguien lo confirma: nunca vale como dato del cliente.
          {datos?.avisoMeta ? ` ${datos.avisoMeta}` : datos?.lectura ? " Lo de Meta son los últimos 30 días de su cuenta publicitaria." : ""}
        </p>
        {puede && (
          <Opciones legend="Lo que escribas cuenta como" nombre={`${ids}-quien`} valor={quien} onCambiar={setQuien}
            opciones={[{ id: "cliente", nombre: "Dato del cliente" }, { id: "agencia", nombre: "Decisión de la agencia" }]} />
        )}

        {propuesta && (
          <div className="nn-propuesta" role="region" aria-label="Lo que propone la IA">
            <p className="nn-propuesta-titulo"><Icon name="sparkles" size={14} /> Lo que propone la IA (aún no está puesto)</p>
            {propuestos.length === 0 && <p className="hint">Nada más que proponer.</p>}
            <ul className="nn-propuesta-lista">
              {Object.entries(propuesta.datos ?? {}).map(([id, d]) => {
                const c = CAMPOS_NEGOCIO.find((x) => x.id === id);
                return (
                  <li key={id}>
                    <span><strong>{enSuPais(c?.nombre)}:</strong> {c?.unidad === "%" ? f.pct(d.valor) : f.dinero(d.valor)}{d.nota && <span className="hint"> · {d.nota}</span>}</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => usar([id])}>Usar</button>
                  </li>
                );
              })}
              {propuesta.costos?.length > 0 && (
                <li>
                  <span><strong>Costos variables:</strong>{" "}
                    {propuesta.costos.map((c, i) => (
                      <span key={i}>{i > 0 && " · "}{c.nombre} {f.pct(c.pct)}{c.nota && <span className="hint"> ({c.nota})</span>}</span>
                    ))}
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => usar(["costos"])}>Usar</button>
                </li>
              )}
            </ul>
            {propuesta.avisos?.map((a, i) => <p key={i} className="hint">{a}</p>)}
            {propuesta.aviso && <p className="hint">{propuesta.aviso}</p>}
            <div className="nn-botones">
              {propuestos.length > 1 && <button type="button" className="btn btn-primary btn-sm" onClick={() => usar(propuestos)}>Usar todo</button>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPropuesta(null)}>Cerrar</button>
            </div>
          </div>
        )}

        <div className="nn-campos">
          {CAMPOS_NEGOCIO.map((c) => {
            const v = form.campos[c.id];
            const origen = v.texto.trim() ? v.origen ?? quien : origenDe(negocio, c.id);
            const id = `${ids}-${c.id}`;
            return (
              <div key={c.id} className="nn-campo">
                <label className="label" htmlFor={id}>{enSuPais(c.nombre)}</label>
                <div className="nn-entrada">
                  {c.unidad === "dinero" && <span className="nn-unidad" aria-hidden="true">{moneda}</span>}
                  <input id={id} className="input" type="text" inputMode="decimal" autoComplete="off" value={v.texto} readOnly={!puede}
                    placeholder={c.defecto !== undefined ? aTexto(c.id === "tasaCierre" ? datos?.tasaDefecto ?? c.defecto : c.defecto) : ""}
                    aria-describedby={`${id}-o`} onChange={(ev) => setCampo(c.id, ev.target.value)} />
                  {c.unidad === "%" && <span className="nn-unidad" aria-hidden="true">%</span>}
                </div>
                <div id={`${id}-o`} className="nn-campo-pie">
                  <Origen origen={origen} />
                  {v.origen === "estimado" && v.texto.trim() && puede && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => confirmar(c.id)}>
                      <Icon name="check" size={14} /> Confirmar
                    </button>
                  )}
                  {v.nota && <span className="hint">{v.nota}</span>}
                </div>
                {avisoDeFraccion(c.id, v.texto) && (
                  <p className="hint nn-fraccion" role="status">
                    {avisoDeFraccion(c.id, v.texto)}{" "}
                    {puede && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCampo(c.id, aTexto(numero(v.texto) * 100))}>Usar {aTexto(numero(v.texto) * 100)} %</button>}
                  </p>
                )}
                {c.id === "presupuesto" && v.origen === "meta" && v.texto.trim() && (
                  <p className="hint">Este presupuesto vino de lo gastado en Meta y no entra en la cuenta: escribe el del mes (o bórralo y se usa la inversión que pide la meta).</p>
                )}
                <Ayuda campo={c} />
              </div>
            );
          })}
        </div>

        <fieldset className="nn-costos" disabled={!puede}>
          <legend className="label">Costos variables (% de la venta neta)</legend>
          <p className="hint" style={{ marginTop: 0 }}>De cada 100 de venta, ya sin {enSuPais("ITBMS")} ni devoluciones, lo que se va en producir, enviar y cobrar. Lo que queda es el margen bruto.</p>
          <ul className="nn-costos-lista">
            {form.costos.map((c, i) => (
              <li key={i} className="nn-costo">
                <div className="field">
                  <label className="label" htmlFor={`${ids}-cn${i}`}>Costo {i + 1}</label>
                  <input id={`${ids}-cn${i}`} className="input" value={c.nombre} maxLength={40} onChange={(ev) => setCosto(i, { nombre: ev.target.value })} />
                </div>
                <div className="field nn-costo-pct">
                  <label className="label" htmlFor={`${ids}-cp${i}`}>%</label>
                  <input id={`${ids}-cp${i}`} className="input" type="text" inputMode="decimal" autoComplete="off" value={c.texto} onChange={(ev) => setCosto(i, { texto: ev.target.value })} />
                </div>
                <div className="nn-costo-pie">
                  {c.texto.trim() && <Origen origen={c.origen ?? quien} />}
                  {c.nota && <span className="hint nn-costo-nota">{c.nota}</span>}
                  {puede && (
                    <button type="button" className="btn-icon nn-quitar" aria-label={`Quitar ${c.nombre || `el costo ${i + 1}`}`}
                      onClick={() => setForm((x) => ({ ...x, costos: x.costos.filter((_, j) => j !== i) }))}>
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="nn-botones">
            {puede && form.costos.length < MAX_COSTOS && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm((x) => ({ ...x, costos: [...x.costos, { nombre: "", texto: "", origen: null, nota: "" }] }))}>
                <Icon name="plus" size={14} /> Añadir otro costo
              </button>
            )}
            {puede && hayCostosEstimados && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={confirmarCostos}><Icon name="check" size={14} /> Confirmar los costos</button>
            )}
          </div>
          <p className="hint">Costos variables: <strong>{f.pct(e.costosVariables)}</strong> · margen bruto: <strong>{f.pct(e.margenBruto)}</strong>
            {e.margenEfectivo !== null ? <> · margen efectivo: <strong>{f.pct(e.margenEfectivo)}</strong></> : null}</p>
          {e.sinMargen && <p className="notice notice-warn">Los costos variables suman el 100 % o más: no queda margen para pagar fijos ni pauta. Revisa que no haya un costo fijo aquí.</p>}
        </fieldset>

        {puede && (
          <div className="nn-guardar">
            <button type="button" className="btn btn-primary" onClick={guardar} disabled={!sucio || estado.guardando}>
              <Icon name="check" size={16} /> {estado.guardando ? "Guardando…" : "Guardar los números"}
            </button>
            {aviso?.tipo === "otro" && <button type="button" className="btn btn-secondary" onClick={() => cargar({ conMeta: false })}><Icon name="refresh" size={16} /> Releer (se pierde lo no guardado)</button>}
            <span className="hint">{sucio ? "Hay cambios sin guardar." : datos?.negocio?.actualizado ? `Guardado${datos.negocio.por ? ` por ${datos.negocio.por}` : ""} · ${cuando(datos.negocio.actualizado)}` : "Todavía sin guardar."}</span>
          </div>
        )}
        <div aria-live="polite">
          {aviso && aviso.tipo !== "error" && <p role="status" className={`notice ${aviso.tipo === "ok" ? "notice-ok" : "notice-warn"}`}>{aviso.texto}</p>}
          {aviso?.tipo === "error" && <p role="alert" className="notice notice-error">{aviso.texto}</p>}
        </div>
      </section>

      {/* «Tus ventas de la semana»: lo que apunta el cliente por su enlace. Con eso sale la tasa de cierre MEDIDA, que
          manda sobre la escrita (`conTasaMedida`): entra en el formulario y se guarda con «Guardar». */}
      <Suspense fallback={null}>
        <VentasSemana clientId={client.id} cliente={client} lectura={lectura} onTasaMedida={alMedir}
          tasaDefecto={(negocio?.tasaCierre?.valor ?? datos?.tasaDefecto ?? 5) / 100} roasEquilibrio={unico?.roasEquilibrio ?? null} />
      </Suspense>

      {/* ---- Cuánto invertir ---- */}
      <section className="card nn-bloque" aria-labelledby={`${ids}-objetivo`} data-plegado={plegado("objetivo") || undefined}>
        <h3 id={`${ids}-objetivo`} className="crear-titulo">{plegar("objetivo", "Cuánto invertir")}</h3>
        <p className="hint" style={{ marginTop: 0 }}>Con la meta de ventas, el ticket y el % de cada venta que se invierte: lo que se está dispuesto a pagar.</p>
        <dl className="nn-cifras">
          <Cifra nombre="Ventas necesarias" valor={o.ventasNecesarias !== null ? f.entero(Math.ceil(o.ventasNecesarias - 1e-9)) : "—"} />
          <Cifra nombre="Costo por compra objetivo" valor={f.dinero(o.costoCompra)} />
          <Cifra nombre="Inversión del mes" valor={f.dinero(o.inversion)} fuerte />
          <Cifra nombre="ROAS objetivo" valor={f.veces(o.roas)} />
          <Cifra nombre="Costo por conversación objetivo" valor={f.dinero(o.costoConversacion)} nota={`con una tasa de cierre del ${f.pct(o.tasaCierre)}`} />
        </dl>
        {o.faltan.length > 0 && <p className="hint">Para la cuenta entera falta: {faltanTexto(o.faltan)}.</p>}
        {o.avisos.map((a) => <p key={a.codigo} className="notice notice-warn">{a.texto}</p>)}
        {reparto.length > 0 && (
          <>
            <p className="label" style={{ marginTop: "var(--sp-3)" }}>
              Por etapa del ciclo de ventas {datos?.reparto?.aMano ? `(repartido a mano para ${esteCliente()} en el plan de campañas)` : "(el estándar del Manual de campañas)"}
            </p>
            <ul className="nn-reparto">
              {reparto.map((r) => <li key={r.id}><span>{r.nombre}</span><span>{f.pct(r.pct)} · {f.dinero(r.monto)}</span></li>)}
            </ul>
            {negocio.cuenta === "nueva" && <p className="hint">Cuenta nueva: se arranca con presentación y evaluación.</p>}
          </>
        )}
      </section>

      {/* ---- El equilibrio ---- */}
      <section className="card nn-bloque" aria-labelledby={`${ids}-eq`} data-plegado={plegado("eq") || undefined}>
        <h3 id={`${ids}-eq`} className="crear-titulo">{plegar("eq", "El equilibrio")}</h3>
        <p className="hint" style={{ marginTop: 0 }}>
          A partir de qué número se pierde dinero · {MODOS_EQUILIBRIO.find((m) => m.id === modoUsado)?.nombre}
          {destinoNombre ? ` (${destinoNombre})` : ""}.
        </p>
        <dl className="nn-cifras">
          <Cifra nombre="Margen efectivo" valor={f.pct(e.margenEfectivo)} nota={enSuPais("después de ITBMS y devoluciones")} />
          <Cifra nombre="Piso" valor={f.veces(e.piso)} nota="sin contar los fijos: por debajo, cada dólar de pauta pierde" />
          <Cifra nombre="ROAS de equilibrio" valor={f.veces(e.roas)} fuerte />
          <Cifra nombre="CAC de equilibrio" valor={f.dinero(e.cac)} nota="lo máximo por cliente" />
          <Cifra nombre="Costo por conversación de equilibrio" valor={f.dinero(e.costoConversacion)} nota={`con una tasa de cierre del ${f.pct(e.tasaCierre)}`} />
          <Cifra nombre="Con un presupuesto de" valor={f.dinero(e.presupuesto)}
            nota={e.presupuestoDe === "objetivo" ? "la inversión que pide la meta (no hay presupuesto escrito)" : e.presupuestoDe ? "el del mes" : ""} />
        </dl>
        {e.faltan.length > 0 && <p className="hint">Para calcularlo falta: {faltanTexto(e.faltan)}.</p>}
        {e.sinCostos && <p className="notice notice-warn">Sin los costos variables no hay equilibrio: con un margen inventado del 100 % todo parecería rentable. Escribe al menos el costo del producto.</p>}
        <p className="hint">{enSuPais(NOTA_BRUTO)}</p>
        <QueEs termino="margen" />
        <QueEs termino="roasEquilibrio" />
        {e.pisoManda && <p className="hint">Las ventas de otros canales ya pagan los costos fijos: a la pauta sólo se le pide pagarse sola (el piso).</p>}
        {e.cargaTodosLosFijos && (
          <p className="notice notice-warn">Así sale el caso más exigente: la pauta carga sola todos los costos fijos. Añade las ventas de tienda u otros canales, o deja los fijos en 0 para ver el piso.</p>
        )}
        {e.roas !== null && (
          <div className="nn-ensayo">
            <div className="field nn-campo-corto">
              <label className="label" htmlFor={`${ids}-roas`}>Si se logra un ROAS de</label>
              <input id={`${ids}-roas`} className="input" type="text" inputMode="decimal" value={roasPrueba} placeholder={aTexto(roasEnsayo)}
                onChange={(ev) => setRoasPrueba(ev.target.value)} />
            </div>
            {ensayo && (
              <p role="status" className="nn-ensayo-texto" data-signo={ensayo.utilidad >= 0 ? "mas" : "menos"}>
                {ensayo.utilidad >= 0 ? "Se ganan" : "Se pierden"} <strong>{f.dinero(Math.abs(ensayo.utilidad))}</strong> al mes ·
                ventas por pauta {f.dinero(ensayo.ventas)} · {f.entero(ensayo.clientes)} clientes a {f.dinero(ensayo.cac)}
                {ensayo.conversaciones !== null ? ` · ${f.entero(ensayo.conversaciones)} conversaciones a ${f.dinero(ensayo.costoConversacion)}` : ""}
              </p>
            )}
          </div>
        )}
        {tabla && (
          <details className="nn-tabla-plegable">
            <summary>La utilidad del mes según el presupuesto y el {tabla.eje === "costo" ? "costo por conversación" : "ROAS"}</summary>
            <div className="nn-tabla-caja" tabIndex={0} role="region" aria-label="Tabla de utilidad (se desliza)">
              <table className="nn-tabla">
                <caption className="sr-only">Utilidad mensual por presupuesto (columnas) y {tabla.eje === "costo" ? "costo por conversación" : "ROAS"} (filas)</caption>
                <thead>
                  <tr>
                    <th scope="col">{tabla.eje === "costo" ? "Costo / conv." : "ROAS"}</th>
                    {tabla.columnas.map((c, i) => <th key={i} scope="col" data-actual={c.actual ? "si" : undefined}>{f.redondo(c.presupuesto)}{c.actual ? " (el de hoy)" : ""}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {tabla.filas.map((fila, i) => (
                    <tr key={i} data-actual={fila.actual ? "si" : undefined}>
                      <th scope="row">{tabla.eje === "costo" ? f.dinero(fila.valor) : f.veces(fila.valor)}</th>
                      {fila.celdas.map((u, j) => <td key={j} data-signo={u >= 0 ? "mas" : "menos"} data-actual={fila.actual && tabla.columnas[j].actual ? "si" : undefined}>{f.redondo(u)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">Verde, se gana; rojo, se pierde. La fila marcada es la más cercana al objetivo.</p>
          </details>
        )}
      </section>

      {/* ---- Simular ---- */}
      <section className="card nn-bloque" aria-labelledby={`${ids}-sim`} data-plegado={plegado("sim") || undefined}>
        <div className="nn-cabecera">
          <h3 id={`${ids}-sim`} className="crear-titulo">{plegar("sim", "Simular")}</h3>
          <div className="field nn-campo-corto">
            <label className="label" htmlFor={`${ids}-simm`}>Qué se simula</label>
            <select id={`${ids}-simm`} className="input" value={modoSim} onChange={(ev) => setSimModo(ev.target.value)}>
              {MODOS_SIMULADOR.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </div>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>{datos?.lectura ? "Prellenado con lo que hizo la cuenta en los últimos 30 días; cámbialo para probar." : "Escribe las métricas (las de su cuenta, o las de un cliente parecido)."}</p>
        <div className="nn-sim-entradas">
          {defSim.campos.map((c) => {
            const def = CAMPOS_SIMULADOR[c];
            const id = `${ids}-s-${c}`;
            const editado = simTextos[modoSim]?.[c] !== undefined;
            return (
              <div key={c} className="field">
                <label className="label" htmlFor={id}>{enSuPais(def.nombre)}{def.unidad === "%" ? " (%)" : def.unidad === "dinero" ? ` (${moneda})` : ""}</label>
                <input id={id} className="input" type="text" inputMode="decimal" autoComplete="off" value={textoSim(c)}
                  onChange={(ev) => setSimTextos((s) => ({ ...s, [modoSim]: { ...(s[modoSim] ?? {}), [c]: ev.target.value } }))} />
                {!editado && prellenado.origen[c] === "meta" && <Origen origen="meta" />}
                {!editado && prellenado.origen[c] === "negocio" && <span className="nn-origen" data-origen="agencia">De los números de arriba</span>}
              </div>
            );
          })}
        </div>
        {simTextos[modoSim] && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSimTextos((s) => ({ ...s, [modoSim]: undefined }))}>
            <Icon name="undo" size={14} /> Volver a lo de la cuenta
          </button>
        )}
        <div className="nn-tabla-caja" tabIndex={0} role="region" aria-label="Escenarios del simulador">
          <table className="nn-tabla nn-tabla-sim">
            <caption className="sr-only">Resultados de los tres escenarios</caption>
            <thead>
              <tr><th scope="col">Resultado</th>{filasSim.map((x) => <th key={x.id} scope="col">{x.nombre}</th>)}</tr>
            </thead>
            <tbody>
              {filasSim[1].filas.map((fila, i) => (
                <tr key={fila.id} data-principal={fila.id === defSim.principal ? "si" : undefined}>
                  <th scope="row">{fila.nombre}</th>
                  {filasSim.map((x) => {
                    const v = x.filas[i].valor;
                    return <td key={x.id}>{fila.unidad === "dinero" ? f.dinero(v) : fila.unidad === "veces" ? f.veces(v) : f.entero(v)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Conservador: {filasSim[0].como}. Optimista: {filasSim[2].como}.</p>
      </section>
    </div>
  );
}

/**
 * Los DOS CANALES (WhatsApp y web a la vez): cada canal con su ticket, su meta, su % a invertir y su presupuesto (los
 * del canal principal son los de «Los números»; los del segundo, aquí), cuánto lleva cada uno de la pauta y de los
 * costos fijos, y el número mágico de cada uno. Se guarda con «Guardar los números».
 */
function DosCanales({ ids, form, negocio, puede, quien, moneda, f, opciones, setForm, datos }) {
  const principal = form.destino === "web" ? "web" : "whatsapp";
  const segundo = principal === "web" ? "whatsapp" : "web";
  const reparto = useMemo(() => (form.dosCanales ? repartoDeCanales(negocio, opciones) : []), [form.dosCanales, negocio, opciones]);
  const magicos = useMemo(() => (form.dosCanales
    ? Object.fromEntries(CANALES.map((c) => [c, numeroMagicoDelCliente(negocio, { ...opciones, destino: c, objetivoCampana: c === "web" ? "ventas" : "mensajes", moneda })]))
    : {}), [form.dosCanales, negocio, opciones, moneda]);
  const setCanal = (c, id, texto) => setForm((x) => ({
    ...x, canales: { ...x.canales, [c]: { ...x.canales[c], campos: { ...x.canales[c].campos, [id]: { texto, origen: quien, nota: "" } } } },
  }));
  const heredado = (id) => (["ticket", "invertir", "tasaCierre"].includes(id) ? form.campos[id]?.texto || "" : "");
  const pctW = reparto.find((r) => r.canal === "whatsapp")?.pct;
  return (
    <section className="card" aria-labelledby={`${ids}-canales`}>
      <h3 id={`${ids}-canales`} className="crear-titulo">Por dónde vende</h3>
      <Opciones legend="Canales de venta" nombre={`${ids}-dos`} deshabilitado={!puede}
        opciones={[{ id: "uno", nombre: `Sólo por ${principal === "web" ? "la web" : "WhatsApp"}` }, { id: "dos", nombre: "Por WhatsApp y por la web" }]}
        valor={form.dosCanales ? "dos" : "uno"} onCambiar={(v) => setForm((x) => ({ ...x, dosCanales: v === "dos" }))}
        ayuda={form.dosCanales
          ? `Cada canal con sus números, su ciclo de campañas y su número mágico; los costos fijos se reparten entre los dos. «Dónde cierra la venta» (${NOMBRE_CANAL[principal]}) es el principal: sus números son los de abajo.`
          : "Si el negocio vende por WhatsApp y también en su web, escoge los dos: cada canal se mide con su número."} />
      {form.dosCanales && (
        <>
          <p className="label" style={{ marginBottom: 0 }}>Los números de {segundo === "web" ? "la web" : "WhatsApp"}</p>
          <p className="hint" style={{ marginTop: 0 }}>Lo que quede vacío toma el del canal principal (salvo la meta y el presupuesto, que son de cada canal).</p>
          <div className="nn-campos">
            {CAMPOS_POR_CANAL[segundo].map((id) => {
              const c = CAMPOS_NEGOCIO.find((x) => x.id === id);
              const v = form.canales[segundo].campos[id];
              const idc = `${ids}-c2-${id}`;
              return (
                <div key={id} className="nn-campo">
                  <label className="label" htmlFor={idc}>{c.nombre} · {NOMBRE_CANAL[segundo]}</label>
                  <div className="nn-entrada">
                    {c.unidad === "dinero" && <span className="nn-unidad" aria-hidden="true">{moneda}</span>}
                    <input id={idc} className="input" type="text" inputMode="decimal" autoComplete="off" value={v.texto} readOnly={!puede}
                      placeholder={heredado(id)} aria-describedby={`${idc}-o`} onChange={(ev) => setCanal(segundo, id, ev.target.value)} />
                    {c.unidad === "%" && <span className="nn-unidad" aria-hidden="true">%</span>}
                  </div>
                  <div id={`${idc}-o`} className="nn-campo-pie">
                    {v.texto.trim() ? <Origen origen={v.origen ?? quien} /> : heredado(id) ? <span className="hint">El del canal principal</span> : null}
                  </div>
                </div>
              );
            })}
            <div className="nn-campo">
              <label className="label" htmlFor={`${ids}-rf`}>Costos fijos que carga WhatsApp</label>
              <div className="nn-entrada">
                <input id={`${ids}-rf`} className="input" type="text" inputMode="decimal" autoComplete="off" value={form.repartoFijos.texto} readOnly={!puede}
                  placeholder={pctW != null ? aTexto(pctW) : ""} aria-describedby={`${ids}-rf-o`}
                  onChange={(ev) => setForm((x) => ({ ...x, repartoFijos: { texto: ev.target.value, origen: quien, nota: "" } }))} />
                <span className="nn-unidad" aria-hidden="true">%</span>
              </div>
              <p id={`${ids}-rf-o`} className="hint" style={{ margin: 0 }}>Vacío: lo mismo que su parte de la pauta. La web carga el resto.</p>
            </div>
          </div>
          <div className="nn-tabla-caja nn-canales-tabla">
            <table className="nn-tabla">
              <caption className="sr-only">Cada canal: su pauta, sus costos fijos y su número mágico</caption>
              <thead><tr><th scope="col">Canal</th><th scope="col">Pauta del mes</th><th scope="col">De la pauta</th><th scope="col">Costos fijos</th><th scope="col">Número mágico</th></tr></thead>
              <tbody>
                {reparto.map((r) => {
                  const m = magicos[r.canal];
                  return (
                    <tr key={r.canal}>
                      <th scope="row">{r.nombre}{r.canal === principal ? " (principal)" : ""}</th>
                      <td>{r.presupuesto ? f.dinero(r.presupuesto) : "—"}{r.de === "meta-ventas" ? <span className="hint"> · lo que pide su meta</span> : null}</td>
                      <td>{f.pct(r.pct)}</td>
                      <td>{f.dinero(r.fijos)}{datos?.negocio?.fijos || form.campos.fijos?.texto ? <span className="hint"> · {f.pct(r.pctFijos)}</span> : null}</td>
                      <td>
                        {m?.valor ? <>{f.dinero(m.valor)} por {m.resultado}{m.roasEquilibrio && r.canal === "web" ? <span className="hint"> · ROAS de equilibrio {f.veces(m.roasEquilibrio)}</span> : null}</> : <span className="hint">{m?.falta?.[0]?.texto ?? "Faltan números"}</span>}
                        {m?.alarma && <span className="nn-alarma-chica"> · pierde dinero con esa meta</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
