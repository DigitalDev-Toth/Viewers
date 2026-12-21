/**
 * «Medir IA» en una resonancia de cerebro con T1 3D: volumetría por estructura
 * calculada EN EL NAVEGADOR con BrainChop (`@brainchop/core`, modelo
 * `mindsnap`, 104 regiones). La imagen no sale del equipo: no hay servicio
 * detrás. Aquí vive lo que se decide sin tocar el visor: qué serie sirve, cómo
 * se arma el volumen que recibe el modelo, cómo se leen sus etiquetas y qué
 * cifras se muestran. El lado del visor está en `medirVolumetria.ts`.
 *
 * Es una PRE-EVALUACIÓN no diagnóstica por IA (`AVISO_VOLUMETRIA`): el modelo
 * es de investigación, no trae valores normales por edad ni volumen
 * intracraneal, y el radiólogo tiene que mirar los contornos antes de usar una
 * cifra.
 */

export const MODELO = 'mindsnap';

export const AVISO_VOLUMETRIA = {
  titulo: 'Pre-informe',
  caracter: 'Pre-evaluación no diagnóstica por IA',
  detalle:
    'Volúmenes estimados en este equipo por un modelo de investigación. Revise los contornos sobre la imagen antes de usar una cifra. No trae valores normales por edad: un volumen aislado no dice si hay atrofia.',
} as const;

/** Lo que se necesita de la serie para decidir si sirve. */
export type SerieVolumetria = {
  Modality?: string;
  SeriesDescription?: string;
  SliceThickness?: number | string;
  cortes: number;
};

/** Nombres con que los equipos llaman a una T1 volumétrica (MPRAGE, BRAVO, SPGR, TFE, «t1 3d»…). */
const T1_VOLUMETRICA =
  /mp-?rage|bravo|fspgr|spgr|\btfe\b|t1w?[_ ]*3d|3d[_ ]*t1|t1.*(iso|vol|mpr\b|cube|space)|(vol|cube|space).*t1/i;

export const CORTES_MINIMOS = 100;
export const GROSOR_MAXIMO_MM = 1.6;

/**
 * Por qué una serie no sirve para la volumetría, o null si sirve: resonancia,
 * 100 cortes o más, corte de hasta 1,6 mm y nombre de T1 (o de T1 volumétrica).
 */
export function motivoNoVolumetria(serie: SerieVolumetria): string | null {
  if (String(serie.Modality ?? '').toUpperCase() !== 'MR') {
    return 'La volumetría cerebral se calcula sobre una resonancia: abre la serie T1 3D en el cuadro activo.';
  }
  if (!(serie.cortes >= CORTES_MINIMOS)) {
    return `Esta serie trae ${serie.cortes || 0} cortes: la volumetría necesita la T1 3D (MPRAGE o equivalente), de ${CORTES_MINIMOS} cortes o más.`;
  }
  const grosor = Number(serie.SliceThickness);
  if (Number.isFinite(grosor) && grosor > GROSOR_MAXIMO_MM) {
    return `Esta serie tiene cortes de ${texto(grosor, 1)} mm: la volumetría necesita la T1 3D, de corte fino.`;
  }
  const nombre = String(serie.SeriesDescription ?? '');
  if (!/t1/i.test(nombre) && !T1_VOLUMETRICA.test(nombre)) {
    return 'Esta serie no parece una T1 3D (MPRAGE o equivalente): ábrela en el cuadro activo y vuelve a medir.';
  }
  return null;
}

export function esVolumetria(serie: SerieVolumetria): boolean {
  return motivoNoVolumetria(serie) === null;
}

// ─── Geometría y NIfTI ──────────────────────────────────────────────────────

export type Geometria = {
  filas: number;
  columnas: number;
  cortes: number;
  /** PixelSpacing de DICOM: [entre filas, entre columnas], en mm. */
  espaciado: [number, number];
  /** Coseno de la dirección en que crecen las columnas (a lo largo de una fila), en LPS. */
  direccionFila: number[];
  /** Coseno de la dirección en que crecen las filas (a lo largo de una columna), en LPS. */
  direccionColumna: number[];
  /** ImagePositionPatient del primer corte, en LPS. */
  posicion: number[];
  /** Vector del centro de un corte al del siguiente, en mm (LPS). */
  paso: number[];
};

/**
 * Cuántos píxeles se promedian por lado antes de mandar el volumen al modelo.
 * El modelo trabaja a 1 mm: una T1 reconstruida a 0,3 mm (768×768) no le aporta
 * nada y multiplica por nueve la memoria y el tiempo. 0,31 mm → 3; 0,5 → 2; 0,9 → 1.
 */
export function factorReduccion(espaciado: [number, number]): number {
  const menor = Math.min(espaciado[0], espaciado[1]);
  if (!(menor > 0)) {
    return 1;
  }
  return Math.max(1, Math.min(4, Math.round(1 / menor)));
}

/** Tamaño del volumen reducido: [columnas, filas, cortes]. */
export function dimensionesReducidas(g: Geometria, f: number): [number, number, number] {
  return [Math.floor(g.columnas / f), Math.floor(g.filas / f), g.cortes];
}

/** Volumen de un vóxel del volumen reducido, en mm³. */
export function volumenVoxel(g: Geometria, f: number): number {
  return g.espaciado[0] * f * g.espaciado[1] * f * Math.hypot(g.paso[0], g.paso[1], g.paso[2]);
}

/**
 * Promedia bloques de f×f píxeles de un corte y los deja en `destino` a partir
 * de `desde` (un corte reducido ocupa nx·ny valores). Las columnas y filas que
 * sobran al final se descartan.
 */
export function reducirCorte(
  pixeles: ArrayLike<number>,
  filas: number,
  columnas: number,
  f: number,
  destino: Float32Array,
  desde: number
): void {
  const nx = Math.floor(columnas / f);
  const ny = Math.floor(filas / f);
  const divisor = f * f;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let suma = 0;
      for (let dy = 0; dy < f; dy++) {
        const fila = (y * f + dy) * columnas + x * f;
        for (let dx = 0; dx < f; dx++) {
          suma += pixeles[fila + dx];
        }
      }
      destino[desde + y * nx + x] = suma / divisor;
    }
  }
}

/**
 * Matriz 4×4 (por filas) que lleva el índice de vóxel (columna, fila, corte) del
 * volumen reducido a milímetros en RAS, que es lo que usa NIfTI. DICOM está en
 * LPS: se cambian de signo x e y. Con f > 1 el centro del primer vóxel es el
 * centro del bloque de f×f píxeles.
 */
export function afinRAS(g: Geometria, f = 1): number[][] {
  const dx = g.espaciado[1] * f; // entre columnas
  const dy = g.espaciado[0] * f; // entre filas
  const corrimiento = (f - 1) / 2;
  const origen = [0, 1, 2].map(
    k =>
      g.posicion[k] +
      corrimiento * g.espaciado[1] * g.direccionFila[k] +
      corrimiento * g.espaciado[0] * g.direccionColumna[k]
  );
  const lps = [0, 1, 2].map(k => [
    g.direccionFila[k] * dx,
    g.direccionColumna[k] * dy,
    g.paso[k],
    origen[k],
  ]);
  return [lps[0].map(v => -v), lps[1].map(v => -v), lps[2], [0, 0, 0, 1]];
}

const CABECERA = 352; // 348 de la cabecera NIfTI-1 + 4 de extensión vacía

/** Un NIfTI-1 de un solo archivo (.nii), float32, con la orientación en el sform. */
export function armarNifti(
  datos: Float32Array,
  dims: [number, number, number],
  afin: number[][]
): ArrayBuffer {
  const [nx, ny, nz] = dims;
  if (datos.length !== nx * ny * nz) {
    throw new Error('armarNifti: los datos no calzan con las dimensiones');
  }
  const buffer = new ArrayBuffer(CABECERA + datos.byteLength);
  const dv = new DataView(buffer);
  dv.setInt32(0, 348, true); // sizeof_hdr
  [3, nx, ny, nz, 1, 1, 1, 1].forEach((v, i) => dv.setInt16(40 + i * 2, v, true)); // dim
  dv.setInt16(70, 16, true); // datatype: float32
  dv.setInt16(72, 32, true); // bitpix
  const tam = [0, 1, 2].map(c => Math.hypot(afin[0][c], afin[1][c], afin[2][c]));
  [1, tam[0], tam[1], tam[2], 0, 0, 0, 0].forEach((v, i) => dv.setFloat32(76 + i * 4, v, true)); // pixdim
  dv.setFloat32(108, CABECERA, true); // vox_offset
  dv.setFloat32(112, 1, true); // scl_slope
  dv.setFloat32(116, 0, true); // scl_inter
  dv.setUint8(123, 2); // xyzt_units: mm
  dv.setInt16(252, 0, true); // qform_code
  dv.setInt16(254, 1, true); // sform_code: coordenadas del equipo
  for (let fila = 0; fila < 3; fila++) {
    for (let c = 0; c < 4; c++) {
      dv.setFloat32(280 + fila * 16 + c * 4, afin[fila][c], true);
    }
  }
  [0x6e, 0x2b, 0x31, 0x00].forEach((v, i) => dv.setUint8(344 + i, v)); // «n+1»
  new Float32Array(buffer, CABECERA).set(datos);
  return buffer;
}

/** Las etiquetas de un NIfTI de salida (sin comprimir), como un byte por vóxel, y sus dimensiones. */
export function leerEtiquetas(buffer: ArrayBuffer): {
  dims: [number, number, number];
  etiquetas: Uint8Array;
} {
  const dv = new DataView(buffer);
  if (buffer.byteLength < CABECERA) {
    throw new Error('El modelo devolvió un archivo vacío.');
  }
  if (dv.getUint8(0) === 0x1f && dv.getUint8(1) === 0x8b) {
    throw new Error('El modelo devolvió un archivo comprimido.');
  }
  const le = dv.getInt32(0, true) === 348;
  if (!le && dv.getInt32(0, false) !== 348) {
    throw new Error('El modelo devolvió algo que no es un NIfTI.');
  }
  const dims: [number, number, number] = [
    dv.getInt16(42, le),
    dv.getInt16(44, le),
    dv.getInt16(46, le),
  ];
  const n = dims[0] * dims[1] * dims[2];
  const tipo = dv.getInt16(70, le);
  const desde = Math.max(CABECERA, Math.floor(dv.getFloat32(108, le)));
  const bytes: Record<number, number> = { 2: 1, 256: 1, 4: 2, 512: 2, 8: 4, 768: 4, 16: 4, 64: 8 };
  if (!bytes[tipo] || !(n > 0) || desde + n * bytes[tipo] > buffer.byteLength) {
    throw new Error('El modelo devolvió un volumen que no se puede leer.');
  }
  const etiquetas = new Uint8Array(n);
  if (bytes[tipo] === 1) {
    etiquetas.set(new Uint8Array(buffer, desde, n));
    return { dims, etiquetas };
  }
  const leer: Record<number, (p: number) => number> = {
    4: p => dv.getInt16(p, le),
    512: p => dv.getUint16(p, le),
    8: p => dv.getInt32(p, le),
    768: p => dv.getUint32(p, le),
    16: p => dv.getFloat32(p, le),
    64: p => dv.getFloat64(p, le),
  };
  for (let i = 0; i < n; i++) {
    const v = Math.round(leer[tipo](desde + i * bytes[tipo]));
    etiquetas[i] = v > 0 && v < 256 ? v : 0;
  }
  return { dims, etiquetas };
}

/**
 * Las etiquetas de un corte del volumen reducido, llevadas al tamaño completo
 * del corte (vecino más cercano: cada vóxel reducido cubre f×f píxeles).
 */
export function ampliarCorte(
  etiquetas: Uint8Array,
  dims: [number, number, number],
  corte: number,
  f: number,
  filas: number,
  columnas: number,
  destino: { [i: number]: number; length: number }
): void {
  const [nx, ny] = dims;
  const base = corte * nx * ny;
  for (let j = 0; j < filas; j++) {
    const y = Math.floor(j / f);
    for (let i = 0; i < columnas; i++) {
      const x = Math.floor(i / f);
      destino[j * columnas + i] = y < ny && x < nx ? etiquetas[base + y * nx + x] : 0;
    }
  }
}

// ─── Volúmenes ──────────────────────────────────────────────────────────────

export type Par = { izq: number; der: number };

export type Volumetria = {
  hipocampo: Par;
  amigdala: Par;
  ventriculoLateral: Par;
  astaInferior: Par;
  talamo: Par;
  sustanciaBlanca: Par;
  lobulos: Record<Lobulo, Par>;
  tercerVentriculo: number;
  cerebelo: number;
  tronco: number;
  /** Todo lo segmentado salvo ventrículos y LCR. */
  tejido: number;
  /** 100 · (izq − der) / promedio; null si no hay hipocampo. */
  asimetriaHipocampo: number | null;
  /** Cuántas de las regiones del modelo aparecieron. */
  regiones: number;
};

export type Lobulo = 'frontal' | 'parietal' | 'temporal' | 'occipital' | 'cingulo' | 'insula';

/** Regiones del atlas de Desikan-Killiany (nombres de FreeSurfer) por lóbulo. */
export const REGIONES_POR_LOBULO: Record<Lobulo, string[]> = {
  frontal: [
    'superiorfrontal',
    'rostralmiddlefrontal',
    'caudalmiddlefrontal',
    'parsopercularis',
    'parstriangularis',
    'parsorbitalis',
    'lateralorbitofrontal',
    'medialorbitofrontal',
    'precentral',
    'paracentral',
    'frontalpole',
  ],
  parietal: ['superiorparietal', 'inferiorparietal', 'supramarginal', 'postcentral', 'precuneus'],
  temporal: [
    'superiortemporal',
    'middletemporal',
    'inferiortemporal',
    'bankssts',
    'fusiform',
    'transversetemporal',
    'entorhinal',
    'temporalpole',
    'parahippocampal',
  ],
  occipital: ['lateraloccipital', 'lingual', 'cuneus', 'pericalcarine'],
  cingulo: [
    'rostralanteriorcingulate',
    'caudalanteriorcingulate',
    'posteriorcingulate',
    'isthmuscingulate',
  ],
  insula: ['insula'],
};

export const NOMBRE_LOBULO: Record<Lobulo, string> = {
  frontal: 'Frontal',
  parietal: 'Parietal',
  temporal: 'Temporal',
  occipital: 'Occipital',
  cingulo: 'Cíngulo',
  insula: 'Ínsula',
};

const SIN_TEJIDO = /Ventricle|Inf-Lat-Vent|^CSF$|^BG$|^Unknown$|^background$/i;

/** Cuántos vóxeles tiene cada etiqueta (0–255). */
export function contarEtiquetas(etiquetas: Uint8Array): Float64Array {
  const cuenta = new Float64Array(256);
  for (let i = 0; i < etiquetas.length; i++) {
    cuenta[etiquetas[i]]++;
  }
  return cuenta;
}

/** Las cifras del cuadro, en mL, a partir de la cuenta por etiqueta y los nombres del modelo. */
export function resumirVolumetria(
  cuenta: ArrayLike<number>,
  nombres: string[],
  voxelMm3: number
): Volumetria {
  const ml = new Map<string, number>();
  let regiones = 0;
  let tejido = 0;
  for (let i = 1; i < nombres.length && i < cuenta.length; i++) {
    const v = (cuenta[i] * voxelMm3) / 1000;
    ml.set(nombres[i], (ml.get(nombres[i]) ?? 0) + v);
    if (cuenta[i] > 0) {
      regiones++;
      if (!SIN_TEJIDO.test(nombres[i])) {
        tejido += v;
      }
    }
  }
  const de = (nombre: string) => ml.get(nombre) ?? 0;
  // El tálamo viene como «Left-Thalamus-Proper*» en este modelo y como «Left-Thalamus» en otros.
  const par = (...bases: string[]): Par => ({
    izq: bases.reduce((s, b) => s + de(`Left-${b}`), 0),
    der: bases.reduce((s, b) => s + de(`Right-${b}`), 0),
  });
  const lobulos = {} as Record<Lobulo, Par>;
  (Object.keys(REGIONES_POR_LOBULO) as Lobulo[]).forEach(lobulo => {
    lobulos[lobulo] = {
      izq: REGIONES_POR_LOBULO[lobulo].reduce((s, r) => s + de(`ctx-lh-${r}`), 0),
      der: REGIONES_POR_LOBULO[lobulo].reduce((s, r) => s + de(`ctx-rh-${r}`), 0),
    };
  });
  const hipocampo = par('Hippocampus');
  const cerebelo = par('Cerebellum-White-Matter', 'Cerebellum-Cortex');
  const suma = hipocampo.izq + hipocampo.der;
  return {
    hipocampo,
    amigdala: par('Amygdala'),
    ventriculoLateral: par('Lateral-Ventricle'),
    astaInferior: par('Inf-Lat-Vent'),
    talamo: par('Thalamus-Proper*', 'Thalamus'),
    sustanciaBlanca: par('Cerebral-White-Matter'),
    lobulos,
    tercerVentriculo: de('3rd-Ventricle'),
    cerebelo: cerebelo.izq + cerebelo.der,
    tronco: de('Brain-Stem'),
    tejido,
    asimetriaHipocampo: suma > 0 ? (200 * (hipocampo.izq - hipocampo.der)) / suma : null,
    regiones,
  };
}

/** Un resultado que no puede ser un cerebro segmentado: mejor avisar que mostrar cifras. */
export function motivoResultadoDudoso(v: Volumetria): string | null {
  if (v.regiones < 40 || v.tejido < 500) {
    return 'El modelo no reconoció un cerebro completo en esta serie.';
  }
  if (v.hipocampo.izq + v.hipocampo.der <= 0) {
    return 'El modelo no encontró los hipocampos en esta serie.';
  }
  return null;
}

// ─── Texto ──────────────────────────────────────────────────────────────────

/** Un número con coma decimal. */
export function texto(valor: number, decimales = 1): string {
  return valor.toFixed(decimales).replace('.', ',');
}

export function textoAsimetria(v: number | null): string {
  if (v === null) {
    return 'sin dato';
  }
  const mayor = v > 0 ? 'mayor el izquierdo' : v < 0 ? 'mayor el derecho' : 'iguales';
  return `${texto(Math.abs(v), 1)} % (${mayor})`;
}

const NOMBRES_REGION: Record<string, string> = {
  bankssts: 'bancos del surco temporal superior',
  caudalanteriorcingulate: 'cíngulo anterior caudal',
  caudalmiddlefrontal: 'frontal medio caudal',
  cuneus: 'cuña',
  entorhinal: 'entorrinal',
  fusiform: 'fusiforme',
  inferiorparietal: 'parietal inferior',
  inferiortemporal: 'temporal inferior',
  isthmuscingulate: 'istmo del cíngulo',
  lateraloccipital: 'occipital lateral',
  lateralorbitofrontal: 'orbitofrontal lateral',
  lingual: 'lingual',
  medialorbitofrontal: 'orbitofrontal medial',
  middletemporal: 'temporal medio',
  parahippocampal: 'parahipocampal',
  paracentral: 'paracentral',
  parsopercularis: 'pars opercularis',
  parsorbitalis: 'pars orbitalis',
  parstriangularis: 'pars triangularis',
  pericalcarine: 'pericalcarina',
  postcentral: 'poscentral',
  posteriorcingulate: 'cíngulo posterior',
  precentral: 'precentral',
  precuneus: 'precuña',
  rostralanteriorcingulate: 'cíngulo anterior rostral',
  rostralmiddlefrontal: 'frontal medio rostral',
  superiorfrontal: 'frontal superior',
  superiorparietal: 'parietal superior',
  superiortemporal: 'temporal superior',
  supramarginal: 'supramarginal',
  frontalpole: 'polo frontal',
  temporalpole: 'polo temporal',
  transversetemporal: 'temporal transverso',
  insula: 'ínsula',
};

const NOMBRES_ESTRUCTURA: Record<string, string> = {
  'Thalamus-Proper*': 'Tálamo',
  Thalamus: 'Tálamo',
  Caudate: 'Caudado',
  Putamen: 'Putamen',
  Pallidum: 'Pálido',
  Hippocampus: 'Hipocampo',
  Amygdala: 'Amígdala',
  'Accumbens-area': 'Accumbens',
  VentralDC: 'Diencéfalo ventral',
  'Cerebral-White-Matter': 'Sustancia blanca cerebral',
  'Lateral-Ventricle': 'Ventrículo lateral',
  'Inf-Lat-Vent': 'Asta inferior',
  'Cerebellum-White-Matter': 'Sustancia blanca del cerebelo',
  'Cerebellum-Cortex': 'Corteza del cerebelo',
};

const NOMBRES_SUELTOS: Record<string, string> = {
  '3rd-Ventricle': '3.er ventrículo',
  '4th-Ventricle': '4.º ventrículo',
  CSF: 'LCR',
  'Brain-Stem': 'Tronco',
  CC_Posterior: 'Cuerpo calloso, posterior',
  CC_Mid_Posterior: 'Cuerpo calloso, medio posterior',
  CC_Central: 'Cuerpo calloso, central',
  CC_Mid_Anterior: 'Cuerpo calloso, medio anterior',
  CC_Anterior: 'Cuerpo calloso, anterior',
};

/** El nombre en español de una región del modelo, para la lista de segmentos. */
export function nombreRegion(etiqueta: string): string {
  const corteza = /^ctx-(lh|rh)-(.+)$/.exec(etiqueta);
  if (corteza) {
    const lado = corteza[1] === 'lh' ? 'izq.' : 'der.';
    return `Corteza ${lado}: ${NOMBRES_REGION[corteza[2]] ?? corteza[2]}`;
  }
  const lateral = /^(Left|Right)-(.+)$/.exec(etiqueta);
  if (lateral) {
    const lado = lateral[1] === 'Left' ? 'izquierdo' : 'derecho';
    return `${NOMBRES_ESTRUCTURA[lateral[2]] ?? lateral[2]} ${lado}`;
  }
  return NOMBRES_SUELTOS[etiqueta] ?? etiqueta;
}

const linea = (nombre: string, p: Par, decimales = 2) =>
  `${nombre}: derecho ${texto(p.der, decimales)} mL, izquierdo ${texto(p.izq, decimales)} mL`;

/** El texto que copia el botón: cifras, sin interpretación. */
export function textoInforme(v: Volumetria): string {
  const lobulos = (Object.keys(v.lobulos) as Lobulo[])
    .map(
      l =>
        `${NOMBRE_LOBULO[l].toLowerCase()} ${texto(v.lobulos[l].der, 1)} / ${texto(v.lobulos[l].izq, 1)}`
    )
    .join('; ');
  return [
    'Volumetría cerebral automática (pre-evaluación por IA, no diagnóstica; sin valores normales por edad):',
    `${linea('Hipocampo', v.hipocampo)}.`,
    `${linea('Amígdala', v.amigdala)}.`,
    `${linea('Ventrículo lateral', v.ventriculoLateral, 1)}.`,
    `3.er ventrículo: ${texto(v.tercerVentriculo, 2)} mL.`,
    `Corteza por lóbulo (derecho / izquierdo, mL): ${lobulos}.`,
    `${linea('Sustancia blanca cerebral', v.sustanciaBlanca, 0)}.`,
    `Tejido cerebral segmentado: ${texto(v.tejido, 0)} mL.`,
  ].join('\n');
}
