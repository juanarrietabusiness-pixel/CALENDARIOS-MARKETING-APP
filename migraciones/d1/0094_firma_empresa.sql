-- ============================================================
-- 0094 · La FIRMA de cada empresa en las páginas de su cliente final
-- (docs/propuesta-calendario-para-empresas.md, «La firma de cada empresa»)
--
-- Decisión de Juan (2026-12-19): en la página de aprobar, los informes y la auditoría compartida, cada empresa de la
-- plataforma sale con SU nombre y SU logo en lugar de «Preparado por Juancito Ads»; así una agencia se lo manda a sus
-- marcas bajo su marca. La agencia sigue saliendo como Juancito Ads: a ella no se le lee nada de esto.
--
-- `firma_nombre`: cómo firma la empresa. NULL = el nombre con el que se le dio el alta (`plataforma_altas.empresa`).
-- `firma_logo`:   la clave de R2 de su logo (`firma/<uuid>.<ext>`), nunca un data: URI. NULL = sin logo (sólo el
--                 nombre). Se sirve sin sesión por /api/firma-logo/<archivo>, sólo si alguna fila la tiene puesta.
-- Las escribe el administrador de la empresa en Ajustes → Tu marca (worker/rutas/firma.js).
-- ============================================================

pragma foreign_keys = on;

alter table ajustes_espacio add column firma_nombre text;
alter table ajustes_espacio add column firma_logo text;
