// app/page.tsx
// MIT License — CryptoSignalX
"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AreaChart, Area, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer,
} from "recharts";
import { TrendingUp, TrendingDown, Activity, Zap, Wifi, WifiOff, RefreshCw } from "lucide-react";
import { Badge }     from "@/components/ui/badge";
import { Button }    from "@/components/ui/button";
import { Card }      from "@/components/ui/card";
import { useBinance } from "@/hooks/useBinance";
import { generateSignal, calcRSI, calcEMA, TradingSignal } from "@/lib/signals";

// ─── COIN METADATA ────────────────────────────────────────────────────────────
const COINS = [
  { symbol: "BTCUSDT",  name: "Bitcoin",   short: "BTC",  color: "#f7931a" },
  { symbol: "ETHUSDT",  name: "Ethereum",  short: "ETH",  color: "#627eea" },
  { symbol: "SOLUSDT",  name: "Solana",    short: "SOL",  color: "#9945ff" },
  { symbol: "BNBUSDT",  name: "BNB",       short: "BNB",  color: "#f3ba2f" },
  { symbol: "XRPUSDT",  name: "XRP",       short: "XRP",  color: "#00aae4" },
  { symbol: "ADAUSDT",  name: "Cardano",   short: "ADA",  color: "#0033ad" },
  { symbol: "DOGEUSDT", name: "Dogecoin",  short: "DOGE", color: "#c2a633" },
  { symbol: "AVAXUSDT", name: "Avalanche", short: "AVAX", color: "#e84142" },
  { symbol: "DOTUSDT",  name: "Polkadot",  short: "DOT",  color: "#e6007a" },
  { symbol: "LINKUSDT", name: "Chainlink", short: "LINK", color: "#2a5ada" },
];

// ─── SIGNAL BADGE ─────────────────────────────────────────────────────────────
function SignalBadge({ type }: { type: string }) {
  const cfg = {
    "STRONG BUY":  "bg-emerald-500/20 text-emerald-400 border-emerald-500 shadow-emerald-500/30",
    "BUY":         "bg-green-500/10 text-green-400 border-green-600",
    "STRONG SELL": "bg-red-500/20 text-red-400 border-red-500 shadow-red-500/30",
    "SELL":        "bg-rose-500/10 text-rose-400 border-rose-600",
  }[type] ?? "bg-slate-500/10 text-slate-400 border-slate-600";

  return (
    <Badge variant="outline"
      className={`font-mono text-[10px] font-bold tracking-widest border shadow-sm ${cfg}`}>
      {type}
    </Badge>
  );
}

// ─── FORMAT PRICE ─────────────────────────────────────────────────────────────
function fmt(price: number): string {
  if (price > 1000) return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (price > 1)    return price.toFixed(4);
  return price.toFixed(6);
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { coins, connected, error } = useBinance(COINS.map(c => c.symbol));
  const [signals,      setSignals]      = useState<Array<TradingSignal & { symbol: string; id: string }>>([]);
  const [selected,     setSelected]     = useState("BTCUSDT");
  const [scanning,     setScanning]     = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [activeTab,    setActiveTab]    = useState<"signals" | "overview">("signals");

  const coin     = COINS.find(c => c.symbol === selected)!;
  const coinData = coins[selected];
  const rsi      = coinData ? calcRSI(coinData.history, 14) : 50;
  const ema20    = coinData ? calcEMA(coinData.history, 20) : null;
  const ema50    = coinData ? calcEMA(coinData.history, 50) : null;

  // ── Periodic signal scan ──
  const runScan = useCallback(() => {
    if (!Object.keys(coins).length) return;
    setScanning(true);
    setScanProgress(0);
    let idx = 0;

    const interval = setInterval(() => {
      const coinList = COINS;
      if (idx < coinList.length) {
        setScanProgress(((idx + 1) / coinList.length) * 100);
        const c = coinList[idx];
        const data = coins[c.symbol];
        if (data) {
          const sig = generateSignal(data.history, data.price);
          if (sig) {
            setSignals(prev => [{
              ...sig, symbol: c.symbol, id: `${c.symbol}-${Date.now()}`,
            }, ...prev].slice(0, 60));
          }
        }
        idx++;
      } else {
        clearInterval(interval);
        setScanning(false);
      }
    }, 100);
  }, [coins]);

  useEffect(() => {
    runScan();
    const interval = setInterval(runScan, 60_000);
    return () => clearInterval(interval);
  }, [runScan]);

  // ── Chart data ──
  const chartData = coinData
    ? coinData.history.slice(-60).map((price, i) => ({
        i: i.toString(),
        price: parseFloat(price.toFixed(2)),
        ema20: i >= 19
          ? parseFloat((calcEMA(coinData.history.slice(-60).slice(0, i + 1), 20) ?? 0).toFixed(2))
          : null,
      }))
    : [];

  return (
    <div className="min-h-screen bg-[#070b10] text-slate-400 font-mono flex flex-col">

      {/* ── HEADER ── */}
      <header className="border-b border-slate-800/60 bg-[#0a0f18] px-5 py-3 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-base shadow-[0_0_16px_rgba(0,212,255,0.3)]">
            <Zap size={16} className="text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-100 tracking-[0.08em]">
              CRYPTOSIGNAL<span className="text-cyan-400">X</span>
            </h1>
            <p className="text-[9px] text-slate-600 tracking-[0.15em]">ALGORITHMIC TRADING DASHBOARD</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Connection status */}
          <div className={`flex items-center gap-2 text-[10px] px-3 py-1.5 rounded-md border ${
            connected
              ? "text-emerald-400 border-emerald-800 bg-emerald-500/10"
              : "text-red-400 border-red-800 bg-red-500/10"
          }`}>
            {connected ? <Wifi size={12}/> : <WifiOff size={12}/>}
            {connected ? "LIVE" : "OFFLINE"}
          </div>

          {/* Scan status */}
          <div className={`flex items-center gap-2 text-[10px] px-3 py-1.5 rounded-md border transition-all ${
            scanning
              ? "text-cyan-400 border-cyan-800 bg-cyan-500/10"
              : "text-slate-600 border-slate-800"
          }`}>
            <motion.div
              animate={scanning ? { opacity: [1, 0.2, 1] } : {}}
              transition={{ duration: 1, repeat: Infinity }}
              className="w-1.5 h-1.5 rounded-full bg-current"
            />
            {scanning ? `SCANNING ${scanProgress.toFixed(0)}%` : "MONITORING"}
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={runScan}
            disabled={scanning}
            className="text-[10px] h-7 border-slate-700 text-slate-400 hover:text-cyan-400 hover:border-cyan-800 font-mono tracking-widest"
          >
            <RefreshCw size={11} className="mr-1" /> SCAN
          </Button>
        </div>
      </header>

      {/* ── BODY ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── SIDEBAR ── */}
        <aside className="w-72 border-r border-slate-800/60 flex flex-col shrink-0 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-800/60 text-[9px] text-slate-600 tracking-[0.15em] flex justify-between">
            <span>LIVE PRICES</span>
            <motion.span
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="text-emerald-500"
            >● LIVE</motion.span>
          </div>

          <div className="overflow-y-auto flex-1">
            {COINS.map(c => {
              const cd       = coins[c.symbol];
              const positive = (cd?.change24h ?? 0) >= 0;
              const isActive = selected === c.symbol;
              return (
                <motion.div
                  key={c.symbol}
                  whileHover={{ backgroundColor: "rgba(0,212,255,0.05)" }}
                  onClick={() => setSelected(c.symbol)}
                  className={`px-3.5 py-2.5 border-b border-slate-900 cursor-pointer transition-all ${
                    isActive ? "border-l-2 border-l-cyan-500 bg-cyan-500/5" : "border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color, boxShadow: `0 0 5px ${c.color}` }}/>
                      <div>
                        <div className={`text-xs font-semibold ${isActive ? "text-cyan-400" : "text-slate-300"}`}>{c.short}</div>
                        <div className="text-[9px] text-slate-600">{c.name}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-[11px] font-bold ${positive ? "text-emerald-400" : "text-red-400"}`}>
                        ${cd ? fmt(cd.price) : "—"}
                      </div>
                      <div className={`text-[9px] ${positive ? "text-emerald-600" : "text-red-600"}`}>
                        {positive ? "▲" : "▼"} {Math.abs(cd?.change24h ?? 0).toFixed(2)}%
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* RSI Gauge */}
          <div className="p-3.5 border-t border-slate-800/60">
            <div className="text-[9px] text-slate-600 tracking-[0.12em] mb-2">RSI(14) — {coin.short}</div>
            <div className="flex justify-between mb-1">
              <span className="text-[9px] text-red-500">SELL 70</span>
              <span className={`text-sm font-bold ${rsi < 30 ? "text-emerald-400" : rsi > 70 ? "text-red-400" : "text-cyan-400"}`}>
                {rsi.toFixed(1)}
              </span>
              <span className="text-[9px] text-emerald-500">BUY 30</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                style={{ background: rsi < 30 ? "#00ff78" : rsi > 70 ? "#ff3250" : "#00d4ff" }}
                animate={{ width: `${rsi}%` }}
                transition={{ type: "spring", stiffness: 100 }}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5 mt-3">
              {[
                { label: "EMA 20",  value: ema20  ? fmt(ema20) : "—" },
                { label: "EMA 50",  value: ema50  ? fmt(ema50) : "—" },
              ].map(x => (
                <div key={x.label} className="bg-slate-900/60 border border-slate-800 rounded p-1.5">
                  <div className="text-[8px] text-slate-600">{x.label}</div>
                  <div className="text-[10px] text-slate-300 mt-0.5">{x.value}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* ── MAIN ── */}
        <main className="flex-1 flex flex-col overflow-hidden">

          {/* Chart */}
          <div className="p-3">
            <Card className="bg-[#0a0f18] border-slate-800/60">
              <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/60">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: coin.color, boxShadow: `0 0 8px ${coin.color}` }}/>
                  <span className="text-xs font-semibold text-slate-200">{coin.name} / USDT</span>
                  <span className="text-lg font-bold" style={{ color: coinData && coinData.change24h >= 0 ? "#00ff78" : "#ff3250" }}>
                    ${coinData ? fmt(coinData.price) : "—"}
                  </span>
                  <span className={`text-[10px] ${coinData && coinData.change24h >= 0 ? "text-emerald-500" : "text-red-500"}`}>
                    {coinData && coinData.change24h >= 0 ? "▲" : "▼"} {Math.abs(coinData?.change24h ?? 0).toFixed(2)}%
                  </span>
                </div>
              </div>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="5%"  stopColor={coin.color} stopOpacity={0.3}/>
                        <stop offset="95%" stopColor={coin.color} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="i" hide />
                    <YAxis domain={["auto","auto"]} hide />
                    <Tooltip
                      contentStyle={{ background: "#0d1117", border: "1px solid #1e2d40", borderRadius: 6, fontSize: 11, fontFamily: "monospace" }}
                      labelStyle={{ color: "#00d4ff" }}
                    />
                    <Area type="monotone" dataKey="price" stroke={coin.color} strokeWidth={1.5} fill="url(#areaGrad)" dot={false} name="Price"/>
                    <Line type="monotone" dataKey="ema20"  stroke="#00d4ff" strokeWidth={1} dot={false} strokeDasharray="3 2" name="EMA20" connectNulls/>
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-slate-800/60 px-3 gap-1">
            {(["signals", "overview"] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-[10px] tracking-widest border-b-2 transition-all ${
                  activeTab === tab
                    ? "text-cyan-400 border-cyan-500"
                    : "text-slate-600 border-transparent hover:text-slate-400"
                }`}
              >
                {tab === "signals" ? "SIGNAL FEED" : "MARKET OVERVIEW"}
              </button>
            ))}
            <div className="ml-auto flex items-center pr-2 text-[9px] text-slate-700">
              {signals.length} signals
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            <AnimatePresence initial={false}>
              {activeTab === "signals" && signals.map((sig) => {
                const c      = COINS.find(x => x.symbol === sig.symbol)!;
                const isBuy  = sig.type.includes("BUY");
                const accent = sig.strength === "STRONG"
                  ? (isBuy ? "#00ff78" : "#ff3250")
                  : (isBuy ? "#00c864" : "#c03250");
                return (
                  <motion.div
                    key={sig.id}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-lg border p-3 grid grid-cols-[auto_1fr_repeat(3,auto)] gap-3 items-center"
                    style={{ borderColor: `${accent}40`, borderLeftColor: accent, borderLeftWidth: 3, background: "#0a0f18" }}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }}/>
                        <span className="text-xs font-bold text-slate-200">{c.short}</span>
                      </div>
                      <div className="text-[8px] text-slate-700 mt-0.5">{sig.timestamp.toLocaleTimeString()}</div>
                    </div>
                    <div>
                      <SignalBadge type={sig.type}/>
                      <div className="flex gap-1 mt-1.5 flex-wrap">
                        {sig.reasons.slice(0, 3).map(r => (
                          <span key={r} className="text-[8px] px-1.5 py-0.5 bg-slate-800 rounded text-slate-500">{r}</span>
                        ))}
                      </div>
                    </div>
                    {[
                      { label: "ENTRY", value: `$${fmt(sig.entry)}`, color: "text-slate-300" },
                      { label: "TP",    value: `$${fmt(sig.tp)}`,    color: "text-emerald-400" },
                      { label: "SL",    value: `$${fmt(sig.sl)}`,    color: "text-red-400" },
                    ].map(x => (
                      <div key={x.label} className="text-right">
                        <div className="text-[8px] text-slate-700 tracking-widest">{x.label}</div>
                        <div className={`text-[11px] font-semibold ${x.color}`}>{x.value}</div>
                      </div>
                    ))}
                  </motion.div>
                );
              })}

              {activeTab === "overview" && (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
                  {COINS.map(c => {
                    const cd  = coins[c.symbol];
                    const pos = (cd?.change24h ?? 0) >= 0;
                    return (
                      <motion.div
                        key={c.symbol}
                        whileHover={{ scale: 1.02 }}
                        onClick={() => { setSelected(c.symbol); setActiveTab("signals"); }}
                        className="bg-[#0a0f18] border border-slate-800 rounded-lg p-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 mb-2">
                          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color, boxShadow: `0 0 5px ${c.color}` }}/>
                          <span className="text-xs font-bold text-slate-200">{c.short}</span>
                        </div>
                        <div className={`text-sm font-bold ${pos ? "text-emerald-400" : "text-red-400"}`}>
                          ${cd ? fmt(cd.price) : "—"}
                        </div>
                        <div className={`text-[9px] mt-0.5 ${pos ? "text-emerald-600" : "text-red-600"}`}>
                          {pos ? "▲" : "▼"} {Math.abs(cd?.change24h ?? 0).toFixed(2)}%
                        </div>
                        <div className="text-[8px] mt-2 text-slate-700">
                          RSI: {cd ? calcRSI(cd.history, 14).toFixed(0) : "—"}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* FOOTER */}
      <footer className="border-t border-slate-800/60 px-5 py-2 flex justify-between text-[8px] text-slate-700 tracking-widest">
        <span>© 2025 CRYPTOSIGNALX — MIT LICENSE — NOT FINANCIAL ADVICE</span>
        <span>BINANCE API • NEXT.JS 14 • VERCEL</span>
      </footer>
    </div>
  );
}
