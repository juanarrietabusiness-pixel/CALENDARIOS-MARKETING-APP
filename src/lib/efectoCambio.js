// ============================================================
// ¿FUNCIONÓ EL CAMBIO? (puro)
//
// Cuando alguien pausa algo o cambia un presupuesto desde la aplicación, queda apuntado (`historial_anuncios`). Entre 7 y
// 14 días después, la revisión vuelve a mirar ESE cambio y dice si funcionó: mejor, igual o peor que antes, con el dato.
// Es la otra mitad de «un cambio a la vez» (lib/consejos3q.js): se cambia una cosa, se espera y se mira qué pasó.
//
// No se le pide nada nuevo a Meta: sale de las tres ventanas que la revisión ya lee (30, 14 y 7 días).
//
//   · DESPUÉS del cambio = los últimos 7 días. Como el cambio tiene 7 días o más, esos 7 días son enteros de después.
//   · ANTES del cambio   = los días 15 a 30 (la ventana de 30 menos la de 14: 16 días). Como el cambio tiene 14 días o
//                          menos, esos 16 días son enteros de antes. Los días 8 a 14 no se usan: ahí cayó el cambio.
//
// SOBRE QUÉ SE MIRA: un presupuesto, sobre su conjunto (o su campaña). Algo que se PAUSÓ ya no tiene cifras propias (la
// revisión sólo lee lo encendido): se mira lo que lo contenía —el conjunto del anuncio pausado, la campaña del conjunto
// pausado—, que es donde tenía que notarse. Una campaña pausada entera no tiene dónde compararse y no sale.
//
// Con pocos resultados no se concluye («todavía no se puede decir»). Los umbrales (15 % de margen, 3 resultados) son
// propios y prudentes; no se han contrastado con cuentas reales.
// ============================================================

import { formatoMoneda } from "./anuncios.js";

/** Cuántos días después del cambio se mira (de 7 a 14: antes es pronto; después, las ventanas ya no lo separan). */
export const DIAS_EFECTO = Object.freeze({ desde: 7, hasta: 14 });
/** Un cambio de menos de este % en el costo (o en el ROAS) es «igual»: ruido de una semana a otra. */
export const MARGEN_EFECTO = 15;
/** Con menos resultados que estos, antes o después, no se dice si funcionó. */
export const MIN_RESULTADOS_EFECTO = 3;
/** Como mucho, tantos cambios a la vista (lo que empeoró, primero). */
export const MAX_EFECTOS = 5;

const DIAS_ANTES = 16;
const DIAS_DESPUES = 7;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const num = (v) => Number(v) || 0;
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const coma = (n) => String(n).replace(".", ",");
const UN_RESULTADO = Object.freeze({ conversacion: "conversación", compra: "compra", cliente: "cliente potencial", clic: "clic", interaccion: "interacción" });
const NINGUN_RESULTADO = Object.freeze({ conversacion: "ninguna conversación", compra: "ninguna compra", cliente: "ningún cliente potencial", clic: "ningún clic", interaccion: "ninguna interacción" });
const NIVEL = Object.freeze({ campana: "la campaña", conjunto: "el conjunto", anuncio: "el anuncio" });
const SU = Object.freeze({ campana: "su campaña", conjunto: "su conjunto" });

/** Los días entre dos fechas AAAA-MM-DD (b − a). */
function diasEntre(a, b) {
  const t = (f) => Date.UTC(...f.split("-").map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** Lo de un periodo, con su costo por resultado y su ROAS. */
function periodo(gasto, resultados, valor, dias) {
  const g = Math.max(0, r2(gasto));
  const n = Math.max(0, Math.round(resultados));
  return { gasto: g, resultados: n, costo: n > 0 && g > 0 ? r2(g / n) : null, roas: valor > 0 && g > 0 ? r2(valor / g) : null, alDia: r1(n / dias), dias };
}

/** Antes (días 15 a 30) y después (últimos 7) de una fila con sus tres ventanas, o null si no las tiene. */
export function antesYDespues(ventanas) {
  const c30 = ventanas?.[30];
  const c14 = ventanas?.[14];
  const c7 = ventanas?.[7];
  if (!c30 || !c14) return null;
  return {
    antes: periodo(num(c30.gasto) - num(c14.gasto), num(c30.resultados) - num(c14.resultados), num(c30.valorCompras) - num(c14.valorCompras), DIAS_ANTES),
    despues: periodo(num(c7?.gasto), num(c7?.resultados), num(c7?.valorCompras), DIAS_DESPUES),
  };
}

/** Todas las filas de la revisión por id: { fila, nivel, campana }. */
function indice(campanas) {
  const mapa = new Map();
  for (const c of Array.isArray(campanas) ? campanas : []) {
    mapa.set(String(c.id), { fila: c, nivel: "campana", campana: c });
    for (const s of c.conjuntos ?? []) mapa.set(String(s.id), { fila: s, nivel: "conjunto", campana: c });
    for (const a of c.anuncios ?? []) mapa.set(String(a.id), { fila: a, nivel: "anuncio", campana: c });
  }
  return mapa;
}

/** Mejor, igual, peor o «pocos» (no se puede decir), por el costo por resultado o, en la web con valor, por el ROAS. */
function comparar(antes, despues, porRoas) {
  if (porRoas && antes.roas > 0 && despues.roas > 0) {
    const cambio = ((despues.roas - antes.roas) / antes.roas) * 100;
    return { resultado: cambio >= MARGEN_EFECTO ? "mejor" : cambio <= -MARGEN_EFECTO ? "peor" : "igual", cambio: r1(cambio), por: "roas" };
  }
  // Antes había resultados y ahora, gastando, no llega ninguno: eso sí se puede decir.
  if (antes.resultados >= MIN_RESULTADOS_EFECTO && antes.costo > 0 && despues.resultados === 0 && despues.gasto >= 2 * antes.costo) {
    return { resultado: "peor", cambio: null, por: "sin-resultados" };
  }
  if (antes.resultados < MIN_RESULTADOS_EFECTO || despues.resultados < MIN_RESULTADOS_EFECTO || !(antes.costo > 0) || !(despues.costo > 0)) {
    return { resultado: "pocos", cambio: null, por: "costo" };
  }
  const cambio = ((despues.costo - antes.costo) / antes.costo) * 100;
  return { resultado: cambio <= -MARGEN_EFECTO ? "mejor" : cambio >= MARGEN_EFECTO ? "peor" : "igual", cambio: r1(cambio), por: "costo" };
}

const VA = Object.freeze({ mejor: "va mejor", igual: "va igual", peor: "va peor", pocos: "todavía no se puede decir" });
const TONO = Object.freeze({ mejor: "ok", igual: "pausa", peor: "mal", pocos: "pausa" });
const ORDEN = Object.freeze({ peor: 0, mejor: 1, igual: 2, pocos: 3 });

/**
 * Lo que pasó con cada cambio hecho desde la aplicación hace entre 7 y 14 días.
 *   `cambios`:  los del historial, del más nuevo al más viejo: [{ id (el objeto de Meta), accion: "pausar" | "presupuesto",
 *               fecha (AAAA-MM-DD), nombre, antes, despues (el presupuesto diario, si es un cambio de presupuesto) }]
 *   `campanas`: las de la revisión (`revisar()` de lib/tresQ.js), con sus conjuntos y anuncios y sus `ventanas`
 *   `padres`:   de lo que ya no está encendido, quién lo contenía: { [id]: { conjuntoId, campanaId } }
 * → [{ clave, accion, fecha, dias, nombre, sobre: { nivel, id, nombre, mismo }, resultado: "mejor" | "igual" | "peor" |
 *      "pocos", tono, titulo, texto, consejo, ojo, antes: { gasto, resultados, costo, roas, alDia, dias }, despues }],
 *   lo que empeoró primero; como mucho MAX_EFECTOS. Pura.
 */
export function efectosDeCambios({ cambios = [], campanas = [], padres = {}, hoy = "", moneda = "USD" } = {}) {
  if (!FECHA.test(String(hoy ?? ""))) return [];
  const filas = indice(campanas);
  const d = (n) => formatoMoneda(n, moneda);
  const lista = (Array.isArray(cambios) ? cambios : []).filter((c) => c && FECHA.test(String(c.fecha ?? "")) && ["pausar", "presupuesto"].includes(c.accion) && c.id);
  const recientes = lista.filter((c) => diasEntre(c.fecha, hoy) < DIAS_EFECTO.desde);
  const vistos = new Set();
  const salida = [];
  for (const c of lista) {
    const dias = diasEntre(c.fecha, hoy);
    if (dias < DIAS_EFECTO.desde || dias > DIAS_EFECTO.hasta) continue;
    // De cada objeto, su cambio más nuevo dentro de la ventana (vienen del más nuevo al más viejo).
    const propio = `${c.accion}:${c.id}`;
    if (vistos.has(propio)) continue;
    vistos.add(propio);
    const id = String(c.id);
    let sobre = filas.get(id) ?? null;
    let mismo = true;
    if (c.accion === "pausar") {
      // Lo pausado que sigue en la revisión se volvió a encender: ya no hay un «después de pausarlo» que mirar.
      if (sobre) continue;
      const p = padres?.[id];
      sobre = (p?.conjuntoId && filas.get(String(p.conjuntoId))) || (p?.campanaId && filas.get(String(p.campanaId))) || null;
      mismo = false;
    }
    if (!sobre) continue;
    const periodos = antesYDespues(sobre.fila.ventanas);
    if (!periodos) continue;
    const { antes, despues } = periodos;
    // Sin gasto antes no hay con qué comparar (era nuevo); sin gasto después, tampoco (se apagó).
    if (!(antes.gasto > 0) || !(despues.gasto > 0)) continue;
    const tipo = sobre.campana?.tipoResultado ?? "";
    const un = UN_RESULTADO[tipo] ?? "resultado";
    const porRoas = Boolean(sobre.campana?.referencia?.porRoas);
    const { resultado, cambio, por } = comparar(antes, despues, porRoas);
    const nombre = String(c.nombre || id);
    const nombreSobre = String(sobre.fila.nombre || sobre.fila.titulo || sobre.fila.id);
    const hace = `hace ${dias} días`;
    const hecho = c.accion === "pausar"
      ? `Pausaste «${nombre}» ${hace}`
      : `Cambiaste el presupuesto de «${nombre}» ${hace}${num(c.antes) > 0 && num(c.despues) > 0 ? ` (de ${d(c.antes)} a ${d(c.despues)} al día)` : ""}`;
    const donde = mismo ? "" : `${SU[sobre.nivel] ?? NIVEL[sobre.nivel]} «${nombreSobre}» `;
    const pct = cambio === null ? "" : `un ${coma(Math.abs(cambio))} % ${cambio < 0 ? "menos" : "más"}`;
    let dato;
    if (por === "roas") dato = `Vende ${coma(despues.roas)} veces lo invertido en los últimos 7 días; antes del cambio, ${coma(antes.roas)} (${pct}).`;
    else if (por === "sin-resultados") dato = `En los últimos 7 días gastó ${d(despues.gasto)} sin ${NINGUN_RESULTADO[tipo] ?? "ningún resultado"}; antes del cambio cada ${un} costaba ${d(antes.costo)}.`;
    else if (resultado === "pocos") dato = `En los últimos 7 días hubo ${despues.resultados} ${despues.resultados === 1 ? "resultado" : "resultados"} y en los 16 días de antes del cambio, ${antes.resultados}: con tan pocos no se puede decir si funcionó.`;
    else dato = `Cada ${un} cuesta ${d(despues.costo)} en los últimos 7 días; antes del cambio costaba ${d(antes.costo)} (${pct}).`;
    const ritmo = resultado === "pocos" || por === "sin-resultados" ? "" : ` Al día: ${coma(despues.alDia)} (antes, ${coma(antes.alDia)}).`;
    const consejo = {
      mejor: "Funcionó: déjalo así y, si quieres, sigue con el siguiente cambio.",
      igual: "No movió casi nada: ya puedes probar el siguiente cambio.",
      peor: c.accion === "pausar"
        ? "Empeoró: mira si ese mismo día se cambió algo más; si no, valora volver a encenderlo."
        : "Empeoró: mira si ese mismo día se cambió algo más; si no, valora volver al presupuesto de antes.",
      pocos: "Vuelve a mirarlo la semana que viene.",
    }[resultado];
    // Otro cambio DESPUÉS, sobre lo mismo: lo que se ve mezcla los dos.
    const otro = recientes.find((x) => String(x.id) === id || String(x.id) === String(sobre.fila.id) || padres?.[String(x.id)]?.conjuntoId === String(sobre.fila.id));
    salida.push({
      clave: `${propio}:${c.fecha}`, accion: c.accion, fecha: c.fecha, dias, nombre,
      sobre: { nivel: sobre.nivel, id: String(sobre.fila.id), nombre: nombreSobre, mismo },
      resultado, tono: TONO[resultado], cambio, por,
      titulo: `${hecho}: ${donde}${VA[resultado]}`,
      texto: `${dato}${ritmo}`,
      consejo,
      ojo: otro ? `Después hubo otro cambio sobre lo mismo (hace ${diasEntre(otro.fecha, hoy)} ${diasEntre(otro.fecha, hoy) === 1 ? "día" : "días"}): lo que se ve mezcla los dos.` : "",
      antes, despues,
    });
  }
  return salida.sort((a, b) => ORDEN[a.resultado] - ORDEN[b.resultado] || a.dias - b.dias).slice(0, MAX_EFECTOS);
}
