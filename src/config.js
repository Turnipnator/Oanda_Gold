/**
 * Configuration Management for Gold Trading Bot
 * Loads and validates all configuration from environment variables
 */
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class Config {
  // Oanda API Configuration
  static OANDA_API_KEY = process.env.OANDA_API_KEY || '';
  static OANDA_ACCOUNT_ID = process.env.OANDA_ACCOUNT_ID || '';

  // Trading Mode
  static TRADING_MODE = process.env.TRADING_MODE || 'practice'; // practice or live

  // Get Oanda API hostname based on mode
  static getOandaHostname() {
    return this.TRADING_MODE === 'live'
      ? 'https://api-fxtrade.oanda.com'
      : 'https://api-fxpractice.oanda.com';
  }

  static getOandaStreamHostname() {
    return this.TRADING_MODE === 'live'
      ? 'https://stream-fxtrade.oanda.com'
      : 'https://stream-fxpractice.oanda.com';
  }

  // Risk Management
  static MAX_RISK_PER_TRADE = parseFloat(process.env.MAX_RISK_PER_TRADE || '0.015');
  static MAX_PORTFOLIO_RISK = parseFloat(process.env.MAX_PORTFOLIO_RISK || '0.05');
  static INITIAL_BALANCE = parseFloat(process.env.INITIAL_BALANCE || '10000');

  // Daily Targets
  static TARGET_DAILY_PROFIT = parseFloat(process.env.TARGET_DAILY_PROFIT || '100');
  static MAX_DAILY_LOSS = parseFloat(process.env.MAX_DAILY_LOSS || '150');
  // Drawdown kill switch: block new entries once the realised balance is this
  // fraction below its peak. 0.08 = ~8 full losses at 1% risk. 0 disables.
  static MAX_DRAWDOWN_PCT = parseFloat(process.env.MAX_DRAWDOWN_PCT || '0.08');

  // Stale-data guard, checked just before any order is sent. A price older than
  // this many seconds, or a last COMPLETED candle that ended longer ago than
  // this many minutes (assumes H1: normal is 0-60), refuses the entry.
  static STALE_PRICE_MAX_SECONDS = parseFloat(process.env.STALE_PRICE_MAX_SECONDS || '120');
  static STALE_CANDLE_MAX_MINUTES = parseFloat(process.env.STALE_CANDLE_MAX_MINUTES || '75');

  // Trading Instrument
  static TRADING_SYMBOL = process.env.TRADING_SYMBOL || 'XAU_USD';

  // Config regime tag — stamped onto every tracker trade so later analysis can
  // segment by exit/sizing regime instead of pooling incomparable trades.
  // Bump this string in .env whenever a behaviour-changing config deploy happens
  // (e.g. 'bracket-jul10'). Log-only: never read by trading logic.
  static CONFIG_REGIME = process.env.CONFIG_REGIME || 'unversioned';
  // Hypothetical forward-test shadow of the Part 27 candidate rule (logs + Telegram, no orders).
  static SHADOW_CANDIDATE_ENABLED = process.env.SHADOW_CANDIDATE_ENABLED !== 'false';

  // Triple Confirmation Strategy Parameters
  static EMA_FAST = parseInt(process.env.EMA_FAST || '20');
  static EMA_SLOW = parseInt(process.env.EMA_SLOW || '50');
  // Primary timeframe: H1 gives 24 signals/day vs 6 for H4 (changed Jan 28 2026)
  static TIMEFRAME = process.env.TIMEFRAME || 'H1'; // 1-hour candles (was H4)

  // RSI Configuration
  static RSI_PERIOD = parseInt(process.env.RSI_PERIOD || '14');
  static RSI_BULLISH_MIN = parseFloat(process.env.RSI_BULLISH_MIN || '40');
  static RSI_BULLISH_MAX = parseFloat(process.env.RSI_BULLISH_MAX || '70');
  static RSI_BEARISH_MIN = parseFloat(process.env.RSI_BEARISH_MIN || '30');
  static RSI_BEARISH_MAX = parseFloat(process.env.RSI_BEARISH_MAX || '60');

  // Strategy Filters (to avoid choppy/ranging markets)
  static MIN_EMA_SEPARATION_PIPS = parseFloat(process.env.MIN_EMA_SEPARATION_PIPS || '1000'); // $10.00 minimum EMA separation
  static MIN_CONFIDENCE = parseFloat(process.env.MIN_CONFIDENCE || '70'); // Skip setups below 70% confidence

  // Strategy Selection
  static STRATEGY_TYPE = process.env.STRATEGY_TYPE || 'breakout_adx'; // 'breakout_adx', 'ema_trend', or 'triple_confirmation'

  // Direction Filter
  // SHORT trades have 11% win rate post-Feb-6 (1W/8L) vs LONG 36% (5W/9L)
  // Gold in long-term uptrend - shorting against it burns money
  static ALLOW_SHORT = process.env.ALLOW_SHORT === 'true'; // Explicitly enable with 'true' (default off)

  // EMA Trend Strategy Settings (ported from IG Gold backtest: PF=1.73, 47% WR)
  // Uses fast EMAs + pullback entries + ATR-based stops instead of breakout detection
  static EMA_TREND_FAST = parseInt(process.env.EMA_TREND_FAST || '3');
  static EMA_TREND_MEDIUM = parseInt(process.env.EMA_TREND_MEDIUM || '8');
  static EMA_TREND_SLOW = parseInt(process.env.EMA_TREND_SLOW || '21');
  static EMA_TREND_ATR_PERIOD = parseInt(process.env.EMA_TREND_ATR_PERIOD || '14');
  static EMA_TREND_ATR_SL_MULT = parseFloat(process.env.EMA_TREND_ATR_SL_MULT || '1.5');  // ATR multiplier for SL (lower than IG's 2.5 because H1 ATR >> 5m ATR)
  static EMA_TREND_TP_RR = parseFloat(process.env.EMA_TREND_TP_RR || '2.0');  // 2:1 R:R
  static EMA_TREND_ADX_MIN = parseFloat(process.env.EMA_TREND_ADX_MIN || '25');
  static EMA_TREND_RSI_OB = parseFloat(process.env.EMA_TREND_RSI_OB || '85');  // Overbought (wide — Gold trends push RSI high)
  static EMA_TREND_RSI_OS = parseFloat(process.env.EMA_TREND_RSI_OS || '15');  // Oversold
  static EMA_TREND_RSI_BUY_MAX = parseFloat(process.env.EMA_TREND_RSI_BUY_MAX || '60');
  static EMA_TREND_RSI_SELL_MIN = parseFloat(process.env.EMA_TREND_RSI_SELL_MIN || '35');  // Lowered 40→35 Jun 8 2026: backtest_rsi_band.js showed 40 starved shorts (13 in 3mo); 35 ~doubles them (25) with lower median adverse excursion. Rollback to 40 if reversals hurt.
  static EMA_TREND_PULLBACK_PCT = parseFloat(process.env.EMA_TREND_PULLBACK_PCT || '0.3');  // Max % distance from fast EMA
  static EMA_TREND_BE_TRIGGER_PCT = parseFloat(process.env.EMA_TREND_BE_TRIGGER_PCT || '0.3');  // Move SL to breakeven at 30% of TP (lowered from 0.7 Apr 24 - runners weren't reaching 70%)
  static EMA_TREND_TRAIL_ATR_MULT = parseFloat(process.env.EMA_TREND_TRAIL_ATR_MULT || '1.5');  // Post-breakeven trailing = ATR × 1.5
  static EMA_TREND_HTF = process.env.EMA_TREND_HTF || 'H4';  // Higher timeframe for trend alignment
  static EMA_TREND_MIN_SL = parseFloat(process.env.EMA_TREND_MIN_SL || '200');  // Min SL in pips ($2.00)
  static EMA_TREND_MAX_SL = parseFloat(process.env.EMA_TREND_MAX_SL || '4000');  // Max SL in pips ($40.00). Raised 800→4000 Jun 25 2026: at gold ATR ~$25 the $8 cap sat inside one bar's noise and whipsawed correct trades; let stop be the designed 1.5×ATR ("C" variant). Rollback: 800.
  // Leg-size filter — blocks entries that chase an exhausted move (price already ran
  // > THRESHOLD × ATR in the trade direction over the last LOOKBACK H1 candles).
  // Enforced Jun 1 2026: backtest over 22 EMA Trend trades showed enforcing at 2.0×
  // dodged all four −$800 losers (+$1,917 net) at the cost of 6 small forgone winners.
  // Set EMA_TREND_LEG_FILTER_ENFORCE=false to revert to observational (log-only).
  static EMA_TREND_LEG_FILTER_LOOKBACK = parseInt(process.env.EMA_TREND_LEG_FILTER_LOOKBACK || '6');  // H1 candles to measure leg
  static EMA_TREND_LEG_FILTER_THRESHOLD = parseFloat(process.env.EMA_TREND_LEG_FILTER_THRESHOLD || '2.0');  // legATR > this in trade direction → block
  static EMA_TREND_LEG_FILTER_ENFORCE = process.env.EMA_TREND_LEG_FILTER_ENFORCE !== 'false';  // true = reject chasing entries; false = log only

  // Multi-Timeframe (MTF) Settings
  // With H1 primary: uses M15 for entry timing (better entries, higher win rate)
  // With H4 primary: uses H1 for entry timing
  static ENABLE_MTF = process.env.ENABLE_MTF !== 'false'; // true by default
  static MTF_ENTRY_TIMEFRAME = process.env.MTF_ENTRY_TIMEFRAME || 'M15'; // Entry timing timeframe (was H1 for H4 primary)
  static MTF_PULLBACK_PIPS = parseFloat(process.env.MTF_PULLBACK_PIPS || '50'); // Wait for $0.50 pullback (smaller for faster timeframe)
  static MTF_MAX_WAIT_CANDLES = parseInt(process.env.MTF_MAX_WAIT_CANDLES || '8'); // Max M15 candles to wait (2 hours)
  static MTF_EMA_PERIOD = parseInt(process.env.MTF_EMA_PERIOD || '20'); // EMA period on entry timeframe

  // Bot Identification
  static BOT_NAME = process.env.BOT_NAME || 'Gold Bot'; // Used for logging and notifications

  // Entry & Exit Rules
  // For gold: 1 pip = $0.01, so 350 pips = $3.50 stop loss
  // Increased from 200 to 350 on Jan 21 2026 - 200 was too tight for live spreads
  static STOP_LOSS_PIPS = parseFloat(process.env.STOP_LOSS_PIPS || '350');

  // Take Profit Mode:
  // TRAILING_ONLY=true: No fixed TP, let winners run with trailing stop (aggressive, for trends)
  // TRAILING_ONLY=false: Use fixed TP (safer, more predictable)
  static TRAILING_ONLY = process.env.TRAILING_ONLY === 'true'; // true = no TP, trail only
  static TAKE_PROFIT_RR = parseFloat(process.env.TAKE_PROFIT_RR || '1.0'); // 1:1 R:R - lock in $3.00 profit vs $3.00 SL (was 2.5 but breakouts reverse before reaching 2.5R)
  static ENABLE_STAGED_TP = process.env.ENABLE_STAGED_TP === 'true'; // false = single TP (if not trailing only)
  static TAKE_PROFIT_1_RR = parseFloat(process.env.TAKE_PROFIT_1_RR || '1.5'); // Only used if ENABLE_STAGED_TP=true
  static TAKE_PROFIT_2_RR = parseFloat(process.env.TAKE_PROFIT_2_RR || '2.5'); // Only used if ENABLE_STAGED_TP=true
  static MOVE_STOP_TO_BE = process.env.MOVE_STOP_TO_BE !== 'false';

  // Trailing Stop
  static ENABLE_TRAILING_STOP = process.env.ENABLE_TRAILING_STOP !== 'false';
  static TRAILING_STOP_DISTANCE_PIPS = parseFloat(process.env.TRAILING_STOP_DISTANCE_PIPS || '150'); // $1.50 pre-BE trail. Was $0.75 — backtest (Jun 1 2026) showed $0.75 choked winners (PF 1.19); $1.50 lifts PF to 1.57, same 18W/4L, no big-runner dependence. Shared with breakout strategy (not live).
  static TRAILING_ACTIVATION_PIPS = parseFloat(process.env.TRAILING_ACTIVATION_PIPS || '200'); // $2.00 profit before trailing activates

  // Breakout-specific settings (wider to survive post-breakout volatility)
  // Breakouts at major levels (like $5000) have big whipsaws - need room to breathe
  static BREAKOUT_STOP_LOSS_PIPS = parseFloat(process.env.BREAKOUT_STOP_LOSS_PIPS || '300'); // $3.00 SL for breakouts (reduced from $4.00 - same dollar risk but 35% more units = bigger wins)
  static BREAKOUT_TRAILING_ACTIVATION_PIPS = parseFloat(process.env.BREAKOUT_TRAILING_ACTIVATION_PIPS || '350'); // $3.50 profit before trailing

  // Breakout Strategy Settings
  static BREAKOUT_LOOKBACK = parseInt(process.env.BREAKOUT_LOOKBACK || '10'); // Donchian channel period (10 = fewer, higher quality signals)

  // Trend Continuation Mode - re-enter on pullbacks during strong trends
  // DISABLED: Trade 772 (Feb 24) entered LONG on "pullback to EMA20" during a $137 crash.
  // EMAs lagged behind the reversal, so trend continuation saw a buy-the-dip in what was actually a dead cat bounce.
  // 7 SHORT breakout signals earlier that day proved the trend had reversed. Lost -£349 in 2 minutes.
  static ENABLE_TREND_CONTINUATION = process.env.ENABLE_TREND_CONTINUATION === 'true'; // false by default (was true)
  static TREND_CONTINUATION_ADX_MIN = parseFloat(process.env.TREND_CONTINUATION_ADX_MIN || '25'); // Strong trend threshold
  static TREND_CONTINUATION_PULLBACK_EMA = parseInt(process.env.TREND_CONTINUATION_PULLBACK_EMA || '20'); // Pullback to EMA20

  // Order Retry Settings - retry failed orders with adjusted parameters
  static ENABLE_ORDER_RETRY = process.env.ENABLE_ORDER_RETRY !== 'false'; // true by default
  static ORDER_RETRY_WIDEN_SL_PIPS = parseFloat(process.env.ORDER_RETRY_WIDEN_SL_PIPS || '100'); // Widen SL by $1 on retry

  // Breakout Freshness Filters - prevent entering exhausted moves
  // These filters ensure we enter near the breakout, not after the move is over
  static BREAKOUT_RSI_MAX_LONG = parseFloat(process.env.BREAKOUT_RSI_MAX_LONG || '75'); // Block LONG when RSI > 75 (overbought)
  static BREAKOUT_RSI_MIN_SHORT = parseFloat(process.env.BREAKOUT_RSI_MIN_SHORT || '25'); // Block SHORT when RSI < 25 (oversold)
  static BREAKOUT_MAX_DISTANCE_FROM_LEVEL = parseFloat(process.env.BREAKOUT_MAX_DISTANCE_FROM_LEVEL || '2000'); // Max $20 from breakout level
  static BREAKOUT_MIN_CANDLE_POSITION = parseFloat(process.env.BREAKOUT_MIN_CANDLE_POSITION || '0.4'); // Price must be in upper 60% for longs

  // Real-time breakout detection - checks price between candle closes
  // Detects breakouts as they happen, not just at candle close
  static REALTIME_CHECK_INTERVAL_SECONDS = parseInt(process.env.REALTIME_CHECK_INTERVAL_SECONDS || '30'); // Check every 30 seconds
  static BREAKOUT_CONFIRMATION_SECONDS = parseInt(process.env.BREAKOUT_CONFIRMATION_SECONDS || '120'); // Wait 120s to filter wicks (doubled from 60s - too many reversals after 60s confirmation)

  // Trade cooldown - prevents rapid-fire re-entries after stop-loss
  // After any trade closes (win or lose), wait this long before entering again
  // Prevents repeated losses on the same failed breakout level
  static TRADE_COOLDOWN_HOURS = parseFloat(process.env.TRADE_COOLDOWN_HOURS || '2'); // 2 hours - 1h caused losses right at cooldown expiry (Feb 6, 9, 10)

  // Max slippage protection - worst acceptable fill distance from the LIVE market price
  // at the moment the order is sent. Purely a bad-fill guard: it says nothing about how
  // far price has travelled since the signal (that is MAX_ENTRY_DRIFT_PIPS below).
  // 200 pips = $2.00 - generous for spread + minor slippage, rejects catastrophic fills
  static MAX_SLIPPAGE_PIPS = parseFloat(process.env.MAX_SLIPPAGE_PIPS || '200');

  // Max entry drift (chase filter) - how far the market may have run AGAINST the signal
  // price before we refuse the entry. levels.entryPrice comes from the last completed H1
  // close and can be up to 60 minutes stale, so this is a genuine "don't chase" check.
  // Adverse direction only - a price that has moved in our favour is never rejected.
  // 200 pips = $2.00, matching the effective threshold of the old combined bound.
  static MAX_ENTRY_DRIFT_PIPS = parseFloat(process.env.MAX_ENTRY_DRIFT_PIPS || '200');

  // Position Sizing (Oanda uses units: 1 unit = $1 worth of gold)
  static MIN_POSITION_SIZE = parseInt(process.env.MIN_POSITION_SIZE || '100');
  static MAX_POSITION_SIZE = parseInt(process.env.MAX_POSITION_SIZE || '50000');

  // Logging
  static LOG_LEVEL = process.env.LOG_LEVEL || 'info';
  static LOG_TO_FILE = process.env.LOG_TO_FILE !== 'false';
  static LOG_FILE_PATH = process.env.LOG_FILE_PATH || join(__dirname, '../logs/gold_bot.log');

  // Telegram Configuration
  static ENABLE_TELEGRAM = process.env.ENABLE_TELEGRAM === 'true';
  static TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
  static TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

  // Parse Telegram user IDs (supports multiple users)
  static getTelegramUsers() {
    if (!this.TELEGRAM_CHAT_ID) return [];
    try {
      return this.TELEGRAM_CHAT_ID.split(',')
        .map(id => id.trim())
        .filter(id => id)
        .map(id => parseInt(id));
    } catch (error) {
      console.error('Error parsing Telegram chat IDs:', error);
      return [];
    }
  }

  // Trading Schedule (UK time)
  // Default 08:00-22:00 avoids Asian session when liquidity is low and wicks are wild
  // Both trades at 01:18 and 05:44 on Feb 2 2026 stopped out in seconds during Asian hours
  static TRADING_START_HOUR = parseInt(process.env.TRADING_START_HOUR || '0');
  static TRADING_END_HOUR = parseInt(process.env.TRADING_END_HOUR || '24');
  static AVOID_MAJOR_NEWS = process.env.AVOID_MAJOR_NEWS === 'true';

  // Analysis Settings
  static SCAN_INTERVAL_MINUTES = parseInt(process.env.SCAN_INTERVAL_MINUTES || '15');

  // Database
  static DATABASE_PATH = process.env.DATABASE_PATH || join(__dirname, '../data/trades.db');

  // API Rate Limiting
  static OANDA_MAX_REQUESTS_PER_SECOND = parseInt(process.env.OANDA_MAX_REQUESTS_PER_SECOND || '100');
  static RETRY_ATTEMPTS = parseInt(process.env.RETRY_ATTEMPTS || '3');
  static RETRY_DELAY_MS = parseInt(process.env.RETRY_DELAY_MS || '1000');

  // Paper Trading Simulation
  static SIMULATE_SLIPPAGE = process.env.SIMULATE_SLIPPAGE === 'true';
  static SLIPPAGE_PIPS = parseFloat(process.env.SLIPPAGE_PIPS || '0.5');
  static SIMULATE_SPREAD = process.env.SIMULATE_SPREAD === 'true';

  /**
   * Validate configuration
   * @returns {Object} { valid: boolean, errors: string[] }
   */
  static validate() {
    const errors = [];

    // Check API credentials
    if (!this.OANDA_API_KEY) {
      errors.push('OANDA_API_KEY is required');
    }

    if (!this.OANDA_ACCOUNT_ID) {
      errors.push('OANDA_ACCOUNT_ID is required');
    }

    // Validate risk parameters
    if (this.MAX_RISK_PER_TRADE > 0.05) {
      errors.push('MAX_RISK_PER_TRADE should not exceed 5% (0.05)');
    }

    if (this.MAX_PORTFOLIO_RISK > 0.25) {
      errors.push('MAX_PORTFOLIO_RISK should not exceed 25% (0.25)');
    }

    // Validate EMA periods
    if (this.EMA_FAST >= this.EMA_SLOW) {
      errors.push('EMA_FAST must be less than EMA_SLOW');
    }

    // Validate RSI ranges
    if (this.RSI_BULLISH_MIN >= this.RSI_BULLISH_MAX) {
      errors.push('RSI_BULLISH_MIN must be less than RSI_BULLISH_MAX');
    }

    if (this.RSI_BEARISH_MIN >= this.RSI_BEARISH_MAX) {
      errors.push('RSI_BEARISH_MIN must be less than RSI_BEARISH_MAX');
    }

    // Validate Telegram configuration if enabled
    if (this.ENABLE_TELEGRAM) {
      if (!this.TELEGRAM_BOT_TOKEN) {
        errors.push('TELEGRAM_BOT_TOKEN is required when ENABLE_TELEGRAM=true');
      }
      if (!this.TELEGRAM_CHAT_ID) {
        errors.push('TELEGRAM_CHAT_ID is required when ENABLE_TELEGRAM=true');
      }
    }

    // Validate position sizing
    if (this.MIN_POSITION_SIZE < 1) {
      errors.push('MIN_POSITION_SIZE must be at least 1 unit');
    }

    if (this.MAX_POSITION_SIZE < this.MIN_POSITION_SIZE) {
      errors.push('MAX_POSITION_SIZE must be greater than MIN_POSITION_SIZE');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Display current configuration (safe - no secrets)
   */
  static displayConfig() {
    const mode = this.TRADING_MODE.toUpperCase();
    const modeEmoji = mode === 'LIVE' ? '🔴' : '📄';

    console.log('\n' + '='.repeat(60));
    console.log(`${this.BOT_NAME.toUpperCase()} CONFIGURATION`);
    console.log('='.repeat(60));
    console.log(`🤖 Bot Name: ${this.BOT_NAME}`);
    console.log(`📊 Strategy: ${this.STRATEGY_TYPE}`);
    console.log(`${modeEmoji} Trading Mode: ${mode}`);
    console.log(`💰 Initial Balance: $${this.INITIAL_BALANCE.toLocaleString()}`);
    console.log(`🎯 Target Daily Profit: $${this.TARGET_DAILY_PROFIT.toLocaleString()}`);
    console.log(`🛑 Max Daily Loss: $${this.MAX_DAILY_LOSS.toLocaleString()}`);
    console.log(`\n📊 Trading Instrument: ${this.TRADING_SYMBOL}`);
    console.log(`⏰ Timeframe: ${this.TIMEFRAME}`);
    console.log(`🔄 Scan Interval: ${this.SCAN_INTERVAL_MINUTES} minutes`);
    console.log(`\n📈 Strategy: Triple Confirmation Trend Follower`);
    console.log(`  - EMA Fast/Slow: ${this.EMA_FAST}/${this.EMA_SLOW}`);
    console.log(`  - RSI Period: ${this.RSI_PERIOD}`);
    console.log(`  - Bullish RSI Range: ${this.RSI_BULLISH_MIN}-${this.RSI_BULLISH_MAX}`);
    console.log(`  - Bearish RSI Range: ${this.RSI_BEARISH_MIN}-${this.RSI_BEARISH_MAX}`);
    console.log(`\n🔍 Entry Filters (Anti-Chop):`);
    console.log(`  - Min EMA Separation: ${this.MIN_EMA_SEPARATION_PIPS} pips ($${this.pipsToPrice(this.MIN_EMA_SEPARATION_PIPS).toFixed(2)})`);
    console.log(`  - Min Confidence: ${this.MIN_CONFIDENCE}%`);
    console.log(`\n⚖️ Risk Management:`);
    console.log(`  - Max Risk Per Trade: ${(this.MAX_RISK_PER_TRADE * 100).toFixed(1)}%`);
    console.log(`  - Max Portfolio Risk: ${(this.MAX_PORTFOLIO_RISK * 100).toFixed(1)}%`);
    console.log(`  - Stop Loss: ${this.STOP_LOSS_PIPS} pips`);
    console.log(`  - Take Profit Targets: ${this.TAKE_PROFIT_1_RR}R / ${this.TAKE_PROFIT_2_RR}R`);
    console.log(`  - Trailing Stop: ${this.ENABLE_TRAILING_STOP ? '✅ Enabled' : '❌ Disabled'} (${this.TRAILING_STOP_DISTANCE_PIPS} pips)`);
    console.log(`\n📱 Telegram: ${this.ENABLE_TELEGRAM ? '✅ Enabled' : '❌ Disabled'}`);
    console.log(`📝 Logging: ${this.LOG_LEVEL.toUpperCase()}`);
    console.log(`🌐 Oanda API: ${this.getOandaHostname()}`);
    console.log('='.repeat(60) + '\n');
  }

  /**
   * Convert pips to price for XAU_USD
   * Gold is typically quoted to 2 decimal places
   * 1 pip = 0.01 for XAU_USD
   */
  static pipsToPrice(pips) {
    return pips * 0.01;
  }

  /**
   * Convert price to pips for XAU_USD
   */
  static priceToPips(price) {
    return price / 0.01;
  }
}

export default Config;
