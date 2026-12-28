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
import { esencialDe, guardarEsencial } from "./esencial.js";
import { resolverEstilo } from "../../src/lib/estilosMarca.js";
import { estiloDeRespaldo } from "../../src/lib/estilosFabrica.js";
import { estilosDeEspacio } from "./plataforma.js";
import { productosActivos } from "../../src/lib/estudioMercado.js";
import { piezasDeCampana, fechasDeCampana, publicacionesDeCampana, resumenDeCampana, guiaDeMontaje, diaMas } from "../../src/lib/campanaProducto.js";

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

/**
 * ¿Sale contenido «para pauta»? En la agencia, siempre. En una empresa: con los anuncios apagados, no; si dijo en lo
 * esencial que paga anuncios (o que no), eso manda —monta en SU Ads Manager, no hace falta cuenta conectada—; y si no
 * ha dicho nada, lo de antes: sólo con cuenta publicitaria.
 */
export async function puedePautar(acceso, usuario, clientId, esencial = null) {
  if (!usuario?.empresa) return true;
  if (usuario.apagadas?.funciones?.includes("anuncios")) return false;
  if (esencial?.pauta === "si") return true;
  if (esencial?.pauta === "no") return false;
  return (await acceso.leerColumnas("cuentas_anuncios", ["id"], { client_id: clientId }, "id asc", 1).catch(() => [])).length > 0;
}

/**
 * Lo que hace falta para planear un cliente, leído UNA vez. `cliente`: su fila; `app`: con la forma de la aplicación
 * (`clienteDeFila`). → `delMes(mes, { desde, hasta })`: el plan sobre ese mes COMO ESTÉ ahora.
 */
export async function planeador({ env = null, acceso, cliente, app, usuario, llenar = false, temporada = true, semana = null, quitar = [], foco = "" }) {
  const [hoy, local, lista, mercado, negocio, pautar, fabrica] = await Promise.all([
    hoyDe(acceso), localDe(acceso), plantillasDelEspacio(acceso, env), leerMercado(acceso, cliente.id).catch(() => null),
    leerNegocio(acceso, cliente.id).catch(() => null), puedePautar(acceso, usuario, cliente.id, esencialDe(cliente)),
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

/**
 * LA CAMPAÑA DE UN PRODUCTO (src/lib/campanaProducto.js): tres piezas «Va a pauta», una por etapa, en los próximos días
 * libres. `producto`: su id del catálogo o su nombre escrito. Con `simular` no escribe. Un solo camino para la pantalla
 * (POST /api/planear/<cliente> con `campana`) y para el conector (campana_de_producto).
 * → { aviso } | { piezas, guia, producto, puestas, primero }.
 */
export async function ponerCampana({ env, acceso, cliente, usuario, producto = "", video = "", oferta = "", simular = false, por }) {
  const esencial = esencialDe(cliente);
  if (usuario?.empresa && usuario.apagadas?.funciones?.includes("anuncios")) return { aviso: "Los anuncios no están en tu plan." };
  const [hoy, mercado, negocio] = await Promise.all([hoyDe(acceso), leerMercado(acceso, cliente.id).catch(() => null), leerNegocio(acceso, cliente.id).catch(() => null)]);
  const pedido = String(producto ?? "").trim();
  const delCatalogo = productosActivos(mercado?.catalogo ?? []).find((p) => p.id === pedido || p.nombre.toLowerCase() === pedido.toLowerCase());
  const elegido = delCatalogo ? { id: delCatalogo.id, nombre: delCatalogo.nombre } : { nombre: pedido };
  const piezas = piezasDeCampana({ producto: elegido, video: video || (esencial.seGraba === "no" ? "codigo" : "ugc"), oferta });
  if (!piezas.length) return { aviso: "Dime de qué producto o servicio es la campaña." };

  // Lo ocupado de este mes y los dos siguientes: de sobra para tres piezas.
  const [y, m] = hoy.split("-").map(Number);
  const meses = [0, 1, 2].map((i) => ({ year: y + Math.floor((m - 1 + i) / 12), month: (m - 1 + i) % 12 }));
  const leidos = await Promise.all(meses.map((t) => mesDe(acceso, cliente.id, t.year, t.month)));
  const ocupados = leidos.flatMap(({ mes }) => (mes.days ?? []).filter((d) => (d.posts ?? []).length).map((d) => d.date));
  const fechas = fechasDeCampana({ hoy, ocupados, cuantas: piezas.length, tope: diaMas(hoy, 75) });
  const guia = guiaDeMontaje({ destino: negocio?.destino ?? "", etapas: piezas.slice(0, fechas.length).map((p) => p.etapa) });
  const salida = { piezas: resumenDeCampana(piezas, fechas), guia, producto: elegido.nombre, puestas: 0, primero: fechas[0] ?? "" };
  if (simular || !fechas.length) return salida;

  const publicaciones = publicacionesDeCampana(piezas, { fechas, nuevoId: idPublicacion });
  const textoOferta = String(oferta ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  for (const t of meses) {
    const suyas = publicaciones.filter((x) => Number(x.fecha.slice(0, 4)) === t.year && Number(x.fecha.slice(5, 7)) - 1 === t.month);
    if (!suyas.length) continue;
    const { fila } = await obtenerOCrearMes(acceso, cliente.id, t.year, t.month);
    const r = await cambiarCalendario(env, acceso, {
      clienteId: cliente.id, calendarId: fila.id, por,
      cambiar: (previo) => {
        const con = conCasillas(previo, suyas);
        return textoOferta && !String(previo.offers ?? "").includes(textoOferta) ? { ...con, offers: [previo.offers, textoOferta].filter(Boolean).join("\n") } : con;
      },
    });
    if (r.aviso) return { aviso: r.aviso };
    salida.puestas += suyas.length;
  }
  // Pidió una campaña: paga anuncios. Queda dicho en lo esencial para que al planear salga lo de pauta.
  if (usuario?.empresa && !esencial.pauta) await guardarEsencial(env, acceso, cliente, { pauta: "si" }).catch(() => {});
  return salida;
}
