// ============================================================
// El PLAN SEMANAL con el que empieza un negocio (puro; P3 de docs/auditoria-plataforma-2026-12.md)
//
// Sin plantilla, un negocio nuevo recibía 26 posts de imagen al mes: sin reels, sin carruseles, sin hora y sin domingos.
// Con dos respuestas (cuántas por semana y cómo quiere hacer sus videos) sale una semana mezclada, con su hora. La AGENCIA
// no pasa por aquí: sus clientes siguen con sus plantillas y el ritmo de siempre.
// ============================================================

import { IDS_COMO } from "./comoSeHace.js";

export const FRECUENCIAS = Object.freeze([
  { n: 3, nombre: "3 por semana", ayuda: "Para empezar sin agobio" },
  { n: 5, nombre: "5 por semana", ayuda: "Lo que mejor funciona" },
  { n: 7, nombre: "Todos los días", ayuda: "Si ya tienes ritmo" },
]);
export const FRECUENCIA_POR_DEFECTO = 5;

/** Qué días (0 = domingo) según cuántas por semana. */
const DIAS = { 1: [3], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 0] };
/** El orden de la mezcla: vender, enseñar y conectar, con el formato que mejor lo cuenta. */
const MEZCLA = [
  { format: "reel", pilar: "servicios" }, { format: "carrusel", pilar: "educativo" }, { format: "post", pilar: "beneficios" },
  { format: "reel", pilar: "humano" }, { format: "carrusel", pilar: "diferenciador" }, { format: "post", pilar: "anuncio" },
  { format: "reel", pilar: "humano" },
];
/** La hora de cada formato mientras no se sepa cuál le funciona a esa cuenta. */
export const HORAS = Object.freeze({ post: "12:00", carrusel: "19:00", reel: "18:00" });
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** La semana (dow → publicaciones) con la que empieza un negocio. `hora`: la misma para todas, si la escogió. Pura. */
/**
 * La semana de inicio según lo esencial de la marca: quien dijo «no me grabo» no empieza con reels a cámara (van
 * animados, que no gastan créditos). Pura.
 */
export const semanaSegunEsencial = (esencial) => semanaInicial(esencial?.seGraba === "no" ? { video: "codigo" } : {});

export function semanaInicial({ porSemana = FRECUENCIA_POR_DEFECTO, video = "ugc", hora = "" } = {}) {
  const n = Math.min(7, Math.max(1, Math.round(Number(porSemana)) || FRECUENCIA_POR_DEFECTO));
  const como = IDS_COMO.includes(video) ? video : "ugc";
  const dias = Object.fromEntries(Array.from({ length: 7 }, (_, d) => [d, []]));
  DIAS[n].forEach((dow, i) => {
    const h = MEZCLA[i];
    dias[dow] = [{ ...h, hora: HORA.test(hora) ? hora : HORAS[h.format], ...(h.format !== "reel" ? {} : como === "ugc" ? { rostro: true } : { como }) }];
  });
  return dias;
}

/** Cuántas por semana y cómo son sus videos, leído de una semana (para volver a preguntar con lo suyo puesto). Pura. */
export function resumenDeSemana(dias = {}) {
  const todas = Object.values(dias).flat();
  const reel = todas.find((h) => h?.format === "reel");
  const horas = [...new Set(todas.map((h) => h?.hora).filter(Boolean))];
  return { porSemana: todas.length, video: reel ? (reel.rostro ? "ugc" : reel.como || "codigo") : "", hora: horas.length === 1 ? horas[0] : "" };
}

/**
 * La semana `dias` con lo que se cambió. Cambiar CUÁNTAS la rehace; cambiar sólo cómo son los videos o la hora respeta lo
 * demás. Pura.
 */
export function cambiarSemana(dias, { porSemana, video, hora } = {}) {
  const r = resumenDeSemana(dias);
  if (porSemana !== undefined && Number(porSemana) !== r.porSemana) return semanaInicial({ porSemana, video: video ?? r.video, hora: hora ?? r.hora });
  if (!video && hora === undefined) return dias;
  return Object.fromEntries(Object.entries(dias).map(([d, l]) => [d, (l ?? []).map((h) => {
    const { rostro, como, ...resto } = h;
    const reel = h.format !== "reel" ? {} : video ? (video === "ugc" ? { rostro: true } : { como: video }) : { ...(rostro ? { rostro } : {}), ...(como ? { como } : {}) };
    return { ...resto, ...reel, ...(hora === undefined ? {} : { hora: hora || HORAS[h.format] || "" }) };
  })]));
}
