/**
 * El cuadro con la volumetría cerebral que calculó BrainChop en el navegador
 * sobre la T1 3D: flota al lado de la imagen (se puede arrastrar), con el
 * hipocampo, la amígdala, el ventrículo lateral, el tálamo, la corteza por
 * lóbulo y el tejido total, por lado y en mL (sin asta inferior ni asimetría
 * del hipocampo: contra FastSurfer no resultaron confiables). Sólo
 * cifras: el cuadro no dice si hay atrofia, porque el modelo no trae valores
 * normales por edad.
 *
 * Es un PRE-INFORME, una pre-evaluación no diagnóstica por IA, y el cuadro lo
 * dice arriba, antes de cualquier cifra (`AVISO_VOLUMETRIA`). Los contornos
 * quedan sobre la serie como una segmentación del visor, para que el radiólogo
 * los revise; «Quitar contornos» los borra.
 */

import React, { useEffect, useState } from 'react';
import { Button } from '@ohif/ui-next';

import { copiarInforme } from './CuadroBorradorDxa';
import {
  AVISO_VOLUMETRIA,
  NOMBRE_LOBULO,
  texto,
  textoInforme,
  type Lobulo,
  type Par,
  type Volumetria,
} from './volumetria';

type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

type Props = {
  /** Cambia en cada medición: el cuadro se reutiliza y su contenido tiene que empezar de nuevo. */
  medicion: number;
  volumetria: Volumetria;
  detalle: {
    motor: string;
    segundos: number;
    cortes: number;
    factor: number;
    conContornos: boolean;
  };
  avisar: Aviso;
  quitarContornos: () => void;
  hide?: () => void;
};

const MOTOR: Record<string, string> = { webgpu: 'WebGPU', webgl2: 'WebGL2', cpu: 'CPU' };

function FilaPar({ nombre, par, decimales = 2 }: { nombre: string; par: Par; decimales?: number }) {
  return (
    <tr className="border-input border-b last:border-b-0">
      <td className="text-muted-foreground py-1 pr-3">{nombre}</td>
      <td className="py-1 pr-3 text-right tabular-nums">{texto(par.der, decimales)}</td>
      <td className="py-1 text-right tabular-nums">{texto(par.izq, decimales)}</td>
    </tr>
  );
}

export function CuadroVolumetria({
  medicion,
  volumetria: v,
  detalle,
  avisar,
  quitarContornos,
  hide,
}: Props) {
  const [copiado, setCopiado] = useState(false);
  const [contornos, setContornos] = useState(detalle.conContornos);

  useEffect(() => {
    setCopiado(false);
    setContornos(detalle.conContornos);
  }, [medicion, detalle.conContornos]);

  const informe = textoInforme(v);
  const copiar = async () => {
    const como = await copiarInforme({ informe });
    if (como) {
      setCopiado(true);
      avisar('success', 'Texto de la volumetría copiado.');
    } else {
      avisar('warning', 'No se pudo copiar: selecciona el texto y cópialo a mano.');
    }
  };
  const quitar = () => {
    quitarContornos();
    setContornos(false);
  };

  return (
    <div
      className="text-foreground flex w-full min-w-0 flex-col gap-3 text-sm"
      data-cy="volumetria-cuadro"
    >
      <div
        className="rounded border border-yellow-500/70 bg-yellow-500/10 px-3 py-2"
        role="note"
      >
        <div className="font-semibold uppercase tracking-wide">{AVISO_VOLUMETRIA.titulo}</div>
        <div className="font-semibold">{AVISO_VOLUMETRIA.caracter}</div>
        <p className="text-muted-foreground mt-1 text-xs leading-5">{AVISO_VOLUMETRIA.detalle}</p>
      </div>

      <div className="flex max-h-[calc(100vh-23rem)] flex-col gap-3 overflow-y-auto pr-1">
        <table
          className="w-full"
          data-cy="volumetria-estructuras"
        >
          <thead>
            <tr className="border-input border-b text-xs">
              <th className="py-1 pr-3 text-left font-semibold">Estructura (mL)</th>
              <th className="py-1 pr-3 text-right font-semibold">Derecho</th>
              <th className="py-1 text-right font-semibold">Izquierdo</th>
            </tr>
          </thead>
          <tbody>
            <FilaPar
              nombre="Hipocampo"
              par={v.hipocampo}
            />
            <FilaPar
              nombre="Amígdala"
              par={v.amigdala}
            />
            <FilaPar
              nombre="Ventrículo lateral"
              par={v.ventriculoLateral}
              decimales={1}
            />
            <FilaPar
              nombre="Tálamo"
              par={v.talamo}
            />
          </tbody>
        </table>
        <div>
          <span className="text-muted-foreground">3.er ventrículo: </span>
          {texto(v.tercerVentriculo, 2)} mL
        </div>

        <table
          className="w-full"
          data-cy="volumetria-lobulos"
        >
          <thead>
            <tr className="border-input border-b text-xs">
              <th className="py-1 pr-3 text-left font-semibold">Corteza por lóbulo (mL)</th>
              <th className="py-1 pr-3 text-right font-semibold">Derecho</th>
              <th className="py-1 text-right font-semibold">Izquierdo</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(v.lobulos) as Lobulo[]).map(l => (
              <FilaPar
                key={l}
                nombre={NOMBRE_LOBULO[l]}
                par={v.lobulos[l]}
                decimales={1}
              />
            ))}
            <FilaPar
              nombre="Sustancia blanca"
              par={v.sustanciaBlanca}
              decimales={0}
            />
          </tbody>
        </table>
        <div>
          <span className="text-muted-foreground">Tejido cerebral segmentado: </span>
          {texto(v.tejido, 0)} mL
          <span className="text-muted-foreground"> · cerebelo </span>
          {texto(v.cerebelo, 0)} mL
          <span className="text-muted-foreground"> · tronco </span>
          {texto(v.tronco, 1)} mL
        </div>

        {!contornos && (
          <div
            className="rounded border border-orange-500/60 bg-orange-500/10 px-3 py-2 text-xs leading-5"
            role="note"
          >
            {detalle.conContornos
              ? 'Los contornos se quitaron de la imagen.'
              : 'No se pudieron dibujar los contornos sobre la imagen: sin revisarlos, estas cifras no se pueden usar.'}
          </div>
        )}

        <p
          className="text-muted-foreground text-xs leading-5"
          data-cy="volumetria-detalle"
        >
          Calculado en este equipo ({MOTOR[detalle.motor] ?? detalle.motor}) en{' '}
          {texto(detalle.segundos, 0)} s, sobre {detalle.cortes} cortes
          {detalle.factor > 1 ? ` reducidos ${detalle.factor} veces en el plano` : ''}. {v.regiones}{' '}
          regiones. La imagen no salió del equipo. Volumen = número de vóxeles por el tamaño del
          vóxel.
        </p>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          variant="ghost"
          onClick={hide}
        >
          Cerrar
        </Button>
        <Button
          variant="ghost"
          onClick={quitar}
          disabled={!contornos}
          dataCY="volumetria-quitar"
        >
          Quitar contornos
        </Button>
        <Button
          onClick={copiar}
          dataCY="volumetria-copiar"
        >
          {copiado ? 'Copiado' : 'Copiar pre-informe'}
        </Button>
      </div>
    </div>
  );
}
