/**
 * «Medir IA» en una mamografía: pide el análisis de las 4 proyecciones (y de la
 * previa, si el visor tiene una abierta), deja un círculo editable alrededor de
 * cada hallazgo de las vistas que están en pantalla, con su texto en el fondo
 * al lado de la mama (para no taparla), y muestra un cuadro con la densidad,
 * los hallazgos por vista y lo nuevo respecto de la previa (con su fecha).
 *
 * Es apoyo para la lectura: los círculos marcan dónde mirar, no diagnostican, y
 * el radiólogo los borra o los mueve como cualquier anotación. Ver `mama.ts`
 * para qué se pide y `toth/ia-mama.mjs` para el servidor.
 */

import { DicomMetadataStore } from '@ohif/core';
import { metaData, utilities as csUtils, type Types } from '@cornerstonejs/core';
import { CircleROITool, ToolGroupManager } from '@cornerstonejs/tools';

import { CuadroMama } from './CuadroMama';
import { agregarAngulo, borrarAnteriores } from './medirIndiceAcetabular';
import {
  PREFIJOS_MAMA,
  VISTAS,
  analisisMama,
  avisoErrorMama,
  cajaTexto,
  circuloHallazgo,
  esMamografia,
  etiquetaHallazgo,
  fechaEstudio,
  imagenesMama,
  lineasHallazgo,
  previaDe,
  resumenMama,
  urlMama,
  type Caja,
  type EstudioMama,
  type Hallazgo,
  type ImagenVista,
  type Vista,
  type VistaAnalizada,
} from './mama';
import { pedir } from './pedir';

const TITULO = 'Medir IA';
const ID_CUADRO = 'toth-ia-mama';
const ENVUELTO = Symbol('toth-ia-mama');
// Lo que usa Cornerstone para el recuadro de texto (ToolStyle y drawTextBox): fuente de 14 px, relleno de 25 px.
const FUENTE = '14px Helvetica Neue, Helvetica, Arial, sans-serif';
const ALTO_LINEA = 17;
const RELLENO = 25;

/**
 * Que Círculo escriba, en los hallazgos de la IA, qué es (y respecto de qué previa es nuevo) en vez del área y la
 * media de grises. Envuelve su getTextLines en cada grupo de herramientas; lo dibujado a mano no cambia.
 */
function instalarTextoMama() {
  for (const grupo of ToolGroupManager.getAllToolGroups()) {
    const herramienta = grupo.getToolInstance(CircleROITool.toolName) as
      | { configuration?: { getTextLines?: (...args: unknown[]) => unknown } }
      | undefined;
    const config = herramienta?.configuration;
    if (!config?.getTextLines || config.getTextLines[ENVUELTO]) {
      continue;
    }
    const original = config.getTextLines;
    const envuelta = (data, targetIds) =>
      data?.ia?.medida === 'mama' && Array.isArray(data.ia.lineas) ? data.ia.lineas : original(data, targetIds);
    envuelta[ENVUELTO] = true;
    config.getTextLines = envuelta;
  }
}

let lienzo: CanvasRenderingContext2D | null = null;

/** El tamaño en pantalla del texto de un hallazgo, medido con la fuente de Cornerstone. */
function tamTexto(lineas: string[]): { ancho: number; alto: number } {
  lienzo ??= document.createElement('canvas').getContext('2d');
  let ancho = 0;
  for (const l of lineas) {
    if (lienzo) {
      lienzo.font = FUENTE;
    }
    ancho = Math.max(ancho, lienzo ? lienzo.measureText(l).width : l.length * 8);
  }
  return { ancho: Math.ceil(ancho) + 6, alto: lineas.length * ALTO_LINEA + 6 };
}

/**
 * Los círculos y textos de una vista. El texto va en el fondo, del lado opuesto a la pared torácica, a la altura del
 * hallazgo: se ubica en la pantalla tal como se ve ahora (zoom, volteo) y queda fijo en la imagen.
 */
function dibujarVista(
  viewport,
  viewportId: string,
  imageId: string,
  img: ImagenVista,
  resultado: VistaAnalizada,
  fechaPrevia: string
) {
  const aMundo = (p: number[]) => csUtils.imageToWorldCoords(imageId, p as [number, number]);
  const aPantalla = (p: number[]) => viewport.worldToCanvas(aMundo(p) as Types.Point3) as number[];
  const esquinas = [aPantalla([0, 0]), aPantalla([img.columnas, img.filas])];
  const limites: Caja = {
    x: Math.min(esquinas[0][0], esquinas[1][0]),
    y: Math.min(esquinas[0][1], esquinas[1][1]),
    ancho: Math.abs(esquinas[1][0] - esquinas[0][0]),
    alto: Math.abs(esquinas[1][1] - esquinas[0][1]),
  };
  // La imagen puede estar volteada en el cuadro: el lado del fondo se decide en la pantalla.
  const volteadaEnPantalla = esquinas[1][0] < esquinas[0][0];
  const puestas: Caja[] = [];
  const orden = [...resultado.hallazgos].sort((a, b) => a.y - b.y);
  for (const h of orden as Hallazgo[]) {
    const lineas = lineasHallazgo(h, fechaPrevia);
    const etiqueta = etiquetaHallazgo(h, fechaPrevia);
    const [centro, borde] = circuloHallazgo(h, img);
    let texto: number[] | undefined;
    if (h.borde !== undefined && resultado.fondo) {
      const fondoDerecha = (resultado.fondo === 'derecha') !== volteadaEnPantalla;
      const caja = cajaTexto(
        aPantalla(centro),
        aPantalla([h.borde * img.columnas, centro[1]]),
        fondoDerecha,
        tamTexto(lineas),
        limites,
        puestas
      );
      puestas.push(caja);
      texto = viewport.canvasToWorld([caja.x - RELLENO, caja.y - RELLENO]) as number[];
    }
    agregarAngulo(
      viewportId,
      imageId,
      [aMundo(centro), aMundo(borde)],
      etiqueta,
      { text: etiqueta, ia: { medida: 'mama', tipo: h.tipo, nivel: h.nivel, nuevo: h.nuevo, lineas } },
      { herramienta: CircleROITool, texto }
    );
  }
}

/** El estudio que se ve en el cuadro activo; si el cuadro está vacío y hay un solo estudio abierto, ese. */
export function estudioDelCuadroActivo(servicesManager): EstudioMama | undefined {
  const { viewportGridService, displaySetService } = servicesManager.services;
  const estado = viewportGridService.getState();
  const cuadro = estado?.viewports?.get?.(estado.activeViewportId);
  const conjunto = (cuadro?.displaySetInstanceUIDs ?? [])
    .map(uid => displaySetService.getDisplaySetByUID(uid))
    .find(Boolean);
  let uid: string | undefined = conjunto?.StudyInstanceUID;
  if (!uid) {
    const abiertos = new Set<string>(
      (displaySetService.getActiveDisplaySets?.() ?? []).map(d => d.StudyInstanceUID).filter(Boolean)
    );
    uid = abiertos.size === 1 ? [...abiertos][0] : undefined;
  }
  return uid ? DicomMetadataStore.getStudy(uid) : undefined;
}

export function esMamografiaActiva(servicesManager): boolean {
  return esMamografia(estudioDelCuadroActivo(servicesManager));
}

/** Los estudios abiertos en el visor (para buscar la previa). */
function estudiosAbiertos(): EstudioMama[] {
  return (DicomMetadataStore.getStudyInstanceUIDs?.() ?? [])
    .map(uid => DicomMetadataStore.getStudy(uid))
    .filter(Boolean);
}

/**
 * En qué cuadro está cada vista del estudio: el primero que muestre esa serie con esa imagen. Una vista que no está en
 * pantalla (en la etapa 1×2, por ejemplo) no se dibuja: queda en el cuadro de resultados.
 */
function cuadrosDeVistas(
  servicesManager,
  imagenes: Partial<Record<Vista, ImagenVista>>
): Partial<Record<Vista, { viewportId: string; imageId: string }>> {
  const { viewportGridService, displaySetService, cornerstoneViewportService } = servicesManager.services;
  const out: Partial<Record<Vista, { viewportId: string; imageId: string }>> = {};
  const estado = viewportGridService.getState();
  for (const [viewportId, cuadro] of estado?.viewports?.entries?.() ?? []) {
    const viewport = cornerstoneViewportService.getCornerstoneViewport(viewportId);
    const imageId: string | undefined = viewport?.getCurrentImageId?.();
    if (!imageId) {
      continue;
    }
    const series = new Set(
      (cuadro?.displaySetInstanceUIDs ?? []).map(uid => displaySetService.getDisplaySetByUID(uid)?.SeriesInstanceUID)
    );
    const sop = metaData.get('instance', imageId)?.SOPInstanceUID;
    for (const v of VISTAS) {
      const img = imagenes[v];
      if (img && !out[v] && series.has(img.seriesUID) && sop === img.objectUID) {
        out[v] = { viewportId, imageId };
      }
    }
  }
  return out;
}

export async function medirMama({ servicesManager }) {
  const { uiNotificationService, uiDialogService, cornerstoneViewportService } = servicesManager.services;
  const avisar = (type: 'info' | 'success' | 'warning' | 'error', message: string) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 7000 : 5000,
    });

  const estudio = estudioDelCuadroActivo(servicesManager);
  const imagenes = imagenesMama(estudio);
  if (!estudio || !Object.keys(imagenes).length) {
    avisar('warning', 'Este estudio no trae proyecciones de mamografía reconocibles (CC o MLO, con su lado).');
    return;
  }
  const previa = previaDe(estudio, estudiosAbiertos());
  const imagenesPrevia = previa ? imagenesMama(previa) : {};
  const url = urlMama(imagenes, previa ? { estudio: previa, imagenes: imagenesPrevia } : undefined);
  if (!url) {
    avisar('warning', 'Este estudio no viene del archivo del centro: no se puede analizar.');
    return;
  }
  const conPrevia = url.includes('previaUID=');

  avisar('info', conPrevia ? 'Analizando la mamografía y comparando con la previa…' : 'Analizando la mamografía…');
  const { respuesta, cuerpo } = await pedir(url);
  if (!respuesta) {
    avisar('error', 'No se pudo contactar al servicio de IA.');
    return;
  }
  const analisis = respuesta.ok ? analisisMama(cuerpo) : null;
  if (!analisis) {
    avisar(
      respuesta.status === 422 ? 'warning' : 'error',
      respuesta.ok
        ? 'El servicio respondió algo que no es un análisis de mamografía.'
        : avisoErrorMama(respuesta.status, cuerpo)
    );
    return;
  }

  const fechaPrevia = conPrevia && analisis.previa ? fechaEstudio(previa) : '';

  // Los círculos, sobre las vistas que están en pantalla (aunque el cuadro activo haya cambiado mientras tanto).
  instalarTextoMama();
  const cuadros = cuadrosDeVistas(servicesManager, imagenes);
  const dibujadas: Vista[] = [];
  for (const v of VISTAS) {
    const img = imagenes[v];
    const enPantalla = cuadros[v];
    const resultado = analisis.vistas[v];
    const viewport = enPantalla && cornerstoneViewportService.getCornerstoneViewport(enPantalla.viewportId);
    if (!img || !enPantalla || !resultado || !viewport) {
      continue;
    }
    borrarAnteriores(enPantalla.imageId, PREFIJOS_MAMA);
    dibujarVista(viewport, enPantalla.viewportId, enPantalla.imageId, img, resultado, fechaPrevia);
    dibujadas.push(v);
    viewport.render?.();
  }

  uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
  uiDialogService.show({
    id: ID_CUADRO,
    title: 'Mamografía: análisis de IA',
    content: CuadroMama,
    contentProps: {
      analisis,
      dibujadas,
      fechaPrevia,
      hayPreviaAbierta: Boolean(previa),
    },
    // A la derecha, para que las imágenes se sigan viendo; se puede arrastrar. La posición es la de su CENTRO.
    containerClassName: 'max-w-md',
    defaultPosition: {
      x: Math.max(Math.round(window.innerWidth / 2), window.innerWidth - 240),
      y: Math.round(window.innerHeight / 2),
    },
    isDraggable: true,
    showOverlay: false,
    shouldCloseOnEsc: true,
    shouldCloseOnOverlayClick: false,
  });
  const { tipo, mensaje } = resumenMama(analisis, fechaPrevia);
  avisar(tipo, mensaje);
}
