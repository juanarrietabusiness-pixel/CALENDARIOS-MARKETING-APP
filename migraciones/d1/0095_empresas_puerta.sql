-- ============================================================
-- 0095 · Las empresas nuevas: que puedan entrar, que no se crucen y que tengan a quién preguntar
-- (docs/propuesta-experiencia-empresas.md, aprobada por Juan el 2026-12-24)
--
-- 1. `plataforma_altas.modo`: cómo ve la aplicación esa empresa. «negocio» (una marca, menú corto: como nacen todas) o
--    «completo» (la de siempre, para una agencia). Lo cambia quien lleva la plataforma. La agencia no tiene alta: nada
--    de esto le llega.
-- 2. `plataforma_contrasenas`: el enlace para poner una contraseña NUEVA que quien lleva la plataforma le da al
--    fundador de una empresa que la olvidó (nadie de su espacio puede restablecérsela). Como las altas: el testigo sólo
--    por su huella, un solo uso y un día de vida.
-- 3. `plataforma_ajustes`: una fila («unica») con lo de la plataforma entera; el WhatsApp de «Ayuda» y el
--    identificador del portafolio de Meta con el que una empresa comparte sus cuentas.
-- 4. `postpeer_perfiles`: de qué ESPACIO es cada perfil de PostPeer. La llave de PostPeer es una para todos, así que
--    una empresa sólo puede vincular lo que cuelga de un perfil suyo (worker/rutas/redes.js).
--
-- Las tres de plataforma no llevan `owner_id`: las consulta sólo worker/lib/plataforma.js.
-- ============================================================

pragma foreign_keys = on;

alter table plataforma_altas add column modo text not null default 'negocio';

create table if not exists plataforma_contrasenas (
  id           text primary key,
  token_hash   text not null unique,
  user_id      text not null references users(id) on delete cascade,
  creada_por   text not null references users(id) on delete cascade,
  expires_at   text not null,
  usada_at     text,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_contrasenas_user on plataforma_contrasenas(user_id);
create index if not exists plataforma_contrasenas_creada_por on plataforma_contrasenas(creada_por);

create table if not exists plataforma_ajustes (
  id              text primary key,
  ayuda_whatsapp  text not null default '',
  portafolio_meta text not null default '',
  updated_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists postpeer_perfiles (
  id          text primary key,                      -- el id del perfil en PostPeer
  owner_id    text not null references users(id) on delete cascade,
  client_id   text not null references clients(id) on delete cascade,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists postpeer_perfiles_cliente on postpeer_perfiles(owner_id, client_id);
create index if not exists postpeer_perfiles_client on postpeer_perfiles(client_id);
