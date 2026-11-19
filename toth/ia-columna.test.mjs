/**
 * «Medir IA» en una placa de columna completa: lo que el servidor del visor
 * hace con /api/ia/columna.
 *
 *   node --test toth/ia-columna.test.mjs
 *
 * Como ia-pierna.test.mjs, sin red: la bajada del JPEG y el pedido son los de
 * la pierna (ya probados ahí); acá, que vayan al servicio de columna y que las
 * correcciones (un Cobb o la flecha de L5) se validen campo por campo.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { guardarCorreccion } from './ia-caderas.mjs';
import { medirPierna } from './ia-pierna.mjs';
import {
  compartirBajadas,
  configIaColumna,
  medirColumna,
  parseCorreccionColumna,
  parsePedidoColumna,
} from './ia-columna.mjs';

const ESTUDIO = '1.2.826.0.1.3680043.2.146.8.532.59015.2144600.10';
const SERIE = '1.2.826.0.1.3680043.2.146.8.532.59015.2144600.11';
const OBJETO = '1.2.826.0.1.3680043.2.146.8.532.59015.2144600.12';

const q = obj => new URLSearchParams(obj);
const valido = {
  client: 'csf',
  studyUID: ESTUDIO,
  seriesUID: SERIE,
  objectUID: OBJETO,
  filas: '8900',
  columnas: '3400',
  mm: '0.139',
  fotometria: 'MONOCHROME1',
};

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const COLUMNA = { ok: true, modelo: 'columna-yi2020', vertebras: [], l5: 16, curvas: [] };

function respuesta(status, body, type = 'application/json') {
  return new Response(
    typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    { status, headers: { 'content-type': type } }
  );
}

function dobleFetch(ia = () => respuesta(200, COLUMNA)) {
  const llamadas = [];
  const fetchImpl = async (url, opciones) => {
    llamadas.push({ url: String(url), opciones });
    return String(url).includes('/wado?') ? respuesta(200, JPEG, 'image/jpeg') : ia();
  };
  return { fetchImpl, llamadas };
}

const opciones = extra => ({
  relayBase: 'https://relay.example',
  relayToken: 'token-relay',
  iaUrl: 'https://relay.example/ia/columna?client=supermicro',
  iaToken: 'token-ia',
  ...extra,
});

// ── la medición ────────────────────────────────────────────────────────────

test('baja el JPEG del centro y lo manda al servicio de columna con el tamaño del píxel', async () => {
  const { pedido } = parsePedidoColumna(q(valido));
  const { fetchImpl, llamadas } = dobleFetch();

  const r = await medirColumna(pedido, opciones({ fetchImpl }));

  assert.equal(r.status, 200);
  assert.deepEqual(r.body, COLUMNA);
  assert.equal(llamadas.length, 2);
  const wado = new URL(llamadas[0].url);
  assert.equal(wado.pathname, '/wado');
  assert.equal(wado.searchParams.get('client'), 'csf');
  assert.equal(wado.searchParams.get('columns'), '2048');
  assert.equal(llamadas[0].opciones.headers.authorization, 'Bearer token-relay');
  const servicio = new URL(llamadas[1].url);
  assert.equal(servicio.pathname, '/ia/columna');
  assert.equal(servicio.searchParams.get('client'), 'supermicro');
  assert.equal(servicio.searchParams.get('centro'), 'csf');
  assert.equal(servicio.searchParams.get('objectUID'), OBJETO);
  assert.equal(servicio.searchParams.get('filas'), '8900');
  assert.equal(servicio.searchParams.get('mm'), '0.139');
  assert.equal(servicio.searchParams.get('fotometria'), 'MONOCHROME1');
  assert.equal(llamadas[1].opciones.headers['content-type'], 'image/jpeg');
  assert.equal(llamadas[1].opciones.headers.authorization, 'Bearer token-ia');
});

test('el rechazo del modelo (422) llega al navegador con su motivo', async () => {
  const { pedido } = parsePedidoColumna(q(valido));
  const motivo = 'no encuentra una columna completa de frente (3 vértebras seguidas)';
  const { fetchImpl } = dobleFetch(() => respuesta(422, { ok: false, motivo }));

  const r = await medirColumna(pedido, opciones({ fetchImpl }));

  assert.equal(r.status, 422);
  assert.equal(r.body.motivo, motivo);
});

test('sin IA_COLUMNA_URL responde 503 y no baja nada', async () => {
  const { pedido } = parsePedidoColumna(q(valido));
  const { fetchImpl, llamadas } = dobleFetch();

  const r = await medirColumna(pedido, opciones({ fetchImpl, ...configIaColumna({}) }));

  assert.equal(r.status, 503);
  assert.equal(llamadas.length, 0);
});

test('la configuración sale de IA_COLUMNA_URL e IA_COLUMNA_TOKEN', () => {
  assert.deepEqual(
    configIaColumna({ IA_COLUMNA_URL: 'http://x/ia/columna', IA_COLUMNA_TOKEN: 't' }),
    {
      iaUrl: 'http://x/ia/columna',
      iaToken: 't',
    }
  );
  assert.deepEqual(configIaColumna({ IA_PIERNA_URL: 'http://x/ia/pierna' }), {
    iaUrl: '',
    iaToken: '',
  });
});

// ── las correcciones ───────────────────────────────────────────────────────

const cobb = {
  anotacion: '3f2a9c1e-0b1d-4c2e-9f00-1234567890ab',
  medida: 'cobb',
  curva: 'principal',
  modelo: 'columna-yi2020',
  puntos_ia: [
    [900, 2000],
    [2100, 2150],
    [900, 5200],
    [2100, 5100],
  ],
  puntos: [
    [900.123, 2010],
    [2100, 2150],
    [900, 5200],
    [2100, 5100],
  ],
};
const l5 = {
  anotacion: '3f2a9c1e-0b1d-4c2e-9f00-1234567890ac',
  medida: 'l5',
  modelo: 'columna-yi2020',
  puntos_ia: [
    [1800, 6900],
    [2300, 6900],
  ],
  puntos: [
    [1810, 7300],
    [2310, 7300],
  ],
};

test('un Cobb corregido se rearma con el centro y los UID de la query', () => {
  const r = parseCorreccionColumna(q(valido), JSON.stringify({ ...cobb, extra: 'no pasa' }));

  assert.equal(r.correccion.centro, 'csf');
  assert.equal(r.correccion.objectUID, OBJETO);
  assert.equal(r.correccion.medida, 'cobb');
  assert.equal(r.correccion.curva, 'principal');
  assert.deepEqual(r.correccion.puntos[0], [900.12, 2010]);
  assert.equal(r.correccion.puntos.length, 4);
  assert.equal(r.correccion.extra, undefined);
});

test('la flecha de L5 lleva dos puntos y no es de ninguna curva', () => {
  const r = parseCorreccionColumna(q(valido), JSON.stringify(l5));

  assert.equal(r.correccion.medida, 'l5');
  assert.equal(r.correccion.curva, '');
  assert.deepEqual(r.correccion.puntos, l5.puntos);
});

test('rechaza las correcciones mal formadas', () => {
  for (const malo of [
    { ...cobb, curva: 'otra' },
    { ...cobb, curva: undefined }, // un Cobb dice de qué curva es
    { ...l5, curva: 'principal' }, // la flecha, no
    { ...cobb, puntos: cobb.puntos.slice(0, 3) },
    { ...l5, puntos: cobb.puntos },
    { ...cobb, medida: 'eje' },
    { ...cobb, anotacion: 'x' },
    { ...cobb, modelo: 'con espacios' },
    {
      ...cobb,
      puntos: [
        [1e9, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    },
    {
      ...cobb,
      puntos: [
        ['1', 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    },
  ]) {
    assert.equal(
      parseCorreccionColumna(q(valido), JSON.stringify(malo)).status,
      400,
      JSON.stringify(malo)
    );
  }
  assert.equal(parseCorreccionColumna(q(valido), 'no es json').status, 400);
  assert.equal(
    parseCorreccionColumna(q({ ...valido, studyUID: '1/../x' }), JSON.stringify(cobb)).status,
    400
  );
});

test('la corrección va al servicio de columna como JSON', async () => {
  const { pedido, correccion } = parseCorreccionColumna(q(valido), JSON.stringify(cobb));
  const { fetchImpl, llamadas } = dobleFetch(() => respuesta(200, { ok: true }));

  const r = await guardarCorreccion(pedido, correccion, opciones({ fetchImpl }));

  assert.equal(r.status, 200);
  assert.equal(new URL(llamadas[0].url).pathname, '/ia/columna');
  assert.equal(llamadas[0].opciones.headers['content-type'], 'application/json');
  assert.equal(JSON.parse(llamadas[0].opciones.body).curva, 'principal');
});

// ── la bajada compartida ───────────────────────────────────────────────────

test('columna y pierna a la vez bajan el JPEG una sola vez', async () => {
  const { pedido } = parsePedidoColumna(q(valido));
  const { fetchImpl, llamadas } = dobleFetch();
  const compartido = compartirBajadas(fetchImpl);

  const [columna, pierna] = await Promise.all([
    medirColumna(pedido, opciones({ fetchImpl: compartido })),
    medirPierna(
      pedido,
      opciones({
        fetchImpl: compartido,
        iaUrl: 'https://relay.example/ia/pierna?client=supermicro',
      })
    ),
  ]);

  assert.equal(columna.status, 200);
  assert.equal(pierna.status, 200);
  assert.equal(llamadas.filter(l => l.url.includes('/wado?')).length, 1);
  const servicios = llamadas.filter(l => !l.url.includes('/wado?'));
  assert.equal(servicios.length, 2);
  for (const s of servicios) {
    assert.deepEqual(Buffer.from(s.opciones.body), JPEG); // cada una manda la imagen entera
  }
});

test('la bajada compartida vence, no guarda los errores y no toca lo que no es /wado', async () => {
  let estado = 502;
  const llamadas = [];
  const base = async (url, opciones) => {
    llamadas.push(String(url));
    return String(url).includes('/wado?')
      ? respuesta(estado, estado === 200 ? JPEG : 'x', estado === 200 ? 'image/jpeg' : 'text/plain')
      : respuesta(200, { ok: true });
  };
  const compartido = compartirBajadas(base, { ms: 30 });
  const wado = 'https://relay.example/wado?objectUID=1.2';

  assert.equal((await compartido(wado)).status, 502);
  estado = 200;
  const r = await compartido(wado); // el 502 no quedó guardado
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), JPEG);
  await compartido(wado); // este sí sale de lo guardado
  assert.equal(llamadas.length, 2);
  await new Promise(listo => setTimeout(listo, 60));
  await compartido(wado); // ya venció
  assert.equal(llamadas.length, 3);

  await compartido('https://relay.example/ia/columna?x=1', { method: 'POST', body: JPEG });
  await compartido('https://relay.example/ia/columna?x=1', { method: 'POST', body: JPEG });
  await compartido('https://relay.example/wado?objectUID=1.2', { method: 'POST', body: JPEG });
  assert.equal(llamadas.length, 6);
});

test('si la bajada falla, la siguiente vuelve a intentarlo', async () => {
  let intentos = 0;
  const base = async () => {
    intentos += 1;
    if (intentos === 1) {
      throw new Error('sin red');
    }
    return respuesta(200, JPEG, 'image/jpeg');
  };
  const compartido = compartirBajadas(base);
  const wado = 'https://relay.example/wado?objectUID=1.3';

  await assert.rejects(compartido(wado));
  assert.equal((await compartido(wado)).status, 200);
  assert.equal(intentos, 2);
});
