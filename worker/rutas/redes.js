// ============================================================
// Redes sociales: conectar, asignar cuentas y publicar
//
//   /api/redes/estado             Qué hay conectado y qué cuentas
//   /api/redes/meta/conectar      Al consentimiento de Facebook (admin)
//   /api/redes/meta/callback      La vuelta — SIN sesión, ver abajo
//   /api/redes/meta/sincronizar   Releer páginas e Instagram (admin)
//   /api/redes/meta/desconectar   Quitar la conexión (admin)
//   /api/redes/cuentas/:id        Asignar una cuenta a un cliente
//   /api/redes/postpeer/*         TikTok por PostPeer: llave, conectar y vincular
//   /api/webhooks/postpeer        Lo que avisa PostPeer — SIN sesión, firmado
//   /api/publicar                 La cola: listar, programar, cancelar, reintentar
//   /api/medio-publico/:t/:nombre Lo que Meta descarga — SIN sesión, firmado
//
// LA VUELTA DEL OAUTH VA SIN SESIÓN, igual que la de Drive: la identidad
// viaja en el `state` firmado y atado a la cookie `__Host-meta-oauth` de
// la pestaña que lo pidió. Sin la cookie, un enlace de conexión reenviado
// conectaría la cuenta de Facebook de otra persona al espacio de quien lo
// generó.
// ============================================================

import { json, error, cuerpo, noEncontrado, rangoServido } from "../lib/respuesta.js";
import { crearAcceso, colaPorPostPeer } from "../lib/acceso.js";
import { difundir, firma } from "../lib/vivo.js";
import { ahora, testigo, igualSeguro } from "../lib/ids.js";
import {
  COOKIE_META, metaConfigurado, urlVueltaMeta, firmarEstadoMeta, leerEstadoMeta, urlConsentimientoMeta,
  canjearCodigoMeta, cifrarMeta, descifrarMeta, graph, sincronizarCuentasMeta, mensajeMeta, claveDeMedioPublico,
  permisosConcedidos, permisosQueFaltan, PERMISOS_EXTRA_META,
} from "../lib/meta.js";
import { aprobadasDelEspacio } from "../../src/lib/aprobacion.js";
import { programar, programarLote, procesarPublicacion, filaPublica, filaConResumen, ErrorPublicar, aplicarAvisoPostPeer, comprobarEnPostPeer } from "../lib/publicador.js";
import {
  postpeerConfigurado, comprobarLlave, crearPerfil, urlConexion, cuentasDeRed, infoCreador, mensajePostPeer,
  leerPublicacion, firmaWebhook, marcaEnMs, DESFASE_MAX_MS, redPostPeer, REDES_POSTPEER,
} from "../lib/postpeer.js";
import { youtubeConfigurado, urlVueltaYouTube, extraCuentaYouTube } from "../lib/youtube.js";
import { rutaLotes } from "../lib/programarServidor.js";
import { borrarDeInstagram } from "../lib/borrarDeRed.js";
import { despertar } from "../lib/despertar.js";
import { DELEGADA, cuentaEnOtroEspacio, leerAyuda } from "../lib/plataforma.js";

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };

/**
 * «Publicar ahora» y «Reintentar» (4-dic-2026): lo publica la BOMBA del espacio (su Durable Object), no esta petición.
 * Con `waitUntil` la petición sólo tiene 30 s después de responder, y subir un video a Facebook o mandarlo a PostPeer
 * tarda más: se cortaba a medias («no llegó respuesta») y el reintento lo subía otra vez. Sin la bomba (tests, local),
 * como antes.
 */
async function enLaBomba(env, ctx, ownerId, ids) {
  if (env.HUB) {
    await despertar(env, ownerId);
    return;
  }
  const tarea = Promise.all(ids.map((id) => procesarPublicacion(env, { id, owner_id: ownerId })));
  if (ctx?.waitUntil) ctx.waitUntil(tarea); else await tarea;
}

const cuentaPublica = (c) => ({
  id: c.id, red: c.red, externoId: c.externo_id, nombre: c.nombre, usuario: c.usuario,
  avatar: c.avatar, paginaId: c.pagina_id, clientId: c.client_id, actualizada: c.updated_at,
  // TikTok: por PostPeer, o de la app anterior (que ya no publica).
  ...(c.red === "tiktok" ? { via: leerJSON(c.datos, {})?.via === "postpeer" ? "postpeer" : "anterior" } : {}),
  // YouTube: por PostPeer (desde que Juan conectó su canal allí) o por la conexión propia de Google.
  ...(c.red === "youtube" ? { via: leerJSON(c.datos, {})?.via === "postpeer" ? "postpeer" : "google" } : {}),
  ...(c.red === "youtube" ? extraCuentaYouTube(c) : {}),
  // Instagram: por Meta (lo normal) o por PostPeer (la excepción de una cuenta sin página de Facebook).
  ...(c.red === "instagram" ? { via: leerJSON(c.datos, {})?.via === "postpeer" ? "postpeer" : "meta" } : {}),
});

// ------------------------------------------------------------
// Sin sesión
// ------------------------------------------------------------

/** GET /api/redes/meta/callback */
export async function rutaMetaCallback(req, env) {
  const url = new URL(req.url);
  let vuelta = null; // la de PERMISOS_EXTRA_META, si se pidieron permisos de una función
  const volver = (resultado, motivo = "") => {
    const destino = new URL(vuelta ?? "/ajustes", url.origin);
    destino.searchParams.set("meta", resultado);
    if (motivo) destino.searchParams.set("motivo", motivo.slice(0, 200));
    if (!vuelta) destino.hash = "integraciones";
    return new Response(null, {
      status: 302,
      headers: {
        Location: destino.toString(),
        "Set-Cookie": `${COOKIE_META}=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
        "Cache-Control": "no-store",
      },
    });
  };

  if (!metaConfigurado(env)) return volver("error", "Falta configurar Meta en el servidor.");
  if (url.searchParams.get("error")) {
    return volver("error", url.searchParams.get("error_reason") === "user_denied" ? "Cancelaste el permiso en Facebook." : url.searchParams.get("error_description") || "Facebook no dio permiso.");
  }

  const estado = await leerEstadoMeta(env, url.searchParams.get("state"));
  vuelta = PERMISOS_EXTRA_META[estado?.para]?.vuelta ?? null;
  const cookie = new RegExp(`(?:^|;\\s*)${COOKIE_META}=([^;]+)`).exec(req.headers.get("Cookie") ?? "")?.[1];
  if (!estado || !cookie || cookie !== estado.nonce) {
    return volver("error", "El enlace de conexión caducó o no salió de esta pestaña. Vuelve a pulsar «Conectar».");
  }

  const acceso = crearAcceso(env.DB, estado.ownerId);
  let total;
  try {
    const { token, expira } = await canjearCodigoMeta(env, req, url.searchParams.get("code") ?? "");
    const yo = await graph(env, token, "/me", { params: { fields: "id,name" } });
    const permisos = await permisosConcedidos(env, token);
    const previa = await acceso.leerUno("integracion_meta", { id: estado.ownerId });
    await acceso.guardar("integracion_meta", {
      id: estado.ownerId,
      usuario_meta: yo.id ?? "",
      nombre: yo.name ?? "",
      token_cifrado: await cifrarMeta(env, token),
      expira,
      // La cola publica sin una petición delante: necesita saber en qué
      // dirección están los medios que Meta tiene que descargar.
      origen: url.origin,
      conectado_por: estado.userId ?? null,
      permisos: permisos ? JSON.stringify(permisos) : null,
      // Conectar su propio Meta deja de ser la conexión DELEGADA del portafolio (0091): el upsert sólo toca las
      // columnas que se le dan, así que hay que decirlo, o seguiría pidiendo el token de la agencia.
      delegada_de: null,
      created_at: previa?.created_at ?? ahora(),
      updated_at: ahora(),
    });
    total = await sincronizarCuentasMeta(env, acceso, token);
  } catch (e) {
    return volver("error", mensajeMeta(e));
  }
  difundir(env, estado.ownerId, { tipo: "ajustes", por: { userId: estado.userId, nombre: "Meta", color: "#1877F2" } });
  return volver("ok", total ? "" : "Conectado, pero no llegó ninguna página. Revisa que tu usuario administre las páginas de los clientes.");
}

/**
 * GET|HEAD /api/medio-publico/<testigo>/<nombre>
 *
 * Lo que Meta y PostPeer descargan al publicar. Sólo abre el archivo que
 * dice el testigo firmado, y sólo tres días. Nada se ejecuta en este
 * origen: imagen o video, con `nosniff` y `sandbox`.
 *
 * HEAD y `Range` (206) también: PostPeer pregunta el TAMAÑO del video con
 * un HEAD antes de subirlo a YouTube, y sin él contestaba el 401 de las
 * rutas con sesión → «Could not determine video file size» (26-nov-2026).
 */
export async function rutaMedioPublico(req, env, partes) {
  const clave = await claveDeMedioPublico(env, partes[1] ?? "");
  if (!clave) return noEncontrado("Archivo");
  const cabeza = req.method === "HEAD";
  const rango = req.headers.get("Range") ?? "";
  let objeto;
  try {
    objeto = cabeza ? await env.MEDIA.head(clave) : await env.MEDIA.get(clave, /^bytes=/.test(rango) ? { range: req.headers } : undefined);
  } catch {
    // Un rango que no existe (más allá del final): R2 lanza.
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */*" } });
  }
  if (!objeto) return noEncontrado("Archivo");
  const tipo = objeto.httpMetadata?.contentType ?? "";
  if (!/^(image\/(jpeg|png|webp|gif)|video\/)/.test(tipo)) {
    Promise.resolve(objeto.body?.cancel?.()).catch(() => {});
    return noEncontrado("Archivo");
  }
  const cabeceras = new Headers({
    "Content-Type": tipo,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
  });
  if (objeto.httpEtag) cabeceras.set("ETag", objeto.httpEtag);
  const trozo = !cabeza && rango && objeto.range ? rangoServido(objeto.range, objeto.size) : null;
  if (trozo) {
    cabeceras.set("Content-Range", `bytes ${trozo.inicio}-${trozo.fin}/${objeto.size}`);
    cabeceras.set("Content-Length", String(trozo.fin - trozo.inicio + 1));
    return new Response(objeto.body, { status: 206, headers: cabeceras });
  }
  if (Number.isFinite(objeto.size)) cabeceras.set("Content-Length", String(objeto.size));
  return new Response(cabeza ? null : objeto.body, { headers: cabeceras });
}

// ------------------------------------------------------------
// Con sesión
// ------------------------------------------------------------

export async function rutasRedes(req, env, { acceso, usuario, partes, metodo }) {
  const [, grupo, accion] = partes;
  const esAdmin = usuario?.rol === "admin";

  if (grupo === "estado" && metodo === "GET") {
    const fila = metaConfigurado(env) ? await acceso.leerUno("integracion_meta", { id: acceso.ownerId }) : null;
    const cuentas = await acceso.leer("cuentas_sociales", {}, "red asc, nombre asc");
    return json({
      // Una empresa de la plataforma: la pantalla no le enseña los pasos de Cloudflare, Google Cloud ni la app de Meta.
      ...(usuario.empresa ? { empresa: true, portafolio: (await leerAyuda(env.DB)).portafolio } : {}),
      meta: {
        configurado: metaConfigurado(env),
        conectado: Boolean(fila),
        // Por el portafolio de la agencia (Fase 3): las cuentas las asigna ella y aquí no se releen de Meta.
        delegada: Boolean(fila?.delegada_de),
        nombre: fila?.nombre ?? "",
        expira: fila?.expira ?? null,
        desde: fila?.updated_at ?? null,
        redireccion: urlVueltaMeta(req),
        // Lo que el token lleva de verdad, y lo que falta (null = no se sabe:
        // conectado antes de apuntarlo; «Actualizar cuentas» lo averigua).
        permisos: fila?.permisos ? JSON.parse(fila.permisos) : null,
        faltan: fila?.permisos ? permisosQueFaltan(JSON.parse(fila.permisos)) : null,
      },
      tiktok: {
        configurado: postpeerConfigurado(env),
        webhook: Boolean(env.POSTPEER_WEBHOOK_SECRET),
        urlWebhook: `${new URL(req.url).origin}/api/webhooks/postpeer`,
      },
      youtube: { configurado: youtubeConfigurado(env), redireccion: urlVueltaYouTube(new URL(req.url).origin) },
      // Un TikTok de la app anterior ya no publica: para la pantalla, no es de nadie.
      cuentas: cuentas.map(cuentaPublica).map((c) => (c.red === "tiktok" && c.via !== "postpeer" ? { ...c, clientId: null } : c)),
    });
  }

  if (grupo === "meta" && accion === "conectar" && metodo === "GET") {
    if (!esAdmin) return error("Sólo el administrador conecta Meta", 403);
    if (!metaConfigurado(env)) return error("Falta configurar META_APP_ID y META_APP_SECRET en el Worker", 503);
    const nonce = testigo(16);
    // `?para=bandeja` o `?para=anuncios`: además de lo de siempre, los permisos con revisión de esa función.
    const para = new URL(req.url).searchParams.get("para");
    const extra = Object.hasOwn(PERMISOS_EXTRA_META, para ?? "") ? PERMISOS_EXTRA_META[para] : null;
    // Con el inicio de sesión para empresas los permisos salen de una CONFIGURACIÓN: la de esa función.
    if (extra && env.META_CONFIG_ID && !env[extra.config]) {
      return error(`Falta ${extra.config} en el Worker: con el inicio de sesión para empresas, estos permisos van en su propia configuración (ver DEPLOY.md).`, 503);
    }
    const state = await firmarEstadoMeta(env, { ownerId: acceso.ownerId, userId: usuario.id, nonce, ...(extra ? { para } : {}) });
    return new Response(null, {
      status: 302,
      headers: {
        Location: urlConsentimientoMeta(env, req, state, extra),
        "Set-Cookie": `${COOKIE_META}=${nonce}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (grupo === "meta" && accion === "sincronizar" && metodo === "POST") {
    if (!esAdmin) return error("Sólo el administrador actualiza las cuentas de Meta", 403);
    const fila = await acceso.leerUno("integracion_meta", { id: acceso.ownerId });
    if (!fila) return error("Meta no está conectado", 409);
    // Releer /me/accounts con el token de la agencia traería TODAS sus páginas a este espacio.
    if (fila.delegada_de) return error(DELEGADA, 409);
    try {
      const token = await descifrarMeta(env, fila.token_cifrado);
      const total = await sincronizarCuentasMeta(env, acceso, token);
      const permisos = await permisosConcedidos(env, token);
      await acceso.actualizar("integracion_meta", { id: acceso.ownerId }, {
        origen: new URL(req.url).origin, updated_at: ahora(), ...(permisos ? { permisos: JSON.stringify(permisos) } : {}),
      });
      difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
      return json({ ok: true, total });
    } catch (e) {
      return error(mensajeMeta(e), 502);
    }
  }

  if (grupo === "meta" && accion === "desconectar" && metodo === "POST") {
    if (!esAdmin) return error("Sólo el administrador desconecta Meta", 403);
    const fila = await acceso.leerUno("integracion_meta", { id: acceso.ownerId });
    // Delegada: no hay token de persona en esta fila, y el de la agencia NO se revoca desde una empresa (le quitaría el
    // permiso a toda la agencia). Se quita la conexión de este espacio y sus copias, nada más.
    if (fila?.delegada_de) {
      await acceso.borrar("integracion_meta", { id: acceso.ownerId });
      for (const c of await acceso.leer("cuentas_anuncios")) await acceso.borrar("cuentas_anuncios", { id: c.id });
    } else if (fila) {
      try {
        await graph(env, await descifrarMeta(env, fila.token_cifrado), "/me/permissions", { metodo: "DELETE" });
      } catch { /* se borra igual */ }
      await acceso.borrar("integracion_meta", { id: acceso.ownerId });
    }
    // Los Instagram por PostPeer no dependen de Meta: se quedan (son los únicos sin página).
    for (const c of await acceso.leer("cuentas_sociales", { red: "instagram" })) {
      if (leerJSON(c.datos, {})?.via !== "postpeer") await acceso.borrar("cuentas_sociales", { id: c.id });
    }
    await acceso.borrar("cuentas_sociales", { red: "facebook" });
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json({ ok: true });
  }

  // ---- TikTok, por PostPeer: una cuenta por cliente ----
  // ¿Vale la llave? Lo primero que se prueba al configurarlo.
  if (grupo === "postpeer" && accion === "llave" && metodo === "GET") {
    if (!postpeerConfigurado(env)) return error("Falta POSTPEER_API_KEY en el Worker", 503);
    try {
      await comprobarLlave(env);
      return json({ ok: true });
    } catch (e) {
      return error(mensajePostPeer(e), 502);
    }
  }

  // Conectar: el perfil del cliente en PostPeer (se crea la primera vez y
  // el navegador lo recuerda) y la dirección donde se autoriza su TikTok.
  // Hay que entrar con la cuenta DEL CLIENTE.
  if (grupo === "postpeer" && accion === "conectar" && metodo === "POST") {
    if (!postpeerConfigurado(env)) return error("Falta POSTPEER_API_KEY en el Worker", 503);
    const { clientId, profileId, red: pedida } = (await cuerpo(req)) ?? {};
    const red = redPostPeer(pedida);
    const cliente = await acceso.leerUno("clients", { id: clientId });
    if (!cliente) return noEncontrado("Cliente");
    try {
      // Una empresa: SU perfil sale de D1, no del navegador (0095). La llave de PostPeer es una para todos, y aceptar
      // el perfil que venga en la petición dejaría conectar cuentas en el de otra empresa.
      if (usuario.empresa) {
        let suyo = (await acceso.leer("postpeer_perfiles", { client_id: cliente.id }, "created_at asc", 1))[0]?.id;
        if (!suyo) {
          suyo = await crearPerfil(env, `${usuario.empresa.nombre} · ${cliente.name}`.slice(0, 80));
          await acceso.guardar("postpeer_perfiles", { id: suyo, client_id: cliente.id, created_at: ahora() });
        }
        return json({ url: await urlConexion(env, suyo, red), profileId: suyo, red });
      }
      const perfil = typeof profileId === "string" && profileId.trim() ? profileId.trim() : await crearPerfil(env, cliente.name);
      return json({ url: await urlConexion(env, perfil, red), profileId: perfil, red });
    } catch (e) {
      return error(mensajePostPeer(e), 502);
    }
  }

  // Vincular: con el TikTok ya autorizado en PostPeer, esa cuenta pasa a
  // ser la del cliente. Por su perfil (la que haya en él) o por el id
  // pegado a mano, que se comprueba preguntándole a PostPeer por ella.
  if (grupo === "postpeer" && accion === "vincular" && metodo === "POST") {
    if (!postpeerConfigurado(env)) return error("Falta POSTPEER_API_KEY en el Worker", 503);
    const { clientId, profileId: perfilPedido = null, accountId = null, red: pedida } = (await cuerpo(req)) ?? {};
    const red = redPostPeer(pedida);
    const nombreRed = REDES_POSTPEER[red];
    const cliente = await acceso.leerUno("clients", { id: clientId });
    if (!cliente) return noEncontrado("Cliente");
    // Una empresa sólo vincula lo que cuelga de SU perfil: ni otro perfil, ni un id pegado que no esté en él, ni la
    // lista de cuentas de los demás en un mensaje de error.
    let profileId = perfilPedido;
    if (usuario.empresa) {
      profileId = (await acceso.leer("postpeer_perfiles", { client_id: cliente.id }, "created_at asc", 1))[0]?.id ?? null;
      if (!profileId) return error(`Primero pulsa «Conectar» y da el permiso con la cuenta de ${nombreRed} de tu marca.`, 409);
    }
    let elegida;
    try {
      if (usuario.empresa) {
        const suyas = await cuentasDeRed(env, profileId, red);
        if (!suyas.length) return error(`Todavía no llegó tu ${nombreRed}. Termina el permiso en la pestaña que se abrió y vuelve a pulsar.`, 409);
        elegida = accountId ? suyas.find((c) => c.id === String(accountId).trim()) : suyas.length === 1 ? suyas[0] : null;
        if (!elegida) return error(`Escoge cuál de tus cuentas de ${nombreRed}: ${suyas.map((c) => `${c.usuario || c.nombre || "sin nombre"}: ${c.id}`).join("; ")}.`, 409);
        if (await cuentaEnOtroEspacio(env.DB, { ownerId: acceso.ownerId, red, externoId: elegida.id })) {
          return error("Esa cuenta ya está conectada en otro calendario. Escríbenos si es tuya.", 409);
        }
      } else if (accountId) {
        const id = String(accountId).trim();
        if (!/^[\w.:-]{1,200}$/.test(id)) return error("Ese id no parece de una cuenta de PostPeer.");
        if (red !== "tiktok") {
          // YouTube e Instagram no tienen «creator-info»: se busca entre las integraciones de la cuenta de PostPeer.
          const todas = await cuentasDeRed(env, null, red);
          const hallada = todas.find((c) => c.id === id);
          if (!hallada) return error(`PostPeer no tiene ninguna cuenta de ${nombreRed} con el id ${id}. Los que tiene: ${todas.map((c) => `${c.nombre || c.usuario || "sin nombre"}: ${c.id}`).join("; ") || "ninguno"}.`, 404);
          elegida = hallada;
        } else {
          const info = await infoCreador(env, id);
          elegida = { id, usuario: info.usuario, nombre: info.nombre };
        }
      } else {
        // Sin perfil: los de toda la cuenta de PostPeer (el canal pudo conectarse desde su panel).
        const lista = await cuentasDeRed(env, typeof profileId === "string" && profileId ? profileId : null, red);
        if (!lista.length) return error(`PostPeer todavía no tiene un ${nombreRed} conectado${profileId ? " para este cliente" : ""}. Termina el permiso en la pestaña de PostPeer y vuelve a pulsar.`, 409);
        if (lista.length > 1) {
          return error(`Hay ${lista.length} cuentas de ${nombreRed} en PostPeer (${lista.map((c) => `${c.usuario || c.nombre || "sin nombre"}: ${c.id}`).join("; ")}). Pega el id de la buena.`, 409);
        }
        elegida = lista[0];
      }
    } catch (e) {
      return error(mensajePostPeer(e), 502);
    }
    const id = `${acceso.ownerId}:${red}:${elegida.id}`;
    const previa = await acceso.leerUno("cuentas_sociales", { id });
    // Una cuenta de cada red por cliente: la que ocupaba el sitio (la de la app anterior, o el YouTube por Google) queda libre.
    for (const o of await acceso.leer("cuentas_sociales", { client_id: cliente.id, red })) {
      if (o.id !== id) await acceso.actualizar("cuentas_sociales", { id: o.id }, { client_id: null, updated_at: ahora() });
    }
    const fila = {
      id, red, externo_id: elegida.id, nombre: elegida.nombre ?? "", usuario: elegida.usuario ?? "", avatar: red === "instagram" ? elegida.avatar ?? "" : "",
      pagina_id: null, token_cifrado: null, refresh_cifrado: null, expira: null, client_id: cliente.id,
      // `origen`: la cola manda a PostPeer la dirección firmada del video, y no tiene petición delante para saber el dominio.
      datos: JSON.stringify({ via: "postpeer", profileId: profileId || leerJSON(previa?.datos, {})?.profileId || null, origen: new URL(req.url).origin }),
      created_at: previa?.created_at ?? ahora(), updated_at: ahora(),
    };
    await acceso.guardar("cuentas_sociales", fila);
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json(cuentaPublica(fila));
  }

  // Quitarla de la aplicación. En PostPeer sigue conectada: se quita desde su panel. Un Instagram sólo si es de PostPeer:
  // los de Meta se van al desconectar Meta.
  if ((grupo === "tiktok" || grupo === "postpeer") && accion === "desconectar" && metodo === "POST") {
    const { cuentaId } = (await cuerpo(req)) ?? {};
    const cuenta = await acceso.leerUno("cuentas_sociales", { id: cuentaId });
    if (!cuenta || !(cuenta.red === "tiktok" || (["instagram", "youtube"].includes(cuenta.red) && leerJSON(cuenta.datos, {})?.via === "postpeer"))) return noEncontrado("Cuenta");
    await acceso.borrar("cuentas_sociales", { id: cuenta.id });
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json({ ok: true });
  }

  // Asignar una cuenta a un cliente (o dejarla sin cliente con null).
  if (grupo === "cuentas" && accion && metodo === "PUT") {
    const cuenta = await acceso.leerUno("cuentas_sociales", { id: accion });
    if (!cuenta) return noEncontrado("Cuenta");
    const { clientId } = (await cuerpo(req)) ?? {};
    if (clientId && !(await acceso.leerUno("clients", { id: clientId }))) return noEncontrado("Cliente");
    // Una red, una cuenta por cliente: la que ocupaba el sitio queda libre.
    if (clientId) {
      const otras = await acceso.leer("cuentas_sociales", { client_id: clientId, red: cuenta.red });
      for (const o of otras) if (o.id !== cuenta.id) await acceso.actualizar("cuentas_sociales", { id: o.id }, { client_id: null, updated_at: ahora() });
    }
    await acceso.actualizar("cuentas_sociales", { id: cuenta.id }, { client_id: clientId || null, updated_at: ahora() });
    difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(usuario, req) });
    return json(cuentaPublica({ ...cuenta, client_id: clientId || null }));
  }

  return noEncontrado("Ruta");
}

/**
 * El usuario de la cuenta en las publicadas de TikTok e Instagram: para borrar a mano se abre el video, y si no se
 * guardó su enlace, el perfil (src/lib/borrarDeRed.js). Una lectura de las cuentas, sólo si hace falta.
 */
async function conPerfiles(acceso, filas) {
  const hace = (f) => f.estado === "publicada" && (f.red === "tiktok" || f.red === "instagram") && f.cuentaId;
  if (!filas.some(hace)) return filas;
  const usuarios = new Map((await acceso.leer("cuentas_sociales")).map((c) => [c.id, c.usuario ?? ""]));
  return filas.map((f) => (hace(f) && usuarios.get(f.cuentaId) ? { ...f, perfil: usuarios.get(f.cuentaId) } : f));
}

/**
 * /api/publicar
 *
 *   GET  ?calendario=:id       La cola de un calendario (o ?cliente=:id)
 *   POST { calendarId, postId, redes, ahora }
 *   GET  ?todo=1&dias=14       Todo el espacio (la página Programación)
 *   POST /lote { calendarId, postIds }  Programar varias (lo aprobado)
 *   DELETE /:id                Cancelar lo que aún no salió
 *   POST /:id/reintentar       Volver a intentar una que falló
 *   POST /:id/borrar           Borrar de Instagram lo que ya salió (worker/lib/borrarDeRed.js)
 */
export async function rutasPublicar(req, env, { acceso, usuario, partes, metodo, ctx }) {
  // «Programar lo aprobado» en el servidor (prepara en el Container y programa aunque se cierre la pestaña).
  if (partes[1] === "lotes") return rutaLotes(req, env, { acceso, usuario, partes, metodo });
  const [, id, sub] = partes;
  const url = new URL(req.url);

  if (!id && metodo === "GET") {
    const calendario = url.searchParams.get("calendario");
    const cliente = url.searchParams.get("cliente");
    // La página Programación: todo el espacio. Lo pendiente y lo que
    // falló, entero; lo que ya salió, sólo lo de los últimos días.
    // El aviso de la cabecera sólo quiere lo que falló: una lectura corta,
    // que se repite con cada cambio del equipo.
    if (url.searchParams.get("fallidas")) {
      const filas = await acceso.leer("publicaciones_programadas", { estado: "error" }, "programada_para desc");
      return json(filas.map(filaConResumen));
    }
    if (url.searchParams.get("todo")) {
      // Hasta 90 días de lo publicado (la página tiene «Últimos 90 días»), con sus cifras: alcance, vistas e
      // interacciones de la foto de métricas (`metricas_publicacion`, unida por el id de Meta). Lo que aún no se midió
      // va sin cifras.
      const dias = Math.min(90, Math.max(1, Number(url.searchParams.get("dias")) || 14));
      const desde = new Date(Date.now() - dias * 86_400_000).toJSON();
      const filas = (await acceso.leer("publicaciones_programadas", {}, "programada_para asc"))
        .filter((f) => f.estado !== "cancelada" && (f.estado !== "publicada" || (f.publicada_at ?? f.programada_para) >= desde));
      const ids = [...new Set(filas.filter((f) => f.estado === "publicada" && f.externo_id).map((f) => f.externo_id))];
      const medidas = ids.length
        ? await acceso.leerVarios("metricas_publicacion", ["externo_id", "red", "alcance", "vistas", "interacciones"], "externo_id", ids)
        : [];
      const porId = new Map(medidas.map((m) => [`${m.red}:${m.externo_id}`, m]));
      return json(await conPerfiles(acceso, filas.map((f) => {
        const m = f.externo_id ? porId.get(`${f.red}:${f.externo_id}`) : null;
        return { ...filaConResumen(f), ...(m ? { metricas: { alcance: m.alcance, vistas: m.vistas, interacciones: m.interacciones } } : {}) };
      })));
    }
    if (!calendario && !cliente) return error("Falta el calendario o el cliente");
    const filas = await acceso.leer(
      "publicaciones_programadas",
      calendario ? { calendar_id: calendario } : { client_id: cliente },
      "programada_para asc",
    );
    return json(await conPerfiles(acceso, filas.filter((f) => f.estado !== "cancelada").map(filaPublica)));
  }

  if (!id && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    if (!b.calendarId || !b.postId) return error("Falta la publicación");
    // Publicar AL MOMENTO en la cuenta del cliente no tiene vuelta atrás:
    // es de quien administra (docs/propuesta-equipo.md, papeles).
    if (b.ahora && usuario.rol !== "admin") return error("Sólo quien administra puede publicar al momento. Prográmala y sale a su hora.", 403);
    try {
      const filas = await programar(env, acceso, {
        calendarId: String(b.calendarId), postId: String(b.postId),
        redes: Array.isArray(b.redes) ? b.redes.map(String) : null,
        ahoraMismo: Boolean(b.ahora), usuarioId: usuario.id,
      });
      // «Publicar ahora» no espera al cron: arranca en esta misma
      // invocación, después de responder.
      if (b.ahora) await enLaBomba(env, ctx, acceso.ownerId, filas.map((f) => f.id));
      difundir(env, acceso.ownerId, { tipo: "publicacion", calId: b.calendarId, postId: b.postId, por: firma(usuario, req) });
      return json(filas.map(filaPublica), 201);
    } catch (e) {
      if (e instanceof ErrorPublicar) return error(e.message, 422);
      throw e;
    }
  }

  // Lo aprobado de TODO el espacio que espera a la agencia: la pieza
  // aprobada «por programar» (el paso final) y la idea «por producir».
  if (id === "aprobadas" && !sub && metodo === "GET") {
    const [calendarios, aprobaciones, filas, clientes] = await Promise.all([
      acceso.leer("calendars"),
      acceso.leer("approvals"),
      acceso.leer("publicaciones_programadas"),
      acceso.leer("clients"),
    ]);
    return json(aprobadasDelEspacio({
      calendarios, aprobaciones, filas,
      clientes: Object.fromEntries(clientes.map((c) => [c.id, c.name])),
    }));
  }

  // «Programar todo lo aprobado»: varias publicaciones de un calendario.
  if (id === "lote" && !sub && metodo === "POST") {
    const b = (await cuerpo(req)) ?? {};
    if (!b.calendarId || !Array.isArray(b.postIds) || !b.postIds.length) return error("Faltan las publicaciones");
    try {
      const { nuevas, fallidas } = await programarLote(env, acceso, {
        calendarId: String(b.calendarId), postIds: b.postIds, usuarioId: usuario.id,
      });
      if (nuevas.length) difundir(env, acceso.ownerId, { tipo: "publicacion", calId: b.calendarId, por: firma(usuario, req) });
      return json({ programadas: nuevas.map(filaPublica), fallidas });
    } catch (e) {
      if (e instanceof ErrorPublicar) return error(e.message, 422);
      throw e;
    }
  }

  if (!id) return noEncontrado("Ruta");
  const fila = await acceso.leerUno("publicaciones_programadas", { id });
  if (!fila) return noEncontrado("Publicación programada");

  if (!sub && metodo === "DELETE") {
    if (fila.externo_id || fila.estado === "publicada") return error("Ya se publicó: bórrala desde la red si hace falta.", 409);
    const n = await acceso.actualizar("publicaciones_programadas", { id, updated_at: fila.updated_at }, {
      estado: "cancelada", siguiente_intento: null, updated_at: ahora(),
    });
    if (!n) return error("Se está publicando en este momento. Prueba en unos segundos.", 409);
    difundir(env, acceso.ownerId, { tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, por: firma(usuario, req) });
    return json({ ok: true });
  }

  // Borrar de Instagram lo publicado. No tiene vuelta atrás en la cuenta del cliente: es de quien administra, como
  // «Publicar ahora». TikTok (y lo que salió por PostPeer) no se borra desde aquí: la pantalla abre la red.
  if (sub === "borrar" && metodo === "POST") {
    if (usuario.rol !== "admin") return error("Sólo quien administra puede borrar de la red.", 403);
    try {
      await borrarDeInstagram(env, acceso, fila, usuario);
    } catch (e) {
      if (e instanceof ErrorPublicar) return error(e.message, 409);
      throw e;
    }
    difundir(env, acceso.ownerId, { tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, por: firma(usuario, req) });
    return json({ ok: true });
  }

  if (sub === "reintentar" && metodo === "POST") {
    if (fila.estado !== "error") return error("Sólo se reintenta una publicación que falló.", 409);
    // Reintentar es la decisión de una persona: lo apuntado del envío
    // anterior a PostPeer (la guarda contra publicar dos veces) se suelta.
    const carga = leerJSON(fila.carga, {});
    // PostPeer: ANTES de volver a mandar, se pregunta qué hay en la cuenta (publicador.js, `comprobarEnPostPeer`). Lo que
    // se dio por fallido muchas veces SÍ salió, y reintentarlo lo publicaba dos veces. Si PostPeer no contesta, no se manda.
    let comprobada;
    try {
      comprobada = await comprobarEnPostPeer(env, acceso, fila);
    } catch (e) {
      return error(
        `No se pudo comprobar en PostPeer si ya había salido (${e?.message ?? e}). No se volvió a mandar, para no publicarla dos veces: ` +
        "mira el perfil y, si no está, dale otra vez a Reintentar en unos minutos.", 502,
      );
    }
    const yaEsta = comprobada?.lectura;
    if (yaEsta && yaEsta.estado !== "fallida" && yaEsta.postId) {
      const publicada = yaEsta.estado === "publicada";
      carga.postpeer = { ...(carga.postpeer ?? {}), enviadoAt: carga.postpeer?.enviadoAt ?? ahora(), desde: ahora(), estado: yaEsta.estadoPostPeer };
      carga.aviso = [carga.aviso, publicada
        ? "Al reintentar se vio que ya había salido (PostPeer la tenía publicada): no se volvió a mandar."
        : "Al reintentar se vio que PostPeer ya la tenía en camino: no se volvió a mandar, se sigue esa."].filter(Boolean).join(" ");
      await acceso.actualizar("publicaciones_programadas", { id }, publicada
        ? { estado: "publicada", externo_id: yaEsta.postId, contenedor_id: yaEsta.postId, enlace: yaEsta.enlace, error: null, siguiente_intento: null, publicada_at: ahora(), carga: JSON.stringify(carga), updated_at: ahora() }
        : { estado: "programada", intentos: 0, error: null, siguiente_intento: null, contenedor_id: yaEsta.postId, programada_para: ahora(), carga: JSON.stringify(carga), updated_at: ahora() });
      if (!publicada) await enLaBomba(env, ctx, acceso.ownerId, [id]);
      difundir(env, acceso.ownerId, { tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, por: firma(usuario, req) });
      return json({ ok: true, yaPublicada: publicada, enCurso: !publicada, enlace: yaEsta.enlace || "" });
    }
    // PostPeer: si se mandó y nunca llegó respuesta, NO se sabe si la tiene → se vuelve a mandar con LA MISMA clave
    // contra duplicados (si la tenía, PostPeer devuelve la original y no publica otra). Sólo tras un fallo CLARO
    // (PostPeer dijo que falló) va con clave nueva: con la misma devolvería ese fallo para siempre.
    // Si PostPeer la tiene como FALLIDA, con la misma clave devolvería ese fallo: va con clave nueva.
    const sinSaber = Boolean(carga.postpeer?.enviadoAt) && !fila.contenedor_id && yaEsta?.estado !== "fallida";
    delete carga.postpeer;
    if (!sinSaber) carga.reintento = (Number(carga.reintento) || 0) + 1;
    // Facebook: la persona revisó la página (el error se lo pedía): se suelta el candado.
    delete carga.facebook;
    delete carga.facebookReenviada;
    await acceso.actualizar("publicaciones_programadas", { id }, {
      estado: "programada", intentos: 0, error: null, siguiente_intento: null, contenedor_id: null,
      programada_para: ahora(), carga: JSON.stringify(carga), updated_at: ahora(),
    });
    await enLaBomba(env, ctx, acceso.ownerId, [id]);
    difundir(env, acceso.ownerId, { tipo: "publicacion", calId: fila.calendar_id, postId: fila.post_id, por: firma(usuario, req) });
    return json({ ok: true });
  }

  return noEncontrado("Ruta");
}

/**
 * POST /api/webhooks/postpeer
 *
 * Lo que avisa PostPeer de una publicación (post.scheduled, published,
 * partial, failed). Sin sesión: lo que vale es la FIRMA, HMAC-SHA256 de
 * «<X-PostPeer-Timestamp>.<cuerpo crudo>» con POSTPEER_WEBHOOK_SECRET,
 * comparada en tiempo constante, y una marca de tiempo de hace menos de
 * cinco minutos (un aviso viejo reenviado no vale). Se firma el cuerpo tal
 * como llegó: volver a serializar el JSON daría otra cadena y otra firma.
 *
 * El aviso sólo adelanta lo que el cron vería preguntando: si no casa con
 * ninguna fila (llegó antes de que se guardara el id), se contesta 200 y
 * el cron lo verá igual.
 */
export async function rutaWebhookPostPeer(req, env) {
  if (req.method !== "POST") return noEncontrado("Ruta");
  if (!env.POSTPEER_WEBHOOK_SECRET) return error("Falta POSTPEER_WEBHOOK_SECRET en el Worker", 503);
  const crudo = await req.text();
  const marca = req.headers.get("X-PostPeer-Timestamp") ?? "";
  const recibida = (req.headers.get("X-PostPeer-Signature") ?? "").trim().toLowerCase();
  const ms = marcaEnMs(marca);
  if (!ms || Math.abs(Date.now() - ms) > DESFASE_MAX_MS) return error("Aviso caducado o sin hora", 403);
  if (!igualSeguro(await firmaWebhook(env.POSTPEER_WEBHOOK_SECRET, marca, crudo), recibida)) return error("Firma no válida", 403);

  let aviso;
  try { aviso = JSON.parse(crudo); } catch { return error("Cuerpo no válido"); }
  const lectura = leerPublicacion(aviso);
  const eventoId = String(aviso?.id ?? aviso?.eventId ?? "") || null;
  let aplicadas = 0;
  for (const fila of await colaPorPostPeer(env.DB, lectura.postId)) {
    if (await aplicarAvisoPostPeer(env, fila, lectura, eventoId)) aplicadas += 1;
  }
  return json({ ok: true, aplicadas });
}
