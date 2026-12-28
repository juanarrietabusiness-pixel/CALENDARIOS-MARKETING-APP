// ============================================================
// EL RECORRIDO DE LA WEB: clic → visita a la página → ver un producto → agregar al carrito → iniciar el pago → compra (puro)
//
// Cuando la gente hace clic y no compra, lo fácil es culpar al anuncio. Esto mira ANTES el camino que hace esa gente en
// la web, con lo que Meta ya da en `actions` (lib/tresQ.js, `eventosWeb`: no se le pide nada nuevo), y dice en qué paso
// se pierde más gente de la cuenta:
//
//   · cada paso con su cantidad y el % que pasa del paso anterior a él;
//   · un paso que Meta no da va «sin dato», NUNCA 0 inventado. Meta omite las acciones en cero, así que un paso que no
//     viene en esta ventana sólo se cuenta como 0 si el evento SÍ existe en la ventana larga (`base`, los 30 días);
//   · con poca gente llegando (`minEntrada`) dice que aún no se sabe;
//   · «dónde se pierde más» no es el paso con menos gente (arriba siempre se pierde más): es el que queda más por debajo
//     de lo que se espera de él (`UMBRALES_RECORRIDO.esperado`: de los clics llega cerca del 70 %, de los que ven un
//     producto lo agrega cerca del 20 %, de los carritos llega al pago cerca del 50 % y de los pagos se termina cerca
//     del 30 %). Son REFERENCIAS DE PARTIDA, no medidas de este negocio;
//   · CADA corte por debajo de su referencia lleva SU arreglo concreto (`cortes`), no sólo el peor;
//   · si tras un paso con gente el siguiente no tiene NINGÚN registro, se dice tal cual: o nadie lo da, o ese evento no
//     se mide. De las dos formas hay que mirar la página.
//
// EL FORMULARIO (`recorridoFormulario`) es el mismo dibujo con dos pasos: clic → dejar los datos. Su referencia depende
// de dónde se llena: cerca del 30 % en el formulario de dentro de Meta y del 20 % en el de una página web.
//
// Lo pintan el panel 3Q de una fila (anuncios/PanelTresQ.jsx), la revisión (anuncios/Revision3Q.jsx) y «Revisar la
// página» (anuncios/RevisarDestino.jsx). Las referencias no se han contrastado con las cuentas de los clientes: son un
// punto de partida y están en un solo sitio (lib/umbrales3q.js).
// ============================================================

import { UMBRALES_RECORRIDO, UMBRALES_FORMULARIO } from "./umbrales3q.js";

/** Los pasos, en orden: cómo se llaman y cómo se dicen en una frase (ellos, uno, «que alguno…»). */
export const PASOS_RECORRIDO = Object.freeze([
  { id: "clic", nombre: "Clic en el anuncio", hacen: "dan clic", hace: "da clic", haga: "dé clic", gente: "clics" },
  { id: "visita", nombre: "Visita a la página", hacen: "llegan a la página", hace: "llega a la página", haga: "llegue a la página", gente: "visitas" },
  { id: "producto", nombre: "Ver un producto", hacen: "ven un producto", hace: "ve un producto", haga: "vea un producto", gente: "vistas de producto" },
  { id: "carrito", nombre: "Agregar al carrito", hacen: "agregan al carrito", hace: "agrega al carrito", haga: "agregue al carrito", gente: "carritos" },
  { id: "pago", nombre: "Iniciar el pago", hacen: "inician el pago", hace: "inicia el pago", haga: "inicie el pago", gente: "pagos iniciados" },
  { id: "compra", nombre: "Compra", hacen: "compran", hace: "compra", haga: "compre", gente: "compras" },
]);
const PASO = Object.fromEntries(PASOS_RECORRIDO.map((p) => [p.id, p]));

/** Qué quiere decir que la gente se pierda ANTES de cada paso, y de quién es el problema. */
const EXPLICA = Object.freeze({
  visita: "se van antes de que la página termine de abrir, o el enlace no lleva a donde debe. El problema está entre el clic y la página, no en la pieza.",
  producto: "llegan y no encuentran lo que el anuncio les enseñó. El problema está en la página a la que lleva el anuncio.",
  carrito: "lo miran y no se animan: el precio, las fotos o la confianza no terminan de convencer. El problema está en la página, no en el anuncio.",
  pago: "lo quieren y se frenan antes de pagar: suele ser el envío que aparece tarde o un carrito difícil de encontrar. El problema está en la página, no en el anuncio.",
  compra: "empiezan a pagar y no terminan: el formulario pide de más, falta su forma de pago o el pago falla. El problema está en la página, no en el anuncio.",
});

/** EL ARREGLO de cada corte: lo primero que se cambia cuando la gente se pierde antes de ese paso (palabras propias). */
export const ARREGLO_DEL_CORTE = Object.freeze({
  visita: "Abre el anuncio desde un teléfono con datos (sin wifi): que la página cargue en pocos segundos y que el enlace lleve justo a lo que enseña el anuncio.",
  producto: "Lleva el anuncio directo al producto o a la oferta que enseña, no a la portada de la tienda.",
  carrito: "Pon arriba el precio y las opiniones de clientes, con fotos claras y las medidas, y deja el botón de comprar siempre a la vista.",
  pago: "Enseña el costo del envío antes del carrito y deja bien visible el botón para pagar.",
  compra: "Que se pague en una sola pantalla, sin obligar a crear una cuenta, y con varias formas de pago.",
  datos: "Pide sólo lo necesario (nombre y teléfono suelen bastar) y repite arriba, con las mismas palabras del anuncio, qué recibe la persona por dejar sus datos.",
});

/** Lo que se dice SIEMPRE junto a una referencia: de dónde sale y qué no es. */
export const NOTA_REFERENCIAS = "Las referencias son un punto de partida para saber dónde mirar primero: no son medidas de este negocio.";

const coma = (n) => String(n).replace(".", ",");
const r1 = (n) => Math.round(n * 10) / 10;

/** «9», «2,5», «menos de 1» o «ninguno»: cuántos de cada 100 de la entrada. */
function deCada100(cantidad, entrada) {
  if (!(cantidad > 0)) return "ninguno";
  const v = (cantidad / entrada) * 100;
  if (v < 1) return "menos de 1";
  return coma(v < 10 ? r1(v) : Math.round(v));
}

/** ¿Estas cifras son de la web? (campañas de ventas o de tráfico, o cualquier fila que traiga visitas de la página). */
export function tieneRecorrido(fila, cifras = null) {
  const tipo = fila?.tipoResultado ?? "";
  if (tipo === "compra") return true;
  const e = cifras?.embudo ?? null;
  if (!e) return false;
  const conEventos = ["producto", "carrito", "pago", "compra"].some((id) => e[id] > 0);
  return tipo === "clic" ? e.visita > 0 || conEventos : conEventos && tipo !== "conversacion";
}

/**
 * El recorrido de unas cifras (`cifras3q`, con su `embudo`). `base`: las cifras de la ventana más larga (30 días), para
 * saber qué eventos existen; `dias`: los de la ventana, para la frase. Pura.
 * → { pasos: [{ id, nombre, cantidad|null, sinDato, pasa|null (% desde `desde`), desde, esperado, bajo }],
 *     entrada: { id, cantidad } | null,
 *     estado: "sin-datos" | "pocos" | "bien" | "pierde",
 *     peor: { de, a, pasa|null, esperado, sinRegistro } | null,
 *     cortes: [{ de, a, pasa|null, esperado, sinRegistro, arreglo }]  (TODOS los que quedan por debajo, el peor primero),
 *     frase, dias }
 */
export function recorridoWeb(cifras, { base = null, dias = 30, u = UMBRALES_RECORRIDO } = {}) {
  const e = cifras?.embudo ?? null;
  const b = base?.embudo ?? e;
  const pasos = PASOS_RECORRIDO.map((p) => {
    let cantidad = e?.[p.id] ?? null;
    // Los clics al enlace también llegan aparte (únicos): sirven si `actions` no trae «link_click».
    if (cantidad === null && p.id === "clic" && cifras?.clicsUnicos > 0) cantidad = cifras.clicsUnicos;
    // El evento existe (llegó en la ventana larga) y en ésta no vino: es un 0 de verdad, no un «sin dato».
    if (cantidad === null && e && b?.[p.id] > 0) cantidad = 0;
    return { id: p.id, nombre: p.nombre, cantidad, sinDato: cantidad === null, pasa: null, desde: null, esperado: null, bajo: false };
  });
  const conDato = pasos.filter((p) => !p.sinDato);
  const deLaWeb = conDato.filter((p) => p.id !== "clic");
  const salida = { pasos, entrada: null, estado: "sin-datos", peor: null, cortes: [], frase: "", dias };
  if (!deLaWeb.length) {
    salida.frase = "Meta no dio los pasos de la web (visitas, carrito, pago, compra): sin el píxel midiendo cada paso no se ve dónde se pierde la gente.";
    return salida;
  }
  // La entrada: quien llega a la página; si Meta no da las visitas, quien da clic.
  const clic = pasos.find((p) => p.id === "clic" && p.cantidad > 0) ?? null;
  let entrada = pasos.find((p) => p.id === "visita" && p.cantidad > 0) ?? clic ?? conDato[0];
  salida.entrada = { id: entrada.id, cantidad: entrada.cantidad };

  // Cada paso frente al último anterior que tiene dato (lo que va «sin dato» en medio se salta, y se espera la suma).
  let previo = null;
  let esperadoAcumulado = 1;
  const candidatos = [];
  for (const p of pasos) {
    const parte = (u.esperado[p.id] ?? 100) / 100;
    if (!previo) {
      if (!p.sinDato) previo = p;
      continue;
    }
    esperadoAcumulado *= parte;
    if (p.sinDato) {
      // Lo que no tiene registro DESPUÉS de un paso con gente (y sin nada medido más abajo): o nadie lo da, o no se mide.
      const hayMasAbajo = pasos.slice(pasos.indexOf(p) + 1).some((x) => !x.sinDato);
      if (!hayMasAbajo && previo.cantidad * esperadoAcumulado >= u.minEsperados) {
        candidatos.push({ de: previo.id, a: p.id, pasa: null, esperado: r1(esperadoAcumulado * 100), razon: 0, sinRegistro: true });
      }
      if (!hayMasAbajo) break;
      continue;
    }
    p.desde = previo.id;
    p.esperado = r1(esperadoAcumulado * 100);
    if (previo.cantidad > 0) {
      p.pasa = r1((p.cantidad / previo.cantidad) * 100);
      const juzgable = p.cantidad > 0 ? previo.cantidad >= u.minPaso : previo.cantidad * esperadoAcumulado >= u.minEsperados;
      if (juzgable) {
        const razon = p.pasa / p.esperado;
        p.bajo = razon < 1;
        candidatos.push({ de: previo.id, a: p.id, pasa: p.pasa, esperado: p.esperado, razon, sinRegistro: false });
      }
    }
    previo = p;
    esperadoAcumulado = 1;
  }

  // ¿Hay gente para decir algo? Cuenta lo de más arriba: si dan clic 400 y llegan 90, eso ya es un hallazgo.
  const arriba = clic && clic.cantidad > entrada.cantidad ? clic : entrada;
  if (!(arriba.cantidad >= u.minEntrada)) {
    salida.estado = "pocos";
    salida.frase = `Todavía llegó poca gente (${arriba.cantidad} ${PASO[arriba.id].gente} en ${dias} días): con menos de ${u.minEntrada} aún no se sabe en qué paso se pierden.`;
    return salida;
  }
  const bajos = candidatos.filter((c) => c.razon < 1).sort((x, y) => x.razon - y.razon);
  const peor = bajos[0] ?? null;
  // Cada corte por debajo de su referencia, con SU arreglo (el peor primero).
  salida.cortes = bajos.map((c) => ({ de: c.de, a: c.a, pasa: c.pasa, esperado: c.esperado, sinRegistro: c.sinRegistro, arreglo: ARREGLO_DEL_CORTE[c.a] ?? "" }));
  // Si lo que falla es llegar a la página, se cuenta desde el clic.
  if (peor?.de === "clic" && clic) entrada = clic;
  salida.entrada = { id: entrada.id, cantidad: entrada.cantidad };
  // «9 agregan al carrito», «1 agrega al carrito», «menos de 1 agrega…», «ninguno agrega…».
  const cuantos = (id) => {
    const n = deCada100(pasos.find((p) => p.id === id)?.cantidad ?? 0, entrada.cantidad);
    return `${n} ${["ninguno", "1", "menos de 1"].includes(n) ? PASO[id].hace : PASO[id].hacen}`;
  };
  const arranque = `De cada 100 que ${PASO[entrada.id].hacen}`;
  if (!peor) {
    salida.estado = "bien";
    const ultimo = [...conDato].reverse().find((p) => p.id !== entrada.id && p.id !== "clic");
    salida.frase = `${arranque}${ultimo ? `, ${cuantos(ultimo.id)}` : ""}: ningún paso se sale de lo esperable. Si faltan ventas, falta gente llegando (o gente más interesada), no un arreglo en la página.`;
    return salida;
  }
  salida.estado = "pierde";
  salida.peor = { de: peor.de, a: peor.a, pasa: peor.pasa, esperado: peor.esperado, sinRegistro: peor.sinRegistro };
  const llegan = peor.sinRegistro ? `no hay registro de que alguno ${PASO[peor.a].haga}` : cuantos(peor.a);
  const medio = peor.de === entrada.id ? `, ${peor.sinRegistro || llegan.startsWith("ninguno") ? "" : "sólo "}${llegan}` : `, ${cuantos(peor.de)} y ${llegan}`;
  const explica = EXPLICA[peor.a];
  const medir = peor.sinRegistro ? " (O ese paso no se está midiendo: compruébalo con una prueba.)" : "";
  salida.frase = `${arranque}${medio}. ${explica.charAt(0).toUpperCase()}${explica.slice(1)}${medir}`;
  return salida;
}

// ------------------------------------------------------------
// El formulario: clic → dejar los datos
// ------------------------------------------------------------

/** Los pasos del formulario, con las mismas formas que los de la web. */
const PASOS_FORMULARIO = Object.freeze([
  PASOS_RECORRIDO[0],
  { id: "datos", nombre: "Dejar los datos", hacen: "dejan sus datos", hace: "deja sus datos", haga: "deje sus datos", gente: "formularios enviados" },
]);

/** Dónde se llena el formulario, según lo que más trae la fila: dentro de Meta, en una página web o no se sabe. */
function claseDeFormulario(c, base) {
  const de = (x) => ({ meta: Number(x?.formulario?.meta) || 0, web: Number(x?.formulario?.web) || 0 });
  const a = de(c);
  const b = a.meta || a.web ? a : de(base);
  if (b.meta > 0 && b.meta >= b.web) return "meta";
  if (b.web > 0) return "web";
  return "";
}

/**
 * El recorrido de una campaña de FORMULARIO: de los que dan clic, qué parte deja sus datos, frente a su referencia (cerca
 * del 30 % si el formulario se llena dentro de Meta, del 20 % si es el de una página web; si no se sabe cuál es, la más
 * baja). Con la MISMA forma que `recorridoWeb` (lo pinta el mismo componente), más `titulo`, `nota` y `clase`.
 * `cifras`: las de `cifras3q` con tipo «cliente» (`resultados` = clientes potenciales). Pura.
 */
export function recorridoFormulario(cifras, { base = null, dias = 30, u = UMBRALES_FORMULARIO } = {}) {
  const clase = claseDeFormulario(cifras, base);
  const esperado = u.esperado[clase] ?? Math.min(u.esperado.meta, u.esperado.web);
  const clics = cifras?.clicsUnicos > 0 ? cifras.clicsUnicos : cifras?.embudo?.clic ?? null;
  const datos = cifras ? Number(cifras.resultados) || 0 : null;
  const [pClic, pDatos] = PASOS_FORMULARIO;
  const pasos = [
    { id: pClic.id, nombre: pClic.nombre, cantidad: clics, sinDato: clics === null, pasa: null, desde: null, esperado: null, bajo: false },
    { id: pDatos.id, nombre: pDatos.nombre, cantidad: datos, sinDato: datos === null, pasa: null, desde: null, esperado: null, bajo: false },
  ];
  const donde = clase === "meta" ? "el formulario se llena dentro de Meta" : clase === "web" ? "el formulario está en una página web" : "no se sabe si el formulario es el de Meta o el de una web: se usa la referencia más baja";
  const salida = {
    pasos, entrada: clics > 0 ? { id: "clic", cantidad: clics } : null, estado: "sin-datos", peor: null, cortes: [], frase: "", dias, clase,
    titulo: "El recorrido del formulario",
    nota: `Con los últimos ${dias} días. Referencia de partida: cerca del ${esperado} % de los que dan clic deja sus datos (${donde}). No es una medida de este negocio.`,
  };
  if (!(clics > 0) || datos === null) {
    salida.frase = "Meta no dio los clics o los formularios enviados de esta campaña: sin eso no se ve qué parte deja sus datos.";
    return salida;
  }
  pasos[1].desde = "clic";
  pasos[1].esperado = esperado;
  pasos[1].pasa = r1((datos / clics) * 100);
  if (!(clics >= u.minClics)) {
    salida.estado = "pocos";
    salida.frase = `Todavía hubo pocos clics (${clics} en ${dias} días): con menos de ${u.minClics} aún no se sabe si el formulario convence.`;
    return salida;
  }
  const n = deCada100(datos, clics);
  const dejan = `${n} ${["ninguno", "1", "menos de 1"].includes(n) ? pDatos.hace : pDatos.hacen}`;
  if (pasos[1].pasa >= esperado) {
    salida.estado = "bien";
    salida.frase = `De cada 100 que dan clic, ${dejan}: dentro de la referencia (${esperado}). Si faltan clientes, falta gente llegando, no un arreglo en el formulario. Lo que sigue es saber cuántos de esos datos acaban en venta.`;
    return salida;
  }
  pasos[1].bajo = true;
  salida.estado = "pierde";
  salida.peor = { de: "clic", a: "datos", pasa: pasos[1].pasa, esperado, sinRegistro: false };
  salida.cortes = [{ ...salida.peor, arreglo: ARREGLO_DEL_CORTE.datos }];
  salida.frase = `De cada 100 que dan clic, ${n === "ninguno" ? "" : "sólo "}${dejan} (la referencia es ${esperado}). Abren el formulario y lo dejan a medias: pide de más, no queda claro qué reciben o no es lo que prometía el anuncio. El problema está en el formulario, no en la pieza.`;
  return salida;
}

/**
 * El recorrido de una fila del árbol o de la revisión, o null si no tiene: el de la WEB (compras, tráfico a la tienda) o
 * el del FORMULARIO (clientes potenciales). Con sus 30 días (14 o 7 si es más nueva) y la ventana larga de base. Lo que
 * no se revisó (en pausa) sólo tiene las cifras del rango que se leyó (`ventana`). Pura.
 */
export function recorridoDeFila(fila, ventana = 30) {
  const v = fila?.ventanas ?? null;
  const [dias, c] = v ? ([30, 14, 7].map((w) => [w, v[w]]).find(([, x]) => x?.gasto > 0) ?? [30, v[30] ?? null]) : [ventana, fila?.cifras ?? null];
  if (fila?.tipoResultado === "cliente") return c ? recorridoFormulario(c, { base: v?.[30] ?? c, dias }) : null;
  // Sin el desglose por paso (una lectura de antes de que existiera) no hay nada que enseñar.
  if (!c?.embudo || !tieneRecorrido(fila, c)) return null;
  return recorridoWeb(c, { base: v?.[30] ?? c, dias });
}
