// ============================================================
// El lote del Estudio abierto POR LA DIRECCIÓN (puro y pequeño)
//
//   ?lote=mes&mes=AAAA-MM                            «Producir el mes» del calendario: el lote en «Mes completo».
//   ?lote=pauta&etapa=…&nivel=…&n=…&producto=…&pide=…  «Producir los anuncios que faltan» del plan de campañas: el
//                                                    lote de anuncios por niveles con esa etapa del ciclo de ventas;
//                                                    las piezas llegan al calendario marcadas «Va a pauta». Con
//                                                    `niveles=inconsciente:2,problema:1` (en vez de nivel y n), varios
//                                                    niveles: Presentación los reparte por la regla de 100.
//   ?lote=anuncios&niveles=a,b&etapa=…&pide=…        «Mejorar los ganchos» y «Anuncios nuevos» de la revisión 3Q: los
//                                                    niveles de la etapa de esa campaña (3 de cada uno) y, con su
//                                                    etapa, también marcadas «Va a pauta».
//   …&angulo=<producto>:<ángulo>&perfil=<nombre>     (opcionales, en «anuncios» y «pauta») «Crear estos anuncios» del
//                                                    cuadro persona × mensaje (Anuncios → Crear): todas las piezas con
//                                                    ESE ángulo de venta (y su producto) y para ESE perfil, los dos
//                                                    del estudio aprobado (lo comprueba el servidor). Sin ellos, como
//                                                    siempre: el lote escoge el ángulo solo.
//
// La pantalla del Estudio la lee al montarse (src/components/Estudio.jsx) y quita la búsqueda. Vive aparte porque el
// chunk del Estudio está en su tope: aquí sólo se lee la dirección; lo que se valida (la etapa, el nivel, el producto)
// lo valida el lote y el servidor.
// ============================================================

/**
 * El ángulo y el perfil pedidos por la dirección (`angulo=<producto>:<ángulo>`, `perfil=<nombre>`): sólo lo que venga
 * bien formado. → { productoId?, angulo?, perfil? }. Pura.
 */
function pedidoDelCuadro(q) {
  const [, productoId = "", angulo = ""] = /^([\w-]{1,60}):([\w-]{1,60})$/.exec(String(q.get("angulo") ?? "")) ?? [];
  const perfil = String(q.get("perfil") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return { ...(angulo ? { productoId, angulo } : {}), ...(perfil ? { perfil } : {}) };
}

/** Lo que el lote abre según la dirección: { alcance, … } o false. Pura. */
export function loteDeLaDireccion(q) {
  const lote = q?.get?.("lote");
  if (lote === "mes") return { alcance: "mes", mes: q.get("mes") ?? "" };
  if (lote !== "anuncios" && lote !== "pauta") return false;
  const etapa = String(q.get("etapa") ?? "").slice(0, 20);
  // Del cuadro persona × mensaje: el ángulo trae su producto (el lote lo abre con ése escogido).
  const { productoId: delAngulo = "", ...cuadro } = pedidoDelCuadro(q);
  if (lote === "anuncios") {
    const niveles = String(q.get("niveles") ?? "").split(",").map((n) => n.trim().slice(0, 20)).filter(Boolean).slice(0, 5);
    return {
      alcance: "anuncios",
      ...(etapa ? { pauta: { etapa } } : {}),
      cuantas: niveles.length ? Object.fromEntries(niveles.map((n) => [n, 3])) : null,
      productoId: delAngulo,
      indicacion: String(q.get("pide") ?? "").slice(0, 400),
      ...cuadro,
    };
  }
  if (lote !== "pauta") return false;
  const nivel = String(q.get("nivel") ?? "").slice(0, 20);
  const n = Math.max(1, Math.min(6, Math.floor(Number(q.get("n")) || 1)));
  // Varios niveles («inconsciente:2,problema:1»): cada pieza con el suyo.
  const varios = Object.fromEntries(String(q.get("niveles") ?? "").split(",").map((x) => x.split(":"))
    .map(([k, v]) => [String(k ?? "").trim().slice(0, 20), Math.max(0, Math.min(6, Math.floor(Number(v) || 0)))])
    .filter(([k, v]) => k && v > 0).slice(0, 5));
  const conVarios = Object.keys(varios).length > 0;
  return {
    alcance: "anuncios",
    pauta: { etapa, ...(nivel && !conVarios ? { nivel } : {}) },
    cuantas: conVarios ? varios : nivel ? { [nivel]: n } : null,
    productoId: delAngulo || String(q.get("producto") ?? "").slice(0, 60),
    indicacion: String(q.get("pide") ?? "").slice(0, 400),
    ...cuadro,
  };
}

/**
 * La búsqueda (`lote=anuncios&…`) que abre el lote de anuncios para un HUECO del cuadro persona × mensaje: los
 * `niveles` de consciencia (3 piezas de cada uno), el ángulo («<producto>:<ángulo>»), el perfil y la indicación.
 * Sin etapa: no se marcan «Va a pauta» solas (el cuadro no sabe en qué campaña irán). Pura.
 */
export function busquedaDelCuadro({ niveles = [], angulo = "", perfil = "", pide = "" } = {}) {
  const q = new URLSearchParams({ lote: "anuncios" });
  const ns = (Array.isArray(niveles) ? niveles : []).filter(Boolean);
  if (ns.length) q.set("niveles", ns.join(","));
  if (angulo) q.set("angulo", angulo);
  if (perfil) q.set("perfil", String(perfil).slice(0, 60));
  if (pide) q.set("pide", String(pide).slice(0, 400));
  return q.toString();
}

/**
 * La dirección del lote de los anuncios que faltan de una campaña del plan: `base` es la de Crear → Galería del
 * cliente (`construirRuta`), `faltan` el de la campaña ({ n, etapa, nivel, niveles?, productoId }) y `pide` la indicación para
 * toda la tanda (los tipos de arte que tocan y la diversidad). Pura.
 */
export function direccionDelLote(base, { n = 1, etapa = "", nivel = "", niveles = null, productoId = "" } = {}, pide = "") {
  const lista = Object.entries(niveles && typeof niveles === "object" ? niveles : {}).filter(([, v]) => v > 0);
  const q = lista.length > 1
    ? new URLSearchParams({ lote: "pauta", etapa, niveles: lista.map(([k, v]) => `${k}:${v}`).join(",") })
    : new URLSearchParams({ lote: "pauta", etapa, nivel: lista[0]?.[0] ?? nivel, n: String(lista[0]?.[1] ?? n) });
  if (productoId) q.set("producto", productoId);
  if (pide) q.set("pide", String(pide).slice(0, 400));
  return `${base}?${q}`;
}
