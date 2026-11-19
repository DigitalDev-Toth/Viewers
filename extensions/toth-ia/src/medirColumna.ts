/**
 * «Medir IA» en una placa alta: si es una columna completa de frente, deja el
 * ángulo de Cobb de cada curva (herramienta Cobb, editable), las vértebras que
 * vio el modelo dibujadas tenues con su nombre y una flecha «L5» que el
 * radiólogo arrastra a la L5 real; si no, mide la pierna como siempre.
 *
 * Qué es la imagen no se puede saber antes de mirarla: una columna y una
 * telerradiografía de EEII tienen la misma forma, y en csf muchas piernas
 * vienen rotuladas con el protocolo de columna. Por eso se piden las dos
 * mediciones a la vez y manda la columna: el modelo de vértebras sólo responde
 * cuando ve doce o más en fila, que en una pierna no pasa.
 *
 * Ver `columna.ts` para los nombres y los textos, `vertebras.ts` para el
 * dibujo y `toth/ia-columna.mjs` para el servidor.
 */

import { Enums as csEnums, metaData, utilities as csUtils, type Types } from '@cornerstonejs/core';
import { ArrowAnnotateTool, CobbAngleTool, ToolGroupManager } from '@cornerstonejs/tools';

import {
  ETIQUETA_L5,
  PREFIJOS_COLUMNA,
  avisoColumna,
  etiquetaCobb,
  flechaL5,
  motivoColumna,
  textoCobb,
  type RespuestaColumna,
} from './columna';
import { seguirAngulo } from './correcciones';
import { caderaDeLaIzquierda, urlMedicion, type Punto } from './medicion';
import { agregarAngulo, borrarAnteriores, orientacion } from './medirIndiceAcetabular';
import { medirPierna } from './medirPierna';
import { pedir } from './pedir';
import { columnaDe, fijarColumna, instalarVertebras, l5De } from './vertebras';

const TITULO = 'Medir IA';
const ENVUELTO = Symbol('toth-ia-columna');

/**
 * PatientOrientation del archivo. Cornerstone 5 ya no deja el archivo en la
 * caché que lee `orientacion` (lo guarda «naturalizado» en los metadatos), así
 * que se busca también ahí. Sin el dato no se supone nada: la convexidad se
 * nombra por el lado de la imagen.
 */
function orientacionDelArchivo(imageId: string): string | undefined {
  const delArchivo = orientacion(imageId);
  if (delArchivo) {
    return delArchivo;
  }
  const modulo =
    (csEnums as unknown as { MetadataModules?: { NATURALIZED?: string } }).MetadataModules
      ?.NATURALIZED ?? 'naturalized';
  const valor = metaData.get(modulo, imageId)?.PatientOrientation;
  if (Array.isArray(valor) && valor.length) {
    return valor.join('\\');
  }
  return typeof valor === 'string' && valor.trim() ? valor : undefined;
}

/** El texto de un Cobb de columna («Cobb 24°», «T7–L4», «convexidad derecha»), o null si la anotación no es de la IA. */
function textoDeCobb(data, targetId: unknown): string[] | null {
  if (data?.ia?.medida !== 'cobb' || typeof targetId !== 'string') {
    return null;
  }
  const angulo = data.cachedStats?.[targetId]?.angle;
  const puntos = data.handles?.points;
  const imageId = targetId.startsWith('imageId:') ? targetId.slice('imageId:'.length) : '';
  if (typeof angulo !== 'number' || !Array.isArray(puntos) || puntos.length !== 4 || !imageId) {
    return null;
  }
  const lineas = puntos.map(p => {
    const [x, y] = csUtils.worldToImageCoords(imageId, p as Types.Point3);
    return [x - 0.5, y - 0.5] as Punto;
  });
  const e = columnaDe(imageId);
  return textoCobb(angulo, lineas, e?.vertebras ?? null, l5De(imageId), e?.izquierda ?? null);
}

/** Que Cobb escriba, en los de la columna, entre qué vértebras va y hacia dónde es la curva. Lo demás no cambia. */
function instalarTextoCobb() {
  for (const grupo of ToolGroupManager.getAllToolGroups()) {
    const herramienta = grupo.getToolInstance(CobbAngleTool.toolName) as
      | { configuration?: { getTextLines?: (...args: unknown[]) => unknown } }
      | undefined;
    const config = herramienta?.configuration;
    if (!config?.getTextLines || config.getTextLines[ENVUELTO]) {
      continue;
    }
    const original = config.getTextLines;
    const envuelta = (data, targetId) => textoDeCobb(data, targetId) ?? original(data, targetId);
    envuelta[ENVUELTO] = true;
    config.getTextLines = envuelta;
  }
}

function dibujarColumna(
  viewportId: string,
  viewport,
  imageId: string,
  url: string,
  cuerpo: RespuestaColumna
) {
  instalarTextoCobb();
  instalarVertebras();
  // Sobre la imagen que se midió, aunque el cuadro haya avanzado mientras tanto.
  borrarAnteriores(imageId, PREFIJOS_COLUMNA);
  const lado = orientacionDelArchivo(imageId);
  const estado = fijarColumna(imageId, {
    vertebras: cuerpo.vertebras,
    l5: cuerpo.l5,
    izquierda: lado ? caderaDeLaIzquierda(lado) : null,
  });
  // El servicio da el centro del primer píxel como (0, 0); Cornerstone, su esquina.
  const aMundo = ([x, y]: Punto) => csUtils.imageToWorldCoords(imageId, [x + 0.5, y + 0.5]);
  const modelo = String(cuerpo.modelo ?? '');
  for (const c of cuerpo.curvas ?? []) {
    const uid = agregarAngulo(
      viewportId,
      imageId,
      c.lineas.map(aMundo),
      etiquetaCobb(c.curva),
      { ia: { medida: 'cobb', curva: c.curva } },
      { herramienta: CobbAngleTool, texto: aMundo(c.texto) }
    );
    seguirAngulo(uid, {
      url,
      imageId,
      campos: { medida: 'cobb', curva: c.curva },
      modelo,
      puntosIa: c.lineas,
    });
  }
  const l5 = cuerpo.vertebras[cuerpo.l5];
  if (l5) {
    const flecha = flechaL5(l5);
    estado.flecha = agregarAngulo(
      viewportId,
      imageId,
      flecha.map(aMundo),
      ETIQUETA_L5,
      { text: ETIQUETA_L5, ia: { medida: 'l5' } },
      { herramienta: ArrowAnnotateTool }
    );
    seguirAngulo(estado.flecha, {
      url,
      imageId,
      campos: { medida: 'l5' },
      modelo,
      puntosIa: flecha,
    });
  }
  viewport.render();
}

export async function medirAlta({ servicesManager }) {
  const { viewportGridService, cornerstoneViewportService, uiNotificationService } =
    servicesManager.services;
  const avisar = (type: 'info' | 'success' | 'warning' | 'error', message: string) =>
    uiNotificationService.show({
      title: TITULO,
      message,
      type,
      duration: type === 'error' || type === 'warning' ? 7000 : 6000,
    });

  const viewportId = viewportGridService.getActiveViewportId();
  const viewport = cornerstoneViewportService.getCornerstoneViewport(viewportId);
  const imageId: string | undefined = viewport?.getCurrentImageId?.();
  const instancia = imageId ? metaData.get('instance', imageId) : undefined;
  const urlColumna = urlMedicion(imageId, instancia, 'columna');
  const urlPierna = urlMedicion(imageId, instancia, 'pierna');
  if (!imageId || !urlColumna || !urlPierna) {
    // Sin imagen o sin URL: la pierna da el aviso de siempre.
    return medirPierna({ servicesManager });
  }

  avisar('info', 'Midiendo…');
  const pierna = pedir(urlPierna); // a la vez: si no es una columna, ya viene en camino
  const columna = await pedir(urlColumna);
  // Que sea de verdad una respuesta de columna: mientras viaje por la ruta de la pierna (cloudbuild.yaml), un
  // nodo con el conector viejo la mediría como pierna y respondería 200 con otra forma.
  const esColumna =
    columna.respuesta?.ok &&
    columna.cuerpo?.ok &&
    Array.isArray(columna.cuerpo.vertebras) &&
    Array.isArray(columna.cuerpo.curvas);
  if (esColumna) {
    const cuerpo = columna.cuerpo as RespuestaColumna;
    dibujarColumna(viewportId, viewport, imageId, urlColumna, cuerpo);
    const { tipo, mensaje } = avisoColumna(cuerpo);
    avisar(tipo, mensaje);
    return;
  }
  return medirPierna({
    servicesManager,
    previo: {
      viewportId,
      imageId,
      url: urlPierna,
      pedido: pierna,
      motivoColumna: columna.respuesta?.status === 422 ? motivoColumna(columna.cuerpo) : '',
    },
  });
}
