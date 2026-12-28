// ============================================================
// ¿LO QUE HACEN LAS CAMPAÑAS COINCIDE CON LA FICHA? (los números del negocio dicen por dónde vende: WhatsApp, la web o
// los dos). Si una parte grande del gasto va a campañas que buscan OTRA cosa —compras en la web cuando la ficha dice
// WhatsApp, o conversaciones cuando dice web—, todo lo demás se mide mal: el número mágico es de un canal y el costo
// real, de otro. Aquí no se corrige nada: se AVISA para que una persona confirme cuál de las dos cosas está mal.
//
// Sale de la revisión que ya se leyó (cada campaña con su tipo de resultado y su gasto): no pide nada a Meta.
// Las campañas de alcance, tráfico o interacción suelta no se juzgan: no dicen por dónde se vende.
// Las de formulario (clientes potenciales) no son ninguno de los dos canales de la ficha: se dice aparte, sin alarma.
//
// Puro: lo comparten el Worker (la revisión lo trae hecho) y sus tests.
// ============================================================

/** Desde qué parte del gasto juzgado se avisa (0,2 = la quinta parte). Menos que eso es una prueba, no un desajuste. */
export const PARTE_MINIMA = 0.2;

const CANAL_DE = { conversacion: "whatsapp", compra: "web", cliente: "formulario" };
const BUSCAN = { whatsapp: "conversaciones de WhatsApp", web: "compras en la web", formulario: "datos por formulario" };
const VENDES = { whatsapp: "sólo por WhatsApp", web: "sólo por la web" };

/**
 * `canales`: por dónde vende según la ficha (["whatsapp"], ["web"] o los dos). `campanas`: las de la revisión
 * ({ tipoResultado, encendido, ventanas: { 30: { gasto } } }). → null si coincide o no hay con qué juzgar, o
 * { tono: "aviso" | "info", hacen, parte (0–100), gasto, texto, arreglo: { etiqueta, ir } }. Pura.
 */
export function desajusteConLaFicha({ canales = [], campanas = [], ventana = 30 } = {}) {
  const ficha = (Array.isArray(canales) ? canales : []).filter((c) => c === "whatsapp" || c === "web");
  if (!ficha.length) return null;
  const gasto = { whatsapp: 0, web: 0, formulario: 0 };
  for (const c of Array.isArray(campanas) ? campanas : []) {
    if (c?.encendido === false) continue;
    const canal = CANAL_DE[c?.tipoResultado];
    const g = Number(c?.ventanas?.[ventana]?.gasto ?? c?.cifras?.gasto ?? 0);
    if (canal && g > 0) gasto[canal] += g;
  }
  const total = gasto.whatsapp + gasto.web + gasto.formulario;
  if (!(total > 0)) return null;
  const parteDe = (canal) => Math.round((gasto[canal] / total) * 100);
  const arreglo = { etiqueta: "Revisar los números del negocio", ir: ["marca", "negocio"] };

  // Lo que la ficha no dice: el otro canal (con un solo canal en la ficha).
  const otro = ficha.length === 1 ? (ficha[0] === "web" ? "whatsapp" : "web") : "";
  if (otro && gasto[otro] / total >= PARTE_MINIMA) {
    const parte = parteDe(otro);
    return {
      tono: "aviso", hacen: otro, parte, gasto: gasto[otro],
      texto: `El ${parte} % de lo que gastan tus campañas busca ${BUSCAN[otro]}, pero en los números del negocio dice que vendes ${VENDES[ficha[0]]}. Confirma cuál de las dos cosas es: si también vendes por ${otro === "web" ? "la web" : "WhatsApp"}, márcalo en los números del negocio (así cada campaña se mide con su número); si no, esas campañas no están buscando lo que vendes.`,
      arreglo,
    };
  }
  if (gasto.formulario / total >= PARTE_MINIMA) {
    const parte = parteDe("formulario");
    return {
      tono: "info", hacen: "formulario", parte, gasto: gasto.formulario,
      texto: `El ${parte} % de lo que gastan tus campañas busca ${BUSCAN.formulario}. Esos resultados son clientes potenciales, no ventas ni conversaciones: no se comparan con el número mágico de ${ficha.length === 2 ? "WhatsApp ni con el de la web" : ficha[0] === "web" ? "la web" : "WhatsApp"}. Mira cuántos de esos datos terminan en venta antes de decidir si rinden.`,
      arreglo: null,
    };
  }
  return null;
}
