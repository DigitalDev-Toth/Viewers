import {
  analisisMama,
  avisoErrorMama,
  esMamografia,
  etiquetaHallazgo,
  fechaEstudio,
  flechaHallazgo,
  imagenesMama,
  previaDe,
  resumenMama,
  urlMama,
  vistaDe,
  type EstudioMama,
  type SerieMama,
} from './mama';

const wado = (estudio: string, serie: string, objeto: string, client = 'csf') =>
  `dicomweb:https://ohif.cui.date/api/wado?requestType=WADO&studyUID=${estudio}&seriesUID=${serie}&objectUID=${objeto}` +
  `&client=${client}&contentType=application/dicom&transferSyntax=*`;

/** Un estudio de mamografía con una serie por descripción, como los de csf (Agfa: ViewPosition RL/LL). */
function estudio(uid: string, fecha: string, descripciones: string[], extra: Partial<EstudioMama> = {}, client = 'csf'): EstudioMama {
  const series: SerieMama[] = descripciones.map((d, i) => ({
    SeriesInstanceUID: `${uid}.${i + 1}`,
    SeriesDescription: d,
    SeriesNumber: i + 1,
    Modality: 'MG',
    instances: [
      {
        StudyInstanceUID: uid,
        SeriesInstanceUID: `${uid}.${i + 1}`,
        SOPInstanceUID: `${uid}.${i + 1}.1`,
        Modality: 'MG',
        ViewPosition: 'RL',
        Columns: 3063,
        Rows: 3822,
        PixelSpacing: [0.07, 0.07],
        url: wado(uid, `${uid}.${i + 1}`, `${uid}.${i + 1}.1`, client),
        PatientID: 'P1',
        StudyDate: fecha,
      } as any,
    ],
  }));
  return { StudyInstanceUID: uid, series, ...extra };
}

const CSF = ['cc-d', 'cc-i', 'mlo-d', 'mlo-i'];

describe('vistaDe', () => {
  it('lee las convenciones de los centros', () => {
    const v = (d: string, inst = {}) => vistaDe({ SeriesDescription: d, instances: [inst] });
    expect(v('cc-d')).toBe('RCC');
    expect(v('mlo-i')).toBe('LMLO');
    expect(v('R CC')).toBe('RCC');
    expect(v('l mlo')).toBe('LMLO');
    expect(v('ccd')).toBe('RCC');
    expect(v('mloi')).toBe('LMLO');
    expect(v('implante cci')).toBe('LCC');
    expect(v('ML lateral')).toBeUndefined();
  });

  it('lo del DICOM manda sobre la descripción', () => {
    expect(vistaDe({ SeriesDescription: 'algo', instances: [{ ImageLaterality: 'L', ViewPosition: 'CC' }] })).toBe('LCC');
    expect(
      vistaDe({ SeriesDescription: '', instances: [{ ImageLaterality: 'R', ViewCodeSequence: [{ CodeValue: '399368009' }] }] })
    ).toBe('RMLO');
    // Agfa: ViewPosition RL no es una proyección; la descripción sí.
    expect(vistaDe({ SeriesDescription: 'mlo-d', instances: [{ ImageLaterality: 'R', ViewPosition: 'RL' }] })).toBe('RMLO');
  });
});

describe('imagenesMama y esMamografia', () => {
  it('una imagen por vista: la primera serie de cada una', () => {
    const e = estudio('1.1', '20261120', [...CSF, 'cc-d']);
    const im = imagenesMama(e);
    expect(Object.keys(im).sort()).toEqual(['LCC', 'LMLO', 'RCC', 'RMLO']);
    expect(im.RCC?.seriesUID).toBe('1.1.1');
    expect(im.RCC?.columnas).toBe(3063);
    expect(im.RCC?.mmPx).toBe(0.07);
    expect(esMamografia(e)).toBe(true);
  });

  it('no es mamografía si no es MG o no hay proyecciones', () => {
    const rx = estudio('1.2', '20261120', ['AP']);
    expect(esMamografia(rx)).toBe(false);
    const cr = estudio('1.3', '20261120', CSF);
    cr.series?.forEach(s => {
      s.Modality = 'CR';
      s.instances?.forEach(i => (i.Modality = 'CR'));
    });
    expect(esMamografia(cr)).toBe(false);
    expect(esMamografia(undefined)).toBe(false);
  });
});

describe('previaDe', () => {
  const actual = estudio('2.1', '20261120', CSF);
  it('la mamografía anterior más reciente del mismo paciente', () => {
    const vieja = estudio('2.2', '20231105', CSF);
    const reciente = estudio('2.3', '20251110', CSF);
    const despues = estudio('2.4', '20261201', CSF);
    const otro = estudio('2.5', '20251201', CSF);
    otro.series?.forEach(s => s.instances?.forEach(i => ((i as any).PatientID = 'P2')));
    expect(previaDe(actual, [actual, vieja, reciente, despues, otro])?.StudyInstanceUID).toBe('2.3');
    expect(fechaEstudio(reciente)).toBe('10/11/2025');
  });

  it('sin fecha o sin paciente no supone nada', () => {
    const sinFecha = estudio('2.6', '', CSF);
    expect(previaDe(sinFecha, [estudio('2.2', '20231105', CSF)])).toBeUndefined();
    expect(previaDe(actual, [estudio('2.7', '2025', CSF)])).toBeUndefined();
  });
});

describe('urlMama', () => {
  it('las vistas y la previa en un parámetro cada una', () => {
    const a = estudio('3.1', '20261120', CSF);
    const p = estudio('3.2', '20251120', CSF);
    const url = new URL(urlMama(imagenesMama(a), { estudio: p, imagenes: imagenesMama(p) }) ?? '');
    expect(url.pathname).toBe('/api/ia/mama');
    expect(url.searchParams.get('client')).toBe('csf');
    expect(url.searchParams.get('studyUID')).toBe('3.1');
    expect(url.searchParams.get('vistas')).toBe(
      'RCC:3.1.1:3.1.1.1:3063,LCC:3.1.2:3.1.2.1:3063,RMLO:3.1.3:3.1.3.1:3063,LMLO:3.1.4:3.1.4.1:3063'
    );
    expect(url.searchParams.get('previaUID')).toBe('3.2');
    expect(url.searchParams.get('previa')?.split(',')).toHaveLength(4);
  });

  it('una previa de otro centro no va; sin URL de /wado no hay pedido', () => {
    const a = estudio('3.1', '20261120', CSF);
    const p = estudio('3.3', '20251120', CSF, {}, 'otro');
    const url = new URL(urlMama(imagenesMama(a), { estudio: p, imagenes: imagenesMama(p) }) ?? '');
    expect(url.searchParams.has('previaUID')).toBe(false);
    const local = estudio('3.4', '20261120', CSF);
    local.series?.forEach(s => s.instances?.forEach(i => (i.url = 'blob:xyz')));
    expect(urlMama(imagenesMama(local))).toBeNull();
  });
});

const RESPUESTA = {
  ok: true,
  modelo: 'm',
  vistas: {
    RCC: {
      puntaje: { masa: 7.8, calc: 0.01 },
      nuevo: 7.8,
      hallazgos: [
        { tipo: 'masa', x: 0.75, y: 0.38, puntaje: 7.83, nivel: 'alto', nuevo: true },
        { tipo: 'calc', x: 0.69, y: 0.18, puntaje: 0.01, nivel: 'medio', nuevo: false },
        { tipo: 'masa', x: 1.5, y: 0.1, puntaje: 9, nivel: 'alto', nuevo: false }, // fuera de la imagen: se descarta
      ],
    },
    LCC: { puntaje: { masa: -6, calc: -5 }, nuevo: null, hallazgos: [] },
  },
  densidad: { letra: 'B', probabilidades: { a: 0.45, b: 0.51, c: 0.02, d: 0.01 } },
  densidad_previa: null,
  previa: true,
  segundos: 6.7,
};

describe('analisisMama', () => {
  it('toma la respuesta con la forma de un análisis', () => {
    const a = analisisMama(RESPUESTA);
    expect(a?.densidad?.letra).toBe('B');
    expect(a?.vistas.RCC?.hallazgos).toHaveLength(2);
    expect(a?.vistas.LCC?.nuevo).toBeNull();
    expect(a?.previa).toBe(true);
  });

  it('rechaza otra forma (por ejemplo, una medición de pierna)', () => {
    expect(analisisMama({ ok: true, puntos: [] })).toBeNull();
    expect(analisisMama({ ok: true, vistas: { XYZ: { hallazgos: [] } } })).toBeNull();
    expect(analisisMama({ ok: false })).toBeNull();
    expect(analisisMama(null)).toBeNull();
  });
});

describe('textos y flechas', () => {
  it('etiquetas', () => {
    expect(etiquetaHallazgo({ tipo: 'masa', x: 0, y: 0, puntaje: 7, nivel: 'alto', nuevo: true })).toBe(
      'IA · masa (alta) · nueva vs. previa'
    );
    expect(etiquetaHallazgo({ tipo: 'calc', x: 0, y: 0, puntaje: 0, nivel: 'medio', nuevo: null })).toBe(
      'IA · calcificaciones'
    );
    expect(etiquetaHallazgo({ tipo: 'nuevo', x: 0, y: 0, puntaje: 5, nivel: 'medio', nuevo: true })).toBe(
      'IA · nuevo vs. previa'
    );
  });

  it('la flecha apunta al hallazgo y la cola queda adentro, hacia el centro', () => {
    const [punta, cola] = flechaHallazgo(
      { tipo: 'masa', x: 0.75, y: 0.02, puntaje: 7, nivel: 'alto', nuevo: null },
      { columnas: 3000, filas: 4000, mmPx: 0.1 }
    );
    expect(punta).toEqual([2250, 80]);
    expect(cola[0]).toBeLessThan(2250); // hacia el centro
    expect(cola[1]).toBe(0); // no sale de la imagen
  });

  it('resumen y avisos', () => {
    const a = analisisMama(RESPUESTA)!;
    expect(resumenMama(a)).toEqual({
      tipo: 'success',
      mensaje: 'Mamografía: densidad B, 2 marcas para revisar, 1 nueva respecto de la previa.',
    });
    expect(avisoErrorMama(422, { motivo: 'no llegó ninguna vista' })).toBe(
      'No se pudo analizar: no llegó ninguna vista.'
    );
    expect(avisoErrorMama(503, null)).toBe('El análisis de mamografía no está disponible en este visor.');
  });
});
