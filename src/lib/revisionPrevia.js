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

import { validarBorrador, normalizarBorrador, destinoDe, OBJETIVOS, CATEGORIAS_ESPECIALES, etiquetasDelAnuncio } from "./anuncios.js";
import { fraseQueCaduca, fraseSobreQuienLee, invitaAlDestino, primeraLinea, casiIguales, PRIMERA_LINEA } from "./pauta.js";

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
  apagados: { nombre: "Apagados", texto: "El anuncio sale tal cual lo ves: Meta no cambia la imagen ni el texto." },
  meta: { nombre: "Los que Meta decida", texto: "Meta puede retocar la imagen, recortarla, añadirle texto o cambiar el orden de los textos." },
});
export const retoquesDe = (b) => (b?.retoques === "meta" ? "meta" : "apagados");
/** Horas sin registrar nada a partir de las cuales el píxel se da por callado (las mismas de la alerta diaria). */
const HORAS_PIXEL = 48;

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Promesas que Meta suele frenar: lo absoluto, lo milagroso y el resultado con plazo. Palabras sueltas, sin tildes.
const PROMESA = /(garantizad[oa]s?|100\s?%\s?(?:efectiv|segur|garantiz)|milagros?[oa]?s?|cura(?:mos|r)?\s+(?:la|el|tu)|sin\s+(?:ning[uú]n\s+)?esfuerzo|resultados?\s+(?:inmediatos?|en\s+\d+\s+(?:d[ií]as?|horas?|semanas?))|(?:baja|pierde|adelgaza)\s+\d+\s?(?:kg|kilos|libras)|gana\s+(?:hasta\s+)?\$\s?\d|hazte\s+ric[oa]|antes\s+y\s+despu[eé]s)/i;

// Señales de una categoría especial de Meta (crédito, empleo, vivienda, política). El sistema SUGIERE; la confirma una persona.
const SENALES_CATEGORIA = Object.freeze([
  { id: "FINANCIAL_PRODUCTS_SERVICES", re: /\b(prestamos?|creditos?|financiamiento|financia(?:mos|do)|hipotecas?|tarjetas? de credito|seguros? de (?:vida|auto|salud)|inversion(?:es)?|cuotas? sin interes)\b/ },
  { id: "EMPLOYMENT", re: /\b(vacantes?|estamos contratando|se busca (?:personal|vendedor|ayudante)|oferta de empleo|empleos?|unete a nuestro equipo|envia tu (?:cv|hoja de vida))\b/ },
  { id: "HOUSING", re: /\b(se (?:alquila|vende) (?:casa|apartamento|local)|apartamentos? en (?:venta|alquiler)|casas? en (?:venta|alquiler)|alquiler(?:es)?|inmobiliaria|proyecto residencial|bienes raices)\b/ },
  { id: "ISSUES_ELECTIONS_POLITICS", re: /\b(elecciones|candidat[oa]s?|vota por|partido politico|diputad[oa]s?|alcalde(?:sa)?|campana electoral)\b/ },
]);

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

/** Los textos de un anuncio que lee quien lo ve (texto, título, descripción y los de las tarjetas). */
function textosDe(a) {
  return [a?.texto, a?.titulo, a?.descripcion, ...(a?.tarjetas ?? []).flatMap((t) => [t?.titulo, t?.descripcion])]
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

const dominioDe = (enlace) => { try { return new URL(enlace).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** Los enlaces distintos a los que manda un borrador a la web (los de los anuncios y los de las tarjetas). Pura. */
export function enlacesDelBorrador(entrada) {
  const b = normalizarBorrador(entrada ?? {});
  if (destinoDe(b) === "whatsapp") return [];
  const todos = b.anuncios.flatMap((a) => [a.enlace, ...(a.tarjetas ?? []).map((t) => t.enlace)]).map((e) => String(e ?? "").trim()).filter(Boolean);
  return [...new Set(todos)];
}

/**
 * La revisión entera → { puntos, cuenta, puedeSubir, resumen }.
 *
 * @param borrador   el borrador de la campaña
 * @param moneda, minimoDiario, hoy   lo de la cuenta, como en `validarBorrador`
 * @param hechos     lo que averiguó el servidor; lo que no se sabe va `null` (y sale «revísalo tú»):
 *                   { estadoCuenta, pago, pagina, instagram, whatsapp, pixeles: [{ id, ultimo }], enlaces: { url: { ok, estado } }, catalogo }
 * @param ahora      Date (para el píxel)
 * Cada punto: { id, grupo, luz, titulo, texto, paso?, anuncio?, aceptable?, aceptado? }.
 */
export function revisionPrevia({ borrador: entrada = {}, moneda = "USD", minimoDiario = null, hoy = "", hechos = {}, ahora = null } = {}) {
  const b = normalizarBorrador(entrada);
  const aceptados = new Set(Array.isArray(entrada?.revisados) ? entrada.revisados.map(String) : []);
  const whatsapp = destinoDe(b) === "whatsapp";
  const destino = whatsapp ? "whatsapp" : "web";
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
  errores.forEach((e, i) => poner({ id: `falta:${i}`, grupo: "campana", luz: "rojo", titulo: e.mensaje, texto: "", paso: e.paso, ...(e.indice != null && e.paso === 3 ? { anuncio: e.indice } : {}) }));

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
      poner({ id: `llamado:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: i, titulo: `${de}no invita a ${whatsapp ? "escribir" : "entrar a la web"}`, texto: whatsapp ? "En un anuncio de mensajes se paga por cada conversación: dilo («escríbenos»)." : "Di qué hacer al final: entrar, ver, pedir." });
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
  for (let i = 0; i < b.anuncios.length; i++) {
    const j = b.anuncios.findIndex((o, k) => k > i && String(o.texto ?? "").trim() && casiIguales(b.anuncios[i].texto, o.texto));
    if (j > 0) {
      avisosDeTexto++;
      poner({ id: `iguales:${i}`, grupo: "anuncio", luz: "amarillo", paso: 3, anuncio: j, titulo: `Los anuncios ${i + 1} y ${j + 1} dicen casi lo mismo`, texto: "Meta los trata como el mismo anuncio y reparte el dinero entre dos que no se diferencian. Cambia el arranque de uno." });
      break;
    }
  }
  if (!avisosDeTexto && b.anuncios.some((a) => textosDe(a).length)) {
    poner({ id: "textos", grupo: "anuncio", luz: "verde", titulo: "Los textos no tienen frases delicadas", texto: `No hablan de quien lee, no prometen de más, no caducan${conPrecio ? " y sus precios son los de tus productos" : ""}.` });
  }
  poner({
    id: "piezas", grupo: "anuncio", luz: "manual", paso: 3,
    titulo: "Lo que está escrito dentro de la imagen o del video",
    texto: "El calendario no lo puede leer. Míralo tú: el mismo precio que el texto, sin «antes y después», sin promesas que el texto no haría y sin logos de otras marcas.",
  });

  // ---- A dónde llevan ----
  if (whatsapp) {
    if (hechos.whatsapp === true) poner({ id: "whatsapp", grupo: "destino", luz: "verde", titulo: "La página tiene su WhatsApp conectado", texto: "El botón del anuncio abre un chat con ese número." });
    else if (hechos.whatsapp === false) poner({ id: "whatsapp", grupo: "destino", luz: "amarillo", titulo: "Meta no muestra un WhatsApp conectado a la página", texto: "Sin número conectado, el anuncio de mensajes no se puede publicar. Míralo en la página de Facebook → Configuración → WhatsApp." });
    else poner({ id: "whatsapp", grupo: "destino", luz: "manual", titulo: "El WhatsApp conectado a la página", texto: "No se pudo leer desde aquí. Antes de encender, mira en la página de Facebook que el número de WhatsApp sea el correcto." });
  } else {
    const enlaces = enlacesDelBorrador(b);
    for (const [i, enlace] of enlaces.slice(0, 4).entries()) {
      const r = hechos.enlaces?.[enlace];
      const corto = dominioDe(enlace) || enlace;
      if (r && r.ok) poner({ id: `enlace:${i}`, grupo: "destino", luz: /^http:\/\//i.test(enlace) ? "amarillo" : "verde", titulo: `La página abre (${corto})`, texto: /^http:\/\//i.test(enlace) ? "Pero el enlace va sin candado (http): usa https." : "" });
      else if (r && r.estado) poner({ id: `enlace:${i}`, grupo: "destino", luz: "rojo", paso: 3, titulo: `El enlace no abre (${corto} dio error ${r.estado})`, texto: "Quien toque el anuncio llegaría a una página de error y el dinero se pierde. Corrige el enlace o arregla la página." });
      else poner({ id: `enlace:${i}`, grupo: "destino", luz: "manual", paso: 3, titulo: `Abre tú el enlace (${corto})`, texto: "No se pudo abrir desde aquí. Ábrelo en el teléfono: que cargue rápido y muestre lo mismo que promete el anuncio." });
    }
    if (enlaces.length) {
      const yaTrae = b.anuncios.every((a, i) => !etiquetasDelAnuncio(b, a, i));
      poner({ id: "seguimiento", grupo: "destino", luz: "verde", titulo: yaTrae ? "Los enlaces ya traen sus etiquetas de seguimiento" : "Los enlaces salen con etiquetas de seguimiento", texto: yaTrae ? "" : "Se añaden solas (campaña y anuncio), para ver en las estadísticas de la web de dónde vino cada visita." });
    }
    if (OBJETIVOS[b.objetivo]?.pixel && String(b.pixelId ?? "").trim()) {
      const lista = hechos.pixeles;
      const p = Array.isArray(lista) ? lista.find((x) => String(x.id) === String(b.pixelId)) : null;
      const t = ahora instanceof Date ? ahora.getTime() : null;
      const ultimo = p ? Date.parse(p.ultimo ?? "") : NaN;
      if (!Array.isArray(lista) || t === null) poner({ id: "pixel", grupo: "destino", luz: "manual", titulo: "El píxel de la web", texto: "No se pudo leer su actividad. Mira en el Administrador de eventos que esté registrando visitas y compras." });
      else if (!p) poner({ id: "pixel", grupo: "destino", luz: "rojo", paso: 1, titulo: "El píxel escogido ya no está en la cuenta", texto: "Escoge otro en el paso 1." });
      else if (!Number.isFinite(ultimo)) poner({ id: "pixel", grupo: "destino", luz: "amarillo", titulo: "El píxel nunca ha registrado nada", texto: "Sin píxel activo, Meta no sabe qué anuncio vende y la campaña aprende a ciegas. Revisa que esté puesto en la web." });
      else if (t - ultimo > HORAS_PIXEL * 3600 * 1000) poner({ id: "pixel", grupo: "destino", luz: "amarillo", titulo: `El píxel no registra nada desde hace ${Math.floor((t - ultimo) / 86400000)} días`, texto: "Suele ser un cambio en la web que quitó el código. Conviene arreglarlo antes de gastar." });
      else poner({ id: "pixel", grupo: "destino", luz: "verde", titulo: "El píxel está registrando", texto: "" });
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
