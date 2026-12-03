import { useState, useEffect, useCallback, useId } from "react";
import Icon from "./Icon";
import * as db from "../lib/db";

// ============================================================
// Ajustes → Integraciones → Instagram por PostPeer
//
// LA EXCEPCIÓN (3-dic-2026, decisión de Juan): Meta sólo deja ver un
// Instagram a través de su página de Facebook, y hay clientes que no
// tienen página (COMUNIDAD, @comunidad_cec). Su Instagram se conecta en
// PostPeer (Instagram Login, sin página) y aquí sólo se VINCULA al
// cliente. Los demás siguen por Meta: esta sección sólo enseña los
// clientes sin un Instagram de Meta asignado.
//
// Por PostPeer no hay primer comentario, ni cifras, ni Bandeja.
// ============================================================

export default function SeccionInstagramPostPeer({ clients = [], pulso = 0 }) {
  const ids = useId();
  const [estado, setEstado] = useState(null);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [trabajando, setTrabajando] = useState("");
  // Por cliente: el id de la cuenta de Instagram en PostPeer (si hay varias).
  const [idPostPeer, setIdPostPeer] = useState({});
  const [verTodos, setVerTodos] = useState(false);

  const cargar = useCallback(() => {
    db.estadoRedes().then(setEstado).catch((e) => setFallo(e.message));
  }, []);
  useEffect(() => { cargar(); }, [cargar, pulso]);

  const hacer = async (clave, accion, ok = "") => {
    setTrabajando(clave);
    setFallo("");
    setAviso("");
    try {
      await accion();
      if (ok) setAviso(ok);
      cargar();
    } catch (e) {
      setFallo(e.message);
    } finally {
      setTrabajando("");
    }
  };

  // La misma llave que TikTok y YouTube por PostPeer.
  const configurado = Boolean(estado?.tiktok?.configurado);
  const instagram = (estado?.cuentas ?? []).filter((c) => c.red === "instagram" && c.clientId);
  const deCliente = (id) => instagram.find((x) => x.clientId === id);
  const vinculadas = instagram.filter((c) => c.via === "postpeer");
  // Los candidatos: quien no tiene Instagram por Meta (o ya lo tiene por PostPeer). Con «ver todos», cualquiera.
  const lista = clients.filter((c) => {
    const cuenta = deCliente(c.dbId || c.id);
    return verTodos || !cuenta || cuenta.via === "postpeer";
  });

  const vincular = (c) => {
    const id = c.dbId || c.id;
    const accountId = String(idPostPeer[id] ?? "").trim() || null;
    return hacer(`pp-${id}`, () => db.vincularPostPeer(id, { accountId, red: "instagram" }),
      `El Instagram de ${c.name} quedó vinculado por PostPeer: sus publicaciones de Instagram salen por ahí.`);
  };

  return (
    <div className="integracion">
      <div className="integracion-cabecera">
        <span className="integracion-icono" aria-hidden="true"><Icon name="link" size={22} /></span>
        <div style={{ flex: 1, minWidth: "min(200px, 100%)" }}>
          <p style={{ fontWeight: 600, fontSize: "var(--fs-sm)" }}>Instagram por PostPeer</p>
          <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)" }}>
            La excepción para un Instagram sin página de Facebook, que Meta no deja ver. Los demás siguen por Meta.
          </p>
        </div>
        {estado && (
          <span className={`badge ${vinculadas.length ? "badge-ok" : ""}`} data-estado={vinculadas.length ? "ok" : configurado ? "pendiente" : "sin-configurar"}>
            {vinculadas.length ? `${vinculadas.length} vinculado${vinculadas.length > 1 ? "s" : ""}` : configurado ? "Ninguno" : "Pendiente de configurar"}
          </span>
        )}
      </div>

      <div role="status" aria-live="polite">
        {aviso && <p className="notice notice-ok">{aviso}</p>}
      </div>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}

      {estado && !configurado && (
        <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)" }}>Falta POSTPEER_API_KEY en el Worker (la misma de TikTok).</p>
      )}
      {configurado && (
        <>
          <p style={{ fontSize: "var(--fs-2xs)", color: "var(--text-dim)" }}>
            Conecta el Instagram dentro de PostPeer (tiene que ser una cuenta profesional; las historias, de empresa) y vincúlalo
            aquí al cliente. Si PostPeer tiene varios Instagram, pega el id del bueno (lo enseña su panel). Por PostPeer no se pone
            el primer comentario, y sus cifras y su Bandeja no se leen.
          </p>
          <ul className="cuentas-sociales" aria-label="Instagram por PostPeer de cada cliente">
            {lista.map((c) => {
              const id = c.dbId || c.id;
              const cuenta = deCliente(id);
              const porPostPeer = cuenta?.via === "postpeer";
              return (
                <li key={c.id} className="youtube-fila">
                  <span className="cuentas-sociales-nombre">
                    <strong>{c.name}</strong>
                    <span> · {porPostPeer ? `por PostPeer: ${cuenta.usuario ? `@${String(cuenta.usuario).replace(/^@/, "")}` : cuenta.nombre || cuenta.externoId}` : cuenta ? "por Meta" : "sin Instagram"}</span>
                  </span>
                  <label className="sr-only" htmlFor={`${ids}-id-${c.id}`}>Id del Instagram de {c.name} en PostPeer (opcional)</label>
                  <input id={`${ids}-id-${c.id}`} className="input cuentas-sociales-cliente" placeholder="id en PostPeer (opcional)" value={idPostPeer[id] ?? ""}
                    onChange={(e) => setIdPostPeer((x) => ({ ...x, [id]: e.target.value }))} disabled={!!trabajando} />
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando} onClick={() => vincular(c)}>
                    {trabajando === `pp-${id}` ? "Vinculando…" : porPostPeer ? "Volver a vincular" : "Vincular por PostPeer"}
                  </button>
                  {porPostPeer && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!trabajando}
                      onClick={() => hacer(`q-${id}`, () => db.desvincularPostPeer(cuenta.id), `El Instagram de ${c.name} ya no sale por PostPeer.`)}>
                      {trabajando === `q-${id}` ? "Quitando…" : "Quitar"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={verTodos} onClick={() => setVerTodos((v) => !v)}>
            {verTodos ? "Sólo los que no tienen Instagram por Meta" : "Ver también los que van por Meta"}
          </button>
        </>
      )}
    </div>
  );
}
