// ------------------------------------------------------------
// La plataforma, desde el navegador: todas las empresas para quien la lleva (worker/rutas/plataforma.js)
//
// La lista y el detalle son de sólo lectura. Lo que se escribe: las altas (el enlace con el que un emprendedor abre su
// cuenta y su espacio), sus créditos de IA y las redes que el portafolio de la agencia le da (copias: en la agencia no
// se mueve nada).
// ------------------------------------------------------------

import { pedir } from "./db";

export const cargarEspacios = () => pedir("/plataforma/espacios");
export const cargarEspacio = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}`);
export const cargarRegistro = () => pedir("/plataforma/registro");
export const cargarAltas = () => pedir("/plataforma/altas");
export const crearAlta = ({ empresa, email = "", credito, pais = null, zona = null, plan = null }) =>
  pedir("/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa, email, credito, pais, zona, plan }) });
/** Los créditos de IA al mes de una empresa (Fase 2). → { plan } */
export const fijarCredito = (id, credito) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/creditos`, { method: "PUT", body: JSON.stringify({ credito }) });
/** Créditos de más sólo para este mes. → { plan } */
export const recargar = (id, usd) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/recargas`, { method: "POST", body: JSON.stringify({ usd }) });
/** Lo que ve el Meta de la agencia y qué tiene esa empresa (Fase 3). → { conectada, propia, delegada, redes, anuncios } */
export const cargarPortafolio = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/redes`);
/** Deja en esa empresa justo estas páginas/Instagram («red:externo») y cuentas publicitarias («act_…»). */
export const asignarPortafolio = (id, { redes, anuncios }) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/redes`, { method: "PUT", body: JSON.stringify({ redes, anuncios }) });
/** Lo que tiene apagado una empresa (0092). → { apagadas: { funciones, modelos } } */
export const cargarFunciones = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/funciones`);
/** Deja apagadas justo esas funciones y esos modelos del Estudio (lo demás, encendido). → { apagadas } */
export const fijarFunciones = (id, { funciones, modelos, rubroCada = "" }) =>
  pedir(`/plataforma/espacios/${encodeURIComponent(id)}/funciones`, { method: "PUT", body: JSON.stringify({ funciones, modelos, ...(rubroCada ? { rubroCada } : {}) }) });
/** Pone al día el método heredado de esa empresa (lo nuevo y lo mejorado, sin pisar lo suyo). → { empresa, nuevas, mejoras, suyas, estructuras, … } */
export const copiarMetodo = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/metodo`, { method: "POST" });
/** Cómo ve la aplicación una empresa: «negocio» o «completo» (0095). → { modo } */
export const fijarModo = (id, modo) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/modo`, { method: "PUT", body: JSON.stringify({ modo }) });
/** Suspender (mira lo suyo, no crea ni publica) o volver a activar una empresa. → { suspendida } */
export const fijarEstado = (id, suspendida) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/estado`, { method: "PUT", body: JSON.stringify({ suspendida }) });
/** Borra una empresa para siempre. Va por tandas: repite hasta que el servidor dice que acabó. */
export async function borrarEmpresa(id, nombre) {
  for (let vuelta = 0; vuelta < 500; vuelta++) {
    const { hecho } = await pedir(`/plataforma/espacios/${encodeURIComponent(id)}/borrar`, { method: "POST", body: JSON.stringify({ nombre }) });
    if (hecho) return;
  }
  throw new Error("Tiene muchísimos archivos y no se terminó. Vuelve a pulsar «Borrar para siempre» y sigue donde iba.");
}
/** El enlace de un día para que quien fundó esa empresa ponga una contraseña nueva. → { testigo, expira } */
export const enlaceContrasena = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/contrasena`, { method: "POST" });
/** Otro enlace para un alta sin usar; el de antes deja de valer. → { testigo, expira, empresa } */
export const renovarAlta = (id) => pedir(`/plataforma/altas/${encodeURIComponent(id)}/renovar`, { method: "POST" });
/** Lo que ven las empresas para pedir ayuda y compartir sus redes: { whatsapp, portafolio }. */
export const cargarAyuda = () => pedir("/plataforma/ayuda");
export const guardarAyuda = (datos) => pedir("/plataforma/ayuda", { method: "PUT", body: JSON.stringify(datos) });
// ---- «¿Qué hay de nuevo?» (0101) ---- → { novedades: [{ id, titulo, texto, fecha }] }
export const cargarNovedades = () => pedir("/plataforma/novedades");
export const publicarNovedad = (datos) => pedir("/plataforma/novedades", { method: "POST", body: JSON.stringify(datos) });
export const quitarNovedad = (id) => pedir(`/plataforma/novedades/${encodeURIComponent(id)}`, { method: "DELETE" });
export const cancelarAlta = (id) => pedir(`/plataforma/altas/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---- Vender (0098) ----
/** → { ajustes, planes, pagos, llaveCorreo, correoListo }. Todo lo que cambia algo contesta lo mismo. */
export const cargarVenta = () => pedir("/plataforma/venta");
export const guardarVenta = (ajustes) => pedir("/plataforma/venta", { method: "PUT", body: JSON.stringify(ajustes) });
/** Manda una prueba al correo de quien está dentro. → { para } */
export const probarCorreo = () => pedir("/plataforma/venta/correo", { method: "POST", body: "{}" });
export const guardarPlan = (plan) => pedir(`/plataforma/planes${plan.id ? `/${encodeURIComponent(plan.id)}` : ""}`, { method: plan.id ? "PUT" : "POST", body: JSON.stringify(plan) });
export const borrarPlan = (id) => pedir(`/plataforma/planes/${encodeURIComponent(id)}`, { method: "DELETE" });
export const cargarSuscripcion = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/plan`);
export const asignarPlan = (id, datos) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/plan`, { method: "PUT", body: JSON.stringify(datos) });
/** `pago.id` lo pone la pantalla: el mismo pago mandado dos veces cuenta una. → { nuevo, suscripcion } */
export const registrarPago = (id, pago) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/pagos`, { method: "POST", body: JSON.stringify(pago) });
export const cargarConsumo = (otraVez = false) => pedir(`/plataforma/consumo${otraVez ? "?otraVez=1" : ""}`);
/** Ver la aplicación como esa empresa, sin poder cambiar nada, una hora. */
export const visitar = (id) => pedir(`/plataforma/espacios/${encodeURIComponent(id)}/visitar`, { method: "POST", body: "{}" });
export const salirDeVisita = () => pedir("/visita", { method: "DELETE" });
/** El negocio de prueba (0099): entrar (lo crea si no existe) y empezar de cero (se llama ya fuera de la visita). */
// El CATÁLOGO (0100): los estilos y las plantillas de plan que ven las empresas, y a quién se le da cada cosa.
const cat = (ruta = "", opciones) => pedir(`/plataforma/catalogo${ruta}`, opciones);
export const cargarCatalogo = () => cat();
export const guardarEstiloCatalogo = (e) => cat(e.id ? `/estilos/${encodeURIComponent(e.id)}` : "/estilos", { method: e.id ? "PUT" : "POST", body: JSON.stringify(e) });
export const quitarEstiloCatalogo = (id) => cat(`/estilos/${encodeURIComponent(id)}`, { method: "DELETE" });
export function subirMuestraDeEstilo(id, archivo) {
  const form = new FormData();
  form.append("imagen", archivo);
  return cat(`/estilos/${encodeURIComponent(id)}/muestra`, { method: "POST", body: form });
}
export const quitarMuestraDeEstilo = (id) => cat(`/estilos/${encodeURIComponent(id)}/muestra`, { method: "DELETE" });
export const fijarPlantillaCatalogo = (id, regla) => cat(`/plantillas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(regla) });
export const fijarCatalogoDeEmpresa = (id, cambios) => cat(`/empresas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(cambios) });

export const entrarAPrueba = () => pedir("/plataforma/prueba", { method: "POST", body: "{}" });
export const reiniciarPrueba = () => pedir("/plataforma/prueba", { method: "DELETE" });

/** El enlace del alta: el mismo /invitacion/<testigo> del equipo (el servidor sabe que es un alta). */
export const enlaceDeAlta = (testigo) => `${window.location.origin}/invitacion/${encodeURIComponent(testigo)}`;

/** El mensaje para mandarle el enlace por WhatsApp. */
export const mensajeDeAlta = (empresa, enlace) =>
  `¡Hola! Te comparto tu acceso al calendario de contenido de Juancito Ads para ${empresa}. ` +
  `Entra a este enlace, pon tu correo y una contraseña, y ya tienes tu propio espacio: ${enlace}\n` +
  "El enlace vale una semana y sirve una sola vez.";

/** El mensaje con el enlace de contraseña nueva. */
export const mensajeDeContrasena = (enlace) =>
  `¡Hola! Con este enlace pones una contraseña nueva en tu calendario de Juancito Ads: ${enlace}\nVale un día y sirve una sola vez.`;

/** Cómo se llama un espacio en la lista. */
export function nombreDeEspacio(e) {
  if (!e) return "";
  if (e.agencia) return "Tu agencia";
  return e.empresa || e.fundador || e.correo || "Empresa sin nombre";
}

const ACCIONES = {
  "ver-espacio": "Miró el espacio de",
  "alta-creada": "Dio un alta para",
  "alta-aceptada": "Abrió su cuenta:",
  "alta-cancelada": "Quitó un alta",
  creditos: "Cambió los créditos de",
  recarga: "Recargó a",
  redes: "Cambió las redes de",
  funciones: "Cambió las funciones de",
  metodo: "Método al día en",
  modo: "Cambió cómo ve la aplicación",
  contrasena: "Creó un enlace de contraseña nueva para",
  "alta-renovada": "Renovó el enlace de",
  ayuda: "Cambió los datos de ayuda:",
  novedad: "Publicó una novedad:",
  "novedad-quitada": "Quitó una novedad:",
  suspendida: "Suspendió a",
  activada: "Volvió a activar a",
  borrada: "Borró para siempre a",
  "alta-pedida": "Pidieron una cuenta para",
  plan: "Guardó el plan",
  "plan-quitado": "Quitó el plan",
  venta: "Cambió cómo se cobra:",
  suscripcion: "Cambió el plan de",
  pago: "Apuntó un pago de",
  visita: "Entró a mirar como",
  "prueba-creada": "Creó su negocio de prueba",
  "estilo-publicado": "Publicó el estilo",
  "estilo-cambiado": "Cambió el estilo",
  "estilo-quitado": "Quitó el estilo",
  "estilos-de-empresa": "Cambió los estilos de",
  "planes-de-empresa": "Cambió las plantillas de plan de",
  "plan-de-contenido": "Cambió a quién se le da la plantilla",
};
// Las que llevan la cifra en el detalle («Floristería · 10 $ al mes»): se cuenta el detalle, no sólo el nombre.
const CON_CIFRA = new Set(["alta-creada", "creditos", "recarga", "redes", "funciones", "metodo", "modo", "contrasena", "alta-renovada", "ayuda", "suspendida", "activada", "borrada", "alta-pedida", "plan", "plan-quitado", "venta", "suscripcion", "pago"]);
/** Una línea del rastro, en palabras. */
export const textoDelRegistro = (r) =>
  `${ACCIONES[r.accion] ?? r.accion} ${(CON_CIFRA.has(r.accion) ? r.detalle : r.empresa) || r.detalle || r.empresa || ""}`.trim();
