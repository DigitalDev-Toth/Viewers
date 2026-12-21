/**
 * Las herramientas de la barra que Lucide no trae: medición y regiones.
 *
 * Un mismo idioma para medir: una línea con sus dos puntos de agarre es una
 * medida (como las que deja la herramienta en la imagen). Las regiones se
 * distinguen por su borde: mano alzada ondulado, spline suave con nodos,
 * livewire abierto y quebrado, que salta de borde en borde hasta el cursor.
 */

import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

/** Bidireccional: el eje largo y el eje corto, cruzados en ángulo recto, con sus agarres. */
export const ToolBidirectional = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M6 18 18 6" />
    <path d="m9.5 9.5 5 5" />
    <circle
      cx="4.5"
      cy="19.5"
      r="1.5"
    />
    <circle
      cx="19.5"
      cy="4.5"
      r="1.5"
    />
    <circle
      cx="8"
      cy="8"
      r="1.5"
    />
    <circle
      cx="16"
      cy="16"
      r="1.5"
    />
  </Svg>
);

/**
 * Ángulo de Cobb: los dos platillos vertebrales inclinados y sus perpendiculares,
 * que se cruzan entre ellos (la construcción de la escoliosis).
 */
export const ToolCobbAngle = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="m3 3 18 5.5M3 21l18-5.5" />
    <path d="M12 5.75 8.8 16.3M12 18.25 8.8 7.7" />
  </Svg>
);

/** Calibrar: la cota de la distancia conocida sobre la regla que se ajusta a ella. */
export const ToolCalibrate = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 4v5M21 4v5M3 6.5h18" />
    <rect
      x="3"
      y="13"
      width="18"
      height="7"
      rx="1.5"
    />
    <path d="M7.5 13v3M12 13v3M16.5 13v3" />
  </Svg>
);

/** Elipse: una elipse sola, apaisada (Lucide 0.379 no la trae). */
export const ToolEllipse = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <ellipse
      cx="12"
      cy="12"
      rx="10"
      ry="6.5"
    />
  </Svg>
);

/** Región a mano alzada: un contorno cerrado de borde ondulado, sin nodos. */
export const ToolFreehandRoi = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M8 4.5c1.6-.9 2.9.5 4.5-.2 1.8-.8 3.6-.6 4.9.9 1.2 1.4.4 2.9 1.4 4.3 1 1.5 1.3 3.4.1 4.9-1.1 1.4-.6 3-2 4.2-1.4 1.1-3.2.6-4.7 1.2-1.6.7-3.6.6-4.8-.7-1.1-1.2-.4-2.7-1.6-3.9C4.6 14 3.8 12 4.7 10.3c.8-1.5 0-2.8 1-4.1.6-.8 1.4-1.2 2.3-1.7z" />
  </Svg>
);

/** Región spline: una curva cerrada y suave que pasa por tres nodos de control. */
export const ToolSplineRoi = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M5.2 7.88C5.9 6.58 7.01 5.46 8 4.8C9.75 3.63 13 3.3 15 4C16.11 4.39 17.39 5.21 18.39 6.24M19.79 12.19C19.37 14.02 18.51 15.94 17.5 17C16.52 18.03 14.85 19.06 13.2 19.53M7.64 17.34C6.87 16.35 6.13 15.16 5.57 14.02" />
    <circle
      cx="4.5"
      cy="11"
      r="2"
    />
    <circle
      cx="20"
      cy="9"
      r="2"
    />
    <circle
      cx="10"
      cy="19.5"
      r="2"
    />
  </Svg>
);

/**
 * Livewire: un trazo abierto y quebrado (se pega al borde a saltos) desde el nodo
 * de partida hasta el ancla cuadrada del cursor.
 */
export const ToolMagneticRoi = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <circle
      cx="5.5"
      cy="18.5"
      r="2.5"
    />
    <path d="M7.7 16.8 9.5 13l2.5-1 1.5-3 3.5-1.5" />
    <rect
      x="17"
      y="3.5"
      width="4"
      height="4"
      rx="1"
    />
  </Svg>
);

/**
 * Libre: una línea abierta a mano alzada, un trazo que serpentea sin cerrarse ni llevar nodos
 * (no es una región: la de mano alzada es el contorno cerrado de `ToolFreehandRoi`).
 */
export const ToolFreehand = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 17c2-6 4-10 6-6s2 7 5 3 3-8 7-8" />
  </Svg>
);

/**
 * Polígono a mano alzada: un contorno cerrado de lados rectos y desiguales, con esquinas y sin
 * simetría (ni el borde ondulado de `ToolFreehandRoi` ni el pentágono regular de Lucide).
 */
export const ToolFreehandPolygon = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 12 7 5l6 2 3-3 5 8-6 2 1 7-7-2z" />
  </Svg>
);

/** Líneas de referencia: la línea de corte de otro plano, a trazos, cruzando el encuadre. */
export const ToolReferenceLines = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3M3 15v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" />
    <path d="M3 12h3M10.5 12h3M18 12h3" />
  </Svg>
);

/** Sincronizar pilas: las dos imágenes y, debajo, la flecha de dos puntas que las une. */
export const ToolStackImageSync = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="3"
      width="7"
      height="8"
      rx="1.5"
    />
    <rect
      x="14"
      y="3"
      width="7"
      height="8"
      rx="1.5"
    />
    <path d="M3 17h18M6 14l-3 3 3 3M18 14l3 3-3 3" />
  </Svg>
);

/** Ventana en una región: el encuadre y, en su esquina, el disco de contraste medio encendido. */
export const ToolWindowRegion = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M10 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5" />
    <circle
      cx="16.5"
      cy="16.5"
      r="5"
    />
    <path
      fill="currentColor"
      d="M16.5 11.5a5 5 0 0 1 0 10z"
    />
  </Svg>
);

/**
 * Nivel de ventana: un disco con la mitad derecha sólida (el brillo y el contraste, de oscuro a claro).
 * La mitad llena es el significado; con el medio disco chico de Lucide `Contrast` se leía como una "D".
 */
export const ToolWindowLevel = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <circle
      cx="12"
      cy="12"
      r="9"
    />
    <path
      fill="currentColor"
      d="M12 3a9 9 0 0 1 0 18z"
    />
  </Svg>
);

/**
 * Invertir: un cuadrado partido en diagonal con una mitad sólida (la imagen y su negativo). Es cuadrado
 * y diagonal para no confundirse con el disco partido del nivel de ventana, que está al lado en la barra.
 */
export const ToolInvert = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="2.5"
    />
    <path
      fill="currentColor"
      d="M3.73 3.73 20.27 20.27A2.5 2.5 0 0 1 18.5 21h-13A2.5 2.5 0 0 1 3 18.5v-13a2.5 2.5 0 0 1 .73-1.77z"
    />
  </Svg>
);

/** Color de la fusión: el encuadre de la imagen y, en su esquina, la gota de color. */
export const ToolFusionColor = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M9.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5" />
    <path d="M16.5 22a4.5 4.5 0 0 0 4.5-4.5c0-1.4-.7-2.6-1.9-3.7S17 11.7 16.5 10c-.5 1.7-1.5 3.1-2.6 4.1S12 16.1 12 17.5a4.5 4.5 0 0 0 4.5 4.5z" />
  </Svg>
);

/**
 * Ultrasonido direccional: el sector del barrido (el abanico de la sonda) y, adentro, el calibre
 * de la medida, un trazo con sus dos topes.
 */
export const ToolUltrasoundBidirectional = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M12 3 2 16.75A17 17 0 0 0 22 16.75z" />
    <path d="M12 10v6M10 10h4M10 16h4" />
  </Svg>
);
