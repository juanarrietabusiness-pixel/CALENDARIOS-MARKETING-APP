// ============================================================
// EL CAMINO COMPLETO DE UNA CAMPAÑA POR MCP: del plan del mes al Ads Manager sin pasar por la pantalla
//
//   · plan_a_borrador_anuncios   una campaña del plan (o todas) → borrador, con la MISMA conversión que «Armar en
//                                Anuncios → Crear» (src/lib/planABorrador.js).
//   · buscar_para_anuncios       lo que un borrador pide con su id de Meta: ciudades, intereses, públicos, píxeles; y las
//                                piezas del cliente. Sólo lee.
//   · editar_borrador_anuncios   completa o crea un borrador: sólo cambia lo que se pasa. Sube las piezas a la
//                                biblioteca de la cuenta publicitaria (no crea anuncios ni gasta).
//   · revisar_borrador_anuncios  la revisión antes de publicar, con las luces de la pantalla. Sólo lee.
//   · agregar_anuncio            un anuncio nuevo en un conjunto que ya corre, o en lugar de uno viejo: en pausa.
//
// Crear la campaña del borrador es de crear_campana_anuncios (worker/lib/herramientasAnuncios.js, que también junta las de
// aquí). Nada de esto enciende ni gasta sin `confirmado: true`; encender exige además poder lanzar. Dar por revisado un
// punto en rojo es decisión de una persona: Claude pasa `dar_por_revisado` sólo con su palabra.
//
// SIN PROBAR CONTRA META REAL en lo que escribe (subir la pieza, agregar el anuncio): los tests usan un `fetch` de mentira.
// ============================================================

import { cuentaDelCliente } from "./cuentasAnuncios.js";
import { ahora, uuid } from "./ids.js";
import { claveDelCliente } from "./estudio/archivos.js";
import { whatsappGuardado, guardarWhatsapp, whatsappsDelCliente } from "./whatsappAnuncios.js";
import { localDe } from "./configIA.js";
import { numeroWhatsApp } from "../../src/lib/enviarCliente.js";
import { categoriasDeCampana, problemasDeCampana } from "../../src/lib/enCampana.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import { mediosDe } from "../../src/lib/publicacion.js";
import {
  verWhatsApp, destinoDe, borradorVacio, conjuntoVacio, anuncioVacio, normalizarBorrador, validarBorrador, resumenDeLanzar, OBJETIVOS, TIPOS_CONJUNTO, BOTONES,
  CATEGORIAS_ESPECIALES, DESTINOS, MAX_CONJUNTOS, MAX_ANUNCIOS, MAX_TEXTO, MAX_TARJETAS, MAX_VARIANTES, RADIO_MIN_KM, RADIO_MAX_KM, coordenadasDe,
} from "../../src/lib/anuncios.js";
import { piezasPorSubir, conMedioSubido } from "../../src/lib/loteABorrador.js";
import { tamanoDicho } from "../../src/lib/publicosMeta.js";
import { NOMBRE_LUZ } from "../../src/lib/revisionPrevia.js";

const clienteP = { type: "string", description: "Nombre del cliente (o su id)." };
const borradorP = { type: "string", description: "El id del borrador (borradores_de_anuncios)." };
const revisadoP = { type: "array", items: { type: "string" }, description: "Los puntos en rojo que UNA PERSONA leyó y dio por buenos (el id entre corchetes de la revisión). Nunca por tu cuenta." };
const texto = (description) => ({ type: "string", ...(description ? { description } : {}) });
const lista = (items, description) => ({ type: "array", items, ...(description ? { description } : {}) });
const objetoId = (extra = {}) => ({ type: "object", properties: { id: texto(), nombre: texto(), ...extra }, required: ["id"] });

const tarjetaP = { type: "object", properties: { publicacion_id: texto(), clave: texto(), titulo: texto(), descripcion: texto(), enlace: texto() } };
/** Lo que se escribe de un anuncio: igual en un borrador y al agregarlo a un conjunto. */
const CAMPOS_DEL_ANUNCIO = {
  nombre: texto(), texto: texto(`El texto principal (hasta ${MAX_TEXTO} caracteres).`), titulo: texto(), descripcion: texto(),
  textos: lista({ type: "string" }, `Hasta ${MAX_VARIANTES - 1} textos más, además de texto: Meta combina y muestra el mejor.`),
  titulos: lista({ type: "string" }, "Más títulos, igual."), descripciones: lista({ type: "string" }, "Más descripciones, igual."),
  enlace: texto("Con https://. Sólo si lleva a la web (en local es opcional)."), boton: { type: "string", enum: BOTONES.map((b) => b.id) },
  publicacion_id: texto("La pieza: una publicación del cliente (su ID)."), clave: texto("O un archivo suyo: su ID de la galería o su clave (clientes/…)."),
  saludo: texto("Con WhatsApp: el saludo del chat de este anuncio (sin él, el de la campaña)."), mensaje_chat: texto("Con WhatsApp: el mensaje ya escrito del cliente; que nombre el producto."),
  carrusel: { type: "boolean", description: "true: todas las imágenes de esa publicación, como carrusel." },
  tarjetas: lista(tarjetaP, `Un carrusel a mano: de 2 a ${MAX_TARJETAS} tarjetas.`),
};

const lee = { readOnlyHint: true, openWorldHint: true };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

export const DEFINICIONES_BORRADOR = Object.freeze([
  {
    name: "plan_a_borrador_anuncios",
    description:
      "Pasa una campaña del plan del mes (plan_de_campanas) a BORRADOR, con sus conjuntos, públicos, presupuesto, piezas y textos; sin " +
      "`campana`, todas. Es lo mismo que «Armar en Anuncios → Crear». No crea nada en Meta. El camino completo: esto → " +
      "editar_borrador_anuncios (lo que falte y subir_piezas) → revisar_borrador_anuncios → crear_campana_anuncios EN PAUSA, con el sí de la persona.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, mes: texto("AAAA-MM. Sin él, este mes."), canal: { type: "string", enum: ["whatsapp", "web"], description: "Sólo si vende por los dos." },
        campana: texto("Cuál del plan: presentacion, evaluacion, conversion, ascension o temporada."),
        whatsapp: texto("El número al que escriben, el mismo en todas; sin él, el guardado del cliente."),
        otro: { type: "boolean", description: "true: hacer otro aunque ya haya un borrador de esa campaña." },
      },
      required: ["cliente"],
    },
    annotations: { ...escribe, openWorldHint: false },
  },
  {
    name: "buscar_para_anuncios",
    description: "Busca en Meta, para un borrador de campaña del cliente, lo que va con su id: ciudades, intereses, publicos (los de su cuenta, con su tamaño), pixeles, formularios (los de Meta de su página), whatsapp (los números que ya usa) o local (la dirección de la página, para puntos); y piezas, sus imágenes y videos, publicadas o no y las sueltas de la galería. Sólo lee.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, que: { type: "string", enum: ["ciudades", "intereses", "publicos", "pixeles", "formularios", "local", "whatsapp", "piezas"] },
        texto: texto("Qué buscar (obligatorio en ciudades e intereses). En piezas: parte del título o su ID."), pais: texto("Dos letras (PA), para ciudades."),
      },
      required: ["cliente", "que"],
    },
    annotations: lee,
  },
  {
    name: "editar_borrador_anuncios",
    description:
      "Completa un borrador de campaña, o crea uno desde cero (sin `borrador`). Sólo cambia lo que pases; en conjuntos y anuncios, `n` dice " +
      "cuál (1, 2…; sin n, o el siguiente, añade uno). subir_piezas: true sube a la biblioteca de la cuenta publicitaria las piezas ya " +
      "escogidas (no gasta ni crea anuncios). Devuelve lo que falta. Los textos y el presupuesto, enséñaselos a la persona. No crea nada en el Ads Manager.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, borrador: borradorP, nombre: texto(), objetivo: { type: "string", enum: Object.keys(OBJETIVOS) },
        en_campana: texto("Para AGREGAR conjuntos a una campaña que ya existe: su id (ver_anuncios). No crea otra: nacen en pausa dentro de ésa, con su objetivo (y sin presupuesto propio si lo reparte ella). \"\" vuelve a campaña nueva."),
        copiar_de: texto("Sin borrador: empieza con una copia de una campaña creada desde el calendario (su id): conjuntos, piezas y textos."),
        destino: { type: "string", enum: Object.keys(DESTINOS), description: "formulario: el de Meta (objetivo OUTCOME_LEADS). local: gente cerca de un punto (OUTCOME_AWARENESS)." },
        formulario_id: texto("Con destino formulario (buscar_para_anuncios, formularios)."), inicio: texto("AAAA-MM-DD. Opcional: sin ella (o con \"\"), empieza al encenderla."), fin: texto("AAAA-MM-DD; \"\" la quita."), pixel_id: texto(),
        whatsapp: texto("El número al que escriben (+507 6123-4567), con destino whatsapp. Meta no deja cambiarlo después: que lo diga la persona. Obligatorio; la primera vez queda guardado para ese cliente y después sale puesto."),
        saludo: texto("Con WhatsApp: el saludo que se lee al abrir el chat, en todos los anuncios. Enséñaselo a la persona."), mensaje_chat: texto("Con WhatsApp: lo que el cliente ya tiene escrito para enviar. Va junto con saludo."),
        categorias: lista({ type: "string", enum: CATEGORIAS_ESPECIALES.map((c) => c.id) }, "Sólo si es vivienda, empleo, finanzas o política."),
        conjuntos: lista({
          type: "object",
          properties: {
            n: { type: "integer" }, quitar: { type: "boolean" }, nombre: texto(), tipo: { type: "string", enum: Object.keys(TIPOS_CONJUNTO) },
            presupuesto: { type: "number", description: "En la moneda de la cuenta." }, presupuesto_tipo: { type: "string", enum: ["diario", "total"] },
            paises: lista({ type: "string" }, "Dos letras (PA)."), ciudades: lista({ type: "object", properties: { key: texto(), nombre: texto(), pais: texto(), radio: { type: "number", description: "km alrededor (17 a 80). Sin él, sólo la ciudad." } }, required: ["key"] }),
            puntos: lista({ type: "object", properties: { nombre: texto(), lat: { type: "number" }, lng: { type: "number" }, mapa: texto("O el enlace largo de Google Maps."), radio: { type: "number", description: `km, de ${RADIO_MIN_KM} a ${RADIO_MAX_KM}` } } }, "Gente cerca de un punto del mapa (sin el país)."),
            idea: texto("Un conjunto por idea: los anuncios con esta misma idea van sólo aquí."),
            edad_min: { type: "integer" }, edad_max: { type: "integer" }, sexo: { type: "string", enum: ["todos", "hombres", "mujeres"] },
            intereses: lista(objetoId()), similares: lista(objetoId()), personalizados: lista(objetoId()), excluidos: lista(objetoId()),
          },
        }, "Las listas reemplazan a las que hubiera. Los id, de buscar_para_anuncios."),
        anuncios: lista({ type: "object", properties: { n: { type: "integer" }, quitar: { type: "boolean" }, idea: texto("La de su conjunto; \"\" lo pone en todos."), perfil: texto("A qué tipo de cliente le habla."), ...CAMPOS_DEL_ANUNCIO } }),
        subir_piezas: { type: "boolean" }, dar_por_revisado: revisadoP,
        borrar: { type: "boolean", description: "true: borra el borrador entero. Sólo si la persona lo pidió." },
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "revisar_borrador_anuncios",
    description:
      "La REVISIÓN ANTES DE PUBLICAR de un borrador de campaña, con las luces de Anuncios → Crear → Revisar: textos delicados, precios, enlace, " +
      "píxel, WhatsApp, cuenta y pago, y lo que una persona tiene que mirar. Lo rojo no se puede crear. Sólo lee. Enséñasela a la persona antes de crear_campana_anuncios. Con probar_en_meta: true, además le pregunta a Meta si lo aceptaría (sólo valida: no crea ni gasta).",
    inputSchema: { type: "object", properties: { cliente: clienteP, borrador: borradorP, probar_en_meta: { type: "boolean" } }, required: ["cliente", "borrador"] },
    annotations: lee,
  },
  {
    name: "agregar_anuncio",
    description:
      "Agrega un anuncio a un conjunto que YA existe en el Ads Manager, o pone uno en lugar de otro (`reemplaza_a`: el viejo se pausa, no se " +
      "borra). Nace EN PAUSA; encender: true lo enciende (GASTA, y exige poder lanzar). Sin confirmado: true no sube ni crea nada: devuelve la " +
      "revisión y lo que haría; enséñaselo a la persona y, con su sí, repite con lo mismo y confirmado: true.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, conjunto: texto("El id del conjunto (ver_anuncios con su campaña)."), reemplaza_a: texto("El id del anuncio viejo, del mismo conjunto."),
        anuncio: { type: "object", properties: { ...CAMPOS_DEL_ANUNCIO, formulario_id: texto("Si el conjunto lleva a un formulario de Meta."), video_id: texto("El video ya subido, si una llamada anterior te lo dio.") } },
        encender: { type: "boolean" }, dar_por_revisado: revisadoP, confirmado: { type: "boolean", description: "Sólo con el sí de la persona a lo que se le enseñó." },
      },
      required: ["cliente", "conjunto", "anuncio"],
    },
    annotations: escribe,
  },
]);

const esVideo = (clave) => /\.(mp4|mov|webm|m4v)$/i.test(String(clave));
/** Cuántas piezas por clave se suben en una llamada. */
const MAX_SUBIDAS = 8;
const recortar = (t, n) => String(t ?? "").slice(0, n);
/** Sin subir nada: lo justo para que la revisión juzgue el resto del anuncio antes del sí. */
const medioDeMentira = (clave) => (esVideo(clave) ? { tipo: "video", clave, videoId: "0", listo: true } : { tipo: "imagen", clave, hash: "pendiente", listo: true });

/** Una revisión en texto: lo que no está en verde, con el id de lo que una persona puede dar por revisado. Pura. */
export function revisionEnTexto(r) {
  const l = r.puntos.filter((p) => p.luz !== "verde").map((p) =>
    `  · ${NOMBRE_LUZ[p.luz]}: ${p.titulo}${p.texto ? ` ${p.texto}` : ""}${p.luz === "rojo" && p.aceptable ? ` [${p.id}]` : ""}`);
  return [`Revisión antes de publicar: ${r.resumen}.`, ...l];
}
/** Qué hacer con un rojo que sólo puede juzgar una persona. */
export const COMO_SE_DA_POR_REVISADO = "Lo que lleva un id entre corchetes es una frase que hay que corregir; si una persona la lee y dice que está bien, su id va en dar_por_revisado.";

/** Las listas y los campos de un conjunto que se pasan, sobre el que había. Pura. */
export function conjuntoCambiado(c, e) {
  const p = { ...c.publico };
  const ids = (xs) => (Array.isArray(xs) ? xs : []).map((x) => ({ id: String(x?.id ?? ""), nombre: String(x?.nombre ?? x?.id ?? "") }));
  for (const k of ["intereses", "similares", "personalizados", "excluidos"]) if (e[k] !== undefined) p[k] = ids(e[k]);
  if (e.paises !== undefined) p.paises = (Array.isArray(e.paises) ? e.paises : []).map((x) => String(x).toUpperCase());
  if (e.ciudades !== undefined) {
    p.ciudades = (Array.isArray(e.ciudades) ? e.ciudades : []).map((x) => ({
      key: String(x?.key ?? ""), nombre: String(x?.nombre ?? ""), pais: String(x?.pais ?? "").toUpperCase(), ...(Number(x?.radio) > 0 ? { radio: Number(x.radio) } : {}),
    }));
    // Meta no admite un país y sus ciudades a la vez: al poner ciudades, su país sale (salvo que se pida lo contrario).
    if (e.paises === undefined) p.paises = p.paises.filter((x) => !p.ciudades.some((y) => !y.pais || y.pais === x));
  }
  if (e.puntos !== undefined) {
    p.puntos = (Array.isArray(e.puntos) ? e.puntos : []).map((x) => {
      const c = coordenadasDe(x?.mapa) ?? { lat: Number(x?.lat), lng: Number(x?.lng) };
      return { nombre: String(x?.nombre ?? "").slice(0, 100), direccion: "", ...c, radio: Number(x?.radio) > 0 ? Number(x.radio) : 5 };
    });
    // Un punto del mapa y el país entero tampoco van juntos.
    if (p.puntos.length && e.paises === undefined) p.paises = [];
  }
  if (e.edad_min !== undefined) p.edadMin = Number(e.edad_min);
  if (e.edad_max !== undefined) p.edadMax = Number(e.edad_max);
  if (e.sexo !== undefined) p.sexo = e.sexo;
  return {
    ...c, publico: p,
    ...(e.nombre !== undefined ? { nombre: recortar(e.nombre, 80) } : {}),
    ...(e.tipo !== undefined ? { tipo: e.tipo } : {}),
    ...(e.idea !== undefined ? { idea: recortar(e.idea, 60) } : {}),
    presupuesto: {
      tipo: e.presupuesto_tipo ?? c.presupuesto?.tipo ?? "diario",
      monto: e.presupuesto !== undefined ? String(e.presupuesto) : c.presupuesto?.monto ?? "",
    },
  };
}

/** `ctx`: lo que ya tiene armado herramientasAnuncios.js (conMeta, deMeta, avisar…). */
export function crearHerramientasBorrador({ env, acceso, resolverCliente, buscarPublicacion, origen, conMeta, deMeta, avisar, sinPermiso, puedeLanzar, quien, ErrorMCP, resumenDelBorrador }) {
  const hoyDe = (cuenta) => fechaEnZona(new Date(), cuenta?.zona_horaria || "America/Panama");
  const cuentaDe = (c) => cuentaDelCliente(acceso, c.id);
  const filaDe = async (c, id) => {
    const f = await acceso.leerUno("anuncios_borradores", { id: String(id ?? ""), client_id: c.id });
    if (!f) throw new ErrorMCP(`El borrador ${id} no es de ${c.name}. Los suyos: borradores_de_anuncios.`);
    return f;
  };
  /** El token y de dónde baja Meta un video. Falla con el motivo si no hay cuenta, conexión o permisos. */
  const conToken = async (lib, c) => {
    const { cuenta } = await lib.clienteYCuenta(acceso, c.id);
    const conexion = await lib.conexionMeta(env, acceso);
    return { cuenta, token: await lib.exigirPermisos(conexion), origenMedios: conexion.fila.origen || origen };
  };

  /** Los medios de una publicación de ESTE cliente: [{ clave, tipo, texto }]. */
  const mediosDePublicacion = async (c, id) => {
    const { cal, post } = await buscarPublicacion(String(id));
    if (cal.client_id !== c.id) throw new ErrorMCP(`La publicación ${id} no es de ${c.name}.`);
    const texto = String(post.descripcion || post.script || "").trim();
    const ms = mediosDe(post).map((m) => ({ clave: claveDelCliente(m.src, c.id), tipo: m.tipo, texto })).filter((m) => m.clave);
    if (!ms.length) throw new ErrorMCP(`La publicación ${id} no tiene una imagen ni un video en la biblioteca de ${c.name}.`);
    return ms;
  };
  /** La clave de un archivo de ESTE cliente; también se acepta su ID de la galería (lo que devuelven subir_a_galeria y ver_estudio). */
  const claveValida = async (c, clave) => {
    const dado = String(clave ?? "").trim();
    let k = claveDelCliente(dado, c.id);
    if (!k && dado && !dado.includes("/")) {
      const f = await acceso.leerUno("estudio_archivos", { id: dado, client_id: c.id });
      if (f?.borrado_at) throw new ErrorMCP(`La pieza ${dado} está en la papelera de la galería de ${c.name}. Recupérala antes (recuperar_de_papelera).`);
      if (f && !["imagen", "video"].includes(f.tipo)) throw new ErrorMCP(`La pieza ${dado} no es una imagen ni un video: no puede ser un anuncio.`);
      k = f ? claveDelCliente(f.clave, c.id) : null;
    }
    if (!k) throw new ErrorMCP(`«${clave}» no es un archivo de ${c.name}. Los suyos: buscar_para_anuncios con que: piezas.`);
    return k;
  };

  /** El número de un borrador a WhatsApp: el que dijo la persona (la primera vez queda guardado) o el guardado del cliente. */
  const conNumero = async (c, b, dicho = "") => {
    if (destinoDe(b) !== "whatsapp") return dicho ? { ...b, whatsapp: dicho } : b;
    if (dicho) await guardarWhatsapp(acceso, c.id, dicho, { soloSiFalta: true });
    return { ...b, whatsapp: dicho || b.whatsapp || verWhatsApp(await whatsappGuardado(acceso, c.id)) };
  };
  /** El WhatsApp que dijo la persona, con su código de país (el del espacio si no lo trae). "" lo quita; mal escrito, se dice. */
  const numeroDicho = async (valor) => {
    const dado = String(valor ?? "").trim();
    if (!dado) return "";
    const n = numeroWhatsApp(dado, (await localDe(acceso)) ?? undefined);
    if (!n) throw new ErrorMCP(`«${dado}» no es un número de WhatsApp completo: va con su código de país (+507 6123-4567).`);
    return verWhatsApp(n);
  };

  /** Lo que se pasa de un anuncio, sobre el que había. `subir(clave)` → el medio (de verdad o de mentira). */
  const anuncioCambiado = async (c, a, e, subir) => {
    const x = { ...a };
    for (const k of ["nombre", "texto", "titulo", "descripcion", "enlace", "boton", "idea", "perfil"]) if (e[k] !== undefined) x[k] = String(e[k] ?? "");
    for (const k of ["textos", "titulos", "descripciones"]) if (e[k] !== undefined) x[k] = (Array.isArray(e[k]) ? e[k] : []).map((t) => String(t ?? "").trim()).filter(Boolean).slice(0, MAX_VARIANTES - 1);
    if (e.saludo !== undefined) x.saludo = String(e.saludo ?? "");
    if (e.mensaje_chat !== undefined) x.mensajeChat = String(e.mensaje_chat ?? "");
    if (e.formulario_id !== undefined) x.formularioId = String(e.formulario_id ?? "");
    let delTexto = "";
    if (Array.isArray(e.tarjetas) && e.tarjetas.length) {
      if (e.tarjetas.length > MAX_TARJETAS) throw new ErrorMCP(`Un carrusel lleva como mucho ${MAX_TARJETAS} tarjetas.`);
      x.formato = "carrusel"; x.medio = null; x.tarjetas = [];
      for (const t of e.tarjetas) {
        const clave = t.publicacion_id ? (await mediosDePublicacion(c, t.publicacion_id))[0].clave : await claveValida(c, t.clave);
        x.tarjetas.push({ medio: await subir(clave), titulo: String(t.titulo ?? ""), descripcion: String(t.descripcion ?? ""), enlace: String(t.enlace ?? "") });
      }
    } else if (e.publicacion_id || e.clave) {
      const ms = e.publicacion_id ? await mediosDePublicacion(c, e.publicacion_id) : [{ clave: await claveValida(c, e.clave), texto: "" }];
      delTexto = ms[0].texto;
      if (e.carrusel === true) {
        const imagenes = ms.filter((m) => m.tipo === "imagen").slice(0, MAX_TARJETAS);
        if (imagenes.length < 2) throw new ErrorMCP(`La publicación ${e.publicacion_id ?? ""} no tiene dos imágenes o más para un carrusel.`);
        x.formato = "carrusel"; x.medio = null; x.tarjetas = [];
        for (const m of imagenes) x.tarjetas.push({ medio: await subir(m.clave), titulo: "", descripcion: "", enlace: "" });
      } else {
        x.formato = "unico"; x.tarjetas = []; x.medio = await subir(ms[0].clave);
      }
      if (e.publicacion_id) x.piezaPostId = String(e.publicacion_id); else delete x.piezaPostId;
      delete x.piezaClave;
    }
    // Sin texto propio, el caption de la publicación: lo mismo que hace la pantalla.
    if (!x.texto && delTexto) x.texto = recortar(delTexto, MAX_TEXTO);
    return x;
  };

  /** Los videos que estaban procesándose: se le pregunta a Meta si ya están. Devuelve el borrador al día (sin guardarlo). */
  const conVideosAlDia = async (lib, c, b) => {
    const faltan = b.anuncios.some((a) => a.medio?.tipo === "video" && a.medio.videoId && !a.medio.listo);
    if (!faltan) return b;
    const { token } = await conToken(lib, c);
    const anuncios = [];
    for (const a of b.anuncios) {
      if (a.medio?.tipo !== "video" || !a.medio.videoId || a.medio.listo) { anuncios.push(a); continue; }
      const v = await lib.estadoVideo(env, token, a.medio.videoId);
      if (v.fallo) throw new ErrorMCP(`Meta no pudo procesar el video de «${a.nombre || "un anuncio"}»: vuelve a ponerle la pieza con editar_borrador_anuncios (otra, o la misma).`);
      anuncios.push(v.listo ? { ...a, medio: { ...a.medio, listo: true } } : a);
    }
    return { ...b, anuncios };
  };

  const faltasEnTexto = (b, cuenta) => {
    const errores = validarBorrador(b, { moneda: cuenta?.moneda || "USD", minimoDiario: cuenta?.minimo_diario, hoy: hoyDe(cuenta) });
    return errores.length
      ? ["Le falta (se completa con editar_borrador_anuncios):", ...errores.map((x) => `  · ${x.mensaje}`)]
      : ["Está completo. Sigue: revisar_borrador_anuncios y, con el sí de la persona, crear_campana_anuncios (en pausa)."];
  };
  /** Lo que el plan dejó dicho y el borrador no puede llevar solo (públicos que no se hallaron, lugar, intereses para buscar). */
  const notasDelPlan = (b) => b.conjuntos.flatMap((x, i) => {
    const d = x.delPlan;
    if (!d) return [];
    const sin = d.sinCuenta?.length ? ` No están en la cuenta: ${d.sinCuenta.join(", ")}.` : "";
    return d.texto || sin ? [`  · Conjunto ${i + 1}, según el plan: ${d.texto ?? ""}${sin}`] : [];
  });
  const guardarNuevo = async (lib, c, b, origenFila) => {
    const { nombre, texto: json, origen: o } = lib.datosDeBorrador({ borrador: b, origen: origenFila });
    const t = ahora();
    const f = { id: uuid(), client_id: c.id, nombre, borrador: json, origen: o, creado_por: quien.nombre, cambiado_por: quien.nombre, created_at: t, updated_at: t };
    await acceso.insertar("anuncios_borradores", f);
    return f;
  };

  return {
    conVideosAlDia,
    ayudas: { guardarNuevo, mediosDePublicacion, claveValida, faltasEnTexto, numeroDicho, conNumero },
    hoyDe, cuentaDe,
    herramientas: {
      plan_a_borrador_anuncios: ({ cliente, mes, canal = "", campana, whatsapp = "", otro = false } = {}) => conMeta(async (lib) => {
        const c = await resolverCliente(cliente);
        const numero = await numeroDicho(whatsapp);
        const cuenta = await cuentaDe(c);
        const hoy = hoyDe(cuenta);
        const m = mes ? String(mes) : hoy.slice(0, 7);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new ErrorMCP("El mes va como AAAA-MM.");
        const [{ cicloDelCliente }, { borradorDelPlan }, { leerNegocio }, { canalSegundo }] = await Promise.all([
          import("./planCampanas.js"), import("../../src/lib/planABorrador.js"), import("./negocio.js"), import("../../src/lib/numerosNegocio.js"),
        ]);
        const segundo = canal ? canalSegundo(await leerNegocio(acceso, c.id), canal) : "";
        const { plan } = await cicloDelCliente(env, acceso, c, m, { cuenta, canal: segundo });
        const elegidas = campana ? plan.campanas.filter((x) => x.id === campana) : plan.campanas;
        if (!elegidas.length) throw new ErrorMCP(campana && plan.campanas.length ? `«${campana}» no está en el plan de ${m}. Están: ${plan.campanas.map((x) => x.id).join(", ")}.` : `El plan de ${c.name} de ${m} no tiene campañas.`);
        // Los públicos de la cuenta, para poner los que el plan nombra. Sin Meta, el borrador se hace igual y lo dice.
        let publicos = [];
        let sinPublicos = cuenta ? "" : "El cliente no tiene cuenta publicitaria asignada: el borrador se guarda, pero no se podrá crear hasta asignársela.";
        if (cuenta) {
          try { const { token } = await conToken(lib, c); publicos = await lib.publicosDeLaCuenta(env, token, cuenta); } catch (e) { sinPublicos = `No se pudieron leer los públicos de la cuenta (${lib.mensajeAnuncios(e)}): hay que escogerlos después.`; }
        }
        const previos = await acceso.leer("anuncios_borradores", { client_id: c.id }, "updated_at desc", 100);
        const l = [];
        let hechos = 0;
        for (const x of elegidas) {
          const { borrador: sinNumero, avisos } = borradorDelPlan(x, { hoy, publicos });
          const b = await conNumero(c, sinNumero, numero);
          const ya = previos.find((f) => f.origen === "plan" && f.nombre === String(b.nombre).trim());
          if (ya && otro !== true) { l.push("", `«${b.nombre}» ya tiene un borrador del plan: [borrador ${ya.id}]. Sigue con ése (o otro: true para hacer uno nuevo).`); continue; }
          const f = await guardarNuevo(lib, c, b, "plan");
          hechos++;
          const conPieza = b.anuncios.filter((a) => a.piezaPostId).length;
          l.push("", `[borrador ${f.id}] ${x.id}`, ...resumenDelBorrador(b, cuenta?.moneda || "USD"), ...avisos.map((a) => `  · ${a}`), ...notasDelPlan(b),
            ...(conPieza ? [`  · ${conPieza} ${conPieza === 1 ? "anuncio tiene" : "anuncios tienen"} su pieza escogida en el plan: súbelas con editar_borrador_anuncios y subir_piezas: true.`] : []),
            ...faltasEnTexto(b, cuenta));
        }
        if (hechos) avisar(c);
        return [`Del plan de ${c.name} de ${m}: ${hechos === 1 ? "1 borrador nuevo" : `${hechos} borradores nuevos`}. No se creó nada en Meta.`, sinPublicos, ...l].filter((x, i) => x !== "" || i > 1).join("\n");
      }),

      buscar_para_anuncios: ({ cliente, que, texto: q = "", pais = "" } = {}) => conMeta(async (lib) => {
        const c = await resolverCliente(cliente);
        if (que === "piezas") {
          const busca = String(q).trim();
          const todas = await lib.mediosDelCliente(acceso, c.id, { busca });
          const sueltas = todas.filter((m) => m.origen === "estudio");
          const enMes = todas.filter((m) => m.origen !== "estudio");
          // Las dos clases caben siempre: sin repartir, las del mes llenaban la lista y las sueltas no salían nunca.
          const deSueltas = Math.max(20, 40 - enMes.length);
          const ms = [...sueltas.slice(0, deSueltas), ...enMes.slice(0, 40 - Math.min(sueltas.length, deSueltas))];
          if (!ms.length) return `${c.name} no tiene piezas${busca ? " con eso" : ""} en su galería ni en sus publicaciones de los últimos meses.`;
          const renglon = (m) => `[${m.clave}] ${m.tipo}${m.postId ? ` · publicación ${m.postId} del ${m.fecha}` : " · galería"}${m.archivoId ? ` · ID ${m.archivoId}` : ""}${m.nombre ? ` · «${m.nombre}»` : ""}`;
          const mas = todas.length > ms.length ? [`Hay más: busca con texto (parte del título, o el ID de la pieza).`] : [];
          return [`Piezas de ${c.name}:`, ...ms.map(renglon), ...mas].join("\n");
        }
        const { cuenta, token } = await deMeta(lib, cliente);
        if (["publicos", "formularios", "local"].includes(que)) {
          const p = await import("./publicosAnuncios.js");
          if (que === "local") {
            const x = await p.localDeLaPagina(env, token, acceso, c.id);
            return x ? `puntos: [{ nombre: "${x.nombre}", lat: ${x.lat}, lng: ${x.lng}, radio: 5 }]${x.direccion ? ` · ${x.direccion}` : ""}. Que la persona confirme que es la puerta del local.` : "La página no tiene la dirección del local: pide a la persona el enlace de Google Maps (va en puntos, mapa).";
          }
          if (que === "formularios") {
            const fs = await p.formulariosDelCliente(env, acceso, { cliente: c, permisos: (await lib.conexionMeta(env, acceso)).permisos });
            return fs.length ? fs.map((x) => `formulario_id: "${x.id}" · «${x.nombre}»`).join("\n") : `La página de ${c.name} no tiene formularios activos. Se crea uno con crear_formulario_anuncios.`;
          }
          const ps = await p.leerPublicos(env, token, acceso, { cliente: c, cuenta });
          return ps.length ? ps.map((x) => `{ id: "${x.id}", nombre: "${x.nombre}" } · ${x.similar ? "similar (va en similares)" : "va en personalizados o excluidos"} · ${tamanoDicho(x)}`).join("\n") : `La cuenta de ${c.name} no tiene públicos. Se crean con crear_publico.`;
        }
        if (que === "whatsapp") {
          const pagina = await acceso.leerUno("cuentas_sociales", { client_id: c.id, red: "facebook" });
          const w = await whatsappsDelCliente(env, token, { cuenta, paginaId: pagina?.externo_id ?? null });
          const guardado = await whatsappGuardado(acceso, c.id);
          const l = [...(guardado ? [`${verWhatsApp(guardado)} · el guardado para sus anuncios (sale puesto)`] : []), ...(w.pagina ? [`${verWhatsApp(w.pagina)} · el conectado a la página`] : []), ...w.usados.map((n) => `${verWhatsApp(n)} · usado en sus anuncios`)];
          return l.length ? `${l.join("\n")}\nQue la persona diga cuál: después de crear la campaña no se puede cambiar.` : `Meta no dice ningún número de WhatsApp de ${c.name}: pídeselo a la persona.`;
        }
        if (["ciudades", "intereses"].includes(que) && String(q).trim().length < 2) throw new ErrorMCP("Di qué buscar en «texto» (dos letras o más).");
        const hallado = que === "ciudades" ? (await lib.buscarCiudades(env, token, q, String(pais).toUpperCase())).map((x) => `{ key: "${x.key}", nombre: "${x.nombre}", pais: "${x.pais}" }${x.region ? ` · ${x.region}` : ""}`)
          : que === "intereses" ? (await lib.buscarIntereses(env, token, q)).map((x) => `{ id: "${x.id}", nombre: "${x.nombre}" }${x.ruta ? ` · ${x.ruta}` : ""}${x.tamano ? ` · hasta ${x.tamano} personas en el mundo` : ""}`)
              : que === "pixeles" ? (await lib.pixelesDeLaCuenta(env, token, cuenta)).map((x) => `pixel_id: "${x.id}" · «${x.nombre}»`) : null;
        if (!hallado) throw new ErrorMCP("«que» es ciudades, intereses, publicos, pixeles, formularios, local, whatsapp o piezas.");
        return hallado.length ? hallado.join("\n") : `Meta no devolvió ${que}${q ? ` para «${q}»` : ""}.`;
      }),

      editar_borrador_anuncios: (e = {}) => conMeta(async (lib) => {
        const c = await resolverCliente(e.cliente);
        const f = e.borrador ? await filaDe(c, e.borrador) : null;
        if (e.borrar === true) {
          if (!f) throw new ErrorMCP("Di qué borrador se borra.");
          await acceso.borrar("anuncios_borradores", { id: f.id, client_id: c.id });
          avisar(c);
          return `Borrado el borrador «${f.nombre}» de ${c.name}. En el Ads Manager no cambió nada.`;
        }
        const cuenta = await cuentaDe(c);
        let b = normalizarBorrador(f ? JSON.parse(f.borrador || "{}") : borradorVacio());
        if (e.copiar_de) {
          if (f) throw new ErrorMCP("copiar_de empieza un borrador nuevo: llámalo sin borrador.");
          const de = await acceso.leerUno("campanas_anuncios", { campana_id: String(e.copiar_de), client_id: c.id });
          if (!de) throw new ErrorMCP(`La campaña ${e.copiar_de} de ${c.name} no se creó desde el calendario: no hay de dónde copiarla.`);
          const hoy = hoyDe(cuenta);
          b = normalizarBorrador(JSON.parse(de.borrador || "{}"));
          b = { ...b, inicio: b.inicio > hoy ? b.inicio : "", fin: b.fin > hoy ? b.fin : "" };
        }
        for (const [k, de] of [["nombre", "nombre"], ["objetivo", "objetivo"], ["destino", "destino"], ["inicio", "inicio"], ["fin", "fin"], ["pixelId", "pixel_id"], ["saludo", "saludo"], ["mensajeChat", "mensaje_chat"]]) {
          if (e[de] !== undefined) b[k] = String(e[de] ?? "");
        }
        if (e.formulario_id !== undefined && String(e.formulario_id) !== String(b.formularioId ?? "")) { b.formularioId = String(e.formulario_id ?? ""); b.formularioNombre = ""; }
        if (e.en_campana === "") b.enCampana = null;
        else if (e.en_campana !== undefined) {
          if (!/^\d{1,30}$/.test(String(e.en_campana))) throw new ErrorMCP("en_campana es el id de la campaña, como lo da ver_anuncios.");
          const { token, cuenta: suya } = await conToken(lib, c);
          const { leerCampanaExistente, enCampanaDe } = await import("./campanaExistente.js");
          const campana = await leerCampanaExistente(env, token, suya, String(e.en_campana));
          // El objetivo es el de la campaña: un conjunto no puede tener otro.
          const b2 = { ...b, objetivo: campana.objective, ...categoriasDeCampana(campana), enCampana: enCampanaDe(campana, suya), nombre: b.nombre || String(campana.name ?? "").slice(0, 200) };
          const problemas = problemasDeCampana(campana, b2);
          if (problemas.length) throw new ErrorMCP(`A «${campana.name}» no se le pueden agregar conjuntos desde aquí: ${problemas.join(" ")}`);
          b = b2;
        }
        if (Array.isArray(e.categorias)) b.categorias = e.categorias;

        // El último: el destino y el objetivo ya son los definitivos.
        b = await conNumero(c, b, await numeroDicho(e.whatsapp));

        // Una subida por archivo y llamada; Meta se toca sólo si hay algo que subir.
        let meta = null;
        const subidos = new Map();
        const subir = async (clave) => {
          meta ??= await conToken(lib, c);
          if (!subidos.has(clave)) subidos.set(clave, await lib.prepararMedio(env, meta.token, { cuenta: meta.cuenta, clientId: c.id, clave, origen: meta.origenMedios }));
          return subidos.get(clave);
        };
        /** Dónde cae un cambio de una lista: el índice que ya existe o el siguiente. */
        const indiceDe = (n, largo, tope, que) => {
          const i = n === undefined || n === null ? largo : Number(n) - 1;
          if (!Number.isInteger(i) || i < 0 || i > largo) throw new ErrorMCP(`El borrador no tiene ${que} ${n}: van del 1 al ${largo} (o ${largo + 1} para añadir uno).`);
          if (i >= tope) throw new ErrorMCP(`Como mucho ${tope} ${que}s por campaña.`);
          return i;
        };
        const conjuntos = [...b.conjuntos];
        for (const x of e.conjuntos ?? []) {
          const i = indiceDe(x.n, conjuntos.length, MAX_CONJUNTOS, "conjunto");
          conjuntos[i] = x.quitar === true ? null : conjuntoCambiado(conjuntos[i] ?? conjuntoVacio(x.tipo ?? "abierto"), x);
        }
        const anuncios = [...b.anuncios];
        let revisados = Array.isArray(b.revisados) ? b.revisados : [];
        for (const x of e.anuncios ?? []) {
          const i = indiceDe(x.n, anuncios.length, MAX_ANUNCIOS, "anuncio");
          if (x.quitar === true) { anuncios[i] = null; revisados = []; continue; }
          anuncios[i] = await anuncioCambiado(c, anuncios[i] ?? anuncioVacio(), x, subir);
          // Un texto nuevo no hereda el visto bueno que una persona le dio al anterior.
          if (["texto", "titulo", "descripcion", "textos", "titulos", "descripciones", "tarjetas", "publicacion_id"].some((k) => x[k] !== undefined)) revisados = revisados.filter((id) => !String(id).endsWith(`:${i}`));
        }
        b = { ...b, conjuntos: conjuntos.filter(Boolean), anuncios: anuncios.filter(Boolean) };
        if (!b.conjuntos.length || !b.anuncios.length) throw new ErrorMCP("Una campaña lleva al menos un conjunto y un anuncio.");

        const sinSubir = [];
        if (e.subir_piezas === true) {
          for (const [i, a] of b.anuncios.entries()) {
            if (a.medio?.clave || a.formato === "carrusel" || a.piezaClave || !a.piezaPostId) continue;
            // Una pieza que no sube no se lleva a las demás por delante: se dice cuál y por qué.
            try { b.anuncios[i] = await anuncioCambiado(c, a, { publicacion_id: a.piezaPostId }, subir); } catch (x) { sinSubir.push(`  · Anuncio ${i + 1}: ${x?.name === "ErrorMeta" || x instanceof lib.ErrorAnuncios ? lib.mensajeAnuncios(x) : x.message}`); }
          }
        }
        // Las de un lote o de la galería, por su clave. De a pocas: cada subida son varias peticiones y el Worker tiene tope.
        const porClave = e.subir_piezas === true ? piezasPorSubir(b) : [];
        for (const p of porClave.slice(0, MAX_SUBIDAS)) {
          try { b = conMedioSubido(b, p, await subir(await claveValida(c, p.clave))); } catch (x) { sinSubir.push(`  · Anuncio ${p.anuncio + 1}: ${x?.name === "ErrorMeta" || x instanceof lib.ErrorAnuncios ? lib.mensajeAnuncios(x) : x.message}`); }
        }
        const quedanPorSubir = Math.max(0, porClave.length - MAX_SUBIDAS);
        b.revisados = [...new Set([...revisados, ...(Array.isArray(e.dar_por_revisado) ? e.dar_por_revisado.map(String) : [])])].slice(0, 20);
        b = await conVideosAlDia(lib, c, b);

        let id = f?.id;
        if (f) {
          const { nombre, texto: json } = lib.datosDeBorrador({ borrador: b });
          // Con su versión: si alguien lo guardó en la pantalla mientras tanto, no se pisa.
          const n = await acceso.actualizar("anuncios_borradores", { id: f.id, client_id: c.id, updated_at: f.updated_at }, { nombre, borrador: json, cambiado_por: quien.nombre, updated_at: ahora() });
          if (!n) throw new ErrorMCP("Otra persona cambió ese borrador mientras tanto: no se guardó nada. Vuelve a leerlo con borradores_de_anuncios y repite.");
        } else id = (await guardarNuevo(lib, c, b, "claude")).id;
        avisar(c);
        const enProceso = b.anuncios.filter((a) => a.medio?.tipo === "video" && !a.medio.listo).length;
        return [
          `${f ? "Guardado" : "Creado"} el [borrador ${id}] de ${c.name}. No se creó nada en el Ads Manager.`,
          ...resumenDelBorrador(b, cuenta?.moneda || "USD"),
          ...(sinSubir.length ? ["No se pudieron subir:", ...sinSubir] : []),
          ...(quedanPorSubir ? [`Quedan ${quedanPorSubir} piezas por subir: vuelve a llamar con subir_piezas: true.`] : []),
          ...(enProceso ? [`Meta está procesando ${enProceso === 1 ? "un video" : `${enProceso} videos`}: tarda uno o dos minutos. revisar_borrador_anuncios dice cuándo está.`] : []),
          ...faltasEnTexto(b, cuenta),
        ].join("\n");
      }),

      revisar_borrador_anuncios: ({ cliente, borrador, probar_en_meta: probar = false } = {}) => conMeta(async (lib) => {
        const c = await resolverCliente(cliente);
        const f = await filaDe(c, borrador);
        const { cuenta } = await lib.clienteYCuenta(acceso, c.id);
        const b = await conVideosAlDia(lib, c, normalizarBorrador(JSON.parse(f.borrador || "{}")));
        let token = null;
        let sinMeta = "";
        try { token = (await conToken(lib, c)).token; } catch (e) { sinMeta = `Sin preguntarle a Meta: ${lib.mensajeAnuncios(e)}`; }
        const { revisarBorrador } = await import("./revisionPrevia.js");
        const r = await revisarBorrador(env, acceso, { cliente: c, cuenta, borrador: b, token });
        let prueba = [];
        // También como texto: una conexión abierta antes de que existiera el campo lo manda así. Sólo valida: no crea ni gasta.
        if (probar === true || probar === "true") {
          if (!token) throw new ErrorMCP(sinMeta);
          const redes = await acceso.leer("cuentas_sociales", { client_id: c.id });
          const pagina = redes.find((x) => x.red === "facebook" && x.externo_id);
          if (!pagina) throw new ErrorMCP(`${c.name} no tiene página de Facebook asignada: sin ella no se puede probar.`);
          const instagram = redes.find((x) => x.red === "instagram" && x.externo_id && !String(x.datos ?? "").includes('"via":"postpeer"'));
          const { probarEnMeta, pruebaEnTexto } = await import("./conjuntoEnMeta.js");
          prueba = pruebaEnTexto(await probarEnMeta(env, token, { cuenta, borrador: b, paginaId: pagina.externo_id, instagramId: instagram?.externo_id ?? null }));
        }
        return [
          `[borrador ${f.id}] de ${c.name}`, ...prueba, ...resumenDelBorrador(b, cuenta.moneda), `Si se lanza: ${resumenDeLanzar(b, cuenta.moneda).texto}`,
          ...(sinMeta ? [sinMeta] : []), ...revisionEnTexto(r),
          r.puedeSubir ? "Se puede crear: enséñale esto a la persona y, con su sí, crear_campana_anuncios (en pausa)." : `Lo rojo no deja crearla. ${COMO_SE_DA_POR_REVISADO}`,
        ].join("\n");
      }),

      agregar_anuncio: ({ cliente, conjunto, reemplaza_a: reemplazaA, anuncio, encender = false, dar_por_revisado: revisados = [], confirmado = false } = {}) => conMeta(async (lib) => {
        if (encender === true && !puedeLanzar) throw sinPermiso("encender anuncios");
        if (!anuncio || typeof anuncio !== "object") throw new ErrorMCP("Falta el anuncio: su pieza (publicacion_id o clave) y su texto.");
        const c = await resolverCliente(cliente);
        const { cuenta, token, origenMedios } = await conToken(lib, c);
        const { agregarAnuncio, revisarAnuncioSuelto } = await import("./anuncioEnConjunto.js");
        const comun = { cliente: c, cuenta, conjuntoId: String(conjunto ?? ""), revisados, puedeLanzar };
        const opciones = { ...comun, reemplazaA: reemplazaA || null, encender: encender === true, usuario: quien };

        // Primero, sin subir ni crear nada: la revisión y lo que se haría. También con el sí, para no subir una pieza en balde.
        const provisional = await anuncioCambiado(c, anuncioVacio(), anuncio, async (clave) => medioDeMentira(clave));
        const { revision } = await revisarAnuncioSuelto(env, token, acceso, { ...comun, anuncio: provisional });
        if (!revision.puedeSubir) throw new ErrorMCP(["No se creó nada.", ...revisionEnTexto(revision), COMO_SE_DA_POR_REVISADO].join("\n"));
        if (confirmado !== true) {
          const aviso = await agregarAnuncio(env, token, acceso, { ...opciones, anuncio: provisional, confirmado: false }).then(() => null, (e) => { if (e?.datos?.confirmar) return e.datos.confirmar; throw e; });
          return [
            "NO SE CREÓ NADA.", aviso?.resumen ?? "", `Texto: ${provisional.texto}`, provisional.titulo ? `Título: ${provisional.titulo}` : "", provisional.enlace ? `Enlace: ${provisional.enlace}` : "",
            ...revisionEnTexto(revision), "", "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con lo mismo y confirmado: true.",
          ].filter((x, i, t) => x !== "" || i === t.length - 2).join("\n");
        }
        const videoId = String(anuncio.video_id ?? "");
        const definitivo = await anuncioCambiado(c, anuncioVacio(), anuncio, async (clave) => (videoId && esVideo(clave)
          ? { tipo: "video", clave, videoId, listo: false }
          : lib.prepararMedio(env, token, { cuenta, clientId: c.id, clave, origen: origenMedios })));
        if (definitivo.medio?.tipo === "video") {
          const v = await lib.estadoVideo(env, token, definitivo.medio.videoId);
          if (v.fallo) throw new ErrorMCP("Meta no pudo procesar ese video. No se creó el anuncio: prueba con otra pieza.");
          if (!v.listo) return `Todavía no se creó el anuncio: Meta está procesando el video (uno o dos minutos). Vuelve a llamar con lo mismo y anuncio.video_id: "${definitivo.medio.videoId}" (así no se sube otra vez).`;
          definitivo.medio = { ...definitivo.medio, listo: true };
        }
        const r = await agregarAnuncio(env, token, acceso, { ...opciones, anuncio: definitivo, confirmado: true });
        avisar(c);
        return `${r.aviso} [anuncio ${r.id}]`;
      }),
    },
  };
}
