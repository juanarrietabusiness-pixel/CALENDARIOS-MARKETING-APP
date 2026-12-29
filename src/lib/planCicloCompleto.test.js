import { describe, it, expect } from "vitest";
import {
  planDelCiclo, conPiezas, candidatasDelCalendario, venceDePieza, piezaVencida, guiaDeMontaje, planATextoCiclo, generoDeTexto, lugarDelPlan, interesesDelEstudio,
  INVERSION_DOS_CAMPANAS, INVERSION_UNA_CAMPANA, INVERSION_ASCENSION, INVERSION_CRECER, FALTA_LUGAR,
} from "./planCiclo";

// ============================================================
// «Un plan que se completa» (28 de diciembre): manda el presupuesto ESCRITO, con poco dinero el plan arma una o dos
// campañas desde el principio, sin recompra no hay ascensión, y lo que ya venció no se propone como anuncio.
// ============================================================

const BASE = { tipo: "productos", destino: "whatsapp", cuenta: "historial", ticket: { valor: 50, origen: "cliente" }, invertir: { valor: 20, origen: "agencia" } };
const plan = (negocio, extra = {}) => planDelCiclo({ negocio: { ...BASE, ...negocio }, manual: {}, mes: "2026-12", cliente: { nombre: "Dcasa" }, ...extra });

describe("de dónde sale la inversión del mes", () => {
  it("el presupuesto escrito manda sobre lo que pediría la meta de ventas, que queda de referencia", () => {
    const p = plan({ presupuesto: { valor: 3000, origen: "cliente" }, metaVentas: { valor: 150000, origen: "agencia" } });
    expect(p).toMatchObject({ inversion: 3000, inversionDe: "presupuesto", inversionDeLaMeta: 30000 });
    expect(p.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(3000, 2);
  });

  it("lo escrito a mano en el plan manda sobre todo; sin presupuesto escrito, la meta; lo leído de Meta, al final", () => {
    const n = { presupuesto: { valor: 3000, origen: "cliente" }, metaVentas: { valor: 150000, origen: "agencia" } };
    expect(plan(n, { numeros: { inversion: 1200 } })).toMatchObject({ inversion: 1200, inversionDe: "escrita", inversionDeLaMeta: 30000 });
    expect(plan({ metaVentas: { valor: 10000, origen: "agencia" } })).toMatchObject({ inversion: 2000, inversionDe: "meta", inversionDeLaMeta: null });
    // Un presupuesto que vino de lo gastado en Meta no es «escrito»: la meta va delante.
    expect(plan({ presupuesto: { valor: 900, origen: "meta" }, metaVentas: { valor: 10000, origen: "agencia" } })).toMatchObject({ inversion: 2000, inversionDe: "meta" });
    expect(plan({ presupuesto: { valor: 900, origen: "meta" } })).toMatchObject({ inversion: 900, inversionDe: "meta-ads" });
  });
});

describe("con poco presupuesto, menos campañas desde el principio", () => {
  const ids = (p) => p.campanas.map((c) => c.id);

  it(`hasta ${INVERSION_DOS_CAMPANAS} al mes arma presentación y evaluación con todo el dinero, y lo dice`, () => {
    const p = plan({ presupuesto: { valor: 500, origen: "cliente" } });
    expect(ids(p)).toEqual(["presentacion", "evaluacion"]);
    expect(p.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(500, 2);
    expect(p.pocas).toMatchObject({ n: 2, fuera: ["conversion", "ascension"] });
    expect(p.avisos.find((a) => a.codigo === "pocas-campanas").texto).toMatch(/dos campañas/);
  });

  it(`hasta ${INVERSION_UNA_CAMPANA}, sólo presentación; por encima de ${INVERSION_DOS_CAMPANAS}, las de la cuenta (ascensión, desde más de ${INVERSION_ASCENSION})`, () => {
    expect(ids(plan({ presupuesto: { valor: 150, origen: "cliente" } }))).toEqual(["presentacion"]);
    const p = plan({ presupuesto: { valor: 601, origen: "cliente" } });
    expect(ids(p)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(p.pocas).toBeNull();
    expect(ids(plan({ presupuesto: { valor: 1001, origen: "cliente" } }))).toEqual(["presentacion", "evaluacion", "conversion", "ascension"]);
  });

  it("«Armar las cuatro», escoger las campañas o un reparto a mano mandan sobre la regla", () => {
    const n = { presupuesto: { valor: 500, origen: "cliente" } };
    expect(ids(plan(n, { ajustes: { todas: true } }))).toHaveLength(4);
    expect(ids(plan(n, { ajustes: { que: { campanas: ["conversion"] } } }))).toEqual(["conversion"]);
    expect(ids(plan(n, { reparto: JSON.stringify({ presentacion: 70, evaluacion: 10, conversion: 10, ascension: 10 }) }))).toHaveLength(4);
  });

  it("una cuenta nueva (que ya va con dos) no cambia; con muy poco, una", () => {
    expect(ids(plan({ cuenta: "nueva", presupuesto: { valor: 500, origen: "cliente" } }))).toEqual(["presentacion", "evaluacion"]);
    expect(plan({ cuenta: "nueva", presupuesto: { valor: 500, origen: "cliente" } }).pocas).toBeNull();
    expect(ids(plan({ cuenta: "nueva", presupuesto: { valor: 100, origen: "cliente" } }))).toEqual(["presentacion"]);
  });
});

describe("¿vuelven a comprar?", () => {
  const n = { presupuesto: { valor: 3000, origen: "cliente" } };
  it("sin contestar, el plan lleva ascensión y lo pregunta; con «no», no la arma y reparte ese dinero", () => {
    const sin = plan(n);
    expect(sin.preguntaRecompra).toBe(true);
    expect(sin.campanas.some((c) => c.id === "ascension")).toBe(true);
    const no = plan({ ...n, recompra: "no" });
    expect(no.campanas.map((c) => c.id)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(no.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(3000, 2);
    expect(no.avisos.some((a) => a.codigo === "sin-recompra")).toBe(true);
    expect(no.preguntaRecompra).toBe(false);
    const si = plan({ ...n, recompra: "si" });
    expect(si.campanas.some((c) => c.id === "ascension")).toBe(true);
    expect(si.preguntaRecompra).toBe(false);
  });
  it("escoger ascensión a mano manda aunque no vuelvan a comprar", () => {
    expect(plan({ ...n, recompra: "no" }, { ajustes: { que: { campanas: ["ascension"] } } }).campanas.map((c) => c.id)).toEqual(["ascension"]);
  });
});

// ============================================================
// Lo que la relectura del curso encontró faltando: el lugar, el género y los intereses de cada público, las cuatro
// condiciones de ascensión, los compradores de 180 días, el similar de compradores, la reserva.
// ============================================================

const ESTUDIO = {
  aprobadoAt: "2026-11-01T00:00:00.000Z",
  general: {
    rubro: "Muebles para el hogar", competidores: [{ nombre: "Casa Linda" }, { nombre: "Mueblería Sol" }],
    perfiles: [{ nombre: "Mamá práctica", quien: "Mamás de 30 a 45 años que amueblan su casa" }],
    nivel: { dominante: "problema", porque: "Saben que les falta espacio." },
  },
  productos: { p1: { elementos: { publico: "Mujeres de 28 a 50" } } },
};
const CATALOGO = { productos: [{ id: "p1", nombre: "Sofá cama Oslo", activo: true }, { id: "p2", nombre: "Mesa sin estudio", activo: true }] };

describe("la ascensión pide cuatro cosas juntas", () => {
  const ids = (p) => p.campanas.map((c) => c.id);
  const aviso = (p, codigo) => p.avisos.find((a) => a.codigo === codigo)?.texto ?? "";

  it(`sin historial dicho o sin más de ${INVERSION_ASCENSION} al mes no se arma, y dice qué falta`, () => {
    const poco = plan({ presupuesto: { valor: 900, origen: "cliente" }, recompra: "si" });
    expect(ids(poco)).toEqual(["presentacion", "evaluacion", "conversion"]);
    expect(poco.sinAscension).toHaveLength(1);
    expect(aviso(poco, "sin-ascension")).toMatch(/invertir más de .*1000.* al mes \(el plan va con .*900\)/);
    // El dinero de ascensión se reparte entre las que quedan.
    expect(poco.campanas.reduce((s, c) => s + c.presupuesto.mensual, 0)).toBeCloseTo(900, 2);
    // Justo 1.000 no es «más de 1.000».
    expect(ids(plan({ presupuesto: { valor: 1000, origen: "cliente" }, recompra: "si" }))).not.toContain("ascension");
    // Sin saber si la cuenta tiene historial tampoco, aunque haya dinero y recompra.
    const sinCuenta = plan({ cuenta: "", presupuesto: { valor: 3000, origen: "cliente" }, recompra: "si" });
    expect(ids(sinCuenta)).not.toContain("ascension");
    expect(aviso(sinCuenta, "sin-ascension")).toMatch(/historial/);
    expect(aviso(sinCuenta, "sin-ascension")).not.toMatch(/invertir más/);
    // Sin contestar la recompra y sin lo demás: también lo pide.
    expect(aviso(plan({ presupuesto: { valor: 900, origen: "cliente" } }), "sin-ascension")).toMatch(/vuelven a comprar/);
  });

  it("con las tres que se pueden saber se arma, y avisa de comprobar el tamaño del público de clientes", () => {
    const p = plan({ presupuesto: { valor: 1500, origen: "cliente" }, recompra: "si" });
    expect(ids(p)).toContain("ascension");
    expect(p.sinAscension).toEqual([]);
    expect(aviso(p, "ascension-publico")).toMatch(/todavía no se ha leído el tamaño/);
    expect(p.avisos.some((a) => a.codigo === "sin-ascension")).toBe(false);
  });

  it("«no vuelven a comprar» sigue diciéndolo con su aviso; escogerla a mano o «Armar las cuatro» mandan", () => {
    const no = plan({ presupuesto: { valor: 900, origen: "cliente" }, recompra: "no" });
    expect(no.avisos.some((a) => a.codigo === "sin-recompra")).toBe(true);
    expect(no.avisos.some((a) => a.codigo === "sin-ascension")).toBe(false);
    expect(ids(plan({ cuenta: "", presupuesto: { valor: 700, origen: "cliente" } }, { ajustes: { que: { campanas: ["ascension"] } } }))).toEqual(["ascension"]);
    expect(ids(plan({ cuenta: "", presupuesto: { valor: 700, origen: "cliente" } }, { ajustes: { todas: true } }))).toContain("ascension");
    // Con poco presupuesto, el porqué lo da el aviso de pocas campañas (no dos avisos de lo mismo).
    const pocas = plan({ presupuesto: { valor: 500, origen: "cliente" } });
    expect(pocas.pocas.todas).toContain("ascension");
    expect(pocas.avisos.some((a) => a.codigo === "sin-ascension")).toBe(false);
  });
});

describe("los públicos: compradores de 180 días, el similar y un solo conjunto con dos campañas", () => {
  const de = (p, id) => p.campanas.find((c) => c.id === id);

  it("con dos campañas, evaluación junta en UN conjunto a todos los que ya conocen la marca, clientes incluidos", () => {
    const p = plan({ presupuesto: { valor: 500, origen: "cliente" } });
    const eva = de(p, "evaluacion");
    expect(eva.conjuntos).toHaveLength(1);
    expect(eva.conjuntos[0].publico.publicos).toEqual(["interaccion-90", "mensajes-30", "clientes"]);
    expect(eva.conjuntos[0].excluye.publicos).toEqual([]);
    // En la web, quien visitó la web en lugar de quien escribió.
    const web = de(plan({ destino: "web", presupuesto: { valor: 500, origen: "cliente" } }), "evaluacion");
    expect(web.conjuntos[0].publico.publicos).toEqual(["interaccion-90", "visitas-30", "clientes"]);
    // Una cuenta nueva (presentación y evaluación) también; con conversión en el plan, los dos de siempre.
    expect(de(plan({ cuenta: "nueva", presupuesto: { valor: 2000, origen: "cliente" } }), "evaluacion").conjuntos).toHaveLength(1);
    expect(de(plan({ presupuesto: { valor: 900, origen: "cliente" } }), "evaluacion").conjuntos).toHaveLength(2);
  });

  it("los compradores de 180 días se excluyen de presentación y van en ascensión", () => {
    const p = plan({ presupuesto: { valor: 1500, origen: "cliente" }, recompra: "si" });
    for (const x of de(p, "presentacion").conjuntos) expect(x.excluye.publicos).toContain("compradores-180");
    expect(de(p, "ascension").conjuntos[0].publico.publicos).toEqual(["compradores-180", "clientes"]);
    expect(p.publicos.map((x) => x.id)).toContain("compradores-180");
  });

  it("el similar sale de quienes compraron si hay historial o recompra; si no, de quien interactuó, y lo dice", () => {
    const similar = (p) => de(p, "presentacion").conjuntos.find((x) => x.tipo === "similares");
    expect(similar(plan({ presupuesto: { valor: 1500, origen: "cliente" } })).publico.publicos).toEqual(["similares-clientes"]);
    expect(similar(plan({ cuenta: "", recompra: "si", presupuesto: { valor: 1500, origen: "cliente" } })).publico.publicos).toEqual(["similares-clientes"]);
    const sin = similar(plan({ cuenta: "", presupuesto: { valor: 1500, origen: "cliente" } }));
    expect(sin.publico.publicos).toEqual(["similares-1"]);
    expect(sin.nota).toMatch(/quienes interactuaron/);
  });

  it("en una tienda en la web, conversión suma a quien vio un producto y a quien empezó a pagar", () => {
    const p = plan({ destino: "web", presupuesto: { valor: 900, origen: "cliente" } });
    expect(de(p, "conversion").conjuntos[0].publico.publicos).toEqual(["pago-30", "carrito-30", "producto-30", "visitas-30"]);
    expect(p.publicos.filter((x) => x.id === "pago-30" || x.id === "producto-30")).toHaveLength(2);
  });
});

describe("cada público dice lugar, género y edad, y el de intereses, qué buscar", () => {
  const con = (cliente, extra = {}) => planDelCiclo({
    negocio: { ...BASE, presupuesto: { valor: 900, origen: "cliente" } }, manual: {}, mes: "2026-12", cliente: { nombre: "Dcasa", rubro: "Muebles", ...cliente },
    estudio: ESTUDIO, estudioAprobado: ESTUDIO, catalogo: CATALOGO, ...extra,
  });

  it("el lugar sale de «Lo esencial», o del país de la empresa; sin ninguno dice que falta y dónde escribirlo", () => {
    expect(lugarDelPlan({ lugar: "Ciudad de Panamá, envíos a todo el país" })).toMatchObject({ de: "esencial", pais: "PA", falta: "" });
    expect(lugarDelPlan({ pais: { id: "CO", nombre: "Colombia" } })).toMatchObject({ texto: "Colombia", de: "pais", pais: "CO" });
    expect(lugarDelPlan({})).toMatchObject({ texto: "", pais: "", falta: FALTA_LUGAR });
    const p = con({ lugar: "Ciudad de Panamá, envíos a todo el país" });
    const c1 = p.campanas[0].conjuntos[0];
    expect(c1.lugar).toBe("Ciudad de Panamá, envíos a todo el país");
    expect(c1.nombre).toBe("Intereses · Mamá práctica · 30-45 · Ciudad de Panamá");
    const campos = Object.fromEntries(guiaDeMontaje(conPiezas(p, [], {})).find((x) => x.id === "presentacion:c1").campos.map((f) => [f.etiqueta, f.valor]));
    expect(campos.Lugar).toMatch(/^Ciudad de Panamá, envíos a todo el país/);
    expect(campos["Género"]).toMatch(/^Mujeres/);
    expect(campos.Edad).toMatch(/30 a 45/);
    // Sin dato: no se inventa.
    const sin = con({});
    expect(sin.lugar.falta).toBe(FALTA_LUGAR);
    expect(sin.avisos.some((a) => a.codigo === "sin-lugar")).toBe(true);
    expect(sin.campanas[0].conjuntos[0].nombre).toBe("Intereses · Mamá práctica · 30-45");
    expect(guiaDeMontaje(conPiezas(sin, [], {})).find((x) => x.id === "presentacion:c1").campos.find((f) => f.etiqueta === "Lugar").valor).toBe(FALTA_LUGAR);
    expect(planATextoCiclo(conPiezas(sin, [], {}))).toContain(FALTA_LUGAR);
    // Una empresa de la plataforma sin nada escrito: su país.
    expect(con({ pais: { id: "MX", nombre: "México" } }).campanas[0].conjuntos[0].lugar).toBe("México");
  });

  it("el género sólo cuando el texto del público dice uno; «padres», «familias» o los dos son todos", () => {
    expect(generoDeTexto("Mamás de 30 a 45")).toBe("mujeres");
    expect(generoDeTexto("Hombres que entrenan")).toBe("hombres");
    expect(generoDeTexto("Mamás y papás primerizos")).toBe("");
    expect(generoDeTexto("Padres de niños pequeños")).toBe("");
    expect(generoDeTexto("Mujeres y hombres de 25 a 40")).toBe("");
    expect(generoDeTexto("Dueños de negocio")).toBe("");
    const p = con({ lugar: "Panamá" });
    // Sólo el de intereses lo lleva: a quien ya interactuó no se le recorta.
    expect(p.campanas[0].conjuntos.map((x) => x.genero)).toEqual(["mujeres", "todos", "todos"]);
    expect(p.campanas[1].conjuntos.every((x) => x.genero === "todos")).toBe(true);
  });

  it("los intereses salen del estudio APROBADO (rubro, productos con estudio y competencia); sin él, faltan", () => {
    expect(interesesDelEstudio(ESTUDIO, CATALOGO.productos)).toEqual([
      { texto: "Muebles para el hogar", de: "rubro" }, { texto: "Sofá cama Oslo", de: "producto" },
      { texto: "Casa Linda", de: "competencia" }, { texto: "Mueblería Sol", de: "competencia" },
    ]);
    expect(interesesDelEstudio(null, CATALOGO.productos)).toEqual([]);
    const p = con({ lugar: "Panamá" });
    const c1 = p.campanas[0].conjuntos[0];
    expect(c1.intereses.map((x) => x.texto)).toContain("Muebles para el hogar");
    // Sólo el conjunto de intereses los lleva.
    expect(p.campanas[0].conjuntos[1].intereses).toBeUndefined();
    const campo = guiaDeMontaje(conPiezas(p, [], {})).find((x) => x.id === "presentacion:c1").campos.find((f) => f.etiqueta === "Intereses para buscar");
    expect(campo.valor).toMatch(/Muebles para el hogar.*marcas del rubro: Casa Linda, Mueblería Sol/);
    expect(campo.copiar).toBe(true);
    // Un estudio sin aprobar no da intereses: se dice que faltan (no se sacan del rubro de la ficha).
    const borrador = con({ lugar: "Panamá" }, { estudio: { ...ESTUDIO, aprobadoAt: "" }, estudioAprobado: null });
    expect(borrador.campanas[0].conjuntos[0].intereses).toEqual([]);
    expect(borrador.avisos.some((a) => a.codigo === "sin-intereses")).toBe(true);
    // El nivel del mercado del estudio va de información: el reparto de niveles no cambia.
    expect(p.nivelMercado).toMatchObject({ nivel: "problema" });
    expect(p.campanas[0].nivelesAnuncios).toEqual(borrador.campanas[0].nivelesAnuncios);
  });
});

describe("para crecer: la mitad de los anuncios, de reserva", () => {
  it(`con historial y ${INVERSION_CRECER} al mes o más, cada conjunto de 4 a 6 anuncios deja la mitad apagada, y el plan dice cuáles`, () => {
    const p = conPiezas(plan({ presupuesto: { valor: 1000, origen: "cliente" }, recompra: "no" }), [], {});
    expect(p.paraCrecer).toBe(true);
    const pre = p.campanas[0];
    expect(pre).toMatchObject({ anunciosPorConjunto: 4, encendidos: 2, reservas: [false, false, true, true] });
    expect(p.avisos.find((a) => a.codigo === "crecer").texto).toMatch(/su propio conjunto con tres anuncios o más/);
    const g = guiaDeMontaje(p);
    expect(g.find((x) => x.id === "presentacion:a1").campos.find((f) => f.etiqueta === "Al subirlo").valor).toMatch(/^Encendido/);
    expect(g.find((x) => x.id === "presentacion:a4").campos.find((f) => f.etiqueta === "Al subirlo").valor).toMatch(/^Apagado/);
    expect(g.find((x) => x.id === "presentacion:a4").titulo).toMatch(/de reserva/);
    expect(planATextoCiclo(p)).toMatch(/2 encendidos y 2 de reserva/);
    // Con seis anuncios, tres y tres.
    const seis = plan({ presupuesto: { valor: 2000, origen: "cliente" }, recompra: "no" }, { manual: { anunciosPorConjunto: 6 } });
    expect(seis.campanas[0]).toMatchObject({ anunciosPorConjunto: 6, encendidos: 3 });
  });

  it("sin historial o con menos dinero, todos encendidos y la guía no lo menciona", () => {
    for (const n of [{ presupuesto: { valor: 900, origen: "cliente" } }, { cuenta: "", presupuesto: { valor: 3000, origen: "cliente" } }, { cuenta: "nueva", presupuesto: { valor: 3000, origen: "cliente" } }]) {
      const p = conPiezas(plan(n), [], {});
      expect(p.paraCrecer).toBe(false);
      expect(p.campanas.every((c) => c.encendidos === c.anunciosPorConjunto && c.reservas.every((r) => !r))).toBe(true);
      expect(guiaDeMontaje(p).some((x) => x.campos.some((f) => f.etiqueta === "Al subirlo"))).toBe(false);
      expect(p.avisos.some((a) => a.codigo === "crecer")).toBe(false);
    }
  });
});

describe("lo que ya venció no se propone", () => {
  it("una fiesta, una fecha escrita o «este mes» dicen hasta cuándo sirve la pieza", () => {
    expect(venceDePieza({ descripcion: "Feliz Día de las Madres a todas las mamás." }, "2026-12-08")).toMatchObject({ hasta: "2026-12-08", promo: false });
    expect(venceDePieza({ descripcion: "Oferta válida hasta el 15 de noviembre." }, "2026-11-03")).toMatchObject({ hasta: "2026-11-15" });
    expect(venceDePieza({ descripcion: "El sofá cama que se abre en diez segundos." }, "2026-11-03")).toBeNull();
    // Los dos que se escaparon el 28-dic: varios días escritos juntos y el recuento de un evento.
    const relampago = { fecha: "2026-12-15", vence: venceDePieza({ descripcion: "Oferta relámpago de Reyes Magos. Solo el 15, 16 y 17 de diciembre.", guion: "Solo el quince, dieciséis y diecisiete de diciembre." }, "2026-12-15") };
    expect(relampago.vence).toMatchObject({ hasta: "2026-12-17" });
    expect(piezaVencida(relampago, "2026-12-28")).toBe(true);
    const recuento = { fecha: "2026-12-05", vence: venceDePieza({ descripcion: "¡Así fue la gran final de nuestra Inauguración de la Navidad! Todavía quedan muchas sorpresas para este diciembre." }, "2026-12-05") };
    expect(recuento.vence).toMatchObject({ hasta: "2026-12-05", motivo: "Cuenta un evento que ya pasó." });
    expect(piezaVencida(recuento, "2026-12-28")).toBe(true);
    // La oferta que sigue vigente se queda.
    const vigente = { fecha: "2026-12-20", vence: venceDePieza({ descripcion: "Oferta de Reyes Magos: combos con 2 almohadas, hasta el 6 de enero." }, "2026-12-20") };
    expect(piezaVencida(vigente, "2026-12-28")).toBe(false);
    expect(piezaVencida({ vence: { hasta: "2026-11-15" } }, "2026-12-01")).toBe(true);
    expect(piezaVencida({ vence: { hasta: "2026-12-15" } }, "2026-12-01")).toBe(false);
    expect(piezaVencida({ vence: null }, "2026-12-01")).toBe(false);
  });

  const cal = (id, month, posts) => ({ id, year: 2026, month, days: posts.map(([dia, post]) => ({ date: `2026-${String(month + 1).padStart(2, "0")}-${dia}`, posts: [post] })) });
  const texto = "¿Tu sofá se hunde? El sofá cama que se abre en diez segundos. Escríbenos por WhatsApp y te asesoramos.";
  const madres = { id: "m1", format: "post", title: "Día de las Madres", descripcion: `Este 8 de diciembre celebramos a mamá: Feliz Día de las Madres. ${texto}`, pauta: { etapa: "presentacion" } };
  const normal = { id: "n1", format: "post", title: "Sofá cama", descripcion: texto, pauta: { etapa: "presentacion" } };

  it("el plan de enero no propone lo del Día de las Madres de diciembre, y lo dice; lo que no caduca sí va", () => {
    const cands = candidatasDelCalendario({ calendarios: [cal("c12", 11, [["08", madres], ["10", normal]])], destino: "whatsapp" });
    expect(cands.find((c) => c.postId === "m1").vence).toMatchObject({ promo: false });
    const enero = conPiezas(planDelCiclo({ negocio: { ...BASE, presupuesto: { valor: 3000, origen: "cliente" } }, manual: {}, mes: "2027-01", cliente: { nombre: "Dcasa" } }), cands, { hoy: "2026-12-28" });
    const puestas = enero.campanas.flatMap((c) => c.anuncios).filter((a) => a.pieza).map((a) => a.pieza.postId);
    expect(puestas).toContain("n1");
    expect(puestas).not.toContain("m1");
    expect(enero.avisos.find((a) => a.codigo === "vencidas").texto).toMatch(/Día de las Madres/);
  });

  it("lo escogido a mano se respeta aunque esté vencido, y se avisa en rojo", () => {
    const cands = candidatasDelCalendario({ calendarios: [cal("c12", 11, [["08", madres]])], destino: "whatsapp" });
    const base = planDelCiclo({ negocio: { ...BASE, presupuesto: { valor: 3000, origen: "cliente" } }, manual: {}, mes: "2027-01", cliente: { nombre: "Dcasa" } });
    const p = conPiezas(base, cands, { hoy: "2026-12-28", elegidos: { "presentacion:a1": { pieza: { calendarId: "c12", postId: "m1" } } } });
    expect(p.campanas[0].anuncios[0].pieza?.postId).toBe("m1");
    expect(p.avisos.find((a) => a.codigo === "escogida-vencida")).toMatchObject({ grave: true });
  });
});
