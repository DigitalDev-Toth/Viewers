/**
 * La marca cui.date del visor: hoja de estilos y assets.
 *
 *   node --test toth/cuidate-theme.test.mjs
 *
 * El tema vive en `platform/app/public/cuidate/theme.css` y lo carga
 * `config/toth.js`. No hay forma de probar el aspecto sin mirar la pantalla,
 * pero sí lo que no puede romperse: los valores de la paleta del sistema de
 * diseño v3, que el lienzo de la imagen siga negro, que el encabezado sea
 * morado y que ningún par de colores de texto baje del contraste AA.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PUBLICO = path.join(AQUI, '..', 'platform', 'app', 'public');
const CSS = fs.readFileSync(path.join(PUBLICO, 'cuidate', 'theme.css'), 'utf8');

// ── lectura de la hoja ──────────────────────────────────────────────────────

/** Las variables que declara el bloque `:root:root { … }`. */
function leerVariables() {
  const bloque = CSS.match(/:root:root\s*\{([^}]*)\}/);
  assert.ok(bloque, 'theme.css debe abrir un bloque :root:root');
  const variables = new Map();
  for (const [, nombre, valor] of bloque[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    variables.set(nombre, valor.trim());
  }
  return variables;
}

/** Las reglas simples `selector { cuerpo }` de la hoja. */
function leerReglas() {
  return [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, cuerpo]) => ({
    selector: selector.trim(),
    cuerpo,
  }));
}

// ── color ───────────────────────────────────────────────────────────────────

/** "266 9% 85%" → [r, g, b] en 0-255. */
function hslARgb(triplete) {
  const [h, s, l] = triplete.replace(/%/g, '').split(/\s+/).map(Number);
  const sat = s / 100;
  const luz = l / 100;
  const k = n => (n + h / 30) % 12;
  const a = sat * Math.min(luz, 1 - luz);
  const f = n => luz - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map(v => Math.round(v * 255));
}

function hexARgb(hex) {
  const limpio = hex.replace('#', '');
  return [0, 2, 4].map(i => parseInt(limpio.slice(i, i + 2), 16));
}

function luminancia([r, g, b]) {
  const [rr, gg, bb] = [r, g, b].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
}

function contraste(a, b) {
  const [la, lb] = [luminancia(a), luminancia(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ── la paleta ───────────────────────────────────────────────────────────────

const PALETA = {
  background: '0 0% 0%',
  foreground: '266 9% 85%',
  'card-foreground': '266 9% 85%',
  'popover-foreground': '266 9% 85%',
  'accent-foreground': '266 9% 85%',
  'secondary-foreground': '266 9% 85%',
  card: '264 9% 11%',
  popover: '264 9% 11%',
  muted: '264 9% 11%',
  'muted-foreground': '267 5% 61%',
  border: '262 9% 18%',
  secondary: '262 9% 18%',
  accent: '266 9% 15%',
  input: '256 7% 30%',
  primary: '181 73% 66%',
  ring: '181 73% 66%',
  highlight: '181 73% 66%',
  // El texto de las esquinas de cada imagen (fecha, serie, orientación) usa
  // los neutros: en OHIF salen azulados y en el visor del v3 son grises.
  'neutral-light': '266 9% 85%',
  neutral: '267 5% 61%',
  'neutral-dark': '262 9% 18%',
  'primary-foreground': '185 66% 12%',
  destructive: '4 100% 65%',
  'destructive-foreground': '7 71% 10%',
  'success-bg': '#12301F',
  'success-border': '#2C6B48',
  'success-text': '#5CD49A',
  'info-bg': '#102638',
  'info-border': '#2A5580',
  'info-text': '#7FB6F0',
  'warning-bg': '#33260A',
  'warning-border': '#6B5216',
  'warning-text': '#F2C055',
  'error-bg': '#3A1512',
  'error-border': '#7A2D24',
  'error-text': '#FF8A7A',
};

test('theme.css declara la paleta del visor v3', () => {
  const variables = leerVariables();
  for (const [nombre, esperado] of Object.entries(PALETA)) {
    assert.equal(
      variables.get(nombre)?.toLowerCase(),
      esperado.toLowerCase(),
      `--${nombre} debe valer ${esperado}`
    );
  }
});

test('theme.css no toca el lienzo ni las anotaciones', () => {
  assert.doesNotMatch(CSS, /cornerstone/i, 'la hoja no debe mencionar cornerstone');
  assert.equal(leerVariables().get('background'), '0 0% 0%');
});

test('el encabezado es morado', () => {
  const reglas = leerReglas().filter(r => r.selector.includes('.bg-popover'));
  assert.ok(
    reglas.some(r => /#4E1581/i.test(r.cuerpo)),
    'una regla de .bg-popover debe pintar #4E1581'
  );
  assert.ok(
    reglas.some(r => /#5C2B93/i.test(r.cuerpo)),
    'una regla de .bg-popover debe pintar #5C2B93 al pasar el mouse'
  );
});

test('los botones del encabezado no se ponen negros al pasar el mouse', () => {
  // Los botones de la barra usan `hover:bg-background` (negro) o `hover:bg-muted`
  // (gris del panel): sobre el morado se verían como un hueco.
  const selectores = leerReglas()
    .filter(r => /#5C2B93/i.test(r.cuerpo))
    .map(r => r.selector)
    .join(' ');
  assert.match(selectores, /hover\\:bg-background/);
  assert.match(selectores, /hover\\:bg-muted/);
});

test('el tooltip y los toggles llevan texto claro, no el de los botones aqua', () => {
  // `--primary-foreground` es oscuro para que el texto se lea sobre el aqua
  // (botón, casilla, día elegido). El tooltip y los toggles, en cambio, usan
  // `text-primary-foreground` sobre superficies oscuras: ahí tiene que volver
  // a ser el texto claro.
  const reglas = leerReglas();
  const claro = selector =>
    reglas.some(r => r.selector.includes(selector) && /hsl\(var\(--foreground\)/.test(r.cuerpo));
  assert.ok(claro('.text-primary-foreground.bg-muted'), 'el tooltip necesita texto claro');
  assert.ok(claro('.text-primary-foreground\\/80'), 'el toggle en reposo necesita texto claro');
  assert.ok(claro('.hover\\:text-primary-foreground:hover'), 'el toggle con el mouse encima');
});

test('los toasts de Sonner usan los colores de estado del v3', () => {
  // Sonner declara sus propios colores de estado en el elemento del toaster, así
  // que los de :root no le llegan: hace falta una regla sobre el propio toaster.
  const regla = leerReglas().find(r => r.selector.includes('[data-sonner-toaster]'));
  assert.ok(regla, 'hace falta una regla para [data-sonner-toaster]');

  const estados = Object.entries(PALETA).filter(([nombre]) =>
    /^(success|info|warning|error)-/.test(nombre)
  );
  assert.equal(estados.length, 12);
  for (const [nombre, valor] of estados) {
    assert.ok(
      regla.cuerpo.toLowerCase().includes(`--${nombre}: ${valor.toLowerCase()}`),
      `la regla de Sonner debe declarar --${nombre}: ${valor}`
    );
  }
});

test('la caja «Requieren validación médica» del borrador DXA se tiñe con el azul de información', () => {
  // La extensión toth-ia pinta esa caja con `border-sky-500/60 bg-sky-500/10`,
  // pero la paleta de OHIF no trae `sky`: sin reglas propias la caja sale sin
  // tinte y con el borde casi blanco del reset, a diferencia de sus hermanas
  // (roja, naranja, amarilla), que llevan el borde al 60 % y el fondo al 10 %.
  const reglas = leerReglas();
  const color = (selector, propiedad) => {
    const regla = reglas.find(r => r.selector.includes(selector));
    assert.ok(regla, `hace falta una regla para ${selector}`);
    const rgba = new RegExp(
      `${propiedad}\\s*:\\s*rgba\\(\\s*(\\d+),\\s*(\\d+),\\s*(\\d+),\\s*([\\d.]+)\\s*\\)`
    );
    const m = regla.cuerpo.match(rgba);
    assert.ok(m, `${selector} debe dar ${propiedad}: rgba(...)`);
    return { rgb: m.slice(1, 4).map(Number), alfa: Number(m[4]) };
  };

  const borde = color('.border-sky-500\\/60', 'border-color');
  const fondo = color('.bg-sky-500\\/10', 'background-color');
  const info = hexARgb(PALETA['info-text']);
  assert.deepEqual(borde.rgb, info, 'el borde lleva el azul de información (#7FB6F0)');
  assert.deepEqual(fondo.rgb, info, 'el fondo lleva el azul de información (#7FB6F0)');
  assert.equal(borde.alfa, 0.6);
  assert.equal(fondo.alfa, 0.1);

  // El borde se ve sobre el panel: 3:1 es el mínimo de AA para lo que no es texto.
  const panel = hslARgb(PALETA.card);
  const mezcla = borde.rgb.map((c, i) => Math.round(c * borde.alfa + panel[i] * (1 - borde.alfa)));
  assert.ok(contraste(mezcla, panel) >= 3, 'el borde azul debe llegar a 3:1 sobre el panel');
});

test('la leyenda «Powered by OHIF» se esconde en ventanas angostas', () => {
  // El encabezado centra la barra de herramientas, que con «Medir IA» mide unos
  // 480 px: empieza en (ancho − 480) / 2, y la leyenda termina hacia los 283 px.
  // Por debajo de unos 1100 px se pisarían, así que la hoja la esconde antes y
  // deja margen. El corte tiene que caer entre 1100 y 1400.
  const m = CSS.match(
    /@media\s*\(\s*max-width:\s*(\d+)px\s*\)\s*\{\s*[^{}]*\.cuidate-powered\s*\{([^{}]*)\}\s*\}/
  );
  assert.ok(m, 'hace falta un @media (max-width: …px) que esconda .cuidate-powered');
  assert.match(m[2], /display:\s*none/);
  const ancho = Number(m[1]);
  assert.ok(ancho >= 1100 && ancho <= 1400, `el corte es ${ancho}px: debe estar entre 1100 y 1400`);
});

test('contraste AA en los pares de la paleta', () => {
  const v = leerVariables();
  const hsl = nombre => hslARgb(v.get(nombre));

  const pares = [
    ['foreground / background', hsl('foreground'), hsl('background')],
    ['foreground / card', hsl('foreground'), hsl('card')],
    ['foreground / accent', hsl('foreground'), hsl('accent')],
    ['muted-foreground / card', hsl('muted-foreground'), hsl('card')],
    ['muted-foreground / popover', hsl('muted-foreground'), hsl('popover')],
    ['primary / background', hsl('primary'), hsl('background')],
    ['primary / card', hsl('primary'), hsl('card')],
    ['primary-foreground / primary', hsl('primary-foreground'), hsl('primary')],
    ['destructive-foreground / destructive', hsl('destructive-foreground'), hsl('destructive')],
    ['blanco / encabezado', hexARgb('#FFFFFF'), hexARgb('#4E1581')],
    ['texto tenue / encabezado', hexARgb('#D5BCEE'), hexARgb('#4E1581')],
    ['icono aqua / encabezado', hsl('primary'), hexARgb('#4E1581')],
    ['éxito / fondo', hexARgb(v.get('success-text')), hexARgb(v.get('success-bg'))],
    ['info / fondo', hexARgb(v.get('info-text')), hexARgb(v.get('info-bg'))],
    ['aviso / fondo', hexARgb(v.get('warning-text')), hexARgb(v.get('warning-bg'))],
    ['error / fondo', hexARgb(v.get('error-text')), hexARgb(v.get('error-bg'))],
  ];

  for (const [nombre, texto, fondo] of pares) {
    const razon = contraste(texto, fondo);
    assert.ok(razon >= 4.5, `${nombre}: contraste ${razon.toFixed(2)}:1, el mínimo es 4.5:1`);
  }
});

// ── los assets ──────────────────────────────────────────────────────────────

/** Ancho y alto de un PNG, leídos de la cabecera IHDR. */
function medirPng(archivo) {
  const bytes = fs.readFileSync(path.join(PUBLICO, 'cuidate', archivo));
  assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', `${archivo} no es un PNG`);
  return { ancho: bytes.readUInt32BE(16), alto: bytes.readUInt32BE(20) };
}

test('los assets de marca existen con el tamaño esperado', () => {
  assert.deepEqual(medirPng('logo-white.png'), { ancho: 262, alto: 56 });
  assert.deepEqual(medirPng('favicon-32.png'), { ancho: 32, alto: 32 });
  assert.deepEqual(medirPng('favicon-180.png'), { ancho: 180, alto: 180 });
});

// ── config/toth.js: la marca en el documento ────────────────────────────────

const TOTH = fs.readFileSync(path.join(PUBLICO, 'config', 'toth.js'), 'utf8');

/**
 * Un `window` con lo justo para correr `config/toth.js` y ver qué le hizo al
 * documento: lo que quedó en <head>, el título y los íconos que reemplazó.
 * Con `sinDocumento` la ventana no tiene documento, como en un entorno raro.
 */
function contextoMarca({ publicUrl, sinDocumento = false } = {}) {
  const enHead = [];
  const nodoViejo = rel => ({
    rel,
    removido: false,
    remove() {
      this.removido = true;
    },
  });
  const iconosViejos = [nodoViejo('icon'), nodoViejo('apple-touch-icon')];

  const documento = {
    title: 'OHIF Viewer',
    head: { appendChild: nodo => enHead.push(nodo) },
    body: { appendChild: () => {} },
    createElement: () => ({ style: {} }),
    getElementById: id => enHead.find(nodo => nodo.id === id) ?? null,
    querySelectorAll: () => iconosViejos,
    addEventListener: () => {},
  };

  const window = {
    PUBLIC_URL: publicUrl,
    document: sinDocumento ? undefined : documento,
    screen: { isExtended: false },
    localStorage: { getItem: () => null, setItem: () => {} },
    location: { href: 'https://ohif.cui.date/viewer', reload: () => {} },
    history: { replaceState: () => {} },
    opener: null,
    screenLeft: 0,
    screenTop: 0,
    setTimeout: () => {},
  };

  const sandbox = {
    window,
    console: { warn: () => {}, info: () => {}, log: () => {} },
    navigator: { permissions: { query: async () => ({ state: 'denied' }) } },
    URL,
    URLSearchParams,
  };
  vm.createContext(sandbox);
  vm.runInContext(TOTH, sandbox);
  return { window, enHead, iconosViejos };
}

/** Un React de mentira: `createElement` devuelve el tipo, las propiedades y los hijos. */
const REACT = { createElement: (type, props, ...hijos) => ({ type, props, hijos }) };

/** La imagen del logo, venga donde venga en el árbol que arma `createLogoComponentFn`. */
function imagenDelLogo(nodo) {
  if (!nodo || typeof nodo !== 'object') {
    return undefined;
  }
  if (nodo.type === 'img') {
    return nodo;
  }
  for (const hijo of nodo.hijos ?? []) {
    const hallada = imagenDelLogo(hijo);
    if (hallada) {
      return hallada;
    }
  }
  return undefined;
}

test('toth.js instala la hoja de estilos, el título y los íconos', async () => {
  const { window, enHead, iconosViejos } = contextoMarca();
  await window.config({});

  const hojas = enHead.filter(nodo => nodo.id === 'cuidate-theme');
  assert.equal(hojas.length, 1);
  assert.equal(hojas[0].rel, 'stylesheet');
  assert.ok(hojas[0].href.endsWith('cuidate/theme.css'), hojas[0].href);

  assert.equal(window.document.title, 'Visor cui.date');

  assert.ok(
    iconosViejos.every(nodo => nodo.removido),
    'los íconos de OHIF deben salir'
  );
  const icono = enHead.find(nodo => nodo.rel === 'icon');
  const apple = enHead.find(nodo => nodo.rel === 'apple-touch-icon');
  assert.ok(icono.href.endsWith('cuidate/favicon-32.png'), icono?.href);
  assert.ok(apple.href.endsWith('cuidate/favicon-180.png'), apple?.href);
});

test('una segunda ventana no duplica el link ni los íconos', async () => {
  const { window, enHead } = contextoMarca();
  await window.config({});
  await window.config({});

  assert.equal(enHead.filter(nodo => nodo.id === 'cuidate-theme').length, 1);
  assert.equal(enHead.filter(nodo => nodo.rel === 'icon').length, 1);
});

test('whiteLabeling devuelve el logo blanco', async () => {
  const { window } = contextoMarca();
  const config = await window.config({});

  const imagen = imagenDelLogo(config.whiteLabeling.createLogoComponentFn(REACT));
  assert.ok(imagen, 'el logo lleva la imagen');
  assert.ok(imagen.props.src.endsWith('cuidate/logo-white.png'), imagen.props.src);
  assert.equal(imagen.props.alt, 'cui.date');
});

test('al lado del logo dice «Powered by OHIF», con texto que se lee sobre el morado', async () => {
  // OHIF es MIT y es la base del visor: se le da el crédito junto a la marca. El
  // logo es una fila (imagen y, después, la leyenda) y no un `<a>`: el encabezado
  // ya lo envuelve en el botón de volver, y un enlace dentro de otro no es HTML válido.
  const { window } = contextoMarca();
  const config = await window.config({});
  const logo = config.whiteLabeling.createLogoComponentFn(REACT);

  assert.equal(logo.props.style.display, 'flex', 'imagen y leyenda van en una fila');
  assert.equal(logo.props.style.alignItems, 'center', 'centradas una con otra');
  const [imagen, leyenda] = logo.hijos;
  assert.equal(imagen.type, 'img', 'la imagen va primero');
  assert.deepEqual(leyenda.hijos, ['Powered by OHIF'], 'la leyenda va después de la imagen');
  assert.equal(
    leyenda.props.className,
    'cuidate-powered',
    'la hoja puede esconderla si falta sitio'
  );

  // El mismo mínimo AA de texto normal que el resto de la paleta, sobre el morado del encabezado.
  const razon = contraste(hexARgb(leyenda.props.style.color), hexARgb('#4E1581'));
  assert.ok(razon >= 4.5, `la leyenda: contraste ${razon.toFixed(2)}:1, el mínimo es 4.5:1`);
});

test('si el logo no carga, queda el texto cui.date y la leyenda sigue', async () => {
  const { window } = contextoMarca();
  const config = await window.config({});
  const logo = config.whiteLabeling.createLogoComponentFn(REACT);

  const reemplazos = [];
  imagenDelLogo(logo).props.onError({
    currentTarget: { replaceWith: nodo => reemplazos.push(nodo) },
  });
  assert.equal(reemplazos.length, 1);
  assert.equal(reemplazos[0].textContent, 'cui.date');
  assert.deepEqual(logo.hijos[1].hijos, ['Powered by OHIF']);
});

test('el prefijo respeta PUBLIC_URL', async () => {
  const { window, enHead } = contextoMarca({ publicUrl: '/visor/' });
  const config = await window.config({});

  const hoja = enHead.find(nodo => nodo.id === 'cuidate-theme');
  assert.equal(hoja.href, '/visor/cuidate/theme.css');
  const imagen = imagenDelLogo(config.whiteLabeling.createLogoComponentFn(REACT));
  assert.equal(imagen.props.src, '/visor/cuidate/logo-white.png');
});

test('sin documento el visor arranca igual, con su logo', async () => {
  const { window } = contextoMarca({ sinDocumento: true });
  const config = await window.config({});

  assert.equal(config.name, 'config/toth.js');
  assert.ok(imagenDelLogo(config.whiteLabeling.createLogoComponentFn(REACT)));
});
