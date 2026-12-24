import { useCallback, useEffect, useId, useState } from "react";
import Icon from "./Icon";
import { BotonAvisar } from "./Ayuda";
import * as db from "../lib/db";
import "./RedesEmpresa.css";

// ============================================================
// «Tus redes» de una EMPRESA de la plataforma (0095)
//
// Sustituye en Ajustes a las cinco secciones de la agencia (Meta, Instagram por PostPeer, TikTok, YouTube y Scrape
// Creators): ésas cuentan cómo se crea una app de Meta o se pone un secreto en Cloudflare, que no es cosa suya.
//
//   · Facebook e Instagram: comparte sus cuentas con el portafolio de Juancito Ads (como socio, en Meta) y avisa con un
//     botón; las cuentas llegan desde /plataforma y, con una sola marca, quedan puestas solas.
//   · TikTok, YouTube e Instagram sin página: da el permiso él mismo, sin contraseñas (por PostPeer, sin nombrarlo).
//     El perfil lo guarda el servidor: desde aquí no se manda ni se pega ningún id.
// ============================================================

const DIRECTAS = [
  { red: "tiktok", nombre: "TikTok", icono: "video", pista: "Entra con el TikTok de tu marca." },
  { red: "youtube", nombre: "YouTube", icono: "play", pista: "Entra con la cuenta de Google de tu canal." },
  { red: "instagram", nombre: "Instagram sin página de Facebook", icono: "photo", pista: "Sólo si tu Instagram profesional no tiene página de Facebook." },
];
const NOMBRE = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

export default function RedesEmpresa({ clients = [], pulso = 0 }) {
  const ids = useId();
  const [estado, setEstado] = useState(null);
  const [marca, setMarca] = useState("");
  const [enCurso, setEnCurso] = useState({});
  const [trabajando, setTrabajando] = useState("");
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [quitar, setQuitar] = useState("");

  const cargar = useCallback(() => db.estadoRedes().then(setEstado).catch((e) => setFallo(e.message)), []);
  useEffect(() => { void cargar(); }, [cargar, pulso]);

  const elegida = clients.find((c) => (c.dbId || c.id) === marca) ?? clients[0] ?? null;
  const id = elegida ? elegida.dbId || elegida.id : null;
  const cuentas = estado?.cuentas ?? [];
  const suyas = cuentas.filter((c) => c.clientId === id);
  const sueltas = cuentas.filter((c) => !c.clientId && (c.red === "facebook" || c.red === "instagram"));

  const hacer = async (clave, accion, ok = "") => {
    setTrabajando(clave);
    setFallo("");
    setAviso("");
    let r = null;
    try {
      r = await accion();
      if (ok) setAviso(ok);
      await cargar();
    } catch (e) {
      setFallo(e.message);
    }
    setTrabajando("");
    return r;
  };
  const llave = (red) => `${id}:${red}`;
  const pedirPermiso = async (red) => {
    const r = await hacer(`c-${red}`, () => db.conectarPostPeer(id, null, red));
    if (r?.url) setEnCurso((p) => ({ ...p, [llave(red)]: r.url }));
  };
  const terminar = async (red) => {
    const r = await hacer(`v-${red}`, () => db.vincularPostPeer(id, { red }), `Tu ${NOMBRE[red]} quedó conectado.`);
    if (r) setEnCurso((p) => { const n = { ...p }; delete n[llave(red)]; return n; });
  };

  const conMeta = suyas.some((c) => (c.red === "facebook" || c.red === "instagram") && c.via !== "postpeer");

  return (
    <div className="redes-empresa">
      {clients.length > 1 && (
        <div className="field" style={{ maxWidth: 360 }}>
          <label className="label" htmlFor={`${ids}-m`}>Marca</label>
          <select id={`${ids}-m`} className="input" value={id ?? ""} onChange={(e) => setMarca(e.target.value)}>
            {clients.map((c) => <option key={c.id} value={c.dbId || c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <div role="status" aria-live="polite">{aviso && <p className="notice notice-ok">{aviso}</p>}</div>
      {fallo && <p role="alert" className="notice notice-error">{fallo}</p>}
      {!estado && !fallo && <p role="status" className="hint">Mirando tus redes…</p>}

      {estado && suyas.length > 0 && (
        <ul className="redes-empresa-lista" aria-label="Redes conectadas">
          {suyas.map((c) => (
            <li key={c.id}>
              <Icon name="checkCircle" size={18} />
              <span><strong>{NOMBRE[c.red] ?? c.red}</strong> · {c.usuario ? `@${String(c.usuario).replace(/^@/, "")}` : c.nombre || "conectada"}</span>
              {c.via === "postpeer" && (
                <button type="button" className="btn btn-ghost btn-sm" disabled={!!trabajando}
                  onClick={() => (quitar === c.id ? (setQuitar(""), hacer(`q-${c.id}`, () => db.desvincularPostPeer(c.id), "Quitada.")) : setQuitar(c.id))}>
                  {quitar === c.id ? "¿Seguro?" : "Quitar"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {estado && sueltas.length > 0 && clients.length > 1 && (
        <div>
          <p className="label">Ya llegaron: di de qué marca es cada una</p>
          <ul className="redes-empresa-lista">
            {sueltas.map((c) => (
              <li key={c.id}>
                <span><strong>{NOMBRE[c.red]}</strong> · {c.usuario ? `@${c.usuario}` : c.nombre}</span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando}
                  onClick={() => hacer(`a-${c.id}`, () => db.asignarCuenta(c.id, id), `Puesta en ${elegida.name}.`)}>
                  Es de {elegida?.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {estado && !conMeta && (
        <section className="redes-empresa-red" aria-labelledby={`${ids}-meta`}>
          <h3 id={`${ids}-meta`}><Icon name="link" size={18} /> Facebook, Instagram y tus anuncios</h3>
          <p className="hint">Nos das permiso desde Meta, sin contraseñas, y lo puedes quitar cuando quieras.</p>
          <ol>
            <li>Entra en <a href="https://business.facebook.com/settings/partners" target="_blank" rel="noopener noreferrer">Meta Business Suite → Configuración → Socios</a> con el Facebook que administra tu página.</li>
            <li>
              Pulsa <strong>Añadir → Dar acceso a un socio a tus activos</strong> y escribe el identificador de Juancito Ads
              {estado.portafolio ? <>: <code>{estado.portafolio}</code></> : " (pídenoslo si no lo tienes)"}.
            </li>
            <li>Marca tu <strong>página</strong>, tu <strong>Instagram</strong> y, si haces anuncios, tu <strong>cuenta publicitaria</strong>, con acceso para crear contenido y ver resultados.</li>
            <li>Avísanos con este botón y te las conectamos.</li>
          </ol>
          <BotonAvisar motivo="redes">Ya las compartí: avisar a Juancito Ads</BotonAvisar>
        </section>
      )}

      {estado && !estado.tiktok?.configurado && <p className="hint">TikTok y YouTube todavía no se pueden conectar desde aquí.</p>}
      {estado?.tiktok?.configurado && id && DIRECTAS.filter((d) => !suyas.some((c) => c.red === d.red)).map((d) => {
        const url = enCurso[llave(d.red)];
        return (
          <section key={d.red} className="redes-empresa-red" aria-labelledby={`${ids}-${d.red}`}>
            <h3 id={`${ids}-${d.red}`}><Icon name={d.icono} size={18} /> {d.nombre}</h3>
            <p className="hint">{d.pista}</p>
            {!url ? (
              <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando} onClick={() => pedirPermiso(d.red)}>
                {trabajando === `c-${d.red}` ? "Preparando…" : `Conectar ${NOMBRE[d.red]}`}
              </button>
            ) : (
              <div className="redes-empresa-pasos">
                <a className="btn btn-primary btn-sm" href={url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} /> 1. Abrir y dar el permiso</a>
                <button type="button" className="btn btn-secondary btn-sm" disabled={!!trabajando} onClick={() => terminar(d.red)}>
                  {trabajando === `v-${d.red}` ? "Comprobando…" : "2. Ya lo di"}
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
