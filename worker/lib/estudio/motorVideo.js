// El motor de video de un cliente, leído de lo guardado: su kit manda sobre el de la agencia (Ajustes → IA) y lo que una
// empresa tiene apagado no cuenta. La regla, pura, está en src/lib/motorDeVideo.js.

import { leerConfigIA, apagadasDelEspacio } from "../configIA.js";
import { modeloApagado } from "../../../src/lib/funcionesPlataforma.js";
import { modeloPorId } from "../../../src/lib/estudioCatalogo.js";
import { motorEfectivo } from "../../../src/lib/motorDeVideo.js";
import { kitDe } from "./kit.js";

/** → el id del motor escogido para los videos de este cliente, o «» (el recomendado). */
export async function motorVideoDe(acceso, cliente) {
  const [config, apagadas] = await Promise.all([leerConfigIA(acceso).catch(() => null), apagadasDelEspacio(acceso).catch(() => null)]);
  const id = motorEfectivo(kitDe(cliente).modelos?.video, config?.motor_video);
  return id && modeloApagado(apagadas, modeloPorId(id)) ? "" : id;
}
