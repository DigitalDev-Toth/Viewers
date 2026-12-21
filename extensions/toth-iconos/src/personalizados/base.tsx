/**
 * La base de los íconos propios: el `<svg>` con el estilo del visor.
 *
 * Los íconos que Lucide no tiene se dibujan acá, en la misma cuadrícula de 24,
 * con el mismo trazo redondeado de `TRAZO`, para que no se note cuál es cuál.
 * Un ícono propio es un componente que pone sus trazos dentro de `Svg`:
 *
 *   export const Prueba = ({ tam = 24, ...props }: PropsIcono) => (
 *     <Svg tam={tam} {...props}>
 *       <path d="M4 12h16" />
 *     </Svg>
 *   );
 *
 * El tamaño y el estado no se escriben en el ícono: los decide la tabla
 * (`mapa.js`) y `reemplazos.ts` se los pasa como `tam`, `alto` y `estado`.
 * Sólo se rellena una forma (`fill="currentColor"`) donde el relleno es el
 * significado del ícono (marcado / sin marcar, fijado / suelto…).
 */

import React from 'react';
import type { ComponentType, SVGProps } from 'react';

import { COLOR_ESTADO, trazoPorTam } from '../estilo.js';
import type { Estado } from '../mapa.js';

/** Lo que `reemplazos.ts` le pasa a un ícono propio además de lo del llamador. */
export type PropsIcono = SVGProps<SVGSVGElement> & {
  tam?: number;
  alto?: number;
  estado?: Estado;
};

/** Un ícono del registro `Icons`: un componente que dibuja un `<svg>`. */
export type IconComponent = ComponentType<PropsIcono>;

export type PropsSvg = SVGProps<SVGSVGElement> & {
  /** Ancho del espacio, en píxeles; el alto es el mismo salvo que haya `alto`. */
  tam: number;
  /** Alto del espacio, si no es cuadrado. El glifo queda centrado, sin deformarse. */
  alto?: number;
  /** Si es de estado, el trazo toma el color de la variable del tema. */
  estado?: Estado;
};

/**
 * El `<svg>` de un ícono propio: cuadrícula de 24, sin relleno, trazo
 * `currentColor` (o el color del estado) redondeado y de grosor `trazoPorTam`.
 * Lo que pase el llamador (`className`, `width`, `height`, `aria-*`…) va al
 * final y manda.
 */
export function Svg({ tam, alto, estado, children, ...resto }: PropsSvg) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tam}
      height={alto ?? tam}
      fill="none"
      stroke={estado ? COLOR_ESTADO[estado] : 'currentColor'}
      strokeWidth={trazoPorTam(tam)}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...resto}
    >
      {children}
    </svg>
  );
}
