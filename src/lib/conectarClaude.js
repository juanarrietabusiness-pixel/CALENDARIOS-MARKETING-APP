// ============================================================
// Conectar el calendario a Claude con un clic
//
// El enlace es el OFICIAL para añadir un conector personalizado con sus datos ya escritos
// (claude.com/docs/connectors/building/directory-vs-custom): abre el diálogo de Claude con el nombre y la dirección, y
// la persona confirma. En un plan Team o Enterprise sólo lo añade quien administra la organización, en otra página.
// Puro.
// ============================================================

export const NOMBRE_CONECTOR = "Calendario Juancito Ads";

/** La dirección del conector de ESTA aplicación. */
export const direccionMCP = (origen) => `${String(origen ?? "").replace(/\/$/, "")}/mcp`;

/** El enlace que abre Claude con el conector escrito. `equipo`: el de quien administra un plan Team o Enterprise. */
export function enlaceConectarClaude(origen, { equipo = false } = {}) {
  const u = new URL(equipo ? "https://claude.ai/admin-settings/connectors" : "https://claude.ai/customize/connectors");
  u.searchParams.set("modal", "add-custom-connector");
  u.searchParams.set("connectorName", NOMBRE_CONECTOR);
  u.searchParams.set("connectorUrl", direccionMCP(origen));
  return u.toString().replace(/\+/g, "%20");
}
