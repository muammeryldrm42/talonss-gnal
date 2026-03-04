// hooks/useBinance.ts
// MIT License — CryptoSignalX
"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// ─── TYPES ────────────────────────────────────────────────────────────────────
export interface CoinData {
  symbol:    string;
  price:     number;
  prevPrice: number;
  change24h: number;
  volume24h: number;
  high24h:   number;
  low24h:    number;
  history:   number[];  // Last 200 prices for indicator calculation
  lastUpdate: Date;
}

export interface BinanceTickerMsg {
  s: string;  // symbol
  c: string;  // close (current price)
  P: string;  // price change percent
  v: string;  // volume
  h: string;  // high
  l: string;  // low
}

export type CoinMap = Record<string, CoinData>;

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const BINANCE_WS_BASE = "wss://stream.binance.com:9443/stream?streams=";
const BINANCE_REST    = "https://api.binance.com/api/v3";
const HISTORY_SIZE    = 200;
const KLINE_LIMIT     = 200;

const DEFAULT_COINS = [
  "BTCUSDT","ETHUSDT","SOLUSDT","BNBUSDT","XRPUSDT",
  "ADAUSDT","DOGEUSDT","AVAXUSDT","DOTUSDT","LINKUSDT",
];

// ─── FETCH HISTORICAL KLINES ─────────────────────────────────────────────────
async function fetchKlines(symbol: string, interval = "1m", limit = KLINE_LIMIT): Promise<number[]> {
  try {
    const url = `${BINANCE_REST}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: Array<[number, string, string, string, string]> = await res.json();
    // Index 4 = close price
    return data.map(k => parseFloat(k[4]));
  } catch (e) {
    console.error(`[useBinance] klines fetch failed for ${symbol}:`, e);
    return [];
  }
}

// ─── FETCH 24H TICKER ────────────────────────────────────────────────────────
async function fetch24hTicker(symbol: string): Promise<Partial<CoinData>> {
  try {
    const res  = await fetch(`${BINANCE_REST}/ticker/24hr?symbol=${symbol}`);
    const data = await res.json();
    return {
      price:    parseFloat(data.lastPrice),
      change24h: parseFloat(data.priceChangePercent),
      volume24h: parseFloat(data.volume),
      high24h:   parseFloat(data.highPrice),
      low24h:    parseFloat(data.lowPrice),
    };
  } catch {
    return {};
  }
}

// ─── HOOK ─────────────────────────────────────────────────────────────────────
export function useBinance(symbols: string[] = DEFAULT_COINS) {
  const [coins,     setCoins]     = useState<CoinMap>({});
  const [connected, setConnected] = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const wsRef   = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout>>();
  const retries  = useRef(0);

  // ── Initialize: fetch historical data + 24h stats ──
  const init = useCallback(async () => {
    const initialMap: CoinMap = {};
    await Promise.all(
      symbols.map(async (symbol) => {
        const [history, ticker] = await Promise.all([
          fetchKlines(symbol),
          fetch24hTicker(symbol),
        ]);
        const price = ticker.price ?? (history[history.length - 1] ?? 0);
        initialMap[symbol] = {
          symbol,
          price,
          prevPrice: price,
          change24h: ticker.change24h ?? 0,
          volume24h: ticker.volume24h ?? 0,
          high24h:   ticker.high24h ?? 0,
          low24h:    ticker.low24h ?? 0,
          history:   history.length ? history : Array(HISTORY_SIZE).fill(price),
          lastUpdate: new Date(),
        };
      })
    );
    setCoins(initialMap);
    return initialMap;
  }, [symbols]);

  // ── Connect WebSocket ──
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const streams = symbols.map(s => `${s.toLowerCase()}@ticker`).join("/");
    const ws      = new WebSocket(`${BINANCE_WS_BASE}${streams}`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setError(null);
      retries.current = 0;
    };

    ws.onmessage = (event: MessageEvent) => {
      try {
        const msg: { stream: string; data: BinanceTickerMsg } = JSON.parse(event.data);
        const ticker = msg.data;
        const symbol = ticker.s;
        const newPrice = parseFloat(ticker.c);

        setCoins(prev => {
          const coin = prev[symbol];
          if (!coin) return prev;
          const newHistory = [
            ...coin.history.slice(-(HISTORY_SIZE - 1)),
            newPrice,
          ];
          return {
            ...prev,
            [symbol]: {
              ...coin,
              prevPrice: coin.price,
              price:     newPrice,
              change24h: parseFloat(ticker.P),
              history:   newHistory,
              lastUpdate: new Date(),
            },
          };
        });
      } catch (e) {
        console.warn("[useBinance] message parse error:", e);
      }
    };

    ws.onerror = () => setError("WebSocket error — reconnecting…");

    ws.onclose = () => {
      setConnected(false);
      // Exponential backoff retry
      if (retries.current < 10) {
        const delay = Math.min(1000 * Math.pow(2, retries.current), 30000);
        retries.current++;
        retryRef.current = setTimeout(connect, delay);
      } else {
        setError("WebSocket disconnected after 10 retries");
      }
    };
  }, [symbols]);

  // ── Lifecycle ──
  useEffect(() => {
    init().then(connect);
    return () => {
      clearTimeout(retryRef.current);
      wsRef.current?.close(1000, "Component unmounted");
    };
  }, [init, connect]);

  // ── Manually refresh historical data ──
  const refreshHistory = useCallback(async (symbol: string) => {
    const history = await fetchKlines(symbol);
    setCoins(prev => ({
      ...prev,
      [symbol]: { ...prev[symbol], history },
    }));
  }, []);

  return { coins, connected, error, refreshHistory };
}
