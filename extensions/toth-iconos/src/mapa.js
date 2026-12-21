/**
 * La tabla de decisiones: para cada ícono del registro `Icons` de ui-next, qué
 * hace el visor con él. Es sólo datos (JS puro, sin React) para poder
 * revisarla y probarla con `node --test toth/iconos.test.mjs`.
 *
 * `MAPA` se indexa por el nombre kebab-case del registro (`tool-angle`). Cada
 * entrada es una de estas formas:
 *
 *   { lucide: 'Ruler', tam: 28 }                 un ícono de Lucide
 *   { custom: 'ToolBidirectional', tam: 28 }     un dibujo propio, componente con ese nombre
 *   { estado: 'warning', lucide: 'TriangleAlert', tam: 24 }
 *                                                un ícono de estado: toma su color de la
 *                                                variable del tema (success, info, warning,
 *                                                error); lleva `lucide` o `custom`. Sólo donde
 *                                                el original trae el color escrito a mano
 *                                                (StatusWarning, #FFD22A) y nadie lo tiñe: si
 *                                                quien lo usa lo tiñe con className, no es de
 *                                                estado y manda currentColor
 *   { conserva: 'motivo en español' }            no se toca
 *
 *   tam        el ancho por defecto: el `width` del SVG original en `Icons/Sources/`. Si el
 *              original no trae `width`, el ancho de su viewBox cuando es una cuadrícula de
 *              ícono; si no (Trash 448×512, ToolPolygon 50×50), 24 o 28 según sea ícono común
 *              o de herramienta. `Settings` trae 15.7826087px: se redondea a 16.
 *   alto       opcional, en las tres formas que reemplazan (no en `conserva`): el `height` del
 *              original cuando es distinto de `tam` (los diseños son de 28×18, los de
 *              ordenar de 9×16). Sin `alto` el espacio es cuadrado (alto = tam). Si el original
 *              no trae `height`, el alto de su viewBox; Trash (448×512, sin tamaño) se escala a
 *              24 de ancho con su proporción: 24×27. El espacio (width y height del SVG) es
 *              siempre el de `tam` y `alto`; lo único que cambia lo que se dibuja dentro es `caja`.
 *   caja       opcional, sólo en `lucide`: [x, y, ancho, alto], el viewBox que se dibuja en vez de
 *              la cuadrícula de 24 entera. Recorta el viewBox a la tinta del glifo para que llene
 *              un espacio pequeño y no cuadrado: los glifos de Lucide llevan cerca de un 25 % de
 *              margen y, ajustados al lado menor de un espacio de 7×12, se verían a 0.29 del
 *              original (que llenaba su espacio). La caja es la tinta (el centro del trazo más 1
 *              de medio grosor), medida rasterizando el glifo. Las pruebas la exigen en todo
 *              Lucide no cuadrado que se dibuje a menos de 0.6 y piden que llene al menos la mitad.
 *   piloto     true en las entradas del primer lote que ve el dueño (Tarea 4) y en sus
 *              hermanas: los otros nombres que dibujan el mismo original. Hoy no tiene efecto:
 *              `ACTIVAR` (`reemplazos.ts`) vale 'todo' y reemplaza todo lo que tiene ícono. Es
 *              sólo el mando para volver atrás: con 'piloto' sólo se reemplazan estas entradas.
 *   pendiente  true en los `custom` cuyo dibujo todavía no existe. Hoy no hay ninguna y las
 *              pruebas exigen cero: se agrega al declarar un custom sin dibujar y se quita al
 *              dibujarlo.
 *
 * El registro guarda casi cada ícono dos veces: en kebab-case (`close`) y en
 * PascalCase (`Close`). `aplicarIconos` pisa las dos: la segunda sale de
 * `aliasPascal(nombre)`, salvo que `IRREGULARES` diga otra cosa. Un ícono que
 * el registro sólo tiene en PascalCase (`Lock`) entra con su nombre kebab
 * (`lock`): `aplicarIconos` no crea claves que no existen, así que el kebab
 * sobrante no ensucia el registro.
 *
 * Las entradas `conserva` se indexan igual (por el nombre kebab, con su alias en
 * `IRREGULARES` cuando hace falta), salvo los 27 rasters, que van con la clave
 * exacta del registro (`CT-AAA`).
 *
 * Nada de acá importa Lucide ni React: los nombres son cadenas y las pruebas
 * (`toth/iconos.test.mjs`) comprueban que existan.
 */

/**
 * @typedef {'success' | 'info' | 'warning' | 'error'} Estado
 *
 * @typedef {object} Entrada una entrada de `MAPA` (las formas están arriba)
 * @property {string} [lucide] nombre del ícono de Lucide, en PascalCase
 * @property {string} [custom] nombre del componente propio
 * @property {Estado} [estado] el estado, si el ícono toma su color de la variable del tema
 * @property {number} [tam] ancho por defecto (ausente sólo en `conserva`)
 * @property {number} [alto] alto por defecto, si no es cuadrado
 * @property {[number, number, number, number]} [caja] sólo `lucide`: [x, y, ancho, alto] del viewBox
 *   que se dibuja, recortado a la tinta del glifo para que llene un espacio pequeño y no cuadrado
 * @property {boolean} [piloto] del primer lote que ve el dueño
 * @property {boolean} [pendiente] custom cuyo dibujo todavía no existe
 * @property {string} [conserva] el motivo por el que no se toca
 */

/**
 * nombre kebab → clave Pascal exacta del registro, donde `aliasPascal` no la
 * deriva bien: siglas y dígitos en mayúscula (`Tool3DRotate`), nombres que no
 * siguen al kebab (`ToolCalibrate`) y los dos nombres kebab que chocan con otra
 * clave Pascal (`chevron-down`, `dicom-tag-browser`).
 */
export const IRREGULARES = {
  // Dígitos y siglas en mayúscula que aliasPascal no puede adivinar
  'tool-3d-rotate': 'Tool3DRotate',
  'tool-pet-segment': 'ToolPETSegment',
  'tab-4d': 'Tab4D',
  'icon-mpr': 'IconMPR',
  'icon-color-lut': 'IconColorLUT',
  'layout-advanced-3d-four-up': 'LayoutAdvanced3DFourUp',
  'layout-advanced-3d-main': 'LayoutAdvanced3DMain',
  'layout-advanced-3d-only': 'LayoutAdvanced3DOnly',
  'layout-advanced-3d-primary': 'LayoutAdvanced3DPrimary',
  'layout-advanced-mpr': 'LayoutAdvancedMPR',
  'ohif-logo': 'OHIFLogo',
  'ohif-logo-horizontal': 'OHIFLogoHorizontal',
  'loading-ohif-mark': 'LoadingOHIFMark',
  'logo-dark-background': 'OHIFLogoColorDarkBackground',
  // La clave Pascal se llama distinto que el kebab
  'tool-calibration': 'ToolCalibrate',
  'toggle-dicom-overlay': 'ToolToggleDicomOverlay',
  'notifications-info': 'NotificationInfo',
  'status-tracked': 'StatusTracking',
  'checkbox-checked': 'CheckBoxChecked',
  'checkbox-unchecked': 'CheckBoxUnchecked',
  // El kebab choca con otra clave Pascal que es otro ícono: se manda a su verdadera
  // pareja, y la otra clave Pascal va como entrada aparte (`DicomTagBrowser`, `ChevronDown`).
  'dicom-tag-browser': 'ToolDicomTagBrowser',
  'chevron-down': 'ChevronOpen',
};

const RASTERS = [
  'CT-AAA',
  'CT-AAA2',
  'CT-Air',
  'CT-Bone',
  'CT-Bones',
  'CT-Cardiac',
  'CT-Cardiac2',
  'CT-Cardiac3',
  'CT-Chest-Contrast-Enhanced',
  'CT-Chest-Vessels',
  'CT-Coronary-Arteries',
  'CT-Coronary-Arteries-2',
  'CT-Coronary-Arteries-3',
  'CT-Cropped-Volume-Bone',
  'CT-Fat',
  'CT-Liver-Vasculature',
  'CT-Lung',
  'CT-MIP',
  'CT-Muscle',
  'CT-Pulmonary-Arteries',
  'CT-Soft-Tissue',
  'DTI-FA-Brain',
  'MR-Angio',
  'MR-Default',
  'MR-MIP',
  'MR-T2-Brain',
  'VolumeRendering',
];

const MOTIVO_RASTER = 'Imagen PNG de un preajuste de volumen, no un dibujo vectorial';

export const MAPA = {
  // -------------------------------------------------------------------------
  // Se conservan: rasters, logos, ilustraciones y lo que no es un glifo
  // -------------------------------------------------------------------------
  ...Object.fromEntries(RASTERS.map(nombre => [nombre, { conserva: MOTIVO_RASTER }])),

  'ohif-logo': { conserva: 'Logo de OHIF, fuera del alcance del cambio de íconos' },
  'ohif-logo-horizontal': { conserva: 'Logo de OHIF, fuera del alcance del cambio de íconos' },
  'logo-dark-background': {
    conserva: 'Logo de OHIF en colores sobre fondo oscuro, fuera del alcance del cambio de íconos',
  },
  'loading-ohif-mark': { conserva: 'Marca de OHIF de la pantalla de carga, no es un ícono' },
  'illustration-not-found': { conserva: 'Ilustración de «no encontrado», no es un ícono' },
  'investigational-use': {
    conserva: 'Rótulo regulatorio de uso en investigación (68 px, con texto), no es un ícono',
  },
  'missing-icon': { conserva: 'No dibuja un ícono: es un <div>Missing icon</div> de aviso' },
  'series-placeholder': { conserva: 'Ilustración de serie vacía (75 px), no es un ícono' },
  'social-github': { conserva: 'Logo de GitHub: marca de un tercero, no se redibuja' },
  magnifier: {
    conserva: 'Ilustración de 111 px con colores propios (#06081D, #3A3F99), no es un ícono',
  },
  'loading-spinner': {
    conserva:
      'Gira con su propia clase animate-spin y su tamaño h-5 w-5: un ícono estático no giraría',
  },
  'chevron-menu': {
    conserva:
      'En el registro vale la cadena «chevron-down», no un componente: no hay qué reemplazar',
  },
  code: { conserva: 'Ya es el ícono Code de lucide-react: nada que reemplazar' },
  'helper-combine-subtract': {
    conserva: 'Diagrama explicativo con las letras A y B (49 px), no un ícono de botón',
  },
  'helper-combine-intersect': {
    conserva: 'Diagrama explicativo con las letras A y B (49 px), no un ícono de botón',
  },
  'helper-combine-merge': {
    conserva: 'Diagrama explicativo con las letras A y B (49 px), no un ícono de botón',
  },

  // -------------------------------------------------------------------------
  // Estado: el color sale de la variable del tema, no del ícono. Sólo donde el
  // original trae el color escrito a mano (StatusWarning: #FFD22A) y quien lo
  // usa no lo tiñe. Un ícono que sus usuarios tiñen con className
  // (text-destructive, text-highlight, text-yellow-500…) NO es de estado: manda
  // currentColor, como hoy.
  // -------------------------------------------------------------------------
  'status-alert-warning': { estado: 'warning', lucide: 'TriangleAlert', tam: 24 },
  'status-warning': { estado: 'warning', lucide: 'TriangleAlert', tam: 24 },

  // -------------------------------------------------------------------------
  // Marcas de estado que se pintan con currentColor: quien las usa las tiñe
  // -------------------------------------------------------------------------
  'status-alert': { lucide: 'CircleAlert', tam: 16 },
  alert: { lucide: 'CircleAlert', tam: 24 },
  'icon-status-alert': { lucide: 'CircleAlert', tam: 24 },
  'icon-alert-small': { lucide: 'CircleAlert', tam: 24 },
  'notificationwarning-diamond': { lucide: 'TriangleAlert', tam: 13 },
  'notifications-info': { lucide: 'Info', tam: 24 },
  // Decisión de la Tarea 5 (R9): sigue en currentColor, sin `estado`. El original no trae ningún
  // color de estado: dibuja un círculo en currentColor con el candado en #FFF (blanco de relleno,
  // no un color de significado), y quien lo usa (ModalityLoadBadge) no lo tiñe, así que hereda el
  // color del texto. «Bloqueado» no es una gravedad sino un estado neutro: pintarlo de info lo
  // volvería azul donde hoy es del color del texto, y lo confundiría con `status-tracked`. El
  // candado de Lucide, solo, se lee mejor a 16 px que un candado dentro de un círculo.
  'status-locked': { lucide: 'Lock', tam: 16 },
  // Decisión de la Tarea 5 (R9): `status-tracked` y `status-untracked` mandan con currentColor,
  // sin `estado` (la Tarea 2 había dejado `info` y se quitó en R11). `StatusTracking` trae el
  // disco en currentColor y la marca en #000 (negro de relleno, no un color de estado), y los
  // cuatro que lo dibujan (Thumbnail, TrackingStatus, DicomUploadProgressItem y
  // DataSourceConfigurationModalComponent) lo tiñen con `text-highlight`; `StatusUntracked` es
  // un círculo en currentColor que sus usuarios dejan en el color del texto o tiñen con
  // `text-muted-foreground`. Con `estado` se perdería esa tinta. El relleno es el significado
  // (rastreado: disco sólido con la marca recortada; sin rastrear: el disco vacío).
  'status-tracked': { custom: 'StatusTracked', tam: 16 },
  'status-untracked': { custom: 'StatusUntracked', tam: 24 },
  'status-success': { lucide: 'CircleCheck', tam: 24 },
  'feedback-complete': { lucide: 'CircleCheck', tam: 24 },
  'status-error': { lucide: 'CircleAlert', tam: 24 },
  cancel: { lucide: 'CircleX', tam: 19 },

  // -------------------------------------------------------------------------
  // Barra de herramientas: medición y formas (28 px, salvo donde se anota)
  // -------------------------------------------------------------------------
  'tool-length': { lucide: 'Ruler', tam: 28, piloto: true },
  // Lucide no trae un ángulo suelto: el triángulo rectángulo es lo más cercano.
  'tool-angle': { lucide: 'TriangleRight', tam: 28, piloto: true },
  'tool-annotate': { lucide: 'MoveDownLeft', tam: 28, piloto: true },
  'tool-bidirectional': { custom: 'ToolBidirectional', tam: 28, piloto: true },
  'tool-ultrasound-bidirectional': {
    custom: 'ToolUltrasoundBidirectional',
    tam: 28,
  },
  'icon-tool-ultrasound-bidirectional': {
    custom: 'ToolUltrasoundBidirectional',
    tam: 28,
  },
  'tool-cobb-angle': { custom: 'ToolCobbAngle', tam: 28, piloto: true },
  'icon-tool-cobb-angle': { custom: 'ToolCobbAngle', tam: 28, piloto: true },
  'tool-calibration': { custom: 'ToolCalibrate', tam: 28, piloto: true },
  'tool-rectangle': { lucide: 'RectangleHorizontal', tam: 28, piloto: true },
  'tool-circle': { lucide: 'Circle', tam: 28, piloto: true },
  'tool-point': { lucide: 'Circle', tam: 28, piloto: true },
  // Lucide 0.379 no trae una elipse: se dibuja.
  'tool-ellipse': { custom: 'ToolEllipse', tam: 28, piloto: true },
  'tool-measure-ellipse': { custom: 'ToolEllipse', tam: 28, piloto: true },
  // El original no trae width: su viewBox es de 50×50, no una cuadrícula de ícono.
  'tool-polygon': { lucide: 'Pentagon', tam: 28 },
  'tool-freehand-roi': { custom: 'ToolFreehandRoi', tam: 28, piloto: true },
  'icon-tool-freehand-roi': { custom: 'ToolFreehandRoi', tam: 28, piloto: true },
  // Los dos de mano alzada sin width: viewBox de 18×18.
  'tool-freehand': { custom: 'ToolFreehand', tam: 18 },
  'tool-freehand-line': { custom: 'ToolFreehand', tam: 18 },
  'tool-freehand-polygon': { custom: 'ToolFreehandPolygon', tam: 18 },
  'tool-spline-roi': { custom: 'ToolSplineRoi', tam: 28, piloto: true },
  'icon-tool-spline-roi': { custom: 'ToolSplineRoi', tam: 28, piloto: true },
  'tool-magnetic-roi': { custom: 'ToolMagneticRoi', tam: 28, piloto: true },
  'icon-tool-livewire': { custom: 'ToolMagneticRoi', tam: 28, piloto: true },
  'tool-probe': { lucide: 'LocateFixed', tam: 28, piloto: true },
  'icon-tool-probe': { lucide: 'LocateFixed', tam: 28, piloto: true },
  'tool-referenceLines': { custom: 'ToolReferenceLines', tam: 28 },
  'tool-stack-image-sync': { custom: 'ToolStackImageSync', tam: 28 },
  'tool-window-region': { custom: 'ToolWindowRegion', tam: 24 },
  'icon-tool-window-region': { custom: 'ToolWindowRegion', tam: 24 },
  'tool-fusion-color': { custom: 'ToolFusionColor', tam: 25 },
  'tool-create-threshold': { custom: 'ToolCreateThreshold', tam: 25 },
  // El Crosshair de Lucide con una insignia sólida de verificación: el botón lo muestra mientras
  // la herramienta está activa (`toggledOnIcon`).
  'tool-crosshair-checked': { custom: 'ToolCrosshairChecked', tam: 28 },

  // -------------------------------------------------------------------------
  // Barra de herramientas: vista y navegación
  // -------------------------------------------------------------------------
  'tool-zoom': { lucide: 'Search', tam: 28, piloto: true },
  'tool-magnify': { lucide: 'ZoomIn', tam: 28, piloto: true },
  'icon-tool-loupe': { lucide: 'ZoomIn', tam: 28, piloto: true },
  'tool-quick-magnify': { lucide: 'ScanSearch', tam: 28 },
  'tool-move': { lucide: 'Move', tam: 28, piloto: true },
  'tool-3d-rotate': { lucide: 'Rotate3d', tam: 28, piloto: true },
  'tool-rotate-right': { lucide: 'RotateCw', tam: 28, piloto: true },
  'tool-flip-horizontal': { lucide: 'FlipHorizontal', tam: 28, piloto: true },
  'tool-reset': { lucide: 'RotateCcw', tam: 28, piloto: true },
  'tool-capture': { lucide: 'Camera', tam: 28, piloto: true },
  'tool-layout': { lucide: 'LayoutGrid', tam: 28, piloto: true },
  // Otro original que `tool-layout`, pero el mismo botón de diseño en otros modos: va
  // en el piloto con él (la frontera es el mismo dibujo, no el mismo Lucide; ésta es
  // una de las tres excepciones por analogía).
  'tool-layout-default': { lucide: 'LayoutGrid', tam: 28, piloto: true },
  'tool-crosshair': { lucide: 'Crosshair', tam: 28, piloto: true },
  'tool-cine': { lucide: 'Film', tam: 28, piloto: true },
  // Dibujos propios: el `Contrast` de Lucide (disco con un medio disco chico adentro) se leía
  // como una "D" sobre la ficha activa, y el sol y la luna de `SunMoon` como un cambio de tema.
  // El nivel de ventana es el disco con una mitad sólida; invertir, el cuadrado partido en diagonal.
  'tool-window-level': { custom: 'ToolWindowLevel', tam: 28, piloto: true },
  'tool-invert': { custom: 'ToolInvert', tam: 28, piloto: true },
  // El original no trae width: su viewBox es de 20×6.
  'tool-more-menu': { lucide: 'Ellipsis', tam: 20, alto: 6, caja: [3, 10, 18, 4], piloto: true },
  more: { lucide: 'Ellipsis', tam: 24, piloto: true },
  'tool-stack-scroll': { lucide: 'GalleryVerticalEnd', tam: 28, piloto: true },
  'toggle-dicom-overlay': { lucide: 'ScanText', tam: 28 },
  // `dicom-tag-browser` (28 px) y la clave Pascal `DicomTagBrowser` (24 px) son dos
  // originales distintos: el primero pisa a `ToolDicomTagBrowser`, el segundo va aparte.
  'dicom-tag-browser': { lucide: 'List', tam: 28 },
  DicomTagBrowser: { lucide: 'List', tam: 24 },

  // -------------------------------------------------------------------------
  // Herramientas de segmentación (24 px)
  // -------------------------------------------------------------------------
  'tool-seg-brush': { lucide: 'Paintbrush', tam: 24 },
  'tool-brush': { lucide: 'Paintbrush', tam: 24 },
  'icon-tool-brush': { lucide: 'Paintbrush', tam: 24 },
  'tool-seg-eraser': { lucide: 'Eraser', tam: 24 },
  'tool-eraser': { lucide: 'Eraser', tam: 24 },
  'icon-tool-eraser': { lucide: 'Eraser', tam: 24 },
  'tool-seg-shape': { lucide: 'Shapes', tam: 24 },
  'tool-shape': { lucide: 'Shapes', tam: 24 },
  'icon-tool-shape': { lucide: 'Shapes', tam: 24 },
  'tool-seg-threshold': { lucide: 'SlidersHorizontal', tam: 24 },
  'tool-threshold': { lucide: 'SlidersHorizontal', tam: 24 },
  'icon-tool-threshold': { lucide: 'SlidersHorizontal', tam: 24 },
  threshold: { lucide: 'SlidersHorizontal', tam: 24 },
  'icon-tool-click-segment': { lucide: 'MousePointerClick', tam: 24 },
  'tool-pet-segment': { custom: 'ToolPETSegment', tam: 24 },
  'icon-tool-pet-segment': { custom: 'ToolPETSegment', tam: 24 },
  'tool-interpolation': { custom: 'ToolInterpolation', tam: 24 },
  'icon-tool-interpolation': { custom: 'ToolInterpolation', tam: 24 },
  'tool-bidirectional-segment': { custom: 'ToolBidirectionalSegment', tam: 24 },
  'icon-tool-bidirectional-segment': {
    custom: 'ToolBidirectionalSegment',
    tam: 24,
  },
  'tool-expand': { lucide: 'Maximize2', tam: 24 },
  'icon-tool-expand': { lucide: 'Maximize2', tam: 24 },
  'tool-contract': { lucide: 'Minimize2', tam: 24 },
  'icon-tool-contract': { lucide: 'Minimize2', tam: 24 },
  'icon-tool-sculptor': { custom: 'ToolSculptor', tam: 24 },
  'tool-segment-label': { lucide: 'Tag', tam: 24 },
  'tool-labelmap-edit-with-contour': {
    custom: 'ToolLabelmapEditWithContour',
    tam: 24,
  },
  'tool-labelmap-assist': { lucide: 'WandSparkles', tam: 24 },
  'icon-labelmap-slice-propagation': { lucide: 'WandSparkles', tam: 24 },
  'tool-segment-anything': { lucide: 'Sparkles', tam: 24 },
  'icon-marker-labelmap': { lucide: 'Sparkles', tam: 24 },

  // -------------------------------------------------------------------------
  // Acciones sobre segmentaciones (SegActions.tsx): 28 px, las de combinar 24 px
  // -------------------------------------------------------------------------
  'actions-smooth': { lucide: 'Spline', tam: 28 },
  'actions-simplify': { lucide: 'SquareDashedMousePointer', tam: 28 },
  'actions-combine': { lucide: 'Combine', tam: 28 },
  'actions-combine-merge': { custom: 'ActionsCombineMerge', tam: 24 },
  'actions-combine-subtract': { custom: 'ActionsCombineSubtract', tam: 24 },
  'actions-combine-intersect': { custom: 'ActionsCombineIntersect', tam: 24 },
  'actions-setting': { lucide: 'SlidersHorizontal', tam: 28 },
  'actions-interpolate': { custom: 'ToolInterpolation', tam: 28 },
  'actions-bidirectional': { custom: 'ActionsBidirectional', tam: 28 },

  // -------------------------------------------------------------------------
  // Diseños de la cuadrícula: 28 px los comunes, 29 px los avanzados
  // -------------------------------------------------------------------------
  'layout-common-1x1': { custom: 'LayoutCommon1x1', tam: 28, alto: 18 },
  'layout-common-1x2': { custom: 'LayoutCommon1x2', tam: 28, alto: 18 },
  'layout-common-2x2': { custom: 'LayoutCommon2x2', tam: 28, alto: 18 },
  'layout-common-2x3': { custom: 'LayoutCommon2x3', tam: 28, alto: 18 },
  'layout-advanced-3d-four-up': { custom: 'LayoutAdvanced3DFourUp', tam: 29, alto: 18 },
  'layout-advanced-3d-main': { custom: 'LayoutAdvanced3DMain', tam: 29, alto: 18 },
  'layout-advanced-3d-only': { custom: 'LayoutAdvanced3DOnly', tam: 29, alto: 18 },
  'layout-advanced-3d-primary': { custom: 'LayoutAdvanced3DPrimary', tam: 29, alto: 18 },
  'layout-advanced-axial-primary': { custom: 'LayoutAdvancedAxialPrimary', tam: 29, alto: 18 },
  'layout-advanced-mpr': { custom: 'LayoutAdvancedMPR', tam: 29, alto: 18 },

  // -------------------------------------------------------------------------
  // Pestañas de los paneles
  // -------------------------------------------------------------------------
  'tab-studies': { custom: 'TabStudies', tam: 22, alto: 23, piloto: true },
  'tab-segmentation': { custom: 'TabSegmentation', tam: 22, piloto: true },
  'tab-linear': { custom: 'TabLinear', tam: 22, piloto: true },
  'tab-roi-threshold': { custom: 'TabRoiThreshold', tam: 23, alto: 22, piloto: true },
  'tab-patient-info': { custom: 'TabPatientInfo', tam: 22, piloto: true },
  'tab-4d': { custom: 'Tab4D', tam: 22, piloto: true },
  'tab-contours': { custom: 'TabContours', tam: 22, piloto: true },

  // -------------------------------------------------------------------------
  // Capas, orientación y modos de dibujo: el relleno es el significado
  // -------------------------------------------------------------------------
  'layer-background': { custom: 'LayerBackground', tam: 29, alto: 28 },
  'layer-foreground': { custom: 'LayerForeground', tam: 28 },
  'layer-segmentation': { custom: 'LayerSegmentation', tam: 28 },
  'orientation-switch': { custom: 'OrientationSwitch', tam: 24 },
  'orientation-switch-a': { custom: 'OrientationSwitchA', tam: 24 },
  'orientation-switch-s': { custom: 'OrientationSwitchS', tam: 24 },
  'orientation-switch-c': { custom: 'OrientationSwitchC', tam: 24 },
  'orientation-switch-r': { custom: 'OrientationSwitchR', tam: 24 },
  // Los tres modos los tiñen con `text-primary` quienes los usan (SegmentationTableConfig):
  // currentColor.
  'display-fill-and-outline': { custom: 'DisplayFillAndOutline', tam: 18 },
  'display-fill-only': { custom: 'DisplayFillOnly', tam: 18 },
  'display-outline-only': { custom: 'DisplayOutlineOnly', tam: 18 },
  'fill-and-outline': { custom: 'DisplayFillAndOutline', tam: 18 },
  'fill-only': { custom: 'DisplayFillOnly', tam: 18 },
  'outline-only': { custom: 'DisplayOutlineOnly', tam: 18 },
  pin: { lucide: 'Pin', tam: 24 },
  'pin-fill': { custom: 'PinFill', tam: 24 },
  // Las casillas traían el azul del tema escrito a mano (#348CFD) y una marca en #000; no es un
  // color de estado (success, info, warning, error) sino el acento, y sólo las usa el Select
  // viejo (platform/ui), que no las tiñe. Mandan con currentColor: marcado contra sin marcar se
  // dice con el relleno, no con el azul.
  'checkbox-checked': { custom: 'CheckBoxChecked', tam: 12 },
  'checkbox-active': { custom: 'CheckBoxChecked', tam: 12 },
  'checkbox-unchecked': { custom: 'CheckBoxUnchecked', tam: 12 },
  'checkbox-default': { custom: 'CheckBoxUnchecked', tam: 12 },

  // -------------------------------------------------------------------------
  // Encabezado y marcos de los paneles
  // -------------------------------------------------------------------------
  settings: { lucide: 'SlidersHorizontal', tam: 16, piloto: true },
  'icon-settings': { lucide: 'SlidersHorizontal', tam: 16, piloto: true },
  'settings-study-list': { lucide: 'Settings', tam: 17 },
  'gear-settings': { lucide: 'Settings', tam: 28 },
  actions: { lucide: 'Settings', tam: 24 },
  controls: { lucide: 'SlidersHorizontal', tam: 18 },
  'cloud-settings': { lucide: 'CloudCog', tam: 20 },
  info: { lucide: 'Info', tam: 24, piloto: true },
  'info-link': { lucide: 'Info', tam: 14 },
  'info-series': { lucide: 'Copy', tam: 12 },
  'launch-info': { lucide: 'Info', tam: 20 },
  'launch-arrow': { lucide: 'CircleArrowRight', tam: 20 },
  link: { lucide: 'Link', tam: 28, piloto: true },
  'icon-link': { lucide: 'Link', tam: 28, piloto: true },
  'external-link': { lucide: 'ExternalLink', tam: 24 },
  'power-off': { lucide: 'Power', tam: 28, piloto: true },
  close: { lucide: 'X', tam: 24, piloto: true },
  'side-panel-close-left': { lucide: 'PanelLeftClose', tam: 20, piloto: true },
  'side-panel-close-right': { lucide: 'PanelRightClose', tam: 20, piloto: true },
  'panel-right': { lucide: 'PanelRight', tam: 19, alto: 16 },
  'navigation-panel-reveal': {
    lucide: 'ArrowLeftFromLine',
    tam: 17,
    alto: 10,
    caja: [2, 4, 20, 16],
  },

  // -------------------------------------------------------------------------
  // Flechas y chevrones
  // -------------------------------------------------------------------------
  'prev-arrow': { lucide: 'ArrowLeft', tam: 24, piloto: true },
  'next-arrow': { lucide: 'ArrowRight', tam: 24, piloto: true },
  'arrow-left-bold': { lucide: 'ArrowLeft', tam: 24, piloto: true },
  'arrow-right-bold': { lucide: 'ArrowRight', tam: 24, piloto: true },
  // `ArrowLeft` vale `ChevronClosed`, que apunta a la izquierda.
  'arrow-left': { lucide: 'ChevronLeft', tam: 24 },
  // `ArrowRight` es la flecha del archivo ArrowRight.tsx; no trae width (viewBox 24). Otro
  // original que `next-arrow`, pero la misma flecha a la derecha (la usa ProgressDropdown):
  // va en el piloto con ella.
  'arrow-right': { lucide: 'ArrowRight', tam: 24, piloto: true },
  // `ArrowDown` es `ChevronOpen` girado -90°, que en pantalla queda mirando a la
  // derecha. Nadie lo usa; se deja como dice su nombre. Va en el piloto sólo por analogía
  // con `chevron-down` (no comparte dibujo: está girado).
  'arrow-down': { lucide: 'ChevronDown', tam: 24, piloto: true },
  // `chevron-down` (kebab) vale `ChevronOpen` (24 px) y arrastra a esa clave Pascal; la
  // clave Pascal `ChevronDown` es `ChevronLeft` girado (7 px) y va aparte.
  'chevron-down': { lucide: 'ChevronDown', tam: 24, piloto: true },
  ChevronDown: { lucide: 'ChevronDown', tam: 7, alto: 12, caja: [5, 8, 14, 8] },
  'chevron-left': { lucide: 'ChevronLeft', tam: 7, alto: 12, caja: [8, 5, 8, 14] },
  'chevron-right': { lucide: 'ChevronRight', tam: 7, alto: 12, caja: [8, 5, 8, 14] },
  // `ChevronOpen` (que `chevron-down` ya cubre) mira hacia abajo; `ChevronClosed`, a la izquierda.
  'chevron-closed': { lucide: 'ChevronLeft', tam: 24 },
  'content-prev': { lucide: 'ChevronLeft', tam: 6, alto: 10, caja: [8, 5, 8, 14] },
  'content-next': { lucide: 'ChevronRight', tam: 6, alto: 10, caja: [8, 5, 8, 14] },
  // Las de orden: el archivo Sorting.tsx dibuja lo mismo que SortingDescending, pero
  // `Icons.Sorting` se usa para «sin ordenar» (InputLabelWrapper): va con las dos flechas.
  sorting: { lucide: 'ChevronsUpDown', tam: 9, alto: 16, caja: [6, 3, 12, 18] },
  'sorting-ascending': { lucide: 'ChevronUp', tam: 9, alto: 16, caja: [5, 8, 14, 8] },
  'sorting-descending': { lucide: 'ChevronDown', tam: 9, alto: 16, caja: [5, 8, 14, 8] },
  'sorting-new': { lucide: 'ArrowUpDown', tam: 10, alto: 16, caja: [2, 3, 20, 18] },
  'sorting-new-ascending': { lucide: 'ChevronUp', tam: 10, alto: 16, caja: [5, 8, 14, 8] },
  'sorting-new-descending': { lucide: 'ChevronDown', tam: 10, alto: 16, caja: [5, 8, 14, 8] },

  // -------------------------------------------------------------------------
  // Acciones y objetos de uso general
  // -------------------------------------------------------------------------
  add: { lucide: 'Plus', tam: 24 },
  plus: { lucide: 'Plus', tam: 21 },
  minus: { lucide: 'Minus', tam: 24 },
  checked: { lucide: 'Check', tam: 20, alto: 24 },
  clear: { lucide: 'CircleX', tam: 19 },
  'icon-clear': { lucide: 'CircleX', tam: 19 },
  delete: { lucide: 'CircleX', tam: 24 },
  copy: { lucide: 'Copy', tam: 24 },
  clipboard: { lucide: 'Clipboard', tam: 24 },
  download: { lucide: 'Download', tam: 24 },
  upload: { lucide: 'Upload', tam: 18 },
  export: { lucide: 'Share', tam: 24 },
  trash: { lucide: 'Trash2', tam: 24, alto: 27 },
  'old-trash': { lucide: 'Trash2', tam: 24, alto: 27 },
  pencil: { lucide: 'Pencil', tam: 28 },
  rename: { lucide: 'Pencil', tam: 24 },
  search: { lucide: 'Search', tam: 18 },
  'icon-search': { lucide: 'Search', tam: 18 },
  refresh: { lucide: 'RefreshCw', tam: 24 },
  'icon-transferring': { lucide: 'RefreshCcw', tam: 20, alto: 16 },
  undo: { lucide: 'Undo2', tam: 20 },
  redo: { lucide: 'Redo2', tam: 20 },
  play: { lucide: 'Play', tam: 24 },
  'icon-play': { lucide: 'Play', tam: 24 },
  pause: { lucide: 'Pause', tam: 24 },
  'icon-pause': { lucide: 'Pause', tam: 24 },
  lock: { lucide: 'Lock', tam: 24 },
  // En el original `Hide` dibuja el ojo abierto y `Show` el ojo tachado: se respeta
  // lo que se ve, no lo que dice el nombre.
  hide: { lucide: 'Eye', tam: 24 },
  show: { lucide: 'EyeOff', tam: 24 },
  'eye-visible': { lucide: 'Eye', tam: 20, alto: 13, caja: [1, 4, 22, 16] },
  'eye-hidden': { lucide: 'EyeOff', tam: 24, alto: 20 },
  'alert-outline': { lucide: 'CircleAlert', tam: 24 },
  'icon-alert-outline': { lucide: 'CircleAlert', tam: 24 },
  'color-change': { lucide: 'Palette', tam: 24 },
  'icon-color-lut': { lucide: 'Droplet', tam: 28 },
  opacity: { lucide: 'Blend', tam: 24 },
  'window-level-advanced': { lucide: 'SlidersVertical', tam: 24 },
  // El mismo disco que `tool-window-level` de la barra: un nivel de ventana, un solo dibujo.
  'viewport-window-level': { custom: 'ToolWindowLevel', tam: 24 },
  'viewport-views': { lucide: 'Layers', tam: 24 },
  'group-layers': { lucide: 'Layers2', tam: 25 },
  series: { lucide: 'Copy', tam: 24 },
  database: { lucide: 'Database', tam: 19 },
  'icon-mpr': { lucide: 'Box', tam: 12 },
  'jump-to-slice': { lucide: 'ArrowRightToLine', tam: 24 },
  'action-new-dialog': { lucide: 'AppWindow', tam: 18, alto: 19 },
  'list-view': { lucide: 'List', tam: 24 },
  'icon-list-view': { lucide: 'List', tam: 24 },
  'thumbnail-view': { lucide: 'Grid2x2', tam: 24 },
  patient: { lucide: 'CircleUser', tam: 28 },
  'icon-patient': { lucide: 'CircleUser', tam: 28 },
  'multiple-patients': { lucide: 'Users', tam: 28 },
  'icon-multiple-patients': { lucide: 'Users', tam: 28 },
  'patient-study-list': { lucide: 'ScanFace', tam: 33 },
};
