import { useEffect, useId, useState } from "react";
import "./Plataforma.css";
import logoMark from "../assets/logo-mark.png";
import CampoPais from "../components/CampoPais";
import { BotonAyuda } from "../components/Ayuda";
import { leerPuerta, pedirContrasena, pedirCuenta } from "../lib/ayudaApi";
import { PAIS_POR_DEFECTO, deEsteEquipo, zonasDe } from "../lib/paises";
import { precioDelPlan, resumenDelPlan } from "../lib/planes";

/**
 * Sin sesión (0098): `/registro`, crear la cuenta uno mismo, y `/olvide`, pedir otra contraseña. Las dos acaban igual: un
 * correo con un enlace, que es lo que comprueba de quién es la cuenta. Apagadas mientras no se configure en /plataforma:
 * la página lo dice y da el WhatsApp.
 */
export default function Registro({ olvide = false }) {
  const ids = useId();
  const [puerta, setPuerta] = useState(null);
  const [email, setEmail] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [plan, setPlan] = useState("");
  const [sitio, setSitio] = useState(() => { const s = deEsteEquipo(); const pais = s.pais || PAIS_POR_DEFECTO; return { pais, zona: s.zona || zonasDe(pais)[0] }; });
  const [trampa, setTrampa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    leerPuerta().then((p) => { if (vivo) { setPuerta(p); setPlan(p.planes?.[0]?.id ?? ""); } });
    return () => { vivo = false; };
  }, []);

  const enviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setError("Escribe tu correo completo."); return; }
    if (!olvide && !empresa.trim()) { setError("Escribe el nombre de tu negocio."); return; }
    setError("");
    setEnviando(true);
    try {
      if (olvide) await pedirContrasena(email.trim());
      else await pedirCuenta({ email: email.trim(), empresa: empresa.trim(), plan, ...sitio, sitio: trampa });
      setEnviado(true);
    } catch (err) { setError(err.message); }
    setEnviando(false);
  };

  const abierta = olvide ? puerta?.correo : puerta?.registro;
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "calc(var(--sp-5) + var(--safe-top)) var(--sp-5) calc(var(--sp-5) + var(--safe-bottom))", background: "var(--bg)" }}>
      <main style={{ width: "100%", maxWidth: 460, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius-lg)", boxShadow: "var(--elev-2)", padding: "var(--sp-6) var(--sp-5)" }}>
        <img src={logoMark} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: "contain", margin: "0 auto var(--sp-3)", display: "block" }} />
        <h1 style={{ fontSize: "var(--fs-lg)", marginBottom: "var(--sp-4)", textAlign: "center" }}>{olvide ? "Pon otra contraseña" : "Crea tu cuenta"}</h1>

        {!puerta && <p role="status" className="hint" style={{ textAlign: "center" }}>Cargando…</p>}
        {puerta && !abierta && (
          <div style={{ textAlign: "center" }}>
            <p style={{ marginBottom: "var(--sp-4)" }}>{olvide ? "Escríbenos y te mandamos un enlace para poner otra." : "Por ahora las cuentas las damos nosotros. Escríbenos y te mandamos tu enlace."}</p>
            <BotonAyuda className="btn btn-primary" sinNumero={olvide ? "Pídesela a quien te dio tu cuenta." : "Escríbele a quien te habló del calendario."}
              texto={olvide ? "Hola, olvidé la contraseña de mi calendario. ¿Me ayudas?" : "Hola, quiero una cuenta en el calendario."} />
          </div>
        )}
        <div role="status" aria-live="polite">
          {enviado && (
            <div className="notice notice-ok" style={{ display: "block" }}>
              <p><strong>Mira tu correo.</strong></p>
              <p>{olvide ? `Si hay una cuenta con ${email.trim()}, te llegó un enlace para poner otra contraseña. Vale un día.` : `Te mandamos un enlace a ${email.trim()} para confirmar que es tuyo y entrar. Vale una semana.`} Si no lo ves, busca en correo no deseado.</p>
            </div>
          )}
        </div>
        {abierta && !enviado && (
          <form onSubmit={enviar} noValidate>
            {!olvide && (
              <div className="field">
                <label className="label" htmlFor={`${ids}-n`}>Tu negocio</label>
                <input id={`${ids}-n`} className="input" autoComplete="organization" maxLength={80} required value={empresa} onChange={(e) => setEmpresa(e.target.value)} />
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor={`${ids}-e`}>Tu correo</label>
              <input id={`${ids}-e`} className="input" type="email" autoComplete="email" autoCapitalize="none" spellCheck="false" required value={email}
                aria-invalid={error ? "true" : undefined} aria-describedby={error ? `${ids}-x` : undefined} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {!olvide && <CampoPais {...sitio} onChange={setSitio} etiqueta="¿En qué país está tu negocio?" />}
            {!olvide && puerta.planes.length > 0 && (
              <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 var(--sp-4)" }}>
                <legend className="label">Tu plan</legend>
                {puerta.planes.map((p) => (
                  <label key={p.id} className="plataforma-check" style={{ alignItems: "flex-start", padding: "var(--sp-2) 0", minHeight: "var(--tap)" }}>
                    <input type="radio" name={`${ids}-plan`} checked={plan === p.id} onChange={() => setPlan(p.id)} />
                    <span><strong>{p.nombre}</strong> · {precioDelPlan(p)}{p.precio > 0 && puerta.diasPrueba > 0 ? ` · ${puerta.diasPrueba} días de prueba` : ""}<br /><span className="hint">{p.descripcion || resumenDelPlan(p)}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            {/* La trampa para robots: fuera de la vista y del teclado. */}
            <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
              <label htmlFor={`${ids}-s`}>No escribas aquí</label>
              <input id={`${ids}-s`} type="text" tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} />
            </div>
            {error && <p id={`${ids}-x`} role="alert" className="notice notice-error" style={{ display: "block" }}>{error}</p>}
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={enviando}>{enviando ? "Mandando…" : olvide ? "Mandarme el enlace" : "Crear mi cuenta"}</button>
            {!olvide && <p className="hint" style={{ marginTop: "var(--sp-3)", textAlign: "center" }}>Al crearla aceptas los <a href="/terminos">términos</a> y la <a href="/privacidad">privacidad</a>.</p>}
          </form>
        )}
        <p style={{ marginTop: "var(--sp-4)", textAlign: "center" }}><a className="btn btn-ghost btn-sm" href="/">Ya tengo cuenta: entrar</a></p>
      </main>
    </div>
  );
}
