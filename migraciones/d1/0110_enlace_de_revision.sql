-- ============================================================
-- EL ENLACE DE REVISIÓN DE LA AGENCIA (el mes como lo verá el cliente, para revisarlo antes)
--
-- La misma página del cliente (/aprobar), con OTRO testigo: así quien lleva la agencia revisa el mes sin que nada se
-- cuente como del cliente (ni enviado, ni abierto, ni aprobado) y sin tocar el enlace que el cliente ya tenga.
-- El testigo empieza por «rev» (worker/lib/revisionInterna.js); el del cliente es hexadecimal y nunca lo hace.
-- ============================================================

alter table calendars add column revision_token text;
create unique index if not exists calendars_revision on calendars(revision_token) where revision_token is not null;
