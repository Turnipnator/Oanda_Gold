#!/usr/bin/env node
/**
 * Part 23 — Leg-filter roll-off: do entries soon after a block chase the same exhausted move?
 * Rules pre-registered in research_notes.md Part 23 (commit 2c9ab89) before this was run.
 *
 * Same engine as Parts 18/20: real EmaTrendStrategy with live env, H1 aggregated from M1 bid/ask mids,
 * Oanda H4 HTF closed by signal time, M1 bid/ask fills via the Phase 0 labeller's simulateBracket,
 * stop = clamp(1.5×ATR, $2, $20), TP 2R, 120h cap, session 08–22 UK (judged on the fill time).
 *
 * Every H1 candle is evaluated (in or out of session) so that out-of-session leg blocks are seen,
 * exactly as the live bot does (its leg filter runs before the session check).
 *
 * Usage: node research_leg_rolloff.js <cacheDir>   (needs XAU_M1_BA.json + XAU_H4_mid.json from research_m15_trend.js)
 * Env:   LR_BOOT=4000
 */
import fs from 'fs';

Object.assign(process.env, {
  EMA_TREND_ADX_MIN: '20', EMA_TREND_RSI_SELL_MIN: '45', EMA_TREND_MAX_SL: '2000', EMA_TREND_MIN_SL: '200',
  EMA_TREND_ATR_SL_MULT: '1.5', EMA_TREND_PULLBACK_PCT: '0.3', EMA_TREND_LEG_FILTER_ENFORCE: 'true',
  EMA_TREND_LEG_FILTER_THRESHOLD: '2.0', EMA_TREND_FAST: '3', EMA_TREND_MEDIUM: '8', EMA_TREND_SLOW: '21',
  EMA_TREND_TP_RR: '2.0', ALLOW_SHORT: 'true', TRADING_START_HOUR: '8', TRADING_END_HOUR: '22',
});
const { default: TechnicalAnalysis } = await import('./src/technical_analysis.js');
const { default: EmaTrendStrategy } = await import('./src/ema_trend_strategy.js');
const { simulateBracket, firstBarAtOrAfter } = await import('./scripts/label_signals.mjs');

const DIR = process.argv[2];
const SPLIT = Date.parse('2025-10-01T00:00:00Z');
const NBOOT = parseInt(process.env.LR_BOOT || '4000');
const CAP_MS = 120 * 3600e3;
const COOLDOWN_MS = 2 * 3600e3;
const H = 3600e3;
const silent = { info() {}, warn() {}, error() {}, debug() {} };

const rows = JSON.parse(fs.readFileSync(`${DIR}/XAU_M1_BA.json`));
const H4 = JSON.parse(fs.readFileSync(`${DIR}/XAU_H4_mid.json`));
const bars = rows.map(r => ({ t: r[0], bo: r[1], bh: r[2], bl: r[3], bc: r[4], ao: r[5], ah: r[6], al: r[7], ac: r[8] }));
function aggregateH1() {
  const out = []; let cur = null;
  for (const r of rows) {
    const b = Math.floor(r[0] / H) * H;
    const mo = (r[1] + r[5]) / 2, mh = (r[2] + r[6]) / 2, ml = (r[3] + r[7]) / 2, mc = (r[4] + r[8]) / 2;
    if (!cur || cur.t !== b) { if (cur) out.push(cur); cur = { t: b, open: mo, high: mh, low: ml, close: mc }; }
    else { cur.high = Math.max(cur.high, mh); cur.low = Math.min(cur.low, ml); cur.close = mc; }
  }
  out.push(cur);
  return out.map(c => ({ ...c, time: new Date(c.t).toISOString(), complete: true }));
}
const H1 = aggregateH1();
const ukFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hourCycle: 'h23' });
const ukHour = ms => parseInt(ukFmt.format(new Date(ms)));
const inSession = ms => { const h = ukHour(ms); return h >= 8 && h < 22; };

// ---------- one pass: allowed signals + leg blocks ----------
const ta = new TechnicalAnalysis(silent);
const strat = new EmaTrendStrategy(silent, ta);
strat.saveState = () => {};
const DELAYS = [15, 0];
const allowed = [], blocks = [];
let h = 0;
function resolve(closeMs, dir, atr) {
  const per = {};
  for (const d of DELAYS) {
    const fillMs = closeMs + d * 60e3;
    const start = firstBarAtOrAfter(bars, fillMs);
    if (start < 0 || start >= bars.length) return null;
    const sl = Math.max(2, Math.min(20, atr * 1.5));
    const o = simulateBracket(bars, start, dir, sl, 2, CAP_MS);
    if (!o) return null;
    per[d] = { R: o.r, exitMs: o.exitTime, inSess: inSession(fillMs) };
  }
  return per;
}
for (let i = 250; i < H1.length; i++) {
  const closeMs = H1[i].t + H;
  while (h < H4.length && H4[h].t + 4 * H <= closeMs) h++;
  const win = H1.slice(i - 249, i + 1);
  let analysis;
  try { analysis = { indicators: ta.getLatestIndicators(win) }; } catch { continue; }
  strat.lastSignalCandleTime = null;
  const res = strat.evaluateSetup(analysis, win, H4.slice(Math.max(0, h - 140), h));
  const month = new Date(closeMs).toISOString().slice(0, 7);
  if (res.skipReason === 'leg_filter' && res.candidate?.direction) {
    const dir = res.candidate.direction;
    blocks.push({ closeMs, dir, inSess: inSession(closeMs), legATR: res.legATR, month, per: resolve(closeMs, dir, strat.lastATR) });
  } else if (res.signal) {
    const per = resolve(closeMs, res.signal, strat.lastATR);
    if (per) allowed.push({ closeMs, dir: res.signal, month, atr: strat.lastATR, per });
  }
}

// tag post-block entries for a window (hours) and block subset
function lastBlockGap(s, inSessOnly) {
  let best = Infinity;
  for (const b of blocks) {
    if (b.dir !== s.dir || b.closeMs >= s.closeMs) continue;
    if (inSessOnly && !b.inSess) continue;
    best = Math.min(best, (s.closeMs - b.closeMs) / H);
  }
  return best;
}
for (const s of allowed) { s.gapAny = lastBlockGap(s, false); s.gapSess = lastBlockGap(s, true); }

// ---------- stats ----------
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const sum = a => a.reduce((x, y) => x + y, 0);
const f = x => (x >= 0 ? '+' : '') + x.toFixed(3);
const pct = (q, a) => a[Math.min(a.length - 1, Math.max(0, Math.floor(q * a.length)))];
function bootDiffMeans(A, B, key) {  // mean(A) − mean(B), month-block bootstrap, 90% CI
  const months = [...new Set([...A, ...B].map(s => s.month))];
  const byA = {}, byB = {};
  for (const m of months) { byA[m] = A.filter(s => s.month === m); byB[m] = B.filter(s => s.month === m); }
  const d = [];
  for (let b = 0; b < NBOOT; b++) {
    let sa = 0, na = 0, sb = 0, nb = 0;
    for (let j = 0; j < months.length; j++) {
      const m = months[(Math.random() * months.length) | 0];
      for (const x of byA[m]) { sa += key(x); na++; }
      for (const x of byB[m]) { sb += key(x); nb++; }
    }
    if (na && nb) d.push(sa / na - sb / nb);
  }
  d.sort((x, y) => x - y);
  return { lo: pct(0.05, d), hi: pct(0.95, d) };
}
function portfolio(set, d) {
  const taken = []; let free = 0;
  for (const s of set) {
    if (!s.per[d].inSess) continue;
    const fill = s.closeMs + d * 60e3;
    if (fill < free) continue;
    taken.push(s); free = s.per[d].exitMs + COOLDOWN_MS;
  }
  return taken;
}
function bootMonthDiff(P1, P0, d) {  // total sumR(P1) − sumR(P0), month-block bootstrap, 90% CI
  const months = [...new Set([...P1, ...P0].map(s => s.month))];
  const md = Object.fromEntries(months.map(m => [m, sum(P1.filter(s => s.month === m).map(s => s.per[d].R)) - sum(P0.filter(s => s.month === m).map(s => s.per[d].R))]));
  const out = [];
  for (let b = 0; b < NBOOT; b++) { let s = 0; for (let j = 0; j < months.length; j++) s += md[months[(Math.random() * months.length) | 0]]; out.push(s); }
  out.sort((x, y) => x - y);
  return { diff: sum(Object.values(md)), lo: pct(0.05, out), hi: pct(0.95, out) };
}

const span = `${new Date(H1[250].t).toISOString().slice(0, 10)} → ${new Date(H1.at(-1).t).toISOString().slice(0, 10)}`;
console.log(`Part 23 leg roll-off — ${span}`);
console.log(`leg blocks: ${blocks.length} (in-session ${blocks.filter(b => b.inSess).length}); allowed signals: ${allowed.length}`);

const verdict = {};
for (const d of DELAYS) {
  const sess = allowed.filter(s => s.per[d].inSess);
  console.log(`\n================ ENTRY +${d} min ${d === 15 ? '(PRIMARY)' : '(sensitivity)'} ================`);
  const blockedSess = blocks.filter(b => b.per && b.per[d].inSess);
  console.log(`blocked set (in-session would-be entries): n ${blockedSess.length}, E[R] ${f(mean(blockedSess.map(b => b.per[d].R)))}`);
  console.log(' window  blocks     post-block n  E[R]     other n  E[R]     diff [90% CI]');
  for (const [W, gk] of [[6, 'gapAny'], [2, 'gapAny'], [12, 'gapAny'], [6, 'gapSess']]) {
    const post = sess.filter(s => s[gk] <= W), other = sess.filter(s => !(s[gk] <= W));
    const ci = bootDiffMeans(post, other, x => x.per[d].R);
    const diff = mean(post.map(s => s.per[d].R)) - mean(other.map(s => s.per[d].R));
    const tag = W === 6 && gk === 'gapAny' ? '  ← PRIMARY' : '';
    console.log(` ${String(W).padStart(3)}h   ${gk === 'gapAny' ? 'any    ' : 'in-sess'}   ${String(post.length).padStart(5)}  ${f(mean(post.map(s => s.per[d].R)))}   ${String(other.length).padStart(5)}  ${f(mean(other.map(s => s.per[d].R)))}   ${f(diff)} [${f(ci.lo)}, ${f(ci.hi)}]${tag}`);
    if (W === 6 && gk === 'gapAny') Object.assign(verdict, { [`n${d}`]: post.length, [`b${d}`]: ci.hi < 0, [`dsign${d}`]: diff });
  }
  // portfolio: live vs block memory 6h
  const live = portfolio(allowed, d);
  const mem = portfolio(allowed.filter(s => !(s.gapAny <= 6)), d);
  const st = P => { const R = P.map(s => s.per[d].R); let eq = 0, pk = 0, dd = 0; for (const r of R) { eq += r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); } return `n ${String(P.length).padStart(3)}  sumR ${f(sum(R)).padStart(8)}  E[R] ${f(mean(R))}  WR ${(100 * R.filter(r => r > 0).length / (R.length || 1)).toFixed(0)}%  maxDD ${dd.toFixed(1)}R`; };
  console.log(`\nportfolio LIVE         ${st(live)}`);
  console.log(`portfolio BLOCK-MEM 6h ${st(mem)}`);
  const removed = live.filter(s => !mem.includes(s)), added = mem.filter(s => !live.includes(s));
  console.log(`  removed ${removed.length} live trades (${removed.filter(s => s.per[d].R > 0).length} winners, sumR ${f(sum(removed.map(s => s.per[d].R)))}); displaced-in ${added.length} (sumR ${f(sum(added.map(s => s.per[d].R)))})`);
  const all = bootMonthDiff(mem, live, d);
  console.log(`  sumR diff (mem − live) ${f(all.diff)} [90% CI ${f(all.lo)}, ${f(all.hi)}]`);
  const halfs = [['year 1', s => s.closeMs < SPLIT], ['recent', s => s.closeMs >= SPLIT]].map(([lab, fn]) => {
    const dd = sum(mem.filter(fn).map(s => s.per[d].R)) - sum(live.filter(fn).map(s => s.per[d].R));
    console.log(`  ${lab}: diff ${f(dd)}`);
    return dd;
  });
  Object.assign(verdict, { [`c${d}`]: all.lo > 0, [`d${d}`]: halfs.every(x => x >= 0), [`pdiff${d}`]: all.diff });
}

console.log('\nPRE-REGISTERED VERDICT (primary = +15 min, 6h window, any block)');
const a = verdict.n15 >= 15;
const e = Math.sign(verdict.dsign0) === Math.sign(verdict.dsign15) && Math.sign(verdict.pdiff0) === Math.sign(verdict.pdiff15);
console.log(` a(n≥15)=${a} (n=${verdict.n15})  b(diff CI<0)=${verdict.b15}  c(portfolio CI>0)=${verdict.c15}  d(both halves ≥0)=${verdict.d15}  e(+0 same sign)=${e}`);
console.log(` → ${!a ? 'INCONCLUSIVE (H3: too rare)' : (verdict.b15 && verdict.c15 && verdict.d15 && e) ? 'PASS' : 'FAIL'}`);
fs.writeFileSync(`${DIR}/leg_rolloff_signals.json`, JSON.stringify({ allowed, blocks }));
