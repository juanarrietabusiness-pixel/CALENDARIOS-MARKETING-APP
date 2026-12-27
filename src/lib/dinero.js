// ============================================================
// Leer una cantidad de dinero en un texto, en cualquier moneda de las que se usan aquí (puro)
//
// Antes cada lector traía su patrón y sólo veía «$», «B/.» y dólares: «45 €» no era un precio y «$ 25.900» se leía 25,9.
// Q y L son también letras sueltas («Q4», «talla L 10»): cuentan sólo como «Q45» o «L. 45».
// ============================================================

const SIMBOLO = String.raw`(?:(?:US|RD|R|C|MX|AR|COP|CLP)?\$U?|B\/\.?|S\/\.?|€|₡|₲|Bs\.?|Lps?\.|\bL\.|\bQ(?=\s?\d{2})|\b(?:USD|EUR|MXN|COP|CLP|ARS|PEN|GTQ|HNL|NIO|CRC|DOP|UYU|PYG|BRL|BOB))`;
const PALABRA = String.raw`(?:€|(?:d[oó]lares|balboas|euros|pesos|soles|colones|quetzales|lempiras|c[oó]rdobas|bol[ií]vares|bolivianos|guaran[ií]es|usd|eur|mxn|cop|clp|ars|pen)\b)`;
const NUMERO = String.raw`(\d[\d.,]*\d|\d)`;

/** Los dos patrones, nuevos en cada llamada (llevan `g`: compartidos guardarían el `lastIndex`). */
export const patronesDeDinero = () => [new RegExp(`${SIMBOLO}\\s?${NUMERO}`, "gi"), new RegExp(`${NUMERO}\\s?${PALABRA}`, "gi")];
/** ¿El texto trae dinero? */
export const hayDinero = (t) => patronesDeDinero().some((p) => p.test(String(t ?? "")));
/** ¿Este prefijo es de dinero? («$», «S/», «€») */
export const esSimbolo = (t) => new RegExp(`^\\s*(?:${SIMBOLO})\\s*$`, "i").test(String(t ?? "")) || /^\s*[QL]\s*$/.test(String(t ?? ""));

/**
 * «1,250.00», «1.250,00», «25,5», «25.900», «$ 1.250» → número. Con los dos separadores, el último es el decimal; con uno
 * solo, es decimal si lleva una o dos cifras detrás y de miles si lleva tres. NaN si no es un número. Pura.
 */
export function numeroDeDinero(texto) {
  let t = String(texto ?? "").trim().replace(/[.,]+$/, "");
  if (!/^\d[\d.,]*$/.test(t)) return NaN;
  const ultimo = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (ultimo >= 0) {
    const ambos = t.includes(".") && t.includes(",");
    if (ambos || t.length - ultimo - 1 <= 2) t = `${t.slice(0, ultimo).replace(/[.,]/g, "")}.${t.slice(ultimo + 1)}`;
    else t = t.replace(/[.,]/g, "");
  }
  return Number(t);
}

/** Las cantidades de dinero de un texto → [{ dicho, valor, index (del número), inicio (con su símbolo) }], en orden y sin repetir la misma. Pura. */
export function dineroEn(texto) {
  const t = String(texto ?? "");
  const salida = [];
  for (const patron of patronesDeDinero()) {
    for (const m of t.matchAll(patron)) {
      const valor = numeroDeDinero(m[1]);
      const index = m.index + m[0].indexOf(m[1]);
      if (Number.isFinite(valor) && !salida.some((x) => x.index === index)) salida.push({ dicho: m[0].trim(), valor, index, inicio: m.index });
    }
  }
  return salida.sort((a, b) => a.index - b.index);
}
