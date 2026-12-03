-- ============================================================
-- La galería del Estudio: PROYECTOS
--
-- Un proyecto es una carpeta de tipo «proyecto» (sin CHECK en `tipo`: se valida en código) que la galería enseña como
-- UNA tarjeta: los videos de una canción o una campaña con sus versiones apiladas, sus portadas y sus reels. Un video
-- animado ya tenía su carpeta de tipo «reel» con sus fondos y renders; para que varios reels del mismo proyecto
-- («BENDECIDOS» tenía cuatro, más su Short y siete portadas, todo suelto) vivan juntos sin anidar carpetas, la carpeta
-- de un carrusel o un reel puede apuntar a su proyecto:
--
--   estudio_carpetas.proyecto_id   El id de la carpeta del proyecto, o null. Sólo un nivel: un proyecto no va dentro de
--                                  otro (worker/lib/estudio/galeria.js, `ponerEnProyecto`).
--
-- Los archivos no cambian: uno suelto entra en el proyecto con su `carpeta_id`, como en cualquier carpeta.
-- ============================================================

alter table estudio_carpetas add column proyecto_id text;
create index if not exists estudio_carpetas_proyecto on estudio_carpetas(client_id, proyecto_id);
