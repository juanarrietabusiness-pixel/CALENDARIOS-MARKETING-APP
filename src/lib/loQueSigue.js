// «Lo que sigue» con una publicación, en una palabra: el botón de cada tarjeta de la agenda del teléfono y el botón
// principal del panel (docs/auditoria-movil-2026-12.md, §4.3 y §4.4). Puro: sale del estado de la publicación y de lo
// que diga la cola (`resumenCola`), y devuelve además en qué pestaña del panel se hace.
import { estadoDelChip } from "./estadoChip.js";
import { mediosDe } from "./publicacion.js";

const conTexto = (post) => Boolean(String(post?.title || post?.idea || post?.descripcion || post?.script || post?.guion || "").trim());

/** → { clave, etiqueta, pestana, tono? }. `pestana` es una de las del panel: idea | pieza | salida | equipo. */
export function loQueSigue(post, enCola = null) {
  const estado = estadoDelChip(post, enCola);
  if (estado === "fallo") return { clave: "fallo", etiqueta: "Ver qué falló", pestana: "salida", tono: "peligro" };
  if (estado === "publicada") return { clave: "ver", etiqueta: "Ver", pestana: "salida", tono: "quieto" };
  if (estado === "programada") return { clave: "ver", etiqueta: "Ver", pestana: "salida", tono: "quieto" };
  if (estado === "cambios") return { clave: "corregir", etiqueta: "Corregir", pestana: "idea", tono: "aviso" };
  // Una historia con su imagen o su video no lleva texto aparte: va dentro de la pieza.
  if (!conTexto(post) && !(post?.format === "historia" && mediosDe(post).length)) return { clave: "escribir", etiqueta: "Escribir", pestana: "idea" };
  if (!mediosDe(post).length) return { clave: "pieza", etiqueta: "Crear la pieza", pestana: "pieza" };
  if (estado === "aprobada") return { clave: "programar", etiqueta: "Programar", pestana: "salida" };
  return { clave: "revisar", etiqueta: "Revisar", pestana: "pieza", tono: "quieto" };
}

/** Las semanas (lunes a domingo) que tocan un mes: [[«AAAA-MM-DD» × 7]…]. `mes` es 0–11. Pura, sin zona horaria. */
export function semanasDelMes(anio, mes) {
  const dos = (n) => String(n).padStart(2, "0");
  const f = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const primero = new Date(anio, mes, 1);
  const inicio = new Date(anio, mes, 1 - ((primero.getDay() + 6) % 7));
  const semanas = [];
  for (let d = new Date(inicio); ; ) {
    const semana = [];
    for (let i = 0; i < 7; i += 1) { semana.push(f(d)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    semanas.push(semana);
    if (d.getMonth() !== mes || d.getFullYear() !== anio) break;
  }
  return semanas;
}
