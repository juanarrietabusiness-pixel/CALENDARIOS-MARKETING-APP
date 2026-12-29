// ============================================================
// UN ANUNCIO NUEVO EN UN CONJUNTO QUE YA CORRE (o en lugar de uno viejo): lo puro
//
// Hasta ahora sólo se podía crear una campaña entera. La revisión dice «este anuncio se cansó: cámbialo» o «refresca
// este conjunto con anuncios nuevos»; aquí está lo que hace falta para hacerlo desde el árbol de campañas:
//
//   · `contextoDelConjunto`   lo que se lee del conjunto y de su campaña en Meta → objetivo, destino (web o WhatsApp)
//                             y si el calendario sabe armar un anuncio para ese conjunto (los que llevan a Messenger,
//                             a un formulario o a una app se siguen agregando en el Administrador de anuncios).
//   · `validarAnuncioSuelto`  las MISMAS reglas del paso «Anuncios» del asistente (`validarBorrador`): no hay una
//                             segunda lista de reglas. El anuncio se mete en un borrador de un solo anuncio y se le
//                             pregunta a la función de siempre.
//   · `revisionDelAnuncio`    la MISMA revisión antes de publicar (`revisionPrevia`), con los puntos que hablan del
//                             anuncio, de a dónde lleva y de la cuenta. Lo rojo no se sube.
//   · `cuerposDelAnuncio`     los parámetros del creativo y del anuncio para Meta, con los constructores de
//                             `anuncios.js`: el anuncio nace SIEMPRE en pausa (`ESTADO_AL_CREAR`); encenderlo es
//                             otra llamada, del servidor, con permiso y confirmación.
//   · `resumenDeAgregar`      lo que se le enseña a la persona antes de confirmar.
//
// SIN PROBAR CONTRA META REAL: los campos del conjunto (`destination_type`, `promoted_object`) se leen como dice la
// documentación de la Marketing API, y los tests hablan con un Meta de mentira.
// ============================================================

import {
  validarBorrador, anuncioVacio, conjuntoVacio, cuerpoCreativo, cuerpoAnuncio, objetivoODAX, nombreObjetivo, DESTINOS,
  formatoMoneda, deMenores,
} from "./anuncios.js";
import { revisionPrevia, LUCES, GRUPOS_REVISION } from "./revisionPrevia.js";

const enPausa = (x) => String(x?.status ?? "").toUpperCase() === "PAUSED";

/** A dónde puede llevar un conjunto para que el calendario sepa armarle un anuncio (lo mismo que arma al crear campañas). */
const DESTINOS_WEB = new Set(["", "UNDEFINED", "WEBSITE", "ON_POST"]);
const NOMBRE_DESTINO = Object.freeze({
  MESSENGER: "Messenger", INSTAGRAM_DIRECT: "los mensajes de Instagram", APP: "una aplicación",
  PHONE_CALL: "una llamada", ON_VIDEO: "un video", ON_PAGE: "la página de Facebook", ON_EVENT: "un evento", SHOP_AUTOMATIC: "la tienda de Meta",
});

/**
 * Lo que hace falta saber del conjunto para armarle un anuncio. `conjunto` es lo que devuelve Meta con
 * `id,name,status,destination_type,promoted_object,daily_budget,lifetime_budget,campaign{id,name,objective,status,daily_budget,lifetime_budget}`.
 * `motivoNo` (si viene) dice por qué ese anuncio no se puede agregar desde aquí. Pura.
 */
export function contextoDelConjunto(conjunto = {}) {
  const campana = conjunto.campaign ?? {};
  const tipo = String(conjunto.destination_type ?? "").toUpperCase();
  const objetivo = objetivoODAX(campana.objective) ?? "";
  const destino = tipo === "WHATSAPP" ? "whatsapp" : tipo === "ON_AD" ? "formulario" : "web";
  const promovido = conjunto.promoted_object ?? {};
  const quien = conjunto.daily_budget || conjunto.lifetime_budget ? conjunto : campana;
  let motivoNo = "";
  if (!objetivo) motivoNo = `La campaña es de «${nombreObjetivo(campana.objective)}», un objetivo que el calendario no sabe armar: agrega el anuncio en el Administrador de anuncios.`;
  else if (tipo === "WHATSAPP" && !DESTINOS.whatsapp.objetivos.includes(objetivo)) motivoNo = `Este conjunto lleva a WhatsApp con el objetivo «${nombreObjetivo(objetivo)}», una combinación que el calendario no sabe armar: agrega el anuncio en el Administrador de anuncios.`;
  else if (destino === "formulario" && !DESTINOS.formulario.objetivos.includes(objetivo)) motivoNo = `Este conjunto usa un formulario de Meta con el objetivo «${nombreObjetivo(objetivo)}», una combinación que el calendario no sabe armar: agrega el anuncio en el Administrador de anuncios.`;
  else if (destino === "web" && !DESTINOS_WEB.has(tipo)) motivoNo = `Este conjunto lleva a ${NOMBRE_DESTINO[tipo] ?? "un destino"} que el calendario no sabe armar (sólo la web, WhatsApp y el formulario de Meta): agrega el anuncio en el Administrador de anuncios.`;
  return {
    conjunto: { id: String(conjunto.id ?? ""), nombre: String(conjunto.name ?? ""), enPausa: enPausa(conjunto) },
    campana: { id: String(campana.id ?? ""), nombre: String(campana.name ?? ""), enPausa: enPausa(campana) },
    objetivo, destino,
    // La página que anuncia el conjunto (los de conversaciones la llevan): tiene que ser la del cliente.
    paginaId: promovido.page_id ? String(promovido.page_id) : "",
    // El número al que escriben: es del conjunto y no se escoge aquí.
    whatsapp: promovido.whatsapp_phone_number ? String(promovido.whatsapp_phone_number) : "",
    // De quién sale el dinero: del conjunto, o de la campaña si reparte ella. En unidades MENORES, como lo da Meta.
    presupuesto: { diario: quien.daily_budget ?? null, total: quien.lifetime_budget ?? null, de: quien === conjunto ? "conjunto" : "campana" },
    motivoNo,
  };
}

/** «6,67 $ al día» / «100 $ en total» / "" — el presupuesto dentro del que saldría el anuncio. Pura. */
export function gastoDelContexto(contexto, moneda = "USD") {
  const p = contexto?.presupuesto ?? {};
  const de = p.de === "campana" ? " (el de la campaña, repartido entre sus conjuntos)" : "";
  if (p.diario) return `${formatoMoneda(deMenores(p.diario, moneda), moneda)} al día${de}`;
  if (p.total) return `${formatoMoneda(deMenores(p.total, moneda), moneda)} en total${de}`;
  return "";
}

/** El nombre con el que queda el anuncio en Meta: el que escribió la persona o uno que diga de dónde salió. Pura. */
export function nombreDelAnuncio(anuncio, { reemplazaA = null, hoy = "" } = {}) {
  const propio = String(anuncio?.nombre ?? "").trim();
  if (propio) return propio.slice(0, 200);
  const viejo = String(reemplazaA?.nombre ?? "").trim();
  return (viejo ? `${viejo} · nuevo${hoy ? ` ${hoy}` : ""}` : `Anuncio nuevo${hoy ? ` · ${hoy}` : ""}`).slice(0, 200);
}

/**
 * El anuncio suelto dentro de un borrador de UN anuncio, con el objetivo y el destino del conjunto: así lo leen las
 * funciones de siempre (`validarBorrador`, `revisionPrevia`, `cuerpoCreativo`). El conjunto y las fechas son de
 * relleno: aquí no se crea ni campaña ni conjunto. `revisados`: los puntos que una persona dio por revisados. Pura.
 */
export function borradorDeUnAnuncio(anuncio, contexto, { hoy = "", revisados = [] } = {}) {
  const a = anuncio && typeof anuncio === "object" ? anuncio : {};
  return {
    nombre: contexto?.campana?.nombre || "Campaña", objetivo: contexto?.objetivo ?? "", destino: contexto?.destino ?? "web",
    // Sin píxel: el del conjunto ya está puesto en Meta y aquí no se escoge (la revisión no lo juzga).
    categorias: [], inicio: hoy, fin: "", pixelId: "",
    // En un conjunto de formulario, el anuncio dice qué formulario abre.
    formularioId: String(a.formularioId ?? ""),
    whatsapp: contexto?.whatsapp ?? "", whatsappFijo: true,
    revisados: Array.isArray(revisados) ? revisados.map(String).slice(0, 20) : [],
    conjuntos: [{ ...conjuntoVacio("abierto"), nombre: contexto?.conjunto?.nombre ?? "", presupuesto: { tipo: "diario", monto: 1 } }],
    anuncios: [{ ...anuncioVacio(), ...a, tarjetas: Array.isArray(a.tarjetas) ? a.tarjetas : [] }],
  };
}

/** Lo que le falta al anuncio: [{ campo, mensaje }]. Son las reglas del paso «Anuncios» de `validarBorrador`. Pura. */
export function validarAnuncioSuelto(anuncio, contexto) {
  return validarBorrador(borradorDeUnAnuncio(anuncio, contexto))
    .filter((e) => e.paso === 3 || e.campo === "formularioId")
    .map(({ campo, mensaje }) => ({ campo, mensaje }));
}

/**
 * La revisión antes de publicar de ESE anuncio → { puntos, cuenta, puedeSubir, resumen }, con la forma de
 * `revisionPrevia`. Se quedan los puntos del anuncio, de a dónde lleva y de la cuenta; los de la campaña (fechas,
 * presupuesto, categoría especial) no aplican: la campaña ya existe. Lo que le falta al anuncio sale en rojo, con los
 * demás puntos del anuncio. Pura.
 */
export function revisionDelAnuncio({ anuncio, contexto, revisados = [], moneda = "USD", hoy = "", hechos = {}, ahora = null } = {}) {
  const r = revisionPrevia({ borrador: borradorDeUnAnuncio(anuncio, contexto, { hoy, revisados }), moneda, hoy, hechos, ahora });
  const puntos = r.puntos
    .filter((p) => ["anuncio", "destino", "cuenta"].includes(p.grupo) || (p.id.startsWith("falta:") && (p.paso === 3 || p.campo === "formularioId")))
    .map((p) => (p.grupo === "campana" ? { ...p, grupo: "anuncio" } : p));
  const cuenta = { rojo: 0, amarillo: 0, manual: 0, verde: 0 };
  for (const p of puntos) cuenta[p.luz]++;
  const ordenados = GRUPOS_REVISION.flatMap((g) => puntos.filter((p) => p.grupo === g.id).sort((x, y) => LUCES.indexOf(x.luz) - LUCES.indexOf(y.luz)));
  const primerRojo = ordenados.find((p) => p.luz === "rojo");
  const partes = [cuenta.verde && `${cuenta.verde} en verde`, cuenta.amarillo && `${cuenta.amarillo} en amarillo`, cuenta.manual && `${cuenta.manual} por revisar tú`, cuenta.rojo && `${cuenta.rojo} en rojo`].filter(Boolean);
  return {
    puntos: ordenados, cuenta, puedeSubir: cuenta.rojo === 0,
    resumen: `${partes.join(", ")}${primerRojo ? `: ${primerRojo.titulo.charAt(0).toLowerCase()}${primerRojo.titulo.slice(1)}` : ""}`,
  };
}

/** Lo rojo de la revisión de un anuncio (lo que no se sube). Pura. */
export const rojosDelAnuncio = (revision) => (revision?.puntos ?? []).filter((p) => p.luz === "rojo");

/**
 * Los parámetros para Meta: `creativo` (POST /act_…/adcreatives) y `anuncio(creativoId)` (POST /act_…/ads), armados con
 * los constructores de la creación de campañas. El anuncio va en `PAUSED`: no hay parámetro para otra cosa.
 *
 * @param conRetoques  true: no manda la parte que apaga los retoques automáticos de Meta (el reintento del servidor
 *                     si Meta la rechaza), igual que al crear una campaña.
 */
export function cuerposDelAnuncio(anuncio, contexto, { paginaId, instagramId = null, miniatura = "", conRetoques = false, soloBase = false, textoUnico = false, sinTextosIA = false, sinSaludo = false, reemplazaA = null, hoy = "" } = {}) {
  const nombre = nombreDelAnuncio(anuncio, { reemplazaA, hoy });
  const b = borradorDeUnAnuncio({ ...anuncio, nombre }, contexto, { hoy });
  return {
    nombre,
    creativo: { ...cuerpoCreativo(b, { paginaId, instagramId, miniatura, indice: 0, conRetoques, soloBase, textoUnico, sinTextosIA, sinSaludo }), name: nombre },
    anuncio: (creativoId) => cuerpoAnuncio(b, { conjuntoId: contexto.conjunto.id, creativoId, nombre }),
  };
}

/**
 * Lo que se confirma antes de crear nada: qué se crea, dónde, si gasta y qué pasa con el anuncio viejo.
 *
 * @param gasto  el presupuesto dentro del que saldría («6,67 $ al día»; `gastoDelContexto`), para cuando se enciende.
 */
export function resumenDeAgregar({ contexto, reemplazaA = null, encender = false, gasto = "" } = {}) {
  const conjunto = contexto?.conjunto?.nombre ? `el conjunto «${contexto.conjunto.nombre}»` : "el conjunto";
  const campana = contexto?.campana?.nombre ? ` de la campaña «${contexto.campana.nombre}»` : "";
  const partes = [];
  if (encender) {
    partes.push(`Se crea 1 anuncio en ${conjunto}${campana} y se ENCIENDE: empieza a salir en cuanto Meta lo apruebe, dentro del presupuesto que ya tiene${gasto ? ` (${gasto})` : ""}, sin subirlo.`);
    if (contexto?.conjunto?.enPausa) partes.push("El conjunto está en pausa: no gasta hasta encenderlo.");
    if (contexto?.campana?.enPausa) partes.push("La campaña está en pausa: no gasta hasta encenderla.");
  } else {
    partes.push(`Se crea 1 anuncio en ${conjunto}${campana}, en pausa. No gasta hasta que lo enciendas.`);
  }
  if (reemplazaA) {
    partes.push(`Y se pausa el anuncio «${reemplazaA.nombre || reemplazaA.id}» (no se borra)${encender ? "." : ": mientras no enciendas el nuevo, ninguno de los dos sale."}`);
  }
  return partes.join(" ");
}

/**
 * Lo que se le dice a la persona cuando ya está hecho, con lo que NO salió como se pidió (el viejo sin pausar, el nuevo
 * sin encender, los retoques de Meta sin apagar). Pura: la arma el servidor y la enseña la pantalla.
 */
export function avisoDeAgregado({ nombre = "", contexto, encendido = false, pidioEncender = false, falloEncender = "", reemplazo = null, retoquesSinApagar = false, textosSinSubir = false, textosIASinApagar = false, saludoSinPoner = false, rechazos = [] } = {}) {
  const donde = contexto?.conjunto?.nombre ? ` en «${contexto.conjunto.nombre}»` : "";
  const partes = [encendido
    ? `«${nombre}» quedó creado y encendido${donde}. Meta lo revisa antes de mostrarlo.`
    : `«${nombre}» quedó creado en pausa${donde}. No gasta hasta que lo enciendas.`];
  if (pidioEncender && !encendido) partes.push(`No se pudo encender${falloEncender ? ` (${falloEncender})` : ""}: enciéndelo tú desde su fila.`);
  if (reemplazo) {
    if (reemplazo.pausado) partes.push(`«${reemplazo.nombre}» quedó en pausa.`);
    else if (pidioEncender && !encendido) partes.push(`«${reemplazo.nombre}» sigue encendido: como el nuevo no se encendió, no se pausó.`);
    else partes.push(`El nuevo quedó creado, pero «${reemplazo.nombre}» no se pudo pausar${reemplazo.fallo ? ` (${reemplazo.fallo})` : ""}: páusalo tú desde su fila.`);
  }
  if (retoquesSinApagar) partes.push("Meta no aceptó apagar sus retoques automáticos desde aquí: apágalos en el Ads Manager, en el anuncio («Mejoras de Advantage+»).");
  if (textosSinSubir) partes.push("Meta no aceptó varios textos en el anuncio: quedó con el primero. Añade los demás en el Ads Manager.");
  if (textosIASinApagar) partes.push("Meta no aceptó apagar los textos que escribe su IA: apágalos en el Ads Manager, en el anuncio («Texto principal»).");
  if (saludoSinPoner) partes.push("Meta no aceptó el saludo de WhatsApp desde aquí: ponlo en el Ads Manager, en el anuncio («Plantilla de mensaje»).");
  if (rechazos.length) partes.push(`Meta dijo: ${rechazos.map((r) => `«${r}»`).join(" · ")}.`);
  return partes.join(" ");
}

// ------------------------------------------------------------
// Para la pantalla: de qué cliente es la fila cuando el panel no lo recibe
// ------------------------------------------------------------

/** La cuenta publicitaria («act_111») de un enlace al Ads Manager, o "". Pura. */
export function cuentaDelEnlace(enlace) {
  const m = /[?&]act=(\d{1,30})(?:&|$)/.exec(String(enlace ?? ""));
  return m ? `act_${m[1]}` : "";
}

/** El cliente que tiene asignada esa cuenta publicitaria (de `GET /api/anuncios/estado`), o "". Pura. */
export function clienteDeLaCuenta(cuentas, cuenta) {
  const act = String(cuenta ?? "").startsWith("act_") ? String(cuenta) : cuentaDelEnlace(cuenta);
  if (!act) return "";
  return (Array.isArray(cuentas) ? cuentas : []).find((c) => c?.externoId === act && c.clientId)?.clientId ?? "";
}
