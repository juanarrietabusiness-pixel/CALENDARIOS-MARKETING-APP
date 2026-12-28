import { describe, it, expect } from "vitest";
import { cifras3q, revisar, VEREDICTOS, MIN_IMPRESIONES, MIN_CLICS } from "./tresQ.js";
import { ACCION_MENSAJE } from "./anuncios.js";
import { armarArbol, conEstados, conPiezas } from "./arbolCampanas.js";
import {
  filasParaComparar, ordenarFilas, filtrarFilas, opcionesDeFiltro, resumenDeComparacion, tasasDelAnuncio, textoDePierde,
  QUE_HACER, NOMBRE_QUE_HACER, CAIDA_MINIMA,
} from "./compararAnuncios.js";

// ------------------------------------------------------------
// Una fila de /insights como la da Meta, con lo que mira cada paso. Lo que no se pasa, Meta no lo dio.
// ------------------------------------------------------------
const insight = ({ gasto = 20, imp = 5000, alcance = 4000, unicos = 100, ctr = 2, conv = 0, compras = 0, visitas = 0, rep3s = 0, thru = null, sinUnicos = false } = {}) => ({
  spend: String(gasto), impressions: String(imp), reach: String(alcance), clicks: String(unicos ?? 0),
  ...(sinUnicos ? {} : { unique_inline_link_clicks: String(unicos), unique_inline_link_click_ctr: String(ctr) }),
  actions: [
    ...(conv ? [{ action_type: ACCION_MENSAJE, value: String(conv) }] : []),
    ...(compras ? [{ action_type: "offsite_conversion.fb_pixel_purchase", value: String(compras) }] : []),
    ...(visitas ? [{ action_type: "landing_page_view", value: String(visitas) }] : []),
    ...(rep3s ? [{ action_type: "video_view", value: String(rep3s) }] : []),
  ],
  ...(thru != null ? { video_thruplay_watched_actions: [{ action_type: "video_view", value: String(thru) }] } : {}),
});

const OBJETIVO = { conversacion: "OUTCOME_ENGAGEMENT", compra: "OUTCOME_SALES" };

/** Un anuncio ya revisado: sus tres ventanas con las mismas cifras, su veredicto y su muestra (como los deja `revisar`). */
function anuncio(id, i, { tipo = "conversacion", veredicto = "sano", extra = {} } = {}) {
  const c = cifras3q(i, OBJETIVO[tipo], { tipo });
  return {
    id, nombre: `Anuncio ${id}`, conjuntoId: "s1", miniatura: `/api/metricas/miniatura?u=${id}`, ventanas: { 30: c, 14: c, 7: c },
    veredicto: { id: veredicto, nombre: VEREDICTOS[veredicto].nombre, tono: VEREDICTOS[veredicto].tono, motivo: `El motivo de ${id}.` },
    muestra: { resultados: c.resultados, pocos: c.resultados < 50 },
    ...extra,
  };
}

const campana = ({ id = "c1", tipo = "conversacion", etapa = "presentacion", ref = 1, anuncios = [] } = {}) => ({
  id, nombre: `Campaña ${id}`, etapa, nombreEtapa: etapa === "presentacion" ? "Presentación" : etapa === "evaluacion" ? "Evaluación" : "",
  tipoResultado: tipo, nombreResultado: tipo === "compra" ? "compras" : "conversaciones",
  referencia: ref ? { ref, equilibrio: ref * 3, porRoas: false } : { ref: 0 },
  anuncios,
});

// Una cuenta de WhatsApp con seis anuncios: dos videos parejos, uno que pierde al inicio, otro a la mitad, una imagen
// que nadie toca y otra que recibe clics y no mensajes.
const WHATSAPP = {
  campanas: [campana({
    anuncios: [
      anuncio("v-parejo", insight({ gasto: 25, rep3s: 1500, thru: 450, conv: 50 })),
      anuncio("v-parejo-2", insight({ gasto: 40, rep3s: 1400, thru: 420, ctr: 2.2, unicos: 110, conv: 55 })),
      anuncio("v-inicio", insight({ gasto: 50, rep3s: 500, thru: 150, conv: 50 }), { veredicto: "renovar" }),
      anuncio("v-mitad", insight({ gasto: 60, rep3s: 1500, thru: 100, conv: 50 }), { veredicto: "vigilar" }),
      anuncio("i-clic", insight({ gasto: 30, ctr: 0.8, unicos: 40, conv: 20 }), { veredicto: "mejorar" }),
      anuncio("i-chat", insight({ gasto: 20, conv: 10 }), { veredicto: "sano" }),
    ],
  })],
};

// Una cuenta de la web: dos parejos, uno al que la gente no le llega a la página y otro con visitas y ni una compra.
const WEB = {
  campanas: [campana({
    id: "w", tipo: "compra", etapa: "evaluacion", ref: 20,
    anuncios: [
      anuncio("w-parejo", insight({ gasto: 60, visitas: 80, compras: 4 }), { tipo: "compra" }),
      anuncio("w-parejo-2", insight({ gasto: 60, visitas: 78, compras: 4 }), { tipo: "compra" }),
      anuncio("w-pagina", insight({ gasto: 40, visitas: 30, compras: 2 }), { tipo: "compra", veredicto: "sano" }),
      anuncio("w-compra", insight({ gasto: 60, visitas: 80, compras: 0 }), { tipo: "compra", veredicto: "apagar" }),
    ],
  })],
};

const porId = (filas) => Object.fromEntries(filas.map((f) => [f.id, f]));

describe("comparar anuncios: una fila por anuncio", () => {
  it("cada anuncio encendido es una fila con su campaña, su etapa, su formato y sus cifras de la ventana", () => {
    const filas = filasParaComparar(WHATSAPP, { ventana: 30 });
    expect(filas).toHaveLength(6);
    const f = porId(filas)["v-parejo"];
    expect(f).toMatchObject({
      nombre: "Anuncio v-parejo", miniatura: "/api/metricas/miniatura?u=v-parejo", campana: "Campaña c1", campanaId: "c1",
      etapa: "presentacion", nombreEtapa: "Presentación", canal: "whatsapp", formato: "video",
      gasto: 25, resultados: 50, costo: 0.5, veces: 0.5, tono: "bien", nombreResultado: "conversaciones",
    });
    expect(porId(filas)["i-clic"].formato).toBe("imagen");
    // 30 $ entre 20 conversaciones: 1,5 veces el número mágico (1 $), sin pasar del equilibrio.
    expect(porId(filas)["i-clic"]).toMatchObject({ costo: 1.5, veces: 1.5, tono: "caro" });
  });

  it("el carrusel sale de la publicación que usa el anuncio, y el número mágico suelto sólo vale para quien no trae el suyo", () => {
    const rev = {
      campanas: [campana({ ref: 0, anuncios: [anuncio("car", insight({ gasto: 30, conv: 10 }), { extra: { publicacion: { post: { formato: "carrusel" } } } })] })],
    };
    const [sin] = filasParaComparar(rev);
    expect(sin).toMatchObject({ formato: "carrusel", veces: null, tono: "" });
    const [con] = filasParaComparar(rev, { numeroMagico: 2 });
    expect(con).toMatchObject({ veces: 1.5, tono: "caro" });
    // La campaña con su número manda sobre el suelto.
    expect(porId(filasParaComparar(WHATSAPP, { numeroMagico: 100 }))["i-clic"].veces).toBe(1.5);
  });

  it("lo que está en pausa, lo que se pausó desde aquí y lo que no tiene revisión no se compara", () => {
    const rev = {
      campanas: [campana({
        anuncios: [
          anuncio("a", insight({ conv: 20 })),
          { id: "pausado", nombre: "En pausa", ventanas: null, veredicto: null },
          { ...anuncio("apagado", insight({ conv: 20 })), encendido: false },
        ],
      })],
    };
    expect(filasParaComparar(rev).map((f) => f.id)).toEqual(["a"]);
    expect(filasParaComparar(null)).toEqual([]);
    expect(filasParaComparar({})).toEqual([]);
  });
});

describe("comparar anuncios: dónde pierde", () => {
  const filas = porId(filasParaComparar(WHATSAPP));

  it("un video que pocos empiezan a ver pierde al INICIO, frente a los demás videos", () => {
    const f = filas["v-inicio"];
    expect(f).toMatchObject({ pierde: "inicio", pierdeTexto: "Al inicio del video", noEsElAnuncio: false, pierdeFrente: "mediana" });
    // 10 % frente al 30 % de los otros videos (la mediana de 30, 28 y 30).
    expect(f.pierdeCaida).toBeCloseTo(0.67, 2);
    expect(f.pierdeDetalle).toBe("Se queda los primeros 3 segundos el 10 % de las veces que se muestra; en los demás videos, el 30 %.");
  });

  it("un video que empiezan y sueltan pierde a la MITAD (ThruPlay entre reproducciones de 3 s)", () => {
    expect(filas["v-mitad"]).toMatchObject({ pierde: "mitad", pierdeTexto: "A mitad del video" });
    expect(filas["v-mitad"].pierdeDetalle).toContain("sigue viéndolo el 6,7 %");
  });

  it("una pieza que se ve y no se toca pierde en el CLIC", () => {
    expect(filas["i-clic"]).toMatchObject({ pierde: "clic", pierdeTexto: "No hacen clic", noEsElAnuncio: false });
    expect(filas["i-clic"].pierdeDetalle).toBe("Hace clic el 0,8 % de quienes lo ven; en los demás anuncios, el 2 %.");
  });

  it("clics que no escriben: se pierde después del anuncio, y la fila dice que no es el anuncio", () => {
    const f = filas["i-chat"];
    expect(f).toMatchObject({ pierde: "pagina", noEsElAnuncio: true, pierdeTexto: "No escriben tras el clic (no es el anuncio)" });
    expect(f.nota).toBe("Pierde después del clic: no es el anuncio.");
    // …y lo que hay que hacer sigue siendo lo del veredicto (sano): no se pausa ni se renueva por eso.
    expect(f.queHacer).toBe("mantener");
  });

  it("el que va parejo con los demás no pierde en ningún paso", () => {
    expect(filas["v-parejo"]).toMatchObject({ pierde: "ninguno", pierdeTexto: "En ningún paso", pierdeDetalle: "" });
    expect(filas["v-parejo-2"].pierde).toBe("ninguno");
  });

  it("en la web: clics que no llegan a la página, y visitas que no compran; ninguna de las dos cuenta contra el anuncio", () => {
    const web = porId(filasParaComparar(WEB));
    expect(web["w-pagina"]).toMatchObject({ pierde: "pagina", pierdeTexto: "En la página (no es el anuncio)", noEsElAnuncio: true, nota: "Pierde en la página: no es el anuncio." });
    expect(web["w-pagina"].pierdeDetalle).toContain("llegan a ver la página 30; en los demás anuncios, 80");
    expect(web["w-compra"]).toMatchObject({ pierde: "compra", pierdeTexto: "No compran (no es el anuncio)", noEsElAnuncio: true, nota: "Pierde en la compra: no es el anuncio." });
    expect(web["w-parejo"].pierde).toBe("ninguno");
    // El que la 3Q manda apagar se pausa por su veredicto; el que la 3Q da por sano se queda, pierda donde pierda.
    expect(web["w-compra"].queHacer).toBe("pausar");
    expect(web["w-pagina"].queHacer).toBe("mantener");
  });

  it("se compara con los DEMÁS (el propio no entra en su mediana) y los videos sólo con videos", () => {
    // Dos imágenes con un CTR altísimo no hacen que un video «pierda al inicio»: ese paso es sólo de los videos.
    const rev = {
      campanas: [campana({
        anuncios: [
          anuncio("v1", insight({ rep3s: 1000, thru: 300, conv: 50 })),
          anuncio("v2", insight({ rep3s: 1000, thru: 300, conv: 50 })),
          anuncio("v3", insight({ rep3s: 1000, thru: 300, conv: 50 })),
          anuncio("i1", insight({ conv: 50 })),
          anuncio("i2", insight({ conv: 50 })),
        ],
      })],
    };
    const todas = filasParaComparar(rev);
    expect(todas.every((f) => f.pierde === "ninguno")).toBe(true);
    // Una caída por debajo de la mínima no se señala: 1,7 % frente a 2 % es un 15 %.
    expect(CAIDA_MINIMA).toBe(0.2);
    rev.campanas[0].anuncios.push(anuncio("casi", insight({ ctr: 1.7, conv: 50 })));
    expect(porId(filasParaComparar(rev)).casi.pierde).toBe("ninguno");
    rev.campanas[0].anuncios.push(anuncio("flojo", insight({ ctr: 1.5, conv: 50 })));
    expect(porId(filasParaComparar(rev)).flojo.pierde).toBe("clic");
  });

  it("con menos de dos con qué comparar, se mira el umbral del Manual (el de la Q2)", () => {
    const solo = (i, umbrales) => filasParaComparar({ campanas: [campana({ anuncios: [anuncio("solo", i)] })], umbrales })[0];
    // CTR único de 1,2 % frente al 2 % del Manual.
    expect(solo(insight({ ctr: 1.2, conv: 55 }))).toMatchObject({ pierde: "clic", pierdeFrente: "manual" });
    expect(solo(insight({ ctr: 1.2, conv: 55 })).pierdeDetalle).toBe("Hace clic el 1,2 % de quienes lo ven; lo esperado es al menos el 2 %.");
    // Con el umbral que la agencia cambió en su Manual, ya no avisa.
    expect(solo(insight({ ctr: 1.2, conv: 55 }), { ctrUnico: 1 }).pierde).toBe("ninguno");
    expect(solo(insight({ ctr: 2.5, conv: 60 })).pierde).toBe("ninguno");
    // Un video solo: la mitad del video no tiene umbral en el Manual, así que no se señala; el inicio sí (20 %).
    expect(solo(insight({ rep3s: 600, thru: 30, ctr: 2.5, conv: 60 }))).toMatchObject({ pierde: "inicio", pierdeFrente: "manual" });
    expect(solo(insight({ rep3s: 1500, thru: 30, ctr: 2.5, conv: 60 })).pierde).toBe("ninguno");
  });

  it("lo que Meta no dio es «sin dato», nunca un número inventado", () => {
    const [f] = filasParaComparar({ campanas: [campana({ anuncios: [anuncio("mudo", insight({ sinUnicos: true, conv: 60 })), ...WHATSAPP.campanas[0].anuncios] })] }).filter((x) => x.id === "mudo");
    expect(f).toMatchObject({ pierde: "sin-dato", pierdeTexto: "—", pierdeCaida: null });
    expect(f.pierdeDetalle).toBe("Meta no dio las cifras de este anuncio para saberlo.");
    // Las tasas: lo que le toca y no llegó es null; lo que no le toca (el video en una imagen, la compra en WhatsApp) no sale.
    const t = tasasDelAnuncio(cifras3q(insight({ sinUnicos: true, conv: 60 }), "OUTCOME_ENGAGEMENT", { tipo: "conversacion" }), { formato: "imagen", tipo: "conversacion" });
    expect(t).toEqual({ clic: { valor: null }, pagina: { valor: null } });
    // Un video del que Meta no dio los ThruPlay: el inicio se sabe; la mitad, no.
    const v = tasasDelAnuncio(cifras3q(insight({ rep3s: 1000 }), "OUTCOME_ENGAGEMENT", { tipo: "conversacion" }), { formato: "video", tipo: "conversacion" });
    expect(v.inicio).toEqual({ valor: 20, suficiente: true });
    expect(v.mitad).toEqual({ valor: null });
    // En la web sin visitas contadas no se sabe cuántas compran.
    const w = tasasDelAnuncio(cifras3q(insight({ compras: 3 }), "OUTCOME_SALES", { tipo: "compra" }), { formato: "imagen", tipo: "compra" });
    expect(w.pagina).toEqual({ valor: null });
    expect(w.compra).toEqual({ valor: null });
    expect(tasasDelAnuncio(null)).toEqual({});
  });

  it("con poca muestra no se señala nada (los mínimos de la 3Q)", () => {
    const pocas = anuncio("pocas", insight({ imp: MIN_IMPRESIONES - 1, ctr: 0.2, unicos: MIN_CLICS - 1, conv: 1 }));
    const f = porId(filasParaComparar({ campanas: [campana({ anuncios: [pocas, ...WHATSAPP.campanas[0].anuncios] })] })).pocas;
    expect(f).toMatchObject({ pierde: "sin-dato", pierdeTexto: "Todavía no se sabe" });
    expect(f.pierdeDetalle).toContain("1000 impresiones o 20 clics");
    // Y el de poca muestra no entra en la mediana de los demás: los otros salen igual que sin él.
    const con = porId(filasParaComparar({ campanas: [campana({ anuncios: [pocas, ...WHATSAPP.campanas[0].anuncios] })] }));
    for (const id of Object.keys(filas)) expect(con[id].pierde).toBe(filas[id].pierde);
  });

  it("con poco gasto la fila dice «todavía no se sabe» y no señala ningún paso", () => {
    const rev = {
      campanas: [campana({
        anuncios: [
          ...WHATSAPP.campanas[0].anuncios,
          // Todavía es pronto (lo dice su veredicto), aunque su CTR sea malísimo.
          anuncio("pronto", insight({ gasto: 0.4, ctr: 0.1, conv: 1 }), { veredicto: "pronto" }),
          // Sin un solo resultado y sin haber gastado ni un número mágico (1 $).
          anuncio("recien", insight({ gasto: 0.6, ctr: 0.1, conv: 0 }), { veredicto: "espera" }),
          // Sin resultados pero con 3 números mágicos gastados: ya no es poco gasto, y se dice dónde pierde.
          anuncio("gastado", insight({ gasto: 3, ctr: 0.1, unicos: 5, conv: 0 }), { veredicto: "apagar" }),
        ],
      })],
    };
    const f = porId(filasParaComparar(rev));
    expect(f.pronto).toMatchObject({ pocoGasto: true, pierde: "sin-dato", pierdeTexto: "Todavía no se sabe", queHacer: "esperar" });
    expect(f.recien).toMatchObject({ pocoGasto: true, pierde: "sin-dato", pierdeTexto: "Todavía no se sabe", queHacer: "esperar" });
    expect(f.gastado).toMatchObject({ pocoGasto: false, pierde: "clic", queHacer: "pausar" });
    // Sin número mágico y sin resultados no hay con qué decir que gastó mucho: todavía no se sabe.
    const sinNumero = filasParaComparar({ campanas: [campana({ ref: 0, anuncios: [anuncio("x", insight({ gasto: 30, ctr: 0.1, conv: 0 }))] })] })[0];
    expect(sinNumero).toMatchObject({ pocoGasto: true, pierde: "sin-dato" });
  });
});

describe("comparar anuncios: qué hacer es el veredicto 3Q, traducido", () => {
  it("cada veredicto tiene su palabra, y ninguno se queda sin ella", () => {
    expect(Object.keys(QUE_HACER).sort()).toEqual(Object.keys(VEREDICTOS).sort());
    expect(QUE_HACER).toMatchObject({
      apagar: "pausar", renovar: "renovar", mejorar: "renovar", sano: "mantener", vigilar: "mantener", escalar: "subir", duplicar: "subir",
      pronto: "esperar", espera: "esperar", revisar: "revisar", completar: "revisar",
    });
  });

  it("coincide SIEMPRE con el veredicto, pierda donde pierda el anuncio", () => {
    // Las mismas cifras (cada una pierde en un paso distinto) con cada veredicto: lo que hay que hacer no se mueve.
    for (const id of Object.keys(VEREDICTOS)) {
      const con = (cuenta) => ({ campanas: cuenta.campanas.map((c) => ({ ...c, anuncios: c.anuncios.map((a) => ({ ...a, veredicto: { ...a.veredicto, id } })) })) });
      for (const f of [...filasParaComparar(con(WHATSAPP)), ...filasParaComparar(con(WEB))]) {
        expect(f.queHacer, `${id} · ${f.id}`).toBe(QUE_HACER[id]);
        expect(f.veredicto).toBe(id);
        expect(f.queHacerTexto).toBeTruthy();
      }
    }
  });

  it("perder en la página o en la compra no pausa a nadie por sí solo", () => {
    const todas = [...filasParaComparar(WHATSAPP), ...filasParaComparar(WEB)];
    const delDestino = todas.filter((f) => f.noEsElAnuncio);
    expect(delDestino.length).toBeGreaterThan(0);
    for (const f of delDestino) expect(f.queHacer === "pausar").toBe(f.veredicto === "apagar");
  });

  it("revisar la entrega y completar los números van aparte, con su motivo", () => {
    const rev = {
      campanas: [campana({
        anuncios: [
          { ...anuncio("sin-entrega", insight({ gasto: 0, imp: 0, unicos: 0, ctr: 0 })), veredicto: { id: "revisar", motivo: "Su campaña no está entregando.", heredado: true } },
          anuncio("sin-numeros", insight({ conv: 60 }), { veredicto: "completar" }),
        ],
      })],
    };
    const f = porId(filasParaComparar(rev));
    expect(f["sin-entrega"]).toMatchObject({ queHacer: "revisar", queHacerTexto: "Revisar la entrega", queHacerTono: "mal", motivo: "Su campaña no está entregando." });
    expect(f["sin-numeros"]).toMatchObject({ queHacer: "revisar", queHacerTexto: "Faltan tus números", queHacerTono: "pausa" });
    expect(Object.keys(NOMBRE_QUE_HACER)).toEqual(["subir", "mantener", "renovar", "pausar", "esperar", "revisar"]);
  });
});

describe("comparar anuncios: ordenar y filtrar", () => {
  it("por defecto, del costo por resultado más bajo al más alto; los que no tienen resultados, al final por su gasto", () => {
    const rev = {
      campanas: [campana({
        anuncios: [
          anuncio("caro", insight({ gasto: 40, conv: 10 })),
          anuncio("nada-poco", insight({ gasto: 5, conv: 0 })),
          anuncio("barato", insight({ gasto: 10, conv: 20 })),
          anuncio("nada-mucho", insight({ gasto: 30, conv: 0 })),
        ],
      })],
    };
    const filas = filasParaComparar(rev);
    expect(filas.map((f) => f.id)).toEqual(["barato", "caro", "nada-mucho", "nada-poco"]);
    expect(filas[2].costo).toBeNull();
    // Del más caro al más barato: los que no tienen resultados siguen al final.
    expect(ordenarFilas(filas, "costo", "desc").map((f) => f.id)).toEqual(["caro", "barato", "nada-mucho", "nada-poco"]);
    expect(ordenarFilas(filas, "gasto").map((f) => f.id)).toEqual(["caro", "nada-mucho", "barato", "nada-poco"]);
    expect(ordenarFilas(filas, "gasto", "asc").map((f) => f.id)).toEqual(["nada-poco", "barato", "nada-mucho", "caro"]);
    expect(ordenarFilas(filas, "resultados").map((f) => f.id)).toEqual(["barato", "caro", "nada-mucho", "nada-poco"]);
    // Un orden que no existe es el de siempre, y la lista de entrada no se toca.
    expect(ordenarFilas(filas, "lo-que-sea").map((f) => f.id)).toEqual(filas.map((f) => f.id));
    expect(filasParaComparar(rev, { orden: "gasto" })[0].id).toBe("caro");
  });

  it("filtra por formato y por etapa, y sólo ofrece lo que hay", () => {
    const rev = { campanas: [...WHATSAPP.campanas, ...WEB.campanas, campana({ id: "sin", etapa: "", anuncios: [anuncio("suelto", insight({ conv: 20 }))] })] };
    const filas = filasParaComparar(rev);
    expect(filas).toHaveLength(11);
    expect(filtrarFilas(filas, { formato: "video" }).map((f) => f.id).sort()).toEqual(["v-inicio", "v-mitad", "v-parejo", "v-parejo-2"]);
    expect(filtrarFilas(filas, { etapa: "evaluacion" })).toHaveLength(4);
    expect(filtrarFilas(filas, { etapa: "sin-etapa" }).map((f) => f.id)).toEqual(["suelto"]);
    expect(filtrarFilas(filas, { formato: "video", etapa: "evaluacion" })).toEqual([]);
    expect(filtrarFilas(filas)).toHaveLength(11);
    const o = opcionesDeFiltro(filas);
    expect(o.formatos.map((x) => [x.id, x.nombre, x.n]).sort()).toEqual([["imagen", "Imagen", 7], ["video", "Video", 4]]);
    expect(o.etapas.map((e) => [e.id, e.nombre, e.n]).sort()).toEqual([["evaluacion", "Evaluación", 4], ["presentacion", "Presentación", 6], ["sin-etapa", "Sin etapa", 1]]);
  });

  it("el canal se filtra DESPUÉS de comparar: la mediana es la de la cuenta entera", () => {
    const rev = { campanas: [...WHATSAPP.campanas, ...WEB.campanas] };
    const todas = porId(filasParaComparar(rev));
    const web = filasParaComparar(rev, { canal: "web" });
    expect(web.map((f) => f.id).sort()).toEqual(["w-compra", "w-pagina", "w-parejo", "w-parejo-2"]);
    for (const f of web) expect(f.pierde).toBe(todas[f.id].pierde);
    expect(filasParaComparar(rev, { canal: "whatsapp" })).toHaveLength(6);
    // «No hacen clic» se mide contra todos los anuncios de la cuenta, sean del canal que sean.
    expect(todas["i-clic"].pierde).toBe("clic");
  });
});

describe("comparar anuncios: el resumen", () => {
  it("dice cuántos van bien, cuántos hay que renovar o pausar y dónde se pierde más gente", () => {
    expect(resumenDeComparacion(filasParaComparar(WHATSAPP)))
      .toBe("De 6 anuncios, 4 van bien y 2 hay que renovarlos. Los que pierden gente lo hacen cada uno en un paso distinto: no hay uno que se repita.");
    expect(resumenDeComparacion(filasParaComparar(WEB)))
      .toBe("De 4 anuncios, 3 van bien y 1 hay que pausarlo. Donde más gente se pierde es en la página y en la compra (1 cada uno): eso no es de los anuncios, es de lo que pasa después.");
  });

  it("con la mayoría perdiendo en el mismo paso, lo dice así", () => {
    const rev = {
      campanas: [campana({
        anuncios: [
          anuncio("a", insight({ ctr: 3, conv: 60 })), anuncio("b", insight({ ctr: 3, conv: 60 })),
          anuncio("c", insight({ ctr: 3, conv: 20, unicos: 150 }), { veredicto: "apagar" }),
          anuncio("d", insight({ ctr: 3, conv: 10, unicos: 150 }), { veredicto: "renovar" }),
          anuncio("e", insight({ ctr: 3, conv: 10, unicos: 150 }), { veredicto: "pronto" }),
        ],
      })],
    };
    const filas = filasParaComparar(rev);
    expect(filas.filter((f) => f.pierde === "pagina").map((f) => f.id).sort()).toEqual(["c", "d"]);
    expect(resumenDeComparacion(filas)).toBe("De 5 anuncios, 2 van bien, 1 hay que renovarlo, 1 hay que pausarlo y de 1 todavía no se sabe. Donde más gente se pierde es después del clic, antes de escribir (2 de 5): eso no es de los anuncios, es de lo que pasa después.");
    expect(resumenDeComparacion(filas.filter((f) => f.pierde === "pagina" || f.id === "a")))
      .toContain("La mayoría pierde gente después del clic, antes de escribir (2 de 3)");
  });

  it("sin anuncios, con uno solo y cuando no se sabe nada", () => {
    expect(resumenDeComparacion([])).toBe("No hay anuncios encendidos para comparar.");
    const uno = (i, veredicto) => filasParaComparar({ campanas: [campana({ anuncios: [anuncio("solo", i, { veredicto })] })] });
    expect(resumenDeComparacion(uno(insight({ ctr: 2.5, conv: 60 }), "sano"))).toBe("El único anuncio encendido va bien. No pierde gente en ningún paso.");
    expect(resumenDeComparacion(uno(insight({ ctr: 1, conv: 60 }), "renovar"))).toBe("El único anuncio encendido hay que renovarlo. Pierde gente antes del clic (lo ven y no lo tocan).");
    expect(resumenDeComparacion(uno(insight({ gasto: 0.2, conv: 0 }), "pronto"))).toBe("El único anuncio encendido todavía no se puede juzgar. Todavía no hay datos para saber dónde se pierde la gente.");
  });

  it("las palabras de cada paso", () => {
    expect(textoDePierde("pagina", { tipo: "compra" })).toBe("En la página (no es el anuncio)");
    expect(textoDePierde("sin-dato", { porque: "meta" })).toBe("—");
    expect(textoDePierde("sin-dato", { porque: "poco-gasto" })).toBe("Todavía no se sabe");
  });
});

describe("comparar anuncios: con la revisión de verdad y con el árbol", () => {
  const fila = ({ gasto, conv, unicos = 100 }) => ({
    spend: String(gasto), impressions: "5000", reach: "2500", clicks: "150", ctr: "3", unique_inline_link_clicks: String(unicos),
    actions: conv ? [{ action_type: ACCION_MENSAJE, value: String(conv) }] : [],
  });
  const tres = (f) => ({ 30: f, 14: f, 7: f });
  const numeros = { conversacion: { objetivo: 1, equilibrio: 3, valor: 1 } };
  const revision = {
    numeros,
    ...revisar([{
      id: "800", nombre: "BC · Presentación · Dic", objetivo: "OUTCOME_ENGAGEMENT", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 100, conv: 60 })),
      conjuntos: [{ id: "901", nombre: "Intereses", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, creada: "2026-10-01", i: tres(fila({ gasto: 100, conv: 60 })) }],
      anuncios: [
        { id: "902", nombre: "Gancho", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 20, conv: 50 })) },
        { id: "903", nombre: "Testimonio", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila({ gasto: 80, conv: 10, unicos: 60 })) },
      ],
    }], { numeros, hoy: "2026-11-06", cuenta: "act_111" }),
  };

  it("lo que dice cada fila es lo que dice el veredicto de la revisión", () => {
    const filas = filasParaComparar(revision);
    expect(filas.map((f) => f.id)).toEqual(["902", "903"]);
    const anuncios = Object.fromEntries(revision.campanas[0].anuncios.map((a) => [a.id, a]));
    for (const f of filas) {
      expect(f.queHacer).toBe(QUE_HACER[anuncios[f.id].veredicto.id]);
      expect(f.motivo).toBe(anuncios[f.id].veredicto.motivo);
      expect(f).toMatchObject({ campana: "BC · Presentación · Dic", etapa: "presentacion", nombreEtapa: "Presentación", canal: "whatsapp" });
    }
    expect(filas[0]).toMatchObject({ gasto: 20, resultados: 50, costo: 0.4, tono: "bien" });
    expect(filas[1]).toMatchObject({ gasto: 80, resultados: 10, costo: 8, veces: 8, tono: "pierde" });
  });

  it("del árbol salen las mismas filas; lo pausado desde aquí desaparece y la pieza de cada anuncio viaja con él", () => {
    const lista = { campanas: [{ id: "800", nombre: "BC · Presentación · Dic", status: "ACTIVE", objetivo: "OUTCOME_ENGAGEMENT", presupuesto: {}, insights: fila({ gasto: 100, conv: 60 }) }] };
    const detalles = { 800: { conjuntos: [], anuncios: [{ id: "904", nombre: "Viejo", status: "PAUSED", conjuntoId: "901", insights: fila({ gasto: 5, conv: 1 }) }] } };
    const arbol = armarArbol({ revision, lista, detalles, cuenta: "act_111" });
    const quita = ({ pieza: _p, ...f }) => f;
    expect(filasParaComparar(arbol, { umbrales: revision.umbrales }).map(quita)).toEqual(filasParaComparar(revision).map(quita));
    // El que está en pausa (del detalle) no entra; el que se acaba de pausar, tampoco.
    expect(filasParaComparar(conEstados(arbol, { 903: "PAUSED" })).map((f) => f.id)).toEqual(["902"]);
    const pieza = { nivel: "Consciente del problema", angulo: "Ahorro", titulo: "El gancho" };
    expect(filasParaComparar(conPiezas(arbol, { 902: pieza }))[0].pieza).toEqual(pieza);
    expect(filasParaComparar(revision, { piezas: { 902: pieza } })[0].pieza).toEqual(pieza);
    expect(filasParaComparar(arbol, { canal: "web" })).toEqual([]);
  });

  it("cambiar de ventana cambia las cifras, no el veredicto", () => {
    const c = revision.campanas[0];
    const otra = { ...revision, campanas: [{ ...c, anuncios: c.anuncios.map((a) => ({ ...a, ventanas: { ...a.ventanas, 7: cifras3q(fila({ gasto: 3, conv: 1 }), "OUTCOME_ENGAGEMENT", { tipo: "conversacion" }) } })) }] };
    const de30 = porId(filasParaComparar(otra, { ventana: 30 }));
    const de7 = porId(filasParaComparar(otra, { ventana: 7 }));
    expect(de7["902"]).toMatchObject({ gasto: 3, resultados: 1, costo: 3 });
    expect(de30["902"].gasto).toBe(20);
    for (const id of ["902", "903"]) expect(de7[id].queHacer).toBe(de30[id].queHacer);
  });
});

describe("el texto del anuncio, sus fechas y cuánto se concentra el gasto", () => {
  const fila = (id, gasto, resultados, mas = {}) => ({ id, nombre: id, gasto, resultados, costo: resultados ? gasto / resultados : null, ...mas });

  it("con menos de cuatro anuncios con gasto no dice nada", async () => {
    const { concentracionDeAnuncios } = await import("./compararAnuncios.js");
    expect(concentracionDeAnuncios([fila("a", 50, 5), fila("b", 10, 1), fila("c", 5, 0)])).toBeNull();
  });

  it("los pocos que más gastan y traen menos de lo que gastan: se avisa", async () => {
    const { concentracionDeAnuncios } = await import("./compararAnuncios.js");
    const c = concentracionDeAnuncios([fila("a", 70, 2), fila("b", 10, 6), fila("c", 10, 6), fila("d", 10, 6)]);
    expect(c).toMatchObject({ cuantos: 1, de: 4, gasto: 70, resultados: 10, tono: "mal" });
    expect(c.texto).toMatch(/El anuncio que más gasta se lleva el 70 % del gasto \(de 4 anuncios\) y trae sólo el 10 % de los resultados/);
  });

  it("si traen más de lo que gastan, ahí está lo que funciona; sin resultados sólo se dice el gasto", async () => {
    const { concentracionDeAnuncios } = await import("./compararAnuncios.js");
    const ok = concentracionDeAnuncios([fila("a", 40, 30), fila("b", 20, 2), fila("c", 20, 2), fila("d", 20, 2)]);
    expect(ok.tono).toBe("ok");
    expect(ok.texto).toMatch(/ahí está lo que funciona/);
    const sin = concentracionDeAnuncios([fila("a", 40, 0), fila("b", 20, 0), fila("c", 20, 0), fila("d", 20, 0)]);
    expect(sin.resultados).toBeNull();
    expect(sin.texto).toMatch(/todavía no hay resultados para comparar/);
  });

  it("ordena por fecha de creación (el más nuevo primero) y deja al final los que no la traen", async () => {
    const { ordenarFilas, diaCorto } = await import("./compararAnuncios.js");
    const filas = [fila("viejo", 1, 0, { creada: "2026-11-02" }), fila("sin", 9, 0, { creada: "" }), fila("nuevo", 1, 0, { creada: "2026-12-20" })];
    expect(ordenarFilas(filas, "creada").map((f) => f.id)).toEqual(["nuevo", "viejo", "sin"]);
    expect(ordenarFilas(filas, "creada", "asc").map((f) => f.id)).toEqual(["viejo", "nuevo", "sin"]);
    expect(diaCorto("2026-12-20")).toBe("20 dic");
    expect(diaCorto("")).toBe("");
  });
});
