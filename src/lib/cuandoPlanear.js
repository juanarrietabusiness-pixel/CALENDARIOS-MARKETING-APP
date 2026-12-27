// ============================================================
// «¿Qué días planeamos?» en palabras (puro): esta semana, la próxima, la quincena, el mes… → { desde, hasta }
// ============================================================

const dos = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
const dia = (f) => new Date(`${f}T12:00:00Z`);
const mas = (f, n) => { const d = dia(f); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const finDeMes = (y, m) => iso(new Date(Date.UTC(y, m + 1, 0, 12)));

/** Los rangos que se ofrecen hoy, en orden. `mes`: { year, month } si se abrió desde un mes del calendario. Pura. */
export function rangosParaPlanear(hoy, mes = null) {
  const [y, m, d] = hoy.split("-").map(Number);
  const dow = dia(hoy).getUTCDay();
  const domingo = mas(hoy, (7 - dow) % 7);
  const fin = finDeMes(y, m - 1);
  const lista = [
    // En domingo «esta semana» sería sólo hoy: se ofrece la que empieza mañana.
    ...(dow === 0 ? [] : [{ id: "semana", nombre: "Esta semana", desde: hoy, hasta: domingo }]),
    { id: "proxima", nombre: "La próxima semana", desde: mas(domingo, 1), hasta: mas(domingo, 7) },
    d <= 15 ? { id: "quincena", nombre: "Esta quincena", desde: hoy, hasta: `${hoy.slice(0, 8)}15` }
      : { id: "quincena", nombre: "La próxima quincena", desde: mas(fin, 1), hasta: mas(fin, 15) },
    { id: "mes", nombre: "Este mes", desde: hoy, hasta: fin },
    { id: "otro-mes", nombre: "El próximo mes", desde: mas(fin, 1), hasta: finDeMes(m === 12 ? y + 1 : y, m % 12) },
  ];
  if (!mes) return lista;
  const suyo = `${mes.year}-${dos(mes.month + 1)}`;
  if (suyo <= hoy.slice(0, 7) || lista.some((r) => r.id === "otro-mes" && r.desde.startsWith(suyo))) return lista;
  return [{ id: "abierto", nombre: "El mes que tienes abierto", desde: `${suyo}-01`, hasta: finDeMes(mes.year, mes.month) }, ...lista];
}

/** Con cuál se empieza: el del mes abierto, o la semana o el mes pedido (casi acabado, el siguiente). Pura. */
export function rangoInicial(rangos, hoy, que = "semana", mes = null) {
  const de = (id) => rangos.find((r) => r.id === id);
  if (de("abierto")) return "abierto";
  if (mes && `${mes.year}-${dos(mes.month + 1)}` > hoy.slice(0, 7)) return "otro-mes";
  if (que === "mes" || mes) return mas(hoy, 6) > de("mes").hasta ? "otro-mes" : "mes";
  return de("semana") && mas(hoy, 2) <= de("semana").hasta ? "semana" : "proxima";
}
