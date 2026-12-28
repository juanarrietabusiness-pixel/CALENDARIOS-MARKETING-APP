-- ============================================================
-- 0103 · «Lo mejor» por RUBRO
--
-- Descubrir lo que está en tendencia del rubro de cada cliente (sin país), no sólo de las cuentas que alguien escogió:
-- TikTok y la Biblioteca de anuncios por Scrape Creators (un crédito cada búsqueda) e Instagram por los hashtags de
-- Meta (gratis) o, si Meta no da ese permiso, por la búsqueda de Scrape Creators (un crédito).
--
--   rubro_ajustes  Una fila por cliente: el interruptor (NACE APAGADO: nada gasta sin que alguien lo encienda), cada
--                  cuánto se busca, en qué se gasta, las palabras y los hashtags del rubro, la palabra que toca (rota)
--                  y lo que se aprendió de lo que se recrea y de «No me sirve».
--   rubro_piezas   Lo que se encontró de TikTok e Instagram (los anuncios van a lo_mejor_anuncios, como los demás).
--
-- En lo_mejor_ajustes: cada cuánto se busca si el cliente no dice otra cosa, y si Meta deja buscar por hashtag
-- ('' sin probar, 'si', 'no: <lo que dijo Meta>').
-- ============================================================

create table if not exists rubro_ajustes (
  id          text primary key,
  owner_id    text not null references users(id) on delete cascade,
  client_id   text not null references clients(id) on delete cascade,
  activo      integer not null default 0 check (activo in (0,1)),
  cada        text not null default '' check (cada in ('','semana','quincena','mes')),
  tiktok      integer not null default 1 check (tiktok in (0,1)),
  anuncios    integer not null default 1 check (anuncios in (0,1)),
  instagram   integer not null default 1 check (instagram in (0,1)),
  palabras    text not null default '[]' check (json_valid(palabras)),
  hashtags    text not null default '[]' check (json_valid(hashtags)),
  turno       integer not null default 0,
  gustos      text not null default '{}' check (json_valid(gustos)),
  leido_at    text,
  error       text not null default '',
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists rubro_ajustes_owner on rubro_ajustes(owner_id);
create index if not exists rubro_ajustes_client_id on rubro_ajustes(client_id);
create index if not exists rubro_ajustes_cola on rubro_ajustes(activo, leido_at);

create table if not exists rubro_piezas (
  id            text primary key,
  owner_id      text not null references users(id) on delete cascade,
  client_id     text not null references clients(id) on delete cascade,
  red           text not null check (red in ('tiktok','instagram')),
  externo_id    text not null,
  usuario       text not null default '',
  formato       text not null default '',
  enlace        text not null default '',
  texto         text not null default '',
  miniatura     text not null default '',
  video         text not null default '',
  publicada_at  text,
  vistas        integer not null default 0,
  me_gusta      integer not null default 0,
  comentarios   integer not null default 0,
  compartidos   integer not null default 0,
  palabra       text not null default '',
  origen        text not null default '',
  visto_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists rubro_piezas_cliente on rubro_piezas(owner_id, client_id);
create index if not exists rubro_piezas_client_id on rubro_piezas(client_id);
create index if not exists rubro_piezas_vistas on rubro_piezas(owner_id, visto_at);

alter table lo_mejor_ajustes add column rubro_cada text not null default 'mes' check (rubro_cada in ('semana','quincena','mes'));
alter table lo_mejor_ajustes add column ig_hashtags text not null default '';


-- La puerta de 0096: la base se niega a guardar algo en el cliente de otro espacio.
create trigger if not exists rubro_ajustes_cliente_alta before insert on rubro_ajustes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists rubro_ajustes_cliente_cambio before update of client_id on rubro_ajustes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists rubro_piezas_cliente_alta before insert on rubro_piezas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists rubro_piezas_cliente_cambio before update of client_id on rubro_piezas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;
