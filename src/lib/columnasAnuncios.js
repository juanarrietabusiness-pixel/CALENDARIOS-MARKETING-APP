// ============================================================
// Las COLUMNAS de Anuncios → Campañas: los conjuntos de columnas y las métricas propias (con su fórmula)
//
// Como en el Ads Manager: un conjunto de columnas es una lista ordenada de cifras. Hay cinco de la casa (3Q · WhatsApp,
// 3Q · Web, Rendimiento, Video, Entrega) y los que guarda la agencia, para todo el espacio o sólo para quien los guarda
// (tabla `anuncios_columnas`, worker/rutas/anuncios.js). Una MÉTRICA PROPIA es una fórmula sobre las cifras de Meta y
// los números del negocio («Importe gastado ÷ (Conversaciones iniciadas × Tasa de cierre)» = el costo por venta real).
//
// LA FÓRMULA se escribe como se lee: los nombres entre corchetes, números (con coma o punto), + − × ÷ y paréntesis. Se
// guarda tal cual y se interpreta aquí con un analizador propio: NUNCA con eval ni new Function. Una cifra que falta o
// una división por cero dan «—», no un número inventado.
//
// Puro: lo importan la pantalla (ArbolCampanas, DialogoColumnas) y el Worker (que vuelve a validar lo que se guarda).
// ============================================================

/** Las cifras con las que se puede escribir una fórmula. `de`: de dónde sale (cifras de la fila, la fila o el negocio). */
export const VARIABLES_FORMULA = Object.freeze([
  { id: "gasto", nombre: "Importe gastado" },
  { id: "resultados", nombre: "Resultados" },
  { id: "costoPorResultado", nombre: "Costo por resultado" },
  { id: "conversaciones", nombre: "Conversaciones iniciadas" },
  { id: "compras", nombre: "Compras" },
  { id: "valorCompras", nombre: "Valor de las compras" },
  { id: "roas", nombre: "ROAS" },
  { id: "impresiones", nombre: "Impresiones" },
  { id: "alcance", nombre: "Alcance" },
  { id: "clics", nombre: "Clics" },
  { id: "clicsUnicos", nombre: "Clics únicos en el enlace" },
  { id: "ctrUnico", nombre: "CTR único (enlace)" },
  { id: "costoClicUnico", nombre: "Costo por clic único" },
  { id: "pctMensajes", nombre: "% de mensajes" },
  { id: "clientesPotenciales", nombre: "Clientes potenciales" },
  { id: "frecuencia", nombre: "Frecuencia" },
  { id: "cpm", nombre: "CPM" },
  { id: "reproducciones3s", nombre: "Reproducciones de 3 s" },
  { id: "thruplays", nombre: "ThruPlay" },
  { id: "visitasPagina", nombre: "Visitas de la página" },
  { id: "carritos", nombre: "Agregar al carrito" },
  { id: "presupuesto", nombre: "Presupuesto diario", de: "fila" },
  { id: "numeroMagico", nombre: "Número mágico", de: "fila" },
  { id: "tasaCierre", nombre: "Tasa de cierre", de: "negocio" },
]);
const POR_NOMBRE = new Map(VARIABLES_FORMULA.map((v) => [normalizar(v.nombre), v]));

function normalizar(t) {
  return String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export class ErrorFormula extends Error {}

/** Los trozos de una fórmula: números, variables, operadores y paréntesis. Lanza ErrorFormula. */
function trocear(texto) {
  const s = String(texto ?? "");
  const trozos = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "[") {
      const fin = s.indexOf("]", i);
      if (fin < 0) throw new ErrorFormula("Falta cerrar un corchete «]».");
      const nombre = s.slice(i + 1, fin);
      const v = POR_NOMBRE.get(normalizar(nombre));
      if (!v) throw new ErrorFormula(`«${nombre.trim()}» no es una cifra que se pueda usar.`);
      trozos.push({ t: "var", id: v.id });
      i = fin + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j])) j++;
      const crudo = s.slice(i, j);
      const n = Number(crudo.replace(",", "."));
      if (!Number.isFinite(n) || (crudo.match(/[.,]/g) ?? []).length > 1) throw new ErrorFormula(`«${crudo}» no es un número.`);
      trozos.push({ t: "num", v: n });
      i = j;
      continue;
    }
    const op = { "+": "+", "-": "-", "−": "-", "*": "*", "×": "*", "/": "/", "÷": "/" }[c];
    if (op) { trozos.push({ t: "op", v: op }); i++; continue; }
    if (c === "(" || c === ")") { trozos.push({ t: c }); i++; continue; }
    throw new ErrorFormula(`«${c}» no se entiende: usa los nombres entre corchetes, números, + − × ÷ y paréntesis.`);
  }
  return trozos;
}

/**
 * La fórmula como árbol: { ast, variables } o lanza ErrorFormula con lo que está mal, en español.
 * expr := term (("+"|"-") term)* · term := factor (("*"|"/") factor)* · factor := "-" factor | num | var | "(" expr ")"
 */
export function compilarFormula(texto) {
  if (String(texto ?? "").length > 300) throw new ErrorFormula("La fórmula es demasiado larga (300 caracteres como mucho).");
  const t = trocear(texto);
  if (!t.length) throw new ErrorFormula("Escribe la fórmula.");
  let p = 0;
  const variables = new Set();
  const expr = () => {
    let izq = term();
    while (t[p]?.t === "op" && (t[p].v === "+" || t[p].v === "-")) { const op = t[p++].v; izq = { op, a: izq, b: term() }; }
    return izq;
  };
  const term = () => {
    let izq = factor();
    while (t[p]?.t === "op" && (t[p].v === "*" || t[p].v === "/")) { const op = t[p++].v; izq = { op, a: izq, b: factor() }; }
    return izq;
  };
  const factor = () => {
    const k = t[p];
    if (!k) throw new ErrorFormula("La fórmula termina a medias.");
    if (k.t === "op" && k.v === "-") { p++; return { op: "neg", a: factor() }; }
    if (k.t === "num") { p++; return { num: k.v }; }
    if (k.t === "var") { p++; variables.add(k.id); return { var: k.id }; }
    if (k.t === "(") {
      p++;
      const dentro = expr();
      if (t[p]?.t !== ")") throw new ErrorFormula("Falta cerrar un paréntesis.");
      p++;
      return dentro;
    }
    throw new ErrorFormula(k.t === ")" ? "Sobra un paréntesis «)»." : "Hay dos operaciones seguidas.");
  };
  const ast = expr();
  if (p < t.length) throw new ErrorFormula(t[p].t === ")" ? "Sobra un paréntesis «)»." : "Falta una operación entre dos cifras.");
  if (!variables.size) throw new ErrorFormula("Usa al menos una cifra entre corchetes, como [Importe gastado].");
  return { ast, variables: [...variables] };
}

/** El valor de un árbol con unas variables (id → número o null). null si falta algo o se divide entre cero. */
export function evaluarFormula(ast, vars = {}) {
  const ev = (n) => {
    if (n == null) return null;
    if ("num" in n) return n.num;
    if ("var" in n) {
      const v = vars[n.var];
      return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
    }
    const a = ev(n.a);
    if (a == null) return null;
    if (n.op === "neg") return -a;
    const b = ev(n.b);
    if (b == null) return null;
    if (n.op === "+") return a + b;
    if (n.op === "-") return a - b;
    if (n.op === "*") return a * b;
    return b === 0 ? null : a / b;
  };
  const r = ev(ast);
  return r == null || !Number.isFinite(r) ? null : r;
}

// ------------------------------------------------------------
// Las métricas propias
// ------------------------------------------------------------

export const FORMATOS_METRICA = Object.freeze({
  dinero: "Dinero",
  numero: "Número",
  porcentaje: "Porcentaje",
});

/**
 * Una métrica propia como se guarda, limpia: { nombre, formula, formato, decimales, mejor, umbral }. Lanza ErrorFormula
 * si no vale (la fórmula, el nombre). El Worker la pasa por aquí antes de guardar: lo que manda el navegador no se cree.
 */
export function limpiarMetrica(m = {}) {
  const nombre = String(m?.nombre ?? "").trim().slice(0, 60);
  if (!nombre) throw new ErrorFormula("Ponle un nombre a la métrica.");
  const formula = String(m?.formula ?? "").trim();
  compilarFormula(formula);
  const formato = FORMATOS_METRICA[m?.formato] ? m.formato : "numero";
  const decimales = Math.min(2, Math.max(0, Math.round(Number(m?.decimales ?? 2)) || 0));
  const mejor = m?.mejor === "mas" ? "mas" : "menos";
  const umbral = Number(String(m?.umbral ?? "").replace(",", "."));
  return { nombre, formula, formato, decimales, mejor, ...(m?.umbral !== "" && m?.umbral != null && Number.isFinite(umbral) && umbral > 0 ? { umbral } : {}) };
}

/** El id de columna de una métrica propia guardada. */
export const idDeMetrica = (id) => `m:${id}`;
export const esMetricaPropia = (id) => String(id).startsWith("m:");

// ------------------------------------------------------------
// Los conjuntos de columnas
// ------------------------------------------------------------

/** Los grupos del diálogo, en el orden de la maqueta; cada id está en COLUMNAS (src/lib/arbolCampanas.js). */
export const GRUPOS_COLUMNAS = Object.freeze([
  { id: "metodo", nombre: "Del método", columnas: ["tresq", "costo", "etapa", "nivel", "angulo"] },
  { id: "rendimiento", nombre: "Rendimiento", columnas: ["resultados", "costoResultado", "gasto", "presupuesto", "alcance", "impresiones", "frecuencia", "cpm"] },
  { id: "interaccion", nombre: "Interacción y clics", columnas: ["ctrUnico", "costoClicUnico", "pctResultado", "pctMensajes", "conversaciones"] },
  { id: "video", nombre: "Video", columnas: ["tasa3s", "thruplays", "tiempoVideo"] },
  { id: "web", nombre: "Web", columnas: ["compras", "valorCompras", "roas", "pctVisitas", "carritos"] },
  { id: "formulario", nombre: "Formularios", columnas: ["clientes", "pctDatos"] },
]);

/** Los de la casa: no se borran ni se cambian (se guardan como uno nuevo). */
export const CONJUNTOS_DE_LA_CASA = Object.freeze([
  { id: "3q-whatsapp", nombre: "3Q · WhatsApp", columnas: ["etapa", "tresq", "resultados", "costo", "gasto", "presupuesto", "ctrUnico", "pctMensajes", "frecuencia"] },
  { id: "3q-web", nombre: "3Q · Web", columnas: ["etapa", "tresq", "resultados", "costo", "gasto", "presupuesto", "ctrUnico", "roas", "frecuencia"] },
  { id: "3q-formulario", nombre: "3Q · Formularios", columnas: ["etapa", "tresq", "resultados", "costo", "gasto", "presupuesto", "ctrUnico", "pctDatos", "frecuencia"] },
  // Con campañas de varios canales a la vez: sólo columnas que dicen algo en TODAS las filas.
  { id: "3q-mixto", nombre: "3Q · Todos los canales", columnas: ["etapa", "tresq", "resultados", "costo", "gasto", "presupuesto", "ctrUnico", "pctResultado", "frecuencia"] },
  { id: "rendimiento", nombre: "Rendimiento", columnas: ["resultados", "costoResultado", "gasto", "presupuesto", "alcance", "impresiones", "frecuencia", "cpm", "ctrUnico"] },
  { id: "video", nombre: "Video", columnas: ["tresq", "resultados", "costoResultado", "gasto", "tasa3s", "thruplays", "tiempoVideo", "ctrUnico", "frecuencia"] },
  { id: "entrega", nombre: "Entrega", columnas: ["gasto", "presupuesto", "alcance", "impresiones", "frecuencia", "cpm", "resultados"] },
]);

/** Tope de columnas en la tabla: más no caben ni en una pantalla ancha. */
export const MAX_COLUMNAS = 16;

/**
 * Las columnas de un conjunto, limpias: sólo ids conocidos (los de `conocidas`, más las métricas propias que existan),
 * sin repetir, como mucho MAX_COLUMNAS. Lanza ErrorFormula si se queda vacío.
 */
export function limpiarColumnas(lista, { conocidas = [], metricas = [] } = {}) {
  const vale = new Set([...conocidas, ...metricas.map((m) => idDeMetrica(m.id))]);
  const salida = [...new Set((Array.isArray(lista) ? lista : []).map(String))].filter((id) => vale.has(id)).slice(0, MAX_COLUMNAS);
  if (!salida.length) throw new ErrorFormula("Escoge al menos una columna.");
  return salida;
}

/**
 * El conjunto inicial: el 3Q de lo que hacen las campañas que se ven. `canal`: el escogido («whatsapp», «web»,
 * «formulario») o "" (todos); `canales`: los que hay en la tabla. Con uno solo, el suyo; con varios a la vez y sin
 * escoger, el de todos los canales (no se mezclan el % de mensajes, el ROAS y los formularios en la misma columna).
 */
export function conjuntoPorDefecto(canal = "", canales = []) {
  const uno = canal || (canales.length === 1 ? canales[0] : canales.length > 1 ? "mixto" : "");
  return { web: "3q-web", formulario: "3q-formulario", mixto: "3q-mixto" }[uno] ?? "3q-whatsapp";
}

/** Lo escogido recordado (en este navegador): { conjunto, columnas? }. Nunca lanza. */
const CLAVE = "anuncios.columnas";
export function recordarEleccion(eleccion) {
  try { localStorage.setItem(CLAVE, JSON.stringify(eleccion)); } catch { /* sin almacenamiento: sólo no se recuerda */ }
}
export function eleccionRecordada() {
  try {
    const e = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
    return e && typeof e === "object" && typeof e.conjunto === "string" ? e : null;
  } catch {
    return null;
  }
}
