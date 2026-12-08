-- ============================================================
-- Anuncios → Crear: quién puede LANZAR y los BORRADORES de campaña
--
--   memberships.puede_lanzar   1 = esta persona (un editor) puede encender campañas, conjuntos y anuncios y cambiar su
--                              presupuesto: gasta dinero del cliente. Lo da el administrador en Equipo. El administrador
--                              puede siempre; quien sólo mira, nunca (worker/lib/sesion.js, `puedeLanzar`).
--
--   anuncios_borradores        Una campaña a medio armar que NO está en Meta: «Borrador en el calendario». El asistente
--                              la guarda tal cual (`borrador`, la forma de src/lib/anuncios.js) y se sigue cuando se quiera,
--                              desde la app o desde Claude. Al crearla en Meta, se borra.
-- ============================================================

alter table memberships add column puede_lanzar integer not null default 0;

create table if not exists anuncios_borradores (
  id          text primary key,
  owner_id    text not null references users(id) on delete cascade,
  client_id   text not null references clients(id) on delete cascade,
  nombre      text not null default '',
  borrador    text not null default '{}' check (json_valid(borrador)),
  origen      text not null default '',
  creado_por  text,
  cambiado_por text,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists anuncios_borradores_cliente on anuncios_borradores(client_id, updated_at);
create index if not exists anuncios_borradores_dueno on anuncios_borradores(owner_id);
