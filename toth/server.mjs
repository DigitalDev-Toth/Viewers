/**
 * Servidor de producción: estáticos de OHIF + proxy al relay, en un origen.
 *
 * El visor es una SPA estática, pero no puede hablar con el relay por su
 * cuenta: el RELAY_REQUEST_TOKEN es una credencial de infraestructura
 * compartida y en el navegador quedaría a la vista de cualquiera con las
 * devtools. Acá vive sólo en el entorno del contenedor (Secret Manager).
 *
 * Servir ambas cosas desde el mismo origen tiene un segundo beneficio: no hay
 * CORS que configurar en el relay, ni preflights por cada imagen.
 *
 *   /open?token= → canjea el enlace firmado por una cookie y abre el estudio
 *   /api/ia/caderas → «Medir IA» (ia-caderas.mjs), con la misma compuerta
 *   /api/ia/caderas/correccion → las correcciones del radiólogo, ídem
 *   /api/ia/pierna, /api/ia/pierna/correccion → lo mismo en una
 *                  telerradiografía de EEII (ia-pierna.mjs)
 *   /api/ia/columna, /api/ia/columna/correccion → lo mismo en una placa de
 *                  columna completa (ia-columna.mjs)
 *   /api/ia/dxa → el borrador del informe de una densitometría (ia-dxa.mjs)
 *   /api/ia/mama → densidad, hallazgos y lo nuevo respecto de la previa en
 *                  una mamografía (ia-mama.mjs)
 *   /api/ia/edadosea, /api/ia/edadosea/correccion → la edad ósea en una RX de
 *                  carpo y mano (ia-edadosea.mjs)
 *   /api/ia/cartilago → la máscara de cartílago de rodilla que dibuja el
 *                  radiólogo, hacia el servicio que la guarda (ia-cartilago.mjs)
 *   /api/*       → relay (con el token), sólo con cookie válida y sólo con
 *                  los parámetros que la ruta conoce (api-gate.mjs); con un
 *                  enlace para compartir, además, sólo imágenes de su estudio
 *                  (instancias.mjs)
 *   /*           → dist/, con fallback a index.html para las rutas de la SPA
 *
 * La autorización es la misma de Mirror: un JWT `scope=view` atado a
 * (client, study_iuid) que se canjea por una cookie httpOnly. Que sea cookie
 * y no cabecera es lo que hace que el visor no necesite cambio alguno — el
 * navegador la adjunta sola en las cientos de peticiones de imagen — y que el
 * JavaScript de la página nunca pueda leer el token.
 *
 * Variables:
 *   RELAY_REQUEST_TOKEN  (obligatoria)  token del relay
 *   MIRROR_LINK_SECRET   (obligatoria)  firma de los enlaces; o
 *   MIRROR_LINK_SECRETS  lista separada por comas, para rotar
 *   RELAY_BASE           https://relay.cui.date
 *   PUBLIC_ORIGIN        origen público, p.ej. https://ohif.cui.date
 *   DIST_DIR             ./dist
 *   PORT                 8080 (Cloud Run lo inyecta)
 *   IA_CADERAS_URL       servicio de «Medir IA»; sin ella, /api/ia/caderas da 503
 *   IA_CADERAS_TOKEN     su Bearer (ver ia-caderas.mjs)
 *   IA_PIERNA_URL        ídem para /api/ia/pierna (ver ia-pierna.mjs)
 *   IA_PIERNA_TOKEN      su Bearer
 *   IA_COLUMNA_URL       ídem para /api/ia/columna (ver ia-columna.mjs)
 *   IA_COLUMNA_TOKEN     su Bearer
 *   IA_DXA_URL           ídem para /api/ia/dxa (ver ia-dxa.mjs)
 *   IA_DXA_TOKEN         su Bearer
 *   IA_MAMA_URL          ídem para /api/ia/mama (ver ia-mama.mjs)
 *   IA_MAMA_TOKEN        su Bearer
 *   IA_EDADOSEA_URL      ídem para /api/ia/edadosea (ver ia-edadosea.mjs)
 *   IA_EDADOSEA_TOKEN    su Bearer
 *   IA_CARTILAGO_URL     ídem para /api/ia/cartilago (ver ia-cartilago.mjs)
 *   IA_CARTILAGO_TOKEN   su Bearer
 */

import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

import {
  COOKIE_NAME,
  STUDY_IUID_RE,
  buildCookie,
  linkSecrets,
  parseCookies,
  requestIsHttps,
  verifyLinkToken,
} from './link-token.mjs';
import { authorizeApiRequest, paramsForRelay } from './api-gate.mjs';
import { crearRegistroDeEstudios, instanciasPedidas } from './instancias.mjs';
import {
  configIa,
  enviarJson,
  guardarCorreccion,
  leerCuerpo,
  medirCaderas,
  parseCorreccion,
  parsePedido,
} from './ia-caderas.mjs';
import {
  compartirBajadas,
  configIaColumna,
  medirColumna,
  parseCorreccionColumna,
  parsePedidoColumna,
} from './ia-columna.mjs';
import {
  MASCARA_MAX_BYTES,
  autorizaAnotar,
  configIaCartilago,
  parseCuerpoCartilago,
  parsePedidoCartilago,
  pedirCartilago,
} from './ia-cartilago.mjs';
import { configIaDxa, informarDxa, parsePedidoDxa } from './ia-dxa.mjs';
import {
  configIaEdadOsea,
  medirEdadOsea,
  parseCorreccionEdadOsea,
  parsePedidoEdadOsea,
} from './ia-edadosea.mjs';
import { analizarMama, configIaMama, parsePedidoMama } from './ia-mama.mjs';
import {
  configIaPierna,
  medirPierna,
  parseCorreccionPierna,
  parsePedidoPierna,
} from './ia-pierna.mjs';

const PORT = Number(process.env.PORT ?? 8080);
const RELAY = new URL(process.env.RELAY_BASE ?? 'https://relay.cui.date');
const TOKEN = process.env.RELAY_REQUEST_TOKEN ?? '';
const DIST = process.env.DIST_DIR ?? './dist';
const PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN ?? '';

const upstreamModule = RELAY.protocol === 'http:' ? http : https;
const upstreamPort = RELAY.port || (RELAY.protocol === 'http:' ? 80 : 443);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

if (!TOKEN) {
  console.error('Falta RELAY_REQUEST_TOKEN — el relay responde 401 sin él.');
  process.exit(1);
}

if (!linkSecrets().length) {
  // Arrancar sin secreto dejaría el visor abierto a cualquiera con la URL, con
  // el token del relay puesto por el servidor. Preferimos no arrancar.
  console.error('Falta MIRROR_LINK_SECRET(S) — sin él no hay forma de autorizar a nadie.');
  process.exit(1);
}

function denied(res, status, mensaje) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: mensaje }));
}

// Las imágenes que puede pedir un enlace para compartir (instancias.mjs).
const estudios = crearRegistroDeEstudios({ bajarManifiesto });

async function bajarManifiesto(client, studyUID) {
  const url = new URL(`/study/${encodeURIComponent(studyUID)}`, RELAY.origin);
  url.search = new URLSearchParams({ client, format: 'ohif' }).toString();
  const r = await fetch(url, {
    headers: { authorization: `Bearer ${TOKEN}` },
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) {
    throw new Error(`manifiesto de ${studyUID}: ${r.status}`);
  }
  return r.json();
}

// Un manifiesto más grande que esto pasa igual al visor, pero no se guarda.
const MAX_MANIFIESTO = 32 * 1024 * 1024;

function claimsFor(req) {
  const cookies = parseCookies(req.headers.cookie);
  return verifyLinkToken(cookies[COOKIE_NAME]);
}

function aviso(res, status, titulo, detalle) {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(
    '<!doctype html><meta charset="utf-8">' +
      `<title>${titulo}</title>` +
      '<body style="font:16px system-ui;padding:3rem;max-width:34rem;margin:auto">' +
      `<h1 style="font-size:1.25rem">${titulo}</h1><p>${detalle}</p>`
  );
}

/**
 * Canjea el enlace firmado por la cookie y manda al visor.
 *
 * Que el enlace sea corto y el servidor arme la URL del visor no es sólo
 * comodidad: con `scope=view` el estudio que se abre sale del token firmado y
 * no de un parámetro que cualquiera puede editar en la barra de direcciones.
 */
function openStudy(req, res, params) {
  const token = params.get('token') ?? '';
  const claims = verifyLinkToken(token);
  if (!claims) {
    aviso(
      res,
      401,
      'Enlace inválido o expirado',
      'Pide un enlace nuevo a quien te compartió el estudio.'
    );
    return;
  }

  // Con `view` el estudio sale del token y no se discute. Con `session` el
  // token sólo autoriza al centro, así que el estudio viene en la URL — es el
  // que el radiólogo acaba de elegir en el RIS — y se valida su forma antes de
  // reenviarlo. La compuerta de /api hace el resto: cualquier estudio, pero
  // sólo de ese centro.
  const study = claims.scope === 'session' ? (params.get('study') ?? '') : claims.study_iuid;
  if (!STUDY_IUID_RE.test(study)) {
    aviso(
      res,
      400,
      'Falta el estudio',
      'El enlace de sesión tiene que indicar con qué estudio abrir el visor.'
    );
    return;
  }

  // En sesión el RIS puede decir por cuál de los nombres del centro está el
  // estudio (el conector propio, si no llegó a arc2); fuera de `clients` no
  // se acepta, y sin él se usa el principal.
  const pedido = claims.scope === 'session' ? params.get('client') : null;
  const client = pedido && claims.clients.includes(pedido) ? pedido : claims.client;

  const manifest =
    `/api/study/${encodeURIComponent(study)}` +
    `?client=${encodeURIComponent(client)}&format=ohif`;
  const destino =
    `/viewer?url=${encodeURIComponent(manifest)}` +
    `&StudyInstanceUIDs=${encodeURIComponent(study)}`;

  res.writeHead(302, {
    'set-cookie': buildCookie(token, claims, requestIsHttps(req)),
    location: destino,
    'cache-control': 'no-store',
  });
  res.end();
}

function proxyToRelay(req, res, pathname, pedidos, claims) {
  // Sólo los parámetros que la ruta conoce (api-gate.mjs): uno que dicom-index
  // acepte y el visor no mande, como `db_url`, no tiene por qué llegar al nodo.
  const params = paramsForRelay(pathname, pedidos);

  // El manifiesto lleva dentro las URLs de imagen que pedirá el navegador, y
  // tienen que apuntar a este mismo origen, no al relay. Se inyecta acá para
  // que el cliente no tenga que saberlo (ni pueda equivocarse).
  //
  // Siempre, aunque venga en la query (paramsForRelay ya lo descartó):
  // dicom-index usa el `wado_base` tal cual, y uno ajeno en un enlace armado
  // haría que el visor mostrara la metadata real del estudio con los píxeles
  // de otro host.
  const isManifest = pathname.endsWith('/ohif') || params.get('format') === 'ohif';
  if (isManifest) {
    const origin = PUBLIC_ORIGIN || `https://${req.headers.host ?? ''}`;
    params.set('wado_base', `${origin}/api`);
  }

  const upstream = upstreamModule.request(
    {
      hostname: RELAY.hostname,
      port: upstreamPort,
      path: `${pathname}?${params}`,
      method: req.method,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        ...(req.headers['content-type'] && {
          'content-type': req.headers['content-type'],
        }),
      },
    },
    up => {
      // Sin content-length: el conector del relay tampoco lo reenvía, así que
      // el cuerpo sale chunked y no topa con el límite de 32 MiB que Cloud Run
      // aplica a las respuestas de tamaño conocido.
      const headers = {};
      if (up.headers['content-type']) headers['content-type'] = up.headers['content-type'];
      if (up.headers['content-disposition'])
        headers['content-disposition'] = up.headers['content-disposition'];
      res.writeHead(up.statusCode ?? 502, headers);
      // Con un enlace para compartir, el manifiesto que va al visor dice
      // también qué imágenes podrá pedir: se guarda para no bajarlo otra vez.
      if (isManifest && claims.scope !== 'session' && up.statusCode === 200) {
        const trozos = [];
        let largo = 0;
        up.on('data', trozo => {
          largo += trozo.length;
          if (largo <= MAX_MANIFIESTO) trozos.push(trozo);
        });
        up.on('end', () => {
          if (largo > MAX_MANIFIESTO) return;
          try {
            const manifiesto = JSON.parse(Buffer.concat(trozos).toString('utf8'));
            estudios.sembrar(params.get('client'), claims.study_iuid, manifiesto);
          } catch {
            // Si no se pudo leer, se baja cuando llegue la primera imagen.
          }
        });
      }
      up.pipe(res);
    }
  );

  upstream.on('error', err => {
    console.error(`${pathname} → ${err.message}`);
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'relay inalcanzable' }));
  });

  req.pipe(upstream);
}

async function medirIa(res, params) {
  const { pedido, status, message } = parsePedido(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  const opciones = { relayBase: RELAY.origin, relayToken: TOKEN, ...configIa() };
  enviarJson(res, await medirCaderas(pedido, opciones));
}

async function corregirIa(req, res, params) {
  if (req.method !== 'POST') {
    denied(res, 405, 'sólo POST');
    return;
  }
  const texto = await leerCuerpo(req).catch(() => null);
  if (texto === null) {
    denied(res, 413, 'corrección demasiado grande');
    return;
  }
  const { pedido, correccion, status, message } = parseCorreccion(params, texto);
  if (!correccion) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await guardarCorreccion(pedido, correccion, configIa()));
}

// Columna y pierna piden el mismo JPEG a la vez (una placa alta puede ser cualquiera de las dos).
const fetchWado = compartirBajadas();

async function medirIaPierna(res, params) {
  const { pedido, status, message } = parsePedidoPierna(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  const opciones = {
    relayBase: RELAY.origin,
    relayToken: TOKEN,
    fetchImpl: fetchWado,
    ...configIaPierna(),
  };
  enviarJson(res, await medirPierna(pedido, opciones));
}

async function corregirIaPierna(req, res, params) {
  if (req.method !== 'POST') {
    denied(res, 405, 'sólo POST');
    return;
  }
  const texto = await leerCuerpo(req).catch(() => null);
  if (texto === null) {
    denied(res, 413, 'corrección demasiado grande');
    return;
  }
  const { pedido, correccion, status, message } = parseCorreccionPierna(params, texto);
  if (!correccion) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await guardarCorreccion(pedido, correccion, configIaPierna()));
}

async function medirIaColumna(res, params) {
  const { pedido, status, message } = parsePedidoColumna(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  const opciones = {
    relayBase: RELAY.origin,
    relayToken: TOKEN,
    fetchImpl: fetchWado,
    ...configIaColumna(),
  };
  enviarJson(res, await medirColumna(pedido, opciones));
}

async function informarIaDxa(res, params) {
  const { pedido, status, message } = parsePedidoDxa(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await informarDxa(pedido, { relayBase: RELAY.origin, relayToken: TOKEN, ...configIaDxa() }));
}

async function analizarIaMama(res, params) {
  const { pedido, status, message } = parsePedidoMama(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await analizarMama(pedido, { relayBase: RELAY.origin, relayToken: TOKEN, ...configIaMama() }));
}

async function medirIaEdadOsea(res, params) {
  const { pedido, status, message } = parsePedidoEdadOsea(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  const opciones = { relayBase: RELAY.origin, relayToken: TOKEN, ...configIaEdadOsea() };
  enviarJson(res, await medirEdadOsea(pedido, opciones));
}

async function corregirIaEdadOsea(req, res, params) {
  if (req.method !== 'POST') {
    denied(res, 405, 'sólo POST');
    return;
  }
  const texto = await leerCuerpo(req).catch(() => null);
  if (texto === null) {
    denied(res, 413, 'corrección demasiado grande');
    return;
  }
  const { pedido, correccion, status, message } = parseCorreccionEdadOsea(params, texto);
  if (!correccion) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await guardarCorreccion(pedido, correccion, configIaEdadOsea()));
}

async function corregirIaColumna(req, res, params) {
  if (req.method !== 'POST') {
    denied(res, 405, 'sólo POST');
    return;
  }
  const texto = await leerCuerpo(req).catch(() => null);
  if (texto === null) {
    denied(res, 413, 'corrección demasiado grande');
    return;
  }
  const { pedido, correccion, status, message } = parseCorreccionColumna(params, texto);
  if (!correccion) {
    denied(res, status, message);
    return;
  }
  enviarJson(res, await guardarCorreccion(pedido, correccion, configIaColumna()));
}

async function anotarIaCartilago(req, res, params, claims) {
  if (req.method !== 'POST') {
    denied(res, 405, 'sólo POST');
    return;
  }
  if (!autorizaAnotar(claims)) {
    denied(res, 403, 'la anotación necesita la sesión del puesto de diagnóstico');
    return;
  }
  const { pedido, status, message } = parsePedidoCartilago(params);
  if (!pedido) {
    denied(res, status, message);
    return;
  }
  const texto = await leerCuerpo(req, MASCARA_MAX_BYTES).catch(() => null);
  if (texto === null) {
    denied(res, 413, 'máscara demasiado grande');
    return;
  }
  const cuerpo = parseCuerpoCartilago(pedido, texto);
  if (!cuerpo.cuerpo) {
    denied(res, cuerpo.status, cuerpo.message);
    return;
  }
  enviarJson(res, await pedirCartilago(pedido, cuerpo.cuerpo, configIaCartilago()));
}

function serveStatic(res, pathname) {
  // Un `%` mal formado (GET /%) hace lanzar a decodeURIComponent.
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // path.normalize + prefijo obligatorio: sin esto un `..` en la URL sacaría
  // archivos de fuera de dist.
  const rel = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(DIST, rel);
  if (!path.resolve(file).startsWith(path.resolve(DIST))) {
    res.writeHead(403).end();
    return;
  }

  fs.stat(file, (err, stat) => {
    if (err || stat.isDirectory()) {
      // Fallback de SPA: /viewer y demás rutas las resuelve el router del
      // cliente, no existen como archivo.
      file = path.join(DIST, 'index.html');
    }
    const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    const immutable = /\.[0-9a-f]{8,}\./.test(file);
    res.writeHead(200, {
      'content-type': type,
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    fs.createReadStream(file)
      .pipe(res)
      .on('error', () => res.end());
  });
}

async function handle(req, res) {
  const { pathname, search } = new URL(req.url, 'http://localhost');

  if (pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"status":"ok"}');
    return;
  }

  if (pathname === '/open') {
    openStudy(req, res, new URLSearchParams(search));
    return;
  }

  if (pathname.startsWith('/api/')) {
    const apiPath = pathname.slice(4);
    const params = new URLSearchParams(search);
    const claims = claimsFor(req);
    const rechazo = authorizeApiRequest(apiPath, params, claims);
    if (rechazo) {
      denied(res, rechazo.status, rechazo.message);
      return;
    }

    // Un enlace para compartir vale para un estudio: además del studyUID, la
    // serie y el objeto pedidos tienen que estar en su manifiesto.
    if (claims.scope !== 'session') {
      const pedidas = instanciasPedidas(apiPath, params);
      if (pedidas?.length) {
        let autorizado;
        try {
          autorizado = await estudios.autoriza(params.get('client'), claims.study_iuid, pedidas);
        } catch (err) {
          console.error(`${apiPath} → ${err.message}`);
          denied(res, 502, 'no se pudo verificar la imagen');
          return;
        }
        if (!autorizado) {
          denied(res, 403, 'el enlace no autoriza esa imagen');
          return;
        }
      }
    }

    if (apiPath === '/ia/caderas') {
      return medirIa(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/caderas/correccion') {
      return corregirIa(req, res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/pierna') {
      return medirIaPierna(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/pierna/correccion') {
      return corregirIaPierna(req, res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/columna') {
      return medirIaColumna(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/columna/correccion') {
      return corregirIaColumna(req, res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/dxa') {
      return informarIaDxa(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/mama') {
      return analizarIaMama(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/edadosea') {
      return medirIaEdadOsea(res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/edadosea/correccion') {
      return corregirIaEdadOsea(req, res, new URLSearchParams(search));
    }
    if (apiPath === '/ia/cartilago') {
      return anotarIaCartilago(req, res, new URLSearchParams(search), claims);
    }

    proxyToRelay(req, res, apiPath, params, claims);
    return;
  }

  serveStatic(res, pathname);
}

http
  .createServer(async (req, res) => {
    // Red de seguridad: una excepción que se escape de un handler bota el
    // proceso, y con él todas las descargas en curso de la instancia. Que la
    // pague sólo la petición que la provocó.
    try {
      await handle(req, res);
    } catch (err) {
      console.error(`${req.method} ${req.url} → ${err?.stack ?? err}`);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: 'error interno' }));
    }
  })
  .listen(PORT, () => {
    console.log(`ohif-viewer :${PORT}  →  ${RELAY.origin}  (dist: ${DIST})`);
  });
