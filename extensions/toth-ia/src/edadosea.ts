/**
 * «Medir IA» en una radiografía de carpo y mano de un niño (edad ósea): lo que
 * se decide sin tocar el visor. Qué imagen es una placa de edad ósea, cómo se
 * escribe una edad en años y meses, qué se hace con la respuesta del servicio,
 * el texto del informe y la corrección del radiólogo. Vive aparte para poder
 * probarlo sin Cornerstone ni React.
 *
 * PROTOTIPO. El resultado es una ayuda para el radiólogo, que mira la placa y
 * decide: por eso termina en un cuadro con un campo para dejar su valor, y no
 * en una medición sobre la imagen. El lado del servidor está en
 * `toth/ia-edadosea.mjs`: de ahí salen el sexo y la edad cronológica, que el
 * navegador no manda.
 */

import type { Punto } from './medicion';
import { esTelerradiografia } from './pierna';

export type InstanciaEdadOsea = {
  Modality?: string;
  BodyPartExamined?: string;
  StudyDescription?: string;
  SeriesDescription?: string;
  Rows?: number;
  Columns?: number;
};

/** Lo que el cuadro necesita, ya validado. Las edades, en meses. */
export type ResultadoEdadOsea = {
  modelo: string;
  licencia: string;
  edadOseaMeses: number;
  lamina: string; // la lámina del atlas más cercana, por su edad («8 años 10 meses»); '' si no vino
  incertidumbreMeses: number | null;
  edadCronologicaMeses: number | null;
  sexo: 'F' | 'M' | null;
  region: [number, number, number, number] | null; // [x0, y0, x1, y1] en píxeles del DICOM
  avisos: string[];
};

export const EDAD_MAX_MESES = 240; // como toth/ia-edadosea.mjs

/** En minúsculas y sin tildes ni eñe: «Muñeca» → «muneca», «EDAD ÓSEA» → «edad osea». */
const llano = (valor: unknown): string =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const MANO_RE = /mano|hand|carpo|muneca|wrist/;
const DESCRIPCION_RE = /edad[\s_-]*osea|carpo/;

/**
 * ¿Esta imagen es una placa de edad ósea (carpo y mano)? Una CR o DX que no es
 * una placa alta (esas son pierna o columna: `esTelerradiografia`) y que lo
 * dice en alguna parte: la parte del cuerpo (mano, hand, carpo, muñeca, wrist)
 * o la descripción del estudio o de la serie («edad ósea», «carpo»).
 *
 * En los estudios reales la descripción viene vacía o «NA» casi siempre y la
 * parte del cuerpo no es fiable: si nada lo dice, esto responde que no y el
 * botón sigue yendo a donde iba (caderas). Tampoco distingue la mano de un
 * adulto: eso lo resuelve el servicio, que conoce la edad.
 */
export function esEdadOsea(instancia: InstanciaEdadOsea | undefined): boolean {
  if (!instancia) {
    return false;
  }
  const modalidad = String(instancia.Modality ?? '')
    .trim()
    .toUpperCase();
  if (modalidad !== 'CR' && modalidad !== 'DX') {
    return false;
  }
  if (esTelerradiografia(instancia)) {
    return false;
  }
  return (
    MANO_RE.test(llano(instancia.BodyPartExamined)) ||
    DESCRIPCION_RE.test(llano(instancia.StudyDescription)) ||
    DESCRIPCION_RE.test(llano(instancia.SeriesDescription))
  );
}

/** Una edad en meses, partida en años y meses enteros. */
export function aniosYMeses(meses: number): { anios: number; meses: number } {
  const total = Math.max(0, Math.round(meses));
  return { anios: Math.floor(total / 12), meses: total % 12 };
}

/** «9 años 2 meses», «1 año 1 mes», «9 años», «10 meses»: como lo escribe el servicio. */
export function textoEdad(meses: number): string {
  const { anios, meses: resto } = aniosYMeses(meses);
  const enMeses = `${resto} ${resto === 1 ? 'mes' : 'meses'}`;
  if (!anios) {
    return enMeses;
  }
  const enAnios = `${anios} ${anios === 1 ? 'año' : 'años'}`;
  return resto ? `${enAnios} ${enMeses}` : enAnios;
}

/**
 * La diferencia entre la edad ósea y la cronológica, en meses enteros y con
 * signo: positiva si la ósea va adelantada. Se calcula con los valores que el
 * cuadro muestra, así sigue a la corrección del radiólogo.
 */
export function diferenciaMeses(edadOseaMeses: number, edadCronologicaMeses: number): number {
  return Math.round(edadOseaMeses) - Math.round(edadCronologicaMeses);
}

/** «+4 meses», «−1 mes», «0 meses». */
export function textoDiferencia(meses: number): string {
  const n = Math.round(meses);
  const valor = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'mes' : 'meses'}`;
  if (n === 0) {
    return valor;
  }
  return `${n > 0 ? '+' : '−'}${valor}`;
}

/**
 * El texto que «Copiar informe» deja en el portapapeles.
 *
 * PROVISIONAL: la redacción está por confirmar con el radiólogo que pidió la
 * herramienta. `edadOseaMeses` es el valor que quedó en el campo del cuadro
 * (el de la IA o el corregido). Sin edad cronológica, sólo la segunda frase.
 */
export function textoInforme(edadOseaMeses: number, edadCronologicaMeses?: number | null): string {
  const osea = `La edad ósea según los estándares del atlas de Greulich y Pyle es de ${textoEdad(edadOseaMeses)}.`;
  if (typeof edadCronologicaMeses !== 'number' || !Number.isFinite(edadCronologicaMeses)) {
    return osea;
  }
  return `La edad cronológica es de ${textoEdad(edadCronologicaMeses)}. ${osea}`;
}

/**
 * La edad que el radiólogo dejó en el campo (años y meses, como texto), en
 * meses; null si no es una edad válida: hasta dos cifras cada uno, meses de 0 a
 * 11 y no más de `EDAD_MAX_MESES` en total. Un casillero vacío vale 0, pero no
 * los dos.
 */
export function mesesCorreccion(anios: string | number, meses: string | number): number | null {
  const a = String(anios ?? '').trim();
  const m = String(meses ?? '').trim();
  if ((!a && !m) || !/^\d{0,2}$/.test(a) || !/^\d{0,2}$/.test(m)) {
    return null;
  }
  if (Number(m) > 11) {
    return null;
  }
  const total = Number(a) * 12 + Number(m);
  return total <= EDAD_MAX_MESES ? total : null;
}

/** El cuerpo de la corrección: lo que dijo la IA y lo que dejó el radiólogo. El centro y los UID van en la URL. */
export function cuerpoCorreccion(resultado: ResultadoEdadOsea, edadMeses: number) {
  return {
    modelo: resultado.modelo,
    edad_ia_meses: resultado.edadOseaMeses,
    edad_meses: edadMeses,
  };
}

const numero = (valor: unknown, min: number, max: number): number | null =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= min && valor <= max
    ? valor
    : null;

/**
 * La respuesta del servidor del visor, con la forma comprobada, o null si no
 * es una estimación de edad ósea.
 */
export function resultadoEdadOsea(cuerpo: any): ResultadoEdadOsea | null {
  if (cuerpo?.ok !== true) {
    return null;
  }
  const edadOseaMeses = numero(cuerpo.edad_osea_meses, 0, EDAD_MAX_MESES);
  if (edadOseaMeses === null) {
    return null;
  }
  const laminaMeses = numero(cuerpo.lamina_meses, 0, EDAD_MAX_MESES);
  const lamina =
    typeof cuerpo.lamina === 'string' && cuerpo.lamina.trim()
      ? cuerpo.lamina.trim().slice(0, 60)
      : laminaMeses !== null
        ? textoEdad(laminaMeses)
        : '';
  const r = cuerpo.region;
  const region =
    Array.isArray(r) && r.length === 4 && r.every(v => typeof v === 'number' && Number.isFinite(v))
      ? (r as [number, number, number, number])
      : null;
  return {
    modelo: typeof cuerpo.modelo === 'string' ? cuerpo.modelo : '',
    licencia: typeof cuerpo.licencia === 'string' ? cuerpo.licencia : '',
    edadOseaMeses,
    lamina,
    incertidumbreMeses: numero(cuerpo.incertidumbre_meses, 0, EDAD_MAX_MESES),
    edadCronologicaMeses: numero(cuerpo.edad_cronologica_meses, 0, 1800),
    sexo: cuerpo.sexo === 'F' || cuerpo.sexo === 'M' ? cuerpo.sexo : null,
    region,
    avisos: Array.isArray(cuerpo.avisos)
      ? cuerpo.avisos.filter(a => typeof a === 'string' && a.trim())
      : [],
  };
}

/**
 * Las cuatro esquinas de la región que analizó el modelo, en píxeles del
 * DICOM y en orden de contorno, o null si la región no cabe en la imagen (con
 * un píxel de holgura) o no tiene área.
 */
export function esquinasRegion(
  region: ResultadoEdadOsea['region'],
  filas: number,
  columnas: number
): Punto[] | null {
  if (!region || !(filas > 0 && columnas > 0)) {
    return null;
  }
  const [x0, y0, x1, y1] = region;
  if (!(x1 > x0 && y1 > y0) || x0 < -1 || y0 < -1 || x1 > columnas + 1 || y1 > filas + 1) {
    return null;
  }
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** El aviso que acompaña al cuadro. */
export function avisoEdadOsea(r: ResultadoEdadOsea): {
  tipo: 'success' | 'warning';
  mensaje: string;
} {
  const base = `Edad ósea estimada: ${textoEdad(r.edadOseaMeses)}. Es una ayuda: mira la placa y deja tu valor en el cuadro.`;
  if (!r.avisos.length) {
    return { tipo: 'success', mensaje: base };
  }
  return { tipo: 'warning', mensaje: `${base} Ojo: hay avisos en el cuadro.` };
}

/** El aviso cuando no hay estimación que mostrar. */
export function avisoErrorEdadOsea(
  status: number,
  cuerpo: { motivo?: string; error?: string } | null
): string {
  const motivo = cuerpo?.motivo ?? cuerpo?.error;
  if (status === 422) {
    return `La IA no puede estimar la edad ósea en esta imagen${motivo ? ` (${motivo})` : ''}.`;
  }
  if (status === 401 || status === 403) {
    return 'El enlace no autoriza medir esta imagen.';
  }
  if (status === 503) {
    return 'La edad ósea con IA no está disponible en este visor.';
  }
  return motivo
    ? `No se pudo estimar la edad ósea: ${motivo}.`
    : `No se pudo estimar la edad ósea (error ${status}).`;
}
