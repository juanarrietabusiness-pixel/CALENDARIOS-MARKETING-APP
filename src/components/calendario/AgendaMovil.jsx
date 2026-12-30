import { useMemo, useState } from "react";
import Icon from "../Icon";
import { FORMATS } from "../../constants";
import { fmt12h } from "./formato";
import { resumenCola } from "../../lib/cola";
import { ordenarPorHora } from "../../lib/publicacion";
import { estadoDelChip, vistaDelChip, enPauta, ESTADOS_CHIP } from "../../lib/estadoChip";
import { PiezaMini, EtiquetaTipo } from "./PiezaMini";
import { loQueSigue, semanasDelMes } from "../../lib/loQueSigue";
import "./AgendaMovil.css";

// ============================================================
// El calendario del teléfono es una AGENDA (entrega 2 de docs/auditoria-movil-2026-12.md)
//
// Arriba, la semana en una fila (siete días, con un punto por publicación); debajo, las publicaciones del día elegido
// como tarjetas —miniatura, formato, estado en palabras— con UN botón: lo que sigue con esa pieza (lib/loQueSigue.js).
// La rejilla de siete columnas en 390 px dejaba días de 55 px y la primera publicación de la semana a 1,7 pantallas.
// Sólo lee: abrir, añadir y mover los hace el calendario con lo que ya tenía.
// ============================================================

const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const NOMBRES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const numero = (f) => Number(f.slice(8));
const delMes = (f, cal) => Number(f.slice(5, 7)) === cal.month + 1 && Number(f.slice(0, 4)) === cal.year;

export default function AgendaMovil({ cal, cola = [], hoy, fechas = null, onAbrir, onAnadir = null }) {
  const semanas = useMemo(() => semanasDelMes(cal.year, cal.month), [cal.year, cal.month]);
  const porFecha = useMemo(() => new Map((cal.days ?? []).map((d) => [d.date, d])), [cal.days]);
  // Se abre en hoy si es de este mes; si no, en el primer día con algo; si no, en el día 1.
  const inicial = () => {
    if (hoy && delMes(hoy, cal)) return hoy;
    return (cal.days ?? []).find((d) => d.posts?.length)?.date ?? semanas[0].find((f) => delMes(f, cal));
  };
  const [dia, setDia] = useState(inicial);
  const iSemana = Math.max(0, semanas.findIndex((s) => s.includes(dia)));
  const semana = semanas[iSemana];
  const irSemana = (n) => {
    const s = semanas[iSemana + n];
    if (!s) return;
    // Al mismo día de la semana si es de este mes; si no, al primero que lo sea.
    const mismo = s[semana.indexOf(dia)];
    setDia(delMes(mismo, cal) ? mismo : s.find((f) => delMes(f, cal)));
  };

  const tarjeta = (post, day) => {
    const f = FORMATS[post.format] || FORMATS.post;
    const enCola = resumenCola(cola, post.id);
    const estado = estadoDelChip(post, enCola);
    const sigue = loQueSigue(post, enCola);
    const mini = vistaDelChip(post);
    const titulo = post.title || (post.idea || post.descripcion || "").split(/[.\n]/)[0].slice(0, 80) || (mini ? "Pieza lista, sin texto" : "Sin idea todavía");
    const textoEstado = estado === "programada" && enCola ? enCola.texto : ESTADOS_CHIP[estado].etiqueta;
    return (
      <li key={post.id} className="agenda-tarjeta" data-estado={estado}>
        <button type="button" className="agenda-tarjeta-cuerpo" onClick={() => onAbrir(post, day)} aria-label={`${f.label}: ${titulo}. ${textoEstado}. Abrir`}>
          <span className="agenda-mini" style={{ color: f.color }} aria-hidden="true">
            <PiezaMini vista={mini} formato={post.format} tamano={22} />
          </span>
          <span className="agenda-texto">
            <span className="agenda-meta">
              <EtiquetaTipo formato={post.format} />
              {post.publishTime && <span>{fmt12h(post.publishTime)}</span>}
              {enPauta(post) && <span className="agenda-pauta"><Icon name="megaphone" size={12} /> Pauta</span>}
            </span>
            <span className="agenda-titulo">{titulo}</span>
            <span className="agenda-estado" data-estado={estado}>
              {ESTADOS_CHIP[estado].icono && <Icon name={ESTADOS_CHIP[estado].icono} size={12} />} {textoEstado}
            </span>
          </span>
        </button>
        <button type="button" className={`btn btn-sm agenda-sigue ${sigue.tono === "quieto" ? "btn-secondary" : "btn-primary"}`} data-tono={sigue.tono} onClick={() => onAbrir(post, day, sigue.pestana)}>
          {sigue.etiqueta}
        </button>
      </li>
    );
  };

  // Las historias, aparte y en vertical: en una fila que se desliza, con lo que sigue con cada una.
  const historia = (post, day) => {
    const enCola = resumenCola(cola, post.id);
    const estado = estadoDelChip(post, enCola);
    const sigue = loQueSigue(post, enCola);
    const vista = vistaDelChip(post);
    const textoEstado = estado === "programada" && enCola ? enCola.texto : ESTADOS_CHIP[estado].etiqueta;
    return (
      <li key={post.id}>
        <button type="button" className="agenda-historia" data-estado={estado} data-idea={vista ? undefined : true} style={{ borderColor: FORMATS.historia.color }} onClick={() => onAbrir(post, day, sigue.pestana)}
          aria-label={`Historia${post.publishTime ? `, ${fmt12h(post.publishTime)}` : ""}. ${textoEstado}. ${sigue.etiqueta}`}>
          <span className="agenda-historia-mini" style={{ color: FORMATS.historia.color }}><PiezaMini vista={vista} formato="historia" tamano={24} /></span>
          {post.publishTime && <span className="agenda-historia-hora">{fmt12h(post.publishTime)}</span>}
          {ESTADOS_CHIP[estado].icono && <span className="cal-post-estado" data-estado={estado}><Icon name={ESTADOS_CHIP[estado].icono} size={12} /></span>}
          <span className="agenda-historia-sigue" data-tono={sigue.tono}>{sigue.etiqueta}</span>
        </button>
      </li>
    );
  };

  const bloqueDia = (fecha, principal = false) => {
    const day = porFecha.get(fecha);
    const posts = ordenarPorHora(day?.posts);
    const feed = posts.filter((p) => p.format !== "historia");
    const historias = posts.filter((p) => p.format === "historia");
    const especiales = fechas?.get?.(fecha) ?? [];
    if (!principal && !posts.length) return null;
    const dow = semana.indexOf(fecha);
    return (
      <section key={fecha} className="agenda-dia" aria-label={`${NOMBRES[dow]} ${numero(fecha)}`}>
        <h3 className="agenda-dia-titulo">
          <span>{fecha === hoy ? "Hoy · " : ""}{NOMBRES[dow]} {numero(fecha)} de {MESES[Number(fecha.slice(5, 7)) - 1]}</span>
          {especiales.length > 0 && <span className="agenda-especial"><Icon name="star" size={12} /> {especiales[0].nombre}</span>}
        </h3>
        {!posts.length && <p className="agenda-nada">Nada este día.</p>}
        {feed.length > 0 && <ul className="agenda-lista" aria-label="Feed">{feed.map((p) => tarjeta(p, day))}</ul>}
        {historias.length > 0 && (
          <div className="agenda-historias">
            <p style={{ color: FORMATS.historia.color }}><Icon name="formatHistoria" size={14} /> {historias.length} {historias.length === 1 ? "historia" : "historias"}</p>
            <ul aria-label="Historias">{historias.map((p) => historia(p, day))}</ul>
          </div>
        )}
        {principal && onAnadir && delMes(fecha, cal) && (
          <button type="button" className="btn btn-secondary agenda-anadir" onClick={() => onAnadir(fecha)}>
            <Icon name="plus" size={18} /> Añadir publicación
          </button>
        )}
      </section>
    );
  };

  const delDia = porFecha.get(dia)?.posts?.length ?? 0;
  const restoConAlgo = semana.filter((f) => f !== dia && delMes(f, cal) && porFecha.get(f)?.posts?.length);
  const proximo = (cal.days ?? []).filter((d) => d.date > dia && d.posts?.length).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;

  return (
    <div className="agenda">
      <div className="agenda-semana" role="group" aria-label="Días de la semana">
        <button type="button" className="btn-icon agenda-flecha" onClick={() => irSemana(-1)} disabled={iSemana === 0} aria-label="Semana anterior"><Icon name="chevronLeft" size={18} /></button>
        <div className="agenda-dias">
          {semana.map((fecha, i) => {
            const n = porFecha.get(fecha)?.posts?.length ?? 0;
            const fuera = !delMes(fecha, cal);
            return (
              <button key={fecha} type="button" className="agenda-diaboton" aria-pressed={fecha === dia} data-hoy={fecha === hoy || undefined} disabled={fuera}
                aria-label={`${NOMBRES[i]} ${numero(fecha)}${n ? `, ${n} ${n === 1 ? "publicación" : "publicaciones"}` : ", sin publicaciones"}`} onClick={() => setDia(fecha)}>
                <span className="agenda-letra" aria-hidden="true">{DIAS[i]}</span>
                <span className="agenda-numero" aria-hidden="true">{numero(fecha)}</span>
                <span className="agenda-puntos" aria-hidden="true">{Array.from({ length: Math.min(n, 3) }, (_, k) => <i key={k} />)}</span>
              </button>
            );
          })}
        </div>
        <button type="button" className="btn-icon agenda-flecha" onClick={() => irSemana(1)} disabled={iSemana === semanas.length - 1} aria-label="Semana siguiente"><Icon name="chevronRight" size={18} /></button>
      </div>

      {bloqueDia(dia, true)}
      {restoConAlgo.length > 0 && (
        <>
          <h3 className="agenda-resto">El resto de la semana</h3>
          {restoConAlgo.map((f) => bloqueDia(f))}
        </>
      )}
      {/* Si ni hoy ni la semana traen nada, lo próximo que sale: un toque y se va a ese día. */}
      {!delDia && restoConAlgo.length === 0 && proximo && (
        <button type="button" className="agenda-proximo" onClick={() => setDia(proximo.date)}>
          <span>Lo próximo: <strong>{NOMBRES[(new Date(Number(proximo.date.slice(0, 4)), Number(proximo.date.slice(5, 7)) - 1, numero(proximo.date)).getDay() + 6) % 7]} {numero(proximo.date)}</strong> · {proximo.posts.length} {proximo.posts.length === 1 ? "publicación" : "publicaciones"}</span>
          <Icon name="chevronRight" size={18} />
        </button>
      )}
    </div>
  );
}
