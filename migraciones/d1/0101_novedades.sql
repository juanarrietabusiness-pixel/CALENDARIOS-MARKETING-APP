-- 0101 · «¿Qué hay de nuevo?» (docs/auditoria-interfaz-2026-12.md, E3)
--
-- Avisos cortos que escribe quien lleva la plataforma (un estilo nuevo, una función) y que cada empresa ve en su
-- inicio. No tienen dueño: son de la plataforma entera, como `plataforma_ajustes`. Quién las vio no se guarda aquí
-- (lo recuerda cada navegador): no hace falta una fila por persona para un aviso.

create table if not exists plataforma_novedades (
  id          text primary key,
  titulo      text not null,
  texto       text not null default '',
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_novedades_fecha on plataforma_novedades(created_at);
