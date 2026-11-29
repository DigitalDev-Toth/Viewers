/**
 * «Medir IA» en una mamografía: lo que el servidor del visor hace con
 * /api/ia/mama.
 *
 *   node --test toth/ia-mama.test.mjs
 *
 * Sin red: el relay y el servicio son un `fetch` de mentira.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { authorizeApiRequest } from './api-gate.mjs';
import {
  COLUMNAS,
  analizarMama,
  configIaMama,
  parsePedidoMama,
  urlServicioMama,
  wadoMama,
} from './ia-mama.mjs';

const ESTUDIO = '1.2.840.1.1';
const PREVIA = '1.2.840.1.9';
const parte = (vista, n, columnas = 3328) => `${vista}:1.2.840.1.2.${n}:1.2.840.1.3.${n}:${columnas}`;
const VISTAS = ['RCC', 'LCC', 'RMLO', 'LMLO'].map((v, i) => parte(v, i + 1)).join(',');
const VISTAS_PREVIA = ['RCC', 'LCC', 'RMLO', 'LMLO'].map((v, i) => parte(v, i + 11)).join(',');
const q = obj => new URLSearchParams(obj);
const pedidoDe = obj => {
  const r = parsePedidoMama(q(obj));
  assert.ok(r.pedido, r.message);
  return r.pedido;
};

test('parsePedidoMama: acepta las 4 vistas y una previa', () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: VISTAS_PREVIA });
  assert.equal(p.vistas.length, 4);
  assert.equal(p.previa.length, 4);
  assert.deepEqual(p.vistas[0], { vista: 'RCC', seriesUID: '1.2.840.1.2.1', objectUID: '1.2.840.1.3.1', columnas: 3328 });
});

test('parsePedidoMama: sin previa también, y con menos vistas', () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: parte('LCC', 1) });
  assert.deepEqual(p.previa, []);
  assert.equal(p.previaUID, '');
});

test('parsePedidoMama: rechaza lo que no tiene forma conocida', () => {
  const casos = [
    { client: 'csf/../x', studyUID: ESTUDIO, vistas: VISTAS },
    { client: 'csf', studyUID: 'abc', vistas: VISTAS },
    { client: 'csf', studyUID: ESTUDIO, vistas: '' },
    { client: 'csf', studyUID: ESTUDIO, vistas: parte('RML', 1) },
    { client: 'csf', studyUID: ESTUDIO, vistas: `${parte('RCC', 1)},${parte('RCC', 2)}` },
    { client: 'csf', studyUID: ESTUDIO, vistas: `${parte('RCC', 1)}:extra` },
    { client: 'csf', studyUID: ESTUDIO, vistas: parte('RCC', 1, 0) },
    { client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: ESTUDIO, previa: VISTAS_PREVIA },
    { client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: '' },
    { client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previa: VISTAS_PREVIA },
  ];
  for (const c of casos) {
    const r = parsePedidoMama(q(c));
    assert.equal(r.pedido, undefined, JSON.stringify(c));
    assert.equal(r.status, 400);
  }
});

test('compuerta: un enlace para compartir no puede pedir una previa; el de sesión sí', () => {
  const base = { client: 'csf', studyUID: ESTUDIO, vistas: VISTAS };
  const enlace = { client: 'csf', study_iuid: ESTUDIO, scope: 'view' };
  const sesion = { client: 'csf', scope: 'session' };
  assert.equal(authorizeApiRequest('/ia/mama', q(base), enlace), null);
  const conPrevia = q({ ...base, previaUID: PREVIA, previa: VISTAS_PREVIA });
  assert.equal(authorizeApiRequest('/ia/mama', conPrevia, enlace)?.status, 403);
  assert.equal(authorizeApiRequest('/ia/mama', conPrevia, sesion), null);
  // Otro centro, nunca.
  assert.equal(authorizeApiRequest('/ia/mama', q({ ...base, client: 'otro' }), sesion)?.status, 403);
  // La previa de otro estudio con el enlace del estudio: tampoco (el parámetro vacío cuenta).
  assert.equal(authorizeApiRequest('/ia/mama', q({ ...base, previaUID: '' }), enlace)?.status, 403);
});

test('wadoMama: pide el JPEG a 1.536 columnas, nunca más grande que el original', () => {
  const grande = new URL(wadoMama('csf', ESTUDIO, { seriesUID: '1.2', objectUID: '1.3', columnas: 3328 }), 'http://x');
  assert.equal(grande.searchParams.get('columns'), String(COLUMNAS));
  assert.equal(grande.searchParams.get('contentType'), 'image/jpeg');
  assert.equal(grande.searchParams.get('studyUID'), ESTUDIO);
  const chica = new URL(wadoMama('csf', ESTUDIO, { seriesUID: '1.2', objectUID: '1.3', columnas: 1200 }), 'http://x');
  assert.equal(chica.searchParams.has('columns'), false);
});

test('urlServicioMama: conserva la query del túnel y dice dónde cortar', () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: VISTAS_PREVIA });
  const url = new URL(
    urlServicioMama('http://relay/ia/pierna?client=supermicro&ia=mama', p, [
      { rol: 'a', vista: 'RCC', datos: Buffer.alloc(3) },
      { rol: 'p', vista: 'RCC', datos: Buffer.alloc(5) },
    ])
  );
  assert.equal(url.searchParams.get('client'), 'supermicro');
  assert.equal(url.searchParams.get('ia'), 'mama');
  assert.equal(url.searchParams.get('centro'), 'csf');
  assert.equal(url.searchParams.get('previaUID'), PREVIA);
  assert.equal(url.searchParams.get('partes'), 'aRCC:3,pRCC:5');
});

/** Un relay y un servicio de mentira: cada JPEG pesa `tam(estudio)` bytes. */
function falso({ tam = () => 100, faltan = new Set(), servicio = { status: 200, body: { ok: true, vistas: {} } } } = {}) {
  const llamadas = { wado: [], servicio: [] };
  const fetchImpl = async (url, opciones = {}) => {
    const u = new URL(url);
    if (u.pathname === '/wado') {
      llamadas.wado.push(u);
      const estudio = u.searchParams.get('studyUID');
      if (faltan.has(u.searchParams.get('objectUID'))) {
        return new Response('no', { status: 404 });
      }
      return new Response(Buffer.alloc(tam(estudio), 1), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    }
    llamadas.servicio.push({ url: u, opciones });
    return new Response(JSON.stringify(servicio.body), {
      status: servicio.status,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetchImpl, llamadas };
}

const opciones = extra => ({ relayBase: 'http://relay', relayToken: 't', iaUrl: 'http://ia/ia/mama', ...extra });

test('analizarMama: baja las 8 imágenes y las manda juntas', async () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: VISTAS_PREVIA });
  const { fetchImpl, llamadas } = falso();
  const r = await analizarMama(p, opciones({ fetchImpl }));
  assert.equal(r.status, 200);
  assert.equal(llamadas.wado.length, 8);
  assert.equal(llamadas.servicio.length, 1);
  const { url, opciones: o } = llamadas.servicio[0];
  assert.equal(url.searchParams.get('partes').split(',').length, 8);
  assert.ok(url.searchParams.get('partes').startsWith('aRCC:100,aLCC:100,aRMLO:100,aLMLO:100,pRCC:100'));
  assert.equal(o.body.length, 800);
  assert.equal(o.headers.authorization, undefined); // sin IA_MAMA_TOKEN no se manda
  assert.equal(r.body.previaOmitida, undefined);
});

test('analizarMama: si con la previa no cabe en el túnel, va sin ella y lo dice', async () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: VISTAS_PREVIA });
  const { fetchImpl, llamadas } = falso({ tam: () => 500 });
  const r = await analizarMama(p, opciones({ fetchImpl, maxBytesRelay: 3000 }));
  assert.equal(r.status, 200);
  assert.equal(r.body.previaOmitida, true);
  assert.equal(llamadas.servicio[0].url.searchParams.get('partes').split(',').length, 4);
  assert.equal(llamadas.servicio[0].url.searchParams.has('previaUID'), false);
});

test('analizarMama: una imagen de la previa que falta no frena; una de la actual, sí', async () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS, previaUID: PREVIA, previa: VISTAS_PREVIA });
  const sinPrevia = falso({ faltan: new Set(['1.2.840.1.3.11']) });
  const r = await analizarMama(p, opciones({ fetchImpl: sinPrevia.fetchImpl }));
  assert.equal(r.status, 200);
  assert.equal(sinPrevia.llamadas.servicio[0].url.searchParams.get('partes').split(',').length, 7);
  const sinActual = falso({ faltan: new Set(['1.2.840.1.3.1']) });
  const r2 = await analizarMama(p, opciones({ fetchImpl: sinActual.fetchImpl }));
  assert.equal(r2.status, 404);
  assert.equal(sinActual.llamadas.servicio.length, 0);
});

test('analizarMama: 422 del servicio pasa; un 401 es falla del camino', async () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS });
  const ilegible = falso({ servicio: { status: 422, body: { ok: false, motivo: 'nada' } } });
  assert.deepEqual(await analizarMama(p, opciones({ fetchImpl: ilegible.fetchImpl })), {
    status: 422,
    body: { ok: false, motivo: 'nada' },
  });
  const clave = falso({ servicio: { status: 401, body: { detail: 'clave' } } });
  assert.equal((await analizarMama(p, opciones({ fetchImpl: clave.fetchImpl }))).status, 502);
});

test('analizarMama: sin IA_MAMA_URL responde 503; el token va como Bearer', async () => {
  const p = pedidoDe({ client: 'csf', studyUID: ESTUDIO, vistas: VISTAS });
  assert.equal((await analizarMama(p, opciones({ iaUrl: '' }))).status, 503);
  const { fetchImpl, llamadas } = falso();
  await analizarMama(p, opciones({ fetchImpl, iaToken: 'secreto' }));
  assert.equal(llamadas.servicio[0].opciones.headers.authorization, 'Bearer secreto');
  assert.deepEqual(configIaMama({ IA_MAMA_URL: 'u', IA_MAMA_TOKEN: 'k' }), { iaUrl: 'u', iaToken: 'k' });
});
