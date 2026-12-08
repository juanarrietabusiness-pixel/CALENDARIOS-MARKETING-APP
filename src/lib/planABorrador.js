// ============================================================
// Del PLAN DE CAMPAÑAS al BORRADOR de Anuncios → Crear (puro)
//
// Una campaña del plan del mes (src/lib/planCiclo.js) trae casi todo lo que se monta: nombre, objetivo, a dónde lleva,
// fechas, presupuesto, los conjuntos con sus públicos y exclusiones, y los anuncios de cada hueco con su pieza y sus
// textos (src/lib/anunciosPlan.js). Aquí se pasa a la forma del borrador (src/lib/anuncios.js) para seguirlo en el
// editor:
//
//   · Los públicos del plan son TIPOS («Interactuaron · 30 días», «Lista de clientes»), no públicos de una cuenta. Se
//     buscan entre los de la cuenta por su nombre (`publicoDeLaCuenta`): primero el nombre igual, después por palabras.
//     Lo que no se encuentra se dice en el conjunto (`delPlan.sinCuenta`) para escogerlo a mano o crearlo en Meta.
//   · El presupuesto va SIEMPRE por conjunto en el borrador: si el plan lo pone en la campaña, se reparte.
//   · La pieza de un hueco es una publicación del calendario: va como `piezaPostId` y el editor la ofrece para subirla
//     a Meta (no se sube sola al convertir).
//   · Los textos: el primer texto principal, el primer título, la descripción y el botón (si el editor lo tiene).
// ============================================================

import { borradorVacio, conjuntoVacio, anuncioVacio, normalizarBorrador, BOTONES, MAX_CONJUNTOS, MAX_ANUNCIOS, EDAD_MIN, EDAD_MAX } from "./anuncios.js";
import { publicoDe } from "./planCiclo.js";
import { idDeHueco } from "./anunciosPlan.js";
import { nombreDeNivel } from "./consciencia.js";

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const r2 = (n) => Math.round(n * 100) / 100;

/** Cómo se reconoce cada público del plan en el nombre de uno de la cuenta (después del nombre igual). */
const PALABRAS = Object.freeze({
  "interaccion-30": [/interac|engag/, /\b30\b/],
  "interaccion-90": [/interac|engag/, /\b90\b/],
  "mensajes-30": [/mensaj|escrib|messag|whatsapp/],
  "visitas-30": [/visit|web|pixel|sitio/],
  "carrito-30": [/carrito|cart/],
  clientes: [/client|compra|customer|compr/],
});

/**
 * El público de la cuenta que corresponde a un público del plan (`idPlan`, de PUBLICOS_CICLO), o null.
 * `publicos`: lo de /publicos ({ id, nombre, similar }).
 */
export function publicoDeLaCuenta(idPlan, publicos = []) {
  const lista = Array.isArray(publicos) ? publicos.filter((p) => p?.id) : [];
  const nombre = sinTildes(publicoDe(idPlan)?.nombre ?? "");
  const igual = nombre && lista.find((p) => sinTildes(p.nombre) === nombre);
  if (igual) return igual;
  if (idPlan === "similares-1") return lista.find((p) => p.similar && /\b1 ?%|1 por ciento|\(1%\)/.test(sinTildes(p.nombre))) ?? lista.find((p) => p.similar) ?? null;
  const reglas = PALABRAS[idPlan];
  if (!reglas) return null;
  return lista.find((p) => !p.similar && reglas.every((re) => re.test(sinTildes(p.nombre)))) ?? null;
}

/** Qué tipo de conjunto del editor es uno del plan. */
const tipoDelEditor = (x) => (x.tipo === "intereses" || x.tipo === "advantage" ? x.tipo
  : x.tipo === "similares" ? "similares"
    : (x.publico?.publicos ?? []).length ? "personalizados" : "abierto");

/**
 * La campaña del plan como borrador. `anuncios`: lo guardado de los huecos ({ "<campaña>:a<n>": { pieza, textos } }).
 * Devuelve el borrador (normalizado) y `avisos` (lo que no se pudo pasar).
 */
export function borradorDelPlan(c, { hoy = "", anuncios = {}, publicos = [] } = {}) {
  const base = borradorVacio(hoy);
  const destino = c?.appMensajes === "WhatsApp" ? "whatsapp" : "web";
  const avisos = [];
  const delPlan = (c?.conjuntos ?? []).slice(0, MAX_CONJUNTOS);
  if ((c?.conjuntos ?? []).length > MAX_CONJUNTOS) avisos.push(`El plan trae ${c.conjuntos.length} conjuntos; el editor arma ${MAX_CONJUNTOS}.`);

  // El presupuesto: el del conjunto si el plan lo reparte; si va en la campaña, partido entre los conjuntos.
  const diarioCampana = Number(c?.presupuesto?.diario) || 0;
  const porIgual = delPlan.length ? r2(diarioCampana / delPlan.length) : 0;
  if (c?.presupuesto?.en === "campana" && diarioCampana) avisos.push("El plan pone el presupuesto en la campaña: aquí va repartido entre los conjuntos.");

  const conjuntos = delPlan.map((x) => {
    const tipo = tipoDelEditor(x);
    const buscar = (ids) => {
      const hallados = [];
      const sinCuenta = [];
      for (const id of ids ?? []) {
        const p = publicoDeLaCuenta(id, publicos);
        if (p) { if (!hallados.some((h) => h.id === p.id)) hallados.push({ id: String(p.id), nombre: p.nombre }); } else sinCuenta.push(publicoDe(id)?.nombre ?? id);
      }
      return { hallados, sinCuenta };
    };
    const incluye = tipo === "similares" || tipo === "personalizados" ? buscar(x.publico?.publicos) : { hallados: [], sinCuenta: [] };
    const excluye = buscar(x.excluye?.publicos);
    const vacio = conjuntoVacio(tipo);
    const monto = Number(x.presupuestoDiario) || porIgual;
    return {
      ...vacio,
      nombre: String(x.nombre ?? "").slice(0, 80),
      presupuesto: { tipo: "diario", monto: monto ? String(monto) : "" },
      publico: {
        ...vacio.publico,
        edadMin: x.edad?.min ? Math.max(EDAD_MIN, x.edad.min) : EDAD_MIN,
        edadMax: x.edad?.max ? Math.min(EDAD_MAX, x.edad.max) : EDAD_MAX,
        ...(tipo === "similares" ? { similares: incluye.hallados.slice(0, 1) } : {}),
        ...(tipo === "personalizados" ? { personalizados: incluye.hallados } : {}),
        excluidos: excluye.hallados,
      },
      delPlan: {
        texto: String(x.publico?.texto ?? "").slice(0, 400),
        incluye: x.publico?.nombres ?? [],
        excluye: x.excluye?.nombres ?? [],
        sinCuenta: [...incluye.sinCuenta, ...excluye.sinCuenta],
      },
    };
  });

  // Los anuncios: uno por hueco, con su pieza y sus textos.
  const n = Math.max(1, Math.min(MAX_ANUNCIOS, Number(c?.anunciosPorConjunto) || 1));
  const lista = Array.from({ length: n }, (_, k) => {
    // El plan armado trae sus huecos en `c.anuncios` ({ n, pieza, textos, angulo }); si no, lo guardado por hueco.
    const h = (Array.isArray(c?.anuncios) ? c.anuncios.find((x) => x?.n === k + 1) : null) ?? anuncios?.[idDeHueco(c?.id, k + 1)] ?? {};
    const t = h.textos ?? {};
    const nivel = c?.nivelesAnuncios?.[k];
    const angulo = h.angulo?.nombre || c?.angulosHuecos?.[k]?.nombre || "";
    const boton = BOTONES.some((b) => b.id === t.boton) ? t.boton : "LEARN_MORE";
    return {
      ...anuncioVacio(),
      nombre: [`Anuncio ${k + 1}`, nivel ? nombreDeNivel(nivel) || nivel : "", angulo].filter(Boolean).join(" · ").slice(0, 80),
      texto: String(t.textos?.[0] ?? ""),
      titulo: String(t.titulos?.[0] ?? ""),
      descripcion: String(t.descripcion ?? ""),
      boton,
      ...(h.pieza?.postId ? { piezaPostId: h.pieza.postId } : {}),
    };
  });

  const inicio = c?.calendario?.inicio && c.calendario.inicio >= hoy ? c.calendario.inicio : hoy;
  return {
    borrador: normalizarBorrador({
      ...base,
      nombre: String(c?.nombre ?? "").slice(0, 200),
      objetivo: c?.objetivoMeta || base.objetivo,
      destino,
      inicio,
      fin: c?.calendario?.fin && c.calendario.fin >= inicio ? c.calendario.fin : "",
      conjuntos: conjuntos.length ? conjuntos : base.conjuntos,
      anuncios: lista,
    }),
    avisos,
  };
}
