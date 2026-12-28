// ============================================================
// «¿A QUIÉN NO LE ESTÁS HABLANDO?» en el Worker: el cuadro persona × mensaje de los anuncios de un cliente
// (lo puro, en src/lib/cuadroPersonas.js)
//
//   GET  /api/anuncios/clientes/:c/cuadro[?todos=1]   El cuadro: SÓLO D1 (ni una llamada a Meta ni a la IA). Lee el
//        estudio APROBADO (las personas y los mensajes), lo que está en pauta, lo asignado a mano, la encuesta «Tu
//        opinión», la nota «Lenguaje del cliente» y los ángulos de los huecos del plan de campañas.
//   PUT  /api/anuncios/clientes/:c/cuadro { asignados: { "<id del anuncio>": { persona, mensaje, ia? } | null } }
//        Asignar a mano (o aceptar lo que propuso la IA: `ia: true`). → el cuadro de después.
//   POST /api/anuncios/clientes/:c/cuadro/proponer    La IA propone a quién le habla cada anuncio SIN asignar. NO guarda
//        nada: la pantalla lo enseña marcado «propuesto» y una persona lo acepta (con el PUT) o lo cambia.
//
// LO QUE SE ESCRIBE: `anuncios_clientes.cuadro` (0104), con `actualizar` y SÓLO esa columna: la fila tiene muchos
// dueños (el informe, los números, las ventas, la revisión 3Q, el kit, la voz, lo que está en pauta) y un `guardar` de
// la fila entera pisaría lo de los demás. Con su valor de antes como condición: si otra persona asignó en medio, se
// relee y se repite una vez (cada una cambia anuncios distintos; no se pierde lo de ninguna).
//
// La despacha worker/rutas/anuncios.js ANTES de exigir la cuenta publicitaria: el cuadro se arma con lo que ya hay en
// D1. El sólo lectura se corta en worker/index.js (todo lo que no es GET) y el cliente de otro espacio, o el que no
// lleva un colaborador, da 404 por la capa de acceso, como en las rutas vecinas.
//
// Nada de esto se ha probado contra la IA real: los tests (tests/migracion/cuadroPersonas.test.js) usan una de mentira.
// ============================================================

import { json, error, cuerpo, noEncontrado } from "./respuesta.js";
import { difundir, firma } from "./vivo.js";
import { ahora, uuid } from "./ids.js";
import { hoyDe } from "./configIA.js";
import { llamarIA, ErrorIA } from "./cerebro/ia.js";
import { leerMercado } from "./mercado.js";
import { angulosDeLosPlanes } from "./enPauta.js";
import { RUTA_LENGUAJE } from "../../src/lib/lenguajeCliente.js";
import {
  armarCuadro, asignarEnCuadro, personasDelEstudio, mensajesDelEstudio, pedidoDeCuadro, leerPropuestaDeCuadro,
  MAX_ANUNCIOS_PROPUESTA,
} from "../../src/lib/cuadroPersonas.js";

/** El nombre con que se pide a la IA (declarado en FUNCIONES_IA de configIA.js). */
export const FUNCION_CUADRO = "cuadro de personas";

/** Todo lo que el cuadro lee de D1, de una vez (siete lecturas; ninguna sale a Internet). */
async function ingredientes(acceso, cliente) {
  const [mercado, filas, voz, nota, angulosDePlan, hoy] = await Promise.all([
    leerMercado(acceso, cliente.id),
    acceso.leerColumnas("anuncios_clientes", ["id", "en_pauta", "cuadro"], { client_id: cliente.id }, "created_at asc", 1),
    acceso.leer("voz_cliente", { client_id: cliente.id }, "created_at desc", 200),
    acceso.leerUno("cerebro_notas", { client_id: cliente.id, ruta: RUTA_LENGUAJE }).catch(() => null),
    angulosDeLosPlanes(acceso, cliente.id).catch(() => new Map()),
    hoyDe(acceso),
  ]);
  const fila = filas[0] ?? null;
  return {
    // `mercado.estudio` es el APROBADO (el borrador va en otra columna y aquí no se mira).
    estudio: mercado.estudio, catalogo: mercado.catalogo, fila, voz,
    // La nota interna no sale de la agencia: sus frases irían a parar al pedido del lote.
    lenguaje: nota?.texto && !nota.interna ? nota.texto : "",
    angulosDePlan, hoy,
  };
}

const cuadroCon = (x, { todos = false } = {}) => armarCuadro({
  estudio: x.estudio, catalogo: x.catalogo, enPauta: x.fila?.en_pauta ?? null, asignados: x.fila?.cuadro ?? null, voz: x.voz, lenguaje: x.lenguaje,
  mes: x.hoy.slice(0, 7), hoy: x.hoy, angulosDePlan: x.angulosDePlan, todos,
});

/** El cuadro de un cliente (sólo D1). */
export async function cuadroDelCliente(acceso, cliente, opciones = {}) {
  return cuadroCon(await ingredientes(acceso, cliente), opciones);
}

/**
 * Asigna a mano (o quita) a quién le habla cada anuncio. Sólo personas y mensajes del estudio APROBADO de ahora.
 * Escribe SÓLO la columna `cuadro`, con su valor de antes como condición. → { cambiados, rechazados }.
 */
export async function asignarAnuncios(acceso, cliente, cambios, usuario) {
  const { estudio, catalogo } = await leerMercado(acceso, cliente.id);
  const personas = personasDelEstudio(estudio);
  const mensajes = mensajesDelEstudio(estudio, catalogo);
  const por = usuario?.nombre || usuario?.email || "";
  for (let intento = 0; intento < 2; intento++) {
    const t = ahora();
    const previa = (await acceso.leerColumnas("anuncios_clientes", ["id", "cuadro"], { client_id: cliente.id }, "created_at asc", 1))[0] ?? null;
    const r = asignarEnCuadro(previa?.cuadro ?? null, cambios, { por, at: t, personas, mensajes });
    if (!r.cambiados) return { cambiados: 0, rechazados: r.rechazados };
    const texto = JSON.stringify(r.cuadro);
    if (!previa) {
      try {
        await acceso.insertar("anuncios_clientes", { id: uuid(), client_id: cliente.id, cuadro: texto, created_at: t, updated_at: t });
        return { cambiados: r.cambiados, rechazados: r.rechazados };
      } catch (e) {
        // Otra petición creó la fila en medio: se repite sobre ella.
        if (intento) throw e;
        continue;
      }
    }
    const hecho = await acceso.actualizar("anuncios_clientes", { id: previa.id, cuadro: previa.cuadro }, { cuadro: texto, updated_at: t });
    if (hecho) return { cambiados: r.cambiados, rechazados: r.rechazados };
  }
  throw Object.assign(new Error("Otra persona estaba asignando a la vez. Inténtalo otra vez."), { estado: 409 });
}

/**
 * «Proponer con IA»: de los anuncios sin asignar, a qué persona y con qué mensaje habla cada uno. NO guarda.
 * → { propuestas: { "<id>": { persona, mensaje, porque } }, leidos, modelo, aviso }.
 */
export async function proponerCuadro(env, acceso, cliente) {
  const x = await ingredientes(acceso, cliente);
  const cuadro = cuadroCon(x, { todos: true });
  if (cuadro.falta) throw new ErrorIA(cuadro.aviso, 409);
  const anuncios = cuadro.sinAsignar.slice(0, MAX_ANUNCIOS_PROPUESTA);
  if (!anuncios.length) throw new ErrorIA("No hay anuncios sin asignar.", 409);
  const personas = personasDelEstudio(x.estudio);
  const mensajes = mensajesDelEstudio(x.estudio, x.catalogo);
  const r = await llamarIA(env, acceso, cliente, {
    prompt: pedidoDeCuadro({ marca: cliente.name, personas, mensajes, anuncios }),
    salida: anuncios.length * 90 + 300,
    funcion: FUNCION_CUADRO,
  });
  const propuestas = leerPropuestaDeCuadro(r.texto, { personas, mensajes, anuncios });
  if (!propuestas) throw new ErrorIA("La IA no devolvió una propuesta que se pueda leer. Inténtalo otra vez.", 502);
  return { propuestas, leidos: anuncios.length, modelo: r.modelo, aviso: r.aviso ?? null };
}

// ------------------------------------------------------------
// La ruta (la despacha worker/rutas/anuncios.js: va antes de exigir la cuenta publicitaria)
// ------------------------------------------------------------

export async function rutasCuadro(req, env, { acceso, usuario, clientId, accion, metodo }) {
  const cliente = await acceso.leerUno("clients", { id: clientId });
  if (!cliente) return noEncontrado("Cliente");
  const todos = new URL(req.url).searchParams.get("todos") === "1";

  if (!accion && metodo === "GET") return json({ cuadro: await cuadroDelCliente(acceso, cliente, { todos }) });

  if (!accion && metodo === "PUT") {
    const b = (await cuerpo(req)) ?? {};
    if (!b.asignados || typeof b.asignados !== "object" || Array.isArray(b.asignados) || !Object.keys(b.asignados).length) return error("No hay nada que asignar.");
    let r;
    try {
      r = await asignarAnuncios(acceso, cliente, b.asignados, usuario);
    } catch (e) {
      if (e?.estado) return error(e.message, e.estado);
      throw e;
    }
    if (!r.cambiados && r.rechazados) return error("Esa persona o ese mensaje ya no están en el estudio de mercado aprobado. Vuelve a abrir el cuadro.", 409);
    // Lo asignado lo ve todo el equipo: el aviso «anuncios» sube el pulso de las demás pestañas, que releen.
    if (r.cambiados) difundir(env, acceso.ownerId, { tipo: "anuncios", clientId: cliente.id, por: firma(usuario, req) });
    return json({ ...r, cuadro: await cuadroDelCliente(acceso, cliente, { todos }) });
  }

  if (accion === "proponer" && metodo === "POST") return json(await proponerCuadro(env, acceso, cliente));

  return noEncontrado("Ruta");
}
