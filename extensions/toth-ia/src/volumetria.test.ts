import {
  afinRAS,
  ampliarCorte,
  armarNifti,
  contarEtiquetas,
  dimensionesReducidas,
  esVolumetria,
  factorReduccion,
  leerEtiquetas,
  motivoNoVolumetria,
  motivoResultadoDudoso,
  nombreRegion,
  reducirCorte,
  resumirVolumetria,
  texto,
  textoAsimetria,
  textoInforme,
  volumenVoxel,
  type Geometria,
} from './volumetria';

const AXIAL: Geometria = {
  filas: 4,
  columnas: 6,
  cortes: 3,
  espaciado: [1, 1],
  direccionFila: [1, 0, 0],
  direccionColumna: [0, 1, 0],
  posicion: [10, 20, 30],
  paso: [0, 0, 1],
};

// Sagital como la MPRAGE de un Siemens: las columnas van hacia atrás, las filas hacia abajo, los cortes hacia la izquierda.
const SAGITAL: Geometria = {
  filas: 768,
  columnas: 768,
  cortes: 144,
  espaciado: [0.306, 0.306],
  direccionFila: [0, 1, 0],
  direccionColumna: [0, 0, -1],
  posicion: [-70, -120, 110],
  paso: [1, 0, 0],
};

describe('qué serie sirve', () => {
  const t1 = {
    Modality: 'MR',
    SeriesDescription: 't1_mprage_sag_p2_iso',
    SliceThickness: 1,
    cortes: 144,
  };

  it('acepta una T1 3D de corte fino', () => {
    expect(motivoNoVolumetria(t1)).toBeNull();
    expect(esVolumetria({ ...t1, SeriesDescription: 'Sag 3D BRAVO' })).toBe(true);
    expect(esVolumetria({ ...t1, SeriesDescription: 'sT1W_3D_TFE', SliceThickness: '1.2' })).toBe(
      true
    );
    expect(esVolumetria({ ...t1, SliceThickness: undefined })).toBe(true);
  });

  it('rechaza lo que no es resonancia, lo que tiene pocos cortes, el corte grueso y lo que no es T1', () => {
    expect(motivoNoVolumetria({ ...t1, Modality: 'CT' })).toMatch(/resonancia/);
    expect(motivoNoVolumetria({ ...t1, cortes: 24 })).toMatch(/24 cortes/);
    expect(motivoNoVolumetria({ ...t1, SliceThickness: 5 })).toMatch(/5,0 mm/);
    expect(motivoNoVolumetria({ ...t1, SeriesDescription: 't2_tirm_tra_dark-fluid' })).toMatch(
      /no parece una T1/
    );
    expect(motivoNoVolumetria({ ...t1, SeriesDescription: '' })).toMatch(/no parece una T1/);
  });
});

describe('reducción a ~1 mm', () => {
  it('elige el factor por el tamaño del píxel', () => {
    expect(factorReduccion([0.306, 0.306])).toBe(3);
    expect(factorReduccion([0.5, 0.5])).toBe(2);
    expect(factorReduccion([0.94, 0.94])).toBe(1);
    expect(factorReduccion([1, 1])).toBe(1);
    expect(factorReduccion([0, 0])).toBe(1);
  });

  it('promedia bloques y descarta lo que sobra', () => {
    // 4 filas × 6 columnas, f = 2 → 2 filas × 3 columnas
    const corte = Float32Array.from({ length: 24 }, (_, i) => i);
    const destino = new Float32Array(6 + 6);
    reducirCorte(corte, 4, 6, 2, destino, 6);
    expect(Array.from(destino.slice(0, 6))).toEqual([0, 0, 0, 0, 0, 0]);
    // primer bloque: 0, 1, 6, 7 → 3,5
    expect(Array.from(destino.slice(6))).toEqual([3.5, 5.5, 7.5, 15.5, 17.5, 19.5]);
    expect(dimensionesReducidas(AXIAL, 2)).toEqual([3, 2, 3]);
    expect(dimensionesReducidas(SAGITAL, 3)).toEqual([256, 256, 144]);
  });

  it('calcula el volumen del vóxel reducido', () => {
    expect(volumenVoxel(AXIAL, 2)).toBeCloseTo(4);
    expect(volumenVoxel(SAGITAL, 3)).toBeCloseTo(0.918 * 0.918 * 1, 5);
  });
});

describe('orientación (LPS de DICOM → RAS de NIfTI)', () => {
  const mm = (afin: number[][], ijk: number[]) =>
    afin.slice(0, 3).map(f => f[0] * ijk[0] + f[1] * ijk[1] + f[2] * ijk[2] + f[3]);

  it('axial: cambia de signo x e y', () => {
    const a = afinRAS(AXIAL);
    expect(mm(a, [0, 0, 0])).toEqual([-10, -20, 30]);
    expect(mm(a, [1, 0, 0])).toEqual([-11, -20, 30]); // una columna más: hacia la izquierda (L+), o sea R−
    expect(mm(a, [0, 1, 0])).toEqual([-10, -21, 30]); // una fila más: hacia atrás (P+), o sea A−
    expect(mm(a, [0, 0, 2])).toEqual([-10, -20, 32]);
  });

  it('sagital: columnas hacia atrás, filas hacia abajo, cortes hacia la izquierda', () => {
    const a = afinRAS(SAGITAL);
    const p = mm(a, [10, 20, 5]);
    expect(p[0]).toBeCloseTo(-(-70 + 5)); // R = −L
    expect(p[1]).toBeCloseTo(-(-120 + 10 * 0.306)); // A = −P
    expect(p[2]).toBeCloseTo(110 - 20 * 0.306); // S
  });

  it('con reducción, el primer vóxel es el centro del bloque', () => {
    const a = afinRAS(SAGITAL, 3);
    const p = mm(a, [0, 0, 0]);
    expect(p[1]).toBeCloseTo(-(-120 + 0.306)); // un píxel más atrás que el primero
    expect(p[2]).toBeCloseTo(110 - 0.306);
    expect(Math.hypot(a[0][0], a[1][0], a[2][0])).toBeCloseTo(0.918);
  });
});

describe('NIfTI', () => {
  it('arma una cabecera que el modelo sabe leer', () => {
    const datos = Float32Array.from({ length: 6 * 4 * 3 }, (_, i) => i);
    const buffer = armarNifti(datos, [6, 4, 3], afinRAS(AXIAL));
    const dv = new DataView(buffer);
    expect(buffer.byteLength).toBe(352 + datos.byteLength);
    expect(dv.getInt32(0, true)).toBe(348);
    expect([0, 1, 2, 3].map(i => dv.getInt16(40 + i * 2, true))).toEqual([3, 6, 4, 3]);
    expect(dv.getInt16(70, true)).toBe(16);
    expect(dv.getInt16(72, true)).toBe(32);
    expect(dv.getFloat32(108, true)).toBe(352);
    expect(dv.getInt16(252, true)).toBe(0);
    expect(dv.getInt16(254, true)).toBe(1);
    expect([0, 1, 2, 3].map(i => dv.getFloat32(280 + i * 4, true))).toEqual([-1, -0, -0, -10]);
    expect([0, 1, 2, 3].map(i => dv.getFloat32(312 + i * 4, true))).toEqual([0, 0, 1, 30]);
    expect(String.fromCharCode(dv.getUint8(344), dv.getUint8(345), dv.getUint8(346))).toBe('n+1');
    expect(new Float32Array(buffer, 352)[23]).toBe(23);
    expect(() => armarNifti(datos, [6, 4, 4], afinRAS(AXIAL))).toThrow();
  });

  it('lee las etiquetas en float32 y en bytes', () => {
    const datos = Float32Array.from([0, 1, 77, 103, 300, -2]);
    const { dims, etiquetas } = leerEtiquetas(armarNifti(datos, [3, 2, 1], afinRAS(AXIAL)));
    expect(dims).toEqual([3, 2, 1]);
    expect(Array.from(etiquetas)).toEqual([0, 1, 77, 103, 0, 0]);

    const bytes = new ArrayBuffer(352 + 6);
    const dv = new DataView(bytes);
    dv.setInt32(0, 348, true);
    [3, 3, 2, 1].forEach((v, i) => dv.setInt16(40 + i * 2, v, true));
    dv.setInt16(70, 2, true);
    dv.setFloat32(108, 352, true);
    new Uint8Array(bytes, 352).set([5, 6, 7, 8, 9, 10]);
    expect(Array.from(leerEtiquetas(bytes).etiquetas)).toEqual([5, 6, 7, 8, 9, 10]);
  });

  it('rechaza lo que no es un NIfTI sin comprimir', () => {
    expect(() => leerEtiquetas(new ArrayBuffer(10))).toThrow(/vacío/);
    const gz = new ArrayBuffer(400);
    new Uint8Array(gz).set([0x1f, 0x8b]);
    expect(() => leerEtiquetas(gz)).toThrow(/comprimido/);
    expect(() => leerEtiquetas(new ArrayBuffer(400))).toThrow(/NIfTI/);
  });

  it('amplía un corte reducido al tamaño completo', () => {
    // volumen reducido 2×2×2; el corte 1 es [[1, 2], [3, 4]]
    const etiquetas = Uint8Array.from([9, 9, 9, 9, 1, 2, 3, 4]);
    const destino = new Uint8Array(5 * 5);
    ampliarCorte(etiquetas, [2, 2, 2], 1, 2, 5, 5, destino);
    expect(Array.from(destino)).toEqual([
      1, 1, 2, 2, 0, 1, 1, 2, 2, 0, 3, 3, 4, 4, 0, 3, 3, 4, 4, 0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe('volúmenes', () => {
  const nombres = [
    'BG',
    'ctx-lh-superiorfrontal',
    'ctx-rh-superiorfrontal',
    'ctx-lh-entorhinal',
    'ctx-rh-insula',
    'Left-Hippocampus',
    'Right-Hippocampus',
    'Left-Lateral-Ventricle',
    'Right-Inf-Lat-Vent',
    'Left-Thalamus-Proper*',
    'CSF',
    'Brain-Stem',
    'Left-Cerebellum-Cortex',
    'Right-Cerebellum-White-Matter',
    '3rd-Ventricle',
  ];
  // vóxeles de 2 mm³: 1.000 vóxeles = 2 mL
  const cuenta = [
    99999, 5000, 6000, 500, 700, 2000, 2200, 4000, 150, 3000, 9000, 10000, 20000, 5000, 400,
  ];
  const v = resumirVolumetria(cuenta, nombres, 2);

  it('suma por estructura y por lado', () => {
    expect(v.hipocampo).toEqual({ izq: 4, der: 4.4 });
    expect(v.ventriculoLateral).toEqual({ izq: 8, der: 0 });
    expect(v.astaInferior).toEqual({ izq: 0, der: 0.3 });
    expect(v.talamo).toEqual({ izq: 6, der: 0 });
    expect(v.lobulos.frontal).toEqual({ izq: 10, der: 12 });
    expect(v.lobulos.temporal).toEqual({ izq: 1, der: 0 });
    expect(v.lobulos.insula).toEqual({ izq: 0, der: 1.4 });
    expect(v.tercerVentriculo).toBeCloseTo(0.8);
    expect(v.tronco).toBe(20);
    expect(v.cerebelo).toBe(50);
    expect(v.regiones).toBe(14);
  });

  it('el tejido no cuenta ventrículos ni LCR', () => {
    // todo menos ventrículo lateral (8), asta inferior (0,3), LCR (18) y 3.er ventrículo (0,8)
    expect(v.tejido).toBeCloseTo(10 + 12 + 1 + 1.4 + 4 + 4.4 + 6 + 20 + 40 + 10);
  });

  it('la asimetría del hipocampo es izquierdo menos derecho sobre el promedio', () => {
    expect(v.asimetriaHipocampo).toBeCloseTo((200 * (4 - 4.4)) / 8.4);
    expect(textoAsimetria(v.asimetriaHipocampo)).toBe('9,5 % (mayor el derecho)');
    expect(textoAsimetria(null)).toBe('sin dato');
    expect(resumirVolumetria([0, 0], ['BG', 'CSF'], 1).asimetriaHipocampo).toBeNull();
  });

  it('avisa cuando el resultado no puede ser un cerebro', () => {
    expect(motivoResultadoDudoso(v)).toMatch(/cerebro completo/); // 14 regiones y 109 mL
    const completo = { ...v, regiones: 100, tejido: 1100 };
    expect(motivoResultadoDudoso(completo)).toBeNull();
    expect(motivoResultadoDudoso({ ...completo, hipocampo: { izq: 0, der: 0 } })).toMatch(
      /hipocampos/
    );
  });

  it('cuenta las etiquetas', () => {
    const c = contarEtiquetas(Uint8Array.from([0, 0, 3, 3, 3, 103]));
    expect(c[0]).toBe(2);
    expect(c[3]).toBe(3);
    expect(c[103]).toBe(1);
    expect(c.length).toBe(256);
  });

  it('escribe el texto del pre-informe, con coma decimal y sin interpretar', () => {
    const informe = textoInforme(v);
    expect(informe).toContain('pre-evaluación por IA, no diagnóstica');
    expect(informe).toContain('Hipocampo: derecho 4,40 mL, izquierdo 4,00 mL.');
    expect(informe).not.toMatch(/asimetr|asta inferior/i);
    expect(informe).toContain('Ventrículo lateral: derecho 0,0 mL, izquierdo 8,0 mL.');
    expect(informe).toContain('frontal 12,0 / 10,0');
    expect(informe).not.toMatch(/atrofia|normal para|patol/i);
    expect(texto(1234.5, 0)).toBe('1235');
    expect(texto(0.25, 2)).toBe('0,25');
  });
});

describe('nombres de las regiones', () => {
  it('los traduce', () => {
    expect(nombreRegion('Left-Hippocampus')).toBe('Hipocampo izquierdo');
    expect(nombreRegion('Right-Inf-Lat-Vent')).toBe('Asta inferior derecho');
    expect(nombreRegion('Left-Thalamus-Proper*')).toBe('Tálamo izquierdo');
    expect(nombreRegion('ctx-rh-entorhinal')).toBe('Corteza der.: entorrinal');
    expect(nombreRegion('ctx-lh-superiorfrontal')).toBe('Corteza izq.: frontal superior');
    expect(nombreRegion('3rd-Ventricle')).toBe('3.er ventrículo');
    expect(nombreRegion('CC_Anterior')).toBe('Cuerpo calloso, anterior');
    expect(nombreRegion('algo-nuevo')).toBe('algo-nuevo');
  });
});
