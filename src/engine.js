// Calculation engine: reproduces the Stormwater Infiltration Workbook (Jan 14 2026).
// Full-precision pi (the original workbook used 3.14).
const PI = Math.PI;
const USCS = ['GW','GP','GW-GM','GP-GM','GM','SW','SP','SW-SM','SP-SM','SM'];
const SILTY = new Set(['GM','SM']); // >12% silt
// Z1,Z2,Z3 sets: [silty? 1 : 0]
const ZSETS = {
  uncasedLow:  [[2.03,0.207,0.98],[2.11,0.192,0.91]],
  uncasedHigh: [[2.11,0.0273,0.605],[2.04,0.0224,0.547]],
  casedLow:    [[2.45,0.214,0.93],[3.06,0.12,0.674]],
  casedHigh:   [[1.87,0.0354,0.501],[2.32,0.0286,0.463]],
};
// Soil types: alpha* in 1/m (ft = *0.305), recharge CFr by H/re <0.3, 0.3-3, >3
const SOILS = [
  ['Qvt','Glacial till',1.17,[0.7,0.8,0.95]],
  ['Silty Qva','Silty advance outwash',1.33,[0.95,0.95,0.95]],
  ['F Qva','Fine advance outwash',2.5,[1,1,1]],
  ['F-M Qva','Fine-medium advance outwash',3.9,[1,1,1]],
  ['F-C Qva','Fine-coarse advance outwash',25,[1,1,1]],
  ['St F Sand','Silty fine sand',1.8,[0.7,0.8,0.9]],
  ['St F-C Sand','Silty fine-coarse sand',5.5,[0.9,0.9,0.9]],
  ['F Sand','Fine sand',3.5,[1,1,1]],
  ['M Sand','Medium sand',11,[1,1,1]],
  ['Sd Gravel','Sandy gravel',57,[1,1,1]],
];
const soil = k => SOILS.find(s => s[0] === k) || SOILS[0];
const alphaFt = k => soil(k)[2] * 0.305;
const zFor = (cased, ratio, uscs) => {
  const set = cased ? (ratio <= 20 ? ZSETS.casedLow : ZSETS.casedHigh) : (ratio <= 20 ? ZSETS.uncasedLow : ZSETS.uncasedHigh);
  return set[SILTY.has(uscs) ? 1 : 0];
};
const shape = (ratio, z) => Math.pow(ratio / (z[0] + z[1] * ratio), z[2]);

const FACILITIES = [
  ['Bioretention facility','Horizontal'],
  ['Permeable pavement','Horizontal'],
  ['Shallow basin (Hmax < re)','Horizontal'],
  ['Deep basin (Hmax > re)','Drywell'],
  ['Shallow trench (Hmax < re)','Horizontal'],
  ['Deep trench (Hmax > re)','Drywell'],
  ['Drywell','Drywell'], // single drywell type; CLOGdia comes from the diameter entered
];
const PRETREAT = [['Filter media (no compost)',1],['Settlement sump or basin',0.9],['Filter media with compost',0.8],['None',0.8]];
const SURFACES = [['Roof',1],['Foot traffic only',1],['Parking',0.9],['Low traffic road',0.9],['Lawn',0.9],['Landscaping',0.8],['High traffic road',0.8]];
const MTEST_CATS = [['<5%',1],['5-10%',0.95],['>10%',0.9]];

// ---------- Test data ----------
function parseDate(s) {
  s = s.trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})[ T]+(\d{1,2}):(\d{2})(?::(\d{1,2}(?:\.\d+)?))?\s*([AaPp][Mm])?$/);
  if (m) {
    let y = +m[3]; if (y < 100) y += 2000;
    let h = +m[4]; const ap = (m[7] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0;
    return Date.UTC(y, m[1] - 1, +m[2], h, +m[5]) + (m[6] ? +m[6] * 1000 : 0);
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T]+(\d{1,2}):(\d{2})(?::(\d{1,2}(?:\.\d+)?))?/);
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) + (m[6] ? +m[6] * 1000 : 0);
  m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{1,2}(?:\.\d+)?))?\s*([AaPp][Mm])?$/);
  if (m) {
    let h = +m[1]; const ap = (m[4] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0;
    return Date.UTC(2000, 0, 1, h, +m[2]) + (m[3] ? +m[3] * 1000 : 0);
  }
  return NaN;
}
const num = s => { s = String(s ?? '').trim().replace(/,/g, ''); return s === '' ? NaN : Number(s); };

// Paste format: Date/Time <tab> Head (ft) [<tab> Time (min)] <tab> Flow (gpm)
// First column may also be elapsed minutes, or an Excel serial date.
function parseData(text) {
  const rows = []; let t0 = null, skipped = 0;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = line.split(/\t|,|;/).map(x => x.trim());
    if (c.length < 2) { skipped++; continue; }
    const head = num(c[1]);
    let flow = c.length >= 4 ? num(c[3]) : num(c[2]);
    if (isNaN(head)) { skipped++; continue; }
    let ms; const n0 = num(c[0]);
    if (!isNaN(n0)) ms = n0 > 20000 ? Math.round((n0 - 25569) * 864e5) : null;
    else ms = parseDate(c[0]);
    let t;
    if (ms === null) t = n0;
    else if (isNaN(ms)) { skipped++; continue; }
    else { if (t0 === null) t0 = ms; t = Math.round((ms - t0) / 60000); }
    rows.push({ t, head, flow: isNaN(flow) ? null : flow, label: c[0] });
  }
  return { rows, skipped };
}

// Rows with corrected head, cumulative volume (per workbook: F = F_prev + D_prev*(C - C_prev)).
function prepRows(rows, corr) {
  return rows.map((r, i) => ({ ...r, eh: r.head + corr, cfd: (r.flow || 0) * 1440 / 7.48 }));
}
// VLOOKUP approximate: last row with t <= x (assumes ascending times)
function lookup(rows, x) {
  let best = null;
  for (const r of rows) { if (r.t <= x) best = r; else break; }
  return best;
}
function volume(rows, start, end) {
  let v = 0, prev = null;
  for (const r of rows) {
    if (r.t < start || r.t > end) continue;
    if (prev) v += (prev.flow || 0) * (r.t - prev.t);
    prev = r;
  }
  return v;
}
function lastHour(rows, ss) {
  const a = lookup(rows, ss), b = lookup(rows, ss - 60);
  if (!a || !b) return null;
  const dh = (a.eh - b.eh) / b.eh, dq = (a.flow - b.flow) / b.flow;
  return { dh, dq, d: dh - dq };
}

// Corrections applied per Scott: full-precision pi, Kd x CFf, Msize 0.9 (2,000-5,000 ft2), well Mtest checks 0.1.
function analyzeTest(test, an, mode) {
  const p = test.p, rows = prepRows(parseData(test.data).rows, +p.corr || 0);
  const out = { rows, warn: [] };
  if (!rows.length) { out.err = 'No data rows yet. Paste the logger data above.'; return out; }
  const r = lookup(rows, an.ss);
  if (!r) { out.err = 'Steady-state time is before the first reading.'; return out; }
  const H = r.eh, Qgpm = r.flow ?? 0, Q = Qgpm * 1440 / 7.48;
  const a = alphaFt(p.soil);
  let re, L = null, method = 'Uncased', ratio;
  if (test.type === 'pit') {
    re = Math.sqrt((+p.len * +p.wid) / PI);
    ratio = H / re;
  } else {
    re = +p.re;
    L = Math.min(+p.sandMax, H);
    method = H <= +p.trans * L ? 'Uncased' : 'Cased';
    ratio = method === 'Uncased' ? H / re : L / re;
  }
  const z = zFor(method === 'Cased', ratio, p.uscs), C = shape(ratio, z);
  const Kb = method === 'Uncased'
    ? C * Q / (2 * PI * H * H + PI * re * re * C + 2 * PI * H / a)
    : C * Q / (2 * PI * H * L + PI * re * re * C + 2 * PI * L / a);
  const lh = lastHour(rows, an.ss);
  let Mtest = null;
  if (lh) {
    // Well Test sheet originally compared with -0.1; corrected to 0.1 per Scott (matches Pit Test and Guide Table 6).
    const d = lh.d;
    Mtest = d < 0.05 ? 1 : d < 0.1 ? 0.95 : 0.9;
  }
  const Msoil = Kb < 2 ? 1 : Kb < 10 ? 0.95 : 0.9;
  const vol = volume(rows, an.start ?? rows[0].t, an.end ?? rows[rows.length - 1].t);
  Object.assign(out, { H, Qgpm, Q, a, re, L, method, ratio, z, C, Kb, lh, Mtest, Msoil, vol, at: r.t });
  return out;
}

// ---------- Correction factors ----------
const OLD_DRYWELLS = ['Small diameter drywell (<36 in.)', 'Large diameter drywell (>36 in.)'];
const facName = f => OLD_DRYWELLS.includes(f) ? 'Drywell' : f;
function facType(f) { f = facName(f); return (FACILITIES.find(x => x[0] === f) || FACILITIES[0])[1]; }
function correction(o, mode) {
  const Kb = +o.Kb;
  const CFf = o.flowVerified === 'Yes' ? 1 : 0.9;
  const hre = +o.Hmax / +o.re;
  const col = hre < 0.3 ? 0 : hre < 3 ? 1 : 2;
  const CFr = soil(o.soil)[3][col];
  const ft = facType(o.facility);
  const CFw = o.testType === 'Pit' ? 1 : ft === 'Drywell' ? 1 : 0.5;
  const area = +o.area, depth = +o.depth;
  const Mtest = (MTEST_CATS.find(m => m[0] === o.mtestCat) || MTEST_CATS[0])[1];
  const Msoil = Kb < 2 ? 1 : Kb < 10 ? 0.95 : 0.9;
  const Msize = area < 2000 ? 1 : area < 5000 ? 0.9 : area < 10000 ? 0.8 : null; // Guide Table 6
  const Mdepth = depth > 10 ? 1 : depth > 5 ? 0.9 : 0.8;
  const CFm = area < 10000 ? Mtest * Msoil * Msize * Mdepth : null; // null = mounding assessment required
  const load = (SURFACES.find(s => s[0] === o.surface) || SURFACES[0])[1];
  const pre = (o.facility === FACILITIES[0][0] || o.facility === FACILITIES[1][0]) ? 1 : (PRETREAT.find(s => s[0] === o.pretreat) || PRETREAT[0])[1];
  const maint = (+o.maint <= 1 || o.facility === FACILITIES[1][0]) ? 1 : +o.maint <= 3 ? 0.9 : 0.8;
  // Diameter applies only when the facility is a drywell; otherwise CLOGdia = 1
  const dia = facName(o.facility) !== 'Drywell' ? 1 : +o.dia > 3 ? 1 : 0.8;
  const CFc = load * pre * maint * dia;
  const CFu = +o.CFu;
  const Kd = Kb * CFf * CFr * CFu * CFw * (CFm ?? 1) * CFc; // CFf included per Guide Eq. 6 (workbook B41 corrected)
  const warn = [];
  if (CFm === null) warn.push('More than 10,000 ft² contributes, so a mounding assessment is required. CFm is taken as 1 here.');
  return { CFf, hre, CFr, ft, CFw, Mtest, Msoil, Msize, Mdepth, CFm, load, pre, maint, dia, CFc, CFu, Kd, warn };
}

// ---------- Capacity ----------
function horizontal(f) {
  const Kd = +f.Kd, Hm = +f.Hmax, A0 = +f.A0, A1 = +f.A1, a = alphaFt(f.soil);
  const row = H => {
    const A = A0 + (H / Hm) * (A1 - A0), re = Math.sqrt(A / PI), ratio = H / re;
    const z = zFor(false, ratio, f.uscs), C = shape(ratio, z);
    const hf = 2 * PI * H * H, vf = PI * re * re * C, uf = 2 * PI * H / a;
    const Q = Kd * (hf + vf + uf) / C / 86400;
    return { H, A, re, ratio, z, C, hf, vf, uf, Q, I: 12 * 3600 * Q / (PI * re * re), gpm: Q * 7.48 * 60 };
  };
  const design = row(Hm / 2);
  const rows = Array.from({ length: 20 }, (_, i) => row(Hm * (i + 1) / 20));
  return { a, design, rows, maxQ: Math.max(...rows.map(r => r.Q)), deep: Math.sqrt(A1 / PI) < Hm };
}
function drywell(f) {
  const Kd = +f.Kd, Hm = +f.Hmax, L = +f.L, re = +f.re, tr = +f.trans, a = alphaFt(f.soil);
  const rows = Array.from({ length: 20 }, (_, i) => {
    const H = Hm * (i + 1) / 20, cased = !(H <= L * tr);
    const ratio = cased ? L / re : H / re, z = zFor(cased, ratio, f.uscs), C = shape(ratio, z);
    const hf = cased ? 2 * PI * H * L : 2 * PI * H * H, vf = PI * re * re * C, uf = cased ? 2 * PI * L / a : 2 * PI * H / a;
    const Q = Kd * (hf + vf + uf) / C / 86400;
    return { H, method: cased ? 'Cased' : 'Uncased', ratio, z, C, hf, vf, uf, Q, gpm: Q * 7.48 * 60 };
  });
  return { a, rows, maxQ: Math.max(...rows.map(r => r.Q)) };
}

// ---------- Mounding screening ----------
function mounding(m) {
  const Pft = +m.P / 12;
  const FLUXp = Pft * (+m.imp + 0.5 * +m.vegInf - 0.5 * +m.vegOff);
  const catchA = +m.cw * +m.cl / 43560;
  const PER = 0.1 * +m.ind / 100 + 0.5 * +m.sfr / 100 + 0.9 * +m.rural / 100;
  const FLUXbg = Pft * catchA * PER;
  const tot = +m.imp + +m.vegInf, d = +m.gw, dist = +m.dist;
  const capacity = tot < 10000 / 43560 ? 'No' : (tot < 1 && d > 10) ? 'No' : (tot < 5 && d > 20) ? 'No' : (tot > 5 && d > 40) ? 'No' : 'Yes';
  const delta = FLUXp / FLUXbg;
  const close = (tot < 1 && dist > 200) ? 'No' : (tot < 5 && dist > 400) ? 'No' : (tot < 10 && dist > 800) ? 'No' : (tot > 10 && dist > 1500) ? 'No' : 'Yes';
  const impacts = tot * 43560 < 10000 ? 'No' : (delta > 0.05 || close === 'Yes') ? 'Yes' : 'No';
  return { Pft, FLUXp, catchA, PER, FLUXbg, tot, capacity, delta, close, impacts, landSum: +m.ind + +m.sfr + +m.rural };
}

const Engine = { facName, parseDate, PI, USCS, SOILS, ZSETS, FACILITIES, PRETREAT, SURFACES, MTEST_CATS, alphaFt, zFor, shape, parseData, prepRows, lookup, volume, analyzeTest, correction, facType, horizontal, drywell, mounding };
if (typeof module !== 'undefined') module.exports = Engine;
