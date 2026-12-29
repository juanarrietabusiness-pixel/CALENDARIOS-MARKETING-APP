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
//   · Los textos: todos (hasta cinco textos y cinco títulos), la descripción y el botón (si el editor lo tiene).
//   · El TIPO DE CLIENTE al que le habla cada anuncio, en `anuncio.perfil` (lo enseña el editor y lo lee quien escribe).
//   · Con UN CONJUNTO POR IDEA, cada conjunto y sus anuncios llevan la misma `idea`: así cada uno va sólo en el suyo.
//   · El LUGAR y los INTERESES: el país va a `publico.paises` si el plan lo reconoce; el lugar escrito y las palabras
//     para buscar los intereses van en `conjunto.delPlan` (`lugar`, `intereses`) y dentro de su `texto`, que es lo que
//     el editor enseña. Los intereses del plan son PALABRAS del estudio, no intereses de Meta: se buscan en el editor.
//   · La RESERVA («para crecer»): el borrador no sabe de anuncios encendidos o apagados (todo se crea en pausa y se
//     enciende después), así que va como indicación: «· reserva» en el nombre del anuncio y `anuncio.delPlan.reserva`.
// ============================================================

import { borradorVacio, conjuntoVacio, anuncioVacio, normalizarBorrador, BOTONES, PAISES, MAX_CONJUNTOS, MAX_ANUNCIOS, EDAD_MIN, EDAD_MAX } from "./anuncios.js";
import { publicoDe, textoIntereses, huecosDeCampana, ideaDelHueco, FALTA_LUGAR } from "./planCiclo.js";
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
  "producto-30": [/producto|contenido|view ?content/],
  "carrito-30": [/carrito|cart/],
  "pago-30": [/pago|pagar|checkout/],
  clientes: [/client|compra|customer|compr/],
  "compradores-180": [/compra|compr|purchas/, /\b180\b/],
});
/** El 1 % en el nombre de un público similar. */
const UNO_POR_CIENTO = /\b1 ?%|1 por ciento|\(1%\)/;

/**
 * El público de la cuenta que corresponde a un público del plan (`idPlan`, de PUBLICOS_CICLO), o null.
 * `publicos`: lo de /publicos ({ id, nombre, similar }).
 */
export function publicoDeLaCuenta(idPlan, publicos = []) {
  const lista = Array.isArray(publicos) ? publicos.filter((p) => p?.id) : [];
  const nombre = sinTildes(publicoDe(idPlan)?.nombre ?? "");
  const igual = nombre && lista.find((p) => sinTildes(p.nombre) === nombre);
  if (igual) return igual;
  // El similar de quienes compraron: uno similar cuyo nombre hable de clientes o de compras (si no hay, no se pone el
  // de interacción en su lugar: se dice que falta). El de siempre no escoge uno de compradores si hay otro.
  const deCompradores = (p) => /client|compra|compr|customer|purchas/.test(sinTildes(p.nombre));
  if (idPlan === "similares-clientes") {
    const suyos = lista.filter((p) => p.similar && deCompradores(p));
    return suyos.find((p) => UNO_POR_CIENTO.test(sinTildes(p.nombre))) ?? suyos[0] ?? null;
  }
  if (idPlan === "similares-1") {
    const similares = lista.filter((p) => p.similar);
    const otros = similares.filter((p) => !deCompradores(p));
    const entre = otros.length ? otros : similares;
    return entre.find((p) => UNO_POR_CIENTO.test(sinTildes(p.nombre))) ?? entre[0] ?? null;
  }
  const reglas = PALABRAS[idPlan];
  if (!reglas) return null;
  // La lista de clientes no es el público de «compraron en 180 días» (ése tiene el suyo).
  const vale = (p) => !p.similar && reglas.every((re) => re.test(sinTildes(p.nombre))) && !(idPlan === "clientes" && /\b180\b/.test(sinTildes(p.nombre)));
  return lista.find(vale) ?? null;
}

/**
 * TODOS los públicos de la cuenta que cubren uno del plan. Cuando se crean desde aquí puede haber uno por red
 * («Interactuaron · 30 días · Instagram»): van los que se llamen igual o empiecen así; si no hay, el de
 * `publicoDeLaCuenta`. Pura.
 */
export function publicosDeLaCuentaPorId(idPlan, publicos = []) {
  const nombre = sinTildes(publicoDe(idPlan)?.nombre ?? "");
  const suyos = nombre ? (Array.isArray(publicos) ? publicos : []).filter((p) => p?.id && (sinTildes(p.nombre) === nombre || sinTildes(p.nombre).startsWith(`${nombre} ·`))) : [];
  const uno = suyos.length ? null : publicoDeLaCuenta(idPlan, publicos);
  return suyos.length ? suyos : uno ? [uno] : [];
}

/** Qué tipo de conjunto del editor es uno del plan. */
const tipoDelEditor = (x) => (x.tipo === "intereses" || x.tipo === "advantage" ? x.tipo
  : x.tipo === "idea" ? "advantage"
  : x.tipo === "similares" ? "similares"
    : (x.publico?.publicos ?? []).length ? "personalizados" : "abierto");

/**
 * La campaña del plan como borrador. `anuncios`: lo guardado de los huecos ({ "<campaña>:a<n>": { pieza, textos } }).
 * Devuelve el borrador (normalizado) y `avisos` (lo que no se pudo pasar).
 */
export function borradorDelPlan(c, { hoy = "", anuncios = {}, publicos = [] } = {}) {
  const base = borradorVacio();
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
        const suyos = publicosDeLaCuentaPorId(id, publicos);
        for (const p of suyos) if (!hallados.some((h) => h.id === String(p.id))) hallados.push({ id: String(p.id), nombre: p.nombre });
        if (!suyos.length) sinCuenta.push(publicoDe(id)?.nombre ?? id);
      }
      return { hallados, sinCuenta };
    };
    const incluye = tipo === "similares" || tipo === "personalizados" ? buscar(x.publico?.publicos) : { hallados: [], sinCuenta: [] };
    const excluye = buscar(x.excluye?.publicos);
    const vacio = conjuntoVacio(tipo);
    const monto = Number(x.presupuestoDiario) || porIgual;
    // El lugar y los intereses del plan, dichos donde el editor los enseña (`delPlan.texto`). Un plan de antes no
    // los trae (`lugar` sin definir): entonces no se dice nada.
    const palabras = Array.isArray(x.intereses) ? x.intereses.map((i) => String(i?.texto ?? "")).filter(Boolean) : [];
    const dichoLugar = x.lugar ? `Lugar: ${x.lugar}.` : x.lugar === "" ? FALTA_LUGAR : "";
    const dichoIntereses = palabras.length ? `Intereses para buscar: ${textoIntereses(x.intereses)}.` : tipo === "intereses" && Array.isArray(x.intereses) ? "Faltan los intereses: el estudio de mercado aprobado no da de dónde sacarlos." : "";
    const pais = PAISES.some((p) => p.codigo === x.pais) ? x.pais : "";
    return {
      ...vacio,
      nombre: String(x.nombre ?? "").slice(0, 80),
      ...(x.idea ? { idea: x.idea } : {}),
      presupuesto: { tipo: "diario", monto: monto ? String(monto) : "" },
      publico: {
        ...vacio.publico,
        edadMin: x.edad?.min ? Math.max(EDAD_MIN, x.edad.min) : EDAD_MIN,
        edadMax: x.edad?.max ? Math.min(EDAD_MAX, x.edad.max) : EDAD_MAX,
        ...(pais ? { paises: [pais] } : {}),
        ...(x.genero === "mujeres" || x.genero === "hombres" ? { sexo: x.genero } : {}),
        ...(tipo === "similares" ? { similares: incluye.hallados.slice(0, 1) } : {}),
        ...(tipo === "personalizados" ? { personalizados: incluye.hallados } : {}),
        excluidos: excluye.hallados,
      },
      delPlan: {
        texto: [String(x.publico?.texto ?? "").slice(0, 400), dichoLugar, dichoIntereses].filter(Boolean).join(" ").slice(0, 900),
        incluye: x.publico?.nombres ?? [],
        excluye: x.excluye?.nombres ?? [],
        sinCuenta: [...incluye.sinCuenta, ...excluye.sinCuenta],
        ...(x.lugar !== undefined ? { lugar: String(x.lugar ?? "") } : {}),
        ...(palabras.length ? { intereses: palabras } : {}),
      },
    };
  });

  // Los anuncios: uno por hueco, con su pieza y sus textos.
  let deReserva = 0;
  const n = Math.max(1, Math.min(MAX_ANUNCIOS, huecosDeCampana(c) || 1));
  const lista = Array.from({ length: n }, (_, k) => {
    // El plan armado trae sus huecos en `c.anuncios` ({ n, pieza, textos, angulo }); si no, lo guardado por hueco.
    const h = (Array.isArray(c?.anuncios) ? c.anuncios.find((x) => x?.n === k + 1) : null) ?? anuncios?.[idDeHueco(c?.id, k + 1)] ?? {};
    const t = h.textos ?? {};
    const nivel = c?.nivelesAnuncios?.[k];
    const idea = ideaDelHueco(c, k, h.angulo || c?.angulosHuecos?.[k]);
    const perfil = h.persona?.nombre || c?.personasHuecos?.[k]?.nombre || "";
    const angulo = h.angulo?.nombre || c?.angulosHuecos?.[k]?.nombre || "";
    const boton = BOTONES.some((b) => b.id === t.boton) ? t.boton : "LEARN_MORE";
    // Los textos 2 al 5 y los demás títulos: se suben todos (Meta enseña a cada quien la combinación que mejor funciona).
    const masTextos = (Array.isArray(t.textos) ? t.textos : []).slice(1, 5).map((x) => String(x ?? "")).filter(Boolean);
    const masTitulos = (Array.isArray(t.titulos) ? t.titulos : []).slice(1, 5).map((x) => String(x ?? "")).filter(Boolean);
    const reserva = Boolean(c?.reservas?.[k]);
    if (reserva) deReserva += 1;
    return {
      ...anuncioVacio(),
      nombre: [`Anuncio ${k + 1}`, nivel ? nombreDeNivel(nivel) || nivel : "", angulo].filter(Boolean).join(" · ").slice(0, reserva ? 70 : 80) + (reserva ? " · reserva" : ""),
      texto: String(t.textos?.[0] ?? ""),
      titulo: String(t.titulos?.[0] ?? ""),
      descripcion: String(t.descripcion ?? ""),
      ...(masTextos.length ? { textos: masTextos } : {}),
      ...(masTitulos.length ? { titulos: masTitulos } : {}),
      ...(perfil ? { perfil } : {}),
      ...(idea ? { idea } : {}),
      boton,
      ...(h.pieza?.postId ? { piezaPostId: h.pieza.postId } : {}),
      ...(reserva ? { delPlan: { reserva } } : {}),
    };
  });
  if (deReserva) avisos.push(`${deReserva === 1 ? "Un anuncio va" : `${deReserva} anuncios van`} de reserva (su nombre lo dice): todo se crea en pausa; al encender la campaña, deja ésos apagados.`);
  if (conjuntos.some((x) => x.delPlan.lugar === "")) avisos.push("El plan no sabe dónde se muestran los anuncios: revisa el país o la ciudad de cada conjunto.");
  if (conjuntos.some((x) => x.delPlan.intereses?.length)) avisos.push("Los intereses del plan son palabras para buscar: en el conjunto de intereses, búscalas y escoge los que Meta ofrezca.");

  const inicio = c?.calendario?.inicio && c.calendario.inicio >= hoy ? c.calendario.inicio : "";
  return {
    borrador: normalizarBorrador({
      ...base,
      nombre: String(c?.nombre ?? "").slice(0, 200),
      objetivo: c?.objetivoMeta || base.objetivo,
      destino,
      inicio,
      fin: c?.calendario?.fin && c.calendario.fin >= (inicio || hoy) ? c.calendario.fin : "",
      conjuntos: conjuntos.length ? conjuntos : base.conjuntos,
      anuncios: lista,
    }),
    avisos,
  };
}
