// ============================================================
// /api/planear/<cliente> — «Planear mi semana / mi mes» (components/PlanearNegocio.jsx)
//
//   GET                 Con qué se empieza: su plan semanal resumido, sus días de pago, sus productos y hoy.
//   POST { simular }    Cómo quedaría (no escribe nada).
//   POST                Lo guarda: sus respuestas (plan semanal, fechas) y las publicaciones en el calendario.
//   POST { campana: { producto, video?, oferta?, simular? } }   La campaña de un producto: tres piezas «Va a pauta» en
//                       los próximos días libres y la guía para montarla (worker/lib/planear.js, `ponerCampana`).
//
// El cuerpo: { desde, hasta, porSemana?, video?, hora?, cobros?, propias?, ocultas?, foco?, oferta?, quitar? }. La lógica
// es worker/lib/planear.js, la misma de preparar_mes. Sin IA y gratis.
// ============================================================

import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { difundir, firma } from "../lib/vivo.js";
import { ahora } from "../lib/ids.js";
import { hoyDe, localDe } from "../lib/configIA.js";
import { leerMercado } from "../lib/mercado.js";
import { plantillasDelEspacio } from "../lib/plantillasPlan.js";
import { salidaDeCliente, columnasDelPlan } from "../lib/clienteFila.js";
import { clienteDeFila } from "../lib/herramientasTextos.js";
import { ErrorMes } from "../lib/meses.js";
import { planeador, ponerPlan, ponerCampana, mesesDelRango, mesDe, masDias, esDia } from "../lib/planear.js";
import { esencialDe } from "../lib/esencial.js";
import { semanaSegunEsencial, cambiarSemana, resumenDeSemana, FRECUENCIA_POR_DEFECTO } from "../../src/lib/planInicial.js";
import { semanaDelCliente, planSemanalParaGuardar, notasDelCliente } from "../../src/lib/planSemanal.js";
import { preferenciasFechas, fechasDelMes, vendeEnFecha } from "../../src/lib/fechasEspeciales.js";
import { limpiarEstrategia } from "../../src/lib/estrategiaMes.js";
import { productosActivos } from "../../src/lib/estudioMercado.js";
import { nombreDePilar } from "../../src/lib/pilares.js";

const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Lo que se enseña de cada pieza en «Así queda». */
const resumen = ({ fecha, especial, post }, clave) => ({
  clave, fecha, especial, format: post.format, como: post.rostro ? "ugc" : post.produccion?.como ?? "", tipo: nombreDePilar(post.pilar, post.pilarSub),
  producto: post.producto ?? "", hora: post.publishTime ?? "", pauta: Boolean(post.pauta),
});

export async function rutaPlanear(req, env, { acceso, usuario, partes, metodo }) {
  const [, clienteId, sobra] = partes;
  if (!clienteId || sobra) return noEncontrado("Ruta");
  const cliente = await acceso.leerUno("clients", { id: clienteId });
  if (!cliente) return noEncontrado("Cliente");
  const app = clienteDeFila(cliente);
  const [hoy, local, lista, mercado] = await Promise.all([hoyDe(acceso), localDe(acceso), plantillasDelEspacio(acceso, env), leerMercado(acceso, cliente.id).catch(() => null)]);
  const suya = semanaDelCliente(app, lista);
  const semana = usuario?.empresa && !suya.conPlan ? semanaSegunEsencial(esencialDe(cliente)) : suya.dias;
  const productos = productosActivos(mercado?.catalogo ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));

  if (metodo === "GET") {
    const r = resumenDeSemana(semana);
    return json({
      hoy, conPlan: suya.conPlan, porSemana: r.porSemana || FRECUENCIA_POR_DEFECTO, video: r.video || "ugc", hora: r.hora,
      cobros: preferenciasFechas(app.fechasEspeciales, local).cobros, productos: productos.slice(0, 200),
      // ¿Se le ofrece la campaña de un producto? Sólo con los anuncios apagados, no.
      anuncios: !(usuario?.empresa && usuario.apagadas?.funciones?.includes("anuncios")),
    });
  }
  if (metodo !== "POST") return noEncontrado("Ruta");
  if (usuario?.soloLectura) return error("Tu papel es de sólo lectura.", 403);

  const d = (await cuerpo(req)) ?? {};
  if (d.campana && typeof d.campana === "object") {
    const c = d.campana;
    try {
      const r = await ponerCampana({
        env, acceso, cliente, usuario, producto: c.producto, video: c.video, oferta: c.oferta, simular: Boolean(c.simular), por: { ...firma(usuario, req), tab: null },
      });
      return r.aviso ? error(r.aviso, 409) : json(r);
    } catch (e) {
      if (e instanceof ErrorMes) return error(e.message, e.estado ?? 400);
      throw e;
    }
  }
  const { desde, hasta } = d;
  if (!esDia(desde) || !esDia(hasta) || hasta < desde) return error("Escoge desde qué día hasta qué día.");
  if (hasta < hoy) return error("Esos días ya pasaron: escoge otros.");
  if (masDias(desde, 62) < hasta) return error("Planea como mucho dos meses de una vez.");
  const inicio = desde < hoy ? hoy : desde;

  // Lo que contestó, encima de lo que tenía.
  const cambios = {};
  let nuevo = app;
  const dias = cambiarSemana(semana, { porSemana: d.porSemana === undefined ? undefined : Number(d.porSemana), video: d.video || undefined, hora: d.hora === undefined ? undefined : String(d.hora) });
  if (dias !== semana || !suya.conPlan) {
    const g = planSemanalParaGuardar(app, lista, { dias, notas: notasDelCliente(app), nombreCliente: cliente.name });
    const columnas = columnasDelPlan(g);
    if (columnas) { Object.assign(cambios, columnas); nuevo = { ...nuevo, ...g }; }
  }
  const pref = preferenciasFechas(app.fechasEspeciales, local);
  const propias = Array.isArray(d.propias) ? d.propias.slice(0, 20) : [];
  if (Array.isArray(d.cobros) || propias.length || Array.isArray(d.ocultas)) {
    const nuevas = preferenciasFechas({ propias }, local).propias;
    const ids = new Set(nuevas.map((p) => p.id));
    const final = preferenciasFechas({
      ...pref, cobros: Array.isArray(d.cobros) ? d.cobros : pref.cobros, propias: [...pref.propias.filter((p) => !ids.has(p.id)), ...nuevas],
      ocultas: [...new Set([...pref.ocultas, ...(Array.isArray(d.ocultas) ? d.ocultas.map(String).slice(0, 60) : [])])],
    }, local);
    cambios.fechas_especiales = JSON.stringify(final);
    nuevo = { ...nuevo, fechasEspeciales: final };
  }

  const foco = productos.find((p) => p.id === d.foco) ?? null;
  const oferta = corto(d.oferta, 300);
  const p = await planeador({ env, acceso, cliente, app: nuevo, usuario, foco: foco?.id ?? "", quitar: Array.isArray(d.quitar) ? d.quitar.map(String).slice(0, 100) : [] });
  const trozos = mesesDelRango(inicio, hasta);

  if (d.simular) {
    const piezas = [];
    const fechas = [];
    let ocupados = 0;
    for (const t of trozos) {
      const r = p.delMes((await mesDe(acceso, cliente.id, t.year, t.month)).mes, { desde: t.desde, hasta: t.hasta });
      r.publicaciones.forEach((x, i) => piezas.push(resumen(x, r.casillas[i].clave)));
      ocupados += [...r.plan.ocupados].filter((f) => f >= inicio && f <= hasta).length;
      fechas.push(...fechasDelMes(t.year, t.month, nuevo.fechasEspeciales, local).filter((f) => f.fecha >= inicio && f.fecha <= hasta)
        .map((f) => ({ id: f.id, fecha: f.fecha, nombre: f.nombre, vende: vendeEnFecha(f), saludo: Boolean(f.saludo), delicada: Boolean(f.delicada), cobro: Boolean(f.cobro), propia: f.tipo === "propia" })));
    }
    return json({ piezas, fechas, ocupados, desde: inicio, hasta });
  }

  if (Object.keys(cambios).length) {
    await acceso.actualizar("clients", { id: cliente.id }, { ...cambios, updated_at: ahora() });
    // Sin la pestaña que lo pide: así también se entera ella.
    difundir(env, acceso.ownerId, { tipo: "cliente", cliente: salidaDeCliente(await acceso.leerUno("clients", { id: cliente.id })), por: { ...firma(usuario, req), tab: null } });
  }
  const mesEntero = masDias(inicio, 14) < hasta;
  const ajustar = (m) => {
    let r = m;
    if (oferta && !String(m.offers ?? "").includes(oferta)) r = { ...r, offers: [m.offers, mesEntero ? oferta : `${oferta} (del ${Number(inicio.slice(8))} al ${Number(hasta.slice(8))})`].filter(Boolean).join("\n") };
    // El producto de UNA semana no cambia el foco del mes: ya va puesto en sus publicaciones.
    if (foco && mesEntero) r = { ...r, opciones: { ...r.opciones, estrategia: { ...limpiarEstrategia(r.opciones?.estrategia), foco: foco.nombre, focoId: foco.id } } };
    return r;
  };
  let puestas = 0;
  let primero = "";
  try {
    for (const t of trozos) {
      const r = await ponerPlan({ env, acceso, clientId: cliente.id, trozo: t, delMes: p.delMes, por: { ...firma(usuario, req), tab: null }, firma: usuario?.nombre ?? "", ajustar });
      if (r.aviso) return error(r.aviso, 409);
      puestas += r.hecho?.publicaciones.length ?? 0;
      primero ||= r.hecho?.publicaciones[0]?.fecha ?? "";
    }
  } catch (e) {
    if (e instanceof ErrorMes) return error(e.message, e.estado ?? 400);
    throw e;
  }
  return json({ puestas, primero, desde: inicio, hasta });
}
