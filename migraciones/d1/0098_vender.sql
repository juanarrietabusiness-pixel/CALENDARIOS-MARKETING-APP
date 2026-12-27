-- 0098 · Vender: planes, pagos, registro y correo (docs/auditoria-plataforma-2026-12.md, entrega 7)
--
-- Todo es CONFIGURABLE desde /plataforma y nace apagado: sin planes, sin límites, sin suspender por falta de pago, sin
-- registro abierto y sin correo. Mientras nadie toque nada, la agencia y las empresas siguen exactamente igual.
--
--   1. plataforma_catalogo: los planes que se venden (precio, periodo y límites). 0 en un límite = sin límite.
--   2. plataforma_planes gana el plan de cada empresa, sus límites (copiados del catálogo) y hasta cuándo tiene pagado.
--   3. plataforma_pagos: lo que se cobró. No cuelga de la empresa: si se borra, el pago sigue en las cuentas.
--   4. plataforma_ajustes gana cómo se cobra, el registro abierto y con qué servicio se mandan los correos (la llave es un
--      secreto del Worker, CORREO_API_KEY; aquí nunca).
--   5. plataforma_altas gana el plan con el que nace y de dónde salió («registro»: la pidió la propia empresa y su correo
--      no se puede cambiar al aceptarla, porque el enlace es lo que lo verifica).

create table if not exists plataforma_catalogo (
  id            text primary key,
  nombre        text not null,
  descripcion   text not null default '',
  precio        real not null default 0 check (precio >= 0),
  moneda        text not null default 'USD',
  periodo       text not null default 'mes' check (periodo in ('mes','ano')),
  modo          text not null default 'negocio' check (modo in ('negocio','completo')),
  marcas        integer not null default 0 check (marcas >= 0),
  personas      integer not null default 0 check (personas >= 0),
  publicaciones integer not null default 0 check (publicaciones >= 0),
  almacen_mb    integer not null default 5000 check (almacen_mb >= 0),
  credito_usd   real not null default 10 check (credito_usd >= 0),
  enlace_pago   text not null default '',
  visible       integer not null default 0 check (visible in (0,1)),
  orden         integer not null default 0,
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists plataforma_pagos (
  id          text primary key,
  espacio_id  text not null,
  empresa     text not null default '',
  plan        text not null default '',
  monto       real not null check (monto >= 0),
  moneda      text not null default 'USD',
  metodo      text not null default '',
  referencia  text not null default '',
  hasta       text not null,
  creado_por  text,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists plataforma_pagos_espacio on plataforma_pagos(espacio_id, created_at);

alter table plataforma_planes add column catalogo_id text;
alter table plataforma_planes add column marcas integer not null default 0 check (marcas >= 0);
alter table plataforma_planes add column personas integer not null default 0 check (personas >= 0);
alter table plataforma_planes add column publicaciones integer not null default 0 check (publicaciones >= 0);
alter table plataforma_planes add column paga_hasta text;

alter table plataforma_altas add column catalogo_id text;
alter table plataforma_altas add column origen text not null default 'plataforma';

alter table plataforma_ajustes add column cobro_texto text not null default '';
alter table plataforma_ajustes add column dias_gracia integer not null default 5 check (dias_gracia >= 0);
alter table plataforma_ajustes add column suspender_auto integer not null default 0 check (suspender_auto in (0,1));
alter table plataforma_ajustes add column registro_abierto integer not null default 0 check (registro_abierto in (0,1));
alter table plataforma_ajustes add column dias_prueba integer not null default 14 check (dias_prueba >= 0);
alter table plataforma_ajustes add column correo_proveedor text not null default '';
alter table plataforma_ajustes add column correo_de text not null default '';
