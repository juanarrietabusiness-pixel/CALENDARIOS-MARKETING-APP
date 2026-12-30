// ============================================================
// Las rutas con sesión — lo que sustituye a PostgREST
//
// Devuelven FILAS con la misma forma que daba PostgREST, para que los
// conversores del front (rowToClient, rowToCalendar…) no cambien ni una
// línea. Es lo que hace que esta migración sea larga pero no arriesgada.
//
// DOS CONVERSIONES QUE NO SON COSMÉTICAS
//
//  1. En D1 el jsonb es TEXTO. Si se devolviera tal cual, `row.days`
//     llegaría como una cadena y `days.map(...)` reventaría.
//
//  2. En D1 el boolean es 0/1. Y `rowToCalendar` hace
//     `row.share_enabled !== false`: con un 0 eso da **true**, así que
//     un enlace desactivado se vería activo. No falla nada; sólo miente.
//
// Y UNA REGLA NUEVA: TODA ESCRITURA AVISA
//
// Detrás de cada `acceso.guardar/insertar/borrar` va un `difundir`. Una
// que se olvide no falla —guarda perfectamente— y deja a la otra persona
// mirando lo de antes sin ningún síntoma. Por eso van pegados: el aviso
// se escribe en la misma línea que la escritura o no se escribe nunca.
// ============================================================

import { guardarEsencial } from "../lib/esencial.js";
import { sinCupo } from "../lib/suscripciones.js";
import { logoParaGuardar, olvidarLogo } from "../lib/marca/logo.js";
import { paisValido, zonasDe, PAIS_POR_DEFECTO } from "../../src/lib/paises.js";
import { json, error, sinContenido, cuerpo, noEncontrado } from "../lib/respuesta.js";
import { uuid, testigo, ahora } from "../lib/ids.js";
import { difundir, firma } from "../lib/vivo.js";
import { tareasParaPurgar, terminadasBorrables, MODOS_PURGA } from "../lib/tareas.js";
import { debeReabrirse, esFecha } from "../../src/lib/agenda.js";
import { zonaDe, leerConfigIA, planDePlataforma, llaveMeta, MODELOS_ELEGIBLES, RAZONAMIENTOS, ACCIONES_LIMITE, FUNCIONES_IA, MODELOS_POR_FUNCION, MOTORES_IMAGEN, MOTORES_VIDEO, hoyDe } from "../lib/configIA.js";
import { resincronizarCalendario } from "../lib/publicador.js";
import { asignarTarea, alGuardarCalendario, avisarNota, avisar, enlacePublicacion } from "../lib/equipo.js";
import { registrarCorrecciones } from "../lib/cerebro/aprender.js";
import { JSON_CLIENTES, parsear, salidaDeCliente, columnasDelPlan } from "../lib/clienteFila.js";
import { obtenerOCrearMes, moverDeMes, ErrorMes } from "../lib/meses.js";
import { olvidarIndice } from "../lib/cerebro/cerebro.js";
import { olvidarClave } from "../lib/estudio/galeria.js";
import { limpiarDias } from "../../src/lib/semanaTareas.js";
import { TOPE_MAXIMO_SIN_PREGUNTAR } from "../../src/lib/sinPreguntar.js";
import { motorValido } from "../../src/lib/motorDeVideo.js";
import { motivoParaNoContar, huellaPieza } from "../../src/lib/aprobacion.js";
import { zonaValida, ZONA_POR_DEFECTO } from "../../src/lib/zona.js";

/**
 * Lo que va después de responder (avisos, historial): con el `waitUntil`
 * de la invocación si lo hay, o esperándolo si no (los tests). Nunca
 * tumba la respuesta.
 */
function despues(ctx, promesa) {
  const segura = promesa.catch((e) => console.error("después de responder:", e));
  if (ctx.exec?.waitUntil) { ctx.exec.waitUntil(segura); return Promise.resolve(); }
  return segura;
}

/** En una constante: tests/despliegue/tiempo-real.test.js lee cada «tipo» literal de este archivo como un evento. */
const AVISO_COLA = "cola";

/**
 * Se guardó un mes y la cola de publicación NO se pudo poner al día: si una publicación cambió de día u hora, lo
 * programado saldría a la hora de antes. Antes iba sólo a la consola; ahora se le dice a quien guardó, en su campana.
 */
async function avisarColaSinMover(env, ctx, acceso, cal, e) {
  console.error("resincronizar cola:", e);
  if (!ctx.usuario?.id) return;
  const cliente = cal?.client_id ? await acceso.leerUno("clients", { id: cal.client_id }).catch(() => null) : null;
  const mes = [cal?.name, cliente?.name].filter(Boolean).join(" de ") || "el mes";
  await avisar(env, acceso, {
    para: [ctx.usuario.id], tipo: AVISO_COLA,
    texto: `Se guardó ${mes}, pero la cola de publicación no se pudo poner al día (${String(e?.message ?? e).slice(0, 160)}). Lo programado puede salir a la hora de antes: revísalo en Producción o vuelve a guardar.`,
    enlace: "/produccion", por: { userId: "sistema", nombre: "Producción" },
  });
}

/** La publicación con ese id dentro de la fila de un calendario (`days` en texto), o null. */
function publicacionDelCalendario(cal, postId) {
  let days = [];
  try { days = JSON.parse(cal?.days || "[]"); } catch { days = []; }
  for (const d of days ?? []) for (const p of d?.posts ?? []) if (p?.id === postId) return p;
  return null;
}

/** Borrar un cliente o un calendario entero, sólo quien administra. */
const soloAdmin = (ctx) => (ctx.usuario?.rol === "admin" ? null : error("Sólo quien administra el espacio puede borrar clientes o calendarios enteros.", 403));

const JSON_CALENDARIOS = ["week_concepts", "days", "visual_references", "day_labels", "opciones"];
const BOOL_CALENDARIOS = ["share_enabled", "allow_editing"];

export const salidaCliente = salidaDeCliente;
const salidaCalendario = (f) => parsear(f, JSON_CALENDARIOS, BOOL_CALENDARIOS);

/** Lo contrario: el jsonb del front vuelve a texto antes de entrar en D1. */
function aTexto(datos, columnas, booleanos = []) {
  const fila = { ...datos };
  for (const c of columnas) {
    if (fila[c] !== undefined && typeof fila[c] !== "string") fila[c] = JSON.stringify(fila[c] ?? null);
  }
  for (const b of booleanos) {
    if (fila[b] !== undefined) fila[b] = fila[b] ? 1 : 0;
  }
  return fila;
}

/**
 * Las fechas de una tarea son días AAAA-MM-DD o nada. Otra forma —un
 * instante ISO, «mañana»— se guardaría igual y el `<input type="date">`
 * la mostraría vacía: la tarea tendría fecha y nadie la vería.
 */
function fechasValidas(campos) {
  return ["due_date", "today_date"].every((c) => campos[c] == null || esFecha(campos[c]));
}

/** Quita lo que el navegador no puede fijar. */
function sinCamposDeServidor(datos, prohibidos) {
  const fila = { ...datos };
  for (const c of prohibidos) delete fila[c];
  return fila;
}

/**
 * Toda tarea que se guarda con alguien asignado deja su nombre en
 * `responsables`, para escogerlo la próxima vez en vez de escribirlo.
 * Así se llena solo, también con lo que crea el asistente.
 */
async function recordarResponsable(env, ctx, req, nombre) {
  const n = String(nombre ?? "").trim().slice(0, 80);
  if (!n) return;
  const { acceso } = ctx;
  if (await acceso.leerUno("responsables", { nombre: n })) return;
  try {
    await acceso.insertar("responsables", { id: uuid(), nombre: n, created_at: ahora() });
    difundir(env, acceso.ownerId, { tipo: "responsable", por: firma(ctx.usuario, req) });
  } catch { /* dos guardados a la vez: el índice único ya lo tiene */ }
}

/**
 * Una recurrente cerrada vuelve a pendiente cuando empieza su periodo
 * siguiente: la diaria cada mañana, la de los lunes cada lunes. Sin
 * esto se completaba una vez y no volvía a aparecer nunca, que es justo
 * lo contrario de lo que significa «recurrente».
 *
 * Al leer, como la purga, y con la misma cuenta de fechas que usa el
 * navegador (src/lib/agenda.js): dos copias de «qué semana es» acaban
 * discrepando.
 */
async function reabrirRecurrentes(env, ctx, req) {
  const { acceso } = ctx;
  const hoy = await hoyDe(acceso);
  const cerradas = await acceso.leer("client_tasks", { status: "completed" });
  for (const t of cerradas) {
    if (!debeReabrirse(t, hoy)) continue;
    await acceso.actualizar("client_tasks", { id: t.id }, { status: "pending", completed_at: null });
    difundir(env, acceso.ownerId, { tipo: "tarea", tarea: { ...t, status: "pending", completed_at: null }, por: firma(ctx.usuario, req) });
  }
}

/**
 * La purga automática corre al LEER tareas, no con un cron: sin nadie
 * mirando no hace falta que desaparezcan, y así no hay otra pieza que
 * desplegar ni que pueda quedarse parada sin que nadie lo note.
 */
async function purgarTareas(env, ctx, req) {
  const { acceso } = ctx;
  await reabrirRecurrentes(env, ctx, req);
  const ajustes = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
  const modo = ajustes?.purga_tareas ?? "nunca";
  if (modo === "nunca") return;
  const [deClientes, rapidas] = await Promise.all([
    acceso.leer("client_tasks", { status: "completed" }),
    acceso.leer("quick_tasks", { status: "completed" }),
  ]);
  for (const t of tareasParaPurgar(deClientes, modo)) {
    await acceso.borrar("client_tasks", { id: t.id });
    difundir(env, acceso.ownerId, { tipo: "tarea:fuera", id: t.id, por: firma(ctx.usuario, req) });
  }
  for (const t of tareasParaPurgar(rapidas, modo)) {
    await acceso.borrar("quick_tasks", { id: t.id });
    difundir(env, acceso.ownerId, { tipo: "tarea-rapida:fuera", id: t.id, por: firma(ctx.usuario, req) });
  }
}

export async function rutasDatos(req, env, ctx) {
  const { acceso, partes, metodo } = ctx;
  const [, seccion, id, sub, subId] = ["", ...partes];

  // ---- /api/ajustes ----
  //
  // Las opciones de la IA las cambia SÓLO el administrador: el modelo y
  // el razonamiento deciden lo que cuesta cada mes, y eso no puede
  // cambiarlo cualquiera sin querer. Se guarda lo que llega y nada más:
  // cada ajuste se valida por su cuenta.
  if (seccion === "ajustes") {
    // La zona horaria (0093) sólo si no es Panamá: sin ella, la agencia contesta lo mismo de siempre.
    const zonaDeAjustes = (fila) => (zonaValida(fila?.zona_horaria) && fila.zona_horaria !== ZONA_POR_DEFECTO ? { zona_horaria: fila.zona_horaria } : {});
    // El país (0097) sólo lo tiene una empresa de la plataforma.
    const paisDeAjustes = (fila) => (ctx.usuario?.empresa ? { pais: paisValido(fila?.pais) ? fila.pais : PAIS_POR_DEFECTO } : {});
    if (metodo === "GET") {
      const fila = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
      // `meta`: si hay llave de Meta. Con ella, redacción y guiones escriben con Muse por defecto, y la pantalla tiene
      // que saberlo para no rotular «Sonnet 5» lo que escribe Muse.
      return json({ purga_tareas: fila?.purga_tareas ?? "nunca", ...zonaDeAjustes(fila), ...paisDeAjustes(fila), ...(await leerConfigIA(acceso)), meta: Boolean(llaveMeta(env)) });
    }
    if (metodo === "PUT") {
      const datos = (await cuerpo(req)) ?? {};
      const cambios = {};
      if ("purga_tareas" in datos) {
        if (!(datos.purga_tareas in MODOS_PURGA)) return error("Modo de borrado inválido");
        cambios.purga_tareas = datos.purga_tareas;
      }
      // La zona horaria del espacio (0093): sólo el administrador. Vacía o la de por defecto, Panamá (se guarda NULL).
      if ("zona_horaria" in datos) {
        if (ctx.usuario?.rol !== "admin") return error("Sólo el administrador cambia la zona horaria", 403);
        const z = datos.zona_horaria;
        if (z !== null && z !== "" && !zonaValida(z)) return error("Esa zona horaria no existe");
        cambios.zona_horaria = !z || z === ZONA_POR_DEFECTO ? null : z;
      }
      // El país de la empresa (0097). Si su hora no es de ese país, pasa a la de su capital.
      if ("pais" in datos) {
        if (ctx.usuario?.rol !== "admin") return error("Sólo el administrador cambia el país", 403);
        if (!ctx.usuario?.empresa) return error("El país es de las empresas de la plataforma", 400);
        if (!paisValido(datos.pais)) return error("Ese país no está en la lista");
        cambios.pais = datos.pais;
        const deEse = zonasDe(datos.pais);
        const z = "zona_horaria" in cambios ? cambios.zona_horaria ?? ZONA_POR_DEFECTO : await zonaDe(acceso);
        if (!deEse.includes(z)) cambios.zona_horaria = deEse[0] === ZONA_POR_DEFECTO ? null : deEse[0];
      }
      const CAMPOS_ADMIN = ["ia_modelo", "ia_razonamiento", "ia_razonamiento_chat", "ia_modelos", "presupuesto_usd", "al_limite", "sin_preguntar_usd", "motor_video"];
      if (CAMPOS_ADMIN.some((c) => c in datos)) {
        if (ctx.usuario?.rol !== "admin") return error("Sólo el administrador cambia la configuración de la IA", 403);
        if ("ia_razonamiento_chat" in datos) {
          const v = datos.ia_razonamiento_chat;
          if (v !== null && !(v in RAZONAMIENTOS)) return error("Nivel del asistente inválido");
          cambios.ia_razonamiento_chat = v;
        }
        // Un modelo por función: se fusiona con lo que había; `null` vuelve
        // a «el general». Lo que no sea una función o un modelo conocido, 400.
        if ("ia_modelos" in datos) {
          const pedidos = datos.ia_modelos;
          if (!pedidos || typeof pedidos !== "object" || Array.isArray(pedidos)) return error("Modelos por función inválidos");
          const actuales = (await leerConfigIA(acceso)).ia_modelos;
          const juntos = { ...actuales };
          for (const [hueco, modelo] of Object.entries(pedidos)) {
            if (modelo === null) { delete juntos[hueco]; continue; }
            const valido = hueco === "imagen" ? MOTORES_IMAGEN.includes(modelo)
              : hueco === "video" ? MOTORES_VIDEO.includes(modelo)
              : hueco in FUNCIONES_IA && MODELOS_POR_FUNCION.includes(modelo);
            if (!valido) return error(`Modelo inválido para «${hueco}»`);
            juntos[hueco] = modelo;
          }
          cambios.ia_modelos = JSON.stringify(juntos);
        }
        if ("presupuesto_usd" in datos) {
          const v = Number(datos.presupuesto_usd);
          if (!Number.isFinite(v) || v < 0 || v > 100_000) return error("Presupuesto inválido");
          cambios.presupuesto_usd = Math.round(v * 100) / 100;
        }
        if ("al_limite" in datos) {
          if (!ACCIONES_LIMITE.includes(datos.al_limite)) return error("Acción al límite inválida");
          cambios.al_limite = datos.al_limite;
        }
        // «Crear imágenes sin preguntar»: el tope por pedido; null, false o 0 lo apaga (src/lib/sinPreguntar.js).
        if ("sin_preguntar_usd" in datos) {
          const v = datos.sin_preguntar_usd;
          const n = v === null || v === false ? 0 : Number(v);
          if (!Number.isFinite(n) || n < 0 || n > TOPE_MAXIMO_SIN_PREGUNTAR) return error("Tope para crear sin preguntar inválido");
          cambios.sin_preguntar_usd = n > 0 ? Math.round(n * 100) / 100 : null;
        }
        // El motor de los videos: null = el recomendado; un id del catálogo = uno para todo (src/lib/motorDeVideo.js).
        if ("motor_video" in datos) {
          const v = datos.motor_video || null;
          if (v !== null && !motorValido(v)) return error("Ese motor de video no se puede usar para todo");
          cambios.motor_video = v;
        }
        // El modelo general: uno de Anthropic va a su columna; uno de Meta, a `ia_modelos.general` (la columna tiene un
        // CHECK que sólo admite Anthropic). Escoger uno quita el otro, así no quedan dos «generales».
        if ("ia_modelo" in datos) {
          if (!MODELOS_POR_FUNCION.includes(datos.ia_modelo)) return error("Modelo inválido");
          const juntos = cambios.ia_modelos ? JSON.parse(cambios.ia_modelos) : { ...(await leerConfigIA(acceso)).ia_modelos };
          if (MODELOS_ELEGIBLES.includes(datos.ia_modelo)) {
            cambios.ia_modelo = datos.ia_modelo;
            delete juntos.general;
          } else {
            juntos.general = datos.ia_modelo;
          }
          cambios.ia_modelos = JSON.stringify(juntos);
        }
        if ("ia_razonamiento" in datos) {
          if (!(datos.ia_razonamiento in RAZONAMIENTOS)) return error("Nivel de razonamiento inválido");
          cambios.ia_razonamiento = datos.ia_razonamiento;
        }
      }
      if (!Object.keys(cambios).length) return error("Nada que guardar");
      const previa = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
      await acceso.guardar("ajustes_espacio", {
        id: acceso.ownerId, ...cambios,
        created_at: previa?.created_at ?? ahora(), updated_at: ahora(),
      });
      difundir(env, acceso.ownerId, { tipo: "ajustes", por: firma(ctx.usuario, req) });
      // La zona va en la sesión (/api/yo): las demás pestañas la releen con el mismo aviso que el plan (App.jsx).
      if ("zona_horaria" in cambios || "pais" in cambios) difundir(env, acceso.ownerId, { tipo: "plan", por: firma(ctx.usuario, req) });
      const fila = await acceso.leerUno("ajustes_espacio", { id: acceso.ownerId });
      // `meta`: si hay llave de Meta. Con ella, redacción y guiones escriben con Muse por defecto, y la pantalla tiene
      // que saberlo para no rotular «Sonnet 5» lo que escribe Muse.
      return json({ purga_tareas: fila?.purga_tareas ?? "nunca", ...zonaDeAjustes(fila), ...paisDeAjustes(fila), ...(await leerConfigIA(acceso)), meta: Boolean(llaveMeta(env)) });
    }
  }

  // ---- /api/responsables ----
  if (seccion === "responsables") {
    if (metodo === "GET") return json(await acceso.leer("responsables", {}, "nombre collate nocase asc"));
    if (metodo === "POST") {
      const { nombre } = (await cuerpo(req)) ?? {};
      if (!String(nombre ?? "").trim()) return error("Falta el nombre");
      await recordarResponsable(env, ctx, req, nombre);
      return json(await acceso.leerUno("responsables", { nombre: String(nombre).trim().slice(0, 80) }), 201);
    }
    if (metodo === "DELETE" && id) {
      const n = await acceso.borrar("responsables", { id });
      if (!n) return noEncontrado("Responsable");
      difundir(env, acceso.ownerId, { tipo: "responsable", por: firma(ctx.usuario, req) });
      return sinContenido();
    }
  }

  // ---- /api/espacio ----
  if (seccion === "espacio" && metodo === "GET") {
    const [clientes, calendarios] = await Promise.all([
      acceso.leer("clients", {}, "created_at asc"),
      acceso.leer("calendars", {}, "created_at asc"),
    ]);
    return json({
      clients: clientes.map(salidaCliente),
      calendars: calendarios.map(salidaCalendario),
    });
  }

  // ---- /api/clientes ----
  if (seccion === "clientes") {
    if (!sub && metodo === "PUT") {
      const datos = await cuerpo(req);
      if (!datos) return error("Cuerpo inválido");
      // `owner_id` lo impone la capa; el id lo genera el servidor si falta.
      const fila = aTexto(sinCamposDeServidor(datos, ["owner_id"]), JSON_CLIENTES);
      fila.id = id && id !== "nuevo" ? id : (fila.id || uuid());
      fila.created_at ??= ahora();
      fila.updated_at = ahora();
      // El logo, a R2 (worker/lib/marca/logo.js): nada de `data:` dentro de la fila.
      // Cuántas marcas incluye su plan (0098): sólo cuenta si ésta es nueva. La agencia no tiene límite.
      const suyas = (await planDePlataforma(acceso))?.limites?.marcas ? await acceso.leerColumnas("clients", ["id"]) : null;
      if (suyas && !suyas.some((c) => c.id === fila.id)) {
        const lleno = await sinCupo(acceso, "marcas", suyas.length);
        if (lleno) return json({ error: lleno, codigo: "plan" }, 403);
      }
      const anterior = fila.logo === undefined ? null : await acceso.leerUno("clients", { id: fila.id });
      if (fila.logo) fila.logo = anterior?.logo === fila.logo && !fila.logo.startsWith("data:") ? fila.logo : await logoParaGuardar(env, fila.id, fila.logo);
      await acceso.guardar("clients", fila);
      const leido = await acceso.leerUno("clients", { id: fila.id });
      if (anterior && leido) await olvidarLogo(env, fila.id, anterior.logo, leido.logo);
      // El id es de otro espacio: el upsert no tocó nada (lo acota la capa), así que no hay nada que contestar ni que
      // avisar (tests/vivo/aislamiento.test.js).
      if (!leido) return noEncontrado("Cliente");
      const guardado = salidaCliente(leido);
      difundir(env, acceso.ownerId, { tipo: "cliente", cliente: guardado, por: firma(ctx.usuario, req) });
      return json(guardado);
    }

    if (!sub && metodo === "DELETE") {
      const prohibido = soloAdmin(ctx);
      if (prohibido) return prohibido;
      const n = await acceso.borrar("clients", { id });
      if (!n) return noEncontrado("Cliente");
      // Las notas se van con el cliente (cascada de D1), pero el índice de su cerebro vive en R2 y lleva el texto de
      // todas —también las internas—: no puede quedarse ahí sin dueño. Ya está borrado de la base: si R2 falla, la
      // respuesta no debe fallar por eso, y `id` no vuelve a existir para nadie.
      try {
        await olvidarIndice(env, id);
      } catch (e) {
        console.error("cerebro: no se pudo borrar el índice del cliente", id, e);
      }
      difundir(env, acceso.ownerId, { tipo: "cliente:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }

    // ---- /api/clientes/<id>/dias: los días fijos de la empresa en Mi día por semanas ----
    // Su propia ruta: `clientToRow` no lleva la columna, así una ficha abierta desde antes no la pisa.
    if (sub === "dias" && metodo === "PUT") {
      const { dias } = (await cuerpo(req)) ?? {};
      if (!Array.isArray(dias)) return error("Faltan los días");
      const limpios = limpiarDias(dias);
      const n = await acceso.actualizar("clients", { id }, { dias_trabajo: limpios.length ? JSON.stringify(limpios) : null, updated_at: ahora() });
      if (!n) return noEncontrado("Cliente");
      const guardado = salidaCliente(await acceso.leerUno("clients", { id }));
      difundir(env, acceso.ownerId, { tipo: "cliente", cliente: guardado, por: firma(ctx.usuario, req) });
      return json(guardado);
    }

    // ---- /api/clientes/<id>/esencial: lo esencial de la marca (0102), un paso o varios ----
    // Su propia ruta, como el plan: `clientToRow` no la lleva, y de ella sale una pauta del cerebro (worker/lib/esencial.js).
    if (sub === "esencial" && metodo === "PUT") {
      const { esencial } = (await cuerpo(req)) ?? {};
      if (!esencial || typeof esencial !== "object" || Array.isArray(esencial)) return error("Faltan los datos");
      const cliente = await acceso.leerUno("clients", { id });
      if (!cliente) return noEncontrado("Cliente");
      await guardarEsencial(env, acceso, cliente, esencial);
      const guardado = salidaCliente(await acceso.leerUno("clients", { id }));
      difundir(env, acceso.ownerId, { tipo: "cliente", cliente: guardado, por: firma(ctx.usuario, req) });
      return json(guardado);
    }

    // ---- /api/clientes/<id>/plan-semanal: el plan semanal ÚNICO (formato, tipo, hora y nota de cada día) ----
    // Su propia ruta, como los días fijos: `clientToRow` no lleva `plan_semanal`, así una ficha abierta desde antes no
    // lo pisa. Escribe el formato nuevo y las columnas de antes DERIVADAS de él (las compone la pantalla, que tiene la
    // lista de plantillas, con `planSemanalParaGuardar`); aquí sólo se limpian.
    if (sub === "plan-semanal" && metodo === "PUT") {
      const datos = (await cuerpo(req)) ?? {};
      const cambios = columnasDelPlan(datos);
      if (!cambios) return error("Falta el plan semanal");
      const n = await acceso.actualizar("clients", { id }, cambios);
      if (!n) return noEncontrado("Cliente");
      const guardado = salidaCliente(await acceso.leerUno("clients", { id }));
      difundir(env, acceso.ownerId, { tipo: "cliente", cliente: guardado, por: firma(ctx.usuario, req) });
      return json(guardado);
    }

    // ---- subrecursos del cliente ----
    // El historial del asistente ya no es uno por cliente: va por conversaciones (worker/rutas/conversaciones.js).

    if (sub === "memoria") {
      if (metodo === "GET") {
        const filas = await acceso.leer("client_memories", { client_id: id }, "created_at asc");
        return json(filas.map((f) => ({ id: f.id, content: f.content, created_at: f.created_at })));
      }
      if (metodo === "POST") {
        const { content } = (await cuerpo(req)) ?? {};
        if (!content) return error("Falta el contenido");
        const fila = { id: uuid(), client_id: id, content, created_at: ahora() };
        await acceso.insertar("client_memories", fila);
        difundir(env, acceso.ownerId, { tipo: "memoria", clientId: id, por: firma(ctx.usuario, req) });
        return json({ id: fila.id, content: fila.content, created_at: fila.created_at }, 201);
      }
    }

    if (sub === "tareas") {
      if (metodo === "GET") {
        await purgarTareas(env, ctx, req);
        return json(await acceso.leer("client_tasks", { client_id: id }, "position asc, created_at asc"));
      }
      // Vaciar a mano las terminadas de este cliente. Las recurrentes se
      // quedan: son la definición de algo que vuelve.
      if (metodo === "DELETE" && subId === "terminadas") {
        const borrables = terminadasBorrables(await acceso.leer("client_tasks", { client_id: id, status: "completed" }));
        for (const t of borrables) {
          await acceso.borrar("client_tasks", { id: t.id });
          difundir(env, acceso.ownerId, { tipo: "tarea:fuera", id: t.id, por: firma(ctx.usuario, req) });
        }
        return json({ borradas: borrables.length });
      }
      if (metodo === "POST" && subId === "plantillas") {
        const { templates = [] } = (await cuerpo(req)) ?? {};
        const creadas = [];
        for (const t of templates) {
          const fila = {
            id: uuid(), client_id: id, title: t.title,
            description: t.description || "", status: "pending",
            recurrence: t.recurrence || "none", recurrence_day: t.recurrence_day ?? null,
            assigned_to: t.assigned_to || "", created_at: ahora(),
          };
          await acceso.insertar("client_tasks", fila);
          creadas.push(fila);
        }
        for (const t of creadas) difundir(env, acceso.ownerId, { tipo: "tarea", tarea: t, por: firma(ctx.usuario, req) });
        return json(creadas, 201);
      }
      if (metodo === "POST") {
        const datos = (await cuerpo(req)) ?? {};
        let fila = {
          ...sinCamposDeServidor(datos, ["owner_id", "asignado_id"]),
          id: datos.id || uuid(), client_id: id, created_at: datos.created_at || ahora(),
        };
        if (!fechasValidas(fila)) return error("Fecha inválida: se espera AAAA-MM-DD");
        const antes = await acceso.leerUno("client_tasks", { id: fila.id });
        fila = await asignarTarea(env, ctx, req, {
          antes, fila,
          enlace: fila.calendar_id && fila.post_id ? enlacePublicacion(id, fila.calendar_id, fila.post_id) : `/cliente/${encodeURIComponent(id)}/tareas`,
        });
        await acceso.guardar("client_tasks", fila);
        const tarea = await acceso.leerUno("client_tasks", { id: fila.id });
        difundir(env, acceso.ownerId, { tipo: "tarea", tarea, por: firma(ctx.usuario, req) });
        await recordarResponsable(env, ctx, req, fila.assigned_to);
        return json(tarea, 201);
      }
    }

    if (sub === "banco") {
      if (metodo === "GET") {
        return json(await acceso.leer("content_bank", { client_id: id }, "created_at desc"));
      }
      if (metodo === "POST") {
        // Subir a un cliente que no es tuyo sería escribir en el bucket
        // de otro: se comprueba el cliente ANTES de tocar R2.
        if (!(await acceso.leerUno("clients", { id }))) return noEncontrado("Cliente");

        const form = await req.formData().catch(() => null);
        const archivo = form?.get("archivo");
        if (!archivo || typeof archivo === "string") return error("Falta el archivo");

        const ext = (archivo.name?.split(".").pop() || "bin").toLowerCase().slice(0, 8);
        const clave = `clientes/${id}/banco/${uuid()}.${ext}`;
        await env.MEDIA.put(clave, archivo.stream(), {
          httpMetadata: { contentType: archivo.type || "application/octet-stream" },
        });

        const fila = {
          id: uuid(), client_id: id, file_path: clave,
          file_name: String(archivo.name ?? "archivo").slice(0, 300),
          file_type: String(archivo.type ?? "").startsWith("video/") ? "video" : "image",
          description: "", size_bytes: archivo.size ?? 0, created_at: ahora(),
        };
        await acceso.insertar("content_bank", fila);
        difundir(env, acceso.ownerId, { tipo: "banco", archivo: fila, por: firma(ctx.usuario, req) });
        return json(fila, 201);
      }
    }
  }

  // ---- /api/calendarios ----
  if (seccion === "calendarios") {
    // UN mes, tal como está: lo relee la pantalla cuando le avisan de que cambió (`calendario:recargar`), en vez de
    // releer el espacio entero en cada pestaña.
    if (id && id !== "mes" && id !== "nuevo" && !sub && metodo === "GET") {
      const fila = await acceso.leerUno("calendars", { id });
      return fila ? json(salidaCalendario(fila)) : noEncontrado("Calendario");
    }

    // El cajón de un mes (calendario siempre activo): el que hay, o uno
    // vacío si todavía no existe. Se pide al ESCRIBIR, no al mirar.
    if (id === "mes" && !sub && metodo === "POST") {
      const { clientId, year, month } = (await cuerpo(req)) ?? {};
      try {
        const { fila, creado } = await obtenerOCrearMes(acceso, clientId, year, month);
        const guardado = salidaCalendario(fila);
        if (creado) difundir(env, acceso.ownerId, { tipo: "calendario", calendario: guardado, por: firma(ctx.usuario, req) });
        return json(guardado, creado ? 201 : 200);
      } catch (e) {
        if (e instanceof ErrorMes) return error(e.message, e.estado);
        throw e;
      }
    }

    // Llevar una publicación a otro mes, con su aprobación, su
    // conversación, la cola, sus tareas, su hilo y su historial.
    if (sub === "mover" && metodo === "POST") {
      const { postId, fecha } = (await cuerpo(req)) ?? {};
      try {
        const r = await moverDeMes(acceso, { calId: id, postId, fecha });
        const origen = salidaCalendario(r.origen);
        const destino = salidaCalendario(r.destino);
        // La cola sigue a la publicación: su hora nueva sale del mes nuevo.
        try { await resincronizarCalendario(env, acceso, r.destino, firma(ctx.usuario, req)); } catch (e) { await despues(ctx, avisarColaSinMover(env, ctx, acceso, r.destino, e)); }
        for (const cal of [origen, destino]) {
          difundir(
            env, acceso.ownerId,
            { tipo: "calendario", calendario: cal, por: firma(ctx.usuario, req) },
            { tipo: "calendario:recargar", id: cal.id, clientId: cal.client_id, por: firma(ctx.usuario, req) },
          );
        }
        return json({ origen, destino });
      } catch (e) {
        if (e instanceof ErrorMes) return error(e.message, e.estado);
        throw e;
      }
    }

    if (!sub && metodo === "PUT") {
      const datos = await cuerpo(req);
      if (!datos) return error("Cuerpo inválido");
      // El navegador no elige su propio testigo de compartición ni
      // reactiva un enlace por su cuenta: eso son rutas aparte.
      // Tampoco escribe la revisión del cliente: eso lo marca el enlace
      // público cuando el cliente pulsa «Enviar mi revisión».
      const limpio = sinCamposDeServidor(datos, [
        "owner_id", "revision_token", "share_token", "share_enabled", "share_expires_at",
        "revision_enviada", "revision_revisor", "updated_at",
      ]);
      const fila = aTexto(limpio, JSON_CALENDARIOS, ["allow_editing"]);
      fila.id = id && id !== "nuevo" ? id : (fila.id || uuid());
      fila.created_at ??= ahora();
      fila.updated_at = ahora();
      // La versión que se leyó (`updated_at`), si la pantalla la manda: sólo se escribe si nadie guardó después.
      // Sin ella (pantallas de antes, lo que guarda por su cuenta), como siempre: gana la última escritura.
      const version = req.headers.get("X-Calendario-Version");
      // Lo de antes, para el historial y los avisos (a quién se asignó qué).
      const previo = await acceso.leerUno("calendars", { id: fila.id });
      // Un mes por cliente (0023): crear uno que ya existe con otro id
      // devuelve el que hay, para que el navegador escriba en ése. Sin
      // esto el índice único respondería un 500 sin explicación.
      if (!previo && fila.client_id && Number.isInteger(Number(fila.year)) && Number.isInteger(Number(fila.month))) {
        const mismoMes = await acceso.leerUno("calendars", { client_id: String(fila.client_id), year: Number(fila.year), month: Number(fila.month) });
        if (mismoMes) {
          return json({ error: "Ese mes ya existe para este cliente.", calendario: salidaCalendario(mismoMes) }, 409);
        }
      }
      // Otra persona (o el Estudio, o Claude) guardó este mes después de que se leyera: no se pisa. Va lo que hay
      // ahora, y la pantalla junta lo suyo con lo de la otra persona por publicación (src/lib/fusionMes.js).
      const conflicto = (f) => json({ error: "Otra persona guardó este mes mientras tanto.", codigo: "version", calendario: salidaCalendario(f) }, 409);
      let escrito = false;
      if (previo && version) {
        if (previo.updated_at !== version) return conflicto(previo);
        const cambios = { ...fila };
        for (const c of ["id", "created_at", "client_id"]) delete cambios[c];
        // La condición va en el UPDATE: si alguien guardó entre la lectura de arriba y esta línea, no cambia ninguna fila.
        if (await acceso.actualizar("calendars", { id: fila.id, updated_at: version }, cambios)) escrito = true;
        else {
          const actual = await acceso.leerUno("calendars", { id: fila.id });
          if (actual) return conflicto(actual);
        }
      }
      if (!escrito) await acceso.guardar("calendars", fila);
      const crudo = await acceso.leerUno("calendars", { id: fila.id });
      const guardado = salidaCalendario(crudo);
      if (previo) {
        await despues(ctx, (async () => {
          const cliente = await acceso.leerUno("clients", { id: crudo.client_id });
          const diasAntes = salidaCalendario(previo).days;
          await alGuardarCalendario(env, acceso, {
            antes: diasAntes, despues: guardado.days, usuario: ctx.usuario ?? {},
            calId: fila.id, clientId: crudo.client_id, clienteNombre: cliente?.name ?? "",
          });
          // Lo que el equipo cambió de lo que escribió la IA le enseña al cerebro. No lanza: es un apunte.
          await registrarCorrecciones(acceso, {
            antes: diasAntes, despues: guardado.days, clientId: crudo.client_id, usuario: ctx.usuario ?? {},
          });
        })());
      }
      // Lo programado sigue al calendario: si una publicación cambió de
      // día u hora, o se quitó, la cola se entera aquí.
      try { await resincronizarCalendario(env, acceso, crudo, firma(ctx.usuario, req)); } catch (e) { await despues(ctx, avisarColaSinMover(env, ctx, acceso, crudo, e)); }
      // Un mes escrito entero puede no caber en un mensaje: por eso va
      // el aviso ligero de repuesto. Ver TOPE_EVENTO en lib/vivo.js.
      difundir(
        env, acceso.ownerId,
        { tipo: "calendario", calendario: guardado, por: firma(ctx.usuario, req) },
        { tipo: "calendario:recargar", id: fila.id, clientId: guardado.client_id, por: firma(ctx.usuario, req) },
      );
      return json(guardado);
    }

    // El hilo INTERNO de cada publicación: el equipo, con autor y hora.
    // El cliente no lo ve nunca. Las @menciones avisan a quien nombran.
    if (sub === "notas") {
      const cal = await acceso.leerUno("calendars", { id });
      if (!cal) return noEncontrado("Calendario");
      if (metodo === "GET") {
        const postId = new URL(req.url).searchParams.get("post");
        const filas = await acceso.leer("notas_equipo", postId ? { calendar_id: id, post_id: postId } : { calendar_id: id }, "created_at asc");
        return json(filas.map((n) => ({ ...n, menciones: JSON.parse(n.menciones || "[]") })));
      }
      if (metodo === "POST") {
        const { postId, texto } = (await cuerpo(req)) ?? {};
        const limpio = String(texto ?? "").trim().slice(0, 2000);
        if (!postId || !limpio) return error("Falta la publicación o el texto");
        const fila = {
          id: uuid(), calendar_id: id, post_id: String(postId).slice(0, 200),
          autor_id: ctx.usuario?.id ?? "", autor_nombre: ctx.usuario?.nombre ?? "", texto: limpio, menciones: "[]", created_at: ahora(),
        };
        let post = null;
        for (const d of JSON.parse(cal.days || "[]")) for (const p of d?.posts ?? []) if (p?.id === fila.post_id) post = p;
        const menciones = await avisarNota(env, acceso, { nota: fila, post, clientId: cal.client_id, usuario: ctx.usuario ?? {} });
        fila.menciones = JSON.stringify(menciones);
        await acceso.insertar("notas_equipo", fila);
        difundir(env, acceso.ownerId, { tipo: "nota", calId: id, postId: fila.post_id, por: firma(ctx.usuario, req) });
        return json({ ...fila, menciones }, 201);
      }
    }

    // Quién cambió qué en una publicación (lo escribe el PUT del calendario).
    if (sub === "historial" && metodo === "GET") {
      if (!(await acceso.leerUno("calendars", { id }))) return noEncontrado("Calendario");
      const postId = new URL(req.url).searchParams.get("post");
      if (!postId) return error("Falta la publicación");
      return json(await acceso.leer("historial", { calendar_id: id, post_id: postId }, "created_at desc", 50));
    }

    // Las tareas ligadas a una publicación («Diseñar esto para el jueves»).
    if (sub === "tareas" && metodo === "GET") {
      const postId = new URL(req.url).searchParams.get("post");
      if (!postId) return error("Falta la publicación");
      return json(await acceso.leer("client_tasks", { calendar_id: id, post_id: postId }, "created_at asc"));
    }

    // La conversación de cada publicación con el cliente. Lo del cliente
    // entra por el enlace público; lo de la agencia, por aquí.
    if (sub === "comentarios") {
      if (!(await acceso.leerUno("calendars", { id }))) return noEncontrado("Calendario");
      if (metodo === "GET") {
        return json(await acceso.leer("comentarios_aprobacion", { calendar_id: id }, "created_at asc"));
      }
      if (metodo === "POST") {
        const { postId, texto } = (await cuerpo(req)) ?? {};
        const limpio = String(texto ?? "").trim().slice(0, 2000);
        if (!postId || !limpio) return error("Falta la publicación o el texto");
        const fila = {
          id: uuid(), calendar_id: id, post_id: String(postId).slice(0, 200), autor: "agencia",
          nombre: ctx.usuario?.nombre ?? "La agencia", texto: limpio, created_at: ahora(),
        };
        await acceso.insertar("comentarios_aprobacion", fila);
        difundir(env, acceso.ownerId, { tipo: "comentario", calId: id, postId: fila.post_id, por: firma(ctx.usuario, req) });
        return json(fila, 201);
      }
    }

    if (!sub && metodo === "DELETE") {
      const prohibido = soloAdmin(ctx);
      if (prohibido) return prohibido;
      const n = await acceso.borrar("calendars", { id });
      if (!n) return noEncontrado("Calendario");
      difundir(env, acceso.ownerId, { tipo: "calendario:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }

    // share_calendar: el testigo lo genera el SERVIDOR, y se reutiliza si
    // ya había uno. Regenerarlo mataría los enlaces que el cliente ya tiene.
    if (sub === "enlace" && metodo === "POST") {
      const cal = await acceso.leerUno("calendars", { id });
      if (!cal) return noEncontrado("Calendario");
      const token = cal.share_token || testigo(24);
      await acceso.actualizar("calendars", { id }, {
        share_token: token, share_enabled: 1, share_expires_at: null,
      });
      difundir(env, acceso.ownerId, { tipo: "calendario:enlace", id, enabled: true, por: firma(ctx.usuario, req) });
      return json({ token });
    }

    if (sub === "enlace" && metodo === "PATCH") {
      const { enabled } = (await cuerpo(req)) ?? {};
      const n = await acceso.actualizar("calendars", { id }, { share_enabled: enabled ? 1 : 0 });
      if (!n) return noEncontrado("Calendario");
      difundir(env, acceso.ownerId, { tipo: "calendario:enlace", id, enabled: Boolean(enabled), por: firma(ctx.usuario, req) });
      return json({ enabled: Boolean(enabled) });
    }

    if (sub === "aprobaciones" && metodo === "GET") {
      const filas = await acceso.leer("approvals", { calendar_id: id }, "updated_at desc");
      return json(filas.map((a) => ({
        post_id: a.post_id, estado: a.estado, comentario: a.comentario,
        reviewer_name: a.reviewer_name, updated_at: a.updated_at,
        suggested_descripcion: a.suggested_descripcion,
        suggested_guion: a.suggested_guion,
        tipo: a.tipo ?? null, huella: a.huella ?? null,
      })));
    }

    // «El cliente vio la pieza: contarla como aprobada» (el aviso del panel). El cliente aprobó la publicación cuando
    // era una IDEA (la marca «idea» del sistema no se iba con la pieza: ver CLAUDE.md) y ya tiene su archivo. La agencia,
    // que sabe que la vio así, la cuenta como PIEZA aprobada: el tipo y la huella con la publicación de AHORA, y la fecha
    // de ahora (si no, todo archivo puesto después de su «sí» saldría como «cambiaste los archivos después de que el
    // cliente la aprobara»). NO programa nada: queda «por programar», como cualquier pieza aprobada.
    if (sub === "aprobaciones" && subId && metodo === "PATCH") {
      // En una constante: tests/despliegue/tiempo-real.test.js toma cada «tipo» con un texto literal de este archivo por
      // un evento de tiempo real, y la respuesta y la fila no lo son.
      const PIEZA = "pieza";
      const { tipo } = (await cuerpo(req)) ?? {};
      if (tipo !== PIEZA) return error("Sólo se puede contar como pieza aprobada.");
      const cal = await acceso.leerUno("calendars", { id });
      if (!cal) return noEncontrado("Calendario");
      const post = publicacionDelCalendario(cal, subId);
      if (!post) return noEncontrado("Publicación");
      const fila = await acceso.leerUno("approvals", { calendar_id: id, post_id: subId });
      const motivo = motivoParaNoContar(post, fila);
      if (motivo) return error(motivo, 409);
      const huella = huellaPieza(post);
      const t = ahora();
      const n = await acceso.actualizar("approvals", { calendar_id: id, post_id: subId }, { tipo: PIEZA, huella, updated_at: t });
      if (!n) return noEncontrado("Aprobación");
      difundir(env, acceso.ownerId, { tipo: "aprobacion", calId: id, postId: subId, estado: "aprobado", motivo: "pieza", por: firma(ctx.usuario, req) });
      // Quién lo decidió, en el historial de la publicación. Nunca tumba la respuesta.
      await despues(ctx, acceso.insertar("historial", {
        id: uuid(), calendar_id: id, post_id: subId, user_id: ctx.usuario?.id ?? "", nombre: ctx.usuario?.nombre ?? "",
        accion: "Contó como aprobada la pieza: el cliente la vio así.", created_at: t,
      }));
      return json({ tipo: PIEZA, huella, updated_at: t });
    }
  }

  // ---- recursos sueltos ----
  if (seccion === "memoria" && metodo === "DELETE") {
    const n = await acceso.borrar("client_memories", { id });
    if (!n) return noEncontrado("Memoria");
    difundir(env, acceso.ownerId, { tipo: "memoria", clientId: null, por: firma(ctx.usuario, req) });
    return sinContenido();
  }

  if (seccion === "tareas") {
    if (metodo === "DELETE") {
      const n = await acceso.borrar("client_tasks", { id });
      if (!n) return noEncontrado("Tarea");
      difundir(env, acceso.ownerId, { tipo: "tarea:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }
    if (metodo === "PUT" && id) {
      const datos = (await cuerpo(req)) ?? {};
      let campos = sinCamposDeServidor(datos, ["owner_id", "id", "created_at", "asignado_id"]);
      if (!fechasValidas(campos)) return error("Fecha inválida: se espera AAAA-MM-DD");
      const antes = await acceso.leerUno("client_tasks", { id });
      if (!antes) return noEncontrado("Tarea");
      campos = await asignarTarea(env, ctx, req, { antes, fila: { title: antes.title, ...campos }, enlace: `/cliente/${encodeURIComponent(antes.client_id)}/tareas` });
      const n = await acceso.actualizar("client_tasks", { id }, campos);
      if (!n) return noEncontrado("Tarea");
      const tarea = await acceso.leerUno("client_tasks", { id });
      difundir(env, acceso.ownerId, { tipo: "tarea", tarea, por: firma(ctx.usuario, req) });
      await recordarResponsable(env, ctx, req, campos.assigned_to);
      return json(tarea);
    }
    if (metodo === "POST" && sub === "reordenar") {
      const { ids = [] } = (await cuerpo(req)) ?? {};
      for (let i = 0; i < ids.length; i++) {
        await acceso.actualizar("client_tasks", { id: ids[i] }, { position: i });
      }
      difundir(env, acceso.ownerId, { tipo: "tarea:reorden", por: firma(ctx.usuario, req) });
      return json({ ok: true });
    }
    if (metodo === "POST" && (sub === "completar" || sub === "reabrir")) {
      const completada = sub === "completar";
      const n = await acceso.actualizar("client_tasks", { id }, {
        status: completada ? "completed" : "pending",
        completed_at: completada ? ahora() : null,
      });
      if (!n) return noEncontrado("Tarea");
      const tarea = await acceso.leerUno("client_tasks", { id });
      difundir(env, acceso.ownerId, { tipo: "tarea", tarea, por: firma(ctx.usuario, req) });
      // Una tarea de una publicación, terminada: quien la lleva se entera
      // para moverla a la etapa siguiente (no se mueve sola: el calendario
      // puede estar abierto y a medias en otra pantalla).
      if (completada && tarea.calendar_id && tarea.post_id) {
        await despues(ctx, (async () => {
          const cal = await acceso.leerUno("calendars", { id: tarea.calendar_id });
          let post = null;
          for (const d of JSON.parse(cal?.days || "[]")) for (const p of d?.posts ?? []) if (p?.id === tarea.post_id) post = p;
          if (!post?.responsableId) return;
          await avisar(env, acceso, {
            para: [post.responsableId], tipo: "tarea",
            texto: `${ctx.usuario?.nombre || "Alguien"} terminó «${tarea.title}». Si ya está, pásala a la etapa siguiente.`,
            enlace: enlacePublicacion(cal.client_id, tarea.calendar_id, tarea.post_id), por: { userId: ctx.usuario?.id, nombre: ctx.usuario?.nombre },
          });
        })());
      }
      return json(tarea);
    }
  }

  // Las respuestas del cliente de TODO el espacio: el tablero las aplica a
  // cada publicación (en `days` sólo se ponen al día al abrir el calendario).
  if (seccion === "aprobaciones" && metodo === "GET" && !id) {
    const filas = await acceso.leer("approvals", {}, "updated_at asc");
    return json(filas.map((a) => ({
      calendar_id: a.calendar_id, post_id: a.post_id, estado: a.estado, tipo: a.tipo ?? null, huella: a.huella ?? null, updated_at: a.updated_at,
    })));
  }

  if (seccion === "todas-tareas" && metodo === "GET") {
    await purgarTareas(env, ctx, req);
    const [clientTasks, quickTasks] = await Promise.all([
      acceso.leer("client_tasks", {}, "position asc, created_at asc"),
      acceso.leer("quick_tasks", {}, "position asc, created_at asc"),
    ]);
    return json({ clientTasks, quickTasks });
  }

  if (seccion === "plantillas-tarea") {
    if (metodo === "GET") return json(await acceso.leer("task_templates", {}, "created_at asc"));
    if (metodo === "POST") {
      const datos = (await cuerpo(req)) ?? {};
      const fila = {
        ...sinCamposDeServidor(datos, ["owner_id"]),
        id: datos.id || uuid(), created_at: datos.created_at || ahora(),
      };
      if (fila.is_mandatory !== undefined) fila.is_mandatory = fila.is_mandatory ? 1 : 0;
      await acceso.guardar("task_templates", fila);
      await recordarResponsable(env, ctx, req, fila.assigned_to);
      return json(await acceso.leerUno("task_templates", { id: fila.id }), 201);
    }
    if (metodo === "PUT" && id) {
      const datos = (await cuerpo(req)) ?? {};
      const campos = sinCamposDeServidor(datos, ["owner_id", "id", "created_at"]);
      if (campos.is_mandatory !== undefined) campos.is_mandatory = campos.is_mandatory ? 1 : 0;
      const n = await acceso.actualizar("task_templates", { id }, campos);
      if (!n) return noEncontrado("Plantilla");
      await recordarResponsable(env, ctx, req, campos.assigned_to);
      return json(await acceso.leerUno("task_templates", { id }));
    }
    if (metodo === "DELETE") {
      const n = await acceso.borrar("task_templates", { id });
      return n ? sinContenido() : noEncontrado("Plantilla");
    }
  }

  // ---- /api/tareas-rapidas ----
  if (seccion === "tareas-rapidas") {
    if (metodo === "GET") {
      await purgarTareas(env, ctx, req);
      return json(await acceso.leer("quick_tasks", {}, "position asc, created_at asc"));
    }
    // Antes que el DELETE por id: si no, «terminadas» se tomaría por el
    // id de una tarea y contestaría 404.
    if (metodo === "DELETE" && id === "terminadas" && !sub) {
      const borrables = terminadasBorrables(await acceso.leer("quick_tasks", { status: "completed" }));
      for (const t of borrables) {
        await acceso.borrar("quick_tasks", { id: t.id });
        difundir(env, acceso.ownerId, { tipo: "tarea-rapida:fuera", id: t.id, por: firma(ctx.usuario, req) });
      }
      return json({ borradas: borrables.length });
    }
    if (metodo === "POST" && !id) {
      const datos = (await cuerpo(req)) ?? {};
      let fila = {
        id: uuid(), title: datos.title || "", status: "pending",
        assigned_to: datos.assigned_to || "", description: datos.description || "",
        position: datos.position ?? 0, created_at: ahora(),
        due_date: datos.due_date || null, today_date: datos.today_date || null,
      };
      if (!fechasValidas(fila)) return error("Fecha inválida: se espera AAAA-MM-DD");
      fila = await asignarTarea(env, ctx, req, { antes: null, fila, enlace: "/tareas" });
      await acceso.insertar("quick_tasks", fila);
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida", tarea: fila, por: firma(ctx.usuario, req) });
      await recordarResponsable(env, ctx, req, fila.assigned_to);
      return json(fila, 201);
    }
    if (metodo === "PUT" && id) {
      const datos = (await cuerpo(req)) ?? {};
      let campos = sinCamposDeServidor(datos, ["owner_id", "id", "created_at", "asignado_id"]);
      if (!fechasValidas(campos)) return error("Fecha inválida: se espera AAAA-MM-DD");
      const antes = await acceso.leerUno("quick_tasks", { id });
      if (!antes) return noEncontrado("Tarea rápida");
      campos = await asignarTarea(env, ctx, req, { antes, fila: { title: antes.title, ...campos }, enlace: "/tareas" });
      const n = await acceso.actualizar("quick_tasks", { id }, campos);
      if (!n) return noEncontrado("Tarea rápida");
      const tarea = await acceso.leerUno("quick_tasks", { id });
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida", tarea, por: firma(ctx.usuario, req) });
      await recordarResponsable(env, ctx, req, campos.assigned_to);
      return json(tarea);
    }
    if (metodo === "DELETE" && id) {
      const n = await acceso.borrar("quick_tasks", { id });
      if (!n) return noEncontrado("Tarea rápida");
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }
    if (metodo === "POST" && id === "reordenar" && !sub) {
      const { ids = [] } = (await cuerpo(req)) ?? {};
      for (let i = 0; i < ids.length; i++) {
        await acceso.actualizar("quick_tasks", { id: ids[i] }, { position: i });
      }
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida:reorden", por: firma(ctx.usuario, req) });
      return json({ ok: true });
    }
    if (metodo === "POST" && sub === "completar") {
      const n = await acceso.actualizar("quick_tasks", { id }, { status: "completed", completed_at: ahora() });
      if (!n) return noEncontrado("Tarea rápida");
      const tarea = await acceso.leerUno("quick_tasks", { id });
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida", tarea, por: firma(ctx.usuario, req) });
      return json(tarea);
    }
    if (metodo === "POST" && sub === "reabrir") {
      const n = await acceso.actualizar("quick_tasks", { id }, { status: "pending", completed_at: null });
      if (!n) return noEncontrado("Tarea rápida");
      const tarea = await acceso.leerUno("quick_tasks", { id });
      difundir(env, acceso.ownerId, { tipo: "tarea-rapida", tarea, por: firma(ctx.usuario, req) });
      return json(tarea);
    }
  }

  // ---- /api/plantillas-imagen ----
  if (seccion === "plantillas-imagen") {
    if (metodo === "GET" && id) {
      return json(await acceso.leer("image_templates", { client_id: id }, "created_at asc"));
    }
    if (metodo === "POST") {
      const datos = (await cuerpo(req)) ?? {};
      if (!datos.client_id || !datos.name) return error("Falta cliente o nombre");
      const fila = {
        id: uuid(), client_id: datos.client_id, name: datos.name,
        prompt: datos.prompt || "", format: datos.format || "square",
        created_at: ahora(),
      };
      await acceso.insertar("image_templates", fila);
      difundir(env, acceso.ownerId, { tipo: "plantilla-imagen", plantilla: fila, por: firma(ctx.usuario, req) });
      return json(fila, 201);
    }
    if (metodo === "PUT" && id) {
      const datos = (await cuerpo(req)) ?? {};
      const campos = sinCamposDeServidor(datos, ["owner_id", "id", "created_at"]);
      const n = await acceso.actualizar("image_templates", { id }, campos);
      if (!n) return noEncontrado("Plantilla");
      const plantilla = await acceso.leerUno("image_templates", { id });
      return json(plantilla);
    }
    if (metodo === "DELETE" && id) {
      const n = await acceso.borrar("image_templates", { id });
      if (!n) return noEncontrado("Plantilla");
      difundir(env, acceso.ownerId, { tipo: "plantilla-imagen:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }
  }

  // ---- /api/referencias-imagen ----
  if (seccion === "referencias-imagen") {
    if (metodo === "GET" && id) {
      return json(await acceso.leer("image_references", { client_id: id }, "created_at desc"));
    }
    if (metodo === "POST") {
      if (!(await acceso.leerUno("clients", { id }))) return noEncontrado("Cliente");
      const form = await req.formData().catch(() => null);
      const archivo = form?.get("archivo");
      if (!archivo || typeof archivo === "string") return error("Falta el archivo");
      const ext = (archivo.name?.split(".").pop() || "jpg").toLowerCase().slice(0, 8);
      const clave = `clientes/${id}/referencias/${uuid()}.${ext}`;
      await env.MEDIA.put(clave, archivo.stream(), {
        httpMetadata: { contentType: archivo.type || "image/jpeg" },
      });
      const fila = {
        id: uuid(), client_id: id, file_path: clave,
        source: "upload", created_at: ahora(),
      };
      await acceso.insertar("image_references", fila);
      difundir(env, acceso.ownerId, { tipo: "referencia-imagen", referencia: fila, por: firma(ctx.usuario, req) });
      return json(fila, 201);
    }
    if (metodo === "DELETE" && id) {
      const item = await acceso.leerUno("image_references", { id });
      if (!item) return noEncontrado("Referencia");
      await env.MEDIA.delete(item.file_path);
      await acceso.borrar("image_references", { id });
      difundir(env, acceso.ownerId, { tipo: "referencia-imagen:fuera", id, por: firma(ctx.usuario, req) });
      return sinContenido();
    }
  }

  // ---- /api/feedback-imagen ----
  if (seccion === "feedback-imagen" && metodo === "POST") {
    const datos = (await cuerpo(req)) ?? {};
    const { clientId, clave, liked } = datos;
    if (!clientId || !clave) return error("Falta cliente o clave");
    // La clave llega del navegador: sin esto, un «no me gusta» borraba
    // cualquier objeto de R2, fuera de quien fuera.
    if (!(await acceso.leerUno("clients", { id: clientId }))) return noEncontrado("Cliente");
    if (!String(clave).startsWith(`clientes/${clientId}/generadas/`) || String(clave).includes("..")) {
      return error("La imagen no es de este cliente", 403);
    }

    if (liked) {
      const fila = {
        id: uuid(), client_id: clientId, file_path: clave,
        source: "liked", created_at: ahora(),
      };
      await acceso.insertar("image_references", fila);
      difundir(env, acceso.ownerId, { tipo: "referencia-imagen", referencia: fila, por: firma(ctx.usuario, req) });
      return json(fila, 201);
    }

    await env.MEDIA.delete(clave);
    // `/api/generar-imagen` la apuntó en la galería del Estudio: sin esto quedaba una ficha sin archivo, que se veía
    // rota («Ampliar con IA» descarta así la imagen intermedia).
    await olvidarClave(acceso, clientId, clave).catch((e) => console.warn("feedback-imagen: la ficha de la galería se quedó", e?.message));
    return json({ ok: true });
  }

  if (seccion === "banco" && metodo === "DELETE") {
    const item = await acceso.leerUno("content_bank", { id });
    if (!item) return noEncontrado("Archivo");
    await env.MEDIA.delete(item.file_path);
    await acceso.borrar("content_bank", { id });
    difundir(env, acceso.ownerId, { tipo: "banco:fuera", id, clientId: item.client_id, por: firma(ctx.usuario, req) });
    return sinContenido();
  }

  return noEncontrado("Ruta");
}
