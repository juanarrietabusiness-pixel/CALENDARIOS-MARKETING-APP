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
//   · «cuando»  — si de verdad hoy no hay nada que hacer, una frase con el DÍA en que se vuelve a mirar (`frase`).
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
  // Lo que se cambia en Meta.
  adsmanager: { tipo: "meta", icono: "external", texto: "Abrir en el Administrador de anuncios" },
  cuenta: { tipo: "meta", deLaCuenta: true, icono: "external", texto: "Abrir el Administrador de anuncios" },
  eventos: { tipo: "eventos", icono: "external", texto: "Abrir el Administrador de eventos" },
  // Lo que pinta cada pantalla con sus permisos y su confirmación.
  pausar: { tipo: "pausar", icono: "pause", texto: "Pausar en Meta" },
  subir: { tipo: "subir", icono: "arrowUp", texto: "Subir el presupuesto" },
  destino: { tipo: "destino", icono: "search", texto: "Revisar el destino" },
  // Nada que hacer hoy: cuándo se vuelve a mirar.
  volver: { tipo: "cuando", dias: DIAS_PARA_VOLVER, icono: "clock", texto: "Vuelve a mirarlo" },
  aprendizaje: { tipo: "cuando", dias: UMBRALES_3Q.diasCambio, icono: "clock", texto: "No lo toques mientras aprende. Vuelve a mirarlo" },
  semana: { tipo: "cuando", dias: DIAS_PARA_REVISAR, icono: "clock", texto: "No hay nada que tocar hoy. Vuelve a revisarlo" },
});

/**
 * Las acciones de la Q3 (lib/tresQ.js: `METRICAS_Q2[x].ir`, `ACCION_OFERTA` y las que se arman en `juzgar`), por su `ir`
 * o, si no lo llevan, por su `id` → el paso que las hace.
 */
export const ACCIONES_CONSEJO = Object.freeze({ anuncios: "anuncios", ganchos: "ganchos", video: "video", adsmanager: "adsmanager", oferta: "oferta" });

/**
 * Cada veredicto (lib/tresQ.js, `VEREDICTOS`) → sus pasos, en orden. «acciones» son las de su Q3 (cada una con su
 * botón, por `ACCIONES_CONSEJO`). Lo que se cambia en Meta lleva el enlace al objeto; lo que no pide nada hoy, el día en
 * que se vuelve a mirar.
 */
export const VEREDICTOS_CONSEJO = Object.freeze({
  revisar: ["acciones", "adsmanager"],
  apagar: ["pausar", "adsmanager"],
  mejorar: ["acciones", "adsmanager"],
  renovar: ["acciones", "crear", "adsmanager"],
  vigilar: ["volver", "acciones"],
  espera: ["aprendizaje"],
  escalar: ["subir", "acciones", "adsmanager"],
  // Duplicar se hace en Meta («Duplicar» en el conjunto, con otro público); el público nuevo también se puede armar aquí.
  duplicar: ["adsmanager", "crear"],
  sano: ["semana"],
  completar: ["numeros"],
  pronto: ["volver"],
});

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
export const esPasoHacedero = (p) => Boolean(p && (p.ruta || p.href || (p.tipo === "cuando" && p.frase) || ["pausar", "subir", "destino"].includes(p.tipo)));

/** Si todo lo demás falla (sin cliente, sin cuenta): cuándo volver a mirarlo. Nunca una lista vacía. */
const alMenosUno = (lista, hoy) => (lista.some(esPasoHacedero) ? lista : [...lista, resolverPaso("volver", { hoy })]);

/**
 * Los pasos del consejo de una fila ya revisada (una campaña, un conjunto o un anuncio con su `veredicto`). Primero, si
 * toca, «Revisar la página» o «Revisar el WhatsApp» (lib/revisarDestino.js); después, los de su veredicto.
 * `ctx`: { slug, cuenta, hoy, campana, negocio, nivel, puedeSubir (hay botón de subir en esta pantalla) }. Lo heredado
 * (su consejo está en su conjunto) no lleva ninguno. Pura. → [{ id, tipo, icono, texto, ruta | href | frase | destino, accion }]
 */
export function pasosDelConsejo(fila, ctx = {}) {
  const v = fila?.veredicto;
  if (!v || v.heredado) return [];
  const propio = { ...ctx, enlace: fila.enlace ?? "", nivel: ctx.nivel ?? fila.nivel ?? "campana", id: fila.id };
  const salida = [];
  const antes = revisarAntes(fila, { campana: ctx.campana, negocio: ctx.negocio });
  if (antes) salida.push({ ...resolverPaso("destino", { ...propio, destino: antes }), primero: true });
  for (const idPaso of VEREDICTOS_CONSEJO[v.id] ?? ["volver"]) {
    if (idPaso === "acciones") {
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
  return alMenosUno(limpios(salida), ctx.hoy);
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
