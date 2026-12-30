// ============================================================
// Las guías paso a paso del modo NEGOCIO (docs/auditoria-plataforma-2026-12.md, entrega 5)
//
// Escritas para quien nunca lo ha hecho y con los nombres del conector corto (worker/lib/mcpNegocio.js). La agencia y las
// empresas en «Completa» ven las de siempre (src/lib/recetas.js). Lo que el espacio haya cambiado en una guía manda.
// Lo que NO se lista en modo negocio está en RECETAS_AVANZADAS (src/lib/accionesClaude.js). Puro.
// ============================================================

const SU_SI = "No publiques, programes ni gastes nada sin su «sí» a lo que le enseñaste.";
const SIMPLE = "Háblale en simple, sin nombres de herramientas, y termina con el siguiente paso y su enlace.";
const PIEZA = "la guía de crear-con-claude";

const TEXTOS = "metodo_de_textos y escribe TÚ cada texto siguiéndolo; guárdalos todos juntos con guardar_textos y corrige los avisos que vuelvan.";
const TERMINAR = "enséñalo; con su «sí», subir_pieza a su publicación. Pregunta si queda programada y, si dice que sí, programar.";

export const RECETAS_NEGOCIO = Object.freeze([
  {
    id: "mi-primera-semana", grupo: "planear", icono: "list", salida: "plan", tipos: [],
    titulo: "Mi semana, desde cero",
    descripcion: "De un calendario vacío a siete días con sus textos y sus piezas, listos para salir.",
    preguntas: ["¿Hay algo especial estos días?", "¿Tienes fotos o videos nuevos?"],
    controles: ["Cada publicación con su texto y su imagen o video", "Ningún precio que no esté guardado", "Lo que ya había, sin pisarlo"],
    instrucciones: [
      "1. empezar: mira qué falta y qué hay estos siete días. Si no sabes qué vende, primero la guía conocer-mi-marca.",
      "2. plan sin datos: enséñale cómo quedaría su semana (qué día, qué sale y a qué hora) y dile cuántas piezas son. Debajo viene «YA SE SABE» y «PREGUNTA SÓLO ESTO»: no preguntes lo primero; pregunta lo segundo, junto y corto, y guarda lo que conteste (semana: respuestas, por_semana, video, dias; lo especial, en fechas).",
      "3. Con su «sí», plan con poner, desde hoy hasta dentro de seis días.",
      `4. ${TEXTOS}`,
      "5. Enséñale la semana como una lista: día, qué es y la primera frase. Cambia lo que pida.",
      `6. Las piezas, de una en una: empieza por la primera que sale, con ${PIEZA}. Los reels que graba la persona: dale el guion y dile que suba el video.`,
      "7. ver_calendario de esos días: lo que diga LE FALTA, termínalo. Después pregunta si las dejas programadas.",
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "mi-mes-completo", grupo: "planear", icono: "calendar", salida: "plan", tipos: [],
    titulo: "Mi mes completo, con sus piezas",
    descripcion: "El plan del mes, los textos y las piezas: todo listo en tu calendario.",
    preguntas: ["¿Qué mes?", "¿Hay alguna oferta o fecha que no se pueda olvidar?", "¿Tienes fotos o videos nuevos?"],
    controles: ["Las fechas que importan a este negocio", "Ningún precio que no esté guardado", "Una pieza de muestra aprobada antes de hacer las demás"],
    instrucciones: [
      "1. ver_calendario del mes, mi_mercado y ver_resultados: qué hay, qué vende y qué funcionó.",
      "2. Propón el mes en pocas líneas: el objetivo, dos o tres temas y las fechas. Con su «sí», guia_de_pieza con pieza estrategia (su método y el codigo) y plan con estrategia.",
      "3. plan sin datos: cuánto y cuándo publica, y debajo «YA SE SABE» y «PREGUNTA SÓLO ESTO»: no repitas lo que ya contestó; pregunta sólo lo que falta y guárdalo (semana: respuestas). Dile cuántas piezas son y de qué formato. Con su «sí», plan con poner y el mes.",
      `4. Por tandas hasta que no queden: ${TEXTOS}`,
      "5. revisar_mes y arregla lo que diga. Enséñale el mes por semanas y pregunta qué cambiaría.",
      `6. UNA pieza de muestra con ${PIEZA}. Sólo con su «sí», las demás con el mismo estilo, por orden de salida.`,
      "7. Al terminar una semana, dilo y pregunta si la dejas programada. Si el chat se alarga, dile que abra otro y pida seguir: el calendario recuerda lo que falta.",
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "publicar-ya", grupo: "crear", icono: "send", salida: "plan", tipos: [],
    titulo: "Publicar algo ahora",
    descripcion: "Una foto o un video que tienes, con un buen texto, en tus redes en unos minutos.",
    preguntas: ["¿Qué quieres publicar y para qué?", "¿Tienes la foto o el video?"],
    controles: ["El texto, corto y con el siguiente paso para quien lo lee", "La persona vio lo que sale y en qué redes"],
    instrucciones: [
      "1. empezar: qué redes tiene conectadas. Sin ninguna, dile dónde se conectan; mientras, se puede dejar listo.",
      "2. publicacion (crear) con la fecha de hoy y el formato que toque: una foto, post; varias, carrusel; un video vertical, reel.",
      `3. ${TEXTOS}`,
      "4. guia_de_pieza y subir_pieza con su foto o su video. Si te lo pasó en el chat y no puedes subirlo, dale el enlace para que lo suba con el dedo.",
      "5. ver_pieza: comprueba que se ve bien. Enséñale el texto y la pieza.",
      "6. programar con ya: la primera vez dice qué saldría y dónde. Con su «sí», repite con confirmado. ver_cola confirma que salió.",
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "reel-grabado-por-mi", grupo: "crear", icono: "video", salida: "guion", tipos: [],
    titulo: "Un reel que grabo yo",
    descripcion: "El guion toma por toma, cómo grabarlo con tu teléfono y el video en su día.",
    preguntas: ["¿De qué producto o tema?", "¿Sales tú hablando, o sólo tus manos y el producto?"],
    controles: ["El gancho, en los dos primeros segundos", "Frases que se dicen de un tirón", "Se graba con un teléfono y lo que hay a mano"],
    instrucciones: [
      "1. guia_de_pieza (grabado), mi_mercado del producto y ver_lo_mejor: por qué compran y qué ganchos funcionan.",
      "2. ver_calendario: usa el reel que ya esté puesto; si no hay, publicacion (crear) y después cambiar con produccion ugc.",
      "3. metodo_de_textos de esa publicación. Escribe el guion en una tabla: segundo, qué se ve, qué se dice. De 20 a 35 segundos: el gancho, el problema, la solución enseñándola, la prueba y qué hacer. guardar_textos con el guion y el texto que lo acompaña.",
      "4. Explícale cómo grabarlo: teléfono en vertical, de cara a una ventana, limpiar el lente, cada frase en una toma y repetirla dos veces.",
      "5. Cuando te dé el video: subir_pieza (o el enlace para que lo suba con el dedo). Si puedes ejecutar código y te lo pide, corta silencios y pon subtítulos sin cambiarle la voz.",
      "6. Pregunta si queda programado.",
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "recrear-lo-que-funciona", grupo: "crear", icono: "trending", salida: "plan", tipos: [],
    titulo: "Recrear lo que funciona en mi rubro",
    descripcion: "Lo que más se ve de tu rubro ahora mismo, hecho con tu marca, tus productos y tu estilo.",
    preguntas: ["¿Imagen, carrusel o video?", "¿Con qué producto lo hacemos?"],
    controles: ["Se toma la IDEA, nunca se copia el texto ni la imagen de otro", "Con tus productos y tus precios de verdad", "Si es un video hablado, sale el guion para grabarlo tú"],
    instrucciones: [
      "1. ver_lo_mejor (con el formato que pida): lo que mejor funciona de sus cuentas, de los temas de su rubro y de lo suyo. Si sale vacío, dile que añada cuentas y temas de su rubro en la pestaña Ideas, o que te pegue un enlace.",
      "2. Enséñale tres, cada una en una línea: qué es, por qué funciona (el gancho, la estructura) y cómo quedaría con su negocio. Que escoja.",
      "3. mi_marca y mi_mercado del producto que diga: sus precios, lo que no se dice y cómo habla. Si el producto está agotado, propón otro.",
      `4. Rehazla con SU marca: misma estructura y gancho, sus palabras, su producto y su estilo (guia_de_pieza). Si es un video donde alguien habla o enseña el producto, escribe el guion toma por toma para que lo grabe (como en «Un reel que grabo yo»); si es imagen o carrusel, hazla con ${PIEZA}.`,
      "5. publicacion (crear) en el día que diga y guardar_textos. crear_con_ia (recrear) sólo si te pide que lo haga el calendario: gasta sus créditos y pregunta antes.",
      "6. " + TERMINAR.charAt(0).toUpperCase() + TERMINAR.slice(1),
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "reel-animado", grupo: "crear", icono: "play", salida: "animado", tipos: [],
    titulo: "Un reel animado",
    descripcion: "Un video con tus fotos, tus colores y texto en movimiento, sin que nadie se grabe.",
    preguntas: ["¿Qué tiene que entender quien lo vea, en una frase?", "¿Con voz o sólo música?"],
    controles: ["Tu logo y tus productos, tal cual son", "El texto se lee en un teléfono", "Se entiende sin sonido", "Ningún tramo trabado"],
    instrucciones: [
      "1. Comprueba que puedes ejecutar código. Si no, dilo y ofrece activarlo o hacer el reel con escenas de IA (la guía reel-con-ia, que gasta créditos).",
      "2. guia_de_pieza (video-animado) y fotos: baja sus originales (fotos con originales). El logo y los productos se ponen tal cual, nunca se redibujan.",
      "3. Escribe el guion: de 15 a 25 segundos y de 5 a 7 escenas; gancho en el primer segundo, el problema, la idea, la prueba, la oferta exacta y qué hacer. Enséñaselo antes de montar.",
      "4. Con voz: voz (leer) con el texto; dice cuánto cuesta y espera su «sí». musica (ver) para la de su marca.",
      "5. Móntalo con código a 1080×1920 y 30 cuadros por segundo: textos grandes y juntos, movimiento suave, la música por debajo de la voz, el logo al final. Libres el 14 % de arriba y el 20 % de abajo.",
      "6. Saca un cuadro de cada escena y míralo: letras, logo, producto y nada cortado. Arréglalo antes de enseñarlo.",
      `7. ${TERMINAR}`,
      SU_SI, SIMPLE,
    ].join("\n"),
  },
  {
    id: "reel-con-ia", grupo: "crear", icono: "sparkles", salida: "video", tipos: [],
    titulo: "Un reel con escenas de IA",
    descripcion: "Clips creados con inteligencia artificial, unidos y con tu marca. Gasta créditos.",
    preguntas: ["¿Qué quieres que se vea?", "¿Cuántos segundos? (10 o 15 bastan)"],
    controles: ["El costo total, dicho antes de empezar", "El producto se parece al de verdad", "Sin letras dentro de los clips"],
    instrucciones: [
      "1. guia_de_pieza (reel-ia) y fotos. Propón dos o tres escenas de 5 segundos, una frase cada una, y espera su «sí».",
      "2. La primera imagen de cada escena: crear_con_ia (imagen), 9:16, con las fotos reales en referencias. La primera llamada dice cuánto cuesta: suma imágenes y clips, dile el TOTAL y espera su «sí».",
      "3. ver_pieza: si el producto no se parece, corrige la imagen antes de pagar el clip.",
      "4. crear_con_ia (video) desde cada imagen (imagen_inicial): describe sólo el movimiento. como_va hasta que estén.",
      "5. Con código, únelos, pon los textos, la música de su marca y el logo al final. Sin código, sube el mejor clip solo y dilo.",
      `6. ${TERMINAR}`,
      SU_SI, SIMPLE,
    ].join("\n"),
  },
]);

/** El método de crear, en corto y con lo que ve un negocio (el de siempre pide oficio de editor). */
const CREAR = {
  titulo: "Crear una pieza con mi marca",
  descripcion: "Un post, un carrusel, una historia o un anuncio con tus fotos, tu logo y tus colores de verdad.",
  salida: "imagen",
  preguntas: ["¿Qué pieza es y para qué día?", "¿Qué tiene que quedar claro al verla?"],
  controles: ["Tu logo y tus productos, tal cual son", "Precios y datos exactos", "Se lee en un teléfono", "Nada cortado ni tapado"],
  instrucciones: [
    "0. Lo mejor es armarla TÚ con código (Python con Pillow, por ejemplo): sale con sus fotos y su logo reales y no gasta créditos. Si no puedes ejecutar código, dilo y ofrece las dos salidas: activarlo en Claude, o crear_con_ia (piezas), que gasta créditos.",
    "1. guia_de_pieza (post, carrusel, historia o anuncio) con diseno. Sigue el estilo que da. Si la publicación no tiene textos, primero metodo_de_textos y guardar_textos.",
    "2. fotos con originales: baja a tamaño completo su logo y las fotos del producto. El logo y el empaque no se redibujan. Si la foto del producto es mala, se puede mejorar con crear_con_ia (gasta créditos: dilo antes) sólo si queda idéntico; con duda, pide otra foto.",
    "3. Escribe qué lleva cada lámina: el titular (hasta 7 palabras), un apoyo y el precio si va. Un carrusel, de 5 a 7 láminas: la portada promete, cada lámina cuenta UNA cosa y la última dice qué hacer.",
    "4. Ármala: 1080×1350 para post, carrusel y anuncio; 1080×1920 para historia, con libres el 14 % de arriba y el 20 % de abajo. Sus letras y colores exactos; el titular grande; el mismo sitio y tamaño en todas las láminas.",
    "5. Un post de una sola imagen sale mejor como video quieto de 10 segundos con música, del mismo tamaño: súbelo como imagen y usa musica (poner); no gasta créditos. Las historias se diseñan aparte, no se repite el post.",
    "6. MÍRALA a tamaño real y corrígela antes de enseñarla: letra por letra, precio, logo y nada cortado.",
    "7. Enséñasela. Con su «sí», subir_pieza a su publicación (un carrusel: súbelas una a una y al final archivo_ids en su orden).",
    "8. Si son varias, primero UNA de muestra; con su «sí», las demás igual, cada una en su día, y al final el enlace para revisarlo todo (otros: enlace_para_revisar).",
    SU_SI, SIMPLE,
  ].join("\n"),
};

/** Las recetas de un espacio como las ve un negocio: las suyas, con las de este archivo y el método corto de crear. Pura. */
export function recetasDeNegocio(recetas = []) {
  const hay = new Set(recetas.map((r) => r.id));
  return [
    ...RECETAS_NEGOCIO.filter((r) => !hay.has(r.id)).map((r) => ({ ...r, casa: true, cambiada: false })),
    ...recetas.map((r) => (r.id === "crear-con-claude" && !r.cambiada ? { ...r, ...CREAR } : r)),
  ];
}
