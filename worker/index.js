// ============================================================
// El Worker
//
// Sirve la aplicación (Static Assets) y la API en el MISMO origen. Eso
// es lo que permite que la CSP quede en `connect-src 'self'` y que la
// cookie lleve prefijo `__Host-`.
//
// EL ORDEN DE ESTE FICHERO IMPORTA:
//
//   1. Lo público va PRIMERO. /api/publico/* es la página que ve el
//      cliente final y /api/invitacion/* es el enlace con el que entra
//      alguien nuevo; si cualquiera de los dos cayera detrás de la
//      sesión, dejaría de abrirse para justo quien no tiene cuenta.
//   2. Después se resuelve la sesión, una sola vez. Desde que hay
//      equipo, resolverla devuelve DOS identidades: la persona
//      (`usuario.id`, quién firma) y el espacio (`usuario.ownerId`, qué
//      filas puede tocar). Antes eran la misma y no se notaba.
//   3. Y sólo entonces se construye el acceso a D1, que exige el dueño
//      —el ESPACIO, no la persona—.
//
// Las cabeceras de seguridad de /api/* las pone respuesta.js, no
// `public/_headers`: los encabezados de ese fichero NO se aplican a lo
// que genera el código del Worker.
// ============================================================

import { rutaPuertaPublica } from "./rutas/registro.js";
import { paginaPublica, servirPaginaPublica } from "./lib/marcaPublica.js";
import { suscripcionDe, suscripcionesPendiente } from "./lib/suscripciones.js";
import { rutaPlanear } from "./rutas/planear.js";
import { hoyDe } from "./lib/configIA.js";
import { json, error, noAutenticado, noEncontrado, cuerpo, CABECERAS_API, rangoServido } from "./lib/respuesta.js";
import { crearAcceso } from "./lib/acceso.js";
import { usuarioDeLaPeticion, entrar, purgarSesiones, TEXTO_INTENTOS, cerrarSesion, cookieSesion, cookieBorrada, cookieVisita } from "./lib/sesion.js";
import { registrarRespuesta, registrarComentario } from "./lib/cerebro/aprender.js";
import { logoMarcaPermitido, calendarioPorTestigo, enviarAprobacion, actualizarContenido, mediaPermitida, comentarCliente, enviarRevision, informePorTestigo, informeAnunciosPorTestigo, auditoriaPorTestigo, firmaLogoPermitido } from "./lib/publico.js";
import { difundir } from "./lib/vivo.js";
import { rutasDatos } from "./rutas/datos.js";
import { rutasAvisos } from "./rutas/avisos.js";
import { rutasPush } from "./rutas/push.js";
import { rutasSalud } from "./rutas/salud.js";
import { rutasFirma } from "./rutas/firma.js";
import { correrCron, volcarSalud, limitesVencidosPendiente } from "./lib/salud.js";
import { barrerRendersVencidos } from "./lib/estudio/render.js";
import { avisarRespuestaCliente, avisarRevisionCliente } from "./lib/equipo.js";
import { esDeRevision, rutaDeRevision } from "./lib/revisionInterna.js";
import { aprobarTodas } from "./lib/aprobarTodas.js";
import { rutasEquipo, rutaInvitacionPublica } from "./rutas/equipo.js";
import { tipoGuardado, sinSitio, sumarSubida } from "./lib/almacen.js";
import { rutasPlataforma } from "./rutas/plataforma.js";
import { rutasCatalogo, muestraDeEstilo } from "./rutas/catalogo.js";
import { rutaIA } from "./rutas/ia.js";
import { rutaChat, rutaResumenChat, rutaTurnoChat } from "./rutas/chat.js";
import { rutasConversaciones } from "./rutas/conversaciones.js";
import { rutasBancoIdeas } from "./rutas/bancoIdeas.js";
import { rutasFormulasUgc } from "./rutas/formulasUgc.js";
import { rutasSonidos } from "./rutas/sonidos.js";
import { rutasVideos } from "./rutas/videos.js";
import { rutasInspiracion } from "./rutas/inspiracion.js";
import { inspiracionPendiente } from "./lib/inspiracion.js";
import { rutasLoMejor } from "./rutas/loMejor.js";
import { loMejorPendiente } from "./lib/loMejor.js";
import { rubroPendiente } from "./lib/rubro.js";
import { revision3qPendiente } from "./lib/revision3q.js";
import { cerebroPendiente } from "./lib/cerebro/sincronizar.js";
import { rutaModelos, rutaConsumo, rutaGasto } from "./rutas/iaEspacio.js";
import { rutaADN, rutaImagenADN } from "./rutas/adn.js";
import { rutaGenerarImagen } from "./rutas/imagen.js";
import { rutaAnalizarVideo } from "./rutas/video.js";
import { rutasTelegram, rutaWebhookTelegram } from "./rutas/telegram.js";
import { rutasDrive, rutaDriveCallback } from "./rutas/drive.js";
import { rutasRedes, rutasPublicar, rutaMetaCallback, rutaMedioPublico, rutaWebhookPostPeer } from "./rutas/redes.js";
import { rutaVistaMedio } from "./rutas/vistaMedio.js";
import { rutaExportar } from "./lib/exportarPiezas.js";
import { rutaKit } from "./lib/kitDescargable.js";
import { rutaKitEdicion } from "./lib/kitEdicion.js";
import { rutaSubir } from "./lib/estudio/subidaClaude.js";
import { rutasYouTube, rutaYouTubePublica } from "./rutas/youtube.js";
import { procesarCola, programarAlAprobar, cancelarPendientes } from "./lib/publicador.js";
import { rutasMetricas } from "./rutas/metricas.js";
import { fotoPendiente } from "./lib/metricas.js";
import { rutasInformes } from "./rutas/informes.js";
import { rutasAuditorias } from "./rutas/auditorias.js";
import { rutasCerebro } from "./rutas/cerebro.js";
import { rutasMercado } from "./rutas/mercado.js";
import { rutasEstudio } from "./rutas/estudio.js";
import { rutasBiblioteca } from "./rutas/biblioteca.js";
import { rutasPlantillas } from "./rutas/plantillas.js";
import { rutasRecetas } from "./rutas/recetas.js";
import { rutasManualEditor } from "./rutas/manualEditor.js";
import { rutasEdicion } from "./rutas/edicion.js";
import { rutasMarca } from "./rutas/marca.js";
import { rutasAnuncios } from "./rutas/anuncios.js";
import { rutasHistoriasAuto } from "./rutas/historiasAuto.js";
import { rutasVentas, rutaVentasPublica } from "./rutas/ventas.js";
import { rutasWhatsApp, rutaVozPublica } from "./rutas/whatsapp.js";
import { rutasFormulario, rutaFormularioPublico } from "./rutas/formulario.js";
import { rutaPrimerosPasos } from "./rutas/primerosPasos.js";
import { rutasTrozos } from "./rutas/trozos.js";
import { sirveReducida, crearCopias, copiasDe, copiasPendientes } from "./lib/estudio/miniaturas.js";
import { avanzarPendientes } from "./lib/estudio/trabajos.js";
import { rutasMCP, rutasMCPPublicas } from "./rutas/mcp.js";
import { informePendiente } from "./lib/informes.js";
import { informeAnunciosPendiente } from "./lib/informeAnuncios.js";
import { historiasAutomaticasPendiente } from "./lib/historiasAuto.js";
import { avisosAManoPendiente } from "./lib/avisosAMano.js";
import { encargosDelCron } from "./lib/estudio/bomba.js";
import { encargosPorTerminar } from "./lib/estudio/encargos.js";
import { rutasBandeja, rutaWebhookMeta } from "./rutas/bandeja.js";
import { funcionDeRuta, funcionApagada, textoApagada, TEXTO_SUSPENDIDA } from "../src/lib/funcionesPlataforma.js";
import { leerAyuda, leerNovedades, pedirALaPlataforma, envDeGithub, alDiaDelMetodo } from "./lib/plataforma.js";
import { alDiaDelCatalogo } from "./lib/catalogoEstilos.js";

// El Durable Object del espacio. Se reexporta desde aquí porque
// `wrangler.jsonc` apunta su `class_name` al módulo de entrada: si se
// exportara sólo desde hub.js, el despliegue moriría con «class not
// found» y el síntoma no diría de qué clase habla.
export { EspacioHub } from "./hub.js";
export { ContenedorVideo, RenderVideo } from "./contenedor.js";

/** Los errores del enlace público son de quien lo usa, no del servidor. */
function comoRespuesta(e) {
  const msg = String(e?.message ?? "Error");
  const codigo = /inválid|caducad|no pertenece|no está habilitada/i.test(msg) ? 400 : 500;
  if (codigo === 500) console.error("publico:", e);
  return error(codigo === 500 ? "No se pudo completar la operación" : msg, codigo);
}

/**
 * Un archivo de R2. Admite `Range`: Safari en el iPhone NO reproduce un
 * video si el servidor no contesta 206 a sus peticiones por trozos —pide
 * `bytes=0-1` antes de nada—. Sin esto el video del panel y de «Subir»
 * pintaba su primer fotograma y al darle a reproducir no hacía nada; en
 * el ordenador funcionaba, porque Chrome se conforma con un 200.
 */
async function sirveMedia(env, clave, cacheable, req = null) {
  const rango = req?.headers?.get?.("Range") ?? "";
  let objeto;
  try {
    objeto = await env.MEDIA.get(clave, /^bytes=/.test(rango) ? { range: req.headers } : undefined);
  } catch {
    // Un rango que no existe (más allá del final): R2 lanza.
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */*" } });
  }
  if (!objeto) return noEncontrado("Archivo");
  const cabeceras = new Headers();
  objeto.writeHttpMetadata(cabeceras);
  cabeceras.set("etag", objeto.httpEtag);
  cabeceras.set("Accept-Ranges", "bytes");
  // `private`: son imágenes de clientes. Que una caché compartida las
  // guarde es exactamente lo que no se quiere.
  cabeceras.set("Cache-Control", cacheable ? "private, max-age=3600" : "no-store");
  cabeceras.set("X-Content-Type-Options", "nosniff");
  // Un SVG abierto como página ejecutaría sus scripts con la sesión de la
  // agencia. Las tarjetas de prueba del Estudio son SVG: en un <img> no
  // ejecutan nada, y abiertas sueltas quedan en una caja sin permisos.
  if (/svg/i.test(cabeceras.get("content-type") ?? "")) cabeceras.set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  const trozo = rango && objeto.range ? rangoServido(objeto.range, objeto.size) : null;
  if (trozo) {
    cabeceras.set("Content-Range", `bytes ${trozo.inicio}-${trozo.fin}/${objeto.size}`);
    return new Response(objeto.body, { status: 206, headers: cabeceras });
  }
  return new Response(objeto.body, { headers: cabeceras });
}


const metodoDeLeer = (req) => req.method === "GET" || req.method === "HEAD";

const trabajador = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const ruta = url.pathname;

    // Claude (MCP) y su OAuth viven fuera de /api: son direcciones que
    // fija el estándar (/.well-known/…) o que se pegan en claude.ai (/mcp).
    if (ruta === "/mcp" || ruta.startsWith("/.well-known/oauth-") || ruta.startsWith("/oauth/")) {
      try {
        return (await rutasMCPPublicas(req, env)) ?? env.ASSETS.fetch(req);
      } catch (e) {
        return error("Error interno", 500, e);
      }
    }

    const publica = metodoDeLeer(req) && paginaPublica(ruta);
    if (publica) return servirPaginaPublica(req, env, publica);

    // Lo que no es API lo sirve Static Assets (SPA).
    if (!ruta.startsWith("/api/")) return env.ASSETS.fetch(req);

    const partes = ruta.replace(/^\/api\//, "").replace(/\/$/, "").split("/").map(decodeURIComponent);
    const metodo = req.method;

    try {
      // ---------- 1. Público, sin sesión ----------
      if (partes[0] === "publico") {
        const testigo = partes[1] ?? "";

        if (partes.length === 2 && metodo === "GET") {
          // Cuándo lo abrió el cliente («Enviar a cliente» lo enseña); el equipo, con su sesión, no cuenta.
          const datos = await calendarioPorTestigo(env.DB, testigo, { registrar: !String(req.headers.get("Cookie") ?? "").includes("__Host-sesion=") });
          return datos ? json(datos) : noEncontrado("Calendario");
        }

        // El enlace de revisión de la agencia: lo que responde no es del cliente (worker/lib/revisionInterna.js).
        if (esDeRevision(testigo) && partes[2] !== "media" && metodo !== "GET") return await rutaDeRevision(env, testigo, partes[2], (await cuerpo(req)) ?? {});

        if (partes[2] === "aprobacion" && metodo === "POST") {
          const b = (await cuerpo(req)) ?? {};
          try {
            const r = await enviarAprobacion(env.DB, { ...b, token: testigo });
            // Quien responde no tiene sesión —es el cliente final—, así
            // que la firma no es una persona del equipo: es el enlace.
            difundir(env, r.ownerId, {
              tipo: "aprobacion",
              calId: r.calendarId,
              postId: r.postId,
              estado: r.estado,
              por: { userId: "cliente", nombre: b.revisor || "El cliente", color: "#F5A623" },
            });
            // Aprobada: entra sola en la cola si el calendario lo pide.
            // Con cambios: lo que estuviera programado ya no debe salir.
            const cola = r.estado === "aprobado"
              ? programarAlAprobar(env, r.ownerId, r.calendarId, r.postId)
              : cancelarPendientes(crearAcceso(env.DB, r.ownerId), r.calendarId, r.postId, "El cliente pidió cambios.");
            ctx?.waitUntil?.(cola.catch((e) => console.error("cola al aprobar:", e)));
            // Y a la bandeja de quien la lleva (o de todo el equipo).
            const aviso = avisarRespuestaCliente(env, crearAcceso(env.DB, r.ownerId), {
              calendarId: r.calendarId, postId: r.postId, estado: r.estado, revisor: b.revisor, comentario: b.comentario, fecha: r.fecha,
            });
            if (ctx?.waitUntil) ctx.waitUntil(aviso.catch((e) => console.error("aviso al aprobar:", e)));
            else await aviso.catch(() => {});
            // Y al cerebro del cliente: la señal, lo que se refuerza y sus palabras. En segundo plano; nunca tumba la respuesta.
            if (r.publicacion && r.clientId) {
              const suEspacio = crearAcceso(env.DB, r.ownerId);
              const aprende = registrarRespuesta(env, suEspacio, {
                clientId: r.clientId, calendarId: r.calendarId, postId: r.postId, publicacion: r.publicacion, estado: r.estado,
                comentario: b.comentario, sugeridaDescripcion: b.sugeridaDescripcion, sugeridoGuion: b.sugeridoGuion, revisor: b.revisor,
                fecha: await hoyDe(suEspacio),
              });
              if (ctx?.waitUntil) ctx.waitUntil(aprende); else await aprende;
            }
            return json({ ok: r.ok, estado: r.estado });
          } catch (e) { return comoRespuesta(e); }
        }

        // «Aprobar todas» en UNA petición (todas o ninguna) y UN aviso: worker/lib/aprobarTodas.js.
        if (partes[2] === "aprobaciones" && metodo === "POST") {
          const b = (await cuerpo(req)) ?? {};
          try {
            return json(await aprobarTodas(env, ctx, { token: testigo, postIds: b.postIds, revisor: b.revisor }));
          } catch (e) { return comoRespuesta(e); }
        }

        if (partes[2] === "publicacion" && metodo === "PATCH") {
          const b = (await cuerpo(req)) ?? {};
          try {
            const r = await actualizarContenido(env.DB, { ...b, token: testigo, postId: partes[3] });
            difundir(env, r.ownerId, {
              tipo: "aprobacion",
              calId: r.calendarId,
              postId: r.postId,
              estado: null,
              por: { userId: "cliente", nombre: "El cliente", color: "#F5A623" },
            });
            return json({ ok: r.ok });
          } catch (e) { return comoRespuesta(e); }
        }

        if (partes[2] === "comentario" && metodo === "POST") {
          const b = (await cuerpo(req)) ?? {};
          try {
            const r = await comentarCliente(env.DB, { ...b, token: testigo });
            difundir(env, r.ownerId, {
              tipo: "comentario", calId: r.calendarId, postId: r.comentario.postId,
              por: { userId: "cliente", nombre: r.comentario.nombre, color: "#F5A623" },
            });
            if (r.publicacion && r.clientId) {
              const aprende = registrarComentario(env, crearAcceso(env.DB, r.ownerId), {
                clientId: r.clientId, calendarId: r.calendarId, postId: r.comentario.postId, publicacion: r.publicacion, revisor: r.comentario.nombre,
              });
              if (ctx?.waitUntil) ctx.waitUntil(aprende); else await aprende;
            }
            return json({ ok: true, comentario: r.comentario });
          } catch (e) { return comoRespuesta(e); }
        }

        // «Enviar mi revisión»: el cliente terminó. La agencia lo ve al
        // momento, con quién la envió.
        if (partes[2] === "revision" && metodo === "POST") {
          const b = (await cuerpo(req)) ?? {};
          try {
            const r = await enviarRevision(env.DB, { token: testigo, revisor: b.revisor });
            difundir(env, r.ownerId, {
              tipo: "revision", calId: r.calendarId, clientId: r.clientId,
              por: { userId: "cliente", nombre: b.revisor || "El cliente", color: "#F5A623" },
            });
            // Y en la campana: si nadie estaba conectado, el aviso del momento se perdía.
            const aviso = avisarRevisionCliente(env, crearAcceso(env.DB, r.ownerId), { calendarId: r.calendarId, revisor: b.revisor });
            if (ctx?.waitUntil) ctx.waitUntil(aviso); else await aviso;
            return json({ ok: true, fecha: r.fecha });
          } catch (e) { return comoRespuesta(e); }
        }

        if (partes[2] === "media" && metodo === "GET") {
          const clave = partes.slice(3).join("/");
          if (!(await mediaPermitida(env.DB, testigo, clave))) return noEncontrado("Archivo");
          // `?mini=1`: su copia reducida (worker/lib/estudio/miniaturas.js), con el permiso del original.
          if (url.searchParams.has("mini")) return sirveReducida(env, clave, { original: url.pathname, exec: ctx, tamano: url.searchParams.get("mini") });
          return sirveMedia(env, clave, true, req);
        }

        return noEncontrado("Ruta");
      }

      // El informe mensual que se le manda al cliente: sin sesión, igual
      // que el calendario. Sólo lectura, y sólo si se compartió.
      if (partes[0] === "publico-informe" && partes.length === 2 && metodo === "GET") {
        const datos = await informePorTestigo(env.DB, partes[1]);
        return datos ? json(datos) : noEncontrado("Informe");
      }

      // El informe de anuncios: igual, y sin el costo por resultado si la
      // agencia decidió no enseñarlo (se quita, no se esconde).
      if (partes[0] === "publico-informe-anuncios" && partes.length === 2 && metodo === "GET") {
        const datos = await informeAnunciosPorTestigo(env.DB, partes[1]);
        return datos ? json(datos) : noEncontrado("Informe");
      }

      // «Tus ventas de la semana»: el enlace fijo de cada cliente, sin sesión.
      // Lee y escribe sólo SUS semanas (la actual y las dos anteriores).
      if (partes[0] === "publico-ventas") return await rutaVentasPublica(req, env, { partes, metodo });
      // «La voz de tus clientes»: la encuesta que el cliente reenvía a sus clientes, sin sesión.
      if (partes[0] === "publico-voz") return await rutaVozPublica(req, env, { partes, metodo });
      // El formulario de onboarding: lo llena el cliente desde su teléfono, sin cuenta.
      if (partes[0] === "publico-formulario") return await rutaFormularioPublico(req, env, { partes, metodo });

      // El logo con el que firma una EMPRESA sus páginas públicas (0094): sin sesión, como la página que lo pinta, y sólo
      // si es el logo puesto de alguna (worker/lib/publico.js, `firmaLogoPermitido`). Nada más de R2 sale por aquí.
      if (partes[0] === "firma-logo" && partes.length === 2 && (metodo === "GET" || metodo === "HEAD")) {
        const clave = await firmaLogoPermitido(env.DB, partes[1]);
        return clave ? sirveMedia(env, clave, true, req) : noEncontrado("Archivo");
      }

      // El logo de una marca (worker/lib/marca/logo.js): lo pintan las páginas de su cliente final, sin sesión. Sólo el puesto.
      if (partes[0] === "logo-marca" && partes.length === 3 && (metodo === "GET" || metodo === "HEAD")) {
        const clave = await logoMarcaPermitido(env.DB, partes[1], partes[2]);
        return clave ? sirveMedia(env, clave, true, req) : noEncontrado("Archivo");
      }

      // La auditoría de perfil que se le manda a un cliente o a un
      // prospecto: igual que el informe, sin sesión y sólo si se compartió.
      if (partes[0] === "publico-auditoria" && partes.length === 2 && metodo === "GET") {
        const datos = await auditoriaPorTestigo(env.DB, partes[1]);
        return datos ? json(datos) : noEncontrado("Auditoría");
      }

      // El WhatsApp de «Ayuda» de la plataforma: lo necesita quien NO puede entrar (0095).
      if (partes[0] === "ayuda" && partes.length === 1 && metodo === "GET") return json({ whatsapp: (await leerAyuda(env.DB)).whatsapp });

      // Crear la cuenta uno mismo y «¿Olvidaste tu contraseña?» (0098): apagados hasta que se configuran en /plataforma.
      if (partes[0] === "registro" || partes[0] === "olvide") return await rutaPuertaPublica(req, env, ctx, { partes, metodo });

      // El enlace de invitación, también sin sesión: quien lo abre
      // todavía no tiene cuenta. Ver worker/rutas/equipo.js.
      if (partes[0] === "invitacion") {
        return rutaInvitacionPublica(req, env, { partes, metodo });
      }

      // La vuelta de Google al conectar Drive. Sin sesión a propósito: la
      // identidad viaja en el `state` FIRMADO, atado a una cookie de la
      // pestaña que lo pidió. Ver worker/rutas/drive.js.
      if (partes[0] === "drive" && partes[1] === "callback" && metodo === "GET") {
        return rutaDriveCallback(req, env);
      }
      // Y la de Facebook, igual.
      if (partes[0] === "redes" && partes[1] === "meta" && partes[2] === "callback" && metodo === "GET") {
        return rutaMetaCallback(req, env);
      }
      // YouTube: la vuelta de Google y el enlace con el que el CLIENTE
      // conecta su canal. Los dos sin sesión: la identidad va firmada.
      if (partes[0] === "redes" && partes[1] === "youtube" && (partes[2] === "callback" || partes[2] === "inicio") && metodo === "GET") {
        return rutaYouTubePublica(req, env, partes);
      }
      // Lo que Meta descarga al publicar: Meta no tiene sesión. Abre sólo
      // el archivo que dice el testigo firmado. Ver worker/rutas/redes.js.
      // GET y HEAD: PostPeer pregunta el tamaño del video con un HEAD antes de subirlo.
      if (partes[0] === "medio-publico" && (metodo === "GET" || metodo === "HEAD")) {
        return rutaMedioPublico(req, env, partes);
      }
      // Lo que oye y ve la vista previa del chat de Claude (un iframe de claude.ai, sin sesión): un audio o un video,
      // por trozos, sólo el que dice su testigo firmado y sólo unas horas. Ver worker/rutas/vistaMedio.js.
      if (partes[0] === "vista-medio" && (metodo === "GET" || metodo === "HEAD")) {
        return await rutaVistaMedio(req, env, partes);
      }
      // El ZIP de exportar_piezas (Claude por MCP): sin sesión, sólo lo que dice su testigo firmado y sólo 15 minutos.
      // Se arma por flujo desde R2. Ver worker/lib/exportarPiezas.js.
      if (partes[0] === "exportar" && metodo === "GET") {
        // El kit de marca entero (kit_descargable): el mismo enlace firmado, otro uso. Ver worker/lib/kitDescargable.js.
        if (partes[1] === "kit") return await rutaKit(req, env, partes);
        // El kit de EDICIÓN de videos grabados (kit_edicion): el ZIP del despliegue, con su propio uso. Ver worker/lib/kitEdicion.js.
        if (partes[1] === "kit-edicion") return await rutaKitEdicion(req, env, partes);
        return await rutaExportar(req, env, partes);
      }
      // Lo que Claude sube a la galería con el enlace de subir_a_galeria: sin sesión, sólo lo que dice su testigo firmado,
      // 15 minutos y una vez. Ver worker/lib/estudio/subidaClaude.js.
      if (partes[0] === "subir" && partes.length === 2 && (metodo === "PUT" || metodo === "POST")) {
        return await rutaSubir(req, env, partes);
      }
      // Los comentarios y mensajes que manda Meta: sin sesión, firmados con
      // META_APP_SECRET. Ver worker/rutas/bandeja.js.
      if (partes[0] === "webhooks" && partes[1] === "meta" && partes.length === 2) {
        return await rutaWebhookMeta(req, env, ctx);
      }
      // Lo que avisa PostPeer de una publicación de TikTok: sin sesión,
      // firmado con POSTPEER_WEBHOOK_SECRET. Ver worker/rutas/redes.js.
      if (partes[0] === "webhooks" && partes[1] === "postpeer" && partes.length === 2) {
        return await rutaWebhookPostPeer(req, env);
      }

      // Los botones de «Aprobar por Telegram»: sin sesión, con el secreto que se le dio a Telegram. Ver worker/rutas/telegram.js.
      if (partes[0] === "webhooks" && partes[1] === "telegram" && partes.length === 2) return await rutaWebhookTelegram(req, env, ctx);

      // ---------- 2. Acceso ----------
      if (partes[0] === "acceso" && metodo === "POST") {
        const { email, password } = (await cuerpo(req)) ?? {};
        const sesion = await entrar(env.DB, req, email, password);
        if (sesion?.demasiados) return error(TEXTO_INTENTOS, 429);
        if (!sesion) return error("Usuario o contraseña incorrectos.", 401);
        return json({ usuario: sesion.usuario }, 200, { "Set-Cookie": cookieSesion(sesion.testigo) });
      }

      if (partes[0] === "salir" && metodo === "POST") {
        await cerrarSesion(env.DB, req);
        return json({ ok: true }, 200, { "Set-Cookie": cookieBorrada() });
      }

      // ---------- 3. Sesión ----------
      const usuario = await usuarioDeLaPeticion(env.DB, req);
      if (!usuario) return noAutenticado();

      // El método heredado de la agencia (0093): una empresa de la plataforma lo pone al día sola, en segundo plano y
      // como mucho cada diez minutos (worker/lib/plataforma.js, `alDiaDelMetodo`). Nunca retrasa la respuesta.
      ctx?.waitUntil?.(alDiaDelMetodo(env.DB, usuario.ownerId));
      // Y los estilos que tomó del catálogo de la plataforma (0100): lo que ya no se le da sale y lo mejorado le llega.
      if (usuario.empresa && !usuario.visita) ctx?.waitUntil?.(alDiaDelCatalogo(env, usuario));

      if (partes[0] === "yo" && metodo === "GET") return json({ usuario });

      // Quien lleva la plataforma, mirando la aplicación como una empresa (0098): sale cuando quiere y, mientras, no
      // cambia NADA (ni sus avisos ni su cuenta: está en casa de otro).
      if (partes[0] === "visita" && metodo === "DELETE") return json({ ok: true }, 200, { "Set-Cookie": cookieVisita("", 0) });
      // «conectar» se pide con GET y abre el permiso de Meta, Google o YouTube: guardaría SU cuenta en ese espacio.
      // En su negocio de prueba (0099) sí se escribe; lo único cerrado es conectar redes (ahí no se publica nada real).
      if (usuario.visita?.prueba && partes.includes("conectar")) return json({ error: "En el negocio de prueba no se conectan redes: nada de aquí se publica de verdad.", codigo: "prueba" }, 403);
      if (usuario.visita && !usuario.visita.prueba && (!metodoDeLeer(req) || partes.includes("conectar"))) return json({ error: "Estás mirando el espacio de otra empresa: aquí no se cambia nada.", codigo: "visita" }, 403);

      // Sólo lectura: mira todo lo suyo, no cambia nada. Se corta aquí,
      // antes de cualquier ruta, para que una ruta nueva no se cuele por
      // olvido. Lo único que escribe es lo suyo propio: su nombre y color,
      // y marcar sus avisos como leídos.
      if (usuario.soloLectura && metodo !== "GET" && !(
        (partes[0] === "equipo" && partes[1] === "yo") || partes[0] === "avisos"
      )) {
        return error("Tu papel es de sólo lectura: puedes mirar, pero no cambiar nada.", 403);
      }

      // Una empresa SUSPENDIDA (0096): igual, mira lo suyo y no cambia nada (su contraseña y sus avisos, sí).
      if (usuario.suspendida && metodo !== "GET" && !((partes[0] === "equipo" && partes[1] === "yo") || partes[0] === "avisos")) {
        return json({ error: TEXTO_SUSPENDIDA, codigo: "suspendida" }, 403);
      }

      // Lo que la plataforma le apagó a esta empresa (0092, src/lib/funcionesPlataforma.js): las áreas enteras se cortan
      // aquí, como el sólo lectura; lo demás se niega donde se gasta (un trabajo, una voz, una música, un render).
      if (usuario.apagadas) {
        const apagada = funcionDeRuta(partes, metodo);
        if (apagada && funcionApagada(usuario.apagadas, apagada)) return json({ error: textoApagada(apagada), codigo: "plan" }, 403);
      }

      // ---------- 4. IA ----------
      // El token de GitHub es de la agencia: una empresa lee sólo repositorios públicos (worker/lib/plataforma.js).
      if (partes[0] === "adn" && partes[1] === "imagen" && metodo === "POST") return rutaImagenADN(req, await envDeGithub(env, usuario.ownerId));
      if (partes[0] === "adn" && !partes[1] && metodo === "POST") return rutaADN(req, await envDeGithub(env, usuario.ownerId));

      // ---------- 5. Tiempo real ----------
      //
      // La sesión se comprueba AQUÍ y sólo después se entrega el socket
      // al Durable Object del espacio, que es el único que ve a todo el
      // equipo a la vez. El objeto no sabe leer cookies, y es mejor que
      // no lo sepa: la autorización vive en un solo sitio.
      if (partes[0] === "live") {
        if (req.headers.get("Upgrade") !== "websocket") {
          return error("Se esperaba una conexión WebSocket", 426);
        }
        if (!env.HUB) return error("El tiempo real no está configurado en este entorno", 503);

        const hub = env.HUB.get(env.HUB.idFromName(usuario.ownerId));
        const destino = new URL("https://hub/conectar");
        destino.searchParams.set("userId", usuario.id);
        destino.searchParams.set("nombre", usuario.nombre);
        destino.searchParams.set("color", usuario.color);
        return hub.fetch(new Request(destino, req));
      }

      // ---------- 6. Acceso a datos ----------
      //
      // El dueño es el ESPACIO, no quien ha entrado: los clientes son de
      // la agencia y los ve igual quien los creó que quien llegó ayer.
      // Un colaborador sólo ve —y sólo toca— sus clientes: lo acota la capa.
      // Por eso las rutas de aquí abajo van con `return await`: sin él, un
      // ErrorAcceso lanzado dentro escaparía del `catch` y sería un 500.
      const acceso = crearAcceso(env.DB, usuario.ownerId, { clientes: usuario.clientes });

      // Los avisos en el teléfono (Web Push) van dentro de /avisos: es lo suyo propio, también para sólo lectura.
      if (partes[0] === "avisos" && partes[1] === "push") return await rutasPush(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "telegram") return await rutasTelegram(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "avisos") return await rutasAvisos(req, env, { acceso, usuario, partes, metodo });
      // Ajustes → Salud: el cron, los proveedores y las integraciones (sólo el administrador).
      if (partes[0] === "salud") return await rutasSalud(req, env, { acceso, usuario, partes, metodo });
      // Ajustes → Tu marca: cómo firma una empresa sus páginas públicas (la agencia, como siempre: Juancito Ads).
      if (partes[0] === "firma") return await rutasFirma(req, env, { acceso, usuario, partes, metodo });

      // «Tu plan» de una empresa (0098): qué incluye, cuánto lleva usado, hasta cuándo tiene pagado y cómo pagar.
      if (partes[0] === "mi-plan" && partes.length === 1 && metodo === "GET") {
        return usuario.empresa ? json(await suscripcionDe(env.DB, usuario.ownerId)) : noEncontrado("Ruta");
      }

      // «Avisar a Juancito Ads»: lo que una empresa le pide a quien lleva la plataforma (0095). Para la agencia no existe.
      if (partes[0] === "ayuda" && partes.length === 1 && metodo === "POST") {
        if (!usuario.empresa) return noEncontrado("Ruta");
        try {
          return json(await pedirALaPlataforma(env, { usuario, pedido: await cuerpo(req) }));
        } catch (e) {
          return error(e.message, 400);
        }
      }

      // ---------- Generación de imágenes ----------
      if (partes[0] === "generar-imagen" && metodo === "POST") {
        return await rutaGenerarImagen(req, env, { acceso, usuario });
      }
      // Aquí y no con el resto de /ia: necesita el acceso para saber si
      // el video es de un cliente de este espacio.
      if (partes[0] === "ia" && partes[1] === "video" && metodo === "POST") {
        return await rutaAnalizarVideo(req, env, { acceso });
      }
      // El asistente, también aquí: sus herramientas de servidor leen D1
      // y el cerebro del cliente, y eso se acota por el espacio. Sus
      // conversaciones (por tema, de todo el equipo), igual.
      if (partes[0] === "chat" && partes[1] === "conversaciones") {
        return await rutasConversaciones(req, env, { acceso, usuario, partes, metodo });
      }
      // El banco de ideas de la agencia: ideas y referencias, con cliente o generales.
      if (partes[0] === "banco-ideas") {
        return await rutasBancoIdeas(req, env, { acceso, usuario, partes, metodo });
      }
      // Las ESTRUCTURAS DE GUION de la agencia (antes «fórmulas UGC»: la forma de un guion, sin su contenido), para
      // UGC y voz en off. Las dos direcciones son la misma ruta.
      if (partes[0] === "formulas-ugc" || partes[0] === "estructuras-guion") {
        return await rutasFormulasUgc(req, env, { acceso, usuario, partes, metodo });
      }
      // Los videos animados de un cliente: el guion por escenas, su aprobación (la voz y el render, aparte).
      if (partes[0] === "videos") {
        return await rutasVideos(req, env, { acceso, usuario, partes, metodo });
      }
      // La biblioteca de sonido: la música y los efectos de cada cliente y los de la agencia (worker/rutas/sonidos.js).
      if (partes[0] === "sonidos") {
        return await rutasSonidos(req, env, { acceso, usuario, partes, metodo });
      }
      if (partes[0] === "ia" && partes[1] === "chat" && partes[2] === "turno" && metodo === "GET") {
        return await rutaTurnoChat(req, env, { acceso, partes });
      }
      if (partes[0] === "ia" && partes[1] === "chat" && partes[2] === "resumen") {
        return await rutaResumenChat(req, env, { acceso, metodo });
      }
      if (partes[0] === "ia" && partes[1] === "chat" && !partes[2] && metodo === "POST") {
        return await rutaChat(req, env, { acceso, ctx, usuario });
      }
      // La generación del calendario, también después del acceso: el
      // modelo y el razonamiento salen de la configuración del espacio.
      if (partes[0] === "ia" && !partes[1] && metodo === "POST") return await rutaIA(req, env, { acceso });
      if (partes[0] === "ia" && partes[1] === "modelos" && metodo === "GET") return await rutaModelos(req, env, { acceso });
      if (partes[0] === "ia" && partes[1] === "consumo" && metodo === "GET") return await rutaConsumo(req, env, { acceso });
      if (partes[0] === "ia" && partes[1] === "gasto" && metodo === "GET") return await rutaGasto(req, env, { acceso });

      if (partes[0] === "equipo") return await rutasEquipo(req, env, { acceso, partes, metodo, usuario });
      // Todas las empresas, para quien lleva la plataforma (404 para los demás). Ver worker/rutas/plataforma.js.
      // El catálogo de estilos y plantillas de plan para las empresas (0100) tiene su archivo: worker/rutas/catalogo.js.
      // «¿Qué hay de nuevo?» (0101): lo que escribió quien lleva la plataforma, para cualquiera con sesión. Sólo lectura.
      if (partes[0] === "novedades" && partes.length === 1 && metodo === "GET") return json({ novedades: await leerNovedades(env.DB, 5) });
      if (partes[0] === "plataforma" && partes[1] === "catalogo") return await rutasCatalogo(req, env, { partes, metodo, usuario, acceso });
      if (partes[0] === "plataforma") return await rutasPlataforma(req, env, { partes, metodo, usuario });
      // La imagen de muestra de un estilo del catálogo de la plataforma (0100): la ve cualquier sesión.
      if (partes[0] === "muestra-estilo" && metodo === "GET") return await muestraDeEstilo(env, partes[1]);

      // ---------- Google Drive: el banco de contenido ----------
      if (partes[0] === "drive") return await rutasDrive(req, env, { acceso, usuario, partes, metodo });

      // ---------- Redes: Meta, cuentas y la cola de publicación ----------
      if (partes[0] === "redes" && partes[1] === "youtube") return await rutasYouTube(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "redes") return await rutasRedes(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "publicar") return await rutasPublicar(req, env, { acceso, usuario, partes, metodo, ctx });
      if (partes[0] === "metricas") return await rutasMetricas(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "informes") return await rutasInformes(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "auditorias") return await rutasAuditorias(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "mcp") return await rutasMCP(req, env, { acceso, usuario, partes, metodo });
      // El cerebro de cada cliente: sus notas y lo que se le da a la IA.
      if (partes[0] === "cerebro") return await rutasCerebro(req, env, { acceso, usuario, partes, metodo });
      // El estudio de mercado: catálogo, estudio por pasos, referencias de la competencia.
      if (partes[0] === "mercado") return await rutasMercado(req, env, { acceso, usuario, partes, metodo });
      // Inspiración: lo que publican las cuentas que sigue cada cliente (competencia y las que le inspiran).
      if (partes[0] === "inspiracion") return await rutasInspiracion(req, env, { acceso, usuario, partes, metodo });
      // «Lo mejor del momento»: lo que mejor funciona (inspiración, referencias, lo propio y los anuncios) y recrearlo.
      if (partes[0] === "lo-mejor") return await rutasLoMejor(req, env, { acceso, usuario, partes, metodo });
      // Lo que el servidor terminó del Estudio y espera a la pantalla (el texto de la plantilla, el logo estampado).
      if (partes[0] === "encargos" && partes[1] === "por-terminar" && metodo === "GET") return json({ encargos: await encargosPorTerminar(acceso) });
      // El Estudio: imágenes por trabajos, con su galería por cliente.
      if (partes[0] === "estudio") return await rutasEstudio(req, env, { acceso, usuario, partes, metodo });
      // La bandeja: comentarios y mensajes de Facebook e Instagram.
      if (partes[0] === "bandeja") return await rutasBandeja(req, env, { acceso, usuario, partes, metodo });
      // La Biblioteca de anuncios de Meta: buscar y los filtros guardados.
      if (partes[0] === "biblioteca") return await rutasBiblioteca(req, env, { acceso, usuario, partes, metodo });
      // Las plantillas de plan de la agencia (qué se publica cada día según el plan del cliente).
      if (partes[0] === "plantillas-plan") return await rutasPlantillas(req, env, { acceso, usuario, partes, metodo });
      // Las recetas de la agencia (el CÓMO de una pieza) y los pedidos de «Crear con Claude».
      if (partes[0] === "recetas") return await rutasRecetas(req, env, { acceso, usuario, partes, metodo });
      // El manual del editor de videos grabados, con sus versiones (Ajustes → Manuales de la agencia → «Editor de video»).
      if (partes[0] === "manual-editor") return await rutasManualEditor(req, env, { acceso, usuario, partes, metodo });
      // El editor de video grabado en la pantalla: sus actas, los estilos de edición y las propuestas de lo que aprende.
      if (partes[0] === "edicion") return await rutasEdicion(req, env, { acceso, usuario, partes, metodo });
      // Los estilos de la marca, las temporadas y los cambios de marca propuestos por Claude (sólo los aprueba el fundador).
      if (partes[0] === "marca") return await rutasMarca(req, env, { acceso, usuario, partes, metodo });
      // Meta Ads: cuentas publicitarias, campañas y estadísticas. Activar es de admin y con confirmación.
      if (partes[0] === "anuncios") return await rutasAnuncios(req, env, { acceso, usuario, partes, metodo });
      // Las historias automáticas: lo ya publicado vuelve como historia, una al día.
      if (partes[0] === "historias-auto") return await rutasHistoriasAuto(req, env, { acceso, partes, metodo, usuario });
      // Las ventas de cada semana que apunta el cliente (o la agencia), con la tasa de cierre medida y el ROAS real.
      if (partes[0] === "ventas") return await rutasVentas(req, env, { acceso, usuario, partes, metodo });
      // El kit de WhatsApp Business de cada cliente y la voz de sus clientes (curso de campañas, entrega 8).
      if (partes[0] === "whatsapp") return await rutasWhatsApp(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "formulario") return await rutasFormulario(req, env, { acceso, usuario, partes, metodo });
      // «Primeros pasos» de un cliente: lo que le falta para arrancar, en una lectura ligera (worker/rutas/primerosPasos.js).
      if (partes[0] === "planear") return await rutaPlanear(req, env, { acceso, usuario, partes, metodo });
      if (partes[0] === "primeros-pasos") return await rutaPrimerosPasos(req, env, { acceso, usuario, partes, metodo });

      // ---------- Medios ----------
      //
      // EL ORDEN DE ESTE BLOQUE, OTRA VEZ.
      //
      // La subida iba en un `if` aparte, DESPUÉS del que comprueba la
      // clave, y nunca se alcanzaba: en `POST /api/media` no hay clave
      // —`partes` es sólo ["media"]—, así que la comprobación de arriba
      // devolvía 404 y se acababa la petición ahí. Código escrito, en el
      // commit, desplegado, y muerto; la misma forma del fallo que
      // `tests/despliegue/funciones.test.js` vigila en worker/rutas/,
      // sólo que dentro de este fichero, donde ese test no llega.
      //
      // Por eso van juntos ahora: la subida PRIMERO, porque es el caso
      // sin clave, y la lectura y el borrado después, que sí la tienen.
      if (partes[0] === "media") {
        // Los archivos grandes (un reel de 80 MB) suben por trozos: ver
        // worker/rutas/trozos.js. Tampoco llevan clave en la ruta.
        if (partes[1] === "trozos") return await rutasTrozos(req, env, { acceso, partes, metodo });

        // Subida de imágenes de publicación y logos. Devuelve la CLAVE,
        // que es lo que se guarda en el JSON del calendario: nunca un
        // data: URI, que es lo que llevaba la fila contra el techo de 2 MB.
        //
        // Aquí no hay clave que validar —la inventa el servidor, que es
        // justo lo que impide escribir en la carpeta de otro—: lo que se
        // comprueba es que el cliente sea de este espacio.
        if (partes.length === 1 && metodo === "POST") {
          const form = await req.formData().catch(() => null);
          const archivo = form?.get("archivo");
          const clientId = String(form?.get("clientId") ?? "");
          const carpeta = String(form?.get("carpeta") ?? "posts").replace(/[^a-z]/g, "") || "posts";
          if (!archivo || typeof archivo === "string") return error("Falta el archivo");
          if (!(await acceso.leerUno("clients", { id: clientId }))) return noEncontrado("Cliente");

          const lleno = await sinSitio(env, acceso, archivo.size);
          if (lleno) return error(lleno, 413);

          const ext = (archivo.name?.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "jpg";
          const clave = `clientes/${clientId}/${carpeta}/${crypto.randomUUID()}.${ext}`;
          await env.MEDIA.put(clave, archivo.stream(), {
            httpMetadata: { contentType: tipoGuardado(archivo.type || "image/jpeg") },
          });
          await sumarSubida(acceso, archivo.size);
          // Su copia reducida, ya (la pintan el chip del mes y la página del cliente): detrás de la respuesta.
          if (/^(image\/(jpeg|png|webp|gif)|video\/)/i.test(archivo.type ?? "")) ctx?.waitUntil?.(crearCopias(env, clave));
          return json({ clave }, 201);
        }

        // Leer y borrar: la clave viene en la ruta y tiene que ser de un
        // cliente de este espacio. Sin esta comprobación, /api/media/
        // sería un lector de R2 para cualquiera que tenga sesión, y con
        // equipo eso ya no es «la única cuenta de la agencia».
        const clave = partes.slice(1).join("/");
        const m = /^clientes\/([^/]+)\//.exec(clave);
        if (!m) return noEncontrado("Archivo");
        if (!(await acceso.leerUno("clients", { id: m[1] }))) return noEncontrado("Archivo");
        if (metodo === "GET") {
          // `?mini=1`: su copia reducida (worker/lib/estudio/miniaturas.js).
          if (url.searchParams.has("mini")) return sirveReducida(env, clave, { original: url.pathname, exec: ctx, tamano: url.searchParams.get("mini") });
          return sirveMedia(env, clave, true, req);
        }
        if (metodo === "DELETE") {
          await env.MEDIA.delete(clave);
          try { await env.MEDIA.delete(copiasDe(clave)); } catch { /* no tenía copia */ }
          return json({ ok: true });
        }
        return error(`Método ${metodo} no permitido aquí`, 405);
      }

      return await rutasDatos(req, env, { acceso, partes, metodo, usuario, exec: ctx });
    } catch (e) {
      // Escribir en un cliente que no es de los tuyos (colaborador).
      if (e?.name === "ErrorAcceso") return error(e.message, 403);
      // El disparador de 0096: la fila nombra un cliente de otra empresa. Como si no existiera.
      if (/cliente de otro espacio/.test(String(e?.message ?? ""))) return noEncontrado("Cliente");
      console.error("worker:", e);
      return new Response(JSON.stringify({ error: "Error interno" }), {
        status: 500, headers: CABECERAS_API,
      });
    }
  },

  /**
   * El cron de cada minuto (`triggers` en wrangler.jsonc): publica lo que
   * ya toca. Instagram no deja programar por API, así que la hora la
   * cumple esto, con la aplicación cerrada.
   */
  async scheduled(controlador, env, ctx) {
    ctx.waitUntil((async () => {
      const cuando = new Date(controlador?.scheduledTime ?? Date.now());
      // En CASCADA: cada tarea dice si tuvo trabajo y, si lo tuvo, las de abajo esperan a la vuelta siguiente (todas juntas
      // no caben en las 50 consultas y 50 peticiones de una invocación). Publicar va primero. La foto de métricas sólo si
      // la cola no tenía nada; el informe del día 1 sólo si tampoco quedaban fotos (necesita la del último día del mes).
      // Las historias y los avisos a mano antes del Estudio: con el Estudio ocupado horas no saldría ninguna, y un «es la
      // hora» que llega tarde no sirve. Inspiración, «Lo mejor», el cerebro y la 3Q, al final y sólo si nada más tuvo trabajo.
      //
      // `correrCron` (worker/lib/salud.js) lleva la SALUD de cada tarea: un fallo para la vuelta como antes, pero se
      // cuenta; a los 3 seguidos esa tarea se SALTA un rato y lo de abajo corre (antes, una que fallaba siempre dejaba sin
      // correr todo lo de abajo para siempre); si lleva más de media hora fallando, se avisa al administrador. Se ve en
      // Ajustes → Salud. Los renders muertos y la fecha límite del cliente miran cada 5 minutos (una consulta).
      await correrCron(env, [
        ["cola", () => procesarCola(env)],
        ["renders", () => barrerRendersVencidos(env, cuando)],
        ["limites", () => limitesVencidosPendiente(env, cuando)],
        ["metricas", () => fotoPendiente(env, cuando)],
        ["informes", () => informePendiente(env, cuando)],
        ["informe-anuncios", () => informeAnunciosPendiente(env, cuando)],
        ["historias", () => historiasAutomaticasPendiente(env, cuando)],
        ["a-mano", () => avisosAManoPendiente(env, cuando)],
        ["estudio", () => avanzarPendientes(env, cuando)],
        ["encargos", () => encargosDelCron(env, cuando)],
        ["copias", () => copiasPendientes(env, cuando)], // la copia ligera y el cuadro nítido de las piezas de un mes
        ["inspiracion", () => inspiracionPendiente(env, cuando)],
        ["lo-mejor", () => loMejorPendiente(env, cuando)],
        ["rubro", () => rubroPendiente(env, cuando)], // «Lo mejor» por rubro: UN cliente encendido que lleve su plazo
        ["cerebro", () => cerebroPendiente(env, cuando)], // el cerebro de UN cliente al día con GitHub
        ["3q", () => revision3qPendiente(env, cuando)],
        ["suscripciones", () => suscripcionesPendiente(env, cuando)],
        // Una vez al día: las sesiones y los intentos vencidos, y las aplicaciones que nadie llegó a conectar.
        ["limpieza", async () => (cuando.getUTCHours() === 8 && cuando.getUTCMinutes() === 23 ? (await purgarSesiones(env.DB)) > 0 : false)],
      ]);
    })());
  },
};

/**
 * La puerta del Worker. Al terminar cada petición vuelca la salud de los proveedores que haya apuntado esta instancia
 * (worker/lib/salud.js): sin nada nuevo no cuesta ni una consulta, y nunca retrasa la respuesta (`waitUntil`).
 */
export default {
  ...trabajador,
  async fetch(req, env, ctx) {
    try {
      return await trabajador.fetch(req, env, ctx);
    } finally {
      ctx?.waitUntil?.(volcarSalud(env));
    }
  },
};
