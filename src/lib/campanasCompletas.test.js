import { describe, it, expect } from "vitest";
import {
  borradorVacio, conjuntoVacio, anuncioVacio, validarBorrador, admiteDestino, variantesDe, anunciosDelConjunto, coordenadasDe,
  cuerpoCampana, cuerpoConjunto, cuerpoCreativo, MAX_ANUNCIOS_CONJUNTO,
} from "./anuncios";
import { PUBLICOS_META, reglaDelPublico, nombreDelPublico, contactosDe, cifrarContactos, sonFilasCifradas, publicoDeMeta, tamanoDicho, tamanosDelPlan } from "./publicosMeta";
import { formularioVacio, validarFormulario, cuerpoFormulario, permisosDeFormularioQueFaltan } from "./formulariosMeta";
import { borradorDeLote, piezaDeLote, piezasPorSubir, conMedioSubido } from "./loteABorrador";
import { revisionPrevia } from "./revisionPrevia";
import { planDelCiclo, huecosDeCampana, ideaDelHueco } from "./planCiclo";
import { PUBLICOS_CICLO } from "./planCiclo";
import { borradorDelPlan } from "./planABorrador";

// ============================================================
// Lo que hace falta para montar una campaña ENTERA desde aquí: varios textos, formulario, local, públicos, un conjunto
// por idea y un lote de piezas que no se publicó. SIN PROBAR contra Meta real: aquí se comprueba lo que se le manda.
// ============================================================

const HOY = "2026-12-28";
const IMG = { clave: "clientes/c1/a.png", tipo: "imagen", hash: "H1", listo: true };
const base = (extra = {}) => ({
  ...borradorVacio(HOY), nombre: "Prueba", objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp",
  conjuntos: [{ ...conjuntoVacio("advantage"), presupuesto: { tipo: "diario", monto: "10" } }],
  anuncios: [{ ...anuncioVacio(), medio: IMG, texto: "Escríbenos y te contamos.", titulo: "Cunas" }], ...extra,
});
const errores = (b) => validarBorrador(b, { moneda: "USD", hoy: HOY }).map((e) => e.campo);
const LOCAL = { nombre: "Tienda", direccion: "", lat: 8.98, lng: -79.52, radio: 5 };

describe("varios textos por anuncio", () => {
  it("suben todos, sin vacíos ni repetidos y con el tope de Meta; un carrusel lleva uno", () => {
    const a = { ...base().anuncios[0], textos: ["Dos", "", "Dos", "Tres", "Cuatro", "Cinco", "Seis"], titulos: ["T2"] };
    expect(variantesDe(a)).toMatchObject({ textos: ["Escríbenos y te contamos.", "Dos", "Tres", "Cuatro", "Cinco"], titulos: ["Cunas", "T2"], varios: true });
    const spec = JSON.parse(cuerpoCreativo(base({ anuncios: [a] }), { paginaId: "1", indice: 0 }).asset_feed_spec);
    expect(spec.bodies.map((x) => x.text)).toHaveLength(5);
    expect(spec.titles.map((x) => x.text)).toEqual(["Cunas", "T2"]);
    expect(cuerpoCreativo(base({ anuncios: [a] }), { paginaId: "1", indice: 0, textoUnico: true }).asset_feed_spec).toBeUndefined();
    expect(variantesDe({ ...a, formato: "carrusel" }).varios).toBe(false);
  });
});

describe("a un formulario y a un local", () => {
  it("el formulario pide clientes potenciales y su formulario; el conjunto abre dentro de Meta", () => {
    expect(admiteDestino("OUTCOME_LEADS", "formulario")).toBe(true);
    expect(admiteDestino("OUTCOME_ENGAGEMENT", "formulario")).toBe(false);
    const b = base({ objetivo: "OUTCOME_LEADS", destino: "formulario" });
    expect(errores(b)).toContain("formularioId");
    const ok = { ...b, formularioId: "777" };
    expect(errores(ok)).toEqual([]);
    expect(cuerpoCampana(ok).objective).toBe("OUTCOME_LEADS");
    const c = cuerpoConjunto(ok, { campanaId: "9", moneda: "USD", hoy: HOY, paginaId: "1", indice: 0 });
    expect(c).toMatchObject({ optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD" });
    expect(String(cuerpoCreativo(ok, { paginaId: "1", indice: 0 }).object_story_spec)).toContain("777");
  });

  it("el local va por distancia: un punto con sus kilómetros, sin el país, y alcance", () => {
    expect(coordenadasDe("https://www.google.com/maps/place/X/@8.99,-79.50,17z/data=!3d8.9824!4d-79.5199")).toEqual({ lat: 8.9824, lng: -79.5199 });
    expect(coordenadasDe("https://maps.app.goo.gl/abc")).toBeNull();
    const con = (publico) => base({ objetivo: "OUTCOME_AWARENESS", destino: "local", conjuntos: [{ ...base().conjuntos[0], tipo: "abierto", publico: { ...conjuntoVacio().publico, ...publico } }] });
    expect(errores(con({ paises: [], puntos: [] })).length).toBeGreaterThan(0);
    expect(errores(con({ paises: ["PA"], puntos: [LOCAL] })).length).toBeGreaterThan(0);
    const ok = con({ paises: [], puntos: [LOCAL] });
    expect(errores(ok)).toEqual([]);
    const c = cuerpoConjunto(ok, { campanaId: "9", moneda: "USD", hoy: HOY, paginaId: "1", indice: 0 });
    expect(c.optimization_goal).toBe("REACH");
    expect(JSON.parse(c.targeting).geo_locations.custom_locations[0]).toMatchObject({ latitude: 8.98, longitude: -79.52, radius: 5, distance_unit: "kilometer" });
  });

  it("el número de WhatsApp va en el conjunto, también con Tráfico; sin escoger, no se manda", () => {
    const promovido = (extra) => { const c = cuerpoConjunto(base(extra), { campanaId: "1", paginaId: "99", hoy: HOY }); return c.promoted_object ? JSON.parse(c.promoted_object) : null; };
    expect(promovido({ whatsapp: "+507 6123-4567" })).toEqual({ page_id: "99", whatsapp_phone_number: "50761234567" });
    expect(promovido({ objetivo: "OUTCOME_TRAFFIC", whatsapp: "50761234567" })).toEqual({ page_id: "99", whatsapp_phone_number: "50761234567" });
    expect(promovido({})).toEqual({ page_id: "99" });
    expect(promovido({ objetivo: "OUTCOME_TRAFFIC" })).toBeNull();
    // Un número que se quedó escrito no viaja en una campaña a la web.
    expect(promovido({ objetivo: "OUTCOME_TRAFFIC", destino: "web", whatsapp: "50761234567" })).toBeNull();
    expect(validarBorrador(base({ whatsapp: "6123" })).map((e) => e.campo)).toContain("whatsapp");
    expect(validarBorrador(base({ whatsapp: "+507 6123-4567" })).map((e) => e.campo)).not.toContain("whatsapp");
  });

  it("la revisión habla de cada destino: del formulario y del local, no de la web ni de WhatsApp", () => {
    const f = base({ objetivo: "OUTCOME_LEADS", destino: "formulario", formularioId: "777", anuncios: [{ ...base().anuncios[0], texto: "Deja tus datos y te llamamos." }] });
    const ids = (b, hechos) => revisionPrevia({ borrador: b, moneda: "USD", hoy: HOY, hechos }).puntos;
    const activo = ids(f, { formularios: [{ id: "777" }] });
    expect(activo.find((p) => p.id === "formulario").luz).toBe("verde");
    expect(activo.some((p) => p.id !== "ubicaciones" && /WhatsApp|entrar a la web/.test(p.titulo))).toBe(false);
    expect(ids(f, { formularios: [] }).find((p) => p.id === "formulario").luz).toBe("rojo");
    expect(ids(f, {}).find((p) => p.id === "formulario").luz).toBe("manual");
    const l = base({ objetivo: "OUTCOME_AWARENESS", destino: "local", conjuntos: [{ ...base().conjuntos[0], publico: { ...conjuntoVacio().publico, paises: [], puntos: [LOCAL] } }] });
    expect(ids(l, {}).find((p) => p.id === "local").texto).toContain("8.98,-79.52");
  });

  it("de los permisos de formularios dice cuáles faltan; sin política de privacidad no se crea", () => {
    expect(permisosDeFormularioQueFaltan(["ads_management", "pages_show_list"])).toEqual(["pages_manage_ads", "pages_read_engagement"]);
    const f = { ...formularioVacio(), nombre: "Cotizar" };
    expect(validarFormulario(f).map((e) => e.campo)).toContain("privacidad");
    const c = cuerpoFormulario({ ...f, privacidad: "https://x.pa/privacidad", preguntas: [{ texto: "¿Para cuándo?", opciones: ["Ya", "En un mes"] }] });
    expect(JSON.stringify(c)).toMatch(/¿Para cuándo\?/);
    expect(JSON.stringify(c)).toMatch(/privacidad/);
  });
});

describe("los públicos", () => {
  it("cada uno con su regla; con el nombre del plan, para que el plan lo encuentre", () => {
    expect(nombreDelPublico("interactuaron", { dias: 90 })).toBe(PUBLICOS_CICLO.find((p) => p.id === "interaccion-90").nombre);
    expect(reglaDelPublico("escribieron", { paginaId: "1", dias: 30 }).inclusions.rules[0]).toMatchObject({ event_sources: [{ id: "1", type: "page" }], retention_seconds: 30 * 86400 });
    expect(reglaDelPublico("carrito", { pixelId: "5", dias: 400 })).toMatchObject({ inclusions: { rules: [{ retention_seconds: 180 * 86400 }] }, exclusions: { rules: [{}] } });
    expect(reglaDelPublico("visitaron", {})).toBeNull();
    expect(PUBLICOS_META.filter((p) => !p.crear).map((p) => p.id)).toEqual(["advantage", "original"]);
  });

  it("la lista de clientes sale cifrada: nunca el correo ni el teléfono", async () => {
    const { contactos, malos } = contactosDe("Teléfono, correo\n6123-4567, Ana@Correo.com \nsin nada\n+507 6123-4567, ana@correo.com");
    expect(contactos).toEqual([{ correo: "ana@correo.com", telefono: "50761234567" }]);
    expect(malos).toBe(1);
    const filas = await cifrarContactos(contactos);
    expect(sonFilasCifradas(filas)).toBe(true);
    expect(JSON.stringify(filas)).not.toMatch(/ana|6123/);
    expect(sonFilasCifradas([["ana@correo.com", ""]])).toBe(false);
  });

  it("el tamaño: lo que Meta no dice no se inventa, y un público que no existe no es «pequeño»", () => {
    expect(tamanoDicho(publicoDeMeta({ id: "1", approximate_count_lower_bound: 2000, approximate_count_upper_bound: 2400 }))).toBe("entre 2.000 y 2.400 personas");
    expect(publicoDeMeta({ id: "1", approximate_count_lower_bound: -1, delivery_status: { code: 300 } }).estado).toBe("chico");
    expect(publicoDeMeta({ id: "1", operation_status: { code: 441 } }).estado).toBe("llenando");
    expect(tamanosDelPlan(null)).toBeNull();
    expect(tamanosDelPlan({ leidoAt: "x", publicos: [] }).porId.clientes).toMatchObject({ existe: false, chico: false });
  });
});

const NEGOCIO = { tipo: "productos", destino: "whatsapp", cuenta: "historial", ticket: { valor: 50, origen: "cliente" }, invertir: { valor: 20, origen: "agencia" }, recompra: "si" };
const perfiles = [{ nombre: "Mamá primeriza", quien: "" }, { nombre: "Abuela", quien: "" }, { nombre: "Papá", quien: "" }];
const ESTUDIO = {
  aprobadoAt: "2026-11-01T00:00:00.000Z", general: { rubro: "Bebés", perfiles },
  productos: { p1: { elementos: { publico: "Mamás de 25 a 40", problema: "Poco espacio", solucion: "Se pliega" }, angulos: ["Ahorra espacio", "Duerme mejor", "Crece con él"].map((nombre, i) => ({ id: `a${i}`, nombre, linea: nombre, publico: "frio" })) } },
};
const CATALOGO = [{ id: "p1", nombre: "Cuna", activo: true }];
const plan = (valor, extra = {}) => planDelCiclo({ negocio: { ...NEGOCIO, presupuesto: { valor, origen: "cliente" } }, manual: {}, mes: "2026-12", cliente: { nombre: "C" }, estudio: ESTUDIO, catalogo: CATALOGO, ...extra });
const tamanos = (chicos) => ({ leidoAt: "2026-12-28", fallo: "", porId: Object.fromEntries(PUBLICOS_CICLO.map((p) => [p.id, chicos.includes(p.id) ? { existe: true, chico: true, dicho: "menos de 1.000 personas" } : { existe: false, chico: false, dicho: "todavía no existe en la cuenta" }])) });

describe("el plan decide con lo que hay", () => {
  it("un público que Meta dice pequeño quita su campaña y reparte el dinero; uno que no existe, no", () => {
    const ids = (p) => p.campanas.map((c) => c.id);
    expect(ids(plan(3000, { tamanos: tamanos([]) }))).toContain("ascension");
    const p = plan(3000, { tamanos: tamanos(["clientes", "compradores-180"]) });
    expect(ids(p)).not.toContain("ascension");
    expect(ids(p)).toContain("presentacion");
    expect(p.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(3000, 1);
    expect(p.avisos.find((a) => a.codigo === "publico-chico").texto).toMatch(/menos de unas 1\.000/);
  });

  it("reparte los anuncios entre los tipos de cliente, y primero los desatendidos", () => {
    const p = plan(3000, { desatendidas: ["Papá"] });
    expect(p.personas).toHaveLength(3);
    expect(p.personas[0]).toMatchObject({ nombre: "Papá", desatendida: true });
    expect(new Set(p.campanas[0].personasHuecos.map((x) => x.nombre)).size).toBeGreaterThan(1);
  });

  it("un conjunto por idea con historial y dinero; a mano se apaga; y al borrador llega cada anuncio en el suyo", () => {
    const p = plan(3000);
    const c = p.campanas[0];
    expect(c.porIdea).toBe(true);
    expect(c.conjuntos.length).toBeGreaterThan(1);
    expect(huecosDeCampana(c)).toBeLessThanOrEqual(12);
    const { borrador: b } = borradorDelPlan({ ...c, anuncios: Array.from({ length: huecosDeCampana(c) }, (_, i) => ({ n: i + 1, slot: `presentacion:a${i + 1}` })) }, { hoy: HOY, publicos: [] });
    const repartidos = b.conjuntos.map((_, i) => anunciosDelConjunto(b, i));
    expect(repartidos.flat().sort((x, y) => x - y)).toEqual(b.anuncios.map((_, i) => i));
    expect(b.anuncios[0].idea).toBe(ideaDelHueco(c, 0));
    expect(plan(3000, { ajustes: { porIdea: false } }).campanas[0].porIdea).toBeFalsy();
    expect(plan(800).campanas[0].porIdea).toBeFalsy();
  });
});

describe("un lote de piezas → un borrador, sin publicarlas", () => {
  const pieza = (i, angulo = "") => ({ claves: [`clientes/c1/${i}.png`], angulo, textos: [`Texto ${i}`, `Otro ${i}`], titulos: [`T${i}`] });
  it("cada pieza un anuncio con todos sus textos; con ideas completas, un conjunto por idea; el presupuesto va vacío", () => {
    const { borrador: b, avisos } = borradorDeLote([1, 2, 3, 4, 5, 6].map((i) => pieza(i, i <= 3 ? "Ahorra espacio" : "Duerme mejor")), { hoy: HOY });
    expect(b.conjuntos.map((c) => c.nombre)).toEqual(["Idea · Ahorra espacio", "Idea · Duerme mejor"]);
    expect(b.conjuntos.map((_, i) => anunciosDelConjunto(b, i))).toEqual([[0, 1, 2], [3, 4, 5]]);
    expect(b.anuncios[0]).toMatchObject({ texto: "Texto 1", textos: ["Otro 1"], titulo: "T1", piezaClave: "clientes/c1/1.png", medio: null });
    expect(b.conjuntos.every((c) => c.presupuesto.monto === "")).toBe(true);
    expect(avisos.join(" ")).toMatch(/presupuesto va vacío/);
  });

  it("sin ideas completas van juntas, y nunca más de seis por conjunto ni más de doce", () => {
    expect(borradorDeLote([pieza(1, "A"), pieza(2, "B")], { hoy: HOY }).borrador.conjuntos).toHaveLength(1);
    const { borrador: b, avisos } = borradorDeLote(Array.from({ length: 14 }, (_, i) => pieza(i)), { hoy: HOY });
    expect(b.anuncios).toHaveLength(12);
    for (const i of b.conjuntos.keys()) expect(anunciosDelConjunto(b, i).length).toBeLessThanOrEqual(MAX_ANUNCIOS_CONJUNTO);
    expect(avisos[0]).toMatch(/quedaron fuera las últimas 2/);
    expect(() => borradorDeLote([], {})).toThrow(/al menos una pieza/);
  });

  it("un carrusel sube tarjeta a tarjeta; lo del Estudio llega con sus textos de anuncio", () => {
    const p = piezaDeLote({ title: "Cuna", angulo: "a1", descripcion: "Caption", anuncio: { textos: ["A", "B"], titulos: ["T"], descripcion: "D" }, medios: [{ src: "/api/media/clientes/c1/1.png" }, { src: "/api/media/clientes/c1/2.png" }] });
    expect(p).toMatchObject({ claves: ["clientes/c1/1.png", "clientes/c1/2.png"], textos: ["A", "B"], descripciones: ["D"] });
    let { borrador: b } = borradorDeLote([p], { hoy: HOY });
    expect(b.anuncios[0].formato).toBe("carrusel");
    const faltan = piezasPorSubir(b);
    expect(faltan).toHaveLength(2);
    for (const x of faltan) b = conMedioSubido(b, x, { ...IMG, clave: x.clave });
    expect(piezasPorSubir(b)).toEqual([]);
  });
});
