# Runout, the dashboard

A static React and TypeScript app. The estimate, forecast and evaluation all run in the browser, so it needs no backend.

Public demo, simulated data only: <https://oldvinyl.github.io/lpg-runout-monitor/>

## Run it

Needs Node 22.

```bash
cd dashboard
npm install
npm run dev
```

Open <http://localhost:5173>. It starts on the simulation, so no hardware is needed.

## Pages

| Page | What it's for |
|---|---|
| Story | Explains the project, with a guessing game, a delivery-time race and a six-step walkthrough |
| Monitor | One cylinder: gas left, run-out range, order-by date, history, events. Order refills or have them ordered for you. Lean on it, swap it or cut its network |
| Depot | Twelve invented customers, ranked by who can wait least. Ordering, rescheduling, cancelling, shared trips, SMS preview. In live mode, every connected scale |
| Bench | Calibration and noise tests, with CSV export. Also shows what survives an outage |
| Evaluation | Scores the forecast against a fixed threshold, live in the browser. Exports Markdown and JSON, and prints on A4 landscape |
| Present | Twelve slides with working demos. `N` for notes, `F` for full screen, or open the notes in a second window |

Press `?` for all shortcuts.

## Connect the real rig

1. Start Mosquitto: `docker compose up -d` in [`infra/`](../infra/README.md). If it was already running from before the dashboard existed, use `docker compose up -d --force-recreate mosquitto` so it picks up port 9001.
2. Run the dashboard on the same laptop. The public demo can't reach a local broker.
3. Select **Simulated data** at the top right, then **Connect** under Live rig.
4. On Monitor, enter the cylinder's gas capacity and its empty weight (TW, stamped on the collar). After a swap it asks for the TW again, because a different cylinder has a different one.

The message format is in [`docs/decisions.md`](../docs/decisions.md#mqtt). The firmware doesn't send it yet.

Several scales work the same way: give each its own `DEVICE_ID`, and each appears on Monitor and Depot with its own history and forecast. While the dashboard is closed, Mosquitto holds up to 20,000 readings for it.

A scale in another building needs a broker it can reach over the internet, with a login and TLS. This setup is for one local network.

### No rig? Use the fake one

```bash
npm run fake-rig
```

This runs a small broker and a pretend scale on this computer, on the same ports as Mosquitto, so stop Mosquitto first. Add `-- --rigs 5` for five homes. Type `lean`, `cut`, `restore` or `put 5` to make things happen. Its messages are marked `"sim": true`, and the dashboard never counts them as evidence.

## Your name on the title slide

Copy `.env.example` to `.env.local` and fill it in. Git ignores that file, so the details stay on your computer.

## Where evidence is kept

Bench results are saved in this browser only. Export the CSV and commit it to `docs/data/`. The Evaluation page and the calibration slide fill in from them.

When something starts working on the hardware, change its `rig` value in [`src/project.ts`](src/project.ts). The Story page and the last slide follow.

## Commands

| Command | Does |
|---|---|
| `npm test` | Tests for the filter, estimator, forecast, ordering rule and file and message parsing |
| `npm run build` | Type-checks and builds to `dist/` |
| `npm run evaluate` | Rewrites [`docs/results-simulated.md`](../docs/results-simulated.md) |

## Code

| Folder | Contents |
|---|---|
| `src/engine/` | Filter, estimator, forecast, simulator and evaluation. No UI code. The Java backend should match it |
| `src/data/` | Simulation clock, MQTT, CSV, saved settings |
| `src/ui/` | The record, charts and controls |
| `src/pages/` | One file per page |

Pushing to `main` tests, builds and deploys the demo through GitHub Actions.
