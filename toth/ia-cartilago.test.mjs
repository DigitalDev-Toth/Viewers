/**
 * Anotación del cartílago de rodilla: lo que el servidor del visor hace con
 * /api/ia/cartilago.
 *
 *   node --test toth/ia-cartilago.test.mjs
 *
 * Sin red: el servicio es un `fetch` de mentira. Los UIDs son inventados.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { authorizeApiRequest } from './api-gate.mjs';
import { instanciasPedidas } from './instancias.mjs';
import {
  MASCARA_MAX_BYTES,
  autorizaAnotar,
  configIaCartilago,
  parseCuerpoCartilago,
  parsePedidoCartilago,
  pedirCartilago,
  tramosValidos,
} from './ia-cartilago.mjs';

const ESTUDIO = '1.2.826.0.1.3680043.2.146.8.532.59015.7700100.10';
const SERIE = '1.2.826.0.1.3680043.2.146.8.532.59015.7700100.11';
const CORTE = n => `1.2.826.0.1.3680043.2.146.8.532.59015.7700100.12.${n}`;

const q = obj => new URLSearchParams(obj);
const valido = {
  client: 'csf',
  studyUID: ESTUDIO,
  seriesUID: SERIE,
  objectUID: CORTE(1),
  filas: '1024',
  columnas: '1024',
};
const pedido = parsePedidoCartilago(q(valido)).pedido;

const mascara = (cambios = {}) => ({
  accion: 'guardar',
  version: 1,
  estado: 'borrador',
  anotador: 'em-01',
  cortes: [
    { objectUID: CORTE(1), rle: [] },
    { objectUID: CORTE(2), rle: [1000, 12, 2, 2024, 9, 2, 5000, 4, 3] },
  ],
  segundos: 312.4,
  origen: 'manual',
  ...cambios,
});

test('el pedido se valida como el de una medición, con tope de tamaño', () => {
  assert.equal(pedido.client, 'csf');
  assert.equal(pedido.filas, 1024);
  assert.equal(parsePedidoCartilago(q({ ...valido, studyUID: 'x' })).status, 400);
  assert.equal(parsePedidoCartilago(q({ ...valido, client: 'a b' })).status, 400);
  assert.equal(parsePedidoCartilago(q({ ...valido, filas: '9000' })).status, 400);
});

test('sólo anota el puesto de diagnóstico, no un enlace para compartir', () => {
  assert.equal(autorizaAnotar({ scope: 'session', client: 'csf' }), true);
  assert.equal(autorizaAnotar({ scope: 'view', client: 'csf', study_iuid: ESTUDIO }), false);
  assert.equal(autorizaAnotar(null), false);
});

test('la compuerta conoce la ruta y la acota al centro del token', () => {
  const sesion = { scope: 'session', client: 'csf', clients: ['csf'] };
  assert.equal(authorizeApiRequest('/ia/cartilago', q(valido), sesion), null);
  assert.equal(authorizeApiRequest('/ia/cartilago', q(valido), null).status, 401);
  assert.equal(
    authorizeApiRequest('/ia/cartilago', q({ ...valido, client: 'otro' }), sesion).status,
    403
  );
  // No baja instancias sueltas: la máscara va en el cuerpo.
  assert.equal(instanciasPedidas('/ia/cartilago', q(valido)), null);
});

test('cargar: sólo pasa el anotador', () => {
  const r = parseCuerpoCartilago(
    pedido,
    JSON.stringify({ accion: 'cargar', anotador: 'em-01', de_mas: 'x' })
  );
  assert.deepEqual(r.cuerpo, { accion: 'cargar', anotador: 'em-01' });
});

test('guardar: la máscara se rearma campo por campo', () => {
  const r = parseCuerpoCartilago(pedido, JSON.stringify({ ...mascara(), de_mas: '<script>' }));
  assert.deepEqual(r.cuerpo, {
    accion: 'guardar',
    version: 1,
    estado: 'borrador',
    anotador: 'em-01',
    filas: 1024,
    columnas: 1024,
    cortes: mascara().cortes,
    segundos: 312,
    origen: 'manual',
  });
  assert.equal(
    parseCuerpoCartilago(pedido, JSON.stringify(mascara({ origen: 'modelo:cartilago-csf-v1' })))
      .cuerpo.origen,
    'modelo:cartilago-csf-v1'
  );
});

test('guardar: lo que no tiene forma conocida no pasa', () => {
  const rechaza = (cambios, mensaje) => {
    const r = parseCuerpoCartilago(pedido, JSON.stringify(mascara(cambios)));
    assert.equal(r.cuerpo, undefined, JSON.stringify(cambios));
    assert.match(r.message, mensaje);
  };
  rechaza({ accion: 'borrar' }, /accion/);
  rechaza({ anotador: 'Ana Pérez' }, /anotador/);
  rechaza({ version: 2 }, /versión/);
  rechaza({ estado: 'lista' }, /estado/);
  rechaza({ origen: 'modelo:' }, /origen/);
  rechaza({ segundos: -1 }, /segundos/);
  rechaza({ segundos: '300' }, /segundos/);
  rechaza({ cortes: [] }, /cortes/);
  rechaza({ cortes: [{ objectUID: 'x', rle: [] }] }, /identificador/);
  rechaza(
    {
      cortes: [
        { objectUID: CORTE(1), rle: [] },
        { objectUID: CORTE(1), rle: [] },
      ],
    },
    /repetido/
  );
  rechaza({ cortes: [{ objectUID: CORTE(1), rle: [0, 5, 9] }] }, /tramos/);
  rechaza({ cortes: [{ objectUID: CORTE(1), rle: [1024 * 1024 - 2, 5, 1] }] }, /tramos/);
  // Una máscara que no nombra el corte de la query es de otra serie.
  rechaza({ cortes: [{ objectUID: CORTE(7), rle: [] }] }, /serie pedida/);
  assert.equal(parseCuerpoCartilago(pedido, 'no es json').status, 400);
  assert.equal(parseCuerpoCartilago(pedido, '[1,2]').status, 400);
});

test('los tramos: ordenados, sin pisarse, dentro del corte', () => {
  assert.equal(tramosValidos([0, 10, 1, 10, 5, 2], 100), true);
  assert.equal(tramosValidos([0, 10, 1, 9, 5, 2], 100), false);
  assert.equal(tramosValidos([0, 0, 1], 100), false);
  assert.equal(tramosValidos([0, 5, 0], 100), false);
  assert.equal(tramosValidos([0.5, 5, 1], 100), false);
  assert.equal(tramosValidos([0, 5], 100), false);
  assert.equal(tramosValidos(null, 100), false);
});

const servicio =
  (status, cuerpo, visto = {}) =>
  async (url, opciones) => {
    Object.assign(visto, { url: String(url), opciones });
    return new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status });
  };

test('sin servicio configurado, 503', async () => {
  const r = await pedirCartilago(pedido, { accion: 'cargar', anotador: 'em-01' }, { iaUrl: '' });
  assert.equal(r.status, 503);
  assert.equal(r.body.ok, false);
});

test('el pedido va al servicio con el centro y la serie en la query, y sin imagen', async () => {
  const visto = {};
  const { cuerpo } = parseCuerpoCartilago(pedido, JSON.stringify(mascara({ estado: 'aprobada' })));
  const r = await pedirCartilago(pedido, cuerpo, {
    iaUrl: 'https://relay.invalid/ia/pierna?client=nodo&ia=cartilago',
    iaToken: 'secreto',
    fetchImpl: servicio(200, { ok: true, guardado: '2026-12-22T21:40:05+00:00', de_mas: 1 }, visto),
  });
  assert.deepEqual(r, {
    status: 200,
    body: { ok: true, estado: 'aprobada', guardado: '2026-12-22T21:40:05+00:00' },
  });
  const url = new URL(visto.url);
  assert.equal(url.pathname, '/ia/pierna');
  assert.equal(url.searchParams.get('ia'), 'cartilago');
  assert.equal(url.searchParams.get('client'), 'nodo');
  assert.equal(url.searchParams.get('centro'), 'csf');
  assert.equal(url.searchParams.get('seriesUID'), SERIE);
  assert.equal(visto.opciones.headers.authorization, 'Bearer secreto');
  assert.equal(visto.opciones.headers['content-type'], 'application/json');
  assert.ok(visto.opciones.body.length < MASCARA_MAX_BYTES);
  assert.equal(JSON.parse(visto.opciones.body).estado, 'aprobada');
});

test('cargar devuelve la máscara guardada, o null si no hay', async () => {
  const guardada = { version: 1, estado: 'borrador', cortes: [] };
  const con = await pedirCartilago(
    pedido,
    { accion: 'cargar', anotador: 'em-01' },
    {
      iaUrl: 'http://127.0.0.1:1/ia/cartilago',
      fetchImpl: servicio(200, { ok: true, mascara: guardada }),
    }
  );
  assert.deepEqual(con.body, { ok: true, mascara: guardada });
  const sin = await pedirCartilago(
    pedido,
    { accion: 'cargar', anotador: 'em-01' },
    { iaUrl: 'http://127.0.0.1:1/ia/cartilago', fetchImpl: servicio(200, { ok: true }) }
  );
  assert.deepEqual(sin.body, { ok: true, mascara: null });
});

test('lo que rechaza el servicio llega con su motivo; lo demás es 502 o 504', async () => {
  const base = { iaUrl: 'http://127.0.0.1:1/ia/cartilago' };
  const cargar = { accion: 'cargar', anotador: 'zz-99' };
  const r403 = await pedirCartilago(pedido, cargar, {
    ...base,
    fetchImpl: servicio(403, { ok: false, motivo: 'anotador desconocido' }),
  });
  assert.deepEqual(r403, { status: 403, body: { ok: false, motivo: 'anotador desconocido' } });
  const r422 = await pedirCartilago(pedido, cargar, {
    ...base,
    fetchImpl: servicio(422, { ok: false, motivo: 'la máscara no calza' }),
  });
  assert.equal(r422.status, 422);
  const r500 = await pedirCartilago(pedido, cargar, { ...base, fetchImpl: servicio(500, 'boom') });
  assert.equal(r500.status, 502);
  const sinOk = await pedirCartilago(pedido, cargar, { ...base, fetchImpl: servicio(200, {}) });
  assert.equal(sinOk.status, 502);
  const caido = await pedirCartilago(pedido, cargar, {
    ...base,
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.equal(caido.status, 502);
  const lento = await pedirCartilago(pedido, cargar, {
    ...base,
    fetchImpl: async () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    },
  });
  assert.equal(lento.status, 504);
});

test('la configuración sale del entorno', () => {
  assert.deepEqual(configIaCartilago({ IA_CARTILAGO_URL: 'u', IA_CARTILAGO_TOKEN: 't' }), {
    iaUrl: 'u',
    iaToken: 't',
  });
  assert.deepEqual(configIaCartilago({}), { iaUrl: '', iaToken: '' });
});
