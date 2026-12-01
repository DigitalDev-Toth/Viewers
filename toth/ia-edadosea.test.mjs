/**
 * «Medir IA» en una RX de carpo y mano (edad ósea): lo que el servidor del
 * visor hace con /api/ia/edadosea.
 *
 *   node --test toth/ia-edadosea.test.mjs
 *
 * Sin red: el relay (el manifiesto del estudio y el JPEG) y el servicio son un
 * `fetch` de mentira. Los UID, las fechas y los valores son inventados.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { authorizeApiRequest } from './api-gate.mjs';
import { guardarCorreccion } from './ia-caderas.mjs';
import {
  EDAD_MAX_MESES,
  baseConPaciente,
  configIaEdadOsea,
  datosDelManifiesto,
  fechaDicom,
  medirEdadOsea,
  paraElNavegador,
  parseCorreccionEdadOsea,
  parsePedidoEdadOsea,
  rutaManifiesto,
} from './ia-edadosea.mjs';

const ESTUDIO = '1.2.840.1.1';
const SERIE = '1.2.840.1.2';
const OBJETO = '1.2.840.1.3';

const q = obj => new URLSearchParams(obj);
const valido = {
  client: 'centro',
  studyUID: ESTUDIO,
  seriesUID: SERIE,
  objectUID: OBJETO,
  filas: '2500',
  columnas: '2000',
  mm: '0.15',
  fotometria: 'MONOCHROME2',
};
const pedidoDe = obj => parsePedidoEdadOsea(q(obj)).pedido;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

/** El manifiesto de dicom-index para un estudio de una sola placa. */
const manifiesto = ({ estudio = {}, instancia = {} } = {}) => ({
  study: {
    study_iuid: ESTUDIO,
    study_date: '2026-05-20',
    patient_name: 'NOMBRE^INVENTADO',
    patient_id: 'ID-INVENTADO',
    patient_birth_date: '2017-03-04',
    patient_sex: 'F',
    ...estudio,
  },
  series: [
    {
      series_iuid: SERIE,
      modality: 'CR',
      body_part_examined: 'HAND',
      instances: [
        {
          sop_iuid: OBJETO,
          image_rows: 2494,
          image_columns: 2048,
          pixel_spacing: [0.143, 0.143],
          ...instancia,
        },
      ],
    },
  ],
});

const EDAD = {
  ok: true,
  modelo: 'edadosea-prueba',
  licencia: 'licencia-de-prueba',
  edad_osea_meses: 110,
  edad_osea: '9 años 2 meses',
  lamina_meses: 106,
  lamina: '8 años 10 meses',
  incertidumbre_meses: 9,
  edad_cronologica_meses: 110,
  diferencia_meses: 0,
  region: [120, 80, 1900, 2400],
  avisos: ['aviso de prueba'],
  segundos: 0.4,
};

function respuesta(status, body, type = 'application/json') {
  return new Response(
    typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    { status, headers: { 'content-type': type } }
  );
}

/** fetch falso: /study/… es el manifiesto, /wado el JPEG y lo demás el servicio. */
function dobleFetch({
  estudio = () => respuesta(200, manifiesto()),
  wado = () => respuesta(200, JPEG, 'image/jpeg'),
  ia = () => respuesta(200, EDAD),
} = {}) {
  const llamadas = [];
  const fetchImpl = async (url, opciones) => {
    const u = new URL(String(url));
    llamadas.push({ url: u, opciones });
    if (u.pathname.startsWith('/study/')) {
      return estudio(u);
    }
    return u.pathname === '/wado' ? wado(u) : ia(u);
  };
  return { fetchImpl, llamadas };
}

const opciones = extra => ({
  relayBase: 'https://relay.example',
  relayToken: 'token-relay',
  iaUrl: 'https://relay.example/ia/edadosea?client=nodo',
  iaToken: 'token-ia',
  ...extra,
});

// ── el pedido y la compuerta ───────────────────────────────────────────────

test('el pedido es el de la pierna: los UID, el tamaño y el píxel, con forma conocida', () => {
  const pedido = pedidoDe(valido);
  assert.equal(pedido.client, 'centro');
  assert.equal(pedido.objectUID, OBJETO);
  assert.equal(pedido.columnas, 2000);
  assert.equal(pedido.mm, 0.15);
  for (const malo of [
    { client: '../centro' },
    { studyUID: '1.2/../3' },
    // El estudio va en la ruta del manifiesto: nada que la cambie.
    { studyUID: '..' },
    { studyUID: '.' },
    { studyUID: '1..2' },
    { studyUID: '1.2.' },
    { studyUID: '12' },
    { objectUID: '1.2&client=otro' },
    { filas: '0' },
    { mm: '9' },
  ]) {
    assert.equal(parsePedidoEdadOsea(q({ ...valido, ...malo })).status, 400, JSON.stringify(malo));
  }
});

test('la compuerta de /api acota la edad ósea y su corrección al estudio del enlace', () => {
  const enlace = { client: 'centro', study_iuid: ESTUDIO, scope: 'view' };
  for (const ruta of ['/ia/edadosea', '/ia/edadosea/correccion']) {
    assert.equal(authorizeApiRequest(ruta, q(valido), enlace), null);
    assert.equal(
      authorizeApiRequest(ruta, q({ ...valido, studyUID: '1.2.840.1.9' }), enlace).status,
      403
    );
    assert.equal(authorizeApiRequest(ruta, q({ ...valido, client: 'otro' }), enlace).status, 403);
    assert.equal(authorizeApiRequest(ruta, q(valido), null).status, 401);
  }
  assert.equal(authorizeApiRequest('/ia/edadosea/otra', q(valido), enlace).status, 404);
  // Un sexo o una fecha de nacimiento colados en la query no llegan al servicio (ver más abajo), y repetidos rebotan.
  const repetida = new URLSearchParams(q(valido));
  repetida.append('studyUID', '1.2.840.1.9');
  assert.equal(authorizeApiRequest('/ia/edadosea', repetida, enlace).status, 400);
});

// ── lo que sale del manifiesto ─────────────────────────────────────────────

test('las fechas del manifiesto pasan a AAAAMMDD y lo que no es una fecha se descarta', () => {
  assert.equal(fechaDicom('2017-03-04'), '20170304');
  assert.equal(fechaDicom('20170304'), '20170304');
  assert.equal(fechaDicom('2017-03-04 00:00:00'), '20170304');
  for (const mala of [
    '',
    null,
    undefined,
    'None',
    '2017-13-04',
    '2017-02-30',
    '0000-00-00',
    '17-03-04',
  ]) {
    assert.equal(fechaDicom(mala), '', String(mala));
  }
});

test('del manifiesto salen el sexo, las fechas y el tamaño y el píxel de la instancia', () => {
  assert.deepEqual(datosDelManifiesto(manifiesto(), pedidoDe(valido)), {
    sexo: 'F',
    nacimiento: '20170304',
    fecha: '20260520',
    filas: 2494, // los del índice mandan sobre los del navegador
    columnas: 2048,
    mm: 0.143,
  });
  const m = datosDelManifiesto(manifiesto({ estudio: { patient_sex: ' m ' } }), pedidoDe(valido));
  assert.equal(m.sexo, 'M');
});

test('lo que el índice no trae queda vacío o como lo mandó el navegador', () => {
  const d = datosDelManifiesto(
    manifiesto({
      estudio: { patient_sex: 'O', patient_birth_date: null, study_date: 'None' },
      instancia: { image_rows: null, image_columns: 2048, pixel_spacing: null },
    }),
    pedidoDe(valido)
  );
  assert.deepEqual(d, {
    sexo: '', // ni F ni M: el servicio rechaza y dice por qué
    nacimiento: '',
    fecha: '',
    filas: 2500, // el par entero del navegador: no se mezclan filas de uno y columnas del otro
    columnas: 2000,
    mm: 0.15,
  });
  const { mm: _, ...sinMm } = valido;
  assert.equal(
    datosDelManifiesto(manifiesto({ instancia: { pixel_spacing: [0, 0] } }), pedidoDe(sinMm)).mm,
    undefined
  );
});

test('una instancia que no es de ese estudio no se mide', () => {
  assert.equal(
    datosDelManifiesto(manifiesto(), pedidoDe({ ...valido, objectUID: '1.2.840.1.99' })),
    null
  );
  assert.equal(
    datosDelManifiesto(manifiesto(), pedidoDe({ ...valido, seriesUID: '1.2.840.1.98' })),
    null
  );
  assert.equal(datosDelManifiesto({ study: {} }, pedidoDe(valido)), null);
  assert.equal(datosDelManifiesto(null, pedidoDe(valido)), null);
  // Las series pueden venir como objeto por UID.
  const m = manifiesto();
  const porUid = { ...m, series: { [SERIE]: m.series[0] } };
  assert.equal(datosDelManifiesto(porUid, pedidoDe(valido)).sexo, 'F');
});

test('la base del servicio lleva el sexo y las fechas, y no arrastra los de otra llamada', () => {
  const url = new URL(
    baseConPaciente('https://relay.example/ia/edadosea?client=nodo&sexo=M&nacimiento=20000101', {
      sexo: 'F',
      nacimiento: '',
      fecha: '20260520',
    })
  );
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client: 'nodo',
    sexo: 'F',
    fecha: '20260520',
  });
  assert.equal(rutaManifiesto(pedidoDe(valido)), `/study/${ESTUDIO}?client=centro`);
});

// ── el camino completo ─────────────────────────────────────────────────────

test('pide el manifiesto y la placa al relay y manda al servicio lo que dice el contrato', async () => {
  const { fetchImpl, llamadas } = dobleFetch();
  const r = await medirEdadOsea(pedidoDe(valido), opciones({ fetchImpl }));

  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ...EDAD, sexo: 'F' });
  assert.equal(llamadas.length, 3);

  const [estudio, wado, ia] = llamadas;
  assert.equal(estudio.url.origin + estudio.url.pathname, `https://relay.example/study/${ESTUDIO}`);
  assert.deepEqual(Object.fromEntries(estudio.url.searchParams), { client: 'centro' });
  assert.equal(estudio.opciones.headers.authorization, 'Bearer token-relay');

  assert.equal(wado.url.pathname, '/wado');
  assert.deepEqual(Object.fromEntries(wado.url.searchParams), {
    requestType: 'WADO',
    client: 'centro',
    studyUID: ESTUDIO,
    seriesUID: SERIE,
    objectUID: OBJETO,
    contentType: 'image/jpeg', // sin `columns`: la placa tiene justo 2.048 y no se agranda
  });
  assert.equal(wado.opciones.headers.authorization, 'Bearer token-relay');

  assert.equal(ia.url.pathname, '/ia/edadosea');
  assert.deepEqual(Object.fromEntries(ia.url.searchParams), {
    client: 'nodo',
    sexo: 'F',
    nacimiento: '20170304',
    fecha: '20260520',
    centro: 'centro',
    studyUID: ESTUDIO,
    seriesUID: SERIE,
    objectUID: OBJETO,
    filas: '2494',
    columnas: '2048',
    mm: '0.143',
  });
  assert.equal(ia.opciones.method, 'POST');
  assert.equal(ia.opciones.headers['content-type'], 'image/jpeg');
  assert.equal(ia.opciones.headers.authorization, 'Bearer token-ia');
  assert.deepEqual(Buffer.from(ia.opciones.body), JPEG);
});

test('una placa de más de 2.048 columnas se pide reducida, como en la columna', async () => {
  const d = dobleFetch({
    estudio: () =>
      respuesta(200, manifiesto({ instancia: { image_rows: 3600, image_columns: 3000 } })),
  });
  await medirEdadOsea(pedidoDe(valido), opciones(d));
  assert.equal(d.llamadas[1].url.searchParams.get('columns'), '2048');
  assert.equal(d.llamadas[2].url.searchParams.get('columnas'), '3000');
});

test('al navegador no vuelve nada del paciente que el cuadro no use, y nada de eso se registra', async () => {
  const escrito = [];
  const originales = {};
  for (const metodo of ['log', 'info', 'warn', 'error', 'debug']) {
    originales[metodo] = console[metodo];
    console[metodo] = (...args) => escrito.push(args.join(' '));
  }
  let r;
  try {
    // Un servicio que devolviera de más: sólo pasan los campos del contrato.
    const d = dobleFetch({
      ia: () =>
        respuesta(200, { ...EDAD, nacimiento: '20170304', paciente: 'NOMBRE^INVENTADO', otro: 1 }),
    });
    r = await medirEdadOsea(pedidoDe(valido), opciones(d));
  } finally {
    Object.assign(console, originales);
  }
  assert.deepEqual(r.body, { ...EDAD, sexo: 'F' });
  const texto = JSON.stringify(r);
  for (const dato of ['20170304', '2017-03-04', 'NOMBRE', 'ID-INVENTADO']) {
    assert.equal(texto.includes(dato), false, dato);
  }
  assert.deepEqual(escrito, []);
});

test('el sexo y las fechas no salen de la query del navegador', async () => {
  const d = dobleFetch({
    estudio: () => respuesta(200, manifiesto({ estudio: { patient_sex: null } })),
  });
  const colado = { ...valido, sexo: 'M', nacimiento: '20000101', fecha: '20200101' };
  const r = await medirEdadOsea(pedidoDe(colado), opciones(d));
  const ia = d.llamadas.at(-1).url.searchParams;
  assert.equal(ia.has('sexo'), false);
  assert.equal(ia.get('nacimiento'), '20170304');
  assert.equal(ia.get('fecha'), '20260520');
  assert.equal(ia.has('fotometria'), false); // el servicio de edad ósea no la recibe
  assert.equal(r.body.sexo, undefined);
});

test('el rechazo del servicio (422) llega al navegador sólo con su motivo', async () => {
  const motivo = 'falta el sexo del paciente';
  const d = dobleFetch({ ia: () => respuesta(422, { ok: false, motivo, sexo: 'F', otro: 1 }) });
  assert.deepEqual(await medirEdadOsea(pedidoDe(valido), opciones(d)), {
    status: 422,
    body: { ok: false, motivo },
  });
  const sinMotivo = dobleFetch({
    ia: () => respuesta(422, { detail: [{ loc: ['query', 'sexo'] }] }),
  });
  const r = await medirEdadOsea(pedidoDe(valido), opciones(sinMotivo));
  assert.equal(r.status, 422);
  assert.match(r.body.motivo, /no pudo estimar/);
});

test('si la imagen no es de ese estudio no se baja ni se manda nada', async () => {
  const d = dobleFetch();
  const r = await medirEdadOsea(pedidoDe({ ...valido, objectUID: '1.2.840.1.99' }), opciones(d));
  assert.deepEqual(r, {
    status: 404,
    body: { ok: false, motivo: 'la imagen no es de ese estudio' },
  });
  assert.equal(d.llamadas.length, 1);
});

test('lo que falla al pedir el manifiesto no llega ni a la placa ni al servicio', async () => {
  const sinSeguir = async (estudio, esperado, motivo) => {
    const d = dobleFetch({ estudio });
    const r = await medirEdadOsea(pedidoDe(valido), opciones(d));
    assert.equal(r.status, esperado);
    assert.equal(r.body.ok, false);
    assert.match(r.body.motivo, motivo);
    assert.equal(d.llamadas.length, 1);
  };
  await sinSeguir(() => respuesta(404, { error: 'no existe' }), 404, /no está en el centro/);
  await sinSeguir(() => respuesta(503, { error: 'no_channel' }), 502, /respondió 503/);
  await sinSeguir(() => respuesta(200, '<html>', 'text/html'), 502, /no es el estudio pedido/);
  await sinSeguir(() => respuesta(200, 'null'), 502, /no es el estudio pedido/);
  await sinSeguir(
    () => respuesta(200, manifiesto({ estudio: { study_iuid: '1.2.840.1.77' } })),
    502,
    /no es el estudio pedido/
  );
  await sinSeguir(
    () => {
      throw Object.assign(new Error('tiempo'), { name: 'TimeoutError' });
    },
    504,
    /relay inalcanzable/
  );
});

test('lo que falla después se resume sin el cuerpo ni la URL del servicio', async () => {
  let d = dobleFetch({ wado: () => respuesta(404, { error: 'no existe' }) });
  assert.equal((await medirEdadOsea(pedidoDe(valido), opciones(d))).status, 404);
  assert.equal(d.llamadas.length, 2);

  d = dobleFetch({ ia: () => respuesta(401, { detail: 'clave de API inválida' }) });
  assert.deepEqual(await medirEdadOsea(pedidoDe(valido), opciones(d)), {
    status: 502,
    body: { ok: false, motivo: 'el servicio de IA respondió 401' },
  });
  d = dobleFetch({ ia: () => respuesta(200, { ok: false }) });
  assert.equal((await medirEdadOsea(pedidoDe(valido), opciones(d))).status, 502);
  d = dobleFetch({
    ia: () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.deepEqual(await medirEdadOsea(pedidoDe(valido), opciones(d)), {
    status: 502,
    body: { ok: false, motivo: 'servicio de IA inalcanzable' },
  });
});

test('sin IA_EDADOSEA_URL responde 503 sin pedir nada', async () => {
  const d = dobleFetch();
  const r = await medirEdadOsea(pedidoDe(valido), opciones({ ...d, ...configIaEdadOsea({}) }));
  assert.equal(r.status, 503);
  assert.equal(d.llamadas.length, 0);
  assert.deepEqual(
    configIaEdadOsea({
      IA_EDADOSEA_URL: 'http://127.0.0.1:8092/ia/edadosea',
      IA_EDADOSEA_TOKEN: 't',
    }),
    { iaUrl: 'http://127.0.0.1:8092/ia/edadosea', iaToken: 't' }
  );
  assert.deepEqual(configIaEdadOsea({ IA_PIERNA_URL: 'http://127.0.0.1:8098/ia/pierna' }), {
    iaUrl: '',
    iaToken: '',
  });
});

test('la respuesta rearmada no inventa campos que el servicio no mandó', () => {
  const minimo = { ok: true, modelo: 'm', edad_osea_meses: 96 };
  assert.deepEqual(paraElNavegador({ status: 200, body: minimo }, { sexo: '' }).body, minimo);
});

// ── la corrección ──────────────────────────────────────────────────────────

const correccion = { modelo: 'edadosea-prueba', edad_ia_meses: 110.36, edad_meses: 102 };

test('la corrección se rearma con el centro y los UID de la query, y nada más', () => {
  const r = parseCorreccionEdadOsea(
    q(valido),
    JSON.stringify({
      ...correccion,
      centro: 'otro',
      studyUID: '1.2.840.1.9',
      sexo: 'F',
      extra: 'no pasa',
    })
  );
  assert.deepEqual(r.correccion, {
    centro: 'centro',
    studyUID: ESTUDIO,
    seriesUID: SERIE,
    objectUID: OBJETO,
    modelo: 'edadosea-prueba',
    edad_ia_meses: 110.4,
    edad_meses: 102,
  });
  // La misma edad de la IA también se guarda: es una confirmación.
  const igual = parseCorreccionEdadOsea(
    q(valido),
    JSON.stringify({ ...correccion, edad_ia_meses: 102 })
  );
  assert.equal(igual.correccion.edad_meses, igual.correccion.edad_ia_meses);
});

test('rechaza las correcciones mal formadas', () => {
  for (const malo of [
    { ...correccion, edad_meses: 102.5 }, // años y meses enteros
    { ...correccion, edad_meses: -1 },
    { ...correccion, edad_meses: EDAD_MAX_MESES + 1 },
    { ...correccion, edad_meses: '102' },
    { ...correccion, edad_meses: undefined },
    { ...correccion, edad_ia_meses: null },
    { ...correccion, edad_ia_meses: 1e9 },
    { ...correccion, modelo: 'con espacios' },
    { ...correccion, modelo: 7 },
    [correccion],
  ]) {
    assert.equal(
      parseCorreccionEdadOsea(q(valido), JSON.stringify(malo)).status,
      400,
      JSON.stringify(malo)
    );
  }
  assert.equal(parseCorreccionEdadOsea(q(valido), 'no es json').status, 400);
  assert.equal(parseCorreccionEdadOsea(q(valido), 'null').status, 400);
  assert.equal(
    parseCorreccionEdadOsea(q({ ...valido, studyUID: '1/../x' }), JSON.stringify(correccion))
      .status,
    400
  );
});

test('la corrección va al servicio de edad ósea como JSON, por la misma ruta', async () => {
  const { pedido, correccion: c } = parseCorreccionEdadOsea(q(valido), JSON.stringify(correccion));
  const { fetchImpl, llamadas } = dobleFetch({ ia: () => respuesta(200, { ok: true }) });

  const r = await guardarCorreccion(pedido, c, opciones({ fetchImpl }));

  assert.deepEqual(r, { status: 200, body: { ok: true } });
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].url.pathname, '/ia/edadosea');
  assert.equal(llamadas[0].url.searchParams.get('centro'), 'centro');
  assert.equal(llamadas[0].url.searchParams.has('fotometria'), false);
  assert.equal(llamadas[0].opciones.method, 'POST');
  assert.equal(llamadas[0].opciones.headers['content-type'], 'application/json');
  assert.equal(llamadas[0].opciones.headers.authorization, 'Bearer token-ia');
  assert.deepEqual(JSON.parse(llamadas[0].opciones.body), c);
});
