import { lazy, Suspense, useEffect, useState } from "react";
import Icon from "./Icon";
import ConectaClaude from "./ConectaClaude";
import LogoYColores from "./LogoYColores";
import Novedades from "./Novedades";
import { useConexionClaude } from "../lib/conexionClaude";
import { BotonAyuda } from "./Ayuda";
import { pedir } from "../lib/db";
import { navegar, slugsDeClientes } from "../lib/rutas";
import { MONTHS } from "../constants";
import { fechaEnZona } from "../lib/agenda";
import { zonaDelEspacio } from "../lib/zona";
import { apagada } from "../lib/sesionActual";
import "./InicioNegocio.css";

const HoyInicio = lazy(() => import("./HoyInicio"));
const PlanearNegocio = lazy(() => import("./PlanearNegocio"));
const CampanaProducto = lazy(() => import("./CampanaProducto"));

// ============================================================
// El inicio en MODO NEGOCIO (0095): una marca, seis pasos y SÓLO el que toca a la vista (D4 de docs/auditoria-interfaz-2026-12.md)
//
// Quien llega nuevo no ve una lista de clientes vacía sino su marca ya creada y qué hacer primero, de uno en uno: el
// paso que toca va abierto; los demás, en una línea que se abre al tocarla (y «Lo hago después» pasa al siguiente). Con los cuatro hechos quedan los atajos a Claude y el día de hoy.
// Lo que está hecho lo dice el servidor con lo que ya tiene (GET /api/primeros-pasos/<marca>), no un «marcar como hecho».
// ============================================================

const ATAJOS = [
  { id: "mi-primera-semana", icono: "list", titulo: "Lo de esta semana" },
  { id: "ideas-de-contenido", icono: "bulb", titulo: "Ideas de contenido" },
];

export default function InicioNegocio({ yo, clients = [], pulso = 0, onIr }) {
  const marca = clients[0];
  const id = marca.dbId || marca.id;
  const { lista: conexiones, conectado, releer } = useConexionClaude(pulso);
  const [estado, setEstado] = useState(null);
  const [vuelta, setVuelta] = useState(0);
  const [abierto, setAbierto] = useState(null); // el paso que la persona abrió; null: el que toca
  const [saltados, setSaltados] = useState([]); // «Lo hago después», mientras dure la visita
  const [planear, setPlanear] = useState(null); // «semana» o «mes», con el diálogo abierto
  const releerPasos = () => { setAbierto(null); setVuelta((n) => n + 1); };
  useEffect(() => {
    let vivo = true;
    pedir(`/primeros-pasos/${encodeURIComponent(id)}`).then((r) => vivo && setEstado({ ...(r.estado ?? {}), notas: r.notas, mesPlaneado: r.mesPlaneado }), () => vivo && setEstado({}));
    return () => { vivo = false; };
  }, [id, pulso, vuelta]);

  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: zonaDelEspacio() }).format(new Date()));
  const saludo = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
  const mes = MONTHS[Number(fechaEnZona().slice(5, 7)) - 1];

  const pasos = !estado || !conexiones ? [] : [
    {
      id: "claude", titulo: "Conecta tu Claude", hecho: conectado,
      texto: "Es quien va a planear, escribir y crear contigo. Una sola vez.",
      cuerpo: <ConectaClaude conectado={conectado} onReleer={releer} />,
    },
    {
      id: "marca", titulo: "Cuéntale de tu negocio", hecho: Boolean(marca?.esencial && Object.keys(marca.esencial).length >= 3) || Boolean(estado.ficha || estado.fichaTecnica || estado.notas),
      texto: "Siete preguntas cortas: cómo te encuentran, qué vendes, qué buscas y cómo hablas. Con eso, nada de lo que se crea se inventa.",
      cuerpo: (
        <div className="inicio-negocio-botones">
          <button type="button" className="btn btn-primary" onClick={() => onIr("marca", "esencial")}><Icon name="list" size={18} /> Llenar lo esencial</button>
          <button type="button" className="btn btn-secondary" onClick={() => navegar("/claude")}><Icon name="sparkles" size={18} /> Que Claude me pregunte</button>
        </div>
      ),
    },
    {
      id: "logo", titulo: "Tu logo y tus colores", hecho: Boolean(estado.logo),
      texto: "Sube tu logo: los colores salen solos y quedan en todas tus piezas.",
      cuerpo: <LogoYColores client={marca} titulo={false} lectura={Boolean(yo?.soloLectura)} onCambio={releerPasos} />,
    },
    {
      id: "fotos", titulo: "Lo que vendes, con sus fotos", hecho: estado.conFotos > 0,
      texto: "Cada producto con su precio y sus fotos reales: así las piezas muestran lo que de verdad vendes y a cuánto.",
      cuerpo: <button type="button" className="btn btn-primary" onClick={() => onIr("marca", "productos")}><Icon name="photo" size={18} /> Mis productos</button>,
    },
    {
      id: "redes", titulo: "Conecta tus redes", hecho: (estado.redes ?? []).length > 0,
      texto: "Para que lo que apruebes salga solo a su hora.",
      cuerpo: <button type="button" className="btn btn-primary" onClick={() => navegar("/ajustes#redes")}><Icon name="link" size={18} /> Conectar mis redes</button>,
    },
    {
      id: "mes", titulo: "Planea tu primer mes", hecho: Boolean(estado.mesPlaneado),
      texto: "Cuatro preguntas y tu calendario queda armado: qué días, qué tipo de publicación y a qué hora.",
      cuerpo: <button type="button" className="btn btn-primary" onClick={() => setPlanear("mes")}><Icon name="calendar" size={18} /> Planear mi mes</button>,
    },
  ];
  const siguiente = pasos.find((p) => !p.hecho && !saltados.includes(p.id)) ?? pasos.find((p) => !p.hecho);
  const visible = abierto ?? siguiente?.id;
  const saltar = (p) => { setSaltados((s) => [...s, p.id]); setAbierto(null); };
  const hechos = pasos.filter((p) => p.hecho).length;

  return (
    <div className="inicio-negocio">
      <Novedades />
      <div className="page-header">
        <h1 className="page-title">{saludo}{yo?.nombre ? `, ${yo.nombre.split(" ")[0]}` : ""}</h1>
        <p className="page-meta">{marca.name} · {mes}</p>
      </div>

      {pasos.length === 0 && <p role="status" className="hint">Cargando…</p>}
      {siguiente && (
        <section className="card inicio-negocio-pasos" aria-labelledby="inicio-pasos">
          <h2 id="inicio-pasos">{hechos === 0 ? "Bienvenido. Empecemos" : "Para empezar"} <span className="hint">{hechos} de {pasos.length}</span></h2>
          <div className="inicio-negocio-barra" role="progressbar" aria-label="Pasos hechos" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechos}>
            <span style={{ width: `${Math.round((hechos / pasos.length) * 100)}%` }} />
          </div>
          {hechos === 0 && <p className="hint inicio-negocio-que">Aquí planeas, creas y publicas el contenido de tu negocio, con tu Claude haciendo el trabajo. Son seis pasos cortos, de uno en uno.</p>}
          {(() => {
            const p = pasos.find((x) => x.id === visible) ?? siguiente;
            return (
              <div className="inicio-negocio-ahora">
                <p className="inicio-negocio-n">Paso {pasos.indexOf(p) + 1}{p.hecho ? " · hecho" : ""}</p>
                <h3>{p.titulo}</h3>
                <p className="hint">{p.texto}</p>
                {p.cuerpo}
                {!p.hecho && p === siguiente && pasos.some((x) => !x.hecho && x !== p) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => saltar(p)}>Lo hago después</button>}
              </div>
            );
          })()}
          <details className="inicio-negocio-todos">
            <summary>Ver los {pasos.length} pasos</summary>
          <ol>
            {pasos.map((p, i) => (
              <li key={p.id} data-hecho={p.hecho || undefined} aria-current={p === siguiente ? "step" : undefined}>
                <span className="inicio-negocio-marca" aria-hidden="true">{p.hecho ? <Icon name="check" size={16} /> : i + 1}</span>
                <button type="button" className="inicio-negocio-paso" aria-pressed={visible === p.id} onClick={() => setAbierto(p.id)}>
                  <span>{p.titulo}{p.hecho && <span className="sr-only"> (hecho)</span>}</span>
                  <Icon name="chevronRight" size={16} />
                </button>
              </li>
            ))}
          </ol>
          </details>
        </section>
      )}

      {/* Un solo «Planear»: el diálogo pregunta si la semana, la quincena o el mes (D3). Mientras quedan pasos, es un botón discreto. */}
      {!yo?.soloLectura && pasos.length > 0 && (
        <button type="button" className={siguiente ? "btn btn-secondary" : "btn btn-primary inicio-negocio-planear"} onClick={() => setPlanear("semana")}>
          <Icon name="calendar" size={18} /> Planear mis publicaciones
        </button>
      )}

      {/* Contenido para pauta de UN producto (entrega 5): sólo cuando ya no quedan pasos y los anuncios no están apagados. */}
      {!yo?.soloLectura && pasos.length > 0 && !siguiente && !apagada("anuncios") && (
        <button type="button" className="btn btn-secondary" onClick={() => setPlanear("campana")}>
          <Icon name="megaphone" size={18} /> Campaña de un producto
        </button>
      )}

      {pasos.length > 0 && conectado && !siguiente && (
        <section aria-labelledby="inicio-atajos">
          <h2 id="inicio-atajos" className="label">Pídeselo a Claude</h2>
          <div className="inicio-negocio-atajos">
            {ATAJOS.map((a) => (
              <button key={a.id} type="button" className="card" onClick={() => navegar(`/claude?accion=${a.id}`)}>
                <Icon name={a.icono} size={20} /> <span>{a.titulo}</span>
              </button>
            ))}
            <button type="button" className="card" onClick={() => navegar("/claude")}><Icon name="more" size={20} /> <span>Ver todo</span></button>
          </div>
        </section>
      )}

      {planear && (
        <Suspense fallback={null}>
          {planear === "campana"
            ? <CampanaProducto client={marca} slug={slugsDeClientes(clients).get(id) ?? id} onCerrar={() => setPlanear(null)} />
            : <PlanearNegocio client={marca} slug={slugsDeClientes(clients).get(id) ?? id} que={planear} onCerrar={() => { setPlanear(null); releerPasos(); }} />}
        </Suspense>
      )}
      {/* Las tareas, cuando ya no queda nada por montar (o ya planeó): antes eran una tercera cosa compitiendo con el paso. */}
      {pasos.length > 0 && (!siguiente || estado?.mesPlaneado) && <Suspense fallback={null}><HoyInicio clients={clients} yo={yo} pulso={pulso} /></Suspense>}
      <BotonAyuda etiqueta="¿Dudas? Escríbenos" texto={`Hola, soy de ${marca.name}. Tengo una duda con mi calendario.`} />
    </div>
  );
}
