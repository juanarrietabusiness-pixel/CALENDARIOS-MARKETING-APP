-- ============================================================
-- 0090 · Los CRÉDITOS de IA de cada empresa (Fase 2 de docs/propuesta-calendario-para-empresas.md)
--
-- Cada empresa dada de alta trae un tope de IA al mes que pone quien lleva la plataforma, y que ella NO puede subir:
-- el presupuesto de Ajustes → IA sigue siendo suyo y manda si es más bajo, pero nunca pasa de este. Al gastarlo, la IA
-- se detiene hasta el mes siguiente o hasta una recarga.
--
-- Un espacio SIN fila aquí no tiene tope de la plataforma: así queda la agencia (y todo lo que existía antes), igual
-- que hasta hoy. worker/lib/plataforma.js se niega a ponerle plan al espacio de quien lleva la plataforma.
--
-- Lleva `owner_id` (el espacio) para que la capa de acceso la LEA acotada desde configIA.js; nadie la escribe por la
-- capa: sólo worker/lib/plataforma.js, para quien está en plataforma_duenos.
-- ============================================================

pragma foreign_keys = on;

-- `credito_usd`: lo que incluye cada mes. `extra_usd` + `extra_mes`: las recargas de ESE mes (AAAA-MM, el de Panamá);
-- al cambiar de mes dejan de contar solas, sin que nada tenga que borrarlas. El historial de recargas, en
-- plataforma_registro.
create table if not exists plataforma_planes (
  id           text primary key,                      -- el espacio (= owner_id): un plan por espacio
  owner_id     text not null references users(id) on delete cascade,
  credito_usd  real not null default 0 check (credito_usd >= 0),
  extra_usd    real not null default 0 check (extra_usd >= 0),
  extra_mes    text not null default '',
  updated_by   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  check (id = owner_id)
);

create index if not exists idx_plataforma_planes_owner on plataforma_planes(owner_id);
create index if not exists idx_plataforma_planes_updated_by on plataforma_planes(updated_by);

-- Los créditos con los que nace la empresa al aceptar su alta (0: sin plan, como hasta 0089).
alter table plataforma_altas add column credito_usd real not null default 0;
