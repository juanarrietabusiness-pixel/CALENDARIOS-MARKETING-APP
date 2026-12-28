import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { revisar, alertasGraves, VEREDICTOS, METRICAS_Q2, ACCION_OFERTA } from "./tresQ.js";
import { alertasDelPixel, alertasDeEventosDelPixel, ritmoDeGasto } from "./alertas3q.js";
import { ACCION_MENSAJE } from "./anuncios.js";
import {
  ACCIONES_CONSEJO, VEREDICTOS_CONSEJO, ALERTAS_CONSEJO, PASOS_CONSEJO, pasosDelConsejo, pasosDeAlerta, resolverPaso, rutaDe,
  enlaceEventos, esPasoHacedero, fechaLarga, antesDePausar, unicoEnLaRevision, DIAS_PARA_VOLVER,
} from "./consejos3q.js";

const fuente = (archivo) => readFileSync(new URL(archivo, import.meta.url), "utf8");
const TRESQ = fuente("./tresQ.js");
const ALERTAS = fuente("./alertas3q.js");
const CTX = { slug: "cafe-humo", cuenta: "act_111", hoy: "2026-12-28", negocio: { tipo: "productos", destino: "whatsapp" } };

const acciones = (a) => Object.entries(a).map(([action_type, value]) => ({ action_type, value: String(value) }));
const fila = ({ gasto = 60, conv = 60, unicos = 100, freq = null, imp = 8000, a = null } = {}) => ({
  spend: String(gasto), impressions: String(imp), reach: "4000", clicks: "150", ctr: "2", unique_inline_link_clicks: String(unicos),
  ...(freq != null ? { frequency: String(freq) } : {}), actions: a ? acciones(a) : acciones({ [ACCION_MENSAJE]: conv }),
});
const tres = (f30, f14, f7) => ({ 30: f30, 14: f14 ?? f30, 7: f7 ?? f30 });
const NUMEROS = { conversacion: { objetivo: 1, equilibrio: 3 }, compra: { objetivo: 20, equilibrio: 40 } };
const campana = ({ id = "800", objetivo = "OUTCOME_ENGAGEMENT", i, conjunto = {}, anuncios = [{}], ...resto } = {}) => ({
  id, nombre: `Café · Evaluación · ${id}`, objetivo, estado: "ACTIVE", status: "ACTIVE", i: i ?? tres(fila()),
  conjuntos: [{ id: `${id}1`, nombre: "Intereses", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, i: i ?? tres(fila()), ...conjunto }],
  anuncios: anuncios.map((a, n) => ({ id: `${id}${n + 2}`, nombre: `Anuncio ${n + 1}`, conjuntoId: `${id}1`, estado: "ACTIVE", status: "ACTIVE", i: i ?? tres(fila()), ...a })),
  ...resto,
});

describe("el mapa único: nada de lo que aconsejan tresQ.js y alertas3q.js queda sin botón ni paso", () => {
  it("toda acción `ir` que emite tresQ.js tiene su paso (y las que van sin `ir`, por su id)", () => {
    const irs = [...new Set([...TRESQ.matchAll(/\bir: "([a-z]*)"/g)].map((m) => m[1]))];
    expect(irs).toEqual(expect.arrayContaining(["anuncios", "ganchos", "video", "adsmanager", ""]));
    for (const ir of irs.filter(Boolean)) {
      expect(ACCIONES_CONSEJO[ir], `la acción ir: "${ir}" de tresQ.js no tiene paso en ACCIONES_CONSEJO`).toBeTruthy();
      expect(PASOS_CONSEJO[ACCIONES_CONSEJO[ir]]).toBeTruthy();
    }
    // Las que no dicen a dónde ir (`ir: ""`) se resuelven por su id.
    const sinIr = [...TRESQ.matchAll(/id: "([a-z-]+)"[^}\n]*\bir: ""/g)].map((m) => m[1]);
    expect(sinIr).toContain(ACCION_OFERTA.id);
    for (const id of sinIr) expect(ACCIONES_CONSEJO[id], `la acción «${id}» (sin \`ir\`) no tiene paso en ACCIONES_CONSEJO`).toBeTruthy();
    // Y las de cada métrica de la Q2, una por una, resuelven a algo que se puede hacer.
    for (const [id, m] of Object.entries(METRICAS_Q2)) {
      const paso = resolverPaso(ACCIONES_CONSEJO[m.ir || id], { ...CTX, accion: { ir: m.ir, pide: "Algo" }, enlace: "https://adsmanager.facebook.com/x" });
      expect(esPasoHacedero(paso), `la métrica «${id}» (ir: "${m.ir}") no acaba en un paso`).toBe(true);
    }
  });

  it("todo veredicto tiene sus pasos, y todos existen en el catálogo", () => {
    for (const id of Object.keys(VEREDICTOS)) {
      expect(VEREDICTOS_CONSEJO[id], `el veredicto «${id}» no tiene pasos en VEREDICTOS_CONSEJO`).toBeTruthy();
      for (const p of VEREDICTOS_CONSEJO[id]) expect(p === "acciones" || Boolean(PASOS_CONSEJO[p]), `«${p}» (de «${id}») no es un paso`).toBe(true);
    }
    expect(Object.keys(VEREDICTOS_CONSEJO).sort()).toEqual(Object.keys(VEREDICTOS).sort());
  });

  it("todo tipo de alerta de alertas3q.js y de lo grave de tresQ.js tiene sus pasos, y resuelven a algo que se puede hacer", () => {
    const deAlertas = [...ALERTAS.matchAll(/^.*\bclave: .*\btipo: "([a-z-]+)"/gm)].map((m) => m[1]);
    const graves = TRESQ.slice(TRESQ.indexOf("export function alertasGraves"));
    const deGraves = [...graves.slice(0, graves.indexOf("\n}\n")).matchAll(/\btipo: "([a-z-]+)"/g)].map((m) => m[1]);
    const tipos = [...new Set([...deAlertas, ...deGraves])];
    expect(tipos).toEqual(expect.arrayContaining(["ritmo", "destino-roto", "destino-cae", "cpm", "cansado", "formato", "pixel-sin", "pixel-callado", "pixel-sin-compras", "pixel-evento", "sin-gasto", "rechazado", "sin-resultado"]));
    for (const tipo of tipos) {
      expect(ALERTAS_CONSEJO[tipo], `la alerta «${tipo}» no tiene pasos en ALERTAS_CONSEJO`).toBeTruthy();
      // Con todo lo que puede faltar: sin cliente, sin cuenta, sin día. Siempre queda al menos un paso.
      for (const ctx of [CTX, { ...CTX, slug: "" }, {}]) {
        for (const alerta of [{ tipo, campanaId: "800", campana: "Café", canal: "whatsapp" }, { tipo, nivel: "cuenta", semaforo: { id: "sana" } }, { tipo, semaforo: { id: "sin-datos" } }]) {
          const pasos = pasosDeAlerta(alerta, ctx);
          expect(pasos.some(esPasoHacedero), `la alerta «${tipo}» se queda sin botón ni paso (${JSON.stringify(ctx)})`).toBe(true);
        }
      }
    }
    // Un tipo que aún no esté en la tabla tampoco se queda sin salida.
    expect(pasosDeAlerta({ tipo: "uno-nuevo" }, CTX).some(esPasoHacedero)).toBe(true);
  });

  it("cada fila que sale de `revisar()` —campañas, conjuntos y anuncios, en todos los veredictos— acaba en un paso", () => {
    const casos = [
      campana({ id: "801" }), // sana
      campana({ id: "802", i: tres(fila({ gasto: 200, conv: 20, unicos: 400 })) }), // cara: apagar
      campana({ id: "803", i: tres(fila({ gasto: 30, conv: 0, unicos: 80 })) }), // clics y nada
      campana({ id: "804", i: tres(fila({ gasto: 60, conv: 40, unicos: 100, freq: 5 })) }), // se cansa
      campana({ id: "805", i: tres(fila({ gasto: 60, conv: 200 })) }), // muy barata: escalar o duplicar
      campana({ id: "806", i: tres(fila({ gasto: 0.5, conv: 0, unicos: 2, imp: 100 })) }), // sin gasto apenas
      campana({ id: "807", i: tres(fila({ gasto: 60, conv: 60 }), fila({ gasto: 30, conv: 10 }), fila({ gasto: 20, conv: 4 })) }), // la semana empeora
      campana({ id: "808", objetivo: "OUTCOME_SALES", i: tres(fila({ gasto: 90, unicos: 400, a: { link_click: 420, landing_page_view: 300, add_to_cart: 27 } })) }), // la web sin compras
      campana({ id: "809", conjunto: { aprendizaje: "LEARNING" }, creada: "2026-12-26T00:00:00Z" }), // aprendiendo
    ];
    const vistos = new Set();
    for (const numeros of [NUMEROS, null]) {
      const r = revisar(casos, { numeros, hoy: CTX.hoy, cuenta: CTX.cuenta, destino: "ambos" });
      for (const c of r.campanas) {
        for (const [nivel, x] of [["campana", c], ...c.conjuntos.map((s) => ["conjunto", s]), ...c.anuncios.map((a) => ["anuncio", a])]) {
          vistos.add(x.veredicto.id);
          const pasos = pasosDelConsejo(x, { ...CTX, campana: c, nivel });
          if (x.veredicto.heredado) { expect(pasos).toEqual([]); continue; }
          expect(pasos.some(esPasoHacedero), `«${x.veredicto.id}» (${nivel}) se queda sin botón ni paso`).toBe(true);
          // Cada acción de su Q3 tiene su paso entre ellos.
          for (const a of x.veredicto.acciones ?? []) {
            expect(pasos.some((p) => p.accion?.id === a.id || p.id === ACCIONES_CONSEJO[a.ir || a.id]), `la acción «${a.id}» de «${x.veredicto.id}» no tiene botón`).toBe(true);
          }
          // Y sin cliente ni cuenta (una pantalla que no los pase) sigue habiendo qué hacer.
          expect(pasosDelConsejo({ ...x, enlace: "" }, { hoy: CTX.hoy, nivel }).some(esPasoHacedero)).toBe(true);
        }
      }
    }
    // Los casos recorren de verdad los consejos que antes no tenían botón.
    expect([...vistos]).toEqual(expect.arrayContaining(["mejorar", "apagar", "renovar", "sano", "vigilar", "espera", "pronto", "escalar", "completar"]));
    // Y cada veredicto, puesto a mano, también.
    for (const id of Object.keys(VEREDICTOS)) {
      const x = { id: "901", nivel: "conjunto", enlace: "", veredicto: { id, acciones: [ACCION_OFERTA], sugerencia: { diarioActual: 10, diarioNuevo: 12 } }, ventanas: {} };
      expect(pasosDelConsejo(x, CTX).some(esPasoHacedero), `«${id}» se queda sin botón ni paso`).toBe(true);
      expect(pasosDelConsejo(x, {}).some(esPasoHacedero), `«${id}», sin cliente ni cuenta, se queda sin paso`).toBe(true);
    }
  });
});

describe("a dónde lleva cada consejo", () => {
  const con = (id, extra = {}) => pasosDelConsejo({ id: "901", nivel: "conjunto", enlace: "https://adsmanager.facebook.com/adsmanager/manage/adsets?act=111&selected_adset_ids=901", veredicto: { id, ...extra }, ventanas: {} }, CTX);

  it("completar → Marca → Números del negocio", () => {
    expect(con("completar")).toEqual([expect.objectContaining({ id: "numeros", tipo: "app", ruta: "/cliente/cafe-humo/marca/negocio", texto: "Completar los números del negocio" })]);
  });

  it("renovar → hacer los anuncios nuevos y Anuncios → Crear; duplicar → el Administrador de anuncios, en el conjunto", () => {
    const renovar = con("renovar", { acciones: [{ id: "frecuencia", ir: "anuncios", pide: "Tres anuncios nuevos." }] });
    expect(renovar.map((p) => p.id)).toEqual(["anuncios", "crear", "adsmanager"]);
    expect(renovar[0].ruta).toMatch(/^\/cliente\/cafe-humo\/crear\/galeria\?lote=anuncios&pide=/);
    expect(renovar[1].ruta).toBe("/cliente/cafe-humo/anuncios/crear");
    const duplicar = con("duplicar");
    expect(duplicar.map((p) => p.id)).toEqual(["adsmanager", "crear"]);
    expect(duplicar[0]).toMatchObject({ tipo: "meta", texto: "Abrir en el Administrador de anuncios" });
    expect(duplicar[0].href).toMatch(/selected_adset_ids=901/);
  });

  it("la oferta → el mes en curso del calendario, con «Editar el mes» en Ofertas", () => {
    const mejorar = con("mejorar", { acciones: [ACCION_OFERTA] });
    expect(mejorar[0]).toMatchObject({ id: "oferta", tipo: "app", ruta: "/cliente/cafe-humo/diciembre-2026?oferta=1" });
    expect(rutaDe("oferta", { slug: "cafe-humo" })).toBe("/cliente/cafe-humo?oferta=1");
  });

  it("lo que se cambia en Meta lleva el enlace al objeto; sin su enlace, al de su nivel", () => {
    expect(con("revisar")[0]).toMatchObject({ tipo: "meta" });
    const sinEnlace = pasosDelConsejo({ id: "902", nivel: "anuncio", veredicto: { id: "revisar" }, ventanas: {} }, CTX);
    expect(sinEnlace[0].href).toBe("https://adsmanager.facebook.com/adsmanager/manage/ads?act=111&selected_ad_ids=902");
  });

  it("vigilar, esperar y lo sano no piden nada hoy: dicen QUÉ DÍA se vuelve a mirar", () => {
    expect(fechaLarga("2026-12-31")).toBe("el jueves 31 de diciembre");
    expect(con("vigilar")[0]).toMatchObject({ tipo: "cuando", frase: "Vuelve a mirarlo el jueves 31 de diciembre." });
    expect(DIAS_PARA_VOLVER).toBe(3);
    expect(con("sano")[0].frase).toBe("No hay nada que tocar hoy. Vuelve a revisarlo el domingo 3 de enero.");
    expect(con("espera")[0].frase).toMatch(/^No lo toques mientras aprende\. Vuelve a mirarlo el sábado 2 de enero\.$/);
    // Sin saber qué día es hoy, en cuántos días.
    expect(pasosDelConsejo({ id: "1", veredicto: { id: "vigilar" }, ventanas: {} }, {})[0].frase).toBe("Vuelve a mirarlo en 3 días.");
  });

  it("apagar y escalar llevan los botones que ya cambian algo en Meta, y su enlace", () => {
    expect(con("apagar").map((p) => p.tipo)).toEqual(["pausar", "meta"]);
    const escalar = con("escalar", { sugerencia: { diarioActual: 10, diarioNuevo: 12 } });
    expect(escalar.map((p) => p.tipo)).toEqual(["subir", "meta"]);
    // Sin sugerencia (el presupuesto lo lleva la campaña), se sube en Meta.
    expect(con("escalar", { acciones: [{ id: "adsmanager", ir: "adsmanager" }] }).map((p) => p.tipo)).toEqual(["meta"]);
  });

  it("con clics y sin resultados, PRIMERO «Revisar la página» o «Revisar el WhatsApp»", () => {
    const r = revisar([campana({ id: "803", i: tres(fila({ gasto: 30, conv: 0, unicos: 80 })) })], { numeros: NUMEROS, hoy: CTX.hoy, cuenta: CTX.cuenta });
    const s = r.campanas[0].conjuntos[0];
    const pasos = pasosDelConsejo(s, { ...CTX, campana: r.campanas[0], nivel: "conjunto" });
    expect(pasos[0]).toMatchObject({ tipo: "destino", primero: true, texto: "Revisar el WhatsApp" });
    expect(pasos[0].destino).toMatchObject({ tipo: "whatsapp", motivo: "sin-resultados" });
    const web = revisar([campana({ id: "808", objetivo: "OUTCOME_SALES", i: tres(fila({ gasto: 90, unicos: 400, a: { link_click: 420, landing_page_view: 300, add_to_cart: 27 } })) })], { numeros: NUMEROS, hoy: CTX.hoy, cuenta: CTX.cuenta, destino: "web" });
    const pasosWeb = pasosDelConsejo(web.campanas[0], { ...CTX, campana: web.campanas[0], nivel: "campana" });
    expect(pasosWeb[0]).toMatchObject({ tipo: "destino", texto: "Revisar la página" });
    expect(pasosWeb[0].destino.recorrido).toBeTruthy();
  });
});

describe("las alertas del día a día, con su botón", () => {
  it("el ritmo: sin presupuesto, completar los números; adelantado, el plan del mes y el Administrador de anuncios", () => {
    const filas = [{ date_start: "2026-12-10", spend: "400" }];
    const adelantado = ritmoDeGasto({ filas, presupuesto: { total: 300 }, hoy: "2026-12-15", moneda: "USD" });
    expect(pasosDeAlerta(adelantado, CTX).map((p) => p.id)).toEqual(["plan", "cuenta"]);
    expect(pasosDeAlerta(adelantado, CTX)[0].ruta).toBe("/cliente/cafe-humo/anuncios/numeros");
    expect(pasosDeAlerta({ tipo: "ritmo", semaforo: { id: "sin-datos" } }, CTX)[0]).toMatchObject({ id: "numeros", ruta: "/cliente/cafe-humo/marca/negocio" });
    expect(pasosDeAlerta({ tipo: "ritmo", semaforo: { id: "sana" } }, CTX)[0].tipo).toBe("cuando");
  });

  it("el destino que falla: «Revisar el WhatsApp» (o la página) y el enlace a su campaña", () => {
    const pasos = pasosDeAlerta({ tipo: "destino-roto", campanaId: "800", campana: "Café", canal: "whatsapp", titulo: "«Café»: 40 clics y ninguna conversación en 3 días" }, CTX);
    expect(pasos[0]).toMatchObject({ tipo: "destino", texto: "Revisar el WhatsApp" });
    expect(pasos[0].destino).toMatchObject({ tipo: "whatsapp", motivo: "sin-resultados" });
    expect(pasos[1].href).toMatch(/selected_campaign_ids=800/);
    expect(pasosDeAlerta({ tipo: "destino-cae", campanaId: "800", canal: "web" }, CTX)[0].texto).toBe("Revisar la página");
  });

  it("el anuncio que se cansa y el formato que domina llevan a Anuncios → Crear", () => {
    expect(pasosDeAlerta({ tipo: "cansado", anuncioId: "902" }, CTX)[0]).toMatchObject({ id: "crear", ruta: "/cliente/cafe-humo/anuncios/crear" });
    expect(pasosDeAlerta({ tipo: "cansado", anuncioId: "902" }, CTX)[1].href).toMatch(/selected_ad_ids=902/);
    expect(pasosDeAlerta({ tipo: "formato" }, CTX)[0].id).toBe("crear");
  });

  it("el CPM de toda la cuenta es cosa de fuera: cuándo volver; el de una campaña, su enlace", () => {
    expect(pasosDeAlerta({ tipo: "cpm", nivel: "cuenta" }, CTX)[0].tipo).toBe("cuando");
    expect(pasosDeAlerta({ tipo: "cpm", nivel: "campana", campanaId: "800" }, CTX)[0].tipo).toBe("meta");
  });

  it("el píxel lleva al Administrador de eventos (el del píxel, si se sabe cuál)", () => {
    const [sin] = alertasDelPixel({ web: true, pixeles: [] });
    expect(pasosDeAlerta(sin, CTX)[0]).toMatchObject({ tipo: "eventos", href: "https://business.facebook.com/events_manager2/?act=111" });
    expect(enlaceEventos("555", "act_111")).toBe("https://business.facebook.com/events_manager2/list/dataset/555/overview?act=111");
    expect(enlaceEventos("no-es-un-id", "")).toBe("https://business.facebook.com/events_manager2/");
    const [evento] = alertasDeEventosDelPixel({ web: true, semanas: { anterior: { eventos: { compra: 40 }, gasto: 100 }, actual: { eventos: { compra: 10 }, gasto: 100 } } });
    const pasos = pasosDeAlerta(evento, { ...CTX, pixelId: "555", negocio: { tipo: "productos", destino: "web" } });
    expect(pasos.map((p) => p.tipo)).toEqual(["eventos", "destino"]);
    expect(pasos[1]).toMatchObject({ texto: "Revisar la página" });
  });

  it("lo grave del cron (sin gasto, rechazado, sin resultado) abre su objeto en el Administrador de anuncios", () => {
    const graves = alertasGraves({ campanas: [{ id: "800", name: "Café", status: "ACTIVE", effective_status: "ACTIVE", ayer: 0, created_time: "2026-11-01T00:00:00Z" }], anuncios: [], semana: [], numero: 1, hoy: "2026-12-28" });
    expect(graves.length).toBeGreaterThan(0);
    for (const g of graves) expect(pasosDeAlerta({ ...g, campanaId: "800" }, CTX).some((p) => p.tipo === "meta")).toBe(true);
  });
});

describe("antes de pausar: el único anuncio encendido de su conjunto", () => {
  const anuncio = (id, encendido = true) => ({ id, nivel: "anuncio", nombre: `Anuncio ${id}`, encendido });
  const conjunto = (anuncios, encendido = true) => ({ id: "901", nivel: "conjunto", nombre: "Intereses", encendido, anuncios });
  const campanaDe = (encendido = true) => ({ id: "800", nivel: "campana", encendido });

  it("si es el único encendido, devuelve su conjunto (para preguntar); si hay otro, null (se pausa al momento)", () => {
    const unico = anuncio("902");
    expect(antesDePausar({ fila: unico, campana: campanaDe(), conjunto: conjunto([unico, anuncio("903", false)]) })).toMatchObject({ nombre: "Intereses" });
    const a = anuncio("902");
    expect(antesDePausar({ fila: a, campana: campanaDe(), conjunto: conjunto([a, anuncio("903")]) })).toBeNull();
  });

  it("no pregunta por una campaña ni un conjunto, ni si el conjunto o la campaña ya están en pausa", () => {
    const unico = anuncio("902");
    expect(antesDePausar({ fila: { id: "800", nivel: "campana", encendido: true }, campana: null, conjunto: null })).toBeNull();
    const s = conjunto([unico]);
    expect(antesDePausar({ fila: s, campana: campanaDe(), conjunto: s })).toBeNull();
    expect(antesDePausar({ fila: unico, campana: campanaDe(), conjunto: conjunto([unico], false) })).toBeNull();
    expect(antesDePausar({ fila: unico, campana: campanaDe(false), conjunto: conjunto([unico]) })).toBeNull();
    expect(antesDePausar({})).toBeNull();
    expect(antesDePausar()).toBeNull();
  });

  it("en la revisión (todo lo que sale está encendido): el único de su conjunto, sin contar lo ya pausado", () => {
    const c = { conjuntos: [{ id: "901", nombre: "Intereses" }, { id: "905", nombre: "Similares" }], anuncios: [{ id: "902", conjuntoId: "901" }, { id: "903", conjuntoId: "901" }, { id: "906", conjuntoId: "905" }] };
    expect(unicoEnLaRevision(c, c.anuncios[2])).toMatchObject({ nombre: "Similares" });
    expect(unicoEnLaRevision(c, c.anuncios[0])).toBeNull();
    // Tras pausar el 903 desde la pantalla, el 902 pasa a ser el único.
    expect(unicoEnLaRevision(c, c.anuncios[0], ["903"])).toMatchObject({ nombre: "Intereses" });
    expect(unicoEnLaRevision(c, { id: "1" })).toBeNull();
  });
});
