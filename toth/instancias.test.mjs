/**
 * Qué imágenes puede pedir un enlace para compartir.
 *
 *   node --test toth/instancias.test.mjs
 *
 * El caso que importa: un enlace al estudio A que pide /wado (o una ruta de
 * IA) con el studyUID de A y la serie y el objeto de B. La compuerta mira sólo
 * el studyUID; esto mira que el objeto esté en el manifiesto de A.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  crearRegistroDeEstudios,
  instanciasDelManifiesto,
  instanciasPedidas,
} from './instancias.mjs';

const A = '1.2.840.1.111';
const SERIE_A = '1.2.840.1.111.1';
const OBJ_A1 = '1.2.840.1.111.1.1';
const OBJ_A2 = '1.2.840.1.111.1.2';
const SERIE_B = '1.2.840.1.222.1';
const OBJ_B = '1.2.840.1.222.1.1';

function manifiesto(studyUID, series) {
  return {
    studies: [
      {
        StudyInstanceUID: studyUID,
        series: Object.entries(series).map(([serie, objetos]) => ({
          SeriesInstanceUID: serie,
          instances: objetos.map(sop => ({
            metadata: { StudyInstanceUID: studyUID, SeriesInstanceUID: serie, SOPInstanceUID: sop },
            url: `dicomweb:https://x/api/wado?objectUID=${sop}`,
          })),
        })),
      },
    ],
  };
}

const q = o => new URLSearchParams(o);

// --- instanciasPedidas -------------------------------------------------------

test('/wado pide su serie y su objeto', () => {
  const params = q({ client: 'demo', studyUID: A, seriesUID: SERIE_B, objectUID: OBJ_B });
  assert.deepEqual(instanciasPedidas('/wado', params), [[SERIE_B, OBJ_B]]);
});

test('/wado sin serie u objeto igual se revisa (y no va a estar)', () => {
  assert.deepEqual(instanciasPedidas('/wado', q({ client: 'demo', studyUID: A })), [['', '']]);
});

test('las rutas de IA de una imagen se leen con el parser de su handler', () => {
  const params = q({
    client: 'demo',
    studyUID: A,
    seriesUID: SERIE_B,
    objectUID: OBJ_B,
    filas: '100',
    columnas: '100',
  });
  for (const ruta of ['/ia/caderas', '/ia/pierna', '/ia/columna', '/ia/edadosea']) {
    assert.deepEqual(instanciasPedidas(ruta, params), [[SERIE_B, OBJ_B]], ruta);
  }
});

test('/ia/dxa pide todas sus partes', () => {
  const params = q({
    client: 'demo',
    studyUID: A,
    partes: `jpeg:${SERIE_A}:${OBJ_A1},jpeg:${SERIE_B}:${OBJ_B}`,
  });
  assert.deepEqual(instanciasPedidas('/ia/dxa', params), [
    [SERIE_A, OBJ_A1],
    [SERIE_B, OBJ_B],
  ]);
});

test('/ia/mama pide todas sus vistas', () => {
  const params = q({
    client: 'demo',
    studyUID: A,
    vistas: `RCC:${SERIE_A}:${OBJ_A1}:3000,LCC:${SERIE_B}:${OBJ_B}:3000`,
  });
  assert.deepEqual(instanciasPedidas('/ia/mama', params), [
    [SERIE_A, OBJ_A1],
    [SERIE_B, OBJ_B],
  ]);
});

test('un pedido de IA mal formado no pide nada: su handler responde 400', () => {
  const params = q({ client: 'demo', studyUID: A, seriesUID: 'x', objectUID: OBJ_B });
  assert.deepEqual(instanciasPedidas('/ia/caderas', params), []);
});

test('el manifiesto y las correcciones no bajan instancias sueltas', () => {
  const params = q({ client: 'demo', studyUID: A, seriesUID: SERIE_B, objectUID: OBJ_B });
  assert.equal(instanciasPedidas(`/study/${A}`, params), null);
  assert.equal(instanciasPedidas('/ia/caderas/correccion', params), null);
});

// --- instanciasDelManifiesto -------------------------------------------------

test('el manifiesto da sus pares serie/objeto', () => {
  const pares = instanciasDelManifiesto(manifiesto(A, { [SERIE_A]: [OBJ_A1, OBJ_A2] }), A);
  assert.equal(pares.size, 2);
});

test('un manifiesto de otro estudio no autoriza nada', () => {
  const pares = instanciasDelManifiesto(manifiesto('1.2.840.1.222', { [SERIE_B]: [OBJ_B] }), A);
  assert.equal(pares.size, 0);
});

test('un manifiesto vacío o raro no lanza', () => {
  for (const raro of [null, {}, { studies: null }, { studies: [null] }, { studies: [{ StudyInstanceUID: A, series: [null] }] }]) {
    assert.equal(instanciasDelManifiesto(raro, A).size, 0);
  }
});

// --- crearRegistroDeEstudios -------------------------------------------------

function registro(opciones = {}) {
  let t = 1_000_000;
  const llamadas = [];
  let respuesta = manifiesto(A, { [SERIE_A]: [OBJ_A1] });
  const r = crearRegistroDeEstudios({
    bajarManifiesto: async (client, studyUID) => {
      llamadas.push([client, studyUID]);
      if (respuesta instanceof Error) throw respuesta;
      return respuesta;
    },
    ahora: () => t,
    ...opciones,
  });
  return {
    r,
    llamadas,
    avanzar: ms => (t += ms),
    responder: m => (respuesta = m),
  };
}

test('autoriza un objeto de su estudio y rechaza uno de otro', async () => {
  const { r } = registro();
  assert.equal(await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]), true);
  assert.equal(await r.autoriza('demo', A, [[SERIE_B, OBJ_B]]), false);
});

test('el objeto tiene que estar en ESA serie', async () => {
  const { r } = registro();
  assert.equal(await r.autoriza('demo', A, [[SERIE_B, OBJ_A1]]), false);
});

test('basta un par ajeno para rechazar el pedido entero', async () => {
  const { r } = registro();
  assert.equal(await r.autoriza('demo', A, [[SERIE_A, OBJ_A1], [SERIE_B, OBJ_B]]), false);
});

test('cientos de imágenes a la vez bajan el manifiesto una sola vez', async () => {
  const { r, llamadas } = registro();
  const todas = await Promise.all(
    Array.from({ length: 200 }, () => r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]))
  );
  assert.ok(todas.every(Boolean));
  assert.equal(llamadas.length, 1);
});

test('un objeto ajeno repetido no vuelve a bajar el manifiesto antes de tiempo', async () => {
  const { r, llamadas, avanzar } = registro();
  await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]);
  for (let i = 0; i < 50; i++) {
    avanzar(100);
    assert.equal(await r.autoriza('demo', A, [[SERIE_B, OBJ_B]]), false);
  }
  assert.equal(llamadas.length, 1);
});

test('una imagen que llegó después se autoriza al refrescar el manifiesto', async () => {
  const { r, llamadas, avanzar, responder } = registro();
  await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]);
  responder(manifiesto(A, { [SERIE_A]: [OBJ_A1, OBJ_A2] }));
  avanzar(31_000);
  assert.equal(await r.autoriza('demo', A, [[SERIE_A, OBJ_A2]]), true);
  assert.equal(llamadas.length, 2);
});

test('el manifiesto se vuelve a pedir al vencer', async () => {
  const { r, llamadas, avanzar } = registro();
  await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]);
  avanzar(16 * 60_000);
  await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]);
  assert.equal(llamadas.length, 2);
});

test('si el manifiesto no llega, lanza y no se recuerda', async () => {
  const { r, llamadas, responder } = registro();
  responder(new Error('relay caído'));
  await assert.rejects(r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]));
  responder(manifiesto(A, { [SERIE_A]: [OBJ_A1] }));
  assert.equal(await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]), true);
  assert.equal(llamadas.length, 2);
});

test('el manifiesto que pasó hacia el visor ahorra bajarlo', async () => {
  const { r, llamadas } = registro();
  r.sembrar('demo', A, manifiesto(A, { [SERIE_A]: [OBJ_A1] }));
  assert.equal(await r.autoriza('demo', A, [[SERIE_A, OBJ_A1]]), true);
  assert.equal(llamadas.length, 0);
});

test('el centro es parte de la clave', async () => {
  const { r, llamadas } = registro();
  r.sembrar('demo', A, manifiesto(A, { [SERIE_A]: [OBJ_A1] }));
  await r.autoriza('otro', A, [[SERIE_A, OBJ_A1]]);
  assert.deepEqual(llamadas, [['otro', A]]);
});

test('se olvida el estudio más viejo al pasar del máximo', async () => {
  const { r, llamadas } = registro({ maxEstudios: 2 });
  r.sembrar('demo', '1.2.840.1.1', manifiesto('1.2.840.1.1', {}));
  r.sembrar('demo', '1.2.840.1.2', manifiesto('1.2.840.1.2', {}));
  r.sembrar('demo', A, manifiesto(A, { [SERIE_A]: [OBJ_A1] }));
  await r.autoriza('demo', '1.2.840.1.2', [[SERIE_A, OBJ_A1]]);
  assert.equal(llamadas.length, 0);
  await r.autoriza('demo', '1.2.840.1.1', [[SERIE_A, OBJ_A1]]);
  assert.equal(llamadas.length, 1);
});
