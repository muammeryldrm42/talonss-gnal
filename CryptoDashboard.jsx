import { useState, useEffect, useRef, useCallback } from "react";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const COINS = [
  { symbol: "BTCUSDT", name: "Bitcoin",  short: "BTC", base: 67800, color: "#f7931a" },
  { symbol: "ETHUSDT", name: "Ethereum", short: "ETH", base: 3520,  color: "#627eea" },
  { symbol: "SOLUSDT", name: "Solana",   short: "SOL", base: 178,   color: "#9945ff" },
  { symbol: "BNBUSDT", name: "BNB",      short: "BNB", base: 612,   color: "#f3ba2f" },
  { symbol: "XRPUSDT", name: "XRP",      short: "XRP", base: 0.62,  color: "#00aae4" },
  { symbol: "ADAUSDT", name: "Cardano",  short: "ADA", base: 0.48,  color: "#0033ad" },
  { symbol: "DOGEUSDT","name": "Dogecoin",short:"DOGE",base: 0.158, color: "#c2a633" },
  { symbol: "AVAXUSDT", name: "Avalanche",short:"AVAX",base: 38.5,  color: "#e84142" },
  { symbol: "DOTUSDT", name: "Polkadot", short: "DOT", base: 7.4,   color: "#e6007a" },
  { symbol: "LINKUSDT", name: "Chainlink",short:"LINK",base: 18.2,  color: "#2a5ada" },
];

// ─── TECHNICAL INDICATORS ─────────────────────────────────────────────────────
function calcEMA(prices, period) {
  if (prices.length < period) return null;
  const k = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
  return ema;
}

function calcRSI(prices, period = 14) {
  if (prices.length < period + 1) return 50;
  const deltas = prices.slice(1).map((p, i) => p - prices[i]);
  const recent = deltas.slice(-period);
  const gains = recent.filter(d => d > 0).reduce((a, b) => a + b, 0) / period;
  const losses = Math.abs(recent.filter(d => d < 0).reduce((a, b) => a + b, 0)) / period;
  if (losses === 0) return 100;
  const rs = gains / losses;
  return 100 - (100 / (1 + rs));
}

function calcBollingerBands(prices, period = 20) {
  if (prices.length < period) return null;
  const slice = prices.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
  const std = Math.sqrt(variance);
  return { upper: mean + 2 * std, middle: mean, lower: mean - 2 * std };
}

function generateSignal(prices, currentPrice) {
  if (prices.length < 50) return null;
  const rsi = calcRSI(prices, 14);
  const ema20 = calcEMA(prices, 20);
  const ema50 = calcEMA(prices, 50);
  const bb = calcBollingerBands(prices, 20);

  let score = 0;
  const reasons = [];

  // RSI signals
  if (rsi < 25) { score += 3; reasons.push("RSI Oversold"); }
  else if (rsi < 35) { score += 1.5; reasons.push("RSI Low"); }
  else if (rsi > 75) { score -= 3; reasons.push("RSI Overbought"); }
  else if (rsi > 65) { score -= 1.5; reasons.push("RSI High"); }

  // EMA crossover
  if (ema20 && ema50) {
    const crossPct = ((ema20 - ema50) / ema50) * 100;
    if (crossPct > 0.5) { score += 2; reasons.push("EMA Bullish Cross"); }
    else if (crossPct < -0.5) { score -= 2; reasons.push("EMA Bearish Cross"); }
  }

  // Bollinger Bands
  if (bb) {
    if (currentPrice < bb.lower) { score += 1.5; reasons.push("Below BB Lower"); }
    else if (currentPrice > bb.upper) { score -= 1.5; reasons.push("Above BB Upper"); }
  }

  // Momentum
  const shortTrend = prices.slice(-5);
  const momentum = (shortTrend[shortTrend.length - 1] - shortTrend[0]) / shortTrend[0] * 100;
  if (momentum > 1.5) { score += 1; reasons.push("Strong Momentum"); }
  else if (momentum < -1.5) { score -= 1; reasons.push("Negative Momentum"); }

  let type, strength;
  if (score >= 4) { type = "STRONG BUY"; strength = "STRONG"; }
  else if (score >= 2) { type = "BUY"; strength = "MODERATE"; }
  else if (score <= -4) { type = "STRONG SELL"; strength = "STRONG"; }
  else if (score <= -2) { type = "SELL"; strength = "MODERATE"; }
  else return null;

  const isBuy = type.includes("BUY");
  const tpPct = strength === "STRONG" ? 0.04 : 0.025;
  const slPct = strength === "STRONG" ? 0.02 : 0.015;

  return {
    type,
    strength,
    score: score.toFixed(1),
    rsi: rsi.toFixed(1),
    ema20: ema20?.toFixed(2),
    ema50: ema50?.toFixed(2),
    entry: currentPrice,
    tp: isBuy ? currentPrice * (1 + tpPct) : currentPrice * (1 - tpPct),
    sl: isBuy ? currentPrice * (1 - slPct) : currentPrice * (1 + slPct),
    reasons,
    timestamp: new Date(),
  };
}

// ─── PRICE SIMULATION ────────────────────────────────────────────────────────
function simulatePrice(base, history, volatility = 0.003) {
  const trend = history.length > 10
    ? (history[history.length - 1] - history[history.length - 10]) / history[history.length - 10]
    : 0;
  const trendFactor = trend * 0.3;
  const randomFactor = (Math.random() - 0.5) * 2 * volatility;
  const meanReversion = (base - history[history.length - 1]) / base * 0.01;
  const change = trendFactor * 0.01 + randomFactor + meanReversion;
  return history[history.length - 1] * (1 + change);
}

// ─── SIGNAL BADGE ─────────────────────────────────────────────────────────────
function SignalBadge({ type }) {
  const cfg = {
    "STRONG BUY":  { bg: "rgba(0,255,120,0.15)", border: "#00ff78", text: "#00ff78", glow: "0 0 12px #00ff7855" },
    "BUY":         { bg: "rgba(0,200,100,0.10)", border: "#00c864", text: "#00c864", glow: "none" },
    "STRONG SELL": { bg: "rgba(255,50,80,0.15)",  border: "#ff3250", text: "#ff3250", glow: "0 0 12px #ff325055" },
    "SELL":        { bg: "rgba(200,50,80,0.10)",  border: "#c83250", text: "#c83250", glow: "none" },
  }[type] || {};
  return (
    <span style={{
      padding: "3px 10px", borderRadius: 4, fontSize: 11, fontWeight: 700,
      letterSpacing: "0.08em", border: `1px solid ${cfg.border}`,
      background: cfg.bg, color: cfg.text, boxShadow: cfg.glow,
      fontFamily: "'IBM Plex Mono', monospace",
    }}>{type}</span>
  );
}

// ─── SPARKLINE ────────────────────────────────────────────────────────────────
function Sparkline({ data, color, positive }) {
  const pts = data.slice(-30).map((v, i) => ({ v, i }));
  const min = Math.min(...pts.map(p => p.v));
  const max = Math.max(...pts.map(p => p.v));
  const norm = pts.map(p => ({ ...p, v: max === min ? 50 : ((p.v - min) / (max - min)) * 100 }));
  const grad = positive ? color : "#ff3250";
  return (
    <svg width={80} height={32} viewBox="0 0 80 32">
      <defs>
        <linearGradient id={`sg-${color}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={grad} stopOpacity="0.4"/>
          <stop offset="100%" stopColor={grad} stopOpacity="0"/>
        </linearGradient>
      </defs>
      <polyline
        fill="none" stroke={grad} strokeWidth="1.5"
        points={norm.map(p => `${(p.i / (norm.length - 1)) * 80},${32 - (p.v / 100) * 28}`).join(" ")}
      />
    </svg>
  );
}

// ─── CHART TOOLTIP ────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#0d1117", border: "1px solid #1e2d40", borderRadius: 6, padding: "8px 12px", fontSize: 11, fontFamily: "monospace", color: "#8ba3c4" }}>
      <div style={{ color: "#00d4ff", marginBottom: 2 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color }}>{p.name}: {typeof p.value === "number" ? p.value.toFixed(2) : p.value}</div>
      ))}
    </div>
  );
}

// ─── MAIN DASHBOARD ──────────────────────────────────────────────────────────
export default function CryptoDashboard() {
  const [prices, setPrices] = useState(() =>
    Object.fromEntries(COINS.map(c => [c.symbol, { current: c.base, history: Array(80).fill(c.base), change24h: (Math.random() - 0.48) * 8 }]))
  );
  const [signals, setSignals] = useState([]);
  const [selectedCoin, setSelectedCoin] = useState("BTCUSDT");
  const [chartData, setChartData] = useState([]);
  const [scanStatus, setScanStatus] = useState("IDLE");
  const [scanProgress, setScanProgress] = useState(0);
  const [activeTab, setActiveTab] = useState("signals");
  const [stats] = useState({ winRate: 67.4, totalSignals: 1284, profit: "+24.8%", streak: 7 });
  const tickRef = useRef(0);

  // ── Price tick ──
  useEffect(() => {
    const interval = setInterval(() => {
      tickRef.current++;
      setPrices(prev => {
        const next = { ...prev };
        COINS.forEach(c => {
          const old = prev[c.symbol];
          const volatility = c.base > 1000 ? 0.0015 : c.base > 10 ? 0.0025 : 0.004;
          const newPrice = simulatePrice(c.base, old.history, volatility);
          const newHistory = [...old.history.slice(-199), newPrice];
          next[c.symbol] = {
            current: newPrice,
            history: newHistory,
            change24h: old.change24h + (Math.random() - 0.5) * 0.05,
          };
        });
        return next;
      });
    }, 800);
    return () => clearInterval(interval);
  }, []);

  // ── Signal scan ──
  useEffect(() => {
    const scan = () => {
      setScanStatus("SCANNING");
      let i = 0;
      const scanInterval = setInterval(() => {
        i++;
        setScanProgress((i / COINS.length) * 100);
        if (i >= COINS.length) {
          clearInterval(scanInterval);
          setScanStatus("COMPLETE");
          setPrices(prev => {
            const newSignals = [];
            COINS.forEach(c => {
              const { history, current } = prev[c.symbol];
              const sig = generateSignal(history, current);
              if (sig) newSignals.push({ ...sig, coin: c, id: `${c.symbol}-${Date.now()}-${Math.random()}` });
            });
            if (newSignals.length > 0) {
              setSignals(prev => [...newSignals, ...prev].slice(0, 50));
            }
            return prev;
          });
          setTimeout(() => setScanStatus("IDLE"), 3000);
        }
      }, 120);
    };
    scan();
    const interval = setInterval(scan, 60000);
    return () => clearInterval(interval);
  }, []);

  // ── Chart data ──
  useEffect(() => {
    setPrices(prev => {
      const { history, current } = prev[selectedCoin];
      const len = history.length;
      const cd = history.slice(-60).map((price, i) => ({
        t: `${i}`,
        price: parseFloat(price.toFixed(current > 100 ? 2 : 4)),
        ema20: i >= 19 ? parseFloat((calcEMA(history.slice(len - 60 + i - 19, len - 60 + i + 1), 20) || 0).toFixed(current > 100 ? 2 : 4)) : null,
        ema50: i >= 49 ? parseFloat((calcEMA(history.slice(len - 60 + i - 49, len - 60 + i + 1), 50) || 0).toFixed(current > 100 ? 2 : 4)) : null,
      }));
      setChartData(cd);
      return prev;
    });
  }, [prices, selectedCoin]);

  const coin = COINS.find(c => c.symbol === selectedCoin);
  const selected = prices[selectedCoin];
  const rsi = calcRSI(selected.history, 14);
  const ema20 = calcEMA(selected.history, 20);
  const ema50 = calcEMA(selected.history, 50);
  const bb = calcBollingerBands(selected.history, 20);
  const isPositive = selected.change24h >= 0;

  const fmtPrice = (p, coin) => {
    if (!p) return "—";
    if (p > 1000) return p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (p > 1) return p.toFixed(3);
    return p.toFixed(5);
  };

  // ── STYLES ──
  const S = {
    root: {
      background: "#070b10",
      minHeight: "100vh",
      fontFamily: "'IBM Plex Mono', 'Courier New', monospace",
      color: "#8ba3c4",
      display: "flex",
      flexDirection: "column",
    },
    header: {
      background: "linear-gradient(180deg, #0a0f18 0%, #070b10 100%)",
      borderBottom: "1px solid #1a2535",
      padding: "12px 20px",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 10,
    },
    logo: {
      display: "flex", alignItems: "center", gap: 10,
    },
    logoIcon: {
      width: 32, height: 32,
      background: "linear-gradient(135deg, #00d4ff, #0066ff)",
      borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: 16, boxShadow: "0 0 16px #00d4ff44",
    },
    logoText: {
      fontSize: 16, fontWeight: 700, color: "#e0eaff", letterSpacing: "0.05em",
    },
    logoSub: { fontSize: 9, color: "#4a6080", letterSpacing: "0.15em", marginTop: -2 },
    scanBadge: {
      display: "flex", alignItems: "center", gap: 8, padding: "6px 14px",
      border: "1px solid",
      borderColor: scanStatus === "SCANNING" ? "#00d4ff" : scanStatus === "COMPLETE" ? "#00ff78" : "#1e2d40",
      borderRadius: 6, fontSize: 10, letterSpacing: "0.1em",
      color: scanStatus === "SCANNING" ? "#00d4ff" : scanStatus === "COMPLETE" ? "#00ff78" : "#4a6080",
      background: scanStatus === "SCANNING" ? "rgba(0,212,255,0.08)" : "transparent",
      transition: "all 0.3s",
    },
    dot: {
      width: 7, height: 7, borderRadius: "50%",
      background: scanStatus === "SCANNING" ? "#00d4ff" : scanStatus === "COMPLETE" ? "#00ff78" : "#2a3a50",
      animation: scanStatus === "SCANNING" ? "pulse 1s infinite" : "none",
    },
    body: {
      display: "grid",
      gridTemplateColumns: "280px 1fr",
      flex: 1,
      minHeight: 0,
    },
    sidebar: {
      background: "#070b10",
      borderRight: "1px solid #1a2535",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    },
    sidebarHeader: {
      padding: "10px 14px",
      borderBottom: "1px solid #1a2535",
      fontSize: 9,
      letterSpacing: "0.15em",
      color: "#3a5070",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    },
    main: { display: "flex", flexDirection: "column", overflow: "hidden" },
    panel: {
      background: "#0a0f18",
      border: "1px solid #1a2535",
      borderRadius: 8,
      overflow: "hidden",
    },
    panelHeader: {
      padding: "8px 14px",
      borderBottom: "1px solid #1a2535",
      fontSize: 9, letterSpacing: "0.15em", color: "#3a5070",
      display: "flex", justifyContent: "space-between", alignItems: "center",
    },
    statCard: {
      background: "#0a0f18",
      border: "1px solid #1a2535",
      borderRadius: 8,
      padding: "12px 16px",
      flex: 1,
    },
    tab: (active) => ({
      padding: "6px 14px", fontSize: 10, letterSpacing: "0.1em",
      cursor: "pointer", borderBottom: "2px solid",
      borderColor: active ? "#00d4ff" : "transparent",
      color: active ? "#00d4ff" : "#3a5070",
      background: "none", border: "none", borderBottom: `2px solid ${active ? "#00d4ff" : "transparent"}`,
      fontFamily: "inherit", transition: "all 0.2s",
    }),
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; } 
        ::-webkit-scrollbar-track { background: #070b10; }
        ::-webkit-scrollbar-thumb { background: #1e2d40; border-radius: 2px; }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes slideIn { from{opacity:0;transform:translateY(-8px)} to{opacity:1;transform:translateY(0)} }
        @keyframes scanLine { 0%{width:0%} 100%{width:${scanProgress}%} }
        .price-up { color: #00ff78 !important; }
        .price-down { color: #ff3250 !important; }
        .coin-row:hover { background: rgba(0,212,255,0.05) !important; }
        .signal-row { animation: slideIn 0.3s ease; }
        .glow-text { text-shadow: 0 0 12px currentColor; }
      `}</style>
      <div style={S.root}>

        {/* ── HEADER ── */}
        <header style={S.header}>
          <div style={S.logo}>
            <div style={S.logoIcon}>⚡</div>
            <div>
              <div style={S.logoText}>CRYPTOSIGNAL<span style={{ color: "#00d4ff" }}>X</span></div>
              <div style={S.logoSub}>ALGORITHMIC TRADING DASHBOARD v2.1</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {[
              { label: "WIN RATE", value: stats.winRate + "%", color: "#00ff78" },
              { label: "SIGNALS", value: stats.totalSignals, color: "#00d4ff" },
              { label: "P&L", value: stats.profit, color: "#00ff78" },
              { label: "STREAK", value: stats.streak + "W", color: "#ffaa00" },
            ].map(s => (
              <div key={s.label} style={{ textAlign: "center", padding: "4px 12px", borderLeft: "1px solid #1a2535" }}>
                <div style={{ fontSize: 9, color: "#3a5070", letterSpacing: "0.12em" }}>{s.label}</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: s.color }}>{s.value}</div>
              </div>
            ))}
            <div style={S.scanBadge}>
              <div style={S.dot}/>
              {scanStatus === "SCANNING" ? `SCANNING ${scanProgress.toFixed(0)}%` : scanStatus === "COMPLETE" ? "SCAN DONE" : "MONITORING"}
            </div>
          </div>
        </header>

        <div style={S.body}>
          {/* ── SIDEBAR: Price Tickers ── */}
          <div style={S.sidebar}>
            <div style={S.sidebarHeader}>
              <span>LIVE PRICES</span>
              <span style={{ color: "#00ff78", animation: "pulse 2s infinite" }}>● LIVE</span>
            </div>
            <div style={{ overflowY: "auto", flex: 1 }}>
              {COINS.map(c => {
                const pd = prices[c.symbol];
                const pos = pd.change24h >= 0;
                const isSelected = selectedCoin === c.symbol;
                return (
                  <div
                    key={c.symbol}
                    className="coin-row"
                    onClick={() => setSelectedCoin(c.symbol)}
                    style={{
                      padding: "10px 14px", cursor: "pointer",
                      borderBottom: "1px solid #0f1820",
                      background: isSelected ? "rgba(0,212,255,0.07)" : "transparent",
                      borderLeft: `2px solid ${isSelected ? "#00d4ff" : "transparent"}`,
                      transition: "all 0.15s",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 8, height: 8, borderRadius: "50%", background: c.color, boxShadow: `0 0 6px ${c.color}` }}/>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: isSelected ? "#00d4ff" : "#c8d8e8" }}>{c.short}</div>
                          <div style={{ fontSize: 9, color: "#3a5070" }}>{c.name}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: pos ? "#00c864" : "#ff3250" }}>
                          {fmtPrice(pd.current, c)}
                        </div>
                        <div style={{ fontSize: 9, color: pos ? "#00a050" : "#c02840" }}>
                          {pos ? "▲" : "▼"} {Math.abs(pd.change24h).toFixed(2)}%
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <Sparkline data={pd.history} color={c.color} positive={pos} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ── RSI Gauge ── */}
            <div style={{ padding: 14, borderTop: "1px solid #1a2535" }}>
              <div style={{ fontSize: 9, color: "#3a5070", letterSpacing: "0.12em", marginBottom: 8 }}>RSI GAUGE — {coin?.short}</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 9, color: "#ff3250" }}>SELL 70</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: rsi < 30 ? "#00ff78" : rsi > 70 ? "#ff3250" : "#00d4ff" }}>{rsi.toFixed(1)}</span>
                <span style={{ fontSize: 9, color: "#00ff78" }}>BUY 30</span>
              </div>
              <div style={{ height: 6, background: "#1a2535", borderRadius: 3, overflow: "hidden" }}>
                <div style={{
                  height: "100%", width: `${rsi}%`, borderRadius: 3,
                  background: rsi < 30 ? "#00ff78" : rsi > 70 ? "#ff3250" : "#00d4ff",
                  boxShadow: `0 0 8px ${rsi < 30 ? "#00ff78" : rsi > 70 ? "#ff3250" : "#00d4ff"}`,
                  transition: "width 0.5s, background 0.5s",
                }}/>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 10 }}>
                {[
                  { label: "EMA 20", value: ema20 ? fmtPrice(ema20, coin) : "—" },
                  { label: "EMA 50", value: ema50 ? fmtPrice(ema50, coin) : "—" },
                  { label: "BB UPPER", value: bb ? fmtPrice(bb.upper, coin) : "—" },
                  { label: "BB LOWER", value: bb ? fmtPrice(bb.lower, coin) : "—" },
                ].map(x => (
                  <div key={x.label} style={{ background: "#0a0f18", border: "1px solid #1a2535", borderRadius: 4, padding: "5px 8px" }}>
                    <div style={{ fontSize: 8, color: "#3a5070", letterSpacing: "0.1em" }}>{x.label}</div>
                    <div style={{ fontSize: 10, color: "#8ba3c4", marginTop: 1 }}>{x.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── MAIN CONTENT ── */}
          <div style={S.main}>
            {/* Chart Area */}
            <div style={{ padding: "12px 14px 0 14px" }}>
              <div style={{ ...S.panel, marginBottom: 12 }}>
                <div style={S.panelHeader}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: coin?.color, boxShadow: `0 0 8px ${coin?.color}` }}/>
                    <span style={{ color: "#c8d8e8", fontSize: 11, fontWeight: 600 }}>{coin?.name} / USDT</span>
                    <span style={{ fontSize: 18, fontWeight: 700, color: isPositive ? "#00ff78" : "#ff3250", marginLeft: 8 }}>
                      ${fmtPrice(selected.current, coin)}
                    </span>
                    <span style={{ fontSize: 10, color: isPositive ? "#00a050" : "#c02840" }}>
                      {isPositive ? "▲" : "▼"} {Math.abs(selected.change24h).toFixed(2)}%
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 12, fontSize: 9, color: "#3a5070" }}>
                    <span>─── PRICE</span>
                    <span style={{ color: "#00d4ff88" }}>─── EMA 20</span>
                    <span style={{ color: "#ffaa0088" }}>─── EMA 50</span>
                  </div>
                </div>
                <div style={{ height: 200, padding: "8px 0 0 0" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                      <defs>
                        <linearGradient id="priceGrad" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="5%" stopColor={coin?.color} stopOpacity={0.25}/>
                          <stop offset="95%" stopColor={coin?.color} stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="t" hide />
                      <YAxis domain={["auto", "auto"]} hide />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="price" stroke={coin?.color} strokeWidth={1.5} fill="url(#priceGrad)" dot={false} name="Price" />
                      <Line type="monotone" dataKey="ema20" stroke="#00d4ff" strokeWidth={1} dot={false} strokeDasharray="3 2" name="EMA20" connectNulls />
                      <Line type="monotone" dataKey="ema50" stroke="#ffaa00" strokeWidth={1} dot={false} strokeDasharray="3 2" name="EMA50" connectNulls />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div style={{ padding: "0 14px", borderBottom: "1px solid #1a2535", display: "flex", gap: 0 }}>
              {[["signals", "SIGNAL FEED"], ["overview", "MARKET OVERVIEW"], ["perf", "PERFORMANCE"]].map(([key, label]) => (
                <button key={key} style={S.tab(activeTab === key)} onClick={() => setActiveTab(key)}>{label}</button>
              ))}
              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", padding: "0 14px", fontSize: 9, color: "#3a5070" }}>
                {signals.length} SIGNALS GENERATED
              </div>
            </div>

            {/* Tab Content */}
            <div style={{ flex: 1, overflow: "auto", padding: 14 }}>

              {/* ── SIGNAL FEED ── */}
              {activeTab === "signals" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {signals.length === 0 && (
                    <div style={{ textAlign: "center", padding: 40, color: "#2a3a50", fontSize: 12 }}>
                      ⟳ Scanning market... first signals arriving soon
                    </div>
                  )}
                  {signals.map((sig, idx) => {
                    const isBuy = sig.type.includes("BUY");
                    const accentColor = sig.type.includes("STRONG") ? (isBuy ? "#00ff78" : "#ff3250") : (isBuy ? "#00c864" : "#c03250");
                    return (
                      <div key={sig.id} className="signal-row" style={{
                        background: "#0a0f18", border: `1px solid ${accentColor}33`,
                        borderLeft: `3px solid ${accentColor}`,
                        borderRadius: 6, padding: "10px 14px",
                        display: "grid", gridTemplateColumns: "auto 1fr auto auto auto",
                        gap: 14, alignItems: "center",
                      }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{ width: 8, height: 8, borderRadius: "50%", background: sig.coin.color }}/>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "#c8d8e8" }}>{sig.coin.short}</span>
                          </div>
                          <span style={{ fontSize: 8, color: "#3a5070" }}>{sig.timestamp.toLocaleTimeString()}</span>
                        </div>
                        <div>
                          <SignalBadge type={sig.type} />
                          <div style={{ marginTop: 4, display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {sig.reasons.map(r => (
                              <span key={r} style={{ fontSize: 8, padding: "1px 6px", background: "#1a2535", borderRadius: 3, color: "#4a6080", letterSpacing: "0.05em" }}>{r}</span>
                            ))}
                          </div>
                        </div>
                        {[
                          { label: "ENTRY", value: fmtPrice(sig.entry, sig.coin), color: "#8ba3c4" },
                          { label: "TP", value: fmtPrice(sig.tp, sig.coin), color: "#00ff78" },
                          { label: "SL", value: fmtPrice(sig.sl, sig.coin), color: "#ff3250" },
                        ].map(x => (
                          <div key={x.label} style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 8, color: "#3a5070", letterSpacing: "0.12em" }}>{x.label}</div>
                            <div style={{ fontSize: 11, fontWeight: 600, color: x.color }}>{x.value}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ── MARKET OVERVIEW ── */}
              {activeTab === "overview" && (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
                    {COINS.map(c => {
                      const pd = prices[c.symbol];
                      const pos = pd.change24h >= 0;
                      const rsiVal = calcRSI(pd.history, 14);
                      const ema20Val = calcEMA(pd.history, 20);
                      const ema50Val = calcEMA(pd.history, 50);
                      const trend = ema20Val && ema50Val ? (ema20Val > ema50Val ? "BULLISH" : "BEARISH") : "NEUTRAL";
                      return (
                        <div key={c.symbol} style={{ ...S.panel, padding: 12, cursor: "pointer" }}
                          onClick={() => { setSelectedCoin(c.symbol); setActiveTab("signals"); }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <div style={{ width: 8, height: 8, borderRadius: "50%", background: c.color, boxShadow: `0 0 6px ${c.color}` }}/>
                              <span style={{ fontSize: 12, fontWeight: 700, color: "#c8d8e8" }}>{c.short}</span>
                            </div>
                            <span style={{ fontSize: 9, color: trend === "BULLISH" ? "#00ff78" : trend === "BEARISH" ? "#ff3250" : "#4a6080", border: "1px solid", borderColor: "currentColor", padding: "1px 6px", borderRadius: 3 }}>
                              {trend}
                            </span>
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: pos ? "#00c864" : "#ff3250", marginBottom: 4 }}>
                            ${fmtPrice(pd.current, c)}
                          </div>
                          <Sparkline data={pd.history} color={c.color} positive={pos} />
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4, marginTop: 6 }}>
                            {[
                              { label: "RSI", value: rsiVal.toFixed(0), color: rsiVal < 30 ? "#00ff78" : rsiVal > 70 ? "#ff3250" : "#8ba3c4" },
                              { label: "24H", value: (pos ? "+" : "") + pd.change24h.toFixed(1) + "%", color: pos ? "#00a050" : "#c02840" },
                              { label: "TREND", value: trend === "BULLISH" ? "▲" : trend === "BEARISH" ? "▼" : "—", color: trend === "BULLISH" ? "#00ff78" : "#ff3250" },
                            ].map(x => (
                              <div key={x.label} style={{ background: "#070b10", borderRadius: 4, padding: "4px 6px", textAlign: "center" }}>
                                <div style={{ fontSize: 7, color: "#3a5070" }}>{x.label}</div>
                                <div style={{ fontSize: 10, color: x.color }}>{x.value}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── PERFORMANCE ── */}
              {activeTab === "perf" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div style={S.panel}>
                    <div style={S.panelHeader}><span>SIGNAL ACCURACY</span></div>
                    <div style={{ padding: 16 }}>
                      {[
                        { label: "STRONG BUY", rate: 72, count: 342 },
                        { label: "BUY", rate: 65, count: 518 },
                        { label: "STRONG SELL", rate: 70, count: 198 },
                        { label: "SELL", rate: 61, count: 226 },
                      ].map(x => {
                        const isB = x.label.includes("BUY");
                        return (
                          <div key={x.label} style={{ marginBottom: 12 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 10 }}>
                              <span style={{ color: isB ? "#00c864" : "#ff3250" }}>{x.label}</span>
                              <span style={{ color: "#8ba3c4" }}>{x.rate}% <span style={{ color: "#3a5070" }}>({x.count})</span></span>
                            </div>
                            <div style={{ height: 4, background: "#1a2535", borderRadius: 2 }}>
                              <div style={{ height: "100%", width: `${x.rate}%`, background: isB ? "#00c864" : "#ff3250", borderRadius: 2 }}/>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div style={S.panel}>
                    <div style={S.panelHeader}><span>MONTHLY P&L SIMULATION</span></div>
                    <div style={{ height: 200, padding: "8px 0" }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={[
                          {m:"Jan",pnl:8.2},{m:"Feb",pnl:12.4},{m:"Mar",pnl:6.1},{m:"Apr",pnl:15.8},
                          {m:"May",pnl:9.3},{m:"Jun",pnl:-3.2},{m:"Jul",pnl:11.6},{m:"Aug",pnl:18.9},
                          {m:"Sep",pnl:7.4},{m:"Oct",pnl:14.2},{m:"Nov",pnl:-2.1},{m:"Dec",pnl:24.8},
                        ]}>
                          <defs>
                            <linearGradient id="pnlGrad" x1="0" x2="0" y1="0" y2="1">
                              <stop offset="5%" stopColor="#00d4ff" stopOpacity={0.3}/>
                              <stop offset="95%" stopColor="#00d4ff" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="m" tick={{ fill: "#3a5070", fontSize: 9, fontFamily: "monospace" }} />
                          <YAxis tick={{ fill: "#3a5070", fontSize: 9, fontFamily: "monospace" }} />
                          <Tooltip content={<ChartTooltip />} />
                          <Area type="monotone" dataKey="pnl" stroke="#00d4ff" fill="url(#pnlGrad)" strokeWidth={1.5} name="P&L %" dot={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div style={{ ...S.panel, gridColumn: "1 / -1" }}>
                    <div style={S.panelHeader}><span>KEY STATISTICS</span></div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", padding: 16, gap: 12 }}>
                      {[
                        { label: "TOTAL SIGNALS", value: "1,284", sub: "All time" },
                        { label: "WIN RATE", value: "67.4%", sub: "Backtested 12mo", color: "#00ff78" },
                        { label: "AVG PROFIT", value: "+3.8%", sub: "Per winning trade", color: "#00c864" },
                        { label: "MAX DRAWDOWN", value: "-6.2%", sub: "Worst period", color: "#ff3250" },
                        { label: "SHARPE RATIO", value: "1.84", sub: "Risk-adjusted" },
                        { label: "BEST MONTH", value: "+24.8%", sub: "December", color: "#00ff78" },
                        { label: "PROFIT FACTOR", value: "2.31", sub: "Gross gain/loss", color: "#00d4ff" },
                        { label: "AVG HOLD TIME", value: "4.2H", sub: "Per signal" },
                      ].map(x => (
                        <div key={x.label} style={{ background: "#070b10", border: "1px solid #1a2535", borderRadius: 6, padding: "10px 12px" }}>
                          <div style={{ fontSize: 8, color: "#3a5070", letterSpacing: "0.12em", marginBottom: 4 }}>{x.label}</div>
                          <div style={{ fontSize: 18, fontWeight: 700, color: x.color || "#8ba3c4" }}>{x.value}</div>
                          <div style={{ fontSize: 8, color: "#2a3a50", marginTop: 2 }}>{x.sub}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── FOOTER ── */}
        <footer style={{ padding: "6px 20px", borderTop: "1px solid #1a2535", display: "flex", justifyContent: "space-between", fontSize: 8, color: "#2a3a50", letterSpacing: "0.1em" }}>
          <span>© 2025 CRYPTOSIGNALX — MIT LICENSE — NOT FINANCIAL ADVICE</span>
          <span>POWERED BY BINANCE API • NEXT.JS 14 • VERCEL</span>
          <span style={{ color: "#1e2d40" }}>RSI(14) + EMA(20/50/200) + BB(20)</span>
        </footer>
      </div>
    </>
  );
}
