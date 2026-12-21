/**
 * La columna sin el visor: los nombres a partir de L5, entre qué vértebras va
 * cada Cobb, hacia dónde es la curva, y que las líneas que manda el servicio
 * den en la herramienta Cobb de verdad (el `_calculateCachedStats` de
 * CobbAngleTool, @cornerstonejs/tools 5.6.12) el ángulo agudo que se quiere.
 */
import { CobbAngleTool } from '@cornerstonejs/tools';

import {
  ETIQUETA_L5,
  PREFIJOS_COLUMNA,
  avisoColumna,
  convexidad,
  etiquetaCobb,
  flechaL5,
  indiceL5,
  limites,
  masCercana,
  nombres,
  textoCobb,
  type Vertebra,
} from './columna';
import { cambiaron, urlCorreccion, urlMedicion, type Punto } from './medicion';
import { avisoErrorPierna } from './pierna';

/** Una fila de `n` vértebras de 40 × 24 px, una cada 30 px hacia abajo, inclinadas según `grados(i)`. */
function fila(
  n: number,
  grados: (i: number) => number = () => 0,
  x = (_i: number) => 500
): Vertebra[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (grados(i) * Math.PI) / 180;
    const u: Punto = [Math.cos(a), Math.sin(a)];
    const v: Punto = [-Math.sin(a), Math.cos(a)];
    const c: Punto = [x(i), 100 + 30 * i];
    const p = (du: number, dv: number): Punto => [
      c[0] + du * u[0] + dv * v[0],
      c[1] + du * u[1] + dv * v[1],
    ];
    return {
      esquinas: [p(-20, -12), p(20, -12), p(-20, 12), p(20, 12)],
      puntaje: 0.7,
      cadena: true,
    };
  });
}

/** Las dos líneas de Cobb como las arma servicio_columna.lineas_cobb: hasta los mismos dos bordes verticales. */
function lineasCobb(sup: Vertebra, inf: Vertebra, ancho = 40): Punto[] {
  const medio = (a: Punto, b: Punto): Punto => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m1 = medio(sup.esquinas[0], sup.esquinas[1]);
  const m2 = medio(inf.esquinas[2], inf.esquinas[3]);
  const dir = (a: Punto, b: Punto): Punto => {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  };
  const u1 = dir(sup.esquinas[0], sup.esquinas[1]);
  const u2 = dir(inf.esquinas[2], inf.esquinas[3]);
  const xc = (m1[0] + m2[0]) / 2;
  const largo = Math.max(1.3 * ancho, Math.abs(m1[0] - m2[0]) / 2 + 0.8 * ancho);
  const linea = (m: Punto, u: Punto): Punto[] =>
    [xc - largo, xc + largo].map(x => {
      const t = (x - m[0]) / u[0];
      return [m[0] + t * u[0], m[1] + t * u[1]] as Punto;
    });
  return [...linea(m1, u1), ...linea(m2, u2)];
}

/** El ángulo que escribe CobbAngleTool para estos cuatro puntos. */
function anguloCobb(puntos: Punto[]): number {
  const herramienta = new CobbAngleTool() as unknown as {
    _calculateCachedStats: (anotacion: unknown, motor: unknown, elemento: unknown) => void;
  };
  const anotacion = {
    data: {
      handles: { points: puntos.map(([x, y]) => [x, y, 0]) },
      cachedStats: { imagen: {} as { angle?: number } },
    },
    invalidated: false,
  };
  const viewport = {
    element: null,
    worldToCanvas: (p: number[]) => [p[0], p[1]],
    canvasToWorld: (p: number[]) => [p[0], p[1], 0],
  };
  herramienta._calculateCachedStats(anotacion, null, { viewport });
  return anotacion.data.cachedStats.imagen.angle;
}

describe('los nombres salen de L5', () => {
  test('con L5 en la última de 17, la primera es T1', () => {
    const n = nombres(17, 16);
    expect(n[16]).toBe('L5');
    expect(n[12]).toBe('L1');
    expect(n[11]).toBe('T12');
    expect(n[0]).toBe('T1');
  });

  test('lo que queda bajo L5 no tiene nombre; sobre T1 siguen las cervicales', () => {
    const n = nombres(22, 18);
    expect(n.slice(19)).toEqual([null, null, null]);
    expect(n[18]).toBe('L5');
    expect(n[2]).toBe('T1');
    expect(n[1]).toBe('C7');
    expect(n[0]).toBe('C6');
  });

  test('si L5 queda más abajo que la última vértebra vista, los nombres se corren', () => {
    const n = nombres(17, 18); // el modelo no vio L4 ni L5
    expect(n[16]).toBe('L3');
    expect(n[2]).toBe('T1');
    expect(n[0]).toBe('C6');
  });
});

describe('la flecha de L5', () => {
  const v = fila(17);

  test('apunta a la vértebra más cercana a su punta', () => {
    expect(indiceL5(v, [540, 100 + 30 * 14 + 4])).toBe(14);
    expect(indiceL5(v, [300, 100 + 30 * 16 - 10])).toBe(16);
    expect(masCercana(v, [500, 100])).toBe(0);
  });

  test('más abajo de la última, cuenta los lugares que faltan', () => {
    expect(indiceL5(v, [520, 100 + 30 * 16 + 10])).toBe(16); // todavía sobre la última
    expect(indiceL5(v, [520, 100 + 30 * 17])).toBe(17);
    expect(indiceL5(v, [520, 100 + 30 * 18 + 5])).toBe(18);
  });

  test('la flecha que pone la IA apunta a la vértebra que eligió, desde su derecha', () => {
    const [punta, cola] = flechaL5(v[16]);
    expect(indiceL5(v, punta)).toBe(16);
    expect(punta[0]).toBeGreaterThan(520);
    expect(cola[0]).toBeGreaterThan(punta[0]);
    expect(punta[1]).toBeCloseTo(100 + 30 * 16, 5);
  });
});

describe('las líneas de Cobb', () => {
  // Una curva: de +12° arriba a −14° abajo (convexa hacia la izquierda de la imagen).
  const v = fila(17, i => (i <= 4 ? 12 : i >= 12 ? -14 : 12 - (26 * (i - 4)) / 8));
  const lineas = lineasCobb(v[4], v[12]);

  test('la herramienta Cobb escribe el ángulo agudo entre los platillos', () => {
    expect(anguloCobb(lineas)).toBeCloseTo(26, 3);
  });

  test('también si las vértebras límite quedan muy corridas de lado', () => {
    const corrida = fila(
      17,
      i => (i <= 4 ? 12 : -14),
      i => 500 + (i > 8 ? 150 : 0)
    );
    expect(anguloCobb(lineasCobb(corrida[4], corrida[12]))).toBeCloseTo(26, 3);
    const alReves = fila(
      17,
      i => (i <= 4 ? -20 : 15),
      i => 500 - (i > 8 ? 200 : 0)
    );
    expect(anguloCobb(lineasCobb(alReves[4], alReves[12]))).toBeCloseTo(35, 3);
  });

  test('las líneas se juntan hacia la concavidad', () => {
    expect(convexidad(lineas)).toBe('izq');
    expect(
      convexidad(
        lineasCobb(fila(17, i => (i < 8 ? -10 : 10))[2], fila(17, i => (i < 8 ? -10 : 10))[14])
      )
    ).toBe('der');
    // da igual el orden de los puntos de cada línea, o cuál se dibujó primero
    const [a, b, c, d] = lineas;
    expect(convexidad([b, a, d, c])).toBe('izq');
    expect(convexidad([c, d, a, b])).toBe('izq');
  });

  test('cada línea dice su vértebra límite, de arriba abajo', () => {
    expect(limites(v, lineas)).toEqual([4, 12]);
    const [a, b, c, d] = lineas;
    expect(limites(v, [c, d, a, b])).toEqual([4, 12]);
  });

  test('el texto nombra las vértebras según L5 y el lado del paciente', () => {
    expect(textoCobb(26.4, lineas, v, 16, 'derecha')).toEqual([
      'Cobb 26°',
      'T5–L1',
      'convexidad derecha',
    ]);
    expect(textoCobb(26.4, lineas, v, 15, 'derecha')).toEqual([
      'Cobb 26°',
      'T6–L2',
      'convexidad derecha',
    ]);
    expect(textoCobb(26.4, lineas, v, 16, 'izquierda')).toEqual([
      'Cobb 26°',
      'T5–L1',
      'convexidad izquierda',
    ]);
  });

  test('sin la flecha de L5 no nombra vértebras; sin orientación, dice el lado de la imagen', () => {
    expect(textoCobb(26.4, lineas, v, null, 'derecha')).toEqual(['Cobb 26°', 'convexidad derecha']);
    expect(textoCobb(9.6, lineas, v, 16, null)).toEqual([
      'Cobb 10°',
      'T5–L1',
      'convexidad a la izquierda de la imagen',
    ]);
    expect(textoCobb(9.6, lineas, null, null, null)).toEqual([
      'Cobb 10°',
      'convexidad a la izquierda de la imagen',
    ]);
  });
});

describe('lo que rodea a la medición', () => {
  const imageId =
    'dicomweb:https://ohif.example/api/wado?requestType=WADO&studyUID=1.2&seriesUID=1.2.3&objectUID=1.2.3.4&client=csf';
  const instancia = { Rows: 8900, Columns: 3400, PixelSpacing: [0.139, 0.139] };

  test('la URL de la medición y la de su corrección', () => {
    const url = urlMedicion(imageId, instancia, 'columna');
    expect(url).toContain('/api/ia/columna?');
    expect(new URL(url).searchParams.get('mm')).toBe('0.139');
    expect(new URL(urlCorreccion(url)).pathname).toBe('/api/ia/columna/correccion');
  });

  test('las etiquetas empiezan con los prefijos que se borran al volver a medir', () => {
    for (const curva of ['principal', 'alta', 'baja'] as const) {
      expect(PREFIJOS_COLUMNA.some(p => etiquetaCobb(curva).startsWith(p))).toBe(true);
    }
    expect(PREFIJOS_COLUMNA).toContain(ETIQUETA_L5);
  });

  test('un Cobb de cuatro puntos cambia si se mueve cualquiera', () => {
    const a: Punto[] = [
      [0, 0],
      [10, 0],
      [0, 50],
      [10, 52],
    ];
    expect(
      cambiaron(
        a,
        a.map(p => [...p] as Punto)
      )
    ).toBe(false);
    expect(
      cambiaron(a, [
        [0, 0],
        [10, 0],
        [0, 50],
        [10, 53],
      ])
    ).toBe(true);
  });

  test('el aviso dice si la fila quedó incompleta', () => {
    const base = { ok: true, vertebras: [], l5: 0, curvas: [] };
    expect(avisoColumna(base).tipo).toBe('success');
    const incompleta = avisoColumna({ ...base, aviso: 'solo reconoce 13 vértebras seguidas' });
    expect(incompleta.tipo).toBe('warning');
    expect(incompleta.mensaje).toContain('13 vértebras');
  });

  test('si no es columna ni pierna, el aviso dice los dos motivos', () => {
    const aviso = avisoErrorPierna(
      422,
      { motivo: 'no se ve la rodilla' },
      'solo 6 vértebras seguidas'
    );
    expect(aviso).toContain('solo 6 vértebras seguidas');
    expect(aviso).toContain('no se ve la rodilla');
    expect(avisoErrorPierna(422, { motivo: 'no se ve la rodilla' })).toContain(
      'pierna completa medible'
    );
  });
});
