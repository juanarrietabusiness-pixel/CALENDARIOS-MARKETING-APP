import { useAnchoAmplio } from "./useAnchoAmplio";

/** ¿Es la pantalla del teléfono (la de la barra de abajo: por debajo de 1024 px)? Se vuelve a pintar al cruzar. */
export const useEsTelefono = () => !useAnchoAmplio(1024, true);
