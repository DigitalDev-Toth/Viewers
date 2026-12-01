/**
 * El cuadro con la edad ósea que estimó la IA en una radiografía de carpo y
 * mano: flota al lado de la placa (se puede arrastrar y no la tapa), con lo
 * que pidió el radiólogo: la edad ósea (el valor fino del modelo), el sexo y
 * la edad cronológica con que se estimó, la lámina del atlas más cercana y las
 * dos o tres más probables con su porcentaje (sólo su edad: las láminas tienen
 * derechos de autor y no se muestran), la diferencia con la edad cronológica
 * en meses y en desviaciones estándar, las 2 DE para la edad, los avisos y la
 * advertencia del servicio. Sólo cifras: el cuadro no califica el resultado.
 *
 * Es un PRE-INFORME, una pre-evaluación no diagnóstica por IA, y el cuadro lo
 * dice arriba, antes de cualquier cifra (`AVISO_PREINFORME`): la edad ósea la
 * determina el radiólogo, que mira la placa y deja su valor en el campo. Al
 * confirmarlo, la corrección se guarda para entrenar el modelo (si es el mismo
 * valor de la IA, queda como confirmado). La diferencia y el texto de «Copiar
 * pre-informe» siguen al valor que quedó en el campo.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@ohif/ui-next';

import { copiarInforme } from './CuadroBorradorDxa';
import {
  AVISO_PREINFORME,
  aniosYMeses,
  diferenciaConCronologica,
  mesesCorreccion,
  textoDe,
  textoDiferencia,
  textoEdad,
  textoInforme,
  textoPorcentaje,
  type ResultadoEdadOsea,
} from './edadosea';

type Aviso = (tipo: 'info' | 'success' | 'warning' | 'error', mensaje: string) => void;

type Props = {
  /** Cambia en cada medición: el cuadro se reutiliza y su contenido tiene que empezar de nuevo. */
  medicion: number;
  resultado: ResultadoEdadOsea;
  avisar: Aviso;
  /** Guarda la edad que dejó el radiólogo (en meses). true si quedó guardada. */
  corregir: (edadMeses: number) => Promise<boolean>;
  /** Al cerrarse el cuadro o reemplazarse por otra medición: borra la región dibujada. */
  alCerrar?: () => void;
  hide?: () => void;
};

const SEXO = { F: 'Femenino', M: 'Masculino' } as const;

function Fila({ nombre, children }: { nombre: string; children: React.ReactNode }) {
  return (
    <tr className="border-input border-b last:border-b-0">
      <td className="text-muted-foreground py-1 pr-3 align-top">{nombre}</td>
      <td className="py-1 align-top">{children}</td>
    </tr>
  );
}

function Contenido({ resultado, avisar, corregir, alCerrar, hide }: Props) {
  const inicial = aniosYMeses(resultado.edadOseaMeses);
  const [anios, setAnios] = useState(String(inicial.anios));
  const [meses, setMeses] = useState(String(inicial.meses));
  const [guardada, setGuardada] = useState<number | null>(null); // la última edad que quedó guardada
  const [enviando, setEnviando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Al cerrarse el cuadro, por el botón, con Esc o porque otra medición lo reemplaza.
  const cerrar = useRef(alCerrar);
  cerrar.current = alCerrar;
  useEffect(() => () => cerrar.current?.(), []);

  const edadIa = inicial.anios * 12 + inicial.meses;
  const valor = mesesCorreccion(anios, meses); // null mientras el campo no sea una edad
  const corregida = valor !== null && valor !== edadIa;
  const incertidumbre =
    resultado.incertidumbreMeses === null ? null : Math.round(resultado.incertidumbreMeses);
  // Sin corrección, la diferencia es la del servicio; con corrección, se recalcula con el valor del campo.
  const diferencia =
    valor === null ? null : diferenciaConCronologica(resultado, corregida ? valor : null);
  const dosDe = resultado.dosDeMeses === null ? null : Math.round(resultado.dosDeMeses);
  const informe =
    valor === null
      ? ''
      : textoInforme(valor, {
          edadCronologica: resultado.edadCronologica,
          dosDeMeses: resultado.dosDeMeses,
        });
  const sinGuardar =
    valor !== null && valor !== guardada && (valor !== edadIa || guardada !== null);

  const cambiar = (poner: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    poner(e.target.value.replace(/\D/g, '').slice(0, 2));
    setCopiado(false);
  };

  const confirmar = async () => {
    if (valor === null || enviando) {
      return;
    }
    setEnviando(true);
    const ok = await corregir(valor);
    setEnviando(false);
    if (!ok) {
      avisar(
        'error',
        'No se pudo guardar la corrección. El valor del campo se copia igual en el informe.'
      );
      return;
    }
    setGuardada(valor);
    avisar(
      'success',
      valor === edadIa
        ? 'Edad ósea confirmada: sirve para entrenar la IA.'
        : `Corrección guardada (${textoEdad(valor)}): sirve para entrenar la IA.`
    );
  };

  const copiar = async () => {
    if (!informe) {
      return;
    }
    const como = await copiarInforme({ informe, informeHtml: '' });
    if (!como) {
      avisar('error', 'El navegador no permitió copiar. Selecciona el texto y cópialo a mano.');
      return;
    }
    setCopiado(true);
    avisar('success', 'Pre-informe copiado: pégalo en el RIS y revísalo antes de firmar.');
  };

  return (
    <div className="text-foreground flex w-full min-w-0 flex-col gap-3 text-sm">
      {/* El aviso va fuera del área que se desplaza: se lee siempre, igual que los botones. */}
      <div
        className="rounded border border-yellow-500/70 bg-yellow-500/10 px-3 py-2"
        role="note"
        data-cy="edadosea-preinforme"
      >
        <div className="font-semibold uppercase tracking-wide">{AVISO_PREINFORME.titulo}</div>
        <div className="font-semibold">{AVISO_PREINFORME.caracter}</div>
        <p className="text-muted-foreground mt-1 text-xs leading-5">{AVISO_PREINFORME.detalle}</p>
      </div>

      {/* Lo que puede crecer va en un área con tope de alto: el aviso y los botones quedan siempre a la vista. */}
      <div className="flex max-h-[calc(100vh-23rem)] flex-col gap-3 overflow-y-auto pr-1">
        <section data-cy="edadosea-estimacion">
          <div className="text-muted-foreground">Edad ósea estimada por la IA</div>
          <div className="text-xl font-semibold">{textoEdad(resultado.edadOseaMeses)}</div>
          {incertidumbre !== null && (
            <div className="text-muted-foreground">
              Incertidumbre: ± {incertidumbre} {incertidumbre === 1 ? 'mes' : 'meses'}
            </div>
          )}
        </section>

        <table
          className="w-full"
          data-cy="edadosea-datos"
        >
          <tbody>
            {resultado.sexo && <Fila nombre="Sexo">{SEXO[resultado.sexo]}</Fila>}
            {resultado.lamina && <Fila nombre="Lámina más cercana">{resultado.lamina}</Fila>}
            <Fila nombre="Edad cronológica">
              {resultado.edadCronologica || (
                <span className="text-muted-foreground">sin dato en el estudio</span>
              )}
            </Fila>
            {resultado.edadCronologicaMeses !== null && (
              <Fila nombre="Diferencia (ósea − cronológica)">
                {diferencia === null ? (
                  '—'
                ) : (
                  <span data-cy="edadosea-diferencia">
                    {textoDiferencia(diferencia.meses)}
                    {diferencia.de !== null && ` (${textoDe(diferencia.de)})`}
                  </span>
                )}
                {corregida && (
                  <span className="text-muted-foreground"> con el valor del campo</span>
                )}
              </Fila>
            )}
            {dosDe !== null && (
              <Fila nombre="2 DE para la edad">
                {dosDe} {dosDe === 1 ? 'mes' : 'meses'}
              </Fila>
            )}
          </tbody>
        </table>

        {resultado.probables.length > 0 && (
          <section data-cy="edadosea-probables">
            <div className="mb-1">
              <span className="font-semibold">Láminas más probables</span>
              {resultado.probablesAproximadas && (
                <span
                  className="text-muted-foreground"
                  title="Aproximadas con el error de validación del modelo"
                >
                  {' '}
                  (aprox.)
                </span>
              )}
            </div>
            <table className="w-full">
              <tbody>
                {resultado.probables.map((p, i) => (
                  <tr
                    key={i}
                    className="border-input border-b last:border-b-0"
                  >
                    <td className="py-1 pr-3">{p.lamina}</td>
                    <td className="py-1 text-right">{textoPorcentaje(p.probabilidad)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {resultado.avisos.length > 0 && (
          <div
            className="rounded border border-orange-500/60 bg-orange-500/10 px-3 py-2"
            data-cy="edadosea-avisos"
          >
            <div className="mb-1 font-semibold">Avisos</div>
            <ul className="list-disc space-y-1 pl-5">
              {resultado.avisos.map((aviso, i) => (
                <li key={i}>{aviso}</li>
              ))}
            </ul>
          </div>
        )}

        {resultado.advertencia && (
          <p
            className="text-muted-foreground text-xs leading-5"
            data-cy="edadosea-advertencia"
          >
            {resultado.advertencia}
          </p>
        )}

        <section className="border-input rounded border px-3 py-2">
          <div className="mb-2 font-semibold">Edad ósea para el informe</div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="text"
              inputMode="numeric"
              className="w-14 text-center"
              value={anios}
              onChange={cambiar(setAnios)}
              aria-label="Años de edad ósea"
              data-cy="edadosea-anios"
            />
            <span>años</span>
            <Input
              type="text"
              inputMode="numeric"
              className="w-14 text-center"
              value={meses}
              onChange={cambiar(setMeses)}
              aria-label="Meses de edad ósea"
              data-cy="edadosea-meses"
            />
            <span>meses</span>
            <Button
              variant="secondary"
              onClick={confirmar}
              disabled={valor === null || enviando || valor === guardada}
              dataCY="edadosea-confirmar"
            >
              {enviando
                ? 'Guardando…'
                : valor !== null && valor === guardada
                  ? 'Guardada'
                  : 'Confirmar'}
            </Button>
          </div>
          <p
            className={`mt-2 text-xs ${valor === null || sinGuardar ? 'text-orange-500' : 'text-muted-foreground'}`}
            data-cy="edadosea-estado"
          >
            {valor === null
              ? 'Escribe la edad en años (0 a 20) y meses (0 a 11).'
              : sinGuardar
                ? 'Sin confirmar: «Confirmar» guarda tu valor para entrenar la IA.'
                : valor === guardada
                  ? 'Tu valor quedó guardado.'
                  : 'Corrige el valor si hace falta. «Confirmar» lo guarda para entrenar la IA.'}
          </p>
        </section>

        {informe && (
          <section>
            <div className="text-muted-foreground mb-1 text-xs">
              Texto del pre-informe, con el valor del campo:
            </div>
            <pre
              className="bg-background whitespace-pre-wrap rounded p-3 font-sans text-xs leading-5"
              data-cy="edadosea-informe"
            >
              {informe}
            </pre>
          </section>
        )}

        {(resultado.modelo || resultado.licencia) && (
          <p className="text-muted-foreground text-xs">
            {[
              resultado.modelo && `Modelo: ${resultado.modelo}`,
              resultado.licencia && `Licencia: ${resultado.licencia}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          variant="ghost"
          onClick={hide}
        >
          Cerrar
        </Button>
        <Button
          onClick={copiar}
          disabled={!informe}
          dataCY="edadosea-copiar"
        >
          {copiado ? 'Copiado' : 'Copiar pre-informe'}
        </Button>
      </div>
    </div>
  );
}

export function CuadroEdadOsea(props: Props) {
  return (
    <Contenido
      key={props.medicion}
      {...props}
    />
  );
}

export default CuadroEdadOsea;
