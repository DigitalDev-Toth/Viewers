/**
 * «Medir IA» en un estudio de densitometría: lo que el servidor del visor hace
 * con /api/ia/dxa.
 *
 *   node --test toth/ia-dxa.test.mjs
 *
 * Sin red: el relay y el servicio son un `fetch` de mentira.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { authorizeApiRequest } from './api-gate.mjs';
import {
  MAX_PARTES,
  UMBRAL_PRIVADO,
  configIaDxa,
  informarDxa,
  parsePedidoDxa,
  sinDatosCrudos,
  urlServicioDxa,
  wadoParte,
} from './ia-dxa.mjs';

const ESTUDIO = '1.2.410.200010.1073741824.4188.1';
const SERIE = '1.2.410.200010.1073741824.4188.2';
const PAGINAS = ['1.2.410.200010.1073741824.4188.3', '1.2.410.200010.1073741824.4188.4'];

const q = obj => new URLSearchParams(obj);
const partes = (tipo, objetos = PAGINAS) => objetos.map(o => `${tipo}:${SERIE}:${o}`).join(',');
const valido = { client: 'csf', studyUID: ESTUDIO, partes: partes('jpeg'), sexo: 'F' };

const JPEG_1 = Buffer.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
const JPEG_2 = Buffer.from([0xff, 0xd8, 4, 5, 0xff, 0xd9]);
const BORRADOR = {
  ok: true,
  estado: 'borrador',
  informe: 'DENSITOMETRÍA…',
  informe_html: '<p>…</p>',
  notas: [],
  motivos: [],
};

function respuesta(status, body, type = 'application/json') {
  return new Response(
    typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    { status, headers: { 'content-type': type } }
  );
}

/** El relay entrega cada objeto según su UID; el servicio responde `ia()`. */
function dobleFetch({ ia = () => respuesta(200, BORRADOR), wado } = {}) {
  const llamadas = [];
  const fetchImpl = async (url, opciones) => {
    const u = new URL(String(url));
    llamadas.push({ url: u, opciones });
    if (u.pathname !== '/wado') {
      return ia();
    }
    if (wado) {
      return wado(u);
    }
    const dicom = u.searchParams.get('contentType') === 'application/dicom';
    const cuerpo = u.searchParams.get('objectUID') === PAGINAS[0] ? JPEG_1 : JPEG_2;
    return respuesta(200, cuerpo, dicom ? 'application/dicom' : 'image/jpeg');
  };
  return { fetchImpl, llamadas };
}

const opciones = extra => ({
  relayBase: 'https://relay.example',
  relayToken: 'token-relay',
  iaUrl: 'https://relay.example/ia/pierna?client=supermicro&ia=dxa',
  iaToken: 'token-ia',
  ...extra,
});

const pedidoDe = obj => parsePedidoDxa(q(obj)).pedido;

// ── el pedido ──────────────────────────────────────────────────────────────

test('acepta páginas (jpeg) u objetos SR (dicom), hasta ocho, con el sexo opcional', () => {
  const { pedido } = parsePedidoDxa(q(valido));
  assert.deepEqual(pedido, {
    client: 'csf',
    studyUID: ESTUDIO,
    sexo: 'F',
    partes: PAGINAS.map(objectUID => ({ tipo: 'jpeg', seriesUID: SERIE, objectUID })),
  });
  assert.equal(pedidoDe({ ...valido, partes: partes('dicom'), sexo: '' }).partes[0].tipo, 'dicom');
  const { sexo: _, ...sinSexo } = valido;
  assert.equal(pedidoDe(sinSexo).sexo, '');
  const ocho = Array.from({ length: MAX_PARTES }, (_, i) => `1.2.3.${i}`);
  assert.equal(pedidoDe({ ...valido, partes: partes('jpeg', ocho) }).partes.length, MAX_PARTES);
});

test('rechaza lo que no tiene forma conocida', () => {
  const malo = (cambio, mensaje) => {
    const r = parsePedidoDxa(q({ ...valido, ...cambio }));
    assert.equal(r.pedido, undefined);
    assert.equal(r.status, 400);
    assert.equal(r.message, mensaje);
  };
  malo({ client: '../csf' }, 'client inválido');
  malo({ studyUID: '1.2/../3' }, 'studyUID inválido');
  malo({ sexo: 'X' }, 'sexo inválido');
  malo({ partes: '' }, 'parte inválida');
  malo({ partes: `png:${SERIE}:${PAGINAS[0]}` }, 'parte inválida');
  malo({ partes: `jpeg:${SERIE}` }, 'parte inválida');
  malo({ partes: `jpeg:${SERIE}:${PAGINAS[0]}:extra` }, 'parte inválida');
  malo({ partes: `jpeg:${SERIE}:1.2&client=otro` }, 'parte inválida');
  malo(
    { partes: `jpeg:${SERIE}:${PAGINAS[0]},dicom:${SERIE}:${PAGINAS[1]}` },
    'las partes deben ser todas del mismo tipo'
  );
  malo({ partes: partes('jpeg', [PAGINAS[0], PAGINAS[0]]) }, 'parte repetida');
  const nueve = Array.from({ length: MAX_PARTES + 1 }, (_, i) => `1.2.3.${i}`);
  malo({ partes: partes('jpeg', nueve) }, 'partes inválidas');
});

test('la compuerta de /api acota el pedido al estudio del enlace', () => {
  const enlace = { client: 'csf', study_iuid: ESTUDIO, scope: 'view' };
  assert.equal(authorizeApiRequest('/ia/dxa', q(valido), enlace), null);
  assert.equal(
    authorizeApiRequest('/ia/dxa', q({ ...valido, studyUID: '1.2.3' }), enlace).status,
    403
  );
  assert.equal(
    authorizeApiRequest('/ia/dxa', q({ ...valido, client: 'otro' }), enlace).status,
    403
  );
  assert.equal(authorizeApiRequest('/ia/dxa', q(valido), null).status, 401);
  // Las partes van en un solo parámetro porque la compuerta no admite claves repetidas.
  const repetida = new URLSearchParams(q(valido));
  repetida.append('partes', partes('jpeg'));
  assert.equal(authorizeApiRequest('/ia/dxa', repetida, enlace).status, 400);
});

// ── las bajadas y el servicio ──────────────────────────────────────────────

test('pide cada página a tamaño completo y las manda juntas, con los cortes en la query', async () => {
  const { fetchImpl, llamadas } = dobleFetch();
  const r = await informarDxa(pedidoDe(valido), opciones({ fetchImpl }));
  assert.deepEqual(r, { status: 200, body: BORRADOR });

  const wados = llamadas.filter(l => l.url.pathname === '/wado');
  assert.equal(wados.length, 2);
  for (const [i, l] of wados.entries()) {
    assert.equal(l.url.origin, 'https://relay.example');
    assert.deepEqual(Object.fromEntries(l.url.searchParams), {
      requestType: 'WADO',
      client: 'csf',
      studyUID: ESTUDIO,
      seriesUID: SERIE,
      objectUID: PAGINAS[i],
      contentType: 'image/jpeg', // sin `columns`: el OCR necesita la página entera
    });
    assert.equal(l.opciones.headers.authorization, 'Bearer token-relay');
  }

  const ia = llamadas.at(-1);
  assert.equal(ia.url.pathname, '/ia/pierna');
  assert.deepEqual(Object.fromEntries(ia.url.searchParams), {
    client: 'supermicro',
    ia: 'dxa',
    centro: 'csf',
    studyUID: ESTUDIO,
    partes: `jpeg:${JPEG_1.length},jpeg:${JPEG_2.length}`,
    sexo: 'F',
  });
  assert.equal(ia.opciones.method, 'POST');
  assert.equal(ia.opciones.headers['content-type'], 'image/jpeg');
  assert.equal(ia.opciones.headers.authorization, 'Bearer token-ia');
  assert.deepEqual(ia.opciones.body, Buffer.concat([JPEG_1, JPEG_2]));
});

test('los objetos SR se piden y se mandan como application/dicom', async () => {
  const { fetchImpl, llamadas } = dobleFetch();
  const r = await informarDxa(
    pedidoDe({ ...valido, client: 'radymed', partes: partes('dicom'), sexo: '' }),
    opciones({ fetchImpl })
  );
  assert.equal(r.status, 200);
  assert.equal(llamadas[0].url.searchParams.get('contentType'), 'application/dicom');
  const ia = llamadas.at(-1);
  assert.equal(ia.opciones.headers['content-type'], 'application/dicom');
  assert.equal(ia.url.searchParams.get('partes'), `dicom:${JPEG_1.length},dicom:${JPEG_2.length}`);
  assert.equal(ia.url.searchParams.get('centro'), 'radymed');
  assert.equal(ia.url.searchParams.has('sexo'), false);
});

// ── los SR del GE Lunar, sin los datos crudos del barrido ──────────────────

const IMPLICITA = '1.2.840.10008.1.2';
const EXPLICITA = '1.2.840.10008.1.2.1';
const VR4 = new Set(['OB', 'OW', 'SQ', 'UN', 'UT']);
const par = s => Buffer.from(s.length % 2 ? `${s} ` : s, 'latin1');
const uid = s => Buffer.from(s.length % 2 ? `${s}\0` : s, 'latin1');

function etiqueta(grupo, elemento) {
  const b = Buffer.alloc(4);
  b.writeUInt16LE(grupo, 0);
  b.writeUInt16LE(elemento, 2);
  return b;
}

/** Un elemento de largo definido, en la sintaxis pedida. */
function el(grupo, elemento, vr, valor, explicita) {
  if (!explicita) {
    const largo = Buffer.alloc(4);
    largo.writeUInt32LE(valor.length);
    return Buffer.concat([etiqueta(grupo, elemento), largo, valor]);
  }
  if (VR4.has(vr)) {
    const largo = Buffer.alloc(8);
    largo.write(vr, 0, 'latin1');
    largo.writeUInt32LE(valor.length, 4);
    return Buffer.concat([etiqueta(grupo, elemento), largo, valor]);
  }
  const largo = Buffer.alloc(4);
  largo.write(vr, 0, 'latin1');
  largo.writeUInt16LE(valor.length, 2);
  return Buffer.concat([etiqueta(grupo, elemento), largo, valor]);
}

const indefinido = Buffer.from([0xff, 0xff, 0xff, 0xff]);
const delimitador = elemento => Buffer.concat([etiqueta(0xfffe, elemento), Buffer.alloc(4)]);

/** Una secuencia de largo indefinido con ítems de largo indefinido, como las del árbol de un SR. */
function secuencia(grupo, elemento, items, explicita) {
  const cabecera = explicita
    ? Buffer.concat([etiqueta(grupo, elemento), Buffer.from('SQ\0\0', 'latin1'), indefinido])
    : Buffer.concat([etiqueta(grupo, elemento), indefinido]);
  const cuerpo = items.map(item =>
    Buffer.concat([etiqueta(0xfffe, 0xe000), indefinido, ...item, delimitador(0xe00d)])
  );
  return Buffer.concat([cabecera, ...cuerpo, delimitador(0xe0dd)]);
}

/** Un archivo Part 10: preámbulo, «DICM», el grupo 0002 (siempre explícito) y el resto. */
function parte10(sintaxis, elementos) {
  const meta = Buffer.concat([
    el(0x0002, 0x0001, 'OB', Buffer.from([0, 1]), true),
    el(0x0002, 0x0010, 'UI', uid(sintaxis), true),
  ]);
  const largoMeta = Buffer.alloc(4);
  largoMeta.writeUInt32LE(meta.length);
  return Buffer.concat([
    Buffer.alloc(128),
    Buffer.from('DICM', 'latin1'),
    el(0x0002, 0x0000, 'UL', largoMeta, true),
    meta,
    ...elementos,
  ]);
}

/** Un SR como el del GE Lunar, con o sin el bloque de datos crudos. */
function srLunar(sintaxis, { crudos = true, tamano = 1_160_566 } = {}) {
  const x = sintaxis === EXPLICITA;
  const anidada = secuencia(0x0040, 0xa730, [[el(0x0040, 0xa160, 'UT', par('-1.2'), x)]], x);
  return parte10(sintaxis, [
    el(0x0008, 0x0016, 'UI', uid('1.2.840.10008.5.1.4.1.1.88.22'), x),
    el(0x0008, 0x0070, 'LO', par('GE Healthcare'), x),
    el(0x0020, 0x4000, 'UT', par('<DXA_RESULTS><SCAN type="AP Spine"/></DXA_RESULTS>'), x),
    secuencia(0x0040, 0xa730, [[el(0x0040, 0xa010, 'CS', par('CONTAINS'), x), anidada]], x),
    el(0x7003, 0x0010, 'LO', par('GEMS_LUNAR_RAW'), x),
    el(0x7003, 0x1001, 'UT', par('versión del barrido'), x),
    ...(crudos ? [el(0x7003, 0x1002, 'OB', Buffer.alloc(tamano, 7), x)] : []),
  ]);
}

test('a un SR del GE Lunar se le quita solo el bloque de datos crudos, en implícita y en explícita', () => {
  for (const sintaxis of [IMPLICITA, EXPLICITA]) {
    const sr = srLunar(sintaxis);
    const liviano = sinDatosCrudos(sr);
    assert.deepEqual(liviano, srLunar(sintaxis, { crudos: false }), sintaxis);
    assert.ok(liviano.length < 1000, `${sintaxis}: ${liviano.length} bytes`);
  }
});

test('lo privado chico, lo público grande y lo que no se puede recorrer pasan tal cual', () => {
  const chico = srLunar(IMPLICITA, { tamano: UMBRAL_PRIVADO - 100 });
  assert.equal(sinDatosCrudos(chico), chico);
  const publicoGrande = parte10(IMPLICITA, [
    el(0x0020, 0x4000, 'UT', Buffer.alloc(200_000, 32), false),
  ]);
  assert.equal(sinDatosCrudos(publicoGrande), publicoGrande);
  assert.equal(sinDatosCrudos(JPEG_1), JPEG_1);
  const comprimida = parte10('1.2.840.10008.1.2.1.99', [
    el(0x7003, 0x1002, 'OB', Buffer.alloc(100_000), true),
  ]);
  assert.equal(sinDatosCrudos(comprimida), comprimida);
  const sr = srLunar(EXPLICITA);
  const cortado = sr.subarray(0, sr.length - 10);
  assert.equal(sinDatosCrudos(cortado), cortado);
  const sinCierre = parte10(IMPLICITA, [
    Buffer.concat([etiqueta(0x0040, 0xa730), indefinido, etiqueta(0xfffe, 0xe000), indefinido]),
  ]);
  assert.equal(sinDatosCrudos(sinCierre), sinCierre);
});

test('tres SR de 1,17 MB caben en una petición del relay: viajan sin los datos crudos', async () => {
  const objetos = ['1.2.3.1', '1.2.3.2', '1.2.3.3'];
  const d = dobleFetch({ wado: () => respuesta(200, srLunar(IMPLICITA), 'application/dicom') });
  const r = await informarDxa(
    pedidoDe({ client: 'radymed', studyUID: ESTUDIO, partes: partes('dicom', objetos) }),
    opciones(d)
  );
  assert.equal(r.status, 200);
  const ia = d.llamadas.at(-1);
  const liviano = srLunar(IMPLICITA, { crudos: false });
  assert.deepEqual(ia.opciones.body, Buffer.concat([liviano, liviano, liviano]));
  assert.equal(
    ia.url.searchParams.get('partes'),
    objetos.map(() => `dicom:${liviano.length}`).join(',')
  );
});

test('las páginas JPEG no se tocan aunque pesen', async () => {
  const grande = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.alloc(200_000, 1),
    Buffer.from([0xff, 0xd9]),
  ]);
  const d = dobleFetch({ wado: () => respuesta(200, grande, 'image/jpeg') });
  const r = await informarDxa(pedidoDe(valido), opciones(d));
  assert.equal(r.status, 200);
  assert.deepEqual(d.llamadas.at(-1).opciones.body, Buffer.concat([grande, grande]));
});

test('las URL no dejan pasar nada que cambie de ruta', () => {
  const pedido = pedidoDe(valido);
  assert.match(wadoParte(pedido, pedido.partes[0]), /^\/wado\?requestType=WADO&client=csf&/);
  const url = new URL(urlServicioDxa('http://127.0.0.1:8097/ia/dxa', pedido, [10, 20]));
  assert.equal(url.pathname, '/ia/dxa');
  assert.equal(url.searchParams.get('partes'), 'jpeg:10,jpeg:20');
});

test('un estudio sin densitometría (422) y uno sin borrador (200, revisión) pasan tal cual', async () => {
  const sinDxa = {
    ok: false,
    motivo: 'No reconozco páginas ni resultados de densitometría en este estudio.',
  };
  let d = dobleFetch({ ia: () => respuesta(422, sinDxa) });
  assert.deepEqual(await informarDxa(pedidoDe(valido), opciones(d)), { status: 422, body: sinDxa });
  const revision = {
    ok: true,
    estado: 'revision',
    informe: null,
    motivos: ['Lectura de la página: …'],
    notas: [],
  };
  d = dobleFetch({ ia: () => respuesta(200, revision) });
  assert.deepEqual(await informarDxa(pedidoDe(valido), opciones(d)), {
    status: 200,
    body: revision,
  });
});

test('lo que falla en el camino no llega al servicio', async () => {
  const sinIa = async (wado, esperado, motivo) => {
    const d = dobleFetch({ wado });
    const r = await informarDxa(pedidoDe(valido), opciones(d));
    assert.equal(r.status, esperado);
    assert.equal(r.body.ok, false);
    assert.match(r.body.motivo, motivo);
    assert.equal(d.llamadas.filter(l => l.url.pathname !== '/wado').length, 0);
  };
  await sinIa(() => respuesta(404, { error: 'no existe' }), 404, /no está en el centro/);
  await sinIa(() => respuesta(503, { error: 'no_channel' }), 502, /respondió 503/);
  await sinIa(() => respuesta(200, '<html>', 'text/html'), 502, /respondió 200/);
  await sinIa(() => respuesta(200, Buffer.alloc(0), 'image/jpeg'), 502, /parte vacía/);
  await sinIa(
    u =>
      respuesta(
        200,
        u.searchParams.get('objectUID') === PAGINAS[0] ? JPEG_1 : Buffer.alloc(0),
        'image/jpeg'
      ),
    502,
    /parte vacía/
  );
  await sinIa(
    () => {
      throw Object.assign(new Error('tiempo'), { name: 'TimeoutError' });
    },
    504,
    /relay inalcanzable/
  );
});

test('un estudio que no cabe en una petición del relay no se manda', async () => {
  const d = dobleFetch();
  const r = await informarDxa(
    pedidoDe(valido),
    opciones({ ...d, maxBytesRelay: JPEG_1.length + JPEG_2.length - 1 })
  );
  assert.equal(r.status, 502);
  assert.match(r.body.motivo, /demasiado grande/);
  assert.equal(d.llamadas.filter(l => l.url.pathname !== '/wado').length, 0);
});

test('los errores del servicio se resumen sin su cuerpo', async () => {
  let d = dobleFetch({ ia: () => respuesta(401, { detail: 'clave de API inválida' }) });
  assert.deepEqual(await informarDxa(pedidoDe(valido), opciones(d)), {
    status: 502,
    body: { ok: false, motivo: 'el servicio de IA respondió 401' },
  });
  d = dobleFetch({ ia: () => respuesta(200, 'no es json', 'text/plain') });
  assert.equal(
    (await informarDxa(pedidoDe(valido), opciones(d))).body.motivo,
    'respuesta inválida del servicio de IA'
  );
  d = dobleFetch({
    ia: () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.deepEqual(await informarDxa(pedidoDe(valido), opciones(d)), {
    status: 502,
    body: { ok: false, motivo: 'servicio de IA inalcanzable' },
  });
});

test('sin IA_DXA_URL responde 503 sin pedir nada', async () => {
  const d = dobleFetch();
  const r = await informarDxa(pedidoDe(valido), opciones({ ...d, iaUrl: '' }));
  assert.equal(r.status, 503);
  assert.equal(d.llamadas.length, 0);
  assert.deepEqual(configIaDxa({}), { iaUrl: '', iaToken: '' });
  assert.deepEqual(configIaDxa({ IA_DXA_URL: 'http://127.0.0.1:8097/ia/dxa', IA_DXA_TOKEN: 'x' }), {
    iaUrl: 'http://127.0.0.1:8097/ia/dxa',
    iaToken: 'x',
  });
});
