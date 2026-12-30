// ============================================================
// El MÉTODO de lo que no es una pieza: la estrategia del mes y las campañas (decisión de Juan, 2026-12-30)
//
// Hasta ahora la puerta del manual (manual.js) cuidaba sólo las piezas: la estrategia del mes era libre y las campañas
// también. Ahora GUARDAR la estrategia y PREPARAR o CREAR una campaña piden el código de su propio manual
// (manual_de_pieza con pieza «estrategia» o «campana»), que trae la marca, las pautas y el método de abajo. El código de
// una pieza no vale aquí: no demuestra que se haya leído este método. Al revés sí: el manual de la estrategia ya trae la marca.
//
// Siempre libres: LEER (ver la estrategia, el plan, los borradores), PAUSAR anuncios (es la salida de emergencia: frenar
// un gasto no puede esperar a leer nada) y borrar un borrador.
//
// Puro.
// ============================================================

/** Los manuales que no son de una pieza → cómo se llaman. */
export const MANUALES_DE_METODO = Object.freeze({ estrategia: "Estrategia del mes", campana: "Campaña de anuncios" });

/** Qué método pide cada herramienta (las que no salen aquí se conforman con cualquier código del cliente). */
export const METODO_DE_HERRAMIENTA = Object.freeze({
  estrategia_del_mes: "estrategia",
  ajustar_plan_campanas: "campana",
  plan_a_borrador_anuncios: "campana",
  editar_borrador_anuncios: "campana",
  piezas_a_borrador_anuncios: "campana",
  crear_campana_anuncios: "campana",
  agregar_anuncio: "campana",
});

/** Las que a veces sólo leen o limpian: nombre → si ESTA llamada pide el código. */
export const PUERTA_SEGUN = Object.freeze({
  estrategia_del_mes: (a) => a?.guardar !== undefined && a?.guardar !== null,
  editar_borrador_anuncios: (a) => a?.borrar !== true,
});

const ESTRATEGIA = [
  "· Antes de proponer, lee: ver_estudio_mercado (a quién le vende, qué duele, qué frena, precios exactos), fechas_del_negocio, ver_calendario del mes y ver_resultados (qué funcionó).",
  "· Un objetivo por mes, un producto foco (o la marca entera) y una campaña: el hilo del mes en una o dos frases.",
  "· Cada semana lleva un concepto concreto que guía sus piezas y una etapa del ciclo de ventas; entre todas recorren el ciclo: conocer, comparar, decidir y volver.",
  "· Las fechas del negocio mandan en su semana; en una fecha delicada no se vende.",
  "· Un descuento, un precio o un código, sólo si la persona lo dio o está en el catálogo.",
  "· Lo que dicen las pautas y el léxico de arriba vale también para el nombre de la campaña y los conceptos.",
];
const CAMINO_ESTRATEGIA = "Enséñasela a la persona → con su sí, estrategia_del_mes con guardar, confirmado: true y codigo_manual → preparar_mes → ficha_de_textos.";

const CAMPANA = [
  "· Antes de tocar nada, lee: numeros_del_negocio (cuánto se puede pagar por un resultado), plan_de_campanas del mes y ver_estudio_mercado (a quién le habla cada anuncio y qué duda le frena). Si ya hay campañas corriendo, revisar_campanas.",
  "· Un número que falte se le pide a la persona: no lo inventes ni uses el promedio de otro negocio.",
  "· Cada campaña es de UNA etapa: gente nueva, quien compara, quien decide, quien ya compró. El público y las exclusiones salen del plan.",
  "· Los anuncios de un conjunto son distintos de verdad: otro problema, otra duda u otra prueba, no la misma frase con otra foto. Cada uno responde UNA duda del cliente.",
  "· El texto es de anuncio: sin fechas que caduquen, con un solo llamado y sin promesas que la marca no pueda probar. Pasa por las pautas y el léxico de arriba.",
  "· Nada se enciende, se sube de presupuesto ni se crea en Meta sin el sí de la persona a lo que se le enseñó. Lo creado nace en pausa.",
];
const CAMINO_CAMPANA = "plan_de_campanas → ajustar_plan_campanas (si algo cambia) → plan_a_borrador_anuncios → editar_borrador_anuncios → revisar_borrador_anuncios → con el sí de la persona, crear_campana_anuncios EN PAUSA.";

/** Las líneas del método y el camino de un manual que no es de una pieza. Pura. */
export const metodoDe = (id) => (id === "estrategia" ? { lineas: ESTRATEGIA, camino: CAMINO_ESTRATEGIA } : { lineas: CAMPANA, camino: CAMINO_CAMPANA });
