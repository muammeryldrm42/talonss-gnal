// lib/signals.ts
// MIT License — CryptoSignalX
// Technical Analysis Signal Engine

// ─── TYPES ────────────────────────────────────────────────────────────────────
export type SignalType     = "STRONG BUY" | "BUY" | "SELL" | "STRONG SELL";
export type SignalStrength = "STRONG" | "MODERATE";

export interface IndicatorValues {
  rsi:    number;
  ema20:  number | null;
  ema50:  number | null;
  ema200: number | null;
  macd:   { value: number; signal: number; histogram: number } | null;
  bb:     { upper: number; middle: number; lower: number } | null;
}

export interface TradingSignal {
  type:      SignalType;
  strength:  SignalStrength;
  score:     number;
  reasons:   string[];
  indicators: IndicatorValues;
  entry:     number;
  tp:        number;   // Take Profit
  sl:        number;   // Stop Loss
  riskRatio: number;   // Risk/Reward ratio
  timestamp: Date;
  confidence: number;  // 0–100%
}

// ─── CORE INDICATORS ──────────────────────────────────────────────────────────

/**
 * Exponential Moving Average
 */
export function calcEMA(prices: number[], period: number): number | null {
  if (prices.length < period) return null;
  const k = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < prices.length; i++) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

/**
 * Relative Strength Index (Wilder's smoothing)
 */
export function calcRSI(prices: number[], period = 14): number {
  if (prices.length < period + 1) return 50;
  const deltas = prices.slice(1).map((p, i) => p - prices[i]);
  let avgGain = 0, avgLoss = 0;

  // Initial averages
  for (let i = 0; i < period; i++) {
    if (deltas[i] > 0) avgGain += deltas[i];
    else avgLoss += Math.abs(deltas[i]);
  }
  avgGain /= period;
  avgLoss /= period;

  // Wilder's smoothing for remaining periods
  for (let i = period; i < deltas.length; i++) {
    const gain = deltas[i] > 0 ? deltas[i] : 0;
    const loss = deltas[i] < 0 ? Math.abs(deltas[i]) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

/**
 * MACD (12, 26, 9)
 */
export function calcMACD(
  prices: number[],
  fast = 12, slow = 26, signal = 9
): { value: number; signal: number; histogram: number } | null {
  if (prices.length < slow + signal) return null;
  const emaFast = calcEMA(prices, fast);
  const emaSlow = calcEMA(prices, slow);
  if (!emaFast || !emaSlow) return null;

  const macdValue = emaFast - emaSlow;

  // Build MACD series for signal line
  const macdSeries: number[] = [];
  for (let i = slow; i <= prices.length; i++) {
    const slice = prices.slice(0, i);
    const ef = calcEMA(slice, fast);
    const es = calcEMA(slice, slow);
    if (ef && es) macdSeries.push(ef - es);
  }

  const signalLine = calcEMA(macdSeries, signal) ?? 0;
  return {
    value:     macdValue,
    signal:    signalLine,
    histogram: macdValue - signalLine,
  };
}

/**
 * Bollinger Bands (SMA ± 2σ)
 */
export function calcBollingerBands(
  prices: number[], period = 20
): { upper: number; middle: number; lower: number } | null {
  if (prices.length < period) return null;
  const slice = prices.slice(-period);
  const mean  = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
  const std  = Math.sqrt(variance);
  return { upper: mean + 2 * std, middle: mean, lower: mean - 2 * std };
}

/**
 * Average True Range (volatility measure)
 */
export function calcATR(highs: number[], lows: number[], closes: number[], period = 14): number {
  if (highs.length < period + 1) return 0;
  const trueRanges: number[] = [];
  for (let i = 1; i < highs.length; i++) {
    trueRanges.push(Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    ));
  }
  return trueRanges.slice(-period).reduce((a, b) => a + b, 0) / period;
}

// ─── SIGNAL GENERATOR ─────────────────────────────────────────────────────────

/**
 * Main signal generation algorithm.
 * Combines RSI, EMA crossovers, MACD, and Bollinger Bands.
 * Returns null if no signal is strong enough.
 */
export function generateSignal(
  prices: number[],
  currentPrice: number
): TradingSignal | null {
  if (prices.length < 50) return null;

  // ── Compute all indicators ──
  const rsi   = calcRSI(prices, 14);
  const ema20  = calcEMA(prices, 20);
  const ema50  = calcEMA(prices, 50);
  const ema200 = calcEMA(prices, 200);
  const macd   = calcMACD(prices);
  const bb     = calcBollingerBands(prices, 20);

  const indicators: IndicatorValues = { rsi, ema20, ema50, ema200, macd, bb };

  let score   = 0;
  const reasons: string[] = [];

  // ── 1. RSI Rules ──────────────────────────────────────────────────────
  if (rsi < 20)      { score += 4;   reasons.push("Extreme RSI Oversold (<20)"); }
  else if (rsi < 30) { score += 2.5; reasons.push("RSI Oversold (<30)"); }
  else if (rsi < 40) { score += 1;   reasons.push("RSI Approaching Oversold"); }
  else if (rsi > 80) { score -= 4;   reasons.push("Extreme RSI Overbought (>80)"); }
  else if (rsi > 70) { score -= 2.5; reasons.push("RSI Overbought (>70)"); }
  else if (rsi > 60) { score -= 1;   reasons.push("RSI Approaching Overbought"); }

  // ── 2. EMA Crossovers ─────────────────────────────────────────────────
  if (ema20 && ema50) {
    const crossPct = ((ema20 - ema50) / ema50) * 100;
    if (crossPct > 1.0)       { score += 3; reasons.push("Strong EMA20/50 Bullish Cross"); }
    else if (crossPct > 0.3)  { score += 1.5; reasons.push("EMA20 > EMA50 (Bullish)"); }
    else if (crossPct < -1.0) { score -= 3; reasons.push("Strong EMA20/50 Bearish Cross"); }
    else if (crossPct < -0.3) { score -= 1.5; reasons.push("EMA20 < EMA50 (Bearish)"); }
  }

  if (ema50 && ema200) {
    if (ema50 > ema200)  { score += 1; reasons.push("Golden Cross (EMA50 > EMA200)"); }
    else                 { score -= 1; reasons.push("Death Cross (EMA50 < EMA200)"); }
  }

  // ── 3. Price vs EMA200 (trend filter) ────────────────────────────────
  if (ema200) {
    const pricePct = ((currentPrice - ema200) / ema200) * 100;
    if (pricePct > 5)        { score -= 1; }  // Overextended above MA
    else if (pricePct < -5)  { score += 1; }  // Deep pullback below MA
  }

  // ── 4. MACD ────────────────────────────────────────────────────────────
  if (macd) {
    if (macd.histogram > 0 && macd.value > 0)   { score += 2; reasons.push("MACD Bullish"); }
    else if (macd.histogram > 0)                 { score += 1; reasons.push("MACD Histogram Rising"); }
    else if (macd.histogram < 0 && macd.value < 0) { score -= 2; reasons.push("MACD Bearish"); }
    else if (macd.histogram < 0)                 { score -= 1; reasons.push("MACD Histogram Falling"); }
  }

  // ── 5. Bollinger Bands ────────────────────────────────────────────────
  if (bb) {
    const bbWidth = (bb.upper - bb.lower) / bb.middle;
    if (currentPrice < bb.lower)      { score += 2; reasons.push("Price Below BB Lower Band"); }
    else if (currentPrice < bb.middle) { score += 0.5; }
    else if (currentPrice > bb.upper) { score -= 2; reasons.push("Price Above BB Upper Band"); }
    // Low BB width = consolidation (upcoming breakout potential)
    if (bbWidth < 0.02)               { score += 0.5; reasons.push("BB Squeeze (Breakout Potential)"); }
  }

  // ── 6. Price Momentum ─────────────────────────────────────────────────
  const recent5  = prices.slice(-5);
  const recent20 = prices.slice(-20);
  const mom5  = (recent5[recent5.length - 1]  - recent5[0])  / recent5[0] * 100;
  const mom20 = (recent20[recent20.length - 1] - recent20[0]) / recent20[0] * 100;

  if (mom5 > 2)       { score += 1.5; reasons.push("Strong Short-term Momentum"); }
  else if (mom5 < -2) { score -= 1.5; reasons.push("Negative Short-term Momentum"); }
  if (mom20 > 5)      { score += 1;   reasons.push("Positive Medium-term Trend"); }
  else if (mom20 < -5) { score -= 1; reasons.push("Negative Medium-term Trend"); }

  // ── Classify Signal ────────────────────────────────────────────────────
  let type: SignalType;
  let strength: SignalStrength;

  if      (score >= 6)  { type = "STRONG BUY";  strength = "STRONG"; }
  else if (score >= 3)  { type = "BUY";          strength = "MODERATE"; }
  else if (score <= -6) { type = "STRONG SELL";  strength = "STRONG"; }
  else if (score <= -3) { type = "SELL";         strength = "MODERATE"; }
  else return null;  // Signal not strong enough

  // ── Risk Management (ATR-based TP/SL) ─────────────────────────────────
  const isBuy   = type.includes("BUY");
  const tpMult  = strength === "STRONG" ? 3.0 : 2.0;   // Risk:Reward ratio
  const slMult  = 1.0;
  const atrPct  = Math.max(0.01, Math.abs(mom5) / 100 * 1.5);  // Simplified ATR

  const slDist  = currentPrice * atrPct * slMult;
  const tpDist  = slDist * tpMult;

  const tp = isBuy ? currentPrice + tpDist : currentPrice - tpDist;
  const sl = isBuy ? currentPrice - slDist : currentPrice + slDist;

  // ── Confidence Score (0–100) ─────────────────────────────────────────
  const maxScore  = 15;
  const absScore  = Math.abs(score);
  const confidence = Math.min(100, Math.round((absScore / maxScore) * 100));

  return {
    type,
    strength,
    score,
    reasons: reasons.slice(0, 5),  // Top 5 reasons
    indicators,
    entry: currentPrice,
    tp,
    sl,
    riskRatio: tpMult,
    timestamp: new Date(),
    confidence,
  };
}

// ─── MULTI-COIN SCANNER ───────────────────────────────────────────────────────
export interface ScanResult {
  symbol: string;
  signal: TradingSignal | null;
}

export function scanAllCoins(
  coinsData: Record<string, { history: number[]; current: number }>
): ScanResult[] {
  return Object.entries(coinsData).map(([symbol, { history, current }]) => ({
    symbol,
    signal: generateSignal(history, current),
  }));
}
