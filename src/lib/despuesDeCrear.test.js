import { describe, it, expect } from "vitest";
import { comprobarLoCreado, textoDeLoCreado } from "./despuesDeCrear.js";
import { PLATAFORMAS_SIN_WHATSAPP, POSICIONES, sinRetoquesDeMeta, cuerpoCreativo, cuerpoConjunto, segmentacion } from "./anuncios.js";

const imagen = { tipo: "imagen", clave: "o/c/a.jpg", hash: "h1" };
const borrador = (mas = {}) => ({
  nombre: "Colchones", objetivo: "OUTCOME_TRAFFIC", destino: "web", inicio: "2026-12-29",
  conjuntos: [{ nombre: "A", tipo: "abierto", presupuesto: { tipo: "diario", monto: 10 }, publico: { paises: ["PA"], edadMin: 18, edadMax: 65 } }],
  anuncios: [{ formato: "unico", medio: imagen, texto: "Mira los colchones", titulo: "Colchones", enlace: "https://tienda.example/colchones", boton: "LEARN_MORE" }],
  ...mas,
});
const apagado = (a) => ({ degrees_of_freedom_spec: sinRetoquesDeMeta(a) });
const leido = (b, { plataformas = PLATAFORMAS_SIN_WHATSAPP, posiciones = POSICIONES, etiquetas = "utm_source=meta&utm_campaign=colchones", retoques = true } = {}) => ({
  status: "PAUSED",
  adsets: { data: b.conjuntos.map((_, i) => ({ id: `s${i}`, status: "PAUSED", targeting: plataformas ? { publisher_platforms: plataformas, ...posiciones } : {} })) },
  ads: { data: b.conjuntos.flatMap(() => b.anuncios.map((a, i) => ({ id: `a${i}`, status: "PAUSED", creative: { url_tags: etiquetas, ...(retoques ? apagado(a) : {}) } }))) },
});

describe("después de crear: qué quedó, qué no y qué falta a mano", () => {
  it("todo como se pidió: en pausa, sin WhatsApp, retoques apagados y con etiquetas", () => {
    const b = borrador();
    const c = comprobarLoCreado({ borrador: b, leido: leido(b) });
    expect(c.leido).toBe(true);
    expect(c.noQuedo).toEqual([]);
    expect(c.quedo.join(" ")).toMatch(/en pausa.*1 conjunto y 1 anuncio.*menos WhatsApp.*retoques automáticos de Meta quedaron apagados.*etiquetas de seguimiento/s);
    expect(c.aMano.join(" ")).toMatch(/versión vertical/);
    expect(c.aMano.join(" ")).not.toMatch(/saludo/);
  });

  it("lo que Meta no aceptó se dice con dónde se arregla a mano", () => {
    const b = borrador();
    const c = comprobarLoCreado({ borrador: b, leido: leido(b, { plataformas: null, etiquetas: "", retoques: false }), avisos: { conWhatsApp: true, retoquesSinApagar: true } });
    expect(c.noQuedo).toHaveLength(3);
    expect(c.noQuedo.join(" ")).toMatch(/desmarca WhatsApp.*Mejoras de Advantage\+.*Parámetros de URL/s);
  });

  it("sólo se cayó lo que Meta añade: los retoques de siempre sí quedaron", () => {
    const b = borrador();
    const c = comprobarLoCreado({ borrador: b, leido: leido(b), avisos: { anadidosSinApagar: true } });
    expect(c.quedo.join(" ")).toMatch(/retoques automáticos de Meta quedaron apagados/);
    expect(c.noQuedo.join(" ")).toMatch(/lo que añade por su cuenta/);
  });

  it("si no se pudo volver a leer, nada se da por comprobado", () => {
    const c = comprobarLoCreado({ borrador: borrador(), leido: null });
    expect(c.leido).toBe(false);
    expect(c.quedo).toEqual([]);
    expect(c.aMano[0]).toMatch(/No se pudo volver a leer/);
  });

  it("con WhatsApp recuerda el saludo, el mensaje ya escrito y las preguntas frecuentes", () => {
    const b = borrador({ objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp" });
    const c = comprobarLoCreado({ borrador: b, leido: leido(b, { etiquetas: "" }) });
    expect(c.aMano.join(" ")).toMatch(/saludo y el mensaje ya escrito.*preguntas frecuentes/s);
    expect(c.noQuedo.join(" ")).not.toMatch(/etiquetas/);
    expect(textoDeLoCreado(c)).toMatch(/^Quedó:\n· /);
  });

  it("el número de WhatsApp con el que quedó: el pedido, otro, o sin poder leerlo", () => {
    const b = borrador({ objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", whatsapp: "+507 6123-4567" });
    const con = (numero) => {
      const l = leido(b);
      if (numero) l.adsets.data[0].promoted_object = { page_id: "1", whatsapp_phone_number: numero };
      return comprobarLoCreado({ borrador: b, leido: l });
    };
    expect(con("50761234567").quedo.join(" ")).toMatch(/WhatsApp con el \+507 6123-4567/);
    expect(con("50769999999").noQuedo.join(" ")).toMatch(/pediste \+507 6123-4567 y quedó \+507 6999-9999.*créala otra vez/);
    expect(con("").aMano.join(" ")).toMatch(/tiene que ser \+507 6123-4567/);
  });

  it("los conjuntos que faltan se dicen", () => {
    const b = borrador();
    const l = leido(b);
    l.ads.data = [];
    expect(comprobarLoCreado({ borrador: b, leido: l }).noQuedo[0]).toMatch(/pedía 1 conjunto y 1 anuncio y en Meta se leen 1 y 0/);
  });
});

describe("lo que se manda a Meta al crear", () => {
  it("la zona y las fechas: lo pedido, o la diferencia", () => {
    const b = borrador({ inicio: "", conjuntos: [{ nombre: "A", tipo: "abierto", presupuesto: { tipo: "diario", monto: 10 }, publico: { paises: [], ciudades: [{ key: "7", nombre: "David", pais: "PA", radio: 0 }], edadMin: 18, edadMax: 65 } }] });
    const ver = (geo, mas = {}, cambios = {}) => {
      const l = leido(b);
      Object.assign(l.adsets.data[0], mas);
      l.adsets.data[0].targeting.geo_locations = geo;
      return comprobarLoCreado({ borrador: { ...b, ...cambios }, leido: l, hoy: "2026-12-29", ids: { conjuntos: ["s0"] } });
    };
    expect(ver({ cities: [{ key: "7" }] }).quedo.join(" ")).toMatch(/La zona es la que pediste\. Empieza cuando lo enciendas, sin fecha de fin/);
    expect(ver({ cities: [{ key: "7", radius: 17, distance_unit: "kilometer" }] }).noQuedo.join(" ")).toMatch(/David: la pediste sola y quedó con \+17 km/);
    expect(ver({ countries: ["PA"] }).noQuedo.join(" ")).toMatch(/quedó PA; falta David/);
    expect(ver(undefined).aMano.join(" ")).toMatch(/No se pudo comprobar la zona/);
    expect(ver({ cities: [{ key: "7" }] }, { start_time: "2027-01-05T00:00:00-0500" }, { inicio: "2027-01-05" }).quedo.join(" ")).toMatch(/Empieza el 2027-01-05/);
    expect(ver({ cities: [{ key: "7" }] }, { start_time: "2027-01-06T00:00:00-0500" }, { inicio: "2027-01-05" }).noQuedo.join(" ")).toMatch(/Las fechas/);
  });

  it("el saludo: el pedido, otro, sin poder leerlo o rechazado", () => {
    const b = borrador({ objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", saludo: "¡Hola!", mensajeChat: "Quiero el colchón" });
    const ver = (creado, avisos = {}) => {
      const l = leido(b);
      if (creado) l.ads.data[0].creative = { ...l.ads.data[0].creative, id: "k1", object_story_spec: JSON.parse(cuerpoCreativo(creado, { paginaId: "9" }).object_story_spec) };
      return comprobarLoCreado({ borrador: b, leido: l, avisos, ids: creado ? { creativos: ["k1"] } : {} });
    };
    expect(ver(b).quedo.join(" ")).toMatch(/saludo del chat y el mensaje ya escrito son los que pediste/);
    expect(ver({ ...b, saludo: "Buenas" }).noQuedo.join(" ")).toMatch(/quedó distinto/);
    expect(ver(null).aMano.join(" ")).toMatch(/No se pudo comprobar el saludo/);
    expect(ver(null, { saludoSinPoner: true, rechazos: ["No vale (código 100)"] }).noQuedo.join(" ")).toMatch(/no aceptó el saludo.*«No vale \(código 100\)»/s);
  });

  it("los textos con IA: sólo se dan por apagados si vuelven al leer", () => {
    const b = borrador();
    expect(comprobarLoCreado({ borrador: b, leido: leido(b) }).quedo.join(" ")).toMatch(/textos que escribe la IA de Meta quedaron apagados/);
    expect(comprobarLoCreado({ borrador: b, leido: leido(b), avisos: { textosIASinApagar: true } }).noQuedo.join(" ")).toMatch(/Apágalos a mano/);
  });

  it("las ubicaciones: feed, historias y reels de Facebook e Instagram, y sin ellas en el reintento", () => {
    expect(segmentacion({ paises: ["PA"] }, { sinWhatsApp: true }).publisher_platforms).toEqual(["facebook", "instagram"]);
    expect(segmentacion({ paises: ["PA"] }, { sinWhatsApp: true })).toMatchObject({ facebook_positions: expect.arrayContaining(["feed", "story"]), instagram_positions: expect.arrayContaining(["stream", "story"]) });
    expect(segmentacion({ paises: ["PA"] })).not.toHaveProperty("facebook_positions");
    expect(segmentacion({ paises: ["PA"] }).publisher_platforms).toBeUndefined();
    const sin = comprobarLoCreado({ borrador: borrador(), leido: leido(borrador(), { posiciones: {} }) });
    expect(sin.noQuedo.join(" ")).toMatch(/feed o las historias/);
    const con = JSON.parse(cuerpoConjunto(borrador(), { campanaId: "1", hoy: "2026-12-28" }).targeting);
    expect(con.publisher_platforms).not.toContain("whatsapp");
    expect(JSON.parse(cuerpoConjunto(borrador(), { campanaId: "1", hoy: "2026-12-28", conWhatsApp: true }).targeting).publisher_platforms).toBeUndefined();
  });

  it("los retoques: se apaga todo menos los comentarios relevantes, y lo que Meta añade va en un escalón aparte", () => {
    const todo = sinRetoquesDeMeta({ formato: "unico", medio: imagen }).creative_features_spec;
    expect(todo.inline_comment).toBeUndefined();
    expect(todo.product_extensions).toEqual({ enroll_status: "OPT_OUT" });
    expect(todo.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
    const base = sinRetoquesDeMeta({ formato: "unico", medio: imagen }, { extras: false }).creative_features_spec;
    expect(base.product_extensions).toBeUndefined();
    expect(base.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
    expect(sinRetoquesDeMeta({ formato: "carrusel", tarjetas: [] }).creative_features_spec.carousel_to_video).toEqual({ enroll_status: "OPT_OUT" });
    const c = cuerpoCreativo(borrador(), { paginaId: "9", soloBase: true });
    expect(JSON.parse(c.degrees_of_freedom_spec).creative_features_spec.media_type_automation).toBeUndefined();
    expect(cuerpoCreativo(borrador(), { paginaId: "9", conRetoques: true }).degrees_of_freedom_spec).toBeUndefined();
  });

  it("el carrusel respeta el orden escrito, salvo con «los retoques que Meta decida»", () => {
    const tarjetas = [1, 2].map((i) => ({ medio: { ...imagen, hash: `h${i}`, clave: `c${i}` }, titulo: `T${i}`, descripcion: "", enlace: "" }));
    const carrusel = (mas) => borrador({ anuncios: [{ formato: "carrusel", tarjetas, texto: "Mira", titulo: "", enlace: "https://tienda.example", boton: "LEARN_MORE" }], ...mas });
    const historia = (b) => JSON.parse(cuerpoCreativo(b, { paginaId: "9" }).object_story_spec).link_data;
    expect(historia(carrusel()).multi_share_optimized).toBe(false);
    expect(historia(carrusel({ retoques: "meta" })).multi_share_optimized).toBe(true);
  });
});
