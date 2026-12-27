-- ============================================================
-- 0097 · El PAÍS de cada empresa (docs/auditoria-plataforma-2026-12.md, entrega 2)
--
-- `ajustes_espacio.pais`: el código de dos letras (MX, CO, ES…). De él salen las fechas especiales, la moneda, el
-- impuesto, el español (tú, vos o vosotros), el prefijo del teléfono y la zona horaria con la que nace. NULL (la agencia
-- y todo lo de antes) = Panamá. `plataforma_altas.pais`: con cuál se dio el alta; quien la acepta puede cambiarlo.
-- Los datos de cada país viven en worker/lib/pais.js; la lista para escoger, en src/lib/paises.js.
-- ============================================================

pragma foreign_keys = on;

alter table ajustes_espacio add column pais text;

alter table plataforma_altas add column pais text;
