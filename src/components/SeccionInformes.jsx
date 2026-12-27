import { esteCliente } from "../lib/sesionActual";
import { preguntar } from "../lib/preguntar";
import { useCallback, useEffect, useId, useState } from "react";
import { REDES_INFORME, describirSeleccion } from "../lib/informeRedes";
import Icon from "./Icon";
import InformeVista from "./InformeVista";
import { useFirma } from "../hooks/useFirma";
import * as db from "../lib/db";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { fechaEnZona, sumarDias } from "../lib/agenda";

// ============================================================
// Resultados → Informes mensuales
//
// El del mes anterior sale solo el día 1. Aquí se genera a mano (o se
// regenera), se revisa ANTES de mandarlo, y se comparte con un enlace
// que el cliente abre sin cuenta y puede guardar como PDF.
// ============================================================

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (mes) => { const [a, m] = mes.split("-").map(Number); return `${MESES[m - 1]} ${a}`; };

/**
 * El mes en curso (para ver cómo va, p. ej. los anuncios a mitad de mes) y
 * los últimos seis cerrados, del más reciente al más viejo.
 */
function mesesCerrados() {
  const salida = [fechaEnZona().slice(0, 7)];
  let dia = `${fechaEnZona().slice(0, 7)}-01`;
  for (let i = 0; i < 6; i++) {
    dia = sumarDias(dia, -1);
    salida.push(dia.slice(0, 7));
    dia = `${dia.slice(0, 7)}-01`;
  }
  return salida;
}

function DialogoInforme({ informe, client, onClose }) {
  const ids = useId();
  const ref = useDialogA11y(onClose);
  const firma = useFirma();
  return (
    <div className="overlay">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} className="dialog dialogo-informe">
        <div className="dialogo-informe-cabecera no-imprimir">
          <h2 id={`${ids}-t`}>Informe de {nombreMes(informe.mes)}</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Icon name="download" size={16} /> Imprimir o guardar PDF
          </button>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar el informe"><Icon name="close" /></button>
        </div>
        {informe.contenido?.avisos?.map((a) => <p key={a} className="notice no-imprimir" role="status" style={{ margin: "var(--sp-3)" }}>{a}</p>)}
        <InformeVista informe={informe.contenido} cliente={client} firma={firma} />
      </div>
    </div>
  );
}

export default function SeccionInformes({ client, pulso = 0 }) {
  const ids = useId();
  const clientId = client?.dbId || client?.id;
  const meses = mesesCerrados();
  const [informes, setInformes] = useState([]);
  const [mes, setMes] = useState(meses[1]);
  const [trabajando, setTrabajando] = useState("");
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [abierto, setAbierto] = useState(null);
  // Qué redes entran: { conectadas, anuncios (tiene cuenta publicitaria), seleccion } del servidor, y lo escogido aquí.
  const [redes, setRedes] = useState(null);
  const [escogidas, setEscogidas] = useState([]);
  const [conAnuncios, setConAnuncios] = useState(true);
  const [recordar, setRecordar] = useState(true);

  const cargar = useCallback(() => {
    db.listarInformes(clientId).then(setInformes).catch((e) => setFallo(e.message));
  }, [clientId]);
  useEffect(() => { cargar(); }, [cargar, pulso]);
  useEffect(() => {
    db.redesDelInforme(clientId).then((r) => {
      setRedes(r);
      setEscogidas(r.seleccion?.redes ?? r.conectadas);
      setConAnuncios(r.seleccion?.anuncios !== false);
    }).catch(() => setRedes(null));
  }, [clientId]);
  const alternarRed = (red) => setEscogidas((xs) => (xs.includes(red) ? xs.filter((x) => x !== red) : [...xs, red]));

  const hacer = async (clave, accion, ok = "") => {
    setTrabajando(clave);
    setFallo("");
    setAviso("");
    try {
      const r = await accion();
      if (ok) setAviso(ok);
      cargar();
      return r;
    } catch (e) {
      setFallo(e.message);
      return null;
    } finally {
      setTrabajando("");
    }
  };

  const enlaceDe = (t) => `${window.location.origin}/informe?t=${t}`;
  const copiar = async (texto) => {
    try { await navigator.clipboard.writeText(texto); setAviso("Enlace copiado: pégalo en el correo o WhatsApp del cliente."); } catch { setAviso(texto); }
  };
  const existente = informes.find((i) => i.mes === mes);

  return (
    <section className="resultados-tarjeta" aria-labelledby={`${ids}-t`}>
      <h3 id={`${ids}-t`}>Informes mensuales</h3>
      <p className="hint">
        El del mes anterior se prepara solo el día 1. La IA escribe el análisis con las cifras del mes; revísalo y compártelo
        con el cliente, que lo abre sin cuenta y puede guardarlo en PDF.
      </p>

      <div className="informes-generar">
        <label htmlFor={`${ids}-m`} className="sr-only">Mes del informe</label>
        <select id={`${ids}-m`} className="input" value={mes} onChange={(e) => setMes(e.target.value)} disabled={!!trabajando}>
          {meses.map((m, i) => <option key={m} value={m}>{nombreMes(m)}{i === 0 ? " (en curso)" : ""}</option>)}
        </select>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!!trabajando || (redes && redes.conectadas.length > 0 && !escogidas.length)}
          onClick={async () => {
            if (existente && !await preguntar(`Ya hay un informe de ${nombreMes(mes)}. ¿Volver a escribirlo? El enlace del cliente se mantiene.`, { si: "Volver a escribirlo" })) return;
            const seleccion = redes ? { redes: escogidas, anuncios: conAnuncios, recordar } : null;
            void hacer("generar", () => db.generarInforme(clientId, mes, seleccion), "Informe listo.");
          }}
        >
          <Icon name="sparkles" size={16} /> {trabajando === "generar" ? "Escribiendo el informe…" : existente ? "Regenerar" : "Generar informe"}
        </button>
      </div>

      {redes && redes.conectadas.length > 0 && (
        <fieldset className="informes-redes">
          <legend className="label">Qué entra en el informe</legend>
          <div className="informes-redes-opciones">
            {REDES_INFORME.filter((r) => redes.conectadas.includes(r.id)).map((r) => (
              <button key={r.id} type="button" className="filter-chip" aria-pressed={escogidas.includes(r.id)} onClick={() => alternarRed(r.id)} disabled={!!trabajando}>
                {r.nombre}
              </button>
            ))}
            {redes.anuncios && (
              <button type="button" className="filter-chip" aria-pressed={conAnuncios} onClick={() => setConAnuncios((v) => !v)} disabled={!!trabajando}>Anuncios</button>
            )}
          </div>
          <label className="informes-recordar" htmlFor={`${ids}-rec`}>
            <input id={`${ids}-rec`} type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
            Recordar para {client?.name ?? esteCliente()} (también el informe automático del día 1)
          </label>
          {!escogidas.length && <p className="hint" role="alert">Escoge al menos una red.</p>}
          <p className="hint">Entra: {describirSeleccion({ redes: escogidas, anuncios: conAnuncios || !redes.anuncios }, redes.conectadas)}.</p>
        </fieldset>
      )}

      <div role="status" aria-live="polite">
        {trabajando === "generar" && <p className="hint">La IA está leyendo las cifras del mes. Tarda uno o dos minutos.</p>}
        {aviso && <p className="notice notice-ok">{aviso}</p>}
      </div>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}

      {informes.length > 0 && (
        <ul className="informes-lista" aria-label={`Informes de ${esteCliente()}`}>
          {informes.map((inf) => (
            <li key={inf.id}>
              <span className="informes-mes">{nombreMes(inf.mes)}</span>
              <span className="informes-estado" data-estado={inf.estado}>
                {inf.estado === "listo" ? (inf.compartido ? "Compartido" : "Listo") : inf.estado === "generando" ? "Escribiéndose…" : "Falló"}
              </span>
              {inf.estado === "error" && <span className="informes-error">{inf.error}</span>}
              <span className="informes-acciones">
                {inf.estado === "listo" && (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando}
                    onClick={async () => { const d = await hacer(`v-${inf.id}`, () => db.leerInforme(inf.id)); if (d) setAbierto(d); }}>
                    <Icon name="file" size={14} /> Ver
                  </button>
                )}
                {inf.estado === "listo" && (inf.compartido ? (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => copiar(enlaceDe(inf.testigo))}>
                      <Icon name="copy" size={14} /> Copiar enlace
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!trabajando}
                      onClick={() => hacer(`d-${inf.id}`, () => db.dejarDeCompartirInforme(inf.id), "El enlace dejó de funcionar.")}>
                      Dejar de compartir
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando}
                    onClick={async () => { const r = await hacer(`c-${inf.id}`, () => db.compartirInforme(inf.id)); if (r?.testigo) await copiar(enlaceDe(r.testigo)); }}>
                    <Icon name="link" size={14} /> Compartir con el cliente
                  </button>
                ))}
                <button type="button" className="btn-icon" aria-label={`Borrar el informe de ${nombreMes(inf.mes)}`} disabled={!!trabajando}
                  onClick={async () => { if (await preguntar(`¿Borrar el informe de ${nombreMes(inf.mes)}? Su enlace dejará de funcionar.`, { si: "Borrar", peligro: true })) void hacer(`b-${inf.id}`, () => db.borrarInforme(inf.id)); }}>
                  <Icon name="trash" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {abierto && <DialogoInforme informe={abierto} client={client} onClose={() => setAbierto(null)} />}
    </section>
  );
}
