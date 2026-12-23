/**
 * El motor que cambia los íconos del visor por nombre: lo que toth-iconos hace
 * sobre el registro `Icons` de ui-next.
 *
 *   node --test toth/iconos.test.mjs
 *
 * Sin navegador ni React: el registro es un objeto de mentira y los
 * «componentes» son funciones sueltas.
 *
 * Al final, la tabla de decisiones (`mapa.js`) contra el registro real: se lee
 * `Icons.tsx` como texto y cada ícono tiene que estar decidido.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Sólo en esta prueba: el código de la extensión importa los íconos por nombre.
// Se resuelve desde la extensión y no desde la raíz: ui-next fija lucide-react
// en 0.379.0 y la raíz se queda con esa copia; la extensión trae la suya.
const requireDeLaExtension = createRequire(
  new URL('../extensions/toth-iconos/package.json', import.meta.url)
);
const L = requireDeLaExtension('lucide-react');
const VERSION_LUCIDE = requireDeLaExtension('lucide-react/package.json').version;
const LUCIDE_DECLARADA = JSON.parse(
  fs.readFileSync(new URL('../extensions/toth-iconos/package.json', import.meta.url), 'utf8')
).dependencies['lucide-react'];

import {
  agregarIconos,
  aliasPascal,
  aplicarIconos,
} from '../extensions/toth-iconos/src/aplicar.js';
import { MAPA, IRREGULARES } from '../extensions/toth-iconos/src/mapa.js';

test('aliasPascal convierte kebab-case en PascalCase', () => {
  assert.equal(aliasPascal('tool-angle'), 'ToolAngle');
  assert.equal(aliasPascal('chevron-down'), 'ChevronDown');
  assert.equal(aliasPascal('close'), 'Close');
});

test('aplicarIconos reemplaza la clave kebab y su alias Pascal', () => {
  const viejo = () => 'viejo';
  const nuevo = () => 'nuevo';
  const Icons = { close: viejo, Close: viejo };

  const escritas = aplicarIconos(Icons, { close: nuevo });

  assert.equal(Icons.close, nuevo);
  assert.equal(Icons.Close, nuevo);
  assert.deepEqual(escritas, ['close', 'Close']);
});

test('aplicarIconos no crea claves que el registro no tiene', () => {
  const viejo = () => 'viejo';
  const nuevo = () => 'nuevo';
  const Icons = { close: viejo };

  const escritas = aplicarIconos(Icons, { close: nuevo });

  assert.equal(Icons.close, nuevo);
  assert.equal('Close' in Icons, false);
  assert.deepEqual(escritas, ['close']);
});

test('aplicarIconos usa el alias irregular', () => {
  const viejo = () => 'viejo';
  const nuevo = () => 'nuevo';
  const Icons = { 'tool-referenceLines': viejo, ToolReferenceLines: viejo };

  const escritas = aplicarIconos(
    Icons,
    { 'tool-referenceLines': nuevo },
    { 'tool-referenceLines': 'ToolReferenceLines' }
  );

  assert.equal(Icons['tool-referenceLines'], nuevo);
  assert.equal(Icons.ToolReferenceLines, nuevo);
  assert.deepEqual(escritas, ['tool-referenceLines', 'ToolReferenceLines']);
});

test('lo que no está en reemplazos queda intacto', () => {
  const viejo = () => 'viejo';
  const otro = () => 'otro';
  const nuevo = () => 'nuevo';
  const Icons = { close: viejo, Close: viejo, 'tool-angle': otro, ToolAngle: otro };

  aplicarIconos(Icons, { close: nuevo });

  assert.equal(Icons['tool-angle'], otro);
  assert.equal(Icons.ToolAngle, otro);
});

test('aplicarIconos escribe una sola vez un nombre que es su propio alias', () => {
  const viejo = () => 'viejo';
  const nuevo = () => 'nuevo';
  const Icons = { Undo: viejo };

  const escritas = aplicarIconos(Icons, { Undo: nuevo });

  assert.equal(Icons.Undo, nuevo);
  assert.deepEqual(escritas, ['Undo']);
});

test('aplicarIconos no llama a console.warn', () => {
  const original = console.warn;
  let llamadas = 0;
  console.warn = () => {
    llamadas += 1;
  };

  try {
    const viejo = () => 'viejo';
    aplicarIconos({ close: viejo, Close: viejo }, { close: () => 'nuevo' });
  } finally {
    console.warn = original;
  }

  assert.equal(llamadas, 0);
});

// ---------------------------------------------------------------------------
// Los íconos nuevos: nombres que OHIF no trae y que otra extensión pide.
// ---------------------------------------------------------------------------

test('agregarIconos crea la clave que el registro no tiene', () => {
  const nuevo = () => 'nuevo';
  const Icons = { close: () => 'viejo' };

  const escritas = agregarIconos(Icons, { 'tool-angle-ia': nuevo });

  assert.equal(Icons['tool-angle-ia'], nuevo);
  assert.deepEqual(escritas, ['tool-angle-ia']);
});

test('agregarIconos pisa la clave que otra extensión dejó puesta, sin avisar', () => {
  // toth-ia, si se registra antes, deja el nombre apuntando al ángulo de siempre.
  const provisorio = () => 'provisorio';
  const nuevo = () => 'nuevo';
  const Icons = { 'tool-angle-ia': provisorio };

  const original = console.warn;
  let avisos = 0;
  console.warn = () => {
    avisos += 1;
  };
  try {
    agregarIconos(Icons, { 'tool-angle-ia': nuevo });
  } finally {
    console.warn = original;
  }

  assert.equal(Icons['tool-angle-ia'], nuevo);
  assert.equal(avisos, 0);
});

test('agregarIconos no toca las demás claves ni crea el alias Pascal', () => {
  const otro = () => 'otro';
  const Icons = { 'tool-angle': otro, ToolAngle: otro };

  agregarIconos(Icons, { 'tool-angle-ia': () => 'nuevo' });

  assert.equal(Icons['tool-angle'], otro);
  assert.equal(Icons.ToolAngle, otro);
  assert.equal('ToolAngleIa' in Icons, false);
});

test('el nombre del ícono de «Medir IA» es el mismo en toth-ia y en toth-iconos', () => {
  // Una extensión lo pide y la otra lo dibuja: si cambia en una sola, el botón
  // quedaría con «Missing Icon». Se leen como texto: son TS y no se importan acá.
  const NOMBRE = "'tool-angle-ia'";
  const leer = ruta => fs.readFileSync(new URL(ruta, import.meta.url), 'utf8');

  assert.ok(
    leer('../extensions/toth-ia/src/iconoMedirIA.ts').includes(`ICONO_MEDIR_IA = ${NOMBRE}`),
    'toth-ia no declara ICONO_MEDIR_IA con ese nombre'
  );
  assert.ok(
    leer('../extensions/toth-iconos/src/nuevos.ts').includes(NOMBRE),
    'toth-iconos no dibuja ese nombre en NUEVOS'
  );
  assert.ok(
    leer('../extensions/toth-ia/src/index.tsx').includes('icon: ICONO_MEDIR_IA'),
    'el botón «Medir IA» no usa ICONO_MEDIR_IA'
  );
});

// ---------------------------------------------------------------------------
// La tabla de decisiones (`mapa.js`) y su cobertura del registro de OHIF.
//
// El registro es el objeto `Icons` de ui-next. Se lee como texto: importarlo
// arrastraría React, TSX y los PNG de los preajustes.
// ---------------------------------------------------------------------------

const RUTA_REGISTRO = fileURLToPath(
  new URL('../platform/ui-next/src/components/Icons/Icons.tsx', import.meta.url)
);

// Dos claves del objeto `Icons` son métodos, no íconos.
const NO_SON_ICONOS = new Set(['addIcon', 'ByName']);

/**
 * Las claves de `export const Icons = { … }`, tal como las escribe Icons.tsx:
 *   'CT-AAA': …        (entre comillas)
 *   close: …           (kebab o camel sin comillas)
 *   Close,             (atajo Pascal)
 *   FillAndOutline: …  (Pascal con valor)
 * Sólo cuentan las líneas con exactamente dos espacios de sangría: las de más
 * adentro son el cuerpo de cada ícono.
 *
 * @returns {string[]}
 */
function clavesDelRegistro() {
  const fuente = fs.readFileSync(RUTA_REGISTRO, 'utf8');
  const inicio = fuente.indexOf('export const Icons = {');
  assert.notEqual(inicio, -1, 'no encuentro `export const Icons = {` en Icons.tsx');
  const fin = fuente.indexOf('\n};', inicio);
  assert.notEqual(fin, -1, 'no encuentro el cierre del objeto `Icons` en Icons.tsx');

  const claves = new Set();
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
  return [...claves];
}

const aliasDe = nombre => IRREGULARES[nombre] ?? aliasPascal(nombre);
const entradas = Object.entries(MAPA);
const esConserva = entrada => 'conserva' in entrada;

test('el lector de claves del registro ve las cuatro formas de clave', () => {
  const claves = clavesDelRegistro();

  assert.ok(
    claves.length > 300,
    `sólo leí ${claves.length} claves: ¿cambió el formato de Icons.tsx?`
  );
  assert.ok(claves.includes('CT-AAA'), 'clave entre comillas');
  assert.ok(claves.includes('close'), 'clave kebab sin comillas');
  assert.ok(claves.includes('tool-referenceLines'), 'clave kebab con una mayúscula adentro');
  assert.ok(claves.includes('Close'), 'atajo Pascal');
  assert.ok(claves.includes('FillAndOutline'), 'Pascal con valor');
  assert.ok(claves.includes('ChevronRight'), 'Pascal con función de varias líneas');
  assert.equal(claves.includes('addIcon'), false, 'addIcon es un método, no un ícono');
  assert.equal(claves.includes('ByName'), false, 'ByName es un método, no un ícono');
});

test('cada clave del registro de OHIF está en la tabla, en un alias o en conservados', () => {
  // Una entrada `conserva` es una entrada de la tabla como cualquier otra: la
  // cubre por su nombre. El alias es la otra clave (la Pascal) que
  // `aplicarIconos` pisa junto con la kebab.
  const cubiertas = new Set(entradas.flatMap(([nombre]) => [nombre, aliasDe(nombre)]));
  const faltan = clavesDelRegistro().filter(clave => !cubiertas.has(clave));

  assert.deepEqual(
    faltan,
    [],
    `${faltan.length} claves del registro sin decidir. Agregalas a MAPA (o a IRREGULARES si ` +
      `su alias Pascal no sale de aliasPascal):\n  ${faltan.join('\n  ')}`
  );
});

test('cada nombre de la tabla es una clave del registro o el alias de una', () => {
  // Atrapa los errores de tipeo: un nombre que no existe no reemplaza nada.
  const claves = new Set(clavesDelRegistro());
  const sueltos = entradas
    .map(([nombre]) => nombre)
    .filter(nombre => !claves.has(nombre) && !claves.has(aliasDe(nombre)));

  assert.deepEqual(sueltos, [], `nombres de MAPA que no tocan ninguna clave: ${sueltos}`);
});

test('ninguna clave del registro la pisan dos entradas con decisiones distintas', () => {
  // `aplicarIconos` escribe la clave kebab y su alias: si dos entradas llegan a
  // la misma clave, la última que se aplique gana y el resultado depende del orden.
  const claves = new Set(clavesDelRegistro());
  const decisiones = new Map();

  entradas
    .filter(([, entrada]) => !esConserva(entrada))
    .forEach(([nombre, entrada]) => {
      const { piloto, pendiente, ...decision } = entrada;
      new Set([nombre, aliasDe(nombre)]).forEach(clave => {
        if (!claves.has(clave)) {
          return;
        }
        const previas = decisiones.get(clave) ?? [];
        previas.push([nombre, JSON.stringify(decision)]);
        decisiones.set(clave, previas);
      });
    });

  const choques = [...decisiones]
    .filter(([, previas]) => new Set(previas.map(([, decision]) => decision)).size > 1)
    .map(([clave, previas]) => `${clave}: ${previas.map(([nombre]) => nombre).join(' / ')}`);

  assert.deepEqual(choques, [], `claves con dos decisiones distintas:\n  ${choques.join('\n  ')}`);
});

test('cada irregular apunta a una clave real del registro y a un nombre de la tabla', () => {
  const claves = new Set(clavesDelRegistro());
  const sinTabla = Object.keys(IRREGULARES).filter(nombre => !(nombre in MAPA));
  const sinClave = Object.values(IRREGULARES).filter(alias => !claves.has(alias));

  assert.deepEqual(sinTabla, [], `IRREGULARES de nombres que no están en MAPA: ${sinTabla}`);
  assert.deepEqual(sinClave, [], `IRREGULARES hacia claves que no existen: ${sinClave}`);
});

test('la extensión usa la versión de lucide-react que declara', () => {
  assert.equal(VERSION_LUCIDE, LUCIDE_DECLARADA);
});

test(`cada entrada lucide existe en lucide-react ${VERSION_LUCIDE}`, () => {
  const faltan = entradas
    .filter(([, entrada]) => entrada.lucide !== undefined)
    .filter(([, entrada]) => L[entrada.lucide] === undefined)
    .map(([nombre, entrada]) => `${nombre} → ${entrada.lucide}`);

  assert.deepEqual(faltan, [], `íconos de Lucide que no existen: ${faltan}`);
});

test('tam es un entero positivo en toda entrada que reemplaza', () => {
  const malas = entradas
    .filter(([, entrada]) => !esConserva(entrada))
    .filter(([, entrada]) => !Number.isInteger(entrada.tam) || entrada.tam <= 0)
    .map(([nombre, entrada]) => `${nombre}: ${entrada.tam}`);

  assert.deepEqual(malas, [], `entradas con un tam inválido: ${malas}`);
});

test('alto es un entero positivo cuando está', () => {
  const malas = entradas
    .filter(([, entrada]) => 'alto' in entrada)
    .filter(([, entrada]) => !Number.isInteger(entrada.alto) || entrada.alto <= 0)
    .map(([nombre, entrada]) => `${nombre}: ${entrada.alto}`);

  assert.deepEqual(malas, [], `entradas con un alto inválido: ${malas}`);
});

test('caja sólo va en las entradas lucide y son cuatro números positivos dentro de la cuadrícula de 24', () => {
  const malas = entradas
    .filter(([, entrada]) => 'caja' in entrada)
    .filter(([, entrada]) => {
      const { caja } = entrada;
      if (!('lucide' in entrada) || !Array.isArray(caja) || caja.length !== 4) {
        return true;
      }
      const [x, y, ancho, alto] = caja;
      return !caja.every(n => Number.isFinite(n) && n > 0) || x + ancho > 24 || y + alto > 24;
    })
    .map(([nombre, entrada]) => `${nombre}: ${JSON.stringify(entrada.caja)}`);

  assert.deepEqual(malas, [], `entradas con una caja inválida: ${malas}`);
});

test('todo ícono de Lucide en un espacio no cuadrado que lo dibuja a menos de 0.6 lleva caja', () => {
  // La cuadrícula de 24 entera, ajustada al lado menor del espacio, deja el glifo (con su 25 % de
  // margen) en una fracción del original, que llenaba su espacio: la caja recorta el viewBox a la
  // tinta del glifo.
  const sinCaja = entradas
    .filter(
      ([, entrada]) => 'lucide' in entrada && 'alto' in entrada && entrada.alto !== entrada.tam
    )
    .filter(([, entrada]) => Math.min(entrada.tam, entrada.alto) / 24 < 0.6 && !('caja' in entrada))
    .map(([nombre, entrada]) => `${nombre} (${entrada.tam}×${entrada.alto})`);

  assert.deepEqual(sinCaja, [], `entradas pequeñas y no cuadradas sin caja: ${sinCaja}`);
});

test('las entradas conserva no llevan alto', () => {
  const conAlto = entradas
    .filter(([, entrada]) => esConserva(entrada) && 'alto' in entrada)
    .map(([nombre]) => nombre);

  assert.deepEqual(conAlto, [], `entradas conserva con alto: ${conAlto}`);
});

test('las entradas conserva traen su motivo', () => {
  const sinMotivo = entradas
    .filter(([, entrada]) => esConserva(entrada))
    .filter(([, entrada]) => typeof entrada.conserva !== 'string' || entrada.conserva.trim() === '')
    .map(([nombre]) => nombre);

  assert.deepEqual(sinMotivo, [], `entradas conserva sin motivo: ${sinMotivo}`);
});

test('cada entrada tiene una de las cuatro formas y sólo las claves de esa forma', () => {
  const ESTADOS = ['success', 'info', 'warning', 'error'];
  const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
  const problemas = [];

  entradas.forEach(([nombre, entrada]) => {
    const claves = Object.keys(entrada);
    const permitidas = esConserva(entrada)
      ? ['conserva']
      : ['lucide', 'custom', 'estado', 'tam', 'alto', 'caja', 'piloto', 'pendiente'];
    const sobran = claves.filter(clave => !permitidas.includes(clave));
    if (sobran.length) {
      problemas.push(`${nombre}: claves de más (${sobran})`);
    }
    if (esConserva(entrada)) {
      return;
    }

    if ('estado' in entrada && !ESTADOS.includes(entrada.estado)) {
      problemas.push(`${nombre}: estado inválido (${entrada.estado})`);
    }
    const tieneLucide = 'lucide' in entrada;
    const tieneCustom = 'custom' in entrada;
    if (tieneLucide === tieneCustom) {
      problemas.push(`${nombre}: lleva lucide o custom, uno solo`);
    }
    if ('custom' in entrada && !PASCAL.test(entrada.custom)) {
      problemas.push(`${nombre}: custom debe ser un nombre PascalCase (${entrada.custom})`);
    }
    if ('piloto' in entrada && entrada.piloto !== true) {
      problemas.push(`${nombre}: piloto sólo vale true`);
    }
    if ('pendiente' in entrada && (entrada.pendiente !== true || !('custom' in entrada))) {
      problemas.push(`${nombre}: pendiente sólo va en un custom y vale true`);
    }
  });

  assert.deepEqual(problemas, [], problemas.join('\n'));
});

test('el piloto reúne las 46 entradas del plan y sus hermanas', () => {
  // La lista de la Tarea 4. `more`, `side-panel-close-*` y las pestañas son
  // claves Pascal del registro (`More`, `SidePanelCloseLeft`…): la tabla las
  // lleva con su nombre kebab.
  const PILOTO = [
    // barra de herramientas
    'tool-length',
    'tool-angle',
    'tool-zoom',
    'tool-move',
    'tool-3d-rotate',
    'tool-window-level',
    'tool-capture',
    'tool-layout',
    'tool-crosshair',
    'tool-reset',
    'tool-more-menu',
    'tool-magnify',
    'tool-rotate-right',
    'tool-flip-horizontal',
    'tool-invert',
    'tool-cine',
    'tool-stack-scroll',
    'tool-annotate',
    'tool-probe',
    'tool-rectangle',
    'tool-ellipse',
    'tool-circle',
    'tool-bidirectional',
    'icon-tool-cobb-angle',
    'tool-calibration',
    'icon-tool-freehand-roi',
    'icon-tool-spline-roi',
    'icon-tool-livewire',
    // encabezado y marcos de los paneles
    'settings',
    'info',
    'link',
    'power-off',
    'prev-arrow',
    'next-arrow',
    'chevron-down',
    'close',
    'more',
    'side-panel-close-left',
    'side-panel-close-right',
    // pestañas de los paneles
    'tab-studies',
    'tab-segmentation',
    'tab-linear',
    'tab-roi-threshold',
    'tab-patient-info',
    'tab-4d',
    'tab-contours',
  ];
  // Las hermanas: otros nombres del registro que dibujan el mismo original que
  // una del plan (`icon-link` y `link` valen los dos `Link`). Van en el piloto
  // con ella para que el mismo ícono no se vea nuevo con un nombre y viejo con
  // el otro. La frontera es el mismo dibujo, no el mismo Lucide: `info` /
  // `info-link` / `launch-info`, `tool-zoom` / `search` o `settings` /
  // `controls` terminan en el mismo Lucide pero son originales distintos, y
  // quedan afuera a propósito.
  //
  // Tres excepciones con otro original, por analogía con una del plan:
  // `tool-layout-default` es el mismo botón de diseño que `tool-layout` en
  // otros modos; `arrow-right` es la misma flecha a la derecha que
  // `next-arrow` (la usa `ProgressDropdown`); `arrow-down` no lo usa nadie
  // y entra sólo por la analogía con `chevron-down`.
  const HERMANAS = [
    'tool-cobb-angle',
    'tool-freehand-roi',
    'tool-spline-roi',
    'tool-magnetic-roi',
    'tool-measure-ellipse',
    'tool-point',
    'icon-tool-probe',
    'icon-tool-loupe',
    'tool-layout-default',
    'icon-settings',
    'icon-link',
    'arrow-left-bold',
    'arrow-right-bold',
    'arrow-right',
    'arrow-down',
  ];
  const piloto = entradas.filter(([, entrada]) => entrada.piloto).map(([nombre]) => nombre);

  assert.equal(PILOTO.length, 46);
  assert.equal(HERMANAS.length, 15);
  assert.deepEqual([...piloto].sort(), [...PILOTO, ...HERMANAS].sort());
});

// ---------------------------------------------------------------------------
// Las hermanas: nombres distintos del registro que dibujan el mismo original.
// ---------------------------------------------------------------------------

/**
 * Lo que dibuja cada clave del registro: el componente de `Sources/` al que
 * llega su valor, como `'<archivo>#<export>'` (`'Tools#ToolMeasureEllipse'`,
 * `'Link#default'`). Sigue los alias (`'tool-ellipse': (props) =>
 * ToolMeasureEllipse(props)`, `'prev-arrow': (props) =>
 * Icons.ArrowLeftBold(props)`, `ArrowLeft: ChevronClosed`). Un valor que gira
 * a otro (`ArrowRightBold` es `ArrowLeftBold` con `rotate-180`) dibuja otra
 * cosa: queda como `'<original> girado <clase>'`. Los PNG de los preajustes
 * quedan como `'png:<import>'` y la clave que vale una cadena, como
 * `'cadena:<clave>'`. Una forma de valor que el lector no conoce queda como
 * `'desconocido:<clave>'`: un grupo de uno, que nunca se cruza con otro.
 *
 * @returns {Map<string, string>}
 */
function origenesDelRegistro() {
  const fuente = fs.readFileSync(RUTA_REGISTRO, 'utf8');

  // identificador importado → '<archivo>#<export>'
  const importes = new Map();
  for (const m of fuente.matchAll(/import\s+(\w+)\s+from\s+'\.\/Sources\/([^']+)'/g)) {
    importes.set(m[1], `${m[2]}#default`);
  }
  for (const m of fuente.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/Sources\/([^']+)'/g)) {
    m[1]
      .split(',')
      .map(nombre => nombre.trim())
      .filter(Boolean)
      .forEach(nombre => {
        const [original, local = original] = nombre.split(/\s+as\s+/);
        importes.set(local, `${m[2]}#${original}`);
      });
  }

  // clave → su texto, desde la línea de la clave hasta la siguiente
  const inicio = fuente.indexOf('export const Icons = {');
  const fin = fuente.indexOf('\n};', inicio);
  const cuerpos = new Map();
  let actual = null;
  fuente
    .slice(inicio, fin)
    .split('\n')
    .slice(1)
    .forEach(linea => {
      const m = linea.match(/^ {2}(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_$-]+))\s*[,:]/);
      if (m) {
        actual = m[1] ?? m[2] ?? m[3];
        cuerpos.set(actual, linea.slice(m[0].length - 1));
      } else if (actual) {
        cuerpos.set(actual, `${cuerpos.get(actual)}\n${linea}`);
      }
    });

  const deImporte = (identificador, clave) => {
    assert.ok(importes.has(identificador), `${clave}: no sé de dónde sale ${identificador}`);
    return importes.get(identificador);
  };

  const origenes = new Map();
  const resolver = (clave, camino = []) => {
    if (origenes.has(clave)) {
      return origenes.get(clave);
    }
    assert.ok(!camino.includes(clave), `alias circular: ${[...camino, clave].join(' → ')}`);
    const cuerpo = cuerpos.get(clave);
    assert.ok(cuerpo !== undefined, `${clave}: no está en el registro`);
    const valor = cuerpo.slice(1).trim();
    let m;
    let origen;

    if (cuerpo.startsWith(',')) {
      origen = deImporte(clave, clave);
    } else if ((m = valor.match(/<ImageWrapper\s+src=\{(\w+)\}/))) {
      origen = `png:${m[1]}`;
    } else if (/^['"]/.test(valor)) {
      origen = `cadena:${clave}`;
    } else if ((m = valor.match(/(-?rotate-\d+)/))) {
      origen = `${deImporte(valor.match(/<(\w+)/)[1], clave)} girado ${m[1]}`;
    } else if ((m = valor.match(/Icons\.(\w+)\(/))) {
      origen = resolver(m[1], [...camino, clave]);
    } else if ((m = valor.match(/=>\s*(\w+)\(/))) {
      origen = deImporte(m[1], clave);
    } else if ((m = valor.match(/^(\w+)\s*,?$/))) {
      origen = deImporte(m[1], clave);
    } else {
      // Una forma nueva (una fusión con OHIF) no rompe las pruebas: queda sola en
      // su grupo. La prueba de abajo exige que hoy no haya ninguna.
      origen = `desconocido:${clave}`;
    }

    origenes.set(clave, origen);
    return origen;
  };

  [...cuerpos.keys()].filter(clave => !NO_SON_ICONOS.has(clave)).forEach(clave => resolver(clave));
  return origenes;
}

test('el lector de originales sigue alias, atajos y giros', () => {
  const origenes = origenesDelRegistro();

  assert.equal(origenes.get('Close'), 'Close#default', 'atajo');
  assert.equal(origenes.get('close'), 'Close#default', 'función que llama al import');
  assert.equal(origenes.get('tool-ellipse'), 'Tools#ToolMeasureEllipse', 'import con nombre');
  assert.equal(origenes.get('ArrowLeft'), 'ChevronClosed#default', 'clave: identificador');
  assert.equal(origenes.get('prev-arrow'), 'ArrowLeftBold#default', 'Icons.Clave(props)');
  assert.equal(origenes.get('ArrowRightBold'), 'ArrowLeftBold#default girado rotate-180', 'giro');
  assert.equal(origenes.get('ArrowDown'), 'ChevronOpen#default girado -rotate-90', 'giro negativo');
  assert.equal(origenes.get('arrow-down'), origenes.get('ArrowDown'));
  assert.equal(origenes.get('next-arrow'), origenes.get('ArrowRightBold'));
  assert.equal(origenes.get('CT-AAA'), 'png:CTAAA', 'PNG de un preajuste');
  assert.equal(origenes.get('chevron-menu'), 'cadena:chevron-menu', 'una cadena');
  assert.equal(origenes.has('addIcon'), false, 'addIcon es un método, no un ícono');
});

test('el lector de originales entiende todas las claves del registro de hoy', () => {
  // El aviso fuerte: si una fusión con OHIF trae una forma nueva, acá se ve.
  const desconocidas = [...origenesDelRegistro().values()].filter(origen =>
    origen.startsWith('desconocido:')
  );

  assert.deepEqual(desconocidas, [], `claves que el lector no entiende: ${desconocidas}`);
});

test('las entradas que comparten original comparten decisión y piloto', () => {
  // Dos nombres que dibujan el mismo original tienen que verse igual: el
  // mismo reemplazo y, en el piloto, los dos o ninguno. El tamaño sí puede
  // cambiar (cada nombre trae el suyo en el original).
  const origenes = origenesDelRegistro();
  const grupos = new Map();

  entradas.forEach(([nombre, entrada]) => {
    new Set([nombre, aliasDe(nombre)]).forEach(clave => {
      if (!origenes.has(clave)) {
        return;
      }
      const origen = origenes.get(clave);
      grupos.set(origen, (grupos.get(origen) ?? new Map()).set(nombre, entrada));
    });
  });

  const firma = entrada =>
    [
      entrada.piloto ? 'piloto' : 'fuera del piloto',
      'conserva' in entrada ? 'conserva' : '',
      entrada.lucide ?? '',
      entrada.custom ?? '',
      entrada.estado ?? '',
    ]
      .filter(Boolean)
      .join(' ');

  const compartidos = [...grupos].filter(([, miembros]) => miembros.size > 1);
  const problemas = compartidos
    .filter(([, miembros]) => new Set([...miembros.values()].map(firma)).size > 1)
    .map(
      ([origen, miembros]) =>
        `${origen}: ${[...miembros].map(([nombre, e]) => `${nombre} (${firma(e)})`).join(', ')}`
    );

  assert.ok(compartidos.length > 30, `sólo ${compartidos.length} originales compartidos`);
  assert.deepEqual(
    problemas,
    [],
    `originales con decisiones distintas:\n  ${problemas.join('\n  ')}`
  );
});

test('no queda ningún custom pendiente de dibujar', () => {
  // El contador de lo que falta dibujar es un 0 obligatorio, sin tolerancia: toda entrada
  // que reemplaza tiene su dibujo.
  const pendientes = entradas.filter(([, entrada]) => entrada.pendiente).map(([nombre]) => nombre);

  assert.equal(
    pendientes.length,
    0,
    `${pendientes.length} entradas custom pendientes de dibujar: ${pendientes}`
  );
});

// ---------------------------------------------------------------------------
// El juego de íconos: el estilo y la forma de importar Lucide.
//
// `lucide.tsx` importa cada ícono por nombre (nunca `import *`: arrastraría los
// ~1.500 al paquete) y los junta en `LUCIDE`. Se lee como texto, como el
// registro de arriba, porque es TSX.
// ---------------------------------------------------------------------------

const RAIZ_SRC = fileURLToPath(new URL('../extensions/toth-iconos/src/', import.meta.url));
const RUTA_LUCIDE = path.join(RAIZ_SRC, 'lucide.tsx');
const RUTA_TEMA = fileURLToPath(
  new URL('../platform/app/public/cuidate/theme.css', import.meta.url)
);

/** Los fuentes de la extensión (JS/TS), sin los archivos de prueba. */
function fuentesDeLaExtension(dir = RAIZ_SRC) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entrada => {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      return fuentesDeLaExtension(ruta);
    }
    const esFuente = /\.(?:js|jsx|mjs|ts|tsx)$/.test(entrada.name);
    return esFuente && !/\.test\./.test(entrada.name) ? [ruta] : [];
  });
}

/** Quita los comentarios: lo que dicen no es código y no debe contar. */
const sinComentarios = texto =>
  texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** Los nombres que `lucide.tsx` importa de `lucide-react`. */
function nombresImportadosDeLucide() {
  const codigo = sinComentarios(fs.readFileSync(RUTA_LUCIDE, 'utf8'));
  const importe = codigo.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
  assert.ok(importe, "no encuentro `import { … } from 'lucide-react'` en lucide.tsx");
  return importe[1]
    .split(',')
    .map(nombre => nombre.trim())
    .filter(Boolean);
}

/** Las claves que `lucide.tsx` pone en el objeto `LUCIDE`. */
function clavesDelObjetoLucide() {
  const codigo = sinComentarios(fs.readFileSync(RUTA_LUCIDE, 'utf8'));
  const objeto = codigo.match(/export const LUCIDE\b[^=]*=\s*\{([^}]*)\}/);
  assert.ok(objeto, 'no encuentro `export const LUCIDE = { … }` en lucide.tsx');
  return objeto[1]
    .split(',')
    .map(clave => clave.trim())
    .filter(Boolean);
}

const nombresLucideDeLaTabla = () => [
  ...new Set(entradas.map(([, entrada]) => entrada.lucide).filter(Boolean)),
];

test('ningún fuente usa import * ni carga dinámica de lucide-react', () => {
  const problemas = [];
  let importes = 0;

  fuentesDeLaExtension().forEach(ruta => {
    const codigo = sinComentarios(fs.readFileSync(ruta, 'utf8'));
    const archivo = path.relative(RAIZ_SRC, ruta);

    for (const m of codigo.matchAll(/['"]lucide-react[^'"]*['"]/g)) {
      // La sentencia que precede a la cadena, desde el `;` anterior.
      const antes = codigo.slice(0, m.index);
      const sentencia = antes.slice(antes.lastIndexOf(';') + 1).trim();
      const nombres = /^import\s+(?:type\s+)?\{([^}]*)\}\s*from$/.exec(sentencia);

      if (m[0].slice(1, -1) !== 'lucide-react' || !nombres) {
        problemas.push(`${archivo}: ${sentencia.replace(/\s+/g, ' ')} ${m[0]}`);
        continue;
      }
      importes += 1;
      if (nombres[1].split(',').some(nombre => nombre.trim() === 'icons')) {
        problemas.push(`${archivo}: \`icons\` trae todos los íconos de Lucide`);
      }
    }
  });

  assert.deepEqual(
    problemas,
    [],
    `lucide-react sólo se importa por nombre:\n  ${problemas.join('\n  ')}`
  );
  assert.ok(importes >= 1, 'ningún fuente importa de lucide-react: ¿existe lucide.tsx?');
});

test('todo nombre lucide de la tabla está en LUCIDE', () => {
  const importados = new Set(nombresImportadosDeLucide());
  const claves = new Set(clavesDelObjetoLucide());
  const sinImportar = nombresLucideDeLaTabla().filter(nombre => !importados.has(nombre));
  const sinClave = nombresLucideDeLaTabla().filter(nombre => !claves.has(nombre));

  assert.deepEqual(
    sinImportar,
    [],
    `nombres de la tabla que lucide.tsx no importa: ${sinImportar}`
  );
  assert.deepEqual(sinClave, [], `nombres de la tabla que LUCIDE no tiene: ${sinClave}`);
});

test('LUCIDE no trae íconos que la tabla no usa y lo que importa es lo que lista', () => {
  const deLaTabla = new Set(nombresLucideDeLaTabla());
  const importados = nombresImportadosDeLucide();
  const claves = clavesDelObjetoLucide();
  const deMas = importados.filter(nombre => !deLaTabla.has(nombre));

  assert.deepEqual(deMas, [], `íconos importados que ningún nombre de la tabla usa: ${deMas}`);
  assert.deepEqual([...claves].sort(), [...importados].sort(), 'import y objeto LUCIDE difieren');
  assert.equal(new Set(importados).size, importados.length, 'hay nombres importados dos veces');
});

test('el color de estado son las cuatro variables del tema y el trazo es 2', async () => {
  const { TRAZO, trazoPorTam, COLOR_ESTADO } = await import(
    '../extensions/toth-iconos/src/estilo.js'
  );

  assert.equal(TRAZO, 2);
  assert.equal(trazoPorTam(24), TRAZO);
  assert.equal(trazoPorTam(28), TRAZO);
  assert.deepEqual(COLOR_ESTADO, {
    success: 'var(--success-text)',
    info: 'var(--info-text)',
    warning: 'var(--warning-text)',
    error: 'var(--error-text)',
  });

  // Que el tema las declare: un color de estado sin variable no se vería.
  const tema = fs.readFileSync(RUTA_TEMA, 'utf8');
  Object.values(COLOR_ESTADO).forEach(valor => {
    const variable = valor.slice('var('.length, -1);
    assert.ok(tema.includes(`${variable}:`), `theme.css no declara ${variable}`);
  });
});
