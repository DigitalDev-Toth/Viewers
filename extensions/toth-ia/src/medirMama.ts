/**
 * «Medir IA» en una mamografía: pide el análisis de las 4 proyecciones (y de la
 * previa, si el visor tiene una abierta), deja una flecha editable en cada
 * hallazgo de las vistas que están en pantalla y muestra un cuadro con la
 * densidad, los hallazgos por vista y lo nuevo respecto de la previa.
 *
 * Es apoyo para la lectura: las flechas marcan dónde mirar, no diagnostican, y
 * el radiólogo las borra o las mueve como cualquier anotación. Ver `mama.ts`
 * para qué se pide y `toth/ia-mama.mjs` para el servidor.
 */

import { DicomMetadataStore } from '@ohif/core';
import { metaData, utilities as csUtils } from '@cornerstonejs/core';
import { ArrowAnnotateTool } from '@cornerstonejs/tools';

import { CuadroMama } from './CuadroMama';
import { agregarAngulo, borrarAnteriores } from './medirIndiceAcetabular';
import {
  PREFIJOS_MAMA,
  VISTAS,
  analisisMama,
  avisoErrorMama,
  esMamografia,
  etiquetaHallazgo,
  fechaEstudio,
  flechaHallazgo,
  imagenesMama,
  previaDe,
  resumenMama,
  urlMama,
  type EstudioMama,
  type ImagenVista,
  type Vista,
} from './mama';
import { pedir } from './pedir';

const TITULO = 'Medir IA';
const ID_CUADRO = 'toth-ia-mama';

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

  // Las flechas, sobre las vistas que están en pantalla (aunque el cuadro activo haya cambiado mientras tanto).
  const cuadros = cuadrosDeVistas(servicesManager, imagenes);
  const dibujadas: Vista[] = [];
  for (const v of VISTAS) {
    const img = imagenes[v];
    const enPantalla = cuadros[v];
    const resultado = analisis.vistas[v];
    if (!img || !enPantalla || !resultado) {
      continue;
    }
    borrarAnteriores(enPantalla.imageId, PREFIJOS_MAMA);
    for (const h of resultado.hallazgos) {
      const etiqueta = etiquetaHallazgo(h);
      const puntos = flechaHallazgo(h, img).map(p => csUtils.imageToWorldCoords(enPantalla.imageId, p));
      agregarAngulo(
        enPantalla.viewportId,
        enPantalla.imageId,
        puntos,
        etiqueta,
        { text: etiqueta, ia: { medida: 'mama', tipo: h.tipo, nivel: h.nivel, nuevo: h.nuevo } },
        { herramienta: ArrowAnnotateTool }
      );
    }
    dibujadas.push(v);
    cornerstoneViewportService.getCornerstoneViewport(enPantalla.viewportId)?.render?.();
  }

  uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
  uiDialogService.show({
    id: ID_CUADRO,
    title: 'Mamografía: análisis de IA',
    content: CuadroMama,
    contentProps: {
      analisis,
      dibujadas,
      fechaPrevia: conPrevia && analisis.previa ? fechaEstudio(previa) : '',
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
  const { tipo, mensaje } = resumenMama(analisis);
  avisar(tipo, mensaje);
}
