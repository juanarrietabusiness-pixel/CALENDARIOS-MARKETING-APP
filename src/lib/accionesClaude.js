// ============================================================
// Las ACCIONES para Claude: lo que se hace con un toque desde el calendario (docs/propuesta-experiencia-empresas.md, §7)
//
// Una acción es una RECETA (src/lib/recetas.js) que no produce una pieza sino un trabajo: el plan del mes, la primera
// campaña, conocer la marca. Viaja igual —un pedido de un día y un mensaje corto que abre claude.ai— y se edita igual
// (Ajustes → Cómo trabajamos → Recetas): lo que la agencia cambie manda sobre lo de aquí y lo heredan las empresas.
//
// LOS MÉTODOS SON UNA PRIMERA VERSIÓN: Juan los va a definir (2026-12-24). Dicen el orden y las herramientas; el
// criterio (cuántas piezas, qué ángulos, qué presupuesto) sigue saliendo del método del calendario.
//
// Puro. Lo importa recetas.js; aquí no se importa recetas.js (sería un ciclo).
// ============================================================

/** Los grupos de la galería, en su orden. «crear» recoge las recetas de piezas de siempre. */
export const GRUPOS_CLAUDE = Object.freeze([
  { id: "empezar", nombre: "Empieza aquí", detalle: "Lo primero: que Claude sepa quién eres y qué vendes." },
  { id: "planear", nombre: "Planear", detalle: "El mes, la semana y las ideas, escritos en tu calendario." },
  { id: "anunciar", nombre: "Campañas", detalle: "Tus números, tus primeras campañas y lo que se anuncia en ellas.", funcion: "anuncios" },
  { id: "crear", nombre: "Crear una pieza", detalle: "Una imagen, un carrusel o un video, con tu marca." },
  { id: "medir", nombre: "Ver cómo vas", detalle: "Lo que funcionó y qué repetir." },
]);

/**
 * Las que no salen en modo negocio (worker/lib/mcpEmpresa.js): las que piden montar un video escena a escena o el kit de
 * edición, y las que ahí tienen su versión para empezar de cero (worker/lib/recetasNegocio.js; el estilo, los de fábrica).
 */
export const RECETAS_AVANZADAS = Object.freeze(["video-animado", "video-con-cancion", "montaje-ugc", "editar-video-grabado", "plan-del-mes", "contenido-de-la-semana", "guion-ugc", "pieza-del-post", "estilo-para-mi-marca"]);

const SIN_PERMISO = "No publiques, no programes ni gastes nada sin el «sí» de la persona a lo que le enseñaste.";
const EN_SIMPLE = "Háblale en simple: sin nombres de herramientas ni palabras de marketing sin explicar.";

export const ACCIONES_CLAUDE = Object.freeze([
  {
    id: "conocer-mi-marca", grupo: "empezar", icono: "building",
    titulo: "Que Claude conozca mi marca",
    descripcion: "Una conversación corta: qué vendes, a quién y cómo hablas. Queda guardado para todo lo demás.",
    salida: "plan", tipos: [],
    preguntas: ["¿Tienes página web, Instagram o un documento con tu información?"],
    controles: ["Nada inventado: lo que no sepas, pregúntalo", "Los precios, tal como los dijo la persona"],
    instrucciones: [
      "1. Lee lo que ya hay antes de preguntar: listar_clientes, ver_formulario y buscar_cerebro (qué vende, precios, tono). No preguntes lo que ya está.",
      "2. Si te dio su web o un documento, léelo primero y pregunta sólo lo que falte.",
      "3. Pregunta de UNA en una, como mucho ocho: qué vende y a qué precio, a quién, qué le preguntan siempre antes de comprar, por qué la escogen a ella, cómo habla (tuteo o usted, palabras suyas), qué no quiere decir nunca, dónde vende y cómo le compran.",
      "4. Resume lo entendido en una pantalla y pide que lo corrija.",
      "5. Con su «sí», guárdalo con guardar_en_cerebro en notas separadas: el negocio, sus productos y precios, su cliente y cómo habla. Si la herramienta contesta que quedó PROPUESTO, dile que lo apruebe en el calendario; si no, ya está guardado.",
      "6. Termina con el siguiente paso: subir su logo y las fotos de sus productos, y después el plan del mes.",
      EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "estilo-para-mi-marca", grupo: "empezar", icono: "palette",
    titulo: "Propón un estilo para mi marca",
    descripcion: "Para una marca que todavía no tiene imagen propia: colores, letras y composición, con una muestra.",
    salida: "plan", tipos: [],
    preguntas: ["¿Tiene logo o colores que haya que respetar?"],
    controles: ["Sale de a quién le vende y de lo que vende, no del gusto", "Queda propuesto: se aprueba en el calendario", "Si la marca ya tiene estilo, no se toca"],
    instrucciones: [
      "1. proponer_estilo_visual del cliente. Si contesta que ya tiene estilo, díselo a la persona y no propongas otro.",
      "2. Si dice que faltan datos, ayúdale a completarlos primero.",
      "3. Sigue el método que da esa herramienta: una dirección, UNA muestra con un producto real y el porqué en dos frases.",
      "4. Con su «sí» a la muestra, guardar_estilo. Dile si quedó propuesto y dónde se aprueba (Marca → Kit y voz → Estilos).",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "plan-del-mes", grupo: "planear", icono: "calendar",
    titulo: "Mi plan del mes",
    descripcion: "Claude propone el mes entero y, con tu visto bueno, lo deja escrito en tu calendario.",
    salida: "plan", tipos: [],
    preguntas: ["¿Qué mes?", "¿Qué quieres vender o empujar ese mes?", "¿Cuántas publicaciones a la semana puedes sostener?"],
    controles: ["Las fechas del mes que importan a este negocio", "Ningún precio que no esté guardado", "Lo que ya había en el mes, sin pisarlo"],
    instrucciones: [
      "1. Lee: manual_de_pieza con pieza estrategia (el método y el código para guardarla), ver_calendario del mes (no pises lo que ya está), ver_estudio_mercado y ver_resultados (qué funcionó).",
      "2. Propón la estrategia en pocas líneas: el objetivo, dos o tres temas y las fechas que tocan. Espera su «sí» y guárdala con estrategia_del_mes.",
      "3. Si el mes ya tiene sus publicaciones puestas y sin texto, sáltate esto. Si no: plan_semanal (enséñaselo; si no le va, cámbialo con lo que diga), fechas_del_negocio (sus fechas y cuándo cobra su gente) y preparar_mes. Después manual_de_pieza y ficha_de_textos del mes, y escribe TÚ la idea, el texto y el caption de cada una con editar_publicacion, siguiendo la ficha. Repite hasta que no queden.",
      "4. revisar_mes y corrige lo que avise.",
      "5. Enséñale el mes como una lista por semana (día, formato, de qué va) y pregúntale qué cambiaría.",
      "6. El siguiente paso es crear las piezas: propón empezar por UNA de muestra.",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "contenido-de-la-semana", grupo: "planear", icono: "list",
    titulo: "El contenido de esta semana",
    descripcion: "Lo que sale los próximos siete días: qué falta, y dejarlo listo.",
    salida: "plan", tipos: [],
    preguntas: ["¿Hay algo nuevo esta semana que haya que contar?"],
    controles: ["Cada publicación con su texto y su imagen", "Las horas, las del calendario"],
    instrucciones: [
      "1. ver_calendario de los próximos siete días y ver_cola: di en una lista qué está listo, qué le falta a cada una (texto, imagen, aprobación) y qué días están vacíos.",
      "2. Si la semana está vacía, preparar_mes con desde y hasta (sólo esos días). Si hay huecos sueltos, propón ideas para llenarlos y espera su «sí».",
      "3. Los textos que falten: manual_de_pieza, ficha_de_textos y editar_publicacion. Las piezas que falten, con la receta crear-con-claude, de una en una.",
      "4. Cuando estén, pregunta si las dejas programadas (programar_lo_aprobado o programar_publicacion).",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "ideas-de-contenido", grupo: "planear", icono: "bulb",
    titulo: "Ideas de contenido",
    descripcion: "Diez ideas para tu negocio, y las que te gusten quedan en tu banco.",
    salida: "plan", tipos: [],
    preguntas: ["¿Para vender algo en concreto o para que te conozcan?"],
    controles: ["Cada idea se puede grabar o fotografiar con lo que el negocio tiene", "Ninguna repetida con el banco"],
    instrucciones: [
      "1. Lee ver_estudio_mercado, ver_banco_ideas (para no repetir), ver_resultados y ver_lo_mejor.",
      "2. Propón diez ideas numeradas: el gancho, qué se ve y para qué sirve. Mezcla vender, enseñar y conectar.",
      "3. Pregunta cuáles le gustan y guarda sólo ésas con anadir_idea.",
      "4. Ofrece poner en el calendario las que quiera hacer ya.",
      EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "mis-numeros", grupo: "anunciar", icono: "calculator", funcion: "anuncios",
    titulo: "Cuánto puedo pagar por una venta",
    descripcion: "Tus números en claro antes de gastar en anuncios: cuánto ganas y cuánto puedes pagar por cliente.",
    salida: "plan", tipos: [],
    preguntas: ["¿Cuánto te deja una venta normal, después del costo?", "De cada diez personas que te escriben, ¿cuántas compran?"],
    controles: ["Las cuentas, las del calendario: no uses otra calculadora", "Si un dato es una suposición, dilo"],
    instrucciones: [
      "1. numeros_del_negocio: mira qué hay guardado y qué falta.",
      "2. Pregunta lo que falte de uno en uno, con un ejemplo de su negocio en cada pregunta.",
      "3. Enséñale los números antes de guardarlos y, con su «sí», guardar_numeros_negocio.",
      "4. Explica el resultado en dos frases: hasta cuánto puede pagar por un mensaje y por una venta sin perder.",
      EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "primeras-campanas", grupo: "anunciar", icono: "rocket", funcion: "anuncios",
    titulo: "Crea mis primeras campañas",
    descripcion: "De cero: cuánto invertir, qué anunciar y a quién. Todo en pausa hasta que digas que sí.",
    salida: "plan", tipos: [],
    preguntas: ["¿Qué quieres vender con estos anuncios?", "¿Cuánto puedes invertir este mes?", "¿Quieres que te escriban por WhatsApp?"],
    controles: ["El presupuesto cuadra con sus números", "Nada encendido sin su «sí»", "Ningún precio ni promesa que no esté guardado"],
    instrucciones: [
      "1. manual_de_pieza con pieza campana (el método y el código que piden las de campañas) y numeros_del_negocio. Si faltan, resuélvelos primero (la receta mis-numeros): sin eso no se sabe si un anuncio pierde.",
      "2. ver_estudio_mercado: los ángulos. Si no hay, proponer_angulos.",
      "3. plan_de_campanas del mes: es el método del calendario. Ajusta con ajustar_plan_campanas lo que la persona diga y explícale en simple cuántas campañas, cuánto va a cada una y qué se espera.",
      "4. Los textos de los anuncios los escribes TÚ con el método del plan; enséñalos antes de guardarlos.",
      "5. ver_anuncios: si no tiene cuenta publicitaria conectada, dilo y explica cómo se conecta (Ajustes → Integraciones). El plan queda guardado igual.",
      "6. Con cuenta conectada, pásala a borrador con plan_a_borrador_anuncios, complétala con editar_borrador_anuncios, revisar_borrador_anuncios y, con su «sí», crear_campana_anuncios EN PAUSA. Encenderla es otro «sí», aparte, diciendo cuánto gasta al día.",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "contenido-de-campana", grupo: "anunciar", icono: "megaphone", funcion: "anuncios",
    titulo: "El contenido para mi campaña",
    descripcion: "Los textos y las piezas de los anuncios de este mes, listos para montar.",
    salida: "plan", tipos: ["anuncio"],
    preguntas: ["¿Para qué campaña o qué producto?"],
    controles: ["Cada anuncio con un ángulo distinto", "El texto de la pieza se lee en un teléfono", "El producto real, con sus fotos"],
    instrucciones: [
      "1. Si es de UN producto: campana_de_producto sin poner (tres piezas: gente nueva, quien compara, quien decide). Enséñaselas en una tabla corta y, con su «sí», con poner: true quedan en el calendario marcadas «Va a pauta». Si ya las puso desde la pantalla, ver_calendario: son las que dicen «va a pauta».",
      "2. Si es la campaña del MES: plan_de_campanas dice qué anuncios pide y cuáles no tienen todavía texto o pieza.",
      "3. ver_lo_mejor y ver_resultados: qué funcionó, para partir de ahí.",
      "4. manual_de_pieza (anuncio) y escribe los textos siguiendo el método: el caption como anuncio (sin nada que caduque, con el llamado) y los textos de anuncio aparte; guárdalos en sus publicaciones.",
      "5. Crea UNA pieza de muestra con la receta crear-con-claude; con su «sí», las demás.",
      "6. Al final, la guía para montarla en Meta, paso a paso y en simple (la devuelve campana_de_producto). Montarla es de la persona, en su Administrador de anuncios.",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "como-voy", grupo: "medir", icono: "chart",
    titulo: "Cómo voy y qué repetir",
    descripcion: "Lo que mejor te funcionó, explicado en simple, y qué hacer la semana que viene.",
    salida: "plan", tipos: [],
    preguntas: [],
    controles: ["Las cifras, las del calendario", "Si hay pocos datos, dilo en vez de sacar conclusiones"],
    instrucciones: [
      "1. ver_resultados de los últimos 30 días y ver_lo_mejor. Si no hay redes conectadas o no hay cifras, dilo y explica cómo se conectan.",
      "2. Cuenta en pocas líneas: qué subió, qué bajó y las dos o tres publicaciones que mejor fueron, con el porqué probable.",
      "3. Propón tres cosas concretas para la próxima semana y ofrece ponerlas en el calendario.",
      EN_SIMPLE,
    ].join("\n"),
  },
  {
    id: "revisar-mis-anuncios", grupo: "medir", icono: "trending", funcion: "anuncios",
    titulo: "Revisa mis anuncios",
    descripcion: "Cuáles valen lo que cuestan, cuáles pierden y qué cambiar.",
    salida: "plan", tipos: [],
    preguntas: [],
    controles: ["No se pausa ni se cambia nada sin su «sí»", "Se compara con SU número, no con un promedio"],
    instrucciones: [
      "1. revisar_campanas y numeros_del_negocio. Si no hay campañas corriendo, dilo y propón la receta primeras-campanas.",
      "2. Una lista con cada campaña en una frase: va bien, va justa o pierde, y por qué. Después, el mejor anuncio: por qué ganó y qué duda del cliente responde.",
      "3. Propón qué hacer con cada una (dejarla, pausarla, cambiar el presupuesto, probar otro anuncio) y espera su «sí» para cada cambio.",
      SIN_PERMISO, EN_SIMPLE,
    ].join("\n"),
  },
]);

/** Las once de todos los días para un negocio; las demás, en «Ver todas». */
export const RECETAS_DE_DIARIO = Object.freeze([
  "conocer-mi-marca", "mi-primera-semana", "mi-mes-completo", "ideas-de-contenido", "publicar-ya",
  "reel-grabado-por-mi", "reel-animado", "recrear-lo-que-funciona", "carrusel-paso-a-paso", "oferta-clara", "como-voy",
]);

const DE_VIDEO = new Set(["video", "animado", "editado"]);

/** La función que hace falta para una receta (0092), o null: lo apagado no se enseña en la galería. Pura. */
export const funcionDeReceta = (r) => r?.funcion ?? (DE_VIDEO.has(r?.salida) ? "video" : null);

/**
 * La galería: los grupos con lo suyo, sin lo apagado y sin grupos vacíos. Una receta sin grupo va a «Crear una pieza»
 * (o a «Planear» si su salida es un plan). `apagada(funcion)` → ¿la tiene apagada? Pura.
 */
export function galeriaDeClaude(recetas = [], apagada = () => false, { negocio = false, soloDiario = false } = {}) {
  const vivas = recetas.filter((r) => !(negocio && RECETAS_AVANZADAS.includes(r.id)) && (!soloDiario || RECETAS_DE_DIARIO.includes(r.id))).filter((r) => { const f = funcionDeReceta(r); return !f || !apagada(f); });
  const grupoDe = (r) => (GRUPOS_CLAUDE.some((g) => g.id === r.grupo) ? r.grupo : r.salida === "plan" ? "planear" : "crear");
  return GRUPOS_CLAUDE.map((g) => ({ ...g, recetas: vivas.filter((r) => grupoDe(r) === g.id) })).filter((g) => g.recetas.length);
}
