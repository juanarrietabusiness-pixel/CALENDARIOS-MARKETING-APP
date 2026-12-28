// ============================================================
// «Lo mejor» por RUBRO, en el servidor (0103)
//
// Descubre lo que está en tendencia del rubro de un cliente sin que nadie
// escoja cuentas, y SIN PAÍS (el objetivo es ver lo más creativo para
// recrearlo; las cuentas locales van en Inspiración). Una VUELTA de un cliente
// busca UNA palabra —la que toca: rota— en lo que tenga encendido:
//
//   TikTok     Scrape Creators, los videos con más me gusta      1 crédito
//   Anuncios   Scrape Creators, los activos con más alcance      1 crédito
//   Instagram  los hashtags por la API de Meta (`top_media`)     gratis
//              y, si Meta no da ese permiso o no hay Instagram
//              conectado, la búsqueda de reels de Scrape Creators 1 crédito
//
// NACE APAGADO en cada cliente: nada gasta sin que alguien lo encienda. Cada
// cuánto (semana, quincena, mes) lo dice el cliente o, si no, el espacio. El
// cron hace una vuelta de UN cliente por invocación, dentro del tope semanal de
// créditos del espacio (el mismo de siempre). La misma palabra buscada por dos
// clientes del espacio en la misma semana se paga una vez (la caché).
//
// Sólo entra lo DESTACADO (src/lib/rubro.js, `soloVirales`): lo demás ensucia.
// Los anuncios van a `lo_mejor_anuncios` (filtro `rubro:<cliente>`); TikTok e
// Instagram, a `rubro_piezas`. «Lo mejor» los enseña como «Tendencia del rubro».
//
// NADA de esto se ha probado contra Meta ni contra Scrape Creators reales: los
// tests hablan con un `fetch` de mentira que contesta como su documentación.
// «Probar hashtags» (y la primera vuelta de verdad) es la comprobación.
// ============================================================

import { ahora } from "./ids.js";
import { difundir } from "./vivo.js";
import { crearAcceso, rubrosPendientes } from "./acceso.js";
import { graph, ErrorMeta, mensajeMeta } from "./meta.js";
import { cuentaDesde, ErrorCompetencia } from "./competencia.js";
import { llamarIA, ErrorIA } from "./cerebro/ia.js";
import {
  scConfigurado, consultarSC, buscarAnunciosSC, ErrorSC, creditosDeLaSemana, marcarLleno, cambiarAjustesSC, ajustesSC,
} from "./scrapeCreators.js";
import { videosDeRespuesta } from "../../src/lib/scrapeCreators.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { semanaDe } from "../../src/lib/loMejor.js";
import {
  CADA_RUBRO, CADA_POR_DEFECTO, cadaDe, ajustesDeRubro, limpiarPalabrasRubro, limpiarHashtagsRubro, losQueTocan, palabraQueToca,
  creditosPorVuelta, soloVirales, MINIMO_VIRAL, POR_BUSQUEDA, HASHTAGS_POR_VUELTA, DIAS_RUBRO, piezaDeHashtagMeta, piezaDeInstagramSC,
  pedidoTikTokRubro, pedidoInstagramRubro, consultaAnunciosRubro, hashtagLimpio, pedidoDePalabras, leerPalabrasIA, aprender, gustosLimpios,
} from "../../src/lib/rubro.js";

const DIA = 86_400_000;
const SISTEMA = { userId: "sistema", nombre: "Lo mejor", color: "", tab: null };
/** Una búsqueda del rubro vale seis días: la misma palabra de otro cliente del espacio esa semana no se paga otra vez. */
const HORAS_RUBRO = 24 * 6;
const CAMPOS_HASHTAG = "id,caption,media_type,media_url,permalink,like_count,comments_count,timestamp,children{media_type,media_url}";

export class ErrorRubro extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

/** El filtro con el que se guardan los anuncios del rubro de un cliente en `lo_mejor_anuncios`. */
export const filtroDeRubro = (clienteId) => `rubro:${clienteId}`;

/** Cada cuánto se busca en el espacio si el cliente no dice otra cosa. */
const generalDe = (ajustes) => (CADA_RUBRO.some((c) => c.id === ajustes?.rubro_cada) ? ajustes.rubro_cada : CADA_POR_DEFECTO);

/** Lo del rubro de un cliente, para la pantalla. */
export async function rubroDe(env, acceso, clienteId) {
  const [fila, ajustes, creditos, piezas] = await Promise.all([
    acceso.leerUno("rubro_ajustes", { id: clienteId }).catch(() => null),
    ajustesSC(acceso),
    creditosDeLaSemana(acceso).catch(() => null),
    acceso.leerColumnas("rubro_piezas", ["id"], { client_id: clienteId }, "id asc", 500).then((f) => f.length).catch(() => 0),
  ]);
  const general = generalDe(ajustes);
  const a = ajustesDeRubro(fila, general);
  const hashtagsMeta = String(ajustes?.ig_hashtags ?? "");
  const cada = cadaDe(a.cada, general);
  return {
    ...a, general, hashtagsMeta, sc: scConfigurado(env), piezas,
    palabraQueToca: palabraQueToca(a), creditosPorVuelta: creditosPorVuelta(a, hashtagsMeta),
    proximaAt: a.activo && a.leidoAt ? new Date(Date.parse(a.leidoAt) + cada.dias * DIA).toJSON() : null,
    creditos: creditos ? { total: creditos.total, tope: creditos.tope } : null,
  };
}

/** Guarda lo que cambió del rubro de un cliente. Sólo lo que viene; lo demás se queda. */
export async function guardarRubro(env, acceso, clienteId, cambios = {}) {
  const previa = await acceso.leerUno("rubro_ajustes", { id: clienteId }).catch(() => null);
  const c = {};
  if (typeof cambios.activo === "boolean") c.activo = cambios.activo ? 1 : 0;
  if (cambios.cada !== undefined) c.cada = CADA_RUBRO.some((x) => x.id === cambios.cada) ? cambios.cada : "";
  for (const k of ["tiktok", "anuncios", "instagram"]) if (typeof cambios[k] === "boolean") c[k] = cambios[k] ? 1 : 0;
  if (cambios.palabras !== undefined) c.palabras = JSON.stringify(limpiarPalabrasRubro(cambios.palabras));
  if (cambios.hashtags !== undefined) c.hashtags = JSON.stringify(limpiarHashtagsRubro(cambios.hashtags));
  const palabras = c.palabras !== undefined ? JSON.parse(c.palabras) : limpiarPalabrasRubro(previa?.palabras);
  if (c.activo === 1 && !palabras.length) throw new ErrorRubro("Antes de encenderlo, pon al menos una palabra del rubro (o pide que la IA las proponga).", 409);
  const momento = ahora();
  if (previa) await acceso.actualizar("rubro_ajustes", { id: clienteId }, { ...c, updated_at: momento });
  else await acceso.insertar("rubro_ajustes", { id: clienteId, client_id: clienteId, ...c, created_at: momento, updated_at: momento });
  difundir(env, acceso.ownerId, { tipo: "lo-mejor", que: "rubro", clientId: clienteId, por: SISTEMA });
  return rubroDe(env, acceso, clienteId);
}

/** Cada cuánto se busca en el espacio si el cliente no dice otra cosa. */
export async function guardarCadaGeneral(acceso, cada) {
  if (!CADA_RUBRO.some((c) => c.id === cada)) throw new ErrorRubro("Escoge cada semana, cada 15 días o cada mes.");
  await cambiarAjustesSC(acceso, { rubro_cada: cada });
  return cada;
}

/** La IA propone las palabras y los hashtags del rubro del cliente (no los guarda: la persona los revisa). */
export async function proponerPalabras(env, acceso, cliente) {
  const esencial = (() => { try { return typeof cliente.esencial === "string" ? JSON.parse(cliente.esencial) : cliente.esencial ?? {}; } catch { return {}; } })();
  const pedido = pedidoDePalabras({ nombre: cliente.name, rubro: cliente.industry, estrella: esencial?.estrella, vende: esencial?.vende ?? cliente.description });
  try {
    const r = await llamarIA(env, acceso, null, { prompt: pedido, salida: 600, funcion: "palabras del rubro", esfuerzo: "low" });
    const leido = leerPalabrasIA(r.texto);
    if (!leido) throw new ErrorRubro("La IA no devolvió palabras que se puedan leer. Escríbelas a mano.", 502);
    return leido;
  } catch (e) {
    if (e instanceof ErrorIA) throw new ErrorRubro(e.message, e.estado ?? 502);
    throw e;
  }
}

// ------------------------------------------------------------
// Las búsquedas
// ------------------------------------------------------------

const filaDe = (clienteId, p, momento) => ({
  id: `${clienteId}:${p.red}:${p.id}`.slice(0, 160), client_id: clienteId, red: p.red, externo_id: String(p.id), usuario: p.usuario ?? "",
  formato: p.formato ?? "", enlace: String(p.enlace ?? "").slice(0, 600), texto: String(p.texto ?? "").slice(0, 2200),
  miniatura: String(p.miniatura ?? "").slice(0, 1500), video: String(p.video ?? "").slice(0, 1500), publicada_at: p.publicada ?? null,
  vistas: p.vistas ?? 0, me_gusta: p.meGusta ?? 0, comentarios: p.comentarios ?? 0, compartidos: p.compartidos ?? 0,
  palabra: String(p.palabra ?? "").slice(0, 80), origen: p.origen ?? "", visto_at: momento, updated_at: momento,
});

async function tiktokDe(env, acceso, palabra, cada, fuente) {
  let pedido = pedidoTikTokRubro(palabra, cada);
  let r;
  try {
    r = await consultarSC(env, acceso, pedido.ruta, pedido.params, { horas: HORAS_RUBRO, fuente });
  } catch (e) {
    // Si la API no entiende la fecha o el orden (sus valores no se han probado), UNA vez sin ellos: un 400 no cobra.
    if (!(e instanceof ErrorSC && e.status === 400)) throw e;
    pedido = pedidoTikTokRubro(palabra, cada, { sinFiltros: true });
    r = await consultarSC(env, acceso, pedido.ruta, pedido.params, { horas: HORAS_RUBRO, fuente });
  }
  const videos = videosDeRespuesta(r.datos).map((v) => ({ ...v, red: "tiktok", palabra, origen: "sc" }));
  return { piezas: soloVirales(videos, { valor: (v) => v.vistas || v.meGusta * 10, minimo: MINIMO_VIRAL.tiktok }), vistas: videos.length, cache: r.cache };
}

/** ¿El fallo de Meta es de permiso (no de este hashtag)? Entonces no se insiste: se va por Scrape Creators. */
const esDePermiso = (e) => e instanceof ErrorMeta && ([10, 200, 190, 3].includes(Number(e.codigo)) || /permission|permiso|not authorized|OAuth/i.test(String(e.message)));

/** Lo más destacado de unos hashtags por la API de Meta (gratis). → { piezas, vistas } o lanza. */
async function hashtagsDeMeta(env, acceso, clienteId, hashtags) {
  const { token, ig } = await cuentaDesde(env, acceso, clienteId);
  const todas = [];
  let vistas = 0;
  for (const h of hashtags) {
    const busca = await graph(env, token, "/ig_hashtag_search", { params: { user_id: ig, q: h } });
    const id = busca?.data?.[0]?.id;
    if (!id) continue;
    const top = await graph(env, token, `/${id}/top_media`, { params: { user_id: ig, fields: CAMPOS_HASHTAG, limit: "50" } });
    const leidas = (top?.data ?? []).map((m) => piezaDeHashtagMeta(m, h)).filter(Boolean);
    vistas += leidas.length;
    // `top_media` ya es lo destacado según Instagram; encima, la vara propia.
    todas.push(...soloVirales(leidas, { minimo: MINIMO_VIRAL.instagram, max: Math.ceil(POR_BUSQUEDA / hashtags.length) + 2 }));
  }
  return { piezas: todas, vistas };
}

async function instagramDeSC(env, acceso, palabra, fuente) {
  const pedido = pedidoInstagramRubro(palabra);
  const r = await consultarSC(env, acceso, pedido.ruta, pedido.params, { horas: HORAS_RUBRO, fuente });
  const leidas = (r.datos?.reels ?? r.datos?.posts ?? []).map((x) => piezaDeInstagramSC(x, palabra)).filter(Boolean);
  return { piezas: soloVirales(leidas, { minimo: MINIMO_VIRAL.instagram }), vistas: leidas.length, cache: r.cache };
}

/** Apunta si Meta deja buscar por hashtag ('si' o 'no: …'): la pantalla lo dice y la vuelta no insiste. */
const apuntarHashtags = (acceso, valor) => cambiarAjustesSC(acceso, { ig_hashtags: String(valor).slice(0, 300) }).catch(() => {});

/**
 * La comprobación: ¿deja Meta buscar por hashtag con el Instagram conectado? Una búsqueda de verdad (no gasta créditos;
 * cuenta como uno de los 30 hashtags de la semana). → { ok, mensaje, piezas }.
 */
export async function probarHashtags(env, acceso, clienteId, hashtag = "") {
  const h = hashtagLimpio(hashtag) || "marketing";
  try {
    const r = await hashtagsDeMeta(env, acceso, clienteId, [h]);
    await apuntarHashtags(acceso, "si");
    return { ok: true, mensaje: `Meta deja buscar por hashtag: #${h} devolvió ${r.vistas} publicaciones destacadas (${r.piezas.length} pasan la vara de lo viral).`, piezas: r.piezas.length };
  } catch (e) {
    if (e instanceof ErrorCompetencia) return { ok: false, mensaje: "No hay ningún Instagram conectado en este espacio: sin él no se puede buscar por hashtag (Ajustes → Integraciones).", piezas: 0 };
    if (e instanceof ErrorMeta) {
      const mensaje = mensajeMeta(e);
      await apuntarHashtags(acceso, `no: ${mensaje}`);
      return { ok: false, mensaje: `Meta no deja buscar por hashtag con esta app: ${mensaje} Hace falta la función «Instagram Public Content Access» en la app de Meta. Mientras, Instagram se busca por Scrape Creators (un crédito).`, piezas: 0 };
    }
    throw e;
  }
}

/**
 * UNA vuelta del rubro de un cliente: la palabra que toca en lo que tenga encendido (o sólo en `solo`: «Traer más»).
 * `fuente`: «auto» (el cron, dentro del tope) o «manual». Los fallos de una búsqueda no tumban las otras: quedan en
 * `errores`. → { palabra, tiktok, anuncios, instagram, creditos, errores }.
 */
export async function leerRubro(env, acceso, clienteId, { fuente = "manual", solo = "" } = {}) {
  const [fila, ajustes] = await Promise.all([acceso.leerUno("rubro_ajustes", { id: clienteId }), ajustesSC(acceso)]);
  const general = generalDe(ajustes);
  const a = ajustesDeRubro(fila, general);
  const palabra = palabraQueToca(a);
  if (!palabra) throw new ErrorRubro("Faltan las palabras del rubro de este cliente.", 409);
  const quiere = (k) => (solo ? solo === k : a[k]);
  const sc = scConfigurado(env);
  const momento = ahora();
  const errores = [];
  const salida = { palabra, tiktok: null, anuncios: null, instagram: null, creditos: 0, errores };
  const filas = [];
  const dicho = (e) => String(e?.message ?? e).slice(0, 200);

  if (quiere("tiktok")) {
    if (!sc) errores.push("TikTok: falta la llave de Scrape Creators.");
    else {
      try {
        const r = await tiktokDe(env, acceso, palabra, a.cadaEfectivo, fuente);
        if (!r.cache) salida.creditos++;
        salida.tiktok = { vistas: r.vistas, guardadas: r.piezas.length };
        filas.push(...r.piezas.map((p) => filaDe(clienteId, p, momento)));
      } catch (e) { errores.push(`TikTok: ${dicho(e)}`); }
    }
  }

  if (quiere("anuncios")) {
    if (!sc) errores.push("Anuncios: falta la llave de Scrape Creators.");
    else {
      try {
        const r = await buscarAnunciosSC(env, acceso, consultaAnunciosRubro(palabra), "", { fuente });
        if (!r.cache) salida.creditos++;
        const { filaDeAnuncio } = await import("./loMejor.js");
        const anuncios = (r.anuncios ?? []).filter((x) => x.id).slice(0, POR_BUSQUEDA);
        const delRubro = anuncios.map((x) => filaDeAnuncio(x, { id: filtroDeRubro(clienteId), client_id: clienteId }, momento));
        if (delRubro.length) await acceso.guardarVarios("lo_mejor_anuncios", delRubro);
        salida.anuncios = { vistas: r.anuncios?.length ?? 0, guardadas: delRubro.length };
      } catch (e) { errores.push(`Anuncios: ${dicho(e)}`); }
    }
  }

  if (quiere("instagram")) {
    const hashtags = losQueTocan(a.hashtags.length ? a.hashtags : [hashtagLimpio(palabra)].filter(Boolean), a.turno * HASHTAGS_POR_VUELTA, HASHTAGS_POR_VUELTA);
    let hecho = false;
    if (!String(ajustes?.ig_hashtags ?? "").startsWith("no") && hashtags.length) {
      try {
        const r = await hashtagsDeMeta(env, acceso, clienteId, hashtags);
        await apuntarHashtags(acceso, "si");
        salida.instagram = { vistas: r.vistas, guardadas: r.piezas.length, por: "meta" };
        filas.push(...r.piezas.map((p) => filaDe(clienteId, p, momento)));
        hecho = true;
      } catch (e) {
        if (esDePermiso(e)) await apuntarHashtags(acceso, `no: ${mensajeMeta(e)}`);
        else if (!(e instanceof ErrorCompetencia)) errores.push(`Instagram (Meta): ${e instanceof ErrorMeta ? mensajeMeta(e) : dicho(e)}`);
      }
    }
    if (!hecho) {
      if (!sc) errores.push("Instagram: Meta no deja buscar por hashtag y falta la llave de Scrape Creators.");
      else {
        try {
          const r = await instagramDeSC(env, acceso, palabra, fuente);
          if (!r.cache) salida.creditos++;
          salida.instagram = { vistas: r.vistas, guardadas: r.piezas.length, por: "sc" };
          filas.push(...r.piezas.map((p) => filaDe(clienteId, p, momento)));
        } catch (e) { errores.push(`Instagram: ${dicho(e)}`); }
      }
    }
  }

  if (filas.length) await acceso.guardarVarios("rubro_piezas", filas);
  // Lo que lleva mes y medio sin salir en su búsqueda ya no es «del momento».
  const corte = new Date(Date.now() - DIAS_RUBRO * DIA).toJSON();
  const viejas = (await acceso.leerColumnas("rubro_piezas", ["id", "visto_at"], { client_id: clienteId }, "visto_at asc", 300).catch(() => []))
    .filter((p) => String(p.visto_at ?? "") < corte).map((p) => p.id);
  if (viejas.length) await acceso.borrarVarios("rubro_piezas", viejas);
  // «Traer más» de una sola cosa no adelanta el calendario de la vuelta entera, pero sí pasa a la palabra siguiente.
  await acceso.actualizar("rubro_ajustes", { id: clienteId }, {
    turno: a.turno + 1, error: errores.join(" · ").slice(0, 500), updated_at: momento, ...(solo ? {} : { leido_at: momento }),
  });
  difundir(env, acceso.ownerId, { tipo: "lo-mejor", que: "rubro", clientId: clienteId, n: filas.length, por: SISTEMA });
  return salida;
}

/** Lo aprendido de un cliente cambia con una pieza: +1 al recrearla o guardarla, -1 con «No me sirve». No puede tumbar nada. */
export async function aprenderDe(acceso, clienteId, pieza, cuanto) {
  try {
    const fila = await acceso.leerUno("rubro_ajustes", { id: clienteId });
    const gustos = JSON.stringify(aprender(fila?.gustos, pieza, cuanto));
    const momento = ahora();
    if (fila) await acceso.actualizar("rubro_ajustes", { id: clienteId }, { gustos, updated_at: momento });
    else await acceso.insertar("rubro_ajustes", { id: clienteId, client_id: clienteId, gustos, created_at: momento, updated_at: momento });
  } catch { /* aprender es un extra */ }
}

/** Lo aprendido de cada cliente del espacio (o de uno) → Map(clienteId → { tipos, cuentas }). */
export async function gustosDelEspacio(acceso, cliente = "") {
  const filas = await acceso.leerColumnas("rubro_ajustes", ["id", "gustos"], cliente ? { id: cliente } : {}, "id asc", 500).catch(() => []);
  const mapa = new Map();
  for (const f of filas) {
    const g = gustosLimpios(f.gustos);
    if (Object.keys(g.tipos).length || Object.keys(g.cuentas).length) mapa.set(f.id, g);
  }
  return mapa;
}

/**
 * Una vuelta del cron: el rubro de UN cliente que lleve su plazo (semana, quincena o mes) sin buscarse, el más atrasado
 * primero, dentro del tope semanal de créditos de su espacio. Si no cabe, el espacio se marca lleno hasta el lunes (no
 * se le mira cada minuto). → 1 si hizo algo.
 */
export async function rubroPendiente(env, ahoraFecha = new Date()) {
  const t = ahoraFecha.getTime();
  const hoy = fechaEnZona(ahoraFecha);
  const cortes = Object.fromEntries(CADA_RUBRO.map((c) => [c.id, new Date(t - c.dias * DIA).toJSON()]));
  const [tarea] = await rubrosPendientes(env.DB, cortes, semanaDe(hoy), 1);
  if (!tarea) return 0;
  const acceso = crearAcceso(env.DB, tarea.owner_id);
  const [fila, ajustes, cuenta] = await Promise.all([acceso.leerUno("rubro_ajustes", { id: tarea.id }), ajustesSC(acceso), creditosDeLaSemana(acceso, hoy)]);
  const costo = scConfigurado(env) ? creditosPorVuelta(ajustesDeRubro(fila, generalDe(ajustes)), String(ajustes?.ig_hashtags ?? "")) : 0;
  if (costo > 0 && (cuenta.tope <= 0 || cuenta.total + costo > cuenta.tope)) {
    await marcarLleno(acceso, cuenta.semana);
    return 1;
  }
  await leerRubro(env, acceso, tarea.id, { fuente: "auto" }).catch(async (e) => {
    console.error("cron rubro:", tarea.owner_id, tarea.id, e?.message);
    // Un fallo entero no se repite cada minuto: queda apuntado y espera su plazo.
    await acceso.actualizar("rubro_ajustes", { id: tarea.id }, { leido_at: ahora(), error: String(e?.message ?? e).slice(0, 300) }).catch(() => {});
  });
  return 1;
}
