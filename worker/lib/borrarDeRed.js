// ============================================================
// Borrar de Instagram lo que ya se publicó
//
// La API de Instagram deja borrar desde diciembre de 2025 (DELETE
// /<IG_MEDIA_ID>, sólo con «Instagram API con inicio de sesión de
// Facebook», permiso `instagram_manage_contents`). Valen posts, reels,
// historias y carruseles ENTEROS; no lo que se creó como anuncio.
//
// Se prueba con el token de la PÁGINA (el que publica) y, si Meta dice
// que le falta permiso, con el de la persona que conectó (el que la
// documentación nombra). Lo que Meta ya no tiene (lo borraron a mano en
// el teléfono) cuenta como borrado.
//
// La fila no se borra: pasa a `cancelada` —deja de contar como publicada
// y la pieza se puede volver a programar, corregida— y guarda en su carga
// quién la borró y cuándo. Si de una tanda de historias se borran unas sí
// y otras no, lo borrado se apunta y otro intento sigue con el resto.
//
// SIN PROBAR contra Meta de verdad (dic-2026): los tests hablan con un
// `fetch` de mentira con la forma de la documentación.
// ============================================================

import { ErrorMeta, graph, mensajeMeta, descifrarMeta } from "./meta.js";
import { ErrorPublicar } from "./publicador.js";
import { formaDeBorrar, idsInstagram } from "../../src/lib/borrarDeRed.js";
import { ahora } from "./ids.js";

const leerJSON = (t, d) => {
  if (t && typeof t === "object") return t;
  try { return JSON.parse(t) ?? d; } catch { return d; }
};

/** Meta ya no tiene ese objeto: «does not exist» (100 / 33). */
const yaNoExiste = (e) => e instanceof ErrorMeta && e.codigo === 100 && e.subcodigo === 33;
/** Le falta permiso o el token no vale: se prueba con el otro token. */
const faltaPermiso = (e) => e instanceof ErrorMeta && [10, 190, 200].includes(e.codigo);

/** La fila tal como la ve el navegador para decidir: ¿salió por PostPeer? */
export const viaPostPeer = (fila) => Boolean(leerJSON(fila?.carga, {})?.postpeer);

/**
 * Borra de Instagram la pieza de una fila publicada. Devuelve la fila
 * actualizada; lanza ErrorPublicar con lo que hay que decirle a la persona.
 */
export async function borrarDeInstagram(env, acceso, fila, usuario) {
  const carga = leerJSON(fila.carga, {});
  const forma = formaDeBorrar({ estado: fila.estado, red: fila.red, viaPostPeer: Boolean(carga.postpeer) });
  if (fila.estado !== "publicada") throw new ErrorPublicar("Sólo se borra de la red lo que ya se publicó.");
  if (forma !== "api") {
    throw new ErrorPublicar(fila.red === "tiktok"
      ? "TikTok no deja borrar desde otras aplicaciones: ábrelo en TikTok y bórralo ahí."
      : "Esta publicación salió por PostPeer y no se puede borrar desde aquí: ábrela en Instagram y bórrala ahí.");
  }
  const ids = idsInstagram(fila, carga);
  if (!ids.length) throw new ErrorPublicar("No se guardó el id de Instagram de esta publicación: bórrala desde el perfil.");

  const cuenta = fila.cuenta_id ? await acceso.leerUno("cuentas_sociales", { id: fila.cuenta_id }) : null;
  const meta = await acceso.leerUno("integracion_meta", { id: acceso.ownerId });
  if (!meta) throw new ErrorPublicar("Meta no está conectado. Conéctalo en Ajustes → Integraciones.");
  const tokens = [];
  if (cuenta?.token_cifrado) tokens.push(await descifrarMeta(env, cuenta.token_cifrado));
  // La conexión delegada del portafolio (0091) no guarda token de persona: basta el de la página.
  if (meta.token_cifrado) tokens.push(await descifrarMeta(env, meta.token_cifrado));

  const borrados = [...(carga.borrada?.ids ?? [])];
  let fallo = null;
  for (const id of ids) {
    try {
      await borrarUno(env, tokens, id);
      borrados.push(id);
    } catch (e) {
      fallo = e;
      break;
    }
  }

  const cambios = {
    carga: JSON.stringify({ ...carga, borrada: { ...(carga.borrada ?? {}), ids: borrados, por: usuario.id, ...(fallo ? {} : { at: ahora() }) } }),
    updated_at: ahora(),
    ...(fallo ? {} : { estado: "cancelada", siguiente_intento: null, error: `Borrada de Instagram el ${ahora().slice(0, 10)}.` }),
  };
  const n = await acceso.actualizar("publicaciones_programadas", { id: fila.id, updated_at: fila.updated_at }, cambios);
  if (!n) throw new ErrorPublicar("Alguien cambió esta publicación a la vez. Recarga y vuelve a intentarlo.");

  if (fallo) {
    const total = new Set([...(carga.borrada?.ids ?? []), ...ids]).size;
    const hechos = borrados.length ? ` Se borraron ${borrados.length} de ${total}; vuelve a intentarlo para el resto.` : "";
    throw new ErrorPublicar(`${mensajeBorrar(fallo)}${hechos}`);
  }
  return { ...fila, ...cambios };
}

async function borrarUno(env, tokens, id) {
  let ultimo;
  for (const token of tokens) {
    try {
      const r = await graph(env, token, `/${id}`, { metodo: "DELETE" });
      if (r?.success === false) throw new ErrorMeta({ message: "Instagram no confirmó el borrado." }, 200);
      return;
    } catch (e) {
      if (yaNoExiste(e)) return;
      ultimo = e;
      if (!faltaPermiso(e)) break;
    }
  }
  throw ultimo;
}

/** Lo que se le dice a la persona cuando Instagram no la borra. */
export function mensajeBorrar(e) {
  if (e instanceof ErrorMeta && e.subcodigo === 2207073) {
    return "Instagram no deja borrar este tipo de publicación por la API (lo creado como anuncio, por ejemplo): bórrala desde el perfil.";
  }
  if (faltaPermiso(e)) {
    return "Meta no dio permiso para borrar (falta «instagram_manage_contents» en la conexión): vuelve a conectar Meta en Ajustes → Integraciones.";
  }
  return `Instagram no la borró: ${mensajeMeta(e)}`;
}
