-- ============================================================
-- El CANDADO de la marca (docs/propuesta-estilos-de-marca.md)
--
--   marca_propuestas   Un cambio de la marca que pidió un Claude (o alguien que no es quien aprueba): la voz, el léxico, la
--                      identidad de video, un estilo, una nota del cerebro… No se aplica: queda aquí con la herramienta y
--                      sus argumentos tal cual, y lo aplica (o lo rechaza) quien aprueba la marca en la pantalla
--                      (Marca → Kit y voz → Estilos). Al aprobar se ejecuta la misma herramienta con los mismos datos.
--                      Sin cliente, un cambio de toda la agencia (las estructuras de guion).
-- ============================================================

create table if not exists marca_propuestas (
  id              text primary key,
  owner_id        text not null references users(id) on delete cascade,
  client_id       text references clients(id) on delete cascade,
  herramienta     text not null,
  argumentos      text not null default '{}' check (json_valid(argumentos)),
  resumen         text not null default '',
  estado          text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'fallida')),
  resultado       text not null default '',
  propuesto_por   text,
  propuesto_nombre text not null default '',
  decidido_por    text,
  created_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decidido_at     text
);
create index if not exists marca_propuestas_estado on marca_propuestas(owner_id, estado, created_at);
create index if not exists marca_propuestas_cliente on marca_propuestas(client_id, created_at);
