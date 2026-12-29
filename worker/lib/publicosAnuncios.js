// ============================================================
// LOS PÚBLICOS Y LOS FORMULARIOS DE META de un cliente: leerlos, crearlos y guardar su tamaño
//
// Lo usan la pantalla (worker/rutas/anuncios.js) y Claude (worker/lib/herramientasPublicos.js): la misma puerta.
//
//   · LEER los públicos de la cuenta con su tamaño, y guardarlo en `anuncios_clientes.publicos` (0105): el plan de
//     campañas decide con eso. Si Meta dice que no, se guarda POR QUÉ (el permiso o las condiciones que faltan).
//   · CREAR un público: interactuaron, escribieron, visitaron la web, producto, carrito, pago, compradores, similares y
//     la lista de clientes. No gasta. La lista pide `confirmado: true` (son datos de personas) y sale cifrada: aquí no
//     se guarda ni se apunta ningún contacto.
//   · CREAR un formulario en la página del cliente: Meta no deja cambiarlo después, así que también se confirma.
//
// Uno de «interactuaron» son DOS públicos en la cuenta (la página y el Instagram): Meta pide una fuente por público.
//
// SIN PROBAR contra Meta real: ninguna de estas escrituras se ha lanzado en una cuenta de verdad.
// ============================================================

import { graph, ErrorMeta, descifrarMeta, mensajeMeta } from "./meta.js";
import { ErrorAnuncios, apuntar, mensajeAnuncios, publicosDeLaCuenta, crearSimilar, pixelesDeLaCuenta, esCampoQueNoExiste } from "./anuncios.js";
import { ahora, uuid } from "./ids.js";
import {
  tipoDePublico, nombreDelPublico, diasDelPublico, reglaDelPublico, limpiarPublicosGuardados, sonFilasCifradas, MAX_CONTACTOS, MIN_ORIGEN_SIMILAR, tamanoDicho,
} from "../../src/lib/publicosMeta.js";
import {
  cuerpoFormulario, limpiarFormulario, validarFormulario, resumenDeFormulario, permisosDeFormularioQueFaltan, PERMISOS_FORMULARIOS, ENLACE_CONDICIONES,
} from "../../src/lib/formulariosMeta.js";

/** Cada cuánto se vuelven a leer los tamaños al abrir el plan. */
export const HORAS_PUBLICOS = 24;

// ------------------------------------------------------------
// El tamaño, guardado
// ------------------------------------------------------------

/** Lo último leído de los públicos del cliente (limpio). */
export async function publicosGuardados(acceso, clientId) {
  const f = await acceso.leerColumnas("anuncios_clientes", ["publicos"], { client_id: clientId }, "created_at asc", 1).catch(() => []);
  return limpiarPublicosGuardados(f[0]?.publicos);
}

/** Guarda lo leído: SÓLO su columna (la fila tiene muchos dueños). Que falle no rompe la lectura. */
async function guardarPublicos(acceso, clientId, datos) {
  const t = ahora();
  const publicos = JSON.stringify(limpiarPublicosGuardados(datos));
  try {
    const previa = (await acceso.leerColumnas("anuncios_clientes", ["id"], { client_id: clientId }, "created_at asc", 1))[0];
    if (previa) await acceso.actualizar("anuncios_clientes", { id: previa.id }, { publicos, updated_at: t });
    else await acceso.insertar("anuncios_clientes", { id: uuid(), client_id: clientId, publicos, created_at: t, updated_at: t });
  } catch (e) { console.error("públicos de la cuenta:", e); }
}

/** Los públicos de la cuenta con su tamaño, y se guardan para el plan. */
export async function leerPublicos(env, token, acceso, { cliente, cuenta }) {
  const publicos = await publicosDeLaCuenta(env, token, cuenta);
  await guardarPublicos(acceso, cliente.id, { leidoAt: ahora(), publicos, fallo: "" });
  return publicos;
}

/**
 * Los tamaños para el plan: los guardados si tienen menos de `HORAS_PUBLICOS`; si no, se leen de Meta (una petición).
 * `conToken` devuelve el token o lanza con lo que falta. Nunca lanza: sin poder leer, vuelve lo guardado con `fallo`.
 */
export async function publicosAlDia(env, acceso, { cliente, cuenta }, conToken) {
  const g = await publicosGuardados(acceso, cliente.id);
  const viejo = !g.leidoAt || Date.now() - Date.parse(g.leidoAt) > HORAS_PUBLICOS * 3600_000;
  if (!cuenta?.externo_id || !viejo) return g;
  try {
    const publicos = await leerPublicos(env, await conToken(), acceso, { cliente, cuenta });
    return limpiarPublicosGuardados({ leidoAt: ahora(), publicos, fallo: "" });
  } catch (e) {
    const fallo = mensajeAnuncios(e);
    if (fallo !== g.fallo) await guardarPublicos(acceso, cliente.id, { ...g, fallo });
    return { ...g, fallo };
  }
}

// ------------------------------------------------------------
// Crear un público
// ------------------------------------------------------------

/** Lo que Meta contesta al crear un público, dicho con el arreglo exacto. */
function errorDePublico(e, cuenta) {
  if (!(e instanceof ErrorMeta)) return e;
  const numero = String(cuenta.externo_id ?? "").replace(/^act_/, "");
  if (e.subcodigo === 1870090 || /custom audience terms|terms of service/i.test(`${e.message} ${e.detalle}`)) {
    return new ErrorAnuncios(`Falta aceptar las condiciones de públicos personalizados de Meta en esta cuenta publicitaria. Se aceptan una sola vez, por alguien con acceso a la cuenta, en https://business.facebook.com/ads/manage/customaudiences/tos/?act=${numero}. Después, vuelve a intentarlo.`, 409);
  }
  if (e.subcodigo === 1870050) return new ErrorAnuncios("Meta sólo deja subir listas de clientes desde una cuenta publicitaria que esté dentro de un portafolio comercial (Business Manager). Añádela al portafolio y vuelve a intentarlo.", 409);
  return e;
}

const crearEnMeta = async (env, token, cuenta, params) => {
  let r;
  try { r = await graph(env, token, `/${cuenta.externo_id}/customaudiences`, { metodo: "POST", params }); } catch (e) { throw errorDePublico(e, cuenta); }
  if (!r?.id) throw new ErrorAnuncios("Meta no devolvió el público.", 502);
  return String(r.id);
};

const cuentasDelCliente = async (acceso, clientId) => {
  const filas = await acceso.leer("cuentas_sociales", { client_id: clientId });
  return {
    pagina: filas.find((c) => c.red === "facebook" && c.externo_id) ?? null,
    // Un Instagram por PostPeer (sin token de Meta) no es una fuente de públicos.
    instagram: filas.find((c) => c.red === "instagram" && c.externo_id && !String(c.datos ?? "").includes('"via":"postpeer"')) ?? null,
  };
};

/**
 * Crea un público → { creados: [{ id, nombre }], aviso }. `datos`: { tipo, dias?, pixelId?, soloEnlace?, origenId?,
 * pais?, porcentaje?, filas? (contactos YA cifrados), confirmado? }. No gasta. Lo que ya existe con el mismo nombre no
 * se repite. SIN PROBAR contra Meta real.
 */
export async function crearPublico(env, token, acceso, { cliente, cuenta, datos = {}, usuario = null }) {
  const t = tipoDePublico(datos.tipo);
  if (!t) throw new ErrorAnuncios("Ese tipo de público no existe.", 400);
  if (!t.crear) throw new ErrorAnuncios(`«${t.nombre}» no se crea: se escoge en el conjunto de la campaña. ${t.que}`, 400);

  const existentes = await publicosDeLaCuenta(env, token, cuenta);
  const creados = [];
  const yaEstaban = [];
  let aviso = "";

  if (t.id === "similares") {
    const origen = existentes.find((p) => p.id === String(datos.origenId ?? ""));
    if (!origen) throw new ErrorAnuncios("Escoge el público de origen (uno de la cuenta).", 400);
    if (origen.similar) throw new ErrorAnuncios("Un público similar no puede salir de otro similar: escoge uno de clientes, de compradores o de quien interactuó.", 400);
    if (origen.max !== null && origen.max < MIN_ORIGEN_SIMILAR) throw new ErrorAnuncios(`«${origen.nombre}» tiene muy pocas personas: Meta pide al menos ${MIN_ORIGEN_SIMILAR} para sacar uno similar.`, 400);
    if (origen.estado === "chico") aviso = "El público de origen es pequeño: el similar sirve, pero se parece menos a tus clientes. Mejor con más de 1.000 personas.";
    const p = await crearSimilar(env, token, cuenta, { origenId: origen.id, pais: datos.pais || "PA", porcentaje: datos.porcentaje ?? 1, publicos: existentes });
    creados.push({ id: p.id, nombre: p.nombre });
  } else if (t.id === "lista") {
    const filas = Array.isArray(datos.filas) ? datos.filas : [];
    if (!sonFilasCifradas(filas)) throw new ErrorAnuncios("Falta la lista: correos o teléfonos, ya cifrados.", 400);
    if (filas.length > MAX_CONTACTOS) throw new ErrorAnuncios(`Son ${filas.length} contactos: sube hasta ${MAX_CONTACTOS} cada vez.`, 400);
    const nombre = nombreDelPublico("lista");
    const ya = existentes.find((p) => p.nombre === nombre && !p.similar);
    if (datos.confirmado !== true) {
      throw new ErrorAnuncios("Subir la lista de clientes manda datos de personas a Meta (cifrados): confírmalo.", 409, {
        confirmar: { resumen: `Se ${ya ? "añaden" : "suben"} ${filas.length} contactos de ${cliente.name} a Meta, cifrados, en el público «${nombre}» de la cuenta ${cuenta.nombre || cuenta.externo_id}. Aquí no se guarda ninguno. Sólo sube personas que te dieron su contacto como clientes.` },
      });
    }
    const id = ya?.id ?? await crearEnMeta(env, token, cuenta, {
      name: nombre, subtype: "CUSTOM", customer_file_source: "USER_PROVIDED_ONLY", description: "Lista de clientes subida desde el calendario",
    });
    try {
      await graph(env, token, `/${id}/users`, { metodo: "POST", params: { payload: JSON.stringify({ schema: ["EMAIL_SHA256", "PHONE_SHA256"], data: filas }) } });
    } catch (e) {
      // Un público vacío que acabamos de crear no se deja suelto en la cuenta.
      if (!ya) await graph(env, token, `/${id}`, { metodo: "DELETE" }).catch(() => {});
      throw errorDePublico(e, cuenta);
    }
    creados.push({ id, nombre });
    aviso = `${ya ? "Se añadieron" : "Se subieron"} ${filas.length} contactos. Meta tarda hasta un día en reconocerlos y no dice cuáles encontró.`;
  } else {
    const dias = diasDelPublico(t.id, datos.dias);
    const partes = [];
    if (t.fuente === "redes") {
      const { pagina, instagram } = await cuentasDelCliente(acceso, cliente.id);
      if (!pagina && !instagram) throw new ErrorAnuncios("Este cliente no tiene página de Facebook ni Instagram asignados: de ahí sale este público. Asígnalos en Ajustes → Integraciones.", 409);
      if (pagina) partes.push({ detalle: "Facebook", regla: reglaDelPublico(t.id, { paginaId: pagina.externo_id, dias }) });
      if (instagram) partes.push({ detalle: "Instagram", regla: reglaDelPublico(t.id, { instagramId: instagram.externo_id, dias }) });
    } else {
      const pixeles = await pixelesDeLaCuenta(env, token, cuenta);
      const pixel = datos.pixelId ? pixeles.find((p) => p.id === String(datos.pixelId)) : pixeles.length === 1 ? pixeles[0] : null;
      if (!pixeles.length) throw new ErrorAnuncios("La cuenta publicitaria no tiene píxel: sin él, Meta no sabe quién entró a la web ni quién compró. Se crea en el Administrador de eventos y se pone en la web.", 409);
      if (!pixel) throw new ErrorAnuncios(`Escoge el píxel: ${pixeles.map((p) => `«${p.nombre}» (${p.id})`).join(", ")}.`, 400, { pixeles });
      partes.push({ detalle: datos.soloEnlace ? `páginas con «${String(datos.soloEnlace).slice(0, 40)}»` : "", regla: reglaDelPublico(t.id, { pixelId: pixel.id, dias, soloEnlace: datos.soloEnlace }) });
    }
    let fallo = null;
    for (const p of partes) {
      const nombre = nombreDelPublico(t.id, { dias, detalle: p.detalle });
      const ya = existentes.find((x) => x.nombre === nombre);
      if (ya) { yaEstaban.push({ id: ya.id, nombre }); continue; }
      try {
        creados.push({ id: await crearEnMeta(env, token, cuenta, { name: nombre, description: t.que.slice(0, 100), rule: JSON.stringify(p.regla), prefill: 1 }), nombre });
      } catch (e) { fallo ??= { e, nombre }; }
    }
    if (fallo && !creados.length && !yaEstaban.length) throw fallo.e;
    aviso = [fallo ? `«${fallo.nombre}» no se pudo crear: ${mensajeAnuncios(fallo.e)}` : "", t.noIncluye ? `No incluye: ${t.noIncluye}` : ""].filter(Boolean).join(" ");
  }

  for (const c of creados) await apuntar(acceso, { clientId: cliente.id, campanaId: "", accion: "publico", usuario, detalle: { nombre: c.nombre } });
  if (creados.length) {
    const nuevos = creados.filter((c) => !existentes.some((x) => x.id === c.id)).map((c) => ({ ...c, tipo: "", similar: t.id === "similares", tamano: null, max: null, estado: "llenando" }));
    await guardarPublicos(acceso, cliente.id, { leidoAt: ahora(), publicos: [...existentes, ...nuevos], fallo: "" });
  }
  return { creados, yaEstaban, aviso };
}

/** «Se creó «Interactuaron · 90 días · Facebook»…» — lo que se le dice a la persona. Pura. */
export function avisoDePublico({ creados = [], yaEstaban = [], aviso = "" }) {
  const nombres = (l) => l.map((c) => `«${c.nombre}»`).join(" y ");
  return [
    creados.length ? `${creados.length === 1 ? "Listo" : "Listos"}: ${nombres(creados)}. Meta tarda unas horas en llenarlo; no gasta nada.` : "",
    yaEstaban.length ? `Ya ${yaEstaban.length === 1 ? "existía" : "existían"} ${nombres(yaEstaban)}.` : "", aviso,
  ].filter(Boolean).join(" ");
}

/** Los públicos dichos en líneas para Claude. Pura. */
export const lineasDePublicos = (publicos = []) => publicos.map((p) => `· ${p.nombre}${p.similar ? " (similar)" : ""} — ${tamanoDicho(p)} [público ${p.id}]`);

// ------------------------------------------------------------
// Los formularios de Meta y el local de la página
// ------------------------------------------------------------

/** La página del cliente con su token (el de la página: los formularios lo piden). */
async function paginaConToken(env, acceso, clientId) {
  const { pagina } = await cuentasDelCliente(acceso, clientId);
  if (!pagina) throw new ErrorAnuncios("Este cliente no tiene página de Facebook asignada: el formulario es de la página. Asígnala en Ajustes → Integraciones.", 409);
  if (!pagina.token_cifrado) throw new ErrorAnuncios("La página de este cliente no tiene el permiso de Meta guardado: vuelve a conectar Meta en Ajustes → Integraciones.", 409);
  return { pagina, token: await descifrarMeta(env, pagina.token_cifrado) };
}

/** Lo que Meta contesta con los formularios, con el permiso exacto que falta. */
function errorDeFormulario(e, permisos, administrador = "") {
  if (!(e instanceof ErrorMeta)) return e;
  const dicho = `${e.message} ${e.detalle} ${e.titulo}`;
  if (/terms|condiciones|TOS/i.test(dicho) && /lead/i.test(dicho)) {
    return new ErrorAnuncios(`Falta aceptar las condiciones de anuncios de clientes potenciales de Meta con la página de este cliente. Las acepta una vez quien administra la página, en ${ENLACE_CONDICIONES}.`, 409);
  }
  if (e.codigo === 10 || (e.codigo >= 200 && e.codigo < 300)) {
    const faltan = permisosDeFormularioQueFaltan(permisos);
    return new ErrorAnuncios(
      `Meta no dejó usar los formularios de la página. ${faltan.length ? `Falta el permiso ${faltan.map((p) => `\`${p}\``).join(" y ")}` : `Hace falta ${PERMISOS_FORMULARIOS.map((p) => `\`${p}\``).join(", ")}, y que quien conectó Meta pueda anunciar con esa página`}. Se concede en Anuncios → Cuentas y campañas → «Conceder permiso de formularios»${administrador} (Meta revisa la app antes de dar \`pages_manage_ads\`). Mientras tanto, crea el formulario en Meta (página → Formularios) y pega aquí su número. Meta dijo: ${e.detalle || e.message}`,
      409, { faltan },
    );
  }
  return new ErrorAnuncios(mensajeMeta(e), e.transitorio ? 503 : 502);
}

/** Los formularios activos de la página → [{ id, nombre }]. */
export async function formulariosDelCliente(env, acceso, { cliente, permisos = null }) {
  const { pagina, token } = await paginaConToken(env, acceso, cliente.id);
  try {
    const r = await graph(env, token, `/${pagina.externo_id}/leadgen_forms`, { params: { fields: "id,name,status", limit: 50 } });
    return (r?.data ?? []).filter((f) => !f.status || f.status === "ACTIVE").map((f) => ({ id: String(f.id), nombre: f.name ?? "" }));
  } catch (e) { throw errorDeFormulario(e, permisos); }
}

/** Crea un formulario en la página del cliente (con `confirmado: true`: después no se puede cambiar). No gasta. */
export async function crearFormulario(env, acceso, { cliente, formulario, permisos = null, usuario = null, confirmado = false }) {
  const f = limpiarFormulario(formulario);
  const errores = validarFormulario(f);
  if (errores.length) throw new ErrorAnuncios(errores[0].mensaje, 400, { errores });
  if (confirmado !== true) throw new ErrorAnuncios("Meta no deja cambiar un formulario después de crearlo: revísalo y confírmalo.", 409, { confirmar: { resumen: resumenDeFormulario(f) } });
  const { pagina, token } = await paginaConToken(env, acceso, cliente.id);
  let r;
  try { r = await graph(env, token, `/${pagina.externo_id}/leadgen_forms`, { metodo: "POST", params: cuerpoFormulario(f) }); } catch (e) { throw errorDeFormulario(e, permisos); }
  if (!r?.id) throw new ErrorAnuncios("Meta no devolvió el formulario.", 502);
  await apuntar(acceso, { clientId: cliente.id, campanaId: "", accion: "formulario", usuario, detalle: { nombre: f.nombre } });
  return { id: String(r.id), nombre: f.nombre };
}

/** La dirección del local como la tiene la página de Facebook → { nombre, direccion, lat, lng } o null. */
export async function localDeLaPagina(env, token, acceso, clientId) {
  const { pagina } = await cuentasDelCliente(acceso, clientId);
  if (!pagina) return null;
  try {
    const r = await graph(env, token, `/${pagina.externo_id}`, { params: { fields: "name,location" } });
    const l = r?.location;
    if (!Number.isFinite(Number(l?.latitude)) || !Number.isFinite(Number(l?.longitude)) || l?.latitude == null) return null;
    return { nombre: r.name ?? "", direccion: [l.street, l.city].filter(Boolean).join(", "), lat: Number(l.latitude), lng: Number(l.longitude) };
  } catch (e) { if (esCampoQueNoExiste(e) || e instanceof ErrorMeta) return null; throw e; }
}
