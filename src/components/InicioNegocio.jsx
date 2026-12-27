import { lazy, Suspense, useEffect, useState } from "react";
import Icon from "./Icon";
import ConectaClaude from "./ConectaClaude";
import LogoYColores from "./LogoYColores";
import { useConexionClaude } from "../lib/conexionClaude";
import { BotonAyuda } from "./Ayuda";
import { pedir } from "../lib/db";
import { navegar, slugsDeClientes } from "../lib/rutas";
import { MONTHS } from "../constants";
import { fechaEnZona } from "../lib/agenda";
import { zonaDelEspacio } from "../lib/zona";
import "./InicioNegocio.css";

const HoyInicio = lazy(() => import("./HoyInicio"));
const PlanearNegocio = lazy(() => import("./PlanearNegocio"));

// ============================================================
// El inicio en MODO NEGOCIO (0095): una marca, cuatro pasos y lo siguiente que toca
//
// Quien llega nuevo no ve una lista de clientes vacía sino su marca ya creada y qué hacer primero, de uno en uno: el
// paso que toca va abierto; los demás, en una línea que se abre al tocarla (y «Lo hago después» pasa al siguiente). Con los cuatro hechos quedan los atajos a Claude y el día de hoy.
// Lo que está hecho lo dice el servidor con lo que ya tiene (GET /api/primeros-pasos/<marca>), no un «marcar como hecho».
// ============================================================

const ATAJOS = [
  { id: "contenido-de-la-semana", icono: "list", titulo: "Lo de esta semana" },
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
      id: "marca", titulo: "Cuéntale de tu negocio", hecho: Boolean(estado.ficha || estado.fichaTecnica || estado.notas),
      texto: "Qué vendes, a quién y cómo hablas. Claude te pregunta y lo guarda, o lo escribes tú.",
      cuerpo: (
        <div className="inicio-negocio-botones">
          <button type="button" className="btn btn-primary" onClick={() => navegar("/claude")}><Icon name="sparkles" size={18} /> Que Claude me pregunte</button>
          <button type="button" className="btn btn-secondary" onClick={() => onIr("marca", "ficha")}>Escribirlo yo</button>
        </div>
      ),
    },
    {
      id: "logo", titulo: "Tu logo y tus colores", hecho: Boolean(estado.logo),
      texto: "Sube tu logo: los colores salen solos y quedan en todas tus piezas.",
      cuerpo: <LogoYColores client={marca} titulo={false} lectura={Boolean(yo?.soloLectura)} onCambio={releerPasos} />,
    },
    {
      id: "fotos", titulo: "Las fotos de lo que vendes", hecho: estado.conFotos > 0,
      texto: "Con tus fotos reales, las piezas muestran lo que de verdad vendes.",
      cuerpo: <button type="button" className="btn btn-primary" onClick={() => onIr("marca", "cerebro", "mercado=catalogo")}><Icon name="photo" size={18} /> Mis productos y fotos</button>,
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
      <div className="page-header">
        <h1 className="page-title">{saludo}{yo?.nombre ? `, ${yo.nombre.split(" ")[0]}` : ""}</h1>
        <p className="page-meta">{marca.name} · {mes}</p>
      </div>

      {pasos.length === 0 && <p role="status" className="hint">Cargando…</p>}
      {siguiente && (
        <section className="card inicio-negocio-pasos" aria-labelledby="inicio-pasos">
          <h2 id="inicio-pasos">Para empezar <span className="hint">{hechos} de {pasos.length}</span></h2>
          <ol>
            {pasos.map((p, i) => (
              <li key={p.id} data-hecho={p.hecho || undefined} aria-current={p === siguiente ? "step" : undefined}>
                <span className="inicio-negocio-marca" aria-hidden="true">{p.hecho ? <Icon name="check" size={16} /> : i + 1}</span>
                <div>
                  <h3>
                    <button type="button" className="inicio-negocio-paso" aria-expanded={visible === p.id} aria-controls={`inicio-paso-${p.id}`}
                      onClick={() => setAbierto(visible === p.id ? "" : p.id)}>
                      <span>{p.titulo}{p.hecho && <span className="sr-only"> (hecho)</span>}</span>
                      <Icon name={visible === p.id ? "chevronDown" : "chevronRight"} size={16} />
                    </button>
                  </h3>
                  <div id={`inicio-paso-${p.id}`} className="inicio-negocio-cuerpo" hidden={visible !== p.id}>
                    {visible === p.id && (
                      <>
                        <p className="hint">{p.texto}</p>
                        {p.cuerpo}
                        {!p.hecho && p === siguiente && i < pasos.length - 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => saltar(p)}>Lo hago después</button>}
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {!yo?.soloLectura && (
        <div className="inicio-negocio-atajos">
          <button type="button" className="card" onClick={() => setPlanear("semana")}><Icon name="list" size={20} /> <span>Planear mi semana</span></button>
          <button type="button" className="card" onClick={() => setPlanear("mes")}><Icon name="calendar" size={20} /> <span>Planear mi mes</span></button>
        </div>
      )}

      {pasos.length > 0 && conectado && (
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
          <PlanearNegocio client={marca} slug={slugsDeClientes(clients).get(id) ?? id} que={planear} onCerrar={() => { setPlanear(null); releerPasos(); }} />
        </Suspense>
      )}
      <Suspense fallback={null}><HoyInicio clients={clients} yo={yo} pulso={pulso} /></Suspense>
      <BotonAyuda etiqueta="¿Dudas? Escríbenos" texto={`Hola, soy de ${marca.name}. Tengo una duda con mi calendario.`} />
    </div>
  );
}
