import {
  EDAD_MAX_MESES,
  aniosYMeses,
  avisoEdadOsea,
  avisoErrorEdadOsea,
  cuerpoCorreccion,
  diferenciaMeses,
  esEdadOsea,
  esquinasRegion,
  mesesCorreccion,
  resultadoEdadOsea,
  textoDiferencia,
  textoEdad,
  textoInforme,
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

const RESPUESTA = {
  ok: true,
  modelo: 'edadosea-prueba',
  licencia: 'licencia-de-prueba',
  edad_osea_meses: 110,
  edad_osea: '9 años 2 meses',
  lamina_meses: 106,
  lamina: '8 años 10 meses',
  incertidumbre_meses: 9,
  edad_cronologica_meses: 114,
  diferencia_meses: -4,
  region: [120, 80, 1900, 2400],
  avisos: ['aviso de prueba'],
  segundos: 0.4,
  sexo: 'F',
};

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

  it('la diferencia lleva signo: positiva si la ósea va adelantada', () => {
    expect(diferenciaMeses(110, 114)).toBe(-4);
    expect(diferenciaMeses(120.4, 110.6)).toBe(9); // con los meses que se muestran: 120 − 111
    expect(textoDiferencia(-4)).toBe('−4 meses');
    expect(textoDiferencia(9)).toBe('+9 meses');
    expect(textoDiferencia(1)).toBe('+1 mes');
    expect(textoDiferencia(-1)).toBe('−1 mes');
    expect(textoDiferencia(0)).toBe('0 meses');
    expect(textoDiferencia(-0.2)).toBe('0 meses');
  });
});

describe('textoInforme', () => {
  it('dice la edad cronológica y la ósea con el valor que quedó en el campo', () => {
    expect(textoInforme(110, 114)).toBe(
      'La edad cronológica es de 9 años 6 meses. La edad ósea según los estándares del atlas de Greulich y Pyle es de 9 años 2 meses.'
    );
  });

  it('sin edad cronológica, sólo la segunda frase', () => {
    const solo = 'La edad ósea según los estándares del atlas de Greulich y Pyle es de 8 años.';
    expect(textoInforme(96)).toBe(solo);
    expect(textoInforme(96, null)).toBe(solo);
    expect(textoInforme(96, NaN)).toBe(solo);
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
      edadCronologicaMeses: 114,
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
      edadCronologicaMeses: null,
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
    });
    expect(raro).toMatchObject({
      sexo: null,
      region: null,
      avisos: ['vale'],
      incertidumbreMeses: null,
      lamina: '',
    });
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
    expect(limpio.mensaje).toContain('ayuda');
  });

  it('el rechazo del servicio (422) muestra su motivo', () => {
    expect(avisoErrorEdadOsea(422, { motivo: 'falta el sexo del paciente' })).toBe(
      'La IA no puede estimar la edad ósea en esta imagen (falta el sexo del paciente).'
    );
    expect(avisoErrorEdadOsea(422, null)).toBe(
      'La IA no puede estimar la edad ósea en esta imagen.'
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
