import { modoNegocio } from "./sesionActual";
import { enClaro } from "./enClaro";
import { clientToRow, rowToClient, calendarToRow, rowToCalendar } from "./filas";

// ------------------------------------------------------------
// Acceso a datos
//
// Antes esto hablaba con PostgREST y las políticas RLS acotaban cada
// fila a su propietario. Ahora habla con el Worker, y quien acota es su
// capa de acceso: ninguna consulta viaja desde aquí, sólo la intención.
//
// **Todas las firmas se conservan.** `ownerId` sigue en los parámetros
// de saveClient y saveCalendar y ya no se usa —lo impone el servidor a
// partir de la sesión—, pero quitarlo obligaría a tocar App.jsx sin
// ganar nada. Es lo que hace que esta migración sea larga y no arriesgada.
//
// La sesión viaja en una cookie `__Host-` que el navegador manda sola:
// no hay ningún token que adjuntar a mano, ni que se pueda olvidar.
// ------------------------------------------------------------

/**
 * Una llamada a la API.
 *
 * El error útil viene en el cuerpo. Sin esto, un 400 llegaría como
 * «Failed to fetch» y mandaría a buscar un problema de red que no existe.
 *
 * Se exporta para que `equipo.js` no tenga que reimplementarla: dos
 * copias del mismo `fetch` es una que un día deja de mandar la cookie
 * —o de leer el error del cuerpo— y nadie sabe por qué esa pantalla
 * concreta dice «Failed to fetch».
 */
/**
 * Esta pestaña.
 *
 * Viaja en una cabecera con cada escritura y vuelve dentro del evento de
 * tiempo real, para que el navegador que originó un cambio no se lo
 * aplique a sí mismo. Sin esto, guardar mientras escribes te devolvía tu
 * propio guardado por el socket y te pisaba lo que hubieras tecleado en
 * los milisegundos siguientes: el cursor saltaba y la última palabra
 * desaparecía. Con el id de PESTAÑA y no el de persona, dos pestañas
 * abiertas por la misma persona sí se ven entre ellas, que es lo que se
 * espera cuando tienes el panel en el portátil y en el móvil.
 */
export const PESTANA = (globalThis.crypto?.randomUUID?.() ?? String(Math.random())).slice(0, 12);

export async function pedir(ruta, opciones = {}) {
  const res = await fetch(`/api${ruta}`, {
    credentials: "same-origin",
    ...opciones,
    headers: opciones.body instanceof FormData
      ? { "X-Pestana": PESTANA, ...(opciones.headers ?? {}) }
      : { "Content-Type": "application/json", "X-Pestana": PESTANA, ...(opciones.headers ?? {}) },
  });

  if (res.status === 204) return null;

  let datos = null;
  try { datos = await res.json(); } catch { /* 502 del borde: no es JSON */ }

  if (!res.ok) {
    const crudo = datos?.error || `La petición falló con estado ${res.status}.`;
    const e = new Error(modoNegocio() ? enClaro(crudo) : crudo);
    e.tecnico = crudo;
    // Quien llama a veces necesita más que el texto: un 409 al crear un
    // mes que ya existe trae el que hay (calendario siempre activo).
    e.estado = res.status;
    e.datos = datos;
    throw e;
  }
  return datos;
}

/**
 * Una IMAGEN de la API (la muestra de un color de «Mejorar mi video»): POST con JSON y la respuesta como dirección
 * `blob:` para un <img>. Con la misma cookie y la misma pestaña que `pedir`; el error, del cuerpo.
 */
export async function pedirImagen(ruta, datos = {}) {
  const res = await fetch(`/api${ruta}`, {
    method: "POST", credentials: "same-origin", body: JSON.stringify(datos ?? {}),
    headers: { "Content-Type": "application/json", "X-Pestana": PESTANA },
  });
  if (!res.ok) {
    const e = new Error((await res.json().catch(() => null))?.error || `La petición falló con estado ${res.status}.`);
    e.estado = res.status;
    throw e;
  }
  return URL.createObjectURL(await res.blob());
}

const conCuerpo = (metodo, datos) => ({ method: metodo, body: JSON.stringify(datos) });

/**
 * Un mes de la base con la forma de la aplicación y su VERSIÓN (`updatedAt`): es lo que el guardado manda como
 * condición para no pisar lo que otra persona guardó entremedias (ver `saveCalendar`).
 */
export const calendarioDeFila = (row) => ({ ...rowToCalendar(row), updatedAt: row?.updated_at ?? null });

/** Carga clientes y calendarios y los devuelve con la forma que usa la aplicación. */
export async function loadWorkspace() {
  const { clients = [], calendars = [] } = await pedir("/espacio");

  const byClient = new Map();
  for (const row of calendars) {
    const list = byClient.get(row.client_id) ?? [];
    list.push(calendarioDeFila(row));
    byClient.set(row.client_id, list);
  }

  return clients.map((row) => ({
    ...rowToClient(row),
    calendars: byClient.get(row.id) ?? [],
  }));
}

export async function saveClient(client, _ownerId) {
  const row = clientToRow(client);
  const id = client.dbId || "nuevo";
  const data = await pedir(`/clientes/${id}`, conCuerpo("PUT", row));
  return { ...rowToClient(data), calendars: client.calendars ?? [] };
}

export async function deleteClient(clientDbId) {
  await pedir(`/clientes/${clientDbId}`, { method: "DELETE" });
}

/**
 * Guarda un mes entero.
 *
 * Con `base` —la versión de la que parte lo que se guarda, con su `updatedAt`— el servidor sólo escribe si nadie guardó
 * después (cabecera `X-Calendario-Version`). Si alguien lo hizo, contesta 409 con lo que hay ahora, y aquí se junta lo
 * mío con lo suyo POR PUBLICACIÓN (lib/fusionMes.js) y se vuelve a guardar, sin perder nada de nadie. `alFusionar(mes)`
 * avisa a quien llama de que lo guardado ya no es sólo lo suyo. Sin `base` (las pantallas que guardan por su cuenta, un
 * mes nuevo) se guarda como siempre: gana la última escritura.
 */
export async function saveCalendar(cal, clientDbId, _ownerId, { base = null, alFusionar = null } = {}) {
  const id = cal.dbId || "nuevo";
  const guardar = (mes, version) => pedir(`/calendarios/${id}`, {
    ...conCuerpo("PUT", calendarToRow(mes, clientDbId)),
    ...(version ? { headers: { "X-Calendario-Version": version } } : {}),
  });
  if (id === "nuevo" || !base?.updatedAt) return calendarioDeFila(await guardar(cal, null));
  let mio = cal;
  let antes = base;
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    try {
      const guardado = calendarioDeFila(await guardar(mio, antes.updatedAt));
      if (vuelta) alFusionar?.(guardado);
      return guardado;
    } catch (e) {
      if (e?.estado !== 409 || e?.datos?.codigo !== "version" || !e.datos.calendario) throw e;
      const suyo = calendarioDeFila(e.datos.calendario);
      const { fusionarGuardado } = await import("./fusionMes.js");
      mio = fusionarGuardado(antes, mio, suyo);
      antes = suyo;
    }
  }
  throw new Error("Otra persona está guardando este mes a la vez: vuelve a intentarlo en un momento.");
}

/** Un mes, tal como está ahora en la base (lo que relee la pantalla al llegar un `calendario:recargar`). */
export async function leerCalendario(calendarDbId) {
  return calendarioDeFila(await pedir(`/calendarios/${encodeURIComponent(calendarDbId)}`));
}

/**
 * El cajón de un mes (calendario siempre activo): el que hay o uno vacío.
 * Se pide al ESCRIBIR la primera publicación del mes, nunca al mirarlo.
 */
export async function mesDeCalendario(clientDbId, year, month) {
  return calendarioDeFila(await pedir("/calendarios/mes", conCuerpo("POST", { clientId: clientDbId, year, month })));
}

/**
 * Lleva una publicación a una fecha de OTRO mes, con su aprobación, su
 * conversación, la cola, sus tareas, su hilo y su historial. Todo o nada:
 * si alguien acababa de guardar uno de los dos meses, no mueve nada.
 */
export async function moverDeMes(calendarDbId, postId, fecha) {
  const { origen, destino } = await pedir(`/calendarios/${calendarDbId}/mover`, conCuerpo("POST", { postId, fecha }));
  return { origen: calendarioDeFila(origen), destino: calendarioDeFila(destino) };
}

export async function deleteCalendar(calendarDbId) {
  await pedir(`/calendarios/${calendarDbId}`, { method: "DELETE" });
}

// ------------------------------------------------------------
// Enlace de aprobación
// ------------------------------------------------------------

/**
 * Abre el enlace y devuelve el token. Lo genera EL SERVIDOR, y reutiliza
 * el que ya hubiera: regenerarlo mataría los enlaces que el cliente ya
 * tiene en su correo.
 */
export async function shareCalendar(calendarDbId) {
  const { token } = await pedir(`/calendarios/${calendarDbId}/enlace`, { method: "POST" });
  return token;
}

export async function setShareEnabled(calendarDbId, enabled) {
  await pedir(`/calendarios/${calendarDbId}/enlace`, conCuerpo("PATCH", { enabled }));
}

// ------------------------------------------------------------
// Respuestas del cliente final
// ------------------------------------------------------------

export async function fetchApprovals(calendarDbId) {
  const filas = await pedir(`/calendarios/${calendarDbId}/aprobaciones`);
  const map = {};
  for (const row of filas ?? []) {
    map[row.post_id] = {
      estado: row.estado,
      comentario: row.comentario,
      revisor: row.reviewer_name,
      timestamp: row.updated_at,
      suggestedDescripcion: row.suggested_descripcion || null,
      suggestedGuion: row.suggested_guion || null,
      tipo: row.tipo || null,
      huella: row.huella || null,
    };
  }
  return map;
}

/**
 * «El cliente vio la pieza: contarla como aprobada»: la respuesta del cliente a una publicación que aprobó cuando era
 * una idea, y que ya tiene su archivo, pasa a contar como PIEZA aprobada (por programar). Devuelve { tipo, huella,
 * updated_at }. No programa nada.
 */
export async function contarComoPieza(calendarDbId, postId) {
  return pedir(`/calendarios/${encodeURIComponent(calendarDbId)}/aprobaciones/${encodeURIComponent(postId)}`, conCuerpo("PATCH", { tipo: "pieza" }));
}

/**
 * Avisa cuando el cliente final responde.
 *
 * Antes era una suscripción a Realtime de Supabase; Cloudflare no tiene
 * equivalente. Y resulta que casi no hacía falta: lo que llegaba por
 * Realtime se volcaba **sólo en el estado** (`onUpdateCalLocal`), nunca
 * se persistía, así que el trabajo de verdad ya lo hacía `fetchApprovals`
 * y la suscripción sólo disparaba una relectura.
 *
 * AHORA SÍ HAY DURABLE OBJECT, y esto sigue aquí a propósito.
 *
 * El enlace público avisa al espacio en cuanto el cliente final
 * responde, así que la relectura llega en el momento y no en el próximo
 * minuto. Pero el socket puede estar caído —túnel, avión, el móvil que
 * congeló la pestaña— y entonces este sondeo es lo único que queda. Es
 * barato y es la red de debajo: se sube a sesenta segundos, que es lo
 * que tiene sentido para algo que ya no es el camino principal.
 *
 * La firma es la misma, así que quien llama no cambia.
 */
export function subscribeApprovals(calendarDbId, onChange) {
  const id = setInterval(() => { onChange(); }, 60000);
  return () => { clearInterval(id); };
}

// El historial del asistente va por conversaciones: src/lib/conversacionesApi.js (sólo lo carga el asistente).

// ------------------------------------------------------------
// Memorias persistentes del asistente
// ------------------------------------------------------------

export async function loadClientMemories(clientId) {
  return (await pedir(`/clientes/${clientId}/memoria`)) ?? [];
}

export async function saveClientMemory(clientId, content) {
  return pedir(`/clientes/${clientId}/memoria`, conCuerpo("POST", { content }));
}

export async function deleteClientMemory(memoryId) {
  await pedir(`/memoria/${memoryId}`, { method: "DELETE" });
}

// ------------------------------------------------------------
// Tareas por cliente
// ------------------------------------------------------------

export async function loadClientTasks(clientId) {
  return (await pedir(`/clientes/${clientId}/tareas`)) ?? [];
}

export async function saveClientTask(task) {
  return pedir(`/clientes/${task.client_id}/tareas`, conCuerpo("POST", task));
}

export async function updateClientTask(taskId, data) {
  return pedir(`/tareas/${taskId}`, conCuerpo("PUT", data));
}

/** Los días fijos de una empresa en Mi día por semanas (1 lunes … 6 sábado). Devuelve la fila del cliente. */
export async function guardarDiasTrabajo(clientId, dias) {
  return pedir(`/clientes/${encodeURIComponent(clientId)}/dias`, conCuerpo("PUT", { dias }));
}

/** Lo esencial de la marca (lib/esencialMarca.js): un paso o varios; lo demás se conserva. Devuelve el cliente. */
export async function guardarEsencial(clientId, esencial) {
  return pedir(`/clientes/${encodeURIComponent(clientId)}/esencial`, conCuerpo("PUT", { esencial }));
}

/** El plan semanal ÚNICO de una empresa (lib/planSemanal.js): el formato nuevo y las columnas de antes derivadas. */
export async function guardarPlanSemanal(clientId, cambio) {
  return pedir(`/clientes/${encodeURIComponent(clientId)}/plan-semanal`, conCuerpo("PUT", cambio));
}

export async function deleteClientTask(taskId) {
  await pedir(`/tareas/${taskId}`, { method: "DELETE" });
}

export async function completeClientTask(taskId) {
  return pedir(`/tareas/${taskId}/completar`, { method: "POST" });
}

export async function reopenClientTask(taskId) {
  return pedir(`/tareas/${taskId}/reabrir`, { method: "POST" });
}

export async function reorderClientTasks(clientId, ids) {
  return pedir(`/tareas/${clientId}/reordenar`, conCuerpo("POST", { ids }));
}

// ------------------------------------------------------------
// Plantillas de tareas
// ------------------------------------------------------------

export async function loadTaskTemplates() {
  return (await pedir("/plantillas-tarea")) ?? [];
}

export async function saveTaskTemplate(template) {
  return pedir("/plantillas-tarea", conCuerpo("POST", template));
}

export async function updateTaskTemplate(templateId, data) {
  return pedir(`/plantillas-tarea/${templateId}`, conCuerpo("PUT", data));
}

export async function deleteTaskTemplate(templateId) {
  await pedir(`/plantillas-tarea/${templateId}`, { method: "DELETE" });
}

export async function applyTemplatesToClient(clientId, templates) {
  if (!templates.length) return [];
  return (await pedir(`/clientes/${clientId}/tareas/plantillas`, conCuerpo("POST", { templates }))) ?? [];
}

// ------------------------------------------------------------
// Tareas rápidas (inbox global)
// ------------------------------------------------------------

export async function loadQuickTasks() {
  return (await pedir("/tareas-rapidas")) ?? [];
}

export async function saveQuickTask(task) {
  return pedir("/tareas-rapidas", conCuerpo("POST", task));
}

export async function updateQuickTask(taskId, data) {
  return pedir(`/tareas-rapidas/${taskId}`, conCuerpo("PUT", data));
}

export async function deleteQuickTask(taskId) {
  await pedir(`/tareas-rapidas/${taskId}`, { method: "DELETE" });
}

export async function completeQuickTask(taskId) {
  return pedir(`/tareas-rapidas/${taskId}/completar`, { method: "POST" });
}

export async function reopenQuickTask(taskId) {
  return pedir(`/tareas-rapidas/${taskId}/reabrir`, { method: "POST" });
}

export async function reorderQuickTasks(ids) {
  return pedir("/tareas-rapidas/reordenar", conCuerpo("POST", { ids }));
}

export async function loadAllTasks() {
  return pedir("/todas-tareas");
}

/** Borra las terminadas de un cliente, o las rápidas si no hay cliente. Las recurrentes se quedan. */
export async function borrarTerminadas(clientId = null) {
  const ruta = clientId ? `/clientes/${clientId}/tareas/terminadas` : "/tareas-rapidas/terminadas";
  return pedir(ruta, { method: "DELETE" });
}

// ------------------------------------------------------------
// Responsables y ajustes del espacio
// ------------------------------------------------------------

export async function loadResponsables() {
  return (await pedir("/responsables")) ?? [];
}

export async function saveResponsable(nombre) {
  return pedir("/responsables", conCuerpo("POST", { nombre }));
}

export async function deleteResponsable(id) {
  await pedir(`/responsables/${id}`, { method: "DELETE" });
}

export async function loadAjustes() {
  return pedir("/ajustes");
}

export async function saveAjustes(ajustes) {
  return pedir("/ajustes", conCuerpo("PUT", ajustes));
}

/** Los modelos que tiene la cuenta de Anthropic y el que está en uso. */
export async function loadModelosIA() {
  return pedir("/ia/modelos");
}

/** Lo que costó la IA en un mes (AAAA-MM): por función, modelo, día y cliente. */
export async function loadConsumoIA(mes = "") {
  return pedir(`/ia/consumo${mes ? `?mes=${encodeURIComponent(mes)}` : ""}`);
}

/** Relee el medidor de gasto cuando termina una llamada que cuesta. */
function avisarGasto(promesa) {
  return promesa.finally(() => window.dispatchEvent(new Event("ia:gasto")));
}

/** Lo justo para el medidor: gastado, presupuesto y estado del mes. */
export async function loadGastoIA() {
  return pedir("/ia/gasto");
}

// ------------------------------------------------------------
// Generación de imágenes
// ------------------------------------------------------------

export async function generateImage(datos) {
  return avisarGasto(pedir("/generar-imagen", conCuerpo("POST", datos)));
}

/**
 * Sube la imagen de una publicación a R2 y devuelve la ruta que se
 * guarda en `post.image`. En el calendario va la ruta, nunca los bytes:
 * el JSON del mes crece hasta el techo de fila de D1.
 */
export async function subirImagenPublicacion(clientId, file, { alProgreso = null } = {}) {
  const clave = file.size > SUBIDA_DE_UNA_VEZ
    ? await subirPorTrozos(clientId, file, "posts", alProgreso)
    : (await enviarConProgreso("POST", "/media", formularioDeSubida(clientId, file, "posts"), alProgreso)).clave;
  return getContentBankUrl(clave);
}

/**
 * Hasta aquí, de una vez; más grande, por trozos (worker/rutas/trozos.js).
 * Un reel de 80 MB de una vez se quedaba minutos sin decir nada, y pasado
 * de 100 MB —el tope de una petición en Cloudflare— no llegaba nunca.
 */
export const SUBIDA_DE_UNA_VEZ = 20 * 1024 * 1024;
/** Cuántas veces se repite un trozo que falló (la red del teléfono se corta). */
const REINTENTOS_TROZO = 3;

function formularioDeSubida(clientId, file, carpeta) {
  const form = new FormData();
  form.append("archivo", file);
  form.append("clientId", clientId);
  form.append("carpeta", carpeta);
  return form;
}

/**
 * Una petición con lo que lleva subido (`alProgreso(bytes)`): `fetch` no lo
 * dice, XMLHttpRequest sí. Mismo contrato que `pedir`: el JSON, o un Error
 * con su `estado`.
 */
function enviarConProgreso(metodo, ruta, cuerpo, alProgreso) {
  return new Promise((resolver, rechazar) => {
    const x = new XMLHttpRequest();
    x.open(metodo, `/api${ruta}`);
    x.setRequestHeader("X-Pestana", PESTANA);
    if (typeof cuerpo === "string") x.setRequestHeader("Content-Type", "application/json");
    if (alProgreso) x.upload.onprogress = (e) => alProgreso(e.loaded);
    x.onload = () => {
      let datos = null;
      try { datos = JSON.parse(x.responseText); } catch { /* 502 del borde: no es JSON */ }
      if (x.status >= 200 && x.status < 300) return resolver(datos);
      const e = new Error(datos?.error || `La petición falló con estado ${x.status}.`);
      e.estado = x.status;
      e.datos = datos;
      rechazar(e);
    };
    x.onerror = () => rechazar(Object.assign(new Error("Se cortó la conexión."), { estado: 0 }));
    x.send(cuerpo);
  });
}

/** Sube un archivo grande trozo a trozo y devuelve su clave. Si algo falla, suelta lo subido. */
async function subirPorTrozos(clientId, file, carpeta, alProgreso) {
  const { clave, id, tamano } = await pedir("/media/trozos", conCuerpo("POST", {
    clientId, carpeta, nombre: file.name, tipo: file.type, bytes: file.size,
  }));
  const partes = [];
  try {
    for (let n = 1, desde = 0; desde < file.size; n++, desde += tamano) {
      const trozo = file.slice(desde, Math.min(desde + tamano, file.size));
      const q = new URLSearchParams({ clave, id, n: String(n) });
      for (let intento = 1; ; intento++) {
        try {
          partes.push(await enviarConProgreso("PUT", `/media/trozos?${q}`, trozo, alProgreso && ((b) => alProgreso(desde + b))));
          break;
        } catch (e) {
          // Un 4xx no se arregla repitiendo; un corte o un 5xx, quizá.
          if (intento >= REINTENTOS_TROZO || (e.estado >= 400 && e.estado < 500)) throw e;
          await new Promise((r) => setTimeout(r, 1000 * 2 ** intento));
        }
      }
    }
    return (await pedir("/media/trozos/fin", conCuerpo("POST", { clave, id, partes }))).clave;
  } catch (e) {
    pedir(`/media/trozos?${new URLSearchParams({ clave, id })}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
}

/**
 * Pide algo que VE un video y, si el motor de video del espacio es Meta (contesta 409 `fotogramas`), saca los
 * fotogramas en el navegador —el Worker no puede— y lo pide otra vez con ellos. `llamar(fotogramas)` hace el pedido.
 */
export async function conFotogramas(llamar, src) {
  try {
    return await llamar(null);
  } catch (e) {
    if (e?.datos?.codigo !== "fotogramas" || !src) throw e;
    const { fotogramasDeVideo } = await import("./medios");
    return llamar(await fotogramasDeVideo(src, 8, 768));
  }
}

/** Lo que el motor de video (Gemini, o Meta por fotogramas) ve en un video del banco, por escrito. */
export async function analizarVideo(clave) {
  return avisarGasto(conFotogramas(
    (fotogramas) => pedir("/ia/video", conCuerpo("POST", { clave, ...(fotogramas ? { fotogramas } : {}) })),
    getContentBankUrl(clave),
  ));
}

export async function feedbackImage(clientId, clave, liked) {
  return pedir("/feedback-imagen", conCuerpo("POST", { clientId, clave, liked }));
}

// ---- Plantillas de imagen ----

export async function loadImageTemplates(clientId) {
  return (await pedir(`/plantillas-imagen/${clientId}`)) ?? [];
}

export async function saveImageTemplate(template) {
  return pedir("/plantillas-imagen", conCuerpo("POST", template));
}

export async function updateImageTemplate(templateId, data) {
  return pedir(`/plantillas-imagen/${templateId}`, conCuerpo("PUT", data));
}

export async function deleteImageTemplate(templateId) {
  await pedir(`/plantillas-imagen/${templateId}`, { method: "DELETE" });
}

// ---- Referencias de imagen ----

export async function loadImageReferences(clientId) {
  return (await pedir(`/referencias-imagen/${clientId}`)) ?? [];
}

export async function uploadImageReference(clientId, file) {
  const form = new FormData();
  form.append("archivo", file);
  return pedir(`/referencias-imagen/${clientId}`, { method: "POST", body: form });
}

export async function deleteImageReference(refId) {
  await pedir(`/referencias-imagen/${refId}`, { method: "DELETE" });
}

// ------------------------------------------------------------
// Banco de contenido
// ------------------------------------------------------------

export async function loadContentBank(clientId) {
  return (await pedir(`/clientes/${clientId}/banco`)) ?? [];
}

export async function uploadContentBankItem(clientId, file) {
  const form = new FormData();
  form.append("archivo", file);
  return pedir(`/clientes/${clientId}/banco`, { method: "POST", body: form });
}

export async function deleteContentBankItem(item) {
  await pedir(`/banco/${item.id}`, { method: "DELETE" });
}

/**
 * La dirección de un archivo del banco.
 *
 * Ya no hay URL pública ni URL firmada: R2 no se expone al exterior y
 * todo pasa por `/api/media/*`, que comprueba la sesión y que la clave
 * sea de un cliente de este dueño. Las dos funciones se conservan —una
 * síncrona y otra asíncrona— porque así las llama la interfaz.
 */
export function getContentBankUrl(filePath) {
  return `/api/media/${filePath}`;
}

export async function getContentBankSignedUrl(filePath) {
  return getContentBankUrl(filePath);
}

// ------------------------------------------------------------
// Google Drive: el banco de contenido
//
// Todo pasa por /api/drive/*: el navegador no habla con Google, y así
// `connect-src` sigue en 'self'. Ver worker/rutas/drive.js.
// ------------------------------------------------------------

const rutaDrive = (clienteId, resto) => `/drive/clientes/${encodeURIComponent(clienteId)}/${resto}`;

/** ¿Está Google configurado en el servidor y conectado el espacio? */
export async function estadoDrive() {
  return pedir("/drive/estado");
}

/** Conectar es NAVEGAR (Google pide permiso en su página), no un fetch. */
export const urlConectarDrive = () => "/api/drive/conectar";

export async function desconectarDrive() {
  return pedir("/drive/desconectar", { method: "POST" });
}

export async function listarDrive(clienteId, { carpeta = "", q = "", tipo = "", pagina = "" } = {}) {
  const p = new URLSearchParams();
  if (carpeta) p.set("carpeta", carpeta);
  if (q) p.set("q", q);
  if (tipo) p.set("tipo", tipo);
  if (pagina) p.set("pagina", pagina);
  return pedir(`${rutaDrive(clienteId, "archivos")}${p.size ? `?${p}` : ""}`);
}

export const urlArchivoDrive = (clienteId, id, { descargar = false } = {}) =>
  `/api${rutaDrive(clienteId, `archivo/${encodeURIComponent(id)}`)}${descargar ? "?descargar=1" : ""}`;

export const urlMiniaturaDrive = (clienteId, id, tam = 400) =>
  `/api${rutaDrive(clienteId, `miniatura/${encodeURIComponent(id)}`)}?t=${tam}`;

/**
 * Sube el archivo tal cual, sin FormData: el Worker lo pasa a Drive sin copiarlo. Uno GRANDE (más de
 * `DRIVE_DE_UNA_VEZ`) va antes a R2 por trozos y el Worker lo pasa a Drive desde allí: de una vez, una petición no
 * pasa de 100 MB y un reel de 250 MB no subía.
 */
export const DRIVE_DE_UNA_VEZ = 90 * 1024 * 1024;
export async function subirADrive(clienteId, file, carpeta = "", { alProgreso = null } = {}) {
  if (file.size > DRIVE_DE_UNA_VEZ) {
    const clave = await subirPorTrozos(clienteId, file, "subidas", alProgreso);
    return pedir(rutaDrive(clienteId, "desde-media"), conCuerpo("POST", { clave, nombre: file.name || "archivo", carpeta }));
  }
  const p = new URLSearchParams({ nombre: file.name || "archivo" });
  if (carpeta) p.set("carpeta", carpeta);
  return pedir(`${rutaDrive(clienteId, "subir")}?${p}`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
}

export async function crearCarpetaDrive(clienteId, nombre, dentro = "") {
  return pedir(rutaDrive(clienteId, "carpeta"), conCuerpo("POST", { nombre, dentro }));
}

export async function papeleraDrive(clienteId, id) {
  return pedir(rutaDrive(clienteId, `papelera/${encodeURIComponent(id)}`), { method: "POST" });
}

/**
 * Copia un archivo de Drive (imagen o video) a R2 y devuelve la ruta que
 * va en la publicación. Se copia porque la página del cliente y Meta a la
 * hora de publicar no pueden leer el Drive de la agencia.
 */
export async function imagenDeDriveParaPublicacion(clienteId, fileId) {
  return (await medioDeDrive(clienteId, fileId)).src;
}

export async function medioDeDrive(clienteId, fileId) {
  const { clave, tipo, nombre } = await pedir(rutaDrive(clienteId, "a-publicacion"), conCuerpo("POST", { fileId }));
  return { src: getContentBankUrl(clave), tipo: tipo === "video" ? "video" : "imagen", nombre: nombre ?? "" };
}

/**
 * Una tanda de «Guardar en Drive»: las piezas (`planDrive` en lib/drive.js) en sus carpetas de mes y semana, y las
 * copias viejas a la papelera. Devuelve `{ guardados: [{ src, id, ruta }], fallos, quitados, carpeta }`.
 */
export async function guardarEnDrive(clienteId, { piezas = [], quitar = [] }) {
  return pedir(rutaDrive(clienteId, "guardar"), conCuerpo("POST", { piezas, quitar }));
}

/** Una tanda de la migración del banco de antes a Drive. */
export async function migrarBancoADrive(clienteId) {
  return pedir(rutaDrive(clienteId, "migrar-banco"), { method: "POST" });
}

/** Lo que el motor de video ve en un video de Drive. */
export async function analizarVideoDrive(clienteId, fileId) {
  return avisarGasto(conFotogramas(
    (fotogramas) => pedir("/ia/video", conCuerpo("POST", { drive: { clienteId, fileId }, ...(fotogramas ? { fotogramas } : {}) })),
    urlArchivoDrive(clienteId, fileId),
  ));
}

// ------------------------------------------------------------
// Conversación de cada publicación con el cliente
// ------------------------------------------------------------

export async function loadComentarios(calId) {
  return (await pedir(`/calendarios/${encodeURIComponent(calId)}/comentarios`)) ?? [];
}

export async function comentarComoAgencia(calId, postId, texto) {
  return pedir(`/calendarios/${encodeURIComponent(calId)}/comentarios`, conCuerpo("POST", { postId, texto }));
}

// ------------------------------------------------------------
// El equipo dentro de una publicación: hilo interno, historial, tareas
// ------------------------------------------------------------

const rutaCal = (calId, sub, postId) => `/calendarios/${encodeURIComponent(calId)}/${sub}${postId ? `?post=${encodeURIComponent(postId)}` : ""}`;

/** Las respuestas del cliente de todo el espacio, por «calendario:publicación». */
export async function aprobacionesDelEspacio() {
  const filas = (await pedir("/aprobaciones")) ?? [];
  return new Map(filas.map((a) => [`${a.calendar_id}:${a.post_id}`, {
    estado: a.estado, tipo: a.tipo, huella: a.huella, timestamp: a.updated_at,
  }]));
}

export async function listarNotas(calId, postId) {
  return (await pedir(rutaCal(calId, "notas", postId))) ?? [];
}

export async function escribirNota(calId, postId, texto) {
  return pedir(rutaCal(calId, "notas"), conCuerpo("POST", { postId, texto }));
}

export async function listarHistorial(calId, postId) {
  return (await pedir(rutaCal(calId, "historial", postId))) ?? [];
}

export async function tareasDePublicacion(calId, postId) {
  return (await pedir(rutaCal(calId, "tareas", postId))) ?? [];
}

// ------------------------------------------------------------
// Redes: Meta, las cuentas de cada cliente y la cola de publicación
//
// El navegador no habla con Facebook: todo por /api/redes/* y
// /api/publicar. Ver worker/rutas/redes.js.
// ------------------------------------------------------------

export async function estadoRedes() {
  return pedir("/redes/estado");
}

/** Conectar es NAVEGAR a Facebook, igual que con Drive. */
export const urlConectarMeta = () => "/api/redes/meta/conectar";

export async function sincronizarMeta() {
  return pedir("/redes/meta/sincronizar", { method: "POST" });
}

export async function desconectarMeta() {
  return pedir("/redes/meta/desconectar", { method: "POST" });
}

export async function asignarCuenta(cuentaId, clientId) {
  return pedir(`/redes/cuentas/${encodeURIComponent(cuentaId)}`, conCuerpo("PUT", { clientId: clientId || null }));
}

/** La cola de un calendario (o de un cliente). */
export async function listarPublicaciones({ calendario = "", cliente = "" } = {}) {
  const p = new URLSearchParams(calendario ? { calendario } : { cliente });
  return (await pedir(`/publicar?${p}`)) ?? [];
}

/** Todo el espacio, para la página Programación: pendiente, fallido y lo publicado de los últimos `dias`. */
export async function listarProgramacion(dias = 14) {
  return (await pedir(`/publicar?todo=1&dias=${dias}`)) ?? [];
}

/**
 * Lo aprobado de todo el espacio que espera a la agencia:
 * { porProgramar: [...], porProducir: [...] } (lib/aprobacion.js).
 */
export async function listarAprobadas() {
  return (await pedir("/publicar/aprobadas")) ?? { porProgramar: [], porProducir: [] };
}

/** Sólo lo que no se pudo publicar (el aviso de la cabecera y Mi día). */
export async function listarFallidas() {
  return (await pedir("/publicar?fallidas=1")) ?? [];
}

/** «Programar todo lo aprobado»: devuelve { programadas, fallidas: [{ postId, motivo }] }. */
export async function programarVarias(calendarId, postIds) {
  return pedir("/publicar/lote", conCuerpo("POST", { calendarId, postIds }));
}

/** Programar a su día y hora, o `ahora: true` para que salga ya. */
export async function publicar({ calendarId, postId, redes, ahora = false }) {
  return pedir("/publicar", conCuerpo("POST", { calendarId, postId, redes, ahora }));
}

export async function cancelarPublicacion(id) {
  return pedir(`/publicar/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function reintentarPublicacion(id) {
  return pedir(`/publicar/${encodeURIComponent(id)}/reintentar`, { method: "POST" });
}

/** Borra de Instagram una publicación ya publicada (sólo quien administra). TikTok no se borra por aquí. */
export async function borrarDeLaRed(id) {
  return pedir(`/publicar/${encodeURIComponent(id)}/borrar`, { method: "POST" });
}

// ------------------------------------------------------------
// Resultados: las métricas guardadas por el cron
// ------------------------------------------------------------

export async function metricasCliente(clientId, dias = 30) {
  return pedir(`/metricas/clientes/${encodeURIComponent(clientId)}?dias=${dias}`);
}

/** La foto de una cuenta, ahora (una por petición: cada una son ~30 llamadas a Meta). */
export async function actualizarMetricasCuenta(cuentaId) {
  return pedir(`/metricas/cuentas/${encodeURIComponent(cuentaId)}/actualizar`, { method: "POST" });
}

export async function resumenMetricas() {
  return pedir("/metricas/resumen");
}

// ------------------------------------------------------------
// Informes mensuales
// ------------------------------------------------------------

export async function listarInformes(clientId) {
  return (await pedir(`/informes?cliente=${encodeURIComponent(clientId)}`)) ?? [];
}

export async function leerInforme(id) {
  return pedir(`/informes/${encodeURIComponent(id)}`);
}

/**
 * Generar tarda: la IA escribe el análisis (hasta un par de minutos). `seleccion` = { redes, anuncios, recordar }: qué
 * entra (sin ella, lo recordado del cliente) y si se recuerda para él y para el automático del día 1.
 */
export async function generarInforme(clientId, mes, seleccion = null) {
  return avisarGasto(pedir("/informes", conCuerpo("POST", { clientId, mes, ...(seleccion ?? {}) })));
}

/** Las redes conectadas del cliente y las que entran en su informe → { conectadas, anuncios, seleccion }. */
export async function redesDelInforme(clientId) {
  return pedir(`/informes/redes?cliente=${encodeURIComponent(clientId)}`);
}

export async function compartirInforme(id) {
  return pedir(`/informes/${encodeURIComponent(id)}/enlace`, { method: "POST" });
}

export async function dejarDeCompartirInforme(id) {
  return pedir(`/informes/${encodeURIComponent(id)}/enlace`, conCuerpo("PATCH", { compartido: false }));
}

export async function borrarInforme(id) {
  return pedir(`/informes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** El informe que abre el cliente, sin sesión: sólo si se compartió. */
export async function informePublico(testigo) {
  return pedir(`/publico-informe/${encodeURIComponent(testigo)}`);
}

/** El informe de anuncios compartido (sin sesión). */
export async function informeAnunciosPublico(testigo) {
  return pedir(`/publico-informe-anuncios/${encodeURIComponent(testigo)}`);
}

// ------------------------------------------------------------
// TikTok, por PostPeer: una cuenta por cliente
// ------------------------------------------------------------

/** ¿Vale la llave de PostPeer del Worker? */
export async function comprobarPostPeer() {
  return pedir("/redes/postpeer/llave");
}

/** El perfil del cliente en PostPeer y la dirección donde se autoriza su TikTok (o su YouTube): `{ url, profileId }`. */
export async function conectarPostPeer(clientId, profileId = null, red = "tiktok") {
  return pedir("/redes/postpeer/conectar", conCuerpo("POST", { clientId, profileId, red }));
}

/** Ya autorizado en PostPeer: su cuenta (de TikTok o de YouTube) pasa a ser la del cliente (por el perfil o por el id pegado). */
export async function vincularPostPeer(clientId, { profileId = null, accountId = null, red = "tiktok" } = {}) {
  return pedir("/redes/postpeer/vincular", conCuerpo("POST", { clientId, profileId, accountId, red }));
}

export async function desconectarTikTok(cuentaId) {
  return pedir("/redes/tiktok/desconectar", conCuerpo("POST", { cuentaId }));
}

/** Quitar de la aplicación una cuenta vinculada por PostPeer (TikTok, o el Instagram o el YouTube de la excepción). */
export async function desvincularPostPeer(cuentaId) {
  return pedir("/redes/postpeer/desconectar", conCuerpo("POST", { cuentaId }));
}

// ------------------------------------------------------------
// Auditorías de perfil (clientes y prospectos). Ver worker/rutas/auditorias.js.
// ------------------------------------------------------------

export async function listarAuditorias() {
  return (await pedir("/auditorias")) ?? [];
}

export async function leerAuditoria(id) {
  return pedir(`/auditorias/${encodeURIComponent(id)}`);
}

/** { clientId?, usuario?, capturas?: [dataURL], nota? } */
export async function crearAuditoria(datos) {
  return avisarGasto(pedir("/auditorias", conCuerpo("POST", datos)));
}

export async function compartirAuditoria(id) {
  return pedir(`/auditorias/${encodeURIComponent(id)}/enlace`, { method: "POST" });
}

export async function dejarDeCompartirAuditoria(id) {
  return pedir(`/auditorias/${encodeURIComponent(id)}/enlace`, conCuerpo("PATCH", { compartido: false }));
}

export async function borrarAuditoria(id) {
  return pedir(`/auditorias/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** «Aplicar en el perfil»: un cambio hecho (o no). Devuelve la auditoría entera. */
export async function marcarAplicado(id, k, hecho) {
  return pedir(`/auditorias/${encodeURIComponent(id)}/aplicado`, conCuerpo("PATCH", { k, hecho }));
}

/** Relee el perfil en Instagram y marca lo que ya se ve hecho: { auditoria, nuevas, avisos }. */
export async function comprobarAuditoria(id) {
  return pedir(`/auditorias/${encodeURIComponent(id)}/comprobar`, { method: "POST" });
}

/** El perfil, dado por optimizado (o ya no). Devuelve la auditoría entera. */
export async function marcarOptimizado(id, si) {
  return pedir(`/auditorias/${encodeURIComponent(id)}/optimizado`, conCuerpo("POST", { si }));
}

/** La auditoría que abre el cliente o el prospecto, sin sesión. */
export async function auditoriaPublica(testigo) {
  return pedir(`/publico-auditoria/${encodeURIComponent(testigo)}`);
}

// ------------------------------------------------------------
// Claude (MCP): el permiso y las conexiones. Ver worker/rutas/mcp.js.
// ------------------------------------------------------------

export async function mcpCliente(clientId, redirectUri) {
  return pedir(`/mcp/cliente?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri })}`);
}

/** Da (o niega) el permiso. Devuelve { redirect } a donde hay que volver. */
export async function mcpAutorizar(datos) {
  return pedir("/mcp/autorizar", conCuerpo("POST", datos));
}

export async function mcpConexiones() {
  return (await pedir("/mcp/conexiones")) ?? [];
}

export async function mcpDesconectar(id) {
  return pedir(`/mcp/conexiones/${encodeURIComponent(id)}`, { method: "DELETE" });
}
