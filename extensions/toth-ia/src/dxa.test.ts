import {
  MAX_PARTES,
  avisoErrorDxa,
  borradorDxa,
  esDensitometria,
  partesDxa,
  puntaje,
  textoAlternativas,
  urlDxa,
  type InstanciaDxa,
} from './dxa';

const ESTUDIO = '1.2.410.1.1';
const SERIE = '1.2.410.1.2';
const wado = (objeto: string, client = 'csf') =>
  `dicomweb:https://ohif.cui.date/api/wado?requestType=WADO&studyUID=${ESTUDIO}&seriesUID=${SERIE}&objectUID=${objeto}` +
  `&client=${client}&contentType=application/dicom&transferSyntax=*`;

const SC = '1.2.840.10008.5.1.4.1.1.7';
const SR = '1.2.840.10008.5.1.4.1.1.88.22';
const PDF = '1.2.840.10008.5.1.4.1.1.104.1';

const instancia = (n: number, extra: Partial<InstanciaDxa> = {}): InstanciaDxa => ({
  StudyInstanceUID: ESTUDIO,
  SeriesInstanceUID: SERIE,
  SOPInstanceUID: `1.2.410.1.3.${n}`,
  SOPClassUID: SC,
  Modality: 'SC',
  StudyDescription: 'bmd',
  PatientSex: 'F',
  url: wado(`1.2.410.1.3.${n}`),
  ...extra,
});

// Como llegan de csf: dos capturas de la página de resultados.
const CSF = [instancia(1), instancia(2)];
// Como llegan de Radymed (GE Lunar): dos PDF y tres informes estructurados, todos con modalidad SR.
const RADYMED = [
  instancia(1, {
    SOPClassUID: PDF,
    Modality: 'SR',
    StudyDescription: 'DXA Examen',
    url: wado('1.2.410.1.3.1', 'radymed'),
  }),
  instancia(2, {
    SOPClassUID: PDF,
    Modality: 'SR',
    StudyDescription: 'DXA Examen',
    url: wado('1.2.410.1.3.2', 'radymed'),
  }),
  ...[3, 4, 5].map(n =>
    instancia(n, {
      SOPClassUID: SR,
      Modality: 'SR',
      StudyDescription: 'DXA Examen',
      PatientSex: 'M',
      url: wado(`1.2.410.1.3.${n}`, 'radymed'),
    })
  ),
];

// Otro estudio de Radymed, como llegó el 2026-11-23: el índice trae «NA» como descripción del estudio, y además de los
// PDF y los SR vienen tres imágenes chicas del barrido (CR). Sólo las series dicen qué es.
const RADYMED_NA = [
  ...[1, 2].map(n =>
    instancia(n, {
      SOPClassUID: PDF,
      Modality: 'SR',
      StudyDescription: 'NA',
      SeriesDescription: 'Informes DXA',
      url: wado(`1.2.410.1.3.${n}`, 'radymed'),
    })
  ),
  ...[3, 4, 5].map(n =>
    instancia(n, {
      SOPClassUID: '1.2.840.10008.5.1.4.1.1.1',
      Modality: 'CR',
      StudyDescription: 'NA',
      SeriesDescription: 'Imágenes DXA',
      url: wado(`1.2.410.1.3.${n}`, 'radymed'),
    })
  ),
  ...[6, 7].map(n =>
    instancia(n, {
      SOPClassUID: SR,
      Modality: 'SR',
      StudyDescription: 'NA',
      SeriesDescription: undefined,
      url: wado(`1.2.410.1.3.${n}`, 'radymed'),
    })
  ),
];

describe('esDensitometria', () => {
  it('reconoce el estudio por cómo lo rotula el equipo o por la modalidad', () => {
    for (const d of [
      'bmd',
      'BMD',
      'DXA Examen',
      'Densitometría ósea',
      'DENSITOMETRIA COLUMNA Y CADERA',
      'DEXA',
    ]) {
      expect(esDensitometria({ StudyDescription: d })).toBe(true);
    }
    expect(esDensitometria({ Modality: 'BMD' })).toBe(true);
  });

  it('reconoce el estudio por la serie cuando la descripción del estudio no sirve', () => {
    expect(
      esDensitometria({ StudyDescription: 'NA', SeriesDescription: 'Imágenes DXA', Modality: 'CR' })
    ).toBe(true);
    expect(RADYMED_NA.some(esDensitometria)).toBe(true);
    expect(RADYMED_NA.filter(i => i.Modality === 'CR').every(esDensitometria)).toBe(true); // con la imagen del barrido abierta
  });

  it('no confunde otros estudios', () => {
    for (const d of [
      'RX PELVIS AP',
      'TELERRADIOGRAFIA EEII',
      'Columna total',
      'Abdxal',
      'ECOGRAFIA',
      '',
    ]) {
      expect(esDensitometria({ StudyDescription: d, Modality: 'DX' })).toBe(false);
    }
    expect(esDensitometria({ Modality: 'SC' })).toBe(false); // una captura cualquiera no es una densitometría
    expect(
      esDensitometria({ StudyDescription: 'NA', SeriesDescription: 'AP', Modality: 'CR' })
    ).toBe(false);
    expect(
      esDensitometria({ StudyDescription: 'RX PELVIS', SeriesDescription: 'Pelvis AP (Abdxal)' })
    ).toBe(false);
    expect(esDensitometria(undefined)).toBe(false);
  });
});

describe('partesDxa', () => {
  it('en csf manda las páginas, que se leen como imagen', () => {
    expect(partesDxa(CSF)).toEqual([
      { tipo: 'jpeg', seriesUID: SERIE, objectUID: '1.2.410.1.3.1' },
      { tipo: 'jpeg', seriesUID: SERIE, objectUID: '1.2.410.1.3.2' },
    ]);
  });

  it('en Radymed manda los informes estructurados tal cual, y no los PDF', () => {
    expect(partesDxa(RADYMED)).toEqual(
      [3, 4, 5].map(n => ({ tipo: 'dicom', seriesUID: SERIE, objectUID: `1.2.410.1.3.${n}` }))
    );
  });

  it('con «NA» y con imágenes del barrido manda sólo los informes estructurados', () => {
    expect(partesDxa(RADYMED_NA)).toEqual(
      [6, 7].map(n => ({ tipo: 'dicom', seriesUID: SERIE, objectUID: `1.2.410.1.3.${n}` }))
    );
  });

  it('no repite, no pasa del tope y descarta lo que no tiene UID', () => {
    expect(partesDxa([...CSF, CSF[0]])).toHaveLength(2);
    expect(partesDxa(Array.from({ length: 12 }, (_, n) => instancia(n)))).toHaveLength(MAX_PARTES);
    expect(
      partesDxa([
        instancia(1, { SOPInstanceUID: 'x&client=otro' }),
        instancia(2, { SeriesInstanceUID: undefined }),
      ])
    ).toEqual([]);
    expect(partesDxa([instancia(1, { SOPClassUID: '1.2.840.10008.5.1.4.1.1.1.1' })])).toEqual([]); // una RX
    expect(partesDxa([])).toEqual([]);
  });
});

describe('urlDxa', () => {
  it('queda al lado de /wado, con las partes en un solo parámetro y el sexo de los metadatos', () => {
    const url = new URL(urlDxa(CSF, partesDxa(CSF)));
    expect(url.origin + url.pathname).toBe('https://ohif.cui.date/api/ia/dxa');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: 'csf',
      studyUID: ESTUDIO,
      partes: `jpeg:${SERIE}:1.2.410.1.3.1,jpeg:${SERIE}:1.2.410.1.3.2`,
      sexo: 'F',
    });
    expect([...url.searchParams.keys()]).toHaveLength(4); // sin claves repetidas: la compuerta de /api las rechaza
  });

  it('sirve igual con el proxy de desarrollo y con los SR de otro centro', () => {
    const local = CSF.map(i => ({
      ...i,
      url: i.url.replace('https://ohif.cui.date/api', 'http://localhost:3001'),
    }));
    expect(urlDxa(local, partesDxa(local))).toMatch(
      /^http:\/\/localhost:3001\/ia\/dxa\?client=csf&/
    );
    const url = new URL(urlDxa(RADYMED, partesDxa(RADYMED)));
    expect(url.searchParams.get('client')).toBe('radymed');
    expect(url.searchParams.get('partes').split(',')).toHaveLength(3);
  });

  it('omite un sexo que no sea F o M, y no arma nada sin partes o sin WADO del centro', () => {
    const otro = CSF.map(i => ({ ...i, PatientSex: 'O' }));
    expect(new URL(urlDxa(otro, partesDxa(otro))).searchParams.has('sexo')).toBe(false);
    expect(urlDxa(CSF, [])).toBeNull();
    const ajenas = CSF.map(i => ({ ...i, url: 'https://otro.example/imagen.dcm' }));
    expect(urlDxa(ajenas, partesDxa(ajenas))).toBeNull();
    expect(
      urlDxa(
        CSF.map(i => ({ ...i, url: undefined })),
        partesDxa(CSF)
      )
    ).toBeNull();
  });
});

const RESPUESTA = {
  ok: true,
  estado: 'borrador',
  informe: 'DENSITOMETRÍA ÓSEA POR DXA…',
  informe_html: '<p><strong>DENSITOMETRÍA ÓSEA POR DXA…</strong></p>',
  notas: ['L1 y L2 difieren en 1,4 de T-score: más de 1,0 entre vértebras adyacentes. Revisar…'],
  motivos: [],
  criterio: 'T',
  escenarios: [{ criterio: 'T', supuesto: null, clasificacion: 'osteoporosis' }],
  alternativas_columna: { T: { 'L1-L4': '-2.6', 'L2-L4': '-2.9', 'L1-L2': '-2.3' } },
  version_reglas: '2.0',
};

describe('borradorDxa', () => {
  it('toma el borrador con sus notas y las combinaciones de vértebras que imprimió el equipo', () => {
    const b = borradorDxa(RESPUESTA);
    expect(b.estado).toBe('borrador');
    expect(b.informe).toBe(RESPUESTA.informe);
    expect(b.informeHtml).toBe(RESPUESTA.informe_html);
    expect(b.dosEscenarios).toBe(false);
    expect(b.versionReglas).toBe('2.0');
    expect(textoAlternativas(b)).toEqual([
      'T-score que imprimió el equipo: L1-L4: -2,6 · L2-L4: -2,9 · L1-L2: -2,3',
    ]);
  });

  it('las combinaciones sólo se muestran si hubo aviso de vértebras, y si hay más de una', () => {
    expect(textoAlternativas(borradorDxa({ ...RESPUESTA, notas: [] }))).toEqual([]);
    expect(
      textoAlternativas(
        borradorDxa({ ...RESPUESTA, alternativas_columna: { T: { 'L1-L4': '-2.6' } } })
      )
    ).toEqual([]);
  });

  it('con dos escenarios lo dice, y trae las combinaciones de los dos puntajes', () => {
    const b = borradorDxa({
      ...RESPUESTA,
      criterio: 'TZ',
      escenarios: [
        { criterio: 'T', supuesto: 'posmenopausia', clasificacion: 'baja_masa_osea' },
        { criterio: 'Z', supuesto: 'premenopausia', clasificacion: 'dentro_del_rango' },
      ],
      alternativas_columna: {
        T: { 'L1-L4': '-1.9', 'L2-L4': '-2.0' },
        Z: { 'L1-L4': '-0.6', 'L2-L4': '0.4' },
      },
    });
    expect(b.dosEscenarios).toBe(true);
    expect(textoAlternativas(b)).toEqual([
      'T-score que imprimió el equipo: L1-L4: -1,9 · L2-L4: -2,0',
      'Z-score que imprimió el equipo: L1-L4: -0,6 · L2-L4: +0,4',
    ]);
  });

  it('un estudio que queda para revisión no trae texto, sólo los motivos', () => {
    const b = borradorDxa({
      ok: true,
      estado: 'revision',
      informe: null,
      informe_html: null,
      motivos: ['Lectura de la página: …'],
      notas: [],
    });
    expect(b).toMatchObject({
      estado: 'revision',
      informe: '',
      informeHtml: '',
      motivos: ['Lectura de la página: …'],
    });
  });

  it('trae las alertas por categoría y los datos con su estado (servicio versión 3)', () => {
    const b = borradorDxa({
      ...RESPUESTA,
      version_reglas: '3.0',
      alertas: [
        {
          codigo: 'A11',
          categoria: 'inferido',
          impide: true,
          texto: 'Región de columna inferida.',
        },
        { codigo: 'A05', categoria: 'inferido', impide: false, texto: 'Se asume posmenopausia.' },
        { codigo: 'X', categoria: 'otra cosa', impide: true, texto: 'categoría desconocida' },
        { codigo: 'A16', categoria: 'contradictorio', impide: 'sí', texto: 'Equipo distinto.' },
        { codigo: 'A01', categoria: 'validacion', impide: true, texto: '' },
        null,
      ],
      datos: [
        { campo: 'Edad', valor: '73 años', estado: 'confirmado' },
        { campo: 'Equipo', valor: 'sin confirmar', estado: 'faltante' },
        { campo: 'Algo', valor: 3, estado: 'confirmado' },
        { campo: 'Otro', valor: 'x', estado: 'quizás' },
      ],
    });
    expect(b.alertas).toEqual([
      { codigo: 'A11', categoria: 'inferido', impide: true, texto: 'Región de columna inferida.' },
      { codigo: 'A05', categoria: 'inferido', impide: false, texto: 'Se asume posmenopausia.' },
      { codigo: 'A16', categoria: 'contradictorio', impide: false, texto: 'Equipo distinto.' },
    ]);
    expect(b.datos).toEqual([
      { campo: 'Edad', valor: '73 años', estado: 'confirmado' },
      { campo: 'Equipo', valor: 'sin confirmar', estado: 'faltante' },
    ]);
  });

  it('con un servicio anterior (sin alertas) las notas pasan como notas que no impiden nada', () => {
    const b = borradorDxa(RESPUESTA);
    expect(b.alertas).toEqual([
      { codigo: null, categoria: 'nota', impide: false, texto: RESPUESTA.notas[0] },
    ]);
    expect(b.datos).toEqual([]);
  });

  it('rechaza lo que no tiene la forma de un borrador', () => {
    expect(borradorDxa(null)).toBeNull();
    expect(borradorDxa({ ok: false, motivo: 'x' })).toBeNull();
    expect(borradorDxa({ ok: true, piernas: {} })).toBeNull(); // la respuesta de otro servicio
    expect(borradorDxa({ ok: true, estado: 'borrador', informe: '' })).toBeNull();
    expect(
      borradorDxa({
        ...RESPUESTA,
        notas: 'no es una lista',
        alternativas_columna: { T: { 'L1-L4': '<b>' } },
      })
    ).toMatchObject({
      notas: [],
      alternativas: [],
    });
  });
});

describe('puntaje', () => {
  it('escribe como el informe: coma, un decimal y signo en los positivos', () => {
    expect(puntaje('-2.6')).toBe('-2,6');
    expect(puntaje('0.4')).toBe('+0,4');
    expect(puntaje('0')).toBe('0,0');
    expect(puntaje('-0.04')).toBe('0,0');
    expect(puntaje('n/a')).toBe('n/a');
  });
});

describe('avisoErrorDxa', () => {
  it('explica por qué no hay borrador', () => {
    expect(
      avisoErrorDxa(422, {
        motivo: 'No reconozco páginas ni resultados de densitometría en este estudio.',
      })
    ).toBe('No reconozco páginas ni resultados de densitometría en este estudio.');
    expect(avisoErrorDxa(403, { error: 'el enlace no autoriza ese estudio' })).toBe(
      'El enlace no autoriza leer este estudio.'
    );
    expect(
      avisoErrorDxa(503, {
        motivo: 'el informe de densitometría no está configurado en este visor',
      })
    ).toBe('El informe de densitometría no está disponible en este visor.');
    expect(avisoErrorDxa(502, { motivo: 'servicio de IA inalcanzable' })).toBe(
      'No se pudo armar el borrador: servicio de IA inalcanzable.'
    );
    expect(avisoErrorDxa(500, null)).toBe('No se pudo armar el borrador (error 500).');
  });
});
