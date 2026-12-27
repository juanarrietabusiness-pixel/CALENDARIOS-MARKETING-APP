-- ============================================================
-- 0096 · Cerrar la puerta antes de la primera empresa de fuera (docs/auditoria-plataforma-2026-12.md, §3, entrega 1)
--
-- 1. LA RED DE LOS CLIENTES. D1 no tiene RLS y la capa de acceso pone el dueño, pero no miraba de quién es el CLIENTE
--    que se escribe: un calendario propio con el `client_id` de otra empresa enseñaba, por su enlace público, el
--    nombre y el logo ajenos. Un disparador por tabla con dueño y cliente lo rechaza en la propia base (no gasta ni una
--    consulta más y vale para la ruta que se escriba mañana). Una tabla nueva con las dos columnas lleva los suyos:
--    lo vigila tests/despliegue/acceso.test.js.
-- 2. `plataforma_planes`: el ESTADO de cada empresa (activa, suspendida) y su cuota de almacenamiento. Y un plan para
--    toda empresa que se quedó sin él: sin plan no había tope.
-- 3. `intentos`: cuántas veces falló una clave (correo o dirección, por su huella) en su ventana.
-- 4. `uso_almacen`: lo que ocupa cada espacio en R2 por lo que se sube.
-- ============================================================

pragma foreign_keys = on;

alter table plataforma_planes add column estado text not null default 'activa' check (estado in ('activa','suspendida'));
alter table plataforma_planes add column motivo text not null default '';
alter table plataforma_planes add column almacen_mb integer not null default 5000 check (almacen_mb >= 0);

insert or ignore into plataforma_planes (id, owner_id, credito_usd)
  select distinct a.espacio_id, a.espacio_id, 10 from plataforma_altas a
   where a.espacio_id is not null and exists (select 1 from users u where u.id = a.espacio_id)
     and not exists (select 1 from plataforma_duenos d where d.user_id = a.espacio_id);

create table if not exists intentos (
  clave  text primary key,
  n      integer not null default 0,
  hasta  text not null
);
create index if not exists intentos_hasta on intentos(hasta);

create table if not exists uso_almacen (
  id          text primary key,
  owner_id    text not null references users(id) on delete cascade,
  bytes       integer not null default 0,
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists uso_almacen_owner on uso_almacen(owner_id);

create trigger if not exists anuncios_borradores_cliente_alta before insert on anuncios_borradores
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists anuncios_borradores_cliente_cambio before update of client_id on anuncios_borradores
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists anuncios_clientes_cliente_alta before insert on anuncios_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists anuncios_clientes_cliente_cambio before update of client_id on anuncios_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists auditorias_cliente_alta before insert on auditorias
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists auditorias_cliente_cambio before update of client_id on auditorias
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists avisos_a_mano_cliente_alta before insert on avisos_a_mano
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists avisos_a_mano_cliente_cambio before update of client_id on avisos_a_mano
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists banco_ideas_cliente_alta before insert on banco_ideas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists banco_ideas_cliente_cambio before update of client_id on banco_ideas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_clientes_cliente_alta before insert on bandeja_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_clientes_cliente_cambio before update of client_id on bandeja_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_comentarios_cliente_alta before insert on bandeja_comentarios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_comentarios_cliente_cambio before update of client_id on bandeja_comentarios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_hilos_cliente_alta before insert on bandeja_hilos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_hilos_cliente_cambio before update of client_id on bandeja_hilos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_mensajes_cliente_alta before insert on bandeja_mensajes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists bandeja_mensajes_cliente_cambio before update of client_id on bandeja_mensajes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists biblioteca_filtros_cliente_alta before insert on biblioteca_filtros
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists biblioteca_filtros_cliente_cambio before update of client_id on biblioteca_filtros
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists calendars_cliente_alta before insert on calendars
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists calendars_cliente_cambio before update of client_id on calendars
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists campanas_anuncios_cliente_alta before insert on campanas_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists campanas_anuncios_cliente_cambio before update of client_id on campanas_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_conflictos_cliente_alta before insert on cerebro_conflictos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_conflictos_cliente_cambio before update of client_id on cerebro_conflictos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_memoria_cliente_alta before insert on cerebro_memoria
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_memoria_cliente_cambio before update of client_id on cerebro_memoria
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_no_traer_cliente_alta before insert on cerebro_no_traer
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_no_traer_cliente_cambio before update of client_id on cerebro_no_traer
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_notas_cliente_alta before insert on cerebro_notas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_notas_cliente_cambio before update of client_id on cerebro_notas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_propuestas_cliente_alta before insert on cerebro_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_propuestas_cliente_cambio before update of client_id on cerebro_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_senales_cliente_alta before insert on cerebro_senales
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_senales_cliente_cambio before update of client_id on cerebro_senales
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_sync_cliente_alta before insert on cerebro_sync
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_sync_cliente_cambio before update of client_id on cerebro_sync
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_usos_cliente_alta before insert on cerebro_usos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cerebro_usos_cliente_cambio before update of client_id on cerebro_usos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_conversaciones_cliente_alta before insert on chat_conversaciones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_conversaciones_cliente_cambio before update of client_id on chat_conversaciones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_messages_cliente_alta before insert on chat_messages
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_messages_cliente_cambio before update of client_id on chat_messages
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_resumenes_cliente_alta before insert on chat_resumenes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists chat_resumenes_cliente_cambio before update of client_id on chat_resumenes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists client_memories_cliente_alta before insert on client_memories
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists client_memories_cliente_cambio before update of client_id on client_memories
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists client_tasks_cliente_alta before insert on client_tasks
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists client_tasks_cliente_cambio before update of client_id on client_tasks
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists consumo_ia_cliente_alta before insert on consumo_ia
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists consumo_ia_cliente_cambio before update of client_id on consumo_ia
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists content_bank_cliente_alta before insert on content_bank
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists content_bank_cliente_cambio before update of client_id on content_bank
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cuentas_anuncios_cliente_alta before insert on cuentas_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cuentas_anuncios_cliente_cambio before update of client_id on cuentas_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cuentas_sociales_cliente_alta before insert on cuentas_sociales
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists cuentas_sociales_cliente_cambio before update of client_id on cuentas_sociales
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists edicion_actas_cliente_alta before insert on edicion_actas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists edicion_actas_cliente_cambio before update of client_id on edicion_actas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists edicion_propuestas_cliente_alta before insert on edicion_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists edicion_propuestas_cliente_cambio before update of client_id on edicion_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_archivos_cliente_alta before insert on estudio_archivos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_archivos_cliente_cambio before update of client_id on estudio_archivos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_carpetas_cliente_alta before insert on estudio_carpetas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_carpetas_cliente_cambio before update of client_id on estudio_carpetas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_encargos_cliente_alta before insert on estudio_encargos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_encargos_cliente_cambio before update of client_id on estudio_encargos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_trabajos_cliente_alta before insert on estudio_trabajos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists estudio_trabajos_cliente_cambio before update of client_id on estudio_trabajos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists formulario_cliente_cliente_alta before insert on formulario_cliente
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists formulario_cliente_cliente_cambio before update of client_id on formulario_cliente
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists handoffs_cliente_alta before insert on handoffs
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists handoffs_cliente_cambio before update of client_id on handoffs
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historial_anuncios_cliente_alta before insert on historial_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historial_anuncios_cliente_cambio before update of client_id on historial_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historias_auto_cliente_alta before insert on historias_auto
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historias_auto_cliente_cambio before update of client_id on historias_auto
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historias_auto_piezas_cliente_alta before insert on historias_auto_piezas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists historias_auto_piezas_cliente_cambio before update of client_id on historias_auto_piezas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists image_references_cliente_alta before insert on image_references
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists image_references_cliente_cambio before update of client_id on image_references
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists image_templates_cliente_alta before insert on image_templates
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists image_templates_cliente_cambio before update of client_id on image_templates
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists informes_cliente_alta before insert on informes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists informes_cliente_cambio before update of client_id on informes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists informes_anuncios_cliente_alta before insert on informes_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists informes_anuncios_cliente_cambio before update of client_id on informes_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists inspiracion_cuentas_cliente_alta before insert on inspiracion_cuentas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists inspiracion_cuentas_cliente_cambio before update of client_id on inspiracion_cuentas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists inspiracion_publicaciones_cliente_alta before insert on inspiracion_publicaciones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists inspiracion_publicaciones_cliente_cambio before update of client_id on inspiracion_publicaciones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists lo_mejor_anuncios_cliente_alta before insert on lo_mejor_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists lo_mejor_anuncios_cliente_cambio before update of client_id on lo_mejor_anuncios
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists marca_propuestas_cliente_alta before insert on marca_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists marca_propuestas_cliente_cambio before update of client_id on marca_propuestas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists mercado_clientes_cliente_alta before insert on mercado_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists mercado_clientes_cliente_cambio before update of client_id on mercado_clientes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_competencia_cliente_alta before insert on metricas_competencia
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_competencia_cliente_cambio before update of client_id on metricas_competencia
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_cuenta_cliente_alta before insert on metricas_cuenta
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_cuenta_cliente_cambio before update of client_id on metricas_cuenta
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_publicacion_cliente_alta before insert on metricas_publicacion
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists metricas_publicacion_cliente_cambio before update of client_id on metricas_publicacion
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists planes_campana_cliente_alta before insert on planes_campana
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists planes_campana_cliente_cambio before update of client_id on planes_campana
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists postpeer_perfiles_cliente_alta before insert on postpeer_perfiles
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists postpeer_perfiles_cliente_cambio before update of client_id on postpeer_perfiles
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists programar_lotes_cliente_alta before insert on programar_lotes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists programar_lotes_cliente_cambio before update of client_id on programar_lotes
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists publicaciones_programadas_cliente_alta before insert on publicaciones_programadas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists publicaciones_programadas_cliente_cambio before update of client_id on publicaciones_programadas
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists tendencias_palabras_cliente_alta before insert on tendencias_palabras
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists tendencias_palabras_cliente_cambio before update of client_id on tendencias_palabras
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists tendencias_videos_cliente_alta before insert on tendencias_videos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists tendencias_videos_cliente_cambio before update of client_id on tendencias_videos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists ventas_semana_cliente_alta before insert on ventas_semana
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists ventas_semana_cliente_cambio before update of client_id on ventas_semana
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists videos_proyectos_cliente_alta before insert on videos_proyectos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists videos_proyectos_cliente_cambio before update of client_id on videos_proyectos
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists videos_versiones_cliente_alta before insert on videos_versiones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists videos_versiones_cliente_cambio before update of client_id on videos_versiones
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists voz_cliente_cliente_alta before insert on voz_cliente
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;

create trigger if not exists voz_cliente_cliente_cambio before update of client_id on voz_cliente
when new.client_id is not null and exists (select 1 from clients c where c.id = new.client_id and c.owner_id <> new.owner_id)
BEGIN
  select raise(abort, 'cliente de otro espacio');
END;
