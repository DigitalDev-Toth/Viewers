/**
 * El juego de íconos dibujado a texto con `renderToStaticMarkup`: lo que
 * `toth-iconos` pone en el registro `Icons`, visto sin navegador.
 *
 * Entorno `node` y no `jsdom`: acá sólo se arma texto, no se toca el DOM, y la
 * versión de `react-dom/server` que elige jsdom pide un `TextEncoder` que
 * jsdom no tiene.
 *
 * @jest-environment node
 */

import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';

import { aliasPascal, aplicarIconos } from './aplicar.js';
import { COLOR_ESTADO } from './estilo.js';
import { iconoLucide } from './lucide';
import { MAPA, IRREGULARES } from './mapa.js';
import type { Entrada } from './mapa.js';
import { PERSONALIZADOS } from './personalizados';
import { Svg } from './personalizados/base';
import type { IconComponent } from './personalizados/base';
import { ACTIVAR, componenteDe, construirReemplazos, REEMPLAZOS } from './reemplazos';

const mapa = MAPA as Record<string, Entrada>;
const entradas = Object.entries(mapa);
const reemplazan = entradas.filter(
  ([, entrada]) => entrada.conserva === undefined && !entrada.pendiente
);
// Lo que el visor pone en el registro con ACTIVAR = 'todo': Lucide y propios, piloto o no.
const activos = construirReemplazos(mapa, PERSONALIZADOS, 'todo');

const dibujar = (Icono: IconComponent, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(<Icono {...props} />);

/** Un ícono propio de mentira, hecho con `Svg` como los de verdad. */
const Propio: IconComponent = ({ tam = 28, ...props }) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M4 12h16" />
  </Svg>
);

/** Los valores de `stroke`, `fill` y `color` que hay en un marcado. */
const colores = (marcado: string) =>
  [...marcado.matchAll(/\s(?:stroke|fill|color)="([^"]*)"/g)].map(m => m[1]);

// Un color escrito a mano, en cualquiera de sus formas.
const COLOR_LITERAL = [/#[0-9a-fA-F]{3,8}/, /rgb\(/i, /hsl\(/i, /style="color/];

// ---------------------------------------------------------------------------
// El llamador manda: className, width, height y aria-*
// ---------------------------------------------------------------------------

test('un icono de Lucide respeta className, width, height y aria-label del llamador', () => {
  const Regla = iconoLucide('Ruler', 28);

  const marcado = dibujar(Regla, {
    className: 'h-4 w-4',
    width: 16,
    height: 12,
    'aria-label': 'Regla',
  });

  expect(marcado).toContain('h-4 w-4');
  expect(marcado).toContain('width="16"');
  expect(marcado).toContain('height="12"');
  expect(marcado).not.toContain('width="28"');
  expect(marcado).toContain('aria-label="Regla"');
});

test('un icono propio con Svg respeta className, width, height y aria-label del llamador', () => {
  const marcado = dibujar(Propio, {
    className: 'h-4 w-4',
    width: 16,
    height: 12,
    'aria-label': 'Propio',
  });

  expect(marcado).toContain('class="h-4 w-4"');
  expect(marcado).toContain('width="16"');
  expect(marcado).toContain('height="12"');
  expect(marcado).not.toContain('width="28"');
  expect(marcado).toContain('aria-label="Propio"');
});

// ---------------------------------------------------------------------------
// El tamaño: el de la tabla, cuadrado salvo que la entrada traiga `alto`
// ---------------------------------------------------------------------------

test('el tamaño por defecto es el tam de la tabla', () => {
  // `tool-length` es de herramienta: 28 de ancho y de alto.
  expect(mapa['tool-length'].tam).toBe(28);
  const marcado = dibujar(REEMPLAZOS['tool-length']);

  expect(marcado).toContain('width="28"');
  expect(marcado).toContain('height="28"');
});

test('cada reemplazo activo mide lo que dice su entrada: tam de ancho, alto o tam de alto', () => {
  const nombres = Object.keys(activos);
  expect(nombres.length).toBeGreaterThan(0);

  const malos = nombres.filter(nombre => {
    const { tam, alto } = mapa[nombre];
    const marcado = dibujar(activos[nombre]);
    return !marcado.includes(`width="${tam}"`) || !marcado.includes(`height="${alto ?? tam}"`);
  });

  expect(malos).toEqual([]);
});

test('una entrada con alto lo usa y el glifo no se estira', () => {
  // `tool-more-menu` es de 20 × 6: la cuadrícula de 24 queda centrada, no deformada.
  expect(mapa['tool-more-menu']).toMatchObject({ tam: 20, alto: 6 });
  const marcado = dibujar(REEMPLAZOS['tool-more-menu']);

  expect(marcado).toContain('width="20"');
  expect(marcado).toContain('height="6"');
  expect(marcado).not.toContain('preserveAspectRatio');
});

test('Svg sin alto es cuadrado y con alto toma el alto', () => {
  expect(renderToStaticMarkup(<Svg tam={28} />)).toMatch(/width="28" height="28"/);
  expect(
    renderToStaticMarkup(
      <Svg
        tam={28}
        alto={18}
      />
    )
  ).toMatch(/width="28" height="18"/);
});

test('iconoLucide con alto toma el alto y sin alto es cuadrado', () => {
  const ancho = iconoLucide('Ellipsis', 20, undefined, 6);
  const cuadrado = iconoLucide('Ellipsis', 20);

  expect(dibujar(ancho)).toMatch(/width="20" height="6"/);
  expect(dibujar(cuadrado)).toMatch(/width="20" height="20"/);
});

// ---------------------------------------------------------------------------
// La caja: el viewBox recortado a la tinta en los espacios pequeños y no cuadrados
// ---------------------------------------------------------------------------

// La tinta de cada glifo de Lucide (centro del trazo más 1 de medio grosor), medida una vez
// rasterizando el glifo a 20 px por unidad de la cuadrícula de 24. Es la caja que la tabla debe traer.
const CAJAS: Record<string, [number, number, number, number]> = {
  'tool-more-menu': [3, 10, 18, 4], // Ellipsis
  'navigation-panel-reveal': [2, 4, 20, 16], // ArrowLeftFromLine
  ChevronDown: [5, 8, 14, 8],
  'chevron-left': [8, 5, 8, 14],
  'chevron-right': [8, 5, 8, 14],
  'content-prev': [8, 5, 8, 14],
  'content-next': [8, 5, 8, 14],
  sorting: [6, 3, 12, 18], // ChevronsUpDown
  'sorting-ascending': [5, 8, 14, 8], // ChevronUp
  'sorting-descending': [5, 8, 14, 8], // ChevronDown
  'sorting-new': [2, 3, 20, 18], // ArrowUpDown
  'sorting-new-ascending': [5, 8, 14, 8],
  'sorting-new-descending': [5, 8, 14, 8],
  'eye-visible': [1, 4, 22, 16], // Eye
};

test('la tabla trae la caja de cada glifo de Lucide pequeño en un espacio no cuadrado', () => {
  const conCaja = Object.fromEntries(
    entradas.filter(([, entrada]) => entrada.caja !== undefined).map(([n, e]) => [n, e.caja])
  );

  expect(conCaja).toEqual(CAJAS);
});

test('una entrada con caja dibuja ese viewBox, conserva el tamaño de la tabla y llena el espacio', () => {
  const conCaja = entradas.filter(([, entrada]) => entrada.caja !== undefined);
  expect(conCaja.length).toBeGreaterThan(0);

  const problemas = conCaja.flatMap(([nombre, entrada]) => {
    const [x, y, ancho, alto] = entrada.caja as [number, number, number, number];
    const marcado = dibujar(componenteDe(entrada, PERSONALIZADOS));
    const malos: string[] = [];
    if (!marcado.includes(`viewBox="${x} ${y} ${ancho} ${alto}"`)) {
      malos.push(`${nombre}: no dibuja el viewBox de su caja`);
    }
    if (
      !marcado.includes(`width="${entrada.tam}"`) ||
      !marcado.includes(`height="${entrada.alto ?? entrada.tam}"`)
    ) {
      malos.push(`${nombre}: la caja cambió el tamaño del espacio`);
    }
    // El glifo se ajusta al lado que más lo limita: con la caja no baja de la mitad del espacio.
    const escala = Math.min(
      (entrada.tam as number) / ancho,
      (entrada.alto ?? (entrada.tam as number)) / alto
    );
    if (escala < 0.5) {
      malos.push(`${nombre}: se dibuja a ${escala.toFixed(2)} del tamaño de la caja`);
    }
    return malos;
  });

  expect(problemas).toEqual([]);
});

test('la caja no cambia el viewBox de lo que no la trae y el llamador manda sobre ella', () => {
  expect(dibujar(iconoLucide('Ellipsis', 20, undefined, 6))).toContain('viewBox="0 0 24 24"');

  const Recortado = iconoLucide('ChevronLeft', 7, undefined, 12, [8, 5, 8, 14]);
  expect(dibujar(Recortado)).toContain('viewBox="8 5 8 14"');
  expect(dibujar(Recortado)).toMatch(/width="7" height="12"/);
  expect(dibujar(Recortado, { viewBox: '0 0 24 24' })).toContain('viewBox="0 0 24 24"');
  expect(dibujar(Recortado, { viewBox: '0 0 24 24' })).not.toContain('viewBox="8 5 8 14"');
});

// ---------------------------------------------------------------------------
// Estilo: cuadrícula de 24, trazo redondeado y de 2, sólo currentColor o la variable del tema
// ---------------------------------------------------------------------------

test('Svg dibuja en la cuadrícula de 24, sin relleno, con trazo redondeado y de grosor TRAZO', () => {
  const marcado = renderToStaticMarkup(<Svg tam={24} />);

  expect(marcado).toContain('viewBox="0 0 24 24"');
  expect(marcado).toContain('fill="none"');
  expect(marcado).toContain('stroke="currentColor"');
  expect(marcado).toContain('stroke-width="2"');
  expect(marcado).toContain('stroke-linecap="round"');
  expect(marcado).toContain('stroke-linejoin="round"');
});

test('Svg no deja pasar tam, alto ni estado al DOM', () => {
  const marcado = renderToStaticMarkup(
    <Svg
      tam={24}
      alto={12}
      estado="info"
    />
  );

  expect(marcado).not.toMatch(/\s(?:tam|alto|estado)=/);
});

test('el color de cada estado es su variable del tema y Svg la usa como trazo', () => {
  expect(COLOR_ESTADO).toEqual({
    success: 'var(--success-text)',
    info: 'var(--info-text)',
    warning: 'var(--warning-text)',
    error: 'var(--error-text)',
  });

  (['success', 'info', 'warning', 'error'] as const).forEach(estado => {
    const marcado = renderToStaticMarkup(
      <Svg
        tam={24}
        estado={estado}
      />
    );
    expect(marcado).toContain(`stroke="var(--${estado}-text)"`);
  });
});

test('los iconos normales usan sólo currentColor', () => {
  const normales = reemplazan.filter(([, entrada]) => entrada.estado === undefined);
  expect(normales.length).toBeGreaterThan(0);

  const problemas = normales.flatMap(([nombre, entrada]) => {
    const marcado = dibujar(componenteDe(entrada, PERSONALIZADOS));
    const raros = colores(marcado).filter(valor => valor !== 'currentColor' && valor !== 'none');
    const literal = COLOR_LITERAL.some(patron => patron.test(marcado));
    return raros.length || literal || !marcado.includes('stroke="currentColor"')
      ? [`${nombre}: ${raros}`]
      : [];
  });

  expect(problemas).toEqual([]);
});

test('los iconos de estado usan sólo var(--…-text)', () => {
  const deEstado = reemplazan.filter(([, entrada]) => entrada.estado !== undefined);
  expect(deEstado.length).toBeGreaterThan(0);

  const problemas = deEstado.flatMap(([nombre, entrada]) => {
    const marcado = dibujar(componenteDe(entrada, PERSONALIZADOS));
    const propio = `var(--${entrada.estado}-text)`;
    const raros = colores(marcado).filter(valor => valor !== propio && valor !== 'none');
    const literal = COLOR_LITERAL.some(patron => patron.test(marcado));
    return raros.length || literal || !marcado.includes(`stroke="${propio}"`)
      ? [`${nombre}: ${raros}`]
      : [];
  });

  expect(problemas).toEqual([]);
});

// ---------------------------------------------------------------------------
// La tabla entera se dibuja
// ---------------------------------------------------------------------------

test('todas las entradas no pendientes se renderizan sin lanzar', () => {
  // Atrapa un nombre de Lucide que no existe o un custom sin dibujo: sin esto
  // el visor se caería al dibujar el primer ícono con el componente roto.
  expect(reemplazan.length).toBeGreaterThan(0);

  const problemas = reemplazan.flatMap(([nombre, entrada]) => {
    try {
      const marcado = dibujar(componenteDe(entrada, PERSONALIZADOS));
      return marcado.startsWith('<svg') ? [] : [`${nombre}: no es un <svg>`];
    } catch (error) {
      return [`${nombre}: ${(error as Error).message}`];
    }
  });

  expect(problemas).toEqual([]);
});

test('las pruebas de color y de dibujo recorren todos los reemplazos activos', () => {
  // `reemplazan` es la lista de las pruebas de arriba: tiene que ser justo lo que ACTIVAR = 'todo'
  // pone en el registro, ni una entrada de más ni de menos.
  expect(Object.keys(activos).sort()).toEqual(reemplazan.map(([nombre]) => nombre).sort());
});

test('el visor activa todo lo que tiene dibujo: ACTIVAR es todo', () => {
  expect(ACTIVAR).toBe('todo');
  expect(Object.keys(REEMPLAZOS).sort()).toEqual(Object.keys(activos).sort());
});

test('no queda compuerta de piloto: REEMPLAZOS cubre toda entrada de la tabla que no es conserva', () => {
  // A diferencia de `reemplazan`, esta lista no descuenta las pendientes: una entrada que se
  // saltara por pendiente o por no ser del piloto dejaría de coincidir.
  const aReemplazar = entradas
    .filter(([, entrada]) => entrada.conserva === undefined)
    .map(([nombre]) => nombre);
  const conservadas = entradas.filter(([, entrada]) => entrada.conserva !== undefined);
  const fueraDelPiloto = entradas.filter(
    ([, entrada]) => entrada.conserva === undefined && !entrada.piloto
  );

  expect(Object.keys(REEMPLAZOS).sort()).toEqual(aReemplazar.sort());
  expect(Object.keys(REEMPLAZOS).length + conservadas.length).toBe(entradas.length);
  // Hay entradas fuera del piloto y todas tienen su componente: nada se salta por no ser piloto.
  expect(fueraDelPiloto.length).toBeGreaterThan(0);
  fueraDelPiloto.forEach(([nombre]) => expect(typeof REEMPLAZOS[nombre]).toBe('function'));
});

// ---------------------------------------------------------------------------
// Relleno sólo donde es el significado, y los pares de estado
// ---------------------------------------------------------------------------

// Los únicos dibujos propios que pueden traer una forma sólida: ahí el relleno es el significado
// (fijado, marcado, rastreado, activo, modo de dibujo, resultado de una operación).
const CON_RELLENO = new Set([
  'PinFill',
  'CheckBoxChecked',
  'StatusTracked',
  'ToolCrosshairChecked',
  'DisplayFillOnly',
  'DisplayFillAndOutline',
  // Tarea 6: lo sólido es el resultado de combinar, el medio disco encendido y el punto caliente.
  'ActionsCombineMerge',
  'ActionsCombineSubtract',
  'ActionsCombineIntersect',
  'ToolWindowRegion',
  'ToolPETSegment',
  // El nivel de ventana es un disco con una mitad sólida; invertir, un cuadrado con una mitad sólida.
  'ToolWindowLevel',
  'ToolInvert',
  // Tarea 7: el panel 3D de un diseño va teñido (como en el original, que lo rellenaba con el color
  // de acento), y de una pila de capas la que se destaca es la sólida.
  'LayoutAdvanced3DFourUp',
  'LayoutAdvanced3DMain',
  'LayoutAdvanced3DOnly',
  'LayoutAdvanced3DPrimary',
  'LayerBackground',
  'LayerForeground',
]);

test('una forma sólida (fill="currentColor") sólo está en los dibujos donde el relleno es el significado', () => {
  // Lucide marca con un punto de radio .5 (`fill="currentColor"`) el ojo de `Tag` y las gotas de
  // `Palette`: con el trazo de 2 es un punto redondo, no una forma rellena. Se descuenta.
  const sinPuntos = (marcado: string) =>
    marcado.replace(/<circle[^>]*\sr="\.5"[^>]*><\/circle>/g, '');
  const conRelleno = Object.entries(activos)
    .filter(([nombre]) => sinPuntos(dibujar(activos[nombre])).includes('fill="currentColor"'))
    .map(([nombre]) => nombre);

  // Los dibujos con relleno están en uso (con todos sus nombres)...
  const usados = new Set(conRelleno.map(nombre => mapa[nombre].custom));
  expect([...usados].sort()).toEqual([...CON_RELLENO].sort());
  // ...y ningún otro: ni un Lucide ni otro dibujo propio.
  expect(conRelleno.filter(nombre => !CON_RELLENO.has(mapa[nombre].custom as string))).toEqual([]);
});

test('los pares de estado dibujan distinto', () => {
  const pares: string[][] = [
    ['pin', 'pin-fill'],
    ['checkbox-checked', 'checkbox-unchecked'],
    ['tool-crosshair', 'tool-crosshair-checked'],
    ['status-tracked', 'status-untracked'],
    ['display-fill-only', 'display-outline-only', 'display-fill-and-outline'],
  ];

  pares.forEach(grupo => {
    const marcados = grupo.map(nombre => {
      expect(activos[nombre]).toBeDefined();
      return [nombre, dibujar(activos[nombre])] as const;
    });
    marcados.forEach(([nombre, marcado], i) =>
      marcados.slice(i + 1).forEach(([otro, marcadoOtro]) => {
        expect(`${nombre} = ${otro}: ${marcado === marcadoOtro}`).toBe(
          `${nombre} = ${otro}: false`
        );
      })
    );
  });
});

test('los alias de un estado dibujan igual que su nombre principal', () => {
  const alias: [string, string][] = [
    ['checkbox-active', 'checkbox-checked'],
    ['checkbox-default', 'checkbox-unchecked'],
    ['fill-only', 'display-fill-only'],
    ['outline-only', 'display-outline-only'],
    ['fill-and-outline', 'display-fill-and-outline'],
  ];

  alias.forEach(([otro, principal]) => {
    expect(activos[otro]).toBeDefined();
    expect(dibujar(activos[otro])).toBe(dibujar(activos[principal]));
  });
});

test('la advertencia de los avisos sale con var(--warning-text)', () => {
  // Sonner (`Sonner.tsx`) dibuja `<Icons.StatusWarning />` sin className: lee la clave PASCAL
  // `StatusWarning`, que sale de la entrada `status-warning` (el registro no tiene esa clave
  // kebab). La clave kebab `status-alert-warning` es otro nombre del mismo original y sale de
  // la entrada del mismo nombre. El color no se puede poner desde fuera: tiene que venir del
  // ícono. Se prueba pasando por el motor real, sobre un registro de mentira con esas dos claves.
  const viejo = () => null;
  const Icons: Record<string, unknown> = { StatusWarning: viejo, 'status-alert-warning': viejo };

  aplicarIconos(Icons, REEMPLAZOS, IRREGULARES);

  ['StatusWarning', 'status-alert-warning'].forEach(clave => {
    expect(Icons[clave]).not.toBe(viejo);
    const marcado = dibujar(Icons[clave] as IconComponent);

    expect(marcado).toContain('stroke="var(--warning-text)"');
    expect(marcado).not.toContain('currentColor');
    expect(COLOR_LITERAL.filter(patron => patron.test(marcado))).toEqual([]);
    expect(marcado).not.toMatch(/FFD22A/i);
  });
});

test('no queda ninguna entrada pendiente', () => {
  // Con la Tarea 7 (diseños, capas y orientación) todo custom de la tabla tiene su dibujo: ni una
  // herramienta, ni una acción, ni un diseño. Reemplaza al de la Tarea 6, que dejaba pasar esos tres.
  const pendientes = entradas.filter(([, entrada]) => entrada.pendiente).map(([nombre]) => nombre);

  expect(pendientes).toEqual([]);
});

// ---------------------------------------------------------------------------
// El piloto: todo dibujado y sin dibujos repetidos
// ---------------------------------------------------------------------------

test('no queda ninguna entrada piloto pendiente', () => {
  const pendientes = entradas
    .filter(([, entrada]) => entrada.piloto && entrada.pendiente)
    .map(([nombre]) => nombre);

  expect(pendientes).toEqual([]);
});

test('los dibujos propios del piloto son todos distintos entre sí', () => {
  // Atrapa el copiar y pegar: dos componentes propios con el mismo trazo.
  const propios = [
    ...new Set(
      entradas
        .filter(([, entrada]) => entrada.piloto && entrada.custom !== undefined)
        .map(([, entrada]) => entrada.custom as string)
    ),
  ];
  expect(propios.length).toBeGreaterThan(0);
  expect(propios.filter(nombre => !PERSONALIZADOS[nombre])).toEqual([]);

  const marcados = propios.map(nombre => [nombre, dibujar(PERSONALIZADOS[nombre])] as const);
  const repetidos = marcados.flatMap(([nombre, marcado], i) =>
    marcados
      .slice(i + 1)
      .filter(([, otro]) => otro === marcado)
      .map(([otro]) => `${nombre} = ${otro}`)
  );

  expect(repetidos).toEqual([]);
});

// ---------------------------------------------------------------------------
// Tarea 6: segmentación, acciones y herramientas restantes
// ---------------------------------------------------------------------------

// Los 17 dibujos propios de la Tarea 6 (24 nombres de la tabla), por el nombre que lleva `custom` en la tabla.
const DE_LA_TAREA_6 = [
  'ToolUltrasoundBidirectional',
  'ToolFreehand',
  'ToolFreehandPolygon',
  'ToolReferenceLines',
  'ToolStackImageSync',
  'ToolWindowRegion',
  'ToolFusionColor',
  'ToolCreateThreshold',
  'ToolPETSegment',
  'ToolInterpolation',
  'ToolBidirectionalSegment',
  'ToolSculptor',
  'ToolLabelmapEditWithContour',
  'ActionsCombineMerge',
  'ActionsCombineSubtract',
  'ActionsCombineIntersect',
  'ActionsBidirectional',
];

/** Sólo el dibujo: sin el `<svg …>` de afuera, para que dos formas iguales no pasen por distintas. */
const interior = (marcado: string) => marcado.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');

test('los dibujos nuevos son todos distintos entre sí y de los del piloto', () => {
  // Cada nombre de la Tarea 6 existe, y todos los nombres de la tabla que lo usan están dibujados.
  expect(DE_LA_TAREA_6.filter(nombre => !PERSONALIZADOS[nombre])).toEqual([]);
  const sinQuitar = entradas
    .filter(([, entrada]) => DE_LA_TAREA_6.includes(entrada.custom as string) && entrada.pendiente)
    .map(([nombre]) => nombre);
  expect(sinQuitar).toEqual([]);

  const nuevos = DE_LA_TAREA_6.map(nombre => [nombre, interior(dibujar(PERSONALIZADOS[nombre]))]);
  const viejos = Object.keys(PERSONALIZADOS)
    .filter(nombre => !DE_LA_TAREA_6.includes(nombre))
    .map(nombre => [nombre, interior(dibujar(PERSONALIZADOS[nombre]))]);

  const repetidos = nuevos.flatMap(([nombre, dibujo], i) => [
    ...nuevos
      .slice(i + 1)
      .filter(([, otro]) => otro === dibujo)
      .map(([otro]) => `${nombre} = ${otro}`),
    ...viejos.filter(([, otro]) => otro === dibujo).map(([otro]) => `${nombre} = ${otro}`),
  ]);

  expect(repetidos).toEqual([]);
});

test('ningún dibujo propio escribe color ni trazo propios: los pone Svg', () => {
  // Los 60 componentes de PERSONALIZADOS, de la Tarea 4 en adelante: un `stroke-width` suelto o un
  // color a mano en uno solo basta para que no combine con el resto del juego.
  const nombres = Object.keys(PERSONALIZADOS);
  expect(nombres.length).toBe(60);

  const problemas = nombres.flatMap(nombre => {
    const dibujo = interior(dibujar(PERSONALIZADOS[nombre]));
    const malos: string[] = [];
    if (COLOR_LITERAL.some(patron => patron.test(dibujo))) {
      malos.push(`${nombre}: color escrito a mano`);
    }
    // El grosor sale de `Svg`, nunca de un trazo suelto.
    if (/stroke-width=|stroke-linecap=|stroke-linejoin=/.test(dibujo)) {
      malos.push(`${nombre}: pone su propio trazo`);
    }
    if (/\sstroke="(?!none)/.test(dibujo)) {
      malos.push(`${nombre}: pone su propio color de trazo`);
    }
    return malos;
  });

  expect(problemas).toEqual([]);
});

test('la familia de combinar se dibuja distinta', () => {
  // Los tres diagramas de ayuda (A y B, 49 px) se conservan tal cual: no son íconos de botón.
  ['helper-combine-merge', 'helper-combine-subtract', 'helper-combine-intersect'].forEach(nombre =>
    expect(mapa[nombre].conserva).toBeDefined()
  );

  // Lo que sí se ve junto: el botón que abre el panel (el Combine de Lucide) y los tres de adentro.
  const familia = [
    'actions-combine',
    'actions-combine-merge',
    'actions-combine-subtract',
    'actions-combine-intersect',
  ].map(nombre => {
    expect(activos[nombre]).toBeDefined();
    return [nombre, interior(dibujar(activos[nombre]))] as const;
  });

  const repetidos = familia.flatMap(([nombre, dibujo], i) =>
    familia
      .slice(i + 1)
      .filter(([, otro]) => otro === dibujo)
      .map(([otro]) => `${nombre} = ${otro}`)
  );

  expect(repetidos).toEqual([]);
});

// ---------------------------------------------------------------------------
// Tarea 7: diseños de la cuadrícula, capas y orientación
// ---------------------------------------------------------------------------

const DISENOS = [
  'layout-common-1x1',
  'layout-common-1x2',
  'layout-common-2x2',
  'layout-common-2x3',
  'layout-advanced-3d-four-up',
  'layout-advanced-3d-main',
  'layout-advanced-3d-only',
  'layout-advanced-3d-primary',
  'layout-advanced-axial-primary',
  'layout-advanced-mpr',
];
const CAPAS = ['layer-background', 'layer-foreground', 'layer-segmentation'];
const ORIENTACIONES = [
  'orientation-switch',
  'orientation-switch-a',
  'orientation-switch-s',
  'orientation-switch-c',
  'orientation-switch-r',
];
// Los 18 dibujos de la Tarea 7, por el nombre que lleva `custom` en la tabla.
const DE_LA_TAREA_7 = [...DISENOS, ...CAPAS, ...ORIENTACIONES].map(
  nombre => mapa[nombre].custom as string
);

/** Que ninguna pareja de `nombres` dibuje el mismo interior (sin el `<svg>` de afuera). */
const repetidosEntre = (nombres: string[]) => {
  const dibujos = nombres.map(nombre => {
    expect(activos[nombre]).toBeDefined();
    return [nombre, interior(dibujar(activos[nombre]))] as const;
  });
  return dibujos.flatMap(([nombre, dibujo], i) =>
    dibujos
      .slice(i + 1)
      .filter(([, otro]) => otro === dibujo)
      .map(([otro]) => `${nombre} = ${otro}`)
  );
};

/** El valor numérico de un atributo dentro de las etiquetas de un elemento SVG. */
const numero = (atributos: string, clave: string) =>
  Number(atributos.match(new RegExp(`\\s${clave}="([^"]+)"`))?.[1]);

/** El marco de un diseño: su único `<rect>`, en las unidades del espacio del ícono. */
const marcoDe = (marcado: string) => {
  const atributos = marcado.match(/<rect\b([^>]*)>/)?.[1] ?? '';
  return {
    x: numero(atributos, 'x'),
    y: numero(atributos, 'y'),
    ancho: numero(atributos, 'width'),
    alto: numero(atributos, 'height'),
  };
};

/**
 * Los divisores de un diseño (sus `<line>`) como fracciones del marco, de izquierda a derecha y
 * de arriba abajo: `x1,y1,x2,y2` entre 0 y 1, para compararlos con la disposición que pide el nombre.
 */
const divisoresDe = (marcado: string) => {
  const { x, y, ancho, alto } = marcoDe(marcado);
  const fraccion = (valor: number, origen: number, largo: number) =>
    Math.round(((valor - origen) / largo) * 100) / 100;
  return [...marcado.matchAll(/<line\b([^>]*)>/g)]
    .map(([, a]) => {
      const p = [numero(a, 'x1'), numero(a, 'y1'), numero(a, 'x2'), numero(a, 'y2')];
      const extremos = [
        [fraccion(p[0], x, ancho), fraccion(p[1], y, alto)],
        [fraccion(p[2], x, ancho), fraccion(p[3], y, alto)],
      ].sort((a1, b1) => a1[0] - b1[0] || a1[1] - b1[1]);
      return extremos.flat().join(',');
    })
    .sort();
};

/** Los divisores que esperan `filas` × `columnas` paneles iguales: líneas de lado a lado. */
const divisoresDeCuadricula = (filas: number, columnas: number) =>
  [
    ...Array.from({ length: columnas - 1 }, (_, i) => [
      (i + 1) / columnas,
      0,
      (i + 1) / columnas,
      1,
    ]),
    ...Array.from({ length: filas - 1 }, (_, i) => [0, (i + 1) / filas, 1, (i + 1) / filas]),
  ]
    .map(linea => linea.map(valor => Math.round(valor * 100) / 100).join(','))
    .sort();

/**
 * La caja (x0, y0, x1, y1), como fracción del marco, de cada forma sólida del diseño: el panel 3D,
 * el que se pinta teñido. Sus caminos sólo usan M, H, V, A y Z, con coordenadas absolutas.
 */
const panelesSolidosDe = (marcado: string) => {
  const { x, y, ancho, alto } = marcoDe(marcado);
  return (marcado.match(/<path\b[^>]*>/g) ?? [])
    .filter(etiqueta => /\sfill="currentColor"/.test(etiqueta))
    .map(etiqueta => {
      const xs: number[] = [];
      const ys: number[] = [];
      let px = 0;
      let py = 0;
      for (const [, orden, args] of (etiqueta.match(/\sd="([^"]*)"/)?.[1] ?? '').matchAll(
        /([MHVAZ])([^MHVAZ]*)/g
      )) {
        const n = args
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        if (orden === 'M') [px, py] = n;
        if (orden === 'H') px = n[0];
        if (orden === 'V') py = n[0];
        if (orden === 'A') [px, py] = n.slice(5);
        if (orden !== 'Z') {
          xs.push(px);
          ys.push(py);
        }
      }
      return [
        (Math.min(...xs) - x) / ancho,
        (Math.min(...ys) - y) / alto,
        (Math.max(...xs) - x) / ancho,
        (Math.max(...ys) - y) / alto,
      ].map(valor => Math.round(valor * 100) / 100);
    });
};

// La disposición de cada diseño avanzado, como la tienen los protocolos de colgado
// (extensions/cornerstone/src/hps): los divisores como [x1, y1, x2, y2] en fracciones del marco, y
// la caja [x0, y0, x1, y1] del panel 3D, si lo hay.
const AVANZADOS: Record<string, { divisores: number[][]; panel3D?: number[] }> = {
  // 3 columnas iguales
  'layout-advanced-mpr': {
    divisores: [
      [1 / 3, 0, 1 / 3, 1],
      [2 / 3, 0, 2 / 3, 1],
    ],
  },
  // axial a 2/3 de ancho y dos paneles apilados a la derecha
  'layout-advanced-axial-primary': {
    divisores: [
      [2 / 3, 0, 2 / 3, 1],
      [2 / 3, 1 / 2, 1, 1 / 2],
    ],
  },
  // 2 × 2 con el 3D arriba a la derecha
  'layout-advanced-3d-four-up': {
    divisores: [
      [1 / 2, 0, 1 / 2, 1],
      [0, 1 / 2, 1, 1 / 2],
    ],
    panel3D: [1 / 2, 0, 1, 1 / 2],
  },
  // el 3D ocupa la mitad de arriba, de lado a lado; abajo, tres paneles
  'layout-advanced-3d-main': {
    divisores: [
      [0, 1 / 2, 1, 1 / 2],
      [1 / 3, 1 / 2, 1 / 3, 1],
      [2 / 3, 1 / 2, 2 / 3, 1],
    ],
    panel3D: [0, 0, 1, 1 / 2],
  },
  // un solo panel, 3D
  'layout-advanced-3d-only': { divisores: [], panel3D: [0, 0, 1, 1] },
  // el 3D a 2/3 de ancho y tres paneles apilados a la derecha
  'layout-advanced-3d-primary': {
    divisores: [
      [2 / 3, 0, 2 / 3, 1],
      [2 / 3, 1 / 3, 1, 1 / 3],
      [2 / 3, 2 / 3, 1, 2 / 3],
    ],
    panel3D: [0, 0, 2 / 3, 1],
  },
};

const redondeadas = (lineas: number[][]) =>
  lineas.map(l => l.map(valor => Math.round(valor * 100) / 100).join(',')).sort();

describe('los diseños dibujan su disposición', () => {
  test('los diez diseños se dibujan y ninguno es igual a otro', () => {
    DISENOS.forEach(nombre => expect(activos[nombre]).toBeDefined());

    expect(repetidosEntre(DISENOS)).toEqual([]);
  });

  test('se dibujan en la proporción de su espacio (28×18 y 29×18), no en la cuadrícula de 24', () => {
    // Una cuadrícula de 24 en un espacio de 18 de alto ocuparía 18 de los 28 de ancho.
    DISENOS.forEach(nombre => {
      const { tam, alto } = mapa[nombre];
      expect(`${nombre}: ${dibujar(activos[nombre]).match(/viewBox="[^"]*"/)?.[0]}`).toBe(
        `${nombre}: viewBox="0 0 ${tam} ${alto}"`
      );
    });
  });

  test('layout-common-RxC dibuja R filas por C columnas de paneles iguales', () => {
    const comunes = DISENOS.filter(nombre => nombre.startsWith('layout-common-'));
    expect(comunes.length).toBe(4);

    comunes.forEach(nombre => {
      const [, filas, columnas] = nombre.match(/(\d+)x(\d+)$/)?.map(Number) as number[];
      const marcado = dibujar(activos[nombre]);

      // Un marco y los divisores de lado a lado que parten R × C paneles, y ninguna forma más.
      expect((marcado.match(/<rect\b/g) ?? []).length).toBe(1);
      expect(`${nombre}: ${divisoresDe(marcado)}`).toBe(
        `${nombre}: ${divisoresDeCuadricula(filas, columnas)}`
      );
      expect(`${nombre}: ${marcado.includes('<path')}`).toBe(`${nombre}: false`);
    });
  });

  test('cada diseño avanzado dibuja los paneles de su protocolo y marca el 3D', () => {
    const avanzados = DISENOS.filter(nombre => nombre.startsWith('layout-advanced-'));
    expect(avanzados.sort()).toEqual(Object.keys(AVANZADOS).sort());

    avanzados.forEach(nombre => {
      const esperado = AVANZADOS[nombre];
      const marcado = dibujar(activos[nombre]);

      expect((marcado.match(/<rect\b/g) ?? []).length).toBe(1);
      expect(`${nombre}: ${divisoresDe(marcado)}`).toBe(
        `${nombre}: ${redondeadas(esperado.divisores)}`
      );
      // Los paneles 3D, y sólo ésos, van teñidos: una forma sólida en el lugar del panel.
      expect(`${nombre}: ${JSON.stringify(panelesSolidosDe(marcado))}`).toBe(
        `${nombre}: ${JSON.stringify(
          esperado.panel3D ? [esperado.panel3D.map(v => Math.round(v * 100) / 100)] : []
        )}`
      );
    });
  });
});

test('las tres capas se dibujan distintas', () => {
  expect(repetidosEntre(CAPAS)).toEqual([]);
});

test('los cinco interruptores de orientación se dibujan distintos', () => {
  expect(repetidosEntre(ORIENTACIONES)).toEqual([]);
});

test('los dibujos de diseños, capas y orientación son todos distintos entre sí y del resto', () => {
  // Cada nombre de la Tarea 7 existe, y todos los nombres de la tabla que lo usan están dibujados.
  expect(DE_LA_TAREA_7.filter(nombre => !PERSONALIZADOS[nombre])).toEqual([]);

  const nuevos = DE_LA_TAREA_7.map(nombre => [nombre, interior(dibujar(PERSONALIZADOS[nombre]))]);
  const viejos = Object.keys(PERSONALIZADOS)
    .filter(nombre => !DE_LA_TAREA_7.includes(nombre))
    .map(nombre => [nombre, interior(dibujar(PERSONALIZADOS[nombre]))]);

  const repetidos = nuevos.flatMap(([nombre, dibujo], i) => [
    ...nuevos
      .slice(i + 1)
      .filter(([, otro]) => otro === dibujo)
      .map(([otro]) => `${nombre} = ${otro}`),
    ...viejos.filter(([, otro]) => otro === dibujo).map(([otro]) => `${nombre} = ${otro}`),
  ]);

  expect(repetidos).toEqual([]);
});

test('un nombre de Lucide que no está en LUCIDE lanza, no devuelve un componente roto', () => {
  expect(() => iconoLucide('NoExisteEnLucide', 24)).toThrow(/NoExisteEnLucide/);
});

// ---------------------------------------------------------------------------
// De la tabla a los reemplazos
// ---------------------------------------------------------------------------

describe('construirReemplazos', () => {
  const tabla: Record<string, Entrada> = {
    'solo-lucide': { lucide: 'Ruler', tam: 24 },
    'piloto-lucide': { lucide: 'Ruler', tam: 24, piloto: true },
    'piloto-pendiente': { custom: 'Pendiente', tam: 24, piloto: true, pendiente: true },
    'piloto-propio': { custom: 'Propio', tam: 28, alto: 18, piloto: true },
    'propio-de-estado': { custom: 'Propio', estado: 'error', tam: 24, piloto: true },
    conservado: { conserva: 'no se toca' },
  };
  const propios = { Propio };

  test('en piloto sólo pasan las entradas piloto que no están pendientes', () => {
    const nombres = Object.keys(construirReemplazos(tabla, propios, 'piloto'));

    expect(nombres).toEqual(['piloto-lucide', 'piloto-propio', 'propio-de-estado']);
  });

  test('en todo pasan todas menos las pendientes y las conservadas', () => {
    const nombres = Object.keys(construirReemplazos(tabla, propios, 'todo'));

    expect(nombres).toEqual(['solo-lucide', 'piloto-lucide', 'piloto-propio', 'propio-de-estado']);
  });

  test('un icono propio recibe de la tabla su tam, su alto y su estado, y el llamador manda', () => {
    const reemplazos = construirReemplazos(tabla, propios, 'todo');

    const cuadro = dibujar(reemplazos['piloto-propio']);
    expect(cuadro).toMatch(/width="28" height="18"/);
    expect(cuadro).toContain('stroke="currentColor"');
    expect(dibujar(reemplazos['propio-de-estado'])).toContain('stroke="var(--error-text)"');
    expect(dibujar(reemplazos['piloto-propio'], { width: 10, height: 10 })).toMatch(
      /width="10" height="10"/
    );
  });

  test('un custom activo sin dibujo en PERSONALIZADOS lanza y dice cuál falta', () => {
    expect(() => construirReemplazos({ x: { custom: 'Falta', tam: 24 } }, {}, 'todo')).toThrow(
      /Falta/
    );
  });

  test('REEMPLAZOS reúne exactamente lo que toca ACTIVAR', () => {
    const esperados = reemplazan
      .filter(([, entrada]) => ACTIVAR === 'todo' || entrada.piloto)
      .map(([nombre]) => nombre);

    expect(Object.keys(REEMPLAZOS).sort()).toEqual(esperados.sort());
  });
});

// ---------------------------------------------------------------------------
// Contra el registro real de OHIF (`Icons.tsx`, leído como texto)
// ---------------------------------------------------------------------------

const RUTA_REGISTRO = path.resolve(
  __dirname,
  '../../../platform/ui-next/src/components/Icons/Icons.tsx'
);

// Dos claves del objeto `Icons` son métodos, no íconos.
const NO_SON_ICONOS = new Set(['addIcon', 'ByName']);

/**
 * Las claves de `export const Icons = { … }`: las líneas con exactamente dos
 * espacios de sangría y una clave seguida de `:` o `,` (`'CT-AAA':`, `close:`,
 * `Close,`). Las de más adentro son el cuerpo de cada ícono. El mismo lector
 * que usa `toth/iconos.test.mjs`.
 */
function clavesDelRegistro(): Set<string> {
  const fuente = fs.readFileSync(RUTA_REGISTRO, 'utf8');
  const inicio = fuente.indexOf('export const Icons = {');
  const fin = fuente.indexOf('\n};', inicio);
  if (inicio === -1 || fin === -1) {
    throw new Error('no encuentro el objeto `Icons` en Icons.tsx');
  }

  const claves = new Set<string>();
  fuente
    .slice(inicio, fin)
    .split('\n')
    .slice(1)
    .forEach(linea => {
      const m = linea.match(/^ {2}(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_$-]+))\s*[,:]/);
      const clave = m && (m[1] ?? m[2] ?? m[3]);
      if (clave && !NO_SON_ICONOS.has(clave)) {
        claves.add(clave);
      }
    });
  return claves;
}

/**
 * Aplica `reemplazos` a un `Icons` de mentira con las claves reales y cuenta lo
 * que pasó: qué entradas no tocaron ninguna clave, qué claves quedaron sin pisar
 * y si se pisó algo de más.
 */
function aplicarAlRegistroReal(reemplazos: Record<string, IconComponent>) {
  const claves = clavesDelRegistro();
  const viejo = () => null;
  const Icons: Record<string, unknown> = Object.fromEntries([...claves].map(c => [c, viejo]));

  aplicarIconos(Icons, reemplazos, IRREGULARES);

  const sinClave: string[] = [];
  const sinPisar: string[] = [];
  const debenCambiar = new Set<string>();
  Object.entries(reemplazos).forEach(([nombre, componente]) => {
    const alias = (IRREGULARES as Record<string, string>)[nombre] ?? aliasPascal(nombre);
    const tocadas = [nombre, alias].filter(clave => claves.has(clave));
    if (tocadas.length === 0) {
      sinClave.push(nombre);
    }
    tocadas.forEach(clave => {
      debenCambiar.add(clave);
      if (Icons[clave] !== componente) {
        sinPisar.push(`${nombre} → ${clave}`);
      }
    });
  });
  const deMas = [...claves].filter(clave => Icons[clave] !== viejo && !debenCambiar.has(clave));

  return { claves, sinClave, sinPisar, deMas };
}

test('el lector de claves del registro ve las claves de las tres formas', () => {
  const claves = clavesDelRegistro();

  expect(claves.size).toBeGreaterThan(300);
  ['close', 'Close', 'tool-referenceLines', 'CT-AAA', 'ChevronRight'].forEach(clave =>
    expect(claves.has(clave)).toBe(true)
  );
  expect(claves.has('addIcon')).toBe(false);
});

test('con las claves reales del registro, toda entrada activa reemplaza su clave kebab y su alias', () => {
  // La clave kebab, cuando el registro la tiene; el alias Pascal, cuando el
  // registro lo tiene. Hay íconos que el registro sólo guarda en Pascal
  // (`More`, `Lock`): su nombre kebab no existe y no tiene por qué existir.
  const { sinClave, sinPisar, deMas } = aplicarAlRegistroReal(REEMPLAZOS);

  expect(sinClave).toEqual([]);
  expect(sinPisar).toEqual([]);
  expect(deMas).toEqual([]);
});

test('con ACTIVAR en todo, toda la tabla activa también reemplaza claves reales y sólo ésas', () => {
  const { sinClave, sinPisar, deMas } = aplicarAlRegistroReal(
    construirReemplazos(mapa, PERSONALIZADOS, 'todo')
  );

  expect(sinClave).toEqual([]);
  expect(sinPisar).toEqual([]);
  expect(deMas).toEqual([]);
});

test('index.tsx le pasa IRREGULARES a aplicarIconos', () => {
  // Sin ellos, los alias Pascal que no salen de `aliasPascal` (`Tool3DRotate`,
  // `ToolCalibrate`…) conservarían el ícono viejo.
  const fuente = fs.readFileSync(path.join(__dirname, 'index.tsx'), 'utf8');

  expect(fuente).toMatch(/aplicarIconos\(\s*Icons,\s*REEMPLAZOS,\s*IRREGULARES\s*\)/);
});
