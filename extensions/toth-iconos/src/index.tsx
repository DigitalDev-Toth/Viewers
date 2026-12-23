/**
 * Los íconos del visor, cambiados por un juego moderno sin tocar el núcleo de
 * OHIF.
 *
 * `Icons` (ui-next) es un registro de componentes por nombre; la barra de
 * herramientas, los paneles y los diálogos lo consultan al dibujar. Acá, al
 * registrar la extensión —antes de que nadie dibuje—, se pisan en él los
 * íconos que tenemos hechos (`aplicarIconos`) y lo demás queda como OHIF lo
 * trae.
 *
 * Extensión aparte de las otras toth-* porque es sólo cosmética y se apaga
 * sacándola de la config: los íconos vuelven a ser los de OHIF.
 */

import { Icons } from '@ohif/ui-next';

import { agregarIconos, aplicarIconos } from './aplicar.js';
import { id } from './id.js';
import { IRREGULARES } from './mapa.js';
import { NUEVOS } from './nuevos';
import { REEMPLAZOS } from './reemplazos';

export default {
  id,

  preRegistration() {
    aplicarIconos(Icons, REEMPLAZOS, IRREGULARES);
    // Los nombres que OHIF no trae y otra extensión pide (el de «Medir IA»).
    agregarIconos(Icons, NUEVOS);
  },
};
