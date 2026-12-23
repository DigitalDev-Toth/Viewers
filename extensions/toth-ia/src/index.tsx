/**
 * «Medir IA»: un botón que deja medido el índice acetabular de una RX de
 * pelvis pediátrica, como dos ángulos que el radiólogo revisa y corrige; el
 * eje, el mLDFA y el MPTA de cada pierna en una telerradiografía de EEII; o el
 * Cobb de una columna completa. Una placa alta (`esTelerradiografia`) es una
 * pierna o una columna, y eso lo decide el modelo de columna al mirarla
 * (`medirAlta`); lo demás va a caderas. En un estudio de densitometría ósea no
 * mide: arma el borrador del informe con lo que mandó el densitómetro
 * (`informarDxa`). En una mamografía, la densidad, los hallazgos de cada vista
 * y lo nuevo respecto de la previa abierta (`medirMama`). En una radiografía de
 * carpo y mano que se reconozca como tal, la edad ósea estimada
 * (`medirEdadOsea`): un pre-informe, no un diagnóstico. En una resonancia, la
 * volumetría cerebral de la T1 3D, calculada en el navegador (`medirVolumetria`):
 * también un pre-informe. Y, sólo en el navegador de un anotador, en la sagital
 * DP con supresión grasa de una rodilla abre la anotación de cartílago
 * (`anotarCartilago`): ahí no mide nada, deja dibujar la máscara y guardarla.
 *
 * Extensión aparte de las otras toth-* porque depende de un servicio externo
 * (el modelo en el Supermicro) y se puede apagar sacándola de la config sin
 * tocar nada más.
 */

import { metaData } from '@cornerstonejs/core';
import { ToolbarService } from '@ohif/core';
import { Icons } from '@ohif/ui-next';

import {
  anotarCartilago,
  elegirCartilago,
  esCartilagoActivo,
  pistaCartilago,
} from './anotarCartilago';
import { escucharCorrecciones } from './correcciones';
import { esDensitometria, type InstanciaDxa } from './dxa';
import { escucharHilgenreiner } from './hilgenreiner';
import { ICONO_MEDIR_IA, asegurarIconoMedirIA } from './iconoMedirIA';
import { id } from './id.js';
import { informarDxa, instanciasDelEstudioActivo } from './informarDxa';
import { medirAlta } from './medirColumna';
import { esEdadOseaActiva, medirEdadOsea } from './medirEdadOsea';
import { medirIndiceAcetabular } from './medirIndiceAcetabular';
import { esMamografiaActiva, medirMama } from './medirMama';
import { medirPierna } from './medirPierna';
import { esResonanciaActiva, medirVolumetria } from './medirVolumetria';
import { esTelerradiografia } from './pierna';
import { escucharVertebras } from './vertebras';

const BUTTON_ID = 'MedirIndiceAcetabular';

const medirButton = {
  id: BUTTON_ID,
  uiType: 'ohif.toolButton',
  props: {
    // El ángulo con las letras «AI» (lo dibuja toth-iconos; sin ella, el ángulo de siempre).
    icon: ICONO_MEDIR_IA,
    label: 'Medir IA',
    tooltip:
      'Medir con IA: índice acetabular en una RX de pelvis, eje, mLDFA y MPTA en una telerradiografía de EEII, Cobb en una columna completa, el borrador del informe en una densitometría, densidad y hallazgos en una mamografía, el pre-informe de edad ósea en una RX de carpo y mano, o la volumetría cerebral en la T1 3D de una resonancia (Mayús + M)',
    commands: 'medirIA',
    evaluate: 'evaluate.action',
  },
};

/**
 * El borrador del informe si el estudio del cuadro activo es una densitometría (se mira el estudio y no la imagen:
 * puede estar abierto un PDF); el análisis si es una mamografía; la volumetría cerebral si el cuadro activo muestra
 * una resonancia; columna o pierna si la imagen es una placa alta; la edad ósea si es una CR o DX que se reconoce como
 * carpo y mano (`esEdadOsea`); si no, caderas.
 */
function medirIA({ servicesManager, commandsManager }) {
  const { viewportGridService, cornerstoneViewportService } = servicesManager.services;
  // Si mirar el estudio fallara por lo que sea, las mediciones de siempre no pueden depender de eso.
  let instancias: InstanciaDxa[] = [];
  try {
    instancias = instanciasDelEstudioActivo(servicesManager);
  } catch {
    instancias = [];
  }
  if (instancias.some(esDensitometria)) {
    return informarDxa({ servicesManager, instancias });
  }
  let mamografia = false;
  try {
    mamografia = esMamografiaActiva(servicesManager);
  } catch {
    mamografia = false;
  }
  if (mamografia) {
    return medirMama({ servicesManager });
  }
  // En una resonancia nada de lo demás aplica: es la volumetría, que avisa si la serie no es la T1 3D.
  let resonancia = false;
  try {
    resonancia = esResonanciaActiva({ servicesManager });
  } catch {
    resonancia = false;
  }
  if (resonancia) {
    // En el navegador de un anotador, la sagital DP con supresión grasa de una rodilla es para dibujar cartílago.
    let cartilago = false;
    try {
      cartilago = esCartilagoActivo({ servicesManager });
    } catch {
      cartilago = false;
    }
    if (cartilago) {
      return anotarCartilago({ servicesManager, commandsManager });
    }
    // Al anotador que apretó el botón en otra serie de la rodilla se le dice cuál es la que sirve.
    let pista = '';
    try {
      pista = pistaCartilago({ servicesManager });
    } catch {
      pista = '';
    }
    if (pista) {
      servicesManager.services.uiNotificationService.show({
        title: 'Cartílago',
        message: pista,
        type: 'warning',
        duration: 8000,
      });
      return;
    }
    return medirVolumetria({ servicesManager });
  }
  const viewport = cornerstoneViewportService.getCornerstoneViewport(
    viewportGridService.getActiveViewportId()
  );
  const imageId: string | undefined = viewport?.getCurrentImageId?.();
  const instancia = imageId ? metaData.get('instance', imageId) : undefined;
  if (esTelerradiografia(instancia)) {
    return medirAlta({ servicesManager });
  }
  // Si reconocer la placa de edad ósea fallara por lo que sea, queda lo de siempre: caderas.
  let edadOsea = false;
  try {
    edadOsea = esEdadOseaActiva(imageId, instancia);
  } catch {
    edadOsea = false;
  }
  return edadOsea ? medirEdadOsea({ servicesManager }) : medirIndiceAcetabular({ servicesManager });
}

/** Lo pone a continuación de las herramientas de medición, o al final si no están. */
function insertAfterMeasurementTools(buttonIds: string[] = []): string[] {
  if (buttonIds.includes(BUTTON_ID)) {
    return buttonIds;
  }
  const at = buttonIds.indexOf('MeasurementTools');
  return at === -1
    ? [...buttonIds, BUTTON_ID]
    : [...buttonIds.slice(0, at + 1), BUTTON_ID, ...buttonIds.slice(at + 1)];
}

const tothIaExtension = {
  id,

  preRegistration: () => {
    asegurarIconoMedirIA(Icons);
    escucharCorrecciones();
    escucharHilgenreiner();
    escucharVertebras();
  },

  getCommandsModule: ({ servicesManager, commandsManager }) => ({
    definitions: {
      medirIA: {
        commandFn: () => medirIA({ servicesManager, commandsManager }),
      },
      anotarCartilago: {
        commandFn: () => anotarCartilago({ servicesManager, commandsManager }),
      },
      elegirCartilago: {
        commandFn: ({ indice }: { indice: number }) =>
          elegirCartilago({ servicesManager }, Number(indice)),
      },
      medirIndiceAcetabular: {
        commandFn: () => medirIndiceAcetabular({ servicesManager }),
      },
      medirPierna: {
        commandFn: () => medirPierna({ servicesManager }),
      },
      medirColumna: {
        commandFn: () => medirAlta({ servicesManager }),
      },
      informarDxa: {
        commandFn: () => informarDxa({ servicesManager }),
      },
      medirMama: {
        commandFn: () => medirMama({ servicesManager }),
      },
      medirEdadOsea: {
        commandFn: () => medirEdadOsea({ servicesManager }),
      },
      medirVolumetria: {
        commandFn: () => medirVolumetria({ servicesManager }),
      },
    },
    defaultContext: 'DEFAULT',
  }),

  // Como toth-propagate: sobre los paquetes de botones de cornerstone, para
  // que aparezca en cualquier modo que use la barra estándar.
  getCustomizationModule: () => [
    {
      name: 'global',
      value: {
        'cornerstone.toolbarButtons': { $push: [medirButton] },
        'cornerstone.toolbarSections': {
          [ToolbarService.TOOLBAR_SECTIONS.primary]: { $apply: insertAfterMeasurementTools },
        },
      },
    },
  ],
};

export default tothIaExtension;
