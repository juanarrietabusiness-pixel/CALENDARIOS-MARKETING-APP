// ============================================================
// EL PLAN DE CAMPAÑAS: el ciclo de ventas entero como campañas para montar en el Ads Manager (puro)
//
// La agencia monta las campañas en el Ads Manager o desde Anuncios → Crear del cliente (en pausa o lanzadas); el calendario le
// da la campaña COMPLETA sugerida y una guía para montarla (C.1–C.3 de docs/propuesta-curso-campanas.md). Las ideas del
// curso de campañas (módulos 5 y 5.7), con palabras propias: la licencia de su método no deja copiar su texto.
//
//   · `planDelCiclo()`   — las campañas: presentación y evaluación (cuenta nueva) o las cuatro (con historial), y la de
//                          TEMPORADA si el mes trae oferta o fecha comercial (con su presupuesto aparte y sus fechas).
//                          Cada una con su objetivo (cicloDe), su presupuesto (la inversión del mes de los números del
//                          negocio × el reparto del Manual), dónde va el presupuesto (campaña o conjuntos, como el Excel
//                          de estrategia de la agencia), sus conjuntos con públicos y exclusiones concretos, los tipos
//                          de arte y niveles que tocan, cuántos anuncios, la configuración y los avisos.
//   · `candidatasDelCalendario()` y `conPiezas()` — qué pieza va en cada anuncio: primero lo PUBLICADO que mejor
//                          funcionó en orgánico (la misma cuenta de «Lo mejor», `rindesDePropias`) si su texto sirve
//                          para pauta, luego lo marcado «Va a pauta» con esa etapa; lo que falte, a producir. Dos
//                          anuncios con el mismo tipo de arte y la misma composición son UNO para Meta: se avisa y no
//                          se ponen dos.
//   · `guiaDeMontaje()`  — en el orden del Ads Manager (públicos → campaña → conjunto → anuncio), cada paso con lo que
//                          se copia y su casilla (`id` estable: el progreso se guarda por él).
//   · `hojasDelPlan()`   — las 5 hojas del Excel de estrategia de la agencia, llenas (lib/xlsx.js las empaqueta).
//   · `planATextoCiclo()`— todo en texto, para copiarlo (y lo que lee Claude por `plan_de_campanas`).
//
// Los NOMBRES siguen la nomenclatura del Manual con `{etapa}`: así la revisión de lo que corre (la de las 3 Q) sabe de
// qué etapa es cada campaña por su nombre. Si el Manual guardado no lleva `{etapa}` (uno de antes), se pone detrás del
// cliente.
// ============================================================

import { localActual } from "./local.js";
import { ETAPAS_CICLO, etapaCiclo, idEtapaCiclo, nombreEtapaCiclo, tipoNegocioDe, destinoNegocioDe } from "./cicloVentas.js";
import { cicloDe } from "./cicloNegocio.js";
import { tipoArteDe, limpiarTiposArte, tipoArteDePost } from "./tiposArte.js";
import { maletasQueFaltan, avisoDeMaletas } from "./maletas.js";
import { objetivo as objetivoDelNegocio, limpiarNegocio, numero, alCanal, canalesDe } from "./numerosNegocio.js";
import { limpiarManual, nombreConPlantilla } from "./estratega.js";
import { limpiarReparto, limpiarAnunciosPorConjunto, repartoDelCliente } from "./manualCiclo.js";
import { nivelesParaHuecos, cuentaDeNiveles, esNivelFrio, NIVELES_DE_ETAPA } from "./textosNivel.js";
import { limpiarQue, limpiarAnunciosPlan, idDeHueco, huecoDeId, PARA_QUE_CAMPANA, faltanTextos, textosATexto } from "./anunciosPlan.js";
import { limpiarPauta, limpiarAnuncio, problemasDePauta, deLaOferta, NIVEL_POR_ETAPA, nombreDeBoton, botonPorDefecto, primeraLinea } from "./pauta.js";
import { nombreDeNivel } from "./consciencia.js";
import { fechasDelMes } from "./fechasEspeciales.js";
import { sumarDias, diasEntre } from "./agenda.js";
import { limpiarEstudio, productosActivos, angulosDeProducto } from "./estudioMercado.js";
import { numeroMagicoDelCliente } from "./numerosNegocio.js";
import { rindesDePropias } from "./loMejor.js";
import { vigenciaComoAnuncio, ofertasVigentes } from "./vigenciaAnuncio.js";
import { ETIQUETAS_BASE } from "./kitWhatsApp.js";
import { PAISES } from "./paises.js";

/** El presupuesto mensual se reparte en 30 días para el diario (como el Excel de la agencia). */
export const DIAS_DEL_MES = 30;
/** Por debajo de esto al día, un conjunto casi no sale (Meta pide alrededor de 1 $ diario por conjunto). */
export const MIN_DIARIO = 1;
/** Lo publicado que se propone pautar: lo que rindió al menos esto contra la mediana de su cuenta. */
export const RINDE_PARA_PAUTA = 1.2;
/** La campaña de temporada empieza unos días antes de su fecha. */
export const DIAS_ANTES_TEMPORADA = 7;
/** Lo que se sugiere para la temporada (aparte del reparto): este % de la inversión del mes, en 30 días. */
export const PCT_TEMPORADA = 20;
/** De cuántos meses atrás se buscan piezas (además del del plan). */
export const MESES_DE_PIEZAS = 3;
/**
 * Con POCO presupuesto el plan arma menos campañas desde el principio (antes sólo lo sugería en un aviso): hasta
 * `INVERSION_DOS_CAMPANAS` al mes, presentación y evaluación; hasta `INVERSION_UNA_CAMPANA`, sólo presentación. Repartir
 * poco dinero entre cuatro campañas deja a cada una sin salir de la fase de aprendizaje. Sólo cuando la agencia no
 * escogió las campañas en «¿Qué vas a hacer?»: escogerlas manda, y «Armar las cuatro» (`ajustes.todas`, guardado con el plan del mes) lo apaga. En la moneda de la cuenta.
 */
export const INVERSION_DOS_CAMPANAS = 600;
export const INVERSION_UNA_CAMPANA = 200;
/**
 * La campaña de ASCENSIÓN (venderle otra vez a quien ya compró) pide cuatro cosas JUNTAS: que sus clientes vuelvan a
 * comprar, una cuenta con historial, MÁS de esto al mes y un público de clientes de buen tamaño (ese tamaño no se lee
 * aquí: se avisa para comprobarlo en el Ads Manager). Escogerla en «¿Qué vas a hacer?», «Armar las cuatro» o un reparto
 * a mano del cliente mandan, como con `INVERSION_DOS_CAMPANAS`. En la moneda de la cuenta.
 */
export const INVERSION_ASCENSION = 1000;
/**
 * Con historial y esto al mes O MÁS, el plan se monta «para crecer»: de los anuncios de cada conjunto (de 4 a 6) se deja
 * encendida la mitad y la otra mitad queda apagada, de reserva; y se recuerda que una idea que funciona merece su propio
 * conjunto con tres anuncios o más. Es una indicación: la estructura del plan no cambia.
 */
export const INVERSION_CRECER = 1000;
/** Desde cuántos anuncios por conjunto se deja una mitad de reserva. */
export const MIN_ANUNCIOS_RESERVA = 4;
/**
 * Un CONJUNTO POR IDEA («para crecer», en presentación): de MIN_IDEAS a MAX_IDEAS ángulos de venta, cada uno en su
 * conjunto con sus propios anuncios (MIN_ANUNCIOS_IDEA o más), así el dinero de cada idea se ve por separado. Sólo si a
 * cada conjunto le toca un presupuesto que sirva. `MAX_ANUNCIOS_IDEAS`: los de toda la campaña (lo que se crea de una vez).
 */
export const MIN_IDEAS = 2;
export const MAX_IDEAS = 3;
export const MIN_ANUNCIOS_IDEA = 3;
export const MAX_ANUNCIOS_IDEAS = 12;
/** A cuántos TIPOS DE CLIENTE del estudio les habla el plan. */
export const MIN_PERSONAS = 2;
export const MAX_PERSONAS = 4;
/** Cuántos anuncios distintos lleva una campaña: los de cada conjunto o, con un conjunto por idea, los de todas. Pura. */
export const huecosDeCampana = (c) => c?.huecos ?? c?.anunciosPorConjunto ?? 0;
/**
 * El conjunto de un anuncio en una campaña con un conjunto por idea: el de SU ángulo y, si el suyo no es de ninguno, el
 * que le toca por su sitio. "" si la campaña no va por ideas (todos los anuncios van en todos). Pura.
 */
export function ideaDelHueco(c, i, angulo = c?.angulosHuecos?.[i]) {
  if (!c?.porIdea) return "";
  const suya = claveAngulo(angulo);
  return c.conjuntos.find((x) => x.idea && x.idea === suya)?.idea ?? c.conjuntos[Math.floor(i / c.anunciosPorConjunto)]?.idea ?? "";
}
/** Sin número mágico, por debajo de esto al día un conjunto rinde muy poco (aviso de presupuesto bajo). */
export const DIARIO_POCO = 3;
/** Con número mágico: menos de esto a la semana (uno al día) y Meta casi no aprende. */
export const RESULTADOS_SEMANA_MIN = 7;
/** Lo que Meta pide para salir de la fase de aprendizaje: unos 50 resultados a la semana en cada conjunto. */
export const RESULTADOS_SEMANA_APRENDER = 50;
/** El público del ángulo de venta que pide cada etapa: frío en presentación; tibio en las demás. */
export const PUBLICO_DE_ETAPA = Object.freeze({ presentacion: "frio", evaluacion: "tibio", conversion: "tibio", ascension: "tibio", temporada: "tibio" });

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const r2 = (n) => Math.round(n * 100) / 100;
const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const esObjeto = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const lista = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
/** «3,5» o «12» (las cifras de los avisos). */
const redondo = (x) => (x >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10).replace(".", ","));
/** Una de cada lista antes que la segunda de ninguna. */
const intercalar = (listas) => {
  const salida = [];
  for (let i = 0; listas.some((l) => i < l.length); i++) for (const l of listas) if (i < l.length) salida.push(l[i]);
  return salida;
};
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Un texto cortado en una PALABRA, con «…» si se cortó (nunca «busca información antes .» ni «Velvée — t»). Lo de
 * los nombres del Ads Manager y los textos del público pasa por aquí: `nombreConPlantilla` corta cada dato a 60
 * caracteres a media palabra, así que se le da ya cortado. Pura.
 */
export function enPalabra(t, n) {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const c = s.slice(0, Math.max(1, n - 1));
  const i = c.lastIndexOf(" ");
  const base = (i > n * 0.5 ? c.slice(0, i) : c).replace(/[\s,;:.·—–-]+$/u, "");
  return `${base}…`;
}

/** Lo que va detrás de una edad y NO es una edad («de 30 a 45 minutos», «de 20 a 30 kg»). */
const NO_ES_EDAD = /^\s*(?:min|minutos|h|horas|dias|semanas|meses|kg|kilos|g|gramos|cm|m|metros|m2|%|personas|unidades|piezas|libras|lb|dolares|usd|productos|pedidos|veces|cuotas)\b/;

/**
 * La EDAD que dice un texto del público («Mamás de 30 a 45», «entre 25 y 38 años», «25-38 años», «mayores de 40»):
 * { min, max } (de 18 a 65; 65 es «65+» en el Ads Manager) o null si no dice ninguna. Lo que va detrás no puede ser
 * otra unidad («de 30 a 45 minutos» no es una edad). Pura.
 */
export function edadDeTexto(texto) {
  const t = sinTildes(texto);
  const valida = (a, b) => {
    const min = Math.max(18, a);
    const max = Math.min(65, b);
    return a >= 13 && b <= 99 && min < max ? { min, max } : null;
  };
  for (const re of [/\b(?:de|entre)\s+(\d{2})\s*(?:anos\s*)?(?:a|y|-|–|hasta)\s*(\d{2})\b(.{0,12})/g, /\b(\d{2})\s*(?:-|–|a)\s*(\d{2})\s*anos\b()/g]) {
    for (const m of t.matchAll(re)) {
      if (m[3] && NO_ES_EDAD.test(m[3]) && !/^\s*anos/.test(m[3])) continue;
      const e = valida(Number(m[1]), Number(m[2]));
      if (e) return e;
    }
  }
  const mayor = /\b(?:mayores de|mas de|desde los)\s+(\d{2})\s*(?:anos)?\b(.{0,10})/.exec(t);
  if (mayor && !(mayor[2] && NO_ES_EDAD.test(mayor[2]) && !/^\s*anos/.test(mayor[2]))) return valida(Number(mayor[1]), 65);
  return null;
}

/** «30-45» o «40-65+» (el hueco `{edad}` del nombre del conjunto). Pura. */
export const textoEdad = (e) => (e ? `${e.min}-${e.max >= 65 ? "65+" : e.max}` : "");
/** «de 30 a 45 años» o «de 40 años en adelante». Pura. */
const edadDicha = (e) => (e ? (e.max >= 65 ? `de ${e.min} años en adelante` : `de ${e.min} a ${e.max} años`) : "");

/**
 * El GÉNERO que dice un texto del público («Mamás de 30 a 45», «hombres que entrenan»): "mujeres", "hombres" o "" si no
 * dice ninguno o dice los dos («mamás y papás»). «Padres» y «papás» no deciden: en español también son los dos (y
 * «papas», sin tilde, es comida). Pura.
 */
export function generoDeTexto(texto) {
  const t = sinTildes(texto);
  const ellas = /\b(?:mujer(?:es)?|mamas?|madres?|chicas|senoras|damas|novias|embarazadas|femenin[oa]s?)\b/.test(t);
  const ellos = /\b(?:hombres?|caballeros|varones|masculin[oa]s?)\b/.test(t);
  const losDos = /\b(?:padres?|papas?|parejas?|familias?)\b/.test(t);
  if (ellas && !ellos && !losDos) return "mujeres";
  return ellos && !ellas ? "hombres" : "";
}
const NOMBRE_GENERO = { mujeres: "Mujeres", hombres: "Hombres" };

/** Lo que se dice cuando nadie escribió dónde se muestran los anuncios (no se inventa un lugar). */
export const FALTA_LUGAR = "Falta el lugar: escríbelo en Marca → Lo esencial («Dónde estás o hasta dónde llegas»).";
/** Lo que se dice cuando el estudio aprobado no da de dónde sacar los intereses (no se inventan). */
export const FALTAN_INTERESES = "Faltan los intereses: salen del estudio de mercado APROBADO (su rubro, sus productos y su competencia) y todavía no hay de dónde sacarlos. Complétalo y apruébalo en Marca → Cerebro → Estudio de mercado, o búscalos a mano en Meta.";

/** El código del país que nombra un texto («Ciudad de Panamá, envíos a todo el país» → «PA»), o "". Pura. */
export function paisDeTexto(texto) {
  const t = ` ${sinTildes(texto).replace(/[^a-z0-9]+/g, " ")} `;
  return PAISES.find((p) => t.includes(` ${sinTildes(p.nombre)} `))?.id ?? "";
}

/**
 * El LUGAR donde se muestran los anuncios, sin inventarlo: lo que la marca escribió en «Lo esencial» («Dónde estás o
 * hasta dónde llegas»: `lugar`) o, si no, el país de la empresa (`pais`: { id, nombre }; la agencia no lo lleva). Sin
 * ninguno, `falta` dice dónde escribirlo. → { texto, de: "esencial" | "pais" | "", pais: "PA" | "", falta }. Pura.
 */
export function lugarDelPlan({ lugar = "", pais = null } = {}) {
  const texto = corto(lugar, 120);
  if (texto) return { texto, de: "esencial", pais: paisDeTexto(texto), falta: "" };
  if (pais?.id && pais?.nombre) return { texto: corto(pais.nombre, 60), de: "pais", pais: String(pais.id).slice(0, 2), falta: "" };
  return { texto: "", de: "", pais: "", falta: FALTA_LUGAR };
}

/** El lugar para el NOMBRE de un conjunto: su primera parte («Ciudad de Panamá, envíos a todo el país» → «Ciudad de Panamá»). Pura. */
export const lugarCorto = (texto) => enPalabra(String(texto ?? "").split(/[,;.(]| - /)[0].trim(), 30).replace(/…$/, "");

/**
 * Las PALABRAS para buscar como intereses en Meta, sólo con datos del estudio de mercado APROBADO: su rubro, los
 * productos del plan que tienen estudio y los nombres de su competencia. El estudio no guarda intereses de Meta: esto
 * son palabras para buscarlos (Meta no tiene un interés para todas). Sin estudio aprobado, vacío: no se inventan.
 * → [{ texto, de: "rubro" | "producto" | "competencia" }]. Pura.
 */
export function interesesDelEstudio(aprobado, productos = []) {
  if (!aprobado) return [];
  const salida = [];
  const vistos = new Set();
  const poner = (texto, de) => {
    const t = enPalabra(texto, 60).replace(/…$/, "");
    const k = sinTildes(t);
    if (!t || vistos.has(k)) return;
    vistos.add(k);
    salida.push({ texto: t, de });
  };
  poner(aprobado.general?.rubro, "rubro");
  for (const p of productos.filter((x) => aprobado.productos?.[x.id]).slice(0, 3)) poner(p.nombre, "producto");
  for (const c of (aprobado.general?.competidores ?? []).slice(0, 3)) poner(c.nombre, "competencia");
  return salida.slice(0, 8);
}

/** Los intereses de un conjunto dichos en una línea: «Muebles, Sofá cama; marcas del rubro: Casa Linda». Pura. */
export function textoIntereses(lista = []) {
  const propios = lista.filter((x) => x.de !== "competencia").map((x) => x.texto);
  const marcas = lista.filter((x) => x.de === "competencia").map((x) => x.texto);
  return [propios.join(", "), marcas.length ? `marcas del rubro: ${marcas.join(", ")}` : ""].filter(Boolean).join("; ");
}

/** La clave de un ángulo de venta: «producto:ángulo». Pura. */
export const claveAngulo = (a) => (a?.productoId && a?.id ? `${a.productoId}:${a.id}` : "");
const refAngulo = (a, extra = {}) => ({ productoId: a.productoId, id: a.id, nombre: a.nombre, ...(a.publico ? { publico: a.publico } : {}), ...extra });

/**
 * El ÁNGULO DE VENTA de cada hueco de una campaña: de los del estudio aprobado (`pool`), los que le hablan al público de
 * su etapa (frío en presentación, tibio en las demás) y los que no dicen a quién; los menos usados por las otras
 * campañas primero (`uso`: clave → veces), así cada campaña prueba ángulos distintos. Sin ángulos, null en cada hueco.
 * Pura.
 */
export function angulosParaCampana(pool = [], etapa = "", n = 0, uso = new Map()) {
  const quiere = PUBLICO_DE_ETAPA[etapa] ?? "";
  const aptos = [...pool.filter((a) => a.publico === quiere), ...pool.filter((a) => !a.publico)];
  if (!aptos.length) return Array(n).fill(null);
  const orden = aptos.map((a, i) => ({ a, i, u: uso.get(claveAngulo(a)) ?? 0 })).sort((x, y) => x.u - y.u || x.i - y.i).map((x) => x.a);
  return Array.from({ length: n }, (_, i) => {
    const a = orden[i % orden.length];
    uso.set(claveAngulo(a), (uso.get(claveAngulo(a)) ?? 0) + 1);
    return refAngulo(a);
  });
}

/**
 * Lo que se propone cuando el presupuesto no da (`bajas`: las campañas con el aviso de presupuesto bajo): menos
 * conjuntos en presentación, evaluación en uno solo, este mes sólo presentación y evaluación, o cuánto subir. Con los
 * números de su plan. Pura.
 */
function propuestaDePresupuesto(bajas, { inversion, delCliente, magico, moneda, escogidas = [] }) {
  const partes = [];
  // Lo mínimo al día por conjunto: el número mágico de cada día (siete a la semana) o, sin él, DIARIO_POCO.
  const umbral = magico ? (magico * RESULTADOS_SEMANA_MIN) / 7 : DIARIO_POCO;
  const pre = bajas.find((c) => c.id === "presentacion");
  if (pre && pre.conjuntos.length > 1 && pre.presupuesto.diario) {
    const k = Math.max(1, Math.min(pre.conjuntos.length - 1, Math.floor(pre.presupuesto.diario / umbral)));
    partes.push(`presentación con ${k === 1 ? "un solo conjunto" : `${k} conjuntos`} en vez de ${pre.conjuntos.length}: cada uno tendría ${dinero(r2(pre.presupuesto.diario / k), moneda)} al día`);
  }
  if (bajas.some((c) => c.id === "evaluacion" && c.conjuntos.length > 1)) {
    partes.push("evaluación con un solo conjunto, «Interactuaron · 90 días» (ya incluye a los de 30), sin excluir a los de 30");
  }
  const otras = bajas.filter((c) => c.id === "conversion" || c.id === "ascension");
  if (otras.length && inversion && !escogidas.length) {
    const r = repartoDelPlan(delCliente.reparto, "nueva");
    const diaDe = (id) => dinero(r2((inversion * (r.find((x) => x.etapa === id)?.pct ?? 0)) / 100 / DIAS_DEL_MES), moneda);
    partes.push(`este mes, sólo presentación y evaluación (en «¿Qué vas a hacer?», escoge esas dos): con la misma inversión, presentación tendría ${diaDe("presentacion")} al día y evaluación ${diaDe("evaluacion")}; ${lista(otras.map((c) => c.nombreEtapa.toLowerCase()))}, cuando haya más presupuesto`);
  }
  const falta = bajas.reduce((s, c) => {
    const unidades = c.presupuesto.en === "conjunto" ? c.conjuntos.length : 1;
    return s + Math.max(0, umbral * unidades * c.presupuesto.dias - (c.presupuesto.mensual ?? 0));
  }, 0);
  const subir = falta > 0 ? `O sube la inversión unos ${dinero(Math.ceil(falta), moneda)} al mes para que ${bajas.length === 1 ? "esa campaña llegue" : "esas campañas lleguen"} a ${dinero(r2(umbral), moneda)} al día por conjunto.` : "";
  const dicho = partes.length ? `${partes.map((p, i) => `${i + 1}) ${p}`).join("; ")}.` : "junta conjuntos o etapas.";
  return { codigo: "presupuesto-juntar", grave: false, texto: `Para que el dinero rinda: ${dicho}${subir ? ` ${subir}` : ""}` };
}

/** «2026-11» → { year, month (0-11) } o null. Pura. */
export function mesDelPlan(mes) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(mes ?? ""));
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1, texto: `${m[1]}-${m[2]}` } : null;
}
/** «Noviembre 2026». Pura. */
export const nombreDelMes = (mes) => {
  const m = mesDelPlan(mes);
  return m ? `${MESES[m.month]} ${m.year}` : "";
};
/** «20 nov». Pura. */
export const diaCorto = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f ?? "")) ? `${Number(f.slice(8, 10))} ${MESES_CORTOS[Number(f.slice(5, 7)) - 1]}` : "");
const ultimoDia = (m) => `${m.texto}-${String(new Date(Date.UTC(m.year, m.month + 1, 0)).getUTCDate()).padStart(2, "0")}`;

// ------------------------------------------------------------
// Los públicos personalizados que se crean en el Ads Manager
// ------------------------------------------------------------

/**
 * Los públicos del ciclo, por su id. `que`: a quién reúne; `como`: cómo se crea en el Ads Manager (Públicos → Crear
 * público). `web`: sólo con una web con píxel.
 */
export const PUBLICOS_CICLO = Object.freeze([
  { id: "interaccion-30", nombre: "Interactuaron · 30 días", que: "Quien interactuó con la página de Facebook o la cuenta de Instagram, o vio 10 segundos o más de un video, en los últimos 30 días.",
    como: "Público personalizado con fuentes de Meta: uno de la página de Facebook, uno de la cuenta de Instagram y uno de video (10 s), cada uno con 30 días de retención. En el conjunto se escogen los tres." },
  { id: "interaccion-90", nombre: "Interactuaron · 90 días", que: "Lo mismo, en los últimos 90 días.",
    como: "Igual que el de 30 días, con 90 días de retención." },
  { id: "mensajes-30", nombre: "Escribieron · 30 días", que: "Quien envió un mensaje a la página o a la cuenta de Instagram en los últimos 30 días.",
    como: "Público personalizado → página de Facebook y cuenta de Instagram → «personas que enviaron un mensaje» → 30 días." },
  { id: "visitas-30", nombre: "Visitaron la web · 30 días", web: true, que: "Quien visitó la web en los últimos 30 días.",
    como: "Público personalizado → sitio web (el píxel) → todos los visitantes, 30 días." },
  { id: "producto-30", nombre: "Vieron un producto · 30 días", web: true, que: "Quien abrió la página de un producto en los últimos 30 días.",
    como: "Público personalizado → sitio web → el evento de ver contenido (la página de un producto), 30 días." },
  { id: "carrito-30", nombre: "Dejaron el carrito · 30 días", web: true, que: "Quien agregó al carrito y no compró en los últimos 30 días.",
    como: "Público personalizado → sitio web → el evento de agregar al carrito en 30 días, sin quienes compraron." },
  { id: "pago-30", nombre: "Empezaron a pagar · 30 días", web: true, que: "Quien empezó a pagar y no terminó la compra en los últimos 30 días.",
    como: "Público personalizado → sitio web → el evento de iniciar el pago en 30 días, sin quienes compraron." },
  { id: "clientes", nombre: "Lista de clientes", que: "Quien ya compró: la lista con sus correos y teléfonos.",
    como: "Público personalizado → lista de clientes → subir el archivo (correo, teléfono y nombre). Conviene ponerla al día cada mes." },
  { id: "compradores-180", nombre: "Compraron · 180 días", que: "Quien compró en los últimos 180 días (seis meses).",
    como: "Con una web con píxel: público personalizado → sitio web → el evento de compra, 180 días. Sin web: una lista sólo con quienes compraron en los últimos seis meses (la lista de clientes filtrada por fecha), que se pone al día cada mes." },
  { id: "similares-1", nombre: "Similares 1 %", que: "Gente parecida a quien ya interactuó (o a la lista de clientes).",
    como: "Crear público similar → origen: «Interactuaron · 90 días» (o la lista de clientes) → el país → 1 %. Sólo vale con más de 1.500 personas en el origen." },
  { id: "similares-clientes", nombre: "Similares a compradores 1 %", que: "Gente parecida a quien ya compró: sale de los compradores y de la lista de clientes, no de quien sólo interactuó.",
    como: "Crear público similar → origen: «Compraron · 180 días» (y, si se quiere, otro con la «Lista de clientes») → el país → 1 %. Sólo vale con más de 1.500 personas en el origen; si no llega, usa «Similares 1 %» (de quien interactuó)." },
]);
const PUBLICO = new Map(PUBLICOS_CICLO.map((p) => [p.id, p]));
export const publicoDe = (id) => PUBLICO.get(id) ?? null;
const nombresDe = (ids) => ids.map((id) => PUBLICO.get(id)?.nombre).filter(Boolean);

// ------------------------------------------------------------
// Los conjuntos de cada etapa
// ------------------------------------------------------------

/**
 * Dónde va el presupuesto en cada campaña, como las hojas del Excel de estrategia de la agencia: Presentación, en cada
 * conjunto (su columna «Presupuesto Diario» está en el grupo del conjunto); las demás —también Conversión y la Campaña
 * Especial—, en la campaña (la columna «Presupuesto diario» va en el grupo de la campaña).
 */
export const PRESUPUESTO_EN = Object.freeze({ presentacion: "conjunto", evaluacion: "campana", conversion: "campana", ascension: "campana", temporada: "campana" });
/** Cuántos anuncios por conjunto como mucho en cada etapa (el curso: evaluación, 4; ascensión, 3: su presupuesto es menor). */
export const TOPE_ANUNCIOS = Object.freeze({ evaluacion: 4, ascension: 3 });
/** Los anuncios por conjunto de una campaña: los del Manual, con el tope de su etapa. Pura. */
export const anunciosDeEtapa = (etapa, delManual) => Math.min(limpiarAnunciosPorConjunto(delManual), TOPE_ANUNCIOS[etapa] ?? 99);

/**
 * Los conjuntos de una etapa. Presentación: 3 públicos (con historial, intereses + similares + Advantage+; en una
 * cuenta nueva, dos de intereses —uno por perfil del estudio— y Advantage+ sólo de prueba). Evaluación: quien
 * interactuó en 30 y en 90 días (el de 90 sin los de 30: si no, compiten), sin Advantage+; con `juntar` (el plan no
 * lleva conversión ni ascensión: nadie más les habla), UN solo conjunto con todos los que ya conocen la marca, clientes
 * incluidos. Conversión: quien escribió (o, en una tienda en la web, quien empezó a pagar, dejó el carrito, vio un
 * producto o visitó la web). Ascensión: los compradores de 180 días y la lista de clientes. Temporada: quien ya conoce
 * la marca y la lista.
 *
 * Presentación excluye también a los compradores de 180 días. El público SIMILAR sale de quienes compraron
 * (`similarDe: "clientes"`: la cuenta tiene historial o sus clientes vuelven a comprar) o, si no, de quienes
 * interactuaron, y lo dice.
 *
 * La EDAD (`edad`: { min, max } o null) y el GÉNERO (`genero`: "mujeres", "hombres" o "todos") sólo los llevan los de
 * intereses: los del perfil del estudio («Mamás de 30 a 45») o, si no hay perfil, los del público del producto
 * (`edadPublico`, `generoPublico`). Los demás van abiertos (un público de quien ya interactuó no se recorta) y su
 * nombre no lleva edad: decir «18-65+» de todos no decía nada.
 *
 * `chico(idPublico)`: ¿se sabe que ese público de la cuenta es demasiado pequeño? Un similar que no se puede usar pasa a
 * ser otro grupo de intereses. `sinConversion`: el plan no arma conversión porque su público es pequeño, así que
 * evaluación no excluye a quien escribió. `ideas`: los ángulos de «un conjunto por idea» (dos o más): presentación lleva
 * un conjunto por idea, abierto (Meta busca a quién), en vez de uno por público. Pura.
 */
export function conjuntosDeEtapa(etapa, { nueva = false, web = false, perfiles = [], rubro = "", objetivo = "", edadPublico = null, generoPublico = "", juntar = false, similarDe = "", chico = () => false, sinConversion = false, ideas = [] } = {}) {
  // La tienda en línea (objetivo de ventas) tiene carrito; un servicio que capta con un formulario, no.
  const tienda = web && objetivo !== "clientes";
  const sobre = rubro ? ` relacionados con ${rubro.toLowerCase()}` : " relacionados con lo que se vende";
  const fria = { publicos: web ? ["interaccion-90", "visitas-30", "clientes", "compradores-180"] : ["interaccion-90", "clientes", "compradores-180"], nota: NOTA_EXCLUSIONES };
  const c = (id, tipo, nombre, publico, excluye, nota = "", edad = null, genero = "todos") => ({ id, tipo, nombre, publico, excluye, edad, genero, ...(nota ? { nota } : {}) });
  if (etapa === "presentacion") {
    const intereses = (n, perfil) => c(`c${n}`, "intereses", perfil ? `Intereses · ${enPalabra(perfil.nombre, 40)}` : nueva ? `Intereses · grupo ${n}` : "Intereses",
      { texto: `Segmentación detallada con intereses amplios${sobre}${perfil?.quien ? `, pensados para ${enPalabra(perfil.quien, 160).replace(/\.$/, "")}` : ""}.`, publicos: [], advantage: false }, fria,
      "", edadDeTexto(perfil?.quien) ?? edadPublico, (perfil?.quien ? generoDeTexto(perfil.quien) : generoPublico) || "todos");
    if (ideas.length >= MIN_IDEAS) {
      return ideas.map((a, i) => ({
        ...c(`c${i + 1}`, "idea", `Idea · ${enPalabra(a.nombre, 40)}`,
          { texto: `Público Advantage+ (Meta busca a quién mostrarlo). Lo que cambia entre conjuntos es la IDEA: aquí sólo van los anuncios de «${a.nombre}».`, publicos: [], advantage: true }, fria,
          "Un conjunto por idea: a los 7 días se ve cuál vende. A la que gane se le hacen más anuncios; la que no, se apaga entera."),
        idea: claveAngulo(a), nombreIdea: a.nombre,
      }));
    }
    if (nueva) {
      return [
        intereses(1, perfiles[0]),
        intereses(2, perfiles[1]),
        c("c3", "advantage", "Advantage+ · prueba", { texto: "Público Advantage+: Meta busca a quién mostrarlo (los intereses van sólo de sugerencia).", publicos: [], advantage: true }, fria,
          "En una cuenta nueva, Advantage+ va sólo como conjunto de prueba: a los 7 días se compara con los de intereses."),
      ];
    }
    // Un similar sale de un público con gente: si se sabe que el de compradores es pequeño, el de quien interactuó; y si
    // ése tampoco llega, otro grupo de intereses.
    const pequeno = (id, origenes) => chico(id) || (origenes.length > 0 && origenes.every(chico));
    const conClientes = similarDe === "clientes" && !pequeno("similares-clientes", ["compradores-180", "clientes"]);
    const sinSimilares = !conClientes && pequeno("similares-1", ["interaccion-90"]);
    const similares = sinSimilares
      ? { ...intereses(2, perfiles[1]), nota: "Va en lugar de los similares: los públicos de la cuenta todavía son pequeños para sacar uno parecido." }
      : conClientes
      ? c("c2", "similares", "Similares 1 %", { texto: "Público similar al 1 % de quienes ya compraron (los compradores de 180 días y la lista de clientes).", publicos: ["similares-clientes"], advantage: false }, fria,
        "Sale de quienes compraron, no de quien sólo interactuó: se parece más a un comprador. Sólo con más de 1.500 personas en el público de origen; si no llega, usa el similar de quienes interactuaron u otro grupo de intereses.")
      : c("c2", "similares", "Similares 1 %", { texto: "Público similar al 1 % de quien ya interactuó.", publicos: ["similares-1"], advantage: false }, fria,
        "Sale de quienes interactuaron porque todavía no se sabe que haya compradores (cuenta sin historial dicho ni recompra): cuando haya lista de clientes, cámbialo por el de compradores. Sólo con más de 1.500 personas en el público de origen; si no llega, usa otro grupo de intereses.");
    return [
      intereses(1, perfiles[0]),
      similares,
      c("c3", "advantage", "Advantage+", { texto: "Público Advantage+: Meta busca a quién mostrarlo (los intereses van sólo de sugerencia).", publicos: [], advantage: true }, fria,
        "Con historial y presupuesto, la segmentación abierta suele rendir igual o mejor: puede ir en lugar de éste."),
    ];
  }
  const sinAdvantage = "Sin público Advantage+: sólo los públicos de aquí (edad y género abiertos).";
  if (etapa === "evaluacion") {
    // Sin campaña de conversión ni de ascensión, nadie más les habla a quienes escribieron o compraron: van todos en
    // UN conjunto (con el dinero de una sola campaña, partirlo en dos lo deja sin aprender).
    if (juntar) {
      return [c("c1", "interaccion", "Ya te conocen · 90 días", {
        texto: `Todos los que ya conocen la marca, en un solo conjunto: quien interactuó o vio tus videos en los últimos 90 días, ${web ? "quien visitó la web" : "quien te escribió"} y tus clientes. ${sinAdvantage}`,
        publicos: ["interaccion-90", web ? "visitas-30" : "mensajes-30", "clientes"], advantage: false,
      }, { publicos: [], nota: "Sin exclusiones: este plan no lleva campaña de conversión ni de ascensión, así que quienes escribieron y quienes ya compraron también van aquí." },
      "Un solo conjunto: con pocas campañas, juntar a todos los que ya te conocen le da a Meta más gente y más resultados con el mismo dinero.")];
    }
    // En la web, quien visitó la web ya es de conversión: evaluación le habla a quien interactuó o vio videos, y lo
    // excluye. «Escribieron» no existe en la web.
    const base = sinConversion ? ["clientes"] : web ? ["visitas-30", "clientes"] : ["mensajes-30", "clientes"];
    // El de 90 días CONTIENE al de 30: sin excluirlos, los dos conjuntos pujan por la misma persona y se encarecen.
    return [
      c("c1", "interaccion", "Interactuaron · 30 días", { texto: `Quien interactuó con la página o la cuenta, o vio tus videos, en los últimos 30 días. ${sinAdvantage}`, publicos: ["interaccion-30"], advantage: false }, { publicos: base }),
      c("c2", "interaccion", "Interactuaron · 90 días", { texto: `Quien interactuó en los últimos 90 días, sin los de los últimos 30 (esos ya están en el conjunto 1). ${sinAdvantage}`, publicos: ["interaccion-90"], advantage: false },
        { publicos: ["interaccion-30", ...base], nota: "Quien interactuó en los últimos 30 días se excluye aquí porque ya lo ve el conjunto 1: así los dos conjuntos no compiten por la misma persona." }),
    ];
  }
  if (etapa === "conversion") {
    return [c("c1", "mensajes", tienda ? "Casi compran · 30 días" : web ? "Visitaron la web · 30 días" : "Escribieron · 30 días", {
      texto: tienda ? `Quien empezó a pagar, dejó algo en el carrito, vio un producto o visitó la web en los últimos 30 días. ${sinAdvantage}`
        : web ? `Quien visitó la web (y vio el formulario) en los últimos 30 días. ${sinAdvantage}`
          : `Quien escribió por mensaje en los últimos 30 días (y, si se quiere, quien interactuó con un anuncio: compite con evaluación). ${sinAdvantage}`,
      publicos: tienda ? ["pago-30", "carrito-30", "producto-30", "visitas-30"] : web ? ["visitas-30"] : ["mensajes-30"], advantage: false,
    }, { publicos: ["clientes"] }, "Si estos públicos son pequeños (menos de unas 1.000 personas) o el presupuesto es poco, todavía no conviene hacerla.")];
  }
  if (etapa === "ascension") {
    return [c("c1", "clientes", "Clientes y compradores", { texto: `Quien ya compró: los compradores de los últimos 180 días y la lista de clientes. ${sinAdvantage}`, publicos: ["compradores-180", "clientes"], advantage: false },
      { publicos: [], nota: "Sin exclusiones, salvo que se anuncie a quien compró un producto concreto." },
      "Con pocas personas en el público de clientes, Meta casi no la muestra: el plan mira su tamaño cuando ese público ya existe en la cuenta.")];
  }
  // La temporada: una oferta con fecha cierra mejor con quien ya conoce la marca.
  return [c("c1", "temporada", "Ya te conocen · 90 días", { texto: "Quien interactuó en los últimos 90 días y la lista de clientes: la oferta con fecha cierra mejor con quien ya conoce la marca.", publicos: ["interaccion-90", "clientes"], advantage: false },
    { publicos: [], nota: "Sin exclusiones: es la misma gente de evaluación (y de ascensión). Mientras dure la oferta, esas personas pueden ver anuncios de las dos campañas; no subas el presupuesto de evaluación esos días." },
    "Si el presupuesto lo aguanta, un segundo conjunto con intereses amplios lleva la oferta a gente nueva.")];
}

/**
 * Por qué presentación excluye a quien ya conoce la marca, dicho para quien empieza: así no se paga dos veces por la
 * misma persona (de ella se encarga evaluación). Si los anuncios de las dos campañas son casi iguales, da lo mismo
 * quién vea cuál y se pueden quitar (el público queda más grande).
 */
export const NOTA_EXCLUSIONES = "Se excluye a quien ya te conoce (interactuó, escribió o compró) para no pagar dos veces por la misma persona: de ellos se encarga la campaña de evaluación. Si los anuncios de presentación y de evaluación son casi iguales, no importa que alguien que ya te conoce los vea: entonces puedes quitar estas exclusiones y el público queda más grande.";

// ------------------------------------------------------------
// La temporada
// ------------------------------------------------------------

/** ¿Es una fecha para vender? (no un feriado sin más ni una delicada). */
const vende = (f) => !f.delicada && (f.tipo === "comercial" || f.tipo === "propia" || f.destacada);

/**
 * La campaña de TEMPORADA que propone el mes (decisión 12): las fechas comerciales del cliente en ese mes (sus fechas
 * especiales, sin las delicadas) y la oferta del calendario (`offers`, `promoCode`, `campaign`). Con fecha, empieza
 * DIAS_ANTES_TEMPORADA días antes de la primera y termina con la última; con sólo la oferta, el mes entero. Nunca antes
 * de hoy. Null si el mes no trae nada (o ya pasó). → { nombre, motivo, fechas: [{ fecha, nombre }], inicio, fin, dias,
 * ofertas, codigo }. Pura.
 */
export function temporadaDelMes({ mes, calendario = null, fechasEspeciales = null, hoy = "", local = localActual() } = {}) {
  const m = mesDelPlan(mes);
  if (!m) return null;
  // Lo del mes que ya pasó no hace temporada: ni la fecha ni la frase de la oferta que venció con ella.
  const fechas = fechasDelMes(m.year, m.month, fechasEspeciales, local).filter(vende).filter((f) => !/^\d{4}-\d{2}-\d{2}$/.test(hoy) || f.fecha >= hoy);
  const ofertas = corto(ofertasVigentes(calendario?.offers, { mes: m.texto, hoy }), 400);
  const codigo = corto(calendario?.promoCode, 40);
  const campana = corto(calendario?.campaign, 120);
  if (!fechas.length && !ofertas && !codigo) return null;
  const primero = `${m.texto}-01`;
  let inicio = fechas.length ? sumarDias(fechas[0].fecha, -DIAS_ANTES_TEMPORADA) : primero;
  if (inicio < primero) inicio = primero;
  const fin = fechas.length ? fechas[fechas.length - 1].fecha : ultimoDia(m);
  if (/^\d{4}-\d{2}-\d{2}$/.test(hoy) && inicio < hoy) inicio = hoy;
  if (fin < inicio) return null;
  const nombreFechas = lista([...new Set(fechas.map((f) => f.nombre))]);
  return {
    nombre: enPalabra(nombreFechas || campana || "La oferta del mes", 80),
    motivo: [nombreFechas && `Fechas del mes: ${nombreFechas}`, ofertas && `la oferta: ${ofertas}`, codigo && `código ${codigo}`].filter(Boolean).join(" · "),
    fechas: fechas.map((f) => ({ fecha: f.fecha, nombre: f.nombre })),
    inicio, fin, dias: diasEntre(inicio, fin) + 1, ofertas, codigo,
  };
}

// ------------------------------------------------------------
// El plan
// ------------------------------------------------------------

const RENDIMIENTO = {
  interaccion: "Maximizar el número de conversaciones",
  ventas: "Maximizar el número de conversiones (compras)",
  clientes: "Maximizar el número de clientes potenciales",
  reconocimiento: "Maximizar el alcance",
};

/** La plantilla de la campaña con `{etapa}`: si el Manual guardado no lo lleva, va detrás del cliente. Pura. */
export function plantillaConEtapa(plantilla) {
  const p = String(plantilla ?? "").trim() || "{cliente} · {etapa} · {objetivo} · {mes}";
  if (p.includes("{etapa}")) return p;
  return p.includes("{cliente}") ? p.replace("{cliente}", "{cliente} · {etapa}") : `{etapa} · ${p}`;
}

/** Las etapas que tocan a la cuenta: nueva → presentación y evaluación; con historial (o sin decir) → las cuatro. */
export const etapasDeLaCuenta = (cuenta) => (cuenta === "nueva" ? ETAPAS_CICLO.filter((e) => e.id === "presentacion" || e.id === "evaluacion") : ETAPAS_CICLO);

/**
 * El reparto (el del Manual o el del cliente a mano) sobre las etapas que tocan, que vuelve a sumar 100 (75/25 en una
 * cuenta nueva). `soloIds`: las que escogió la agencia en «¿Qué vas a hacer?» (vacío: las de la cuenta). Pura.
 */
export function repartoDelPlan(reparto, cuenta, soloIds = null) {
  const r = limpiarReparto(reparto);
  const etapas = soloIds?.length ? ETAPAS_CICLO.filter((e) => soloIds.includes(e.id)) : etapasDeLaCuenta(cuenta);
  const suma = etapas.reduce((s, e) => s + r[e.id], 0) || 1;
  return etapas.map((e) => ({ etapa: e.id, nombre: e.nombre, pct: Math.round((r[e.id] / suma) * 1000) / 10 }));
}

/**
 * El plan del ciclo (C.1). `negocio`: los números del negocio (limpios o no); `numeros`: { tasaDefecto?, inversion? }
 * (una inversión del mes escrita a mano manda sobre la de la meta); `manual`: el Manual de campañas; `reparto`: el del
 * cliente A MANO (`anuncios_clientes.reparto`; si no vale, el del Manual); `mes`: «AAAA-MM»; `hoy`: AAAA-MM-DD (un plan
 * del mes en curso arranca HOY, no el 1); `calendario`: el de ese mes ({ offers, promoCode, campaign, opciones });
 * `kit`: el de la marca (sus tipos de arte); `estudio`: el estudio de mercado (aprobado o borrador); `catalogo`;
 * `temporada`: la de `temporadaDelMes` (o null) y `ajustes.temporada` ({ incluir, diario }) lo que decidió la agencia de
 * ella; `ajustes.que`: «¿Qué vas a hacer?» (lib/anunciosPlan.js: qué campañas, qué productos y lo que quiere lograr);
 * `cliente`: { nombre, rubro, lugar?, pais? } (`lugar`: lo escrito en «Lo esencial» de la marca; `pais`: { id, nombre }
 * de una empresa de la plataforma: de ahí sale DÓNDE se muestran los anuncios, que no se inventa); `estudioAprobado`:
 * el estudio APROBADO (sólo de él salen los ÁNGULOS DE VENTA de cada hueco y las palabras de los INTERESES; sin
 * pasarlo, el `estudio` si está aprobado). `tamanos`: el tamaño real de los públicos de la cuenta (`tamanosDelPlan` de
 * publicosMeta.js; null = no se han leído: el plan sale como si no se supiera). `desatendidas`: los nombres de las
 * personas que el cuadro «¿A quién no le estás hablando?» marca como desatendidas o sin ningún anuncio: van primero.
 * `ajustes.porIdea: false` vuelve a un conjunto por público. Pura.
 */
export function planDelCiclo({
  negocio = null, numeros = {}, manual = null, reparto: repartoPropio = null, mes = "", hoy = "", calendario = null, kit = null, estudio = null,
  estudioAprobado, catalogo = null, temporada = null, ajustes = {}, cliente = {}, moneda = "USD", canal = "", tamanos = null, desatendidas = [],
} = {}) {
  // Con los dos canales (WhatsApp y web), un ciclo por canal: el de `canal` (si no, el principal) con SUS números y su
  // parte de los costos fijos. Con uno, el negocio tal cual.
  const todo = limpiarNegocio(negocio);
  const n = alCanal(todo, { destino: canal, tasaDefecto: numeros?.tasaDefecto });
  const m = limpiarManual(manual ?? {});
  const que = limpiarQue(ajustes?.que);
  const avisos = [];
  const tipo = tipoNegocioDe(n.tipo)?.id ?? "";
  const destino = destinoNegocioDe(n.destino)?.id ?? "";
  if (!tipo || !destino) {
    avisos.push({ codigo: "sin-perfil", grave: false, texto: `Falta ${lista([!tipo && "el tipo de negocio", !destino && "a dónde llevan los anuncios"].filter(Boolean))}: se arma como ${tipo ? tipoNegocioDe(tipo).nombre.toLowerCase() : "productos"} por ${destino === "web" ? "la web" : "WhatsApp"}. Se cambia en Marca → Números del negocio.` });
  }
  const cuenta = n.cuenta === "nueva" ? "nueva" : n.cuenta === "historial" ? "historial" : "";
  const ciclo = cicloDe(tipo || "productos", destino || "whatsapp", { cuenta });
  const web = ciclo.destino === "web";
  if (!cuenta) avisos.push({ codigo: "sin-cuenta", grave: false, texto: "No se sabe si la cuenta publicitaria es nueva o tiene historial (se dice en Marca → Números del negocio): se arma como una cuenta con recorrido. Una cuenta nueva empieza sólo con presentación y evaluación, y la de ascensión pide saber que hay historial." });
  else if (cuenta === "nueva") avisos.push({ codigo: "cuenta-nueva", grave: false, texto: "Cuenta nueva: presentación y evaluación primero. Conversión y ascensión, cuando haya públicos (unas 1.500 personas que interactuaron) y una lista de clientes." });
  if (ciclo.nota) avisos.push({ codigo: "nota-ciclo", grave: false, texto: ciclo.nota });

  // La inversión del mes, en ESTE orden: la escrita a mano en el plan; si no, el presupuesto ESCRITO de los números del
  // negocio; si no, la que pide la meta de ventas (la calculadora de presupuesto); y al final, lo leído de Meta. Antes
  // la meta iba delante del presupuesto escrito: un cliente con 3.000 escritos y una meta que pedía 30.000 tenía un
  // plan de 30.000 y un número mágico de 3.000. Es el mismo orden del número mágico (`base` de numerosNegocio.js).
  const o = objetivoDelNegocio(n, { tasaDefecto: numeros?.tasaDefecto });
  const aMano = numero(numeros?.inversion);
  const escrito = n.presupuesto?.valor > 0 && n.presupuesto.origen !== "meta" ? n.presupuesto.valor : 0;
  let inversion = null;
  let inversionDe = null;
  if (aMano > 0) { inversion = r2(aMano); inversionDe = "escrita"; }
  else if (escrito > 0) { inversion = r2(escrito); inversionDe = "presupuesto"; }
  else if (o.inversion > 0) { inversion = r2(o.inversion); inversionDe = "meta"; }
  else if (n.presupuesto?.valor > 0) { inversion = r2(n.presupuesto.valor); inversionDe = "meta-ads"; }
  // La que pediría la meta de ventas, de referencia cuando el plan usa otra.
  const inversionDeLaMeta = o.inversion > 0 && inversionDe !== "meta" ? r2(o.inversion) : null;
  if (!inversion) {
    avisos.push({ codigo: "sin-numeros", grave: true, texto: "Sin los números del negocio (la meta de ventas, el ticket y el % a invertir, o el presupuesto del mes) no hay presupuesto: el plan sale sin cifras. Se completan en Marca → Números del negocio." });
  }

  // Qué campañas: las que escogió la agencia («¿Qué vas a hacer?») o las de la cuenta (nueva: presentación y evaluación).
  const escogidas = que.campanas.filter((id) => id !== "temporada");
  const soloTemporada = que.campanas.length > 0 && !escogidas.length;
  // Sin escoger: las de la cuenta, MENOS la de ascensión si sus clientes no vuelven a comprar, y sólo una o dos si el
  // presupuesto es poco. `pocas`: lo que se dejó fuera y por qué (la pantalla ofrece «Armar las cuatro»).
  const deLaCuenta = etapasDeLaCuenta(cuenta);
  let sinEscoger = deLaCuenta;
  let pocas = null;
  const recompra = todo.recompra === "si" || todo.recompra === "no" ? todo.recompra : "";
  // El tamaño REAL de los públicos: sólo cuenta lo que se leyó y existe. Un público que todavía no está en la cuenta no
  // es «pequeño»: no se sabe.
  const deCuenta = (id) => tamanos?.porId?.[id] ?? null;
  const chico = (id) => Boolean(deCuenta(id)?.existe && deCuenta(id).chico);
  const todosChicos = (ids) => { const hay = ids.filter((id) => deCuenta(id)?.existe); return hay.length > 0 && hay.every(chico); };
  const dichoDe = (ids) => lista(ids.filter((id) => deCuenta(id)?.existe).map((id) => `«${publicoDe(id)?.nombre}»`));
  // Por qué no se arma ascensión aunque la cuenta la traiga (vacío: se arma, o no le toca a la cuenta).
  let sinAscension = [];
  // Las campañas que no se arman porque su público es pequeño (leído de Meta).
  const chicas = [];
  if (!que.campanas.length) {
    if (recompra === "no") sinEscoger = sinEscoger.filter((e) => e.id !== "ascension");
    // Lo que armaría «Armar las cuatro»: las de la cuenta, menos ascensión si no vuelven a comprar.
    const conTodas = sinEscoger;
    // Un reparto escrito a mano para el cliente ya es una decisión: se respeta (y «Armar las cuatro», también).
    const decidido = ajustes?.todas === true || repartoDelCliente(m.reparto, repartoPropio).aMano;
    // Ascensión pide TODO junto: recompra, historial, más de INVERSION_ASCENSION al mes y un público de clientes de
    // buen tamaño (ese no se lee aquí: se avisa). Sin contestar la recompra, se arma y se pregunta.
    if (!decidido && sinEscoger.some((e) => e.id === "ascension")) {
      const motivos = [
        cuenta !== "historial" && "saber que la cuenta publicitaria tiene historial",
        !(inversion > INVERSION_ASCENSION) && `invertir más de ${dinero(INVERSION_ASCENSION, moneda)} al mes${inversion > 0 ? ` (el plan va con ${dinero(inversion, moneda)})` : ""}`,
      ].filter(Boolean);
      if (motivos.length) {
        sinAscension = recompra ? motivos : [...motivos, "saber si sus clientes vuelven a comprar"];
        sinEscoger = sinEscoger.filter((e) => e.id !== "ascension");
      }
    }
    // Lo que Meta dice de los públicos manda: a una campaña cuyo público no llega al mínimo casi no la muestra.
    if (!decidido) {
      const sinGente = (etapa, ids, queda) => {
        if (!sinEscoger.some((x) => x.id === etapa) || !todosChicos(ids)) return;
        sinEscoger = sinEscoger.filter((x) => x.id !== etapa);
        chicas.push(etapa);
        avisos.push({ codigo: "publico-chico", grave: false, campana: etapa, texto: `El plan no arma la campaña de ${etapaCiclo(etapa).nombre.toLowerCase()}: Meta dice que ${dichoDe(ids)} ${ids.filter((id) => deCuenta(id)?.existe).length > 1 ? "tienen" : "tiene"} menos de unas 1.000 personas y casi no la mostraría. ${queda} Si aun así la quieres, márcala en «¿Qué vas a hacer?».` });
      };
      sinGente("ascension", ["compradores-180", "clientes"], "Ese dinero va a las demás hasta que haya más clientes en la lista.");
      sinGente("conversion", web ? (ciclo.objetivo === "clientes" ? ["visitas-30"] : ["pago-30", "carrito-30", "producto-30", "visitas-30"]) : ["mensajes-30"], "A esas personas les habla la de evaluación.");
      if (sinEscoger.some((x) => x.id === "presentacion")) sinGente("evaluacion", ["interaccion-90"], "Primero hay que traer gente nueva: su dinero va a presentación.");
    }
    if (inversion > 0 && inversion <= INVERSION_DOS_CAMPANAS && !decidido) {
      const quedan = inversion <= INVERSION_UNA_CAMPANA ? ["presentacion"] : ["presentacion", "evaluacion"];
      const menos = sinEscoger.filter((e) => quedan.includes(e.id));
      if (menos.length && menos.length < conTodas.length) {
        pocas = { n: menos.length, tope: quedan.length === 1 ? INVERSION_UNA_CAMPANA : INVERSION_DOS_CAMPANAS, fuera: conTodas.filter((e) => !quedan.includes(e.id)).map((e) => e.id), todas: conTodas.map((e) => e.id) };
        sinEscoger = menos;
      }
    }
  }
  const etapas = que.campanas.length ? ETAPAS_CICLO.filter((e) => escogidas.includes(e.id)) : sinEscoger;
  if (pocas) {
    avisos.push({ codigo: "pocas-campanas", grave: false, texto: `Con ${dinero(inversion, moneda)} al mes el plan arma ${pocas.n === 1 ? "una sola campaña (presentación)" : "dos campañas (presentación y evaluación)"} en vez de ${pocas.todas.length}: repartido entre más, cada una se queda con tan poco al día que Meta casi no la muestra. Quedan para cuando haya más presupuesto: ${lista(pocas.fuera.map((id) => etapaCiclo(id)?.nombre?.toLowerCase() ?? id))} (o ármalas todas con «Armar las ${pocas.todas.length}»).` });
  }
  if (!que.campanas.length && recompra === "no" && deLaCuenta.some((e) => e.id === "ascension")) {
    avisos.push({ codigo: "sin-recompra", grave: false, texto: "Sus clientes compran una sola vez: el plan no arma la campaña de ascensión (venderle otra vez a quien ya compró) y ese dinero va a las demás. Se cambia en Marca → Números del negocio." });
  }
  // Por qué no hay ascensión (con poco presupuesto ya lo dice el aviso de arriba).
  if (sinAscension.length && !pocas) {
    avisos.push({ codigo: "sin-ascension", grave: false, texto: `El plan no arma la campaña de ascensión (venderle otra vez a quien ya compró). Pide cuatro cosas juntas: que sus clientes vuelvan a comprar, una cuenta con historial, más de ${dinero(INVERSION_ASCENSION, moneda)} al mes y un público de clientes de buen tamaño. Aquí falta ${lista(sinAscension)}. Ese dinero va a las demás campañas; si aun así quieres hacerla, márcala en «¿Qué vas a hacer?».` });
  }
  if (etapas.some((e) => e.id === "ascension")) {
    avisos.push({ codigo: "ascension-publico", grave: false, campana: "ascension", texto: `${deCuenta("clientes")?.existe || deCuenta("compradores-180")?.existe
      ? `Ascensión: el público de clientes tiene ${[deCuenta("clientes"), deCuenta("compradores-180")].filter((x) => x?.existe).map((x) => x.dicho).join(" y ")}.`
      : `Ascensión: ${tamanos?.leidoAt ? "el público de clientes todavía no existe en la cuenta: créalo en Anuncios → Crear → Públicos" : "todavía no se ha leído el tamaño del público de clientes"}. Con pocas personas, Meta casi no la muestra.`}` });
  }
  if (cuenta === "nueva" && etapas.some((e) => e.id === "conversion" || e.id === "ascension")) {
    avisos.push({ codigo: "nueva-con-conversion", grave: false, texto: "Escogiste conversión o ascensión con una cuenta nueva: hacen falta públicos de quien ya interactuó o escribió (unas 1.000 personas) y una lista de clientes; si son pequeños, Meta casi no los muestra." });
  }
  // El reparto: el del cliente a mano (se queda para los meses siguientes) o el del Manual.
  const delCliente = repartoDelCliente(m.reparto, repartoPropio);
  const reparto = soloTemporada ? [] : repartoDelPlan(delCliente.reparto, cuenta, que.campanas.length ? escogidas : etapas.length < deLaCuenta.length ? etapas.map((e) => e.id) : null);
  const anuncios = limpiarAnunciosPorConjunto(m.anunciosPorConjunto);
  const e = limpiarEstudio(estudio);
  // Los TIPOS DE CLIENTE, con los desatendidos primero (el cuadro «¿A quién no le estás hablando?»).
  const olvidadas = new Set((Array.isArray(desatendidas) ? desatendidas : []).map(sinTildes));
  const conOlvidadas = (ps) => [...ps.filter((p) => olvidadas.has(sinTildes(p.nombre))), ...ps.filter((p) => !olvidadas.has(sinTildes(p.nombre)))];
  const perfiles = conOlvidadas(e?.general?.perfiles ?? []);
  const artesMarca = limpiarTiposArte(kit?.tiposArte);
  const est = esObjeto(calendario?.opciones?.estrategia) ? calendario.opciones.estrategia : null;
  const productos = productosActivos(catalogo);
  // Qué productos: el foco (el de la estrategia del mes, o el primero escogido), varios o todo el catálogo.
  const elegidosProd = que.productoIds.map((id) => productos.find((p) => p.id === id)).filter(Boolean);
  const foco = que.productos === "foco" ? productos.find((p) => p.id === (elegidosProd[0]?.id ?? est?.focoId)) ?? null : null;
  const delPlan = que.productos === "todos" ? [] : que.productos === "varios" ? elegidosProd : foco ? [foco] : [];
  if (que.productos === "varios" && !elegidosProd.length) {
    avisos.push({ codigo: "sin-productos", grave: false, texto: "Escogiste «Varios productos» sin marcar ninguno: el plan va con todo el catálogo hasta que los marques." });
  }
  const nombreProductos = delPlan.length === 1 ? delPlan[0].nombre : delPlan.length === 2 ? `${delPlan[0].nombre} + ${delPlan[1].nombre}` : delPlan.length > 2 ? `${delPlan[0].nombre} + ${delPlan.length - 1} más` : "";
  // Cada dato del nombre va ya cortado en una palabra: `nombreConPlantilla` lo cortaría a media palabra.
  const datosNombre = (nombreEtapa) => ({
    cliente: enPalabra(cliente?.nombre, 60), etapa: nombreEtapa, objetivo: `${ciclo.nombreObjetivo}${web ? "" : " WhatsApp"}`,
    producto: enPalabra(nombreProductos, 60), mes: nombreDelMes(mes),
  });
  // La edad del público del producto (la maleta «Público» del estudio): la de los conjuntos de intereses cuyo perfil no
  // la dice. Sin edad en ningún sitio, el conjunto va sin edad en su nombre (y abierta en el Ads Manager).
  const edadPublico = (delPlan.length ? delPlan : productos.slice(0, 3)).map((p) => edadDeTexto(e?.productos?.[p.id]?.elementos?.publico)).find(Boolean) ?? null;
  const generoPublico = (delPlan.length ? delPlan : productos.slice(0, 3)).map((p) => generoDeTexto(e?.productos?.[p.id]?.elementos?.publico)).find(Boolean) ?? "";
  // DÓNDE se muestran los anuncios: lo escrito en «Lo esencial» o el país de la empresa; si no hay, se dice que falta.
  const lugar = lugarDelPlan({ lugar: cliente?.lugar, pais: cliente?.pais });
  if (lugar.falta) avisos.push({ codigo: "sin-lugar", grave: false, texto: "No se sabe dónde se muestran los anuncios (el país o la ciudad): en cada público de la guía sale «falta el lugar». Escríbelo en Marca → Lo esencial («Dónde estás o hasta dónde llegas»)." });
  // El plan no lleva conversión ni ascensión: nadie más les habla a quienes escribieron o compraron, así que
  // evaluación los junta a todos en un conjunto.
  const juntar = !etapas.some((x) => x.id === "conversion" || x.id === "ascension");
  // El público similar sale de quienes compraron si se sabe que los hay (historial o recompra); si no, de quien interactuó.
  const similarDe = cuenta === "historial" || recompra === "si" ? "clientes" : "interaccion";
  // «Para crecer»: con historial e INVERSION_CRECER al mes o más, la mitad de los anuncios de cada conjunto va de reserva.
  const paraCrecer = cuenta === "historial" && inversion >= INVERSION_CRECER;
  const nombreCampana = (datos) => nombreConPlantilla(plantillaConEtapa(m.nomenclatura.campana), datos);
  // Los ÁNGULOS DE VENTA (sólo del estudio APROBADO): los de los productos del plan, o los de los primeros del catálogo
  // que los tengan; intercalados (uno de cada producto antes que el segundo de ninguno).
  const aprobado = estudioAprobado !== undefined ? limpiarEstudio(estudioAprobado) : e?.aprobadoAt ? e : null;
  const conAngulos = (delPlan.length ? delPlan : productos.filter((p) => angulosDeProducto(aprobado, p.id).length)).slice(0, 3);
  const angulos = intercalar(conAngulos.map((p) => angulosDeProducto(aprobado, p.id).map((a) => ({ ...a, productoId: p.id, producto: p.nombre }))));
  const usoAngulos = new Map();
  // Un anuncio por tipo de cliente, rotando: a quién le habla cada hueco. Sólo del estudio APROBADO.
  const personas = conOlvidadas(aprobado?.general?.perfiles ?? []).slice(0, MAX_PERSONAS).map((p) => ({ nombre: p.nombre, quien: corto(p.quien, 200), ...(olvidadas.has(sinTildes(p.nombre)) ? { desatendida: true } : {}) }));
  if (personas.length === 1) avisos.push({ codigo: "una-persona", grave: false, texto: `El estudio de mercado sólo tiene un tipo de cliente («${personas[0].nombre}») y el plan reparte los anuncios entre ${MIN_PERSONAS} y ${MAX_PERSONAS}. Añade otro en Marca → Cerebro → Estudio de mercado si de verdad te compra gente distinta.` });
  const faltaHablar = personas.filter((p) => p.desatendida);
  if (personas.length > 1) avisos.push({ codigo: "personas", grave: false, texto: `Los anuncios se reparten entre ${personas.length} tipos de cliente: ${lista(personas.map((p) => `«${p.nombre}»`))}.${faltaHablar.length ? ` ${lista(faltaHablar.map((p) => `«${p.nombre}»`))} ${faltaHablar.length === 1 ? "va primero: hoy es a quien" : "van primero: hoy son a quienes"} menos le hablas.` : ""}` });
  // Las palabras para buscar los INTERESES en Meta: sólo del estudio aprobado (su rubro, los productos del plan con
  // estudio y su competencia). Sin de dónde sacarlas, se dice que faltan.
  const intereses = interesesDelEstudio(aprobado, delPlan.length ? delPlan : productos);
  const mm = mesDelPlan(mes);
  const primerDia = mm ? `${mm.texto}-01` : "";
  // Un plan del mes en curso arranca HOY (las campañas no se montan con fecha pasada).
  const desde = mm && /^\d{4}-\d{2}-\d{2}$/.test(hoy) && hoy > primerDia && hoy <= ultimoDia(mm) ? hoy : primerDia;

  const nm = numeroMagicoDelCliente(n, { tasaDefecto: numeros?.tasaDefecto, moneda });
  const magico = nm?.valor > 0 ? nm.valor : null;
  // Un conjunto por IDEA en presentación: con historial, INVERSION_CRECER al mes o más, dos ideas o más para quien no
  // conoce la marca y un presupuesto que alcance para cada una. `ajustes.porIdea: false` lo apaga.
  const ideasDePresentacion = (mensual) => {
    if (!paraCrecer || ajustes?.porIdea === false) return [];
    const aptas = [...angulos.filter((a) => a.publico === "frio"), ...angulos.filter((a) => !a.publico)];
    const minimo = Math.max(MIN_DIARIO, magico ? (magico * RESULTADOS_SEMANA_MIN) / 7 : DIARIO_POCO);
    const k = Math.min(MAX_IDEAS, aptas.length, Math.floor(mensual / DIAS_DEL_MES / minimo));
    return k >= MIN_IDEAS ? aptas.slice(0, k) : [];
  };

  const campana = ({ id, etapa, nombreEtapa, pct, mensual, inicio, fin = "", contenido = "", lleva = "", artes, niveles, extra = {} }) => {
    const ideas = etapa === "presentacion" ? ideasDePresentacion(mensual) : [];
    const conjuntos = conjuntosDeEtapa(etapa === "temporada" ? "temporada" : etapa, { chico, sinConversion: chicas.includes("conversion"), ideas, nueva: cuenta === "nueva", web, perfiles, rubro: cliente?.rubro ?? "", objetivo: ciclo.objetivo, edadPublico, generoPublico, juntar, similarDe });
    const en = PRESUPUESTO_EN[etapa] ?? "conjunto";
    const dias = fin ? diasEntre(inicio, fin) + 1 : DIAS_DEL_MES;
    const diario = mensual > 0 ? r2(mensual / dias) : null;
    const porConjunto = en === "conjunto" && diario ? r2(diario / conjuntos.length) : null;
    const nombre = nombreCampana(datosNombre(nombreEtapa));
    const conNombres = conjuntos.map((x) => ({
      ...x,
      nombre: nombreConPlantilla(m.nomenclatura.conjunto, { tipo: x.nombre, edad: textoEdad(x.edad), lugar: lugarCorto(lugar.texto), etapa: nombreEtapa }) || x.nombre,
      nombreCorto: x.nombre,
      presupuestoDiario: porConjunto,
      // Dónde se muestra ("" = falta: no se inventa) y, en los de intereses, las palabras para buscarlos.
      lugar: lugar.texto, pais: lugar.pais,
      ...(x.tipo === "intereses" ? { intereses } : {}),
      publico: { ...x.publico, nombres: nombresDe(x.publico.publicos) },
      excluye: { ...x.excluye, nombres: nombresDe(x.excluye.publicos) },
    }));
    // Los tipos de arte: los de la etapa en este negocio, primero los de la marca (kit.tiposArte); los de la marca que
    // la etapa no trae no se fuerzan.
    const deLaEtapa = limpiarTiposArte(artes);
    const ordenados = [...deLaEtapa.filter((a) => artesMarca.includes(a)), ...deLaEtapa.filter((a) => !artesMarca.includes(a))];
    const porConjuntoAnuncios = ideas.length ? Math.min(Math.max(MIN_ANUNCIOS_IDEA, anuncios), Math.floor(MAX_ANUNCIOS_IDEAS / ideas.length)) : anunciosDeEtapa(etapa, anuncios);
    // Los anuncios distintos de la campaña: los mismos en cada conjunto o, por idea, los suyos en cada uno.
    const huecos = ideas.length ? ideas.length * porConjuntoAnuncios : porConjuntoAnuncios;
    // Cuántos van ENCENDIDOS: todos, o la mitad «para crecer» (los demás se suben apagados, de reserva).
    const encendidos = paraCrecer && porConjuntoAnuncios >= MIN_ANUNCIOS_RESERVA ? Math.ceil(porConjuntoAnuncios / 2) : porConjuntoAnuncios;
    return {
      id, etapa, nombreEtapa, nombre, para: PARA_QUE_CAMPANA[id] ?? "", objetivo: ciclo.objetivo, nombreObjetivo: ciclo.nombreObjetivo, objetivoMeta: ciclo.objetivoMeta,
      rendimiento: RENDIMIENTO[ciclo.objetivo] ?? RENDIMIENTO.interaccion,
      appMensajes: web ? "" : "WhatsApp",
      pct, presupuesto: { mensual: mensual > 0 ? r2(mensual) : null, diario, en, porConjunto, dias },
      calendario: { inicio, fin },
      ubicaciones: "Advantage+ (automáticas)",
      contenido, lleva, artes: ordenados, niveles,
      // En qué nivel de consciencia se escribe cada anuncio (la regla de 100 dentro de su etapa: lib/textosNivel.js).
      nivelesAnuncios: nivelesParaHuecos(etapa, huecos),
      // El ÁNGULO DE VENTA que prueba cada anuncio (los del estudio aprobado; vacío sin ángulos).
      angulosHuecos: ideas.length
        ? Array.from({ length: huecos }, (_, i) => { const a = ideas[Math.floor(i / porConjuntoAnuncios)]; usoAngulos.set(claveAngulo(a), (usoAngulos.get(claveAngulo(a)) ?? 0) + 1); return refAngulo(a); })
        : angulosParaCampana(angulos, etapa, huecos, usoAngulos),
      // A qué tipo de cliente le habla cada anuncio (vacío sin estudio aprobado).
      personasHuecos: Array.from({ length: huecos }, (_, i) => personas[i % Math.max(1, personas.length)] ?? null),
      conjuntos: conNombres, anunciosPorConjunto: porConjuntoAnuncios, huecos, ...(ideas.length ? { porIdea: true } : {}),
      // Los primeros `encendidos` se suben encendidos; los demás, apagados (de reserva). Sin reserva, todos.
      encendidos, reservas: Array.from({ length: huecos }, (_, i) => i % porConjuntoAnuncios >= encendidos),
      anuncios: [], faltan: null,
      ...extra,
    };
  };

  const campanas = etapas.map((et) => {
    const r = reparto.find((x) => x.etapa === et.id);
    const delCiclo = ciclo.etapas.find((x) => x.id === et.id);
    return campana({
      id: et.id, etapa: et.id, nombreEtapa: et.nombre, pct: r?.pct ?? 0,
      mensual: inversion ? (inversion * (r?.pct ?? 0)) / 100 : 0, inicio: desde,
      contenido: delCiclo?.contenido ?? "", lleva: delCiclo?.lleva ?? "", artes: delCiclo?.artes ?? [], niveles: et.niveles,
    });
  });

  // La temporada: opcional, con su presupuesto APARTE del reparto y lo que dura su fecha. Si la agencia escogió las
  // campañas, va sólo si la escogió (y la pone aunque el mes no traiga fecha: «la pidió la agencia»).
  const ajT = esObjeto(ajustes?.temporada) ? ajustes.temporada : {};
  const incluir = que.campanas.length ? que.campanas.includes("temporada") : ajT.incluir;
  let tempo = temporada;
  if (!tempo && incluir === true && mm) {
    tempo = { nombre: "Temporada", motivo: "La pidió la agencia", fechas: [], inicio: desde, fin: ultimoDia(mm), dias: diasEntre(desde, ultimoDia(mm)) + 1, ofertas: "", codigo: "" };
  }
  const conTemporada = Boolean(tempo) && incluir !== false;
  if (conTemporada) {
    const diarioEscrito = numero(ajT.diario);
    const diario = diarioEscrito > 0 ? r2(diarioEscrito) : inversion ? r2((inversion * PCT_TEMPORADA) / 100 / DIAS_DEL_MES) : null;
    const conversion = ciclo.etapas.find((x) => x.id === "conversion");
    campanas.push(campana({
      id: "temporada", etapa: "temporada", nombreEtapa: "Temporada", pct: null,
      mensual: diario ? diario * tempo.dias : 0, inicio: tempo.inicio, fin: tempo.fin,
      contenido: `${tempo.nombre}: la oferta con fecha${tempo.ofertas ? ` (${tempo.ofertas})` : ""}, dicha sin rodeos y con su fecha de fin.`,
      lleva: conversion?.lleva ?? "", artes: ["promocion", "producto", "testimonio"], niveles: NIVELES_DE_ETAPA.temporada,
      extra: { temporada: { ...tempo, diarioSugerido: !(diarioEscrito > 0) } },
    }));
  } else if (tempo && incluir === false && !que.campanas.length) {
    avisos.push({ codigo: "temporada-quitada", grave: false, texto: `El mes trae ${tempo.nombre}: la campaña de temporada se quitó del plan (se vuelve a poner con «Incluir la de temporada»).` });
  }
  if (escogidas.length && escogidas.length < etapasDeLaCuenta(cuenta).length && inversion) {
    avisos.push({ codigo: "algunas", grave: false, texto: `Este mes van sólo ${lista(campanas.map((c) => c.nombreEtapa.toLowerCase()))}: la inversión del ciclo (${dinero(inversion, moneda)}) se reparte entre ${campanas.filter((c) => c.id !== "temporada").length === 1 ? "esa campaña" : "esas campañas"}. Si quieres gastar menos, escribe la inversión a mano.` });
  }

  // La temporada comparte gente con evaluación (y ascensión): se dice, y cómo no pagar de más.
  if (campanas.some((c) => c.id === "temporada")) {
    const comparten = campanas.filter((c) => c.id === "evaluacion" || c.id === "ascension").map((c) => c.nombreEtapa.toLowerCase());
    if (comparten.length) {
      avisos.push({ codigo: "temporada-compite", grave: false, campana: "temporada", texto: `La campaña de temporada le habla a la misma gente que ${lista(comparten)} (quien ya te conoce y tus clientes). Mientras dure, esas personas pueden ver anuncios de las dos campañas y Meta reparte entre ellas: no subas el presupuesto de ${comparten[0]} esos días. Si prefieres no duplicar, pon los anuncios de la oferta dentro de ${comparten[0]} en lugar de una campaña aparte.` });
    }
  }

  // Los intereses: si un conjunto los pide y el estudio aprobado no da de dónde sacarlos, se dice (no se inventan).
  if (!intereses.length && campanas.some((c) => c.conjuntos.some((x) => x.tipo === "intereses"))) {
    avisos.push({ codigo: "sin-intereses", grave: false, texto: FALTAN_INTERESES });
  }
  // «Para crecer»: qué se enciende y qué queda de reserva, y un conjunto por idea que funcione.
  const conReserva = campanas.filter((c) => c.encendidos < c.anunciosPorConjunto);
  if (paraCrecer && campanas.length) {
    const reserva = conReserva.length
      ? ` Al montar, sube todos los anuncios de cada conjunto y deja encendida la mitad (${lista(conReserva.map((c) => `${c.nombreEtapa.toLowerCase()}: ${c.encendidos} de ${c.anunciosPorConjunto}`))}); los demás quedan apagados, de reserva, para relevar al que se canse sin tener que producir uno nuevo. El plan marca cuáles son.`
      : "";
    avisos.push({ codigo: "crecer", grave: false, texto: `Con historial y ${dinero(inversion, moneda)} al mes ya se puede montar para crecer: cuando una idea (un ángulo de venta) funcione, dale su propio conjunto con tres anuncios o más de esa misma idea, hechos con piezas distintas.${campanas.some((c) => c.porIdea) ? " Presentación ya va así: un conjunto por idea, cada uno con sus anuncios." : ""}${reserva}` });
  }

  // Presupuestos que casi no salen: con poco al día, Meta casi no muestra el conjunto y no sale de la fase de
  // aprendizaje. Con el número mágico se dice cuántos resultados daría a la semana.
  const nombreResultado = nm?.nombreMetrica || "resultado";
  const bajas = [];
  for (const c of campanas) {
    const enConjunto = c.presupuesto.en === "conjunto";
    const d = enConjunto ? c.presupuesto.porConjunto : c.presupuesto.diario;
    if (d === null) continue;
    const unidades = enConjunto ? c.conjuntos.length : 1;
    // La semana, de lo que de verdad hay (sin el redondeo del diario).
    const semana = c.presupuesto.mensual > 0 ? (c.presupuesto.mensual / c.presupuesto.dias / unidades) * 7 : d * 7;
    const porSemana = magico ? semana / magico : null;
    const baja = d < MIN_DIARIO || (porSemana !== null ? porSemana < RESULTADOS_SEMANA_MIN : d < DIARIO_POCO);
    if (!baja) continue;
    bajas.push(c);
    const quien = enConjunto ? `cada conjunto (${c.conjuntos.length})` : "la campaña";
    avisos.push({ codigo: "presupuesto-bajo", grave: false, campana: c.id, texto: `${c.nombreEtapa}: ${quien} queda con ${dinero(d, moneda)} al día (${dinero(r2(semana), moneda)} a la semana)${porSemana !== null ? `: con tu número mágico (${dinero(magico, moneda)} por ${nombreResultado}) son unos ${redondo(porSemana)} a la semana` : ""}. Con tan poco, Meta casi no lo muestra y no sale de la fase de aprendizaje (necesita alrededor de ${RESULTADOS_SEMANA_APRENDER} resultados a la semana en cada conjunto).` });
  }
  if (bajas.length) avisos.push(propuestaDePresupuesto(bajas, { inversion, delCliente, magico, moneda, escogidas }));

  // Las 7 maletas de los productos del plan (o de los activos, si es de todo el catálogo): si falta una, no se lanza.
  const aMirar = delPlan.length ? delPlan.slice(0, 3) : productos.slice(0, 3);
  const maletas = aMirar.map((p) => ({ productoId: p.id, producto: p.nombre, faltan: maletasQueFaltan(estudio, p.id) }))
    .filter((x) => x.faltan.length);
  for (const x of maletas) {
    const rojas = x.faltan.filter((f) => f.estado === "rojo");
    const flojas = x.faltan.filter((f) => f.estado !== "rojo");
    // La frase del semáforo de las maletas (lib/maletas.js), la misma que en el estudio de mercado.
    if (rojas.length) avisos.push({ codigo: "maletas", grave: true, productoId: x.productoId, texto: `«${x.producto}» (estudio de mercado): ${avisoDeMaletas(rojas, [])}` });
    else if (flojas.length) avisos.push({ codigo: "maletas-flojas", grave: false, productoId: x.productoId, texto: `«${x.producto}» (estudio de mercado): ${avisoDeMaletas([], flojas)}` });
  }
  if (!productos.length) avisos.push({ codigo: "sin-catalogo", grave: false, texto: "El cliente no tiene catálogo: sin productos no se puede revisar si están las 7 maletas." });

  const publicos = PUBLICOS_CICLO.filter((p) => campanas.some((c) => c.conjuntos.some((x) => [...x.publico.publicos, ...x.excluye.publicos].includes(p.id))))
    .map((p) => ({ ...p, usaEn: campanas.filter((c) => c.conjuntos.some((x) => [...x.publico.publicos, ...x.excluye.publicos].includes(p.id))).map((c) => c.id) }));

  // El total del mes: el ciclo y, aparte, la temporada («1.053 $: 1.000 $ del ciclo y 53 $ de la temporada»).
  const delCicloMes = r2(campanas.filter((c) => c.id !== "temporada").reduce((s, c) => s + (c.presupuesto.mensual ?? 0), 0));
  const deTemporada = r2(campanas.find((c) => c.id === "temporada")?.presupuesto.mensual ?? 0);

  return {
    v: 1, mes, nombreMes: nombreDelMes(mes), cliente: corto(cliente?.nombre, 80), moneda,
    tipo: ciclo.tipo, destino: ciclo.destino, cuenta, objetivo: ciclo.objetivo, nombreObjetivo: ciclo.nombreObjetivo,
    // Con los dos canales: de cuál es este ciclo y cuáles hay (la pantalla los ofrece para cambiar de uno a otro).
    dosCanales: Boolean(todo.dosCanales), canal: todo.dosCanales ? n.destino : "", canales: canalesDe(todo),
    inversion, inversionDe, inversionDeLaMeta, reparto, anunciosPorConjunto: anuncios, nomenclaturaAnuncio: m.nomenclatura.anuncio,
    // Con poco presupuesto, las campañas que se dejaron para después; y si sus clientes vuelven a comprar ("" = nadie
    // lo dijo: la pantalla lo pregunta una vez cuando el plan lleva ascensión).
    pocas, recompra, preguntaRecompra: !recompra && campanas.some((c) => c.id === "ascension"),
    // Por qué no se armó ascensión (vacío: se armó, o no le toca a la cuenta); `INVERSION_ASCENSION` es su mínimo.
    sinAscension,
    // Dónde se muestran los anuncios ({ texto, de, pais, falta }) y las palabras de los intereses (del estudio aprobado).
    lugar, intereses,
    // El tamaño real de los públicos: cuándo se leyó, cada uno de los del plan y, si no se pudo, por qué.
    tamanos: tamanos ? { leidoAt: tamanos.leidoAt ?? null, fallo: tamanos.fallo ?? "", porId: Object.fromEntries(publicos.map((p) => [p.id, tamanos.porId?.[p.id]]).filter(([, x]) => x)) } : null,
    chicas,
    // Los tipos de cliente entre los que se reparten los anuncios (los desatendidos, primero).
    personas,
    // «Para crecer» (historial e INVERSION_CRECER o más): la mitad de los anuncios de cada conjunto va de reserva.
    paraCrecer,
    // En qué nivel de consciencia está su mercado según el estudio APROBADO (de información: el reparto no cambia).
    nivelMercado: aprobado?.general?.nivel?.dominante ? { nivel: aprobado.general.nivel.dominante, porque: aprobado.general.nivel.porque ?? "" } : null,
    // El reparto de las cuatro etapas (el del cliente a mano o el del Manual): lo que enseña «Repartir a mano».
    repartoBase: delCliente.reparto, repartoAMano: delCliente.aMano,
    total: { ciclo: delCicloMes, temporada: deTemporada, mes: r2(delCicloMes + deTemporada) },
    temporada: tempo ? { ...tempo, incluida: conTemporada } : null,
    que, desde,
    foco: foco ? { id: foco.id, nombre: foco.nombre } : null,
    productos: delPlan.map((p) => ({ id: p.id, nombre: p.nombre, precio: p.precio ?? "" })),
    // El catálogo activo (lo que ofrece «¿Qué vas a hacer?» para escoger).
    catalogo: productos.slice(0, 40).map((p) => ({ id: p.id, nombre: p.nombre, precio: p.precio ?? "" })),
    // Los ángulos de venta que se pueden escoger en cada hueco (los del estudio aprobado), con todo lo que lee la IA.
    angulos,
    campanas, publicos, maletas, avisos,
  };
}

/** El id del plan de un cliente y un mes en `planes_campana` («ciclo-<cliente>-AAAA-MM»). Pura. */
export const idDelPlanDelMes = (clientId, mes, canal = "") => `ciclo-${clientId}-${mes}${canal === "web" || canal === "whatsapp" ? `-${canal}` : ""}`;

/**
 * El canal SEGUNDO de un negocio que vende por los dos (el que no es su destino): su plan se guarda aparte
 * (`idDelPlanDelMes` con el canal). "" si el pedido es el principal o el negocio vende por uno solo. Pura.
 */
export function canalSegundo(negocio, pedido = "") {
  const n = limpiarNegocio(negocio);
  if (!n.dosCanales) return "";
  const principal = n.destino === "web" ? "web" : "whatsapp";
  return pedido === "web" || pedido === "whatsapp" ? (pedido === principal ? "" : pedido) : "";
}

/**
 * El PRESUPUESTO del mes para las campañas, el MISMO que pone el plan (la inversión de los números del negocio —o la
 * escrita a mano en el plan— y la temporada): con él se mide el ritmo de gasto de la revisión 3Q. Recibe lo mismo que
 * `planDelCiclo` (sin catálogo ni estudio: no cambian el dinero). → { total, ciclo, temporada, de } o null sin
 * números. Pura.
 */
export function presupuestoDelMes(entrada = {}) {
  const p = planDelCiclo({ ...entrada, catalogo: null, estudio: null, estudioAprobado: null, kit: null });
  // Con los dos canales, el ritmo se mide contra los DOS ciclos: el segundo con lo escrito en su plan
  // (`inversionSegundo`) y sin temporada (la temporada va en el ciclo del principal).
  const otro = p.dosCanales ? p.canales.find((c) => c !== p.canal) : "";
  const q = otro
    ? planDelCiclo({ ...entrada, canal: otro, numeros: { ...(entrada.numeros ?? {}), inversion: entrada.inversionSegundo }, temporada: null, catalogo: null, estudio: null, estudioAprobado: null, kit: null })
    : null;
  const total = r2((p.total?.mes ?? 0) + (q?.total?.mes ?? 0));
  if (!(total > 0)) return null;
  return {
    total, ciclo: r2((p.total?.ciclo ?? 0) + (q?.total?.ciclo ?? 0)), temporada: p.total?.temporada ?? 0, de: p.inversionDe ?? q?.inversionDe ?? "",
    ...(q ? { canales: { [p.canal]: p.total?.mes ?? 0, [otro]: q.total?.mes ?? 0 } } : {}),
  };
}

/** El total del mes dicho en una línea: «$1053 en total: $1000 del ciclo y $53 de la temporada» (`formato`: el de la pantalla). Pura. */
export function textoDelTotal(plan, formato = null) {
  const t = plan?.total;
  if (!t || !(t.mes > 0)) return "";
  const d = (n) => (formato ? formato(n) : dinero(n, plan.moneda));
  if (t.temporada > 0 && t.ciclo > 0) return `${d(t.mes)} en total: ${d(t.ciclo)} del ciclo y ${d(t.temporada)} de la temporada`;
  return t.temporada > 0 ? `${d(t.mes)} en total, todo de la temporada` : `${d(t.mes)} en total`;
}

// ------------------------------------------------------------
// Qué pieza va en cada anuncio (C.2)
// ------------------------------------------------------------

// El tipo de arte de una publicación: la regla única de lib/tiposArte.js (la misma de lo que se aprende de los anuncios).
export { tipoArteDePost };

// Lo que impide usar la publicación TAL CUAL (su caption es el texto del anuncio y no se cambia).
const IMPIDEN = new Set(["sin-caption", "caduca", "personal", "llamado"]);

/**
 * Las publicaciones del cliente que pueden ir en un anuncio, con lo que se sabe de cada una. `calendarios`: [{ id,
 * year, month, days, soloClaves? }] (con `soloClaves`, un Set de «calendario|publicación», sólo esas: los meses viejos
 * que se leen por un anuncio que ya funcionó o una publicación escogida a mano); `cola`: las filas de
 * `publicaciones_programadas` (red, estado, variante, calendar_id, post_id, externo_id, enlace); `metricas`: las de
 * `metricas_publicacion` del cliente; `incluir`: claves que entran aunque no estén publicadas ni marcadas «Va a pauta»
 * (lo que escogió una persona, lo que ya corrió como anuncio). Lo PUBLICADO entra con su «rinde» (la cuenta de «Lo
 * mejor») y si su texto sirve para pauta; lo marcado «Va a pauta», con su etapa. → [{ calendarId, postId, fecha,
 * titulo, formato, publicada, enlaces, rinde, pauta, tipoArte, composicion, nivel, productoId, medios, textos, sirve,
 * motivo, caption }]. Pura.
 */
export function candidatasDelCalendario({ calendarios = [], cola = [], metricas = [], destino = "", artesMarca = [], incluir = null } = {}) {
  const enCola = new Map();
  for (const f of cola) {
    if (f?.variante && f.variante !== "post") continue;
    if (f?.estado !== "publicada") continue;
    const k = `${f.calendar_id}|${f.post_id}`;
    if (!enCola.has(k)) enCola.set(k, []);
    enCola.get(k).push(f);
  }
  const forzadas = incluir instanceof Set ? incluir : new Set(incluir ?? []);
  const rindes = rindesDePropias(metricas);
  const porExterno = new Map(metricas.map((f) => [`${f.red}:${f.externo_id}`, f]));
  const salida = [];
  const vistas = new Set();
  for (const cal of calendarios) {
    const solo = cal.soloClaves instanceof Set ? cal.soloClaves : null;
    for (const d of cal.days ?? []) {
      for (const post of d.posts ?? []) {
        if (!post?.id || post.format === "live") continue;
        const k = `${cal.id}|${post.id}`;
        if ((solo && !solo.has(k)) || vistas.has(k)) continue;
        const forzada = forzadas.has(k);
        const filas = enCola.get(k) ?? [];
        const publicada = filas.length > 0 || post.status === "published";
        const pauta = limpiarPauta(post.pauta);
        if (!publicada && !pauta && !forzada) continue;
        // Una historia publicada ya no está: sólo sirve si alguien la marcó para pauta (se sube la pieza).
        if (post.format === "historia" && !pauta && !forzada) continue;
        vistas.add(k);
        let rinde = null;
        let senal = null;
        for (const f of filas) {
          const mtr = porExterno.get(`${f.red}:${f.externo_id}`);
          const r = mtr ? rindes.get(mtr) : null;
          if (r?.senal !== null && r?.senal !== undefined && (senal === null || r.senal > senal)) { senal = r.senal; rinde = r.rinde; }
        }
        const enlaces = Object.fromEntries(filas.filter((f) => f.enlace).map((f) => [f.red, f.enlace]));
        const problemas = problemasDePauta({ ...post, pauta: pauta ?? { etapa: "presentacion" } }, { destino });
        const impiden = problemas.filter((p) => IMPIDEN.has(p.codigo));
        const medios = (Array.isArray(post.medios) ? post.medios : []).map((x) => x?.src).filter(Boolean);
        if (!medios.length && post.image) medios.push(post.image);
        salida.push({
          calendarId: cal.id, postId: post.id, fecha: d.date ?? "", titulo: enPalabra(post.title || primeraLinea(post.idea) || primeraLinea(post.descripcion), 80) || "(sin título)",
          formato: post.format ?? "post", publicada, enlaces, rinde, senal, pauta,
          tipoArte: tipoArteDePost(post, artesMarca), composicion: post.composicion ?? "", nivel: post.nivel ?? "", productoId: post.productoId ?? "",
          medios, textos: limpiarAnuncio(post.anuncio, { destino }), sirve: !impiden.length, motivo: impiden[0]?.texto ?? "",
          caption: String(post.descripcion || post.script || "").trim().slice(0, 2200),
          deOferta: false, post,
          // Hasta cuándo sirve lo que DICE (una fiesta, una fecha escrita, «este mes», una promoción): `conPiezas` no
          // propone lo que ya venció cuando arranca el plan.
          vence: venceDePieza(post, d.date ?? "", { offers: cal.offers ?? "", promoCode: cal.promoCode ?? "" }),
        });
      }
    }
  }
  return salida;
}

/**
 * Hasta cuándo sirve como anuncio lo que dice una publicación del día `fecha`, también en sus textos de anuncio: las
 * reglas de las historias (fiestas, fechas escritas, «esta semana», «este mes», promociones) apretadas para pauta
 * (lib/vigenciaAnuncio.js: un día escrito o una fiesta mandan sobre un mes suelto, el mes de mamá, el décimo). Una
 * felicitación de un día concreto vale sólo ese día. → { hasta: AAAA-MM-DD, motivo, promo } o null (no dice nada que
 * caduque). `promo`: lo único que la hace caducar es ser una promoción (señal más floja). Pura.
 */
export function venceDePieza(post, fecha, oferta = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? ""))) return null;
  const v = vigenciaComoAnuncio({ post, fecha, oferta });
  if (v.vigencia === "nunca") return { hasta: fecha, motivo: v.motivo, promo: false };
  if (v.vigencia === "hasta" && v.hasta) return { hasta: v.hasta, motivo: v.motivo, promo: v.motivo === "Es una promoción." };
  return null;
}

/** ¿Lo que dice la pieza ya venció el día `desde` (cuando arranca el plan o su campaña)? Pura. */
export const piezaVencida = (p, desde) => Boolean(p?.vence?.hasta && desde && p.vence.hasta < desde);

const claveDiversidad = (p) => (p.tipoArte && p.composicion ? `${p.tipoArte}|${p.composicion}` : "");
const claveDe = (p) => `${p.calendarId}|${p.postId}`;

/**
 * Los anuncios que YA FUNCIONARON en el Ads Manager (lo guardado en `anuncios_clientes.en_pauta`, entrega 7): las
 * publicaciones del calendario con resultados en 30 días, a un costo dentro del número mágico de ese día (o, sin él,
 * con 3 resultados o más), de la más barata a la más cara. «No reinventar la rueda»: el curso pide reusar los anuncios
 * que funcionaron antes que hacer otros. `enPauta`: lo guardado (ya limpio o crudo). → [{ clave, etapa, costo,
 * resultados, nombreResultado, activo }]. Pura.
 */
export function anunciosQueFuncionaron(enPauta) {
  const d = typeof enPauta === "string" ? (() => { try { return JSON.parse(enPauta); } catch { return null; } })() : enPauta;
  const ref = Number(d?.referencia) > 0 ? Number(d.referencia) : null;
  return Object.values(esObjeto(d?.publicaciones) ? d.publicaciones : {})
    .map((e) => {
      const c = e?.d30 ?? e?.d7;
      const costo = Number(c?.costo);
      const resultados = Number(c?.resultados) || 0;
      if (!e?.calendarId || !e?.postId || !(resultados > 0) || !(costo > 0)) return null;
      if (ref ? costo > ref : resultados < 3) return null;
      return { clave: `${e.calendarId}|${e.postId}`, etapa: idEtapaCiclo(e.etapa) || "", costo, resultados, nombreResultado: corto(e.nombreResultado, 40), activo: e.activo === true };
    })
    .filter(Boolean)
    .sort((a, b) => a.costo - b.costo);
}

/** Las artes que se le piden al lote para un nivel: en los fríos, las que no ponen el producto en el centro. Pura. */
export function artesParaNiveles(artes = [], niveles = []) {
  if (!niveles.some(esNivelFrio)) return artes;
  const sin = artes.filter((a) => !ARTES_DE_PRODUCTO.has(a));
  return sin.length ? sin : ["educativo", "humano", "dividida"];
}
/** Las artes que ponen el producto o la oferta en el centro: no van en un nivel frío. */
const ARTES_DE_PRODUCTO = new Set(["producto", "promocion"]);

/**
 * Pone las piezas en cada campaña (C.2) y dice lo que falta. El orden en que se SUGIERE:
 *   0. Lo que escogió una persona en ese hueco (`elegidos`: lo guardado del plan, `limpiarAnunciosPlan`): una
 *      publicación (de cualquier mes) o «anuncio nuevo» sin publicación. Manda: el plan sugiere, no limita.
 *   1. Los anuncios que YA FUNCIONARON (`funcionaron`: `anunciosQueFuncionaron`), en su etapa.
 *   2. Lo PUBLICADO que rindió (RINDE_PARA_PAUTA o más) y cuyo texto sirve para pauta: a su etapa si va a pauta, si no a
 *      presentación (o evaluación si presentación ya está llena).
 *   3. Lo marcado «Va a pauta» con esa etapa (las del mes del plan primero). En la de temporada, lo de la oferta.
 * Con productos escogidos («¿Qué vas a hacer?»), sólo se sugiere lo de esos productos (o lo que no dice de cuál es). Una
 * pieza va en UNA campaña. Dos con el mismo tipo de arte y la misma composición son una para Meta: la segunda no se
 * pone y se avisa. `ofertas`/`codigo`: los del calendario del mes. Pura.
 */
export function conPiezas(plan, candidatas = [], { ofertas = "", codigo = "", hoy = "", aprendido = null, funcionaron = [], elegidos = {} } = {}) {
  if (!plan) return plan;
  const usadas = new Set();
  const avisos = [...plan.avisos.filter((a) => !CODIGOS_DE_PIEZAS.has(a.codigo))];
  // Lo que se aprendió de sus anuncios (lib/aprenderAnuncios.js): el tipo de arte más barato va primero en lo que falta
  // y el más caro, al final. Sólo ordena: los tipos de cada etapa no cambian.
  const deArte = (lista) => (Array.isArray(aprendido?.[lista]) ? aprendido[lista] : []).filter((x) => x?.rasgo === "tipoArte").map((x) => x.id);
  const masBarato = deArte("mejores");
  const masCaro = deArte("peores");
  const peso = (a) => (masBarato.includes(a) ? 0 : masCaro.includes(a) ? 2 : 1);
  const mes = plan.mes;
  const huecos = new Map(plan.campanas.map((c) => [c.id, Array(huecosDeCampana(c)).fill(null)]));
  const parecidas = [];
  const conOferta = candidatas.map((p) => ({ ...p, deOferta: deLaOferta(p.post ?? {}, { ofertas, codigo }) }));
  const porClave = new Map(conOferta.map((p) => [claveDe(p), p]));
  const productos = new Set((plan.productos ?? []).map((p) => p.id));
  const delPlan = (p) => !productos.size || !p.productoId || productos.has(p.productoId);
  // Lo VENCIDO no se propone: lo que dice la pieza (una fiesta, una fecha, «este mes», una promoción de otro mes) ya
  // pasó cuando arranca su campaña. Una promoción del mes del plan que es la oferta de ESE mes sí vale.
  const vencidas = new Map();
  const vencidaEn = (p, c) => {
    const desde = c?.calendario?.inicio || plan.desde || hoy;
    if (!piezaVencida(p, desde)) return false;
    if (p.vence.promo && p.deOferta && p.fecha.startsWith(mes)) return false;
    return true;
  };
  const poner = (campanaId, p, origen, extra = {}) => {
    const c = plan.campanas.find((x) => x.id === campanaId);
    const lista = huecos.get(campanaId);
    if (!c || !lista || usadas.has(claveDe(p))) return false;
    if (vencidaEn(p, c)) { vencidas.set(claveDe(p), p); return false; }
    // Con un conjunto por idea, la pieza va a una idea de SU producto si queda sitio; si no, al primer hueco.
    const deSuIdea = c.porIdea && p.productoId ? lista.findIndex((x, i) => x === null && c.angulosHuecos[i]?.productoId === p.productoId) : -1;
    const libre = deSuIdea >= 0 ? deSuIdea : lista.indexOf(null);
    if (libre < 0) return false;
    const k = claveDiversidad(p);
    const igual = k && lista.find((x) => x?.pieza && claveDiversidad(x.pieza) === k);
    if (igual) { parecidas.push({ campana: c, pieza: p, igual: igual.pieza }); return false; }
    lista[libre] = { pieza: p, origen, ...extra };
    usadas.add(claveDe(p));
    return true;
  };

  // 0. Lo que escogió una persona.
  const escogidos = limpiarAnunciosPlan(elegidos, { destino: plan.destino });
  const sueltos = new Map();
  for (const [slot, e] of Object.entries(escogidos)) {
    const h = huecoDeId(slot);
    const lista = h && huecos.get(h.campana);
    if (!lista || h.n > lista.length) continue;
    if (e.nuevo) { lista[h.n - 1] = { nuevo: true, origen: "nuevo", entrada: e }; continue; }
    if (e.pieza) {
      const p = porClave.get(`${e.pieza.calendarId}|${e.pieza.postId}`);
      if (!p) {
        avisos.push({ codigo: "escogida-perdida", grave: false, campana: h.campana, texto: `${nombreDeEtapaDelPlan(h.campana)}, anuncio ${h.n}: la publicación que se escogió ya no está en el calendario. Escoge otra.` });
        continue;
      }
      lista[h.n - 1] = { pieza: p, origen: "elegido", entrada: e };
      usadas.add(claveDe(p));
      // Lo escogido a mano manda aunque esté vencido (el plan sugiere, no limita): se avisa para que no salga así.
      if (vencidaEn(p, plan.campanas.find((x) => x.id === h.campana))) {
        avisos.push({ codigo: "escogida-vencida", grave: true, campana: h.campana, texto: `${nombreDeEtapaDelPlan(h.campana)}, anuncio ${h.n}: «${p.titulo}» habla de algo que ya pasó (${String(p.vence.motivo).replace(/\.$/, "").toLowerCase()}; servía hasta el ${diaCorto(p.vence.hasta)}). Cámbiala con «Cambiar» o reescribe su texto.` });
      }
      continue;
    }
    sueltos.set(slot, e);
  }
  // 1. Los anuncios que ya funcionaron.
  for (const f of funcionaron) {
    const p = porClave.get(f.clave);
    if (!p || !delPlan(p)) continue;
    const etapa = huecos.has(f.etapa) ? f.etapa : null;
    if (etapa) poner(etapa, p, "funciono", { funciono: f });
  }
  // 2. Lo publicado que mejor funcionó en orgánico: cada pieza, a la etapa donde mejor ENCAJA (su tipo de arte, su nivel,
  // si habla de precio u oferta); primero cada una a su mejor etapa y después, lo que sobre, a la siguiente que le
  // sirva. Antes iban todas a presentación y conversión, ascensión y la temporada quedaban vacías.
  const ids = new Set(plan.campanas.map((c) => c.id));
  const buenas = conOferta.filter((p) => p.publicada && p.sirve && p.rinde !== null && p.rinde >= RINDE_PARA_PAUTA && p.formato !== "historia" && delPlan(p))
    .sort((a, b) => (b.senal ?? 0) - (a.senal ?? 0));
  const temporadaPlan = plan.campanas.find((c) => c.id === "temporada");
  const enTemporada = (p) => Boolean(temporadaPlan) && p.deOferta && (p.fecha.startsWith(mes) || (p.fecha >= temporadaPlan.calendario.inicio && p.fecha <= temporadaPlan.calendario.fin));
  const encajes = (p) => plan.campanas.map((c) => ({ id: c.id, s: encajeEnEtapa(p, c, { temporada: enTemporada(p) }) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const sobran = [];
  for (const p of buenas) {
    const suya = p.pauta?.etapa && ids.has(p.pauta.etapa) ? p.pauta.etapa : null;
    if (suya) { poner(suya, p, "publicada"); continue; }
    const mejor = encajes(p)[0];
    if (!mejor || !poner(mejor.id, p, "publicada")) sobran.push(p);
  }
  for (const p of sobran) {
    if (usadas.has(claveDe(p))) continue;
    for (const x of encajes(p).slice(1)) if (poner(x.id, p, "publicada")) break;
  }
  // 3. Lo marcado «Va a pauta»: las del mes del plan primero, en el orden del calendario.
  const marcadas = conOferta.filter((p) => p.pauta && !usadas.has(claveDe(p)) && delPlan(p))
    .sort((a, b) => Number(b.fecha.startsWith(mes)) - Number(a.fecha.startsWith(mes)) || (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const temporada = plan.campanas.find((c) => c.id === "temporada");
  const sinSitio = [];
  for (const p of marcadas) {
    // La oferta del mes va primero a la temporada (si la hay y la pieza cae en sus fechas o es del mes).
    if (temporada && p.deOferta && (p.fecha.startsWith(mes) || (p.fecha >= temporada.calendario.inicio && p.fecha <= temporada.calendario.fin))) {
      if (poner("temporada", p, "pauta")) continue;
    }
    if (ids.has(p.pauta.etapa)) poner(p.pauta.etapa, p, "pauta");
    else if (p.fecha.startsWith(mes)) sinSitio.push(p);
  }
  if (sinSitio.length) {
    const etapas = [...new Set(sinSitio.map((p) => nombreDeEtapaDelPlan(p.pauta.etapa).toLowerCase()))];
    avisos.push({ codigo: "pauta-sin-campana", grave: false, texto: `${sinSitio.length === 1 ? "Una publicación del mes va" : `${sinSitio.length} publicaciones del mes van`} a pauta en ${lista(etapas)}, y esa campaña no está en este plan: ${sinSitio.length === 1 ? "no entra" : "no entran"} en ningún anuncio. Escógelas en otra campaña con «Cambiar» o añade la campaña en «¿Qué vas a hacer?».` });
  }

  let faltanTextosTotal = 0;
  const pool = Array.isArray(plan.angulos) ? plan.angulos : [];
  const campanas = plan.campanas.map((c) => {
    const lista = huecos.get(c.id);
    const anuncios = [];
    const vacios = [];
    const entradaDe = (x, i) => x?.entrada ?? sueltos.get(idDeHueco(c.id, i + 1)) ?? null;
    const angulosHuecos = lista.map((x, i) => anguloDelHueco(c, i, x, entradaDe(x, i), pool));
    lista.forEach((x, i) => {
      if (!x) { vacios.push(i); return; }
      const a = { ...anuncioDe(x, c, plan, i, { hoy, entrada: entradaDe(x, i), angulo: angulosHuecos[i] }), ...(c.personasHuecos?.[i] ? { persona: c.personasHuecos[i] } : {}) };
      if (faltanTextos(a)) faltanTextosTotal += 1;
      anuncios.push(a);
    });
    const cubiertos = new Set(anuncios.map((a) => a.pieza?.tipoArte).filter(Boolean));
    const porPeso = (xs) => [...xs].sort((a, b) => peso(a) - peso(b));
    const nivelesVacios = vacios.map((i) => c.nivelesAnuncios[i]).filter(Boolean);
    const conNivel = artesParaNiveles(c.artes, nivelesVacios);
    const artes = [...porPeso(conNivel.filter((a) => !cubiertos.has(a))), ...porPeso(conNivel.filter((a) => cubiertos.has(a)))];
    const etapaLote = c.etapa === "temporada" ? "conversion" : c.etapa;
    const angulosVacios = vacios.map((i) => angulosHuecos[i]).filter(Boolean);
    return {
      ...c, anuncios, angulosHuecos, faltanTextos: anuncios.filter(faltanTextos).length,
      faltan: vacios.length ? {
        n: vacios.length, etapa: etapaLote, nivel: nivelesVacios[0] ?? NIVEL_POR_ETAPA[etapaLote] ?? "",
        niveles: cuentaDeNiveles(nivelesVacios), artes, productoId: plan.foco?.id ?? plan.productos?.[0]?.id ?? "",
        ...(angulosVacios.length ? { angulos: [...new Map(angulosVacios.map((a) => [claveAngulo(a), a])).values()] } : {}),
      } : null,
    };
  });
  // Una pieza que se dejó por parecida y después entró en otra campaña no es un aviso.
  const avisadas = new Set();
  for (const x of parecidas) {
    if (usadas.has(claveDe(x.pieza)) || avisadas.has(claveDe(x.pieza))) continue;
    avisadas.add(claveDe(x.pieza));
    avisos.push({ codigo: "diversidad", grave: false, campana: x.campana.id,
      texto: `${x.campana.nombreEtapa}: «${x.pieza.titulo}» (${diaCorto(x.pieza.fecha)}) tiene el mismo tipo de arte y la misma composición que «${x.igual.titulo}» (${diaCorto(x.igual.fecha)}). Para Meta serían UN solo anuncio: se dejó una y la otra se pide nueva.` });
  }
  // Lo que se dejó fuera por vencido (y no entró en otra campaña que sí lo admitía).
  const fuera = [...vencidas.values()].filter((p) => !usadas.has(claveDe(p)));
  if (fuera.length) {
    const ej = fuera.slice(0, 2).map((p) => `«${p.titulo}» (${String(p.vence.motivo).replace(/\.$/, "").toLowerCase()})`).join(" y ");
    avisos.push({ codigo: "vencidas", grave: false, texto: `${fuera.length === 1 ? "Una publicación no se propone" : `${fuera.length} publicaciones no se proponen`} como anuncio porque ${fuera.length === 1 ? "habla" : "hablan"} de algo que ya pasó: ${ej}${fuera.length > 2 ? ` y ${fuera.length - 2} más` : ""}. Si alguna sigue valiendo, escógela con «Cambiar».` });
  }
  const faltan = campanas.reduce((s, c) => s + (c.faltan?.n ?? 0), 0);
  if (faltan) avisos.push({ codigo: "faltan-piezas", grave: false, texto: `Faltan ${faltan} ${faltan === 1 ? "pieza" : "piezas"} para completar los anuncios: «Producir los anuncios que faltan» las pide al lote ya marcadas «Va a pauta», o escoge una publicación con «Cambiar».` });
  if (faltanTextosTotal) avisos.push({ codigo: "faltan-textos", grave: false, texto: `${faltanTextosTotal === 1 ? "Un anuncio no tiene" : `${faltanTextosTotal} anuncios no tienen`} sus textos (título y descripción, o el texto principal): «Escribir los que faltan» en su campaña.` });
  const conclusiones = [...(aprendido?.mejores ?? []).map((x) => ({ ...x, lado: "barato" })), ...(aprendido?.peores ?? []).map((x) => ({ ...x, lado: "caro" }))];
  if (conclusiones.length) {
    const articulo = (x) => (x.rasgo === "composicion" || x.rasgo === "etapa" ? "la" : "el");
    const dicho = (x) => `${articulo(x)} ${x.nombreRasgo} «${x.nombre}» (${x.costo == null ? "sin resultados" : dinero(x.costo, plan.moneda)})`;
    const baratos = conclusiones.filter((x) => x.lado === "barato").map(dicho);
    const caros = conclusiones.filter((x) => x.lado === "caro").map(dicho);
    avisos.push({ codigo: "aprendido", grave: false, texto: `Lo que ya se probó en sus anuncios (${aprendido.muestra} piezas con gasto, 30 días): ${[
      baratos.length ? `sale más barato ${baratos.join(", ")}` : "", caros.length ? `sale más caro ${caros.join(", ")}` : "",
    ].filter(Boolean).join("; ")}. Lo que falta pide primero lo más barato; deja una pieza de cada cuatro para probar algo distinto.` });
  }
  return { ...plan, campanas, avisos, aprendido: conclusiones.length ? { mejores: aprendido.mejores ?? [], peores: aprendido.peores ?? [], muestra: aprendido.muestra ?? 0 } : null };
}
/** Los avisos que rehace `conPiezas` (rehacer el plan no los repite). */
const CODIGOS_DE_PIEZAS = new Set(["diversidad", "faltan-piezas", "aprendido", "escogida-perdida", "escogida-vencida", "vencidas", "faltan-textos", "pauta-sin-campana"]);

/** El anuncio de un hueco: en qué hueco y en qué nivel, la pieza (o «anuncio nuevo»), cómo se monta, su nombre y sus textos. */
function anuncioDe(x, c, plan, i, { hoy = "", entrada = null, angulo = null } = {}) {
  const n = i + 1;
  const slot = idDeHueco(c.id, n);
  const nivelHueco = c.nivelesAnuncios?.[i] ?? NIVEL_POR_ETAPA[c.etapa] ?? "";
  const textosGuardados = entrada?.textos ?? null;
  const base = { n, slot, origen: x.origen, sugerido: x.origen !== "elegido" && x.origen !== "nuevo", angulo, ...(entrada?.editado ? { editado: true } : {}), ...(entrada?.ia ? { ia: true } : {}), ...(c.reservas?.[i] ? { reserva: true } : {}) };
  // El nombre del anuncio, UNA regla: el ángulo de venta que prueba si lo tiene; si no, el título de su pieza (cortado en
  // una palabra); un anuncio nuevo sin ángulo, el nivel. Antes unos iban por el tipo de arte y otros por el título.
  const plantilla = plan.nomenclaturaAnuncio || limpiarManual({}).nomenclatura.anuncio;
  if (x.nuevo) {
    const nombre = nombreConPlantilla(plantilla, { numero: String(n), formato: "Pieza", angulo: angulo ? enPalabra(angulo.nombre, 40) : nombreNivelCorto(nivelHueco) || "Nuevo", etapa: c.nombreEtapa });
    return { ...base, nombre, nivel: nivelHueco, como: "subir", puedePublicacion: false, pieza: null, nuevo: true, textos: textosGuardados, textosDe: textosGuardados ? "plan" : "", caption: "", problemas: [] };
  }
  const p = x.pieza;
  const enlace = p.enlaces.instagram || p.enlaces.facebook || "";
  const futura = !p.publicada && p.fecha && hoy && p.fecha >= hoy;
  const puedePublicacion = Boolean((p.publicada && enlace) || futura);
  const porDefecto = p.publicada && enlace && p.sirve && (p.pauta?.como ?? "") !== "anuncio" ? "publicacion" : "subir";
  const como = entrada?.como === "publicacion" && puedePublicacion ? "publicacion" : entrada?.como === "subir" ? "subir" : porDefecto;
  const formato = p.formato === "carrusel" ? "Carrusel" : p.formato === "reel" ? "Reel" : p.formato === "historia" ? "Historia" : "Pieza";
  const nombre = nombreConPlantilla(plantilla, { numero: String(n), formato, angulo: angulo ? enPalabra(angulo.nombre, 40) : enPalabra(p.titulo, 30), etapa: c.nombreEtapa });
  const etapaPost = c.etapa === "temporada" ? "conversion" : c.etapa;
  const nivelPieza = p.pauta?.nivel || p.nivel;
  const nivel = (NIVELES_DE_ETAPA[c.etapa] ?? []).includes(nivelPieza) ? nivelPieza : nivelHueco;
  // Con la publicación ya subida, el texto principal ES su caption: se enseña y se revisa como anuncio.
  const problemas = como === "publicacion"
    ? problemasDePauta({ ...(p.post ?? {}), pauta: { etapa: etapaPost } }, { destino: plan.destino }).filter((q) => !["textos", "parecida"].includes(q.codigo)).map((q) => ({ codigo: q.codigo, texto: q.texto }))
    : [];
  const textos = textosGuardados ?? p.textos ?? null;
  return {
    ...base, nombre, nivel, como, puedePublicacion,
    textos, textosDe: textosGuardados ? "plan" : p.textos ? "publicacion" : "",
    caption: como === "publicacion" ? p.caption : "",
    problemas,
    ...(x.funciono ? { funciono: { costo: x.funciono.costo, resultados: x.funciono.resultados, nombreResultado: x.funciono.nombreResultado, activo: x.funciono.activo } } : {}),
    pieza: {
      calendarId: p.calendarId, postId: p.postId, fecha: p.fecha, titulo: p.titulo, formato: p.formato, tipoArte: p.tipoArte, composicion: p.composicion,
      nivel: p.nivel, rinde: p.rinde, enlaces: p.enlaces, medios: p.medios.slice(0, 10), textos: p.textos, publicada: p.publicada,
      boton: textos?.boton ?? botonPorDefecto(plan.destino), motivo: p.motivo, productoId: p.productoId,
      ...(futura ? { sale: p.fecha } : {}),
    },
  };
}
const nombreNivelCorto = (nivel) => ({ inconsciente: "Inconsciente", problema: "Problema", solucion: "Solución", producto: "Producto", decision: "Decisión" }[nivel] ?? "");

/**
 * El ángulo de venta de un hueco: el que escogió una persona (`entrada.angulo`; `false` = «sin ángulo») o el sugerido de
 * la campaña (`c.angulosHuecos[i]`). El sugerido se cambia por uno del producto de su pieza si la pieza es de otro
 * producto con ángulos (el ángulo de la mesa no sirve para el anuncio del sofá). → { productoId, id, nombre, publico?,
 * sugerido? } o null. Pura.
 */
function anguloDelHueco(c, i, x, entrada, pool) {
  if (entrada?.angulo === false) return null;
  if (entrada?.angulo) {
    const del = pool.find((a) => claveAngulo(a) === claveAngulo(entrada.angulo));
    return del ? refAngulo(del) : { ...entrada.angulo };
  }
  const sug = c.angulosHuecos?.[i] ?? null;
  const prod = x?.pieza?.productoId;
  if (sug && prod && sug.productoId !== prod) {
    const quiere = PUBLICO_DE_ETAPA[c.etapa] ?? "";
    const usados = new Set((c.angulosHuecos ?? []).map(claveAngulo));
    const delProducto = pool.filter((a) => a.productoId === prod && (!a.publico || a.publico === quiere));
    const otro = delProducto.find((a) => !usados.has(claveAngulo(a))) ?? delProducto[0];
    if (otro) return refAngulo(otro, { sugerido: true });
  }
  return sug ? { ...sug, sugerido: true } : null;
}

/** ¿Habla de precio u oferta? (un precio, un descuento, un 2x1, «gratis», una promoción, un código). */
const HABLA_DE_PRECIO = /(?:[$€]\s?\d|\d\s?(?:usd|dolares|%)|\b\d+\s?x\s?\d+\b|\bdescuento|\boferta|\bpromo|\bgratis\b|\bprecio|\bcupon|\bcodigo\b|\bultimas? (?:unidades|horas|dias)|\bsolo hoy\b|\bhasta el \d)/;

/**
 * Cuánto ENCAJA una pieza en la campaña de una etapa (más es mejor; 0 o menos, no va): lo que habla de precio u oferta,
 * a conversión (y a la temporada si es de su oferta); su tipo de arte, a las campañas que lo piden; su nivel de
 * consciencia, a la etapa de ese nivel (un nivel frío fuera de presentación resta). Sin nada que diga otra cosa,
 * presentación: lo que mejor funcionó es lo primero que ve quien no conoce la marca. Pura.
 */
export function encajeEnEtapa(p, c, { temporada = false } = {}) {
  const etapa = c?.etapa ?? "";
  let s = { presentacion: 6, evaluacion: 2, conversion: 0, ascension: -2, temporada: -5 }[etapa] ?? 0;
  const precio = p.deOferta || p.tipoArte === "promocion" || HABLA_DE_PRECIO.test(sinTildes([p.titulo, p.caption, p.post?.idea, p.post?.textoPieza].filter(Boolean).join(" ")));
  if (precio) s += ({ conversion: 40, ascension: 15, temporada: temporada ? 45 : -10, evaluacion: 5, presentacion: -40 })[etapa] ?? 0;
  else if (etapa === "temporada") s -= 20;
  const i = (c?.artes ?? []).indexOf(p.tipoArte);
  if (i >= 0) s += 20 - i;
  else if (p.tipoArte && tipoArteDe(p.tipoArte)?.etapas?.includes(etapa === "temporada" ? "conversion" : etapa)) s += 3;
  if (p.nivel) {
    if ((NIVELES_DE_ETAPA[etapa] ?? []).includes(p.nivel)) s += 25;
    else if (esNivelFrio(p.nivel) && etapa !== "presentacion") s -= 20;
  }
  return s;
}

/** El anuncio de un hueco de una campaña del plan (o null si está por producir). Pura. */
export const anuncioEn = (c, n) => c?.anuncios?.find((a) => a.n === n) ?? null;

// ------------------------------------------------------------
// La guía de montaje (C.3)
// ------------------------------------------------------------

const dinero = (n, moneda = "USD") => (n === null || n === undefined ? "—" : `${moneda === "USD" ? "$" : `${moneda} `}${Number(n).toFixed(2).replace(/\.00$/, "")}`);
/** «Desde el 1 nov · sin fecha de fin» o «Del 20 al 30 nov». Pura. */
export function textoCalendario(c) {
  const { inicio, fin } = c.calendario ?? {};
  if (fin) return `Del ${diaCorto(inicio)} al ${diaCorto(fin)} (termina con la fecha)`;
  return inicio ? `Desde el ${diaCorto(inicio)} · sin fecha de fin` : "Sin fecha de fin";
}
const textoPublico = (x) => [
  x.publico.texto,
  x.lugar ? `Lugar: ${x.lugar}.` : x.lugar === "" ? FALTA_LUGAR : "",
  x.edad ? `Edad: ${edadDicha(x.edad)}.` : "",
  NOMBRE_GENERO[x.genero] ? `Género: ${NOMBRE_GENERO[x.genero].toLowerCase()}.` : "",
  x.tipo === "intereses" && x.intereses ? (x.intereses.length ? `Intereses para buscar: ${textoIntereses(x.intereses)}.` : "Faltan los intereses (salen del estudio de mercado aprobado).") : "",
  x.publico.nombres.length ? `Públicos: ${x.publico.nombres.join(", ")}.` : "",
].filter(Boolean).join(" ");
/** La edad de un conjunto para la guía: la del perfil o del público del producto, o abierta. Pura. */
export const textoEdadConjunto = (x) => (x?.edad ? `${edadDicha(x.edad)} (la del público del estudio de mercado)` : "Abierta: de 18 a 65 o más (no se recorta)");
/** El género de un conjunto para la guía: el que dice el público del estudio, o todos. Pura. */
export const textoGeneroConjunto = (x) => (NOMBRE_GENERO[x?.genero] ? `${NOMBRE_GENERO[x.genero]} (lo dice el público del estudio de mercado)` : x?.tipo === "intereses" ? "Todos (el estudio no dice un género)" : "Todos (no se recorta)");
/** El lugar de un conjunto para la guía: el escrito en «Lo esencial», el país de la empresa, o que falta y dónde escribirlo. Pura. */
export const textoLugarConjunto = (x, plan = null) => (x?.lugar
  ? `${x.lugar}${plan?.lugar?.de === "pais" ? " (el país de la empresa; si vende sólo en una ciudad, escríbela en Marca → Lo esencial)" : plan?.lugar?.de === "esencial" ? " (lo escrito en «Lo esencial» de la marca)" : ""}`
  : FALTA_LUGAR);
/** Los intereses de un conjunto para la guía: las palabras del estudio para buscarlos, o que faltan. Pura. */
export const textoInteresesConjunto = (x) => (x?.intereses?.length
  ? `${textoIntereses(x.intereses)}. Son palabras del estudio de mercado para buscarlas en «Segmentación detallada»: Meta no tiene un interés para todas; escoge los que aparezcan.`
  : FALTAN_INTERESES);
/** «Ángulo «Sin plancha» (Sofá cama)»: el ángulo de venta de un anuncio en una línea. Pura. */
export const textoAngulo = (a) => (a?.nombre ? `«${a.nombre}»${a.producto ? ` (${a.producto})` : ""}` : "");
const textoExcluye = (x) => (x.excluye.nombres.length ? `${x.excluye.nombres.join(", ")}.${x.excluye.nota ? ` ${x.excluye.nota}` : ""}` : x.excluye.nota || "Ninguna.");

/** Cómo se monta una pieza, en una línea (también para el Excel). Pura. */
export function textoDeLaPieza(a) {
  if (a?.nuevo) return "Anuncio nuevo: subir una pieza propia (no sale de una publicación del calendario)";
  if (!a?.pieza) return "";
  const p = a.pieza;
  const enlace = p.enlaces?.instagram || p.enlaces?.facebook || "";
  const base = `«${p.titulo}»${p.fecha ? ` (${diaCorto(p.fecha)})` : ""}${p.rinde ? ` · rindió ${String(p.rinde).replace(".", ",")}×` : ""}`;
  if (a.como === "publicacion") return enlace ? `${base} · usar la publicación: ${enlace}` : `${base} · usar la publicación cuando salga${p.sale ? ` (el ${diaCorto(p.sale)})` : ""}`;
  return `${base} · subir la pieza${p.sale ? ` (sale el ${diaCorto(p.sale)}; desde entonces se puede usar la publicación)` : ""}`;
}

/** De dónde salió la sugerencia de un anuncio, en palabras simples. Pura. */
export function origenDelAnuncio(a, moneda = "USD") {
  if (!a) return "";
  if (a.origen === "elegido") return "La escogiste tú";
  if (a.origen === "nuevo") return "Anuncio nuevo (sin publicación)";
  if (a.origen === "funciono") {
    const f = a.funciono;
    return `Ya funcionó como anuncio${f?.costo ? `: ${dinero(f.costo, moneda)} por ${singular(f.nombreResultado)} en 30 días` : ""}`;
  }
  if (a.origen === "publicada") return "Lo publicado que mejor funcionó";
  return "Marcada «Va a pauta»";
}
const singular = (nombre) => ({ conversaciones: "conversación", compras: "compra", "clientes potenciales": "cliente potencial", clics: "clic", resultados: "resultado" }[String(nombre ?? "").toLowerCase()] ?? "resultado");

/** Los campos de los textos de un anuncio para la guía (cada uno con su «Copiar»). */
function camposDeTextos(a, destino) {
  const campos = [];
  const t = a.textos;
  if (a.como === "publicacion") {
    campos.push({ etiqueta: "Texto principal", valor: a.caption ? `El de la publicación (no se cambia): ${a.caption}` : "El de la publicación (no se cambia)." });
  } else if (t?.textos?.length) {
    t.textos.forEach((x, k) => campos.push({ etiqueta: `Texto principal ${k + 1}`, valor: x, copiar: true }));
  } else {
    campos.push({ etiqueta: "Texto principal", valor: "Falta: «Escribir los textos» en el plan." });
  }
  if (t?.titulos?.length) t.titulos.forEach((x, k) => campos.push({ etiqueta: t.titulos.length > 1 ? `Título ${k + 1}` : "Título", valor: x, copiar: true }));
  else campos.push({ etiqueta: "Título", valor: "Falta: «Escribir los textos» en el plan." });
  if (t?.descripcion) campos.push({ etiqueta: "Descripción", valor: t.descripcion, copiar: true });
  else campos.push({ etiqueta: "Descripción", valor: "Falta: «Escribir los textos» en el plan." });
  campos.push({ etiqueta: "Botón", valor: nombreDeBoton(t?.boton) || nombreDeBoton(botonPorDefecto(destino)) });
  return campos;
}

/**
 * Los pasos para montar el plan en el Ads Manager, en su orden: lo de antes de empezar (los públicos personalizados,
 * el píxel en una web, las etiquetas de WhatsApp Business); y por campaña, la campaña, el primer conjunto, sus anuncios
 * con sus textos y los demás conjuntos (se duplica el primero y se cambia el público). Cada paso: { id, nivel, titulo,
 * campos: [{ etiqueta, valor, copiar }], nota?, ayuda? }. El `id` es estable (lo usa el progreso guardado):
 * «publico:<id>», «antes:pixel», «antes:etiquetas», «antes:permiso» (el permiso de WhatsApp Business), «<campaña>:campana», «<campaña>:<conjunto>», «<campaña>:a<n>». Pura.
 */
export function guiaDeMontaje(plan) {
  if (!plan) return [];
  const pasos = [];
  const moneda = plan.moneda;
  const web = plan.destino === "web";
  if (web) {
    pasos.push({ id: "antes:pixel", nivel: "antes", grupo: "publicos", titulo: "Comprobar el píxel de Meta y la API de conversiones en la web",
      campos: [
        { etiqueta: "Qué es", valor: "El píxel es un código de Meta en la web que le cuenta quién la visitó, quién agregó al carrito y quién compró. Sin él Meta no sabe a quién mostrar los anuncios ni puede crear los públicos de la web." },
        { etiqueta: "Dónde", valor: "Administrador de eventos → el conjunto de datos de la web → «Probar eventos»: abre la web y mira que lleguen la visita y la compra (o el formulario enviado)." },
        { etiqueta: "Evento que se optimiza", valor: plan.objetivo === "clientes" ? "Cliente potencial (el formulario enviado)" : "Compra" },
      ] });
  } else {
    pasos.push({ id: "antes:etiquetas", nivel: "antes", grupo: "publicos", titulo: "Usar las etiquetas de WhatsApp Business",
      campos: [
        { etiqueta: "Qué es", valor: "Las etiquetas de WhatsApp Business son para Meta lo que el píxel es para una web: le dicen qué pasó en cada conversación." },
        { etiqueta: "Cuáles", valor: `${ETIQUETAS_BASE.map((t) => t.nombre).join(" · ")} (en la app de WhatsApp Business: Herramientas para la empresa → Etiquetas). Son las mismas del kit de WhatsApp del cliente.` },
        { etiqueta: "Cuándo", valor: "Cada vez que avanza una conversación que vino de un anuncio: así Meta aprende quién compra." },
      ] });
    // Sin este permiso, las etiquetas se quedan en el teléfono: Meta no se entera de quién compró.
    pasos.push({ id: "antes:permiso", nivel: "antes", grupo: "publicos", titulo: "Encender en WhatsApp Business el permiso de compartir con Meta los datos de los anuncios",
      campos: [
        { etiqueta: "Qué es", valor: "Un permiso de la app de WhatsApp Business: deja que lo que pasa en las conversaciones que llegaron por un anuncio (las etiquetas que pones) le llegue a Meta." },
        { etiqueta: "Por qué", valor: "Sin él, las etiquetas no llegan a Meta: los anuncios siguen corriendo, pero Meta no aprende qué conversaciones acaban en venta." },
        { etiqueta: "Dónde", valor: "En la app de WhatsApp Business, en los ajustes de la empresa: busca la parte de los anuncios de Meta (Facebook e Instagram) y enciende que se compartan con Meta los datos de las conversaciones. El nombre exacto cambia con la versión de la app." },
      ],
      nota: "Se hace una vez, en el teléfono que atiende el WhatsApp de la marca." });
  }
  for (const p of plan.publicos) {
    pasos.push({ id: `publico:${p.id}`, nivel: "publico", grupo: "publicos", titulo: `Crear el público «${p.nombre}»`,
      campos: [{ etiqueta: "Nombre", valor: p.nombre, copiar: true }, { etiqueta: "Quién entra", valor: p.que }, { etiqueta: "Cómo", valor: p.como }] });
  }
  for (const c of plan.campanas) {
    const enCampana = c.presupuesto.en === "campana";
    pasos.push({
      id: `${c.id}:campana`, nivel: "campana", grupo: c.id, titulo: `Crear la campaña de ${c.nombreEtapa.toLowerCase()}`,
      campos: [
        { etiqueta: "Nombre", valor: c.nombre, copiar: true },
        { etiqueta: "Objetivo", valor: c.nombreObjetivo },
        { etiqueta: "Prueba A/B", valor: "Desactivada" },
        { etiqueta: "Presupuesto de la campaña Advantage+", valor: enCampana ? `Activado: ${dinero(c.presupuesto.diario, moneda)} al día` : "Desactivado (el presupuesto va en cada conjunto)", copiar: enCampana },
        { etiqueta: "Presupuesto del mes", valor: dinero(c.presupuesto.mensual, moneda) },
      ],
      nota: c.para,
    });
    const conjuntoCampos = (x) => [
      { etiqueta: "Nombre", valor: x.nombre, copiar: true },
      ...(enCampana ? [] : [{ etiqueta: "Presupuesto diario", valor: dinero(x.presupuestoDiario, moneda), copiar: true }]),
      ...(c.appMensajes ? [{ etiqueta: "App de mensajes", valor: c.appMensajes }] : []),
      ...(web ? [{ etiqueta: "Conjunto de datos (píxel)", valor: `El de la web · evento: ${plan.objetivo === "clientes" ? "Cliente potencial" : "Compra"}` }] : []),
      { etiqueta: "Objetivo de rendimiento", valor: c.rendimiento },
      { etiqueta: "Puja", valor: "Automática (control de puja en blanco)" },
      { etiqueta: "Calendario", valor: textoCalendario(c) },
      { etiqueta: "Lugar", valor: textoLugarConjunto(x, plan), copiar: Boolean(x.lugar) },
      { etiqueta: "Edad", valor: textoEdadConjunto(x) },
      { etiqueta: "Género", valor: textoGeneroConjunto(x) },
      { etiqueta: "Público", valor: x.publico.nombres.length ? `${x.publico.texto} Públicos: ${x.publico.nombres.join(", ")}.` : x.publico.texto },
      ...(x.tipo === "intereses" ? [{ etiqueta: "Intereses para buscar", valor: textoInteresesConjunto(x), copiar: Boolean(x.intereses?.length) }] : []),
      ...(x.tipo === "intereses" ? [{ etiqueta: "Segmentación detallada Advantage", valor: "Desactivada si Meta deja (así se prueban esos intereses tal cual); en algunos objetivos va siempre activada." }] : []),
      { etiqueta: "Excluir", valor: textoExcluye(x) },
      { etiqueta: "Público Advantage+", valor: x.publico.advantage ? "Activado" : "Desactivado" },
      { etiqueta: "Ubicaciones", valor: c.ubicaciones },
      { etiqueta: "Llegar a más personas con más probabilidad de clic", valor: "Desactivado" },
    ];
    const [primero, ...resto] = c.conjuntos;
    if (primero) pasos.push({ id: `${c.id}:${primero.id}`, nivel: "conjunto", grupo: c.id, titulo: `Crear el conjunto 1 · ${primero.nombreCorto}`, campos: conjuntoCampos(primero), nota: primero.nota ?? "" });
    for (let i = 0; i < huecosDeCampana(c); i++) {
      const a = anuncioEn(c, i + 1);
      const campos = [{ etiqueta: "Nombre", valor: a?.nombre ?? `${i + 1} · (por producir)`, copiar: Boolean(a) }];
      if (!a) {
        const nivel = c.nivelesAnuncios?.[i] ?? c.faltan?.nivel ?? "";
        campos.push({ etiqueta: "Pieza", valor: `Falta: producirla o escoger una publicación en el plan (${c.faltan?.artes?.slice(0, 3).map((x) => tipoArteDe(x)?.nombre).filter(Boolean).join(" o ") || "un tipo de arte distinto"}, nivel ${nombreDeNivel(nivel).toLowerCase() || "de su etapa"}).` });
      } else if (a.como === "publicacion") {
        const enlace = a.pieza.enlaces.instagram || a.pieza.enlaces.facebook || "";
        campos.push({ etiqueta: "Configuración del anuncio", valor: "Usar una publicación existente" });
        campos.push(enlace
          ? { etiqueta: "Publicación", valor: enlace, copiar: true, enlace: true }
          : { etiqueta: "Publicación", valor: `«${a.pieza.titulo}»: todavía no sale${a.pieza.sale ? ` (sale el ${diaCorto(a.pieza.sale)})` : ""}. Móntalo cuando salga.` });
        campos.push(...camposDeTextos(a, plan.destino));
      } else {
        campos.push({ etiqueta: "Configuración del anuncio", valor: "Crear anuncio (subir la pieza)" });
        campos.push({ etiqueta: "Pieza", valor: textoDeLaPieza(a) });
        campos.push(...camposDeTextos(a, plan.destino));
      }
      const deIdea = c.porIdea ? c.conjuntos.find((x) => x.idea === ideaDelHueco(c, i)) : null;
      if (deIdea) campos.splice(1, 0, { etiqueta: "Conjunto", valor: `Sólo en «${deIdea.nombre}»` });
      const persona = c.personasHuecos?.[i];
      if (persona) campos.splice(1, 0, { etiqueta: "A quién le habla", valor: persona.quien ? `${persona.nombre}: ${persona.quien}` : persona.nombre });
      if (a?.angulo) campos.splice(1, 0, { etiqueta: "Ángulo de venta que prueba", valor: textoAngulo(conProducto(a.angulo, plan)) });
      if (a) campos.push({ etiqueta: "Multianunciante", valor: "Activado" });
      // «Para crecer»: la mitad se sube apagada, de reserva.
      if (c.encendidos < c.anunciosPorConjunto) {
        campos.push({ etiqueta: "Al subirlo", valor: c.reservas?.[i]
          ? "Apagado: es de RESERVA. Se enciende cuando uno de los encendidos se canse (sube su costo o su frecuencia) o se apague."
          : "Encendido: es de los que corren desde el primer día." });
      }
      pasos.push({
        id: `${c.id}:a${i + 1}`, nivel: "anuncio", grupo: c.id,
        titulo: `Anuncio ${i + 1}${a?.nuevo ? " · anuncio nuevo" : a ? ` · ${a.pieza.titulo}` : " · por producir"}${c.reservas?.[i] ? " · de reserva (apagado)" : ""}`, campos, pieza: a?.pieza ?? null,
        nota: a ? "Revisa cómo sale en historias y reels, y las mejoras automáticas de la pieza: activa sólo las que convengan." : "",
      });
    }
    resto.forEach((x) => pasos.push({ id: `${c.id}:${x.id}`, nivel: "conjunto", grupo: c.id, titulo: c.porIdea ? `Crear el conjunto · ${x.nombreCorto}` : `Duplicar el conjunto 1 · ${x.nombreCorto}`,
      campos: conjuntoCampos(x), nota: c.porIdea ? `Duplica el conjunto 1 SIN sus anuncios y cambia el nombre: aquí van sólo los de su idea.${x.nota ? ` ${x.nota}` : ""}` : `Duplica el conjunto 1 con sus anuncios y cambia el nombre, el público${enCampana ? "" : " y el presupuesto"}.${x.nota ? ` ${x.nota}` : ""}` }));
  }
  return pasos;
}

/** El progreso guardado, limpio: { id → { por, at } } sólo con ids de pasos que existen. Pura. */
export function limpiarProgreso(progreso, guia = null) {
  const validos = guia ? new Set(guia.map((p) => p.id)) : null;
  const salida = {};
  for (const [id, v] of Object.entries(esObjeto(progreso) ? progreso : {})) {
    if (!/^[\w:-]{3,60}$/.test(id) || (validos && !validos.has(id)) || !v) continue;
    salida[id] = { por: corto(v.por, 80), at: /^\d{4}-\d{2}-\d{2}T/.test(String(v.at ?? "")) ? String(v.at).slice(0, 30) : "" };
  }
  return salida;
}

/** Cuántos pasos están hechos: { hechos, total }. Pura. */
export const avanceDeGuia = (guia, progreso) => ({ hechos: guia.filter((p) => progreso?.[p.id]).length, total: guia.length });

// ------------------------------------------------------------
// El Excel de estrategia de la agencia (5 hojas y la de los textos)
// ------------------------------------------------------------

/** El nombre de cada hoja, como el Excel de la agencia (la quinta, la de temporada). */
export const HOJAS_EXCEL = Object.freeze({ presentacion: "Presentación", evaluacion: "Evaluación", conversion: "Conversión", ascension: "Ascensión", temporada: "Campaña Especial (temporada)" });
/** La hoja de los textos de los anuncios (la sexta). */
export const HOJA_TEXTOS = "Textos de los anuncios";
/** Las columnas de anuncios de cada hoja del Excel de la agencia cuando la campaña no va (la hoja se deja con su forma). */
const ANUNCIOS_DE_LA_HOJA = Object.freeze({ presentacion: 5, evaluacion: 4, conversion: 3, ascension: 4, temporada: 4 });

const col = (i) => {
  let n = i + 1;
  let s = "";
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
};

/** Una celda de anuncio del Excel: el nombre, la pieza y cómo se monta (los textos van en su hoja). */
function celdaDeAnuncio(c, n) {
  const a = anuncioEn(c, n);
  const ang = c.angulosHuecos?.[n - 1];
  const lineaAngulo = ang ? `\nÁngulo: «${ang.nombre}»` : "";
  const lineaReserva = c.reservas?.[n - 1] ? "\nDe reserva: se sube apagado" : "";
  if (!a) return `Falta: producirla o escoger una publicación${lineaAngulo}${lineaReserva}`;
  return `${a.nombre}\n${textoDeLaPieza(a)}${lineaAngulo}${lineaReserva}${faltanTextos(a) ? "\n(faltan sus textos)" : "\n(textos en la hoja «Textos de los anuncios»)"}`;
}

/** El ángulo con el nombre de su producto (el del plan). Pura. */
const conProducto = (a, plan) => (a ? { ...a, producto: a.producto || (plan?.angulos ?? []).find((x) => claveAngulo(x) === claveAngulo(a))?.producto || "" } : a);

/**
 * Las hojas del Excel de estrategia de la agencia, hoja por hoja como la suya (`estrategia.txt`): arriba el
 * presupuesto mensual; luego «Campaña / Conjunto de anuncios / Anuncios», las columnas y una fila por conjunto, con lo
 * que es de la campaña (y los anuncios, los mismos en todos los conjuntos) en celdas combinadas. Con un conjunto por idea,
 * cada fila lleva sólo los anuncios de la suya.
 *   · Presentación: A Objetivo, B «Presupuesto de la campaña Advantage+» (No), C App de mensajes, D Objetivo de
 *     rendimiento, E Presupuesto Diario (el de cada conjunto), F Calendario, G Público, H Exclusiones, I Ubicaciones.
 *   · Las demás: A Objetivo, B «Presupuesto de la campaña Advantage+» (Sí/No), C Presupuesto diario (el de la campaña),
 *     D App de mensajes, E Objetivo de rendimiento, F Calendario, G Público, H Exclusiones, I Ubicaciones.
 * Debajo, los nombres para el Ads Manager. Una campaña que el plan no trae sale con su hoja y el motivo. Y una sexta hoja,
 * «Textos de los anuncios»: campaña, conjuntos, anuncio, publicación, cómo se monta, texto principal, títulos,
 * descripción y botón. → [{ nombre, filas: [[celda]], combinadas: ["A3:B3"], anchos: [n], cabeceras }]. Pura.
 */
export function hojasDelPlan(plan) {
  const hojas = Object.entries(HOJAS_EXCEL).map(([id, nombre]) => {
    const c = plan?.campanas.find((x) => x.id === id) ?? null;
    const anuncios = c ? huecosDeCampana(c) : ANUNCIOS_DE_LA_HOJA[id];
    const presentacion = id === "presentacion";
    const cabecera = presentacion
      ? ["Objetivo", "Presupuesto de la campaña Advantage+", "App de Mensajes", "Objetivo de rendimiento", "Presupuesto Diario", "Calendario", "Público", "Exclusiones", "Ubicaciones"]
      : ["Objetivo", "Presupuesto de la campaña Advantage+", "Presupuesto diario", "App de Mensajes", "Objetivo de rendimiento", "Calendario", "Público", "Exclusiones", "Ubicaciones"];
    const ancho = cabecera.length + anuncios;
    const filaGrupo = Array(ancho).fill("");
    const finCampana = presentacion ? 1 : 2;
    filaGrupo[0] = "Campaña";
    filaGrupo[finCampana + 1] = "Conjunto de Anuncios";
    filaGrupo[cabecera.length] = "Anuncios";
    const filas = [
      [`Presupuesto Mensual (${plan?.moneda ?? "USD"}):`, c?.presupuesto.mensual ?? ""],
      [],
      filaGrupo,
      [...cabecera, ...Array.from({ length: anuncios }, (_, i) => `Anuncio ${i + 1}`)],
    ];
    const combinadas = [`A3:${col(finCampana)}3`, `${col(finCampana + 1)}3:${col(cabecera.length - 1)}3`, `${col(cabecera.length)}3:${col(ancho - 1)}3`];
    if (!c) {
      filas.push([id === "temporada" ? "Este mes no trae oferta ni fecha comercial (o se quitó del plan)."
        : plan?.que?.campanas?.length ? "No va este mes: no se escogió en «¿Qué vas a hacer?»." : "No va este mes: la cuenta es nueva (presentación y evaluación primero)."]);
    } else {
      const enCampana = c.presupuesto.en === "campana";
      const piezas = Array.from({ length: anuncios }, (_, i) => celdaDeAnuncio(c, i + 1));
      const app = c.appMensajes || "No aplica (lleva a la web)";
      const advantage = enCampana ? "Sí" : "No";
      const primera = filas.length + 1;
      c.conjuntos.forEach((x, k) => {
        const resto = [textoCalendario(c), textoPublico(x), textoExcluye(x), c.ubicaciones];
        const fila = presentacion
          ? [k === 0 ? c.nombreObjetivo : "", k === 0 ? advantage : "", k === 0 ? app : "", c.rendimiento, x.presupuestoDiario ?? "", ...resto]
          : [k === 0 ? c.nombreObjetivo : "", k === 0 ? advantage : "", k === 0 ? c.presupuesto.diario ?? "" : "", k === 0 ? app : "", c.rendimiento, ...resto];
        filas.push([...fila, ...(c.porIdea ? piezas.map((p, i) => (ideaDelHueco(c, i) === x.idea ? p : "")) : k === 0 ? piezas : Array(anuncios).fill(""))]);
      });
      // Lo que es de la campaña (y los anuncios, los mismos en cada conjunto) va en celdas combinadas, como en su Excel.
      const ultima = primera + c.conjuntos.length - 1;
      if (ultima > primera) {
        const deCampana = presentacion ? [0, 1, 2, 5, 7, 8] : [0, 1, 2, 3, 5, 7, 8];
        for (const i of [...deCampana, ...(c.porIdea ? [] : Array.from({ length: anuncios }, (_, k) => cabecera.length + k))]) combinadas.push(`${col(i)}${primera}:${col(i)}${ultima}`);
      }
      filas.push([], ["Nombres para el Ads Manager"], ["Campaña", c.nombre]);
      c.conjuntos.forEach((x, k) => filas.push([`Conjunto ${k + 1}`, x.nombre]));
      c.anuncios.forEach((a) => filas.push([`Anuncio ${a.n}`, a.nombre]));
    }
    return {
      nombre,
      filas,
      combinadas,
      anchos: [...cabecera.map((h) => (["Público", "Exclusiones"].includes(h) ? 48 : h.length > 20 ? 26 : 18)), ...Array(anuncios).fill(40)],
      cabeceras: [3, 4],
    };
  });
  hojas.push(hojaDeTextos(plan));
  return hojas;
}

/** La hoja «Textos de los anuncios»: una fila por anuncio del plan con todo lo que se copia en el Ads Manager. Pura. */
export function hojaDeTextos(plan) {
  const cabecera = ["Campaña", "Conjuntos", "Anuncio", "Publicación", "Cómo se monta", "Nivel", "Ángulo de venta", "Texto principal", "Títulos", "Descripción", "Botón"];
  const filas = [[`Textos de los anuncios · ${plan?.cliente ?? ""} · ${plan?.nombreMes ?? ""}`], [], cabecera];
  for (const c of plan?.campanas ?? []) {
    for (const a of c.anuncios) {
      const t = a.textos;
      filas.push([
        c.nombre,
        c.conjuntos.filter((x) => !c.porIdea || x.idea === ideaDelHueco(c, a.n - 1)).map((x) => x.nombre).join("\n"),
        a.nombre,
        a.nuevo ? "Anuncio nuevo (sin publicación)" : `«${a.pieza.titulo}»${a.pieza.fecha ? ` (${diaCorto(a.pieza.fecha)})` : ""}${a.pieza.enlaces?.instagram || a.pieza.enlaces?.facebook ? `\n${a.pieza.enlaces.instagram || a.pieza.enlaces.facebook}` : ""}`,
        a.como === "publicacion" ? "Usar la publicación existente" : "Subir la pieza",
        nombreDeNivel(a.nivel),
        textoAngulo(conProducto(a.angulo, plan)) || "—",
        a.como === "publicacion" ? `(El de la publicación, no se cambia)\n${a.caption ?? ""}`.trim() : (t?.textos ?? []).map((x, i) => `${i + 1}) ${x}`).join("\n\n") || "Falta",
        (t?.titulos ?? []).join("\n") || "Falta",
        t?.descripcion || "Falta",
        nombreDeBoton(t?.boton) || nombreDeBoton(botonPorDefecto(plan.destino)),
      ]);
    }
  }
  if (filas.length === 3) filas.push(["Todavía no hay anuncios con su pieza: escógelos en el plan."]);
  return { nombre: HOJA_TEXTOS, filas, combinadas: [], anchos: [30, 30, 28, 34, 20, 16, 30, 60, 32, 24, 22], cabeceras: [3] };
}

// ------------------------------------------------------------
// En texto
// ------------------------------------------------------------

/**
 * El plan entero en texto: para copiarlo y lo que lee Claude (`plan_de_campanas`). Con `ids` (lo que lee Claude, nunca
 * lo que se copia) cada anuncio dice su HUECO («[hueco presentacion:a2]», el que nombran `ajustar_plan_campanas` y
 * `escribir_textos_anuncios`), el ID de su publicación, y cada ángulo su clave «producto:ángulo». Pura.
 */
export function planATextoCiclo(plan, { ids = false } = {}) {
  if (!plan) return "";
  const l = [];
  const moneda = plan.moneda;
  l.push(`PLAN DE CAMPAÑAS${plan.cliente ? ` · ${plan.cliente}` : ""} · ${plan.nombreMes}`);
  l.push(`${tipoNegocioDe(plan.tipo)?.nombre ?? "Productos"} · ${plan.destino === "web" ? "a la web" : "a WhatsApp"} · ${plan.cuenta === "nueva" ? "cuenta nueva" : plan.cuenta === "historial" ? "cuenta con historial" : "cuenta sin decir"} · objetivo: ${plan.nombreObjetivo}`);
  l.push(plan.inversion ? `Inversión del ciclo: ${dinero(plan.inversion, moneda)} (${plan.reparto.map((r) => `${r.nombre} ${String(r.pct).replace(".", ",")} %`).join(" · ")}${plan.repartoAMano ? ", repartido a mano" : ""})` : "Inversión del mes: sin números del negocio.");
  if (textoDelTotal(plan)) l.push(`Total del mes: ${textoDelTotal(plan)}.`);
  if (plan.productos?.length) l.push(`Productos: ${plan.productos.map((p) => `${p.nombre}${p.precio ? ` (${p.precio})` : ""}`).join(", ")}`);
  if (plan.que?.logro) l.push(`Lo que se quiere lograr: ${plan.que.logro}`);
  if (plan.angulos?.length) l.push(`Ángulos de venta que se prueban: ${plan.angulos.map((a) => `${textoAngulo(a)}${ids && claveAngulo(a) ? ` [${claveAngulo(a)}]` : ""}`).join(", ")}`);
  if (plan.avisos.length) l.push("", "AVISOS", ...plan.avisos.map((a) => `- ${a.grave ? "[!] " : ""}${a.texto}`));
  if (plan.publicos.length) l.push("", "PÚBLICOS PERSONALIZADOS A CREAR", ...plan.publicos.map((p) => `- ${p.nombre}: ${p.que}${plan.tamanos?.porId?.[p.id] ? ` En la cuenta: ${plan.tamanos.porId[p.id].dicho}.` : ""}`));
  if (plan.tamanos?.fallo) l.push(`(No se pudo leer el tamaño de los públicos: ${plan.tamanos.fallo})`);
  for (const c of plan.campanas) {
    l.push("", `${c.nombreEtapa.toUpperCase()} · ${c.nombre}`);
    if (c.para) l.push(c.para);
    l.push(`Objetivo: ${c.nombreObjetivo} · ${c.rendimiento}${c.appMensajes ? ` · app de mensajes: ${c.appMensajes}` : ""}`);
    l.push(`Presupuesto: ${dinero(c.presupuesto.mensual, moneda)} en el periodo · ${c.presupuesto.en === "campana" ? `en la campaña (Advantage+), ${dinero(c.presupuesto.diario, moneda)} al día` : `en cada conjunto, ${dinero(c.presupuesto.porConjunto, moneda)} al día`} · ${textoCalendario(c)}`);
    if (c.contenido) l.push(`Qué dicen sus anuncios: ${c.contenido}`);
    l.push(`Tipos de arte: ${c.artes.map((a) => tipoArteDe(a)?.nombre).filter(Boolean).join(", ") || "—"} · niveles: ${c.niveles.map(nombreDeNivel).filter(Boolean).join(", ")}`);
    c.conjuntos.forEach((x, k) => l.push(`  Conjunto ${k + 1} · ${x.nombre}${c.presupuesto.en === "conjunto" ? ` · ${dinero(x.presupuestoDiario, moneda)} al día` : ""}`, `    Público: ${textoPublico(x)}`, `    Excluir: ${textoExcluye(x)}`));
    l.push(`  Anuncios (${c.anunciosPorConjunto} por conjunto, ${c.porIdea ? "los de su idea en cada uno" : "los mismos en todos"}${c.encendidos < c.anunciosPorConjunto ? `; ${c.encendidos} encendidos y ${c.anunciosPorConjunto - c.encendidos} de reserva` : ""}):`);
    for (let i = 0; i < huecosDeCampana(c); i++) {
      const a = anuncioEn(c, i + 1);
      const ang = a?.angulo ?? c.angulosHuecos?.[i];
      const hueco = ids ? `[hueco ${idDeHueco(c.id, i + 1)}] ` : "";
      const publicacion = ids && a?.pieza?.postId ? ` · publicación ${a.pieza.postId}` : "";
      l.push(`    ${i + 1}. ${hueco}${a ? `${a.nombre} — ${textoDeLaPieza(a)}${publicacion} · nivel ${nombreDeNivel(a.nivel).toLowerCase()}` : "por producir"}${ang ? ` · ángulo ${textoAngulo(conProducto(ang, plan))}` : ""}${c.personasHuecos?.[i] ? ` · para ${c.personasHuecos[i].nombre}` : ""}${c.reservas?.[i] ? " · de reserva (se sube apagado)" : ""}`);
      if (a) {
        const t = textosATexto(a.textos, { conCaption: a.como === "publicacion" ? a.caption || "(el de la publicación)" : "" });
        if (t) l.push(t.split("\n").map((x) => `       ${x}`).join("\n"));
        else l.push("       (faltan sus textos)");
      }
    }
  }
  return l.join("\n").trim();
}

/** El nombre de la etapa (también «temporada»). Pura. */
export const nombreDeEtapaDelPlan = (id) => (id === "temporada" ? "Temporada" : nombreEtapaCiclo(id) || etapaCiclo(idEtapaCiclo(id))?.nombre || "");
