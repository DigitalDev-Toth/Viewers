/**
 * El estilo común de los íconos del visor: el grosor del trazo y el color de
 * los íconos de estado.
 *
 * Lo comparten el envoltorio de Lucide (`lucide.tsx`) y la base de los íconos
 * propios (`personalizados/base.tsx`), para que un cambio acá cambie los dos.
 *
 * JS puro, sin React, para poder probarlo con `node --test`.
 */

/**
 * El grosor del trazo, en unidades de la cuadrícula de 24 (el mismo valor que
 * trae Lucide por defecto). Una sola constante: cambiarla cambia todo el juego.
 */
export const TRAZO = 2;

/**
 * El grosor del trazo de un ícono de `tam` de ancho. Hoy es el mismo para todos
 * los tamaños; es función de `tam` para poder afinar los de 28 si, al verlos en
 * el visor, el trazo se ve más grueso que en los de 24.
 *
 * @param {number} tam
 * @returns {number}
 */
// eslint-disable-next-line no-unused-vars
export function trazoPorTam(tam) {
  return TRAZO;
}

/**
 * El color de cada estado: la variable del tema (`platform/app/public/cuidate/theme.css`)
 * que ya trae el tono legible sobre el fondo oscuro. Es lo único, además de
 * `currentColor`, que un ícono puede tener como color.
 *
 * @type {Record<import('./mapa.js').Estado, string>}
 */
export const COLOR_ESTADO = {
  success: 'var(--success-text)',
  info: 'var(--info-text)',
  warning: 'var(--warning-text)',
  error: 'var(--error-text)',
};
