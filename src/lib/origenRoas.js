// ============================================================
// DE DÓNDE SALE CADA ROAS que se enseña (puro)
//
// «ROAS» a secas no dice nada: el que da Meta, el que sale de las ventas que apunta el negocio y uno calculado con la
// tasa de cierre pueden ser tres números distintos para la misma semana. Cada vez que la aplicación enseña un retorno,
// lleva al lado una etiqueta corta con su origen:
//
//   · «meta»     — de Meta, tal cual: el valor de las compras que el píxel le atribuye a los anuncios ÷ lo gastado.
//                  Es el de las campañas de la web (la tabla, el panel 3Q, la revisión). Meta cuenta lo que ve y como lo
//                  atribuye: puede quedarse corto (ventas que no ve) o largo (ventas que se habrían hecho igual).
//   · «ajustado» — con las ventas que el negocio apunta cada semana (Marca → Números del negocio): lo vendido de verdad
//                  ÷ la pauta. Es el de WhatsApp, donde Meta no ve la venta.
//   · «estimado» — calculado con la tasa de cierre (conversaciones × tasa × ticket ÷ pauta), cuando todavía no hay ventas
//                  apuntadas. Hoy ninguna pantalla enseña uno; quien lo añada, que lo marque así.
//
// Un solo sitio para los tres textos, para que todas las pantallas lo digan igual.
// ============================================================

export const ORIGENES_ROAS = Object.freeze({
  meta: { id: "meta", etiqueta: "de Meta, tal cual", detalle: "Lo que Meta le atribuye a estos anuncios con el píxel: el valor de las compras entre lo gastado. No se ajusta con nada." },
  ajustado: { id: "ajustado", etiqueta: "ajustado con tus ventas", detalle: "Con las ventas que el negocio apunta cada semana (lo vendido de verdad entre la pauta), no con lo que ve Meta." },
  estimado: { id: "estimado", etiqueta: "estimado con la tasa de cierre", detalle: "Calculado con la tasa de cierre, porque todavía no hay ventas apuntadas: es una estimación, no una medida." },
});

/**
 * El origen de un ROAS: «meta» si viene de las compras del píxel; si no, «ajustado» cuando hay ventas apuntadas por el
 * negocio y «estimado» cuando se calculó con la tasa de cierre. Pura. → { id, etiqueta, detalle }
 */
export function origenDelRoas({ dePixel = false, ventasApuntadas = false } = {}) {
  return ORIGENES_ROAS[dePixel ? "meta" : ventasApuntadas ? "ajustado" : "estimado"];
}
