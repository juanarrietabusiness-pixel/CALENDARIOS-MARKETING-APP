// ============================================================
// ANUNCIOS por MCP (claude.ai): el árbol del Ads Manager de un cliente, pausar y encender, el presupuesto de un
// conjunto y crear una campaña desde un borrador de Anuncios → Crear
//
//   · ver_anuncios               las campañas de la cuenta del cliente (cualquier estado) con su [id], su estado, su
//                                presupuesto y sus cifras de 30 días; con `campana`, sus conjuntos y anuncios. El
//                                veredicto 3Q de lo que corre es de revisar_campanas.
//   · pausar_anuncios            pausa una campaña, un conjunto o un anuncio. No gasta: no pide confirmación.
//   · activar_anuncios           enciende una campaña, un conjunto o un anuncio. GASTA: sin `confirmado: true` no
//                                enciende nada y devuelve lo que va a gastar, para enseñárselo a la persona.
//   · cambiar_presupuesto_anuncios  el presupuesto diario de un conjunto o de una campaña: sin `confirmado` sólo dice de qué a
//                                qué (y si vuelve a la fase de aprendizaje).
//   · borradores_de_anuncios     los borradores de campaña del cliente (Anuncios → Crear), o uno entero.
//   · crear_campana_anuncios     crea en Meta la campaña de un borrador: EN PAUSA o lanzándola. Siempre con `confirmado`.
//   · y las de worker/lib/herramientasBorradorAnuncios.js: del plan al borrador, completarlo, revisarlo y agregar un anuncio.
//
// Lo que gasta (activar, cambiar el presupuesto, lanzar) exige además poder lanzar —el administrador, o quien él dejó en
// Equipo (`puedeLanzar`)—, igual que las rutas de worker/rutas/anuncios.js: un MCP no se salta lo que la pantalla
// tampoco puede. Pausar y crear en pausa, cualquiera que pueda escribir. Las de lectura las deja pasar el MCP a quien es
// de sólo lectura; las demás, no (worker/rutas/mcp.js).
//
// worker/lib/anuncios.js se importa en el momento: llega a meta.js y al Estudio, y este archivo lo carga mcp.js de una vez.
// ============================================================

import { conParametroCuenta } from "../../src/lib/cuentasAnuncios.js";
import { cuentaDelCliente } from "./cuentasAnuncios.js";
import { difundir } from "./vivo.js";
import { ahora } from "./ids.js";
import { fechaEnZona } from "../../src/lib/agenda.js";
import {
  formatoMoneda, estadoAnuncio, rangoInsights, DESTINOS, destinoDe, verWhatsApp, variantesDe, anunciosDelConjunto, validarBorrador, normalizarBorrador, resumenDeLanzar, reparteLaCampana, textoReparte, OBJETIVOS, TIPOS_CONJUNTO,
} from "../../src/lib/anuncios.js";
import { saludoDe } from "../../src/lib/saludoAnuncio.js";
import { campanaDelBorrador } from "../../src/lib/enCampana.js";
import { armarArbol } from "../../src/lib/arbolCampanas.js";
import { textoDeLoCreado } from "../../src/lib/despuesDeCrear.js";
import { DEFINICIONES_PUBLICOS, crearHerramientasPublicos } from "./herramientasPublicos.js";
import { DEFINICIONES_BORRADOR, crearHerramientasBorrador, COMO_SE_DA_POR_REVISADO } from "./herramientasBorradorAnuncios.js";

/** Un error del pedido: vuelve a Claude con `isError`, no como fallo del servidor. */
export class ErrorAnunciosMCP extends Error {}

const leeMeta = { readOnlyHint: true, openWorldHint: true };
const escribeMeta = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const clienteP = { type: "string", description: "Nombre del cliente (o su id). Basta con parte del nombre." };
const nivelP = { type: "string", enum: ["campana", "conjunto", "anuncio"], description: "Qué es el id: una campaña, un conjunto o un anuncio (lo dice ver_anuncios entre corchetes)." };
const idP = { type: "string", description: "El id de Meta, como lo da ver_anuncios: «[conjunto 1203…]» → 1203…" };
const confirmadoP = { type: "boolean", description: "Sólo con el sí de la persona, después de enseñarle lo que gasta. Nunca por tu cuenta." };

export const DEFINICIONES_ANUNCIOS = Object.freeze([
  {
    name: "ver_anuncios",
    description:
      "El árbol del Ads Manager de un cliente, como la pestaña Anuncios: cada campaña (encendida o en pausa) con su [id], su estado, " +
      "su presupuesto y lo de los últimos 30 días (gasto, resultados y costo por resultado). Con `campana` (su id), además sus " +
      "conjuntos y anuncios con su [id], estado y cifras. Los ids son los que piden pausar_anuncios, activar_anuncios y " +
      "cambiar_presupuesto_anuncios. Qué hacer con cada cosa (el 3Q y el número mágico) lo dice revisar_campanas. Sólo lee de Meta.",
    inputSchema: {
      type: "object",
      properties: { cliente: clienteP, campana: { type: "string", description: "El id de una campaña para ver sus conjuntos y anuncios." } },
      required: ["cliente"],
    },
    annotations: leeMeta,
  },
  {
    name: "pausar_anuncios",
    description:
      "Pausa una campaña, un conjunto o un anuncio del Ads Manager del cliente (deja de salir y de gastar). No gasta, así que no pide " +
      "confirmación; aun así, di a la persona qué vas a pausar antes de hacerlo si no te lo pidió ella.",
    inputSchema: { type: "object", properties: { cliente: clienteP, id: idP, nivel: nivelP }, required: ["cliente", "id", "nivel"] },
    annotations: escribeMeta,
  },
  {
    name: "activar_anuncios",
    description:
      "Enciende una campaña, un conjunto o un anuncio del Ads Manager del cliente. GASTA DINERO DEL CLIENTE. Sin confirmado: true NO " +
      "enciende nada: devuelve qué va a gastar (presupuesto y fechas); enséñaselo a la persona y, sólo con su sí, vuelve a llamar " +
      "con confirmado: true. Un conjunto cuyos anuncios están todos en pausa se enciende CON sus anuncios (los nombra antes). Exige poder lanzar (el administrador o a quien él se lo dio en Equipo).",
    inputSchema: { type: "object", properties: { cliente: clienteP, id: idP, nivel: nivelP, confirmado: confirmadoP }, required: ["cliente", "id", "nivel"] },
    annotations: escribeMeta,
  },
  {
    name: "cambiar_presupuesto_anuncios",
    description:
      "Sube o baja el presupuesto DIARIO de un conjunto (`conjunto`) o, si lo reparte la campaña, el de la campaña (`campana`). " +
      "Es dinero: sin confirmado: true no cambia nada y dice de qué a qué, y si es más del 20 % (el conjunto vuelve a la fase de " +
      "aprendizaje). Enséñaselo a la persona y, con su sí, repite con confirmado: true. Exige poder lanzar.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, conjunto: { type: "string", description: "El id del conjunto (ver_anuncios con su campaña)." },
        campana: { type: "string", description: "O el id de la campaña, si el presupuesto lo lleva ella." },
        diario: { type: "number", description: "El presupuesto diario nuevo, en la moneda de la cuenta (10 = 10 $ al día)." },
        confirmado: confirmadoP,
      },
      required: ["cliente", "diario"],
    },
    annotations: escribeMeta,
  },
  {
    name: "borradores_de_anuncios",
    description:
      "Los borradores de campaña de un cliente (los de Anuncios → Crear, también los armados desde el plan de campañas): nombre, " +
      "quién y cuándo. Con `borrador` (su id), el borrador entero y lo que le falta para crearlo. Sólo lee.",
    inputSchema: { type: "object", properties: { cliente: clienteP, borrador: { type: "string", description: "El id de un borrador." } }, required: ["cliente"] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "crear_campana_anuncios",
    description:
      "Crea en el Ads Manager del cliente la campaña de un borrador (de plan_a_borrador_anuncios, editar_borrador_anuncios o de la pantalla). " +
      "lanzar: false la crea EN PAUSA (no gasta); lanzar: true la crea y la enciende (GASTA, y exige poder lanzar). Siempre: sin " +
      "confirmado: true no crea nada y devuelve el resumen (y lo que se gasta si se lanza); enséñaselo a la persona y, con su sí, " +
      "repite con confirmado: true. Al crearla, el borrador se borra.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: clienteP, borrador: { type: "string", description: "El id del borrador (borradores_de_anuncios)." },
        lanzar: { type: "boolean", description: "true: crearla y encenderla. Sin él, en pausa." },
        confirmado: confirmadoP,
      },
      required: ["cliente", "borrador"],
    },
    annotations: escribeMeta,
  },
  ...DEFINICIONES_BORRADOR,
  ...DEFINICIONES_PUBLICOS,
].map(conParametroCuenta));

const cifrasEnTexto = (n, moneda) => {
  const c = n?.cifras;
  if (!c || !(c.gasto > 0)) return "sin gasto en 30 días";
  const partes = [`gastó ${formatoMoneda(c.gasto, moneda)}`];
  if (c.resultados != null) {
    partes.push(`${c.resultados} ${n.nombreResultado || "resultados"}${c.costoPorResultado != null ? ` a ${formatoMoneda(c.costoPorResultado, moneda)} c/u` : ""}`);
  }
  return partes.join(" · ");
};
const presupuestoEnTexto = (n, moneda) => (n.presupuestoDiario ? `${formatoMoneda(n.presupuestoDiario, moneda)} al día`
  : n.presupuestoTotal ? `${formatoMoneda(n.presupuestoTotal, moneda)} en total` : "");
const fila = (n, moneda, que) => {
  const p = presupuestoEnTexto(n, moneda);
  return `[${que} ${n.id}] «${n.nombre}» — ${estadoAnuncio(n.estado).texto}${p ? ` · ${p}` : ""} · ${cifrasEnTexto(n, moneda)}`;
};

/** El borrador en texto: lo que se crea y lo que gasta. `dePagina`: el WhatsApp de la página, si se leyó. */
function resumenDelBorrador(b, moneda, { dePagina = "" } = {}) {
  const objetivo = OBJETIVOS[b.objetivo]?.nombre ?? b.objetivo;
  const reparte = reparteLaCampana(b);
  const l = [
    `«${b.nombre || "Sin nombre"}» · ${objetivo}${` · a dónde lleva: ${DESTINOS[destinoDe(b)].nombre}`}${b.formularioNombre ? ` «${b.formularioNombre}»` : b.formularioId ? ` ${b.formularioId}` : ""}`,
    ...(destinoDe(b) === "whatsapp" ? [`Número de WhatsApp: ${verWhatsApp(b.whatsapp) || `FALTA escogerlo (whatsapp en editar_borrador_anuncios)${dePagina ? `; el de la página es ${verWhatsApp(dePagina)}` : ""}`}. Después de crearla no se puede cambiar.`] : []),
    ...(campanaDelBorrador(b) ? [`NO es una campaña nueva: ${b.conjuntos.length === 1 ? "el conjunto va" : "los conjuntos van"} DENTRO de «${b.enCampana.nombre}» [campaña ${b.enCampana.id}], en pausa. Lo que ya corre ahí no se toca.`] : []),
    ...(reparte ? [`Presupuesto: SIN presupuesto propio. La campaña reparte ${textoReparte(reparte, moneda)} entre todos sus conjuntos y eso no cambia; al encender los nuevos, los que ya corren pueden recibir menos.`] : []),
    ...(destinoDe(b) === "whatsapp" ? [(() => { const s = saludoDe(b, b.anuncios[0]); return s.saludo ? `Saludo del chat: «${s.saludo}» · Mensaje ya escrito: «${s.mensaje}»${b.anuncios.some((a) => a.saludo || a.mensajeChat) ? " (algún anuncio lleva el suyo)" : ""}` : "Saludo del chat: el de Meta (saludo y mensaje_chat en editar_borrador_anuncios)"; })()] : []),
    `Fechas: ${b.inicio ? `desde el ${b.inicio}` : "desde que se encienda"}${b.fin ? ` hasta el ${b.fin}` : ", sin fecha de fin"}`,
    `Conjuntos (${b.conjuntos.length}):`,
  ];
  for (const [i, c] of b.conjuntos.entries()) {
    const pub = c.publico ?? {};
    const quien = c.tipo === "personalizados" ? (pub.personalizados ?? []).map((x) => x.nombre).join(", ")
      : c.tipo === "similares" ? (pub.similares ?? []).map((x) => x.nombre).join(", ")
        : c.tipo === "intereses" ? (pub.intereses ?? []).map((x) => x.nombre).join(", ") : "";
    const monto = Number(c.presupuesto?.monto) || 0;
    l.push(`  ${i + 1}. ${c.nombre ? `${c.nombre} · ` : ""}${TIPOS_CONJUNTO[c.tipo]?.nombre ?? c.tipo}${quien ? ` (${quien})` : ""}`
      + ` · ${reparte ? "sin presupuesto propio" : monto ? `${formatoMoneda(monto, moneda)} ${c.presupuesto?.tipo === "total" ? "en total" : "al día"}` : "sin presupuesto"}`
      + ` · ${pub.edadMin ?? "?"}–${pub.edadMax ?? "?"} años${(pub.excluidos ?? []).length ? ` · sin ${(pub.excluidos ?? []).map((x) => x.nombre).join(", ")}` : ""}`
      + ((pub.puntos ?? []).length ? ` · ${pub.puntos.map((p) => `a ${p.radio} km de ${p.nombre || `${p.lat}, ${p.lng}`}`).join(", ")}` : "")
      + ((pub.ciudades ?? []).length ? ` · ${pub.ciudades.map((x) => `${x.nombre || x.key} (${Number(x.radio) > 0 ? `+${x.radio} km` : "sólo la ciudad"})`).join(", ")}` : "")
      + (c.idea ? ` · idea «${c.idea}»: anuncios ${anunciosDelConjunto(b, i).map((k) => k + 1).join(", ") || "ninguno"}` : ""));
  }
  l.push(`Anuncios (${b.anuncios.length}): ${b.anuncios.map((a, i) => `${i + 1}. ${a.nombre || a.titulo || "sin nombre"}${a.medio?.clave ? "" : a.piezaClave || a.piezaPostId || a.tarjetas?.some((t) => t.piezaClave) ? " (pieza por subir)" : " (sin pieza)"}${variantesDe(a).varios ? ` (${variantesDe(a).textos.length} textos, ${variantesDe(a).titulos.length} títulos)` : ""}`).join(" · ")}`);
  return l;
}

export function crearHerramientasAnuncios({ env, acceso, resolverCliente, usuario = null, por = null, origen = "", buscarPublicacion = null }) {
  const firma = por ?? { userId: usuario?.id ?? "", nombre: `Claude (${usuario?.nombre ?? ""})`, tab: null };
  const quien = { id: usuario?.id ?? "", nombre: firma.nombre };
  const puedeLanzar = usuario?.rol === "admin" || Boolean(usuario?.puedeLanzar);
  const sinPermiso = (que) => new ErrorAnunciosMCP(
    `${usuario?.nombre || "Quien conectó a Claude"} no tiene permiso para ${que}: gasta dinero del cliente. Lo da el administrador en Equipo («Puede lanzar anuncios»). No lo intentes por otro camino.`,
  );

  /** El módulo de anuncios del Worker, y los errores del pedido (los de Meta y los de la ruta) como ErrorAnunciosMCP. */
  const conMeta = async (f) => {
    const lib = await import("./anuncios.js");
    try { return await f(lib); } catch (e) {
      if (e instanceof ErrorAnunciosMCP) throw e;
      if (e instanceof lib.ErrorAnuncios || e?.name === "ErrorMeta") throw new ErrorAnunciosMCP(lib.mensajeAnuncios(e));
      throw e;
    }
  };
  /** El cliente, su cuenta publicitaria y el token (o el motivo por el que no). */
  const deMeta = async (lib, cliente) => {
    const c = await resolverCliente(cliente);
    const { cuenta } = await lib.clienteYCuenta(acceso, c.id);
    const token = await lib.exigirPermisos(await lib.conexionMeta(env, acceso));
    return { c, cuenta, token };
  };
  const avisar = (c) => difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: c.id, por: firma });

  const { herramientas, conVideosAlDia, ayudas, cuentaDe } = crearHerramientasBorrador({
    env, acceso, resolverCliente, buscarPublicacion, origen, conMeta, deMeta, avisar, sinPermiso, puedeLanzar, quien, ErrorMCP: ErrorAnunciosMCP, resumenDelBorrador,
  });

  return {
    ...herramientas,
    ...crearHerramientasPublicos({ env, acceso, resolverCliente, conMeta, deMeta, avisar, quien, ErrorMCP: ErrorAnunciosMCP, resumenDelBorrador, ayudas, cuentaDe }),

    ver_anuncios: ({ cliente, campana } = {}) => conMeta(async (lib) => {
      const { c, cuenta, token } = await deMeta(lib, cliente);
      const rango = rangoInsights({ rango: 30 });
      const [campanas, registros] = await Promise.all([lib.listarCampanas(env, token, cuenta, rango), acceso.leer("campanas_anuncios", { client_id: c.id })]);
      const porId = new Map(registros.map((x) => [x.campana_id, x]));
      const lista = { campanas: campanas.map((x) => lib.campanaPublica(x, cuenta.moneda, porId.get(String(x.id)))) };
      let detalles = {};
      if (campana) {
        const id = String(campana).trim();
        let elegida = lista.campanas.find((x) => x.id === id);
        if (!elegida) {
          // Una cuenta con cientos de campañas no cabe en la lista: se le pregunta a Meta por ésta antes de decir que no.
          const suelta = await lib.campanaDeLaCuenta(env, token, cuenta, id);
          if (suelta) { elegida = lib.campanaPublica(suelta, cuenta.moneda, porId.get(id)); lista.campanas.push(elegida); }
        }
        if (!elegida) throw new ErrorAnunciosMCP(`La campaña ${campana} no es de la cuenta de ${c.name}. Llama sin campana para ver sus ids.`);
        detalles = { [elegida.id]: lib.detallePublico(await lib.detalleCampana(env, token, elegida.id, rango), cuenta.moneda) };
      }
      const arbol = armarArbol({ lista, detalles, cuenta: cuenta.externo_id });
      const moneda = cuenta.moneda;
      const l = [`Anuncios de ${c.name} · cuenta «${cuenta.nombre}» (${moneda}) · últimos 30 días`];
      if (!arbol.length) l.push("La cuenta no tiene campañas.");
      for (const n of arbol) {
        if (campana && n.id !== String(campana).trim()) continue;
        l.push("", fila(n, moneda, "campaña") + (n.desdeApp ? ` · creada desde la aplicación por ${n.desdeApp.creadoPor}` : ""));
        for (const s of n.conjuntos ?? []) {
          l.push(`  ${fila(s, moneda, "conjunto")}`);
          for (const a of s.anuncios ?? []) l.push(`    ${fila(a, moneda, "anuncio")}${a.titulo ? ` · «${a.titulo}»` : ""}`);
        }
      }
      if (!campana && arbol.length) l.push("", "Para ver los conjuntos y anuncios de una campaña, llama con campana: su id. El 3Q de lo que corre: revisar_campanas.");
      return l.join("\n");
    }),

    pausar_anuncios: ({ cliente, id, nivel } = {}) => conMeta(async (lib) => {
      const { c, cuenta, token } = await deMeta(lib, cliente);
      if (nivel === "campana") {
        const camp = await lib.campanaDeLaCuenta(env, token, cuenta, id);
        if (!camp) throw new ErrorAnunciosMCP(`La campaña ${id} no es de la cuenta de ${c.name}.`);
        const registro = await acceso.leerUno("campanas_anuncios", { campana_id: String(camp.id), client_id: c.id });
        const status = await lib.cambiarEstado(env, token, { campanaId: String(camp.id), registro, activar: false });
        if (registro) await acceso.actualizar("campanas_anuncios", { id: registro.id }, { estado: status, updated_at: ahora() });
        await lib.apuntar(acceso, { clientId: c.id, campanaId: camp.id, accion: "pausar", usuario: quien, detalle: { nombre: camp.name ?? "" } });
        avisar(c);
        return `Pausada la campaña «${camp.name}» de ${c.name}: ya no sale ni gasta. Se vuelve a encender con activar_anuncios.`;
      }
      const o = await lib.objetoDeLaCuenta(env, token, cuenta, id);
      if (!o) throw new ErrorAnunciosMCP(`${nivel === "anuncio" ? "El anuncio" : "El conjunto"} ${id} no es de la cuenta de ${c.name}.`);
      await lib.pausarObjeto(env, token, o.id);
      await lib.apuntar(acceso, { clientId: c.id, campanaId: o.id, accion: "pausar", usuario: quien, detalle: { nombre: o.name ?? "" } });
      avisar(c);
      return `Pausado ${nivel === "anuncio" ? "el anuncio" : "el conjunto"} «${o.name}» de ${c.name}.`;
    }),

    activar_anuncios: ({ cliente, id, nivel, confirmado = false } = {}) => conMeta(async (lib) => {
      if (!puedeLanzar) throw sinPermiso("encender anuncios");
      const { c, cuenta, token } = await deMeta(lib, cliente);
      if (nivel === "campana") {
        const camp = await lib.campanaDeLaCuenta(env, token, cuenta, id);
        if (!camp) throw new ErrorAnunciosMCP(`La campaña ${id} no es de la cuenta de ${c.name}.`);
        const resumen = lib.resumenDeCampana(camp, cuenta.moneda);
        if (confirmado !== true) {
          return ["NO SE ENCENDIÓ NADA.", `Encender la campaña «${camp.name}» de ${c.name} gasta: ${resumen}.`, "",
            "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con confirmado: true."].join("\n");
        }
        const registro = await acceso.leerUno("campanas_anuncios", { campana_id: String(camp.id), client_id: c.id });
        const status = await lib.cambiarEstado(env, token, { campanaId: String(camp.id), registro, activar: true });
        if (registro) {
          await acceso.actualizar("campanas_anuncios", { id: registro.id }, {
            estado: status, updated_at: ahora(), activada_por: quien.nombre, activada_at: ahora(),
          });
        }
        await lib.apuntar(acceso, { clientId: c.id, campanaId: camp.id, accion: "activar", usuario: quien, detalle: { nombre: camp.name ?? "", resumen } });
        avisar(c);
        return `Encendida la campaña «${camp.name}» de ${c.name}: ${resumen}. Meta la revisa antes de que salga (puede tardar).`;
      }
      const o = await lib.objetoParaActivar(env, token, cuenta, id, nivel);
      if (!o) throw new ErrorAnunciosMCP(`${nivel === "anuncio" ? "El anuncio" : "El conjunto"} ${id} no es de la cuenta de ${c.name}.`);
      const conAnuncios = lib.anunciosPorEncender(o, nivel);
      const resumen = lib.resumenDeActivar(o, nivel, cuenta.moneda, conAnuncios);
      if (confirmado !== true) {
        return ["NO SE ENCENDIÓ NADA.", `Encender ${nivel === "anuncio" ? "el anuncio" : "el conjunto"} «${o.name}» de ${c.name}: ${resumen}.`, "",
          "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con confirmado: true."].join("\n");
      }
      await lib.activarConAnuncios(env, token, o.id, conAnuncios);
      await lib.apuntar(acceso, { clientId: c.id, campanaId: o.id, accion: "activar", usuario: quien, detalle: { nombre: o.name ?? "", resumen } });
      avisar(c);
      return `Encendido ${nivel === "anuncio" ? "el anuncio" : "el conjunto"} «${o.name}» de ${c.name}. ${resumen}.`;
    }),

    cambiar_presupuesto_anuncios: ({ cliente, conjunto, campana, diario, confirmado = false } = {}) => conMeta(async (lib) => {
      if (!puedeLanzar) throw sinPermiso("cambiar el presupuesto");
      const { c, cuenta, token } = await deMeta(lib, cliente);
      if (Boolean(conjunto) === Boolean(campana)) throw new ErrorAnunciosMCP("Di de quién es el presupuesto: conjunto o campana (uno de los dos).");
      const o = campana ? await lib.campanaDeLaCuenta(env, token, cuenta, campana) : await lib.objetoDeLaCuenta(env, token, cuenta, conjunto, { conPresupuesto: true });
      const que = campana ? "de la campaña" : "del conjunto";
      if (!o) throw new ErrorAnunciosMCP(`${campana ? `La campaña ${campana}` : `El conjunto ${conjunto}`} no es de la cuenta de ${c.name}.`);
      if (conjunto && !o.daily_budget && !o.lifetime_budget) throw new ErrorAnunciosMCP(`El conjunto «${o.name}» no lleva presupuesto propio: lo reparte su campaña. Llama con campana: el id de la campaña (ver_anuncios).`);
      const { menores, resumen, antes, nuevo } = lib.cambioDePresupuesto(o, diario, cuenta, { que: campana ? "campana" : "conjunto" });
      if (confirmado !== true) {
        return ["NO SE CAMBIÓ NADA.", `El presupuesto ${que} «${o.name}» de ${c.name}: ${resumen}.`, "",
          "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con lo mismo y confirmado: true."].join("\n");
      }
      await lib.presupuestoDeConjunto(env, token, o.id, menores);
      await lib.apuntar(acceso, { clientId: c.id, campanaId: o.id, accion: "presupuesto", usuario: quien, detalle: { nombre: o.name ?? "", resumen, antes, despues: nuevo } });
      avisar(c);
      return `Cambiado el presupuesto ${que} «${o.name}» de ${c.name}: ${resumen}.`;
    }),

    borradores_de_anuncios: async ({ cliente, borrador } = {}) => {
      const c = await resolverCliente(cliente);
      if (!borrador) {
        const filas = await acceso.leer("anuncios_borradores", { client_id: c.id }, "updated_at desc", 100);
        if (!filas.length) return `${c.name} no tiene borradores de campaña. Se arman desde el plan del mes con plan_a_borrador_anuncios, desde cero con editar_borrador_anuncios o en Anuncios → Crear.`;
        return [`Borradores de campaña de ${c.name}:`, ...filas.map((f) =>
          `[borrador ${f.id}] «${f.nombre || "Sin nombre"}»${f.origen === "plan" ? " (del plan de campañas)" : f.origen === "lote" ? " (de un lote de piezas)" : ""} · cambiado ${String(f.updated_at).slice(0, 10)}${f.cambiado_por ? ` por ${f.cambiado_por}` : ""}`)].join("\n");
      }
      const f = await acceso.leerUno("anuncios_borradores", { id: String(borrador), client_id: c.id });
      if (!f) throw new ErrorAnunciosMCP(`El borrador ${borrador} no es de ${c.name}.`);
      const cuenta = await cuentaDelCliente(acceso, c.id);
      const moneda = cuenta?.moneda || "USD";
      const b = normalizarBorrador(JSON.parse(f.borrador || "{}"));
      const hoy = fechaEnZona(new Date(), cuenta?.zona_horaria || "America/Panama");
      const errores = validarBorrador(b, { moneda, minimoDiario: cuenta?.minimo_diario, hoy });
      return [
        `[borrador ${f.id}] de ${c.name}${cuenta ? "" : " (el cliente no tiene cuenta publicitaria asignada: no se puede crear)"}`,
        ...resumenDelBorrador(b, moneda),
        `Si se lanza: ${resumenDeLanzar(b, moneda).texto}`,
        errores.length ? `Le falta para crearlo (se completa con editar_borrador_anuncios o en Anuncios → Crear):\n${errores.map((e) => `  · ${e.mensaje}`).join("\n")}` : "Está completo: revísalo con revisar_borrador_anuncios y créalo con crear_campana_anuncios.",
      ].join("\n");
    },

    crear_campana_anuncios: ({ cliente, borrador, lanzar = false, confirmado = false } = {}) => conMeta(async (lib) => {
      if (lanzar === true && !puedeLanzar) throw sinPermiso("lanzar anuncios");
      const c = await resolverCliente(cliente);
      const f = await acceso.leerUno("anuncios_borradores", { id: String(borrador), client_id: c.id });
      if (!f) throw new ErrorAnunciosMCP(`El borrador ${borrador} no es de ${c.name}.`);
      if (lanzar === true && campanaDelBorrador(JSON.parse(f.borrador || "{}"))) throw new ErrorAnunciosMCP("Los conjuntos que se agregan a una campaña que ya existe nacen en pausa. Llama sin lanzar; después se encienden con activar_anuncios (el conjunto, que enciende también sus anuncios), con el sí de la persona.");
      const { cuenta } = await lib.clienteYCuenta(acceso, c.id);
      const b = await conVideosAlDia(lib, c, normalizarBorrador(JSON.parse(f.borrador || "{}")));
      const hoy = fechaEnZona(new Date(), cuenta.zona_horaria || "America/Panama");
      const errores = validarBorrador(b, { moneda: cuenta.moneda, minimoDiario: cuenta.minimo_diario, hoy });
      if (errores.length) {
        throw new ErrorAnunciosMCP(`El borrador no está listo (se completa con editar_borrador_anuncios o en Anuncios → Crear):\n${errores.map((e) => `  · ${e.mensaje}`).join("\n")}`);
      }
      const gasto = resumenDeLanzar(b, cuenta.moneda).texto;
      // La revisión antes de publicar, con lo guardado (sin pedir nada a Meta): lo rojo no se crea y lo amarillo se
      // le enseña a la persona junto con lo demás.
      const { hechosGuardados } = await import("./revisionPrevia.js");
      const { revisionPrevia, NOMBRE_LUZ } = await import("../../src/lib/revisionPrevia.js");
      const { hechos, paginaId } = await hechosGuardados(acceso, { cliente: c, cuenta });
      // El número que va a salir se dice ANTES: es lo único que Meta no deja corregir después.
      const deQuien = campanaDelBorrador(b);
      const token = confirmado !== true && (deQuien || destinoDe(b) === "whatsapp") ? await lib.conexionMeta(env, acceso).then((x) => lib.exigirPermisos(x)).catch(() => null) : null;
      if (token && deQuien) {
        hechos.enCampana = await (await import("./campanaExistente.js")).hechoDeCampana(env, token, cuenta, b);
        // El presupuesto de la campaña, el de ahora: pudo cambiar desde que se armó el borrador.
        if (hechos.enCampana?.reparte && b.enCampana.reparte) b.enCampana = { ...b.enCampana, reparte: hechos.enCampana.reparte };
      }
      if (confirmado !== true && destinoDe(b) === "whatsapp") {
        const { whatsappDeLaPagina } = await import("./whatsappAnuncios.js");
        const w = await whatsappDeLaPagina(env, token, paginaId);
        hechos.whatsapp = w.conectado; hechos.whatsappNumero = w.numero;
      }
      const revision = revisionPrevia({ borrador: b, moneda: cuenta.moneda, minimoDiario: cuenta.minimo_diario, hoy, hechos });
      const avisos = revision.puntos.filter((p) => p.luz === "rojo" || p.luz === "amarillo").map((p) => `  · ${NOMBRE_LUZ[p.luz]}: ${p.titulo}${p.texto ? ` ${p.texto}` : ""}${p.luz === "rojo" && p.aceptable ? ` [${p.id}]` : ""}`);
      if (!revision.puedeSubir) {
        throw new ErrorAnunciosMCP(`La revisión antes de publicar tiene algo en rojo y no se puede crear:\n${avisos.join("\n")}\nSe corrige con editar_borrador_anuncios o en Anuncios → Crear. ${COMO_SE_DA_POR_REVISADO}`);
      }
      if (confirmado !== true) {
        return [
          "NO SE CREÓ NADA.",
          `${deQuien ? "Esto se agregaría a una campaña que ya existe" : "Esto se crearía"} en el Ads Manager de ${c.name} (cuenta «${cuenta.nombre}»):`,
          ...resumenDelBorrador(b, cuenta.moneda, { dePagina: hechos.whatsappNumero }),
          lanzar === true ? `Y se ENCENDERÍA: gasta ${gasto}.` : "Se crea EN PAUSA: no gasta hasta encenderla.",
          ...(avisos.length ? ["La revisión antes de publicar avisa de esto (díselo a la persona):", ...avisos] : ["La revisión antes de publicar no ve nada delicado en los textos (el enlace, el píxel y lo escrito dentro de la pieza los mira revisar_borrador_anuncios)."]),
          "",
          "Enséñaselo a la persona y, sólo con su sí, vuelve a llamar con lo mismo y confirmado: true.",
        ].join("\n");
      }
      const llave = await lib.exigirPermisos(await lib.conexionMeta(env, acceso));
      const creada = await lib.crearCampana(env, llave, acceso, { cliente: c, cuenta, borrador: b, usuario: quien });
      // Creada: el borrador sobra. Si no se puede borrar, se queda (no se pierde nada).
      await acceso.borrar("anuncios_borradores", { id: f.id, client_id: c.id }).catch(() => {});
      avisar(c);
      const retoques = creada.retoquesSinApagar ? " OJO: Meta no aceptó apagar sus retoques automáticos desde aquí; se apagan en el Ads Manager (en cada anuncio, «Mejoras de Advantage+»)." : "";
      // Qué quedó, qué no y qué falta a mano (se volvió a leer la campaña en Meta): díselo a la persona tal cual.
      const quedo = creada.comprobacion ? `\n${textoDeLoCreado(creada.comprobacion)}` : "";
      if (creada.enCampana) {
        return `${creada.conjuntos.length === 1 ? "Agregado 1 conjunto" : `Agregados ${creada.conjuntos.length} conjuntos`} EN PAUSA a la campaña «${creada.nombre}» de ${c.name} [campaña ${creada.campana_id}]: ${creada.conjuntos.map((x) => `[conjunto ${x}]`).join(" ")} con ${creada.anuncios.map((x) => `[anuncio ${x}]`).join(" ")}. No gastan hasta encender cada conjunto (activar_anuncios con su id: enciende también sus anuncios).${creada.comprobacion ? "" : retoques}${quedo}`;
      }
      if (lanzar !== true) return `Creada EN PAUSA la campaña «${creada.nombre}» de ${c.name} [campaña ${creada.campana_id}]. No gasta hasta encenderla (activar_anuncios).${creada.comprobacion ? "" : retoques}${quedo}`;
      try {
        const status = await lib.cambiarEstado(env, llave, { campanaId: String(creada.campana_id), registro: creada, activar: true });
        await acceso.actualizar("campanas_anuncios", { id: creada.id }, {
          estado: status, updated_at: ahora(), activada_por: quien.nombre, activada_at: ahora(),
        });
        await lib.apuntar(acceso, { clientId: c.id, campanaId: creada.campana_id, accion: "activar", usuario: quien, detalle: { nombre: creada.nombre, resumen: gasto } });
        avisar(c);
        return `Creada y ENCENDIDA la campaña «${creada.nombre}» de ${c.name} [campaña ${creada.campana_id}]: ${gasto}. Meta la revisa antes de que salga.${quedo}`;
      } catch (e) {
        return `Creada la campaña «${creada.nombre}» de ${c.name} [campaña ${creada.campana_id}], pero NO se encendió: ${lib.mensajeAnuncios(e)} Está EN PAUSA (no gasta); se enciende con activar_anuncios.${quedo}`;
      }
    }),
  };
}
