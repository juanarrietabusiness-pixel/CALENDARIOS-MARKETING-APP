import { describe, it, expect } from "vitest";
import {
  armarCuadro, personasDelEstudio, mensajesDelEstudio, limpiarCuadro, asignarEnCuadro, frasesReales, frasesDeLaNota, ideasDeHueco, pideDeHueco,
  anunciosQueCorren, lugarDeAnuncio, pedidoDeCuadro, leerPropuestaDeCuadro, clavePersona, claveCasilla, nombreDelMes,
  anunciosApagados, juicioDeAnuncios, pesoDePersonas, vocesDeClientes, repartirPiezas, crucesCubiertos,
  MAX_MENSAJES_CUADRO, MIN_RESPUESTAS_PERSONA, GASTO_MINIMO_CASILLA, MAX_HUECOS, IDEAS_POR_HUECO, MAX_CITA, MAX_ASIGNADOS,
  MIN_VOCES_PERSONAS, MIN_RESULTADOS_CASILLA, MIN_DIAS_CASILLA, PUNTOS_DE_BRECHA, PARA_TODOS, REPARTO_TANDA, PIEZAS_TANDA,
} from "./cuadroPersonas";
import { juntarEnPauta } from "./enPauta";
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
  it("las personas del estudio, con su clave sin tildes; los mensajes, sólo de los productos activos", () => {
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
    // Con las veces que la nota dice que se repite (cuántos comentarios lo dicen).
    expect(frasesDeLaNota(nota)).toEqual([{ texto: "me da pena cuando llegan visitas", tema: "dolor", veces: 2 }]);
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

// ============================================================
// Lo que salió de releer el curso: mínimos para afirmar, cuánto pesa cada persona, la diferencia con el dinero, las
// tres cosas que se descartan, los «para todos», las cuentas que suman, el reparto de la próxima tanda y los cruces
// ============================================================

const HOY = "2026-12-28";
/** Un anuncio con sus resultados de 30 días y el día en que se creó. */
const medido = (id, gasto, resultados, creado = "2026-12-01", mas = {}) => anuncio(id, gasto, { d30: { gasto, resultados, costo: resultados ? gasto / resultados : null }, creado, ...mas });
/** `n` respuestas de la encuesta que se parecen a una persona (cada una distinta: dos iguales cuentan una). */
const comoMama = (n, desde = 0) => Array.from({ length: n }, (_, i) => respuesta(`m${desde + i}`, { problema: `Las visitas dormían en el piso de la sala con los niños, caso ${desde + i}` }));
const comoMudado = (n, desde = 0) => Array.from({ length: n }, (_, i) => respuesta(`r${desde + i}`, { problema: `Con poco presupuesto alquilé mi primer apartamento, caso ${desde + i}` }));
/** Una nota «Lenguaje del cliente» con una duda de quien todavía no compra y se parece a «Recién mudado». */
const NOTA_DUDA = notaDeLenguaje({
  temas: [{ id: "duda", nombre: "Sus dudas y objeciones", veces: 4, frases: [{ texto: "no sé si el presupuesto me alcanza para alquilar el primer apartamento", veces: 4 }] }],
  patrones: [],
}, { marca: "Dcasa" });
const cuadro = (mas) => armarCuadro({ estudio: ESTUDIO, catalogo: CATALOGO, mes: "2026-12", hoy: HOY, ...mas });
/** Un estudio con OCHO mensajes (cinco del sofá y tres del colchón): más de los que caben como columnas. */
const OCHO_MENSAJES = { ...ESTUDIO, productos: { sofa: { elementos: MALETAS, angulos: ["a", "b", "c", "d", "e"].map((x) => angulo(x, `Mensaje ${x}`)) }, colchon: { elementos: MALETAS, angulos: ["f", "g", "h"].map((x) => angulo(x, `Mensaje ${x}`)) } } };

describe("mínimos para afirmar algo de una casilla", () => {
  it(`con menos de ${MIN_RESULTADOS_CASILLA} resultados o de ${MIN_DIAS_CASILLA} días no se dice si rinde: todavía no se sabe`, () => {
    const c = cuadro({ enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 60, 12)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
      // Muchos resultados, pero creado hace tres días.
      publicacion("cal", "p2", [medido("21", 60, 45, "2026-12-25")], { perfil: "Recién mudado", angulo: "sofa:espacio", productoId: "sofa" }),
    ]) });
    const pocos = casilla(c, P1, "sofa:visitas");
    expect(pocos).toMatchObject({ estado: "activa", gris: false, resultados: 12, dias: 27, juicio: { estado: "pronto" } });
    expect(pocos.juicio.texto).toBe("Todavía no se sabe si rinde: lleva 12 resultados en 27 días (hacen falta 30 resultados y 7 días).");
    expect(casilla(c, P2, "sofa:espacio").juicio).toMatchObject({ estado: "pronto" });
    expect(casilla(c, P2, "sofa:espacio").juicio.texto).toMatch(/45 resultados en 3 días/);
    // La persona tampoco se juzga, y lo que ya decía «poco» o «hueco» no lleva juicio.
    expect(c.personas.find((p) => p.id === P1).juicio).toMatchObject({ estado: "pronto" });
    expect(casilla(c, P1, "sofa:espacio").juicio).toBeUndefined();
  });

  it("con resultados y días de sobra, se compara con el número mágico: rinde o sale caro", () => {
    const c = cuadro({ enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 60, 40), medido("12", 30, 5)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
      publicacion("cal", "p2", [medido("21", 300, 40)], { perfil: "Recién mudado", angulo: "sofa:espacio", productoId: "sofa" }),
    ]) });
    // 90 entre 45 resultados = 2 por resultado; el número mágico de la lectura es 4.
    expect(casilla(c, P1, "sofa:visitas")).toMatchObject({ resultados: 45, costo: 2, juicio: { estado: "rinde" } });
    expect(casilla(c, P1, "sofa:visitas").juicio.texto).toMatch(/^Rinde: 45 resultados a .*2,00.* cada uno \(tu número mágico es/);
    expect(casilla(c, P2, "sofa:espacio").juicio).toMatchObject({ estado: "caro" });
    expect(casilla(c, P2, "sofa:espacio").juicio.texto).toMatch(/^Sale caro: .*más que tu número mágico/);
  });

  it("sin número mágico no dice si rinde; con resultados distintos, no los suma", () => {
    const ads = [{ gasto: 60, resultados: 40, creado: "2026-12-01", tipoResultado: "conversacion" }];
    expect(juicioDeAnuncios(ads, { referencia: null, hoy: HOY })).toMatchObject({ estado: "sin-referencia", costo: 1.5 });
    expect(juicioDeAnuncios([...ads, { gasto: 10, resultados: 900, creado: "2026-12-01", tipoResultado: "alcance" }], { referencia: 4, hoy: HOY })).toMatchObject({ estado: "sin-dato", costo: null });
    expect(juicioDeAnuncios(ads, { referencia: 4, hoy: HOY }).estado).toBe("rinde");
  });

  it("una foto de antes no guardó los resultados ni los días de los anuncios subidos a mano: no se sabe, y lo dice", () => {
    const vieja = enPauta([], { sinPublicacion: { nuevo: 1, otra: 0, sinDato: 0, lista: [{ id: "91", nombre: "Subido", campana: "B", tipo: "nuevo", gasto30: 80 }] } });
    const asignados = { asignados: { 91: { persona: P1, mensaje: "sofa:visitas", por: "Juan", at: "t" } } };
    const c = cuadro({ enPauta: vieja, asignados });
    expect(casilla(c, P1, "sofa:visitas")).toMatchObject({ estado: "activa", resultados: null, juicio: { estado: "sin-dato" } });
    expect(casilla(c, P1, "sofa:visitas").juicio.texto).toMatch(/no se guardaron los resultados/);
    // La foto de ahora sí los guarda (y el día en que Meta dice que se creó).
    const { enPauta: nueva } = juntarEnPauta({
      anuncios: [{ id: "91", nombre: "Subido", campana: "B", tipoResultado: "conversacion", d30: { gasto: 80, resultados: 40 }, creado: "2026-12-01T10:00:00-0500", creativo: null }],
      hoy: HOY, leidoAt: "2026-12-27T15:00:00.000Z", referencia: 4,
    });
    expect(nueva.sinPublicacion.lista[0]).toMatchObject({ id: "91", gasto30: 80, resultados30: 40, creado: "2026-12-01", tipoResultado: "conversacion" });
    expect(nueva.leidos).toEqual({ anuncios: 1, gasto30: 80 });
    expect(casilla(cuadro({ enPauta: nueva, asignados }), P1, "sofa:visitas")).toMatchObject({ resultados: 40, dias: 27, juicio: { estado: "rinde" } });
  });

  it("sin la fecha de creación, los días cuentan desde que la publicación se vio en pauta", () => {
    const [a] = anunciosQueCorren(enPauta([publicacion("cal", "p1", [anuncio("11", 40)], {}, { desde: "2026-12-20" })]));
    expect(a).toMatchObject({ creado: "2026-12-20", resultados: 3 });
  });
});

describe("cuánto pesa cada persona en lo que dicen los clientes", () => {
  const personas = personasDelEstudio(ESTUDIO);

  it(`con menos de ${MIN_VOCES_PERSONAS} comentarios o respuestas no se dice ningún porcentaje`, () => {
    const pocas = pesoDePersonas(personas, frasesReales({ voz: [...comoMama(8), ...comoMudado(4)] }));
    expect(pocas).toMatchObject({ total: 12, afines: 12, definidas: false, conPeso: false });
    expect(pocas.porPersona[P1]).toMatchObject({ parte: null, voces: 8 });
    expect(pocas.texto).toBe("Con 12 comentarios y respuestas de clientes todavía no se dan por definidas las personas ni se sabe cuánto pesa cada una (hacen falta 30).");
    const c = cuadro({ enPauta: enPauta([]), voz: [...comoMama(8), ...comoMudado(4)] });
    expect(c.voces).toMatchObject({ total: 12, definidas: false, conPeso: false });
    expect(c.personas[0].peso).toMatchObject({ parte: null, texto: "Todavía no se sabe cuánto pesa en lo que dicen los clientes." });
    expect(c.personas[0].brecha).toBeNull();
  });

  it("con de sobra, el porcentaje de cada una, dicho como una estimación", () => {
    const r = pesoDePersonas(personas, frasesReales({ voz: [...comoMama(24), ...comoMudado(12)] }));
    expect(r).toMatchObject({ total: 36, afines: 36, definidas: true, conPeso: true });
    expect(r.porPersona[P1].parte).toBe(67);
    expect(r.porPersona[P2].parte).toBe(33);
    expect(r.texto).toMatch(/36 se parecen a alguna persona\. El peso de cada una es una estimación/);
    const c = cuadro({ enPauta: enPauta([]), voz: [...comoMama(24), ...comoMudado(12)] });
    expect(c.personas[0].peso.texto).toBe("Pesa 67 % en lo que dicen los clientes (estimación por palabras).");
  });

  it("lo que no se parece a nadie no cuenta para nadie, y si hay muchas voces pero pocas se parecen, tampoco se afirma", () => {
    const otras = Array.from({ length: 30 }, (_, i) => respuesta(`x${i}`, { porque: `Me atendieron rápido y con mucha amabilidad, vez ${i}` }));
    const r = pesoDePersonas(personas, frasesReales({ voz: [...otras, ...comoMama(5)] }));
    expect(r).toMatchObject({ total: 35, afines: 5, definidas: true, conPeso: false });
    expect(r.porPersona[P1].parte).toBeNull();
    expect(r.texto).toMatch(/de 35 comentarios y respuestas de clientes, sólo 5 se parecen a alguna/);
  });

  it("una frase de la nota cuenta las veces que se repite, salvo que sea un trozo de una respuesta ya contada", () => {
    const voz = [respuesta("v1", { problema: "Con poco presupuesto alquilé mi primer apartamento y no cabía nada" })];
    const repetida = notaDeLenguaje({ temas: [{ id: "dolor", nombre: "Cómo cuentan su problema", veces: 1, frases: [{ texto: "alquilé mi primer apartamento y no cabía nada", veces: 1 }] }], patrones: [] }, { marca: "Dcasa" });
    expect(vocesDeClientes(frasesReales({ voz, lenguaje: repetida })).map((v) => [v.fuente, v.cuenta])).toEqual([["encuesta", 1]]);
    expect(vocesDeClientes(frasesReales({ voz, lenguaje: NOTA_DUDA })).map((v) => [v.fuente, v.cuenta, v.fan])).toEqual([["encuesta", 1, true], ["lenguaje", 4, false]]);
  });
});

describe("lo que pesa frente al dinero que recibe", () => {
  const voz = [...comoMama(24), ...comoMudado(12)];
  const pieza = (perfil) => ({ perfil, angulo: "visitas", productoId: "sofa" });

  it(`avisa si la diferencia es de ${PUNTOS_DE_BRECHA} puntos o más, hacia los dos lados`, () => {
    const c = cuadro({ voz, enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 10, 2)], pieza("Mamá práctica")),
      publicacion("cal", "p2", [medido("21", 90, 9)], pieza("Recién mudado")),
    ]) });
    const [mama, mudado] = c.personas;
    expect(mama.dinero.parte).toBe(10);
    expect(mama.brecha).toEqual({ sentido: "falta", puntos: 57, texto: "Pesa 67 % en lo que dicen los clientes y recibe 10 % del gasto: recibe menos de lo que pesa." });
    expect(mudado.brecha).toMatchObject({ sentido: "sobra", puntos: 57 });
    expect(mudado.brecha.texto).toBe("Pesa 33 % en lo que dicen los clientes y recibe 90 % del gasto: recibe más de lo que pesa.");
  });

  it("con menos de 15 puntos no dice nada", () => {
    const c = cuadro({ voz, enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 60, 2)], pieza("Mamá práctica")),
      publicacion("cal", "p2", [medido("21", 40, 9)], pieza("Recién mudado")),
    ]) });
    expect(c.personas.map((p) => p.brecha)).toEqual([null, null]);
  });

  it("si la diferencia podría deberse a lo que está sin asignar, no la afirma: pide asignar", () => {
    const c = cuadro({ voz, enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 10, 2)], pieza("Mamá práctica")),
      publicacion("cal", "p2", [medido("21", 30, 9)], pieza("Recién mudado")),
    ], { sinPublicacion: { nuevo: 1, otra: 0, sinDato: 0, lista: [{ id: "91", nombre: "Subido", campana: "B", tipo: "nuevo", gasto30: 60 }] } }) });
    expect(c.personas[0].brecha).toMatchObject({ sentido: "", puntos: 57 });
    expect(c.personas[0].brecha.texto).toMatch(/hay anuncios sin asignar que podrían ser suyos/);
    // No es candidata a «desatendida» por una diferencia que no se puede afirmar.
    expect(c.personas[0].atencion.estado).toBe("");
  });
});

describe("antes de decir «desatendida» se descartan tres cosas", () => {
  // «Mamá práctica» tiene anuncios; a «Recién mudado» no le habla ninguno.
  const corre = publicacion("cal", "p1", [medido("11", 60, 40)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" });
  const voz = [...comoMama(24), ...comoMudado(12)];
  const mudado = (c) => c.personas.find((p) => p.id === P2);

  it("con datos de sobra, sin anuncios apagados y con voces de quien no ha comprado: desatendida, y dice qué descartó", () => {
    const c = cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: enPauta([corre]) });
    const a = mudado(c).atencion;
    expect(a.estado).toBe("desatendida");
    expect(a.descartes.map((d) => [d.id, d.aplica])).toEqual([["probado", false], ["fans", false], ["pocos", false]]);
    expect(a.texto).toBe("Desatendida: no le habla ningún anuncio. No consta que ya se haya probado, no opinan sólo los que ya compraron y hay datos de sobra.");
    // La que tiene anuncios no es candidata.
    expect(c.personas.find((p) => p.id === P1).atencion).toMatchObject({ estado: "", descartes: [] });
  });

  it("ya se probó y perdió: tuvo anuncios que se apagaron", () => {
    const apagada = publicacion("cal", "p9", [medido("91", 50, 2)], { perfil: "Recién mudado", angulo: "visitas", productoId: "sofa" }, { activo: false });
    const pauta = enPauta([corre, apagada]);
    expect(anunciosApagados(pauta).map((x) => [x.id, x.gasto, x.resultados])).toEqual([["91", 50, 2]]);
    const a = mudado(cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: pauta })).atencion;
    expect(a.estado).toBe("por-confirmar");
    expect(a.descartes.find((d) => d.id === "probado")).toMatchObject({ aplica: true });
    expect(a.descartes.find((d) => d.id === "probado").texto).toMatch(/^Ya se probó: 1 anuncio suyo se apagó después de gastar .*50,00.*, a .*25,00.* por resultado \(tu número mágico es/);
    expect(a.texto).toMatch(/^Antes de darla por desatendida \(no le habla ningún anuncio\): Ya se probó/);
    // Un anuncio que se apagó casi sin gastar no cuenta como prueba.
    const apenas = publicacion("cal", "p9", [medido("91", 1, 0)], { perfil: "Recién mudado", angulo: "visitas", productoId: "sofa" }, { activo: false });
    expect(mudado(cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: enPauta([corre, apenas]) })).atencion.estado).toBe("desatendida");
  });

  it("ya se probó y perdió: le hablan anuncios que cuestan más que el número mágico", () => {
    const c = cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 900, 300)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
      publicacion("cal", "p2", [medido("21", 300, 40)], { perfil: "Recién mudado", angulo: "sofa:espacio", productoId: "sofa" }),
    ]) });
    // Pesa 40 % (12 de la encuesta y 4 de la nota, de 40) y recibe 25 %.
    const p = mudado(c);
    expect(p.brecha).toMatchObject({ sentido: "falta" });
    expect(p.atencion.estado).toBe("por-confirmar");
    expect(p.atencion.descartes.find((d) => d.id === "probado").texto).toMatch(/^Ya se le habla y sale caro/);
  });

  it("sólo opinan los fans: todo lo que se le parece viene de quien ya compró", () => {
    const a = mudado(cuadro({ voz, enPauta: enPauta([corre]) })).atencion;
    expect(a.estado).toBe("por-confirmar");
    expect(a.descartes.map((d) => [d.id, d.aplica])).toEqual([["probado", false], ["fans", true], ["pocos", false]]);
    expect(a.texto).toMatch(/Sólo opinan los que ya compraron/);
  });

  it("hay pocos datos: pocas voces, o anuncios que no se sabe a quién le hablan", () => {
    const pocas = mudado(cuadro({ voz: [...comoMama(6), ...comoMudado(3)], lenguaje: NOTA_DUDA, enPauta: enPauta([corre]) })).atencion;
    expect(pocas.estado).toBe("por-confirmar");
    expect(pocas.descartes.find((d) => d.id === "pocos")).toMatchObject({ aplica: true });
    expect(pocas.descartes.find((d) => d.id === "pocos").texto).toMatch(/^Hay pocos datos: con 13 comentarios y respuestas de clientes/);
    const sinAsignar = enPauta([corre], { sinPublicacion: { nuevo: 1, otra: 0, sinDato: 0, lista: [{ id: "92", nombre: "Otro", campana: "B", tipo: "nuevo", gasto30: 5 }] } });
    const b = mudado(cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: sinAsignar })).atencion;
    expect(b.descartes.find((d) => d.id === "pocos").texto).toBe("Hay pocos datos: no se sabe a quién le habla 1 anuncio; alguno puede ser suyo.");
  });

  it("sin anuncios pero con poco peso no es «desatendida»: la diferencia no llega a 15 puntos", () => {
    const a = mudado(cuadro({ voz: [...comoMama(32), ...comoMudado(3)], enPauta: enPauta([corre]) })).atencion;
    expect(a.estado).toBe("");
    expect(a.texto).toMatch(/pesa poco en lo que dicen los clientes \(9 %\)/);
  });

  it("si los anuncios no se han leído, de nadie se dice nada", () => {
    const c = cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: null });
    expect(c.personas.map((p) => [p.atencion.estado, p.juicio, p.dinero.parte])).toEqual([["", null, null], ["", null, null]]);
    expect(c.reparto.listo).toBe(false);
  });
});

describe("los anuncios «para todos» no son lo mismo que «sin asignar»", () => {
  const pauta = enPauta([
    publicacion("cal", "p1", [anuncio("11", 40)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
  ], { sinPublicacion: { nuevo: 2, otra: 0, sinDato: 0, lista: [{ id: "91", nombre: "Oferta general", campana: "B", tipo: "nuevo", gasto30: 25 }, { id: "92", nombre: "Otro", campana: "B", tipo: "nuevo", gasto30: 15 }] } });
  const opciones = { por: "Juan", at: "2026-12-28T10:00:00Z", personas: personasDelEstudio(ESTUDIO), mensajes: mensajesDelEstudio(ESTUDIO, CATALOGO) };

  it("se marcan a mano, con o sin mensaje, y su gasto va aparte", () => {
    const { cuadro: guardado, cambiados, rechazados } = asignarEnCuadro(null, { 91: { persona: PARA_TODOS, mensaje: "sofa:visitas" } }, opciones);
    expect([cambiados, rechazados]).toEqual([1, 0]);
    expect(guardado.asignados[91]).toMatchObject({ persona: "*", mensaje: "sofa:visitas" });
    const c = cuadro({ enPauta: pauta, asignados: guardado });
    expect(c.genericos).toMatchObject({ anuncios: 1, gasto: 25, parte: 31, porMensaje: { "sofa:visitas": { anuncios: 1, gasto: 25 } } });
    expect(c.genericos.lista.map((a) => a.id)).toEqual(["91"]);
    // No es de ninguna persona ni está «sin asignar».
    expect(casilla(c, P1, "sofa:visitas")).toMatchObject({ anuncios: 1, gasto: 40 });
    expect(c.sinAsignar.map((a) => a.id)).toEqual(["92"]);
    expect(c.aviso).toMatch(/Hay 1 anuncio sin asignar/);
    // Sin mensaje también vale.
    const sinMensaje = asignarEnCuadro(null, { 92: { persona: PARA_TODOS, mensaje: "" } }, opciones);
    expect(cuadro({ enPauta: pauta, asignados: sinMensaje.cuadro }).genericos).toMatchObject({ anuncios: 1, gasto: 15, porMensaje: {} });
  });

  it("«para todos» no puede chocar con la clave de una persona", () => {
    expect(clavePersona("*")).toBe("");
    expect(clavePersona("Todos")).not.toBe(PARA_TODOS);
  });

  it("la IA puede proponerlo con «TODOS», y lo que ya está marcado viaja en el pedido", () => {
    const personas = opciones.personas;
    const mensajes = opciones.mensajes;
    const anuncios = [{ id: "91", nombre: "Oferta general", campana: "B", titulo: "", persona: "", mensaje: "" }, { id: "92", nombre: "Otro", campana: "B", titulo: "", persona: PARA_TODOS, mensaje: "" }];
    const pedido = pedidoDeCuadro({ marca: "Dcasa", personas, mensajes, anuncios });
    expect(pedido).toMatch(/pon "TODOS" en persona\. No es lo mismo que no saberlo/);
    expect(pedido).toMatch(/2\. «Otro» · campaña «B» · persona ya sabida: TODOS/);
    expect(leerPropuestaDeCuadro(JSON.stringify({ anuncios: [{ n: 1, persona: "todos", mensaje: "M1", porque: "Oferta para cualquiera." }] }), { personas, mensajes, anuncios })).toEqual({
      91: { persona: PARA_TODOS, mensaje: "sofa:visitas", porque: "Oferta para cualquiera." },
    });
  });
});

describe("las cuentas del cuadro suman lo que se leyó", () => {
  const publicaciones = [
    publicacion("cal", "p1", [anuncio("11", 40), anuncio("12", 10.5)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
  ];
  const lista = [{ id: "91", nombre: "Oferta general", campana: "B", tipo: "nuevo", gasto30: 25 }, { id: "92", nombre: "Otro", campana: "B", tipo: "nuevo", gasto30: 15 }];
  const asignados = { asignados: { 91: { persona: PARA_TODOS, mensaje: "", por: "Juan", at: "t" } } };
  const sin = { nuevo: 2, otra: 0, sinDato: 0, lista };

  it("casillas + para todos + sin asignar = el gasto leído", () => {
    const c = cuadro({ asignados, enPauta: enPauta(publicaciones, { sinPublicacion: sin, leidos: { anuncios: 4, gasto30: 90.5 } }) });
    expect(c.cuentas).toMatchObject({ total: 90.5, leido: 90.5, casillas: 50.5, genericos: 25, sinAsignar: 15, suma: 90.5, diferencia: 0, cuadra: true });
    expect(c.cuentas.casillas + c.cuentas.genericos + c.cuentas.sinAsignar).toBe(c.cuentas.total);
    expect(c.cuentas.texto).toMatch(/^Gasto leído en 30 días: .*90,50.* = .*50,50.* en las casillas, .*25,00.* para todos y .*15,00.* sin asignar\.$/);
    expect(c.personas[0].dinero.parte).toBe(56);
    expect(c.aviso).not.toMatch(/no cuadran/);
  });

  it("si no cuadra, lo dice y no enseña qué parte del gasto recibe cada persona", () => {
    const c = cuadro({ asignados, voz: [...comoMama(24), ...comoMudado(12)], enPauta: enPauta(publicaciones, { sinPublicacion: sin, leidos: { anuncios: 9, gasto30: 140 } }) });
    expect(c.cuentas).toMatchObject({ leido: 140, suma: 90.5, diferencia: 49.5, cuadra: false });
    expect(c.cuentas.texto).toMatch(/^Las cuentas no cuadran: los anuncios leídos gastaron .*140,00.* y el cuadro suma .*90,50/);
    expect(c.aviso).toMatch(/Las cuentas no cuadran/);
    expect(c.personas.map((p) => [p.dinero.parte, p.brecha])).toEqual([[null, null], [null, null]]);
    expect(c.genericos.parte).toBeNull();
    expect(c.reparto).toMatchObject({ listo: false });
    expect(c.reparto.falta).toContain("que las cuentas del cuadro cuadren");
  });

  it("las casillas que no se ven también suman", () => {
    const pauta = enPauta([
      publicacion("cal", "p1", [anuncio("11", 40), anuncio("12", 20)], { perfil: "Mamá práctica", angulo: "a", productoId: "sofa" }),
      publicacion("cal", "p2", [anuncio("21", 30)], { perfil: "Recién mudado", angulo: "h", productoId: "colchon" }),
    ], { leidos: { anuncios: 3, gasto30: 90 } });
    // «h» se usa menos que «a» pero más que las demás: entra en las seis columnas.
    const c = armarCuadro({ estudio: OCHO_MENSAJES, catalogo: CATALOGO, enPauta: pauta, mes: "2026-12", hoy: HOY });
    expect(c.cuentas).toMatchObject({ casillas: 90, aLaVista: 90, fueraDeVista: 0, cuadra: true });
  });

  it("una foto de antes (sin el total leído): cuadra si ninguna lista está en su tope; si no, dice que no se pudo comprobar", () => {
    expect(cuadro({ enPauta: enPauta(publicaciones) }).cuentas).toMatchObject({ leido: null, total: 50.5, cuadra: true });
    const seis = [publicacion("cal", "p1", ["1", "2", "3", "4", "5", "6"].map((id) => anuncio(id, 10)), { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" })];
    const c = cuadro({ enPauta: enPauta(seis) });
    expect(c.cuentas.cuadra).toBeNull();
    expect(c.cuentas.texto).toMatch(/no se pudo comprobar contra el gasto leído/);
    // Sin saber si cuadra, las partes se enseñan (no consta que no sumen), pero se dice.
    expect(c.personas[0].dinero.parte).toBe(100);
  });

  it("la foto guarda el total ANTES de recortar: con siete anuncios en una publicación, el cuadro dice cuánto falta", () => {
    const indice = new Map([["ig:1", { calendarId: "cal", postId: "p1", red: "instagram" }]]);
    const { enPauta: foto } = juntarEnPauta({
      anuncios: Array.from({ length: 7 }, (_, i) => ({ id: String(100 + i), nombre: `A${i}`, campana: "C", d30: { gasto: 10 + i, resultados: 1 }, creativo: { id: "", historia: "", objeto: "", instagram: "1", origen: "", codigo: "" } })),
      indice, posts: new Map([["cal|p1", { titulo: "Pieza", perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }]]), hoy: HOY, leidoAt: "2026-12-27T15:00:00.000Z", referencia: 4,
    });
    expect(foto.leidos).toEqual({ anuncios: 7, gasto30: 91 });
    const c = cuadro({ enPauta: JSON.stringify(foto) });
    // Se quedan los seis que más gastaron: falta el de 10.
    expect(c.cuentas).toMatchObject({ leido: 91, suma: 81, diferencia: 10, cuadra: false });
  });
});

describe("cómo repartir la próxima tanda", () => {
  it("las piezas se reparten 40 / 40 / 20 y siempre suman", () => {
    expect(REPARTO_TANDA).toEqual({ desatendida: 40, rinde: 40, prueba: 20 });
    expect(repartirPiezas(PIEZAS_TANDA)).toEqual({ desatendida: 4, rinde: 4, prueba: 2 });
    expect(repartirPiezas(5)).toEqual({ desatendida: 2, rinde: 2, prueba: 1 });
    for (const n of [1, 3, 6, 7, 12, 25]) expect(Object.values(repartirPiezas(n)).reduce((s, x) => s + x, 0)).toBe(n);
  });

  it("sólo lo propone con una persona desatendida confirmada y otra que rinde", () => {
    const voz = [...comoMama(24), ...comoMudado(12)];
    const c = cuadro({ voz, lenguaje: NOTA_DUDA, enPauta: enPauta([
      publicacion("cal", "p1", [medido("11", 60, 40)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
    ]) });
    expect(c.reparto).toMatchObject({ listo: true, piezas: 10, falta: [] });
    expect(c.reparto.lineas.map((l) => [l.para, l.piezas, l.parte, l.persona, l.mensaje])).toEqual([
      ["desatendida", 4, 40, P2, "sofa:visitas"],
      ["rinde", 4, 40, P1, "sofa:visitas"],
      ["prueba", 2, 20, "", "sofa:espacio"],
    ]);
    expect(c.reparto.lineas.map((l) => l.texto)).toEqual([
      "4 piezas para «Recién mudado», la desatendida: empieza por «Las visitas».",
      "4 piezas para «Mamá práctica», la que rinde: más de «Las visitas», que es lo que le funciona.",
      "2 piezas de prueba: «El espacio», que todavía no se ha probado.",
    ]);
    // Con otra cantidad de piezas, las mismas partes.
    expect(cuadro({ piezas: 5, voz, lenguaje: NOTA_DUDA, enPauta: enPauta([publicacion("cal", "p1", [medido("11", 60, 40)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" })]) }).reparto.lineas.map((l) => l.piezas)).toEqual([2, 2, 1]);
  });

  it("sin datos para decirlo, no lo propone y dice qué falta", () => {
    // Nadie rinde todavía (12 resultados) y las voces son pocas.
    const c = cuadro({ voz: comoMama(5), enPauta: enPauta([publicacion("cal", "p1", [medido("11", 60, 12)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" })]) });
    expect(c.reparto).toMatchObject({ listo: false, lineas: [] });
    expect(c.reparto.falta).toHaveLength(2);
    expect(c.reparto.texto).toMatch(/^Todavía no se puede proponer cómo repartir la próxima tanda\. Falta: una persona desatendida confirmada .*; una persona cuyos anuncios rindan/);
  });
});

describe("qué cruces ya tienen anuncio (para el plan de campañas)", () => {
  it("sale de los anuncios que corren, con la clave «producto:ángulo» del plan; los «para todos» y los sin asignar no cuentan", () => {
    const pauta = enPauta([
      publicacion("cal", "p1", [anuncio("11", 40), anuncio("12", 10.5)], { perfil: "Mamá práctica", angulo: "visitas", productoId: "sofa" }),
      publicacion("cal", "p2", [anuncio("21", 1)], { perfil: "Recién mudado", angulo: "sofa:espacio", productoId: "sofa" }),
    ], { sinPublicacion: { nuevo: 2, otra: 0, sinDato: 0, lista: [{ id: "91", nombre: "General", campana: "B", tipo: "nuevo", gasto30: 25 }, { id: "92", nombre: "Otro", campana: "B", tipo: "nuevo", gasto30: 15 }] } });
    const c = cuadro({ enPauta: pauta, asignados: { asignados: { 91: { persona: PARA_TODOS, mensaje: "sofa:visitas", por: "Juan", at: "t" } } } });
    expect(crucesCubiertos(c)).toEqual([
      { persona: P1, mensaje: "sofa:visitas", productoId: "sofa", angulo: "visitas", anuncios: 2, gasto: 50.5, cuenta: true },
      // Con menos gasto que el mínimo hay anuncio, pero todavía no cuenta.
      { persona: P2, mensaje: "sofa:espacio", productoId: "sofa", angulo: "espacio", anuncios: 1, gasto: 1, cuenta: false },
    ]);
  });

  it("vale igual con las seis columnas que con todas, y con un cuadro vacío no revienta", () => {
    const pauta = enPauta([
      ...["a", "b", "c", "d", "e", "f"].map((x, i) => publicacion("cal", `p${i}`, [anuncio(`1${i}`, 20), anuncio(`2${i}`, 20)], { perfil: "Mamá práctica", angulo: x, productoId: x === "f" ? "colchon" : "sofa" })),
      // «h» se usa menos: no entra en las seis columnas.
      publicacion("cal", "p9", [anuncio("99", 30)], { perfil: "Recién mudado", angulo: "h", productoId: "colchon" }),
    ]);
    const c = armarCuadro({ estudio: OCHO_MENSAJES, catalogo: CATALOGO, enPauta: pauta, mes: "2026-12", hoy: HOY });
    expect(c.mensajes.map((m) => m.clave)).not.toContain("colchon:h");
    expect(c.cuentas).toMatchObject({ casillas: 270, aLaVista: 240, fueraDeVista: 30 });
    expect(crucesCubiertos(c).find((x) => x.mensaje === "colchon:h")).toMatchObject({ persona: P2, productoId: "colchon", angulo: "h", anuncios: 1, gasto: 30 });
    expect(crucesCubiertos(null)).toEqual([]);
    expect(crucesCubiertos(armarCuadro({ estudio: null }))).toEqual([]);
  });
});

describe("de dos a cuatro personas", () => {
  it("con cuatro personas en el estudio, el cuadro tiene cuatro filas y reparte los huecos entre todas", () => {
    const cuatro = { ...ESTUDIO, general: { ...ESTUDIO.general, perfiles: [...ESTUDIO.general.perfiles, { nombre: "El que ya probó otro", quien: "Compró uno barato y se le hundió", probo: "Un sofá cama de oferta que se hundió al mes" }, { nombre: "Regalo para los papás", quien: "Hijos que amueblan la casa de sus padres" }] } };
    const c = armarCuadro({ estudio: cuatro, catalogo: CATALOGO, enPauta: enPauta([]), mes: "2026-12", hoy: HOY });
    expect(c.personas.map((p) => p.id)).toEqual([P1, P2, "el-que-ya-probo-otro", "regalo-para-los-papas"]);
    expect(Object.keys(c.casillas)).toHaveLength(12);
    expect(c.huecos.slice(0, 4).map((h) => h.persona)).toEqual([P1, P2, "el-que-ya-probo-otro", "regalo-para-los-papas"]);
    // Lo que probó antes cuenta para saber qué frases se le parecen.
    expect(personasDelEstudio(cuatro)[2].probo).toBe("Un sofá cama de oferta que se hundió al mes");
  });
});

describe("el plan de campañas mira el mismo cuadro", () => {
  it("avisa cuáles de los mensajes del plan ya corren y cuáles prefiere para lo nuevo", async () => {
    const { avisoDeLoQueYaCorre } = await import("./cuadroPersonas.js");
    const angulos = [{ productoId: "p1", id: "a1", nombre: "Ahorra tiempo" }, { productoId: "p1", id: "a2", nombre: "Dura más" }, { productoId: "p2", id: "a1", nombre: "Regalo" }];
    const cruces = [{ persona: "x", mensaje: "p1:a1", cuenta: true }, { persona: "y", mensaje: "p1:a1", cuenta: true }, { persona: "x", mensaje: "p2:a1", cuenta: false }];
    const a = avisoDeLoQueYaCorre(angulos, cruces);
    expect(a).toMatchObject({ codigo: "ya-corren", grave: false, corren: ["p1:a1"] });
    expect(a.texto).toBe("1 de los 3 mensajes de este plan ya tiene anuncios corriendo: «Ahorra tiempo». Para los anuncios nuevos, prefiere los que todavía no corren: «Dura más» y «Regalo».");
  });

  it("si nada del plan corre (o lo que corre casi no ha gastado), no dice nada; si corre todo, manda al cuadro", async () => {
    const { avisoDeLoQueYaCorre } = await import("./cuadroPersonas.js");
    const angulos = [{ productoId: "p1", id: "a1", nombre: "Ahorra tiempo" }];
    expect(avisoDeLoQueYaCorre(angulos, [{ mensaje: "p1:a1", cuenta: false }])).toBeNull();
    expect(avisoDeLoQueYaCorre([], [{ mensaje: "p1:a1", cuenta: true }])).toBeNull();
    expect(avisoDeLoQueYaCorre(angulos, [{ mensaje: "p1:a1", cuenta: true }]).texto).toMatch(/Lo nuevo sería repetir: mira en «¿A quién no le estás hablando\?»/);
  });
});
