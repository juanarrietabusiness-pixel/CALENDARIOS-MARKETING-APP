import "./CompararAnuncios.css";
import { useId, useMemo, useState } from "react";
import Icon from "../Icon";
import Semaforo from "./Semaforo";
import { formatoMoneda } from "../../lib/anuncios";
import { numeroCorto } from "../../lib/resultados";
import {
  filasParaComparar, filtrarFilas, ordenarFilas, opcionesDeFiltro, resumenDeComparacion, concentracionDeAnuncios, diaCorto, ORDENES, NOMBRE_FORMATO,
} from "../../lib/compararAnuncios";
import { porQueGano } from "../../lib/porQueGano";

const SIN_MENSAJES = {};

// ============================================================
// «Comparar anuncios» (Anuncios → Campañas, la otra vista del árbol): todos los anuncios encendidos en una tabla plana,
// uno por fila, para ver cuál rinde y en qué paso se le va la gente a cada uno.
//
// No pide nada: recibe el árbol que ArbolCampanas ya armó con la revisión 3Q. La lógica es src/lib/compararAnuncios.js;
// «Qué hacer» es el veredicto 3Q del anuncio dicho en una palabra, y abrir una fila abre su mismo panel 3Q.
//
// La fila entera se puede tocar, pero el control de verdad es el botón del nombre (teclado y lector de pantalla): el
// clic en la fila es sólo una comodidad para el ratón y el dedo. En el teléfono cada fila es una tarjeta.
// ============================================================

const coma = (n) => String(n).replace(".", ",");
const ICONO_FORMATO = { video: "video", carrusel: "formatCarrusel", imagen: "image" };
/** Las columnas por las que se ordena tocando su cabecera. */
const ORDENABLES = { creada: "Creado", gasto: "Gasto", resultados: "Resultados", costo: "Costo por resultado" };

/** La cabecera de una columna que ordena: un botón de verdad y `aria-sort` en la celda. */
function CabeceraOrden({ id, orden, onOrden }) {
  const activa = orden.por === id;
  return (
    <th scope="col" aria-sort={activa ? (orden.sentido === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className="cmp-ordenar" onClick={() => onOrden(id)} data-activa={activa || undefined}>
        {ORDENABLES[id]}
        <Icon name={activa && orden.sentido === "asc" ? "arrowUp" : "arrowDown"} size={14} />
        <span className="sr-only">{activa ? (orden.sentido === "asc" ? (id === "creada" ? " (del más viejo al más nuevo; toca para invertir)" : " (de menor a mayor; toca para invertir)") : (id === "creada" ? " (del más nuevo al más viejo; toca para invertir)" : " (de mayor a menor; toca para invertir)")) : " (toca para ordenar)"}</span>
      </button>
    </th>
  );
}

/**
 * @param arbol     el árbol ya armado (con lo pausado desde aquí y la pieza de cada anuncio)
 * @param umbrales  los del Manual de campañas (vienen con la revisión)
 * @param mensajes  id de anuncio → su ángulo del estudio de mercado (viene con la revisión): qué duda responde
 * @param ventana   30, 14 o 7 días · `canal`: "" (todos), "whatsapp" o "web"
 * @param abierta   el id de la fila con el panel 3Q abierto · `onAbrir(id)`: abrirlo
 */
export default function CompararAnuncios({ arbol = [], mensajes = SIN_MENSAJES, umbrales = null, ventana = 30, canal = "", moneda = "USD", cliente = "", abierta = "", onAbrir = () => {} }) {
  const ids = useId();
  const [formato, setFormato] = useState("");
  const [etapa, setEtapa] = useState("");
  const [orden, setOrden] = useState({ por: "costo", sentido: ORDENES.costo.sentido });

  const todas = useMemo(() => filasParaComparar(arbol, { ventana, canal, umbrales }), [arbol, ventana, canal, umbrales]);
  const opciones = useMemo(() => opcionesDeFiltro(todas), [todas]);
  // Un filtro que ya no existe (cambió la ventana o el canal) no deja la tabla vacía sin explicación.
  const formatoVale = opciones.formatos.some((o) => o.id === formato) ? formato : "";
  const etapaVale = opciones.etapas.some((o) => o.id === etapa) ? etapa : "";
  const filas = useMemo(
    () => ordenarFilas(filtrarFilas(todas, { formato: formatoVale, etapa: etapaVale }), orden.por, orden.sentido),
    [todas, formatoVale, etapaVale, orden],
  );
  const resumen = useMemo(() => resumenDeComparacion(todas), [todas]);
  const concentracion = useMemo(() => concentracionDeAnuncios(todas), [todas]);
  const d = (n) => formatoMoneda(n, moneda);
  const ganadores = useMemo(() => porQueGano(todas, { mensajes, dinero: (n) => formatoMoneda(n, moneda) }), [todas, mensajes, moneda]);

  // La misma columna otra vez invierte el orden; otra columna empieza por su sentido de siempre.
  const ordenarPor = (id) => setOrden((o) => (o.por === id ? { por: id, sentido: o.sentido === "asc" ? "desc" : "asc" } : { por: id, sentido: ORDENES[id].sentido }));

  if (!todas.length) {
    return (
      <section className="cmp" aria-label="Comparar anuncios">
        <p className="hint cmp-como">
          No hay anuncios encendidos con cifras para comparar{canal ? " en este canal" : ""}. Aquí sale cada anuncio activo en cuanto la revisión lo lee.
        </p>
      </section>
    );
  }

  return (
    <section className="cmp" aria-label="Comparar anuncios">
      <p className="cmp-resumen">{resumen}</p>
      {concentracion && <p className="cmp-concentracion" data-tono={concentracion.tono || undefined}>{concentracion.texto}</p>}
      {ganadores.length > 0 && (
        <section className="cmp-gano" aria-label="Por qué ganó el mejor anuncio">
          <h3>Por qué ganó el mejor</h3>
          {ganadores.map((g) => (
            <div key={g.nombreResultado}>
              <p>
                {g.titulo}
                {g.ganador && <> <button type="button" className="btn btn-ghost btn-sm" aria-haspopup="dialog" onClick={() => onAbrir(g.id)}>Ver el anuncio</button></>}
              </p>
              {g.ganador && (
                <ul>
                  {g.razones.map((r) => <li key={r}>{r}</li>)}
                  <li>
                    {g.duda
                      ? <><strong>La duda que responde:</strong> «{g.duda.duda}»{g.duda.respuesta && <>. Lo que contesta: {g.duda.respuesta}</>}</>
                      : g.sinDuda}
                  </li>
                  {g.aviso && <li className="hint">{g.aviso}</li>}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
      <p className="hint cmp-como">
        Cada fila es un anuncio encendido. «Dónde pierde» dice en qué paso se le va más gente que a los demás anuncios de la cuenta,
        y «Qué hacer» es lo mismo que dice su 3Q. Toca un anuncio para ver el porqué.
      </p>

      <div className="cmp-filtros">
        <div className="cmp-campo">
          <label className="label" htmlFor={`${ids}-formato`}>Formato</label>
          <select id={`${ids}-formato`} className="input" value={formatoVale} onChange={(e) => setFormato(e.target.value)}>
            <option value="">Todos los formatos</option>
            {opciones.formatos.map((o) => <option key={o.id} value={o.id}>{o.nombre} ({o.n})</option>)}
          </select>
        </div>
        <div className="cmp-campo">
          <label className="label" htmlFor={`${ids}-etapa`}>Etapa</label>
          <select id={`${ids}-etapa`} className="input" value={etapaVale} onChange={(e) => setEtapa(e.target.value)}>
            <option value="">Todas las etapas</option>
            {opciones.etapas.map((o) => <option key={o.id} value={o.id}>{o.nombre} ({o.n})</option>)}
          </select>
        </div>
        <div className="cmp-campo cmp-campo-orden">
          <label className="label" htmlFor={`${ids}-orden`}>Ordenar por</label>
          <select id={`${ids}-orden`} className="input" value={orden.por} onChange={(e) => setOrden({ por: e.target.value, sentido: ORDENES[e.target.value].sentido })}>
            {Object.entries(ORDENES).map(([id, o]) => <option key={id} value={id}>{o.nombre}</option>)}
          </select>
        </div>
      </div>
      <p className="hint cmp-cuantos" role="status">
        {filas.length === todas.length
          ? `${todas.length} ${todas.length === 1 ? "anuncio" : "anuncios"} · últimos ${ventana} días`
          : `Se ${filas.length === 1 ? "ve" : "ven"} ${filas.length} de ${todas.length} anuncios · últimos ${ventana} días`}
      </p>

      {filas.length === 0 ? <p className="hint">Ningún anuncio con ese filtro.</p> : (
        <div className="cmp-marco">
          <table className="cmp-tabla">
            <caption className="sr-only">
              Los anuncios encendidos{cliente ? ` de ${cliente}` : ""}, uno por fila: su costo por resultado, en qué paso pierde gente y qué hacer · últimos {ventana} días
            </caption>
            <thead>
              <tr>
                <th scope="col" className="cmp-col-nombre">Anuncio</th>
                <th scope="col">Etapa</th>
                <th scope="col">Formato</th>
                <CabeceraOrden id="creada" orden={orden} onOrden={ordenarPor} />
                <CabeceraOrden id="gasto" orden={orden} onOrden={ordenarPor} />
                <CabeceraOrden id="resultados" orden={orden} onOrden={ordenarPor} />
                <CabeceraOrden id="costo" orden={orden} onOrden={ordenarPor} />
                <th scope="col">Dónde pierde</th>
                <th scope="col">Qué hacer</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr
                  key={f.id}
                  aria-current={abierta === f.id ? "true" : undefined}
                  // Comodidad para el ratón y el dedo; el control es el botón del nombre.
                  onClick={(e) => { if (!e.target.closest("button, a")) onAbrir(f.id); }}
                >
                  <th scope="row" className="cmp-col-nombre">
                    <div className="cmp-nombre">
                      {f.miniatura ? <img className="arbol-mini" src={f.miniatura} alt="" loading="lazy" /> : <span className="cmp-sin-mini" aria-hidden="true" />}
                      <span className="cmp-nombre-texto">
                        <button type="button" className="cmp-abrir" aria-haspopup="dialog" onClick={() => onAbrir(f.id)}>{f.nombre}</button>
                        <span className="arbol-sub">{f.campana}{f.pieza?.angulo ? ` · ${f.pieza.angulo}` : ""}</span>
                        {(f.titulo || f.texto) && (
                          <span className="arbol-sub cmp-dice">
                            {f.titulo && f.titulo !== f.nombre && <strong>{f.titulo}</strong>}{f.titulo && f.titulo !== f.nombre && f.texto ? " · " : ""}{f.texto && `«${f.texto}»`}
                          </span>
                        )}
                      </span>
                    </div>
                  </th>
                  <td data-col="etapa" data-titulo="Etapa">{f.nombreEtapa || <span className="arbol-vacio">—</span>}</td>
                  <td data-col="formato" data-titulo="Formato">
                    <span className="cmp-formato"><Icon name={ICONO_FORMATO[f.formato] ?? "image"} size={14} /> {NOMBRE_FORMATO[f.formato] ?? f.formato}</span>
                  </td>
                  <td data-col="fechas" data-titulo="Creado">
                    {f.creada ? <span className="arbol-numero">{diaCorto(f.creada)}</span> : <span className="arbol-vacio">—</span>}
                    {f.actualizada && f.actualizada !== f.creada && <span className="arbol-sub">Cambió el {diaCorto(f.actualizada)}</span>}
                  </td>
                  <td data-col="gasto" data-titulo="Gasto"><span className="arbol-numero">{f.gasto != null ? d(f.gasto) : "—"}</span></td>
                  <td data-col="resultados" data-titulo="Resultados">
                    <span className="arbol-numero">{numeroCorto(f.resultados)}</span>
                    <span className="arbol-sub">{f.nombreResultado}</span>
                  </td>
                  <td data-col="costo" data-titulo="Costo por resultado">
                    <span className="cmp-caja-costo">
                      <span className="cmp-costo" data-tono={f.tono || undefined}>{f.costo != null ? d(f.costo) : f.gasto > 0 ? "Sin resultados" : "—"}</span>
                      {f.veces != null && <span className="arbol-sub">{coma(f.veces)} {f.veces === 1 ? "vez" : "veces"} el número mágico</span>}
                    </span>
                  </td>
                  <td data-col="pierde" data-titulo="Dónde pierde">
                    <span className="cmp-caja-pierde">
                      {f.pierdeTexto === "—"
                        ? <span className="arbol-vacio"><span aria-hidden="true">—</span><span className="sr-only">Sin dato</span></span>
                        : <span className="cmp-pierde" data-pierde={f.pierde} data-destino={f.noEsElAnuncio || undefined}>{f.pierdeTexto}</span>}
                      {f.pierdeDetalle && <span className="arbol-sub cmp-detalle">{f.pierdeDetalle}</span>}
                    </span>
                  </td>
                  <td data-col="hacer" data-titulo="Qué hacer">
                    <Semaforo s={{ texto: f.queHacerTexto, tono: f.queHacerTono }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint cmp-como">
        Lo que se pierde después del clic (en la página, en el chat o al comprar) no es culpa de la pieza: se arregla en el destino,
        no cambiando el anuncio. Con poco gasto todavía no se señala nada.
      </p>
    </section>
  );
}
