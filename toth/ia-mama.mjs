/**
 * «Medir IA» en una mamografía: densidad A–D, hallazgos (masa y
 * calcificaciones) en cada vista y lo nuevo respecto de una previa, para la
 * extensión toth-ia. Los modelos están en iaTunning/scripts/servicio_mama.py.
 * El navegador pide
 *
 *   /api/ia/mama?client=&studyUID=&vistas=<vista>:<serie>:<objeto>:<columnas>,…
 *               [&previaUID=&previa=<vista>:<serie>:<objeto>:<columnas>,…]
 *
 * con una parte por proyección (RCC, LCC, RMLO, LMLO; hasta 4 de cada
 * estudio, separadas por coma en un solo parámetro: la compuerta de /api
 * rechaza las claves repetidas). `columnas` son las del DICOM: el JPEG se pide
 * a 1.536 columnas, como las imágenes con que se entrenó y evaluó el modelo
 * (iaTunning/scripts/traer_mama_csf.sh), y nunca más grande que el original.
 *
 * La previa es otro estudio: la compuerta (api-gate.mjs) sólo la deja pasar
 * con un token de sesión (el puesto del radiólogo, que ya ve todo el centro).
 * Un enlace para compartir autoriza un solo estudio y no puede pedir otro por
 * acá.
 *
 * Este proceso baja cada JPEG del relay y los reenvía juntos en UNA petición:
 * el cuerpo son los JPEG uno detrás de otro y la query
 * `partes=<rol><vista>:<bytes>,…` (rol a = actual, p = previa) dice dónde
 * cortar. Por el túnel del relay una petición admite 3 MB; las 8 vistas de csf
 * a 1.536 columnas pesan ~1,3 MB (mediana 163 kB por vista). Si con la previa
 * no cabe, va sin ella y la respuesta lo dice (`previaOmitida`).
 *
 *   IA_MAMA_URL    sin ella la ruta responde 503. En desarrollo, el servicio
 *                  directo: http://127.0.0.1:8099/ia/mama. En producción, el
 *                  túnel del relay; mientras el relay desplegado no tenga
 *                  /ia/mama, <relay>/ia/pierna?client=<nodo>&ia=mama, como la
 *                  columna y la densitometría (ver extensions/toth-ia/README.md).
 *   IA_MAMA_TOKEN  Bearer para ese servicio, como IA_PIERNA_TOKEN.
 */

export const VISTAS = ['RCC', 'LCC', 'RMLO', 'LMLO'];
export const COLUMNAS = 1536;
export const MAX_BYTES_RELAY = 3000000; // RELAY_PIERNA_MAX_BYTES en dicom-relay/main.py
const MAX_BYTES = 16 * 1024 * 1024;
const UID_RE = /^[0-9.]{1,64}$/;
const CLIENT_RE = /^[A-Za-z0-9_-]{1,64}$/;

const falla = (status, motivo) => ({ status, body: { ok: false, motivo } });

/** Las partes de un estudio: `[{ vista, seriesUID, objectUID, columnas }]` o null si algo no tiene forma conocida. */
function partesDe(cruda) {
  const partes = [];
  for (const parte of (cruda ?? '').split(',')) {
    const [vista, seriesUID, objectUID, columnas, ...resto] = parte.split(':');
    if (
      !VISTAS.includes(vista) ||
      !UID_RE.test(seriesUID ?? '') ||
      !UID_RE.test(objectUID ?? '') ||
      !/^[1-9][0-9]{0,4}$/.test(columnas ?? '') ||
      resto.length
    ) {
      return null;
    }
    partes.push({ vista, seriesUID, objectUID, columnas: Number(columnas) });
  }
  if (!partes.length || partes.length > VISTAS.length) {
    return null;
  }
  if (new Set(partes.map(p => p.vista)).size !== partes.length) {
    return null;
  }
  return partes;
}

/**
 * Valida la query. Devuelve `{ pedido }` o `{ status, message }`: lo que llega
 * acá termina en URLs del relay, así que nada pasa sin forma conocida.
 */
export function parsePedidoMama(params) {
  const client = params.get('client') ?? '';
  const studyUID = params.get('studyUID') ?? '';
  const previaUID = params.get('previaUID') ?? '';
  if (!CLIENT_RE.test(client)) {
    return { status: 400, message: 'client inválido' };
  }
  if (!UID_RE.test(studyUID)) {
    return { status: 400, message: 'studyUID inválido' };
  }
  const vistas = partesDe(params.get('vistas'));
  if (!vistas) {
    return { status: 400, message: 'vistas inválidas' };
  }
  let previa = [];
  if (previaUID || params.has('previa')) {
    if (!UID_RE.test(previaUID) || previaUID === studyUID) {
      return { status: 400, message: 'previaUID inválido' };
    }
    previa = partesDe(params.get('previa'));
    if (!previa) {
      return { status: 400, message: 'previa inválida' };
    }
  }
  return { pedido: { client, studyUID, previaUID, vistas, previa } };
}

/** La ruta /wado del JPEG de una parte, a 1.536 columnas como mucho. */
export function wadoMama(client, studyUID, parte) {
  const q = new URLSearchParams({
    requestType: 'WADO',
    client,
    studyUID,
    seriesUID: parte.seriesUID,
    objectUID: parte.objectUID,
    contentType: 'image/jpeg',
  });
  if (parte.columnas > COLUMNAS) {
    q.set('columns', String(COLUMNAS)); // sólo reducir: el relay también agranda
  }
  return `/wado?${q}`;
}

/**
 * La URL del servicio: dónde cortar el cuerpo, y el centro y los estudios, que
 * el servicio anota con cada pedido. Conserva la query que traiga la base: el
 * `client` del túnel es el nodo del relay, por eso el centro va aparte.
 */
export function urlServicioMama(base, pedido, bajadas) {
  const url = new URL(base);
  url.searchParams.set('centro', pedido.client);
  url.searchParams.set('studyUID', pedido.studyUID);
  if (bajadas.some(b => b.rol === 'p')) {
    url.searchParams.set('previaUID', pedido.previaUID);
  }
  url.searchParams.set('partes', bajadas.map(b => `${b.rol}${b.vista}:${b.datos.length}`).join(','));
  return url.toString();
}

/** Baja un JPEG del relay: `{ datos }` o `{ status, body }` si falló. */
async function bajar(ruta, { relayBase, relayToken, fetchImpl, timeoutMs }) {
  try {
    const r = await fetchImpl(new URL(ruta, relayBase), {
      headers: relayToken ? { authorization: `Bearer ${relayToken}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 404) {
      return falla(404, 'una imagen del estudio no está en el centro');
    }
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) {
      return falla(502, `el relay respondió ${r.status} al pedir una imagen`);
    }
    const datos = Buffer.from(await r.arrayBuffer());
    return datos.length ? { datos } : falla(502, 'el centro entregó una imagen vacía');
  } catch (err) {
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'relay inalcanzable');
  }
}

/**
 * Baja las vistas (y las de la previa) y pide el análisis. Devuelve
 * `{ status, body }` para el navegador: 200 con el análisis, 422 si el servicio
 * no pudo leer ninguna vista, 404 si falta una imagen de la actual, 502/503/504
 * si falla algo del camino. Una imagen de la previa que no baja no frena nada:
 * se sigue sin esa vista. `fetchImpl` es para los tests.
 */
export async function analizarMama(
  pedido,
  {
    relayBase,
    relayToken,
    iaUrl,
    iaToken,
    fetchImpl = fetch,
    timeoutMs = 90000,
    maxBytesRelay = MAX_BYTES_RELAY,
  }
) {
  if (!iaUrl) {
    return falla(503, 'el análisis de mamografía no está configurado en este visor');
  }
  const camino = { relayBase, relayToken, fetchImpl, timeoutMs };
  const tareas = [
    ...pedido.vistas.map(p => ({ rol: 'a', vista: p.vista, ruta: wadoMama(pedido.client, pedido.studyUID, p) })),
    ...pedido.previa.map(p => ({ rol: 'p', vista: p.vista, ruta: wadoMama(pedido.client, pedido.previaUID, p) })),
  ];
  const resultados = await Promise.all(tareas.map(t => bajar(t.ruta, camino)));
  const fallaActual = resultados.find((r, i) => !r.datos && tareas[i].rol === 'a');
  if (fallaActual) {
    return fallaActual;
  }
  const actual = tareas
    .map((t, i) => ({ ...t, datos: resultados[i].datos }))
    .filter(b => b.datos && b.rol === 'a');
  const previa = tareas
    .map((t, i) => ({ ...t, datos: resultados[i].datos }))
    .filter(b => b.datos && b.rol === 'p');
  const tope = Math.min(maxBytesRelay, MAX_BYTES);
  const peso = bs => bs.reduce((n, b) => n + b.datos.length, 0);
  if (peso(actual) > tope) {
    return falla(502, 'el estudio es demasiado grande para analizarlo de una vez');
  }
  const conPrevia = previa.length && peso(actual) + peso(previa) <= tope;
  const bajadas = conPrevia ? [...actual, ...previa] : actual;
  const previaOmitida = pedido.previa.length > 0 && !conPrevia;

  try {
    const s = await fetchImpl(urlServicioMama(iaUrl, pedido, bajadas), {
      method: 'POST',
      headers: {
        'content-type': 'image/jpeg',
        ...(iaToken && { authorization: `Bearer ${iaToken}` }),
      },
      body: Buffer.concat(bajadas.map(b => b.datos)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    let body;
    try {
      body = await s.json();
    } catch {
      return falla(502, 'respuesta inválida del servicio de IA');
    }
    // 200 y 422 son respuestas del servicio; lo demás (clave, caída) es del camino.
    if (s.status === 200 || s.status === 422) {
      return { status: s.status, body: previaOmitida && body?.ok ? { ...body, previaOmitida } : body };
    }
    return falla(502, `el servicio de IA respondió ${s.status}`);
  } catch (err) {
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'servicio de IA inalcanzable');
  }
}

/** Configuración desde el entorno del proceso. */
export function configIaMama(env = process.env) {
  return { iaUrl: env.IA_MAMA_URL ?? '', iaToken: env.IA_MAMA_TOKEN ?? '' };
}
