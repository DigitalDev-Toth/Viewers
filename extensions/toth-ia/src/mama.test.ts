import {
  analisisMama,
  avisoErrorMama,
  cajaTexto,
  circuloHallazgo,
  esMamografia,
  etiquetaHallazgo,
  fechaEstudio,
  imagenesMama,
  lineasHallazgo,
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
      fondo: 'izquierda',
      hallazgos: [
        { tipo: 'masa', x: 0.75, y: 0.38, puntaje: 7.83, nivel: 'alto', nuevo: true, r: 0.08, borde: 0.4 },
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
    expect(a?.vistas.RCC?.fondo).toBe('izquierda');
    expect(a?.vistas.RCC?.hallazgos[0]).toMatchObject({ r: 0.08, borde: 0.4 });
    // Un servicio de antes no trae radio ni borde: quedan sin definir.
    expect(a?.vistas.RCC?.hallazgos[1].r).toBeUndefined();
    expect(a?.vistas.LCC?.fondo).toBeUndefined();
  });

  it('rechaza otra forma (por ejemplo, una medición de pierna)', () => {
    expect(analisisMama({ ok: true, puntos: [] })).toBeNull();
    expect(analisisMama({ ok: true, vistas: { XYZ: { hallazgos: [] } } })).toBeNull();
    expect(analisisMama({ ok: false })).toBeNull();
    expect(analisisMama(null)).toBeNull();
  });
});

describe('textos, círculos y lugar del texto', () => {
  const h = (extra = {}) => ({ tipo: 'masa' as const, x: 0, y: 0, puntaje: 7, nivel: 'alto' as const, nuevo: null, ...extra });

  it('líneas y etiquetas, con la fecha de la previa', () => {
    expect(lineasHallazgo(h({ nuevo: true }), '10/11/2025')).toEqual(['IA · masa (alta)', 'nueva vs. previa 10/11/2025']);
    expect(etiquetaHallazgo(h({ nuevo: true }), '10/11/2025')).toBe('IA · masa (alta) · nueva vs. previa 10/11/2025');
    expect(etiquetaHallazgo(h({ nuevo: true }))).toBe('IA · masa (alta) · nueva vs. previa');
    expect(lineasHallazgo(h({ tipo: 'calc', nivel: 'medio', nuevo: true }), '10/11/2025')).toEqual([
      'IA · calcificaciones',
      'nuevas vs. previa 10/11/2025',
    ]);
    expect(etiquetaHallazgo(h({ tipo: 'calc', nivel: 'medio' }))).toBe('IA · calcificaciones');
    expect(lineasHallazgo(h({ tipo: 'nuevo', nivel: 'medio', nuevo: true }), '10/11/2025')).toEqual([
      'IA · nuevo',
      'vs. previa 10/11/2025',
    ]);
  });

  it('el círculo: centro en el hallazgo y radio del servicio (o 8 mm sin él)', () => {
    const img = { columnas: 3000, filas: 4000, mmPx: 0.1 };
    expect(circuloHallazgo(h({ x: 0.5, y: 0.25, r: 0.01 }), img)).toEqual([
      [1500, 1000],
      [1530, 1000],
    ]);
    expect(circuloHallazgo(h({ x: 0.5, y: 0.25 }), img)[1]).toEqual([1580, 1000]);
  });

  it('el texto va en el fondo, a la altura del hallazgo, dentro de la imagen y sin pisar otro', () => {
    const limites = { x: 0, y: 0, ancho: 600, alto: 800 };
    const tam = { ancho: 150, alto: 40 };
    // Fondo a la derecha: empieza pasado el borde de la mama.
    const a = cajaTexto([200, 300], [400, 300], true, tam, limites, []);
    expect(a).toEqual({ x: 412, y: 280, ancho: 150, alto: 40 });
    // Fondo a la izquierda: termina antes del borde.
    const b = cajaTexto([400, 300], [250, 300], false, tam, limites, []);
    expect(b.x + b.ancho).toBe(238);
    // Sin lugar al costado, queda pegada al borde de la imagen (no se sale).
    const c = cajaTexto([400, 300], [560, 300], true, tam, limites, []);
    expect(c.x).toBe(450);
    // Otro texto a la misma altura: se corre hacia abajo lo justo.
    const d = cajaTexto([200, 310], [400, 310], true, tam, limites, [a]);
    expect(d.y).toBeGreaterThanOrEqual(a.y + a.alto + 4);
    // Arriba del todo: no sube más allá de la imagen.
    expect(cajaTexto([200, 5], [400, 5], true, tam, limites, []).y).toBe(0);
  });

  it('resumen y avisos', () => {
    const a = analisisMama(RESPUESTA)!;
    expect(resumenMama(a)).toEqual({
      tipo: 'success',
      mensaje: 'Mamografía: densidad B, 2 marcas para revisar, 1 nueva respecto de la previa.',
    });
    expect(resumenMama(a, '10/11/2025').mensaje).toBe(
      'Mamografía: densidad B, 2 marcas para revisar, 1 nueva respecto de la previa del 10/11/2025.'
    );
    expect(avisoErrorMama(422, { motivo: 'no llegó ninguna vista' })).toBe(
      'No se pudo analizar: no llegó ninguna vista.'
    );
    expect(avisoErrorMama(503, null)).toBe('El análisis de mamografía no está disponible en este visor.');
  });
});
