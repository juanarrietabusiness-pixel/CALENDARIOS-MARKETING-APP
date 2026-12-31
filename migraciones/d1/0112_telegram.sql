-- ============================================================
-- APROBAR POR TELEGRAM (pedido de Juan, 2026-12-30)
--
-- Lo que espera la aprobación de quien lleva el espacio le llega a su Telegram con dos botones. Dos tablas:
--
--   telegram_vinculos  el chat de cada persona. Se vincula con un código de un solo uso (aquí, sólo su huella) que se
--                      abre desde Ajustes: nadie más puede quedarse con el chat.
--   telegram_avisos    cada mensaje mandado: qué se enseñó y la HUELLA de esa versión. El botón sólo lleva el id de la
--                      fila; si lo que hay ya no tiene esa huella, no se aprueba.
--
-- La llave del bot no está aquí: es un secreto del Worker (TELEGRAM_BOT_TOKEN).
-- ============================================================

create table if not exists telegram_vinculos (
  id            text primary key references users(id) on delete cascade,
  owner_id      text not null references users(id) on delete cascade,
  chat_id       text,
  nombre        text not null default '',
  origen        text not null default '',
  codigo_hash   text,
  codigo_hasta  text,
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists telegram_vinculos_dueno on telegram_vinculos(owner_id);
create unique index if not exists telegram_vinculos_codigo on telegram_vinculos(codigo_hash) where codigo_hash is not null;

create table if not exists telegram_avisos (
  id           text primary key,
  owner_id     text not null references users(id) on delete cascade,
  client_id    text references clients(id) on delete cascade,
  tipo         text not null,
  ref          text not null,
  huella       text not null default '',
  texto        text not null default '',
  chat_id      text not null,
  mensaje_id   text,
  estado       text not null default 'pendiente',
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decidido_at  text
);
create index if not exists telegram_avisos_dueno on telegram_avisos(owner_id, tipo, ref, created_at);
create index if not exists telegram_avisos_cliente on telegram_avisos(client_id);

create trigger if not exists telegram_avisos_cliente_alta before insert on telegram_avisos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists telegram_avisos_cliente_cambio before update of client_id on telegram_avisos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;
