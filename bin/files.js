#!/bin/sh
":" //; exec node "$0" "$@"
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createApp, pkg } from '../lib/server.js';

const HELP = `files ${pkg.version} — explorador de archivos local

Uso:
  files [carpeta] [opciones]

Opciones:
  --root <ruta>     Limita la exploración a esa carpeta (sin esto puedes ir a cualquier ruta)
  --port <n>        Puerto (por defecto 4173; si está ocupado prueba el siguiente)
  --host <ip>       Dirección de escucha (por defecto 127.0.0.1)
  --token <texto>   Token de acceso propio (con --host distinto de localhost se genera uno solo)
  --no-token        Desactiva el token aunque expongas el puerto en la red
  --readonly        Solo lectura: no permite crear, editar, mover ni borrar
  --open            Abre el navegador al iniciar
  -v, --version     Muestra la versión
  -h, --help        Muestra esta ayuda

Ejemplos:
  files                         explora desde la carpeta actual
  files ~/storage/shared        empieza en el almacenamiento del teléfono
  files --host 0.0.0.0          accesible desde tu red local, con token
`;

const flagsWithValue = new Set(['--root', '--port', '--host', '--token']);
const opts = { positional: null, flags: new Set(), values: {} };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--') && a.includes('=')) { const [k, ...v] = a.split('='); opts.values[k] = v.join('='); }
  else if (flagsWithValue.has(a)) { opts.values[a] = argv[++i]; }
  else if (a.startsWith('-')) opts.flags.add(a);
  else if (!opts.positional) opts.positional = a;
}

if (opts.flags.has('-h') || opts.flags.has('--help')) { console.log(HELP); process.exit(0); }
if (opts.flags.has('-v') || opts.flags.has('--version')) { console.log(pkg.version); process.exit(0); }

const expandHome = (p) => (p === '~' ? os.homedir() : p?.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const root = opts.values['--root'] ? path.resolve(expandHome(opts.values['--root'])) : null;
const start = opts.positional ? path.resolve(expandHome(opts.positional)) : (root || process.cwd());
for (const [label, p] of [['--root', root], ['carpeta', opts.positional ? start : null]]) {
  if (p && (!existsSync(p) || !statSync(p).isDirectory())) { console.error(`Error: ${label} “${p}” no existe o no es una carpeta.`); process.exit(1); }
}

const explicitPort = opts.values['--port'] || process.env.PORT;
const firstPort = Number(explicitPort || 4173);
const host = opts.values['--host'] || process.env.HOST || '127.0.0.1';
const loopback = /^(127\.|localhost$|::1$)/.test(host);
const token = opts.flags.has('--no-token') ? null : (opts.values['--token'] || (loopback ? null : crypto.randomBytes(12).toString('hex')));

const app = createApp({ root, start, readonly: opts.flags.has('--readonly'), token, loopbackOnly: loopback });

function listen(port, attempts = 0) {
  app.server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && !explicitPort && attempts < 20) return listen(port + 1, attempts + 1);
    console.error(e.code === 'EADDRINUSE' ? `Error: el puerto ${port} ya está en uso. Prueba con --port <otro>.` : `Error: ${e.message}`);
    process.exit(1);
  });
  app.server.listen(port, host, () => banner(port));
}

function banner(port) {
  const q = token ? `/?token=${token}` : '';
  const urls = [];
  if (host === '0.0.0.0' || host === '::') {
    for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) urls.push(`http://${n.address}:${port}${q}`);
    urls.unshift(`http://127.0.0.1:${port}${q}`);
  } else urls.push(`http://${host.includes(':') ? `[${host}]` : host}:${port}${q}`);
  console.log(`\n  files ${pkg.version}\n`);
  for (const u of urls) console.log(`  ➜  ${u}`);
  console.log(`\n  inicio : ${app.base}`);
  console.log(`  límite : ${root || 'ninguno (puedes ir a cualquier ruta)'}`);
  if (opts.flags.has('--readonly')) console.log('  modo   : solo lectura');
  if (token) console.log('  acceso : protegido con token (abre el enlace completo)');
  if (!loopback && !token) console.log('  aviso  : sin token, cualquiera en tu red puede modificar tus archivos');
  console.log('\n  Ctrl+C para salir\n');
  if (opts.flags.has('--open')) openBrowser(urls[0]);
}

function openBrowser(url) {
  const candidates = process.env.PREFIX?.includes('com.termux') ? [['termux-open-url', [url]]]
    : process.platform === 'darwin' ? [['open', [url]]]
      : process.platform === 'win32' ? [['cmd', ['/c', 'start', '', url]]] : [['xdg-open', [url]]];
  for (const [cmd, args] of candidates) {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => console.log('  No se pudo abrir el navegador automáticamente.'));
    child.unref();
  }
}

process.on('SIGINT', () => { app.server.close(); process.exit(0); });
listen(firstPort);
