/**
 * El pedido de una medición al servidor del visor, sin lanzar: `respuesta` es
 * null si no se pudo contactar, y `cuerpo` si no vino JSON. Aparte para poder
 * pedir dos mediciones a la vez (una placa alta puede ser una columna o una
 * pierna) y decidir después cuál se dibuja.
 */
export type Pedido = { respuesta: Response | null; cuerpo: any };

export async function pedir(url: string): Promise<Pedido> {
  try {
    const respuesta = await fetch(url, { credentials: 'same-origin' });
    return { respuesta, cuerpo: await respuesta.json().catch(() => null) };
  } catch {
    return { respuesta: null, cuerpo: null };
  }
}
