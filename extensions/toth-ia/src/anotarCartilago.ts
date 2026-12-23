/**
 * Anotación del cartílago de rodilla: sobre la sagital DP con supresión grasa
 * del cuadro activo deja una segmentación con los cuatro cartílagos
 * (rotuliano, femoral, tibial medial, tibial lateral) lista para dibujar con
 * el pincel del visor, y un cuadro para guardarla como borrador o aprobarla
 * para entrenamiento. Lo guardado va al servicio (ia-cartilago.mjs →
 * servicio_cartilago.py); si esa serie ya tenía una máscara de este anotador,
 * se parte de ella.
 *
 * No hay modelo detrás: es la herramienta con que un radiólogo arma los
 * primeros casos. Por eso sólo existe en el navegador donde se dejó un código
 * de anotador (`toth.anotador`, ver config/toth.js); para todos los demás este
 * archivo no hace nada.
 *
 * Mientras se dibuja, la máscara se guarda sola como borrador
 * `ESPERA_GUARDADO_MS` después del último trazo: son 10 a 20 minutos de
 * trabajo por rodilla y no pueden depender de que nadie cierre la ventana.
 * Se lleva además el tiempo de edición activa (sin contar pausas), que es el
 * dato con que se sabrá cuánto cuesta cada caso.
 */

import { cache, eventTarget, metaData } from '@cornerstonejs/core';
import { Enums as csToolsEnums, segmentation as cstSegmentation } from '@cornerstonejs/tools';

import { CuadroCartilago } from './CuadroCartilago';
import {
  SEGMENTOS,
  VERSION_MASCARA,
  anotadorValido,
  codificarCorte,
  decodificarCorte,
  firmar,
  leerMascara,
  motivoNoCartilago,
  resumir,
  sumarEdicion,
  type CorteMascara,
  type Estado,
  type Resumen,
} from './cartilago';
import { urlMedicion } from './medicion';
import { esVolumetria } from './volumetria';

const TITULO = 'Cartílago';
const ID_CUADRO = 'toth-ia-cartilago';
const CLAVE_ANOTADOR = 'toth.anotador';
const ESPERA_GUARDADO_MS = 15000;
/** El cartílago mide 2 a 3 mm: el pincel de 25 mm con que viene el visor no sirve. */
const RADIO_PINCEL_MM = 1.5;
const PANEL = '@ohif/extension-cornerstone.panelModule.panelSegmentationWithToolsLabelMap';

type Servicios = {
  servicesManager: { services: Record<string, any> };
  commandsManager?: { runCommand: (nombre: string, opciones?: Record<string, unknown>) => unknown };
};
type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

export type Sesion = {
  segmentationId: string;
  url: string;
  anotador: string;
  /** Por corte, en el orden del visor: el identificador de la imagen y la imagen de su máscara. */
  objectUIDs: string[];
  derivadas: string[];
  filas: number;
  columnas: number;
  segundos: number;
  ultimoCambio: number | null;
  /** Hay trazos que todavía no se guardan. */
  sucio: boolean;
  guardado: { estado: Estado; fecha: string } | null;
  /** La firma de lo último que se guardó (o se cargó): lo que sea igual no se vuelve a mandar. */
  firma: string;
  error: string;
  enviando: boolean;
  origen: string;
  /** Mientras se pinta la máscara guardada, los avisos de cambio no son del radiólogo. */
  cargando: boolean;
  reloj?: ReturnType<typeof setTimeout>;
  oyentes: Set<() => void>;
};

const SESIONES = new Map<string, Sesion>();
let escuchando = false;
let enCurso = false;
let cuadros = 0;

/** El código de anotador de este navegador, o '' si no tiene. */
export function codigoAnotador(): string {
  try {
    return anotadorValido(window.localStorage.getItem(CLAVE_ANOTADOR));
  } catch {
    return '';
  }
}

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

function normalDe(imageId: string): number[] | null {
  const plano = metaData.get('imagePlaneModule', imageId);
  const f = plano?.rowCosines ? Array.from(plano.rowCosines as number[]) : null;
  const c = plano?.columnCosines ? Array.from(plano.columnCosines as number[]) : null;
  if (!f || !c || f.length !== 3 || c.length !== 3) {
    return null;
  }
  return [f[1] * c[2] - f[2] * c[1], f[2] * c[0] - f[0] * c[2], f[0] * c[1] - f[1] * c[0]];
}

/** Por qué la serie del cuadro activo no sirve para anotar, o null si sirve. */
function motivoSerie(servicios: Servicios): string | null {
  const { displaySet, imageIds } = serieActiva(servicios);
  if (!displaySet || !imageIds.length) {
    return 'Abre la sagital DP con supresión grasa de la rodilla en el cuadro activo.';
  }
  const instancia = metaData.get('instance', imageIds[0]) ?? {};
  return motivoNoCartilago({
    Modality: displaySet.Modality ?? instancia.Modality,
    SeriesDescription: displaySet.SeriesDescription ?? instancia.SeriesDescription,
    cortes: imageIds.length,
    normal: normalDe(imageIds[0]),
  });
}

/**
 * Si «Medir IA» en este cuadro es la anotación de cartílago: el navegador es
 * de un anotador y la serie activa es la sagital DP con supresión grasa.
 */
export function esCartilagoActivo(servicios: Servicios): boolean {
  return codigoAnotador() !== '' && motivoSerie(servicios) === null;
}

/**
 * Para el navegador de un anotador, lo que conviene decirle si aprieta «Medir IA» en una resonancia que no es ni la
 * sagital de cartílago ni la T1 3D de la volumetría: por qué esa serie no sirve para anotar. '' si no hay nada que
 * decir (no es anotador, o la serie sirve para una de las dos).
 */
export function pistaCartilago(servicios: Servicios): string {
  if (!codigoAnotador()) {
    return '';
  }
  const motivo = motivoSerie(servicios);
  if (motivo === null) {
    return '';
  }
  const { displaySet, imageIds } = serieActiva(servicios);
  const instancia = (imageIds.length && metaData.get('instance', imageIds[0])) || {};
  const volumetria = esVolumetria({
    Modality: displaySet?.Modality ?? instancia.Modality,
    SeriesDescription: displaySet?.SeriesDescription ?? instancia.SeriesDescription,
    SliceThickness: instancia.SliceThickness,
    cortes: imageIds.length,
  });
  return volumetria ? '' : `${motivo} Para la volumetría cerebral, abre la T1 3D.`;
}

const datosDe = (imageId: string): Uint8Array | undefined =>
  (cache.getImage(imageId) as any)?.voxelManager?.getScalarData?.();

/** La máscara tal como está dibujada, corte por corte. Lanza si alguna imagen de la máscara ya no está. */
export function leerCortes(sesion: Sesion): CorteMascara[] {
  const pixeles = sesion.filas * sesion.columnas;
  return sesion.derivadas.map((imageId, k) => {
    const datos = datosDe(imageId);
    if (!datos || datos.length < pixeles) {
      throw new Error('la máscara ya no está en memoria');
    }
    return { objectUID: sesion.objectUIDs[k], rle: codificarCorte(datos, pixeles) };
  });
}

export function resumenDe(sesion: Sesion): Resumen | null {
  try {
    return resumir(leerCortes(sesion));
  } catch {
    return null;
  }
}

/** Los cortes guardados puestos en el orden del visor (los que falten, vacíos): la firma depende del orden. */
function enOrden(cortes: CorteMascara[], objectUIDs: string[]): CorteMascara[] {
  const porUid = new Map(cortes.map(c => [c.objectUID, c]));
  return objectUIDs.map(uid => porUid.get(uid) ?? { objectUID: uid, rle: [] });
}

const avisarOyentes = (sesion: Sesion) => sesion.oyentes.forEach(oyente => oyente());

type Respuesta = { ok: boolean; cuerpo: any; motivo: string };

async function enviar(url: string, cuerpo: unknown): Promise<Respuesta> {
  try {
    const r = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const json = await r.json().catch(() => null);
    if (r.ok && json?.ok === true) {
      return { ok: true, cuerpo: json, motivo: '' };
    }
    const motivo = typeof json?.motivo === 'string' ? json.motivo : '';
    const error = typeof json?.error === 'string' ? json.error : '';
    return { ok: false, cuerpo: json, motivo: motivo || error || `respondió ${r.status}` };
  } catch {
    return { ok: false, cuerpo: null, motivo: 'no hay conexión con el servidor del visor' };
  }
}

/**
 * Guarda la máscara como está. Devuelve si quedó guardada; el motivo de un
 * fallo queda en `sesion.error` para el cuadro.
 */
export async function guardar(sesion: Sesion, estado: Estado): Promise<boolean> {
  if (sesion.enviando) {
    return false;
  }
  clearTimeout(sesion.reloj);
  let cortes: CorteMascara[];
  try {
    cortes = leerCortes(sesion);
  } catch (e) {
    sesion.error = e instanceof Error ? e.message : 'no se pudo leer la máscara';
    avisarOyentes(sesion);
    return false;
  }
  if (estado === 'aprobada' && resumir(cortes).cortesConEtiqueta === 0) {
    sesion.error = 'la máscara está vacía: no hay nada que aprobar';
    avisarOyentes(sesion);
    return false;
  }
  // Lo mismo que ya está guardado no se manda de nuevo: abrir una máscara aprobada, o deshacer un trazo, no la
  // convierten en borrador.
  const firma = firmar(cortes);
  if (firma === sesion.firma && (estado === 'borrador' || sesion.guardado?.estado === 'aprobada')) {
    sesion.sucio = false;
    sesion.error = '';
    avisarOyentes(sesion);
    return true;
  }
  sesion.enviando = true;
  sesion.error = '';
  // Lo que se dibuje mientras viaja el pedido no va en él: tiene que volver a quedar pendiente.
  sesion.sucio = false;
  avisarOyentes(sesion);
  const r = await enviar(sesion.url, {
    accion: 'guardar',
    version: VERSION_MASCARA,
    estado,
    anotador: sesion.anotador,
    cortes,
    segundos: Math.round(sesion.segundos),
    origen: sesion.origen,
  });
  sesion.enviando = false;
  if (r.ok) {
    sesion.guardado = { estado, fecha: String(r.cuerpo.guardado ?? '') };
    sesion.firma = firma;
  } else {
    sesion.error = r.motivo;
    sesion.sucio = true;
  }
  if (sesion.sucio && SESIONES.has(sesion.segmentationId)) {
    programarGuardado(sesion);
  }
  avisarOyentes(sesion);
  return r.ok;
}

function programarGuardado(sesion: Sesion) {
  clearTimeout(sesion.reloj);
  sesion.reloj = setTimeout(() => {
    // Lo que el radiólogo aprobó y después retocó vuelve a ser un borrador hasta que lo apruebe otra vez.
    void guardar(sesion, 'borrador');
  }, ESPERA_GUARDADO_MS);
}

function alCambiar(evt: Event) {
  const id = (evt as CustomEvent).detail?.segmentationId;
  const sesion = id ? SESIONES.get(id) : undefined;
  if (!sesion || sesion.cargando) {
    return;
  }
  // El visor también avisa «cambió» al mostrar la segmentación o al elegir un segmento. Al pasar de limpio a
  // pendiente se mira si de verdad cambió algo (es una pasada por la máscara: milisegundos, y sólo en ese paso).
  if (!sesion.sucio) {
    try {
      if (firmar(leerCortes(sesion)) === sesion.firma) {
        return;
      }
    } catch {
      return;
    }
  }
  const ahora = Date.now();
  sesion.segundos = sumarEdicion(sesion.segundos, sesion.ultimoCambio, ahora);
  sesion.ultimoCambio = ahora;
  sesion.sucio = true;
  programarGuardado(sesion);
  avisarOyentes(sesion);
}

function alQuitar(evt: Event) {
  const id = (evt as CustomEvent).detail?.segmentationId;
  const sesion = id ? SESIONES.get(id) : undefined;
  if (!sesion) {
    return;
  }
  // Se quitó la segmentación (o se cerró el estudio): lo último ya se guardó solo, o se pierde con ella.
  clearTimeout(sesion.reloj);
  SESIONES.delete(id);
  avisarOyentes(sesion);
}

function escuchar() {
  if (escuchando) {
    return;
  }
  escuchando = true;
  eventTarget.addEventListener(csToolsEnums.Events.SEGMENTATION_DATA_MODIFIED, alCambiar);
  eventTarget.addEventListener(csToolsEnums.Events.SEGMENTATION_REMOVED, alQuitar);
}

function mostrarCuadro(sesion: Sesion, { servicesManager }: Servicios, avisar: Aviso) {
  const { uiDialogService, segmentationService } = servicesManager.services;
  uiDialogService.hide?.(ID_CUADRO); // volver a apretar el botón reemplaza el cuadro, no lo duplica
  uiDialogService.show({
    id: ID_CUADRO,
    title: 'Cartílago de rodilla: anotación',
    content: CuadroCartilago,
    contentProps: {
      cuadro: ++cuadros,
      sesion,
      avisar,
      elegir: (indice: number) => {
        try {
          segmentationService.setActiveSegment(sesion.segmentationId, indice);
        } catch {
          // la segmentación ya no está
        }
      },
      guardar: (estado: Estado) => guardar(sesion, estado),
      resumir: () => resumenDe(sesion),
    },
    containerClassName: 'max-w-md',
    // Abajo a la izquierda, sobre la lista de series: la imagen y el panel de herramientas quedan libres.
    defaultPosition: { x: 232, y: Math.max(200, window.innerHeight - 200) },
    isDraggable: true,
    showOverlay: false,
    shouldCloseOnEsc: false,
    shouldCloseOnOverlayClick: false,
  });
}

/** Elige uno de los cuatro cartílagos en la anotación del cuadro activo (atajos). */
export function elegirCartilago(servicios: Servicios, indice: number) {
  const { displaySet } = serieActiva(servicios);
  const id = displaySet ? `toth-cartilago-${displaySet.displaySetInstanceUID}` : '';
  if (SESIONES.has(id) && SEGMENTOS.some(s => s.indice === indice)) {
    servicios.servicesManager.services.segmentationService.setActiveSegment(id, indice);
  }
}

export async function anotarCartilago(servicios: Servicios) {
  const { servicesManager, commandsManager } = servicios;
  const { uiNotificationService, segmentationService, panelService } = servicesManager.services;
  const avisar: Aviso = (type, message) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 8000 : 5000,
    });

  const anotador = codigoAnotador();
  if (!anotador) {
    avisar('warning', 'Este navegador no está habilitado para anotar cartílago.');
    return;
  }
  const motivo = motivoSerie(servicios);
  if (motivo) {
    avisar('warning', motivo);
    return;
  }
  const { viewportId, displaySet, imageIds } = serieActiva(servicios);
  const segmentationId = `toth-cartilago-${displaySet.displaySetInstanceUID}`;
  const abierta = SESIONES.get(segmentationId);
  if (abierta && segmentationService.getSegmentation(segmentationId)) {
    mostrarCuadro(abierta, servicios, avisar);
    return;
  }
  if (enCurso) {
    return;
  }

  const instancia = metaData.get('instance', imageIds[0]) ?? {};
  const url = urlMedicion(imageIds[0], instancia, 'cartilago');
  const filas = Number(instancia.Rows);
  const columnas = Number(instancia.Columns);
  const objectUIDs = imageIds.map(id => String(metaData.get('instance', id)?.SOPInstanceUID ?? ''));
  if (!url || objectUIDs.some(uid => !uid) || new Set(objectUIDs).size !== objectUIDs.length) {
    avisar(
      'warning',
      'Esta serie no viene del archivo del centro: su máscara no se podría guardar.'
    );
    return;
  }

  enCurso = true;
  try {
    // 1. Lo que este anotador ya tenía guardado de la serie. Sin servicio no se empieza: no habría dónde guardar.
    const r = await enviar(url, { accion: 'cargar', anotador });
    if (!r.ok) {
      avisar('error', `No se puede anotar ahora: ${r.motivo}.`);
      return;
    }
    const previa = r.cuerpo.mascara
      ? leerMascara(r.cuerpo.mascara, { filas, columnas, objectUIDs })
      : null;
    if (r.cuerpo.mascara && !previa) {
      avisar(
        'warning',
        'Había una máscara guardada de esta serie, pero no calza con sus imágenes: se parte en blanco.'
      );
    }

    // 2. La segmentación, con los cuatro cartílagos, sobre la misma serie.
    if (segmentationService.getSegmentation(segmentationId)) {
      segmentationService.remove(segmentationId);
    }
    const segments: Record<number, { segmentIndex: number; label: string; active: boolean }> = {};
    for (const s of SEGMENTOS) {
      segments[s.indice] = { segmentIndex: s.indice, label: s.nombre, active: s.indice === 2 };
    }
    await segmentationService.createLabelmapForDisplaySet(displaySet, {
      segmentationId,
      segments,
      label: 'Cartílago de rodilla',
    });
    const derivadas: string[] =
      segmentationService.getSegmentation(segmentationId)?.representationData?.Labelmap?.imageIds ??
      [];
    const pixeles = filas * columnas;
    if (
      derivadas.length !== imageIds.length ||
      derivadas.some(id => (datosDe(id)?.length ?? 0) < pixeles)
    ) {
      segmentationService.remove(segmentationId);
      avisar('error', 'No se pudo preparar la máscara sobre esta serie.');
      return;
    }

    const sesion: Sesion = {
      segmentationId,
      url,
      anotador,
      objectUIDs,
      derivadas,
      filas,
      columnas,
      segundos: previa?.segundos ?? 0,
      ultimoCambio: null,
      sucio: false,
      guardado: previa?.guardado ? { estado: previa.estado, fecha: previa.guardado } : null,
      firma: firmar(enOrden(previa?.cortes ?? [], objectUIDs)),
      error: '',
      enviando: false,
      origen: previa?.origen ?? 'manual',
      cargando: true,
      oyentes: new Set(),
    };
    SESIONES.set(segmentationId, sesion);
    escuchar();

    if (previa) {
      const lugar = new Map(objectUIDs.map((uid, k) => [uid, k]));
      for (const corte of previa.cortes) {
        const voxeles = (cache.getImage(derivadas[lugar.get(corte.objectUID) as number]) as any)
          .voxelManager;
        const destino = voxeles.getScalarData();
        decodificarCorte(corte.rle, destino);
        voxeles.setScalarData(destino);
      }
      cstSegmentation.triggerSegmentationEvents.triggerSegmentationDataModified(segmentationId);
    }
    await segmentationService.addSegmentationRepresentation(viewportId, {
      segmentationId,
      type: csToolsEnums.SegmentationRepresentations.Labelmap,
    });
    for (const s of SEGMENTOS) {
      segmentationService.setSegmentColor(viewportId, segmentationId, s.indice, s.color);
    }
    try {
      segmentationService.setActiveSegmentation(viewportId, segmentationId);
      segmentationService.setActiveSegment(segmentationId, 2);
    } catch {
      // se elige a mano en el panel
    }
    sesion.cargando = false;

    // 3. El pincel listo, del tamaño del cartílago, y el panel de segmentación a la vista.
    try {
      commandsManager?.runCommand('setToolActive', { toolName: 'CircularBrush' });
      commandsManager?.runCommand('setBrushSize', { value: RADIO_PINCEL_MM });
      panelService?.activatePanel?.(PANEL, true);
    } catch {
      // se elige a mano en el panel
    }

    mostrarCuadro(sesion, servicios, avisar);
    avisar(
      'info',
      previa
        ? `Se cargó tu ${previa.estado === 'aprobada' ? 'máscara aprobada' : 'borrador'} de esta serie.`
        : 'Máscara en blanco lista: elige el cartílago y dibuja con el pincel.'
    );
  } catch (e) {
    console.warn('[toth-ia] cartílago: no se pudo iniciar la anotación', e);
    avisar('error', 'No se pudo iniciar la anotación en esta serie.');
  } finally {
    enCurso = false;
  }
}
