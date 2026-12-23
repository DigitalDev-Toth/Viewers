/**
 * Los íconos que OHIF no trae y que otra extensión pide por nombre. `aplicarIconos`
 * sólo pisa claves que el registro ya tiene; éstos se agregan con `agregarIconos`.
 *
 * Fuera de `MAPA` (`mapa.js`): esa tabla decide qué hacer con cada ícono de OHIF
 * y las pruebas exigen que cada nombre suyo exista en el registro.
 */

import type { IconComponent } from './personalizados/base';
import { ToolAngleIA } from './personalizados/medirIA';

export const NUEVOS: Record<string, IconComponent> = {
  // «Medir IA» (toth-ia): el ángulo con las letras «AI».
  'tool-angle-ia': ToolAngleIA,
};
