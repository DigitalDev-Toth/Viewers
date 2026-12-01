/**
 * «Medir IA» en una radiografía de carpo y mano de un niño: pide la edad ósea
 * estimada de la imagen del cuadro activo y la muestra en un cuadro al lado de
 * la placa, con un campo para que el radiólogo deje su valor y un botón que
 * copia el texto del pre-informe. Lo que muestra es una pre-evaluación no
 * diagnóstica por IA, y el cuadro lo dice arriba (`AVISO_PREINFORME`).
 *
 * Como en la densitometría, el resultado no son puntos sobre la imagen sino un
 * cuadro; lo único que se dibuja es, como referencia, la región que el modelo
 * analizó (`regionEdadOsea.ts`). El navegador no manda el sexo ni la edad: los
 * pone el servidor del visor (`toth/ia-edadosea.mjs`). Ver `edadosea.ts` para
 * lo que se decide sin tocar el visor.
 */

import { Enums as csEnums, metaData } from '@cornerstonejs/core';
import { wadouri } from '@cornerstonejs/dicom-image-loader';

import { CuadroEdadOsea } from './CuadroEdadOsea';
import {
  AVISO_PREINFORME,
  avisoEdadOsea,
  avisoErrorEdadOsea,
  cuerpoCorreccion,
  esEdadOsea,
  esquinasRegion,
  resultadoEdadOsea,
  type InstanciaEdadOsea,
  type ResultadoEdadOsea,
} from './edadosea';
import { urlCorreccion, urlMedicion } from './medicion';
import { pedir } from './pedir';
import { fijarRegion, instalarRegion, quitarRegion } from './regionEdadOsea';

const TITULO = 'Medir IA';
const ID_CUADRO = 'toth-ia-edadosea';

let mediciones = 0;

/**
 * BodyPartExamined del archivo ya bajado: el manifiesto del centro no la trae
 * (sólo la modalidad y las descripciones). Como `orientacion` en
 * medirIndiceAcetabular.ts: primero la caché del cargador y, desde Cornerstone
 * 5, los metadatos «naturalizados».
 */
export function parteDelCuerpo(imageId: string): string | undefined {
  const texto = (valor: unknown) =>
    typeof valor === 'string' && valor.trim() ? valor.trim() : undefined;
  try {
    const { url } = wadouri.parseImageId(imageId);
    const delArchivo = texto(wadouri.dataSetCacheManager.get(url)?.string?.('x00180015'));
    if (delArchivo) {
      return delArchivo;
    }
  } catch {
    // Una imagen que no viene de WADO-URI: queda lo de los metadatos.
  }
  try {
    const modulo =
      (csEnums as unknown as { MetadataModules?: { NATURALIZED?: string } }).MetadataModules
        ?.NATURALIZED ?? 'naturalized';
    return texto(metaData.get(modulo, imageId)?.BodyPartExamined);
  } catch {
    return undefined;
  }
}

/** Si la imagen del cuadro activo es una placa de edad ósea (ver `esEdadOsea`). */
export function esEdadOseaActiva(
  imageId: string | undefined,
  instancia: InstanciaEdadOsea | undefined
): boolean {
  if (!imageId || !instancia) {
    return false;
  }
  return esEdadOsea({
    ...instancia,
    BodyPartExamined: instancia.BodyPartExamined ?? parteDelCuerpo(imageId),
  });
}

/** Manda la corrección al lado de la medición, con su misma query. true si quedó guardada. */
async function guardarCorreccion(
  url: string,
  resultado: ResultadoEdadOsea,
  edadMeses: number
): Promise<boolean> {
  try {
    const r = await fetch(urlCorreccion(url), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpoCorreccion(resultado, edadMeses)),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function medirEdadOsea({ servicesManager }) {
  const {
    viewportGridService,
    cornerstoneViewportService,
    uiNotificationService,
    uiDialogService,
  } = servicesManager.services;
  const avisar = (type: 'info' | 'success' | 'warning' | 'error', message: string) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 7000 : 5000,
    });

  const viewportId = viewportGridService.getActiveViewportId();
  const viewport = cornerstoneViewportService.getCornerstoneViewport(viewportId);
  const imageId: string | undefined = viewport?.getCurrentImageId?.();
  if (!imageId) {
    avisar('warning', 'Abre la radiografía de carpo y mano en el cuadro activo.');
    return;
  }
  const instancia = metaData.get('instance', imageId);
  const url = urlMedicion(imageId, instancia, 'edadosea');
  if (!url) {
    avisar('warning', 'Esta imagen no viene del archivo del centro: no se puede medir.');
    return;
  }

  avisar('info', 'Estimando la edad ósea…');
  const { respuesta, cuerpo } = await pedir(url);
  if (!respuesta) {
    avisar('error', 'No se pudo contactar al servicio de IA.');
    return;
  }
  const resultado = respuesta.ok ? resultadoEdadOsea(cuerpo) : null;
  if (!resultado) {
    avisar(
      respuesta.status === 422 ? 'warning' : 'error',
      respuesta.ok
        ? 'El servicio respondió algo que no es una estimación de edad ósea.'
        : avisoErrorEdadOsea(respuesta.status, cuerpo)
    );
    return;
  }

  // La región que analizó el modelo, sobre la imagen que se midió (aunque el cuadro ya muestre otra).
  // Si algo de esto fallara, el resultado se muestra igual.
  let marca: symbol | undefined;
  try {
    const esquinas = esquinasRegion(
      resultado.region,
      Number(instancia?.Rows),
      Number(instancia?.Columns)
    );
    if (esquinas) {
      instalarRegion();
      marca = fijarRegion(imageId, esquinas);
      viewport.render?.();
    }
  } catch {
    marca = undefined;
  }
  const alCerrar = () => {
    if (!marca) {
      return;
    }
    quitarRegion(imageId, marca);
    try {
      viewport.render?.();
    } catch {
      // el cuadro de la imagen ya no existe
    }
  };

  uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
  uiDialogService.show({
    id: ID_CUADRO,
    title: `Edad ósea: ${AVISO_PREINFORME.titulo.toLowerCase()} de IA`,
    content: CuadroEdadOsea,
    contentProps: {
      // Con el mismo id el cuadro se reutiliza: `medicion` hace que su contenido empiece de nuevo.
      medicion: ++mediciones,
      resultado,
      avisar,
      corregir: (edadMeses: number) => guardarCorreccion(url, resultado, edadMeses),
      alCerrar,
    },
    // A la derecha, para que la placa se siga viendo; se puede arrastrar. La posición es la de su CENTRO.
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
  const { tipo, mensaje } = avisoEdadOsea(resultado);
  avisar(tipo, mensaje);
}
