-- ============================================================
-- EL NÚMERO DE WHATSAPP DE LOS ANUNCIOS de cada cliente
--
-- Una columna más en `anuncios_clientes` (0041, ya en la capa de acceso con su `client_id`): sólo dígitos, con su código
-- de país, o "" si nadie lo ha escogido. La primera campaña a WhatsApp de un cliente lo pide; después sale ya puesto y se
-- puede cambiar en cada una. La escribe worker/lib/whatsappAnuncios.js con `actualizar` y SÓLO esta columna.
--
-- Nada de lo que hay se toca: una columna con valor por defecto.
-- ============================================================

alter table anuncios_clientes add column whatsapp_anuncios text not null default '';
