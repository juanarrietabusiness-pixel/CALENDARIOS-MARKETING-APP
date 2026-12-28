// Un pedido al calendario de un cliente desde fuera de él: «＋ Crear» (la barra de abajo del teléfono) pide «planear» o
// «campana», se navega al calendario y, al montarse (o si ya estaba), lo toma y abre esa capa. Lleva el cliente: un
// calendario de OTRO cliente que siga montado mientras se navega no lo abre por error.
let pendiente = null;

export function pedirAlCalendario(clienteId, capa) {
  pendiente = { clienteId, capa };
  if (typeof window !== "undefined") window.dispatchEvent(new Event("calendario:pedido"));
}

export function tomarPedido(clienteId) {
  if (!pendiente || pendiente.clienteId !== clienteId) return null;
  const { capa } = pendiente;
  pendiente = null;
  return capa;
}
