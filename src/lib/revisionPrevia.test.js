import { describe, it, expect } from "vitest";
import { revisionPrevia, preciosEn, enlacesDelBorrador, rojosDeRevision, MS_PAGINA_LENTA } from "./revisionPrevia.js";
import { etiquetasDelAnuncio, cuerpoCreativo, sinRetoquesDeMeta } from "./anuncios.js";

const HOY = "2026-12-28";
const anuncio = (extra = {}) => ({
  formato: "unico", nombre: "", texto: "El sofá que se vuelve cama. Escríbenos y te lo llevamos.", titulo: "Sofá cama", descripcion: "",
  medio: { clave: "c/1.jpg", tipo: "imagen", hash: "abc" }, enlace: "", boton: "", tarjetas: [], ...extra,
});
const borrador = (extra = {}) => ({
  nombre: "Dcasa · Presentación", objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp", whatsapp: "50761234567", categorias: [], inicio: HOY, fin: "",
  conjuntos: [{ nombre: "Abierto", tipo: "abierto", presupuesto: { tipo: "diario", monto: 5 }, publico: { paises: ["PA"], ciudades: [], edadMin: 18, edadMax: 65, sexo: "todos", intereses: [], similares: [] } }],
  anuncios: [anuncio()], ...extra,
});
const HECHOS = { estadoCuenta: 1, pago: true, pagina: true, instagram: true, whatsapp: true, whatsappNumero: "50761234567", catalogo: [] };
const revisar = (b, hechos = HECHOS) => revisionPrevia({ borrador: b, moneda: "USD", minimoDiario: 100, hoy: HOY, hechos, ahora: new Date("2026-12-28T15:00:00Z") });
const punto = (r, id) => r.puntos.find((p) => p.id === id);

describe("la revisión antes de publicar", () => {
  it("un borrador completo y limpio: todo en verde menos lo que no se puede leer, y se puede subir", () => {
    const r = revisar(borrador());
    expect(r.puedeSubir).toBe(true);
    expect(r.cuenta.rojo).toBe(0);
    expect(r.cuenta.amarillo).toBe(0);
    // Lo escrito dentro de la imagen no se puede leer: nunca en verde.
    expect(punto(r, "piezas").luz).toBe("manual");
    expect(punto(r, "completo").luz).toBe("verde");
    expect(punto(r, "retoques")).toMatchObject({ luz: "verde" });
    expect(r.resumen).toMatch(/en verde/);
  });

  it("el número de WhatsApp: el escogido, el que no es de la página y el que falta por escoger", () => {
    const con = (whatsapp, hechos = {}) => punto(revisar(borrador({ whatsapp }), { ...HECHOS, ...hechos }), "whatsapp");
    expect(con("50761234567", { whatsappNumero: "50761234567" })).toMatchObject({ luz: "verde", titulo: "Escribirán al WhatsApp +507 6123-4567" });
    expect(con("50761234567", { whatsappNumero: "50769999999" })).toMatchObject({ luz: "amarillo", titulo: expect.stringMatching(/6123-4567, que no es el de la página/) });
    expect(con("50761234567", { whatsappNumero: "" }).luz).toBe("manual");
    // Sin número no se crea, y sale una sola vez, en rojo y con su paso.
    const sin = revisar(borrador({ whatsapp: "" }), HECHOS);
    expect(sin.puedeSubir).toBe(false);
    expect(sin.puntos.filter((x) => /número de WhatsApp/.test(`${x.titulo} ${x.texto}`))).toMatchObject([{ luz: "rojo", paso: 1 }]);
  });

  it("lo que falta sale en rojo con su paso, y no deja subir", () => {
    const r = revisar(borrador({ nombre: "", anuncios: [anuncio({ texto: "" })] }));
    expect(r.puedeSubir).toBe(false);
    const faltas = r.puntos.filter((p) => p.id.startsWith("falta:"));
    expect(faltas.map((p) => p.paso).sort()).toEqual([1, 3]);
    expect(rojosDeRevision(r)).toEqual([]);
  });

  it("una frase que habla de quien lee va en rojo; si una persona la da por revisada, pasa a amarillo", () => {
    const b = borrador({ anuncios: [anuncio({ texto: "¿Tienes sobrepeso? Escríbenos hoy mismo." })] });
    const r = revisar(b);
    expect(punto(r, "personal:0")).toMatchObject({ luz: "rojo", aceptable: true, paso: 3 });
    expect(r.puedeSubir).toBe(false);
    expect(rojosDeRevision(r)).toHaveLength(1);
    const visto = revisar({ ...b, revisados: ["personal:0"] });
    expect(punto(visto, "personal:0")).toMatchObject({ luz: "amarillo", aceptado: true });
    expect(visto.puedeSubir).toBe(true);
    // Lo que caduca («hoy») avisa, sin bloquear.
    expect(punto(r, "caduca:0").luz).toBe("amarillo");
  });

  it("un rojo de hechos no se puede aceptar", () => {
    const r = revisar({ ...borrador(), revisados: ["pagina", "cuenta"] }, { ...HECHOS, pagina: false, estadoCuenta: 2 });
    expect(punto(r, "pagina").luz).toBe("rojo");
    expect(punto(r, "cuenta").luz).toBe("rojo");
    expect(r.puedeSubir).toBe(false);
  });

  it("promesas de más, sin llamado y anuncios casi iguales: amarillo", () => {
    const r = revisar(borrador({ anuncios: [
      anuncio({ texto: "Resultados garantizados con nuestro colchón de espuma para toda la familia." }),
      anuncio({ texto: "Resultados garantizados con nuestro colchón de espuma para toda la familia" }),
    ] }));
    expect(punto(r, "promesa:0").luz).toBe("amarillo");
    expect(punto(r, "llamado:0").titulo).toMatch(/Anuncio 1: no invita a escribir/);
    expect(punto(r, "iguales:0").luz).toBe("amarillo");
    expect(r.puedeSubir).toBe(true);
  });

  it("los precios del anuncio se comparan con los productos guardados", () => {
    const catalogo = [{ nombre: "Sofá cama", precio: "$1,299.00" }, { nombre: "Mesa", precio: "450", precioPrivado: true }];
    const bien = revisar(borrador({ anuncios: [anuncio({ texto: "Sofá cama a $1,299. Escríbenos." })] }), { ...HECHOS, catalogo });
    expect(bien.puntos.some((p) => p.id.startsWith("precio"))).toBe(false);
    expect(punto(bien, "textos").texto).toMatch(/precios son los de tus productos/);
    const mal = revisar(borrador({ anuncios: [anuncio({ texto: "Sofá cama a $999 y mesa a $450. Escríbenos." })] }), { ...HECHOS, catalogo });
    expect(punto(mal, "precio:0").titulo).toMatch(/\$999/);
    expect(punto(mal, "precio-privado:0").titulo).toMatch(/no se publica/);
    // Sin productos guardados no se opina de precios.
    expect(revisar(borrador({ anuncios: [anuncio({ texto: "A $999. Escríbenos." })] })).puntos.some((p) => p.id.startsWith("precio"))).toBe(false);
  });

  it("sugiere la categoría especial y la decide una persona", () => {
    const r = revisar(borrador({ anuncios: [anuncio({ texto: "Apartamentos en venta con financiamiento. Escríbenos." })] }));
    expect(punto(r, "categoria")).toMatchObject({ luz: "amarillo", paso: 1 });
    expect(punto(r, "categoria").titulo).toMatch(/financieros.*Vivienda|Vivienda.*financieros/);
    expect(r.puedeSubir).toBe(true);
  });

  it("lo que Meta no contestó va «revísalo tú», nunca en verde; y lo que dice mal, en amarillo", () => {
    const r = revisar(borrador(), { estadoCuenta: null, pago: null, pagina: true, instagram: false, whatsapp: null });
    for (const id of ["cuenta", "pago", "whatsapp"]) expect(punto(r, id).luz).toBe("manual");
    expect(punto(r, "instagram").luz).toBe("amarillo");
    const no = revisar(borrador(), { ...HECHOS, whatsapp: false, pago: false, estadoCuenta: 9 });
    for (const id of ["cuenta", "pago", "whatsapp"]) expect(punto(no, id).luz).toBe("amarillo");
    expect(no.puedeSubir).toBe(true);
  });

  it("la página que tarda más de 5 segundos en contestar avisa (amarillo, no bloquea), diciendo qué se midió", () => {
    const url = "https://dcasa.example/sofa";
    const web = borrador({ objetivo: "OUTCOME_SALES", destino: "web", pixelId: "77", anuncios: [anuncio({ texto: "El sofá que se vuelve cama. Entra a la web.", enlace: url, boton: "SHOP_NOW" })] });
    const con = (r) => revisar(web, { ...HECHOS, enlaces: { [url]: r }, pixeles: [{ id: "77", ultimo: "2026-12-28T10:00:00Z" }] });
    const lenta = con({ ok: true, estado: 200, ms: 6400 });
    expect(punto(lenta, "enlace:0")).toMatchObject({ luz: "amarillo", titulo: "La página abre, pero tardó 6,4 segundos en contestar (dcasa.example)" });
    // Dice qué se midió: el servidor, no lo que tarda en verse en un teléfono.
    expect(punto(lenta, "enlace:0").texto).toMatch(/lo que tardó el servidor de la página en contestar, medido desde aquí: no lo que tarda en verse entera en un teléfono/);
    expect(lenta.puedeSubir).toBe(con({ ok: true, estado: 200, ms: 800 }).puedeSubir);
    // Hasta 5 segundos (o sin el dato), verde como siempre.
    expect(punto(con({ ok: true, estado: 200, ms: 5000 }), "enlace:0")).toMatchObject({ luz: "verde", titulo: "La página abre (dcasa.example)" });
    expect(punto(con({ ok: true, estado: 200 }), "enlace:0").luz).toBe("verde");
    // No contestó en el tope: no se sabe si abre, pero sí que tarda.
    const agotada = con({ ok: null, estado: 0, agotado: true, ms: 6000 });
    expect(punto(agotada, "enlace:0")).toMatchObject({ luz: "amarillo", titulo: "La página no contestó en 6 segundos (dcasa.example)" });
    expect(punto(agotada, "enlace:0").texto).toMatch(/^No se sabe si abre\./);
    expect(MS_PAGINA_LENTA).toBe(5000);
  });

  it("a la web: el enlace que no abre va en rojo, el que no se pudo abrir «ábrelo tú», y el píxel callado avisa", () => {
    const web = (enlace) => borrador({
      objetivo: "OUTCOME_SALES", destino: "web", pixelId: "77",
      anuncios: [anuncio({ texto: "El sofá que se vuelve cama. Entra a la web.", enlace, boton: "SHOP_NOW" })],
    });
    const url = "https://dcasa.example/sofa";
    const roto = revisar(web(url), { ...HECHOS, enlaces: { [url]: { ok: false, estado: 404 } }, pixeles: [{ id: "77", ultimo: "2026-12-28T10:00:00Z" }] });
    expect(punto(roto, "enlace:0")).toMatchObject({ luz: "rojo" });
    expect(punto(roto, "pixel").luz).toBe("verde");
    expect(punto(roto, "seguimiento").luz).toBe("verde");
    expect(roto.puedeSubir).toBe(false);
    const sinSaber = revisar(web(url), { ...HECHOS, enlaces: {}, pixeles: [{ id: "77", ultimo: "2026-12-20T10:00:00Z" }] });
    expect(punto(sinSaber, "enlace:0").luz).toBe("manual");
    expect(punto(sinSaber, "pixel")).toMatchObject({ luz: "amarillo" });
    expect(punto(sinSaber, "pixel").titulo).toMatch(/8 días/);
    expect(revisar(web(url), { ...HECHOS, enlaces: { [url]: { ok: true, estado: 200 } }, pixeles: null }).puntos.find((p) => p.id === "pixel").luz).toBe("manual");
    expect(punto(revisar({ ...web(url), retoques: "meta" }, HECHOS), "retoques").luz).toBe("amarillo");
  });
});

describe("las piezas sueltas", () => {
  it("lee precios con miles y decimales", () => {
    expect(preciosEn("A $1,299.50, o B/. 25 y US$ 40; antes 1.299,50 no cuenta sin signo")).toEqual([1299.5, 25, 40]);
    expect(preciosEn("$1.299")).toEqual([1299]);
    expect(preciosEn("sin precios")).toEqual([]);
  });

  it("las etiquetas de seguimiento: campaña y anuncio, sin tildes; nada a WhatsApp ni si el enlace ya trae las suyas", () => {
    const web = borrador({ nombre: "Dcasa · Presentación · Dic", objetivo: "OUTCOME_TRAFFIC", destino: "web" });
    expect(etiquetasDelAnuncio(web, anuncio({ nombre: "Sofá cama", enlace: "https://a.example/1" }), 0))
      .toBe("utm_source=meta&utm_medium=anuncio&utm_campaign=dcasa-presentacion-dic&utm_content=sofa-cama");
    expect(etiquetasDelAnuncio(web, anuncio({ enlace: "https://a.example/?utm_source=boletin" }), 0)).toBe("");
    expect(etiquetasDelAnuncio(borrador(), anuncio({ enlace: "https://a.example/1" }), 0)).toBe("");
  });

  it("el creativo sale con sus etiquetas y con los retoques de Meta apagados, salvo que se pida lo contrario", () => {
    const web = borrador({ objetivo: "OUTCOME_TRAFFIC", destino: "web", anuncios: [anuncio({ enlace: "https://a.example/1", boton: "LEARN_MORE" })] });
    const c = cuerpoCreativo(web, { paginaId: "1" });
    expect(c.url_tags).toMatch(/^utm_source=meta&utm_medium=anuncio&utm_campaign=dcasa-presentacion&utm_content=anuncio-1$/);
    const spec = JSON.parse(c.degrees_of_freedom_spec).creative_features_spec;
    expect(spec.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
    expect(spec.text_optimizations).toEqual({ enroll_status: "OPT_OUT" });
    expect(Object.values(spec).every((v) => v.enroll_status === "OPT_OUT")).toBe(true);
    expect(spec.video_auto_crop).toBeUndefined();
    expect(Object.keys(sinRetoquesDeMeta({ formato: "unico", medio: { tipo: "video" } }).creative_features_spec)).toContain("video_auto_crop");
    // A WhatsApp no hay enlace que etiquetar; «los que Meta decida» y el reintento del servidor no mandan nada.
    expect(cuerpoCreativo(borrador(), { paginaId: "1" }).url_tags).toBeUndefined();
    expect(cuerpoCreativo({ ...web, retoques: "meta" }, { paginaId: "1" }).degrees_of_freedom_spec).toBeUndefined();
    expect(cuerpoCreativo(web, { paginaId: "1", conRetoques: true }).degrees_of_freedom_spec).toBeUndefined();
  });

  it("los enlaces distintos de un borrador a la web (ninguno si va a WhatsApp)", () => {
    expect(enlacesDelBorrador(borrador())).toEqual([]);
    const b = borrador({ objetivo: "OUTCOME_TRAFFIC", destino: "web", anuncios: [
      anuncio({ enlace: "https://a.example/1" }),
      anuncio({ formato: "carrusel", enlace: "https://a.example/1", tarjetas: [{ enlace: "https://a.example/2" }, { enlace: "" }] }),
    ] });
    expect(enlacesDelBorrador(b)).toEqual(["https://a.example/1", "https://a.example/2"]);
  });
});
