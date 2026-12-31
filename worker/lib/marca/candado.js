// ============================================================
// El CANDADO de la marca (docs/propuesta-estilos-de-marca.md, Fase 1)
//
// Decisión de Juan (2026-12-08): nada de la marca —la voz, el léxico, la identidad de video, el personaje, los estilos
// de video, de edición y del catálogo, las estructuras de guion, las notas del cerebro— se cambia por MCP (ni por el chat
// de alguien que no aprueba) sin su aprobación. Abri y cualquier Claude PROPONEN; sólo aprueba quien fundó el espacio.
//
// Cómo: antes de ejecutar una herramienta, `pideCandado` mira si ESA llamada escribiría la marca (muchas leen y escriben
// con la misma herramienta: sin «guardar» sólo enseñan). Si escribe, no se ejecuta: `proponer` guarda la herramienta y
// sus argumentos en `marca_propuestas` y avisa a quien aprueba. Al aprobar en la pantalla, `decidir` ejecuta LA MISMA
// herramienta con los mismos datos (crearHerramientasMCP, sin pasar por aquí). Las llamadas que sólo muestran (la
// primera de guardar_en_cerebro sin confirmado, la de estilo_de_edicion sin confirmado) pasan: devuelven lo que se
// guardaría, que es justo lo que Claude enseña antes de proponer.
// ============================================================

import { uuid, ahora } from "../ids.js";
import { avisar } from "../equipo.js";
import { difundir } from "../vivo.js";
import { avisarPropuesta } from "../telegram.js";

const leerJSON = (t, d) => { try { return typeof t === "string" ? JSON.parse(t) : (t ?? d); } catch { return d; } };
/** El sí de la persona. Las conexiones con el esquema de antes mandan los booleanos como texto. */
const dicho = (v) => v === true || v === "true";
const definido = (v) => v !== undefined && v !== null;

/**
 * Las herramientas con candado: nombre → si ESTA llamada escribe la marca. Una herramienta nueva que cambie la marca
 * se añade aquí (tests/migracion/estilosMarca.test.js comprueba que todas existen).
 */
export const CANDADO = Object.freeze({
  voz_de_marca: (a) => definido(a.voz) && String(a.voz).trim() !== "",
  lexico_de_marca: (a) => a.reglas !== undefined,
  identidad_video: (a) => definido(a.guardar),
  personaje_video: (a) => ["piel", "pelo", "ropa", "accesorio", "nombre", "imagenes"].some((k) => a[k] !== undefined),
  guardar_estilo_video: () => true,
  estilo_de_edicion: (a) => (definido(a.guardar) || a.quitar === true) && a.confirmado === true,
  guardar_estructura: () => true,
  eliminar_estructura: () => true,
  guardar_en_cerebro: (a) => a.confirmado === true,
  borrar_nota_cerebro: (a) => dicho(a.confirmado),
  guardar_estilo: () => true,
  quitar_estilo: () => true,
  // Corregir los datos y el kit (worker/lib/herramientasFicha.js): sin `confirmado` sólo enseñan lo que cambiaría.
  ficha_del_cliente: (a) => dicho(a.confirmado),
  kit_de_marca: (a) => dicho(a.confirmado),
  plantilla_de_diseno: (a) => dicho(a.confirmado),
  corregir_catalogo: (a) => dicho(a.confirmado),
  recuperar_version: (a) => dicho(a.confirmado) && definido(a.version),
});

/** Las que saben decir qué cambiarían llamadas sin `confirmado`: se comprueban así ANTES de proponer. */
export const CON_PREVIA = Object.freeze(new Set(["ficha_del_cliente", "kit_de_marca", "plantilla_de_diseno", "corregir_catalogo", "recuperar_version", "borrar_nota_cerebro"]));

/** Si esta llamada cambia la marca (y por eso se propone en vez de hacerse). Pura. */
export function pideCandado(nombre, argumentos = {}) {
  const f = CANDADO[nombre];
  return Boolean(f && f(argumentos ?? {}));
}

/** Quien aprueba los cambios de marca: quien fundó el espacio (su id ES el del espacio). Pura. */
export const apruebaMarca = (usuario) => Boolean(usuario?.id) && usuario.id === usuario.ownerId && !usuario.soloLectura;

/**
 * ¿Lo que guarda su Claude queda APLICADO sin otra aprobación? En una EMPRESA de una sola persona, sí: quien se lo pide
 * es quien lo aprobaría, y tener que ir a otra pantalla dejaba su marca a medias. Con equipo, y en la agencia (que no
 * lleva `empresa`), el candado sigue igual.
 */
export async function aplicaDirecto(acceso, usuario) {
  if (!usuario?.empresa || !apruebaMarca(usuario)) return false;
  return (await acceso.leerColumnas("memberships", ["user_id"], {}, "created_at asc", 2)).length === 1;
}

const QUE = Object.freeze({
  voz_de_marca: "cambiar la voz de la marca",
  lexico_de_marca: "cambiar el léxico de la marca",
  identidad_video: "cambiar la identidad de video",
  personaje_video: "cambiar el personaje de los videos",
  guardar_estilo_video: "guardar un estilo de video",
  estilo_de_edicion: "cambiar un estilo de edición",
  guardar_estructura: "guardar una estructura de guion (de toda la agencia)",
  eliminar_estructura: "quitar una estructura de guion (de toda la agencia)",
  guardar_en_cerebro: "guardar una nota en el cerebro",
  borrar_nota_cerebro: "borrar una nota del cerebro",
  guardar_estilo: "guardar un estilo de la marca",
  quitar_estilo: "quitar un estilo de la marca",
  ficha_del_cliente: "corregir los datos del cliente",
  kit_de_marca: "corregir el kit de marca",
  plantilla_de_diseno: "cambiar una plantilla de diseño",
  corregir_catalogo: "corregir el catálogo",
  recuperar_version: "recuperar lo que había antes",
});

/** Un resumen legible de lo que se propone (lo que ve quien aprueba). Pura. */
export function resumenDePropuesta(nombre, a = {}) {
  const que = QUE[nombre] ?? nombre;
  const detalle = nombre === "guardar_en_cerebro" ? `«${String(a.titulo ?? a.nota ?? "").slice(0, 80)}»: ${String(a.texto ?? "").slice(0, 300)}`
    : nombre === "guardar_estilo" ? `«${String(a.estilo?.nombre ?? a.estilo?.fabrica ?? a.nombre ?? "").slice(0, 80)}»`
      : nombre === "voz_de_marca" ? `voz ${a.voz}`
        : nombre === "guardar_estilo_video" ? `«${String(a.nombre ?? "").slice(0, 80)}» desde el video ${a.video_id ?? ""}`
          : JSON.stringify(Object.fromEntries(Object.entries(a).filter(([k]) => !["cliente", "confirmado", "codigo_manual"].includes(k)))).slice(0, 300);
  return `${que}${detalle ? `: ${detalle}` : ""}`.slice(0, 600);
}

/**
 * Guarda la propuesta y avisa a quien aprueba. → el texto que vuelve a Claude (no es un error: lo que pidió queda
 * propuesto, y lo tiene que decir así).
 */
export async function proponer(env, acceso, usuario, { nombre, argumentos = {}, cliente = null, detalle = "" }) {
  const limpios = Object.fromEntries(Object.entries(argumentos ?? {}).filter(([k]) => k !== "codigo_manual"));
  // `detalle`: qué cambia de verdad («antes → después»), si la herramienta lo sabe decir. Es lo que lee quien aprueba.
  const resumen = detalle ? `${QUE[nombre] ?? nombre}: ${detalle}`.slice(0, 600) : resumenDePropuesta(nombre, limpios);
  const fila = {
    id: uuid(), client_id: cliente?.id ?? null, herramienta: nombre, argumentos: JSON.stringify(limpios), resumen,
    estado: "pendiente", resultado: "", propuesto_por: usuario?.id ?? null, propuesto_nombre: String(usuario?.nombre ?? "").slice(0, 80),
    decidido_por: null, created_at: ahora(), decidido_at: null,
  };
  await acceso.insertar("marca_propuestas", fila);
  const por = { userId: usuario?.id ?? null, nombre: `Claude (${usuario?.nombre ?? ""})` };
  await avisar(env, acceso, {
    para: [acceso.ownerId], tipo: "marca", por,
    texto: `Cambio de marca propuesto${cliente ? ` para ${cliente.name}` : ""}: ${resumen}`.slice(0, 480),
    enlace: cliente ? `/cliente/${cliente.id}/marca/kit#propuestas` : "/ajustes#propuestas",
  });
  difundir(env, acceso.ownerId, { tipo: "marca:propuestas", clientId: cliente?.id ?? null, por });
  await avisarPropuesta(env, acceso, fila, { cliente, detalle: String(detalle).split("; ").join("\n") });
  return [
    `PROPUESTO, NO APLICADO: ${resumen}.`,
    `Los cambios de la marca${cliente ? ` de ${cliente.name}` : ""} sólo los aprueba ${usuario?.empresa ? "quien administra este espacio" : "quien lleva la agencia"}: le llegó el aviso y lo verá en Marca → Estilos (Cambios propuestos). Díselo así a la persona: queda pendiente de aprobación, no está guardado todavía. No lo repitas ni busques otro camino para guardarlo.`,
  ].join("\n");
}

/** Las propuestas (las pendientes primero; de un cliente o todas). */
export async function listarPropuestas(acceso, { clientId = null, limite = 40 } = {}) {
  const filas = await acceso.leer("marca_propuestas", clientId ? { client_id: clientId } : {}, "created_at desc", limite);
  return filas.map((f) => ({ ...f, argumentos: leerJSON(f.argumentos, {}) }))
    .sort((a, b) => (a.estado === "pendiente") === (b.estado === "pendiente") ? 0 : a.estado === "pendiente" ? -1 : 1);
}

/**
 * Aprueba o rechaza. Aprobar ejecuta la herramienta con sus argumentos, como la pidió Claude, con quien aprueba como
 * autor (`ejecutar(nombre, argumentos)` → el resultado MCP). Una propuesta ya decidida no se decide otra vez.
 */
export async function decidir(env, acceso, usuario, id, accion, ejecutar) {
  if (!apruebaMarca(usuario)) return { error: `Sólo ${usuario?.empresa ? "quien creó esta cuenta" : "quien lleva la agencia"} aprueba los cambios de la marca.`, estado: 403 };
  const f = await acceso.leerUno("marca_propuestas", { id });
  if (!f) return { error: "No existe esa propuesta.", estado: 404 };
  if (f.estado !== "pendiente") return { error: `Esa propuesta ya está ${f.estado}.`, estado: 409 };
  // Se marca ANTES de ejecutar (con la condición de seguir pendiente): dos clics no la aplican dos veces.
  const n = await acceso.actualizar("marca_propuestas", { id, estado: "pendiente" }, { estado: accion === "aprobar" ? "aprobada" : "rechazada", decidido_por: usuario.id, decidido_at: ahora() });
  if (!n) return { error: "Otra persona la decidió a la vez.", estado: 409 };
  let resultado = "";
  if (accion === "aprobar") {
    const r = await ejecutar(f.herramienta, leerJSON(f.argumentos, {}));
    resultado = (r?.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n").slice(0, 2000);
    if (r?.isError) {
      await acceso.actualizar("marca_propuestas", { id }, { estado: "fallida", resultado });
      difundir(env, acceso.ownerId, { tipo: "marca:propuestas", clientId: f.client_id });
      return { ok: false, estado: "fallida", resultado };
    }
    await acceso.actualizar("marca_propuestas", { id }, { resultado });
  }
  difundir(env, acceso.ownerId, { tipo: "marca:propuestas", clientId: f.client_id });
  if (f.client_id) difundir(env, acceso.ownerId, { tipo: "estudio", clientId: f.client_id });
  return { ok: true, estado: accion === "aprobar" ? "aprobada" : "rechazada", resultado };
}
