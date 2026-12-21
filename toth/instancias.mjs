/**
 * Qué imágenes puede pedir un enlace para compartir: las de SU estudio.
 *
 * La compuerta (api-gate.mjs) compara el studyUID de la query con el del
 * token, pero el nodo de la clínica buscaba la instancia sólo por objectUID:
 * con un enlace al estudio A y el seriesUID/objectUID de B salían los píxeles
 * de B, o el DICOM entero con los datos de otro paciente. Lo mismo las rutas
 * de IA, que bajan del relay las instancias que les nombran. dicom-index ya
 * compara estudio y serie, pero cada clínica tiene su nodo y se actualizan de
 * a uno; esto cierra el agujero para todos los centros desde acá.
 *
 * Lo permitido es lo que trae el manifiesto del estudio, que es exactamente lo
 * que el visor puede pedir. Se guarda un rato (el visor pide cientos de
 * imágenes del mismo estudio seguidas) y se vuelve a pedir si llega un objeto
 * que no está: un estudio puede seguir recibiendo imágenes mientras se mira.
 *
 * Con el token de sesión no se mira nada de esto: autoriza a todo el centro a
 * propósito, así que una serie de otro estudio no le abre nada que no tenga.
 */

import { parsePedido } from './ia-caderas.mjs';
import { parsePedidoColumna } from './ia-columna.mjs';
import { parsePedidoDxa } from './ia-dxa.mjs';
import { parsePedidoEdadOsea } from './ia-edadosea.mjs';
import { parsePedidoMama } from './ia-mama.mjs';
import { parsePedidoPierna } from './ia-pierna.mjs';

const clave = (seriesUID, objectUID) => `${seriesUID}\n${objectUID}`;

const deUno = pedido => (pedido ? [[pedido.seriesUID, pedido.objectUID]] : []);
const deVarias = partes => partes.map(p => [p.seriesUID, p.objectUID]);

// Las de IA se leen con el mismo parser que usa su handler, no con uno propio:
// dos lecturas distintas de la misma query son justo por donde se cuela un
// pedido. Si el parser lo rechaza, el handler responde 400 sin bajar nada.
const PEDIDAS = {
  '/wado': params => [[params.get('seriesUID') ?? '', params.get('objectUID') ?? '']],
  '/ia/caderas': params => deUno(parsePedido(params).pedido),
  '/ia/pierna': params => deUno(parsePedidoPierna(params).pedido),
  '/ia/columna': params => deUno(parsePedidoColumna(params).pedido),
  '/ia/edadosea': params => deUno(parsePedidoEdadOsea(params).pedido),
  '/ia/dxa': params => deVarias(parsePedidoDxa(params).pedido?.partes ?? []),
  // La previa es de otro estudio, que un enlace para compartir no autoriza: la
  // compuerta ya la rechaza, y si llegara, acá no estaría en el manifiesto.
  '/ia/mama': params => {
    const pedido = parsePedidoMama(params).pedido;
    return pedido ? deVarias([...pedido.vistas, ...pedido.previa]) : [];
  },
};

/**
 * Los pares `[seriesUID, objectUID]` que la petición va a bajar del relay, o
 * null si la ruta no baja instancias sueltas (el manifiesto, las correcciones).
 */
export function instanciasPedidas(apiPath, params) {
  return PEDIDAS[apiPath]?.(params) ?? null;
}

/** Las instancias de un manifiesto de dicom-index (DicomJSON), como claves. */
export function instanciasDelManifiesto(manifiesto, studyUID) {
  const pares = new Set();
  for (const estudio of manifiesto?.studies ?? []) {
    if (estudio?.StudyInstanceUID !== studyUID) {
      continue;
    }
    for (const serie of estudio.series ?? []) {
      for (const instancia of serie?.instances ?? []) {
        const objectUID = instancia?.metadata?.SOPInstanceUID;
        if (typeof serie.SeriesInstanceUID === 'string' && typeof objectUID === 'string') {
          pares.add(clave(serie.SeriesInstanceUID, objectUID));
        }
      }
    }
  }
  return pares;
}

/**
 * @param bajarManifiesto  (client, studyUID) => Promise<manifiesto>
 * @param vigenciaMs       cuánto se usa un manifiesto antes de volver a pedirlo
 * @param refrescoMs       antigüedad mínima para volver a pedirlo porque falta
 *                         un objeto (así un pedido ajeno repetido no lo baja
 *                         una y otra vez)
 * @param maxEstudios      cuántos estudios se recuerdan; se olvida el más viejo
 */
export function crearRegistroDeEstudios({
  bajarManifiesto,
  vigenciaMs = 15 * 60_000,
  refrescoMs = 30_000,
  maxEstudios = 200,
  ahora = Date.now,
}) {
  const estudios = new Map();

  function guardar(k, pares) {
    const entrada = { desde: ahora(), pares };
    estudios.delete(k);
    estudios.set(k, entrada);
    while (estudios.size > maxEstudios) {
      estudios.delete(estudios.keys().next().value);
    }
    return entrada;
  }

  function cargar(client, studyUID) {
    const k = clave(client, studyUID);
    const pares = Promise.resolve()
      .then(() => bajarManifiesto(client, studyUID))
      .then(manifiesto => instanciasDelManifiesto(manifiesto, studyUID));
    const entrada = guardar(k, pares);
    // Un manifiesto que no llegó no se recuerda: el próximo pedido lo reintenta.
    pares.catch(() => {
      if (estudios.get(k) === entrada) {
        estudios.delete(k);
      }
    });
    return entrada;
  }

  /** El manifiesto que acaba de pasar hacia el visor: ahorra pedirlo de nuevo. */
  function sembrar(client, studyUID, manifiesto) {
    guardar(clave(client, studyUID), Promise.resolve(instanciasDelManifiesto(manifiesto, studyUID)));
  }

  /**
   * ¿Están todos los pares en el manifiesto del estudio? Lanza si el
   * manifiesto no se pudo bajar: quien llama decide qué responder.
   */
  async function autoriza(client, studyUID, pedidas) {
    const k = clave(client, studyUID);
    let entrada = estudios.get(k);
    if (!entrada || ahora() - entrada.desde > vigenciaMs) {
      entrada = cargar(client, studyUID);
    }
    const estan = pares => pedidas.every(([s, o]) => pares.has(clave(s, o)));
    if (estan(await entrada.pares)) {
      return true;
    }
    if (ahora() - entrada.desde < refrescoMs) {
      return false;
    }
    // Puede que otro pedido ya lo esté volviendo a bajar: se espera ese.
    const actual = estudios.get(k);
    const nueva = actual && actual !== entrada ? actual : cargar(client, studyUID);
    return estan(await nueva.pares);
  }

  return { autoriza, sembrar };
}
