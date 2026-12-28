// ============================================================
// CONSEJOS QUE LLEVAN A LA ACCIÓN: el mapa ÚNICO de lo que se puede hacer con cada consejo de los anuncios (puro)
//
// La revisión 3Q (lib/tresQ.js) y las alertas del día a día (lib/alertas3q.js) dicen qué pasó, por qué y qué hacer. Aquí
// se decide CÓMO se hace desde la pantalla, para que ningún consejo termine en un texto sin salida. Cada consejo acaba en
// al menos uno de estos pasos:
//
//   · «app»     — un botón que lleva a la pantalla de la aplicación donde se arregla (`ruta`);
//   · «meta»    — «Abrir en el Administrador de anuncios», en el objeto del que se habla (`href`);
//   · «eventos» — «Abrir el Administrador de eventos» (el píxel) (`href`);
//   · «destino» — «Revisar la página» o «Revisar el WhatsApp» antes de culpar al anuncio (lib/revisarDestino.js);
//   · «pausar» y «subir» — los botones que ya cambian algo en Meta (los pinta cada pantalla, con sus permisos);
//   · «agregar-anuncio» — «Agregar un anuncio a este conjunto» (lo abre la pantalla que tenga con qué: sin eso, no sale);
//   · «cuando»  — si de verdad hoy no hay nada que hacer, una frase con el DÍA en que se vuelve a mirar (`frase`).
//
// UN CAMBIO A LA VEZ (`unoALaVez`): cuando un consejo trae varias cosas que cambiar, se dice por cuál se empieza y que
// las demás esperan. Si se cambian dos cosas el mismo día, a la semana no se sabe cuál de las dos funcionó.
//
// MUCHAS CONVERSACIONES Y POCAS VENTAS (`consejoDeVentas`): ahí el anuncio ya hizo su parte; el botón abre el proceso de
// venta por WhatsApp del cliente (Marca → WhatsApp: el kit), no el anuncio.
//
// Tres tablas, una por cosa que aconseja: `ACCIONES_CONSEJO` (las acciones de la Q3, por su `ir`), `VEREDICTOS_CONSEJO`
// (los veredictos) y `ALERTAS_CONSEJO` (los tipos de alerta). Un test (consejos3q.test.js) recorre todo lo que emiten
// tresQ.js y alertas3q.js y falla si algo nuevo queda sin su entrada aquí o sin un paso al resolverse.
//
// Las direcciones son las de siempre (lib/rutas.js, `construirRuta`); las de «Hacer anuncios nuevos» son las mismas que
// ya abrían la revisión y el árbol (el lote de anuncios del Estudio con su nivel, su etapa y lo que se pide).
// ============================================================

import { construirRuta, slugDeMes } from "./rutas.js";
import { etapaCiclo } from "./cicloVentas.js";
import { sumarDias, diaSemana } from "./agenda.js";
import { enlaceAdsManager, DIAS_PARA_REVISAR, UMBRALES_3Q } from "./tresQ.js";
import { revisarAntes, TIPOS_DESTINO, tipoDeDestino } from "./revisarDestino.js";

const ID_META = /^\d{1,30}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «el jueves 31 de diciembre». Pura. */
export function fechaLarga(f) {
  if (!FECHA.test(String(f ?? ""))) return "";
  const [, m, d] = f.split("-").map(Number);
  return `el ${DIAS[diaSemana(f)]} ${d} de ${MESES[m - 1]}`;
}

/** Cada cuántos días se vuelve a mirar algo que hoy sólo se vigila. */
export const DIAS_PARA_VOLVER = 3;
/** Cuántos días se le dan a UN cambio antes de hacer el siguiente (a los 7 la revisión ya dice si funcionó: lib/efectoCambio.js). */
export const DIAS_PARA_UN_CAMBIO = 7;

// ------------------------------------------------------------
// El catálogo de pasos y las tres tablas
// ------------------------------------------------------------

/** Los pasos que puede llevar un consejo. `a`: a qué pantalla de la aplicación va (ver `rutaDe`). */
export const PASOS_CONSEJO = Object.freeze({
  // Producir: el lote de anuncios del Estudio y el director (lo que ya abrían la revisión y el árbol).
  anuncios: { tipo: "app", a: "lote", icono: "sparkles", texto: "Hacer anuncios nuevos" },
  ganchos: { tipo: "app", a: "lote", icono: "sparkles", texto: "Mejorar los ganchos" },
  video: { tipo: "app", a: "director", icono: "video", texto: "Mejorar el guion" },
  // Lo demás de la aplicación.
  oferta: { tipo: "app", a: "oferta", icono: "star", texto: "Revisar la oferta del mes" },
  crear: { tipo: "app", a: "crear", icono: "plus", texto: "Ir a Anuncios → Crear" },
  numeros: { tipo: "app", a: "negocio", icono: "calculator", texto: "Completar los números del negocio" },
  plan: { tipo: "app", a: "plan", icono: "calculator", texto: "Ver el plan del mes" },
  whatsapp: { tipo: "app", a: "whatsapp", icono: "messageCircle", texto: "Abrir el proceso de venta por WhatsApp" },
  // Lo que se cambia en Meta.
  adsmanager: { tipo: "meta", icono: "external", texto: "Abrir en el Administrador de anuncios" },
  cuenta: { tipo: "meta", deLaCuenta: true, icono: "external", texto: "Abrir el Administrador de anuncios" },
  eventos: { tipo: "eventos", icono: "external", texto: "Abrir el Administrador de eventos" },
  // Lo que pinta cada pantalla con sus permisos y su confirmación.
  pausar: { tipo: "pausar", icono: "pause", texto: "Pausar en Meta" },
  subir: { tipo: "subir", icono: "arrowUp", texto: "Subir el presupuesto" },
  destino: { tipo: "destino", icono: "search", texto: "Revisar el destino" },
  // Un anuncio nuevo DENTRO del conjunto que ya funciona o que se cansó (no una campaña nueva): lo abre la pantalla.
  agregar: { tipo: "agregar-anuncio", icono: "plus", texto: "Agregar un anuncio a este conjunto" },
  // Nada que hacer hoy: cuándo se vuelve a mirar.
  volver: { tipo: "cuando", dias: DIAS_PARA_VOLVER, icono: "clock", texto: "Vuelve a mirarlo" },
  aprendizaje: { tipo: "cuando", dias: UMBRALES_3Q.diasCambio, icono: "clock", texto: "No lo toques mientras aprende. Vuelve a mirarlo" },
  semana: { tipo: "cuando", dias: DIAS_PARA_REVISAR, icono: "clock", texto: "No hay nada que tocar hoy. Vuelve a revisarlo" },
});

/**
 * Las acciones de la Q3 (lib/tresQ.js: `METRICAS_Q2[x].ir`, `ACCION_OFERTA` y las que se arman en `juzgar`), por su `ir`
 * o, si no lo llevan, por su `id` → el paso que las hace.
 */
export const ACCIONES_CONSEJO = Object.freeze({
  anuncios: "anuncios", ganchos: "ganchos", video: "video", adsmanager: "adsmanager", oferta: "oferta",
  // La acción «agregar-anuncio»: «Agregar un anuncio a este conjunto» (renovar la pieza o refrescar un conjunto ganador).
  "agregar-anuncio": "agregar",
});

/** La etiqueta de la acción «agregar-anuncio», para quien pinte su botón fuera de los pasos. */
export const ETIQUETA_AGREGAR_ANUNCIO = "Agregar un anuncio a este conjunto";

/**
 * Cada veredicto (lib/tresQ.js, `VEREDICTOS`) → sus pasos, en orden. «acciones» son las de su Q3 (cada una con su
 * botón, por `ACCIONES_CONSEJO`). Lo que se cambia en Meta lleva el enlace al objeto; lo que no pide nada hoy, el día en
 * que se vuelve a mirar.
 */
export const VEREDICTOS_CONSEJO = Object.freeze({
  revisar: ["acciones", "adsmanager"],
  apagar: ["pausar", "adsmanager"],
  mejorar: ["acciones", "adsmanager"],
  // Renovar: la pieza se cansó. Lo primero, un anuncio nuevo en SU conjunto (si la pantalla lo sabe abrir).
  renovar: ["agregar", "acciones", "crear", "adsmanager"],
  vigilar: ["volver", "acciones"],
  espera: ["aprendizaje"],
  // Un conjunto ganador también se refresca con un anuncio nuevo dentro (después de lo suyo: subir o duplicar).
  escalar: ["subir", "acciones", "adsmanager", "agregar"],
  // Duplicar se hace en Meta («Duplicar» en el conjunto, con otro público); el público nuevo también se puede armar aquí.
  duplicar: ["adsmanager", "crear", "agregar"],
  sano: ["semana"],
  completar: ["numeros"],
  pronto: ["volver"],
});

/**
 * «Completar» en una campaña de FORMULARIOS (lib/tresQ.js: `veredicto.formulario`): la ficha no tiene dónde completar
 * nada para un cliente potencial, así que no se manda a los números del negocio: se revisa el formulario, se abre la
 * campaña (ahí se descargan los datos para saber cuántos compraron) y se vuelve a mirar.
 */
const PASOS_FORMULARIO_SIN_NUMERO = Object.freeze(["formulario", "adsmanager", "volver"]);

/**
 * Cada tipo de alerta (lib/alertas3q.js y lo grave de lib/tresQ.js) → sus pasos. Una función donde el paso depende de
 * cómo salió la alerta (el ritmo en línea no pide nada; sin presupuesto, completar los números).
 */
export const ALERTAS_CONSEJO = Object.freeze({
  ritmo: (a) => (a?.semaforo?.id === "sin-datos" ? ["numeros"] : a?.semaforo?.id === "sana" ? ["semana"] : ["plan", "cuenta"]),
  "destino-roto": ["destino", "adsmanager"],
  "destino-cae": ["destino", "adsmanager"],
  cpm: (a) => (a?.nivel === "campana" ? ["adsmanager", "volver"] : ["volver", "cuenta"]),
  cansado: ["crear", "adsmanager"],
  formato: ["crear", "cuenta"],
  "pixel-sin": ["eventos"],
  "pixel-callado": ["eventos", "destino"],
  "pixel-sin-compras": ["destino", "eventos"],
  "pixel-evento": ["eventos", "destino"],
  // Lo grave que el cron manda a la campana (lib/tresQ.js, `alertasGraves`).
  "sin-gasto": ["adsmanager"],
  rechazado: ["adsmanager"],
  "sin-resultado": ["destino", "adsmanager"],
});

// ------------------------------------------------------------
// Resolver: de un paso del catálogo a algo que la pantalla pinta
// ------------------------------------------------------------

/**
 * La dirección de la aplicación de un paso «app». `slug`: el del cliente (o su id, que también resuelve); `accion`: la
 * de la Q3 (su `ir` y lo que `pide`); `campana`: la de la fila (su etapa y su nombre van al lote); `hoy`: para abrir el
 * mes en curso. "" si no hay cliente.
 * Pura.
 */
export function rutaDe(a, { slug = "", accion = null, campana = null, hoy = "" } = {}) {
  if (!slug) return "";
  if (a === "director") return construirRuta({ cliente: slug, pestana: "crear", seccion: "director" });
  if (a === "crear") return construirRuta({ cliente: slug, pestana: "anuncios", seccion: "crear" });
  if (a === "negocio") return construirRuta({ cliente: slug, pestana: "marca", seccion: "negocio" });
  if (a === "whatsapp") return construirRuta({ cliente: slug, pestana: "marca", seccion: "whatsapp" });
  if (a === "plan") return construirRuta({ cliente: slug, pestana: "anuncios", seccion: "numeros" });
  // El mes de hoy del calendario, con «Editar el mes» abierto en «Ofertas» (CalendarView lee `?oferta=1`).
  if (a === "oferta") {
    const [y, m] = FECHA.test(String(hoy ?? "")) ? hoy.split("-").map(Number) : [];
    return `${construirRuta({ cliente: slug, ...(y ? { calendario: slugDeMes(y, m - 1) } : {}) })}?oferta=1`;
  }
  if (a === "lote") {
    const q = new URLSearchParams({ lote: "anuncios" });
    const etapa = etapaCiclo(campana?.etapa);
    if (accion?.ir === "ganchos" && etapa?.niveles?.length) q.set("niveles", etapa.niveles.join(","));
    // Con la etapa, las piezas llegan al calendario marcadas «Va a pauta» (lib/lotePauta.js).
    if (etapa) q.set("etapa", etapa.id);
    if (accion?.pide) q.set("pide", `${accion.pide} Para la campaña «${campana?.nombre ?? ""}»${campana?.nombreEtapa ? ` (${campana.nombreEtapa.toLowerCase()})` : ""}.`.slice(0, 400));
    return `${construirRuta({ cliente: slug, pestana: "crear", seccion: "galeria" })}?${q}`;
  }
  return "";
}

/**
 * El Administrador de eventos de Meta: el del píxel, si se sabe cuál es; si no, su entrada. La dirección no se ha
 * probado con una cuenta real (Meta cambia estas rutas): si el píxel no abre, la entrada sí. Pura.
 */
export function enlaceEventos(pixelId = "", cuenta = "") {
  const act = String(cuenta ?? "").replace(/^act_/, "");
  const q = ID_META.test(act) ? `?act=${act}` : "";
  return ID_META.test(String(pixelId ?? "")) ? `https://business.facebook.com/events_manager2/list/dataset/${pixelId}/overview${q}` : `https://business.facebook.com/events_manager2/${q}`;
}

/** La frase de un paso «cuando»: con el día si se sabe qué día es hoy. */
function fraseDeCuando(paso, hoy) {
  const dia = FECHA.test(String(hoy ?? "")) ? fechaLarga(sumarDias(hoy, paso.dias)) : "";
  return `${paso.texto} ${dia || `en ${paso.dias} días`}.`;
}

/**
 * Un paso del catálogo, resuelto con lo que se sabe. `ctx`: { slug, cuenta (act_…), hoy, campana, accion, enlace (el
 * del objeto), nivel, id, pixelId, destino ({ tipo, … } de `revisarAntes`, o el tipo de destino) }. → el paso con su
 * `ruta`, `href` o `frase`, o null si no se puede hacer con lo que hay (sin cliente, sin cuenta). Pura.
 */
export function resolverPaso(idPaso, ctx = {}) {
  const paso = PASOS_CONSEJO[idPaso];
  if (!paso) return null;
  const base = { id: idPaso, tipo: paso.tipo, icono: paso.icono, texto: paso.texto };
  if (paso.tipo === "app") {
    const ruta = rutaDe(paso.a, ctx);
    return ruta ? { ...base, ruta } : null;
  }
  if (paso.tipo === "meta") {
    const href = paso.deLaCuenta ? enlaceAdsManager(ctx.cuenta) : ctx.enlace || enlaceAdsManager(ctx.cuenta, ctx.nivel, ctx.id);
    return href ? { ...base, href } : null;
  }
  if (paso.tipo === "eventos") return { ...base, href: enlaceEventos(ctx.pixelId, ctx.cuenta) };
  if (paso.tipo === "cuando") return { ...base, frase: fraseDeCuando(paso, ctx.hoy) };
  if (paso.tipo === "agregar-anuncio") {
    // Sólo donde hay con qué abrirlo (`agregarAnuncio`) y sobre un conjunto: el de la fila o el del anuncio.
    const conjuntoId = ctx.nivel === "conjunto" ? ctx.id : ctx.nivel === "anuncio" ? ctx.conjuntoId : "";
    return ctx.agregarAnuncio && conjuntoId ? { ...base, conjuntoId: String(conjuntoId) } : null;
  }
  if (paso.tipo === "destino") {
    const destino = typeof ctx.destino === "string" ? { tipo: ctx.destino } : ctx.destino;
    const t = TIPOS_DESTINO[destino?.tipo];
    if (!t) return null;
    return { ...base, texto: t.boton, destino: { canal: t.canal, boton: t.boton, titulo: t.titulo, motivo: "", porque: "", recorrido: null, ...destino } };
  }
  return base;
}

/** Sin repetir (el mismo botón dos veces) y sin huecos. */
function limpios(lista) {
  const vistos = new Set();
  return lista.filter((p) => {
    if (!p) return false;
    const clave = p.ruta || p.href || `${p.tipo}:${p.id}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** ¿Este paso se puede HACER? (un botón, un enlace o un día para volver): lo que exige el test de que nada queda sin salida. */
export const esPasoHacedero = (p) => Boolean(p && (p.ruta || p.href || (p.tipo === "cuando" && p.frase) || ["pausar", "subir", "destino", "agregar-anuncio"].includes(p.tipo)));

/** Los pasos que CAMBIAN algo (lo que se arregla, se produce, se pausa o se sube); los enlaces a Meta y el «vuelve el…» no. */
const esCambio = (p) => Boolean(p && (["app", "pausar", "subir", "destino", "agregar-anuncio"].includes(p.tipo)));

/**
 * UN CAMBIO A LA VEZ: con varias cosas que cambiar en el mismo consejo, cuál va primero (la primera de la lista: el
 * destino si toca, y si no lo que más pesa del veredicto) y que las demás ESPERAN, con el día en que se vuelve a mirar.
 * Cambiar dos cosas a la vez deja sin saber cuál de las dos funcionó. → null con menos de dos cambios, o
 * { primero (el paso), esperan (cuántos), texto }. Pura.
 */
export function unoALaVez(pasos = [], { hoy = "" } = {}) {
  const cambios = (Array.isArray(pasos) ? pasos : []).filter(esCambio);
  if (cambios.length < 2) return null;
  const primero = cambios[0];
  const dia = FECHA.test(String(hoy ?? "")) ? fechaLarga(sumarDias(hoy, DIAS_PARA_UN_CAMBIO)) : "";
  const cuando = dia ? `Vuelve a mirarlo ${dia}` : `Vuelve a mirarlo en ${DIAS_PARA_UN_CAMBIO} días`;
  return {
    primero, esperan: cambios.length - 1,
    texto: `Un cambio a la vez: empieza por «${primero.texto}» y deja ${cambios.length === 2 ? "lo otro" : "lo demás"} para después. Si cambias varias cosas el mismo día no sabrás cuál funcionó. ${cuando}: si no mejoró, sigue con lo siguiente.`,
  };
}

/** Si todo lo demás falla (sin cliente, sin cuenta): cuándo volver a mirarlo. Nunca una lista vacía. */
const alMenosUno = (lista, hoy) => (lista.some(esPasoHacedero) ? lista : [...lista, resolverPaso("volver", { hoy })]);

/**
 * Los pasos del consejo de una fila ya revisada (una campaña, un conjunto o un anuncio con su `veredicto`). Primero, si
 * toca, «Revisar la página» o «Revisar el WhatsApp» (lib/revisarDestino.js); después, los de su veredicto.
 * `ctx`: { slug, cuenta, hoy, campana, negocio, nivel, puedeSubir (hay botón de subir en esta pantalla),
 * agregarAnuncio (la pantalla sabe abrir «Agregar un anuncio a este conjunto») }. Lo heredado (su consejo está en su
 * conjunto) no lleva ninguno. Con varios cambios, el primero lleva `unoALaVez` (la frase de «un cambio a la vez»). Pura.
 * → [{ id, tipo, icono, texto, ruta | href | frase | destino | conjuntoId, accion, unoALaVez? }]
 */
export function pasosDelConsejo(fila, ctx = {}) {
  const v = fila?.veredicto;
  if (!v || v.heredado) return [];
  const propio = { ...ctx, enlace: fila.enlace ?? "", nivel: ctx.nivel ?? fila.nivel ?? "campana", id: fila.id, conjuntoId: fila.conjuntoId ?? "" };
  const salida = [];
  const antes = revisarAntes(fila, { campana: ctx.campana, negocio: ctx.negocio });
  if (antes) salida.push({ ...resolverPaso("destino", { ...propio, destino: antes }), primero: true });
  const ids = v.id === "completar" && v.formulario ? PASOS_FORMULARIO_SIN_NUMERO : VEREDICTOS_CONSEJO[v.id] ?? ["volver"];
  for (const idPaso of ids) {
    if (idPaso === "formulario") {
      // «Revisar el formulario» (si no salió ya arriba, como lo primero).
      if (!antes) salida.push(resolverPaso("destino", { ...propio, destino: "formulario" }));
    } else if (idPaso === "acciones") {
      // Las de ahora y, en lo que funciona, las de «cuando toque cambiar» (`luego`).
      for (const a of [...(v.acciones ?? []), ...(v.luego ?? [])]) {
        const paso = ACCIONES_CONSEJO[a.ir || a.id];
        const r = paso ? resolverPaso(paso, { ...propio, accion: a }) : null;
        if (r) salida.push({ ...r, accion: a });
      }
    } else if (idPaso === "subir") {
      if (v.sugerencia && propio.nivel === "conjunto" && ctx.puedeSubir !== false) salida.push({ ...resolverPaso("subir", propio), sugerencia: v.sugerencia });
    } else salida.push(resolverPaso(idPaso, propio));
  }
  const lista = alMenosUno(limpios(salida), ctx.hoy);
  // Con varias cosas que cambiar, el primer cambio lleva la nota de «un cambio a la vez» (la pinta PasosConsejo.jsx).
  const orden = unoALaVez(lista, { hoy: ctx.hoy });
  return orden ? lista.map((p) => (p === orden.primero ? { ...p, unoALaVez: orden.texto } : p)) : lista;
}

/** Por qué una alerta manda a revisar el destino (lo que «Revisar la página / el WhatsApp» señala arriba). */
const MOTIVO_DE_ALERTA = Object.freeze({ "destino-roto": "sin-resultados", "sin-resultado": "sin-resultados", "destino-cae": "pocos-mensajes" });

/** El destino que hay que revisar por una alerta del día a día: el de su canal, el de su resultado o el del negocio. */
function destinoDeAlerta(a, ctx) {
  const delPixel = String(a?.tipo ?? "").startsWith("pixel-");
  const tipoResultado = delPixel || a?.canal === "web" || a?.nombreResultado === "compras" ? "compra" : a?.nombreResultado === "clientes potenciales" ? "cliente"
    : a?.canal === "whatsapp" || a?.nombreResultado === "conversaciones" ? "conversacion" : "";
  return {
    tipo: tipoDeDestino({ tipoResultado, negocio: ctx.negocio }),
    motivo: MOTIVO_DE_ALERTA[a?.tipo] ?? (delPixel ? "pixel" : ""),
    porque: a?.titulo ? `${a.titulo}. Antes de cambiar el anuncio, mira a dónde llega esa gente.` : "",
  };
}

/**
 * Los pasos de una alerta del día a día (lib/alertas3q.js) o de lo grave del cron. `ctx`: { slug, cuenta, hoy, negocio,
 * pixelId }. Un tipo que no esté en la tabla no se queda sin salida: abre el Administrador de anuncios. Pura.
 */
export function pasosDeAlerta(alerta, ctx = {}) {
  const entrada = ALERTAS_CONSEJO[alerta?.tipo] ?? ["cuenta", "volver"];
  const ids = typeof entrada === "function" ? entrada(alerta) : entrada;
  const objeto = alerta?.anuncioId ? { nivel: "anuncio", id: alerta.anuncioId } : alerta?.campanaId ? { nivel: "campana", id: alerta.campanaId } : { nivel: "campana", id: "" };
  const propio = { ...ctx, ...objeto, enlace: "", destino: destinoDeAlerta(alerta, ctx), campana: alerta?.campana ? { nombre: alerta.campana } : null };
  return alMenosUno(limpios(ids.map((id) => resolverPaso(id, propio))), ctx.hoy);
}

// ------------------------------------------------------------
// Muchas conversaciones y pocas ventas
// ------------------------------------------------------------

/** Con menos conversaciones que éstas no se dice que «llegan muchas y se cierran pocas» (las mismas de la tasa medida). */
export const MIN_CONVERSACIONES_VENTAS = 20;

/**
 * MUCHAS CONVERSACIONES Y POCAS VENTAS: los anuncios traen gente a WhatsApp y de ahí salen pocas ventas: la tasa de
 * cierre MEDIDA (ventas apuntadas ÷ conversaciones de Meta) queda por debajo de la que usan las cuentas del negocio.
 * Ahí el anuncio ya hizo su parte: lo que se arregla es cómo se atiende y se cierra. El paso abre el PROCESO DE VENTA
 * por WhatsApp del cliente (Marca → WhatsApp: guiones, respuestas rápidas y etiquetas), no el anuncio.
 * `resumen`: el de `resumenVentas` (lib/ventasSemana.js): { tasa: { tasa, ventas, conversaciones }, roas, porDefecto };
 * `roasEquilibrio`: el del número mágico; `kitWhatsApp`: si ya tiene kit (true / false / null).
 * → null si no es el caso (o faltan datos), o { titulo, porque, kit, pasos: [el botón] }. Pura.
 */
export function consejoDeVentas({ resumen = null, roasEquilibrio = null, kitWhatsApp = null, slug = "" } = {}) {
  const t = resumen?.tasa;
  const conversaciones = Number(t?.conversaciones) || 0;
  const esperada = Number(resumen?.porDefecto) > 0 ? Number(resumen.porDefecto) : null;
  if (!t || t.tasa == null || esperada === null || conversaciones < MIN_CONVERSACIONES_VENTAS || !(t.tasa < esperada)) return null;
  const paso = resolverPaso("whatsapp", { slug });
  if (!paso) return null;
  const ventas = Number(t.ventas) || 0;
  const pct = (x) => `${String(Math.round(x * 1000) / 10).replace(".", ",")} %`;
  const pierde = Number(resumen.roas) > 0 && Number(roasEquilibrio) > 0 && Number(resumen.roas) < Number(roasEquilibrio);
  return {
    titulo: "Llegan conversaciones y se cierran pocas ventas",
    porque: `De ${conversaciones} conversaciones que empezaron los anuncios salieron ${ventas} ${ventas === 1 ? "venta" : "ventas"}: se cierra el ${pct(t.tasa)}, y las cuentas del negocio esperan el ${pct(esperada)}.${pierde ? " Por eso lo vendido no llega al equilibrio." : ""} El anuncio ya hizo su parte, que es traer a la gente: lo que falta está en cómo se atiende y se cierra por WhatsApp. Un anuncio nuevo no lo arregla.`,
    kit: kitWhatsApp === false ? "Este cliente todavía no tiene su kit de WhatsApp: ármalo ahí mismo (guiones, respuestas rápidas y etiquetas)." : kitWhatsApp === true ? "Ya tiene su kit: repasa con quien contesta que lo esté usando, sobre todo el guion de cierre y el seguimiento." : "",
    pasos: [paso],
  };
}

// ------------------------------------------------------------
// Antes de pausar
// ------------------------------------------------------------

/**
 * ANTES DE PAUSAR: ¿este anuncio es el ÚNICO encendido de su conjunto? Si lo es, al pausarlo el conjunto sigue «activo»
 * en Meta pero deja de mostrar anuncios: la pantalla lo pregunta antes (anuncios/DialogoPausar.jsx). Con lo que el árbol
 * ya tiene cargado (`buscarEnArbol` → { fila, campana, conjunto }): no se le pregunta nada a Meta. Si el conjunto o la
 * campaña ya están en pausa, no hay nada que avisar. → el conjunto, o null. Pura.
 */
export function antesDePausar({ fila = null, campana = null, conjunto = null } = {}) {
  if (fila?.nivel !== "anuncio" || !fila.encendido || !conjunto || conjunto === fila) return null;
  if (conjunto.encendido === false || campana?.encendido === false) return null;
  const encendidos = (conjunto.anuncios ?? []).filter((a) => a.encendido);
  return encendidos.length === 1 && String(encendidos[0].id) === String(fila.id) ? conjunto : null;
}

/**
 * Lo mismo en la revisión 3Q, donde todo lo que sale está encendido: el anuncio es el único de su conjunto (sin contar
 * los que ya se pausaron desde esta pantalla, `pausados`). → el conjunto ({ id, nombre }), o null. Pura.
 */
export function unicoEnLaRevision(campana, anuncio, pausados = []) {
  const conjuntoId = String(anuncio?.conjuntoId ?? "");
  if (!conjuntoId) return null;
  const fuera = new Set([...pausados].map(String));
  if (fuera.has(conjuntoId)) return null;
  const hermanos = (campana?.anuncios ?? []).filter((a) => String(a.conjuntoId ?? "") === conjuntoId && !fuera.has(String(a.id)));
  if (!(hermanos.length === 1 && String(hermanos[0].id) === String(anuncio.id))) return null;
  return (campana?.conjuntos ?? []).find((s) => String(s.id) === conjuntoId) ?? { id: conjuntoId, nombre: "" };
}
