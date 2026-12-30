-- ============================================================
-- LAS COPIAS LIGERAS DE LO QUE YA ESTABA (la página del cliente y el mes)
--
-- Cada imagen y cada video de un mes tienen su copia ligera en R2 (worker/lib/estudio/miniaturas.js); la de un video es
-- un cuadro nítido suyo. Las hace la subida, la primera vista y, para lo de antes, la tarea «copias» del cron.
--
--   copias_de: el `updated_at` del mes la última vez que se comprobó que las tiene todas. Distinto del de ahora: el mes
--   cambió y hay que mirarlo. Así el cron no lee los mismos meses enteros (hasta 300 kB cada uno) en cada vuelta.
-- ============================================================

alter table calendars add column copias_de text;
