// ============================================================
// Lo que se ve al entrar en un cliente, sin abrir nada (puro)
//
// Antes, saber qué faltaba por aprobar o qué publicaciones estaban a
// medias obligaba a recorrer el mes entero. Esto lo cuenta.
// ============================================================

import { completitud } from "./completitud.js";
import { diasConRespuestas } from "./aprobacion.js";

/**
 * Cuántas publicaciones hay en cada estado y cuántas están a medias. `respuestas` (opcional): las del cliente de todo el
 * espacio, Map «calendario:publicación» → respuesta (`aprobacionesDelEspacio`, lo mismo que lee Producción). Sin ellas
 * se cuenta con el `status` guardado en el mes, que no sabe lo que el cliente respondió si nadie abrió ese mes.
 */
export function resumenCalendario(cal, respuestas = null) {
  const r = { publicaciones: 0, porAprobar: 0, conCambios: 0, aprobadas: 0, publicadas: 0, incompletas: 0 };
  const calId = cal?.dbId || cal?.id;
  const dias = respuestas ? diasConRespuestas(cal?.days, (id) => respuestas.get(`${calId}:${id}`)) : cal?.days;
  for (const day of dias ?? []) {
    for (const post of day.posts ?? []) {
      r.publicaciones += 1;
      if (post.status === "approved") r.aprobadas += 1;
      else if (post.status === "rejected") r.conCambios += 1;
      else if (post.status === "published") r.publicadas += 1;
      else r.porAprobar += 1;
      if (completitud(post, day).faltan.length) r.incompletas += 1;
    }
  }
  return r;
}

/**
 * El calendario que se abre al entrar en un cliente sin decir cuál: el
 * del mes en curso si existe, y si no el más reciente. `hoy` es
 * AAAA-MM-DD; `month` de un calendario va de 0 a 11.
 */
export function calendarioPorDefecto(cals = [], hoy) {
  if (!cals.length) return null;
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7)) - 1;
  const actual = cals.find((c) => Number(c.year) === anio && Number(c.month) === mes);
  if (actual) return actual;
  return [...cals].sort((a, b) => (Number(b.year) * 12 + Number(b.month)) - (Number(a.year) * 12 + Number(a.month)))[0];
}

/**
 * UNA frase por cliente para el inicio de la agencia, y su urgencia (D5 de docs/auditoria-interfaz-2026-12.md): antes
 * decía «6/12 aprobadas», que no dice qué hacer. `urgencia` ordena (menor = antes); `tono` pinta.
 *
 * @param cal      el calendario de ESTE mes, o null
 * @param r        `resumenCalendario(cal, respuestas)`
 * @param nombreMes  «enero», en minúsculas
 * @returns {{ urgencia: number, texto: string, tono: "mal"|"falta"|"espera"|"bien" }}
 */
export function fraseDelCliente(cal, r, nombreMes) {
  const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;
  if (r.conCambios > 0) return { urgencia: 0, tono: "mal", texto: n(r.conCambios, "con cambios pedidos", "con cambios pedidos") };
  if (!cal || r.publicaciones === 0) return { urgencia: 1, tono: "falta", texto: `Falta preparar ${nombreMes}` };
  // Sin enlace para el cliente, lo pendiente no lo ha visto nadie: lo que falta es enviarlo.
  if (r.porAprobar > 0 && !cal.shareToken) return { urgencia: 2, tono: "falta", texto: `Falta enviar ${nombreMes} al cliente` };
  if (r.porAprobar > 0) return { urgencia: 3, tono: "espera", texto: n(r.porAprobar, "espera a tu cliente", "esperan a tu cliente") };
  return { urgencia: 9, tono: "bien", texto: "Al día" };
}
