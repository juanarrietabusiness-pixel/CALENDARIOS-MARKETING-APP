// ============================================================
// La REVISIÓN ANTES DE PUBLICAR una campaña (28 de diciembre)
//
// Antes de subir un borrador a Meta, la pantalla enseña una lista en verde, amarillo y rojo: el anuncio (lo que
// dice), el destino (a dónde manda) y la cuenta (desde dónde sale). Hasta ahora sólo se miraba que no faltara ningún
// dato (`validarBorrador`); lo que Meta rechaza por POLÍTICAS, un enlace roto o una cuenta desactivada se descubría
// después, en el Administrador de anuncios.
//
// LAS CUATRO LUCES
//   · rojo      no se sube. Lo que falta, lo que no abre, lo que Meta rechaza seguro.
//   · amarillo  se puede subir, pero conviene mirarlo.
//   · manual    «revísalo tú»: lo que el calendario NO puede leer (lo escrito dentro de una imagen, lo que Meta no
//               contestó). Nunca se pinta en verde algo que no se pudo comprobar.
//   · verde     comprobado.
//
// Un rojo que sale de una REGLA DE TEXTO (una frase que parece hablar de quien lee) puede equivocarse: la persona lo
// puede dar por revisado (`borrador.revisados`) y pasa a amarillo. Los rojos de hechos (falta un dato, el enlace da
// error, la cuenta está cerrada) no se pueden aceptar.
//
// PURA: recibe lo que el servidor averiguó (worker/lib/revisionPrevia.js) y no pregunta nada. La usa la pantalla
// (el paso «Revisar») y el servidor al crear (lo rojo no se crea, venga de la pantalla o de Claude).
//
// SIN PROBAR CONTRA META REAL: los estados de la cuenta y lo que contesta sobre el WhatsApp de la página y la forma de
// pago se leen como dice su documentación. Por eso lo que viene de esas lecturas nunca bloquea solo: va en amarillo.
// ============================================================

import { validarBorrador, normalizarBorrador, destinoDe, variantesDe, anunciosDelConjunto, puntoDelLocal, OBJETIVOS, CATEGORIAS_ESPECIALES, etiquetasDelAnuncio, whatsappDe, verWhatsApp, reparteLaCampana, textoReparte } from "./anuncios.js";
import { saludoDe } from "./saludoAnuncio.js";
import { fraseQueCaduca, fraseSobreQuienLee, invitaAlDestino, primeraLinea, casiIguales, PRIMERA_LINEA } from "./pauta.js";
import { ENLACE_CONDICIONES } from "./formulariosMeta.js";
import { sinTildes, PROMESA, SENALES_CATEGORIA, tiposDeNegocioEn, MIRAR_EN_LA_PIEZA } from "./politicasAnuncio.js";

export const LUCES = Object.freeze(["rojo", "amarillo", "manual", "verde"]);
export const NOMBRE_LUZ = Object.freeze({ rojo: "Hay que corregirlo", amarillo: "Conviene mirarlo", manual: "Revísalo tú", verde: "Bien" });
export const GRUPOS_REVISION = Object.freeze([
  { id: "campana", nombre: "La campaña" },
  { id: "anuncio", nombre: "Lo que dicen los anuncios" },
  { id: "destino", nombre: "A dónde llevan" },
  { id: "cuenta", nombre: "La cuenta desde la que salen" },
]);
/** Los retoques automáticos de Meta sobre el anuncio: apagados (sale tal cual) o los que Meta decida. */
export const RETOQUES = Object.freeze({
  apagados: { nombre: "Apagados", texto: "El anuncio sale tal cual lo ves: Meta no cambia la imagen ni el texto, no le añade imágenes ni videos suyos y respeta el orden del carrusel. Sólo se deja «comentarios relevantes», que no toca la pieza." },
  meta: { nombre: "Los que Meta decida", texto: "Meta puede retocar la imagen, recortarla, añadirle texto, sumar imágenes o videos suyos y cambiar el orden de los textos y de las tarjetas del carrusel." },
});
export const retoquesDe = (b) => (b?.retoques === "meta" ? "meta" : "apagados");
/** Horas sin registrar nada a partir de las cuales el píxel se da por callado (las mismas de la alerta diaria). */
const HORAS_PIXEL = 48;

// Lo que dice Meta del estado de una cuenta publicitaria (`account_status`), en palabras de la agencia.
const ESTADO_CUENTA = Object.freeze({
  1: ["verde", "La cuenta publicitaria está activa."],
  2: ["rojo", "La cuenta publicitaria está desactivada por Meta: no puede publicar anuncios. Se arregla en la calidad de la cuenta, en el Administrador de anuncios."],
  3: ["rojo", "La cuenta publicitaria tiene un pago sin cobrar: Meta no publica hasta que se pague. Revisa la forma de pago."],
  7: ["amarillo", "Meta está revisando la cuenta publicitaria: los anuncios pueden tardar en salir."],
  8: ["amarillo", "La cuenta tiene un cobro en proceso: si falla, Meta detiene los anuncios."],
  9: ["amarillo", "La cuenta está en período de gracia por un pago: conviene resolverlo antes de lanzar."],
  100: ["rojo", "La cuenta publicitaria está en proceso de cierre."],
  101: ["rojo", "La cuenta publicitaria está cerrada."],
});

/** Los textos de un anuncio que lee quien lo ve (todos sus textos, títulos y descripciones, y los de las tarjetas). */
function textosDe(a) {
  const v = variantesDe(a);
  return [...v.textos, ...v.titulos, ...v.descripciones, ...(a?.tarjetas ?? []).flatMap((t) => [t?.titulo, t?.descripcion])]
    .map((t) => String(t ?? "").trim()).filter(Boolean);
}

/** Los precios escritos en un texto → números («$1,299.50», «B/. 25», «US$ 40»). Pura. */
export function preciosEn(texto) {
  const salida = [];
  for (const m of String(texto ?? "").matchAll(/(?:US\$|\$|B\/\.?)\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g)) {
    let n = m[1];
    // «1,299.50» y «1.299,50»: el último separador con uno o dos dígitos detrás es el decimal; los demás, miles.
    const decimal = /[.,]\d{1,2}$/.exec(n)?.[0] ?? "";
    n = `${n.slice(0, n.length - decimal.length).replace(/[.,]/g, "")}${decimal ? `.${decimal.slice(1)}` : ""}`;
    const v = Number(n);
    if (Number.isFinite(v) && v > 0) salida.push(v);
  }
  return salida;
}

/** Todos los números de precio de un catálogo: { publicos: Set, privados: Set }. */
function preciosDelCatalogo(catalogo) {
  const publicos = new Set();
  const privados = new Set();
  const numeros = (t) => [...String(t ?? "").matchAll(/\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g)]
    .map((m) => preciosEn(`$${m[0]}`)[0]).filter((n) => n > 0);
  for (const p of Array.isArray(catalogo) ? catalogo : []) {
    for (const n of numeros(p?.precio)) (p?.precioPrivado ? privados : publicos).add(n);
    for (const n of numeros(p?.oferta)) publicos.add(n);
  }
  return { publicos, privados };
}

/** Lo que se le pide hacer a quien ve el anuncio, por destino: [a qué no invita, qué decir]. */
const LLAMADO = Object.freeze({
  whatsapp: ["escribir", "En un anuncio de mensajes se paga por cada conversación: dilo («escríbenos»)."],
  web: ["entrar a la web", "Di qué hacer al final: entrar, ver, pedir."],
  formulario: ["dejar los datos", "Di qué pasa al tocar: «deja tus datos y te llamamos»."],
  local: ["ir al local", "Di dónde estás y cuándo abres: «te esperamos en…»."],
});

const dominioDe = (enlace) => { try { return new URL(enlace).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** Desde cuánto se avisa de que la página tarda (lo que tarda en CONTESTAR el servidor, medido desde el Worker). */
export const MS_PAGINA_LENTA = 5000;
const segundos = (ms) => String(Math.round(Number(ms) / 100) / 10).replace(".", ",");
const TEXTO_PAGINA_LENTA = "Es lo que tardó el servidor de la página en contestar, medido desde aquí: no lo que tarda en verse entera en un teléfono con datos, que suele ser más. Con más de cinco segundos, buena parte de quien toca el anuncio se va antes de ver nada. Ábrela tú con los datos del teléfono; si tarda, pide fotos más livianas y menos ventanas que tapen.";

/** Los enlaces distintos a los que manda un borrador a la web (los de los anuncios y los de las tarjetas). Pura. */
export function enlacesDelBorrador(entrada) {
  const b = normalizarBorrador(entrada ?? {});
  if (["whatsapp", "formulario"].includes(destinoDe(b))) return [];
  const todos = b.anuncios.flatMap((a) => [a.enlace, ...(a.tarjetas ?? []).map((t) => t.enlace)]).map((e) => String(e ?? "").trim()).filter(Boolean);
  return [...new Set(todos)];
}

/**
 * La revisión entera → { puntos, cuenta, puedeSubir, resumen }.
 *
 * @param borrador   el borrador de la campaña
 * @param moneda, minimoDiario, hoy   lo de la cuenta, como en `validarBorrador`
 * @param hechos     lo que averiguó el servidor; lo que no se sabe va `null` (y sale «revísalo tú»):
 *                   { estadoCuenta, pago, pagina, instagram, whatsapp, pixeles: [{ id, ultimo, compras28? }], enlaces: { url: { ok, estado, ms?, agotado? } }, catalogo }
 *                   (`ms`: lo que tardó el servidor de la página en contestar, medido desde el Worker; sin él no se dice nada de la velocidad)
 *                   (`compras28`: las compras que registró ese píxel en 28 días; sin el dato no se afirma nada)
 * @param ahora      Date (para el píxel)
 * Cada punto: { id, grupo, luz, titulo, texto, paso?, anuncio?, aceptable?, aceptado? }.
 */
export function revisionPrevia({ borrador: entrada = {}, moneda = "USD", minimoDiario = null, hoy = "", hechos = {}, ahora = null } = {}) {
  const b = normalizarBorrador(entrada);
  const aceptados = new Set(Array.isArray(entrada?.revisados) ? entrada.revisados.map(String) : []);
  const destino = destinoDe(b);
  const whatsapp = destino === "whatsapp";
  const puntos = [];
  const poner = (p) => {
    const aceptado = p.luz === "rojo" && p.aceptable && aceptados.has(p.id);
    puntos.push(aceptado ? { ...p, luz: "amarillo", aceptado: true } : p);
  };
  const varios = b.anuncios.length > 1;
  const nombreDe = (a, i) => (varios ? `${a.nombre?.trim() || `Anuncio ${i + 1}`}: ` : "");

  // ---- La campaña: que no falte nada, y la categoría especial ----
  const errores = validarBorrador(entrada, { moneda, minimoDiario, hoy });
  if (!errores.length) poner({ id: "completo", grupo: "campana", luz: "verde", titulo: "No falta ningún dato", texto: "Objetivo, fechas, presupuesto, públicos y anuncios están completos." });
  errores.forEach((e, i) => poner({ id: `falta:${i}`, grupo: "campana", luz: "rojo", titulo: e.mensaje, texto: "", paso: e.paso, campo: e.campo, ...(e.indice != null && e.paso === 3 ? { anuncio: e.indice } : {}) }));

  // Conjuntos para una campaña que ya existe: lo que ella no admite se dice antes (lo lee el servidor de Meta).
  if (b.enCampana) {
    const c = hechos.enCampana;
    const cual = `«${c?.nombre || b.enCampana.nombre || b.enCampana.id}»`;
    if (!c) poner({ id: "en-campana", grupo: "campana", luz: "manual", titulo: `Los conjuntos van dentro de ${cual}`, texto: "No se pudo leer esa campaña. Al crear se comprueba que los admita." });
    else if (c.problemas?.length) c.problemas.forEach((t, i) => poner({ id: `en-campana:${i}`, grupo: "campana", luz: "rojo", paso: 1, titulo: `No se pueden agregar conjuntos a ${cual}`, texto: t }));
    else poner({ id: "en-campana", grupo: "campana", luz: "verde", titulo: `Los conjuntos van dentro de ${cual}`, texto: `Nacen en pausa${c.encendida ? " aunque la campaña esté encendida" : ""}, y lo que ya corre no se toca.` });
    const reparte = c?.reparte ?? reparteLaCampana(b);
    if (reparte && !c?.problemas?.length) poner({ id: "en-campana-reparte", grupo: "campana", luz: "amarillo", titulo: `Sin presupuesto propio: comparten el de la campaña, ${textoReparte(reparte, moneda)}`, texto: "Ese presupuesto no cambia. Al encender los conjuntos nuevos, Meta lo reparte entre todos y los que ya corren pueden recibir menos." });
  }

  const todoElTexto = sinTildes([b.nombre, ...b.anuncios.flatMap(textosDe)].join(" \n "));
  const marcadas = new Set(Array.isArray(b.categorias) ? b.categorias : []);
  const sugeridas = SENALES_CATEGORIA.filter((c) => c.re.test(todoElTexto) && !marcadas.has(c.id));
  const nombreCategoria = (id) => CATEGORIAS_ESPECIALES.find((c) => c.id === id)?.nombre ?? id;
  if (sugeridas.length) {
    poner({
      id: "categoria", grupo: "campana", luz: "amarillo", paso: 1,
      titulo: `Parece un anuncio de «${sugeridas.map((c) => nombreCategoria(c.id)).join("» o «")}»`,
      texto: "Meta pide marcar esa categoría especial (y entonces no deja escoger edad ni sexo). Si lo es, márcala en el paso 1; si no lo es, sigue: lo decides tú.",
    });
  } else if (marcadas.size) {
    poner({ id: "categoria", grupo: "campana", luz: "verde", titulo: `Categoría especial marcada: ${[...marcadas].map(nombreCategoria).join(", ")}`, texto: "" });
  } else {
    poner({ id: "categoria", grupo: "campana", luz: "verde", titulo: "No parece de una categoría especial", texto: "No vimos señales de crédito, empleo, vivienda ni política en los textos." });
  }

  // Los tipos de negocio con reglas propias (y edad mínima). Por palabras: avisa, no bloquea.
  const edadMenor = Math.min(...b.conjuntos.map((c) => Number(c?.publico?.edadMin ?? 18)).filter(Number.isFinite), 99);
  for (const t of tiposDeNegocioEn([b.nombre, ...b.anuncios.flatMap(textosDe)])) {
    const faltaEdad = t.edad > 0 && edadMenor < t.edad && !marcadas.size;
    poner({
      id: `negocio:${t.id}`, grupo: "campana", luz: "amarillo", ...(faltaEdad ? { paso: 2 } : {}),
      titulo: faltaEdad ? `Parece un anuncio de ${t.nombre}: sube la edad mínima a ${t.edad}` : `Parece un anuncio de ${t.nombre} («${t.frase}»)`,
      texto: `${t.regla}${faltaEdad ? ` Hoy algún público empieza en ${edadMenor} años: cámbialo en el paso 2.` : ""}${t.permiso ? " Si no tienes ese permiso, no la subas." : ""} Si no es de eso, sigue: lo decides tú.`,
    });
  }

  // ---- Lo que dicen los anuncios ----
  const { publicos, privados } = preciosDelCatalogo(hechos.catalogo);
  const hayCatalogo = publicos.size + privados.size > 0;
  let conPrecio = 0;
  let avisosDeTexto = 0;
  b.anuncios.forEach((a, i) => {
    const textos = textosDe(a);
    const junto = textos.join(" \n ");
    if (!junto) return;
    const de = nombreDe(a, i);
    const personal = textos.map(fraseSobreQuienLee).find(Boolean);
    if (personal) {
      avisosDeTexto++;
      poner({
        id: `personal:${i}`, grupo: "anuncio", luz: "rojo", aceptable: true, paso: 3, anuncio: i,
        titulo: `${de}«${personal}» parece hablar de quien lee`,
        texto: "Meta rechaza los anuncios que le dicen a la persona algo de su salud, su cuerpo, su dinero o su situación. Habla del problema o del producto, no de la persona.",
      });
    }
    const promesa = PROMESA.exec(junto)?.[1];
    if (promesa) {
      avisosDeTexto++;
      poner({
        id: `promesa:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i,
        titulo: `${de}«${promesa.trim()}» es una promesa que Meta suele frenar`,
        texto: "Lo absoluto, lo milagroso y los resultados con plazo retrasan la aprobación o la tumban. Di lo que el producto hace, sin prometer el resultado.",
      });
    }
    const caduca = textos.map(fraseQueCaduca).find(Boolean);
    if (caduca) {
      avisosDeTexto++;
      poner({ id: `caduca:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}dice «${caduca}»`, texto: "Un anuncio corre días o semanas y eso deja de ser cierto. Vale si la campaña termina ese mismo día." });
    }
    if (primeraLinea(a.texto).length > PRIMERA_LINEA) {
      avisosDeTexto++;
      poner({ id: `primera:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}la primera línea es muy larga`, texto: `Pasados unos ${PRIMERA_LINEA} caracteres, lo que engancha queda escondido detrás de «ver más».` });
    }
    if (String(a.texto ?? "").trim() && !invitaAlDestino(junto, destino)) {
      avisosDeTexto++;
      poner({ id: `llamado:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}no invita a ${LLAMADO[destino][0]}`, texto: LLAMADO[destino][1] });
    }
    if (hayCatalogo) {
      const dichos = [...new Set(textos.flatMap(preciosEn))];
      if (dichos.length) conPrecio++;
      const secretos = dichos.filter((n) => privados.has(n) && !publicos.has(n));
      const raros = dichos.filter((n) => !publicos.has(n) && !privados.has(n));
      if (secretos.length) {
        avisosDeTexto++;
        poner({ id: `precio-privado:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}publica un precio que estaba marcado «no se publica»`, texto: `El anuncio dice ${secretos.map((n) => `$${n}`).join(" y ")}. En Marca → Productos ese precio se da sólo por mensaje.` });
      }
      if (raros.length) {
        avisosDeTexto++;
        poner({ id: `precio:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}dice ${raros.map((n) => `$${n}`).join(" y ")} y ningún producto guardado tiene ese precio`, texto: "Confirma que es el precio de hoy (y el mismo que verá en la página o le dirán por mensaje). Los precios se guardan en Marca → Productos." });
      }
    }
  });
  // Con un conjunto por idea, dos anuncios de conjuntos distintos no compiten entre sí.
  const porConjunto = b.conjuntos.map((_, k) => anunciosDelConjunto(b, k));
  const juntos = (i, k) => porConjunto.some((l) => l.includes(i) && l.includes(k));
  for (let i = 0; i < b.anuncios.length; i++) {
    const j = b.anuncios.findIndex((o, k) => k > i && juntos(i, k) && String(o.texto ?? "").trim() && casiIguales(b.anuncios[i].texto, o.texto));
    if (j > 0) {
      avisosDeTexto++;
      poner({ id: `iguales:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: j, titulo: `Los anuncios ${i + 1} y ${j + 1} dicen casi lo mismo`, texto: "Meta los trata como el mismo anuncio y reparte el dinero entre dos que no se diferencian. Cambia el arranque de uno." });
      break;
    }
  }
  if (!avisosDeTexto && b.anuncios.some((a) => textosDe(a).length)) {
    poner({ id: "textos", grupo: "anuncio", luz: "verde", titulo: "Los textos no tienen frases delicadas", texto: `No hablan de quien lee, no prometen de más, no caducan${conPrecio ? " y sus precios son los de tus productos" : ""}.` });
  }
  // La misma pieza en dos anuncios (el mismo archivo): Meta los trata como uno. Que dos piezas DISTINTAS se parezcan
  // no se puede saber sin mirarlas: eso va en «revísalo tú».
  const claveDe = (a) => (a.formato === "carrusel" ? (a.tarjetas ?? []).map((t) => t?.medio?.clave ?? "").join("|") : a.medio?.clave ?? "");
  let repetida = false;
  for (let i = 0; i < b.anuncios.length && !repetida; i++) {
    const clave = claveDe(b.anuncios[i]);
    const j = clave.replace(/\|/g, "") ? b.anuncios.findIndex((o, k) => k > i && juntos(i, k) && claveDe(o) === clave) : -1;
    if (j > 0) {
      repetida = true;
      poner({ id: `misma-pieza:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: j, titulo: `Los anuncios ${i + 1} y ${j + 1} usan la misma ${b.anuncios[i].medio?.tipo === "video" ? "pieza de video" : "imagen"}`, texto: "Con la misma pieza, Meta casi no distingue uno del otro aunque cambie el texto: la prueba no enseña nada. Usa otra imagen u otro arranque del video en uno de los dos." });
    }
  }
  poner({
    id: "piezas", grupo: "anuncio", luz: "manual", paso: 3,
    titulo: "Lo que se ve y lo que está escrito dentro de la imagen o del video",
    texto: `El calendario no lo puede ver. Míralo tú: el mismo precio que el texto y ninguna promesa que el texto no haría. Meta rechaza ${MIRAR_EN_LA_PIEZA}.${b.anuncios.length > 1 && !repetida ? " Y que las piezas no se parezcan demasiado entre sí." : ""}`,
  });
  poner({
    id: "vertical", grupo: "anuncio", luz: "manual", paso: 3,
    titulo: "La versión vertical para historias y reels",
    texto: "Cada anuncio sube una sola pieza. Si es cuadrada u horizontal, en historias y reels sale pequeña y con franjas: lo mejor es que la pieza ya sea vertical (9:16 o 4:5), o subirle la versión vertical en el Ads Manager después de crearla.",
  });

  // ---- A dónde llevan ----
  if (whatsapp) {
    const numero = whatsappDe(b.whatsapp);
    const dePagina = whatsappDe(hechos.whatsappNumero);
    // El número escogido manda; sin él no se crea: después de crear no se puede cambiar.
    if (numero && dePagina && numero !== dePagina) poner({ id: "whatsapp", grupo: "destino", luz: "amarillo", titulo: `Escribirán al WhatsApp ${verWhatsApp(numero)}, que no es el de la página`, texto: `La página tiene conectado el ${verWhatsApp(dePagina)}. Si el escogido no está vinculado a la página, Meta puede no dejar crear la campaña. Después de crearla no se puede cambiar.` });
    else if (numero && hechos.whatsapp !== false) poner({ id: "whatsapp", grupo: "destino", luz: dePagina ? "verde" : "manual", titulo: `Escribirán al WhatsApp ${verWhatsApp(numero)}`, texto: b.whatsappFijo ? "Es el del conjunto: el anuncio lo hereda." : `${dePagina ? "Es el conectado a la página." : "Mira que sea el correcto y que esté vinculado a la página de Facebook."} Después de crear la campaña no se puede cambiar.` });
    else if (!numero && !b.whatsappFijo && hechos.whatsapp !== false) { /* Falta el número: ya sale en rojo arriba (validarBorrador). */ }
    else if (hechos.whatsapp === true) poner({ id: "whatsapp", grupo: "destino", luz: "verde", titulo: "La página tiene su WhatsApp conectado", texto: "El botón del anuncio abre un chat con ese número." });
    else if (hechos.whatsapp === false) poner({ id: "whatsapp", grupo: "destino", luz: "amarillo", titulo: "Meta no muestra un WhatsApp conectado a la página", texto: "Sin número conectado, el anuncio de mensajes no se puede publicar. Míralo en la página de Facebook → Configuración → WhatsApp." });
    else poner({ id: "whatsapp", grupo: "destino", luz: "manual", titulo: "El WhatsApp conectado a la página", texto: "No se pudo leer desde aquí. Antes de encender, mira en la página de Facebook que el número de WhatsApp sea el correcto." });
    const con = b.anuncios.map((a) => saludoDe(b, a)).filter((x) => x.saludo && x.mensaje);
    if (con.length === b.anuncios.length) poner({ id: "saludo", grupo: "destino", luz: "verde", titulo: "El chat abre con su saludo y su mensaje ya escrito", texto: `Saludo: «${con[0].saludo}» · Ya escrito: «${con[0].mensaje}»${new Set(con.map((x) => `${x.saludo}|${x.mensaje}`)).size > 1 ? " (cambia según el anuncio)" : ""}. Si Meta no lo acepta, se te avisa al crear.` });
    else poner({
      id: "saludo", grupo: "destino", luz: "manual",
      titulo: "El saludo y el mensaje ya escrito del chat",
      texto: "Sin escribirlos, Meta pone los suyos. Se escriben en el paso 1 (o en cada anuncio): que el mensaje ya escrito nombre el producto. Las preguntas frecuentes, sólo en campañas para quien ya conoce la marca.",
    });
  } else if (destino === "formulario") {
    if (hechos.formularios === null || hechos.formularios === undefined) poner({ id: "formulario", grupo: "destino", luz: "manual", paso: 1, titulo: `El formulario${b.formularioNombre ? ` «${b.formularioNombre}»` : ""}`, texto: "No se pudo leer desde aquí. Mira en Meta que esté activo y que pregunte lo que necesitas." });
    else if (!b.formularioId) poner({ id: "formulario", grupo: "destino", luz: "rojo", paso: 1, titulo: "Falta escoger el formulario", texto: "" });
    else if (hechos.formularios.some((f) => String(f.id) === String(b.formularioId))) poner({ id: "formulario", grupo: "destino", luz: "verde", titulo: "El formulario está activo en la página", texto: "" });
    else poner({ id: "formulario", grupo: "destino", luz: "rojo", paso: 1, titulo: "El formulario escogido no está activo en la página del cliente", texto: "Escoge otro en el paso 1 o crea uno." });
    poner({ id: "formulario-condiciones", grupo: "destino", luz: "manual", titulo: "Las condiciones de clientes potenciales de Meta", texto: `Las acepta una sola vez quien administra la página, en ${ENLACE_CONDICIONES}. Sin eso, Meta no deja crear el anuncio.` });
    poner({ id: "formulario-contactos", grupo: "destino", luz: "manual", titulo: "Quién contesta los contactos", texto: "Los datos quedan en Meta (la página → Centro de clientes potenciales): el calendario no los trae. Decide quién los mira cada día: quien espera más de unas horas se enfría." });
  } else if (destino === "local" && !enlacesDelBorrador(b).length) {
    const p = puntoDelLocal(b);
    if (p) poner({ id: "local", grupo: "destino", luz: "manual", paso: 2, titulo: `El punto del mapa${p.nombre ? `: ${p.nombre}` : ""} (a ${p.radio} km a la redonda)`, texto: `Ábrelo y mira que sea la puerta del local: https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}. El botón «Cómo llegar» lleva ahí.` });
    poner({ id: "local-resultados", grupo: "destino", luz: "manual", titulo: "Lo que esta campaña no mide", texto: "Meta la muestra a la mayor cantidad de gente cercana, pero no dice cuántos fueron al local. Pregunta en la caja cómo se enteraron, o pon en el anuncio algo que se pida allí." });
  } else {
    const enlaces = enlacesDelBorrador(b);
    for (const [i, enlace] of enlaces.slice(0, 4).entries()) {
      const r = hechos.enlaces?.[enlace];
      const corto = dominioDe(enlace) || enlace;
      if (r && r.ok && Number(r.ms) > MS_PAGINA_LENTA) poner({ id: `enlace:${i}`, grupo: "destino", luz: "amarillo", titulo: `La página abre, pero tardó ${segundos(r.ms)} segundos en contestar (${corto})`, texto: TEXTO_PAGINA_LENTA });
      else if (r && r.agotado) poner({ id: `enlace:${i}`, grupo: "destino", luz: "amarillo", paso: 3, titulo: `La página no contestó en ${segundos(r.ms)} segundos (${corto})`, texto: `No se sabe si abre. ${TEXTO_PAGINA_LENTA}` });
      else if (r && r.ok) poner({ id: `enlace:${i}`, grupo: "destino", luz: /^http:\/\//i.test(enlace) ? "amarillo" : "verde", titulo: `La página abre (${corto})`, texto: /^http:\/\//i.test(enlace) ? "Pero el enlace va sin candado (http): usa https." : "" });
      else if (r && r.estado) poner({ id: `enlace:${i}`, grupo: "destino", luz: "rojo", paso: 3, titulo: `El enlace no abre (${corto} dio error ${r.estado})`, texto: "Quien toque el anuncio llegaría a una página de error y el dinero se pierde. Corrige el enlace o arregla la página." });
      else poner({ id: `enlace:${i}`, grupo: "destino", luz: "manual", paso: 3, titulo: `Abre tú el enlace (${corto})`, texto: "No se pudo abrir desde aquí. Ábrelo en el teléfono: que cargue rápido y muestre lo mismo que promete el anuncio." });
    }
    if (enlaces.length) {
      const yaTrae = b.anuncios.every((a, i) => !etiquetasDelAnuncio(b, a, i));
      poner({ id: "seguimiento", grupo: "destino", luz: "verde", titulo: yaTrae ? "Los enlaces ya traen sus etiquetas de seguimiento" : "Los enlaces salen con etiquetas de seguimiento", texto: yaTrae ? "" : "Se añaden solas (campaña y anuncio), para ver en las estadísticas de la web de dónde vino cada visita." });
    }
    if (destino === "web" && OBJETIVOS[b.objetivo]?.pixel && String(b.pixelId ?? "").trim()) {
      const lista = hechos.pixeles;
      const p = Array.isArray(lista) ? lista.find((x) => String(x.id) === String(b.pixelId)) : null;
      const t = ahora instanceof Date ? ahora.getTime() : null;
      const ultimo = p ? Date.parse(p.ultimo ?? "") : NaN;
      if (!Array.isArray(lista) || t === null) poner({ id: "pixel", grupo: "destino", luz: "manual", titulo: "El píxel de la web", texto: "No se pudo leer su actividad. Mira en el Administrador de eventos que esté registrando visitas y compras." });
      else if (!p) poner({ id: "pixel", grupo: "destino", luz: "rojo", paso: 1, titulo: "El píxel escogido ya no está en la cuenta", texto: "Escoge otro en el paso 1." });
      else if (!Number.isFinite(ultimo)) poner({ id: "pixel", grupo: "destino", luz: "amarillo", titulo: "El píxel nunca ha registrado nada", texto: "Sin píxel activo, Meta no sabe qué anuncio vende y la campaña aprende a ciegas. Revisa que esté puesto en la web." });
      else if (t - ultimo > HORAS_PIXEL * 3600 * 1000) poner({ id: "pixel", grupo: "destino", luz: "amarillo", titulo: `El píxel no registra nada desde hace ${Math.floor((t - ultimo) / 86400000)} días`, texto: "Suele ser un cambio en la web que quitó el código. Conviene arreglarlo antes de gastar." });
      else poner({ id: "pixel", grupo: "destino", luz: "verde", titulo: "El píxel está registrando", texto: "" });
      // Que esté vivo no basta para una campaña de ventas: Meta aprende de las COMPRAS que el píxel le cuenta.
      if (p && b.objetivo === "OUTCOME_SALES" && Number.isFinite(Number(p.compras28)) && p.compras28 !== null) {
        const n = Number(p.compras28);
        if (n > 0) poner({ id: "pixel-compras", grupo: "destino", luz: "verde", titulo: `El píxel registró ${n} ${n === 1 ? "compra" : "compras"} en los últimos 28 días`, texto: "" });
        else poner({ id: "pixel-compras", grupo: "destino", luz: "amarillo", titulo: "El píxel no ha registrado ninguna compra en 28 días", texto: "Una campaña de ventas le pide a Meta que busque compradores, y Meta aprende de las compras que le cuenta el píxel. Sin ninguna, o el evento de compra no está puesto en la web (míralo en el Administrador de eventos) o todavía no hay ventas por la web: en ese caso conviene empezar por una campaña de tráfico o de mensajes." });
      }
    }
  }

  // ---- La cuenta ----
  const estado = ESTADO_CUENTA[Number(hechos.estadoCuenta)];
  if (estado) poner({ id: "cuenta", grupo: "cuenta", luz: estado[0], titulo: estado[1], texto: "" });
  else poner({ id: "cuenta", grupo: "cuenta", luz: "manual", titulo: "El estado de la cuenta publicitaria", texto: "No se pudo leer. Mira en el Administrador de anuncios que no tenga avisos." });
  if (hechos.pago === true) poner({ id: "pago", grupo: "cuenta", luz: "verde", titulo: "La cuenta tiene forma de pago", texto: "" });
  else if (hechos.pago === false) poner({ id: "pago", grupo: "cuenta", luz: "amarillo", titulo: "Meta no muestra una forma de pago en la cuenta", texto: "Sin forma de pago los anuncios no salen. Añádela en el Administrador de anuncios → Facturación." });
  else poner({ id: "pago", grupo: "cuenta", luz: "manual", titulo: "La forma de pago de la cuenta", texto: "No se pudo leer desde aquí. Mira en Facturación que la tarjeta esté vigente." });
  if (hechos.pagina === true) poner({ id: "pagina", grupo: "cuenta", luz: "verde", titulo: "El cliente tiene su página de Facebook asignada", texto: "" });
  else if (hechos.pagina === false) poner({ id: "pagina", grupo: "cuenta", luz: "rojo", titulo: "El cliente no tiene página de Facebook asignada", texto: "Los anuncios salen a nombre de una página. Asígnala en Ajustes → Integraciones." });
  if (hechos.instagram === true) poner({ id: "instagram", grupo: "cuenta", luz: "verde", titulo: "Sale también con su Instagram", texto: "" });
  else if (hechos.instagram === false) poner({ id: "instagram", grupo: "cuenta", luz: "amarillo", titulo: "Sin Instagram asignado: el anuncio sale sólo a nombre de la página", texto: "En Instagram se vería con el nombre de la página y sin perfil al que entrar. Asígnalo en Ajustes → Integraciones." });
  poner({ id: "ubicaciones", grupo: "cuenta", luz: "verde", titulo: "Sale en el feed, las historias y los reels de Facebook e Instagram, sin WhatsApp", texto: "En los estados y canales de WhatsApp el anuncio se ve pequeño y casi nadie compra desde ahí. Si Meta no acepta quitarla desde aquí, se te avisa al crear para quitarla a mano." });
  const retoques = retoquesDe(entrada);
  poner({ id: "retoques", grupo: "cuenta", luz: retoques === "meta" ? "amarillo" : "verde", titulo: `Retoques automáticos de Meta: ${RETOQUES[retoques].nombre.toLowerCase()}`, texto: RETOQUES[retoques].texto });

  const cuenta = { rojo: 0, amarillo: 0, manual: 0, verde: 0 };
  for (const p of puntos) cuenta[p.luz]++;
  const orden = (p) => LUCES.indexOf(p.luz);
  const ordenados = GRUPOS_REVISION.flatMap((g) => puntos.filter((p) => p.grupo === g.id).sort((x, y) => orden(x) - orden(y)));
  const primerRojo = ordenados.find((p) => p.luz === "rojo");
  const partes = [cuenta.verde && `${cuenta.verde} en verde`, cuenta.amarillo && `${cuenta.amarillo} en amarillo`, cuenta.manual && `${cuenta.manual} por revisar tú`, cuenta.rojo && `${cuenta.rojo} en rojo`].filter(Boolean);
  return {
    puntos: ordenados, cuenta, puedeSubir: cuenta.rojo === 0,
    resumen: `${partes.join(", ")}${primerRojo ? `: ${primerRojo.titulo.charAt(0).toLowerCase()}${primerRojo.titulo.slice(1)}` : ""}`,
  };
}

/** Lo rojo de una revisión que no es «falta un dato» (eso ya lo dice `validarBorrador`): lo que el servidor no deja crear. Pura. */
export const rojosDeRevision = (revision) => (revision?.puntos ?? []).filter((p) => p.luz === "rojo" && !p.id.startsWith("falta:"));
