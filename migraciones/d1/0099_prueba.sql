-- 0099 · El negocio de prueba de quien lleva la plataforma (docs/auditoria-interfaz-2026-12.md, E2)
--
-- Una empresa de práctica, creada como cualquier otra (su marca, su método, sus créditos), pero de quien lleva la
-- plataforma: entra con un botón y ahí SÍ puede escribir, para usar la aplicación como la usa un cliente. La «visita»
-- a una empresa real sigue siendo de sólo lectura: lo que la hace escribible es estar en esta tabla, a su nombre.

pragma foreign_keys = on;

create table if not exists plataforma_pruebas (
  espacio_id  text primary key references users(id) on delete cascade,
  de          text not null references users(id) on delete cascade,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_pruebas_de on plataforma_pruebas(de);
