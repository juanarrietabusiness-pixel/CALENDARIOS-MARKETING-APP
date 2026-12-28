import Icon from "./Icon";
import ContadorAtrasadas from "./ContadorAtrasadas";
import ContadorFallidas from "./ContadorFallidas";

// ============================================================
// La barra de abajo en el teléfono (entrega 1 de docs/auditoria-movil-2026-12.md)
//
// Cinco botones, los mismos para la agencia y para el negocio, con «＋ Crear» en el centro:
//
//   Hoy · Calendario · ＋ Crear · Lo mejor (Ideas en el negocio) · Más
//
// Antes eran seis apretados y ninguno creaba; «Lo mejor» se había quitado de aquí por ser «de consulta» y era justo de
// donde se parte para crear. «Subir», «Asistente» y «Claude» viven ahora dentro de «＋ Crear»; Producción y Mi día, en
// «Más», que lleva el número rojo de lo que no se pudo publicar. «Hoy» lleva el de las tareas atrasadas.
// Sólo se ve por debajo de 1024 px (index.css).
// ============================================================

export default function BarraInferior({ ruta, hayCliente, pulso = 0, negocio = false, crearAbierto = false, onHoy, onCalendario, onCrear, onLoMejor, onMas }) {
  const enCalendario = ruta.vista === "panel" && hayCliente && (!ruta.pestana || ruta.pestana === "calendario");
  const enLoMejor = negocio ? ruta.vista === "panel" && ruta.pestana === "referencias" : ruta.vista === "lo-mejor";
  const item = (props) => <button type="button" className="barra-inferior-item" {...props} />;
  return (
    <nav className="barra-inferior" aria-label="Accesos rápidos">
      {item({
        onClick: onHoy,
        "aria-current": ruta.vista === "panel" && !ruta.cliente ? "page" : undefined,
        children: (<><span className="barra-inferior-icono"><Icon name="home" size={22} />{!negocio && <ContadorAtrasadas pulso={pulso} />}</span><span>Hoy</span></>),
      })}
      {item({
        onClick: onCalendario,
        "aria-current": enCalendario ? "page" : undefined,
        children: (<><Icon name="calendar" size={22} /><span>Calendario</span></>),
      })}
      <button type="button" className="barra-inferior-crear" onClick={onCrear} aria-haspopup="dialog" aria-expanded={crearAbierto} aria-label="Crear">
        <span className="barra-inferior-crear-boton" aria-hidden="true"><Icon name="plus" size={26} /></span>
        <span>Crear</span>
      </button>
      {item({
        onClick: onLoMejor,
        "aria-current": enLoMejor ? "page" : undefined,
        children: negocio ? (<><Icon name="bulb" size={22} /><span>Ideas</span></>) : (<><Icon name="trending" size={22} /><span>Lo mejor</span></>),
      })}
      {item({
        onClick: onMas,
        children: (<><span className="barra-inferior-icono"><Icon name="menu" size={22} /><ContadorFallidas pulso={pulso} /></span><span>Más</span></>),
      })}
    </nav>
  );
}
