// ============================================================
// Cliente de /api/anuncios (Meta Ads). Ninguna llamada va a Meta desde
// el navegador: `connect-src 'self'`, y el token vive en el Worker.
// ============================================================

import { pedir } from "./db";
import { enSuCuenta } from "./cuentaActiva";

const post = (datos = {}) => ({ method: "POST", body: JSON.stringify(datos) });
const deCliente = (clientId, resto = "") => enSuCuenta(clientId, `/anuncios/clientes/${encodeURIComponent(clientId)}${resto}`);
const conRango = (rango) => `?rango=${encodeURIComponent(rango)}`;

export const estadoAnuncios = () => pedir("/anuncios/estado");
export const sincronizarCuentas = () => pedir("/anuncios/cuentas/sincronizar", post());
export const asignarCuenta = (cuentaId, clientId) =>
  pedir(`/anuncios/cuentas/${encodeURIComponent(cuentaId)}`, { method: "PUT", body: JSON.stringify({ clientId: clientId || null }) });

/** «Conceder permisos de anuncios»: el mismo OAuth de Meta, con los permisos extra. */
export const urlConcederPermisos = () => "/api/redes/meta/conectar?para=anuncios";
/** Los de formularios (clientes potenciales): los de anuncios y los de la página. */
export const urlPermisosFormularios = () => "/api/redes/meta/conectar?para=formularios";

export const campanas = (clientId, rango, { desde = "", hasta = "" } = {}) =>
  pedir(deCliente(clientId, `/campanas${conRango(rango)}${desde && hasta ? `&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}` : ""}`));
export const detalleCampana = (clientId, campanaId, rango, { desde = "", hasta = "" } = {}) =>
  pedir(deCliente(clientId, `/campanas/${encodeURIComponent(campanaId)}${conRango(rango)}${desde && hasta ? `&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}` : ""}`));
export const estadisticas = (clientId, rango) => pedir(deCliente(clientId, `/estadisticas${conRango(rango)}`));
export const historial = (clientId) => pedir(deCliente(clientId, "/historial"));

export const crearCampana = (clientId, borrador) => pedir(deCliente(clientId, "/campanas"), post({ borrador }));
export const pausarCampana = (clientId, campanaId) => pedir(deCliente(clientId, `/campanas/${encodeURIComponent(campanaId)}/pausar`), post());
/** Sin `confirmado`, el servidor contesta 409 con el resumen para el diálogo. */
export const activarCampana = (clientId, campanaId, confirmado = false) =>
  pedir(deCliente(clientId, `/campanas/${encodeURIComponent(campanaId)}/activar`), post(confirmado ? { confirmado: true } : {}));

export const buscarCiudades = (clientId, q, pais = "") =>
  pedir(deCliente(clientId, `/ciudades?q=${encodeURIComponent(q)}${pais ? `&pais=${encodeURIComponent(pais)}` : ""}`));
export const pixeles = (clientId) => pedir(deCliente(clientId, "/pixeles"));
export const medios = (clientId) => pedir(deCliente(clientId, "/medios"));
export const prepararMedio = (clientId, clave) => pedir(deCliente(clientId, "/medio"), post({ clave }));
export const estadoVideo = (clientId, videoId) => pedir(deCliente(clientId, `/video/${encodeURIComponent(videoId)}`));
export const buscarIntereses = (clientId, q) => pedir(deCliente(clientId, `/intereses?q=${encodeURIComponent(q)}`));
export const publicos = (clientId) => pedir(deCliente(clientId, "/publicos"));
/** Crear un público en la cuenta (no gasta) → { creados, yaEstaban, aviso, texto }. La lista de clientes, con `filas` YA cifradas y `confirmado`. */
export const crearPublico = (clientId, datos) => pedir(deCliente(clientId, "/publicos"), post(datos));
/** Los formularios de Meta de la página del cliente → [{ id, nombre }], y crear uno (sin `confirmado`, 409 con el resumen). */
export const formularios = (clientId) => pedir(deCliente(clientId, "/formularios"));
export const crearFormulario = (clientId, formulario, confirmado = false) => pedir(deCliente(clientId, "/formularios"), post({ formulario, ...(confirmado ? { confirmado: true } : {}) }));
/** La dirección del local que tiene la página → { local: { nombre, direccion, lat, lng } | null }. */
export const localDeLaPagina = (clientId) => pedir(deCliente(clientId, "/local"));
/** Los números de WhatsApp para escoger → { pagina, usados }. */
export const whatsapps = (clientId) => pedir(deCliente(clientId, "/whatsapps"));
export const crearSimilar = (clientId, { origenId, pais = "PA", porcentaje = 1 }) => pedir(deCliente(clientId, "/similares"), post({ origenId, pais, porcentaje }));

// El estratega de campañas (no toca Meta: no hace falta cuenta publicitaria).
export const leerManual = () => pedir("/anuncios/manual");
export const guardarManual = (manual) => pedir("/anuncios/manual", { method: "PUT", body: JSON.stringify(manual) });
export const armarPlan = (datos) => pedir("/anuncios/estratega", post(datos));
export const planes = (clienteId = "") => pedir(`/anuncios/planes${clienteId ? `?cliente=${encodeURIComponent(clienteId)}` : ""}`);
export const guardarPlan = (datos) => pedir("/anuncios/planes", post(datos));
export const borrarPlan = (id) => pedir(`/anuncios/planes/${encodeURIComponent(id)}`, { method: "DELETE" });

// El diagnóstico de las campañas activas y lo que propone.
export const diagnostico = (clientId, { costoMax = 0, conIA = false } = {}) => pedir(deCliente(clientId, "/diagnostico"), post({ costoMax, conIA }));
export const pausarObjeto = (clientId, id) => pedir(deCliente(clientId, `/objetos/${encodeURIComponent(id)}/pausar`), post());
/** Encender un conjunto o un anuncio. Sin `confirmado`, el servidor contesta 409 con lo que va a gastar. */
export const activarObjeto = (clientId, id, nivel, confirmado = false, anuncios = []) =>
  pedir(deCliente(clientId, `/objetos/${encodeURIComponent(id)}/activar`), post({ nivel, ...(confirmado ? { confirmado: true, anuncios } : {}) }));
/** Sin `confirmado`, el servidor contesta 409 con el resumen («De 10 a 12 al día»). */
export const presupuestoConjunto = (clientId, id, diario, confirmado = false) =>
  pedir(deCliente(clientId, `/conjuntos/${encodeURIComponent(id)}/presupuesto`), post({ diario, ...(confirmado ? { confirmado: true } : {}) }));

/**
 * Un anuncio nuevo en un conjunto que ya corre (o en lugar de `reemplazaA`, que queda en pausa). Nace en pausa; `encender`
 * sólo con permiso de lanzar. Sin `confirmado`, el servidor contesta 409 con `confirmar.resumen`; con algo en rojo, 422
 * con `puntos`. Con `soloRevisar` no crea nada: devuelve { contexto, revision, hechos, puedeEncender }.
 */
export const agregarAnuncio = (clientId, conjuntoId, { anuncio, revisados = [], reemplazaA = "", encender = false, confirmado = false, soloRevisar = false } = {}) =>
  pedir(deCliente(clientId, `/conjuntos/${encodeURIComponent(conjuntoId)}/anuncios${soloRevisar ? "/revisar" : ""}`), post(soloRevisar
    ? { anuncio, revisados }
    : { anuncio, revisados, ...(reemplazaA ? { reemplazaA } : {}), ...(encender ? { encender: true } : {}), ...(confirmado ? { confirmado: true } : {}) }));

// El informe de anuncios (aparte del de redes).
export const informesAnuncios = (clientId) => pedir(deCliente(clientId, "/informes"));
export const ajustesInformeAnuncios = (clientId, ajustes) => pedir(deCliente(clientId, "/ajustes-informe"), { method: "PUT", body: JSON.stringify(ajustes) });
export const generarInformeAnuncios = (clientId, mes, mostrarCosto) => pedir(deCliente(clientId, "/informes"), post({ mes, mostrarCosto }));
export const leerInformeAnuncios = (clientId, mes) => pedir(deCliente(clientId, `/informes/${encodeURIComponent(mes)}`));
/** `{ compartido?, mostrarCosto? }`: compartir crea el enlace (o reusa el que había). */
export const compartirInformeAnuncios = (clientId, mes, cambios) => pedir(deCliente(clientId, `/informes/${encodeURIComponent(mes)}/compartir`), post(cambios));
export const borrarInformeAnuncios = (clientId, mes) => pedir(deCliente(clientId, `/informes/${encodeURIComponent(mes)}`), { method: "DELETE" });
/** El enlace que abre el cliente sin cuenta. */
export const enlaceInformeAnuncios = (testigo) => `${window.location.origin}/informe-anuncios?t=${testigo}`;

/** Anuncios → Campañas: los conjuntos de columnas y las métricas propias guardados → { conjuntos, metricas }. */
export const columnasGuardadas = () => pedir("/anuncios/columnas");
/** { tipo: "conjunto", nombre, columnas, soloYo } o { tipo: "metrica", nombre, formula, formato, decimales, mejor, umbral }. */
export const guardarColumnas = (datos) => pedir("/anuncios/columnas", post(datos));
export const cambiarColumnas = (id, datos) => pedir(`/anuncios/columnas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(datos) });
export const borrarColumnas = (id) => pedir(`/anuncios/columnas/${encodeURIComponent(id)}`, { method: "DELETE" });

// Borradores de campaña (0086): «Borrador en el calendario», todavía no en Meta.
export const borradores = (clientId) => pedir(deCliente(clientId, "/borradores"));
/** El recorrido de cinco pasos de sus anuncios → { mes, pasos, resumen, moneda } (sólo lo guardado: no pregunta a Meta). */
export const recorrido = (clientId) => pedir(deCliente(clientId, "/recorrido"));
export const guardarBorrador = (clientId, { borrador, nombre, origen }) => pedir(deCliente(clientId, "/borradores"), post({ borrador, nombre, origen }));
export const cambiarBorrador = (clientId, id, { borrador, nombre, origen }) =>
  pedir(deCliente(clientId, `/borradores/${encodeURIComponent(id)}`), { method: "PUT", body: JSON.stringify({ borrador, nombre, origen }) });
export const borrarBorrador = (clientId, id) => pedir(deCliente(clientId, `/borradores/${encodeURIComponent(id)}`), { method: "DELETE" });

// «Anuncios» de la agencia: cada cliente, su número mágico y lo grave del repaso diario (sólo D1).
export const resumenAgencia = () => pedir("/anuncios/revision/agencia");
/** La revisión antes de publicar un borrador: { puntos, cuenta, puedeSubir, resumen }. Sólo lee. */
export const revisionPrevia = (clientId, borrador) => pedir(deCliente(clientId, "/revision-previa"), post({ borrador }));

// «¿A quién no le estás hablando?»: el cuadro persona × mensaje (Anuncios → Crear). Sólo D1: no pregunta a Meta.
export const cuadroPersonas = (clientId, { todos = false } = {}) => pedir(deCliente(clientId, `/cuadro${todos ? "?todos=1" : ""}`));
/** `asignados`: { "<id del anuncio>": { persona, mensaje, ia? } | null }. Devuelve el cuadro de después. */
export const asignarEnCuadro = (clientId, asignados, { todos = false } = {}) =>
  pedir(deCliente(clientId, `/cuadro${todos ? "?todos=1" : ""}`), { method: "PUT", body: JSON.stringify({ asignados }) });
/** La IA propone a quién le habla cada anuncio sin asignar. No guarda nada. */
export const proponerCuadro = (clientId) => pedir(deCliente(clientId, "/cuadro/proponer"), post());
