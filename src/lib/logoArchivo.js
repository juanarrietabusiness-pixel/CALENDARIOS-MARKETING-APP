// ============================================================
// El archivo del logo, listo para subir (navegador): lo usa components/LogoYColores.jsx
//
// De lo que se escoge salen tres cosas: el ORIGINAL para las piezas (tal cual si es PNG, JPG o WEBP; un SVG o una foto
// del iPhone se pasa a PNG, que es lo que entienden los motores), la COPIA pequeña de la ficha con su transparencia, y
// sus COLORES, leídos de los píxeles (colores.js, `coloresDePixeles`): sin IA y sin gastar nada.
// ============================================================

import { coloresDePixeles, tresDelLogo } from "./colores";

const LISTOS = ["image/png", "image/jpeg", "image/webp"];
const MAX_ORIGINAL = 8 * 1024 * 1024;

const cargar = (url) => new Promise((ok, mal) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => mal(new Error("Esa imagen no se pudo abrir. Prueba con un PNG o un JPG."));
  img.src = url;
});

function pintar(img, lado, { ampliar = false } = {}) {
  // Un SVG sin medidas llega como 0 × 0 en algunos navegadores.
  const ancho = img.naturalWidth || 512;
  const alto = img.naturalHeight || 512;
  const r = ampliar ? lado / Math.max(ancho, alto) : Math.min(1, lado / Math.max(ancho, alto));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(ancho * r));
  c.height = Math.max(1, Math.round(alto * r));
  c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** → { original: File, miniatura: "data:image/png…", colores: [hex], tres: { principal, secundario, acento } } */
export async function prepararLogo(archivo) {
  if (!archivo) throw new Error("Escoge el archivo de tu logo.");
  const url = URL.createObjectURL(archivo);
  try {
    const img = await cargar(url);
    const chico = pintar(img, 320);
    const muestra = pintar(img, 160);
    const colores = coloresDePixeles(muestra.getContext("2d").getImageData(0, 0, muestra.width, muestra.height).data);
    let original = archivo;
    if (!LISTOS.includes(archivo.type) || archivo.size > MAX_ORIGINAL) {
      const grande = pintar(img, 1600, { ampliar: archivo.type === "image/svg+xml" });
      const blob = await new Promise((ok) => grande.toBlob(ok, "image/png"));
      if (!blob) throw new Error("Esa imagen no se pudo preparar. Prueba con un PNG o un JPG.");
      original = new File([blob], `${String(archivo.name || "logo").replace(/\.[^.]+$/, "")}.png`, { type: "image/png" });
    }
    return { original, miniatura: chico.toDataURL("image/png"), colores, tres: tresDelLogo(colores) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
