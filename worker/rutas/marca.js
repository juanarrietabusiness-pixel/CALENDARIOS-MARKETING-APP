// ============================================================
// /api/marca — los ESTILOS DE LA MARCA, las TEMPORADAS y los CAMBIOS PROPUESTOS (docs/propuesta-estilos-de-marca.md)
//
//   GET    /api/marca/<cliente>/estilos                       El catálogo (con lo que ya estaba en el kit), las temporadas
//                                                             y si quien mira aprueba
//   PUT    /api/marca/<cliente>/estilos                       { estilosMarca?, temporadas? }: el catálogo, sólo quien aprueba;
//                                                             las temporadas, cualquiera que escriba (son libres). Con
//                                                             { fabrica: [ids] }, los de fábrica escogidos
//   POST   /api/marca/<cliente>/identidad                     «Tu logo y tus colores»: { logo?, miniatura?, colores? } →
//                                                             el kit, la ficha y la firma (worker/lib/marca/logo.js)
//   POST   /api/marca/<cliente>/instagram                     { usuario? }: la IA mira su Instagram y PROPONE el estilo
//   POST   /api/marca/<cliente>/estilos/proponer              { estilo }: quien no aprueba propone un estilo (candado)
//   POST   /api/marca/<cliente>/estilos/<estilo>/archivos     Un archivo del estilo (el motor, sus fondos…), formulario
//                                                             con «archivo». Sólo quien aprueba
//   DELETE /api/marca/<cliente>/estilos/<estilo>/archivos?clave=…
//   GET    /api/marca/propuestas[?cliente=]                   Los cambios de marca propuestos (pendientes primero)
//   POST   /api/marca/propuestas/<id>                         { accion: "aprobar" | "rechazar" }: sólo quien aprueba;
//                                                             aprobar ejecuta la herramienta propuesta tal cual
// ============================================================

import { conEstilosFabrica, fabricaEscogidos, ESTILOS_FABRICA } from "../../src/lib/estilosFabrica.js";
import { paraPantalla } from "../../src/lib/catalogoPlataforma.js";
import { estilosDeEspacio } from "../lib/plataforma.js";
import { salidaCliente } from "./datos.js";
import { aplicarIdentidad } from "../lib/marca/logo.js";
import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { difundir, firma } from "../lib/vivo.js";
import { ahora } from "../lib/ids.js";
import { cerrarEnTelegram } from "../lib/telegram.js";
import { kitDe, prepararKitDesdeInstagram } from "../lib/estudio/kit.js";
import { crearHerramientasMCP } from "../lib/mcp.js";
import { apruebaMarca, proponer, listarPropuestas, decidir } from "../lib/marca/candado.js";
import { guardarCatalogo, unSoloPorDefecto } from "../lib/marca/manual.js";
import {
  catalogoCompleto, limpiarEstilosMarca, limpiarTemporadas, limpiarEstiloMarca, PIEZAS_ESTILO, METODOS_ESTILO, MAX_ARCHIVOS_ESTILO,
} from "../../src/lib/estilosMarca.js";

/** Un archivo de estilo, como mucho (un motor de HTML con sus fondos no pasa de esto; un video de ejemplo va a la galería). */
const MAX_BYTES_ARCHIVO = 15 * 1024 * 1024;
const nombreArchivo = (n) => String(n ?? "archivo").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "archivo";

const estado = (cliente, usuario, fabrica) => {
  const kit = kitDe(cliente);
  return {
    estilos: catalogoCompleto(kit),
    propios: limpiarEstilosMarca(kit.estilosMarca),
    fabrica: fabricaEscogidos(kit, fabrica),
    // Los estilos para escoger en ESTE espacio (los de fábrica y los que la plataforma le publicó, 0100), sin sus reglas.
    catalogo: paraPantalla(fabrica),
    paleta: kit.paleta,
    temporadas: limpiarTemporadas(kit.temporadas),
    puedeAprobar: apruebaMarca(usuario),
    piezas: PIEZAS_ESTILO,
    metodos: Object.fromEntries(Object.entries(METODOS_ESTILO).map(([k, v]) => [k, v.nombre])),
  };
};

export async function rutasMarca(req, env, { acceso, usuario, partes, metodo }) {
  const [, a, b, c, d] = partes;

  // ---------- Las propuestas ----------
  if (a === "propuestas") {
    if (!b && metodo === "GET") {
      const clientId = new URL(req.url).searchParams.get("cliente") || null;
      return json({ propuestas: await listarPropuestas(acceso, { clientId }), puedeAprobar: apruebaMarca(usuario) });
    }
    if (b && metodo === "POST") {
      const { accion } = (await cuerpo(req)) ?? {};
      if (!["aprobar", "rechazar"].includes(accion)) return error("«accion» es aprobar o rechazar.");
      const herramientas = crearHerramientasMCP({ env, acceso, usuario, origen: new URL(req.url).origin });
      const r = await decidir(env, acceso, usuario, b, accion, (nombre, args) => herramientas.llamar(nombre, args));
      if (r.error) return error(r.error, r.estado);
      await cerrarEnTelegram(env, acceso, "marca", b, r.estado === "rechazada" ? "Rechazado en el calendario." : r.estado === "fallida" ? "Aprobado en el calendario, pero no se pudo aplicar." : "Aprobado en el calendario.");
      return json(r);
    }
    return noEncontrado("Ruta");
  }

  if (!a || !["estilos", "identidad", "instagram"].includes(b)) return noEncontrado("Ruta");
  const cliente = await acceso.leerUno("clients", { id: a });
  if (!cliente) return noEncontrado("Cliente");

  // ---------- El logo, los colores y el estilo de sus fotos (entrega 3) ----------
  if (b !== "estilos") {
    if (c || metodo !== "POST") return noEncontrado("Ruta");
    if (usuario?.soloLectura) return error("Tu papel es de sólo lectura.", 403);
    const datos = (await cuerpo(req)) ?? {};
    try {
      if (b === "instagram") return json(await prepararKitDesdeInstagram(env, acceso, cliente, datos.usuario || cliente.instagram));
      const r = await aplicarIdentidad(env, acceso, usuario, cliente, datos);
      if (r.error) return error(r.error);
      // Sin la pestaña que lo pide: así también se entera ella (el logo sale en la cabecera, la lista y el inicio).
      const por = { ...firma(usuario, req), tab: null };
      const guardado = salidaCliente(r.cliente);
      difundir(env, acceso.ownerId, { tipo: "cliente", cliente: guardado, por });
      difundir(env, acceso.ownerId, { tipo: "estudio", clientId: cliente.id, por });
      return json({ cliente: guardado });
    } catch (e) {
      if (e?.estado && e.estado < 500) return error(e.message, e.estado);
      if (e?.status && e.status < 600) return error(e.message, e.status);
      throw e;
    }
  }

  // ---------- Los estilos de un cliente ----------
  const fabrica = await estilosDeEspacio(env.DB, acceso.ownerId).catch(() => ESTILOS_FABRICA);
  if (!c && metodo === "GET") return json(estado(cliente, usuario, fabrica));
  if (usuario?.soloLectura) return error("Tu papel es de sólo lectura.", 403);

  if (!c && metodo === "PUT") {
    const entrada = (await cuerpo(req)) ?? {};
    const actual = kitDe(cliente);
    const cambios = {};
    if (entrada.temporadas !== undefined) cambios.temporadas = entrada.temporadas;
    // Los de fábrica escogidos: { fabrica: ["ef-…"] }. Los propios no se tocan (src/lib/estilosFabrica.js).
    if (Array.isArray(entrada.fabrica)) {
      if (!apruebaMarca(usuario)) return error("Los estilos los escoge quien administra este espacio.", 403);
      cambios.estilosMarca = conEstilosFabrica(actual, entrada.fabrica.map(String).slice(0, 60), fabrica).map((e) => ({ ...e, actualizado: e.actualizado || ahora(), por: e.por || String(usuario?.nombre ?? "") }));
    } else if (entrada.estilosMarca !== undefined) {
      if (!apruebaMarca(usuario)) return error("Los estilos de la marca sólo los cambia quien lleva la agencia: propónlo.", 403);
      // Los archivos no se mandan desde aquí: los de cada estilo se conservan (se suben y se quitan por su ruta).
      const guardados = limpiarEstilosMarca(actual.estilosMarca);
      let lista = limpiarEstilosMarca(entrada.estilosMarca).map((e) => ({
        ...e, archivos: guardados.find((g) => g.id === e.id)?.archivos ?? [], actualizado: e.actualizado || ahora(), por: e.por || String(usuario?.nombre ?? ""),
      }));
      for (const e of lista.filter((x) => x.porDefecto)) lista = unSoloPorDefecto(lista, e);
      cambios.estilosMarca = lista;
    }
    await guardarCatalogo(env, acceso, cliente, cambios);
    difundir(env, acceso.ownerId, { tipo: "estudio", clientId: cliente.id, por: firma(usuario, req) });
    return json(estado(await acceso.leerUno("clients", { id: cliente.id }), usuario, fabrica));
  }

  if (c === "proponer" && metodo === "POST") {
    const { estilo } = (await cuerpo(req)) ?? {};
    if (!limpiarEstiloMarca(estilo)) return error("El estilo necesita nombre y al menos un tipo de pieza.");
    const texto = await proponer(env, acceso, usuario, { nombre: "guardar_estilo", argumentos: { cliente: cliente.id, estilo }, cliente });
    return json({ ok: true, texto });
  }

  if (c && d === "archivos") {
    if (!apruebaMarca(usuario)) return error("Los archivos de un estilo sólo los cambia quien lleva la agencia.", 403);
    const estilos = limpiarEstilosMarca(kitDe(cliente).estilosMarca);
    const estilo = estilos.find((e) => e.id === c);
    if (!estilo) return noEncontrado("Estilo");
    let archivos = estilo.archivos;
    if (metodo === "POST") {
      if (archivos.length >= MAX_ARCHIVOS_ESTILO) return error(`Un estilo lleva como mucho ${MAX_ARCHIVOS_ESTILO} archivos.`);
      const form = await req.formData().catch(() => null);
      const archivo = form?.get("archivo");
      if (!archivo || typeof archivo === "string") return error("Falta el archivo.");
      if ((archivo.size ?? 0) > MAX_BYTES_ARCHIVO) return error("El archivo pasa de 15 MB: un video de ejemplo va a la galería y se marca como ejemplo.", 413);
      const nombre = nombreArchivo(archivo.name);
      const clave = `clientes/${cliente.id}/estilos/${estilo.id}/${nombre}`;
      await env.MEDIA.put(clave, archivo.stream(), { httpMetadata: { contentType: archivo.type || "application/octet-stream" } });
      archivos = [...archivos.filter((x) => x.clave !== clave), { nombre, clave, bytes: archivo.size ?? 0 }];
    } else if (metodo === "DELETE") {
      const clave = new URL(req.url).searchParams.get("clave") ?? "";
      if (!archivos.some((x) => x.clave === clave)) return noEncontrado("Archivo");
      await env.MEDIA.delete(clave).catch(() => {});
      archivos = archivos.filter((x) => x.clave !== clave);
    } else {
      return noEncontrado("Ruta");
    }
    await guardarCatalogo(env, acceso, cliente, { estilosMarca: estilos.map((e) => (e.id === estilo.id ? { ...e, archivos } : e)) });
    return json(estado(await acceso.leerUno("clients", { id: cliente.id }), usuario, fabrica));
  }

  return noEncontrado("Ruta");
}
