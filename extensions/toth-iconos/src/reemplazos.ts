/**
 * De la tabla de decisiones (`mapa.js`) a los componentes que `index.tsx` pone
 * en el registro `Icons`.
 */

import { createElement } from 'react';

import { iconoLucide } from './lucide';
import { MAPA } from './mapa.js';
import type { Entrada } from './mapa.js';
import { PERSONALIZADOS } from './personalizados';
import type { IconComponent } from './personalizados/base';

/**
 * Qué se reemplaza. `'piloto'`: sólo las entradas marcadas `piloto` en la
 * tabla, el primer lote que revisa el dueño en el visor. `'todo'`: todas las que
 * tienen ícono hecho. El dueño aprobó el piloto: ahora es `'todo'` (las `pendiente`
 * siguen fuera hasta que se dibujan).
 */
export const ACTIVAR: 'piloto' | 'todo' = 'todo';

/**
 * Un ícono propio con el tamaño, el alto y el estado que dice la tabla: el
 * dibujo no los repite. Lo que pase el llamador manda.
 */
function conLoDeLaTabla(Propio: IconComponent, entrada: Entrada): IconComponent {
  const Icono: IconComponent = props =>
    createElement(Propio, {
      tam: entrada.tam,
      alto: entrada.alto,
      estado: entrada.estado,
      ...props,
    });
  Icono.displayName = `Propio(${entrada.custom})`;
  return Icono;
}

/**
 * El componente de una entrada que reemplaza (`lucide` o `custom`). Lanza si el
 * nombre de Lucide no existe o si el custom no está en `personalizados`: es un
 * error de quien edita la tabla y conviene que salte al armar, no al dibujar.
 */
export function componenteDe(
  entrada: Entrada,
  personalizados: Record<string, IconComponent>
): IconComponent {
  // Las pruebas de la tabla garantizan que toda entrada que reemplaza trae `tam`.
  const tam = entrada.tam as number;

  if (entrada.lucide !== undefined) {
    return iconoLucide(entrada.lucide, tam, entrada.estado, entrada.alto, entrada.caja);
  }

  if (entrada.custom !== undefined) {
    const Propio = personalizados[entrada.custom];
    if (!Propio) {
      throw new Error(
        `toth-iconos: "${entrada.custom}" no está en PERSONALIZADOS (src/personalizados/index.ts)`
      );
    }
    return conLoDeLaTabla(Propio, entrada);
  }

  throw new Error('toth-iconos: una entrada que reemplaza lleva `lucide` o `custom`');
}

/**
 * Nombre kebab → componente, para las entradas que se reemplazan: nunca las
 * `conserva` ni las `pendiente` (su dibujo no existe todavía) y, con `'piloto'`,
 * sólo las `piloto`.
 */
export function construirReemplazos(
  mapa: Record<string, Entrada>,
  personalizados: Record<string, IconComponent>,
  activar: 'piloto' | 'todo'
): Record<string, IconComponent> {
  const reemplazos: Record<string, IconComponent> = {};

  Object.entries(mapa).forEach(([nombre, entrada]) => {
    if (entrada.conserva !== undefined || entrada.pendiente) {
      return;
    }
    if (activar === 'piloto' && !entrada.piloto) {
      return;
    }
    reemplazos[nombre] = componenteDe(entrada, personalizados);
  });

  return reemplazos;
}

export const REEMPLAZOS = construirReemplazos(
  MAPA as Record<string, Entrada>,
  PERSONALIZADOS,
  ACTIVAR
);
