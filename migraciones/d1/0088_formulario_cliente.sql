-- ============================================================
-- El FORMULARIO DE ONBOARDING de un cliente, dentro del calendario
--
-- Antes vivía en un HTML suelto (agencia_workspace/00_Estandares_Agencia/formulario-onboarding.html y luego el repo
-- Formulario-de-cliente-nuevo) que descargaba un Word o un PDF: había que buscar dónde estaba y las respuestas no
-- volvían solas. Ahora cada cliente tiene UN enlace (`/formulario?t=…`, sin sesión), que se crea una vez y se reutiliza:
-- regenerarlo mataría el enlace que ya se le mandó por WhatsApp.
--
--   · respuestas: lo que lleva escrito, por id de campo (src/lib/formularioCampos.json). Se guarda SOLO mientras
--     escribe (por campo: lo que manda un teléfono no pisa lo que escribió el otro), así que se sigue otro día o desde
--     otro aparato.
--   · estado: 'sin-empezar' → 'borrador' (escribió algo) → 'por-revisar' (pulsó «Enviar») → 'revisado' (la agencia).
--     Si corrige después de enviarlo, vuelve a 'por-revisar'.
--   · version_campos: con qué versión de los campos se escribió (la del JSON).
--
-- Una fila por cliente (`client_id` único). Con dueño y cliente, declarada en worker/lib/acceso.js; la página pública
-- la encuentra por el testigo (worker/lib/publico.js, `clienteDeFormularioPorTestigo`). El calendario NO escribe en
-- GitHub: la sesión de Agencia Workspace lee las respuestas con la herramienta `ver_formulario` del MCP.
-- ============================================================

pragma foreign_keys = on;

create table if not exists formulario_cliente (
  id              text primary key,
  owner_id        text not null references users(id) on delete cascade,
  client_id       text not null references clients(id) on delete cascade,
  testigo         text not null,
  respuestas      text not null default '{}' check (json_valid(respuestas)),
  estado          text not null default 'sin-empezar' check (estado in ('sin-empezar', 'borrador', 'por-revisar', 'revisado')),
  version_campos  text not null default '',
  enviado_at      text,
  revisado_at     text,
  revisado_por    text not null default '',
  created_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create unique index if not exists formulario_cliente_cliente on formulario_cliente(client_id);
create unique index if not exists formulario_cliente_testigo on formulario_cliente(testigo);
create index if not exists formulario_cliente_dueno on formulario_cliente(owner_id);
