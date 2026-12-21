import fs from 'fs';
import path from 'path';

import {
  EDAD_MAX_MESES,
  MAX_PROBABLES,
  aniosYMeses,
  AVISO_PREINFORME,
  avisoEdadOsea,
  avisoErrorEdadOsea,
  cuerpoCorreccion,
  diferenciaConCronologica,
  diferenciaEnDe,
  esEdadOsea,
  esTextoEdad,
  esquinasRegion,
  mesesCorreccion,
  resultadoEdadOsea,
  textoDe,
  textoDiferencia,
  textoEdad,
  textoInforme,
  textoPorcentaje,
  type InstanciaEdadOsea,
} from './edadosea';
import { urlCorreccion, urlMedicion } from './medicion';
import { esTelerradiografia } from './pierna';

// Todo inventado: UID cortos, un visor de ejemplo y un centro de ejemplo.
const WADO =
  'dicomweb:https://visor.example/api/wado?requestType=WADO&studyUID=1.2.840.1.1&seriesUID=1.2.840.1.2' +
  '&objectUID=1.2.840.1.3&client=centro&contentType=application/dicom&transferSyntax=*';

// Una placa de carpo y mano como suele llegar: sin descripciones útiles.
const MANO: InstanciaEdadOsea = {
  Modality: 'CR',
  BodyPartExamined: 'HAND',
  StudyDescription: 'NA',
  SeriesDescription: '',
  Rows: 2494,
  Columns: 2048,
};

// Como responde el servidor del visor: los campos del servicio y el sexo con que se estimó. Valores inventados.
const INFORME = [
  'Edad ósea (Greulich y Pyle): 9 años 2 meses.',
  'Edad cronológica: 9 años 6 meses.',
  '2 desviaciones estándar para la edad: 20 meses.',
];
const RESPUESTA = {
  ok: true,
  modelo: 'edadosea-prueba',
  licencia: 'licencia-de-prueba',
  edad_osea_meses: 110,
  edad_osea: '9 años 2 meses',
  lamina_meses: 106,
  lamina: '8 años 10 meses',
  incertidumbre_meses: 9,
  probables: [
    { lamina_meses: 106, lamina: '8 años 10 meses', probabilidad: 0.46 },
    { lamina_meses: 120, lamina: '10 años', probabilidad: 0.31 },
    { lamina_meses: 94, lamina: '7 años 10 meses', probabilidad: 0.12 },
  ],
  probables_origen: 'distribución del modelo',
  advertencia: 'advertencia de prueba',
  edad_cronologica_meses: 114,
  edad_cronologica: '9 años 6 meses',
  diferencia_meses: -4,
  dos_de_meses: 20.46,
  diferencia_de: -0.4,
  informe: INFORME.join('\n'),
  region: [120, 80, 1900, 2400],
  avisos: ['aviso de prueba'],
  segundos: 0.4,
  sexo: 'F',
};

// Lo que el radiólogo pidió que no aparezca en la pantalla ni en el informe: calificar el resultado.
const CALIFICATIVOS =
  /concordan|discordan|adelant|retras|atras|acorde|\bnormal(es|idad)?\b|anormal|avanzad|precoz|precoces|tard[ií]|patol[oó]gic/i;

describe('esEdadOsea', () => {
  it('reconoce la placa por la parte del cuerpo, en español o en inglés, con o sin tilde', () => {
    for (const parte of [
      'HAND',
      'hand',
      'MANO',
      'Mano izquierda',
      'CARPO',
      'WRIST',
      'MUÑECA',
      'muneca',
      'HANDS',
    ]) {
      expect(esEdadOsea({ ...MANO, BodyPartExamined: parte })).toBe(true);
    }
    expect(esEdadOsea({ ...MANO, Modality: 'DX' })).toBe(true);
  });

  it('o por la descripción del estudio o de la serie, cuando la parte del cuerpo no dice nada', () => {
    const sinParte = { ...MANO, BodyPartExamined: undefined };
    for (const d of [
      'EDAD OSEA',
      'Edad ósea',
      'RX EDAD ÓSEA (CARPO)',
      'edad_osea',
      'Rx carpo izquierdo',
    ]) {
      expect(esEdadOsea({ ...sinParte, StudyDescription: d })).toBe(true);
      expect(esEdadOsea({ ...sinParte, SeriesDescription: d })).toBe(true);
    }
  });

  it('si nada lo dice, no lo es: el botón sigue yendo a caderas', () => {
    const sinParte = { ...MANO, BodyPartExamined: undefined };
    expect(esEdadOsea(sinParte)).toBe(false); // descripciones «NA» y vacía
    expect(
      esEdadOsea({ ...sinParte, StudyDescription: undefined, SeriesDescription: undefined })
    ).toBe(false);
    for (const [parte, d] of [
      ['PELVIS', 'RX PELVIS AP'],
      ['HIP', 'Caderas'],
      ['', 'TELERRADIOGRAFIA EEII'],
      ['CHEST', 'Tórax AP'],
      ['SKULL', 'Edad gestacional'],
      ['', 'Estudio óseo'],
    ]) {
      expect(esEdadOsea({ ...MANO, BodyPartExamined: parte, StudyDescription: d })).toBe(false);
    }
    expect(esEdadOsea(undefined)).toBe(false);
  });

  it('sólo en CR o DX', () => {
    for (const modalidad of ['MG', 'CT', 'MR', 'US', 'SR', 'BMD', 'SC', '', undefined]) {
      expect(esEdadOsea({ ...MANO, Modality: modalidad })).toBe(false);
    }
    expect(esEdadOsea({ ...MANO, Modality: ' cr ' })).toBe(true);
  });

  it('una placa alta no es una mano aunque lo diga: es pierna o columna', () => {
    const alta = { ...MANO, StudyDescription: 'EDAD OSEA', Rows: 9000, Columns: 3000 };
    expect(esTelerradiografia(alta)).toBe(true);
    expect(esEdadOsea(alta)).toBe(false);
    // Sin tamaño no se puede decir que sea alta: vale lo que digan los rótulos.
    expect(esEdadOsea({ ...MANO, Rows: undefined, Columns: undefined })).toBe(true);
  });
});

describe('las edades en años y meses', () => {
  it('se parten en años y meses enteros', () => {
    expect(aniosYMeses(110)).toEqual({ anios: 9, meses: 2 });
    expect(aniosYMeses(110.4)).toEqual({ anios: 9, meses: 2 });
    expect(aniosYMeses(119.6)).toEqual({ anios: 10, meses: 0 }); // el redondeo no deja «9 años 12 meses»
    expect(aniosYMeses(7)).toEqual({ anios: 0, meses: 7 });
    expect(aniosYMeses(-3)).toEqual({ anios: 0, meses: 0 });
  });

  it('se escriben como el servicio, con singular y sin la parte que vale cero', () => {
    expect(textoEdad(110)).toBe('9 años 2 meses');
    expect(textoEdad(106)).toBe('8 años 10 meses');
    expect(textoEdad(13)).toBe('1 año 1 mes');
    expect(textoEdad(108)).toBe('9 años');
    expect(textoEdad(12)).toBe('1 año');
    expect(textoEdad(10)).toBe('10 meses');
    expect(textoEdad(1)).toBe('1 mes');
    expect(textoEdad(0)).toBe('0 meses');
  });

  it('se reconoce el texto que es una edad y nada más', () => {
    for (const t of [
      '9 años 6 meses',
      '1 año 1 mes',
      '9 años',
      '1 año',
      '10 meses',
      '1 mes',
      '0 meses',
    ]) {
      expect(esTextoEdad(t)).toBe(true);
    }
    for (const t of [
      '',
      '9 años 6 meses.',
      '9 años 6 meses, algo más',
      'nueve años',
      '9',
      114,
      null,
      undefined,
    ]) {
      expect(esTextoEdad(t)).toBe(false);
    }
  });
});

describe('la diferencia con la edad cronológica', () => {
  it('en meses lleva signo: ósea − cronológica', () => {
    expect(textoDiferencia(-4)).toBe('−4 meses');
    expect(textoDiferencia(9)).toBe('+9 meses');
    expect(textoDiferencia(1)).toBe('+1 mes');
    expect(textoDiferencia(-1)).toBe('−1 mes');
    expect(textoDiferencia(0)).toBe('0 meses');
    expect(textoDiferencia(-0.2)).toBe('0 meses');
    expect(textoDiferencia(-3.6)).toBe('−4 meses');
  });

  it('en DE es (ósea − cronológica) / (2 DE / 2), con un decimal', () => {
    expect(diferenciaEnDe(110, 114, 20.46)).toBe(-0.4); // −4 / 10,23 = −0,39
    expect(diferenciaEnDe(102, 114, 20.46)).toBe(-1.2);
    expect(diferenciaEnDe(126, 114, 20.46)).toBe(1.2);
    expect(diferenciaEnDe(134.46, 114, 20.46)).toBe(2);
    expect(Object.is(diferenciaEnDe(114, 114, 20.46), 0)).toBe(true);
    expect(Object.is(diferenciaEnDe(113.8, 114, 20.46), 0)).toBe(true); // sin «−0»
  });

  it('sin las 2 DE para la edad no hay diferencia en DE', () => {
    for (const dosDe of [null, 0, -3, NaN]) {
      expect(diferenciaEnDe(110, 114, dosDe)).toBeNull();
    }
  });

  it('se escribe con coma, signo y «DE»', () => {
    expect(textoDe(-0.4)).toBe('−0,4 DE');
    expect(textoDe(1.2)).toBe('+1,2 DE');
    expect(textoDe(2)).toBe('+2,0 DE');
    expect(textoDe(-0.39)).toBe('−0,4 DE');
    expect(textoDe(0)).toBe('0,0 DE');
    expect(textoDe(-0.04)).toBe('0,0 DE');
  });

  it('sin corrección valen las cifras del servicio', () => {
    const r = resultadoEdadOsea({ ...RESPUESTA, diferencia_meses: -4.2, diferencia_de: -0.41 });
    expect(diferenciaConCronologica(r, null)).toEqual({ meses: -4.2, de: -0.41 });
  });

  it('si el servicio no las dio, salen del valor fino del modelo', () => {
    const { diferencia_meses: _m, diferencia_de: _d, ...sinDiferencias } = RESPUESTA;
    const r = resultadoEdadOsea({ ...sinDiferencias, edad_osea_meses: 110.4 });
    const d = diferenciaConCronologica(r, null);
    expect(d.meses).toBeCloseTo(-3.6);
    expect(d.de).toBe(-0.4); // −3,6 / 10,23 = −0,35
  });

  it('con la edad corregida se recalculan las dos con el valor del campo', () => {
    const r = resultadoEdadOsea(RESPUESTA);
    expect(diferenciaConCronologica(r, 102)).toEqual({ meses: -12, de: -1.2 });
    expect(diferenciaConCronologica(r, 126)).toEqual({ meses: 12, de: 1.2 });
    expect(diferenciaConCronologica(r, 114)).toEqual({ meses: 0, de: 0 });
  });

  it('sin las 2 DE para la edad sólo va en meses, y sin edad cronológica no hay diferencia', () => {
    const { dos_de_meses: _, ...sinDosDe } = RESPUESTA;
    const r = resultadoEdadOsea(sinDosDe);
    expect(diferenciaConCronologica(r, null)).toEqual({ meses: -4, de: null }); // aunque venga diferencia_de
    expect(diferenciaConCronologica(r, 102)).toEqual({ meses: -12, de: null });
    const { edad_cronologica_meses: _c, edad_cronologica: _t, ...sinEdad } = RESPUESTA;
    expect(diferenciaConCronologica(resultadoEdadOsea(sinEdad), null)).toBeNull();
    expect(diferenciaConCronologica(resultadoEdadOsea(sinEdad), 102)).toBeNull();
  });
});

describe('las láminas más probables', () => {
  it('vienen de mayor a menor, con su edad y su probabilidad, y se escriben en porcentaje', () => {
    const r = resultadoEdadOsea(RESPUESTA);
    expect(r.probables).toEqual([
      { laminaMeses: 106, lamina: '8 años 10 meses', probabilidad: 0.46 },
      { laminaMeses: 120, lamina: '10 años', probabilidad: 0.31 },
      { laminaMeses: 94, lamina: '7 años 10 meses', probabilidad: 0.12 },
    ]);
    expect(r.probables.map(p => textoPorcentaje(p.probabilidad))).toEqual(['46 %', '31 %', '12 %']);
    expect(r.probablesAproximadas).toBe(false);
    expect(textoPorcentaje(1)).toBe('100 %');
    expect(textoPorcentaje(0.004)).toBe('0 %');
    expect(textoPorcentaje(0.555)).toBe('56 %');
  });

  it('no pasan de tres, se ordenan y la que no tiene forma conocida se descarta', () => {
    const r = resultadoEdadOsea({
      ...RESPUESTA,
      probables: [
        { lamina_meses: 94, probabilidad: 0.1 }, // sin nombre: se escribe desde los meses
        { lamina_meses: 106, lamina: '8 años 10 meses', probabilidad: 0.4 },
        { lamina_meses: 132, lamina: '11 años', probabilidad: 0.05 },
        { lamina_meses: 120, lamina: '10 años', probabilidad: 0.3 },
        { lamina_meses: 106.5, lamina: 'no es una lámina', probabilidad: 0.9 },
        { lamina_meses: 300, lamina: 'fuera del atlas', probabilidad: 0.9 },
        { lamina_meses: 108, lamina: 'más de uno', probabilidad: 1.2 },
        { lamina_meses: 108, lamina: 'negativa', probabilidad: -0.1 },
        { lamina_meses: 108, lamina: 'como texto', probabilidad: '0.9' },
        { lamina: 'sin edad', probabilidad: 0.9 },
        null,
        'x',
      ],
    });
    expect(r.probables).toEqual([
      { laminaMeses: 106, lamina: '8 años 10 meses', probabilidad: 0.4 },
      { laminaMeses: 120, lamina: '10 años', probabilidad: 0.3 },
      { laminaMeses: 94, lamina: '7 años 10 meses', probabilidad: 0.1 },
    ]);
    expect(r.probables).toHaveLength(MAX_PROBABLES);
  });

  it('pueden ser menos de dos o no venir', () => {
    expect(resultadoEdadOsea({ ...RESPUESTA, probables: [] }).probables).toEqual([]);
    expect(resultadoEdadOsea({ ...RESPUESTA, probables: undefined }).probables).toEqual([]);
    expect(
      resultadoEdadOsea({ ...RESPUESTA, probables: { 0: RESPUESTA.probables[0] } }).probables
    ).toEqual([]);
    expect(
      resultadoEdadOsea({ ...RESPUESTA, probables: RESPUESTA.probables.slice(0, 1) }).probables
    ).toHaveLength(1);
  });

  it('se marcan como aproximadas si no salen de la distribución del modelo', () => {
    const con = (origen: unknown) =>
      resultadoEdadOsea({ ...RESPUESTA, probables_origen: origen }).probablesAproximadas;
    expect(con('aproximada con el error de validación')).toBe(true);
    expect(con('Aproximada con otra cosa')).toBe(true);
    expect(con('  aproximadas')).toBe(true);
    expect(con('distribución del modelo')).toBe(false);
    expect(con(undefined)).toBe(false);
    expect(con(7)).toBe(false);
  });
});

describe('textoInforme', () => {
  it('tiene exactamente el formato que pidió el radiólogo, y es el mismo texto del servicio', () => {
    const informe = textoInforme(110, { edadCronologica: '9 años 6 meses', dosDeMeses: 20.46 });
    expect(informe.split('\n')).toEqual(INFORME);
    expect(informe).toBe(
      'Edad ósea (Greulich y Pyle): 9 años 2 meses.\nEdad cronológica: 9 años 6 meses.\n2 desviaciones estándar para la edad: 20 meses.'
    );
    const r = resultadoEdadOsea(RESPUESTA);
    expect(textoInforme(r.edadOseaMeses, r)).toBe(RESPUESTA.informe);
  });

  it('la segunda línea va sólo con edad cronológica y la tercera sólo con las 2 DE para la edad', () => {
    expect(textoInforme(96)).toBe('Edad ósea (Greulich y Pyle): 8 años.');
    expect(textoInforme(96, {})).toBe('Edad ósea (Greulich y Pyle): 8 años.');
    expect(textoInforme(96, { edadCronologica: '', dosDeMeses: null })).toBe(
      'Edad ósea (Greulich y Pyle): 8 años.'
    );
    expect(textoInforme(96, { edadCronologica: '8 años 3 meses' })).toBe(
      'Edad ósea (Greulich y Pyle): 8 años.\nEdad cronológica: 8 años 3 meses.'
    );
    for (const dosDeMeses of [null, undefined, 0, NaN, -2]) {
      expect(
        textoInforme(96, { edadCronologica: '8 años 3 meses', dosDeMeses }).split('\n')
      ).toHaveLength(2);
    }
  });

  it('las 2 DE van redondeadas al entero', () => {
    const tercera = (dosDeMeses: number) =>
      textoInforme(110, { edadCronologica: '9 años 6 meses', dosDeMeses }).split('\n')[2];
    expect(tercera(20.46)).toBe('2 desviaciones estándar para la edad: 20 meses.');
    expect(tercera(20.5)).toBe('2 desviaciones estándar para la edad: 21 meses.');
    expect(tercera(28)).toBe('2 desviaciones estándar para la edad: 28 meses.');
    expect(tercera(1.4)).toBe('2 desviaciones estándar para la edad: 1 mes.');
  });

  it('sigue a la edad ósea que el radiólogo dejó en el campo', () => {
    const r = resultadoEdadOsea(RESPUESTA);
    expect(textoInforme(mesesCorreccion('8', '6'), r).split('\n')).toEqual([
      'Edad ósea (Greulich y Pyle): 8 años 6 meses.',
      INFORME[1],
      INFORME[2],
    ]);
  });

  it('la edad cronológica es la del servicio sólo si es una edad y nada más', () => {
    const con = (extra: object) => resultadoEdadOsea({ ...RESPUESTA, ...extra }).edadCronologica;
    expect(con({})).toBe('9 años 6 meses');
    expect(con({ edad_cronologica: '9 años 5 meses' })).toBe('9 años 5 meses'); // el servicio cuenta con las fechas
    expect(con({ edad_cronologica: undefined })).toBe('9 años 6 meses'); // desde los meses
    expect(con({ edad_cronologica: '9 años 6 meses (otra cosa)' })).toBe('9 años 6 meses');
    expect(con({ edad_cronologica: undefined, edad_cronologica_meses: undefined })).toBe('');
  });
});

describe('sin calificativos', () => {
  const LINEAS = [
    /^Edad ósea \(Greulich y Pyle\): (\d+ años?( \d+ mes(es)?)?|\d+ mes(es)?)\.$/,
    /^Edad cronológica: (\d+ años?( \d+ mes(es)?)?|\d+ mes(es)?)\.$/,
    /^2 desviaciones estándar para la edad: \d+ mes(es)?\.$/,
  ];

  it('el informe sólo trae sus tres líneas de cifras, sea cual sea la diferencia', () => {
    for (let osea = 0; osea <= EDAD_MAX_MESES; osea += 7) {
      for (const cronologica of [6, 60, 114, 200]) {
        for (const dosDeMeses of [null, 1.4, 20.46, 28]) {
          const informe = textoInforme(osea, {
            edadCronologica: textoEdad(cronologica),
            dosDeMeses,
          });
          const lineas = informe.split('\n');
          expect(lineas).toHaveLength(dosDeMeses === null ? 2 : 3);
          lineas.forEach((linea, i) => expect(linea).toMatch(LINEAS[i]));
          expect(informe).not.toMatch(CALIFICATIVOS);
        }
      }
    }
  });

  it('los avisos del visor tampoco califican', () => {
    for (const edad_osea_meses of [60, 110, 180]) {
      const r = resultadoEdadOsea({ ...RESPUESTA, edad_osea_meses });
      expect(avisoEdadOsea(r).mensaje).not.toMatch(CALIFICATIVOS);
      expect(avisoEdadOsea({ ...r, avisos: [] }).mensaje).not.toMatch(CALIFICATIVOS);
    }
    for (const status of [401, 403, 404, 422, 500, 502, 503, 504]) {
      expect(avisoErrorEdadOsea(status, null)).not.toMatch(CALIFICATIVOS);
    }
  });

  it('ni hay un calificativo escrito en el cuadro ni en lo que lo acompaña', () => {
    // Se mira el código mismo: los textos de la pantalla están ahí, y así un cambio futuro no los trae de vuelta.
    for (const archivo of [
      'CuadroEdadOsea.tsx',
      'edadosea.ts',
      'medirEdadOsea.ts',
      'regionEdadOsea.ts',
    ]) {
      const codigo = fs.readFileSync(path.join(__dirname, archivo), 'utf8');
      const hallado = CALIFICATIVOS.exec(codigo);
      expect(hallado ? `${archivo}: «${hallado[0]}»` : null).toBeNull();
    }
    expect('normalize').not.toMatch(CALIFICATIVOS); // no es la palabra: es quitar tildes
    for (const palabra of [
      'concordante',
      'Adelantada',
      'retrasada',
      'acorde',
      'normal para la edad',
      'Normal.',
    ]) {
      expect(palabra).toMatch(CALIFICATIVOS);
    }
  });
});

describe('la corrección del radiólogo', () => {
  it('años y meses pasan a meses; un casillero vacío vale cero', () => {
    expect(mesesCorreccion('9', '2')).toBe(110);
    expect(mesesCorreccion(' 9 ', ' 2 ')).toBe(110);
    expect(mesesCorreccion('9', '')).toBe(108);
    expect(mesesCorreccion('', '7')).toBe(7);
    expect(mesesCorreccion('0', '0')).toBe(0);
    expect(mesesCorreccion(9, 2)).toBe(110);
    expect(mesesCorreccion('20', '0')).toBe(EDAD_MAX_MESES);
  });

  it('lo que no es una edad no se manda', () => {
    for (const [a, m] of [
      ['', ''],
      ['9', '12'], // doce meses son un año más
      ['20', '1'], // pasa del tope
      ['99', '0'],
      ['-1', '0'],
      ['9.5', '0'],
      ['9', '2.5'],
      ['nueve', '2'],
      ['100', '0'],
    ]) {
      expect(mesesCorreccion(a, m)).toBeNull();
    }
  });

  it('el cuerpo lleva el modelo, lo que dijo la IA y lo que dejó el radiólogo; nada del paciente', () => {
    const r = resultadoEdadOsea({ ...RESPUESTA, edad_osea_meses: 110.36 });
    expect(cuerpoCorreccion(r, 102)).toEqual({
      modelo: 'edadosea-prueba',
      edad_ia_meses: 110.36,
      edad_meses: 102,
    });
  });

  it('va al lado de la medición, con su misma query', () => {
    const medicion = urlMedicion(
      WADO,
      { Rows: 2494, Columns: 2048, PixelSpacing: [0.143, 0.143] },
      'edadosea'
    );
    const url = new URL(medicion);
    expect(url.origin + url.pathname).toBe('https://visor.example/api/ia/edadosea');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: 'centro',
      studyUID: '1.2.840.1.1',
      seriesUID: '1.2.840.1.2',
      objectUID: '1.2.840.1.3',
      filas: '2494',
      columnas: '2048',
      mm: '0.143',
    }); // ni el sexo ni las fechas: los pone el servidor del visor
    const correccion = new URL(urlCorreccion(medicion));
    expect(correccion.pathname).toBe('/api/ia/edadosea/correccion');
    expect(correccion.search).toBe(url.search);
  });
});

describe('resultadoEdadOsea', () => {
  it('deja lo que el cuadro muestra, con la forma comprobada', () => {
    expect(resultadoEdadOsea(RESPUESTA)).toEqual({
      modelo: 'edadosea-prueba',
      licencia: 'licencia-de-prueba',
      edadOseaMeses: 110,
      lamina: '8 años 10 meses',
      incertidumbreMeses: 9,
      probables: [
        { laminaMeses: 106, lamina: '8 años 10 meses', probabilidad: 0.46 },
        { laminaMeses: 120, lamina: '10 años', probabilidad: 0.31 },
        { laminaMeses: 94, lamina: '7 años 10 meses', probabilidad: 0.12 },
      ],
      probablesAproximadas: false,
      advertencia: 'advertencia de prueba',
      edadCronologicaMeses: 114,
      edadCronologica: '9 años 6 meses',
      diferenciaMeses: -4,
      dosDeMeses: 20.46,
      diferenciaDe: -0.4,
      sexo: 'F',
      region: [120, 80, 1900, 2400],
      avisos: ['aviso de prueba'],
    });
  });

  it('lo opcional puede faltar', () => {
    expect(resultadoEdadOsea({ ok: true, edad_osea_meses: 96, lamina_meses: 94 })).toEqual({
      modelo: '',
      licencia: '',
      edadOseaMeses: 96,
      lamina: '7 años 10 meses', // sin el texto del servicio, se escribe desde los meses
      incertidumbreMeses: null,
      probables: [],
      probablesAproximadas: false,
      advertencia: '',
      edadCronologicaMeses: null,
      edadCronologica: '',
      diferenciaMeses: null,
      dosDeMeses: null,
      diferenciaDe: null,
      sexo: null,
      region: null,
      avisos: [],
    });
    const raro = resultadoEdadOsea({
      ...RESPUESTA,
      sexo: 'O',
      region: [1, 2, 3],
      avisos: ['', 7, 'vale'],
      incertidumbre_meses: '9',
      lamina: '',
      lamina_meses: null,
      dos_de_meses: 0,
      diferencia_de: Infinity,
      diferencia_meses: '−4',
      advertencia: 7,
    });
    expect(raro).toMatchObject({
      sexo: null,
      region: null,
      avisos: ['vale'],
      incertidumbreMeses: null,
      lamina: '',
      dosDeMeses: null,
      diferenciaDe: null,
      diferenciaMeses: null,
      advertencia: '',
    });
    expect(
      resultadoEdadOsea({ ...RESPUESTA, advertencia: 'x'.repeat(400) }).advertencia
    ).toHaveLength(300);
  });

  it('lo que no es una estimación de edad ósea no pasa', () => {
    for (const cuerpo of [
      null,
      undefined,
      {},
      { ok: false, motivo: 'falta el sexo' },
      { ok: true },
      { ok: true, edad_osea_meses: '110' },
      { ok: true, edad_osea_meses: -1 },
      { ok: true, edad_osea_meses: EDAD_MAX_MESES + 1 },
      { ok: true, edad_osea_meses: NaN },
      { ok: true, piernas: {} }, // la respuesta de otro servicio
    ]) {
      expect(resultadoEdadOsea(cuerpo)).toBeNull();
    }
  });
});

describe('esquinasRegion', () => {
  it('da el rectángulo en orden de contorno si cabe en la imagen', () => {
    expect(esquinasRegion([120, 80, 1900, 2400], 2494, 2048)).toEqual([
      [120, 80],
      [1900, 80],
      [1900, 2400],
      [120, 2400],
    ]);
    expect(esquinasRegion([0, 0, 2048, 2494], 2494, 2048)).not.toBeNull(); // la imagen entera
  });

  it('una región fuera de la imagen, sin área o ausente no se dibuja', () => {
    expect(esquinasRegion([120, 80, 4000, 2400], 2494, 2048)).toBeNull();
    expect(esquinasRegion([-50, 80, 1900, 2400], 2494, 2048)).toBeNull();
    expect(esquinasRegion([1900, 80, 120, 2400], 2494, 2048)).toBeNull();
    expect(esquinasRegion([120, 80, 120, 2400], 2494, 2048)).toBeNull();
    expect(esquinasRegion(null, 2494, 2048)).toBeNull();
    expect(esquinasRegion([120, 80, 1900, 2400], NaN, NaN)).toBeNull();
  });
});

describe('los avisos', () => {
  it('con la estimación: la edad, y que hay avisos si los hay', () => {
    const conAvisos = avisoEdadOsea(resultadoEdadOsea(RESPUESTA));
    expect(conAvisos.tipo).toBe('warning');
    expect(conAvisos.mensaje).toContain('9 años 2 meses');
    expect(conAvisos.mensaje).toContain('avisos');
    const limpio = avisoEdadOsea(resultadoEdadOsea({ ...RESPUESTA, avisos: [] }));
    expect(limpio.tipo).toBe('success');
    expect(limpio.mensaje).toContain('Pre-informe');
    expect(limpio.mensaje).toContain('Pre-evaluación no diagnóstica por IA');
  });

  it('el cuadro abre diciendo que es un pre-informe no diagnóstico', () => {
    expect(AVISO_PREINFORME.titulo).toBe('Pre-informe');
    expect(AVISO_PREINFORME.caracter).toBe('Pre-evaluación no diagnóstica por IA');
    // El cuadro lo muestra antes de cualquier cifra, y el botón no dice «informe» a secas.
    const cuadro = fs.readFileSync(path.join(__dirname, 'CuadroEdadOsea.tsx'), 'utf8');
    const aviso = cuadro.indexOf('data-cy="edadosea-preinforme"');
    expect(aviso).toBeGreaterThan(0);
    expect(aviso).toBeLessThan(cuadro.indexOf('data-cy="edadosea-estimacion"'));
    expect(cuadro).toContain('Copiar pre-informe');
    expect(cuadro).not.toContain("'Copiar informe'");
  });

  it('el cuadro no muestra el nombre del modelo ni su licencia', () => {
    // El modelo sigue viajando (la corrección lo anota), pero no es algo que el radiólogo tenga que leer.
    const cuadro = fs.readFileSync(path.join(__dirname, 'CuadroEdadOsea.tsx'), 'utf8');
    expect(cuadro).not.toMatch(/Modelo:|Licencia:|resultado\.licencia|resultado\.modelo/);
  });

  it('el rechazo del servicio (422: el estudio no trae el sexo) muestra su motivo', () => {
    expect(avisoErrorEdadOsea(422, { motivo: 'falta el sexo del paciente' })).toBe(
      'No se puede estimar la edad ósea: falta el sexo del paciente.'
    );
    expect(avisoErrorEdadOsea(422, null)).toBe(
      'No se puede estimar la edad ósea: el estudio no trae el sexo del paciente.'
    );
  });

  it('lo demás se explica sin tecnicismos', () => {
    expect(avisoErrorEdadOsea(403, { error: 'el enlace no autoriza ese estudio' })).toBe(
      'El enlace no autoriza medir esta imagen.'
    );
    expect(avisoErrorEdadOsea(503, { motivo: 'no configurada' })).toBe(
      'La edad ósea con IA no está disponible en este visor.'
    );
    expect(avisoErrorEdadOsea(404, { motivo: 'la imagen no es de ese estudio' })).toBe(
      'No se pudo estimar la edad ósea: la imagen no es de ese estudio.'
    );
    expect(avisoErrorEdadOsea(500, null)).toBe('No se pudo estimar la edad ósea (error 500).');
  });
});
