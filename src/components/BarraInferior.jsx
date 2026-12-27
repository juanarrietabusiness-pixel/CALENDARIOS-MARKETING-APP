import Icon from "./Icon";
import ContadorAtrasadas from "./ContadorAtrasadas";
import ContadorFallidas from "./ContadorFallidas";

// ============================================================
// La barra de abajo en el móvil
//
// En el teléfono lo que se usa todo el día —Mi día, el calendario del
// cliente, el asistente— quedaba detrás del menú hamburguesa o en un
// botón flotante que tapaba la última publicación. Aquí está al alcance
// del pulgar —y Producción, con el número rojo de lo que no se pudo publicar («Lo mejor» estuvo aquí: es de consulta
// y sigue en «Más»)—. Antes: «Lo mejor», lo que mejor está funcionando para
// recrearlo, con «Pegar un enlace» dentro (era el botón «Enlace»: guardar el
// enlace de un video bueno en el banco de ideas)—. «Más» abre el cajón con el
// resto de secciones y los clientes —con el número rojo de lo que no se pudo publicar, que en el teléfono sólo se veía
// abriéndolo—. Sólo se ve por debajo de 1024 px (index.css).
// ============================================================

export default function BarraInferior({ ruta, hayCliente, chatAbierto, pulso = 0, onMiDia, onCalendario, onChat, onSubir, onProduccion = null, onMas, negocio = null }) {
  const item = (props) => (
    <button type="button" className="barra-inferior-item" {...props} />
  );
  // Modo negocio (0095): una marca, cinco cosas. Lo demás, en «Más».
  if (negocio) {
    const mas = (<><span className="barra-inferior-icono"><Icon name="menu" size={22} /><ContadorFallidas pulso={pulso} /></span><span>Más</span></>);
    return (
      <nav className="barra-inferior" aria-label="Accesos rápidos" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
        {item({ onClick: negocio.onInicio, "aria-current": ruta.vista === "panel" && !ruta.cliente ? "page" : undefined, children: (<><Icon name="home" size={22} /><span>Inicio</span></>) })}
        {item({ onClick: negocio.onCalendario, "aria-current": ruta.vista === "panel" && hayCliente && (!ruta.pestana || ruta.pestana === "calendario") ? "page" : undefined, children: (<><Icon name="calendar" size={22} /><span>Calendario</span></>) })}
        {item({ onClick: negocio.onClaude, "aria-current": ruta.vista === "claude" ? "page" : undefined, children: (<><Icon name="sparkles" size={22} /><span>Claude</span></>) })}
        {item({ onClick: onSubir, children: (<><Icon name="upload" size={22} /><span>Subir</span></>) })}
        {item({ onClick: onMas, children: mas })}
      </nav>
    );
  }
  return (
    <nav className="barra-inferior" aria-label="Accesos rápidos" style={{ gridTemplateColumns: `repeat(${onProduccion ? 6 : 5}, 1fr)` }}>
      {item({
        onClick: onMiDia,
        "aria-current": ruta.vista === "tareas" ? "page" : undefined,
        children: (<><span className="barra-inferior-icono"><Icon name="clipboardCheck" size={22} /><ContadorAtrasadas pulso={pulso} /></span><span>Mi día</span></>),
      })}
      {item({
        onClick: onCalendario,
        "aria-current": ruta.vista === "panel" && hayCliente ? "page" : undefined,
        children: (<><Icon name="calendar" size={22} /><span>{hayCliente ? "Calendario" : "Inicio"}</span></>),
      })}
      {item({
        onClick: onSubir,
        children: (<><Icon name="upload" size={22} /><span>Subir</span></>),
      })}
      {/* B4 (docs/auditoria-interfaz-2026-12.md): Producción y no «Lo mejor», que es de consulta y sigue en «Más». Lo que
          no se pudo publicar se ve aquí mismo, con su número. */}
      {onProduccion && item({
        onClick: onProduccion,
        "aria-current": ruta.vista === "programacion" ? "page" : undefined,
        children: (<><span className="barra-inferior-icono"><Icon name="clock" size={22} /><ContadorFallidas pulso={pulso} /></span><span>Producción</span></>),
      })}
      {item({
        onClick: onChat,
        "aria-pressed": chatAbierto,
        children: (<><Icon name="messageCircle" size={22} /><span>Asistente</span></>),
      })}
      {item({
        onClick: onMas,
        children: (<><Icon name="menu" size={22} /><span>Más</span></>),
      })}
    </nav>
  );
}
