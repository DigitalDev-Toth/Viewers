/**
 * El cuadro con el borrador del informe de una densitometría: flota al lado
 * de las imágenes (se puede arrastrar y no tapa el estudio), con lo que el
 * preinforme da por sabido y con qué certeza, las alertas para el radiólogo
 * aparte del texto (por categoría, como pidió Emilio) y un botón que copia el
 * informe para pegarlo en el RIS. Las alertas que impiden dar el preinforme por
 * definitivo se marcan como revisadas; hasta entonces no se puede copiar.
 *
 * El texto se muestra tal cual lo armó el servicio, sin interpretar su HTML:
 * la versión con tablas sólo viaja al portapapeles, que es donde el editor del
 * RIS la convierte en tablas de verdad.
 */

import React, { useState } from 'react';
import { Button } from '@ohif/ui-next';

import {
  textoAlternativas,
  type AlertaDxa,
  type BorradorDxa,
  type CategoriaAlerta,
  type EstadoDato,
} from './dxa';

type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

type Props = {
  borrador: BorradorDxa;
  avisar: Aviso;
  hide?: () => void;
};

/** Lo que se copia: el texto y, si hay, su versión con tablas. El cuadro de la edad ósea copia sólo texto. */
type Copiable = Pick<BorradorDxa, 'informe' | 'informeHtml'>;

/**
 * El camino antiguo de copiar, para cuando el navegador no da permiso a la API nueva: se pide un «copiar» normal y,
 * al dispararse, se pone en el portapapeles lo que se quiere (con tablas y en texto plano). El HTML nunca entra al
 * documento.
 */
function copiarPorEvento(b: Copiable): boolean {
  let puesto = false;
  const alCopiar = (e: ClipboardEvent) => {
    if (!e.clipboardData) {
      return;
    }
    if (b.informeHtml) {
      e.clipboardData.setData('text/html', b.informeHtml);
    }
    e.clipboardData.setData('text/plain', b.informe);
    e.preventDefault();
    puesto = true;
  };
  document.addEventListener('copy', alCopiar);
  try {
    return document.execCommand('copy') && puesto;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', alCopiar);
  }
}

/** Copia el informe con tablas (HTML) y en texto plano a la vez; si el navegador no deja, sólo el texto. */
export async function copiarInforme(b: Copiable): Promise<'tablas' | 'texto' | null> {
  const conTablas = b.informeHtml ? 'tablas' : 'texto';
  try {
    if (b.informeHtml && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([b.informeHtml], { type: 'text/html' }),
          'text/plain': new Blob([b.informe], { type: 'text/plain' }),
        }),
      ]);
      return 'tablas';
    }
  } catch {
    // sin permiso para la API nueva: se prueba lo demás
  }
  if (copiarPorEvento(b)) {
    return conTablas;
  }
  try {
    await navigator.clipboard.writeText(b.informe);
    return 'texto';
  } catch {
    return null;
  }
}

function Lista({ titulo, items, tono }: { titulo: string; items: string[]; tono: string }) {
  if (!items.length) {
    return null;
  }
  return (
    <div
      className={`rounded border px-3 py-2 text-sm ${tono}`}
      data-cy={`dxa-${titulo.split(' ')[0].toLowerCase()}`}
    >
      <div className="mb-1 font-semibold">{titulo}</div>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((texto, i) => (
          <li key={i}>{texto}</li>
        ))}
      </ul>
    </div>
  );
}

// Orden y aspecto de cada grupo de alertas: primero lo que contradice, después lo que falta, lo inferido y lo que
// pide validación médica; al final las notas.
const GRUPOS: Array<{ categoria: CategoriaAlerta; titulo: string; tono: string }> = [
  {
    categoria: 'contradictorio',
    titulo: 'Datos contradictorios',
    tono: 'border-red-500/60 bg-red-500/10',
  },
  {
    categoria: 'faltante',
    titulo: 'Datos faltantes',
    tono: 'border-orange-500/60 bg-orange-500/10',
  },
  {
    categoria: 'inferido',
    titulo: 'Datos inferidos (provisionales)',
    tono: 'border-yellow-500/60 bg-yellow-500/10',
  },
  {
    categoria: 'validacion',
    titulo: 'Requieren validación médica',
    tono: 'border-sky-500/60 bg-sky-500/10',
  },
  { categoria: 'nota', titulo: 'Notas', tono: 'border-input bg-background' },
];
const TONO_DATO: Record<EstadoDato, string> = {
  confirmado: 'text-green-500',
  inferido: 'text-yellow-500',
  faltante: 'text-orange-500',
  contradictorio: 'text-red-500',
};

/** Una alerta. Si impide dar el preinforme por definitivo y hay borrador, se marca como revisada. */
function Alerta({
  alerta,
  marcada,
  conMarca,
  alMarcar,
}: {
  alerta: AlertaDxa;
  marcada: boolean;
  conMarca: boolean;
  alMarcar: (v: boolean) => void;
}) {
  if (!(conMarca && alerta.impide)) {
    return <li className="ml-5 list-disc">{alerta.texto}</li>;
  }
  return (
    <li className="list-none">
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 shrink-0"
          checked={marcada}
          onChange={e => alMarcar(e.target.checked)}
          data-cy="dxa-revisado"
        />
        <span className={marcada ? 'text-muted-foreground' : ''}>
          {alerta.texto} <span className="text-xs font-semibold">(revisar)</span>
        </span>
      </label>
    </li>
  );
}

export function CuadroBorradorDxa({ borrador, avisar, hide }: Props) {
  const [copiado, setCopiado] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const hayBorrador = borrador.estado === 'borrador';
  const alertas: AlertaDxa[] = [
    ...borrador.alertas,
    ...textoAlternativas(borrador).map(texto => ({
      codigo: null,
      categoria: 'nota' as const,
      impide: false,
      texto,
    })),
  ];
  const pendientes = alertas.filter((a, i) => a.impide && !marcadas.has(i)).length;
  const totalQueImpiden = alertas.filter(a => a.impide).length;
  const marcar = (i: number, v: boolean) =>
    setMarcadas(prev => {
      const otra = new Set(prev);
      if (v) {
        otra.add(i);
      } else {
        otra.delete(i);
      }
      return otra;
    });

  const copiar = async () => {
    if (pendientes) {
      return;
    }
    const como = await copiarInforme(borrador);
    if (!como) {
      avisar('error', 'El navegador no permitió copiar. Selecciona el texto y cópialo a mano.');
      return;
    }
    setCopiado(true);
    avisar(
      'success',
      como === 'tablas'
        ? 'Informe copiado con sus tablas: pégalo en el RIS.'
        : 'Informe copiado como texto: pégalo en el RIS.'
    );
  };

  return (
    <div className="text-foreground flex w-full min-w-0 flex-col gap-3">
      {/* Lo que puede crecer va en un área con tope de alto: el cuadro entero cabe en la ventana y los botones
          quedan siempre a la vista. */}
      <div className="flex max-h-[calc(100vh-15rem)] flex-col gap-3 overflow-y-auto pr-1">
        {hayBorrador ? (
          <p className="text-muted-foreground text-sm">
            Preinforme provisional: las cifras son las del densitómetro y la clasificación sale de
            reglas fijas (ISCD 2023 y criterios del centro
            {borrador.versionReglas ? `, versión ${borrador.versionReglas}` : ''}). Revisa las
            imágenes antes de firmar.
          </p>
        ) : (
          <p className="text-sm">
            No hay borrador para este estudio: tiene que verlo una persona. El sistema no adivina.
          </p>
        )}
        {hayBorrador && totalQueImpiden > 0 && (
          <p
            className={`text-sm font-semibold ${pendientes ? 'text-orange-500' : 'text-green-500'}`}
            data-cy="dxa-pendientes"
          >
            {pendientes
              ? `${pendientes} ${pendientes === 1 ? 'punto pendiente' : 'puntos pendientes'} de revisión: márcalos al resolverlos para poder copiar el informe.`
              : 'Revisaste todos los puntos pendientes.'}
          </p>
        )}

        <Lista
          titulo="Motivos"
          items={borrador.motivos}
          tono="border-red-500/60 bg-red-500/10"
        />

        {borrador.datos.length > 0 && (
          <table
            className="w-full text-sm"
            data-cy="dxa-datos"
          >
            <tbody>
              {borrador.datos.map((d, i) => (
                <tr
                  key={i}
                  className="border-input border-b last:border-b-0"
                >
                  <td className="text-muted-foreground py-1 pr-3 align-top">{d.campo}</td>
                  <td className="py-1 pr-3 align-top">{d.valor}</td>
                  <td
                    className={`py-1 text-right align-top text-xs font-semibold ${TONO_DATO[d.estado]}`}
                  >
                    {d.estado}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {GRUPOS.map(({ categoria, titulo, tono }) => {
          const del_grupo = alertas
            .map((a, i) => [a, i] as const)
            .filter(([a]) => a.categoria === categoria);
          if (!del_grupo.length) {
            return null;
          }
          return (
            <div
              key={categoria}
              className={`rounded border px-3 py-2 text-sm ${tono}`}
              data-cy={`dxa-${categoria}`}
            >
              <div className="mb-1 font-semibold">{titulo}</div>
              <ul className="space-y-1">
                {del_grupo.map(([a, i]) => (
                  <Alerta
                    key={i}
                    alerta={a}
                    marcada={marcadas.has(i)}
                    conMarca={hayBorrador}
                    alMarcar={v => marcar(i, v)}
                  />
                ))}
              </ul>
            </div>
          );
        })}

        {hayBorrador && borrador.dosEscenarios && (
          <p className="text-sm">
            La impresión trae dos escenarios porque no se conoce el estado menopáusico: deja el que
            corresponda.
          </p>
        )}

        {hayBorrador && (
          <pre
            className="bg-background whitespace-pre-wrap rounded p-3 font-mono text-xs leading-5"
            data-cy="dxa-informe"
          >
            {borrador.informe}
          </pre>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          variant="ghost"
          onClick={hide}
        >
          Cerrar
        </Button>
        {hayBorrador && (
          <Button
            onClick={copiar}
            disabled={pendientes > 0}
            dataCY="dxa-copiar"
          >
            {copiado
              ? 'Copiado'
              : pendientes
                ? `Copiar informe (${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'})`
                : 'Copiar informe'}
          </Button>
        )}
      </div>
    </div>
  );
}

export default CuadroBorradorDxa;
