/**
 * Las herramientas y acciones de segmentación que Lucide no trae.
 *
 * Una región segmentada se dibuja como un contorno orgánico (la mancha) y se la distingue por lo
 * que lleva: un punto de captación (PET), los ejes de una medida (bidireccional), el más y el
 * menos de editarla. Las tres operaciones de combinar son diagramas de conjuntos sobre la misma
 * pareja de cuadrados, A arriba a la izquierda y B abajo a la derecha, y ahí el relleno ES el
 * significado: lo sólido es lo que queda (la unión, A sin B, la intersección). Por eso estas
 * tres, el punto de PET y la herramienta de región de ventana son de los pocos con una forma
 * sólida (`fill="currentColor"`).
 *
 * Los tres diagramas de ayuda de combinar (`helper-combine-*`, con las letras A y B) se
 * conservan: no son íconos de botón.
 */

import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

/** Región con umbral: el rectángulo de la región y el nivel de corte, un pulso que sube y baja. */
export const ToolCreateThreshold = ({ tam = 24, ...props }: PropsIcono) => (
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
    <path d="M6.5 15.5H9V9h6v6.5h2.5" />
  </Svg>
);

/** Segmentar en PET: la lesión es el punto caliente (sólido), y el contorno la rodea. */
export const ToolPETSegment = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M21.2 15.4C20.8 16.9 18.3 18.4 16.7 19C15.2 19.6 13.4 19.1 11.8 19C10.1 18.9 8.4 19.1 7 18.4C5.6 17.7 3.8 16 3.4 14.5C2.9 12.9 3.7 10.8 4.3 9.2C5 7.6 6 6 7.3 5C8.6 4.1 10.8 3.4 12.3 3.6C13.8 3.8 15.3 5.2 16.5 6.3C17.7 7.3 18.8 8.3 19.6 9.8C20.4 11.3 21.7 13.8 21.2 15.4z" />
    <circle
      cx="12"
      cy="12"
      r="2.4"
      fill="currentColor"
      stroke="none"
    />
  </Svg>
);

/**
 * Interpolar: las rebanadas de un volumen apiladas, cortas en los extremos y largas en el medio.
 * El borde de la pila dibuja el cuerpo que se rellena entre las rebanadas pintadas.
 */
export const ToolInterpolation = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M9 4h6M6.5 8h11M3 12h18M6.5 16h11M9 20h6" />
  </Svg>
);

/**
 * Bidireccional de un segmento: la mancha alargada y, adentro, sus dos ejes, el largo y el corto,
 * en ángulo recto y alineados con ella (no una equis dentro de un círculo).
 */
export const ToolBidirectionalSegment = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M20.7 6.5C21.6 7.8 20.7 11 20 12.6C19.3 14.1 17.5 14.8 16.4 15.7C15.3 16.6 14.8 17.4 13.5 18.1C12.3 18.7 10.5 19.9 8.9 19.7C7.3 19.5 4.8 18.3 4.1 16.9C3.4 15.6 4 13 4.5 11.5C4.9 9.9 5.9 8.6 6.9 7.7C7.9 6.8 9.2 6.5 10.5 6.1C11.8 5.6 13 5.1 14.7 5.2C16.4 5.3 19.8 5.3 20.7 6.5z" />
    <path d="M6.5 15.4 17.5 8.6M10 9.7l3.2 5.1" />
  </Svg>
);

/**
 * Escultor: el contorno de una región al que un pincel circular empuja y le deja la mordida
 * (el círculo vacío es el pincel).
 */
export const ToolSculptor = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M16.8 6.3A8.5 8.5 0 1 0 16.8 17.7A6 6 0 0 1 16.8 6.3z" />
    <circle
      cx="18.5"
      cy="12"
      r="3"
    />
  </Svg>
);

/** Editar el mapa de etiquetas con un contorno: la mancha, el menos que quita y el más que suma. */
export const ToolLabelmapEditWithContour = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M21.3 14.9C21.2 16.3 20.1 18.3 18.9 19.1C17.8 19.9 15.8 19.7 14.4 19.7C12.9 19.8 11.7 19.9 10.3 19.4C9 19 7 18.2 6.3 17C5.6 15.8 5.9 13.6 6.3 12.2C6.7 10.8 7.8 9.7 8.8 8.7C9.8 7.6 11.1 6.3 12.5 6.1C13.8 5.9 15.6 6.6 16.8 7.3C18 8.1 18.7 9.4 19.4 10.6C20.1 11.9 21.4 13.5 21.3 14.9z" />
    <path d="M10.5 13.5h6M5.5 2.5v6M2.5 5.5h6" />
  </Svg>
);

/** Combinar, unir: los dos cuadrados en una sola pieza sólida. */
export const ActionsCombineMerge = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path
      fill="currentColor"
      d="M5 3h8a2 2 0 0 1 2 2v4h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"
    />
  </Svg>
);

/** Combinar, restar: lo que queda de A (sólido, con la mordida) y B, que sólo marca el hueco. */
export const ActionsCombineSubtract = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="9"
      y="9"
      width="12"
      height="12"
      rx="2"
    />
    <path
      fill="currentColor"
      d="M5 3h8a2 2 0 0 1 2 2v4H9v6H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"
    />
  </Svg>
);

/**
 * Combinar, intersectar: sólo queda lo común. Las esquinas de A y de B son lo que sobra, y el
 * cuadrado sólido del centro, la intersección.
 */
export const ActionsCombineIntersect = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 13V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2M21 11v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-2" />
    <rect
      x="9"
      y="9"
      width="6"
      height="6"
      rx="1"
      fill="currentColor"
    />
  </Svg>
);

/**
 * Bidireccional automático: los ejes largo y corto, en ángulo recto y sin agarres (no es la
 * herramienta que se dibuja a mano), y una chispa, que es lo que lo calcula solo.
 */
export const ActionsBidirectional = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M4.3 10 15.7 18M12.2 10.9l-4.4 6.2" />
    <path d="M17.5 2l1.2 3.3L22 6.5l-3.3 1.2L17.5 11l-1.2-3.3L13 6.5l3.3-1.2z" />
  </Svg>
);
