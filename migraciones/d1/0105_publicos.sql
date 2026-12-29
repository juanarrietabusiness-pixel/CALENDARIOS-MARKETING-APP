-- ============================================================
-- EL TAMAÑO REAL DE LOS PÚBLICOS de la cuenta publicitaria de un cliente, lo último que se leyó de Meta
--
-- Una columna más en `anuncios_clientes` (0041, ya en la capa de acceso con su `client_id`):
--
--   publicos: { leidoAt, publicos: [{ id, nombre, tipo, similar, tamano, max, estado }], fallo }
--   `tamano` y `max`: el rango que da Meta (redondeado); `estado`: listo | chico | llenando | mal | "". `fallo`: por qué
--   no se pudieron leer (el permiso que falta), para decirlo en el plan. Lo limpia src/lib/publicosMeta.js.
--
-- La escribe worker/lib/publicosAnuncios.js con `actualizar` y SÓLO esta columna (la fila tiene muchos dueños). El plan
-- de campañas lo lee para decidir qué campañas abrir. No lleva personas ni contactos: sólo nombres y tamaños.
--
-- Nada de lo que hay se toca: una columna con valor por defecto.
-- ============================================================

alter table anuncios_clientes add column publicos text not null default '{}' check (json_valid(publicos));
