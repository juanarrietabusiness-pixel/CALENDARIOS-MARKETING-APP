// ============================================================
// UN LOTE DE PIEZAS → UN BORRADOR DE CAMPAÑA (sin publicarlas antes en redes)
//
// Las piezas de «Muchas piezas de una vez», las de la galería y las que sube Claude no son publicaciones: viven en la
// galería del cliente. De aquí salen como anuncios de un borrador (Anuncios → Crear), sin pasar por el calendario ni por
// las redes: Meta las muestra como anuncio y no aparecen en el perfil.
//
//   · Cada pieza, un anuncio con sus textos (los de anuncio si los trae; si no, su descripción). Lo que falta queda
//     vacío y la revisión lo dice: no se inventa.
//   · LA DIVERSIFICACIÓN: con 2 o 3 ideas (ángulos) distintas y tres piezas o más en cada una, un conjunto por idea. Si
//     no, todas juntas en un conjunto Advantage+; con más de seis, en dos conjuntos.
//   · El PRESUPUESTO va vacío: lo pone la persona.
//   · La pieza va por su clave (`piezaClave`): se sube a la cuenta publicitaria después, desde el editor («Subir las
//     piezas») o con editar_borrador_anuncios y subir_piezas.
//
// Puro: lo usan la pantalla (EstudioLote.jsx, LoteACampana.jsx) y Claude (worker/lib/herramientasPublicos.js).
// ============================================================

import { borradorVacio, normalizarBorrador, conjuntoVacio, anuncioVacio, tarjetaVacia, admiteDestino, BOTONES, OBJETIVOS, MAX_ANUNCIOS, MAX_ANUNCIOS_CONJUNTO, MAX_CONJUNTOS, MAX_TEXTO, MAX_TARJETAS, MAX_VARIANTES } from "./anuncios.js";

export const MIN_PIEZAS_POR_IDEA = 3;
const limpio = (t) => String(t ?? "").trim();
const lista = (x) => (Array.isArray(x) ? x : []).map(limpio).filter(Boolean);
const claveDeIdea = (t) => limpio(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 60);

/** La clave de un archivo a partir de su dirección en la aplicación («/api/media/clientes/…» → «clientes/…»). Pura. */
export const claveDeMedio = (src) => limpio(src).replace(/^\/api\/media\//, "").split("?")[0];

/** Una pieza del lote del Estudio (su publicación, `publicacionDePieza`) → la pieza que pide `borradorDeLote`. Pura. */
export function piezaDeLote(post) {
  const a = post?.anuncio ?? {};
  const caption = limpio(post?.descripcion || post?.script);
  return {
    claves: (post?.medios ?? []).map((m) => claveDeMedio(m.src)).filter(Boolean),
    nombre: limpio(post?.title), perfil: limpio(post?.perfil), angulo: limpio(post?.angulo?.nombre ?? post?.angulo),
    textos: lista(a.textos).length ? lista(a.textos) : caption ? [caption] : [],
    titulos: lista(a.titulos), descripciones: lista([a.descripcion]), boton: limpio(a.boton),
  };
}

/**
 * @param piezas [{ claves: [clave…] (varias = carrusel), nombre, perfil, angulo, textos, titulos, descripciones, boton, enlace }]
 * @returns { borrador, avisos }. Lanza si no hay piezas.
 */
export function borradorDeLote(piezas, { hoy = "", nombre = "", objetivo = "OUTCOME_ENGAGEMENT", destino = "whatsapp", enlace = "", whatsapp = "" } = {}) {
  const avisos = [];
  const con = (Array.isArray(piezas) ? piezas : []).filter((p) => lista(p?.claves).length);
  if (!con.length) throw new Error("Escoge al menos una pieza con imagen o video.");
  const van = con.slice(0, MAX_ANUNCIOS);
  if (con.length > van.length) avisos.push(`Son ${con.length} piezas y una campaña lleva ${MAX_ANUNCIOS}: quedaron fuera las últimas ${con.length - van.length}. Haz otra campaña con ellas.`);

  // ¿Un conjunto por idea? Sólo si TODAS las piezas tienen idea y cada una junta las suyas.
  const grupos = new Map();
  for (const p of van) { const k = claveDeIdea(p.angulo); grupos.set(k, [...(grupos.get(k) ?? []), p]); }
  const porIdea = !grupos.has("") && grupos.size > 1 && grupos.size <= MAX_CONJUNTOS
    && [...grupos.values()].every((g) => g.length >= MIN_PIEZAS_POR_IDEA && g.length <= MAX_ANUNCIOS_CONJUNTO);
  const partir = !porIdea && van.length > MAX_ANUNCIOS_CONJUNTO;
  const mitad = Math.ceil(van.length / 2);
  const ideaDe = (p, i) => (porIdea ? claveDeIdea(p.angulo) : partir ? `grupo-${i < mitad ? 1 : 2}` : "");
  const conjuntos = porIdea
    ? [...grupos].map(([idea, g]) => ({ ...conjuntoVacio("advantage"), nombre: `Idea · ${limpio(g[0].angulo)}`.slice(0, 80), idea }))
    : partir ? [1, 2].map((n) => ({ ...conjuntoVacio("advantage"), nombre: `Advantage+ · grupo ${n}`, idea: `grupo-${n}` }))
      : [{ ...conjuntoVacio("advantage"), nombre: "Advantage+" }];
  if (porIdea) avisos.push(`Un conjunto por idea (${conjuntos.length}): a los 7 días se ve cuál vende.`);
  else if (partir) avisos.push(`Un conjunto lleva ${MAX_ANUNCIOS_CONJUNTO} anuncios como mucho: van en dos.`);

  const anuncios = van.map((p, i) => {
    const textos = lista(p.textos).map((t) => t.slice(0, MAX_TEXTO)).slice(0, MAX_VARIANTES);
    const titulos = lista(p.titulos).slice(0, MAX_VARIANTES);
    const descripciones = lista(p.descripciones).slice(0, MAX_VARIANTES);
    const claves = lista(p.claves).slice(0, MAX_TARJETAS);
    const carrusel = claves.length > 1;
    const idea = ideaDe(p, i);
    return {
      ...anuncioVacio(),
      nombre: [`Anuncio ${i + 1}`, limpio(p.angulo) || limpio(p.nombre)].filter(Boolean).join(" · ").slice(0, 80),
      ...(carrusel ? { formato: "carrusel", tarjetas: claves.map((c) => ({ ...tarjetaVacia(), piezaClave: c })) } : { piezaClave: claves[0] }),
      texto: textos[0] ?? "", textos: textos.slice(1), titulo: titulos[0] ?? "", titulos: titulos.slice(1),
      descripcion: descripciones[0] ?? "", descripciones: descripciones.slice(1),
      enlace: limpio(p.enlace) || limpio(enlace), boton: BOTONES.some((b) => b.id === p.boton) ? p.boton : "LEARN_MORE",
      ...(limpio(p.perfil) ? { perfil: limpio(p.perfil).slice(0, 80) } : {}), ...(idea ? { idea } : {}),
    };
  });
  const sinTexto = anuncios.filter((a) => !a.texto).length;
  if (sinTexto) avisos.push(`${sinTexto === 1 ? "1 anuncio no tiene" : `${sinTexto} anuncios no tienen`} texto todavía.`);
  avisos.push("El presupuesto va vacío: ponlo tú en cada conjunto.");
  const meta = OBJETIVOS[objetivo] ? objetivo : "OUTCOME_ENGAGEMENT";
  return {
    borrador: normalizarBorrador({
      ...borradorVacio(hoy), nombre: limpio(nombre).slice(0, 200) || "Lote de anuncios", objetivo: meta,
      destino: admiteDestino(meta, destino) ? destino : "web", whatsapp, conjuntos, anuncios,
    }),
    avisos,
  };
}

/** Las claves de las piezas que un borrador tiene escogidas y todavía no están en Meta. Pura. */
export const piezasPorSubir = (b) => (b?.anuncios ?? []).flatMap((a, i) => (a.formato === "carrusel"
  ? (a.tarjetas ?? []).flatMap((t, k) => (!t.medio && t.piezaClave ? [{ anuncio: i, tarjeta: k, clave: t.piezaClave }] : []))
  : !a.medio && a.piezaClave ? [{ anuncio: i, tarjeta: null, clave: a.piezaClave }] : []));

/** El borrador con un medio ya subido en su sitio. Pura. */
export const conMedioSubido = (b, { anuncio, tarjeta }, medio) => ({
  ...b,
  anuncios: b.anuncios.map((a, i) => (i !== anuncio ? a
    : tarjeta === null ? { ...a, medio } : { ...a, tarjetas: a.tarjetas.map((t, k) => (k === tarjeta ? { ...t, medio } : t)) })),
});
