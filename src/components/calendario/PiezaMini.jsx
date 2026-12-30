// Lo que comparten la rejilla del mes y la agenda del teléfono: la miniatura y la etiqueta del tipo, con los mismos colores
// y nombres que ve el cliente en su enlace (src/pages/aprobar/Piezas.jsx).
import { useState } from "react";
import { FORMATS, FORMAT_ICONS } from "../../constants";
import Icon from "../Icon";

/** La miniatura de lo que hay subido (`vista`, de `vistaDelChip`) o su icono: también si aún no hay copia de un video. */
export function PiezaMini({ vista, formato, tamano = 16 }) {
  const [falla, setFalla] = useState(null);
  if (vista?.src && falla !== vista.src) return <img src={vista.src} alt="" loading="lazy" decoding="async" onError={() => setFalla(vista.src)} />;
  return <Icon name={vista?.video ? "play" : vista ? "image" : FORMAT_ICONS[formato] || "formatPost"} size={tamano} />;
}

/** REEL, POST, CARRUSEL…: color sólido, para saber qué es sin leer el resto. */
export function EtiquetaTipo({ formato }) {
  const f = FORMATS[formato] || FORMATS.post;
  return <span className="etiqueta-tipo" style={{ background: f.color }}><Icon name={FORMAT_ICONS[formato] || "formatPost"} size={11} /> {f.label}</span>;
}
