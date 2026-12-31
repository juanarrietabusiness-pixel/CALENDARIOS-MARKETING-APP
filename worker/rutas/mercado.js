// ============================================================
// /api/mercado — el estudio de mercado de cada cliente
//
//   GET    /<cliente>                              Catálogo, estudio aprobado, borrador y referencias
//   PUT    /<cliente>/catalogo                     { catalogo, inventario? }: guardarlo (y su nota de cifras en el cerebro)
//   POST   /<cliente>/catalogo/proponer            La IA lo PROPONE desde el cerebro (no guarda)
//   POST   /<cliente>/estudio/general              { material }: paso 1, lo general del mercado (con búsqueda web)
//   POST   /<cliente>/estudio/producto             { productoId, material }: un producto o servicio
//   POST   /<cliente>/estudio/angulos              { productoId }: «Proponer ángulos» de un producto que ya tiene su estudio
//                                                   (barata, sin búsqueda web); la propuesta va al BORRADOR
//   PUT    /<cliente>/estudio/borrador             { borrador }: lo corregido a mano; null lo descarta
//   POST   /<cliente>/estudio/aprobar              Pasa a vigente, va al cerebro y a Drive
//   POST   /<cliente>/referencias                  { archivoId, competidor, enlace, desde, nota }: añadir y analizar
//   POST   /<cliente>/referencias/<id>/analizar    Volver a analizar ({ fotogramas? } si el video lo ve Meta)
//   POST   /<cliente>/referencias/<id>/adaptar     { productoId, formato, modo, antes, pide, segundos }: un guion con su misma
//                                                   estructura, u otra versión distinta de la anterior (no guarda)
//   DELETE /<cliente>/referencias/<id>
//   GET    /<cliente>/competencia?usuario=…        Las últimas publicaciones de esa cuenta, las mejores primero
//   POST   /<cliente>/competencia/traer            { usuario, id, miniatura? }: su archivo a la galería («Competencia»);
//                                                   con `miniatura`, su miniatura (un reel con música no trae video)
//   POST   /<cliente>/competencia/enlace           { enlace, usuario?, miniatura? }: lo mismo desde un enlace de Instagram
//                                                   (el @ lo busca: memoria, cuentas fijas, página pública; si no, 409)
//   POST   /<cliente>/ugc                          { archivoId | clave | youtube, productoId?, duracion?, nota?, fotogramas?,
//                                                   soloTranscribir? }: extraer el guion de un video de la galería (o de
//                                                   uno público de YouTube, por su enlace) y adaptarlo en UGC (no guarda);
//                                                   con `soloTranscribir`, sólo el original (para «Guardar como fórmula»)
//
// El cliente tiene que ser de este espacio (y, si es un colaborador, de los
// suyos): uno ajeno da «no encontrado». Lo que gasta IA lo corta además la
// puerta para quien es de sólo lectura (no es GET).
// ============================================================

import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { cerrarEnTelegram } from "../lib/telegram.js";
import { ErrorIA } from "../lib/cerebro/ia.js";
import { contenidoDe, traerPublicacion, traerEnlace, ErrorCompetencia } from "../lib/competencia.js";
import {
  leerMercado, guardarCatalogo, proponerCatalogo, estudiarGeneral, estudiarProducto, proponerAngulos, guardarBorrador,
  aprobarEstudio, agregarReferencia, reanalizarReferencia, borrarReferencia, adaptarReferencia, extraerUgc, ErrorMercado,
} from "../lib/mercado.js";

const ID = /^[\w-]{1,80}$/;

/** Un fallo que se le puede decir a la persona, con su estado; lo demás sigue hacia el 500 genérico. */
function fallo(e) {
  // `codigo: "fotogramas"`: el motor de video es Meta y el navegador tiene que sacarlos y volver a pedir.
  if (e instanceof ErrorMercado || e instanceof ErrorIA || e instanceof ErrorCompetencia) return json({ error: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) }, e.estado ?? 400);
  throw e;
}

export async function rutasMercado(req, env, { acceso, partes, metodo }) {
  const [, clienteId, a, b, c] = partes;
  if (!ID.test(String(clienteId ?? ""))) return noEncontrado("Cliente");
  const cliente = await acceso.leerUno("clients", { id: clienteId });
  if (!cliente) return noEncontrado("Cliente");

  try {
    if (!a && metodo === "GET") return json(await leerMercado(acceso, clienteId));

    if (a === "catalogo" && !b && metodo === "PUT") {
      const d = (await cuerpo(req)) ?? {};
      if (!Array.isArray(d.catalogo)) return error("Falta el catálogo.");
      // `inventario` sólo cuenta si es el booleano: cualquier otra cosa deja el interruptor como estaba.
      return json(await guardarCatalogo(env, acceso, cliente, d.catalogo, { inventario: typeof d.inventario === "boolean" ? d.inventario : undefined }));
    }
    if (a === "catalogo" && b === "proponer" && metodo === "POST") return json(await proponerCatalogo(env, acceso, cliente));

    if (a === "estudio" && b === "general" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      return json(await estudiarGeneral(env, acceso, cliente, { material: d.material }));
    }
    if (a === "estudio" && b === "producto" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      if (!ID.test(String(d.productoId ?? ""))) return error("Falta el producto.");
      return json(await estudiarProducto(env, acceso, cliente, { productoId: String(d.productoId), material: d.material }));
    }
    if (a === "estudio" && b === "angulos" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      if (!ID.test(String(d.productoId ?? ""))) return error("Falta el producto.");
      return json(await proponerAngulos(env, acceso, cliente, { productoId: String(d.productoId) }));
    }
    if (a === "estudio" && b === "borrador" && metodo === "PUT") {
      const d = (await cuerpo(req)) ?? {};
      return json({ borrador: await guardarBorrador(acceso, cliente, d.borrador ?? null) });
    }
    if (a === "estudio" && b === "aprobar" && metodo === "POST") {
      const r = await aprobarEstudio(env, acceso, cliente);
      await cerrarEnTelegram(env, acceso, "estudio", cliente.id, "Aprobado en el calendario.");
      return json(r);
    }

    if (a === "referencias" && !b && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      if (!ID.test(String(d.archivoId ?? ""))) return error("Falta la captura.");
      return json(await agregarReferencia(env, acceso, cliente, d), 201);
    }
    if (a === "referencias" && ID.test(String(b ?? "")) && c === "analizar" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      return json({ referencia: await reanalizarReferencia(env, acceso, cliente, b, { fotogramas: d.fotogramas }) });
    }
    if (a === "referencias" && ID.test(String(b ?? "")) && c === "adaptar" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      return json(await adaptarReferencia(env, acceso, cliente, b, {
        productoId: String(d.productoId ?? ""), formato: String(d.formato ?? "reel"),
        modo: String(d.modo ?? ""), antes: String(d.antes ?? ""), pide: String(d.pide ?? ""), segundos: Number(d.segundos) || 0,
      }));
    }
    if (a === "competencia" && !b && metodo === "GET") {
      return json(await contenidoDe(env, acceso, cliente, new URL(req.url).searchParams.get("usuario") ?? ""));
    }
    if (a === "competencia" && b === "traer" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      if (!/^\d{1,30}$/.test(String(d.id ?? ""))) return error("Falta la publicación.");
      return json(await traerPublicacion(env, acceso, cliente, { usuario: String(d.usuario ?? ""), id: String(d.id), miniatura: d.miniatura === true }), 201);
    }
    if (a === "competencia" && b === "enlace" && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      return json(await traerEnlace(env, acceso, cliente, { enlace: String(d.enlace ?? "").slice(0, 600), usuario: String(d.usuario ?? ""), miniatura: d.miniatura === true }), 201);
    }
    if (a === "ugc" && !b && metodo === "POST") {
      const d = (await cuerpo(req)) ?? {};
      const porId = ID.test(String(d.archivoId ?? ""));
      const youtube = porId ? "" : String(d.youtube ?? "").trim().slice(0, 300);
      if (!porId && !youtube && !String(d.clave ?? "").trim()) return error("Falta el video.");
      return json(await extraerUgc(env, acceso, cliente, {
        archivoId: porId ? String(d.archivoId) : "", clave: porId || youtube ? "" : String(d.clave).slice(0, 400), youtube,
        productoId: String(d.productoId ?? ""), duracion: d.duracion ?? null,
        nota: String(d.nota ?? "").slice(0, 500), fotogramas: d.fotogramas, soloTranscribir: d.soloTranscribir === true,
      }));
    }
    if (a === "referencias" && ID.test(String(b ?? "")) && !c && metodo === "DELETE") {
      return (await borrarReferencia(env, acceso, cliente, b)) ? json({ ok: true }) : noEncontrado("Referencia");
    }
  } catch (e) {
    return fallo(e);
  }

  return noEncontrado("Ruta");
}
