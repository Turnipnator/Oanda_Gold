/**
 * Shadow of the "Part 27" forward-test candidate (research_notes.md, frozen Nov 27 2026).
 *
 * NOTHING HERE PLACES AN ORDER. Each completed H1 candle is checked against the frozen rule; a
 * match opens a hypothetical trade at the live mid price, which is then walked forward on M5 mid
 * candles until its stop, target or 120h time exit. Every open and close is logged, written to
 * /app/data and sent to Telegram, so the candidate builds a forward record that was not available
 * when it was fitted.
 *
 * The thresholds are the exact values fitted on Dec 1 2025 - Nov 27 2026. Do not tune them: the
 * whole point is that they were fixed before any of these trades happened.
 */
import fs from 'fs';
import path from 'path';

export const RULE = Object.freeze({
  name: 'Part 27 candidate',
  frozenAt: '2026-11-27',
  long: { pos20Min: 0.8033097045987756, hourMin: 19, bodyMax: 0.1331929915132972, tpRR: 2 },
  short: { spreadMin: 0.29067434779207424, rangeMin: 0.7984685653955933, hourMax: 19, tpRR: 1.5 },
  atrPeriod: 14, slAtrMult: 1.5, slMin: 2, slMax: 20,
  sessionStartHour: 8, sessionEndHour: 22,
  cooldownMs: 2 * 3600e3, maxHoldMs: 120 * 3600e3,
  spreadCost: 0.30,               // flat $ cost per trade, as in the research scoring
  maxCandleAgeMs: 20 * 60e3,      // only act on a candle that closed in the last 20 minutes
});

const HOUR = 3600e3;
const ms = t => (t instanceof Date ? t.getTime() : Date.parse(t));

/** EMA seeded with the first value (same as the research script). */
export function ema(values, n) {
  const k = 2 / (n + 1), out = new Array(values.length);
  let e = values[0];
  for (let i = 0; i < values.length; i++) { e = i ? values[i] * k + e * (1 - k) : values[0]; out[i] = e; }
  return out;
}

/** Wilder ATR; returns the latest value, or NaN if there are too few bars. */
export function wilderAtr(bars, n = 14) {
  if (bars.length <= n) return NaN;
  let a = 0;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    a = i <= n ? a + tr / n : (a * (n - 1) + tr) / n;
  }
  return a;
}

/** UK wall-clock hour (0-23) for a timestamp. */
export function ukHour(t) {
  return +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hourCycle: 'h23' }).format(new Date(t));
}

/**
 * Features of the last completed H1 candle. `h1` and `daily` are completed candles, oldest first.
 * Returns null when there is not enough data.
 */
export function computeFeatures(h1, daily) {
  if (!h1 || h1.length < 100 || !daily || daily.length < 20) return null;
  const closes = h1.map(c => c.close), last = h1[h1.length - 1];
  const atr = wilderAtr(h1, RULE.atrPeriod);
  if (!(atr > 0)) return null;
  const e3 = ema(closes, 3).at(-1), e21 = ema(closes, 21).at(-1);
  const d20 = daily.slice(-20);
  const hi20 = Math.max(...d20.map(c => c.high)), lo20 = Math.min(...d20.map(c => c.low));
  if (!(hi20 > lo20)) return null;
  return {
    close: last.close, atr,
    pos20: (last.close - lo20) / (hi20 - lo20),   // 0 = 20-day low, 1 = 20-day high
    body: (last.close - last.open) / atr,          // signed, in ATRs
    range: (last.high - last.low) / atr,
    spread: (e3 - e21) / atr,                      // > 0 bullish, < 0 bearish
  };
}

/** Apply the frozen rule. `hour` is the UK hour of the fill. Long is checked first, as in research. */
export function evaluate(f, hour) {
  if (!f) return null;
  const L = RULE.long, S = RULE.short;
  if (f.pos20 >= L.pos20Min && hour >= L.hourMin && f.body <= L.bodyMax) return { signal: 'LONG', tpRR: L.tpRR };
  if (-f.spread >= S.spreadMin && f.range >= S.rangeMin && hour <= S.hourMax) return { signal: 'SHORT', tpRR: S.tpRR };
  return null;
}

/** Fill must land 08:00-21:59 UK on a weekday (UTC day, as in research). */
export function inSession(t) {
  const h = ukHour(t), dow = new Date(t).getUTCDay();
  return h >= RULE.sessionStartHour && h < RULE.sessionEndHour && dow !== 0 && dow !== 6;
}

export function stopDistance(atr) {
  return Math.max(RULE.slMin, Math.min(RULE.slMax, atr * RULE.slAtrMult));
}

/**
 * Walk an open hypothetical position over M5 bars (oldest first, completed only). Bars at or before
 * pos.lastBarTime are skipped. The stop is checked before the target inside a bar. Returns
 * { closed: false, lastBarTime } or { closed: true, exitPrice, exitTime, reason, R }.
 */
export function stepExit(pos, bars) {
  const d = pos.signal === 'LONG' ? 1 : -1;
  let lastBarTime = pos.lastBarTime || 0;
  const done = (exitPrice, t, reason) => ({
    closed: true, exitPrice, exitTime: t, reason, lastBarTime: t,
    R: d * (exitPrice - pos.entry) / pos.sl - RULE.spreadCost / pos.sl,
  });
  for (const b of bars) {
    const t = ms(b.time);
    if (t <= lastBarTime) continue;
    if (t - pos.entryTime > RULE.maxHoldMs) return done(b.open, t, 'TIME');
    if (d > 0 ? b.low <= pos.stop : b.high >= pos.stop) return done(pos.stop, t, 'STOP');
    if (d > 0 ? b.high >= pos.tp : b.low <= pos.tp) return done(pos.tp, t, 'TP');
    lastBarTime = t;
  }
  return { closed: false, lastBarTime };
}

/** Tally of closed shadow trades. */
export function summarise(trades) {
  const stat = set => {
    const n = set.length, sumR = set.reduce((s, t) => s + t.R, 0);
    const gw = set.filter(t => t.R > 0).reduce((s, t) => s + t.R, 0), gl = -set.filter(t => t.R <= 0).reduce((s, t) => s + t.R, 0);
    return { n, wins: set.filter(t => t.R > 0).length, sumR, meanR: n ? sumR / n : 0, pf: gl ? gw / gl : null };
  };
  return { all: stat(trades), long: stat(trades.filter(t => t.signal === 'LONG')), short: stat(trades.filter(t => t.signal === 'SHORT')) };
}

export default class ShadowCandidate {
  /**
   * @param {object} client  OandaClient (getCandles, getPrice, makeRequest)
   * @param {object} logger
   * @param {string} dataDir
   * @param {function} notify  async (markdownText) => void; may be a no-op
   */
  constructor(client, logger, dataDir, notify = async () => {}, symbol = 'XAU_USD') {
    this.client = client; this.logger = logger; this.notify = notify; this.symbol = symbol;
    this.stateFile = path.join(dataDir, 'shadow_candidate_state.json');
    this.tradesFile = path.join(dataDir, 'shadow_candidate_trades.jsonl');
    this.state = { lastCandleTime: 0, open: null, cooldownUntil: 0, nextId: 1 };
    try {
      if (fs.existsSync(this.stateFile)) this.state = { ...this.state, ...JSON.parse(fs.readFileSync(this.stateFile, 'utf8')) };
    } catch (e) { this.logger.warn(`Shadow: could not load state (${e.message}) - starting clean`); }
    this.logger.info(`👻 Shadow candidate active (${RULE.name}, frozen ${RULE.frozenAt}) - hypothetical only, no orders${this.state.open ? `, resuming open ${this.state.open.signal} #${this.state.open.id}` : ''}`);
  }

  save() {
    try { fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2)); }
    catch (e) { this.logger.warn(`Shadow: could not save state: ${e.message}`); }
  }

  readTrades() {
    try {
      if (!fs.existsSync(this.tradesFile)) return [];
      return fs.readFileSync(this.tradesFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    } catch (e) { this.logger.warn(`Shadow: could not read trades: ${e.message}`); return []; }
  }

  /** Called once per market scan with the completed H1 candles (oldest first). Never throws. */
  async onScan(h1) {
    try {
      if (this.state.open) await this.checkExit();
      await this.checkEntry(h1);
    } catch (e) {
      this.logger.warn(`Shadow candidate error (ignored, live trading unaffected): ${e.message}`);
    }
  }

  async checkEntry(h1, now = Date.now()) {
    const last = h1[h1.length - 1];
    const candleTime = ms(last.time);
    if (candleTime <= this.state.lastCandleTime) return;      // one evaluation per H1 candle
    this.state.lastCandleTime = candleTime; this.save();
    if (now - (candleTime + HOUR) > RULE.maxCandleAgeMs) return; // stale (restart, weekend)
    if (this.state.open || now < this.state.cooldownUntil || !inSession(now)) return;

    const daily = (await this.client.getCandles(this.symbol, 'D', 30)).filter(c => c.complete);
    const f = computeFeatures(h1, daily), hour = ukHour(now), hit = evaluate(f, hour);
    if (!hit) return;
    const price = await this.client.getPrice(this.symbol);
    if (!price || price.tradeable === false || !(price.mid > 0)) { this.logger.warn('Shadow: signal skipped - no tradeable price'); return; }

    const d = hit.signal === 'LONG' ? 1 : -1, sl = stopDistance(f.atr), entry = price.mid;
    const pos = {
      id: this.state.nextId++, signal: hit.signal, entry, sl, tpRR: hit.tpRR,
      stop: entry - d * sl, tp: entry + d * hit.tpRR * sl,
      entryTime: now, lastBarTime: Math.floor(now / 300e3) * 300e3 - 1, // include the entry M5 bar
      candleTime: new Date(candleTime).toISOString(), hourUK: hour, liveSpread: price.spread,
      features: { pos20: +f.pos20.toFixed(3), body: +f.body.toFixed(3), range: +f.range.toFixed(3), spread: +f.spread.toFixed(3), atr: +f.atr.toFixed(2) },
    };
    this.state.open = pos; this.save();
    this.logger.info(`👻 SHADOW OPEN #${pos.id} ${pos.signal} @ $${entry.toFixed(2)}, stop $${pos.stop.toFixed(2)}, target $${pos.tp.toFixed(2)} (${pos.tpRR}R) - hypothetical, no order placed`);
    await this.notify(
      `👻 *SHADOW ${pos.signal} opened* (#${pos.id})\n` +
      `_Hypothetical only - no real trade_\n\n` +
      `Entry: $${entry.toFixed(2)}\nStop: $${pos.stop.toFixed(2)} ($${sl.toFixed(2)})\nTarget: $${pos.tp.toFixed(2)} (${pos.tpRR}R)\n` +
      `Rule: ${RULE.name}`
    );
  }

  async checkExit() {
    const pos = this.state.open;
    const from = new Date(Math.max(pos.lastBarTime + 1, pos.entryTime - 300e3)).toISOString();
    const data = await this.client.makeRequest('GET', `/v3/instruments/${this.symbol}/candles?granularity=M5&price=M&count=2000&from=${encodeURIComponent(from)}`);
    const bars = (data.candles || []).filter(c => c.complete).map(c => ({ time: c.time, open: +c.mid.o, high: +c.mid.h, low: +c.mid.l, close: +c.mid.c }));
    const res = stepExit(pos, bars);
    pos.lastBarTime = res.lastBarTime;
    if (!res.closed) { this.save(); return; }

    const trade = {
      id: pos.id, rule: RULE.name, signal: pos.signal, entry: pos.entry, stop: pos.stop, tp: pos.tp, sl: pos.sl, tpRR: pos.tpRR,
      entryTime: new Date(pos.entryTime).toISOString(), exitTime: new Date(res.exitTime).toISOString(),
      exitPrice: res.exitPrice, reason: res.reason, R: +res.R.toFixed(3),
      hourUK: pos.hourUK, liveSpread: pos.liveSpread, features: pos.features,
    };
    try { fs.appendFileSync(this.tradesFile, JSON.stringify(trade) + '\n'); }
    catch (e) { this.logger.warn(`Shadow: could not write trade: ${e.message}`); }
    this.state.open = null; this.state.cooldownUntil = res.exitTime + RULE.cooldownMs; this.save();

    const s = summarise(this.readTrades()).all;
    this.logger.info(`👻 SHADOW CLOSE #${trade.id} ${trade.signal} ${trade.reason} @ $${trade.exitPrice.toFixed(2)}, ${trade.R >= 0 ? '+' : ''}${trade.R.toFixed(2)}R | tally ${s.n} trades, ${s.wins}W, sum ${s.sumR.toFixed(2)}R`);
    await this.notify(
      `👻 *SHADOW ${trade.signal} closed* (#${trade.id}) ${trade.R > 0 ? '✅' : '❌'}\n` +
      `_Hypothetical only - no real trade_\n\n` +
      `Exit: $${trade.exitPrice.toFixed(2)} (${trade.reason})\nResult: ${trade.R >= 0 ? '+' : ''}${trade.R.toFixed(2)}R\n\n` +
      `Tally: ${s.n} trades, ${s.wins} wins, ${s.sumR >= 0 ? '+' : ''}${s.sumR.toFixed(2)}R total`
    );
  }

  /** Markdown report for the /shadow Telegram command. */
  report() {
    const s = summarise(this.readTrades()), o = this.state.open;
    const line = (lab, x) => `${lab}: ${x.n} trades, ${x.wins} wins, ${x.sumR >= 0 ? '+' : ''}${x.sumR.toFixed(2)}R total, ${x.meanR >= 0 ? '+' : ''}${x.meanR.toFixed(2)}R avg${x.pf !== null && x.n ? `, PF ${x.pf.toFixed(2)}` : ''}`;
    return `👻 *SHADOW: ${RULE.name}*\n_Hypothetical only - frozen ${RULE.frozenAt}_\n\n` +
      `${line('All', s.all)}\n${line('Longs', s.long)}\n${line('Shorts', s.short)}\n\n` +
      (o ? `Open: ${o.signal} #${o.id} @ $${o.entry.toFixed(2)}, stop $${o.stop.toFixed(2)}, target $${o.tp.toFixed(2)}` : 'Open: none') +
      `\n\nNo verdict before 50 trades.`;
  }
}
