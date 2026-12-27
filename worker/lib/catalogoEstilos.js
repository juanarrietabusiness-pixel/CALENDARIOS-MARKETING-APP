// ============================================================
// El catálogo de la plataforma, EN los kits de las empresas (0100)
//
// Una empresa escoge un estilo del catálogo y se le copia a su marca (src/lib/estilosFabrica.js, `estiloDesdeFabrica`),
// con la huella de lo copiado. Aquí se mantiene esa copia al día:
//
//   · lo que ya NO se le da (se apagó, cambió de plan o se le quitó a ella) sale de su marca;
//   · lo que la plataforma MEJORÓ le llega, si la empresa no lo había cambiado (su huella sigue siendo la de la copia);
//     si lo cambió, manda lo suyo.
//
// Corre solo, en segundo plano y como mucho cada diez minutos por empresa (worker/index.js), y al momento cuando quien
// lleva la plataforma cambia lo de UNA empresa. Escribe con la capa de acceso DE ese espacio. La agencia lo ve todo:
// a ella no se le toca nada.
// ============================================================

import { crearAcceso } from "./acceso.js";
import { kitDe, guardarKit } from "./estudio/kit.js";
import { difundir } from "./vivo.js";
import { estilosDeEspacio, leerCatalogo, empresasDelCatalogo } from "./plataforma.js";
import { idEnCatalogo, ESTILOS_FABRICA } from "../../src/lib/estilosFabrica.js";
import { limpiarEstilosMarca, huellaDeEstilo } from "../../src/lib/estilosMarca.js";

const MAX_CLIENTES = 60;

/** Los estilos «de fábrica» de un espacio, para los creadores del servidor: los de la casa si algo falla. No lanza. */
export const fabricaDe = (env, acceso) => (env?.DB && acceso?.ownerId ? estilosDeEspacio(env.DB, acceso.ownerId).catch(() => ESTILOS_FABRICA) : Promise.resolve(ESTILOS_FABRICA));

/**
 * Pone al día las marcas de UN espacio. `visibles`: los estilos que ve (de `estilosDeEspacio`); `todos`: los ids de todo
 * el catálogo, para reconocer la copia de uno que ya no se le da. → { retirados, mejoras }
 */
export async function ponerAlDiaEstilos(env, espacioId, { visibles = null, conocidos = null } = {}) {
  const hecho = { retirados: 0, mejoras: 0 };
  const lista = visibles ?? (await estilosDeEspacio(env.DB, espacioId));
  const porCopia = new Map(lista.map((f) => [idEnCatalogo(f.id), f]));
  // Las copias que se reconocen como del catálogo: las de fábrica y las publicadas que existen (o existieron: llevan huella).
  const deCatalogo = new Set((conocidos ?? ESTILOS_FABRICA.map((e) => e.id)).map(idEnCatalogo));
  const acceso = crearAcceso(env.DB, String(espacioId));
  const clientes = (await acceso.leer("clients", {}, "created_at asc", MAX_CLIENTES).catch(() => [])) ?? [];
  for (const c of clientes) {
    const kit = kitDe(c);
    const antes = limpiarEstilosMarca(kit.estilosMarca);
    if (!antes.length) continue;
    let cambio = false;
    const despues = [];
    for (const e of antes) {
      const fuente = porCopia.get(e.id);
      // Viene del catálogo (lleva huella, o es la copia de uno conocido) y ya no se le da: fuera.
      if (!fuente && (deCatalogo.has(e.id) || (e.base && /^em-pe/.test(e.id)))) { hecho.retirados += 1; cambio = true; continue; }
      if (fuente && e.base) {
        const nueva = huellaDeEstilo(fuente.nombre, fuente.reglas);
        // La plataforma lo mejoró y la empresa no lo había tocado: le llega.
        if (nueva !== e.base && huellaDeEstilo(e.nombre, e.reglas) === e.base) {
          despues.push({ ...e, nombre: fuente.nombre, reglas: fuente.reglas, piezas: fuente.piezas, metodo: fuente.metodo, cuando: { ...e.cuando, texto: fuente.cuando }, base: nueva });
          hecho.mejoras += 1;
          cambio = true;
          continue;
        }
      }
      despues.push(e);
    }
    if (!cambio) continue;
    // Si se fue el de por defecto de un tipo, el primero que quede de ese tipo pasa a serlo.
    for (const pieza of new Set(antes.filter((e) => e.porDefecto).flatMap((e) => e.piezas))) {
      if (despues.some((e) => e.porDefecto && e.piezas.includes(pieza))) continue;
      const primero = despues.find((e) => e.piezas.includes(pieza) && !e.soloSiSePide);
      if (primero) primero.porDefecto = true;
    }
    await guardarKit(env, acceso, c, { ...kit, estilosMarca: despues }, { conCatalogo: true });
    difundir(env, acceso.ownerId, { tipo: "estudio", clientId: c.id });
  }
  return hecho;
}

// Cuándo se miró por última vez cada espacio, en ESTE isolate (como la herencia del método).
const mirado = new Map();
const MINUTOS = 10;

/** La puesta al día SOLA de una empresa (worker/index.js, en `waitUntil`). La agencia no es empresa: nada. No lanza. */
export async function alDiaDelCatalogo(env, usuario) {
  const id = String(usuario?.ownerId ?? "");
  if (!id || !usuario?.empresa || (mirado.get(id) ?? 0) > Date.now()) return null;
  mirado.set(id, Date.now() + MINUTOS * 60_000);
  try {
    const { estilos } = await leerCatalogo(env.DB);
    return await ponerAlDiaEstilos(env, id, { conocidos: estilos.map((e) => e.id) });
  } catch (e) {
    console.error("catálogo: no se pusieron al día los estilos", e?.message ?? e);
    return null;
  }
}

/** Tras un cambio del catálogo: las empresas (todas, o una), al día ya. → { empresas, retirados, mejoras } */
export async function repartirCatalogo(env, { espacioId = null, tope = 40 } = {}) {
  const [{ estilos }, empresas] = await Promise.all([leerCatalogo(env.DB), empresasDelCatalogo(env.DB)]);
  const conocidos = estilos.map((e) => e.id);
  const hecho = { empresas: 0, retirados: 0, mejoras: 0 };
  for (const e of empresas.filter((x) => !espacioId || x.id === espacioId).slice(0, tope)) {
    const r = await ponerAlDiaEstilos(env, e.id, { conocidos }).catch(() => null);
    if (!r) continue;
    hecho.empresas += 1;
    hecho.retirados += r.retirados;
    hecho.mejoras += r.mejoras;
    mirado.set(e.id, Date.now() + MINUTOS * 60_000);
  }
  return hecho;
}
