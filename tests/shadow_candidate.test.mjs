/**
 * Shadow of the Part 27 candidate (src/shadow_candidate.js). It must never place an order, must
 * apply the frozen thresholds exactly, take the stop when a bar touches both levels, open at most
 * one hypothetical position, and swallow its own errors.
 *
 *   npm run test:shadow
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ShadowCandidate, { RULE, evaluate, computeFeatures, stepExit, stopDistance, inSession, summarise, wilderAtr, ema } from '../src/shadow_candidate.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const silent = { info() {}, warn() {}, error() {}, debug() {} };

// --- rule thresholds
const base = { pos20: 0.9, body: 0.05, range: 1.0, spread: 1.0, atr: 15, close: 4000 };
ok(evaluate(base, 19)?.signal === 'LONG' && evaluate(base, 19).tpRR === 2, 'long fires at 19h near the 20-day high with a small candle');
ok(evaluate(base, 18) === null, 'long needs hour >= 19');
ok(evaluate({ ...base, body: 0.5 }, 20) === null, 'long needs a small signal candle');
ok(evaluate({ ...base, pos20: 0.5 }, 20) === null, 'long needs the top of the 20-day range');
const bear = { pos20: 0.3, body: -0.5, range: 1.0, spread: -0.5, atr: 15, close: 4000 };
ok(evaluate(bear, 10)?.signal === 'SHORT' && evaluate(bear, 10).tpRR === 1.5, 'short fires on bearish spread and a wide candle');
ok(evaluate(bear, 20) === null, 'short needs hour <= 19');
ok(evaluate({ ...bear, range: 0.5 }, 10) === null, 'short needs range >= 0.80 ATR');
ok(evaluate({ ...bear, spread: -0.1 }, 10) === null, 'short needs EMA3 below EMA21 by 0.29 ATR');
ok(evaluate(null, 10) === null, 'no features, no signal');
ok(Object.isFrozen(RULE), 'rule is frozen');

// --- stop clamp, session
ok(stopDistance(20) === 20 && stopDistance(1) === 2 && stopDistance(10) === 15, 'stop = 1.5 ATR clamped $2-$20');
ok(inSession(Date.parse('2026-12-01T10:00:00Z')) && !inSession(Date.parse('2026-12-01T23:00:00Z')) && !inSession(Date.parse('2026-12-05T10:00:00Z')), 'session 08-22 UK, weekdays');

// --- indicators / features
const flat = Array.from({ length: 120 }, (_, i) => ({ time: new Date(Date.parse('2026-11-01T00:00:00Z') + i * 3600e3), open: 100, high: 101, low: 99, close: 100 }));
ok(Math.abs(wilderAtr(flat) - 2) < 1e-9, 'ATR of constant 2-wide bars is 2');
ok(ema([5, 5, 5], 3).at(-1) === 5, 'EMA of a constant is the constant');
const daily = Array.from({ length: 25 }, () => ({ high: 110, low: 90, close: 100 }));
const f = computeFeatures(flat, daily);
ok(f && Math.abs(f.pos20 - 0.5) < 1e-9 && f.body === 0 && Math.abs(f.range - 1) < 1e-9 && Math.abs(f.spread) < 1e-9, 'features on flat data');
ok(computeFeatures(flat.slice(0, 50), daily) === null, 'too few H1 bars -> null');

// --- exit walk
const pos = { signal: 'LONG', entry: 100, sl: 10, stop: 90, tp: 120, entryTime: 0, lastBarTime: -1 };
const bar = (t, o, h, l, c) => ({ time: new Date(t).toISOString(), open: o, high: h, low: l, close: c });
let r = stepExit(pos, [bar(0, 100, 105, 95, 104), bar(300e3, 104, 121, 103, 120)]);
ok(r.closed && r.reason === 'TP' && Math.abs(r.R - (2 - 0.03)) < 1e-9, 'target hit pays tpRR minus spread');
r = stepExit(pos, [bar(0, 100, 125, 85, 100)]);
ok(r.closed && r.reason === 'STOP' && Math.abs(r.R - (-1 - 0.03)) < 1e-9, 'bar touching both levels takes the stop');
r = stepExit(pos, [bar(0, 100, 105, 95, 104)]);
ok(!r.closed && r.lastBarTime === 0, 'no exit keeps the position and advances the cursor');
r = stepExit({ ...pos, lastBarTime: 0 }, [bar(0, 100, 125, 85, 100)]);
ok(!r.closed, 'bars already processed are skipped');
r = stepExit(pos, [bar(121 * 3600e3, 107, 108, 106, 107)]);
ok(r.closed && r.reason === 'TIME' && Math.abs(r.R - (0.7 - 0.03)) < 1e-9, '120h time exit at the bar open');
const sp = { signal: 'SHORT', entry: 100, sl: 10, stop: 110, tp: 85, entryTime: 0, lastBarTime: -1 };
r = stepExit(sp, [bar(0, 100, 101, 84, 86)]);
ok(r.closed && r.reason === 'TP' && Math.abs(r.R - (1.5 - 0.03)) < 1e-9, 'short target');

// --- summary
const s = summarise([{ signal: 'LONG', R: 2 }, { signal: 'SHORT', R: -1 }, { signal: 'SHORT', R: -1 }]);
ok(s.all.n === 3 && s.all.wins === 1 && s.all.sumR === 0 && s.all.pf === 1 && s.short.n === 2, 'summary tally');

// --- class: opens one hypothetical trade, never calls an order method, survives client errors
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'));
const calls = []; const notes = [];
const now = Date.parse('2026-12-01T10:00:40Z'); // Tuesday 10:00 UK
const h1 = Array.from({ length: 150 }, (_, i) => { const t = now - 40e3 - (150 - i) * 3600e3, p = 4200 - i * 2; return { time: new Date(t), open: p + 2, high: p + 12, low: p - 12, close: p, complete: true }; });
const client = new Proxy({
  getCandles: async () => Array.from({ length: 25 }, () => ({ high: 4500, low: 3800, close: 4000, complete: true })),
  getPrice: async () => ({ mid: 3900, bid: 3899.85, ask: 3900.15, spread: 0.3, tradeable: true }),
  makeRequest: async () => ({ candles: [{ complete: true, time: new Date(Math.floor(now / 300e3) * 300e3).toISOString(), mid: { o: '3900', h: '3901', l: '3860', c: '3865' } }] }),
}, { get: (t, k) => { calls.push(k); return t[k]; } });
const sh = new ShadowCandidate(client, silent, dir, async m => notes.push(m));
await sh.checkEntry(h1, now);
ok(sh.state.open && sh.state.open.signal === 'SHORT' && sh.state.open.stop === 3920 && sh.state.open.tp === 3870, 'opens a hypothetical short with a $20 stop and 1.5R target');
ok(notes.length === 1 && /Hypothetical only/.test(notes[0]), 'Telegram open message says hypothetical');
await sh.checkEntry(h1, now);
ok(sh.state.nextId === 2, 'same candle is not evaluated twice');
await sh.checkExit();
ok(sh.state.open === null && sh.readTrades().length === 1 && sh.readTrades()[0].reason === 'TP', 'closes at target and writes the trade');
ok(sh.state.cooldownUntil > now && notes.length === 2 && /Tally: 1 trades/.test(notes[1]), 'cooldown set and close message carries the tally');
ok(!calls.some(k => /order|trade|close|modify/i.test(String(k))), 'never touches an order/trade method');
const sh2 = new ShadowCandidate(client, silent, dir);
ok(sh2.state.cooldownUntil === sh.state.cooldownUntil, 'state survives a restart');
const bad = new ShadowCandidate({ getCandles: async () => { throw new Error('503'); } }, silent, fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-')));
await bad.onScan(h1.map(c => ({ ...c, time: new Date(Date.now() - 3600e3 - 30e3) })));
ok(true, 'client errors are swallowed by onScan');
ok(/No verdict before 50 trades/.test(sh.report()), 'report renders');

console.log(`shadow_candidate: ${n} assertions passed`);
