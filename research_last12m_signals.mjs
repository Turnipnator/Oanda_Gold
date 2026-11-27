// Part 27: last 12 months only. What marked winning longs/shorts, and does an automatically
// built rule survive an in-year walk-forward? Pre-registered in research_notes.md.
// Run: node research_last12m_signals.mjs <dir with H1.json H4.json M5.json> <dir with D.json>
import fs from 'fs';
const [dir, ddir] = process.argv.slice(2);
const load = f => JSON.parse(fs.readFileSync(f));
const H1 = load(`${dir}/H1.json`), H4 = load(`${dir}/H4.json`), M5 = load(`${dir}/M5.json`), DD = load(`${ddir}/D.json`);
const START = Date.parse('2025-12-01T00:00:00Z'), END = Date.parse('2026-11-28T00:00:00Z');
const SPREAD = 0.30, HOUR = 3600e3;

// ---------- indicators ----------
const ema = (x, n) => { const o = new Array(x.length).fill(NaN), k = 2 / (n + 1); let e = x[0]; for (let i = 0; i < x.length; i++) { e = i ? x[i] * k + e * (1 - k) : x[0]; o[i] = e; } return o; };
function wilder(bars, n = 14) {
  const N = bars.length, atr = new Array(N).fill(NaN), adx = new Array(N).fill(NaN), rsi = new Array(N).fill(NaN);
  let a = 0, pdm = 0, mdm = 0, g = 0, l = 0, dxs = 0, ax = NaN;
  for (let i = 1; i < N; i++) {
    const b = bars[i], p = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    const up = b.high - p.high, dn = p.low - b.low, pd = up > dn && up > 0 ? up : 0, md = dn > up && dn > 0 ? dn : 0;
    const ch = b.close - p.close, gg = Math.max(ch, 0), ll = Math.max(-ch, 0);
    if (i <= n) { a += tr / n; pdm += pd / n; mdm += md / n; g += gg / n; l += ll / n; }
    else { a = (a * (n - 1) + tr) / n; pdm = (pdm * (n - 1) + pd) / n; mdm = (mdm * (n - 1) + md) / n; g = (g * (n - 1) + gg) / n; l = (l * (n - 1) + ll) / n; }
    if (i >= n) {
      atr[i] = a; rsi[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      const pdi = 100 * pdm / a, mdi = 100 * mdm / a, dx = pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
      if (i < 2 * n) { dxs += dx / n; if (i === 2 * n - 1) ax = dxs; } else ax = (ax * (n - 1) + dx) / n;
      if (i >= 2 * n - 1) adx[i] = ax;
    }
  }
  return { atr, adx, rsi };
}
const C = H1.map(b => b.close), T = H1.map(b => Date.parse(b.time));
const e3 = ema(C, 3), e8 = ema(C, 8), e21 = ema(C, 21), W = wilder(H1);
const h4c = H4.map(b => b.close), h4t = H4.map(b => Date.parse(b.time) + 4 * HOUR), h4e8 = ema(h4c, 8), h4e21 = ema(h4c, 21), h4w = wilder(H4);
const dc = DD.map(b => b.close), dt = DD.map(b => Date.parse(b.time) + 24 * HOUR), dw = wilder(DD);
const lastLE = (arr, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) lo = m + 1; else hi = m; } return lo - 1; };
const M5t = M5.map(b => Date.parse(b.time)), M5o = M5.map(b => b.open), M5h = M5.map(b => b.high), M5l = M5.map(b => b.low), M5c = M5.map(b => b.close);
const h1idx = new Map(T.map((t, i) => [t, i]));
const ukHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hourCycle: 'h23' });

// ---------- exits ----------
const EXITS = [
  { name: 'TP 1R', tp: 1 }, { name: 'TP 1.5R', tp: 1.5 }, { name: 'TP 2R', tp: 2 }, { name: 'TP 3R', tp: 3 }, { name: 'TP 4R', tp: 4 },
  { name: 'Trail 2 ATR', trail: 2 }, { name: 'Trail 3 ATR', trail: 3 }, { name: 'EMA3/8 recross', ema: true },
];
const BASE = 2; // index of TP 2R
function resolve(d, fillMs, sl, atr, ex) {
  let k = lastLE(M5t, fillMs - 1) + 1; if (k >= M5.length) return null;
  const entry = M5o[k]; let stop = entry - d * sl, best = entry; const tp = ex.tp ? entry + d * ex.tp * sl : null;
  for (let j = k; j < M5.length; j++) {
    const t = M5t[j];
    if (t - fillMs > 120 * HOUR) return { R: d * (M5o[j] - entry) / sl - SPREAD / sl, exitT: t };
    if (ex.ema && j > k && t % HOUR === 0) { const i = h1idx.get(t - HOUR); if (i !== undefined && d * (e3[i] - e8[i]) < 0) return { R: d * (M5o[j] - entry) / sl - SPREAD / sl, exitT: t }; }
    if (d > 0 ? M5l[j] <= stop : M5h[j] >= stop) return { R: d * (stop - entry) / sl - SPREAD / sl, exitT: t };
    if (tp !== null && (d > 0 ? M5h[j] >= tp : M5l[j] <= tp)) return { R: ex.tp - SPREAD / sl, exitT: t };
    if (ex.trail) { best = d > 0 ? Math.max(best, M5h[j]) : Math.min(best, M5l[j]); const ns = best - d * ex.trail * atr; stop = d > 0 ? Math.max(stop, ns) : Math.min(stop, ns); }
  }
  const j = M5.length - 1; return { R: d * (M5c[j] - entry) / sl - SPREAD / sl, exitT: M5t[j] };
}

// ---------- candidates ----------
const FEATS = ['aligned', 'spread', 'dist21', 'pull3', 'rsi', 'adx', 'adxSlope', 'leg6', 'leg24', 'h4', 'dmom', 'd20', 'pos20', 'body', 'range', 'volReg', 'hour'];
const cands = { 0: [], 15: [] };
for (let i = 600; i < H1.length; i++) {
  const close = T[i] + HOUR; if (close < START || close >= END) continue;
  const atr = W.atr[i]; if (!(atr > 0) || isNaN(W.adx[i])) continue;
  const h = lastLE(h4t, close), dI = lastLE(dt, close); if (h < 30 || dI < 130) continue;
  const med = [...W.atr.slice(i - 499, i + 1)].sort((a, b) => a - b)[250];
  let hi20 = -1e9, lo20 = 1e9; for (let k = dI - 19; k <= dI; k++) { hi20 = Math.max(hi20, DD[k].high); lo20 = Math.min(lo20, DD[k].low); }
  const sma20 = dc.slice(dI - 19, dI + 1).reduce((a, b) => a + b, 0) / 20;
  const st = e3[i] > e8[i] && e8[i] > e21[i] ? 1 : e3[i] < e8[i] && e8[i] < e21[i] ? -1 : 0;
  const sl = Math.max(2, Math.min(20, atr * 1.5));
  for (const D of [0, 15]) {
    const fill = close + D * 60e3, hr = +ukHour.format(new Date(fill)), dow = new Date(fill).getUTCDay();
    if (hr < 8 || hr >= 22 || dow === 0 || dow === 6) continue;
    for (const d of [1, -1]) {
      const f = {
        aligned: st * d, spread: d * (e3[i] - e21[i]) / atr, dist21: d * (C[i] - e21[i]) / atr, pull3: d * (C[i] - e3[i]) / atr,
        rsi: d > 0 ? W.rsi[i] : 100 - W.rsi[i], adx: W.adx[i], adxSlope: W.adx[i] - W.adx[i - 3],
        leg6: d * (C[i] - C[i - 6]) / atr, leg24: d * (C[i] - C[i - 24]) / atr,
        h4: d * (h4e8[h] - h4e21[h]) / h4w.atr[h], dmom: d * (C[i] / dc[dI - 120] - 1) * 100, d20: d * (C[i] - sma20) / dw.atr[dI],
        pos20: d > 0 ? (C[i] - lo20) / (hi20 - lo20) : (hi20 - C[i]) / (hi20 - lo20),
        body: d * (H1[i].close - H1[i].open) / atr, range: (H1[i].high - H1[i].low) / atr, volReg: atr / med, hour: hr,
      };
      const out = EXITS.map(ex => resolve(d, fill, sl, atr, ex)); if (out.some(o => !o)) continue;
      cands[D].push({ fill, d, f, out, sl, price: C[i] });
    }
  }
}
for (const D of [0, 15]) cands[D].sort((a, b) => a.fill - b.fill || b.d - a.d);
console.log(`Candidates (+15): ${cands[15].length} (${cands[15].filter(c => c.d > 0).length} long, ${cands[15].filter(c => c.d < 0).length} short), ${new Date(cands[15][0].fill).toISOString().slice(0, 10)} -> ${new Date(cands[15].at(-1).fill).toISOString().slice(0, 10)}`);

// ---------- helpers ----------
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const tstat = a => { if (a.length < 2) return -9; const m = mean(a), sd = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); return sd ? m / sd * Math.sqrt(a.length) : -9; };
// sequence a set of {fill,d,out} with exit index chosen per direction
function seq(set, exOf) { let busy = 0; const k = []; for (const c of set) { if (c.fill < busy) continue; const o = c.out[exOf(c)]; k.push({ fill: c.fill, d: c.d, R: o.R }); busy = o.exitT + 2 * HOUR; } return k; }
const fmt = t => { if (!t.length) return 'n=0'; const Rs = t.map(x => x.R), gw = Rs.filter(r => r > 0).reduce((a, b) => a + b, 0), gl = -Rs.filter(r => r <= 0).reduce((a, b) => a + b, 0); return `n=${String(t.length).padStart(3)} E[R] ${mean(Rs).toFixed(3).padStart(6)} sumR ${Rs.reduce((a, b) => a + b, 0).toFixed(1).padStart(6)} PF ${(gl ? gw / gl : 9.99).toFixed(2)} win ${(100 * Rs.filter(r => r > 0).length / Rs.length).toFixed(0)}%`; };
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const pass = (c, conds) => conds.every(k => k.op === '>=' ? c.f[k.f] >= k.v : c.f[k.f] <= k.v);
const condStr = k => `${k.f} ${k.op} ${k.v.toFixed(2)}`;

// ---------- descriptive (in-sample, full year) ----------
console.log('\n=== DESCRIPTIVE, IN-SAMPLE: per-bar E[R] of a 2R bracket (+15 min fill), by quintile of each feature ===');
for (const d of [1, -1]) {
  const set = cands[15].filter(c => c.d === d);
  console.log(`\n${d > 0 ? 'LONGS' : 'SHORTS'}: all bars n=${set.length}, base E[R] ${mean(set.map(c => c.out[BASE].R)).toFixed(3)}, win ${(100 * set.filter(c => c.out[BASE].R > 0).length / set.length).toFixed(0)}%   (Q1 = lowest fifth ... Q5 = highest; features are direction-normalised)`);
  const rows = [];
  for (const f of FEATS) {
    if (f === 'aligned') { const g = v => { const s = set.filter(c => c.f.aligned === v); return s.length ? mean(s.map(c => c.out[BASE].R)).toFixed(2) + ` (n=${s.length})` : '-'; }; console.log(`  aligned      against ${g(-1)} | mixed ${g(0)} | with ${g(1)}`); continue; }
    const qs = [0.2, 0.4, 0.6, 0.8].map(q => quant(set.map(c => c.f[f]), q)), b = [[], [], [], [], []];
    for (const c of set) { let k = 0; while (k < 4 && c.f[f] > qs[k]) k++; b[k].push(c.out[BASE].R); }
    const es = b.map(x => x.length ? mean(x) : NaN); rows.push({ f, es, qs, gap: Math.max(...es) - Math.min(...es) });
  }
  rows.sort((a, b) => b.gap - a.gap);
  for (const r of rows) console.log(`  ${r.f.padEnd(9)} ${r.es.map(e => e.toFixed(2).padStart(6)).join(' ')}   cuts ${r.qs.map(q => q.toFixed(2)).join(' / ')}   gap ${r.gap.toFixed(2)}`);
}

// ---------- automatic rule builder ----------
function build(train, d, minN = 25) {
  const set = train.filter(c => c.d === d);
  const menu = [];
  for (const f of FEATS) {
    if (f === 'aligned') { menu.push({ f, op: '>=', v: 1 }, { f, op: '>=', v: 0 }, { f, op: '<=', v: 0 }); continue; }
    for (const q of [0.2, 0.4, 0.6, 0.8]) { const v = quant(set.map(c => c.f[f]), q); menu.push({ f, op: '>=', v }, { f, op: '<=', v }); }
  }
  let conds = [], bestT = -9;
  for (let round = 0; round < 3; round++) {
    let pick = null, pt = bestT;
    for (const k of menu) {
      if (conds.some(c => c.f === k.f && c.op === k.op)) continue;
      const s = seq(set.filter(c => pass(c, [...conds, k])), () => BASE); if (s.length < minN) continue;
      const t = tstat(s.map(x => x.R)); if (t > pt) { pt = t; pick = k; }
    }
    if (!pick || pt < bestT + 0.3) break; conds.push(pick); bestT = pt;
  }
  if (!conds.length) return { conds, t: -9, ex: BASE, trade: false };
  // exit choice on TRAIN
  let ex = BASE, et = -9; const sel = set.filter(c => pass(c, conds));
  EXITS.forEach((_, e) => { const s = seq(sel, () => e); if (s.length < minN * 0.6) return; const t = tstat(s.map(x => x.R)); if (t > et) { et = t; ex = e; } });
  return { conds, t: bestT, ex, exT: et, trade: bestT > 1.0, trainN: seq(sel, () => ex).length };
}
const book = (set, L, S) => seq(set.filter(c => c.d > 0 ? L.trade && pass(c, L.conds) : S.trade && pass(c, S.conds)), c => c.d > 0 ? L.ex : S.ex);
const ms = s => Date.parse(s + 'T00:00:00Z');
const FOLDS = [['2026-06-01', '2026-08-01'], ['2026-08-01', '2026-10-01'], ['2026-10-01', '2026-11-28']];
const oos = { 0: [], 15: [] }; let posFolds = { 0: 0, 15: 0 };
console.log('\n=== WALK-FORWARD INSIDE THE YEAR (rule built on TRAIN at +15 min, judged on unseen TEST) ===');
for (const [a, b] of FOLDS) {
  const train = cands[15].filter(c => c.fill >= START && c.fill < ms(a) - 5 * 24 * HOUR);
  const L = build(train, 1), S = build(train, -1);
  console.log(`\nTRAIN Dec 1 -> ${a} | TEST ${a} -> ${b}`);
  for (const [lab, r] of [['LONG ', L], ['SHORT', S]]) console.log(`  ${lab} rule: ${r.conds.map(condStr).join(' AND ') || '(none found)'} | exit ${EXITS[r.ex].name} | TRAIN t ${r.t.toFixed(2)}, n ${r.trainN ?? 0} | ${r.trade ? 'TRADED' : 'not traded (t<=1)'}`);
  for (const D of [0, 15]) {
    const test = cands[D].filter(c => c.fill >= ms(a) && c.fill < ms(b)), t = book(test, L, S);
    oos[D].push(...t); if (t.length && mean(t.map(x => x.R)) > 0) posFolds[D]++;
    console.log(`  TEST +${String(D).padEnd(2)}: ${fmt(t)}   [longs ${fmt(t.filter(x => x.d > 0))}] [shorts ${fmt(t.filter(x => x.d < 0))}]`);
  }
}
let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const ci = t => { if (t.length < 5) return [NaN, NaN]; const Rs = t.map(x => x.R), o = []; for (let b = 0; b < 5000; b++) { let s = 0; for (let i = 0; i < Rs.length; i++) s += Rs[Math.floor(rnd() * Rs.length)]; o.push(s / Rs.length); } o.sort((x, y) => x - y); return [o[250], o[4750]]; };
console.log('\n=== POOLED OUT-OF-SAMPLE (Jun 1 - Nov 27 2026) ===');
for (const D of [0, 15]) { const c = ci(oos[D]); console.log(`  +${String(D).padEnd(2)}: ${fmt(oos[D])}  90% CI [${c[0].toFixed(3)}, ${c[1].toFixed(3)}]  positive folds ${posFolds[D]}/3  | longs ${fmt(oos[D].filter(x => x.d > 0))} | shorts ${fmt(oos[D].filter(x => x.d < 0))}`); }
// comparators on the same window
console.log('  Comparators, same window:');
for (const D of [0, 15]) {
  const w = cands[D].filter(c => c.fill >= ms('2026-06-01'));
  console.log(`  +${String(D).padEnd(2)} naive: every bar with 120-day momentum, 2R: ${fmt(seq(w.filter(c => c.f.dmom > 0), () => BASE))}`);
  console.log(`  +${String(D).padEnd(2)} naive: every bar AGAINST 120-day momentum, 2R: ${fmt(seq(w.filter(c => c.f.dmom < 0), () => BASE))}`);
  console.log(`  +${String(D).padEnd(2)} naive: every bar long, 2R: ${fmt(seq(w.filter(c => c.d > 0), () => BASE))} | every bar short, 2R: ${fmt(seq(w.filter(c => c.d < 0), () => BASE))}`);
}
console.log('  live rules (Part 24, Jun 1 -> Nov 27): n=12, E[R] +0.235 at both fills');

// ---------- final rule on the whole year (in-sample) ----------
console.log('\n=== FORWARD-TEST CANDIDATE: rule fitted on all 12 months (IN-SAMPLE numbers, prove nothing) ===');
const all = cands[15], L = build(all, 1), S = build(all, -1);
for (const [lab, r] of [['LONG ', L], ['SHORT', S]]) console.log(`  ${lab}: ${r.conds.map(condStr).join(' AND ') || '(none)'} | exit ${EXITS[r.ex].name} | t ${r.t.toFixed(2)} | ${r.trade ? 'traded' : 'not traded'}`);
for (const D of [0, 15]) { const t = book(cands[D], L, S); console.log(`  +${D}: ${fmt(t)} | longs ${fmt(t.filter(x => x.d > 0))} | shorts ${fmt(t.filter(x => x.d < 0))}`); }
console.log('  Exit comparison on the final entries (+15, sequenced per direction):');
for (const [lab, r, d] of [['LONG ', L, 1], ['SHORT', S, -1]]) { const sel = all.filter(c => c.d === d && pass(c, r.conds)); console.log(`   ${lab} ` + EXITS.map((e, i) => `${e.name}: ${mean(seq(sel, () => i).map(x => x.R)).toFixed(2)} (n${seq(sel, () => i).length})`).join(' | ')); }
const mo = {}; for (const x of book(cands[15], L, S)) { const m = new Date(x.fill).toISOString().slice(0, 7); (mo[m] ??= []).push(x.R); }
console.log('  By month (+15): ' + Object.entries(mo).map(([m, r]) => `${m.slice(2)} ${r.reduce((a, b) => a + b, 0).toFixed(1)}R/${r.length}`).join('  '));
