// ============================================================
// El ESTILO VISUAL de una marca que todavía no tiene ninguno («Alpha Prompt», decisión de Juan, 2026-12-30)
//
// Sólo para marcas SIN estilo: si el catálogo tiene uno (guardado, del kit o de fábrica escogido) contesta que ya lo
// tiene y no propone nada: el método de estilos de siempre manda. Reúne lo que se sabe de la marca (estudio de mercado,
// lo esencial, el kit) y las reglas para convertirlo en una dirección visual; quien la escribe es Claude, sin gastar la
// IA del calendario, y la guarda con guardar_estilo, que la deja PROPUESTA (worker/lib/marca/candado.js).
// ============================================================

import { leerMercado } from "../mercado.js";
import { esencialDe } from "../esencial.js";
import { kitDe } from "../estudio/kit.js";
import { pautaEsencial } from "../../../src/lib/esencialMarca.js";
import { bloqueDeMarca } from "../../../src/lib/kitMarca.js";
import { catalogoCompleto, PIEZAS_ESTILO } from "../../../src/lib/estilosMarca.js";
import { productosActivos, resumenGeneral } from "../../../src/lib/estudioMercado.js";

const corto = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Lo que se sabe de cada producto que sirve para decidir una imagen: qué duele, qué quieren y qué frena. Pura. */
function lineasDeProductos(catalogo, estudio) {
  return productosActivos(catalogo).slice(0, 8).map((p) => {
    const e = estudio?.productos?.[p.id];
    const angulos = (e?.angulos ?? []).slice(0, 3).map((a) => `${a.nombre}${a.objecion ? ` (duda: ${corto(a.objecion, 120)})` : ""}`);
    return `· ${p.nombre}${p.beneficios ? `: ${corto(p.beneficios, 220)}` : ""}${angulos.length ? ` | ángulos: ${angulos.join("; ")}` : ""}`;
  });
}

const METODO = [
  "CÓMO SE HACE (escríbelo TÚ; no gasta nada):",
  "1. De quién compra y de lo que siente, saca TRES palabras de carácter (por ejemplo: cercano, limpio, alegre). Cada decisión de abajo tiene que salir de una de ellas o de un dato de arriba, y dices de cuál.",
  "2. Si la marca ya tiene logo, colores o letras, son la base: no los cambies. Lo que falte lo propones tú y lo marcas como «propuesto».",
  "3. Decide UNA dirección: la paleta con su código hexadecimal y el papel de cada color (fondo, texto, acento, precio); una letra para títulos y otra para leer, que existan y tengan tildes y eñe; cómo es el fondo; dónde va el producto y con qué luz; cómo se ve la gente, si sale; el recurso que se repite y hace que se reconozca sin leer el nombre; dónde van el logo y el llamado.",
  "4. Escribe también lo que NUNCA se hace: los colores, los adornos y las imágenes de catálogo que la harían parecer a su competencia.",
  "5. Compruébala: ¿se lee en un teléfono?, ¿hay contraste entre letra y fondo?, ¿sirve igual para un post, una historia y un anuncio?, ¿se puede confundir con otra marca del rubro?",
  "6. Haz UNA muestra con código (un post con un producto real de su galería) y enséñasela a la persona con las tres palabras y el porqué en dos frases. Si pide cambios, corrige la muestra antes de guardar.",
  "7. Con su sí, guardar_estilo: nombre, piezas, reglas (lo de los puntos 3 y 4), paleta, tipografia y porDefecto: true. NO queda puesto: queda PROPUESTO hasta que lo apruebe quien lleva la agencia en Marca → Kit y voz → Estilos. Dilo así.",
  "No inventes datos de la marca ni prometas en la muestra nada que no esté arriba. Si falta algo que cambia la imagen (a quién le vende, qué sensación quiere dejar), pregúntalo: como mucho tres preguntas.",
].join("\n");

/** El texto de la herramienta `proponer_estilo_visual`. */
export async function estiloInicial(acceso, cliente) {
  const kit = kitDe(cliente);
  const tiene = catalogoCompleto(kit);
  if (tiene.length) {
    return `${cliente.name} YA tiene estilo (${tiene.slice(0, 6).map((e) => `«${e.nombre}»`).join(", ")}): no hace falta proponer uno y no se cambia nada. manual_de_pieza da el que toca a cada pieza; para corregir uno, guardar_estilo con su id.`;
  }
  const { catalogo, estudio, borrador } = await leerMercado(acceso, cliente.id);
  const general = resumenGeneral(estudio?.general);
  const productos = lineasDeProductos(catalogo, estudio);
  const esencial = pautaEsencial(esencialDe(cliente), { nombre: cliente.name });
  if (!general && !productos.length && !esencial) {
    return `De ${cliente.name} todavía no se sabe lo suficiente para proponer una imagen: no tiene estudio de mercado, productos ni lo esencial de la marca. NO inventes un estilo: primero eso (Marca → Lo esencial y Marca → Cerebro → Estudio de mercado) y vuelve a llamar a esta herramienta.`;
  }
  const base = bloqueDeMarca(kit);
  return [
    `UN ESTILO VISUAL PARA ${cliente.name.toUpperCase()} (todavía no tiene ninguno). Sirve para: ${Object.values(PIEZAS_ESTILO).slice(0, 4).join(", ")}…`,
    general ? `A QUIÉN LE VENDE (estudio aprobado):\n${general.slice(0, 3500)}`
      : `Sin estudio de mercado aprobado${borrador ? " (hay un borrador por revisar)" : ""}: la propuesta sale sólo de lo de abajo. Dile a la persona que con el estudio saldría mejor.`,
    productos.length ? `QUÉ VENDE:\n${productos.join("\n")}` : "",
    esencial ? `LO ESENCIAL:\n${esencial.slice(0, 1800)}` : "",
    cliente.descripcion ? `CÓMO SE DESCRIBE: ${corto(cliente.descripcion, 500)}` : "",
    base ? `LO QUE YA HAY EN SU KIT (se respeta):\n${base}` : "EN SU KIT no hay colores, letras ni reglas. Mira si tiene logo en la galería (ver_estudio) antes de escoger colores.",
    METODO,
  ].filter(Boolean).join("\n\n");
}
