// Los equipos donde está abierta la cuenta de una persona (Equipo y perfil).
import { pedir } from "./db";

/** Los equipos donde tengo la cuenta abierta. → [{ id, desde, equipo, esta }] */
export const misSesiones = () => pedir("/equipo/yo/sesiones");
export const cerrarMiSesion = (id) => pedir(`/equipo/yo/sesiones/${encodeURIComponent(id)}`, { method: "DELETE" });

/** «Chrome en Windows», a partir de lo que dice el navegador. Pura. */
export function nombreDeEquipo(ua) {
  const t = String(ua ?? "");
  const en = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/Linux/, "Linux"]].find(([r]) => r.test(t))?.[1];
  const con = [[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Firefox\/|FxiOS/, "Firefox"], [/Chrome\/|CriOS/, "Chrome"], [/Safari\//, "Safari"]].find(([r]) => r.test(t))?.[1];
  return con && en ? `${con} en ${en}` : con || en || "Un equipo";
}
