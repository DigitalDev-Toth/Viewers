/**
 * La región de la placa que el modelo de edad ósea analizó, dibujada tenue y
 * punteada sobre la imagen como referencia.
 *
 * No es una medición: no aparece en el panel ni se puede mover. Como las
 * vértebras de la columna (`vertebras.ts`), es un dibujo aparte
 * (`RegionEdadOseaTool`, una herramienta sólo de visualización) que lee este
 * estado, uno por imagen. Dura lo que dura el cuadro de la edad ósea: al
 * cerrarlo, se borra.
 */

import { utilities as csUtils, type Types } from '@cornerstonejs/core';
import {
  AnnotationDisplayTool,
  Enums as csToolsEnums,
  ToolGroupManager,
  addTool,
  drawing,
} from '@cornerstonejs/tools';

import type { Punto } from './medicion';

type Estado = { mundo: number[][]; marca: symbol };

const ESTADO = new Map<string, Estado>();

/**
 * Deja la región de esta imagen (sus esquinas en píxeles del DICOM, en orden
 * de contorno). Devuelve una marca para `quitarRegion`: si entre tanto se
 * volvió a medir la misma imagen, el cuadro viejo no borra la región nueva.
 */
export function fijarRegion(imageId: string, esquinas: Punto[]): symbol {
  // El servicio da el centro del primer píxel como (0, 0); Cornerstone, su esquina.
  const aMundo = ([x, y]: Punto) => csUtils.imageToWorldCoords(imageId, [x + 0.5, y + 0.5]);
  const marca = Symbol('toth-ia-region');
  ESTADO.set(imageId, { mundo: esquinas.map(aMundo) as number[][], marca });
  return marca;
}

export function quitarRegion(imageId: string, marca: symbol) {
  if (ESTADO.get(imageId)?.marca === marca) {
    ESTADO.delete(imageId);
  }
}

const TENUE = 'rgba(255, 255, 255, 0.45)';
const UID = 'toth-region-edad-osea';

export class RegionEdadOseaTool extends AnnotationDisplayTool {
  static toolName = 'TothRegionEdadOsea';

  constructor(
    toolProps = {},
    defaultToolProps = { supportedInteractionTypes: [], configuration: {} }
  ) {
    super(toolProps, defaultToolProps);
  }

  renderAnnotation = (
    enabledElement: Types.IEnabledElement,
    svgDrawingHelper: Parameters<typeof drawing.drawPolyline>[0]
  ): boolean => {
    const { viewport } = enabledElement;
    const imageId = (viewport as { getCurrentImageId?: () => string }).getCurrentImageId?.();
    const e = imageId ? ESTADO.get(imageId) : undefined;
    if (!e) {
      return false;
    }
    const canvas = e.mundo.map(p => viewport.worldToCanvas(p as Types.Point3));
    drawing.drawPolyline(svgDrawingHelper, UID, 'contorno', canvas as Types.Point2[], {
      color: TENUE,
      lineWidth: 1,
      lineDash: '4,4',
      closePath: true,
    });
    // El rótulo, sobre la esquina de arriba a la izquierda tal como se ve en pantalla.
    const x = Math.min(...canvas.map(p => p[0]));
    const y = Math.min(...canvas.map(p => p[1])) - 16;
    drawing.drawTextBox(svgDrawingHelper, UID, 'rotulo', ['IA · región analizada'], [x, y], {
      color: 'rgba(255, 255, 255, 0.8)',
      fontSize: '12px',
      padding: 0,
      centerY: false,
      background: '',
    });
    return true;
  };
}

let registrada = false;

/** Deja la herramienta de la región encendida en todos los grupos (los modos no la conocen). */
export function instalarRegion() {
  if (!registrada) {
    try {
      addTool(RegionEdadOseaTool);
    } catch {
      // ya estaba (recarga en caliente)
    }
    registrada = true;
  }
  for (const grupo of ToolGroupManager.getAllToolGroups()) {
    if (!grupo.hasTool(RegionEdadOseaTool.toolName)) {
      grupo.addTool(RegionEdadOseaTool.toolName);
    }
    if (
      grupo.getToolOptions(RegionEdadOseaTool.toolName)?.mode !== csToolsEnums.ToolModes.Enabled
    ) {
      grupo.setToolEnabled(RegionEdadOseaTool.toolName);
    }
  }
}
