'use strict';

/* ═════════ utilidades ═════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const LS = {
  get(k, d) { try { const v = localStorage.getItem('files.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('files.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
};
const dirname = (p) => { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
const basename = (p) => p.slice(p.lastIndexOf('/') + 1) || p;
const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };
const isImg = (n) => /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i.test(n);
const isArchive = (n) => /\.(zip|apk|jar|mcpack|mcworld|mcaddon|mctemplate|aar|tar|tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz)$/i.test(n);
const enc = encodeURIComponent;
const rawUrl = (p, dl) => `/api/raw?path=${enc(p)}${dl ? '&download=1' : ''}`;

function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}
function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  const hm = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  if (same(d, now)) return `hoy ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (same(d, y)) return `ayer ${hm}`;
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
const fmtMode = (m) => m ? [...m.slice(-3)].map((c) => { const n = +c; return (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + (n & 1 ? 'x' : '-'); }).join('') : '';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast('Ruta copiada');
}

/* ═════════ API ═════════ */
let busyN = 0, busyT = null;
async function api(url, { json, quiet, ...opts } = {}) {
  const init = { ...opts, headers: { 'x-requested-with': 'files', ...(opts.headers || {}) } };
  if (json !== undefined) { init.method = 'POST'; init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(json); }
  if (!quiet) { busyN++; clearTimeout(busyT); busyT = setTimeout(() => $('#busy').classList.add('on'), 160); }
  try {
    const r = await fetch(url, init);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Error inesperado'), { status: r.status, code: d.code });
    return d;
  } finally {
    if (!quiet && --busyN === 0) { clearTimeout(busyT); $('#busy').classList.remove('on'); }
  }
}
const GET = (ep, params = {}, o = {}) => api(`/api/${ep}?${new URLSearchParams(params)}`, o);
const POST = (ep, json) => api(`/api/${ep}`, { json });

/* ═════════ estado ═════════ */
const S = {
  info: null, dir: '', parent: null, items: [], writable: true, disk: null,
  sel: new Set(), lastSel: null, clip: null, open: null, dirty: false, search: null, filter: '', limit: 1000,
  sort: LS.get('sort', { key: 'name', dir: 1 }), mode: LS.get('mode', 'list'), hidden: LS.get('hidden', false),
  pins: LS.get('pins', []), recents: LS.get('recents', []), navDir: 'fwd', archiveNav: null,
  tabs: [], logTimer: null, svgMode: 'anim', svgBg: 'checker', htmlScripts: false, htmlPhone: false
};
const CFG_DEFAULTS = {
  svgAnim: true, svgAssets: true, htmlScripts: false, csvTable: true, jsonTree: true, logColors: true,
  archBrowse: true, propsHash: true, editorTabs: true, autoSave: false, palette: true, followLogs: false
};
const CFG = {
  get(k) { const d = CFG_DEFAULTS[k]; if (d === true || d === false) { const v = LS.get('cfg.' + k, d); return v === true || v === false ? v : d; } return LS.get('cfg.' + k, d); },
  set(k, v) { LS.set('cfg.' + k, v); },
  reset() { Object.keys(CFG_DEFAULTS).forEach((k) => { try { localStorage.removeItem('files.cfg.' + k); } catch {} }); }
};
let view = [];
let lastPointer = 'mouse';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);

/* ═════════ avisos, menús y diálogos ═════════ */
function toast(msg, kind = '', o = {}) {
  const t = $('#toast');
  t.className = 'toast show' + (kind ? ' ' + kind : '');
  t.innerHTML = `<span>${esc(msg)}</span>${o.action ? `<button type="button">${esc(o.action.label)}</button>` : ''}`;
  if (o.action) t.querySelector('button').onclick = () => { t.classList.remove('show'); o.action.run(); };
  clearTimeout(toast.t);
  if (!o.sticky) toast.t = setTimeout(() => t.classList.remove('show'), o.ms || (kind === 'error' ? 4800 : 2600));
}

function showMenu(items, { x, y, title } = {}) {
  const sh = $('#sheet');
  sh.innerHTML = (title ? `<div class="sheet-title">${esc(title)}</div>` : '') + items.map((it, i) => it.sep ? '<hr>'
    : `<button class="mi ${it.danger ? 'danger' : ''}" role="menuitem" data-i="${i}" ${it.disabled ? 'disabled' : ''}>${ic(it.icon || 'blank')}<span>${esc(it.label)}</span>${it.checked ? ic('check', 'mi-check') : ''}</button>`).join('');
  sh.classList.add('open'); $('#sheet-scrim').classList.add('open');
  if (x != null && !matchMedia('(max-width: 760px)').matches) {
    sh.style.left = '0px'; sh.style.top = '0px';
    const w = sh.offsetWidth, h = sh.offsetHeight;
    sh.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    sh.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  } else { sh.style.left = sh.style.top = ''; }
  sh.onclick = (e) => { const b = e.target.closest('.mi'); if (!b) return; hideMenu(); items[+b.dataset.i].run?.(); };
  sh.querySelector('.mi:not(:disabled)')?.focus({ preventScroll: true });
}
function hideMenu() { $('#sheet').classList.remove('open'); $('#sheet-scrim').classList.remove('open'); }
$('#sheet-scrim').onclick = hideMenu;
const menuAt = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4 }; };

function ask({ title, body = '', input = null, ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const d = $('#modal');
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}${input ? `<input id="ask-in" class="field" required value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">` : ''}<div class="dlg-actions"><button value="ok" class="btn ${danger ? 'danger' : 'primary'}">${esc(ok)}</button><button value="cancel" class="btn" formnovalidate>${esc(cancel)}</button></div></form>`;
    d.onclose = () => resolve(d.returnValue === 'ok' ? (input ? $('#ask-in').value.trim() : true) : null);
    d.returnValue = ''; d.showModal();
    if (input) { const el = $('#ask-in'); el.focus(); const dot = el.value.lastIndexOf('.'); el.setSelectionRange(0, dot > 0 && !input.dirHint ? dot : el.value.length); }
  });
}

/* ═════════ navegación ═════════ */
const hashFor = (p, f) => '#p=' + enc(p) + (f ? '&f=' + enc(f) : '');
const parseHash = () => { const h = new URLSearchParams(location.hash.slice(1)); return { p: h.get('p'), f: h.get('f') }; };

async function guardDirty() {
  if (!S.dirty) return true;
  const ok = await ask({ title: 'Cambios sin guardar', body: '<p>Si sales ahora perderás los cambios de este archivo.</p>', ok: 'Descartar cambios', cancel: 'Seguir editando', danger: true });
  if (ok) { S.dirty = false; updateDirty(); }
  return !!ok;
}

async function go(p, o = {}) {
  if (!o.force && !(await guardDirty())) return false;
  let d;
  try { d = await GET('list', { path: p }); } catch (e) { toast(e.message, 'error'); return false; }
  S.navDir = o.dirn || (S.parent && p === S.parent ? 'back' : 'fwd');
  Object.assign(S, { dir: d.path, parent: d.parent, items: d.items, writable: d.writable, disk: d.disk, search: null, filter: '', limit: 1000 });
  S.sel.clear(); S.lastSel = null; $('#filter').value = '';
  S.recents = [d.path, ...S.recents.filter((x) => x !== d.path)].slice(0, 8); LS.set('recents', S.recents);
  if (o.replace) history.replaceState({ p: d.path }, '', hashFor(d.path));
  else if (o.push !== false) history.pushState({ p: d.path }, '', hashFor(d.path));
  if (S.open && !o.keepPreview) clearPreview();
  $('#app').classList.remove('drawer');
  renderAll(true);
  $('#list-scroll').scrollTop = 0;
  return true;
}

async function reloadDir() {
  try {
    const d = await GET('list', { path: S.dir });
    Object.assign(S, { items: d.items, writable: d.writable, disk: d.disk, parent: d.parent });
    const alive = new Set(d.items.map((x) => x.path));
    S.sel = new Set([...S.sel].filter((p) => alive.has(p)));
    renderAll(false);
  } catch (e) { toast(e.message, 'error'); }
}

window.addEventListener('popstate', async (e) => {
  const st = e.state || parseHash();
  if (!st || !st.p) return;
  if (S.dirty && !(await ask({ title: 'Cambios sin guardar', body: '<p>Si sales ahora perderás los cambios de este archivo.</p>', ok: 'Descartar cambios', cancel: 'Seguir editando', danger: true }))) {
    history.pushState({ p: S.dir, f: S.open?.path }, '', hashFor(S.dir, S.open?.path)); return;
  }
  S.dirty = false;
  if (st.p !== S.dir) await go(st.p, { push: false, force: true, dirn: 'back', keepPreview: !!st.f });
  if (st.f) {
    const it = S.items.find((x) => x.path === st.f);
    if (it) await openFile(it, { push: false, force: true });
  } else if (S.open) clearPreview();
});
window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ═════════ lista ═════════ */
function computeView() {
  const base = S.search ? S.search.items : S.items;
  const f = S.filter.toLowerCase();
  let v = base.filter((x) => S.search || ((S.hidden || !x.hidden) && (!f || x.name.toLowerCase().includes(f))));
  if (!S.search) {
    const { key, dir } = S.sort;
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
      modified: (a, b) => a.modified - b.modified,
      size: (a, b) => a.size - b.size,
      type: (a, b) => extOf(a.name).localeCompare(extOf(b.name)) || a.name.localeCompare(b.name, undefined, { numeric: true })
    }[key];
    v = v.slice().sort((a, b) => (a.type === 'directory' ? 0 : 1) - (b.type === 'directory' ? 0 : 1) || cmp(a, b) * dir || a.name.localeCompare(b.name));
  }
  return v;
}

function rowHtml(it, i) {
  const isDir = it.type === 'directory';
  let meta;
  if (S.search) {
    const rel = it.path.startsWith(S.search.root + '/') ? dirname(it.path).slice(S.search.root.length + 1) || 'en esta carpeta' : dirname(it.path);
    meta = it.snippet ? `<span class="snip">L${it.line}</span> ${esc(it.snippet)}` : esc(rel);
  } else {
    meta = isDir ? 'Carpeta' : `${fmtSize(it.size)} · ${fmtDate(it.modified)}`;
    if (it.link) meta += it.broken ? ' · enlace roto' : ` · → ${esc(it.target || '')}`;
  }
  const thumb = S.mode === 'grid' && !isDir && isImg(it.name) && it.size < 6e6;
  const cls = ['row', S.sel.has(it.path) && 'is-sel', it.hidden && 'is-hidden', S.clip?.cut && S.clip.paths.includes(it.path) && 'is-cut', S.open?.path === it.path && 'is-open'].filter(Boolean).join(' ');
  return `<div class="${cls}" role="listitem" tabindex="0" data-i="${i}">
    <button class="chk" data-act="chk" tabindex="-1" aria-label="Seleccionar ${esc(it.name)}">${ic('check')}</button>
    <span class="ficon"><img ${thumb ? `class="thumb" src="${rawUrl(it.path)}"` : `src="${it.icon}"`} alt="" loading="lazy" decoding="async"></span>
    <span class="fmain"><span class="fname">${esc(it.name)}${isDir ? '/' : ''}</span><span class="fmeta">${meta}</span></span>
    <button class="more" data-act="more" aria-label="Más acciones de ${esc(it.name)}">${ic('more')}</button></div>`;
}

function renderList(animate) {
  view = computeView();
  const el = $('#list');
  el.className = 'list mode-' + S.mode + (S.sel.size ? ' has-sel' : '');
  const shown = view.slice(0, S.limit);
  let html = '';
  if (S.filter && !S.search) {
    html += `<div class="offer"><button data-offer="name">${ic('search')}<span>Buscar <em>${esc(S.filter)}</em> en subcarpetas</span></button><button data-offer="content">${ic('file')}<span>Buscar <em>${esc(S.filter)}</em> dentro de los archivos</span></button></div>`;
  }
  if (!shown.length) {
    html += `<div class="empty">${ic(S.filter || S.search ? 'search' : 'folder')}<strong>${S.search ? 'Sin resultados' : S.filter ? 'Sin coincidencias' : 'Carpeta vacía'}</strong><span>${S.search ? 'Prueba con otro nombre o con un comodín como *.js' : S.filter ? 'Ninguna entrada coincide con el filtro.' : S.writable ? 'Crea un archivo o suelta aquí lo que quieras subir.' : 'No hay nada que mostrar.'}</span></div>`;
  } else html += shown.map(rowHtml).join('');
  if (view.length > S.limit) html += `<button class="btn" style="margin:14px auto;display:flex" data-more>Mostrar ${Math.min(1000, view.length - S.limit)} más (${view.length - S.limit} restantes)</button>`;
  el.innerHTML = html;
  if (animate) { el.classList.remove('enter-fwd', 'enter-back'); void el.offsetWidth; el.classList.add('enter-' + S.navDir); }
}

function renderStatus() {
  const st = $('#status');
  if (S.search) {
    st.innerHTML = `<span>${S.search.items.length}${S.search.partial ? '+' : ''} resultado${S.search.items.length === 1 ? '' : 's'} para “${esc(S.search.q)}”</span><button type="button" id="search-close">Cerrar búsqueda</button>`;
    $('#search-close').onclick = closeSearch; return;
  }
  const vis = S.items.filter((x) => S.hidden || !x.hidden);
  const dirs = vis.filter((x) => x.type === 'directory').length, files = vis.length - dirs;
  const hid = S.items.length - vis.length;
  const left = `${plural(dirs, 'carpeta', 'carpetas')} · ${plural(files, 'archivo', 'archivos')}${hid ? ` · ${hid} oculto${hid > 1 ? 's' : ''}` : ''}`;
  const right = !S.writable ? 'solo lectura' : S.disk ? `${fmtSize(S.disk.free)} libres` : '';
  st.innerHTML = `<span>${left}</span><span>${right}</span>`;
}

function renderCrumbs() {
  const info = S.info;
  const bases = [{ path: info.home, label: 'Home', icon: 'home' }, { path: info.prefix, label: 'usr', icon: 'chip' }];
  if (info.jail) bases.push({ path: info.jail, label: basename(info.jail) || 'raíz', icon: 'folder' });
  let base = null;
  for (const b of bases) if ((S.dir === b.path || S.dir.startsWith(b.path + '/')) && (!base || b.path.length > base.path.length)) base = b;
  const parts = []; let acc;
  if (base) { parts.push({ label: base.label, path: base.path, icon: base.icon }); acc = base.path; }
  else { parts.push({ label: '/', path: '/' }); acc = ''; }
  for (const seg of S.dir.slice(base ? base.path.length : 0).split('/').filter(Boolean)) { acc = (acc === '/' ? '' : acc) + '/' + seg; parts.push({ label: seg, path: acc }); }
  const el = $('#crumbs');
  el.innerHTML = parts.map((c, i) => `${i && !(i === 1 && parts[0].label === '/') ? '<span class="crumb-sep">/</span>' : ''}<button class="crumb" data-path="${esc(c.path)}">${c.icon ? ic(c.icon) : ''}${esc(c.label)}</button>`).join('');
  el.scrollLeft = el.scrollWidth;
}

function renderSidebar() {
  const info = S.info;
  const longest = info.places.filter((p) => S.dir === p.path || S.dir.startsWith(p.path === '/' ? '/' : p.path + '/')).sort((a, b) => b.path.length - a.path.length)[0];
  const icons = { home: 'home', usr: 'chip', shared: 'phone', downloads: 'download', tmp: 'clock', system: 'disk' };
  $('#places').innerHTML = info.places.map((p) => `<button class="place ${longest?.path === p.path ? 'active' : ''}" data-path="${esc(p.path)}">${ic(icons[p.id] || 'folder')}<span class="p-txt"><b>${esc(p.label)}</b><small>${esc(p.hint)}</small></span></button>`).join('');
  $('#pins').innerHTML = S.pins.length ? S.pins.map((p) => `<div class="place ${S.dir === p ? 'active' : ''}" data-path="${esc(p)}" role="button" tabindex="0">${ic('pin')}<span class="p-txt"><b>${esc(basename(p))}</b><small>${esc(p)}</small></span><button class="unpin" data-unpin="${esc(p)}" aria-label="Quitar de fijados">${ic('close')}</button></div>`).join('')
    : '<div class="side-empty">Fija carpetas con el botón de la chincheta.</div>';
  const rec = S.recents.filter((p) => p !== S.dir).slice(0, 5);
  $('#recents').innerHTML = rec.length ? rec.map((p) => `<button class="place" data-path="${esc(p)}">${ic('clock')}<span class="p-txt"><b>${esc(basename(p))}</b><small>${esc(p)}</small></span></button>`).join('') : '<div class="side-empty">Aún no hay carpetas recientes.</div>';
  const disk = $('#disk');
  disk.hidden = !S.disk;
  if (S.disk) {
    const used = Math.max(0, Math.min(1, 1 - S.disk.free / S.disk.total));
    $('#disk-fill').style.width = (used * 100).toFixed(1) + '%';
    $('#disk-text').textContent = `${fmtSize(S.disk.free)} libres de ${fmtSize(S.disk.total)}`;
  }
  $('#pin-btn').classList.toggle('on', S.pins.includes(S.dir));
}

function renderClip() {
  const el = $('#clip');
  if (!S.clip) { el.hidden = true; return; }
  const n = S.clip.paths.length;
  el.hidden = false;
  el.innerHTML = `<span>${plural(n, 'elemento', 'elementos')} para ${S.clip.cut ? 'mover' : 'copiar'}</span><button class="btn small primary" id="clip-paste">${ic('paste')}<span>Pegar aquí</span></button><button class="icon-btn" id="clip-cancel" aria-label="Descartar">${ic('close')}</button>`;
  $('#clip-paste').onclick = pasteHere;
  $('#clip-cancel').onclick = () => { S.clip = null; renderClip(); renderList(false); };
}

function renderEmptyPreview() {
  const items = S.items.filter((x) => S.hidden || !x.hidden);
  const dirs = items.filter((x) => x.type === 'directory').length;
  const bytes = items.reduce((a, x) => a + (x.type === 'file' ? x.size : 0), 0);
  $('#pv-empty').innerHTML = `<img src="${characterIcon()}" alt=""><h2>${esc(basename(S.dir) || '/')}</h2>
    <div class="pv-stats"><span>${plural(dirs, 'carpeta', 'carpetas')}</span><span>${plural(items.length - dirs, 'archivo', 'archivos')}</span><span>${fmtSize(bytes)}</span></div>
    <div class="pv-tips"><div><kbd>Ctrl L</kbd>ir a una ruta</div><div><kbd>/</kbd>filtrar la carpeta</div><div><kbd>F2</kbd>renombrar · <kbd>Supr</kbd> eliminar</div><div><kbd>Ctrl C X V</kbd>copiar, cortar y pegar</div></div>
    <div class="row-btns" style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"><button class="btn" id="e-file">${ic('file-plus')}<span>Nuevo archivo</span></button><button class="btn" id="e-dir">${ic('folder-plus')}<span>Nueva carpeta</span></button><button class="btn" id="e-up">${ic('upload')}<span>Subir</span></button></div>`;
  $('#e-file').onclick = () => newItem('file'); $('#e-dir').onclick = () => newItem('dir'); $('#e-up').onclick = () => $('#file-in').click();
}

function renderAll(animate) {
  renderList(animate); renderStatus(); renderCrumbs(); renderSidebar(); renderClip(); syncSel();
  if (!S.open) renderEmptyPreview();
  $('#up-btn').disabled = !S.parent;
}

function syncSel() {
  $$('.row', $('#list')).forEach((r) => { const it = view[+r.dataset.i]; if (it) r.classList.toggle('is-sel', S.sel.has(it.path)); });
  const n = S.sel.size;
  $('#selbar').hidden = !n; document.body.classList.toggle('has-sel', n > 0); $('#list').classList.toggle('has-sel', n > 0);
  $('#sel-count').textContent = plural(n, 'seleccionado', 'seleccionados');
}
const selItems = () => view.filter((x) => S.sel.has(x.path));
function toggleSel(it) { S.sel.has(it.path) ? S.sel.delete(it.path) : S.sel.add(it.path); S.lastSel = it.path; syncSel(); }
function rangeSel(it) {
  const a = view.findIndex((x) => x.path === S.lastSel), b = view.indexOf(it);
  if (a < 0) return toggleSel(it);
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(view[i].path);
  syncSel();
}
function selectAll() { view.forEach((x) => S.sel.add(x.path)); syncSel(); }
function clearSel() { S.sel.clear(); syncSel(); }

/* ═════════ eventos de la lista ═════════ */
$('#list').addEventListener('click', (e) => {
  if (e.target.closest('[data-more]')) { S.limit += 1000; renderList(false); return; }
  const offer = e.target.closest('[data-offer]');
  if (offer) { runSearch(offer.dataset.offer === 'content'); return; }
  const row = e.target.closest('.row'); if (!row) return;
  const it = view[+row.dataset.i]; if (!it) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'more') { const m = menuAt(e.target.closest('button')); showMenu(itemMenu(it), { ...m, title: it.name }); return; }
  if (act === 'chk') { e.shiftKey ? rangeSel(it) : toggleSel(it); return; }
  if (e.shiftKey && S.sel.size) return rangeSel(it);
  if (S.sel.size || e.ctrlKey || e.metaKey) return toggleSel(it);
  openItem(it);
});
$('#list-scroll').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const row = e.target.closest('.row');
  if (row) {
    const it = view[+row.dataset.i];
    if (lastPointer === 'mouse') { if (!S.sel.has(it.path)) { S.sel.clear(); } showMenu(itemMenu(it), { x: e.clientX, y: e.clientY, title: it.name }); }
    else toggleSel(it);
  } else if (lastPointer === 'mouse') showMenu(dirMenu(), { x: e.clientX, y: e.clientY, title: basename(S.dir) || '/' });
});
$('#list').addEventListener('keydown', (e) => {
  const row = e.target.closest('.row'); if (!row) return;
  const it = view[+row.dataset.i];
  if (e.key === 'Enter') openItem(it);
  else if (e.key === ' ') { e.preventDefault(); toggleSel(it); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = row[e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling']; if (n?.classList.contains('row')) n.focus(); }
});

function openItem(it) { it.type === 'directory' ? go(it.path, { dirn: 'fwd' }) : openFile(it); }

/* ═════════ menús de acciones ═════════ */
const ro = () => !S.writable;
function itemMenu(it) {
  const multi = S.sel.size > 1 && S.sel.has(it.path);
  const targets = multi ? selItems() : [it];
  const one = !multi, dir = it.type === 'directory';
  if (multi) {
    return [
      { icon: 'copy', label: `Copiar ${targets.length}`, run: () => setClip(targets, false) },
      { icon: 'cut', label: `Cortar ${targets.length}`, run: () => setClip(targets, true), disabled: ro() },
      { icon: 'archive', label: 'Comprimir en .tar.gz', run: () => compress(targets), disabled: ro() },
      { sep: 1 },
      { icon: 'trash', label: `Eliminar ${targets.length}`, danger: true, run: () => deleteItems(targets), disabled: ro() }
    ];
  }
  return [
    { icon: dir ? 'folder' : 'eye', label: 'Abrir', run: () => openItem(it) },
    { sep: 1 },
    { icon: 'copy', label: 'Copiar', run: () => setClip([it], false) },
    { icon: 'cut', label: 'Cortar', run: () => setClip([it], true), disabled: ro() },
    { icon: 'duplicate', label: 'Duplicar', run: () => duplicate(it), disabled: ro() },
    { icon: 'edit', label: 'Renombrar', run: () => renameItem(it), disabled: ro() },
    { sep: 1 },
    { icon: 'archive', label: 'Comprimir en .tar.gz', run: () => compress([it]), disabled: ro() },
    ...(isArchive(it.name) ? [{ icon: 'archive', label: 'Extraer aquí', run: () => extractItem(it), disabled: ro() }] : []),
    { icon: 'download', label: dir ? 'Descargar como .tar.gz' : 'Descargar', run: () => download(it) },
    { icon: 'link', label: 'Copiar ruta', run: () => copyText(it.path) },
    ...(dir ? [{ icon: 'pin', label: S.pins.includes(it.path) ? 'Quitar de fijados' : 'Fijar carpeta', run: () => togglePin(it.path) }] : []),
    { icon: 'info', label: 'Propiedades', run: () => showProps(it) },
    { sep: 1 },
    { icon: 'trash', label: 'Eliminar', danger: true, run: () => deleteItems([it]), disabled: ro() && one }
  ];
}
function dirMenu() {
  return [
    { icon: 'file-plus', label: 'Nuevo archivo', run: () => newItem('file'), disabled: ro() },
    { icon: 'folder-plus', label: 'Nueva carpeta', run: () => newItem('dir'), disabled: ro() },
    { icon: 'upload', label: 'Subir archivos', run: () => $('#file-in').click(), disabled: ro() },
    { icon: 'paste', label: S.clip ? `Pegar ${plural(S.clip.paths.length, 'elemento', 'elementos')}` : 'Pegar', run: pasteHere, disabled: ro() || !S.clip },
    { sep: 1 },
    { icon: 'select', label: 'Seleccionar todo', run: selectAll },
    { icon: 'refresh', label: 'Actualizar', run: reloadDir },
    { icon: 'pin', label: S.pins.includes(S.dir) ? 'Quitar de fijados' : 'Fijar esta carpeta', run: () => togglePin(S.dir) },
    { icon: 'info', label: 'Propiedades de la carpeta', run: () => showProps({ name: basename(S.dir) || '/', path: S.dir, type: 'directory', mode: '', size: 0, modified: 0 }) }
  ];
}
function viewMenu(anchor) {
  const sortItem = (key, label) => ({ icon: 'sort', label: label + (S.sort.key === key ? (S.sort.dir > 0 ? ' ↑' : ' ↓') : ''), checked: S.sort.key === key, run: () => { S.sort = S.sort.key === key ? { key, dir: -S.sort.dir } : { key, dir: key === 'modified' || key === 'size' ? -1 : 1 }; LS.set('sort', S.sort); renderList(false); } });
  showMenu([
    sortItem('name', 'Ordenar por nombre'), sortItem('modified', 'Ordenar por fecha'), sortItem('size', 'Ordenar por tamaño'), sortItem('type', 'Ordenar por tipo'),
    { sep: 1 },
    { icon: 'list', label: 'Vista de lista', checked: S.mode === 'list', run: () => setMode('list') },
    { icon: 'grid', label: 'Vista de cuadrícula', checked: S.mode === 'grid', run: () => setMode('grid') },
    { icon: 'eye', label: 'Mostrar archivos ocultos', checked: S.hidden, run: () => { S.hidden = !S.hidden; LS.set('hidden', S.hidden); renderAll(false); } },
    { sep: 1 },
    { icon: 'refresh', label: 'Actualizar', run: reloadDir },
    { icon: 'pin', label: S.pins.includes(S.dir) ? 'Quitar de fijados' : 'Fijar esta carpeta', run: () => togglePin(S.dir) },
    { icon: 'theme', label: 'Cambiar tema', run: cycleTheme }
  ], { ...menuAt(anchor), title: 'Vista' });
}
function newMenu(anchor) {
  showMenu([
    { icon: 'file-plus', label: 'Nuevo archivo', run: () => newItem('file'), disabled: ro() },
    { icon: 'folder-plus', label: 'Nueva carpeta', run: () => newItem('dir'), disabled: ro() },
    { icon: 'upload', label: 'Subir archivos', run: () => $('#file-in').click(), disabled: ro() },
    { icon: 'paste', label: S.clip ? `Pegar ${plural(S.clip.paths.length, 'elemento', 'elementos')}` : 'Pegar', run: pasteHere, disabled: ro() || !S.clip },
    { icon: 'select', label: 'Seleccionar todo', run: selectAll }
  ], { ...menuAt(anchor), title: 'Nuevo' });
}
function setMode(m) { S.mode = m; LS.set('mode', m); renderList(false); }

/* ═════════ operaciones ═════════ */
async function newItem(kind) {
  if (ro()) return toast('Esta carpeta es de solo lectura', 'error');
  const name = await ask({ title: kind === 'dir' ? 'Nueva carpeta' : 'Nuevo archivo', body: '<p>Puedes usar rutas como <code>src/utils/ayuda.js</code> y se crean las carpetas que falten.</p>', input: { placeholder: kind === 'dir' ? 'nombre-de-carpeta' : 'nombre.txt', dirHint: kind === 'dir' }, ok: 'Crear' });
  if (!name) return;
  try {
    const r = await POST(kind === 'dir' ? 'mkdir' : 'create', { path: S.dir, name });
    await reloadDir();
    const first = r.path.slice(S.dir.length).split('/').filter(Boolean)[0];
    const it = S.items.find((x) => x.name === first);
    if (it) { S.sel.clear(); S.sel.add(it.path); syncSel(); $(`.row[data-i="${view.indexOf(view.find((x) => x.path === it.path))}"]`)?.scrollIntoView({ block: 'center' }); }
    if (kind === 'file' && dirname(r.path) === S.dir && it) openFile(it);
    else if (kind === 'file') toast('Archivo creado', '', { action: { label: 'Abrir', run: () => jumpTo(r.path, 'file') } });
    else toast('Carpeta creada');
  } catch (e) { toast(e.message, 'error'); }
}

function setClip(items, cut) {
  S.clip = { paths: items.map((x) => x.path), cut };
  clearSel(); renderClip(); renderList(false);
  toast(`${plural(items.length, 'elemento', 'elementos')} ${cut ? 'cortado' + (items.length > 1 ? 's' : '') : 'copiado' + (items.length > 1 ? 's' : '')}`);
}
async function pasteHere() {
  if (!S.clip) return;
  if (ro()) return toast('Esta carpeta es de solo lectura', 'error');
  const { paths, cut } = S.clip;
  try {
    const r = await POST('paste', { paths, dest: S.dir, move: cut });
    if (cut) S.clip = null;
    await reloadDir();
    toast(`${cut ? 'Movido' : 'Pegado'}: ${plural(r.results.length, 'elemento', 'elementos')}`);
  } catch (e) { toast(e.message, 'error'); }
}
async function duplicate(it) {
  try { const r = await POST('paste', { paths: [it.path], dest: dirname(it.path) }); await reloadDir(); toast(`Duplicado como ${basename(r.results[0].to)}`); }
  catch (e) { toast(e.message, 'error'); }
}
async function renameItem(it) {
  const name = await ask({ title: 'Renombrar', input: { value: it.name, dirHint: it.type === 'directory' }, ok: 'Renombrar' });
  if (!name || name === it.name) return;
  try {
    const r = await POST('rename', { path: it.path, name });
    if (S.open?.path === it.path) { S.open.path = r.path; S.open.name = name; $('#pv-name').textContent = name; }
    await reloadDir(); toast('Renombrado');
  } catch (e) { toast(e.message, 'error'); }
}
async function deleteItems(items) {
  const one = items.length === 1;
  const ok = await ask({ title: one ? `Eliminar “${items[0].name}”` : `Eliminar ${items.length} elementos`, body: `<p>${one && items[0].type === 'directory' ? 'Se eliminará la carpeta con todo su contenido. ' : ''}Esta acción no se puede deshacer.</p>`, ok: 'Eliminar', danger: true });
  if (!ok) return;
  try {
    const r = await POST('delete', { paths: items.map((x) => x.path) });
    if (S.open && items.some((x) => x.path === S.open.path)) { S.dirty = false; closePreview(); }
    S.sel.clear(); await reloadDir();
    if (r.failed.length) toast(`${r.failed.length} no se pudieron eliminar: ${r.failed[0].error}`, 'error'); else toast(`Eliminado${r.deleted > 1 ? 's ' + r.deleted : ''}`);
  } catch (e) { toast(e.message, 'error'); }
}
async function compress(items) {
  try { const r = await POST('compress', { paths: items.map((x) => x.path) }); clearSel(); await reloadDir(); toast(`Creado ${basename(r.path)}`); }
  catch (e) { toast(e.message, 'error'); }
}
async function extractItem(it) {
  try { const r = await POST('extract', { path: it.path }); await reloadDir(); toast(`Extraído en ${basename(r.path)}`, '', { action: { label: 'Abrir', run: () => go(r.path) } }); }
  catch (e) { toast(e.message, 'error'); }
}
function download(it) {
  const a = document.createElement('a');
  a.href = it.type === 'directory' ? `/api/archive?path=${enc(it.path)}` : rawUrl(it.path, true); a.download = '';
  document.body.appendChild(a); a.click(); a.remove();
}
function togglePin(p) {
  S.pins = S.pins.includes(p) ? S.pins.filter((x) => x !== p) : [...S.pins, p];
  LS.set('pins', S.pins); renderSidebar(); toast(S.pins.includes(p) ? 'Carpeta fijada' : 'Quitada de fijados');
}

async function showProps(it) {
  const d = $('#modal'); d.onclose = null;
  const dir = it.type === 'directory';
  d.innerHTML = `<form method="dialog"><h2>${esc(it.name)}</h2><dl class="props">
    <dt>Ruta</dt><dd>${esc(it.path)}</dd><dt>Tipo</dt><dd>${dir ? 'Carpeta' : esc(extOf(it.name) ? extOf(it.name).toUpperCase() + ' · archivo' : 'Archivo')}${it.link ? ' · enlace' : ''}</dd>
    <dt>Tamaño</dt><dd id="pp-size">${dir ? '<button type="button" class="btn small" id="pp-calc">Calcular</button>' : `${fmtSize(it.size)} (${it.size.toLocaleString('es')} bytes)`}</dd>
    ${it.modified ? `<dt>Modificado</dt><dd>${new Date(it.modified).toLocaleString('es')}</dd>` : ''}
    ${it.target ? `<dt>Apunta a</dt><dd>${esc(it.target)}</dd>` : ''}
    ${it.mode ? `<dt>Permisos</dt><dd>${fmtMode(it.mode)} (${it.mode})</dd>` : ''}
    ${!dir && CFG.get('propsHash') ? '<dt>SHA-256</dt><dd id="pp-hash" class="mono-lg">calculando…</dd>' : ''}
    ${!dir ? '<dt>Líneas</dt><dd id="pp-lines">—</dd>' : ''}</dl>
    ${it.mode && !S.info.readonly ? `<div class="perm-row"><input class="field" id="pp-mode" value="${it.mode}" inputmode="numeric" maxlength="4" aria-label="Permisos en octal"><button type="button" class="btn small" id="pp-chmod">Aplicar permisos</button></div>${dir ? '<label class="check-line"><input type="checkbox" id="pp-rec"> Aplicar también al contenido</label>' : ''}` : ''}
    <div class="dlg-actions"><button class="btn" value="cancel" formnovalidate>Cerrar</button></div></form>`;
  d.showModal();
  if (!dir) (async () => {
    try {
      const r = await GET('stat', { path: it.path, hash: CFG.get('propsHash') ? '1' : '0' });
      const h = $('#pp-hash'), l = $('#pp-lines');
      if (h && r.hash) h.innerHTML = `${esc(r.hash)} <button type="button" class="j-copy" id="pp-copyhash">copiar</button>`;
      else if (h) h.textContent = 'desactivado';
      if (l) l.textContent = r.lines == null ? 'archivo binario' : r.lines.toLocaleString('es');
      $('#pp-copyhash')?.addEventListener('click', () => copyText(r.hash));
    } catch (e) { const h = $('#pp-hash'); if (h) h.textContent = e.message; }
  })();
  $('#pp-calc')?.addEventListener('click', async () => {
    $('#pp-size').textContent = 'Calculando…';
    try { const r = await GET('size', { path: it.path }); $('#pp-size').textContent = `${fmtSize(r.size)} · ${plural(r.files, 'archivo', 'archivos')}, ${plural(r.dirs, 'carpeta', 'carpetas')}${r.partial ? ' (parcial)' : ''}`; }
    catch (e) { $('#pp-size').textContent = e.message; }
  });
  $('#pp-chmod')?.addEventListener('click', async () => {
    try { const r = await POST('chmod', { path: it.path, mode: $('#pp-mode').value.trim(), recursive: !!$('#pp-rec')?.checked }); toast(`Permisos cambiados en ${plural(r.changed, 'elemento', 'elementos')}`); reloadDir(); }
    catch (e) { toast(e.message, 'error'); }
  });
}

/* ═════════ subida y arrastre ═════════ */
function uploadFiles(files) {
  const list = [...files]; if (!list.length) return;
  if (ro()) return toast('Esta carpeta es de solo lectura', 'error');
  const total = list.reduce((a, f) => a + f.size, 0) || 1; let done = 0, sent = 0;
  const next = () => {
    if (done >= list.length) { toast(`Subido${list.length > 1 ? 's' : ''}: ${plural(list.length, 'archivo', 'archivos')}`); reloadDir(); return; }
    const f = list[done], xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/upload?${new URLSearchParams({ path: S.dir, name: f.name })}`);
    xhr.setRequestHeader('x-requested-with', 'files');
    xhr.upload.onprogress = (e) => toast(`Subiendo ${done + 1} de ${list.length} · ${Math.round(((sent + e.loaded) / total) * 100)}%`, '', { sticky: true });
    xhr.onload = () => { if (xhr.status >= 400) { let m = 'Error al subir'; try { m = JSON.parse(xhr.responseText).error; } catch { /* ignorado */ } toast(m, 'error'); } sent += f.size; done++; next(); };
    xhr.onerror = () => toast('Error de red al subir', 'error');
    xhr.send(f);
  };
  next();
}
$('#file-in').onchange = (e) => { uploadFiles(e.target.files); e.target.value = ''; };
let dragDepth = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#drop-to').textContent = S.dir; $('#drop').classList.add('on'); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').classList.remove('on'); } });
addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { dragDepth = 0; $('#drop').classList.remove('on'); if (e.dataTransfer?.files?.length) { e.preventDefault(); uploadFiles(e.dataTransfer.files); } });

/* ═════════ búsqueda ═════════ */
async function runSearch(content) {
  const q = S.filter.trim(); if (!q) return;
  try {
    const r = await GET('search', { path: S.dir, q, content: content ? 1 : 0, hidden: S.hidden ? 1 : 0 });
    S.search = { q, content, items: r.items, partial: r.partial, root: r.root }; S.limit = 1000;
    renderList(true); renderStatus();
  } catch (e) { toast(e.message, 'error'); }
}
function closeSearch() { S.search = null; S.filter = ''; $('#filter').value = ''; renderList(false); renderStatus(); }
$('#filter').addEventListener('input', (e) => { S.filter = e.target.value; if (S.search) S.search = null; renderList(false); renderStatus(); });
$('#filter').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && S.filter.trim()) { e.preventDefault(); runSearch(false); e.target.blur(); }
  if (e.key === 'Escape') { closeSearch(); e.target.blur(); }
});

/* ═════════ vista previa y editor ═════════ */
function updateDirty() { $('#pv-dirty').hidden = !S.dirty; }
const subText = (d) => `${fmtSize(d.size)} · ${fmtDate(d.modified)}`;

async function openFile(it, o = {}) {
  if (!o.force && !(await guardDirty())) return;
  let d;
  try { d = await GET('read', { path: it.path }); } catch (e) { toast(e.message, 'error'); return; }
  S.open = { ...d, item: it, original: d.content };
  S.archiveNav = null;
  S.htmlScripts = CFG.get('htmlScripts');
  S.dirty = false;
  if (CFG.get('editorTabs')) {
    const rec = { name: d.name, path: d.path, item: it };
    const i = S.tabs.findIndex((t) => t.path === d.path);
    if (i >= 0) S.tabs[i] = rec; else S.tabs.push(rec);
    if (S.tabs.length > 8) S.tabs.shift();
  } else S.tabs = [];
  renderTabs();
  if (o.push !== false) { if (history.state?.f) history.replaceState({ p: S.dir, f: d.path }, '', hashFor(S.dir, d.path)); else history.pushState({ p: S.dir, f: d.path }, '', hashFor(S.dir, d.path)); }
  $('#pv-empty').hidden = true; $('#pv-file').hidden = false;
  $('#pv-icon').src = it.icon || '/icons/default_file.svg';
  $('#pv-name').textContent = d.name; $('#pv-sub').textContent = subText(d);
  $('#app').classList.add('preview-open');
  updateDirty(); renderPvActions(d); renderPvBody(d);
  $$('.row.is-open').forEach((r) => r.classList.remove('is-open'));
  $$('.row', $('#list')).forEach((r) => { if (view[+r.dataset.i]?.path === d.path) r.classList.add('is-open'); });
}
function clearPreview() {
  S.open = null; S.archiveNav = null; S.dirty = false; S.imgGo = null; updateDirty();
  stopLogFollow(); renderTabs();
  $('#pv-file').hidden = true; $('#pv-empty').hidden = false; $('#pv-body').innerHTML = '';
  $('#app').classList.remove('preview-open', 'max-preview');
  $$('.row.is-open').forEach((r) => r.classList.remove('is-open'));
  renderEmptyPreview();
}
async function closePreview() {
  if (!(await guardDirty())) return;
  if (history.state?.f) history.back(); else clearPreview();
}
$('#pv-back').onclick = closePreview;

function renderPvActions(d) {
  const el = $('#pv-actions');
  el.innerHTML = `${d.editable ? `<button class="btn small primary" id="pv-save" title="Guardar (Ctrl+S)">${ic('save')}<span>Guardar</span></button>` : ''}<button class="icon-btn" id="pv-diff" aria-label="Comparar" title="Comparar con otro archivo">${ic('braces')}</button><button class="icon-btn" id="pv-dl" aria-label="Descargar" title="Descargar">${ic('download')}</button><button class="icon-btn" id="pv-more" aria-label="Más acciones">${ic('more')}</button>`;
  $('#pv-save')?.addEventListener('click', () => save());
  $('#pv-diff').onclick = () => showDiff(d.path);
  $('#pv-dl').onclick = () => download({ type: 'file', path: d.path });
  $('#pv-more').onclick = (e) => {
    const it = { name: d.name, path: d.path, type: 'file', size: d.size, modified: d.modified, mode: d.mode };
    showMenu([
      ...(d.editable && extOf(d.name).startsWith('json') ? [{ icon: 'braces', label: 'Formatear JSON', run: formatJson }] : []),
      ...(d.editable ? [{ icon: 'refresh', label: 'Recargar desde disco', run: reloadFile }] : []),
      { icon: 'edit', label: 'Renombrar', run: () => renameItem(it), disabled: ro() },
      { icon: 'link', label: 'Copiar ruta', run: () => copyText(d.path) },
      { icon: 'external', label: 'Abrir en otra pestaña', run: () => window.open(rawUrl(d.path), '_blank', 'noopener') },
      { icon: 'braces', label: 'Comparar con otro archivo…', run: () => showDiff(d.path) },
      { icon: 'info', label: 'Propiedades', run: () => showProps(it) },
      { sep: 1 },
      { icon: 'trash', label: 'Eliminar', danger: true, run: () => deleteItems([it]), disabled: ro() }
    ], { ...menuAt(e.currentTarget), title: d.name });
  };
}
async function reloadFile() { if (S.dirty && !(await guardDirty())) return; const it = S.open.item; S.open = null; await openFile(it, { push: false, force: true }); }

function mdToHtml(src, basePath) {
  const blocks = [];
  const baseDir = basePath ? dirname(basePath) : S.cwd;
  const t = esc(src).replace(/```[\w-]*\n([\s\S]*?)```/g, (m, c) => { blocks.push(`<pre><code>${c}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  const safeHref = (u) => {
    const raw = String(u || '').trim();
    if (/^(https?:|mailto:|#)/i.test(raw)) return raw;
    if (/^[a-z]+:/i.test(raw)) return '#';
    const rel = raw.split('#')[0].split('?')[0];
    const dir = baseDir.replace(/\/+$/, '');
    const abs = rel.startsWith('/') ? rel : (dir === '/' ? '/' + rel : dir + '/' + rel);
    return /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i.test(rel) ? previewAssetUrl(dir, rel) : ('#path=' + encodeURIComponent(abs));
  };
  const safeImg = (u) => {
    const raw = String(u || '').trim();
    if (/^(https?:|data:image\/)/i.test(raw)) return raw;
    if (/^[a-z]+:/i.test(raw)) return '';
    const rel = raw.split('#')[0].split('?')[0];
    const dir = baseDir.replace(/\/+$/, '');
    return previewAssetUrl(dir, rel);
  };
  const inline = (s) => s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => { const src = safeImg(u); return src ? `<img src="${esc(src)}" alt="${alt}" loading="lazy">` : m; })
    .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|\/|#|\.)[^)\s]*)\)/g, (m, label, u) => `<a href="${esc(safeHref(u))}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  const out = []; let list = null, para = [];
  const flushP = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushL = () => { if (list) { out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`); list = null; } };
  for (const line of t.split('\n')) {
    let m;
    if (/^\u0000\d+\u0000$/.test(line.trim())) { flushP(); flushL(); out.push(blocks[+line.trim().slice(1, -1)]); }
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flushP(); flushL(); out.push('<hr>'); }
    else if ((m = /^&gt;\s?(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if ((m = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(line))) { flushP(); const tag = /\d/.test(m[1]) ? 'ol' : 'ul'; if (!list || list.t !== tag) { flushL(); list = { t: tag, items: [] }; } list.items.push(m[2]); }
    else if (!line.trim()) { flushP(); flushL(); }
    else { flushL(); para.push(line.trim()); }
  }
  flushP(); flushL();
  return out.join('');
}

function renderPvBody(d) {
  S.imgGo = null;
  const body = $('#pv-body'), name = d.name, ext = extOf(name);
  if (d.archive && CFG.get('archBrowse')) return renderArchiveBrowser(d);
  if (d.editable || d.truncated) return viewEditor(d, ext);
  if (d.mime.startsWith('image/')) renderImagePreview(d);
  else if (d.mime.startsWith('video/')) body.innerHTML = `<div class="media-stage"><video src="${rawUrl(d.path)}" controls playsinline preload="metadata"></video></div>`;
  else if (d.mime.startsWith('audio/')) body.innerHTML = `<div class="media-stage"><audio src="${rawUrl(d.path)}" controls preload="metadata"></audio></div>`;
  else if (d.mime === 'application/pdf') {
    body.innerHTML = navigator.pdfViewerEnabled
      ? `<div class="view-box"><iframe src="${rawUrl(d.path)}" title="${esc(name)}"></iframe></div>`
      : `<div class="card"><img src="${S.open.item.icon}" alt=""><strong>Documento PDF</strong><p>${fmtSize(d.size)}</p><div class="row-btns"><a class="btn primary" href="${rawUrl(d.path)}" target="_blank" rel="noopener">${ic('external')}<span>Abrir</span></a><a class="btn" href="${rawUrl(d.path, true)}" download>${ic('download')}<span>Descargar</span></a></div></div>`;
  } else if (CFG.get('csvTable') && /\.(csv|tsv|tab)$/i.test(name)) renderCsvPreview(d);
  else if (CFG.get('jsonTree') && /\.(json|jsonc|json5)$/i.test(name)) renderJsonPreview(d);
  else if (CFG.get('logColors') && /\.(log|out|trace)$/i.test(name)) renderLogPreview(d);
  else {
    body.innerHTML = `<div class="card"><img src="${S.open.item.icon}" alt=""><strong>${d.archive ? 'Archivo comprimido' : 'Archivo binario'}</strong><p>${esc(name)}<br>${fmtSize(d.size)} · ${esc(d.mime)}${d.mode ? ' · ' + fmtMode(d.mode) : ''}</p><div class="row-btns"><a class="btn primary" href="${rawUrl(d.path, true)}" download>${ic('download')}<span>Descargar</span></a>${d.archive && !ro() ? `<button class="btn" id="pv-extract">${ic('archive')}<span>Extraer aquí</span></button>` : ''}</div></div>`;
    $('#pv-extract')?.addEventListener('click', () => extractItem(S.open.item));
  }
}

function viewEditor(d, ext) {
  const kind = ['md', 'markdown'].includes(ext) ? 'md' : ['html', 'htm'].includes(ext) ? 'html' : ext === 'svg' ? 'svg'
    : ['json', 'jsonc', 'json5'].includes(ext) ? 'json' : ['csv', 'tsv', 'tab'].includes(ext) ? 'csv' : ['log', 'out', 'trace'].includes(ext) ? 'log' : null;
  const body = $('#pv-body');
  body.innerHTML = `${kind ? `<div class="tabs" role="tablist"><button class="tab" role="tab" aria-selected="true" data-tab="code">${kind === 'md' ? 'Editar' : 'Código'}</button><button class="tab" role="tab" aria-selected="false" data-tab="view">Vista${{ svg: ' SVG', html: ' HTML', json: ' JSON', csv: ' tabla', log: ' registro' }[kind] || ''}</button></div>` : ''}
    <div class="ed" id="ed">${d.truncated ? `<div class="ed-note">${esc(d.reason)}</div>` : ''}
      <div class="ed-find" id="ed-find" hidden><input class="field" id="fd-q" placeholder="Buscar…" aria-label="Buscar en el archivo"><input class="field" id="fd-r" placeholder="Reemplazar…" aria-label="Reemplazar"><button class="btn small" id="fd-prev">↑</button><button class="btn small" id="fd-next">↓</button><button class="btn small" id="fd-one">Reemplazar</button><button class="btn small" id="fd-all">Todo</button><button class="btn small" id="fd-close">✕</button><span class="count" id="fd-count"></span></div>
      <div class="ed-wrap"><div class="gutter" id="gut" aria-hidden="true"></div><textarea id="ta" aria-label="Contenido de ${esc(d.name)}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" ${d.editable ? '' : 'readonly'}></textarea></div>
      <div class="ed-status"><span id="pos">Ln 1, Col 1</span><span id="cnt"></span><span>UTF-8</span>${d.editable ? '' : '<span>solo lectura</span>'}</div></div>
    <div class="view-box" id="vbox" hidden></div>`;
  const ta = $('#ta'), gut = $('#gut'); ta.value = d.content;
  let lines = 0, raf = 0;
  const update = () => {
    raf = 0;
    const v = ta.value, n = (v.match(/\n/g) || []).length + 1;
    if (n !== lines) { lines = n; gut.hidden = n > 30000; if (!gut.hidden) gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); }
    const pos = ta.selectionStart, before = v.slice(0, pos), ln = (before.match(/\n/g) || []).length + 1;
    $('#pos').textContent = `Ln ${ln}, Col ${pos - before.lastIndexOf('\n')}`;
    $('#cnt').textContent = `${plural(n, 'línea', 'líneas')} · ${v.length.toLocaleString('es')} car.`;
  };
  const sched = () => { if (!raf) raf = requestAnimationFrame(update); };
  update();
  ta.addEventListener('input', () => { S.dirty = ta.value !== S.open.original; updateDirty(); sched(); });
  ['keyup', 'click', 'select', 'focus'].forEach((ev) => ta.addEventListener(ev, sched));
  ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !ta.readOnly) {
      e.preventDefault();
      if (!document.execCommand('insertText', false, '  ')) { ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') { e.preventDefault(); toggleFind(true, true); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') { e.preventDefault(); goToLine(); }
  });
  if (kind) $$('.tab', body).forEach((tab) => tab.addEventListener('click', () => {
    const view = tab.dataset.tab === 'view';
    $$('.tab', body).forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    $('#ed').hidden = view; const box = $('#vbox'); box.hidden = !view;
    if (!view) return;
    const v = ta.value;
    if (kind === 'md') box.innerHTML = `<div class="md">${mdToHtml(v, d.path)}</div>`;
    else if (kind === 'svg') renderSvgView(d, box, v);
    else if (kind === 'html') renderHtmlView(d, box, v);
    else if (kind === 'json') box.innerHTML = jsonTreeHtml(v);
    else if (kind === 'csv') box.innerHTML = csvTableHtml(v);
    else if (kind === 'log') box.innerHTML = logLinesHtml(v);
    else { box.innerHTML = ''; box.appendChild(makeFrame(v, false, 'Vista previa')); }
  }));
  wireFind(ta);
  if (CFG.get('autoSave') && d.editable) wireAutoSave(ta);
  stopLogFollow();
}

function formatJson() {
  const ta = $('#ta'); if (!ta) return;
  try { ta.value = JSON.stringify(JSON.parse(ta.value), null, 2) + '\n'; ta.dispatchEvent(new Event('input')); toast('JSON formateado'); }
  catch (e) { toast('JSON inválido: ' + e.message, 'error'); }
}

async function save(force = false) {
  const o = S.open; if (!o?.editable) return;
  const content = $('#ta').value;
  try {
    const r = await POST('write', { path: o.path, content, mtime: o.modified, force });
    Object.assign(o, { original: content, modified: r.modified, size: r.size });
    S.dirty = false; updateDirty(); $('#pv-sub').textContent = subText(o); toast('Guardado'); reloadDir();
  } catch (e) {
    if (e.code === 'CONFLICT') {
      const ok = await ask({ title: 'El archivo cambió en disco', body: '<p>Otra herramienta lo modificó después de que lo abriste. ¿Quieres sobrescribirlo con tu versión?</p>', ok: 'Sobrescribir', cancel: 'Cancelar', danger: true });
      if (ok) return save(true);
    } else toast(e.message, 'error');
  }
}

/* ═════════ vista previa adaptable de imágenes + carrusel ═════════ */
const IMG_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'jfif', 'apng'];
function siblingImages() {
  const base = (S.search ? S.search.items : S.items) || [];
  return base
    .filter((x) => x.type === 'file' && !/\.svg$/i.test(x.name) && (IMG_EXT.includes(extOf(x.name)) || String(x.mime || '').startsWith('image/')))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
function renderImagePreview(d) {
  const body = $('#pv-body');
  const imgs = siblingImages();
  const idx = imgs.findIndex((x) => x.path === d.path);
  const many = imgs.length > 1;
  let scale = 1, mode = 0; const modes = ['contain', 'cover', 'actual']; const labels = { contain: 'contener', cover: 'cubrir', actual: 'real' };
  body.innerHTML = `<div class="pv-tools">
      ${many ? '<button class="icon-btn nav-btn" id="im-prev" title="Anterior (←)" aria-label="Imagen anterior">‹</button>' : ''}
      <span class="pill">${esc(subText(d))}</span>
      ${many ? `<span class="pill" id="im-count">${idx >= 0 ? idx + 1 : '·'} / ${imgs.length}</span><button class="icon-btn nav-btn" id="im-next" title="Siguiente (→)" aria-label="Imagen siguiente">›</button>` : ''}
      <span class="grow"></span>
      <div class="zoom-tools">
        <button class="btn small" id="im-fit" title="Ajuste">ajuste: ${labels.contain}</button>
        <button class="icon-btn" id="im-out" title="Alejar">−</button><button class="icon-btn" id="im-in" title="Acercar">+</button>
        <button class="btn small" id="im-reset">100%</button></div></div>
    <div class="img-stage fit-contain" id="stage"><img id="stage-img" src="${rawUrl(d.path)}" alt="${esc(d.name)}"></div>`;
  const stage = $('#stage'), img = $('#stage-img');
  const apply = () => { img.style.transform = `scale(${scale})`; $('#im-reset').textContent = Math.round(scale * 100) + '%'; };
  img.onload = () => { $('#pv-sub').textContent = `${img.naturalWidth}×${img.naturalHeight} · ${subText(d)}`; };
  const go = (delta) => {
    if (!many) return;
    const n = imgs.length, from = idx >= 0 ? idx : 0;
    const next = imgs[(((from + delta) % n) + n) % n];
    if (next && next.path !== d.path) openFile(next, { push: false });
  };
  S.imgGo = go;
  $('#im-in').onclick = () => { scale = Math.min(8, scale + 0.2); apply(); };
  $('#im-out').onclick = () => { scale = Math.max(0.1, scale - 0.2); apply(); };
  $('#im-reset').onclick = () => { scale = 1; img.classList.remove('zoom'); stage.classList.remove('zoom'); apply(); };
  $('#im-fit').onclick = () => {
    mode = (mode + 1) % modes.length;
    stage.classList.remove('fit-contain', 'fit-cover', 'fit-actual');
    stage.classList.add('fit-' + modes[mode]);
    $('#im-fit').textContent = 'ajuste: ' + labels[modes[mode]];
    if (modes[mode] === 'actual') img.classList.add('zoom');
    else img.classList.remove('zoom');
    scale = 1; apply();
  };
  if (many) { $('#im-prev').onclick = () => go(-1); $('#im-next').onclick = () => go(1); }
  stage.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); scale = Math.min(8, Math.max(0.1, scale + (e.deltaY < 0 ? 0.1 : -0.1))); apply();
  }, { passive: false });
  let tx = 0, ty = 0;
  stage.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ═════════ explorador interno de archivos comprimidos ═════════ */
const archRaw = (p, e, dl) => `/api/archive-raw?${new URLSearchParams({ path: p, entry: e, ...(dl ? { download: '1' } : {}) })}`;

async function renderArchiveBrowser(d) {
  const body = $('#pv-body');
  const nav = (S.archiveNav = { file: d.path, name: d.name, dir: '', entries: null, query: '', sort: LS.get('archSort', 'name') });
  body.innerHTML = `<div class="arch-wrap">
    <div class="pv-tools"><span class="pill">viendo dentro sin extraer</span><span class="grow"></span>
      <input class="field arch-search" id="arch-search" placeholder="Buscar dentro…" aria-label="Buscar dentro del comprimido">
      <select class="field" id="arch-sort" aria-label="Ordenar contenido"><option value="name">por nombre</option><option value="size">por tamaño</option><option value="type">por tipo</option></select>
      <button class="btn small" id="arch-up">↑ subir</button>
      ${!ro() ? '<button class="btn small" id="arch-extract">extraer aquí</button>' : ''}</div>
    <div class="arch-crumbs" id="arch-crumbs"></div>
    <div class="arch-list" id="arch-list"><div class="arch-loading">Leyendo contenido…</div></div>
    <div class="arch-preview" id="arch-preview"><div class="empty">${ic('archive')}<strong>Elige un archivo de la lista</strong><span>Se previsualiza aquí sin extraer el comprimido.</span></div></div>
  </div>`;
  $('#arch-up').onclick = () => { if (!nav.dir) return; const p = nav.dir.split('/').filter(Boolean); p.pop(); nav.dir = p.join('/'); renderArchiveDir(); };
  $('#arch-extract')?.addEventListener('click', () => extractItem(S.open.item));
  $('#arch-sort').value = nav.sort;
  $('#arch-sort').onchange = (e) => { nav.sort = e.target.value; LS.set('archSort', nav.sort); renderArchiveDir(); };
  $('#arch-search').oninput = (e) => { nav.query = e.target.value.trim().toLowerCase(); renderArchiveDir(); };
  try {
    nav.entries = (await GET('archive-list', { path: nav.file })).entries || [];
    renderArchiveDir();
  } catch (e) {
    $('#arch-list').innerHTML = `<div class="empty">${ic('archive')}<strong>No se pudo leer el comprimido</strong><span>${esc(e.message)}</span></div>`;
  }
}

function renderArchiveDir() {
  const nav = S.archiveNav; if (!nav) return;
  const crumbs = $('#arch-crumbs'), list = $('#arch-list');
  const parts = nav.dir ? nav.dir.split('/').filter(Boolean) : [];
  let acc = '';
  crumbs.innerHTML = `<button class="crumb" data-dir="">${esc(nav.name)}</button>` + parts.map((p) => { acc = (acc ? acc + '/' : '') + p; return `<span>/</span><button class="crumb" data-dir="${esc(acc)}">${esc(p)}</button>`; }).join('');
  crumbs.querySelectorAll('.crumb').forEach((b) => b.onclick = () => { nav.dir = b.dataset.dir; renderArchiveDir(); });
  const dir = nav.dir;
  let here = (nav.entries || []).filter((x) => dir ? dirname(x.name) === dir : !x.name.includes('/'));
  if (nav.query) here = here.filter((x) => basename(x.name).toLowerCase().includes(nav.query));
  const key = nav.sort === 'size' ? (a, b) => b.size - a.size : nav.sort === 'type' ? (a, b) => extOf(a.name).localeCompare(extOf(b.name)) : (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const rows = here.filter((x) => x.type === 'directory').sort(key).concat(here.filter((x) => x.type !== 'directory').sort(key));
  list.innerHTML = rows.length ? rows.map((x) => {
    const rel = x.name.slice(dir ? dir.length + 1 : 0);
    const isDir = x.type === 'directory';
    return `<div class="arch-row ${isDir ? 'is-dir' : ''}" data-entry="${esc(x.name)}" data-type="${x.type}">
      <img src="${isDir ? '/icons/default_folder.svg' : x.icon}" alt="">
      <span class="arch-name">${esc(rel)}${isDir ? '/' : ''}</span>
      <span class="arch-size">${isDir ? '—' : fmtSize(x.size)}</span>
      ${!isDir && !ro() ? `<button class="arch-x" data-x="${esc(x.name)}" title="Extraer este archivo aquí">↓ aquí</button>` : '<span></span>'}</div>`;
  }).join('') : `<div class="arch-loading">${nav.query ? 'Sin coincidencias.' : 'Esta carpeta está vacía.'}</div>`;
  list.querySelectorAll('.arch-x').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    try { const r = await POST('archive-extract-one', { path: nav.file, entry: b.dataset.x, dest: S.dir }); toast(`Extraído ${r.name}`); reloadDir(); }
    catch (err) { toast(err.message, 'error'); }
  });
  list.querySelectorAll('.arch-row').forEach((r) => r.onclick = () => {
    list.querySelectorAll('.arch-row').forEach((x) => x.classList.remove('is-sel'));
    r.classList.add('is-sel');
    if (r.dataset.type === 'directory') { S.archiveNav.dir = r.dataset.entry; renderArchiveDir(); }
    else previewArchiveEntry(r.dataset.entry);
  });
}

async function previewArchiveEntry(name) {
  const nav = S.archiveNav, box = $('#arch-preview'); if (!nav || !box) return;
  box.innerHTML = `<div class="arch-loading">Cargando vista previa…</div>`;
  try {
    const r = await GET('archive-read', { path: nav.file, entry: name });
    const src = archRaw(nav.file, name), dl = archRaw(nav.file, name, true);
    const head = `<div class="pv-tools"><span class="pill">${esc(name)}</span><span class="grow"></span><a class="btn small" href="${dl}" download>descargar</a></div>`;
    if (r.mime === 'image/svg+xml' && r.editable) {
      box.innerHTML = head + '<div class="view-box" id="arch-svg"></div>';
      $('#arch-svg').appendChild(makeFrame(svgDoc(r.content, null), true, 'SVG animado'));
    } else if (/\.(csv|tsv|tab)$/i.test(name) && r.editable) box.innerHTML = head + `<div class="view-box">${csvTableHtml(r.content)}</div>`;
    else if (/\.(json|jsonc|json5)$/i.test(name) && r.editable) box.innerHTML = head + `<div class="view-box">${jsonTreeHtml(r.content)}</div>`;
    else if (/\.(log|out|trace)$/i.test(name) && r.editable) box.innerHTML = head + `<div class="view-box">${logLinesHtml(r.content)}</div>`;
    else if (r.mime.startsWith('image/')) {
      box.innerHTML = head + `<div class="img-stage arch-img-stage"><img src="${src}" alt="${esc(name)}"></div>`;
      const img = box.querySelector('img'); img.onclick = () => img.parentElement.classList.toggle('zoom');
    } else if (r.mime.startsWith('video/')) box.innerHTML = head + `<div class="media-stage"><video src="${src}" controls playsinline preload="metadata"></video></div>`;
    else if (r.mime.startsWith('audio/')) box.innerHTML = head + `<div class="media-stage"><audio src="${src}" controls preload="metadata"></audio></div>`;
    else if (r.mime === 'application/pdf') box.innerHTML = head + `<div class="view-box"><iframe src="${src}" title="${esc(name)}"></iframe></div>`;
    else if (r.editable) {
      box.innerHTML = head + `<textarea class="arch-text" readonly spellcheck="false"></textarea>`;
      box.querySelector('textarea').value = r.content || '';
    } else box.innerHTML = head + `<div class="card"><strong>${esc(basename(name))}</strong><p>${fmtSize(r.size)} · ${esc(r.mime)}</p><a class="btn primary" href="${dl}" download>${ic('download')}<span>Descargar</span></a></div>`;
  } catch (e) { box.innerHTML = `<div class="card"><strong>No se pudo previsualizar</strong><p>${esc(e.message)}</p></div>`; }
}

/* ═════════ ir a ruta ═════════ */
const GO = { timer: 0, items: [], hl: -1 };
function openGo() {
  hideMenu(); $('#app').classList.remove('drawer');
  const d = $('#go-dlg'); if (d.open) return;
  const i = $('#go-in'); i.value = S.dir + (S.dir.endsWith('/') ? '' : '/');
  $('#go-msg').textContent = ''; GO.hl = -1;
  $('#go-chips').innerHTML = S.info.places.slice(0, 6).map((p) => `<button type="button" class="chip" data-path="${esc(p.path)}">${ic({ home: 'home', usr: 'chip', shared: 'phone', downloads: 'download', tmp: 'clock', system: 'disk' }[p.id] || 'folder')}${esc(p.label)}</button>`).join('');
  d.showModal(); i.focus(); i.select(); goSuggest();
}
function closeGo() { $('#go-dlg').close(); }
function goDefaultList() {
  const sec = (title, paths, icon) => paths.length ? `<div class="g-title">${title}</div>` + paths.map((p) => `<div class="g-row" data-path="${esc(p)}" data-type="directory" role="button" tabindex="0">${ic(icon)}<span class="g-txt"><b>${esc(basename(p))}</b><small>${esc(p)}</small></span><button type="button" class="g-go" data-go aria-label="Ir">${ic('go')}</button></div>`).join('') : '';
  $('#go-list').innerHTML = sec('Fijadas', S.pins, 'pin') + sec('Recientes', S.recents.filter((p) => !S.pins.includes(p) && p !== S.dir), 'clock');
  GO.items = [];
}
async function goSuggest() {
  const v = $('#go-in').value;
  if (!v.trim()) return goDefaultList();
  try {
    const r = await GET('complete', { input: v, base: S.dir }, { quiet: true });
    if ($('#go-in').value !== v) return;
    GO.items = r.items; GO.hl = -1;
    $('#go-list').innerHTML = r.items.length
      ? r.items.map((x, i) => `<div class="g-row" data-i="${i}" role="button" tabindex="0"><img src="${x.icon}" alt=""><span class="g-txt"><b>${esc(x.name)}${x.type === 'directory' ? '/' : ''}</b><small>${esc(x.path)}</small></span><button type="button" class="g-go" data-go aria-label="Ir">${ic('go')}</button></div>`).join('')
      : '<div class="g-title">Sin coincidencias en esa carpeta. Pulsa Ir para probar la ruta tal cual.</div>';
  } catch { /* ignorado */ }
}
function goHighlight(n) {
  const rows = $$('.g-row', $('#go-list')); if (!rows.length) return;
  GO.hl = (n + rows.length) % rows.length;
  rows.forEach((r, i) => r.classList.toggle('hl', i === GO.hl)); rows[GO.hl].scrollIntoView({ block: 'nearest' });
}
async function jumpTo(p, type) {
  closeGo();
  if (type === 'directory') return go(p);
  if (dirname(p) !== S.dir && !(await go(dirname(p)))) return;
  const it = S.items.find((x) => x.path === p); if (it) openFile(it);
}
async function goSubmit() {
  const v = $('#go-in').value.trim(); if (!v) return;
  if (GO.hl >= 0 && GO.items[GO.hl]) { const x = GO.items[GO.hl]; return jumpTo(x.path, x.type); }
  try {
    const r = await GET('resolve', { input: v, base: S.dir });
    if (!r.exists) { $('#go-msg').textContent = `No existe: ${r.path}`; return; }
    jumpTo(r.path, r.type);
  } catch (e) { $('#go-msg').textContent = e.message; }
}
$('#go-form').addEventListener('submit', (e) => { e.preventDefault(); goSubmit(); });
$('#go-in').addEventListener('input', () => { $('#go-msg').textContent = ''; clearTimeout(GO.timer); GO.timer = setTimeout(goSuggest, 70); });
$('#go-in').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); goHighlight(GO.hl + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); goHighlight(GO.hl - 1); }
  else if (e.key === 'Tab' && GO.items.length) {
    e.preventDefault(); const x = GO.items[GO.hl >= 0 ? GO.hl : 0];
    $('#go-in').value = x.path + (x.type === 'directory' ? '/' : ''); goSuggest();
  }
});
$('#go-clear').onclick = () => { const i = $('#go-in'); i.value = ''; i.focus(); goSuggest(); };
$('#go-close').onclick = closeGo;
$('#go-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) jumpTo(c.dataset.path, 'directory'); });
$('#go-list').addEventListener('click', (e) => {
  const row = e.target.closest('.g-row'); if (!row) return;
  const direct = !!e.target.closest('[data-go]');
  const x = row.dataset.i != null ? GO.items[+row.dataset.i] : { path: row.dataset.path, type: row.dataset.type };
  if (direct || x.type !== 'directory' || row.dataset.i == null) return jumpTo(x.path, x.type);
  $('#go-in').value = x.path + '/'; $('#go-in').focus(); goSuggest();
});
$('#go-dlg').addEventListener('click', (e) => { if (e.target === $('#go-dlg')) closeGo(); });

/* ═════════ barra lateral, tema y botones ═════════ */
function characterIcon() {
  const k = document.documentElement.dataset.skin || 'soi';
  return `/characters/${['soi', 'nagi', 'rena'].includes(k) ? k : 'soi'}.svg`;
}
function applyTheme() {
  const t = localStorage.getItem('files.theme') || 'auto';
  let k = localStorage.getItem('files.skin') || 'soi';
  if (!['soi', 'nagi', 'rena'].includes(k)) k = 'soi';
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.skin = k;
  $('#theme-label').textContent = ({ soi: 'SOI', nagi: 'Nagi', rena: 'Rena' })[k] + ' · ' + ({ auto: 'auto', light: 'claro', dark: 'oscuro' })[t];
  const icon = `/characters/${k}.svg`;
  const fav = document.querySelector('link[rel="icon"]'); if (fav) fav.href = icon;
  const pe = $('#pv-empty img'); if (pe) pe.src = icon;
  const ts = $('#theme-sym'); if (ts) ts.src = `/characters/${k}-sub.svg`;
  setTimeout(() => { $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); }, 0);
}
function cycleTheme() {
  const order = ['auto', 'light', 'dark'], cur = localStorage.getItem('files.theme') || 'auto';
  try { localStorage.setItem('files.theme', order[(order.indexOf(cur) + 1) % 3]); } catch { /* ignorado */ }
  applyTheme();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

const openDrawer = () => $('#app').classList.add('drawer');
const closeDrawer = () => $('#app').classList.remove('drawer');
$('#menu-btn').onclick = openDrawer; $('#side-close').onclick = closeDrawer; $('#scrim').onclick = closeDrawer;
$('#bn-places').onclick = openDrawer; $('#bn-go').onclick = openGo; $('#bn-new').onclick = (e) => newMenu(e.currentTarget);
$('#go-btn').onclick = openGo;
$('#theme-btn').onclick = cycleTheme;
$('#back-btn').onclick = () => history.back(); $('#fwd-btn').onclick = () => history.forward();
$('#up-btn').onclick = () => S.parent && go(S.parent, { dirn: 'back' });
$('#refresh-btn').onclick = reloadDir;
$('#pin-btn').onclick = () => togglePin(S.dir);
$('#view-btn').onclick = (e) => viewMenu(e.currentTarget);
$('#new-btn').onclick = (e) => newMenu(e.currentTarget);
$('#sel-clear').onclick = clearSel;
$('#selbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sel]'); if (!b) return;
  const items = selItems();
  ({ copy: () => setClip(items, false), cut: () => setClip(items, true), compress: () => compress(items), delete: () => deleteItems(items) })[b.dataset.sel]();
});
$('#crumbs').addEventListener('click', (e) => { const c = e.target.closest('.crumb'); if (c) go(c.dataset.path, { dirn: c.dataset.path.length < S.dir.length ? 'back' : 'fwd' }); });
$('#sidebar').addEventListener('click', (e) => {
  const un = e.target.closest('[data-unpin]');
  if (un) { e.stopPropagation(); togglePin(un.dataset.unpin); return; }
  const p = e.target.closest('[data-path]'); if (p) go(p.dataset.path);
});
$('#sidebar').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const p = e.target.closest('.place[data-path]'); if (p && !e.target.closest('button')) go(p.dataset.path); } });

/* ═════════ atajos de teclado ═════════ */
document.addEventListener('keydown', (e) => {
  const typing = e.target.matches?.('input, textarea, select, [contenteditable]');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's' && S.open?.editable) { e.preventDefault(); save(); return; }
  if ((mod && (e.key.toLowerCase() === 'l' || e.key.toLowerCase() === 'k')) || (e.altKey && e.key.toLowerCase() === 'd')) { e.preventDefault(); openGo(); return; }
  if (e.key === 'Escape') {
    if ($('#sheet').classList.contains('open')) { hideMenu(); return; }
    if (document.querySelector('dialog[open]')) return;
    if ($('#app').classList.contains('drawer')) { closeDrawer(); return; }
    if (S.sel.size) { clearSel(); return; }
    if (S.search) { closeSearch(); return; }
    if (S.open && matchMedia('(max-width: 760px)').matches) { closePreview(); return; }
    return;
  }
  if (typing || document.querySelector('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); $('#filter').focus(); }
  else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); }
  else if (mod && e.key.toLowerCase() === 'c' && S.sel.size) { e.preventDefault(); setClip(selItems(), false); }
  else if (mod && e.key.toLowerCase() === 'x' && S.sel.size && !ro()) { e.preventDefault(); setClip(selItems(), true); }
  else if (mod && e.key.toLowerCase() === 'v' && S.clip) { e.preventDefault(); pasteHere(); }
  else if (e.key === 'Delete' && S.sel.size && !ro()) { e.preventDefault(); deleteItems(selItems()); }
  else if (e.key === 'F2' && S.sel.size === 1) { e.preventDefault(); renameItem(selItems()[0]); }
  else if (e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newItem(e.shiftKey ? 'dir' : 'file'); }
  else if ((e.key === 'Backspace' || (e.altKey && e.key === 'ArrowUp')) && S.parent) { e.preventDefault(); go(S.parent, { dirn: 'back' }); }
});

/* ═════════ arranque ═════════ */
function splashProgress(pct, step) {
  const f = $('#splash-fill'), p = $('#splash-pct'), s = $('#splash-step');
  const v = Math.max(0, Math.min(100, pct));
  if (f) f.style.width = v + '%';
  if (p) p.textContent = Math.round(v) + '%';
  if (s && step) s.textContent = step;
}
async function init() {
  const t0 = performance.now();
  applyTheme();
  splashProgress(14, 'Iniciando…');
  try {
    S.info = await GET('info');
    $('#ver').textContent = 'v' + S.info.version;
    const sv = $('#splash-ver'); if (sv) sv.textContent = 'v' + S.info.version;
    $('#new-btn').disabled = S.info.readonly;
    splashProgress(46, 'Conectando…');
    const h = parseHash();
    let ok = h.p ? await go(h.p, { replace: true, force: true }) : false;
    if (!ok) ok = await go(S.info.start, { replace: true, force: true });
    splashProgress(86, 'Preparando…');
    if (ok && h.f && h.p === S.dir) { const it = S.items.find((x) => x.path === h.f); if (it) await openFile(it); }
    splashProgress(100, 'Listo');
  } catch (e) {
    const sn = $('#splash').querySelector('.splash-name'); if (sn) sn.textContent = e.message;
    const sp = $('#splash-step'); if (sp) sp.textContent = 'Error al iniciar';
    return;
  }
  setTimeout(() => document.body.classList.add('ready'), Math.max(0, 450 - (performance.now() - t0)));
}
init();

/* ═════════ mejoras: vistas, datos, diff, pestañas y ajustes ═════════ */
function assetBase(file) {
  const dir = dirname(file);
  const bytes = new TextEncoder().encode(dir);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  const enc = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${location.origin}/api/preview-asset/${enc}/`;
}
function makeFrame(doc, scripts, title) {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', scripts ? 'allow-scripts allow-forms allow-popups' : '');
  f.title = title || 'Vista previa';
  f.className = 'pv-frame';
  f.srcdoc = doc;
  return f;
}
function svgDoc(content, file, bg = S.svgBg, scale = 1) {
  const base = file && CFG.get('svgAssets') ? `<base href="${esc(assetBase(file))}">` : '';
  const back = bg === 'light' ? '#fff' : bg === 'dark' ? '#111' : 'repeating-conic-gradient(#d7d7d7 0% 25%, #fff 0% 50%) 50% / 20px 20px';
  return `<!doctype html><html><head><meta charset="utf-8">${base}<style>
  html,body{margin:0;width:100%;height:100%;overflow:auto;background:${back}}
  body{display:flex;align-items:center;justify-content:center;min-width:100%;min-height:100%}
  svg{width:100%;height:100%;max-width:100%;max-height:100%;display:block;transform:scale(${scale});transform-origin:center center}
  </style></head><body>${content}</body></html>`;
}
function htmlDoc(src, file, scripts) {
  const base = CFG.get('svgAssets') ? `<base href="${esc(assetBase(file))}">` : '';
  const inject = `<meta charset="utf-8">${base}<style>
  html{height:100%}
  body{margin:0;min-height:100%;overflow-x:hidden}
  *,*::before,*::after{box-sizing:border-box}
  img,video,canvas,iframe,embed,object{max-width:100%;height:auto}
  table{max-width:100%}
  </style>`;
  if (/<head[^>]*>/i.test(src)) return src.replace(/<head[^>]*>/i, (m) => m + inject);
  if (/<html[^>]*>/i.test(src)) return src.replace(/<html[^>]*>/i, (m) => m + `<head>${inject}</head>`);
  return `<!doctype html><html><head>${inject}</head><body>${src}</body></html>`;
}
function renderSvgView(d, box, content) {
  stopLogFollow();
  const tools = document.createElement('div'); tools.className = 'pv-tools';
  const wrap = document.createElement('div'); wrap.className = 'pv-frame-wrap';
  box.innerHTML = ''; box.append(tools, wrap);
  let scale = 1;
  const paint = () => {
    tools.innerHTML = `<span class="pill">SVG · ${S.svgMode === 'anim' && CFG.get('svgAnim') ? 'animado' : 'estático'}</span><span class="grow"></span>
      <button class="btn small" id="sv-mode">${S.svgMode === 'anim' ? 'ver estático' : 'ver animado'}</button>
      <button class="btn small" id="sv-bg">fondo: ${S.svgBg === 'checker' ? 'ajedrez' : S.svgBg}</button>
      <button class="icon-btn" id="sv-out" title="Alejar">−</button><button class="icon-btn" id="sv-in" title="Acercar">+</button>
      <button class="btn small" id="sv-reset">100%</button>`;
    wrap.innerHTML = '';
    if (S.svgMode === 'static' || !CFG.get('svgAnim')) {
      const stage = document.createElement('div'); stage.className = 'img-stage fit-contain'; stage.style.flex = '1';
      const img = document.createElement('img'); img.src = rawUrl(d.path); img.alt = d.name; img.style.transform = `scale(${scale})`;
      stage.appendChild(img); wrap.appendChild(stage);
    } else wrap.appendChild(makeFrame(svgDoc(content, d.path, S.svgBg, scale), true, 'SVG animado'));
    $('#sv-reset').textContent = Math.round(scale * 100) + '%';
    $('#sv-mode').onclick = () => { S.svgMode = S.svgMode === 'anim' ? 'static' : 'anim'; paint(); };
    $('#sv-bg').onclick = () => { S.svgBg = { checker: 'light', light: 'dark', dark: 'checker' }[S.svgBg]; paint(); };
    $('#sv-in').onclick = () => { scale = Math.min(6, scale + .2); paint(); };
    $('#sv-out').onclick = () => { scale = Math.max(.1, scale - .2); paint(); };
    $('#sv-reset').onclick = () => { scale = 1; paint(); };
  };
  paint();
}
function renderHtmlView(d, box, content) {
  stopLogFollow();
  const tools = document.createElement('div'); tools.className = 'pv-tools';
  const wrap = document.createElement('div'); wrap.className = 'pv-frame-wrap';
  box.innerHTML = ''; box.append(tools, wrap);
  const paint = () => {
    tools.innerHTML = `<span class="pill">HTML · scripts ${S.htmlScripts ? 'activos' : 'bloqueados'}</span><span class="grow"></span>
      <button class="btn small" id="ht-scripts">scripts: ${S.htmlScripts ? 'sí' : 'no'}</button>
      <button class="btn small" id="ht-phone">${S.htmlPhone ? 'escritorio' : 'móvil'}</button>
      <button class="btn small" id="ht-reload">recargar</button>`;
    wrap.className = 'pv-frame-wrap html-stage' + (S.htmlPhone ? ' phone' : '');
    wrap.innerHTML = '';
    wrap.appendChild(makeFrame(htmlDoc(content, d.path, S.htmlScripts), S.htmlScripts, 'Vista HTML'));
    $('#ht-scripts').onclick = () => { S.htmlScripts = !S.htmlScripts; paint(); };
    $('#ht-phone').onclick = () => { S.htmlPhone = !S.htmlPhone; paint(); };
    $('#ht-reload').onclick = () => { const v = $('#ta')?.value || ''; wrap.innerHTML = ''; wrap.appendChild(makeFrame(htmlDoc(v, d.path, S.htmlScripts), S.htmlScripts, 'Vista HTML')); };
  };
  paint();
}
function parseTable(text) {
  const line = text.split(/\r?\n/).find(Boolean) || '';
  const sep = (line.split('\t').length > line.split(',').length) ? '\t' : ',';
  const rows = []; let row = [], cur = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += c; }
    else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function csvTableHtml(text) {
  const rows = parseTable(text).slice(0, 600);
  if (!rows.length) return '<div class="card">Tabla vacía</div>';
  const cols = Math.max(...rows.map((r) => r.length));
  const cell = (v) => esc(v ?? '');
  return `<div class="pv-tools"><span class="pill">${rows.length} filas · ${cols} columnas</span><span class="grow"></span><span class="pill">clic en el encabezado para ordenar</span></div>
  <div class="csv-wrap"><table><thead><tr>${Array.from({ length: cols }, (_, i) => `<th data-csv-col="${i}">${cell(rows[0][i] || '')}</th>`).join('')}</tr></thead>
  <tbody>${rows.slice(1).map((r) => `<tr>${Array.from({ length: cols }, (_, i) => `<td>${cell(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function jsonNode(v, k, depth = 0) {
  if (Array.isArray(v)) return `<details ${depth < 2 ? 'open' : ''}><summary class="j-key">${esc(k || 'raíz')} [${v.length}]</summary>${v.map((x, i) => jsonNode(x, String(i), depth + 1)).join('')}</details>`;
  if (v && typeof v === 'object') return `<details ${depth < 2 ? 'open' : ''}><summary class="j-key">${esc(k || 'raíz')}</summary>${Object.entries(v).map(([a, b]) => jsonNode(b, a, depth + 1)).join('')}</details>`;
  const shown = typeof v === 'string' ? JSON.stringify(v) : String(v);
  return `<div><span class="j-key">${esc(k)}:</span> <span class="j-val">${esc(shown)}</span><button class="j-copy" data-copy="${esc(shown)}" title="Copiar valor">copiar</button></div>`;
}
function jsonTreeHtml(text) {
  try { return `<div class="pv-tools"><span class="pill">JSON · árbol plegable</span></div><div class="json-tree">${jsonNode(JSON.parse(text), '')}</div>`; }
  catch (e) { return `<div class="card"><strong>JSON inválido</strong><p>${esc(e.message)}</p></div>`; }
}
function logBodyHtml(text) {
  return String(text || '').replace(/\r\n/g, '\n').split('\n').map((l) => {
    const cls = /\b(error|fatal|exception|panic)\b/i.test(l) ? 'error' : /\b(warn|warning)\b/i.test(l) ? 'warn' : /\b(ok|success|done)\b/i.test(l) ? 'ok' : /\b(debug|trace)\b/i.test(l) ? 'debug' : '';
    return `<div class="log-line ${cls}">${esc(l)}</div>`;
  }).join('');
}
function logLinesHtml(text) {
  return `<div class="pv-tools"><span class="pill">registro con colores</span><span class="grow"></span><button class="btn small" id="lg-follow">${CFG.get('followLogs') ? 'dejar de seguir' : 'seguir'}</button><button class="btn small" id="lg-bottom">al final</button></div><div class="log-view">${logBodyHtml(text)}</div>`;
}
function startLogFollow(path) {
  stopLogFollow();
  if (!CFG.get('followLogs')) return;
  S.logTimer = setInterval(async () => {
    try { const r = await GET('read', { path }); const box = $('.log-view'); if (box) { box.innerHTML = logBodyHtml(r.content || ''); box.scrollTop = box.scrollHeight; } }
    catch { stopLogFollow(); }
  }, 2000);
}
function stopLogFollow() { if (S.logTimer) { clearInterval(S.logTimer); S.logTimer = null; } }
function renderCsvPreview(d) { $('#pv-body').innerHTML = csvTableHtml(d.content || ''); }
function renderJsonPreview(d) { $('#pv-body').innerHTML = jsonTreeHtml(d.content || ''); }
function renderLogPreview(d) {
  $('#pv-body').innerHTML = logLinesHtml(d.content || '');
  $('#lg-follow')?.addEventListener('click', (e) => { CFG.set('followLogs', !CFG.get('followLogs')); e.target.textContent = CFG.get('followLogs') ? 'dejar de seguir' : 'seguir'; CFG.get('followLogs') ? startLogFollow(d.path) : stopLogFollow(); });
  $('#lg-bottom')?.addEventListener('click', () => { const b = $('.log-view'); if (b) b.scrollTop = b.scrollHeight; });
  startLogFollow(d.path);
}
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy); return; }
  const th = e.target.closest('[data-csv-col]'); if (!th) return;
  const table = th.closest('table'), tbody = table?.tBodies[0]; if (!tbody) return;
  const col = +th.dataset.csvCol, asc = th.dataset.asc !== '1';
  th.dataset.asc = asc ? '1' : '0';
  [...tbody.rows].sort((a, b) => (a.cells[col]?.textContent || '').localeCompare(b.cells[col]?.textContent || '', undefined, { numeric: true }))
    .forEach((r) => tbody.appendChild(r));
});

/* editor: buscar, reemplazar, ir a línea y autoguardado */
function toggleFind(show, replace) {
  const f = $('#ed-find'); if (!f) return;
  f.hidden = !show;
  if (show) (replace ? $('#fd-r') : $('#fd-q'))?.focus(); else $('#ta')?.focus();
}
function wireFind(ta) {
  const q = $('#fd-q'); if (!q) return;
  const next = (dir) => {
    const term = q.value; if (!term) return $('#fd-count').textContent = '';
    const v = ta.value, from = dir > 0 ? ta.selectionEnd : Math.max(0, ta.selectionStart - term.length);
    let i = dir > 0 ? v.indexOf(term, from) : v.lastIndexOf(term, from);
    if (i < 0) i = dir > 0 ? v.indexOf(term) : v.lastIndexOf(term);
    if (i < 0) return $('#fd-count').textContent = '0 coincidencias';
    ta.focus(); ta.setSelectionRange(i, i + term.length);
    $('#fd-count').textContent = `${v.split(term).length - 1} coincidencias`;
  };
  $('#fd-next').onclick = () => next(1); $('#fd-prev').onclick = () => next(-1);
  $('#fd-close').onclick = () => toggleFind(false);
  $('#fd-one').onclick = () => {
    const term = q.value, r = $('#fd-r').value; if (!term) return;
    if (ta.value.slice(ta.selectionStart, ta.selectionEnd) !== term) return next(1);
    ta.setRangeText(r, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); next(1);
  };
  $('#fd-all').onclick = () => {
    const term = q.value; if (!term) return;
    const n = ta.value.split(term).length - 1;
    ta.value = ta.value.split(term).join($('#fd-r').value); ta.dispatchEvent(new Event('input'));
    $('#fd-count').textContent = `${n} reemplazos`;
  };
  q.addEventListener('input', () => next(1));
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.shiftKey ? next(-1) : next(1); } if (e.key === 'Escape') toggleFind(false); });
}
function goToLine() {
  const ta = $('#ta'); if (!ta) return;
  const d = $('#modal'); d.onclose = null;
  d.innerHTML = `<form method="dialog"><h2>Ir a línea</h2><label class="field-row">Línea<input class="field" id="gl-n" type="number" min="1" value="1" autofocus></label>
    <div class="dlg-actions"><button class="btn" value="cancel">Cancelar</button><button class="btn primary" type="button" id="gl-go">Ir</button></div></form>`;
  d.showModal();
  const run = () => {
    const n = Math.max(1, +$('#gl-n').value || 1);
    const idx = ta.value.split('\n').slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
    ta.focus(); ta.setSelectionRange(idx, idx); d.close();
  };
  $('#gl-go').onclick = run; $('#gl-n').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } };
}
function wireAutoSave(ta) {
  let t = 0;
  ta.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const o = S.open; if (!o?.editable) return;
      try {
        const r = await POST('write', { path: o.path, content: ta.value, mtime: o.modified });
        Object.assign(o, { original: ta.value, modified: r.modified, size: r.size }); S.dirty = false; updateDirty();
      } catch { /* silencioso: el guardado manual sigue disponible */ }
    }, 1500);
  });
}

/* comparación de archivos */
function showDiff(a) {
  const d = $('#modal'); d.onclose = null;
  const list = S.items.filter((x) => x.type === 'file').map((x) => `<option value="${esc(x.path)}"></option>`).join('');
  d.innerHTML = `<form method="dialog"><h2>Comparar archivos</h2><p class="hint">Elige dos archivos de texto para ver sus diferencias.</p>
    <label class="field-row">A<input class="field" id="df-a" list="df-list" value="${esc(a || '')}"></label>
    <label class="field-row">B<input class="field" id="df-b" list="df-list"></label>
    <datalist id="df-list">${list}</datalist>
    <div class="dlg-actions"><button class="btn" value="cancel">Cerrar</button><button class="btn primary" type="button" id="df-go">Comparar</button></div></form>
    <div id="df-out"></div>`;
  d.showModal();
  $('#df-go').onclick = async () => {
    const A = $('#df-a').value.trim(), B = $('#df-b').value.trim();
    if (!A || !B) return toast('Escribe las dos rutas', 'error');
    try {
      const r = await GET('diff', { a: A, b: B });
      const body = r.rows.map((x) => `<tr class="${x.op === '+' ? 'add' : x.op === '-' ? 'del' : ''}"><td class="ln">${x.a ?? ''}</td><td class="ln">${x.b ?? ''}</td><td>${esc(x.op === '+' ? '>' : x.op === '-' ? '<' : ' ')}</td><td>${esc(x.text)}</td></tr>`).join('');
      $('#df-out').innerHTML = `<div class="diff-sum">${basename(r.a)} ↔ ${basename(r.b)} · +${r.adds} −${r.dels}</div>
        <div class="diff-view" style="max-height:52vh"><table><thead><tr><th>A</th><th>B</th><th></th><th>contenido</th></tr></thead><tbody>${body}</tbody></table></div>`;
    } catch (e) { $('#df-out').innerHTML = `<div class="card"><strong>No se pudo comparar</strong><p>${esc(e.message)}</p></div>`; }
  };
}

/* pestañas de archivos abiertos */
function renderTabs() {
  const bar = $('#pv-tabs'); if (!bar) return;
  const on = CFG.get('editorTabs') && S.tabs.length > 1;
  bar.hidden = !on;
  if (!on) return;
  bar.innerHTML = S.tabs.map((t, i) => `<button class="pv-tab ${S.open && t.path === S.open.path ? 'active' : ''}" data-tab-i="${i}"><span>${esc(t.name)}</span><b data-tab-close="${i}" title="Cerrar">×</b></button>`).join('');
  bar.onclick = (e) => {
    const c = e.target.closest('[data-tab-close]');
    if (c) { S.tabs.splice(+c.dataset.tabClose, 1); renderTabs(); return; }
    const b = e.target.closest('[data-tab-i]'); const t = b && S.tabs[+b.dataset.tabI];
    if (t) openFile(t.item, { push: false });
  };
}

/* ajustes */
function openSettings() {
  const d = $('#modal'); d.onclose = null;
  const toggles = [
    ['svgAnim', 'SVG animado', 'Activa SMIL, CSS y JS en la pestaña Vista'],
    ['svgAssets', 'Recursos relativos', 'Resuelve imágenes y fuentes dentro de SVG/HTML'],
    ['htmlScripts', 'Scripts en HTML', 'Permite JavaScript en la vista previa de HTML'],
    ['csvTable', 'Tablas CSV/TSV', 'Muestra los CSV/TSV como tabla ordenable'],
    ['jsonTree', 'Árbol JSON', 'Vista plegable y copiable del JSON'],
    ['logColors', 'Registros coloreados', 'Resalta errores, avisos y seguimiento en .log'],
    ['archBrowse', 'Explorar comprimidos', 'Navega dentro de ZIP/TAR sin extraer'],
    ['propsHash', 'Hash SHA-256', 'Calcula el hash en Propiedades'],
    ['editorTabs', 'Pestañas de archivos', 'Mantiene varios archivos abiertos'],
    ['autoSave', 'Guardado automático', 'Guarda 1,5 s después de dejar de escribir'],
    ['palette', 'Paleta de comandos', 'Abre con Ctrl+K'],
    ['followLogs', 'Seguir registros', 'Actualiza la vista .log cada 2 segundos']
  ];
  const skin = document.documentElement.dataset.skin || 'soi';
  const mode = localStorage.getItem('files.theme') || 'auto';
  d.innerHTML = `<form method="dialog"><h2>Configuración</h2>
    <div class="skin-row">${[['soi', '#3c5f99', 'SOI'], ['nagi', '#e0930f', 'Nagi'], ['rena', '#b3124a', 'Rena']].map(([k, c, n]) => `<button type="button" class="skin-btn" data-skin="${k}" data-on="${skin === k ? 1 : 0}"><img class="skin-sym" src="/characters/${k}-sub.svg" alt="">${n}</button>`).join('')}</div>
    <label class="field-row">Modo<select class="field" id="st-mode"><option value="auto"${mode === 'auto' ? ' selected' : ''}>automático</option><option value="light"${mode === 'light' ? ' selected' : ''}>claro</option><option value="dark"${mode === 'dark' ? ' selected' : ''}>oscuro</option></select></label>
    <div class="settings-grid">${toggles.map(([k, label, hint]) => `<div class="set-line"><label for="st-${k}">${label}<small>${hint}</small></label><input type="checkbox" id="st-${k}" ${CFG.get(k) ? 'checked' : ''}></div>`).join('')}</div>
    <div class="dlg-actions"><button type="button" class="btn" id="st-reset">Restablecer</button><button class="btn primary" value="cancel">Listo</button></div></form>`;
  d.showModal();
  d.querySelectorAll('[data-skin]').forEach((b) => b.onclick = () => {
    d.querySelectorAll('[data-skin]').forEach((x) => x.dataset.on = '0');
    b.dataset.on = '1';
    document.documentElement.dataset.skin = b.dataset.skin;
    try { localStorage.setItem('files.skin', b.dataset.skin); } catch {}
    applyTheme();
  });
  $('#st-mode').onchange = (e) => { try { localStorage.setItem('files.theme', e.target.value); } catch {} applyTheme(); };
  d.querySelectorAll('.set-line input[type=checkbox]').forEach((i) => i.onchange = () => {
    CFG.set(i.id.slice(3), i.checked);
    if (i.id === 'st-editorTabs') { if (!i.checked) S.tabs = []; renderTabs(); }
    if (i.id === 'st-htmlScripts') S.htmlScripts = i.checked;
    if (i.id === 'st-followLogs') i.checked ? startLogFollow(S.open?.path) : stopLogFollow();
  });
  $('#st-reset').onclick = () => { CFG.reset(); toast('Ajustes restablecidos; vuelve a abrir el archivo'); d.close(); };
}
function openPalette() {
  const cmds = [
    { label: 'Ir a ruta', hint: 'Ctrl+L', run: openGo },
    { label: 'Nuevo archivo', run: () => newItem('file') },
    { label: 'Nueva carpeta', run: () => newItem('dir') },
    { label: 'Actualizar carpeta', run: reloadDir },
    { label: 'Seleccionar todo', run: selectAll },
    { label: 'Comparar archivos', run: () => showDiff(S.open?.path) },
    { label: 'Propiedades del archivo', run: () => S.open && showProps(S.open.item) },
    { label: 'Cambiar tema', run: cycleTheme },
    { label: 'Configuración', run: openSettings },
    { label: 'Maximizar vista', run: () => $('#app').classList.toggle('max-preview') },
    { label: 'Mostrar archivos ocultos', run: () => { S.hidden = !S.hidden; LS.set('hidden', S.hidden); renderAll(false); } }
  ];
  const d = $('#modal'); d.onclose = null;
  d.innerHTML = `<form method="dialog"><h2>Comandos</h2><input class="field" id="pal-q" placeholder="Escribe un comando…" autocomplete="off">
    <div class="pal-list" id="pal-list"></div><div class="dlg-actions"><button class="btn" value="cancel">Cerrar</button></div></form>`;
  d.showModal();
  const paint = () => {
    const q = $('#pal-q').value.trim().toLowerCase();
    const hits = cmds.filter((c) => c.label.toLowerCase().includes(q));
    $('#pal-list').innerHTML = hits.map((c, i) => `<button type="button" class="pal-item" data-pal="${i}"><span>${esc(c.label)}</span>${c.hint ? `<kbd>${esc(c.hint)}</kbd>` : ''}</button>`).join('') || '<div class="arch-loading">Sin resultados</div>';
    $('#pal-list').querySelectorAll('[data-pal]').forEach((b) => b.onclick = () => { d.close(); hits[+b.dataset.pal].run(); });
  };
  $('#pal-q').oninput = paint;
  $('#pal-q').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#pal-list [data-pal="0"]'); if (b) b.click(); } };
  paint(); $('#pal-q').focus();
}

/* cableado final de mejoras */
$('#settings-btn').onclick = openSettings;
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && CFG.get('palette')) { e.preventDefault(); openPalette(); return; }
  if (e.key === 'Escape') { if ($('#app').classList.contains('max-preview')) $('#app').classList.remove('max-preview'); return; }
  const typing = e.target.matches?.('input, textarea, select, [contenteditable]');
  if (typing || document.querySelector('dialog[open]') || !$('#stage-img') || typeof S.imgGo !== 'function') return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); S.imgGo(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); S.imgGo(1); }
});
