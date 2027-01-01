/* Dijana oleh tools/build-pwa.js daripada apps-script/Js*.html */
// ---- JsCore
'use strict';
/* =====================================================================
   SMART ROOM BOOKING — teras frontend
   - Dalam Apps Script: data melalui google.script.run.api(action, token, payload)
   - Dalam PWA (window.SRB_CONFIG.apiUrl): POST JSON ke URL /exec (doPost)
   - Token sesi disimpan dalam sessionStorage (hilang apabila tab ditutup).
     localStorage TIDAK digunakan (Seksyen 3).
   - Semua output teks melalui esc() untuk elak XSS.
   ===================================================================== */
const SRB = window.SRB_CONFIG || {};
const IS_PWA = !!SRB.apiUrl;
const BOOT = window.__BOOT || bootFromUrl();

/** PWA: pautan emel (?action=verify|reset|invite&token=...) dibaca di klien, kemudian dibuang dari URL. */
function bootFromUrl() {
  const b = {};
  try {
    const q = new URLSearchParams(location.search);
    const a = q.get('action');
    if (['verify', 'reset', 'invite'].indexOf(a) >= 0 && q.get('token')) {
      b.tokenAction = a;
      b.token = q.get('token').slice(0, 128);
    }
    if (q.has('token') || q.has('action')) history.replaceState(null, '', location.pathname);
  } catch (e) { /* abaikan */ }
  return b;
}
const S = { token: null, user: null, config: null, view: '', params: {}, unread: 0, poll: null };
try { S.token = sessionStorage.getItem('srb_t') || null; } catch (e) { S.token = null; }

function setToken(t) {
  S.token = t || null;
  try { if (t) sessionStorage.setItem('srb_t', t); else sessionStorage.removeItem('srb_t'); } catch (e) { /* abaikan */ }
}

/** Panggil API backend. Pulangkan Promise data atau reject {error, code, details}. */
function call(action, payload) {
  const NET = { error: 'Sambungan ke pelayan gagal. Semak internet anda dan cuba lagi.', code: 'NETWORK' };
  function handle(res, resolve, reject) {
    if (!res) return reject({ error: 'Tiada respons daripada pelayan.', code: 'NO_RESPONSE' });
    if (res.ok) return resolve(res.data);
    if (res.code === 'SESSION_EXPIRED' || res.code === 'ACCOUNT_INACTIVE') {
      if (S.user) handleSessionEnd(res.error);
    }
    reject(res);
  }
  return new Promise(function (resolve, reject) {
    if (IS_PWA) {
      if (navigator.onLine === false) return reject({ error: 'Tiada sambungan internet. Sila sambung dan cuba lagi.', code: 'OFFLINE' });
      // text/plain = "simple request": tiada CORS preflight (Apps Script tidak menyokong OPTIONS)
      fetch(SRB.apiUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, token: S.token, payload: payload || {} }) })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (res) { handle(res, resolve, reject); })
        .catch(function (err) { console.error(err); reject(NET); });
      return;
    }
    google.script.run
      .withSuccessHandler(function (res) { handle(res, resolve, reject); })
      .withFailureHandler(function (err) { console.error(err); reject(NET); })
      .api(action, S.token, payload || {});
  });
}

function handleSessionEnd(msg) {
  stopPolling();
  setToken(null);
  S.user = null;
  closeModal();
  Auth.renderLogin({ error: msg || 'Sesi anda telah tamat. Sila log masuk semula.' });
}

// ------------------------------------------------------------------ Utiliti
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"'`]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c];
  });
}
function $(sel, root) { return (root || document).querySelector(sel); }
function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

const DAYS_S = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
const DAYS_L = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const MON_S = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const MON_L = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const STATES = ['Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Perak', 'Perlis', 'Pulau Pinang', 'Sabah',
  'Sarawak', 'Selangor', 'Terengganu', 'W.P. Kuala Lumpur', 'W.P. Labuan', 'W.P. Putrajaya'];

function parseD(s) { const p = s.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
function fmtD(d) { return d.toISOString().slice(0, 10); }
function addD(s, n) { const d = parseD(s); d.setUTCDate(d.getUTCDate() + n); return fmtD(d); }
function dow(s) { return parseD(s).getUTCDay(); }
function dmy(s) { return s && s.length >= 10 ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : (s || ''); }
function dmyLong(s) { return s ? DAYS_L[dow(s)] + ', ' + dmy(s) : ''; }
function dtShow(s) { return s ? dmy(s.slice(0, 10)) + (s.length > 10 ? ' ' + s.slice(11, 16) : '') : '-'; }
function today() { return (S.config && S.config.today) || fmtD(new Date()); }
function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(); }
function timeOptions(selected, fromMin, toMin) {
  let out = '';
  for (let m = fromMin || 0; m <= (toMin === undefined ? 23 * 60 + 30 : toMin); m += 30) {
    const t = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    out += '<option value="' + t + '"' + (t === selected ? ' selected' : '') + '>' + t + '</option>';
  }
  return out;
}
function tMin(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)); }

// ------------------------------------------------------------------ Ikon
function svgI(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + p + '</svg>'; }
const ICON = {
  home: svgI('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  cal: svgI('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  list: svgI('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  user: svgI('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
  users: svgI('<circle cx="9" cy="8" r="4"/><path d="M1 21c0-4 4-6 8-6s8 2 8 6"/><path d="M17 4a4 4 0 010 8M23 21c0-3-2-5-5-6"/>'),
  bell: svgI('<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>'),
  grid: svgI('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'),
  door: svgI('<path d="M3 21h18"/><path d="M6 21V3h12v18"/><circle cx="14" cy="12" r="1"/>'),
  more: svgI('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
  check: svgI('<path d="M20 6L9 17l-5-5"/>'),
  x: svgI('<path d="M18 6L6 18M6 6l12 12"/>'),
  lock: svgI('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>'),
  dot: svgI('<circle cx="12" cy="12" r="5" fill="currentColor"/>'),
  clock: svgI('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  pin: svgI('<path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  block: svgI('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'),
  chart: svgI('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
  shield: svgI('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>'),
  db: svgI('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  gear: svgI('<circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  logout: svgI('<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>'),
  plus: svgI('<path d="M12 5v14M5 12h14"/>'),
  edit: svgI('<path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 013 3L12 15l-4 1 1-4z"/>'),
  eye: svgI('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svgI('<path d="M17.9 17.9A10 10 0 0112 20c-7 0-11-8-11-8a18 18 0 015.1-5.9M9.9 4.2A9 9 0 0112 4c7 0 11 8 11 8a18 18 0 01-2.2 3.2M1 1l22 22"/>'),
  info: svgI('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'),
  alert: svgI('<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  download: svgI('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
  printer: svgI('<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
  image: svgI('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
  left: svgI('<path d="M15 18l-6-6 6-6"/>'),
  right: svgI('<path d="M9 18l6-6-6-6"/>'),
  moon: svgI('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'),
  refresh: svgI('<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15"/>'),
  search: svgI('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  mail: svgI('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>')
};

// ------------------------------------------------------------------ Tema
function applyTheme() {
  let pref = '';
  try { pref = sessionStorage.getItem('srb_theme') || ''; } catch (e) { pref = ''; }
  const dark = pref ? pref === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  try { sessionStorage.setItem('srb_theme', next); } catch (e) { /* abaikan */ }
  applyTheme();
}

// ------------------------------------------------------------------ Komponen UI
function loadingHtml(msg) { return '<div class="loading"><div class="spinner"></div><span>' + esc(msg || 'Memuatkan…') + '</span></div>'; }
function emptyHtml(msg, icon) { return '<div class="empty">' + (ICON[icon] || ICON.info) + '<div>' + esc(msg) + '</div></div>'; }
function errorHtml(msg, retryAct) {
  return '<div class="notice bad">' + ICON.alert + '<div class="grow">' + esc(msg || 'Ralat berlaku.') +
    (retryAct ? '<div class="mt"><button class="btn sm ghost" data-act="' + esc(retryAct) + '">' + ICON.refresh + 'Cuba lagi</button></div>' : '') + '</div></div>';
}
function noticeHtml(type, msg) { return '<div class="notice ' + type + '">' + (type === 'ok' ? ICON.check : type === 'info' ? ICON.info : ICON.alert) + '<div>' + esc(msg) + '</div></div>'; }
function bookingChip(st) {
  return st === 'CONFIRMED' ? '<span class="chip ok">' + ICON.check + 'Disahkan</span>' : '<span class="chip bad">' + ICON.x + 'Dibatalkan</span>';
}
const ACC_LABEL = { PENDING_VERIFICATION: 'Belum disahkan', ACTIVE: 'Aktif', INACTIVE: 'Tidak aktif', SUSPENDED: 'Digantung' };
function accountChip(st) {
  const cls = { PENDING_VERIFICATION: 'sel', ACTIVE: 'ok', INACTIVE: '', SUSPENDED: 'bad' }[st] || '';
  return '<span class="chip ' + cls + '">' + esc(ACC_LABEL[st] || st) + '</span>';
}
function roleChip(r) { return r === 'ADMIN' ? '<span class="chip dark">ADMIN</span>' : '<span class="chip">USER</span>'; }
function logoHtml() {
  const c = S.config || {};
  if (c.logo) return '<img src="' + esc(c.logo) + '" alt="Logo sekolah">';
  return '<span class="logo-ph" aria-hidden="true">' + esc(initials(c.school ? c.school.name : 'S R B')) + '</span>';
}
function pwField(name, label, opts) {
  opts = opts || {};
  return '<label class="field"><span>' + esc(label) + (opts.optional ? '' : ' <span class="req">*</span>') + '</span><div class="pw-wrap">' +
    '<input class="input" type="password" name="' + esc(name) + '" autocomplete="' + esc(opts.ac || 'current-password') + '" ' + (opts.optional ? '' : 'required') + ' maxlength="128">' +
    '<button type="button" class="pw-toggle" data-act="pwToggle" aria-label="Tunjuk kata laluan">' + ICON.eye + '</button></div>' +
    (opts.hint ? '<small>' + esc(opts.hint) + '</small>' : '') + '</label>';
}
function field(name, label, opts) {
  opts = opts || {};
  const attrs = (opts.required ? ' required' : '') + (opts.readonly ? ' readonly' : '') + (opts.max ? ' maxlength="' + opts.max + '"' : '') +
    (opts.ac ? ' autocomplete="' + esc(opts.ac) + '"' : '') + (opts.inputmode ? ' inputmode="' + esc(opts.inputmode) + '"' : '') +
    (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') + (opts.min !== undefined ? ' min="' + esc(opts.min) + '"' : '');
  const input = opts.textarea
    ? '<textarea class="input" name="' + esc(name) + '"' + attrs + '>' + esc(opts.value || '') + '</textarea>'
    : '<input class="input" type="' + esc(opts.type || 'text') + '" name="' + esc(name) + '" value="' + esc(opts.value === undefined ? '' : opts.value) + '"' + attrs + '>';
  return '<label class="field"><span>' + esc(label) + (opts.required ? ' <span class="req">*</span>' : '') + '</span>' + input +
    (opts.hint ? '<small>' + esc(opts.hint) + '</small>' : '') + '</label>';
}
function formData(form) {
  const out = {};
  $all('input, select, textarea', form).forEach(function (el) {
    if (!el.name || el.disabled) return;
    if (el.type === 'checkbox') {
      if (el.name.slice(-2) === '[]') {
        const k = el.name.slice(0, -2);
        out[k] = out[k] || [];
        if (el.checked) out[k].push(el.value);
      } else out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type !== 'file') {
      out[el.name] = el.value;
    }
  });
  return out;
}

/** Jalankan promise sambil butang menunjukkan status sibuk. */
function busy(btn, promise) {
  if (!btn) return promise;
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span><span>Sila tunggu…</span>';
  return promise.finally(function () { btn.disabled = false; btn.innerHTML = html; });
}

function toast(msg, type) {
  const box = document.getElementById('toast');
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'ok');
  el.innerHTML = '<span class="ti">' + (type === 'err' ? ICON.alert : ICON.check) + '</span><div>' + esc(msg) + '</div>';
  box.appendChild(el);
  setTimeout(function () { el.remove(); }, type === 'err' ? 6000 : 3500);
}
function toastErr(e) { toast((e && e.error) || 'Ralat berlaku.', 'err'); }

// ------------------------------------------------------------------ Modal
let __modalClose = null;
function openModal(o) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '<div class="modal-backdrop" data-act="modalBackdrop"><div class="modal' + (o.wide ? ' wide' : '') +
    '" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><h3 id="modal-title">' + esc(o.title) +
    '</h3><button class="icon-btn" data-act="closeModal" aria-label="Tutup">' + ICON.x + '</button></div><div class="modal-body" id="modal-body">' +
    (o.body || '') + '</div>' + (o.footer ? '<div class="modal-foot" id="modal-foot">' + o.footer + '</div>' : '') + '</div></div>';
  __modalClose = o.onClose || null;
  const first = $('.modal input, .modal select, .modal textarea, .modal .btn', root);
  if (first && first.focus) setTimeout(function () { first.focus(); }, 30);
}
function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root.innerHTML) return;
  root.innerHTML = '';
  const fn = __modalClose; __modalClose = null;
  if (fn) fn();
}
function setModalBody(html) { const b = document.getElementById('modal-body'); if (b) b.innerHTML = html; }

/** Dialog pengesahan. opts.input = { label, required, textarea } -> pulangkan teks. */
function confirmDialog(title, message, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    let done = false;
    const finish = function (v) { if (done) return; done = true; resolve(v); };
    openModal({
      title: title,
      body: '<p>' + esc(message) + '</p>' + (opts.html || '') + (opts.input ? '<form data-form="confirmForm" id="confirm-form">' +
        field('value', opts.input.label, { required: opts.input.required, textarea: opts.input.textarea, max: 300 }) + '</form>' : ''),
      footer: '<button class="btn ghost" data-act="closeModal">Batal</button><button class="btn ' + (opts.danger ? 'danger' : '') +
        '" data-act="confirmOk">' + esc(opts.okLabel || 'Ya, teruskan') + '</button>',
      onClose: function () { finish(false); }
    });
    ACT.confirmOk = function () {
      let value = true;
      if (opts.input) {
        const f = document.getElementById('confirm-form');
        value = (formData(f).value || '').trim();
        if (opts.input.required && !value) { toast(opts.input.label + ' wajib diisi.', 'err'); return; }
      }
      done = true;
      closeModal();
      resolve(value);
    };
    FORMS.confirmForm = function () { ACT.confirmOk(); };
  });
}

// ------------------------------------------------------------------ Fail
function readImageFile(input, maxBytes) {
  return new Promise(function (resolve, reject) {
    const f = input.files && input.files[0];
    if (!f) return resolve(null);
    if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].indexOf(f.type) < 0) return reject({ error: 'Jenis fail tidak dibenarkan. Guna PNG, JPG, WEBP atau GIF.' });
    if (f.size > maxBytes) return reject({ error: 'Saiz fail melebihi had ' + Math.round(maxBytes / 1024) + ' KB.' });
    const r = new FileReader();
    r.onload = function () { const url = String(r.result); resolve({ name: f.name, mimeType: f.type, base64: url.split(',')[1], dataUrl: url }); };
    r.onerror = function () { reject({ error: 'Fail tidak dapat dibaca.' }); };
    r.readAsDataURL(f);
  });
}
function downloadBase64(name, mime, b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
}

// ------------------------------------------------------------------ Pengendali acara (delegasi)
const ACT = {};
const FORMS = {};
const CHANGE = {};
document.addEventListener('click', function (e) {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.getAttribute('data-act')];
  if (!fn) return;
  // Hanya halang tindakan lalai untuk butang/pautan; checkbox/radio dalam modal mesti kekal berfungsi.
  if (el.tagName === 'BUTTON' || el.tagName === 'A') e.preventDefault();
  fn(el.dataset, el, e);
});
document.addEventListener('submit', function (e) {
  const f = e.target;
  const fn = FORMS[f.getAttribute('data-form')];
  if (!fn) return;
  e.preventDefault();
  fn(formData(f), f, f.querySelector('[type="submit"]'));
});
document.addEventListener('change', function (e) {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = CHANGE[el.getAttribute('data-change')];
  if (fn) fn(el, e);
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

ACT.closeModal = function () { closeModal(); };
ACT.modalBackdrop = function (d, el, e) { if (e.target === el) closeModal(); };
ACT.pwToggle = function (d, el) {
  const input = el.parentNode.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  el.innerHTML = show ? ICON.eyeOff : ICON.eye;
  el.setAttribute('aria-label', show ? 'Sembunyi kata laluan' : 'Tunjuk kata laluan');
};
ACT.go = function (d) { go(d.view, d.id ? { id: d.id } : {}); };
ACT.toggleTheme = function () { toggleTheme(); };
ACT.logout = function () {
  confirmDialog('Log keluar', 'Anda pasti mahu log keluar?', { okLabel: 'Log keluar' }).then(function (ok) {
    if (!ok) return;
    call('auth.logout').catch(function () {}).then(function () {
      stopPolling(); setToken(null); S.user = null;
      Auth.renderLogin({ info: 'Anda telah log keluar.' });
    });
  });
};

// ------------------------------------------------------------------ Shell & navigasi
const USER_NAV = [
  { view: 'home', label: 'Home', icon: 'home' },
  { view: 'book', label: 'Tempah', icon: 'cal' },
  { view: 'mine', label: 'Tempahan', icon: 'list' },
  { view: 'profile', label: 'Profil', icon: 'user' }
];
const ADMIN_NAV = [
  { view: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { view: 'abookings', label: 'Tempahan', icon: 'list' },
  { view: 'rooms', label: 'Bilik', icon: 'door' },
  { view: 'users', label: 'Pengguna', icon: 'users' },
  { view: 'more', label: 'Lain-lain', icon: 'more', mob: true }
];
const ADMIN_MORE = [
  { view: 'book', label: 'Tempah Bilik', icon: 'cal' },
  { view: 'blocks', label: 'Sekatan Slot', icon: 'block' },
  { view: 'reports', label: 'Laporan', icon: 'chart' },
  { view: 'notifications', label: 'Notifikasi', icon: 'bell' },
  { view: 'audit', label: 'Audit Log', icon: 'shield' },
  { view: 'backup', label: 'Backup & Restore', icon: 'db' },
  { view: 'settings', label: 'Tetapan', icon: 'gear' },
  { view: 'profile', label: 'Profil Saya', icon: 'user' }
];
const VIEW_PARENT = { blocks: 'more', reports: 'more', audit: 'more', backup: 'more', settings: 'more', notifications: 'more', profile: 'more', book: 'more' };
const VIEWS = {};

function isAdmin() { return S.user && S.user.role === 'ADMIN'; }

function renderShell() {
  const c = S.config || {};
  const admin = isAdmin();
  const navBtn = function (n, extraCls) {
    return '<button class="nav-item ' + (extraCls || '') + '" data-act="go" data-view="' + n.view + '"><span class="nav-ic">' + ICON[n.icon] + '</span><span>' + esc(n.label) + '</span></button>';
  };
  let nav = '';
  if (admin) {
    nav = ADMIN_NAV.map(function (n) { return navBtn(n, n.mob ? 'mob-only' : ''); }).join('') + '<div class="nav-sep desk-only"></div>' +
      ADMIN_MORE.map(function (n) { return navBtn(n, 'desk-only'); }).join('') +
      '<button class="nav-item desk-only" data-act="logout"><span class="nav-ic">' + ICON.logout + '</span><span>Logout</span></button>';
  } else {
    nav = USER_NAV.map(function (n) { return navBtn(n); }).join('') +
      '<div class="nav-sep desk-only"></div>' + navBtn({ view: 'notifications', label: 'Notifikasi', icon: 'bell' }, 'desk-only') +
      '<button class="nav-item desk-only" data-act="logout"><span class="nav-ic">' + ICON.logout + '</span><span>Logout</span></button>';
  }
  document.getElementById('app').innerHTML =
    '<header class="app-header"><div class="brand">' + logoHtml() + '<div style="min-width:0"><div class="school">' + esc(c.school ? c.school.name : '') +
    '</div><div class="sys">SMART ROOM BOOKING</div></div></div><div class="row" style="gap:.25rem;flex-wrap:nowrap">' +
    '<button class="icon-btn" data-act="toggleTheme" aria-label="Tukar mod terang/gelap">' + ICON.moon + '</button>' +
    '<button class="icon-btn" data-act="go" data-view="notifications" aria-label="Notifikasi">' + ICON.bell +
    '<span class="badge-count" id="bell-count"' + (S.unread ? '' : ' hidden') + '>' + (S.unread > 99 ? '99+' : S.unread) + '</span></button></div></header>' +
    '<nav class="nav" aria-label="Navigasi utama">' + nav + '</nav><main id="main" class="content"></main>';
}

function setActiveNav() {
  const v = S.view;
  $all('.nav-item[data-view]').forEach(function (b) {
    const bv = b.getAttribute('data-view');
    const desk = b.classList.contains('desk-only');
    const on = bv === v || (!desk && isAdmin() && VIEW_PARENT[v] === bv && !(v === 'profile' && !isAdmin()));
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

function setBell(n) {
  S.unread = n || 0;
  const el = document.getElementById('bell-count');
  if (!el) return;
  el.textContent = S.unread > 99 ? '99+' : S.unread;
  el.hidden = !S.unread;
}

function setMain(html) {
  const m = document.getElementById('main');
  if (m) m.innerHTML = '<div class="wrap">' + html + '</div>';
}

function go(view, params) {
  if (!S.user) return Auth.renderLogin();
  if (!VIEWS[view]) view = isAdmin() ? 'dashboard' : 'home';
  if (!document.getElementById('main')) renderShell();
  S.view = view;
  S.params = params || {};
  closeModal();
  setActiveNav();
  window.scrollTo(0, 0);
  setMain(loadingHtml());
  try { VIEWS[view](S.params); } catch (e) { console.error(e); setMain(errorHtml('Paparan gagal dimuatkan.')); }
}

function startPolling() {
  stopPolling();
  S.poll = setInterval(function () {
    if (!S.user || document.visibilityState !== 'visible') return;
    call('me.get').then(function (u) { S.user = u; setBell(u.unread); }).catch(function () {});
  }, 120000);
}
function stopPolling() { if (S.poll) clearInterval(S.poll); S.poll = null; }

// ------------------------------------------------------------------ PWA: pasang & offline
let INSTALL_EVT = null;
function isStandalone() {
  try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; }
}
function isIos() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  INSTALL_EVT = e;
  $all('[data-install-slot]').forEach(function (el) { el.innerHTML = installInner(); });
});
window.addEventListener('appinstalled', function () { INSTALL_EVT = null; toast('Aplikasi dipasang.'); });
function installInner() {
  const c = S.config || {};
  if (!IS_PWA) {
    return c.pwaUrl ? '<a class="btn ghost sm" href="' + esc(c.pwaUrl) + '" target="_blank" rel="noopener">' + ICON.download + 'Buka versi aplikasi (boleh dipasang)</a>' : '';
  }
  if (isStandalone()) return '<span class="small muted">Anda sedang menggunakan aplikasi yang dipasang.</span>';
  if (INSTALL_EVT) return '<button class="btn sm" data-act="installApp">' + ICON.download + 'Pasang aplikasi</button>';
  if (isIos()) return '<span class="small muted">Untuk pasang: buka dalam Safari, tekan butang Kongsi, kemudian <b>Add to Home Screen</b>.</span>';
  return '<span class="small muted">Untuk pasang: buka menu pelayar dan pilih <b>Install app</b> atau <b>Add to Home screen</b>.</span>';
}
function installSlotHtml() { return '<div data-install-slot>' + installInner() + '</div>'; }
ACT.installApp = function () {
  if (!INSTALL_EVT) return;
  const ev = INSTALL_EVT;
  INSTALL_EVT = null;
  ev.prompt();
  ev.userChoice.finally(function () { $all('[data-install-slot]').forEach(function (el) { el.innerHTML = installInner(); }); });
};
function setOfflineBar() {
  let bar = document.getElementById('offline-bar');
  if (navigator.onLine !== false) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'offline-bar';
    bar.setAttribute('role', 'status');
    bar.textContent = 'Tiada sambungan internet. Tempahan dan kemas kini memerlukan internet.';
    document.body.appendChild(bar);
  }
}
window.addEventListener('online', setOfflineBar);
window.addEventListener('offline', setOfflineBar);

// ------------------------------------------------------------------ Mula
const App = {
  start: function () {
    applyTheme();
    setOfflineBar();
    if (IS_PWA === false && window.SRB_CONFIG) {
      document.getElementById('app').innerHTML = '<div class="auth-wrap"><div class="auth-card">' +
        errorHtml('PWA belum dikonfigurasi. Isi apiUrl dalam config.js dengan URL Web App (/exec) sekolah anda.') + '</div></div>';
      return;
    }
    call('public.config').then(function (cfg) {
      S.config = cfg;
      if (BOOT.tokenAction && IS_PWA && !BOOT.tokenInfo) {
        return call('auth.tokenPreview', { action: BOOT.tokenAction, token: BOOT.token })
          .catch(function (e) { return { valid: false, message: e.error }; })
          .then(function (info) { BOOT.tokenInfo = info; Auth.renderToken(); });
      }
      if (BOOT.tokenAction) return Auth.renderToken();
      if (!cfg.setupCompleted) return Setup.render();
      if (S.token) {
        return call('me.get').then(function (u) { S.user = u; S.unread = u.unread; App.enter(); })
          .catch(function () { setToken(null); Auth.renderLogin(); });
      }
      Auth.renderLogin();
    }).catch(function (e) {
      document.getElementById('app').innerHTML = '<div class="auth-wrap"><div class="auth-card">' + errorHtml(e.error, 'reload') + '</div></div>';
    });
  },
  enter: function (view) {
    renderShell();
    go(view || (isAdmin() ? 'dashboard' : 'home'));
    startPolling();
  },
  refreshConfig: function () {
    return call('public.config').then(function (cfg) { S.config = cfg; return cfg; });
  }
};
ACT.reload = function () { App.start(); };

// ---- JsAuth
'use strict';
/* =====================================================================
   Halaman awam: First-Time Setup, login, daftar, lupa kata laluan,
   pengesahan emel, reset kata laluan, terima jemputan.
   ===================================================================== */

function authLayout(inner, wide) {
  const c = S.config || {};
  const sc = c.school || {};
  return '<div class="auth-wrap"><div class="auth-card' + (wide ? ' wide' : '') + '"><div class="auth-brand">' + logoHtml() +
    (sc.name ? '<h1>' + esc(sc.name) + '</h1>' : '') + '<div class="sys">SMART ROOM BOOKING</div>' +
    (sc.motto ? '<div class="motto">' + esc(sc.motto) + '</div>' : '') + '</div>' + inner + '</div>' +
    '<div class="auth-foot">' + installSlotHtml() + '<div>SMART ROOM BOOKING · v' + esc(c.version || '') + '</div></div></div>';
}
function renderAuth(inner, wide) {
  stopPolling();
  closeModal();
  document.getElementById('app').innerHTML = authLayout(inner, wide);
  window.scrollTo(0, 0);
}

const Auth = {
  renderLogin: function (msg) {
    msg = msg || {};
    renderAuth(
      (msg.error ? noticeHtml('bad', msg.error) : '') + (msg.info ? noticeHtml('ok', msg.info) : '') +
      '<div id="login-extra"></div>' +
      '<form data-form="login" novalidate>' +
      field('phone', 'Nombor telefon', { required: true, ac: 'username', inputmode: 'tel', placeholder: '0123456789', max: 20 }) +
      pwField('password', 'Kata laluan') +
      '<button class="btn block" type="submit">Log Masuk</button></form>' +
      '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="register">Daftar akaun baharu</button>' +
      '<button class="btn link" data-act="authNav" data-to="forgot">Lupa kata laluan?</button>' +
      '<button class="btn link small" data-act="authNav" data-to="resend">Hantar semula pautan pengesahan emel</button></div>'
    );
  },

  renderRegister: function () {
    const domains = (S.config.allowedDomains || []);
    renderAuth(
      '<h2>Daftar akaun</h2><p class="muted small">Akaun baharu didaftarkan sebagai USER. Pautan pengesahan akan dihantar ke emel anda.</p>' +
      (domains.length ? noticeHtml('info', 'Sekolah hanya membenarkan emel domain: ' + domains.join(', ')) : '') +
      '<form data-form="register" novalidate>' +
      field('fullName', 'Nama penuh', { required: true, max: 100, ac: 'name' }) +
      field('phone', 'Nombor telefon', { required: true, inputmode: 'tel', placeholder: '0123456789', max: 20, ac: 'tel', hint: 'Nombor telefon ialah ID login anda dan tidak boleh diubah sendiri.' }) +
      field('email', 'Alamat emel', { required: true, type: 'email', max: 254, ac: 'email' }) +
      pwField('password', 'Kata laluan', { ac: 'new-password', hint: 'Sekurang-kurangnya ' + (S.config.passwordMin || 8) + ' aksara, mengandungi huruf dan nombor.' }) +
      pwField('confirm', 'Sahkan kata laluan', { ac: 'new-password' }) +
      '<button class="btn block" type="submit">Daftar</button></form>' +
      '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="login">Sudah ada akaun? Log masuk</button></div>'
    );
  },

  renderForgot: function () {
    renderAuth(
      '<h2>Lupa kata laluan</h2><p class="muted small">Masukkan alamat emel berdaftar. Jika akaun wujud dan emel telah disahkan, pautan reset akan dihantar.</p>' +
      '<form data-form="forgot" novalidate>' + field('email', 'Alamat emel', { required: true, type: 'email', ac: 'email' }) +
      '<button class="btn block" type="submit">Hantar pautan reset</button></form>' +
      '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="login">Kembali ke log masuk</button></div>'
    );
  },

  renderResend: function (email) {
    renderAuth(
      '<h2>Hantar semula pengesahan</h2><p class="muted small">Untuk akaun yang belum mengesahkan emel atau belum menerima jemputan.</p>' +
      '<form data-form="resend" novalidate>' + field('email', 'Alamat emel', { required: true, type: 'email', ac: 'email', value: email || '' }) +
      '<button class="btn block" type="submit">Hantar semula</button></form>' +
      '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="login">Kembali ke log masuk</button></div>'
    );
  },

  /** Halaman dari pautan emel: ?action=verify|reset|invite&token=... */
  renderToken: function () {
    const a = BOOT.tokenAction;
    const info = BOOT.tokenInfo || {};
    const back = '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="login">Pergi ke log masuk</button></div>';
    if (!info.valid) {
      return renderAuth(noticeHtml('bad', info.message || 'Pautan tidak sah.') +
        (a === 'reset' ? '<button class="btn block" data-act="authNav" data-to="forgot">Mohon pautan reset baharu</button>'
          : '<button class="btn block" data-act="authNav" data-to="resend">Mohon pautan baharu</button>') + back);
    }
    if (a === 'verify') {
      return renderAuth('<h2>Sahkan emel</h2><p>Hai ' + esc(info.name) + ', klik butang di bawah untuk mengesahkan alamat emel anda.</p>' +
        '<button class="btn block" data-act="doVerify">Sahkan Emel Saya</button>' + back);
    }
    renderAuth('<h2>' + (a === 'invite' ? 'Tetapkan kata laluan' : 'Reset kata laluan') + '</h2>' +
      (a === 'invite' ? '<p>Hai ' + esc(info.name) + ', tetapkan kata laluan untuk mengaktifkan akaun anda. ID login anda ialah <b>' + esc(info.phone) + '</b>.</p>'
        : '<p>Hai ' + esc(info.name) + ', masukkan kata laluan baharu.</p>') +
      '<form data-form="setPassword" novalidate>' +
      pwField('password', 'Kata laluan baharu', { ac: 'new-password', hint: 'Sekurang-kurangnya ' + (S.config.passwordMin || 8) + ' aksara, mengandungi huruf dan nombor.' }) +
      pwField('confirm', 'Sahkan kata laluan', { ac: 'new-password' }) +
      '<button class="btn block" type="submit">Simpan kata laluan</button></form>' + back);
  }
};

ACT.authNav = function (d) {
  if (BOOT.tokenAction) { BOOT.tokenAction = null; }
  if (!S.config.setupCompleted) return Setup.render();
  ({ login: Auth.renderLogin, register: Auth.renderRegister, forgot: Auth.renderForgot, resend: Auth.renderResend })[d.to]();
};

FORMS.login = function (v, f, btn) {
  if (!v.phone || !v.password) return toast('Masukkan nombor telefon dan kata laluan.', 'err');
  busy(btn, call('auth.login', { phone: v.phone, password: v.password })).then(function (r) {
    setToken(r.token);
    S.user = r.user;
    return call('me.get').then(function (u) { S.user = u; S.unread = u.unread; App.enter(); });
  }).catch(function (e) {
    if (e.code === 'ACCOUNT_UNVERIFIED') {
      $('#login-extra').innerHTML = noticeHtml('warn', e.error) +
        '<button class="btn ghost block mb" data-act="resendFromLogin" data-email="' + esc((e.details && e.details.email) || '') + '">' + ICON.mail + 'Hantar semula pautan pengesahan</button>';
    } else toastErr(e);
  });
};
ACT.resendFromLogin = function (d) { Auth.renderResend(d.email); };

FORMS.register = function (v, f, btn) {
  if (v.password !== v.confirm) return toast('Pengesahan kata laluan tidak sepadan.', 'err');
  busy(btn, call('auth.register', v)).then(function (r) {
    renderAuth(noticeHtml('ok', r.message) +
      (r.emailStatus !== 'SENT' ? noticeHtml('warn', 'Emel pengesahan mungkin gagal dihantar. Cuba "Hantar semula pautan pengesahan" atau hubungi pentadbir.') : '') +
      '<button class="btn block" data-act="authNav" data-to="login">Pergi ke log masuk</button>' +
      '<div class="auth-links"><button class="btn link" data-act="authNav" data-to="resend">Tidak menerima emel?</button></div>');
  }).catch(toastErr);
};

FORMS.forgot = function (v, f, btn) {
  busy(btn, call('auth.forgot', v)).then(function (r) {
    renderAuth(noticeHtml('ok', r.message) + '<p class="muted small">Pautan reset hanya sah untuk tempoh yang terhad dan boleh digunakan sekali sahaja.</p>' +
      '<button class="btn block" data-act="authNav" data-to="login">Kembali ke log masuk</button>');
  }).catch(toastErr);
};

FORMS.resend = function (v, f, btn) {
  busy(btn, call('auth.resendVerification', v)).then(function (r) {
    renderAuth(noticeHtml('ok', r.message) + '<button class="btn block" data-act="authNav" data-to="login">Kembali ke log masuk</button>');
  }).catch(toastErr);
};

ACT.doVerify = function (d, btn) {
  busy(btn, call('auth.verifyEmail', { token: BOOT.token })).then(function (r) {
    BOOT.tokenAction = null;
    Auth.renderLogin({ info: r.message });
  }).catch(function (e) { renderAuth(noticeHtml('bad', e.error) + '<button class="btn block" data-act="authNav" data-to="resend">Mohon pautan baharu</button>'); });
};

FORMS.setPassword = function (v, f, btn) {
  if (v.password !== v.confirm) return toast('Pengesahan kata laluan tidak sepadan.', 'err');
  const action = BOOT.tokenAction === 'invite' ? 'auth.acceptInvite' : 'auth.resetPassword';
  busy(btn, call(action, { token: BOOT.token, password: v.password, confirm: v.confirm })).then(function (r) {
    BOOT.tokenAction = null;
    Auth.renderLogin({ info: r.message });
  }).catch(toastErr);
};

/* ---------------------------------------------------------------------
   First-Time Setup Wizard (Seksyen 5)
   --------------------------------------------------------------------- */
const Setup = {
  step: 1,
  data: { school: {}, opStart: '07:30', opEnd: '18:00', allowedDomains: '', rooms: 'Bilik Seminar\nBilik Teori PPKI', logo: null },

  render: function () {
    const c = S.config;
    const s = Setup.step;
    const d = Setup.data;
    const steps = '<div class="steps" aria-label="Langkah ' + s + ' daripada 3">' + [1, 2, 3].map(function (i) {
      return '<div class="step ' + (i < s ? 'done' : i === s ? 'cur' : '') + '"></div>';
    }).join('') + '</div>';
    let body = '';
    if (s === 1) {
      body = '<h2>1. Profil sekolah</h2><p class="muted small">Maklumat ini dipaparkan pada halaman login, emel dan laporan.</p>' +
        '<form data-form="setup1" novalidate><div class="grid-2">' +
        field('schoolName', 'Nama sekolah', { required: true, max: 150, value: d.school.schoolName }) +
        field('schoolMotto', 'Motto/slogan', { max: 200, value: d.school.schoolMotto }) + '</div>' +
        field('schoolAddress', 'Alamat sekolah', { max: 300, value: d.school.schoolAddress }) +
        '<div class="grid-2">' + field('district', 'Daerah', { max: 100, value: d.school.district }) +
        '<label class="field"><span>Negeri</span><select class="input" name="state"><option value="">— Pilih —</option>' +
        STATES.map(function (x) { return '<option' + (d.school.state === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>' +
        field('schoolPhone', 'No. telefon sekolah', { max: 30, inputmode: 'tel', value: d.school.schoolPhone }) +
        field('schoolEmail', 'Emel sekolah', { type: 'email', max: 254, value: d.school.schoolEmail }) + '</div>' +
        '<label class="field"><span>Logo sekolah (pilihan, maks. 500 KB)</span><input class="input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-change="setupLogo"></label>' +
        '<div id="logo-prev">' + (d.logo ? '<img class="logo-preview" src="' + esc(d.logo.dataUrl) + '" alt="Pratonton logo">' : '') + '</div>' +
        '<div class="btn-row end mt"><button class="btn" type="submit">Seterusnya</button></div></form>';
    } else if (s === 2) {
      body = '<h2>2. Waktu operasi, domain emel dan bilik</h2>' +
        '<form data-form="setup2" novalidate><div class="grid-2">' +
        '<label class="field"><span>Waktu mula</span><select class="input" name="opStart">' + timeOptions(d.opStart, 0, 23 * 60) + '</select></label>' +
        '<label class="field"><span>Waktu tamat</span><select class="input" name="opEnd">' + timeOptions(d.opEnd, 30, 23 * 60 + 30) + '</select></label></div>' +
        '<p class="small muted">Tempoh slot tetap 30 minit. Operasi setiap hari.</p>' +
        field('allowedDomains', 'Domain emel yang dibenarkan (pilihan)', { value: d.allowedDomains, placeholder: 'contoh: moe-dl.edu.my', hint: 'Pisahkan dengan koma. Biarkan kosong untuk membenarkan semua emel.' }) +
        field('rooms', 'Bilik permulaan (satu bilik setiap baris)', { textarea: true, value: d.rooms, hint: 'Boleh ditambah atau diubah kemudian dalam modul Bilik.' }) +
        '<div class="btn-row end mt"><button type="button" class="btn ghost" data-act="setupBack">Kembali</button><button class="btn" type="submit">Seterusnya</button></div></form>';
    } else {
      body = '<h2>3. ADMIN pertama</h2>' +
        (c.setupCodeConfigured ? '' : noticeHtml('warn', 'Kod setup belum ditetapkan. Pemilik salinan perlu menambah Script Property "SETUP_CODE" dalam Apps Script (Project Settings > Script Properties) sebelum langkah ini boleh diselesaikan.')) +
        '<form data-form="setup3" novalidate>' +
        field('fullName', 'Nama penuh', { required: true, max: 100, ac: 'name' }) +
        '<div class="grid-2">' + field('phone', 'Nombor telefon (ID login)', { required: true, inputmode: 'tel', max: 20, ac: 'tel' }) +
        field('email', 'Alamat emel', { required: true, type: 'email', max: 254, ac: 'email' }) + '</div>' +
        '<div class="grid-2">' + pwField('password', 'Kata laluan', { ac: 'new-password' }) + pwField('confirm', 'Sahkan kata laluan', { ac: 'new-password' }) + '</div>' +
        pwField('setupCode', 'Kod setup rahsia', { ac: 'off', hint: 'Kod yang ditetapkan oleh pemilik salinan dalam Script Properties. Kod ini dipadam selepas setup berjaya.' }) +
        '<div class="btn-row end mt"><button type="button" class="btn ghost" data-act="setupBack">Kembali</button><button class="btn" type="submit">Lengkapkan Setup</button></div></form>';
    }
    renderAuth('<h2 style="text-align:center">First-Time Setup</h2><p class="muted small" style="text-align:center">Pemasangan baharu dikesan. Lengkapkan tetapan sekolah dan cipta ADMIN pertama.</p>' + steps + body, true);
  },

  showResult: function (health) {
    const list = health.checks.map(function (c) {
      return '<li><span class="chip ' + (c.ok ? 'ok' : (c.critical ? 'bad' : 'warn')) + '">' + (c.ok ? ICON.check + 'OK' : ICON.alert + (c.critical ? 'Gagal' : 'Amaran')) +
        '</span><div><b>' + esc(c.name) + '</b><div class="small muted">' + esc(c.detail) + '</div></div></li>';
    }).join('');
    renderAuth(noticeHtml(health.ok ? 'ok' : 'warn', health.ok ? 'Setup berjaya. Sistem sedia digunakan.' : 'Setup selesai tetapi health check menemui isu. Semak senarai di bawah.') +
      '<h3>Health check</h3><ul class="health">' + list + '</ul>' +
      '<button class="btn block mt" data-act="setupDone">Pergi ke log masuk</button>', true);
  }
};

CHANGE.setupLogo = function (el) {
  readImageFile(el, 500 * 1024).then(function (img) {
    Setup.data.logo = img;
    $('#logo-prev').innerHTML = img ? '<img class="logo-preview" src="' + esc(img.dataUrl) + '" alt="Pratonton logo">' : '';
  }).catch(function (e) { el.value = ''; toastErr(e); });
};
FORMS.setup1 = function (v) {
  if (!String(v.schoolName || '').trim()) return toast('Nama sekolah wajib diisi.', 'err');
  Setup.data.school = v; Setup.step = 2; Setup.render();
};
FORMS.setup2 = function (v) {
  if (tMin(v.opEnd) <= tMin(v.opStart)) return toast('Waktu tamat mesti selepas waktu mula.', 'err');
  Setup.data.opStart = v.opStart; Setup.data.opEnd = v.opEnd; Setup.data.allowedDomains = v.allowedDomains; Setup.data.rooms = v.rooms;
  Setup.step = 3; Setup.render();
};
ACT.setupBack = function () { Setup.step = Math.max(1, Setup.step - 1); Setup.render(); };
FORMS.setup3 = function (v, f, btn) {
  if (v.password !== v.confirm) return toast('Pengesahan kata laluan tidak sepadan.', 'err');
  const d = Setup.data;
  const payload = {
    setupCode: v.setupCode,
    school: d.school,
    opStart: d.opStart, opEnd: d.opEnd,
    allowedDomains: d.allowedDomains,
    initialRooms: String(d.rooms || '').split('\n').map(function (x) { return x.trim(); }).filter(String),
    logo: d.logo ? { name: d.logo.name, mimeType: d.logo.mimeType, base64: d.logo.base64 } : null,
    admin: { fullName: v.fullName, phone: v.phone, email: v.email, password: v.password, confirm: v.confirm }
  };
  busy(btn, call('setup.complete', payload)).then(function (r) { Setup.showResult(r.health); }).catch(toastErr);
};
ACT.setupDone = function () {
  App.refreshConfig().then(function () { Auth.renderLogin({ info: 'Log masuk menggunakan akaun ADMIN yang baru dicipta.' }); });
};

// ---- JsUser
'use strict';
/* =====================================================================
   Paparan USER (juga digunakan oleh ADMIN): Home, Tempah (kalendar + grid),
   Tempahan Saya, Profil, Notifikasi, butiran tempahan.
   ===================================================================== */

function refreshView() { if (S.view && VIEWS[S.view]) VIEWS[S.view](S.params); }

// ------------------------------------------------------------------ Kad tempahan
function bookingCard(b, opts) {
  opts = opts || {};
  return '<article class="bcard' + (b.status === 'CANCELLED' ? ' cancelled' : '') + '">' +
    '<div class="row between" style="align-items:flex-start;flex-wrap:nowrap"><div class="grow"><div class="title" style="font-weight:750">' + esc(b.programName) +
    '</div><div class="small muted">' + esc(b.roomName) + '</div></div>' + bookingChip(b.status) + '</div>' +
    '<div class="when">' + ICON.cal + '<span>' + esc(dmyLong(b.date)) + '</span></div>' +
    '<div class="when">' + ICON.clock + '<span>' + esc(b.start + ' – ' + b.end) + '</span></div>' +
    (opts.showApplicant ? '<div class="when">' + ICON.user + '<span>' + esc(b.applicantName) + (b.onBehalf ? ' <span class="chip xs">oleh ADMIN</span>' : '') + '</span></div>' : '') +
    '<div class="actions"><button class="btn sm ghost" data-act="bkDetail" data-id="' + esc(b.bookingId) + '">' + ICON.eye + 'Butiran</button>' +
    (b.canCancel ? '<button class="btn sm danger" data-act="bkCancel" data-id="' + esc(b.bookingId) + '">' + ICON.x + 'Batal</button>' : '') +
    '</div></article>';
}

function bookingRow(b) {
  return '<div class="item click" data-act="bkDetail" data-id="' + esc(b.bookingId) + '"><div class="date-badge"><div class="d">' + esc(b.date.slice(8, 10)) +
    '</div><div class="m">' + esc(MON_S[Number(b.date.slice(5, 7)) - 1]) + '</div></div><div class="grow"><div class="title ellipsis">' + esc(b.programName) +
    '</div><div class="meta">' + esc(b.roomName + ' · ' + b.start + '–' + b.end) + (isAdmin() ? ' · ' + esc(b.applicantName) : '') + '</div></div>' + bookingChip(b.status) + '</div>';
}

/** Cache ringkas tempahan yang dipaparkan supaya butiran boleh dibuka tanpa panggilan tambahan. */
const BOOKING_CACHE = {};
function cacheBookings(list) { (list || []).forEach(function (b) { BOOKING_CACHE[b.bookingId] = b; }); return list; }

const Bk = {
  detail: function (b) {
    BOOKING_CACHE[b.bookingId] = b;
    const admin = isAdmin();
    const rows = [
      ['Program/Aktiviti', b.programName], ['Tujuan', b.purpose], ['Bilik', b.roomName + (b.roomLocation ? ' (' + b.roomLocation + ')' : '')],
      ['Tarikh', dmyLong(b.date)], ['Masa', b.start + ' – ' + b.end], ['Pemohon', b.applicantName],
      ['ID Tempahan', b.bookingId], ['Dicipta', dtShow(b.createdAt)]
    ];
    if (admin && b.onBehalf) rows.push(['Dibuat oleh', b.createdByName + ' (ADMIN)']);
    if (b.status === 'CANCELLED') {
      rows.push(['Dibatalkan', dtShow(b.cancelledAt) + (admin && b.cancelledByName ? ' oleh ' + b.cancelledByName : '')]);
      if (b.cancelReason) rows.push(['Sebab', b.cancelReason]);
    }
    openModal({
      title: 'Butiran tempahan',
      body: '<div class="mb">' + bookingChip(b.status) + '</div><dl class="dl">' + rows.map(function (r) {
        return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
      }).join('') + '</dl>',
      footer: '<button class="btn ghost" data-act="bkPrint" data-id="' + esc(b.bookingId) + '">' + ICON.printer + 'Cetak</button>' +
        (b.canEdit ? '<button class="btn ghost" data-act="bkEdit" data-id="' + esc(b.bookingId) + '">' + ICON.edit + 'Edit</button>' : '') +
        (b.canCancel ? '<button class="btn danger" data-act="bkCancel" data-id="' + esc(b.bookingId) + '">' + ICON.x + 'Batalkan</button>' : '')
    });
  },

  cancel: function (b) {
    const adminOther = isAdmin() && b.applicantUserId !== S.user.userId;
    const msg = 'Batalkan tempahan "' + b.programName + '" di ' + b.roomName + ' pada ' + dmyLong(b.date) + ', ' + b.start + '–' + b.end + '? Slot akan dibuka semula.';
    confirmDialog('Batal tempahan', msg, {
      danger: true, okLabel: 'Ya, batalkan',
      input: adminOther ? { label: 'Sebab pembatalan', required: true, textarea: true } : null
    }).then(function (val) {
      if (!val) return;
      call('bookings.cancel', { bookingId: b.bookingId, reason: adminOther ? val : '' }).then(function (r) {
        BOOKING_CACHE[r.bookingId] = r;
        toast('Tempahan telah dibatalkan.');
        refreshView();
      }).catch(toastErr);
    });
  },

  print: function (b) {
    const c = S.config || {}, sc = c.school || {};
    document.getElementById('print-root').innerHTML = '<div class="slip"><div class="slip-head">' + (c.logo ? '<img src="' + esc(c.logo) + '" alt="">' : '') +
      '<div><div style="font-size:16pt;font-weight:bold">' + esc(sc.name) + '</div><div>' + esc([sc.address, sc.district, sc.state].filter(String).join(', ')) +
      '</div><div style="letter-spacing:2px;font-size:9pt">SMART ROOM BOOKING</div></div></div><h2>Slip Tempahan Bilik</h2><table>' +
      [['ID Tempahan', b.bookingId], ['Status', b.status === 'CONFIRMED' ? 'Disahkan' : 'Dibatalkan'], ['Program/Aktiviti', b.programName], ['Tujuan', b.purpose],
        ['Bilik', b.roomName], ['Tarikh', dmyLong(b.date)], ['Masa', b.start + ' – ' + b.end], ['Pemohon', b.applicantName], ['Tarikh tempahan', dtShow(b.createdAt)]]
        .map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><b>' + esc(r[1]) + '</b></td></tr>'; }).join('') +
      '</table><p style="font-size:9pt;color:#555;margin-top:16px">Dicetak pada ' + esc(dmy(today())) + ' daripada SMART ROOM BOOKING.</p></div>';
    setTimeout(function () { window.print(); }, 50);
  }
};

function withBooking(id, fn) {
  if (BOOKING_CACHE[id]) return fn(BOOKING_CACHE[id]);
  call('bookings.get', { bookingId: id }).then(function (b) { BOOKING_CACHE[id] = b; fn(b); }).catch(toastErr);
}
ACT.bkDetail = function (d) { withBooking(d.id, Bk.detail); };
ACT.bkCancel = function (d) { withBooking(d.id, Bk.cancel); };
ACT.bkPrint = function (d) { withBooking(d.id, Bk.print); };
ACT.bkEdit = function (d) { withBooking(d.id, function (b) { closeModal(); go('book', { editing: b }); }); };

// ------------------------------------------------------------------ Home (USER)
VIEWS.home = function () {
  call('home.summary').then(function (h) {
    setBell(h.unread);
    const sc = (S.config && S.config.school) || {};
    setMain(
      '<section class="hero"><div class="eyebrow">' + esc(sc.name) + '</div><h1>Selamat datang, ' + esc(S.user.fullName.split(' ')[0]) + '</h1>' +
      '<p style="margin:0;opacity:.85">' + esc(dmyLong(h.today)) + '</p><div class="btn-row mt"><button class="btn accent" data-act="go" data-view="book">' + ICON.plus + 'Tempah Bilik</button></div></section>' +
      (!h.emailVerified ? noticeHtml('warn', 'Emel anda belum disahkan. Notifikasi emel dan reset kata laluan tidak akan berfungsi sehingga emel disahkan. Pergi ke Profil untuk hantar semula pautan.') : '') +
      '<div class="stats"><div class="stat feature"><div class="num">' + h.upcomingCount + '</div><div class="lbl">Tempahan akan datang</div></div>' +
      '<div class="stat"><div class="num">' + h.todayCount + '</div><div class="lbl">Tempahan hari ini</div></div>' +
      '<div class="stat"><div class="num">' + h.activeRooms + '</div><div class="lbl">Bilik tersedia</div></div>' +
      '<div class="stat"><div class="num">' + h.unread + '</div><div class="lbl">Notifikasi belum dibaca</div></div></div>' +
      '<div class="card"><div class="card-title"><h2>Tempahan seterusnya</h2><button class="btn sm ghost" data-act="go" data-view="mine">Lihat semua</button></div>' +
      (h.next.length ? '<div class="list">' + cacheBookings(h.next).map(bookingRow).join('') + '</div>' : emptyHtml('Tiada tempahan akan datang.', 'cal')) + '</div>'
    );
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
ACT.retryView = function () { refreshView(); };

// ------------------------------------------------------------------ Tempah (kalendar + grid)
const BK = { date: null, roomId: null, sel: null, grid: null, calOpen: false, month: null, monthData: null, monthKey: '', editing: null, applicant: null };

VIEWS.book = function (params) {
  params = params || {};
  BK.editing = params.editing || null;
  BK.applicant = null;
  BK.sel = null;
  if (BK.editing) {
    BK.date = BK.editing.date < today() ? today() : BK.editing.date;
    BK.roomId = BK.editing.roomId;
  } else if (!BK.date || BK.date < today()) {
    BK.date = today();
  }
  BK.month = BK.date.slice(0, 7);
  BK.calOpen = window.matchMedia('(min-width: 1100px)').matches;
  BK.monthKey = '';
  loadBookGrid(true);
};

function loadBookGrid(first) {
  const main = document.getElementById('main');
  if (main && !document.getElementById('bk-slots')) setMain(loadingHtml('Memuatkan slot…'));
  else if (document.getElementById('bk-slots')) document.getElementById('bk-slots').innerHTML = loadingHtml('Memuatkan slot…');
  call('grid.day', { date: BK.date, excludeBookingId: BK.editing ? BK.editing.bookingId : '' }).then(function (g) {
    BK.grid = g;
    if (g.today && S.config) S.config.today = g.today;
    if (!g.rooms.length) { setMain(emptyHtml('Tiada bilik aktif untuk ditempah.', 'door')); return; }
    if (!g.rooms.some(function (r) { return r.roomId === BK.roomId; })) BK.roomId = g.rooms[0].roomId;
    if (first && BK.editing && BK.editing.date === BK.date && BK.editing.roomId === BK.roomId) {
      const room = currentRoom();
      const a = room.slots.findIndex(function (s) { return s.start === BK.editing.start; });
      const b = room.slots.findIndex(function (s) { return s.end === BK.editing.end; });
      if (a >= 0 && b >= a && room.slots.slice(a, b + 1).every(function (s) { return s.status === 'AVAILABLE'; })) BK.sel = { a: a, b: b };
    }
    renderBook();
    if (BK.calOpen) loadMonth();
  }).catch(function (e) { setMain(errorHtml(e.error, 'bkReload')); });
}
ACT.bkReload = function () { loadBookGrid(); };

function currentRoom() { return BK.grid.rooms.filter(function (r) { return r.roomId === BK.roomId; })[0]; }

function renderBook() {
  const g = BK.grid;
  const strip = [];
  for (let i = 0; i < 14; i++) {
    const d = addD(g.today, i);
    strip.push('<button class="date-pill' + (d === BK.date ? ' active' : '') + '" data-act="bkDate" data-date="' + d + '" aria-label="' + esc(dmyLong(d)) + '">' +
      '<span class="dn">' + (i === 0 ? 'Hari ini' : DAYS_S[dow(d)]) + '</span><span class="dd">' + d.slice(8, 10) + '</span><span class="dm">' + MON_S[Number(d.slice(5, 7)) - 1] + '</span></button>');
  }
  const rooms = g.rooms.map(function (r) {
    return '<button class="room-pick' + (r.roomId === BK.roomId ? ' active' : '') + '" data-act="bkRoom" data-id="' + esc(r.roomId) + '" aria-pressed="' + (r.roomId === BK.roomId) + '">' +
      '<span class="rn">' + esc(r.name) + '</span><span class="small muted">' + esc([r.location, r.capacity ? r.capacity + ' orang' : ''].filter(String).join(' · ') || '—') + '</span>' +
      '<span class="small"><span class="chip ' + (r.available ? 'ok' : '') + '">' + r.available + ' slot tersedia</span></span></button>';
  }).join('');
  const room = currentRoom();
  const ed = BK.editing;
  setMain(
    '<div class="page-head"><div><h1>' + (ed ? 'Edit tempahan' : 'Tempah bilik') + '</h1><p class="muted">Pilih tarikh, bilik dan satu atau beberapa slot 30 minit yang berturutan.</p></div>' +
    (ed ? '<button class="btn ghost" data-act="bkCancelEdit">Batal edit</button>' : '') + '</div>' +
    (ed ? noticeHtml('info', 'Mengedit: ' + ed.programName + ' (' + ed.applicantName + '). Asal: ' + ed.roomName + ', ' + dmy(ed.date) + ' ' + ed.start + '–' + ed.end) : '') +
    '<div class="book-layout"><div class="book-side"><div class="card"><div class="card-title"><h3>Tarikh</h3>' +
    '<button class="btn sm ghost" data-act="bkCalToggle" aria-expanded="' + BK.calOpen + '">' + ICON.cal + (BK.calOpen ? 'Tutup kalendar' : 'Kalendar bulanan') + '</button></div>' +
    '<div class="date-strip">' + strip.join('') + '</div><div id="bk-cal" class="cal mt"' + (BK.calOpen ? '' : ' hidden') + '>' + calendarHtml() + '</div>' +
    '<p class="small muted" style="margin:.5rem 0 0">Dipilih: <b>' + esc(dmyLong(BK.date)) + '</b></p></div>' +
    (room && room.hasImage || (room && room.facilities.length) ? '<div class="card"><h3>' + esc(room.name) + '</h3>' +
      (room.facilities.length ? '<div class="row" style="gap:.35rem">' + room.facilities.map(function (f) { return '<span class="chip">' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
      (room.hasImage ? '<button class="btn sm ghost mt" data-act="roomImage" data-id="' + esc(room.roomId) + '">' + ICON.image + 'Lihat gambar bilik</button>' : '') + '</div>' : '') +
    '</div><div class="book-main"><div class="card"><h3>Bilik</h3><div class="room-picks">' + rooms + '</div></div>' +
    '<div class="card"><div class="card-title"><h3>Slot · ' + esc(dmyLong(BK.date)) + '</h3><span class="small muted nowrap">' + esc(g.opStart + '–' + g.opEnd) + '</span></div>' +
    '<div class="legend"><span class="chip ok">' + ICON.check + 'Tersedia</span><span class="chip bad">' + ICON.x + 'Ditempah</span>' +
    '<span class="chip warn">' + ICON.lock + 'Disekat</span><span class="chip sel">' + ICON.dot + 'Dipilih</span></div>' +
    '<div id="bk-slots">' + slotsHtml() + '</div></div><div id="bk-selbar"></div></div></div>'
  );
  renderSelBar();
}

function slotsHtml() {
  const room = currentRoom();
  if (!room || !room.slots.length) return emptyHtml('Tiada slot dalam waktu operasi.', 'clock');
  return '<div class="slot-grid" role="group" aria-label="Slot masa">' + room.slots.map(function (s, i) {
    const selected = BK.sel && i >= BK.sel.a && i <= BK.sel.b;
    const st = selected ? 'SELECTED' : s.status;
    const ui = { AVAILABLE: ['check', 'Tersedia'], BOOKED: ['x', s.mine ? 'Tempahan anda' : 'Ditempah'], BLOCKED: ['lock', 'Disekat'], SELECTED: ['dot', 'Dipilih'], PAST: ['clock', 'Telah lepas'] }[st];
    const clickable = s.status === 'AVAILABLE' || (s.status === 'BOOKED' && s.bookingId);
    const label = s.status === 'BOOKED' ? (s.label + (s.applicant ? ' · ' + s.applicant : '')) : s.status === 'BLOCKED' ? s.label : '';
    return '<button class="slot ' + st + (s.mine ? ' mine' : '') + '" data-act="bkSlot" data-i="' + i + '"' + (clickable ? '' : ' aria-disabled="true"') +
      ' aria-pressed="' + !!selected + '" aria-label="' + esc(s.start + ' hingga ' + s.end + ', ' + ui[1] + (label ? ', ' + label : '')) + '">' +
      '<span class="t">' + esc(s.start) + '</span><span class="s">' + ICON[ui[0]] + esc(ui[1]) + '</span>' + (label ? '<span class="l">' + esc(label) + '</span>' : '') + '</button>';
  }).join('') + '</div>';
}

function renderSelBar() {
  const el = document.getElementById('bk-selbar');
  if (!el) return;
  if (!BK.sel) { el.innerHTML = ''; return; }
  const room = currentRoom();
  const a = room.slots[BK.sel.a], b = room.slots[BK.sel.b];
  const n = BK.sel.b - BK.sel.a + 1;
  el.innerHTML = '<div class="sel-bar"><div><div class="sel-t">' + esc(a.start + ' – ' + b.end) + '</div><div class="small">' + esc(room.name + ' · ' + dmy(BK.date) + ' · ' + n + ' slot (' + (n * 30) + ' minit)') +
    '</div></div><div class="btn-row"><button class="btn sm ghost" style="color:#fff;border-color:rgba(255,255,255,.4)" data-act="bkClear">Kosongkan</button>' +
    '<button class="btn sm accent" data-act="bkProceed">Teruskan</button></div></div>';
}

function rerenderSlots() { document.getElementById('bk-slots').innerHTML = slotsHtml(); renderSelBar(); }

ACT.bkDate = function (d) { BK.date = d.date; BK.sel = null; BK.month = d.date.slice(0, 7); loadBookGrid(); };
ACT.bkRoom = function (d) { BK.roomId = d.id; BK.sel = null; BK.monthKey = ''; renderBook(); if (BK.calOpen) loadMonth(); };
ACT.bkClear = function () { BK.sel = null; rerenderSlots(); };
ACT.bkCancelEdit = function () { BK.editing = null; go('abookings'); };
ACT.bkCalToggle = function () {
  BK.calOpen = !BK.calOpen;
  renderBook();
  if (BK.calOpen) loadMonth();
};
ACT.bkSlot = function (d) {
  const room = currentRoom();
  const i = Number(d.i);
  const s = room.slots[i];
  if (s.status === 'BOOKED' && s.bookingId) return withBooking(s.bookingId, Bk.detail);
  if (s.status !== 'AVAILABLE') {
    if (s.status === 'BOOKED') toast('Slot ini telah ditempah.', 'err');
    else if (s.status === 'BLOCKED') toast('Slot ini disekat: ' + s.label, 'err');
    else toast('Slot yang masanya telah lepas tidak boleh ditempah.', 'err');
    return;
  }
  const sel = BK.sel;
  if (!sel) BK.sel = { a: i, b: i };
  else if (i >= sel.a && i <= sel.b) {
    if (sel.a === sel.b) BK.sel = null;
    else if (i === sel.a) BK.sel = { a: sel.a + 1, b: sel.b };
    else if (i === sel.b) BK.sel = { a: sel.a, b: sel.b - 1 };
    else BK.sel = { a: i, b: i };
  } else {
    const a = Math.min(i, sel.a), b = Math.max(i, sel.b);
    const allFree = room.slots.slice(a, b + 1).every(function (x) { return x.status === 'AVAILABLE'; });
    if (allFree) BK.sel = { a: a, b: b };
    else { BK.sel = { a: i, b: i }; toast('Slot mesti berturutan tanpa slot yang ditempah atau disekat di antaranya.', 'err'); }
  }
  rerenderSlots();
};

// Kalendar bulanan
function calendarHtml() {
  const m = BK.month || BK.date.slice(0, 7);
  const first = m + '-01';
  const startPad = (dow(first) + 6) % 7; // Isnin dahulu
  const nextMonth = addD(first, 32).slice(0, 7) + '-01';
  const daysIn = Number(addD(nextMonth, -1).slice(8, 10));
  const md = (BK.monthData && BK.monthKey === m + '|' + BK.roomId) ? BK.monthData : { counts: {}, blocked: {} };
  const t = BK.grid ? BK.grid.today : today();
  let cells = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'].map(function (x) { return '<div class="cal-dow">' + x + '</div>'; }).join('');
  for (let i = 0; i < startPad; i++) cells += '<div></div>';
  for (let day = 1; day <= daysIn; day++) {
    const d = m + '-' + String(day).padStart(2, '0');
    const past = d < t;
    const dots = (md.counts[d] ? '<span class="dot" title="Ada tempahan"></span>' : '') + (md.blocked[d] ? '<span class="dot blk" title="Ada sekatan"></span>' : '');
    cells += '<button class="cal-day' + (d === t ? ' today' : '') + (d === BK.date ? ' active' : '') + '" data-act="bkDate" data-date="' + d + '"' + (past ? ' disabled' : '') +
      ' aria-label="' + esc(dmyLong(d)) + (md.counts[d] ? ', ' + md.counts[d] + ' tempahan' : '') + '">' + day + (dots ? '<span class="dots">' + dots + '</span>' : '') + '</button>';
  }
  const prevDisabled = m <= t.slice(0, 7);
  return '<div class="cal-head"><button class="icon-btn" data-act="bkMonth" data-dir="-1" aria-label="Bulan sebelum"' + (prevDisabled ? ' disabled' : '') + '>' + ICON.left + '</button>' +
    '<b>' + MON_L[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) + '</b><button class="icon-btn" data-act="bkMonth" data-dir="1" aria-label="Bulan seterusnya">' + ICON.right + '</button></div>' +
    '<div class="cal-grid">' + cells + '</div><div class="row small muted mt" style="gap:.75rem"><span><span class="dot" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--bad)"></span> Ada tempahan</span>' +
    '<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#d4a400"></span> Ada sekatan</span></div>';
}
function loadMonth() {
  const key = BK.month + '|' + BK.roomId;
  if (BK.monthKey === key) return;
  call('grid.month', { month: BK.month, roomId: BK.roomId }).then(function (r) {
    BK.monthData = r; BK.monthKey = key;
    const el = document.getElementById('bk-cal');
    if (el) el.innerHTML = calendarHtml();
  }).catch(function () {});
}
ACT.bkMonth = function (d) {
  const first = BK.month + '-01';
  BK.month = Number(d.dir) > 0 ? addD(first, 32).slice(0, 7) : addD(first, -1).slice(0, 7);
  const el = document.getElementById('bk-cal');
  if (el) el.innerHTML = calendarHtml();
  loadMonth();
};
ACT.roomImage = function (d) {
  openModal({ title: 'Gambar bilik', body: loadingHtml(), wide: true });
  call('rooms.image', { roomId: d.id }).then(function (r) {
    setModalBody(r.image ? '<img class="room-img" src="' + esc(r.image) + '" alt="Gambar bilik">' : emptyHtml('Gambar tidak tersedia.', 'image'));
  }).catch(function (e) { setModalBody(errorHtml(e.error)); });
};

// Borang tempahan
ACT.bkProceed = function () {
  const room = currentRoom();
  const a = room.slots[BK.sel.a], b = room.slots[BK.sel.b];
  const ed = BK.editing;
  const admin = isAdmin();
  openModal({
    title: ed ? 'Simpan perubahan tempahan' : 'Sahkan tempahan',
    body: '<dl class="dl mb"><dt>Bilik</dt><dd>' + esc(room.name) + '</dd><dt>Tarikh</dt><dd>' + esc(dmyLong(BK.date)) + '</dd><dt>Masa</dt><dd>' + esc(a.start + ' – ' + b.end) + '</dd>' +
      '<dt>Pemohon</dt><dd id="bk-applicant-name">' + esc(ed ? ed.applicantName : S.user.fullName) + '</dd></dl>' +
      '<form data-form="bkSubmit" id="bk-form" novalidate>' +
      (admin && !ed ? '<div class="card mb" style="box-shadow:none"><b>Tempah bagi pihak pengguna (pilihan)</b><div class="row mt" style="flex-wrap:nowrap"><input class="input" id="bk-user-q" placeholder="Cari nama atau no. telefon">' +
        '<button type="button" class="btn ghost" data-act="bkFindUser">' + ICON.search + '</button></div><div id="bk-user-res" class="mt"></div></div>' : '') +
      field('programName', 'Nama program/aktiviti', { required: true, max: 150, value: ed ? ed.programName : '' }) +
      field('purpose', 'Tujuan penggunaan', { required: true, max: 500, textarea: true, value: ed ? ed.purpose : '' }) +
      '</form>',
    footer: '<button class="btn ghost" data-act="closeModal">Batal</button><button class="btn" data-act="bkSubmitBtn">' + ICON.check + (ed ? 'Simpan' : 'Tempah sekarang') + '</button>'
  });
};
ACT.bkSubmitBtn = function (d, btn) { FORMS.bkSubmit(formData(document.getElementById('bk-form')), null, btn); };
ACT.bkFindUser = function () {
  const q = ($('#bk-user-q').value || '').trim();
  const box = $('#bk-user-res');
  box.innerHTML = loadingHtml('Mencari…');
  call('users.list', { q: q, status: 'ACTIVE' }).then(function (list) {
    if (!list.length) { box.innerHTML = '<p class="small muted">Tiada pengguna aktif ditemui.</p>'; return; }
    box.innerHTML = '<label class="check"><input type="radio" name="bkApplicant" value="" data-name="' + esc(S.user.fullName) + '" data-change="bkPickUser"' + (!BK.applicant ? ' checked' : '') + '> Saya sendiri</label>' +
      list.slice(0, 20).map(function (u) {
        return '<label class="check"><input type="radio" name="bkApplicant" value="' + esc(u.userId) + '" data-name="' + esc(u.fullName) + '" data-change="bkPickUser"' +
          (BK.applicant && BK.applicant.id === u.userId ? ' checked' : '') + '> ' + esc(u.fullName) + ' <span class="small muted">' + esc(u.phone) + '</span></label>';
      }).join('');
  }).catch(function (e) { box.innerHTML = errorHtml(e.error); });
};
CHANGE.bkPickUser = function (el) {
  BK.applicant = el.value ? { id: el.value, name: el.getAttribute('data-name') } : null;
  $('#bk-applicant-name').textContent = BK.applicant ? BK.applicant.name : S.user.fullName;
};
FORMS.bkSubmit = function (v, f, btn) {
  if (!String(v.programName || '').trim() || !String(v.purpose || '').trim()) return toast('Nama program dan tujuan wajib diisi.', 'err');
  const room = currentRoom();
  const payload = {
    roomId: room.roomId, date: BK.date, start: room.slots[BK.sel.a].start, end: room.slots[BK.sel.b].end,
    programName: v.programName, purpose: v.purpose
  };
  let action = 'bookings.create';
  if (BK.editing) { action = 'bookings.update'; payload.bookingId = BK.editing.bookingId; }
  else if (BK.applicant) payload.applicantUserId = BK.applicant.id;
  busy(btn, call(action, payload)).then(function (b) {
    BOOKING_CACHE[b.bookingId] = b;
    const wasEdit = !!BK.editing;
    BK.sel = null; BK.editing = null; BK.applicant = null; BK.monthKey = '';
    openModal({
      title: wasEdit ? 'Tempahan dikemas kini' : 'Tempahan berjaya',
      body: noticeHtml('ok', wasEdit ? 'Perubahan telah disimpan dan pemohon dimaklumkan.' : 'Tempahan anda telah disahkan secara automatik.') +
        '<dl class="dl"><dt>Program</dt><dd>' + esc(b.programName) + '</dd><dt>Bilik</dt><dd>' + esc(b.roomName) + '</dd><dt>Tarikh</dt><dd>' + esc(dmyLong(b.date)) +
        '</dd><dt>Masa</dt><dd>' + esc(b.start + ' – ' + b.end) + '</dd><dt>Pemohon</dt><dd>' + esc(b.applicantName) + '</dd><dt>ID</dt><dd>' + esc(b.bookingId) + '</dd></dl>',
      footer: '<button class="btn ghost" data-act="bkPrint" data-id="' + esc(b.bookingId) + '">' + ICON.printer + 'Cetak</button>' +
        '<button class="btn ghost" data-act="go" data-view="' + (isAdmin() ? 'abookings' : 'mine') + '">Senarai tempahan</button>' +
        '<button class="btn" data-act="closeModal">Tempah lagi</button>',
      onClose: function () { if (S.view === 'book') { BK.editing = null; loadBookGrid(); } }
    });
  }).catch(function (e) {
    toastErr(e);
    if (['SLOT_TAKEN', 'SLOT_BLOCKED', 'ROOM_INACTIVE', 'PAST_DATE'].indexOf(e.code) >= 0) {
      closeModal(); BK.sel = null; loadBookGrid();
    }
  });
};

// ------------------------------------------------------------------ Tempahan Saya
let MINE_TAB = 'upcoming';
VIEWS.mine = function () {
  call('bookings.mine').then(function (r) {
    cacheBookings(r.upcoming); cacheBookings(r.history);
    const list = MINE_TAB === 'upcoming' ? r.upcoming : r.history;
    setMain('<div class="page-head"><div><h1>Tempahan saya</h1><p class="muted">Tempahan akan datang dipaparkan dahulu.</p></div>' +
      '<button class="btn" data-act="go" data-view="book">' + ICON.plus + 'Tempah</button></div>' +
      '<div class="tabs" role="tablist"><button class="tab' + (MINE_TAB === 'upcoming' ? ' active' : '') + '" role="tab" data-act="mineTab" data-tab="upcoming">Akan datang (' + r.upcoming.length + ')</button>' +
      '<button class="tab' + (MINE_TAB === 'history' ? ' active' : '') + '" role="tab" data-act="mineTab" data-tab="history">Terdahulu & dibatalkan (' + r.history.length + ')</button></div>' +
      (list.length ? '<div class="cards">' + list.map(function (b) { return bookingCard(b); }).join('') + '</div>'
        : emptyHtml(MINE_TAB === 'upcoming' ? 'Tiada tempahan akan datang.' : 'Tiada rekod terdahulu.', 'list')));
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
ACT.mineTab = function (d) { MINE_TAB = d.tab; VIEWS.mine(); };

// ------------------------------------------------------------------ Profil
VIEWS.profile = function () {
  call('me.get').then(function (u) {
    S.user = u; setBell(u.unread);
    setMain('<div class="page-head"><h1>Profil</h1></div>' +
      '<div class="card"><div class="row" style="flex-wrap:nowrap"><div class="avatar">' + esc(initials(u.fullName)) + '</div><div class="grow"><div style="font-weight:750">' + esc(u.fullName) +
      '</div><div class="small muted">' + esc(u.phone) + ' · ' + esc(u.email) + '</div></div>' + roleChip(u.role) + '</div>' +
      '<div class="row mt">' + (u.emailVerified ? '<span class="chip ok">' + ICON.check + 'Emel disahkan</span>'
        : '<span class="chip warn">' + ICON.alert + 'Emel belum disahkan</span><button class="btn sm ghost" data-act="meResend">' + ICON.mail + 'Hantar semula pautan</button>') + '</div></div>' +
      ((IS_PWA || (S.config && S.config.pwaUrl)) ? '<div class="card"><h2>Aplikasi</h2>' + installSlotHtml() + '</div>' : '') +
      '<div class="card"><h2>Maklumat peribadi</h2><form data-form="meUpdate" novalidate>' +
      field('fullName', 'Nama penuh', { required: true, max: 100, value: u.fullName }) +
      field('phone', 'Nombor telefon (ID login)', { readonly: true, value: u.phone, hint: 'Nombor telefon tidak boleh diubah sendiri. Hubungi pentadbir jika perlu.' }) +
      field('email', 'Alamat emel', { required: true, type: 'email', max: 254, value: u.email, hint: 'Jika emel ditukar, pautan pengesahan baharu akan dihantar.' }) +
      '<div class="btn-row end"><button class="btn" type="submit">Simpan</button></div></form></div>' +
      '<div class="card"><h2>Keselamatan akaun</h2><form data-form="mePassword" novalidate>' +
      pwField('current', 'Kata laluan semasa') + '<div class="grid-2">' +
      pwField('password', 'Kata laluan baharu', { ac: 'new-password', hint: 'Sekurang-kurangnya 8 aksara, huruf dan nombor.' }) +
      pwField('confirm', 'Sahkan kata laluan baharu', { ac: 'new-password' }) + '</div>' +
      '<div class="btn-row end"><button class="btn" type="submit">Tukar kata laluan</button></div></form></div>' +
      '<div class="card"><h2>Paparan</h2><div class="row between"><span>Mod gelap</span><button class="btn ghost" data-act="toggleTheme">' + ICON.moon + 'Tukar mod</button></div></div>' +
      '<div class="card"><button class="btn danger block" data-act="logout">' + ICON.logout + 'Log keluar</button></div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
FORMS.meUpdate = function (v, f, btn) {
  const emailChanged = v.email.trim().toLowerCase() !== String(S.user.email).toLowerCase();
  const run = function () {
    busy(btn, call('me.update', { fullName: v.fullName, email: v.email })).then(function (u) {
      S.user = u;
      toast(emailChanged ? 'Profil disimpan. Sila sahkan emel baharu melalui pautan yang dihantar.' : 'Profil disimpan.');
      VIEWS.profile();
    }).catch(toastErr);
  };
  if (!emailChanged) return run();
  confirmDialog('Tukar emel', 'Emel baharu perlu disahkan sebelum boleh digunakan untuk notifikasi dan reset kata laluan. Teruskan?').then(function (ok) { if (ok) run(); });
};
FORMS.mePassword = function (v, f, btn) {
  if (v.password !== v.confirm) return toast('Pengesahan kata laluan tidak sepadan.', 'err');
  busy(btn, call('me.changePassword', v)).then(function (r) { setToken(r.token); f.reset(); toast(r.message); }).catch(toastErr);
};
ACT.meResend = function (d, btn) { busy(btn, call('me.resendVerification')).then(function (r) { toast(r.message); }).catch(toastErr); };

// ------------------------------------------------------------------ Notifikasi
VIEWS.notifications = function () {
  call('notifications.list').then(function (r) {
    setBell(r.unread);
    setMain('<div class="page-head"><div><h1>Notifikasi</h1><p class="muted">' + r.unread + ' belum dibaca</p></div>' +
      (r.unread ? '<button class="btn ghost" data-act="notifAll">' + ICON.check + 'Tanda semua dibaca</button>' : '') + '</div>' +
      (r.items.length ? '<div class="list">' + r.items.map(function (n) {
        return '<div class="item click' + (n.read ? '' : ' unread') + '" data-act="notifOpen" data-id="' + esc(n.id) + '" data-rel="' + esc(n.relatedId) + '" data-read="' + n.read + '">' +
          '<div class="grow"><div class="row between" style="flex-wrap:nowrap"><span class="title">' + esc(n.title) + '</span><span class="xs muted nowrap">' + esc(dtShow(n.at)) + '</span></div>' +
          '<div class="small" style="white-space:pre-line">' + esc(n.message) + '</div>' +
          '<div class="xs muted mt" style="margin-top:.25rem">' + (n.read ? 'Dibaca' : '<b>Belum dibaca</b>') +
          (n.emailStatus && n.emailStatus !== 'NOT_REQUIRED' ? ' · Emel: ' + esc({ SENT: 'dihantar', FAILED: 'gagal', QUEUED: 'dalam ringkasan' }[n.emailStatus] || n.emailStatus) : '') + '</div></div></div>';
      }).join('') + '</div>' : emptyHtml('Tiada notifikasi.', 'bell')));
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
ACT.notifAll = function (d, btn) { busy(btn, call('notifications.markRead', { all: true })).then(function (r) { setBell(r.unread); VIEWS.notifications(); }).catch(toastErr); };
ACT.notifOpen = function (d, el) {
  if (d.read !== 'true') {
    call('notifications.markRead', { ids: [d.id] }).then(function (r) { setBell(r.unread); el.classList.remove('unread'); el.setAttribute('data-read', 'true'); }).catch(function () {});
  }
  if (d.rel && d.rel.indexOf('BK-') === 0) withBooking(d.rel, Bk.detail);
};

// ---- JsAdmin
'use strict';
/* =====================================================================
   Paparan ADMIN: Dashboard, Tempahan, Bilik, Pengguna, Lain-lain,
   Sekatan, Laporan, Audit Log, Backup & Restore, Tetapan.
   Semua kawalan akses sebenar dibuat di backend.
   ===================================================================== */

// ------------------------------------------------------------------ Dashboard
VIEWS.dashboard = function () {
  call('admin.dashboard').then(function (d) {
    setBell(d.unread);
    cacheBookings(d.todayList); cacheBookings(d.recent);
    const s = d.stats;
    setMain('<div class="page-head"><div><h1>Dashboard</h1><p class="muted">' + esc(dmyLong(d.today)) + '</p></div>' +
      '<div class="btn-row"><button class="btn" data-act="go" data-view="book">' + ICON.plus + 'Tempahan baharu</button></div></div>' +
      (d.lastBackupStatus === 'FAILED' ? noticeHtml('bad', 'Backup terakhir gagal. Semak modul Backup & Restore.') : '') +
      (s.pendingUsers ? noticeHtml('info', s.pendingUsers + ' akaun belum mengesahkan emel.') : '') +
      '<div class="stats"><div class="stat feature"><div class="num">' + s.todayBookings + '</div><div class="lbl">Tempahan hari ini</div></div>' +
      '<div class="stat"><div class="num">' + s.activeRooms + '</div><div class="lbl">Bilik aktif</div></div>' +
      '<div class="stat"><div class="num">' + s.upcoming + '</div><div class="lbl">Tempahan akan datang</div></div>' +
      '<div class="stat"><div class="num">' + s.thisMonth + '</div><div class="lbl">Tempahan bulan ini</div></div></div>' +
      '<div class="grid-2" style="gap:1rem;align-items:start"><div class="card"><div class="card-title"><h2>Jadual hari ini</h2></div>' +
      (d.todayList.length ? '<div class="list">' + d.todayList.map(bookingRow).join('') + '</div>' : emptyHtml('Tiada tempahan hari ini.', 'cal')) + '</div>' +
      '<div class="card"><div class="card-title"><h2>Tempahan terkini</h2><button class="btn sm ghost" data-act="go" data-view="abookings">Semua</button></div>' +
      (d.recent.length ? '<div class="list">' + d.recent.map(bookingRow).join('') + '</div>' : emptyHtml('Belum ada tempahan.', 'list')) + '</div></div>' +
      '<p class="small muted mt">Backup terakhir: ' + esc(d.lastBackupAt ? dtShow(d.lastBackupAt) : 'belum ada') + '</p>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};

// ------------------------------------------------------------------ Semua tempahan
const AB = { from: '', to: '', roomId: '', status: 'CONFIRMED', q: '', rooms: null };
VIEWS.abookings = function () {
  if (!AB.from) AB.from = today();
  const roomsP = AB.rooms ? Promise.resolve(AB.rooms) : call('rooms.listAll').then(function (r) { AB.rooms = r; return r; });
  roomsP.then(function (rooms) {
    setMain('<div class="page-head"><div><h1>Tempahan</h1><p class="muted">Semua tempahan sekolah.</p></div>' +
      '<button class="btn" data-act="go" data-view="book">' + ICON.plus + 'Tempahan baharu</button></div>' +
      '<form class="filters" data-form="abFilter">' +
      field('from', 'Dari', { type: 'date', value: AB.from }) + field('to', 'Hingga', { type: 'date', value: AB.to }) +
      '<label class="field"><span>Bilik</span><select class="input" name="roomId"><option value="">Semua bilik</option>' +
      rooms.map(function (r) { return '<option value="' + esc(r.roomId) + '"' + (AB.roomId === r.roomId ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Status</span><select class="input" name="status"><option value="">Semua</option><option value="CONFIRMED"' + (AB.status === 'CONFIRMED' ? ' selected' : '') +
      '>Disahkan</option><option value="CANCELLED"' + (AB.status === 'CANCELLED' ? ' selected' : '') + '>Dibatalkan</option></select></label>' +
      '<label class="field"><span>Carian</span><div class="row" style="flex-wrap:nowrap"><input class="input" name="q" value="' + esc(AB.q) + '" placeholder="Program / pemohon">' +
      '<button class="btn" type="submit" aria-label="Tapis">' + ICON.search + '</button></div></label></form><div id="ab-list">' + loadingHtml() + '</div>');
    loadAdminBookings();
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
function loadAdminBookings() {
  call('admin.bookings', { from: AB.from, to: AB.to, roomId: AB.roomId, status: AB.status, q: AB.q }).then(function (r) {
    cacheBookings(r.items);
    const el = document.getElementById('ab-list');
    if (!el) return;
    el.innerHTML = '<p class="small muted">' + r.total + ' rekod' + (r.total > r.items.length ? ' (300 pertama dipaparkan)' : '') + '</p>' +
      (r.items.length ? '<div class="cards">' + r.items.map(function (b) { return bookingCard(b, { showApplicant: true }); }).join('') + '</div>' : emptyHtml('Tiada tempahan sepadan.', 'list'));
  }).catch(function (e) { const el = document.getElementById('ab-list'); if (el) el.innerHTML = errorHtml(e.error); });
}
FORMS.abFilter = function (v) { AB.from = v.from; AB.to = v.to; AB.roomId = v.roomId; AB.status = v.status; AB.q = v.q; loadAdminBookings(); };

// ------------------------------------------------------------------ Bilik
let ROOMS = [];
VIEWS.rooms = function () {
  call('rooms.listAll').then(function (rooms) {
    ROOMS = rooms; AB.rooms = rooms;
    setMain('<div class="page-head"><div><h1>Bilik</h1><p class="muted">' + rooms.filter(function (r) { return r.status === 'ACTIVE'; }).length + ' aktif daripada ' + rooms.length + ' bilik.</p></div>' +
      '<button class="btn" data-act="roomEdit">' + ICON.plus + 'Tambah bilik</button></div>' +
      (rooms.length ? '<div class="cards">' + rooms.map(function (r) {
        return '<article class="bcard' + (r.status === 'ACTIVE' ? '' : ' cancelled') + '"><div class="row between" style="flex-wrap:nowrap"><div class="grow"><div style="font-weight:750">' + esc(r.name) +
          '</div><div class="small muted">' + esc([r.location, r.capacity ? r.capacity + ' orang' : ''].filter(String).join(' · ') || '—') + '</div></div>' +
          (r.status === 'ACTIVE' ? '<span class="chip ok">Aktif</span>' : '<span class="chip">Tidak aktif</span>') + '</div>' +
          (r.facilities.length ? '<div class="row" style="gap:.3rem">' + r.facilities.map(function (f) { return '<span class="chip">' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
          '<div class="actions"><button class="btn sm ghost" data-act="roomEdit" data-id="' + esc(r.roomId) + '">' + ICON.edit + 'Edit</button>' +
          (r.hasImage ? '<button class="btn sm ghost" data-act="roomImage" data-id="' + esc(r.roomId) + '">' + ICON.image + 'Gambar</button>' : '') +
          '<button class="btn sm ' + (r.status === 'ACTIVE' ? 'ghost' : '') + '" data-act="roomToggle" data-id="' + esc(r.roomId) + '">' + (r.status === 'ACTIVE' ? 'Nyahaktif' : 'Aktifkan') + '</button></div></article>';
      }).join('') + '</div>' : emptyHtml('Belum ada bilik. Tambah bilik pertama.', 'door')));
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
let ROOM_IMG = null;
ACT.roomEdit = function (d) {
  const r = ROOMS.filter(function (x) { return x.roomId === d.id; })[0] || { facilities: [], status: 'ACTIVE' };
  ROOM_IMG = null;
  const facs = (S.config.facilities || []).slice();
  r.facilities.forEach(function (f) { if (facs.indexOf(f) < 0) facs.push(f); });
  openModal({
    title: r.roomId ? 'Edit bilik' : 'Tambah bilik',
    body: '<form data-form="roomSave" id="room-form" novalidate><input type="hidden" name="roomId" value="' + esc(r.roomId || '') + '">' +
      field('name', 'Nama bilik', { required: true, max: 100, value: r.name }) +
      '<div class="grid-2">' + field('location', 'Lokasi', { max: 150, value: r.location }) + field('capacity', 'Kapasiti', { type: 'number', min: 0, value: r.capacity, inputmode: 'numeric' }) + '</div>' +
      '<div class="field"><span>Kemudahan</span><div class="checks">' + facs.map(function (f) {
        return '<label class="check"><input type="checkbox" name="facilities[]" value="' + esc(f) + '"' + (r.facilities.indexOf(f) >= 0 ? ' checked' : '') + '> ' + esc(f) + '</label>';
      }).join('') + '</div></div>' +
      field('extraFacilities', 'Kemudahan lain (pisahkan dengan koma)', { max: 200 }) +
      '<label class="field"><span>Gambar bilik (pilihan, maks. 2 MB)</span><input class="input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-change="roomImg"></label>' +
      (r.hasImage ? '<label class="check"><input type="checkbox" name="removeImage"> Buang gambar sedia ada</label>' : '') +
      '<label class="check"><input type="checkbox" name="active"' + (r.status === 'ACTIVE' ? ' checked' : '') + '> Bilik aktif (boleh ditempah)</label></form>',
    footer: '<button class="btn ghost" data-act="closeModal">Batal</button><button class="btn" data-act="roomSaveBtn">Simpan</button>'
  });
};
CHANGE.roomImg = function (el) { readImageFile(el, 2 * 1024 * 1024).then(function (img) { ROOM_IMG = img; }).catch(function (e) { el.value = ''; toastErr(e); }); };
ACT.roomSaveBtn = function (d, btn) { FORMS.roomSave(formData(document.getElementById('room-form')), null, btn); };
FORMS.roomSave = function (v, f, btn) {
  const facilities = (v.facilities || []).concat(String(v.extraFacilities || '').split(',').map(function (x) { return x.trim(); }).filter(String));
  const payload = {
    roomId: v.roomId, name: v.name, location: v.location, capacity: v.capacity, facilities: facilities,
    status: v.active ? 'ACTIVE' : 'INACTIVE', removeImage: !!v.removeImage,
    image: ROOM_IMG ? { name: ROOM_IMG.name, mimeType: ROOM_IMG.mimeType, base64: ROOM_IMG.base64 } : null
  };
  busy(btn, call('rooms.save', payload)).then(function () { closeModal(); toast('Bilik disimpan.'); AB.rooms = null; VIEWS.rooms(); }).catch(toastErr);
};
ACT.roomToggle = function (d) {
  const r = ROOMS.filter(function (x) { return x.roomId === d.id; })[0];
  const toActive = r.status !== 'ACTIVE';
  confirmDialog(toActive ? 'Aktifkan bilik' : 'Nyahaktif bilik',
    toActive ? 'Aktifkan ' + r.name + '? Bilik boleh ditempah semula.' : 'Nyahaktif ' + r.name + '? Tempahan baharu tidak dibenarkan. Tempahan sedia ada dan sejarah dikekalkan.',
    { danger: !toActive, okLabel: toActive ? 'Aktifkan' : 'Nyahaktif' }).then(function (ok) {
    if (!ok) return;
    call('rooms.setStatus', { roomId: r.roomId, status: toActive ? 'ACTIVE' : 'INACTIVE' }).then(function (res) {
      toast(toActive ? 'Bilik diaktifkan.' : 'Bilik dinyahaktifkan.' + (res.upcomingBookings ? ' Ada ' + res.upcomingBookings + ' tempahan akan datang untuk bilik ini — semak di modul Tempahan.' : ''));
      AB.rooms = null; VIEWS.rooms();
    }).catch(toastErr);
  });
};

// ------------------------------------------------------------------ Pengguna
const UF = { q: '', status: '', role: '' };
VIEWS.users = function () {
  setMain('<div class="page-head"><div><h1>Pengguna</h1><p class="muted">Urus akaun guru, staf dan AKP.</p></div>' +
    '<button class="btn" data-act="userCreate">' + ICON.plus + 'Cipta akaun</button></div>' +
    '<form class="filters" data-form="userFilter"><label class="field" style="grid-column:1/-1"><span>Carian</span><div class="row" style="flex-wrap:nowrap"><input class="input" name="q" value="' + esc(UF.q) + '" placeholder="Nama, telefon atau emel">' +
    '<button class="btn" type="submit" aria-label="Cari">' + ICON.search + '</button></div></label>' +
    '<label class="field"><span>Status</span><select class="input" name="status"><option value="">Semua</option>' +
    Object.keys(ACC_LABEL).map(function (k) { return '<option value="' + k + '"' + (UF.status === k ? ' selected' : '') + '>' + esc(ACC_LABEL[k]) + '</option>'; }).join('') + '</select></label>' +
    '<label class="field"><span>Role</span><select class="input" name="role"><option value="">Semua</option><option' + (UF.role === 'USER' ? ' selected' : '') + '>USER</option><option' + (UF.role === 'ADMIN' ? ' selected' : '') + '>ADMIN</option></select></label>' +
    '</form><div id="user-list">' + loadingHtml() + '</div>');
  loadUsers();
};
function loadUsers() {
  call('users.list', UF).then(function (list) {
    const el = document.getElementById('user-list');
    if (!el) return;
    el.innerHTML = '<p class="small muted">' + list.length + ' pengguna</p>' + (list.length ? '<div class="list">' + list.map(function (u) {
      return '<div class="item click" data-act="userOpen" data-id="' + esc(u.userId) + '"><div class="avatar">' + esc(initials(u.fullName)) + '</div><div class="grow"><div class="title ellipsis">' + esc(u.fullName) +
        '</div><div class="meta ellipsis">' + esc(u.phone + ' · ' + u.email) + '</div><div class="row mt" style="gap:.3rem;margin-top:.3rem">' + roleChip(u.role) + accountChip(u.status) +
        (u.manageSchoolProfile ? '<span class="chip mint">Profil sekolah</span>' : '') + '</div></div></div>';
    }).join('') + '</div>' : emptyHtml('Tiada pengguna sepadan.', 'users'));
  }).catch(function (e) { const el = document.getElementById('user-list'); if (el) el.innerHTML = errorHtml(e.error); });
}
FORMS.userFilter = function (v) { UF.q = v.q; UF.status = v.status; UF.role = v.role; loadUsers(); };
CHANGE.noop = function () {};

let CUR_USER = null;
ACT.userOpen = function (d) {
  openModal({ title: 'Butiran pengguna', body: loadingHtml(), wide: true });
  call('users.get', { userId: d.id }).then(showUser).catch(function (e) { setModalBody(errorHtml(e.error)); });
};
function showUser(u) {
  CUR_USER = u;
  cacheBookings(u.bookings);
  const self = u.userId === S.user.userId;
  const canResend = !u.emailVerified && (u.status === 'PENDING_VERIFICATION' || u.status === 'ACTIVE');
  openModal({
    title: u.fullName, wide: true,
    body: '<div class="row mb" style="gap:.35rem">' + roleChip(u.role) + accountChip(u.status) + (u.emailVerified ? '<span class="chip ok">Emel disahkan</span>' : '<span class="chip warn">Emel belum disahkan</span>') +
      (u.manageSchoolProfile ? '<span class="chip mint">MANAGE_SCHOOL_PROFILE</span>' : '') + (self ? '<span class="chip sel">Akaun anda</span>' : '') + '</div>' +
      '<dl class="dl mb"><dt>Telefon</dt><dd>' + esc(u.phone) + '</dd><dt>Emel</dt><dd>' + esc(u.email) + '</dd><dt>Didaftar</dt><dd>' + esc(dtShow(u.createdAt)) +
      (u.createdBy ? ' (dicipta oleh ' + esc(u.createdBy) + ')' : '') + '</dd><dt>Login terakhir</dt><dd>' + esc(dtShow(u.lastLogin)) + '</dd></dl>' +
      '<div class="btn-row mb"><button class="btn sm ghost" data-act="userEditForm">' + ICON.edit + 'Edit maklumat</button>' +
      (canResend ? '<button class="btn sm ghost" data-act="userResend">' + ICON.mail + (u.hasPassword ? 'Hantar semula pengesahan' : 'Hantar semula jemputan') + '</button>' : '') + '</div>' +
      '<div class="grid-2" style="gap:.75rem"><label class="field"><span>Status akaun</span><select class="input" id="u-status">' +
      ['ACTIVE', 'INACTIVE', 'SUSPENDED'].map(function (s) { return '<option value="' + s + '"' + (u.status === s ? ' selected' : '') + '>' + esc(ACC_LABEL[s]) + '</option>'; }).join('') +
      (u.status === 'PENDING_VERIFICATION' ? '<option value="PENDING_VERIFICATION" selected disabled>Belum disahkan</option>' : '') + '</select></label>' +
      '<label class="field"><span>Role</span><select class="input" id="u-role"><option' + (u.role === 'USER' ? ' selected' : '') + '>USER</option><option' + (u.role === 'ADMIN' ? ' selected' : '') + '>ADMIN</option></select></label></div>' +
      '<div class="btn-row mb"><button class="btn sm" data-act="userApplyStatus">Kemas kini status</button><button class="btn sm" data-act="userApplyRole">Kemas kini role</button>' +
      (u.role === 'ADMIN' ? '<button class="btn sm ghost" data-act="userTogglePerm">' + (u.manageSchoolProfile ? 'Tarik balik' : 'Beri') + ' kebenaran profil sekolah</button>' : '') + '</div>' +
      '<h3>Sejarah tempahan (' + u.bookings.length + ')</h3>' +
      (u.bookings.length ? '<div class="list">' + u.bookings.map(bookingRow).join('') + '</div>' : emptyHtml('Tiada tempahan.', 'list'))
  });
}
function reopenUser(p) { return p.then(function (u) { showUser(u); toast('Dikemas kini.'); loadUsers(); }).catch(toastErr); }
ACT.userApplyStatus = function (d, btn) {
  const status = $('#u-status').value;
  if (status === CUR_USER.status) return toast('Status tidak berubah.', 'err');
  confirmDialog('Tukar status', 'Tukar status ' + CUR_USER.fullName + ' kepada "' + ACC_LABEL[status] + '"?', { danger: status !== 'ACTIVE' }).then(function (ok) {
    if (ok) reopenUser(call('users.setStatus', { userId: CUR_USER.userId, status: status })); else showUser(CUR_USER);
  });
};
ACT.userApplyRole = function () {
  const role = $('#u-role').value;
  if (role === CUR_USER.role) return toast('Role tidak berubah.', 'err');
  confirmDialog('Tukar role', 'Tukar role ' + CUR_USER.fullName + ' kepada ' + role + '?').then(function (ok) {
    if (ok) reopenUser(call('users.setRole', { userId: CUR_USER.userId, role: role })); else showUser(CUR_USER);
  });
};
ACT.userTogglePerm = function () {
  const allow = !CUR_USER.manageSchoolProfile;
  confirmDialog('Kebenaran profil sekolah', (allow ? 'Beri' : 'Tarik balik') + ' kebenaran MANAGE_SCHOOL_PROFILE untuk ' + CUR_USER.fullName + '?').then(function (ok) {
    if (ok) reopenUser(call('users.setProfilePermission', { userId: CUR_USER.userId, allow: allow })); else showUser(CUR_USER);
  });
};
ACT.userResend = function (d, btn) { busy(btn, call('users.resendInvite', { userId: CUR_USER.userId })).then(function (r) { toast(r.message + (r.emailStatus !== 'SENT' ? ' (status emel: ' + r.emailStatus + ')' : '')); }).catch(toastErr); };
ACT.userEditForm = function () {
  const u = CUR_USER;
  openModal({
    title: 'Edit ' + u.fullName,
    body: '<form data-form="userUpdate" id="uu-form" novalidate>' + field('fullName', 'Nama penuh', { required: true, max: 100, value: u.fullName }) +
      field('phone', 'Nombor telefon (ID login)', { required: true, max: 20, inputmode: 'tel', value: u.phone, hint: 'Pengguna akan dimaklumkan jika ID login berubah.' }) +
      field('email', 'Alamat emel', { required: true, type: 'email', max: 254, value: u.email, hint: 'Jika emel ditukar, pengguna perlu mengesahkan emel baharu.' }) + '</form>',
    footer: '<button class="btn ghost" data-act="userBack">Kembali</button><button class="btn" data-act="userUpdateBtn">Simpan</button>'
  });
};
ACT.userBack = function () { showUser(CUR_USER); };
ACT.userUpdateBtn = function (d, btn) {
  const v = formData(document.getElementById('uu-form'));
  v.userId = CUR_USER.userId;
  busy(btn, reopenUser(call('users.update', v)));
};
FORMS.userUpdate = function () { ACT.userUpdateBtn({}, null); };
ACT.userCreate = function () {
  const domains = S.config.allowedDomains || [];
  openModal({
    title: 'Cipta akaun pengguna',
    body: noticeHtml('info', 'Akaun dicipta sebagai USER berstatus "Belum disahkan". Pautan jemputan (sah 72 jam) dihantar ke emel untuk pengguna menetapkan kata laluan.') +
      (domains.length ? '<p class="small muted">Domain dibenarkan: ' + esc(domains.join(', ')) + '</p>' : '') +
      '<form data-form="userCreate" id="uc-form" novalidate>' + field('fullName', 'Nama penuh', { required: true, max: 100 }) +
      field('phone', 'Nombor telefon (ID login)', { required: true, max: 20, inputmode: 'tel' }) + field('email', 'Alamat emel', { required: true, type: 'email', max: 254 }) + '</form>',
    footer: '<button class="btn ghost" data-act="closeModal">Batal</button><button class="btn" data-act="userCreateBtn">Cipta & hantar jemputan</button>'
  });
};
ACT.userCreateBtn = function (d, btn) {
  busy(btn, call('users.create', formData(document.getElementById('uc-form')))).then(function (u) {
    showUser(u);
    toast(u.emailStatus === 'SENT' ? 'Akaun dicipta dan jemputan dihantar.' : 'Akaun dicipta tetapi emel jemputan gagal (' + u.emailStatus + '). Cuba hantar semula.', u.emailStatus === 'SENT' ? 'ok' : 'err');
    loadUsers();
  }).catch(toastErr);
};
FORMS.userCreate = function () { ACT.userCreateBtn({}, null); };

// ------------------------------------------------------------------ Lain-lain
VIEWS.more = function () {
  setMain('<div class="page-head"><h1>Lain-lain</h1></div><div class="menu-grid">' + ADMIN_MORE.map(function (m) {
    return '<button class="menu-tile" data-act="go" data-view="' + m.view + '"><span class="mi">' + ICON[m.icon] + '</span><span class="mt-t">' + esc(m.label) + '</span></button>';
  }).join('') + '<button class="menu-tile" data-act="logout"><span class="mi">' + ICON.logout + '</span><span class="mt-t">Logout</span></button></div>');
};

// ------------------------------------------------------------------ Sekatan
let BLOCK_SPEC = null;
VIEWS.blocks = function () {
  Promise.all([call('rooms.listAll'), call('blocks.list', {})]).then(function (res) {
    const rooms = res[0], blocks = res[1];
    AB.rooms = rooms;
    const t = today();
    setMain('<div class="page-head"><div><h1>Sekatan slot & bilik</h1><p class="muted">Sekatan menghalang tempahan baharu. Tempahan sedia ada tidak dibatalkan secara automatik.</p></div></div>' +
      '<div class="card"><h2>Sekatan baharu</h2><form data-form="blockPreview" id="block-form" novalidate><div class="grid-2">' +
      '<label class="field"><span>Bilik <span class="req">*</span></span><select class="input" name="roomId" required>' + rooms.map(function (r) {
        return '<option value="' + esc(r.roomId) + '">' + esc(r.name) + (r.status !== 'ACTIVE' ? ' (tidak aktif)' : '') + '</option>';
      }).join('') + '</select></label><div></div>' +
      field('startDate', 'Tarikh mula', { type: 'date', required: true, value: t, min: t }) + field('endDate', 'Tarikh akhir', { type: 'date', required: true, value: t, min: t }) + '</div>' +
      '<label class="check"><input type="checkbox" name="wholeDay" data-change="blockWhole"> Seluruh hari (bilik disekat sepanjang hari bagi semua tarikh dalam julat)</label>' +
      '<div class="grid-2" id="block-times"><label class="field"><span>Masa mula</span><select class="input" name="start">' + timeOptions('08:00', 0, 23 * 60) + '</select></label>' +
      '<label class="field"><span>Masa tamat</span><select class="input" name="end">' + timeOptions('10:00', 30, 23 * 60 + 30) + '</select></label></div>' +
      '<p class="small muted">Julat masa digunakan pada setiap tarikh dalam julat tarikh. Untuk satu slot, pilih tarikh mula = akhir dan masa 30 minit.</p>' +
      field('reason', 'Sebab sekatan', { required: true, max: 300, textarea: true, hint: 'Wajib. Sebab ini juga digunakan sebagai sebab pembatalan jika ada tempahan bertindih yang dibatalkan.' }) +
      '<div class="btn-row end"><button class="btn" type="submit">Semak & simpan</button></div></form></div>' +
      '<div class="card"><h2>Sekatan aktif</h2>' + (blocks.length ? '<div class="list">' + blocks.map(function (b) {
        return '<div class="item"><div class="grow"><div class="title">' + esc(b.roomName) + '</div><div class="meta">' +
          esc(dmy(b.startDate) + (b.endDate !== b.startDate ? ' – ' + dmy(b.endDate) : '') + (b.wholeDay ? ' · seluruh hari' : ' · ' + b.startTime + '–' + b.endTime)) +
          '</div><div class="small">' + esc(b.reason) + '</div><div class="xs muted">Oleh ' + esc(b.createdBy) + ' · ' + esc(dtShow(b.createdAt)) + '</div></div>' +
          '<button class="btn sm ghost" data-act="blockRemove" data-id="' + esc(b.groupId) + '">Buang</button></div>';
      }).join('') + '</div>' : emptyHtml('Tiada sekatan aktif.', 'block')) + '</div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
CHANGE.blockWhole = function (el) { $('#block-times').hidden = el.checked; };
FORMS.blockPreview = function (v, f, btn) {
  if (!String(v.reason || '').trim()) return toast('Sebab sekatan wajib diisi.', 'err');
  BLOCK_SPEC = { roomId: v.roomId, startDate: v.startDate, endDate: v.endDate || v.startDate, wholeDay: !!v.wholeDay, start: v.start, end: v.end, reason: v.reason };
  busy(btn, call('blocks.preview', BLOCK_SPEC)).then(function (p) {
    if (!p.conflicts.length) {
      return confirmDialog('Simpan sekatan', 'Tiada tempahan bertindih. Simpan sekatan untuk ' + p.roomName + ' (' + p.days + ' hari)?', { okLabel: 'Simpan sekatan' }).then(function (ok) {
        if (ok) saveBlock({ cancelBookingIds: [] });
      });
    }
    showBlockConflicts(p.conflicts);
  }).catch(toastErr);
};
function showBlockConflicts(conflicts) {
  cacheBookings(conflicts);
  openModal({
    title: 'Tempahan bertindih (' + conflicts.length + ')', wide: true,
    body: noticeHtml('warn', 'Sekatan tidak boleh disimpan selagi ada tempahan CONFIRMED yang bertindih. Pilih tempahan untuk dibatalkan. Pemohon akan dimaklumkan dengan sebab: "' + BLOCK_SPEC.reason + '".') +
      '<label class="check"><input type="checkbox" data-change="blockAll"> <b>Pilih semua</b></label>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>Pemohon</th><th>Program</th><th>Bilik</th><th>Tarikh</th><th>Masa</th></tr></thead><tbody>' +
      conflicts.map(function (b) {
        return '<tr><td><input type="checkbox" class="blk-cb" value="' + esc(b.bookingId) + '" aria-label="Pilih ' + esc(b.programName) + '"></td><td>' + esc(b.applicantName) + '</td><td>' + esc(b.programName) +
          '</td><td>' + esc(b.roomName) + '</td><td class="nowrap">' + esc(dmy(b.date)) + '</td><td class="nowrap">' + esc(b.start + '–' + b.end) + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="small muted mt">Tempahan yang tidak dipilih perlu diselesaikan (contoh: diedit ke masa/bilik lain di modul Tempahan) sebelum sekatan boleh disimpan.</p>',
    footer: '<button class="btn ghost" data-act="closeModal">Tutup</button><button class="btn danger" data-act="blockCancelSel">Batal yang dipilih</button>' +
      '<button class="btn danger" data-act="blockCancelAll">Batal semua & simpan sekatan</button>'
  });
}
CHANGE.blockAll = function (el) { $all('.blk-cb').forEach(function (c) { c.checked = el.checked; }); };
ACT.blockCancelAll = function (d, btn) {
  confirmDialog('Batal semua tempahan bertindih', 'Semua tempahan bertindih akan dibatalkan dan pemohon dimaklumkan. Teruskan?', { danger: true, okLabel: 'Ya, batal semua' }).then(function (ok) {
    if (ok) saveBlock({ cancelAll: true });
  });
};
ACT.blockCancelSel = function () {
  const ids = $all('.blk-cb').filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
  if (!ids.length) return toast('Pilih sekurang-kurangnya satu tempahan.', 'err');
  confirmDialog('Batal tempahan dipilih', ids.length + ' tempahan akan dibatalkan dan pemohon dimaklumkan. Teruskan?', { danger: true, okLabel: 'Ya, batalkan' }).then(function (ok) {
    if (ok) saveBlock({ cancelBookingIds: ids });
  });
};
function saveBlock(extra) {
  const payload = Object.assign({}, BLOCK_SPEC, extra);
  openModal({ title: 'Menyimpan…', body: loadingHtml('Memproses sekatan…') });
  call('blocks.save', payload).then(function (r) {
    if (r.saved) {
      closeModal();
      toast('Sekatan disimpan.' + (r.cancelled.length ? ' ' + r.cancelled.length + ' tempahan dibatalkan.' : ''));
      VIEWS.blocks();
    } else {
      closeModal();
      if (r.cancelled.length) toast(r.cancelled.length + ' tempahan dibatalkan. Sekatan belum disimpan kerana masih ada konflik.');
      showBlockConflicts(r.remaining);
    }
  }).catch(function (e) { closeModal(); toastErr(e); });
}
ACT.blockRemove = function (d) {
  confirmDialog('Buang sekatan', 'Buang sekatan ini? Slot akan dibuka semula untuk tempahan.', { okLabel: 'Buang' }).then(function (ok) {
    if (ok) call('blocks.remove', { groupId: d.id }).then(function () { toast('Sekatan dibuang.'); VIEWS.blocks(); }).catch(toastErr);
  });
};

// ------------------------------------------------------------------ Laporan
const RP = { period: 'daily', date: '', from: '', to: '', roomId: '', status: '' };
VIEWS.reports = function () {
  if (!RP.date) RP.date = today();
  const roomsP = AB.rooms ? Promise.resolve(AB.rooms) : call('rooms.listAll').then(function (r) { AB.rooms = r; return r; });
  roomsP.then(function (rooms) {
    setMain('<div class="page-head"><div><h1>Laporan</h1><p class="muted">Laporan ringkas tempahan dengan eksport PDF dan Excel.</p></div></div>' +
      '<div class="card"><form data-form="reportRun" id="rp-form"><div class="grid-2">' +
      '<label class="field"><span>Jenis laporan</span><select class="input" name="period" data-change="rpPeriod">' +
      [['daily', 'Harian'], ['weekly', 'Mingguan (Isnin–Ahad)'], ['monthly', 'Bulanan'], ['custom', 'Julat tarikh']].map(function (p) {
        return '<option value="' + p[0] + '"' + (RP.period === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div id="rp-date"' + (RP.period === 'custom' ? ' hidden' : '') + '>' + field('date', 'Tarikh rujukan', { type: 'date', value: RP.date }) + '</div>' +
      '<div id="rp-from"' + (RP.period === 'custom' ? '' : ' hidden') + '>' + field('from', 'Dari', { type: 'date', value: RP.from }) + '</div>' +
      '<div id="rp-to"' + (RP.period === 'custom' ? '' : ' hidden') + '>' + field('to', 'Hingga', { type: 'date', value: RP.to }) + '</div>' +
      '<label class="field"><span>Bilik</span><select class="input" name="roomId"><option value="">Semua bilik</option>' + rooms.map(function (r) {
        return '<option value="' + esc(r.roomId) + '"' + (RP.roomId === r.roomId ? ' selected' : '') + '>' + esc(r.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>Status</span><select class="input" name="status"><option value="">Semua</option><option value="CONFIRMED"' + (RP.status === 'CONFIRMED' ? ' selected' : '') +
      '>Disahkan</option><option value="CANCELLED"' + (RP.status === 'CANCELLED' ? ' selected' : '') + '>Dibatalkan</option></select></label></div>' +
      '<div class="btn-row end"><button class="btn" type="submit">' + ICON.chart + 'Jana laporan</button></div></form></div><div id="rp-out"></div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
CHANGE.rpPeriod = function (el) {
  const custom = el.value === 'custom';
  $('#rp-date').hidden = custom; $('#rp-from').hidden = !custom; $('#rp-to').hidden = !custom;
};
function rpPayload() { const v = formData(document.getElementById('rp-form')); Object.assign(RP, v); return v; }
FORMS.reportRun = function (v, f, btn) {
  const out = document.getElementById('rp-out');
  out.innerHTML = loadingHtml('Menjana laporan…');
  busy(btn, call('reports.get', rpPayload())).then(function (r) {
    out.innerHTML = '<div class="card"><div class="card-title"><div><h2>' + esc(r.title) + '</h2><div class="small muted">' + esc(r.filters || 'Semua bilik dan status') +
      ' · Jumlah ' + r.summary.total + ' (disahkan ' + r.summary.confirmed + ', dibatalkan ' + r.summary.cancelled + ')</div></div>' +
      '<div class="btn-row"><button class="btn sm ghost" data-act="rpExport" data-type="pdf">' + ICON.download + 'PDF</button><button class="btn sm ghost" data-act="rpExport" data-type="xlsx">' + ICON.download + 'Excel</button></div></div>' +
      (r.rows.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Tarikh</th><th>Bilik</th><th>Program/Aktiviti</th><th>Pemohon</th><th>Masa</th><th>Status</th></tr></thead><tbody>' +
        r.rows.map(function (x) {
          return '<tr><td class="nowrap">' + esc(dmy(x.date)) + '</td><td>' + esc(x.roomName) + '</td><td>' + esc(x.programName) + '</td><td>' + esc(x.applicantName) +
            '</td><td class="nowrap">' + esc(x.start + '–' + x.end) + '</td><td>' + bookingChip(x.status) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : emptyHtml('Tiada rekod untuk tempoh ini.', 'chart')) + '</div>';
  }).catch(function (e) { out.innerHTML = errorHtml(e.error); });
};
ACT.rpExport = function (d, btn) {
  busy(btn, call(d.type === 'pdf' ? 'reports.pdf' : 'reports.xlsx', rpPayload())).then(function (f) {
    downloadBase64(f.fileName, f.mimeType, f.base64);
    toast('Fail ' + f.fileName + ' dimuat turun.');
  }).catch(toastErr);
};

// ------------------------------------------------------------------ Audit Log
const AUD = { q: '', actionType: '', page: 1 };
VIEWS.audit = function () {
  call('audit.list', AUD).then(function (r) {
    setMain('<div class="page-head"><div><h1>Audit Log</h1><p class="muted">Rekod aktiviti penting. Log tidak boleh dipadam melalui dashboard.</p></div></div>' +
      '<form class="filters" data-form="auditFilter"><label class="field" style="grid-column:1/-1"><span>Carian</span><div class="row" style="flex-wrap:nowrap"><input class="input" name="q" value="' + esc(AUD.q) + '" placeholder="Nama, ID atau keterangan">' +
      '<button class="btn" type="submit" aria-label="Cari">' + ICON.search + '</button></div></label><label class="field"><span>Jenis tindakan</span><select class="input" name="actionType"><option value="">Semua</option>' +
      r.actionTypes.map(function (t) { return '<option' + (AUD.actionType === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></label></form>' +
      '<p class="small muted">' + r.total + ' rekod</p>' +
      (r.items.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Masa</th><th>Pelaku</th><th>Tindakan</th><th>Rekod</th><th>Keterangan</th></tr></thead><tbody>' +
        r.items.map(function (a) {
          return '<tr><td class="nowrap">' + esc(dtShow(a.at)) + '</td><td>' + esc(a.actorName) + '</td><td><span class="chip">' + esc(a.actionType) + '</span></td><td class="xs">' +
            esc(a.entityType + (a.entityId ? ' · ' + a.entityId : '')) + '</td><td class="small">' + esc(a.description) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : emptyHtml('Tiada rekod.', 'shield')) +
      '<div class="pager"><button class="btn sm ghost" data-act="auditPage" data-dir="-1"' + (r.page <= 1 ? ' disabled' : '') + '>' + ICON.left + 'Sebelum</button><span class="small">Halaman ' + r.page + ' / ' + r.pages +
      '</span><button class="btn sm ghost" data-act="auditPage" data-dir="1"' + (r.page >= r.pages ? ' disabled' : '') + '>Seterusnya' + ICON.right + '</button></div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
FORMS.auditFilter = function (v) { AUD.q = v.q; AUD.actionType = v.actionType; AUD.page = 1; VIEWS.audit(); };
ACT.auditPage = function (d) { AUD.page = Math.max(1, AUD.page + Number(d.dir)); VIEWS.audit(); };

// ------------------------------------------------------------------ Backup & Restore
let BACKUPS = [];
VIEWS.backup = function () {
  call('backup.list').then(function (r) {
    BACKUPS = r.items;
    const typeLbl = { AUTO: 'Automatik', MANUAL: 'Manual', PRERESTORE: 'Pra-restore', LAIN: 'Lain' };
    setMain('<div class="page-head"><div><h1>Backup & Restore</h1><p class="muted">Backup automatik setiap hari pada 12:00 tengah malam. 30 backup automatik terkini disimpan.</p></div>' +
      '<button class="btn" data-act="backupNow">' + ICON.db + 'Backup sekarang</button></div>' +
      (r.restoreInProgress ? noticeHtml('warn', 'Restore sedang berjalan. Tulisan lain disekat sementara.') : '') +
      '<div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><div class="lbl">Backup terakhir</div><div style="font-weight:750">' + esc(r.lastBackupAt ? dtShow(r.lastBackupAt) : 'Belum ada') + '</div></div>' +
      '<div class="stat"><div class="lbl">Status</div><div>' + (r.lastBackupStatus === 'SUCCESS' ? '<span class="chip ok">Berjaya</span>' : r.lastBackupStatus === 'FAILED' ? '<span class="chip bad">Gagal</span>' : '<span class="chip">-</span>') + '</div></div></div>' +
      '<div class="card"><h2>Senarai backup (' + r.items.length + ')</h2>' + (r.items.length ? '<div class="list">' + r.items.map(function (b) {
        return '<div class="item"><div class="grow"><div class="title">' + esc(dtShow(b.createdAt)) + '</div><div class="meta ellipsis">' + esc(b.name) + '</div></div><span class="chip">' + esc(typeLbl[b.type] || b.type) +
          '</span><button class="btn sm ghost" data-act="restorePick" data-id="' + esc(b.fileId) + '">Restore</button></div>';
      }).join('') + '</div>' : emptyHtml('Belum ada backup.', 'db')) + '</div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
ACT.backupNow = function (d, btn) { busy(btn, call('backup.runNow')).then(function () { toast('Backup berjaya.'); VIEWS.backup(); }).catch(toastErr); };
ACT.restorePick = function (d) {
  const b = BACKUPS.filter(function (x) { return x.fileId === d.id; })[0];
  openModal({
    title: 'Restore data',
    body: noticeHtml('bad', 'AMARAN: Data semasa (profil sekolah, pengguna, bilik, tempahan, sekatan dan notifikasi) akan DIGANTIKAN dengan data daripada backup ini. Audit Log dan tetapan sistem dikekalkan.') +
      '<dl class="dl mb"><dt>Backup</dt><dd>' + esc(b.name) + '</dd><dt>Tarikh</dt><dd>' + esc(dtShow(b.createdAt)) + '</dd></dl>' +
      '<p class="small">Sistem akan membuat backup keadaan semasa sebelum restore. Semua pengguna dihalang daripada membuat perubahan sepanjang proses.</p>' +
      '<form data-form="restoreGo" id="restore-form" novalidate>' + pwField('password', 'Sahkan dengan kata laluan anda') + '</form>',
    footer: '<button class="btn ghost" data-act="closeModal">Batal</button><button class="btn danger" data-act="restoreGoBtn" data-id="' + esc(b.fileId) + '">Restore sekarang</button>'
  });
};
ACT.restoreGoBtn = function (d, btn) {
  const pw = formData(document.getElementById('restore-form')).password;
  if (!pw) return toast('Masukkan kata laluan untuk mengesahkan.', 'err');
  setModalBody(loadingHtml('Restore sedang berjalan. Jangan tutup halaman ini…'));
  const foot = document.getElementById('modal-foot'); if (foot) foot.innerHTML = '';
  const step = function (p) {
    return p.then(function (r) {
      if (r.status === 'CONTINUE') {
        setModalBody(loadingHtml('Restore ' + r.done + '/' + r.total + ' helaian… Jangan tutup halaman ini.'));
        return step(call('backup.restoreContinue'));
      }
      return r;
    });
  };
  step(call('backup.restoreStart', { fileId: d.id, password: pw })).then(function (r) {
    setModalBody(noticeHtml('ok', r.message || 'Restore berjaya.'));
    if (foot) foot.innerHTML = '<button class="btn" data-act="restoreDone">Selesai</button>';
  }).catch(function (e) {
    setModalBody(noticeHtml('bad', e.error));
    if (foot) foot.innerHTML = '<button class="btn" data-act="closeModal">Tutup</button>';
  });
};
ACT.restoreDone = function () {
  closeModal();
  App.refreshConfig().then(function () { return call('me.get'); }).then(function (u) { S.user = u; App.enter('backup'); }).catch(function () {});
};
FORMS.restoreGo = function () { const b = $('[data-act="restoreGoBtn"]'); if (b) b.click(); };

// ------------------------------------------------------------------ Tetapan
let SET = null, LOGO_UP = null;
VIEWS.settings = function () {
  call('settings.get').then(function (s) {
    SET = s; LOGO_UP = null;
    const can = s.canManageProfile;
    const sc = s.school;
    const ro = can ? {} : { readonly: true };
    setMain('<div class="page-head"><div><h1>Tetapan</h1><p class="muted">Nama sistem kekal SMART ROOM BOOKING.</p></div><button class="btn ghost" data-act="healthCheck">' + ICON.shield + 'Health check</button></div>' +
      '<div class="card"><div class="card-title"><h2>Profil sekolah</h2>' + (can ? '' : '<span class="chip">Lihat sahaja</span>') + '</div>' +
      (can ? '' : noticeHtml('info', 'Anda memerlukan kebenaran MANAGE_SCHOOL_PROFILE untuk mengubah profil sekolah.')) +
      '<form data-form="schoolSave" novalidate><div class="row mb">' + (s.logo ? '<img class="logo-preview" id="logo-now" src="' + esc(s.logo) + '" alt="Logo">' : '<span class="muted small" id="logo-now">Tiada logo</span>') +
      (can ? '<input class="input" style="max-width:320px" type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-change="logoPick">' + (s.logo ? '<label class="check"><input type="checkbox" name="removeLogo"> Buang logo</label>' : '') : '') + '</div>' +
      '<div class="grid-2">' + field('schoolName', 'Nama sekolah', Object.assign({ required: true, max: 150, value: sc.name }, ro)) + field('schoolMotto', 'Motto/slogan', Object.assign({ max: 200, value: sc.motto }, ro)) + '</div>' +
      field('schoolAddress', 'Alamat', Object.assign({ max: 300, value: sc.address }, ro)) +
      '<div class="grid-2">' + field('district', 'Daerah', Object.assign({ max: 100, value: sc.district }, ro)) +
      (can ? '<label class="field"><span>Negeri</span><select class="input" name="state"><option value="">— Pilih —</option>' + STATES.map(function (x) { return '<option' + (sc.state === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>'
        : field('state', 'Negeri', { readonly: true, value: sc.state })) +
      field('schoolPhone', 'No. telefon sekolah', Object.assign({ max: 30, value: sc.phone }, ro)) + field('schoolEmail', 'Emel sekolah', Object.assign({ type: 'email', max: 254, value: sc.email }, ro)) + '</div>' +
      (can ? '<div class="btn-row end"><button class="btn" type="submit">Simpan profil</button></div>' : '') + '</form></div>' +
      '<div class="card"><h2>Waktu operasi</h2><form data-form="hoursSave" class="grid-2" novalidate>' +
      '<label class="field"><span>Waktu mula</span><select class="input" name="opStart">' + timeOptions(s.opStart, 0, 23 * 60) + '</select></label>' +
      '<label class="field"><span>Waktu tamat</span><select class="input" name="opEnd">' + timeOptions(s.opEnd, 30, 23 * 60 + 30) + '</select></label>' +
      '<p class="small muted" style="grid-column:1/-1">Tempoh slot tetap 30 minit. Operasi setiap hari. Tempahan sedia ada di luar waktu baharu tidak dibatalkan.</p>' +
      '<div class="btn-row end" style="grid-column:1/-1"><button class="btn" type="submit">Simpan waktu</button></div></form></div>' +
      '<div class="card"><h2>Pendaftaran & keselamatan</h2>' +
      '<form data-form="domainsSave" novalidate>' + field('allowedDomains', 'Domain emel yang dibenarkan', Object.assign({ value: s.allowedDomains, placeholder: 'kosong = semua domain', hint: 'Contoh: moe-dl.edu.my. Pisahkan dengan koma. Berlaku untuk pendaftaran awam dan akaun dicipta ADMIN.' }, ro)) +
      (can ? '<div class="btn-row end"><button class="btn" type="submit">Simpan domain</button></div>' : '') + '</form>' +
      '<form data-form="resetMinSave" class="mt" novalidate>' + field('minutes', 'Tempoh luput pautan reset kata laluan (minit)', Object.assign({ type: 'number', value: s.resetMinutes, min: 10, inputmode: 'numeric', hint: 'Antara 10 hingga 1440 minit. Lalai 30 minit.' }, ro)) +
      (can ? '<div class="btn-row end"><button class="btn" type="submit">Simpan</button></div>' : '') + '</form></div>' +
      '<div class="card"><h2>Aplikasi (PWA)</h2>' +
      '<form data-form="pwaSave" novalidate>' + field('pwaUrl', 'URL PWA sekolah', Object.assign({ type: 'url', value: s.pwaUrl, max: 300, placeholder: 'kosong = guna URL Web App', hint: 'Contoh: https://sekolah.github.io/smartroombooking/. Pautan dalam emel (pengesahan, jemputan, reset) akan dibuka dalam PWA.' }, ro)) +
      (can ? '<div class="btn-row end"><button class="btn" type="submit">Simpan URL PWA</button></div>' : '') + '</form>' +
      (s.webAppUrl ? '<p class="small muted mt">URL Web App (/exec) untuk config.js PWA:</p><p class="small" style="word-break:break-all"><code>' + esc(s.webAppUrl) + '</code></p>' : '') + '</div>' +
      '<div class="card"><h2>Maklumat sistem</h2><dl class="dl"><dt>Sistem</dt><dd>SMART ROOM BOOKING</dd><dt>Versi</dt><dd>' + esc(s.systemVersion) + '</dd><dt>Backup terakhir</dt><dd>' +
      esc(s.lastBackupAt ? dtShow(s.lastBackupAt) + ' (' + s.lastBackupStatus + ')' : '-') + '</dd></dl><div id="health-out" class="mt"></div></div>');
  }).catch(function (e) { setMain(errorHtml(e.error, 'retryView')); });
};
CHANGE.logoPick = function (el) {
  readImageFile(el, 500 * 1024).then(function (img) {
    LOGO_UP = img;
    const now = document.getElementById('logo-now');
    if (img && now) now.outerHTML = '<img class="logo-preview" id="logo-now" src="' + esc(img.dataUrl) + '" alt="Logo baharu">';
  }).catch(function (e) { el.value = ''; toastErr(e); });
};
FORMS.schoolSave = function (v, f, btn) {
  const payload = { school: v, removeLogo: !!v.removeLogo, logo: LOGO_UP ? { name: LOGO_UP.name, mimeType: LOGO_UP.mimeType, base64: LOGO_UP.base64 } : null };
  busy(btn, call('settings.updateSchool', payload)).then(function () {
    toast('Profil sekolah disimpan.');
    return App.refreshConfig().then(function () { renderShell(); go('settings'); });
  }).catch(toastErr);
};
FORMS.hoursSave = function (v, f, btn) {
  if (tMin(v.opEnd) <= tMin(v.opStart)) return toast('Waktu tamat mesti selepas waktu mula.', 'err');
  busy(btn, call('settings.updateHours', v)).then(function (r) {
    toast('Waktu operasi disimpan: ' + r.opStart + '–' + r.opEnd + (r.bookingsOutside ? '. ' + r.bookingsOutside + ' tempahan akan datang berada di luar waktu baharu.' : '.'));
    App.refreshConfig();
  }).catch(toastErr);
};
FORMS.domainsSave = function (v, f, btn) {
  busy(btn, call('settings.updateDomains', v)).then(function (r) { toast('Domain disimpan: ' + (r.allowedDomains || 'semua domain dibenarkan')); App.refreshConfig(); }).catch(toastErr);
};
FORMS.resetMinSave = function (v, f, btn) { busy(btn, call('settings.updateResetMinutes', v)).then(function (r) { toast('Tempoh luput reset: ' + r.resetMinutes + ' minit.'); }).catch(toastErr); };
FORMS.pwaSave = function (v, f, btn) {
  busy(btn, call('settings.updatePwaUrl', v)).then(function (r) { toast(r.pwaUrl ? 'URL PWA disimpan.' : 'URL PWA dikosongkan. Pautan emel guna URL Web App.'); App.refreshConfig(); }).catch(toastErr);
};
ACT.healthCheck = function (d, btn) {
  busy(btn, call('health.check')).then(function (h) {
    const el = document.getElementById('health-out');
    if (!el) return;
    el.innerHTML = '<h3>Health check · ' + esc(dtShow(h.checkedAt)) + '</h3>' + noticeHtml(h.ok ? 'ok' : 'warn', h.ok ? 'Semua semakan kritikal lulus.' : 'Ada semakan yang gagal.') +
      '<ul class="health">' + h.checks.map(function (c) {
        return '<li><span class="chip ' + (c.ok ? 'ok' : c.critical ? 'bad' : 'warn') + '">' + (c.ok ? 'OK' : c.critical ? 'Gagal' : 'Amaran') + '</span><div><b>' + esc(c.name) + '</b><div class="small muted">' + esc(c.detail) + '</div></div></li>';
      }).join('') + '</ul>';
    el.scrollIntoView({ behavior: 'smooth' });
  }).catch(toastErr);
};

// ---- PWA
if ('serviceWorker' in navigator && IS_PWA) { window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW', e); }); }); }
App.start();
