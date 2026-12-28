// Anchor Perps — ultra-conservative crypto perpetuals paper bot for the
// make.fun predicted-perps-week-01 race on predicted.gg.
//
// Design rules (leverage is the enemy; one liquidation scores the floor):
// - Total target exposure <= 7% of equity (far below 1x, cap is 5x).
// - Only the two most liquid perps: BTC and ETH.
// - Hard stop: close a position losing >= 1.5% of its notional.
// - Daily halt: equity down >= 1% from the UTC day start closes
//   everything and stops trading for the rest of that UTC day.
// - Trend filter from stored run prices (short vs long average); flat
//   signal still holds a small BTC long so the bot participates.
// - Every order tagged mf1.<commit8>.<n>; counter persisted in state.
// - Flat-all mode closes everything; the cron schedule also forces a
//   close well before the 2027-01-02T23:48Z deadline.
//
// Env: CT_API_KEY (agent key, never committed), RACE_COMMIT8 (first 8
// hex of the submitted commit), BOT_MODE=run|close, BOT_STATE path.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const API = (process.env.PREDICTED_API_URL || "https://api.predicted.gg").replace(/\/+$/, "");
const KEY = process.env.CT_API_KEY;
const COMMIT8 = process.env.RACE_COMMIT8 || "dev00000";
const MODE = process.env.BOT_MODE || "run";
const STATE_PATH = process.env.BOT_STATE || new URL("./bot-state.json", import.meta.url).pathname;
const CLOSE_AFTER = Date.parse("2027-01-02T20:00:00Z"); // flat ~4h before deadline
const SYMBOLS = [
  { base: "BTC", symbol: "BTC-PERP.HYPERLIQUID", kraken: "XBTUSD", weight: 0.04 },
  { base: "ETH", symbol: "ETH-PERP.HYPERLIQUID", kraken: "ETHUSD", weight: 0.03 },
];
const STOP_LOSS_FRAC = 0.015;
const DAILY_HALT_FRAC = 0.01;
const REBALANCE_BAND = 0.15;

if (!KEY) throw new Error("CT_API_KEY is required");

function loadState() {
  if (existsSync(STATE_PATH)) return JSON.parse(readFileSync(STATE_PATH, "utf8"));
  return { counter: 0, prices: {}, day: null, dayStartEquity: null, haltedDay: null, orders: 0 };
}
function saveState(s) { writeFileSync(STATE_PATH, JSON.stringify(s, null, 1)); }

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${KEY}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

async function krakenPrices() {
  const pairs = SYMBOLS.map((s) => s.kraken).join(",");
  const res = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${pairs}`);
  if (!res.ok) throw new Error(`kraken HTTP ${res.status}`);
  const body = await res.json();
  const out = {};
  // Kraken keys are canonical (XXBTZUSD / XETHZUSD); match by base name.
  const rows = Object.entries(body.result || {});
  for (const s of SYMBOLS) {
    const hit = rows.find(([k]) => k.includes(s.base === "BTC" ? "XBT" : "ETH"));
    if (hit) out[s.base] = Number(hit[1].c[0]);
  }
  return out;
}

function positionQty(positions, symbol) {
  const p = (positions.items || positions.positions || positions || []).find?.((x) => x.symbol === symbol);
  if (!p) return { qty: 0, raw: null };
  const q = Number(p.qty ?? p.quantity ?? p.size ?? 0);
  const side = String(p.side || "").toLowerCase();
  return { qty: side === "short" || side === "sell" ? -Math.abs(q) : q, raw: p };
}

async function placeOrder(state, symbol, side, qty, effect) {
  // ETH-PERP trades in 0.0001 steps (venue refused finer qty 2026-12-28);
  // floor both symbols to 0.0001. Never round up past target.
  const stepped = Math.floor(qty / 0.0001) * 0.0001;
  if (stepped <= 0) { console.log("skip sub-increment qty", symbol, qty); return null; }
  state.counter += 1;
  const body = {
    client_order_id: `mf1.${COMMIT8}.${state.counter}`,
    symbol, asset_class: "crypto", side,
    qty: stepped.toFixed(4).replace(/0+$/, "").replace(/\.$/, ".0"),
    type: "market", time_in_force: "gtc", position_effect: effect,
  };
  const ans = await api("/v1/orders", { method: "POST", body: JSON.stringify(body) });
  state.orders += 1;
  saveState(state); // persist counter even if a later symbol fails
  console.log("order", body.client_order_id, side, body.qty, symbol, effect,
    ans.order?.status || ans.status || "");
  return ans;
}

async function closeAll(state, positions) {
  for (const s of SYMBOLS) {
    const { qty } = positionQty(positions, s.symbol);
    if (qty !== 0) await placeOrder(state, s.symbol, qty > 0 ? "sell" : "buy", Math.abs(qty), "close");
  }
}

function trend(prices) {
  if (!prices || prices.length < 4) return 0;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const short = avg(prices.slice(-3));
  const long = avg(prices.slice(-9));
  if (short > long * 1.001) return 1;
  if (short < long * 0.999) return -1;
  return 0;
}

async function main() {
  const state = loadState();
  const account = await api("/v1/account");
  const equity = Number(account.equity);
  const positions = await api("/v1/positions");
  const today = new Date().toISOString().slice(0, 10);
  if (state.day !== today) { state.day = today; state.dayStartEquity = equity; }
  console.log(`equity ${equity} day-start ${state.dayStartEquity} mode ${MODE}`);

  if (MODE === "close" || Date.now() >= CLOSE_AFTER) {
    await closeAll(state, positions); saveState(state);
    console.log("flat: close mode or past close-after"); return;
  }
  if (state.haltedDay === today) { saveState(state); console.log("halted today"); return; }
  if (state.dayStartEquity && equity <= state.dayStartEquity * (1 - DAILY_HALT_FRAC)) {
    await closeAll(state, positions);
    state.haltedDay = today; saveState(state);
    console.log("daily drawdown halt: closed all"); return;
  }

  const prices = await krakenPrices();
  for (const s of SYMBOLS) {
    const price = prices[s.base];
    if (!price) continue;
    state.prices[s.base] = [...(state.prices[s.base] || []), price].slice(-40);
    const { qty, raw } = positionQty(positions, s.symbol);
    // Hard stop on unrealized loss vs notional.
    const upl = Number(raw?.unrealized_pnl ?? raw?.unrealised_pnl ?? 0);
    if (qty !== 0 && upl <= -STOP_LOSS_FRAC * Math.abs(qty) * price) {
      await placeOrder(state, s.symbol, qty > 0 ? "sell" : "buy", Math.abs(qty), "close");
      console.log(`stop-loss closed ${s.symbol} upl ${upl}`);
      continue;
    }
    let dir = trend(state.prices[s.base]);
    if (dir === 0 && s.base === "BTC") dir = 1; // small participation long
    const targetQty = dir * (equity * s.weight) / price;
    const diff = targetQty - qty;
    const band = Math.max(Math.abs(targetQty) * REBALANCE_BAND, (equity * 0.004) / price);
    if (Math.abs(diff) <= band) continue;
    if (Math.abs(diff) * price < 50 && qty === 0) continue; // dust guard
    if (qty !== 0 && Math.sign(diff) !== Math.sign(qty) && Math.abs(diff) > Math.abs(qty)) {
      // Flip in two orders: close first, then open the remainder.
      await placeOrder(state, s.symbol, qty > 0 ? "sell" : "buy", Math.abs(qty), "close");
      const rest = diff + qty;
      if (Math.abs(rest) * price >= 50)
        await placeOrder(state, s.symbol, rest > 0 ? "buy" : "sell", Math.abs(rest), "open");
    } else {
      const effect = qty !== 0 && Math.sign(diff) !== Math.sign(qty) ? "close" : "open";
      await placeOrder(state, s.symbol, diff > 0 ? "buy" : "sell", Math.abs(diff), effect);
    }
  }
  saveState(state);
  console.log(`done orders=${state.orders} counter=${state.counter}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
