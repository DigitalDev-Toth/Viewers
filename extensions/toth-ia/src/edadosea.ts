/**
 * «Medir IA» en una radiografía de carpo y mano de un niño (edad ósea): lo que
 * se decide sin tocar el visor. Qué imagen es una placa de edad ósea, cómo se
 * escribe una edad en años y meses, qué se hace con la respuesta del servicio,
 * el texto del informe y la corrección del radiólogo. Vive aparte para poder
 * probarlo sin Cornerstone ni React.
 *
 * El resultado es un pre-informe, una pre-evaluación no diagnóstica por IA
 * (`AVISO_PREINFORME`): el radiólogo mira la placa y decide. Por eso termina en
 * un cuadro con un campo para dejar su valor, y no en una medición sobre la
 * imagen; lo que deja escrito sirve después para reentrenar el modelo. El lado
 * del servidor está en
 * `toth/ia-edadosea.mjs`: de ahí salen el sexo y la edad cronológica, que el
 * navegador no manda.
 */

import type { Punto } from './medicion';
import { esTelerradiografia } from './pierna';

/**
 * Lo que el cuadro dice arriba de todo y el título con que se abre: lo que
 * entrega la IA es un pre-informe, no un diagnóstico. Va en un solo lugar para
 * que el cuadro, su título y el aviso digan lo mismo.
 */
export const AVISO_PREINFORME = {
  titulo: 'Pre-informe',
  caracter: 'Pre-evaluación no diagnóstica por IA',
  detalle:
    'La edad ósea la determina el radiólogo: revisa la placa y corrige el valor antes de informar. Lo que dejes en el campo sirve para reentrenar la IA.',
} as const;

export type InstanciaEdadOsea = {
  Modality?: string;
  BodyPartExamined?: string;
  StudyDescription?: string;
  SeriesDescription?: string;
  Rows?: number;
  Columns?: number;
};

/** Una de las láminas del atlas que el modelo ve más probables, por su edad, y con qué probabilidad (0 a 1). */
export type LaminaProbable = { laminaMeses: number; lamina: string; probabilidad: number };

/** Lo que el cuadro necesita, ya validado. Las edades, en meses. */
export type ResultadoEdadOsea = {
  modelo: string;
  licencia: string;
  edadOseaMeses: number; // el valor fino del modelo, no la edad de una lámina
  lamina: string; // la lámina del atlas más cercana, por su edad («8 años 10 meses»); '' si no vino
  incertidumbreMeses: number | null;
  probables: LaminaProbable[]; // hasta tres, de mayor a menor probabilidad
  probablesAproximadas: boolean; // no salen de la distribución del modelo, sino de su error de validación
  advertencia: string; // el texto fijo del servicio; '' si no vino
  edadCronologicaMeses: number | null;
  edadCronologica: string; // «9 años 6 meses»; '' si el estudio no trae las fechas
  diferenciaMeses: number | null; // ósea − cronológica, la del servicio (con su valor, no con el corregido)
  dosDeMeses: number | null; // dos desviaciones estándar para esa edad y sexo; puede faltar
  diferenciaDe: number | null; // la misma diferencia, en desviaciones estándar
  sexo: 'F' | 'M' | null;
  region: [number, number, number, number] | null; // [x0, y0, x1, y1] en píxeles del DICOM
  avisos: string[];
};

export const EDAD_MAX_MESES = 240; // como toth/ia-edadosea.mjs
export const MAX_PROBABLES = 3;
const CRONOLOGICA_MAX_MESES = 1800;

/** En minúsculas y sin tildes ni eñe: «Muñeca» → «muneca», «EDAD ÓSEA» → «edad osea». */
const llano = (valor: unknown): string =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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

/** Si un texto es una edad escrita así («9 años 6 meses», «1 año», «10 meses») y nada más. */
export function esTextoEdad(texto: unknown): texto is string {
  return (
    typeof texto === 'string' &&
    /^(\d{1,3} años?( \d{1,2} mes(es)?)?|\d{1,2} mes(es)?)$/.test(texto)
  );
}

/** «20 meses», «1 mes». */
const textoMeses = (n: number): string => `${n} ${n === 1 ? 'mes' : 'meses'}`;

/** «+4 meses», «−1 mes», «0 meses»: una diferencia en meses enteros, con su signo. */
export function textoDiferencia(meses: number): string {
  const n = Math.round(meses);
  const valor = textoMeses(Math.abs(n));
  if (n === 0) {
    return valor;
  }
  return `${n > 0 ? '+' : '−'}${valor}`;
}

/**
 * La diferencia entre la edad ósea y la cronológica en desviaciones estándar,
 * con un decimal: (ósea − cronológica) / (2 DE / 2). null si no hay 2 DE para
 * esa edad.
 */
export function diferenciaEnDe(
  edadOseaMeses: number,
  edadCronologicaMeses: number,
  dosDeMeses: number | null
): number | null {
  if (typeof dosDeMeses !== 'number' || !(dosDeMeses > 0)) {
    return null;
  }
  const de = (edadOseaMeses - edadCronologicaMeses) / (dosDeMeses / 2);
  return Number.isFinite(de) ? Math.round(de * 10) / 10 + 0 : null; // + 0: sin «−0»
}

/** «−0,4 DE», «+1,2 DE», «0,0 DE». */
export function textoDe(de: number): string {
  const n = Math.round(de * 10) / 10;
  const valor = `${Math.abs(n).toFixed(1).replace('.', ',')} DE`;
  if (n === 0) {
    return valor;
  }
  return `${n > 0 ? '+' : '−'}${valor}`;
}

/**
 * La diferencia con la edad cronológica (ósea − cronológica) que el cuadro
 * muestra: en meses y, si el servicio dio las 2 DE para la edad, también en
 * desviaciones estándar. null si no hay edad cronológica.
 *
 * `corregidaMeses` es la edad que el radiólogo dejó en el campo, o null si no
 * cambió la del modelo: sin corrección valen las cifras del servicio; con
 * corrección se recalculan acá con su valor.
 */
export function diferenciaConCronologica(
  r: ResultadoEdadOsea,
  corregidaMeses: number | null
): { meses: number; de: number | null } | null {
  const cronologica = r.edadCronologicaMeses;
  if (cronologica === null) {
    return null;
  }
  if (corregidaMeses !== null) {
    return {
      meses: corregidaMeses - cronologica,
      de: diferenciaEnDe(corregidaMeses, cronologica, r.dosDeMeses),
    };
  }
  return {
    meses: r.diferenciaMeses ?? r.edadOseaMeses - cronologica,
    de:
      r.dosDeMeses === null
        ? null
        : (r.diferenciaDe ?? diferenciaEnDe(r.edadOseaMeses, cronologica, r.dosDeMeses)),
  };
}

/** «46 %»: una probabilidad de 0 a 1, en porcentaje entero. */
export function textoPorcentaje(probabilidad: number): string {
  return `${Math.round(probabilidad * 100)} %`;
}

/**
 * El texto que «Copiar informe» deja en el portapapeles, con el formato que
 * pidió el radiólogo: de una a tres líneas, sin conclusión ni calificativos.
 *
 *   Edad ósea (Greulich y Pyle): 9 años 2 meses.
 *   Edad cronológica: 9 años 6 meses.
 *   2 desviaciones estándar para la edad: 20 meses.
 *
 * `edadOseaMeses` es el valor que quedó en el campo del cuadro (el del modelo
 * o el corregido). La segunda línea va sólo si hay edad cronológica; la
 * tercera, sólo si el servicio dio las 2 DE para esa edad (al entero). Se arma
 * acá y no se usa el del servicio para que siga a la corrección.
 */
export function textoInforme(
  edadOseaMeses: number,
  {
    edadCronologica,
    dosDeMeses,
  }: { edadCronologica?: string | null; dosDeMeses?: number | null } = {}
): string {
  const lineas = [`Edad ósea (Greulich y Pyle): ${textoEdad(edadOseaMeses)}.`];
  if (edadCronologica) {
    lineas.push(`Edad cronológica: ${edadCronologica}.`);
  }
  if (typeof dosDeMeses === 'number' && Number.isFinite(dosDeMeses) && dosDeMeses > 0) {
    lineas.push(`2 desviaciones estándar para la edad: ${textoMeses(Math.round(dosDeMeses))}.`);
  }
  return lineas.join('\n');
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
 * Las láminas más probables de la respuesta: las que tienen su edad en meses
 * enteros y una probabilidad entre 0 y 1, de mayor a menor y no más de tres.
 * El nombre de cada una es el texto del servicio o, si falta, su edad escrita.
 */
function probablesDe(valor: unknown): LaminaProbable[] {
  if (!Array.isArray(valor)) {
    return [];
  }
  const probables: LaminaProbable[] = [];
  for (const p of valor) {
    const laminaMeses = numero(p?.lamina_meses, 0, EDAD_MAX_MESES);
    const probabilidad = numero(p?.probabilidad, 0, 1);
    if (laminaMeses === null || !Number.isInteger(laminaMeses) || probabilidad === null) {
      continue;
    }
    probables.push({
      laminaMeses,
      lamina:
        typeof p.lamina === 'string' && p.lamina.trim()
          ? p.lamina.trim().slice(0, 60)
          : textoEdad(laminaMeses),
      probabilidad,
    });
  }
  return probables.sort((a, b) => b.probabilidad - a.probabilidad).slice(0, MAX_PROBABLES);
}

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
  const edadCronologicaMeses = numero(cuerpo.edad_cronologica_meses, 0, CRONOLOGICA_MAX_MESES);
  // El texto del servicio, si es una edad y nada más (va al informe); si no, se escribe desde los meses.
  const edadCronologica = esTextoEdad(cuerpo.edad_cronologica)
    ? cuerpo.edad_cronologica
    : edadCronologicaMeses !== null
      ? textoEdad(edadCronologicaMeses)
      : '';
  return {
    modelo: typeof cuerpo.modelo === 'string' ? cuerpo.modelo : '',
    licencia: typeof cuerpo.licencia === 'string' ? cuerpo.licencia : '',
    edadOseaMeses,
    lamina,
    incertidumbreMeses: numero(cuerpo.incertidumbre_meses, 0, EDAD_MAX_MESES),
    probables: probablesDe(cuerpo.probables),
    probablesAproximadas: llano(cuerpo.probables_origen).trim().startsWith('aproximada'),
    advertencia:
      typeof cuerpo.advertencia === 'string' ? cuerpo.advertencia.trim().slice(0, 300) : '',
    edadCronologicaMeses,
    edadCronologica,
    diferenciaMeses: numero(cuerpo.diferencia_meses, -CRONOLOGICA_MAX_MESES, CRONOLOGICA_MAX_MESES),
    dosDeMeses: numero(cuerpo.dos_de_meses, 0.01, EDAD_MAX_MESES),
    diferenciaDe: numero(cuerpo.diferencia_de, -1000, 1000),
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
  const base = `${AVISO_PREINFORME.titulo} de edad ósea: ${textoEdad(r.edadOseaMeses)}. ${AVISO_PREINFORME.caracter}: mira la placa y deja tu valor en el cuadro.`;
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
    // El servicio sólo rechaza si el estudio no trae el sexo: sin él no hay atlas con qué comparar.
    return `No se puede estimar la edad ósea: ${motivo ?? 'el estudio no trae el sexo del paciente'}.`;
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
