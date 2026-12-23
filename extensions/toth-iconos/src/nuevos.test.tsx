/**
 * Los íconos nuevos (`nuevos.ts`): lo que OHIF no trae y otra extensión pide.
 *
 * Entorno `node`, como `iconos.test.tsx`: sólo se arma texto.
 *
 * @jest-environment node
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { MAPA } from './mapa.js';
import { NUEVOS } from './nuevos';
import { PERSONALIZADOS } from './personalizados';
import { ToolAngleIA } from './personalizados/medirIA';

const dibujar = (props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(<ToolAngleIA {...props} />);

test('NUEVOS trae sólo el ícono de «Medir IA», bajo el nombre que pide toth-ia', () => {
  expect(Object.keys(NUEVOS)).toEqual(['tool-angle-ia']);
  expect(NUEVOS['tool-angle-ia']).toBe(ToolAngleIA);
});

test('un nombre nuevo no es de OHIF: no está en la tabla ni entre los dibujos de la tabla', () => {
  // La tabla (`MAPA`) decide íconos que el registro ya tiene; un nombre nuevo ahí
  // rompería sus pruebas, y en `PERSONALIZADOS` sólo van los dibujos que la tabla usa.
  expect(Object.keys(NUEVOS).filter(nombre => nombre in MAPA)).toEqual([]);
  expect(
    Object.values(NUEVOS).filter(Icono => Object.values(PERSONALIZADOS).includes(Icono))
  ).toEqual([]);
});

test('«Medir IA» se dibuja a 28 en la cuadrícula de 24, con el color del texto', () => {
  const marcado = dibujar();

  expect(marcado).toContain('viewBox="0 0 24 24"');
  expect(marcado).toContain('width="28"');
  expect(marcado).toContain('height="28"');
  expect(marcado).toContain('stroke="currentColor"');
  expect(marcado).toContain('fill="none"');
  expect(marcado).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|style=/i);
});

test('el triángulo lleva el trazo del juego y sólo las letras llevan 1.9', () => {
  const marcado = dibujar();
  const trazos = [...marcado.matchAll(/stroke-width="([\d.]+)"/g)].map(m => m[1]);

  // El `<svg>` (2) y el trazo de las letras (1.9); el triángulo lo hereda.
  expect(trazos).toEqual(['2', '1.9']);
  expect(marcado.match(/<path/g)).toHaveLength(2);
});

test('el llamador manda: tam, className y aria-label', () => {
  const marcado = dibujar({ tam: 20, className: 'ohif', 'aria-label': 'Medir IA' });

  expect(marcado).toContain('width="20"');
  expect(marcado).toContain('height="20"');
  expect(marcado).toContain('class="ohif"');
  expect(marcado).toContain('aria-label="Medir IA"');
});
