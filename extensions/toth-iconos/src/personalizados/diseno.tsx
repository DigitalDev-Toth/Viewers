/**
 * Los íconos del diseño del visor: las cuadrículas del selector de diseños (comunes y
 * avanzadas, MPR y 3D), las tres capas de un visor y los cinco interruptores de orientación.
 *
 * DISEÑOS. Su espacio es apaisado (28×18 los comunes, 29×18 los avanzados): una cuadrícula de 24
 * centrada en 18 de alto sólo ocuparía 18 de los 28 de ancho y cada panel saldría de 3 o 4 px. Por
 * eso (ruling R12: «los diseños se dibujan en su propia proporción») no se usa la cuadrícula de
 * 24: cada diseño tiene el `viewBox` de su espacio, uno a uno con los píxeles, con el trazo de 2
 * de `Svg` como todo el juego. El marco cae en píxeles enteros (nítido a 1x), y también los
 * divisores de 1x2, 2x2, MPR, axial primero y 3D principal. No los que parten en tercios los
 * comunes (2x3: x = 9.67 y 18.33) ni los de 3D primero (y = 6.33 y 11.67), ni el que parte por la
 * mitad el ancho de 29 de 3D en cuatro (x = 14.5): caen en medio píxel y a 1x salen como una
 * banda suave, no como un trazo nítido. Son el marco, los divisores (`<line>`) que parten los
 * paneles y nada más: lo que se ve es la disposición, la de los protocolos de colgado
 * (`extensions/cornerstone/src/hps`). El panel 3D va teñido, como en el original (que lo
 * rellenaba con el color de acento): una forma sólida de `currentColor` a un tercio de opacidad,
 * que se distingue del vacío a cualquier tamaño y no lleva un detalle que a 18 px de alto sería
 * una mancha.
 *
 * CAPAS. Una pila de dos cuadrados, el de adelante arriba a la izquierda y el de atrás abajo a
 * la derecha, como en el original: lo que cambia es cuál se destaca. Fondo: el de atrás, sólido;
 * primer plano: el de adelante, sólido; segmentación: el de adelante rayado, como la máscara.
 *
 * ORIENTACIÓN. Una letra (A axial, S sagital, C coronal, R reformateada) sobre el arco con
 * flecha que gira el corte, como el original; el interruptor general lleva un cubo en lugar de
 * la letra (el volumen, sin plano elegido).
 */

import React from 'react';
import type { ReactNode } from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

// ---------------------------------------------------------------------------
// Diseños de la cuadrícula
// ---------------------------------------------------------------------------

/** El alto del espacio de todos los diseños. */
const ALTO = 18;
/** El ancho de los comunes y de los avanzados: lo que dice la tabla (`mapa.js`). */
const ANCHO_COMUN = 28;
const ANCHO_AVANZADO = 29;
/** Cuánto se ve el panel 3D teñido. */
const TINTE_3D = 0.32;
/** El marco: a un píxel del borde del espacio, con las esquinas del original. */
const MARGEN = 1;
const ESQUINA = 2.5;

type PropsDiseno = PropsIcono & { ancho: number; children: ReactNode };

/** El `<svg>` de un diseño: el de `Svg`, con el viewBox de su espacio apaisado. */
function SvgDiseno({ ancho, tam, alto = ALTO, children, ...props }: PropsDiseno) {
  return (
    <Svg
      tam={tam ?? ancho}
      alto={alto}
      viewBox={`0 0 ${ancho} ${ALTO}`}
      {...props}
    >
      {children}
    </Svg>
  );
}

/** Un número sin ruido de decimales, para los atributos. */
const redondear = (valor: number) => Math.round(valor * 100) / 100;

/** La coordenada x de una fracción del marco (0 es el borde izquierdo, 1 el derecho). */
const enX = (ancho: number, fraccion: number) =>
  redondear(MARGEN + (ancho - 2 * MARGEN) * fraccion);
/** La coordenada y de una fracción del marco (0 es el borde de arriba, 1 el de abajo). */
const enY = (fraccion: number) => redondear(MARGEN + (ALTO - 2 * MARGEN) * fraccion);

/** El marco del diseño: el rectángulo redondeado que encierra todos los paneles. */
function Marco({ ancho }: { ancho: number }) {
  return (
    <rect
      x={MARGEN}
      y={MARGEN}
      width={ancho - 2 * MARGEN}
      height={ALTO - 2 * MARGEN}
      rx={ESQUINA}
    />
  );
}

/** Un divisor, de un extremo al otro, dado en fracciones del marco: [x1, y1, x2, y2]. */
function Divisor({ ancho, de }: { ancho: number; de: [number, number, number, number] }) {
  return (
    <line
      x1={enX(ancho, de[0])}
      y1={enY(de[1])}
      x2={enX(ancho, de[2])}
      y2={enY(de[3])}
    />
  );
}

/**
 * El panel 3D: la caja [x0, y0, x1, y1], en fracciones del marco, teñida. Las esquinas que
 * coinciden con las del marco van redondeadas igual, para que el tinte no se salga del trazo.
 */
function Panel3D({ ancho, caja }: { ancho: number; caja: [number, number, number, number] }) {
  const [x0, y0, x1, y1] = [enX(ancho, caja[0]), enY(caja[1]), enX(ancho, caja[2]), enY(caja[3])];
  const radio = (esquina: boolean) => (esquina ? ESQUINA : 0);
  const arriba = caja[1] === 0;
  const abajo = caja[3] === 1;
  const izquierda = caja[0] === 0;
  const derecha = caja[2] === 1;
  const supIzq = radio(arriba && izquierda);
  const supDer = radio(arriba && derecha);
  const infDer = radio(abajo && derecha);
  const infIzq = radio(abajo && izquierda);
  const arco = (r: number, hasta: string) => (r ? `A${r} ${r} 0 0 1 ${hasta}` : '');
  const d = [
    `M${x0 + supIzq} ${y0}`,
    `H${x1 - supDer}`,
    arco(supDer, `${x1} ${y0 + supDer}`),
    `V${y1 - infDer}`,
    arco(infDer, `${x1 - infDer} ${y1}`),
    `H${x0 + infIzq}`,
    arco(infIzq, `${x0} ${y1 - infIzq}`),
    `V${y0 + supIzq}`,
    arco(supIzq, `${x0 + supIzq} ${y0}`),
    'Z',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <path
      d={d}
      fill="currentColor"
      fillOpacity={TINTE_3D}
      stroke="none"
    />
  );
}

const COMUN = ANCHO_COMUN;
const AVANZADO = ANCHO_AVANZADO;

/** 1 × 1: un solo panel. */
export const LayoutCommon1x1 = ({ tam = COMUN, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={COMUN}
    tam={tam}
    {...props}
  >
    <Marco ancho={COMUN} />
  </SvgDiseno>
);

/** 1 × 2: una fila de dos paneles iguales. */
export const LayoutCommon1x2 = ({ tam = COMUN, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={COMUN}
    tam={tam}
    {...props}
  >
    <Marco ancho={COMUN} />
    <Divisor
      ancho={COMUN}
      de={[1 / 2, 0, 1 / 2, 1]}
    />
  </SvgDiseno>
);

/** 2 × 2: dos filas de dos paneles iguales. */
export const LayoutCommon2x2 = ({ tam = COMUN, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={COMUN}
    tam={tam}
    {...props}
  >
    <Marco ancho={COMUN} />
    <Divisor
      ancho={COMUN}
      de={[1 / 2, 0, 1 / 2, 1]}
    />
    <Divisor
      ancho={COMUN}
      de={[0, 1 / 2, 1, 1 / 2]}
    />
  </SvgDiseno>
);

/** 2 × 3: dos filas de tres paneles iguales. */
export const LayoutCommon2x3 = ({ tam = COMUN, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={COMUN}
    tam={tam}
    {...props}
  >
    <Marco ancho={COMUN} />
    <Divisor
      ancho={COMUN}
      de={[1 / 3, 0, 1 / 3, 1]}
    />
    <Divisor
      ancho={COMUN}
      de={[2 / 3, 0, 2 / 3, 1]}
    />
    <Divisor
      ancho={COMUN}
      de={[0, 1 / 2, 1, 1 / 2]}
    />
  </SvgDiseno>
);

/** MPR: los tres cortes (axial, sagital y coronal) en tres columnas iguales. */
export const LayoutAdvancedMPR = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Marco ancho={AVANZADO} />
    <Divisor
      ancho={AVANZADO}
      de={[1 / 3, 0, 1 / 3, 1]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 0, 2 / 3, 1]}
    />
  </SvgDiseno>
);

/** Axial primero: el axial grande a la izquierda y los otros dos cortes apilados a la derecha. */
export const LayoutAdvancedAxialPrimary = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Marco ancho={AVANZADO} />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 0, 2 / 3, 1]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 1 / 2, 1, 1 / 2]}
    />
  </SvgDiseno>
);

/** 3D en cuatro: los tres cortes y el 3D (arriba a la derecha) en una cuadrícula de 2 × 2. */
export const LayoutAdvanced3DFourUp = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Panel3D
      ancho={AVANZADO}
      caja={[1 / 2, 0, 1, 1 / 2]}
    />
    <Marco ancho={AVANZADO} />
    <Divisor
      ancho={AVANZADO}
      de={[1 / 2, 0, 1 / 2, 1]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[0, 1 / 2, 1, 1 / 2]}
    />
  </SvgDiseno>
);

/** 3D principal: el 3D en la mitad de arriba, de lado a lado, y los tres cortes debajo. */
export const LayoutAdvanced3DMain = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Panel3D
      ancho={AVANZADO}
      caja={[0, 0, 1, 1 / 2]}
    />
    <Marco ancho={AVANZADO} />
    <Divisor
      ancho={AVANZADO}
      de={[0, 1 / 2, 1, 1 / 2]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[1 / 3, 1 / 2, 1 / 3, 1]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 1 / 2, 2 / 3, 1]}
    />
  </SvgDiseno>
);

/** Sólo 3D: un solo panel, el 3D. */
export const LayoutAdvanced3DOnly = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Panel3D
      ancho={AVANZADO}
      caja={[0, 0, 1, 1]}
    />
    <Marco ancho={AVANZADO} />
  </SvgDiseno>
);

/** 3D primero: el 3D grande a la izquierda y los tres cortes apilados a la derecha. */
export const LayoutAdvanced3DPrimary = ({ tam = AVANZADO, ...props }: PropsIcono) => (
  <SvgDiseno
    ancho={AVANZADO}
    tam={tam}
    {...props}
  >
    <Panel3D
      ancho={AVANZADO}
      caja={[0, 0, 2 / 3, 1]}
    />
    <Marco ancho={AVANZADO} />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 0, 2 / 3, 1]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 1 / 3, 1, 1 / 3]}
    />
    <Divisor
      ancho={AVANZADO}
      de={[2 / 3, 2 / 3, 1, 2 / 3]}
    />
  </SvgDiseno>
);

// ---------------------------------------------------------------------------
// Capas: una pila de dos cuadrados
// ---------------------------------------------------------------------------

/** El cuadrado de adelante, arriba a la izquierda (cuadrícula de 24, el trazo pasa por 3 y 14). */
const FRENTE = { x: 3, y: 3, width: 11, height: 11, rx: 2.5 };
/** El de atrás, abajo a la derecha, que el de adelante tapa en su esquina de arriba a la izquierda. */
const ATRAS_VISIBLE =
  'M16 10H18.5A2.5 2.5 0 0 1 21 12.5V18.5A2.5 2.5 0 0 1 18.5 21H12.5A2.5 2.5 0 0 1 10 18.5V16';
/** El de atrás, sólido: lo que sobra de su cuadrado fuera del de adelante, con un hueco de 1. */
const ATRAS_SOLIDO =
  'M17 10H18.5A2.5 2.5 0 0 1 21 12.5V18.5A2.5 2.5 0 0 1 18.5 21H12.5A2.5 2.5 0 0 1 10 18.5V17H17Z';

/** Fondo: la capa de atrás es la sólida, y la de adelante sólo su contorno. */
export const LayerBackground = ({ tam = 29, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <rect {...FRENTE} />
    <path
      d={ATRAS_SOLIDO}
      fill="currentColor"
    />
  </Svg>
);

/** Primer plano: la capa de adelante es la sólida, y la de atrás sólo su contorno. */
export const LayerForeground = ({ tam = 28, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d={ATRAS_VISIBLE} />
    <rect
      {...FRENTE}
      fill="currentColor"
    />
  </Svg>
);

/** Segmentación: la capa de adelante rayada, como la máscara que se pinta sobre la imagen. */
export const LayerSegmentation = ({ tam = 28, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d={ATRAS_VISIBLE} />
    <rect {...FRENTE} />
    <path d="M5.5 9L9 5.5M8 11.5L11.5 8" />
  </Svg>
);

// ---------------------------------------------------------------------------
// Orientación: la letra del plano sobre el arco con flecha
// ---------------------------------------------------------------------------

/** El arco con flecha que gira el corte: una elipse baja con la punta a la derecha. */
function ArcoGiro() {
  return (
    <>
      <path d="M4.5 17A7.5 4 0 0 0 19.5 17" />
      <path d="M17.3 18.7L19.5 16.5L21.7 18.7" />
    </>
  );
}

/** Interruptor general: el volumen (un cubo) sobre el arco con flecha, sin plano elegido. */
export const OrientationSwitch = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M12 3L17 5.9V11.1L12 14L7 11.1V5.9Z" />
    <path d="M7 5.9L12 8.8L17 5.9M12 8.8V14" />
    <ArcoGiro />
  </Svg>
);

/** Axial: la A. */
export const OrientationSwitchA = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M7.8 13L12 3L16.2 13M9.4 9.7H14.6" />
    <ArcoGiro />
  </Svg>
);

/** Sagital: la S. */
export const OrientationSwitchS = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M15.5 5.2C15 3.9 13.7 3 12 3C10.2 3 8.6 3.9 8.6 5.6C8.6 7.3 10 7.8 12 8.1C14 8.4 15.4 8.9 15.4 10.9C15.4 12.4 13.9 13 12 13C10.2 13 8.9 12.4 8.4 11" />
    <ArcoGiro />
  </Svg>
);

/** Coronal: la C. */
export const OrientationSwitchC = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M15.9 4.9A5 5 0 1 0 15.9 11.1" />
    <ArcoGiro />
  </Svg>
);

/** Reformateado: la R. */
export const OrientationSwitchR = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M9 13V3H12.5A3.2 3.2 0 0 1 12.5 9.4H9M12.7 9.4L15.7 13" />
    <ArcoGiro />
  </Svg>
);
