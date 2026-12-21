# @ohif/extension-toth-iconos

Los íconos del visor, cambiados por un juego moderno sin tocar el núcleo de OHIF.

## Qué hace

Un solo juego de íconos de línea: de Lucide donde hay uno que encaja (94 íconos distintos) y
dibujos propios, en el mismo estilo, donde no lo hay (60 componentes). Casi todos con trazo de 2 en
la cuadrícula de 24 (los diseños usan su propio viewBox), extremos redondeados y `currentColor`:
toman el color del botón en cada estado (normal, activo, deshabilitado, encabezado). Sólo los
íconos de estado toman la variable del tema (`--success-text`, `--info-text`, `--warning-text`,
`--error-text`). Se cambian por nombre en el registro `Icons` de OHIF; ninguna línea del núcleo se
edita.

## Cómo funciona

`Icons`, de `@ohif/ui-next`, es un registro de componentes por nombre. La barra
de herramientas, los paneles y los diálogos lo consultan al dibujar. Esta
extensión, en su `preRegistration` (antes de que nadie dibuje), pisa en ese
registro los íconos que tiene hechos y deja los demás como OHIF los trae.

Cada ícono vive dos veces en el registro: en kebab-case (`tool-angle`) y en
PascalCase (`ToolAngle`). `aplicarIconos` (`src/aplicar.js`) escribe las dos,
y sólo si la clave ya existe: un nombre mal escrito no crea nada. Para los
pocos que no siguen la regla se le pasa el alias a mano (`IRREGULARES`).

No usa `Icons.addIcon`: ese método avisa «Replacing icon» por consola en cada
ícono que pisa, y acá se pisan decenas.

## Cómo se apaga

Sacar `'@ohif/extension-toth-iconos'` de `extensions` en `platform/app/public/config/toth.js` (la
línea que lleva el comentario «Los íconos del visor, cambiados por un juego moderno…», justo debajo
de `toth-ia`). Los íconos vuelven a ser los de OHIF; no hace falta tocar nada más. La entrada de
`platform/app/pluginConfig.json` puede quedarse: sólo hace que la extensión se compile.

Para volver sólo al primer lote, `ACTIVAR` (`src/reemplazos.ts`) admite `'piloto'`: reemplaza
únicamente las entradas marcadas `piloto` en la tabla. Hoy vale `'todo'`.

## La tabla de decisiones

`src/mapa.js` (`MAPA`) tiene una entrada por cada nombre del registro: 284 hoy. Es sólo datos,
con el detalle de cada forma en el comentario de arriba. Cada entrada es una de:

- `{ lucide: 'Ruler', tam: 28 }`: un ícono de Lucide (163 nombres).
- `{ custom: 'ToolBidirectional', tam: 28 }`: un dibujo propio, el componente de ese nombre en
  `src/personalizados/` (78 nombres, 60 dibujos).
- `{ estado: 'warning', lucide: …, tam: 24 }`: lo mismo, pero con el color de una variable del tema.
- `{ conserva: 'motivo' }`: no se toca (43 nombres).

Los campos: `tam` es el ancho por defecto (el que traía el original); `alto`, sólo si no es
cuadrado; `caja` ([x, y, ancho, alto], sólo en `lucide`) recorta el viewBox a la tinta del glifo
para que llene un espacio pequeño y no cuadrado (7×12) en vez de quedar con su 25 % de margen (el
espacio no cambia); `piloto` marca el primer lote (hoy sin efecto, ver `ACTIVAR`); `pendiente` es un
`custom` sin dibujo (las pruebas exigen que no quede ninguno). `IRREGULARES` da el alias PascalCase
de los nombres que `aliasPascal` no adivina (`tool-3d-rotate` → `Tool3DRotate`).

Para cambiar un ícono: editar su entrada. Con otro de Lucide, agregar también el nombre al `import`
y al objeto `LUCIDE` de `src/lucide.tsx` (se importa siempre por nombre, nunca `import *`:
arrastraría los ~1.500). Con uno propio, apuntar `custom` a un componente de `personalizados`.

### Los 43 que se dejan como están (`conserva`)

No son íconos de botón: los 27 PNG de los preajustes de volumen, los logos de OHIF y de GitHub, las
ilustraciones y diagramas (serie vacía, «no encontrado», letras A y B), el rótulo regulatorio, el
aviso `Missing icon` y `Code`, que ya es el de Lucide. Más `loading-spinner` (gira con su propia
clase `animate-spin` y su tamaño `h-5 w-5`: uno estático no giraría) y `chevron-menu` (en el
registro vale la cadena «chevron-down», no un componente). Cada una trae su motivo en la tabla.

## Agregar un dibujo propio

Un ícono propio pone sus trazos dentro de `Svg` (`src/personalizados/base.tsx`):

```tsx
import React from 'react';

import { Svg } from './base';
import type { PropsIcono } from './base';

export const Prueba = ({ tam = 24, ...props }: PropsIcono) => (
  <Svg
    tam={tam}
    {...props}
  >
    <path d="M4 12h16" />
  </Svg>
);
```

- Se dibuja en la cuadrícula de 24, con `currentColor`: el color y el grosor los pone `Svg`. Sin
  `stroke`, `stroke-width` ni colores a mano (una prueba recorre los 60 y lo revisa).
- Nada de relleno salvo donde es el significado (marcado, fijado, resultado de combinar…). Un
  `fill="currentColor"` nuevo exige sumar el componente a `CON_RELLENO` en `src/iconos.test.tsx`.
- Los diseños de la cuadrícula dibujan en su propio `viewBox`, de 28×18 (comunes) y 29×18 (avanzados),
  uno a uno con los píxeles. Ver `personalizados/diseno.tsx`.
- Se registra en `src/personalizados/index.ts` (`PERSONALIZADOS`), en el archivo de su familia, y se
  apunta a él desde la tabla con `custom`. El tamaño y el estado los decide la tabla, no el dibujo.

## Cuando OHIF agrega un ícono

Una versión nueva de OHIF puede traer claves nuevas en `Icons.tsx`. La prueba de Node lee ese
archivo como texto y falla listando cada clave sin decidir. Se agrega la entrada a `MAPA` (y a
`IRREGULARES`, si su alias Pascal no sale de `aliasPascal`); mientras tanto el ícono nuevo se ve
como OHIF lo trae. Jest, por su parte, comprueba que cada entrada activa pise claves reales.

## Pruebas

Dos corredores, sin navegador (el segundo comando corre sólo la prueba de esta extensión):

```
node --test toth/*.test.mjs
node --test toth/iconos.test.mjs
pnpm --filter @ohif/extension-toth-iconos run test:unit:ci
```

El de Node prueba el motor (`aplicar.js`, `estilo.js`), la tabla y su cobertura del registro real.
El de Jest dibuja los íconos con `renderToStaticMarkup` y revisa trazo, color, tamaño, caja y que
ningún dibujo se repita: todo lo que no es `conserva` tiene componente (`ACTIVAR` es `'todo'`).
Formato: `./node_modules/.bin/prettier --check extensions/toth-iconos toth/iconos.test.mjs`.

## Cuándo corre el reemplazo

Corre en `preRegistration`, y alcanza: comprobado en el navegador, el botón de cerrar del
reproductor de cine (`Icons.Close`) sale con el ícono nuevo y no queda ninguno del juego original.
No hace falta llamar a `aplicarIconos` desde el nivel superior del módulo.
