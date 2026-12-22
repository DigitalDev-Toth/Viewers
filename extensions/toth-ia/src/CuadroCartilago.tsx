/**
 * El cuadro de la anotación de cartílago de rodilla: flota al lado de la
 * imagen (se puede arrastrar) mientras el radiólogo dibuja. Muestra los cuatro
 * cartílagos con su color y en cuántos cortes están dibujados, el tiempo de
 * edición, si lo dibujado ya está guardado, y los dos botones: guardar el
 * borrador y aprobar la máscara para entrenamiento.
 *
 * No es un resultado ni un informe: es una herramienta de trabajo, y sólo
 * aparece en el navegador de un anotador (ver anotarCartilago.ts).
 */

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@ohif/ui-next';

import type { Sesion } from './anotarCartilago';
import { SEGMENTOS, textoDuracion, type Estado, type Resumen } from './cartilago';

type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

type Props = {
  /** Cambia cada vez que se abre: el cuadro se reutiliza y tiene que empezar de nuevo. */
  cuadro: number;
  sesion: Sesion;
  avisar: Aviso;
  elegir: (indice: number) => void;
  /** Guarda la máscara como está; dice si quedó guardada (el motivo de un fallo queda en `sesion.error`). */
  guardar: (estado: Estado) => Promise<boolean>;
  /** El recuento por cartílago de lo dibujado, o null si la máscara ya no está. */
  resumir: () => Resumen | null;
  hide?: () => void;
};

/** La hora local de una fecha UTC del servicio, o '' si no se entiende. */
function hora(fecha: string): string {
  const d = new Date(fecha);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

const cuantosCortes = (n: number) => (n === 1 ? '1 corte' : `${n} cortes`);

function estadoDe(sesion: Sesion): { texto: string; clase: string } {
  if (sesion.enviando) {
    return { texto: 'Guardando…', clase: 'text-muted-foreground' };
  }
  if (sesion.error) {
    return { texto: `No se pudo guardar: ${sesion.error}`, clase: 'text-red-400' };
  }
  if (sesion.sucio) {
    return {
      texto: sesion.guardado
        ? 'Hay trazos sin guardar (se guardan solos como borrador).'
        : 'Sin guardar todavía (se guarda solo como borrador).',
      clase: 'text-orange-300',
    };
  }
  if (!sesion.guardado) {
    return { texto: 'Máscara en blanco.', clase: 'text-muted-foreground' };
  }
  const cuando = hora(sesion.guardado.fecha);
  return sesion.guardado.estado === 'aprobada'
    ? {
        texto: `Aprobada para entrenamiento${cuando ? ` · ${cuando}` : ''}`,
        clase: 'text-green-400',
      }
    : { texto: `Borrador guardado${cuando ? ` · ${cuando}` : ''}`, clase: 'text-muted-foreground' };
}

export function CuadroCartilago({ cuadro, sesion, avisar, elegir, guardar, resumir, hide }: Props) {
  const [, repintar] = useState(0);
  const [resumen, setResumen] = useState<Resumen | null>(() => resumir());
  const pendiente = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setResumen(resumir());
    // Mientras se pinta llegan decenas de avisos por segundo: el estado se repinta al tiro (es barato) y el
    // recuento por cartílago, que recorre toda la máscara, a lo más una vez por segundo.
    const oyente = () => {
      repintar(n => n + 1);
      if (!pendiente.current) {
        pendiente.current = setTimeout(() => {
          pendiente.current = null;
          setResumen(resumir());
        }, 1000);
      }
    };
    sesion.oyentes.add(oyente);
    return () => {
      sesion.oyentes.delete(oyente);
      if (pendiente.current) {
        clearTimeout(pendiente.current);
        pendiente.current = null;
      }
    };
    // `resumir` se arma de nuevo en cada apertura; con `cuadro` basta para volver a suscribirse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuadro, sesion]);

  const estado = estadoDe(sesion);
  const vacia = !resumen || resumen.cortesConEtiqueta === 0;
  const aprobada = sesion.guardado?.estado === 'aprobada' && !sesion.sucio;

  const guardarBorrador = async () => {
    if (await guardar('borrador')) {
      avisar('success', 'Borrador guardado.');
    }
  };
  const aprobar = async () => {
    if (await guardar('aprobada')) {
      avisar('success', 'Máscara aprobada para entrenamiento.');
    } else if (sesion.error) {
      avisar('error', `No se pudo aprobar: ${sesion.error}.`);
    }
  };

  return (
    <div
      className="text-foreground flex flex-col gap-3 text-sm"
      data-cy="cartilago-cuadro"
    >
      <table className="w-full border-collapse">
        <tbody>
          {SEGMENTOS.map(s => (
            <tr
              key={s.indice}
              className="border-input hover:bg-muted/40 cursor-pointer border-b last:border-b-0"
              onClick={() => elegir(s.indice)}
              title="Dibujar este cartílago"
              data-cy={`cartilago-segmento-${s.indice}`}
            >
              <td className="w-5 py-1">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ backgroundColor: `rgb(${s.color[0]}, ${s.color[1]}, ${s.color[2]})` }}
                />
              </td>
              <td className="py-1 pr-3">{s.nombre}</td>
              <td className="text-muted-foreground py-1 text-right tabular-nums">
                {resumen ? cuantosCortes(resumen.cortes[s.indice]) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="text-muted-foreground text-xs leading-5">
        Tiempo de edición: <span className="text-foreground">{textoDuracion(sesion.segundos)}</span>
        {resumen
          ? ` · ${resumen.cortesConEtiqueta} de ${sesion.objectUIDs.length} cortes con dibujo`
          : ''}
      </div>

      <div
        className={`text-xs leading-5 ${estado.clase}`}
        role="status"
        data-cy="cartilago-estado"
      >
        {estado.texto}
      </div>

      <p className="text-muted-foreground text-xs leading-5">
        Pincel <b>B</b> · borrador <b>Mayús + E</b> · tamaño <b>[</b> <b>]</b> · deshacer{' '}
        <b>Ctrl + Z</b>. El cartílago que se dibuja se elige aquí, en el panel de la derecha o con{' '}
        <b>Alt + 1</b> a <b>4</b>.
      </p>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="ghost"
          onClick={hide}
        >
          Cerrar
        </Button>
        <Button
          variant="ghost"
          onClick={guardarBorrador}
          disabled={sesion.enviando || !sesion.sucio}
          dataCY="cartilago-guardar"
        >
          Guardar borrador
        </Button>
        <Button
          onClick={aprobar}
          disabled={sesion.enviando || vacia || aprobada}
          dataCY="cartilago-aprobar"
        >
          {aprobada ? 'Aprobada' : 'Aprobar para entrenamiento'}
        </Button>
      </div>
    </div>
  );
}
