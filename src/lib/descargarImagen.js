// ============================================================
// Descargar una imagen a una medida exacta, en el navegador. Aparte de medios.js, que va en la carga inicial (está en su
// tope): esto sólo lo usa el asistente, que se carga en diferido.
// ============================================================

/**
 * Descarga la imagen EXACTAMENTE a `ancho`×`alto`, recortando lo que
 * sobre desde el centro (como «cover»): la IA devuelve la proporción,
 * no los píxeles, y 1200×630 ni siquiera tiene proporción propia.
 */
export async function descargarEnTamano(url, ancho, alto, nombre) {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error("No se pudo leer la imagen.");
  const bitmap = await createImageBitmap(await res.blob());
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const escala = Math.max(ancho / bitmap.width, alto / bitmap.height);
  const w = bitmap.width * escala;
  const h = bitmap.height * escala;
  const ctx = lienzo.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (ancho - w) / 2, (alto - h) / 2, w, h);
  bitmap.close?.();

  const blob = await new Promise((ok) => lienzo.toBlob(ok, "image/png"));
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}
