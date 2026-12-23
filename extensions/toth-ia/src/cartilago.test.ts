import {
  SEGMENTOS,
  anotadorValido,
  codificarCorte,
  decodificarCorte,
  esDpConSupresionGrasa,
  firmar,
  leerMascara,
  motivoNoCartilago,
  resumir,
  sumarEdicion,
  textoDuracion,
  tramosValidos,
} from './cartilago';

const SAGITAL = [-0.99, 0.05, 0.02];
const serie = (cambios = {}) => ({
  Modality: 'MR',
  SeriesDescription: 'pd_tse_fs_sag der_smmsk_recon',
  cortes: 22,
  normal: SAGITAL,
  ...cambios,
});

describe('qué serie sirve', () => {
  it('acepta la sagital DP con supresión grasa de los tres centros', () => {
    expect(motivoNoCartilago(serie())).toBeNull();
    expect(motivoNoCartilago(serie({ SeriesDescription: 'pdw_fs sense_smmsk_recon' }))).toBeNull();
    expect(
      motivoNoCartilago(serie({ SeriesDescription: 'pd_tse_fs_sag_izq', cortes: 30 }))
    ).toBeNull();
    expect(motivoNoCartilago(serie({ SeriesDescription: 'dp_tse_fs_sag' }))).toBeNull();
    expect(motivoNoCartilago(serie({ SeriesDescription: 'SAG PD FS' }))).toBeNull();
  });

  it('reconoce la secuencia por palabras sueltas, no por letras dentro de otra palabra', () => {
    expect(esDpConSupresionGrasa('t2_tse_sag der')).toBe(false);
    expect(esDpConSupresionGrasa('t2_tse_fs_sag')).toBe(false);
    expect(esDpConSupresionGrasa('pd_tse_sag')).toBe(false);
    expect(esDpConSupresionGrasa('updfs')).toBe(false);
    expect(esDpConSupresionGrasa(undefined)).toBe(false);
    expect(esDpConSupresionGrasa('PD FAT SAT sag')).toBe(true);
    expect(esDpConSupresionGrasa('pd_spair_sag')).toBe(true);
  });

  it('rechaza lo que no es resonancia, otra secuencia, otro plano o un número raro de cortes', () => {
    expect(motivoNoCartilago(serie({ Modality: 'CR' }))).toMatch(/no es una resonancia/);
    expect(motivoNoCartilago(serie({ SeriesDescription: 't2_tse_sag der' }))).toMatch(
      /sagital DP con supresión grasa/
    );
    // El mismo nombre en una coronal: manda el plano real.
    expect(motivoNoCartilago(serie({ normal: [0.05, -0.99, 0.02] }))).toMatch(/sagital DP/);
    expect(motivoNoCartilago(serie({ normal: null }))).toMatch(/orientación/);
    expect(motivoNoCartilago(serie({ cortes: 3 }))).toMatch(/3 cortes/);
    expect(motivoNoCartilago(serie({ cortes: 160 }))).toMatch(/160 cortes/);
  });

  it('no mira la parte del cuerpo: no la recibe', () => {
    // En un centro la cabecera de las rodillas dice HEART; el objeto ni la lleva.
    expect(Object.keys(serie())).not.toContain('BodyPartExamined');
  });
});

describe('los tramos de un corte', () => {
  it('codifica sólo lo que no es fondo, y junta píxeles iguales seguidos', () => {
    //                0  1  2  3  4  5  6  7  8  9
    const corte = [0, 2, 2, 2, 0, 0, 3, 3, 1, 0];
    expect(codificarCorte(corte, corte.length)).toEqual([1, 3, 2, 6, 2, 3, 8, 1, 1]);
    expect(codificarCorte(new Uint8Array(16), 16)).toEqual([]);
    expect(codificarCorte([4, 4, 4], 3)).toEqual([0, 3, 4]);
  });

  it('va y vuelve sin perder nada', () => {
    const corte = new Uint8Array(1024);
    for (let i = 0; i < corte.length; i++) {
      corte[i] = (i * 7919) % 13 < 3 ? ((i >> 3) % 4) + 1 : 0;
    }
    const tramos = codificarCorte(corte, corte.length);
    const vuelta = new Uint8Array(1024).fill(9);
    expect(decodificarCorte(tramos, vuelta)).toBe(true);
    expect(Array.from(vuelta)).toEqual(Array.from(corte));
  });

  it('rechaza tramos que se pisan, se salen del corte o traen una etiqueta desconocida', () => {
    const n = 100;
    expect(tramosValidos([0, 10, 1, 10, 5, 2], n)).toBe(true);
    expect(tramosValidos([0, 10, 1, 9, 5, 2], n)).toBe(false); // se pisan
    expect(tramosValidos([20, 5, 1, 0, 5, 2], n)).toBe(false); // desordenados
    expect(tramosValidos([95, 6, 1], n)).toBe(false); // se sale
    expect(tramosValidos([0, 0, 1], n)).toBe(false); // largo cero
    expect(tramosValidos([0, 5, 0], n)).toBe(false); // el fondo no se escribe
    expect(tramosValidos([0, 5, SEGMENTOS.length + 1], n)).toBe(false);
    expect(tramosValidos([0, 5], n)).toBe(false); // incompleto
    expect(tramosValidos([0.5, 5, 1], n)).toBe(false);
    expect(tramosValidos('0,5,1', n)).toBe(false);
  });

  it('no toca el destino si los tramos no valen', () => {
    const destino = new Uint8Array(8).fill(3);
    expect(decodificarCorte([0, 20, 1], destino)).toBe(false);
    expect(Array.from(destino)).toEqual(new Array(8).fill(3));
  });
});

describe('la máscara que devuelve el servicio', () => {
  const forma = { filas: 4, columnas: 5, objectUIDs: ['1.2.3.1', '1.2.3.2', '1.2.3.3'] };
  const guardada = (cambios = {}) => ({
    version: 1,
    estado: 'borrador',
    anotador: 'prueba',
    filas: 4,
    columnas: 5,
    cortes: [
      { objectUID: '1.2.3.2', rle: [3, 4, 2] },
      { objectUID: '1.2.3.1', rle: [] },
    ],
    segundos: 125,
    origen: 'manual',
    guardado: '2026-12-22T21:30:00+00:00',
    ...cambios,
  });

  it('se acepta si calza con la serie abierta, venga en el orden que venga', () => {
    const m = leerMascara(guardada(), forma);
    expect(m?.estado).toBe('borrador');
    expect(m?.cortes.map(c => c.objectUID)).toEqual(['1.2.3.2', '1.2.3.1']);
    expect(m?.segundos).toBe(125);
  });

  it('se descarta entera si algo no calza', () => {
    expect(leerMascara(null, forma)).toBeNull();
    expect(leerMascara(guardada({ version: 2 }), forma)).toBeNull();
    expect(leerMascara(guardada({ filas: 8 }), forma)).toBeNull();
    expect(leerMascara(guardada({ estado: 'otra' }), forma)).toBeNull();
    expect(leerMascara(guardada({ cortes: [{ objectUID: '9.9.9', rle: [] }] }), forma)).toBeNull(); // un corte de otra serie
    expect(
      leerMascara(guardada({ cortes: [{ objectUID: '1.2.3.1', rle: [0, 99, 1] }] }), forma)
    ).toBeNull(); // tramos fuera del corte
    expect(
      leerMascara(
        guardada({
          cortes: [
            { objectUID: '1.2.3.1', rle: [] },
            { objectUID: '1.2.3.1', rle: [] },
          ],
        }),
        forma
      )
    ).toBeNull(); // un corte repetido
  });
});

describe('resumen y tiempos', () => {
  it('cuenta cortes y píxeles por cartílago', () => {
    const r = resumir([
      { objectUID: 'a', rle: [0, 10, 2, 20, 5, 2, 30, 4, 3] },
      { objectUID: 'b', rle: [5, 6, 2] },
      { objectUID: 'c', rle: [] },
    ]);
    expect(r.cortes).toEqual([0, 0, 2, 1, 0]);
    expect(r.pixeles).toEqual([0, 0, 21, 4, 0]);
    expect(r.cortesConEtiqueta).toBe(2);
  });

  it('la firma distingue máscaras distintas y no depende de los cortes vacíos', () => {
    const a = [
      { objectUID: '1.2.1', rle: [] },
      { objectUID: '1.2.2', rle: [10, 5, 2] },
    ];
    expect(firmar(a)).toBe(firmar(JSON.parse(JSON.stringify(a))));
    expect(firmar(a)).not.toBe(firmar([a[0], { objectUID: '1.2.2', rle: [10, 5, 3] }]));
    expect(firmar(a)).not.toBe(firmar([a[0], { objectUID: '1.2.2', rle: [10, 6, 2] }]));
    // El mismo dibujo en otro corte no es la misma máscara.
    expect(firmar(a)).not.toBe(
      firmar([
        { objectUID: '1.2.1', rle: [10, 5, 2] },
        { objectUID: '1.2.2', rle: [] },
      ])
    );
    expect(firmar([{ objectUID: '1.2.1', rle: [] }])).toBe(firmar([]));
  });

  it('el tiempo de edición no cuenta las pausas largas', () => {
    expect(sumarEdicion(0, null, 1000)).toBe(0); // el primer cambio sólo arranca el reloj
    expect(sumarEdicion(10, 1000, 6000)).toBe(15);
    expect(sumarEdicion(10, 1000, 1000 + 20 * 60 * 1000)).toBe(40); // un café: 30 s como mucho
    expect(sumarEdicion(10, 5000, 1000)).toBe(10); // reloj hacia atrás
  });

  it('escribe la duración como se lee', () => {
    expect(textoDuracion(42)).toBe('42 s');
    expect(textoDuracion(725)).toBe('12 min 05 s');
  });

  it('el código de anotador tiene forma conocida o no vale', () => {
    expect(anotadorValido('em-01')).toBe('em-01');
    expect(anotadorValido('EM')).toBe('');
    expect(anotadorValido('a')).toBe('');
    expect(anotadorValido('con espacio')).toBe('');
    expect(anotadorValido(undefined)).toBe('');
  });
});
