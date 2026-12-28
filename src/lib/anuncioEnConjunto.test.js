import { describe, it, expect } from "vitest";
import {
  contextoDelConjunto, gastoDelContexto, nombreDelAnuncio, borradorDeUnAnuncio, validarAnuncioSuelto, revisionDelAnuncio,
  rojosDelAnuncio, cuerposDelAnuncio, resumenDeAgregar, avisoDeAgregado, cuentaDelEnlace, clienteDeLaCuenta,
} from "./anuncioEnConjunto.js";
import { validarBorrador, ESTADO_AL_CREAR, ENLACE_WHATSAPP } from "./anuncios.js";

// Lo que devuelve Meta de un conjunto (según su documentación: aquí nada habla con Meta de verdad).
const conjuntoWeb = (extra = {}) => ({
  id: "901", name: "Intereses", account_id: "111", status: "ACTIVE", destination_type: "WEBSITE", daily_budget: "667",
  campaign: { id: "800", name: "Dcasa · Ventas", objective: "OUTCOME_TRAFFIC", status: "ACTIVE" }, ...extra,
});
const conjuntoWhatsapp = (extra = {}) => conjuntoWeb({
  destination_type: "WHATSAPP", promoted_object: { page_id: "PAGINA1" },
  campaign: { id: "800", name: "Dcasa · Presentación", objective: "OUTCOME_ENGAGEMENT", status: "ACTIVE" }, ...extra,
});
const anuncio = (extra = {}) => ({
  formato: "unico", nombre: "", texto: "El sofá que se vuelve cama. Entra y míralo.", titulo: "Sofá cama", descripcion: "",
  medio: { clave: "clientes/c1/a.jpg", tipo: "imagen", hash: "HASH1" }, enlace: "https://dcasa.pa/sofa", boton: "SHOP_NOW", tarjetas: [], ...extra,
});
const HECHOS = { estadoCuenta: 1, pago: true, pagina: true, instagram: true, whatsapp: true, catalogo: [], enlaces: { "https://dcasa.pa/sofa": { ok: true, estado: 200 } } };

describe("lo que se lee del conjunto", () => {
  it("un conjunto a la web: objetivo de su campaña, destino web y de quién sale el dinero", () => {
    const c = contextoDelConjunto(conjuntoWeb());
    expect(c).toMatchObject({ conjunto: { id: "901", nombre: "Intereses", enPausa: false }, campana: { id: "800", nombre: "Dcasa · Ventas" }, objetivo: "OUTCOME_TRAFFIC", destino: "web", motivoNo: "" });
    expect(c.presupuesto).toEqual({ diario: "667", total: null, de: "conjunto" });
    expect(gastoDelContexto(c, "USD")).toMatch(/6,67.*al día$/);
  });

  it("un conjunto a WhatsApp: destino whatsapp y la página que anuncia", () => {
    const c = contextoDelConjunto(conjuntoWhatsapp());
    expect(c).toMatchObject({ destino: "whatsapp", paginaId: "PAGINA1", motivoNo: "" });
  });

  it("con el presupuesto en la campaña, lo dice", () => {
    const c = contextoDelConjunto(conjuntoWeb({ daily_budget: undefined, campaign: { id: "800", name: "C", objective: "OUTCOME_SALES", status: "PAUSED", lifetime_budget: "10000" } }));
    expect(c.presupuesto.de).toBe("campana");
    expect(c.campana.enPausa).toBe(true);
    expect(gastoDelContexto(c, "USD")).toMatch(/100.*en total \(el de la campaña/);
  });

  it("una campaña de antes de ODAX se lee con su objetivo de hoy", () => {
    expect(contextoDelConjunto(conjuntoWeb({ campaign: { id: "1", name: "Vieja", objective: "LINK_CLICKS" } })).objetivo).toBe("OUTCOME_TRAFFIC");
  });

  it("lo que el calendario no sabe armar lo dice, y no se inventa un destino", () => {
    expect(contextoDelConjunto(conjuntoWeb({ destination_type: "MESSENGER" })).motivoNo).toMatch(/Messenger.*Administrador de anuncios/);
    expect(contextoDelConjunto(conjuntoWeb({ destination_type: "ON_AD" })).motivoNo).toMatch(/formulario/);
    expect(contextoDelConjunto(conjuntoWeb({ campaign: { id: "1", name: "App", objective: "OUTCOME_APP_PROMOTION" } })).motivoNo).toMatch(/objetivo/);
    // WhatsApp con un objetivo que la creación de campañas no arma a WhatsApp.
    expect(contextoDelConjunto(conjuntoWhatsapp({ campaign: { id: "1", name: "L", objective: "OUTCOME_LEADS" } })).motivoNo).toMatch(/WhatsApp/);
    // Sin destino declarado (reconocimiento) o a la publicación (interacción): se arman como un anuncio con enlace.
    expect(contextoDelConjunto(conjuntoWeb({ destination_type: undefined })).motivoNo).toBe("");
    expect(contextoDelConjunto(conjuntoWeb({ destination_type: "ON_POST" })).motivoNo).toBe("");
  });
});

describe("validar un anuncio suelto: las mismas reglas del asistente", () => {
  const web = contextoDelConjunto(conjuntoWeb());
  const whatsapp = contextoDelConjunto(conjuntoWhatsapp());

  it("un anuncio completo no tiene nada pendiente, a la web y a WhatsApp", () => {
    expect(validarAnuncioSuelto(anuncio(), web)).toEqual([]);
    expect(validarAnuncioSuelto(anuncio({ enlace: "", boton: "" }), whatsapp)).toEqual([]);
  });

  it("a la web pide enlace y botón; a WhatsApp no", () => {
    const sinEnlace = anuncio({ enlace: "" });
    expect(validarAnuncioSuelto(sinEnlace, web).map((e) => e.campo)).toEqual(["enlace"]);
    expect(validarAnuncioSuelto(sinEnlace, whatsapp)).toEqual([]);
  });

  it("sin pieza o sin texto, lo dice sin el «Anuncio 1:» de las campañas con varios", () => {
    const e = validarAnuncioSuelto(anuncio({ medio: null, texto: "" }), web);
    expect(e.map((x) => x.campo)).toEqual(["medio", "texto"]);
    expect(e[0].mensaje).toBe("Escoge una imagen o un video.");
  });

  it("son exactamente los errores del paso 3 de `validarBorrador` sobre el mismo anuncio (no hay reglas propias)", () => {
    for (const a of [anuncio({ medio: { clave: "x", tipo: "video", videoId: "7", listo: false } }), anuncio({ formato: "carrusel", tarjetas: [{ medio: null }] }), anuncio({ texto: "x".repeat(700) }), anuncio({ boton: "NADA" })]) {
      const delAsistente = validarBorrador(borradorDeUnAnuncio(a, web)).filter((e) => e.paso === 3).map((e) => e.mensaje);
      expect(delAsistente.length).toBeGreaterThan(0);
      expect(validarAnuncioSuelto(a, web).map((e) => e.mensaje)).toEqual(delAsistente);
    }
  });

  it("algo que no es un anuncio no revienta: le falta todo", () => {
    expect(validarAnuncioSuelto(null, web).length).toBeGreaterThan(0);
    expect(validarAnuncioSuelto("hola", web).length).toBeGreaterThan(0);
  });
});

describe("la revisión antes de publicar de un anuncio suelto", () => {
  const web = contextoDelConjunto(conjuntoWeb());
  const whatsapp = contextoDelConjunto(conjuntoWhatsapp());
  const revisar = (a, contexto = web, extra = {}) => revisionDelAnuncio({ anuncio: a, contexto, moneda: "USD", hoy: "2026-12-28", hechos: HECHOS, ahora: new Date("2026-12-28T15:00:00Z"), ...extra });
  const punto = (r, id) => r.puntos.find((p) => p.id === id);

  it("limpio: se puede subir, sin puntos de la campaña (fechas, presupuesto, categoría)", () => {
    const r = revisar(anuncio());
    expect(r.puedeSubir).toBe(true);
    expect(r.cuenta.rojo).toBe(0);
    expect(r.puntos.every((p) => ["anuncio", "destino", "cuenta"].includes(p.grupo))).toBe(true);
    expect(punto(r, "categoria")).toBeUndefined();
    expect(punto(r, "completo")).toBeUndefined();
    expect(punto(r, "enlace:0")).toMatchObject({ luz: "verde", grupo: "destino" });
    // Lo escrito dentro de la imagen no se puede leer: nunca en verde.
    expect(punto(r, "piezas").luz).toBe("manual");
    expect(r.resumen).toMatch(/en verde/);
  });

  it("lo que le falta al anuncio sale en rojo entre los puntos del anuncio; lo que le faltaría a una campaña, no", () => {
    const r = revisar(anuncio({ texto: "" }));
    expect(r.puedeSubir).toBe(false);
    const faltas = r.puntos.filter((p) => p.id.startsWith("falta:"));
    expect(faltas).toHaveLength(1);
    expect(faltas[0]).toMatchObject({ luz: "rojo", grupo: "anuncio", titulo: "Escribe el texto del anuncio." });
    expect(r.resumen).toMatch(/1 en rojo: escribe el texto del anuncio/);
  });

  it("una frase que habla de quien lee va en rojo; dada por revisada, pasa a amarillo y deja subir", () => {
    const a = anuncio({ texto: "¿Tienes sobrepeso? Entra y mira el plan." });
    const r = revisar(a);
    expect(punto(r, "personal:0")).toMatchObject({ luz: "rojo", aceptable: true });
    expect(rojosDelAnuncio(r).map((p) => p.id)).toEqual(["personal:0"]);
    const visto = revisar(a, web, { revisados: ["personal:0"] });
    expect(punto(visto, "personal:0")).toMatchObject({ luz: "amarillo", aceptado: true });
    expect(visto.puedeSubir).toBe(true);
  });

  it("un enlace que da error va en rojo: no se sube", () => {
    const r = revisar(anuncio(), web, { hechos: { ...HECHOS, enlaces: { "https://dcasa.pa/sofa": { ok: false, estado: 404 } } } });
    expect(punto(r, "enlace:0").luz).toBe("rojo");
    expect(r.puedeSubir).toBe(false);
  });

  it("a WhatsApp mira el número de la página, no enlaces; y una cuenta cerrada no deja subir", () => {
    const r = revisar(anuncio({ enlace: "", boton: "", texto: "El sofá que se vuelve cama. Escríbenos." }), whatsapp);
    expect(punto(r, "whatsapp").luz).toBe("verde");
    expect(punto(r, "enlace:0")).toBeUndefined();
    const cerrada = revisar(anuncio(), web, { hechos: { ...HECHOS, estadoCuenta: 101 } });
    expect(punto(cerrada, "cuenta").luz).toBe("rojo");
  });

  it("sin hechos, lo que no se sabe queda «revísalo tú», nunca en verde", () => {
    const r = revisionDelAnuncio({ anuncio: anuncio(), contexto: web, hechos: {} });
    expect(punto(r, "enlace:0").luz).toBe("manual");
    expect(punto(r, "cuenta").luz).toBe("manual");
  });
});

describe("los parámetros para Meta", () => {
  const web = contextoDelConjunto(conjuntoWeb());
  const whatsapp = contextoDelConjunto(conjuntoWhatsapp());

  it("el anuncio nace en pausa, en el conjunto, con su creativo; no hay forma de pedir otro estado", () => {
    const c = cuerposDelAnuncio(anuncio({ nombre: "Sofá · foto nueva" }), web, { paginaId: "PAGINA1", instagramId: "IG1", hoy: "2026-12-28" });
    expect(c.nombre).toBe("Sofá · foto nueva");
    expect(c.anuncio("9020")).toEqual({ name: "Sofá · foto nueva", adset_id: "901", creative: '{"creative_id":"9020"}', status: ESTADO_AL_CREAR });
    expect(cuerposDelAnuncio(anuncio({ status: "ACTIVE", estado: "ACTIVE" }), web, { paginaId: "P" }).anuncio("1").status).toBe("PAUSED");
  });

  it("el creativo a la web: enlace, botón, página, Instagram, etiquetas de seguimiento y los retoques de Meta apagados", () => {
    const { creativo } = cuerposDelAnuncio(anuncio({ nombre: "Foto nueva" }), web, { paginaId: "PAGINA1", instagramId: "IG1" });
    expect(creativo.name).toBe("Foto nueva");
    const historia = JSON.parse(creativo.object_story_spec);
    expect(historia).toMatchObject({ page_id: "PAGINA1", instagram_user_id: "IG1" });
    expect(historia.link_data).toMatchObject({ image_hash: "HASH1", link: "https://dcasa.pa/sofa", message: anuncio().texto, name: "Sofá cama", call_to_action: { type: "SHOP_NOW", value: { link: "https://dcasa.pa/sofa" } } });
    expect(creativo.url_tags).toBe("utm_source=meta&utm_medium=anuncio&utm_campaign=dcasa-ventas&utm_content=foto-nueva");
    expect(JSON.parse(creativo.degrees_of_freedom_spec).creative_features_spec.image_touchups).toEqual({ enroll_status: "OPT_OUT" });
    // El reintento del servidor, si Meta rechaza esa parte.
    expect(cuerposDelAnuncio(anuncio(), web, { paginaId: "P", conRetoques: true }).creativo.degrees_of_freedom_spec).toBeUndefined();
  });

  it("a WhatsApp: el botón de mensaje y la dirección de WhatsApp, sin etiquetas; el video con su miniatura", () => {
    const video = anuncio({ enlace: "", boton: "", medio: { clave: "c/v.mp4", tipo: "video", videoId: "7001", listo: true } });
    const { creativo } = cuerposDelAnuncio(video, whatsapp, { paginaId: "PAGINA1", miniatura: "https://scontent.fbcdn.net/t.jpg" });
    const historia = JSON.parse(creativo.object_story_spec);
    expect(historia.instagram_user_id).toBeUndefined();
    expect(historia.video_data).toMatchObject({ video_id: "7001", image_url: "https://scontent.fbcdn.net/t.jpg", call_to_action: { type: "WHATSAPP_MESSAGE" } });
    expect(creativo.url_tags).toBeUndefined();
    const imagen = JSON.parse(cuerposDelAnuncio(anuncio({ enlace: "" }), whatsapp, { paginaId: "P" }).creativo.object_story_spec);
    expect(imagen.link_data.link).toBe(ENLACE_WHATSAPP);
  });

  it("sin nombre, uno que dice de dónde salió: nuevo, o el del que reemplaza", () => {
    expect(nombreDelAnuncio({}, { hoy: "2026-12-28" })).toBe("Anuncio nuevo · 2026-12-28");
    expect(nombreDelAnuncio({ nombre: "  " }, { reemplazaA: { id: "9", nombre: "Testimonio" }, hoy: "2026-12-28" })).toBe("Testimonio · nuevo 2026-12-28");
    expect(nombreDelAnuncio({ nombre: " Mío " }, { reemplazaA: { nombre: "Testimonio" } })).toBe("Mío");
    expect(cuerposDelAnuncio(anuncio(), web, { paginaId: "P", reemplazaA: { id: "9", nombre: "Testimonio" }, hoy: "2026-12-28" }).nombre).toBe("Testimonio · nuevo 2026-12-28");
  });
});

describe("lo que se confirma y lo que se avisa", () => {
  const contexto = contextoDelConjunto(conjuntoWeb());

  it("en pausa: dice dónde se crea y que no gasta", () => {
    expect(resumenDeAgregar({ contexto })).toBe("Se crea 1 anuncio en el conjunto «Intereses» de la campaña «Dcasa · Ventas», en pausa. No gasta hasta que lo enciendas.");
  });

  it("reemplazando en pausa: se pausa el viejo, y avisa de que ninguno sale hasta encender el nuevo", () => {
    const t = resumenDeAgregar({ contexto, reemplazaA: { id: "903", nombre: "Testimonio" } });
    expect(t).toMatch(/en pausa\. No gasta hasta que lo enciendas\. Y se pausa el anuncio «Testimonio» \(no se borra\): mientras no enciendas el nuevo, ninguno de los dos sale\.$/);
  });

  it("encendiendo: dice que gasta, dentro de qué presupuesto y si algo de arriba está en pausa", () => {
    const t = resumenDeAgregar({ contexto, encender: true, gasto: gastoDelContexto(contexto, "USD") });
    expect(t).toMatch(/se ENCIENDE/);
    expect(t).toMatch(/6,67.*al día\), sin subirlo\.$/);
    expect(t).not.toMatch(/No gasta hasta que lo enciendas/);
    const pausado = resumenDeAgregar({ contexto: contextoDelConjunto(conjuntoWeb({ status: "PAUSED" })), encender: true, reemplazaA: { id: "1", nombre: "Viejo" } });
    expect(pausado).toMatch(/El conjunto está en pausa: no gasta hasta encenderlo\. Y se pausa el anuncio «Viejo» \(no se borra\)\.$/);
  });

  it("el aviso dice lo hecho y, sobre todo, lo que NO salió", () => {
    expect(avisoDeAgregado({ nombre: "Nuevo", contexto })).toBe("«Nuevo» quedó creado en pausa en «Intereses». No gasta hasta que lo enciendas.");
    expect(avisoDeAgregado({ nombre: "Nuevo", contexto, encendido: true, pidioEncender: true, reemplazo: { nombre: "Viejo", pausado: true } }))
      .toBe("«Nuevo» quedó creado y encendido en «Intereses». Meta lo revisa antes de mostrarlo. «Viejo» quedó en pausa.");
    expect(avisoDeAgregado({ nombre: "Nuevo", contexto, reemplazo: { nombre: "Viejo", pausado: false, fallo: "Meta no contestó" } }))
      .toMatch(/El nuevo quedó creado, pero «Viejo» no se pudo pausar \(Meta no contestó\): páusalo tú desde su fila\.$/);
    const sinEncender = avisoDeAgregado({ nombre: "Nuevo", contexto, pidioEncender: true, falloEncender: "sin permiso", reemplazo: { nombre: "Viejo", pausado: false } });
    expect(sinEncender).toMatch(/No se pudo encender \(sin permiso\)/);
    expect(sinEncender).toMatch(/«Viejo» sigue encendido/);
    expect(avisoDeAgregado({ nombre: "N", contexto, retoquesSinApagar: true })).toMatch(/retoques automáticos/);
  });
});

describe("de qué cliente es la fila", () => {
  it("la cuenta sale del enlace al Ads Manager, y el cliente de las cuentas asignadas", () => {
    const enlace = "https://adsmanager.facebook.com/adsmanager/manage/adsets?act=111&selected_adset_ids=901";
    expect(cuentaDelEnlace(enlace)).toBe("act_111");
    expect(cuentaDelEnlace("https://adsmanager.facebook.com/adsmanager/manage/ads?act=222")).toBe("act_222");
    expect(cuentaDelEnlace("")).toBe("");
    const cuentas = [{ externoId: "act_222", clientId: null }, { externoId: "act_111", clientId: "c1" }];
    expect(clienteDeLaCuenta(cuentas, enlace)).toBe("c1");
    expect(clienteDeLaCuenta(cuentas, "act_111")).toBe("c1");
    expect(clienteDeLaCuenta(cuentas, "act_222")).toBe("");
    expect(clienteDeLaCuenta(null, enlace)).toBe("");
  });
});
