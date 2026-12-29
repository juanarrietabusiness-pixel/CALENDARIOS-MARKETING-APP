// ============================================================
// Crear UN conjunto en Meta sin perder la campaña por un extra, y PROBAR un borrador sin crear nada
//
// Dos cosas que se piden y Meta puede rechazar: la ciudad SIN radio y las ubicaciones escritas (sin WhatsApp). Se baja
// lo justo: si el error nombra la parte, sólo ésa; si no la nombra, de lo que menos molesta a lo que más. Lo que Meta
// dijo se guarda tal cual en `nivel.rechazos` y llega a la persona: sin eso no se supo por qué una campaña real quedó con
// WhatsApp (2026-12-29).
//
// `probarEnMeta` manda los mismos cuerpos con `execution_options: ["validate_only"]`: según la documentación de /adsets y
// de /adcreatives, Meta pasa sus validaciones y NO hace el cambio (contesta { success: true }, sin id).
// ============================================================

import { graph } from "./meta.js";
import { ErrorAnuncios, crearCreativo, nivelCreativo, reintentable, estadoVideo } from "./anuncios.js";
import { conCampanaExistente } from "./campanaExistente.js";
import { campanaDelBorrador } from "../../src/lib/enCampana.js";
import { normalizarBorrador, cuerpoConjunto, cuerpoCreativo, conCiudadSola, MAX_CONJUNTOS } from "../../src/lib/anuncios.js";
import { fechaEnZona } from "../../src/lib/agenda.js";

/** Lo que contestó Meta, con sus palabras y su código. */
export const dijoMeta = (e) => {
  const texto = [...new Set([e?.titulo, e?.detalle || e?.message].filter(Boolean))].join(": ").slice(0, 500);
  return `${texto} (código ${e?.codigo ?? 0}${e?.subcodigo ? `/${e.subcodigo}` : ""})`;
};
export const apuntarRechazo = (nivel, e) => { nivel.rechazos = [...new Set([...(nivel.rechazos ?? []), dijoMeta(e)])]; };

export const nivelConjunto = () => ({ conRadio: false, conWhatsApp: false, rechazos: [] });

const DE_LUGAR = /radius|radio|\bcit(y|ies)\b|ciudad|geo_?location|\blocations?\b|1815946/i;
const DE_UBICACION = /placement|position|publisher_platform|ubicaci[oó]n(es)? de|instagram_|facebook_/i;

/** `armar({ conRadio, conWhatsApp })` → los parámetros. `nivel` se queda como terminó: los conjuntos que siguen no repiten el rechazo. */
export async function crearConjunto(env, token, act, armar, nivel, { ciudadSola = false } = {}) {
  let quedan = [[false, false], [true, false], [false, true], [true, true]]
    .map(([conRadio, conWhatsApp]) => ({ conRadio, conWhatsApp }))
    .filter((v) => (ciudadSola || !v.conRadio || nivel.conRadio) && (!nivel.conRadio || v.conRadio) && (!nivel.conWhatsApp || v.conWhatsApp));
  for (;;) {
    const v = quedan.shift();
    try {
      const c = await graph(env, token, `/${act}/adsets`, { metodo: "POST", params: armar(v) });
      Object.assign(nivel, v);
      return c;
    } catch (e) {
      const dicho = [e?.message, e?.detalle, e?.titulo, e?.subcodigo].filter(Boolean).join(" ");
      if (DE_UBICACION.test(dicho) && !v.conWhatsApp) quedan = quedan.filter((x) => x.conWhatsApp && x.conRadio >= v.conRadio);
      else if (DE_LUGAR.test(dicho) && !v.conRadio) quedan = quedan.filter((x) => x.conRadio && x.conWhatsApp >= v.conWhatsApp);
      if (!quedan.length || !reintentable(e)) throw e;
      apuntarRechazo(nivel, e);
    }
  }
}

/** Si Meta devolviera un id, SÍ creó algo: se para y se dice, en vez de seguir probando. */
function sinCrear(r, que) {
  if (r?.id) throw new ErrorAnuncios(`Meta debía sólo revisar y devolvió ${que} ${r.id}: puede haber quedado creado. No se siguió probando; míralo en el Ads Manager.`, 502);
}
const SOLO_VALIDAR = { execution_options: JSON.stringify(["validate_only"]) };

/**
 * Le pregunta a Meta si aceptaría el borrador, SIN crear nada → { conjuntos, anuncios, sinCampana }, una fila por pieza:
 * { nombre, acepta, sin: [lo que hubo que quitar], rechazos: [lo que dijo Meta] }. Los conjuntos sólo se pueden probar
 * dentro de una campaña que ya existe (Meta pide su id).
 */
export async function probarEnMeta(env, token, { cuenta, borrador: entrada, paginaId, instagramId = null }) {
  let b = normalizarBorrador(entrada);
  const campanaId = campanaDelBorrador(b);
  if (campanaId) {
    const r = await conCampanaExistente(env, token, cuenta, b);
    if (r.problemas.length) throw new ErrorAnuncios(r.problemas.join(" "), 409);
    b = r.borrador;
  }
  const act = cuenta.externo_id;
  const hoy = fechaEnZona(new Date(), cuenta.zona_horaria || "America/Panama");
  const probar = async (nombre, nivel, hacer, quitado) => {
    try {
      sinCrear(await hacer(), nombre);
      return { nombre, acepta: true, sin: quitado(nivel), rechazos: nivel.rechazos };
    } catch (e) {
      if (!reintentable(e)) throw e;
      return { nombre, acepta: false, sin: [], rechazos: [...nivel.rechazos, dijoMeta(e)] };
    }
  };
  const conjuntos = [];
  for (const [i, c] of (campanaId ? b.conjuntos.slice(0, MAX_CONJUNTOS) : []).entries()) {
    const nivel = nivelConjunto();
    conjuntos.push(await probar(`el conjunto ${i + 1}`, nivel, () => crearConjunto(env, token, act, (v) => ({
      ...cuerpoConjunto(b, { campanaId, moneda: cuenta.moneda, zona: cuenta.zona_horaria, hoy, paginaId, indice: i, ...v }), ...SOLO_VALIDAR,
    }), nivel, { ciudadSola: conCiudadSola(c.publico) }), (n) => [n.conRadio && "la ciudad sin radio", n.conWhatsApp && "las ubicaciones sin WhatsApp"].filter(Boolean)));
  }
  const anuncios = [];
  for (const [i, a] of b.anuncios.entries()) {
    const nombre = `el anuncio ${i + 1}`;
    if (a.formato === "carrusel" ? !a.tarjetas.length || a.tarjetas.some((t) => !t.medio?.hash) : !(a.medio?.hash || a.medio?.videoId)) { anuncios.push({ nombre, sinPieza: true }); continue; }
    const miniatura = a.formato !== "carrusel" && a.medio?.tipo === "video" ? (await estadoVideo(env, token, a.medio.videoId)).miniatura : "";
    const nivel = nivelCreativo();
    anuncios.push(await probar(nombre, nivel, () => crearCreativo(env, token, act, (extra) => ({
      ...cuerpoCreativo(b, { paginaId, instagramId, miniatura, indice: i, ...extra }), ...SOLO_VALIDAR,
    }), nivel), (n) => [
      n.sinSaludo && "el saludo de WhatsApp", n.sinTextosIA && "apagar los textos con IA", n.retoques === 1 && "apagar lo que Meta añade",
      n.retoques >= 2 && "apagar los retoques de Meta", n.textoUnico && "varios textos", n.sinMapa && "el botón «Cómo llegar»",
    ].filter(Boolean)));
  }
  return { conjuntos, anuncios, sinCampana: !campanaId };
}

/** La prueba, en texto. */
export function pruebaEnTexto(r) {
  const fila = (x) => (x.sinPieza ? `  · ${x.nombre}: sin pieza subida, no se probó.`
    : `  · ${x.nombre}: ${!x.acepta ? "Meta NO lo acepta" : x.sin.length ? `Meta lo acepta SIN ${x.sin.join(", ")}` : "Meta lo acepta entero"}.${x.rechazos.length ? ` Dijo: ${x.rechazos.map((d) => `«${d}»`).join(" · ")}` : ""}`);
  return ["Prueba en Meta (sólo validar: no se creó, encendió ni gastó nada):", ...[...r.conjuntos, ...r.anuncios].map(fila),
    ...(r.sinCampana ? ["  · Los conjuntos no se probaron: Meta pide el id de una campaña que ya exista (en_campana)."] : [])];
}
