-- ============================================================
-- LO QUE HABÍA ANTES de un cambio de marca hecho por Claude (decisión de Juan, 2026-12-30: «que lo que se reemplaza se
-- pueda recuperar»)
--
--   versiones_marca   Una fila por cambio aplicado: sólo las partes que cambiaron, con su valor de ANTES (worker/lib/
--                     versionesMarca.js): campos de la ficha, piezas del kit, el catálogo, el borrador del estudio o una nota
--                     del cerebro. Recuperar es otro cambio, así que también se puede deshacer. Se guardan las últimas de
--                     cada cliente.
-- ============================================================

create table if not exists versiones_marca (
  id          text primary key,
  owner_id    text not null references users(id) on delete cascade,
  client_id   text not null references clients(id) on delete cascade,
  herramienta text not null,
  resumen     text not null default '',
  antes       text not null default '{}' check (json_valid(antes)),
  por         text not null default '',
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists versiones_marca_owner on versiones_marca(owner_id);
create index if not exists versiones_marca_cliente on versiones_marca(client_id, created_at);

create trigger if not exists versiones_marca_cliente_alta before insert on versiones_marca
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists versiones_marca_cliente_cambio before update of client_id on versiones_marca
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;
