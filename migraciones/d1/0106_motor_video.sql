-- ============================================================
-- UN MOTOR DE VIDEO PARA TODO (Ajustes → IA)
--
-- El calendario recomienda un motor según el video (MiniMax H3 para producto y clips, Muse Video 2 para quien habla y
-- lo largo). La agencia pidió poder escoger UNO para todo, y cambiarlo cuando quiera.
--
--   motor_video: el id de un modelo de video del catálogo (src/lib/estudioCatalogo.js). Nulo = «Recomendado», como nace.
--
-- Lo cambia sólo el administrador (PUT /api/ajustes, que comprueba el id contra el catálogo). Un cliente puede tener lo
-- suyo en su kit (`kit.modelos.video`: un id o «recomendado»). La regla: src/lib/motorDeVideo.js. Un id que se retire
-- después no rompe nada: se lee como «Recomendado».
-- ============================================================

alter table ajustes_espacio add column motor_video text check (motor_video is null or length(motor_video) <= 80);
