// ============================================================
// PLANEAR (entrega 4 de docs/auditoria-plataforma-2026-12.md): poner el plan semanal en unos días del calendario
//
// Un solo camino para «Planear mi semana / mi mes» (components/PlanearNegocio.jsx, POST /api/planear/<cliente>) y para
// preparar_mes del conector. La lógica es la de siempre (src/lib/asistenteMes.js): aquí se le da lo que hay en D1.
//   · RANGO: un mes entero o unos días (`desde`/`hasta`), aunque la semana parta dos meses.
//   · Una EMPRESA sin plan semanal empieza por el inicial (src/lib/planInicial.js), y sin cuenta publicitaria (o con los
//     anuncios apagados) nada sale «Va a pauta». Las piezas de más por una fecha en día sin plan, sólo en una empresa: un
//     cliente de la agencia contrata un número de publicaciones.
//   · Cada pieza nace con el ESTILO que le toca (`post.produccion.estiloId`).
// Sin IA y gratis.
// ============================================================

import { hoyDe, localDe } from "./configIA.js";
import { cambiarCalendario, mesDeFila } from "./estudio/ponerEnPost.js";
import { obtenerOCrearMes } from "./meses.js";
import { leerMercado } from "./mercado.js";
import { leerNegocio } from "./negocio.js";
import { plantillasDelEspacio } from "./plantillasPlan.js";
import { uuid } from "./ids.js";
import { kitDe } from "./estudio/kit.js";
import {
  PASO_MES, limpiarAsistente, conAsistente, conCasillas, planDelAsistente, matrizDelPlan, pautaDelPlan, publicacionesDelPlan,
} from "../../src/lib/asistenteMes.js";
import { limpiarEstrategia } from "../../src/lib/estrategiaMes.js";
import { semanaSegunEsencial } from "../../src/lib/planInicial.js";
import { esencialDe } from "./esencial.js";
import { resolverEstilo } from "../../src/lib/estilosMarca.js";
import { estiloDeRespaldo } from "../../src/lib/estilosFabrica.js";
import { estilosDeEspacio } from "./plataforma.js";

const FECHA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const esDia = (f) => FECHA.test(String(f ?? "")) && new Date(`${f}T12:00:00Z`).toISOString().slice(0, 10) === f;
const dos = (n) => String(n).padStart(2, "0");
const idPublicacion = () => `p${uuid().replace(/-/g, "").slice(0, 12)}`;
/** Un mes sin cajón todavía: se crea al escribir, nunca al mirar. */
const mesVacio = (clientId, year, month) => ({ id: null, client_id: clientId, year, month, days: [], weekConcepts: [], opciones: {}, campaign: "", offers: "", promoCode: "" });

/** Suma días a una fecha «AAAA-MM-DD». Pura. */
export function masDias(fecha, n) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
}

/** Los trozos de mes de un rango: [{ year, month, desde, hasta }]. Pura. */
export function mesesDelRango(desde, hasta) {
  const fuera = [];
  let [y, m] = desde.split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const mes = `${y}-${dos(m)}`;
    if (mes > hasta.slice(0, 7)) break;
    fuera.push({ year: y, month: m - 1, desde: mes === desde.slice(0, 7) ? desde : `${mes}-01`, hasta: mes === hasta.slice(0, 7) ? hasta : "" });
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
  return fuera;
}

/** ¿Tiene dónde anunciar? Una empresa sin cuenta publicitaria, o con los anuncios apagados, no. */
async function puedePautar(acceso, usuario, clientId) {
  if (!usuario?.empresa) return true;
  if (usuario.apagadas?.funciones?.includes("anuncios")) return false;
  return (await acceso.leerColumnas("cuentas_anuncios", ["id"], { client_id: clientId }, "id asc", 1).catch(() => [])).length > 0;
}

/**
 * Lo que hace falta para planear un cliente, leído UNA vez. `cliente`: su fila; `app`: con la forma de la aplicación
 * (`clienteDeFila`). → `delMes(mes, { desde, hasta })`: el plan sobre ese mes COMO ESTÉ ahora.
 */
export async function planeador({ env = null, acceso, cliente, app, usuario, llenar = false, temporada = true, semana = null, quitar = [], foco = "" }) {
  const [hoy, local, lista, mercado, negocio, pautar, fabrica] = await Promise.all([
    hoyDe(acceso), localDe(acceso), plantillasDelEspacio(acceso, env), leerMercado(acceso, cliente.id).catch(() => null),
    leerNegocio(acceso, cliente.id).catch(() => null), puedePautar(acceso, usuario, cliente.id),
    // Los estilos que ve este espacio (los de fábrica y los que la plataforma le publicó, 0100).
    usuario?.empresa && env?.DB ? estilosDeEspacio(env.DB, acceso.ownerId).catch(() => undefined) : undefined,
  ]);
  const deEmpresa = Boolean(usuario?.empresa);
  const kit = kitDe(cliente);
  const fuera = new Set(quitar);
  const estiloDe = (pieza, post) => {
    if (!pieza) return "";
    const { estilo } = resolverEstilo(kit, { pieza, pauta: Boolean(post.pauta), producto: post.producto ?? "", tema: post.category ?? "" });
    return estilo?.id ?? (deEmpresa ? estiloDeRespaldo(kit, pieza, fabrica)?.estilo.id ?? "" : "");
  };
  const delMes = (m, { desde = "", hasta = "" } = {}) => {
    const base = {
      cliente: app, cal: m, lista, llenarOcupados: llenar, hoy, local, desde, hasta, conFechas: deEmpresa,
      semanaBase: deEmpresa ? semana ?? semanaSegunEsencial(esencialDe(cliente)) : null,
    };
    const sinAjustes = planDelAsistente({ ...base, aceptadas: [] });
    const aceptadas = temporada === false ? [] : sinAjustes.sugerencias.filter((s) => (!desde || s.fecha >= desde) && (!hasta || s.fecha <= hasta));
    const plan = aceptadas.length ? planDelAsistente({ ...base, aceptadas }) : sinAjustes;
    // Con «llenar los ocupados», lo que el plan ya puso no se pone dos veces (una segunda llamada lo duplicaría).
    const yaDelPlan = new Set((m.days ?? []).filter((d) => (d.posts ?? []).some((p) => p.delPlan)).map((d) => d.date));
    const casillas = plan.casillas.filter((x) => !(llenar && yaDelPlan.has(x.fecha)) && !fuera.has(x.clave));
    const matriz = matrizDelPlan(casillas, { mercado, notas: plan.notas, foco: foco || limpiarEstrategia(m.opciones?.estrategia)?.focoId || "" });
    const sugeridas = pautar ? pautaDelPlan(casillas, matriz, { ofertas: m.offers, codigo: m.promoCode, cuenta: negocio?.cuenta ?? "" }) : [];
    return { plan, aceptadas, casillas, sugeridas, publicaciones: publicacionesDelPlan(casillas, { matriz, sugeridas, nuevoId: idPublicacion, estiloDe }) };
  };
  return { hoy, local, lista, mercado, delMes };
}

/** El mes de un cliente: su fila (o null si aún no tiene cajón) y su forma de la aplicación. */
export async function mesDe(acceso, clientId, year, month) {
  const fila = await acceso.leerUno("calendars", { client_id: clientId, year, month });
  return { fila, mes: fila ? mesDeFila(fila) : mesVacio(clientId, year, month) };
}

/**
 * Escribe el plan de un trozo de mes (crea el cajón si falta). `ajustar(mes)`: lo que además cambia de ese mes (la oferta,
 * el foco). → { hecho, fila } ; `hecho` null si no había nada que poner; { aviso } si no se pudo escribir.
 */
export async function ponerPlan({ env, acceso, clientId, trozo, delMes, por, firma = "", llenar = false, ajustar = (m) => m }) {
  const { year, month, desde = "", hasta = "" } = trozo;
  const { fila } = await obtenerOCrearMes(acceso, clientId, year, month);
  let hecho = null;
  const r = await cambiarCalendario(env, acceso, {
    clienteId: clientId, calendarId: fila.id, por,
    cambiar: (previo) => {
      const m = ajustar(previo);
      hecho = delMes(m, { desde, hasta });
      if (!hecho.publicaciones.length) return m === previo ? null : m;
      const guardado = limpiarAsistente(m.opciones?.asistente);
      const nuevas = hecho.aceptadas.map((s) => ({ id: s.id, fecha: s.fecha, de: s.de, a: s.a, motivo: s.motivo }));
      return conAsistente(conCasillas(m, hecho.publicaciones), {
        paso: Math.max(guardado.paso ?? 0, PASO_MES.ideas),
        // Una semana suma sus ajustes a los del mes; el mes entero los escribe.
        aceptadas: desde || hasta ? [...guardado.aceptadas.filter((a) => !nuevas.some((n) => n.fecha === a.fecha)), ...nuevas] : nuevas,
        llenarOcupados: llenar,
      }, { por: firma });
    },
  });
  if (r.aviso) return { aviso: r.aviso };
  return { hecho: hecho?.publicaciones.length ? hecho : null, fila };
}
