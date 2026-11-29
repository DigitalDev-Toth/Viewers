/**
 * «Medir IA» en una mamografía: qué se pide y qué se entiende de la respuesta.
 * Todo lo de acá es puro (sin servicios de OHIF) para poder probarlo; el
 * comando está en `medirMama.ts` y el servidor en `toth/ia-mama.mjs`.
 *
 * Se mandan las 4 proyecciones del estudio (RCC, LCC, RMLO, LMLO; la primera
 * imagen de cada una, como en el entrenamiento) y, si el visor tiene abierta
 * una mamografía anterior del mismo paciente, también las de esa previa (la
 * más reciente). El servicio devuelve la densidad A–D, los hallazgos de cada
 * vista con su posición, y cuáles son nuevos respecto de la previa.
 */

export const VISTAS = ['RCC', 'LCC', 'RMLO', 'LMLO'] as const;
export type Vista = (typeof VISTAS)[number];

export type InstanciaMama = {
  StudyInstanceUID?: string;
  SeriesInstanceUID?: string;
  SOPInstanceUID?: string;
  Modality?: string;
  SeriesDescription?: string;
  SeriesNumber?: number | string;
  InstanceNumber?: number | string;
  ImageLaterality?: string;
  ViewPosition?: string;
  ViewCodeSequence?: Array<{ CodeValue?: string }> | { CodeValue?: string };
  Columns?: number | string;
  Rows?: number | string;
  PixelSpacing?: Array<number | string>;
  ImagerPixelSpacing?: Array<number | string>;
  url?: string;
  imageId?: string;
};

export type SerieMama = {
  SeriesInstanceUID?: string;
  SeriesDescription?: string;
  SeriesNumber?: number | string;
  Modality?: string;
  instances?: InstanciaMama[];
};

export type EstudioMama = {
  StudyInstanceUID: string;
  StudyDate?: string;
  PatientID?: string;
  ModalitiesInStudy?: string[] | string;
  series?: SerieMama[];
};

/**
 * La proyección por código, en las dos codificaciones que circulan: SNOMED CT
 * y los códigos SRT antiguos. Igual que toth-hps/src/mammoView.ts, que decide
 * dónde va cada serie en el protocolo de mamografía: aquí hace falta lo mismo
 * para saber qué imagen es cada vista.
 */
const VIEW_CODES: Record<string, 'CC' | 'MLO'> = {
  '399162004': 'CC',
  '399368009': 'MLO',
  'R-10242': 'CC',
  'R-10226': 'MLO',
};

/**
 * La proyección de una serie: lo que diga el DICOM (ImageLaterality,
 * ViewCodeSequence o ViewPosition) y si no, la descripción de la serie, en las
 * convenciones de los centros: «R CC» / «L MLO», «CC-D» / «MLO-I» y, en
 * algunos Agfa de csf, pegadas: «ccd», «mloi». En los Agfa ViewPosition dice
 * RL/LL (no sirve): manda la descripción.
 */
export function vistaDe(serie: SerieMama, instancia?: InstanciaMama): Vista | undefined {
  const inst = instancia ?? serie?.instances?.[0];
  const desc = String(serie?.SeriesDescription ?? inst?.SeriesDescription ?? '').toUpperCase();
  const tokens = desc.split(/[^A-Z]+/).filter(Boolean);
  const codigo = Array.isArray(inst?.ViewCodeSequence) ? inst?.ViewCodeSequence[0] : inst?.ViewCodeSequence;
  const posicion = String(inst?.ViewPosition ?? '').trim().toUpperCase();
  const pegada = tokens.map(t => /^(CC|MLO)(D|I|R|L)$/.exec(t)).find(Boolean);
  const vista =
    VIEW_CODES[codigo?.CodeValue ?? ''] ??
    (posicion === 'CC' || posicion === 'MLO' ? posicion : undefined) ??
    (tokens.includes('MLO') ? 'MLO' : tokens.includes('CC') ? 'CC' : undefined) ??
    (pegada?.[1] as 'CC' | 'MLO' | undefined);
  const lat = String(inst?.ImageLaterality ?? '').trim().toUpperCase();
  const lado =
    lat === 'R' || lat === 'L'
      ? lat
      : tokens.some(t => ['R', 'RIGHT', 'D', 'DER', 'DERECHA'].includes(t)) || ['D', 'R'].includes(pegada?.[2] ?? '')
        ? 'R'
        : tokens.some(t => ['L', 'LEFT', 'I', 'IZQ', 'IZQUIERDA'].includes(t)) || ['I', 'L'].includes(pegada?.[2] ?? '')
          ? 'L'
          : undefined;
  return vista && lado ? (`${lado}${vista}` as Vista) : undefined;
}

const numero = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : NaN;
};

const modalidades = (e: EstudioMama): string[] => {
  const m = e.ModalitiesInStudy;
  const deSeries = (e.series ?? []).map(s => s.Modality ?? s.instances?.[0]?.Modality ?? '');
  return [...(Array.isArray(m) ? m : String(m ?? '').split(/[\\,]/)), ...deSeries].map(x => String(x).trim().toUpperCase());
};

export type ImagenVista = {
  vista: Vista;
  seriesUID: string;
  objectUID: string;
  columnas: number;
  filas: number;
  mmPx?: number;
  instancia: InstanciaMama;
};

/**
 * La imagen de cada proyección del estudio: la primera (por número de serie y de instancia) de cada vista, como al
 * entrenar («la primera de cada vista»). Una vista sin imagen no aparece.
 */
export function imagenesMama(estudio?: EstudioMama): Partial<Record<Vista, ImagenVista>> {
  const out: Partial<Record<Vista, ImagenVista>> = {};
  const series = [...(estudio?.series ?? [])].sort(
    (a, b) => (numero(a.SeriesNumber) || 0) - (numero(b.SeriesNumber) || 0)
  );
  for (const serie of series) {
    const instancias = [...(serie.instances ?? [])].sort(
      (a, b) => (numero(a.InstanceNumber) || 0) - (numero(b.InstanceNumber) || 0)
    );
    for (const inst of instancias) {
      const vista = vistaDe(serie, inst);
      const columnas = numero(inst.Columns);
      const filas = numero(inst.Rows);
      if (!vista || out[vista] || !inst.SeriesInstanceUID || !inst.SOPInstanceUID || !(columnas > 0) || !(filas > 0)) {
        continue;
      }
      const esp = inst.PixelSpacing ?? inst.ImagerPixelSpacing;
      const mm = numero(Array.isArray(esp) ? esp[1] ?? esp[0] : esp);
      out[vista] = {
        vista,
        seriesUID: inst.SeriesInstanceUID,
        objectUID: inst.SOPInstanceUID,
        columnas,
        filas,
        mmPx: mm > 0 ? mm : undefined,
        instancia: inst,
      };
    }
  }
  return out;
}

/** Es una mamografía si es MG y trae al menos una de las 4 proyecciones. */
export function esMamografia(estudio?: EstudioMama): boolean {
  return Boolean(estudio) && modalidades(estudio).includes('MG') && Object.keys(imagenesMama(estudio)).length > 0;
}

/** Un dato del estudio, o si el estudio no lo trae (se armó desde las instancias), el de su primera instancia. */
const delEstudio = (e: EstudioMama | undefined, clave: 'PatientID' | 'StudyDate'): string | undefined => {
  const directo = e?.[clave];
  if (directo) {
    return String(directo);
  }
  const inst = (e?.series ?? []).flatMap(s => s.instances ?? []).find(i => (i as any)[clave]);
  return inst ? String((inst as any)[clave]) : undefined;
};
const pacienteDe = (e?: EstudioMama) => delEstudio(e, 'PatientID');
const fechaDe = (e?: EstudioMama) => delEstudio(e, 'StudyDate') ?? '';

/**
 * La previa: entre los estudios abiertos, otra mamografía del mismo paciente con fecha anterior; la más reciente. Sin
 * ID de paciente o sin fechas no se supone nada (como toth-hps/studyAttributes: isPriorOf).
 */
export function previaDe(actual: EstudioMama, abiertos: EstudioMama[]): EstudioMama | undefined {
  const paciente = pacienteDe(actual);
  const fecha = fechaDe(actual);
  if (!paciente || !/^\d{8}$/.test(fecha)) {
    return undefined;
  }
  return abiertos
    .filter(
      e =>
        e.StudyInstanceUID !== actual.StudyInstanceUID &&
        pacienteDe(e) === paciente &&
        /^\d{8}$/.test(fechaDe(e)) &&
        fechaDe(e) < fecha &&
        esMamografia(e)
    )
    .sort((a, b) => fechaDe(b).localeCompare(fechaDe(a)))[0];
}

/** La fecha del estudio como dd/mm/aaaa, o '' si no la trae. */
export function fechaEstudio(e?: EstudioMama): string {
  const f = fechaDe(e);
  return /^\d{8}$/.test(f) ? `${f.slice(6, 8)}/${f.slice(4, 6)}/${f.slice(0, 4)}` : '';
}

/** El centro y el estudio de una imagen, sacados de su URL de /wado (la que arma el manifiesto de dicom-index). */
export function origenDe(inst?: InstanciaMama): { base: string; client: string; studyUID: string } | null {
  const m = /^(?:dicomweb|wadouri):(.+)$/.exec(inst?.url ?? '');
  if (!m) {
    return null;
  }
  try {
    const url = new URL(m[1]);
    const client = url.searchParams.get('client');
    const studyUID = url.searchParams.get('studyUID');
    if (!url.pathname.endsWith('/wado') || !client || !studyUID) {
      return null;
    }
    return { base: url.origin + url.pathname.replace(/\/wado$/, ''), client, studyUID };
  } catch {
    return null;
  }
}

const parte = (i: ImagenVista) => `${i.vista}:${i.seriesUID}:${i.objectUID}:${Math.round(i.columnas)}`;

/**
 * La URL del pedido (/api/ia/mama, en el mismo origen que las imágenes), o null si las imágenes no vienen del archivo
 * de un centro. La previa sólo va si es del mismo centro.
 */
export function urlMama(
  actual: Partial<Record<Vista, ImagenVista>>,
  previa?: { estudio: EstudioMama; imagenes: Partial<Record<Vista, ImagenVista>> }
): string | null {
  const vistas = VISTAS.map(v => actual[v]).filter(Boolean) as ImagenVista[];
  const origen = vistas.map(i => origenDe(i.instancia)).find(Boolean);
  if (!vistas.length || !origen) {
    return null;
  }
  const q = new URLSearchParams({ client: origen.client, studyUID: origen.studyUID, vistas: vistas.map(parte).join(',') });
  const dePrevia = previa ? (VISTAS.map(v => previa.imagenes[v]).filter(Boolean) as ImagenVista[]) : [];
  const origenPrevia = dePrevia.map(i => origenDe(i.instancia)).find(Boolean);
  if (dePrevia.length && origenPrevia && origenPrevia.client === origen.client && origenPrevia.studyUID !== origen.studyUID) {
    q.set('previaUID', origenPrevia.studyUID);
    q.set('previa', dePrevia.map(parte).join(','));
  }
  return `${origen.base}/ia/mama?${q}`;
}

export type Hallazgo = {
  tipo: 'masa' | 'calc' | 'nuevo';
  x: number;
  y: number;
  puntaje: number;
  nivel: 'alto' | 'medio';
  nuevo: boolean | null;
};

export type VistaAnalizada = {
  puntaje: { masa: number | null; calc: number | null };
  nuevo: number | null;
  hallazgos: Hallazgo[];
};

export type Densidad = { letra: 'A' | 'B' | 'C' | 'D'; probabilidades: Record<'a' | 'b' | 'c' | 'd', number> };

export type AnalisisMama = {
  modelo: string;
  vistas: Partial<Record<Vista, VistaAnalizada>>;
  densidad: Densidad | null;
  densidadPrevia: Densidad | null;
  previa: boolean;
  previaOmitida: boolean;
  aviso: string;
  segundos: number | null;
};

const enRango = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;

function densidadDe(d: any): Densidad | null {
  if (!d || !['A', 'B', 'C', 'D'].includes(d.letra) || typeof d.probabilidades !== 'object') {
    return null;
  }
  const p = d.probabilidades;
  return ['a', 'b', 'c', 'd'].every(l => enRango(p[l])) ? { letra: d.letra, probabilidades: p } : null;
}

/**
 * La respuesta del servicio, sólo si tiene la forma de un análisis de mamografía. Mientras viaje por la ruta de la
 * pierna (cloudbuild.yaml), un nodo con el conector viejo la mandaría al servicio de pierna, que respondería otra cosa.
 */
export function analisisMama(cuerpo: any): AnalisisMama | null {
  if (!cuerpo?.ok || typeof cuerpo.vistas !== 'object' || cuerpo.vistas === null || Array.isArray(cuerpo.vistas)) {
    return null;
  }
  const vistas: Partial<Record<Vista, VistaAnalizada>> = {};
  for (const [vista, d] of Object.entries<any>(cuerpo.vistas)) {
    if (!(VISTAS as readonly string[]).includes(vista) || !Array.isArray(d?.hallazgos)) {
      return null;
    }
    const hallazgos = d.hallazgos.filter(
      (h: any) => ['masa', 'calc', 'nuevo'].includes(h?.tipo) && enRango(h.x) && enRango(h.y)
    );
    vistas[vista as Vista] = {
      puntaje: { masa: d.puntaje?.masa ?? null, calc: d.puntaje?.calc ?? null },
      nuevo: typeof d.nuevo === 'number' ? d.nuevo : null,
      hallazgos: hallazgos.map((h: any) => ({
        tipo: h.tipo,
        x: h.x,
        y: h.y,
        puntaje: Number(h.puntaje) || 0,
        nivel: h.nivel === 'alto' ? 'alto' : 'medio',
        nuevo: typeof h.nuevo === 'boolean' ? h.nuevo : null,
      })),
    };
  }
  return {
    modelo: String(cuerpo.modelo ?? ''),
    vistas,
    densidad: densidadDe(cuerpo.densidad),
    densidadPrevia: densidadDe(cuerpo.densidad_previa),
    previa: Boolean(cuerpo.previa),
    previaOmitida: Boolean(cuerpo.previaOmitida),
    aviso: typeof cuerpo.aviso === 'string' ? cuerpo.aviso : '',
    segundos: typeof cuerpo.segundos === 'number' ? cuerpo.segundos : null,
  };
}

export const DENSIDADES: Record<Densidad['letra'], string> = {
  A: 'mamas casi totalmente grasas',
  B: 'áreas dispersas de densidad fibroglandular',
  C: 'heterogéneamente densas',
  D: 'extremadamente densas',
};

export const NOMBRE_VISTA: Record<Vista, string> = {
  RCC: 'CC derecha',
  LCC: 'CC izquierda',
  RMLO: 'MLO derecha',
  LMLO: 'MLO izquierda',
};

/** Las etiquetas de la IA empiezan así: volver a apretar el botón borra las anteriores de esa imagen. */
export const PREFIJOS_MAMA = ['IA · masa', 'IA · calcificaciones', 'IA · nuevo'];

/** El texto de la flecha de un hallazgo. */
export function etiquetaHallazgo(h: Hallazgo): string {
  const base = h.tipo === 'masa' ? 'IA · masa' : h.tipo === 'calc' ? 'IA · calcificaciones' : 'IA · nuevo vs. previa';
  const nivel = h.nivel === 'alto' ? ' (alta)' : '';
  const nueva = h.nuevo && h.tipo !== 'nuevo' ? ' · nueva vs. previa' : '';
  return `${base}${nivel}${nueva}`;
}

/**
 * La flecha de un hallazgo en coordenadas de imagen de Cornerstone (la esquina del primer píxel es (0, 0)): la punta
 * en el hallazgo y la cola a ~12 mm, hacia arriba y hacia el centro de la imagen, dentro de ella.
 */
export function flechaHallazgo(h: Hallazgo, img: { columnas: number; filas: number; mmPx?: number }): number[][] {
  const punta = [h.x * img.columnas, h.y * img.filas];
  const largo = img.mmPx ? 12 / img.mmPx : 0.04 * img.columnas;
  const dx = (h.x < 0.5 ? 1 : -1) * largo * 0.7;
  const dy = -largo * 0.7;
  const cola = [
    Math.min(Math.max(punta[0] + dx, 0), img.columnas),
    Math.min(Math.max(punta[1] + dy, 0), img.filas),
  ];
  return [punta, cola];
}

/** Lo que dice el aviso al terminar. */
export function resumenMama(a: AnalisisMama): { tipo: 'success' | 'warning'; mensaje: string } {
  const n = Object.values(a.vistas).reduce((k, v) => k + (v?.hallazgos.length ?? 0), 0);
  const nuevos = Object.values(a.vistas).reduce((k, v) => k + (v?.hallazgos.filter(h => h.nuevo).length ?? 0), 0);
  const partes = [
    a.densidad ? `densidad ${a.densidad.letra}` : 'sin densidad',
    n ? `${n} ${n === 1 ? 'marca' : 'marcas'} para revisar` : 'sin marcas',
  ];
  if (a.previa) {
    partes.push(nuevos ? `${nuevos} nueva${nuevos === 1 ? '' : 's'} respecto de la previa` : 'nada nuevo respecto de la previa');
  }
  return { tipo: a.aviso || a.previaOmitida ? 'warning' : 'success', mensaje: `Mamografía: ${partes.join(', ')}.` };
}

/** El aviso cuando el pedido no salió. */
export function avisoErrorMama(status: number, cuerpo: any): string {
  const motivo = typeof cuerpo?.motivo === 'string' ? cuerpo.motivo : '';
  if (status === 422) {
    return motivo ? `No se pudo analizar: ${motivo}.` : 'No se pudo analizar esta mamografía.';
  }
  if (status === 403) {
    return 'Este enlace no autoriza el análisis (o la comparación con la previa).';
  }
  if (status === 503) {
    return 'El análisis de mamografía no está disponible en este visor.';
  }
  if (status === 504) {
    return 'El análisis tardó demasiado. Intenta de nuevo.';
  }
  return motivo ? `Falló el análisis: ${motivo}.` : `Falló el análisis (error ${status}).`;
}
