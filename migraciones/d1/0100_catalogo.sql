-- ============================================================
-- 0100 · El CATÁLOGO de la plataforma: estilos y plantillas de plan para las empresas
--
-- E1 de docs/auditoria-interfaz-2026-12.md. Quien lleva la plataforma publica estilos (carruseles, posts, reels con IA,
-- con código, grabados…) y decide a quién se le da cada uno: a todos, a unos planes o a una empresa suelta. Lo mismo con
-- las plantillas de plan (qué se publica cada día). Ninguno lleva etiqueta de «básico» o «premium».
--
--   plataforma_estilos      Un estilo publicado («pe-…»: entero en `datos`) o lo corregido de uno de fábrica («ef-…»).
--                           `planes` = ids de plataforma_catalogo; vacío = todos los planes.
--   plataforma_plantillas   A quién se le da una plantilla de plan (por su id). Sin fila: a todos, como antes.
--   plataforma_excepciones  Lo de UNA empresa: «si» (se le da aunque su plan no lo traiga) o «no» (no se le da).
--
-- Ninguna tiene dueño: son de la plataforma. Las lee y las escribe worker/lib/plataforma.js («El catálogo»).
-- Lo puro, en src/lib/catalogoPlataforma.js.
-- ============================================================

pragma foreign_keys = on;

create table if not exists plataforma_estilos (
  id          text primary key check (length(id) between 4 and 40),
  datos       text not null default '{}' check (json_valid(datos)),
  activo      integer not null default 1 check (activo in (0, 1)),
  planes      text not null default '[]' check (json_valid(planes)),
  updated_by  text references users(id) on delete set null,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists plataforma_plantillas (
  plantilla_id text primary key check (length(plantilla_id) between 1 and 60),
  activo       integer not null default 1 check (activo in (0, 1)),
  planes       text not null default '[]' check (json_valid(planes)),
  updated_by   text references users(id) on delete set null,
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists plataforma_excepciones (
  espacio_id  text not null references users(id) on delete cascade,
  tipo        text not null check (tipo in ('estilo', 'plantilla')),
  clave       text not null check (length(clave) between 1 and 60),
  estado      text not null check (estado in ('si', 'no')),
  updated_by  text references users(id) on delete set null,
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (espacio_id, tipo, clave)
);

create index if not exists plataforma_excepciones_clave on plataforma_excepciones(tipo, clave);
create index if not exists plataforma_excepciones_espacio_id on plataforma_excepciones(espacio_id);
create index if not exists plataforma_excepciones_updated_by on plataforma_excepciones(updated_by);
create index if not exists plataforma_estilos_updated_by on plataforma_estilos(updated_by);
create index if not exists plataforma_plantillas_updated_by on plataforma_plantillas(updated_by);
