// ============================================================
// Lo LOCAL de una empresa de la plataforma (0097): su país y lo que cambia con él
//
// Viaja con la sesión (`usuario.local`, lo arma worker/lib/pais.js) y lo fija `fijarYo`:
//   { id, nombre, moneda: { codigo, simbolo }, impuesto: { nombre, tasa }, trato: "tu" | "vos" | "vosotros",
//     pagos, telefono: { prefijo, cifras }, fechas: [el catálogo de sus fechas; sin él, el de Panamá] }
//
// La AGENCIA no lo lleva: null, y todo contesta lo de siempre (Panamá, ITBMS). En el Worker no hay «actual» —un isolate
// atiende a varias empresas—: allí se PASA a mano (`localDe(acceso)`). Va en la carga inicial: ligero.
// ============================================================

import { nombreDeZona, zonaDelEspacio } from "./zona.js";

let actual = null;
export const fijarLocal = (l) => { actual = l && typeof l === "object" ? l : null; };
export const localActual = () => actual;

export const nombrePais = (l = actual) => l?.nombre ?? "Panamá";
export const impuestoDe = (l = actual) => l?.impuesto ?? { nombre: "ITBMS", tasa: 7 };
export const tratoDe = (l = actual) => l?.trato ?? "tu";
/** El símbolo con el que se escriben sus precios («$», «S/», «€»). */
export const simboloMoneda = (l = actual) => l?.moneda?.simbolo ?? "$";
/** Un texto nuestro (una ayuda, un ejemplo) con el impuesto, las formas de pago y el país de la empresa. */
export const enSuPais = (t, l = actual) => (l && typeof t === "string"
  ? t.replaceAll("ITBMS", impuestoDe(l).nombre).replaceAll("Yappy", String(l.pagos ?? "").split(",")[0]).replaceAll("Panamá", nombrePais(l)) : t);
/** «Panamá», «Colombia»: la hora con la que trabaja este espacio, para decirla en la pantalla. */
export const horaDe = () => nombreDeZona(zonaDelEspacio());
