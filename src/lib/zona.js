// ============================================================
// La ZONA HORARIA del espacio (0093: `ajustes_espacio.zona_horaria`)
//
// Panamá para todos por defecto —la agencia y toda empresa que no escoja otra—, y cada espacio puede poner la suya en
// Ajustes (alguien de fuera puede tomar el servicio). Pura y compartida con el Worker.
//
// En el NAVEGADOR la zona es una sola —la de quien entró— y la fija `fijarYo` (sesionActual.js) con lo que trae
// /api/yo: por eso `fechaEnZona()`, `momentoPublicacion()` y las horas de la pantalla la toman sin pasarla por props.
// En el WORKER, en cambio, un mismo isolate atiende a varios espacios a la vez: nadie llama a `fijarZona` y el valor
// queda en Panamá. Donde la zona importa (programar, el «hoy» de su Claude) se PASA a mano con `zonaDe(acceso)`
// (worker/lib/configIA.js).
// ============================================================

export const ZONA_POR_DEFECTO = "America/Panama";

/** Las que ofrece la pantalla: América (de norte a sur) y España. Cualquier otra zona IANA válida también se acepta. */
export const ZONAS = Object.freeze([
  { id: "America/Panama", nombre: "Panamá" },
  { id: "America/Mexico_City", nombre: "México (Ciudad de México)" },
  { id: "America/Cancun", nombre: "México (Cancún)" },
  { id: "America/Tijuana", nombre: "México (Tijuana)" },
  { id: "America/Guatemala", nombre: "Guatemala" },
  { id: "America/El_Salvador", nombre: "El Salvador" },
  { id: "America/Tegucigalpa", nombre: "Honduras" },
  { id: "America/Managua", nombre: "Nicaragua" },
  { id: "America/Costa_Rica", nombre: "Costa Rica" },
  { id: "America/Havana", nombre: "Cuba" },
  { id: "America/Santo_Domingo", nombre: "República Dominicana" },
  { id: "America/Puerto_Rico", nombre: "Puerto Rico" },
  { id: "America/New_York", nombre: "Estados Unidos (Este: Miami, Nueva York)" },
  { id: "America/Chicago", nombre: "Estados Unidos (Centro: Houston, Chicago)" },
  { id: "America/Denver", nombre: "Estados Unidos (Montaña)" },
  { id: "America/Los_Angeles", nombre: "Estados Unidos (Pacífico)" },
  { id: "America/Bogota", nombre: "Colombia" },
  { id: "America/Caracas", nombre: "Venezuela" },
  { id: "America/Guayaquil", nombre: "Ecuador" },
  { id: "America/Lima", nombre: "Perú" },
  { id: "America/La_Paz", nombre: "Bolivia" },
  { id: "America/Santiago", nombre: "Chile" },
  { id: "America/Asuncion", nombre: "Paraguay" },
  { id: "America/Argentina/Buenos_Aires", nombre: "Argentina" },
  { id: "America/Montevideo", nombre: "Uruguay" },
  { id: "America/Sao_Paulo", nombre: "Brasil (São Paulo)" },
  { id: "Europe/Madrid", nombre: "España" },
]);

/** ¿Es una zona IANA que entiende Intl? (las de la lista y cualquier otra). */
export function zonaValida(zona) {
  if (typeof zona !== "string" || !zona || zona.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** La zona que vale: la pedida si es válida, si no la de por defecto. */
export const zonaOPorDefecto = (zona) => (zonaValida(zona) ? zona : ZONA_POR_DEFECTO);

/** El nombre para leer: el de la lista, o el id tal cual («Asia/Tokyo»). */
export const nombreDeZona = (zona) => ZONAS.find((z) => z.id === zona)?.nombre ?? String(zona || "Panamá");

let actual = ZONA_POR_DEFECTO;

/** La fija la sesión del navegador (sesionActual.js). Lo que no sea una zona válida, Panamá. */
export const fijarZona = (zona) => { actual = zonaOPorDefecto(zona); };
/** La zona del espacio de quien entró (en el Worker, siempre Panamá: ahí se pasa a mano). */
export const zonaDelEspacio = () => actual;

/** «-05:00» para esa zona en esa fecha (con horario de verano donde lo haya). */
export function desfaseZona(zona, fecha) {
  try {
    const partes = new Intl.DateTimeFormat("en-US", { timeZone: zona || "UTC", timeZoneName: "longOffset" })
      .formatToParts(new Date(`${fecha}T12:00:00Z`));
    const t = partes.find((x) => x.type === "timeZoneName")?.value ?? "GMT";
    const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(t);
    return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
  } catch {
    return "+00:00";
  }
}
