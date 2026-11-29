/**
 * El cuadro con el análisis de IA de una mamografía: la densidad (y la de la
 * previa), qué marcó en cada vista y si es nuevo respecto de la previa. Flota
 * al lado de las imágenes, se puede arrastrar y no tapa el estudio. Las marcas
 * están como círculos sobre las vistas; acá va el resumen, con qué mamografía se
 * comparó, y lo que no se pudo dibujar (una vista que no está en pantalla).
 */

import React from 'react';

import { DENSIDADES, NOMBRE_VISTA, VISTAS, type AnalisisMama, type Vista } from './mama';

type Props = {
  analisis: AnalisisMama;
  dibujadas: Vista[];
  fechaPrevia: string;
  hayPreviaAbierta: boolean;
  hide?: () => void;
};

const pct = (x: number) => `${Math.round(x * 100)} %`;

function Celda({ n, alta, nueva }: { n: number; alta: boolean; nueva?: boolean }) {
  if (!n) {
    return <td className="text-muted-foreground py-1 pr-3 text-center">—</td>;
  }
  return (
    <td className={`py-1 pr-3 text-center font-semibold ${alta ? 'text-orange-500' : ''}`}>
      {n}
      {alta ? ' (alta)' : ''}
      {nueva ? ' · nueva' : ''}
    </td>
  );
}

export function CuadroMama({ analisis, dibujadas, fechaPrevia, hayPreviaAbierta }: Props) {
  const { densidad, densidadPrevia } = analisis;
  const filas = VISTAS.filter(v => analisis.vistas[v]);
  const sinDibujar = filas.filter(v => (analisis.vistas[v]?.hallazgos.length ?? 0) > 0 && !dibujadas.includes(v));
  let previa: string;
  if (analisis.previa) {
    previa = fechaPrevia ? `Comparada con la mamografía del ${fechaPrevia}.` : 'Comparada con la previa abierta.';
  } else if (analisis.previaOmitida) {
    previa = 'La previa no cupo en el envío: se analizó sin compararla.';
  } else if (hayPreviaAbierta) {
    previa = 'Hay una previa abierta, pero no del mismo centro o sin proyecciones reconocibles: no se comparó.';
  } else {
    previa = 'Sin previa abierta en el visor: no se evaluó lo nuevo.';
  }

  return (
    <div className="text-foreground flex w-full min-w-0 flex-col gap-3 text-sm">
      <p className={analisis.previa ? 'font-semibold' : ''}>{previa}</p>

      <section>
        <div className="mb-1 font-semibold">Densidad (BI-RADS)</div>
        {densidad ? (
          <p>
            <span className="text-base font-semibold">{densidad.letra}</span>: {DENSIDADES[densidad.letra]}{' '}
            <span className="text-muted-foreground">({pct(densidad.probabilidades[densidad.letra.toLowerCase() as 'a' | 'b' | 'c' | 'd'])})</span>
            {densidadPrevia && (
              <span className="text-muted-foreground">
                {' '}
                · previa{fechaPrevia ? ` (${fechaPrevia})` : ''} {densidadPrevia.letra}
                {densidadPrevia.letra === densidad.letra ? ', sin cambio' : ''}
              </span>
            )}
          </p>
        ) : (
          <p className="text-muted-foreground">Sin densidad: hacen falta las 4 proyecciones.</p>
        )}
      </section>

      <section>
        <div className="mb-1 font-semibold">Marcas para revisar</div>
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground border-input border-b text-xs">
              <th className="py-1 pr-3 text-left font-normal">Vista</th>
              <th className="py-1 pr-3 font-normal">Masa</th>
              <th className="py-1 pr-3 font-normal">Calcificaciones</th>
              {analisis.previa && <th className="py-1 pr-3 font-normal">Nuevo</th>}
            </tr>
          </thead>
          <tbody>
            {filas.map(v => {
              const hs = analisis.vistas[v]?.hallazgos ?? [];
              const de = (t: string) => hs.filter(h => h.tipo === t);
              return (
                <tr
                  key={v}
                  className="border-input border-b last:border-b-0"
                >
                  <td className="py-1 pr-3">{NOMBRE_VISTA[v]}</td>
                  <Celda
                    n={de('masa').length}
                    alta={de('masa').some(h => h.nivel === 'alto')}
                    nueva={de('masa').some(h => h.nuevo)}
                  />
                  <Celda
                    n={de('calc').length}
                    alta={de('calc').some(h => h.nivel === 'alto')}
                    nueva={de('calc').some(h => h.nuevo)}
                  />
                  {analisis.previa && (
                    <Celda
                      n={de('nuevo').length}
                      alta={false}
                    />
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {sinDibujar.length > 0 && (
          <p className="text-muted-foreground mt-1 text-xs">
            Sin círculos en {sinDibujar.map(v => NOMBRE_VISTA[v]).join(', ')}: no estaba en pantalla. Vuelve a apretar
            «Medir IA» con esa vista a la vista.
          </p>
        )}
      </section>

      {analisis.aviso && <p className="text-orange-500">{analisis.aviso}.</p>}

      <p className="text-muted-foreground text-xs leading-5">
        Apoyo para la lectura, no diagnóstico: los círculos marcan dónde mirar y se borran o mueven como cualquier
        anotación. Umbrales calibrados en csf: en mamografías BI-RADS 1 marca masa en ~5 % de las vistas y
        calcificaciones en ~3 % (las benignas son comunes: en BI-RADS 2 marca más). «Alta» = pocas BI-RADS 1 llegan a
        ese puntaje. Lo «nuevo» respecto de la previa es una señal débil.
      </p>
    </div>
  );
}
