/**
 * El motor que cambia los íconos del visor por nombre.
 *
 * El registro `Icons` de ui-next guarda cada ícono dos veces: con el nombre en
 * kebab-case (`tool-angle`), que es el que usan las barras de herramientas, y
 * en PascalCase (`ToolAngle`), que es el que usa el código que lo importa por
 * nombre. Para que el visor entero cambie de mano hay que pisar las dos.
 *
 * No usa `Icons.addIcon`: ese método avisa «Replacing icon» por consola en
 * cada ícono que pisa, y acá se pisan decenas.
 *
 * JS puro, sin React ni imports, para poder probarlo con `node --test`.
 */

/**
 * `tool-angle` → `ToolAngle`.
 *
 * @param {string} nombre
 * @returns {string}
 */
export function aliasPascal(nombre) {
  return nombre
    .split('-')
    .map(parte => parte.charAt(0).toUpperCase() + parte.slice(1))
    .join('');
}

const tiene = (objeto, clave) => Object.prototype.hasOwnProperty.call(objeto, clave);

/**
 * Pone cada componente de `reemplazos` en `Icons`, bajo su nombre y bajo su
 * alias Pascal (o el de `irregulares`, para los que no siguen la regla). Sólo
 * pisa claves que el registro ya tiene: un nombre mal escrito o un ícono que
 * esta versión de OHIF ya no trae no crea nada.
 *
 * @param {Record<string, unknown>} Icons el registro de ui-next
 * @param {Record<string, unknown>} reemplazos nombre kebab → componente nuevo
 * @param {Record<string, string>} [irregulares] nombre kebab → alias que no es el Pascal de siempre
 * @returns {string[]} las claves que escribió, en el orden en que las escribió
 */
export function aplicarIconos(Icons, reemplazos, irregulares = {}) {
  const escritas = [];

  Object.keys(reemplazos).forEach(nombre => {
    const alias = irregulares[nombre] ?? aliasPascal(nombre);

    // Un `Set` porque hay nombres que ya son su propio alias (`Undo`).
    new Set([nombre, alias]).forEach(clave => {
      if (tiene(Icons, clave)) {
        Icons[clave] = reemplazos[nombre];
        escritas.push(clave);
      }
    });
  });

  return escritas;
}

/**
 * Pone en `Icons` los íconos que OHIF no trae y que otra extensión pide por
 * nombre (`tool-angle-ia`, el de «Medir IA»). A diferencia de `aplicarIconos`,
 * escribe aunque la clave no exista; y si ya existe, la pisa sin avisar: es lo
 * que deja toth-ia, si se registra antes, para que el botón nunca quede en
 * «Missing Icon» cuando esta extensión no está.
 *
 * Una sola clave por ícono: nadie los pide por el alias Pascal.
 *
 * @param {Record<string, unknown>} Icons el registro de ui-next
 * @param {Record<string, unknown>} nuevos nombre kebab → componente
 * @returns {string[]} las claves que escribió, en el orden en que las escribió
 */
export function agregarIconos(Icons, nuevos) {
  return Object.keys(nuevos).map(nombre => {
    Icons[nombre] = nuevos[nombre];
    return nombre;
  });
}
