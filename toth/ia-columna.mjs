/**
 * «Medir IA» en una placa de columna completa (frontal de pie): el ángulo de
 * Cobb de cada curva y las vértebras que ve el modelo, para la extensión
 * toth-ia. Mismo camino que ia-pierna.mjs: el navegador pide
 *
 *   /api/ia/columna?client=&studyUID=&seriesUID=&objectUID=&filas=&columnas=&mm=&fotometria=
 *
 * y este proceso baja del relay el JPEG de esa instancia y se lo pasa al
 * servicio ia-columna (iaTunning/scripts/servicio_columna.py), que devuelve
 * las vértebras y las líneas de Cobb ya en píxeles del DICOM.
 *
 * El JPEG va como el de la pierna (2.048 columnas, o 1.536 si pasa del tope
 * del relay): son las placas con que se evaluó el modelo
 * (iaTunning/scripts/traer_columna.py). Por eso la bajada y el pedido son los
 * de ia-pierna.mjs, con otro servicio detrás.
 *
 * Las correcciones del radiólogo vuelven por
 *
 *   POST /api/ia/columna/correccion?<la misma query>   cuerpo JSON
 *
 * hacia la misma ruta del servicio, que las distingue por el content-type.
 *
 *   IA_COLUMNA_URL    sin ella la ruta responde 503. En desarrollo, el
 *                     servicio en el Mac o en la LAN:
 *                     http://127.0.0.1:8094/ia/columna. En producción, el
 *                     túnel del relay (<relay>/ia/columna?client=<nodo>; mientras
 *                     el relay desplegado no tenga esa ruta,
 *                     <relay>/ia/pierna?client=<nodo>&ia=columna: ver
 *                     cloudbuild.yaml).
 *   IA_COLUMNA_TOKEN  Bearer para ese servicio, como IA_PIERNA_TOKEN.
 */

import { medirPierna, parsePedidoPierna } from './ia-pierna.mjs';

const ANOTACION_RE = /^[0-9a-f-]{8,64}$/i;
const MODELO_RE = /^[A-Za-z0-9._-]{0,64}$/;
// Un Cobb son dos líneas (4 puntos) y dice de qué curva es; la flecha de L5,
// su punta y su cola (2 puntos).
const PUNTOS_POR_MEDIDA = { cobb: 4, l5: 2 };
const CURVAS = ['principal', 'alta', 'baja'];

/** El pedido lleva lo mismo que el de la pierna (mm incluido). */
export const parsePedidoColumna = parsePedidoPierna;

/**
 * Baja el JPEG y lo mide: `{ status, body }` para el navegador. 200 con las
 * vértebras y las curvas, 422 si el modelo no ve una columna completa de
 * frente (el motivo viene del servicio), y lo demás como en la pierna.
 */
export function medirColumna(pedido, opciones) {
  return medirPierna(pedido, opciones);
}

/** `n` puntos [x, y] con números finitos y razonables para el tamaño del DICOM. */
function puntosDe(valor, n, pedido) {
  const margen = Math.max(pedido.filas, pedido.columnas);
  const dentro = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 2 * margen;
  if (
    !Array.isArray(valor) ||
    valor.length !== n ||
    !valor.every(p => Array.isArray(p) && p.length === 2 && p.every(dentro))
  ) {
    return null;
  }
  return valor.map(p => p.map(v => Math.round(v * 100) / 100));
}

/**
 * Valida una corrección a un Cobb o a la flecha de L5, como
 * parseCorreccionPierna: se rearma campo por campo.
 */
export function parseCorreccionColumna(params, texto) {
  const { pedido, status, message } = parsePedidoColumna(params);
  if (!pedido) {
    return { status, message };
  }
  let c;
  try {
    c = JSON.parse(texto);
  } catch {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  if (!c || typeof c !== 'object') {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  if (!ANOTACION_RE.test(c.anotacion ?? '')) {
    return { status: 400, message: 'anotacion inválida' };
  }
  if (!Object.hasOwn(PUNTOS_POR_MEDIDA, c.medida)) {
    return { status: 400, message: 'medida inválida' };
  }
  const curva = c.medida === 'cobb' ? c.curva : '';
  if (c.medida === 'cobb' ? !CURVAS.includes(curva) : (c.curva ?? '') !== '') {
    return { status: 400, message: 'curva inválida' };
  }
  if (!MODELO_RE.test(c.modelo ?? '')) {
    return { status: 400, message: 'modelo inválido' };
  }
  const puntosIa = puntosDe(c.puntos_ia, PUNTOS_POR_MEDIDA[c.medida], pedido);
  const puntos = puntosDe(c.puntos, PUNTOS_POR_MEDIDA[c.medida], pedido);
  if (!puntosIa || !puntos) {
    return { status: 400, message: 'puntos inválidos' };
  }
  return {
    pedido,
    correccion: {
      centro: pedido.client,
      studyUID: pedido.studyUID,
      seriesUID: pedido.seriesUID,
      objectUID: pedido.objectUID,
      filas: pedido.filas,
      columnas: pedido.columnas,
      anotacion: c.anotacion.toLowerCase(),
      medida: c.medida,
      curva,
      modelo: c.modelo ?? '',
      puntos_ia: puntosIa,
      puntos,
    },
  };
}

/** Configuración desde el entorno del proceso. */
export function configIaColumna(env = process.env) {
  return { iaUrl: env.IA_COLUMNA_URL ?? '', iaToken: env.IA_COLUMNA_TOKEN ?? '' };
}
