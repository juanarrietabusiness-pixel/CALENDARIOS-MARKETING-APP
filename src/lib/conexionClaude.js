import { useCallback, useEffect, useState } from "react";
import { mcpConexiones } from "./db";

/** Mis conexiones: → { lista: null mientras se lee, conectado, releer }. */
export function useConexionClaude(pulso = 0) {
  const [lista, setLista] = useState(null);
  const releer = useCallback(() => mcpConexiones().then(setLista).catch(() => setLista((l) => l ?? [])), []);
  useEffect(() => { void releer(); }, [releer, pulso]);
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === "visible") void releer(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [releer]);
  return { lista, conectado: Boolean(lista?.some((c) => c.persona === "tú")), releer };
}
