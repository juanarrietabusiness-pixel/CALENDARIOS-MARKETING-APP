// ============================================================
// La capa de acceso a D1
//
// EL PROBLEMA QUE RESUELVE
//
// Supabase tenía dieciséis políticas RLS haciendo de segunda red: aunque
// el código pidiera mal los datos, Postgres no devolvía filas de otro
// dueño. D1 no tiene nada de eso. Una consulta a la que se le olvide el
// `owner_id` NO FALLA: devuelve datos ajenos, en silencio.
//
// Con una sola cuenta de agencia es invisible —es exactamente la forma
// del fallo que 20260915182356_cerrar_brechas_rls.sql ya arregló una vez
// en el banco de contenido, donde tres políticas se llamaban «own» y su
// única condición era el bucket—. Con el hub y varias personas, deja de
// serlo.
//
// LA REGLA
//
// Fuera de este fichero no se llama a `db.prepare(...)`. Nunca. Las
// tablas con dueño sólo se tocan por estas funciones, que reciben el
// `ownerId` al construirse y no ofrecen ninguna forma de omitirlo.
// `tests/despliegue/acceso.test.js` lo vigila.
//
// QUÉ ES HOY `ownerId`
//
// El ESPACIO DE TRABAJO, no quien ha iniciado sesión. Mientras hubo una
// sola cuenta las dos cosas coincidían y el nombre no mentía; con dos
// personas en la misma agencia, sí: los clientes son de la agencia, y
// los ve igual quien los creó que quien entró ayer.
//
// El espacio se identifica por el id del administrador que lo fundó, así
// que **las filas de antes siguen valiendo sin tocar una sola**. Quien
// traduce «este usuario → este espacio» es `worker/lib/sesion.js`: aquí
// no puede hacerse, porque hace falta el espacio para construir esto.
// ============================================================

/**
 * Tablas cuyas filas pertenecen a alguien. Toda consulta sobre ellas
 * lleva `owner_id = ?` añadido por la capa, no por quien la escribe.
 */
export const TABLAS_CON_DUENO = Object.freeze([
  "clients",
  "calendars",
  "chat_messages",
  "client_memories",
  "client_tasks",
  "task_templates",
  "content_bank",
  "quick_tasks",
  "image_templates",
  "image_references",
  "chat_resumenes",
  "chat_conversaciones",
  // El banco de ideas de la agencia: cada idea con su cliente o sin él (general). worker/rutas/bancoIdeas.js.
  "banco_ideas",
  // Las fórmulas UGC de la agencia (la receta de un video, sin su contenido): worker/rutas/formulasUgc.js.
  "formulas_ugc",
  "consumo_ia",
  "integracion_drive",
  "integracion_meta",
  "cuentas_sociales",
  "publicaciones_programadas",
  "metricas_cuenta",
  "metricas_publicacion",
  "metricas_competencia",
  // Inspiración: las cuentas que sigue cada cliente, lo que publican y la memoria de
  // «este enlace es de esta cuenta» (worker/lib/inspiracion.js, worker/lib/competencia.js).
  "inspiracion_cuentas",
  "inspiracion_publicaciones",
  "instagram_enlaces",
  "informes",
  "auditorias",
  "mcp_codigos",
  "mcp_tokens",
  // El trabajo en equipo: la bandeja de avisos de cada persona, el hilo
  // interno de cada publicación y quién cambió qué.
  "avisos",
  "notas_equipo",
  "historial",
  // El cerebro de cada cliente: sus notas y lo que aprende de lo que pasa
  // después de escribir (worker/lib/cerebro/).
  "cerebro_notas",
  "cerebro_senales",
  "cerebro_usos",
  "cerebro_memoria",
  "cerebro_propuestas",
  // Cómo va cada cerebro con GitHub (la última revisión, lo traído, lo que no entró), lo que choca entre lo corregido
  // aquí y lo nuevo de GitHub, y lo que se borró aquí y no debe volver (worker/lib/cerebro/importar.js, sincronizar.js).
  "cerebro_sync",
  "cerebro_conflictos",
  "cerebro_no_traer",
  // El estudio de mercado de cada cliente: catálogo, estudio, borrador y
  // referencias de la competencia (worker/lib/mercado.js).
  "mercado_clientes",
  // El Estudio: lo que se pide (trabajos), lo que sale (archivos) y sus
  // etiquetas (carpetas). Worker/lib/estudio/.
  "estudio_trabajos",
  "estudio_archivos",
  "estudio_carpetas",
  // Los encargos: una cadena de piezas (el lote) que sigue en el servidor con la aplicación cerrada (encargos.js).
  "estudio_encargos",
  // Los videos animados (escenas dibujadas con código): el guion, su locución y su render (src/lib/videoEscenas.js).
  "videos_proyectos",
  // El guion de antes de cada cambio de un video animado, para volver a él (worker/lib/videosProyectos.js).
  "videos_versiones",
  // La bandeja: comentarios y mensajes de Facebook e Instagram, y el
  // interruptor de cada cliente (worker/lib/bandeja.js).
  "bandeja_clientes",
  "bandeja_comentarios",
  "bandeja_hilos",
  "bandeja_mensajes",
  // La Biblioteca de anuncios de Meta: las búsquedas guardadas (worker/rutas/biblioteca.js).
  "biblioteca_filtros",
  // Lo que ya contestó Scrape Creators, para no pagar dos veces la misma búsqueda (worker/lib/scrapeCreators.js).
  "biblioteca_cache",
  // «Lo mejor del momento» (worker/lib/loMejor.js): lo que se sabe de cada pieza (su tipo, una vez), los anuncios de las
  // búsquedas guardadas releídos cada semana, cada crédito de Scrape Creators gastado y el tope semanal del espacio.
  "lo_mejor_piezas",
  "lo_mejor_anuncios",
  "creditos_sc",
  "lo_mejor_ajustes",
  // Las tendencias de TikTok de cada cliente (sus palabras y los videos que más vistas tienen), por Scrape Creators
  // (worker/lib/tendencias.js).
  "tendencias_palabras",
  "tendencias_videos",
  // «Lo mejor» por rubro (worker/lib/rubro.js): los ajustes de cada cliente (apagado de partida) y lo que se encontró
  // de TikTok e Instagram.
  "rubro_ajustes",
  "rubro_piezas",
  // Las plantillas de plan que la agencia cambió o creó (worker/rutas/plantillas.js).
  "plantillas_plan",
  // La biblioteca de sonido de la AGENCIA (música y efectos para todos sus clientes; la de cada cliente vive en
  // estudio_archivos): worker/lib/estudio/sonidos.js.
  "biblioteca_sonidos",
  // Las recetas que la agencia cambió o creó y los pedidos de «Crear con Claude» (worker/rutas/recetas.js).
  "recetas",
  "handoffs",
  // El manual del editor de videos grabados: lo que la agencia cambió de la base de la casa, una fila por versión
  // (worker/lib/manualEditor.js).
  "manual_editor_versiones",
  // Las actas de cada edición de un video grabado y las propuestas de lo que aprende el editor (0083).
  "edicion_actas", "edicion_propuestas",
  // Los conjuntos de columnas y las métricas propias de Anuncios → Campañas (0085, worker/rutas/anuncios.js).
  "anuncios_columnas",
  // Las campañas a medio armar que no están en Meta (0086, «Borrador en el calendario»).
  "anuncios_borradores",
  // El candado de la marca: los cambios de marca que pidió un Claude, a la espera de quien aprueba (0087).
  "marca_propuestas",
  "versiones_marca",
  // De qué espacio (y cliente) es cada perfil de PostPeer: la llave es una para todos (0095).
  "postpeer_perfiles",
  // Anuncios de Meta: cuentas publicitarias, campañas creadas desde la app
  // y quién activó o pausó qué (worker/lib/anuncios.js).
  "cuentas_anuncios",
  "campanas_anuncios",
  "historial_anuncios",
  // Los planes del estratega de campañas (worker/lib/estratega.js); el de alguien que no es cliente, sin cliente.
  "planes_campana",
  // El informe de anuncios del mes y lo que se decide por cliente (worker/lib/informeAnuncios.js).
  "informes_anuncios",
  "anuncios_clientes",
  "anuncios_cuentas",
  // Las ventas de cada semana que apunta el cliente por su enlace (o la agencia): worker/lib/ventas.js.
  "ventas_semana",
  // Lo que contestan los clientes de un cliente en «La voz de tus clientes» (worker/lib/whatsapp.js).
  "voz_cliente",
  // El formulario de onboarding de cada cliente, por su enlace (worker/lib/formulario.js, 0088).
  "formulario_cliente",
  // Las historias automáticas: el interruptor de cada cliente y la historia hecha de cada publicación (worker/lib/historiasAuto.js).
  "historias_auto",
  "historias_auto_piezas",
  // El aviso a la hora de lo que se publica a mano (worker/lib/avisosAMano.js): una fila por publicación «La publico yo».
  "avisos_a_mano",
  // Que nada falle en silencio (worker/lib/salud.js, worker/lib/push.js): lo que ya se avisó una vez (el saldo de un
  // proveedor hoy, la fecha límite de un mes, una tarea del cron que falla) y los dispositivos que reciben los avisos
  // importantes en el teléfono. La salud del cron y de los proveedores es de TODO el servidor: tabla `salud`, abajo.
  "avisos_dados",
  "push_suscripciones",
  // Aprobar por Telegram (worker/lib/telegram.js): el chat de quien aprueba y lo que se le mandó.
  "telegram_vinculos", "telegram_avisos",
  // «Programar lo aprobado» como encargo del servidor (worker/lib/programarServidor.js): lo que falta preparar y programar.
  "programar_lotes",
  // Del equipo. Tienen dueño como las demás: la lista de miembros de un
  // espacio es un dato del espacio, y pedirla sin acotar devolvería la
  // plantilla de otra agencia. Quien resuelve «este usuario, ¿de qué
  // espacio es?» NO es esta capa —no puede: hace falta el espacio para
  // construirla— sino sesion.js, que es quien define al dueño.
  "memberships",
  "invitaciones",
  "responsables",
  "ajustes_espacio",
  // El plan de la plataforma (0090): sus créditos de IA al mes. El espacio sólo lo LEE (configIA.js); lo escribe
  // worker/lib/plataforma.js, para quien lleva la plataforma.
  "plataforma_planes",
  // Las funciones y los motores que la plataforma le apagó (0092). Igual: el espacio sólo la LEE.
  "plataforma_funciones",
  "plataforma_metodo",
  // Lo que ocupa el espacio en R2 (0096, worker/lib/almacen.js).
  "uso_almacen",
]);

/**
 * `approvals` no tiene `owner_id`: pertenece a su calendario, y el
 * calendario tiene dueño. Se acota por ese salto, no por columna, que es
 * lo que hacía su política RLS.
 */
export const TABLAS_POR_CALENDARIO = Object.freeze(["approvals", "comentarios_aprobacion"]);

/**
 * Las tablas cuyas filas son de UN cliente (`client_id`). Con un
 * colaborador —alguien que sólo lleva algunos clientes— la capa añade
 * `client_id in (…)` a todo lo que lee y comprueba el cliente de todo lo
 * que escribe, igual que añade el dueño: aquí, no en cada ruta, que es
 * donde se olvidaría. Una fila sin cliente (una auditoría de un
 * prospecto, una cuenta sin asignar) no la ve un colaborador.
 */
export const TABLAS_CON_CLIENTE = Object.freeze([
  "calendars", "chat_messages", "chat_resumenes", "chat_conversaciones", "banco_ideas", "client_memories", "client_tasks", "content_bank",
  "consumo_ia", "cuentas_sociales", "image_references", "image_templates", "informes", "auditorias",
  "metricas_competencia", "metricas_cuenta", "metricas_publicacion", "publicaciones_programadas",
  "inspiracion_cuentas", "inspiracion_publicaciones",
  "cerebro_notas", "cerebro_senales", "cerebro_usos", "cerebro_memoria", "cerebro_propuestas",
  "cerebro_sync", "cerebro_conflictos", "cerebro_no_traer",
  "mercado_clientes",
  "estudio_trabajos", "estudio_archivos", "estudio_carpetas", "estudio_encargos", "videos_proyectos", "videos_versiones",
  "bandeja_clientes", "bandeja_comentarios", "bandeja_hilos", "bandeja_mensajes",
  "biblioteca_filtros",
  "cuentas_anuncios", "campanas_anuncios", "historial_anuncios",
  "planes_campana", "informes_anuncios", "anuncios_clientes", "anuncios_cuentas", "ventas_semana",
  "historias_auto", "historias_auto_piezas",
  "avisos_a_mano",
  "programar_lotes",
  "handoffs",
  "lo_mejor_anuncios",
  "tendencias_palabras", "tendencias_videos",
  "voz_cliente",
  "formulario_cliente",
  "edicion_actas", "edicion_propuestas",
  "anuncios_borradores",
  "marca_propuestas",
  "telegram_avisos",
  "versiones_marca",
  "postpeer_perfiles",
  "rubro_ajustes", "rubro_piezas",
]);

/** Las que cuelgan de un calendario sin llevar el cliente: se acotan por el calendario. */
export const TABLAS_CON_CALENDARIO = Object.freeze(["approvals", "comentarios_aprobacion", "notas_equipo", "historial"]);

const CON_DUENO = new Set(TABLAS_CON_DUENO);
const CON_CLIENTE = new Set(TABLAS_CON_CLIENTE);
const CON_CALENDARIO = new Set(TABLAS_CON_CALENDARIO);

/** Escribir en un cliente que no es de los tuyos. Es de la petición, no del servidor. */
/**
 * Para un WHERE de la capa: «esta columna es nula» / «no lo es» (`{ borrado_at: NULO }`). Un `null` a secas sigue
 * siendo `= ?`, que no casa con nada: así se escribía antes y hay código que cuenta con eso.
 */
export const NULO = Symbol("nulo");
export const NO_NULO = Symbol("no nulo");

/**
 * Para un WHERE de la capa: comparar en vez de igualar (`{ created_at: menorQue(cursor) }`, `{ tipo: distintoDe("audio") }`).
 * Lo pidió la galería del Estudio: paginar por fecha y no contar los audios en la página. El operador sale de esta lista
 * cerrada, nunca de quien llama.
 */
class Comparacion {
  constructor(op, valor) { this.op = op; this.valor = valor; }
}
export const menorQue = (valor) => new Comparacion("<", valor);
export const mayorOIgual = (valor) => new Comparacion(">=", valor);
export const distintoDe = (valor) => new Comparacion("<>", valor);

export class ErrorAcceso extends Error {
  constructor(mensaje = "No tienes acceso a ese cliente.") {
    super(mensaje);
    this.name = "ErrorAcceso";
    this.status = 403;
  }
}
const POR_CALENDARIO = new Set(TABLAS_POR_CALENDARIO);

/** Sin esto, un nombre de tabla que venga de fuera entra en el SQL. */
function exigirTabla(tabla) {
  if (!CON_DUENO.has(tabla) && !POR_CALENDARIO.has(tabla)) {
    throw new Error(`Tabla no permitida: «${tabla}»`);
  }
  return tabla;
}

function exigirColumnas(cols) {
  for (const c of cols) {
    if (!/^[a-z_][a-z0-9_]*$/.test(c)) throw new Error(`Columna no permitida: «${c}»`);
  }
  return cols;
}

const ahora = () => new Date().toISOString();

/**
 * Construye el acceso para UNA sesión. El `ownerId` —el espacio, ver la
 * cabecera— se fija aquí y ya no vuelve a pasar por parámetro: así no
 * hay ninguna llamada en la que se pueda olvidar.
 */
export function crearAcceso(db, ownerId, { clientes = null } = {}) {
  if (!ownerId || typeof ownerId !== "string") {
    throw new Error("crearAcceso necesita un ownerId: sin él no hay nada que acotar.");
  }
  // null = todos los clientes del espacio; una lista = un colaborador.
  const limitado = Array.isArray(clientes);
  const permitidos = limitado ? clientes.map(String) : [];

  /** La condición de «sólo estos clientes» para una tabla, o null si no aplica. */
  function porCliente(tabla, alias = "") {
    if (!limitado) return null;
    const pre = alias ? `${alias}.` : "";
    const dentro = permitidos.length ? `in (${permitidos.map(() => "?").join(",")})` : null;
    const nada = { sql: "1 = 0", valores: [] };
    if (tabla === "clients") return dentro ? { sql: `${pre}id ${dentro}`, valores: permitidos } : nada;
    if (CON_CLIENTE.has(tabla)) return dentro ? { sql: `${pre}client_id ${dentro}`, valores: permitidos } : nada;
    if (CON_CALENDARIO.has(tabla)) {
      return dentro ? { sql: `${pre}calendar_id in (select id from calendars where client_id ${dentro})`, valores: permitidos } : nada;
    }
    return null;
  }

  /** Lo que se escribe tiene que ser de un cliente permitido. */
  function comprobarCliente(tabla, fila) {
    if (!limitado) return;
    const id = tabla === "clients" ? fila.id : CON_CLIENTE.has(tabla) ? fila.client_id : undefined;
    if (id === undefined) return;
    // consumo_ia sin cliente (el asistente general) no es de nadie en concreto.
    if (id === null && tabla === "consumo_ia") return;
    if (!permitidos.includes(String(id))) throw new ErrorAcceso();
  }

  /**
   * Ninguna fila puede NOMBRAR un archivo de otro espacio: con la ruta escrita en su mes, una empresa lo leía por su
   * propio enlace público. Se mira en las tablas cuyo contenido se sirve o se publica; sólo consulta si aparece la
   * carpeta de otro cliente (lo normal es que no). Que el CLIENTE de la fila sea del espacio lo vigila la base (0096).
   */
  async function comprobarMedios(tabla, campos, clienteId = null) {
    if (tabla !== "calendars" && tabla !== "clients") return;
    const propio = tabla === "clients" ? campos.id ?? clienteId : campos.client_id ?? clienteId;
    const ids = new Set();
    for (const v of Object.values(campos)) {
      if (typeof v !== "string" || !v.includes("clientes/")) continue;
      for (const m of v.matchAll(/clientes\/([\w-]{1,80})\//g)) if (m[1] !== propio) ids.add(m[1]);
    }
    if (!ids.size) return;
    const lista = [...ids].slice(0, 80);
    const ajeno = await db
      .prepare(`select 1 as si from clients where owner_id <> ? and id in (${lista.map(() => "?").join(",")}) limit 1`)
      .bind(ownerId, ...lista)
      .first();
    if (ajeno?.si) throw new ErrorAcceso("Ese archivo no es de tu espacio.");
  }

  /** Lo que se añade al `on conflict … where` para no pisar la fila de otro cliente con el mismo id. */
  function guardaUpsert(tabla) {
    const r = porCliente(tabla, tabla);
    return r ? { sql: ` and ${r.sql}`, valores: r.valores } : { sql: "", valores: [] };
  }

  /** Añade el dueño a un WHERE que puede traer más condiciones (`NULO` / `NO_NULO`: «is null» / «is not null»). */
  function acotar(tabla, where = {}) {
    exigirTabla(tabla);
    const cols = exigirColumnas(Object.keys(where));
    const condicion = (c) => (where[c] === NULO ? `${c} is null` : where[c] === NO_NULO ? `${c} is not null`
      : where[c] instanceof Comparacion ? `${c} ${where[c].op} ?` : `${c} = ?`);
    const valores = cols.filter((c) => where[c] !== NULO && where[c] !== NO_NULO)
      .map((c) => (where[c] instanceof Comparacion ? where[c].valor : where[c]));
    const cliente = porCliente(tabla);
    const extra = cliente ? { sql: [cliente.sql], valores: cliente.valores } : { sql: [], valores: [] };

    if (CON_DUENO.has(tabla)) {
      return {
        sql: [...cols.map(condicion), "owner_id = ?", ...extra.sql].join(" and "),
        valores: [...valores, ownerId, ...extra.valores],
      };
    }
    // approvals: el dueño está un salto más allá.
    return {
      sql: [
        ...cols.map(condicion),
        "calendar_id in (select id from calendars where owner_id = ?)",
        ...extra.sql,
      ].join(" and "),
      valores: [...valores, ownerId, ...extra.valores],
    };
  }

  return {
    ownerId,
    /** null = todos; una lista = los clientes de un colaborador. */
    clientes: limitado ? [...permitidos] : null,

    async leer(tabla, where = {}, orden = "created_at asc", limite = null) {
      const { sql, valores } = acotar(tabla, where);
      const tope = Number.isInteger(limite) && limite > 0 ? ` limit ${limite}` : "";
      const { results } = await db
        .prepare(`select * from ${tabla} where ${sql} order by ${orden}${tope}`)
        .bind(...valores)
        .all();
      return results ?? [];
    },

    /**
     * Sólo algunas columnas, acotado igual que `leer`. Para lo que no necesita
     * el texto entero de cada fila: la lista de notas del cerebro, sus rutas,
     * sus versiones. `select *` de 400 notas de 200 000 caracteres no cabe
     * en una petición.
     */
    async leerColumnas(tabla, columnas, where = {}, orden = "created_at asc", limite = 0) {
      const cols = exigirColumnas(columnas);
      if (!cols.length) throw new Error("leerColumnas sin columnas");
      const { sql, valores } = acotar(tabla, where);
      const tope = Number.isInteger(limite) && limite > 0 ? ` limit ${limite}` : "";
      const { results } = await db
        .prepare(`select ${cols.join(", ")} from ${tabla} where ${sql} order by ${orden}${tope}`)
        .bind(...valores)
        .all();
      return results ?? [];
    },

    /**
     * Las filas cuya `columna` es una de `valores`, acotadas igual que `leer`. D1 admite 100 parámetros por sentencia, así
     * que van en trozos de 50 ids: una sentencia por trozo, no una por valor. Sólo las columnas que se piden.
     */
    async leerVarios(tabla, columnas, columna, valores, where = {}) {
      const cols = exigirColumnas(columnas);
      if (!cols.length) throw new Error("leerVarios sin columnas");
      exigirColumnas([columna]);
      const lista = [...new Set(valores.map(String))];
      const salida = [];
      for (let i = 0; i < lista.length; i += 50) {
        const trozo = lista.slice(i, i + 50);
        const { sql, valores: v } = acotar(tabla, where);
        const { results } = await db
          .prepare(`select ${cols.join(", ")} from ${tabla} where ${sql} and ${columna} in (${trozo.map(() => "?").join(",")})`)
          .bind(...v, ...trozo)
          .all();
        salida.push(...(results ?? []));
      }
      return salida;
    },

    /** La primera fila cuya `columna` (texto) contiene ese trozo tal cual, acotada como `leer`: el mes de una publicación por su id, sin traer los demás. */
    async leerQueContenga(tabla, columna, trozo, orden = "created_at desc") {
      exigirColumnas([columna]);
      const { sql, valores } = acotar(tabla, {});
      return db.prepare(`select * from ${tabla} where ${sql} and instr(${columna}, ?) > 0 order by ${orden} limit 1`).bind(...valores, String(trozo)).first();
    },

    async leerUno(tabla, where = {}) {
      const { sql, valores } = acotar(tabla, where);
      return db.prepare(`select * from ${tabla} where ${sql} limit 1`).bind(...valores).first();
    },

    /**
     * El `owner_id` lo pone la capa y PISA lo que traiga `datos`: si el
     * cuerpo de una petición pudiera fijarlo, cualquiera escribiría en
     * nombre de otro.
     */
    async insertar(tabla, datos) {
      exigirTabla(tabla);
      const fila = CON_DUENO.has(tabla) ? { ...datos, owner_id: ownerId } : { ...datos };
      comprobarCliente(tabla, fila);
      await comprobarMedios(tabla, fila);
      const cols = exigirColumnas(Object.keys(fila));
      await db
        .prepare(`insert into ${tabla} (${cols.join(",")}) values (${cols.map(() => "?").join(",")})`)
        .bind(...cols.map((c) => fila[c]))
        .run();
      return fila;
    },

    /** Reemplaza la fila entera; mantiene `updated_at` al día. */
    async guardar(tabla, datos) {
      exigirTabla(tabla);
      const fila = CON_DUENO.has(tabla) ? { ...datos, owner_id: ownerId } : { ...datos };
      comprobarCliente(tabla, fila);
      await comprobarMedios(tabla, fila);
      if ("updated_at" in fila) fila.updated_at = ahora();
      const cols = exigirColumnas(Object.keys(fila));
      const sinId = cols.filter((c) => c !== "id");
      const guarda = guardaUpsert(tabla);
      await db
        .prepare(
          `insert into ${tabla} (${cols.join(",")}) values (${cols.map(() => "?").join(",")}) ` +
            `on conflict (id) do update set ${sinId.map((c) => `${c} = excluded.${c}`).join(", ")} ` +
            `where ${tabla}.owner_id = ?${guarda.sql}`,
        )
        .bind(...cols.map((c) => fila[c]), ownerId, ...guarda.valores)
        .run();
      return fila;
    },

    /**
     * Varios `actualizar` de la misma tabla en UN lote de D1 (`lista`: [{ where, cambios }]): la sincronización del
     * cerebro pone al día la versión de muchas notas a la vez y el cron cuenta las consultas por invocación. Como
     * `actualizar`, no toca `updated_at` si no viene en `cambios`. → cuántas filas cambiaron en total.
     */
    async actualizarVarios(tabla, lista) {
      if (!lista.length) return 0;
      const sentencias = lista.map(({ where, cambios }) => {
        const { sql, valores } = acotar(tabla, where);
        const cols = exigirColumnas(Object.keys(cambios ?? {}));
        if (!cols.length) throw new Error("actualizarVarios sin cambios");
        return db
          .prepare(`update ${tabla} set ${cols.map((c) => `${c} = ?`).join(", ")} where ${sql}`)
          .bind(...cols.map((c) => cambios[c]), ...valores);
      });
      const resultados = db.batch ? await db.batch(sentencias) : await Promise.all(sentencias.map((x) => x.run()));
      return resultados.reduce((s, r) => s + Number(r?.meta?.changes ?? 0), 0);
    },

    async actualizar(tabla, where, cambios) {
      const { sql, valores } = acotar(tabla, where);
      const campos = { ...cambios };
      const cols = exigirColumnas(Object.keys(campos));
      if (!cols.length) throw new Error("actualizar sin cambios");
      await comprobarMedios(tabla, campos, where?.client_id ?? (tabla === "clients" ? where?.id : null));
      const { meta } = await db
        .prepare(`update ${tabla} set ${cols.map((c) => `${c} = ?`).join(", ")} where ${sql}`)
        .bind(...cols.map((c) => campos[c]), ...valores)
        .run();
      return meta?.changes ?? 0;
    },

    /** La suma de una columna, acotada igual que `leer`. 0 si no hay filas. */
    async sumar(tabla, columna, where = {}) {
      exigirColumnas([columna]);
      const { sql, valores } = acotar(tabla, where);
      const fila = await db
        .prepare(`select coalesce(sum(${columna}), 0) as total from ${tabla} where ${sql}`)
        .bind(...valores)
        .first();
      return Number(fila?.total ?? 0);
    },

    /**
     * Varias filas de una vez (`guardar` de cada una), en UN lote de D1:
     * la foto diaria de métricas escribe decenas, y el plan gratuito
     * cuenta las consultas por invocación.
     */
    async guardarVarios(tabla, filas) {
      exigirTabla(tabla);
      if (!filas.length) return 0;
      const guarda = guardaUpsert(tabla);
      const sentencias = filas.map((datos) => {
        const fila = CON_DUENO.has(tabla) ? { ...datos, owner_id: ownerId } : { ...datos };
        comprobarCliente(tabla, fila);
        if ("updated_at" in fila) fila.updated_at = ahora();
        const cols = exigirColumnas(Object.keys(fila));
        const sinId = cols.filter((c) => c !== "id");
        return db
          .prepare(
            `insert into ${tabla} (${cols.join(",")}) values (${cols.map(() => "?").join(",")}) ` +
              `on conflict (id) do update set ${sinId.map((c) => `${c} = excluded.${c}`).join(", ")} ` +
              `where ${tabla}.owner_id = ?${guarda.sql}`,
          )
          .bind(...cols.map((c) => fila[c]), ownerId, ...guarda.valores);
      });
      if (db.batch) await db.batch(sentencias);
      else for (const s of sentencias) await s.run();
      return filas.length;
    },

    /**
     * Mueve una publicación de un calendario (mes) a otro, TODO O NADA.
     *
     * Con ella viajan las siete tablas que la señalan por «calendario +
     * publicación»: la respuesta del cliente, su conversación, la cola,
     * sus tareas, el hilo interno, el historial y su video animado. Si
     * sólo se moviera el JSON, esas siete se quedarían apuntando al mes viejo.
     *
     * D1 ejecuta el lote en una transacción, pero una sentencia que no
     * toca ninguna fila no la aborta. Así que cada paso se CONDICIONA al
     * anterior con una marca (`marca`, el `updated_at` nuevo):
     *   1. el origen se escribe sólo si ni él ni el destino cambiaron
     *      desde que se leyeron;
     *   2. el destino, sólo si el origen ya lleva la marca;
     *   3. las siete tablas, sólo si el destino ya la lleva.
     * Si alguien guardó cualquiera de los dos meses entre la lectura y el
     * lote, no se escribe nada y devuelve false.
     */
    async trasladarPublicacion({ origen, destino, postId, diasOrigen, diasDestino, marca }) {
      if (!origen?.id || !destino?.id || origen.id === destino.id) throw new Error("trasladar: origen y destino distintos");
      const sentencias = [
        db.prepare(
          "update calendars set days = ?, updated_at = ? where id = ? and owner_id = ? and updated_at = ? " +
            "and (select updated_at from calendars where id = ? and owner_id = ?) = ?",
        ).bind(JSON.stringify(diasOrigen), marca, origen.id, ownerId, origen.updated_at, destino.id, ownerId, destino.updated_at),
        db.prepare(
          "update calendars set days = ?, updated_at = ? where id = ? and owner_id = ? and updated_at = ? " +
            "and (select updated_at from calendars where id = ? and owner_id = ?) = ?",
        ).bind(JSON.stringify(diasDestino), marca, destino.id, ownerId, destino.updated_at, origen.id, ownerId, marca),
      ];
      const hecho = "(select updated_at from calendars where id = ? and owner_id = ?) = ?";
      for (const tabla of ["approvals", "comentarios_aprobacion", "publicaciones_programadas", "client_tasks", "notas_equipo", "historial", "videos_proyectos"]) {
        const dueno = CON_DUENO.has(tabla) ? " and owner_id = ?" : "";
        sentencias.push(
          db.prepare(`update ${tabla} set calendar_id = ? where calendar_id = ? and post_id = ?${dueno} and ${hecho}`)
            .bind(destino.id, origen.id, postId, ...(dueno ? [ownerId] : []), destino.id, ownerId, marca),
        );
      }
      const resultados = db.batch ? await db.batch(sentencias) : await Promise.all(sentencias.map((x) => x.run()));
      return Number(resultados[0]?.meta?.changes ?? 0) === 1 && Number(resultados[1]?.meta?.changes ?? 0) === 1;
    },

    /**
     * Inserta la fila si no estaba (por su clave primaria) → true si la insertó. Es la condición de un aviso que se da
     * UNA vez (`avisos_dados`): si ya estaba, quien llama no avisa otra vez. El dueño lo pone la capa, como en `insertar`.
     */
    async insertarSiNoEsta(tabla, datos) {
      exigirTabla(tabla);
      const fila = CON_DUENO.has(tabla) ? { ...datos, owner_id: ownerId } : { ...datos };
      comprobarCliente(tabla, fila);
      await comprobarMedios(tabla, fila);
      const cols = exigirColumnas(Object.keys(fila));
      const { meta } = await db
        .prepare(`insert into ${tabla} (${cols.join(",")}) values (${cols.map(() => "?").join(",")}) on conflict do nothing`)
        .bind(...cols.map((c) => fila[c]))
        .run();
      return Number(meta?.changes ?? 0) > 0;
    },

    async borrar(tabla, where) {
      const { sql, valores } = acotar(tabla, where);
      const { meta } = await db.prepare(`delete from ${tabla} where ${sql}`).bind(...valores).run();
      return meta?.changes ?? 0;
    },

    /**
     * Borra varias filas por su id, acotadas igual que `borrar`. D1 admite
     * 100 parámetros por sentencia, así que van en trozos de 50: una
     * sentencia por trozo, no una por fila.
     */
    async borrarVarios(tabla, ids) {
      const lista = [...new Set(ids.map(String))];
      let borradas = 0;
      for (let i = 0; i < lista.length; i += 50) {
        const trozo = lista.slice(i, i + 50);
        const { sql, valores } = acotar(tabla, {});
        const { meta } = await db
          .prepare(`delete from ${tabla} where ${sql} and id in (${trozo.map(() => "?").join(",")})`)
          .bind(...valores, ...trozo)
          .run();
        borradas += meta?.changes ?? 0;
      }
      return borradas;
    },
  };
}

/**
 * Lo de una empresa SUSPENDIDA no corre (0096): el cron recorre todos los espacios y ésta es la condición que la salta.
 * `dueno`: la columna del dueño en esa consulta.
 */
const ACTIVO = (dueno = "owner_id") => `${dueno} not in (select pl.owner_id from plataforma_planes pl where pl.estado <> 'activa')`;

/**
 * La cola de publicación, de TODOS los espacios: lo que ya toca publicar
 * o volver a mirar. Es la única lectura sin dueño fuera de la sesión y
 * el enlace público, y por eso vive aquí: devuelve sólo id y dueño, y
 * cada fila se procesa después con `crearAcceso(db, owner_id)`, que
 * vuelve a acotar todo lo demás.
 */
export async function colaPendiente(db, ahoraISO, limite = 3) {
  const { results } = await db
    .prepare(
      `select id, owner_id from publicaciones_programadas
        where estado in ('programada','procesando')
          and programada_para <= ?
          and (siguiente_intento is null or siguiente_intento <= ?)
          and ${ACTIVO()}
        order by programada_para asc
        limit ?`,
    )
    .bind(ahoraISO, ahoraISO, limite)
    .all();
  return results ?? [];
}

/**
 * La cola de publicación de UN espacio, para la bomba (su Durable Object): lo que ya toca, y cuándo toca lo siguiente
 * (`cuando`: lo más temprano entre la hora de salir y el siguiente intento de lo que está saliendo). Con el cron sólo,
 * cada paso de un reel o un carrusel (esperar a que Meta lo procese) esperaba al minuto siguiente.
 */
export async function colaDelEspacio(db, ownerId, ahoraISO, limite = 2) {
  const [ya, proxima] = await Promise.all([
    db.prepare(
      `select id, owner_id from publicaciones_programadas
        where owner_id = ? and estado in ('programada','procesando')
          and programada_para <= ?
          and (siguiente_intento is null or siguiente_intento <= ?)
          and ${ACTIVO()}
        order by programada_para asc
        limit ?`,
    ).bind(ownerId, ahoraISO, ahoraISO, limite).all(),
    db.prepare(
      `select min(max(programada_para, coalesce(siguiente_intento, programada_para))) as cuando
         from publicaciones_programadas
        where owner_id = ? and estado in ('programada','procesando')`,
    ).bind(ownerId).first(),
  ]);
  return { ya: ya.results ?? [], cuando: proxima?.cuando ?? null };
}

/**
 * Las cuentas asignadas a un cliente que aún no tienen su foto de
 * métricas de `fecha`, de todos los espacios. Igual que `colaPendiente`:
 * sólo ids y dueño, y lo demás se lee después con `crearAcceso`.
 * TikTok no entra: se publica por PostPeer, sin token propio con el que
 * leer sus cifras.
 */
export async function cuentasSinFoto(db, fecha, limite = 1) {
  const { results } = await db
    .prepare(
      `select c.id, c.owner_id from cuentas_sociales c
        where c.client_id is not null and c.red in ('instagram','facebook','youtube') and ${ACTIVO('c.owner_id')}
          and not exists (select 1 from metricas_cuenta m where m.cuenta_id = c.id and m.fecha = ?)
        order by c.updated_at asc
        limit ?`,
    )
    .bind(fecha, limite)
    .all();
  return results ?? [];
}

/**
 * Los clientes con cuentas asignadas que aún no tienen informe de `mes`,
 * de todos los espacios: para el informe automático del día 1.
 */
export async function clientesSinInforme(db, mes, limite = 1) {
  const { results } = await db
    .prepare(
      `select distinct c.client_id, c.owner_id from cuentas_sociales c
        where c.client_id is not null and ${ACTIVO('c.owner_id')}
          and not exists (select 1 from informes i where i.client_id = c.client_id and i.mes = ?)
        limit ?`,
    )
    .bind(mes, limite)
    .all();
  return results ?? [];
}

/**
 * Los clientes que piden el informe de anuncios automático (`anuncios_clientes.informe_automatico`), con su cuenta
 * publicitaria asignada y sin informe de ese mes (uno por cuenta: 0111). Como `clientesSinInforme`: de TODOS los espacios, sólo ids y dueño;
 * cada uno se genera después con `crearAcceso(db, owner_id)`.
 */
export async function clientesSinInformeAnuncios(db, mes, limite = 1) {
  const { results } = await db
    .prepare(
      `select a.client_id, a.owner_id, c.externo_id as cuenta from anuncios_clientes a
        join cuentas_anuncios c on c.client_id = a.client_id and c.owner_id = a.owner_id
        where a.informe_automatico = 1 and ${ACTIVO('a.owner_id')}
          and not exists (select 1 from informes_anuncios i where i.client_id = a.client_id and i.mes = ? and i.cuenta_id = c.clave)
        limit ?`,
    )
    .bind(mes, limite)
    .all();
  return results ?? [];
}

/**
 * Los clientes con historias automáticas encendidas a los que les falta poner
 * en la cola la de `hasta` (mañana en Panamá) o antes, de TODOS los espacios.
 * Ids, dueño, hora y último día (como `colaPendiente`, sin leer nada más): quien
 * decide si ya le toca es el cron, sin otra consulta por cliente.
 */
export async function clientesConHistoriasPendientes(db, hasta, limite = 50) {
  const { results } = await db
    .prepare(
      `select client_id, owner_id, hora, ultima_fecha,
              (select z.zona_horaria from ajustes_espacio z where z.id = historias_auto.owner_id) as zona from historias_auto
        where activa = 1 and ${ACTIVO()} and (ultima_fecha is null or ultima_fecha < ?)
        order by coalesce(ultima_fecha, '') asc
        limit ?`,
    )
    .bind(hasta, limite)
    .all();
  return results ?? [];
}

/**
 * Las historias automáticas por REVISAR (worker/lib/historiasAuto.js, `revisarVigencias`), de TODOS los espacios: un
 * cliente con las historias encendidas y alguna pieza «sin revisar» que la IA no intentó en las últimas horas
 * (`antes`). Dueño y cliente; lo demás se lee con la capa de ese espacio. UNA consulta.
 */
export async function historiasPorRevisar(db, antes, limite = 1) {
  const { results } = await db
    .prepare(
      `select p.client_id, p.owner_id from historias_auto_piezas p
         join historias_auto h on h.client_id = p.client_id and h.owner_id = p.owner_id
        where h.activa = 1 and ${ACTIVO('p.owner_id')} and p.vigencia = 'sin_revisar' and p.excluida = 0
          and (p.revision_intento_at is null or p.revision_intento_at < ?)
        group by p.client_id, p.owner_id
        limit ?`,
    )
    .bind(antes, limite)
    .all();
  return results ?? [];
}

/**
 * Los avisos «a mano» que tocan (worker/lib/avisosAMano.js), de TODOS los espacios: los que aún no avisaron de la hora y
 * cuyo momento llega antes de `hasta` (ahora + 10 min). Ids, dueño y momentos, como `colaPendiente`: lo demás (la
 * publicación, el cliente) se lee después con la capa de ese espacio, y sólo si de verdad hay que avisar. Es UNA consulta
 * por el índice (hora_at, para): sin nada que avisar, es lo único que cuesta en la vuelta del cron.
 */
export async function avisosAManoPendientes(db, hasta, limite = 5) {
  const { results } = await db
    .prepare(
      `select id, owner_id, client_id, calendar_id, post_id, para, previo_at, hora_at from avisos_a_mano
        where hora_at is null and para <= ?
        order by para asc
        limit ?`,
    )
    .bind(hasta, limite)
    .all();
  return results ?? [];
}

/**
 * Lo vivo del Estudio de UN espacio, para la bomba de su Durable Object (worker/lib/estudio/bomba.js): los
 * trabajos en marcha y los encargos sin terminar. Sólo ids, tiempos y el permiso; cada uno se avanza después con
 * `crearAcceso`. El espacio va en la consulta: no es una lectura de todos.
 */
export async function estudioVivoDe(db, ownerId, limite = 12) {
  const [trabajos, encargos] = await Promise.all([
    db.prepare(
      `select id, remoto, n, bloqueado_hasta, updated_at from estudio_trabajos
        where owner_id = ? and estado in ('en_cola','en_marcha')
        order by updated_at asc limit ?`,
    ).bind(ownerId, limite).all(),
    db.prepare(
      `select id, bloqueado_hasta, updated_at from estudio_encargos
        where owner_id = ? and estado = 'en_marcha'
        order by updated_at asc limit ?`,
    ).bind(ownerId, limite).all(),
  ]);
  return { trabajos: trabajos.results ?? [], encargos: encargos.results ?? [] };
}

/** Los encargos sin terminar de TODOS los espacios que nadie avanza (para el cron de respaldo). */
export async function encargosPendientes(db, ahoraISO, antesDe, limite = 1) {
  const { results } = await db
    .prepare(
      `select id, owner_id from estudio_encargos
        where estado = 'en_marcha' and updated_at <= ? and bloqueado_hasta <= ?
        order by updated_at asc limit ?`,
    )
    .bind(antesDe, ahoraISO, limite)
    .all();
  return results ?? [];
}

/**
 * Los lotes de «Programar lo aprobado» sin terminar de TODOS los espacios que nadie avanza (el respaldo del cron, por si
 * la bomba del espacio se durmió). Sólo ids y dueño, como `encargosPendientes`.
 */
export async function lotesProgramarPendientes(db, ahoraISO, antesDe, limite = 1) {
  const { results } = await db
    .prepare(
      `select id, owner_id from programar_lotes
        where estado = 'en_marcha' and updated_at <= ? and bloqueado_hasta <= ?
        order by updated_at asc limit ?`,
    )
    .bind(antesDe, ahoraISO, limite)
    .all();
  return results ?? [];
}

/**
 * Los trabajos del Estudio que alguien tiene que seguir avanzando, de
 * TODOS los espacios: los que nadie está mirando (cerró la pestaña). Igual
 * que `colaPendiente`: sólo ids y dueño; cada uno se avanza después con
 * `crearAcceso(db, owner_id)`. `antesDe` deja pasar a quien sí lo está
 * mirando: el navegador avanza cada pocos segundos y el cron no debe
 * pisarle el paso.
 */
export async function estudioPendiente(db, ahoraISO, antesDe, limite = 1) {
  const { results } = await db
    .prepare(
      `select id, owner_id, client_id from estudio_trabajos
        where estado in ('en_cola','en_marcha') and updated_at <= ? and bloqueado_hasta <= ?
        order by updated_at asc
        limit ?`,
    )
    .bind(antesDe, ahoraISO, limite)
    .all();
  return results ?? [];
}

/**
 * Los clientes con cuentas de inspiración (`clients.competidores`) que no se han leído desde `antesDe`, de TODOS los
 * espacios: para que el cron ponga al día su feed, uno por vuelta. Igual que `colaPendiente`: sólo ids y dueño; lo
 * demás se lee después con `crearAcceso(db, owner_id)`. Un cliente cuenta como leído si ALGUNA de sus cuentas se leyó
 * después de `antesDe`: se leen todas a la vez, y una que falló también lleva su fecha.
 */
export async function clientesConInspiracionVieja(db, antesDe, limite = 1) {
  const { results } = await db
    .prepare(
      `select c.id, c.owner_id from clients c
        where ${ACTIVO('c.owner_id')} and c.competidores is not null and c.competidores not in ('', '[]')
          and not exists (select 1 from inspiracion_cuentas i where i.client_id = c.id and i.actualizada_at > ?)
        order by (select max(i.actualizada_at) from inspiracion_cuentas i where i.client_id = c.id) asc
        limit ?`,
    )
    .bind(antesDe, limite)
    .all();
  return results ?? [];
}

/**
 * Las cuentas de Meta con cliente que casan con los ids que trae un aviso
 * del webhook (`/api/webhooks/meta`), de TODOS los espacios: el aviso no
 * tiene sesión y sólo dice «la página 123». Igual que `colaPendiente`:
 * sólo ids, dueño y cliente; lo demás se lee y se escribe después con
 * `crearAcceso(db, owner_id)`. Una cuenta sin cliente no sale: lo que
 * llega de ella no es de nadie y se descarta.
 */
export async function cuentasPorExterno(db, red, externos) {
  const lista = [...new Set(externos.map(String))].slice(0, 50);
  if (!lista.length || !["instagram", "facebook"].includes(red)) return [];
  const { results } = await db
    .prepare(
      `select id, owner_id, client_id, externo_id, pagina_id from cuentas_sociales
        where red = ? and client_id is not null and externo_id in (${lista.map(() => "?").join(",")})`,
    )
    .bind(red, ...lista)
    .all();
  return results ?? [];
}

/**
 * De qué espacio es un aviso de Telegram, y quién pidió un código para vincular su chat: el bot llama sin sesión y sólo
 * trae ese id o ese código. Lo demás se lee y se escribe con `crearAcceso(db, owner_id)`.
 */
export const avisoDeTelegram = (db, id) => db.prepare("select id, owner_id from telegram_avisos where id = ?").bind(String(id)).first();
export const vinculoPorCodigo = (db, hash) => db.prepare("select id, owner_id, codigo_hasta from telegram_vinculos where codigo_hash = ?").bind(String(hash)).first();

/**
 * Las filas de la cola de TikTok que esperan a la publicación `postId` de
 * PostPeer, de TODOS los espacios: el aviso de su webhook no tiene sesión y
 * sólo dice «el post 123». Igual que `colaPendiente`: sólo id y dueño; la
 * fila se lee y se escribe después con `crearAcceso(db, owner_id)`.
 */
export async function colaPorPostPeer(db, postId) {
  const id = String(postId ?? "");
  if (!id) return [];
  const { results } = await db
    .prepare(`select id, owner_id from publicaciones_programadas where red in ('tiktok', 'youtube', 'instagram') and contenedor_id = ? limit 5`)
    .bind(id)
    .all();
  return results ?? [];
}

/**
 * La cola de Scrape Creators de «Lo mejor», de TODOS los espacios: lo que lleva más de una semana sin leerse (o nunca
 * se leyó) —los anuncios de las búsquedas guardadas de un espacio, una cuenta de TikTok de un cliente o una palabra de
 * tendencia—, LO MÁS VIEJO PRIMERO, sin los espacios cuyo tope de esta semana ya se llenó (`sc_lleno` = el lunes de
 * `semana`) y sin las palabras de un espacio que apagó las tendencias. El cron lee una por vuelta. Igual que
 * `colaPendiente`: sólo dueño, qué es y su id; lo demás se lee después con `crearAcceso(db, owner_id)`.
 */
export async function tareasScPendientes(db, antesDe, semana, limite = 1) {
  const { results } = await db
    .prepare(
      `select owner_id, tipo, id from (
         select f.owner_id as owner_id, 'anuncios' as tipo, f.owner_id as id, max(a.sc_releido_at) as fecha
           from biblioteca_filtros f left join lo_mejor_ajustes a on a.id = f.owner_id
          where f.consulta like '%"fuente":"sc"%'
          group by f.owner_id
         union all
         select i.owner_id, 'tiktok', i.id, i.leida_sc_at from inspiracion_cuentas i where i.red = 'tiktok'
         union all
         select t.owner_id, 'tendencia', t.id, t.leida_at from tendencias_palabras t
          where not exists (select 1 from lo_mejor_ajustes a where a.id = t.owner_id and a.tiktok_tendencias = 0)
       ) x
       where (x.fecha is null or x.fecha < ?) and ${ACTIVO('x.owner_id')}
         and not exists (select 1 from lo_mejor_ajustes a where a.id = x.owner_id and a.sc_lleno = ?)
       order by x.fecha is not null, x.fecha asc
       limit ?`,
    )
    .bind(antesDe, semana, limite)
    .all();
  return results ?? [];
}

/**
 * El rubro de los clientes que lo tienen ENCENDIDO y llevan su plazo sin buscarse (o nunca se buscó), de TODOS los
 * espacios, el más atrasado primero. `cortes`: { semana, quincena, mes } → la fecha antes de la cual toca; el plazo de
 * cada cliente es el suyo o, si no dijo, el de su espacio. Se saltan los espacios llenos esta semana. Sólo id y dueño.
 */
export async function rubrosPendientes(db, cortes, semana, limite = 1) {
  const { results } = await db
    .prepare(
      `select r.owner_id as owner_id, r.id as id from rubro_ajustes r
        left join lo_mejor_ajustes a on a.id = r.owner_id
        where r.activo = 1 and ${ACTIVO('r.owner_id')}
          and (a.sc_lleno is null or a.sc_lleno <> ?)
          and (r.leido_at is null or r.leido_at <
            (case coalesce(nullif(r.cada, ''), a.rubro_cada, 'mes') when 'semana' then ? when 'quincena' then ? else ? end))
        order by r.leido_at is not null, r.leido_at asc
        limit ?`,
    )
    .bind(semana, cortes.semana, cortes.quincena, cortes.mes, limite)
    .all();
  return results ?? [];
}

/**
 * Los espacios con piezas de «Lo mejor» SIN clasificar (la inspiración publicada desde `desde` y los anuncios y las
 * tendencias de TikTok vistos desde entonces), de TODOS los espacios: el cron clasifica unas pocas por vuelta. La clave
 * se arma como `claveDeInspiracion`, `claveDeAnuncio` y `claveDeTendencia` (src/lib/loMejor.js). Sólo el dueño.
 */
export async function espaciosPorClasificar(db, desde, limite = 1) {
  const { results } = await db
    .prepare(
      `select owner_id from (
         select p.owner_id from inspiracion_publicaciones p
          where p.publicada_at >= ? and p.red in ('instagram','youtube','tiktok')
            and not exists (select 1 from lo_mejor_piezas l where l.owner_id = p.owner_id and l.clave =
              (case when p.red = 'youtube' then 'yt:' || p.externo_id
                    when p.red = 'tiktok' then 'tt:' || p.externo_id
                    when p.codigo != '' then 'ig:' || p.codigo else 'ig:' || p.externo_id end))
         union
         select a.owner_id from lo_mejor_anuncios a
          where a.visto_at >= ?
            and not exists (select 1 from lo_mejor_piezas l where l.owner_id = a.owner_id and l.clave = 'fb-ad:' || a.anuncio_id)
         union
         select v.owner_id from tendencias_videos v
          where v.visto_at >= ?
            and not exists (select 1 from lo_mejor_piezas l where l.owner_id = v.owner_id and l.clave = 'tt:' || v.externo_id)
         union
         select r.owner_id from rubro_piezas r
          where r.visto_at >= ?
            and not exists (select 1 from lo_mejor_piezas l where l.owner_id = r.owner_id and l.clave =
              (case when r.red = 'tiktok' then 'tt:' else 'ig:' end) || r.externo_id)
       ) where ${ACTIVO()} limit ?`,
    )
    .bind(desde, desde, desde, desde, limite)
    .all();
  return results ?? [];
}

/**
 * Los clientes con cuenta publicitaria asignada (y Meta conectado en su espacio) cuyo repaso de lo GRAVE de hoy
 * (`anuncios_clientes.alertas`, la revisión 3Q) no se hizo todavía, de TODOS los espacios, el más atrasado primero.
 * Ids y dueño, como `clientesSinInformeAnuncios`: lo demás se lee después con la capa de ese espacio.
 */
export async function clientesPorAlertar(db, hoy, limite = 1) {
  const { results } = await db
    .prepare(
      `select c.client_id, c.owner_id, c.externo_id as cuenta from cuentas_anuncios c
        join integracion_meta m on m.owner_id = c.owner_id
        left join anuncios_clientes a on a.client_id = c.client_id and a.owner_id = c.owner_id
        left join anuncios_cuentas q on q.client_id = c.client_id and q.owner_id = c.owner_id and q.cuenta_id = c.clave
        where c.client_id is not null and ${ACTIVO('c.owner_id')}
          and coalesce(json_extract(case when c.clave = '' then a.alertas else q.alertas end, '$.fecha'), '') < ?
        order by coalesce(json_extract(case when c.clave = '' then a.alertas else q.alertas end, '$.fecha'), '') asc
        limit ?`,
    )
    .bind(hoy, limite)
    .all();
  return results ?? [];
}

/**
 * Los cerebros que toca mirar en GitHub, de TODOS los espacios, uno por vuelta del cron: los clientes con repositorio
 * cuyo cerebro ya tiene notas de él (el primer llenado lo decide una persona) y que (1) dejaron archivos para la
 * siguiente vuelta, (2) trajeron cambios y su ficha espera renovarse desde antes de `fichaAntes` (la pantalla que los
 * trajo tuvo tiempo de hacerlo), o (3) no se revisaron desde `revisadoAntes` (el comienzo del día en Panamá). Sin
 * los que otra sincronización tiene tomados (`bloqueado_hasta` > `ahoraISO`). Igual que `colaPendiente`: sólo ids y
 * dueño; lo demás se lee después con `crearAcceso(db, owner_id)`.
 */
export async function cerebrosPorRevisar(db, { ahoraISO, revisadoAntes, fichaAntes }, limite = 1) {
  const { results } = await db
    .prepare(
      `select c.id as client_id, c.owner_id,
              coalesce(s.pendientes, 0) as pendientes, coalesce(s.ficha_pendiente, 0) as ficha_pendiente
         from clients c
         left join cerebro_sync s on s.client_id = c.id
        where coalesce(c.github_repo, '') != '' and ${ACTIVO('c.owner_id')}
          and exists (select 1 from cerebro_notas n where n.client_id = c.id and n.origen = 'repositorio')
          and coalesce(s.bloqueado_hasta, '') <= ?
          and (s.id is null or s.revisado_at is null or s.revisado_at < ? or s.pendientes > 0
               or (s.ficha_pendiente = 1 and s.updated_at < ?))
        order by (coalesce(s.pendientes, 0) > 0) desc, coalesce(s.revisado_at, '') asc
        limit ?`,
    )
    .bind(ahoraISO, revisadoAntes, fichaAntes, limite)
    .all();
  return results ?? [];
}

// ------------------------------------------------------------
// Que nada falle en silencio (worker/lib/salud.js)
// ------------------------------------------------------------
//
// La salud del cron y de los proveedores es de TODO el servidor —el cron recorre todos los espacios y la llave de un
// proveedor es una—: la tabla `salud` no tiene `owner_id` sino `espacio` ('' = del servidor; el id de un espacio en lo
// que va con su token, como Drive). Estas son sus únicas consultas, y la que lee pide el espacio de quien mira.

const COLS_SALUD = Object.freeze([
  "id", "espacio", "tipo", "ok_at", "trabajo_at", "error_at", "error", "fallos", "desde", "saltar_hasta", "avisado_at", "saldo_at", "updated_at",
]);
/** El instante más reciente de los dos (SQLite: `max()` con un NULL da NULL). */
const masReciente = (c) => `${c} = coalesce(max(excluded.${c}, salud.${c}), excluded.${c}, salud.${c})`;

/** Las filas de salud del servidor (tareas y proveedores) y, con `ownerId`, también las de ese espacio. UNA consulta. */
export async function leerSalud(db, ownerId = null) {
  const { results } = ownerId
    ? await db.prepare("select * from salud where espacio = '' or espacio = ?").bind(String(ownerId)).all()
    : await db.prepare("select * from salud where espacio = ''").bind().all();
  return results ?? [];
}

/**
 * Escribe filas de `salud` FUNDIENDO con lo que ya hay: los instantes se quedan con el más reciente (cada instancia del
 * Worker apunta lo suyo) y el texto del error, con el del error más reciente. Lo del cron (fallos, desde, saltar_hasta,
 * avisado_at) lo escribe una vuelta a la vez: se pisa. En trozos de 7 filas (D1 admite 100 parámetros por sentencia), en
 * UN lote. → cuántas filas.
 */
export async function guardarSalud(db, filas) {
  const lista = (filas ?? []).filter((f) => f?.id);
  if (!lista.length) return 0;
  const sentencias = [];
  for (let i = 0; i < lista.length; i += 7) {
    const trozo = lista.slice(i, i + 7);
    sentencias.push(db.prepare(
      `insert into salud (${COLS_SALUD.join(",")}) values ${trozo.map(() => `(${COLS_SALUD.map(() => "?").join(",")})`).join(",")} ` +
        `on conflict (id) do update set ${masReciente("ok_at")}, ${masReciente("trabajo_at")}, ` +
        "error = case when excluded.error_at is not null and (salud.error_at is null or excluded.error_at >= salud.error_at) then excluded.error else salud.error end, " +
        `${masReciente("error_at")}, ${masReciente("saldo_at")}, fallos = excluded.fallos, desde = excluded.desde, ` +
        "saltar_hasta = excluded.saltar_hasta, avisado_at = excluded.avisado_at, updated_at = excluded.updated_at",
    ).bind(...trozo.flatMap((f) => COLS_SALUD.map((c) => {
      const v = f[c];
      if (c === "espacio" || c === "error") return String(v ?? "");
      if (c === "fallos") return Number(v) || 0;
      return v ?? null;
    }))));
  }
  if (db.batch) await db.batch(sentencias);
  else for (const s of sentencias) await s.run();
  return lista.length;
}

/**
 * Los administradores de TODOS los espacios (`memberships` con rol admin): un aviso del servidor —una tarea del cron que
 * lleva rato fallando, el saldo de un proveedor que se acabó— es para el administrador de cada espacio, que es quien
 * puede arreglarlo. → [{ owner_id, user_id }]. Lo demás (avisar) va después por la capa de ese espacio.
 */
export async function administradoresDeTodos(db, limite = 200) {
  const { results } = await db
    .prepare("select owner_id, user_id from memberships where rol = 'admin' order by owner_id limit ?")
    .bind(limite)
    .all();
  return results ?? [];
}

/**
 * Los espacios que llevan el SERVIDOR (quien está en plataforma_duenos): los únicos que recargan un saldo o arreglan el
 * cron. Una empresa de la plataforma no puede hacer nada con «se acabó el saldo de Kie». Sin dueño sembrado (una base
 * de antes, los tests), null: todos, como siempre.
 */
export async function espaciosDelServidor(db) {
  const { results } = await db
    .prepare("select m.owner_id from plataforma_duenos p join memberships m on m.user_id = p.user_id")
    .all()
    .catch(() => ({ results: [] }));
  return results?.length ? new Set(results.map((f) => f.owner_id)) : null;
}

/**
 * Los videos que siguen «Renderizando» desde antes de `antesDe` (el objeto del render murió a la mitad), de TODOS los
 * espacios: el cron los da por fallidos y avisa (worker/lib/estudio/render.js, `barrerRendersVencidos`). Ids, dueño y
 * cliente; lo demás se lee con la capa de ese espacio.
 */
export async function rendersVencidos(db, antesDe, limite = 3) {
  const { results } = await db
    .prepare(
      `select id, owner_id, client_id from videos_proyectos
        where estado = 'renderizando' and updated_at < ?
        order by updated_at asc limit ?`,
    )
    .bind(antesDe, limite)
    .all();
  return results ?? [];
}

/**
 * Los meses compartidos con el cliente cuya FECHA LÍMITE (`opciones.fechaLimite`, AAAA-MM-DD) venció entre `desde` y
 * `hasta` (sin incluirla) sin que el cliente mandara su revisión, y de los que aún no se avisó (`avisos_dados`
 * «limite:<mes>:<fecha>»), de TODOS los espacios. Ids, dueño, cliente y la fecha.
 */
export async function mesesConLimiteVencido(db, desde, hasta, limite = 3) {
  const { results } = await db
    .prepare(
      `select c.id, c.owner_id, c.client_id, json_extract(c.opciones, '$.fechaLimite') as limite from calendars c
        where c.share_token is not null and c.share_enabled = 1
          and coalesce(c.revision_enviada, '') = ''
          and json_extract(c.opciones, '$.fechaLimite') >= ? and json_extract(c.opciones, '$.fechaLimite') < ?
          and not exists (select 1 from avisos_dados a where a.owner_id = c.owner_id
            and a.id = 'limite:' || c.id || ':' || json_extract(c.opciones, '$.fechaLimite'))
        limit ?`,
    )
    .bind(desde, hasta, limite)
    .all();
  return results ?? [];
}

/**
 * UN mes con contenido, de `desde` (año × 12 + mes) en adelante, que cambió desde la última vez que se miraron las copias
 * de sus piezas (`copias_de` es el `updated_at` de entonces, 0108), de TODOS los espacios. Los que se comparten con el
 * cliente, primero —son los que se abren en un teléfono—, y de ésos el más nuevo, que es el que está por aprobar.
 */
export async function mesSinCopias(db, desde) {
  return db
    .prepare(
      `select id, client_id, days, updated_at from calendars
        where year * 12 + month >= ? and coalesce(copias_de, '') <> updated_at
        order by share_enabled desc, year * 12 + month desc limit 1`,
    )
    .bind(desde)
    .first();
}

/** Las copias de ese mes, al día para lo que tenía en `version`. No toca `updated_at`: es la condición de todo guardado. */
export async function apuntarCopias(db, id, version) {
  await db.prepare("update calendars set copias_de = ? where id = ?").bind(version, id).run();
}
