-- ============================================================
-- 0089 · La PLATAFORMA: el calendario para otras empresas (Fase 1)
--
-- docs/propuesta-calendario-para-empresas.md. Hasta aquí cada espacio estaba aislado de los demás, también el de la
-- agencia. Ahora la agencia da de alta a emprendedores con SU PROPIO espacio y quien la lleva ve todos, sin mezclarlos
-- con el suyo y sin poder cambiarlos. Nada de lo que hay cambia: ninguna tabla existente se toca.
--
-- Ninguna de estas tablas lleva `owner_id`: no son de un espacio, son de la plataforma. Las consulta sólo
-- worker/lib/plataforma.js (declarado en tests/despliegue/acceso.test.js) y sólo para quien está en plataforma_duenos.
-- ============================================================

pragma foreign_keys = on;

-- Quién lleva la plataforma. La siembra es el fundador del espacio MÁS ANTIGUO: el de la agencia, el único que había
-- (en una base vacía —los tests— no siembra nada). Un id, no un correo: nada personal en el repositorio.
create table if not exists plataforma_duenos (
  user_id     text primary key references users(id) on delete cascade,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
insert or ignore into plataforma_duenos (user_id)
  select owner_id from memberships where user_id = owner_id order by created_at asc limit 1;

-- El ALTA de una empresa: el enlace con el que un emprendedor crea su cuenta y, con ella, SU espacio (vacío, suyo, de
-- administrador). Como las invitaciones del equipo: el testigo sólo por su huella, una semana de vida, un solo uso.
-- `espacio_id` es el espacio que nació al aceptarla (el id de quien la aceptó).
create table if not exists plataforma_altas (
  id           text primary key,
  token_hash   text not null unique,
  empresa      text not null default '',
  email        text not null default '',
  creada_por   text not null references users(id) on delete cascade,
  expires_at   text not null,
  aceptada_at  text,
  espacio_id   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_altas_creada_por on plataforma_altas(creada_por);
create index if not exists plataforma_altas_espacio on plataforma_altas(espacio_id);

-- El RASTRO de lo que mira quien lleva la plataforma: cada vez que abre el detalle de otro espacio o da un alta.
-- Mirar los datos de otra empresa sin dejar huella es justo lo que no debe poder hacerse.
create table if not exists plataforma_registro (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  accion      text not null,
  espacio_id  text,
  detalle     text not null default '',
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_registro_fecha on plataforma_registro(created_at);
create index if not exists plataforma_registro_user on plataforma_registro(user_id);
