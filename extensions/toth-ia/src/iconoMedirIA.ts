/**
 * El ícono del botón «Medir IA».
 *
 * Lo dibuja toth-iconos (el ángulo con las letras «AI») bajo un nombre que
 * OHIF no trae. Pero toth-ia no debe depender de que esa extensión esté: sin
 * ella, un nombre que el registro `Icons` no tiene se dibuja como el texto
 * «Missing Icon». Por eso, al registrarse, deja el nombre apuntando al ángulo
 * de siempre si nadie lo dibujó todavía. Da igual cuál se registre primero:
 * toth-iconos pisa el provisorio si llega después, y si llegó antes éste no
 * toca nada.
 */

import { createElement } from 'react';

/** El nombre que dibuja toth-iconos (`src/nuevos.ts`); una prueba vigila que coincida. */
export const ICONO_MEDIR_IA = 'tool-angle-ia';

/**
 * Si el registro no tiene `ICONO_MEDIR_IA`, lo agrega como el ángulo de la
 * barra. `ByName` busca `tool-angle` al dibujar, así que sigue a lo que otra
 * extensión ponga ahí.
 *
 * @param Icons el registro de ui-next (`Icons`)
 * @returns `true` si agregó el provisorio; `false` si ya había un ícono
 */
export function asegurarIconoMedirIA(Icons: Record<string, any>): boolean {
  if (Icons[ICONO_MEDIR_IA]) {
    return false;
  }
  Icons.addIcon(ICONO_MEDIR_IA, props =>
    createElement(Icons.ByName, { ...props, name: 'tool-angle' })
  );
  return true;
}
