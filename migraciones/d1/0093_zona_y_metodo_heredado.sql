-- ============================================================
-- 0093 · La ZONA HORARIA de cada espacio y el MÉTODO que heredan las empresas
-- (docs/propuesta-calendario-para-empresas.md, «Lo que hizo la Fase 3c»)
--
-- 1. `ajustes_espacio.zona_horaria`: la zona IANA del espacio. NULL (la agencia y todo lo de antes) = Panamá, igual
--    que hasta hoy. La toman la sesión (src/lib/zona.js, worker/lib/sesion.js), la programación (`momentoPublicacion`)
--    y el «hoy» de su Claude. La pone el administrador del espacio en Ajustes, o quien lleva la plataforma al dar el
--    alta (`plataforma_altas.zona_horaria`, que se copia a su espacio al aceptarla).
--
-- 2. `plataforma_metodo`: lo que una empresa HEREDA del método guardado de la agencia (estructuras de guion, recetas
--    cambiadas, plantillas del plan, el manual del editor y el de campañas). Una fila por pieza copiada, con la huella
--    de lo que se le copió: si la empresa no la ha tocado (su huella sigue igual), la mejora de la agencia le llega;
--    si la cambió, la suya manda y no se pisa. Su cerebro, sus clientes y su estudio no pasan nunca por aquí.
--    La escribe worker/lib/plataforma.js (`sincronizarMetodo`) con la capa de acceso del espacio de la empresa.
-- ============================================================

pragma foreign_keys = on;

alter table ajustes_espacio add column zona_horaria text;

alter table plataforma_altas add column zona_horaria text;

create table if not exists plataforma_metodo (
  id          text primary key,                      -- «tipo|clave» dentro del espacio, con el espacio delante
  owner_id    text not null references users(id) on delete cascade,
  tipo        text not null check (tipo in ('estructura', 'receta', 'plantilla', 'editor', 'campanas')),
  clave       text not null,                         -- el nombre de la estructura, el id de la receta o la plantilla, «manual»
  huella      text not null,                         -- SHA-256 de lo que se le copió la última vez
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (owner_id, tipo, clave)
);

create index if not exists plataforma_metodo_dueno on plataforma_metodo(owner_id);
