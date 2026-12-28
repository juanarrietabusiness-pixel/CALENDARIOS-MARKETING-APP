// ============================================================
// Las SEÑALES DE POLÍTICAS de Meta en el texto de un anuncio (28 de diciembre)
//
// Lo que Meta suele frenar, leído por palabras: una frase que habla de quien lee, una promesa de más, una categoría
// especial y los TIPOS DE NEGOCIO con reglas propias (salud, belleza, suplementos, dinero, alcohol, apuestas, citas),
// casi todos con edad mínima. Lo usan dos sitios con la misma vara:
//
//   · la revisión ANTES de publicar (lib/revisionPrevia.js): avisa y dice qué corregir;
//   · un anuncio ya RECHAZADO (lib/rechazos.js): ordena las causas probables con la frase exacta.
//
// Son reglas de PALABRAS: se equivocan en los dos sentidos. Por eso nunca deciden solas: la revisión las pone en
// amarillo (o en un rojo que una persona puede dar por revisado) y el rechazo las llama «probables».
// Escritas por la agencia a partir de las políticas públicas de Meta; no son la lista oficial ni la sustituyen. PURA.
// ============================================================

import { fraseSobreQuienLee } from "./pauta.js";

export const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Promesas que Meta suele frenar: lo absoluto, lo milagroso y el resultado con plazo. Palabras sueltas, sin tildes.
export const PROMESA = /(garantizad[oa]s?|100\s?%\s?(?:efectiv|segur|garantiz)|milagros?[oa]?s?|cura(?:mos|r)?\s+(?:la|el|tu)|sin\s+(?:ning[uú]n\s+)?esfuerzo|resultados?\s+(?:inmediatos?|en\s+\d+\s+(?:d[ií]as?|horas?|semanas?))|(?:baja|pierde|adelgaza)\s+\d+\s?(?:kg|kilos|libras)|gana\s+(?:hasta\s+)?\$\s?\d|hazte\s+ric[oa]|antes\s+y\s+despu[eé]s)/i;

// Señales de una categoría especial de Meta (crédito, empleo, vivienda, política). El sistema SUGIERE; la confirma una persona.
export const SENALES_CATEGORIA = Object.freeze([
  { id: "FINANCIAL_PRODUCTS_SERVICES", re: /\b(prestamos?|creditos?|financiamiento|financia(?:mos|do)|hipotecas?|tarjetas? de credito|seguros? de (?:vida|auto|salud)|inversion(?:es)?|cuotas? sin interes)\b/ },
  { id: "EMPLOYMENT", re: /\b(vacantes?|estamos contratando|se busca (?:personal|vendedor|ayudante)|oferta de empleo|empleos?|unete a nuestro equipo|envia tu (?:cv|hoja de vida))\b/ },
  { id: "HOUSING", re: /\b(se (?:alquila|vende) (?:casa|apartamento|local)|apartamentos? en (?:venta|alquiler)|casas? en (?:venta|alquiler)|alquiler(?:es)?|inmobiliaria|proyecto residencial|bienes raices)\b/ },
  { id: "ISSUES_ELECTIONS_POLITICS", re: /\b(elecciones|candidat[oa]s?|vota por|partido politico|diputad[oa]s?|alcalde(?:sa)?|campana electoral)\b/ },
]);

/**
 * Los tipos de negocio con reglas propias. `edad`: la edad mínima del público (0 = Meta no fija una). `permiso`: Meta
 * pide una autorización escrita ANTES de anunciar. Las palabras van sin tildes y evitan las ambiguas («vino», «bar»).
 */
export const TIPOS_DE_NEGOCIO = Object.freeze([
  {
    id: "apuestas", nombre: "juegos de azar y apuestas", edad: 18, permiso: true,
    re: /\b(apuestas?|casinos?|tragamonedas|ruleta|poker|bingo con premios? en dinero|loteria|rifas? (?:de|con) dinero)\b/,
    regla: "Meta sólo deja anunciar juegos con dinero real a quien tiene su permiso escrito, y sólo a mayores de edad. Sin ese permiso, lo rechaza siempre.",
  },
  {
    id: "citas", nombre: "servicios de citas", edad: 18, permiso: true,
    re: /\b(app de citas|sitio de citas|encuentra (?:tu )?pareja|conoce solter[oa]s|citas online)\b/,
    regla: "Los servicios de citas necesitan una autorización previa de Meta y van sólo a mayores de 18, sin imágenes sugerentes.",
  },
  {
    id: "alcohol", nombre: "bebidas alcohólicas", edad: 18, permiso: false,
    re: /\b(cervezas?|licor(?:es)?|whisky|vodka|tequila|ginebra|champana|vinos|vino (?:tinto|blanco|rosado)|ron (?:anejo|blanco)|bebidas? alcoholicas?|cocteles?|cata de vinos?)\b/,
    regla: "El alcohol se anuncia sólo a mayores de edad según la ley de cada país (18 en la mayoría, más en algunos), sin menores en la imagen y sin mostrar exceso.",
  },
  {
    id: "suplementos", nombre: "suplementos y pérdida de peso", edad: 18, permiso: false,
    re: /\b(suplementos?|quemador(?:es)? de grasa|bajar de peso|perder peso|perdida de peso|adelgaza(?:r|nte)?|detox|proteinas? en polvo|creatina|pre.?entreno)\b/,
    regla: "Los suplementos y lo que sirve para bajar de peso van sólo a mayores de 18, sin prometer resultados, sin «antes y después» y sin señalar un cuerpo como problema.",
  },
  {
    id: "belleza", nombre: "procedimientos de belleza", edad: 18, permiso: false,
    re: /\b(botox|acido hialuronico|rellenos? (?:de labios|faciales?)|cirugias? (?:plastica|estetica)|liposuccion|lipo(?:escultura|laser)|aumento de (?:senos|gluteos|labios)|depilacion laser|peeling|microblading|rinoplastia)\b/,
    regla: "Los procedimientos cosméticos van sólo a mayores de 18, sin «antes y después», sin acercar ni señalar partes del cuerpo y sin prometer el resultado.",
  },
  {
    id: "dinero", nombre: "dinero e inversiones", edad: 18, permiso: false,
    re: /\b(trading|forex|criptomonedas?|bitcoin|gana dinero|ingresos? (?:extra|pasivos?)|libertad financiera|invierte (?:desde|con)|multiplica tu dinero)\b/,
    regla: "No se promete ganar dinero ni se dan cifras de ganancia. Los préstamos y créditos llevan su categoría especial; las criptomonedas y el trading necesitan permiso de Meta.",
  },
  {
    id: "salud", nombre: "salud", edad: 0, permiso: false,
    re: /\b(clinica|consultorio|medic[oa]s?|doctor(?:a|es)?|dentista|odontolog|psicolog|terapias?|tratamientos? (?:para|de|contra)|medicamentos?|pastillas|farmacia|diagnostico)\b/,
    regla: "En salud no se promete curar ni se habla de la condición de quien lee («¿tienes ansiedad?»). Los medicamentos con receta no se anuncian sin autorización de Meta.",
  },
]);

/** Los tipos de negocio con reglas propias que asoman en unos textos → [{ id, nombre, edad, permiso, regla, frase }]. Pura. */
export function tiposDeNegocioEn(textos) {
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => String(t ?? "")).filter((t) => t.trim());
  const plano = sinTildes(lista.join(" \n "));
  return TIPOS_DE_NEGOCIO.map((t) => {
    const m = t.re.exec(plano);
    return m ? { id: t.id, nombre: t.nombre, edad: t.edad, permiso: t.permiso, regla: t.regla, frase: m[1] } : null;
  }).filter(Boolean);
}

/**
 * Las CAUSAS PROBABLES de un rechazo, leídas en el texto del anuncio, de la más frecuente a la menos:
 * [{ clase, frase, texto }]. `frase` es el trozo exacto del anuncio. Sin textos → []. Pura.
 */
export function causasProbables(textos) {
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => String(t ?? "").trim()).filter(Boolean);
  if (!lista.length) return [];
  const junto = lista.join(" \n ");
  const salida = [];
  const personal = lista.map(fraseSobreQuienLee).find(Boolean);
  if (personal) salida.push({ clase: "personal", frase: personal, texto: `«${personal}» le habla a quien lee de su salud, su cuerpo, su dinero o su situación. Es la causa más frecuente: di lo mismo hablando del producto.` });
  const promesa = PROMESA.exec(junto)?.[1];
  if (promesa) salida.push({ clase: "promesa", frase: promesa.trim(), texto: `«${promesa.trim()}» es una promesa de resultado. Quítala o di lo que el producto hace, sin asegurar el resultado.` });
  for (const t of tiposDeNegocioEn(lista)) {
    salida.push({ clase: `negocio:${t.id}`, frase: t.frase, texto: `Habla de ${t.nombre} («${t.frase}»). ${t.regla}` });
  }
  const plano = sinTildes(junto);
  const categoria = SENALES_CATEGORIA.find((c) => c.re.test(plano));
  if (categoria) {
    const frase = categoria.re.exec(plano)?.[1] ?? "";
    salida.push({ clase: "categoria", frase, texto: `«${frase}» suena a una categoría especial (crédito, empleo, vivienda o política). Si lo es, la campaña tiene que crearse con esa categoría marcada.` });
  }
  return salida.slice(0, 4);
}

/** Lo que el calendario NO puede leer y Meta sí mira en la imagen o el video (para decírselo a la persona). */
export const MIRAR_EN_LA_PIEZA = "«antes y después», partes del cuerpo en primer plano o señaladas con flechas o círculos, sangre o heridas, piel de más o poses sugerentes, y logos de otras marcas";
