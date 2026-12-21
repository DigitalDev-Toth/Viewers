/**
 * «Medir IA» en una resonancia de cerebro: toma la serie T1 3D del cuadro
 * activo, la segmenta EN EL NAVEGADOR con BrainChop (modelo `mindsnap`, 104
 * regiones), deja los contornos sobre la serie como una segmentación más del
 * visor y abre un cuadro con los volúmenes de hipocampo, ventrículos, amígdala
 * y corteza por lóbulo. La imagen no sale del equipo: aquí no hay servicio ni
 * relay. Lo que muestra es una pre-evaluación no diagnóstica por IA
 * (`AVISO_VOLUMETRIA`).
 *
 * El paquete se carga recién al medir (import dinámico), así que no pesa en
 * el arranque del visor. Corre en WebGPU y, si no hay, en WebGL2; el respaldo
 * por CPU del paquete no se usa, porque exige cabeceras COOP/COEP que cortarían
 * el enlace entre BioRis y la ventana del visor.
 */

import { cache, imageLoader, metaData } from '@cornerstonejs/core';
import { Enums as csToolsEnums, segmentation as cstSegmentation } from '@cornerstonejs/tools';

import { CuadroVolumetria } from './CuadroVolumetria';
import {
  AVISO_VOLUMETRIA,
  MODELO,
  afinRAS,
  ampliarCorte,
  armarNifti,
  contarEtiquetas,
  dimensionesReducidas,
  factorReduccion,
  leerEtiquetas,
  motivoNoVolumetria,
  motivoResultadoDudoso,
  nombreRegion,
  reducirCorte,
  resumirVolumetria,
  volumenVoxel,
  type Geometria,
} from './volumetria';

const TITULO = 'Medir IA';
const ID_CUADRO = 'toth-ia-volumetria';
/** Imágenes que se piden a la vez: casi siempre ya están en la caché del visor. */
const SIMULTANEAS = 6;
/** Vóxeles que se le pasan al modelo como máximo (float32): unos 256 MB. */
const VOXELES_MAXIMOS = 64e6;

let mediciones = 0;
let enCurso = false;

type Servicios = { servicesManager: { services: Record<string, any> } };

/** La serie del cuadro activo: su displaySet y sus imageIds, en el orden del visor. */
function serieActiva({ servicesManager }: Servicios) {
  const { viewportGridService, displaySetService } = servicesManager.services;
  const viewportId: string = viewportGridService.getActiveViewportId();
  const uid = viewportGridService.getState()?.viewports?.get(viewportId)
    ?.displaySetInstanceUIDs?.[0];
  const displaySet = uid ? displaySetService.getDisplaySetByUID(uid) : undefined;
  const imageIds: string[] =
    displaySet?.imageIds ?? displaySet?.images?.map((i: { imageId: string }) => i.imageId) ?? [];
  return { viewportId, displaySet, imageIds };
}

/** Si el cuadro activo muestra una resonancia: ahí «Medir IA» es la volumetría (que dirá si la serie no sirve). */
export function esResonanciaActiva(servicios: Servicios): boolean {
  const { displaySet } = serieActiva(servicios);
  return String(displaySet?.Modality ?? '').toUpperCase() === 'MR';
}

const cruz = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const punto = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Baja (o toma de la caché) todas las imágenes, de a `SIMULTANEAS`. */
async function cargar(imageIds: string[]) {
  const imagenes = new Array(imageIds.length);
  let siguiente = 0;
  const trabajar = async () => {
    while (siguiente < imageIds.length) {
      const k = siguiente++;
      imagenes[k] = await imageLoader.loadAndCacheImage(imageIds[k]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, imageIds.length) }, trabajar));
  return imagenes;
}

const pixelesDe = (imagen: any): ArrayLike<number> =>
  imagen?.voxelManager?.getScalarData?.() ?? imagen?.getPixelData?.();

/**
 * La geometría de la serie y el orden de sus cortes a lo largo de la normal
 * (`orden[s]` = posición en `imageIds` del corte s). Lanza si falta la posición
 * de algún corte o si no están separados de forma pareja.
 */
function geometriaDe(imageIds: string[]): { g: Geometria; orden: number[] } {
  const planos = imageIds.map(id => metaData.get('imagePlaneModule', id));
  const p0 = planos[0];
  if (
    !p0?.rowCosines ||
    !p0?.columnCosines ||
    !(p0.rowPixelSpacing > 0) ||
    !(p0.columnPixelSpacing > 0)
  ) {
    throw new Error('La serie no trae su orientación ni el tamaño del píxel.');
  }
  const direccionFila = Array.from(p0.rowCosines as number[]);
  const direccionColumna = Array.from(p0.columnCosines as number[]);
  const normal = cruz(direccionFila, direccionColumna);
  const posiciones = planos.map(p =>
    p?.imagePositionPatient ? Array.from(p.imagePositionPatient as number[]) : null
  );
  if (posiciones.some(p => !p || p.length !== 3)) {
    throw new Error('Hay cortes sin posición: no se puede armar el volumen.');
  }
  const altura = posiciones.map(p => punto(p as number[], normal));
  const orden = imageIds.map((_, k) => k).sort((a, b) => altura[a] - altura[b]);
  const n = orden.length;
  const primero = posiciones[orden[0]] as number[];
  const ultimo = posiciones[orden[n - 1]] as number[];
  const paso = [0, 1, 2].map(k => (ultimo[k] - primero[k]) / (n - 1));
  const largo = Math.hypot(paso[0], paso[1], paso[2]);
  if (!(largo > 0.2)) {
    throw new Error('Los cortes de la serie están en la misma posición.');
  }
  for (let s = 1; s < n; s++) {
    if (Math.abs(altura[orden[s]] - altura[orden[s - 1]] - largo) > 0.15 * largo) {
      throw new Error(
        'Los cortes de la serie no están separados de forma pareja (¿faltan cortes?).'
      );
    }
  }
  return {
    g: {
      filas: Number(p0.rows),
      columnas: Number(p0.columns),
      cortes: n,
      espaciado: [Number(p0.rowPixelSpacing), Number(p0.columnPixelSpacing)],
      direccionFila,
      direccionColumna,
      posicion: primero,
      paso,
    },
    orden,
  };
}

const AVISO_SIN_GPU =
  'Este equipo o navegador no ofrece aceleración gráfica que el modelo pueda usar (WebGPU o WebGL2): la volumetría no se puede calcular aquí.';

function avisoError(e: unknown): string {
  const codigo = (e as { code?: string })?.code;
  if (
    codigo === 'no-webgpu' ||
    codigo === 'no-adapter' ||
    codigo === 'device-too-small' ||
    codigo === 'no-f16'
  ) {
    return AVISO_SIN_GPU;
  }
  if (codigo === 'inference-failed') {
    return 'El modelo no pudo segmentar esta serie (¿es una T1 3D de cerebro completa?).';
  }
  const mensaje = e instanceof Error ? e.message : String(e ?? '');
  return mensaje
    ? `No se pudo calcular la volumetría: ${mensaje}`
    : 'No se pudo calcular la volumetría.';
}

export async function medirVolumetria({ servicesManager }: Servicios) {
  const { uiNotificationService, uiDialogService, segmentationService } = servicesManager.services;
  const avisar = (type: 'info' | 'success' | 'warning' | 'error', message: string) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 8000 : 5000,
    });

  if (enCurso) {
    avisar('info', 'La volumetría ya se está calculando.');
    return;
  }
  const { viewportId, displaySet, imageIds } = serieActiva({ servicesManager });
  if (!displaySet || !imageIds.length) {
    avisar('warning', 'Abre la serie T1 3D de la resonancia en el cuadro activo.');
    return;
  }
  const instancia = metaData.get('instance', imageIds[0]) ?? {};
  const motivo = motivoNoVolumetria({
    Modality: displaySet.Modality ?? instancia.Modality,
    SeriesDescription: displaySet.SeriesDescription ?? instancia.SeriesDescription,
    SliceThickness: instancia.SliceThickness,
    cortes: imageIds.length,
  });
  if (motivo) {
    avisar('warning', motivo);
    return;
  }

  enCurso = true;
  const inicio = performance.now();
  try {
    avisar('info', 'Calculando la volumetría en este equipo… puede tardar hasta un minuto.');

    // 1. El volumen: todos los cortes, ordenados, reducidos a ~1 mm.
    const imagenes = await cargar(imageIds);
    const { g, orden } = geometriaDe(imageIds);
    const f = factorReduccion(g.espaciado);
    const dims = dimensionesReducidas(g, f);
    const porCorte = dims[0] * dims[1];
    if (!(porCorte > 0) || porCorte * dims[2] > VOXELES_MAXIMOS) {
      avisar(
        'warning',
        'La serie es demasiado grande para calcular la volumetría en el navegador.'
      );
      return;
    }
    const datos = new Float32Array(porCorte * dims[2]);
    orden.forEach((k, s) => {
      const pixeles = pixelesDe(imagenes[k]);
      if (!pixeles || pixeles.length < g.filas * g.columnas) {
        throw new Error('Una imagen de la serie no se pudo leer.');
      }
      reducirCorte(pixeles, g.filas, g.columnas, f, datos, s * porCorte);
    });
    const nifti = armarNifti(datos, dims, afinRAS(g, f));

    // 2. El modelo, en un Web Worker.
    const brainchop = await import(
      /* webpackChunkName: "brainchop-mindsnap" */ '@brainchop/core/mindsnap'
    );
    const resultado = await brainchop.segment(nifti, {
      model: MODELO,
      worker: true,
      gzipOutput: false,
    });
    const { dims: dimsSalida, etiquetas } = leerEtiquetas(resultado.image as ArrayBuffer);
    if (dimsSalida.some((v, i) => v !== dims[i])) {
      throw new Error('El modelo devolvió un volumen de otro tamaño.');
    }
    const colores = brainchop.MODELS[MODELO].colormap;
    const cuenta = contarEtiquetas(etiquetas);
    const volumetria = resumirVolumetria(cuenta, colores.labels, volumenVoxel(g, f));
    const dudoso = motivoResultadoDudoso(volumetria);
    if (dudoso) {
      avisar('warning', `${dudoso} No se muestran volúmenes.`);
      return;
    }

    // 3. Los contornos, como una segmentación del visor sobre la misma serie. Si esto fallara, las cifras se
    // muestran igual (y el cuadro lo dice).
    const segmentationId = `toth-volumetria-${displaySet.displaySetInstanceUID}`;
    let conContornos = false;
    try {
      if (segmentationService.getSegmentation(segmentationId)) {
        segmentationService.remove(segmentationId);
      }
      const segments: Record<number, { segmentIndex: number; label: string; active: boolean }> = {};
      for (let i = 1; i < colores.labels.length; i++) {
        if (cuenta[i] > 0) {
          segments[i] = {
            segmentIndex: i,
            label: nombreRegion(colores.labels[i]),
            active: Object.keys(segments).length === 0,
          };
        }
      }
      await segmentationService.createLabelmapForDisplaySet(displaySet, {
        segmentationId,
        segments,
        label: 'Volumetría cerebral (IA)',
      });
      const derivadas: string[] =
        segmentationService.getSegmentation(segmentationId)?.representationData?.Labelmap
          ?.imageIds ?? [];
      if (derivadas.length !== imageIds.length) {
        throw new Error('la segmentación no calza con la serie');
      }
      orden.forEach((k, s) => {
        const voxeles = (cache.getImage(derivadas[k]) as any)?.voxelManager;
        const destino = voxeles.getScalarData();
        ampliarCorte(etiquetas, dims, s, f, g.filas, g.columnas, destino);
        voxeles.setScalarData(destino);
      });
      cstSegmentation.triggerSegmentationEvents.triggerSegmentationDataModified(segmentationId);
      await segmentationService.addSegmentationRepresentation(viewportId, {
        segmentationId,
        type: csToolsEnums.SegmentationRepresentations.Labelmap,
      });
      Object.keys(segments).forEach(clave => {
        const i = Number(clave);
        segmentationService.setSegmentColor(viewportId, segmentationId, i, [
          colores.R[i],
          colores.G[i],
          colores.B[i],
          255,
        ]);
      });
      conContornos = true;
    } catch (e) {
      console.warn('[toth-ia] volumetría: no se pudieron mostrar los contornos', e);
    }

    const quitarContornos = () => {
      try {
        if (segmentationService.getSegmentation(segmentationId)) {
          segmentationService.remove(segmentationId);
        }
      } catch {
        // la serie ya no está abierta
      }
    };

    uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
    uiDialogService.show({
      id: ID_CUADRO,
      title: `Volumetría cerebral: ${AVISO_VOLUMETRIA.titulo.toLowerCase()} de IA`,
      content: CuadroVolumetria,
      contentProps: {
        medicion: ++mediciones,
        volumetria,
        detalle: {
          motor: String(resultado.backend ?? ''),
          segundos: (performance.now() - inicio) / 1000,
          cortes: g.cortes,
          factor: f,
          conContornos,
        },
        avisar,
        quitarContornos,
      },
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
    avisar(
      conContornos ? 'success' : 'warning',
      conContornos
        ? 'Volumetría lista: revisa los contornos antes de usar las cifras.'
        : 'Volumetría lista, pero no se pudieron dibujar los contornos: no uses las cifras sin revisarlos.'
    );
  } catch (e) {
    avisar('error', avisoError(e));
  } finally {
    enCurso = false;
  }
}
