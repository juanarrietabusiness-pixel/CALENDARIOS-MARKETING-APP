import "./Consejos3Q.css";
import { useId, useState } from "react";
import Icon from "../Icon";
import RecorridoWeb from "./RecorridoWeb";
import { useDialogA11y } from "../../hooks/useDialogA11y";
import { TIPOS_DESTINO, arreglosDelDestino } from "../../lib/revisarDestino";
import { rutaDe, enlaceEventos } from "../../lib/consejos3q";

// ============================================================
// «REVISAR LA PÁGINA» / «REVISAR EL WHATSAPP»: antes de culpar al anuncio
//
// Cuando hay clics y no llegan compras ni mensajes, el anuncio ya trajo a la gente: lo que falla suele estar después del
// clic. Este diálogo enseña la lista CORTA de arreglos del destino (src/lib/revisarDestino.js), del más urgente al menos,
// según la clase de destino (tienda web, formulario, WhatsApp, negocio con local o con cita), con lo que los datos ya
// señalan arriba: el paso del recorrido de la web donde se pierde gente, el píxel que calla o registra menos y si el
// cliente tiene su kit de WhatsApp.
//
// La aplicación NO ve la página ni el chat del cliente: lo marcado sale de las cifras de Meta y lo demás se repasa a
// mano. No guarda nada ni cambia nada en Meta.
// ============================================================

/** Las clases de destino entre las que se puede cambiar: las del mismo canal (la web o el WhatsApp). */
const DEL_CANAL = { web: ["tienda", "formulario"], whatsapp: ["whatsapp", "local"] };

/**
 * @param destino  { tipo, motivo, porque, recorrido } (`revisarAntes` o el paso «destino» de una alerta)
 * @param datos    { slug, cuenta, pixel (saludDelPixel), pixelId, kitWhatsApp }
 * @param nombre   de qué se habla (la campaña, el conjunto o el anuncio), para el título
 * @param onIr     (ruta) → navega dentro de la aplicación
 */
export default function RevisarDestino({ destino, datos = {}, nombre = "", onIr, onClose }) {
  const ids = useId();
  const ref = useDialogA11y(onClose);
  const [tipo, setTipo] = useState(TIPOS_DESTINO[destino?.tipo] ? destino.tipo : "whatsapp");
  const t = TIPOS_DESTINO[tipo];
  const opciones = DEL_CANAL[t.canal] ?? [tipo];
  const recorrido = t.canal === "web" ? destino?.recorrido ?? null : null;
  const sinMensajes = ["sin-resultados", "pocos-mensajes"].includes(destino?.motivo);
  const lista = arreglosDelDestino({ tipo, recorrido, pixel: t.canal === "web" ? datos.pixel : null, kitWhatsApp: datos.kitWhatsApp ?? null, sinMensajes });
  const irA = (a) => { onClose(); onIr?.(rutaDe(a, { slug: datos.slug })); };
  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="dialog rdest" role="dialog" aria-modal="true" aria-labelledby={`${ids}-t`} aria-describedby={`${ids}-d`}>
        <div className="rdest-cabeza">
          <h2 id={`${ids}-t`}>{t.titulo}</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        <div id={`${ids}-d`}>
          {nombre && <p className="hint">«{nombre}»</p>}
          <p>{destino?.porque || "El anuncio trae a la gente; lo que pasa después del clic decide si compran o escriben. Repasa esto antes de hacer anuncios nuevos."}</p>
        </div>
        {opciones.length > 1 && (
          <div className="segmented" role="group" aria-label="Qué clase de destino es">
            {opciones.map((o) => (
              <button key={o} type="button" className={`segmented-btn ${tipo === o ? "active" : ""}`} aria-pressed={tipo === o} onClick={() => setTipo(o)}>{TIPOS_DESTINO[o].nombre}</button>
            ))}
          </div>
        )}
        {/* Sin la lista de arreglos por corte: aquí debajo va la lista completa, con cada corte ya marcado. */}
        {recorrido && <RecorridoWeb recorrido={recorrido} conFrase={recorrido.frase !== destino?.porque} conArreglos={false} />}
        <ol className="rdest-lista" aria-label="Qué arreglar, de lo más urgente a lo menos">
          {lista.map((x) => (
            <li key={x.id}>
              <strong>{x.titulo}</strong>
              <span className="rdest-detalle">{x.detalle}</span>
              {x.senal && (
                <span className="rdest-senal" data-estado={x.estado}>
                  <Icon name={x.estado === "listo" ? "check" : "alert"} size={14} /> <span>{x.senal}</span>
                </span>
              )}
              {x.ir === "whatsapp" && datos.slug && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => irA("whatsapp")}>
                  <Icon name="messageCircle" size={14} /> Abrir Marca → WhatsApp
                </button>
              )}
              {x.ir === "eventos" && (
                <a className="btn btn-ghost btn-sm" href={enlaceEventos(datos.pixelId, datos.cuenta)} target="_blank" rel="noopener noreferrer">
                  <Icon name="external" size={14} /> Abrir el Administrador de eventos<span className="sr-only"> (se abre en otra pestaña)</span>
                </a>
              )}
            </li>
          ))}
        </ol>
        <p className="hint">La aplicación no ve la página ni el chat: lo marcado sale de las cifras de Meta; lo demás se repasa a mano.</p>
        <div className="rdest-pie">
          <button type="button" className="btn btn-primary" onClick={onClose}>Listo</button>
        </div>
      </div>
    </div>
  );
}
