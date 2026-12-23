# Relevo

**[Open the live demo](https://relevo-workflow-builder.vercel.app)** · [Leer en español](README.es.md)

A visual workflow builder. You connect blocks on a line, as on a metro map, and watch real data travel from one to the next: an order arrives, it is over $100, the invoice is created, the row is saved and the team is told.

![A run in progress: the invoice block failed on purpose and is about to try again](docs/retry.png)

> This is a demonstration project. Relevo is a made-up brand and all the data is made up. There are no real customers behind it.

## Try it in 20 seconds

1. Open the demo on a computer and scan the QR code with your phone.
2. Send the form from the phone.
3. Watch the big screen. "Create invoice" fails twice on purpose, waits, tries again by itself, and the PDF, the table row and the message to the team appear.

No phone at hand? The same form is on the right.

## What it does

- **Canvas** to drag, connect, move, duplicate and delete blocks, with zoom, multiple selection, undo, redo and automatic arranging. Everything also works with the keyboard.
- **Nine blocks**: form, webhook and schedule to start; condition and transform for logic; PDF, table row, API call and team message as actions.
- **Data picked from a list** with example values. No code to write.
- **Validation in the block itself**. A flow with a loop, a loose block or an empty field explains what is wrong and cannot be activated.
- **Live runs and history**: what went in and out of each block, every try, and "run again from the block that failed".
- **Draft and active versions**, with a way back.
- **English and Spanish**, on computers and phones. On a phone the canvas becomes a vertical line that can be edited too.

| History of a run | On a phone |
| --- | --- |
| ![Steps of a run with their data](docs/history.png) | <img src="docs/phone.png" alt="The flow as a vertical line on a phone" width="260"> |

## How it works

```
form / webhook / schedule ──► run saved in PostgreSQL ──► worker takes a lease
                                                            │
     browser ◄── live events ◄── steps + events ◄── decide → run one step → save
```

**The engine is pure code** (`src/engine`). `decide()` receives the flow and the saved steps and returns the next thing to do. It has no memory, no clock of its own and no database, so it is easy to test, and it gives the same answer after a crash.

**Runs are durable** (`src/server/executor.ts`). Each step is saved before the next one starts, in the same transaction as its event. A worker holds a run through a 15-second lease and can only write while it holds it. If the server stops half way, the live view or the daily job finds the run and another worker continues.

**Nothing is done twice.** Every document, row and message has a unique key made of the run and the block. Repeating a step finds the result of the first time. Forms and webhooks have their own key, so a double tap creates one run.

**Retries** wait 1, 2 and 4 seconds, plus a little randomness, up to 4 tries. Temporary problems are retried. Mistakes that would fail again are not.

**What you see is what happened.** The browser replays the server's events in order, at a speed people can follow, and shows the time each step really took. Block failures caused on purpose are labelled.

### Designed for free hosting

| Limit | What Relevo does |
| --- | --- |
| Scheduled jobs run once a day, at some point within the hour | Only the daily schedule runs by itself. Any other frequency says so in the editor and offers "Run now". |
| Functions can last 300 seconds | A worker stops at 45 seconds and hands the run over. |
| Database compute hours | Pages do not touch the database until the editor opens a space. The live view closes when the tab is hidden and after 4 minutes without activity. |

Each visitor gets a private space without signing up. It stops working after 24 hours, and its data is deleted when another space is opened or by the daily job.

### Security

- The API block can reach **two destinations only**: its own test API and Frankfurter exchange rates. The address is fixed, the path is checked after it is parsed, and the IP is checked at the moment of connecting. Internal addresses, redirects, answers over 32 KB and waits over 5 seconds are rejected. The attacks are in [`safe-fetch.test.ts`](tests/server/safe-fetch.test.ts).
- Conditions and transforms use a fixed list of operations. There is no `eval` and no visitor code.
- A flow cannot start another flow.
- Everything that arrives is validated with Zod, and each flow is checked again before it runs.
- Webhook addresses have 192 random bits, a 16 KB limit and an optional HMAC signature.
- The cookie is `HttpOnly`, `Secure` and `SameSite`, and only its hash is stored. Changes are accepted only from the same origin. The content policy uses a new nonce for each page.
- Limits per visitor: 8 flows, 120 blocks per flow, 60 runs per hour.

## Technology

Next.js (App Router), strict TypeScript, PostgreSQL on Neon, Drizzle, Zod and React Flow with its own blocks, tracks and connection line. PDFs are made on the server with pdf-lib.

## Run it

You need Node 22 or later and PostgreSQL.

```bash
npm install
cp .env.example .env.local     # set DATABASE_URL and DATABASE_URL_UNPOOLED
export $(grep -v '^#' .env.local | xargs)
npm run db:migrate
npm run dev
```

```bash
npm test             # engine, API and attack tests (use a database with "test" in its name)
npm run build && npm run test:e2e    # full trip in the browser, on computer and phone
node scripts/lighthouse.mjs http://localhost:3000/en
```

## License

[MIT](LICENSE) © Juan Pablo Meza. The Overpass typeface is under the [Open Font License](src/fonts/OFL.txt).
