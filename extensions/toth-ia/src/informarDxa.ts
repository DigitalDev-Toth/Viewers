/**
 * «Medir IA» en un estudio de densitometría ósea: pide el borrador del informe
 * y lo muestra en un cuadro al lado de las imágenes.
 *
 * A diferencia de caderas, pierna y columna, acá no se dibuja nada sobre la
 * imagen y no importa qué cuadro esté activo: se lee el estudio entero (las
 * páginas de resultados o los informes estructurados que mandó el
 * densitómetro). Por eso el estudio se toma del conjunto que se está viendo,
 * sea una imagen o un PDF.
 *
 * Ver `dxa.ts` para qué se pide y `toth/ia-dxa.mjs` para el servidor.
 */

import { DicomMetadataStore } from '@ohif/core';

import { CuadroBorradorDxa } from './CuadroBorradorDxa';
import { avisoErrorDxa, borradorDxa, partesDxa, urlDxa, type InstanciaDxa } from './dxa';
import { pedir } from './pedir';

const TITULO = 'Medir IA';
const ID_CUADRO = 'toth-ia-dxa';

/**
 * Todas las instancias del estudio que se ve en el cuadro activo (imágenes, PDF e informes estructurados). Si el
 * cuadro está vacío —pasa al abrir un estudio que sólo trae documentos, antes de que cargue el primero— y el visor
 * tiene un solo estudio abierto, ese.
 */
export function instanciasDelEstudioActivo(servicesManager): InstanciaDxa[] {
  const { viewportGridService, displaySetService } = servicesManager.services;
  const estado = viewportGridService.getState();
  const cuadro = estado?.viewports?.get?.(estado.activeViewportId);
  const conjunto = (cuadro?.displaySetInstanceUIDs ?? [])
    .map(uid => displaySetService.getDisplaySetByUID(uid))
    .find(Boolean);
  let uid: string | undefined = conjunto?.StudyInstanceUID;
  if (!uid) {
    const abiertos = new Set<string>(
      (displaySetService.getActiveDisplaySets?.() ?? [])
        .map(d => d.StudyInstanceUID)
        .filter(Boolean)
    );
    uid = abiertos.size === 1 ? [...abiertos][0] : undefined;
  }
  const estudio = uid ? DicomMetadataStore.getStudy(uid) : undefined;
  return (estudio?.series ?? []).flatMap(serie => serie.instances ?? []);
}

export async function informarDxa({
  servicesManager,
  instancias = instanciasDelEstudioActivo(servicesManager),
}: {
  servicesManager;
  instancias?: InstanciaDxa[];
}) {
  const { uiNotificationService, uiDialogService } = servicesManager.services;
  const avisar = (type: 'info' | 'success' | 'warning' | 'error', message: string) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 7000 : 5000,
    });

  const partes = partesDxa(instancias);
  if (!partes.length) {
    avisar(
      'warning',
      'Este estudio de densitometría no trae páginas de resultados ni informes estructurados que leer.'
    );
    return;
  }
  const url = urlDxa(instancias, partes);
  if (!url) {
    avisar('warning', 'Este estudio no viene del archivo del centro: no se puede leer.');
    return;
  }

  avisar('info', 'Leyendo la densitometría…');
  const { respuesta, cuerpo } = await pedir(url);
  if (!respuesta) {
    avisar('error', 'No se pudo contactar al servicio de IA.');
    return;
  }
  const borrador = respuesta.ok ? borradorDxa(cuerpo) : null;
  if (!borrador) {
    avisar(
      respuesta.status === 422 ? 'warning' : 'error',
      respuesta.ok
        ? 'El servicio respondió algo que no es un borrador de densitometría.'
        : avisoErrorDxa(respuesta.status, cuerpo)
    );
    return;
  }

  uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
  uiDialogService.show({
    id: ID_CUADRO,
    title:
      borrador.estado === 'borrador'
        ? 'Densitometría: borrador del informe'
        : 'Densitometría: sin borrador',
    content: CuadroBorradorDxa,
    contentProps: { borrador, avisar },
    // A la derecha, para que las páginas del estudio se sigan viendo; se puede arrastrar. En un cuadro arrastrable
    // la posición es la de su CENTRO (Dialog le aplica translate(-50%, -50%)): medio ancho de max-w-2xl son 336 px.
    containerClassName: 'max-w-2xl',
    defaultPosition: {
      x: Math.max(Math.round(window.innerWidth / 2), window.innerWidth - 352),
      y: Math.round(window.innerHeight / 2),
    },
    isDraggable: true,
    showOverlay: false,
    shouldCloseOnEsc: true,
    shouldCloseOnOverlayClick: false,
  });
}
