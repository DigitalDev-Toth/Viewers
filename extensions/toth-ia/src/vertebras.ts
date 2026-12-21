/**
 * Las vértebras que el modelo vio en una placa de columna, dibujadas tenues
 * sobre la imagen con su nombre, y cuál de ellas es L5.
 *
 * No son mediciones: una por vértebra llenaría el panel y nadie las va a
 * mover una a una. Por eso no son anotaciones sino un dibujo aparte
 * (`VertebrasTool`, una herramienta sólo de visualización) que lee este
 * estado, uno por imagen. Lo único que el radiólogo mueve es la flecha «L5»
 * (una anotación de verdad): al arrastrarla, la vértebra a la que apunta pasa
 * a ser L5 y todos los nombres, y el texto de cada Cobb, cambian con ella.
 * Si borra la flecha, los contornos y los nombres desaparecen.
 */

import { eventTarget, utilities as csUtils, type Types } from '@cornerstonejs/core';
import {
  AnnotationDisplayTool,
  Enums as csToolsEnums,
  ToolGroupManager,
  addTool,
  drawing,
} from '@cornerstonejs/tools';

import { indiceL5, nombres, type Vertebra } from './columna';
import type { Punto } from './medicion';

type Estado = {
  vertebras: Vertebra[]; // en píxeles del DICOM, con el centro del primer píxel en (0, 0) como el servicio
  mundo: number[][][]; // las mismas esquinas en el mundo, en orden de contorno (si, sd, id, ii)
  l5: number;
  izquierda: 'derecha' | 'izquierda' | null; // qué lado del paciente queda a la izquierda de la imagen
  flecha?: string; // la anotación de la flecha «L5»; sin ella no se dibuja ni se nombra nada
};

const ESTADO = new Map<string, Estado>();

/** Lo que se sabe de la columna de esta imagen, o undefined si «Medir IA» no la midió. */
export function columnaDe(imageId: string | undefined): Estado | undefined {
  return imageId ? ESTADO.get(imageId) : undefined;
}

/** Los nombres vigentes: sólo mientras la flecha «L5» siga en la imagen. */
export function l5De(imageId: string | undefined): number | null {
  const e = columnaDe(imageId);
  return e?.flecha ? e.l5 : null;
}

export function fijarColumna(
  imageId: string,
  datos: Pick<Estado, 'vertebras' | 'l5' | 'izquierda'>
): Estado {
  // El servicio da el centro del primer píxel como (0, 0); Cornerstone, su esquina.
  const aMundo = ([x, y]: Punto) => csUtils.imageToWorldCoords(imageId, [x + 0.5, y + 0.5]);
  const estado: Estado = {
    ...datos,
    mundo: datos.vertebras.map(({ esquinas: [si, sd, ii, id] }) => [si, sd, id, ii].map(aMundo)),
  };
  ESTADO.set(imageId, estado);
  return estado;
}

const TENUE = 'rgba(255, 255, 255, 0.45)';
const FUERA = 'rgba(255, 255, 255, 0.28)'; // las que el modelo ve pero no usa para medir
const L5 = 'rgb(255, 214, 10)';
const UID = 'toth-vertebras';

export class VertebrasTool extends AnnotationDisplayTool {
  static toolName = 'TothVertebras';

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
    const e = columnaDe(imageId);
    if (!e?.flecha) {
      return false;
    }
    const nombre = nombres(e.vertebras.length, e.l5);
    e.mundo.forEach((esquinas, i) => {
      const canvas = esquinas.map(p => viewport.worldToCanvas(p as Types.Point3));
      const esL5 = i === e.l5;
      const color = esL5 ? L5 : e.vertebras[i].cadena === false ? FUERA : TENUE;
      drawing.drawPolyline(svgDrawingHelper, UID, `contorno-${i}`, canvas as Types.Point2[], {
        color,
        lineWidth: esL5 ? 1.5 : 1,
        lineDash: e.vertebras[i].cadena === false ? '3,3' : undefined,
        closePath: true,
      });
      if (!nombre[i]) {
        return;
      }
      // A la izquierda del cuerpo, a media altura: esquinas 0 y 3 son las del lado izquierdo.
      const x = Math.min(canvas[0][0], canvas[3][0]) - 34;
      const y = (canvas[0][1] + canvas[3][1]) / 2 - 7;
      drawing.drawTextBox(svgDrawingHelper, UID, `nombre-${i}`, [nombre[i]], [x, y], {
        color: esL5 ? L5 : 'rgba(255, 255, 255, 0.8)',
        fontSize: '12px',
        padding: 0,
        centerY: false,
        background: '',
      });
    });
    return true;
  };
}

let registrada = false;

/** Deja la herramienta de las vértebras encendida en todos los grupos (los modos no la conocen). */
export function instalarVertebras() {
  if (!registrada) {
    try {
      addTool(VertebrasTool);
    } catch {
      // ya estaba (recarga en caliente)
    }
    registrada = true;
  }
  for (const grupo of ToolGroupManager.getAllToolGroups()) {
    if (!grupo.hasTool(VertebrasTool.toolName)) {
      grupo.addTool(VertebrasTool.toolName);
    }
    if (grupo.getToolOptions(VertebrasTool.toolName)?.mode !== csToolsEnums.ToolModes.Enabled) {
      grupo.setToolEnabled(VertebrasTool.toolName);
    }
  }
}

/** La punta de la flecha (su primer punto), en píxeles del DICOM como el servicio. */
function punta(imageId: string, anotacion): Punto | null {
  const p = anotacion?.data?.handles?.points?.[0];
  if (!Array.isArray(p)) {
    return null;
  }
  const [x, y] = csUtils.worldToImageCoords(imageId, p as Types.Point3);
  return [x - 0.5, y - 0.5];
}

function alModificar(evt: Event) {
  const { annotation } = (evt as CustomEvent).detail ?? {};
  const imageId: string | undefined = annotation?.metadata?.referencedImageId;
  const e = columnaDe(imageId);
  if (!e || !imageId || e.flecha !== annotation?.annotationUID) {
    return;
  }
  const p = punta(imageId, annotation);
  if (p) {
    // La flecha ya pide redibujar su cuadro: los contornos, los nombres y el texto de cada Cobb salen de acá.
    e.l5 = indiceL5(e.vertebras, p);
  }
}

function alBorrar(evt: Event) {
  const anotacion = (evt as CustomEvent).detail?.annotation;
  const e = columnaDe(anotacion?.metadata?.referencedImageId);
  if (e && e.flecha === anotacion?.annotationUID) {
    e.flecha = undefined;
  }
}

let escuchando = false;

export function escucharVertebras() {
  if (escuchando) {
    return;
  }
  escuchando = true;
  eventTarget.addEventListener(csToolsEnums.Events.ANNOTATION_MODIFIED, alModificar);
  eventTarget.addEventListener(csToolsEnums.Events.ANNOTATION_REMOVED, alBorrar);
}
