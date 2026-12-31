// ============================================================
// Las cuentas publicitarias de un cliente (0111): lo que comparten el Worker y la pantalla. Sin red y sin estado.
// ============================================================

/** Un fallo al escoger la cuenta: `estado` HTTP y `datos` (las que hay, para ofrecerlas). */
export class ErrorCuenta extends Error {
  constructor(mensaje, estado = 400, datos = null) {
    super(mensaje);
    this.name = "ErrorCuenta";
    this.estado = estado;
    this.datos = datos;
  }
}

/** Las herramientas de Claude que trabajan con UNA cuenta publicitaria. `false`: si hay varias, basta con la primera. */
export const HERRAMIENTAS_CON_CUENTA = Object.freeze({
  ver_anuncios: true, pausar_anuncios: true, activar_anuncios: true, cambiar_presupuesto_anuncios: true,
  borradores_de_anuncios: true, crear_campana_anuncios: true, plan_a_borrador_anuncios: true, buscar_para_anuncios: true,
  editar_borrador_anuncios: true, revisar_borrador_anuncios: true, agregar_anuncio: true, crear_publico: true,
  crear_formulario_anuncios: true, piezas_a_borrador_anuncios: true, plan_de_campanas: true, revisar_campanas: true,
  ajustar_plan_campanas: true, escribir_textos_anuncios: true, numeros_del_negocio: false,
});

const cuentaP = {
  type: "string",
  description: "Sólo si el cliente tiene varias cuentas publicitarias: cuál (su nombre o su id act_…). Sin ella, y con varias, se devuelve la lista: pregúntale a la persona, no escojas tú.",
};

/** La definición de una herramienta con su parámetro `cuenta`, si trabaja con una cuenta publicitaria. Pura. */
export const conParametroCuenta = (d) => (d.name in HERRAMIENTAS_CON_CUENTA
  ? { ...d, inputSchema: { ...d.inputSchema, properties: { ...d.inputSchema.properties, cuenta: cuentaP } } } : d);

/** Las cuentas de UN cliente en la lista de todas (`GET /api/anuncios/estado`), la primera delante. Pura. */
export const cuentasDe = (cuentas, clientId) => (cuentas ?? []).filter((c) => c.clientId === clientId)
  .sort((a, b) => Number(Boolean(a.clave)) - Number(Boolean(b.clave)) || String(a.creada ?? "").localeCompare(String(b.creada ?? "")));

/** El nombre del cliente con el de la cuenta si la fila lo trae (sólo lo trae quien tiene varias). Pura. */
export const conNombreDeCuenta = (nombre, fila) => (fila?.cuentaNombre ? `${nombre} · ${fila.cuentaNombre}` : nombre);
