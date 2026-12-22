{
const E = Engine;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 8);
const in1 = x => Number.isFinite(+x) && x !== null && x !== '' ? (+x).toFixed(1) : '–';
const in2 = x => Number.isFinite(+x) && x !== null && x !== '' ? (+x).toFixed(2) : '–';
const fmt = (x, d = 3) => {
  if (x === null || x === undefined || Number.isNaN(x)) return '–';
  if (typeof x === 'string') return x;
  if (!isFinite(x)) return '∞';
  const a = Math.abs(x);
  if (a === 0) return '0';
  if (a >= 1000) return x.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return Number(x.toPrecision(d)).toLocaleString('en-US', { maximumFractionDigits: 6 });
};
const pct = x => x === null || x === undefined || Number.isNaN(x) ? '–' : (x * 100).toFixed(1) + '%';

// ---------- State ----------
// Defaults used for new options and facilities (no project data).
const sample = () => ({
  v: 1, name: 'New project', mode: 'workbook',
  tests: [],
  opts: [
    { id: 'o1', label: 'Option 1', src: 'manual', Kb: 1, flowVerified: 'Yes', Hmax: 1, re: 3, soil: 'St F-C Sand', testType: 'Pit', facility: 'Shallow basin (Hmax < re)', area: 1000, depth: 5, mtestCat: '<5%', pretreat: 'Filter media (no compost)', surface: 'Roof', maint: 1, dia: 3, CFu: 1 },
  ],
  facs: [
    { id: 'f1', type: 'horizontal', name: 'Facility 1', src: 'manual', Kd: 1, Hmax: 1, A0: 1000, A1: 1000, uscs: 'SP-SM', soil: 'St F-C Sand' },
    { id: 'f2', type: 'drywell', name: 'Drywell 1', src: 'manual', Kd: 1, Hmax: 5, L: 5, re: 1.5, trans: 1.2, uscs: 'SP-SM', soil: 'St F-C Sand' },
  ],
  mound: { gw: 3, P: 40, imp: 0.1, vegInf: 0.5, vegOff: 0.1, cw: 400, cl: 1200, ind: 10, sfr: 80, rural: 10, dist: 201 },
  ui: { an: {}, fac: 'f1' },
});
// A new, empty project: no tests, one Kd option and one facility to start from.
const blank = () => { const d = sample(); return { ...d, facs: [d.facs[0]] }; };
// Dates are kept as MM/DD/YYYY text. Accepts 11/4/21, 11-04-2021 or 2021-11-04 and tidies on leaving the field.
function usDate(v) {
  v = String(v || '').trim(); let m;
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}/${m[1]}`;
  if ((m = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; if (+m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${y}`; }
  return v;
}
const KEY = 'infiltration-workbook-v1';
const SEED_DRYWELLS = [];
// Drywells hold the site information; several tests can point at the same drywell (t.dw).
function migrate(o) {
  o.drywells = o.drywells || [];
  if (!o.drywells.length) {
    (o.tests || []).forEach(t => { const st = t.site || {}; if (Object.keys(st).some(k => String(st[k] ?? '').trim() !== '') && !t.dw) { const d = { id: uid(), site: { ...st } }; o.drywells.push(d); t.dw = d.id; } });
    if (!o.drywells.length && SEED_DRYWELLS.length && !o.seeded) o.drywells = SEED_DRYWELLS.map(x => ({ id: uid(), site: { ...x } }));
    o.seeded = true;
  }
  (o.tests || []).forEach(t => { delete t.site; });
  o.ui = o.ui || { an: {} };
  return o;
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch (e) { S = blank(); }
migrate(S);
(S.tests || []).forEach(t => t.date = usDate(t.date));
(S.opts || []).forEach(o => o.facility = E.facName(o.facility));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

// ---------- Derived ----------
const testRes = new Map();
function resultFor(t, an) {
  const k = t.id + ':' + an.id + ':' + S.mode;
  return E.analyzeTest(t, an, S.mode);
}
function linkedTest(src) {
  if (!src || src === 'manual') return null;
  const [tid, aid] = src.split(':');
  const t = S.tests.find(x => x.id === tid), an = t && t.ans.find(a => a.id === aid);
  return t && an ? { t, an, r: resultFor(t, an) } : null;
}
function optResolved(o) {
  const L = linkedTest(o.src); const x = { ...o };
  if (L && L.r.Kb !== undefined) {
    x.Kb = L.r.Kb; x.testType = L.t.type === 'pit' ? 'Pit' : 'Borehole/Well'; x.soil = L.t.p.soil;
    if (L.r.lh) x.mtestCat = L.r.lh.d < 0.05 ? '<5%' : L.r.lh.d < 0.1 ? '5-10%' : '>10%';
  }
  return { o: x, L, c: E.correction(x, S.mode) };
}
function facResolved(f) {
  const x = { ...f }; let from = null;
  if (f.src && f.src !== 'manual') { const o = S.opts.find(o => o.id === f.src); if (o) { x.Kd = optResolved(o).c.Kd; from = o.label; } }
  return { f: x, from, r: f.type === 'horizontal' ? E.horizontal(x) : E.drywell(x) };
}

// ---------- Field helpers ----------
const inp = (path, val, opt = {}) => `<input id="${esc(path)}" data-b="${esc(path)}" ${opt.text ? 'type="text"' : 'type="text" inputmode="decimal" data-num autocomplete="off"'} value="${esc(val ?? '')}" ${opt.dis ? 'disabled' : ''} aria-label="${esc(opt.label || path)}">`;
const selBase = (path, val, list, opt = {}) => `<select id="${esc(path)}" data-b="${esc(path)}" ${opt.dis ? 'disabled' : ''} aria-label="${esc(opt.label || path)}">${list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const sel = (path, val, list, opt = {}) => {
  if (!opt.wrap) return selBase(path, val, list, opt);
  const cur = list.map(o => Array.isArray(o) ? o : [o, o]).find(([v]) => String(v) === String(val)) || [];
  return `<span class="wsel"><span class="wtx">${esc(cur[1] ?? '')}</span>${selBase(path, val, list, opt)}</span>`;
};
const soilList = E.SOILS.map(s => [s[0], `${s[0]} (${s[1]})`]);
const row = (label, field, unit = '', note = '') => `<label class="f"><span>${label}${note ? `<small>${note}</small>` : ''}</span><span class="fi">${field}<em>${unit}</em></span></label>`;
const out = (label, val, unit = '', cls = '') => `<div class="o ${cls}"><span>${label}</span><b>${val}<em>${unit}</em></b></div>`;
const warnBox = ws => ws.length ? `<ul class="warn">${ws.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '';

// ---------- Workbook import ----------
const defaultP = type => type === 'pit'
  ? { corr: 0, depth: '', interval: '', len: 5, wid: 3, meter: '', uscs: 'SP-SM', soil: 'F Sand' }
  : { corr: 0, drill: '', depth: '', interval: '', sandMax: 10, re: 0.33, casing: 2 / 12, stickup: 0, meter: '', trans: 1.2, uscs: 'SP-SM', soil: 'F Sand' };
let pendingImport = null; // { file, sheets: [{ sheet, name, type, include, n, date, data, ss, start, note }] }
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = () => window.XLSX ? res(window.XLSX) : rej(new Error('no reader'));
    sc.onerror = () => rej(new Error('Could not load the Excel reader. Check your internet connection and try again.'));
    document.head.appendChild(sc);
  });
}
const p2 = n => String(n).padStart(2, '0');
function serialToText(n) { // Excel serial date -> M/D/YYYY H:MM:SS(.s), read as wall-clock time
  const ms = Math.round((n - 25569) * 864e5), d = new Date(ms);
  const sec = d.getUTCSeconds() + (ms % 1000) / 1000;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${d.getUTCHours()}:${p2(d.getUTCMinutes())}:${sec % 1 ? sec.toFixed(1).padStart(4, '0') : p2(sec)}`;
}
function sheetToTest(aoa) {
  // Find a header row (any of the first 5 rows mentioning head); otherwise columns A, B, C.
  let hr = -1, dc = 0, hc = 1, fc = 2;
  for (let r = 0; r < Math.min(5, aoa.length); r++) {
    const row = (aoa[r] || []).map(v => String(v ?? '').toLowerCase());
    const h = row.findIndex(v => /head/.test(v) && !/correct/.test(v));
    if (h >= 0) {
      hr = r; hc = h;
      const d = row.findIndex(v => /date|time/.test(v) && !/min|elapsed|sec/.test(v)); if (d >= 0) dc = d;
      const f = row.findIndex(v => /gpm/.test(v)); const f2 = row.findIndex(v => /flow/.test(v) && !/cf|cumul|vol/.test(v));
      fc = f >= 0 ? f : f2 >= 0 ? f2 : fc;
      break;
    }
  }
  const lines = []; let first = null;
  for (let r = hr + 1; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const dt = row[dc], h = row[hc], q = row[fc];
    const hn = typeof h === 'number' ? h : Number(String(h ?? '').trim());
    if (h === undefined || h === null || String(h).trim() === '' || isNaN(hn)) { if (first !== null) lines.push(''); continue; }
    let txt;
    if (typeof dt === 'number') txt = dt > 20000 ? serialToText(dt) : String(dt);
    else txt = String(dt ?? '').trim();
    if (!txt) continue;
    if (first === null) first = dt;
    const qn = q === undefined || q === null || String(q).trim() === '' ? '' : Number(q);
    lines.push(`${txt}\t${hn}\t${qn === '' || isNaN(qn) ? '' : qn}`);
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  let date = '';
  if (typeof first === 'number' && first > 20000) { const d = new Date(Math.round((first - 25569) * 864e5)); date = `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`; }
  else if (first !== null) { const ms = E.parseDate(String(first)); if (!isNaN(ms)) { const d = new Date(ms); if (d.getUTCFullYear() > 2000) date = `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`; } }
  const data = lines.join('\n');
  const rows = E.parseData(data).rows;
  const flowing = rows.filter(r => (r.flow || 0) > 0);
  const ss = rows.length ? (flowing.length ? flowing[flowing.length - 1].t : rows[rows.length - 1].t) : 0;
  const hmax = rows.length ? Math.max(...rows.map(r => r.head)) : 0;
  return { data, n: rows.length, date, ss, start: rows.length ? rows[0].t : 0, cols: hr >= 0, hmax };
}
async function readWorkbook(file) {
  try {
    const X = await loadXLSX();
    const wb = X.read(await file.arrayBuffer(), { type: 'array' });
    const sheets = wb.SheetNames.map(name => {
      const aoa = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, blankrows: true, defval: null });
      const t = sheetToTest(aoa);
      const type = t.hmax < 2 ? 'pit' : 'well';
      return { sheet: name, name, type, include: t.n > 0, ...t };
    });
    if (!sheets.some(s => s.n)) { toast('No sheets with Date/Time, Head and Flow readings were found.'); return; }
    pendingImport = { file: file.name, sheets };
    location.hash = 'tests'; render();
  } catch (er) { toast(er.message || 'That file could not be read.'); }
}
function importPanel() {
  if (!pendingImport) return '';
  const n = pendingImport.sheets.filter(s => s.include && s.n).length;
  const rows = pendingImport.sheets.map((s, k) => s.n ? `<tr>
      <td><input type="checkbox" data-imp="${k}.include" ${s.include ? 'checked' : ''} aria-label="Import ${esc(s.sheet)}"></td>
      <td>${esc(s.sheet)}</td>
      <td><input type="text" data-imp="${k}.name" value="${esc(s.name)}" aria-label="Test name"></td>
      <td><select data-imp="${k}.type" aria-label="Test type"><option value="pit" ${s.type === 'pit' ? 'selected' : ''}>Test pit</option><option value="well" ${s.type === 'well' ? 'selected' : ''}>Test well</option></select></td>
      <td class="r">${s.n}</td><td class="r">${fmt(s.hmax)}</td><td>${esc(s.date) || '–'}</td><td class="r">${s.ss}</td></tr>`
    : `<tr class="skip"><td></td><td>${esc(s.sheet)}</td><td colspan="6">No readings found, skipped</td></tr>`).join('');
  return `<div class="panel imp"><h3>Import tests from ${esc(pendingImport.file)}</h3>
    <p class="mut">Each sheet becomes one test. Elapsed time is worked out from the Date/Time column, and the test date comes from the first reading. The type is set to Test pit when the maximum head is under 2 ft and Test well otherwise; change it here before importing if needed. The steady-state time starts at the last reading with flow. Check it and the test characteristics after importing.</p>
    <div class="scroll"><table><tr><th></th><th>Sheet</th><th>Test name</th><th>Type</th><th class="r">Readings</th><th class="r">Max head (ft)</th><th>Test date</th><th class="r">Steady state (min)</th></tr>${rows}</table></div>
    <div class="btns"><button data-act="do-import" ${n ? '' : 'disabled'}>Import ${n} test${n === 1 ? '' : 's'}</button><button class="ghost" data-act="cancel-import">Cancel</button></div></div>`;
}

// ---------- Views ----------
const VIEWS = { tests: 'Field tests (Kb)', site: 'Drywell information', sorption: 'Selecting the soil type', uscs: 'Determining the USCS class', kd: 'Design Kd', capacity: 'Facility capacity', mounding: 'Mounding screening', reference: 'Lookup Tables' };
function view() { const h = location.hash.slice(1); return VIEWS[h] ? h : 'tests'; }

// ---------- Site information (fields from the "Tested Drywells" tracking workbook) ----------
// Each entry: [key, column heading, kind]. kind: t = text, a = long text, yn = Y/N with notes, n = number, date = test date, kb = from analysis
const SITE_GROUPS = [
  ['Test record', [
    ['date', 'Date', 'date'], ['site', 'Site', 't'], ['performed', 'Infiltration Testing Performed (Y/N)', 'yn'], ['kb', 'Kb (ft/day)', 'kb'],
    ['wbDate', 'Date (tracking workbook)', 't'], ['wbKb', 'Kb (ft/day, tracking workbook)', 't'],
    ['sccwr', 'Candidate for SCCWR', 't'], ['watershed', 'Watershed', 'ws'], ['student', 'Student', 't'], ['lead', 'Senior Lead', 't'],
    ['contact', 'Site Contact', 'a'], ['summary', 'Summary', 'a']]],
  ['Drywell and location', [
    ['owner', 'Owner', 't'], ['plans', 'Plans', 'yn'], ['year', 'Year of Installation', 't'], ['address', 'Address', 't'],
    ['municipality', 'Municipality', 't'], ['coords', 'Approximate Coordinates', 't'], ['wellDepth', 'Depth of Well', 't'],
    ['gwDepth', 'Depth to Groundwater', 't'], ['geology', 'Geology', 't'], ['soilLA', 'Soil Type (LA County)', 't']]],
  ['Access, traffic and safety', [
    ['access', 'Access to Drywell', 'a'], ['traffic', 'Traffic Control (Y/N)', 'yn'], ['flagger', 'Flagger Required (Y/N)', 'yn'],
    ['hoses', 'No. Hoses Required', 't'], ['ramps', 'Hose Ramps Required (Y/N, #)', 'yn'], ['magnet', 'PVC Lid Requires Magnet for Removal? (Y/N)', 'yn'],
    ['barologger', 'Barologger', 't'], ['er', 'Nearest Emergency Room', 'a'], ['restroom', 'Closest Restroom', 'a']]],
  ['Water supply', [
    ['hydrantDist', 'Distance to Hydrant', 't'], ['driveways', 'Driveway Crossings', 't'], ['hydrantLoc', 'Hydrant Location', 'a'],
    ['hydrantCoords', 'Hydrant Coordinates', 't'], ['hydrantPermit', 'Hydrant Permit', 't']]],
];
const SITE_FIELDS = SITE_GROUPS.flatMap(g => g[1]);
const WATERSHEDS = ['', 'CSMB', 'LLAR', 'LSGR', 'NSMB', 'RH', 'SCR', 'SSMB', 'ULAR', 'USGR'].map(w => [w, w]);
function testKb(t) { const an = t.ans.find(a => a.id === S.ui.an[t.id]) || t.ans[0]; const r = an ? resultFor(t, an) : {}; return r.Kb; }
const dwOf = t => t && S.drywells.find(d => d.id === t.dw);
const dwName = d => (d.site.site || '').trim() || 'Unnamed drywell';
function siteValue(t, key) { if (key === 'date') return t.date || ''; if (key === 'kb') { const k = testKb(t); return k === undefined ? '' : fmt(k); } const d = dwOf(t); return d ? (d.site[key] ?? '') : ''; }
function dwOptions(withNone) { return (withNone ? [['', '(not assigned)']] : []).concat(S.drywells.map(d => [d.id, dwName(d) + (d.site.municipality ? ' · ' + d.site.municipality : '')])); }
function renderSite() {
  const d = S.drywells.find(x => x.id === S.ui.dw) || S.drywells[0];
  const tools = `<div class="btns"><button data-act="add-dw">Add drywell</button><label class="file ghost">Import tracking workbook<input type="file" accept=".xlsx,.xls" data-act="import-dw"></label>${S.drywells.length ? '<button class="ghost" data-act="csv-site">Download all as CSV</button>' : ''}${d ? `<button class="ghost" data-act="del-dw">Delete drywell</button>` : ''}</div>`;
  if (!d) return `<section class="main solo"><div class="th"><div><h2>Drywell information</h2><p class="mut">No drywells yet. Add one, or import the Tested Drywells tracking workbook (one row per drywell).</p></div></div>${tools}</section>`;
  const i = S.drywells.indexOf(d);
  const K = k => `drywells.${i}.site.${k}`;
  const tests = S.tests.filter(t => t.dw === d.id);
  const field = ([k, label, kind]) => {
    if (kind === 'date' || kind === 'kb') return '';
    const v = d.site[k] ?? '';
    let f;
    if (kind === 'ws') f = sel(K(k), v, WATERSHEDS.some(w => w[0] === v) ? WATERSHEDS : WATERSHEDS.concat([[v, v]]), { label });
    else if (kind === 'a') f = `<textarea id="${K(k)}" data-b="${K(k)}" data-lazy rows="2" aria-label="${esc(label)}">${esc(v)}</textarea>`;
    else f = `<input type="text" id="${K(k)}" data-b="${K(k)}" data-lazy value="${esc(v)}" ${kind === 'yn' ? 'list="yn-list" placeholder="Y or N"' : ''} aria-label="${esc(label)}">`;
    return `<label class="f sf ${kind === 'a' ? 'wide' : ''}"><span>${esc(label)}</span><span class="fi">${f}</span></label>`;
  };
  const panels = SITE_GROUPS.map(([g, fs]) => `<div class="panel"><h3>${g === 'Test record' ? 'Site and testing' : g}</h3>${fs.map(field).join('')}</div>`).join('');
  const trows = tests.map(t => { const kb = testKb(t); return `<tr><td><a href="#tests" data-act="pick-test" data-id="${esc(t.id)}">${esc(t.name || 'Untitled')}</a></td><td>${t.type === 'pit' ? 'Test pit' : 'Test well'}</td><td>${esc(t.date || '–')}</td><td class="r">${kb === undefined ? '–' : fmt(kb)}</td></tr>`; }).join('');
  const others = S.tests.filter(t => t.dw !== d.id);
  const link = others.length ? `<div class="dwlink"><select id="dw-link" aria-label="Test to assign">${others.map(t => `<option value="${esc(t.id)}">${esc(t.name || 'Untitled')}${t.date ? ' · ' + esc(t.date) : ''}${dwOf(t) ? ' (now ' + esc(dwName(dwOf(t))) + ')' : ''}</option>`).join('')}</select><button class="ghost" data-act="link-dw">Assign test to this drywell</button></div>` : '';
  return `<section class="main solo"><div class="th"><div><h2>Drywell information</h2>
    <p class="mut">Pick a drywell to view or update its information. Several tests can be assigned to the same drywell.</p></div></div>
    <div class="dwpick"><label class="f wide"><span>Drywell</span><span class="fi">${selBase('ui.dw', d.id, dwOptions(false), { label: 'Drywell' })}</span></label>${tools}</div>
    <div class="panel"><h3>Tests in this drywell</h3>${tests.length ? `<table class="num dwt"><tr><th>Test</th><th>Type</th><th>Date</th><th class="r">K<sub>b</sub> (ft/day)</th></tr>${trows}</table>` : '<p class="mut">No tests assigned yet. Choose this drywell on the Field tests page, or assign a test here.</p>'}${link}</div>
    <datalist id="yn-list"><option value="Y"><option value="N"></datalist>
    <div class="cols">${panels}</div></section>`;
}
function siteCSV() {
  const q = v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const rows = [];
  S.drywells.forEach(d => {
    const ts = S.tests.filter(t => t.dw === d.id);
    if (!ts.length) rows.push(['', ...SITE_FIELDS.map(f => f[0] === 'date' || f[0] === 'kb' ? '' : d.site[f[0]] ?? '')]);
    ts.forEach(t => rows.push([t.name, ...SITE_FIELDS.map(f => siteValue(t, f[0]))]));
  });
  S.tests.filter(t => !dwOf(t)).forEach(t => rows.push([t.name, ...SITE_FIELDS.map(f => siteValue(t, f[0]))]));
  return [['Test'].concat(SITE_FIELDS.map(f => f[1]))].concat(rows).map(r => r.map(q).join(',')).join('\n');
}
// Tracking workbook import: first sheet, header row with "Site", one row per drywell, stops at the first blank row.
const normH = h => String(h ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
function rowsToDrywells(aoa) {
  const hi = aoa.findIndex(r => (r || []).some(c => normH(c) === 'site'));
  if (hi < 0) return [];
  const hdr = aoa[hi].map(normH);
  const col = {};
  SITE_FIELDS.forEach(([k, label]) => { const L = normH(label); let j = hdr.findIndex(h => h && (h === L || L.startsWith(h) || h.startsWith(L))); if (j < 0 && k === 'performed') j = hdr.findIndex(h => h.startsWith('infiltration testing')); if (j >= 0) col[k] = j; });
  const p2 = n => String(n).padStart(2, '0');
  const cell = (v, k) => { if (v === null || v === undefined) return ''; if (v instanceof Date) return `${p2(v.getMonth() + 1)}/${p2(v.getDate())}/${v.getFullYear()}`; if (k === 'date' && typeof v === 'number' && v > 20000) { const d = new Date(Math.round((v - 25569) * 864e5)); return `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`; } return String(v).trim(); };
  const out = [];
  for (let r = hi + 1; r < aoa.length; r++) {
    const row = aoa[r] || [];
    if (!row.some(c => c !== null && c !== undefined && String(c).trim() !== '')) { if (out.length) break; else continue; }
    const site = {};
    Object.entries(col).forEach(([k, j]) => { const v = cell(row[j], k); if (k === 'date') { if (v) site.wbDate = v; } else if (k === 'kb') { if (v) site.wbKb = v; } else if (v) site[k] = v; });
    if (site.site) out.push(site);
  }
  return out;
}
async function importDrywells(file) {
  try {
    const X = await loadXLSX();
    const wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, blankrows: true, defval: null });
    const list = rowsToDrywells(aoa);
    if (!list.length) return toast('No drywell rows were found. The first sheet needs a header row with a "Site" column.');
    let added = 0, updated = 0;
    list.forEach(site => { const d = S.drywells.find(x => normH(x.site.site) === normH(site.site)); if (d) { Object.assign(d.site, site); updated++; } else { S.drywells.push({ id: uid(), site }); added++; } });
    if (!S.ui.dw && S.drywells[0]) S.ui.dw = S.drywells[0].id;
    commit(true); toast(`Imported ${added} new drywell${added === 1 ? '' : 's'}${updated ? `, updated ${updated}` : ''}`);
  } catch (e) { toast('Could not read that workbook: ' + (e.message || e)); }
}

function renderTests() {
  let t = S.tests.find(x => x.id === S.ui.test) || S.tests[0];
  const list = S.tests.map(x => {
    const an = x.ans.find(a => a.id === S.ui.an[x.id]) || x.ans[0];
    const r = an ? resultFor(x, an) : {};
    return `<button class="ti ${t && x.id === t.id ? 'on' : ''}" data-act="pick-test" data-id="${esc(x.id)}"><span>${esc(x.name || 'Untitled')}<small>${x.type === 'pit' ? 'Test pit' : 'Test well'}${x.date ? ' · ' + esc(x.date) : ''}${dwOf(x) ? '<br>' + esc(dwName(dwOf(x))) : ''}</small></span><b>${r.Kb !== undefined ? fmt(r.Kb) : '–'}<em> ft/d</em></b></button>`;
  }).join('');
  const side = `<aside class="side"><h2>Tests</h2>${list || '<p class="mut">No tests yet.</p>'}<div class="btns"><button data-act="add-test" data-type="pit">Add pit test</button><button data-act="add-test" data-type="well">Add well test</button><label class="file">Import workbook (.xlsx)<input type="file" accept=".xlsx,.xlsm,.xls,.csv" data-act="import-wb"></label></div><p class="mut">One test per sheet, with columns Date/Time, Head (ft) and Flow (gpm).</p></aside>`;
  if (!t) return `${importPanel()}<div class="split">${side}<section class="main"><p class="mut">No tests yet. Add a pit or well test, or import a workbook with one test per sheet, to get started.</p></section></div>`;
  t.chart = t.chart || {};
  const i = S.tests.indexOf(t), P = `tests.${i}.p.`;
  const an = t.ans.find(a => a.id === S.ui.an[t.id]) || t.ans[0];
  const parsed = E.parseData(t.data);
  const params = t.type === 'pit' ? [
    row('Pit length', inp(P + 'len', t.p.len), 'ft'), row('Pit width', inp(P + 'wid', t.p.wid), 'ft'),
    row('Depth of test pit', inp(P + 'depth', t.p.depth), 'ft', 'for info only'), row('Tested interval', inp(P + 'interval', t.p.interval, { text: true }), 'ft bgs', 'for info only'),
  ] : [
    row('Drilling method', inp(P + 'drill', t.p.drill, { text: true })), row('Depth of well', inp(P + 'depth', t.p.depth), 'ft'),
    row('Tested interval', inp(P + 'interval', t.p.interval, { text: true }), 'ft bgs'), row('Max. length of sandpack', inp(P + 'sandMax', t.p.sandMax), 'ft'),
    row('Borehole radius, r<sub>e</sub>', inp(P + 're', t.p.re), 'ft'), row('Casing radius', inp(P + 'casing', t.p.casing), 'ft'),
    row('Casing stickup', inp(P + 'stickup', t.p.stickup), 'ft'), row('Cased/uncased transition', inp(P + 'trans', t.p.trans), 'H/L', 'Guide uses 1.2'),
  ];
  params.push(row('Transducer correction', inp(P + 'corr', t.p.corr), 'ft'), row('Meter totalizer flow', inp(P + 'meter', t.p.meter), 'gal'),
    row('USCS class', sel(P + 'uscs', t.p.uscs, E.USCS), '', 'sets Z<sub>1</sub>–Z<sub>3</sub>'), row('Soil type', sel(P + 'soil', t.p.soil, soilList), '', 'sets α*'));
  const anCols = t.ans.map((a, j) => {
    const r = resultFor(t, a), A = `tests.${i}.ans.${j}.`;
    const body = r.err ? `<p class="err">${esc(r.err)}</p>` : `
      ${out('Head, H', fmt(r.H), 'ft')}
      ${out('Steady flow, Q', in1(r.Qgpm) + ' gpm', ` = ${fmt(r.Q)} ft³/d`)}
      ${t.type === 'pit' ? out('Equivalent radius, r<sub>e</sub>', fmt(r.re), 'ft') : out('Sandpack length, L', fmt(r.L), 'ft') + out('Analysis method', r.method)}
      ${out(r.method === 'Uncased' ? 'H/r<sub>e</sub>' : 'L/r<sub>e</sub>', fmt(r.ratio))}
      ${out('Z<sub>1</sub>, Z<sub>2</sub>, Z<sub>3</sub>', r.z.join(', '))}
      ${out(r.method === 'Uncased' ? 'Shape factor C<sub>u</sub>' : 'Shape factor C<sub>c</sub>', fmt(r.C))}
      ${out('Soil sorption number, α*', fmt(r.a), '1/ft')}
      ${out('Head change, last hour', pct(r.lh?.dh))}
      ${out('Flow change, last hour', pct(r.lh?.dq))}
      ${out('M<sub>test</sub>', fmt(r.Mtest), '', 'sm')}${out('M<sub>soil</sub>', fmt(r.Msoil), '', 'sm')}
      ${out('Bulk hydraulic conductivity, K<sub>b</sub>', fmt(r.Kb), 'ft/day', 'big')}
      ${warnBox(r.warn)}`;
    return `<div class="an ${a.id === an.id ? 'on' : ''}" data-act="pick-an" data-id="${esc(a.id)}">
      <div class="anh">${inp(A + 'label', a.label, { text: true, label: 'Analysis name' })}${t.ans.length > 1 ? `<button class="x" data-act="del-an" data-id="${esc(a.id)}" aria-label="Remove analysis">×</button>` : ''}</div>
      <div class="times">${row('Steady-state time', inp(A + 'ss', a.ss), 'min')}${row('Test window start', inp(A + 'start', a.start), 'min')}${row('Test window end', inp(A + 'end', a.end), 'min', 'blank = end of data')}${r.err ? '' : out('Volume in test window', fmt(r.vol), 'gal')}</div>
      ${body}</div>`;
  }).join('');
  return `${importPanel()}<div class="split">${side}<section class="main">
    <div class="th">
      <div class="tn">${inp(`tests.${i}.name`, t.name, { text: true, label: 'Test name' })}<label class="dt"><span>Date of test</span><input type="text" inputmode="numeric" autocomplete="off" placeholder="MM/DD/YYYY" id="tests.${i}.date" data-b="tests.${i}.date" data-lazy data-date value="${esc(t.date)}" aria-label="Date of test (MM/DD/YYYY)"></label></div>
      <div class="dwrow"><label class="f wide"><span>Location (drywell)</span><span class="fi">${selBase(`tests.${i}.dw`, t.dw || '', dwOptions(true), { label: 'Location (drywell)' })}</span></label>${dwOf(t) ? `<a href="#site" data-act="show-dw" data-id="${esc(t.dw)}">View drywell information</a>` : (S.drywells.length ? '' : '<span class="mut">Add drywells on the <a href="#site">Drywell information</a> page.</span>')}</div>
      ${(() => { const r = an ? resultFor(t, an) : {}; return r.Kb !== undefined ? `<div class="kbh"><span>K<sub>b</sub>, ${esc(an.label)}</span><b>${fmt(r.Kb)}</b><span>ft/day</span></div>` : ''; })()}
      <button class="ghost" data-act="del-test">Delete test</button>
    </div>
    <div class="fig chart" id="tchart" title="Click the chart to set the steady-state time"></div>
    <p class="cap"><span class="k hd"></span>Corrected head (ft), left scale <span class="k flk"></span>Flow (gpm), right scale <span class="k ss"></span>Last hour before steady state. Click the chart to set the steady-state time for <b>${esc(an?.label || '')}</b>.</p>
    <div class="scl"><span class="sh">Head axis (ft)</span>${inp(`tests.${i}.chart.hmin`, t.chart.hmin, { label: 'Head axis minimum' })}<span>to</span>${inp(`tests.${i}.chart.hmax`, t.chart.hmax, { label: 'Head axis maximum' })}
      <span class="sh fq">Flow axis (gpm)</span>${inp(`tests.${i}.chart.fmin`, t.chart.fmin, { label: 'Flow axis minimum' })}<span>to</span>${inp(`tests.${i}.chart.fmax`, t.chart.fmax, { label: 'Flow axis maximum' })}
      <button class="ghost s" data-act="auto-scale">Auto scale</button><span class="mut">Leave a box blank for automatic.</span></div>
    <div class="cols">
      <div class="panel"><h3>Test characteristics</h3>${params.join('')}</div>
      <div class="panel wide"><h3>Analyses <button class="ghost s" data-act="add-an">Add analysis</button></h3><div class="ans">${anCols}</div></div>
    </div>
    <details class="panel" ${parsed.rows.length ? '' : 'open'}><summary>Transducer and flow data · ${parsed.rows.length} readings${parsed.skipped ? `, ${parsed.skipped} lines skipped` : ''}</summary>
      <p class="mut">Paste from Excel or the logger: Date/Time, Head (ft), then Flow (gpm). A Time (min) column between them is ignored. Leave flow blank after the water is shut off. Elapsed minutes work in place of dates.</p>
      <textarea id="tests.${i}.data" data-b="tests.${i}.data" data-lazy rows="8" spellcheck="false">${esc(t.data)}</textarea>
      <div class="btns"><label class="file">Load CSV or text file<input type="file" accept=".csv,.txt,.tsv" data-act="load-data"></label><button class="ghost" data-act="copy-calc">Copy calculated table</button></div>
    </details>
    <div class="panel notes"><h3>Notes</h3><label class="nl" for="tests.${i}.notes">Description of test, including challenges and observations</label><textarea id="tests.${i}.notes" data-b="tests.${i}.notes" data-lazy rows="4">${esc(t.notes || '')}</textarea><label class="nl" for="tests.${i}.discussion">Discussion of results</label><textarea id="tests.${i}.discussion" data-b="tests.${i}.discussion" data-lazy rows="4">${esc(t.discussion || '')}</textarea></div>
  </section></div>`;
}

function renderKd() {
  const R = S.opts.map(optResolved);
  const srcList = [['manual', 'Enter Kb by hand']].concat(S.tests.flatMap(t => t.ans.map(a => [t.id + ':' + a.id, `${t.name}: ${a.label}`])));
  const facList = E.FACILITIES.map(f => f[0]);
  const rows = [
    ['Kb source', (o, k) => sel(k + 'src', o.src, srcList)],
    ['Bulk hydraulic conductivity, K<sub>b</sub> (ft/day)', (o, k, x) => x.L ? `<b class="lk">${fmt(x.o.Kb)}</b>` : inp(k + 'Kb', o.Kb)],
    ['Flow verified manually?', (o, k) => sel(k + 'flowVerified', o.flowVerified, ['Yes', 'No'])],
    ['Flow correction, CF<sub>f</sub>', (o, k, x) => `<b>${fmt(x.c.CFf)}</b>`, 1],
    ['Max. ponding depth of test, H<sub>max</sub> (ft)', (o, k) => inp(k + 'Hmax', o.Hmax)],
    ['Effective radius of test, r<sub>e</sub> (ft)', (o, k) => inp(k + 're', o.re)],
    ['H/r<sub>e</sub> of test', (o, k, x) => fmt(x.c.hre)],
    ['Soil type', (o, k, x) => x.L ? esc(x.o.soil) : sel(k + 'soil', o.soil, E.SOILS.map(s => s[0]))],
    ['Recharge correction, CF<sub>r</sub>', (o, k, x) => `<b>${fmt(x.c.CFr)}</b>`, 1],
    ['Type of infiltration test', (o, k, x) => x.L ? esc(x.o.testType) : sel(k + 'testType', o.testType, ['Pit', 'Borehole/Well'])],
    ['Type of infiltration facility', (o, k) => sel(k + 'facility', o.facility, facList)],
    ['Test well correction, CF<sub>w</sub>', (o, k, x) => `<b>${fmt(x.c.CFw)}</b>`, 1],
    ['Contributing impervious area for facility (ft²)', (o, k) => inp(k + 'area', o.area)],
    ['Depth to perching layer or groundwater below bottom of facility (ft)', (o, k) => inp(k + 'depth', o.depth)],
    ['Head rise + flow decline, last hour', (o, k, x) => x.L && x.L.r.lh ? `${esc(x.o.mtestCat)} <small>(${pct(x.L.r.lh.d)})</small>` : sel(k + 'mtestCat', o.mtestCat, E.MTEST_CATS.map(m => m[0]))],
    ['M<sub>test</sub> · M<sub>soil</sub> · M<sub>size</sub> · M<sub>depth</sub>', (o, k, x) => [x.c.Mtest, x.c.Msoil, x.c.Msize ?? 'MA', x.c.Mdepth].map(v => fmt(v)).join(' · ')],
    ['Mounding correction, CF<sub>m</sub>', (o, k, x) => `<b>${x.c.CFm === null ? 'Mounding assessment' : fmt(x.c.CFm)}</b>`, 1],
    ['Type of pre-treatment', (o, k) => sel(k + 'pretreat', o.pretreat, E.PRETREAT.map(p => p[0]))],
    ['Predominant surface draining to facility', (o, k) => sel(k + 'surface', o.surface, E.SURFACES.map(p => p[0]))],
    ['Maintenance interval (yr)', (o, k) => inp(k + 'maint', o.maint)],
    ['Drywell diameter (ft)', (o, k) => o.facility === 'Drywell' ? inp(k + 'dia', o.dia) : '<span class="mut">Not applicable</span>'],
    ['CLOG<sub>load</sub> · CLOG<sub>pre</sub> · CLOG<sub>maint</sub> · CLOG<sub>dia</sub>', (o, k, x) => [x.c.load, x.c.pre, x.c.maint, x.c.dia].map(v => fmt(v)).join(' · ')],
    ['Clogging correction, CF<sub>c</sub>', (o, k, x) => `<b>${fmt(x.c.CFc)}</b>`, 1],
    ['Uncertainty correction, CF<sub>u</sub>', (o, k) => inp(k + 'CFu', o.CFu), 1],
  ];
  const head = `<tr><th>Parameter</th>${S.opts.map((o, j) => `<th>${inp(`opts.${j}.label`, o.label, { text: true, label: 'Option name' })}${S.opts.length > 1 ? `<button class="x" data-act="del-opt" data-id="${esc(o.id)}" aria-label="Remove option">×</button>` : ''}</th>`).join('')}</tr>`;
  const body = rows.map(([l, f, cf]) => `<tr class="${cf ? 'cf' : ''}"><td>${l}</td>${S.opts.map((o, j) => `<td>${f(o, `opts.${j}.`, R[j])}</td>`).join('')}</tr>`).join('');
  const kd = `<tr class="kd"><td>Design hydraulic conductivity, K<sub>d</sub> (ft/day)</td>${R.map(x => `<td>${fmt(x.c.Kd)}</td>`).join('')}</tr>`;
  const kdin = `<tr class="kd kdi"><td>Design hydraulic conductivity, K<sub>d</sub> (in/hr)</td>${R.map(x => `<td>${in2(x.c.Kd * 12 / 24)}</td>`).join('')}</tr>`;
  const max = Math.max(...R.map(x => +x.o.Kb || 0), 1e-9);
  const bars = R.map(x => {
    const steps = [['K<sub>b</sub>', +x.o.Kb]];
    let v = +x.o.Kb;
    const f = [['CF<sub>f</sub>', x.c.CFf], ['CF<sub>r</sub>', x.c.CFr], ['CF<sub>u</sub>', x.c.CFu], ['CF<sub>w</sub>', x.c.CFw], ['CF<sub>m</sub>', x.c.CFm ?? 1], ['CF<sub>c</sub>', x.c.CFc]];
    f.forEach(([n, m]) => { v *= m; if (m !== 1) steps.push([`× ${n} ${fmt(m)}`, v]); });
    return `<div class="wf"><h4>${esc(x.o.label)}</h4>${steps.map(([n, val], k) => `<div class="br ${k === steps.length - 1 ? 'end' : ''}"><span>${n}</span><i style="width:${Math.max(0.5, 100 * val / max)}%"></i><b>${fmt(val)}</b></div>`).join('')}${warnBox(x.c.warn)}</div>`;
  }).join('');
  return `<section class="main solo"><div class="th"><div><h2>Correction factors and K<sub>d</sub></h2><p class="mut">K<sub>d</sub> = K<sub>b</sub> × CF<sub>f</sub> × CF<sub>r</sub> × CF<sub>u</sub> × CF<sub>w</sub> × CF<sub>m</sub> × CF<sub>c</sub> (Guide Eq. 6). Link an option to a field test to carry its K<sub>b</sub>, soil, test type and M<sub>test</sub> across.</p></div><button data-act="add-opt">Add option</button></div>
    <div class="wfs">${bars}</div>
    <div class="scroll"><table class="cft">${head}${body}${kd}${kdin}</table></div></section>`;
}

function renderCapacity() {
  const f = S.facs.find(x => x.id === S.ui.fac) || S.facs[0];
  const list = S.facs.map(x => { const R = facResolved(x); return `<button class="ti ${f && x.id === f.id ? 'on' : ''}" data-act="pick-fac" data-id="${esc(x.id)}"><span>${esc(x.name || 'Untitled')}<small>${x.type === 'horizontal' ? 'Horizontal facility' : 'Drywell / deep facility'}</small></span><b>${x.type === 'horizontal' ? in2(R.r.design.I) + '<em> in/hr</em>' : in1(R.r.maxQ * 448.8) + '<em> gpm</em>'}</b></button>`; }).join('');
  const side = `<aside class="side"><h2>Facilities</h2>${list}<div class="btns"><button data-act="add-fac" data-type="horizontal">Add horizontal</button><button data-act="add-fac" data-type="drywell">Add drywell</button></div></aside>`;
  if (!f) return `<div class="split">${side}<section></section></div>`;
  f.chart = f.chart || {};
  const i = S.facs.indexOf(f), K = `facs.${i}.`, R = facResolved(f), r = R.r;
  const srcList = [['manual', 'Enter Kd by hand']].concat(S.opts.map(o => [o.id, 'From Design Kd: ' + o.label]));
  const hz = f.type === 'horizontal';
  const fields = [
    row('K<sub>d</sub> source', sel(K + 'src', f.src, srcList, { wrap: true, label: 'Kd source' })).replace('class="f"', 'class="f wide"'),
    row('Design K<sub>d</sub>', R.from ? `<b class="lk">${fmt(R.f.Kd)}</b>` : inp(K + 'Kd', f.Kd), 'ft/day'),
    row('Design K<sub>d</sub>', `<b>${in2(+R.f.Kd * 12 / 24)}</b>`, 'in/hr'),
    row('Max. design ponding, H<sub>max</sub>', inp(K + 'Hmax', f.Hmax), 'ft'),
    ...(hz ? [row('Pond area when H = 0', inp(K + 'A0', f.A0), 'ft²'), row('Pond area when H = H<sub>max</sub>', inp(K + 'A1', f.A1), 'ft²')]
      : [row('Sandpack length, L', inp(K + 'L', f.L), 'ft'), row('Facility equivalent radius, r<sub>e</sub>', inp(K + 're', f.re), 'ft'), row('Cased/uncased transition', inp(K + 'trans', f.trans), 'H/L')]),
    row('Tested interval USCS class', sel(K + 'uscs', f.uscs, E.USCS)),
    row('Tested interval soil type', sel(K + 'soil', f.soil, soilList)),
  ].join('');
  const head = hz
    ? `<tr><th>Ponding depth (ft)</th><th>Area (ft²)</th><th>r<sub>e</sub> (ft)</th><th>H/r<sub>e</sub></th><th>C<sub>u</sub></th><th>Q (cfs)</th><th>Q (gpm)</th><th>Infiltration rate (in/hr)</th></tr>`
    : `<tr><th>Ponding depth (ft)</th><th>Method</th><th>H/r or L/r</th><th>C</th><th>Q (cfs)</th><th>Q (gpm)</th></tr>`;
  const rr = (x, d) => hz ? `<tr class="${d ? 'dz' : ''}"><td>${fmt(x.H)}${d ? ' <small>design</small>' : ''}</td><td>${fmt(x.A)}</td><td>${fmt(x.re)}</td><td>${fmt(x.ratio)}</td><td>${fmt(x.C)}</td><td>${fmt(x.Q, 4)}</td><td>${in1(x.gpm)}</td><td>${fmt(x.I)}</td></tr>`
    : `<tr><td>${fmt(x.H)}</td><td>${x.method}</td><td>${fmt(x.ratio)}</td><td>${fmt(x.C)}</td><td>${fmt(x.Q, 4)}</td><td>${in1(x.gpm)}</td></tr>`;
  const tbody = (hz ? rr(r.design, 1) : '') + r.rows.map(x => rr(x)).join('');
  const last = r.rows[r.rows.length - 1];
  const kpis = hz ? `${out('Design infiltration rate, I', in2(r.design.I), 'in/hr')}${out('Q at 0.5 H<sub>max</sub>', fmt(r.design.Q, 4) + ' cfs', ` · ${in1(r.design.gpm)} gpm`)}${out('Max. capacity at H<sub>max</sub>', fmt(r.maxQ, 4) + ' cfs', ` · ${in1(r.maxQ * 448.8)} gpm`)}`
    : `${out('Max. capacity at H<sub>max</sub>', in1(r.maxQ * 448.8), 'gpm')}${out('In cfs', fmt(r.maxQ, 4), 'cfs')}${out('Method at H<sub>max</sub>', last.method)}`;
  return `<div class="split">${side}<section class="main">
    <div class="th"><div class="tn">${inp(K + 'name', f.name, { text: true, label: 'Facility name' })}</div><button class="ghost" data-act="del-fac">Delete facility</button></div>
    <div class="cols"><div class="panel">${fields}${hz && r.deep ? '<ul class="warn"><li>r<sub>e</sub> is smaller than H<sub>max</sub>, so this is a deep facility. The Guide (6.2) recommends an H-dependent rating table in place of a single rate.</li></ul>' : ''}</div>
    <div class="panel wide"><div class="kp kpb">${kpis}</div><div class="fig rc" id="rchart"></div><p class="cap">${hz ? '<span class="k hd"></span>Q (gpm), left scale <span class="k flk"></span>Infiltration rate (in/hr), right scale. The marked point is the design depth, 0.5 H<sub>max</sub>.' : 'Infiltration capacity Q (gpm) against ponding depth. Shading shows where the cased (CSSBP) equation applies.'}</p>
      <div class="scl"><span class="sg"><span class="sh">Q axis (gpm)</span>${inp(K + 'chart.qmin', f.chart.qmin, { label: 'Q axis minimum' })}<span>to</span>${inp(K + 'chart.qmax', f.chart.qmax, { label: 'Q axis maximum' })}</span>
      ${hz ? `<span class="sg"><span class="sh fq">Infiltration rate axis (in/hr)</span>${inp(K + 'chart.imin', f.chart.imin, { label: 'Infiltration rate axis minimum' })}<span>to</span>${inp(K + 'chart.imax', f.chart.imax, { label: 'Infiltration rate axis maximum' })}</span>` : ''}
      <button class="ghost s" data-act="auto-scale-fac">Auto scale</button><span class="mut">Leave a box blank for automatic.</span></div></div></div>
    <div class="panel"><h3>Rating table <span class="btns"><button class="ghost s" data-act="copy-rating">Copy for WWHM / MGS Flood</button><button class="ghost s" data-act="csv-rating">Download CSV</button></span></h3><div class="scroll"><table class="num">${head}${tbody}</table></div></div>
  </section></div>`;
}

function renderMounding() {
  const m = S.mound, r = E.mounding(m), K = 'mound.';
  const verdict = (q, a, why) => `<div class="vd ${a === 'Yes' ? 'yes' : 'no'}"><span>${q}</span><b>${a}</b><small>${why}</small></div>`;
  return `<section class="main solo"><div class="th"><div><h2>Groundwater mounding screening</h2><p class="mut">A screening assessment is required when more than 10,000 ft² (0.23 acre) of impervious surface drains to the facility, or to several facilities within 200 ft of each other (Guide 7.1).</p></div></div>
  <div class="cols"><div class="panel">
    ${row('Depth to seasonal high groundwater', inp(K + 'gw', m.gw), 'ft')}
    ${row('Annual precipitation, P', inp(K + 'P', m.P), 'in/yr')}
    ${row('Impervious area changed from off-site discharge to infiltration, IMP<sub>inf</sub>', inp(K + 'imp', m.imp), 'acre')}
    ${row('Vegetated area converted to impervious with infiltration, VEG<sub>inf</sub>', inp(K + 'vegInf', m.vegInf), 'acre')}
    ${row('Vegetated area converted to impervious with off-site discharge, VEG<sub>off</sub>', inp(K + 'vegOff', m.vegOff), 'acre')}
    ${row('Catchment width of site', inp(K + 'cw', m.cw), 'ft')}
    ${row('Catchment length up and downstream', inp(K + 'cl', m.cl), 'ft')}
    ${row('Industrial / commercial land use', inp(K + 'ind', m.ind), '%')}
    ${row('Single-family residential land use', inp(K + 'sfr', m.sfr), '%')}
    ${row('Rural / undeveloped land use', inp(K + 'rural', m.rural), '%')}
    ${row('Distance to location of potential impact', inp(K + 'dist', m.dist), 'ft')}
    ${Math.abs(r.landSum - 100) > 0.01 ? `<ul class="warn"><li>Land use adds up to ${fmt(r.landSum)}%, not 100%.</li></ul>` : ''}
  </div><div class="panel wide">
    ${verdict('Could mounding limit infiltration capacity?', r.capacity, `${fmt(r.tot)} acre of impervious surface drains to infiltration with ${fmt(+m.gw)} ft to groundwater.`)}
    ${verdict('Is the potential impact close enough to be a concern?', r.close, `${fmt(+m.dist)} ft away, for ${fmt(r.tot)} acre of impervious surface.`)}
    ${verdict('Is a mounding analysis required to address potential impacts?', r.impacts, `Recharge increases by ${pct(r.delta)} (above 5% triggers analysis)${r.close === 'Yes' ? ' and the impact location is close' : ''}.`)}
    <div class="kp">${out('Precipitation', fmt(r.Pft), 'ft/yr')}${out('Added recharge, FLUX<sub>p</sub>', fmt(r.FLUXp), 'acre-ft/yr')}${out('Catchment area', fmt(r.catchA), 'acre')}${out('PER%', pct(r.PER))}${out('Background recharge, FLUX<sub>bg</sub>', fmt(r.FLUXbg), 'acre-ft/yr')}${out('Increase, FLUX<sub>Δ</sub>', pct(r.delta))}</div>
  </div></div></section>`;
}

// ---------- Soil sorption number (Guide Section 4.1, Tables 1 and 2) ----------
const REP_SOILS = [
  // key (app soil type), group, D60 mm, D10 mm, silt %, USCS
  ['Qvt', 'glacial', 0.5, 0.02, 20, 'SM'],
  ['Silty Qva', 'glacial', 0.25, 0.04, 17, 'SM'],
  ['F Qva', 'glacial', 0.3, 0.1, 8, 'SM-SP'],
  ['F-M Qva', 'glacial', 0.5, 0.13, 5, 'SP'],
  ['F-C Qva', 'glacial', 5, 0.25, 3, 'SW'],
  ['St F Sand', 'normal', 0.15, 0.04, 25, 'SM'],
  ['St F-C Sand', 'normal', 1.4, 0.02, 15, 'SM'],
  ['F Sand', 'normal', 0.28, 0.079, 9, 'SM-SP'],
  ['M Sand', 'normal', 1.0, 0.18, 5, 'SP'],
  ['Sd Gravel', 'normal', 8.0, 0.4, 3, 'GW'],
].map(([k, g, d60, d10, silt, uscs]) => { const so = E.SOILS.find(x => x[0] === k); return { k, g, d60, d10, silt, uscs, name: so[1], am: so[2], aft: E.alphaFt(k) }; });
function sorptionMatch(q) {
  const d60 = +q.d60, d10 = +q.d10, silt = +q.silt;
  if (!(d60 > 0 && d10 > 0) || isNaN(silt) || q.silt === '') return null;
  const pool = REP_SOILS.filter(r => q.group === 'either' || r.g === q.group);
  const ranked = pool.map(r => ({ r, d: Math.hypot(Math.log10(d60 / r.d60), Math.log10(d10 / r.d10), (silt - r.silt) / 10) })).sort((a, b) => a.d - b.d);
  const [a, b] = ranked;
  // Guide 4.1: if the soil falls between representative types, pick the finer one (lowest alpha*)
  const between = b && b.d <= a.d * 1.25;
  const pick = between && b.r.aft < a.r.aft ? b.r : a.r;
  return { ranked, between, pick, cu: d60 / d10 };
}
function renderSorption() {
  const q = { ...sorpQ(), mix: S.sorp.mix || (S.sorp.mix = []) }, m = sorptionMatch(q), K = 'sorp.';
  const tbl = (g, title, note) => `<div class="panel"><h3>${title}</h3><div class="scroll"><table class="num"><tr><th>Soil type</th><th>D<sub>60</sub> (mm)</th><th>D<sub>10</sub> (mm)</th><th>D<sub>60</sub>/D<sub>10</sub></th><th>Silt (wt. %)</th><th>USCS</th><th>α* (1/ft)</th><th>α* (1/m)</th></tr>
    ${REP_SOILS.filter(r => r.g === g).map(r => `<tr class="${m && m.pick.k === r.k ? 'dz' : ''}"><td>${esc(r.name)} <small>(${esc(r.k)})</small></td><td>${r.d60}</td><td>${r.d10}</td><td>${fmt(r.d60 / r.d10, 2)}</td><td>${r.silt}</td><td>${r.uscs}</td><td><b>${fmt(r.aft, 3)}</b></td><td>${r.am}</td></tr>`).join('')}</table></div><p class="mut">${note}</p></div>`;
  const mixList = REP_SOILS.map(r => `<label class="ck"><input type="checkbox" data-mix="${esc(r.k)}" ${q.mix.includes(r.k) ? 'checked' : ''}>${esc(r.name)} <small>${fmt(r.aft, 3)}</small></label>`).join('');
  const mixPick = q.mix.length ? REP_SOILS.filter(r => q.mix.includes(r.k)).sort((a, b) => a.aft - b.aft)[0] : null;
  const testOpts = S.tests.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join('');
  const result = m ? `
      <div class="o sug"><span>Suggested soil type</span><b>${esc(m.pick.name.charAt(0).toLowerCase() + m.pick.name.slice(1))}</b></div>
      ${out('Soil sorption number, α*', fmt(m.pick.aft, 3), '1/ft')}${out('Metric units', String(m.pick.am), '1/m')}
      ${out('Your D<sub>60</sub>/D<sub>10</sub>', fmt(m.cu, 2))}
      <p class="cap">${m.between ? `Your soil falls between <b>${esc(m.ranked[0].r.name)}</b> and <b>${esc(m.ranked[1].r.name)}</b>, so the finer soil (lower α*) is suggested, as Section 4.1 recommends.` : `Closest match to your grain size and silt content. The next closest is ${esc(m.ranked[1]?.r.name || '–')}.`}</p>
      <ol class="rk">${m.ranked.slice(0, 3).map(x => `<li>${esc(x.r.name)}: α* ${fmt(x.r.aft, 3)} 1/ft <small>(difference score ${fmt(x.d, 2)})</small></li>`).join('')}</ol>
      ${S.tests.length ? `<div class="btns"><select id="sorp-test" aria-label="Test to apply to">${testOpts}</select><button data-act="apply-sorp">Use for this test</button></div>` : ''}`
    : '<p class="mut">Enter D<sub>60</sub>, D<sub>10</sub> and the percent passing the No. 200 sieve on <a href="#uscs">Determining the USCS Class</a> to see the closest representative soil.</p>';
  return `<section class="main solo"><div class="th"><div><h2>Selecting the soil type</h2>
    <p class="mut">The soil type sets the soil sorption number, α*, used in every K<sub>b</sub> and capacity calculation. Based on Section 4.1 of the Infiltration Guide.</p></div></div>
    <div class="cols">
    <div class="panel"><h3>What α* represents</h3>
      <p>α* represents the capillarity, or suction capacity, of the soil. You can picture it as the inverse of the height of the wetting front above the water table. Capillarity depends on pore size: smaller pores pull harder.</p>
      <ul><li><b>Fine-grained soils</b> have stronger capillarity and a lower α*.</li><li><b>Coarse-grained soils</b> have weaker capillarity and a higher α*.</li>
      <li><b>Well-graded (poorly sorted) soils</b>, with a wide range of grain sizes, have stronger capillarity than <b>poorly graded (well sorted)</b> soils. The small grains fill the spaces between the large ones and make the pores smaller. A high D<sub>60</sub>/D<sub>10</sub> ratio is a sign of a well-graded soil.</li></ul>
      <h3>How to select α*</h3>
      <ol><li><b>Characterize the tested interval.</b> Use grain-size analyses (D<sub>60</sub>, D<sub>10</sub>, silt content and USCS class) together with an estimate of the degree of compaction: glacially consolidated or normally consolidated.</li>
      <li><b>Pick the representative soil that fits best.</b> Choose from the ten representative soils in the two tables below (Kindred 2022, Volume I). Base the choice on the soil characteristics and USCS class that best represent the tested interval.</li>
      <li><b>If the interval has several soil types,</b> use the dominant one.</li>
      <li><b>If no soil is dominant,</b> or the soil falls between two or more representative types, choose the finer-grained one, with the lowest α*.</li></ol>
      <p class="mut">A lower α* gives a more conservative (lower) estimate of K<sub>b</sub> (Guide Eq. 1).</p>
    </div>
    <div class="panel wide"><h3>Find the closest representative soil</h3>
      <p class="mut">(Values for D<sub>60</sub>, D<sub>10</sub> and silt content are copied from <a href="#uscs">"Determining the USCS Class"</a>.)</p>
      ${row('Degree of consolidation', sel(K + 'group', q.group, [['glacial', 'Glacially consolidated (Qvt, Qva)'], ['normal', 'Normally consolidated'], ['either', 'Not sure: compare all ten']]))}
      ${out('D<sub>60</sub>', q.d60 === '' ? '–' : esc(q.d60), 'mm')}${out('D<sub>10</sub>', q.d10 === '' ? '–' : esc(q.d10), 'mm')}${out('Silt content <small>(passing No. 200)</small>', q.silt === '' ? '–' : esc(q.silt), 'wt. %')}
      ${result}
      <h3 class="mt">Mixed interval with no dominant soil</h3>
      <p class="mut">Tick the representative soils present. The finest (lowest α*) is the one to use.</p>
      <div class="mix">${mixList}</div>
      ${mixPick ? `<p>Use <b>${esc(mixPick.name)}</b>, α* = <b>${fmt(mixPick.aft, 3)} 1/ft</b>.</p>` : ''}
      <p class="mut">The closest-match score compares log D<sub>60</sub>, log D<sub>10</sub> and silt content with each representative soil. It's a starting point. The Guide leaves the final choice to professional judgement.</p>
    </div></div>
    ${tbl('glacial', 'Glacially consolidated soils used for calibration', 'Qvt is glacial till and Qva is advance outwash. D<sub>60</sub> and D<sub>10</sub> are the grain diameters at 60% and 10% passing on the grain-size curve.')}
    ${tbl('normal', 'Normally consolidated soils used for calibration', 'α* in 1/ft is the 1/m value × 0.305, as used throughout the workbook, so it can differ slightly from the rounded values printed in the Guide.')}
  </section>`;
}

// ---------- USCS classification (ASTM D2487 criteria) ----------
const USCS_NAMES = { GW: 'Well-graded gravel', GP: 'Poorly graded gravel', GM: 'Silty gravel', GC: 'Clayey gravel', 'GC-GM': 'Silty, clayey gravel',
  'GW-GM': 'Well-graded gravel with silt', 'GW-GC': 'Well-graded gravel with clay', 'GP-GM': 'Poorly graded gravel with silt', 'GP-GC': 'Poorly graded gravel with clay',
  SW: 'Well-graded sand', SP: 'Poorly graded sand', SM: 'Silty sand', SC: 'Clayey sand', 'SC-SM': 'Silty, clayey sand',
  'SW-SM': 'Well-graded sand with silt', 'SW-SC': 'Well-graded sand with clay', 'SP-SM': 'Poorly graded sand with silt', 'SP-SC': 'Poorly graded sand with clay',
  ML: 'Silt', CL: 'Lean clay', 'CL-ML': 'Silty clay', OL: 'Organic silt or clay (low LL)', MH: 'Elastic silt', CH: 'Fat clay', OH: 'Organic silt or clay (high LL)', Pt: 'Peat' };
function fineType(LL, PI, organic) {
  const aLine = 0.73 * (LL - 20);
  if (organic) return LL < 50 ? 'OL' : 'OH';
  if (LL < 50) { if (PI > 7 && PI >= aLine) return 'CL'; if (PI >= 4 && PI >= aLine) return 'CL-ML'; return 'ML'; }
  return PI >= aLine ? 'CH' : 'MH';
}
function classifyUSCS(q) {
  const steps = [], n = v => v === '' || v === null || v === undefined ? NaN : +v;
  const yes = v => v === true || v === 'yes';
  if (yes(q.peat)) return { sym: 'Pt', steps: ['Highly organic soil (peat): Pt.'] };
  const fines = n(q.fines), p4 = n(q.p4);
  if (isNaN(fines)) return null;
  if (fines >= 50) {
    const LL = n(q.ll), PI = n(q.pi);
    steps.push(`${fmt(fines)}% passes the No. 200 sieve, which is 50% or more, so it is a <b>fine-grained</b> soil.`);
    if (isNaN(LL) || isNaN(PI)) return { sym: null, steps: steps.concat('Enter the liquid limit and plasticity index to classify it.') };
    const sym = fineType(LL, PI, yes(q.organic));
    steps.push(`Liquid limit ${fmt(LL)} is ${LL < 50 ? 'below 50 (L)' : '50 or more (H)'}. PI ${fmt(PI)} is ${PI >= 0.73 * (LL - 20) ? 'on or above' : 'below'} the A-line (PI = ${fmt(0.73 * (LL - 20))})${yes(q.organic) ? ', and the soil is organic' : ''}.`);
    return { sym, steps };
  }
  steps.push(`${fmt(fines)}% passes the No. 200 sieve, which is under 50%, so it is a <b>coarse-grained</b> soil.`);
  if (isNaN(p4)) return { sym: null, steps: steps.concat('Enter the percent passing the No. 4 sieve.') };
  const gravel = 100 - p4, sand = p4 - fines, G = gravel > sand ? 'G' : 'S';
  steps.push(`Gravel (retained on No. 4) is ${fmt(gravel)}% and sand is ${fmt(sand)}%. ${G === 'G' ? 'More than half the coarse fraction is gravel, so it is a <b>gravel (G)</b>.' : 'At least half the coarse fraction is sand, so it is a <b>sand (S)</b>.'}`);
  const d10 = n(q.d10), d30 = n(q.d30), d60 = n(q.d60);
  const haveD = d10 > 0 && d30 > 0 && d60 > 0;
  const Cu = haveD ? d60 / d10 : NaN, Cc = haveD ? d30 * d30 / (d10 * d60) : NaN;
  const cuMin = G === 'G' ? 4 : 6, wellGraded = haveD && Cu >= cuMin && Cc >= 1 && Cc <= 3;
  const grade = () => {
    if (!haveD) return null;
    steps.push(`C<sub>u</sub> = D<sub>60</sub>/D<sub>10</sub> = ${fmt(Cu)} and C<sub>c</sub> = D<sub>30</sub>²/(D<sub>10</sub>·D<sub>60</sub>) = ${fmt(Cc)}. ${wellGraded ? `That meets C<sub>u</sub> ≥ ${cuMin} and C<sub>c</sub> 1 to 3, so it is <b>well graded (W)</b>.` : `That doesn't meet C<sub>u</sub> ≥ ${cuMin} with C<sub>c</sub> 1 to 3, so it is <b>poorly graded (P)</b>.`}`);
    return wellGraded ? 'W' : 'P';
  };
  const F = q.fineKind === 'clay' ? 'C' : q.fineKind === 'both' ? 'CM' : 'M';
  if (fines < 5) {
    steps.push(`Fines are under 5%, so the symbol depends only on grading.`);
    const g = grade(); if (!g) return { sym: null, steps: steps.concat('Enter D<sub>10</sub>, D<sub>30</sub> and D<sub>60</sub> to check grading.') };
    return { sym: G + g, steps, Cu, Cc };
  }
  if (fines <= 12) {
    steps.push(`Fines are 5–12%, so it gets a dual symbol: grading plus the type of fines (${F === 'C' ? 'clay, C' : 'silt, M'}).`);
    const g = grade(); if (!g) return { sym: null, steps: steps.concat('Enter D<sub>10</sub>, D<sub>30</sub> and D<sub>60</sub> to check grading.') };
    return { sym: `${G}${g}-${G}${F === 'C' ? 'C' : 'M'}`, steps, Cu, Cc };
  }
  steps.push(`Fines are more than 12%, so the symbol depends on the type of fines: ${F === 'C' ? 'clayey fines (above the A-line, PI > 7) give C' : F === 'CM' ? 'silty clay fines (PI 4 to 7, above the A-line) give a C-M dual symbol' : 'silty fines (below the A-line or PI < 4) give M'}.`);
  return { sym: F === 'CM' ? `${G}C-${G}M` : G + F, steps, Cu, Cc };
}
function ensureUscsq() { S.uscsq = S.uscsq || { fines: 8, p4: 96, d10: 0.09, d30: 0.18, d60: 0.32, fineKind: 'silt', ll: '', pi: '', organic: false, peat: false }; return S.uscsq; }
// The soil type page uses D60, D10 and silt content (% passing No. 200) from the USCS page
function sorpQ() { const u = ensureUscsq(); S.sorp = S.sorp || { group: 'glacial', mix: [] }; return { group: S.sorp.group, d60: u.d60, d10: u.d10, silt: u.fines }; }
function renderUSCS() {
  ensureUscsq();
  const q = S.uscsq, r = classifyUSCS(q), K = 'uscsq.';
  const inApp = r && r.sym && E.USCS.includes(r.sym);
  const testOpts = S.tests.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join('');
  const nearest = r && r.sym && !inApp ? (/^(G|S)/.test(r.sym) && +q.fines > 12 ? `The Guide's shape factor tables (Tables 3 and 4) only list GW, GP, GW-GM, GP-GM, GM, SW, SP, SW-SM, SP-SM and SM. For a soil with more than 12% fines, the nearest group is "sand and gravel with more than 12% silt" (SM, GM). Use judgement.` : `The Guide's shape factor tables only cover sands and gravels (GW, GP, GW-GM, GP-GM, GM, SW, SP, SW-SM, SP-SM, SM). This soil isn't covered.`) : '';
  const result = !r ? '<p class="mut">Enter the percent passing the No. 200 sieve to start.</p>' : `
    ${r.sym ? `<div class="o big"><span>USCS class</span><b>${r.sym}</b></div><p class="sym">${esc(USCS_NAMES[r.sym] || '')}</p>` : ''}
    <ol class="rk">${r.steps.map(x => `<li>${x}</li>`).join('')}</ol>
    ${inApp && S.tests.length ? `<div class="btns"><select id="uscs-test" aria-label="Test to apply to">${testOpts}</select><button data-act="apply-uscs">Use for this test</button></div>` : ''}
    ${nearest ? `<ul class="warn"><li>${nearest}</li></ul>` : ''}`;
  const fine = +q.fines >= 50;
  const ref = [
    ['Coarse-grained: less than 50% passes No. 200 (0.075 mm)', 'Gravels (G): more than half of coarse fraction retained on No. 4 (4.75 mm)', 'Clean gravel, fines < 5%', [['GW', 'Well-graded gravel, gravel-sand mixtures', 'C<sub>u</sub> ≥ 4 and 1 ≤ C<sub>c</sub> ≤ 3'], ['GP', 'Poorly graded gravel, gravel-sand mixtures', 'Doesn\'t meet the GW requirements']]],
    ['', '', 'Gravel with fines, > 12%', [['GM', 'Silty gravel, gravel-sand-silt mixtures', 'Fines below A-line or PI < 4'], ['GC', 'Clayey gravel, gravel-sand-clay mixtures', 'Fines above A-line and PI > 7']]],
    ['', 'Sands (S): half or more of coarse fraction passes No. 4', 'Clean sand, fines < 5%', [['SW', 'Well-graded sand, gravelly sand', 'C<sub>u</sub> ≥ 6 and 1 ≤ C<sub>c</sub> ≤ 3'], ['SP', 'Poorly graded sand, gravelly sand', 'Doesn\'t meet the SW requirements']]],
    ['', '', 'Sand with fines, > 12%', [['SM', 'Silty sand, sand-silt mixtures', 'Fines below A-line or PI < 4'], ['SC', 'Clayey sand, sand-clay mixtures', 'Fines above A-line and PI > 7']]],
    ['Fine-grained: 50% or more passes No. 200', 'Silts and clays, liquid limit < 50 (L)', '', [['ML', 'Inorganic silt, very fine sand, rock flour, clayey silt', 'Below A-line or PI < 4'], ['CL', 'Inorganic clay of low to medium plasticity, gravelly, sandy or silty clay', 'Above A-line and PI > 7'], ['OL', 'Organic silt and organic silty clay', 'Organic']]],
    ['', 'Silts and clays, liquid limit ≥ 50 (H)', '', [['MH', 'Inorganic elastic silt, micaceous silt', 'Below A-line'], ['CH', 'Inorganic fat clay', 'Above A-line'], ['OH', 'Organic clay and silt', 'Organic']]],
    ['Highly organic soils', '', '', [['Pt', 'Peat and other highly organic soils', 'Identified visually']]],
  ];
  const refRows = ref.map(([a, b, c, list]) => list.map(([sym, desc, lab], k) => `<tr><td>${k === 0 ? a : ''}</td><td>${k === 0 ? b : ''}</td><td>${k === 0 ? c : ''}</td><td><b>${sym}</b></td><td>${desc}</td><td>${lab}</td></tr>`).join('')).join('');
  return `<section class="main solo"><div class="th"><div><h2>Determining the USCS class</h2>
    <p class="mut">The Unified Soil Classification System (USCS) class of the tested interval sets the shape factor parameters Z<sub>1</sub>, Z<sub>2</sub> and Z<sub>3</sub>. Criteria follow ASTM D2487.</p></div></div>
    <div class="cols">
    <div class="panel"><h3>How to classify a soil</h3>
      <ol>
      <li><b>Coarse or fine?</b> If less than 50% passes the No. 200 sieve (0.075 mm), the soil is coarse-grained. Otherwise it is fine-grained.</li>
      <li><b>Gravel or sand?</b> For coarse soils, it is a gravel (G) if more than half the coarse fraction is retained on the No. 4 sieve (4.75 mm). Otherwise it is a sand (S).</li>
      <li><b>How much fines?</b> Under 5% fines: classify by grading alone (W or P). 5–12% fines: use a dual symbol such as SP-SM. More than 12% fines: classify by the type of fines (M or C).</li>
      <li><b>Grading.</b> From the grain-size curve, C<sub>u</sub> = D<sub>60</sub>/D<sub>10</sub> and C<sub>c</sub> = D<sub>30</sub>²/(D<sub>10</sub> × D<sub>60</sub>). Gravels are well graded (W) when C<sub>u</sub> ≥ 4 and sands when C<sub>u</sub> ≥ 6, in both cases with C<sub>c</sub> between 1 and 3. Otherwise they are poorly graded (P).</li>
      <li><b>Type of fines.</b> Fines plotting below the A-line on the plasticity chart, or with PI < 4, are silt (M). Fines above the A-line with PI > 7 are clay (C). The A-line is PI = 0.73 × (LL − 20).</li>
      <li><b>Fine-grained soils.</b> Use the liquid limit (below 50 is L, 50 or more is H) and the plasticity chart: C above the A-line, M below it, O if organic.</li></ol>
      <p class="mut">The Guide's shape factor tables split soils at 12% silt. GM and SM (more than 12% silt) use one set of Z parameters, and GW, GP, GW-GM, GP-GM, SW, SP, SW-SM and SP-SM use the other.</p>
    </div>
    <div class="panel wide"><h3>Classify a sample</h3>
      ${row('Passing No. 200 sieve (fines)', inp(K + 'fines', q.fines), '%')}
      ${fine ? row('Liquid limit, LL', inp(K + 'll', q.ll), '') + row('Plasticity index, PI', inp(K + 'pi', q.pi), '') + row('Organic?', sel(K + 'organic', q.organic === true || q.organic === 'yes' ? 'yes' : 'no', [['no', 'No'], ['yes', 'Yes']]), '')
        : row('Passing No. 4 sieve', inp(K + 'p4', q.p4), '%') + row('D<sub>10</sub>', inp(K + 'd10', q.d10), 'mm') + row('D<sub>30</sub>', inp(K + 'd30', q.d30), 'mm') + row('D<sub>60</sub>', inp(K + 'd60', q.d60), 'mm') + row('Type of fines', sel(K + 'fineKind', q.fineKind, [['silt', 'Silty (below A-line or PI < 4)'], ['clay', 'Clayey (above A-line, PI > 7)'], ['both', 'Silty clay (PI 4 to 7, above A-line)']]), '', 'only matters above 5% fines')}
      ${row('Highly organic (peat)?', sel(K + 'peat', q.peat === true || q.peat === 'yes' ? 'yes' : 'no', [['no', 'No'], ['yes', 'Yes']]), '')}
      ${result}
    </div></div>
    <div class="panel"><h3>USCS reference table</h3><div class="scroll"><table class="ref"><tr><th>Major division</th><th></th><th></th><th>Symbol</th><th>Description</th><th>Laboratory criteria</th></tr>${refRows}</table></div>
      <p class="mut">5–12% fines take dual symbols, for example GW-GM or SP-SM. The grading limits shown here are the ASTM D2487 values.</p></div>
  </section>`;
}

function renderReference() {
  const z = (n, set) => `<tr><td>${n}</td>${set.map(s => `<td>${s.join(' / ')}</td>`).join('')}</tr>`;
  return `<section class="main solo"><h2>Lookup Tables</h2>
  <div class="cols">
  <div class="panel"><h3>Shape factor fitting parameters: Z<sub>1</sub> / Z<sub>2</sub> / Z<sub>3</sub></h3><div class="scroll"><table><tr><th></th><th>≤12% silt</th><th>&gt;12% silt</th></tr>
    ${z('Uncased, H/r<sub>e</sub> ≤ 20', E.ZSETS.uncasedLow)}${z('Uncased, H/r<sub>e</sub> &gt; 20', E.ZSETS.uncasedHigh)}${z('Cased, L/r<sub>e</sub> ≤ 20', E.ZSETS.casedLow)}${z('Cased, L/r<sub>e</sub> &gt; 20', E.ZSETS.casedHigh)}</table></div>
    <p class="mut">Uncased (USSBP) when H/L ≤ 1.2, cased (CSSBP) above. C = [ (H/r<sub>e</sub>) / (Z<sub>1</sub> + Z<sub>2</sub>·H/r<sub>e</sub>) ]<sup>Z<sub>3</sub></sup>.</p></div>
  <div class="panel"><h3>Soil sorption number α* and recharge correction factor (CF<sub>r</sub>)</h3><div class="scroll"><table class="num sorp"><tr><th rowspan="2">Soil</th><th rowspan="2">α* (1/m)</th><th rowspan="2">α* (1/ft)</th><th colspan="3" class="grp">CF<sub>r</sub></th></tr><tr><th>H/r<sub>e</sub> &lt; 0.3</th><th>H/r<sub>e</sub> 0.3–3</th><th>H/r<sub>e</sub> &gt; 3</th></tr>
    ${E.SOILS.map(s => `<tr><td>${s[1]}</td><td>${s[2]}</td><td>${fmt(s[2] * 0.305)}</td>${s[3].map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</table></div></div>
  <div class="panel clog"><h3>Clogging and facility lookups</h3><div class="scroll"><table><tr><th>Facility type</th><th>Treated as</th></tr>${E.FACILITIES.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join('')}</table>
    <table class="num"><tr><th>Predominant surface draining to facility</th><th>CLOG<sub>load</sub></th></tr>${E.SURFACES.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join('')}</table>
    <table class="num"><tr><th>Pre-treatment</th><th>CLOG<sub>pre</sub></th></tr>${E.PRETREAT.map(f => `<tr><td>${f[0]}</td><td>${f[1]}</td></tr>`).join('')}</table></div></div>
  <div class="panel" id="formulas"><h3>Changes from the Jan 14 2026 workbook</h3>
    <p>These corrections are applied here and in the corrected workbook copy, so results can differ slightly from the original file.</p>
    <ol><li><b>π at full precision.</b> The workbook used 3.14 for π.</li>
    <li><b>K<sub>d</sub> includes CF<sub>f</sub>.</b> Correction Factors B41 left out CF<sub>f</sub>. Guide Eq. 6 includes it.</li>
    <li><b>M<sub>size</sub> is 0.9 for 2,000–5,000 ft²</b>, as in Guide Table 6. The workbook used 0.95.</li>
    <li><b>M<sub>test</sub> on well tests checks 10%.</b> The Well Test sheet compared with −10%, so a 5–10% change gave 0.9 in place of 0.95.</li>
    <li><b>Pit test volume.</b> The Pit Test sheet summed volume over rows 5–103 only. This app sums the whole test window. It is for information only.</li></ol>
    <p class="mut">Based on Infiltration Guide, Near-Term Action 2018-0827, by Kindred Hydro, Inc.</p></div>
  </div></section>`;
}

// ---------- Charts ----------
function axisTicks(lo, hi, n) {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0);
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function drawTestChart() {
  const s = $('#tchart'); if (!s) return;
  const t = S.tests.find(x => x.id === S.ui.test) || S.tests[0]; if (!t) return;
  const an = t.ans.find(a => a.id === S.ui.an[t.id]) || t.ans[0];
  const rows = E.prepRows(E.parseData(t.data).rows, +t.p.corr || 0);
  const W = s.clientWidth, H = s.clientHeight;
  if (!rows.length) { s.innerHTML = `<div class="empty">Paste transducer and flow data below to see the test.</div>`; return; }
  const m = { l: 56, r: 56, t: 32, b: 42 }, ph = H - m.t - m.b;
  const t0 = rows[0].t, t1 = rows[rows.length - 1].t || 1;
  const C = t.chart || {}, num = v => v === '' || v === null || v === undefined || isNaN(+v) ? null : +v;
  // Auto scales, overridden by any axis limits the user enters
  let hmin = num(C.hmin) ?? Math.min(0, ...rows.map(r => r.eh));
  let hmax = num(C.hmax) ?? (Math.max(...rows.map(r => r.eh)) * 1.08 || 1);
  let fmin = num(C.fmin) ?? 0;
  let fmax = num(C.fmax) ?? (Math.max(...rows.map(r => r.flow || 0)) * 1.1 || 1);
  if (hmax <= hmin) hmax = hmin + 1;
  if (fmax <= fmin) fmax = fmin + 1;
  const x = v => m.l + (v - t0) / (t1 - t0) * (W - m.l - m.r);
  const yh = v => m.t + ph - (v - hmin) / (hmax - hmin) * ph;
  const yf = v => m.t + ph - (v - fmin) / (fmax - fmin) * ph;
  let cur = '';
  rows.forEach(r => { cur += (cur ? 'L' : 'M') + `${x(r.t).toFixed(1)},${yh(r.eh).toFixed(1)}`; });
  let fl = '';
  rows.forEach((r, k) => { const v = r.flow ?? 0; fl += k ? `H${x(r.t).toFixed(1)}V${yf(v).toFixed(1)}` : `M${x(r.t).toFixed(1)},${yf(v).toFixed(1)}`; });
  const narrow = W < 520;
  const xt = axisTicks(t0, t1, narrow ? 4 : 8), ht = axisTicks(hmin, hmax, 5), ft = axisTicks(fmin, fmax, 5);
  const ss = an ? an.ss : null;
  const band = ss !== null ? `<rect x="${x(Math.max(t0, ss - 60))}" y="${m.t}" width="${Math.max(0, x(ss) - x(Math.max(t0, ss - 60)))}" height="${ph}" class="band"/>
    <line x1="${x(ss)}" x2="${x(ss)}" y1="${m.t}" y2="${H - m.b}" class="ssl"/><text x="${x(ss) > W - 150 ? x(ss) - 6 : x(ss) + 6}" y="${m.t + 14}" class="lbl" text-anchor="${x(ss) > W - 150 ? 'end' : 'start'}">Steady state ${ss} min</text>` : '';
  const spans = t.ans.map(a => a.start != null && a.start !== '' ? `<line x1="${x(+a.start)}" x2="${x(+a.start)}" y1="${m.t}" y2="${H - m.b}" class="st"/>` : '').join('');
  s.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><clipPath id="plotclip"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${ph}"/></clipPath></defs>
    ${ht.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${yh(v)}" y2="${yh(v)}" class="gl"/><text x="${m.l - 6}" y="${yh(v) + 4}" class="tk hdt" text-anchor="end">${fmt(v)}</text>`).join('')}
    ${ft.map(v => `<line x1="${W - m.r}" x2="${W - m.r + 4}" y1="${yf(v)}" y2="${yf(v)}" class="flr"/><text x="${W - m.r + 7}" y="${yf(v) + 4}" class="tk flt">${fmt(v)}</text>`).join('')}
    <line x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${H - m.b}" class="ax hdax"/><line x1="${W - m.r}" x2="${W - m.r}" y1="${m.t}" y2="${H - m.b}" class="ax flax"/>
    ${xt.map(v => `<text x="${x(v)}" y="${H - m.b + 18}" class="tk" text-anchor="middle">${fmt(v)}</text>`).join('')}
    <text x="${(W + m.l - m.r) / 2}" y="${H - 2}" class="tk" text-anchor="middle">Elapsed time (min)</text>
    <text x="${m.l}" y="${m.t - 14}" class="lbl hdt" text-anchor="middle">Head (ft)</text><text x="${W - m.r}" y="${m.t - 14}" class="lbl flt" text-anchor="middle">Flow (gpm)</text>
    ${band}${spans}
    <g clip-path="url(#plotclip)"><path d="${fl}" class="flr"/><path d="${cur}" class="hd"/></g>
    <rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${ph}" fill="transparent" id="hit"/></svg>`;
  s.querySelector('#hit').addEventListener('click', ev => {
    const b = s.getBoundingClientRect(), v = t0 + (ev.clientX - b.left - m.l) / (W - m.l - m.r) * (t1 - t0);
    const near = rows.reduce((a, r) => Math.abs(r.t - v) < Math.abs(a.t - v) ? r : a, rows[0]);
    an.ss = near.t; commit(true);
  });
}
function niceUp(v) { const mag = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= v * (1 - 1e-9)); }
function drawRating() {
  const s = $('#rchart'); if (!s) return;
  const f = S.facs.find(x => x.id === S.ui.fac) || S.facs[0]; if (!f) return;
  const r = facResolved(f).r, hz = f.type === 'horizontal';
  const W = s.clientWidth, H = s.clientHeight, m = { l: 56, r: hz ? 56 : 20, t: 22, b: 34 }, ph = H - m.t - m.b;
  const pts = r.rows, Hm = +f.Hmax || 1;
  const C = f.chart || {}, num = v => v === '' || v === null || v === undefined || isNaN(+v) ? null : +v;
  // Q axis: automatic unless the user entered limits
  const qauto = Math.max(...pts.map(p => p.gpm)) * 1.1 || 1;
  let qmin = num(C.qmin) ?? 0, qmax = num(C.qmax) ?? qauto;
  if (qmax <= qmin) qmax = qmin + 1;
  const yt = axisTicks(qmin, qmax, 4);
  // Infiltration rate axis: by default lined up with the Q gridlines
  let imin, imax, it;
  if (hz) {
    if (num(C.imin) === null && num(C.imax) === null && qmin === 0) {
      const qstep = yt[1] - yt[0] || qmax, nGrid = qmax / qstep;
      const istep = niceUp((Math.max(...pts.map(p => p.I)) * 1.05 || 1) / nGrid);
      imin = 0; imax = istep * nGrid; it = yt.map(q => q / qstep * istep);
    } else {
      imin = num(C.imin) ?? 0; imax = num(C.imax) ?? (Math.max(...pts.map(p => p.I)) * 1.1 || 1);
      if (imax <= imin) imax = imin + 1;
      it = axisTicks(imin, imax, 4);
    }
  }
  const x = v => m.l + v / Hm * (W - m.l - m.r), y = v => m.t + ph - (v - qmin) / (qmax - qmin) * ph;
  const yi = v => m.t + ph - (v - imin) / (imax - imin) * ph;
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.H).toFixed(1)},${y(p.gpm).toFixed(1)}`).join('');
  const iline = hz ? pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.H).toFixed(1)},${yi(p.I).toFixed(1)}`).join('') : '';
  const xt = axisTicks(0, Hm, W < 520 ? 3 : 6);
  const firstCased = !hz && pts.find(p => p.method === 'Cased');
  const shade = firstCased ? `<rect x="${x(firstCased.H - Hm / 40)}" y="${m.t}" width="${x(Hm) - x(firstCased.H - Hm / 40)}" height="${ph}" class="band"/><text x="${x(firstCased.H - Hm / 40) + 6}" y="${m.t + 14}" class="lbl">Cased</text>` : '';
  const d = hz ? r.design : null;
  const dIn = d && d.gpm >= qmin && d.gpm <= qmax;
  s.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><clipPath id="rclip"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${ph}"/></clipPath></defs>${shade}
    ${yt.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${m.l - 6}" y="${y(v) + 4}" class="tk" text-anchor="end">${fmt(v)}</text>`).join('')}
    ${xt.map(v => `<text x="${x(v)}" y="${H - m.b + 18}" class="tk" text-anchor="middle">${fmt(v)}</text>`).join('')}
    <text x="${(W + m.l - m.r) / 2}" y="${H - 2}" class="tk" text-anchor="middle">Ponding depth (ft)</text>
    <text x="${m.l}" y="${m.t - 8}" class="lbl hdt">Q (gpm)</text>
    ${hz ? `${it.map(v => `<text x="${W - m.r + 6}" y="${yi(v) + 4}" class="tk flt">${in2(v)}</text>`).join('')}<text x="${W - m.r}" y="${m.t - 8}" class="lbl flt" text-anchor="end">Infiltration rate (in/hr)</text>` : ''}
    <g clip-path="url(#rclip)">${hz ? `<path d="${iline}" class="flr"/>` : ''}<path d="${line}" class="hd"/>
    ${dIn ? `<circle cx="${x(d.H)}" cy="${y(d.gpm)}" r="5" class="dot"/>` : ''}</g>
    ${dIn ? `<text x="${x(d.H) + 8}" y="${Math.max(m.t + 12, y(d.gpm) - 10)}" class="lbl">Design: ${in2(d.I)} in/hr</text>` : ''}
  </svg>`;
}

// ---------- Render ----------
function render() {
  const v = view();
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + v));
  $('#pname').value = S.name;
  const a = document.activeElement, id = a && a.id, ss = a && a.selectionStart, se = a && a.selectionEnd, raw = a && a.hasAttribute && a.hasAttribute('data-num') ? a.value : null;
  $('#view').innerHTML = { tests: renderTests, site: renderSite, kd: renderKd, capacity: renderCapacity, mounding: renderMounding, reference: renderReference, sorption: renderSorption, uscs: renderUSCS }[v]();
  if (id) { const e = document.getElementById(id); if (e && e !== a) { if (raw !== null) e.value = raw; e.focus(); try { if (ss !== null && e.setSelectionRange) e.setSelectionRange(ss, se); } catch (er) {} } }
  drawTestChart(); drawRating();
}
function commit(rerender) { save(); if (rerender) render(); }

function setPath(path, val) {
  const ks = path.split('.'); let o = S;
  for (let k = 0; k < ks.length - 1; k++) o = o[ks[k]];
  const last = ks[ks.length - 1], old = o[last];
  o[last] = val;
}

// ---------- Files ----------
async function download(filename, data, type) {
  try {
    if (window.claude && window.claude.use) {
      const d = await window.claude.use('downloads');
      if (d) { await d.save({ filename, data }); return toast('Saved ' + filename); }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { toast('The download was not saved.'); }
}
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(what + ' copied. Paste it into Excel or your model.'); } catch (e) { toast('Copy was blocked by the browser.'); }
}
let tt; function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }
const slug = s => (s || 'project').replace(/[^\w\-]+/g, '_').slice(0, 60);

function ratingTSV(f, sep = '\t') {
  const r = facResolved(f).r;
  if (f.type === 'horizontal') return ['Ponding depth (ft)', 'Area (ft2)', 'Q (cfs)', 'Q (gpm)', 'Infiltration rate (in/hr)'].join(sep) + '\n' + r.rows.map(x => [x.H, x.A, x.Q, x.gpm, x.I].map((v, k) => k === 3 ? v.toFixed(1) : +v.toPrecision(6)).join(sep)).join('\n');
  return ['Ponding depth (ft)', 'Method', 'Q (cfs)', 'Q (gpm)'].join(sep) + '\n' + r.rows.map(x => [+x.H.toPrecision(6), x.method, +x.Q.toPrecision(6), x.gpm.toFixed(1)].join(sep)).join('\n');
}
function report() {
  const tr = (l, v) => `<tr><td>${l}</td><td>${v}</td></tr>`;
  const tests = S.tests.map(t => `<h2>${esc(t.name)} <small>${t.type === 'pit' ? 'Test pit' : 'Test well'} · ${esc(t.date)}</small></h2><table>${t.ans.map(a => { const r = resultFor(t, a); return r.err ? tr(esc(a.label), esc(r.err)) : tr(esc(a.label), `SS ${a.ss} min · H ${fmt(r.H)} ft · Q ${in1(r.Qgpm)} gpm · ${r.method} · C ${fmt(r.C)} · α* ${fmt(r.a)} 1/ft · <b>Kb ${fmt(r.Kb)} ft/d</b> · Mtest ${fmt(r.Mtest)} · Msoil ${fmt(r.Msoil)}`); }).join('')}</table>${(() => { const rows = SITE_FIELDS.filter(f => f[2] !== 'date' && f[2] !== 'kb' && String(siteValue(t, f[0])).trim()); return rows.length ? `<h3>Drywell information</h3><table>${rows.map(f => tr(esc(f[1]), esc(siteValue(t, f[0])))).join('')}</table>` : ''; })()}${t.notes ? `<h3>Description of test, including challenges and observations</h3><p>${esc(t.notes)}</p>` : ''}${t.discussion ? `<h3>Discussion of results</h3><p>${esc(t.discussion)}</p>` : ''}`).join('');
  const opts = S.opts.map(o => { const x = optResolved(o), c = x.c; return tr(esc(o.label), `Kb ${fmt(x.o.Kb)} · CFf ${fmt(c.CFf)} · CFr ${fmt(c.CFr)} · CFu ${fmt(c.CFu)} · CFw ${fmt(c.CFw)} · CFm ${c.CFm === null ? 'MA' : fmt(c.CFm)} · CFc ${fmt(c.CFc)} · <b>Kd ${fmt(c.Kd)} ft/d (${in2(c.Kd * 12 / 24)} in/hr)</b>`); }).join('');
  const facs = S.facs.map(f => { const R = facResolved(f); return `<h3>${esc(f.name)}</h3><p>Kd ${fmt(R.f.Kd)} ft/d · Hmax ${fmt(+f.Hmax)} ft${f.type === 'horizontal' ? ` · <b>design rate ${in2(R.r.design.I)} in/hr</b>` : ''} · max Q ${fmt(R.r.maxQ, 4)} cfs (${in1(R.r.maxQ * 448.8)} gpm)</p><pre>${esc(ratingTSV(f, '  |  '))}</pre>`; }).join('');
  const mr = E.mounding(S.mound);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(S.name)} infiltration summary</title><link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&family=Playfair+Display&display=swap" rel="stylesheet"><style>body{font:14px/1.55 'Open Sans',Arial,sans-serif;max-width:800px;margin:32px auto;padding:0 16px;color:#1b1b1b}table{border-collapse:collapse;width:100%}td{border-top:1px solid #dcdfea;padding:6px;vertical-align:top}h1,h2{font-family:'Playfair Display',Georgia,serif;font-weight:400;color:#283878}h1{font-size:28px}h2{font-size:20px;margin-top:28px;border-bottom:2px solid #283878;padding-bottom:4px}h3{color:#283878}small{color:#595959;font-weight:normal}pre{font-size:12px;background:#f2f3fb;padding:8px;overflow:auto}.kh{display:flex;align-items:center;justify-content:space-between;border-bottom:4px solid #283878;padding-bottom:10px;margin-bottom:12px}.kh img{height:40px;display:block}.lg em{display:none;font:700 19px/1 'Open Sans',Arial,sans-serif;font-style:normal;border:3px solid #002e5e}.lg em b{color:#00943d;padding:7px}.lg em i{font-style:normal;color:#fff;background:#002e5e;padding:7px}.lg.no img{display:none}.lg.no em{display:inline-flex}.kh>span:last-child{font-size:11px;text-transform:uppercase;letter-spacing:.125em;color:#283878}.kf{margin-top:36px;border-top:1px solid #dcdfea;padding-top:12px;text-align:center;font-size:11px;text-transform:uppercase;letter-spacing:.083em;color:#595959}</style></head><body><div class="kh"><span class="lg"><img src="__LOGO__" alt="Kindred Hydro" onerror="this.parentNode.className='lg no'"><em><b>Kindred</b><i>Hydro</i></em></span><span>Hydrogeologic consulting</span></div>
  <h1>${esc(S.name)}</h1><p>Infiltration calculation summary · ${new Date().toLocaleDateString()}</p>
  <h2>Field tests (Kb)</h2>${tests}<h2>Design hydraulic conductivity (Kd)</h2><table>${opts}</table><h2>Facility capacity</h2>${facs}
  <h2>Mounding screening</h2><table>${tr('Could mounding limit capacity?', mr.capacity)}${tr('Impact location close enough to be a concern?', mr.close)}${tr('Mounding analysis required for impacts?', mr.impacts + ` (FLUXΔ ${pct(mr.delta)})`)}</table><div class="kf">Prepared with the Kindred Hydro Stormwater Infiltration Workbook · kindredhydro.com</div></body></html>`;
  download(slug(S.name) + '-summary.html', html, 'text/html');
}

// ---------- Events ----------
document.addEventListener('input', e => {
  if (e.target.dataset && e.target.dataset.imp && pendingImport) { const [k, f] = e.target.dataset.imp.split('.'); if (f === 'name') pendingImport.sheets[+k].name = e.target.value; return; }
  const b = e.target.dataset && e.target.dataset.b; if (!b) return;
  if (e.target.hasAttribute('data-lazy')) { setPath(b, e.target.value); save(); return; }
  const isNum = e.target.hasAttribute('data-num');
  if (isNum) {
    // Keep the typed text as is (e.g. "6.", "0.0", "-") and only update results once it parses as a number.
    const raw = e.target.value.trim().replace(/,/g, '');
    if (raw === '') setPath(b, /\.(end|start)$/.test(b) ? null : '');
    else if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(raw)) setPath(b, Number(raw));
    else return;
    return commit(true);
  }
  setPath(b, e.target.value);
  commit(e.target.tagName === 'SELECT' || /\.(src)$/.test(b));
});
document.addEventListener('change', e => {
  if (e.target.hasAttribute && e.target.hasAttribute('data-lazy')) { setPath(e.target.dataset.b, e.target.hasAttribute('data-date') ? usDate(e.target.value) : e.target.value); save(); setTimeout(render, 0); }
  else if (e.target.dataset && e.target.dataset.b && e.target.type === 'text' && !e.target.hasAttribute('data-num')) { save(); setTimeout(render, 0); }
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, t = S.tests.find(x => x.id === S.ui.test) || S.tests[0];
  if (act === 'pick-an' && (e.target.closest('input,button,select'))) return;
  if (act === 'pick-test') { S.ui.test = el.dataset.id; }
  else if (act === 'pick-an') { S.ui.an[t.id] = el.dataset.id; }
  else if (act === 'add-test') {
    const id = uid(), pit = el.dataset.type === 'pit';
    S.tests.push({ id, type: el.dataset.type, name: pit ? `TP-${S.tests.length + 1}` : `B-${S.tests.length + 1}`, date: usDate(new Date().toISOString().slice(0, 10)), data: '',
      p: defaultP(el.dataset.type),
      ans: [{ id: 'a1', label: 'Steady-state test', ss: 360, start: 0, end: null }], notes: '', discussion: '' });
    S.ui.test = id; S.ui.an[id] = 'a1'; const cur = S.tests.find(x => x.id === id); const prev = S.tests[S.tests.length - 2]; cur.dw = (prev && prev.dw) || '';
  }
  else if (act === 'del-test') { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Click again to delete'; return; } S.tests = S.tests.filter(x => x !== t); S.ui.test = S.tests[0]?.id; }
  else if (act === 'do-import') {
    let last = null;
    for (const s of pendingImport.sheets.filter(s => s.include && s.n)) {
      let name = (s.name || s.sheet).trim(), k = 2; const base = name;
      while (S.tests.some(t => t.name === name)) name = `${base} (${k++})`;
      const id = uid();
      S.tests.push({ id, type: s.type, name, date: s.date, data: s.data, p: defaultP(s.type), ans: [{ id: 'a1', label: 'Steady-state test', ss: s.ss, start: s.start, end: null }], notes: '', discussion: '' });
      S.ui.an[id] = 'a1'; last = last || id;
    }
    const n = pendingImport.sheets.filter(s => s.include && s.n).length;
    pendingImport = null; if (last) S.ui.test = last; toast(`Imported ${n} test${n === 1 ? '' : 's'}. Enter the test characteristics for each.`);
  }
  else if (act === 'cancel-import') { pendingImport = null; }
  else if (act === 'apply-uscs') { const r = classifyUSCS(S.uscsq), tt = S.tests[+$('#uscs-test').value]; if (r && r.sym && tt) { tt.p.uscs = r.sym; S.ui.test = tt.id; toast(`${tt.name} USCS class set to ${r.sym}`); location.hash = 'tests'; } }
  else if (act === 'apply-sorp') { const m = sorptionMatch(sorpQ()), ti = +$('#sorp-test').value, tt = S.tests[ti]; if (m && tt) { tt.p.soil = m.pick.k; S.ui.test = tt.id; toast(`${tt.name} soil type set to ${m.pick.name}`); location.hash = 'tests'; } }
  else if (act === 'auto-scale') { t.chart = {}; }
  else if (act === 'auto-scale-fac') { const f = S.facs.find(x => x.id === S.ui.fac) || S.facs[0]; if (f) f.chart = {}; }
  else if (act === 'add-an') { const a = t.ans.find(a => a.id === S.ui.an[t.id]) || t.ans[0]; const n = { ...a, id: uid(), label: 'Analysis ' + (t.ans.length + 1) }; t.ans.push(n); S.ui.an[t.id] = n.id; }
  else if (act === 'del-an') { t.ans = t.ans.filter(a => a.id !== el.dataset.id); }
  else if (act === 'add-opt') { const last = S.opts[S.opts.length - 1]; S.opts.push({ ...(last || sample().opts[0]), id: uid(), label: 'Option ' + (S.opts.length + 1) }); }
  else if (act === 'del-opt') { S.opts = S.opts.filter(o => o.id !== el.dataset.id); }
  else if (act === 'pick-fac') { S.ui.fac = el.dataset.id; }
  else if (act === 'add-fac') { const d = sample().facs.find(f => f.type === el.dataset.type); const n = { ...d, id: uid(), name: (el.dataset.type === 'horizontal' ? 'Facility ' : 'Drywell ') + (S.facs.length + 1) }; S.facs.push(n); S.ui.fac = n.id; }
  else if (act === 'del-fac') { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Click again to delete'; return; } S.facs = S.facs.filter(f => f.id !== S.ui.fac); S.ui.fac = S.facs[0]?.id; }
  else if (act === 'copy-rating') { const f = S.facs.find(x => x.id === S.ui.fac) || S.facs[0]; return copy(ratingTSV(f), 'Rating table'); }
  else if (act === 'show-dw') { S.ui.dw = el.dataset.id; }
  else if (act === 'add-dw') { const n = { id: uid(), site: { site: 'New drywell ' + (S.drywells.length + 1) } }; S.drywells.push(n); S.ui.dw = n.id; }
  else if (act === 'del-dw') { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Click again to delete'; return; } const id = (S.drywells.find(x => x.id === S.ui.dw) || S.drywells[0]).id; S.drywells = S.drywells.filter(x => x.id !== id); S.tests.forEach(t => { if (t.dw === id) t.dw = ''; }); S.ui.dw = S.drywells[0] ? S.drywells[0].id : ''; }
  else if (act === 'link-dw') { const tt = S.tests.find(x => x.id === $('#dw-link').value), d = S.drywells.find(x => x.id === S.ui.dw) || S.drywells[0]; if (tt && d) tt.dw = d.id; }
  else if (act === 'csv-site') { return download(slug(S.name) + '-drywell-information.csv', siteCSV(), 'text/csv'); }
  else if (act === 'csv-rating') { const f = S.facs.find(x => x.id === S.ui.fac) || S.facs[0]; return download(slug(f.name) + '-rating.csv', ratingTSV(f, ','), 'text/csv'); }
  else if (act === 'copy-calc') {
    const rows = E.prepRows(E.parseData(t.data).rows, +t.p.corr || 0); let F = 0;
    const txt = 'Time (min)\tHead (ft)\tFlow (gpm)\tCorrected head (ft)\tFlow (cf/day)\n' + rows.map(r => [r.t, r.head, r.flow ?? '', r.eh, +r.cfd.toFixed(3)].join('\t')).join('\n');
    return copy(txt, 'Calculated table');
  }
  else if (act === 'save') { return download(slug(S.name) + '.infil.json', JSON.stringify(S, null, 1), 'application/json'); }
  else if (act === 'report') { return report(); }
  else if (act === 'new') { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Click again: clears everything'; setTimeout(() => { delete el.dataset.sure; el.textContent = 'New'; }, 4000); return; } S = blank(); delete el.dataset.sure; el.textContent = 'New'; }
  else return;
  commit(true);
});
document.addEventListener('change', e => {
  const inpEl = e.target;
  if (inpEl.dataset && inpEl.dataset.act === 'import-dw' && inpEl.files[0]) { importDrywells(inpEl.files[0]); inpEl.value = ''; }
  if (inpEl.dataset && inpEl.dataset.act === 'import-wb' && inpEl.files[0]) { readWorkbook(inpEl.files[0]); inpEl.value = ''; }
  if (inpEl.dataset && inpEl.dataset.imp && pendingImport) {
    const [k, f] = inpEl.dataset.imp.split('.'); pendingImport.sheets[+k][f] = inpEl.type === 'checkbox' ? inpEl.checked : inpEl.value;
    if (inpEl.type === 'checkbox') setTimeout(render, 0);
  }
  if (inpEl.dataset && inpEl.dataset.act === 'load-data' && inpEl.files[0]) {
    inpEl.files[0].text().then(txt => { const t = S.tests.find(x => x.id === S.ui.test); t.data = txt; commit(true); toast(`Loaded ${E.parseData(txt).rows.length} readings`); });
  }
  if (inpEl.id === 'openfile' && inpEl.files[0]) {
    inpEl.files[0].text().then(txt => { try { const o = JSON.parse(txt); if (!o.tests || !o.opts) throw 0; S = migrate(o); S.ui = S.ui || { an: {} }; S.tests.forEach(t => t.date = usDate(t.date)); S.opts.forEach(o => o.facility = E.facName(o.facility)); commit(true); toast('Opened ' + (S.name || 'project')); } catch (er) { toast('That file is not a saved infiltration project.'); } inpEl.value = ''; });
  }
  if (inpEl.dataset && inpEl.dataset.mix) { const k = inpEl.dataset.mix; S.sorp.mix = inpEl.checked ? [...new Set([...S.sorp.mix, k])] : S.sorp.mix.filter(x => x !== k); save(); setTimeout(render, 0); }
  if (inpEl.name === 'mode') { S.mode = inpEl.value; commit(true); }
  if (inpEl.id === 'pname') { S.name = inpEl.value; save(); }
});
window.addEventListener('hashchange', render);
const ro = new ResizeObserver(() => { drawTestChart(); drawRating(); });
ro.observe($('#view'));
render();
}
