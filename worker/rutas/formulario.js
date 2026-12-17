// ============================================================
// El formulario de onboarding de un cliente
//
// Con sesión (/api/formulario):
//   GET    /:cliente                 El estado, el enlace (si existe), el avance y las respuestas por sección
//   POST   /:cliente/enlace          El testigo del enlace: se crea UNA vez y se reutiliza siempre → { testigo, url }
//   POST   /:cliente/revisado        «Marcar como revisado» (sólo lo que el cliente ya envió)
//
// Sin sesión (/api/publico-formulario, en worker/index.js ANTES de la sesión, como el de la voz):
//   GET    /:testigo                 La marca del cliente, los campos, lo que ya escribió y el estado
//   PUT    /:testigo                 { cambios, sitio }: guarda lo que cambió (se junta por campo con lo guardado)
//   POST   /:testigo/enviar          { cambios, sitio }: guarda y lo deja «por revisar»
//
// Lo de D1, en worker/lib/formulario.js; lo puro, en src/lib/formularioCliente.js.
// ============================================================

import { json, error, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { firma } from "../lib/vivo.js";
import {
  ErrorFormulario, crearEnlaceDeFormulario, formularioDelCliente, marcarRevisado, formularioPublico, guardarFormularioPublico,
} from "../lib/formulario.js";
import { enlaceDeFormulario } from "../../src/lib/formularioCliente.js";

const ID = /^[\w-]{1,80}$/;

/** Lo que llega sin sesión: un error de quien lo escribe es su estado con su motivo; lo demás, genérico. */
export async function rutaFormularioPublico(req, env, { partes, metodo }) {
  const testigo = partes[1] ?? "";
  const enviar = partes[2] === "enviar";
  if (partes.length > 3 || (partes.length === 3 && !enviar)) return noEncontrado("Ruta");
  try {
    if (!enviar && metodo === "GET") {
      const datos = await formularioPublico(env, testigo);
      return datos ? json(datos) : noEncontrado("Enlace");
    }
    if ((!enviar && metodo === "PUT") || (enviar && metodo === "POST")) {
      const r = await guardarFormularioPublico(env, testigo, (await cuerpo(req)) ?? {}, { enviar });
      return r ? json(r) : noEncontrado("Enlace");
    }
    return error(`Método ${metodo} no permitido aquí`, 405);
  } catch (e) {
    if (e instanceof ErrorFormulario && e.estado < 500) return error(e.message, e.estado);
    return error("No se pudo guardar. Vuelve a intentarlo en un momento.", 500, e);
  }
}

export async function rutasFormulario(req, env, { acceso, usuario, partes, metodo }) {
  try {
    const [, clientId, a] = partes;
    if (!ID.test(String(clientId ?? "")) || partes.length > 3) return noEncontrado("Ruta");
    const cliente = await acceso.leerUno("clients", { id: clientId });
    if (!cliente) return noEncontrado("Cliente");
    const origen = new URL(req.url).origin;
    if (!a && metodo === "GET") return json(await formularioDelCliente(acceso, clientId, origen));
    if (a === "enlace" && metodo === "POST") {
      const testigo = await crearEnlaceDeFormulario(acceso, clientId);
      return json({ testigo, url: enlaceDeFormulario(origen, testigo) });
    }
    if (a === "revisado" && metodo === "POST") return json(await marcarRevisado(env, acceso, { clientId, usuario, firma: firma(usuario, req) }));
    return noEncontrado("Ruta");
  } catch (e) {
    if (e instanceof ErrorFormulario) return error(e.message, e.estado);
    throw e;
  }
}
