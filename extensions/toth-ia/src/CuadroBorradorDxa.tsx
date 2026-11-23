/**
 * El cuadro con el borrador del informe de una densitometría: flota al lado
 * de las imágenes (se puede arrastrar y no tapa el estudio), con las notas
 * para el radiólogo aparte del texto y un botón que copia el informe para
 * pegarlo en el RIS.
 *
 * El texto se muestra tal cual lo armó el servicio, sin interpretar su HTML:
 * la versión con tablas sólo viaja al portapapeles, que es donde el editor del
 * RIS la convierte en tablas de verdad.
 */

import React, { useState } from 'react';
import { Button } from '@ohif/ui-next';

import { textoAlternativas, type BorradorDxa } from './dxa';

type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

type Props = {
  borrador: BorradorDxa;
  avisar: Aviso;
  hide?: () => void;
};

/**
 * El camino antiguo de copiar, para cuando el navegador no da permiso a la API nueva: se pide un «copiar» normal y,
 * al dispararse, se pone en el portapapeles lo que se quiere (con tablas y en texto plano). El HTML nunca entra al
 * documento.
 */
function copiarPorEvento(b: BorradorDxa): boolean {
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
export async function copiarInforme(b: BorradorDxa): Promise<'tablas' | 'texto' | null> {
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

export function CuadroBorradorDxa({ borrador, avisar, hide }: Props) {
  const [copiado, setCopiado] = useState(false);
  const hayBorrador = borrador.estado === 'borrador';
  const notas = [...borrador.notas, ...textoAlternativas(borrador)];

  const copiar = async () => {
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
            Borrador automático: las cifras son las del densitómetro y la clasificación sale de
            reglas fijas (ISCD 2023 y criterios del centro
            {borrador.versionReglas ? `, versión ${borrador.versionReglas}` : ''}). Revisa las
            imágenes antes de firmar.
          </p>
        ) : (
          <p className="text-sm">
            No hay borrador para este estudio: tiene que verlo una persona. El sistema no adivina.
          </p>
        )}

        <Lista
          titulo="Motivos"
          items={borrador.motivos}
          tono="border-red-500/60 bg-red-500/10"
        />
        <Lista
          titulo={hayBorrador ? 'Notas para el radiólogo (no van en el informe)' : 'Notas'}
          items={notas}
          tono="border-yellow-500/60 bg-yellow-500/10"
        />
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

      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          onClick={hide}
        >
          Cerrar
        </Button>
        {hayBorrador && (
          <Button
            onClick={copiar}
            dataCY="dxa-copiar"
          >
            {copiado ? 'Copiado' : 'Copiar informe'}
          </Button>
        )}
      </div>
    </div>
  );
}

export default CuadroBorradorDxa;
