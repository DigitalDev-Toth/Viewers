/**
 * Lo que «Medir IA» hace con una placa de columna completa sin tocar el visor:
 * nombrar las vértebras a partir de L5, decir entre cuáles va cada Cobb y
 * hacia qué lado es la curva. Vive aparte para poder probarlo sin Cornerstone.
 * El lado del servidor está en `toth/ia-columna.mjs` y el modelo en
 * iaTunning/scripts/servicio_columna.py.
 *
 * El modelo ve las vértebras pero no sabe cuál es cuál (no mira la pelvis):
 * propone como L5 la última de su fila y el radiólogo lo corrige moviendo la
 * flecha «L5». Todo lo demás sale de ahí.
 */

import type { Punto } from './medicion';

/** Las cuatro esquinas de un cuerpo vertebral: superior izquierda y derecha, inferior izquierda y derecha (de la imagen). */
export type Esquinas = [Punto, Punto, Punto, Punto];
export type Vertebra = { esquinas: Esquinas; puntaje?: number; cadena?: boolean };
export type CurvaNombre = 'principal' | 'alta' | 'baja';
export type Curva = {
  curva: CurvaNombre;
  sup: number;
  inf: number;
  angulo: number;
  convexidad: 'izq' | 'der';
  lineas: [Punto, Punto, Punto, Punto];
  texto: Punto;
};
export type RespuestaColumna = {
  ok: boolean;
  modelo?: string;
  vertebras: Vertebra[];
  l5: number;
  curvas: Curva[];
  aviso?: string;
};

/** De L5 hacia arriba: cada vértebra se llama según cuántas hay entre ella y L5. */
export const NIVELES_DESDE_L5 = [
  ...[5, 4, 3, 2, 1].map(n => `L${n}`),
  ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => `T${n}`),
  ...[7, 6, 5, 4, 3, 2, 1].map(n => `C${n}`),
];

export function centro(v: Vertebra): Punto {
  const e = v.esquinas;
  return [(e[0][0] + e[1][0] + e[2][0] + e[3][0]) / 4, (e[0][1] + e[1][1] + e[2][1] + e[3][1]) / 4];
}

/** El ancho del platillo superior. */
export function ancho(v: Vertebra): number {
  return Math.hypot(v.esquinas[1][0] - v.esquinas[0][0], v.esquinas[1][1] - v.esquinas[0][1]);
}

const distancia = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** La vértebra cuyo centro queda más cerca de `p`. */
export function masCercana(vertebras: Vertebra[], p: Punto): number {
  let mejor = 0;
  for (let i = 1; i < vertebras.length; i++) {
    if (distancia(centro(vertebras[i]), p) < distancia(centro(vertebras[mejor]), p)) {
      mejor = i;
    }
  }
  return mejor;
}

/** La distancia entre el centro de la vértebra `i` y el de su vecina (la de abajo, o la de arriba en la última). */
function paso(vertebras: Vertebra[], i: number): number {
  const j = i + 1 < vertebras.length ? i + 1 : i - 1;
  return j < 0 ? 0 : distancia(centro(vertebras[i]), centro(vertebras[j]));
}

/**
 * Qué posición de la fila es L5 si el radiólogo apunta a `punta`: la vértebra
 * más cercana, o, si apunta más abajo de la última (el modelo no la vio) o más
 * arriba de la primera, tantos lugares más allá como pasos entre vértebras
 * quepan. Por eso puede dar un índice fuera de la lista.
 */
export function indiceL5(vertebras: Vertebra[], punta: Punto): number {
  if (!vertebras.length) {
    return 0;
  }
  const i = masCercana(vertebras, punta);
  const p = paso(vertebras, i);
  const dy = punta[1] - centro(vertebras[i])[1];
  const ultima = vertebras.length - 1;
  if (p > 0 && ((i === ultima && dy > 0) || (i === 0 && dy < 0))) {
    return i + Math.round(dy / p);
  }
  return i;
}

/** El nombre de cada vértebra de la fila si L5 es la de la posición `l5`; null bajo L5 o sobre C1. */
export function nombres(cuantas: number, l5: number): (string | null)[] {
  return Array.from({ length: cuantas }, (_, i) => NIVELES_DESDE_L5[l5 - i] ?? null);
}

/**
 * Hacia qué lado de la imagen queda la convexidad de la curva que miden estas
 * dos líneas de Cobb (la de arriba primero): las líneas se juntan hacia la
 * concavidad. Igual que servicio_columna.lineas_cobb.
 */
export function convexidad(lineas: Punto[]): 'izq' | 'der' {
  const pendiente = (a: Punto, b: Punto) => {
    const [izq, der] = a[0] <= b[0] ? [a, b] : [b, a];
    return (der[1] - izq[1]) / (der[0] - izq[0] || 1e-9);
  };
  const [arriba, abajo] =
    lineas[0][1] + lineas[1][1] <= lineas[2][1] + lineas[3][1]
      ? [pendiente(lineas[0], lineas[1]), pendiente(lineas[2], lineas[3])]
      : [pendiente(lineas[2], lineas[3]), pendiente(lineas[0], lineas[1])];
  // «y» crece hacia abajo: si la línea de arriba baja más hacia la derecha, se juntan a la derecha.
  return arriba > abajo ? 'izq' : 'der';
}

/** Entre qué vértebras va un Cobb: las más cercanas al medio de cada una de sus líneas, de arriba abajo. */
export function limites(vertebras: Vertebra[], lineas: Punto[]): [number, number] {
  const medio = (a: Punto, b: Punto): Punto => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const a = masCercana(vertebras, medio(lineas[0], lineas[1]));
  const b = masCercana(vertebras, medio(lineas[2], lineas[3]));
  return a <= b ? [a, b] : [b, a];
}

/**
 * Lo que se escribe junto a un Cobb, una cosa por renglón: el ángulo, entre
 * qué vértebras va (si se sabe cuál es L5) y hacia dónde es la convexidad.
 * `izquierda`: qué lado del paciente queda a la izquierda de la imagen, o null
 * si el archivo no lo dice (entonces se nombra el lado de la imagen).
 */
export function textoCobb(
  angulo: number,
  lineas: Punto[],
  vertebras: Vertebra[] | null,
  l5: number | null,
  izquierda: 'derecha' | 'izquierda' | null
): string[] {
  const lado = convexidad(lineas);
  const deLaImagen = lado === 'izq' ? 'izquierda' : 'derecha';
  const delPaciente =
    izquierda && (lado === 'izq' ? izquierda : izquierda === 'derecha' ? 'izquierda' : 'derecha');
  const hacia = delPaciente
    ? `convexidad ${delPaciente}`
    : `convexidad a la ${deLaImagen} de la imagen`;
  const primera = `Cobb ${Math.round(angulo)}°`;
  if (!vertebras?.length || l5 === null) {
    return [primera, hacia];
  }
  const nombre = nombres(vertebras.length, l5);
  const [a, b] = limites(vertebras, lineas);
  return nombre[a] && nombre[b] ? [primera, `${nombre[a]}–${nombre[b]}`, hacia] : [primera, hacia];
}

/**
 * La flecha que marca L5, en píxeles de la imagen: la punta junto al borde
 * derecho del cuerpo y la cola hacia afuera, siguiendo el platillo.
 */
export function flechaL5(v: Vertebra): [Punto, Punto] {
  const [si, sd, ii, id] = v.esquinas;
  const izq: Punto = [(si[0] + ii[0]) / 2, (si[1] + ii[1]) / 2];
  const der: Punto = [(sd[0] + id[0]) / 2, (sd[1] + id[1]) / 2];
  const w = distancia(izq, der) || 1;
  const u: Punto = [(der[0] - izq[0]) / w, (der[1] - izq[1]) / w];
  return [
    [der[0] + 0.15 * w * u[0], der[1] + 0.15 * w * u[1]],
    [der[0] + 1.6 * w * u[0], der[1] + 1.6 * w * u[1]],
  ];
}

export const ETIQUETA_L5 = 'L5 (IA)';
const PREFIJO_COBB = 'IA · Cobb de columna';
export const PREFIJOS_COLUMNA = [PREFIJO_COBB, ETIQUETA_L5];
const NOMBRE_CURVA: Record<CurvaNombre, string> = {
  principal: 'curva principal',
  alta: 'curva de arriba',
  baja: 'curva de abajo',
};

export function etiquetaCobb(curva: CurvaNombre): string {
  return `${PREFIJO_COBB} (${NOMBRE_CURVA[curva] ?? curva})`;
}

/** El aviso cuando el servicio midió. */
export function avisoColumna(cuerpo: RespuestaColumna): {
  tipo: 'success' | 'warning';
  mensaje: string;
} {
  const base =
    'Cobb listo: revisa las líneas y muévelas si hace falta. Los nombres de las vértebras salen de la flecha «L5»: arrástrala a la L5 real si no calza (bórrala para ocultarlos). Las correcciones se guardan para entrenar la IA.';
  return cuerpo.aviso
    ? { tipo: 'warning', mensaje: `${base} Ojo: ${cuerpo.aviso}.` }
    : { tipo: 'success', mensaje: base };
}

/** Por qué no se midió la columna, para juntarlo con el de la pierna si tampoco es una. */
export function motivoColumna(cuerpo: { motivo?: string; error?: string } | null): string {
  return cuerpo?.motivo ?? cuerpo?.error ?? '';
}
