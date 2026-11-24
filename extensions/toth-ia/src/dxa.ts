/**
 * «Medir IA» en un estudio de densitometría ósea (DXA): lo que se decide sin
 * tocar el visor. Qué estudio es una densitometría, qué partes de él hay que
 * leer, la URL del pedido al servidor del visor y qué se hace con la
 * respuesta. Vive aparte para poder probarlo sin Cornerstone ni React.
 *
 * Aquí no se mide nada sobre la imagen: el resultado es el borrador del
 * informe, que arma un servicio con reglas fijas a partir de lo que mandó el
 * densitómetro (iaTunning/scripts/servicio_dxa.py). El radiólogo revisa las
 * imágenes, lo corrige y lo firma.
 */

export type InstanciaDxa = {
  StudyInstanceUID?: string;
  SeriesInstanceUID?: string;
  SOPInstanceUID?: string;
  SOPClassUID?: string;
  Modality?: string;
  StudyDescription?: string;
  SeriesDescription?: string;
  PatientSex?: string;
  InstanceNumber?: number | string;
  url?: string;
};

export type ParteDxa = { tipo: 'jpeg' | 'dicom'; seriesUID: string; objectUID: string };

export type EscenarioDxa = {
  criterio: 'T' | 'Z';
  supuesto: 'posmenopausia' | 'premenopausia' | null;
  clasificacion: string;
};

/**
 * Categorías de las alertas que pidió Emilio (2026-11-23): datos inferidos provisionalmente, faltantes,
 * contradictorios y hallazgos que requieren validación médica; «nota» es lo demás. `impide`: mientras no se
 * revise, el preinforme no se puede dar por definitivo (el cuadro no deja copiarlo).
 */
export type CategoriaAlerta = 'contradictorio' | 'faltante' | 'inferido' | 'validacion' | 'nota';
export type AlertaDxa = {
  codigo: string | null;
  categoria: CategoriaAlerta;
  impide: boolean;
  texto: string;
};
export type EstadoDato = 'confirmado' | 'inferido' | 'faltante' | 'contradictorio';
/** Lo que el preinforme da por sabido (sexo, edad, estado menopáusico, equipo…) y con qué certeza. */
export type DatoDxa = { campo: string; valor: string; estado: EstadoDato };

/** Lo que el cuadro del borrador necesita, ya validado. */
export type BorradorDxa = {
  estado: 'borrador' | 'revision';
  informe: string;
  informeHtml: string;
  notas: string[];
  motivos: string[];
  alertas: AlertaDxa[];
  datos: DatoDxa[];
  alternativas: Array<{ criterio: string; region: string; valor: string }>;
  dosEscenarios: boolean;
  versionReglas: string;
};

const CATEGORIAS = new Set<CategoriaAlerta>([
  'contradictorio',
  'faltante',
  'inferido',
  'validacion',
  'nota',
]);
const ESTADOS = new Set<EstadoDato>(['confirmado', 'inferido', 'faltante', 'contradictorio']);

/** Las alertas de la respuesta; un servicio anterior solo manda `notas`, que pasan como notas sin categoría. */
function alertasDe(cuerpo: any, notas: string[]): AlertaDxa[] {
  if (!Array.isArray(cuerpo.alertas)) {
    return notas.map(texto => ({ codigo: null, categoria: 'nota', impide: false, texto }));
  }
  return cuerpo.alertas
    .filter(a => a && typeof a.texto === 'string' && a.texto.trim() && CATEGORIAS.has(a.categoria))
    .map(a => ({
      codigo: typeof a.codigo === 'string' ? a.codigo : null,
      categoria: a.categoria,
      impide: a.impide === true,
      texto: a.texto,
    }));
}

function datosDe(cuerpo: any): DatoDxa[] {
  return (Array.isArray(cuerpo.datos) ? cuerpo.datos : [])
    .filter(
      d => d && typeof d.campo === 'string' && typeof d.valor === 'string' && ESTADOS.has(d.estado)
    )
    .map(d => ({ campo: d.campo, valor: d.valor, estado: d.estado }));
}

export const MAX_PARTES = 8; // como toth/ia-dxa.mjs
const CAPTURA_SECUNDARIA = '1.2.840.10008.5.1.4.1.1.7';
// SR de texto básico, mejorado y completo. Un GE Lunar manda «Enhanced SR».
const INFORMES_ESTRUCTURADOS = new Set([
  '1.2.840.10008.5.1.4.1.1.88.11',
  '1.2.840.10008.5.1.4.1.1.88.22',
  '1.2.840.10008.5.1.4.1.1.88.33',
]);
const UID_RE = /^[0-9.]{1,64}$/;
// Cómo se reconoce el estudio: csf lo rotula «BMD»; el GE Lunar de Radymed, «DXA Examen», aunque en algunos
// estudios el índice del centro trae «NA» (visto el 2026-11-23). Por eso se miran también las series, que ese equipo
// llama «Informes DXA» (los PDF) e «Imágenes DXA» (las imágenes del barrido). Las siglas, sólo como palabra entera:
// «dxa» dentro de otra palabra no cuenta.
const DESCRIPCION_RE = /(^|[^a-z])(bmd|dxa|dexa)([^a-z]|$)|densitometr/i;

/**
 * ¿Esta instancia es de un estudio de densitometría? Por la modalidad, o por cómo el equipo rotula el estudio o la
 * serie. Basta que una instancia del estudio lo diga (ver `index.tsx`).
 */
export function esDensitometria(instancia: InstanciaDxa | undefined): boolean {
  if (!instancia) {
    return false;
  }
  return (
    instancia.Modality === 'BMD' ||
    DESCRIPCION_RE.test(instancia.StudyDescription ?? '') ||
    DESCRIPCION_RE.test(instancia.SeriesDescription ?? '')
  );
}

/**
 * Qué hay que leer del estudio. Si el densitómetro mandó informes
 * estructurados (SR), esos, tal cual: traen los valores sin pasar por una
 * imagen. Si no, las páginas de resultados guardadas como captura
 * secundaria, que se leen con OCR. Los PDF no se mandan: son para mirar.
 */
export function partesDxa(instancias: InstanciaDxa[]): ParteDxa[] {
  const conUid = instancias.filter(
    i => UID_RE.test(i.SeriesInstanceUID ?? '') && UID_RE.test(i.SOPInstanceUID ?? '')
  );
  const informes = conUid.filter(i => INFORMES_ESTRUCTURADOS.has(i.SOPClassUID ?? ''));
  const elegidas = informes.length
    ? informes
    : conUid.filter(i => i.SOPClassUID === CAPTURA_SECUNDARIA);
  const tipo = informes.length ? 'dicom' : 'jpeg';
  const vistas = new Set<string>();
  const partes: ParteDxa[] = [];
  for (const i of elegidas) {
    if (vistas.has(i.SOPInstanceUID) || partes.length >= MAX_PARTES) {
      continue;
    }
    vistas.add(i.SOPInstanceUID);
    partes.push({ tipo, seriesUID: i.SeriesInstanceUID, objectUID: i.SOPInstanceUID });
  }
  return partes;
}

/**
 * La URL de /ia/dxa para este estudio, o null si no viene del WADO del
 * centro. Vive al lado de /wado, como las demás mediciones (ver
 * `urlMedicion`): el servidor del visor la autoriza con la misma compuerta
 * que las imágenes. Las partes van en un solo parámetro porque esa compuerta
 * rechaza las claves repetidas.
 */
export function urlDxa(instancias: InstanciaDxa[], partes: ParteDxa[]): string | null {
  if (!partes.length) {
    return null;
  }
  for (const instancia of instancias) {
    const m = /^(?:dicomweb|wadouri):(.+)$/.exec(instancia.url ?? '');
    if (!m) {
      continue;
    }
    let url: URL;
    try {
      url = new URL(m[1]);
    } catch {
      continue;
    }
    const client = url.searchParams.get('client');
    const studyUID = url.searchParams.get('studyUID');
    if (!url.pathname.endsWith('/wado') || !client || !studyUID) {
      continue;
    }
    const q = new URLSearchParams({
      client,
      studyUID,
      partes: partes.map(p => `${p.tipo}:${p.seriesUID}:${p.objectUID}`).join(','),
    });
    const sexo = String(instancia.PatientSex ?? '')
      .trim()
      .toUpperCase();
    if (sexo === 'F' || sexo === 'M') {
      q.set('sexo', sexo);
    }
    return `${url.origin}${url.pathname.replace(/\/wado$/, '/ia/dxa')}?${q}`;
  }
  return null;
}

const textos = (valor: unknown): string[] =>
  Array.isArray(valor) ? valor.filter(v => typeof v === 'string' && v.trim()) : [];

/**
 * La respuesta del servicio, con la forma comprobada, o null si no es la de
 * un borrador de densitometría (mientras viaje por la ruta de la pierna del
 * relay, un nodo con el conector viejo respondería otra cosa).
 */
export function borradorDxa(cuerpo: any): BorradorDxa | null {
  if (!cuerpo?.ok || (cuerpo.estado !== 'borrador' && cuerpo.estado !== 'revision')) {
    return null;
  }
  const conTexto = typeof cuerpo.informe === 'string' && cuerpo.informe.trim() !== '';
  if (cuerpo.estado === 'borrador' && !conTexto) {
    return null;
  }
  const alternativas: BorradorDxa['alternativas'] = [];
  for (const [criterio, regiones] of Object.entries(cuerpo.alternativas_columna ?? {})) {
    for (const [region, valor] of Object.entries(regiones ?? {})) {
      if (typeof valor === 'string' && /^-?\d+(\.\d+)?$/.test(valor)) {
        alternativas.push({ criterio, region, valor });
      }
    }
  }
  const notas = textos(cuerpo.notas);
  return {
    estado: cuerpo.estado,
    informe: conTexto ? cuerpo.informe : '',
    informeHtml: typeof cuerpo.informe_html === 'string' ? cuerpo.informe_html : '',
    notas,
    motivos: textos(cuerpo.motivos),
    alertas: alertasDe(cuerpo, notas),
    datos: datosDe(cuerpo),
    alternativas,
    dosEscenarios: Array.isArray(cuerpo.escenarios) && cuerpo.escenarios.length === 2,
    versionReglas: typeof cuerpo.version_reglas === 'string' ? cuerpo.version_reglas : '',
  };
}

/** «-2.6» → «-2,6»; «0.4» → «+0,4», como se escribe en el informe. */
export function puntaje(valor: string): string {
  const n = Number(valor);
  if (!Number.isFinite(n)) {
    return valor;
  }
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}`.replace('.', ',').replace(/^-0,0$/, '0,0');
}

/**
 * Las otras combinaciones de vértebras que el equipo ya calculó, para la nota
 * de vértebras que se apartan: si el radiólogo excluye una de un extremo, el
 * valor de las restantes está impreso y no hay que estimarlo. Sólo se
 * muestran cuando el servicio avisó de esa diferencia.
 */
export function textoAlternativas(b: BorradorDxa): string[] {
  if (!b.notas.some(n => /vértebras adyacentes/.test(n))) {
    return [];
  }
  const porCriterio = new Map<string, string[]>();
  for (const a of b.alternativas) {
    const lista = porCriterio.get(a.criterio) ?? [];
    lista.push(`${a.region}: ${puntaje(a.valor)}`);
    porCriterio.set(a.criterio, lista);
  }
  return [...porCriterio]
    .filter(([, lista]) => lista.length > 1)
    .map(([criterio, lista]) => `${criterio}-score que imprimió el equipo: ${lista.join(' · ')}`);
}

/** El aviso cuando no hay borrador que mostrar. */
export function avisoErrorDxa(
  status: number,
  cuerpo: { motivo?: string; error?: string } | null
): string {
  const motivo = cuerpo?.motivo ?? cuerpo?.error;
  if (status === 422) {
    return motivo ?? 'No reconozco resultados de densitometría en este estudio.';
  }
  if (status === 401 || status === 403) {
    return 'El enlace no autoriza leer este estudio.';
  }
  if (status === 503) {
    return 'El informe de densitometría no está disponible en este visor.';
  }
  return motivo
    ? `No se pudo armar el borrador: ${motivo}.`
    : `No se pudo armar el borrador (error ${status}).`;
}
