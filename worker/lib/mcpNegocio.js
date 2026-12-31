// ============================================================
// El conector CORTO: las herramientas que ve el Claude de una empresa en modo negocio
// (docs/auditoria-plataforma-2026-12.md, entrega 5)
//
// Son unas treinta, con nombres de lo que la persona quiere hacer. Cada una LLAMA a las de siempre por `ej`, que es el
// mismo despacho del conector (worker/rutas/mcp.js): lo apagado, la suspensión, el sólo lectura, el candado de la marca y
// la puerta del manual se comprueban ahí, herramienta por herramienta. Aquí no se decide ningún permiso.
//
// · Con UNA sola marca nadie tiene que decir cuál: `marca` es opcional en todas.
// · Los nombres de siempre siguen funcionando si un chat antiguo los llama; sólo dejan de listarse.
// · Lo que devuelven las de siempre nombra a las de siempre: `enCorto` lo traduce (tests/migracion/mcpNegocio.test.js
//   comprueba que ninguna receta, acción ni herramienta visible nombre una que no se ve).
// · La agencia y las empresas en «Completa» no pasan por aquí.
// ============================================================

import { construirRuta, slugsDeClientes } from "../../src/lib/rutas.js";
import { herramientaApagada } from "../../src/lib/funcionesPlataforma.js";
import { pasosDelCliente } from "../../src/lib/primerosPasos.js";
import { conMetaDeVista, SOLO_DE_LA_VISTA } from "./mcpVista/modelo.js";

const T = (description, mas = {}) => ({ type: "string", ...(description ? { description } : {}), ...mas });
const N = (description) => ({ type: "number", ...(description ? { description } : {}) });
const SI = (description) => ({ type: "boolean", ...(description ? { description } : {}) });
const L = (description, items = { type: "string" }) => ({ type: "array", items, ...(description ? { description } : {}) });
const O = (description) => ({ type: "object", ...(description ? { description } : {}) });
const UNO = (enumera, description) => T(description, { enum: enumera });

const CONFIRMADO = SI("Sólo con el sí de la persona a lo que devolvió la primera llamada.");
const CODIGO = T("El que da guia_de_pieza.");
const MES = T("AAAA-MM");
const POST = T("De ver_calendario.");

const sin = (o, ...quitar) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && !quitar.includes(k)));
const falta = (texto) => ({ content: [{ type: "text", text: texto }], isError: true });
const texto = (t) => ({ content: [{ type: "text", text: t }] });
const loQueDice = (r) => (r?.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");

/** Varias respuestas en una, en su orden. Si una falla, se dice y no se sigue. */
async function enOrden(pasos) {
  const content = [];
  for (const paso of pasos) {
    const r = await paso();
    content.push(...(r?.content ?? []));
    if (r?.isError) return { content, isError: true };
  }
  return { content };
}
/** Consultas que no dependen unas de otras: la que falla no tapa a las demás. */
async function juntas(pasos) {
  const r = await Promise.all(pasos.map((p) => p()));
  const buenas = r.filter((x) => !x?.isError);
  return { content: (buenas.length ? buenas : r).flatMap((x) => x?.content ?? []), ...(buenas.length ? {} : { isError: true }) };
}

const lee = { readOnlyHint: true, openWorldHint: false };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const sale = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };

/**
 * Cada una: { name, description, campos, requiere?, annotations, usa (las de siempre que llama), vista?, hacer(args, ctx) }.
 * ctx = { ej, marcas, acceso, origen, env, usuario, estado }.
 */
const FACHADA = [
  {
    name: "empezar", annotations: lee, usa: ["listar_clientes"],
    description: "Empieza SIEMPRE por aquí: la marca, qué le falta por preparar, qué sale estos días, cuánto le queda de créditos y el siguiente paso con su enlace.",
    campos: {},
    hacer: (_, ctx) => empezar(ctx),
  },
  {
    name: "ver_calendario", annotations: lee, usa: ["ver_calendario"],
    description: "Lo que hay puesto: día, ID, formato, textos y qué le falta a cada pieza (texto, imagen o video, programarla). Por mes, o sólo unos días con desde y hasta.",
    campos: { mes: MES, desde: T("AAAA-MM-DD"), hasta: T("AAAA-MM-DD") },
    hacer: (a, { ej }) => ej("ver_calendario", a),
  },
  {
    name: "plan", annotations: escribe, usa: ["plan_semanal", "fechas_del_negocio", "estrategia_del_mes", "preparar_mes", "campana_de_producto"],
    description: "Planear: cuánto se publica a la semana, las fechas que importan, la estrategia del mes y PONER las publicaciones en el calendario (vacías, listas para escribir; nunca pisa lo que ya hay). Sin nada más, enseña el plan de hoy. Primero enseña y con su sí, poner.",
    campos: {
      semana: O("Cambia el plan semanal: { por_semana: 1–7, video: «ugc» (lo graba la persona) | «codigo» (animado) | «ia» (gasta créditos), hora: «HH:MM», dias: { lunes: [{ formato, tipo, hora, video }], domingo: [] }, respuestas: { objetivo: ventas|seguidores|ambos, se_graba: si|a-veces|no, trato: tu|usted, ritmo: semana|mes, pauta: si|no (¿paga anuncios?), no_decir, material } (lo que contestó de su marca: se guarda y no se vuelve a preguntar) }"),
      fechas: O("{ guardar: [{ nombre, desde: AAAA-MM-DD, hasta, cada_anio }], quitar: id, dias_de_pago: [15, 30] }"),
      mes: MES,
      estrategia: O("Para guardar la del mes: { objetivo, foco, campana, ofertas, codigo, semanas: [{ concepto, etapa }] }"),
      campana: O("Contenido para ANUNCIOS de un producto: { producto, video: ugc|codigo|ia, oferta }. Tres publicaciones «para pauta» (gente nueva, quien compara, quien decide) en los próximos días libres, con la guía para montarlas en Meta. Sin poner sólo enseña."),
      codigo: T("Para guardar la estrategia: el de guia_de_pieza con pieza estrategia."),
      poner: SI("true: pone las publicaciones del mes, o sólo de desde a hasta."),
      desde: T("AAAA-MM-DD"), hasta: T("AAAA-MM-DD"), confirmado: CONFIRMADO,
    },
    hacer(a, { ej }) {
      const c = { cliente: a.cliente };
      const pasos = [];
      if (a.semana) pasos.push(() => ej("plan_semanal", { ...a.semana, ...c }));
      if (a.fechas) pasos.push(() => ej("fechas_del_negocio", { ...a.fechas, mes: a.mes, ...c }));
      if (a.estrategia) {
        if (!a.mes) return falta("Dime de qué mes es la estrategia (mes: AAAA-MM).");
        pasos.push(() => ej("estrategia_del_mes", { ...c, mes: a.mes, guardar: a.estrategia, confirmado: a.confirmado, codigo_manual: a.codigo_manual }));
      }
      if (a.campana) return ej("campana_de_producto", { ...a.campana, ...c, poner: a.poner === true });
      if (a.poner) {
        if (!a.mes && !a.desde) return falta("Dime qué se pone: mes (AAAA-MM) o desde y hasta.");
        pasos.push(() => ej("preparar_mes", { ...c, ...(a.desde ? { desde: a.desde, hasta: a.hasta } : { mes: a.mes }) }));
      }
      if (pasos.length) return enOrden(pasos);
      return juntas([
        () => ej("plan_semanal", c), () => ej("fechas_del_negocio", { ...c, mes: a.mes }),
        ...(a.mes ? [() => ej("estrategia_del_mes", { ...c, mes: a.mes })] : []),
      ]);
    },
  },
  {
    name: "metodo_de_textos", annotations: lee, usa: ["ficha_de_textos"],
    description: "Cómo escribir los textos: lo que le toca a cada publicación (gancho, ángulo, largo, reglas) y cómo habla la marca. Por publicación, o las que falten del mes. Escríbelos TÚ siguiéndolo y guárdalos con guardar_textos.",
    campos: { publicacion_id: POST, mes: MES, pide: T("Lo que la persona quiere, con sus palabras.") },
    hacer: (a, { ej }) => ej("ficha_de_textos", a),
  },
  {
    name: "guardar_textos", annotations: escribe, usa: ["guardar_textos"],
    description: "Guarda los textos de una o varias publicaciones a la vez (hasta 12). Devuelve avisos: corrige y guarda sólo ésas.",
    campos: {
      textos: L("", {
        type: "object", required: ["publicacion_id"],
        properties: {
          publicacion_id: T(), titulo: T(), idea: T("De qué va."), escena: T("Qué se ve."), texto_pieza: T("Lo escrito en la imagen, una línea cada cosa."),
          descripcion: T("El texto que la acompaña."), guion: T("Lo que se dice y se ve en un reel."), hashtags: T(), hora: T("HH:MM"),
          forma_gancho: T("El id que dio el método."), angulo: T("El id que dio el método."), anuncio: O("Sólo si va a anuncio."),
        },
      }),
    },
    requiere: ["textos"],
    hacer: (a, { ej }) => ej("guardar_textos", { textos: a.textos }),
  },
  {
    name: "publicacion", annotations: { ...escribe, destructiveHint: true }, usa: ["crear_publicacion", "editar_publicacion", "mover_publicacion", "eliminar_publicacion"],
    description: "Una publicación del calendario: crearla, cambiarla (formato, hora, redes, cómo se hace el video, estilo), moverla de día o quitarla.",
    campos: {
      hacer: UNO(["crear", "cambiar", "mover", "quitar"]), publicacion_id: POST, fecha: T("AAAA-MM-DD"), formato: UNO(["post", "reel", "carrusel", "historia", "live"]),
      titulo: T(), idea: T(), descripcion: T(), hora: T("HH:MM"), redes: L("instagram, facebook, tiktok, youtube"),
      produccion: UNO(["ugc", "codigo", "ia"], "Cómo se hace un reel."), estilo: T("Un estilo de su marca."),
    },
    requiere: ["hacer"],
    hacer(a, { ej }) {
      const d = sin(a, "hacer");
      if (a.hacer === "crear") return a.fecha && a.formato ? ej("crear_publicacion", sin(d, "publicacion_id", "produccion", "estilo")) : falta("Para crearla hacen falta la fecha y el formato.");
      if (!a.publicacion_id) return falta("Falta publicacion_id (sale en ver_calendario).");
      if (a.hacer === "quitar") return ej("eliminar_publicacion", { publicacion_id: a.publicacion_id });
      if (a.hacer === "mover") return a.fecha ? ej("mover_publicacion", { publicacion_id: a.publicacion_id, fecha: a.fecha }) : falta("¿A qué fecha se mueve?");
      return ej("editar_publicacion", sin(d, "cliente", "fecha"));
    },
  },
  {
    name: "revisar_mes", annotations: lee, usa: ["revisar_mes"],
    description: "Repasa un mes entero antes de darlo por bueno: huecos, repetidos, textos con avisos.",
    campos: { mes: MES }, requiere: ["mes"],
    hacer: (a, { ej }) => ej("revisar_mes", a),
  },
  {
    name: "guia_de_pieza", annotations: lee, usa: ["manual_de_pieza", "guia_de_diseno"],
    description: "Pídela ANTES de crear o subir una pieza: su marca, el estilo que toca, medidas, colores, letras y productos, y el codigo que piden subir_pieza, crear_con_ia, voz y musica. Con pieza estrategia o campana, el método y el codigo para guardar la estrategia del mes (plan) o preparar una campaña (cambiar_anuncios).",
    campos: {
      pieza: UNO(["post", "carrusel", "historia", "anuncio", "video-animado", "video-letra", "grabado", "reel-ia", "estrategia", "campana"]), producto: T(), tema: T(), estilo: T(),
      diseno: SI("true: además, el manual de diseño completo con el catálogo (para imágenes que vas a armar)."),
    },
    requiere: ["pieza"],
    hacer: (a, { ej }) => (a.diseno
      ? enOrden([() => ej("manual_de_pieza", sin(a, "diseno")), () => ej("guia_de_diseno", { cliente: a.cliente })])
      : ej("manual_de_pieza", sin(a, "diseno"))),
  },
  {
    name: "fotos", annotations: lee, usa: ["ver_estudio", "exportar_piezas"],
    description: "Su galería: fotos de productos, logo, piezas y videos, con sus ID, y lo que se está creando. Con originales, un enlace para bajarlos a tamaño completo.",
    campos: { originales: L("Los ID que quieres bajar.") },
    async hacer(a, { ej }) {
      if (a.originales?.length) return ej("exportar_piezas", { cliente: a.cliente, grupos: [{ archivo_ids: a.originales }] });
      const r = await ej("ver_estudio", { cliente: a.cliente });
      return r.isError ? r : texto(sinMotores(loQueDice(r)));
    },
  },
  {
    name: "ver_pieza", annotations: lee, usa: ["ver_pieza"], vista: "ver_pieza",
    description: "Mira una o varias imágenes de la galería aquí mismo.",
    campos: { archivo_ids: L("") }, requiere: ["archivo_ids"],
    hacer: (a, { ej }) => ej("ver_pieza", a),
  },
  {
    name: "subir_pieza", annotations: escribe, usa: ["subir_a_galeria", "confirmar_subida", "poner_en_publicacion"],
    description: "Pone una pieza en su sitio. Con url, la baja y la sube. Sin url, da un enlace para subirla con código y OTRO para que la persona la suba con el dedo si tú no puedes. Después, subida_id. Lo que ya está en la galería va con archivo_ids (un carrusel, en su orden).",
    campos: {
      codigo: CODIGO, publicacion_id: T("Dónde va. Sin ella, se queda en la galería."), url: T("https:// de la imagen o el video."), subida_id: T(), archivo_ids: L(""), carrusel_id: T(),
      titulo: T(), como: UNO(["medio", "portada"]), modo: UNO(["reemplazar", "anadir"]), version_de: T("El ID que rehace."),
    },
    requiere: ["codigo"],
    async hacer(a, ctx) {
      const { ej } = ctx;
      if (a.archivo_ids?.length || a.carrusel_id) {
        if (!a.publicacion_id) return falta("¿En qué publicación va? (publicacion_id, de ver_calendario)");
        return ej("poner_en_publicacion", { post_id: a.publicacion_id, archivo_ids: a.archivo_ids, carrusel_id: a.carrusel_id, modo: a.modo, como: a.como, codigo_manual: a.codigo_manual });
      }
      if (a.subida_id) return ej("confirmar_subida", sin(a, "url", "titulo", "archivo_ids", "carrusel_id"));
      const r = await ej("subir_a_galeria", sin(a, "subida_id", "archivo_ids", "carrusel_id"));
      if (r.isError || a.url) return r;
      const donde = await aMano(ctx, a);
      return { content: [...r.content, { type: "text", text: `SI NO PUEDES SUBIRLO TÚ (sin ejecutar código, o tu red no llega a ${ctx.origen.replace(/^https?:\/\//, "")}): dale el archivo a la persona y este enlace, que abre el sitio donde se sube con el dedo: ${donde}` }] };
    },
  },
  {
    name: "crear_con_ia", annotations: escribe, usa: ["disenar_piezas", "crear_en_estudio", "corregir_pieza", "escribir_textos", "recrear"], vista: "crear_en_estudio",
    description: "Crea con el motor del calendario: GASTA sus créditos. La primera llamada dice cuánto cuesta; con su sí, repite con confirmado. piezas: posts, historias o un carrusel ya diseñados con su texto. imagen o video: una foto o un clip suelto sin letras. corregir: cambia una pieza. recrear: una de ver_lo_mejor con su marca. textos: el calendario los escribe.",
    campos: {
      que: UNO(["piezas", "imagen", "video", "corregir", "recrear", "textos"]), codigo: CODIGO,
      piezas: L("[{ titulo, idea, texto (EXACTO, una línea cada cosa), formato: vertical | story | square | horizontal, post_id, productos }]", { type: "object" }),
      carrusel: SI("Las piezas son las láminas de uno, en orden."), publicacion_id: T(),
      descripcion: T("imagen o video: qué se ve. corregir: qué cambiar."), formato: T("imagen o video: 4:5, 9:16, 1:1, 16:9"), segundos: N(), imagen_inicial: T("ID: el video arranca de ella."),
      referencias: L("ID de fotos reales."), archivo_id: T("corregir: cuál."), clave: T("recrear: la de ver_lo_mejor."), mes: MES, confirmado: CONFIRMADO,
    },
    requiere: ["que", "codigo"],
    hacer(a, { ej }) {
      const c = { cliente: a.cliente, codigo_manual: a.codigo_manual, confirmado: a.confirmado };
      if (a.que === "piezas") return ej("disenar_piezas", { ...c, piezas: a.piezas, carrusel: a.carrusel, post_id: a.publicacion_id, ...(a.piezas?.length ? {} : { tema: a.descripcion }) });
      if (a.que === "corregir") return ej("corregir_pieza", { ...c, archivo_id: a.archivo_id, indicacion: a.descripcion });
      if (a.que === "recrear") return ej("recrear", { ...c, clave: a.clave });
      if (a.que === "textos") return ej("escribir_textos", { cliente: a.cliente, codigo_manual: a.codigo_manual, publicacion_id: a.publicacion_id, mes: a.mes, pide: a.descripcion });
      return ej("crear_en_estudio", { ...c, tipo: a.que === "video" ? "video" : "imagen", prompt: a.descripcion, formato: a.formato, duracion: a.segundos, imagen_inicial: a.imagen_inicial, referencias: a.referencias });
    },
  },
  {
    name: "como_va", annotations: lee, usa: ["estado_encargo", "estado_trabajo"], vista: "estado_trabajo",
    description: "Cómo va algo que se está creando, por su ID; cuando está, lo enseña.",
    campos: { id: T() }, requiere: ["id"],
    async hacer(a, { ej }) {
      const r = await ej("estado_encargo", { encargo_id: a.id });
      return r.isError ? ej("estado_trabajo", { trabajo_id: a.id }) : r;
    },
  },
  {
    name: "voz", annotations: escribe, usa: ["listar_voces", "previsualizar_voz", "generar_locucion", "voz_de_marca"], vista: "generar_locucion",
    description: "La voz de los videos: ver las que hay, oír una muestra, fijar la de la marca o leer un texto (gasta créditos: primero dice cuánto).",
    campos: { hacer: UNO(["ver", "probar", "fijar", "leer"]), voz: T("Su id."), texto: T("Escrito como se dice."), titulo: T(), codigo: T("Para probar y leer: el de guia_de_pieza."), confirmado: CONFIRMADO },
    requiere: ["hacer"],
    hacer(a, { ej }) {
      const d = sin(a, "hacer");
      if (a.hacer === "probar") return ej("previsualizar_voz", d);
      if (a.hacer === "leer") return ej("generar_locucion", d);
      return a.hacer === "fijar" ? ej("voz_de_marca", { cliente: a.cliente, voz: a.voz }) : ej("listar_voces", { cliente: a.cliente });
    },
  },
  {
    name: "musica", annotations: escribe, usa: ["musicas", "generar_musica", "publicar_con_musica"], vista: "generar_musica",
    description: "La música: ver la que tiene, crear una (gasta créditos) o ponérsela a una publicación de fotos, que sale como video.",
    campos: {
      hacer: UNO(["ver", "crear", "poner"]), codigo: T("Para crear y poner."), estilo: T("Cómo suena."), instrumental: SI(), letra: T(), segundos: N(), titulo: T(),
      publicacion_id: T(), musica_id: T(), confirmado: CONFIRMADO,
    },
    requiere: ["hacer"],
    hacer(a, { ej }) {
      const d = sin(a, "hacer");
      if (a.hacer === "crear") return ej("generar_musica", { ...sin(d, "segundos", "publicacion_id", "musica_id"), duracion: a.segundos });
      return a.hacer === "poner" ? ej("publicar_con_musica", sin(d, "estilo", "instrumental", "letra", "titulo")) : ej("musicas", { cliente: a.cliente });
    },
  },
  {
    name: "programar", annotations: sale, usa: ["programar_publicacion", "programar_lo_aprobado", "cancelar_programacion", "reintentar_publicacion"],
    description: "Deja que salga sola en sus redes a su hora: una publicación, o todo lo aprobado de un mes. ya: se publica AHORA (no se deshace; primero dice qué saldría). cancelar: la saca de la cola. reintentar: una que falló (mira antes si salió). Sólo con su sí.",
    campos: { hacer: UNO(["una", "aprobadas", "ya", "cancelar", "reintentar"]), publicacion_id: POST, redes: L("Por defecto, las suyas."), mes: MES, confirmado: CONFIRMADO },
    requiere: ["hacer"],
    hacer(a, { ej }) {
      if (a.hacer === "aprobadas") return ej("programar_lo_aprobado", { cliente: a.cliente, mes: a.mes });
      if (!a.publicacion_id) return falta("Falta publicacion_id (sale en ver_calendario).");
      if (a.hacer === "cancelar") return ej("cancelar_programacion", { publicacion_id: a.publicacion_id });
      if (a.hacer === "reintentar") return ej("reintentar_publicacion", { publicacion_id: a.publicacion_id, confirmado: a.confirmado });
      return ej("programar_publicacion", { publicacion_id: a.publicacion_id, redes: a.redes, ...(a.hacer === "ya" ? { ahora: true, confirmado: a.confirmado } : {}) });
    },
  },
  {
    name: "ver_cola", annotations: lee, usa: ["ver_cola"],
    description: "Lo que va a salir, lo que falló y por qué.", campos: { dias: N("Por defecto, 7.") },
    hacer: (a, { ej }) => ej("ver_cola", a),
  },
  {
    name: "ver_resultados", annotations: lee, usa: ["ver_resultados"],
    description: "Cómo van sus redes y qué publicaciones funcionaron mejor.", campos: { dias: N("Por defecto, 30.") },
    hacer: (a, { ej }) => ej("ver_resultados", a),
  },
  {
    name: "ver_lo_mejor", annotations: lee, usa: ["ver_lo_mejor"],
    description: "Lo que mejor funciona ahora en su rubro: suyo, de las cuentas que mira y de los temas en tendencia (los pone en la pestaña Ideas), para tomar la idea y rehacerla con su marca.",
    campos: { ventana: UNO(["semana", "mes", "nuevo"]), formato: UNO(["imagen", "carrusel", "video"]), cuantas: N() },
    hacer: (a, { ej }) => ej("ver_lo_mejor", a),
  },
  {
    name: "ideas", annotations: escribe, usa: ["ver_banco_ideas", "anadir_idea"],
    description: "Su banco de ideas: sin nada, lo enseña; con idea o enlace, la guarda.",
    campos: { idea: T(), enlace: T("https://"), descripcion: T(), formato: UNO(["post", "reel", "carrusel", "historia"]) },
    hacer: (a, { ej }) => ej(a.idea || a.enlace ? "anadir_idea" : "ver_banco_ideas", a),
  },
  {
    name: "mi_marca", annotations: lee, usa: ["buscar_cerebro", "leer_nota_cerebro", "estilos_de_marca", "ver_formulario"],
    description: "Lo que el calendario sabe del negocio: busca (precios, tono, productos, reglas), lee una nota entera o enseña sus estilos. No inventes: si no está, pregunta.",
    campos: { busca: T("Qué quieres saber."), nota: T("La nota entera, por su título."), estilos: SI(), formulario: SI("Lo que contestó al empezar.") },
    hacer(a, { ej }) {
      const c = { cliente: a.cliente };
      const pasos = [
        ...(a.busca ? [() => ej("buscar_cerebro", { ...c, consulta: a.busca })] : []), ...(a.nota ? [() => ej("leer_nota_cerebro", { ...c, nota: a.nota })] : []),
        ...(a.estilos ? [() => ej("estilos_de_marca", c)] : []), ...(a.formulario ? [() => ej("ver_formulario", c)] : []),
      ];
      return juntas(pasos.length ? pasos : [() => ej("buscar_cerebro", { ...c, consulta: "qué vende, a quién, precios y cómo habla" }), () => ej("estilos_de_marca", c)]);
    },
  },
  {
    name: "recordar", annotations: escribe, usa: ["guardar_en_cerebro", "borrar_nota_cerebro", "guardar_estilo", "lexico_de_marca", "proponer_nota_cerebro"],
    description: "Guarda algo del negocio para siempre (qué vende, precios, cómo habla, una regla, un estilo). Enséñaselo antes; con su sí, confirmado.",
    campos: {
      titulo: T(), texto: T("Completo y limpio."), tipo: UNO(["nota", "pautas", "decision", "marca"], "pautas: cómo escribir, siempre."), nota: T("Para reemplazar una: su título."), borrar: SI("Borra «nota»: su dato ya no vale."),
      interna: SI("Costos o márgenes: nunca sale en lo que se publica."), estilo: O("Un estilo de pieza: { nombre, tipo, reglas… }, como lo da mi_marca con estilos."), palabras: L("Palabras que se dicen siempre de una forma.", O()), confirmado: CONFIRMADO,
    },
    hacer(a, { ej }) {
      if (a.estilo) return ej("guardar_estilo", { cliente: a.cliente, estilo: a.estilo });
      if (a.palabras) return ej("lexico_de_marca", { cliente: a.cliente, reglas: a.palabras });
      if (a.borrar) return a.nota ? ej("borrar_nota_cerebro", { cliente: a.cliente, nota: a.nota, confirmado: a.confirmado }) : falta("¿Qué nota se borra? Su título, en nota.");
      if (!a.titulo || !a.texto) return falta("Hacen falta el título y el texto de lo que se guarda.");
      return ej("guardar_en_cerebro", sin(a, "estilo", "palabras", "borrar"));
    },
  },
  {
    name: "corregir_datos", annotations: escribe, usa: ["ficha_del_cliente", "kit_de_marca", "plantilla_de_diseno", "corregir_catalogo", "corregir_estudio_mercado", "recuperar_version"],
    description: "Corrige o reemplaza lo que el calendario sabe: ficha (contacto, voz, lo esencial), kit (colores, letras, logo), plantilla, catalogo, estudio (borrador) o recuperar lo de antes. Sin datos, enseña lo que hay con sus campos; con datos, qué cambiaría.",
    campos: { que: UNO(["ficha", "kit", "plantilla", "catalogo", "estudio", "recuperar"]), datos: O("Sólo lo que cambia."), confirmado: CONFIRMADO },
    hacer(a, { ej }) {
      const nombre = { ficha: "ficha_del_cliente", kit: "kit_de_marca", plantilla: "plantilla_de_diseno", catalogo: "corregir_catalogo", estudio: "corregir_estudio_mercado", recuperar: "recuperar_version" }[a.que];
      if (!nombre) return falta("¿Qué se corrige? ficha, kit, plantilla, catalogo, estudio o recuperar.");
      const datos = a.datos && typeof a.datos === "object" && !Array.isArray(a.datos) ? a.datos : {};
      return ej(nombre, { ...datos, cliente: a.cliente, ...(a.confirmado === undefined ? {} : { confirmado: a.confirmado }) });
    },
  },
  {
    name: "mi_mercado", annotations: escribe, usa: ["ver_estudio_mercado", "proponer_angulos"],
    description: "Sus productos con precio exacto, a quién le vende, qué le duele a esa gente y los ángulos para venderle.",
    campos: { producto: T(), proponer: SI("true: la IA propone ángulos de ese producto (gasta créditos)."), codigo: T("Para proponer.") },
    hacer: (a, { ej }) => (a.proponer ? ej("proponer_angulos", sin(a, "proponer")) : ej("ver_estudio_mercado", { cliente: a.cliente, producto: a.producto })),
  },
  {
    name: "mis_numeros", annotations: escribe, usa: ["numeros_del_negocio", "guardar_numeros_negocio"],
    description: "Cuánto puede pagar por un mensaje o una venta sin perder. Sin datos, lo enseña y dice qué falta; con datos, los guarda.",
    campos: { datos: O("Sólo lo que cambia, con los nombres que da la consulta."), origen: UNO(["cliente", "estimado"], "cliente: te lo dijo la persona."), antes: T("El «antes» que devolvió la primera llamada."), confirmado: CONFIRMADO },
    hacer: (a, { ej }) => (a.datos ? ej("guardar_numeros_negocio", { origen: "cliente", ...a }) : ej("numeros_del_negocio", { cliente: a.cliente })),
  },
  {
    name: "ver_anuncios", annotations: lee, usa: ["ver_anuncios", "revisar_campanas", "plan_de_campanas", "borradores_de_anuncios", "revisar_borrador_anuncios", "buscar_para_anuncios"],
    description: "Sus anuncios pagados: lo que corre con sus ID, la revisión (cuáles pierden y por qué), el plan del mes, los borradores (o revisar uno) y buscar ciudades, intereses, públicos, píxeles o piezas.",
    campos: { que: UNO(["corriendo", "revision", "plan", "borradores", "revisar_borrador", "ciudades", "intereses", "publicos", "pixeles", "formularios", "local", "piezas"], "Por defecto, corriendo."), campana: T("Su ID: por dentro."), mes: MES, borrador: T(), texto: T("Qué buscar."), cuenta: T("Si tiene varias cuentas publicitarias, cuál.") },
    hacer(a, { ej }) {
      const c = { cliente: a.cliente, ...(a.cuenta ? { cuenta: a.cuenta } : {}) };
      if (a.que === "revision") return ej("revisar_campanas", c);
      if (a.que === "plan") return ej("plan_de_campanas", { ...c, mes: a.mes });
      if (a.que === "revisar_borrador") return ej("revisar_borrador_anuncios", { ...c, borrador: a.borrador });
      if (["ciudades", "intereses", "publicos", "pixeles", "formularios", "local", "piezas"].includes(a.que)) return ej("buscar_para_anuncios", { ...c, que: a.que, texto: a.texto });
      return a.que === "borradores" ? ej("borradores_de_anuncios", { ...c, borrador: a.borrador }) : ej("ver_anuncios", { ...c, campana: a.campana });
    },
  },
  {
    name: "cambiar_anuncios", annotations: sale, usa: ["pausar_anuncios", "activar_anuncios", "cambiar_presupuesto_anuncios", "crear_campana_anuncios", "ajustar_plan_campanas", "plan_a_borrador_anuncios", "editar_borrador_anuncios", "agregar_anuncio", "crear_publico", "crear_formulario_anuncios", "piezas_a_borrador_anuncios"],
    description: "Pausar, encender, cambiar el presupuesto, ajustar el plan, pasarlo a borrador (borrador_del_plan), completarlo (editar_borrador), crear la campaña (en pausa, salvo lanzar) o agregar un anuncio a un conjunto. GASTA dinero real: di cuánto al día y hazlo sólo con su sí.",
    campos: {
      hacer: UNO(["pausar", "encender", "presupuesto", "plan", "borrador_del_plan", "editar_borrador", "crear", "agregar", "publico", "formulario", "piezas_a_borrador"]), id: T("De ver_anuncios."), nivel: UNO(["campana", "conjunto", "anuncio"]), diario: N("El nuevo, por día."),
      codigo: T("Para todo lo que prepara o crea (plan, borradores, crear, agregar, publico, formulario): el de guia_de_pieza con pieza campana."),
      borrador: T(), cuenta: T("Como en ver_anuncios."), lanzar: SI(), mes: MES, plan: O("{ que: { campanas, productos, producto_ids, logro }, anuncio, anuncios, reparto }, con los nombres del plan."),
      datos: O("editar_borrador: { nombre, objetivo, destino, saludo, mensaje_chat, inicio, fin, pixel_id, formulario_id, subir_piezas, conjuntos: [{ n, tipo, idea, presupuesto, paises, ciudades, puntos: [{ lat, lng, mapa, radio }], edad_min, edad_max, intereses, personalizados, excluidos }], anuncios: [{ n, idea, texto, textos, titulo, titulos, enlace, boton, publicacion_id }] }. agregar (id: el conjunto): { reemplaza_a, encender, anuncio: { texto, titulo, enlace, publicacion_id } }. publico: { tipo: interactuaron | escribieron | visitaron | producto | carrito | pago | compradores | lista | similares, dias, origen_id, contactos }. formulario: { nombre, datos, preguntas, privacidad }. piezas_a_borrador (sin publicarlas): { nombre, destino, piezas: [{ clave, publicacion_id, angulo, textos, titulos }] }. dar_por_revisado: sólo lo que la persona leyó."), confirmado: CONFIRMADO,
    },
    requiere: ["hacer"],
    hacer(a, { ej }) {
      const conCodigo = { cliente: a.cliente, codigo_manual: a.codigo_manual, ...(a.cuenta ? { cuenta: a.cuenta } : {}) };
      const c = { ...conCodigo, confirmado: a.confirmado };
      if (a.hacer === "pausar") return ej("pausar_anuncios", { ...(a.cuenta ? { cuenta: a.cuenta } : {}), cliente: a.cliente, id: a.id, nivel: a.nivel });
      if (a.hacer === "encender") return ej("activar_anuncios", { ...c, id: a.id, nivel: a.nivel });
      if (a.hacer === "presupuesto") return ej("cambiar_presupuesto_anuncios", { ...c, [a.nivel === "campana" ? "campana" : "conjunto"]: a.id, diario: a.diario });
      if (a.hacer === "borrador_del_plan") return ej("plan_a_borrador_anuncios", { ...(a.datos ?? {}), ...conCodigo, mes: a.mes });
      if (a.hacer === "editar_borrador") return ej("editar_borrador_anuncios", { ...(a.datos ?? {}), ...conCodigo, borrador: a.borrador });
      if (a.hacer === "publico") return ej("crear_publico", { ...(a.datos ?? {}), ...c });
      if (a.hacer === "formulario") return ej("crear_formulario_anuncios", { ...(a.datos ?? {}), ...c });
      if (a.hacer === "piezas_a_borrador") return ej("piezas_a_borrador_anuncios", { ...(a.datos ?? {}), ...conCodigo });
      if (a.hacer === "agregar") return ej("agregar_anuncio", { ...(a.datos ?? {}), ...c, conjunto: a.id });
      return a.hacer === "crear" ? ej("crear_campana_anuncios", { ...c, borrador: a.borrador, lanzar: a.lanzar }) : ej("ajustar_plan_campanas", { ...(a.plan ?? {}), ...c, mes: a.mes });
    },
  },
  {
    name: "receta", annotations: lee, usa: ["receta"],
    description: "La guía paso a paso de un trabajo, por su id. Si el mensaje trae HANDOFF, llámala lo primero con ese código: trae el pedido.",
    campos: { id: T(), handoff_id: T() },
    hacer: (a, { ej }) => ej("receta", sin(a, "cliente")),
  },
  {
    name: "ver_recetas", annotations: lee, usa: ["ver_recetas"], description: "Las guías paso a paso que hay.", campos: {},
    hacer: (_, { ej }) => ej("ver_recetas", {}),
  },
  {
    name: "papelera", annotations: escribe, usa: ["mover_a_papelera", "recuperar_de_papelera"],
    description: "Quita piezas de la galería (se recuperan 30 días) o las devuelve.",
    campos: { archivo_ids: L(""), recuperar: SI() }, requiere: ["archivo_ids"],
    hacer: (a, { ej }) => ej(a.recuperar ? "recuperar_de_papelera" : "mover_a_papelera", { cliente: a.cliente, archivo_ids: a.archivo_ids }),
  },
  {
    name: "otros", annotations: escribe, usa: ["ver_bandeja", "ver_avisos", "ver_informes", "kit_whatsapp", "enlace_del_cliente", "enlace_de_revision", "historias_automaticas", "ver_tareas", "crear_tarea", "completar_tarea"],
    description: "Lo demás: mensajes y comentarios, avisos, informe del mes, su WhatsApp (respuestas y mensajes), el enlace para que alguien apruebe el mes (o para revisarlo antes, sin contar como aprobado), apagar las historias automáticas y sus tareas.",
    campos: { que: UNO(["mensajes", "avisos", "informe", "whatsapp", "enlace_para_aprobar", "enlace_para_revisar", "historias_automaticas", "tareas", "nueva_tarea", "tarea_hecha"]), mes: MES, titulo: T("De la tarea."), fecha: T("AAAA-MM-DD"), id: T("De la tarea."), encender: SI("Historias automáticas.") },
    requiere: ["que"],
    hacer(a, { ej }) {
      const c = { cliente: a.cliente };
      const que = {
        mensajes: () => ej("ver_bandeja", c), avisos: () => ej("ver_avisos", {}), informe: () => ej("ver_informes", { ...c, mes: a.mes }), whatsapp: () => ej("kit_whatsapp", c),
        enlace_para_aprobar: () => ej("enlace_del_cliente", { ...c, mes: a.mes }), enlace_para_revisar: () => ej("enlace_de_revision", { ...c, mes: a.mes }),
        historias_automaticas: () => ej("historias_automaticas", { ...c, encender: a.encender }), tareas: () => ej("ver_tareas", c),
        nueva_tarea: () => ej("crear_tarea", { ...c, titulo: a.titulo, fecha_limite: a.fecha }), tarea_hecha: () => ej("completar_tarea", { tarea_id: a.id }),
      }[a.que];
      return que ? que() : falta("No sé qué es eso.");
    },
  },
];

const POR_NOMBRE = new Map(FACHADA.map((h) => [h.name, h]));
export const NOMBRES_CORTOS = Object.freeze(FACHADA.map((h) => h.name));
/** Los nombres de siempre a los que llega cada una (para la prueba y para saber qué está apagado). */
export const USA = Object.freeze(Object.fromEntries(FACHADA.map((h) => [h.name, h.usa])));

export const enNegocio = (usuario) => usuario?.empresa?.modo === "negocio";
export const esCorta = (nombre) => POR_NOMBRE.has(nombre);

const MARCA = T("Sólo si tiene varias marcas.");
const definicion = (h) => {
  const d = {
    name: h.name, description: h.description, annotations: h.annotations,
    inputSchema: { type: "object", properties: { ...h.campos, ...(Object.keys(h.campos).length ? { marca: MARCA } : {}) }, ...(h.requiere ? { required: h.requiere } : {}) },
  };
  // La vista previa del chat va por el resultado: se la presta la de siempre que la tiene.
  return h.vista ? { ...conMetaDeVista({ ...d, name: h.vista }), name: h.name } : d;
};

/** Lo que se lista: las cortas (sin las que sólo llaman a cosas apagadas) y las que llama la vista previa del chat. */
export function herramientasNegocio(usuario, todas) {
  return [
    ...FACHADA.filter((h) => h.usa.some((n) => !herramientaApagada(usuario?.apagadas, n))).map(definicion),
    ...todas.filter((h) => SOLO_DE_LA_VISTA.includes(h.name)),
  ];
}

// ------------------------------------------------------------
// Los nombres de siempre, dichos con los cortos
// ------------------------------------------------------------

/** Cómo se llama ahora cada herramienta de siempre. Las que no salen en ninguna corta, dichas en palabras. */
const NOMBRE_CORTO = Object.freeze({
  ...Object.fromEntries(FACHADA.flatMap((h) => h.usa.map((n) => [n, h.name]))),
  ficha_del_cliente: "corregir_datos (ficha)", kit_de_marca: "corregir_datos (kit)", plantilla_de_diseno: "corregir_datos (plantilla)", corregir_catalogo: "corregir_datos (catalogo)",
  corregir_estudio_mercado: "corregir_datos (estudio)", recuperar_version: "corregir_datos (recuperar)",
  listar_clientes: "empezar", manual_de_pieza: "guia_de_pieza", guia_de_diseno: "guia_de_pieza (con diseno)", editar_publicacion: "guardar_textos",
  preparar_mes: "plan (con poner)", estrategia_del_mes: "plan (con estrategia)", plan_semanal: "plan (con semana)", campana_de_producto: "plan (con campana)", fechas_del_negocio: "plan (con fechas)",
  poner_en_publicacion: "subir_pieza (con archivo_ids)", confirmar_subida: "subir_pieza (con subida_id)", exportar_piezas: "fotos (con originales)",
  disenar_piezas: "crear_con_ia (piezas)", crear_en_estudio: "crear_con_ia (imagen o video)", corregir_pieza: "crear_con_ia (corregir)", recrear: "crear_con_ia (recrear)", escribir_textos: "crear_con_ia (textos)",
  generar_locucion: "voz (leer)", previsualizar_voz: "voz (probar)", voz_de_marca: "voz (fijar)", listar_voces: "voz (ver)",
  generar_musica: "musica (crear)", publicar_con_musica: "musica (poner)", musicas: "musica (ver)",
  revisar_campanas: "ver_anuncios (revision)", plan_de_campanas: "ver_anuncios (plan)", borradores_de_anuncios: "ver_anuncios (borradores)", revisar_borrador_anuncios: "ver_anuncios (revisar_borrador)", buscar_para_anuncios: "ver_anuncios (con que)",
  plan_a_borrador_anuncios: "cambiar_anuncios (borrador_del_plan)", editar_borrador_anuncios: "cambiar_anuncios (editar_borrador)", agregar_anuncio: "cambiar_anuncios (agregar)", crear_publico: "cambiar_anuncios (publico)", crear_formulario_anuncios: "cambiar_anuncios (formulario)", piezas_a_borrador_anuncios: "cambiar_anuncios (piezas_a_borrador)", crear_campana_anuncios: "cambiar_anuncios (crear)",
  programar_lo_aprobado: "programar (aprobadas)", cancelar_programacion: "programar (cancelar)", reintentar_publicacion: "programar (reintentar)", borrar_nota_cerebro: "recordar (borrar)", programar_publicacion: "programar (una)",
  crear_publicacion: "publicacion (crear)", mover_publicacion: "publicacion (mover)", eliminar_publicacion: "publicacion (quitar)",
  recuperar_de_papelera: "papelera (recuperar)", mover_a_papelera: "papelera", proponer_angulos: "mi_mercado (proponer)", ajustar_plan_campanas: "cambiar_anuncios (plan)",
  estilos_de_marca: "mi_marca (estilos)", temporada: "recordar", escribir_textos_anuncios: "guardar_textos (con anuncio)",
});
// Lo que se quedó fuera del conector corto: si un texto nuestro lo nombra, se dice en palabras.
const EN_PALABRAS = Object.freeze({
  proponer_estilo_visual: "mi_marca (estilos)", ver_auditorias: "la pantalla", auditar_perfil: "la pantalla",
  tiempos_locucion: "los tiempos de la voz", identidad_video: "guia_de_pieza (video-animado)", listar_videos: "fotos", ver_video: "ver_pieza", kit_edicion: "tus propias herramientas",
  guardar_estilo_video: "recordar (estilo)", borrar_carpeta: "la pantalla", vaciar_papelera: "la pantalla", ordenar_galeria: "la pantalla", quitar_estilo: "la pantalla",
  crear_video: "tu propio código", crear_reel: "crear_con_ia (video)", video_con_cancion: "musica (poner)", deconstruir_video: "ver_lo_mejor", ver_estructuras: "metodo_de_textos",
});
const TODOS = { ...EN_PALABRAS, ...NOMBRE_CORTO };
// Los que conservan su nombre no se tocan, ni los que son palabras del español (podrían ser del contenido).
const PALABRAS = new Set(["temporada", "recrear", "receta"]);
const CAMBIAN = Object.keys(TODOS).filter((n) => !PALABRAS.has(n) && TODOS[n] !== n && !esCorta(n)).sort((a, b) => b.length - a.length);
const PATRON = new RegExp(`(?<![\\w-])(${CAMBIAN.join("|")})(?![\\w-])`, "g");

/** Un texto nuestro con los nombres cortos. Los nombres de herramienta llevan guion bajo o son inconfundibles. Puro. */
export function enCorto(t) {
  return String(t ?? "")
    .replace(PATRON, (n) => TODOS[n])
    .replace(/codigo_manual/g, "codigo").replace(/\bpost_id\b/g, "publicacion_id")
    // El cierre del manual habla de proponer: aquí se dice qué hacer.
    .replace(/Los cambios de la marca \([^)]*\) quedan PROPUESTOS[^\n]*/g, "Para guardar algo de la marca: recordar, tras su sí.")
    // Dos nombres de siempre que ahora son el mismo: «plan y plan».
    .replace(/\b([a-z_]{4,}(?: \([^)]{1,40}\))?)(?:, | y | → | o )\1(?![\w(]| \()/g, "$1");
}

const enCortoResultado = (r) => (Array.isArray(r?.content)
  ? { ...r, content: r.content.map((c) => (c?.type === "text" ? { ...c, text: enCorto(c.text) } : c)), ...(r.structuredContent?.texto ? { structuredContent: { ...r.structuredContent, texto: enCorto(r.structuredContent.texto) } } : {}) }
  : r);

/** La galería sin la lista de motores (veinte líneas de modelos y precios que a un negocio no le dicen nada). Pura. */
export function sinMotores(t) {
  return String(t ?? "").split("\n\n").filter((b) => !/^(IMÁGENES:\n|LOS MOTORES DE VIDEO|MOTOR DE VIDEO|VIDEO:\n|CARPETAS)/.test(b)).join("\n\n");
}

/** Dónde sube la persona el archivo con sus manos: la publicación abierta, o el compositor. */
async function aMano({ marcas, ver, origen }, { cliente, publicacion_id: postId }) {
  const h = postId ? await ver(postId) : null;
  const slugs = slugsDeClientes(marcas);
  const m = marcas.find((x) => x.id === h?.clientId) ?? marcas.find((x) => x.name === cliente || x.id === cliente) ?? marcas[0];
  if (!m) return origen;
  const base = `${origen}${construirRuta({ cliente: slugs.get(m.id) })}`;
  return h ? `${base}/${h.calendarId}?publicacion=${encodeURIComponent(postId)}` : `${base}/crear/galeria`;
}

/** El arranque: todo lo que hace falta para la primera frase, en una llamada. */
async function empezar({ ej, marcas, origen, estadoDe, creditos, hoy }) {
  if (!marcas.length) return texto(`Todavía no hay ninguna marca. Se crea en ${origen}/ (dura un minuto): pídeselo y vuelve a empezar.`);
  const slugs = slugsDeClientes(marcas);
  const partes = [`HOY ES ${hoy.dia}.`];
  for (const m of marcas.slice(0, 5)) {
    const base = `${origen}${construirRuta({ cliente: slugs.get(m.id) })}`;
    const estado = await estadoDe(m.id);
    // El estudio y la ficha técnica no frenan a nadie: se cuentan aparte de lo que de verdad hace falta.
    const pasos = pasosDelCliente(estado).filter((p) => ["logo", "fotos", "plan", "redes", "mes"].includes(p.id));
    const sinHacer = pasos.filter((p) => !p.hecho);
    partes.push([
      `${m.name.toUpperCase()} · su calendario: ${base}`,
      sinHacer.length ? `Le falta: ${sinHacer.map((p) => p.nombre.toLowerCase()).join(", ")}.` : "Todo preparado.",
      siguiente(sinHacer[0]?.id, { base, origen, conMarca: Boolean(estado?.fichaTecnica || estado?.ficha) }),
    ].filter(Boolean).join("\n"));
  }
  if (marcas.length === 1) {
    const semana = await ej("ver_calendario", { cliente: marcas[0].id, desde: hoy.fecha, hasta: hoy.enSiete });
    if (!semana.isError) partes.push(`LOS PRÓXIMOS SIETE DÍAS:\n${loQueDice(semana)}`);
  }
  const c = await creditos();
  if (c) partes.push(c);
  partes.push("Cuéntaselo en dos frases y ofrécele el siguiente paso. Las guías paso a paso, en ver_recetas.");
  return texto(partes.join("\n\n"));
}

/** El siguiente paso, con lo que hay que hacer. Puro. */
function siguiente(id, { base, origen, conMarca }) {
  if (!conMarca) return `SIGUIENTE: que me cuente su negocio (receta conocer-mi-marca), o que ponga su página web en ${base}/marca.`;
  return {
    logo: `SIGUIENTE: su logo. Se sube en ${base}/marca/kit.`,
    fotos: `SIGUIENTE: las fotos de lo que vende, en ${base}/marca/negocio: sin ellas las piezas no enseñan el producto real.`,
    plan: "SIGUIENTE: planear la semana (receta mi-primera-semana).",
    redes: `SIGUIENTE: conectar sus redes en ${origen}/ajustes#redes, para que lo que se programe salga solo.`,
    mes: "SIGUIENTE: planear la semana o el mes (recetas mi-primera-semana y mi-mes-completo).",
  }[id] ?? "SIGUIENTE: lo que falte de los próximos siete días, o cómo va (ver_resultados).";
}

/** Llama a una corta. `ej(nombre, args)`: el despacho de siempre, con todas sus comprobaciones. */
export async function llamarCorta(nombre, args, ctx) {
  const h = POR_NOMBRE.get(nombre);
  // La página de la vista previa y los chats de antes mandan «cliente» y «codigo_manual»: valen igual.
  const { marca, codigo, ...resto } = args && typeof args === "object" ? args : {};
  // Con una sola marca, es ésa.
  const suya = marca ?? resto.cliente ?? (ctx.marcas.length === 1 ? ctx.marcas[0].id : undefined);
  const a = sin({ ...resto, cliente: suya, codigo_manual: codigo ?? resto.codigo_manual });
  const que = Object.keys(h.campos).find((k) => h.requiere?.includes(k) && h.campos[k].enum && a[k] !== undefined && !h.campos[k].enum.includes(a[k]));
  if (que) return falta(`«${que}» tiene que ser uno de: ${h.campos[que].enum.join(", ")}.`);
  return enCortoResultado(await h.hacer(a, ctx));
}
