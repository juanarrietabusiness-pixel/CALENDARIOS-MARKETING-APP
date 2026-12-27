// ============================================================
// El FORMULARIO DE ONBOARDING de un cliente (D1)
//
//   · Un enlace por cliente (`/formulario?t=…`, sin sesión) que se crea UNA vez y se reutiliza: «Enviar formulario»
//     copia siempre el mismo, aunque se pulse en otro día o desde otro teléfono.
//   · Lo que escribe el cliente se guarda SOLO mientras escribe y POR CAMPO: el teléfono que guarda manda sólo lo que
//     cambió, y se junta con lo que hay en D1 (con el `updated_at` leído como condición; si otro aparato guardó
//     entremedias, se relee y se vuelve a juntar). Así sigue otro día o desde otro aparato sin pisarse.
//   · «Enviar» lo deja «por revisar» y avisa al espacio en el momento (`difundir`, tipo «formulario»). Si corrige
//     después de enviarlo, vuelve a «por revisar».
//   · El calendario NO escribe en GitHub ni crea clientes: el cliente se crea en Agencia Workspace y se sincroniza
//     como siempre. Esa sesión lee las respuestas con `ver_formulario` (worker/lib/mcp.js).
//
// Los campos y la limpieza, puros, en src/lib/formularioCliente.js.
// ============================================================

import { crearAcceso } from "./acceso.js";
import { difundir } from "./vivo.js";
import { ahora, uuid, testigo as nuevoTestigo } from "./ids.js";
import { clienteDeFormularioPorTestigo, firmaEnRespuesta } from "./publico.js";
import {
  CAMPOS_FORMULARIO, limpiarCambios, aplicarCambios, progresoFormulario, respuestasPorSeccion, textoDelFormulario,
  enlaceDeFormulario, MAX_RESPUESTAS_BYTES,
} from "../../src/lib/formularioCliente.js";

export class ErrorFormulario extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

const leerJSON = (t) => {
  try {
    const v = JSON.parse(t ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

/** La fila del formulario de un cliente, o null si nunca se creó su enlace. */
export function filaDeFormulario(acceso, clientId) {
  return acceso.leerUno("formulario_cliente", { client_id: clientId });
}

/** El testigo del enlace: se crea UNA vez y se reutiliza siempre. Dos pulsaciones a la vez dejan uno solo. */
export async function crearEnlaceDeFormulario(acceso, clientId) {
  const previa = await filaDeFormulario(acceso, clientId);
  if (previa?.testigo) return previa.testigo;
  const t = ahora();
  await acceso.insertarSiNoEsta("formulario_cliente", {
    id: uuid(), client_id: clientId, testigo: nuevoTestigo(24), version_campos: CAMPOS_FORMULARIO.version, created_at: t, updated_at: t,
  });
  const fila = await filaDeFormulario(acceso, clientId);
  if (!fila?.testigo) throw new ErrorFormulario("No se pudo crear el enlace. Vuelve a intentarlo.", 500);
  return fila.testigo;
}

/** Lo que ve la agencia: el estado, el enlace, el avance y las respuestas por sección. */
export async function formularioDelCliente(acceso, clientId, origen = "") {
  const f = await filaDeFormulario(acceso, clientId);
  const respuestas = leerJSON(f?.respuestas);
  return {
    estado: f?.estado ?? "sin-empezar",
    testigo: f?.testigo ?? null,
    url: f?.testigo && origen ? enlaceDeFormulario(origen, f.testigo) : null,
    respuestas,
    secciones: respuestasPorSeccion(respuestas),
    progreso: progresoFormulario(respuestas),
    enviadoAt: f?.enviado_at ?? null,
    revisadoAt: f?.revisado_at ?? null,
    revisadoPor: f?.revisado_por ?? "",
    actualizado: f?.updated_at ?? null,
    versionCampos: f?.version_campos ?? "",
    versionActual: CAMPOS_FORMULARIO.version,
  };
}

/** «Marcar como revisado». Sólo lo que está por revisar (o ya revisado: no hace nada). */
export async function marcarRevisado(env, acceso, { clientId, usuario, firma = null }) {
  const f = await filaDeFormulario(acceso, clientId);
  if (!f) throw new ErrorFormulario("Este cliente todavía no tiene formulario.", 404);
  if (f.estado === "revisado") return { ok: true };
  if (f.estado !== "por-revisar") throw new ErrorFormulario("El cliente todavía no lo ha enviado.", 409);
  await acceso.actualizar("formulario_cliente", { id: f.id }, { estado: "revisado", revisado_at: ahora(), revisado_por: String(usuario?.nombre ?? "").slice(0, 80) });
  difundir(env, acceso.ownerId, { tipo: "formulario", clientId, estado: "revisado", por: firma });
  return { ok: true };
}

/** El texto para Claude (`ver_formulario`). */
export async function textoFormularioDeCliente(acceso, cliente, origen = "") {
  const d = await formularioDelCliente(acceso, cliente.id, origen);
  if (!d.testigo) {
    return `FORMULARIO DE ONBOARDING · ${cliente.name}\nTodavía no se le ha mandado: en el calendario, «Enviar formulario» en Marca → Formulario crea su enlace.`;
  }
  return textoDelFormulario({ cliente: cliente.name, ...d, enlace: d.url ?? "" });
}

// ---------- Sin sesión: la página del cliente ----------

async function delTestigo(env, testigo) {
  const c = await clienteDeFormularioPorTestigo(env.DB, testigo);
  if (!c) return null;
  return { ...c, acceso: crearAcceso(env.DB, c.ownerId) };
}

/** Lo que ve el cliente: su marca, los campos, lo que ya escribió y el estado. null si el testigo no vale. */
export async function formularioPublico(env, testigo) {
  const c = await delTestigo(env, testigo);
  if (!c) return null;
  const f = await filaDeFormulario(c.acceso, c.clientId);
  return {
    cliente: { nombre: c.nombre, color: c.color, logo: c.logo },
    // Quién firma la página: sólo en las empresas de la plataforma (0098); en la agencia la clave no aparece.
    ...(await firmaEnRespuesta(env.DB, c.ownerId)),
    campos: CAMPOS_FORMULARIO,
    respuestas: leerJSON(f?.respuestas),
    estado: f?.estado ?? "sin-empezar",
    enviadoAt: f?.enviado_at ?? null,
    actualizado: f?.updated_at ?? null,
  };
}

/** El estado al que pasa al guardar: escribir algo lo deja en borrador; si ya lo había enviado, vuelve a «por revisar». */
function estadoAlGuardar(actual, enviar) {
  if (enviar) return "por-revisar";
  if (actual === "revisado" || actual === "por-revisar") return "por-revisar";
  return "borrador";
}

/**
 * El cliente guarda (o envía). `entrada`: { cambios: { campo: valor }, sitio }. Junta los cambios con lo guardado POR
 * CAMPO, con el `updated_at` leído como condición (tres intentos). → { ok, estado, actualizado }; null si el testigo no
 * vale.
 */
export async function guardarFormularioPublico(env, testigo, entrada, { enviar = false } = {}) {
  const c = await delTestigo(env, testigo);
  if (!c) return null;
  const e = entrada && typeof entrada === "object" ? entrada : {};
  // Un robot llenó el campo que una persona no ve: se le dice que sí y no se guarda nada.
  if (String(e.sitio ?? "").trim()) return { ok: true, estado: "borrador", actualizado: null };
  const { cambios } = limpiarCambios(e.cambios);
  if (!enviar && !Object.keys(cambios).length) {
    const f = await filaDeFormulario(c.acceso, c.clientId);
    return { ok: true, estado: f?.estado ?? "sin-empezar", actualizado: f?.updated_at ?? null };
  }
  for (let intento = 0; intento < 3; intento++) {
    const f = await filaDeFormulario(c.acceso, c.clientId);
    if (!f) return null;
    const respuestas = aplicarCambios(leerJSON(f.respuestas), cambios);
    const json = JSON.stringify(respuestas);
    if (new TextEncoder().encode(json).byteLength > MAX_RESPUESTAS_BYTES) {
      throw new ErrorFormulario("Lo escrito es demasiado largo para guardarlo. Acorta alguna respuesta y vuelve a intentarlo.", 413);
    }
    if (enviar && !Object.keys(respuestas).length) throw new ErrorFormulario("Escribe al menos una respuesta antes de enviarlo.", 400);
    const estado = estadoAlGuardar(f.estado, enviar);
    const t = ahora();
    const n = await c.acceso.actualizar("formulario_cliente", { id: f.id, updated_at: f.updated_at }, {
      respuestas: json, estado, version_campos: CAMPOS_FORMULARIO.version, updated_at: t,
      ...(enviar ? { enviado_at: t } : {}),
      ...(estado === "por-revisar" ? { revisado_at: null, revisado_por: "" } : {}),
    });
    if (!n) continue;
    // Al espacio sólo cuando cambia el estado o envía: avisar por cada tecla llenaría el socket.
    if (enviar || estado !== f.estado) {
      difundir(env, c.ownerId, { tipo: "formulario", clientId: c.clientId, estado, por: { userId: "cliente", nombre: c.nombre } });
    }
    return { ok: true, estado, actualizado: t };
  }
  throw new ErrorFormulario("Se guardó desde otro aparato al mismo tiempo. Vuelve a intentarlo.", 409);
}
