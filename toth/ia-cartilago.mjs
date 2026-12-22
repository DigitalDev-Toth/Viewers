/**
 * Anotación del cartílago de rodilla en la sagital DP con supresión grasa de
 * una resonancia: el radiólogo dibuja la máscara en el visor (extensión
 * toth-ia, anotarCartilago.ts) y este proceso la lleva al servicio que la
 * guarda para entrenar (iaTunning/scripts/servicio_cartilago.py). El navegador
 * pide
 *
 *   POST /api/ia/cartilago?client=&studyUID=&seriesUID=&objectUID=&filas=&columnas=
 *
 * con un cuerpo JSON que dice qué hacer:
 *
 *   { accion: 'cargar', anotador }
 *       → 200 { ok, mascara }: la última máscara guardada de esa serie
 *         (borrador o aprobada), o `mascara: null` si no hay
 *   { accion: 'guardar', version, estado, anotador, cortes, segundos, origen }
 *       → 200 { ok, guardado }: quedó guardada como borrador o como aprobada
 *
 * A diferencia de «Medir IA», acá no se baja ninguna imagen: viajan sólo los
 * identificadores de la serie y la máscara, corte por corte, como tramos
 * `[inicio, largo, etiqueta, …]` (ver cartilago.ts). El servicio vuelve a
 * pedir la serie cuando arma el conjunto de entrenamiento.
 *
 * Todo se rearma campo por campo antes de salir: lo que llega acá termina en
 * un archivo del servidor de modelos.
 *
 * Sólo con el token de sesión del puesto de diagnóstico. Un enlace para
 * compartir un estudio no anota (`autorizaAnotar`).
 *
 *   IA_CARTILAGO_URL    sin ella la ruta responde 503. En desarrollo, el
 *                       servicio en el Mac: http://127.0.0.1:8121/ia/cartilago.
 *                       En producción, el túnel del relay por la ruta que ya
 *                       tiene (<relay>/ia/pierna?client=<nodo>&ia=cartilago:
 *                       ver cloudbuild.yaml).
 *   IA_CARTILAGO_TOKEN  Bearer para ese servicio, como IA_PIERNA_TOKEN.
 */

import { parsePedido, urlServicio } from './ia-caderas.mjs';

/** El relay corta en 3 MB; una máscara de 30 cortes anda por las decenas de kB. */
export const MASCARA_MAX_BYTES = 2_500_000;
export const VERSION_MASCARA = 1;
export const ETIQUETA_MAXIMA = 4;
const CORTES_MAXIMOS = 80;
const LADO_MAXIMO = 2048;
const TRAMOS_MAXIMOS = 400_000;
const SEGUNDOS_MAXIMOS = 24 * 3600;
const RESPUESTA_MAX_BYTES = 8 * 1024 * 1024;

const UID_RE = /^[0-9.]{1,64}$/;
const ANOTADOR_RE = /^[a-z0-9][a-z0-9-]{1,23}$/;
const ORIGEN_RE = /^(manual|modelo:[A-Za-z0-9._-]{1,48})$/;
const ESTADOS = ['borrador', 'aprobada'];

/** El pedido lleva lo mismo que el de una medición; la imagen nombrada es el primer corte de la serie. */
export function parsePedidoCartilago(params) {
  const { pedido, status, message } = parsePedido(params);
  if (!pedido) {
    return { status, message };
  }
  if (pedido.filas > LADO_MAXIMO || pedido.columnas > LADO_MAXIMO) {
    return { status: 400, message: 'la imagen es demasiado grande para anotar' };
  }
  return { pedido };
}

/** Anotar es del puesto de diagnóstico: con un enlace para compartir, no. */
export function autorizaAnotar(claims) {
  return claims?.scope === 'session';
}

/** Tramos `[inicio, largo, etiqueta, …]` ordenados, sin pisarse, dentro del corte y con etiquetas conocidas. */
export function tramosValidos(tramos, pixeles) {
  if (!Array.isArray(tramos) || tramos.length % 3 !== 0) {
    return false;
  }
  let fin = 0;
  for (let k = 0; k < tramos.length; k += 3) {
    const inicio = tramos[k];
    const largo = tramos[k + 1];
    const etiqueta = tramos[k + 2];
    if (
      !Number.isInteger(inicio) ||
      !Number.isInteger(largo) ||
      !Number.isInteger(etiqueta) ||
      inicio < fin ||
      largo < 1 ||
      inicio + largo > pixeles ||
      etiqueta < 1 ||
      etiqueta > ETIQUETA_MAXIMA
    ) {
      return false;
    }
    fin = inicio + largo;
  }
  return true;
}

/**
 * Valida el cuerpo y lo rearma. Devuelve `{ cuerpo }` o `{ status, message }`.
 */
export function parseCuerpoCartilago(pedido, texto) {
  let c;
  try {
    c = JSON.parse(texto);
  } catch {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  if (!ANOTADOR_RE.test(c.anotador ?? '')) {
    return { status: 400, message: 'anotador inválido' };
  }
  if (c.accion === 'cargar') {
    return { cuerpo: { accion: 'cargar', anotador: c.anotador } };
  }
  if (c.accion !== 'guardar') {
    return { status: 400, message: 'accion inválida' };
  }
  if (c.version !== VERSION_MASCARA) {
    return { status: 400, message: 'versión de máscara desconocida' };
  }
  if (!ESTADOS.includes(c.estado)) {
    return { status: 400, message: 'estado inválido' };
  }
  if (!ORIGEN_RE.test(c.origen ?? '')) {
    return { status: 400, message: 'origen inválido' };
  }
  if (!(typeof c.segundos === 'number' && c.segundos >= 0 && c.segundos <= SEGUNDOS_MAXIMOS)) {
    return { status: 400, message: 'segundos inválidos' };
  }
  if (!Array.isArray(c.cortes) || c.cortes.length < 1 || c.cortes.length > CORTES_MAXIMOS) {
    return { status: 400, message: 'cortes inválidos' };
  }
  const pixeles = pedido.filas * pedido.columnas;
  const vistos = new Set();
  let tramos = 0;
  const cortes = [];
  for (const corte of c.cortes) {
    if (!corte || typeof corte !== 'object' || !UID_RE.test(corte.objectUID ?? '')) {
      return { status: 400, message: 'corte sin identificador' };
    }
    if (vistos.has(corte.objectUID)) {
      return { status: 400, message: 'corte repetido' };
    }
    vistos.add(corte.objectUID);
    if (!tramosValidos(corte.rle, pixeles)) {
      return { status: 400, message: 'tramos inválidos' };
    }
    tramos += corte.rle.length / 3;
    if (tramos > TRAMOS_MAXIMOS) {
      return { status: 413, message: 'máscara demasiado detallada' };
    }
    cortes.push({ objectUID: corte.objectUID, rle: corte.rle.slice() });
  }
  // El primer corte de la serie es el que nombra la query (y el que la compuerta autorizó).
  if (!vistos.has(pedido.objectUID)) {
    return { status: 400, message: 'la máscara no es de la serie pedida' };
  }
  return {
    cuerpo: {
      accion: 'guardar',
      version: VERSION_MASCARA,
      estado: c.estado,
      anotador: c.anotador,
      filas: pedido.filas,
      columnas: pedido.columnas,
      cortes,
      segundos: Math.round(c.segundos),
      origen: c.origen,
    },
  };
}

const falla = (status, motivo) => ({ status, body: { ok: false, motivo } });

/**
 * Lleva el pedido al servicio y devuelve `{ status, body }` para el navegador.
 * 200 con lo que respondió el servicio; 403 si no conoce al anotador o el
 * centro no está habilitado y 422 si la máscara no le calza (el motivo viene
 * del servicio); 502/503/504 si falta algo del camino. `fetchImpl` es para los
 * tests.
 */
export async function pedirCartilago(
  pedido,
  cuerpo,
  { iaUrl, iaToken, fetchImpl = fetch, timeoutMs = 20000 }
) {
  if (!iaUrl) {
    return falla(503, 'la anotación de cartílago no está configurada en este visor');
  }
  let r;
  let respuesta;
  try {
    r = await fetchImpl(urlServicio(iaUrl, pedido), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(iaToken && { authorization: `Bearer ${iaToken}` }),
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const texto = await r.text();
    if (texto.length > RESPUESTA_MAX_BYTES) {
      return falla(502, 'el servicio de anotación respondió demasiado');
    }
    respuesta = JSON.parse(texto);
  } catch (err) {
    if (r) {
      return falla(502, `el servicio de anotación respondió ${r.status} sin JSON`);
    }
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'el servicio de anotación no responde');
  }
  if (r.status === 403 || r.status === 422) {
    const motivo = typeof respuesta?.motivo === 'string' ? respuesta.motivo.slice(0, 200) : '';
    return falla(r.status, motivo || 'el servicio de anotación rechazó el pedido');
  }
  if (r.status !== 200 || respuesta?.ok !== true) {
    return falla(502, `el servicio de anotación respondió ${r.status}`);
  }
  if (cuerpo.accion === 'cargar') {
    // La máscara se revisa en el navegador contra la serie abierta (leerMascara).
    return { status: 200, body: { ok: true, mascara: respuesta.mascara ?? null } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      estado: cuerpo.estado,
      guardado: typeof respuesta.guardado === 'string' ? respuesta.guardado.slice(0, 40) : '',
    },
  };
}

/** Configuración desde el entorno del proceso. */
export function configIaCartilago(env = process.env) {
  return { iaUrl: env.IA_CARTILAGO_URL ?? '', iaToken: env.IA_CARTILAGO_TOKEN ?? '' };
}
