import { describe, it, expect } from "vitest";
import {
  armarCuadro, personasDelEstudio, mensajesDelEstudio, limpiarCuadro, asignarEnCuadro, frasesReales, frasesDeLaNota, ideasDeHueco, pideDeHueco,
  anunciosQueCorren, lugarDeAnuncio, pedidoDeCuadro, leerPropuestaDeCuadro, clavePersona, claveCasilla, nombreDelMes,
  MAX_MENSAJES_CUADRO, MIN_RESPUESTAS_PERSONA, GASTO_MINIMO_CASILLA, MAX_HUECOS, IDEAS_POR_HUECO, MAX_CITA, MAX_ASIGNADOS,
} from "./cuadroPersonas";
import { loteDeLaDireccion } from "./lotePauta";
import { notaDeLenguaje } from "./lenguajeCliente";

// ============================================================
// El cuadro persona × mensaje: lo que afirma, lo que deja en gris y lo que NUNCA inventa
// ============================================================

const CATALOGO = [
  { id: "sofa", nombre: "Sofá cama", precio: "$450", activo: true },
  { id: "colchon", nombre: "Colchón", precio: "$300", activo: true },
  { id: "viejo", nombre: "Mesa descontinuada", activo: false },
];
const angulo = (id, nombre, mas = {}) => ({ id, nombre, ...mas });
// Un producto sin sus maletas no es un estudio: hacen falta al menos tres.
const MALETAS = { publico: "Familias en apartamento", problema: "No hay dónde duerman las visitas", solucion: "Se abre en un gesto" };
const ESTUDIO = {
  aprobadoAt: "2026-11-01T00:00:00Z",
  general: {
    resumen: "Muebles en Panamá.",
    perfiles: [
      { nombre: "Mamá práctica", quien: "Mamás de 30 a 45 con niños pequeños en apartamento", dolor: "Las visitas no tienen dónde dormir", aspiracion: "Una sala ordenada que rinda" },
      { nombre: "Recién mudado", quien: "Jóvenes que alquilan su primer apartamento", dolor: "Poco presupuesto y poco espacio" },
    ],
    deseos: [],
  },
  productos: {
    sofa: {
      elementos: MALETAS,
      angulos: [
        angulo("visitas", "Las visitas", { problemaExterno: "No hay dónde duerman las visitas", solucion: "Se abre en un gesto", objecion: "Pensé que era incómodo", ganchos: ["¿Dónde duermen tus visitas?", "Una cama escondida en la sala"], publico: "frio" }),
        angulo("espacio", "El espacio", { diferencial: "Ocupa lo de un sofá normal", garantia: "Un año de garantía", publico: "tibio" }),
      ],
    },
    colchon: { elementos: MALETAS, angulos: [angulo("espalda", "La espalda", { problemaExterno: "Amanece con dolor de espalda" })] },
    viejo: { elementos: MALETAS, angulos: [angulo("barata", "Barata")] },
  },
};

const anuncio = (id, gasto, mas = {}) => ({ id, nombre: `Anuncio ${id}`, campana: "Campaña A", d30: { gasto, resultados: 3, costo: 1 }, d7: null, ...mas });
const publicacion = (cal, postId, anuncios, post = {}, mas = {}) => [`${cal}|${postId}`, { calendarId: cal, postId, red: "instagram", activo: true, visto: "2026-12-27", anuncios, post: { titulo: "Pieza", ...post }, ...mas }];
const enPauta = (publicaciones, mas = {}) => ({
  v: 1, leidoAt: "2026-12-27T15:00:00.000Z", moneda: "USD", referencia: 4, publicaciones: Object.fromEntries(publicaciones), externos: [],
  sinPublicacion: { nuevo: 0, otra: 0, sinDato: 0, lista: [] }, ...mas,
});
const respuesta = (id, respuestas, mas = {}) => ({ id, respuestas: JSON.stringify(respuestas), nombre: "", permiso: 0, producto: "", ...mas });
const casilla = (c, persona, mensaje) => c.casillas[claveCasilla(persona, mensaje)];
const P1 = clavePersona("Mamá práctica");
const P2 = clavePersona("Recién mudado");

describe("las personas y los mensajes salen del estudio aprobado", () => {
  it("dos personas como mucho, con su clave sin tildes; los mensajes, sólo de los productos activos", () => {
    expect(personasDelEstudio(ESTUDIO).map((p) => p.id)).toEqual(["mama-practica", "recien-mudado"]);
    expect(mensajesDelEstudio(ESTUDIO, CATALOGO).map((m) => m.clave)).toEqual(["sofa:visitas", "sofa:espacio", "colchon:espalda"]);
    expect(mensajesDelEstudio(ESTUDIO, CATALOGO)[0]).toMatchObject({ producto: "Sofá cama", publico: "frio", ganchos: ["¿Dónde duermen tus visitas?", "Una cama escondida en la sala"] });
    // Sin catálogo, los de todo el estudio.
    expect(mensajesDelEstudio(ESTUDIO).map((m) => m.clave)).toContain("viejo:barata");
  });

  it("sin estudio aprobado no hay cuadro: dice qué falta", () => {
    const c = armarCuadro({ estudio: null, catalogo: CATALOGO, enPauta: enPauta([]), mes: "2026-12" });
    expect(c).toMatchObject({ falta: "estudio", personas: [], mensajes: [], huecos: [] });
    expect(c.aviso).toMatch(/estudio de mercado aprobado/);
  });

  it("con personas pero sin mensajes de venta, dice que faltan los mensajes", () => {
    const sinAngulos = { ...ESTUDIO, productos: { sofa: { elementos: MALETAS } } };
    const c = armarCuadro({ estudio: sinAngulos, catalogo: CATALOGO, enPauta: enPauta([]), mes: "2026-12" });
    expect(c.falta).toBe("mensajes");
    expect(c.personas).toHaveLength(2);
    expect(c.huecos).toEqual([]);
  });
});

describe("cada casilla: cuántos anuncios y cuánto dinero", () => {
  const pauta = enPauta([
    publicacion("cal", "p1", [anuncio("11", 40), anuncio("12", 10.5)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
    publicacion("cal", "p2", [anuncio("21", 1)], { perfil: "Recién mudado", angulo: "sofa:espacio", productoId: "sofa" }),
    // Dejó de correr: no cuenta.
    publicacion("cal", "p3", [anuncio("31", 99)], { perfil: "Recién mudado", angulo: "visitas", productoId: "sofa" }, { activo: false }),
  ]);
  const c = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, mes: "2026-12", hoy: "2026-12-28" });

  it("deduce la persona del perfil de la pieza y el mensaje del id del ángulo que guardó el lote", () => {
    expect(casilla(c, P1, "sofa:visitas")).toMatchObject({ anuncios: 2, gasto: 50.5, estado: "activa", gris: false });
    expect(c.anuncios.find((a) => a.id === "11")).toMatchObject({ persona: P1, mensaje: "sofa:visitas", origen: { persona: "pieza", mensaje: "pieza" } });
    expect(c.sinAsignar).toEqual([]);
    expect(c.provisional).toBe(false);
  });

  it("una casilla con menos gasto que el número mágico va en gris: todavía no se sabe", () => {
    expect(c.gastoMinimo).toBe(4);
    expect(casilla(c, P2, "sofa:espacio")).toMatchObject({ anuncios: 1, gasto: 1, estado: "poco", gris: true });
    expect(casilla(c, P2, "sofa:espacio").motivo).toMatch(/Todavía no se sabe/);
    // Ni es un hueco ni cuenta como cubierta.
    expect(c.huecos.some((h) => h.persona === P2 && h.mensaje === "sofa:espacio")).toBe(false);
  });

  it("sin número mágico, el mínimo es el fijo", () => {
    const sinReferencia = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: { ...pauta, referencia: null }, mes: "2026-12" });
    expect(sinReferencia.gastoMinimo).toBe(GASTO_MINIMO_CASILLA);
  });

  it("lo que dejó de correr no cuenta, y los totales por persona y por mensaje cuadran", () => {
    expect(casilla(c, P2, "sofa:visitas")).toMatchObject({ anuncios: 0, estado: "hueco" });
    expect(c.personas.map((p) => [p.id, p.anuncios, p.gasto])).toEqual([[P1, 2, 50.5], [P2, 1, 1]]);
    expect(c.mensajes.find((m) => m.clave === "sofa:visitas")).toMatchObject({ anuncios: 2, gasto: 50.5 });
  });

  it("es del mes en curso y dice cuándo se leyó", () => {
    expect(c).toMatchObject({ mes: "2026-12", nombreMes: "diciembre de 2026", leidoAt: "2026-12-27T15:00:00.000Z", moneda: "USD", sinLectura: false });
    expect(nombreDelMes("2026-01")).toBe("enero de 2026");
    expect(nombreDelMes("x")).toBe("");
  });

  it("los mensajes más usados van primero, con tope de columnas y «ver todos»", () => {
    expect(c.mensajes[0].clave).toBe("sofa:visitas");
    const muchos = { ...ESTUDIO, productos: { sofa: { elementos: MALETAS, angulos: ["a", "b", "c", "d", "e"].map((x) => angulo(x, `Mensaje ${x}`)) }, colchon: { elementos: MALETAS, angulos: ["f", "g", "h"].map((x) => angulo(x, `Mensaje ${x}`)) } } };
    const usado = enPauta([publicacion("cal", "p1", [anuncio("11", 40)], { perfil: "Mamá práctica", angulo: "h", productoId: "colchon" })]);
    const corto = armarCuadro({ estudio: muchos, catalogo: CATALOGO, enPauta: usado, mes: "2026-12" });
    expect(corto.mensajes).toHaveLength(MAX_MENSAJES_CUADRO);
    expect(corto.mensajesTotal).toBe(8);
    expect(corto.mensajes[0].clave).toBe("colchon:h");
    expect(corto.mensajes[1].clave).toBe("sofa:a");
    // Los desplegables de asignar llevan todos, también los que no se ven.
    expect(corto.opcionesMensaje).toHaveLength(8);
    const entero = armarCuadro({ estudio: muchos, catalogo: CATALOGO, enPauta: usado, mes: "2026-12", todos: true });
    expect(entero.mensajes).toHaveLength(8);
    expect(Object.keys(entero.casillas)).toHaveLength(16);
  });
});

describe("a quién le habla cada anuncio", () => {
  const pauta = enPauta([
    // Una pieza de antes: su foto no guardó el perfil (y su ángulo no es del estudio).
    publicacion("cal", "p1", [anuncio("11", 40)], { angulo: "otra-cosa", productoId: "sofa" }),
    // El ángulo de su hueco en el plan de campañas.
    publicacion("cal", "p2", [anuncio("21", 20)], { perfil: "Recién mudado" }),
  ], { sinPublicacion: { nuevo: 2, otra: 0, sinDato: 0, lista: [{ id: "91", nombre: "Subido", campana: "Campaña B", tipo: "nuevo", gasto30: 12 }, { id: "92", nombre: "Otro", campana: "Campaña B", tipo: "nuevo" }] } });
  const plan = new Map([["cal|p2", { clave: "colchon:espalda", nombre: "La espalda" }]]);

  it("lo que no se puede deducir sale en «Sin asignar», también los que no tienen publicación del calendario", () => {
    const c = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, mes: "2026-12", angulosDePlan: plan });
    expect(c.sinAsignar.map((a) => a.id)).toEqual(["11", "91", "92"]);
    expect(c.anuncios.find((a) => a.id === "21")).toMatchObject({ persona: P2, mensaje: "colchon:espalda", origen: { persona: "pieza", mensaje: "plan" } });
    expect(c.anuncios.find((a) => a.id === "91")).toMatchObject({ gasto: 12, persona: "", mensaje: "" });
    expect(c.provisional).toBe(true);
    expect(c.aviso).toMatch(/3 anuncios sin asignar/);
  });

  it("lo asignado a mano manda, mitad por mitad, y suma su gasto a la casilla", () => {
    const asignados = { v: 1, asignados: { 91: { persona: P1, mensaje: "sofa:visitas", por: "Juan", at: "2026-12-28T10:00:00Z" }, 11: { persona: P1, mensaje: "", por: "Juan", at: "2026-12-28T10:00:00Z" } } };
    const c = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, asignados, mes: "2026-12", angulosDePlan: plan });
    expect(casilla(c, P1, "sofa:visitas")).toMatchObject({ anuncios: 1, gasto: 12, estado: "activa" });
    // La 11 tiene persona (a mano) pero no mensaje: cuenta para la persona y sigue «sin asignar».
    expect(c.anuncios.find((a) => a.id === "11")).toMatchObject({ persona: P1, mensaje: "", origen: { persona: "mano", mensaje: "" } });
    expect(c.personas.find((p) => p.id === P1).anuncios).toBe(2);
    expect(c.sinAsignar.map((a) => a.id)).toEqual(["11", "92"]);
  });

  it("una asignación a una persona o un mensaje que ya no están en el estudio no cuenta", () => {
    const a = { id: "91", post: null, publicacion: "" };
    const personas = personasDelEstudio(ESTUDIO);
    const mensajes = mensajesDelEstudio(ESTUDIO, CATALOGO);
    expect(lugarDeAnuncio(a, { personas, mensajes, asignados: { 91: { persona: "ya-no-existe", mensaje: "sofa:borrado" } } })).toEqual({ persona: "", mensaje: "", origen: { persona: "", mensaje: "" } });
  });

  it("los anuncios que corren no se repiten y traen su gasto de 30 días", () => {
    expect(anunciosQueCorren(pauta).map((a) => [a.id, a.gasto])).toEqual([["11", 40], ["21", 20], ["91", 12], ["92", 0]]);
  });
});

describe("lo que se guarda", () => {
  const personas = personasDelEstudio(ESTUDIO);
  const mensajes = mensajesDelEstudio(ESTUDIO, CATALOGO);
  const opciones = { por: "Juan", at: "2026-12-28T10:00:00Z", personas, mensajes };

  it("se asigna, se cambia y se quita; lo que no es del estudio se rechaza", () => {
    const uno = asignarEnCuadro(null, { 91: { persona: P1, mensaje: "sofa:visitas" }, 92: { persona: "inventada", mensaje: "sofa:visitas" }, "id con espacios": { persona: P1 } }, opciones);
    expect(uno).toMatchObject({ cambiados: 1, rechazados: 2 });
    expect(uno.cuadro).toEqual({ v: 1, asignados: { 91: { persona: P1, mensaje: "sofa:visitas", por: "Juan", at: "2026-12-28T10:00:00Z" } }, actualizado: "2026-12-28T10:00:00Z" });
    // Aceptar lo que propuso la IA queda dicho.
    const dos = asignarEnCuadro(uno.cuadro, { 93: { persona: P2, mensaje: "", ia: true } }, opciones);
    expect(dos.cuadro.asignados[93]).toMatchObject({ persona: P2, mensaje: "", ia: true });
    // Quitar.
    const tres = asignarEnCuadro(dos.cuadro, { 91: null, 93: { persona: "", mensaje: "" } }, opciones);
    expect(tres.cuadro.asignados).toEqual({});
    expect(tres.cambiados).toBe(2);
  });

  it("lo guardado se limpia: sin lo roto y con tope", () => {
    expect(limpiarCuadro("{roto")).toEqual({ v: 1, asignados: {}, actualizado: null });
    expect(limpiarCuadro({ asignados: { 1: { persona: "", mensaje: "" }, 2: "x", 3: { persona: "a", mensaje: "b:c", por: "Ana", at: "t", sobra: 1 } } }).asignados).toEqual({ 3: { persona: "a", mensaje: "b:c", por: "Ana", at: "t" } });
    const muchos = Object.fromEntries(Array.from({ length: MAX_ASIGNADOS + 20 }, (_, i) => [String(1000 + i), { persona: "a", mensaje: "", at: `2026-12-${String(i).padStart(4, "0")}` }]));
    expect(Object.keys(limpiarCuadro({ asignados: muchos }).asignados)).toHaveLength(MAX_ASIGNADOS);
  });
});

describe("las frases reales de los clientes", () => {
  const voz = [
    respuesta("v1", { porque: "Llegaron puntuales y no dañaron la tela", freno: "Pensé que un sofá cama era incómodo para dormir", problema: "Cuando llegaban visitas no tenían dónde dormir" }, { producto: "sofa" }),
    respuesta("v2", { porque: "ok" }),
  ];

  it("salen de la encuesta y de la nota de lenguaje, tal cual; lo de la competencia y las reglas no entran", () => {
    const nota = notaDeLenguaje({
      temas: [
        { id: "dolor", nombre: "Cómo cuentan su problema", veces: 2, frases: [{ texto: "me da pena cuando llegan visitas", veces: 2 }] },
        { id: "competencia", nombre: "Lo que odian de otras opciones", veces: 1, frases: [{ texto: "el otro se hundió al mes", veces: 1 }] },
      ],
      patrones: [],
    }, { marca: "Dcasa" });
    expect(frasesDeLaNota(nota)).toEqual([{ texto: "me da pena cuando llegan visitas", tema: "dolor" }]);
    const r = frasesReales({ voz, lenguaje: nota });
    expect(r.respuestas).toBe(2);
    expect(r.hayNota).toBe(true);
    expect(r.frases.map((f) => [f.texto, f.fuente, f.clase])).toEqual([
      ["Cuando llegaban visitas no tenían dónde dormir", "encuesta", "problema"],
      ["Llegaron puntuales y no dañaron la tela", "encuesta", "valor"],
      ["Pensé que un sofá cama era incómodo para dormir", "encuesta", "duda"],
      ["me da pena cuando llegan visitas", "lenguaje", "problema"],
    ]);
    // «ok» no es una frase.
    expect(r.frases.some((f) => f.texto === "ok")).toBe(false);
  });

  it("una nota escrita a mano, sin títulos, también vale", () => {
    expect(frasesDeLaNota("Dicen mucho «me da pena cuando llegan visitas» y poco más.")).toEqual([{ texto: "me da pena cuando llegan visitas", tema: "" }]);
  });

  it("una frase larga se corta en una palabra, sin cambiarla", () => {
    const larga = `Cuando llegaban visitas ${"no tenían dónde dormir y ".repeat(20)}fin`;
    const [f] = frasesReales({ voz: [respuesta("v9", { porque: larga })] }).frases;
    expect(f.texto.length).toBeLessThanOrEqual(MAX_CITA);
    expect(f.texto.endsWith("…")).toBe(true);
    expect(larga.startsWith(f.texto.slice(0, -1))).toBe(true);
  });

  it("sin ninguna respuesta ni nota, cada persona dice «sin frases reales todavía» y el paso para conseguirlas", () => {
    const c = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: enPauta([]), mes: "2026-12" });
    for (const p of c.personas) {
      expect(p.voz).toMatchObject({ estado: "sin", respuestas: 0, frases: [], texto: "Sin frases reales todavía." });
      expect(p.voz.paso).toMatch(/encuesta «Tu opinión».*Marca → WhatsApp/);
    }
  });

  it(`con menos de ${MIN_RESPUESTAS_PERSONA} respuestas que se le parezcan, no se afirma cómo habla una persona`, () => {
    const pocas = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: enPauta([]), voz, mes: "2026-12" });
    const mama = pocas.personas.find((p) => p.id === P1);
    expect(mama.voz).toMatchObject({ estado: "poca", respuestas: 1 });
    expect(mama.voz.texto).toMatch(/Todavía no se sabe cómo habla/);
    expect(mama.voz.frases[0]).toEqual({ texto: "Cuando llegaban visitas no tenían dónde dormir", fuente: "encuesta", de: "respuesta de la encuesta" });
    const tres = [
      ...voz,
      respuesta("v3", { porque: "Mis visitas ya tienen dónde dormir en el apartamento" }),
      respuesta("v4", { problema: "Las visitas dormían en el piso de la sala con los niños" }),
    ];
    const bastantes = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: enPauta([]), voz: tres, mes: "2026-12" });
    expect(bastantes.personas.find((p) => p.id === P1).voz).toMatchObject({ estado: "ok", respuestas: 3 });
    expect(bastantes.personas.find((p) => p.id === P1).voz.paso).toBeUndefined();
  });
});

describe("los huecos y sus tres ideas", () => {
  const voz = [
    respuesta("v1", { porque: "Llegaron puntuales y no dañaron la tela", freno: "Pensé que un sofá cama era incómodo para dormir", problema: "Cuando llegaban visitas no tenían dónde dormir" }, { producto: "sofa" }),
  ];
  const pauta = enPauta([publicacion("cal", "p1", [anuncio("11", 40)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" })]);
  const c = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, voz, mes: "2026-12", hoy: "2026-12-28" });

  it("primero las personas sin NINGÚN anuncio; después, los mensajes que no se le han probado a cada una", () => {
    expect(c.huecos.map((h) => [h.tipo, h.persona, h.mensaje])).toEqual([
      ["persona", P2, "sofa:visitas"], ["persona", P2, "sofa:espacio"], ["persona", P2, "colchon:espalda"],
      ["mensaje", P1, "sofa:espacio"], ["mensaje", P1, "colchon:espalda"],
    ]);
    expect(c.huecosTotal).toBe(5);
    expect(c.huecos[0].titulo).toMatch(/A «Recién mudado» no le habla ningún anuncio/);
    expect(c.huecos[1].titulo).toBe("Otro mensaje para empezar con «Recién mudado»: «El espacio».");
    expect(c.huecos[3].titulo).toBe("A «Mamá práctica» no se le ha probado «El espacio».");
  });

  it("si ninguna persona tiene anuncios, se reparten: una y luego la otra, con tope", () => {
    const vacio = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: enPauta([]), mes: "2026-12" });
    expect(vacio.huecos.slice(0, 4).map((h) => h.persona)).toEqual([P1, P2, P1, P2]);
    expect(vacio.huecos.length).toBeLessThanOrEqual(MAX_HUECOS);
    expect(vacio.aviso).toMatch(/No corre ningún anuncio/);
  });

  it("cada hueco trae tres ideas, cada una con la frase real en que se apoya y de dónde sale", () => {
    const h = c.huecos[0];
    expect(h.ideas).toHaveLength(IDEAS_POR_HUECO);
    expect(h.ideas.map((i) => i.titulo)).toEqual(["Su problema, con sus palabras", "Por qué escogerte", "La duda que frena"]);
    expect(h.ideas.map((i) => i.cita)).toEqual([
      { texto: "Cuando llegaban visitas no tenían dónde dormir", fuente: "encuesta", de: "respuesta de la encuesta" },
      { texto: "Llegaron puntuales y no dañaron la tela", fuente: "encuesta", de: "respuesta de la encuesta" },
      { texto: "Pensé que un sofá cama era incómodo para dormir", fuente: "encuesta", de: "respuesta de la encuesta" },
    ]);
    // El gancho sale del ángulo del estudio; el texto, de sus campos.
    expect(h.ideas[0].gancho).toBe("¿Dónde duermen tus visitas?");
    expect(h.ideas[0].texto).toMatch(/No hay dónde duerman las visitas\..*Se abre en un gesto\..*Para Recién mudado/);
    expect(h.ideas[2].texto).toMatch(/Pensé que era incómodo\. Sin prometer una garantía que el estudio no tiene\./);
  });

  it("NUNCA inventa una frase: toda cita está tal cual en lo que dijeron los clientes", () => {
    const dichas = new Set(frasesReales({ voz }).frases.map((f) => f.texto));
    const citas = c.huecos.flatMap((h) => h.ideas.map((i) => i.cita?.texto).filter(Boolean));
    expect(citas.length).toBeGreaterThan(0);
    for (const cita of citas) expect(dichas.has(cita)).toBe(true);
  });

  it("sin frase real, la idea sale sin cita y lo dice", () => {
    const sinVoz = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, mes: "2026-12" });
    for (const idea of sinVoz.huecos[0].ideas) {
      expect(idea.cita).toBeNull();
      expect(idea.sinCita).toMatch(/Sin frase real de un cliente todavía/);
      expect(idea.gancho).toBeTruthy();
    }
    // Con una sola frase, la lleva una idea y las otras dos lo dicen.
    const una = ideasDeHueco(personasDelEstudio(ESTUDIO)[0], mensajesDelEstudio(ESTUDIO, CATALOGO)[0], frasesReales({ voz: [respuesta("v", { porque: "Llegaron puntuales y no dañaron la tela" })] }).frases);
    expect(una.map((i) => Boolean(i.cita))).toEqual([false, true, false]);
  });

  it("la garantía y el gancho de una idea son sólo los del estudio: si no trae gancho, va vacío", () => {
    const [persona] = personasDelEstudio(ESTUDIO);
    const espacio = mensajesDelEstudio(ESTUDIO, CATALOGO).find((m) => m.clave === "sofa:espacio");
    const ideas = ideasDeHueco(persona, espacio, []);
    expect(ideas[2].texto).toMatch(/Con la prueba real del estudio: Un año de garantía\./);
    expect(ideas.map((i) => i.gancho)).toEqual(["", "Ocupa lo de un sofá normal", ""]);
  });

  it("«Crear estos anuncios» abre el lote con esa persona y ese mensaje", () => {
    const h = c.huecos[0];
    const lote = loteDeLaDireccion(new URLSearchParams(h.lote));
    expect(lote).toMatchObject({ alcance: "anuncios", cuantas: { problema: 3 }, productoId: "sofa", angulo: "visitas", perfil: "Recién mudado" });
    expect(lote.indicacion).toMatch(/^Anuncios para «Recién mudado» con el mensaje «Las visitas» \(Sofá cama\): tres ganchos distintos\./);
    expect(lote.indicacion).toMatch(/«Cuando llegaban visitas no tenían dónde dormir»/);
    expect(lote.indicacion).toMatch(/no es un testimonio con nombre/);
    expect(lote.indicacion.length).toBeLessThanOrEqual(400);
    // Un mensaje para público tibio, por el producto.
    expect(loteDeLaDireccion(new URLSearchParams(c.huecos[1].lote)).cuantas).toEqual({ producto: 3 });
  });

  it("la indicación nunca lleva una frase a medias", () => {
    const [persona] = personasDelEstudio(ESTUDIO);
    const [mensaje] = mensajesDelEstudio(ESTUDIO, CATALOGO);
    const largas = ["a", "b", "c"].map((x) => ({ cita: { texto: `${x} ${"palabra ".repeat(26)}fin` } }));
    const pide = pideDeHueco(persona, mensaje, largas);
    expect(pide.length).toBeLessThanOrEqual(400);
    expect(pide.endsWith("fin»")).toBe(true);
  });

  it("si los anuncios no se han leído nunca, todo va en gris y no se afirma ningún hueco", () => {
    const nunca = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: null, voz, mes: "2026-12" });
    expect(nunca.sinLectura).toBe(true);
    expect(Object.values(nunca.casillas).every((x) => x.estado === "sin-dato" && x.gris)).toBe(true);
    expect(nunca.huecos).toEqual([]);
    expect(nunca.aviso).toMatch(/Todavía no se han leído los anuncios/);
  });

  it("avisa si la lectura es vieja", () => {
    const viejo = armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, enPauta: pauta, mes: "2027-01", hoy: "2027-01-20" });
    expect(viejo.aviso).toMatch(/se leyeron hace 23 días/);
    expect(c.aviso).toBe("");
  });
});

describe("«Proponer con IA»", () => {
  const personas = personasDelEstudio(ESTUDIO);
  const mensajes = mensajesDelEstudio(ESTUDIO, CATALOGO);
  const anuncios = [
    { id: "91", nombre: "Visitas en casa · mamás", campana: "Presentación", titulo: "", persona: "", mensaje: "" },
    { id: "92", nombre: "Copia de anuncio", campana: "Presentación", titulo: "", persona: P2, mensaje: "" },
    { id: "93", nombre: "Anuncio 3", campana: "", titulo: "", persona: "", mensaje: "" },
  ];

  it("el pedido lleva las personas, los mensajes y los anuncios con sus códigos, y lo que ya se sabe", () => {
    const p = pedidoDeCuadro({ marca: "Dcasa", personas, mensajes, anuncios });
    expect(p).toMatch(/P1\. Mamá práctica: Mamás de 30 a 45/);
    expect(p).toMatch(/M1\. Las visitas \(Sofá cama\): No hay dónde duerman las visitas; Se abre en un gesto/);
    expect(p).toMatch(/1\. «Visitas en casa · mamás» · campaña «Presentación»/);
    expect(p).toMatch(/2\. «Copia de anuncio» · campaña «Presentación» · persona ya sabida: P2/);
    expect(p).toMatch(/vale más vacío que adivinado/);
  });

  it("lee sólo lo que es de las listas, no cambia lo que ya se sabía y no propone lo que no sabe", () => {
    const texto = `Aquí va:\n${JSON.stringify({ anuncios: [
      { n: 1, persona: "P1", mensaje: "M1", porque: "Dice visitas y mamás." },
      { n: 2, persona: "P1", mensaje: "M3", porque: "Habla de la espalda." },
      { n: 3, persona: "", mensaje: "", porque: "No dice nada." },
      { n: 9, persona: "P1", mensaje: "M1" },
      { n: 1, persona: "P2", mensaje: "M2" },
    ] })}`;
    expect(leerPropuestaDeCuadro(texto, { personas, mensajes, anuncios })).toEqual({
      91: { persona: P1, mensaje: "sofa:visitas", porque: "Dice visitas y mamás." },
      // La persona ya se sabía (P2): no la cambia.
      92: { persona: P2, mensaje: "colchon:espalda", porque: "Habla de la espalda." },
    });
    expect(leerPropuestaDeCuadro(JSON.stringify({ anuncios: [{ n: 1, persona: "P7", mensaje: "Las visitas" }] }), { personas, mensajes, anuncios })).toEqual({});
    expect(leerPropuestaDeCuadro("no es json", { personas, mensajes, anuncios })).toBeNull();
  });
});
