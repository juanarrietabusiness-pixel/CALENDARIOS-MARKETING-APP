// ============================================================
// La REVISIÓN 3Q de lo que corre en el Ads Manager de un cliente (curso de campañas, entrega 5)
//
//   GET  /api/anuncios/clientes/:c/revision            La revisión (sólo lee de Meta) y la marca «revisada»
//   POST /api/anuncios/clientes/:c/revision { conIA }  Lo mismo y, con conIA, la IA lo explica con palabras
//   PUT  /api/anuncios/clientes/:c/etapas { campanaId, etapa }   La etapa de una campaña cuyo nombre no la dice
//   GET  /api/anuncios/revision/pendientes             Mi día: los clientes con cuenta sin revisar hace 6 días o más
//   (y POST /api/anuncios/clientes/:c/diagnostico, el de antes, que es esta misma revisión con la forma de entonces)
//
// Lo puro (las 3 Q, el efecto desglose, el aprendizaje, la etapa, lo grave) es de src/lib/tresQ.js; aquí, lo que lee
// Meta y D1. La agencia MONTA las campañas en el Ads Manager: esto no escribe nada en Meta. Lo único que cambia algo
// son «Apagar» y «Subir un 20 %», que siguen en worker/rutas/anuncios.js con su confirmación y sus permisos.
//
// LO QUE SE LEE DE META, POR CUENTA Y NO POR CAMPAÑA
//
// Antes eran 2 + 4 llamadas por campaña activa (como mucho seis). Con tres ventanas eso pasaba de 40. Ahora son
// /act_…/insights con `level` (campaña, conjunto, anuncio) y una ventana por llamada —9 llamadas, las tenga la cuenta
// que tenga— más la lista de campañas, conjuntos y anuncios que están encendidos: 12 en total, dentro de las 50 del
// plan gratuito. Los campos nuevos (clics únicos y su CTR y costo, tiempo de reproducción, ThruPlays, los rankings) se
// piden y, si Meta rechaza alguno (#100), se repite sin ellos y se dice (`leidoCon`); las reproducciones de 3 s van en
// `actions` (`video_view`) y llegan siempre.
//
// EL CRON (una vez al día por cliente, al final de la cadena y sólo si la vuelta no hizo otra cosa): seis llamadas
// (las campañas con lo de ayer, los anuncios encendidos con su creativo, lo de 7 días por campaña y lo de cada anuncio
// en 7 y 30 días, para «En pauta», y la serie diaria por campaña) y a la campana sólo lo GRAVE que no se avisó ayer. Se apunta en `anuncios_clientes.alertas` también si falló: si no, el cron lo miraría cada minuto.
//
// QUÉ PUBLICACIÓN ES CADA ANUNCIO (entrega 7, worker/lib/enPauta.js): la lista de anuncios encendidos trae en la MISMA
// llamada el creativo con los ids de la publicación que usa, y cada lectura (también la del cron, con dos llamadas más:
// lo de cada anuncio en 7 y 30 días) pone al día `anuncios_clientes.en_pauta` en la misma sentencia que `revisada_at`
// o `alertas`. Si Meta no deja leer el creativo, lo guardado no se toca.
//
// LO QUE SE VE DÍA A DÍA (src/lib/alertas3q.js): dos llamadas más en la revisión —la serie diaria por campaña desde el
// 1 del mes (o 14 días atrás) y la de cada anuncio en 14 días, con `time_increment=1`— y una más en el cron (la serie
// por campaña): 14 y 6 en total. El ritmo de gasto se mide contra el presupuesto del PLAN del mes (lib/planCiclo.js
// `presupuestoDelMes`, con lo guardado del plan y el calendario del mes: dos lecturas de D1). Si la serie falla, la
// revisión sigue sin estas alertas.
//
// Nada de esto se ha probado contra Meta: los tests (tests/migracion/revision3q.test.js) usan un `fetch` de mentira.
// ============================================================

import { conCuenta, sufijoDeCuenta, nombreConCuenta, enlaceConCuenta } from "./cuentasAnuncios.js";
import { localDe } from "./configIA.js";
import { json, error, cuerpo, noEncontrado } from "./respuesta.js";
import { difundir, firma } from "./vivo.js";
import { ahora, uuid } from "./ids.js";
import { graph, ErrorMeta, metaConfigurado } from "./meta.js";
import { ErrorAnuncios, conexionMeta, clienteYCuenta, mensajeAnuncios, pixelesConSalud } from "./anuncios.js";
import { crearAcceso, clientesPorAlertar, NO_NULO } from "./acceso.js";
import { avisar } from "./equipo.js";
import { llamarIA } from "./cerebro/ia.js";
import { anunciosEncendidos, anunciosDeRevision, anunciosDelCron, ponerAlDia, conPublicaciones } from "./enPauta.js";
import { creativoDe } from "../../src/lib/enPauta.js";
import { fechaEnZona, sumarDias, diasEntre } from "../../src/lib/agenda.js";
import { deMenores } from "../../src/lib/anuncios.js";
import { limpiarManual } from "../../src/lib/estratega.js";
import { limpiarNegocio, numeroMagicoDelCliente, repartoDeCanales, canalesDe, NOMBRE_CANAL } from "../../src/lib/numerosNegocio.js";
import { desajusteConLaFicha } from "../../src/lib/desajusteFicha.js";
import { efectosDeCambios } from "../../src/lib/efectoCambio.js";
import {
  revisar, q1DeCuenta, alertasGraves, comoDiagnostico, pedidoRevisionIA, limpiarEtapas, etapaDeNombre, rankingsDe,
  sumarFilas, cifras3q, agenciaDelInforme, VENTANAS, PRESET_VENTANA, ETAPAS_REVISION, DIAS_PARA_REVISAR,
} from "../../src/lib/tresQ.js";
import { alertasDelDia, alertasGravesDiarias, alertasDelPixel, alertasDeEventosDelPixel, eventosPorSemana, pixelesQueSeMiran, desdeDeLaSerie, DIAS_SERIE } from "../../src/lib/alertas3q.js";
import { kitVacio } from "../../src/lib/kitWhatsApp.js";
import { presupuestoDelMes, temporadaDelMes, idDelPlanDelMes } from "../../src/lib/planCiclo.js";
import { rechazoDelAnuncio } from "../../src/lib/rechazos.js";
import { planParaCrecer } from "../../src/lib/planCrecer.js";

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
const FIRMA = { userId: "sistema", nombre: "Revisión de campañas", color: "#1E90FF" };
const ID_META = /^\d{1,30}$/;
const miniatura = (u) => (u ? `/api/metricas/miniatura?u=${encodeURIComponent(u)}` : "");

// ------------------------------------------------------------
// La fila del cliente (números, etapas, cuándo se revisó, lo grave)
// ------------------------------------------------------------

/** La fila de `anuncios_clientes` del cliente, o null. */
const filaDelCliente = (acceso, clientId) => acceso.leerUno("anuncios_clientes", { client_id: clientId });

/** Cambia unas columnas de la fila del cliente (sólo esas: no pisa el informe ni los números); la crea si no hay. */
async function escribirFila(acceso, clientId, previa, cambios) {
  const t = ahora();
  if (previa) await acceso.actualizar("anuncios_clientes", { id: previa.id }, { ...cambios, updated_at: t });
  else await acceso.insertar("anuncios_clientes", { id: uuid(), client_id: clientId, ...cambios, created_at: t, updated_at: t });
}

/** El Manual de campañas del espacio, limpio (los umbrales 3Q y la tasa de cierre por defecto). */
async function manualDe(acceso) {
  const fila = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
  return limpiarManual(leerJSON(fila?.manual_campanas, {}));
}

/** Lo que la revisión necesita de UN número mágico (`numeroMagicoDelCliente`), sin las frases. */
const corto = (m) => ({ valor: m.valor, objetivo: m.objetivo, equilibrio: m.equilibrio, roasObjetivo: m.roasObjetivo, roasEquilibrio: m.roasEquilibrio, falta: m.falta });

/**
 * El número mágico del cliente como lo usa la revisión: el de cada TIPO de campaña (conversación, cliente potencial,
 * compra, clic único), todos de `numeroMagicoDelCliente` (lib/numerosNegocio.js), la MISMA función de la ficha, el
 * plan, el estratega y el aviso diario. `gasto`: lo gastado en 30 días, que sólo se ENSEÑA de referencia (decisión del
 * 14-nov: el presupuesto es el escrito o la inversión de la meta). `lectura`: el % de mensajes de la cuenta, para el
 * número de tráfico. `nombre` y `moneda`, para las frases. Pura.
 */
export function numerosDe(negocioGuardado, { tasaDefecto, gasto = 0, lectura = null, nombre = "", moneda = "USD" } = {}) {
  const negocio = limpiarNegocio(negocioGuardado);
  const op = { tasaDefecto, gastoMeta30: gasto > 0 ? gasto : null, nombre, moneda, lectura };
  const principal = numeroMagicoDelCliente(negocio, op);
  const conversacion = numeroMagicoDelCliente(negocio, { ...op, objetivoCampana: "mensajes" });
  const cliente = numeroMagicoDelCliente(negocio, { ...op, objetivoCampana: "clientes" });
  const compra = numeroMagicoDelCliente(negocio, { ...op, objetivoCampana: "ventas" });
  const clic = numeroMagicoDelCliente(negocio, { ...op, objetivoCampana: "trafico" });
  // Con los dos canales cada tipo de campaña ya sale del suyo (`numeroMagicoDelCliente` lo escoge): la conversación de
  // WhatsApp y la compra de la web. `destino: "ambos"` le dice a la revisión que juzgue cada campaña por su canal.
  const canales = negocio.dosCanales
    ? repartoDeCanales(negocio, { tasaDefecto }).map((r) => {
      const m = numeroMagicoDelCliente(negocio, { ...op, destino: r.canal, objetivoCampana: r.canal === "web" ? "ventas" : "mensajes" });
      return { ...r, numero: { ...corto(m), metrica: m.nombreMetrica, resultado: m.resultado, falta: m.falta, alarma: m.alarma } };
    })
    : null;
  return {
    destino: negocio.dosCanales ? "ambos" : negocio.destino,
    canales,
    numeros: { conversacion: corto(conversacion), cliente: corto(cliente), compra: corto(compra), clic: corto(clic) },
    // EL número del cliente (el de su destino), con todo lo que la pantalla explica.
    numero: {
      ...principal,
      metrica: principal.nombreMetrica,
      aceptable: principal.valor > 0 ? { valor: principal.valor, metrica: principal.nombreMetrica, de: principal.limitadoPor } : null,
    },
  };
}

// ------------------------------------------------------------
// Leer de Meta
// ------------------------------------------------------------

/** Lo que está ENCENDIDO (en marcha, en revisión o rechazado), no lo pausado ni lo archivado. */
const ENCENDIDO = JSON.stringify(["ACTIVE", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED", "IN_PROCESS", "WITH_ISSUES", "PENDING_BILLING_INFO"]);
const CAMPOS_CAMPANA = "id,name,status,effective_status,objective,daily_budget,lifetime_budget,created_time,updated_time";
const CAMPOS_CONJUNTO = "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal,created_time,updated_time";

/** Los de siempre (como el diagnóstico de antes), los nuevos del curso y los rankings (sólo por anuncio). */
const BASICOS = ["spend", "impressions", "reach", "frequency", "cpm", "cpc", "ctr", "clicks", "actions"];
export const CAMPOS_NUEVOS_3Q = Object.freeze([
  "unique_inline_link_clicks", "unique_inline_link_click_ctr", "cost_per_unique_inline_link_click",
  "video_avg_time_watched_actions", "video_thruplay_watched_actions",
]);
const RANKINGS = ["quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking"];
// La campaña con su objetivo: el costo «real» de la cuenta sale sólo de las que buscan conversaciones (o compras).
const IDS = { campaign: ["campaign_id", "objective"], adset: ["campaign_id", "adset_id"], ad: ["campaign_id", "adset_id", "ad_id"] };
const ESCALERA = { campaign: [CAMPOS_NUEVOS_3Q, []], adset: [CAMPOS_NUEVOS_3Q, []], ad: [[...CAMPOS_NUEVOS_3Q, ...RANKINGS], CAMPOS_NUEVOS_3Q, []] };

const rechazoDeCampo = (e) => e instanceof ErrorMeta && e.codigo === 100;

/** La serie diaria (src/lib/alertas3q.js): sin los campos nuevos, que no hacen falta y podrían rechazarse. */
const SERIE = {
  campaign: "campaign_id,campaign_name,objective,spend,impressions,clicks,inline_link_clicks,actions",
  ad: "ad_id,ad_name,adset_id,campaign_id,spend,impressions,clicks,inline_link_clicks,actions",
};

/**
 * La serie DIARIA de la cuenta a un nivel (`time_increment=1`) de `desde` a `hasta` (AAAA-MM-DD): una llamada. Es un
 * extra de la revisión: si Meta la rechaza o falla, null (y la revisión sigue sin las alertas del día a día).
 */
async function serieDiaria(env, token, act, nivel, desde, hasta) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !(hasta >= desde)) return null;
  try {
    const r = await graph(env, token, `/${act}/insights`, {
      params: { level: nivel, time_increment: 1, time_range: JSON.stringify({ since: desde, until: hasta }), fields: SERIE[nivel], limit: 1000 },
    });
    return r?.data ?? [];
  } catch (e) {
    if (!(e instanceof ErrorMeta)) console.error("revisión 3Q: la serie diaria", nivel, e);
    return null;
  }
}

/**
 * El presupuesto del mes del PLAN de campañas del cliente (el que mide el ritmo de gasto): la inversión de los números
 * del negocio (o la escrita en el plan del mes) y la temporada (con las fechas especiales del cliente y el calendario
 * del mes). Dos lecturas de D1. null sin números o si algo falla.
 */
async function presupuestoDelCliente(acceso, cliente, fila, manual, hoy) {
  try {
    const mes = hoy.slice(0, 7);
    const negocio = limpiarNegocio(leerJSON(fila?.negocio ?? "", {}));
    // Con los dos canales, el plan del segundo se guarda aparte: su inversión escrita también cuenta.
    const segundo = negocio.dosCanales ? (negocio.destino === "web" ? "whatsapp" : "web") : "";
    const [plan, cals, planSegundo] = await Promise.all([
      acceso.leerUno("planes_campana", { id: idDelPlanDelMes(cliente.id, mes) + sufijoDeCuenta(acceso) }),
      acceso.leerColumnas("calendars", ["offers", "promo_code", "campaign"], { client_id: cliente.id, year: Number(mes.slice(0, 4)), month: Number(mes.slice(5, 7)) - 1 }, "created_at asc", 1),
      segundo ? acceso.leerUno("planes_campana", { id: idDelPlanDelMes(cliente.id, mes, segundo) + sufijoDeCuenta(acceso) }) : null,
    ]);
    const ajustes = leerJSON(plan?.datos ?? "", {})?.ajustes ?? {};
    const calendario = cals[0] ? { offers: cals[0].offers ?? "", promoCode: cals[0].promo_code ?? "", campaign: cals[0].campaign ?? "" } : null;
    const temporada = temporadaDelMes({ mes, calendario, fechasEspeciales: leerJSON(cliente.fechas_especiales ?? "", null), hoy, local: await localDe(acceso) });
    return presupuestoDelMes({
      negocio: leerJSON(fila?.negocio ?? "", {}), numeros: { tasaDefecto: manual.tasaCierre, inversion: ajustes.inversion }, manual,
      reparto: leerJSON(fila?.reparto ?? "", null), mes, hoy, calendario, temporada, ajustes,
      inversionSegundo: leerJSON(planSegundo?.datos ?? "", {})?.ajustes?.inversion,
    });
  } catch (e) {
    console.error("revisión 3Q: el presupuesto del mes", cliente?.id, e);
    return null;
  }
}

/** Qué cuenta como resultado de la cuenta para las alertas del día a día: la compra en la web, la conversación si no. */
const resultadoDeLaCuenta = (destino) => (destino === "web" ? { tipo: "compra", nombreResultado: "compras" }
  : destino === "ambos" ? { tipo: "ambos", nombreResultado: "conversaciones" } : { tipo: "conversacion", nombreResultado: "conversaciones" });

/**
 * Una lista de lo encendido de la cuenta. Si Meta rechaza algo (#100), otra vez sin el filtro y sin `extra`. `prueba`:
 * un campo MÁS que se pide sólo en el primer intento (el píxel de cada conjunto): si Meta lo rechaza, se repite sin él
 * antes de soltar lo demás, para que un campo nuevo no se lleve por delante lo que ya se leía.
 */
async function listaEncendida(env, token, ruta, campos, extra = "", prueba = "") {
  const con = (x) => ({ fields: x ? `${campos},${x}` : campos, limit: 200, effective_status: ENCENDIDO });
  if (prueba) {
    try {
      return (await graph(env, token, ruta, { params: con(extra ? `${extra},${prueba}` : prueba) }))?.data ?? [];
    } catch (e) {
      if (!rechazoDeCampo(e)) throw e;
    }
  }
  try {
    return (await graph(env, token, ruta, { params: con(extra) }))?.data ?? [];
  } catch (e) {
    if (!rechazoDeCampo(e)) throw e;
    return (await graph(env, token, ruta, { params: { fields: campos, limit: 200 } }))?.data ?? [];
  }
}

/**
 * Los píxeles que USAN las campañas: el `promoted_object.pixel_id` de los conjuntos encendidos (viene en la misma lista
 * de conjuntos: ni una llamada más). Vacío si Meta no lo dio o ningún conjunto lleva píxel (los de WhatsApp no llevan).
 * SIN PROBAR contra Meta real: el campo se pide como dice su documentación.
 */
export const pixelesEnUso = (conjuntos) => [...new Set((conjuntos ?? []).filter(encendido).map((s) => String(s?.promoted_object?.pixel_id ?? "")).filter((id) => /^\d{1,30}$/.test(id)))];

/**
 * Las filas de /insights de la cuenta a un nivel y en una ventana. Baja por la escalera de campos si Meta rechaza
 * alguno (#100) y se acuerda del escalón (`estado`) para no repetir el fallo en las otras ventanas.
 */
async function insightsDe(env, token, act, nivel, ventana, estado) {
  const escalera = ESCALERA[nivel];
  for (let i = estado[nivel] ?? 0; i < escalera.length; i++) {
    try {
      const r = await graph(env, token, `/${act}/insights`, {
        params: { level: nivel, date_preset: PRESET_VENTANA[ventana], fields: [...IDS[nivel], ...BASICOS, ...escalera[i]].join(","), limit: 500 },
      });
      estado[nivel] = i;
      if (r?.paging?.next) estado.recortado = true;
      return r?.data ?? [];
    } catch (e) {
      if (!rechazoDeCampo(e) || i === escalera.length - 1) throw e;
    }
  }
  return [];
}

const MAX_RECHAZADOS = 10;
/**
 * El MOTIVO de los anuncios rechazados o con problemas (`ad_review_feedback` e `issues_info`), en UNA sola petición y
 * sólo si hay alguno: se le añade a cada anuncio de la lista (la explicación la arma src/lib/rechazos.js). Va aparte
 * de la lista de anuncios a propósito: si Meta no acepta esos campos, la lista sigue llegando y el aviso queda como
 * antes («el motivo está en el Ads Manager»). SIN PROBAR contra Meta real. Nunca lanza.
 */
export async function motivosDeRechazo(env, token, anuncios) {
  const rechazados = (anuncios ?? []).filter((a) => ["DISAPPROVED", "WITH_ISSUES"].includes(String(a?.effective_status ?? "").toUpperCase())).slice(0, MAX_RECHAZADOS);
  if (!rechazados.length) return;
  try {
    // Con el TEXTO del anuncio (para ordenar las causas probables con la frase exacta). Si Meta no acepta pedirlo
    // junto, se repite sin él: el motivo importa más que el texto.
    const ids = rechazados.map((a) => a.id).join(",");
    const r = await graph(env, token, "/", { params: { ids, fields: "ad_review_feedback,issues_info,creative{body,title}" } })
      .catch((e) => (rechazoDeCampo(e) ? graph(env, token, "/", { params: { ids, fields: "ad_review_feedback,issues_info" } }) : Promise.reject(e)));
    for (const a of rechazados) {
      const de = r?.[String(a.id)];
      if (!de) continue;
      if (de.ad_review_feedback) a.ad_review_feedback = de.ad_review_feedback;
      if (de.issues_info) a.issues_info = de.issues_info;
      if (de.creative?.body || de.creative?.title) a.textoRechazado = { cuerpo: String(de.creative.body ?? ""), titulo: String(de.creative.title ?? "") };
    }
  } catch (e) {
    console.error("revisión 3Q: el motivo de los rechazados", e?.message ?? e);
  }
}

/**
 * Lo que necesita la revisión de una cuenta: lo encendido (campañas, conjuntos y anuncios, éstos con su creativo), sus
 * cifras por nivel en 30, 14 y 7 días y, con `hoy`, la serie DIARIA por campaña (desde el 1 del mes o 14 días atrás) y
 * por anuncio (14 días). 14 llamadas (más una por escalón si Meta rechaza un campo). → { campanas, conjuntos, anuncios,
 * filas: { campaign: { 30, 14, 7 }, adset, ad }, diario: { campanas, anuncios } (null lo que no se pudo leer),
 * leidoCon, creativo, recortado }
 */
export async function leerCuenta(env, token, cuenta, { hoy = "" } = {}) {
  const act = cuenta.externo_id;
  const estado = {};
  const porNivel = async (nivel) => {
    const de30 = await insightsDe(env, token, act, nivel, 30, estado);
    const [de14, de7] = await Promise.all([14, 7].map((w) => insightsDe(env, token, act, nivel, w, estado)));
    return { 30: de30, 14: de14, 7: de7 };
  };
  const ayer = /^\d{4}-\d{2}-\d{2}$/.test(hoy) ? sumarDias(hoy, -1) : "";
  const [campanas, conjuntos, { anuncios, creativo }, fc, fs, fa, diaCampanas, diaAnuncios] = await Promise.all([
    listaEncendida(env, token, `/${act}/campaigns`, CAMPOS_CAMPANA),
    // Con el píxel de cada conjunto (`promoted_object`): con varios píxeles en la cuenta, se mira el que usan las campañas.
    listaEncendida(env, token, `/${act}/adsets`, CAMPOS_CONJUNTO, "learning_stage_info", "promoted_object"),
    // Con el creativo: qué publicación usa cada anuncio (worker/lib/enPauta.js), en la misma llamada.
    anunciosEncendidos(env, token, act, { filtro: ENCENDIDO }),
    porNivel("campaign"), porNivel("adset"), porNivel("ad"),
    ayer ? serieDiaria(env, token, act, "campaign", desdeDeLaSerie(hoy), ayer) : null,
    ayer ? serieDiaria(env, token, act, "ad", sumarDias(hoy, -DIAS_SERIE), ayer) : null,
  ]);
  await motivosDeRechazo(env, token, anuncios);
  const leidoCon = estado.campaign === 1 || estado.adset === 1 || estado.ad === 2 ? "basico" : estado.ad === 1 ? "sin-rankings" : "completo";
  return {
    campanas, conjuntos, anuncios, filas: { campaign: fc, adset: fs, ad: fa }, diario: { campanas: diaCampanas, anuncios: diaAnuncios },
    leidoCon, creativo, recortado: Boolean(estado.recortado),
  };
}

const encendido = (x) => String(x?.status ?? "").toUpperCase() === "ACTIVE";
const porCampo = (filas, campo) => new Map((filas ?? []).filter((f) => f?.[campo]).map((f) => [String(f[campo]), f]));
const ventanasDe = (mapas, id) => Object.fromEntries(VENTANAS.map((w) => [w, mapas[w].get(String(id)) ?? null]));

/** Lo leído de Meta con la forma que pide `revisar()` (src/lib/tresQ.js): las campañas encendidas con lo suyo. */
export function campanasParaRevisar(meta, cuenta, etapas = {}) {
  const mapa = (nivel, campo) => Object.fromEntries(VENTANAS.map((w) => [w, porCampo(meta.filas[nivel][w], campo)]));
  const mc = mapa("campaign", "campaign_id");
  const ms = mapa("adset", "adset_id");
  const ma = mapa("ad", "ad_id");
  const moneda = cuenta.moneda;
  return (meta.campanas ?? []).filter(encendido).slice(0, 25).map((c) => {
    const id = String(c.id);
    const nombre = c.name ?? "";
    const delNombre = etapaDeNombre(nombre);
    const manual = limpiarEtapas(etapas)[id];
    return {
      id, nombre, objetivo: c.objective ?? "", estado: c.effective_status ?? c.status ?? "", status: c.status ?? "",
      presupuestoDiario: deMenores(c.daily_budget, moneda), presupuestoTotal: deMenores(c.lifetime_budget, moneda),
      creada: c.created_time ?? "", actualizada: c.updated_time ?? "",
      etapa: delNombre || manual || "", etapaDe: delNombre ? "nombre" : manual ? "manual" : "",
      i: ventanasDe(mc, id),
      conjuntos: (meta.conjuntos ?? []).filter((s) => String(s.campaign_id) === id).slice(0, 20).map((s) => ({
        id: String(s.id), nombre: s.name ?? "", estado: s.effective_status ?? s.status ?? "", status: s.status ?? "",
        presupuestoDiario: deMenores(s.daily_budget, moneda), optimizacion: s.optimization_goal ?? "",
        aprendizaje: s.learning_stage_info?.status ?? "", creada: s.created_time ?? "", actualizada: s.updated_time ?? "",
        i: ventanasDe(ms, s.id),
      })),
      anuncios: (meta.anuncios ?? []).filter((a) => String(a.campaign_id) === id).slice(0, 40).map((a) => {
        const i = ventanasDe(ma, a.id);
        return {
          id: String(a.id), nombre: a.name ?? "", conjuntoId: String(a.adset_id ?? ""), estado: a.effective_status ?? a.status ?? "", status: a.status ?? "",
          creada: a.created_time ?? "", actualizada: a.updated_time ?? "",
          titulo: a.creative?.title ?? "", miniatura: miniatura(a.creative?.thumbnail_url), creativo: creativoDe(a.creative),
          // Lo que dice el anuncio (la tabla de comparar lo enseña junto a sus números); recortado: va en la fila guardada.
          texto: String(a.creative?.body ?? "").replace(/\s+/g, " ").trim().slice(0, 240),
          rankings: rankingsDe(i[7] ?? i[30]), i,
          ...(rechazoDelAnuncio(a) ? { rechazo: rechazoDelAnuncio(a) } : {}),
        };
      }),
    };
  });
}

/**
 * Lo que se cambió desde la aplicación en los últimos días (pausar, presupuesto…): `cambios` (id → fecha) y, para el
 * plan para crecer (src/lib/planCrecer.js), el ÚLTIMO cambio de presupuesto de cada conjunto con sus números
 * (`presupuestos`: id → { antes, despues, fecha }; los de antes del 28-dic no llevan número y no cuentan). Y `lista`:
 * lo pausado y los presupuestos cambiados, del más nuevo al más viejo, para decir a los 7–14 días si el cambio funcionó
 * (src/lib/efectoCambio.js). La misma lectura de D1 de siempre: ni una consulta más.
 */
async function cambiosDesdeLaApp(acceso, clientId, hoy) {
  const desde = sumarDias(hoy, -15);
  const filas = await acceso.leer("historial_anuncios", { client_id: clientId }, "created_at desc", 200);
  const cambios = {};
  const presupuestos = {};
  const lista = [];
  for (const h of filas) {
    const f = fechaEnZona(new Date(h.created_at));
    if (f < desde || !h.campana_id) continue;
    if (h.accion === "pausar" || h.accion === "presupuesto") {
      const d = leerJSON(h.detalle, {});
      lista.push({ id: String(h.campana_id), accion: h.accion, fecha: f, nombre: String(d?.nombre ?? "").slice(0, 120), antes: Number(d?.antes) || null, despues: Number(d?.despues) || null });
    }
    if (!cambios[h.campana_id] || cambios[h.campana_id] < f) cambios[h.campana_id] = f;
    // Vienen del más nuevo al más viejo: el primero de cada conjunto es el último cambio.
    if (h.accion === "presupuesto" && !presupuestos[h.campana_id]) {
      const d = leerJSON(h.detalle, {});
      if (Number(d?.antes) > 0 && Number(d?.despues) > 0) presupuestos[h.campana_id] = { antes: Number(d.antes), despues: Number(d.despues), fecha: f };
    }
  }
  return { cambios, presupuestos, lista };
}

/**
 * De lo que gastó en 30 días (esté encendido o ya en pausa), quién lo contiene: anuncio → su conjunto y su campaña;
 * conjunto → su campaña. Sale de las filas de /insights que ya se leyeron: así se sabe dónde mirar el efecto de algo que
 * se pausó (la lista de lo encendido ya no lo trae).
 */
export function padresDe(meta) {
  const padres = {};
  for (const f of meta?.filas?.adset?.[30] ?? []) if (f?.adset_id) padres[String(f.adset_id)] = { conjuntoId: "", campanaId: String(f.campaign_id ?? "") };
  for (const f of meta?.filas?.ad?.[30] ?? []) if (f?.ad_id) padres[String(f.ad_id)] = { conjuntoId: String(f.adset_id ?? ""), campanaId: String(f.campaign_id ?? "") };
  return padres;
}

// ------------------------------------------------------------
// La revisión de un cliente
// ------------------------------------------------------------

/**
 * La revisión 3Q de un cliente, entera. `marcar`: apunta que alguien la abrió (Mi día deja de pedirla). `costoMax`:
 * lo que alguien teclee para probar (el diagnóstico de antes); si no, el número mágico. `conIA`: la explicación.
 */
export async function revisionDelCliente(env, acceso, clientId, { marcar = false, costoMax = 0, conIA = false, hoy = fechaEnZona(new Date()) } = {}) {
  const { cliente, cuenta } = await clienteYCuenta(acceso, clientId);
  const conexion = await conexionMeta(env, acceso);
  if (conexion.faltan?.length) {
    throw new ErrorAnuncios(`Faltan los permisos de anuncios (${conexion.faltan.join(", ")}). El administrador lo arregla en Anuncios → Cuentas y campañas, con «Conceder permisos de anuncios».`, 409, { faltan: conexion.faltan });
  }
  const token = await conexion.token();
  const [fila, manual, { cambios, presupuestos, lista: cambiosHechos }, meta] = await Promise.all([
    filaDelCliente(acceso, cliente.id), manualDe(acceso), cambiosDesdeLaApp(acceso, cliente.id, hoy), leerCuenta(env, token, cuenta, { hoy }),
  ]);
  const presupuesto = await presupuestoDelCliente(acceso, cliente, fila, manual, hoy);
  const etapas = limpiarEtapas(leerJSON(fila?.etapas, {}));
  const total30 = cifras3q(sumarFilas(meta.filas.campaign[30]));
  const negocioDelCliente = limpiarNegocio(leerJSON(fila?.negocio, {}));
  const { destino, numeros, numero, canales } = numerosDe(leerJSON(fila?.negocio, {}), {
    tasaDefecto: manual.tasaCierre, gasto: total30?.gasto ?? 0, lectura: { pctMensajes: total30?.pctMensajes ?? null }, nombre: cliente.name ?? "", moneda: cuenta.moneda,
  });
  const escrito = Number(costoMax) > 0 ? Number(costoMax) : 0;
  const r = revisar(campanasParaRevisar(meta, cuenta, etapas), {
    numeros, umbrales: manual.umbrales3q, moneda: cuenta.moneda, hoy, cambios, cuenta: cuenta.externo_id, destino, costoMax: escrito,
  });
  const salida = {
    cliente: { id: cliente.id, nombre: cliente.name ?? "" },
    cuenta: { nombre: cuenta.nombre, externoId: cuenta.externo_id, moneda: cuenta.moneda, zona: cuenta.zona_horaria },
    hoy,
    // Para «Revisar la página / el WhatsApp» (src/lib/revisarDestino.js): qué clase de negocio es, por dónde vende y si
    // ya tiene su kit de WhatsApp. Sale de la fila que ya se leyó; no se manda ningún número del negocio de más.
    negocio: { tipo: negocioDelCliente.tipo ?? "", destino: negocioDelCliente.destino ?? "" },
    kitWhatsApp: !kitVacio(leerJSON(fila?.kit_whatsapp, null)),
    // ¿Lo que hacen las campañas coincide con la ficha? (src/lib/desajusteFicha.js). Sólo avisa: no cambia nada.
    desajuste: desajusteConLaFicha({ canales: canalesDe(negocioDelCliente), campanas: r.campanas }),
    // ¿Funcionó lo que se cambió desde aquí hace 7–14 días? (src/lib/efectoCambio.js). Con las ventanas ya leídas.
    efectos: efectosDeCambios({ cambios: cambiosHechos, campanas: r.campanas, padres: padresDe(meta), hoy, moneda: cuenta.moneda }),
    numero,
    numeros,
    q1Cuenta: q1DeCuenta(meta.filas.campaign, { destino: destino === "ambos" ? "whatsapp" : destino, numeros, mixto: destino === "ambos" }),
    // Con los dos canales: la Q1 de cada uno (sólo con sus campañas) y lo que le toca a cada uno del presupuesto.
    ...(destino === "ambos" ? {
      q1Canales: Object.fromEntries(["whatsapp", "web"].map((c) => [c, { ...q1DeCuenta(meta.filas.campaign, { destino: c, numeros, mixto: true }), nombre: NOMBRE_CANAL[c] }])),
      canales,
    } : {}),
    ...r,
    etapas: ETAPAS_REVISION,
    revisadaAntes: fila?.revisada_at ?? null,
    leidoCon: meta.leidoCon,
    leidoCreativo: meta.creativo,
    recortado: meta.recortado,
    avisoLectura: meta.leidoCon === "basico"
      ? "Meta no dio las métricas nuevas (clics únicos, tiempo de reproducción): la Q2 va con las de siempre."
      : meta.leidoCon === "sin-rankings" ? "Meta no dio los rankings de calidad de los anuncios." : "",
    avisoCreativo: meta.creativo === "sin-dato" ? "Meta no dijo qué publicación usa cada anuncio: «En pauta» sigue con lo de la última lectura." : "",
    // Lo de antes (el diagnóstico): lo aceptable y de dónde salió.
    costoMax: escrito || numero.aceptable?.valor || 0,
    // Sin número mágico ya no se compara con el promedio del mes («promedio» queda por las pantallas de antes).
    origenCosto: escrito ? "escrito" : numero.aceptable ? "numero-magico" : "sin-numero",
    explicacion: "",
    avisoIA: null,
  };
  // Lo que se ve DÍA A DÍA (src/lib/alertas3q.js): el ritmo de gasto frente al plan, el destino, el CPM, los anuncios que
  // se cansan y el formato que se lleva casi todo.
  salida.presupuestoMes = presupuesto;
  // El plan para crecer: los «súbele un 20 %» de la revisión, ordenados en cuatro semanas, con techo y frenos.
  salida.crecer = planParaCrecer({ campanas: r.campanas, umbrales: r.umbrales, hoy, moneda: cuenta.moneda, presupuestos, presupuestoMes: presupuesto });
  salida.alertasDia = alertasDelDia({
    campanasDia: meta.diario.campanas, anunciosDia: meta.diario.anuncios, revision: salida, presupuesto, hoy, moneda: cuenta.moneda, ...resultadoDeLaCuenta(destino),
  });
  // La salud del píxel, si vende por la web (una llamada más): que exista, que avise y que registre compras.
  if (destino === "web" || destino === "ambos") {
    const qWeb = destino === "ambos" ? salida.q1Canales?.web : salida.q1Cuenta;
    try {
      const pixeles = await pixelesConSalud(env, token, cuenta);
      // Con varios píxeles en la cuenta se mira el que USAN las campañas; si no se sabe cuál es, se dice (`aviso`).
      const enUso = pixelesEnUso(meta.conjuntos);
      const mirados = pixelesQueSeMiran({ pixeles, enUso });
      salida.pixel = { pixeles, leido: true, enUso: mirados.sabe ? mirados.mirados.map((p) => String(p.id)) : [], aviso: mirados.aviso };
      const delPixel = alertasDelPixel({ web: true, pixeles, enUso, web7: { gasto: qWeb?.ventanas?.[7]?.gasto ?? 0, compras: qWeb?.ventanas?.[7]?.compras ?? 0 }, costoCompra: numeros.compra?.valor ?? 0, moneda: cuenta.moneda });
      salida.alertasDia = [...delPixel, ...salida.alertasDia];
    } catch (e) {
      salida.pixel = { pixeles: [], leido: false, error: mensajeAnuncios(e) };
    }
    // El píxel POR EVENTO: los últimos 7 días frente a los 7 anteriores, de la serie diaria por campaña que ya se leyó
    // (ni una llamada más). Si el píxel no existe o está callado, eso ya lo dice todo.
    if (!salida.alertasDia.some((a) => a.tipo === "pixel-sin" || a.tipo === "pixel-callado")) {
      const porEvento = alertasDeEventosDelPixel({ web: true, semanas: eventosPorSemana(meta.diario.campanas, hoy, { desde: desdeDeLaSerie(hoy) }), moneda: cuenta.moneda });
      salida.alertasDia = [...porEvento, ...salida.alertasDia];
    }
  }
  salida.avisoDia = meta.diario.campanas === null ? "Meta no dio la serie de cada día: sin las alertas del día a día (el ritmo de gasto, el destino, el CPM)." : "";
  if (conIA) {
    try {
      const ia = await llamarIA(env, acceso, cliente, { prompt: pedidoRevisionIA({ marca: cliente.name, revision: salida }), salida: 1500, funcion: "diagnóstico de campañas" });
      salida.explicacion = String(ia.texto ?? "").trim().slice(0, 3000);
    } catch (e) {
      // La explicación es un extra: sin ella, la revisión sigue valiendo.
      salida.avisoIA = e.message;
    }
  }
  // Qué publicación del calendario es cada anuncio (worker/lib/enPauta.js). Es un extra: si falla, la revisión sigue.
  let pauta = null;
  try {
    pauta = await ponerAlDia(acceso, cliente.id, {
      anuncios: anunciosDeRevision(salida), previo: fila?.en_pauta, creativo: meta.creativo, cuenta: cuenta.externo_id, moneda: cuenta.moneda,
      referencia: numero.valor ?? null, hoy,
    });
    conPublicaciones(salida, pauta.porAnuncio);
  } catch (e) {
    console.error("revisión 3Q: qué publicación es cada anuncio", cliente.id, e);
  }
  // Qué ángulo del estudio lleva cada anuncio, para decir qué duda responde el mejor (src/lib/porQueGano.js). Un extra.
  try {
    const { dudasDeLosAnuncios } = await import("./dudasAnuncios.js");
    salida.mensajes = await dudasDeLosAnuncios(acceso, cliente.id, salida.campanas.flatMap((c) => c.anuncios ?? []), fila?.cuadro);
  } catch (e) {
    console.error("revisión 3Q: qué duda responde cada anuncio", cliente.id, e);
  }
  const aEscribir = { ...(pauta?.cambios ?? {}), ...(marcar ? { revisada_at: ahora() } : {}) };
  if (Object.keys(aEscribir).length) await escribirFila(acceso, cliente.id, fila, aEscribir);
  return salida;
}

/**
 * Las cuentas asignadas del espacio, la primera de cada cliente delante. `cual`: qué cuenta es ({ cuentaId, cuentaNombre }),
 * sólo si ese cliente tiene varias; con una, {} (y la lista queda como siempre).
 */
async function cuentasAsignadas(acceso) {
  const filas = await acceso.leerColumnas("cuentas_anuncios", ["client_id", "externo_id", "nombre", "moneda", "clave"], { client_id: NO_NULO }, "clave asc, created_at asc, id asc");
  const cuantas = new Map();
  for (const c of filas) cuantas.set(c.client_id, (cuantas.get(c.client_id) ?? 0) + 1);
  return filas.map((c) => ({ ...c, cual: cuantas.get(c.client_id) > 1 ? { cuentaId: c.externo_id, cuentaNombre: c.nombre ?? "" } : {} }));
}

/** Para Mi día: los clientes con cuenta publicitaria cuya última revisión tiene 6 días o más (o nunca). Dos lecturas. */
export async function pendientesDeRevisar(acceso, { hoy = fechaEnZona(new Date()) } = {}) {
  const cuentas = await cuentasAsignadas(acceso);
  const ids = [...new Set(cuentas.map((c) => c.client_id))];
  if (!ids.length) return [];
  const [filas, deCuentas] = await Promise.all([
    acceso.leerVarios("anuncios_clientes", ["client_id", "revisada_at"], "client_id", ids),
    cuentas.some((c) => c.clave) ? acceso.leerColumnas("anuncios_cuentas", ["client_id", "cuenta_id", "revisada_at"]) : [],
  ]);
  const cuando = new Map([...filas.map((f) => [`${f.client_id}|`, f.revisada_at]), ...deCuentas.map((f) => [`${f.client_id}|${f.cuenta_id}`, f.revisada_at])]);
  return cuentas
    .map((c) => {
      const r = cuando.get(`${c.client_id}|${c.clave}`) ?? null;
      return { clientId: c.client_id, revisadaAt: r, dias: r ? diasEntre(fechaEnZona(new Date(r)), hoy) : null, ...c.cual };
    })
    .filter((p) => p.dias === null || p.dias >= DIAS_PARA_REVISAR);
}

const ORDEN_ESTADO = Object.freeze({ mal: 0, error: 1, revisar: 2, bien: 3, "sin-cuenta": 4 });

/**
 * «Anuncios» de la agencia: cada cliente con cuenta publicitaria o con números del negocio, con su número mágico, lo
 * grave del último repaso diario (el cron, `alertasDelCliente`: los textos, el gasto de 7 días) y cuándo se revisó.
 * Sólo D1, sin Meta: con diez clientes, leer las cuentas serían cientos de llamadas. Lo peor arriba.
 * estado: mal (algo grave) · error (el repaso no pudo leer Meta) · revisar (sin revisar hace DIAS_PARA_REVISAR días o
 * nunca) · bien · sin-cuenta (tiene números pero no cuenta asignada).
 */
export async function resumenDeLaAgencia(acceso, { hoy = fechaEnZona(new Date()) } = {}) {
  const [clientes, cuentas, filas, manual, deCuentas] = await Promise.all([
    acceso.leerColumnas("clients", ["id", "name"], {}, "created_at asc"),
    cuentasAsignadas(acceso),
    acceso.leerColumnas("anuncios_clientes", ["client_id", "negocio", "revisada_at", "alertas"], {}, "created_at asc"),
    manualDe(acceso),
    acceso.leerColumnas("anuncios_cuentas", ["client_id", "cuenta_id", "revisada_at", "alertas"]),
  ]);
  const cuentasDe = new Map();
  for (const c of cuentas) cuentasDe.set(c.client_id, [...(cuentasDe.get(c.client_id) ?? []), c]);
  // Lo de cada cuenta que no es la primera (0111): su propia revisión y su propio repaso.
  const corre = new Map(deCuentas.map((f) => [`${f.client_id}|${f.cuenta_id}`, f]));
  const filaDe = new Map(filas.map((f) => [f.client_id, f]));
  const salida = [];
  for (const [c, cuenta] of clientes.flatMap((x) => (cuentasDe.get(x.id) ?? [null]).map((k) => [x, k]))) {
    const delCliente = filaDe.get(c.id) ?? null;
    const negocio = leerJSON(delCliente?.negocio, {});
    const fila = cuenta?.clave ? corre.get(`${c.id}|${cuenta.clave}`) ?? null : delCliente;
    if (!cuenta && !Object.keys(negocio).length) continue;
    const moneda = cuenta?.moneda || "USD";
    const { numero } = numerosDe(negocio, { tasaDefecto: manual.tasaCierre, nombre: c.name ?? "", moneda });
    const a = leerJSON(fila?.alertas, {});
    const graves = Array.isArray(a.claves) ? a.claves.length : 0;
    const revisadaAt = fila?.revisada_at ?? null;
    const dias = revisadaAt ? diasEntre(fechaEnZona(new Date(revisadaAt)), hoy) : null;
    const estado = !cuenta ? "sin-cuenta" : a.error ? "error" : graves > 0 ? "mal" : dias === null || dias >= DIAS_PARA_REVISAR ? "revisar" : "bien";
    salida.push({
      clientId: c.id, nombre: c.name ?? "", estado,
      cuenta: cuenta ? { nombre: cuenta.nombre ?? "", moneda } : null, ...(cuenta?.cual ?? {}),
      numero: numero.valor > 0 ? { valor: numero.valor, metrica: numero.metrica ?? "" } : null,
      revisadaAt, diasSinRevisar: dias,
      repaso: { fecha: a.fecha ?? null, graves, textos: Array.isArray(a.textos) ? a.textos.slice(0, 5) : [], error: a.error ?? "" },
      gasto7: Number.isFinite(a.gasto7) ? a.gasto7 : null,
    });
  }
  return salida.sort((x, y) => ORDEN_ESTADO[x.estado] - ORDEN_ESTADO[y.estado] || x.nombre.localeCompare(y.nombre, "es"));
}

/**
 * Lo que ve SÓLO la agencia en el informe de anuncios de un mes: el % de mensajes, el CTR único y el número mágico
 * frente al costo real (src/lib/tresQ.js, `agenciaDelInforme`). `total`: la fila del mes de la cuenta. null sin ella.
 */
export async function agenciaDelMes(acceso, clientId, total, { campanas = null } = {}) {
  if (!total) return null;
  const [fila, manual] = await Promise.all([filaDelCliente(acceso, clientId), manualDe(acceso)]);
  const { destino, numeros } = numerosDe(leerJSON(fila?.negocio, {}), { tasaDefecto: manual.tasaCierre, gasto: Number(total.spend) || 0 });
  // El costo real sólo de las campañas de mensajes (o de ventas en la web), si llegan las del mes.
  return agenciaDelInforme(total, { numeros, destino, umbrales: manual.umbrales3q, campanas });
}

// ------------------------------------------------------------
// Las rutas (las despacha worker/rutas/anuncios.js)
// ------------------------------------------------------------

/** GET|POST /clientes/:c/revision y PUT /clientes/:c/etapas. */
export async function rutasRevision(req, env, { acceso, usuario, clientId, sub, metodo }) {
  if (sub === "etapas" && metodo === "PUT") {
    const { cliente } = await clienteYCuenta(acceso, clientId, { exigirCuenta: false });
    const b = (await cuerpo(req)) ?? {};
    const campanaId = String(b.campanaId ?? "");
    const etapa = String(b.etapa ?? "");
    if (!ID_META.test(campanaId)) return error("Falta la campaña.");
    if (etapa && !ETAPAS_REVISION.some((e) => e.id === etapa)) return error("Esa etapa no existe.");
    const fila = await filaDelCliente(acceso, cliente.id);
    const etapas = limpiarEtapas(leerJSON(fila?.etapas, {}));
    if (etapa) etapas[campanaId] = etapa;
    else delete etapas[campanaId];
    await escribirFila(acceso, cliente.id, fila, { etapas: JSON.stringify(etapas) });
    difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ etapas });
  }
  if (sub === "revision" && (metodo === "GET" || metodo === "POST")) {
    const b = metodo === "POST" ? ((await cuerpo(req)) ?? {}) : {};
    // Quien sólo mira (sólo lectura) la ve, pero no cuenta como revisada: no es quien la puede cambiar.
    const r = await revisionDelCliente(env, acceso, clientId, { marcar: !usuario?.soloLectura, conIA: b.conIA === true, costoMax: b.costoMax });
    return json(r);
  }
  return noEncontrado("Ruta");
}

/** POST /clientes/:c/diagnostico: la revisión con la forma del diagnóstico de antes (hallazgos y su resumen). */
export async function rutaDiagnostico(req, env, { acceso, usuario, clientId }) {
  const b = (await cuerpo(req)) ?? {};
  const r = await revisionDelCliente(env, acceso, clientId, { marcar: !usuario?.soloLectura, conIA: b.conIA === true, costoMax: b.costoMax });
  return json({ ...comoDiagnostico(r), moneda: r.cuenta.moneda, costoMax: r.costoMax, origenCosto: r.origenCosto, explicacion: r.explicacion, avisoIA: r.avisoIA, revision: r });
}

/** GET /revision/pendientes (Mi día): `{ pendientes: [{ clientId, revisadaAt, dias }] }`. Los nombres los pone la pantalla. */
export async function rutasRevisionGlobal(req, env, { acceso, accion, metodo }) {
  if (accion === "agencia" && metodo === "GET") return json({ clientes: await resumenDeLaAgencia(acceso), cada: DIAS_PARA_REVISAR });
  if (accion === "pendientes" && metodo === "GET") return json({ pendientes: await pendientesDeRevisar(acceso), cada: DIAS_PARA_REVISAR });
  return noEncontrado("Ruta");
}

// ------------------------------------------------------------
// El cron: lo GRAVE de un cliente, una vez al día
// ------------------------------------------------------------

/** A quién le llega lo grave de un cliente: el equipo que lo ve (no quien sólo mira). */
async function destinatarios(acceso, clientId) {
  const miembros = await acceso.leer("memberships", {}, "created_at asc");
  return miembros
    .filter((m) => !m.solo_lectura)
    .filter((m) => {
      const lista = leerJSON(m.clientes, null);
      return !Array.isArray(lista) || lista.map(String).includes(String(clientId));
    })
    .map((m) => m.user_id);
}

/**
 * Lo grave de UN cliente: seis lecturas de Meta (las campañas con lo de ayer, los anuncios encendidos con su creativo,
 * lo de 7 días por campaña, lo de cada anuncio en 7 y 30 días y la serie diaria por campaña), lo nuevo a la campana y el apunte en `alertas` (y,
 * en la misma sentencia, «En pauta»: worker/lib/enPauta.js). → cuántos avisos.
 */
export async function alertasDelCliente(env, acceso, clientId, { hoy = fechaEnZona(new Date()) } = {}) {
  const fila = await filaDelCliente(acceso, clientId);
  const previas = leerJSON(fila?.alertas, {});
  const apuntar = (datos, extra = {}) => escribirFila(acceso, clientId, fila, { alertas: JSON.stringify({ fecha: hoy, ...datos }), ...extra });
  try {
    const { cliente: fichaCliente, cuenta } = await clienteYCuenta(acceso, clientId);
    // Con varias cuentas, el aviso dice de cuál es: «Feria del Lente (FDL - Oeste): …».
    const cliente = { ...fichaCliente, name: nombreConCuenta(acceso, fichaCliente.name ?? "") };
    const conexion = await conexionMeta(env, acceso);
    if (conexion.faltan?.length) {
      await apuntar({ claves: [], error: "Faltan los permisos de anuncios." });
      return 0;
    }
    const token = await conexion.token();
    const act = cuenta.externo_id;
    // Lo de cada anuncio en 7 y 30 días sólo lo necesita «En pauta» (worker/lib/enPauta.js): si falla, lo grave sigue.
    const deAnuncios = (preset) => graph(env, token, `/${act}/insights`, {
      params: { level: "ad", date_preset: preset, fields: "ad_id,adset_id,campaign_id,spend,impressions,reach,clicks,actions,action_values", limit: 500 },
    });
    const ayer = sumarDias(hoy, -1);
    const [campanas, { anuncios, creativo }, semana, manual, [de7, de30], diaCampanas] = await Promise.all([
      graph(env, token, `/${act}/campaigns`, { params: { fields: "id,name,status,effective_status,objective,created_time,insights.date_preset(yesterday){spend}", limit: 200, effective_status: ENCENDIDO } }),
      // Todos los encendidos con su creativo (los rechazados los escoge `alertasGraves`): la misma lista que la revisión.
      anunciosEncendidos(env, token, act, { filtro: ENCENDIDO }),
      graph(env, token, `/${act}/insights`, { params: { level: "campaign", date_preset: "last_7d", fields: "campaign_id,campaign_name,spend,actions", limit: 500 } }),
      manualDe(acceso),
      Promise.allSettled([deAnuncios("last_7d"), deAnuncios("last_30d")]),
      // La serie diaria por campaña (una llamada): el destino roto, el gasto muy adelantado al plan y el píxel por
      // evento. Va 14 días atrás (antes, 4) para tener los 7 días anteriores SIN otra llamada: la misma, con más filas.
      serieDiaria(env, token, act, "campaign", desdeDeLaSerie(hoy), ayer),
    ]);
    // El MISMO número mágico de la revisión y la ficha (sin ajuste por etapa: decisión del 14-nov).
    const { destino, numero, numeros } = numerosDe(leerJSON(fila?.negocio, {}), { tasaDefecto: manual.tasaCierre, nombre: cliente.name ?? "", moneda: cuenta.moneda });
    let pauta = null;
    if (de7.status === "fulfilled" && de30.status === "fulfilled") {
      try {
        const lista = anunciosDelCron({
          campanas: campanas?.data ?? [], anuncios, filas7: de7.value?.data ?? [], filas30: de30.value?.data ?? [],
          etapas: limpiarEtapas(leerJSON(fila?.etapas, {})), destino, cuenta: act,
        });
        pauta = await ponerAlDia(acceso, clientId, { anuncios: lista, previo: fila?.en_pauta, creativo, cuenta: act, moneda: cuenta.moneda, referencia: numero.valor ?? null, hoy });
      } catch (e) {
        console.error("revisión 3Q, cron: qué publicación es cada anuncio", clientId, e);
      }
    }
    // El motivo de lo rechazado (una petición, sólo si hay algún rechazado): el aviso sale ya explicado.
    await motivosDeRechazo(env, token, anuncios);
    const graves = alertasGraves({
      campanas: (campanas?.data ?? []).map((c) => ({ ...c, ayer: c.insights?.data?.[0]?.spend ?? 0 })),
      anuncios,
      semana: semana?.data ?? [],
      numero: numero.valor ?? 0, numeros,
      destino, hoy, nombre: cliente.name ?? "", moneda: cuenta.moneda, umbrales: manual.umbrales3q,
    });
    // Lo grave del día a día (src/lib/alertas3q.js): el destino roto y el gasto más de un 30 % adelantado al plan.
    if (Array.isArray(diaCampanas) && diaCampanas.length) {
      const presupuesto = await presupuestoDelCliente(acceso, cliente, fila, manual, hoy);
      graves.push(...alertasGravesDiarias({ filas: diaCampanas, presupuesto, hoy, moneda: cuenta.moneda, nombre: cliente.name ?? "", ...resultadoDeLaCuenta(destino) }));
    }
    // El píxel que no existe o se calló, si vende por la web (una llamada; si falla, lo demás sigue).
    if (destino === "web" || destino === "ambos") {
      const aLaCampana = (a) => ({ clave: a.clave, tipo: a.tipo, texto: `${cliente.name ?? "Un cliente"}: ${a.titulo.charAt(0).toLowerCase()}${a.titulo.slice(1)}. ${a.pasos[0]}` });
      let delPixel = [];
      try {
        delPixel = alertasDelPixel({ web: true, pixeles: await pixelesConSalud(env, token, cuenta) }).filter((x) => x.grave);
        graves.push(...delPixel.map(aLaCampana));
      } catch (e) {
        console.error("revisión 3Q, cron: el píxel", clientId, e?.message ?? e);
      }
      // Un evento que se hunde (los 7 días frente a los 7 anteriores), de la misma serie diaria: sin llamadas de más.
      if (!delPixel.length) {
        const porEvento = alertasDeEventosDelPixel({ web: true, semanas: eventosPorSemana(diaCampanas, hoy, { desde: desdeDeLaSerie(hoy) }), moneda: cuenta.moneda });
        graves.push(...porEvento.filter((x) => x.grave).map(aLaCampana));
      }
    }
    // Lo que ya se avisó la última vez no se repite cada día: sigue en la revisión.
    const yaAvisadas = new Set(Array.isArray(previas.claves) ? previas.claves : []);
    const nuevas = graves.filter((g) => !yaAvisadas.has(g.clave));
    let avisados = 0;
    if (nuevas.length) {
      const para = await destinatarios(acceso, clientId);
      const enlace = enlaceConCuenta(acceso, `/cliente/${encodeURIComponent(clientId)}/resultados/anuncios`);
      for (const g of nuevas.slice(0, 5)) avisados += await avisar(env, acceso, { para, tipo: "campanas", texto: g.texto, enlace, por: FIRMA });
    }
    // Los textos y el gasto de 7 días, para el resumen de la agencia (Anuncios, `resumenDeLaAgencia`): sin leer Meta otra vez.
    const gasto7 = Math.round((semana?.data ?? []).reduce((a, f) => a + (Number(f.spend) || 0), 0) * 100) / 100;
    await apuntar({
      claves: graves.map((g) => g.clave).slice(0, 100), avisos: nuevas.length,
      textos: graves.map((g) => String(g.texto ?? "").slice(0, 300)).slice(0, 10), gasto7, moneda: cuenta.moneda,
    }, pauta?.cambios ?? {});
    return avisados;
  } catch (e) {
    if (!(e instanceof ErrorAnuncios || e instanceof ErrorMeta)) console.error("revisión 3Q, cron:", clientId, e);
    await apuntar({ claves: Array.isArray(previas.claves) ? previas.claves : [], error: String(e instanceof ErrorMeta || e instanceof ErrorAnuncios ? mensajeAnuncios(e) : e?.message ?? e).slice(0, 300) }).catch(() => {});
    return 0;
  }
}

/**
 * El paso del cron: desde las 7:00 de Panamá, el cliente con cuenta publicitaria más atrasado en su repaso de hoy.
 * Uno por vuelta. → 1 si hizo algo, 0 si no había nada.
 */
export async function revision3qPendiente(env, momento = new Date()) {
  if (!metaConfigurado(env)) return 0;
  const horaPanama = (momento.getUTCHours() + 19) % 24;
  if (horaPanama < 7) return 0;
  const hoy = fechaEnZona(momento);
  const [siguiente] = await clientesPorAlertar(env.DB, hoy, 1);
  if (!siguiente) return 0;
  const { acceso } = await conCuenta(crearAcceso(env.DB, siguiente.owner_id), siguiente.client_id, siguiente.cuenta);
  await alertasDelCliente(env, acceso, siguiente.client_id, { hoy });
  return 1;
}
