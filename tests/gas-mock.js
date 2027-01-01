/**
 * Mock ringkas untuk perkhidmatan Google Apps Script supaya logik backend
 * boleh diuji dengan Node.js. Bukan pengganti ujian dalam Apps Script sebenar.
 */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const toSigned = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const toBuf = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => (b + 256) % 256)));

let idSeq = 0;
const newFileId = () => 'FILE' + (++idSeq).toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex');

// ------------------------------------------------------------ Sheets
class FakeRange {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  _check() {
    if (this.r + this.nr - 1 > this.sheet.maxRows || this.c + this.nc - 1 > this.sheet.maxCols) {
      throw new Error('Range out of bounds ' + this.sheet.name);
    }
  }
  getDisplayValues() {
    this._check();
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const v = (this.sheet.data[this.r - 1 + i] || [])[this.c - 1 + j];
        row.push(v === undefined || v === null ? '' : String(v));
      }
      out.push(row);
    }
    return out;
  }
  getValues() { return this.getDisplayValues(); }
  setValues(vals) {
    this._check();
    if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('setValues dimension mismatch');
    for (let i = 0; i < this.nr; i++) {
      const ri = this.r - 1 + i;
      this.sheet.data[ri] = this.sheet.data[ri] || [];
      for (let j = 0; j < this.nc; j++) {
        const v = vals[i][j];
        // Tanpa format teks, Sheets akan menukar "0123" kepada 123. Mock ini menyemak format ditetapkan.
        if (!this.sheet.textFormatted(ri + 1, this.c + j) && typeof v === 'string' && /^0\d+$/.test(v)) {
          this.sheet.data[ri][this.c - 1 + j] = String(Number(v));
        } else {
          this.sheet.data[ri][this.c - 1 + j] = v;
        }
      }
    }
    return this;
  }
  setNumberFormat(f) {
    if (f === '@') for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.fmt.add((this.r + i) + ':' + (this.c + j));
    return this;
  }
  clearContent() {
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.data[this.r - 1 + i];
      if (row) for (let j = 0; j < this.nc; j++) row[this.c - 1 + j] = '';
    }
    return this;
  }
  setFontWeight() { return this; } setFontSize() { return this; } setBackground() { return this; } setFontColor() { return this; }
}

class FakeSheet {
  constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; this.maxCols = 26; this.fmt = new Set(); }
  textFormatted(r, c) { return this.fmt.has(r + ':' + c); }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getLastRow() {
    for (let i = this.data.length - 1; i >= 0; i--) if (this.data[i] && this.data[i].some((v) => v !== '' && v !== undefined && v !== null)) return i + 1;
    return 0;
  }
  getLastColumn() { let m = 0; this.data.forEach((r) => { if (r) r.forEach((v, j) => { if (v !== '' && v != null) m = Math.max(m, j + 1); }); }); return m; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(after, n) { this.maxRows += n; }
  insertColumnsAfter(after, n) { this.maxCols += n; }
  getRange(r, c, nr, nc) { return new FakeRange(this, r, c, nr || 1, nc || 1); }
  getDataRange() { return new FakeRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  setFrozenRows() { return this; }
  autoResizeColumns() { return this; }
  copyTo(ss) {
    const s = ss.insertSheet('Copy of ' + this.name);
    s.data = this.data.map((r) => (r ? r.slice() : r));
    s.fmt = new Set(this.fmt);
    s.maxRows = this.maxRows; s.maxCols = this.maxCols;
    return s;
  }
}

class FakeSpreadsheet {
  constructor(name) { this.id = newFileId(); this.name = name; this.sheets = []; }
  getId() { return this.id; }
  getName() { return this.name; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(n) { const s = new FakeSheet(n); this.sheets.push(s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}

// ------------------------------------------------------------ Drive
class FakeFile {
  constructor(name, blob, parent, ss) {
    this.id = ss ? ss.id : newFileId(); this.name = name; this.blob = blob; this.parents = parent ? [parent] : [];
    this.trashed = false; this.created = new Date(Date.now() + idSeq); this.description = ''; this.ss = ss || null;
  }
  getId() { return this.id; }
  getName() { return this.name; }
  getBlob() { return this.blob; }
  isTrashed() { return this.trashed; }
  setTrashed(t) { this.trashed = t; return this; }
  getDateCreated() { return this.created; }
  setDescription(d) { this.description = d; return this; }
  moveTo(folder) { this.parents = [folder]; return this; }
  getParents() { const p = this.parents.slice(); let i = 0; return { hasNext: () => i < p.length, next: () => p[i++] }; }
}

class FakeFolder {
  constructor(name, drive) { this.id = newFileId(); this.name = name; this.drive = drive; }
  getId() { return this.id; }
  getName() { return this.name; }
  createFolder(n) { const f = new FakeFolder(n, this.drive); this.drive.folders.set(f.id, f); return f; }
  createFile(blob) { const f = new FakeFile(blob.getName(), blob, this); this.drive.files.set(f.id, f); return f; }
  getFiles() {
    const list = [...this.drive.files.values()].filter((f) => f.parents.includes(this));
    let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] };
  }
}

function makeBlob(bytes, mime, name) {
  return {
    getBytes: () => bytes.slice(), getContentType: () => mime, getName: () => name,
    getAs: (m) => makeBlob(toSigned(Buffer.from('PDF:' + toBuf(bytes).toString('utf8'))), m, name)
  };
}

// ------------------------------------------------------------ Build context
function createContext(opts) {
  opts = opts || {};
  const drive = { folders: new Map(), files: new Map() };
  const root = new FakeSpreadsheet('SMART ROOM BOOKING DB');
  const spreadsheets = new Map([[root.id, root]]);
  drive.files.set(root.id, new FakeFile(root.name, null, null, root));
  const props = new Map();
  const cache = new Map();
  const outbox = [];
  let triggers = [];
  let quota = opts.quota === undefined ? 100 : opts.quota;

  const fmtParts = (date, tz) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(date);
    const o = {}; parts.forEach((p) => { o[p.type] = p.value; });
    if (o.hour === '24') o.hour = '00';
    return o;
  };

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    formatDate(date, tz, pattern) {
      const o = fmtParts(date, tz);
      return pattern.replace('yyyy', o.year).replace('MM', o.month).replace('dd', o.day)
        .replace('HH', o.hour).replace('mm', o.minute).replace('ss', o.second);
    },
    computeDigest(alg, value) { return toSigned(crypto.createHash('sha256').update(toBuf(value)).digest()); },
    computeHmacSha256Signature(value, key) { return toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest()); },
    getUuid() { return crypto.randomUUID(); },
    base64Encode(v) { return toBuf(v).toString('base64'); },
    base64EncodeWebSafe(v) { return toBuf(v).toString('base64url'); },
    base64Decode(s) { return toSigned(Buffer.from(s, 'base64')); },
    newBlob(data, mime, name) { return makeBlob(typeof data === 'string' ? toSigned(Buffer.from(data, 'utf8')) : data, mime || 'text/plain', name || 'blob'); }
  };

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => root,
    openById: (id) => { const s = spreadsheets.get(id); if (!s) throw new Error('not found ' + id); return s; },
    create: (name) => {
      const s = new FakeSpreadsheet(name); s.insertSheet('Sheet1'); spreadsheets.set(s.id, s);
      const f = new FakeFile(name, null, null, s); drive.files.set(f.id, f); return s;
    },
    flush: () => {}
  };

  const DriveApp = {
    createFolder: (n) => { const f = new FakeFolder(n, drive); drive.folders.set(f.id, f); return f; },
    getFolderById: (id) => { const f = drive.folders.get(id); if (!f) throw new Error('no folder'); return f; },
    getFileById: (id) => { const f = drive.files.get(id); if (!f) throw new Error('no file'); return f; }
  };

  const ctx = {
    console: opts.quiet ? { log() {}, warn() {}, error() {} } : console,
    Utilities, SpreadsheetApp, DriveApp,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); },
        deleteProperty: (k) => { props.delete(k); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cache.has(k) ? cache.get(k) : null),
        put: (k, v) => { cache.set(k, String(v)); },
        remove: (k) => { cache.delete(k); }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (m) => { if (opts.mailFails) throw new Error('SMTP down'); quota--; outbox.push(m); }
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { triggers = triggers.filter((x) => x !== t); },
      newTrigger: (fn) => {
        const b = { timeBased: () => b, atHour: () => b, nearMinute: () => b, everyDays: () => b, inTimezone: () => b,
          create: () => { const t = { getHandlerFunction: () => fn }; triggers.push(t); return t; } };
        return b;
      },
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }),
      getOAuthToken: () => 'tok'
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => opts.activeUser || '' }),
      getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' })
    },
    HtmlService: {},
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (c) => { const o = { content: String(c), mime: 'text/plain', setMimeType: (m) => { o.mime = m; return o; }, getContent: () => o.content }; return o; }
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getBlob: () => makeBlob([1, 2, 3], 'application/xlsx', 'x') }) }
  };
  vm.createContext(ctx);

  const dir = path.join(__dirname, '..', 'apps-script');
  const order = ['Config.gs'].concat(fs.readdirSync(dir).filter((f) => f.endsWith('.gs') && f !== 'Config.gs').sort());
  const code = order.map((f) => '// ---- ' + f + '\n' + fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  vm.runInContext(code + '\n;globalThis.__api = api; globalThis.__eval = (s) => eval(s);', ctx, { filename: 'apps-script-bundle.js' });

  return {
    ctx, props, cache, outbox, drive, root, spreadsheets,
    api: (action, token, payload) => JSON.parse(JSON.stringify(ctx.__api(action, token, payload || {}))),
    run: (expr) => ctx.__eval(expr),
    triggers: () => triggers,
    setQuota: (q) => { quota = q; }
  };
}

module.exports = { createContext };
