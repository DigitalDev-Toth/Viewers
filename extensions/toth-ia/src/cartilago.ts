/**
 * Anotación del cartílago de rodilla en la sagital DP con supresión grasa de
 * una resonancia: lo que no toca el visor. Qué serie sirve, cómo se llaman y
 * de qué color son los cuatro cartílagos, y la forma en que la máscara viaja
 * al servicio y vuelve de él.
 *
 * La máscara va corte por corte, cada uno con el identificador de su imagen
 * (así no depende del orden en que el visor tenga la serie), como tramos
 * `[inicio, largo, etiqueta, …]` sobre los píxeles del corte recorridos fila
 * por fila. El fondo no se escribe: el cartílago ocupa menos del 1 % del
 * corte, así que 22 cortes de 1.024 × 1.024 son unas decenas de kB.
 *
 * Aparte de anotarCartilago.ts para poder probarlo sin Cornerstone.
 */

export type Color = [number, number, number, number];

/** Los cuatro cartílagos, con el número que llevan en la máscara. */
export const SEGMENTOS: { indice: number; clave: string; nombre: string; color: Color }[] = [
  { indice: 1, clave: 'rotuliano', nombre: 'Cartílago rotuliano', color: [255, 214, 0, 255] },
  { indice: 2, clave: 'femoral', nombre: 'Cartílago femoral', color: [0, 200, 255, 255] },
  {
    indice: 3,
    clave: 'tibial_medial',
    nombre: 'Cartílago tibial medial',
    color: [0, 230, 118, 255],
  },
  {
    indice: 4,
    clave: 'tibial_lateral',
    nombre: 'Cartílago tibial lateral',
    color: [255, 64, 196, 255],
  },
];

export const ETIQUETA_MAXIMA = SEGMENTOS.length;
export const VERSION_MASCARA = 1;
/** Cortes que puede traer una sagital 2D de rodilla; fuera de esto es un localizador o una 3D. */
export const CORTES_MINIMOS = 10;
export const CORTES_MAXIMOS = 80;

const ANOTADOR_RE = /^[a-z0-9][a-z0-9-]{1,23}$/;

/** El código de anotador tal como se guarda, o '' si no tiene la forma esperada. */
export function anotadorValido(codigo: unknown): string {
  return typeof codigo === 'string' && ANOTADOR_RE.test(codigo) ? codigo : '';
}

export type SerieCartilago = {
  Modality?: string;
  SeriesDescription?: string;
  cortes: number;
  /** La normal del plano de corte, en coordenadas del paciente (x: derecha → izquierda). */
  normal?: number[] | null;
};

const suelta = (palabras: string) => new RegExp(`(^|[^a-z0-9])(${palabras})([^a-z0-9]|$)`);
const ES_DP = suelta('pd|dp|pdw|dpw');
const ES_FS = suelta('fs|fatsat|fat ?sat|spair|spir');

/** Si el nombre de la serie dice DP con supresión grasa («pd_tse_fs_sag», «pdw_fs sense», «sag dp fs»). */
export function esDpConSupresionGrasa(descripcion: string | undefined): boolean {
  const nombre = String(descripcion ?? '')
    .toLowerCase()
    .replace(/_/g, ' ');
  return ES_DP.test(nombre) && ES_FS.test(nombre);
}

/**
 * Por qué esta serie no sirve para anotar cartílago, o null si sirve. Se mira
 * el plano real y el nombre de la secuencia, nunca la parte del cuerpo de la
 * cabecera: hay equipos con el protocolo de rodilla rotulado como otra cosa.
 */
export function motivoNoCartilago(serie: SerieCartilago): string | null {
  if (String(serie.Modality ?? '').toUpperCase() !== 'MR') {
    return 'La serie del cuadro activo no es una resonancia.';
  }
  const pedir =
    'El cartílago se anota en la sagital DP con supresión grasa: abre esa serie en el cuadro activo.';
  if (!esDpConSupresionGrasa(serie.SeriesDescription)) {
    return pedir;
  }
  const normal = serie.normal;
  if (!normal || normal.length !== 3 || !normal.every(Number.isFinite)) {
    return 'La serie no trae su orientación: no se puede saber si es sagital.';
  }
  if (Math.abs(normal[0]) < 0.8) {
    return pedir;
  }
  if (serie.cortes < CORTES_MINIMOS || serie.cortes > CORTES_MAXIMOS) {
    return `La serie tiene ${serie.cortes} cortes: se espera la sagital 2D de rutina (entre ${CORTES_MINIMOS} y ${CORTES_MAXIMOS}).`;
  }
  return null;
}

/**
 * Los tramos de un corte: `[inicio, largo, etiqueta, …]`, con `inicio` contado
 * sobre los píxeles recorridos fila por fila. Un tramo puede seguir en la fila
 * siguiente. El fondo (0) no se escribe.
 */
export function codificarCorte(datos: ArrayLike<number>, pixeles: number): number[] {
  const tramos: number[] = [];
  let i = 0;
  while (i < pixeles) {
    const etiqueta = datos[i];
    if (!etiqueta) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < pixeles && datos[j] === etiqueta) {
      j++;
    }
    tramos.push(i, j - i, etiqueta);
    i = j;
  }
  return tramos;
}

/** Si `tramos` es una lista válida para un corte de `pixeles` píxeles: ordenados, sin pisarse y con etiquetas conocidas. */
export function tramosValidos(tramos: unknown, pixeles: number): tramos is number[] {
  if (!Array.isArray(tramos) || tramos.length % 3 !== 0) {
    return false;
  }
  let fin = 0;
  for (let k = 0; k < tramos.length; k += 3) {
    const inicio = tramos[k];
    const largo = tramos[k + 1];
    const etiqueta = tramos[k + 2];
    if (
      !Number.isInteger(inicio) ||
      !Number.isInteger(largo) ||
      !Number.isInteger(etiqueta) ||
      inicio < fin ||
      largo < 1 ||
      inicio + largo > pixeles ||
      etiqueta < 1 ||
      etiqueta > ETIQUETA_MAXIMA
    ) {
      return false;
    }
    fin = inicio + largo;
  }
  return true;
}

/**
 * Escribe los tramos en `destino` (que queda en cero donde no hay tramo).
 * Devuelve false, sin tocar `destino`, si los tramos no son válidos.
 */
export function decodificarCorte(
  tramos: unknown,
  destino: { length: number; fill: (v: number, a?: number, b?: number) => unknown }
): boolean {
  if (!tramosValidos(tramos, destino.length)) {
    return false;
  }
  destino.fill(0);
  for (let k = 0; k < tramos.length; k += 3) {
    destino.fill(tramos[k + 2], tramos[k], tramos[k] + tramos[k + 1]);
  }
  return true;
}

export type CorteMascara = { objectUID: string; rle: number[] };
export type Estado = 'borrador' | 'aprobada';

export type MascaraCartilago = {
  version: number;
  estado: Estado;
  anotador: string;
  filas: number;
  columnas: number;
  cortes: CorteMascara[];
  /** Segundos de edición activa acumulados (no el tiempo con la serie abierta). */
  segundos: number;
  /** De dónde partió el dibujo: `manual`, o `modelo:<versión>` cuando haya uno. */
  origen: string;
  /** Lo pone el servicio al guardar (fecha UTC). */
  guardado?: string;
};

export type Resumen = {
  /** Cortes con algún píxel de cada cartílago, por índice de segmento (la posición 0 no se usa). */
  cortes: number[];
  /** Píxeles de cada cartílago. */
  pixeles: number[];
  /** Cortes con algún cartílago. */
  cortesConEtiqueta: number;
};

/** Cuántos cortes y píxeles tiene cada cartílago: para mostrarlo y para no aprobar una máscara vacía. */
export function resumir(cortes: CorteMascara[]): Resumen {
  const r: Resumen = {
    cortes: new Array(ETIQUETA_MAXIMA + 1).fill(0),
    pixeles: new Array(ETIQUETA_MAXIMA + 1).fill(0),
    cortesConEtiqueta: 0,
  };
  for (const corte of cortes) {
    const vistos = new Set<number>();
    for (let k = 0; k < corte.rle.length; k += 3) {
      r.pixeles[corte.rle[k + 2]] += corte.rle[k + 1];
      vistos.add(corte.rle[k + 2]);
    }
    vistos.forEach(etiqueta => r.cortes[etiqueta]++);
    if (vistos.size) {
      r.cortesConEtiqueta++;
    }
  }
  return r;
}

/**
 * Una firma corta de la máscara (FNV-1a sobre sus cortes y tramos): dos
 * máscaras iguales dan la misma. Sirve para no volver a guardar lo que ya está
 * guardado, por ejemplo al abrir una máscara aprobada o al deshacer un trazo.
 */
export function firmar(cortes: CorteMascara[]): string {
  let h = 0x811c9dc5;
  const mezclar = (n: number) => {
    h ^= n & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };
  let tramos = 0;
  cortes.forEach((corte, k) => {
    if (!corte.rle.length) {
      return;
    }
    mezclar(k);
    for (let i = 0; i < corte.objectUID.length; i++) {
      mezclar(corte.objectUID.charCodeAt(i));
    }
    for (const n of corte.rle) {
      mezclar(n);
    }
    tramos += corte.rle.length / 3;
  });
  return `${tramos}-${(h >>> 0).toString(16)}`;
}

/**
 * Lo que devolvió el servicio al pedir la máscara guardada de una serie,
 * revisado contra la serie abierta: mismo tamaño, cortes que existen en ella y
 * tramos válidos. Devuelve null si algo no calza (mejor partir en blanco que
 * pintar una máscara corrida).
 */
export function leerMascara(
  cuerpo: unknown,
  serie: { filas: number; columnas: number; objectUIDs: string[] }
): MascaraCartilago | null {
  const m = cuerpo as Partial<MascaraCartilago> | null;
  if (
    !m ||
    typeof m !== 'object' ||
    m.version !== VERSION_MASCARA ||
    m.filas !== serie.filas ||
    m.columnas !== serie.columnas ||
    !Array.isArray(m.cortes) ||
    (m.estado !== 'borrador' && m.estado !== 'aprobada')
  ) {
    return null;
  }
  const conocidos = new Set(serie.objectUIDs);
  const vistos = new Set<string>();
  const pixeles = serie.filas * serie.columnas;
  for (const corte of m.cortes) {
    if (
      !corte ||
      typeof corte.objectUID !== 'string' ||
      !conocidos.has(corte.objectUID) ||
      vistos.has(corte.objectUID) ||
      !tramosValidos(corte.rle, pixeles)
    ) {
      return null;
    }
    vistos.add(corte.objectUID);
  }
  return {
    version: VERSION_MASCARA,
    estado: m.estado,
    anotador: anotadorValido(m.anotador),
    filas: serie.filas,
    columnas: serie.columnas,
    cortes: m.cortes.map(c => ({ objectUID: c.objectUID, rle: c.rle })),
    segundos: Number.isFinite(m.segundos) && (m.segundos as number) > 0 ? Number(m.segundos) : 0,
    origen: typeof m.origen === 'string' ? m.origen.slice(0, 64) : 'manual',
    guardado: typeof m.guardado === 'string' ? m.guardado.slice(0, 40) : undefined,
  };
}

/**
 * El tiempo de edición activa: cada cambio suma lo que pasó desde el anterior,
 * pero nunca más que `pausaMaxima` (si el radiólogo se fue a tomar un café, ese
 * rato no cuenta).
 */
export function sumarEdicion(
  segundos: number,
  ultimoCambio: number | null,
  ahora: number,
  pausaMaxima = 30
): number {
  if (ultimoCambio === null) {
    return segundos;
  }
  const paso = (ahora - ultimoCambio) / 1000;
  return segundos + Math.min(Math.max(paso, 0), pausaMaxima);
}

/** «12 min 05 s», para el cuadro. */
export function textoDuracion(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}
