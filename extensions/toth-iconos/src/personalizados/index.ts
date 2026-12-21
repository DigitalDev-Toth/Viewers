/**
 * Los íconos propios, por el nombre que lleva `custom` en la tabla (`mapa.js`).
 *
 * Se agregan junto con su dibujo (Tareas 4 a 7), y la entrada deja de ser
 * `pendiente` en la tabla. Un archivo por familia: las herramientas de la
 * barra en `herramientas.tsx`, las de segmentación y las acciones sobre
 * segmentaciones en `segmentacion.tsx`, las pestañas de los paneles en
 * `pestanas.tsx`, las marcas de estado (casillas, chinche, rastreo, modos
 * de dibujo) en `estados.tsx`, y los diseños de la cuadrícula, las capas y
 * los interruptores de orientación en `diseno.tsx`.
 */

import type { IconComponent } from './base';
import {
  ToolBidirectional,
  ToolCalibrate,
  ToolCobbAngle,
  ToolEllipse,
  ToolFreehand,
  ToolFreehandPolygon,
  ToolFreehandRoi,
  ToolFusionColor,
  ToolInvert,
  ToolMagneticRoi,
  ToolReferenceLines,
  ToolSplineRoi,
  ToolStackImageSync,
  ToolUltrasoundBidirectional,
  ToolWindowLevel,
  ToolWindowRegion,
} from './herramientas';
import {
  ActionsBidirectional,
  ActionsCombineIntersect,
  ActionsCombineMerge,
  ActionsCombineSubtract,
  ToolBidirectionalSegment,
  ToolCreateThreshold,
  ToolInterpolation,
  ToolLabelmapEditWithContour,
  ToolPETSegment,
  ToolSculptor,
} from './segmentacion';
import {
  CheckBoxChecked,
  CheckBoxUnchecked,
  DisplayFillAndOutline,
  DisplayFillOnly,
  DisplayOutlineOnly,
  PinFill,
  StatusTracked,
  StatusUntracked,
  ToolCrosshairChecked,
} from './estados';
import {
  Tab4D,
  TabContours,
  TabLinear,
  TabPatientInfo,
  TabRoiThreshold,
  TabSegmentation,
  TabStudies,
} from './pestanas';
import {
  LayerBackground,
  LayerForeground,
  LayerSegmentation,
  LayoutAdvanced3DFourUp,
  LayoutAdvanced3DMain,
  LayoutAdvanced3DOnly,
  LayoutAdvanced3DPrimary,
  LayoutAdvancedAxialPrimary,
  LayoutAdvancedMPR,
  LayoutCommon1x1,
  LayoutCommon1x2,
  LayoutCommon2x2,
  LayoutCommon2x3,
  OrientationSwitch,
  OrientationSwitchA,
  OrientationSwitchC,
  OrientationSwitchR,
  OrientationSwitchS,
} from './diseno';

export const PERSONALIZADOS: Record<string, IconComponent> = {
  // Herramientas de la barra
  ToolBidirectional,
  ToolCalibrate,
  ToolCobbAngle,
  ToolEllipse,
  ToolFreehand,
  ToolFreehandPolygon,
  ToolFreehandRoi,
  ToolFusionColor,
  ToolInvert,
  ToolMagneticRoi,
  ToolReferenceLines,
  ToolSplineRoi,
  ToolStackImageSync,
  ToolUltrasoundBidirectional,
  ToolWindowLevel,
  ToolWindowRegion,
  // Segmentación y acciones sobre segmentaciones
  ActionsBidirectional,
  ActionsCombineIntersect,
  ActionsCombineMerge,
  ActionsCombineSubtract,
  ToolBidirectionalSegment,
  ToolCreateThreshold,
  ToolInterpolation,
  ToolLabelmapEditWithContour,
  ToolPETSegment,
  ToolSculptor,
  // Marcas de estado: el relleno es el significado
  CheckBoxChecked,
  CheckBoxUnchecked,
  DisplayFillAndOutline,
  DisplayFillOnly,
  DisplayOutlineOnly,
  PinFill,
  StatusTracked,
  StatusUntracked,
  ToolCrosshairChecked,
  // Pestañas de los paneles
  Tab4D,
  TabContours,
  TabLinear,
  TabPatientInfo,
  TabRoiThreshold,
  TabSegmentation,
  TabStudies,
  // Diseños de la cuadrícula, capas y orientación
  LayoutAdvanced3DFourUp,
  LayoutAdvanced3DMain,
  LayoutAdvanced3DOnly,
  LayoutAdvanced3DPrimary,
  LayoutAdvancedAxialPrimary,
  LayoutAdvancedMPR,
  LayoutCommon1x1,
  LayoutCommon1x2,
  LayoutCommon2x2,
  LayoutCommon2x3,
  LayerBackground,
  LayerForeground,
  LayerSegmentation,
  OrientationSwitch,
  OrientationSwitchA,
  OrientationSwitchC,
  OrientationSwitchR,
  OrientationSwitchS,
};
