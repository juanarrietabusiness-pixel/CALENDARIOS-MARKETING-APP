// ============================================================
// El enlace de aprobación — la superficie SIN autenticar
//
// Esto sustituye a las tres funciones `security definer` de Supabase:
// get_shared_calendar, submit_approval y update_post_content. En
// Postgres, «security definer» significaba «esto corre con permisos que
// quien llama no tiene». Aquí significa lo mismo, sólo que los permisos
// son «ser el Worker»: cualquiera con el testigo llega a este código.
//
// Por eso cada validación del SQL original está portada UNA A UNA, y
// ninguna se da por obvia. La que más importa, y la menos evidente:
// **el post_id tiene que pertenecer a ese calendario**. Sin ella,
// cualquiera escribe aprobaciones sobre identificadores inventados.
//
// Límite de frecuencia: no se pone en código. Va como regla de Rate
// Limiting de Cloudflare sobre /api/publico/*, que se configura en la
// zona y no gasta ni una consulta a D1. Hoy, en Supabase, no hay
// ninguno.
// ============================================================

import { uuid, ahora } from "./ids.js";
import { diaParaCliente, rutasDeMedios } from "../../src/lib/publicacion.js";
import { aprobacionVigente, tipoAprobacion, huellaPieza } from "../../src/lib/aprobacion.js";
import { visibleParaCliente } from "../../src/lib/trabajo.js";
import { respuestaDeAgencia, cambioTrasRevisar } from "../../src/lib/revisionAgencia.js";
import { resumenDePublicacion } from "./cerebro/senales.js";
import { sinCosto } from "../../src/lib/informeAnuncios.js";
import { claveDelCliente } from "./estudio/archivos.js";

const MIN_TESTIGO = 24;
const corta = (s, n) => (s == null ? null : String(s).slice(0, n));

/** Cada cuánto se apunta, como mucho, que el cliente abrió su enlace. */
export const APUNTAR_APERTURA_MS = 60 * 60_000;
/** ¿Toca apuntar que lo abrió? Pura. */
export const abrirToca = (ultima, ahoraMs = Date.now()) => !ultima || !(Date.parse(ultima) > ahoraMs - APUNTAR_APERTURA_MS);

// ------------------------------------------------------------
// La FIRMA de la empresa (0094): quién «prepara» lo que ve el cliente final
// ------------------------------------------------------------
// En las páginas de una EMPRESA de la plataforma sale su nombre y su logo; en las de la agencia, nada de esto: la clave
// `firma` ni aparece y la página pinta «Juancito Ads» como siempre. La agencia es quien está en `plataforma_duenos`, o
// cualquier espacio sin alta (todo lo de antes): por eso aquí se pregunta «¿es una empresa?», nunca «¿es la agencia?».

/** El archivo del logo de una firma en su ruta pública (`/api/firma-logo/<archivo>`): `<uuid>.<ext>`, nada más. */
export const ARCHIVO_FIRMA = /^[0-9a-f-]{36}\.(png|jpe?g|webp)$/;
export const CARPETA_FIRMA = "firma/";
/** La ruta con la que la página pública pide el logo de la firma (sin sesión). */
export const rutaLogoFirma = (clave) => {
  const archivo = typeof clave === "string" && clave.startsWith(CARPETA_FIRMA) ? clave.slice(CARPETA_FIRMA.length) : "";
  return ARCHIVO_FIRMA.test(archivo) ? `/api/firma-logo/${archivo}` : null;
};

/**
 * La firma de un espacio en las páginas de su cliente final → `{ nombre, logo }` (logo: su ruta pública o null), o
 * null si el espacio es la agencia o no es una empresa de la plataforma. Nunca lanza: sin firma, la página sale como
 * siempre. El dueño se lee aquí y no sale: lo que se devuelve es el nombre y la ruta del logo.
 */
export async function firmaPublica(db, ownerId) {
  if (!ownerId) return null;
  const f = await db
    .prepare(
      `select (select empresa from plataforma_altas where espacio_id = ?1 order by created_at desc limit 1) as empresa,
              exists (select 1 from plataforma_duenos where user_id = ?1) as agencia,
              (select firma_nombre from ajustes_espacio where id = ?1) as nombre,
              (select firma_logo from ajustes_espacio where id = ?1) as logo`,
    )
    .bind(String(ownerId))
    .first()
    .catch(() => null);
  if (!f || f.agencia || !f.empresa) return null;
  const nombre = String(f.nombre ?? "").trim() || String(f.empresa).trim();
  return nombre ? { nombre: nombre.slice(0, 80), logo: rutaLogoFirma(f.logo) } : null;
}

const DUENO_DE = {
  aprobar: "select owner_id from calendars where ? in (share_token, revision_token)",
  informe: "select owner_id from informes where testigo = ? and compartido = 1",
  "informe-anuncios": "select owner_id from informes_anuncios where testigo = ? and compartido = 1",
  ventas: "select owner_id from anuncios_clientes where testigo_ventas = ?",
  voz: "select owner_id from anuncios_clientes where testigo_voz = ?",
  auditoria: "select owner_id from auditorias where testigo = ? and compartido = 1",
  formulario: "select owner_id from formulario_cliente where testigo = ?",
};
/** De qué espacio es un enlace público, sólo para firmar su vista previa (worker/lib/marcaPublica.js), o null. */
export async function duenoDeEnlace(db, pagina, token) {
  if (!Object.hasOwn(DUENO_DE, pagina) || !token || token.length > 200) return null;
  return db.prepare(DUENO_DE[pagina]).bind(token).first("owner_id");
}

/** La ruta pública del logo de una marca (worker/lib/marca/logo.js). */
export const RUTA_LOGO_MARCA = "/api/logo-marca/";
/** El logo de un cliente, si se puede pintar SIN sesión: incrustado o por su ruta pública. Una de R2 necesitaría sesión. */
export const logoPublicable = (logo) => (typeof logo === "string" && (logo.startsWith("data:image/") || logo.startsWith(RUTA_LOGO_MARCA)) ? logo : null);
/** ¿Es ese archivo el logo PUESTO de ese cliente? → su clave en R2, o null. */
export async function logoMarcaPermitido(db, clientId, archivo) {
  if (!/^[\w-]{1,80}$/.test(clientId) || !/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(archivo)) return null;
  const f = await db.prepare("select 1 as si from clients where id = ? and logo = ?").bind(clientId, `${RUTA_LOGO_MARCA}${clientId}/${archivo}`).first().catch(() => null);
  return f ? `clientes/${clientId}/marca/${archivo}` : null;
}

/** ¿Es `firma/<archivo>` el logo puesto de alguna empresa? Sólo eso se sirve sin sesión por /api/firma-logo. */
export async function firmaLogoPermitido(db, archivo) {
  if (!ARCHIVO_FIRMA.test(String(archivo ?? ""))) return null;
  const clave = CARPETA_FIRMA + archivo;
  const f = await db.prepare("select 1 as si from ajustes_espacio where firma_logo = ? limit 1").bind(clave).first().catch(() => null);
  return f ? clave : null;
}

/** `{ firma }` si la hay, `{}` si no: así la respuesta de la agencia es exactamente la de antes. */
const conFirma = (firma) => (firma ? { firma } : {});
export const firmaEnRespuesta = async (db, ownerId) => conFirma(await firmaPublica(db, ownerId));

/** Ni siquiera se consulta si el testigo no tiene la forma de un testigo. */
function testigoValido(token) {
  return typeof token === "string" && token.length >= MIN_TESTIGO;
}

/** El calendario vigente que corresponde a un testigo, o null. */
async function calendarioVigente(db, token) {
  if (!testigoValido(token)) return null;
  return db
    .prepare(
      `select id, client_id, owner_id, name, month, year, campaign, week_concepts, days,
              visual_references, day_labels, allow_editing, opciones, revision_enviada, revision_revisor, cliente_abrio_at
         from calendars
        where share_token = ? and share_enabled = 1
          and (share_expires_at is null or share_expires_at > ?)`,
    )
    .bind(token, ahora())
    .first();
}

/** El mes de un testigo de REVISIÓN de la agencia (worker/lib/revisionInterna.js), o null. Nunca vale como el del cliente. */
export async function calendarioDeRevision(db, token) {
  if (!testigoValido(token)) return null;
  return db
    .prepare(
      `select id, client_id, owner_id, name, month, year, campaign, week_concepts, days, visual_references, day_labels, opciones
         from calendars where revision_token = ?`,
    )
    .bind(token)
    .first();
}

/**
 * get_shared_calendar.
 *
 * La lista de campos está escrita a mano, igual que en el SQL original.
 * `calendarioVigente` sí LEE `owner_id` —hace falta para avisar al
 * espacio de que el cliente acaba de responder—, pero de aquí no sale:
 * la respuesta se construye campo a campo, no con el `cal` entero.
 * NO se devuelve owner_id, ni share_token, ni el ADN de marca del
 * cliente. Un `select *` recortado después en JavaScript es una
 * filtración esperando su turno: basta que alguien añada una columna.
 */
export async function calendarioPorTestigo(db, token, { registrar = false } = {}) {
  const delCliente = await calendarioVigente(db, token);
  // El enlace de revisión de la agencia: la misma página, con todo el mes y con SUS respuestas en vez de las del cliente.
  const cal = delCliente ?? await calendarioDeRevision(db, token);
  if (!cal) return null;
  const interno = !delCliente;
  // Cuándo lo abrió el cliente («Enviar a cliente» lo enseña): una escritura como mucho cada hora por calendario, y sin
  // tocar `updated_at` (es la condición con la que se escribe el mes en otros sitios). Si falla, se abre igual.
  if (registrar && !interno && abrirToca(cal.cliente_abrio_at)) {
    try { await db.prepare("update calendars set cliente_abrio_at = ? where id = ?").bind(ahora(), cal.id).run(); } catch { /* no tumba la página */ }
  }

  const cliente = await db
    .prepare("select name, industry, instagram, primary_color, secondary_color, accent_color, logo, revision_interna from clients where id = ? and owner_id = ?")
    .bind(cal.client_id, cal.owner_id)
    .first();
  if (!cliente) return null;

  const { results = [] } = await db
    .prepare(
      `select post_id, estado, comentario, reviewer_name, updated_at,
              suggested_descripcion, suggested_guion, tipo
         from approvals where calendar_id = ?`,
    )
    .bind(cal.id)
    .all();

  // Lo que el cliente respondió antes de que se le volviera a pedir
  // (`pideAprobacionDesde`) ya no cuenta: vuelve a verla por aprobar.
  const dias = JSON.parse(cal.days || "[]");
  const porId = new Map();
  for (const d of dias) for (const p of d?.posts ?? []) if (p?.id) porId.set(p.id, p);
  const approvals = {};
  if (interno) for (const [id, p] of porId) { const r = respuestaDeAgencia(p); if (r) approvals[id] = r; }
  for (const a of interno ? [] : results) {
    const post = porId.get(a.post_id);
    if (post && !aprobacionVigente(post, { timestamp: a.updated_at })) continue;
    approvals[a.post_id] = {
      tipo: a.tipo || null,
      estado: a.estado,
      comentario: a.comentario,
      revisor: a.reviewer_name,
      timestamp: a.updated_at,
      suggestedDescripcion: a.suggested_descripcion || null,
      suggestedGuion: a.suggested_guion || null,
    };
  }

  const { results: comentarios = [] } = await db
    .prepare("select id, post_id, autor, nombre, texto, created_at from comentarios_aprobacion where calendar_id = ? order by created_at asc")
    .bind(cal.id)
    .all();

  // Sólo lo que el cliente debe ver, campo a campo: antes los días iban
  // enteros y con ellos el «Comentario interno» de la agencia y la idea
  // que se le da a la IA. Lo decide `diaParaCliente` (lista blanca).
  let opciones = {};
  try { opciones = JSON.parse(cal.opciones || "{}"); } catch { opciones = {}; }

  const firma = await firmaPublica(db, cal.owner_id);
  return {
    ...conFirma(firma),
    ...(interno ? { interno: true } : {}),
    calendar: {
      calendar: {
        id: cal.id,
        name: cal.name,
        month: cal.month,
        year: cal.year,
        campaign: cal.campaign,
        weekConcepts: JSON.parse(cal.week_concepts || "[]"),
        // Con revisión interna, sólo lo que pasó la revisión (lib/trabajo.js).
        days: dias
          .map((d) => ({ ...d, posts: (d?.posts ?? [])
            .filter((p) => interno || visibleParaCliente(p, cliente.revision_interna === 1))
            // Lo corregido tras su revisión sale «Actualizada»: la página compara `actualizadaAt` con la respuesta.
            .map((p) => (interno && cambioTrasRevisar(p) ? { ...p, actualizadaAt: ahora() } : p)) }))
          .map(diaParaCliente),
        allowEditing: cal.allow_editing === 1,
        visualReferences: JSON.parse(cal.visual_references || "[]"),
        fechaLimite: typeof opciones.fechaLimite === "string" ? opciones.fechaLimite : "",
        mensaje: typeof opciones.mensajeCliente === "string" ? opciones.mensajeCliente.slice(0, 2000) : "",
        revisionEnviada: cal.revision_enviada || null,
        revisionRevisor: cal.revision_revisor || "",
      },
      client: {
        name: cliente.name,
        industry: cliente.industry,
        instagram: cliente.instagram,
        primaryColor: cliente.primary_color,
        secondaryColor: cliente.secondary_color,
        accentColor: cliente.accent_color,
        logo: cliente.logo,
      },
    },
    approvals,
    comentarios: comentarios.map((c) => ({
      id: c.id, postId: c.post_id, autor: c.autor, nombre: c.nombre, texto: c.texto, fecha: c.created_at,
    })),
  };
}

/**
 * Un comentario del cliente en la conversación de una publicación. Va
 * además de la aprobación: «pedir cambios» deja su motivo aquí, y la
 * agencia contesta en el mismo hilo.
 */
export async function comentarCliente(db, { token, postId, texto, nombre }) {
  if (!testigoValido(token)) throw new Error("Enlace inválido");
  const limpio = String(texto ?? "").trim().slice(0, 2000);
  if (!limpio) throw new Error("El comentario está vacío: inválido");
  const cal = await calendarioVigente(db, token);
  if (!cal) throw new Error("Enlace inválido o caducado");
  if (typeof postId !== "string" || !perteneceAlCalendario(cal, postId)) {
    throw new Error("El elemento no pertenece a este calendario");
  }
  const encontrada = buscarConDia(cal, postId);
  // La página reintenta lo que no pudo mandar (sin señal): si lo de antes SÍ entró y sólo se perdió la respuesta, no se
  // repite el comentario ni el aviso.
  const repetido = await db
    .prepare("select id, nombre, created_at from comentarios_aprobacion where calendar_id = ? and post_id = ? and autor = 'cliente' and texto = ? and created_at > ? limit 1")
    .bind(cal.id, postId, limpio, new Date(Date.now() - 10 * 60_000).toISOString())
    .first();
  if (repetido?.id) {
    return {
      ok: true, repetido: true, comentario: { id: repetido.id, postId, autor: "cliente", nombre: repetido.nombre, texto: limpio, fecha: repetido.created_at },
      calendarId: cal.id, ownerId: cal.owner_id, clientId: cal.client_id, publicacion: null,
    };
  }
  const fila = { id: uuid(), post_id: postId, nombre: corta(nombre ?? "", 120) || "El cliente", texto: limpio, created_at: ahora() };
  await db
    .prepare("insert into comentarios_aprobacion (id, calendar_id, post_id, autor, nombre, texto, created_at) values (?,?,?,?,?,?,?)")
    .bind(fila.id, cal.id, fila.post_id, "cliente", fila.nombre, fila.texto, fila.created_at)
    .run();
  return {
    ok: true, comentario: { id: fila.id, postId, autor: "cliente", nombre: fila.nombre, texto: fila.texto, fecha: fila.created_at },
    calendarId: cal.id, ownerId: cal.owner_id, clientId: cal.client_id,
    publicacion: encontrada ? resumenDePublicacion(encontrada.post, encontrada.dia) : null,
  };
}

/** «Enviar mi revisión»: el cliente terminó. Se guarda quién y cuándo. */
export async function enviarRevision(db, { token, revisor }) {
  if (!testigoValido(token)) throw new Error("Enlace inválido");
  const cal = await calendarioVigente(db, token);
  if (!cal) throw new Error("Enlace inválido o caducado");
  const t = ahora();
  await db
    .prepare("update calendars set revision_enviada = ?, revision_revisor = ? where id = ?")
    .bind(t, corta(revisor ?? "", 120) ?? "", cal.id)
    .run();
  return { ok: true, fecha: t, calendarId: cal.id, ownerId: cal.owner_id, clientId: cal.client_id };
}

/**
 * ¿Existe ese post_id dentro de ESTE calendario?
 *
 * Es la comprobación que sostiene todo el enlace público. El SQL
 * original recorría days[].posts[] y, si no lo encontraba, también
 * visual_references[] —porque las referencias visuales también se
 * aprueban—.
 */
export function perteneceAlCalendario(cal, postId) {
  const days = JSON.parse(cal.days || "[]");
  for (const dia of days) {
    for (const post of dia?.posts ?? []) {
      if (post?.id === postId) return true;
    }
  }
  const refs = JSON.parse(cal.visual_references || "[]");
  return refs.some((r) => r?.id === postId);
}

/** La publicación con ese id dentro del calendario, con su día, o null (una referencia visual no lo es). */
function buscarConDia(cal, postId) {
  for (const dia of JSON.parse(cal.days || "[]")) {
    for (const post of dia?.posts ?? []) if (post?.id === postId) return { post, dia };
  }
  return null;
}

/** La sentencia que guarda (o cambia) la respuesta del cliente a UNA publicación: un upsert por (calendario, publicación). */
function sentenciaDeRespuesta(db, cal, { postId, estado, comentario, revisor, sugeridaDescripcion, sugeridoGuion, tipo, huella, t }) {
  return db
    .prepare(
      `insert into approvals
         (id, calendar_id, post_id, estado, comentario, reviewer_name,
          suggested_descripcion, suggested_guion, tipo, huella, created_at, updated_at)
       values (?,?,?,?,?,?,?,?,?,?,?,?)
       on conflict (calendar_id, post_id) do update set
         estado                = excluded.estado,
         comentario            = excluded.comentario,
         reviewer_name         = excluded.reviewer_name,
         suggested_descripcion = excluded.suggested_descripcion,
         suggested_guion       = excluded.suggested_guion,
         tipo                  = excluded.tipo,
         huella                = excluded.huella,
         updated_at            = excluded.updated_at`,
    )
    .bind(
      uuid(), cal.id, postId, estado,
      corta(comentario ?? "", 2000),
      corta(revisor ?? "", 120),
      corta(sugeridaDescripcion, 5000),
      corta(sugeridoGuion, 5000),
      tipo, huella,
      t, t,
    );
}

/**
 * Qué se le pedía (idea o pieza final) y con qué texto: lo que deja saber después si está «por producir» o «por
 * programar», y si la agencia cambió algo tras el sí. Lo calcula el servidor sobre lo guardado, no lo que diga el
 * navegador del cliente. De qué publicación habla, para que el cerebro aprenda de la respuesta (null si es una
 * referencia visual: de eso no hay nada que aprender).
 */
function queSePedia(cal, postId) {
  const encontrada = buscarConDia(cal, postId);
  const post = encontrada?.post ?? null;
  return {
    tipo: post ? tipoAprobacion(post) : null,
    huella: post ? huellaPieza(post) : null,
    publicacion: encontrada ? resumenDePublicacion(encontrada.post, encontrada.dia) : null,
  };
}

/** submit_approval. */
export async function enviarAprobacion(db, datos) {
  const { token, postId, estado, comentario, revisor, sugeridaDescripcion, sugeridoGuion } = datos;

  if (estado !== "aprobado" && estado !== "cambios") throw new Error("Estado inválido");
  if (typeof postId !== "string" || postId.length === 0 || postId.length > 200) {
    throw new Error("Identificador inválido");
  }
  if (!testigoValido(token)) throw new Error("Enlace inválido");

  const cal = await calendarioVigente(db, token);
  if (!cal) throw new Error("Enlace inválido o caducado");
  if (!perteneceAlCalendario(cal, postId)) throw new Error("El elemento no pertenece a este calendario");

  const traeSugerencia = sugeridaDescripcion != null || sugeridoGuion != null;
  if (traeSugerencia && cal.allow_editing !== 1) {
    throw new Error("La edición no está habilitada para este calendario");
  }

  const { tipo, huella, publicacion } = queSePedia(cal, postId);
  const t = ahora();
  await sentenciaDeRespuesta(db, cal, { postId, estado, comentario, revisor, sugeridaDescripcion, sugeridoGuion, tipo, huella, t }).run();

  // Los ids salen para que el Worker pueda avisar al espacio: la agencia
  // ve la respuesta del cliente final en el momento, sin esperar a la
  // siguiente vuelta del sondeo.
  return { ok: true, estado, tipo, calendarId: cal.id, ownerId: cal.owner_id, clientId: cal.client_id, postId, publicacion, fecha: t };
}

/** Lo más que se aprueba en una sola petición (un mes trae unas 30). */
export const MAX_APROBAR_DE_UNA_VEZ = 100;

/**
 * «Aprobar todas»: varias publicaciones de una vez, TODAS o NINGUNA (un lote de D1 es una transacción). Antes eran una
 * petición por publicación, en serie, y la página decía «Aprobamos todas» aunque fallara una. Mismas comprobaciones
 * que `enviarAprobacion`, una por una: cada publicación tiene que ser de ESTE calendario.
 */
export async function enviarAprobaciones(db, { token, postIds, revisor }) {
  if (!testigoValido(token)) throw new Error("Enlace inválido");
  const ids = [...new Set(Array.isArray(postIds) ? postIds : [])];
  if (!ids.length || ids.some((id) => typeof id !== "string" || id.length === 0 || id.length > 200)) {
    throw new Error("Identificador inválido");
  }
  if (ids.length > MAX_APROBAR_DE_UNA_VEZ) throw new Error(`Son demasiadas de una vez (como mucho ${MAX_APROBAR_DE_UNA_VEZ}): inválido`);
  const cal = await calendarioVigente(db, token);
  if (!cal) throw new Error("Enlace inválido o caducado");
  if (ids.some((id) => !perteneceAlCalendario(cal, id))) throw new Error("El elemento no pertenece a este calendario");

  const t = ahora();
  const aprobadas = ids.map((postId) => ({ postId, ...queSePedia(cal, postId) }));
  const sentencias = aprobadas.map((a) => sentenciaDeRespuesta(db, cal, { postId: a.postId, estado: "aprobado", comentario: "", revisor, tipo: a.tipo, huella: a.huella, t }));
  if (db.batch) await db.batch(sentencias);
  else for (const x of sentencias) await x.run();
  return { ok: true, estado: "aprobado", calendarId: cal.id, ownerId: cal.owner_id, clientId: cal.client_id, fecha: t, aprobadas };
}

/**
 * update_post_content.
 *
 * El jsonb_set original era quirúrgico: tocaba dos claves y dejaba el
 * resto del post intacto. Aquí se hace igual —se mutan `descripcion` y
 * `guion` del objeto encontrado— y no se reescribe la publicación, que
 * es como se pierde un guion sin que falle nada.
 */
export async function actualizarContenido(db, { token, postId, descripcion, guion }) {
  if (!testigoValido(token)) throw new Error("Enlace inválido");
  if (typeof postId !== "string" || postId.length === 0) {
    throw new Error("Identificador de publicación inválido");
  }

  const cal = await calendarioVigente(db, token);
  if (!cal) throw new Error("Enlace inválido o caducado");
  if (cal.allow_editing !== 1) throw new Error("La edición no está habilitada para este calendario");

  const days = JSON.parse(cal.days || "[]");
  let encontrado = false;
  for (const dia of days) {
    for (const post of dia?.posts ?? []) {
      if (post?.id !== postId) continue;
      if (descripcion != null) post.descripcion = corta(descripcion, 10000);
      if (guion != null) post.guion = corta(guion, 10000);
      encontrado = true;
      break;
    }
    if (encontrado) break;
  }
  if (!encontrado) throw new Error("La publicación no pertenece a este calendario");

  await db
    .prepare("update calendars set days = ?, updated_at = ? where id = ?")
    .bind(JSON.stringify(days), ahora(), cal.id)
    .run();

  return { ok: true, calendarId: cal.id, ownerId: cal.owner_id, postId };
}

/**
 * Los medios del calendario compartido, sin sesión.
 *
 * Comprueba que la clave pertenece a ESE calendario. Sin esta vuelta, el
 * testigo de un cliente abriría los medios de cualquier otro con sólo
 * cambiar la clave en la dirección.
 */
export async function mediaPermitida(db, token, clave) {
  if (!testigoValido(token)) return false;
  // Sólo lo ligero en cada archivo: quién es el mes, si sigue compartido y su versión. El enlace desactivado o caducado
  // deja de servir al instante, como antes.
  const cal = await db
    .prepare(
      `select id, client_id, owner_id, updated_at from calendars
        where (share_token = ?1 and share_enabled = 1 and (share_expires_at is null or share_expires_at > ?2)) or revision_token = ?1`,
    )
    .bind(token, ahora())
    .first();
  if (!cal) return false;
  // Que la ruta esté escrita en el mes no basta: lo escribe quien lo edita, y con la de otra empresa la leía por su
  // propio enlace. Sólo lo que cuelga de la carpeta de ESTE cliente (lo demás de R2, secretos incluidos, nunca).
  if (!claveDelCliente(clave, cal.client_id)) return false;
  if ((await clavesDelMes(db, cal)).has(clave)) return true;
  const cliente = await db.prepare("select logo from clients where id = ? and owner_id = ?").bind(cal.client_id, cal.owner_id).first();
  return cliente?.logo === clave;
}

/**
 * Las claves de los medios de un mes, recordadas por su VERSIÓN en esta instancia: la página del cliente pide decenas de
 * archivos seguidos y cada uno leía y desmenuzaba el mes entero (hasta 300 kB). Si el mes cambia, su `updated_at` es otro
 * y se vuelve a leer.
 */
const recordadas = new Map();
const MAX_RECORDADAS = 40;
async function clavesDelMes(db, cal) {
  const guardada = recordadas.get(cal.id);
  if (guardada && cal.updated_at && guardada.version === cal.updated_at) return guardada.claves;
  const fila = await db.prepare("select days, visual_references, updated_at from calendars where id = ?").bind(cal.id).first();
  const claves = new Set();
  // La interfaz guarda la imagen como ruta (`/api/media/<clave>`), que es lo que pinta un <img>; aquí llega la clave a
  // secas. Todos los medios de la publicación —carrusel, video, portada y la imagen de antes de una corrección—.
  for (const dia of JSON.parse(fila?.days || "[]")) {
    for (const post of dia?.posts ?? []) for (const r of rutasDeMedios(post)) claves.add(String(r).replace(/^\/api\/media\//, ""));
  }
  for (const r of JSON.parse(fila?.visual_references || "[]")) if (r?.url) claves.add(r.url);
  if (fila?.updated_at) {
    recordadas.delete(cal.id);
    recordadas.set(cal.id, { version: fila.updated_at, claves });
    if (recordadas.size > MAX_RECORDADAS) recordadas.delete(recordadas.keys().next().value);
  }
  return claves;
}

/**
 * El informe mensual que se le manda al cliente: sin sesión, por su
 * testigo, y sólo si la agencia lo compartió. Igual que el calendario, se
 * construye campo a campo: ni el dueño, ni el id, ni quién lo generó.
 */
export async function informePorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const inf = await db
    .prepare("select client_id, owner_id, mes, contenido, updated_at from informes where testigo = ? and compartido = 1 and estado = 'listo'")
    .bind(token)
    .first();
  if (!inf) return null;
  const cliente = await db
    .prepare("select name, instagram, primary_color, secondary_color, accent_color, logo from clients where id = ? and owner_id = ?")
    .bind(inf.client_id, inf.owner_id)
    .first();
  if (!cliente) return null;
  let contenido = {};
  try { contenido = JSON.parse(inf.contenido); } catch { /* vacío */ }
  return {
    ...conFirma(await firmaPublica(db, inf.owner_id)),
    mes: inf.mes,
    actualizado: inf.updated_at,
    cifras: contenido.cifras ?? null,
    analisis: contenido.analisis ?? null,
    cliente: {
      name: cliente.name, instagram: cliente.instagram,
      primaryColor: cliente.primary_color, secondaryColor: cliente.secondary_color, accentColor: cliente.accent_color,
      logo: logoPublicable(cliente.logo),
    },
  };
}

/**
 * El informe de anuncios compartido: las cifras y el análisis, nada de la
 * agencia (ni avisos ni modelo). Sin el costo por resultado si la agencia
 * decidió no enseñarlo: se QUITA de lo que sale, no basta con no pintarlo.
 */
export async function informeAnunciosPorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const inf = await db
    .prepare("select client_id, owner_id, mes, contenido, mostrar_costo, updated_at from informes_anuncios where testigo = ? and compartido = 1 and estado = 'listo'")
    .bind(token)
    .first();
  if (!inf) return null;
  const cliente = await db
    .prepare("select name, primary_color, secondary_color, accent_color, logo from clients where id = ?")
    .bind(inf.client_id)
    .first();
  if (!cliente) return null;
  let contenido = {};
  try { contenido = JSON.parse(inf.contenido); } catch { /* vacío */ }
  const mostrarCosto = inf.mostrar_costo === 1;
  return {
    ...conFirma(await firmaPublica(db, inf.owner_id)),
    mes: inf.mes,
    actualizado: inf.updated_at,
    mostrarCosto,
    cifras: mostrarCosto ? contenido.cifras ?? null : sinCosto(contenido.cifras ?? null),
    analisis: contenido.analisis ?? null,
    cliente: {
      name: cliente.name,
      primaryColor: cliente.primary_color, secondaryColor: cliente.secondary_color, accentColor: cliente.accent_color,
      logo: logoPublicable(cliente.logo),
    },
  };
}

/**
 * La auditoría de perfil compartida: lo que se auditó y el análisis, sin
 * nada de la agencia. Si es de un cliente, sus colores para la portada.
 */
export async function auditoriaPorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const a = await db
    .prepare("select client_id, owner_id, usuario, datos, analisis, updated_at, optimizado_at from auditorias where testigo = ? and compartido = 1 and estado = 'listo'")
    .bind(token)
    .first();
  if (!a) return null;
  const cliente = a.client_id
    ? await db.prepare("select name, primary_color, secondary_color, accent_color, logo from clients where id = ?").bind(a.client_id).first()
    : null;
  let datos = {};
  let analisis = {};
  try { datos = JSON.parse(a.datos); } catch { /* vacío */ }
  try { analisis = JSON.parse(a.analisis); } catch { /* vacío */ }
  return {
    ...conFirma(await firmaPublica(db, a.owner_id)),
    usuario: a.usuario,
    actualizado: a.updated_at,
    perfil: datos.perfil ? { ...datos.perfil, medios: (datos.perfil.medios ?? []).map(({ imagen: _imagen, ...m }) => m) } : null,
    cifras: datos.cifras ?? null,
    auditadoEl: datos.auditadoEl ?? a.updated_at,
    // Cuándo se dio el perfil por optimizado: el cliente lo ve en su enlace. La lista de quién marcó qué no sale.
    optimizado: a.optimizado_at ?? null,
    analisis,
    cliente: cliente ? {
      name: cliente.name, primaryColor: cliente.primary_color, secondaryColor: cliente.secondary_color, accentColor: cliente.accent_color,
      logo: logoPublicable(cliente.logo),
    } : null,
  };
}

/**
 * El cliente del enlace de ventas («Tus ventas de la semana», `/ventas?t=…`), o null. Es la ÚNICA lectura sin dueño
 * del enlace: devuelve el espacio y el cliente para construir la capa de acceso, y todo lo demás (las semanas, la
 * cuenta publicitaria, el token de Meta) va acotado por ella en worker/lib/ventas.js. El cliente tiene que ser del
 * mismo espacio que la fila del testigo. El espacio (`ownerId`) no sale de worker/lib/ventas.js hacia el navegador.
 */
export async function clienteDeVentasPorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const f = await db
    .prepare(
      `select a.owner_id, a.client_id, c.name, c.primary_color, c.logo
         from anuncios_clientes a
         join clients c on c.id = a.client_id and c.owner_id = a.owner_id
        where a.testigo_ventas = ?`,
    )
    .bind(token)
    .first();
  if (!f) return null;
  return {
    ownerId: f.owner_id,
    clientId: f.client_id,
    nombre: f.name ?? "",
    color: f.primary_color ?? "",
    logo: logoPublicable(f.logo),
  };
}

/**
 * El cliente del enlace «La voz de tus clientes» (`/voz?t=…`), o null. Como el de ventas: la ÚNICA lectura sin dueño
 * del enlace, que devuelve el espacio y el cliente para construir la capa de acceso; lo demás (el catálogo, guardar una
 * respuesta) va acotado por ella en worker/lib/whatsapp.js. El cliente tiene que ser del mismo espacio que la fila.
 */
export async function clienteDeVozPorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const f = await db
    .prepare(
      `select a.owner_id, a.client_id, c.name, c.primary_color, c.logo
         from anuncios_clientes a
         join clients c on c.id = a.client_id and c.owner_id = a.owner_id
        where a.testigo_voz = ?`,
    )
    .bind(token)
    .first();
  if (!f) return null;
  return {
    ownerId: f.owner_id,
    clientId: f.client_id,
    nombre: f.name ?? "",
    color: f.primary_color ?? "",
    logo: logoPublicable(f.logo),
  };
}

/**
 * El cliente del enlace de su FORMULARIO DE ONBOARDING (`/formulario?t=…`, worker/lib/formulario.js), o null. Como el
 * de la voz: el testigo lleva al espacio y al cliente, y todo lo demás va por la capa de acceso de ese espacio.
 */
export async function clienteDeFormularioPorTestigo(db, token) {
  if (!testigoValido(token)) return null;
  const f = await db
    .prepare(
      `select f.owner_id, f.client_id, c.name, c.primary_color, c.logo
         from formulario_cliente f
         join clients c on c.id = f.client_id and c.owner_id = f.owner_id
        where f.testigo = ?`,
    )
    .bind(token)
    .first();
  if (!f) return null;
  return {
    ownerId: f.owner_id,
    clientId: f.client_id,
    nombre: f.name ?? "",
    color: f.primary_color ?? "",
    logo: logoPublicable(f.logo),
  };
}
