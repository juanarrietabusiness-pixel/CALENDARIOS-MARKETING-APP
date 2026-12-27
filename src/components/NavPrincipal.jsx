import Icon from "./Icon";
import ContadorAtrasadas from "./ContadorAtrasadas";
import ContadorFallidas from "./ContadorFallidas";
import ContadorBandeja from "./ContadorBandeja";
import { navegar } from "../lib/rutas";
import { useState } from "react";
import { apagada, modoNegocio } from "../lib/sesionActual";

// ============================================================
// Las secciones de la aplicación
//
// Antes eran iconos sueltos en la cabecera —Mi día y Equipo— y Ajustes
// no existía: la IA estaba al fondo de Equipo. Ahora son una lista con
// nombre, arriba de la barra lateral y del cajón del móvil.
//
// Fase 7 (docs/propuesta-lo-mejor-y-creacion.md): Inicio · Mi día · Lo mejor · Producción · Bandeja · Resultados ·
// Anuncios · Auditorías, y aparte lo del espacio (Equipo, Ajustes). «Producción» es la página Programación de antes
// —lo que está por producir y la cola— y «Anuncios» lleva dentro la Biblioteca, como pestaña: `/programacion` y
// `/biblioteca` siguen abriendo lo suyo, y marcan su sección.
// ============================================================

const SECCIONES = [
  { vista: "panel", ruta: "/", nombre: "Inicio", icono: "home" },
  { vista: "tareas", ruta: "/tareas", nombre: "Mi día", icono: "clipboardCheck", contador: true },
  { vista: "lo-mejor", ruta: "/lo-mejor", nombre: "Lo mejor", icono: "trending" },
  // La galería de lo que se le pide a Claude con un toque.
  { vista: "claude", ruta: "/claude", nombre: "Crear con Claude", icono: "sparkles" },
  { vista: "programacion", ruta: "/produccion", nombre: "Producción", icono: "clock", fallidas: true },
  { vista: "bandeja", ruta: "/bandeja", nombre: "Bandeja", icono: "inbox", bandeja: true },
  { vista: "resultados", ruta: "/resultados", nombre: "Resultados", icono: "chart" },
  { vista: "anuncios", ruta: "/anuncios", nombre: "Anuncios", icono: "megaphone", tambien: ["campanas", "biblioteca", "plan-campanas"], funcion: "anuncios" },
  { vista: "auditorias", ruta: "/auditorias", nombre: "Auditorías", icono: "search" },
];
const DEL_ESPACIO = [
  { vista: "equipo", ruta: "/equipo", nombre: "Equipo", icono: "users" },
  { vista: "ajustes", ruta: "/ajustes", nombre: "Ajustes", icono: "settings" },
];

/**
 * El menú en MODO NEGOCIO (0095): lo de todos los días de UNA marca. Lo demás sigue estando, en «Ver todo».
 * `marca`: el slug de su marca.
 */
const deNegocio = (marca) => [
  SECCIONES[0],
  { vista: "marca-calendario", ruta: `/cliente/${marca}`, nombre: "Calendario", icono: "calendar", pestana: "calendario" },
  { vista: "claude", ruta: "/claude", nombre: "Crear con Claude", icono: "sparkles" },
  { vista: "marca-ideas", ruta: `/cliente/${marca}/referencias`, nombre: "Ideas", icono: "bulb", pestana: "referencias" },
  { vista: "marca-marca", ruta: `/cliente/${marca}/marca`, nombre: "Mi marca", icono: "palette", pestana: "marca" },
  { vista: "marca-resultados", ruta: `/cliente/${marca}/resultados`, nombre: "Resultados", icono: "chart", pestana: "resultados" },
];

export default function NavPrincipal({ ruta, pulso = 0, onIr, marca = null }) {
  const [todo, setTodo] = useState(false);
  const actual = (s) => (s.pestana ? Boolean(ruta.cliente) && ruta.pestana === s.pestana : s.vista === "panel" ? ruta.vista === "panel" && !ruta.cliente : ruta.vista === s.vista || Boolean(s.tambien?.includes(ruta.vista)));
  const item = (s) => (
    <li key={s.vista}>
      <button
        type="button"
        className="nav-principal-item"
        aria-current={actual(s) ? "page" : undefined}
        onClick={() => { navegar(s.ruta); onIr?.(); }}
      >
        <Icon name={s.icono} size={18} />
        <span>{s.nombre}</span>
        {s.contador && <ContadorAtrasadas pulso={pulso} />}
        {s.fallidas && <ContadorFallidas pulso={pulso} />}
        {s.bandeja && <ContadorBandeja pulso={pulso} />}
      </button>
    </li>
  );
  if (modoNegocio() && marca) {
    const corto = deNegocio(marca);
    // Lo de llevar clientes de otros (Auditorías, Mi día, Lo mejor) no es de un negocio; su dirección sigue abriendo.
    const resto = SECCIONES.filter((s) => !["auditorias", "tareas", "lo-mejor"].includes(s.vista) && !corto.some((c) => c.nombre === s.nombre) && (!s.funcion || !apagada(s.funcion)));
    return (
      <nav aria-label="Secciones" className="nav-principal">
        <ul>{corto.map(item)}</ul>
        <ul aria-label="El espacio">
          {item(DEL_ESPACIO[1])}
          <li>
            <button type="button" className="nav-principal-item" aria-expanded={todo} aria-controls="nav-todo" onClick={() => setTodo((v) => !v)}>
              <Icon name={todo ? "chevronUp" : "chevronDown"} size={18} /><span>{todo ? "Ver menos" : "Ver todo"}</span>
            </button>
          </li>
        </ul>
        <ul id="nav-todo" aria-label="Todo lo demás" hidden={!todo}>{todo && [...resto, DEL_ESPACIO[0]].map(item)}</ul>
      </nav>
    );
  }
  return (
    <nav aria-label="Secciones" className="nav-principal">
      {/* Lo que la plataforma le apagó a esta empresa (0092) ni aparece. */}
      <ul>{SECCIONES.filter((s) => !s.funcion || !apagada(s.funcion)).map(item)}</ul>
      <ul aria-label="El espacio">{DEL_ESPACIO.map(item)}</ul>
    </nav>
  );
}
