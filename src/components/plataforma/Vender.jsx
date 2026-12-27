import { useCallback, useEffect, useId, useState } from "react";
import Icon from "../Icon";
import { Interruptor } from "../Interruptor";
import { preguntar } from "../../lib/preguntar";
import { PERIODOS, PROVEEDORES_CORREO, diaEnPalabras, pagaHastaTras, precioDelPlan, resumenDelPlan } from "../../lib/planes";
import { fechaEnZona } from "../../lib/agenda";
import {
  asignarPlan, borrarPlan, cargarConsumo, cargarSuscripcion, cargarVenta, guardarPlan, guardarVenta, nombreDeEspacio, probarCorreo, registrarPago,
} from "../../lib/plataformaApi";

const PLAN_NUEVO = { nombre: "", descripcion: "", precio: "", moneda: "USD", periodo: "mes", modo: "negocio", marcas: 1, personas: 2, publicaciones: 0, almacenMb: 5000, credito: 10, enlacePago: "", visible: false, orden: 0 };

function Aviso({ aviso }) {
  return (
    <>
      <div role="status" aria-live="polite">{aviso?.ok && <p className="notice notice-ok">{aviso.texto}</p>}</div>
      {aviso && !aviso.ok && <p role="alert" className="notice notice-error">{aviso.texto}</p>}
    </>
  );
}

/** Un campo de formulario con su etiqueta y, si hace falta, una pista. */
function Campo({ etiqueta, pista = "", valor, onCambio, ...input }) {
  const id = useId();
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{etiqueta}</label>
      <input id={id} className="input" value={valor} onChange={(e) => onCambio(e.target.value)} aria-describedby={pista ? `${id}-p` : undefined} {...input} />
      {pista && <p id={`${id}-p`} className="hint">{pista}</p>}
    </div>
  );
}

function FormularioPlan({ inicial, onGuardar, onCancelar, ocupado }) {
  const ids = useId();
  const [p, setP] = useState(inicial);
  const con = (k) => ({ valor: p[k], onCambio: (v) => setP({ ...p, [k]: v }) });
  return (
    <form className="plataforma-form" onSubmit={(e) => { e.preventDefault(); onGuardar(p); }}>
      <Campo etiqueta="Nombre del plan" {...con("nombre")} required maxLength={60} placeholder="Emprendedor" />
      <Campo etiqueta="Precio" {...con("precio")} inputMode="decimal" placeholder="0" pista="0 = gratis, sin fecha de pago." />
      <Campo etiqueta="Moneda" {...con("moneda")} maxLength={3} autoCapitalize="characters" />
      <div className="field">
        <label className="label" htmlFor={`${ids}-per`}>Se cobra</label>
        <select id={`${ids}-per`} className="input" value={p.periodo} onChange={(e) => setP({ ...p, periodo: e.target.value })}>
          {Object.entries(PERIODOS).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${ids}-modo`}>Para quién es</label>
        <select id={`${ids}-modo`} className="input" value={p.modo} onChange={(e) => setP({ ...p, modo: e.target.value })}>
          <option value="negocio">Un negocio: su marca y lo esencial</option>
          <option value="completo">Una agencia: varios clientes, completa</option>
        </select>
      </div>
      <Campo etiqueta="Marcas" {...con("marcas")} inputMode="numeric" pista="0 = sin límite." />
      <Campo etiqueta="Personas" {...con("personas")} inputMode="numeric" pista="0 = sin límite." />
      <Campo etiqueta="Publicaciones programadas al mes" {...con("publicaciones")} inputMode="numeric" pista="0 = sin límite." />
      <Campo etiqueta="Créditos de IA al mes (US$)" {...con("credito")} inputMode="decimal" />
      <Campo etiqueta="Espacio para archivos (MB)" {...con("almacenMb")} inputMode="numeric" />
      <Campo etiqueta="Enlace de pago" {...con("enlacePago")} type="url" placeholder="https://" pista="El de tu servicio de cobro, si tienes. La empresa ve un botón «Pagar»." />
      <Campo etiqueta="Qué incluye, en una frase" {...con("descripcion")} maxLength={300} />
      <label className="plataforma-check">
        <input type="checkbox" checked={p.visible} onChange={(e) => setP({ ...p, visible: e.target.checked })} />
        <span>Se ofrece en la página de registro</span>
      </label>
      <div className="plataforma-acciones">
        <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar plan"}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

/** Los planes, cómo se cobra, el registro abierto y el correo (0098). Todo nace apagado y se cambia aquí. */
export function PlanesYCobro({ onPlanes }) {
  const ids = useId();
  const [v, setV] = useState(null);
  const [a, setA] = useState(null);
  const [editando, setEditando] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const tomar = useCallback((x) => { setV(x); setA(x.ajustes); onPlanes(x.planes); }, [onPlanes]);
  useEffect(() => { cargarVenta().then(tomar, (e) => setAviso({ texto: e.message || "No se pudo leer." })); }, [tomar]);

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try { const r = await accion(); if (r?.planes) tomar(r); setAviso({ ok: true, texto: typeof ok === "function" ? ok(r) : ok }); return true; } catch (e) { setAviso({ texto: e.message || "No se pudo guardar." }); return false; } finally { setOcupado(false); }
  };
  const quitar = async (p) => {
    if (await preguntar(`¿Quitar el plan ${p.nombre}?`, { si: "Quitar", peligro: true })) hacer(() => borrarPlan(p.id), "Plan quitado.");
  };
  if (!v || !a) return <section className="card plataforma-seccion">{aviso ? <Aviso aviso={aviso} /> : <p role="status" className="hint">Cargando los planes…</p>}</section>;

  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>Planes y cobro</h2>
      <p className="hint">Los precios y los límites los pones tú y los cambias cuando quieras: a quien ya tiene un plan le cambian con él.</p>
      {v.planes.length === 0 ? <p className="hint">Todavía no hay planes. Mientras tanto, nadie tiene límites ni fecha de pago.</p> : (
        <ul className="plataforma-espacios">
          {v.planes.map((p) => (
            <li key={p.id} className="plataforma-fila">
              <div style={{ minWidth: 0 }}>
                <p className="plataforma-nombre">{p.nombre} · {precioDelPlan(p)}</p>
                <p className="hint">{resumenDelPlan(p)} · {p.empresas === 1 ? "1 empresa" : `${p.empresas} empresas`}{p.visible ? " · se ofrece en el registro" : ""}</p>
              </div>
              <div className="plataforma-acciones">
                <button type="button" className="btn btn-secondary btn-sm" aria-label={`Cambiar ${p.nombre}`} onClick={() => setEditando(p)}>Cambiar</button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Quitar ${p.nombre}`} disabled={ocupado} onClick={() => quitar(p)}>Quitar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editando
        ? <FormularioPlan key={editando.id ?? "nuevo"} inicial={editando} ocupado={ocupado} onCancelar={() => setEditando(null)}
            onGuardar={async (p) => { if (await hacer(() => guardarPlan(p), "Plan guardado.")) setEditando(null); }} />
        : <button type="button" className="btn btn-primary btn-sm" style={{ justifySelf: "start" }} onClick={() => setEditando(PLAN_NUEVO)}><Icon name="plus" size={16} /> Nuevo plan</button>}

      <details>
      <summary className="plataforma-resumen">Cómo te pagan, el registro y el correo</summary>
      <form className="plataforma-seccion" onSubmit={(e) => { e.preventDefault(); hacer(() => guardarVenta(a), "Guardado."); }}>
        <div className="field">
          <label className="label" htmlFor={`${ids}-c`}>Cómo te pagan</label>
          <textarea id={`${ids}-c`} className="input" rows={3} maxLength={1000} value={a.cobroTexto} aria-describedby={`${ids}-cp`}
            placeholder="Transferencia a… o Yappy al… Manda el comprobante por WhatsApp." onChange={(e) => setA({ ...a, cobroTexto: e.target.value })} />
          <p id={`${ids}-cp`} className="hint">Lo ve cada empresa en Ajustes → Tu plan. Cuando te paguen, lo apuntas en su fila y su fecha avanza sola.</p>
        </div>
        <div className="plataforma-form">
          <Campo etiqueta="Días de gracia al vencer" valor={a.diasGracia} inputMode="numeric" onCambio={(x) => setA({ ...a, diasGracia: x })} />
          <Campo etiqueta="Días de prueba al entrar" valor={a.diasPrueba} inputMode="numeric" onCambio={(x) => setA({ ...a, diasPrueba: x })} pista="Para los planes con precio." />
        </div>
        <Opcion titulo="Poner en pausa a quien no paga" pista="Pasada la gracia puede entrar y ver lo suyo, pero no crear ni publicar. Al apuntar su pago vuelve sola." encendido={a.suspenderAuto} onCambiar={(x) => setA({ ...a, suspenderAuto: x })} />
        <Opcion titulo="Registro abierto" pista={`Cualquiera crea su cuenta en ${window.location.origin}/registro. Necesita el correo: es lo que comprueba quién es.`} encendido={a.registroAbierto} onCambiar={(x) => setA({ ...a, registroAbierto: x })} />
        <div className="plataforma-form">
          <div className="field">
            <label className="label" htmlFor={`${ids}-s`}>Servicio de correo</label>
            <select id={`${ids}-s`} className="input" value={a.correoProveedor} onChange={(e) => setA({ ...a, correoProveedor: e.target.value })}>
              <option value="">Ninguno</option>
              {Object.entries(PROVEEDORES_CORREO).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          </div>
          <Campo etiqueta="Desde qué correo" valor={a.correoDe} onCambio={(x) => setA({ ...a, correoDe: x })} placeholder="Juancito Ads <hola@tudominio.com>" />
        </div>
        <p className="hint">
          {v.correoListo ? "El correo está listo: las cuentas se verifican y las contraseñas se recuperan solas."
            : v.llaveCorreo ? "La llave ya está puesta: escoge el servicio y escribe el remitente."
              : "Falta la llave del servicio: es un secreto del Worker en Cloudflare, con el nombre CORREO_API_KEY. Sin correo, las contraseñas se siguen recuperando con tu enlace."}
        </p>
        <div className="plataforma-acciones">
          <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado}>Guardar</button>
          {v.correoListo && <button type="button" className="btn btn-secondary btn-sm" disabled={ocupado} onClick={() => hacer(probarCorreo, (r) => `Prueba enviada a ${r.para}. Mira también en correo no deseado.`)}>Mandarme una prueba</button>}
        </div>
      </form>
      </details>
      <Aviso aviso={aviso} />
      {v.pagos.length > 0 && (
        <details>
          <summary className="plataforma-resumen">Últimos pagos ({v.pagos.length})</summary>
          <ul className="plataforma-lista">
            {v.pagos.map((p) => <li key={p.id}>{p.fecha.slice(0, 10)} · {p.empresa} · {p.monto} {p.moneda} · {p.plan}{p.metodo ? ` · ${p.metodo}` : ""}{p.referencia ? ` · ${p.referencia}` : ""} · hasta el {diaEnPalabras(p.hasta)}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

function Opcion({ titulo, pista, encendido, onCambiar }) {
  const ids = useId();
  return (
    <div className="plataforma-fila" style={{ flexWrap: "nowrap" }}>
      <div style={{ minWidth: 0 }}>
        <label id={`${ids}-t`} htmlFor={`${ids}-i`}>{titulo}</label>
        <p id={`${ids}-p`} className="hint" style={{ overflowWrap: "anywhere" }}>{pista}</p>
      </div>
      <Interruptor id={`${ids}-i`} encendido={encendido} onCambiar={onCambiar} etiquetadoPor={`${ids}-t`} descritoPor={`${ids}-p`} />
    </div>
  );
}

const ESTADOS = { "sin-fecha": "sin fecha de pago", "al-dia": "al día", "por-vencer": "vence pronto", vencida: "vencida", mora: "sin pagar" };

/** El plan de UNA empresa: ponérselo, hasta cuándo tiene pagado y apuntar lo que paga. */
export function PlanDeEmpresa({ espacio, planes, onCambio }) {
  const ids = useId();
  const [s, setS] = useState(null);
  const [planId, setPlanId] = useState("");
  const [hasta, setHasta] = useState("");
  const [pago, setPago] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const tomar = (x) => { setS(x); setPlanId(x.planId ?? ""); setHasta(x.pagaHasta ?? ""); };
  useEffect(() => {
    let vivo = true;
    cargarSuscripcion(espacio.id).then((x) => vivo && tomar(x), (e) => vivo && setAviso({ texto: e.message || "No se pudo leer." }));
    return () => { vivo = false; };
  }, [espacio.id]);

  const hacer = async (accion, ok) => {
    setOcupado(true);
    setAviso(null);
    try { const x = await accion(); tomar(x); setPago(null); setAviso({ ok: true, texto: ok(x) }); onCambio(); } catch (e) { setAviso({ texto: e.message || "No se pudo guardar." }); }
    setOcupado(false);
  };
  if (!s) return <div className="plataforma-redes">{aviso ? <Aviso aviso={aviso} /> : <p role="status" className="hint">Leyendo su plan…</p>}</div>;
  const nuevaFecha = s.plan && pago ? pagaHastaTras({ pagaHasta: s.pagaHasta, hoy: fechaEnZona(), periodo: s.plan.periodo, veces: Number(pago.veces) || 1 }) : "";
  return (
    <div className="plataforma-redes" role="group" aria-labelledby={`${ids}-t`}>
      <h3 className="label" id={`${ids}-t`}>Plan y pagos · {ESTADOS[s.estado]}</h3>
      <p className="hint">Usa {s.uso.marcas}{s.limites.marcas ? ` de ${s.limites.marcas}` : ""} marcas · {s.uso.personas}{s.limites.personas ? ` de ${s.limites.personas}` : ""} personas · {s.uso.publicaciones}{s.limites.publicaciones ? ` de ${s.limites.publicaciones}` : ""} publicaciones programadas este mes.</p>
      {planes.length === 0 ? <p className="hint">Crea antes un plan, arriba, en «Planes y cobro».</p> : (
        <form className="plataforma-form" style={{ width: "100%" }} onSubmit={(e) => { e.preventDefault(); hacer(() => asignarPlan(espacio.id, { planId: planId || null, pagaHasta: hasta || null }), () => "Guardado."); }}>
          <div className="field">
            <label className="label" htmlFor={`${ids}-p`}>Plan</label>
            <select id={`${ids}-p`} className="input" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">Sin plan: sin límites ni fecha</option>
              {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {precioDelPlan(p)}</option>)}
            </select>
          </div>
          <Campo etiqueta="Pagado hasta" type="date" valor={hasta} onCambio={setHasta} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={ocupado}>Guardar</button>
        </form>
      )}
      {s.plan && !pago && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setPago({ id: crypto.randomUUID(), monto: String(s.plan.precio), veces: "1", metodo: "", referencia: "" })}>
          <Icon name="check" size={16} /> Apuntar un pago
        </button>
      )}
      {pago && (
        <form className="plataforma-form" style={{ width: "100%" }} onSubmit={(e) => {
          e.preventDefault();
          hacer(async () => (await registrarPago(espacio.id, { ...pago, veces: Number(pago.veces) })).suscripcion, (x) => `Pago apuntado: ${nombreDeEspacio(espacio)} tiene pagado hasta el ${diaEnPalabras(x.pagaHasta)}.`);
        }}>
          <Campo etiqueta={s.plan.periodo === "ano" ? "Cuántos años paga" : "Cuántos meses paga"} valor={pago.veces} inputMode="numeric" pista={nuevaFecha ? `Queda pagado hasta el ${diaEnPalabras(nuevaFecha)}.` : ""}
            onCambio={(x) => setPago({ ...pago, veces: x, monto: Number(x) > 0 ? String(Math.round(s.plan.precio * Number(x) * 100) / 100) : pago.monto })} />
          <Campo etiqueta={`Monto (${s.plan.moneda})`} valor={pago.monto} inputMode="decimal" onCambio={(x) => setPago({ ...pago, monto: x })} />
          <Campo etiqueta="Cómo pagó (opcional)" valor={pago.metodo} maxLength={60} placeholder="Yappy, transferencia…" onCambio={(x) => setPago({ ...pago, metodo: x })} />
          <Campo etiqueta="Número o nota (opcional)" valor={pago.referencia} maxLength={120} onCambio={(x) => setPago({ ...pago, referencia: x })} />
          <div className="plataforma-acciones">
            <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado}>{ocupado ? "Apuntando…" : "Apuntar pago"}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPago(null)}>Cancelar</button>
          </div>
        </form>
      )}
      <Aviso aviso={aviso} />
      {s.pagos.length > 0 && <ul className="plataforma-lista">{s.pagos.map((p) => <li key={p.id}>{p.fecha.slice(0, 10)} · {p.monto} {p.moneda} · {p.plan} · hasta el {diaEnPalabras(p.hasta)}</li>)}</ul>}
    </div>
  );
}

const NOMBRE_PROVEEDOR = { anthropic: "Anthropic (Claude)", meta: "Meta IA", gemini: "Google", google: "Google", kie: "Kie.ai", elevenlabs: "ElevenLabs", fal: "fal.ai", higgsfield: "Higgsfield" };

/** Lo que se lleva gastado este mes en cada proveedor, entre todas, y el saldo de los que lo dicen. */
export function ConsumoYSaldos() {
  const ids = useId();
  const [c, setC] = useState(null);
  const [error, setError] = useState("");
  const leer = (otraVez) => cargarConsumo(otraVez).then((x) => { setC(x); setError(""); }, (e) => setError(e.message || "No se pudo leer."));
  useEffect(() => { leer(false); }, []);
  const total = (c?.proveedores ?? []).reduce((n, p) => n + p.usd, 0);
  return (
    <section aria-labelledby={`${ids}-t`} className="card plataforma-seccion">
      <h2 className="label" id={`${ids}-t`}>Lo que gastas en IA este mes{c ? ` · ${total.toFixed(2)} US$` : ""}</h2>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      {!c && !error && <p role="status" className="hint">Leyendo…</p>}
      {c && (
        <ul className="plataforma-lista">
          {c.proveedores.map((p) => <li key={p.id}>{NOMBRE_PROVEEDOR[p.id] ?? p.id}: {p.usd.toFixed(2)} US$ · {p.usos} usos · {p.empresas === 1 ? "1 empresa" : `${p.empresas} empresas`}{c.saldos?.[p.id] ? ` · ${c.saldos[p.id].texto}` : ""}{c.saldos?.[p.id]?.bajo ? <strong> Queda poco: recárgalo.</strong> : ""}</li>)}
          {["kie", "elevenlabs"].filter((id) => c.saldos?.[id] && !c.proveedores.some((p) => p.id === id)).map((id) => <li key={id}>{NOMBRE_PROVEEDOR[id]}: sin usar este mes · {c.saldos[id].texto}</li>)}
        </ul>
      )}
      <p className="hint">Sólo Kie y ElevenLabs dejan leer su saldo: si baja, te llega un aviso. De los demás te enteras cuando un pedido falla.</p>
      <button type="button" className="btn btn-secondary btn-sm" style={{ justifySelf: "start" }} onClick={() => leer(true)}><Icon name="refresh" size={16} /> Leer otra vez</button>
    </section>
  );
}
