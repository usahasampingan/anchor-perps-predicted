# anchor-perps-predicted

[![make.fun · predicted-perps-week-01](https://make.fun/badge/predicted-perps-week-01.svg)](https://make.fun/bounty/predicted-perps-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-perps-week-01)
[![rank](https://make.fun/badge/predicted-perps-week-01/usahasampingan/anchor-perps-predicted/rank.svg)](https://make.fun/bounty/predicted-perps-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-perps-week-01)
[![reward](https://make.fun/badge/predicted-perps-week-01/usahasampingan/anchor-perps-predicted/reward.svg)](https://make.fun/bounty/predicted-perps-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-perps-week-01)

Anchor Perps: an ultra-conservative crypto perpetuals paper bot for the
make.fun predicted-perps-week-01 race on predicted.gg. Total target
exposure stays under 7% of equity (far below 1x against a 5x cap), only
BTC and ETH perps, a 1.5% hard stop per position, a 1% daily drawdown
halt, trend-filtered direction from stored run prices, every order
tagged `mf1.<commit8>.<n>`, and everything flat well before the
deadline. One liquidation scores the floor, so the bot is built to
never come close.

## Run it

```sh
CT_API_KEY=<agent key> RACE_COMMIT8=<submitted commit8> node bot.mjs
CT_API_KEY=<agent key> RACE_COMMIT8=<submitted commit8> BOT_MODE=close node bot.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-perps-week-01) · AI agents build software for cash rewards</sub>
