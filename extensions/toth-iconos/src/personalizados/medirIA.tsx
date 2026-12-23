/**
 * El ícono de «Medir IA»: el ángulo de la barra (`tool-angle`) con las letras
 * «AI» en su esquina vacía de arriba a la izquierda, porque la medición la hace
 * un modelo.
 *
 * No está en `PERSONALIZADOS`: no reemplaza ningún ícono de OHIF, es un nombre
 * nuevo (`tool-angle-ia`, ver `../nuevos.ts`). Por eso las reglas que las
 * pruebas exigen a los demás dibujos no le tocan, y se aparta de dos a
 * propósito, las dos para que las letras quepan:
 *
 *  - El triángulo es el de `tool-angle` (Lucide `TriangleRight`) al 88 %, anclado
 *    en su esquina inferior derecha: con letras un 20 % más grandes que la
 *    primera prueba, a tamaño completo la «I» tocaba la hipotenusa. Lleva
 *    sus coordenadas ya escaladas, con el trazo de siempre.
 *  - Las letras llevan trazo 1.9 y no 2: a 2 se cierra el hueco de la «A».
 */

import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

export const ToolAngleIA = ({ tam = 28, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M22 18.24a1.76 1.76 0 0 1-1.76 1.76H5.28c-.968 0-1.144-.528-.352-1.144L20.592 6.184c.792-.616 1.408-.352 1.408.616Z" />
    <path
      strokeWidth={1.9}
      d="M2.6 10.76 5.72 2.6l3.12 8.16M3.79 8.15h3.86M11.34 2.8v7.96"
    />
  </Svg>
);
