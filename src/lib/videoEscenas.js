// ============================================================
// El formato de escenas del VIDEO ANIMADO, versión 1 (puro)
//
// Un video animado («Content Factory»): las escenas se DIBUJAN CON CÓDIGO —no
// con un modelo de imagen o de video—, hay UNA sola toma de locución y los
// subtítulos salen de los tiempos de cada palabra. Este archivo es el contrato
// entre las tres partes que lo usan, y por eso no depende de nada:
//
//   · Claude (por MCP) y el asistente ESCRIBEN el guion en este formato;
//   · la pantalla lo VALIDA, lo enseña para aprobarlo y dibuja la vista previa
//     (el motor de Canvas 2D, fase 1, paso 2);
//   · el render del Container (fase 2) lo CONSUME tal cual, con el mismo motor
//     y ffmpeg. Lo que no esté aquí no existe para el render.
//
// Tres decisiones que no se ven y no se pueden cambiar sin romper el render:
//
//   1. LAS ESCENAS SE ANCLAN A PALABRAS, NO A SEGUNDOS. El texto hablado de
//      todas las escenas, en orden, ES la locución. La escena k empieza donde
//      empieza su primera palabra; una capa aparece «en la palabra 3» de su
//      escena. Si se cambia de voz o de velocidad, todo se vuelve a cuadrar
//      solo con los tiempos nuevos (`lineaDeTiempo`). Antes de que haya voz se
//      estima a `PALABRAS_POR_SEGUNDO`.
//   2. LAS POSICIONES SON RELATIVAS: con nombre («arriba», «centro»…) o en
//      fracciones del lienzo (0–1), y el tamaño en fracción del LADO CORTO.
//      Así el mismo guion sale en 9:16, 1:1 y 16:9 sin reescribirlo.
//   3. LOS COLORES SON DEL ESTILO: un token («acento», «fondo»…) o un #RRGGBB.
//      Cambiar el estilo recolorea el video entero sin tocar las escenas.
//
// Un silencio (`pausa`) se INSERTA en la locución detrás del habla de su
// escena: la toma es una, así que una escena muda sólo puede existir si el
// render mete ese hueco en el audio. `lineaDeTiempo` devuelve dónde (en el
// tiempo del AUDIO) y cuánto, para que el render lo haga con ffmpeg.
//
// MODO CANCIÓN (`cancion: { archivo, duracion }` en la raíz, opcional y que no se escribe si no está): el audio es una
// canción YA GRABADA (voz e instrumental mezclados) y el «habla» de las escenas es su LETRA. Nada se inserta en el audio
// —ni `pausa`, ni el alargue de `MIN_ESCENA`, ni el tramo de un clip—: estirar una escena desincronizaría la música. El
// video dura lo que la canción (su final instrumental se ve), y una escena sin letra (intro, puente, final) ocupa el
// hueco entre la última palabra cantada de la anterior y la primera de la siguiente. Lo que es demasiado corto se AVISA.
//
// La documentación con ejemplos está en docs/formato-escenas-v1.md.
// ============================================================

import { EXPRESIONES_PERSONAJE, limpiarPersonaje } from "./personajeVideo.js";
import { PALABRAS_POR_SEGUNDO } from "./reel.js";

export const VERSION_GUION = 1;
export const FPS = 30;

/** Los lienzos de salida. El primero de `formatos` es el principal (el de la vista previa). */
export const FORMATOS_VIDEO = Object.freeze({
  "9:16": Object.freeze({ ancho: 1080, alto: 1920, nombre: "Vertical (reel, historia, TikTok)" }),
  // El post solo del feed como video quieto con música (lib/conMusica.js): no se ofrece para los videos animados.
  "4:5": Object.freeze({ ancho: 1080, alto: 1350, nombre: "Vertical del feed (4:5)" }),
  "1:1": Object.freeze({ ancho: 1080, alto: 1080, nombre: "Cuadrado (feed)" }),
  "16:9": Object.freeze({ ancho: 1920, alto: 1080, nombre: "Horizontal (YouTube)" }),
});

/** Los que se escogen para un video animado (y sus fondos). */
export const FORMATOS_ELEGIBLES = Object.freeze(["9:16", "1:1", "16:9"]);

/** El ciclo de un proyecto. Está también en el CHECK de D1 (0059): cambiar uno obliga a cambiar el otro. */
export const ESTADOS_VIDEO = Object.freeze(["borrador", "aprobado", "con_voz", "renderizando", "renderizado", "fallido"]);
export const NOMBRE_ESTADO_VIDEO = Object.freeze({
  borrador: "Borrador", aprobado: "Guion aprobado", con_voz: "Con locución",
  renderizando: "Renderizando", renderizado: "Listo", fallido: "Falló el render",
});
const PASOS = Object.freeze({
  borrador: ["aprobado"],
  aprobado: ["borrador", "con_voz", "renderizando"],
  con_voz: ["borrador", "aprobado", "renderizando"],
  renderizando: ["renderizado", "fallido"],
  renderizado: ["borrador", "renderizando"],
  fallido: ["borrador", "renderizando"],
});
/** ¿Se puede pasar de un estado a otro? Pura. */
export const puedePasar = (de, a) => Boolean(PASOS[de]?.includes(a));
/**
 * Lo que pasa al EDITAR el guion: vuelve a borrador (la aprobación era de otro texto) salvo mientras se renderiza,
 * que no se deja editar. Pura.
 */
export const estadoTrasEditar = (estado) => (estado === "renderizando" ? null : "borrador");
/**
 * ¿Se puede generar la locución? Sólo con el guion APROBADO y siendo la misma versión que se aprobó: editar después
 * de aprobar sube la versión y obliga a aprobar otra vez. Pura.
 */
export const puedeGenerarVoz = (p) => ["aprobado", "con_voz"].includes(p?.estado)
  && Number.isInteger(p?.version) && p.version === p?.aprobada_version;

// ------------------------------------------------------------
// Topes
// ------------------------------------------------------------

export const MIN_SEGUNDOS = 5;
export const MAX_SEGUNDOS = 150;
export const MAX_ESCENAS = 40;
export const MAX_CAPAS = 8;
export const MAX_HABLA = 400;
export const MAX_PANTALLA = 80;
export const MAX_PAUSA = 3;
/** Una escena no dura menos que esto: si su habla es más corta, se le suma silencio. */
export const MIN_ESCENA = 0.6;
/** Lo que queda detrás de la última palabra antes de cortar el audio. */
export const COLA_FINAL = 0.4;
/** Lo que dura como mucho el tramo fijo (`hasta − desde`) de una capa de video. */
export const MAX_TRAMO_VIDEO = 60;
/**
 * En MODO CANCIÓN (una canción ya grabada): hasta 6 minutos (una canción entera para YouTube; antes 3, el reel) y más
 * escenas (una por línea de la letra).
 */
export const MAX_SEGUNDOS_CANCION = 360;
export const MAX_ESCENAS_CANCION = 160;
/** El id de la canción en la biblioteca de sonido (del cliente o de la agencia). */
const ID_CANCION = /^[\w-]{1,80}$/;

// ------------------------------------------------------------
// El vocabulario
// ------------------------------------------------------------

/** Para qué es cada escena. Lo lee la IA al escribir y el motor para escoger su plantilla si la escena no trae capas. */
export const TIPOS_ESCENA = Object.freeze({
  gancho: "Gancho: lo que detiene el dedo en los dos primeros segundos",
  problema: "El problema o el dolor de quien mira",
  agitacion: "Por qué ese problema importa o empeora",
  solucion: "La salida: qué cambia",
  producto: "El producto o el servicio en cuadro",
  beneficio: "Un beneficio concreto",
  pasos: "Cómo funciona o cómo se hace, en pasos",
  dato: "Una cifra o un dato con su fuente",
  prueba: "Prueba: resultado, garantía o reseña REAL",
  comparacion: "Antes y después, o esto contra aquello",
  explicacion: "Un concepto explicado (educativo)",
  cierre: "El llamado a la acción y la marca",
});

/** El nombre corto de cada tipo, para la pantalla. */
export const NOMBRE_TIPO_ESCENA = Object.freeze({
  gancho: "Gancho", problema: "Problema", agitacion: "Agitación", solucion: "Solución", producto: "Producto",
  beneficio: "Beneficio", pasos: "Pasos", dato: "Dato", prueba: "Prueba", comparacion: "Comparación",
  explicacion: "Explicación", cierre: "Cierre",
});

/** Los colores con nombre que da el estilo (la paleta del kit de marca de cada cliente). */
export const TOKENS_COLOR = Object.freeze(["fondo", "superficie", "texto", "acento", "apoyo", "claro", "oscuro"]);
/** Los estilos de dibujo de los subtítulos (los nombres y qué es cada uno, en src/lib/identidadVideo.js). */
export const ESTILOS_SUBTITULOS = Object.freeze(["clasico", "palabra", "placa", "limpio"]);
const HEX = /^#[0-9a-f]{6}$/i;
export const esColor = (c) => TOKENS_COLOR.includes(c) || HEX.test(String(c ?? ""));

export const POSICIONES = Object.freeze(["centro", "arriba", "abajo", "izq", "der", "arriba-izq", "arriba-der", "abajo-izq", "abajo-der"]);
// «golpe» (la última, para no cambiar el orden de las de antes): seca, de 1,15 a 1 en ~0,12 s, sin rebote (las palabras
// que entran cuando se cantan).
// Las de MOVIMIENTO GRÁFICO (al final, por lo mismo): «mascara» (sube desde detrás de una línea invisible, cada línea del
// texto a su tiempo), «escalonado» (palabra por palabra en cascada, sin voz que las marque), «latigo» (entra de lado con
// un rebote seco) y «desenfoque» (de borroso y algo grande a nítido).
export const ENTRADAS = Object.freeze(["aparece", "fundido", "sube", "baja", "escala", "rebote", "escribe", "barrido", "dibuja", "golpe", "mascara", "escalonado", "latigo", "desenfoque"]);
export const SALIDAS = Object.freeze(["ninguna", "fundido", "baja", "escala"]);
export const BUCLES = Object.freeze(["ninguno", "flota", "pulso", "gira", "late"]);
/** Lo que se escribe de un fondo por crear (`pide`) y el tratamiento de color de una imagen. */
export const MAX_PIDE_FONDO = 400;
export const TRATAMIENTOS_IMAGEN = Object.freeze(["color", "byn"]);
/** Cómo se mueve una imagen a sangre mientras se ve (el «Ken Burns» de una foto con música). */
export const MOVIMIENTOS_IMAGEN = Object.freeze(["ninguno", "acercar", "alejar", "paneo"]);
// Las de antes congelan la escena que sale; las nuevas MUEVEN las dos: «empuje» (la nueva empuja a la vieja, con
// desenfoque de movimiento), «golpe» (zoom de impacto con destello), «cortina» (dos paños del color de marca cruzan la
// pantalla), «circulo» (se abre un círculo con su aro), «persiana» (bandas escalonadas) y «glitch» (cortes de señal).
export const TRANSICIONES = Object.freeze(["corte", "fundido", "barrido", "zoom", "deslizar", "empuje", "golpe", "cortina", "circulo", "persiana", "glitch"]);
/** Hacia dónde va una transición con dirección (empuje, cortina, persiana, deslizar). */
export const DIRECCIONES = Object.freeze(["izq", "der", "arriba", "abajo"]);
// Fondos VIVOS (se mueven con el tiempo): «malla» (manchas de color que derivan, un degradado de malla), «rayos» (haces
// que giran despacio desde el centro) y «foco» (una luz cenital con motas desenfocadas que flotan).
export const FONDOS = Object.freeze(["plano", "degradado", "papel", "rayas", "puntos", "estrellas", "lineas", "malla", "rayos", "foco"]);
/** La CÁMARA de una escena: se acerca, se aleja o deriva despacio mientras dura (el fondo, a la mitad: paralaje). */
export const CAMARAS = Object.freeze(["ninguna", "acercar", "alejar", "deriva"]);
/** Cómo se marca la palabra de énfasis: en otro color, con un marcador detrás que se pinta o con un subrayado que se traza. */
export const RESALTES = Object.freeze(["color", "marcador", "subrayado"]);
export const RITMOS = Object.freeze(["calmado", "medio", "rapido"]);
export const ILUSTRACIONES = Object.freeze(["plana", "papel", "linea", "poster"]);
export const ICONOS_VIDEO = Object.freeze([
  "check", "cruz", "corazon", "estrella", "rayo", "reloj", "bolsa", "carrito", "chat", "telefono", "ubicacion",
  "regalo", "escudo", "hoja", "gota", "bebe", "casa", "flecha", "alerta", "sonrisa", "dinero", "camion",
]);

// Cada propiedad: [tipo, opciones]. Tipos: texto (máx), enum (lista), color, num (mín, máx), bool, lista (de textos o de objetos).
const T = (max, req = false) => ({ t: "texto", max, req });
const E = (lista, def) => ({ t: "enum", lista, def });
const N = (min, max, def, req = false) => ({ t: "num", min, max, def, req });
const C = (def) => ({ t: "color", def });
const B = (def = false) => ({ t: "bool", def });
/** Un id de la galería POR FORMATO ({ "9:16": id, "16:9": id }): la misma imagen hecha para cada proporción. */
const PF = (max) => ({ t: "porFormato", max, def: undefined, omitir: true });

/** Lo más que lleva un dibujo (lienzo libre). */
export const MAX_FORMAS = 24;
export const FIGURAS_DIBUJO = Object.freeze(["circulo", "elipse", "rect", "triangulo", "estrella", "corazon", "gota", "linea", "curva", "arco"]);
export const ENTRADAS_FORMA = Object.freeze(["escala", "aparece", "fundido", "sube", "dibuja"]);

/**
 * Una forma de un DIBUJO: todo en fracciones de la caja del dibujo (0,0 arriba a la izquierda; 1,1 abajo a la derecha).
 *   x, y   — el centro (en línea y curva, el punto de partida)
 *   w, h   — el ancho y el alto (fracción del ancho y del alto de la caja); h 0 = igual de alto que de ancho (un círculo)
 *   x2, y2 — el punto final de la línea y la curva; cx, cy — el punto que dobla la curva
 *   inicio, fin — los grados del arco (0 = a la derecha, en el sentido del reloj)
 *   retraso — segundos desde que entra el dibujo hasta que aparece ESTA forma; entrada — cómo aparece
 */
const FORMA_DIBUJO = Object.freeze({
  figura: E(FIGURAS_DIBUJO, "circulo"),
  x: N(0, 1, 0.5), y: N(0, 1, 0.5), w: N(0, 1, 0.3), h: N(0, 1, 0),
  x2: N(0, 1, 0.5), y2: N(0, 1, 0.5), cx: N(0, 1, 0.5), cy: N(0, 1, 0.5),
  inicio: N(0, 360, 0), fin: N(0, 360, 270),
  color: C("acento"), relleno: B(true), grosor: N(0.002, 0.15, 0.03), giro: N(-180, 180, 0), radio: N(0, 0.5, 0),
  retraso: N(0, 10, 0), entrada: E(ENTRADAS_FORMA, "escala"),
});

/**
 * La librería de componentes v1. El motor (paso 2) dibuja EXACTAMENTE estos; uno nuevo se añade aquí y en el motor a la
 * vez. Ninguno dibuja un logo, un personaje o un diseño ajeno: los personajes son figuras genéricas de la casa.
 */
export const COMPONENTES = Object.freeze({
  // TEXTO CON CARÁCTER (src/lib/motorTexto.js): lo que va entre *asteriscos* sale con ÉNFASIS (más grande, la letra de
  // impacto y el color de acento; los asteriscos no cuentan en el largo); el rol «gigante» llena el ancho, una o dos
  // palabras por línea, apiladas y en mayúsculas; `mayusculas` pone todo en mayúsculas y `porPalabra` hace que cada
  // palabra aparezca cuando se DICE (o se canta) en el habla de su escena. Los dos, OPCIONALES y sin escribirse si van
  // como por defecto: un guion de antes valida igual.
  texto: {
    nombre: "Texto",
    props: {
      texto: { ...T(MAX_PANTALLA, true), enfasis: true }, rol: E(["titular", "apoyo", "dato", "etiqueta", "gigante"], "titular"), color: C("texto"),
      placa: { t: "color", def: "" }, alinear: E(["centro", "izq", "der"], "centro"),
      mayusculas: { ...B(false), omitir: true }, porPalabra: { ...B(false), omitir: true },
      resalte: { ...E(RESALTES, "color"), omitir: true },
    },
  },
  sello: { nombre: "Sello de texto", props: { texto: T(24, true), color: C("acento"), rotacion: N(-20, 20, -6) } },
  telefono: {
    nombre: "Teléfono",
    props: {
      pantalla: E(["chat", "imagen", "color", "notificacion"], "chat"), color: C("superficie"),
      mensajes: { t: "lista", max: 6, item: { de: E(["cliente", "marca"], "cliente"), texto: T(90, true) } },
      archivo: T(64), notificacion: T(60),
    },
  },
  burbuja: { nombre: "Burbuja de chat", props: { texto: T(90, true), lado: E(["izq", "der"], "izq"), color: C("superficie") } },
  // Un COMENTARIO como los de Instagram (la plantilla «Respondo tu comentario»): la foto (la inicial), el usuario, el
  // texto, el corazón con los «me gusta» y «Responder». `usuario` sin @; vacío, «cliente».
  comentario: { nombre: "Comentario de Instagram", props: { usuario: T(30), texto: T(140, true), likes: N(0, 999999, 0), color: C("claro") } },
  // Una BARRA DE BÚSQUEDA que se escribe sola (a 16 letras por segundo, o más rápido si es larga: nunca más de 1,2 s) y debajo, uno tras otro, los resultados;
  // el último sale destacado con el acento (el de la marca). La plantilla «Búsqueda».
  busqueda: { nombre: "Barra de búsqueda", props: { texto: T(60, true), resultados: { t: "textos", max: 4, maxTexto: 50, def: [] }, color: C("claro") } },
  // Una IMAGEN de la galería. En su caja por defecto; con `encuadre` «completo», A SANGRE detrás de todo (como un video):
  // `recorte` cubrir llena el cuadro, contener la enseña entera sobre ella misma ampliada, difuminada y oscurecida.
  // `movimiento` la mueve despacio todo el rato que se ve (acercar, alejar o paneo: un «Ken Burns»), `dura` hace que la
  // escena dure al menos eso aunque no diga nada (una foto con música) y `oscurecer` pone un velo para leer el texto.
  // Los cuatro son OPCIONALES y no se escriben si van como por defecto: un guion de antes valida igual que siempre.
  // Un FONDO POR CREAR (imágenes de fondo por sección): a sangre, con `pide` (lo que muestra, para el director) y sin
  // `archivo` todavía; mientras no exista, el motor deja ver el fondo de la escena, y al crearse el servidor le pone su
  // `archivo` (src/lib/fondosVideo.js). `tratamiento` «byn»: blanco y negro con más contraste (donde el lienzo lo sabe
  // hacer; Safari no, y sale en color). Los dos, opcionales.
  imagen: {
    nombre: "Imagen de la galería",
    props: {
      archivo: T(64), rol: E(["producto", "foto", "persona"], "producto"), recorte: E(["contener", "cubrir"], "contener"), marco: B(false),
      encuadre: { ...E(["caja", "completo"], "caja"), omitir: true }, movimiento: { ...E(MOVIMIENTOS_IMAGEN, "ninguno"), omitir: true },
      dura: { ...N(0, MAX_TRAMO_VIDEO, 0), omitir: true }, oscurecer: { ...N(0, 0.85, 0), omitir: true },
      pide: { ...T(MAX_PIDE_FONDO), omitir: true }, tratamiento: { ...E(TRATAMIENTOS_IMAGEN, "color"), omitir: true },
      // La imagen de cada formato (un fondo hecho en 9:16 y otro en 16:9: recortar uno al otro dejaba media imagen).
      archivos: PF(64),
    },
    comprobar: (p) => {
      if (!p.archivo && !p.pide && !p.archivos) return [{ campo: "archivo", mensaje: "Falta y es obligatorio." }];
      if (p.pide && p.encuadre !== "completo") return [{ campo: "pide", mensaje: "«pide» es para un FONDO a sangre: va con «encuadre»: «completo»." }];
      return [];
    },
  },
  // Un CLIP de la galería (grabado por el cliente, de Kie, de Drive): `encuadre` «completo» lo pone a sangre detrás de
  // todo (con `oscurecer`, un velo para leer el texto); «caja», en su zona como una imagen. Empieza en su segundo
  // `desde` cuando entra la capa y sigue a velocidad normal; `hasta` (> desde) fija el tramo y la escena dura al menos
  // eso (lo que falte se inserta como silencio en la locución). Pasado su final se queda en el último cuadro. `sonido`:
  // su audio se oye (debajo de la voz si la hay), a `volumen`.
  video: {
    nombre: "Video de la galería",
    props: {
      archivo: T(64, true), encuadre: E(["completo", "caja"], "completo"), recorte: E(["cubrir", "contener"], "cubrir"),
      desde: N(0, 3600, 0), hasta: N(0, 3600, 0), sonido: B(false), volumen: N(0, 1, 1), oscurecer: N(0, 0.85, 0.3), marco: B(false),
    },
    comprobar: (p) => {
      if (!(p.hasta > 0)) return [];
      if (p.hasta <= p.desde) return [{ campo: "hasta", mensaje: "«hasta» tiene que ser mayor que «desde» (o 0: hasta que acabe la capa)." }];
      if (p.hasta - p.desde > MAX_TRAMO_VIDEO) return [{ campo: "hasta", mensaje: `Un tramo de video dura como mucho ${MAX_TRAMO_VIDEO} s: parte la escena.` }];
      return [];
    },
  },
  personaje: {
    nombre: "Personaje",
    props: {
      variante: E(["adulto", "nino", "bebe"], "adulto"), pose: E(["de-pie", "saluda", "senala", "piensa", "celebra", "preocupado"], "de-pie"),
      expresion: E(["auto", ...EXPRESIONES_PERSONAJE], "auto"), color: C("apoyo"),
    },
  },
  icono: { nombre: "Icono", props: { nombre: E(ICONOS_VIDEO, "check"), color: C("acento"), fondo: { t: "color", def: "" } } },
  cifra: {
    nombre: "Cifra gigante",
    // `abreviada`: «412K», «3,2M» en vez de «412.000» (se lee de un vistazo).
    props: { valor: N(-1e9, 1e9, 0, true), prefijo: T(6), sufijo: T(12), etiqueta: T(30), contar: B(true), decimales: N(0, 2, 0), abreviada: B(false), color: C("acento") },
  },
  anillo: {
    nombre: "Anillo de progreso",
    props: { valor: N(0, 100, 75, true), texto: T(10), etiqueta: T(30), contar: B(true), color: C("acento"), pista: C("superficie") },
  },
  dibujo: {
    nombre: "Dibujo (lienzo libre)",
    props: {
      proporcion: N(0.2, 3, 1),
      formas: { t: "lista", max: MAX_FORMAS, def: [], item: FORMA_DIBUJO },
    },
    comprobar: (p) => (p.formas?.length ? [] : [{ campo: "formas", mensaje: "Un dibujo necesita al menos una forma." }]),
  },
  // `cada`: los segundos entre un ítem y el siguiente (el ESCALONADO: entran uno tras otro sin un ancla por ítem).
  lista: { nombre: "Lista o pasos", props: { items: { t: "textos", max: 6, maxTexto: 40, req: true }, numerada: B(false), cada: N(0, 2, 0.4), color: C("texto") } },
  reloj: { nombre: "Reloj o contador", props: { modo: E(["reloj", "contador", "cuenta_atras"], "reloj"), desde: N(0, 86400, 0), hasta: N(0, 86400, 0), color: C("texto") } },
  forma: { nombre: "Forma", props: { figura: E(["circulo", "rect", "ola", "estrella", "flecha", "linea", "mancha"], "circulo"), color: C("apoyo"), relleno: B(true) } },
  logo: { nombre: "Logo del kit", props: { placa: { t: "color", def: "" } } },
  llamado: { nombre: "Llamado a la acción", props: { texto: T(30, true), color: C("claro"), fondo: C("acento") } },
  antes_despues: {
    nombre: "Antes y después",
    props: {
      modo: E(["lado", "deslizador", "secuencia"], "lado"),
      textoAntes: T(40), textoDespues: T(40), archivoAntes: T(64), archivoDespues: T(64),
      etiquetaAntes: T(16), etiquetaDespues: T(16), color: C("acento"),
    },
    // Cada lado necesita algo que enseñar: su texto o su imagen.
    comprobar: (p) => ["Antes", "Despues"].filter((l) => !p[`texto${l}`] && !p[`archivo${l}`])
      .map((l) => ({ campo: `texto${l}`, mensaje: `El lado «${l === "Antes" ? "antes" : "después"}» necesita texto${l} o archivo${l}.` })),
  },
});

/** Lo que tiene toda capa además de sus propiedades. */
// `pulso` (opcional, sólo si es true): la capa late un 4 % en cada GOLPE de la canción (src/lib/golpes.js).
const COMUNES = new Set(["id", "tipo", "pos", "tam", "entra", "sale", "animacion", "pulso"]);

// ------------------------------------------------------------
// Las palabras: lo que se dice y cómo se cuenta
// ------------------------------------------------------------

/** Las indicaciones de emoción de ElevenLabs v3 («[emocionada]») van entre corchetes: se dicen, no se leen. */
const ETIQUETA = /\[[^\]\n]{1,40}\]/g;
export const sinEtiquetas = (texto = "") => String(texto).replace(ETIQUETA, " ").replace(/\s+/g, " ").trim();
/** Las etiquetas de emoción de un texto. Pura. */
export const etiquetasDe = (texto = "") => (String(texto).match(ETIQUETA) ?? []).map((e) => e.slice(1, -1).trim());

/**
 * Las palabras que se DICEN de un texto, en orden: sin etiquetas y sin signos sueltos. Es la MISMA cuenta que hará
 * la alineación de la locución: palabra i del guion ⇄ palabra i de la toma. Pura.
 */
export function palabrasDe(texto = "") {
  return sinEtiquetas(texto).split(" ").filter((p) => /[\p{L}\p{N}]/u.test(p));
}

/** El texto de la locución entera, con las etiquetas (lo que recibe ElevenLabs v3). Pura. */
export const textoDeLocucion = (guion) => (guion?.escenas ?? []).map((e) => String(e.habla ?? "").trim()).filter(Boolean).join(" ");

// ------------------------------------------------------------
// Validar y limpiar
// ------------------------------------------------------------

const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const recorta = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function validarProp(def, valor, donde, errores) {
  if (valor === undefined || valor === null || valor === "") {
    if (def.req) errores.push({ donde, mensaje: "Falta y es obligatorio." });
    return def.def;
  }
  switch (def.t) {
    case "texto": {
      const s = recorta(valor);
      // Las marcas de énfasis (*así*) no se leen: no cuentan en el largo.
      const largo = def.enfasis ? s.replace(/\*([^*\n]+)\*/g, "$1").length : s.length;
      if (largo > def.max) errores.push({ donde, mensaje: `Pasa de ${def.max} caracteres (tiene ${largo}): acórtalo.` });
      return s;
    }
    case "enum":
      if (!def.lista.includes(valor)) { errores.push({ donde, mensaje: `«${valor}» no vale. Opciones: ${def.lista.join(", ")}.` }); return def.def; }
      return valor;
    case "color":
      if (!esColor(valor)) { errores.push({ donde, mensaje: `«${valor}» no es un color: usa ${TOKENS_COLOR.join(", ")} o #RRGGBB.` }); return def.def; }
      return valor;
    case "num": {
      const n = Number(valor);
      if (!Number.isFinite(n) || n < def.min || n > def.max) { errores.push({ donde, mensaje: `Tiene que ser un número entre ${def.min} y ${def.max}.` }); return def.def; }
      return n;
    }
    case "bool":
      if (typeof valor !== "boolean") { errores.push({ donde, mensaje: "Tiene que ser true o false." }); return def.def; }
      return valor;
    case "porFormato": {
      if (!esObjeto(valor)) { errores.push({ donde, mensaje: "Es un objeto { \"9:16\": id, \"16:9\": id } (la imagen de cada formato)." }); return undefined; }
      const salida = {};
      for (const [f, id] of Object.entries(valor)) {
        if (!FORMATOS_ELEGIBLES.includes(f)) { errores.push({ donde: `${donde}.${f}`, mensaje: `«${f}» no es un formato: ${FORMATOS_ELEGIBLES.join(", ")}.` }); continue; }
        const s = recorta(id);
        if (!s) continue;
        if (s.length > def.max) { errores.push({ donde: `${donde}.${f}`, mensaje: `Pasa de ${def.max} caracteres.` }); continue; }
        salida[f] = s;
      }
      return Object.keys(salida).length ? salida : undefined;
    }
    case "textos": {
      if (!Array.isArray(valor) || !valor.length) { errores.push({ donde, mensaje: "Tiene que ser una lista de textos." }); return []; }
      if (valor.length > def.max) errores.push({ donde, mensaje: `Como mucho ${def.max} elementos.` });
      return valor.slice(0, def.max).map((v, i) => validarProp({ t: "texto", max: def.maxTexto, req: true }, v, `${donde}[${i}]`, errores));
    }
    case "lista": {
      if (!Array.isArray(valor)) { errores.push({ donde, mensaje: "Tiene que ser una lista." }); return []; }
      if (valor.length > def.max) errores.push({ donde, mensaje: `Como mucho ${def.max} elementos.` });
      return valor.slice(0, def.max).map((v, i) => {
        if (!esObjeto(v)) { errores.push({ donde: `${donde}[${i}]`, mensaje: "Tiene que ser un objeto." }); return {}; }
        return Object.fromEntries(Object.entries(def.item).map(([k, d]) => [k, validarProp(d, v[k], `${donde}[${i}].${k}`, errores)]));
      });
    }
    default:
      return def.def;
  }
}

/** Un momento dentro de la escena: { palabra: n } (la n-ésima palabra que se dice en ella, desde 0) o { s: segundos }. */
function validarMomento(valor, donde, nPalabras, errores) {
  if (valor === undefined || valor === null) return null;
  if (!esObjeto(valor)) { errores.push({ donde, mensaje: "Tiene que ser { palabra: n } o { s: segundos }." }); return null; }
  if ("palabra" in valor) {
    const n = valor.palabra;
    if (!Number.isInteger(n) || n < 0) { errores.push({ donde, mensaje: "«palabra» es la posición de una palabra de esta escena, desde 0." }); return null; }
    if (n >= nPalabras) { errores.push({ donde, mensaje: `La escena dice ${nPalabras} palabra${nPalabras === 1 ? "" : "s"}: la ${n} no existe (se cuenta desde 0).` }); return null; }
    return { palabra: n };
  }
  if ("s" in valor) {
    const s = Number(valor.s);
    if (!Number.isFinite(s) || s < 0 || s > MAX_SEGUNDOS) { errores.push({ donde, mensaje: "«s» son segundos desde que empieza la escena." }); return null; }
    return { s };
  }
  errores.push({ donde, mensaje: "Tiene que ser { palabra: n } o { s: segundos }." });
  return null;
}

/** Las capas que se ponen en su sitio a propósito (con coordenadas, si las traen): no entran en el reparto por zonas. */
export const CON_SITIO_PROPIO = new Set(["logo", "sello", "dibujo", "forma"]);

/** La zona más cercana a unas coordenadas (tercios del cuadro): { x: 0.2, y: 0.1 } → «arriba-izq». Pura. */
export function zonaMasCercana({ x = 0.5, y = 0.5 } = {}) {
  const fila = y < 1 / 3 ? "arriba" : y > 2 / 3 ? "abajo" : "centro";
  const lado = x < 1 / 3 ? "izq" : x > 2 / 3 ? "der" : "";
  if (fila === "centro") return lado || "centro";
  return lado ? `${fila}-${lado}` : fila;
}

function validarPos(valor, donde, errores) {
  if (valor === undefined || valor === null) return "centro";
  if (typeof valor === "string") {
    if (POSICIONES.includes(valor)) return valor;
    errores.push({ donde, mensaje: `«${valor}» no es una posición. Opciones: ${POSICIONES.join(", ")} o { x, y } entre 0 y 1.` });
    return "centro";
  }
  const x = Number(valor?.x); const y = Number(valor?.y);
  if (esObjeto(valor) && x >= 0 && x <= 1 && y >= 0 && y <= 1) return { x, y };
  errores.push({ donde, mensaje: "La posición es un nombre o { x, y } entre 0 y 1 (0,0 arriba a la izquierda)." });
  return "centro";
}

function validarCapa(capa, donde, nPalabras, errores, avisos, ids) {
  if (!esObjeto(capa)) { errores.push({ donde, mensaje: "Una capa es un objeto con «tipo»." }); return null; }
  const def = COMPONENTES[capa.tipo];
  if (!def) { errores.push({ donde: `${donde}.tipo`, mensaje: `«${capa.tipo}» no es un componente. Opciones: ${Object.keys(COMPONENTES).join(", ")}.` }); return null; }
  const id = recorta(capa.id) || `${capa.tipo}-${ids.size + 1}`;
  if (ids.has(id)) errores.push({ donde: `${donde}.id`, mensaje: `El id «${id}» se repite.` });
  ids.add(id);
  const props = {};
  for (const [k, d] of Object.entries(def.props)) {
    const v = validarProp(d, capa[k], `${donde}.${k}`, errores);
    // Un campo OPCIONAL que va como por defecto no se escribe: así un guion de antes valida exactamente igual.
    if (d.omitir && v === d.def) continue;
    props[k] = v;
  }
  for (const f of def.comprobar?.(props) ?? []) errores.push({ donde: `${donde}.${f.campo}`, mensaje: f.mensaje });
  for (const k of Object.keys(capa)) {
    if (!COMUNES.has(k) && !(k in def.props)) avisos.push({ donde: `${donde}.${k}`, mensaje: `«${k}» no es de un ${capa.tipo}: se quitó.` });
  }
  const tam = capa.tam === undefined ? 0.6 : Number(capa.tam);
  if (!(tam >= 0.05 && tam <= 1.5)) errores.push({ donde: `${donde}.tam`, mensaje: "«tam» es el ancho en fracción del lado corto: entre 0.05 y 1.5." });
  const a = esObjeto(capa.animacion) ? capa.animacion : {};
  const animacion = {
    entrada: validarProp(E(ENTRADAS, "aparece"), a.entrada, `${donde}.animacion.entrada`, errores),
    salida: validarProp(E(SALIDAS, "ninguna"), a.salida, `${donde}.animacion.salida`, errores),
    bucle: validarProp(E(BUCLES, "ninguno"), a.bucle, `${donde}.animacion.bucle`, errores),
  };
  if (capa.pulso !== undefined && typeof capa.pulso !== "boolean") errores.push({ donde: `${donde}.pulso`, mensaje: "Tiene que ser true o false." });
  return {
    id, tipo: capa.tipo, pos: validarPos(capa.pos, `${donde}.pos`, errores), tam: Number.isFinite(tam) ? tam : 0.6,
    entra: validarMomento(capa.entra, `${donde}.entra`, nPalabras, errores) ?? { s: 0 },
    sale: validarMomento(capa.sale, `${donde}.sale`, nPalabras, errores),
    animacion, ...(capa.pulso === true ? { pulso: true } : {}), ...props,
  };
}

function validarEscena(e, i, errores, avisos, idsEscenas, { cancion = false, exacta = false } = {}) {
  const donde = `escenas[${i}]`;
  if (!esObjeto(e)) { errores.push({ donde, mensaje: "Una escena es un objeto." }); return null; }
  const exactaEscena = validarMaquetacion(e.maquetacion, `${donde}.maquetacion`, errores);
  const id = recorta(e.id) || `e${i + 1}`;
  if (idsEscenas.has(id)) errores.push({ donde: `${donde}.id`, mensaje: `El id «${id}» se repite.` });
  idsEscenas.add(id);
  if (!TIPOS_ESCENA[e.tipo]) errores.push({ donde: `${donde}.tipo`, mensaje: `«${e.tipo}» no es un tipo de escena. Opciones: ${Object.keys(TIPOS_ESCENA).join(", ")}.` });
  const habla = recorta(e.habla);
  if (habla.length > MAX_HABLA) errores.push({ donde: `${donde}.habla`, mensaje: `Pasa de ${MAX_HABLA} caracteres: parte la escena en dos.` });
  const nPalabras = palabrasDe(habla).length;
  let pausa = e.pausa === undefined ? 0 : Number(e.pausa);
  if (!(pausa >= 0 && pausa <= MAX_PAUSA)) errores.push({ donde: `${donde}.pausa`, mensaje: `«pausa» son segundos de silencio detrás del habla: entre 0 y ${MAX_PAUSA}.` });
  // En una canción no se inserta nada en el audio: la pausa se ignora (y se dice), y una escena sin letra ocupa su hueco.
  if (cancion && pausa > 0) {
    avisos.push({ donde: `${donde}.pausa`, mensaje: "En un video con canción no se insertan silencios: «pausa» se ignora (la escena dura lo que su parte de la canción)." });
    pausa = 0;
  }
  const conTramo = Array.isArray(e.capas) && e.capas.some((c) => (c?.tipo === "video" && Number(c.hasta) > Number(c.desde ?? 0))
    || (c?.tipo === "imagen" && Number(c.dura) > 0));
  if (!cancion && !nPalabras && !(pausa > 0) && !conTramo) errores.push({ donde, mensaje: "Una escena que no dice nada necesita «pausa» (los segundos que dura en silencio), un video con su tramo («desde» y «hasta») o una imagen con «dura»." });
  const pantalla = recorta(e.pantalla);
  if (pantalla.length > MAX_PANTALLA) errores.push({ donde: `${donde}.pantalla`, mensaje: `Pasa de ${MAX_PANTALLA} caracteres.` });

  const f = esObjeto(e.fondo) ? e.fondo : {};
  const fondo = {
    tipo: validarProp(E(FONDOS, "plano"), f.tipo, `${donde}.fondo.tipo`, errores),
    color: validarProp(C("fondo"), f.color, `${donde}.fondo.color`, errores),
    color2: validarProp(C("superficie"), f.color2, `${donde}.fondo.color2`, errores),
  };
  const tr = esObjeto(e.transicion) ? e.transicion : {};
  const transicion = {
    tipo: validarProp(E(TRANSICIONES, "corte"), tr.tipo, `${donde}.transicion.tipo`, errores),
    dur: validarProp(N(0, 1, 0.3), tr.dur, `${donde}.transicion.dur`, errores),
    // Sólo si los trae: la dirección (empuje, cortina, persiana, deslizar) y el color (cortina, golpe, circulo, glitch).
    ...(tr.dir !== undefined && tr.dir !== null && tr.dir !== "" ? { dir: validarProp(E(DIRECCIONES, "arriba"), tr.dir, `${donde}.transicion.dir`, errores) } : {}),
    ...(tr.color !== undefined && tr.color !== null && tr.color !== "" ? { color: validarProp(C("acento"), tr.color, `${donde}.transicion.color`, errores) } : {}),
  };
  const camara = validarProp(E(CAMARAS, "ninguna"), e.camara, `${donde}.camara`, errores);
  const capasIn = e.capas === undefined ? [] : e.capas;
  if (!Array.isArray(capasIn)) errores.push({ donde: `${donde}.capas`, mensaje: "«capas» es una lista." });
  const lista = Array.isArray(capasIn) ? capasIn : [];
  if (lista.length > MAX_CAPAS) errores.push({ donde: `${donde}.capas`, mensaje: `Como mucho ${MAX_CAPAS} capas por escena.` });
  const ids = new Set();
  const capas = lista.slice(0, MAX_CAPAS).map((c, k) => validarCapa(c, `${donde}.capas[${k}]`, nPalabras, errores, avisos, ids)).filter(Boolean);
  // COORDENADAS donde el motor tiene que repartir: con dos capas o más que se reparten, una en { x, y } no se aparta de
  // las demás y salían encimadas, fuera de cuadro o bajo los subtítulos. Se pasan a la zona más cercana (y se dice). Lo
  // que va en su sitio a propósito (el logo, un sello, un dibujo, una forma) y lo que va a sangre conserva su posición.
  // Con MAQUETACIÓN EXACTA (en la escena o en todo el guion) no: quien escribió el guion puso cada x, y y tam a propósito.
  const repartibles = capas.filter((c) => !CON_SITIO_PROPIO.has(c.tipo) && c.encuadre !== "completo");
  if (repartibles.length >= 2 && !exacta && !exactaEscena) {
    for (const c of repartibles) {
      if (!esObjeto(c.pos)) continue;
      const zona = zonaMasCercana(c.pos);
      avisos.push({ donde: `${donde}.capas.${c.id}.pos`, mensaje: `Las coordenadas { x: ${c.pos.x}, y: ${c.pos.y} } se pasaron a «${zona}»: con varias capas, el motor sólo las reparte sin encimarlas si van por zonas.` });
      c.pos = zona;
    }
  }
  if (!capas.length && !pantalla) avisos.push({ donde, mensaje: "Sin capas ni texto en pantalla: el motor la dibujará sólo con el fondo." });
  for (const et of etiquetasDe(habla)) {
    if (et.split(/\s+/).length > 4) avisos.push({ donde: `${donde}.habla`, mensaje: `La indicación «[${et}]» es larga: v3 sigue mejor una o dos palabras.` });
  }
  return {
    id, tipo: TIPOS_ESCENA[e.tipo] ? e.tipo : "explicacion", habla, pantalla, pausa: pausa >= 0 && pausa <= MAX_PAUSA ? pausa : 0, fondo, transicion, capas,
    // Sólo si la trae: un guion de antes valida igual.
    ...(exactaEscena ? { maquetacion: "exacta" } : {}),
    ...(camara !== "ninguna" ? { camara } : {}),
  };
}

/**
 * La MAQUETACIÓN de un guion o de una escena: «zonas» (por defecto: el motor reparte y pasa a zonas las coordenadas de
 * varias capas) o «exacta» (cada capa con { x, y } y su `tam` va justo ahí y de ese tamaño: el motor no la mueve, no la
 * encoge ni le hace sitio; los subtítulos conservan su franja y la revisión avisa si algo choca con ella). → true si es
 * exacta. Pura.
 */
function validarMaquetacion(valor, donde, errores) {
  if (valor === undefined || valor === null || valor === "zonas") return false;
  if (valor === "exacta") return true;
  errores.push({ donde, mensaje: "«maquetacion» es «exacta» (cada capa en su x, y y tam tal cual) o «zonas» (por defecto)." });
  return false;
}

function validarEstilo(s = {}, errores) {
  const est = esObjeto(s) ? s : {};
  const paleta = {};
  if (est.paleta !== undefined && !esObjeto(est.paleta)) errores.push({ donde: "estilo.paleta", mensaje: "La paleta es { token: #RRGGBB }." });
  for (const [k, v] of Object.entries(esObjeto(est.paleta) ? est.paleta : {})) {
    if (!TOKENS_COLOR.includes(k)) { errores.push({ donde: `estilo.paleta.${k}`, mensaje: `«${k}» no es un token. Opciones: ${TOKENS_COLOR.join(", ")}.` }); continue; }
    if (!HEX.test(String(v))) { errores.push({ donde: `estilo.paleta.${k}`, mensaje: "Un color de la paleta es #RRGGBB." }); continue; }
    paleta[k] = String(v).toUpperCase();
  }
  const fuente = (f, donde) => {
    if (f === undefined || f === null || f === "kit") return "kit";
    if (!esObjeto(f) || !recorta(f.nombre)) { errores.push({ donde, mensaje: "Una fuente es «kit» o { nombre, clave? }." }); return "kit"; }
    const clave = recorta(f.clave);
    if (clave && (!/^clientes\/[^/]+\/fuentes\/[^\s]+$/.test(clave) || clave.includes(".."))) { errores.push({ donde: `${donde}.clave`, mensaje: "La clave de una fuente es la de su archivo en el kit (clientes/<cliente>/fuentes/…)." }); return "kit"; }
    return { nombre: recorta(f.nombre).slice(0, 60), ...(clave ? { clave } : {}) };
  };
  const fu = esObjeto(est.fuentes) ? est.fuentes : {};
  return {
    ...(recorta(est.estiloId) ? { estiloId: recorta(est.estiloId).slice(0, 64) } : {}),
    paleta,
    fuentes: { titular: fuente(fu.titular, "estilo.fuentes.titular"), cuerpo: fuente(fu.cuerpo, "estilo.fuentes.cuerpo") },
    grano: validarProp(N(0, 1, 0.25), est.grano, "estilo.grano", errores),
    ritmo: validarProp(E(RITMOS, "medio"), est.ritmo, "estilo.ritmo", errores),
    ilustracion: validarProp(E(ILUSTRACIONES, "plana"), est.ilustracion, "estilo.ilustracion", errores),
    // La viñeta (0–1): oscurece las esquinas y lleva la mirada al centro. Sólo si la trae.
    ...(Number(est.vineta) > 0 ? { vineta: validarProp(N(0, 1, 0), est.vineta, "estilo.vineta", errores) } : {}),
    // El FONDO CONTINUO por sección (motorVideo.js, `conFondoContinuo`): con canción va solo; true lo enciende en un video
    // con voz y false lo apaga. Sólo se escribe si se dice.
    ...(typeof est.fondoContinuo === "boolean" ? { fondoContinuo: est.fondoContinuo } : {}),
    // El aspecto del personaje (piel, pelo, ropa, accesorio): si no lo trae, sale el del kit del cliente.
    ...(esObjeto(est.personaje) ? { personaje: limpiarPersonaje(est.personaje) } : {}),
  };
}

/**
 * La canción de un guion en MODO CANCIÓN: { archivo (su id en la biblioteca de sonido), duracion (s, medida de verdad),
 * nombre? }. null si no la trae (un guion de siempre: no se escribe nada). Pura.
 */
function validarCancion(c, errores) {
  if (c === undefined || c === null) return null;
  if (!esObjeto(c)) { errores.push({ donde: "cancion", mensaje: "«cancion» es { archivo, duracion } (la canción de la biblioteca y lo que dura)." }); return null; }
  const archivo = recorta(c.archivo);
  if (!ID_CANCION.test(archivo)) errores.push({ donde: "cancion.archivo", mensaje: "«archivo» es el id de la canción en la biblioteca de sonido." });
  const duracion = Number(c.duracion);
  if (!(Number.isFinite(duracion) && duracion >= MIN_SEGUNDOS && duracion <= MAX_SEGUNDOS_CANCION)) {
    errores.push({ donde: "cancion.duracion", mensaje: `Lo que dura la canción, en segundos: entre ${MIN_SEGUNDOS} y ${MAX_SEGUNDOS_CANCION} (6 minutos).` });
  }
  const nombre = recorta(c.nombre).slice(0, 120);
  return { archivo, duracion: Number.isFinite(duracion) ? Math.round(duracion * 1000) / 1000 : 0, ...(nombre ? { nombre } : {}) };
}

/**
 * Valida un guion (objeto o texto JSON) y lo devuelve LIMPIO: sólo los campos del formato, con sus valores por
 * defecto. Nada se recorta ni se arregla en silencio: un texto largo, un color que no existe o una palabra que la
 * escena no dice son ERRORES (quien lo escribió lo corrige); lo que sobra se quita y va en `avisos`.
 * → { ok, errores: [{ donde, mensaje }], avisos, guion, segundos (estimados) }. Pura.
 */
export function validarGuion(entrada) {
  const errores = [];
  const avisos = [];
  let g = entrada;
  if (typeof g === "string") {
    try { g = JSON.parse(g); } catch { return { ok: false, errores: [{ donde: "", mensaje: "No es JSON válido." }], avisos, guion: null, segundos: 0 }; }
  }
  if (!esObjeto(g)) return { ok: false, errores: [{ donde: "", mensaje: "El guion es un objeto con «escenas»." }], avisos, guion: null, segundos: 0 };

  const version = g.version === undefined ? VERSION_GUION : g.version;
  if (version !== VERSION_GUION) errores.push({ donde: "version", mensaje: `Esta aplicación lee la versión ${VERSION_GUION} del formato.` });
  const formatosIn = g.formatos === undefined ? ["9:16"] : g.formatos;
  const formatos = Array.isArray(formatosIn) ? [...new Set(formatosIn)].filter((f) => {
    if (FORMATOS_VIDEO[f]) return true;
    errores.push({ donde: "formatos", mensaje: `«${f}» no es un formato. Opciones: ${Object.keys(FORMATOS_VIDEO).join(", ")}.` });
    return false;
  }) : [];
  if (!formatos.length) errores.push({ donde: "formatos", mensaje: "Hace falta al menos un formato." });

  // MODO CANCIÓN: la canción ya grabada (opcional; un guion sin ella valida exactamente como siempre).
  const cancion = validarCancion(g.cancion, errores);
  const maxEscenas = cancion ? MAX_ESCENAS_CANCION : MAX_ESCENAS;
  const escIn = g.escenas;
  if (!Array.isArray(escIn) || !escIn.length) errores.push({ donde: "escenas", mensaje: "Hace falta al menos una escena." });
  else if (escIn.length > maxEscenas) errores.push({ donde: "escenas", mensaje: `Como mucho ${maxEscenas} escenas.` });
  const idsEscenas = new Set();
  // MAQUETACIÓN EXACTA en todo el guion (opcional; sin ella, el reparto por zonas de siempre).
  const exacta = validarMaquetacion(g.maquetacion, "maquetacion", errores);
  const escenas = (Array.isArray(escIn) ? escIn.slice(0, maxEscenas) : []).map((e, i) => validarEscena(e, i, errores, avisos, idsEscenas, { cancion: Boolean(cancion), exacta })).filter(Boolean);

  const sub = esObjeto(g.subtitulos) ? g.subtitulos : {};
  const subtitulos = {
    activo: validarProp(B(true), sub.activo, "subtitulos.activo", errores),
    pos: validarProp(E(["abajo", "centro", "arriba"], "abajo"), sub.pos, "subtitulos.pos", errores),
    maxPalabras: validarProp(N(1, 4, 4), sub.maxPalabras, "subtitulos.maxPalabras", errores),
    maxCaracteres: validarProp(N(10, 30, 23), sub.maxCaracteres, "subtitulos.maxCaracteres", errores),
    acento: validarProp(C("acento"), sub.acento, "subtitulos.acento", errores),
    // El estilo de dibujo (el de la identidad de video del cliente, o el clásico) y si van en mayúsculas (sin decirlo,
    // según el estilo: el «limpio» va como se escribe). Un guion de antes, sin ellos, sale exactamente igual.
    ...(sub.estilo !== undefined ? { estilo: validarProp(E([...ESTILOS_SUBTITULOS], "clasico"), sub.estilo, "subtitulos.estilo", errores) } : {}),
    ...(sub.mayusculas !== undefined ? { mayusculas: validarProp(B(true), sub.mayusculas, "subtitulos.mayusculas", errores) } : {}),
  };
  const mu = esObjeto(g.musica) ? g.musica : null;
  // `estilo` e `instrumental` dicen QUÉ música lleva (lo lee generar_musica de Suno); `clave` es un archivo ya escogido
  // (el render lo usa si el SONIDO del video no tiene otra). La música escogida en «Sonido» manda sobre la del guion.
  const musica = mu ? {
    clave: recorta(mu.clave).slice(0, 200),
    volumen: validarProp(N(0, 1, 0.35), mu.volumen, "musica.volumen", errores),
    bajarConVoz: validarProp(B(true), mu.bajarConVoz, "musica.bajarConVoz", errores),
    ...(recorta(mu.estilo) ? { estilo: recorta(mu.estilo).replace(/\s+/g, " ").slice(0, 300) } : {}),
    ...(mu.instrumental === false ? { instrumental: false } : {}),
  } : null;
  if (musica?.clave && (!/^clientes\/[^/]+\//.test(musica.clave) || musica.clave.includes(".."))) errores.push({ donde: "musica.clave", mensaje: "La música es un archivo del cliente (clientes/<cliente>/…)." });

  for (const k of Object.keys(g)) {
    if (!["version", "titulo", "formatos", "estilo", "escenas", "subtitulos", "musica", "cancion", "maquetacion"].includes(k)) avisos.push({ donde: k, mensaje: `«${k}» no es del formato: se quitó.` });
  }
  const guion = {
    version: VERSION_GUION, titulo: recorta(g.titulo).slice(0, 120), formatos,
    estilo: validarEstilo(g.estilo, errores), escenas, subtitulos, musica,
    // Sólo si la trae: así un guion de antes valida igual y volver a guardarlo no le sube la versión.
    ...(cancion ? { cancion } : {}),
    ...(exacta ? { maquetacion: "exacta" } : {}),
  };
  const segundos = escenas.length ? lineaDeTiempo(guion).total : 0;
  if (cancion) {
    // En una canción, el video dura lo que ella (ya lo dijo `validarCancion`).
    if (escenas.length && !tieneHabla(guion)) errores.push({ donde: "escenas", mensaje: "Un video con canción lleva su letra en el «habla» de las escenas (sin letra no hay nada que sincronizar)." });
  } else {
    if (escenas.length && segundos < MIN_SEGUNDOS) errores.push({ donde: "escenas", mensaje: `Dura unos ${segundos.toFixed(1)} s: el mínimo es ${MIN_SEGUNDOS}.` });
    if (segundos > MAX_SEGUNDOS) errores.push({ donde: "escenas", mensaje: `Dura unos ${Math.round(segundos)} s: el máximo es ${MAX_SEGUNDOS} (2 min 30 s).` });
  }
  return { ok: !errores.length, errores, avisos, guion, segundos };
}

// ------------------------------------------------------------
// La línea de tiempo: de palabras a segundos y frames
// ------------------------------------------------------------

const redondo = (s) => Math.round(s * 1000) / 1000;
export const aFrame = (s, fps = FPS) => Math.round(s * fps);

/**
 * Los tiempos de cada palabra de la locución ENTERA: los de la toma (`palabras`, [{ desde, hasta }] en segundos del
 * audio, una por palabra de `palabrasDe(textoDeLocucion(guion))`) o, si no hay o no cuadran, estimados a
 * `PALABRAS_POR_SEGUNDO`. Pura.
 */
function tiemposDeAudio(total, palabras) {
  if (Array.isArray(palabras) && palabras.length === total
    && palabras.every((p, i) => Number.isFinite(p?.desde) && Number.isFinite(p?.hasta) && p.hasta >= p.desde && (i === 0 || p.desde >= palabras[i - 1].desde))) {
    return { tiempos: palabras.map((p) => ({ desde: p.desde, hasta: p.hasta })), estimado: false };
  }
  const paso = 1 / PALABRAS_POR_SEGUNDO;
  return { tiempos: Array.from({ length: total }, (_, i) => ({ desde: i * paso, hasta: (i + 1) * paso - 0.05 })), estimado: true };
}

/**
 * La línea de tiempo del video: cuándo empieza y acaba cada escena, cada palabra (en tiempo del VIDEO) y los
 * silencios que el render tiene que insertar en el audio.
 *
 * El audio es UNA toma. Se corta en puntos: el arranque de la primera palabra de cada escena (salvo la primera, que
 * empieza en 0) y el final de la última palabra + `COLA_FINAL`. La escena dura su trozo de audio más su `pausa`
 * (más lo que falte para `MIN_ESCENA`), y ese silencio se inserta en el audio detrás de su trozo.
 *
 * → { total, estimado, escenas: [{ id, desde, hasta, frames: { desde, hasta }, palabras: [{ texto, desde, hasta }] }],
 *     silencios: [{ en (s del audio), dur }] }. Pura.
 */
export function lineaDeTiempo(guion, palabras = null) {
  if (Number(guion?.cancion?.duracion) > 0) return lineaDeCancion(guion, palabras);
  const escenas = guion?.escenas ?? [];
  const porEscena = escenas.map((e) => palabrasDe(e.habla));
  const total = porEscena.reduce((n, l) => n + l.length, 0);
  const { tiempos, estimado } = tiemposDeAudio(total, palabras);
  const finAudio = total ? tiempos[total - 1].hasta + COLA_FINAL : 0;

  // El índice global de la primera palabra de cada escena.
  const inicio = [];
  porEscena.reduce((n, l, k) => { inicio[k] = n; return n + l.length; }, 0);
  // El punto de corte del audio donde EMPIEZA la escena k.
  const corte = (k) => {
    if (k === 0) return 0;
    for (let j = k; j < escenas.length; j++) if (porEscena[j].length) return tiempos[inicio[j]].desde;
    return finAudio;
  };

  const salida = [];
  const silencios = [];
  let reloj = 0;
  let desplazado = 0; // lo que va de silencio insertado: tiempo del video = tiempo del audio + desplazado
  escenas.forEach((e, k) => {
    const a = corte(k);
    const b = k === escenas.length - 1 ? finAudio : corte(k + 1);
    const trozo = Math.max(0, b - a);
    // Con HABLA, la escena dura lo que su voz: ninguna capa (el tramo de un clip, lo que `dura` una imagen) la alarga,
    // porque eso metía silencio en medio de una oración. El silencio sólo va donde el guion pone «pausa», o tras una
    // escena demasiado corta que cierra una oración. Sin habla, lo de siempre.
    const minimo = porEscena[k].length ? (cierraOracion(e.habla) ? MIN_ESCENA : 0) : duracionMinimaDeEscena(e);
    const pausa = Math.max(Number(e.pausa) || 0, minimo - trozo, 0);
    const desde = reloj;
    const palabrasEscena = porEscena[k].map((texto, i) => {
      const t = tiempos[inicio[k] + i];
      return { texto, desde: redondo(t.desde + desplazado), hasta: redondo(t.hasta + desplazado) };
    });
    if (pausa > 0) silencios.push({ en: redondo(b), dur: redondo(pausa) });
    desplazado += pausa;
    reloj = desde + trozo + pausa;
    salida.push({ id: e.id, desde: redondo(desde), hasta: redondo(reloj), frames: { desde: aFrame(desde), hasta: aFrame(reloj) }, palabras: palabrasEscena });
  });
  return { total: redondo(reloj), estimado, escenas: salida, silencios };
}

/**
 * Los tiempos de cada palabra de una CANCIÓN: los de la sincronía (`palabras`, uno por palabra del habla, en segundos de
 * la canción, ya con su desplazamiento) o, si no hay o no cuadran, repartidos parejos sobre lo que dura. Nunca fuera de
 * [0, total]. Pura.
 */
function tiemposDeCancion(n, palabras, total) {
  const dentro = (x) => Math.min(total, Math.max(0, x));
  if (Array.isArray(palabras) && palabras.length === n
    && palabras.every((p, i) => Number.isFinite(p?.desde) && Number.isFinite(p?.hasta) && p.hasta >= p.desde && (i === 0 || p.desde >= palabras[i - 1].desde))) {
    return { tiempos: palabras.map((p) => ({ desde: dentro(p.desde), hasta: dentro(p.hasta) })), estimado: false };
  }
  const paso = total / Math.max(1, n);
  return { tiempos: Array.from({ length: n }, (_, i) => ({ desde: i * paso, hasta: i * paso + paso * 0.9 })), estimado: true };
}

/**
 * La línea de tiempo en MODO CANCIÓN (`guion.cancion`): el audio es la canción tal cual. Sin silencios insertados (el
 * tiempo del video ES el de la canción) y el total es lo que dura ella. La primera escena empieza en 0; una escena con
 * letra, en su primera palabra cantada; una SIN letra (intro, puente, final), en el hueco entre la última palabra de la
 * anterior y la primera de la siguiente (varias seguidas se lo reparten). Una escena más corta que `MIN_ESCENA` no se
 * estira (desincronizaría la música): va en `avisos`. → la forma de `lineaDeTiempo` con `cancion: true` y `avisos`. Pura.
 */
function lineaDeCancion(guion, palabras) {
  const escenas = guion.escenas ?? [];
  const N = escenas.length;
  const total = redondo(Number(guion.cancion.duracion));
  const porEscena = escenas.map((e) => palabrasDe(e.habla));
  const n = porEscena.reduce((a, l) => a + l.length, 0);
  const { tiempos, estimado } = tiemposDeCancion(n, palabras, total);
  const inicio = [];
  porEscena.reduce((a, l, k) => { inicio[k] = a; return a + l.length; }, 0);
  const primera = (k) => tiempos[inicio[k]].desde;
  const ultima = (k) => tiempos[inicio[k] + porEscena[k].length - 1].hasta;

  // Dónde empieza cada escena.
  const corte = new Array(N).fill(0);
  for (let k = 0; k < N;) {
    if (porEscena[k].length) {
      corte[k] = k === 0 ? 0 : Math.max(corte[k - 1], primera(k));
      k++;
      continue;
    }
    // Un tramo de escenas sin letra (de k a j − 1): se reparten el hueco entre la letra de antes y la de después.
    let j = k;
    while (j < N && !porEscena[j].length) j++;
    const a = k === 0 ? 0 : Math.max(corte[k - 1], ultima(k - 1));
    const b = Math.max(a, j < N ? primera(j) : total);
    for (let i = k; i < j; i++) corte[i] = a + ((b - a) * (i - k)) / (j - k);
    k = j;
  }

  const avisos = [];
  const salida = escenas.map((e, k) => {
    const desde = Math.min(total, corte[k]);
    const hasta = Math.max(desde, k === N - 1 ? total : Math.min(total, corte[k + 1]));
    if (hasta - desde < MIN_ESCENA) {
      avisos.push({ donde: `escenas[${k}]`, escena: e.id, mensaje: `Dura ${(hasta - desde).toFixed(2)} s: en una canción no se estira (se desincronizaría la música). Júntala con la de al lado o quítala.` });
    }
    const palabrasEscena = porEscena[k].map((texto, i) => {
      const t = tiempos[inicio[k] + i];
      return { texto, desde: redondo(t.desde), hasta: redondo(t.hasta) };
    });
    return { id: e.id, desde: redondo(desde), hasta: redondo(hasta), frames: { desde: aFrame(desde), hasta: aFrame(hasta) }, palabras: palabrasEscena };
  });
  return { total, estimado, escenas: salida, silencios: [], cancion: true, avisos };
}

/**
 * El guion como se dibuja en un FORMATO: cada imagen con `archivos` usa la de ese formato (si la tiene; si no, su
 * `archivo`, recortada). Así el render, la vista previa y la revisión de cada formato piden y pintan la suya. Pura.
 */
export function guionParaFormato(guion, formato) {
  if (!guion?.escenas?.some((e) => (e.capas ?? []).some((c) => c?.archivos))) return guion;
  return {
    ...guion,
    escenas: guion.escenas.map((e) => ({
      ...e,
      capas: (e.capas ?? []).map((c) => {
        if (!c?.archivos) return c;
        const { archivos, ...resto } = c;
        const id = archivos[formato] ?? c.archivo ?? Object.values(archivos)[0];
        return id ? { ...resto, archivo: id } : resto;
      }),
    })),
  };
}

/** Los ids de la galería que nombra un guion como IMAGEN (imágenes, teléfonos, antes y después). Pura. */
export function archivosDelGuion(guion) {
  const ids = new Set();
  // Las imágenes de la mascota de la marca (una por pose): las dibuja la pieza «personaje».
  for (const id of Object.values(guion?.estilo?.personaje?.imagenes ?? {})) if (id) ids.add(id);
  for (const e of guion?.escenas ?? []) {
    for (const c of e.capas ?? []) {
      if (c.tipo === "video") continue;
      for (const k of ["archivo", "archivoAntes", "archivoDespues"]) if (c[k]) ids.add(c[k]);
      for (const id of Object.values(c.archivos ?? {})) if (id) ids.add(id);
    }
  }
  return [...ids];
}

/** Los ids de la galería que nombra un guion como VIDEO (las capas `video`). Pura. */
export function videosDelGuion(guion) {
  const ids = new Set();
  for (const e of guion?.escenas ?? []) for (const c of e.capas ?? []) if (c.tipo === "video" && c.archivo) ids.add(c.archivo);
  return [...ids];
}

/** ¿Se dice algo en el guion? Sin habla en ninguna escena (un montaje de clips) no hay locución que generar. Pura. */
export const tieneHabla = (guion) => palabrasDe(textoDeLocucion(guion)).length > 0;

/** ¿El habla termina una oración? (un punto, un signo de cierre…): sólo ahí cabe un silencio sin trabar la voz. Pura. */
export const cierraOracion = (habla = "") => /[.!?…»"')\]]\s*$/.test(String(habla ?? "").trim());

/**
 * Lo que dura como poco una escena SIN habla (con habla manda la voz: `lineaDeTiempo`): `MIN_ESCENA`, o el TRAMO de su video más largo (`hasta − desde`) o lo que `dura` una
 * imagen, más su entrada si es en segundos (anclada a una palabra no se sabe antes de los tiempos). Pura.
 */
export function duracionMinimaDeEscena(escena) {
  let min = MIN_ESCENA;
  for (const c of escena?.capas ?? []) {
    // Lo que impone la capa: el tramo de su video, o lo que `dura` una imagen (una foto con música, sin habla).
    const tramo = c?.tipo === "video" && Number(c.hasta) > Number(c.desde ?? 0) ? Number(c.hasta) - Number(c.desde ?? 0)
      : c?.tipo === "imagen" && Number(c.dura) > 0 ? Number(c.dura) : 0;
    if (!tramo) continue;
    const entra = Number.isFinite(c.entra?.s) ? c.entra.s : 0;
    min = Math.max(min, tramo + entra);
  }
  return min;
}

/**
 * El segundo del CLIP de una capa de video en el instante `t` del video, si entró en `entra` (segundos del video):
 * empieza en su `desde`, va a velocidad normal y, con `hasta`, no pasa de ahí (se queda en ese cuadro). Pura.
 */
export function segundoDelClip(capa, entra, t) {
  const s = (Number(capa?.desde) || 0) + Math.max(0, t - entra);
  return Number(capa?.hasta) > Number(capa?.desde ?? 0) ? Math.min(s, Number(capa.hasta)) : s;
}

/** Cuándo se ve una capa, en segundos del video, dentro de su escena ya colocada (`lineaDeTiempo().escenas[k]`). Pura. */
/**
 * Lo que una capa anclada a una palabra ENTRA antes de que se diga: es cuando el ojo la espera (justo en la palabra
 * llega tarde). Nunca antes de que empiece su escena. La salida no se adelanta.
 */
export const ANTICIPO = 0.12;

export function tiempoDeCapa(capa, escena) {
  const momento = (m, def, anticipo = 0) => {
    if (m && Number.isInteger(m.palabra)) {
      const d = escena.palabras[m.palabra]?.desde;
      return d == null ? def : Math.max(escena.desde, d - anticipo);
    }
    if (m && Number.isFinite(m.s)) return Math.min(escena.desde + m.s, escena.hasta);
    return def;
  };
  const desde = momento(capa.entra, escena.desde, ANTICIPO);
  const hasta = Math.max(desde, momento(capa.sale, escena.hasta));
  return { desde: redondo(desde), hasta: redondo(hasta) };
}

/**
 * Qué se oye en el instante `t` del VIDEO: el segundo del AUDIO que suena (`a`) o que está en un silencio insertado
 * (`mudo`, con `a` en el punto donde se para). `desplazado` es lo que va de silencio (tiempo del video = audio +
 * desplazado) y `finTramo` el segundo del audio donde empieza el siguiente silencio. Lo usa la vista previa para que la
 * voz suene con la animación, y lo usará el render para montar el audio. Pura.
 */
export function tramoDeAudio(linea, t) {
  let desplazado = 0;
  for (const s of linea?.silencios ?? []) {
    const inicio = s.en + desplazado; // dónde empieza el silencio, en tiempo del video
    if (t < inicio) return { a: Math.max(0, t - desplazado), mudo: false, desplazado, finTramo: s.en };
    if (t < inicio + s.dur) return { a: s.en, mudo: true, desplazado, finTramo: s.en };
    desplazado += s.dur;
  }
  return { a: Math.max(0, t - desplazado), mudo: false, desplazado, finTramo: Infinity };
}

/**
 * Las palabras de una locución que la voz NO dijo: las del final que la alineación deja sin duración pegadas al último
 * instante (ElevenLabs v3 a veces corta la frase final y marca lo que falta así). → los índices, en orden. Un subtítulo
 * de esas palabras saldría de golpe al final, y lo que no se dijo no se puede subtitular. Pura.
 */
export function palabrasMudas(palabras) {
  const lista = Array.isArray(palabras) ? palabras : [];
  const fin = lista.at(-1)?.hasta;
  if (!Number.isFinite(fin)) return [];
  const mudas = [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const p = lista[i];
    if (!(p.hasta - p.desde < 0.02 && fin - p.desde < 0.05)) break;
    mudas.unshift(i);
  }
  return mudas;
}
