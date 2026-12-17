// ============================================================
// El enlace del formulario de onboarding y el mensaje para WhatsApp (puro)
//
// Aparte de src/lib/formularioCliente.js a propósito: el botón «Enviar formulario» de la cabecera del cliente sólo
// necesita esto, y aquel arrastra los campos enteros (el JSON).
// ============================================================

/** El enlace público del formulario de un cliente. */
export function enlaceDeFormulario(origen, testigo) {
  return `${String(origen ?? "").replace(/\/+$/, "")}/formulario?t=${encodeURIComponent(testigo ?? "")}`;
}

/** El mensaje listo para WhatsApp. Puro. */
export function mensajeFormulario({ nombre = "", marca = "", enlace = "" } = {}) {
  const hola = `Hola${String(nombre).trim() ? ` ${String(nombre).trim()}` : ""}`;
  return [
    `${hola}, para empezar a trabajar ${String(marca).trim() ? `con ${String(marca).trim()} ` : ""}necesitamos conocer bien tu marca: tu público, lo que vendes y por qué te compran.`,
    "",
    `Llena esta ficha desde aquí (se ve bien en el celular): ${enlace}`,
    "",
    "Se guarda sola mientras escribes, así que puedes seguir otro día o desde otro aparato con el mismo enlace. Cuando termines, pulsa «Enviar». ¡Gracias!",
  ].join("\n");
}
