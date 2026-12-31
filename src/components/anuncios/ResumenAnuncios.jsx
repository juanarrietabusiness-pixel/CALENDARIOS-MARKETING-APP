import { useEffect, useState } from "react";
import Icon from "../Icon";
import { resumenAgencia } from "../../lib/anunciosApi";
import { formatoMoneda } from "../../lib/anuncios";
import { navegar, construirRuta, slugsDeClientes } from "../../lib/rutas";
import { ponerCuentaActiva } from "../../lib/cuentaActiva";
import { conNombreDeCuenta } from "../../lib/cuentasAnuncios";
import "./ResumenAnuncios.css";

// ============================================================
// «Anuncios» de la agencia: el resumen de todos los clientes (lo que abre la barra lateral)
//
// Cada cliente con cuenta publicitaria (o con números del negocio): su número mágico, lo gastado en 7 días y lo grave
// del último repaso diario (el cron de la revisión 3Q), lo peor arriba. Es SÓLO lo guardado en D1
// (`resumenDeLaAgencia`, worker/lib/revision3q.js): leer Meta de todos serían cientos de llamadas. Cada fila lleva a la
// pestaña Anuncios del cliente, donde se trabaja.
// ============================================================

const ESTADOS = Object.freeze({
  mal: { texto: "Algo grave", icono: "alert" },
  error: { texto: "No se pudo leer", icono: "alert" },
  revisar: { texto: "Toca revisar", icono: "clock" },
  bien: { texto: "Sin nada grave", icono: "check" },
  "sin-cuenta": { texto: "Sin cuenta", icono: "info" },
});

const fecha = (iso) => {
  if (!iso) return "";
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es", { day: "numeric", month: "short" });
};

export default function ResumenAnuncios({ clients = [], pulso = 0 }) {
  const [datos, setDatos] = useState(null);
  const [fallo, setFallo] = useState("");

  useEffect(() => {
    let vivo = true;
    resumenAgencia()
      .then((r) => { if (vivo) { setDatos(r); setFallo(""); } })
      .catch((e) => { if (vivo) setFallo(e.message); });
    return () => { vivo = false; };
  }, [pulso]);

  const slugs = slugsDeClientes(clients);
  // Un cliente con varias cuentas publicitarias (0111) sale una vez por cuenta, y su botón abre ESA.
  const ir = (c) => {
    if (c.cuentaId) ponerCuentaActiva(c.clientId, c.cuentaId);
    navegar(construirRuta({ cliente: slugs.get(c.clientId) ?? c.clientId, pestana: "anuncios" }));
  };

  if (fallo) return <p role="alert" className="notice notice-error">{fallo}</p>;
  if (!datos) return <p role="status" className="hint">Cargando…</p>;
  const lista = datos.clientes ?? [];
  if (!lista.length) {
    return (
      <p className="hint">
        Ningún cliente tiene cuenta publicitaria ni números del negocio todavía. Asigna las cuentas en «Cuentas y campañas».
      </p>
    );
  }
  const clientesCon = (estado) => new Set(lista.filter((c) => c.estado === estado).map((c) => c.clientId)).size;
  const graves = clientesCon("mal");
  const porRevisar = clientesCon("revisar");

  return (
    <section className="resumen-anuncios" aria-labelledby="resumen-anuncios-t">
      <h2 id="resumen-anuncios-t" className="sr-only">Los anuncios de cada cliente</h2>
      <p className="hint resumen-anuncios-frase" role="status">
        {graves ? `${graves} ${graves === 1 ? "cliente tiene" : "clientes tienen"} algo grave` : "Ningún cliente tiene nada grave"}
        {porRevisar ? ` · ${porRevisar} sin revisar hace ${datos.cada} días o más` : ""}. Lo de cada uno, del repaso diario de sus campañas.
      </p>
      <ul className="resumen-anuncios-lista">
        {lista.map((c) => {
          const e = ESTADOS[c.estado] ?? ESTADOS.bien;
          const moneda = c.cuenta?.moneda ?? "USD";
          return (
            <li key={`${c.clientId}|${c.cuentaId ?? ""}`} className="card resumen-anuncios-fila" data-estado={c.estado}>
              <div className="resumen-anuncios-cabeza">
                <h3 className="resumen-anuncios-nombre">{conNombreDeCuenta(c.nombre, c)}</h3>
                <span className="resumen-anuncios-estado" data-estado={c.estado}><Icon name={e.icono} size={14} /> {e.texto}</span>
              </div>
              <dl className="resumen-anuncios-cifras">
                <div>
                  <dt>Número mágico</dt>
                  <dd>{c.numero ? `${formatoMoneda(c.numero.valor, moneda)}${c.numero.metrica ? ` ${c.numero.metrica}` : ""}` : "Faltan los números"}</dd>
                </div>
                <div><dt>Gasto 7 días</dt><dd>{c.gasto7 != null ? formatoMoneda(c.gasto7, moneda) : "—"}</dd></div>
                <div>
                  <dt>Revisado</dt>
                  <dd>{c.revisadaAt ? (c.diasSinRevisar === 0 ? "Hoy" : `Hace ${c.diasSinRevisar} ${c.diasSinRevisar === 1 ? "día" : "días"}`) : "Nunca"}</dd>
                </div>
              </dl>
              {c.repaso.error && <p className="hint resumen-anuncios-error">El repaso del {fecha(c.repaso.fecha)} no pudo leer Meta: {c.repaso.error}</p>}
              {c.repaso.textos.length > 0 && (
                <ul className="resumen-anuncios-graves" aria-label={`Lo grave de ${conNombreDeCuenta(c.nombre, c)}`}>
                  {c.repaso.textos.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              )}
              {c.repaso.graves > 0 && !c.repaso.textos.length && (
                <p className="hint">{c.repaso.graves} {c.repaso.graves === 1 ? "aviso grave" : "avisos graves"} en el repaso del {fecha(c.repaso.fecha)}: el detalle, en su revisión.</p>
              )}
              {!c.cuenta && <p className="hint">Tiene números del negocio pero no cuenta publicitaria asignada.</p>}
              <button type="button" className="btn btn-secondary btn-sm resumen-anuncios-ir" onClick={() => ir(c)}>
                Abrir sus anuncios <Icon name="chevronRight" size={14} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
