import "./Consejos3Q.css";
import { ORIGENES_ROAS } from "../../lib/origenRoas";

// ============================================================
// DE DÓNDE SALE ESTE ROAS: una etiqueta corta al lado del número, igual en todas las pantallas (lib/origenRoas.js):
// «de Meta, tal cual», «ajustado con tus ventas» o «estimado con la tasa de cierre». El detalle va en el `title` y,
// para quien no ve la pantalla, en un texto oculto.
// ============================================================

/** @param origen "meta" | "ajustado" | "estimado" */
export default function OrigenRoas({ origen = "meta" }) {
  const o = ORIGENES_ROAS[origen];
  if (!o) return null;
  return <span className="c3q-origen" title={o.detalle}>{o.etiqueta}<span className="sr-only">. {o.detalle}</span></span>;
}
