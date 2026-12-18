-- ============================================================
-- 0091 · Las REDES de cada empresa por el PORTAFOLIO de la agencia (Fase 3 de docs/propuesta-calendario-para-empresas.md)
--
-- Un emprendedor añade el portafolio comercial de la agencia como socio en Meta y le comparte su página, su Instagram y
-- su cuenta publicitaria. La agencia las ve con SU conexión de Meta, y quien lleva la plataforma escoge en /plataforma
-- cuáles van al espacio de esa empresa. Allí llegan como COPIAS (la página y su Instagram con el token de la página; la
-- cuenta publicitaria, su fila): en la agencia no se mueve ni se quita nada.
--
-- La conexión de esa empresa es DELEGADA: su fila de integracion_meta lleva `delegada_de` (el espacio de la agencia) y
-- NINGÚN token de persona. Lo que necesita el de la persona (los anuncios, la biblioteca) lo pide en el momento a la
-- fila de la agencia (worker/lib/plataforma.js, `conexionEfectiva`), y sólo para las cuentas copiadas en su espacio;
-- lo que lista TODO lo que ve ese token (/me/accounts, /me/adaccounts) se niega en un espacio delegado. Así la empresa
-- no ve las páginas ni las cuentas de los clientes de la agencia, ni de las otras empresas.
--
-- Las filas que ya hay quedan con `delegada_de` null: la conexión de siempre, igual que hasta hoy.
-- ============================================================

pragma foreign_keys = on;

alter table integracion_meta add column delegada_de text references users(id) on delete cascade;

create index if not exists idx_integracion_meta_delegada on integracion_meta(delegada_de);
