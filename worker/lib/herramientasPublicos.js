// ============================================================
// PÚBLICOS, FORMULARIOS y «varias piezas a una campaña» por MCP
//
//   · crear_publico              un público en la cuenta publicitaria (interactuaron, escribieron, web, compradores, lista
//                                de clientes, similar). No gasta. La lista pide `confirmado`: manda datos de personas.
//   · crear_formulario_anuncios  un formulario de Meta en la página. Con `confirmado`: después no se puede cambiar.
//   · piezas_a_borrador_anuncios varias piezas (de la galería o publicaciones) → un borrador, un anuncio por pieza, sin
//                                publicarlas en redes (src/lib/loteABorrador.js, el mismo camino que la pantalla).
//
// Los públicos que hay (con su tamaño), los formularios y la dirección del local los lee buscar_para_anuncios.
// SIN PROBAR CONTRA META REAL.
// ============================================================

import { OBJETIVOS, DESTINOS, BOTONES, MAX_ANUNCIOS } from "../../src/lib/anuncios.js";
import { PUBLICOS_META, contactosDe, cifrarContactos } from "../../src/lib/publicosMeta.js";
import { DATOS_FORMULARIO, MAX_PREGUNTAS } from "../../src/lib/formulariosMeta.js";
import { borradorDeLote } from "../../src/lib/loteABorrador.js";

const texto = (description) => ({ type: "string", ...(description ? { description } : {}) });
const textos = (description) => ({ type: "array", items: { type: "string" }, ...(description ? { description } : {}) });
const clienteP = texto("Nombre del cliente (o su id).");
const confirmadoP = { type: "boolean", description: "Sólo con el sí de la persona a lo que se le enseñó." };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const CREABLES = PUBLICOS_META.filter((p) => p.crear);

export const DEFINICIONES_PUBLICOS = Object.freeze([
  {
    name: "crear_publico",
    description:
      `Crea un público en la cuenta publicitaria del cliente; no gasta. Tipos: ${CREABLES.map((p) => `${p.id} (${p.nombre.toLowerCase()})`).join(", ")}. ` +
      "Advantage+ y el público original (manual) no se crean: se escogen en el conjunto, con editar_borrador_anuncios (tipo advantage; o intereses y abierto). " +
      "Quien escribió por WhatsApp no lo da Meta por su API: súbelos como lista. La lista se cifra antes de salir y pide confirmado: true tras el sí de la persona.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, tipo: { type: "string", enum: CREABLES.map((p) => p.id) },
        dias: { type: "integer", description: "De los últimos cuántos días (redes hasta 365; web hasta 180)." },
        pixel_id: texto("Sólo si la cuenta tiene varios."), solo_enlace: texto("visitaron: sólo las páginas cuya dirección diga esto."),
        origen_id: texto("similares: el público del que sale (buscar_para_anuncios, publicos)."), pais: texto("similares: dos letras (PA)."),
        porcentaje: { type: "integer", description: "similares: de 1 (los más parecidos) a 10." },
        contactos: textos("lista: una persona por renglón, con su teléfono, su correo o los dos separados por coma."), confirmado: confirmadoP,
      },
      required: ["cliente", "tipo"],
    },
    annotations: escribe,
  },
  {
    name: "crear_formulario_anuncios",
    description:
      "Crea en la página de Facebook del cliente un formulario de Meta para una campaña de clientes potenciales (destino: formulario). No gasta. " +
      "Meta no deja cambiarlo después: sin confirmado: true no crea nada y devuelve lo que llevaría. La política de privacidad es obligatoria: pídesela a la persona, no la inventes.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, nombre: texto("Sólo lo ve la agencia."),
        datos: { type: "array", items: { type: "string", enum: DATOS_FORMULARIO.map((d) => d.id) }, description: "Lo que Meta rellena solo. Sin él, nombre y teléfono." },
        preguntas: { type: "array", items: { type: "object", properties: { texto: texto(), opciones: textos("Vacío: que escriban.") }, required: ["texto"] }, description: `Hasta ${MAX_PREGUNTAS}.` },
        titulo: texto(), intro: texto(), privacidad: texto("El enlace a la política de privacidad."), web: texto("Para el botón del final."), confirmado: confirmadoP,
      },
      required: ["cliente", "nombre", "privacidad"],
    },
    annotations: escribe,
  },
  {
    name: "piezas_a_borrador_anuncios",
    description:
      `Pasa varias piezas del cliente (hasta ${MAX_ANUNCIOS}; de la galería o publicaciones) a un BORRADOR de campaña, un anuncio por pieza, SIN publicarlas en redes. ` +
      "Con 2 o 3 ángulos y tres piezas o más en cada uno, arma un conjunto por idea. El presupuesto queda vacío: lo dice la persona. No crea nada en Meta. Sigue: editar_borrador_anuncios (presupuesto y subir_piezas), " +
      "revisar_borrador_anuncios y crear_campana_anuncios EN PAUSA.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, nombre: texto(), objetivo: { type: "string", enum: Object.keys(OBJETIVOS) }, destino: { type: "string", enum: Object.keys(DESTINOS) },
        enlace: texto("El de todos, si llevan a la web."), whatsapp: texto("El número al que escriben (+507 6123-4567); sin él, el guardado del cliente."),
        piezas: {
          type: "array",
          items: {
            type: "object",
            properties: {
              clave: texto("Un archivo de la galería: su ID o su clave (buscar_para_anuncios, piezas; o subir_a_galeria)."), claves: textos("Varias imágenes: un carrusel."), publicacion_id: texto("O una publicación."),
              nombre: texto(), angulo: texto("La idea de venta: agrupa los conjuntos."), perfil: texto("A qué tipo de cliente le habla."),
              textos: textos("De 1 a 5."), titulos: textos("De 1 a 5."), descripciones: textos("De 1 a 5."), enlace: texto(), boton: { type: "string", enum: BOTONES.map((b) => b.id) },
            },
          },
        },
      },
      required: ["cliente", "piezas"],
    },
    annotations: { ...escribe, openWorldHint: false },
  },
]);

/** `ctx`: lo de herramientasAnuncios.js más `guardarNuevo`, `mediosDePublicacion` y `claveValida` (herramientasBorradorAnuncios.js). */
export function crearHerramientasPublicos({ env, acceso, resolverCliente, conMeta, deMeta, avisar, quien, ErrorMCP, resumenDelBorrador, ayudas, hoyDe, cuentaDe }) {
  /** El 409 con lo que se va a hacer, dicho a Claude; cualquier otro error sigue su camino. */
  const conPregunta = async (que, f) => {
    try { return await f(); } catch (e) {
      if (!e?.datos?.confirmar) throw e;
      return [que, e.datos.confirmar.resumen, "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con lo mismo y confirmado: true."].join("\n");
    }
  };
  return {
    crear_publico: (e = {}) => conMeta(async (lib) => {
      const { crearPublico, avisoDePublico } = await import("./publicosAnuncios.js");
      const { c, cuenta, token } = await deMeta(lib, e.cliente);
      let filas;
      let malos = 0;
      if (e.tipo === "lista") {
        const r = contactosDe((Array.isArray(e.contactos) ? e.contactos : []).join("\n"));
        malos = r.malos;
        if (!r.contactos.length) throw new ErrorMCP("Faltan los contactos: una persona por renglón, con su teléfono o su correo.");
        filas = await cifrarContactos(r.contactos);
      }
      return conPregunta(`NO SE SUBIÓ NADA.${malos ? ` ${malos} renglones no se entienden y no irían.` : ""}`, async () => {
        const r = await crearPublico(env, token, acceso, {
          cliente: c, cuenta, usuario: quien,
          datos: { tipo: e.tipo, dias: e.dias, pixelId: e.pixel_id, soloEnlace: e.solo_enlace, origenId: e.origen_id, pais: e.pais ? String(e.pais).toUpperCase() : undefined, porcentaje: e.porcentaje, filas, confirmado: e.confirmado === true },
        });
        avisar(c);
        return [avisoDePublico(r), ...[...r.creados, ...r.yaEstaban].map((p) => `{ id: "${p.id}", nombre: "${p.nombre}" }`)].join("\n");
      });
    }),

    crear_formulario_anuncios: ({ cliente, confirmado = false, ...f } = {}) => conMeta(async (lib) => {
      const { crearFormulario } = await import("./publicosAnuncios.js");
      const c = await resolverCliente(cliente);
      const conexion = await lib.conexionMeta(env, acceso);
      await lib.exigirPermisos(conexion);
      return conPregunta("NO SE CREÓ NADA.", async () => {
        const { formularioVacio } = await import("../../src/lib/formulariosMeta.js");
        const dados = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
        const r = await crearFormulario(env, acceso, { cliente: c, formulario: { ...formularioVacio(), ...dados }, permisos: conexion.permisos, usuario: quien, confirmado: confirmado === true });
        avisar(c);
        return `Creado el formulario «${r.nombre}» en la página de ${c.name}: formulario_id: "${r.id}". Ponlo en el borrador con editar_borrador_anuncios (destino: formulario).`;
      });
    }),

    piezas_a_borrador_anuncios: ({ cliente, nombre = "", objetivo, destino, enlace = "", whatsapp = "", piezas = [] } = {}) => conMeta(async (lib) => {
      const c = await resolverCliente(cliente);
      const cuenta = await cuentaDe(c);
      if (!Array.isArray(piezas) || !piezas.length) throw new ErrorMCP("Di qué piezas: sus claves (buscar_para_anuncios con que: piezas) o sus publicaciones.");
      const listas = [];
      for (const p of piezas.slice(0, MAX_ANUNCIOS)) {
        const ms = p.publicacion_id ? await ayudas.mediosDePublicacion(c, p.publicacion_id) : null;
        const claves = ms ? ms.map((m) => m.clave) : await Promise.all((Array.isArray(p.claves) && p.claves.length ? p.claves : [p.clave]).map((k) => ayudas.claveValida(c, k)));
        listas.push({ ...p, claves, textos: p.textos?.length ? p.textos : ms?.[0]?.texto ? [ms[0].texto] : [] });
      }
      const { borrador: sinNumero, avisos } = borradorDeLote(listas, { hoy: hoyDe(cuenta), nombre, ...(objetivo ? { objetivo } : {}), ...(destino ? { destino } : {}), enlace });
      const b = await ayudas.conNumero(c, sinNumero, await ayudas.numeroDicho(whatsapp));
      if (piezas.length > listas.length) avisos.unshift(`Quedaron fuera ${piezas.length - listas.length} piezas: una campaña lleva ${MAX_ANUNCIOS}.`);
      const f = await ayudas.guardarNuevo(lib, c, b, "lote");
      avisar(c);
      return [
        `Creado el [borrador ${f.id}] de ${c.name} con ${b.anuncios.length} ${b.anuncios.length === 1 ? "anuncio" : "anuncios"}. No se creó nada en el Ads Manager ni se publicó nada.`,
        ...resumenDelBorrador(b, cuenta?.moneda || "USD"), ...avisos.map((a) => `  · ${a}`),
        "Las piezas se suben con editar_borrador_anuncios y subir_piezas: true.", ...ayudas.faltasEnTexto(b, cuenta),
      ].join("\n");
    }),
  };
}
