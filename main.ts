// Anchor Perps sandbox entrypoint: hand the signed bind receipt to the
// grader exactly as committed. The live bot (bot.mjs) runs outside the
// sandbox on the entrant's own machine; nothing here trades.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const source = new URL("./PREDICTED.json", import.meta.url);
const parsed = JSON.parse(readFileSync(source, "utf8")) as {
  handle?: unknown;
  order?: { client_order_id?: unknown };
  receipt?: { signature?: unknown };
};
if (typeof parsed.handle !== "string" || parsed.handle.length === 0) {
  throw new Error("PREDICTED.json must name the predicted.gg agent handle");
}
const nonce = parsed.order?.client_order_id;
if (typeof nonce !== "string" || !/^mf1:[a-z2-7]{40}$/.test(nonce)) {
  throw new Error("PREDICTED.json order must carry the mf1: bind nonce");
}
if (typeof parsed.receipt?.signature !== "string") {
  throw new Error("PREDICTED.json receipt must be signed");
}
mkdirSync("/output", { recursive: true });
copyFileSync(source, "/output/PREDICTED.json");
console.log(`PREDICTED.json handed in for ${parsed.handle}`);
