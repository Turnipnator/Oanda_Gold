# Research Notes — "Best EMA Trend strategy" search (started Jul 1 2026)

## Question
Find the best achievable version of the gold bot's strategy: minimise losses, maximise winners.
Prompted by EMA Trend going net-negative (−£1,765 / 33 trades, PF 0.71) after 3 big stops incl. a −£1,817 on Jul 1.

## Sub-questions (decompose)
- Q1. Does the EMA Trend *entry* have a real edge over a LONG history (not just 33 live trades)?
- Q2. Which entry params maximise expectancy out-of-sample? (ADX_MIN, RSI band, PULLBACK_PCT, HTF, direction, leg filter)
- Q3. Best stop method (ATR mult / caps) to minimise loss size without killing edge?
- Q4. Best exit (fixed TP vs trail vs partial vs time-stop) given the entries?
- Q5. Does a REGIME filter (volatility / trend-strength / session) separate winners from losers?
- Q6. Is a fundamentally different entry (breakout, MA, mean-revert) better on Oanda H1?

## Competing hypotheses
- H_A: Entries have genuine edge; recent losses = variance + C/sizing misconfig. Fix stops+sizing → profitable. 
- H_B: Entries are ~break-even/negative on Oanda H1 (IG numbers never transferred); no tuning saves it → need different entry.
- H_C: Edge is regime-dependent (works in strong trend, bleeds in chop); a regime gate is the missing piece.

## Method
- Faithful backtest: import REAL `EmaTrendStrategy` + `TechnicalAnalysis` (same `technicalindicators` lib) → identical entry logic.
- H1-close entries (one of two live paths; realtime-30s + MTF-M15 pullback NOT modelled → LIMITATION, flag it).
- Management replicated from index.js: SL=clamp(ATR×1.5,min,max); TP=2×SL; BE at 30% of TP (monotonic); pre-BE $1.50 trail armed at $2; post-BE ATR×1.5 trail clamped to SL bounds. Simulated on M5 candles.
- 24 months H1/H4/M5 cached from Oanda (varied regimes: 2024 chop, 2025 rally, 2026).
- Report expectancy(R), PF, WR, maxDD in R (sizing-neutral). Then £ with honest sizing.
- Guard overfitting: walk-forward train/test split; label confidence HIGH/MED/LOW.

## Baseline live params (VPS, Jul 1 2026)
FAST/MED/SLOW 3/8/21, ATR_PERIOD 14, ATR_SL_MULT 1.5, MIN_SL $2, MAX_SL $40 (C), TP_RR 2.0,
ADX_MIN 25 +rising, PULLBACK 0.3%, RSI long 15-60 / short 35-85, HTF H4, leg filter 2.0× enforced,
BE 30% of TP, pre-BE trail $1.50 @ $2 activation, ALLOW_SHORT true, MTF on (not modelled).

## Findings

### Engine build (Jul 1)
- Faithful engine drives real EmaTrendStrategy + indicators; management replicated on M5. 24mo (2024-08→2026-07).
- Two harness bugs found & fixed (both would have misled): (1) HTF used in-progress H4 candle = lookahead; (2) H1 entry timing replayed the entry candle's own bars. (3) zsh does NOT word-split `$VAR` → all `env $BASE_ENV node` runs silently used config.js DEFAULTS. Now driven by Node runner with explicit env. CONFIDENCE these are fixed: HIGH (baseline now reproduces short-heavy behaviour; funnel sane).
- LIMITATION: H1-close entries only (live also has realtime-30s + MTF-M15 pullback paths → live gets better fills & more trades). Flat $0.30 spread cost. So ABSOLUTE R is conservative/approximate; use for RELATIVE comparison. CONFIDENCE MED on absolute, HIGH on relative ranking.

### 24-month baseline (live config: both dirs, 24h, $40 cap)
- **NET NEGATIVE: expR −0.032, PF 0.80, 199 trades, WR 79%, maxDD 11.5R.** [HIGH]
- Damage is ENTIRELY the short side: 152 shorts @ expShort −0.047; 47 longs @ +0.017. [HIGH]
  → Overturns the live-2026 impression that shorts are the good side. 2026 was a clean downtrend; across a full cycle shorts bleed. H_C (regime-dependent) supported.

### Single-lever sweeps [MED — one-at-a-time, pre walk-forward]
- SESSION: **07-21 UTC → expR +0.022, PF 1.18, DD 4.8** (best single lever). Asian 00-08 → PF 0.55. Mechanistic (liquidity) + matches old breakout-era lesson. [HIGH rationale]
- DIRECTION: long-only +0.017 PF 1.15; RSI_SELL_MIN 45 (stricter shorts) +0.025 PF 1.18 (shorts flip +0.042).
- STOP: MAX_SL $20 (−0.012, PF 0.93) and ATR_SL_MULT 1.0 (−0.009, PF 0.96) both BEAT the $40 (C) cap (−0.032). $8 cap = worst (WR 67%, DD 19.8 — whipsaws confirmed). Sweet spot ~$20.
- EXIT: hard-TP-no-trail = disaster (WR 30%, −0.123). BE+trail essential. Loosening pre-BE trail to $4 helps modestly (−0.011). BE_TRIGGER/TP_RR ~no effect. → confirms exit is near-optimal; small gains only.
- ADX_MIN 20 slightly better than 25/30; PULLBACK/leg filter minor.

### Walk-forward (TRAIN 2024-08..2025-10 bull / TEST 2025-11..2026-07 incl 2026 downtrend)
Robust = positive in BOTH windows (not just full). Distrust big TEST numbers on tiny n.
- baseline: TRAIN −0.080 / TEST +0.038 → NOT robust (its +full was a mirage; negative in the 15mo train).
- session-only: TRAIN −0.015 → not enough alone.
- **BALANCED sess+RSI45+$20+ADX20: FULL +0.117 PF2.23 n76 / TRAIN +0.088 PF1.99 / TEST +0.159 PF2.40. DD 2R. Robust ✓** Keeps shorts (TEST expShort +0.185 — quality shorts work in the downtrend). ~3.3 trades/mo. ~£3,987/24mo @£450/R.
- LONGBIAS sess+long+$20+ADX20: FULL +0.135 PF3.29 n53 / TRAIN +0.124 / TEST +0.146. DD 1.1R. Robust ✓ but 0 shorts → starves in downtrends, ignores the short edge the live bot actually captured.

## CONCLUSION
**Most-supported (H_C confirmed): the edge is real but REGIME-GATED. Three robust levers flip PF 0.80 → 2.2:**
1. SESSION filter (skip Asian 00-08 UK) — biggest, most defensible lever (liquidity; matches old breakout-era lesson). `TRADING_START_HOUR=8, TRADING_END_HOUR=22`.
2. Tighten stop cap $40→$20 (`EMA_TREND_MAX_SL=2000`) — beats both $8 (whipsaw, WR 67%) and $40 (tail). Partially reverts "C".
3. Quality shorts: `EMA_TREND_RSI_SELL_MIN=45` (not 35) — keeps shorts but skips exhausted-oversold ones (the exact profile of the big losers). REVERSES the Jun 8 40→35 change (that optimised frequency, not quality).
   + `EMA_TREND_ADX_MIN=20` (25→20) for more trades. Keep ALLOW_SHORT=true (balanced beats long-only in £ & adaptivity).

**Ruled out:** exit tuning (hard-TP-no-trail = 30% WR disaster; BE/trail near-optimal — matches [[payoff-asymmetry-structural]]); pullback%/leg-threshold (minor); long-only (robust but starves in downtrend). The $40 "C" cap is net worse than $20 over a full cycle.

**Open questions / confidence:** TEST n=27 (balanced) — MED sample. Engine models H1-close only (no MTF/realtime fills) → absolute £ approximate, relative ranking HIGH. 4 knobs stacked, but each individually supported AND combo holds out-of-sample. Session filter alone is the safe minimum if we want just one change.

**Next actions:** (1) deploy BALANCED as .env change (paper) — user green-light; (2) after ~15-20 trades, validate live vs backtest; (3) revisit honest sizing before real money (unchanged concern).

---

## PART 2 — Cross-strategy comparison (Jul 1 2026): EMA Trend vs Triple Confirmation vs Breakout+ADX
Same 24mo, faithful multi-strategy engine (`backtest_engine2.js` drives each REAL strategy class). Native exit = each strategy's own; Common exit = EMA-Trend ATR mgmt (isolates ENTRY edge). Walk-forward train/test.

### The unifying insight [HIGH]
- **COMMON-exit (tight ATR mgmt on all three) is negative-to-breakeven for EVERY strategy:** EMA −0.032, Triple −0.005, Breakout −0.009. → No strategy's ENTRIES have a standalone edge under tight management. The edge lives in the EXIT + regime, not the entry signal.
- Trailing-only ("let winners run") rescues BREAKOUT entries (momentum → sustained moves) but NOT EMA pullback entries (fade → reverse; tested separately). Exit must match entry character.

### Native-exit head-to-head (+ session filter where it helps)
| Contender | expR | PF | maxDD | WR | trades/mo | robust | profile |
|---|---|---|---|---|---|---|---|
| **EMA BALANCED (deployed)** | +0.117 | **2.23** | **2R** | 87% | 3.3 | ✓ | high-WR grind, tiny DD |
| Triple native + session | +0.035 | 1.06 | 18.7R | 43% | 5.6 | ✗ (train −) | breakeven, deep DD |
| Breakout native + session | +0.114 | 1.18 | 20.3R | 43% | 6.2 | ✓ | trend-ride (session HURTS it) |
| Breakout native (24h) | +0.133 | 1.21 | 12R | 43% | 9.8 | ✓ | best raw return, deep DD |

### Verdict [confidence noted]
- **Triple Confirmation: RULE OUT.** Breakeven at best (native full +0.035 PF1.06; common −0.005), not robust (train negative), 18R DD. No reason to switch. [HIGH]
- **EMA BALANCED: best RISK-ADJUSTED (expR/DD = 0.058 vs breakout 0.011 — ~5× better).** Tiny 2R DD, 87% WR, robust. Stays the primary. [HIGH]
- **Breakout native (trailing-only): highest RAW return (~£13.5k vs £4k) & robust, BUT** (a) 12-20R drawdowns, 43% WR (long losing streaks); (b) FIDELITY CAVEAT [LOW-MED trust]: this is the RAW candle-close version (ENABLE_MTF=false, no realtime/momentum/fakeout filters) — i.e. it OMITS exactly the realtime whipsaws that made the LIVE breakout strategy fail (33% live WR → abandoned for EMA Trend). The backtest likely FLATTERS it. Do NOT switch on this number alone.
- Session filter is EMA-Trend-specific (liquidity-sensitive pullbacks); it HURTS breakout (which rides Asian-session momentum too).

### CONCLUSION (Part 2)
Keep EMA BALANCED as primary (best risk-adjusted, deployed). Triple ruled out. Breakout-trailing is an intriguing higher-return/higher-DD trend sleeve worth a *separate* faithful study (with the live realtime/MTF machinery, not the raw version) IF more return is wanted and the drawdown is acceptable — not a drop-in switch. Biggest scientific takeaway: entry choice barely matters under tight mgmt; EXIT+regime is the edge.

---

## PART 3 — Breakout-trailing sleeve deep study (Jul 1 2026). Scripts: `backtest_engine2.js` + bk_study/dump2/stress (scratchpad).

### Robustness [HIGH] — the edge is NOT curve-fit
Native trailing-only, swept walk-forward: ROBUST✓ (positive train AND test) across lookback 5/10/15/20/25, trail $1–2.5, activation $2–7. Tighter = better in-sample (lookback 5 +0.25R; stop $2 +0.30R) BUT tight stops are exactly where realtime whipsaws bite → discount them. The LIVE $5.50 stop backtests NEGATIVE.

### Diversification [HIGH] — genuine, but doesn't improve efficiency
Monthly-return correlation with EMA BALANCED = **−0.02** (uncorrelated; worst months don't coincide). Combined portfolio (R-units, 1.0 = EMA per-trade risk):
| portfolio | totalR | maxDD | ret/DD |
|---|---|---|---|
| EMA only | 8.9 | 2.0 | **4.34** |
| EMA + 0.25× BK | 16.4 | 4.2 | 3.86 |
| EMA + 0.5× BK | 23.9 | 6.9 | 3.45 |
| EMA + 1.0× BK | 38.9 | 13.0 | 3.00 |
| BK only | 30.1 | 12.1 | 2.49 |
A sleeve ~doubles return but ~doubles DD; risk-adjusted quality falls (BK's standalone 2.49 drags the blend). Diversification shaves ~1R off DD vs naive-sum, not enough to win on efficiency.

### FATAL FLAW [HIGH] — the edge lives entirely inside transaction costs
Entry-cost stress (breakout is 226 trades w/ tiny per-trade edge):
| cost/trade | FULL expR | verdict |
|---|---|---|
| $0.30 (idealized) | +0.133 | robust |
| **$0.75** | **−0.017** | edge GONE |
| $1.00 | −0.100 | negative |
| $1.50 | −0.267 | deeply negative |
Live breakout ran ~$1.30–1.50 spread + realtime-entry slippage → squarely negative. **This is exactly why live breakout failed (33% WR) and was abandoned.** Contrast — EMA BALANCED cost sensitivity: $0.75→+0.083, $1.00→+0.064, breaks even only ~$2.00. EMA is ~3× more cost-robust (76 trades, bigger stops, higher per-trade edge).

### CONCLUSION (Part 3) — DO NOT run the breakout sleeve
The backtest edge is an artifact of idealized costs. It is robust across *parameters* but NOT across the one variable that actually sank it live — cost/fills. Beautiful diversification profile (−0.02 corr), but the edge isn't real net of realistic transaction costs. This retroactively validates abandoning breakout and choosing EMA Trend. **Final: EMA BALANCED stays the sole strategy.** Return-boosting should come from honest sizing / letting the proven edge compound, not from adding a cost-fragile sleeve.

---

## PART 4 — Silver (XAG_USD) instrument-expansion replay (Aug 12 2026). Scripts: `backtest_engine.js` + fetch2/calib/run_silver/wf/boot (scratchpad).

### Question
[[frequency-by-design-silver-next]] approved ONE lever for growing the validation sample: run the *same* EMA Trend strategy on XAG_USD, paper, own `CONFIG_REGIME` — gated on a 24-month replay first. Does silver carry the same entry edge as gold under the live `bracket-jul10` exit regime?

### Sub-questions
1. Do gold's ATR-derived stop caps ($2–$20) transfer to silver? (Prior: no.)
2. Is silver's proportionally wider spread fatal?
3. Does the session filter (the single biggest gold lever) work on silver?
4. Would silver actually accelerate sample accumulation?

### Competing hypotheses
- **H1** Edge is in the *strategy* (EMA pullback structure) → should transfer to any trending instrument.
- **H2** Edge is in the *instrument* (gold's specific session/trend microstructure) → will NOT transfer.
- **H3** Edge transfers but is eaten by silver's wider relative spread → recoverable by re-tuning stops.

### Method
Real `EmaTrendStrategy.evaluateSetup` + real `TechnicalAnalysis` (identical gating to live), `BT_EXIT=tp_only` (= bracket regime: stop + resting 2R TP, no BE, no trail). 24mo H1 entries / M5 management, pessimistic tie-breaking. Gold run over the *identical* window as a control.
**Stop-cap calibration:** gold's $20 max cap binds on 43.4% of bars; silver caps set to bind at the same rate → `MIN_SL=13` ($0.13), `MAX_SL=39` ($0.39). Spreads measured live: XAG $0.0320, XAU $0.4100.

### Evidence

Instrument character [HIGH]:
| | median ATR/price | live spread | spread as % | spread ÷ typical stop |
|---|---|---|---|---|
| Gold | 0.322% | $0.410 | 0.0093% | ~2.3% |
| Silver | 0.580% (1.8×) | $0.032 | 0.0490% (5.3×) | ~8.2% (~3× worse) |

Head-to-head, bracket exit, 24mo [HIGH]:
| run | n | E[R] | PF | WR% | sumR | ddR |
|---|---|---|---|---|---|---|
| GOLD 24/7 | 110 | +0.143 | 1.23 | 39.1 | +15.7 | 15.1 |
| **GOLD session 7-21** | **72** | **+0.304** | **1.53** | **44.4** | **+21.9** | 7.5 |
| SILV 24/7 | 100 | −0.177 | 0.77 | 31.0 | −17.7 | 23.7 |
| **SILV session 7-21** | **65** | **−0.184** | **0.76** | **30.8** | **−11.9** | 18.4 |
| SILV + 2× spread | 65 | −0.290 | 0.66 | 30.8 | −18.9 | 22.8 |
| SILV + **zero** spread | 65 | −0.077 | 0.89 | 30.8 | −5.0 | 14.0 |
| SILV wide cap $0.80 | 61 | −0.059 | 0.92 | 34.4 | −3.6 | 17.2 |
| SILV tight cap $0.25 | 66 | −0.134 | 0.82 | 33.3 | −8.9 | 15.9 |

Walk-forward [HIGH]:
| inst | FULL | TRAIN (24-08→25-11) | TEST (25-11→26-08) |
|---|---|---|---|
| GOLD | +0.304 / PF 1.53 | +0.207 / PF 1.34 | +0.431 / PF 1.82 |
| SILV | −0.184 / PF 0.76 | **−0.442 / PF 0.49** | **+0.118 / PF 1.18** |

Bootstrap 20k resamples [HIGH]: GOLD E[R] +0.304, 95% CI **[−0.030, +0.636]**; SILV E[R] −0.184, 95% CI **[−0.504, +0.229]**. Both straddle zero; silver's mass sits negative.

### Findings
1. **H2 is supported; H1 and H3 are rejected.** [HIGH] Silver is negative in every configuration tested. At **zero spread** it is still −0.077R / PF 0.89 — so this is *not* a transaction-cost problem, and re-tuning stops does not rescue it (best variant, wide cap, is still −0.059R).
2. **Silver's TP-hit rate is 30.8%, below the ~33.3% a 2R bracket needs to break even.** [HIGH] Gold clears it at 44.4%. That single number is the whole story: 45 stops / 20 TPs vs gold's 40/32.
3. **The session filter does nothing for silver** [HIGH] — gold +0.143→+0.304 (PF 1.23→1.53), silver −0.177→−0.184. The mechanism that makes gold work is absent, which is direct evidence the edge is instrument-specific, not strategy-generic.
4. **Silver's sign flips between train and test** (−0.44 → +0.12) while gold is positive in both halves. [HIGH] By the repo's own walk-forward criterion (Part 1: trustworthy only if positive in BOTH), silver fails and gold passes.
5. **It would not even solve the frequency problem.** [HIGH] Silver yields 65 in-session trades/24mo = **2.7/month**, essentially identical to gold's 3.0/month. The premise of the silver plan — meaningfully faster sample growth — is false regardless of edge.
6. Harness validated [HIGH]: the gold control reproduces the prior 24mo study exactly (n=72, PF ~1.5).

### Self-critique
- *What would disprove this?* A silver-native parameter set (different EMAs/RSI/pullback) might have edge — but that is a **new strategy search on a new instrument**, not the approved "same strategy, second instrument" lever, and would be textbook data-snooping to fit now.
- *Simpler explanation?* Silver ran $26.60→$119.34 with violent regime shifts; a pullback-continuation strategy is structurally poor in whipsaw. That IS the explanation, and it is not fixable with stop tuning.
- *Snooping check:* silver params were calibrated by a mechanical cap-binding match to gold, chosen BEFORE seeing results; the sensitivity runs bracket that choice on both sides.
- Gap [MED]: mid-price candles, no per-bar spread widening; silver spreads widen more than gold's in stress, so the true silver result is likely *worse*, not better.

### CONCLUSION (Part 4) — DO NOT run the silver sleeve
The edge is in **gold**, not in the EMA Trend rule set. Silver fails on entry quality (30.8% TP rate vs 33.3% breakeven), fails walk-forward stability, is unhelped by the session filter, and would not accelerate sample growth anyway. The one approved lever for widening the validation sample is now closed by evidence. **Sample must be earned in time on gold: ~3 trades/month, 17 more to reach 20 bracket-era trades.**

### Next steps
- Close the silver expansion item. No code changes needed (`TRADING_SYMBOL` plumbing stays unused).
- Remaining open question, unchanged: the RSI-60 cap under bracket exit (prior verdict is trail-era and possibly stale) — study at ~10 bracket trades, deploy decision at 20.

---

## PART 5 — RSI_BUY_MAX cap re-test under the bracket regime (Aug 12 2026). Scripts: `backtest_engine.js` + rsi_sweep/rsi_wf/rsi_incr/rsi_cost (scratchpad).

### Question
`EMA_TREND_RSI_BUY_MAX=60` was established as the risk-adjusted optimum — but that test predates the Jul 10 2026 bracket-exit switch. Under a trail, entering an extended move gives profit back on the retrace; under a resting 2R TP, a vertical move is the *fastest* path to target. **Has the verdict gone stale?**

### Competing hypotheses
- **H1 (stale)** The cap was compensating for the trail; under bracket it costs money and should rise.
- **H2 (durable)** High-RSI entries are genuinely worse regardless of exit; 60 stays optimal.
- **H3 (artifact)** Any gain from raising it is a bull-market artifact — the added longs only work because 2024-25 trended up.

### Evidence

Sweep, 24mo gold, session 7-21, both exit regimes [HIGH]:
| cap | BRACKET E[R] / PF / ddR / n | TRAIL E[R] / PF / ddR / n |
|---|---|---|
| 55 | +0.421 / 1.79 / 5.2 / 29 | +0.060 / 1.38 / 1.5 / 32 |
| **60 (live)** | **+0.304 / 1.53 / 7.5 / 72** | **+0.132 / 2.46 / 2.2 / 81** |
| 65 | +0.301 / 1.53 / 7.4 / 115 | +0.077 / 1.58 / 3.9 / 142 |
| 70 | +0.273 / 1.47 / 8.3 / 145 | +0.034 / 1.24 / 6.4 / 178 |
| 75 | +0.358 / 1.65 / 9.3 / 160 | +0.053 / 1.45 / 5.3 / 203 |
| 80 | **+0.371 / 1.68 / 8.2 / 167** | +0.053 / 1.46 / 5.4 / 210 |
| 85 | +0.363 / 1.66 / 8.2 / 168 | +0.048 / 1.40 / 5.4 / 211 |

**The two regimes disagree, and H1 is confirmed on its narrow claim [HIGH].** Under TRAIL, 60 is a sharp peak and raising to 70 collapses edge (0.132→0.034) and triples DD (2.2→6.4) — exactly reproducing the original finding. Under BRACKET, 60 is *not* a peak, DD is near-flat across the whole range (7.5→8.2), and total return nearly triples (sumR 21.9 → 62.0). **The "half the edge, 2× drawdown" rationale is trail-specific and does not survive the regime change.**

Sanity check [HIGH]: `E[short]` is invariant at +0.473 across every cap in the bracket runs — the lever touches only longs, as intended.

Walk-forward, bracket [HIGH]:
| cap | TRAIN E[R]/PF | TEST E[R]/PF |
|---|---|---|
| 60 | +0.207 / 1.34 | **+0.431 / 1.82** |
| 65 | +0.263 / 1.45 | +0.354 / 1.64 |
| 70 | +0.324 / 1.57 | +0.200 / 1.33 |
| 75 | +0.448 / 1.86 | +0.217 / 1.36 |
| 80 | +0.464 / 1.90 | +0.225 / 1.38 |

**H3 is largely confirmed [HIGH].** The full-period peak at 75–80 lives in TRAIN (the 2024-08→2025-11 bull run). In TEST — which includes the 2026 downtrend — high caps degrade to ~0.22 while cap 60 *improves* to 0.431. Cap 60 is the only setting whose out-of-sample result beats its in-sample result.

Incremental analysis — the trades each cap increase unlocks [HIGH]:
| increment | n | E[R] | sumR | 95% CI |
|---|---|---|---|---|
| 60→65 added | 64 | +0.331 | +21.2 | [0.003, 0.702] ✅ |
| …TRAIN | 35 | +0.422 | +14.8 | incl 0 |
| …TEST | 29 | +0.221 | +6.4 | incl 0 |
| 65→70 added | 42 | +0.184 | +7.7 | incl 0 |
| …TEST | 17 | **−0.315** | −5.4 | incl 0 |
| 70→80 added | 35 | +0.858 | +30.0 | [0.428, 1.288] ✅ |
| …TRAIN | 23 | **+1.187** | +27.3 | ✅ |
| …TEST | 12 | +0.229 | +2.7 | incl 0 |
| **60→80 added (total)** | **117** | **+0.432** | **+50.5** | ✅ |
| …TRAIN | 71 | +0.655 | +46.5 | ✅ |
| …**TEST** | **46** | **+0.088** | **+4.0** | **incl 0** |

The headline "+50R from raising the cap" is **92% earned in TRAIN**. Out of sample the same 46 added trades produce +4.0R — indistinguishable from noise. The spectacular 70→80 increment (E[R] 1.187) is 23 bull-run trades.

Displacement cost [MED]: raising 60→80 *loses* 22 trades cap-60 would have taken (E[R] +0.472, sumR +10.4) — cooldown/single-position sequencing means new longs crowd out good later entries. Raising the cap is not purely additive.

Full-set bootstrap, 20k resamples [HIGH]: cap 60 E[R] +0.304, CI **[−0.029, +0.636] — includes zero**; cap 65 [0.013, 0.586] ✅; cap 80 [0.173, 0.622] ✅. Note the CIs tighten mainly because n rises, not because per-trade edge improves.

Cost robustness [HIGH] — hypothesis that added high-RSI entries are slippage-fragile is **rejected**:
| cost/trade | cap 60 | cap 65 | cap 80 |
|---|---|---|---|
| $0.41 | +0.304 | +0.301 | +0.371 |
| $2.00 | +0.188 | +0.186 | +0.255 |
| $4.00 | +0.044 | +0.042 | +0.110 |
All degrade gracefully and cap 80 leads at every level — unlike the breakout sleeve (Part 3), which died at $0.75.

### Self-critique
- *What would disprove the "keep 60" call?* A TEST-period increment with a CI excluding zero. It doesn't have one.
- *Snooping:* this is the same 24 months used to select BALANCED originally, so all of these numbers are partially in-sample at the config level. TEST is the only quasi-honest window and it is 9 months / ~30–65 trades.
- *Simpler explanation for cap 60's strong TEST?* Small n (31). Its own CI includes zero. **"Cap 60 is best" is NOT established — only "raising it is not established either."**
- Gap [MED]: no fill-delay model. Live entries lag the H1 close by up to 15 min ([[entry-edge-unproven]]), which cost gold roughly half its E[R]; high-RSI momentum entries plausibly suffer more. Untested.

### CONCLUSION (Part 5) — keep 60, but for a *different reason* than before
The old rationale is dead: **"raising the cap halves edge and doubles drawdown" was a property of the trailing exit, not of high-RSI entries.** Under bracket, drawdown is flat across the whole 55–85 range and total return rises sharply. H1 was right about the mechanism.

But H3 defeats the trade: the gain is 92% concentrated in the bull TRAIN window and vanishes out of sample (+4.0R over 46 added trades, CI includes zero). Cap 65 is the most defensible alternative (increment positive in both halves, DD unchanged, +58% sumR) — but not at a level that justifies **resetting `CONFIG_REGIME` and zeroing the 3-trade bracket sample**, which is the real price of any change today.

**Decision: no change now.** Keep `EMA_TREND_RSI_BUY_MAX=60`, understanding it is now held on *insufficient evidence to move*, not on demonstrated optimality.

### Next steps
- Re-run this at 20 bracket-era trades, when live data can arbitrate between cap 60 and 65 independently of the 2024-25 bull run.
- If ever changed, 65 is the candidate — not 75–80 (bull-fit).
- Worth building: a fill-delay model in `backtest_engine.js` (entry at H1 close + 15 min) — it is the largest unmodelled term and bears directly on high-RSI entries.

---

## Part 6 — Is the session filter throwing away good trades in strong trends? (Aug 21 2026)

### Question
Two live setups (Aug 10, Aug 21 2026) passed every filter overnight, were skipped by
`TRADING_START_HOUR=8`, and appeared to be 2R winners. Prompted the worry that the session
filter and the RSI cap fight each other in a bull run: the rally holds RSI above 60 during
London/NY, so the only time RSI falls back into band is the Asian session — precisely when
the bot is switched off. Two anecdotes are not a distribution; this replays 24.7 months.

### Hypotheses
- **H1** — Session filter destroys edge in strong uptrends; overnight is where the good
  pullbacks live when RSI is elevated during the day.
- **H2** — Out-of-session signals are genuinely worse (thin liquidity, unreliable follow-through);
  the two recent misses are survivorship — missed *losers* are invisible.
- **H3** — Neither: "hour" is a proxy for something else (low overnight ATR → tighter ATR stop →
  stopped by ordinary noise). The lever would then be a volatility floor, not the clock.

### Method
New `research_session_filter.js`. Every H1 bar evaluated **independently** with the real
`EmaTrendStrategy` (dedup reset, no cooldown, no overlap suppression) — the only way to compare
the two sets fairly, since under a sequential run they are drawn from different cooldown-shifted
timelines. Exits replicate the live bracket regime exactly (stop or resting 2R TP, no BE, no
trail), M5 resolution, stop wins same-bar ties. Significance via **month-block bootstrap**
because overlapping signals are serially correlated.

Two realism terms added, both biasing *against* the out-of-session set so they had to be modelled:
- **Fill delay** — the 15-min scan latency flagged as the largest unmodelled term at the end of
  Part 5. Now built (`SF_DELAY_MIN`): entry taken at the M5 price actually available 15 min after
  the H1 close, not at the close itself.
- **Spread** — *measured*, not assumed, from 4 months of Oanda bid/ask M15: in-session median
  **$0.59**, out-of-session **$0.69**. Only $0.10 wider — much less than guessed.

**Engine validation [HIGH]:** the replay reproduces both live counterfactuals to the cent —
Aug 10 entry $4333.11 and Aug 21 entry $4510.77 match the live logs exactly.

### Evidence

Headline, realistic costs (15-min delay, measured spreads), n=215 signals:

| | n | E[R] | WR | PF | TP rate |
|---|---|---|---|---|---|
| **IN 08–22** | 116 | **+0.252** | 43.1% | 1.43 | 43.1% |
| **OUT 22–08** | 99 | **−0.174** | 29.3% | 0.77 | 29.3% |

Month-block bootstrap (2000 resamples): diff (out − in) = **−0.411, 90% CI [−0.785, −0.052]**,
excludes zero. **P(out worse than in) = 0.972.** [HIGH]
Idealised (no delay, flat $0.30) gives a larger gap: −0.524, CI [−0.886, −0.177], P=0.99.

**H1 is REFUTED, and the sign is backwards from the hypothesis [HIGH].** By trailing-10-day-return
tercile (regime from past data only, terciles rather than a hand-picked "strong trend" cutoff):

| regime tercile | range | IN E[R] | OUT E[R] |
|---|---|---|---|
| T1 weakest | −14.4%..−0.2% | +0.008 | −0.086 |
| T2 middle | −0.1%..+3.2% | +0.381 | −0.213 |
| **T3 strongest** | **+3.2%..+10.8%** | **+0.414** | **−0.206** |

Out-of-session is *worst* exactly where H1 predicted it would be best.

**H3 is REFUTED [HIGH].** The ATR confound is real but does not explain the gap. Out-of-session
signals do fire in much lower volatility (median ATR $8.22 vs $13.77 in-session). But reweighting
the out-of-session set to the in-session ATR mix leaves E[R] at **−0.174** — unchanged — leaving a
residual session gap of −0.426. The effect persists within both volatility groups (low-ATR:
+0.376 vs −0.163; high-ATR: +0.170 vs −0.187).

**Wick sub-hypothesis REFUTED [MED]:** if overnight stops were noise-wicks on sound setups, those
trades would show *higher* MFE before stopping. They show lower — median MFE 0.35R out-of-session
vs 0.46R in-session. They did not get wicked out of good trades; they never worked.

**The 02:00 pocket is not real [HIGH].** 02:00 UK is the only positive out-of-session hour
(+0.56, n=13) — and both live counterfactuals fired at 02:00, which is what made the pattern
feel meaningful. Permutation test shuffling hour labels within the out-of-session set:
**P(best of 9 hours ≥ +0.56 by chance) = 0.336.** Coincidence.

**Survivorship confirmed — this is what the eye was doing [HIGH]:** 4.5 setups/month are skipped
overnight, of which 29% would have hit the 2R TP. So **~1.2 "missed winners" per month is the
expected rate** — seeing 2 in 11 days is entirely normal — against **~2.8 missed losers per month
that are never noticed**.

**The Aug 10 miss was not a miss [HIGH].** With the 15-min fill delay modelled, its entry moves
$4333.11 → $4344.51 and the trade becomes a **−1.03R stop**, not a 2R win. It was a coin-flip, as
the 32-cent margin in the original note implied. Aug 21 survives the delay (+1.97R). Across all
signals, **9% flip sign on a 15-minute delay** (12 in-session, 7 out) — a useful calibration on how
much any single hand-checked counterfactual is worth.

Realistic sequential portfolio (2h cooldown, no overlap) — the practical cost:

| | trades | sumR | E[R] | WR | PF | maxDD | /month |
|---|---|---|---|---|---|---|---|
| **With session filter** | 74 | **+15.9** | +0.215 | 42% | **1.35** | **5.2R** | 3.0 |
| Without (24h trading) | 113 | +7.8 | +0.069 | 37% | 1.11 | **13.8R** | 4.6 |

Removing the filter costs **−8.0R over 24.7 months (~−£2,500)** and **2.7× the drawdown**. The
drawdown term is the stronger argument: 13.8R ≈ £4,300 would be hard to sit through.

### Self-critique
- *What would disprove this?* A walk-forward block with a positive gap. **There is one.** By
  6-month block the gap is −0.517, −0.487, −0.830, then **+0.112 in 2026-02..2026-08** — the most
  recent period, and the one being lived through. It survives dropping its top 2 trades (+0.166),
  so it is not outlier-driven; but n=27 and +0.166 is comfortably inside noise. Read as *the recent
  block fails to confirm the filter*, not as *the filter has stopped working*. [MED]
- *Conditional, not uniform [MED]:* the out-of-session penalty concentrates in **ADX 25–35**
  (−0.524 vs +0.181 in-session). At ADX < 25 there is no session difference at all (+0.192 vs
  +0.222). Unexplained; possibly the mid-ADX band is where thin overnight books produce false
  trend confirmation. Worth a look, not actionable at these n.
- *Snooping:* the 08–22 window was itself selected on overlapping data (Part 4/BALANCED), so this
  is partly in-sample at the config level. It is a *confirmation* of an existing choice, not an
  independent discovery — weaker evidence than the CI suggests.
- *Simpler explanation?* Checked and rejected: ADX mix (matched), ATR mix (reweighted), spread
  (measured), fill timing (modelled).
- *Gap:* mid-price candles cannot show overnight slippage or gapping through a stop, so the
  out-of-session set is if anything still flattered.

### CONCLUSION (Part 6) — keep the session filter; the premise was wrong
The worry that prompted this was backwards. Out-of-session signals are worse in general
(−0.41R, CI excludes zero), and **worst of all in strong uptrends** — the exact regime where they
were suspected of being best. The two vivid recent misses are the visible tail of a distribution
whose losses are invisible; one of the two isn't even a winner once execution latency is modelled.

**Decision: no change.** `TRADING_START_HOUR=8` / `TRADING_END_HOUR=22` stand, and no
`CONFIG_REGIME` bump — the bracket-era count survives.

### Next steps
- The **2026-02+ block is the one thing to watch**: if the next two 6-month blocks also fail to
  show a negative gap, that becomes a genuine regime signal rather than noise. Re-run then.
- The fill-delay model requested at the end of Part 5 now exists (`SF_DELAY_MIN`) and should be
  folded back into `backtest_engine.js` — it moved in-session E[R] from +0.376 to +0.252 and its
  90% CI now touches zero, consistent with [[entry-edge-unproven]].
- Do **not** treat single hand-checked counterfactuals as evidence again: 9% of them flip sign on
  a 15-minute fill delay.

## Part 7 — Post-mortem: Sep 4 2026 NFP gap through the stop (−2.40R, −£791). (Sep 4 2026)

### Question
Trade 1474 (LONG $4469.88, 22u, stop $4449.88, TP $4509.88) lost £791.34 — 2.4× the ~£330 its
stop should have cost. Bot fault, entry fault, or a structural exposure the bracket regime created?

### Competing hypotheses
- H1 — A scheduled release (US NFP, 12:30 UTC / 13:30 UK) gapped the market through the resting stop.
- H2 — Bracket/stop fault: stop missing, mis-set, or not resting at Oanda.
- H3 — Entry quality: leg 1.94× ATR (just under the 2.0 block), ADX 46 → a bad trade regardless of news.
- H4 — Oanda practice fills gaps more harshly than live would.

### Evidence
- **Oanda transactions** 1473–1482: market order 22u, fill $4469.88 (spread $0.55, halfSpreadCost £4.47);
  on-fill SL/TP at the *signal*-price levels (4457.97 / 4517.97) replaced 251 ms later by fill-based
  SL **1480 @ 4449.88** and TP 1478 @ 4509.88. `ensureBracket` logged "verified on attempt 2" — that is
  the normal path (attempt 1 reads the on-fill levels, writes the correction; attempt 2 re-reads and
  confirms). No `attempt n/3 failed` warn.
- **Exit** 1481: `ORDER_FILL reason=STOP_LOSS_ORDER orderID=1480` at 12:30:07.24 UTC, price 4421.85 =
  bid; ask 4431.85 (**spread $10.00**); closeout bid/ask 4412.25/4441.45 ($29). halfSpreadCost £81.56.
- **S5 bid**: 12:29:55 c 4469.47 → 12:30:00 o 4469.33 l 4465.64 c 4467.16 (vol 30) → **12:30:05 o 4421.85**
  l 4410.89 (vol 20) → 12:30:10 l 4390.76 (vol 278). The first bid printed after the release IS the fill
  price. Gap 4467.16 → 4421.85 = **$45.31**; the stop was jumped by **$28.03**.
- **Follow-through**: M1 12:30 low 4386.25; H1 12:00 low 4376.18, H1 13:00 low 4365.57 (−$105 from entry
  inside 90 min). A real repricing, not a spike that reverted.
- **Calendar**: FXStreet Sep 4 09:49 and 11:03 UTC both flag "US Nonfarm Payrolls at 12:30 GMT", 50/50
  Sept hike odds, "outsized moves" expected. Sep 4 is the first Friday of the month.
- **Trade path**: 195 monitor samples over 3h16m, MFE +$95.75 (+0.22R), MAE −$94.95 (−0.22R), +$24.14 at
  12:29:59. Flat. Never approached TP (day high $4490.90 vs TP $4509.88).
- **History**: 27 prior `STOP_LOSS_ORDER` exits in the tracker all filled AT or better than the stop level
  (the "better" ones are trail-tightened stops, pre-Jul-10). **First gap-through-stop in 40 trades.**
- **Exposure shift**: all-time median hold 0.3 h. Bracket-era holds: 3.3 h, 5.7 h, 6.5 h, 10.9 h, 68 h
  (≈94 h open in total). Only 3 trades ever straddled an NFP slot; two were Mar 26/27 trail-era 2-week shorts.
- **Code**: `grep -riE 'nfp|calendar|news.?filter|high.?impact' src/` → nothing. No calendar awareness exists.

### Loss decomposition (GBP/USD 1.335 from broker pnl ÷ pnlNotional)

| Component | USD | GBP | R |
|---|---|---|---|
| Stop at its level (22u × $20) | 440.00 | 329.5 | −1.00 |
| Gap past the stop (22u × $28.03) | 616.66 | 461.8 | −1.40 |
| **Total** | **1056.66** | **791.34** | **−2.40** |

Of the $28.03, roughly $5 is the widened half-spread and ~$23 pure gap. Intended risk 0.5% of
balance; realised 0.91%.

### Confidence
- **H1 HIGH** — timestamp to the second, S5 volume/spread signature, calendar confirmation.
- **H2 RULED OUT (HIGH)** — Oanda's own records show SL 1480 resting at 4449.88 and the fill citing it.
- **H3 MEDIUM as a contributor, not the cause** — the entry was late in the leg and went nowhere (MFE
  0.22R), but a perfect entry would still have been open at 12:30 unless it had reached TP, which price
  never came within $19 of. The calendar set both the outcome and its size.
- **H4 LOW / unknowable** — live Oanda also executes stops at market; $10–40 NFP gaps on gold are routine.
  No data to say practice was harsher. Gap.

### Self-critique
- *Disprove H1?* A gap at any other minute, or no release. Neither.
- *Simpler explanation?* None.
- *Survivorship / base rate:* "1 in 40" flatters the old regime, which had near-zero exposure at 18-min
  holds. ≈94 h open across two months containing 2 NFPs, 2 CPIs and 1 FOMC makes one hit close to the
  expected rate, not bad luck. Expect a recurrence every ~5–10 bracket trades if holds stay hours-to-days.
- *The replay cannot see this.* Part 6 already noted "mid-price candles cannot show gapping through a
  stop". Every replay E[R] figure (+0.15R, [[entry-edge-unproven]]) assumes stops fill at level. A −1.4R
  gap once every ~8 trades ≈ −0.17R/trade — the whole modelled edge.
- *Symmetry:* a favourable gap fills the TP better than 2R, so the expected gap contribution is ~0 in
  price terms. But it raises variance, and the −1.4R tail is exactly what 0.5%-per-trade sizing does not
  budget for.

### CONCLUSION (Part 7)
The bot did nothing wrong. The stop was real, verified, and honoured at the first tradeable price after a
$45 NFP gap. The loss is 1.0R of stop plus 1.4R of gap. What changed is structural: the Jul-10 bracket
regime turned 18-minute trades into multi-hour trades, and multi-hour trades inside 08–22 UK sit across
NFP (13:30 UK), CPI (13:30 UK) and FOMC (19:00 UK) with no calendar awareness anywhere in the code.
This is the first bill for that exposure, and the bracket edge evidence has never priced it.

**Decision: no change today.** One event, and the Part-6 rule stands (a single counterfactual is not
evidence). Bracket-era tally is now n=5, 3W/2L, +2.64R, net +£751, PF 1.68.

### Next steps (research, not deploy)
1. Build the high-impact US release list for the 24.7-month replay window (NFP, CPI, FOMC — ~50 events,
   all public and deterministic) and re-run `backtest_engine.js` with (a) no entry within 2 h before a
   release and (b) (a) + flatten 5 min before. Report E[R], PF, DD, and how many replay trades were open
   across a release. Deploy only on that, never on Sep 4 alone.
2. Measure real gap slippage at each event with S5 bid/ask (practice keeps ~6 months) — the replay's
   mid-candle stop fills are flattered.
3. Sizing: keep 0.5%, but treat worst-case as ≈2.5R ≈ 1.2% until (1) is answered.

## Part 8 — Scheduled-release exposure and the calendar filter (Sep 4 2026). Script: `research_news_filter.js` (repo) + events/slippage/shocks (scratchpad).

### Question
Part 7 recommended testing a calendar filter after the Sep 4 NFP gap. Decomposed:
- **Q1** How often is a bracket trade open across NFP/CPI/FOMC, and what happens to it?
- **Q2** What has gap-through-stop actually cost over 25.7 months once stops fill on real S5
  bid/ask at releases instead of at level (which every earlier replay assumed)?
- **Q3** Does (a) blocking entries within 2 h before a release or (b) flattening 5 min before
  improve E[R], PF or drawdown? (2 h / 5 min were pre-registered in Part 7.)
- **Q4** How much of gold's shock risk does a 3-event calendar even cover?

### Competing hypotheses
- **H1** Releases are a net cost: gap-through-stop is frequent enough that the replay's edge is
  materially overstated and a calendar filter recovers it. (Part 7's back-of-envelope: −0.17R/trade.)
- **H2** Releases are roughly neutral-to-positive for a 2:1 bracket: a shock larger than both
  distances reaches the TP as often as the stop, paying +2R against −(1+slip)R, so exposed trades
  are not worse and flattening throws TPs away.
- **H3** Sep 4 is a *2026* phenomenon: release moves have outgrown the $20 stop cap this year, so
  the 25-month average understates forward risk whatever the filter test says.

### Method
- **Calendar**: BLS Employment Situation + CPI archives and the Fed FOMC calendar, Jul 2024–Sep 2026,
  ET→UTC DST-aware. 66 events, each **verified** against Oanda S5 volume at the release minute
  (1.4–14.5× the prior 5 min, every one). One dropped: NFP Apr 3 2026 = Good Friday, market closed. n=65.
- **S5 bid/ask** fetched ±10 min around each event (practice holds S5 back to at least Sep 2024).
- **`research_news_filter.js`**: the Part 6 engine (real `EmaTrendStrategy`, independent H1 evaluation,
  15-min fill delay, measured $0.59/$0.69 spreads, month-block bootstrap) with three managed outcomes per
  signal — **mid** (stop at level = all earlier replays), **gap** (inside ±10 min of a release the position
  is managed on S5 bid/ask; a stop fills at the bar open if the bar opens through it, else pessimistically
  at the bar extreme; a gapped TP fills at the better price), **flat** (closed 5 min before at bid/ask).
  Entry-block grid pre {1,2,4} h × post {0,30,60} min. Sequential one-position portfolio with the 2 h
  cooldown for drawdown.
- **Engine validation [HIGH]**: the replay reproduces Sep 4 — entry $4470.15 (live $4469.88), slip
  $28.30 (live $28.03), −2.44R (live −2.40R).
- **Slippage table**: for every event and side, a stop $10/$20/$30 from the last pre-release price —
  hit within 5 min? how far past level?
- **Shock scan**: M5 episodes with 5-min range > 0.6 % of price or open-gap > 0.2 %, matched ±15 min
  to the calendar.

### Evidence

**Q1 — exposure.** 9 of 121 in-session signals (7 %) were open across a release: 6 NFP, 3 CPI, 0 FOMC.
Replay median hold 6.9 h, 67 % over 3 h — the same shape as the five live bracket trades (3–68 h), so
exposure is not understated. Three of the 9 are one Jul 2 2026 episode signalled at consecutive hours
(signal-level overlap) → 7 distinct episodes.

| in-session | n | E[R] | WR | PF | TP rate | worst |
|---|---|---|---|---|---|---|
| exposed, mid | 9 | +1.29 | 78 % | 6.65 | 78 % | −1.03 |
| exposed, gap | 9 | **+1.14** | 78 % | 3.94 | 78 % | −2.44 |
| exposed, flat 5 min | 9 | **+0.05** | 56 % | 1.47 | 0 % | −0.49 |
| unexposed | 112 | +0.22 | 42 % | 1.36 | 42 % | −1.07 |

7 TP / 2 STOP. Four of the seven TPs were filled *by* the release move. The 60-s release move went
WITH the position in 7 of 9 (all nine were LONG in a bull market — see critique).

**Q2 — gap cost.** gap − mid = **−0.011R/trade** (90 % CI [−0.037, 0]); −1.42R over 25.7 months,
**all of it Sep 4**. 2024: 0. 2025: 0. Exactly one stop in the whole replay filled inside a release
window. Sequential portfolio: mid 18.8R / DD 5.2R → gap 17.3R / DD 5.2R; PF 1.41 → 1.37.

**Q3 — the filters.**

| sequential, in-session, 2 h cooldown | n | sumR | E[R] | PF | maxDD | worst |
|---|---|---|---|---|---|---|
| gap (baseline) | 77 | 17.3 | +0.225 | 1.37 | 5.2 | −2.44 |
| flat 5 min before | 77 | **13.4** | +0.174 | 1.30 | **6.4** | −1.07 |
| gap + block 2 h | 77 | 17.3 | +0.225 | 1.37 | 5.2 | −2.44 |
| flat + block 2 h | 77 | 13.4 | +0.174 | 1.30 | 6.4 | −1.07 |

- **Flatten**: −0.078R/trade paired (CI [−0.183, +0.01], P(worse) = 0.92); −1.09R per exposed trade;
  the 7 TPs become +0.05R scratches. Walk-forward: worse in **4 of 5** six-month blocks.
- **Block 2 h**: removes **3 signals in 25 months**, net **+2.9R** (1 stop, 2 TPs — the Jul 2 episode).
  Removed-set E[R] +0.96, CI [−1.06, +1.97]. Sequential identical (those signals weren't taken anyway).
  No pre/post cell in the grid removes a negative set.
- **Combined**: −0.071R/trade, P(worse) = 0.88.

**Q4a — slippage regime (measured, $20 stop, pessimistic within-bar fill).**

| period | sides | hit ≤5 min | median slip | mean | max | P(slip > $5) |
|---|---|---|---|---|---|---|
| 2024 | 28 | 0 % | – | – | – | – |
| 2025 | 60 | 8 % | $1.3 | $3.5 | $12.2 | 20 % |
| 2026 | 42 | 26 % | $9.4 | $11.2 | $27.6 | 73 % |
| since Feb 2026 | 36 | **31 %** | $9.4 | $11.2 | $27.6 | 73 % |

60-s release move, median: 2024 $8.9, 2025 $9.3, **2026 $32.0**; P(move > $20): 0 % / 3 % / **52 %**.
Optimistic within-bar fills erase all slippage except Sep 4 (bar opened through the stop), so the
pessimistic figures are an upper bound — but the Sep 4 type is model-independent.

**Q4b — coverage.** 393 shock episodes in 25.7 months; **26 (7 %) on the calendar**. 2026 alone: 281
episodes (2024: 15), 12 on calendar, **152 in-session and off-calendar**. The largest moves are not
scheduled: Jan 29 2026 15:25 UK $214 range, Mar 23 11:05 $140, Feb 12 16:10 $102. Off-calendar
in-session shocks peak 14–15 UK (64 of 189).

### Confidence
- **H2 supported [MED]**: flatten negative at P = 0.92 and 4/5 blocks; block removes winners. Sign is
  robust; magnitude rests on 7 distinct episodes.
- **H1 rejected [HIGH on the 25-month record]**: one gap-through-stop in 121 in-session signals; the
  replay edge was overstated by 0.01R, not 0.17R.
- **H3 supported [HIGH]**: measured from S5, not modelled. Release moves exceed the cap half the time in 2026.
- "Exposed trades are *better*" — [LOW]: all nine were LONG in a bull market with gold-positive prints.
  What is HIGH is only that they are not worse.

### Self-critique
- *Disprove H2?* Releases leaning AGAINST positions, or slips large enough to flip the asymmetry. At
  the 2026 median slip ($9.4 = 0.47R) a coin-flip release pays 0.5×2 − 0.5×1.47 = +0.27R; it turns
  negative only if P(against) > 58 %. Observed 2 of 9.
- *Survivorship:* exposed trades are trades that survived hours, i.e. trending ones — but that is the
  exact population a flatten rule acts on, so it is the right comparison.
- *Snooping:* 2 h / 5 min were pre-registered; the grid was sensitivity and no cell helped, so nothing
  was selected.
- *Part 7's −0.17R/trade was wrong.* It assumed a −1.4R gap every ~8 trades; the record shows one in
  121. It was a same-day estimate written under the loss — the recency error Part 6 warns about, now
  committed by the author of Part 6. Recorded.
- *Coverage:* three event types only; the shock scan answers that — a calendar cannot address 93 % of
  large moves, and "flatten before every shock" is not implementable because they are unscheduled.
- *Live vs practice fills:* still unknowable [LOW]. Gap model double-counts ~$0.30 half-spread inside
  windows; negligible.
- *Forward cost:* P(exposed) 7–11 % × P($20 stop reached | exposed, 2026) 0.31 × E[slip | hit] 0.56R
  ≈ 0.01–0.02R/trade. Small beside a +0.25R edge; the tail (−2.4R) is real and sizing must budget it.

### CONCLUSION (Part 8) — calendar filter REJECTED, both variants
Flattening 5 min before a release is the worst configuration tested: for a 2:1 bracket a release is a
volatility injection that reaches the TP at least as often as the stop, and the replay's exposed trades
hit TP 7 of 9. Blocking entries 2 h before removes 3 signals in 25 months, net +2.9R. Gap-through-stop
has cost −0.011R/trade over 25.7 months, all of it on Sep 4.

What IS real: since Feb 2026 release moves exceed the $20 cap half the time and a $20 stop hit inside
a release slips a median $9; and 2026 gold produces 19× the 5-minute shock episodes of 2024, 93 % of
them unscheduled. The Sep 4 loss is the price of a $20 stop in a market whose shocks routinely exceed
$30 — a volatility-regime and sizing fact, not a calendar fact.

**Decision: no calendar filter, no flatten rule, no CONFIG_REGIME bump.** Keep 0.5 % risk; budget the
tail at ~2.5R ≈ 1.2 % of balance. Bracket-era count continues.

### Next steps
- Do **not** reopen this on the next gap loss. Reopen only if exposed trades reach n ≥ 20 with negative E[R].
- The open question is the **2026 volatility regime**: 281 shock episodes vs 15 in 2024, most unscheduled.
  The $20 cap was set at ATR ~$25 ([[ema-stop-cap-widened]]); whether it should scale with a shock
  measure is a *risk-budget* study, not exit tuning ([[exit-config-not-the-lever]]). Not urgent: the
  sequential DD under real gap fills is unchanged at 5.2R.
- `research_news_filter.js` carries the S5-at-release management; fold it into `backtest_engine.js` if
  that engine is revived.

---

## Why live trades fell 9 → 2 → 2, and what the MTF layer actually costs (2026-09-20)

**Question.** Live executions dropped from 9 (2 Jul–29 Jul) to 2 (29 Jul–23 Aug) to 2
(23 Aug–19 Sep). The prompting hypothesis was that the MTF entry layer was arming signals
and then dropping them (fake-pullback rejections, 8-candle timeouts), so the ask was to
replay those rejected setups and price the layer.

**That premise is wrong. — HIGH confidence.**
Every `ENABLE_MTF` / `pendingMTF` / `isMTFEntry` reference is in `breakout_adx_strategy.js`;
`ema_trend_strategy.js` has none. The live strategy is EMA Trend (`🟢 Strategy: EMA Trend`
on every executed trade). Breakout + ADX runs as the HYPOTHETICAL/realtime-MTF shadow, and
every MTF event in the logs belongs to it — confirmed against the broker: `MTF Entry Found!`
on 24, 25, 31 Aug and 1 Sep produced NO trades on those dates (broker trade list: 09-04 then
09-17). **The MTF layer cannot be costing the live book anything, because it is not in the
live path.** Replaying its rejections would price a shadow strategy's entry timing.

**It is also not a conversion problem. — HIGH confidence.**
`LIVE (EMA Trend):` prints only ever say "No setup" (2523/2523, 2376/2376, 2533/2533), so a
live setup goes almost straight to execution; cooldown blocks are 6/3/7 per period and
"Trade blocked" is 0. Signals ≈ executions. The drop is in SIGNALS, not in what happens to
them.

**What tightened, per ~2,500 scans per period (Jul / Aug / Sep). — MEDIUM-HIGH.**

| gate | Jul | Aug | Sep |
|---|---|---|---|
| leg filter ("chasing exhausted move") | 60 | 240 | 297 |
| RSI outside band | 1554 | 2244 | 2438 |
| pullback proximity | 231 | 303 | 237 |
| EMA alignment but filtered | 1872 | 1642 | 1446 |
| ADX declining | 1280 | 1194 | 1046 |
| executed | 9 | 2 | 2 |

The ADX gates and pullback proximity are flat-to-easing; the two that tightened are the
**leg filter (5x)** and the **RSI band (+57%)**. Both are "this move has already run"
filters, and gold ran ~$3.6k → $4.4k over the window. Consistent story: a pullback-entry
strategy refusing to chase a runaway trend, BY DESIGN. The leg filter has been enforced
since `48cd738` (2026-06-01), so it is not a July code change — the market moved, not the
config.

**Self-critique.** Counts are per scan-cycle, not per opportunity, and one line can list
several filters, so these are pressure indicators, not an opportunity ledger. A simpler
explanation I cannot yet exclude: fewer genuine EMA-aligned trends occurred, and the filter
counts are incidental. Distinguishing the two needs the replay below, not more log counting.

**Confidence: HIGH** that MTF is not in the live path (code + broker record agree).
**MEDIUM** that leg filter + RSI band are the binding constraint on live entries.
**LOW** on whether that gating costs or saves money — unmeasured, which is the open question.

**Next action — the replay, retargeted.** Population: leg-filter-blocked LONG/SHORT setups
(cleanest: each logs `legATR=Nx in-direction` with the scan price), deduped to one episode
per H1 bar. Counterfactual: enter at the blocked scan price, stop $20, TP $40 — the live
bracket is pinned at the `EMA_TREND_MAX_SL` cap (every executed trade logs
`Distance=$20.00`) with `EMA_TREND_TP_RR=2.0` and breakeven/trailing disabled. Resolve on
M15 candles, stop-before-target within a bar (conservative). Report mean R and the
distribution, not just the sum. Expect n ≈ 30–60 episodes: enough to see a large effect,
not enough to settle a small one — pre-register that before looking.

### Result — leg-filter replay, run 2026-09-20

**Population.** 95 leg-filter-blocked episodes (78 LONG / 17 SHORT), 10 Jun – 20 Sep,
legATR 2.04–4.68, deduped to one per H1 bar per direction from 377 raw block lines.
**45 of the 95 occurred with the market SHUT** — the bot scans through the weekend and
re-reports the same block — leaving 47 replayable (3 unresolved at the data edge).

⚠️ This invalidates the "leg-filter blocks grew 5x, 106 in one day" figure quoted earlier:
that day was Sat/Sun 19–20 Sep with gold closed. September's 53 episodes are 5 real ones.
**Never count a gate from scan lines without checking the market was open.**

**Method.** Entry at the blocked scan price, stop $20, TP $40 (the live bracket:
`EMA_TREND_MAX_SL` cap, `EMA_TREND_TP_RR=2.0`, BE/trailing off), resolved on M15 mids,
stop taken first when one bar spans both. Pre-registered rule: costly if mean ≥ +0.2R with
t > 2, protective if ≤ −0.2R with t > 2, else inconclusive.

| | n | mean R | t |
|---|---|---|---|
| blocked, per episode | 47 | +0.213 | +0.98 |
| blocked, per episode, $0.40 entry cost | 47 | +0.149 | +0.69 |
| **blocked, per independent CLUSTER** | **21** | **+0.031** | **+0.11** |
| allowed (executed), replay window | 17 | −0.003 | −0.01 |
| allowed (executed), bracket-exit era only | 5 | −0.076 | −0.08 |

**Clustering is the whole story.** Consecutive hourly blocks during ONE trend are the same
opportunity counted repeatedly (max cluster 8 episodes). Averaging within a cluster first —
12h/same-direction linkage — takes the apparent +0.21R down to **+0.03R**. The naive figure
was correlated resampling of a handful of trends, which is the data-snooping trap §4 asks
about, and it was there.

**Verdict: INCONCLUSIVE, leaning "the filter costs nothing measurable". — MEDIUM.**
Blocked opportunities returned ≈ +0.03R; the trades the filter allowed returned ≈ −0.08R
to −0.003R. Neither is distinguishable from zero, nor from the other. What the filter
demonstrably does is cut trade COUNT, not expectancy.

**Power.** sd 1.34 across 21 clusters ⇒ SE 0.29 ⇒ only an effect of ~±0.6R per opportunity
would have been detectable. A real ±0.2R edge, either way, is invisible at this n. Do not
read the sign of +0.03R as a finding.

**Ruled out.** (a) MTF costing live trades — it is not in the live path at all. (b) A July
config change — the leg filter has been enforced since 2026-06-01. (c) A conversion problem
— live signals become trades ~1:1.

**Open.** Whether the RSI band (1554 → 2244 → 2438 raw, weekend-contaminated, needs the
same market-open filter) is the binding constraint; and whether the strategy's problem is
gating at all rather than the −$11,218 lifetime P&L on 84 trades.

**Next.** Re-run this replay after ~40 more independent clusters, or on the RSI-band
population which is larger. Do NOT tune the leg filter on this result.

### Result — RSI-band replay, run 2026-09-20

**Population.** 3,426 RSI-block scans → 856 episodes (one per H1 bar per direction; 495
SHORT / 361 LONG) → **642 replayable** (the rest market-shut). Bands seen: 15-60 (long),
45-85 / 40-85 / 35-85 (short) — the short band was re-tuned during the window.
Same method as the leg-filter replay: entry at the blocked scan price, stop $20, TP $40,
M15, stop-first. An RSI block means EMA alignment AND the ADX filters already passed
(`ema_trend_strategy.js:165-181`), so this is an upper bound on the gate's own population —
the pullback and HTF gates are evaluated after it and never ran on these.

**The answer depends entirely on how a cluster is summarised, and that IS the finding.**

| linkage | clusters | FIRST of cluster | cluster AVERAGE |
|---|---|---|---|
| 2h | 113 | +0.035R (t +0.26) | −0.327R (t −3.44) |
| 4h | 83 | −0.024R (t −0.16) | −0.493R (t −5.51) |
| 12h | 51 | +0.118R (t +0.57) | −0.421R (t −4.30) |
| 24h | 43 | +0.186R (t +0.82) | −0.400R (t −3.80) |
| 48h | 40 | +0.200R (t +0.85) | −0.374R (t −3.37) |

Stable across every window, so neither figure is a linkage artefact. Per episode (no
clustering) it is +0.014R, n=642 — the correlated-sample trap again.

⚠️ **Pre-registration was imperfect and I am not going to hide behind it.** I registered
"mean R per cluster" WITHOUT specifying average-of-cluster vs first-of-cluster. Average
says PROTECTIVE (−0.42R, t −4.3). First says INCONCLUSIVE (+0.12R, t +0.57). The choice
between them was reasoned AFTER seeing both, which is exactly what pre-registration exists
to prevent, so it is recorded as a judgement call, not a result.

**The decision-relevant metric is FIRST-of-cluster**, because with one position at a time
and `TRADE_COOLDOWN_HOURS=2` the bot could only ever have taken the first setup in a blocked
regime. The later ones in the same regime were never available to it.

**Verdict: INCONCLUSIVE on what the gate costs. — MEDIUM.** On the trades the bot could
actually have taken, blocked setups returned ≈ +0.12R against ≈ −0.003R for the trades it
did take (n=17). Neither is distinguishable from zero. Power: sd 1.46 over 51 clusters ⇒
SE 0.20 ⇒ only a ~±0.4R effect was detectable.

**What IS solid (t ≈ −4, every linkage): setups AFTER the first in a blocked regime lose
about 0.4R each.** The RSI band is insurance against re-entering an already-extended move.
That is a real property — it just mostly duplicates protection the position limit and the
2h cooldown already provide, which is why it does not show up in the tradeable counterfactual.

**Next.** Do not tune the RSI band on this. The two gate replays now agree on the same
answer — leg filter +0.03R (n=21), RSI band +0.12R (n=51), both inconclusive — so gating is
probably NOT where this strategy's −$11,218 over 84 trades comes from. The next question is
the strategy's own expectancy, not which setups it declines.

---

## Part 9 — Is gold's up/down asymmetry real, and does 1R:1R capture it? (Sep 21 2026). Script: `research_barrier_race.js` (repo) + race/speed (scratchpad).

### Question
Prompted by a discretionary trader (long-only, reportedly successful) who observes that **gold's
up-moves run quickly in trend while down-moves "bleed" slowly**, and trades it by entering on a
pullback with overhead **resistance as the take-profit** and a symmetric stop — i.e. **1R:1R**.
Decomposed:
- **Q1** Is the *speed* claim true? Does +X get reached faster than −X?
- **Q2** Is there a *directional* edge, i.e. P(+X before −X) > 50%?
- **Q3** If yes to Q2, does it survive de-trending — or is it just gold's bull run?
- **Q4** What win rate must a 1R:1R long clear to beat the live 2R bracket?

### Competing hypotheses
- **H1 Drift asymmetry (real edge).** Gold genuinely drifts up faster than down; P(up first) > 50%
  structurally, and 1R:1R monetises it.
- **H2 Bull-market artifact.** Gold ran ~$2,600 → ~$4,400 over the sample. In a +69% market
  everything long looks fast. The pattern is drift that we cannot assume forward.
- **H3 Variance asymmetry (illusion).** Up-moves are merely *faster* (higher realised vol), not
  more *likely*. At symmetric barriers this nets to **exactly zero** — same coin flip, resolved
  sooner, while paying spread more often per unit time. **Speed is only edge if it is drift.**
- **H4 Inverted.** Gold carries the equity-like negative-skew pattern (grind up, spike down), so
  the observation is backwards and *down* is the fast direction.

### Method
Deliberately **strategy-free**: every H1 close over 26.7 months (Jul 2024 – Sep 2026, 13,050 sample
points, 157,931 M5 bars) is raced independently. This tests the **market**, not any entry rule —
which is the point, since the claim made was about gold itself. Barriers in three modes, to be sure
the result is not an artifact of barrier scaling: **atr** (1.5×ATR(14) clamped $2–$20 = the live stop
formula), **fix** ($20 = the live cap), **pct** (0.5% = scale-free; $20 is 0.77% at $2,600 but 0.45%
at $4,400, so a flat dollar barrier silently narrows as gold rises).
Resolution M5. Bars spanning both barriers are reported separately and resolved three ways
(up / down / excluded) — a conclusion only counts if it survives all three; ambiguity was ≤0.3%
throughout, so it never mattered. Speed measured in **M5 bars (market time)**, so weekends do not
count. Significance by **month-block bootstrap** (27 blocks, 2,000 draws) because overlapping
windows are serially correlated.
**De-trending**: multiplicative deflator `D_t = exp(-mu*t)`, mu = mean M5 log return, applied
identically to O/H/L/C so intrabar structure is preserved exactly. In-sample by construction — it is
a **diagnostic** ("is this drift?"), never a tradable rule.

### Findings

**Q1 — the speed claim is BACKWARDS. Confidence HIGH.**
Conditional-on-winning medians said down was faster in all 3 modes × all 3 regimes. Because that
statistic is selection-prone, it was re-run as **independent first-touch** (time to reach +0.5%
ignoring −0.5%, and vice versa):

| | median to +0.5% | median to −0.5% | never touched (up / down) |
|---|---|---|---|
| Raw | 108 bars (9.0h) | **96 bars (8.0h)** | 12.1% / 22.4% |
| De-trended | 107 bars (8.9h) | **97 bars (8.1h)** | 16.1% / 18.6% |

Down is faster by ~1 hour, **raw and de-trended, in every cut**. Gold grinds up and spikes down —
the equity-like negative-skew pattern (**H4**), not the claimed one. Note the raw never-touched
column: the up barrier is *reached more often* (12.1% vs 22.4% missed) — that is the bull market —
but when both are reached, down still gets there first. Reachability was drift; speed was not, and
speed favours the short side.

**Q2/Q3 — the directional edge is real in raw data and is 100% drift. Confidence HIGH.**

| Mode | raw P(up first) | 90% CI | de-trended | 90% CI |
|---|---|---|---|---|
| atr (live formula) | 52.8% | [50.7, 55.1] | **51.0%** | [48.4, 53.6] |
| fix $20 | 53.7% | [50.8, 56.8] | **51.2%** | [48.1, 54.3] |
| pct 0.5% | 53.3% | [51.0, 55.8] | **50.9%** | [48.5, 53.3] |

Raw CIs exclude 50% in all three modes. De-trended CIs **include 50% in all three**. The deflator
removed **41.7%/yr** — that is the entire effect. By regime (trailing 5-day return, terciles, past
data only) the raw edge is concentrated where drift is: DOWN 49.0–49.3%, FLAT 54.1–55.8%,
UP 55.3–56.1%. **H2 confirmed, H1 rejected.**

**Cost kills what little remains:**

| spread | raw P(up) → E[R] | de-trended P(up) → E[R] |
|---|---|---|
| $0.00 | 53.35% → +0.067R | 50.92% → +0.018R |
| $0.30 (realistic) | 53.00% → +0.060R | **50.41% → +0.008R** |
| $0.50 | 52.77% → +0.055R | **50.01% → +0.000R** |

**Q4 — the bar. Confidence HIGH (arithmetic).**
1R:1R breaks even at 50% (~51% after spread). To *match* the live 2R bracket — 2R reached ~41%
⇒ E[R] +0.23R gross, +0.15R after the modelled 15-min fill delay — a 1R:1R long needs
**p = 61.5% (gross) / 57.5% (delay-adjusted)**. Unconditionally it delivers 50.4% de-trended.
Even the single most favourable cut in the whole study — raw, fixed $20, UP-regime tercile —
is **56.1%**, still short of the bar, and that number is drift-assisted.

### Self-critique
- *What would disprove this?* A de-trended P(up first) whose CI excluded 50%. It did not, in any mode.
- *Simpler explanation?* Yes, and it won: the bull market (H2).
- *Snooping?* Regime terciles are descriptive, classified from past data only; no threshold was
  hand-picked. Three barrier modes and three ambiguity resolutions were reported, not selected.
- **Main limitation, stated plainly:** this is the **unconditional baseline**. It refutes the
  *mechanism* (speed) and the *structural* claim (drift-free edge). It does **not** refute his
  *entry*. A conditional rule could in principle lift 50.4% → 57.5%+, and nothing here rules that
  out — it only sets the bar at a ~7pp lift from entry timing alone, which is a very large ask.
- De-trend + `atr` mode mixes raw-price ATR with deflated barriers; immaterial (deflator is slowly
  varying and ATR is local), and `pct` mode — immune to this — gives the same answer.

### CONCLUSION
**Most supported: H2 (bull-market artifact) + H4 (speed is inverted).** Gold's up-bias over the last
26.7 months is entirely its 41.7%/yr uptrend. Strip that out and a symmetric 1R:1R long is a coin
flip that goes to exactly zero expectancy at a $0.50 spread. And the *stated reason* for the trade —
up-moves being quick — is the opposite of what gold does; down is the fast direction, raw and
de-trended, in every cut.

**Ruled out: H1 (structural drift edge)** — de-trended CIs include 50% in all three barrier modes.
**H3 (pure variance illusion)** is only partly right: there IS a speed asymmetry, but it points down.

**The honest framing for a long-only 1R:1R trader:** the approach is not edgeless — it earns
**+0.060R/trade** as long as gold keeps rising at ~40%/yr. But that is a **levered directional bet
on the gold trend, not a structural edge**, and it is ~2.5× worse than the bot's existing 2R bracket
(+0.15R) even *with* the bull market helping. When the trend stops, it goes to zero, not to a smaller
positive number.

**Do NOT switch the bot to 1R:1R.** This is independent confirmation of
`payoff-asymmetry-structural` from a completely different angle: widening R multiple beats tightening
it, and the 2R bracket's ~41% reach rate has a 7.7pp cushion over its 33.3% break-even where 1R:1R
has ~0.4pp over its 50%.

### Next
- **Test 2 (cheap, not yet run):** re-resolve the existing EMA Trend signal set at 1R:1R vs 2R on
  identical entries, month-block bootstrap. Part 9 tests the market; Test 2 tests *our* entries, and
  is the one that could still change a live config. Prediction from the above: 2R wins clearly.
- **Test 3 (needs his rule pinned down):** his actual entry is pullback-to-support with *resistance
  as the TP* — so his R is **structure-derived, not ATR-derived**, which also means his R varies
  trade to trade and his "1R:1R" is only symmetric in price, not in probability. Worth testing only
  if Test 2 is surprising.
- Do not read Part 9 as "his results are fake". It says his *explanation* is wrong and his *structural*
  edge is zero; it cannot see his execution, and he is trading a market that has genuinely paid longs.

---

## Part 9b — Test 2: does 1R:1R beat the live 2R bracket on OUR OWN entries? (Sep 21 2026). Script: `research_tp_sweep.js` (repo).

### Question
Part 9 tested the **market** and found gold's up-bias is entirely drift. This tests **our entries**:
take the real `EmaTrendStrategy` signal set over the same 26.7 months and re-resolve every signal at
eight TP multiples (0.75R → 4R). Pre-registered prediction in Part 9: *"2R wins clearly."*

### Method — paired, and that is the whole point
Every k shares the **same signal, same entry price, same stop**; only the resting target moves, and a
single M5 walk resolves all k simultaneously. This is why it can see what
`exit-config-not-the-lever` could not: that study compared *sequential portfolio runs*, where
poll-timing noise (±£1,500) swamped the config effect. Here the entries are literally the same rows,
so the noise cancels and inference is on the **paired difference**.
Fidelity inherited from `research_session_filter.js`: H4 HTF must be closed by bar time (no future
leak), 15-min scan-latency fill delay with entry at the price actually available, $0.30 spread
charged in R, M5 resolution, pessimistic when a bar spans both barriers.
**233 signals, 124 in-session** (Jul 2024 – Sep 2026, 27 months).

Two inference routes, because they fail differently:
- **Month-block bootstrap** on the paired mean difference (4,000 draws).
- **Month-level paired sign test** (unit = calendar month, n=27). Robust to the clustering below and
  to fat tails, which the mean is not.

**Clustering, stated up front:** dedup is deliberately reset so every H1 bar is evaluated
independently (same as Part 6). The 124 in-session signals are therefore **not** 124 independent
trades — they cluster into **90 episodes at >2h separation, 81 at >6h, 70 at >24h** (e.g. 2026-01-19
fires 4 consecutive bars). Live dedup + 2h cooldown + 1-position limit would take one of each. Both
inference routes use the **calendar month** as the unit, so this does not corrupt them — but raw
n=124 overstates independence and must not be quoted as a trade count.

**Intrabar ambiguity was ZERO at every k** — no M5 bar ever spanned both barriers (would need a
$35–$100 range in 5 minutes). The planned pessimistic/optimistic sensitivity is therefore vacuous:
the optimistic run is bit-identical. One less thing to worry about.

### Findings — in-session, live config (n=124 signals / 27 months)

| TP | E[R] | sumR | WR% | PF | TP-hit% | med hold | R/day | £/trade |
|---|---|---|---|---|---|---|---|---|
| 0.75R | +0.023 | +2.9 | 59.7 | 1.06 | 59.7 | 2.5h | +0.223 | +£10 |
| **1.0R** | **+0.108** | +13.4 | 56.5 | 1.24 | 56.5 | 3.3h | +0.797 | **+£47** |
| 1.25R | +0.176 | +21.9 | 53.2 | 1.37 | 53.2 | 4.3h | +0.996 | +£76 |
| 1.5R | +0.249 | +30.9 | 50.8 | 1.50 | 50.8 | 5.1h | +1.176 | +£108 |
| **2.0R (live)** | **+0.285** | +35.4 | 43.5 | 1.50 | 43.5 | 6.9h | +0.990 | **+£124** |
| 2.5R | +0.277 | +34.4 | 37.1 | 1.43 | 37.1 | 10.3h | +0.649 | +£120 |
| 3.0R | +0.269 | +33.4 | 32.3 | 1.39 | 32.3 | 13.4h | +0.482 | +£117 |
| 4.0R | +0.441 | +54.7 | 29.8 | 1.62 | 29.0 | 15.6h | +0.679 | +£191 |

**Month-level paired sign test vs 2R — the headline. Confidence HIGH.**

| TP | months beating 2R | two-sided p | |
|---|---|---|---|
| 0.75R | 7/27 | **0.0192** | significantly worse |
| **1.0R** | **7/27** | **0.0192** | **significantly worse** |
| 1.25R | 6/27 | **0.0059** | significantly worse |
| 1.5R | 4/27 | **0.0003** | significantly worse |
| 2.5R | 14/27 | 1.00 | indistinguishable |
| 3.0R | 13/27 | 1.00 | indistinguishable |
| 4.0R | 12/27 | 0.70 | indistinguishable |

**Every target below 2R is significantly worse, month after month. Nothing at or above 2R is
distinguishable from 2R.** The bootstrap agrees directionally but is weaker (1R vs 2R: −0.180R,
90% CI [−0.367, +0.032], P(worse)=92.4%) — the mean is noisier than the sign under fat tails, which
is exactly why both were run. Note 1.5R carries the *most* significant p (0.0003) despite an E[R]
close to 2R: the sign test measures **consistency**, not magnitude.

**The turnover steelman fails too.** A faster target frees capital sooner, so 1R was given the
benefit of an R-per-day metric: **1R = +0.797 R/day vs 2R = +0.990**. 1R is worse *per unit time as
well as per trade*. (And throughput does not bind anyway — at ~3 trades/month the bot is
signal-starved, not time-starved; see [[frequency-by-design-silver-next]].)

**Longs only, 1R:1R → WR 55.8%**, against the 57.5–61.5% bar Part 9 set. Falls short, as predicted.
**Shorts beat longs again** at 2R (+0.325 vs +0.273 E[R], n=29 vs 95) — third independent
confirmation of [[entry-edge-unproven]] and [[direction-keep-both-ways]], and a direct strike against
the long-only premise.

**The 4R temptation — real mechanically, not actionable. Confidence MEDIUM.**
Not an outlier artifact: 36 of 124 reach 4R, top trade is only 7% of sumR, trimmed means hold
(+0.441 raw → +0.388 dropping 3 best and 3 worst). Transition from 2R: of **54** trades that hit the
2R TP, **36 keep running to 4R** (+2R each) and **18 give it back** (mean −0.95R) ⇒ net
**+0.152R/trade**. But it is **not significant (12/27 months, p=0.70)** and the exposure cost is real:
median hold 6.9h → 15.6h, holds >24h 15% → 35%, holds **>72h 0% → 9%**. Part 8 and
[[nfp-gap-through-stop]] put the tail risk precisely in that overnight/weekend/release exposure.
Buying +0.15R of unproven edge with 2.3× the time-at-risk is not a good trade on this evidence.

### Self-critique
- *What would disprove this?* 1R beating 2R in a majority of months. It won 7 of 27.
- *Level discrepancy, flagged not hidden:* 2R here shows E[R] +0.285 where
  [[entry-edge-unproven]] recorded ~+0.15R (PF matches exactly at 1.50; n and window differ —
  26.7mo/124 vs 24mo/72, and leg-filter enforcement may differ). **The paired design makes this
  irrelevant to the conclusion**: any level-calibration difference cancels in a within-signal
  comparison. It does mean the absolute £/trade column should be read as indicative, not forecast.
- *Snooping?* The k grid was fixed before running; the prediction ("2R wins clearly") was
  pre-registered in Part 9. No threshold was tuned to the answer.
- *Clustering* handled by month-level units in both inference routes; raw n=124 is not a trade count.

### CONCLUSION
**Prediction confirmed. 1R:1R is significantly worse than the live 2R bracket on our own entries:
E[R] +0.108 vs +0.285 (2.6× worse), £47 vs £124 per trade, p = 0.019 by month-level sign test — and
worse per unit time as well.**

**⛔ No config change. Keep `EMA_TREND_TP_RR=2.0`.** The live setting sits at the lower edge of a flat
plateau (2R/2.5R/3R/4R all statistically indistinguishable) with a cliff immediately below it. That
is a good place to be: the downside of being slightly wrong about the plateau is nil, while
everything beneath 2R is measurably worse.

Together with Part 9: the friend's geometry loses **on the market** (drift-free edge ≈ 0.000R) **and**
on our entries (−0.18R vs 2R). The two tests are independent and agree.

### Next
- Nothing actionable. Do **not** chase 4R — revisit only if live holds and gap exposure are ever
  re-examined together, and only with a pre-registered test.
- Test 3 (his actual entry rule) is now low value: both the market test and the entry test point the
  same way, and his R is structure-derived so his "1R:1R" is not even probability-symmetric.

---

## Part 10 — "The bot rarely trades but the chart keeps moving." Is the strategy mis-specified? (Sep 21 2026). Scripts: `research_funnel.js`, `research_rsi_sweep.js`, `research_rsi_portfolio.js`.

### Question
User observation: gold visibly oscillates but the bot takes ~3 trades/month. Is that correct
discipline, or is the entry/exit mis-specified? Decomposed: (Q1) where does the funnel lose
candidates — from DATA, not log lines; (Q2) how much of the time is gold actually trending by our
own definition; (Q3) is the movement even capturable at a $20 stop; (Q4) is the RSI band the binding
constraint (left open by the Sep-20 note); (Q5) does widening it pay.

### Competing hypotheses
- **H1 Correct discipline** — gold is ranging, a trend bot should sit out.
- **H2 Mis-specified entry** — the trend is there and our gates are too tight.
- **H3 Wrong strategy for the regime** — gold mostly ranges, needs a second sleeve not looser gates.
- **H4 Not capturable** — movement is real but small vs a $20 stop + spread.

### Q1 — the funnel, built from candle data. Confidence HIGH.
Oanda emits no candles when the market is shut, so the weekend contamination that invalidated the
Sep-20 log counts **cannot occur** here. 12,920 market-open H1 bars, 61% in-session:

| gate (sequential — strategy returns on first failure) | blocked | % of bars |
|---|---|---|
| EMAs not aligned | 7,269 | 56.3% |
| **RSI outside band** | **4,948** | **38.3%** |
| HTF disagrees | 174 | 1.3% |
| leg filter | 154 | 1.2% |
| ADX too low / declining | 140 | 1.1% |
| no pullback | 2 | 0.0% |
| **SIGNAL** | **233** | **1.80%** |

**This corrects the Sep-20 log-based read.** Leg filter and ADX are *not* the binding gates (1.2% and
1.1%). EMA alignment removes 56.3%; of the 5,651 bars that survive it, **the RSI band removes 4,948 =
87.6%**. Q4 is answered: **the RSI band is decisively the binding constraint.**

### Q2/Q3 — regime and capturability. Confidence HIGH.
ADX median **25.2** (p25 18.9, p75 34.1). Only **29.2%** of market-open bars are ADX<20.
**Gold is trending ~71% of the time by our own definition — so H1 is largely WRONG.** The bot is not
idle because the market is ranging.
Median H1 ATR $12.05; median H1 bar range $10.47. 12h swing amplitude: **$32.98 ranging / $46.82
trending**. A $20 stop with a 1:1 target needs a **$40 round trip**, and only **39.5%** of ranging 12h
windows even span it (2R needs $60). **H4 holds for the ranging third specifically**: in those
periods the movement the eye sees is genuinely too small for our stop geometry.

### Q5 — does widening the RSI band pay? Confidence MEDIUM. **Answer: NO, on tradeable evidence.**
Method: one wide-open pass (RSI_OS=0, BUY_MAX=100, SELL_MIN=0, RSI_OB=100) captures every signal the
rest of the logic allows, tagged with RSI; any band is reproduced exactly by post-hoc filtering.
15-min fill delay + $0.30 spread modelled — **this fills the gap Part 5 explicitly flagged as "the
largest unmodelled term", which bears directly on high-RSI entries.**

**Signal-level it looks compelling** — and is misleading. Blocked LONG buckets are all positive
(RSI 60-65 E[R] +0.348 n=138; 65-70 +0.285 n=101; **70-75 +0.880 n=60**; 75-100 +0.779 n=20), and
regime-bucketed the blocked longs are positive in *every* tercile — **+0.654 in DOWN/FLAT, where the
currently-allowed RSI<=60 longs LOSE (-0.209)**. Only 51% of blocked sumR comes from STRONG UP, i.e.
roughly proportional to its share of observations, not concentrated. That is the strongest evidence
yet against Part 5's H3 "pure bull artifact".

**Then displacement kills it.** Part 5 measured this and my signal-level sweep ignored it. Replayed
as a SEQUENTIAL BOOK (greedy, one position, 2h cooldown = what the bot does):

| cap/floor | trades | /mo | E[R] | sumR | PF | maxDD | ret/DD | TEST E[R] |
|---|---|---|---|---|---|---|---|---|
| **60/45 (live)** | 79 | **3.0** | **+0.232** | +18.3 | 1.39 | **5.1R** | 3.57 | +0.127 |
| 65/45 | 121 | 4.5 | +0.169 | +20.4 | 1.27 | 8.3R | 2.46 | +0.131 |
| 70/45 | 155 | 5.8 | +0.140 | +21.7 | 1.22 | 8.7R | 2.49 | +0.078 |
| 75/45 | 170 | 6.4 | +0.214 | +36.3 | 1.36 | 8.8R | 4.15 | +0.113 |
| 85/45 & 100/45 | 176 | 6.6 | +0.223 | +39.2 | 1.37 | 10.8R | 3.63 | +0.147 |

**Signal-level sumR 180.6 collapses to 39.2 once one-position-at-a-time is enforced — 4.6x.**
Displacement 60→75: **24 cap-60 trades lost (E[R] +0.603) to unlock 115 new ones (E[R] +0.282)**,
net +18.0R ≈ £7,800 over 26.7 months. You crowd out your *best* entries to buy more mediocre ones —
exactly Part 5's finding, reproduced independently.

**Why this is a NO:** live cap 60 has the **highest per-trade E[R] of any setting**; maxDD roughly
doubles (5.1 → 8.8–10.8R); ret/DD is **worse at 65 and 70** and only better at 75 — a non-monotone
response that smells of fitting, not signal; and TEST E[R] is flat across the whole range
(+0.127/+0.131/+0.078/+0.113/+0.147), i.e. no out-of-sample discrimination at all.
The sequential book also reproduces live frequency exactly at cap 60 (**3.0/month vs ~3 observed**),
which validates the simulation.

### Self-critique
- *I initially over-read the signal-level sweep in-session and had to walk it back.* The lesson is
  Part 5's and it repeated: **a signal-level sumR is not a tradeable number.** Record it as such.
- *My first walk-forward check claimed "both halves are bull" from endpoints (+42% / +35%).* That is
  **wrong** — it masks a real ~-17% drawdown inside the TEST half (Feb 2026 ~$4,900 → Jul 2026
  ~$4,050). Part 5's "TEST includes the 2026 downtrend" is the more careful description.
- *Remaining gap:* the greedy book takes the FIRST eligible signal; live dedup may pick differently.
  Direction of bias unknown, likely small.
- *What would change the verdict:* a cap-65+ setting that raised E[R] **and** ret/DD **and** held in
  TEST. Nothing did.

### CONCLUSION
**The bot's ~3 trades/month is by design, and the design is sound. H1 is wrong (gold trends 71% of
the time), H2 is wrong (the gates aren't mis-tuned — widening them measurably lowers per-trade edge),
H4 is right for the ranging third only.** The single binding gate is the RSI band, and the tradeable
replay says leave it alone.

**No config change. Keep `EMA_TREND_RSI_BUY_MAX=60`, `RSI_SELL_MIN=45`, `TP_RR=2.0`.**
Part 5's decision stands, now with its own flagged gap (fill delay) filled — that gap turned out to
favour *widening*, while displacement favours *holding*, and displacement is the larger term.
Combined with Part 9b (exits already sit on a plateau with a cliff below), **there is no entry or
exit lever here worth pulling.**

**The honest bottom line for the frequency complaint:** the movement is real, the bot is right to
decline most of it, and the strategy's problem is not gating — it is that the per-trade edge is
modest (~+0.23R tradeable) and the sample is small. More trades at lower edge does not fix that.

### Next
- Part 5's pre-registered gate stands: **re-run at 20 bracket-era trades** (currently 6). Do not
  re-open the RSI band before then; two independent studies now say hold.
- If frequency is ever genuinely needed, the evidence points to a **separate validated sleeve**, not
  a looser gate — but [[silver-sleeve-rejected]] closed the last such lever, and nothing here
  nominates a new one.

---

## Part 11 — Capacity: does the one-position limit cost us? And is ~3 trades/mo at PF 1.39 the ceiling? (Sep 21 2026). Script: `research_capacity.js`.

### Question
User challenge: "3 trades a month, roughly a coin toss W/L — is that the best we can do?"
Part 10 showed extra signals crowd each other out under a one-position limit. The mirror question was
never asked: **what does the limit itself cost at CURRENT entry quality?** Raising capacity adds
trades *without* lowering the entry bar — the opposite of the RSI widening that just failed.

### Framing correction (HIGH confidence, arithmetic)
"Coin toss" conflates win rate with expectancy. At 2R, break-even is **33.3%**; the backtest's
**43.5%** is the design, not a failure. A literal 50% at 2R would be PF 2.0. Judge PF and E[R].

### Method
Sweep concurrent positions × cooldown on the LIVE band. Pre-registered: interesting only if sumR
improves AND ret/DD does not degrade AND both hold in TEST. Also pre-registered: **concurrent gold
positions are ~1.0 correlated**, so N positions ≈ one N-sized position; £ risk scales linearly with N
even where R-drawdown does not.

⚠️ **First run was wrong and was discarded**: it ran the cooldown from ENTRY. Live runs it from
**CLOSE**. That mis-specified the baseline row, which every comparison hangs off. Corrected version
reproduces Part 10's live figures exactly (79 trades, +18.3R, PF 1.39, ret/DD 3.57) — sim validated.

### Findings

| pos | cool | trades | /mo | E[R] | sumR | PF | maxDD | ret/DD | TEST sumR | peak risk |
|---|---|---|---|---|---|---|---|---|---|---|
| **1** | **2h (LIVE)** | 79 | **3.0** | **+0.232** | **+18.3** | 1.39 | **5.1R** | **3.57** | **5.3** | **1R** |
| 1 | 0h / 1h / 4h | 77–81 | 3.0 | +0.186…+0.201 | +14.3…+16.3 | 1.31–1.33 | 5.1–6.5 | 2.34–3.18 | 1.4–3.3 | 1R |
| 2 | 0–4h | 101–105 | 3.9 | +0.226…+0.243 | +22.8…+24.7 | 1.38–1.41 | 7.6–9.6 | 2.48–3.25 | −0.8…1.2 | 2R |
| 3 | 0–4h | 112–116 | 4.2 | +0.291…+0.318 | +32.6…+35.6 | 1.51–1.56 | 8.2–9.2 | 3.55–4.36 | 4.1–7.1 | 3R |

**The live 2h cooldown is the best of the four at pos=1** — an incidental validation of a setting
that was tuned on much thinner evidence.

**pos=3 passes the pre-registered criteria but FAILS the outlier-robust test. — HIGH confidence.**
- The 2→3 increment is **10 trades at E[R] 1.079**, of which the **top 3 are all exactly 1.99R and
  supply 6.0R of 10.8R = 55%**.
- **Month-level paired sign test vs live: 3pos/2h beats live in 10/16 months, p=0.454. 2pos: 8/16,
  p=1.000.** Neither is significant.
- pos=2 being *worse* than both pos=1 and pos=3 is mechanically implausible and marks the whole grid
  as noise-dominated.
- Trimmed means do rise (0.212 → 0.229 → 0.309), so a real gradient may exist — but it is not
  separable from noise at this n, and the sum-based criteria I pre-registered were outlier-sensitive.
  **The sign test is the one to believe** (same reasoning as Part 9b).

**What the limit actually costs:** of 124 eligible in-session signals, 79 are taken and **45 never
are**; the missed set runs **E[R] +0.379 vs +0.232 for the taken set**. Real, but it is a selection
effect with a mechanism: signals arriving while a position is open are disproportionately
*continuation* signals inside an ongoing move. Capturing them requires holding correlated exposure.

**£ reality at 0.5% risk (~£433/R):**
| | trades/mo | expected | worst-case simultaneous |
|---|---|---|---|
| LIVE 1-pos | 3.0 | **£297/mo** | £433 |
| 3-pos | 4.2 | £577/mo | **£1,299** |

3-pos roughly doubles expected return and **triples** worst-case simultaneous loss. Since the
positions are ~1.0 correlated, one adverse gap hits all three at once — Sep 4's NFP print was −2.40R
on a *single* position ([[nfp-gap-through-stop]]); three concurrent would have been ≈ −7R.

### CONCLUSION — no change, and the convergence is itself the answer
**Keep `MAX_CONCURRENT_POSITIONS=1`, `TRADE_COOLDOWN_HOURS=2`.**

Eleven independent levers have now been tested: TP multiple (9b), 1R:1R (9/9b), RSI band (5/10),
session filter (6), leg filter (Sep-20), calendar (8), silver (4), trail variants
([[exit-config-not-the-lever]]), direction (9b), cooldown and capacity (11). **Every one returns
"no change" or "not significant."** That convergence is the finding: the binding constraint is not a
parameter, it is the strategy's own edge. **E[R] ≈ +0.23R at ~3 trades/month is what this strategy
is.** The config is at or near its optimum and that is now demonstrated from many angles, not assumed.

**The honest number: ~£297/month expected ≈ 4.1%/yr on the £87k balance** — against CLAUDE.md's
stated goal of **3–8% per MONTH**. That goal was never achievable for an edge this size; the gap is
10–20×. Worth stating plainly rather than leaving as an implicit disappointment.

**The only lever that scales returns without new edge is risk per trade** (0.5% → 1.0% ≈ doubles
expected return and drawdown together). It is **gated on the edge being real live**, which it is not
yet: backtest says +0.232R, live EMA Trend all-time is **−£1,300 over 41 trades**, bracket era is
**+£432 over 6**. Raising risk before the edge is confirmed would amplify an unproven signal.

### Next
- Nothing parametric left to test. Do not re-open any of the eleven without new live data.
- The live question is unchanged and is now the ONLY one that matters: **get to 20 bracket-era
  trades** (currently 6) and see whether live PF converges toward the backtest's 1.39 or toward the
  pre-bracket 0.72. At ~3/month that is ~Feb 2027.
- If the answer at n=20 is "edge confirmed", the decision is a risk-sizing one, not a strategy one.
  If it is "no edge", no parameter in this file will fix that and the strategy should be replaced.

---

## Part 12 — Broad strategy search under the bracket exit, with multiple-testing control (Sep 21 2026). Script: `research_strategy_search.js`.

### Question
User: "How many other strategies can we test? I don't want to leave any stone unturned." Genuinely new
ground because Part 2's cross-strategy comparison ran under the TRAIL regime, which Part 5 proved
invalidates trail-era exit conclusions; and Part 1's Q6 named **mean-reversion** but never tested it.

### Method
**Outcome matrix**: precompute, for every H1 bar × each direction, the R of a trade opened there under
the exact live bracket (fill at close+15min, stop clamp(1.5×ATR,$2,$20), resting 2R TP, no BE/trail,
M5 resolution, $0.30 spread, 120h cap). Stop sizing is ATR-based and strategy-independent, which is
what makes this valid — every strategy is then just a SELECTOR over (bar, direction), so 71 configs
cost nothing. All indicators causal; sequential book (1 position, 2h cooldown from close, session filter).

**71 configs, universe FIXED BEFORE RUNNING**: MA cross (4), Donchian (3), MACD (1), RSI-revert (3),
RSI-momentum (2), Bollinger-revert (2), Bollinger-break (1), ATR vol-break (3), Momentum/ROC (3),
revert-to-SMA (2), incumbent (1) — each × 3 regime overlays (none / ADX>20 / ADX<20).

**Snooping controls** (the real risk here, not compute): statistic is **R per month** (frequency-aware,
unlike mean-R-per-trade which flatters rare lucky runs); walk-forward TRAIN/TEST; **White's Reality
Check** — month-block bootstrap of the distribution of the MAXIMUM statistic across the whole universe
under the null; plus risk-adjustment and cost-stress, both added after I noticed the raw ranking was
unfair (see self-critique).

### Findings

**Raw R/month makes 18 of 71 look better than the incumbent, 11 in both halves.** Top: Momentum 24b
+ADX>20 (+1.94 R/mo), Donchian 40 (+1.80), Donchian 20 (+1.78), MACD (+1.51). Incumbent: +0.68.

**But they trade 12–25×/month against the incumbent's 2.9 — so they deploy 4–8× the risk.** Every top
config has a *lower* per-trade edge (E[R] +0.05…+0.17 vs incumbent **+0.232**) and a lower PF
(1.08–1.28 vs **1.39**). They win on volume, not on edge.

**Risk-adjusted (R/month ÷ maxDD), the incumbent ranks 2nd of 71:**

| rank | config | R/mo | maxDD | R/mo÷DD |
|---|---|---|---|---|
| 1 | Donchian 40 | +1.80 | 13.4R | **0.1349** |
| **2** | **EMA Trend (LIVE)** | **+0.68** | **5.1R** | **0.1324** |
| 4 | Donchian 20 | +1.78 | 13.7R | 0.1298 |
| 6 | MACD 12/26/9 | +1.51 | 13.1R | 0.1156 |
| 7 | Momentum 24b +ADX>20 | +1.94 | 19.9R | 0.0977 |

**Cost stress kills most of the field. — HIGH confidence.**

| config | $0.30 | $0.60 | $1.00 | $2.00 |
|---|---|---|---|---|
| Momentum 24b +ADX>20 | +1.94 | +1.55 | +1.04 | **−0.26** |
| Donchian 20 | +1.78 | +1.43 | +0.96 | **−0.21** |
| MACD 12/26/9 | +1.51 | +1.21 | +0.81 | **−0.19** |
| Momentum 24b | +1.49 | +1.04 | +0.46 | **−1.01** |
| Donchian 40 | +1.80 | +1.54 | +1.20 | +0.34 |
| **EMA Trend (LIVE)** | +0.68 | +0.61 | +0.53 | **+0.32** |

The incumbent keeps 47% of its edge at $2.00; the high-frequency challengers go negative. Thin edge ×
high turnover is exactly the profile that dies on costs — same failure mode as the Part 3 breakout sleeve.

**WHITE'S REALITY CHECK: p = 0.360. — HIGH confidence.**
Under the null that no config has edge, the best of 71 would still average **~1.71 R/month by chance**
and exceed 3.03 R/month 5% of the time. Observed best is 1.94. **Nothing in the search is significant
once multiple testing is accounted for.** The "18 of 71 beat the incumbent" headline is what a
71-config search produces from noise.

**The one survivor is the one we have live evidence against.** Donchian 40 survives every filter:
best risk-adjusted (by 1.9%, a tie), survives $2.00 costs, beats in both halves. But Donchian =
**the Breakout + ADX family this bot already ran live and abandoned**: backtest promised 65% WR /
+£9,901; live delivered **53 trades, 17W/36L, −£8,253** (Mar 15 reconciliation), with 48% of trades
stopped out inside 30 seconds. Part 2 flagged exactly this: the candle-close backtest "OMITS the
realtime whipsaws that made the LIVE breakout strategy fail... the backtest likely FLATTERS it."
**We have a direct, expensive, out-of-sample refutation of the only config that passed.**

And on the numbers it is not a better edge anyway: same risk-adjusted ratio, 2.6× the return, 2.6× the
drawdown. **Donchian 40 ≈ the incumbent levered up** — which is the risk-sizing lever from Part 11,
available without changing strategy at all, and gated on the same live proof.

### Self-critique
- *My first ranking was unfair and I caught it mid-run:* R/month rewards deploying more risk. DD and
  cost stress were added for that reason. Without them the search would have "found" four winners.
- *Common exit, not native exits.* Every entry is scored under the EMA bracket. Breakout families
  classically want a trailing exit, and Part 2 found trailing rescues breakout entries — so Donchian
  may be *understated* here. That path is not unexplored though: Part 3 studied the breakout-trailing
  sleeve deeply and it was rejected, and live killed it.
- *One instrument, one macro regime (26.7mo gold bull), ~27 monthly blocks.* This search cannot detect
  a modest edge, and its null distribution is correspondingly wide. Absence of a winner here is not
  proof no strategy exists.
- *Not covered, honestly:* multi-timeframe combinations, sub-H1 timeframes, cross-asset signals
  (DXY, real yields), ML/regime classification, options/vol structures. Those are different projects,
  not parameter choices.

### CONCLUSION
**No change. The stone is turned: 71 pre-registered configs across 11 strategy families, and nothing
beats the incumbent once multiple testing, risk-adjustment and costs are applied.**

The incumbent is 2nd of 71 risk-adjusted, has the **highest per-trade edge of any config tested**
(+0.232R), the **highest PF** (1.39), and is the **most cost-robust**. It was not obviously
beatable — which, after 12 research parts, is a real result rather than a null one.

This also independently reproduces Part 2's deepest finding under the NEW exit regime: entry choice
barely matters; nothing here has standalone entry edge worth switching for.

### Next
- Unchanged and now doubly-supported: **get to 20 bracket-era trades**, then decide on *risk sizing*,
  not strategy. Donchian 40 shows the shape of "more return" — it is leverage, not alpha, and you can
  buy leverage far more cheaply by raising risk on a strategy whose edge is already the best measured.
- Do NOT re-open the breakout family on a backtest number again. It has now been rejected three times
  (live 2026, Part 2 fidelity caveat, Part 12 live-refutation) and each backtest flattered it.

---

## Part 13 — A friend's "US30 NY open" 5-min opening-range breakout: is there an edge? (Oct 2 2026). Script: `research_orb_friend.js`.

### Question
A friend reports success with a checklist (titled "US30 NY open"): mark the 5-min range at the NY open, trade the
break in the 5-min trend direction on the 1-min chart, SL 50 pips / TP 100 pips (close at 90–95%), BE at +50,
one entry per day, done by 15:30. Does this have a measurable edge on **gold and US30**, and is it the rules or his discretion?

Sub-questions: (1) Mechanical version profitable after Oanda bid/ask spread? (2) Does the trend filter add anything
over a random-direction placebo? (3) Stable across both years? (4) How sensitive is it to interpretation of the
ambiguous rules (range candle, trend definition, entry trigger, BE, cutoff)?

Units confirmed by the user: on gold, $1 = 10 pips → SL $5, TP $10, BE at +$5. US30 assumed 1 pip = 1 index point.

### Hypotheses
- H1: Real edge — the NY-open breakout in trend direction has positive expectancy after costs.
- H2: No mechanical edge — results are a hot streak / a trending year (gold bull 2025–26) / survivorship (we hear about the winners).
- H3: Edge lives in the discretion (skipping "slow creeps", early exits near HTF zones) and is not capturable by rules.

### Pre-registered primary spec (fixed before seeing results)
Range = 09:25–09:30 ET candle (fits "no entry on 30th minute, wait for 31st"); entry = first 1-min close beyond the
range from 09:31 ET, in the M5 EMA20/50 trend direction, filled at next minute open (ask/bid); SL 50 / TP 95 pips;
BE at +50; flatten at 15:30 UK; one trade/day. Intrabar SL-before-TP (pessimistic). Everything else is a reported variant.

### Data & method
Oanda M1 bid/ask, Sep 2024 – Oct 2026 (~537 NY sessions per instrument). Longs buy ask / sell bid, so the spread is
charged. SL-before-TP when both are hit in one minute (only 0–3 such trades per variant, so the ordering choice
barely matters). Grid = range {A 09:30–35, B 09:25–30} × trend {M5 EMA20/50, close vs EMA200, swing HH/HL, none,
counter} × entry {1-min close beyond, "pop" (break bar ≥1.5× avg range AND ≥1.5× avg volume, else stand aside),
touch} × BE on/off × cutoff {15:30 UK, 15:30 ET} × TP {95,100} = 240 per instrument. Month-block bootstrap 90% CIs.

### Evidence
**Primary (pre-registered):** GOLD n=429, WR 31%, avgR **−0.047** [−0.16,+0.07], PF 0.91, Y1 +0.06 / Y2 −0.16.
US30 n=424, avgR **+0.020** [−0.06,+0.10], PF 1.04. Neither is distinguishable from zero. The trend filter beats
a random-direction placebo only 74% (gold) / 86% (US30) of the time, which is not significant.

**Gold, all 192 interpretations: 13 positive, 0 with a CI above zero, median −0.096R.** The best (B/EMA200/close/noBE,
+0.093) is long-biased and decays to +0.01 in year 2 = drift. The "clean pop" filter HURTS on gold (−0.22R at 1.5×,
−0.44R at 2×): big opening candles on gold mean-revert. A $5 stop ≈ the median $4.3 opening range, so most stops sit
inside ordinary noise. **HIGH confidence: no mechanical edge on gold.**

**US30: one candidate cluster, A / swing / pop (n=53, avgR +0.37, PF 2.28, CI [+0.12,+0.62]).** Checks it PASSED:
positive at all 9 pop-threshold settings (+0.05…+0.37, smooth, not a spike); Y1 +0.28 / Y2 +0.58; 7 of 9 quarters
positive; +13.1R without the best 3 trades; longs +0.48 AND shorts +0.27 (not drift); same days with forced long
+0.07 / forced short +0.01, so the swing direction adds ~0.3R; coin-flip reality check on best-of-192 p=0.005
(gold p=0.03, but that one is drift). Checks it FAILED or can't pass: found post hoc; neighbours with EMA trend or no
trend are ~0 (A/EMA20-50/pop +0.08, A/none/pop −0.09); only ~2 trades/month, so n is small; "pop" is my proxy for
his judgement. **MEDIUM-LOW confidence**: a plausible candidate, not a proven edge.

### Conclusion
- H2 (no mechanical edge) is the most supported for **gold** and for the rules as literally written on US30.
- H3 (the edge, if any, sits in the discretion) gets support on **US30 only**: the one surviving variant is the most
  selective one, standing aside on "slow creep" breaks and taking only volume-backed pops in the swing-structure
  direction, which matches his checklist. That is also why his live results could be real while the plain version is flat.
- His good run is consistent with skill on US30 discretion OR a lucky streak. Neither the run nor this test proves which.

### Next
- Best evidence: his actual trade log (date, instrument, entry/exit). Compare it to the A/swing/pop days; overlap
  plus a similar R profile would support H3.
- Forward-test A/swing/pop on US30 out of sample (paper, from Oct 2026) before believing it; decide at n≥40.
- Do NOT port this to the gold bot: gold fails on every interpretation.

### Part 13b — Wider gold stops (user request, Oct 2 2026). `ORB_STOPS=XAU_USD` / `ORB_CHECK=...`
Shape kept: TP = 1.9× stop, BE at +1× stop. Stops: fixed $5/$7.50/$10/$15/$20/$25; 1/1.5/2× the opening-range width;
0.1/0.15/0.2/0.3× the prior-14-day average daily range (no look-ahead). 96 interpretations at each of 13 stops.

- **Primary never turns positive in a meaningful way:** −0.05R ($5) → −0.03 ($10) → −0.04 ($15) → +0.01 ($20) → +0.02R ($25).
  Wider stops only move it toward ZERO. With the 15:30 UK cutoff, 61–85% of trades at $15+ end on the clock, not at SL/TP:
  a one-hour hold can't reach a $30–50 target, so the trade becomes "hold for an hour", which has ~0 expectancy.
  Holding to 15:30 ET doesn't help (−0.04 to −0.00).
- **Grid:** at most 3 of 96 with CI > 0 at any stop (≈ chance); median between −0.10 and 0.00 everywhere.
- **The recurring "best" (B/EMA200/pop/noBE/hold to 15:30 ET, +0.14–0.17R, n≈125) is DRIFT:** at $20, forcing LONG on the
  same days gives +0.146 vs the strategy's +0.144, so the trend direction contributes nothing. At 0.2× ADR: forced long +0.13
  vs +0.17. The CI touches zero, and it's best-of-~1,250. At his $5 stop the same entries lose (−0.05).
- **HIGH confidence: widening the stop does not create an edge on gold.** It turns a small loser into a scratch. The
  NY-open break has no directional information on gold that a long bias in a bull market doesn't already explain.

### Part 13c — Can the US30 candidate run on the IG bot? (Oct 2 2026)
- **IG Wall Street (`IX.D.DOW.DAILY.IP`), live DEMO quote sampled 17:22 UK (US session):** spread **2.4 pts** (steady over 5
  samples), min stop **12 pts**, min deal **£0.04/pt**. Oanda US30 at the open: median 2.5, p90 4.0. Same cash Dow (~51,000).
- **Re-run of A/swing/pop/BE on a flat IG spread:** 2.4 → +0.374R (same as Oanda's +0.372); 4.0 → +0.41; 6.0 → +0.28 (CI still > 0).
  Spread is ~0.05R against a 50-pt stop and is NOT the binding cost. The 15:30 cutoff matters more: flatten at 15:30 UK
  (one hour) → +0.26R, CI touching zero; hold to 15:30 ET → +0.37R. Confirm with the friend which he means.
- **Sizing:** a 50-pt stop at the £0.04 minimum = £2 risk; at 1% of a £10k account = £2/pt. No IG constraint binds.
- **IG bot plumbing:** Wall St is already streamed (shadow_only since Aug 31, for momentum). Per-market candle intervals exist;
  strategy "modes" (off/shadow/live) already exist for breakout, daily-trend and pullback, so an `orb` mode fits the
  shadow-first pattern. Gaps: session gates are integer UTC hours (09:30 ET needs a minute-level, NY-tz clock); the
  global S&P HTF direction gate and the `equity_index` cluster filter would interfere and need bypassing for ORB;
  1-min bars for the trigger. Per the IG CLAUDE.md, this counts as order-path work → it needs the pre-flight and approval first.

### Part 13d — IG port parity and a correction (Oct 2 2026)
- The IG bot's Python port (`IG/src/orb.py`) reproduces this engine's decision on **every one of 522 non-holiday days**
  (trend, side, entry, exit reason, R to 1e-3). The only 2 breaks in the first pass were **NYSE holidays** (Presidents' Day
  2025-02-17, July 4 2025). Oanda's US30 trades thinly on those days, and this engine carried the July 4 trade into the next
  session for **+2.81R**, an artifact.
- **Corrected expectations, holidays excluded (15 in the sample):** pop variant **+0.306R/trade, n=50** (was +0.37, n=53);
  plain variant **−0.042R, n=248**. The live shadow compares against these, not the earlier numbers.
- Shadow built as IG commit 3656e79 (committed locally on Oct 2, push and deploy pending) (`orb-shadow` / `orb-shadow-plain` in benched_outcomes, `/orb` tally).

### Part 13e — Gold: 15-min range + 5-min break-and-retest (user idea, Oct 2 2026). PRE-REGISTERED before running.
Gold already failed ~1,450 ORB variants (Parts 13/13b), so this is ONE small pre-registered family, not a new search.
- Range: first 15 min from 09:30 ET (1-min mid). Variant: 08:20 ET (COMEX gold open).
- Break: a 5-min mid close beyond the range. Trend: M5 swing structure (variant: none = first side to break).
- Retest: within 12 five-minute bars, a 5-min bar's mid low (long) touches the broken level and closes back beyond it →
  enter at the next 1-min open (ask/bid). A 5-min close back inside the range first = failed break, stand aside.
- Stop: opposite side of the range (variant: range midpoint). TP 2R. BE at +1R variant. Flatten 15:30 ET. 1 trade/day.
- **Primary: 09:30 / swing / opposite-side stop / no BE.** Grid 2×2×2×2 = 16. Controls: forced long/short on the same
  days, coin-flip direction, by year, best-of-16 under a coin flip. US30 is reported for information only.

**Result (13e):** `ORB_RETEST=XAU_USD,US30_USD`, NYSE holidays excluded.
- **Gold primary (09:30/swing/opp/noBE): n=101, WR 41%, avgR −0.044 [−0.24,+0.14], PF 0.91.** Y1 −0.09 / Y2 +0.02.
  The trend direction adds nothing: it beats a coin flip in 56% of runs; longs +0.03 / shorts −0.13; forcing long −0.08,
  forcing short −0.03. 46% of trades end on the 15:30 clock (median stop $11.6, so the 2R target is ~$23 away).
- **Gold grid of 16: all CIs contain zero, the best is +0.043 (08:20/swing/mid), and best-of-16 vs coin flip p = 0.56.**
  The 08:20 COMEX open is no better. Halves are unstable (e.g. 08:20/swing/opp Y1 +0.10 → Y2 −0.33).
- US30 for information: primary −0.15R; best +0.04, p = 0.67. The retest version does NOT carry the US30 pop edge.
- **HIGH confidence: no edge in 15-min range + 5-min break-and-retest on gold.** Gold's NY-open ORB is now closed across
  1-min/5-min triggers, 5/15-min ranges, the 09:30 and 08:20 opens, fixed/volatility/structure stops, and trend filters.

### Part 13f — Hour-of-day / day-of-week drift scan on gold (Oct 2 2026, inline node on the M1 cache)
23 UK hours × 539 days, returns de-trended by the overall +0.26 bps/hour bull drift. Largest |t|: 01:00 UK +2.40, 07:00 +2.05.
With 23 tests the null's expected max |t| is ~2.6, so **nothing survives correction**. The two "best" hours are also
year-2-only (01:00: Y1 +1.6 → Y2 +5.4 bps; 07:00: Y1 −0.3 → Y2 +5.4), and a round trip costs ~1.7–1.9 bps of spread
against effects of 2–3 bps. Day of week flips sign between years (Tue +1.27 → −0.79, Thu +0.87 → −0.61).
**No calendar or timing anomaly. The only robust feature of gold in this window is the drift itself.**

---

## Part 14 — Do real yields and the dollar add an edge on gold? (Oct 2 2026). Script: `research_macro_filter.js`. PRE-REGISTERED.

### Question
Gold's textbook drivers are US real yields (falling = bullish) and the dollar (falling = bullish). This is information
that is NOT in gold's own chart, which every earlier part was limited to.
- **(A)** Does LAGGED macro predict gold's next move at all (daily, ~2005–2026)?
- **(B)** Does it improve the bot's own EMA-Trend signals (24 mo, real strategy code, bracket exit, 15-min fill delay)?

### Hypotheses
- H1: Macro adds information. Trades aligned with the macro tailwind beat opposed ones.
- H2: Gold prices macro in instantly; EMA trend already embeds it. Lagged macro adds nothing.
- H3: The link broke in 2022+ (gold rallied through high real yields on central-bank buying), so even if (A) worked
  historically it fails in the bot's window. **Prior: H2/H3 more likely than H1.**

### No look-ahead
- Real yield = FRED DFII10 (10y TIPS), using only dates STRICTLY BEFORE the signal's NY date.
- Dollar = DXY rebuilt from Oanda FX (ICE weights: EUR −0.576, JPY 0.136, GBP −0.119, CAD 0.091, SEK 0.042, CHF 0.036),
  at the signal's own bar. FRED's broad dollar index (DTWEXBGS) is REJECTED: it is published weekly, so using it would
  silently look ahead.

### Pre-registered definitions
- RY5 = DFII10 change over the last 5 available business days (bp). USD5 = log change in synthetic DXY over 5 days.
- Macro BULL = RY5<0 AND USD5<0; BEAR = both >0; else MIXED. A trade is ALIGNED if it is a BUY in BULL or a SELL in BEAR,
  OPPOSED if the reverse.
- **(B) primary:** in-session signals, 15-min delay. Metric: E[R](aligned) − E[R](opposed), month-block bootstrap 90% CI.
  PASS = CI excludes 0 AND the same sign in both halves of the window. Secondary: E[R] after dropping opposed vs all.
  One variant only: 20-day lookback. Nothing else.
- **(A):** next-day gold log return on BULL days minus BEAR days. Year-block bootstrap. Sub-periods 2005–12 / 2013–19 /
  2020–26, plus the contemporaneous correlation as a sanity check (it should be strongly negative).

### Evidence (run Oct 2 2026; replay uses the LIVE container's strategy env, since the local .env is stale)
Baseline replay: 124 in-session signals, E[R] +0.285, PF 1.50 (it reproduces Part 3's +0.25 on a longer window).
Signals are evaluated bar by bar and overlap, so their n overstates the independent evidence (live is ~3 trades/month).

**(A) Daily 2006–2026, next-day return BULL minus BEAR:**
| lookback | 2006–12 | 2013–19 | 2020–26 | ALL (90% CI) |
|---|---|---|---|---|
| 5d (primary) | +6.4bp | +5.0bp | **−4.6bp** | +2.3bp [−4.1, +8.4] |
| 20d | +3.0bp | +6.9bp | +4.2bp | +4.8bp [−0.5, +10.5] |
The same-day gold/DXY correlation is a stable −0.41 in every period, so the relationship is real CONTEMPORANEOUSLY.
LAGGED, every CI contains zero. The 5d sign flips in 2020–26 (the H3 decoupling). The 20d variant is positive in all
three periods but borderline. At ~5bp/day it is close to a round-trip spread (~1.8bp): not tradeable on its own. MEDIUM.

**(B) Bot signals, 5d (primary):** ALIGNED n=56 +0.32 | OPPOSED n=21 −0.16 | MIXED n=47 +0.45.
ALIGNED−OPPOSED **+0.48, 90% CI [−0.37, +1.15]** (H1 +0.39, H2 +0.42). **FAILS the pre-registered bar (CI includes 0).**
Dropping OPPOSED: +0.09R [−0.02, +0.23]. **20d variant contradicts it:** ALIGNED +0.22 vs OPPOSED +0.39 (−0.17).
Descriptive only: "real yield alone" flips between lookbacks too (5d: with +0.41 / against −0.02; 20d: +0.16 / +0.51).
A filter whose sign depends on whether you look back 5 or 20 days is noise at this sample size.

### Confidence & conclusion
- **H2/H3 supported, H1 not.** HIGH confidence there is no macro filter for the bot that this data can justify.
  MEDIUM that a slow (20d) daily macro tilt has a tiny, historically consistent drift, too small to trade alone.
- Self-critique: 21 opposed signals is too few to detect even a large effect. Absence of proof ≠ proof of absence.
  But adopting the 5d filter would be choosing the lookback that happened to work, which is exactly the snooping this
  protocol forbids.
- **Next:** none for the live bot. If revisited, the only honest route is a forward test: log the macro state on every
  live trade (cheap) and judge after ~40 trades, rather than mining the same 24 months again.

### Part 14 — FORWARD TEST, pre-registered Oct 2 2026 (no bot change)
Everything after **2026-10-02** is unseen data. Rules FROZEN exactly as the 5d primary above: DFII10 5-obs change (dates
strictly before the signal's NY date), synthetic DXY 120-H1-bar log change, BULL/BEAR/MIXED, ALIGNED/OPPOSED.
- **Data:** `research_session_filter.js` (live container strategy env, 15-min delay) → `research_macro_filter.js`, with
  signals restricted to time ≥ 2026-10-03. Fresh downloads, nothing reused from the in-sample run.
- **Review date: 2027-10-04** (or earlier if OPPOSED reaches n ≥ 20).
- **PASS (adopt as a live filter candidate):** ALIGNED−OPPOSED > 0 with a month-block 90% CI excluding 0, AND
  dropping OPPOSED improves E[R] by ≥ +0.05R. Anything else = FAIL, and the idea is closed.
- **Not allowed at review:** changing the lookback, the weights or the classification, or pooling in-sample data.

---

## Part 15 — "Flush and reclaim": can intraday V-turns be traded? (Oct 16 2026). Script: `research_flush_reclaim.js`. PRE-REGISTERED.

### Question
Oct 16 2026: gold flushed to ~$4160 at 14:20 UK (stopping out live #1494 at the low), ripped to ~$4203 by 15:30, then
fell back to ~$4162. User asked whether moves like this can be traded mechanically. Test a short-timeframe reversal rule.

### Sub-questions
1. Does buying a sharp 15-min drop once price reclaims the drop candle's open (and the mirror for spikes) earn E[R] > 0
   after the real bid/ask spread?
2. Does it survive a later fill (5 / 15 min) and the out-of-sample half?
3. Is it different from the opposite trade (momentum: flushes continue)?

### Hypotheses
- **H1 reversal edge:** the reclaim marks failed breakdowns; E[R] > 0 with a CI excluding 0.
- **H2 noise:** the reclaim is random; E[R] ≈ −spread cost (slightly negative).
- **H3 momentum:** flushes tend to continue; the reclaim trade loses more than spread and the reverse trade would win.

### Rules — FROZEN before any results were seen
- Data: Oanda XAU_USD M1 bid/ask, 2024-10-01 → 2026-10-16. Mid = (bid+ask)/2 for signals; fills on bid/ask.
- **Flush candle (long setup):** a completed M15 mid candle (clock-aligned) with open − low ≥ $15. Spike (short setup):
  high − open ≥ $15. If both, skip.
- **Trigger:** within the 30 minutes after the M15 candle closes, the first M1 whose mid close is back above the flush
  candle's open (long) / below it (short).
- **Entry:** open of the next M1 bar, at the ask (long) / bid (short). Window 08:00–22:00 UK Mon–Fri on the trigger bar.
- **Exit:** stop $10 from the fill, take-profit 2R ($20). Stop checked on bid (long) / ask (short); if stop and TP are
  both touched in the same minute, the stop counts first. No time stop. One position at a time; setups during a trade are skipped.
- **PRIMARY:** E[R] with a month-block bootstrap 90% CI. **PASS = CI excludes 0 AND both halves (split 2025-10-01)
  positive AND the +5-min-delay variant still positive.** Anything else = FAIL.
- **Reported as a grid, not chosen from:** threshold $10/$15/$20 and 1.0×H1-ATR(14); TP 1R/1.5R/2R/3R; stop $10 vs
  below the flush extreme − $1; entry delay +0/+5/+15 min; long/short split; reverse (momentum) trade.

### Evidence (run Oct 16 2026; 723,317 M1 bid/ask bars 2024-10-01 → 2026-10-16; mean in-session spread $0.63 = 0.063R)
| Variant | n | /mo | WR | E[R] (90% month-block CI) | PF | H1 / H2 |
|---|---|---|---|---|---|---|
| **PRIMARY $15, $10 stop, 2R, +0 min** | 480 | 19.6 | 30% | **−0.107 [−0.199, −0.047]** | 0.85 | −0.55 / −0.09 |
| +5 min delay | 456 | 18.6 | 29% | −0.158 [−0.247, −0.080] | 0.78 | |
| long only / short only | 305 / 220 | | | −0.164 / −0.115 | | |
| REVERSE (momentum) | 474 | | 28% | −0.156 [−0.267, −0.063] | 0.78 | |
| $10 / $20 / 1×H1-ATR threshold | 1051 / 242 / 179 | | | −0.093 / −0.045 / −0.112 | | |
| TP 1R / 1.5R / 3R | | | | −0.103 / −0.106 / −0.072 | | |
| stop beyond flush extreme, 2R / 1R | | | | −0.130 / −0.056 | | |
| **Zero spread (fills at mid), primary** | 479 | | 34% | **+0.020 [−0.096, +0.099]** | 1.03 | |
| Zero spread, REVERSE | 473 | | 30% | −0.090 | | |
32-cell threshold × TP × delay sweep: 31 negative, the one positive is $20/3R/+0 at +0.01 (and −0.17 at +5 min).
Caveat: a fixed $ threshold puts 460 of 480 primary trades after Oct 2025 (gold's vol regime); the ATR-scaled variant
spreads them evenly and fails the same way. Oct 16 itself: no M15 candle dropped $15 (largest $12.8 at 12:45 UTC); the
rally candle (13:30 UTC, +$19.5) would only have set up a SHORT reclaim, which never triggered. The rule would not
have caught the day that prompted it.

### Confidence & conclusion
- **FAIL on every pre-registered criterion. H2 (noise) supported — HIGH.** At zero cost the reclaim trade is ≈ 0R;
  the spread then makes it reliably negative. H3 (momentum) not supported either: the reverse trade also loses.
  H1 (reversal edge) ruled out at this spec. Delay makes it worse, as with every intraday idea tested here.
- Self-critique: stop-first-in-same-minute is slightly pessimistic, but the zero-spread run shows there is nothing for
  a fairer fill model to rescue. Only one rule family was tested; this does not prove no intraday reversal edge exists,
  but 15-min flush/reclaim on gold is closed.
- **Next:** none. Do not revisit on another hindsight V-turn chart.

## Part 16 — Oct 28 loss + the proposed Learning Enhancement Module: what turns this around? (Oct 29 2026)

### Question
1. Was the Oct 28 loss a malfunction or a normal stop? 2. Is the bracket era behaving outside expectation?
3. Can the ML signal filter in `LEARNING_ENHANCEMENT.md` realistically be validated to its own 200-OOS-trade bar?

### Hypotheses
- H1: something broke (sizing, stop, fill). H2: normal variance of a modest edge, made to feel worse by the Sep-21 £ scale-up.
- H3: a p_win filter over entry-time features can remove losers. H3-null: the features have already been mined (Parts 8–15, 71-config WRC p=0.36) and a learned filter will overfit.

### Evidence (tracker pulled from VPS Oct 29; R computed from prices)
- Oct 28 LONG 69u $4049.02 → stop $4032.72, `STOP_LOSS_ORDER`, **−1.00R, −£854**, fill $0.02 past the stop. Risk check: £85.6k × 1% = £856. Stop $16.28 (< $20 cap) gives 69u. **Correct size, clean fill.** H1 rejected — HIGH.
- Bracket era n=8: **3W/5L** (TP 3/8), sumR **−0.38**, PF 0.94, max DD 5.4R; last 4 trades all losses. All 8 LONG.
  Backtest expectation E[R] +0.15 to +0.25R/trade, ~4.5R typical DD. At n=8 the SE on mean R is ~0.6R, so −0.05R/trade is inside the noise band. H2 supported — MEDIUM (n=8 can't confirm the edge either way).
- £ pain: the last 2 losses (−£651, −£854) came after the Sep-21 risk raise 0.5%→1% plus the FX fix (2.7× £ per R). The same R pattern before Sep 21 would read −£319 each.
- Weak pattern, LOW confidence, NOT actionable: the 3 TP winners had legATR 1.92–2.09 and pullback −6% to −8% of ATR; the last 3 losers had legATR 1.58–1.73, and the Oct 28 entry had essentially zero pullback (−0.001). n=8, found post hoc. This is the kind of hypothesis a Phase 0 ledger exists to test, not one to trade on.
- Feasibility of the module's test bar: live rate ~3 signals/mo → 200 filter-taken OOS trades ≈ 6+ years. The 24-mo replay yields ~72 in-session entries. Reaching 200 OOS trades the filter keeps (plus a training window) needs ~10+ years of H1 history, with $-denominated params (MAX_SL $20, leg filter in ATR is fine) rescaled for old price levels. Possible, but a real project.

### Conclusion
- Nothing is broken; the strategy is running as designed through a losing streak. Do not change entry/exit rules in reaction (Part 10–12 say parameter tuning doesn't help).
- The only lever that changes the £ pain is risk per trade (edge-neutral, see position-sizing-fix).
- Learning module: Phase 0 (signal ledger incl. rejected signals) is cheap and harmless and worth building. Validating Phases 1–2 to the module's own 200-trade bar must come from a long historical replay, not live data. Prior odds of passing are LOW given the features are already mined.

### Next steps
- User decision: keep 1% paper risk or drop back to 0.5%.
- If approved: build Phase 0 ledger (live) + a 10y+ historical signal ledger (offline) and pre-register the walk-forward test.

### Addendum (same day) — "would shorting the 5 losses have won?" + Phase 0 built
- Mirror replay on M1 bid/ask (same $ stop, entry at the next minute's open, stop-first on ties; scratchpad `mirror/mirror.mjs`):
  - 5 losers flipped to SHORT, 2R target: **2 win, 3 lose = +1R**. At 1R target: 5/5 win (+5R), near-tautological since a −1R long stop is roughly a +1R short move.
  - All 8 flipped (you can't know in advance which will lose): SHORT 2R = **−2R** vs LONG +1R on the same replay. SHORT 1R = +2R, LONG 1R = −2R.
  - Reading: shorting only the losers is pure hindsight. Flipping everything at 2R is worse. The 1R flip is "price round-trips in a downtrending Oct", which is Part 9's drift finding, n=8. **Not a signal — HIGH.**
- Phase 0 signal ledger implemented: `src/signal_ledger.js`, candidate snapshot in `EmaTrendStrategy._buildCandidate`, offline labeller `scripts/label_signals.mjs`, `npm run test:ledger` (29 assertions). Old vs new strategy compared on 3,000 random series: signal/reason/confidence **byte-identical** (0 diffs), so trading behaviour is unchanged.

## Part 17 — Does the live EMA Trend rule work on M15? ("more, smaller, quicker trades") (Oct 29 2026). Script: `research_m15_trend.js`. PRE-REGISTERED.

### Question
User wants more trades that get in and out quicker for smaller profits, without a months-long live experiment.
Part 9b showed smaller TPs on the H1 entries lose edge; Parts 13/15 showed intraday ideas die to spread. Untested:
the SAME EmaTrendStrategy (real code, live env values) run one timeframe down — M15 signals, H1 as the HTF
(the same 4× ratio as live H1→H4). Smaller ATR → smaller stops → smaller £ per trade at the same % risk, more signals.

### Hypotheses
- H1 (edge scales down): the trend/pullback edge is fractal; M15 keeps E[R] > 0 after spread at ~3–4× the trades.
- H2 (cost kill): M15 stops are ~$5–10, spread ~$0.4–0.7 = 5–13% of R; any gross edge is eaten (Parts 13/15 pattern).
- H3 (noise): EMA 3/8/21 alignment on M15 is mostly noise; E[R] ≈ 0 even at zero spread.

### Pre-registered design (fixed before any data is fetched)
- Data: Oanda XAU_USD M1 bid/ask 2024-10-01 → 2026-10-28; M15 and H1 mid candles aggregated from M1 mids.
- Signals: real `EmaTrendStrategy.evaluateSetup` on a 250-bar M15 window, HTF = H1 candles CLOSED by signal time,
  RSI from `TechnicalAnalysis.getLatestIndicators`. Live env: ADX_MIN 20, RSI_BUY_MAX 60 / SELL_MIN 45, pullback
  0.3%, leg filter enforced 2.0× over 6 bars, ATR×1.5 stop clamped $2–$20, ALLOW_SHORT.
- Entry: open of the first M1 bar ≥ M15 close + 1 min (a bot scanning right after each M15 close). LONG buys ask, SHORT sells bid.
- Exit: resting stop + 2R target on M1 bid/ask, stop first when a bar touches both, gaps fill at the open, 48h cap.
- Session 08–22 UK at fill time. One position at a time (signals while a trade is open are dropped). No cooldown.
- **PRIMARY = 2R target (live rule).** 1R and 1.5R reported alongside; a 1R/1.5R pass with a primary fail is post hoc, NOT a pass.
- **PASS requires ALL of:** (a) primary E[R] > 0 with month-block bootstrap 90% CI lower bound > 0 (2000 draws);
  (b) E[R] > 0 in both halves (split 2025-10-01); (c) ≥ 8 in-session trades/month; (d) +5-min entry delay still E[R] > 0.
  Anything else = FAIL. Zero-spread (mid fills) run reported as a diagnostic for H2 vs H3.

### Evidence (run Oct 29 2026; 733,066 M1 bid/ask bars 2024-10-01 → 2026-10-28, 24.9 months; median in-session spread $0.59)
| Variant | n | /mo | med stop | med hold | E[R] 2R (90% CI) | PF | H1 / H2 | E[R] 1R / 1.5R |
|---|---|---|---|---|---|---|---|---|
| **PRIMARY M15, +1 min, bid/ask** | 272 | 10.9 | $10.61 | 2.3h | **+0.026 [−0.099, +0.151]** | 1.04 | +0.018 / +0.032 | +0.001 / +0.034 |
| M15, +5 min | 277 | 11.1 | $10.76 | 2.3h | +0.026 [−0.082, +0.132] | 1.04 | −0.006 / +0.048 | −0.009 / +0.043 |
| M15, zero spread | 272 | 10.9 | | 2.4h | +0.120 [−0.008, +0.246] | 1.19 | +0.105 / +0.131 | +0.080 / +0.106 |
| ANCHOR live H1 / Oanda H4, +15 min | 73 | 2.9 | $20.00 | 5.5h | +0.038 [−0.162, +0.233] | 1.06 | **+0.182 / −0.062** | −0.025 / +0.061 |
| ANCHOR H1, zero spread | 73 | | | | +0.080 | 1.13 | +0.175 / +0.014 | |
(UTC-bucket H4 anchor: −0.003, H1/H2 +0.182 / −0.132 — HTF alignment matters a little, not the story.)

### Verdict: **FAIL** (criterion a: CI includes zero). b, c, d pass.
- **H2 (cost kill) supported — MEDIUM.** The gross M15 edge is ~+0.12R; the spread takes ~0.09R of it ($0.59 on a ~$10.6 stop),
  leaving ≈ 0. Same pattern as Parts 13/15. 1R/1.5R don't rescue it. Not worth building.

### ⚠️ Bigger finding from the anchor (post hoc, flagged as such)
- The live H1 rule on this stricter engine (real bid/ask, M1, one position): **+0.18R/trade Oct 2024–Sep 2025, −0.06R Oct 2025–Oct 2026.**
  Earlier "+0.15 to +0.29R" figures sat mostly on the good first year. Live bracket era (n=8, −0.05R) agrees with the recent half.
- Mechanism candidate: **the $20 stop cap now binds on 42 of 43 recent trades (vs 4 of 30 in year 1)**. Live agrees: 7 of 8
  bracket trades had exactly $20 risk. In the high-vol regime the strategy no longer runs its designed 1.5×ATR stop but
  a fixed $20 ≈ 0.8×ATR stop. Year-1 uncapped trades: +0.248R (n=26); capped: −0.25 (n=4, yr1), −0.04 (n=42, yr2).
- Cap and regime are fully confounded here (nearly every recent trade is capped), so this does NOT show the cap is the cause.
  The cap was tuned in July under the TRAIL exit ($20 beat $40 there) and has never been re-tested under the bracket exit.
- Confidence: edge decayed in the last year — LOW-MEDIUM (n≈40 per half, CIs wide). Cap as cause — LOW (hypothesis only).

### Next
- Candidate pre-registered test: re-run the anchor with the cap widened ($30 / $40 / none) under the bracket exit, judged on
  the Oct 2025–Oct 2026 half, paired on the same signals. Caveat in advance: it is chosen after seeing this split → snooping;
  ~40 trades → low power. A pass would justify a paper change only, not confidence.

## Part 18 — Is the $20 stop cap hurting the strategy under the bracket exit? (Oct 29 2026). Script: `research_stop_cap.js`. PRE-REGISTERED.

### Question
Part 17 found the $20 cap (EMA_TREND_MAX_SL=2000) binding on 42/43 trades since Oct 2025 while the H1 edge went to ≈ −0.06R.
Does a wider cap restore the designed 1.5×ATR stop and the edge? **Chosen after seeing that split, so snooping-prone.**

### Hypotheses
- H1 (cap is the cause): a $20 stop ≈ 0.8×ATR in the current regime sits inside normal H1 noise; widening it lifts E[R] in the recent half.
- H2 (regime is the cause): the recent year is simply worse for this entry; wider stops change little, or make it worse (longer holds, more gap exposure).
- H3 (tail cost): wider stops win a little more often but bigger losses on gaps cancel it.

### Pre-registered design (fixed before running)
- Same engine as the Part 17 anchor: real EmaTrendStrategy (live env), H1 signals, Oanda H4 HTF closed by signal time, entry at the first
  M1 bar ≥ H1 close + 15 min, M1 bid/ask fills, stop-first on ties, gaps at the open, **120h cap** (longer stops need it), session 08–22 UK.
- Variants: MAX_SL **$20 (baseline), $30, $40, none ($100)**; MIN_SL $2; stop = clamp(1.5×ATR); TP = 2× stop. R is per-variant risk,
  so at fixed % risk E[R] compares directly in £.
- **PRIMARY = paired, all in-session signals resolved independently** (signals don't depend on the cap), per-signal R difference vs $20,
  month-block bootstrap (4000 draws), judged on **Oct 2025 → Oct 2026**.
- **A variant PASSES only if ALL hold:** (a) recent-half paired diff vs $20 has **95% CI lower bound > 0** (stricter than 90% because 3 variants);
  (b) its own recent-half E[R] > 0; (c) year-1 (Oct 2024–Sep 2025) paired diff ≥ −0.05R (not buying the recent year at year-1's cost);
  (d) realistic portfolio (one position, live 2h cooldown) recent-half E[R] above the $20 baseline's.
- Reported, not judged: median hold, % holds > 24h, worst single trade (gap exposure), win rate.
- If several pass, the narrowest passing cap is preferred (least tail exposure). A pass justifies a paper change only.

### Evidence (run Oct 29 2026; 114 in-session signals, 46 year-1 / 68 recent; same M1 bid/ask cache as Part 17)
| Recent half (Oct25–Oct26) | E[R] all signals | WR | med hold | >24h | worst | paired diff vs $20 [95% CI] | portfolio n / E[R] |
|---|---|---|---|---|---|---|---|
| $20 (live) | −0.080 | 31% | 5.1h | 16% | −1.45 | baseline | 40 / +0.039 |
| $30 | −0.029 | 32% | 7.3h | 21% | −1.00 | +0.051 [−0.170, +0.290] | 37 / +0.054 |
| $40 | +0.103 | 37% | 11.8h | 25% | −1.00 | **+0.183 [−0.143, +0.600]** | 36 / +0.167 |
| none | +0.059 | 35% | 12.5h | 25% | −1.00 | +0.139 [−0.164, +0.544] | 36 / +0.167 |
Year 1 (median ATR $6.80, cap binds on 3 of 46): all caps ≈ identical (+0.43 all-signal, +0.19–0.20 portfolio), diff −0.005.
Recent half: median ATR **$16.65**, the $20 cap binds on **65 of 68** signals.

### Verdict: **FAIL for every variant** (criterion a: no 95% CI clears zero). $40/none pass b, c, d.
- Direction favours a wider cap (H1), most at $40, but the CI is 4× wider than the effect: ~68 clustered signals can't
  separate +0.18R from 0. **H1 not supported, not refuted — LOW.** H3 not seen (no gap worse than −1R at wider caps here).
- Sensitivity note: the Part 17 anchor's recent-half −0.062 becomes +0.039 here (120h vs 48h time cap + 2h cooldown).
  The "decay" is real in direction (year 1 ≈ +0.2R, recent ≈ 0) but its size is fragile. Recent-year edge ≈ 0 either way.
- Per protocol: no change. Changing the cap would also bump CONFIG_REGIME and restart the only live sample.

### Next
- Keep $20; keep counting bracket trades to n=20 (~Feb 2027). Re-run this script then with the extra months as a
  confirmation-only check (no new variants): if $40 again leads with a tighter CI, it becomes a real candidate.
- Phase 0 ledger logs `stopDistance` and `atr` on every candidate, so labelled skipped signals add cap evidence for free.

## Part 19 — Does the live EMA Trend rule work on other markets? (Oct 29 2026). Script: `research_multi_market.js`. PRE-REGISTERED.

### Question
Gold H1 gives ~3 trades/month and every attempt to squeeze more out of gold has failed (M15, RSI band, stop cap, V-turns).
Two sub-questions: (1) Is the edge general to trending markets, or gold-specific (or luck)? Unchanged rules on markets they were
never tuned on are a genuine out-of-sample test. (2) If general, how many extra trades/month would it add?
The n=20 live checkpoint (~Feb 2027) cannot answer either: at ±1.44R per-trade SD, n=20 gives a 95% band of about ±0.63R.

### Hypotheses
- H1 (general trend edge): EMA alignment + pullback + rising ADX captures trend continuation on any liquid trending market;
  pooled out-of-sample E[R] > 0.
- H2 (gold-specific / overfit): the parameters were chosen on gold; elsewhere E[R] ≈ 0 or negative (silver already −0.18R).
- H3 (cost-limited): gross edge exists but spread/ATR is worse on some markets, so it shows at zero spread only.
- H4 (correlated luck): positives come only from the US index cluster, which is one bet, not three.

### Pre-registered design (fixed before any non-gold data was fetched)
- Markets: XAU_USD (reference only, tuned in-sample), and OUT-OF-SAMPLE: XAG_USD, US30_USD, SPX500_USD, NAS100_USD, WTICO_USD,
  EUR_USD, GBP_USD, USD_JPY. No additions or removals after seeing results.
- Clusters (for the breadth criterion): Silver, US indices (US30+SPX500+NAS100 = ONE cluster), Oil, EUR, GBP, JPY → 6 clusters.
- Engine = Part 18: real EmaTrendStrategy with live env, H1 from M1 mids, Oanda H4 mid HTF closed by signal time, entry at first
  M1 bar ≥ H1 close + 15 min, M1 bid/ask fills (each market's own spread), stop-first on ties, gaps at the open, 120h cap,
  session 08–22 UK, Oct 2024 → Oct 28 2026.
- Rules exactly as coded, no per-market tuning. The pullback gate stays 0.3% of price (as coded) even though that is a different
  multiple of ATR per market — changing it would be tuning. Stop = 1.5×ATR **unclamped** (the $2–$20 clamp is in gold dollars and
  has no meaning elsewhere); TP = 2× stop.
- Realistic portfolio per market: one position at a time, 2h cooldown after exit. Markets run independently in parallel.
- **PRIMARY:** pooled per-trade E[R] over the 8 out-of-sample markets' portfolio trades; 95% month-block bootstrap (4000 draws;
  resampling whole months keeps cross-market correlation within a month).
- **PASS only if ALL hold:** (a) pooled E[R] 95% CI lower bound > 0; (b) ≥ 4 of 6 clusters have E[R] > 0;
  (c) pooled E[R] > 0 in both halves (Oct 2024–Sep 2025, Oct 2025–Oct 2026).
- Reported, not judged: per-market n, trades/month, E[R], WR, PF, halves; zero-spread E[R] (H3); 24h-session E[R];
  median spread as a fraction of the stop; median pullback gate in ATR units; gold with the live $20 clamp vs unclamped.
- Overnight financing is NOT modelled (holds are ~5–12h median); flagged as a small unmodelled cost.
- If PASS: the positive clusters become candidates for a paper deploy, which needs the user's approval and a CONFIG_REGIME decision.
  If FAIL: the multi-market route is closed for this rule, and gold's year-1 result is more likely gold-specific or luck.

### Evidence (run Oct 29 2026; ~720–770k M1 bid/ask bars per market, Oct 2024 → Oct 28 2026)
| Market | n | /mo | E[R] [95% CI] | WR | PF | yr1 / recent | zero-spread | spread/stop | pullback gate (ATR) |
|---|---|---|---|---|---|---|---|---|---|
| XAU (ref, unclamped) | 65 | 2.7 | +0.197 [−0.060, +0.455] | 40% | 1.33 | +0.19 / +0.20 | +0.24 | 0.03 | 0.87 |
| XAG | 66 | 2.7 | +0.089 [−0.227, +0.365] | 36% | 1.14 | −0.25 / +0.34 | +0.09 | 0.05 | 0.46 |
| US30 | 59 | 2.4 | +0.017 [−0.474, +0.442] | 34% | 1.03 | −0.10 / +0.14 | +0.02 | 0.02 | 1.70 |
| SPX500 | 53 | 2.2 | −0.285 [−0.733, +0.231] | 26% | 0.65 | −0.16 / −0.40 | −0.28 | 0.03 | 1.53 |
| NAS100 | 49 | 2.0 | −0.051 [−0.500, +0.527] | 33% | 0.93 | −0.44 / +0.43 | +0.01 | 0.02 | 1.12 |
| WTICO | 59 | 2.4 | +0.109 [−0.321, +0.544] | 34% | 1.16 | +0.27 / −0.02 | +0.12 | 0.06 | 0.54 |
| EUR_USD | 70 | 2.9 | −0.220 [−0.520, +0.095] | 27% | 0.70 | −0.37 / −0.10 | −0.16 | 0.09 | 2.79 |
| GBP_USD | 78 | 3.2 | −0.231 [−0.622, +0.230] | 26% | 0.69 | −0.17 / −0.29 | −0.12 | 0.08 | 2.63 |
| USD_JPY | 62 | 2.5 | +0.016 [−0.263, +0.279] | 34% | 1.02 | +0.00 / +0.03 | +0.06 | 0.05 | 2.27 |
- **Pooled 8 out-of-sample markets: n 496 (20.3/mo), E[R] −0.074 [−0.216, +0.072], WR 31%, PF 0.89.** Halves −0.161 / −0.001.
  Zero spread −0.034 [−0.180, +0.119]; 24h session −0.122. Clusters > 0: Silver, Oil, JPY (3 of 6).
- Gold with the live $2–$20 clamp: n 69, +0.124 [−0.122, +0.373], yr1 +0.200 / recent +0.065.

### Verdict: **FAIL on all three criteria.** H1 (general trend edge) not supported — **HIGH** for "no broad edge at these exact rules".
- H3 (cost-limited) rejected: still negative pooled at zero spread. Spread is not what's missing.
- H4 moot: the US index cluster is net negative.
- H2 (gold-specific) is the best-supported reading, with one caveat found after the run (post hoc, **LOW**): the pullback gate
  is 0.3% of price, which is ~0.5–0.9 ATR on gold/silver/oil but 1.1–2.8 ATR on indices and FX, i.e. effectively switched
  off there. The three markets where the gate binds like it does on gold (XAG, WTICO, XAU) are the three most positive;
  the FX pairs, where it is ~2.5 ATR, are the worst. That is a rules-transfer issue, not necessarily absence of edge, but
  it was spotted from the results and every per-market CI spans zero — so it is a hypothesis for a new pre-registered
  test, not a finding.
- Side note (snooping-prone, Part 18 already looked): gold unclamped recent half +0.20 vs clamped +0.065 — same direction
  as Part 18, still CI spanning zero.
- Silver here +0.09 vs −0.18 in the Aug 12 test (different engine, period and stop rule); both CIs span zero. Still no case for it.

### Next
- Per protocol: no deploy. Multi-market route CLOSED for the rule as coded.
- Possible Part 20 (only if the user wants it): pre-register an ATR-normalised pullback gate (gold-equivalent ≈ 0.85×ATR,
  chosen from gold, not from these results) on the same 8 markets. Expect it to be a long shot: even the best clusters
  here are +0.1R with CIs ±0.3–0.4R.

## Part 20 — (A) ATR-normalised pullback gate across markets; (B) independent check of the wider gold stop (Oct 29 2026). Script: `research_pullback_atr.js`. PRE-REGISTERED.

### Question
(A) Part 19's post-hoc lead: the 0.3%-of-price pullback gate is ~0.85×ATR on gold but 1.1–2.8×ATR on indices/FX (effectively off).
With the gate set in ATR units, does the rule work out of sample? (B) The user may move the gold stop before Feb if the wider stop
"looks better again". Re-running gold cannot confirm it — Parts 18 and 19 used the SAME gold data and signals, so "again" would
be the same evidence twice. An independent check: on the 8 other markets (never used for the stop question), does a stop at
gold's current effective ATR multiple lose to the designed 1.5×ATR on identical entries?

### Hypotheses
- A-H1: the gate was the transfer problem; ATR-normalised, pooled E[R] > 0. A-H2: no edge outside gold regardless of gate.
- B-H1: a capped stop (inside H1 noise) costs R generally, so the gold cap is hurting. B-H2: stop width is roughly R-neutral
  on identical entries (wider stop wins more often but each win is fewer price units per R); gold's gap is noise.

### Pre-registered design (fixed before running; data = Part 19 cache)
- Engine, markets, clusters, period, session, cooldown, 120h cap, 15-min fill delay: identical to Part 19.
- (A) Pullback gate: |price − EMA3| / EMA3 ≤ **0.85 × ATR(14) / EMA3** each bar (0.85 = gold's own median gate in ATR, Part 19).
  Stop 1.5×ATR unclamped, TP 2R. Same PASS rule as Part 19: (a) pooled 8-market E[R] 95% month-block CI lower bound > 0;
  (b) ≥ 4 of 6 clusters E[R] > 0; (c) pooled E[R] > 0 in both halves. If FAIL: multi-market closed for EMA Trend for good.
- (B) k = median over gold's RECENT-half (Oct 2025→) signals of min($20, 1.5×ATR)/ATR, computed from gold only, printed first.
  On the 8 other markets, every Part-20A signal is resolved twice: stop 1.5×ATR vs stop k×ATR (both 2R). Paired per-signal R
  difference (1.5 − k), pooled, month-block bootstrap, all signals (not portfolio — signals are identical, occupancy differs).
  **B-PASS if the pooled paired diff 95% CI lower bound > 0** and ≥ 4 of 6 clusters show diff > 0.
  Also reported, not judged: same paired diff under the Part 19 gate (0.3% of price), and gold's own paired diff (in-sample).
- Decision rule for the gold stop (written now): B-PASS + gold's own diff in the same direction → the designed 1.5×ATR stop
  (MAX_SL raised to $40 as a safety cap) becomes a candidate to deploy now on paper, at the user's call, with a CONFIG_REGIME bump.
  B-FAIL → keep $20 and the Feb re-check.

### Evidence (run Oct 29 2026; same caches as Part 19)
**(A) ATR gate:** pooled 8 markets n 499 (20.5/mo), E[R] −0.073 [−0.214, +0.076], PF 0.90; halves −0.164 / +0.003; zero spread −0.034.
Clusters > 0: 3/6 (Silver +0.09, Oil +0.10, JPY +0.02). Per-market results within ±0.01R and ±3 trades of Part 19 → **FAIL**.
Why it changed nothing (gatecheck, all H1 bars): |price − EMA3| is median 0.2×ATR, p90 0.6×ATR on every market (EMA3 hugs price),
so a 0.85×ATR gate binds on ~3–5% of bars, and the 0.3% gate binds on 6% (gold), 3% (SPX), 0.2% (EUR). The gate is nearly inert
everywhere. **The Part 19 "lead" was my misreading:** I compared the gate's SIZE in ATR across markets without checking how often it binds.
**(B) Stop width, k = 1.205 (gold's effective capped multiple):** paired 1.5×ATR − 1.205×ATR over 786 out-of-sample signals:
**−0.018 [−0.089, +0.052]**, halves −0.032 / −0.005; clusters > 0: 3/6 (only JPY's CI excludes zero, and it's negative). **FAIL**.
Reported only: gold (in-sample, both years) −0.054 [−0.238, +0.131]; pooled under the Part-19 gate −0.018 [−0.091, +0.051].

### Verdict
- (A) FAIL. Multi-market route CLOSED for EMA Trend (Parts 19+20). The edge, such as it is, is gold-specific. **HIGH.**
- (B) FAIL, and the CI is tight: on identical entries, widening 1.2×ATR → 1.5×ATR moves E[R] by ≈ 0 ± 0.07R across 786 signals.
  Supports B-H2 (stop width ≈ R-neutral). Gold's recent +0.14–0.18R "wider is better" in Parts 18/19 is most likely noise on ~68
  clustered signals. **MEDIUM** (other markets ≠ gold, but the mechanism — noise vs stop width — is generic).
- Per the pre-written decision rule: **keep the $20 cap.** No deploy.

### Next
- The Feb re-check of research_stop_cap.js stays, but with a lower prior: B says to expect ≈ 0.
- No further frequency levers queued. Remaining honest position: gold H1 ≈ 3 trades/month at a modest, unproven edge.

---

## Part 21 — Gold fell ~$600 Sep–Oct: would shorts have signalled and won? (Nov 6 2026). Script: `research_shorts_decline.mjs`. NOT pre-registered (diagnostic, asked in a healthcheck).

**Question.** Zero bracket-era shorts while gold fell $4,511 → $3,870 (Sep 1 – Oct 30). Is the rule blind to shorts, and would they have paid?

**Hypotheses.** (H1) The 45–85 short RSI band blocks every short in a real decline. (H2) Shorts were available but lost, so the bot was right to sit out. (H3) The leg filter killed the winners.

**Method.** The real `EmaTrendStrategy` on Oanda H1/H4/M5 mid from May 1. One wide-open pass (RSI open both sides, leg filter observe-only), then exact post-hoc filters. Stop = ATR×1.5 capped at $20, 2R TP, 0.30 spread, 08–22 UK, fill on time and +15 min, sequenced (one position, 2h cooldown). ⚠️ `ALLOW_SHORT` defaults to false in config.js, so set `ALLOW_SHORT=true` or you get 0 shorts silently.

**Evidence (sequenced, E[R] at fill +0 / +15 min):**
| Window | Live rules shorts | Shorts, no RSI floor | Shorts, no RSI floor + no leg filter |
|---|---|---|---|
| Sep 1–Nov 6 (decline) | **0** | n=14/15, +0.06 / −0.22 | n=35/30, +0.01 / +0.19 |
| Jun 1–Jul 10 (decline) | **0** | n=12/11, −0.02 / +0.08 | n=25, +0.43 / +0.31 |
| Jul 10–Sep 1 (rally) | **0** | n=11/9, −0.47 / −0.35 | n=16/15, −0.27 / −0.42 |
- Sanity check: since Sep 1 the replay's live-rule sequence is 4 longs, 0 wins, the same as the bot's real 4 longs (all stopped).
- The RSI 35–45 slice (the bars the floor blocks): 19 bars, E[R] −0.38. Removing the floor does NOT find winners.
- Live logs: in-session, only 2 shorts cleared RSI ≥45 (Oct 6 08h, Oct 27 10h UK), and the leg filter blocked both. Replay: both would have stopped out (−1R each at +0 and +15 min).

**Findings.**
- H1 CONFIRMED [HIGH]: under the live band no short qualified in any window since Jun 1. In a falling market RSI sits below 45 whenever ADX is rising.
- H2 SUPPORTED [MEDIUM]: shorts with the floor removed are ≈0 to negative across all three windows. Sitting out was right.
- H3 REJECTED as an edge [MEDIUM-LOW]: chasing shorts (leg filter off) won in both declines and lost in the rally. That is drift-following, the mirror of [[up-down-asymmetry-is-drift]], and you only know the regime afterwards. n is small and it is one cycle.

**Next.** Nothing to deploy. Don't loosen SELL_MIN or the leg filter because of a decline seen in hindsight. If shorts are revisited, test a regime-conditional rule, pre-registered, over the 24-month set.

### Part 21b — Triple Confirmation shadow replay (Nov 6 2026). Script: `research_triple_confirmation_replay.mjs`.
- There is no real shadow: index.js records the "hypothetical" strategy only when the LIVE strategy also enters, and prices it with Breakout levels. The tracker holds 0 Triple Confirmation trades.
- Replay of the real `strategy.js` + `ta.analyze` (199 H1 bars, VPS env, 08–22 UK, sequenced). Exit A = as configured ($3.50 stop, 1R target); exit B = live bracket ($20 stop, 2R target).
  - May 15–Nov 6: A n=35, E[R] 0.00 / −0.06 (+0/+15 min), median hold 5 min. B n=28–29, −0.05 / +0.02.
  - Jul 10–Nov 6: A n=19, −0.24 / −0.14. B n=17, +0.04 both.
  - Sep 1–Nov 6 (decline, 6 of 10 short): A −0.49, B −0.42.
- Comparison: the EMA Trend replay over Jul 10–Nov 6 gives 9 trades, ≈ +2.9R. Live it made −0.38R over 8 trades.
- Verdict [MEDIUM]: Triple Confirmation trades about 2× as often, with no edge under either exit. As configured, its $3.50 stop is noise on an $18 ATR. Don't switch.

---

## Part 22 — Post-release drift: does gold's reaction to NFP / CPI / FOMC keep going? (Nov 6 2026). Script: `research_post_release.js`. PRE-REGISTERED (written before any event data was pulled).

### Question
After a major scheduled US release, does gold's first 15-minute reaction continue over the next few hours, by enough to trade after spread? This is a separate event-driven sleeve, not a filter on EMA Trend.

### Hypotheses
- **H1 continuation**: markets under-react at first; the 15-min direction persists, so mean post-entry return in the reaction direction is > 0.
- **H2 reversal**: the initial spike over-shoots and fades; the mean is < 0, so fading is the trade.
- **H3 priced in**: 15 minutes is enough; the mean is ≈ 0 and neither direction survives spread.

### Frozen design
- **Events**: BLS Employment Situation (NFP) and CPI at 08:30 ET; FOMC statement at 14:00 ET. Official BLS/Fed calendars, Jul 2024 – Oct 2026, ET→UTC DST-aware. Each one is verified against an Oanda M1 volume spike at the release minute; unverified or market-closed events are dropped and listed.
- **Prices**: Oanda XAU_USD M1 **bid/ask**. Pre-price P0 = mid close at T−1 min. Reaction = mid at T+15 − P0. Direction d = sign(reaction).
- **Entry**: T+15 min, at the ask (long) or bid (short), so the real spread at that minute is paid.
- **PRIMARY (H1/H2/H3 test)**: time exit at **T+4h** on the opposite side of the book. Return expressed in units of the pre-release H1 ATR(14) (currency-free), also reported in $.
- **SECONDARY (tradable)**: same entry, **$20 stop / 2R ($40) TP bracket**, 24h max hold, stops and TPs checked on M1 bid/ask (stop fills at the bar extreme if the bar opens through it, otherwise at level).
- **PASS rule for continuation** (all three): (1) mean PRIMARY return > 0 with an event-bootstrap 90% CI excluding 0; (2) same sign in both time halves (split by event date); (3) same sign in at least 2 of the 3 event types. **Fade** passes only on the mirror of all three, after its own costs. Anything else = H3.
- **Reported, NOT selected from**: entry T+5/T+30; exit T+1h/T+24h; a "big reactions only" cut (|reaction| ≥ 0.5 × ATR). Results that only appear in the sensitivity grid are not a finding.

### Data
- Calendar re-pulled from BLS (empsit / cpi news-release archives) and the Fed FOMC calendar. 74 events Jul 2024 – Nov 6 2026 (28 NFP, 27 CPI, 19 FOMC). The Aug 22 2025 FOMC notation vote was excluded because it had no 14:00 statement. 73 verified: the volume ratio at the release minute was ≥1.4×, median 4.8×. Dropped: NFP Apr 3 2026 (Good Friday, no bars).
- Fetcher: `research_post_release_fetch.mjs` (M1 bid/ask from T−20 min, 1,600 bars; H1 mid for ATR).
- Median 15-min |reaction| $10.85 against a median pre-release H1 ATR of $9.93, so the reaction is about one hour's normal range.

### Evidence (n=73)
| | mean (ATR units) | 90% CI | halves | NFP / CPI / FOMC |
|---|---|---|---|---|
| **Continuation, PRIMARY** | **−0.240** | [−0.75, +0.33] | −0.57 / +0.09 | −0.47 / −0.10 / −0.11 |
| **Fade, PRIMARY** | +0.109 | [−0.46, +0.62] | +0.41 / −0.18 | +0.34 / −0.02 / −0.04 |
| Continuation bracket $20/2R | E[R] −0.141 | [−0.34, +0.09] | — | PF 0.77, 10 TP / 43 stop |
| Fade bracket $20/2R | E[R] +0.042 | [−0.22, +0.27] | — | PF 1.08 |
- Sensitivity (not selected from): no cell has a CI excluding 0. Every cell flips sign between halves, except cont exit+1h, which is negative in both. Continuation at +30 min entry looks positive (+0.14) but is negative in the first half and for NFP.

### Verdict — H3 (priced in) [MEDIUM-HIGH]
- Continuation FAILS all three pass conditions: the mean is negative. The tradable bracket version loses 0.14R/trade.
- Fade FAILS: the CI includes 0, the halves flip sign, and it is positive in only 1 of 3 event types (NFP). The early-half NFP fade is the only bright spot. It is post hoc and n=27, so it is not a finding.
- By 15 minutes after a release, gold has already priced the news. The 4-hour and 24-hour drift after that is noise, about 1 ATR wide either way.
- Self-critique: n=73 is small for an effect this noisy (the CI half-width is ±0.5 ATR). A real but small drift of about 0.1 ATR could not be detected here. That still rules it out as a sleeve, because spread alone costs about 0.07 ATR per round trip.

### Next
- Closed. Don't re-test on a different window or event subset (that is data snooping). Economic data doesn't give this bot a timing edge once it's public, which agrees with Part 8 and Part 14.

---

## Part 23 — Leg-filter roll-off: do entries soon after a block chase the same exhausted move? (Nov 8 2026). Script: `research_leg_rolloff.js` (to be written). PRE-REGISTERED (written before any replay was run).

### Why this is being asked
Healthcheck Nov 8: on Oct 28 the leg filter BLOCKED a LONG at 09:01 and 13:01 UTC (legATR 2.74×, 2.97×). At 14:01 the 6-candle window
no longer reached the ~$4,028 06:00 low, legATR fell to 1.58×, and the LONG fired → −1.00R (−£854). Same up-move, one hour later.
**Chosen after seeing one loss, so snooping-prone.** The leg filter's own threshold (2.0×) and lookback (6) were also set on this
same history, so everything here is in-sample for the filter.

### Sub-questions
- Q1. How often does an allowed entry follow a same-direction leg block within a short window? (If rare, the gap can't matter.)
- Q2. Do those "post-block" entries do worse than other allowed entries?
- Q3. Would a "block memory" rule (keep blocking that direction for a while after a block) improve the realistic portfolio?

### Hypotheses
- **H1 roll-off leak:** post-block entries are the same exhausted move with its start trimmed off; their E[R] is below other allowed
  entries and close to the blocked set's.
- **H2 genuine pullback:** the hour(s) after a block often bring a real retracement (Oct 28 entered $11 below the high), so
  post-block entries are no worse, or better: blocks happen in strong trends and the next pullback is a with-trend entry.
- **H3 too rare to matter:** fewer than ~15 post-block entries in the full period; the effect can't be measured or matter in £.

### Frozen design
- **Engine:** identical to Parts 18 and 20. Real `EmaTrendStrategy` with live env (ADX 20, RSI long ≤60 / short ≥45, pullback 0.3%,
  leg filter ENFORCED at 2.0× over 6 H1, `ALLOW_SHORT=true`), H1 signals aggregated from the M1 bid/ask cache, Oanda H4 HTF closed by
  signal time. Entry at the first M1 bar ≥ H1 close **+15 min (PRIMARY)**; +0 min reported. M1 bid/ask fills, stop-first on ties, gaps
  at the open, stop = clamp(1.5×ATR, $2, $20), TP = 2R, 120h cap, session 08–22 UK.
- **Data:** the same cache as Parts 17–20 (Oct 2024 → Oct 29 2026). Halves: year 1 = before Oct 1 2025, recent = from Oct 1 2025.
  No new months are added for this test.
- **Block event:** any H1 evaluation where the strategy returns a leg-filter block (`skipReason`/reason = leg filter), in or out of
  session (the live filter runs before the session check, so an out-of-session block is real information about the move).
- **Post-block entry:** an in-session signal that passes every live gate, in the SAME direction as a block whose H1 close is
  **≤ 6 h earlier (PRIMARY: 6 h = the lookback length, i.e. while the blocked leg is still partly inside the window)**.
  Reported only: 2 h and 12 h windows, and in-session-only blocks.
- **Block-memory rule (the one candidate fix):** after a block, refuse same-direction entries for 6 h. Nothing else is varied.
  A longer lookback (e.g. 12 H1) is reported for context only and cannot be selected.

### Metrics and pass bar
- **Diagnostic (Q1/Q2), all signals resolved independently:** n and E[R] of post-block entries vs other allowed entries vs the blocked
  set; difference (post-block − other) with a month-block bootstrap (4000 draws), 90% CI.
- **Decision (Q3), realistic portfolio** (one position, 2h cooldown, displacement modelled): block-memory vs live, per-month sumR
  difference, month-block bootstrap 90% CI.
- **Block memory PASSES only if ALL hold:**
  (a) ≥15 post-block entries in the full period (otherwise **INCONCLUSIVE → close as H3**);
  (b) post-block E[R] < other allowed E[R], 90% CI upper bound < 0;
  (c) portfolio sumR difference > 0 with 90% CI lower bound > 0;
  (d) portfolio difference ≥ 0 in BOTH halves (not bought in one regime);
  (e) holds at +0 min as well as +15 min (sign, not significance).
- Reported, not judged: trades removed per month, winners removed vs losers removed, win rate, TP rate, max DD in R.
- **Live cross-check (reported only):** for every bracket-era live trade, was there a same-direction block in the prior 6 h?
  Oct 28 is the only known case; the other 7 are checked from logs. n≤8, cannot pass or fail anything.

### What happens on each outcome
- PASS → write it up as a paper change, but **do not deploy before the n=20 bracket checkpoint (~Feb 2027)**: any entry change bumps
  `CONFIG_REGIME` and restarts the only live sample. Re-confirm with the extra months then, no new variants.
- FAIL or INCONCLUSIVE → close. Oct 28 stays a normal loss. Don't re-test with other windows or thresholds (that is the snooping
  this pre-registration exists to stop).

### Self-critique before running
- What would disprove H1: post-block E[R] ≥ other allowed E[R], or the portfolio difference ≤ 0.
- Simpler explanation to rule out: post-block entries may just be "strong-trend" entries, and strong trends are the bot's best regime
  (H2). The halves split and the blocked-set comparison are there to tell these apart.
- Power: with an expected ~20–40 post-block entries, only an effect of roughly 0.5R or more can clear (b). A smaller real leak would
  read as FAIL. That is acceptable: a smaller leak isn't worth resetting the live count for.

### Evidence (run Nov 8 2026; cache Oct 15 2024 → Oct 28 2026; 146 leg blocks, 95 in-session; 211 allowed signals)
| +15 min (PRIMARY) | n | E[R] |
|---|---|---|
| Blocked set (in-session would-be entries) | 95 | −0.266 |
| **Post-block entries (≤6h after a same-direction block)** | **33** | **−0.273** |
| Other allowed entries | 81 | +0.291 |
| Diff post-block − other | | **−0.563 [90% CI −1.068, −0.155]** |
- Reported windows: 2h n=14, diff −0.31 [−0.90, +0.36]; 12h n=42, −0.77 [−1.16, −0.40]; in-session blocks only n=19, −0.22 [−1.02, +0.61]. +0 min: primary diff −0.58 [−1.08, −0.09].
- **Portfolio (one position, 2h cooldown):** live n=70, sumR +7.55, E[R] +0.108, maxDD 6.4R; block-memory n=58, sumR **+7.55 (identical)**, E[R] +0.130, maxDD 6.0R.
  Block memory removes 15 live trades (4 winners, 11 losers, −3R) but lets in 3 replacements 7–8h after the block, and all 3 lose (−3R). Diff 0.0 [90% CI −8, +7]; year 1 +2R, recent −2R. +0 min: also exactly 0.0.
  The exact tie is genuine, not a bug: bracket R is quantised (−1 / +2 / gaps), and the removed and added trades were listed and checked.
- Live cross-check (reported only): 4 of the 8 bracket trades were post-block (Jul 27 −1.00, Aug 4 +2.03, Sep 17 −1.01, Oct 28 −1.00, sum −1.0R); the other 4 sum +0.6R. The replay reproduces Jul 27, Aug 4 and Sep 17 with the same outcomes (Oct 28 is past the cache end).

### Verdict: **FAIL** (a ✓ n=33, b ✓, c ✗, d ✗, e ✗ since the portfolio diff is exactly 0)
- **The leak is real [MEDIUM-HIGH]:** post-block entries perform like the blocked set (−0.27 vs −0.27), far below other entries, and the CI excludes 0 at both fill delays. H1 holds as a *diagnosis*. H3 is rejected (33 cases, about 1.4 a month).
- **Block memory doesn't fix it [MEDIUM]:** in the realistic portfolio the move that was blocked usually produces another losing entry once the 6h memory expires. It changes *which* losing trade you take, not *whether* you take one. Zero net R, and negative in the recent half.
- Self-critique: the 12h window looks even stronger diagnostically, but it is reported-only and testing it now as a fix would be the snooping this pre-registration rules out. A different fix (measuring the leg from its true start, or a longer lookback) would be a new hypothesis, with this data already seen.

### Next
- No change. The 2.0×/6-candle leg filter stays as is, and Oct 28 stays a normal loss.
- The diagnosis is worth keeping: about 30% of allowed in-session signals sit inside a just-blocked exhausted move and carry ≈ −0.27R. If this is ever revisited it must be a NEW pre-registration (e.g. a leg measured from the swing origin), judged on months after Oct 28 2026, not on this cache.

## Part 24 — Gold fell again in November: would shorts have won? (Nov 27 2026). Script: `research_shorts_decline.mjs` (frozen from Part 21, no edits). NOT pre-registered (diagnostic, asked in a healthcheck).

**Question.** Gold fell ~$4,050 → $3,427 low (Oct 28 – late Nov), now $3,679. The bot took no trade. Would shorts have won, and does that change the Part 21 conclusion?

**Hypotheses.** (H1) Shorts were blocked by the RSI 45 floor again and would have won this time. (H2) November is one more decline, and over the full sample the same loosened rule still has no edge (drift, as in Part 21). (H3) The floor is costing a real, repeatable short edge.

**Method.** Same script and settings as Part 21, run with the container's values (`ALLOW_SHORT=true EMA_TREND_ADX_MIN=20 EMA_TREND_MAX_SL=2000`; ⚠️ local config.js defaults are ADX 25 / $40 cap and give different numbers). Oanda H1/H4/M5 mid, 0.30 spread, 08–22 UK, fill on time and +15 min, sequenced (one position, 2h cooldown). Then extended to 24 months (Dec 1 2024 – Nov 27 2026), split at Dec 1 2025.
- Sanity check: the Sep 1–Nov 6 window reproduces Part 21 exactly (shorts no floor n=14/15, +0.06/−0.22; 4 live longs, 0 wins; RSI 35–45 slice 19 bars, −0.38).

**Evidence (sequenced; sumR and E[R] at fill +0 / +15 min):**
| Window | Live rules, shorts | Shorts, no RSI floor (leg on) | Shorts, no floor + no leg filter |
|---|---|---|---|
| Nov 6–27 2026 (new data) | **0** | n=7, +4.9R / +7.9R (E +0.70 / +1.13) | n=16/17, +10.8R / +9.8R |
| Jun 1–Nov 27 2026 | **0** | n=44/42, +0.3R / +2.4R (E +0.01 / +0.06) | n=92/87, +17.6R / +16.7R (E +0.19) |
| Dec 2024–Nov 2025 (half 1) | raw n=16 | n=48/45, −10.6R / −16.6R (E −0.22 / −0.37) | n=87/82, −28.8R / −15.2R |
| Dec 2025–Nov 2026 (half 2) | raw n=9 | n=76/74, +0.9R / −6.1R (E +0.01 / −0.08) | n=165/160, +21.5R / +20.6R |
| 24 months | raw n=25, E +0.42 / +0.18 | n=124/119, −9.8R / −22.7R (E −0.08 / −0.19) | n=252/242, −7.2R / +5.4R (E ≈ 0) |
- Whole book, 24 months, sequenced: live rules n=64/65, E[R] +0.29 / +0.09. Live + shorts with the floor removed: n=169/165, E[R] +0.01 / −0.11. Removing the floor adds ~100 trades and wipes out the edge.

**Findings.**
- H1 CONFIRMED [HIGH for the facts, n=7]: zero shorts qualified under live rules; with the floor removed, shorts made about +5R to +8R in three weeks. Yes, shorting won in November.
- H2 SUPPORTED [MEDIUM-HIGH]: the same loosened rule is ≈0 since Jun 1 (November's gain is cancelled by the Jul–Aug rally and the Sep–Oct chop), negative in half 1, ≈0 in half 2, negative over 24 months. It fails walk-forward.
- H3 REJECTED [MEDIUM-HIGH]: no repeatable short edge below RSI 45. The shorts the live band does allow (RSI ≥45) are the profitable ones (raw E +0.42 / +0.18, n=25), though none has qualified since Jun 2026.
- Chasing shorts with no leg filter: +21R in half 2, −29R/−15R in half 1. Sign follows the regime (2026 had three declines), i.e. drift, as in [[up-down-asymmetry-is-drift]].
- Caveats: M5 mid with a flat spread, not S5 bid/ask. November is n=7. This is a post-hoc look after a decline, the worst kind of selection.

**Next.** Nothing to deploy. Keep `EMA_TREND_RSI_SELL_MIN=45` and the leg filter. Open question unchanged from Part 21: a regime-conditional short rule (e.g. only when a slow trend measure is down) would need pre-registering and the 24-month walk-forward; a plain floor removal is now tested over 24 months and fails.

## Part 25 — Do floor-removed shorts work with a different take profit? (Nov 27 2026). Script: `research_shorts_tp_sweep.mjs`. PRE-REGISTERED (written before the sweep was run).

**Question.** Part 24 found shorts below the RSI 45 floor lose over 24 months at the fixed 2R target. Is that the target's fault? Would an "optimum" take profit make them pay?

**Hypotheses.** (H1) Declines are fast and short, so a nearer target (1–1.5R) turns the blocked shorts positive. (H2) Declines run, so a farther target (3–5R) or no target does. (H3) No target rescues them: the entries have no edge, and the best TP in one year is noise that does not carry to the next.

**Frozen method.** Same signals, data and costs as Part 24 (real `EmaTrendStrategy`, container settings, Oanda H1/H4/M5 mid Dec 1 2024 – Nov 27 2026, 0.30 spread, 08–22 UK, $20-capped ATR×1.5 stop, stop checked before target inside a bar, 120h time exit, sequenced one position + 2h cooldown).
- TP grid (R multiples): 0.5, 1, 1.5, 2, 3, 4, 5, and none (time exit only). Eight configs, no others.
- Primary set: shorts with the RSI floor removed, leg filter on (the Part 24 rule). Secondary, reported but not judged: the blocked slice only (RSI <45), live-band shorts (RSI ≥45), and no leg filter.
- TRAIN = Dec 1 2024 – Nov 30 2025. TEST = Dec 1 2025 – Nov 27 2026. Primary metric: sequenced E[R] at the +15 min fill.
- **Pass bar:** pick the TP with the best TRAIN E[R]. It passes only if (a) TRAIN E[R] > 0, (b) TEST E[R] > 0 at both fills, and (c) the month-block bootstrap 90% CI of TEST E[R] excludes zero. Also report the whole book (live longs at 2R + these shorts at the chosen TP) against live rules alone; adding the shorts must not lower E[R] in TEST.
- The best TP *in TEST* is reported for information only and cannot pass anything (it is chosen with hindsight, best of 8).

**Evidence (primary set: shorts, no RSI floor, leg on; sequenced E[R], fill +0 / +15 min):**
| TP | TRAIN (Dec 2024–Nov 2025) | TEST (Dec 2025–Nov 2026) |
|---|---|---|
| 0.5R | −0.05 / −0.06 (n≈59) | −0.12 / −0.08 (n=90) |
| 1R | −0.20 / −0.20 | −0.05 / −0.07 |
| 1.5R | −0.24 / −0.22 | −0.05 / −0.14 |
| 2R (live) | −0.22 / −0.37 | +0.01 / −0.08 |
| 3R | −0.32 / −0.24 | +0.24 / +0.13 (n=70) |
| 4R | −0.46 / −0.44 | +0.22 / +0.03 |
| 5R | −0.50 / −0.48 | −0.11 / −0.19 |
| none (120h exit) | −0.57 / −0.60 (n=38) | +0.03 / −0.04 |
- **Pass bar:** TRAIN-optimal TP is 0.5R with TRAIN E[R] −0.064, so (a) fails: every one of the 8 targets is negative in TRAIN. In TEST 0.5R is −0.12 / −0.08 (90% CI [−0.26, +0.01] / [−0.23, +0.05]), so (b) and (c) fail too. **FAIL.**
- Hindsight only: the TEST-best is 3R (+0.24 / +0.13), but its 90% CI is [−0.15, +0.61] / [−0.25, +0.51], it is the best of 8, and the same 3R is −0.32 / −0.24 in TRAIN. The neighbours do not agree (5R is negative in TEST).
- Whole book in TEST at +15 min: live rules alone E[R] +0.17 (n=33). Adding these shorts gives −0.05 at 0.5R, −0.05 at 2R, +0.11 at 3R (n=95). No target beats leaving them out. In TRAIN every target makes the book worse.
- Secondary sets tell the same story: the blocked slice (RSI <45) is negative at every TP in TRAIN; with no leg filter every TP is negative in TRAIN and mildly positive in TEST (regime, as in Part 24).
- Not judged, n too small: live-band shorts (RSI ≥45) are n=8 in TEST and n≈11 in TRAIN. In TEST they improve with every wider target (+0.49 at 2R to +1.68 at 5R at +15 min); in TRAIN they are flat to negative at every target. Eight trades in a year with three declines. [LOW]

**Findings.**
- H3 SUPPORTED [MEDIUM-HIGH]: no take profit rescues the floor-removed shorts. The problem is the entries, not the exit.
- H1 REJECTED [HIGH]: nearer targets lose in both years.
- H2 REJECTED as an edge [MEDIUM]: farther targets (3–4R) pay only in the year that contained three declines and lose more than 2R does in the other year. That is the regime again, not the target.
- Consistent with the earlier paired TP sweep on the whole book (nothing above 2R distinguishable, everything below worse) and with [[exit-config-not-the-lever]].
- Caveats: M5 mid, flat 0.30 spread; one TRAIN/TEST split; "optimum" tested as a fixed R multiple only (trailing exits were rejected separately).

**Next.** Nothing to deploy. Short-side floor removal is closed for both the entry (Part 24) and the exit (Part 25).

## Part 26 — Daily trend-following on gold over the full history (Nov 27 2026). Script: `research_daily_trend.mjs`. PRE-REGISTERED (written before any daily data was pulled).

**Question.** The H1 pullback bot takes $40 slices and has a small, unproven edge. Would a slow daily trend rule, which holds for weeks to months, have made money on gold across ~20 years, after costs and financing, and would it have added anything beyond simply owning gold?

**Sub-questions.** (1) Is any standard daily trend rule profitable net of costs in both halves? (2) Does it beat volatility-matched buy-and-hold, or is it just gold's upward drift ([[up-down-asymmetry-is-drift]])? (3) Does the short side earn anything by itself? (4) What do the drawdowns, flat spells and trade counts look like, so the user knows what living with it means?

**Hypotheses.** (H1) Daily trend-following has a real edge on gold: positive net Sharpe in both halves and better than vol-matched buy-and-hold. (H2) It is positive only because gold rose: long/flat ≈ buy-and-hold with fewer days in the market, shorts ≈ 0 or negative. (H3) No edge after spread and CFD financing.

**Frozen method.**
- Data: Oanda `XAU_USD` daily mid candles (default 17:00 New York alignment) from the earliest available date to Nov 27 2026.
- Rules (6): TSMOM-120 and TSMOM-250 (sign of the 120/250-day return); SMA 50/200 and SMA 20/100 crossover; price vs 200-day SMA; Donchian 100/50 (enter on a 100-day high/low, exit on the opposite 50-day extreme). Each run long/short and long/flat = **12 configs, no others**.
- Execution: signal on the daily close, traded at the next day's open.
- Sizing: volatility-targeted to 10% annualised. Weight = min(2.0, 0.10 ÷ (20-day realised vol × √252)), from data up to the signal day; resized on a signal change or when the target differs from the held weight by more than 20%.
- Costs: 0.025% of traded notional per side (≈ $0.9 per oz at today's price, deliberately above the live ~$0.30 spread to cover older, wider spreads). Financing on notional every day held: long pays (Fed funds + 2.5%)/yr, short pays (2.5% − Fed funds)/yr (a credit when rates exceed 2.5%). Fed funds is a hand-entered annual average table (2026 assumed 3.75%). ⚠️ This approximates Oanda's actual financing; gross-of-financing results are reported alongside so the sensitivity is visible.
- Benchmark: always-long gold with the same vol targeting, costs and financing. Also plain 1× buy-and-hold, unfinanced, for reference.
- TRAIN = start of data to Dec 31 2015. TEST = Jan 1 2016 to Nov 27 2026. Metric: annualised Sharpe of net daily returns (financing is already charged, so no further risk-free deduction).
- **Pass bar:** take the config with the best TRAIN net Sharpe. It passes only if (a) TRAIN net Sharpe > 0, (b) TEST net Sharpe > 0 with a month-block bootstrap 90% CI on the mean daily return that excludes zero, and (c) TEST net Sharpe is higher than the vol-targeted buy-and-hold benchmark's. All 12 TEST results are reported for information; the best-in-TEST cannot pass anything.
- Also reported, not judged: CAGR, max drawdown, longest time under water, trades per year, average hold, % of days in the market, short-leg and long-leg contribution, calendar-year returns, the last 24 months, and the rule's position today.
- What would disprove H1: TRAIN-best fails (b) or (c). What would disprove H2: the short leg is positive in both halves, or the rule beats the benchmark in both halves.

**Data.** 5,721 daily candles, Mar 19 2006 – Nov 25 2026 (gold $555 → $3,566). After the 260-day warm-up: TRAIN Feb 2007 – Dec 2015 (10.4y), TEST Jan 2016 – Nov 2026 (11.2y).

**Evidence (net of costs and financing; vol-targeted to 10%/yr):**
| Config | TRAIN Sharpe | TEST Sharpe | Full Sharpe | Full CAGR | Full maxDD | Longest under water |
|---|---|---|---|---|---|---|
| TSMOM-120 long/short (TRAIN-best) | 0.45 | 0.46 | 0.45 | 4.6% | 25.8% | 4.7y |
| TSMOM-120 long/flat | 0.44 | 0.65 | 0.55 | 4.8% | 26.0% | 9.6y |
| Price vs SMA200 long/flat | 0.41 | 0.58 | 0.50 | 4.3% | 29.7% | 9.6y |
| SMA 50/200 long/flat | 0.43 | 0.45 | 0.44 | 3.7% | 36.3% | 14.8y |
| Always long, same sizing (benchmark) | 0.16 | 0.55 | 0.36 | 3.5% | 49.7% | 14.9y |
| Gold 1×, unfinanced (reference) | 0.34 | 0.75 | 0.54 | 8.0% | 44.7% | 9.6y |
- All 12 configs are positive net in both halves (TRAIN 0.08–0.45, TEST 0.07–0.65). Long/flat beats long/short in 5 of 6 rules in TEST.
- **Pass bar, TSMOM-120 long/short:** (a) TRAIN 0.45 > 0 ✅. (b) TEST Sharpe 0.46, but the 90% CI on mean annual return is [−0.3%, +10.7%] ❌ (touches zero). (c) TEST Sharpe 0.46 vs benchmark 0.55 ❌; rule minus benchmark 90% CI [−6.7%, +4.9%]. **FAIL (narrowly on b, clearly on c).**
- Where it earned its keep: years gold fell. 2013: rule +22.7%, benchmark −26.4%. 2026 YTD: +6.3% vs −10.2%. Where it cost: choppy years (2012 −21.4%, 2017 −9.9%, 2021 −15.8%).
- Legs (approximate split): long leg +3.9%/yr TRAIN, +6.2%/yr TEST. Short leg +1.2%/yr TRAIN, −1.0%/yr TEST, so ≈0 over 20 years.
- Financing takes about a third of the Sharpe (full period 0.67 gross of financing → 0.45 net). A CFD is an expensive way to hold a slow position.
- Shape: 168 trades (7.8/yr), 42% winners, median hold 4 days, average 32. Most trades are small whipsaw losses; a handful of long holds make the money.
- Last 24 months (the user's "strength to a sell-off"): rule +48.6% with a 13.9% max drawdown; gold 1× +34.6% with a 34.7% drawdown. One long from Nov 16 2023 at $1,981 to Jun 8 2026 at $4,260 (658 trading days), then short from $4,327, still open at $3,566 on Nov 25.

**Findings.**
- H3 REJECTED [HIGH]: there is a positive return after costs and financing in both decades, across all 12 standard rules. This is not a tuned result.
- H1 NOT PROVEN [MEDIUM]: the pre-registered bar fails. The TEST decade alone cannot exclude zero, and the rule does not beat vol-matched long gold in a decade when gold mostly rose.
- H2 PARTLY SUPPORTED [MEDIUM]: most of the return is the long side of a rising market, and the short leg nets ≈0. What the rule adds is drawdown control (max drawdown 26% vs 50% for always-long over the full period), not extra return.
- For information, not pre-registered: full-period Sharpe 0.45 over 19.8 years is a t-statistic of about 2.0.
- Caveats: financing is an approximation from annual Fed funds averages (2026 assumed); one instrument; the TEST decade includes the largest gold rally on record; daily mid data with a flat cost.

**Summary.** Most supported: slow trend-following on gold has a modest, persistent positive return (about 4–5%/yr at 10% volatility, 26% worst drawdown, multi-year flat spells) that mostly repackages owning gold with protection in declines. Ruled out: "no edge after costs". Not ruled out: that it is no better than simply holding gold. Open: Oanda's real financing rates; whether a cheaper vehicle (gold ETF or futures) keeps the gross 0.67 Sharpe; a multi-market version, which is where the published evidence for trend-following is strongest.
**Next.** Not deployable as a pass. If pursued: (1) pull Oanda's actual XAU financing history and rerun; (2) pre-register a long/flat version judged on drawdown, since that is where the benefit showed; (3) consider it as a paper shadow alongside the H1 bot. No change to the live bot.

## Part 27 — Last 12 months only: what marked the winning longs and winning shorts, and does a rule built from them hold up inside the year? (Nov 27 2026). Script: `research_last12m_signals.mjs`. PRE-REGISTERED (written before the script was run).

**Brief (user's call).** Ignore older history: the user believes the market has changed and wants entry and exit signals taken from the last 12 months' winning longs and winning shorts. Scope is Dec 1 2025 – Nov 27 2026 only.

**Sub-questions.** (1) Which conditions at the entry bar separated winning longs from losing longs, and winning shorts from losing shorts? (2) Which exit suited those entries? (3) If a rule is built from the earlier months of the year, does it still work in the later months it has not seen?

**Hypotheses.** (H1) There are entry conditions that mark winners and they persist within the year. (H2) The conditions that look good are the year's big moves seen in hindsight (rally to $5,600, slide to $3,427) and do not persist from one part of the year to the next. (H3) The only thing that persists is "trade with the slow trend", i.e. Part 26 in another form.

**Frozen method.**
- Candidates: every completed H1 bar whose fill lands 08–22 UK on a weekday, tried both long and short. Fill at bar close and at +15 min, walked on M5 mid, 0.30 spread, stop = ATR(14)×1.5 clamped $2–$20, one position at a time, 2h cooldown, 120h time exit.
- Features at the signal bar, all normalised to the trade direction: EMA 3/8/21 alignment; EMA3–EMA21 spread in ATRs; distance to EMA21 and to EMA3 in ATRs; RSI(14); ADX(14) and its 3-bar change; 6-bar and 24-bar move in ATRs; H4 EMA8–EMA21 spread; daily 120-day momentum; distance from the 20-day average in daily ATRs; position in the 20-day range; signal-candle body and range in ATRs; ATR relative to its 500-bar median; UK hour.
- Descriptive pass (full 12 months, in-sample, labelled as such): E[R] of a 2R bracket by quintile of each feature, longs and shorts separately.
- Rule building, fully automatic: per direction, greedy selection of up to 3 conditions (feature ≥ or ≤ a TRAIN quintile boundary, or a yes/no state), maximising the t-statistic of sequenced R at the +15 min fill with a 2R bracket, minimum 25 sequenced TRAIN trades; a condition is added only if it raises the t-statistic by at least 0.3. Then per direction the exit is chosen on TRAIN from 8: take profit at 1, 1.5, 2, 3 or 4R; chandelier trail at 2 or 3 ATR with no target; exit on EMA3/EMA8 recross. A direction is traded only if its TRAIN t-statistic is above 1.0.
- Walk-forward inside the year, expanding window, last 5 days of each TRAIN purged: train Dec–May → test Jun–Jul; train Dec–Jul → test Aug–Sep; train Dec–Sep → test Oct–Nov 27. The three test blocks are pooled as the out-of-sample result (6 months).
- **Pass bar:** pooled out-of-sample sequenced E[R] > 0 at both fills with n ≥ 30; trade-level bootstrap 90% CI at +15 min excludes zero; positive in at least 2 of the 3 test blocks; and it beats both comparators over Jun 1 – Nov 27: the live rules (Part 24: n=12, E[R] +0.235) and a naive "trade every bar in the direction of 120-day momentum" book.
- The rule fitted on all 12 months is reported at the end as the forward-test candidate. Its own 12-month numbers are in-sample and prove nothing.
- Known weakness, stated up front: 6 months of out-of-sample trades is small, one year holds few independent moves, and the search tries a few hundred conditions. The walk-forward is the only protection against that.

**Data.** 3,575 in-session H1 bars, Dec 1 2025 – Nov 27 2026, each tried long and short (7,150 candidates).

**Descriptive, in-sample (2R bracket, +15 min fill, per-bar E[R]).**
- Base rates: buying every bar −0.08R (31% wins); shorting every bar +0.06R (36% wins). The year was net down from $4,222, with one huge rally inside it.
- Winning longs: price in the top fifth of its 20-day range (+0.19R vs −0.07 to −0.28 elsewhere), more than 1.2 daily ATRs above the 20-day average (+0.18R), ADX above 28 (≈ +0.03R vs −0.22 at the bottom). In words: buying strength near the highs worked, buying dips did not.
- Winning shorts: bearish EMA alignment (+0.13R vs −0.03 against), price well below EMA21 (+0.19R), RSI below about 39 (+0.21R), low ADX (+0.19R in the lowest fifth), and NOT in the top fifth of the 20-day range (−0.18R there). In words: selling weakness worked, shorting near the highs did not.
- Candle shape, pullback depth and the 6-bar move carried almost nothing (gaps 0.03–0.19R).

**Walk-forward inside the year (rule built automatically on the earlier months, judged on the unseen block):**
| Train to | Test block | Rules chosen (long / short) | TEST E[R] +0 / +15 | n |
|---|---|---|---|---|
| May 31 | Jun–Jul | late-day + bullish EMA spread + H4 up, TP 1.5R / upper range + stretched below EMA21, TP 2R | +0.15 / +0.05 | 43 / 41 |
| Jul 31 | Aug–Sep | H4 up + late-day + RSI ≥62, TP 1.5R / shallow pullback + before 19h, TP 1.5R | −0.23 / −0.05 | 80 / 83 |
| Sep 30 | Oct–Nov | top of 20-day range + late-day + small candle, TP 2R / not far below 20-day avg + shallow pullback, TP 1.5R | +0.20 / +0.07 | 71 / 70 |
| **Pooled** | **Jun 1 – Nov 27** | | **+0.009 / +0.012**, 90% CI [−0.14, +0.16] | 194 |
- **Pass bar:** E[R] > 0 at both fills ✅ (barely), n ≥ 30 ✅, CI excludes zero ❌, 2 of 3 blocks positive ✅, beats comparators ❌ (live rules +0.235 on n=12; naive "short every bar" +0.00 / +0.12; naive "with 120-day momentum" −0.03 / +0.07). **FAIL.**
- The rule changed in every block: no condition was chosen twice for shorts, and only "after 19:00 UK" repeated for longs. The built longs barely traded out of sample (7 trades in 6 months).
- The same procedure fitted on all 12 months looks excellent in-sample: n=306, E[R] +0.17 (on time) / +0.34 (+15 min), +52R / +102R, positive in 11 of 12 months. Built honestly on earlier months and applied to later ones it makes +0.01R. That gap is the size of the hindsight effect.

**Findings.**
- H2 SUPPORTED [MEDIUM-HIGH]: conditions that marked winners in one part of the year did not mark them in the next. The selected rules are unstable and the out-of-sample result is zero.
- H1 REJECTED on this evidence [MEDIUM]: 6 months and 194 trades is not much, but the estimate is centred on zero, not merely noisy around something positive.
- H3 PARTLY SUPPORTED [LOW-MEDIUM]: the only tendency that reads the same in the descriptive pass and in Part 26 is direction-with-strength (buy near highs, sell weakness). As a naive H1 rule it is still ≈0 (−0.03 / +0.07).
- Exit: on the final in-sample entries every exit from 1.5R upward is similar for shorts (+0.25 to +0.36); longs prefer a wide trail, on 32–45 trades. No exit stood out in the walk-forward (TRAIN picked 1.5R or 2R each time).
- Self-critique: one year contains perhaps four or five independent swings; the search tried ~130 conditions per round; on-time and +15 min results differ by a factor of two in places, which is itself a sign of noise.

**Forward-test candidate (FROZEN Nov 27 2026; scored only on fills from Nov 28 2026 onward).** Stop = H1 ATR(14)×1.5 clamped $2–$20, 08–22 UK, one position, 2h cooldown, 0.30 spread.
- LONG: price in the top 20% of its 20-day high–low range (`pos20 ≥ 0.80`), fill hour 19:00–21:59 UK, signal candle body ≤ 0.13 ATR. Take profit 2R.
- SHORT: EMA3 below EMA21 by at least 0.29 ATR, signal candle range ≥ 0.80 ATR, fill hour ≤ 19 UK. Take profit 1.5R.
- It trades about 25 times a month, so 50+ forward trades by late January 2027. Pre-set reading: forward sequenced E[R] > 0 at both fills with a 90% CI excluding zero would be worth a proper look; anything else closes it. Expected, given the walk-forward: about zero.

**Next.** Nothing to deploy to live trading. At the user's request the frozen candidate is built as a hypothetical shadow inside the bot (`src/shadow_candidate.js`, trades in `/app/data/shadow_candidate_trades.jsonl`, Telegram on every open/close, `/shadow` for the tally). It enters at the live mid at the first scan after the H1 close and exits on M5 mid with the same 0.30 flat spread, so it sits between the research's on-time and +15 min fills. Its 200-candle indicator window gives the same decision as the full-history research features on 884 of 884 in-session bars since Sep 1. Score it at 50 trades (about late January 2027).
