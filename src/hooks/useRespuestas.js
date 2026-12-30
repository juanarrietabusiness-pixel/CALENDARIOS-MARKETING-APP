// ============================================================
// Responder en el enlace del cliente: al instante, sin perder nada y con vuelta atrás
//
// Al tocar «aprobar» la pantalla cambia YA; la respuesta se guarda en este teléfono y se manda a los 5 segundos. Mientras,
// «Deshacer» la quita sin que la agencia se entere (mandarla y luego borrarla dejaría su aviso, su publicación programada
// y lo que aprende el cerebro). Si se va de la página o la esconde, se manda en ese momento. Sin señal se queda en la cola
// y se reintenta sola: cada 8 segundos, al volver la conexión y al abrir el enlace otra vez.
// ============================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { publico } from "../pages/aprobar/comun";
import { leerCola, guardarCola, siguientePeticion, seReintenta } from "../lib/respuestasCliente";

const PARA_DESHACER_MS = 5000;
const REINTENTO_MS = 8000;

export function useRespuestas(token, { onGuardada, onFallo, onRechazada }) {
  const [cola, setCola] = useState(() => leerCola(token));
  const [ultima, setUltima] = useState(null); // la que aún se puede deshacer: { n, texto, ids }
  const [sinSenal, setSinSenal] = useState(false);
  const actual = useRef(cola);
  const enviando = useRef(null);
  const reloj = useRef(null);
  const avisos = useRef({});
  avisos.current = { onGuardada, onFallo, onRechazada };

  const poner = useCallback((nueva) => {
    actual.current = nueva;
    guardarCola(token, nueva);
    setCola(nueva);
  }, [token]);

  /** Manda lo que toque (con `todo`, también lo que aún se podía deshacer). → true si la cola quedó vacía. */
  const enviar = useCallback((todo = false) => {
    if (enviando.current) return todo ? enviando.current.then(() => enviar(true)) : enviando.current;
    const vuelta = (async () => {
      clearTimeout(reloj.current);
      for (;;) {
        const ahora = Date.now();
        const x = actual.current.find((e) => todo || e.desde <= ahora);
        if (!x) break;
        setUltima((u) => (u?.n === x.n ? null : u));
        const p = siguientePeticion(x);
        try {
          const r = await publico(`/${encodeURIComponent(token)}${p.ruta}`, { method: "POST", body: JSON.stringify(p.cuerpo), keepalive: true });
          setSinSenal(false);
          avisos.current.onGuardada(x, p, r);
          poner(actual.current.flatMap((e) => (e.n !== x.n ? [e] : p.queda ? [{ ...p.queda, desde: 0 }] : [])));
        } catch (e) {
          if (seReintenta(e.estado)) {
            setSinSenal(true);
            reloj.current = setTimeout(() => enviar(), REINTENTO_MS);
            return false;
          }
          poner(actual.current.filter((y) => y.n !== x.n));
          avisos.current.onFallo(`No se pudo guardar tu respuesta (${e.message}).`);
          avisos.current.onRechazada();
        }
      }
      const falta = actual.current.reduce((m, e) => Math.min(m, e.desde), Infinity);
      if (falta < Infinity) reloj.current = setTimeout(() => enviar(), Math.max(50, falta - Date.now()));
      return actual.current.length === 0;
    })().finally(() => { enviando.current = null; });
    enviando.current = vuelta;
    return vuelta;
  }, [token, poner]);

  useEffect(() => {
    const ya = () => { void enviar(true); };
    const alEsconder = () => { if (document.visibilityState === "hidden") ya(); };
    if (actual.current.length) ya();
    window.addEventListener("online", ya);
    window.addEventListener("pagehide", ya);
    document.addEventListener("visibilitychange", alEsconder);
    return () => {
      clearTimeout(reloj.current);
      window.removeEventListener("online", ya);
      window.removeEventListener("pagehide", ya);
      document.removeEventListener("visibilitychange", alEsconder);
    };
  }, [enviar]);

  /** `estado`: "aprobado", "cambios" o null (sólo un comentario). `texto`: lo que se dice mientras se puede deshacer. */
  const responder = useCallback((ids, estado, { comentario = "", revisor, texto = "" }) => {
    const n = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const x = { n, ids, estado, comentario, revisor, fecha: new Date().toISOString(), desde: estado ? Date.now() + PARA_DESHACER_MS : 0 };
    // Responder otra vez a lo mismo antes de que salga lo anterior: vale lo último.
    const antes = actual.current.filter((e) => !(estado && e.estado && e.ids.length === 1 && ids.length === 1 && e.ids[0] === ids[0] && e.desde > Date.now()));
    poner([...antes, x]);
    if (estado) setUltima({ n, texto, ids });
    if (enviando.current) enviando.current.then(() => enviar());
    else void enviar();
  }, [poner, enviar]);

  const deshacer = useCallback(() => {
    const n = ultima?.n;
    setUltima(null);
    if (n) poner(actual.current.filter((e) => e.n !== n));
  }, [ultima, poner]);

  return { cola, ultima, sinSenal, responder, deshacer, enviarTodo: () => enviar(true) };
}
