// ============================================================
// CORREGIR por MCP lo que se sabe de un cliente (decisión de Juan, 2026-12-30: «corregir datos y reemplazar cosas vía MCP»)
//
//   ficha_del_cliente        Los datos del negocio (contacto, a quién le habla, cómo habla) y lo esencial.
//   kit_de_marca             Los colores, las letras, el logo y dónde se estampa, y las reglas visuales.
//   plantilla_de_diseno      Guardar, corregir o quitar una plantilla del kit (el sistema lo escribe Claude: no gasta IA).
//   corregir_catalogo        Cargar, corregir o quitar productos y servicios. Nada exige precio.
//   corregir_estudio_mercado Escribir o corregir el estudio, siempre en el BORRADOR: se aprueba en la pantalla.
//   recuperar_version        Lo que había antes de cada cambio, y ponerlo de vuelta (worker/lib/versionesMarca.js).
//
// Se llaman igual: sin nada que cambiar, ENSEÑAN lo que hay; con cambios y sin `confirmado`, dicen qué cambiaría
// («antes → después») sin guardar; con `confirmado: true` pasan por el CANDADO (worker/lib/marca/candado.js): quedan
// propuestas, menos el estudio, que ya es un borrador. Un cambio es siempre PARCIAL: lo que no se nombra se queda.
// Los números del negocio (costos, ventas, metas) NO se tocan aquí: tienen su herramienta y los corrige la persona.
// ============================================================

import { kitDe, guardarKit } from "./estudio/kit.js";
import { ErrorEstudio } from "./estudio/trabajos.js";
import { aBase64 } from "./estudio/gemini.js";
import { aplicarIdentidad } from "./marca/logo.js";
import { avisarEstudio } from "./telegram.js";
import { leerMercado, guardarCatalogo, guardarBorrador, ErrorMercado } from "./mercado.js";
import { esencialDe, guardarEsencial } from "./esencial.js";
import { guardarVersionDeNota, listarVersiones, partesDe, recuperar } from "./versionesMarca.js";
import { difundir } from "./vivo.js";
import { ahora } from "./ids.js";
import { salidaDeCliente } from "./clienteFila.js";
import { limpiarEsencial, PASOS_ESENCIAL } from "../../src/lib/esencialMarca.js";
import { limpiarKit } from "../../src/lib/kitMarca.js";
import { ESQUINAS_LOGO } from "../../src/lib/logoEncima.js";
import { normalizarColor, tresColores } from "../../src/lib/colores.js";
import { USOS_PLANTILLA } from "../../src/lib/director.js";
import { limpiarProducto, limpiarCatalogo, limpiarEstudio, limpiarDeProducto, lineaDeProducto, ELEMENTOS_MERCADO, MAX_PRODUCTOS } from "../../src/lib/estudioMercado.js";

export class ErrorFicha extends Error {}

const txt = (v) => String(v ?? "").replace(/\r/g, "").trim();
const fold = (t) => txt(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const corta = (v, n = 160) => { const t = txt(typeof v === "object" && v ? JSON.stringify(v) : v).replace(/\s+/g, " "); return !t ? "(vacío)" : t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const si = (v) => v === true || v === "true";
/** Las conexiones con el esquema de antes mandan los objetos y las listas como texto. */
const dato = (v) => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return v; } };
const objeto = (v, campo) => { const o = dato(v); if (!o || typeof o !== "object" || Array.isArray(o)) throw new ErrorFicha(`«${campo}» tiene que ser un objeto con los campos que cambian.`); return o; };
const lista = (v, campo) => { const o = dato(v); if (!Array.isArray(o)) throw new ErrorFicha(`«${campo}» tiene que ser una lista.`); return o; };
const SIN_PRECIO = "No aplica (no se vende)";

/** Los campos de la ficha: el nombre que ve Claude → [columna, tope]. */
const CAMPOS_FICHA = Object.freeze({
  nombre: ["name", 80], rubro: ["industry", 120], instagram: ["instagram", 80], telefono: ["phone", 60], whatsapp: ["whatsapp", 60],
  sucursales: ["sucursales", 600], direcciones: ["direcciones", 1200], descripcion: ["descripcion", 3000], valores: ["valores", 2000],
  audiencia: ["audiencia", 2000], competencia: ["competencia", 2000], estilo_guion: ["estilo_guion", 2000], estilo_locucion: ["estilo_locucion", 1000],
  hashtags: ["hashtags", 1000], instrucciones_ia: ["ai_instructions", 4000],
});
/** Los de lo esencial: el mismo nombre en minúsculas con guion bajo. */
const CAMPOS_ESENCIAL = Object.fromEntries(PASOS_ESENCIAL.flatMap((p) => p.campos).map(([id, etiqueta, tipo]) => [id.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`), { id, etiqueta, valores: Array.isArray(tipo) ? tipo.map(([k]) => k) : null }]));

const clienteP = { type: "string", description: "El nombre o el id del cliente." };
const confirmadoP = { type: "boolean", description: "true sólo tras el sí de la persona a lo que devolvió la primera llamada." };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const COMO = "Sin cambios, enseña lo que hay. Con cambios y sin confirmado NO guarda: dice antes → después para enseñárselo a la persona. Con confirmado queda PROPUESTO para que lo apruebe quien lleva la agencia. Lo de antes se recupera con recuperar_version.";
const T = (description) => ({ type: "string", ...(description ? { description } : {}) });
const L = (description, items = T()) => ({ type: "array", items, description });

const productoP = {
  type: "object",
  properties: {
    producto: T("Para corregir uno que ya está: su id o su nombre (ver_estudio_mercado). Sin esto, es nuevo."),
    nombre: T(), tipo: { type: "string", enum: ["producto", "servicio"], description: "servicio también para lo que no se vende: un ministerio, una reunión, un programa." },
    precio: T("El precio exacto, como se escribe. Déjalo fuera si no lo sabes: NO lo inventes."), sin_precio: { type: "boolean", description: "true: no lleva precio porque no se vende." },
    precio_privado: { type: "boolean", description: "true: se sabe, pero no se publica." }, oferta: T(), oferta_hasta: T("AAAA-MM-DD"), marca: T("Sólo si es de otra marca que el cliente revende."),
    para_quien: T(), beneficios: T(), detalle: T("Medidas, materiales, qué incluye, horarios."), diferenciador: T(), activo: { type: "boolean" },
    fotos: L("Hasta 4 fotos reales: ids de su galería (ver_estudio)."),
  },
};

export const DEFINICIONES_FICHA = Object.freeze([
  {
    name: "ficha_del_cliente",
    description: `Ver o CORREGIR los datos del negocio de un cliente: contacto, rubro, descripción, a quién le habla, cómo habla, y LO ESENCIAL (qué vende o qué hace, objetivo, tú o usted, lo que nunca se dice). Un teléfono o un Instagram se corrige una vez y queda en los dos sitios. No toca costos, ventas ni metas. ${COMO}`,
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        ficha: { type: "object", description: "Sólo lo que cambia; un texto vacío lo borra.", properties: Object.fromEntries(Object.keys(CAMPOS_FICHA).map((k) => [k, T()])) },
        esencial: { type: "object", description: "Sólo lo que cambia; un texto vacío lo borra.", properties: Object.fromEntries(Object.entries(CAMPOS_ESENCIAL).map(([k, c]) => [k, c.valores ? { type: "string", enum: [...c.valores, ""], description: c.etiqueta } : T(c.etiqueta)])) },
        confirmado: confirmadoP,
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "kit_de_marca",
    description: `Ver o CORREGIR el kit visual de un cliente: los colores (con su papel), las letras, el logo, dónde se estampa y sus reglas visuales. Los estilos por tipo de pieza van con guardar_estilo; las palabras, con lexico_de_marca. ${COMO}`,
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        colores: L("La paleta ENTERA como debe quedar (hasta 8).", { type: "object", properties: { hex: T("#RRGGBB"), nombre: T(), rol: T("principal, secundario, acento, fondo, texto…") }, required: ["hex"] }),
        letras: T("Las tipografías y para qué va cada una. El archivo de una fuente se sube en la pantalla."),
        estilo: T("Cómo se ven sus piezas, en una frase."), luz: T(), evitar: T("Lo que nunca lleva una pieza."),
        reglas: L("Sus reglas visuales, TODAS como deben quedar (hasta 12)."),
        logo: T("El id del logo OFICIAL en su galería (PNG, JPG o WEBP). Súbelo antes con subir_a_galeria si no está."),
        sello: {
          type: "object", description: "El logo puesto encima de las piezas.",
          properties: { modo: { type: "string", enum: ["estampado", "modelo"], description: "estampado: el calendario pone el logo exacto encima. modelo: lo dibuja el motor." }, esquina: { type: "string", enum: Object.keys(ESQUINAS_LOGO) }, tamano: { type: "number", description: "De 0.06 a 0.30 del ancho." }, margen: { type: "number", description: "De 0 a 0.1." } },
        },
        confirmado: confirmadoP,
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "plantilla_de_diseno",
    description: `Ver, guardar, CORREGIR o quitar las plantillas de diseño del kit de un cliente (una pieza que quedó muy bien y se repite con otro contenido). El sistema de diseño lo escribes TÚ mirando la pieza (ver_pieza): no gasta. ${COMO}`,
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, plantilla: T("La que se corrige o se quita: su id o su nombre. Sin esto, es nueva."),
        archivo: T("La imagen de la galería (su id). Obligatoria en una nueva; en una que ya está, la reemplaza."), nombre: T(), uso: { type: "string", enum: [...USOS_PLANTILLA] },
        tipos: L("Los tipos de contenido que la usan siempre.", { type: "string", enum: ["anuncio", "beneficios", "servicios", "educativo", "diferenciador", "maletas", "humano"] }),
        sistema: T("El sistema de diseño en medidas: retícula, zonas, tamaños, colores, letras (hasta 900 caracteres)."),
        quitar: { type: "boolean", description: "true: la saca del kit; la imagen sigue en la galería." }, confirmado: confirmadoP,
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "corregir_catalogo",
    description: `Cargar o CORREGIR el catálogo de un cliente: añadir productos o servicios, corregir uno o quitarlo. Vale también para quien no vende (una iglesia: sus reuniones, ministerios y programas como «servicio», con sin_precio). Sólo lo que la persona o el cliente dijeron: un precio que no se sabe se deja sin poner. ${COMO}`,
    inputSchema: {
      type: "object",
      properties: { cliente: clienteP, productos: L("Los nuevos y los que se corrigen; de cada uno, sólo lo que cambia.", productoP), quitar: L("Ids o nombres de los que salen."), confirmado: confirmadoP },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "corregir_estudio_mercado",
    description: "Escribir o CORREGIR el estudio de mercado de un cliente, lo que investigaste tú o lo que dijo el cliente. Entra SIEMPRE en el BORRADOR (nunca en lo aprobado): se revisa y se aprueba en Marca → Cerebro → Estudio de mercado. Sin cambios, devuelve el borrador (o lo aprobado) en JSON con sus campos. Vale para quien no vende: el «comprador» es a quien quieren llegar. "
      + "Nada inventado: sin testimonio, garantía o precio reales, se dejan vacíos y se apuntan en «faltan». No gasta.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP,
        general: {
          type: "object", description: "Sólo lo que cambia; una lista se manda entera.",
          properties: {
            rubro: T(), resumen: T(), propuestaValor: T(), justificacion: T(), diferenciadores: L("Hasta 6"), tendencias: L("Hasta 6"), oportunidades: L("Hasta 6"), faltan: L("Lo que hay que preguntarle al cliente"), fuentes: L("Enlaces"), cansados: L("De qué está cansada esa gente"),
            competidores: L("", { type: "object", properties: { nombre: T(), queHacen: T(), fuerte: T(), debil: T(), enlace: T() } }),
            perfiles: L("A quién se le habla", { type: "object", properties: { nombre: T(), quien: T(), dolor: T(), aspiracion: T(), trabajo: T(), probo: T("Lo que ya probó") } }),
            problemas: { type: "object", properties: { principal: T(), externos: L(""), internos: L("") } },
            necesidad: { type: "object", properties: { cree: T(), real: T() } }, transformacion: { type: "object", properties: { antes: T(), despues: T() } },
            nivel: { type: "object", description: "El nivel de consciencia que domina", properties: { dominante: T(), porque: T() } },
          },
        },
        productos: L("El estudio de un producto o servicio del catálogo; sólo lo que cambia.", {
          type: "object", required: ["producto"],
          properties: {
            producto: T("Su id o su nombre en el catálogo."),
            elementos: { type: "object", description: "Las 7 maletas. Hacen falta al menos tres para guardarlo.", properties: Object.fromEntries(ELEMENTOS_MERCADO.map((e) => [e.clave, T(e.ayuda)])) },
            objeciones: L("", { type: "object", properties: { objecion: T(), respuesta: T() } }), pruebas: L("Sólo las reales"), faltan: L(""),
            angulos: L("De 3 a 5", { type: "object", properties: { nombre: T(), problemaExterno: T(), dolor: T(), solucion: T(), diferencial: T(), garantia: T("Sólo la real"), objecion: T(), falsaCreencia: T(), ganchos: L(""), publico: { type: "string", enum: ["frio", "tibio"] } } }),
          },
        }),
      },
      required: ["cliente"],
    },
    annotations: escribe,
  },
  {
    name: "recuperar_version",
    description: "Lo que había ANTES de cada cambio hecho por Claude en un cliente (ficha, kit, catálogo, estudio, estilos, notas del cerebro): sin version, la lista; con ella, dice qué volvería; con confirmado, queda propuesto. Recuperar también se puede deshacer.",
    inputSchema: { type: "object", properties: { cliente: clienteP, version: T("El id de la lista."), confirmado: confirmadoP }, required: ["cliente"] },
    annotations: escribe,
  },
]);

const CAMPOS = `Se cambia con «productos» (una lista; de cada uno: ${Object.keys(productoP.properties).join(", ")}) y «quitar».`;

/** La vista previa: «· campo: antes → después». Sin ningún cambio, lo dice (y no se propone nada). */
function previa(cliente, cambios, notas = []) {
  if (!cambios.length) throw new ErrorFicha("No hay nada que cambiar: ya está así.");
  return ["NO SE GUARDÓ NADA TODAVÍA. Esto cambiaría en " + cliente.name + ":", ...cambios.map((c) => `· ${c}`), ...notas, "Enséñaselo a la persona y, sólo con su sí, repite con lo mismo y confirmado: true."].join("\n");
}
const paso = (campo, antes, despues) => (JSON.stringify(antes ?? "") === JSON.stringify(despues ?? "") ? [] : [`${campo}: ${corta(antes)} → ${corta(despues)}`]);
const desconocidos = (o, validos, donde) => {
  const mal = Object.keys(o).filter((k) => !validos.includes(k));
  if (mal.length) throw new ErrorFicha(`${donde}: no existe ${mal.map((x) => `«${x}»`).join(", ")}. Los que hay: ${validos.join(", ")}.`);
};
/** Uno por su id o por su nombre exacto (sin tildes ni mayúsculas); si no, uno solo que lo contenga. */
function buscarUno(items, cual, que) {
  const q = fold(cual);
  const exacto = items.filter((x) => x.id === txt(cual) || fold(x.nombre) === q);
  const hay = exacto.length ? exacto : items.filter((x) => q && fold(x.nombre).includes(q));
  if (hay.length === 1) return hay[0];
  throw new ErrorFicha(hay.length ? `«${cual}» vale para varios: ${hay.map((x) => `${x.nombre} (${x.id})`).join(", ")}. Pasa el id.` : `No encontré ${que} «${cual}». Los que hay: ${items.map((x) => `${x.nombre} (${x.id})`).join(", ") || "ninguno"}.`);
}

/** El producto que queda: lo que había más lo que cambia, con los nombres de la herramienta. Pura salvo las fotos. */
function productoCorregido(base, d, fotos) {
  const pon = (clave, campo) => (d[campo] === undefined ? {} : { [clave]: d[campo] });
  const p = limpiarProducto({
    ...base, ...pon("nombre", "nombre"), ...pon("tipo", "tipo"), ...pon("precio", "precio"), ...pon("oferta", "oferta"), ...pon("ofertaHasta", "oferta_hasta"), ...pon("marca", "marca"),
    ...pon("paraQuien", "para_quien"), ...pon("beneficios", "beneficios"), ...pon("detalle", "detalle"), ...pon("diferenciador", "diferenciador"),
    ...(d.sin_precio === undefined ? {} : { precio: si(d.sin_precio) ? SIN_PRECIO : base?.precio === SIN_PRECIO ? txt(d.precio) : (d.precio ?? base?.precio ?? "") }),
    ...(d.precio_privado === undefined ? {} : { precioPrivado: si(d.precio_privado) }), ...(d.activo === undefined ? {} : { activo: si(d.activo) }), ...(fotos ? { fotos } : {}),
  });
  if (!p) throw new ErrorFicha("Un producto o servicio necesita su nombre.");
  return p;
}

export function crearHerramientasFicha({ env, acceso, resolverCliente, usuario }) {
  const por = { userId: usuario?.id ?? null, nombre: `Claude (${usuario?.nombre ?? ""})` };
  const avisa = async (id) => {
    const c = await acceso.leerUno("clients", { id });
    difundir(env, acceso.ownerId, { tipo: "cliente", cliente: salidaDeCliente(c), por });
    difundir(env, acceso.ownerId, { tipo: "estudio", clientId: id, por });
  };
  const deLaCasa = async (hacer) => {
    try { return await hacer(); } catch (e) {
      if (e instanceof ErrorEstudio || e instanceof ErrorMercado) throw new ErrorFicha(e.message);
      throw e;
    }
  };
  /** Una imagen viva de la galería de ESTE cliente. */
  const imagen = async (c, id) => {
    const f = await acceso.leerUno("estudio_archivos", { id: txt(id), client_id: c.id });
    if (!f || f.borrado_at || f.tipo !== "imagen") throw new ErrorFicha(`La imagen «${id}» no está en la galería de ${c.name}. Los ids salen de ver_estudio.`);
    return f;
  };

  return {
    async ficha_del_cliente({ cliente, ficha, esencial, confirmado } = {}) {
      const c = await resolverCliente(cliente);
      const suyo = esencialDe(c);
      if (ficha === undefined && esencial === undefined) {
        return [`LA FICHA DE ${c.name}`, ...Object.entries(CAMPOS_FICHA).map(([k, [col]]) => `· ${k}: ${corta(c[col], 700)}`),
          "LO ESENCIAL", ...Object.entries(CAMPOS_ESENCIAL).map(([k, { id }]) => `· ${k}: ${corta(suyo[id], 700)}`),
          "Los costos, las ventas y las metas van aparte (numeros_del_negocio): los corrige la persona."].join("\n");
      }
      const f = ficha === undefined ? {} : { ...objeto(ficha, "ficha") };
      const e = esencial === undefined ? {} : { ...objeto(esencial, "esencial") };
      desconocidos(f, Object.keys(CAMPOS_FICHA), "La ficha");
      desconocidos(e, Object.keys(CAMPOS_ESENCIAL), "Lo esencial");
      // El contacto está en los dos sitios: corregir uno corrige el otro (si no se dijo otra cosa).
      for (const k of ["whatsapp", "instagram"]) {
        if (f[k] !== undefined && e[k] === undefined && (suyo[k] || f[k] === "")) e[k] = f[k];
        if (e[k] !== undefined && f[k] === undefined) f[k] = e[k];
      }
      if (f.nombre !== undefined && !txt(f.nombre)) throw new ErrorFicha("El nombre no puede quedar vacío.");
      const columnas = {};
      for (const [k, v] of Object.entries(f)) {
        const [col, tope] = CAMPOS_FICHA[k];
        const t = txt(v);
        if (t.length > tope) throw new ErrorFicha(`«${k}» admite hasta ${tope} caracteres y mandaste ${t.length}.`);
        if (t !== txt(c[col])) columnas[col] = t;
      }
      for (const [k, v] of Object.entries(e)) {
        const { valores } = CAMPOS_ESENCIAL[k];
        if (valores && txt(v) && !valores.includes(txt(v))) throw new ErrorFicha(`«${k}» sólo admite: ${valores.join(", ")}.`);
      }
      const nuevo = limpiarEsencial({ ...suyo, ...Object.fromEntries(Object.entries(e).map(([k, v]) => [CAMPOS_ESENCIAL[k].id, txt(v)])) });
      const cambios = [
        ...Object.entries(CAMPOS_FICHA).flatMap(([k, [col]]) => (col in columnas ? paso(k, c[col], columnas[col]) : [])),
        ...Object.entries(CAMPOS_ESENCIAL).flatMap(([k, { id }]) => paso(`esencial · ${k}`, suyo[id], nuevo[id])),
      ];
      const texto = previa(c, cambios, columnas.name ? ["OJO: cambia el nombre del cliente y, con él, la dirección de sus páginas en el calendario."] : []);
      if (!si(confirmado)) return texto;
      if (Object.keys(columnas).length) await acceso.actualizar("clients", { id: c.id }, { ...columnas, updated_at: ahora() });
      if (JSON.stringify(nuevo) !== JSON.stringify(suyo)) await guardarEsencial(env, acceso, await acceso.leerUno("clients", { id: c.id }), nuevo, { reemplazar: true });
      await avisa(c.id);
      return `Guardado en la ficha de ${c.name}: ${cambios.length} ${cambios.length === 1 ? "cambio" : "cambios"}. Lo de antes, con recuperar_version. Si una nota del cerebro repetía el dato viejo, corrígela con guardar_en_cerebro.`;
    },

    async kit_de_marca({ cliente, colores, letras, estilo, luz, evitar, reglas, logo, sello, confirmado } = {}) {
      const c = await resolverCliente(cliente);
      const kit = kitDe(c);
      const vista = (k) => ({
        colores: k.paleta.map((x) => [x.hex, x.nombre, x.rol].filter(Boolean).join(" ")).join(", "), letras: k.tipografia, estilo: k.estilo, luz: k.luz, evitar: k.evitar,
        reglas: k.reglas.map((r) => (typeof r === "string" ? r : r.texto ?? "")).join(" | "), logo: k.logo, sello: `${k.logoModo}, ${k.logoPosicion.esquina}, tamaño ${k.logoPosicion.tamano}, margen ${k.logoPosicion.margen}`,
      });
      if ([colores, letras, estilo, luz, evitar, reglas, logo, sello].every((x) => x === undefined)) {
        return [`EL KIT DE ${c.name}`, ...Object.entries(vista(kit)).map(([k, v]) => `· ${k}: ${corta(v, 1500)}`), kit.fuente ? `· archivo de la fuente: ${kit.fuente.nombre}` : "· sin archivo de fuente (se sube en Marca → Kit y voz)"].join("\n");
      }
      const cambia = {};
      if (colores !== undefined) {
        const l = lista(colores, "colores").map((x) => ({ ...(typeof x === "string" ? {} : x), hex: normalizarColor(typeof x === "string" ? x : x?.hex) }));
        const mal = l.findIndex((x) => !x.hex);
        if (mal >= 0) throw new ErrorFicha(`El color ${mal + 1} no es un código válido: van como #RRGGBB.`);
        if (l.length > 8) throw new ErrorFicha("La paleta admite hasta 8 colores.");
        cambia.paleta = l;
      }
      for (const [k, v] of Object.entries({ tipografia: letras, estilo, luz, evitar })) if (v !== undefined) cambia[k] = txt(v);
      if (reglas !== undefined) cambia.reglas = lista(reglas, "reglas");
      if (logo !== undefined) cambia.logo = (await imagen(c, logo)).clave;
      if (sello !== undefined) {
        const s = objeto(sello, "sello");
        desconocidos(s, ["modo", "esquina", "tamano", "margen"], "El sello");
        if (s.esquina && !ESQUINAS_LOGO[s.esquina]) throw new ErrorFicha(`La esquina es una de: ${Object.keys(ESQUINAS_LOGO).join(", ")}.`);
        if (s.modo && !["estampado", "modelo"].includes(s.modo)) throw new ErrorFicha("El modo del sello es estampado o modelo.");
        const { modo, ...posicion } = s;
        if (modo) cambia.logoModo = modo;
        cambia.logoPosicion = { ...kit.logoPosicion, ...posicion };
      }
      const nuevo = limpiarKit({ ...kit, ...cambia });
      const [antes, despues] = [vista(kit), vista(nuevo)];
      const cambios = Object.keys(antes).flatMap((k) => paso(k, antes[k], despues[k]));
      const recortado = ["tipografia", "estilo", "luz", "evitar"].filter((k) => cambia[k] && nuevo[k] !== cambia[k].replace(/\s+/g, " "));
      const texto = previa(c, cambios, [
        ...(recortado.length ? [`OJO: ${recortado.join(", ")} se corta porque es muy largo: resúmelo.`] : []),
        ...(cambia.reglas && nuevo.reglas.length < cambia.reglas.length ? [`OJO: de ${cambia.reglas.length} reglas entran ${nuevo.reglas.length}.`] : []),
      ]);
      if (!si(confirmado)) return texto;
      return deLaCasa(async () => {
        await guardarKit(env, acceso, c, { ...kit, ...cambia });
        const notas = [];
        // La ficha lleva los tres colores y una copia pequeña del logo: la misma puerta de «Tu logo y tus colores».
        const tres = cambia.paleta ? tresColores(nuevo.paleta) : null;
        const columnas = Object.fromEntries([["primary_color", tres?.principal], ["secondary_color", tres?.secundario], ["accent_color", tres?.acento]].filter(([, v]) => v));
        if (Object.keys(columnas).length) await acceso.actualizar("clients", { id: c.id }, { ...columnas, updated_at: ahora() });
        let miniatura = null;
        if (cambia.logo) {
          const obj = await env.MEDIA.get(cambia.logo);
          const tipo = obj?.httpMetadata?.contentType ?? "";
          // La copia es el mismo archivo si cabe: reducirlo aquí le quitaría el fondo transparente.
          if (obj && obj.size <= 1_400_000 && /^image\/(png|jpeg|webp)$/.test(tipo)) miniatura = `data:${tipo};base64,${aBase64(await obj.arrayBuffer())}`;
          else notas.push("El logo queda en el kit; la copia pequeña de la ficha se pone en la pantalla, porque el archivo pesa mucho para hacerla aquí.");
        }
        if (miniatura) {
          const r = await aplicarIdentidad(env, acceso, usuario, await acceso.leerUno("clients", { id: c.id }), { miniatura, conservarLogo: true });
          if (r.error) notas.push(r.error);
        }
        await avisa(c.id);
        return [`Guardado en el kit de ${c.name}: ${cambios.length} ${cambios.length === 1 ? "cambio" : "cambios"}. Lo de antes, con recuperar_version.`, ...notas, "El código del manual de antes ya no vale: pide manual_de_pieza otra vez."].join("\n");
      });
    },

    async plantilla_de_diseno({ cliente, plantilla, archivo, nombre, uso, tipos, sistema, quitar, confirmado } = {}) {
      const c = await resolverCliente(cliente);
      const kit = kitDe(c);
      const fila = (p) => `«${p.nombre}» (${p.id}) · ${p.uso}${p.tipos?.length ? ` · para ${p.tipos.join(", ")}` : ""} · imagen ${p.archivoId ?? "?"}\n  ${p.sistema || "(sin sistema escrito)"}`;
      if ([plantilla, archivo, nombre, uso, tipos, sistema, quitar].every((x) => x === undefined)) {
        return kit.plantillas.length ? [`PLANTILLAS DE DISEÑO DE ${c.name}`, ...kit.plantillas.map((p) => `· ${fila(p)}`)].join("\n") : `${c.name} no tiene plantillas de diseño. Se guarda una con el id de una pieza que quedó muy bien (archivo), su nombre, su uso y su sistema.`;
      }
      const suya = plantilla === undefined ? null : buscarUno(kit.plantillas, plantilla, "la plantilla");
      let nuevas;
      let cambios;
      if (si(quitar)) {
        if (!suya) throw new ErrorFicha("¿Cuál se quita? Pasa plantilla.");
        nuevas = kit.plantillas.filter((p) => p.id !== suya.id);
        cambios = [`Se quita la plantilla «${suya.nombre}» (la imagen sigue en la galería)`];
      } else {
        const f = archivo === undefined ? null : await imagen(c, archivo);
        if (!suya && !f) throw new ErrorFicha("Una plantilla nueva necesita la imagen (archivo).");
        if (!suya && (!txt(nombre) || !txt(sistema))) throw new ErrorFicha("Una plantilla nueva necesita nombre y sistema: mira la pieza con ver_pieza y escríbelo en medidas.");
        if (txt(sistema).length > 900) throw new ErrorFicha(`El sistema admite hasta 900 caracteres y mandaste ${txt(sistema).length}.`);
        if (uso !== undefined && !USOS_PLANTILLA.includes(uso)) throw new ErrorFicha(`El uso es uno de: ${USOS_PLANTILLA.join(", ")}.`);
        const p = {
          ...(suya ?? { id: `plantilla-${crypto.randomUUID().slice(0, 8)}`, uso: "post", tipos: [] }),
          ...(f ? { clave: f.clave, archivoId: f.id } : {}), ...(txt(nombre) ? { nombre: txt(nombre) } : {}), ...(uso ? { uso } : {}), ...(tipos === undefined ? {} : { tipos: lista(tipos, "tipos") }), ...(sistema === undefined ? {} : { sistema: txt(sistema) }),
        };
        nuevas = suya ? kit.plantillas.map((x) => (x.id === suya.id ? p : x)) : [...kit.plantillas, p];
        const [a, b] = [suya, limpiarKit({ ...kit, plantillas: nuevas }).plantillas.find((x) => x.id === p.id)];
        if (!b) throw new ErrorFicha("El kit ya tiene todas las plantillas que admite: quita una antes.");
        cambios = suya ? ["nombre", "uso", "tipos", "archivoId", "sistema"].flatMap((k) => paso(`«${suya.nombre}» · ${k === "archivoId" ? "imagen" : k}`, a[k], b[k])) : [`Plantilla nueva ${fila(b).replace(/\n\s*/, ": ")}`];
      }
      const texto = previa(c, cambios);
      if (!si(confirmado)) return texto;
      return deLaCasa(async () => {
        await guardarKit(env, acceso, c, { ...kit, plantillas: nuevas });
        await avisa(c.id);
        return `Listo en el kit de ${c.name}: ${cambios.join("; ")}. Lo de antes, con recuperar_version.`;
      });
    },

    async corregir_catalogo({ cliente, productos, quitar, confirmado } = {}) {
      const c = await resolverCliente(cliente);
      const { catalogo, inventario } = await leerMercado(acceso, c.id);
      if (productos === undefined && quitar === undefined) {
        return catalogo.length ? [`EL CATÁLOGO DE ${c.name}`, ...catalogo.map((p) => `${lineaDeProducto(p, { inventario })}${p.activo === false ? " · NO ACTIVO" : ""} (id ${p.id})`), CAMPOS].join("\n") : `${c.name} no tiene catálogo todavía: lo que mandes en «productos» lo empieza. ${CAMPOS}`;
      }
      let nuevo = [...catalogo];
      const cambios = [];
      for (const q of quitar === undefined ? [] : lista(quitar, "quitar")) {
        const p = buscarUno(nuevo, q, "el producto");
        nuevo = nuevo.filter((x) => x.id !== p.id);
        cambios.push(`Sale del catálogo: ${p.nombre}`);
      }
      for (const d of productos === undefined ? [] : lista(productos, "productos")) {
        if (!d || typeof d !== "object") throw new ErrorFicha("Cada producto es un objeto con su nombre.");
        desconocidos(d, Object.keys(productoP.properties), "Un producto");
        if (d.oferta_hasta && !/^\d{4}-\d{2}-\d{2}$/.test(d.oferta_hasta)) throw new ErrorFicha("«oferta_hasta» va como AAAA-MM-DD.");
        const claves = d.fotos === undefined ? null : await Promise.all(lista(d.fotos, "fotos").slice(0, 4).map(async (id) => (await imagen(c, id)).clave));
        // Sin decir cuál, uno con el MISMO nombre es ése: cargar dos veces la lista no lo duplica.
        const base = d.producto !== undefined ? buscarUno(nuevo, d.producto, "el producto") : nuevo.find((x) => fold(x.nombre) === fold(d.nombre)) ?? null;
        const p = productoCorregido(base, d, claves);
        if (base) {
          const dif = Object.keys(p).flatMap((k) => paso(`${base.nombre} · ${k}`, base[k], p[k]));
          cambios.push(...dif);
          nuevo = nuevo.map((x) => (x.id === base.id ? { ...p, id: base.id } : x));
        } else {
          nuevo.push(p);
          cambios.push(`Nuevo: ${p.nombre} (${p.tipo}) · ${p.precio ? `precio ${p.precio}` : "sin precio puesto"}${p.beneficios ? ` · ${corta(p.beneficios, 80)}` : ""}`);
        }
      }
      if (nuevo.length > MAX_PRODUCTOS) throw new ErrorFicha(`El catálogo admite ${MAX_PRODUCTOS} productos o servicios y quedarían ${nuevo.length}.`);
      const texto = previa(c, cambios);
      if (!si(confirmado)) return texto;
      return deLaCasa(async () => {
        await guardarCatalogo(env, acceso, c, limpiarCatalogo(nuevo), { inventario });
        await avisa(c.id);
        return `Catálogo de ${c.name} al día (${nuevo.length}). Lo de antes, con recuperar_version.`;
      });
    },

    async corregir_estudio_mercado({ cliente, general, productos } = {}) {
      const c = await resolverCliente(cliente);
      const { catalogo, estudio, borrador } = await leerMercado(acceso, c.id);
      const { aprobadoAt: _a, ...base } = borrador ?? estudio ?? { general: null, productos: {} };
      if (general === undefined && productos === undefined) {
        return `${borrador ? "EL BORRADOR (sin aprobar)" : estudio ? "EL ESTUDIO APROBADO (lo que cambies se guarda como borrador)" : "Todavía no hay estudio: lo que mandes empieza el borrador"} de ${c.name}. Catálogo: ${catalogo.map((p) => `${p.nombre} (${p.id})`).join(", ") || "vacío"}.\n${JSON.stringify(base)}`;
      }
      const g = general === undefined ? null : objeto(general, "general");
      if (g) desconocidos(g, Object.keys(DEFINICIONES_FICHA.find((h) => h.name === "corregir_estudio_mercado").inputSchema.properties.general.properties), "El estudio");
      const suyos = { ...(base.productos ?? {}) };
      const tocados = [];
      for (const d of productos === undefined ? [] : lista(productos, "productos")) {
        const p = buscarUno(catalogo, d?.producto, "en el catálogo el producto");
        const { producto: _p, elementos, ...resto } = d;
        const antes = suyos[p.id] ?? {};
        const limpio = limpiarDeProducto({ ...antes, ...resto, elementos: { ...(antes.elementos ?? {}), ...(elementos === undefined ? {} : objeto(elementos, "elementos")) } }, { nombre: p.nombre });
        if (!limpio) throw new ErrorFicha(`El estudio de «${p.nombre}» necesita al menos tres de las siete partes: ${ELEMENTOS_MERCADO.map((e) => e.clave).join(", ")}.`);
        suyos[p.id] = limpio;
        tocados.push(p.nombre);
      }
      const nuevo = limpiarEstudio({ ...base, general: g ? { ...(base.general ?? {}), ...g } : base.general, productos: suyos, hechoAt: base.hechoAt ?? ahora() });
      if (!nuevo || (g && !nuevo.general)) throw new ErrorFicha("Lo general necesita al menos un resumen o un perfil con nombre.");
      return deLaCasa(async () => {
        const quedo = await guardarBorrador(acceso, c, nuevo);
        difundir(env, acceso.ownerId, { tipo: "estudio", clientId: c.id, por });
        const enTelegram = await avisarEstudio(env, acceso, c);
        return [
          `Guardado en el BORRADOR del estudio de ${c.name}${g ? `: lo general (${Object.keys(g).join(", ")})` : ""}${tocados.length ? `${g ? " y" : ":"} ${tocados.join(", ")}` : ""}. NO está aprobado: el calendario sigue usando lo de antes hasta que la persona lo revise y lo apruebe en Marca → Cerebro → Estudio de mercado.`,
          quedo.general ? "" : "Falta lo general (un resumen o un perfil): sin eso no se puede aprobar.",
          enTelegram ? "A quien aprueba le llegó a su Telegram, con los botones para aprobarlo o rechazarlo." : "",
          "El borrador de antes, con recuperar_version.",
        ].filter(Boolean).join("\n");
      });
    },

    async recuperar_version({ cliente, version, confirmado } = {}) {
      const c = await resolverCliente(cliente);
      const todas = await listarVersiones(acceso, c.id, 60);
      if (!version) {
        return todas.length ? [`LO QUE HABÍA ANTES en ${c.name} (el cambio más reciente primero)`, ...todas.slice(0, 30).map((v) => `· ${v.created_at.slice(0, 16).replace("T", " ")} · ${v.herramienta} cambió ${partesDe(v.antes)}${v.por ? ` · ${v.por}` : ""} (version ${v.id})`)].join("\n")
          : `Todavía no hay cambios de Claude que recuperar en ${c.name}.`;
      }
      const v = todas.find((x) => x.id === txt(version));
      if (!v) throw new ErrorFicha("No encontré esa versión en este cliente. Los ids salen de recuperar_version sin nada.");
      const detalle = Object.entries(v.antes).flatMap(([k, x]) => (k === "ficha" || k === "kit" ? Object.entries(x).map(([a, b]) => `${a}: vuelve a ${corta(b)}`)
        : [k === "nota" ? `La nota «${x.titulo}» vuelve a decir: ${corta(x.texto, 300)}` : k === "catalogo" ? `El catálogo vuelve a: ${x.lista.map((p) => p.nombre).join(", ") || "(vacío)"}` : `${k}: vuelve a ${corta(x, 300)}`]));
      const texto = previa(c, detalle, todas[0].id === v.id ? [] : ["OJO: hubo cambios después de éste; sólo vuelve lo que está en la lista de arriba."]);
      if (!si(confirmado)) return texto;
      return deLaCasa(async () => {
        const { previa: nota } = await recuperar(env, acceso, c.id, v);
        // Lo de la ficha y el kit lo apunta `conVersionDeMarca`; una nota, quien sabe cuál es.
        if (nota) await guardarVersionDeNota(acceso, c.id, nota, { herramienta: "recuperar_version", por: por.nombre });
        await avisa(c.id);
        return `Recuperado en ${c.name}: ${partesDe(v.antes)}. Si no era eso, lo que había hace un momento también quedó en la lista.`;
      });
    },
  };
}
