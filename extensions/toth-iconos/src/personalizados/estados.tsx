/**
 * Las marcas de estado: casillas, chinche, rastreo, modos de dibujo y el
 * punto de mira activado.
 *
 * En todas el relleno ES el significado (marcado contra sin marcar, fijado contra
 * suelto, rastreado contra sin rastrear, relleno contra contorno): por eso son de las
 * pocas con una forma sólida (`fill="currentColor"`), y cada par se ve distinto.
 * La marca de verificación de una forma sólida no es un trazo (sería del mismo color
 * que el fondo y no se vería): es un hueco recortado en la forma, con la regla
 * `evenodd`. Esas formas llevan `stroke="none"` para que el trazo que pone `Svg` no
 * se coma el hueco; su borde exterior es el mismo que el del contorno de su pareja
 * (de 1 a 23 en el disco, de 0 a 24 en la casilla: ver `CheckBoxUnchecked`).
 *
 * Todas pintan con currentColor: el color lo pone quien las usa (el original traía el
 * azul del tema escrito a mano en las casillas y `text-highlight` lo ponen los que
 * dibujan el rastreo). Ninguna es de estado (`estado`): ver `mapa.js`.
 */

import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

/** Casilla marcada: un cuadrado redondeado sólido con la marca de verificación recortada. */
export const CheckBoxChecked = ({ tam = 12, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
      d="M6 0h12a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6ZM7.29 11.66L10.12 14.33L16.62 6.94A1.3 1.3 0 0 1 18.58 8.66L10.28 18.07L5.51 13.54A1.3 1.3 0 0 1 7.29 11.66Z"
    />
  </Svg>
);

/**
 * Casilla sin marcar: el mismo cuadrado redondeado, sólo su contorno. Las dos casillas
 * son las únicas que llegan al borde de la cuadrícula (de 0 a 24): a 12 px el trazo de 2
 * unidades es de 1 px y, centrado en la unidad 1, cae justo en el primer píxel (nítido, como
 * el del original) en vez de repartirse entre dos y verse gris. No se recorta: el trazo
 * termina en el borde del `viewBox`.
 */
export const CheckBoxUnchecked = ({ tam = 12, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="1"
      y="1"
      width="22"
      height="22"
      rx="5"
    />
  </Svg>
);

/** Chinche fijada: la misma chinche que `pin` (Lucide), pero rellena. */
export const PinFill = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M12 17v5" />
    <path
      fill="currentColor"
      d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"
    />
  </Svg>
);

/** Rastreado: un disco sólido con la marca de verificación recortada. */
export const StatusTracked = ({ tam = 16, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
      d="M12 1a11 11 0 1 0 0 22a11 11 0 1 0 0-22ZM7.96 11.38L10.39 13.67L15.73 7.39A1.4 1.4 0 0 1 17.87 9.21L10.61 17.73L6.04 13.42A1.4 1.4 0 0 1 7.96 11.38Z"
    />
  </Svg>
);

/** Sin rastrear: el mismo disco, vacío. */
export const StatusUntracked = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <circle
      cx="12"
      cy="12"
      r="10"
    />
  </Svg>
);

/** Sólo relleno: un cuadrado sólido, sin contorno. */
export const DisplayFillOnly = ({ tam = 18, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="2"
      y="2"
      width="20"
      height="20"
      rx="3"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);

/** Sólo contorno: el cuadrado vacío. */
export const DisplayOutlineOnly = ({ tam = 18, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="2"
    />
  </Svg>
);

/** Relleno y contorno: el cuadrado vacío con otro sólido adentro, separado por un hueco. */
export const DisplayFillAndOutline = ({ tam = 18, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="2"
    />
    <rect
      x="6.5"
      y="6.5"
      width="11"
      height="11"
      rx="1"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);

/**
 * Punto de mira activado: el de Lucide (`Crosshair`: círculo y cuatro marcas) con el
 * cuarto de abajo a la derecha cedido a una insignia sólida con la marca de verificación
 * recortada. El círculo queda abierto ahí y las marcas de ese lado se van, para que la
 * insignia no se pegue al trazo.
 */
export const ToolCrosshairChecked = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M12 22A10 10 0 1 1 22 12" />
    <path d="M2 12h4M12 2v4" />
    <path
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
      d="M17.5 12.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10ZM15.85 17.11L16.79 17.99L19.25 14.82A0.95 0.95 0 0 1 20.75 15.98L17.01 20.81L14.55 18.49A0.95 0.95 0 0 1 15.85 17.11Z"
    />
  </Svg>
);
