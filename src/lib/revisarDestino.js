// ============================================================
// REVISAR EL DESTINO antes de culpar al anuncio (puro)
//
// Cuando hay clics y no llegan compras ni mensajes, el anuncio ya hizo su parte: trajo a la gente. Lo que falla suele
// estar DESPUÉS del clic (la página, el WhatsApp, el formulario), y un anuncio nuevo no lo arregla. Esto dice:
//
//   · `revisarAntes()`       — si a una fila hay que ofrecerle primero «Revisar la página» o «Revisar el WhatsApp», y por qué;
//   · `tipoDeDestino()`      — qué clase de destino tiene: tienda web, formulario, WhatsApp o negocio con local o con cita;
//   · `arreglosDelDestino()` — la lista CORTA de arreglos, del más urgente al menos, con lo que los datos ya señalan
//                              arriba: el paso del recorrido donde se pierde gente (lib/recorridoWeb.js), el píxel que
//                              calla o registra menos (lib/alertas3q.js) y si el cliente tiene su kit de WhatsApp.
//
// Las listas están escritas con palabras propias. La de la tienda recoge lo que la agencia repasa en una página que
// vende: el precio y las opiniones arriba, fotos claras y medidas, el botón de comprar siempre a la vista, el pago en
// una sola pantalla y varias formas de pago. Las ETIQUETAS de WhatsApp que nombra son las del kit (lib/kitWhatsApp.js,
// `ETIQUETAS_BASE`): la lista es UNA y vive allí. La aplicación NO ve la página ni el chat del cliente: lo que marca como
// «los datos lo señalan» sale sólo de las cifras de Meta, y lo demás es una lista para repasar a mano. La pinta
// anuncios/RevisarDestino.jsx.
// ============================================================

import { recorridoDeFila } from "./recorridoWeb.js";
import { ETIQUETAS_BASE } from "./kitWhatsApp.js";

/** Con menos clics que esto no se puede decir que «hay clics y no pasa nada». */
export const MIN_CLICS_DESTINO = 20;

/** Las cuatro clases de destino: cómo se llaman, por dónde llega la gente y qué dice su botón. */
export const TIPOS_DESTINO = Object.freeze({
  tienda: { nombre: "Tienda web", canal: "web", boton: "Revisar la página", titulo: "Revisar la página antes de cambiar el anuncio" },
  formulario: { nombre: "Página con formulario", canal: "web", boton: "Revisar la página", titulo: "Revisar el formulario antes de cambiar el anuncio" },
  whatsapp: { nombre: "WhatsApp", canal: "whatsapp", boton: "Revisar el WhatsApp", titulo: "Revisar el WhatsApp antes de cambiar el anuncio" },
  local: { nombre: "Negocio con local o con cita", canal: "whatsapp", boton: "Revisar el WhatsApp", titulo: "Revisar el WhatsApp y la cita antes de cambiar el anuncio" },
});

/** Los tipos de negocio (lib/cicloVentas.js) que se cierran con una cita o una visita, no con un envío. */
const CON_CITA = new Set(["servicios"]);
/** Los que venden algo que se pone en un carrito. */
const CON_CARRITO = new Set(["productos", "segunda-necesidad", "producto-nuevo", "nicho", ""]);

/**
 * La clase de destino de una campaña: por lo que cuenta como su resultado (`tipoResultado` de la revisión) y, donde eso
 * no basta, por el negocio (`{ tipo, destino }` de Marca → Números del negocio). Pura.
 */
export function tipoDeDestino({ tipoResultado = "", negocio = null } = {}) {
  const tipo = String(negocio?.tipo ?? "");
  if (tipoResultado === "compra") return "tienda";
  if (tipoResultado === "cliente") return "formulario";
  if (tipoResultado === "clic") return CON_CARRITO.has(tipo) ? "tienda" : "formulario";
  if (tipoResultado === "conversacion") return CON_CITA.has(tipo) ? "local" : "whatsapp";
  if (negocio?.destino === "web") return CON_CARRITO.has(tipo) ? "tienda" : "formulario";
  return CON_CITA.has(tipo) ? "local" : "whatsapp";
}

const coma = (n) => String(n).replace(".", ",");
const NINGUNO = Object.freeze({ compra: "ninguna compra", conversacion: "ninguna conversación", cliente: "ningún cliente potencial", clic: "ninguna visita" });
const CADA = Object.freeze({ compra: "cada compra", conversacion: "cada conversación", cliente: "cada cliente potencial", clic: "cada clic" });

/** Los veredictos con los que NO se ofrece: lo que funciona, lo que espera y lo que no está entregando. */
const NO_TOCA = new Set(["sano", "escalar", "duplicar", "espera", "revisar", "pronto"]);

/**
 * ¿A esta fila hay que ofrecerle PRIMERO revisar el destino? Sí cuando hay clics y el resultado no llega: ningún
 * resultado, pocos mensajes por clic, un paso de la web donde se pierde la gente, o resultados caros con la pieza
 * recibiendo clics. `fila`: una campaña, un conjunto o un anuncio ya revisado (con `ventanas` y `veredicto`);
 * `campana`: la suya (dice qué cuenta como resultado); `negocio`: { tipo, destino }. Pura.
 * → null | { tipo, canal, boton, titulo, motivo ("sin-resultados" | "recorrido" | "pocos-mensajes" | "caro"), porque, recorrido }
 */
export function revisarAntes(fila, { campana = null, negocio = null } = {}) {
  const v = fila?.veredicto;
  if (!v || v.heredado || NO_TOCA.has(v.id)) return null;
  const tipoResultado = fila.tipoResultado || campana?.tipoResultado || "";
  if (!["compra", "conversacion", "cliente", "clic"].includes(tipoResultado)) return null;
  const ventanas = fila.ventanas ?? {};
  const [dias, c] = [30, 14, 7].map((w) => [w, ventanas[w]]).find(([, x]) => x?.gasto > 0) ?? [30, null];
  if (!c) return null;
  const clics = c.clicsUnicos ?? c.embudo?.clic ?? null;
  if (!(clics >= MIN_CLICS_DESTINO)) return null;
  const tipo = tipoDeDestino({ tipoResultado, negocio });
  const base = { tipo, canal: TIPOS_DESTINO[tipo].canal, boton: TIPOS_DESTINO[tipo].boton, titulo: TIPOS_DESTINO[tipo].titulo };
  const recorrido = TIPOS_DESTINO[tipo].canal === "web" ? recorridoDeFila({ ...fila, tipoResultado }) : null;
  const antes = "Antes de cambiar el anuncio, mira a dónde llega esa gente: si el destino falla, ningún anuncio nuevo lo arregla.";
  if (tipoResultado !== "clic" && !(c.resultados > 0)) {
    return { ...base, recorrido, motivo: "sin-resultados", porque: `Hubo ${clics} clics y ${NINGUNO[tipoResultado]} en ${dias} días. ${antes}` };
  }
  if (recorrido?.estado === "pierde") return { ...base, recorrido, motivo: "recorrido", porque: recorrido.frase };
  const pocosMensajes = (fila.q2?.metricas ?? []).find((m) => m.id === "pctMensajes" && m.mal);
  if (pocosMensajes) {
    return { ...base, recorrido, motivo: "pocos-mensajes", porque: `De cada 100 personas que dan clic sólo escriben ${coma(Math.round(pocosMensajes.valor))}. Antes de cambiar el anuncio, comprueba que abra el WhatsApp correcto y que alguien conteste.` };
  }
  const caro = ["pierde", "fuera", "caro"].includes(fila.q1) && (v.acciones ?? []).some((a) => a.id === "oferta");
  if (caro) return { ...base, recorrido, motivo: "caro", porque: `La pieza recibe clics (${clics} en ${dias} días) y aun así ${CADA[tipoResultado]} sale cara. Antes de cambiar el anuncio, mira qué pasa después del clic.` };
  return null;
}

/**
 * Cómo está el píxel según las alertas del día a día de la revisión (`alertasDia`): si no hay, si calla, si un evento
 * registra menos (o dejó de registrarse) o si la web gasta sin compras. Pura.
 * → { sin, callado, sinCompras, caidos: [«compras», …], desaparecidos: [«pagos iniciados», …] }
 */
export function saludDelPixel(alertasDia = []) {
  const de = (tipo) => (alertasDia ?? []).filter((a) => a?.tipo === tipo);
  return {
    sin: de("pixel-sin").length > 0,
    callado: de("pixel-callado").length > 0,
    sinCompras: de("pixel-sin-compras").length > 0,
    caidos: de("pixel-evento").flatMap((a) => a.eventos ?? []).filter((e) => !e.desaparecio).map((e) => e.nombre).filter(Boolean),
    // Lo que dejó de registrarse del todo (cero esta semana): la alerta fuerte.
    desaparecidos: de("pixel-evento").flatMap((a) => a.eventos ?? []).filter((e) => e.desaparecio).map((e) => e.nombre).filter(Boolean),
  };
}

// ------------------------------------------------------------
// Las listas (palabras propias). `con`: en qué pasos del recorrido perdidos se señala cada arreglo.
// ------------------------------------------------------------

const ENLACE_WHATSAPP = {
  id: "enlace", titulo: "Que el anuncio abra el WhatsApp correcto",
  detalle: "Toca el anuncio desde otro teléfono: tiene que abrir el chat del negocio, con el número de ahora y un primer mensaje ya escrito.",
};
const KIT = {
  id: "kit", titulo: "Usar el kit de WhatsApp del cliente",
  // Las etiquetas, por su nombre: las MISMAS del kit (una sola lista, lib/kitWhatsApp.js).
  detalle: `Guiones, respuestas rápidas y etiquetas (${ETIQUETAS_BASE.map((t) => t.nombre).join(", ")}), para que cualquiera que conteste lo haga igual de bien y se sepa en qué va cada conversación.`, ir: "whatsapp",
};

const LISTAS = Object.freeze({
  tienda: [
    { id: "enlace", titulo: "Que el anuncio lleve a lo que enseña", detalle: "Toca el anuncio desde tu teléfono. Tiene que abrir justo ese producto o esa oferta, no la portada ni una página de error.", con: ["visita", "producto"] },
    { id: "carga", titulo: "Que abra rápido con los datos del teléfono", detalle: "Ábrela sin wifi. Si tarda más de cinco segundos en dejar ver el producto, buena parte de la gente se va antes: fotos más livianas y menos ventanas que tapen.", con: ["visita"] },
    { id: "medir", titulo: "Que el píxel cuente cada paso", detalle: "Un paso que no se mide parece un paso que nadie da. Haz tú el recorrido completo, hasta pagar, y comprueba que Meta lo registre.", ir: "eventos" },
    { id: "precio", titulo: "El precio y las opiniones, arriba", detalle: "Lo primero que se ve del producto, sin bajar: cuánto cuesta y qué dicen quienes ya lo compraron. Y el costo del envío antes del carrito, no al final: el envío que aparece tarde espanta.", con: ["carrito", "pago"] },
    { id: "fotos", titulo: "Fotos claras y las medidas", detalle: "Varias fotos reales, de cerca y en uso, y las medidas, las tallas o lo que trae la caja. Quien no puede tocarlo necesita verlo bien para animarse.", con: ["carrito"] },
    { id: "boton", titulo: "El botón de comprar, siempre a la vista", detalle: "En el teléfono no hay que buscarlo: fijo abajo mientras se baja por la página, o repetido después de cada bloque.", con: ["carrito"] },
    { id: "pago", titulo: "Pagar en una sola pantalla", detalle: "Haz una compra de prueba: los datos, el envío y el pago en la misma pantalla, con pocos campos y sin obligar a crear una cuenta.", con: ["pago", "compra"] },
    { id: "formas", titulo: "Varias formas de pago", detalle: "Tarjeta y, además, lo que usa la gente de aquí (transferencia, billetera del teléfono, pago al recibir). Quien no encuentra la suya se va con el carrito lleno.", con: ["compra"] },
  ],
  formulario: [
    { id: "enlace", titulo: "Que el anuncio abra el formulario", detalle: "Tócalo desde el teléfono: tiene que abrir a la primera y verse entero sin agrandar la pantalla.", con: ["visita"] },
    { id: "corto", titulo: "Pedir sólo lo necesario", detalle: "Nombre y teléfono suelen bastar. Cada pregunta de más es gente que lo deja a medias.", con: ["datos"] },
    { id: "promesa", titulo: "Decir arriba qué se gana al dejar los datos", detalle: "La misma promesa del anuncio, con sus mismas palabras: qué recibe la persona y cuándo.", con: ["datos"] },
    { id: "respuesta", titulo: "Contactar el mismo día", detalle: "Un dato de hoy vale mucho más que uno de ayer: que alguien llame o escriba en horas, no en días." },
    { id: "despues", titulo: "Decir qué pasa después de enviar", detalle: "Un «te escribimos hoy por WhatsApp» evita que la persona siga buscando en otro lado." },
    { id: "medir", titulo: "Que se cuente cada formulario enviado", detalle: "Envía uno de prueba y mira que Meta lo registre como cliente potencial.", ir: "eventos" },
  ],
  whatsapp: [
    ENLACE_WHATSAPP,
    { id: "rapidez", titulo: "Contestar en minutos", detalle: "Quien escribe por un anuncio está comparando: si la respuesta tarda horas, ya le compró a otro. Fuera de horario, un mensaje automático que diga cuándo se contesta." },
    { id: "saludo", titulo: "Seguir la conversación del anuncio", detalle: "El primer mensaje tiene que hablar de lo que la persona vio (ese producto, esa oferta), no empezar de cero con un «¿en qué te ayudo?»." },
    { id: "precio", titulo: "Dar el precio y cómo se compra, sin vueltas", detalle: "En los primeros mensajes: cuánto cuesta, cómo se paga y cómo llega. Hacer esperar el precio enfría la venta." },
    KIT,
    { id: "seguimiento", titulo: "Volver a escribir a quien dejó de contestar", detalle: "Un mensaje al día siguiente recupera ventas que ya se daban por perdidas." },
  ],
  local: [
    ENLACE_WHATSAPP,
    { id: "ubicacion", titulo: "Dirección, horario y cómo llegar, en el primer mensaje", detalle: "Con la ubicación lista para abrir en el mapa. Si hay que preguntarlo, mucha gente no pregunta." },
    { id: "cita", titulo: "Ofrecer una hora concreta, y pronto", detalle: "«¿Te va mañana a las 10?» cierra más que «cuando gustes». Y contestar en minutos, no en horas." },
    { id: "precio", titulo: "Decir el precio, o desde cuánto, antes de la cita", detalle: "Quien no sabe cuánto va a pagar no aparta la hora." },
    { id: "recordatorio", titulo: "Recordar la cita el día antes", detalle: "Un mensaje corto reduce mucho los que no llegan." },
    KIT,
  ],
});

/**
 * La lista de arreglos de un destino, del más urgente al menos, con lo que los datos señalan ARRIBA. `tipo`: el de
 * `tipoDeDestino`; `recorrido`: el de la web (lib/recorridoWeb.js), si lo hay; `pixel`: `saludDelPixel()`;
 * `kitWhatsApp`: true / false, o null si no se sabe; `sinMensajes`: hay clics y no escribe casi nadie. Pura.
 * → [{ id, titulo, detalle, estado: "" | "senalado" | "listo", senal, ir }]
 */
export function arreglosDelDestino({ tipo = "whatsapp", recorrido = null, pixel = null, kitWhatsApp = null, sinMensajes = false } = {}) {
  const lista = LISTAS[tipo] ?? LISTAS.whatsapp;
  const peor = recorrido?.estado === "pierde" ? recorrido.peor : null;
  // Todos los pasos que quedan por debajo de su referencia (no sólo el peor): cada arreglo se señala en el suyo.
  const bajos = new Set((recorrido?.estado === "pierde" ? recorrido.cortes ?? [] : []).map((c) => c.a));
  const tambien = new Set();
  const salida = lista.map((x) => {
    const item = { id: x.id, titulo: x.titulo, detalle: x.detalle, estado: "", senal: "", ir: x.ir ?? "" };
    if (x.id === "medir") {
      if (pixel?.sin) Object.assign(item, { estado: "senalado", senal: "La cuenta no tiene píxel: hoy no se mide nada de la web." });
      else if (pixel?.callado) Object.assign(item, { estado: "senalado", senal: "El píxel dejó de registrar: lo que se ve de la web ya no es de fiar." });
      else if (pixel?.desaparecidos?.length) Object.assign(item, { estado: "senalado", senal: `El píxel dejó de registrar ${pixel.desaparecidos.join(", ")}: cero en 7 días. Arregla esto antes de juzgar nada más.` });
      else if (pixel?.caidos?.length) Object.assign(item, { estado: "senalado", senal: `El píxel registra menos ${pixel.caidos.join(", ")} que la semana anterior.` });
      else if (pixel?.sinCompras) Object.assign(item, { estado: "senalado", senal: "La web gastó y el píxel no registró ninguna compra en 7 días." });
      else if (peor?.sinRegistro) Object.assign(item, { estado: "senalado", senal: "Hay un paso sin ningún registro: puede que nadie lo dé o que no se esté midiendo." });
    } else if (x.id === "kit") {
      if (kitWhatsApp === true) Object.assign(item, { estado: "listo", senal: "Ya tiene su kit en Marca → WhatsApp: comprueba que quien contesta lo esté usando." });
      else if (kitWhatsApp === false) Object.assign(item, { estado: "senalado", senal: "Todavía no tiene kit de WhatsApp: se arma en Marca → WhatsApp." });
    } else if (x.id === "enlace" && sinMensajes && (tipo === "whatsapp" || tipo === "local")) {
      Object.assign(item, { estado: "senalado", senal: "Dan clic y casi nadie escribe: lo primero es comprobar que el chat abra." });
    } else if (peor && x.con?.includes(peor.a)) {
      Object.assign(item, { estado: "senalado", senal: "Los datos lo señalan: aquí es donde se pierde más gente." });
    } else if (x.con?.some((id) => bajos.has(id))) {
      Object.assign(item, { estado: "senalado", senal: "Los datos lo señalan: este paso también queda por debajo de su referencia." });
      tambien.add(item.id);
    }
    return item;
  });
  // Lo señalado primero (sin el píxel midiendo, lo demás no se puede ver): el píxel, donde se pierde MÁS gente y los
  // otros pasos por debajo de su referencia; el resto, en su orden de urgencia.
  const peso = (x) => (x.estado === "senalado" ? (x.id === "medir" ? 0 : tambien.has(x.id) ? 2 : 1) : 3);
  return salida.map((x, i) => ({ x, i })).sort((a, b) => peso(a.x) - peso(b.x) || a.i - b.i).map(({ x }) => x);
}
