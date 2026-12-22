import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', 'public');
const iconDir = path.join(publicDir, 'icons');
export const pkg = JSON.parse(readFileSync(path.join(here, '..', 'package.json'), 'utf8'));

const MAX_TEXT = 5 * 1024 * 1024;
const PEEK_BYTES = 256 * 1024;
const home = os.homedir();
const isTermux = (process.env.PREFIX || '').includes('com.termux');
const prefix = process.env.PREFIX || (isTermux ? '/data/data/com.termux/files/usr' : '/usr');

/* ───────────── tipos de archivo ───────────── */

const mimeTypes = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.md': 'text/markdown', '.txt': 'text/plain', '.xml': 'application/xml', '.csv': 'text/csv',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.bmp': 'image/bmp', '.pdf': 'application/pdf',
  '.zip': 'application/zip', '.gz': 'application/gzip', '.tar': 'application/x-tar', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.opus': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.apk': 'application/vnd.android.package-archive', '.db': 'application/octet-stream'
};
const textExt = new Set(['.txt', '.md', '.markdown', '.json', '.jsonc', '.json5', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.svelte',
  '.css', '.scss', '.sass', '.less', '.html', '.htm', '.xml', '.svg', '.csv', '.tsv', '.py', '.rb', '.go', '.rs', '.java', '.kt', '.kts',
  '.gradle', '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.php', '.lua', '.sql', '.sh', '.bash', '.zsh', '.fish', '.yaml', '.yml', '.toml',
  '.ini', '.conf', '.cfg', '.properties', '.log', '.env', '.gitignore', '.gitattributes', '.editorconfig', '.lock', '.mcfunction',
  '.lang', '.diff', '.patch', '.tex', '.rst', '.bat', '.ps1', '.dockerfile']);
const binaryMime = /^(image\/(?!svg)|audio\/|video\/|font\/|application\/(pdf|zip|gzip|x-tar|vnd\.android))/;
export const mimeFor = (file) => mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream';

/* ───────────── iconos ───────────── */

const iconSet = new Set(existsSync(iconDir) ? readdirSync(iconDir) : []);
const iconAliases = { json: 'json', js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'react_ts', jsx: 'react',
  html: 'html', htm: 'html', css: 'css', scss: 'sass', md: 'markdown', py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', c: 'c',
  cpp: 'cpp', h: 'c', sh: 'shell', bash: 'shell', yml: 'yaml', yaml: 'yaml', sql: 'database', db: 'database', sqlite: 'database',
  sqlite3: 'database', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', avif: 'image', svg: 'svg', pdf: 'pdf',
  zip: 'zip', gz: 'zip', tgz: 'zip', tar: 'zip', mcpack: 'zip', mcworld: 'zip', mcaddon: 'zip', apk: 'android', mp3: 'audio', wav: 'audio',
  ogg: 'audio', m4a: 'audio', flac: 'audio', mp4: 'video', webm: 'video', mkv: 'video', mov: 'video', kt: 'kotlin', kts: 'kotlin' };
const fileNameIcons = { 'package.json': 'npm', 'package-lock.json': 'npm', dockerfile: 'docker', 'docker-compose.yml': 'docker',
  '.gitignore': 'git', '.gitattributes': 'git', '.env': 'dotenv', license: 'license', 'readme.md': 'markdown' };
const dirAliases = { node_modules: 'node', '.git': 'git', '.github': 'github', source: 'src', docs: 'docs', doc: 'docs', tests: 'test',
  __tests__: 'test', spec: 'test', build: 'dist', out: 'dist', lib: 'library', libs: 'library', bin: 'binary', configs: 'config', conf: 'config',
  img: 'images', pictures: 'images', photos: 'images', assets: 'asset', scripts: 'script', components: 'component', hooks: 'hook',
  models: 'model', views: 'view', routes: 'route', utils: 'helper', helpers: 'helper', tmp: 'temp', cache: 'temp', logs: 'log',
  music: 'audio', videos: 'video', movies: 'video', '.vscode': 'vscode', styles: 'style' };

function iconFor(name, isDir) {
  const lower = name.toLowerCase();
  const has = (n) => iconSet.has(n + '.svg');
  if (isDir) {
    const clean = lower.replace(/^\./, '');
    for (const c of [clean, dirAliases[lower], dirAliases[clean]]) if (c && has('folder_type_' + c)) return `/icons/folder_type_${c}.svg`;
    return '/icons/default_folder.svg';
  }
  const ext = path.extname(lower).slice(1);
  const dotOnly = lower.startsWith('.') && !lower.slice(1).includes('.') ? lower.slice(1) : null;
  const candidates = [fileNameIcons[lower], dotOnly, ext, iconAliases[ext]].filter(Boolean);
  for (const c of candidates) if (has('file_type_' + c)) return `/icons/file_type_${c}.svg`;
  return '/icons/default_file.svg';
}

/* ───────────── utilidades ───────────── */

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const errorMessages = {
  ENOENT: [404, 'No existe esa ruta'], EACCES: [403, 'Sin permiso para esa ruta'], EPERM: [403, 'Operación no permitida'],
  EEXIST: [409, 'Ya existe un elemento con ese nombre'], ENOTEMPTY: [409, 'La carpeta no está vacía'], ENOTDIR: [400, 'No es una carpeta'],
  EISDIR: [400, 'Es una carpeta'], EROFS: [403, 'Sistema de archivos de solo lectura'], ENOSPC: [507, 'No queda espacio en el dispositivo'],
  EXDEV: [400, 'No se puede mover entre sistemas de archivos distintos']
};

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req, limit = 24 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw httpError(413, 'Solicitud demasiado grande');
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw httpError(400, 'JSON inválido'); }
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (i < list.length) { const n = i++; out[n] = await fn(list[n], n); }
  }));
  return out;
}

function cleanName(name) {
  const n = String(name ?? '').trim();
  if (!n || n === '.' || n === '..' || n.includes('\0')) throw httpError(400, 'Nombre inválido');
  return n;
}
function singleName(name) {
  const n = cleanName(name);
  if (/[\\/]/.test(n)) throw httpError(400, 'El nombre no puede contener “/”');
  return n;
}

async function exists(p) { try { await fs.lstat(p); return true; } catch { return false; } }

async function uniqueName(dir, name, tag = 'copia') {
  if (!(await exists(path.join(dir, name)))) return name;
  const ext = name.endsWith('.tar.gz') ? '.tar.gz' : path.extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 1; i < 1000; i++) {
    const candidate = `${base} (${tag}${i > 1 ? ' ' + i : ''})${ext}`;
    if (!(await exists(path.join(dir, candidate)))) return candidate;
  }
  throw httpError(409, 'No se pudo generar un nombre libre');
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], ...opts });
    let err = '';
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.on('error', (e) => reject(e.code === 'ENOENT' ? httpError(501, `Falta el comando “${cmd}”. En Termux: pkg install ${cmd}`) : e));
    child.on('close', (code) => code === 0 ? resolve() : reject(httpError(500, err.trim().split('\n').pop() || `${cmd} terminó con código ${code}`)));
  });
}

async function sniffText(file, size, ext) {
  if (textExt.has(ext)) return true;
  if (binaryMime.test(mimeFor(file))) return false;
  const fh = await fs.open(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(size, 8192));
    await fh.read(buf, 0, buf.length, 0);
    return !buf.includes(0);
  } finally { await fh.close(); }
}

const toMode = (st) => (st.mode & 0o777).toString(8).padStart(3, '0');
const archiveKind = (name) => {
  const n = name.toLowerCase();
  if (/\.(zip|apk|jar|mcpack|mcworld|mcaddon|mctemplate|aar)$/.test(n)) return 'zip';
  if (/\.(tar|tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz)$/.test(n)) return 'tar';
  return null;
};
const viewKind = (name) => {
  const k = archiveKind(name);
  if (k) return k;
  if (/\.gz$/i.test(name)) return 'gz';
  return null;
};

/* ── lectura interna de comprimidos (sin extraer) ── */
function parseTar(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    let empty = true;
    for (let i = 0; i < 512; i++) { if (header[i] !== 0) { empty = false; break; } }
    if (empty) break;
    const nr = header.subarray(0, 100), nz = nr.indexOf(0);
    let name = Buffer.from(nz < 0 ? nr : nr.subarray(0, nz)).toString('utf8');
    const pr = header.subarray(345, 500), pz = pr.indexOf(0);
    const prefix = Buffer.from(pz < 0 ? pr : pr.subarray(0, pz)).toString('utf8');
    if (prefix) name = prefix.replace(/\/$/, '') + '/' + name;
    const type = String.fromCharCode(header[156] || 0);
    const size = parseInt(Buffer.from(header.subarray(124, 136)).toString('ascii').replace(/\0.*$/, '').trim() || '0', 8) || 0;
    if (!name && size === 0) { offset += 512; continue; }
    const isDir = type === '5' || name.endsWith('/');
    const dataStart = offset + 512;
    const data = isDir ? Buffer.alloc(0) : buffer.subarray(dataStart, Math.min(buffer.length, dataStart + size));
    const clean = name.replace(/^\.\//, '').replace(/\/$/, '');
    if (clean && clean !== '.') entries.push({ name: clean, size, isDir, data });
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

function parseZip(buffer) {
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  let eocd = -1;
  for (let i = buffer.length - 4; i >= 0; i--) {
    if (buffer[i] === 0x50 && buffer[i+1] === 0x4b && buffer[i+2] === 0x05 && buffer[i+3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw httpError(400, 'ZIP no válido o dañado');
  const cdOffset = buffer.readUInt32LE(eocd + 16), cdCount = buffer.readUInt16LE(eocd + 10);
  const entries = [];
  let off = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (buffer.readUInt32LE(off) !== 0x02014b50) throw httpError(400, 'Índice del ZIP dañado');
    const nl = buffer.readUInt16LE(off + 28), el = buffer.readUInt16LE(off + 30), cl = buffer.readUInt16LE(off + 32);
    const local = buffer.readUInt32LE(off + 42);
    if (buffer.readUInt32LE(local) !== 0x04034b50) throw httpError(400, 'Cabecera del ZIP dañada');
    const name = buffer.subarray(off + 46, off + 46 + nl).toString('utf8');
    const method = buffer.readUInt16LE(local + 8);
    const dataOffset = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const compSize = buffer.readUInt32LE(off + 20), uncompSize = buffer.readUInt32LE(off + 24);
    const isDir = name.endsWith('/');
    let data = buffer.subarray(dataOffset, dataOffset + compSize);
    if (method === 8) data = zlib.inflateRawSync(data);
    else if (method !== 0) throw httpError(400, `Compresión ZIP no soportada (${method})`);
    const clean = name.replace(/^\.\//, '').replace(/\/$/, '');
    if (clean && clean !== '.') entries.push({ name: clean, size: uncompSize, isDir, data });
    off += 46 + nl + el + cl;
  }
  return entries;
}

function runCapture(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = []; let err = '';
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.on('error', (e) => reject(e.code === 'ENOENT' ? httpError(501, `Falta el comando “${cmd}”. En Termux: pkg install ${cmd}`) : e));
    child.on('close', (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(httpError(500, err.trim().split('\n').pop() || `${cmd} terminó con código ${code}`)));
    if (input) child.stdin.end(input); else child.stdin.end();
  });
}

const gunzip = (b) => (b.length > 2 && b[0] === 0x1f && b[1] === 0x8b) ? zlib.gunzipSync(b) : b;
async function archiveEntries(abs, kind) {
  const st = await fs.stat(abs);
  if (st.size > 200 * 1024 * 1024) throw httpError(413, 'Comprimido demasiado grande para vista interna (máx. 200 MB)');
  let data = await fs.readFile(abs);
  if (kind === 'zip') return parseZip(data);
  if (kind === 'gz') {
    data = gunzip(data);
    return [{ name: path.basename(abs).replace(/\.gz$/i, ''), size: data.length, isDir: false, data }];
  }
  const name = path.basename(abs).toLowerCase();
  if (/\.tar\.gz$|\.tgz$/.test(name)) data = gunzip(data);
  else if (/\.tar\.bz2$|\.tbz2$/.test(name)) data = await runCapture('bzip2', ['-dc'], data);
  else if (/\.tar\.xz$|\.txz$/.test(name)) data = await runCapture('xz', ['-dc'], data);
  return parseTar(data);
}

async function archiveList(abs, kind) {
  const entries = await archiveEntries(abs, kind);
  const out = [];
  for (const e of entries) out.push({ name: e.name, size: e.size, type: e.isDir ? 'directory' : 'file', isDir: e.isDir,
    icon: iconFor(path.basename(e.name) || e.name, e.isDir), mime: mimeFor(e.name) });
  return out.sort((a, b) => (a.type === 'directory' ? 0 : 1) - (b.type === 'directory' ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

async function archiveFind(abs, kind, entryPath) {
  const entries = await archiveEntries(abs, kind);
  const want = String(entryPath || '').replace(/^\/+/, '');
  let e = entries.find((x) => x.name === want) || entries.find((x) => x.name.endsWith('/' + want) || want.endsWith('/' + x.name));
  if (!e) throw httpError(404, 'Entrada no encontrada dentro del comprimido');
  return e;
}

async function archiveRead(abs, kind, entryPath) {
  const e = await archiveFind(abs, kind, entryPath);
  const text = textExt.has(path.extname(e.name).toLowerCase()) || !e.data.includes(0);
  const meta = { name: e.name, size: e.data.length, mime: mimeFor(e.name) };
  if (text) return { ...meta, editable: true, content: e.data.toString('utf8') };
  return { ...meta, editable: false, binary: true, content: e.data.toString('base64') };
}

async function archiveServe(res, u, download = false, resolvePath) {
  const file = resolvePath(u.searchParams.get('path'));
  const kind = viewKind(file);
  if (!kind) throw httpError(400, 'No es un archivo comprimido');
  const e = await archiveFind(file, kind, u.searchParams.get('entry'));
  const type = mimeFor(e.name);
  const headers = { 'content-type': type, 'content-length': e.data.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(path.basename(e.name))}` };
  if (type.startsWith('text/') || type === 'application/json') headers['content-type'] += '; charset=utf-8';
  if (!download && type !== 'application/pdf') headers['content-security-policy'] = 'sandbox';
  res.writeHead(200, headers);
  return res.end(e.data);
}

/* ───────────── servidor ───────────── */

export function createApp(options = {}) {
  const jail = options.root ? path.resolve(options.root) : null;
  const startDir = path.resolve(options.start || jail || process.cwd());
  const readonly = !!options.readonly;
  const token = options.token || null;
  const loopbackOnly = !!options.loopbackOnly;
  const jailPrefix = jail ? (jail.endsWith(path.sep) ? jail : jail + path.sep) : null;
  const base = jail && !(startDir === jail || startDir.startsWith(jailPrefix)) ? jail : startDir;

  const expand = (input) => {
    let s = String(input ?? '').trim().replace(/^["']|["']$/g, '');
    s = s.replace(/^\$HOME(?=\/|$)/, home).replace(/^\$PREFIX(?=\/|$)/, prefix);
    if (s === '~') return home;
    if (s.startsWith('~/')) return path.join(home, s.slice(2));
    return s;
  };
  const abs = (input, from = base) => {
    let p = expand(input);
    if (!p) p = from;
    const full = path.resolve(path.isAbsolute(p) ? p : path.join(from, p));
    if (jail && full !== jail && !full.startsWith(jailPrefix)) throw httpError(403, 'Ruta fuera de la raíz permitida');
    return full;
  };
  const protectedPaths = [home, prefix, jail].filter(Boolean);
  const isProtected = (p) => p === path.parse(p).root
    || protectedPaths.some((x) => x === p || x.startsWith(p.endsWith(path.sep) ? p : p + path.sep));
  const parentOf = (p) => (p === path.parse(p).root || p === jail) ? null : path.dirname(p);
  const guardWrite = () => { if (readonly) throw httpError(403, 'El explorador está en modo solo lectura'); };

  async function describe(dir, name, dirent) {
    const full = path.join(dir, name);
    let lst = null, st = null;
    try { lst = await fs.lstat(full); } catch { /* ignorado */ }
    const link = !!(lst?.isSymbolicLink() || dirent?.isSymbolicLink?.());
    let broken = false;
    try { st = await fs.stat(full); } catch { broken = link; st = lst; }
    let target = null;
    if (link) { try { target = await fs.readlink(full); } catch { /* ignorado */ } }
    const isDir = !!st?.isDirectory();
    return { name, path: full, type: isDir ? 'directory' : 'file', link, broken, target, size: isDir ? 0 : (st?.size || 0),
      modified: st?.mtimeMs || 0, mode: st ? toMode(st) : '', hidden: name.startsWith('.'), icon: iconFor(name, isDir) };
  }

  async function diskInfo(p) {
    try { const s = await fs.statfs(p); return { free: Number(s.bavail) * Number(s.bsize), total: Number(s.blocks) * Number(s.bsize) }; }
    catch { return null; }
  }

  /* — navegación — */

  async function info() {
    const places = [];
    const add = (id, label, p, hint) => { if (p && (!jail || p === jail || p.startsWith(jailPrefix)) && existsSync(p) && !places.some((x) => x.path === p)) places.push({ id, label, path: p, hint }); };
    if (jail) add('root', 'Raíz', jail, 'Carpeta limitada con --root');
    add('home', 'Home', home, 'Tus archivos y proyectos');
    add('usr', isTermux ? 'Usr' : 'usr', prefix, isTermux ? 'Paquetes y sistema de Termux' : 'Programas del sistema');
    add('shared', 'Compartido', path.join(home, 'storage', 'shared'), 'Almacenamiento del teléfono');
    if (!places.some((x) => x.id === 'shared')) add('shared', 'Compartido', '/sdcard', 'Almacenamiento del teléfono');
    add('downloads', 'Descargas', path.join(home, 'storage', 'downloads'), 'Carpeta de descargas');
    if (!places.some((x) => x.id === 'downloads')) add('downloads', 'Descargas', path.join(home, 'Downloads'), 'Carpeta de descargas');
    add('tmp', 'Temporal', os.tmpdir(), 'Archivos temporales');
    add('system', 'Raíz del sistema', '/', 'Todo el sistema de archivos');
    if (!places.some((x) => x.path === startDir)) add('start', 'Carpeta de inicio', startDir, 'Donde abriste el explorador');
    return { name: pkg.name, version: pkg.version, platform: process.platform, termux: isTermux, home, prefix, start: base, jail,
      readonly, sep: path.sep, places, disk: await diskInfo(home) };
  }

  async function list(u) {
    const dir = abs(u.searchParams.get('path'));
    const st = await fs.stat(dir);
    if (!st.isDirectory()) throw httpError(400, 'No es una carpeta');
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const items = await mapLimit(entries, 48, (e) => describe(dir, e.name, e));
    let writable = true;
    try { await fs.access(dir, 2); } catch { writable = false; }
    return { path: dir, parent: parentOf(dir), name: path.basename(dir) || dir, items, writable: writable && !readonly, disk: await diskInfo(dir) };
  }

  async function complete(u) {
    const input = u.searchParams.get('input') || '';
    const from = abs(u.searchParams.get('base') || base);
    const slash = input.lastIndexOf('/');
    const dirPart = slash >= 0 ? input.slice(0, slash + 1) : './';
    const namePart = slash >= 0 ? input.slice(slash + 1) : input;
    let dir;
    try { dir = abs(dirPart, from); } catch { return { items: [] }; }
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return { items: [] }; }
    const q = namePart.toLowerCase();
    const matches = [];
    for (const e of entries) {
      if (e.name.startsWith('.') && !namePart.startsWith('.')) continue;
      if (q && !e.name.toLowerCase().startsWith(q)) continue;
      let isDir = e.isDirectory();
      if (e.isSymbolicLink()) { try { isDir = (await fs.stat(path.join(dir, e.name))).isDirectory(); } catch { /* ignorado */ } }
      matches.push({ name: e.name, path: path.join(dir, e.name), type: isDir ? 'directory' : 'file', icon: iconFor(e.name, isDir) });
    }
    matches.sort((a, b) => (a.type === 'directory' ? 0 : 1) - (b.type === 'directory' ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { dir, items: matches.slice(0, 14) };
  }

  async function resolve(u) {
    const p = abs(u.searchParams.get('input'), abs(u.searchParams.get('base') || base));
    try {
      const st = await fs.stat(p);
      return { path: p, exists: true, type: st.isDirectory() ? 'directory' : 'file', parent: path.dirname(p) };
    } catch { return { path: p, exists: false }; }
  }

  /* — lectura / escritura — */

  async function read(u) {
    const file = abs(u.searchParams.get('path'));
    const st = await fs.stat(file);
    if (st.isDirectory()) throw httpError(400, 'Las carpetas no se pueden leer como archivo');
    const ext = path.extname(file).toLowerCase();
    const mime = mimeFor(file);
    const meta = { path: file, name: path.basename(file), size: st.size, modified: st.mtimeMs, mode: toMode(st), mime, archive: viewKind(file), archiveKind: viewKind(file) };
    const text = await sniffText(file, st.size, ext);
    if (!text) return { ...meta, editable: false, binary: true };
    if (st.size > MAX_TEXT) {
      const fh = await fs.open(file, 'r');
      try {
        const buf = Buffer.alloc(PEEK_BYTES);
        const { bytesRead } = await fh.read(buf, 0, PEEK_BYTES, 0);
        return { ...meta, editable: false, truncated: true, reason: 'El archivo supera 5 MB: se muestra el inicio en solo lectura', content: buf.subarray(0, bytesRead).toString('utf8') };
      } finally { await fh.close(); }
    }
    return { ...meta, editable: !readonly, readonly, content: (await fs.readFile(file)).toString('utf8') };
  }

  async function write(data) {
    guardWrite();
    const file = abs(data.path);
    if (typeof data.content !== 'string') throw httpError(400, 'Contenido inválido');
    let st = null, lst = null;
    try { st = await fs.stat(file); lst = await fs.lstat(file); } catch { /* archivo nuevo */ }
    if (st?.isDirectory()) throw httpError(400, 'Es una carpeta');
    if (st && data.mtime && !data.force && Math.abs(st.mtimeMs - data.mtime) > 1) throw httpError(409, 'El archivo cambió en disco desde que lo abriste', 'CONFLICT');
    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    let done = false;
    if (!lst?.isSymbolicLink()) {
      try {
        await fs.writeFile(tmp, data.content, 'utf8');
        if (st) await fs.chmod(tmp, st.mode & 0o7777);
        await fs.rename(tmp, file);
        done = true;
      } catch { await fs.rm(tmp, { force: true }).catch(() => {}); }
    }
    if (!done) await fs.writeFile(file, data.content, 'utf8');
    const ns = await fs.stat(file);
    return { ok: true, modified: ns.mtimeMs, size: ns.size };
  }

  async function create(data, kind) {
    guardWrite();
    const parent = abs(data.path);
    const rawName = cleanName(data.name).replace(/^\/+/, '');
    const target = path.resolve(parent, rawName);
    const rel = path.relative(parent, target);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw httpError(400, 'Nombre inválido');
    abs(target);
    if (await exists(target)) throw httpError(409, 'Ya existe un elemento con ese nombre');
    if (kind === 'mkdir') await fs.mkdir(target, { recursive: true });
    else { await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, '', { flag: 'wx' }); }
    return { ok: true, path: target };
  }

  async function rename(data) {
    guardWrite();
    const from = abs(data.path);
    if (isProtected(from)) throw httpError(403, 'Esta ruta está protegida');
    const to = path.join(path.dirname(from), singleName(data.name));
    abs(to);
    if (to === from) return { ok: true, path: to };
    if (await exists(to)) throw httpError(409, 'Ya existe un elemento con ese nombre');
    await fs.rename(from, to);
    return { ok: true, path: to };
  }

  async function remove(data) {
    guardWrite();
    const list = Array.isArray(data.paths) ? data.paths : [data.path];
    if (!list.length) throw httpError(400, 'Nada que eliminar');
    const targets = list.map((p) => abs(p));
    for (const t of targets) if (isProtected(t)) throw httpError(403, `“${path.basename(t) || t}” está protegida y no se puede eliminar`);
    const failed = [];
    for (const t of targets) { try { await fs.rm(t, { recursive: true, force: false }); } catch (e) { failed.push({ path: t, error: e.message }); } }
    return { ok: !failed.length, deleted: targets.length - failed.length, failed };
  }

  async function paste(data) {
    guardWrite();
    const dest = abs(data.dest);
    if (!(await fs.stat(dest)).isDirectory()) throw httpError(400, 'El destino no es una carpeta');
    const results = [];
    for (const raw of data.paths || []) {
      const src = abs(raw);
      const name = path.basename(src);
      const st = await fs.lstat(src);
      if (data.move && path.dirname(src) === dest) { results.push({ from: src, to: src }); continue; }
      if (data.move && isProtected(src)) throw httpError(403, `“${name}” está protegida y no se puede mover`);
      if (st.isDirectory() && (dest === src || dest.startsWith(src + path.sep))) throw httpError(400, `No puedes meter “${name}” dentro de sí misma`);
      const finalName = await uniqueName(dest, name, data.move ? 'movido' : 'copia');
      const to = path.join(dest, finalName);
      if (data.move) {
        try { await fs.rename(src, to); }
        catch (e) { if (e.code !== 'EXDEV') throw e; await fs.cp(src, to, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }); await fs.rm(src, { recursive: true }); }
      } else {
        await fs.cp(src, to, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true, preserveTimestamps: true });
      }
      results.push({ from: src, to });
    }
    return { ok: true, results };
  }

  async function chmod(data) {
    guardWrite();
    const target = abs(data.path);
    if (!/^[0-7]{3,4}$/.test(String(data.mode))) throw httpError(400, 'Permisos inválidos. Usa formato octal, por ejemplo 755');
    const mode = parseInt(data.mode, 8);
    let count = 0;
    const walk = async (p) => {
      await fs.chmod(p, mode); count++;
      if (data.recursive && (await fs.lstat(p)).isDirectory()) for (const n of await fs.readdir(p)) await walk(path.join(p, n));
    };
    await walk(target);
    return { ok: true, changed: count };
  }

  async function compress(data) {
    guardWrite();
    const paths = (data.paths || []).map((p) => abs(p));
    if (!paths.length) throw httpError(400, 'Nada que comprimir');
    const parent = path.dirname(paths[0]);
    if (paths.some((p) => path.dirname(p) !== parent)) throw httpError(400, 'Los elementos deben estar en la misma carpeta');
    const destDir = data.dest ? abs(data.dest) : parent;
    const wanted = data.name ? singleName(data.name) : (paths.length === 1 ? path.basename(paths[0]) : path.basename(parent) || 'archivo') + '.tar.gz';
    const out = path.join(destDir, await uniqueName(destDir, wanted.endsWith('.tar.gz') ? wanted : wanted + '.tar.gz', 'nuevo'));
    await run('tar', ['-czf', out, '-C', parent, '--', ...paths.map((p) => path.basename(p))]);
    return { ok: true, path: out };
  }

  async function extract(data) {
    guardWrite();
    const src = abs(data.path);
    const kind = archiveKind(src);
    if (!kind) throw httpError(400, 'Formato no compatible (zip, tar, tar.gz, tar.bz2, tar.xz)');
    const parent = path.dirname(src);
    const stem = path.basename(src).replace(/\.(tar\.(gz|bz2|xz)|tgz|tbz2|txz|[^.]+)$/i, '') || 'extraido';
    const dest = data.dest ? abs(data.dest) : path.join(parent, await uniqueName(parent, stem, 'extraído'));
    await fs.mkdir(dest, { recursive: true });
    if (kind === 'zip') await run('unzip', ['-o', '-q', src, '-d', dest]);
    else await run('tar', ['-xf', src, '-C', dest]);
    return { ok: true, path: dest };
  }

  async function upload(req, u) {
    guardWrite();
    const dir = abs(u.searchParams.get('path'));
    if (!(await fs.stat(dir)).isDirectory()) throw httpError(400, 'El destino no es una carpeta');
    const name = singleName(u.searchParams.get('name'));
    const finalName = u.searchParams.get('overwrite') === '1' ? name : await uniqueName(dir, name, 'subido');
    const target = path.join(dir, finalName);
    const tmp = path.join(dir, `.${finalName}.${crypto.randomBytes(4).toString('hex')}.part`);
    try { await pipeline(req, createWriteStream(tmp, { flags: 'wx' })); await fs.rename(tmp, target); }
    catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
    return { ok: true, path: target, name: finalName };
  }

  /* — transferencias — */

  async function raw(req, res, u) {
    const file = abs(u.searchParams.get('path'));
    const st = await fs.stat(file);
    if (st.isDirectory()) throw httpError(400, 'No es un archivo');
    const download = u.searchParams.get('download') === '1';
    let type = mimeFor(file);
    if (!download && /^(text\/html|application\/xml)/.test(type)) type = 'text/plain';
    if (/^text\//.test(type) || type === 'application/json') type += '; charset=utf-8';
    const etag = `W/"${st.size}-${Math.round(st.mtimeMs)}"`;
    const headers = {
      'content-type': type, 'accept-ranges': 'bytes', etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff',
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`
    };
    if (type !== 'application/pdf') headers['content-security-policy'] = 'sandbox';
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    let start = 0, end = st.size - 1, status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && st.size > 0) {
      if (range[1] === '' && range[2] !== '') { start = Math.max(0, st.size - Number(range[2])); }
      else { start = Number(range[1]); if (range[2] !== '') end = Math.min(end, Number(range[2])); }
      if (start > end || start >= st.size) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      status = 206; headers['content-range'] = `bytes ${start}-${end}/${st.size}`;
    }
    headers['content-length'] = st.size === 0 ? 0 : end - start + 1;
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || st.size === 0) return res.end();
    const stream = createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  async function archive(res, u) {
    const dir = abs(u.searchParams.get('path'));
    if (!(await fs.stat(dir)).isDirectory()) throw httpError(400, 'No es una carpeta');
    const name = path.basename(dir) || 'raiz';
    const parent = path.dirname(dir);
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}.tar.gz`, 'cache-control': 'no-store' });
    const child = spawn('tar', ['-czf', '-', '-C', parent, '--', path.basename(dir)], { stdio: ['ignore', 'pipe', 'ignore'] });
    child.on('error', () => res.destroy());
    res.on('close', () => child.kill());
    child.stdout.pipe(res);
  }

  /* — búsqueda y tamaños — */

  const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', '.npm', '.gradle']);

  async function search(u) {
    const root = abs(u.searchParams.get('path'));
    const q = (u.searchParams.get('q') || '').trim();
    if (!q) throw httpError(400, 'Escribe qué buscar');
    const byContent = u.searchParams.get('content') === '1';
    const all = u.searchParams.get('all') === '1';
    const showHidden = u.searchParams.get('hidden') === '1';
    const limit = 300, maxScan = 80000, deadline = Date.now() + 8000;
    const needle = q.toLowerCase();
    const glob = /[*?]/.test(q) ? new RegExp('^' + q.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
    const queue = [root]; const found = []; let scanned = 0, partial = false;
    while (queue.length && found.length < limit) {
      if (Date.now() > deadline || scanned > maxScan) { partial = true; break; }
      const dir = queue.shift();
      let entries; try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        scanned++;
        if (e.name.startsWith('.') && !showHidden) continue;
        const full = path.join(dir, e.name);
        const isDir = e.isDirectory();
        if (isDir && (all || !SKIP_DIRS.has(e.name))) queue.push(full);
        if (found.length >= limit) { partial = true; break; }
        if (!byContent) {
          if (glob ? glob.test(e.name) : e.name.toLowerCase().includes(needle)) found.push(await describe(dir, e.name, e));
        } else if (e.isFile()) {
          try {
            const st = await fs.stat(full);
            if (st.size > 1024 * 1024 || !(await sniffText(full, st.size, path.extname(e.name).toLowerCase()))) continue;
            const text = await fs.readFile(full, 'utf8');
            const at = text.toLowerCase().indexOf(needle);
            if (at < 0) continue;
            const line = text.slice(0, at).split('\n').length;
            const lineText = text.split('\n')[line - 1] || '';
            const item = await describe(dir, e.name, e);
            found.push({ ...item, line, snippet: lineText.trim().slice(0, 160) });
          } catch { /* ignorado */ }
        }
      }
    }
    return { root, q, content: byContent, items: found, scanned, partial };
  }

  async function folderSize(u) {
    const root = abs(u.searchParams.get('path'));
    const deadline = Date.now() + 6000;
    let size = 0, files = 0, dirs = 0, partial = false;
    const stack = [root];
    while (stack.length) {
      if (Date.now() > deadline || files + dirs > 150000) { partial = true; break; }
      const dir = stack.pop();
      let entries; try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      await Promise.all(entries.map(async (e) => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { dirs++; stack.push(full); return; }
        try { const st = await fs.lstat(full); size += st.size; files++; } catch { /* ignorado */ }
      }));
    }
    return { size, files, dirs, partial };
  }

  /* — estáticos y enrutado — */

  function serveStatic(req, res, u) {
    const requested = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
    const file = path.resolve(publicDir, '.' + requested);
    if (file !== publicDir && !file.startsWith(publicDir + path.sep)) return json(res, 403, { error: 'Acceso denegado' });
    if (!existsSync(file) || !statSync(file).isFile()) return json(res, 404, { error: 'No encontrado' });
    const ext = path.extname(file).toLowerCase();
    let type = mimeTypes[ext] || 'application/octet-stream';
    if (/^text\//.test(type) || type === 'application/json') type += '; charset=utf-8';
    res.writeHead(200, { 'content-type': type, 'cache-control': requested.startsWith('/icons/') ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' });
    createReadStream(file).pipe(res);
  }

  /* ── mejoras: recursos de vista, metadatos, comparación y extracción suelta ── */
  async function previewAsset(req, res, u) {
    const tail = u.pathname.slice('/api/preview-asset/'.length);
    const cut = tail.indexOf('/');
    const enc = cut < 0 ? tail : tail.slice(0, cut);
    const rel = cut < 0 ? '' : tail.slice(cut + 1);
    let dir;
    try { dir = Buffer.from(enc.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); }
    catch { throw httpError(400, 'Carpeta de recursos no válida'); }
    const root = abs(dir);
    const parts = decodeURIComponent(rel).replace(/\\/g, '/').split('/').filter((x) => x && x !== '.' && x !== '..');
    if (!parts.length || parts.some((x) => x.includes('\0'))) throw httpError(400, 'Recurso no válido');
    const file = path.resolve(root, ...parts);
    if (!file.startsWith(root + path.sep)) throw httpError(403, 'Recurso fuera de la carpeta');
    const st = await fs.stat(file);
    if (st.isDirectory() || st.size > 32 * 1024 * 1024) throw httpError(400, 'Recurso no servible');
    let type = mimeFor(file);
    if (/^text\//.test(type) || type === 'application/json') type += '; charset=utf-8';
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    return stream.pipe(res);
  }

  async function statInfo(u) {
    const file = abs(u.searchParams.get('path'));
    const st = await fs.stat(file);
    const ext = path.extname(file).toLowerCase();
    const text = await sniffText(file, st.size, ext);
    const wantHash = u.searchParams.get('hash') !== '0' && st.size <= 128 * 1024 * 1024;
    let hash = null, lines = null, counted = 0;
    if (wantHash || text) {
      const h = crypto.createHash('sha256');
      let bytes = 0;
      for await (const chunk of createReadStream(file)) {
        if (wantHash) h.update(chunk);
        if (text && bytes < 8 * 1024 * 1024) {
          const part = chunk.subarray(0, 8 * 1024 * 1024 - bytes);
          counted += (part.toString('utf8').match(/\n/g) || []).length;
          bytes += part.length;
        }
      }
      if (wantHash) hash = h.digest('hex');
      if (text) lines = counted + 1;
    }
    return { path: file, name: path.basename(file), size: st.size, modified: st.mtimeMs, created: st.birthtimeMs,
      mode: toMode(st), mime: mimeFor(file), hash, lines, text, readonly };
  }

  async function diffFiles(u) {
    const a = abs(u.searchParams.get('a')), b = abs(u.searchParams.get('b'));
    const readLines = async (f) => {
      const st = await fs.stat(f);
      if (st.size > 2 * 1024 * 1024) throw httpError(413, 'Archivo demasiado grande para comparar (máx. 2 MB)');
      if (!(await sniffText(f, st.size, path.extname(f).toLowerCase()))) throw httpError(400, 'Solo se pueden comparar archivos de texto');
      return (await fs.readFile(f, 'utf8')).replace(/\r\n/g, '\n').split('\n');
    };
    const A = await readLines(a), B = await readLines(b);
    if (A.length * B.length > 1_200_000) throw httpError(413, 'Demasiadas líneas para comparar');
    const dp = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const rows = []; let i = 0, j = 0, adds = 0, dels = 0;
    while (i < A.length || j < B.length) {
      if (i < A.length && j < B.length && A[i] === B[j]) { rows.push({ op: '=', a: i + 1, b: j + 1, text: A[i] }); i++; j++; }
      else if (j < B.length && (i === A.length || dp[i][j + 1] >= dp[i + 1][j])) { rows.push({ op: '+', a: null, b: j + 1, text: B[j] }); j++; adds++; }
      else { rows.push({ op: '-', a: i + 1, b: null, text: A[i] }); i++; dels++; }
    }
    return { a, b, rows, adds, dels };
  }

  async function archiveExtractOne(data) {
    guardWrite();
    const file = abs(data.path), kind = viewKind(file);
    if (!kind) throw httpError(400, 'No es un archivo comprimido');
    const e = await archiveFind(file, kind, data.entry);
    if (e.isDir) throw httpError(400, 'La entrada es una carpeta');
    const dest = abs(data.dest || path.dirname(file));
    const st = await fs.stat(dest).catch(() => null);
    if (!st?.isDirectory()) throw httpError(400, 'El destino no es una carpeta');
    let name = path.basename(e.name).replace(/[^[^ \w.\-]+/g, '_') || 'archivo';
    let target = path.join(dest, name), n = 1;
    while (existsSync(target)) { const dot = name.lastIndexOf('.'); target = path.join(dest, dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`); n++; }
    await fs.writeFile(target, e.data);
    return { ok: true, path: target, name: path.basename(target), size: e.data.length };
  }

  const cookieToken = (req) => /(?:^|;\s*)files_token=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  const sameToken = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const hostName = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (loopbackOnly && !['localhost', '127.0.0.1', '::1'].includes(hostName)) return json(res, 403, { error: 'Host no permitido' });

      if (token) {
        const given = u.searchParams.get('token');
        if (given && sameToken(given, token)) {
          res.writeHead(302, { 'set-cookie': `files_token=${token}; HttpOnly; SameSite=Strict; Path=/`, location: u.pathname.startsWith('/api/') ? u.pathname + u.search.replace(/[?&]token=[^&]*/, '') : '/' });
          return res.end();
        }
        if (!sameToken(cookieToken(req), token)) {
          if (u.pathname.startsWith('/api/')) return json(res, 401, { error: 'Falta el token de acceso. Abre el enlace completo que muestra la terminal.' });
          res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('Acceso protegido. Abre el enlace completo (con ?token=…) que muestra la terminal.');
        }
      }

      if (u.pathname.startsWith('/api/')) {
        const post = req.method === 'POST';
        if (post && req.headers['x-requested-with'] !== 'files') throw httpError(403, 'Solicitud no permitida');
        const get = req.method === 'GET' || req.method === 'HEAD';
        if (u.pathname.startsWith('/api/preview-asset/')) { if (get) return await previewAsset(req, res, u); throw httpError(405, 'Método no permitido'); }
        switch (u.pathname) {
          case '/api/health': return json(res, 200, { ok: true });
          case '/api/info': if (get) return json(res, 200, await info()); break;
          case '/api/list': if (get) return json(res, 200, await list(u)); break;
          case '/api/complete': if (get) return json(res, 200, await complete(u)); break;
          case '/api/resolve': if (get) return json(res, 200, await resolve(u)); break;
          case '/api/read': if (get) return json(res, 200, await read(u)); break;
          case '/api/raw': if (get) return await raw(req, res, u); break;
          case '/api/archive': if (get) return await archive(res, u); break;
          case '/api/archive-list': if (get) {
            const file = abs(u.searchParams.get('path')); const kind = viewKind(file);
            if (!kind) throw httpError(400, 'No es un archivo comprimido');
            return json(res, 200, { path: file, kind, entries: await archiveList(file, kind) });
          }
          case '/api/archive-read': if (get) {
            const file = abs(u.searchParams.get('path')); const kind = viewKind(file);
            if (!kind) throw httpError(400, 'No es un archivo comprimido');
            return json(res, 200, await archiveRead(file, kind, u.searchParams.get('entry')));
          }
          case '/api/archive-raw': if (get) return await archiveServe(res, u, u.searchParams.get('download') === '1', abs);
          case '/api/archive-extract-one': if (post) return json(res, 201, await archiveExtractOne(await readJson(req)));
          case '/api/stat': if (get) return json(res, 200, await statInfo(u));
          case '/api/diff': if (get) return json(res, 200, await diffFiles(u));
          case '/api/search': if (get) return json(res, 200, await search(u)); break;
          case '/api/size': if (get) return json(res, 200, await folderSize(u)); break;
          case '/api/upload': if (post) return json(res, 201, await upload(req, u)); break;
          case '/api/write': if (post) return json(res, 200, await write(await readJson(req))); break;
          case '/api/mkdir': if (post) return json(res, 201, await create(await readJson(req), 'mkdir')); break;
          case '/api/create': if (post) return json(res, 201, await create(await readJson(req), 'file')); break;
          case '/api/rename': if (post) return json(res, 200, await rename(await readJson(req))); break;
          case '/api/delete': if (post) return json(res, 200, await remove(await readJson(req))); break;
          case '/api/paste': if (post) return json(res, 200, await paste(await readJson(req))); break;
          case '/api/chmod': if (post) return json(res, 200, await chmod(await readJson(req))); break;
          case '/api/compress': if (post) return json(res, 200, await compress(await readJson(req))); break;
          case '/api/extract': if (post) return json(res, 200, await extract(await readJson(req))); break;
          default: throw httpError(404, 'Ruta de API desconocida');
        }
        throw httpError(405, 'Método no permitido');
      }
      return serveStatic(req, res, u);
    } catch (e) {
      const mapped = errorMessages[e.code];
      const status = e.status || mapped?.[0] || 500;
      const message = e.status ? e.message : (mapped?.[1] || e.message || 'Error');
      if (status >= 500 && !e.status) console.error(e);
      if (!res.headersSent) json(res, status, { error: message, code: e.code });
      else res.destroy();
    }
  });

  return { server, info, base, jail, readonly };
}
