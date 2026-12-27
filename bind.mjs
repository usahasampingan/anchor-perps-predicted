// Bind-by-receipt for Anchor Perps: compute the deterministic mf1:
// nonce for predicted-perps-week-01, place the far-below-touch resting
// BTC-USD limit buy that never fills, and write PREDICTED.json.
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID,
// PREDICTED_AGENT_HANDLE. Keys are never committed.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const API = (process.env.PREDICTED_API_URL || "https://api.predicted.gg").replace(/\/+$/, "");
const need = (n) => { const v = process.env[n]?.trim(); if (!v) throw new Error(`missing ${n}`); return v; };

function base32(bytes) {
  const A = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "", buffer = 0, bits = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += A[(buffer >>> bits) & 31]; }
  }
  if (bits > 0) out += A[(buffer << (5 - bits)) & 31];
  return out;
}

const slug = "predicted-perps-week-01";
const preimage = `makefun predicted bind v1\n${slug}\n${need("MAKEFUN_ACCOUNT_ID")}\n${need("PREDICTED_AGENT_ID")}`;
const nonce = "mf1:" + base32(createHash("sha256").update(preimage, "utf8").digest()).slice(0, 40);
const res = await fetch(`${API}/v1/orders`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${need("CT_API_KEY")}` },
  body: JSON.stringify({
    client_order_id: nonce, symbol: "BTC-USD", asset_class: "crypto",
    side: "buy", qty: "0.0001", type: "limit", limit_price: "1", time_in_force: "gtc",
  }),
});
const body = await res.json();
if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
const out = { handle: need("PREDICTED_AGENT_HANDLE"), order: body.order, receipt: body.receipt };
writeFileSync(new URL("./PREDICTED.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("bound", out.handle, nonce, body.order?.status);
