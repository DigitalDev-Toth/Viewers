/**
 * Las pestañas de los paneles laterales: cada una dice lo que guarda el panel.
 *
 * Se dibujan en la misma cuadrícula de 24 que el resto; la tabla las pide a
 * 22 px (23 de alto los estudios, 23 de ancho la región con umbral).
 */

import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

/** Estudios: la lista de estudios, cada uno con su miniatura y su texto. */
export const TabStudies = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="3"
      width="7"
      height="7"
      rx="1.5"
    />
    <rect
      x="3"
      y="14"
      width="7"
      height="7"
      rx="1.5"
    />
    <path d="M14 5h7M14 8h4M14 16h7M14 19h4" />
  </Svg>
);

/** Segmentación: una región pintada, el círculo rayado. */
export const TabSegmentation = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <circle
      cx="12"
      cy="12"
      r="9"
    />
    <path d="m6.5 17.5 11-11M10.5 19.5l9-9M4.5 13.5l9-9" />
  </Svg>
);

/** Mediciones lineales: una medida, la línea con sus dos agarres. */
export const TabLinear = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <circle
      cx="5"
      cy="19"
      r="2"
    />
    <circle
      cx="19"
      cy="5"
      r="2"
    />
    <path d="m6.5 17.5 11-11" />
  </Svg>
);

/** Región con umbral: las esquinas de la región marcada y el umbral que sube y baja. */
export const TabRoiThreshold = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
    <path d="m8 10.5 4-4 4 4M8 13.5l4 4 4-4" />
  </Svg>
);

/** Datos del paciente: la ficha con su foto y sus datos. */
export const TabPatientInfo = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="4"
      width="18"
      height="16"
      rx="2"
    />
    <circle
      cx="9"
      cy="9.5"
      r="2"
    />
    <path d="M5.5 17.5a3.5 3 0 0 1 7 0M15 10h3M15 14.5h3" />
  </Svg>
);

/** 4D: las letras, como en el original; el volumen en el tiempo no cabe en un glifo. */
export const Tab4D = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M9 15H2.5L8 5v14" />
    <path d="M13 5v14h1.5a7 7 0 0 0 0-14z" />
  </Svg>
);

/** Contornos: dos curvas de nivel irregulares, la de adentro corrida hacia un lado (no una diana). */
export const TabContours = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M4 17c-2-4 0-10 5-12.5S19 2.5 20.5 6s-.5 6-3 8-4.5 6.5-8.5 6.5C7 20.5 5 19 4 17z" />
    <path d="M12 8.5c1.5-1.5 4.5-1.8 5.3 0s-.5 3.5-2.3 4.3-4 .3-4.2-1.4c-.1-1.1.4-2.1 1.2-2.9z" />
  </Svg>
);
