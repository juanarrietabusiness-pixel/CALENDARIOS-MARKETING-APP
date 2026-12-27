-- ============================================================
-- 0102 · LO ESENCIAL de cada marca
--
-- `clients.esencial`: lo que hace falta saber de una empresa para que nada de lo que se crea falte a la verdad, en una
-- sola ficha corta que se llena de un paso a la vez (src/lib/esencialMarca.js): cómo la encuentran, qué vende, qué
-- busca (ventas, seguidores o las dos), cómo trata a su gente (tú o usted), qué no se dice nunca, si se graba, si
-- quiere imagen nueva y a quién mira de su competencia. Vale igual para un cliente de la agencia que para un negocio.
-- De ella sale una PAUTA del cerebro (worker/lib/esencial.js): lo que la IA y Claude cumplen siempre. NULL = sin llenar.
-- ============================================================

pragma foreign_keys = on;

alter table clients add column esencial text check (esencial is null or json_valid(esencial));
