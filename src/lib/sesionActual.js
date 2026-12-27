// ============================================================
// Quién está dentro, para lo que no recibe `yo` por props
//
// Lo fija Workspace al pintar. Sirve a las piezas hondas (el panel de una
// publicación, «Subir») para saber el papel sin pasar `yo` por seis
// capas. Lo que decide de verdad es el servidor: esto sólo evita ofrecer
// un botón que va a contestar 403.
// ============================================================

import { fijarZona } from "./zona.js";
import { fijarLocal } from "./local.js";

let actual = null;

// Con quién entró viene también la ZONA HORARIA de su espacio (0093): la toman `fechaEnZona()`, `momentoPublicacion()`
// y las horas de la pantalla. Sin `zona` (la agencia, todo lo de antes), Panamá.
export const fijarYo = (u) => { actual = u ?? null; fijarZona(u?.zona); fijarLocal(u?.local); };
export const yoActual = () => actual;
export const esAdmin = () => actual?.rol === "admin";
/** El nombre de la EMPRESA de la plataforma (0095), o "" en la agencia. */
export const empresaActual = () => actual?.empresa?.nombre ?? "";
/** ¿Se ve en modo negocio (una marca, menú corto)? La agencia y una empresa en «completo», nunca. */
export const modoNegocio = () => actual?.empresa?.modo === "negocio";
/** Lo que se dice distinto a la agencia y a un negocio: `segun("Enviar al cliente", "Compartir")`. */
export const segun = (agencia, negocio) => (modoNegocio() ? negocio : agencia);
/** Cómo se nombra a la marca en una frase: la agencia habla de «este cliente»; un negocio, de «tu negocio». */
export const esteCliente = () => segun("este cliente", "tu negocio");
export const EsteCliente = () => segun("Este cliente", "Tu negocio");
/** Dónde se conectan las redes y cómo se llama ese sitio: el de un negocio es otro (0095). */
export const rutaRedes = () => segun("/ajustes#integraciones", "/ajustes#redes");
export const nombreRedes = () => segun("Ajustes → Integraciones", "Ajustes → Tus redes");
export const soloLectura = () => Boolean(actual?.soloLectura);
/** Puede cambiar lo que vale para toda la agencia (las plantillas de plan): quien administra o un editor que no es colaborador. */
export const editaLaAgencia = () => !soloLectura() && (actual?.rol === "admin" || (actual?.rol === "editor" && !Array.isArray(actual?.clientes)));

// Lo que la plataforma le apagó a esta empresa (0092, src/lib/funcionesPlataforma.js). Sin `apagadas` (la agencia) todo
// está encendido. Lo que decide es el servidor (contesta 403); esto sólo evita enseñar lo que no tiene.
export const apagada = (funcion) => Boolean(actual?.apagadas?.funciones?.includes(funcion));
/** ¿Está apagado este modelo del Estudio? Suyo, o un video con el video apagado. */
export const modeloApagadoAqui = (m) => Boolean(m && actual?.apagadas && ((m.tipo === "video" && apagada("video")) || actual.apagadas.modelos?.includes(m.id)));
