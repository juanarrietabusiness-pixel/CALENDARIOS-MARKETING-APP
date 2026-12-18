-- ============================================================
-- 0092 · Las FUNCIONES y los MOTORES de cada empresa (docs/propuesta-calendario-para-empresas.md, «Lo que hizo la Fase 3b»)
--
-- Quien lleva la plataforma escoge, empresa por empresa, qué se le APAGA: funciones enteras (video, voz, música,
-- anuncios) y modelos concretos del Estudio (los caros de imagen y de video). Lo apagado no aparece en la pantalla,
-- no sale en la lista de herramientas de su Claude y el servidor se niega a hacerlo (worker/lib/configIA.js,
-- `puertaDeFuncion`; la lista, en src/lib/funcionesPlataforma.js).
--
-- Un espacio SIN fila aquí lo tiene todo: así queda la agencia (y todo lo de antes), igual que hasta hoy.
-- worker/lib/plataforma.js se niega a apagarle nada al espacio de quien lleva la plataforma.
--
-- Aparte de plataforma_planes a propósito: una fila de plan pone tope de créditos, y apagar el video a una empresa no
-- debe ponérselo.
--
-- Lleva `owner_id` (el espacio) para que la capa de acceso la LEA acotada (configIA.js) y la sesión la junte al
-- perfil (worker/lib/sesion.js); la escribe sólo worker/lib/plataforma.js.
-- ============================================================

pragma foreign_keys = on;

create table if not exists plataforma_funciones (
  id          text primary key,                      -- el espacio (= owner_id)
  owner_id    text not null references users(id) on delete cascade,
  apagadas    text not null default '[]',            -- JSON: funciones apagadas (video, voz, musica, anuncios)
  modelos     text not null default '[]',            -- JSON: ids del catálogo del Estudio apagados
  updated_by  text references users(id) on delete set null,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  check (id = owner_id)
);

create index if not exists idx_plataforma_funciones_owner on plataforma_funciones(owner_id);
create index if not exists idx_plataforma_funciones_updated_by on plataforma_funciones(updated_by);
