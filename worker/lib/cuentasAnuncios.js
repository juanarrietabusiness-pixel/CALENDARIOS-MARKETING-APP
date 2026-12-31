// ============================================================
// VARIAS CUENTAS PUBLICITARIAS POR CLIENTE (0111)
//
// Un cliente puede tener más de una cuenta de anuncios (una por sucursal). Todo lo de anuncios trabaja con UNA a la vez,
// la escogida, y lo que se guarda de cada una no se mezcla.
//
// CÓMO: `conCuenta` da la MISMA capa de acceso puesta en una cuenta. Quien la recibe no cambia una línea:
//   · la cuenta del cliente (`leerUno("cuentas_anuncios", { client_id })`) es la escogida;
//   · los borradores, el historial y los informes se leen y se escriben sólo de ella (`cuenta_id`);
//   · de `anuncios_clientes`, lo que depende de lo que CORRE (COLUMNAS_POR_CUENTA) sale de `anuncios_cuentas` si la
//     cuenta no es la primera. Lo del negocio (números, kit, enlaces) sigue siendo uno por cliente.
//
// LA CLAVE: '' para la primera cuenta del cliente (lo de siempre, sin tocar nada guardado) y `act_…` para las demás.
// Con UNA sola cuenta todo queda exactamente como antes.
//
// Quien no dice cuál: al LEER, la primera; al CAMBIAR algo con varias, se niega y dice cuáles hay (`pideEscoger`).
// ============================================================

import { ahora, uuid } from "./ids.js";
import { ErrorCuenta } from "../../src/lib/cuentasAnuncios.js";

export { ErrorCuenta };

/** De `anuncios_clientes`, lo que es de UNA cuenta y no del negocio, con lo que vale cuando aún no hay nada. */
export const COLUMNAS_POR_CUENTA = Object.freeze({
  revisada_at: null, alertas: "{}", en_pauta: "{}", publicos: "{}", reparto: null, whatsapp_anuncios: "",
});
const POR_CUENTA = new Set(["anuncios_borradores", "historial_anuncios", "informes_anuncios"]);

export const claveDe = (cuenta) => cuenta?.clave || "";

/** Las cuentas publicitarias del cliente: la primera (clave '') y las demás por orden de llegada. */
export async function cuentasDelCliente(acceso, clientId) {
  const filas = await acceso.leer("cuentas_anuncios", { client_id: clientId }, "created_at asc, id asc");
  return filas.sort((a, b) => Number(Boolean(claveDe(a))) - Number(Boolean(claveDe(b))));
}

const normal = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const lista = (cuentas) => cuentas.map((c) => `«${c.nombre}» (${c.externo_id})`).join(", ");

/** La cuenta que se nombra: por su id de Meta (con o sin `act_`), por su nombre o por un trozo que sólo valga para una. */
export function buscarCuenta(cuentas, pedida) {
  const p = String(pedida ?? "").trim();
  const id = p.replace(/^act_/, "");
  const porId = cuentas.find((c) => c.externo_id === p || c.externo_id === `act_${id}` || c.id === p);
  if (porId) return porId;
  const n = normal(p);
  const exactas = cuentas.filter((c) => normal(c.nombre) === n);
  if (exactas.length === 1) return exactas[0];
  const parecidas = n ? cuentas.filter((c) => normal(c.nombre).includes(n)) : [];
  if (parecidas.length === 1) return parecidas[0];
  throw new ErrorCuenta(parecidas.length > 1
    ? `«${p}» puede ser ${lista(parecidas)}: di cuál, con su id.`
    : cuentas.length ? `«${p}» no es una cuenta publicitaria de este cliente. Tiene: ${lista(cuentas)}.` : "Este cliente no tiene cuenta publicitaria asignada. Se asigna en Anuncios → Cuentas y campañas.", 404);
}

/** El error de no haber dicho cuál, con las que hay (la pantalla las ofrece; Claude pregunta). */
export const pideEscoger = (cuentas) => new ErrorCuenta(
  `Este cliente tiene ${cuentas.length} cuentas publicitarias y no se dijo cuál: ${lista(cuentas)}. Escoge una.`, 409,
  { escogerCuenta: cuentas.map((c) => ({ externoId: c.externo_id, nombre: c.nombre })) },
);

/** El nombre del cliente con su cuenta entre paréntesis, SÓLO si tiene varias (los avisos y las listas). */
export const nombreConCuenta = (acceso, nombre) => (acceso.cuantasCuentas > 1 && acceso.cuentaElegida ? `${nombre} (${acceso.cuentaElegida.nombre})` : nombre);
/** Lo que se añade a un enlace de la aplicación para que abra esa cuenta, o "". */
export const enlaceConCuenta = (acceso, enlace) => (acceso.cuantasCuentas > 1 && acceso.cuentaElegida
  ? `${enlace}${enlace.includes("?") ? "&" : "?"}cuenta=${encodeURIComponent(acceso.cuentaElegida.externo_id)}` : enlace);
/** Lo que lleva el id de una fila que es una por cliente y mes (el plan, el informe). "" en la primera cuenta. */
export const sufijoDeCuenta = (acceso) => (acceso?.cuentaClave ? `@${acceso.cuentaClave}` : "");

/**
 * La capa de acceso puesta en una cuenta del cliente. `pedida`: su id o su nombre ("" = la primera). `exigir`: con
 * varias y sin decir cuál, se niega. → { acceso, cuenta (o null), cuentas }.
 */
export async function conCuenta(acceso, clientId, pedida = "", { exigir = false } = {}) {
  // Ya puesta en una cuenta de este cliente: la que se escogió primero manda.
  if (acceso.cuentaDe === clientId) return { acceso, cuenta: acceso.cuentaElegida, cuentas: acceso.cuentas };
  const cuentas = await cuentasDelCliente(acceso, clientId);
  if (!pedida && exigir && cuentas.length > 1) throw pideEscoger(cuentas);
  const cuenta = pedida ? buscarCuenta(cuentas, pedida) : cuentas[0] ?? null;
  return { acceso: enCuenta(acceso, clientId, cuenta, cuentas), cuenta, cuentas };
}

/** La cuenta escogida (o la primera) del cliente, venga la capa puesta en una o no. */
export async function cuentaDelCliente(acceso, clientId) {
  return acceso.cuentaDe === clientId ? acceso.cuentaElegida : (await cuentasDelCliente(acceso, clientId))[0] ?? null;
}

function enCuenta(acceso, clientId, cuenta, cuentas) {
  const clave = claveDe(cuenta);
  const donde = (tabla, where = {}) => (POR_CUENTA.has(tabla) ? { ...where, cuenta_id: clave } : where);
  const conClave = (tabla, fila) => (POR_CUENTA.has(tabla) ? { ...fila, cuenta_id: clave } : fila);
  const base = {
    ...acceso, cuentaDe: clientId, cuentaElegida: cuenta, cuentaClave: clave, cuentas, cuantasCuentas: cuentas.length,
    leer: async (tabla, where, orden, limite) => sobre(tabla, where, await acceso.leer(tabla, donde(tabla, where), orden, limite)),
    leerColumnas: async (tabla, cols, where, orden, limite) => sobre(tabla, where, await acceso.leerColumnas(tabla, cols, donde(tabla, where), orden, limite)),
    leerUno: async (tabla, where = {}) => {
      if (tabla === "cuentas_anuncios" && Object.keys(where).length === 1 && where.client_id === clientId) return cuenta;
      const f = await acceso.leerUno(tabla, donde(tabla, where));
      return f ? (await sobre(tabla, where, [f]))[0] : f;
    },
    insertar: (tabla, fila) => escribir(tabla, fila, (f) => acceso.insertar(tabla, conClave(tabla, f))),
    guardar: (tabla, fila) => escribir(tabla, fila, (f) => acceso.guardar(tabla, conClave(tabla, f))),
    actualizar: (tabla, where, cambios) => escribir(tabla, cambios, (f) => acceso.actualizar(tabla, donde(tabla, where), f), { cambio: true }),
    borrar: (tabla, where) => acceso.borrar(tabla, donde(tabla, where)),
  };

  const suya = () => acceso.leerUno("anuncios_cuentas", { client_id: clientId, cuenta_id: clave });

  /** Lo de la cuenta encima de la fila del cliente (sólo las columnas que se pidieron). */
  async function sobre(tabla, where, filas) {
    if (tabla !== "anuncios_clientes" || !clave || where?.client_id !== clientId || !filas.length) return filas;
    const columnas = Object.keys(COLUMNAS_POR_CUENTA).filter((c) => c in filas[0]);
    if (!columnas.length) return filas;
    const propia = await suya();
    return filas.map((f) => ({ ...f, ...Object.fromEntries(columnas.map((c) => [c, propia ? propia[c] : COLUMNAS_POR_CUENTA[c]])) }));
  }

  /** Lo de la cuenta va a `anuncios_cuentas`; lo demás, a donde siempre. */
  async function escribir(tabla, fila, alaBase, { cambio = false } = {}) {
    if (tabla !== "anuncios_clientes" || !clave) return alaBase(fila);
    const deCuenta = Object.fromEntries(Object.entries(fila).filter(([c]) => c in COLUMNAS_POR_CUENTA));
    if (!Object.keys(deCuenta).length) return alaBase(fila);
    const t = ahora();
    const hecha = await acceso.actualizar("anuncios_cuentas", { client_id: clientId, cuenta_id: clave }, { ...deCuenta, updated_at: t });
    if (!hecha) await acceso.insertar("anuncios_cuentas", { id: uuid(), client_id: clientId, cuenta_id: clave, ...deCuenta, created_at: t, updated_at: t });
    const resto = Object.fromEntries(Object.entries(fila).filter(([c]) => !(c in COLUMNAS_POR_CUENTA)));
    if (cambio && Object.keys(resto).every((c) => c === "updated_at")) return 1;
    const r = await alaBase(resto);
    return cambio ? r : fila;
  }

  return base;
}

/**
 * Asigna una cuenta a un cliente (o la suelta, con `clientId` null) SIN quitarle las que ya tenga. La primera del
 * cliente lleva la clave ''; las demás, su id de Meta. Una que vuelve recupera la suya, y con ella lo que se guardó.
 */
export async function asignarCuentaACliente(acceso, cuenta, clientId) {
  if (clientId && cuenta.client_id === clientId) return cuenta;
  let cambios;
  if (!clientId) cambios = { client_id: null, cliente_anterior: cuenta.client_id ?? cuenta.cliente_anterior ?? null };
  else {
    const otras = (await acceso.leer("cuentas_anuncios", { client_id: clientId })).filter((c) => c.id !== cuenta.id);
    const vuelve = !cuenta.client_id && cuenta.cliente_anterior === clientId;
    const libre = !otras.some((c) => !claveDe(c));
    const clave = vuelve && (claveDe(cuenta) || libre) ? claveDe(cuenta) : otras.length ? cuenta.externo_id : "";
    cambios = { client_id: clientId, clave, cliente_anterior: null };
  }
  await acceso.actualizar("cuentas_anuncios", { id: cuenta.id }, { ...cambios, updated_at: ahora() });
  return { ...cuenta, ...cambios };
}
