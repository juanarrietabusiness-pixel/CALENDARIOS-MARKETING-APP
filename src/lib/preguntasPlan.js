// ============================================================
// PLANEAR SIN REPETIR PREGUNTAS (puro)
//
// Antes de planear una semana o un mes, Claude (o el director) preguntaba cada vez lo mismo: cuánto publicas, si te
// grabas, qué estilo. Casi todo eso ya está guardado en algún sitio —lo esencial de la marca, el plan semanal, los
// estilos del kit, el catálogo—: aquí se junta en dos listas, «YA SE SABE» (no se pregunta) y «PREGUNTA SÓLO ESTO»
// (lo que falta y lo que cambia cada vez: qué hay de especial, si hay material nuevo). El servidor lo pone en lo que
// contesta `plan_semanal` (worker/lib/herramientasTextos.js), que es por donde empieza todo plan.
// ============================================================

import { OBJETIVOS, TRATOS, GRABACION, RITMOS } from "./esencialMarca.js";

const nombreDe = (lista, id) => lista.find(([k]) => k === id)?.[1] ?? "";

/** Las piezas que usa una semana → ["post", "carrusel", "grabado"…] (las de `PIEZAS_ESTILO`). */
export function piezasDeLaSemana(dias = {}) {
  const s = new Set();
  for (const lista of Object.values(dias ?? {})) {
    for (const h of Array.isArray(lista) ? lista : []) {
      if (h?.format === "reel") s.add(h.rostro ? "grabado" : h.como === "ia" ? "reel-ia" : "video-animado");
      else if (["post", "carrusel", "historia"].includes(h?.format)) s.add(h.format);
    }
  }
  return [...s];
}

const NOMBRE_PIEZA = { post: "posts", carrusel: "carruseles", historia: "historias", grabado: "reels grabados", "reel-ia": "reels con IA", "video-animado": "reels animados" };

/**
 * @param d  { esencial, conPlan, porSemana, estilos: { pieza: nombre|"" }, productos: { total, conFoto, pocos: [nombre], agotados: [nombre] }, drive: bool }
 * @returns {{ sabido: string[], preguntar: string[] }}
 */
export function loQueSeSabe({ esencial: e = {}, conPlan = false, porSemana = 0, estilos = {}, productos = null, drive = false } = {}) {
  const sabido = [];
  const preguntar = [];
  const o = nombreDe(OBJETIVOS, e.objetivo);
  if (o) sabido.push(`Objetivo: ${o.toLowerCase()}.`); else preguntar.push("¿Con tus redes quieres vender más, ganar seguidores o las dos cosas? (guárdalo: respuestas.objetivo = ventas | seguidores | ambos)");
  if (conPlan && porSemana) sabido.push(`Publica ${porSemana} ${porSemana === 1 ? "vez" : "veces"} por semana (su plan semanal está arriba).`);
  else preguntar.push("¿Cuántas veces por semana puedes publicar sin agobiarte? (guárdalo con por_semana)");
  const g = nombreDe(GRABACION, e.seGraba);
  if (g) sabido.push(`Grabarse: ${g.toLowerCase()}.`); else preguntar.push("¿Te grabas tú o alguien de tu equipo, a veces, o prefieres no salir? (respuestas.se_graba = si | a-veces | no)");
  const t = nombreDe(TRATOS, e.trato);
  if (t) sabido.push(`Trato: ${t.toLowerCase()}.`); else preguntar.push("¿Tratas a tus clientes de tú o de usted? (respuestas.trato = tu | usted)");
  const r = nombreDe(RITMOS, e.ritmo);
  if (r) sabido.push(`Cómo planea: ${r.toLowerCase()}.`); else preguntar.push("¿Vamos una semana a la vez o te hago el mes completo? (respuestas.ritmo = semana | mes)");
  if (e.pauta === "si") sabido.push("Paga anuncios: lo de venta sale marcado «Va a pauta».");
  else if (e.pauta === "no") sabido.push("No paga anuncios por ahora.");
  else preguntar.push("¿Pagas o quieres pagar anuncios en Facebook o Instagram? (respuestas.pauta = si | no)");

  const conEstilo = Object.entries(estilos).filter(([, n]) => n);
  const sinEstilo = Object.entries(estilos).filter(([, n]) => !n).map(([p]) => NOMBRE_PIEZA[p] ?? p);
  if (conEstilo.length) sabido.push(`Estilos ya escogidos: ${conEstilo.map(([p, n]) => `${NOMBRE_PIEZA[p] ?? p} → «${n}»`).join("; ")}.`);
  if (sinEstilo.length) preguntar.push(`Falta escoger estilo para: ${sinEstilo.join(", ")}. Enséñale las opciones con su imagen de muestra (estilos_de_marca); si ninguna le gusta, que adjunte referencias y guárdalo como estilo suyo.`);

  if (productos?.total) {
    sabido.push(`Productos: ${productos.total} (${productos.conFoto} con foto).${productos.agotados?.length ? ` AGOTADOS, no van: ${productos.agotados.join(", ")}.` : ""}${productos.pocos?.length ? ` Queda POCO, van primero: ${productos.pocos.join(", ")}.` : ""}`);
  } else preguntar.push("No hay productos guardados: pídele lo que vende con precio y fotos (Marca → Productos) antes de planear.");
  if (e.material) sabido.push(`Material que tiene: ${e.material}`);
  if (drive) sabido.push("Su carpeta de Drive está conectada.");

  // Lo que cambia cada vez: siempre se pregunta, y corto.
  preguntar.push("¿Hay algo especial en estos días (promoción, lanzamiento, fecha, evento)?");
  preguntar.push(`¿Tienes fotos o videos nuevos para usar${drive ? " (en tu Drive o para subir)" : " (para subir, o una carpeta de Drive para conectar)"}?`);
  return { sabido, preguntar };
}

/** El bloque que lee Claude. */
export function textoParaPlanear(d) {
  const { sabido, preguntar } = loQueSeSabe(d);
  return [
    "ANTES DE PLANEAR",
    sabido.length ? `YA SE SABE (no lo preguntes otra vez):\n${sabido.map((l) => `· ${l}`).join("\n")}` : "",
    `PREGUNTA SÓLO ESTO, todo junto y corto:\n${preguntar.map((l) => `· ${l}`).join("\n")}`,
    "Lo que conteste de la marca, guárdalo aquí mismo (plan_semanal con «respuestas») para no volver a preguntarlo.",
    "DESPUÉS: dile cuántas piezas serán y de qué formato (propón los formatos por lo que mejor le ha funcionado —ver_resultados—; sin datos, por su objetivo); "
      + "enséñale el plan con la idea central de cada pieza (y el guion de carruseles y reels) y espera su sí; antes de producir todo, UNA pieza de muestra con su estilo.",
  ].filter(Boolean).join("\n\n");
}
