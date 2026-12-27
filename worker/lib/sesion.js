// ============================================================
// Sesión propia — lo que sustituye a Supabase Auth
//
// Se conserva el acceso por contraseña. Los enlaces mágicos son
// mejores, pero exigen un proveedor de correo, y esa dependencia se
// resuelve en el hub —donde el bot ya la tiene resuelta, con sus tablas
// magic_links y admin_emails—. Meterla aquí alarga el corte sin motivo.
//
// TRES DECISIONES
//
//  1. PBKDF2-SHA256, 600.000 iteraciones, EN VUELTAS DE 100.000.
//     Workers no trae bcrypt; crypto.subtle sí trae PBKDF2. Pero
//     **workerd en producción rechaza más de 100.000 iteraciones por
//     llamada** —«Pbkdf2 failed: iteration counts above 100000 are not
//     supported»—, un tope que NO aplican ni `wrangler dev` ni Node.
//     Con 210.000 de una vez, el acceso devolvía 500 en producción
//     mientras en local funcionaba y los tests pasaban en verde.
//     Encadenando vueltas se alcanza el total sin pasar del tope: el
//     trabajo que le cuesta a un atacante es el mismo.
//
//  2. En `sessions` se guarda el SHA-256 del testigo, no el testigo.
//     Un volcado de D1 —o una consulta de más— no puede devolver
//     sesiones utilizables.
//
//  3. Cookie con prefijo `__Host-`. Ese prefijo PROHÍBE el atributo
//     Domain: la cookie sólo vale para este origen exacto y ningún
//     subdominio la ve. Es lo que hace que el hub vaya a ser un nombre
//     con rutas y no un subdominio por herramienta.
//
//  4. Este fichero también resuelve DE QUÉ ESPACIO es quien entra.
//     `users` y `sessions` no tienen dueño: lo DEFINEN, y desde que hay
//     equipo, `memberships` es parte de esa definición. La capa de
//     acceso no puede hacerlo —necesita el espacio para construirse—,
//     así que la traducción «usuario → espacio» vive aquí, en el único
//     sitio donde ya se decide quién es quién.
// ============================================================

import { localDelPais } from "./pais.js";
import { sha256, testigo, uuid, ahora, enHoras } from "./ids.js";
import { zonaValida, ZONA_POR_DEFECTO } from "../../src/lib/zona.js";
import { limpiarApagadas, hayApagadas } from "../../src/lib/funcionesPlataforma.js";

export const COOKIE = "__Host-sesion";

/** Trabajo total. OWASP recomienda 600.000 para PBKDF2-SHA256. */
export const ITERACIONES = 600_000;

/**
 * Lo máximo que acepta workerd en producción por cada `deriveBits`.
 * Superarlo lanza NotSupportedError, y sólo allí: en local pasa.
 */
export const MAX_POR_LLAMADA = 100_000;

const HORAS_SESION = 24 * 30;

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const deHex = (s) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));

/**
 * PBKDF2-SHA256 → 256 bits en hexadecimal.
 *
 * Se hace en vueltas de como mucho `MAX_POR_LLAMADA`, encadenando: la
 * salida de una vuelta es el material de entrada de la siguiente. El
 * coste total para quien intente adivinar la contraseña es el mismo que
 * una sola llamada de `total` iteraciones, y ninguna llamada pasa del
 * tope que impone workerd en producción.
 */
export async function derivar(contrasena, salHex, total = ITERACIONES) {
  const salt = deHex(salHex);
  let material = new TextEncoder().encode(contrasena);
  let restantes = total;

  while (restantes > 0) {
    const vuelta = Math.min(restantes, MAX_POR_LLAMADA);
    const clave = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: vuelta },
      clave, 256,
    );
    material = new Uint8Array(bits);
    restantes -= vuelta;
  }
  return hex(material);
}

export async function hashearContrasena(contrasena) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, password_hash: await derivar(contrasena, salt) };
}

// ------------------------------------------------------------
// Cookies
// ------------------------------------------------------------

export function leerCookie(req, nombre = COOKIE) {
  const crudo = req.headers.get("Cookie") ?? "";
  for (const parte of crudo.split(";")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    if (parte.slice(0, i).trim() === nombre) return parte.slice(i + 1).trim();
  }
  return null;
}

/**
 * SameSite=Lax y no Strict: con Strict, llegar desde un enlace externo
 * —un correo, el propio enlace de aprobación— no manda la cookie y el
 * panel pide acceso otra vez sin explicar por qué.
 */
export function cookieSesion(valor, segundos = HORAS_SESION * 3600) {
  return `${COOKIE}=${valor}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${segundos}`;
}

export const cookieBorrada = () => cookieSesion("", 0);

/** «Ver como esta empresa» (0098): qué espacio mira quien lleva la plataforma. Una hora, y sólo vale con su sesión. */
export const COOKIE_VISITA = "__Host-visita";
export const cookieVisita = (espacioId, segundos = 3600) => `${COOKIE_VISITA}=${encodeURIComponent(espacioId)}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${segundos}`;

// ------------------------------------------------------------
// Ciclo de vida
// ------------------------------------------------------------

/**
 * Devuelve el usuario de la sesión, o null.
 *
 * La caducidad se comprueba en SQL y no en JavaScript: así una fila
 * caducada nunca llega a estar «casi» viva por un reloj mal puesto.
 */
export async function usuarioDeLaPeticion(db, req) {
  const bruto = leerCookie(req);
  if (!bruto) return null;
  const fila = await db
    .prepare(
      `select u.id, u.email, m.owner_id, m.rol, m.nombre, m.color, m.solo_lectura, m.clientes, m.puede_lanzar,
              exists (select 1 from plataforma_duenos p where p.user_id = u.id) as plataforma,
              (select f.apagadas from plataforma_funciones f where f.id = m.owner_id) as fun_apagadas,
              (select f.modelos from plataforma_funciones f where f.id = m.owner_id) as fun_modelos,
              (select z.zona_horaria from ajustes_espacio z where z.id = m.owner_id) as zona_horaria,
              (select z.pais from ajustes_espacio z where z.id = m.owner_id) as pais,
              (select pl.estado from plataforma_planes pl where pl.owner_id = m.owner_id) as estado_plan,
              ${EMPRESA_DE('m.owner_id')} as empresa
         from sessions s
         join users u on u.id = s.user_id
         left join memberships m on m.user_id = u.id
        where s.token_hash = ? and s.expires_at > ?`,
    )
    .bind(await sha256(bruto), ahora())
    .first();
  if (!fila) return null;

  // Sin fila de pertenencia es el administrador sembrado antes de que
  // existiera el equipo: funda su propio espacio, que es justo lo que ya
  // era de hecho —todas sus filas llevan su id en `owner_id`—. El alta
  // va con `or ignore` porque dos peticiones simultáneas de la misma
  // pestaña llegarían a la vez, y la segunda no debe ser un 500.
  if (!fila.owner_id) return fundarEspacio(db, fila.id, fila.email);

  const perfil = comoPerfil(fila.id, fila.email, fila);
  // La cookie sola no da nada: cuenta sólo si ESTA sesión es de quien lleva la plataforma, y se mira en cada petición.
  const visita = perfil.plataforma ? leerCookie(req, COOKIE_VISITA) : null;
  return visita ? (await perfilDeVisita(db, perfil, visita)) ?? perfil : perfil;
}

/**
 * Cómo ve la aplicación una empresa, para quien lleva la plataforma: su espacio, su modo, su país y lo que tiene apagado,
 * SIEMPRE de sólo lectura y sin las llaves de administrador. null si esa empresa ya no existe (o es una agencia).
 */
async function perfilDeVisita(db, yo, cookie) {
  let espacioId = "";
  try { espacioId = decodeURIComponent(cookie); } catch { return null; }
  if (!espacioId || espacioId === yo.ownerId) return null;
  const p = await perfilDeUsuario(db, espacioId, yo.email, { fundar: false });
  if (!p?.empresa || p.ownerId !== espacioId) return null;
  // Su NEGOCIO DE PRUEBA (0099) es suyo: ahí escribe, como lo haría el dueño. Cualquier otra empresa, sólo se mira.
  const prueba = await db.prepare("select 1 as si from plataforma_pruebas where espacio_id = ? and de = ?").bind(espacioId, yo.id).first().catch(() => null);
  if (prueba) return { ...p, id: yo.id, nombre: yo.nombre, color: yo.color, rol: "admin", soloLectura: false, clientes: null, puedeLanzar: false, plataforma: false, visita: { empresa: p.empresa.nombre, prueba: true } };
  return { ...p, id: yo.id, nombre: yo.nombre, color: yo.color, rol: "editor", soloLectura: true, clientes: null, puedeLanzar: false, plataforma: false, visita: { empresa: p.empresa.nombre } };
}

/**
 * La forma en la que el resto del Worker ve a quien ha entrado.
 *
 * `id` es la PERSONA —quién firma lo que escribe, quién aparece en la
 * presencia— y `ownerId` es el ESPACIO —qué filas puede tocar—. Que sean
 * dos campos distintos es justo lo que faltaba cuando eran uno solo.
 */
function comoPerfil(id, email, m) {
  const empresa = leerEmpresa(m.empresa);
  const apagadas = limpiarApagadas(m.fun_apagadas, m.fun_modelos);
  return {
    id,
    email,
    ownerId: m.owner_id,
    rol: m.rol,
    nombre: m.nombre || nombrePorCorreo(email),
    color: m.color,
    // Papeles finos (0020_equipo.sql): sólo mirar, o sólo algunos clientes.
    // Un administrador los ve todos siempre.
    soloLectura: m.rol !== "admin" && (m.solo_lectura === 1 || m.solo_lectura === true),
    clientes: m.rol !== "admin" ? clientesPermitidos(m.clientes) : null,
    // Encender lo que gasta (campañas, conjuntos, anuncios, presupuesto): el administrador siempre; un editor, si el
    // administrador se lo dio en Equipo (0086); quien sólo mira, nunca.
    puedeLanzar: m.rol === "admin" || (!(m.solo_lectura === 1 || m.solo_lectura === true) && (m.puede_lanzar === 1 || m.puede_lanzar === true)),
    // Quien lleva la PLATAFORMA (0089): ve todas las empresas en /plataforma, aparte y sin poder cambiarlas. Su espacio
    // —`ownerId`— sigue siendo el de su agencia: esto no cambia qué filas toca, sólo abre esa otra pantalla.
    plataforma: m.plataforma === 1 || m.plataforma === true,
    // Lo que la plataforma le apagó a este espacio (0092): funciones y modelos del Estudio. Sin nada apagado (la
    // agencia, y todo lo de antes) la clave ni aparece: /api/yo contesta lo mismo de siempre.
    ...(hayApagadas(apagadas) ? { apagadas } : {}),
    // Una EMPRESA de la plataforma: su nombre y cómo ve la aplicación («negocio», una marca y el menú corto, o
    // «completo»). La agencia no la lleva: /api/yo le contesta lo mismo de siempre.
    // Con ella, lo de su país (0097): fechas, moneda, impuesto y español.
    ...(empresa ? { empresa, local: localDelPais(m.pais) } : {}),
    // Suspendida por la plataforma (0096): mira lo suyo y no cambia nada.
    ...(m.estado_plan === "suspendida" ? { suspendida: true } : {}),
    // La zona horaria del espacio (0093), sólo si no es la de por defecto: la agencia en Panamá contesta lo de siempre.
    ...(zonaValida(m.zona_horaria) && m.zona_horaria !== ZONA_POR_DEFECTO ? { zona: m.zona_horaria } : {}),
  };
}

/** La empresa de la plataforma de un espacio (0089, 0095), en la misma consulta de la sesión: null en la agencia. */
const EMPRESA_DE = (dueno) => `(select json_object('nombre', a.empresa, 'modo', a.modo) from plataforma_altas a
                where a.espacio_id = ${dueno} and not exists (select 1 from plataforma_duenos d where d.user_id = ${dueno})
                order by a.created_at desc limit 1)`;

/** Lo que devuelve esa consulta → { nombre, modo }, o null. */
function leerEmpresa(texto) {
  if (!texto) return null;
  try {
    const e = typeof texto === "string" ? JSON.parse(texto) : texto;
    return e?.nombre ? { nombre: String(e.nombre), modo: e.modo === "completo" ? "completo" : "negocio" } : null;
  } catch { return null; }
}

/** null = todos; una lista JSON de ids = un colaborador. Lo que no se entiende, todos NO: ninguno. */
export function clientesPermitidos(texto) {
  if (texto == null || texto === "") return null;
  try {
    const lista = JSON.parse(texto);
    return Array.isArray(lista) ? lista.map(String) : [];
  } catch {
    return [];
  }
}

/** El trozo del correo que sirve de nombre mientras nadie ponga otro. */
export function nombrePorCorreo(email) {
  return String(email ?? "").split("@")[0].slice(0, 60) || "Sin nombre";
}

const COLOR_ADMIN = "#1E90FF";

/** Igual que lo que resuelve la cookie, pero partiendo del id: lo usa el acceso. */
export async function perfilDeUsuario(db, id, email, { fundar = true } = {}) {
  const m = await db
    .prepare(
      `select owner_id, rol, nombre, color, solo_lectura, clientes, puede_lanzar,
              exists (select 1 from plataforma_duenos p where p.user_id = memberships.user_id) as plataforma,
              (select f.apagadas from plataforma_funciones f where f.id = memberships.owner_id) as fun_apagadas,
              (select f.modelos from plataforma_funciones f where f.id = memberships.owner_id) as fun_modelos,
              (select z.zona_horaria from ajustes_espacio z where z.id = memberships.owner_id) as zona_horaria,
              (select z.pais from ajustes_espacio z where z.id = memberships.owner_id) as pais,
              (select pl.estado from plataforma_planes pl where pl.owner_id = memberships.owner_id) as estado_plan,
              ${EMPRESA_DE('memberships.owner_id')} as empresa
         from memberships where user_id = ?`,
    )
    .bind(id)
    .first();
  return m ? comoPerfil(id, email, m) : fundar ? fundarEspacio(db, id, email) : null;
}

async function fundarEspacio(db, id, email) {
  const nombre = nombrePorCorreo(email);
  await db
    .prepare(
      `insert or ignore into memberships (user_id, owner_id, rol, nombre, color, created_at)
       values (?,?,'admin',?,?,?)`,
    )
    .bind(id, id, nombre, COLOR_ADMIN, ahora())
    .run();
  return { id, email, ownerId: id, rol: "admin", nombre, color: COLOR_ADMIN, soloLectura: false, clientes: null, puedeLanzar: true, plataforma: false };
}

export async function iniciarSesion(db, email, contrasena, userAgent = "") {
  const usuario = await db
    .prepare("select id, email, password_hash, salt from users where email = ?")
    .bind(String(email ?? "").trim().toLowerCase())
    .first();

  // Se deriva igual aunque el usuario no exista: si se devolviera antes,
  // la diferencia de tiempo distinguiría «no hay tal cuenta» de
  // «contraseña incorrecta», que es justo lo que no se quiere contar.
  const sal = usuario?.salt ?? "00000000000000000000000000000000";
  const calculado = await derivar(String(contrasena ?? ""), sal);
  if (!usuario || calculado !== usuario.password_hash) return null;

  const bruto = testigo(32);
  await db
    .prepare("insert into sessions (token_hash, user_id, created_at, expires_at, user_agent) values (?,?,?,?,?)")
    .bind(await sha256(bruto), usuario.id, ahora(), enHoras(HORAS_SESION), String(userAgent).slice(0, 300))
    .run();

  // El perfil ENTERO, no sólo {id, email}: la pantalla de acceso lo
  // planta en el estado y entra directa. Devolver la mitad obligaba a
  // una segunda vuelta a /api/yo para saber de qué espacio era.
  return { testigo: bruto, usuario: await perfilDeUsuario(db, usuario.id, usuario.email) };
}

/**
 * Con la contraseña cambian también los Claudes conectados: sus permisos no dependen de ella, y quien la cambia porque
 * alguien la sabía quiere que TODO lo abierto se acabe. Se vuelven a conectar con un clic.
 */
const sinClaude = (db, userId) => [
  db.prepare("delete from mcp_tokens where user_id = ?").bind(userId),
  db.prepare("delete from mcp_codigos where user_id = ?").bind(userId),
];

// ------------------------------------------------------------
// Los intentos (0096): sin tope, una contraseña se adivinaba a fuerza de pedir
//
// Una fila por clave y ventana, y la clave es una HUELLA (ni correos ni direcciones en claro). Se cuenta ANTES de
// comprobar nada —contando sólo los fallos, mil peticiones a la vez pasaban todas— y un acierto devuelve lo suyo. El
// tope por correo va alto a propósito: bajo, cualquiera dejaría fuera a otro escribiendo mal su contraseña.
// ------------------------------------------------------------

/** Cuenta un intento en cada clave [texto, tope]. → { pasado, claves }: `pasado` si alguna pasó de su tope. */
export async function contarIntentos(db, pares, minutos = 15) {
  const t = ahora();
  const hasta = enHoras(minutos / 60);
  const claves = await Promise.all(pares.map(([texto]) => sha256(texto)));
  const filas = await db.batch(claves.map((c) => db.prepare(
    `insert into intentos (clave, n, hasta) values (?, 1, ?)
     on conflict(clave) do update set n = case when intentos.hasta <= ? then 1 else intentos.n + 1 end,
       hasta = case when intentos.hasta <= ? then excluded.hasta else intentos.hasta end
     returning n`,
  ).bind(c, hasta, t, t)));
  return { pasado: filas.some((f, i) => (Number(f?.results?.[0]?.n) || 0) > pares[i][1]), claves };
}

/** Un acierto: la primera clave (la de esa persona desde ese sitio) queda limpia y las demás devuelven el intento. */
async function perdonarIntentos(db, [propia, ...resto]) {
  await db.batch([
    db.prepare("delete from intentos where clave = ?").bind(propia),
    ...resto.map((c) => db.prepare("update intentos set n = max(n - 1, 0) where clave = ?").bind(c)),
  ]);
}

/** Desde dónde llama. Sin la cabecera de Cloudflare (en local), todos juntos. */
export const direccionDe = (req) => req.headers.get("CF-Connecting-IP") ?? "local";

export const TEXTO_INTENTOS = "Demasiados intentos. Espera 15 minutos y vuelve a probar.";

/** `iniciarSesion` con su tope de intentos. → la sesión, null si no es correcta, o { demasiados: true }. */
export async function entrar(db, req, email, contrasena) {
  const correo = String(email ?? "").trim().toLowerCase().slice(0, 200);
  const ip = direccionDe(req);
  const { pasado, claves } = await contarIntentos(db, [[`acceso:${correo}:${ip}`, 8], [`acceso-ip:${ip}`, 40], [`acceso-correo:${correo}`, 100]]);
  if (pasado) return { demasiados: true };
  const sesion = await iniciarSesion(db, email, contrasena, req.headers.get("User-Agent") ?? "");
  if (sesion) await perdonarIntentos(db, claves);
  return sesion;
}

/** Las sesiones abiertas de una persona, la de esta petición marcada. El identificador es un trozo de la huella. */
export async function sesionesDe(db, req, userId) {
  const bruto = leerCookie(req);
  const esta = bruto ? await sha256(bruto) : "";
  const { results } = await db
    .prepare("select token_hash, created_at, user_agent from sessions where user_id = ? and expires_at > ? order by created_at desc limit 50")
    .bind(userId, ahora()).all();
  return results.map((f) => ({ id: f.token_hash.slice(0, 24), desde: f.created_at, equipo: f.user_agent || "", esta: f.token_hash === esta }));
}

/** Cierra una sesión propia por su identificador. → si había una. */
export async function cerrarSesionDe(db, userId, id) {
  if (!/^[0-9a-f]{24}$/.test(String(id ?? ""))) return false;
  const { meta } = await db.prepare("delete from sessions where user_id = ? and substr(token_hash, 1, 24) = ?").bind(userId, id).run();
  return (meta?.changes ?? 0) > 0;
}

/** Lo mínimo que se le pide a una contraseña: lo mismo que al alta y a una invitación. */
export const MIN_CONTRASENA = 12;

/**
 * Cambiar la propia contraseña: hace falta la actual (una sesión abierta en un equipo ajeno no basta para quedarse
 * con la cuenta). Cierra las DEMÁS sesiones de la persona —quien cambia la contraseña porque alguien la sabía quiere
 * que esa otra sesión se acabe—; la de esta pestaña sigue.
 * @returns {Promise<{ ok: true, cerradas: number } | { ok: false, error: string }>}
 */
export async function cambiarContrasena(db, req, userId, actual, nueva) {
  if (String(nueva ?? "").length < MIN_CONTRASENA) return { ok: false, error: `La contraseña nueva debe tener ${MIN_CONTRASENA} caracteres como mínimo.` };
  const u = await db.prepare("select password_hash, salt from users where id = ?").bind(userId).first();
  if (!u) return { ok: false, error: "No se encontró tu cuenta." };
  if ((await derivar(String(actual ?? ""), u.salt)) !== u.password_hash) return { ok: false, error: "La contraseña actual no es correcta." };
  const { salt, password_hash } = await hashearContrasena(String(nueva));
  const esta = leerCookie(req);
  const huella = esta ? await sha256(esta) : "";
  const [, borrado] = await db.batch([
    db.prepare("update users set password_hash = ?, salt = ? where id = ?").bind(password_hash, salt, userId),
    db.prepare("delete from sessions where user_id = ? and token_hash <> ?").bind(userId, huella),
    ...sinClaude(db, userId),
  ]);
  return { ok: true, cerradas: borrado?.meta?.changes ?? 0 };
}

/**
 * El administrador le pone a otra persona del ESPACIO una contraseña temporal (cuando la olvidó: la aplicación no
 * manda correos). Se cierran todas sus sesiones y la persona entra con la temporal y la cambia en «Mi cuenta». Sólo
 * personas de este espacio, y nunca la del fundador (que la cambia él mismo).
 * @returns {Promise<{ ok: true, temporal: string } | { ok: false, error: string, estado?: number }>}
 */
export async function restablecerContrasena(db, ownerId, userId) {
  if (userId === ownerId) return { ok: false, error: "Quien fundó el espacio cambia su contraseña desde «Mi cuenta».", estado: 400 };
  const m = await db.prepare("select user_id from memberships where user_id = ? and owner_id = ?").bind(userId, ownerId).first();
  if (!m) return { ok: false, error: "Esa persona no está en tu equipo.", estado: 404 };
  // 16 caracteres sin los que se confunden al dictarlos (0/O, 1/l/I).
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const azar = crypto.getRandomValues(new Uint8Array(16));
  const temporal = [...azar].map((b) => letras[b % letras.length]).join("");
  const { salt, password_hash } = await hashearContrasena(temporal);
  await db.batch([
    db.prepare("update users set password_hash = ?, salt = ? where id = ?").bind(password_hash, salt, userId),
    db.prepare("delete from sessions where user_id = ?").bind(userId),
    ...sinClaude(db, userId),
  ]);
  return { ok: true, temporal };
}

/**
 * Pone una contraseña NUEVA a una persona, cierra todo lo que tenía abierto y le abre la sesión: el final del enlace
 * de contraseña de la plataforma (worker/lib/plataforma.js, `usarEnlaceContrasena`, que es quien comprueba el enlace).
 */
export async function ponerContrasena(db, { userId, contrasena, userAgent = "" }) {
  if (String(contrasena ?? "").length < MIN_CONTRASENA) throw new Error(`La contraseña debe tener ${MIN_CONTRASENA} caracteres como mínimo.`);
  const u = await db.prepare("select id, email from users where id = ?").bind(userId).first();
  if (!u) throw new Error("Esa cuenta ya no existe.");
  const { salt, password_hash } = await hashearContrasena(contrasena);
  const bruto = testigo(32);
  await db.batch([
    db.prepare("update users set password_hash = ?, salt = ? where id = ?").bind(password_hash, salt, u.id),
    db.prepare("delete from sessions where user_id = ?").bind(u.id),
    ...sinClaude(db, u.id),
    db.prepare("insert into sessions (token_hash, user_id, created_at, expires_at, user_agent) values (?,?,?,?,?)")
      .bind(await sha256(bruto), u.id, ahora(), enHoras(HORAS_SESION), String(userAgent).slice(0, 300)),
  ]);
  return { testigo: bruto, usuario: await perfilDeUsuario(db, u.id, u.email) };
}

/** Cerrar sesión borra la FILA, no sólo la cookie. */
export async function cerrarSesion(db, req) {
  const bruto = leerCookie(req);
  if (!bruto) return;
  await db.prepare("delete from sessions where token_hash = ?").bind(await sha256(bruto)).run();
}

/** Higiene: las sesiones caducadas no se borran solas. */
export async function purgarSesiones(db) {
  // De paso, los intentos vencidos y las aplicaciones que se registraron en /oauth/register y nadie llegó a conectar.
  const [{ meta }] = await db.batch([
    db.prepare("delete from sessions where expires_at <= ?").bind(ahora()),
    db.prepare("delete from intentos where hasta <= ?").bind(ahora()),
    db.prepare("delete from mcp_clientes where created_at <= ? and id not in (select cliente_id from mcp_tokens) and id not in (select cliente_id from mcp_codigos)")
      .bind(enHoras(-24 * 30)),
  ]);
  return meta?.changes ?? 0;
}

/**
 * Alta o actualización del administrador. Sustituye a
 * netlify/functions/admin-seed.mjs, y con ella desaparece el endpoint
 * que creaba administradores —el motivo de ADMIN_SEED_TOKEN—: esto se
 * ejecuta desde la línea de órdenes, no desde la red.
 */
export async function sembrarUsuario(db, email, contrasena) {
  const limpio = String(email).trim().toLowerCase();
  if (String(contrasena).length < 12) throw new Error("La contraseña debe tener 12 caracteres como mínimo.");
  const { salt, password_hash } = await hashearContrasena(contrasena);
  const existente = await db.prepare("select id from users where email = ?").bind(limpio).first();

  if (existente) {
    await db.prepare("update users set password_hash = ?, salt = ? where id = ?")
      .bind(password_hash, salt, existente.id).run();
    return existente.id;
  }
  const id = uuid();
  await db.prepare("insert into users (id, email, password_hash, salt, created_at) values (?,?,?,?,?)")
    .bind(id, limpio, password_hash, salt, ahora()).run();
  return id;
}

// ------------------------------------------------------------
// Entrar por invitación
//
// Estas tres funciones están aquí y no en la capa de acceso por el
// mismo motivo que la resolución del espacio: se ejecutan cuando
// todavía NO hay sesión —quien abre el enlace no tiene cuenta—, así que
// no hay espacio con el que construir el acceso. Crear la invitación sí
// pasa por la capa: eso lo hace alguien que ya está dentro.
// ------------------------------------------------------------

/** Cuánto vive un enlace de invitación. Una semana es de sobra. */
export const HORAS_INVITACION = 24 * 7;

/**
 * Lee una invitación por su testigo, sin sesión.
 *
 * Devuelve también quién invita, porque la pantalla lo enseña: abrir un
 * enlace que sólo dice «crea tu contraseña» no se distingue de una
 * suplantación.
 */
export async function invitacionPorTestigo(db, bruto) {
  if (!bruto) return null;
  const fila = await db
    .prepare(
      `select i.id, i.owner_id, i.email, i.nombre, i.rol, i.expires_at, i.aceptada_at,
              i.solo_lectura, i.clientes, m.nombre as invita
         from invitaciones i
         left join memberships m on m.user_id = i.creada_por
        where i.token_hash = ?`,
    )
    .bind(await sha256(bruto))
    .first();
  if (!fila) return null;
  return {
    id: fila.id,
    ownerId: fila.owner_id,
    email: fila.email,
    nombre: fila.nombre,
    rol: fila.rol,
    soloLectura: fila.solo_lectura === 1,
    clientes: fila.clientes ?? null,
    invita: fila.invita || "la agencia",
    caducada: fila.expires_at <= ahora(),
    aceptada: Boolean(fila.aceptada_at),
  };
}

/**
 * Acepta la invitación: crea la persona, la mete en el espacio y le
 * abre sesión.
 *
 * El correo puede venir del enlace o escribirlo quien entra; el `rol` y
 * el `owner_id` salen SIEMPRE de la fila de la invitación, nunca del
 * cuerpo de la petición. Si salieran del cuerpo, cualquiera con un
 * enlace se haría administrador de cualquier espacio escribiendo otro
 * id, que es exactamente la forma de fallo que la capa de acceso existe
 * para impedir en las demás tablas.
 */
export async function aceptarInvitacion(db, bruto, { email, contrasena, nombre, userAgent = "" }) {
  const inv = await invitacionPorTestigo(db, bruto);
  if (!inv) throw new Error("Esa invitación no existe.");
  if (inv.aceptada) throw new Error("Esa invitación ya se usó. Pide una nueva.");
  if (inv.caducada) throw new Error("Esa invitación ha caducado. Pide una nueva.");

  const limpio = String(email ?? inv.email).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(limpio)) throw new Error("Ese correo no es válido.");
  if (String(contrasena ?? "").length < 12) {
    throw new Error("La contraseña debe tener 12 caracteres como mínimo.");
  }

  const yaExiste = await db.prepare("select id from users where email = ?").bind(limpio).first();
  if (yaExiste) throw new Error("Ya hay una cuenta con ese correo. Entra con ella.");

  const id = uuid();
  const visible = String(nombre ?? inv.nombre ?? "").trim().slice(0, 60) || nombrePorCorreo(limpio);
  const { salt, password_hash } = await hashearContrasena(contrasena);
  const t = ahora();

  // En una sola tanda: o entra la persona con su pertenencia y la
  // invitación queda gastada, o no entra nada. A medias quedaría una
  // cuenta que no pertenece a ningún espacio —y que al entrar fundaría
  // el suyo propio, vacío, sin que nadie entienda por qué—.
  await db.batch([
    db.prepare("insert into users (id, email, password_hash, salt, created_at) values (?,?,?,?,?)")
      .bind(id, limpio, password_hash, salt, t),
    db.prepare(
      `insert into memberships (user_id, owner_id, rol, nombre, color, solo_lectura, clientes, created_at)
       values (?,?,?,?,?,?,?,?)`,
    ).bind(id, inv.ownerId, inv.rol, visible, colorDeNombre(visible), inv.soloLectura ? 1 : 0, inv.clientes ?? null, t),
    db.prepare("update invitaciones set aceptada_at = ? where id = ? and aceptada_at is null")
      .bind(t, inv.id),
  ]);

  const bruto2 = testigo(32);
  await db
    .prepare("insert into sessions (token_hash, user_id, created_at, expires_at, user_agent) values (?,?,?,?,?)")
    .bind(await sha256(bruto2), id, t, enHoras(HORAS_SESION), String(userAgent).slice(0, 300))
    .run();

  return {
    testigo: bruto2,
    // Leído de la base: así trae también lo del espacio (su zona, lo apagado, si es una empresa) sin recargar.
    usuario: await perfilDeUsuario(db, id, limpio),
  };
}

/**
 * Crea una cuenta con SU PROPIO espacio: el alta de una empresa (worker/lib/plataforma.js, `aceptarAlta`). Igual que
 * aceptar una invitación —mismas reglas de correo y contraseña, la sesión abierta al terminar— pero la persona funda
 * su espacio (`owner_id` = su id, administradora) en vez de entrar en el de otro. Nace vacío: nada de otro espacio se
 * copia ni se ve. `tambien(id)`: sentencias que van en la MISMA tanda (el plan de la empresa).
 */
export async function crearCuentaConEspacio(db, { email, contrasena, nombre, userAgent = "", tambien = () => [] }) {
  const limpio = String(email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(limpio)) throw new Error("Ese correo no es válido.");
  if (String(contrasena ?? "").length < MIN_CONTRASENA) {
    throw new Error(`La contraseña debe tener ${MIN_CONTRASENA} caracteres como mínimo.`);
  }
  const yaExiste = await db.prepare("select id from users where email = ?").bind(limpio).first();
  if (yaExiste) throw new Error("Ya hay una cuenta con ese correo. Entra con ella.");

  const id = uuid();
  const visible = String(nombre ?? "").trim().slice(0, 60) || nombrePorCorreo(limpio);
  const { salt, password_hash } = await hashearContrasena(contrasena);
  const t = ahora();
  const bruto = testigo(32);
  // En una tanda: la persona, su espacio y su sesión, o nada (a medias quedaría una cuenta sin espacio).
  await db.batch([
    db.prepare("insert into users (id, email, password_hash, salt, created_at) values (?,?,?,?,?)")
      .bind(id, limpio, password_hash, salt, t),
    db.prepare("insert into memberships (user_id, owner_id, rol, nombre, color, created_at) values (?,?,'admin',?,?,?)")
      .bind(id, id, visible, colorDeNombre(visible), t),
    db.prepare("insert into sessions (token_hash, user_id, created_at, expires_at, user_agent) values (?,?,?,?,?)")
      .bind(await sha256(bruto), id, t, enHoras(HORAS_SESION), String(userAgent).slice(0, 300)),
    ...tambien(id),
  ]);
  return {
    testigo: bruto,
    usuario: comoPerfil(id, limpio, { owner_id: id, rol: "admin", nombre: visible, color: colorDeNombre(visible) }),
  };
}

/**
 * Un color estable por nombre.
 *
 * Estable y no aleatorio para que la misma persona tenga siempre el
 * mismo punto de color en la presencia: si cambiara entre sesiones, el
 * color dejaría de servir para reconocer a nadie.
 */
export function colorDeNombre(nombre) {
  const paleta = ["#1E90FF", "#F5A623", "#22C55E", "#A855F7", "#EF4444", "#14B8A6", "#EC4899", "#F59E0B"];
  let suma = 0;
  for (const c of String(nombre)) suma = (suma + c.codePointAt(0)) % 4096;
  return paleta[suma % paleta.length];
}

/**
 * Saca a alguien del espacio.
 *
 * Borra la CUENTA, no sólo la pertenencia. Dejar la cuenta viva sin
 * pertenencia sería peor que borrarla: al volver a entrar, la
 * resolución de espacio la trataría como un administrador sin sitio y le
 * fundaría un espacio propio y vacío. La persona vería una aplicación
 * que funciona y no tiene nada dentro, y nadie sabría por qué.
 *
 * El borrado arrastra sus sesiones en cascada. NO arrastra ningún dato
 * de la agencia: los clientes y calendarios llevan en `owner_id` el id
 * del espacio —el del administrador que lo fundó—, nunca el de quien
 * fue invitado. Por eso se rechaza expulsar al fundador: ahí la cascada
 * sí se llevaría el espacio entero.
 */
export async function expulsarDelEspacio(db, ownerId, userId) {
  if (userId === ownerId) throw new Error("No se puede sacar a quien fundó el espacio.");
  const fila = await db
    .prepare("select user_id from memberships where user_id = ? and owner_id = ?")
    .bind(userId, ownerId)
    .first();
  if (!fila) return 0;
  // Borra la cuenta: sus sesiones y su pertenencia se van en cascada.
  // Ningún cliente ni calendario cuelga de ella (ver arriba).
  const { meta } = await db.prepare("delete from users where id = ?").bind(userId).run();
  return meta?.changes ?? 0;
}

// ------------------------------------------------------------
// Conectar Claude (MCP): OAuth 2.1 con PKCE
//
// Claude se registra solo (RFC 7591), abre la pantalla de permiso de la
// aplicación con la sesión de siempre, y cambia el código por un token
// atado a ESA persona y a SU espacio. Vive aquí porque es lo mismo que
// una sesión: define quién es quien llama. Como en `sessions`, sólo se
// guardan huellas.
// ------------------------------------------------------------

export const MINUTOS_CODIGO_MCP = 10;
export const HORAS_ACCESO_MCP = 1;
export const DIAS_RENOVACION_MCP = 90;

/** Una URI de vuelta aceptable: https, o http sólo en la propia máquina. */
export function uriDeVueltaValida(uri) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    return u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
  } catch { return false; }
}

export async function registrarClienteMCP(db, { nombre = "", redirectUris = [] }) {
  const uris = [...new Set((Array.isArray(redirectUris) ? redirectUris : []).map(String))];
  if (!uris.length || uris.length > 10 || !uris.every(uriDeVueltaValida)) return null;
  const id = `mcp_${testigo(16)}`;
  await db.prepare("insert into mcp_clientes (id, nombre, redirect_uris, created_at) values (?,?,?,?)")
    .bind(id, String(nombre).slice(0, 120), JSON.stringify(uris), ahora()).run();
  return { id, nombre: String(nombre).slice(0, 120), redirectUris: uris };
}

export async function clienteMCP(db, id) {
  const f = await db.prepare("select id, nombre, redirect_uris from mcp_clientes where id = ?").bind(String(id ?? "")).first();
  if (!f) return null;
  let uris = [];
  try { uris = JSON.parse(f.redirect_uris); } catch { /* vacío */ }
  return { id: f.id, nombre: f.nombre, redirectUris: uris };
}

/** El código de un solo uso que vuelve a Claude tras el permiso. */
export async function crearCodigoMCP(db, { clienteId, usuario, redirectUri, reto }) {
  const bruto = testigo(24);
  await db.prepare("insert into mcp_codigos (codigo_hash, owner_id, user_id, cliente_id, redirect_uri, reto, expira, created_at) values (?,?,?,?,?,?,?,?)")
    .bind(await sha256(bruto), usuario.ownerId, usuario.id, clienteId, redirectUri, reto, enHoras(MINUTOS_CODIGO_MCP / 60), ahora()).run();
  return bruto;
}

async function retoS256(verificador) {
  const huella = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
  return btoa(String.fromCharCode(...new Uint8Array(huella))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function emitirTokensMCP(db, { ownerId, userId, clienteId, id = null }) {
  const acceso = testigo(32);
  const renovacion = testigo(32);
  const valores = [await sha256(acceso), await sha256(renovacion), enHoras(HORAS_ACCESO_MCP)];
  if (id) {
    await db.prepare("update mcp_tokens set acceso_hash = ?, renovacion_hash = ?, expira = ?, usado_at = ? where id = ?")
      .bind(...valores, ahora(), id).run();
  } else {
    await db.prepare("insert into mcp_tokens (id, owner_id, user_id, cliente_id, acceso_hash, renovacion_hash, expira, created_at) values (?,?,?,?,?,?,?,?)")
      .bind(uuid(), ownerId, userId, clienteId, ...valores, ahora()).run();
  }
  return { access_token: acceso, token_type: "Bearer", expires_in: HORAS_ACCESO_MCP * 3600, refresh_token: renovacion };
}

/**
 * Código → tokens. Se borra al leerlo, valga o no: un código sólo sirve
 * una vez, y uno robado que llega segundo no encuentra nada.
 */
export async function canjearCodigoMCP(db, { codigo, clienteId, redirectUri, verificador }) {
  const huella = await sha256(String(codigo ?? ""));
  const f = await db.prepare("select * from mcp_codigos where codigo_hash = ?").bind(huella).first();
  if (!f) return null;
  await db.prepare("delete from mcp_codigos where codigo_hash = ?").bind(huella).run();
  if (f.expira <= ahora() || f.cliente_id !== clienteId || f.redirect_uri !== redirectUri) return null;
  if (!verificador || (await retoS256(String(verificador))) !== f.reto) return null;
  return emitirTokensMCP(db, { ownerId: f.owner_id, userId: f.user_id, clienteId });
}

/** Renovar: el de renovación se rota en cada uso, y vence si pasa mucho sin usarse. */
export async function renovarTokenMCP(db, { renovacion, clienteId }) {
  const f = await db.prepare("select id, cliente_id, usado_at, created_at from mcp_tokens where renovacion_hash = ?")
    .bind(await sha256(String(renovacion ?? ""))).first();
  if (!f || f.cliente_id !== clienteId) return null;
  const ultimo = Date.parse(f.usado_at ?? f.created_at);
  if (Date.now() - ultimo > DIAS_RENOVACION_MCP * 86_400_000) return null;
  return emitirTokensMCP(db, { id: f.id });
}

/** Quién llama al MCP, por su token. La misma forma que `usuarioDeLaPeticion`. */
export async function usuarioDeTokenMCP(db, bruto) {
  if (!bruto) return null;
  const fila = await db
    .prepare(
      `select t.id as token_id, u.id, u.email, m.owner_id, m.rol, m.nombre, m.color, m.solo_lectura, m.clientes, m.puede_lanzar,
              exists (select 1 from plataforma_duenos p where p.user_id = u.id) as plataforma,
              (select f.apagadas from plataforma_funciones f where f.id = m.owner_id) as fun_apagadas,
              (select f.modelos from plataforma_funciones f where f.id = m.owner_id) as fun_modelos,
              (select z.zona_horaria from ajustes_espacio z where z.id = m.owner_id) as zona_horaria,
              (select z.pais from ajustes_espacio z where z.id = m.owner_id) as pais,
              (select pl.estado from plataforma_planes pl where pl.owner_id = m.owner_id) as estado_plan,
              ${EMPRESA_DE('m.owner_id')} as empresa
         from mcp_tokens t
         join users u on u.id = t.user_id
         join memberships m on m.user_id = u.id and m.owner_id = t.owner_id
        where t.acceso_hash = ? and t.expira > ?`,
    )
    .bind(await sha256(bruto), ahora())
    .first();
  if (!fila) return null;
  await db.prepare("update mcp_tokens set usado_at = ? where id = ?").bind(ahora(), fila.token_id).run();
  return comoPerfil(fila.id, fila.email, fila);
}
