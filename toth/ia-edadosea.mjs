/**
 * «Medir IA» en una radiografía de carpo y mano de un niño: la edad ósea
 * estimada, para la extensión toth-ia (ver extensions/toth-ia/README.md). Es
 * un pre-informe: una pre-evaluación no diagnóstica que el radiólogo revisa.
 *
 * Mismo camino que ia-pierna.mjs. El navegador pide
 *
 *   /api/ia/edadosea?client=&studyUID=&seriesUID=&objectUID=&filas=&columnas=&mm=&fotometria=
 *
 * (la misma query que la pierna y la columna) y este proceso:
 *
 *   1. pide al relay el manifiesto del estudio (/study/<studyUID>?client=) y
 *      saca de ahí lo que el servicio necesita además de la imagen: el sexo
 *      (`study.patient_sex`), la edad cronológica en meses, que se calcula acá
 *      con la fecha de nacimiento y la del estudio (`study.patient_birth_date`,
 *      `study.study_date`), y, de la instancia, su tamaño y el del píxel
 *      (`image_rows`, `image_columns`, `pixel_spacing`).
 *      Lo que mande el navegador de tamaño y píxel sólo vale si el índice del
 *      centro no lo trae. Si la instancia no es de ese estudio, no sigue: el
 *      sexo y la edad de un paciente no se cruzan con la placa de otro.
 *   2. baja del relay el JPEG de la placa (hasta 2.048 columnas, como en la
 *      columna) y
 *   3. se lo pasa al servicio de edad ósea con esos datos en la query.
 *
 * El sexo y las fechas no vienen del navegador, y la fecha de nacimiento no
 * sale de este proceso: al servicio va sólo la edad en meses (una fecha de
 * nacimiento en una URL queda en los registros de cada salto) y al navegador
 * tampoco vuelve. La respuesta se rearma campo por campo, con el tipo y el rango
 * de cada uno comprobados (`paraElNavegador`), con lo que el cuadro muestra: la
 * edad ósea, la lámina más cercana y las más probables, la edad cronológica,
 * la diferencia en meses y en desviaciones estándar, las 2 DE para la edad, la
 * incertidumbre, la advertencia, la región analizada y los avisos; más el sexo
 * con que se estimó, que el cuadro tiene que decir. Este proceso no escribe
 * nada de eso en sus registros.
 *
 * La corrección del radiólogo (la edad ósea que deja en el cuadro) vuelve por
 *
 *   POST /api/ia/edadosea/correccion?<la misma query>   cuerpo JSON
 *
 * hacia la misma ruta del servicio, que la distingue por el content-type.
 *
 *   IA_EDADOSEA_URL    sin ella la ruta responde 503. En desarrollo, el
 *                      servicio directo: http://127.0.0.1:8092/ia/edadosea. En
 *                      producción va por el túnel del relay, como las demás:
 *                      <relay>/ia/pierna?client=<nodo>&ia=edadosea (el relay no
 *                      tiene la ruta propia; ver toth/cloudbuild.yaml).
 *   IA_EDADOSEA_TOKEN  Bearer para ese servicio, como IA_PIERNA_TOKEN.
 */

import { medirPierna, parsePedidoPierna } from './ia-pierna.mjs';

export const EDAD_MAX_MESES = 240; // el atlas llega a los 18 o 19 años; holgura para no rechazar de más
const MODELO_RE = /^[A-Za-z0-9._-]{0,64}$/;
const SEXOS = new Set(['F', 'M']);
export const MAX_PROBABLES = 3;
const MAX_AVISOS = 10;
const CRONOLOGICA_MAX_MESES = 1800; // la mano puede ser de un adulto: el servicio lo dice en un aviso

const falla = (status, motivo) => ({ status, body: { ok: false, motivo } });

// El estudio va en la RUTA del manifiesto (/study/<uid>) y no en la query, como en /wado: el patrón de siempre deja
// pasar «..» o «.», que en una ruta cambian a dónde llega la petición. Acá, sólo números separados por un punto.
const UID_EN_RUTA_RE = /^[0-9]+(\.[0-9]+)+$/;

/** El pedido lleva lo mismo que el de la pierna (mm incluido), con el estudio en la forma estricta de un UID. */
export function parsePedidoEdadOsea(params) {
  const r = parsePedidoPierna(params);
  if (r.pedido && !UID_EN_RUTA_RE.test(r.pedido.studyUID)) {
    return { status: 400, message: 'studyUID inválido' };
  }
  return r;
}

/** La ruta del manifiesto del estudio en el relay (el de dicom-index, sin `format=ohif`). */
export function rutaManifiesto(pedido) {
  const q = new URLSearchParams({ client: pedido.client });
  return `/study/${encodeURIComponent(pedido.studyUID)}?${q}`;
}

/**
 * Una fecha del manifiesto («2016-03-04», o ya «20160304») como `AAAAMMDD`, que
 * es como la espera el servicio; '' si no es una fecha de verdad.
 */
export function fechaDicom(valor) {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(String(valor ?? '').trim());
  if (!m) {
    return '';
  }
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  const existe =
    anio >= 1900 &&
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia;
  return existe ? `${m[1]}${m[2]}${m[3]}` : '';
}

/**
 * La edad cronológica en meses, con un decimal, entre dos fechas `AAAAMMDD`
 * (la misma cuenta del servicio: días / 30,4375); null si falta alguna o el
 * estudio es anterior al nacimiento.
 */
export function mesesEntre(nacimiento, fecha) {
  if (!nacimiento || !fecha) {
    return null;
  }
  const dia = s =>
    Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
  const dias = Math.round((dia(fecha) - dia(nacimiento)) / 86_400_000);
  return dias >= 0 ? Math.round((dias / 30.4375) * 10) / 10 : null;
}

/** Las series o instancias del manifiesto, vengan como lista o como objeto por UID. */
const lista = valor =>
  Array.isArray(valor) ? valor : valor && typeof valor === 'object' ? Object.values(valor) : [];

/**
 * Lo que el servicio necesita y está en el manifiesto: el sexo (`F` o `M`; ''
 * si falta o es otro, y entonces el servicio rechaza), la edad cronológica en
 * meses (null si falta una fecha) y el tamaño de la imagen y del píxel.
 * Devuelve null si la instancia pedida no está en ese estudio.
 *
 * El tamaño y el píxel del índice mandan sobre los del navegador; si el índice
 * no los tiene (instancias indexadas sin geometría, CR sin PixelSpacing),
 * quedan los del pedido.
 */
export function datosDelManifiesto(manifiesto, pedido) {
  const serie = lista(manifiesto?.series).find(s => s?.series_iuid === pedido.seriesUID);
  const instancia = lista(serie?.instances).find(i => i?.sop_iuid === pedido.objectUID);
  if (!instancia) {
    return null;
  }
  const estudio = manifiesto.study ?? {};
  const sexo = String(estudio.patient_sex ?? '')
    .trim()
    .toUpperCase();
  const lado = v => (Number.isInteger(v) && v >= 1 && v <= 20000 ? v : null);
  const filas = lado(instancia.image_rows);
  const columnas = lado(instancia.image_columns);
  const delIndice = filas !== null && columnas !== null;
  const paso = Array.isArray(instancia.pixel_spacing) ? instancia.pixel_spacing[0] : null;
  const mm = typeof paso === 'number' && paso > 0.01 && paso <= 2 ? paso : pedido.mm;
  return {
    sexo: SEXOS.has(sexo) ? sexo : '',
    cronologica: mesesEntre(fechaDicom(estudio.patient_birth_date), fechaDicom(estudio.study_date)),
    filas: delIndice ? filas : pedido.filas,
    columnas: delIndice ? columnas : pedido.columnas,
    mm,
  };
}

/**
 * La URL del servicio con el sexo y la edad cronológica en meses. Lo demás (el
 * centro, los UID, el tamaño y el píxel) lo agrega el pedido, como en la
 * pierna. Conserva la query que traiga la base (el `client` del túnel es el
 * nodo del relay, y `ia` su alias), menos lo que es del paciente: ninguna
 * fecha viaja.
 */
export function baseConPaciente(base, datos) {
  const url = new URL(base);
  for (const clave of ['sexo', 'cronologica', 'nacimiento', 'fecha']) {
    url.searchParams.delete(clave);
  }
  if (datos.sexo) {
    url.searchParams.set('sexo', datos.sexo);
  }
  if (typeof datos.cronologica === 'number') {
    url.searchParams.set('cronologica', String(datos.cronologica));
  }
  return url.toString();
}

/** Un texto no vacío, recortado a `max` caracteres; undefined si no es un texto. */
const texto = (valor, max) =>
  typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, max) : undefined;

/** Un número finito entre `min` y `max`; undefined si no lo es. */
const numero = (valor, min, max) =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= min && valor <= max
    ? valor
    : undefined;

const entero = (valor, min, max) => (Number.isInteger(valor) ? numero(valor, min, max) : undefined);

/** Las láminas más probables: hasta tres, cada una con su edad en meses enteros y su probabilidad entre 0 y 1. */
function probablesDe(valor) {
  if (!Array.isArray(valor)) {
    return undefined;
  }
  const probables = [];
  for (const p of valor) {
    const laminaMeses = entero(p?.lamina_meses, 0, EDAD_MAX_MESES);
    const probabilidad = numero(p?.probabilidad, 0, 1);
    if (laminaMeses === undefined || probabilidad === undefined) {
      continue;
    }
    const lamina = texto(p.lamina, 60);
    probables.push({ lamina_meses: laminaMeses, ...(lamina && { lamina }), probabilidad });
    if (probables.length === MAX_PROBABLES) {
      break;
    }
  }
  return probables;
}

/** [x0, y0, x1, y1] en píxeles del DICOM. */
function regionDe(valor) {
  const ok =
    Array.isArray(valor) &&
    valor.length === 4 &&
    valor.every(v => numero(v, -1e5, 1e5) !== undefined);
  return ok ? [...valor] : undefined;
}

/**
 * Los campos de un 200 del servicio que el navegador recibe, cada uno con su
 * tipo y su rango: lo que no calza no pasa, y lo que no está acá tampoco. La
 * edad ósea es lo único obligatorio (sin ella devuelve null). Los textos van
 * recortados; el del informe, además, a tres líneas.
 */
export function camposRespuesta(body) {
  const edadOsea = numero(body?.edad_osea_meses, 0, EDAD_MAX_MESES);
  if (edadOsea === undefined) {
    return null;
  }
  const informe = texto(body.informe, 600)
    ?.split('\n')
    .map(linea => linea.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 3)
    .join('\n');
  const avisos = Array.isArray(body.avisos)
    ? body.avisos
        .map(a => texto(a, 300))
        .filter(Boolean)
        .slice(0, MAX_AVISOS)
    : undefined;
  const campos = {
    modelo: texto(body.modelo, 64),
    licencia: texto(body.licencia, 200),
    edad_osea_meses: edadOsea,
    edad_osea: texto(body.edad_osea, 60),
    lamina_meses: entero(body.lamina_meses, 0, EDAD_MAX_MESES),
    lamina: texto(body.lamina, 60),
    incertidumbre_meses: numero(body.incertidumbre_meses, 0, EDAD_MAX_MESES),
    probables: probablesDe(body.probables),
    probables_origen: texto(body.probables_origen, 80),
    advertencia: texto(body.advertencia, 300),
    edad_cronologica_meses: numero(body.edad_cronologica_meses, 0, CRONOLOGICA_MAX_MESES),
    edad_cronologica: texto(body.edad_cronologica, 60),
    diferencia_meses: numero(body.diferencia_meses, -CRONOLOGICA_MAX_MESES, CRONOLOGICA_MAX_MESES),
    dos_de_meses: numero(body.dos_de_meses, 0.01, EDAD_MAX_MESES),
    diferencia_de: numero(body.diferencia_de, -1000, 1000),
    informe: informe || undefined,
    region: regionDe(body.region),
    avisos,
    segundos: numero(body.segundos, 0, 3600),
  };
  return Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== undefined));
}

/**
 * La respuesta para el navegador, rearmada: de un 200, sólo los campos que el
 * cuadro usa (`camposRespuesta`) y el sexo con que se estimó; de un 422, sólo
 * el motivo. Lo que falló en el camino ya viene resumido.
 */
export function paraElNavegador({ status, body }, datos) {
  if (status === 200) {
    const campos = body?.ok === true ? camposRespuesta(body) : null;
    if (!campos) {
      return falla(502, 'respuesta inválida del servicio de IA');
    }
    return { status, body: { ok: true, ...campos, ...(datos.sexo && { sexo: datos.sexo }) } };
  }
  if (status === 422) {
    const motivo = typeof body?.motivo === 'string' ? body.motivo.slice(0, 500) : '';
    return falla(422, motivo || 'el servicio no pudo estimar la edad ósea en esta imagen');
  }
  return { status, body };
}

/** Baja el manifiesto del estudio: `{ manifiesto }` o `{ status, body }` si falló. */
async function bajarManifiesto(pedido, { relayBase, relayToken, fetchImpl, timeoutMs }) {
  try {
    const r = await fetchImpl(new URL(rutaManifiesto(pedido), relayBase), {
      headers: relayToken ? { authorization: `Bearer ${relayToken}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 404) {
      return falla(404, 'el estudio no está en el centro');
    }
    if (!r.ok) {
      return falla(502, `el relay respondió ${r.status} al pedir el estudio`);
    }
    let manifiesto;
    try {
      manifiesto = await r.json();
    } catch {
      manifiesto = null;
    }
    const otro = manifiesto?.study?.study_iuid;
    if (!manifiesto || typeof manifiesto !== 'object' || (otro && otro !== pedido.studyUID)) {
      return falla(502, 'el centro respondió algo que no es el estudio pedido');
    }
    return { manifiesto };
  } catch (err) {
    return falla(err?.name === 'TimeoutError' ? 504 : 502, 'relay inalcanzable');
  }
}

/**
 * Lee el manifiesto, baja el JPEG y pide la estimación. Devuelve
 * `{ status, body }` para el navegador: 200 con la edad ósea (y, si hace
 * falta, avisos: el servicio ya no rechaza por la edad), 422 si el estudio no
 * trae el sexo (el motivo viene del servicio), 404 si el estudio o la imagen no
 * están, 502/503/504 si falla algo del camino. La bajada del JPEG y el envío
 * son los de la pierna.
 * `fetchImpl` es para los tests.
 */
export async function medirEdadOsea(
  pedido,
  { relayBase, relayToken, iaUrl, iaToken, fetchImpl = fetch, timeoutMs = 60000, maxBytesRelay }
) {
  if (!iaUrl) {
    return falla(503, 'la edad ósea con IA no está configurada en este visor');
  }
  const m = await bajarManifiesto(pedido, {
    relayBase,
    relayToken,
    fetchImpl,
    timeoutMs: Math.min(timeoutMs, 30000),
  });
  if (!m.manifiesto) {
    return m;
  }
  const datos = datosDelManifiesto(m.manifiesto, pedido);
  if (!datos) {
    return falla(404, 'la imagen no es de ese estudio');
  }
  const r = await medirPierna(
    // Sin `fotometria`: el servicio de edad ósea no la recibe.
    { ...pedido, filas: datos.filas, columnas: datos.columnas, mm: datos.mm, fotometria: '' },
    {
      relayBase,
      relayToken,
      iaUrl: baseConPaciente(iaUrl, datos),
      iaToken,
      fetchImpl,
      timeoutMs,
      maxBytesRelay,
    }
  );
  return paraElNavegador(r, datos);
}

/**
 * Valida la corrección del radiólogo: la query como la de una medición y el
 * cuerpo `{ modelo, edad_ia_meses, edad_meses }`. Devuelve
 * `{ pedido, correccion }` o `{ status, message }`. La corrección se rearma
 * campo por campo, como en caderas y columna: al servicio no llega nada que no
 * esté acá. Si la edad corregida es la misma de la IA, queda como confirmada.
 */
export function parseCorreccionEdadOsea(params, texto) {
  const { pedido, status, message } = parsePedidoEdadOsea(params);
  if (!pedido) {
    return { status, message };
  }
  let c;
  try {
    c = JSON.parse(texto);
  } catch {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    return { status: 400, message: 'el cuerpo no es JSON' };
  }
  const modelo = c.modelo ?? '';
  if (typeof modelo !== 'string' || !MODELO_RE.test(modelo)) {
    return { status: 400, message: 'modelo inválido' };
  }
  const enRango = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= EDAD_MAX_MESES;
  if (!enRango(c.edad_ia_meses)) {
    return { status: 400, message: 'edad_ia_meses inválida' };
  }
  // La del radiólogo son años y meses enteros.
  if (!enRango(c.edad_meses) || !Number.isInteger(c.edad_meses)) {
    return { status: 400, message: 'edad_meses inválida' };
  }
  return {
    // Sin `fotometria` en la URL, como en la estimación.
    pedido: { ...pedido, fotometria: '' },
    correccion: {
      centro: pedido.client,
      studyUID: pedido.studyUID,
      seriesUID: pedido.seriesUID,
      objectUID: pedido.objectUID,
      modelo,
      edad_ia_meses: Math.round(c.edad_ia_meses * 10) / 10,
      edad_meses: c.edad_meses,
    },
  };
}

/** Configuración desde el entorno del proceso. */
export function configIaEdadOsea(env = process.env) {
  return { iaUrl: env.IA_EDADOSEA_URL ?? '', iaToken: env.IA_EDADOSEA_TOKEN ?? '' };
}
