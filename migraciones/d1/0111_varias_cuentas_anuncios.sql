-- ============================================================
-- VARIAS CUENTAS PUBLICITARIAS POR CLIENTE
--
-- Un negocio con dos sucursales tiene dos cuentas de anuncios, cada una con sus campañas, sus públicos y su número de
-- WhatsApp. `cuentas_anuncios.client_id` ya lo permitía; lo que faltaba es no mezclar lo que se guarda de cada una.
--
-- LA CLAVE (`cuentas_anuncios.clave`): con qué nombre se guarda lo de esa cuenta. La primera del cliente es '' (y así
-- todo lo que ya había sigue siendo suyo sin tocar una fila); las siguientes, su id de Meta (`act_…`). La cuenta la
-- conserva aunque se quite del cliente (`cliente_anterior`), para que al volver encuentre lo suyo.
--
--   1. anuncios_cuentas: lo que `anuncios_clientes` guarda de lo que CORRE (la última revisión, lo grave, qué está en
--      pauta, los públicos, el reparto y el número de WhatsApp), para las cuentas que no son la primera. Lo del negocio
--      (números, kit de WhatsApp, enlaces) sigue siendo uno por cliente.
--   2. `cuenta_id` ('' = la primera) en los borradores, el historial y los informes de anuncios. El plan del mes lleva
--      la clave en su id (`ciclo-<cliente>-<mes>@act_…`).
--   3. informes_anuncios se reconstruye: era uno por cliente y mes, y ahora es uno por cliente, mes y cuenta.
--
-- Quien lo lee y lo escribe: worker/lib/cuentasAnuncios.js.
-- ============================================================

pragma foreign_keys = on;

alter table cuentas_anuncios add column clave text not null default '';
alter table cuentas_anuncios add column cliente_anterior text;

-- Un cliente que YA tuviera dos (una empresa a la que la plataforma le asignó varias): la que se usaba, la más antigua,
-- se queda con lo guardado; las demás estrenan la suya.
update cuentas_anuncios set clave = externo_id
  where client_id is not null
    and exists (select 1 from cuentas_anuncios o where o.client_id = cuentas_anuncios.client_id
      and (o.created_at < cuentas_anuncios.created_at or (o.created_at = cuentas_anuncios.created_at and o.id < cuentas_anuncios.id)));

create table if not exists anuncios_cuentas (
  id                 text primary key,
  owner_id           text not null references users(id) on delete cascade,
  client_id          text not null references clients(id) on delete cascade,
  cuenta_id          text not null,
  revisada_at        text,
  alertas            text not null default '{}' check (json_valid(alertas)),
  en_pauta           text not null default '{}' check (json_valid(en_pauta)),
  publicos           text not null default '{}' check (json_valid(publicos)),
  reparto            text,
  whatsapp_anuncios  text not null default '',
  created_at         text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (client_id, cuenta_id)
);
create index if not exists anuncios_cuentas_dueno on anuncios_cuentas(owner_id);
create index if not exists anuncios_cuentas_cliente on anuncios_cuentas(client_id);

create trigger if not exists anuncios_cuentas_cliente_alta before insert on anuncios_cuentas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists anuncios_cuentas_cliente_cambio before update of client_id on anuncios_cuentas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

alter table anuncios_borradores add column cuenta_id text not null default '';
alter table historial_anuncios add column cuenta_id text not null default '';

create table if not exists informes_anuncios_v2 (
  id             text primary key,
  owner_id       text not null references users(id) on delete cascade,
  client_id      text not null references clients(id) on delete cascade,
  mes            text not null,
  cuenta_id      text not null default '',
  estado         text not null default 'listo' check (estado in ('generando','listo','error')),
  contenido      text not null default '{}' check (json_valid(contenido)),
  error          text,
  testigo        text unique,
  compartido     integer not null default 0 check (compartido in (0,1)),
  automatico     integer not null default 0 check (automatico in (0,1)),
  mostrar_costo  integer not null default 1 check (mostrar_costo in (0,1)),
  generado_por   text,
  created_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (client_id, mes, cuenta_id)
);

insert or ignore into informes_anuncios_v2
  (id, owner_id, client_id, mes, estado, contenido, error, testigo, compartido, automatico, mostrar_costo, generado_por, created_at, updated_at)
  select id, owner_id, client_id, mes, estado, contenido, error, testigo, compartido, automatico, mostrar_costo, generado_por, created_at, updated_at
  from informes_anuncios;

-- Los índices, con nombre nuevo y ANTES de soltar la vieja: con el de siempre, `if not exists` los saltaría callando.
create index if not exists informes_anuncios_v2_dueno on informes_anuncios_v2(owner_id);
create index if not exists informes_anuncios_v2_cliente on informes_anuncios_v2(client_id, mes);

-- Se suelta la tabla vieja: todas sus filas acaban de copiarse arriba, columna a columna (no tiene hijas), y la nueva
-- ocupa su nombre en la línea siguiente. Con ella se van sus índices y sus disparadores (0096): se vuelven a poner.
drop table informes_anuncios;
alter table informes_anuncios_v2 rename to informes_anuncios;

create trigger if not exists informes_anuncios_cliente_alta before insert on informes_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists informes_anuncios_cliente_cambio before update of client_id on informes_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;
