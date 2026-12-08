-- ============================================================
-- Anuncios → Campañas: los CONJUNTOS DE COLUMNAS y las MÉTRICAS PROPIAS que guarda la agencia
--
-- Una fila por cosa guardada (src/lib/columnasAnuncios.js las limpia; worker/rutas/anuncios.js, `/columnas`):
--
--   tipo      'conjunto' (datos: { columnas: [ids] }) o 'metrica' (datos: { formula, formato, decimales, mejor, umbral? })
--   user_id   null = de toda la agencia; con una persona = sólo la ve ella («sólo para mí»)
--
-- Son del espacio (owner_id), no de un cliente: el mismo conjunto sirve para todos.
-- ============================================================

create table if not exists anuncios_columnas (
  id         text primary key,
  owner_id   text not null references users(id) on delete cascade,
  user_id    text,
  tipo       text not null check (tipo in ('conjunto', 'metrica')),
  nombre     text not null,
  datos      text not null default '{}' check (json_valid(datos)),
  creado_por text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists anuncios_columnas_dueno on anuncios_columnas(owner_id, tipo);
