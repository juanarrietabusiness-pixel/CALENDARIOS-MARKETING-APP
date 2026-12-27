import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

// El menú «···» (más acciones). Salió de calendario/primitivas.jsx para que la cabecera del cliente lo use sin cargar
// las piezas del calendario. `etiqueta`: el nombre accesible del botón.
export function OverflowMenu({ items, etiqueta = "Más acciones" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        className="btn-icon"
        aria-label={etiqueta}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {items.map((it, i) =>
            it.sep ? (
              <div key={`s${i}`} className="menu-sep" role="separator" />
            ) : (
              <button
                key={it.label}
                role="menuitem"
                className="menu-item"
                data-danger={it.danger ? "true" : undefined}
                disabled={it.disabled}
                onClick={() => { setOpen(false); it.onClick(); }}
              >
                <Icon name={it.icon} size={18} />
                {it.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
