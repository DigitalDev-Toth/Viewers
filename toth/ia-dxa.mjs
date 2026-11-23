/**
 * «Medir IA» en un estudio de densitometría ósea (DXA): el borrador del
 * informe, para la extensión toth-ia. No hay modelo que mire imágenes: el
 * servicio lee lo que mandó el densitómetro, aplica las reglas de ISCD en
 * código y redacta con una plantilla fija
 * (iaTunning/scripts/servicio_dxa.py). El navegador pide
 *
 *   /api/ia/dxa?client=&studyUID=&partes=<tipo>:<seriesUID>:<objectUID>,…[&sexo=F|M]
 *
 * con una parte por cada cosa que hay que leer (hasta 8, todas del mismo
 * tipo, separadas por coma en un solo parámetro: la compuerta de /api rechaza
 * las claves repetidas):
 *
 *   jpeg   una página de resultados guardada como imagen (csf): este proceso
 *          baja del relay su JPEG a tamaño completo, el mismo con que se midió
 *          el lector, y el servicio la lee con OCR.
 *   dicom  un objeto DICOM SR de un GE Lunar (Radymed): se baja tal cual
 *          (application/dicom); los valores vienen estructurados.
 *
 * y las reenvía todas juntas en UNA petición: el cuerpo son las partes una
 * detrás de otra y la query `partes=<tipo>:<bytes>,…` dice dónde cortar. Van
 * juntas porque el borrador necesita el estudio entero (columna y caderas) y
 * así el texto leído de una página, que trae el nombre del paciente, no sale
 * del servicio. Por el túnel del relay una petición admite 3 MB; un estudio de
 * csf pesa 0,7–1,5 MB en JPEG. Cada SR del GE Lunar pesa 1,17 MB, casi todo un
 * bloque privado con los datos crudos del barrido que el servicio no lee: se
 * quita antes de mandarlo (ver `sinDatosCrudos`) y el SR queda en unos 3 kB.
 *
 * `sexo` es el de los metadatos del visor: el servicio lo cruza con lo que lee
 * de la página.
 *
 *   IA_DXA_URL    sin ella la ruta responde 503. En desarrollo, el servicio
 *                 directo: http://127.0.0.1:8097/ia/dxa. En producción, el
 *                 túnel del relay (<relay>/ia/dxa?client=<nodo>; mientras el
 *                 relay desplegado no tenga esa ruta,
 *                 <relay>/ia/pierna?client=<nodo>&ia=dxa, como la columna:
 *                 ver extensions/toth-ia/README.md).
 *   IA_DXA_TOKEN  Bearer para ese servicio, como IA_PIERNA_TOKEN.
 */

export const MAX_PARTES = 8;
export const MAX_BYTES_RELAY = 3000000; // RELAY_PIERNA_MAX_BYTES en dicom-relay/main.py
const MAX_BYTES = 16 * 1024 * 1024;
const UID_RE = /^[0-9.]{1,64}$/;
const CLIENT_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TIPOS = { jpeg: 'image/jpeg', dicom: 'application/dicom' };

/**
 * Valida la query. Devuelve `{ pedido }` o `{ status, message }`: lo que llega
 * acá termina en URLs del relay, así que nada pasa sin forma conocida.
 */
export function parsePedidoDxa(params) {
  const pedido = {
    client: params.get('client') ?? '',
    studyUID: params.get('studyUID') ?? '',
    sexo: params.get('sexo') ?? '',
    partes: [],
  };
  if (!CLIENT_RE.test(pedido.client)) {
    return { status: 400, message: 'client inválido' };
  }
  if (!UID_RE.test(pedido.studyUID)) {
    return { status: 400, message: 'studyUID inválido' };
  }
  if (!/^[FM]?$/.test(pedido.sexo)) {
    return { status: 400, message: 'sexo inválido' };
  }
  const crudas = (params.get('partes') ?? '').split(',');
  if (crudas.length > MAX_PARTES) {
    return { status: 400, message: 'partes inválidas' };
  }
  for (const cruda of crudas) {
    const [tipo, seriesUID, objectUID, ...resto] = cruda.split(':');
    if (
      !Object.hasOwn(TIPOS, tipo) ||
      !UID_RE.test(seriesUID ?? '') ||
      !UID_RE.test(objectUID ?? '') ||
      resto.length
    ) {
      return { status: 400, message: 'parte inválida' };
    }
    pedido.partes.push({ tipo, seriesUID, objectUID });
  }
  if (new Set(pedido.partes.map(p => p.tipo)).size !== 1) {
    return { status: 400, message: 'las partes deben ser todas del mismo tipo' };
  }
  if (new Set(pedido.partes.map(p => p.objectUID)).size !== pedido.partes.length) {
    return { status: 400, message: 'parte repetida' };
  }
  return { pedido };
}

/** La ruta /wado de una parte: el JPEG a tamaño completo o el objeto guardado. */
export function wadoParte(pedido, parte) {
  const q = new URLSearchParams({
    requestType: 'WADO',
    client: pedido.client,
    studyUID: pedido.studyUID,
    seriesUID: parte.seriesUID,
    objectUID: parte.objectUID,
    contentType: TIPOS[parte.tipo],
  });
  return `/wado?${q}`;
}

/**
 * La URL del servicio: dónde cortar el cuerpo, y el centro y el estudio, que
 * el servicio anota con cada borrador. Conserva la query que traiga la base:
 * el `client` del túnel es el nodo del relay, por eso el centro va aparte.
 */
export function urlServicioDxa(base, pedido, tamanos) {
  const url = new URL(base);
  url.searchParams.set('centro', pedido.client);
  url.searchParams.set('studyUID', pedido.studyUID);
  url.searchParams.set('partes', pedido.partes.map((p, i) => `${p.tipo}:${tamanos[i]}`).join(','));
  if (pedido.sexo) {
    url.searchParams.set('sexo', pedido.sexo);
  }
  return url.toString();
}

const falla = (status, motivo) => ({ status, body: { ok: false, motivo } });

/**
 * Elementos privados de primer nivel más grandes que esto no viajan al
 * servicio. El GE Lunar de Radymed guarda en (7003,1002) «GEMS_LUNAR_RAW» los
 * datos crudos del barrido: 1,16 MB por SR, y con tres barridos el estudio no
 * cabía en una petición del túnel (visto el 2026-11-23). El servicio lee el XML
 * de ImageComments (0020,4000), el árbol del SR y la cabecera, todos públicos.
 */
export const UMBRAL_PRIVADO = 64 * 1024;
const VR_LARGO_4 = new Set([
  'OB',
  'OD',
  'OF',
  'OL',
  'OV',
  'OW',
  'SQ',
  'SV',
  'UC',
  'UN',
  'UR',
  'UT',
  'UV',
]);
const INDEFINIDO = 0xffffffff;
const IMPLICITA = '1.2.840.10008.1.2';
const EXPLICITA = '1.2.840.10008.1.2.1';

class DicomIlegible extends Error {}

function etiquetaEn(b, pos) {
  if (pos + 8 > b.length) {
    throw new DicomIlegible('se acabó el objeto');
  }
  return [b.readUInt16LE(pos), b.readUInt16LE(pos + 2)];
}

/** Un elemento en `pos`: dónde empieza su valor y dónde termina. */
function leerElemento(b, pos, explicita) {
  const [grupo] = etiquetaEn(b, pos);
  let cabecera = 8;
  let largo;
  let anidadaExplicita = explicita;
  if (grupo !== 0xfffe && explicita) {
    const vr = b.toString('latin1', pos + 4, pos + 6);
    if (!/^[A-Z]{2}$/.test(vr)) {
      throw new DicomIlegible('VR inválida');
    }
    if (VR_LARGO_4.has(vr)) {
      if (pos + 12 > b.length) {
        throw new DicomIlegible('se acabó el objeto');
      }
      cabecera = 12;
      largo = b.readUInt32LE(pos + 8);
      // Un UN de largo indefinido es una secuencia codificada en implícita (PS3.5 §6.2.2).
      anidadaExplicita = vr !== 'UN';
    } else {
      largo = b.readUInt16LE(pos + 6);
    }
  } else {
    largo = b.readUInt32LE(pos + 4);
  }
  const valor = pos + cabecera;
  const fin = largo === INDEFINIDO ? finSecuencia(b, valor, anidadaExplicita) : valor + largo;
  if (fin > b.length) {
    throw new DicomIlegible('un elemento pasa del final');
  }
  return { valor, fin };
}

/** Dónde termina una secuencia de largo indefinido que empieza en `pos`. */
function finSecuencia(b, pos, explicita) {
  for (;;) {
    const [grupo, elemento] = etiquetaEn(b, pos);
    const largo = b.readUInt32LE(pos + 4);
    if (grupo === 0xfffe && elemento === 0xe0dd) {
      return pos + 8;
    }
    if (grupo !== 0xfffe || elemento !== 0xe000) {
      throw new DicomIlegible('se esperaba un ítem');
    }
    if (largo !== INDEFINIDO) {
      pos += 8 + largo;
      continue;
    }
    pos += 8;
    for (;;) {
      const [g, e] = etiquetaEn(b, pos);
      if (g === 0xfffe && e === 0xe00d) {
        pos += 8;
        break;
      }
      pos = leerElemento(b, pos, explicita).fin;
    }
  }
}

/**
 * El objeto DICOM sin sus elementos privados de primer nivel de más de
 * `umbral` bytes; lo demás, byte a byte igual. Lo que no sea DICOM Part 10 en
 * Little Endian (implícita o explícita), o no se pueda recorrer, sale tal cual:
 * el servicio decide qué hacer con eso.
 */
export function sinDatosCrudos(datos, umbral = UMBRAL_PRIVADO) {
  if (datos.length < 140 || datos.toString('latin1', 128, 132) !== 'DICM') {
    return datos;
  }
  try {
    let pos = 132;
    let sintaxis = '';
    while (pos + 8 <= datos.length && datos.readUInt16LE(pos) === 0x0002) {
      const e = leerElemento(datos, pos, true);
      if (datos.readUInt16LE(pos + 2) === 0x0010) {
        sintaxis = datos.toString('latin1', e.valor, e.fin).replace(/[\0 ]+$/, '');
      }
      pos = e.fin;
    }
    if (sintaxis !== IMPLICITA && sintaxis !== EXPLICITA) {
      return datos;
    }
    const trozos = [];
    let desde = 0;
    while (pos + 8 <= datos.length) {
      const grupo = datos.readUInt16LE(pos);
      const { fin } = leerElemento(datos, pos, sintaxis === EXPLICITA);
      if (grupo % 2 === 1 && fin - pos > umbral) {
        trozos.push(datos.subarray(desde, pos));
        desde = fin;
      }
      pos = fin;
    }
    if (!trozos.length) {
      return datos;
    }
    trozos.push(datos.subarray(desde));
    return Buffer.concat(trozos);
  } catch (err) {
    if (err instanceof DicomIlegible || err instanceof RangeError) {
      return datos;
    }
    throw err;
  }
}

/** Baja una parte del relay: `{ datos }` o `{ status, body }` si falló. */
async function bajarParte(pedido, parte, { relayBase, relayToken, fetchImpl, timeoutMs }) {
  try {
    const r = await fetchImpl(new URL(wadoParte(pedido, parte), relayBase), {
      headers: relayToken ? { authorization: `Bearer ${relayToken}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 404) {
      return falla(404, 'una parte del estudio no está en el centro');
    }
    const tipo = r.headers.get('content-type') ?? '';
    const esperado =
      parte.tipo === 'jpeg' ? tipo.startsWith('image/') : tipo.startsWith('application/dicom');
    if (!r.ok || !esperado) {
      return falla(502, `el relay respondió ${r.status} al pedir el estudio`);
    }
    const datos = Buffer.from(await r.arrayBuffer());
    return { datos: parte.tipo === 'dicom' ? sinDatosCrudos(datos) : datos };
  } catch (err) {
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'relay inalcanzable');
  }
}

/**
 * Baja las partes y pide el borrador. Devuelve `{ status, body }` para el
 * navegador: 200 con el borrador (o con los motivos por los que no hay), 422
 * si en el estudio no hay nada de densitometría que leer, 404 si falta una
 * parte, 502/503/504 si falla algo del camino. `fetchImpl` es para los tests.
 */
export async function informarDxa(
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
    return falla(503, 'el informe de densitometría no está configurado en este visor');
  }
  const camino = { relayBase, relayToken, fetchImpl, timeoutMs };
  const bajadas = await Promise.all(pedido.partes.map(p => bajarParte(pedido, p, camino)));
  const fallida = bajadas.find(b => !b.datos);
  if (fallida) {
    return fallida;
  }
  const partes = bajadas.map(b => b.datos);
  if (partes.some(p => p.length === 0)) {
    return falla(502, 'el centro entregó una parte vacía');
  }
  const total = partes.reduce((n, p) => n + p.length, 0);
  if (total > Math.min(maxBytesRelay, MAX_BYTES)) {
    return falla(502, 'el estudio es demasiado grande para leerlo de una vez');
  }

  try {
    const s = await fetchImpl(
      urlServicioDxa(
        iaUrl,
        pedido,
        partes.map(p => p.length)
      ),
      {
        method: 'POST',
        headers: {
          'content-type': TIPOS[pedido.partes[0].tipo],
          ...(iaToken && { authorization: `Bearer ${iaToken}` }),
        },
        body: Buffer.concat(partes),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    let body;
    try {
      body = await s.json();
    } catch {
      return falla(502, 'respuesta inválida del servicio de IA');
    }
    // 200 y 422 son respuestas del servicio; lo demás (clave, caída) es del camino.
    if (s.status === 200 || s.status === 422) {
      return { status: s.status, body };
    }
    return falla(502, `el servicio de IA respondió ${s.status}`);
  } catch (err) {
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'servicio de IA inalcanzable');
  }
}

/** Configuración desde el entorno del proceso. */
export function configIaDxa(env = process.env) {
  return { iaUrl: env.IA_DXA_URL ?? '', iaToken: env.IA_DXA_TOKEN ?? '' };
}
