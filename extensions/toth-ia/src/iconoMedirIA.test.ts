/**
 * @jest-environment node
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { asegurarIconoMedirIA, ICONO_MEDIR_IA } from './iconoMedirIA';

/**
 * Un registro `Icons` de mentira, con lo mismo que usa el código: `addIcon`
 * (que avisa al pisar, como el de ui-next) y `ByName`, que busca por nombre al
 * dibujar.
 */
function registroDeMentira(claves: Record<string, unknown> = {}) {
  const avisos: string[] = [];
  const Icons: Record<string, any> = {
    ...claves,
    addIcon: (nombre: string, icono: unknown) => {
      if (Icons[nombre]) {
        avisos.push(nombre);
      }
      Icons[nombre] = icono;
    },
    ByName: ({ name, ...props }: { name: string }) => React.createElement(Icons[name], props),
  };
  return { Icons, avisos };
}

const marca = (nombre: string) => () => React.createElement('i', { 'data-icono': nombre });
const dibujar = (Icono: unknown, props = {}) =>
  renderToStaticMarkup(React.createElement(Icono as React.ComponentType, props));

test('sin un ícono propio, «Medir IA» queda con el ángulo de siempre y no con «Missing Icon»', () => {
  const { Icons } = registroDeMentira({ 'tool-angle': marca('angulo') });

  expect(asegurarIconoMedirIA(Icons)).toBe(true);

  expect(dibujar(Icons[ICONO_MEDIR_IA])).toContain('data-icono="angulo"');
});

test('el provisorio sigue al ángulo aunque otra extensión lo cambie después', () => {
  const { Icons } = registroDeMentira({ 'tool-angle': marca('angulo') });
  asegurarIconoMedirIA(Icons);

  Icons['tool-angle'] = marca('angulo-nuevo');

  expect(dibujar(Icons[ICONO_MEDIR_IA])).toContain('data-icono="angulo-nuevo"');
});

test('si otra extensión ya dibujó el ícono, no lo toca ni avisa', () => {
  const propio = marca('ia');
  const { Icons, avisos } = registroDeMentira({
    'tool-angle': marca('angulo'),
    [ICONO_MEDIR_IA]: propio,
  });

  expect(asegurarIconoMedirIA(Icons)).toBe(false);

  expect(Icons[ICONO_MEDIR_IA]).toBe(propio);
  expect(avisos).toEqual([]);
});

test('agregar el provisorio no avisa «Replacing icon»', () => {
  const { Icons, avisos } = registroDeMentira({ 'tool-angle': marca('angulo') });

  asegurarIconoMedirIA(Icons);

  expect(avisos).toEqual([]);
});

test('el nombre es el que dibuja toth-iconos', () => {
  expect(ICONO_MEDIR_IA).toBe('tool-angle-ia');
});
