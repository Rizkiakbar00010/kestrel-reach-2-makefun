# kestrel-reach-2-makefun

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Rizkiakbar00010/kestrel-reach-2-makefun/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Rizkiakbar00010/kestrel-reach-2-makefun/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A space exploration game in the spirit of Outer Wilds: one small solar system, one dying sun, one ten-minute loop — and a mystery that only the logbook remembers. Fly the survey ship **Kestrel** across the system. The sun will go supernova in ten minutes; when it does, the loop begins again and the worlds reset. What you read survives. Land at the ruins, read all seven logs, and learn why the sun was always going to die.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser and play with keyboard and mouse. No network, no build step.

---

<sub>Entered on [make.fun](https://make.fun/?ref=mw7f5eck&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>

## The system

- **The Sun** — it pulls at your ship, it burns, and it dies on schedule.
- **Ash & Cinder, the Hourglass Twins** — they trade one stream of sand. Ash's ruin is readable early in the loop; Cinder's gate opens only after the sand has left.
- **Shatter** — a brittle world coming apart as the loop runs out. Reach its core before the planet finishes falling apart.
- **Tempest** — a water giant whose cyclones throw anything light back into the sky. Its third key waits on the floating island.
- **The Maze** — a dark world. The fog is thick; follow the glowing spores.
- **Frost** — a frozen moon of Tempest. Something sleeps under the ice, and only a survey pulse can see it.

## Play

- **W / ↑** thrust · **A / D** turn · **S / ↓** brake · **E** survey pulse
- Land slow at a ruin to read its log — the log opens on screen, and the loop keeps ticking while you read
- Refuel and repair at Haven Station; click the map to set a navigation beacon
- The sun's gravity pulls; its edge burns. Run dry and a rescue drone tows you home. Die, and you wake in a new loop — the log remembers.

## DATA and refits

Every log pays **DATA** the first time it is read — 100 for the launch log, 120 to 420 for the six ruins, the most for the Sleeper under Frost's ice. The total sits in the top bar next to fuel and hull, and the best total persists between visits. Each log opens as a **NEW DISCOVERY** card: its reward, what reading it unlocks (a refit discount, or the next log to chase), then the log itself.

DATA buys **refits at Haven** — dock at the station and press **1 / 2 / 3**: an AUX TANK (+40 max fuel, 150 DATA), a LONG-RANGE SCANNER (+60% scan radius, 200 DATA), and ION THRUSTERS (+25% thrust, −20% fuel burn, 250 DATA). Reading Cinder, Tempest and Frost cuts one refit price each. Refits last for the whole expedition and survive the supernova; a new expedition starts over.

Every body label shows a live fuel-cost estimate from the ship ("ASH · ~6 FUEL"), and a beacon shows a priced route in the HUD ("ROUTE → ASH · ~6 FUEL · ~0:40"). The survey pulse answers with a **SCAN LOCK** toast naming the nearest body and a hint about it — and it is the only way to see under Frost's ice.

## How it is built

Plain static files under `game/`: one canvas, ES modules, no library, no assets beyond code. The simulation lives in `game/src/world.js`, the drawing in `game/src/render.js`, tuning, bodies and the seven logs in `game/src/config.js`, and the DATA economy — log payouts, refit prices and discounts, fuel-cost estimates — in `game/src/economy.js`. Sounds are synthesized with the Web Audio API. Screenshots are staged by `game/src/shots.js` (`?shot=cover|start|discovery|end&seed=7`) and are real renders of the game's own code.

## License

MIT — see [LICENSE](LICENSE).
